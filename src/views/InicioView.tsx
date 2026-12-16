import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Student, TeamStore } from '../types';
import {
  LIFTS,
  formatBRL,
  formatDateBR,
  getPaymentStatus,
  getExerciseLoad,
  getMethodologyMeta,
  getRpeColorStyle,
  getExerciseRecordedRpeStats,
  getDivisionMeta,
  getEquipmentMeta,
  isCardioExercise,
  parseExercisePrescription,
  getExerciseSetsCount,
  findExerciseLibraryItem,
  getResolvedMethodPairs,
  formatMethodPairSummary,
  iso,
} from '../utils/calc';
import {
  markStudentWorkoutDeliverySeen,
  saveOfflineWeekSnapshot,
  loadOfflineWeekSnapshot,
  getOfflineWeekCachePath,
  OfflineWeekSnapshot,
} from '../utils/storage';
import { getVisibleAthleteNotes } from '../utils/athleteNotes';
import { appToast } from '../components/AppDialogHost';
import { DiarioBordo } from '../components/DiarioBordo';
import { StudentMacroProgressCard } from '../components/StudentMacroProgressCard';
import { CumulativeLoadDashboard } from '../components/CumulativeLoadDashboard';
import { WeeklyCheckpointCard } from '../components/WeeklyCheckpointCard';
import { StudentPlanSummaryCard } from '../components/StudentPlanSummaryCard';
import { AthleteNotesSection } from '../components/AthleteNotesSection';
import { analyzeStudentBlockFatigue } from '../utils/fatigueAndProgression';
import {
  AlertTriangle,
  Bell,
  Calendar,
  Smartphone,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CreditCard,
  Eye,
  EyeOff,
  Lock,
  Pin,
  WifiOff,
  HardDriveDownload,
  RefreshCw,
  CheckCircle2,
  LayoutGrid,
  ShieldCheck,
} from 'lucide-react';

interface InicioViewProps {
  store: TeamStore;
  student: Student;
  onUpdateStore: (newStore: TeamStore) => void;
  onOpenWorkoutSheet: (
    weekIndex: number,
    tabLabel: string,
    singleExercise?: boolean,
    exerciseIndex?: number,
    simplifiedPresentation?: boolean
  ) => void;
  onOpenVideoPlayer: (exerciseName: string, fallbackVideoUrl?: string) => void;
  onOpenImageZoom?: (exerciseName: string) => void;
  onTriggerRestTimer?: (seconds: number) => void;
  onOpenChatWithExercise?: (exerciseRef: string) => void;
  onNavigateToPeriodizacao?: () => void;
  onOpenDiet?: () => void;
}

export const InicioView: React.FC<InicioViewProps> = ({
  store,
  student,
  onUpdateStore,
  onOpenWorkoutSheet,
  onOpenVideoPlayer,
  onOpenImageZoom,
  onTriggerRestTimer,
  onOpenChatWithExercise,
  onNavigateToPeriodizacao,
  onOpenDiet,
}) => {
  const { weeks, rm } = student;
  const totalRm = LIFTS.reduce((acc, L) => acc + (rm[L] || 0), 0);

  // Calculate published & active week
  let activeWeekIndex = weeks.findIndex((w) => w.pub && !w.fin);
  if (activeWeekIndex < 0) {
    activeWeekIndex = weeks.map((w) => !!w.pub).lastIndexOf(true);
  }

  const activeWeek = activeWeekIndex >= 0 ? weeks[activeWeekIndex] : null;
  const activeBlockFatigueAlert = useMemo(() => {
    if (activeWeekIndex < 0) return null;
    const overview = analyzeStudentBlockFatigue(student, store.lib || []);
    const wk = overview.weeksByIndex[activeWeekIndex];
    const blk = overview.blockByWeekIndex[activeWeekIndex];
    if (wk?.level === 'critico') return wk;
    if (blk?.level === 'critico') return blk;
    if (wk?.level === 'atencao') return wk;
    if (blk?.level === 'atencao') return blk;
    return null;
  }, [student, store.lib, activeWeekIndex]);

  // Calculate new published weeks count since student last seen
  const unseenNewCount = weeks.filter(
    (w) => w.pub && w.pub > (student.seen || '')
  ).length;

  const handleMarkSeen = () => {
    const committed = markStudentWorkoutDeliverySeen(student.id);
    onUpdateStore(committed);
  };

  const paymentStat = getPaymentStatus(student);
  const sharedAthleteNotes = getVisibleAthleteNotes(student, 'a');
  const activeNoticeCount =
    (student.overdueMessage ? 1 : 0) +
    (unseenNewCount > 0 ? 1 : 0) +
    sharedAthleteNotes.length;

  const dueCountdownLabel = (() => {
    const due = student.pay?.due;
    if (!due) return 'Data não definida';
    const today = new Date(`${iso(new Date())}T12:00:00`);
    const dueDate = new Date(`${due}T12:00:00`);
    const diffDays = Math.round((dueDate.getTime() - today.getTime()) / 864e5);
    if (diffDays < 0) return `Vencido há ${-diffDays}d`;
    if (diffDays === 0) return 'Vence hoje';
    return `Faltam ${diffDays}d`;
  })();

  const [activeInicioTab, setActiveInicioTab] = useState<'geral' | 'offline'>('geral');
  const [showPaymentsPanel, setShowPaymentsPanel] = useState<boolean>(true);
  const [hidePaymentValues, setHidePaymentValues] = useState<boolean>(false);
  const [showFullPlanDetails, setShowFullPlanDetails] = useState<boolean>(false);
  const [avatarLoadError, setAvatarLoadError] = useState<boolean>(false);
  const [showNoticesPanel, setShowNoticesPanel] = useState<boolean>(
    () => Boolean(student.overdueMessage || unseenNewCount > 0 || sharedAthleteNotes.length > 0)
  );

  useEffect(() => {
    setAvatarLoadError(false);
  }, [student.id, student.photo]);

  useEffect(() => {
    setShowFullPlanDetails(false);
    setShowNoticesPanel(
      Boolean(student.overdueMessage || unseenNewCount > 0 || sharedAthleteNotes.length > 0)
    );
  }, [student.id]);
  const [selectedOfflineDay, setSelectedOfflineDay] = useState<string>('ALL');
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [offlineSnapshot, setOfflineSnapshot] = useState<OfflineWeekSnapshot | null>(null);
  const [offlineCacheSource, setOfflineCacheSource] = useState<'cache-storage' | 'local-storage' | 'none'>('none');
  const [isRefreshingOfflineCache, setIsRefreshingOfflineCache] = useState<boolean>(false);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const lastSavedSnapshotSigRef = useRef<string>('');

  // Load any previously cached snapshot (CacheFirst) on mount / student switch
  useEffect(() => {
    let active = true;
    setOfflineSnapshot(null);
    setOfflineCacheSource('none');
    lastSavedSnapshotSigRef.current = '';
    void loadOfflineWeekSnapshot(student.id).then(({ snapshot, source }) => {
      if (!active) return;
      if (snapshot) {
        lastSavedSnapshotSigRef.current = JSON.stringify({
          studentId: snapshot.studentId,
          studentName: snapshot.studentName,
          weekIndex: snapshot.weekIndex,
          week: snapshot.week,
          rm: snapshot.rm || {},
          techniqueNotes: snapshot.techniqueNotes || {},
        });
        setOfflineSnapshot(snapshot);
        setOfflineCacheSource(source);
      } else {
        setOfflineSnapshot(null);
        setOfflineCacheSource('none');
      }
    });
    return () => {
      active = false;
    };
  }, [student.id]);

  // Keep current active week mirrored in Cache Storage + localStorage automatically only when content actually changes
  useEffect(() => {
    if (!activeWeek || activeWeekIndex < 0) return;
    const contentSig = JSON.stringify({
      studentId: student.id,
      studentName: student.name,
      weekIndex: activeWeekIndex,
      week: activeWeek,
      rm: student.rm || {},
      techniqueNotes: student.techniqueNotes || {},
    });
    if (contentSig === lastSavedSnapshotSigRef.current) return;
    lastSavedSnapshotSigRef.current = contentSig;
    const nextSnapshot: OfflineWeekSnapshot = {
      studentId: student.id,
      studentName: student.name,
      weekIndex: activeWeekIndex,
      weekPhase: activeWeek.ph || '',
      week: activeWeek,
      rm: { ...(student.rm || {}) },
      techniqueNotes: { ...(student.techniqueNotes || {}) },
      savedAt: new Date().toISOString(),
    };
    void saveOfflineWeekSnapshot(nextSnapshot).then((saved) => {
      setOfflineSnapshot(saved);
      setOfflineCacheSource('cache-storage');
    });
  }, [student.id, student.name, activeWeekIndex, activeWeek, student.rm, student.techniqueNotes]);

  const handleRefreshOfflineCache = useCallback(async () => {
    if (isRefreshingOfflineCache) return;
    setIsRefreshingOfflineCache(true);
    try {
      const targetWeek = activeWeek || offlineSnapshot?.week || null;
      const targetIndex = activeWeek ? activeWeekIndex : (offlineSnapshot?.weekIndex ?? -1);
      if (targetWeek && targetIndex >= 0) {
        const saved = await saveOfflineWeekSnapshot({
          studentId: student.id,
          studentName: student.name,
          weekIndex: targetIndex,
          weekPhase: targetWeek.ph || '',
          week: targetWeek,
          rm: { ...(student.rm || offlineSnapshot?.rm || {}) },
          techniqueNotes: { ...(student.techniqueNotes || offlineSnapshot?.techniqueNotes || {}) },
          savedAt: new Date().toISOString(),
        });
        setOfflineSnapshot(saved);
        setOfflineCacheSource('cache-storage');
      }
      // Reinforce Service Worker CacheFirst route in production builds
      if (import.meta.env.PROD) {
        void import('./PeriodizacaoView').catch(() => {});
        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
          void fetch(getOfflineWeekCachePath(student.id)).catch(() => {});
        }
      }
      appToast('Treinos da semana atual salvos no cache offline!', 'success');
    } finally {
      setIsRefreshingOfflineCache(false);
    }
  }, [isRefreshingOfflineCache, activeWeek, activeWeekIndex, offlineSnapshot, student]);

  // Resolved offline week (prefers live store week, falls back transparently to Cache Storage snapshot)
  const offlineDisplayWeek = activeWeek || offlineSnapshot?.week || null;
  const offlineDisplayWeekIndex = activeWeek ? activeWeekIndex : (offlineSnapshot?.weekIndex ?? -1);
  const offlineDisplayRm = activeWeek ? rm : (offlineSnapshot?.rm || rm);
  const offlineDisplayNotes = activeWeek
    ? (student.techniqueNotes || {})
    : (offlineSnapshot?.techniqueNotes || {});

  let offlineDoneSets = 0;
  let offlineTotalSets = 0;
  if (offlineDisplayWeek) {
    offlineDisplayWeek.ex.forEach((x) => {
      const s = getExerciseSetsCount(x, store.lib);
      offlineTotalSets += s;
      const dnMap = x.dn || {};
      offlineDoneSets += Math.min(s, Object.keys(dnMap).filter((k) => k.startsWith('s') && dnMap[k]).length);
    });
  }
  const offlineProgressPercent =
    offlineTotalSets > 0 ? Math.round((offlineDoneSets / offlineTotalSets) * 100) : 0;

  // Next uncompleted workout tab & exercise for 1-tap dynamic workout launch
  const smartNextTab = activeWeek
    ? activeWeek.tr.find((t) => !activeWeek.completedTabs?.includes(t)) || activeWeek.tr[0] || 'A'
    : 'A';
  const smartNextExIdx = (() => {
    if (!activeWeek) return 0;
    const dayEx = activeWeek.ex.filter((x) => x.d === smartNextTab);
    const pendingIdx = dayEx.findIndex((exItem) => {
      const total = getExerciseSetsCount(exItem, store.lib);
      const dnMap = exItem.dn || {};
      const done = Object.keys(dnMap).filter((k) => k.startsWith('s') && dnMap[k]).length;
      return total === 0 || done < total;
    });
    return pendingIdx >= 0 ? pendingIdx : 0;
  })();
  const nextTabExerciseCount = activeWeek
    ? activeWeek.ex.filter((exercise) => exercise.d === smartNextTab).length
    : 0;

  return (
    <div className="space-y-3 sm:space-y-4 animate-fade-in">
      <div className="card-viking p-3.5 sm:p-5 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="order-1 flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
          <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-full border-2 border-[#d9ac3c] bg-[#211312] overflow-hidden flex items-center justify-center font-cinzel text-xl sm:text-2xl font-bold text-[#d9ac3c] flex-none shadow-md">
            {student.photo && !avatarLoadError ? (
              <img
                src={student.photo}
                alt={student.name}
                className="w-full h-full object-cover"
                onError={() => setAvatarLoadError(true)}
              />
            ) : (
              student.name[0] || '?'
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-cinzel text-base sm:text-xl font-bold text-[#f2e8d2] truncate">
              Olá, {student.name.split(' ')[0]}!
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-xs text-[#ab9a86] font-semibold">
              <span className="uppercase tracking-wider truncate">
                {student.mod}
                {student.mod === 'Powerlifting'
                  ? ` · ${getDivisionMeta(student.division).badge}`
                  : ''}
              </span>
              <span aria-hidden="true" className="text-[#3b1b18]">·</span>
              <span className="text-[#d9ac3c] font-bold tabular-nums whitespace-nowrap">
                1RM: {totalRm} kg
              </span>
            </div>
          </div>
        </div>

        {activeWeek && (
          <div className="order-2 sm:order-3 w-full rounded-xl border border-[#d9ac3c]/25 bg-[#150c0c]/70 p-3 sm:p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-[#ab9a86]">
                  Treino atual
                </span>
                <p className="truncate text-sm font-bold text-[#f2e8d2]">
                  Semana {activeWeekIndex + 1}
                  {activeWeek.ph ? ` · ${activeWeek.ph}` : ''}
                </p>
              </div>
              <span className="shrink-0 rounded-full border border-[#d9ac3c]/40 bg-[#d9ac3c]/10 px-2.5 py-1 text-xs font-black tabular-nums text-[#d9ac3c]">
                {offlineProgressPercent}%
              </span>
            </div>
            <div
              className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#080505]"
              role="progressbar"
              aria-label="Progresso do treino semanal"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={offlineProgressPercent}
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#c0261c] via-[#d9ac3c] to-[#e8c056] transition-all duration-300"
                style={{ width: `${offlineProgressPercent}%` }}
              />
            </div>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10px] text-[#ab9a86]">
              <span>{offlineDoneSets}/{offlineTotalSets} séries concluídas</span>
              <span>
                Próximo: Treino {smartNextTab} · {nextTabExerciseCount} exercícios
              </span>
            </div>
          </div>
        )}

        {!activeWeek && (
          <div className="order-2 w-full rounded-xl border border-[#3b1b18] bg-[#150c0c]/70 px-3.5 py-3 text-xs text-[#ab9a86]">
            Aguardando seu treinador publicar o ciclo de treinos.
          </div>
        )}

        {activeWeek && activeBlockFatigueAlert && (
          <div
            role="alert"
            className={`order-4 w-full rounded-xl border p-3 flex items-start gap-2.5 text-xs ${
              activeBlockFatigueAlert.level === 'critico'
                ? 'bg-[#2a0c0b] border-[#c0261c]/75 text-red-100'
                : 'bg-amber-950/45 border-amber-500/55 text-amber-100'
            }`}
          >
            <AlertTriangle
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                activeBlockFatigueAlert.level === 'critico' ? 'text-red-300' : 'text-amber-300'
              }`}
            />
            <div className="min-w-0 space-y-0.5">
              <strong className="font-bold block">
                {activeBlockFatigueAlert.headline}
              </strong>
              <p className="text-[11px] opacity-90 leading-snug">
                {activeBlockFatigueAlert.studentGuidance}
              </p>
            </div>
          </div>
        )}

        {activeWeek && activeWeekIndex >= 0 && (
          <button
            type="button"
            onClick={() =>
              onOpenWorkoutSheet(activeWeekIndex, smartNextTab, true, smartNextExIdx, true)
            }
            className="order-3 sm:order-2 w-full sm:w-auto min-h-[42px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold flex items-center justify-center gap-1.5 hover:brightness-110 shadow-md cursor-pointer shrink-0 whitespace-nowrap"
            title={`Abrir apresentação focada do Treino ${smartNextTab}`}
          >
            <Smartphone className="w-4 h-4 shrink-0" />
            <span>Apresentação · Treino {smartNextTab}</span>
            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        )}
      </div>

      {/* Navigation Tabs inside Início */}
      <div
        role="tablist"
        aria-label="Seções do Início"
        className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#140b0b] border border-[#3b1b18]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeInicioTab === 'geral'}
          onClick={() => setActiveInicioTab('geral')}
          className={`min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeInicioTab === 'geral'
              ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] shadow-sm'
              : 'text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#1e1210]'
          }`}
        >
          <LayoutGrid className="w-4 h-4 shrink-0" />
          <span className="truncate">Visão Geral</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeInicioTab === 'offline'}
          onClick={() => {
            setActiveInicioTab('offline');
            if (import.meta.env.PROD) {
              void import('./PeriodizacaoView').catch(() => {});
              if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
                void fetch(getOfflineWeekCachePath(student.id)).catch(() => {});
              }
            }
          }}
          className={`min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeInicioTab === 'offline'
              ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] shadow-sm'
              : 'text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#1e1210]'
          }`}
        >
          {!isOnline ? (
            <WifiOff
              className={`w-4 h-4 shrink-0 ${
                activeInicioTab === 'offline' ? 'text-[#17130a]' : 'text-amber-400'
              }`}
            />
          ) : (
            <HardDriveDownload
              className={`w-4 h-4 shrink-0 ${
                activeInicioTab === 'offline' ? 'text-[#17130a]' : 'text-[#34d399]'
              }`}
            />
          )}
          <span className="truncate sm:hidden">Modo Offline</span>
          <span className="hidden sm:inline truncate">Acesso Rápido Offline</span>
          {!isOnline ? (
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                activeInicioTab === 'offline'
                  ? 'bg-black/20 text-[#17130a]'
                  : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
              }`}
            >
              Offline
            </span>
          ) : offlineDisplayWeekIndex >= 0 ? (
            <span
              className={`hidden sm:inline px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                activeInicioTab === 'offline'
                  ? 'bg-black/20 text-[#17130a]'
                  : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
              }`}
            >
              Sem. {offlineDisplayWeekIndex + 1}
            </span>
          ) : null}
        </button>
      </div>

      {/* Quick shortcut banner when offline on Visão Geral */}
      {!isOnline && activeInicioTab === 'geral' && offlineDisplayWeek && (
        <div className="card-viking p-3.5 border-amber-500/50 bg-[#1e120d] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 text-xs text-[#f2e8d2]">
            <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Sem conexão ativa. Acesse os treinos da Semana {offlineDisplayWeekIndex + 1} direto do cache local.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveInicioTab('offline')}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#d9ac3c] text-[#17130a] text-xs font-bold shrink-0 cursor-pointer hover:brightness-110"
          >
            Abrir Acesso Offline
          </button>
        </div>
      )}

      {activeInicioTab === 'offline' ? (
        <div className="space-y-4 animate-fade-in">
          {/* Offline Readiness & Cache Card */}
          <div className="card-viking p-4 sm:p-5 space-y-3 border-[#d9ac3c]/50">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-cinzel text-lg sm:text-xl font-bold text-[#f2e8d2]">
                    Acesso Rápido Offline
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-bold border inline-flex items-center gap-1 ${
                      !isOnline
                        ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                        : 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                    }`}
                  >
                    {!isOnline ? (
                      <>
                        <WifiOff className="w-3 h-3" />
                        <span>Sem conexão · Cache local</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Pronto para uso offline</span>
                      </>
                    )}
                  </span>
                </div>
                <p className="text-xs text-[#ab9a86]">
                  {offlineDisplayWeek
                    ? `Semana ${offlineDisplayWeekIndex + 1} (${offlineDisplayWeek.ph}) salva no dispositivo com leitura instantânea mesmo sem internet.`
                    : 'Nenhuma semana ativa salva localmente no momento.'}
                </p>
                {offlineSnapshot?.savedAt && (
                  <p className="text-[11px] text-[#9b8a77] tabular-nums">
                    Último salvamento offline:{' '}
                    {new Date(offlineSnapshot.savedAt).toLocaleString('pt-BR', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    {offlineCacheSource === 'cache-storage' ? ' · Armazenamento CacheFirst ativo' : ''}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={handleRefreshOfflineCache}
                disabled={isRefreshingOfflineCache || !offlineDisplayWeek}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 hover:border-[#d9ac3c] text-[#d9ac3c] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingOfflineCache ? 'animate-spin' : ''}`} />
                <span>{isRefreshingOfflineCache ? 'Salvando...' : 'Atualizar Cache'}</span>
              </button>
            </div>

            {offlineDisplayWeek && (
              <>
                <div className="flex items-center justify-between text-xs text-[#c2b29d] pt-1 tabular-nums">
                  <span>
                    Progresso da semana: <strong className="text-[#f2e8d2]">{offlineDoneSets}/{offlineTotalSets} séries</strong>
                  </span>
                  <span className="font-bold text-[#d9ac3c]">{offlineProgressPercent}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#211312] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#c0261c] to-[#d9ac3c] transition-all duration-300"
                    style={{ width: `${offlineProgressPercent}%` }}
                  />
                </div>

                {/* Day Filter Pills */}
                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSelectedOfflineDay('ALL')}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                      selectedOfflineDay === 'ALL'
                        ? 'bg-[#d9ac3c] border-[#d9ac3c] text-[#17130a]'
                        : 'bg-[#1a0f0e] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                    }`}
                  >
                    Todos ({offlineDisplayWeek.tr.length})
                  </button>
                  {(() => {
                    const firstIncompleteOfflineIdx = offlineDisplayWeek.tr.findIndex(
                      (tab) => !offlineDisplayWeek.completedTabs?.includes(tab)
                    );
                    const firstIncompleteOfflineTab =
                      firstIncompleteOfflineIdx >= 0
                        ? offlineDisplayWeek.tr[firstIncompleteOfflineIdx]
                        : null;
                    return offlineDisplayWeek.tr.map((L, tabIdx) => {
                      const count = offlineDisplayWeek.ex.filter((x) => x.d === L).length;
                      const doneTab = Boolean(offlineDisplayWeek.completedTabs?.includes(L));
                      const isLockedOfflineTab =
                        !doneTab &&
                        firstIncompleteOfflineIdx >= 0 &&
                        tabIdx > firstIncompleteOfflineIdx;
                      return (
                        <button
                          key={L}
                          type="button"
                          disabled={isLockedOfflineTab}
                          onClick={() => setSelectedOfflineDay(L)}
                          title={
                            isLockedOfflineTab && firstIncompleteOfflineTab
                              ? `Conclua o Treino ${firstIncompleteOfflineTab} para liberar o Treino ${L}`
                              : undefined
                          }
                          className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                            isLockedOfflineTab
                              ? 'bg-[#120a0a] border-[#2c1513] text-[#7a6b5b] opacity-60 cursor-not-allowed'
                              : selectedOfflineDay === L
                              ? 'bg-[#d9ac3c] border-[#d9ac3c] text-[#17130a] cursor-pointer'
                              : 'bg-[#1a0f0e] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer'
                          }`}
                        >
                          Treino {L} ({count})
                          {doneTab ? ' ✔' : isLockedOfflineTab ? ' 🔒' : ''}
                        </button>
                      );
                    });
                  })()}
                </div>
              </>
            )}
          </div>

          {/* Current Week Workouts List (100% Offline-Readable) */}
          {offlineDisplayWeek ? (() => {
            const firstIncompleteOfflineIdx = offlineDisplayWeek.tr.findIndex(
              (tab) => !offlineDisplayWeek.completedTabs?.includes(tab)
            );
            const firstIncompleteOfflineTab =
              firstIncompleteOfflineIdx >= 0
                ? offlineDisplayWeek.tr[firstIncompleteOfflineIdx]
                : null;
            return offlineDisplayWeek.tr
              .filter((L) => selectedOfflineDay === 'ALL' || selectedOfflineDay === L)
              .map((L) => {
                const tabIdx = offlineDisplayWeek.tr.indexOf(L);
                const dayEx = offlineDisplayWeek.ex.filter((x) => x.d === L);
                const dayTotalSets = dayEx.reduce(
                  (acc, exItem) => acc + getExerciseSetsCount(exItem, store.lib),
                  0
                );
                const dayDoneSets = dayEx.reduce((acc, exItem) => {
                  const dnMap = exItem.dn || {};
                  return acc + Object.keys(dnMap).filter((k) => k.startsWith('s') && dnMap[k]).length;
                }, 0);
                const isTabCompleted = Boolean(offlineDisplayWeek.completedTabs?.includes(L));
                const isTabLocked =
                  !isTabCompleted &&
                  firstIncompleteOfflineIdx >= 0 &&
                  tabIdx > firstIncompleteOfflineIdx;

                return (
                  <div
                    key={L}
                    className={`card-viking p-4 sm:p-5 space-y-3 ${isTabLocked ? 'opacity-75' : ''}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Calendar className="w-4 h-4 text-[#d9ac3c]" />
                        <h4 className="font-cinzel text-lg sm:text-xl font-bold text-[#d9ac3c]">
                          Treino {L}
                        </h4>
                        {isTabCompleted && (
                          <span className="px-2 py-0.5 rounded bg-[#d9ac3c] text-black text-[10px] font-bold">
                            ✔ Concluído
                          </span>
                        )}
                        {isTabLocked && firstIncompleteOfflineTab && (
                          <span className="px-2 py-0.5 rounded bg-[#211312] border border-[#3b1b18] text-[#d9ac3c] text-[10px] font-semibold">
                            🔒 Conclua o Treino {firstIncompleteOfflineTab} para liberar
                          </span>
                        )}
                        <span className="text-xs text-[#ab9a86] font-semibold tabular-nums">
                          {dayEx.length} ex · {dayDoneSets}/{dayTotalSets} séries
                        </span>
                      </div>

                      {!isTabLocked && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenWorkoutSheet(offlineDisplayWeekIndex, L, true, 0)
                            }
                            className="min-h-[42px] px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:brightness-110"
                          >
                            <Smartphone className="w-3.5 h-3.5" />
                            <span>1 por vez</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenWorkoutSheet(offlineDisplayWeekIndex, L, false)
                            }
                            className="min-h-[42px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] text-xs font-bold cursor-pointer"
                          >
                            Abrir Lista
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2">
                      {dayEx.length === 0 ? (
                        <p className="text-xs text-[#ab9a86] py-3">
                          Nenhum exercício prescrito para o Treino {L}.
                        </p>
                      ) : (
                        dayEx.map((x, idx) => {
                          const targetKg = getExerciseLoad(
                            { ...student, rm: offlineDisplayRm },
                            x
                          );
                          const methodMeta = getMethodologyMeta(x.method);
                          const equipMeta = getEquipmentMeta(x.equip);
                          const rpeStats = getExerciseRecordedRpeStats(x);
                          const rpeStyle =
                            rpeStats.effectiveRpe !== null
                              ? getRpeColorStyle(rpeStats.effectiveRpe)
                              : null;
                          const libItem = findExerciseLibraryItem(x.n, store.lib);
                          const isCardio = isCardioExercise(x.n, store.lib);
                          const isRpg = libItem?.g === 'RPG' || Boolean(x.rpgChain);
                          const parsedRx = parseExercisePrescription(
                            x.sr,
                            isCardio,
                            (x.mobilityMode || libItem?.mobilityMode) === 'isometria' || isRpg
                          );
                          const totalSetsCount = parsedRx.setsCount;
                          const dnMap = x.dn || {};
                          const doneSetsCount = Object.keys(dnMap).filter(
                            (k) => k.startsWith('s') && dnMap[k]
                          ).length;
                          const isAllDone = totalSetsCount > 0 && doneSetsCount >= totalSetsCount;
                          const noteText = offlineDisplayNotes[x.n]?.trim();

                          return (
                            <button
                              key={`${L}_${idx}_${x.n}`}
                              type="button"
                              disabled={isTabLocked}
                              onClick={() =>
                                onOpenWorkoutSheet(offlineDisplayWeekIndex, L, true, idx)
                              }
                              style={
                                rpeStyle
                                  ? {
                                      backgroundImage: rpeStyle.rowGradient,
                                      borderColor: rpeStyle.borderColor,
                                    }
                                  : undefined
                              }
                              className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                                isTabLocked
                                  ? 'bg-[#160d0c] border-[#2c1513] cursor-not-allowed'
                                  : isAllDone
                                  ? 'bg-[#2a2008] border-[#d9ac3c]/50 cursor-pointer'
                                  : 'bg-[#211312] border-[#3b1b18] hover:border-[#d9ac3c]/60 cursor-pointer'
                              }`}
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <strong className="text-base sm:text-lg font-bold text-[#f2e8d2]">
                                    {x.n}
                                  </strong>
                                  {equipMeta && (
                                    <span
                                      className={`px-2 py-0.5 rounded text-[11px] font-bold border ${equipMeta.badgeBg} ${equipMeta.badgeBorder}`}
                                      style={{ color: equipMeta.color }}
                                    >
                                      {equipMeta.badge}
                                    </span>
                                  )}
                                  {methodMeta && (() => {
                                    const offlinePairSummary = formatMethodPairSummary(x);
                                    return (
                                      <span
                                        className={`px-2 py-0.5 rounded text-[11px] font-bold border ${methodMeta.badgeBg} ${methodMeta.badgeBorder}`}
                                        style={{ color: methodMeta.color }}
                                      >
                                        {methodMeta.shortLabel}
                                        {offlinePairSummary ? ` · ${offlinePairSummary}` : ''}
                                      </span>
                                    );
                                  })()}
                                  {isAllDone && (
                                    <span className="px-2 py-0.5 rounded text-[11px] bg-[#d9ac3c] text-black font-bold">
                                      Concluído
                                    </span>
                                  )}
                                </div>
                                <div className="text-sm text-[#c2b29d] tabular-nums">
                                  {parsedRx.displaySummary}
                                  {targetKg ? ` · ${targetKg} kg` : ''} · RPE{' '}
                                  {x.r || (isCardio ? 7 : 8)}
                                  {totalSetsCount > 0 && (
                                    <span className="text-[#d9ac3c] ml-1.5 font-semibold">
                                      ({doneSetsCount}/{totalSetsCount})
                                    </span>
                                  )}
                                </div>
                                {(() => {
                                  const offPairs = getResolvedMethodPairs(x, x.sr || '3x12');
                                  if (!methodMeta?.supportsPairing || offPairs.length === 0) return null;
                                  return (
                                    <div className="space-y-0.5 text-xs text-[#6fa8bf] pt-0.5">
                                      {offPairs.map((pair, pIdx) => (
                                        <div key={pIdx} className="truncate">
                                          {pIdx + 2}º {pair.n} · {pair.sr || x.sr}
                                          {pair.k ? ` · ${pair.k} kg` : ''}
                                        </div>
                                      ))}
                                    </div>
                                  );
                                })()}
                                {noteText && (
                                  <div className="text-xs text-[#e8c056] flex items-center gap-1">
                                    <Pin className="w-3 h-3 shrink-0" />
                                    <span className="truncate">{noteText}</span>
                                  </div>
                                )}
                              </div>
                              <ChevronRight className="w-5 h-5 text-[#ab9a86] shrink-0" />
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              });
          })() : (
            <div className="card-viking p-8 text-center text-[#ab9a86] space-y-2">
              <p>Nenhum treino disponível offline no momento.</p>
              <p className="text-xs">
                Conecte-se uma vez para baixar a semana atual publicada pelo seu treinador.
              </p>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Pagamentos & Avisos Visibility Strip */}
          <section aria-label="Pagamentos e Avisos" className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#140b0b] border border-[#3b1b18]">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#ab9a86]">
                Visibilidade na Entrada
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowPaymentsPanel((prev) => !prev)}
                  aria-pressed={showPaymentsPanel}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    showPaymentsPanel
                      ? 'bg-[#211512] border-[#d9ac3c]/60 text-[#f2e8d2]'
                      : 'bg-[#110808] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5 text-[#d9ac3c]" />
                  <span>Pagamentos</span>
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: student.blocked ? '#c0261c' : paymentStat.c }}
                  />
                  {showPaymentsPanel ? (
                    <ChevronUp className="w-3 h-3 text-[#ab9a86]" />
                  ) : (
                    <ChevronDown className="w-3 h-3 text-[#ab9a86]" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setShowNoticesPanel((prev) => !prev)}
                  aria-pressed={showNoticesPanel}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    showNoticesPanel
                      ? 'bg-[#211512] border-[#d9ac3c]/60 text-[#f2e8d2]'
                      : 'bg-[#110808] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                  }`}
                >
                  <Bell
                    className={`w-3.5 h-3.5 ${
                      student.overdueMessage
                        ? 'text-[#f87171]'
                        : activeNoticeCount > 0
                        ? 'text-[#d9ac3c]'
                        : 'text-[#ab9a86]'
                    }`}
                  />
                  <span>Avisos ({activeNoticeCount})</span>
                  {showNoticesPanel ? (
                    <ChevronUp className="w-3 h-3 text-[#ab9a86]" />
                  ) : (
                    <ChevronDown className="w-3 h-3 text-[#ab9a86]" />
                  )}
                </button>
              </div>
            </div>

            {/* Payments Quick Visibility Card */}
            {showPaymentsPanel && (
              showFullPlanDetails ? (
                <div className="space-y-1.5 animate-fade-in">
                  <StudentPlanSummaryCard student={student} compact={true} />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setShowFullPlanDetails(false)}
                      className="text-[11px] font-semibold text-[#ab9a86] hover:text-[#d9ac3c] cursor-pointer px-2 py-1"
                    >
                      Recolher detalhes do plano ↑
                    </button>
                  </div>
                </div>
              ) : (
                <div className="card-viking px-3.5 py-3 sm:px-4 flex flex-wrap items-center justify-between gap-2.5 animate-fade-in">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                    <span
                      className="px-2.5 py-0.5 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 whitespace-nowrap"
                      style={{
                        color: student.blocked ? '#c0261c' : paymentStat.c,
                        borderColor: student.blocked ? '#c0261c' : paymentStat.c,
                      }}
                    >
                      {student.blocked ? (
                        <Lock className="w-3 h-3" />
                      ) : paymentStat.k === 'ok' ? (
                        <ShieldCheck className="w-3 h-3" />
                      ) : (
                        <Calendar className="w-3 h-3" />
                      )}
                      <span>{student.blocked ? 'Bloqueado' : paymentStat.t}</span>
                    </span>

                    <div className="text-xs text-[#f2e8d2] font-semibold tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{student.pay?.plan || 'Mensal'}</span>
                      <span className="text-[#3b1b18]">·</span>
                      <span className="text-[#d9ac3c] font-bold">
                        {hidePaymentValues ? 'R$ •••••' : formatBRL(student.pay?.val || 0)}
                      </span>
                      <span className="text-[#3b1b18]">·</span>
                      <span className="text-[#ab9a86]">
                        Venc.{' '}
                        <strong className="text-[#f2e8d2]">
                          {student.pay?.due ? formatDateBR(student.pay.due) : '—'}
                        </strong>{' '}
                        ({dueCountdownLabel})
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 ml-auto">
                    <button
                      type="button"
                      onClick={() => setHidePaymentValues((prev) => !prev)}
                      title={hidePaymentValues ? 'Mostrar valor do plano' : 'Ocultar valor do plano'}
                      aria-label={hidePaymentValues ? 'Mostrar valor do plano' : 'Ocultar valor do plano'}
                      className="p-1.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-[#ab9a86] hover:text-[#d9ac3c] cursor-pointer transition-colors"
                    >
                      {hidePaymentValues ? (
                        <Eye className="w-3.5 h-3.5" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowFullPlanDetails(true)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c]/60 text-[11px] font-semibold text-[#d9ac3c] cursor-pointer whitespace-nowrap transition-colors"
                    >
                      Ver histórico e detalhes
                    </button>
                  </div>
                </div>
              )
            )}

            {/* Notices & Coach Shared Notes Visibility Panel */}
            {showNoticesPanel && (
              <div className="space-y-2.5 animate-fade-in">
                {student.overdueMessage && (
                  <div className="card-viking p-3 sm:p-3.5 border-[#c0261c] bg-gradient-to-r from-[#3b1313] to-[#1c0a0a] flex items-start gap-2.5 shadow-md">
                    <AlertTriangle className="w-4 h-4 text-[#f87171] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <strong className="font-cinzel text-xs sm:text-sm font-bold text-[#f87171] block">
                        Aviso do Treinador · Pendência Financeira
                      </strong>
                      <p className="text-xs text-[#f2e8d2] leading-relaxed mt-0.5">
                        {student.overdueMessage}
                      </p>
                    </div>
                  </div>
                )}

                {unseenNewCount > 0 && (
                  <div className="card-viking p-3 sm:p-3.5 border-[#d9ac3c] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 bg-gradient-to-r from-[#2e1d08] to-[#1a100e] shadow-md">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-[#d9ac3c]/20 border border-[#d9ac3c] flex items-center justify-center flex-none">
                        <Bell className="w-4 h-4 text-[#d9ac3c]" />
                      </div>
                      <div>
                        <strong className="text-xs sm:text-sm text-[#f2e8d2] block font-cinzel">
                          Novo Treino Postado! ({unseenNewCount} semana{unseenNewCount === 1 ? '' : 's'})
                        </strong>
                        <span className="text-[11px] text-[#ab9a86]">
                          Disponível no mapa da periodização.
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 self-end sm:self-center">
                      <button
                        type="button"
                        onClick={() => {
                          handleMarkSeen();
                          if (onNavigateToPeriodizacao) {
                            onNavigateToPeriodizacao();
                          } else if (activeWeekIndex >= 0) {
                            onOpenWorkoutSheet(activeWeekIndex, activeWeek?.tr?.[0] || 'A');
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#d9ac3c] text-black font-bold text-xs hover:brightness-110 flex items-center gap-1 cursor-pointer"
                      >
                        <span>Ver no Mapa</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={handleMarkSeen}
                        className="px-2.5 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] text-xs font-semibold cursor-pointer"
                      >
                        Dispensar
                      </button>
                    </div>
                  </div>
                )}

                <AthleteNotesSection
                  student={student}
                  viewerRole="a"
                  readOnly={true}
                  onUpdateStore={onUpdateStore}
                  compact={true}
                />

                {activeNoticeCount === 0 && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-xs text-[#ab9a86] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Nenhum aviso ou anotação pendente do treinador no momento.</span>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Diário de Bordo Pré-Treino */}
          <DiarioBordo
            store={store}
            student={student}
            onUpdateStore={onUpdateStore}
            canEdit={true}
            compact={true}
          />

          {/* Checkpoint Semanal (Peso Corporal & Notas do Final de Semana) */}
          {activeWeek && (
            <WeeklyCheckpointCard
              student={student}
              week={activeWeek}
              weekIndex={activeWeekIndex}
              onUpdateStore={onUpdateStore}
            />
          )}

          {/* Dashboard de Progressão de Carga Total Acumulada ao Longo das Semanas */}
          <CumulativeLoadDashboard
            student={student}
            lib={store.lib}
            onSelectWeek={(wkIdx) => {
              const targetWeek = student.weeks[wkIdx];
              const firstTab = targetWeek?.tr?.[0] || 'A';
              onOpenWorkoutSheet(wkIdx, firstTab, false);
            }}
            onNavigateToPeriodizacao={onNavigateToPeriodizacao}
          />

          {/* Progresso Diário de Macronutrientes e Objetivo Calórico */}
          <StudentMacroProgressCard
            student={student}
            onOpenMeals={onOpenDiet}
            onOpenCalculator={onOpenDiet}
          />
        </>
      )}
    </div>
  );
};
