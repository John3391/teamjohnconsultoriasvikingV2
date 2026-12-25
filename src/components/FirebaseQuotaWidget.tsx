import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cloud,
  Database,
  ExternalLink,
  HardDrive,
  Leaf,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Wrench,
  X,
} from 'lucide-react';
import {
  FIREBASE_QUOTA_CONSOLE_URL,
  FirebaseQuotaSnapshot,
  QuotaSeverity,
  StoreSyncFootprint,
  TURSO_MONTHLY_READ_LIMIT,
  TURSO_MONTHLY_WRITE_LIMIT,
  TURSO_STORAGE_BYTE_LIMIT,
  formatBytesCompact,
  getFirebaseQuotaSnapshot,
  markSmartQuotaAlertEmitted,
  resetLocalQuotaCounters,
  shouldEmitSmartQuotaAlert,
  subscribeToFirebaseQuota,
} from '../utils/firebaseQuota';
import {
  fetchServerQuotaUsage,
  getFirestoreBackfillPendingCount,
  retryFirestoreQuotaRecovery,
  setQuotaSaverMode,
} from '../utils/storage';
import { appToast } from './AppDialogHost';

interface FirebaseQuotaWidgetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  footprint: StoreSyncFootprint;
  connectionSource?: 'firestore' | 'server-fallback' | 'local';
  primaryBackend?: string;
  isSyncing?: boolean;
  pendingSyncCount?: number;
  lastSyncedAt?: string | null;
  onRefreshSync?: () => void;
  onOpenDiagnostics?: () => void;
}

const ptNumber = new Intl.NumberFormat('pt-BR');

const formatCount = (n: number) => ptNumber.format(Math.max(0, Math.round(n)));

const severityMeta: Record<
  QuotaSeverity,
  {
    shortLabel: string;
    fullLabel: string;
    triggerClass: string;
    barClass: string;
    badgeClass: string;
  }
> = {
  normal: {
    shortLabel: 'Cota',
    fullLabel: 'Uso Normal',
    triggerClass:
      'bg-[#1c1010] border-[#3b1b18] text-[#e7dcc7] hover:border-[#d9ac3c]/50 hover:text-[#f2e8d2]',
    barClass: 'bg-emerald-500',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  warning: {
    shortLabel: 'Atenção',
    fullLabel: 'Aproximando do Limite',
    triggerClass:
      'bg-[#28180a] border-amber-500/60 text-amber-100 hover:border-amber-400',
    barClass: 'bg-amber-400',
    badgeClass: 'bg-amber-500/15 text-amber-200 border-amber-500/40',
  },
  critical: {
    shortLabel: 'Crítico',
    fullLabel: 'Nível Crítico',
    triggerClass:
      'bg-[#31130d] border-orange-500/70 text-orange-100 hover:border-orange-400',
    barClass: 'bg-orange-500',
    badgeClass: 'bg-orange-500/20 text-orange-200 border-orange-500/45',
  },
  exceeded: {
    shortLabel: 'Limite',
    fullLabel: 'Limite Diário Atingido',
    triggerClass:
      'bg-[#381010] border-red-500/75 text-red-100 hover:border-red-400',
    barClass: 'bg-red-500',
    badgeClass: 'bg-red-500/20 text-red-200 border-red-500/45',
  },
};

function getMetricBarClass(pct: number): string {
  if (pct >= 90) return 'bg-red-500';
  if (pct >= 85) return 'bg-orange-500';
  if (pct >= 65) return 'bg-amber-400';
  return 'bg-emerald-500';
}

export const FirebaseQuotaWidget: React.FC<FirebaseQuotaWidgetProps> = ({
  open,
  onOpenChange,
  footprint,
  connectionSource = 'firestore',
  primaryBackend,
  isSyncing = false,
  pendingSyncCount = 0,
  lastSyncedAt,
  onRefreshSync,
  onOpenDiagnostics,
}) => {
  const [snapshot, setSnapshot] = useState<FirebaseQuotaSnapshot>(() => getFirebaseQuotaSnapshot());
  const [isRefreshingServer, setIsRefreshingServer] = useState(false);
  const [isProbingRecovery, setIsProbingRecovery] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsub = subscribeToFirebaseQuota(setSnapshot);
    // Refresh the reset countdown label every 60 seconds without touching Firestore
    const tick = window.setInterval(() => {
      setSnapshot(getFirebaseQuotaSnapshot());
    }, 60_000);
    return () => {
      unsub();
      window.clearInterval(tick);
    };
  }, []);

  const isTursoActive =
    primaryBackend === 'turso' || (!primaryBackend && connectionSource === 'server-fallback');

  // Emit smart one-time daily toast alert when crossing warning/critical thresholds (Firebase only)
  useEffect(() => {
    if (isTursoActive) return;
    if (snapshot.severity === 'warning' && shouldEmitSmartQuotaAlert('warning')) {
      markSmartQuotaAlertEmitted('warning');
      appToast(
        `Alerta de cota Firebase: uso diário atingiu ${Math.round(snapshot.maxPct)}%. Ative o Modo Economia no topo para evitar bloqueio.`,
        'info'
      );
    } else if (snapshot.severity === 'critical' && shouldEmitSmartQuotaAlert('critical')) {
      markSmartQuotaAlertEmitted('critical');
      appToast(
        `Cota Firebase crítica (${Math.round(snapshot.maxPct)}%). Recomendado ativar o Modo Economia imediatamente.`,
        'error'
      );
    }
  }, [isTursoActive, snapshot.severity, snapshot.maxPct]);

  // Pull fresh server counters when popover opens (0 Firestore reads)
  useEffect(() => {
    if (!open) return;
    void fetchServerQuotaUsage();
  }, [open]);

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onOpenChange(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onOpenChange]);

  const backfill = useMemo(
    () => getFirestoreBackfillPendingCount(),
    // Re-read when popover opens or sync state changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, pendingSyncCount, lastSyncedAt, snapshot.lastOpAt]
  );

  const tursoStoragePct = Math.min(
    100,
    Number(((footprint.totalEstimatedBytes / TURSO_STORAGE_BYTE_LIMIT) * 100).toFixed(2))
  );
  const tursoReadPct = Math.min(
    100,
    Number(((snapshot.reads / TURSO_MONTHLY_READ_LIMIT) * 100).toFixed(3))
  );
  const tursoWritePct = Math.min(
    100,
    Number(((snapshot.writes / TURSO_MONTHLY_WRITE_LIMIT) * 100).toFixed(3))
  );
  const tursoMaxPct = Math.max(tursoStoragePct, tursoReadPct, tursoWritePct);
  const effectiveSeverity: QuotaSeverity = isTursoActive
    ? tursoMaxPct >= 90
      ? 'exceeded'
      : tursoMaxPct >= 85
      ? 'critical'
      : tursoMaxPct >= 65
      ? 'warning'
      : 'normal'
    : snapshot.severity;

  const meta = severityMeta[effectiveSeverity];
  const displayPct = isTursoActive
    ? Math.min(100, Math.round(tursoMaxPct))
    : Math.min(100, Math.round(snapshot.maxPct));

  const documentSizeAlert = useMemo(() => {
    if (isTursoActive) return null;
    if (footprint.largestStudentPct >= 75) {
      return {
        id: 'student-doc-heavy',
        level: footprint.largestStudentPct >= 90 ? ('critical' as const) : ('warning' as const),
        title: `Documento de aluno grande (${Math.round(footprint.largestStudentPct)}% de 1 MB)`,
        description: `${footprint.largestStudentName || 'Um aluno'} ocupa ${formatBytesCompact(
          footprint.largestStudentBytes
        )} do limite de 1 MB por documento.`,
        actionHint: 'A compactação automática protege novos treinos, mas evite fotos muito pesadas.',
      };
    }
    if (footprint.manifestPct >= 75) {
      return {
        id: 'manifest-heavy',
        level: 'warning' as const,
        title: `Manifesto próximo do limite (${Math.round(footprint.manifestPct)}% de 1 MB)`,
        description: `O índice principal está em ${formatBytesCompact(footprint.manifestBytes)}.`,
        actionHint: 'Remova alunos inativos ou duplicados para manter a sincronização leve.',
      };
    }
    return null;
  }, [isTursoActive, footprint]);

  const combinedAlerts = useMemo(() => {
    const list = isTursoActive ? [] : [...snapshot.alerts];
    if (documentSizeAlert) list.push(documentSizeAlert);
    return list;
  }, [isTursoActive, snapshot.alerts, documentSizeAlert]);

  const handleToggleSaver = () => {
    const next = !snapshot.quotaSaverMode;
    setQuotaSaverMode(next);
    appToast(
      next
        ? 'Modo Economia ativado: listeners em tempo real pausados e edições agrupadas via servidor.'
        : 'Modo Economia desativado: sincronização em tempo real com o Firebase retomada.',
      'info'
    );
  };

  const handleRefreshTelemetry = async () => {
    setIsRefreshingServer(true);
    try {
      await fetchServerQuotaUsage();
      setSnapshot(getFirebaseQuotaSnapshot());
    } finally {
      setIsRefreshingServer(false);
    }
  };

  const handleProbeRecovery = async () => {
    setIsProbingRecovery(true);
    try {
      const res = await retryFirestoreQuotaRecovery();
      if (res.ok) {
        appToast('Firebase reconectado! Sincronização direta retomada.', 'success');
      } else if (res.reason === 'quota') {
        appToast(
          `A cota diária do Firebase ainda está bloqueada. Renova em ${snapshot.resetInLabel}. Salvamento via servidor segue ativo.`,
          'info'
        );
      } else {
        appToast('Não foi possível reconectar ao Firebase agora. Servidor em nuvem segue ativo.', 'error');
      }
      setSnapshot(getFirebaseQuotaSnapshot());
    } finally {
      setIsProbingRecovery(false);
    }
  };

  const handleResetLocal = () => {
    resetLocalQuotaCounters();
    appToast('Contador local do navegador zerado para hoje.', 'info');
  };

  const TriggerIcon =
    effectiveSeverity === 'exceeded'
      ? ShieldAlert
      : effectiveSeverity === 'critical' || effectiveSeverity === 'warning'
      ? AlertTriangle
      : !isTursoActive && snapshot.quotaSaverMode
      ? Leaf
      : Database;

  const iconColorClass =
    effectiveSeverity === 'exceeded'
      ? 'text-red-400'
      : effectiveSeverity === 'critical'
      ? 'text-orange-400'
      : effectiveSeverity === 'warning'
      ? 'text-amber-300'
      : !isTursoActive && snapshot.quotaSaverMode
      ? 'text-emerald-400'
      : 'text-[#d9ac3c]';

  const metrics = isTursoActive
    ? [
        {
          key: 'reads',
          label: 'Leituras (Turso)',
          used: snapshot.reads,
          limit: TURSO_MONTHLY_READ_LIMIT,
          pct: tursoReadPct,
          client: snapshot.clientReads,
          server: snapshot.serverReads,
        },
        {
          key: 'writes',
          label: 'Gravações (Turso)',
          used: snapshot.writes,
          limit: TURSO_MONTHLY_WRITE_LIMIT,
          pct: tursoWritePct,
          client: snapshot.clientWrites,
          server: snapshot.serverWrites,
        },
        {
          key: 'deletes',
          label: 'Exclusões (Hoje)',
          used: snapshot.deletes,
          limit: TURSO_MONTHLY_WRITE_LIMIT,
          pct: Math.min(
            100,
            Number(((snapshot.deletes / TURSO_MONTHLY_WRITE_LIMIT) * 100).toFixed(3))
          ),
          client: snapshot.clientDeletes,
          server: snapshot.serverDeletes,
        },
      ]
    : [
        {
          key: 'reads',
          label: 'Leituras',
          used: snapshot.reads,
          limit: snapshot.readLimit,
          pct: snapshot.readPct,
          client: snapshot.clientReads,
          server: snapshot.serverReads,
        },
        {
          key: 'writes',
          label: 'Gravações',
          used: snapshot.writes,
          limit: snapshot.writeLimit,
          pct: snapshot.writePct,
          client: snapshot.clientWrites,
          server: snapshot.serverWrites,
        },
        {
          key: 'deletes',
          label: 'Exclusões',
          used: snapshot.deletes,
          limit: snapshot.deleteLimit,
          pct: snapshot.deletePct,
          client: snapshot.clientDeletes,
          server: snapshot.serverDeletes,
        },
      ];

  const routeLabel = isTursoActive
    ? connectionSource === 'local'
      ? 'Offline (Fila local)'
      : 'Turso (libSQL em nuvem)'
    : snapshot.quotaBlocked
    ? 'Servidor em nuvem (Fallback ativo)'
    : snapshot.quotaSaverMode || connectionSource === 'server-fallback'
    ? 'Servidor em nuvem (Economia)'
    : connectionSource === 'local'
    ? 'Offline (Fila local)'
    : 'Firestore (Tempo real)';

  const largestFirstName = footprint.largestStudentName
    ? footprint.largestStudentName.split(' ')[0]
    : '—';

  return (
    <div className="relative shrink-0" ref={containerRef}>
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Status da cota diária do ${isTursoActive ? 'Turso' : 'Firebase'}: ${meta.fullLabel}, ${displayPct}%`}
        title={
          isTursoActive
            ? `Turso libSQL: ${meta.fullLabel} (${formatBytesCompact(footprint.totalEstimatedBytes)} / 5 GB)`
            : `Cota Firebase: ${meta.fullLabel} (${displayPct}%) · Renova em ${snapshot.resetInLabel}`
        }
        className={`relative flex items-center gap-2 min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${meta.triggerClass} ${
          open ? 'ring-1 ring-[#d9ac3c]/60' : ''
        }`}
      >
        <TriggerIcon className={`w-4 h-4 shrink-0 ${iconColorClass}`} />
        <span className="hidden md:inline tracking-wide">
          {isTursoActive
            ? 'Turso'
            : snapshot.quotaSaverMode && snapshot.severity === 'normal'
            ? 'Economia'
            : meta.shortLabel}
        </span>
        <span className="font-mono tabular-nums text-[11px] sm:text-xs font-bold">
          {!isTursoActive && snapshot.quotaBlocked ? '100%' : `${displayPct}%`}
        </span>
        <span
          aria-hidden="true"
          className="hidden lg:block w-8 h-1.5 rounded-full bg-black/50 overflow-hidden border border-white/10"
        >
          <span
            className={`block h-full rounded-full transition-all duration-300 ${meta.barClass}`}
            style={{ width: `${Math.max(displayPct > 0 ? 8 : 0, Math.min(100, displayPct))}%` }}
          />
        </span>
        {(effectiveSeverity === 'warning' ||
          effectiveSeverity === 'critical' ||
          effectiveSeverity === 'exceeded') && (
          <span
            aria-hidden="true"
            className={`w-2 h-2 rounded-full shrink-0 ${
              effectiveSeverity === 'exceeded'
                ? 'bg-red-400 animate-pulse'
                : effectiveSeverity === 'critical'
                ? 'bg-orange-400 animate-pulse'
                : 'bg-amber-400'
            }`}
          />
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={`Painel de Cota Diária do ${isTursoActive ? 'Turso' : 'Firebase'}`}
          className="fixed sm:absolute right-3 sm:right-0 top-[72px] sm:top-[calc(100%+10px)] w-[calc(100vw-24px)] sm:w-[396px] max-h-[calc(100vh-92px)] overflow-y-auto rounded-xl bg-[#130a0a] border border-[#3b1b18] shadow-[0_24px_60px_rgba(0,0,0,0.88)] z-50 text-[#f2e8d2]"
        >
          {/* Top Header */}
          <div className="px-4 py-3.5 border-b border-[#3b1b18] bg-[#1a0d0d] flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-cinzel text-xs font-bold tracking-wider text-[#f2e8d2] uppercase">
                  {isTursoActive ? 'Cota Diária Turso' : 'Cota Diária Firebase'}
                </h3>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wide ${meta.badgeClass}`}
                >
                  {effectiveSeverity === 'normal' ? (
                    <CheckCircle2 className="w-3 h-3" />
                  ) : (
                    <AlertTriangle className="w-3 h-3" />
                  )}
                  {meta.fullLabel}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#ab9a86] flex items-center gap-1.5">
                <Clock className="w-3 h-3 text-[#d9ac3c]/80 shrink-0" />
                {isTursoActive ? (
                  <span>
                    Turso Starter · Armazenamento{' '}
                    <strong className="font-mono tabular-nums text-[#e7dcc7]">
                      {formatBytesCompact(footprint.totalEstimatedBytes)}
                    </strong>{' '}
                    / 5 GB
                  </span>
                ) : (
                  <span>
                    Plano Spark · Renova em{' '}
                    <strong className="font-mono tabular-nums text-[#e7dcc7]">
                      {snapshot.resetInLabel}
                    </strong>{' '}
                    (00h PT)
                  </span>
                )}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => void handleRefreshTelemetry()}
                disabled={isRefreshingServer}
                title="Atualizar leitura do servidor"
                className="p-1.5 rounded-md text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#2a1615] transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingServer ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                aria-label="Fechar painel de cota"
                className="p-1.5 rounded-md text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#2a1615] transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="p-4 space-y-4">
            {/* Smart Alerts */}
            {combinedAlerts.length > 0 && (
              <div className="space-y-2">
                {combinedAlerts.map((alert) => {
                  const alertStyle =
                    alert.level === 'exceeded'
                      ? 'bg-red-950/40 border-red-500/45 text-red-100'
                      : alert.level === 'critical'
                      ? 'bg-orange-950/40 border-orange-500/45 text-orange-100'
                      : alert.level === 'warning'
                      ? 'bg-amber-950/35 border-amber-500/40 text-amber-100'
                      : 'bg-emerald-950/30 border-emerald-500/35 text-emerald-100';
                  return (
                    <div key={alert.id} className={`rounded-lg border p-3 ${alertStyle}`}>
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-bold leading-snug">{alert.title}</p>
                        {!snapshot.quotaSaverMode &&
                          (alert.level === 'warning' ||
                            alert.level === 'critical' ||
                            alert.level === 'exceeded') && (
                            <button
                              type="button"
                              onClick={handleToggleSaver}
                              className="shrink-0 px-2 py-1 rounded bg-[#d9ac3c] text-[#140a0a] text-[10px] font-bold hover:bg-[#e5be58] transition-colors whitespace-nowrap"
                            >
                              Ativar Economia
                            </button>
                          )}
                      </div>
                      <p className="mt-1 text-[11px] opacity-90 leading-relaxed">
                        {alert.description}
                      </p>
                      <p className="mt-1.5 text-[11px] font-medium opacity-80">
                        {alert.actionHint}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Daily Quota Bars */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#ab9a86]">
                  Consumo Registrado Hoje
                </span>
                <span className="font-mono tabular-nums text-[10px] text-[#8d7d6b]">
                  {snapshot.dayKey}
                </span>
              </div>

              {metrics.map((m) => {
                const pctWidth = Math.min(100, m.pct);
                return (
                  <div key={m.key} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-medium text-[#e7dcc7]">{m.label}</span>
                      <div className="flex items-baseline gap-2 font-mono tabular-nums">
                        <span className="text-[#f2e8d2] font-semibold">
                          {formatCount(m.used)}
                          <span className="text-[#8d7d6b] font-normal">
                            {' '}
                            / {formatCount(m.limit)}
                          </span>
                        </span>
                        <span className="text-[11px] text-[#ab9a86] w-11 text-right">
                          {m.pct.toFixed(1)}%
                        </span>
                      </div>
                    </div>
                    <div className="h-2 rounded-full bg-[#241414] overflow-hidden border border-[#3b1b18]/70">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${getMetricBarClass(
                          m.pct
                        )}`}
                        style={{ width: `${m.used > 0 ? Math.max(2, pctWidth) : 0}%` }}
                      />
                    </div>
                    {(m.client > 0 || m.server > 0) && (
                      <div className="flex items-center justify-between text-[10px] text-[#8d7d6b] font-mono tabular-nums">
                        <span>Navegador: {formatCount(m.client)}</span>
                        <span>Servidor: {formatCount(m.server)}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Synced Data Volume Management */}
            <div className="pt-3 border-t border-[#3b1b18]/80 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#ab9a86] flex items-center gap-1.5">
                  <HardDrive className="w-3.5 h-3.5 text-[#d9ac3c]" />
                  Volume Sincronizado
                </span>
                <span className="text-[11px] text-[#c7b7a3] font-mono tabular-nums">
                  {formatBytesCompact(footprint.totalEstimatedBytes)} total
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-left">
                <div className="py-2 px-2.5 rounded-lg bg-[#1c1010] border border-[#3b1b18]/70">
                  <p className="text-[10px] text-[#8d7d6b] uppercase tracking-wide">Alunos</p>
                  <p className="mt-0.5 text-sm font-bold font-mono tabular-nums text-[#f2e8d2]">
                    {footprint.studentCount}
                  </p>
                  <p className="text-[10px] text-[#ab9a86] truncate">
                    {footprint.pendingCount > 0
                      ? `+${footprint.pendingCount} solic.`
                      : 'Todos ativos'}
                  </p>
                </div>

                <div className="py-2 px-2.5 rounded-lg bg-[#1c1010] border border-[#3b1b18]/70">
                  <p className="text-[10px] text-[#8d7d6b] uppercase tracking-wide">Manifesto</p>
                  <p className="mt-0.5 text-sm font-bold font-mono tabular-nums text-[#f2e8d2]">
                    {formatBytesCompact(footprint.manifestBytes)}
                  </p>
                  <p className="text-[10px] text-[#ab9a86] font-mono tabular-nums">
                    {isTursoActive ? 'Turso SQL' : `${footprint.manifestPct}% de 1 MB`}
                  </p>
                </div>

                <div className="py-2 px-2.5 rounded-lg bg-[#1c1010] border border-[#3b1b18]/70">
                  <p className="text-[10px] text-[#8d7d6b] uppercase tracking-wide">Maior Doc</p>
                  <p
                    className={`mt-0.5 text-sm font-bold font-mono tabular-nums ${
                      !isTursoActive && footprint.largestStudentPct >= 75
                        ? 'text-amber-300'
                        : 'text-[#f2e8d2]'
                    }`}
                  >
                    {formatBytesCompact(footprint.largestStudentBytes)}
                  </p>
                  <p className="text-[10px] text-[#ab9a86] truncate" title={footprint.largestStudentName}>
                    {isTursoActive
                      ? largestFirstName
                      : `${largestFirstName} (${footprint.largestStudentPct}%)`}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-[#ab9a86] pt-0.5">
                <span className="flex items-center gap-1.5 min-w-0 truncate">
                  <Cloud className="w-3.5 h-3.5 text-[#d9ac3c] shrink-0" />
                  <span className="truncate">{routeLabel}</span>
                </span>
                {(pendingSyncCount > 0 || (!isTursoActive && backfill.total > 0)) && (
                  <span className="font-mono tabular-nums text-[10px] text-amber-300 shrink-0 ml-2">
                    Fila: {pendingSyncCount + (isTursoActive ? 0 : backfill.total)}
                  </span>
                )}
              </div>
            </div>

            {/* Interactive Quota Saver Mode Toggle (Firebase only) */}
            {!isTursoActive && (
              <div className="pt-3 border-t border-[#3b1b18]/80 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#f2e8d2] flex items-center gap-1.5">
                    <Leaf
                      className={`w-3.5 h-3.5 shrink-0 ${
                        snapshot.quotaSaverMode ? 'text-emerald-400' : 'text-[#ab9a86]'
                      }`}
                    />
                    Modo Economia de Cota
                  </p>
                  <p className="text-[11px] text-[#9b8a77] leading-snug mt-0.5">
                    Pausa listeners contínuos e agrupa gravações via servidor.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={snapshot.quotaSaverMode}
                  aria-label="Alternar Modo Economia de Cota"
                  onClick={handleToggleSaver}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors ${
                    snapshot.quotaSaverMode
                      ? 'bg-emerald-600 border-emerald-400/70'
                      : 'bg-[#2a1716] border-[#4e2724]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-[#f2e8d2] shadow transition-transform ${
                      snapshot.quotaSaverMode ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            )}

            {/* Footer Controls */}
            <div className="pt-3 border-t border-[#3b1b18]/80 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {!isTursoActive && snapshot.quotaBlocked ? (
                  <button
                    type="button"
                    onClick={() => void handleProbeRecovery()}
                    disabled={isProbingRecovery}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#d9ac3c] text-[#140a0a] hover:bg-[#e5be58] disabled:opacity-60 text-xs font-bold transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isProbingRecovery ? 'animate-spin' : ''}`} />
                    {isProbingRecovery ? 'Testando...' : 'Testar Reconexão'}
                  </button>
                ) : (
                  onRefreshSync && (
                    <button
                      type="button"
                      onClick={() => {
                        onRefreshSync();
                        onOpenChange(false);
                      }}
                      disabled={isSyncing}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2a1615] hover:bg-[#381d1b] border border-[#4e2724] text-[#f2e8d2] text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 text-[#d9ac3c] ${isSyncing ? 'animate-spin' : ''}`} />
                      Sincronizar
                    </button>
                  )
                )}

                {onOpenDiagnostics && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenChange(false);
                      onOpenDiagnostics();
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1c1010] hover:bg-[#2a1615] border border-[#3b1b18] text-[#c7b7a3] hover:text-[#f2e8d2] text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    Diagnóstico
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetLocal}
                  title="Zerar apenas a contagem local registrada neste navegador"
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] text-[#9b8a77] hover:text-[#f2e8d2] hover:bg-[#241312] transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  Zerar local
                </button>

                {isTursoActive ? (
                  <a
                    href="https://app.turso.tech/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#2a1615] hover:bg-[#3a1f1d] border border-[#d9ac3c]/40 text-[#d9ac3c] text-[11px] font-semibold transition-colors whitespace-nowrap"
                  >
                    Turso
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ) : (
                  snapshot.severity !== 'normal' && (
                    <a
                      href={FIREBASE_QUOTA_CONSOLE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#2a1615] hover:bg-[#3a1f1d] border border-[#d9ac3c]/40 text-[#d9ac3c] text-[11px] font-semibold transition-colors whitespace-nowrap"
                    >
                      Firebase
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
