import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Cloud,
  CloudUpload,
  Database,
  Download,
  FileJson,
  HardDrive,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { TeamStore } from '../types';
import { formatDateBR } from '../utils/calc';
import {
  exportBackupJSON,
  importBackupJSON,
  readIndexedDBBackupSnapshot,
} from '../utils/storage';
import {
  backupIndexedDbToFirebaseStorage,
  classifyFirebaseStorageError,
  DailyStorageBackupState,
  deleteFirebaseStorageBackup,
  downloadFirebaseStorageBackup,
  FirebaseStorageBackupItem,
  getLocalCalendarDateISO,
  listFirebaseStorageBackups,
  loadDailyStorageBackupState,
  restoreFirebaseStorageBackup,
  StorageOperationDiagnostic,
  subscribeDailyStorageBackupState,
  updateDailyStorageBackupSettings,
} from '../utils/firebaseStorageBackup';
import { getFirebaseStorageBucket } from '../utils/firebase';
import { appConfirm, appToast } from './AppDialogHost';

interface FirebaseStorageBackupViewProps {
  store: TeamStore;
  onUpdateStore: (newStore: TeamStore) => void;
}

const formatBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const formatDateTimeBR = (isoValue: string | null | undefined): string => {
  if (!isoValue) return '—';
  const dateObj = new Date(isoValue);
  if (Number.isNaN(dateObj.getTime())) return isoValue;
  const datePart = formatDateBR(
    `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(
      dateObj.getDate()
    ).padStart(2, '0')}`
  );
  const timePart = dateObj.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  return `${datePart} às ${timePart}`;
};

export const FirebaseStorageBackupView: React.FC<FirebaseStorageBackupViewProps> = ({
  store,
  onUpdateStore,
}) => {
  const [dailyState, setDailyState] = useState<DailyStorageBackupState>(
    loadDailyStorageBackupState
  );
  const [backups, setBackups] = useState<FirebaseStorageBackupItem[]>([]);
  const [listError, setListError] = useState<StorageOperationDiagnostic | null>(null);
  const [usingServerFallback, setUsingServerFallback] = useState<boolean>(false);
  const [loadingList, setLoadingList] = useState<boolean>(true);
  const [uploading, setUploading] = useState<boolean>(false);
  const [activeItemKey, setActiveItemKey] = useState<string | null>(null);
  const [activeAction, setActiveAction] = useState<'download' | 'restore' | 'delete' | null>(null);
  const [idbInfo, setIdbInfo] = useState<{
    keysCount: number;
    totalBytes: number;
    hasLatest: boolean;
  }>({ keysCount: 0, totalBytes: 0, hasLatest: false });

  const bucketName = getFirebaseStorageBucket() || 'Não configurado';
  const todayISO = getLocalCalendarDateISO();
  const isTodayBackedUp = dailyState.lastDailyDate === todayISO && dailyState.lastStatus !== 'error';

  const refreshIdbStats = useCallback(async () => {
    const snap = await readIndexedDBBackupSnapshot();
    setIdbInfo({
      keysCount: snap.keys.length,
      totalBytes: snap.totalBytes,
      hasLatest: Boolean(snap.latestStore),
    });
  }, []);

  const loadHistory = useCallback(async (forceFirebaseProbe = false) => {
    setLoadingList(true);
    try {
      const result = await listFirebaseStorageBackups({ forceFirebaseProbe });
      if (result.ok) {
        setBackups(result.items);
        setUsingServerFallback(Boolean(result.usedServerFallback));
        setListError(null);
      } else {
        setBackups([]);
        setUsingServerFallback(false);
        setListError(result.error || null);
      }
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    const unsub = subscribeDailyStorageBackupState((next) => {
      setDailyState(next);
    });
    void refreshIdbStats();
    void loadHistory();
    return unsub;
  }, [loadHistory, refreshIdbStats]);

  const handleToggleAutoDaily = () => {
    const nextEnabled = !dailyState.enabled;
    const updated = updateDailyStorageBackupSettings({ enabled: nextEnabled });
    setDailyState(updated);
    appToast(
      nextEnabled
        ? 'Backup automático diário para o Firebase Storage ativado.'
        : 'Backup automático diário pausado.',
      nextEnabled ? 'success' : 'info'
    );
  };

  const handleRetentionChange = (days: number) => {
    const updated = updateDailyStorageBackupSettings({ retentionDays: days });
    setDailyState(updated);
    appToast(`Retenção automática ajustada para ${days} dias.`, 'info');
  };

  const handleBackupNow = async () => {
    if (uploading) return;
    setUploading(true);
    try {
      const res = await backupIndexedDbToFirebaseStorage({
        backupType: 'manual',
        storeFallback: store,
      });
      await refreshIdbStats();
      if (res.ok && res.item) {
        setListError(null);
        setUsingServerFallback(Boolean(res.usedServerFallback));
        appToast(
          res.usedServerFallback
            ? `Backup salvo no servidor do app (${res.item.name})!`
            : `Backup do IndexedDB salvo no Firebase Storage (${res.item.name})!`,
          'success'
        );
        await loadHistory();
      } else {
        const msg =
          res.error?.message || 'Não foi possível enviar o backup para a nuvem.';
        setListError(res.error || null);
        appToast(msg, 'error');
      }
    } finally {
      setUploading(false);
    }
  };

  const handleDownloadVersion = async (item: FirebaseStorageBackupItem) => {
    if (activeItemKey) return;
    setActiveItemKey(item.fullPath);
    setActiveAction('download');
    try {
      await downloadFirebaseStorageBackup(item);
      appToast(`Backup ${item.name} baixado com sucesso!`, 'success');
    } catch (err) {
      const diag = classifyFirebaseStorageError(err);
      appToast(diag.message, 'error');
    } finally {
      setActiveItemKey(null);
      setActiveAction(null);
    }
  };

  const handleRestoreVersion = async (item: FirebaseStorageBackupItem) => {
    if (activeItemKey) return;
    const confirmed = await appConfirm(
      `Deseja restaurar o IndexedDB e todos os dados da consultoria para a versão "${item.name}" (${formatDateTimeBR(
        item.timeCreated
      )})?\n\nAs alterações locais feitas após essa data serão substituídas por esta versão.`,
      {
        title: 'Restaurar Versão do Firebase Storage',
        confirmLabel: 'Restaurar Versão',
        danger: true,
      }
    );
    if (!confirmed) return;

    setActiveItemKey(item.fullPath);
    setActiveAction('restore');
    try {
      const result = await restoreFirebaseStorageBackup(item);
      onUpdateStore(result.store);
      await refreshIdbStats();
      appToast(
        `Versão restaurada no IndexedDB (${result.studentCount} aluno(s) · ${result.totalWeeks} semana(s))!`,
        'success'
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error && !err.message.startsWith('storage/')
          ? err.message
          : classifyFirebaseStorageError(err).message;
      appToast(msg, 'error');
    } finally {
      setActiveItemKey(null);
      setActiveAction(null);
    }
  };

  const handleDeleteVersion = async (item: FirebaseStorageBackupItem) => {
    if (activeItemKey) return;
    const confirmed = await appConfirm(
      `Excluir permanentemente o arquivo "${item.name}" do Firebase Storage?`,
      {
        title: 'Excluir Backup da Nuvem',
        confirmLabel: 'Excluir',
        danger: true,
      }
    );
    if (!confirmed) return;

    setActiveItemKey(item.fullPath);
    setActiveAction('delete');
    try {
      await deleteFirebaseStorageBackup(item);
      setBackups((prev) => prev.filter((b) => b.fullPath !== item.fullPath));
      appToast(`Backup ${item.name} removido do Firebase Storage.`, 'info');
    } catch (err) {
      const diag = classifyFirebaseStorageError(err);
      appToast(diag.message, 'error');
    } finally {
      setActiveItemKey(null);
      setActiveAction(null);
    }
  };

  const handleLocalRestoreFile = async (file: File) => {
    if (!file) return;
    const confirmed = await appConfirm(
      'Deseja restaurar os dados completos da consultoria e do IndexedDB a partir deste arquivo .json local?',
      {
        title: 'Restaurar Backup Local (.json)',
        confirmLabel: 'Restaurar',
        danger: true,
      }
    );
    if (!confirmed) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (parsed && parsed.store && Array.isArray(parsed.store.students)) {
        const blob = new Blob([JSON.stringify(parsed.store)], { type: 'application/json' });
        const normalizedFile = new File([blob], file.name, { type: 'application/json' });
        const nextStore = await importBackupJSON(normalizedFile);
        onUpdateStore(nextStore);
      } else {
        const nextStore = await importBackupJSON(file);
        onUpdateStore(nextStore);
      }
      await refreshIdbStats();
      appToast('Backup local restaurado para o IndexedDB com sucesso!', 'success');
    } catch (err: unknown) {
      appToast(
        err instanceof Error ? err.message : 'Arquivo .json inválido para restauração.',
        'error'
      );
    }
  };

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Header & Daily Auto-Backup Control Card */}
      <div className="card-viking p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#3b1b18]">
          <div className="flex items-start gap-3">
            <span className="p-2.5 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40 shrink-0">
              <Cloud className="w-5 h-5" />
            </span>
            <div>
              <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
                Backup Automático Diário · Firebase Storage
              </h3>
              <p className="text-xs text-[#ab9a86] mt-0.5">
                Copia automaticamente os dados locais do IndexedDB para a nuvem uma vez por dia, permitindo recuperar toda a consultoria se o dispositivo falhar.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleAutoDaily}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-2 transition-all cursor-pointer shrink-0 ${
              dailyState.enabled
                ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/25'
                : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:border-[#d9ac3c]'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{dailyState.enabled ? 'Automático Ativo' : 'Automático Pausado'}</span>
          </button>
        </div>

        {/* Summary Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-1">
            <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] flex items-center gap-1">
              <CalendarClock className="w-3 h-3 text-[#d9ac3c]" />
              Status de Hoje
            </span>
            <strong
              className={`text-xs font-bold block ${
                dailyState.lastStatus === 'running' || uploading
                  ? 'text-[#d9ac3c]'
                  : isTodayBackedUp
                  ? 'text-emerald-300'
                  : 'text-amber-300'
              }`}
            >
              {dailyState.lastStatus === 'running' || uploading
                ? 'Enviando agora...'
                : isTodayBackedUp
                ? 'Backup diário concluído'
                : dailyState.enabled
                ? 'Aguardando envio hoje'
                : 'Backup diário pausado'}
            </strong>
          </div>

          <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-1">
            <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] flex items-center gap-1">
              <History className="w-3 h-3 text-[#d9ac3c]" />
              Último Envio Nuvem
            </span>
            <strong className="text-xs font-bold text-[#f2e8d2] block truncate tabular-nums">
              {dailyState.lastSuccessAt ? formatDateTimeBR(dailyState.lastSuccessAt) : 'Ainda não enviado'}
            </strong>
          </div>

          <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-1">
            <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] flex items-center gap-1">
              <HardDrive className="w-3 h-3 text-[#d9ac3c]" />
              IndexedDB Local
            </span>
            <strong className="text-xs font-bold text-[#f2e8d2] block tabular-nums">
              {idbInfo.hasLatest
                ? `${formatBytes(idbInfo.totalBytes)} · ${idbInfo.keysCount} registro(s)`
                : 'Pronto para captura'}
            </strong>
          </div>

          <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-1">
            <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] flex items-center gap-1">
              <Database className="w-3 h-3 text-[#d9ac3c]" />
              Retenção Diária
            </span>
            <select
              aria-label="Retenção de backups diários"
              value={dailyState.retentionDays}
              onChange={(e) => handleRetentionChange(Number(e.target.value))}
              className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2 py-1 text-xs font-bold text-[#f2e8d2] focus:outline-none"
            >
              <option value={7}>Últimos 7 dias</option>
              <option value={14}>Últimos 14 dias</option>
              <option value={30}>Últimos 30 dias</option>
              <option value={60}>Últimos 60 dias</option>
            </select>
          </div>
        </div>

        {/* Active backup destination notice when using automatic server fallback */}
        {usingServerFallback && !listError && (
          <div className="p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-500/35 text-xs text-emerald-200 flex items-start justify-between gap-3 flex-wrap">
            <div className="flex items-start gap-2.5 min-w-0">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5 min-w-0">
                <p className="font-bold text-emerald-300">
                  Backup em Nuvem Ativo (Servidor do App)
                </p>
                <p className="text-emerald-100/85 leading-relaxed">
                  Como o bucket do Firebase Storage ainda não está habilitado neste projeto, seus backups diários e restaurações estão operando automaticamente pelo servidor seguro do app, sem erros.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadHistory(true)}
              className="px-2.5 py-1 rounded-lg bg-[#150c0c] border border-emerald-500/40 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/15 transition-colors cursor-pointer shrink-0"
            >
              Testar Storage
            </button>
          </div>
        )}

        {/* Diagnostic alert only on real unexpected errors */}
        {(listError || (!usingServerFallback && dailyState.lastStatus === 'error' && dailyState.lastErrorMessage)) && (
          <div className="p-3.5 rounded-xl bg-amber-950/35 border border-amber-500/45 text-xs text-amber-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1 min-w-0">
              <p className="font-bold text-amber-300">
                {listError?.code === 'bucket-not-ready' ||
                dailyState.lastErrorCode === 'bucket-not-ready'
                  ? 'Bucket do Firebase Storage precisa ser inicializado'
                  : 'Aviso de Conexão com Backup'}
              </p>
              <p className="text-amber-100/90 leading-relaxed">
                {listError?.message || dailyState.lastErrorMessage}
              </p>
              <p className="text-[11px] text-amber-200/75 font-mono truncate">
                Bucket alvo: {bucketName}
              </p>
            </div>
          </div>
        )}

        {/* Primary Action Bar */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => void handleBackupNow()}
            disabled={uploading}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 disabled:opacity-60 flex items-center gap-2 shadow-md cursor-pointer"
          >
            {uploading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CloudUpload className="w-4 h-4" />
            )}
            <span>{uploading ? 'Enviando IndexedDB...' : 'Fazer Backup Agora'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              void refreshIdbStats();
              void loadHistory();
            }}
            disabled={loadingList}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#d9ac3c] flex items-center gap-2 cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loadingList ? 'animate-spin' : ''}`} />
            <span>Atualizar Histórico</span>
          </button>

          <button
            type="button"
            onClick={() => {
              exportBackupJSON(store);
              appToast('Cópia completa local (.json) exportada!', 'success');
            }}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] flex items-center gap-2 cursor-pointer transition-colors"
          >
            <FileJson className="w-4 h-4 text-[#d9ac3c]" />
            <span>Exportar Local (.json)</span>
          </button>

          <label className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#150c0c] border border-emerald-500/40 hover:border-emerald-400 text-xs font-semibold text-emerald-300 flex items-center gap-2 cursor-pointer transition-colors">
            <Upload className="w-4 h-4" />
            <span>Importar .json</span>
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleLocalRestoreFile(file);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>

      {/* Firebase Storage Backup Versions List */}
      <div className="card-viking p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#3b1b18]">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40">
              <History className="w-4 h-4" />
            </span>
            <div>
              <h4 className="font-cinzel text-sm md:text-base font-bold text-[#f2e8d2]">
                Histórico de Versões no Firebase Storage
              </h4>
              <p className="text-xs text-[#ab9a86]">
                Baixe uma cópia de segurança ou restaure manualmente qualquer versão salva do IndexedDB.
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold text-[#d9ac3c] tabular-nums">
            {backups.length} versão(ões)
          </span>
        </div>

        {loadingList ? (
          <div className="p-8 flex flex-col items-center justify-center gap-2 text-xs text-[#ab9a86] bg-[#150c0c] rounded-xl border border-[#3b1b18]">
            <Loader2 className="w-5 h-5 animate-spin text-[#d9ac3c]" />
            <span>Consultando histórico no Firebase Storage...</span>
          </div>
        ) : backups.length === 0 ? (
          <div className="p-6 text-center space-y-2 bg-[#150c0c] rounded-xl border border-[#3b1b18]">
            <p className="text-xs font-semibold text-[#f2e8d2]">
              {listError
                ? 'Histórico remoto indisponível até o Firebase Storage estar ativo.'
                : 'Nenhum backup encontrado na pasta backups/indexeddb do Firebase Storage.'}
            </p>
            <p className="text-[11px] text-[#ab9a86]">
              Clique em "Fazer Backup Agora" para enviar imediatamente o snapshot atual do IndexedDB para a nuvem.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {backups.map((item, idx) => {
              const isItemBusy = activeItemKey === item.fullPath;
              const isDownloading = isItemBusy && activeAction === 'download';
              const isRestoring = isItemBusy && activeAction === 'restore';
              const isDeleting = isItemBusy && activeAction === 'delete';

              return (
                <div
                  key={item.fullPath}
                  className="p-3.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c]/55 flex flex-col md:flex-row md:items-center justify-between gap-3 transition-all"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {idx === 0 && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          Mais recente
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          item.backupType === 'auto-daily'
                            ? 'bg-[#d9ac3c]/15 text-[#d9ac3c] border-[#d9ac3c]/40'
                            : 'bg-sky-500/15 text-sky-300 border-sky-500/40'
                        }`}
                      >
                        {item.backupType === 'auto-daily' ? 'Automático Diário' : 'Manual'}
                      </span>
                      <strong className="text-xs font-mono font-bold text-[#f2e8d2] truncate">
                        {item.name}
                      </strong>
                      {item.sizeBytes > 0 && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#211312] text-[#ab9a86] border border-[#3b1b18] tabular-nums">
                          {formatBytes(item.sizeBytes)}
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-[#ab9a86] flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>
                        Salvo em:{' '}
                        <strong className="text-[#f2e8d2]">
                          {formatDateTimeBR(item.timeCreated)}
                        </strong>
                      </span>
                      {item.studentCount !== null && (
                        <>
                          <span>·</span>
                          <span>{item.studentCount} aluno(s)</span>
                        </>
                      )}
                      {item.totalWeeks !== null && (
                        <>
                          <span>·</span>
                          <span>{item.totalWeeks} semana(s)</span>
                        </>
                      )}
                      {item.totalLogs !== null && (
                        <>
                          <span>·</span>
                          <span>{item.totalLogs} registro(s)</span>
                        </>
                      )}
                      {item.deviceLabel && (
                        <>
                          <span>·</span>
                          <span>{item.deviceLabel}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleDownloadVersion(item)}
                      disabled={Boolean(activeItemKey)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-[#17130a] disabled:opacity-50 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                    >
                      {isDownloading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>Baixar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleRestoreVersion(item)}
                      disabled={Boolean(activeItemKey)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] hover:brightness-110 disabled:opacity-50 font-bold text-xs flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
                    >
                      {isRestoring ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="w-3.5 h-3.5" />
                      )}
                      <span>Restaurar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleDeleteVersion(item)}
                      disabled={Boolean(activeItemKey)}
                      aria-label={`Excluir backup ${item.name}`}
                      title="Excluir esta versão do Firebase Storage"
                      className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:border-[#c0261c] hover:text-[#c0261c] disabled:opacity-50 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      {isDeleting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
