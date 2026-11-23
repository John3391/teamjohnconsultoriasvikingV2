import React, { useState, useEffect } from 'react';
import { WifiOff, RefreshCw, CloudOff } from 'lucide-react';
import {
  getSyncStatus,
  subscribeToSyncStatus,
  reconnectAndSyncNow,
  SyncStatus,
} from '../utils/storage';
import { appToast } from './AppDialogHost';

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(getSyncStatus);
  const [reconnecting, setReconnecting] = useState<boolean>(false);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    const unsubSync = subscribeToSyncStatus((st) => setSyncStatus(st));

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      unsubSync();
    };
  }, []);

  const showCloudRetry = isOnline && syncStatus.phase === 'offline' && syncStatus.hasPending;
  if (isOnline && !showCloudRetry) return null;

  const handleReconnect = async () => {
    if (reconnecting) return;
    setReconnecting(true);
    try {
      const res = await reconnectAndSyncNow();
      if (res.ok) {
        appToast('Conexão restabelecida e treinos sincronizados!', 'success');
      } else {
        appToast('Servidor ainda inacessível. Alterações continuam salvas localmente.', 'info');
      }
    } finally {
      setReconnecting(false);
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4 left-1/2 -translate-x-1/2 z-40 px-3.5 py-2 rounded-xl bg-[#2a1210]/95 border border-[#c0261c] text-[#f2e8d2] text-xs font-semibold flex items-center gap-2.5 shadow-xl backdrop-blur-md max-w-[calc(100vw-2rem)]"
    >
      {!isOnline ? (
        <WifiOff className="w-4 h-4 text-[#f87171] shrink-0" />
      ) : (
        <CloudOff className="w-4 h-4 text-amber-400 shrink-0" />
      )}
      <span className="truncate">
        {!isOnline
          ? 'Modo offline — treinos salvos no aparelho/PC'
          : 'Oscilação na conexão — alterações salvas localmente'}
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
  );
};
