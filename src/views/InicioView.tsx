import React, { useState, useEffect, useCallback, useRef } from 'react';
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
  findExerciseVideoItem,
  getResolvedMethodPairs,
  formatMethodPairSummary,
  getSafeExternalVideoUrl,
} from '../utils/calc';
import {
  markStudentWorkoutDeliverySeen,
  saveOfflineWeekSnapshot,
  loadOfflineWeekSnapshot,
  getOfflineWeekCachePath,
  OfflineWeekSnapshot,
} from '../utils/storage';
import { exportWorkoutPDF } from '../utils/pdf';
import { appToast } from '../components/AppDialogHost';
import { DiarioBordo } from '../components/DiarioBordo';
import { ExerciseVideoPlayer } from '../components/ExerciseVideoPlayer';
import { StudentMacroProgressCard } from '../components/StudentMacroProgressCard';
import { WeeklyCheckpointCard } from '../components/WeeklyCheckpointCard';
import {
  Bell,
  Calendar,
  Play,
  Smartphone,
  ChevronRight,
  Pin,
  FileDown,
  Eye,
  EyeOff,
  Sparkles,
  X,
  WifiOff,
  HardDriveDownload,
  RefreshCw,
  CheckCircle2,
  LayoutGrid,
  ExternalLink,
} from 'lucide-react';

interface InicioViewProps {
  store: TeamStore;
  student: Student;
  onUpdateStore: (newStore: TeamStore) => void;
  onOpenWorkoutSheet: (weekIndex: number, tabLabel: string, singleExercise?: boolean, exerciseIndex?: number) => void;
  onOpenVideoPlayer: (exerciseName: string, fallbackVideoUrl?: string) => void;
  onNavigateToPeriodizacao?: () => void;
  onOpenDiet?: () => void;
}

export const InicioView: React.FC<InicioViewProps> = ({
  store,
  student,
  onUpdateStore,
  onOpenWorkoutSheet,
  onOpenVideoPlayer,
  onNavigateToPeriodizacao,
  onOpenDiet,
}) => {
  const { weeks, rm } = student;
  const totalRm = LIFTS.reduce((acc, L) => acc + (rm[L] || 0), 0);
  const [showObsDetails, setShowObsDetails] = useState<boolean>(() => {
    try {
      return localStorage.getItem('tj_show_obs_details_v1') !== '0';
    } catch (e) {
      return true;
    }
  });
  const [openInlineVideos, setOpenInlineVideos] = useState<Record<string, boolean>>({});
  const toggleShowObsDetails = () => {
    setShowObsDetails((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('tj_show_obs_details_v1', next ? '1' : '0');
      } catch (e) {}
      return next;
    });
  };

  // Calculate published & active week
  const publishedWeeks = weeks.filter((w) => !!w.pub);
  let activeWeekIndex = weeks.findIndex((w) => w.pub && !w.fin);
  if (activeWeekIndex < 0) {
    activeWeekIndex = weeks.map((w) => !!w.pub).lastIndexOf(true);
  }

  const activeWeek = activeWeekIndex >= 0 ? weeks[activeWeekIndex] : null;

  // Calculate new published weeks count since student last seen
  const unseenNewCount = weeks.filter(
    (w) => w.pub && w.pub > (student.seen || '')
  ).length;

  const handleMarkSeen = () => {
    const committed = markStudentWorkoutDeliverySeen(student.id);
    onUpdateStore(committed);
  };

  const handleExportWorkoutPDF = async (scope: 'week' | 'tab', tab?: string) => {
    if (activeWeekIndex < 0) return;
    try {
      const result = await exportWorkoutPDF({
        store,
        student,
        scope,
        weekIndex: activeWeekIndex,
        tabLabel: tab,
      });
      if (result.method === 'cancelled') return;
      appToast(
        result.method === 'shared'
          ? scope === 'tab' && tab
            ? `PDF do Treino ${tab} pronto para salvar ou compartilhar!`
            : `PDF da Semana ${activeWeekIndex + 1} pronto para salvar ou compartilhar!`
          : scope === 'tab' && tab
          ? `PDF do Treino ${tab} baixado com sucesso!`
          : `PDF da Semana ${activeWeekIndex + 1} baixado com sucesso!`,
        'success'
      );
    } catch (err) {
      console.error('Erro ao gerar PDF do treino:', err);
      appToast('Não foi possível gerar o PDF do treino.', 'error');
    }
  };

  // Progress percentage calculation
  let doneSets = 0;
  let totalSets = 0;
  if (activeWeek) {
    activeWeek.ex.forEach((x) => {
      const s = getExerciseSetsCount(x, store.lib);
      totalSets += s;
      const dnMap = x.dn || {};
      doneSets += Math.min(s, Object.keys(dnMap).filter((k) => k.startsWith('s') && dnMap[k]).length);
    });
  }

  const progressPercent = totalSets > 0 ? Math.round((doneSets / totalSets) * 100) : 0;
  const paymentStat = getPaymentStatus(student);

  const [activeInicioTab, setActiveInicioTab] = useState<'geral' | 'offline'>('geral');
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

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Overdue Payment Alert Banner */}
      {student.overdueMessage && (
        <div className="card-viking p-4 border-[#c0261c] bg-gradient-to-r from-[#3b1313] to-[#1c0a0a] space-y-1.5 shadow-lg animate-fade-in">
          <div className="flex items-center gap-2 font-cinzel text-sm font-bold text-[#f87171]">
            <span>⚠️ Aviso Importante do Treinador · Pendência Financeira</span>
          </div>
          <p className="text-xs text-[#f2e8d2] leading-relaxed">
            {student.overdueMessage}
          </p>
        </div>
      )}

      {/* Hero Welcome Card */}
      <div className="card-viking p-6 flex items-center gap-5">
        <div className="w-20 h-20 md:w-24 md:h-24 rounded-full border-2 border-[#d9ac3c] bg-[#211312] overflow-hidden flex items-center justify-center font-cinzel text-3xl font-bold text-[#d9ac3c] flex-none shadow-md">
          {student.photo ? (
            <img src={student.photo} alt={student.name} className="w-full h-full object-cover" />
          ) : (
            student.name[0] || '?'
          )}
        </div>
        <div>
          <h2 className="font-cinzel text-xl md:text-2xl font-bold text-[#f2e8d2]">
            Olá, {student.name.split(' ')[0]}!
          </h2>
          <span className="text-xs text-[#ab9a86] block font-semibold uppercase tracking-wider">
            {student.mod}
            {student.mod === 'Powerlifting'
              ? ` · ${getDivisionMeta(student.division).badge}`
              : ''}
          </span>
          <div className="text-sm text-[#d9ac3c] font-bold mt-1">
            Total 1RM: {totalRm} kg
          </div>
        </div>
      </div>

      {/* New Workout Notification Banner */}
      {unseenNewCount > 0 && (
        <div className="card-viking p-4 border-[#d9ac3c] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-gradient-to-r from-[#2e1d08] to-[#1a100e] shadow-lg">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#d9ac3c]/20 border border-[#d9ac3c] flex items-center justify-center flex-none">
              <Bell className="w-5 h-5 text-[#d9ac3c] animate-bounce" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <strong className="text-sm text-[#f2e8d2] block font-cinzel">Novo Treino Postado!</strong>
                <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-[#d9ac3c] text-black">
                  ★ No Mapa
                </span>
              </div>
              <span className="text-xs text-[#ab9a86]">
                Seu treinador publicou {unseenNewCount} nova(s) semana(s) no mapa da periodização.
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-center">
            <button
              onClick={() => {
                handleMarkSeen();
                if (onNavigateToPeriodizacao) {
                  onNavigateToPeriodizacao();
                } else if (activeWeekIndex >= 0) {
                  onOpenWorkoutSheet(activeWeekIndex, activeWeek?.tr?.[0] || 'A');
                }
              }}
              className="px-4 py-2 rounded-xl bg-[#d9ac3c] text-black font-bold text-xs hover:brightness-110 flex items-center gap-1.5 shadow cursor-pointer"
            >
              <span>Ver no Mapa</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleMarkSeen}
              className="px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] text-xs font-semibold cursor-pointer"
            >
              Dispensar
            </button>
          </div>
        </div>
      )}

      {/* Navigation Tabs inside Início */}
      <div
        role="tablist"
        aria-label="Seções do Início"
        className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-[#140b0b] border border-[#3b1b18]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeInicioTab === 'geral'}
          onClick={() => setActiveInicioTab('geral')}
          className={`min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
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
          className={`min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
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
          <span className="truncate">Acesso Rápido Offline</span>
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
                  {offlineDisplayWeek.tr.map((L) => {
                    const count = offlineDisplayWeek.ex.filter((x) => x.d === L).length;
                    const doneTab = Boolean(offlineDisplayWeek.completedTabs?.includes(L));
                    return (
                      <button
                        key={L}
                        type="button"
                        onClick={() => setSelectedOfflineDay(L)}
                        className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                          selectedOfflineDay === L
                            ? 'bg-[#d9ac3c] border-[#d9ac3c] text-[#17130a]'
                            : 'bg-[#1a0f0e] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                        }`}
                      >
                        Treino {L} ({count}){doneTab ? ' ✔' : ''}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Current Week Workouts List (100% Offline-Readable) */}
          {offlineDisplayWeek ? (
            offlineDisplayWeek.tr
              .filter((L) => selectedOfflineDay === 'ALL' || selectedOfflineDay === L)
              .map((L) => {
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

                return (
                  <div key={L} className="card-viking p-4 sm:p-5 space-y-3">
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
                        <span className="text-xs text-[#ab9a86] font-semibold tabular-nums">
                          {dayEx.length} ex · {dayDoneSets}/{dayTotalSets} séries
                        </span>
                      </div>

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
                              className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                                isAllDone
                                  ? 'bg-[#2a2008] border-[#d9ac3c]/50'
                                  : 'bg-[#211312] border-[#3b1b18] hover:border-[#d9ac3c]/60'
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
              })
          ) : (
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
          {/* My Plan Card */}
      <div className="card-viking p-5">
        <div className="flex items-center justify-between">
          <h3 className="font-cinzel text-base font-bold text-[#d9ac3c]">Meu Plano</h3>
          <span
            className="px-3 py-1 rounded-full text-xs font-bold border"
            style={{ color: paymentStat.c, borderColor: paymentStat.c }}
          >
            {paymentStat.t}
          </span>
        </div>
        <div className="flex items-center justify-between mt-2 text-xs">
          <span className="text-[#f2e8d2] font-semibold">
            {student.pay?.plan || 'Mensal'} · {formatBRL(student.pay?.val || 0)}
          </span>
          <span className="text-[#ab9a86]">
            {student.pay?.due ? `Vencimento: ${formatDateBR(student.pay.due)}` : 'Sem vencimento'}
          </span>
        </div>
      </div>

      {/* Progresso Diário de Macronutrientes e Objetivo Calórico */}
      <StudentMacroProgressCard
        student={student}
        onOpenMeals={onOpenDiet}
        onOpenCalculator={onOpenDiet}
      />

      {/* Diário de Bordo Pré-Treino */}
      <DiarioBordo
        store={store}
        student={student}
        onUpdateStore={onUpdateStore}
        canEdit={true}
      />

      {/* Active Week & Workouts */}
      {activeWeek ? (
        <div className="space-y-4">
          <div className="card-viking p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-3 flex-wrap">
                  <h3 className="font-cinzel text-xl font-bold text-[#f2e8d2]">
                    Semana {activeWeekIndex + 1}
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full text-sm font-semibold border border-[#d9ac3c] text-[#d9ac3c]">
                    {activeWeek.ph}
                  </span>
                </div>
                {(activeWeek.firstPublishedAt || activeWeek.pub || activeWeek.firstDeliveredAt) && (
                  <p className="text-[11px] text-[#ab9a86] tabular-nums">
                    {(activeWeek.firstPublishedAt || activeWeek.pub) && (
                      <>
                        Publicado em{' '}
                        <strong className="text-[#f2e8d2]">
                          {new Date(activeWeek.firstPublishedAt || activeWeek.pub || '').toLocaleString('pt-BR', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </strong>
                      </>
                    )}
                    {activeWeek.firstDeliveredAt && (
                      <>
                        {' · '}Entregue em{' '}
                        <strong className="text-emerald-300">
                          {new Date(activeWeek.firstDeliveredAt).toLocaleString('pt-BR', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </strong>
                      </>
                    )}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#ab9a86] font-semibold">
                  {progressPercent}% concluído
                </span>
                <button
                  type="button"
                  onClick={() => handleExportWorkoutPDF('week')}
                  className="px-2.5 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#d9ac3c] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all"
                  title="Baixar ficha completa da semana em PDF"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>PDF Semana</span>
                </button>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="w-full h-2.5 rounded-full bg-[#211312] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#c0261c] to-[#d9ac3c] transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            {/* Workout Tabs Buttons — Mobile-friendly launcher */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2">
              {activeWeek.tr.map((L) => {
                const dayEx = activeWeek.ex.filter((x) => x.d === L);
                const dayTotalSets = dayEx.reduce(
                  (acc, exItem) => acc + getExerciseSetsCount(exItem, store.lib),
                  0
                );
                const dayDoneSets = dayEx.reduce((acc, exItem) => {
                  const dnMap = exItem.dn || {};
                  return acc + Object.keys(dnMap).filter((k) => k.startsWith('s') && dnMap[k]).length;
                }, 0);
                const isTabCompleted = Boolean(activeWeek.completedTabs?.includes(L));
                return (
                  <div
                    key={L}
                    className={`p-2.5 rounded-xl border space-y-2 ${
                      isTabCompleted
                        ? 'bg-[#21190b] border-[#d9ac3c]/60'
                        : 'bg-[#180f0e] border-[#3b1b18]'
                    }`}
                  >
                    <div className="flex items-center justify-between px-0.5">
                      <div className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#d9ac3c]" />
                        <span className="font-cinzel text-xs font-bold text-[#f2e8d2]">
                          Treino {L}
                        </span>
                        {isTabCompleted && (
                          <span className="px-1.5 py-0.5 rounded bg-[#d9ac3c] text-black text-[9px] font-bold">
                            ✔ Feito
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-[#ab9a86] font-semibold tabular-nums">
                        {dayEx.length} ex · {dayDoneSets}/{dayTotalSets} séries
                      </span>
                    </div>
                    <div className="grid grid-cols-[1fr_1fr_auto] gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenWorkoutSheet(activeWeekIndex, L, true, 0)}
                        className="py-2 px-2.5 rounded-lg bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs flex items-center justify-center gap-1.5 hover:brightness-110 transition-all cursor-pointer shadow-sm"
                        title="Abrir 1 exercício por vez (foco no celular)"
                      >
                        <Smartphone className="w-3.5 h-3.5 flex-none" />
                        <span>1 por vez</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenWorkoutSheet(activeWeekIndex, L, false)}
                        className="py-2 px-2.5 rounded-lg bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] hover:text-[#d9ac3c] font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                        title="Abrir treino em lista completa"
                      >
                        <span>Abrir Lista</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportWorkoutPDF('tab', L)}
                        className="py-2 px-2.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#d9ac3c] font-bold text-xs flex items-center justify-center gap-1 transition-all cursor-pointer"
                        title={`Baixar Treino ${L} em PDF`}
                      >
                        <FileDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Checkpoint Semanal (Peso Corporal & Notas do Final de Semana) */}
          {activeWeek && (
            <WeeklyCheckpointCard
              student={student}
              week={activeWeek}
              weekIndex={activeWeekIndex}
              onUpdateStore={onUpdateStore}
            />
          )}

          {/* Workout Summaries */}
          {activeWeek.tr.map((L) => (
            <div key={L} className="card-viking p-3.5 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-cinzel text-xl font-bold text-[#d9ac3c]">Treino {L}</h3>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={toggleShowObsDetails}
                    className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                      showObsDetails
                        ? 'bg-[#211312] border-[#d9ac3c]/50 text-[#d9ac3c] hover:bg-[#d9ac3c]/15'
                        : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                    }`}
                    title={
                      showObsDetails
                        ? 'Ocultar observações e detalhes dos exercícios'
                        : 'Mostrar observações e detalhes dos exercícios'
                    }
                  >
                    {showObsDetails ? (
                      <Eye className="w-3 h-3" />
                    ) : (
                      <EyeOff className="w-3 h-3" />
                    )}
                    <span className="hidden sm:inline">
                      {showObsDetails ? 'Obs.' : 'Ocultas'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenWorkoutSheet(activeWeekIndex, L, true, 0)}
                    className="px-2.5 py-1 rounded-lg bg-[#211312] border border-[#d9ac3c]/60 text-[#d9ac3c] text-[11px] font-bold flex items-center gap-1 hover:bg-[#d9ac3c] hover:text-black transition-colors cursor-pointer"
                  >
                    <Smartphone className="w-3 h-3" />
                    <span>1 por vez</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenWorkoutSheet(activeWeekIndex, L, false)}
                    className="px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#d9ac3c]/50 text-[11px] font-semibold transition-colors cursor-pointer"
                  >
                    Lista
                  </button>
                </div>
              </div>
              <div className="space-y-2">
                {activeWeek.ex
                  .filter((x) => x.d === L)
                  .map((x, idx) => {
                    const targetKg = getExerciseLoad(student, x);
                    const methodMeta = getMethodologyMeta(x.method);
                    const equipMeta = getEquipmentMeta(x.equip);
                    const rpeStats = getExerciseRecordedRpeStats(x);
                    const rpeStyle =
                      rpeStats.effectiveRpe !== null
                        ? getRpeColorStyle(rpeStats.effectiveRpe)
                        : null;
                    const libItem = findExerciseLibraryItem(x.n, store.lib);
                    const videoLibItem = findExerciseVideoItem(x.n, store.lib);
                    const hasVideo = Boolean(videoLibItem && (videoLibItem.v || videoLibItem.vf));
                    const isCardio = isCardioExercise(x.n, store.lib);
                    const isMobility =
                      libItem?.g === 'Mobilidade' ||
                      Boolean(x.mobilityMode) ||
                      Boolean(x.stretchType);
                    const isRpg = libItem?.g === 'RPG' || Boolean(x.rpgChain);
                    const parsedRx = parseExercisePrescription(
                      x.sr,
                      isCardio,
                      (x.mobilityMode || libItem?.mobilityMode) === 'isometria' || isRpg
                    );
                    const totalSets = parsedRx.setsCount;
                    const dnMap = x.dn || {};
                    const doneSets = Object.keys(dnMap).filter((k) => k.startsWith('s') && dnMap[k]).length;
                    const isAllDone = totalSets > 0 && doneSets >= totalSets;

                    const inlineKey = `${activeWeekIndex}_${L}_${idx}`;
                    const isInlineVideoOpen = Boolean(openInlineVideos[inlineKey]);

                    return (
                      <div
                        key={idx}
                        style={
                          rpeStyle
                            ? {
                                backgroundImage: rpeStyle.rowGradient,
                                borderColor: rpeStyle.borderColor,
                              }
                            : undefined
                        }
                        className={`p-3.5 rounded-xl border text-base transition-colors space-y-3 ${
                          isAllDone
                            ? 'bg-[#2a2008] border-[#d9ac3c]/50'
                            : 'bg-[#211312] border-[#3b1b18] hover:border-[#d9ac3c]/60'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div
                            onClick={() => onOpenWorkoutSheet(activeWeekIndex, L, true, idx)}
                            className="flex-1 cursor-pointer min-w-0"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <strong className="text-lg sm:text-xl font-bold text-[#f2e8d2] block">
                                {x.n}
                              </strong>
                              {equipMeta && (
                                <span
                                  className={`px-2 py-0.5 rounded text-xs font-bold border ${equipMeta.badgeBg} ${equipMeta.badgeBorder}`}
                                  style={{ color: equipMeta.color }}
                                >
                                  {equipMeta.badge}
                                </span>
                              )}
                              {isRpg && (
                                <span className="px-2 py-0.5 rounded text-xs font-bold border bg-[#2a1818] border-[#c0261c]/40 text-[#f87171]">
                                  RPG · {(x.rpgChain || libItem?.rpgChain || 'cadeia_mestra').replace('_', ' ')}
                                </span>
                              )}
                              {methodMeta && (() => {
                                const onlinePairSummary = formatMethodPairSummary(x);
                                return (
                                  <span
                                    className={`px-2 py-0.5 rounded text-xs font-bold border ${methodMeta.badgeBg} ${methodMeta.badgeBorder}`}
                                    style={{ color: methodMeta.color }}
                                  >
                                    {methodMeta.shortLabel}
                                    {onlinePairSummary ? ` · ${onlinePairSummary}` : ''}
                                  </span>
                                );
                              })()}
                              {rpeStats.avgRpe !== null && rpeStyle && (
                                <span
                                  style={{
                                    backgroundColor: rpeStyle.badgeBg,
                                    borderColor: rpeStyle.badgeBorder,
                                    color: rpeStyle.color,
                                  }}
                                  className="px-2 py-0.5 rounded text-xs font-bold border"
                                >
                                  RPE {rpeStats.avgRpe} · {rpeStyle.label}
                                </span>
                              )}
                              {isAllDone && (
                                <span className="px-2 py-0.5 rounded text-xs bg-[#d9ac3c] text-black font-bold">
                                  Concluído
                                </span>
                              )}
                            </div>
                            <span className="text-base text-[#c2b29d] block mt-1 tabular-nums">
                              {parsedRx.displaySummary}
                              {isMobility
                                ? ` · ${
                                    (x.stretchType || libItem?.stretchType) === 'estatico'
                                      ? 'Along. Estático'
                                      : 'Along. Dinâmico'
                                  }`
                                : ''}
                              {targetKg ? ` · ${targetKg} kg` : ''}
                              {x.targetLoadGoal && x.targetLoadGoal > 0 && x.targetLoadGoal !== targetKg
                                ? ` · Meta: ${x.targetLoadGoal} kg`
                                : ''}{' '}
                              · RPE {x.r || (isCardio || isMobility ? 7 : 8)}
                              {totalSets > 0 && (
                                <span className="text-[#d9ac3c] ml-1.5 font-semibold">
                                  ({doneSets}/{totalSets}{' '}
                                  {parsedRx.unitLabel === 'min'
                                    ? totalSets === 1
                                      ? 'concluído'
                                      : 'blocos'
                                    : parsedRx.isIsometry
                                    ? 'isometrias'
                                    : 'séries'}
                                  )
                                </span>
                              )}
                            </span>
                            {x.progressionSuggestion && (
                              <span className="mt-1.5 inline-flex items-center gap-1.5 text-sm text-[#34d399] bg-[#102418] border border-[#34d399]/40 rounded-lg px-2.5 py-1 font-semibold">
                                <Sparkles className="w-4 h-4 flex-none" />
                                <span>
                                  Sugestão:{' '}
                                  {x.progressionSuggestion.suggestedLoadKg
                                    ? `${x.progressionSuggestion.suggestedLoadKg} kg · `
                                    : ''}
                                  {x.progressionSuggestion.text}
                                </span>
                              </span>
                            )}
                            {showObsDetails && methodMeta && (x.methodDetail || methodMeta.defaultDetail) && (
                              <span
                                className="mt-1 inline-block text-sm leading-snug"
                                style={{ color: methodMeta.color }}
                              >
                                {methodMeta.shortLabel}: {x.methodDetail || methodMeta.defaultDetail}
                              </span>
                            )}
                            {(() => {
                              const resolvedPairs = getResolvedMethodPairs(x, x.sr || '3x12');
                              if (!methodMeta?.supportsPairing || resolvedPairs.length === 0) return null;
                              return (
                                <div
                                  className="mt-2 space-y-1.5"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {resolvedPairs.map((pair, pIdx) => {
                                    const pairVideoLib = findExerciseVideoItem(pair.n, store.lib);
                                    const hasPairVideo = Boolean(
                                      (pairVideoLib && (pairVideoLib.v || pairVideoLib.vf)) ||
                                        pair.videoUrl?.trim()
                                    );
                                    const directUrl =
                                      getSafeExternalVideoUrl(pair.videoUrl) ||
                                      getSafeExternalVideoUrl(pairVideoLib?.v);
                                    return (
                                      <div
                                        key={`${pair.n}_${pIdx}`}
                                        className="px-2.5 py-1.5 rounded-lg bg-[#150c0c] border border-[#6fa8bf]/40 flex flex-wrap items-center justify-between gap-2 text-xs"
                                      >
                                        <div className="min-w-0 flex items-center gap-2 flex-wrap">
                                          <span className="px-1.5 py-0.5 rounded bg-[#6fa8bf] text-[#08151a] text-[10px] font-extrabold">
                                            {pIdx + 2}º
                                          </span>
                                          <strong className="text-[#f2e8d2] font-bold">
                                            {pair.n}
                                          </strong>
                                          <span className="text-[#c2b29d] tabular-nums">
                                            {pair.sr || x.sr}
                                            {pair.k && pair.k > 0 ? ` · ${pair.k} kg` : ''}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-1.5 flex-none">
                                          {hasPairVideo && (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                onOpenVideoPlayer(pair.n, pair.videoUrl);
                                              }}
                                              className="px-2 py-1 rounded bg-[#d9ac3c] text-black text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                            >
                                              <Play className="w-3 h-3 fill-current" />
                                              <span>Vídeo</span>
                                            </button>
                                          )}
                                          {directUrl && (
                                            <a
                                              href={directUrl}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              onClick={(e) => e.stopPropagation()}
                                              className="px-2 py-1 rounded bg-[#211312] border border-[#6fa8bf]/60 text-[#6fa8bf] text-[11px] font-bold inline-flex items-center gap-1"
                                            >
                                              <ExternalLink className="w-3 h-3" />
                                              <span>Link</span>
                                            </a>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              );
                            })()}
                            {showObsDetails && student.techniqueNotes?.[x.n]?.trim() && (
                              <span className="mt-1 inline-flex items-center gap-1.5 text-sm text-[#e8c056] bg-[#18100c] border border-[#d9ac3c]/35 rounded-md px-2.5 py-1">
                                <Pin className="w-3.5 h-3.5 flex-none text-[#d9ac3c]" />
                                <span className="line-clamp-2">{student.techniqueNotes[x.n]}</span>
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 flex-none">
                            {hasVideo && (
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenInlineVideos((prev) => ({
                                    ...prev,
                                    [inlineKey]: !prev[inlineKey],
                                  }))
                                }
                                className={`min-h-[48px] px-3.5 py-2 rounded-xl text-sm font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                                  isInlineVideoOpen
                                    ? 'bg-[#211312] border border-[#d9ac3c] text-[#d9ac3c]'
                                    : 'bg-[#d9ac3c] text-black hover:brightness-110'
                                }`}
                              >
                                {isInlineVideoOpen ? (
                                  <>
                                    <X className="w-4 h-4" />
                                    <span>Fechar vídeo</span>
                                  </>
                                ) : (
                                  <>
                                    <Play className="w-4 h-4" />
                                    <span>Ver execução</span>
                                  </>
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenWorkoutSheet(activeWeekIndex, L, true, idx)}
                              className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-xl bg-[#150c0c] border border-[#3b1b18] text-[#f2e8d2] hover:text-[#d9ac3c] hover:border-[#d9ac3c] cursor-pointer"
                              title="Abrir este exercício no celular"
                            >
                              <ChevronRight className="w-5 h-5" />
                            </button>
                          </div>
                        </div>

                        {isInlineVideoOpen && videoLibItem && (
                          <div className="pt-2 border-t border-[#3b1b18] space-y-2">
                            <ExerciseVideoPlayer
                              exercise={videoLibItem}
                              instructionText={student.techniqueNotes?.[x.n]}
                              compact={true}
                            />
                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={() => onOpenVideoPlayer(x.n)}
                                className="min-h-[44px] px-3 py-1.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-sm font-semibold text-[#d9ac3c] hover:border-[#d9ac3c] cursor-pointer"
                              >
                                Abrir em janela ampliada
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="card-viking p-8 text-center text-[#ab9a86]">
          Aguardando seu treinador prescrever o ciclo de treinos.
        </div>
      )}
        </>
      )}
    </div>
  );
};
