import React, { useState, useEffect } from 'react';
import { WifiOff, RefreshCw, CloudOff, Sparkles, X } from 'lucide-react';
import {
  getSyncStatus,
  subscribeToSyncStatus,
  reconnectAndSyncNow,
  flushPendingStoreSync,
  flushPendingChatOutbox,
  SyncStatus,
} from '../utils/storage';
import {
  getAppUpdateState,
  subscribeToAppUpdateState,
  applyAppUpdate,
  AppUpdateState,
} from '../utils/appUpdater';
import { appToast } from './AppDialogHost';

interface OfflineIndicatorProps {
  restTargetTime?: number | null;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ restTargetTime = null }) => {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(getSyncStatus);
  const [appUpdate, setAppUpdate] = useState<AppUpdateState>(getAppUpdateState);
  const [reconnecting, setReconnecting] = useState<boolean>(false);
  const [updateDismissed, setUpdateDismissed] = useState<boolean>(false);
  const [isRestTimerActive, setIsRestTimerActive] = useState<boolean>(() =>
    Boolean(restTargetTime && restTargetTime > Date.now())
  );

  useEffect(() => {
    if (!restTargetTime) {
      setIsRestTimerActive(false);
      return;
    }
    const remainingMs = restTargetTime - Date.now();
    if (remainingMs <= 0) {
      setIsRestTimerActive(false);
      return;
    }
    setIsRestTimerActive(true);
    const timer = window.setTimeout(() => {
      setIsRestTimerActive(false);
    }, remainingMs + 100);
    return () => window.clearTimeout(timer);
  }, [restTargetTime]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    const unsubSync = subscribeToSyncStatus((st) => setSyncStatus(st));
    const unsubUpdate = subscribeToAppUpdateState((st) => {
      setAppUpdate(st);
      if (st.updateAvailable) {
        setUpdateDismissed(false);
      }
    });

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      unsubSync();
      unsubUpdate();
    };
  }, []);

  const showOfflineBanner =
    !isOnline || (isOnline && syncStatus.phase === 'offline' && syncStatus.hasPending);
  const showUpdateBanner = isOnline && appUpdate.updateAvailable && !updateDismissed;

  if (!showOfflineBanner && !showUpdateBanner) return null;

  const handleReconnect = async () => {
    if (reconnecting) return;
    setReconnecting(true);
    try {
      const [res] = await Promise.all([
        reconnectAndSyncNow(undefined, { manual: true }),
        flushPendingChatOutbox(),
      ]);
      if (res.ok) {
        appToast('Conexão restabelecida e dados sincronizados!', 'success');
      } else {
        appToast('Servidor ainda inacessível. Alterações continuam salvas localmente.', 'info');
      }
    } finally {
      setReconnecting(false);
    }
  };

  const handleApplyUpdate = () => {
    void applyAppUpdate(async () => {
      await Promise.all([flushPendingStoreSync(), flushPendingChatOutbox()]);
    });
  };

  const pendingLabel =
    syncStatus.pendingCount > 0
      ? ` (${syncStatus.pendingCount} ${syncStatus.pendingCount === 1 ? 'alteração pendente' : 'alterações pendentes'})`
      : '';

  return (
    <div
      className={`fixed left-1/2 -translate-x-1/2 md:left-auto md:right-5 md:translate-x-0 z-40 flex flex-col items-center md:items-end gap-2 max-w-[calc(100vw-2rem)] transition-all duration-200 ${
        isRestTimerActive
          ? 'bottom-[calc(8.75rem+env(safe-area-inset-bottom,0px))] md:bottom-24'
          : 'bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4'
      }`}
    >
      {showUpdateBanner && (
        <div
          role="status"
          aria-live="polite"
          className="px-3.5 py-2 rounded-xl bg-[#181209]/95 border border-[#d9ac3c] text-[#f2e8d2] text-xs font-semibold flex items-center gap-2.5 shadow-xl backdrop-blur-md"
        >
          <Sparkles className="w-4 h-4 text-[#d9ac3c] shrink-0" />
          <span className="truncate">Nova versão do aplicativo disponível</span>
          <button
            type="button"
            onClick={handleApplyUpdate}
            disabled={appUpdate.applyingUpdate}
            className="px-2.5 py-1 rounded-lg bg-[#d9ac3c] text-black font-bold text-[11px] flex items-center gap-1 shrink-0 cursor-pointer hover:brightness-110 disabled:opacity-60"
          >
            <RefreshCw className={`w-3 h-3 ${appUpdate.applyingUpdate ? 'animate-spin' : ''}`} />
            <span>{appUpdate.applyingUpdate ? 'Atualizando...' : 'Atualizar'}</span>
          </button>
          {!appUpdate.applyingUpdate && (
            <button
              type="button"
              onClick={() => setUpdateDismissed(true)}
              className="p-1 rounded-md text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer shrink-0"
              aria-label="Lembrar depois"
              title="Lembrar depois"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {showOfflineBanner && (
        <div
          role="status"
          aria-live="polite"
          className="px-3.5 py-2 rounded-xl bg-[#2a1210]/95 border border-[#c0261c] text-[#f2e8d2] text-xs font-semibold flex items-center gap-2.5 shadow-xl backdrop-blur-md"
        >
          {!isOnline ? (
            <WifiOff className="w-4 h-4 text-[#f87171] shrink-0" />
          ) : (
            <CloudOff className="w-4 h-4 text-amber-400 shrink-0" />
          )}
          <span className="truncate">
            {!isOnline
              ? `Modo offline — salvo no aparelho${pendingLabel}`
              : `Oscilação na conexão — salvo localmente${pendingLabel}`}
          </span>
          {isOnline && (
            <button
              type="button"
              onClick={handleReconnect}
              disabled={reconnecting}
              className="px-2.5 py-1 rounded-lg bg-[#d9ac3c] text-black font-bold text-[11px] flex items-center gap-1 shrink-0 cursor-pointer hover:brightness-110 disabled:opacity-60"
            >
              <RefreshCw className={`w-3 h-3 ${reconnecting ? 'animate-spin' : ''}`} />
              <span>{reconnecting ? 'Enviando...' : 'Reconectar'}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};

