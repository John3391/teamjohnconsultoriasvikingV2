import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import confetti from 'canvas-confetti';
import {
  Student,
  WeekPeriod,
  ExerciseSetItem,
  ExerciseLibraryItem,
  PairedMethodExercise,
  TeamStore,
  Competition,
  TrainingMethodology,
  MuscleGroup,
  PowerliftingDivision,
  ExerciseEquipmentTag,
  WorkoutTemplate,
  PhaseType,
  MobilityPrescriptionMode,
  StretchType,
  RpgChain,
  LoadRoundingStep,
  WorkoutDeliveryNotice,
  WorkoutTrashEntry,
} from '../types';
import {
  LIFTS,
  OHP_BASE_KEY,
  OHP_DEFAULT_BENCH_RATIO,
  PERCENT_BASE_LIFT_OPTIONS,
  e1,
  iso,
  uid,
  round25,
  roundToStep,
  LOAD_ROUNDING_OPTIONS,
  getStudentLoadRoundingStep,
  calcRamp,
  generateWarmupRoutine,
  WarmupSetSuggestion,
  getExerciseLoad,
  getResolvedExerciseRM,
  getPercentVariationInfo,
  getStudentOhpBaseRM,
  isPowerliftingExercise,
  isOhpExercise,
  isPercentCapableExercise,
  isCardioExercise,
  isMobilityExercise,
  isRpgExercise,
  CARDIO_DURATION_PRESETS,
  MOBILITY_REP_PRESETS,
  ISOMETRY_PRESETS,
  REST_TIME_PRESETS,
  formatRestDuration,
  getRecommendedRestSeconds,
  parseExercisePrescription,
  getExerciseSetsCount,
  POWERLIFTING_VARIATIONS,
  POWERLIFTING_DIVISIONS,
  getDivisionMeta,
  EXERCISE_EQUIPMENT_OPTIONS,
  getEquipmentMeta,
  METHODOLOGIES,
  getMethodologyMeta,
  getRecommendedMethodologies,
  getExpectedPairedExtraCount,
  getResolvedMethodPairs,
  formatMethodPairSummary,
  getSafeExternalVideoUrl,
  PROGRESSION_PRESETS,
  TECHNIQUE_CUE_PRESETS,
  getDefaultProgressionInstruction,
  getFailureRecoveryPlan,
  getRpeColorStyle,
  getExerciseRecordedRpeStats,
  genCustomCycle,
  genWeeks,
  formatDateBR,
  sanitizeTemplateWeeks,
  findExerciseLibraryItem,
  findExerciseVideoItem,
  isNonDirectSearchVideoUrl,
  resolveTopSetBackOffConfig,
  getMethodologySequenceSteps,
  getWaveLoadingSetLoad,
} from '../utils/calc';
import {
  getLatestStore,
  saveStore,
  updateStudentInStore,
  updateStudentsBatchInStore,
  subscribeToSyncStatus,
  getSyncStatus,
  flushPendingStoreSync,
  reconnectAndSyncNow,
  deliverStudentWorkoutToServer,
  saveStudentWorkoutLoadsToCloud,
  recordStudentLoadChange,
  markStudentLoadChangesSeen,
  recordWeekActivity,
  upsertAccessorySessionLog,
  generateStudentAccessToken,
  buildStudentDirectAccessUrl,
  exportStudentBackupJSON,
  importStudentBackupJSON,
  SyncStatus,
} from '../utils/storage';
import { exportWorkoutPDF } from '../utils/pdf';
import { appConfirm, appToast } from '../components/AppDialogHost';
import { ApplyTemplateModal } from '../components/ApplyTemplateModal';
import { ExerciseVideoPlayer } from '../components/ExerciseVideoPlayer';
import {
  WorkoutExportModal,
  WorkoutExportModalConfig,
} from '../components/WorkoutExportModal';
import { SmartPlanningModal } from '../components/SmartPlanningModal';
import { SetCheckButton } from '../components/SetCheckButton';
import {
  analyzeStudentBlockFatigue,
  analyzeExerciseBlockFatigue,
  generateProgressionIdeasForStudent,
  getEffectiveExecutedLoadKg,
  PROGRESSION_CATEGORY_META,
  type ProgressionIdea,
} from '../utils/fatigueAndProgression';
import {
  Plus,
  Trash2,
  Check,
  RotateCcw,
  Upload,
  Calendar,
  Trophy,
  Play,
  Search,
  X,
  Smartphone,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Layers,
  Flame,
  Dumbbell,
  TrendingUp,
  AlertTriangle,
  Clock,
  SlidersHorizontal,
  Pin,
  MessageSquare,
  Copy,
  BookmarkPlus,
  Send,
  Zap,
  Sparkles,
  CheckCircle,
  FileDown,
  Share2,
  Users,
  Eye,
  EyeOff,
  Video,
  Image as ImageIcon,
  PenLine,
  CloudCheck,
  CloudUpload,
  ShieldAlert,
  RefreshCw,
  History,
  WifiOff,
  ArrowLeftRight,
  ExternalLink,
  Link2,
  Target,
  Download,
  Maximize2,
  GripVertical,
  Type,
  FolderOpen,
  ScrollText,
} from 'lucide-react';

const splitSrSetsReps = (sr?: string): { sets: string; reps: string } => {
  const clean = (sr || '3x12').trim();
  const match = clean.match(/^(\d+)\s*[x×]\s*(.+)$/i);
  if (match) {
    return { sets: match[1], reps: match[2].trim() };
  }
  return { sets: '3', reps: clean || '12' };
};

interface PctInputProps {
  value: number;
  onChange: (val: number) => void;
  presets?: number[];
}

const PctInput: React.FC<PctInputProps> = ({
  value,
  onChange,
  presets = [65, 70, 75, 80, 85, 90, 95],
}) => {
  const [draft, setDraft] = useState<string>(value ? String(value) : '');
  const [isFocused, setIsFocused] = useState<boolean>(false);

  useEffect(() => {
    if (!isFocused) {
      setDraft(value > 0 ? String(value) : '');
    }
  }, [value, isFocused]);

  const commitValue = (raw: string) => {
    const normalized = raw.replace(',', '.').replace(/[^0-9.]/g, '');
    if (!normalized) {
      setDraft('');
      onChange(0);
      return;
    }
    const parsed = parseFloat(normalized);
    if (!isNaN(parsed)) {
      const clamped = Math.min(120, Math.max(0, Math.round(parsed * 10) / 10));
      onChange(clamped);
    }
  };

  const stepBy = (delta: number) => {
    const next = Math.min(120, Math.max(0, Math.round(((value || 0) + delta) * 10) / 10));
    setDraft(next > 0 ? String(next) : '');
    onChange(next);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => stepBy(-2.5)}
          className="min-w-[40px] min-h-[40px] sm:min-w-[32px] sm:min-h-[32px] px-2 py-1 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-[#ab9a86] hover:text-[#d9ac3c] hover:border-[#d9ac3c] text-sm font-bold cursor-pointer select-none flex items-center justify-center"
          title="Diminuir 2.5%"
        >
          −
        </button>
        <div className="relative flex-1">
          <input
            type="text"
            inputMode="decimal"
            value={draft}
            placeholder="0"
            onFocus={(e) => {
              setIsFocused(true);
              e.target.select();
            }}
            onChange={(e) => {
              const raw = e.target.value;
              const cleaned = raw.replace(',', '.').replace(/[^0-9.]/g, '');
              // Prevent multiple dots
              const dotParts = cleaned.split('.');
              const safeText =
                dotParts.length > 2 ? `${dotParts[0]}.${dotParts.slice(1).join('')}` : cleaned;
              setDraft(safeText);
              if (safeText === '' || safeText === '.') {
                onChange(0);
              } else {
                const parsed = parseFloat(safeText);
                if (!isNaN(parsed)) {
                  onChange(Math.min(120, Math.max(0, Math.round(parsed * 10) / 10)));
                }
              }
            }}
            onBlur={() => {
              setIsFocused(false);
              commitValue(draft);
            }}
            className="w-full min-h-[40px] sm:min-h-[32px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 pr-6 py-1 text-sm sm:text-xs text-[#f2e8d2] font-bold text-center tabular-nums focus:outline-none"
          />
          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-[#ab9a86] pointer-events-none">
            %
          </span>
        </div>
        <button
          type="button"
          onClick={() => stepBy(2.5)}
          className="min-w-[40px] min-h-[40px] sm:min-w-[32px] sm:min-h-[32px] px-2 py-1 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-[#ab9a86] hover:text-[#d9ac3c] hover:border-[#d9ac3c] text-sm font-bold cursor-pointer select-none flex items-center justify-center"
          title="Aumentar 2.5%"
        >
          +
        </button>
      </div>
      <div className="flex flex-wrap gap-1">
        {presets.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => {
              setDraft(String(p));
              onChange(p);
            }}
            className={`min-h-[30px] sm:min-h-0 px-2 py-1 sm:px-1.5 sm:py-0.5 rounded-md text-[11px] sm:text-[10px] font-semibold border transition-colors cursor-pointer tabular-nums ${
              value === p
                ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:border-[#d9ac3c] hover:text-[#f2e8d2]'
            }`}
          >
            {p}%
          </button>
        ))}
      </div>
    </div>
  );
};

interface KgInputProps {
  value: number;
  onChange: (val: number) => void;
  step?: number;
  placeholder?: string;
}

const KgInput: React.FC<KgInputProps> = ({
  value,
  onChange,
  step = 2.5,
  placeholder = 'Carga utilizada',
}) => {
  const [draft, setDraft] = useState<string>(value > 0 ? String(value) : '');
  const [isFocused, setIsFocused] = useState<boolean>(false);
  const debounceTimerRef = useRef<number | null>(null);
  const latestOnChangeRef = useRef(onChange);
  latestOnChangeRef.current = onChange;

  useEffect(() => {
    if (!isFocused) {
      setDraft(value > 0 ? String(value) : '');
    }
  }, [value, isFocused]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const clearPendingDebounce = () => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  };

  const commit = (raw: string) => {
    clearPendingDebounce();
    const cleaned = raw.replace(',', '.').replace(/[^0-9.]/g, '');
    if (!cleaned) {
      setDraft('');
      if (value !== 0) latestOnChangeRef.current(0);
      return;
    }
    const parsed = parseFloat(cleaned);
    if (!isNaN(parsed)) {
      const clamped = Math.max(0, Math.round(parsed * 10) / 10);
      if (clamped !== value) latestOnChangeRef.current(clamped);
    }
  };

  const stepBy = (delta: number) => {
    clearPendingDebounce();
    const base = draft.trim() ? parseFloat(draft.replace(',', '.')) : value || 0;
    const safeBase = Number.isFinite(base) ? base : value || 0;
    const next = Math.max(0, Math.round((safeBase + delta) * 10) / 10);
    setDraft(next > 0 ? String(next) : '');
    latestOnChangeRef.current(next);
  };

  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => stepBy(-step)}
        className="min-w-[48px] min-h-[48px] sm:min-w-[44px] sm:min-h-[40px] px-2.5 py-1.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-[#f2e8d2] hover:text-[#d9ac3c] hover:border-[#d9ac3c] text-base font-bold cursor-pointer select-none tabular-nums flex items-center justify-center"
        title={`Diminuir ${step} kg`}
      >
        −{step}
      </button>
      <div className="relative flex-1 min-w-[96px]">
        <input
          type="text"
          inputMode="decimal"
          value={draft}
          placeholder={placeholder}
          onFocus={(e) => {
            setIsFocused(true);
            e.target.select();
          }}
          onChange={(e) => {
            const raw = e.target.value;
            const cleaned = raw.replace(',', '.').replace(/[^0-9.]/g, '');
            const dotParts = cleaned.split('.');
            const safeText =
              dotParts.length > 2 ? `${dotParts[0]}.${dotParts.slice(1).join('')}` : cleaned;
            setDraft(safeText);
            clearPendingDebounce();
            debounceTimerRef.current = window.setTimeout(() => {
              debounceTimerRef.current = null;
              if (safeText === '' || safeText === '.') {
                latestOnChangeRef.current(0);
              } else {
                const parsed = parseFloat(safeText);
                if (!isNaN(parsed)) {
                  latestOnChangeRef.current(Math.max(0, Math.round(parsed * 10) / 10));
                }
              }
            }, 650);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.currentTarget.blur();
            }
          }}
          onBlur={() => {
            setIsFocused(false);
            commit(draft);
          }}
          className="w-full min-h-[48px] sm:min-h-[40px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 pr-8 py-1.5 text-base sm:text-lg text-[#d9ac3c] font-bold text-center tabular-nums focus:outline-none placeholder:text-xs placeholder:text-[#ab9a86]/70 placeholder:font-normal"
        />
        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[#ab9a86] pointer-events-none font-semibold">
          kg
        </span>
      </div>
      <button
        type="button"
        onClick={() => stepBy(step)}
        className="min-w-[48px] min-h-[48px] sm:min-w-[44px] sm:min-h-[40px] px-2.5 py-1.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-[#f2e8d2] hover:text-[#d9ac3c] hover:border-[#d9ac3c] text-base font-bold cursor-pointer select-none tabular-nums flex items-center justify-center"
        title={`Aumentar ${step} kg`}
      >
        +{step}
      </button>
    </div>
  );
};

interface PeriodizacaoViewProps {
  store: TeamStore;
  student: Student;
  readOnly: boolean;
  viewerRole: 'c' | 'a';
  onUpdateStore: (newStore: TeamStore) => void;
  onSelectStudentId: (id: string) => void;
  onTriggerRestTimer: (seconds: number) => void;
  onOpenVideoPlayer: (exerciseName: string, fallbackVideoUrl?: string) => void;
  onOpenVideoEdit: (exerciseName: string) => void;
  onOpenImageZoom: (exerciseName: string) => void;
  initialWorkoutConfig?: {
    weekIndex: number;
    tab: string;
    singleExerciseMode?: boolean;
    initialExerciseIndex?: number;
    simplifiedPresentation?: boolean;
    viewMode?: 'semanas' | 'mapa' | 'cargas' | 'calendario';
  } | null;
  onClearWorkoutConfig?: () => void;
  onOpenChatWithExercise?: (exerciseRef: string) => void;
  studentHomeEmbedded?: boolean;
  onRequestFullscreen?: (weekIndex: number, tabLabel: string, exerciseIndex: number) => void;
}

export const PeriodizacaoView: React.FC<PeriodizacaoViewProps> = ({
  store,
  student,
  readOnly,
  viewerRole,
  onUpdateStore,
  onSelectStudentId,
  onTriggerRestTimer,
  onOpenVideoPlayer,
  onOpenVideoEdit,
  onOpenImageZoom,
  initialWorkoutConfig,
  onClearWorkoutConfig,
  onOpenChatWithExercise,
  studentHomeEmbedded = false,
  onRequestFullscreen,
}) => {
  const canManageWorkoutTrash = viewerRole === 'c' && !readOnly && !studentHomeEmbedded;
  const embeddedActiveWeekIndex = (() => {
    if (!studentHomeEmbedded) return null;
    let idx = student.weeks.findIndex((w) => !!w.pub && !w.fin);
    if (idx < 0) idx = student.weeks.map((w) => !!w.pub).lastIndexOf(true);
    return idx >= 0 ? idx : null;
  })();
  const [activeWeekIndex, setActiveWeekIndex] = useState<number | null>(() =>
    studentHomeEmbedded && embeddedActiveWeekIndex !== null ? embeddedActiveWeekIndex : null
  );
  const [simplifiedPresentation, setSimplifiedPresentation] = useState(false);
  const embeddedInitStudentRef = useRef<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>(() => {
    if (studentHomeEmbedded && embeddedActiveWeekIndex !== null) {
      const wk = student.weeks[embeddedActiveWeekIndex];
      if (wk) {
        return wk.tr.find((t) => !wk.completedTabs?.includes(t)) || wk.tr[0] || 'A';
      }
    }
    return 'A';
  });
  const getFirstIncompleteTabIndex = (week: WeekPeriod) =>
    week.tr.findIndex((tab) => !week.completedTabs?.includes(tab));
  const getDefaultTabForWeek = (week?: WeekPeriod | null) => {
    if (!week || !Array.isArray(week.tr) || week.tr.length === 0) return 'A';
    if (readOnly) {
      return week.tr.find((tab) => !week.completedTabs?.includes(tab)) || week.tr[0];
    }
    return week.tr[0];
  };
  const canStudentOpenWorkoutTab = (week: WeekPeriod, tabLabel: string) => {
    return week.tr.includes(tabLabel);
  };
  const previousActiveWeekIndexRef = useRef<number | null>(activeWeekIndex);
  useEffect(() => {
    if (!studentHomeEmbedded) return;
    setActiveWeekIndex(embeddedActiveWeekIndex);
    if (embeddedInitStudentRef.current !== student.id && embeddedActiveWeekIndex !== null) {
      embeddedInitStudentRef.current = student.id;
      const wk = student.weeks[embeddedActiveWeekIndex];
      if (wk) {
        const nextTab = wk.tr.find((t) => !wk.completedTabs?.includes(t)) || wk.tr[0] || 'A';
        setActiveTab(nextTab);
        const dayEx = wk.ex.filter((x) => x.d === nextTab);
        const pendingIdx = dayEx.findIndex((exItem) => {
          const total = getExerciseSetsCount(exItem, store.lib);
          const dnMap = exItem.dn || {};
          const done = Object.keys(dnMap).filter((k) => k.startsWith('s') && dnMap[k]).length;
          return total === 0 || done < total;
        });
        setCurrentExIndex(pendingIdx >= 0 ? pendingIdx : 0);
      }
    }
  }, [studentHomeEmbedded, embeddedActiveWeekIndex, student.id]);
  const [chartSelectedWeekIndex, setChartSelectedWeekIndex] = useState<number | null>(null);
  const [newlyPublishedWeekIndex, setNewlyPublishedWeekIndex] = useState<number | null>(null);
  const [showNewPublicationBanner, setShowNewPublicationBanner] = useState<boolean>(true);
  const [showPicker, setShowPicker] = useState<boolean>(false);
  const [replacingExIndex, setReplacingExIndex] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [pickerFilter, setPickerFilter] = useState<'all' | 'powerlifting' | 'acessorios'>('all');
  const [pickerGroupFilter, setPickerGroupFilter] = useState<'all' | MuscleGroup>('all');
  const [pickerMobilityFilter, setPickerMobilityFilter] = useState<
    'all' | 'reps' | 'isometria' | 'dinamico' | 'estatico'
  >('all');
  const [pickerRpgFilter, setPickerRpgFilter] = useState<
    'all' | 'cadeia_mestra' | 'cadeia_anterior' | 'cadeia_posterior' | 'cervical' | 'lombopelvica'
  >('all');
  const [pickerShowAll, setPickerShowAll] = useState<boolean>(false);
  const [batchSelectedEx, setBatchSelectedEx] = useState<string[]>([]);
  const [batchSrPreset, setBatchSrPreset] = useState<string>('');
  const [batchMethod, setBatchMethod] = useState<'lib_default' | TrainingMethodology>('lib_default');
  const [batchRmRef, setBatchRmRef] = useState<string>('');
  const [quickNewGroup, setQuickNewGroup] = useState<MuscleGroup>('Peito');
  const [pendingPickerEx, setPendingPickerEx] = useState<{
    name: string;
    sr: string;
    p: number;
    k: number;
    r: number;
    wu: number;
    usePercent?: boolean;
    rmRef?: string;
    rmFactor?: number;
    equip?: ExerciseEquipmentTag;
    method: TrainingMethodology;
    methodDetail: string;
    methodPair: string;
    methodPairs: PairedMethodExercise[];
    techniqueNote: string;
    mobilityMode?: MobilityPrescriptionMode;
    stretchType?: StretchType;
    restSec?: number;
  } | null>(null);

  // Workspace tab state (Abas principais da periodização)
  const [periodizationViewMode, setPeriodizationViewMode] = useState<
    'semanas' | 'mapa' | 'cargas' | 'calendario'
  >('semanas');
  const [showDeliveryDetails, setShowDeliveryDetails] = useState<boolean>(false);
  const [isEmbeddedWorkoutExpanded, setIsEmbeddedWorkoutExpanded] = useState<boolean>(false);
  const [expandedWorkoutWeekIndex, setExpandedWorkoutWeekIndex] = useState<number | null>(null);
  const [studentWorkoutSelections, setStudentWorkoutSelections] = useState<Record<number, string>>({});
  const [calendarYear, setCalendarYear] = useState<number>(new Date().getFullYear());
  const [calendarMonth, setCalendarMonth] = useState<number>(new Date().getMonth());
  const [calendarModalDate, setCalendarModalDate] = useState<string | null>(null);
  const [calSchedWeekIdx, setCalSchedWeekIdx] = useState<number>(0);
  const [calSchedWorkoutLabel, setCalSchedWorkoutLabel] = useState<string>('A');
  const [calSchedNotes, setCalSchedNotes] = useState<string>('');

  const [syncStatus, setSyncStatus] = useState<SyncStatus>(getSyncStatus);
  const [isDelivering, setIsDelivering] = useState<boolean>(false);
  const [isSavingStudentLoads, setIsSavingStudentLoads] = useState<boolean>(false);
  const [showCoachMonitorPanel, setShowCoachMonitorPanel] = useState<boolean>(false);
  const [isRefreshingStatus, setIsRefreshingStatus] = useState<boolean>(false);

  const fatigueOverview = useMemo(
    () => analyzeStudentBlockFatigue(student, store.lib || []),
    [student, store.lib]
  );

  const studentProgressionIdeas = useMemo(
    () => generateProgressionIdeasForStudent(student, store.lib || []),
    [student, store.lib]
  );

  const unreadLoadChangeCount = useMemo(
    () => (student.loadChangeLogs || []).filter((entry) => !entry.seenByCoach).length,
    [student.loadChangeLogs]
  );

  const hasUnsyncedStudentLoads = useMemo(() => {
    const unsyncedLog = (student.loadChangeLogs || []).some((entry) => entry && !entry.cloudSyncedAt);
    if (unsyncedLog) return true;
    return (student.weeks || []).some((w) =>
      (w.ex || []).some(
        (ex) =>
          Boolean(ex.studentLoadUpdatedAt) &&
          (!ex.studentLoadSyncedAt || (ex.studentLoadUpdatedAt || '') > ex.studentLoadSyncedAt)
      )
    );
  }, [student.loadChangeLogs, student.weeks]);

  const handleSaveStudentLoadsToCloud = async (options?: { silent?: boolean }) => {
    if (isSavingStudentLoads) return;
    setIsSavingStudentLoads(true);
    try {
      const res = await saveStudentWorkoutLoadsToCloud(student.id);
      onUpdateStore(res.store);
      if (!options?.silent) {
        if (res.ok) {
          appToast(
            'Alterações de cargas salvas na nuvem! Seu treinador já pode acompanhar.',
            'success'
          );
        } else if (res.offline) {
          appToast(
            'Cargas salvas neste dispositivo. Sem internet agora — serão enviadas à nuvem assim que reconectar.',
            'info'
          );
        } else if (res.quota) {
          appToast(
            'Cargas salvas no servidor local/dispositivo. Sincronização automática continuará em breve.',
            'info'
          );
        } else {
          appToast(
            'Cargas salvas neste dispositivo. Toque novamente para confirmar envio à nuvem.',
            'info'
          );
        }
      }
    } catch {
      if (!options?.silent) {
        appToast('Erro ao confirmar salvamento na nuvem. Seus dados foram mantidos localmente.', 'error');
      }
    } finally {
      setIsSavingStudentLoads(false);
    }
  };

  const handleQuickSendProgressionIdea = (idea: ProgressionIdea, applyToPrescription = false) => {
    const todayStr = iso(new Date());
    const committed = updateStudentInStore(
      student.id,
      (draft) => {
        const wk = draft.weeks?.[idea.weekIndex];
        const ex = wk?.ex?.[idea.exerciseIndex];
        if (!ex) return;
        ex.progressionSuggestion = {
          id: `sug_${uid()}`,
          category: idea.category,
          text: idea.studentMessage,
          ...(idea.suggestedLoadKg && idea.suggestedLoadKg > 0
            ? { suggestedLoadKg: idea.suggestedLoadKg }
            : {}),
          ...(idea.suggestedReps ? { suggestedReps: idea.suggestedReps } : {}),
          ...(idea.suggestedSets && idea.suggestedSets > 0
            ? { suggestedSets: idea.suggestedSets }
            : {}),
          date: todayStr,
          coachName: 'Treinador',
          seenByStudent: false,
        };
        ex.progression = idea.studentMessage;
        if (applyToPrescription) {
          if (idea.suggestedPct && idea.isPercentLift) {
            ex.p = idea.suggestedPct;
          } else if (idea.suggestedLoadKg && idea.suggestedLoadKg > 0 && !idea.isPercentLift) {
            ex.k = idea.suggestedLoadKg;
          }
          if (idea.suggestedSets || idea.suggestedReps) {
            const parsed = parseExercisePrescription(ex.sr, false, false);
            const nextSets = idea.suggestedSets || parsed.setsCount || 3;
            const rawRep = idea.suggestedReps
              ? parseInt(idea.suggestedReps.split('-').pop() || idea.suggestedReps, 10)
              : parsed.repsOrMinutes || 8;
            if (Number.isFinite(rawRep) && rawRep > 0) {
              ex.sr = `${nextSets}x${rawRep}`;
            }
          }
        }
      },
      { immediate: true }
    );
    onUpdateStore(committed);
    appToast(
      applyToPrescription
        ? `Ideia aplicada na prescrição e enviada para ${student.name}!`
        : `Sugestão de progressão (${PROGRESSION_CATEGORY_META[idea.category].shortLabel}) enviada na nuvem!`,
      'success'
    );
  };
  const [copiedStudentLink, setCopiedStudentLink] = useState<boolean>(false);
  const [deliveryScope, setDeliveryScope] = useState<'published_only' | 'all_with_drafts'>(
    'published_only'
  );
  const [expandedLogWeeks, setExpandedLogWeeks] = useState<Record<number, boolean>>({});
  const studentWeeksVisibilityKey = `tj_student_weeks_visibility_v1_${student.id}`;
  const [showAllStudentWeeks, setShowAllStudentWeeks] = useState<boolean>(() => {
    try {
      return localStorage.getItem(studentWeeksVisibilityKey) !== 'current';
    } catch {
      return true;
    }
  });
  useEffect(() => {
    setExpandedWorkoutWeekIndex(null);
    try {
      setShowAllStudentWeeks(localStorage.getItem(studentWeeksVisibilityKey) !== 'current');
    } catch {
      setShowAllStudentWeeks(true);
    }
  }, [studentWeeksVisibilityKey]);

  const handleStudentWeeksVisibilityChange = (showAll: boolean) => {
    setShowAllStudentWeeks(showAll);
    try {
      localStorage.setItem(studentWeeksVisibilityKey, showAll ? 'all' : 'current');
    } catch {}
  };
  useEffect(() => {
    return subscribeToSyncStatus(setSyncStatus);
  }, []);

  const formatDateTimeBR = (isoStr?: string | null): string => {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const formatDateTimeSecondsBR = (isoStr?: string | null): string => {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  // Share / Repassar Semana modal state
  const [shareWeekIndex, setShareWeekIndex] = useState<number | null>(null);
  const [shareTargetStudentIds, setShareTargetStudentIds] = useState<string[]>([]);
  const [shareMode, setShareMode] = useState<'append' | 'replace'>('append');
  const [sharePublish, setSharePublish] = useState<boolean>(true);
  const [shareStudentSearch, setShareStudentSearch] = useState<string>('');
  const [isSharingWeek, setIsSharingWeek] = useState<boolean>(false);
  const [exportModalConfig, setExportModalConfig] =
    useState<WorkoutExportModalConfig | null>(null);
  const [isSmartPlanningOpen, setIsSmartPlanningOpen] = useState<boolean>(false);

  const lastConfettiRef = useRef<{ key: string; at: number } | null>(null);
  const triggerWorkoutConfetti = (sessionKey: string, force = false) => {
    const now = Date.now();
    if (
      !force &&
      lastConfettiRef.current &&
      lastConfettiRef.current.key === sessionKey &&
      now - lastConfettiRef.current.at < 8000
    ) {
      return;
    }
    lastConfettiRef.current = { key: sessionKey, at: now };

    if (typeof window === 'undefined') return;
    const colors = ['#d9ac3c', '#e8c056', '#f2e8d2', '#c0261c', '#34d399'];
    try {
      void confetti({
        particleCount: 75,
        spread: 72,
        startVelocity: 38,
        origin: { y: 0.66 },
        colors,
        zIndex: 120,
        disableForReducedMotion: true,
      });
      window.setTimeout(() => {
        try {
          void confetti({
            particleCount: 36,
            angle: 60,
            spread: 55,
            origin: { x: 0.16, y: 0.68 },
            colors,
            zIndex: 120,
            disableForReducedMotion: true,
          });
          void confetti({
            particleCount: 36,
            angle: 120,
            spread: 55,
            origin: { x: 0.84, y: 0.68 },
            colors,
            zIndex: 120,
            disableForReducedMotion: true,
          });
        } catch {}
      }, 180);
    } catch {}
  };

  // Reset transient editing/drawer/modal state when switching between students so workouts never mix in UI
  const prevStudentIdRef = useRef<string>(student.id);
  useEffect(() => {
    if (prevStudentIdRef.current !== student.id) {
      prevStudentIdRef.current = student.id;
      if (!initialWorkoutConfig && !studentHomeEmbedded) {
        setActiveWeekIndex(null);
        setActiveTab(student.weeks[0]?.tr[0] || 'A');
        setCurrentExIndex(0);
      }
      setShowPicker(false);
      setReplacingExIndex(null);
      setPendingPickerEx(null);
      setBatchSelectedEx([]);
      setSearchQuery('');
      setCollapsedExercises({});
      setOpenMethodPanels({});
      setOpenAdvancedPanels({});
      setOpenInlineVideoCards({});
      setNewlyPublishedWeekIndex(null);
      setStudentWorkoutSelections({});
      setShowCycleModal(false);
      setShowCompModal(false);
      setEditingCompId(null);
      setCompName('');
      setCompLocation('');
      setCompDate(iso(new Date()));
      setShowNoteModal(false);
      setShowApplyTemplateModal(false);
      setShowSaveTemplateModal(false);
      setCalendarModalDate(null);
      setShareWeekIndex(null);
      setShareTargetStudentIds([]);
      setExportModalConfig(null);
    }
  }, [student.id, initialWorkoutConfig, student.weeks, studentHomeEmbedded]);

  useEffect(() => {
    const weekChanged = previousActiveWeekIndexRef.current !== activeWeekIndex;
    previousActiveWeekIndexRef.current = activeWeekIndex;
    if (activeWeekIndex === null) {
      setShowPicker(false);
      setReplacingExIndex(null);
      setPendingPickerEx(null);
      setBatchSelectedEx([]);
    } else if (activeWeekIndex >= student.weeks.length) {
      setActiveWeekIndex(null);
    } else {
      const wk = student.weeks[activeWeekIndex];
      if (wk && Array.isArray(wk.tr) && wk.tr.length > 0) {
        const firstIncompleteTab = wk.tr.find(
          (tab) => !wk.completedTabs?.includes(tab)
        );
        const nextTab = firstIncompleteTab || wk.tr[0];
        if (
          !wk.tr.includes(activeTab) ||
          (readOnly && !canStudentOpenWorkoutTab(wk, activeTab))
        ) {
          setActiveTab(nextTab);
          setCurrentExIndex(0);
        }
      }
    }
  }, [activeWeekIndex, student.weeks, activeTab, readOnly]);

  // Prevent background page scroll while the fullscreen workout sheet is open on mobile/desktop
  useEffect(() => {
    if (studentHomeEmbedded || activeWeekIndex === null || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [studentHomeEmbedded, activeWeekIndex]);

  const studentRoundingStep = getStudentLoadRoundingStep(student);
  const ohpBaseInfo = getStudentOhpBaseRM(student);

  const handleExportWorkoutPDF = async (
    scope: 'tab' | 'week' | 'cycle',
    weekIdx?: number,
    tab?: string
  ) => {
    try {
      const result = await exportWorkoutPDF({
        store,
        student,
        scope,
        weekIndex: weekIdx ?? 0,
        tabLabel: tab,
        onlyPublished: readOnly,
      });
      if (result.method === 'cancelled') return;
      appToast(
        result.method === 'shared'
          ? `PDF pronto para salvar ou compartilhar (${result.filename})!`
          : `PDF gerado (${result.filename})!`,
        'success'
      );
    } catch (err) {
      appToast(
        err instanceof Error ? err.message : 'Não foi possível gerar o PDF do treino.',
        'error'
      );
    }
  };

  const handleOpenShareWeek = (weekIdx: number) => {
    setShareWeekIndex(weekIdx);
    setShareTargetStudentIds([]);
    setShareMode('append');
    setSharePublish(true);
    setShareStudentSearch('');
  };

  const handleConfirmShareWeek = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSharingWeek) return;
    if (shareWeekIndex === null || !student.weeks[shareWeekIndex]) return;
    if (shareTargetStudentIds.length === 0) {
      appToast('Selecione pelo menos um aluno para repassar esta semana.', 'info');
      return;
    }

    const selectedIds = new Set(shareTargetStudentIds);
    const targetStudentIds = store.students
      .filter((target) => target.id !== student.id && selectedIds.has(target.id))
      .map((target) => target.id);
    if (targetStudentIds.length === 0) {
      appToast('Nenhum aluno válido foi selecionado para receber este treino.', 'error');
      return;
    }

    setIsSharingWeek(true);
    try {
      const sourceWeek = student.weeks[shareWeekIndex];
      const nowIso = new Date().toISOString();
      let updatedCount = 0;

      const committed = updateStudentsBatchInStore(
        targetStudentIds.map((studentId) => ({
          studentId,
          mutator: (targetSt: Student) => {
            const cleanWeek = sanitizeTemplateWeeks([sourceWeek])[0];
            if (sourceWeek.cy) cleanWeek.cy = sourceWeek.cy;
            cleanWeek.pub = sharePublish ? nowIso : null;
            cleanWeek.fin = null;
            cleanWeek.completedTabs = [];
            cleanWeek.activityLog = [];
            if (sharePublish) {
              recordWeekActivity(cleanWeek, 'published', 'Publicado pela primeira vez', 'c', nowIso);
              recordWeekActivity(cleanWeek, 'delivered', 'Entregue ao aluno pela primeira vez', 'c', nowIso);
            }
            // Keep % 1RM exercises dynamically computed from the target student's 1RM
            cleanWeek.ex = cleanWeek.ex.map((ex) => ({
              ...ex,
              k: ex.p > 0 ? 0 : ex.k,
            }));

            let deliveredWeekIndex: number;
            if (shareMode === 'replace' && targetSt.weeks.length > 0) {
              deliveredWeekIndex = targetSt.weeks.length - 1;
              targetSt.weeks[deliveredWeekIndex] = cleanWeek;
            } else {
              deliveredWeekIndex = targetSt.weeks.length;
              targetSt.weeks.push(cleanWeek);
            }
            targetSt.lastWorkoutEditedAt = nowIso;
            if (sharePublish) {
              const tabs = (cleanWeek.tr || []).join(', ');
              const summary = `Semana ${deliveredWeekIndex + 1}${tabs ? ` (Treinos ${tabs})` : ''} · ${(cleanWeek.ex || []).length} exercício(s)`;
              const noticeId = `del_${uid()}`;
              targetSt.lastWorkoutDelivery = {
                id: noticeId,
                deliveredAt: nowIso,
                weekIndices: [deliveredWeekIndex],
                summary,
                status: 'pending_cloud',
              };
              const notice: WorkoutDeliveryNotice = {
                id: noticeId,
                studentId: targetSt.id,
                studentName: targetSt.name,
                weekIndices: [deliveredWeekIndex],
                summary,
                deliveredAt: nowIso,
                readByStudent: false,
                readByCoach: false,
              };
              targetSt.workoutDeliveryNotifications = [
                notice,
                ...(targetSt.workoutDeliveryNotifications || []).filter((n) => n.id !== noticeId),
              ].slice(0, 20);
            }
            updatedCount += 1;
          },
        })),
        { immediate: true }
      );

      onUpdateStore(committed);
      setShareWeekIndex(null);
      setShareTargetStudentIds([]);

      let synced = false;
      try {
        synced = await flushPendingStoreSync();
        if (synced) onUpdateStore(getLatestStore());
      } catch (error) {
        console.error('Falha ao sincronizar o treino repassado:', error);
      }

      if (!synced) {
        appToast(
          `Semana ${shareWeekIndex + 1} salva neste dispositivo para ${updatedCount} aluno(s), mas a sincronização falhou. Verifique a conexão e tente sincronizar novamente.`,
          'error'
        );
        return;
      }

      appToast(
        sharePublish
          ? `Semana ${shareWeekIndex + 1} repassada, salva e entregue para ${updatedCount} aluno(s)!`
          : `Semana ${shareWeekIndex + 1} salva em rascunho para ${updatedCount} aluno(s)!`,
        'success'
      );
    } catch (error) {
      console.error('Falha ao repassar o treino:', error);
      appToast('Não foi possível repassar o treino. Verifique os dados e tente novamente.', 'error');
    } finally {
      setIsSharingWeek(false);
    }
  };

  const handleSaveScheduledWorkout = (e: React.FormEvent) => {
    e.preventDefault();
    if (!calendarModalDate) return;
    if (!student.weeks || student.weeks.length === 0) {
      appToast('Crie pelo menos uma semana de treino antes de agendar uma sessão.', 'info');
      return;
    }
    const safeWeekIdx = Math.min(Math.max(0, calSchedWeekIdx), student.weeks.length - 1);
    const targetWeek = student.weeks[safeWeekIdx];
    const safeWorkoutLabel =
      targetWeek?.tr?.includes(calSchedWorkoutLabel)
        ? calSchedWorkoutLabel
        : targetWeek?.tr?.[0] || 'A';

    updateStudent(
      (st) => {
        st.scheduledWorkouts = st.scheduledWorkouts || {};
        st.scheduledWorkouts[calendarModalDate] = {
          weekIndex: safeWeekIdx,
          workoutLabel: safeWorkoutLabel,
          notes: calSchedNotes.trim() || undefined,
        };
      },
      { immediate: true }
    );
    appToast(`Treino ${safeWorkoutLabel} (Semana ${safeWeekIdx + 1}) agendado para ${formatDateBR(calendarModalDate)}.`, 'success');
    setCalendarModalDate(null);
  };

  const handleRemoveScheduledWorkout = async (dateStr: string) => {
    if (
      await appConfirm('Remover agendamento desta data?', {
        title: 'Remover Agendamento',
        confirmLabel: 'Remover',
        danger: true,
      })
    ) {
      updateStudent(
        (st) => {
          if (st.scheduledWorkouts) {
            delete st.scheduledWorkouts[dateStr];
          }
        },
        { immediate: true }
      );
      setCalendarModalDate(null);
    }
  };

  // Copy/Paste Week state & handlers (scoped cleanly with sourceStudentId so logs never leak across students)
  type CopiedWeekPayload = {
    sourceStudentId: string;
    sourceStudentName: string;
    week: WeekPeriod;
  };

  const [copiedWeekPayload, setCopiedWeekPayload] = useState<CopiedWeekPayload | null>(() => {
    try {
      const raw = localStorage.getItem('tj_copied_week');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.week && Array.isArray(parsed.week.ex)) {
        return parsed as CopiedWeekPayload;
      }
      if (parsed && Array.isArray(parsed.ex)) {
        return {
          sourceStudentId: '',
          sourceStudentName: '',
          week: parsed as WeekPeriod,
        };
      }
      return null;
    } catch (e) {
      return null;
    }
  });
  const copiedWeekData = copiedWeekPayload?.week || null;

  const buildSanitizedPastedWeek = (
    sourceWeek: WeekPeriod,
    targetStudentId: string,
    sourceStudentId?: string
  ): WeekPeriod => {
    const nowIso = new Date().toISOString();
    const clean = sanitizeTemplateWeeks([sourceWeek])[0];
    if (sourceWeek.cy) clean.cy = sourceWeek.cy;
    clean.pub = nowIso;
    clean.firstPublishedAt = nowIso;
    clean.fin = null;
    clean.completedTabs = [];
    clean.activityLog = [];
    recordWeekActivity(clean, 'published', 'Publicado pela primeira vez', 'c', nowIso);
    // If pasted across different students, clear stale fixed k values on % 1RM exercises so target student's 1RM calculates load
    if (!sourceStudentId || sourceStudentId !== targetStudentId) {
      clean.ex = clean.ex.map((ex) => ({
        ...ex,
        k: ex.p > 0 ? 0 : ex.k,
      }));
    }
    return clean;
  };

  const handleCopyWeek = (week: WeekPeriod) => {
    const cleanCopy = sanitizeTemplateWeeks([week])[0];
    if (week.cy) cleanCopy.cy = week.cy;
    const payload: CopiedWeekPayload = {
      sourceStudentId: student.id,
      sourceStudentName: student.name,
      week: cleanCopy,
    };
    setCopiedWeekPayload(payload);
    try {
      localStorage.setItem('tj_copied_week', JSON.stringify(payload));
    } catch (e) {}
    appToast(`Semana ${week.ph} (${week.p}% 1RM) copiada de ${student.name}!`, 'success');
  };

  const handlePasteWeekAsNew = () => {
    if (!copiedWeekData) return;
    const isCrossStudent = copiedWeekPayload?.sourceStudentId && copiedWeekPayload.sourceStudentId !== student.id;
    updateStudent(
      (st) => {
        const cloned = buildSanitizedPastedWeek(
          copiedWeekData,
          st.id,
          copiedWeekPayload?.sourceStudentId
        );
        st.weeks.push(cloned);
      },
      { immediate: true }
    );
    appToast(
      isCrossStudent
        ? `Semana colada e adaptada para ${student.name}! Clique em "Salvar e Entregar" para notificar o aluno.`
        : 'Semana colada e liberada no mapa! Clique em "Salvar e Entregar" para notificar o aluno.',
      'success'
    );
  };

  const handlePasteWeekReplace = async (index: number) => {
    if (!copiedWeekData) return;
    if (
      await appConfirm(`Substituir o conteúdo da Semana ${index + 1} pela semana copiada?`, {
        title: 'Substituir Semana',
        confirmLabel: 'Substituir',
        danger: true,
      })
    ) {
      updateStudent(
        (st) => {
          const cloned = buildSanitizedPastedWeek(
            copiedWeekData,
            st.id,
            copiedWeekPayload?.sourceStudentId
          );
          st.weeks[index] = cloned;
        },
        { immediate: true }
      );
      appToast(`Semana ${index + 1} de ${student.name} substituída! Clique em "Salvar e Entregar" para notificar o aluno.`, 'success');
    }
  };
  const [workoutViewMode, setWorkoutViewMode] = useState<'focus' | 'accordion'>(() => {
    try {
      const savedV3 = localStorage.getItem('tj_workout_view_mode_v3');
      if (savedV3 === 'focus' || savedV3 === 'accordion') {
        return savedV3;
      }
      if (savedV3 === 'list') {
        return 'accordion';
      }
      if (readOnly) {
        return 'focus';
      }
      const savedV2 = localStorage.getItem('tj_workout_view_mode_v2');
      if (savedV2 === 'focus' || savedV2 === 'accordion') {
        return savedV2;
      }
      if (savedV2 === 'list') {
        return 'accordion';
      }
      const savedLegacy = localStorage.getItem('tj_single_ex_mode_v1');
      if (savedLegacy !== null) return savedLegacy === '1' ? 'focus' : 'accordion';
    } catch (e) {}
    if (readOnly) return 'focus';
    return typeof window !== 'undefined' && window.innerWidth <= 768 ? 'focus' : 'accordion';
  });
  const singleExerciseMode = workoutViewMode === 'focus';
  const accordionOnlyOne = workoutViewMode === 'accordion';

  const [currentExIndex, setCurrentExIndex] = useState<number>(0);
  const [collapsedExercises, setCollapsedExercises] = useState<Record<number, boolean>>({});
  const [openMethodPanels, setOpenMethodPanels] = useState<Record<number, boolean>>({});
  const [openAdvancedPanels, setOpenAdvancedPanels] = useState<Record<number, boolean>>({});
  const [openInlineVideoCards, setOpenInlineVideoCards] = useState<Record<number, boolean>>({});
  const [showObsDetails, setShowObsDetails] = useState<boolean>(() => {
    try {
      if (readOnly) {
        return localStorage.getItem('tj_student_show_obs_v2') === '1';
      }
      const saved = localStorage.getItem('tj_show_obs_details_v1');
      return saved !== '0';
    } catch (e) {
      return !readOnly;
    }
  });
  const [cardObsOverrides, setCardObsOverrides] = useState<Record<number, boolean>>({});
  const [studentExecutionView, setStudentExecutionView] = useState<'full' | 'sets_only'>(() => {
    try {
      const saved = localStorage.getItem('tj_student_exec_view_v1');
      return saved === 'sets_only' ? 'sets_only' : 'full';
    } catch (e) {
      return 'full';
    }
  });
  const isSimplifiedStudentPresentation = readOnly && simplifiedPresentation;
  const effectiveStudentExecutionView = isSimplifiedStudentPresentation
    ? 'sets_only'
    : studentExecutionView;
  const [cardInfoOverrides, setCardInfoOverrides] = useState<Record<number, boolean>>({});
  const [setsOnlyShowRpeFailure, setSetsOnlyShowRpeFailure] = useState<boolean>(() => {
    try {
      return localStorage.getItem('tj_sets_only_rpe_v1') === '1';
    } catch (e) {
      return false;
    }
  });
  const setStudentExecutionViewMode = (mode: 'full' | 'sets_only') => {
    setStudentExecutionView(mode);
    setSimplifiedPresentation(false);
    setCardInfoOverrides({});
    try {
      localStorage.setItem('tj_student_exec_view_v1', mode);
    } catch (e) {}
  };
  const toggleSetsOnlyRpeFailure = () => {
    setSetsOnlyShowRpeFailure((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('tj_sets_only_rpe_v1', next ? '1' : '0');
      } catch (e) {}
      return next;
    });
  };
  type WorkoutFontScale = 'normal' | 'large' | 'extra';
  const [workoutFontScale, setWorkoutFontScale] = useState<WorkoutFontScale>(() => {
    try {
      const saved = localStorage.getItem('tj_workout_font_scale_v1');
      if (saved === 'normal' || saved === 'large' || saved === 'extra') {
        return saved;
      }
    } catch (e) {}
    return 'normal';
  });
  const handleSetWorkoutFontScale = (scale: WorkoutFontScale) => {
    setWorkoutFontScale(scale);
    try {
      localStorage.setItem('tj_workout_font_scale_v1', scale);
    } catch (e) {}
  };
  const cycleWorkoutFontScale = () => {
    const next: WorkoutFontScale =
      workoutFontScale === 'normal'
        ? 'large'
        : workoutFontScale === 'large'
        ? 'extra'
        : 'normal';
    handleSetWorkoutFontScale(next);
  };
  const toggleGlobalObsDetails = () => {
    setShowObsDetails((prev) => {
      const next = !prev;
      try {
        if (readOnly) {
          localStorage.setItem('tj_student_show_obs_v2', next ? '1' : '0');
        } else {
          localStorage.setItem('tj_show_obs_details_v1', next ? '1' : '0');
        }
      } catch (e) {}
      setCardObsOverrides({});
      return next;
    });
  };
  const [isViewOptionsOpen, setIsViewOptionsOpen] = useState<boolean>(false);
  const viewOptionsMenuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!isViewOptionsOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        viewOptionsMenuRef.current &&
        !viewOptionsMenuRef.current.contains(e.target as Node)
      ) {
        setIsViewOptionsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsViewOptionsOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isViewOptionsOpen]);
  const [swipeOffsetX, setSwipeOffsetX] = useState<number>(0);
  const [isSwiping, setIsSwiping] = useState<boolean>(false);
  const [slideDirection, setSlideDirection] = useState<'next' | 'prev' | null>(null);
  const stepperContainerRef = useRef<HTMLDivElement | null>(null);
  const sheetBodyRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    lockedAxis: 'x' | 'y' | null;
  } | null>(null);

  const [daySwipeOffsetX, setDaySwipeOffsetX] = useState<number>(0);
  const [isDaySwiping, setIsDaySwiping] = useState<boolean>(false);
  const [daySlideDirection, setDaySlideDirection] = useState<'next' | 'prev' | null>(null);
  const dayTouchStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    lockedAxis: 'x' | 'y' | null;
  } | null>(null);
  const dayMouseDragCleanupRef = useRef<(() => void) | null>(null);
  const justSwipedDayRef = useRef<boolean>(false);

  // Coach workout day tab press-and-drag sideways reordering state
  const tabItemRefs = useRef<(HTMLDivElement | null)[]>([]);
  const justDraggedTabRef = useRef<boolean>(false);
  const tabDragCleanupRef = useRef<(() => void) | null>(null);
  const handleReorderWorkoutTabRef = useRef<(fromIndex: number, toIndex: number) => void>(() => {});
  const [dragTabState, setDragTabState] = useState<{
    fromIndex: number;
    fromLetter: string;
    overIndex: number;
    offsetX: number;
    itemWidth: number;
  } | null>(null);

  // Coach exercise card press-and-drop ("segurar e soltar") state
  const exerciseCardRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const exerciseDragCleanupRef = useRef<(() => void) | null>(null);
  const handleSwapOrMoveExerciseRef = useRef<
    (fromJ: number, targetJ: number | null, targetTab: string | null) => void
  >(() => {});
  const [dragExerciseState, setDragExerciseState] = useState<{
    fromJ: number;
    fromOrderIdx: number;
    name: string;
    offsetX: number;
    offsetY: number;
    overJ: number | null;
    overTab: string | null;
  } | null>(null);

  useEffect(() => {
    return () => {
      tabDragCleanupRef.current?.();
      tabDragCleanupRef.current = null;
      exerciseDragCleanupRef.current?.();
      exerciseDragCleanupRef.current = null;
      dayMouseDragCleanupRef.current?.();
      dayMouseDragCleanupRef.current = null;
    };
  }, []);

  useEffect(() => {
    setOpenInlineVideoCards({});
    setIsViewOptionsOpen(false);
    setCardObsOverrides({});
    exerciseDragCleanupRef.current?.();
    exerciseDragCleanupRef.current = null;
    setDragExerciseState(null);
  }, [activeWeekIndex, activeTab]);

  useEffect(() => {
    if (workoutViewMode !== 'accordion' || activeWeekIndex === null) return;
    const wk = student.weeks[activeWeekIndex];
    if (!wk || !Array.isArray(wk.ex)) return;
    const tabExs = wk.ex
      .map((x, j) => ({ x, j }))
      .filter(({ x }) => x.d === activeTab);
    if (tabExs.length <= 1) return;
    const firstPending = tabExs.findIndex(({ x }) => {
      const total = getExerciseSetsCount(x, store.lib);
      const dnMap = x.dn || {};
      const done = Object.keys(dnMap).filter((k) => k.startsWith('s') && dnMap[k]).length;
      return total === 0 || done < total;
    });
    const openPos = firstPending !== -1 ? firstPending : 0;
    const nextCollapsed: Record<number, boolean> = {};
    tabExs.forEach((we, idx) => {
      if (idx !== openPos) nextCollapsed[we.j] = true;
    });
    setCollapsedExercises(nextCollapsed);
  }, [activeWeekIndex, activeTab, workoutViewMode]);

  useEffect(() => {
    setDaySlideDirection(null);
    setDaySwipeOffsetX(0);
    setIsDaySwiping(false);
    exerciseDragCleanupRef.current?.();
    exerciseDragCleanupRef.current = null;
    setDragExerciseState(null);
  }, [activeWeekIndex]);

  const switchWorkoutTabByDelta = (delta: -1 | 1) => {
    if (activeWeekIndex === null) return false;
    const week = student.weeks[activeWeekIndex];
    if (!week || week.tr.length <= 1) return false;
    const curIdx = week.tr.indexOf(activeTab);
    if (curIdx === -1) return false;
    const targetIdx = curIdx + delta;
    if (targetIdx < 0 || targetIdx >= week.tr.length) return false;

    const targetLetter = week.tr[targetIdx];
    if (!canStudentOpenWorkoutTab(week, targetLetter)) return false;
    setSlideDirection(null);
    setSwipeOffsetX(0);
    setIsSwiping(false);
    setDaySlideDirection(delta > 0 ? 'next' : 'prev');
    setDaySwipeOffsetX(0);
    setIsDaySwiping(false);
    setActiveTab(targetLetter);
    setCurrentExIndex(0);

    requestAnimationFrame(() => {
      tabItemRefs.current[targetIdx]?.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
      if (sheetBodyRef.current && sheetBodyRef.current.scrollTop > 160) {
        sheetBodyRef.current.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
    return true;
  };

  const isInsideHorizontalScrollable = (
    el: HTMLElement | null,
    stopAt: HTMLElement | null
  ): boolean => {
    let cur = el;
    while (cur && cur !== stopAt) {
      if (cur.scrollWidth > cur.clientWidth + 4) {
        const style = window.getComputedStyle(cur);
        if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
          return true;
        }
      }
      cur = cur.parentElement;
    }
    return false;
  };

  const canStartDaySwipe = (
    target: HTMLElement | null,
    container: HTMLElement | null,
    isMouse: boolean
  ): boolean => {
    if (showPicker || dragTabState !== null || dragExerciseState !== null || activeWeekIndex === null) return false;
    const week = student.weeks[activeWeekIndex];
    if (!week || week.tr.length <= 1) return false;
    if (target) {
      const skipSelector = isMouse
        ? 'input, textarea, select, button, a, label, video, iframe, [contenteditable="true"], [data-no-swipe="true"], [data-no-day-swipe="true"]'
        : 'input, textarea, select, video, iframe, [contenteditable="true"], [data-no-swipe="true"], [data-no-day-swipe="true"]';
      if (target.closest(skipSelector)) return false;
      if (isInsideHorizontalScrollable(target, container)) return false;
    }
    return true;
  };

  const goToExercise = (targetIdx: number) => {
    setSlideDirection((prev) => {
      if (targetIdx > currentExIndex) return 'next';
      if (targetIdx < currentExIndex) return 'prev';
      return prev;
    });
    setSwipeOffsetX(0);
    setIsSwiping(false);
    setCurrentExIndex(targetIdx);
    if (sheetBodyRef.current && sheetBodyRef.current.scrollTop > 120) {
      sheetBodyRef.current.scrollTo({ top: 96, behavior: 'smooth' });
    }
  };

  const changeWorkoutViewMode = (
    mode: 'focus' | 'accordion',
    exercisesForTab?: { x: ExerciseSetItem; j: number }[]
  ) => {
    setWorkoutViewMode(mode);
    try {
      localStorage.setItem('tj_workout_view_mode_v3', mode);
      localStorage.setItem('tj_workout_view_mode_v2', mode);
      localStorage.setItem('tj_single_ex_mode_v1', mode === 'focus' ? '1' : '0');
    } catch (e) {}
    if (mode === 'accordion' && exercisesForTab && exercisesForTab.length > 0) {
      const keepIdx = Math.min(Math.max(0, currentExIndex), exercisesForTab.length - 1);
      const next: Record<number, boolean> = {};
      exercisesForTab.forEach((we, i) => {
        if (i !== keepIdx) next[we.j] = true;
      });
      setCollapsedExercises(next);
    }
  };

  // Auto-center active exercise pill in mobile stepper
  useEffect(() => {
    if (workoutViewMode !== 'focus' || !stepperContainerRef.current) return;
    const container = stepperContainerRef.current;
    const activeBtn = container.querySelector('[data-active-step="true"]') as HTMLElement | null;
    if (activeBtn) {
      activeBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [currentExIndex, workoutViewMode, activeTab, activeWeekIndex]);

  // Sync initial workout configuration if navigated from InicioView
  useEffect(() => {
    if (activeWeekIndex === null) {
      setSimplifiedPresentation(false);
    }
  }, [activeWeekIndex]);

  useEffect(() => {
    if (initialWorkoutConfig) {
      if (
        initialWorkoutConfig.weekIndex >= 0 &&
        initialWorkoutConfig.weekIndex < student.weeks.length
      ) {
        setActiveWeekIndex(initialWorkoutConfig.weekIndex);
      }
      if (initialWorkoutConfig.tab) {
        setActiveTab(initialWorkoutConfig.tab);
      }
      if (initialWorkoutConfig.singleExerciseMode !== undefined) {
        setWorkoutViewMode(initialWorkoutConfig.singleExerciseMode ? 'focus' : 'accordion');
      }
      if (initialWorkoutConfig.initialExerciseIndex !== undefined) {
        setCurrentExIndex(initialWorkoutConfig.initialExerciseIndex);
      }
      setSimplifiedPresentation(Boolean(initialWorkoutConfig.simplifiedPresentation));
      if (initialWorkoutConfig.viewMode) {
        setPeriodizationViewMode(initialWorkoutConfig.viewMode);
      }
      if (onClearWorkoutConfig) {
        onClearWorkoutConfig();
      }
    }
  }, [initialWorkoutConfig]);

  // Modals state
  const [showCycleModal, setShowCycleModal] = useState<boolean>(false);
  const [cycleName, setCycleName] = useState<string>('');
  const [cycleObjective, setCycleObjective] = useState<'b' | 'f' | 'p'>('b');
  const [cycleWeeksCount, setCycleWeeksCount] = useState<number>(4);
  const [cycleDivision, setCycleDivision] = useState<PowerliftingDivision>(
    student.division || 'raw_joelheira'
  );

  useEffect(() => {
    setCycleDivision(student.division || 'raw_joelheira');
  }, [student.id, student.division]);

  const [showCompModal, setShowCompModal] = useState<boolean>(false);
  const [editingCompId, setEditingCompId] = useState<string | null>(null);
  const [compName, setCompName] = useState<string>('');
  const [compDate, setCompDate] = useState<string>(iso(new Date()));
  const [compLocation, setCompLocation] = useState<string>('');
  const [compIsMaxTest, setCompIsMaxTest] = useState<boolean>(false);

  // Floating Quick Note modal state
  const [showNoteModal, setShowNoteModal] = useState<boolean>(false);
  const [noteInput, setNoteInput] = useState<string>('');

  // Template / Model Quick Integration state (Coach)
  const [showApplyTemplateModal, setShowApplyTemplateModal] = useState<boolean>(false);
  const [showSaveTemplateModal, setShowSaveTemplateModal] = useState<boolean>(false);
  const [showWorkoutTrash, setShowWorkoutTrash] = useState<boolean>(false);
  const [tplDraftName, setTplDraftName] = useState<string>('');
  const [tplDraftDesc, setTplDraftDesc] = useState<string>('');
  const [tplDraftPhase, setTplDraftPhase] = useState<PhaseType>('Acumulação');
  const [tplSaveScope, setTplSaveScope] = useState<'all' | 'week'>('all');

  const handleOpenSaveTemplateModal = (scope: 'all' | 'week' = 'all') => {
    setTplSaveScope(scope);
    const defaultTitle =
      scope === 'week' && activeWeekIndex !== null
        ? `Modelo ${student.mod} · Sem ${activeWeekIndex + 1} (${student.weeks[activeWeekIndex]?.ph || 'Base'})`
        : `Modelo ${student.mod} · ${student.name.split(' ')[0]} (${student.weeks.length} sem)`;
    setTplDraftName(defaultTitle);
    setTplDraftDesc(`Estrutura criada a partir da periodização de ${student.name}.`);
    setTplDraftPhase(
      (scope === 'week' && activeWeekIndex !== null
        ? student.weeks[activeWeekIndex]?.ph
        : student.weeks[0]?.ph) || 'Acumulação'
    );
    setShowSaveTemplateModal(true);
  };

  const handleConfirmSaveAsTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = tplDraftName.trim();
    if (!cleanName) return;
    const sourceWeeks =
      tplSaveScope === 'week' && activeWeekIndex !== null && student.weeks[activeWeekIndex]
        ? [student.weeks[activeWeekIndex]]
        : student.weeks;
    if (sourceWeeks.length === 0) {
      appToast('Adicione pelo menos uma semana antes de salvar como modelo.', 'info');
      return;
    }
    const cleanWeeks = sanitizeTemplateWeeks(sourceWeeks);
    const today = iso(new Date());
    const newTpl: WorkoutTemplate = {
      id: `tpl_${uid()}`,
      name: cleanName,
      ...(tplDraftDesc.trim() ? { description: tplDraftDesc.trim() } : {}),
      modality: student.mod,
      ...(student.division ? { division: student.division } : {}),
      phase: tplDraftPhase,
      weeksCount: cleanWeeks.length,
      weeks: cleanWeeks,
      tags: Array.from(new Set([student.mod, tplDraftPhase, `${cleanWeeks.length} Semanas`])),
      createdAt: today,
      updatedAt: today,
    };
    const latest = getLatestStore();
    const updatedStore: TeamStore = {
      ...latest,
      templates: [newTpl, ...(latest.templates || [])],
    };
    const committed = saveStore(updatedStore);
    onUpdateStore(committed);
    setShowSaveTemplateModal(false);
    appToast(`Modelo "${cleanName}" salvo na biblioteca de modelos!`, 'success');
  };

  // Phase options & color map
  const PHASE_OPTIONS: PhaseType[] = [
    'Acumulação',
    'Intensificação',
    'Realização',
    'Deload',
  ];
  const PHASE_COLORS: Record<string, string> = {
    Acumulação: '#6fa8bf',
    Intensificação: '#d9ac3c',
    Realização: '#c0261c',
    Deload: '#6b6258',
  };
  const PHASE_SHORT_LABELS: Record<string, string> = {
    Acumulação: 'Acum.',
    Intensificação: 'Intens.',
    Realização: 'Realiz.',
    Deload: 'Deload',
  };

  const getWeekPctMetrics = (w: WeekPeriod) => {
    const basePct = Math.round((Number(w.p) || 0) * 10) / 10;
    const pctItems = (w.ex || []).filter((x) => (Number(x.p) || 0) > 0);
    if (pctItems.length === 0) {
      return {
        basePct,
        effectivePct: basePct,
        minPct: basePct,
        maxPct: basePct,
        hasRange: false,
        pctItemsCount: 0,
      };
    }
    const pcts = pctItems.map((x) => Number(x.p) || 0);
    const avg = Math.round((pcts.reduce((sum, val) => sum + val, 0) / pcts.length) * 10) / 10;
    const minPct = Math.min(...pcts);
    const maxPct = Math.max(...pcts);
    return {
      basePct,
      effectivePct: avg,
      minPct,
      maxPct,
      hasRange: maxPct - minPct >= 1,
      pctItemsCount: pctItems.length,
    };
  };

  // Helper for exercise lookup in library (supports trimmed/case-insensitive & variation fallback)
  const getLibItem = (name: string) => findExerciseLibraryItem(name, store.lib);
  const getVideoLibItem = (name: string) => findExerciseVideoItem(name, store.lib);

  const getDefaultEquipForExercise = (
    exerciseName: string,
    division?: PowerliftingDivision
  ): ExerciseEquipmentTag | undefined => {
    if (!isPowerliftingExercise(exerciseName)) return undefined;
    if (exerciseName === 'Agachamento c/ Faixa') return 'raw_faixa';
    if (exerciseName === 'Macaquinho Alças Baixas') return 'alcas_baixas';
    if (exerciseName === 'Agachamento Equipado') return 'equipado_completo';
    if (exerciseName === 'Supino c/ Camisa') return 'camisa_supino';
    if (exerciseName === 'Supino Camisa + Board') return 'board_press';
    if (exerciseName === 'Terra Equipado' || exerciseName === 'Deadlift Sumô Equipado') {
      return 'equipado_completo';
    }
    const activeDiv = division || student.division || 'raw_joelheira';
    const variation = POWERLIFTING_VARIATIONS[exerciseName];
    if (activeDiv === 'raw_faixa') {
      if (
        exerciseName === 'Agachamento' ||
        exerciseName === 'Squat Low Bar' ||
        exerciseName === 'Squat High Bar'
      ) {
        return 'raw_faixa';
      }
      return 'raw_joelheira';
    }
    if (activeDiv === 'equipado') {
      if (
        exerciseName === 'Agachamento' ||
        exerciseName === 'Squat Low Bar' ||
        exerciseName === 'Terra' ||
        exerciseName === 'Deadlift Convencional' ||
        exerciseName === 'Deadlift Sumô'
      ) {
        return 'equipado_completo';
      }
      if (exerciseName === 'Supino' || exerciseName === 'Board Press') {
        return exerciseName === 'Board Press' ? 'board_press' : 'camisa_supino';
      }
      return variation ? 'raw_joelheira' : undefined;
    }
    return 'raw_joelheira';
  };

  // Filter published weeks if student role readOnly while preserving original index in student.weeks
  const displayedWeekEntries = student.weeks
    .map((w, originalIndex) => ({ w, originalIndex }))
    .filter(({ w }) => !readOnly || !!w.pub);
  const displayedWeeks = displayedWeekEntries.map((entry) => entry.w);

  const currentWeekEntry = displayedWeekEntries.find(({ w }) => !w.fin);
  const currentWeekIndex = currentWeekEntry ? currentWeekEntry.originalIndex : -1;
  const activeStudentWeekIndex = (() => {
    const activeIndex = student.weeks.findIndex((w) => !!w.pub && !w.fin);
    return activeIndex >= 0
      ? activeIndex
      : student.weeks.map((w) => !!w.pub).lastIndexOf(true);
  })();
  const visibleWeekEntries =
    readOnly && !showAllStudentWeeks && activeStudentWeekIndex >= 0
      ? displayedWeekEntries.filter(({ originalIndex }) => originalIndex === activeStudentWeekIndex)
      : displayedWeekEntries;

  // Periodization Map Chart calculation - complete macrocycle roadmap
  const mapWeekEntries = student.weeks.map((w, originalIndex) => ({ w, originalIndex }));
  const publishedWeeksList = student.weeks.filter((w) => !!w.pub);
  const publishedCount = publishedWeeksList.length;
  const totalWeeksCount = student.weeks.length;
  const unpublishedCount = totalWeeksCount - publishedCount;

  // Latest published week index
  const latestPublishedWeekIndex = student.weeks.reduce<number>((latestIdx, w, idx) => {
    if (!w.pub) return latestIdx;
    if (latestIdx === -1) return idx;
    const latestPub = student.weeks[latestIdx]?.pub || '';
    return (w.pub || '') > latestPub ? idx : latestIdx;
  }, -1);

  // Check if there is an active new publication (either triggered in session or unseen by student)
  const latestNewPublishedWeek = student.weeks.reduce<number>((found, w, idx) => {
    if (!w.pub) return found;
    const isRecentInSession = newlyPublishedWeekIndex === idx || newlyPublishedWeekIndex === -1;
    const isUnseenByStudent = !student.seen || (w.pub > student.seen);
    if (isRecentInSession || isUnseenByStudent) {
      return idx;
    }
    return found;
  }, -1);

  const planStart = student.ps || iso(new Date());
  const planStartDate = new Date(planStart + 'T12:00:00');
  const mapWeeksCount = Math.max(mapWeekEntries.length, 1);
  const weeksCount = mapWeeksCount;
  const chartPlotStartX = 50;
  const chartPlotRightPad = 20;
  const minSlotWidth = 54;
  const svgWidth = Math.max(600, mapWeeksCount * minSlotWidth + chartPlotStartX + chartPlotRightPad);
  const slotWidth = (svgWidth - chartPlotStartX - chartPlotRightPad) / mapWeeksCount;
  const barWidth = Math.min(46, Math.max(26, slotWidth - 14));
  const svgHeight = 252;
  const topPadding = 48;
  const bottomPadding = 54;

  const getWeekIndexFromDate = (dateStr: string): number => {
    if (!dateStr) return -1;
    const d = new Date(dateStr + 'T12:00:00');
    if (Number.isNaN(d.getTime()) || Number.isNaN(planStartDate.getTime())) return -1;
    return Math.floor((d.getTime() - planStartDate.getTime()) / 864e5 / 7);
  };

  // State update helpers (strictly isolated to active student.id against latest authoritative store)
  const updateStudent = (
    mutator: (st: Student) => void,
    options?: { immediate?: boolean; skipEditStamp?: boolean }
  ) => {
    const nowIso = new Date().toISOString();
    const updatedStore = updateStudentInStore(
      student.id,
      (st) => {
        const beforeJson = JSON.stringify(st);
        mutator(st);
        if (JSON.stringify(st) === beforeJson) {
          return;
        }
        if (!readOnly && !options?.skipEditStamp) {
          st.lastWorkoutEditedAt = nowIso;
          if (activeWeekIndex !== null && st.weeks[activeWeekIndex]) {
            recordWeekActivity(
              st.weeks[activeWeekIndex],
              'edited',
              'Treino editado pelo treinador',
              'c',
              nowIso
            );
          }
        }
      },
      {
        immediate: options?.immediate,
        // Keep coach edits local until the explicit save-and-deliver action.
        deferRemoteSync: !readOnly && !studentHomeEmbedded,
      }
    );
    if (updatedStore) {
      onUpdateStore(updatedStore);
    }
  };

  // Deliver workouts to Firestore + verify cloud persistence + create Notificações notice
  const handleDeliverWorkout = async (targetWeekIndices?: number[] | null) => {
    if (readOnly || isDelivering) return;
    setIsDelivering(true);
    try {
      const res = await deliverStudentWorkoutToServer(student.id, {
        weekIndices:
          targetWeekIndices && targetWeekIndices.length > 0 ? targetWeekIndices : undefined,
        activeWeekIndex,
      });
      if (!res) {
        appToast('Não há semanas válidas para salvar e entregar. Crie ou selecione uma semana primeiro.', 'info');
        return;
      }
      onUpdateStore(res.store);
      setNewlyPublishedWeekIndex(
        res.notice.weekIndices.length === 1 ? res.notice.weekIndices[0] : -1
      );
      setShowNewPublicationBanner(true);
      if (res.ok) {
        appToast(
          `Treino salvo e entregue na nuvem para ${student.name}! Aviso criado em Notificações.`,
          'success'
        );
      } else if (res.offline) {
        appToast(
          'Treino salvo no computador/dispositivo! Sem internet no momento — será entregue na nuvem ao reconectar.',
          'info'
        );
      } else if (res.quota) {
        appToast(
          'Treino salvo localmente com sucesso! Limite diário da nuvem atingido no momento.',
          'info'
        );
      } else {
        appToast(
          'Treino salvo localmente e aviso criado em Notificações. Clique em Atualizar para reenviar para a nuvem.',
          'info'
        );
      }
    } catch (error) {
      console.error('Falha ao salvar e entregar o treino:', error);
      appToast(
        'O treino foi mantido neste dispositivo, mas não foi possível confirmar o envio. Verifique a conexão e tente novamente.',
        'error'
      );
    } finally {
      setIsDelivering(false);
    }
  };

  const handleCopyStudentDirectLink = async () => {
    let token = student.accessToken;
    if (!token) {
      token = generateStudentAccessToken();
      updateStudent(
        (st) => {
          if (!st.accessToken) {
            st.accessToken = token;
          } else {
            token = st.accessToken;
          }
        },
        { immediate: true, skipEditStamp: true }
      );
    }
    const directUrl = buildStudentDirectAccessUrl(student.id, token);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(directUrl);
        setCopiedStudentLink(true);
        window.setTimeout(() => setCopiedStudentLink(false), 2500);
        appToast(
          `Link direto de ${student.name} copiado! Ao abrir no celular, o treino abre logado.`,
          'success'
        );
        return;
      }
    } catch {}

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Treino · ${student.name}`,
          text: `Acesse seu treino atualizado no Team John:`,
          url: directUrl,
        });
        return;
      } catch {}
    }

    appToast(`Link direto de ${student.name}: ${directUrl}`, 'info');
  };

  const handleExportStudentBackup = () => {
    try {
      exportStudentBackupJSON(student, { onlyPublishedWeeks: false });
      appToast(`Backup em JSON de ${student.name} gerado para enviar ao aluno!`, 'success');
    } catch {
      appToast('Não foi possível exportar o backup do aluno.', 'error');
    }
  };

  const handleImportStudentBackup = async (file: File) => {
    if (!file) return;
    if (
      await appConfirm(
        `Deseja restaurar o backup de ${student.name}? Os dados e treinos atuais serão substituídos.`,
        { title: 'Restaurar Backup do Aluno', confirmLabel: 'Restaurar', danger: true }
      )
    ) {
      try {
        const nextStore = await importStudentBackupJSON(file, student.id);
        onUpdateStore(nextStore);
        appToast(`Backup de ${student.name} restaurado com sucesso!`, 'success');
      } catch (err: any) {
        appToast(err?.message || 'Falha ao importar backup do aluno.', 'error');
      }
    }
  };

  // Week Operations
  const handleAddWeek = () => {
    const nextIdx = student.weeks.length;
    const nowIso = new Date().toISOString();
    updateStudent(
      (st) => {
        const n = st.weeks.length;
        const w = genWeeks(1, st.rm, n, st.division || 'raw_joelheira', true)[0];
        w.pub = w.pub || nowIso;
        recordWeekActivity(w, 'published', 'Publicado pela primeira vez', 'c', w.pub);
        st.weeks.push(w);
      },
      { immediate: true }
    );
    setNewlyPublishedWeekIndex(nextIdx);
    setShowNewPublicationBanner(true);
    appToast('Nova semana criada, liberada e destacada no mapa!', 'success');
  };

  const handleRestoreWorkoutTrashEntry = async (trashEntryId: string) => {
    if (!canManageWorkoutTrash) return;
    const entry = student.workoutTrash?.find((item) => item.id === trashEntryId);
    if (!entry) return;

    if (entry.kind === 'workout') {
      const targetWeek = student.weeks.find((week) => week.id === entry.weekId);
      if (!targetWeek) {
        appToast('Restaure a semana correspondente antes de restaurar este treino.', 'error');
        return;
      }
      if (targetWeek.tr.includes(entry.tabLetter)) {
        appToast(
          `O Treino ${entry.tabLetter} já existe nessa semana. Remova o conflito antes de restaurar.`,
          'error'
        );
        return;
      }
    }

    const label =
      entry.kind === 'week'
        ? `Semana ${entry.weekIndex + 1}`
        : `Treino ${entry.tabLetter} da Semana ${entry.weekIndex + 1}`;
    if (
      !(await appConfirm(`Restaurar ${label} para a periodização?`, {
        title: 'Restaurar da Lixeira',
        confirmLabel: 'Restaurar',
      }))
    ) {
      return;
    }

    let restored = false;
    updateStudent(
      (st) => {
        const archivedEntry = st.workoutTrash?.find((item) => item.id === trashEntryId);
        if (!archivedEntry) return;

        if (archivedEntry.kind === 'week') {
          const insertAt = Math.max(0, Math.min(archivedEntry.weekIndex, st.weeks.length));
          const restoredWeek = JSON.parse(JSON.stringify(archivedEntry.week)) as WeekPeriod;
          st.weeks.splice(insertAt, 0, restoredWeek);

          if (st.scheduledWorkouts || archivedEntry.scheduledWorkouts?.length) {
            const schedules = { ...(st.scheduledWorkouts || {}) };
            Object.entries(schedules).forEach(([date, scheduled]) => {
              if (scheduled.weekIndex >= insertAt) {
                schedules[date] = { ...scheduled, weekIndex: scheduled.weekIndex + 1 };
              }
            });
            archivedEntry.scheduledWorkouts.forEach(({ date, workout }) => {
              if (!schedules[date]) schedules[date] = { ...workout, weekIndex: insertAt };
            });
            st.scheduledWorkouts = schedules;
          }

          st.workoutTrash = (st.workoutTrash || [])
            .filter((item) => item.id !== trashEntryId)
            .map((item) => {
              if (item.kind === 'workout' && item.weekId === restoredWeek.id) {
                return { ...item, weekIndex: insertAt };
              }
              return item.weekIndex >= insertAt
                ? { ...item, weekIndex: item.weekIndex + 1 }
                : item;
            });
          restored = true;
          return;
        }

        const targetWeek = st.weeks.find((week) => week.id === archivedEntry.weekId);
        if (!targetWeek || targetWeek.tr.includes(archivedEntry.tabLetter)) return;

        targetWeek.tr.splice(
          Math.max(0, Math.min(archivedEntry.tabIndex, targetWeek.tr.length)),
          0,
          archivedEntry.tabLetter
        );
        archivedEntry.exercises.forEach(({ index, exercise }) => {
          targetWeek.ex.splice(
            Math.max(0, Math.min(index, targetWeek.ex.length)),
            0,
            JSON.parse(JSON.stringify(exercise)) as ExerciseSetItem
          );
        });
        if (archivedEntry.wasCompleted) {
          targetWeek.completedTabs = [...(targetWeek.completedTabs || []), archivedEntry.tabLetter];
        }
        if (archivedEntry.note !== undefined) {
          targetWeek.notes = { ...(targetWeek.notes || {}), [archivedEntry.tabLetter]: archivedEntry.note };
        }
        st.workoutTrash = (st.workoutTrash || []).filter((item) => item.id !== trashEntryId);
        restored = true;
      },
      { immediate: true }
    );

    if (restored) {
      appToast(`${label} restaurado com sucesso.`, 'success');
    } else {
      appToast('Não foi possível restaurar: os dados mudaram ou há um conflito.', 'error');
    }
  };

  const handleDeleteWeek = async (index: number) => {
    if (!canManageWorkoutTrash) return;
    const weekToDelete = student.weeks[index];
    if (!weekToDelete) return;
    if (
      await appConfirm(
        `Mover a Semana ${index + 1} para a lixeira? O treinador poderá restaurá-la.`,
        {
          title: 'Mover Semana para a Lixeira',
          confirmLabel: 'Mover para a Lixeira',
          danger: true,
        }
      )
    ) {
      updateStudent(
        (st) => {
          const week = st.weeks[index];
          if (!week) return;
          week.id = week.id || `week-${uid()}-${Date.now()}`;
          const scheduledWorkouts = Object.entries(st.scheduledWorkouts || {}).flatMap(
            ([date, scheduled]) =>
              scheduled?.weekIndex === index ? [{ date, workout: { ...scheduled } }] : []
          );
          const trashEntry: WorkoutTrashEntry = {
            id: `trash-${uid()}-${Date.now()}`,
            kind: 'week',
            deletedAt: new Date().toISOString(),
            deletedBy: 'c',
            weekIndex: index,
            week: JSON.parse(JSON.stringify(week)) as WeekPeriod,
            scheduledWorkouts,
          };
          st.workoutTrash = [...(st.workoutTrash || []), trashEntry];
          st.weeks.splice(index, 1);
          st.workoutTrash = st.workoutTrash.map((item) =>
            item.id !== trashEntry.id && item.weekIndex > index
              ? { ...item, weekIndex: item.weekIndex - 1 }
              : item
          );
          if (st.scheduledWorkouts) {
            const nextScheduled: typeof st.scheduledWorkouts = {};
            Object.entries(st.scheduledWorkouts).forEach(([dateKey, sched]) => {
              if (!sched) return;
              if (sched.weekIndex === index) return;
              nextScheduled[dateKey] =
                sched.weekIndex > index
                  ? { ...sched, weekIndex: sched.weekIndex - 1 }
                  : sched;
            });
            st.scheduledWorkouts = nextScheduled;
          }
        },
        { immediate: true }
      );
      setActiveWeekIndex((prev) => {
        if (prev === null) return null;
        if (prev === index) return null;
        return prev > index ? prev - 1 : prev;
      });
      setChartSelectedWeekIndex((prev) => {
        if (prev === null) return null;
        if (prev === index) return null;
        return prev > index ? prev - 1 : prev;
      });
      setNewlyPublishedWeekIndex((prev) => {
        if (prev === null || prev === -1) return prev;
        if (prev === index) return null;
        return prev > index ? prev - 1 : prev;
      });
      setExpandedLogWeeks((prev) => {
        const next: Record<number, boolean> = {};
        Object.entries(prev).forEach(([k, val]) => {
          const wk = Number(k);
          if (!Number.isFinite(wk) || wk === index || !val) return;
          next[wk > index ? wk - 1 : wk] = true;
        });
        return next;
      });
      appToast(`Semana ${index + 1} movida para a lixeira.`, 'success');
    }
  };

  const handleGenerateCycle = async () => {
    const divMeta = getDivisionMeta(student.division);
    if (
      await appConfirm(
        `Substituir todas as semanas existentes deste aluno pelo novo ciclo (${divMeta.label})?`,
        { title: 'Gerar Novo Ciclo', confirmLabel: 'Substituir', danger: true }
      )
    ) {
      const nowIso = new Date().toISOString();
      updateStudent(
        (st) => {
          const generated = genWeeks(4, st.rm, 0, st.division || 'raw_joelheira', true);
          generated.forEach((w) => {
            w.pub = w.pub || nowIso;
            recordWeekActivity(w, 'published', 'Publicado pela primeira vez', 'c', w.pub);
          });
          st.weeks = generated;
          if (st.scheduledWorkouts) {
            const nextScheduled: typeof st.scheduledWorkouts = {};
            Object.entries(st.scheduledWorkouts).forEach(([dateKey, sched]) => {
              if (sched && sched.weekIndex >= 0 && sched.weekIndex < generated.length) {
                nextScheduled[dateKey] = sched;
              }
            });
            st.scheduledWorkouts = nextScheduled;
          }
        },
        { immediate: true }
      );
      setActiveWeekIndex(null);
      setChartSelectedWeekIndex(0);
      setExpandedLogWeeks({});
      setNewlyPublishedWeekIndex(0);
      setShowNewPublicationBanner(true);
      appToast('Novo ciclo gerado e liberado no mapa da periodização!', 'success');
    }
  };

  const handleAddCustomCycle = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    const startIdx = student.weeks.length;
    updateStudent(
      (st) => {
        const name = cycleName.trim() || `Ciclo ${new Set(st.weeks.map((w) => w.cy || '0')).size + 1}`;
        if (!st.weeks.some((w) => w.cy)) {
          st.weeks.forEach((w) => (w.cy = 'Ciclo 1'));
        }
        const newCycleWeeks = genCustomCycle(
          cycleWeeksCount,
          cycleObjective,
          st.rm,
          name,
          cycleDivision
        );
        const nowIso = new Date().toISOString();
        newCycleWeeks.forEach((w) => {
          if (!w.pub) w.pub = nowIso;
          recordWeekActivity(w, 'published', 'Publicado pela primeira vez', 'c', w.pub);
        });
        st.weeks.push(...newCycleWeeks);
      },
      { immediate: true }
    );
    setShowCycleModal(false);
    setNewlyPublishedWeekIndex(startIdx);
    setShowNewPublicationBanner(true);
    appToast('Novo ciclo adicionado, liberado e visível no mapa!', 'success');
  };

  const handlePublishWeek = (weekIndex: number, publish: boolean) => {
    const nowIso = new Date().toISOString();
    updateStudent(
      (st) => {
        const w = st.weeks[weekIndex];
        if (!w) return;
        if (publish) {
          w.pub = w.pub || nowIso;
          recordWeekActivity(w, 'published', 'Publicado pela primeira vez', 'c', w.pub);
        } else {
          w.pub = null;
        }
      },
      { immediate: true }
    );
    if (publish) {
      setNewlyPublishedWeekIndex(weekIndex);
      setShowNewPublicationBanner(true);
    } else {
      if (newlyPublishedWeekIndex === weekIndex) setNewlyPublishedWeekIndex(null);
    }
    appToast(
      publish
        ? `Semana ${weekIndex + 1} liberada! Clique em "Salvar e Entregar" para notificar o aluno.`
        : `Semana ${weekIndex + 1} voltou para rascunho.`,
      publish ? 'success' : 'info'
    );
  };

  const handlePublishAllWeeks = () => {
    updateStudent(
      (st) => {
        const nowIso = new Date().toISOString();
        st.weeks.forEach((w) => {
          w.pub = w.pub || nowIso;
          recordWeekActivity(w, 'published', 'Publicado pela primeira vez', 'c', w.pub);
        });
      },
      { immediate: true }
    );
    setNewlyPublishedWeekIndex(-1);
    setShowNewPublicationBanner(true);
    appToast(`Todas as semanas de ${student.name} foram liberadas no mapa da periodização!`, 'success');
  };

  const handleChangeWeekPhase = (weekIndex: number, nextPhase: PhaseType) => {
    if (readOnly) return;
    const currentWeek = student.weeks[weekIndex];
    if (!currentWeek || currentWeek.ph === nextPhase) return;
    updateStudent((st) => {
      const w = st.weeks[weekIndex];
      if (!w) return;
      w.ph = nextPhase;
      recordWeekActivity(w, 'edited', `Fase alterada para ${nextPhase}`, 'c');
    });
    appToast(`Semana ${weekIndex + 1} alterada para ${nextPhase}!`, 'success');
  };

  const handleChangeWeekBasePct = (weekIndex: number, rawPct: number) => {
    if (readOnly || Number.isNaN(rawPct)) return;
    const nextPct = Math.min(110, Math.max(40, Math.round(rawPct * 10) / 10));
    updateStudent((st) => {
      const w = st.weeks[weekIndex];
      if (!w) return;
      const prevBase = Number(w.p) || 0;
      const delta = nextPct - prevBase;
      w.p = nextPct;
      if (delta !== 0) {
        w.ex.forEach((x) => {
          if ((Number(x.p) || 0) > 0) {
            x.p = Math.min(110, Math.max(40, Math.round((Number(x.p) + delta) * 10) / 10));
            if (!x.wlCustom) delete x.wl;
          }
        });
      }
      recordWeekActivity(w, 'edited', `Intensidade ajustada para ${nextPct}% 1RM`, 'c');
    });
  };

  const handleFinishWeek = async (weekIndex: number) => {
    if (!readOnly) {
      appToast('Apenas o aluno pode concluir ou reabrir a semana na execução do treino.', 'info');
      return;
    }
    const wasFinished = Boolean(student.weeks[weekIndex]?.fin);
    updateStudent(
      (st) => {
        const w = st.weeks[weekIndex];
        if (!w) return;
        const nowIso = new Date().toISOString();
        const nextFin = w.fin ? null : iso(new Date());
        w.fin = nextFin;
        if (nextFin) {
          recordWeekActivity(w, 'completed', 'Semana concluída pelo aluno', 'a', nowIso);
          st.workoutNotifications = st.workoutNotifications || [];
          st.workoutNotifications.unshift({
            id: uid(),
            studentId: st.id,
            studentName: st.name,
            weekIndex,
            tab: 'Semana completa',
            completedAt: nowIso,
            summary: `${(w.ex || []).length} exercícios`,
            readByCoach: false,
          });
          st.workoutNotifications = st.workoutNotifications.slice(0, 40);
        }
      },
      { immediate: true }
    );

    if (!wasFinished && weekIndex >= student.weeks.length - 1) {
      appToast('Última semana do ciclo concluída! Seu treinador foi notificado.', 'success');
    }
    void handleSaveStudentLoadsToCloud({ silent: true });
  };

  const handleFinishWorkoutTab = (weekIndex: number, tabLabel: string) => {
    if (!readOnly) {
      appToast('Na prescrição do treinador o treino não é marcado como feito — apenas o aluno conclui o treino.', 'info');
      return;
    }
    const wasTabDone = Boolean(student.weeks[weekIndex]?.completedTabs?.includes(tabLabel));
    let completedWholeWeek = false;
    updateStudent(
      (st) => {
        const w = st.weeks[weekIndex];
        if (!w) return;
        w.completedTabs = w.completedTabs || [];
        const idx = w.completedTabs.indexOf(tabLabel);
        if (idx >= 0) {
          w.completedTabs.splice(idx, 1);
          w.fin = null;
        } else {
          w.completedTabs.push(tabLabel);
          const now = new Date();
          const nowIso = now.toISOString();
          const todayIso = iso(now);
          st.lastWorkoutDate = todayIso;
          st.lastWorkoutTime = nowIso;
          st.activityDates = st.activityDates || [];
          if (!st.activityDates.includes(todayIso)) {
            st.activityDates.push(todayIso);
          }
          const tabExCount = (w.ex || []).filter((item) => item.d === tabLabel).length;
          st.workoutNotifications = st.workoutNotifications || [];
          st.workoutNotifications.unshift({
            id: uid(),
            studentId: st.id,
            studentName: st.name,
            weekIndex,
            tab: tabLabel,
            completedAt: nowIso,
            summary: `${tabExCount} exercício(s)`,
            readByCoach: false,
          });
          st.workoutNotifications = st.workoutNotifications.slice(0, 40);
          const allDone = w.tr.every((t) => w.completedTabs?.includes(t));
          if (allDone) {
            w.fin = todayIso;
            completedWholeWeek = true;
            recordWeekActivity(w, 'completed', 'Semana concluída pelo aluno', 'a', nowIso);
            const nextUnfinishedIdx = st.weeks.findIndex(
              (wk, i) => i > weekIndex && !wk.fin && (!readOnly || !!wk.pub)
            );
            if (nextUnfinishedIdx !== -1) {
              setActiveWeekIndex(nextUnfinishedIdx);
            }
          }
        }
      },
      { immediate: true }
    );
    if (!wasTabDone) {
      const currentWeek = student.weeks[weekIndex];
      if (currentWeek) {
        const completedAfter = new Set(currentWeek.completedTabs || []);
        completedAfter.add(tabLabel);
        const nextTab = currentWeek.tr.find((tab) => !completedAfter.has(tab));
        if (nextTab) {
          setActiveTab(nextTab);
          setCurrentExIndex(0);
          const nextTabIndex = currentWeek.tr.indexOf(nextTab);
          requestAnimationFrame(() => {
            tabItemRefs.current[nextTabIndex]?.scrollIntoView({
              behavior: 'smooth',
              inline: 'center',
              block: 'nearest',
            });
          });
        }
      }
    }
    if (wasTabDone) {
      appToast(`Treino ${tabLabel} reaberto.`, 'info');
    } else if (completedWholeWeek) {
      triggerWorkoutConfetti(`${student.id}:${weekIndex}:${tabLabel}`);
      appToast(`Treino ${tabLabel} e Semana ${weekIndex + 1} concluídos! Cargas salvas na nuvem e treinador notificado.`, 'success');
    } else {
      triggerWorkoutConfetti(`${student.id}:${weekIndex}:${tabLabel}`);
      appToast(`Treino ${tabLabel} concluído! Cargas salvas na nuvem e treinador notificado.`, 'success');
    }
    void handleSaveStudentLoadsToCloud({ silent: true });
  };

  const handleResetWeekExecution = async (weekIndex: number) => {
    if (readOnly) return;
    if (
      await appConfirm(
        `Limpar todas as marcações de execução (séries feitas, RPE registrado e conclusão) da Semana ${weekIndex + 1} para que fique 100% pendente para o aluno?`,
        {
          title: 'Limpar Execução da Semana',
          confirmLabel: 'Limpar Marcações',
          danger: true,
        }
      )
    ) {
      updateStudent(
        (st) => {
          const w = st.weeks[weekIndex];
          if (!w) return;
          w.fin = null;
          w.completedTabs = [];
          w.ex.forEach((x) => {
            delete x.dn;
            delete x.rpe;
            delete x.fl;
            delete x.fp;
            delete x.fin;
          });
        },
        { immediate: true }
      );
      appToast(`Marcações da Semana ${weekIndex + 1} limpas para o aluno executar.`, 'success');
    }
  };

  // Competition handlers
  const openNewCompModal = () => {
    setEditingCompId(null);
    setCompName('');
    setCompDate(iso(new Date()));
    setCompLocation('');
    setCompIsMaxTest(false);
    setShowCompModal(true);
  };

  const openEditCompModal = (comp: Competition) => {
    setEditingCompId(comp.id);
    setCompName(comp.n || '');
    setCompDate(comp.d || iso(new Date()));
    setCompLocation(comp.l || '');
    setCompIsMaxTest(Boolean(comp.isMaxTest));
    setShowCompModal(true);
  };

  const handleSaveCompetition = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = compName.trim();
    if (!cleanName || !compDate) return;
    const isEditing = Boolean(editingCompId);
    const cleanLocation = compLocation.trim() || undefined;

    updateStudent(
      (st) => {
        st.comps = st.comps || [];
        if (editingCompId) {
          const idx = st.comps.findIndex((c) => c.id === editingCompId);
          if (idx >= 0) {
            st.comps[idx] = {
              ...st.comps[idx],
              n: cleanName,
              d: compDate,
              l: cleanLocation,
              isMaxTest: compIsMaxTest,
            };
            return;
          }
        }
        st.comps.push({
          id: uid(),
          n: cleanName,
          d: compDate,
          l: cleanLocation,
          isMaxTest: compIsMaxTest,
        });
      },
      { immediate: true }
    );
    setShowCompModal(false);
    setEditingCompId(null);
    setCompName('');
    setCompDate(iso(new Date()));
    setCompLocation('');
    setCompIsMaxTest(false);
    appToast(
      compIsMaxTest
        ? isEditing
          ? `Dia de teste máximo "${cleanName}" atualizado!`
          : `Dia de teste máximo "${cleanName}" adicionado!`
        : isEditing
          ? `Competição "${cleanName}" atualizada!`
          : `Competição "${cleanName}" adicionada!`,
      'success'
    );
  };

  const handleDeleteCompetition = async (compId: string) => {
    if (
      await appConfirm('Remover este evento?', {
        title: 'Remover Evento',
        confirmLabel: 'Remover',
        danger: true,
      })
    ) {
      updateStudent(
        (st) => {
          st.comps = (st.comps || []).filter((c) => c.id !== compId);
        },
        { immediate: true }
      );
      appToast('Competição removida.', 'info');
    }
  };

  // Quick session note handler
  const handleSaveSessionNote = (overrideText?: string) => {
    if (activeWeekIndex === null) return;
    const trimmed = (overrideText ?? noteInput).trim();
    updateStudent((st) => {
      const w = st.weeks[activeWeekIndex];
      if (!w) return;
      w.notes = w.notes || {};
      if (trimmed) {
        w.notes[activeTab] = trimmed;
      } else {
        delete w.notes[activeTab];
      }
    });
    setShowNoteModal(false);
  };

  const openExercisePicker = () => {
    setReplacingExIndex(null);
    setPendingPickerEx(null);
    setBatchSelectedEx([]);
    setPickerGroupFilter('all');
    setPickerShowAll(false);
    setShowPicker(true);
    setSearchQuery('');
  };

  const openSwapExercisePicker = (exIdx: number) => {
    if (readOnly || activeWeekIndex === null) return;
    const w = student.weeks[activeWeekIndex];
    if (!w || !w.ex[exIdx]) return;
    setReplacingExIndex(exIdx);
    setPendingPickerEx(null);
    setBatchSelectedEx([]);
    setPickerFilter('all');
    setPickerGroupFilter('all');
    setPickerMobilityFilter('all');
    setPickerRpgFilter('all');
    setPickerShowAll(false);
    setSearchQuery('');
    setShowPicker(true);
    if (sheetBodyRef.current) {
      sheetBodyRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleDeleteWorkoutTab = async (tabLetter: string) => {
    if (!canManageWorkoutTrash || activeWeekIndex === null) return;
    const week = student.weeks[activeWeekIndex];
    if (!week || week.tr.length <= 1) {
      appToast('A semana precisa ter pelo menos 1 treino.', 'info');
      return;
    }
    const tabExCount = week.ex.filter((ex) => ex.d === tabLetter).length;
    const confirmed = await appConfirm(
      `Mover o Treino ${tabLetter} e seus ${tabExCount} exercício(s) para a lixeira? O treinador poderá restaurá-lo.`,
      {
        title: `Mover Treino ${tabLetter} para a Lixeira`,
        confirmLabel: 'Mover para a Lixeira',
        danger: true,
      }
    );
    if (!confirmed) return;
    const nextRemainingTab = week.tr.find((t) => t !== tabLetter) || 'A';
    updateStudent((st) => {
      const w = st.weeks[activeWeekIndex];
      if (!w || !w.tr.includes(tabLetter) || w.tr.length <= 1) return;
      w.id = w.id || `week-${uid()}-${Date.now()}`;
      const tabIndex = w.tr.indexOf(tabLetter);
      const exercises = w.ex.reduce<Array<{ index: number; exercise: ExerciseSetItem }>>(
        (archived, exercise, index) => {
          if (exercise.d === tabLetter) archived.push({ index, exercise });
          return archived;
        },
        []
      );
      const trashEntry: WorkoutTrashEntry = {
        id: `trash-${uid()}-${Date.now()}`,
        kind: 'workout',
        deletedAt: new Date().toISOString(),
        deletedBy: 'c',
        weekId: w.id,
        weekIndex: activeWeekIndex,
        tabIndex,
        tabLetter,
        exercises: JSON.parse(JSON.stringify(exercises)) as Array<{
          index: number;
          exercise: ExerciseSetItem;
        }>,
        wasCompleted: Boolean(w.completedTabs?.includes(tabLetter)),
        note: w.notes?.[tabLetter],
      };
      st.workoutTrash = [...(st.workoutTrash || []), trashEntry];
      w.tr = w.tr.filter((t) => t !== tabLetter);
      w.ex = w.ex.filter((ex) => ex.d !== tabLetter);
      if (w.completedTabs) {
        w.completedTabs = w.completedTabs.filter((t) => t !== tabLetter);
      }
      if (w.notes && w.notes[tabLetter]) {
        delete w.notes[tabLetter];
      }
    });
    if (activeTab === tabLetter) {
      setSlideDirection(null);
      setSwipeOffsetX(0);
      setIsSwiping(false);
      setActiveTab(nextRemainingTab);
      setCurrentExIndex(0);
    }
    appToast(`Treino ${tabLetter} movido para a lixeira.`, 'success');
  };

  const handleReorderWorkoutTab = (fromIndex: number, toIndex: number) => {
    if (readOnly || activeWeekIndex === null || fromIndex === toIndex) return;
    const week = student.weeks[activeWeekIndex];
    if (!week || !week.tr || week.tr.length <= 1) return;
    if (
      fromIndex < 0 ||
      fromIndex >= week.tr.length ||
      toIndex < 0 ||
      toIndex >= week.tr.length
    ) {
      return;
    }

    const baseTabs = [...week.tr];
    const movedOrder = [...baseTabs];
    const [draggedLetter] = movedOrder.splice(fromIndex, 1);
    movedOrder.splice(toIndex, 0, draggedLetter);

    const letterMap: Record<string, string> = {};
    baseTabs.forEach((slotLetter, idx) => {
      const sourceLetter = movedOrder[idx];
      if (sourceLetter) {
        letterMap[sourceLetter] = slotLetter;
      }
    });

    const targetLetter = letterMap[draggedLetter] || draggedLetter;

    updateStudent(
      (st) => {
        const w = st.weeks[activeWeekIndex];
        if (!w) return;

        // Remap each exercise's day assignment and preserve relative order inside each day
        const dayOrderIndex = new Map(w.tr.map((t, i) => [t, i]));
        w.ex = w.ex.map((ex) => ({
          ...ex,
          d: letterMap[ex.d] || ex.d,
        }));
        w.ex.sort(
          (a, b) =>
            (dayOrderIndex.get(a.d) ?? 999) - (dayOrderIndex.get(b.d) ?? 999)
        );

        // Remap coach per-day notes
        if (w.notes) {
          const nextNotes: Record<string, string> = {};
          Object.entries(w.notes).forEach(([k, v]) => {
            const mappedKey = letterMap[k] || k;
            if (v) nextNotes[mappedKey] = v;
          });
          w.notes = nextNotes;
        }

        // Remap completed tabs for this week
        if (w.completedTabs && w.completedTabs.length > 0) {
          w.completedTabs = Array.from(
            new Set(w.completedTabs.map((t) => letterMap[t] || t))
          );
        }

        // Keep calendar scheduled workouts aligned with the moved day
        if (st.scheduledWorkouts) {
          Object.keys(st.scheduledWorkouts).forEach((dateKey) => {
            const sched = st.scheduledWorkouts![dateKey];
            if (sched && sched.weekIndex === activeWeekIndex) {
              sched.workoutLabel =
                letterMap[sched.workoutLabel] || sched.workoutLabel;
            }
          });
        }
      });

    setSlideDirection(null);
    setSwipeOffsetX(0);
    setIsSwiping(false);
    setActiveTab(targetLetter);
    setCurrentExIndex(0);
    appToast(
      `Treino ${draggedLetter} movido para Treino ${targetLetter}!`,
      'success'
    );
  };

  handleReorderWorkoutTabRef.current = handleReorderWorkoutTab;

  const handleTabPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    letter: string,
    index: number
  ) => {
    if (readOnly || activeWeekIndex === null) return;
    const week = student.weeks[activeWeekIndex];
    if (!week || week.tr.length <= 1) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    tabDragCleanupRef.current?.();

    const initialRects = week.tr.map((_, idx) => {
      const el = tabItemRefs.current[idx];
      if (!el) return { left: idx * 110, right: (idx + 1) * 110, center: idx * 110 + 55, width: 102 };
      const rect = el.getBoundingClientRect();
      return {
        left: rect.left,
        right: rect.right,
        center: rect.left + rect.width / 2,
        width: rect.width,
      };
    });

    const fromRect = initialRects[index];
    const nextRect = initialRects[index + 1];
    const prevRect = initialRects[index - 1];
    const itemWidth = nextRect
      ? Math.max(60, nextRect.left - fromRect.left)
      : prevRect
      ? Math.max(60, fromRect.left - prevRect.left)
      : fromRect.width + 8;

    const buttonEl = e.currentTarget;
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;
    let isDragging = false;
    let currentOverIndex = index;

    const computeOverIndex = (dx: number) => {
      const draggedCenter = fromRect.center + dx;
      let bestIdx = index;
      let bestDist = Infinity;
      initialRects.forEach((r, idx) => {
        const dist = Math.abs(draggedCenter - r.center);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = idx;
        }
      });
      return bestIdx;
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
      try {
        if (buttonEl.hasPointerCapture?.(pointerId)) {
          buttonEl.releasePointerCapture(pointerId);
        }
      } catch {}
      tabDragCleanupRef.current = null;
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;

      if (!isDragging) {
        if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
          cleanup();
          return;
        }
        if (Math.abs(dx) < 8) return;
        isDragging = true;
        justDraggedTabRef.current = true;
        try {
          buttonEl.setPointerCapture?.(pointerId);
          window.getSelection()?.removeAllRanges?.();
        } catch {}
      }

      currentOverIndex = computeOverIndex(dx);
      setDragTabState({
        fromIndex: index,
        fromLetter: letter,
        overIndex: currentOverIndex,
        offsetX: dx,
        itemWidth,
      });
    };

    const onPointerEnd = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanup();
      if (isDragging) {
        const finalDx = ev.clientX - startX;
        const finalOverIndex = computeOverIndex(finalDx);
        setDragTabState(null);
        if (ev.type === 'pointerup' && finalOverIndex !== index) {
          handleReorderWorkoutTabRef.current(index, finalOverIndex);
        }
        window.setTimeout(() => {
          justDraggedTabRef.current = false;
        }, 80);
      } else {
        setDragTabState(null);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);
    tabDragCleanupRef.current = cleanup;
  };

  const swapExerciseUiRecordKeys = (
    prev: Record<number, boolean>,
    idxA: number,
    idxB: number
  ): Record<number, boolean> => {
    const hasA = Object.prototype.hasOwnProperty.call(prev, idxA);
    const hasB = Object.prototype.hasOwnProperty.call(prev, idxB);
    if (!hasA && !hasB) return prev;
    const next = { ...prev };
    if (hasB) next[idxA] = prev[idxB];
    else delete next[idxA];
    if (hasA) next[idxB] = prev[idxA];
    else delete next[idxB];
    return next;
  };

  const handleSwapOrMoveExercise = (
    fromJ: number,
    targetJ: number | null,
    targetTab: string | null
  ) => {
    if (readOnly || activeWeekIndex === null) return;
    const week = student.weeks[activeWeekIndex];
    if (!week || !Array.isArray(week.ex) || !week.ex[fromJ]) return;
    const draggedName = week.ex[fromJ].n;

    if (targetJ !== null && targetJ !== fromJ && week.ex[targetJ]) {
      const targetName = week.ex[targetJ].n;
      updateStudent((st) => {
        const exList = st.weeks[activeWeekIndex]?.ex;
        if (!exList || !exList[fromJ] || !exList[targetJ]) return;
        const temp = exList[fromJ];
        exList[fromJ] = exList[targetJ];
        exList[targetJ] = temp;
      });
      setCollapsedExercises((prev) => swapExerciseUiRecordKeys(prev, fromJ, targetJ));
      setOpenMethodPanels((prev) => swapExerciseUiRecordKeys(prev, fromJ, targetJ));
      setOpenAdvancedPanels((prev) => swapExerciseUiRecordKeys(prev, fromJ, targetJ));
      setOpenInlineVideoCards((prev) => swapExerciseUiRecordKeys(prev, fromJ, targetJ));
      setCardObsOverrides((prev) => swapExerciseUiRecordKeys(prev, fromJ, targetJ));
      setCardInfoOverrides((prev) => swapExerciseUiRecordKeys(prev, fromJ, targetJ));
      appToast(`Posição trocada: ${draggedName} ⇄ ${targetName}`, 'success');
      return;
    }

    if (targetTab && targetTab !== activeTab && week.tr.includes(targetTab)) {
      updateStudent((st) => {
        const exItem = st.weeks[activeWeekIndex]?.ex?.[fromJ];
        if (!exItem) return;
        exItem.d = targetTab;
      });
      appToast(`${draggedName} movido para o Treino ${targetTab}!`, 'success');
    }
  };

  handleSwapOrMoveExerciseRef.current = handleSwapOrMoveExercise;

  const handleExerciseDragPointerDown = (
    e: React.PointerEvent<HTMLElement>,
    fromJ: number,
    fromOrderIdx: number,
    exName: string
  ) => {
    if (readOnly || activeWeekIndex === null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const week = student.weeks[activeWeekIndex];
    if (!week) return;

    e.stopPropagation();
    exerciseDragCleanupRef.current?.();

    const handleEl = e.currentTarget;
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;
    const scrollContainer = sheetBodyRef.current;
    const initialScrollTop = scrollContainer ? scrollContainer.scrollTop : 0;
    let isDragging = false;
    let currentOverJ: number | null = null;
    let currentOverTab: string | null = null;

    const findDropTarget = (clientX: number, clientY: number) => {
      let matchedTab: string | null = null;
      week.tr.forEach((tabLetter, tabIdx) => {
        if (matchedTab || tabLetter === activeTab) return;
        const tabEl = tabItemRefs.current[tabIdx];
        if (!tabEl) return;
        const r = tabEl.getBoundingClientRect();
        if (
          clientX >= r.left - 4 &&
          clientX <= r.right + 4 &&
          clientY >= r.top - 4 &&
          clientY <= r.bottom + 4
        ) {
          matchedTab = tabLetter;
        }
      });
      if (matchedTab) {
        return { overJ: null as number | null, overTab: matchedTab as string | null };
      }

      let matchedJ: number | null = null;
      week.ex.forEach((exItem, candidateJ) => {
        if (matchedJ !== null || candidateJ === fromJ || exItem.d !== activeTab) return;
        const cardEl = exerciseCardRefs.current[candidateJ];
        if (!cardEl) return;
        const r = cardEl.getBoundingClientRect();
        if (
          clientX >= r.left - 6 &&
          clientX <= r.right + 6 &&
          clientY >= r.top - 6 &&
          clientY <= r.bottom + 6
        ) {
          matchedJ = candidateJ;
        }
      });

      return { overJ: matchedJ, overTab: null as string | null };
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
      try {
        if (handleEl.hasPointerCapture?.(pointerId)) {
          handleEl.releasePointerCapture(pointerId);
        }
      } catch {}
      exerciseDragCleanupRef.current = null;
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dx = ev.clientX - startX;
      const rawDy = ev.clientY - startY;

      if (!isDragging) {
        if (Math.hypot(dx, rawDy) < 5) return;
        isDragging = true;
        try {
          handleEl.setPointerCapture?.(pointerId);
          window.getSelection()?.removeAllRanges?.();
        } catch {}
      }

      if (scrollContainer) {
        const containerRect = scrollContainer.getBoundingClientRect();
        if (ev.clientY < containerRect.top + 56) {
          scrollContainer.scrollTop = Math.max(0, scrollContainer.scrollTop - 14);
        } else if (ev.clientY > containerRect.bottom - 56) {
          scrollContainer.scrollTop += 14;
        }
      }

      const scrollDeltaY = scrollContainer ? scrollContainer.scrollTop - initialScrollTop : 0;
      const hit = findDropTarget(ev.clientX, ev.clientY);
      currentOverJ = hit.overJ;
      currentOverTab = hit.overTab;

      setDragExerciseState({
        fromJ,
        fromOrderIdx,
        name: exName,
        offsetX: dx,
        offsetY: rawDy + scrollDeltaY,
        overJ: currentOverJ,
        overTab: currentOverTab,
      });
    };

    const onPointerEnd = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanup();
      if (isDragging) {
        const hit = findDropTarget(ev.clientX, ev.clientY);
        const finalOverJ = hit.overJ ?? currentOverJ;
        const finalOverTab = hit.overTab ?? currentOverTab;
        setDragExerciseState(null);
        if (ev.type === 'pointerup' && (finalOverJ !== null || finalOverTab !== null)) {
          handleSwapOrMoveExerciseRef.current(fromJ, finalOverJ, finalOverTab);
        }
      } else {
        setDragExerciseState(null);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);
    exerciseDragCleanupRef.current = cleanup;
  };

  // Exercise set interactions in bottom sheet (student execution only)
  const handleToggleSet = (weekIdx: number, exIdx: number, setKey: string, customRestSec?: number) => {
    if (!readOnly) return;

    const getEffectiveSets = (item: ExerciseSetItem) => {
      const base = getExerciseSetsCount(item, store.lib);
      const parsed = parseExercisePrescription(
        item.sr,
        isCardioExercise(item.n, store.lib),
        (item.mobilityMode || getLibItem(item.n)?.mobilityMode) === 'isometria'
      );
      return !parsed.isDuration && item.actualSets && item.actualSets > 0 ? item.actualSets : base;
    };

    const isSessionAllExercisesDone = (exercises: ExerciseSetItem[], tabLabel: string) => {
      const tabExs = exercises.filter((item) => item.d === tabLabel);
      if (tabExs.length === 0) return false;
      return tabExs.every((item) => {
        const total = getEffectiveSets(item);
        const dn = item.dn || {};
        const done = Object.keys(dn).filter((k) => k.startsWith('s') && dn[k]).length;
        return total > 0 && done >= total;
      });
    };

    let completedTabNow: string | null = null;

    updateStudent((st) => {
      const week = st.weeks[weekIdx];
      const x = week?.ex[exIdx];
      if (!week || !x) return;

      const tabLabel = x.d;
      const wasAllDoneBefore = isSessionAllExercisesDone(week.ex, tabLabel);

      x.dn = x.dn || {};
      x.dn[setKey] = !x.dn[setKey];
      if (x.dn[setKey]) {
        const now = new Date();
        const todayIso = iso(now);
        st.lastWorkoutDate = todayIso;
        st.lastWorkoutTime = now.toISOString();
        st.activityDates = st.activityDates || [];
        if (!st.activityDates.includes(todayIso)) {
          st.activityDates.push(todayIso);
        }
        x.ku = now.toISOString();
        const typeChar = (setKey[0] as 'w' | 'b' | 's') || 's';
        if (customRestSec !== 0) {
          const timerSeconds =
            customRestSec && customRestSec > 0
              ? customRestSec
              : getRecommendedRestSeconds(x, getLibItem(x.n), st.defaultRestSec, typeChar);
          onTriggerRestTimer(timerSeconds);
        }

        const isAllDoneAfter = isSessionAllExercisesDone(week.ex, tabLabel);
        if (!wasAllDoneBefore && isAllDoneAfter) {
          completedTabNow = tabLabel;
        }
      }
    });

    if (completedTabNow) {
      triggerWorkoutConfetti(`${student.id}:${weekIdx}:${completedTabNow}`, true);
      appToast(`Parabéns! Todos os exercícios do Treino ${completedTabNow} concluídos!`, 'success');
    }
  };

  const handleTogglePairSet = (weekIdx: number, exIdx: number, pairIndex: number, setKey: string, customRestSec?: number) => {
    if (!readOnly) return;

    const getEffectiveSets = (item: ExerciseSetItem) => {
      const base = getExerciseSetsCount(item, store.lib);
      const parsed = parseExercisePrescription(
        item.sr,
        isCardioExercise(item.n, store.lib),
        (item.mobilityMode || getLibItem(item.n)?.mobilityMode) === 'isometria'
      );
      return !parsed.isDuration && item.actualSets && item.actualSets > 0 ? item.actualSets : base;
    };

    const isSessionAllExercisesDone = (exercises: ExerciseSetItem[], tabLabel: string) => {
      const tabExs = exercises.filter((item) => item.d === tabLabel);
      if (tabExs.length === 0) return false;
      return tabExs.every((item) => {
        const total = getEffectiveSets(item);
        const dn = item.dn || {};
        const done = Object.keys(dn).filter((k) => k.startsWith('s') && dn[k]).length;
        const dnPairs = item.dnPairs || {};
        const pairsCount = item.methodPairs?.length || 0;
        const totalPairSets = (pairsCount + 1) * total;
        const donePairSets = Object.keys(dnPairs).filter((k) => dnPairs[k]).length;
        return total > 0 && (done >= total || donePairSets >= totalPairSets);
      });
    };

    let completedTabNow: string | null = null;

    updateStudent((st) => {
      const week = st.weeks[weekIdx];
      const x = week?.ex[exIdx];
      if (!week || !x) return;

      const tabLabel = x.d;
      const wasAllDoneBefore = isSessionAllExercisesDone(week.ex, tabLabel);

      x.dnPairs = x.dnPairs || {};
      const compoundKey = `p${pairIndex}_${setKey}`;
      const wasDone = Boolean(x.dnPairs[compoundKey]);
      x.dnPairs[compoundKey] = !wasDone;

      if (!wasDone) {
        const nowTime = Date.now();
        x.actualRestSec = x.actualRestSec || {};
        const lastTs = x.lastSetTimestamp || (x.ku ? new Date(x.ku).getTime() : 0);
        if (lastTs > 0) {
          const elapsed = Math.round((nowTime - lastTs) / 1000);
          if (elapsed > 0 && elapsed < 3600) {
            x.actualRestSec[compoundKey] = elapsed;
          }
        }
        x.lastSetTimestamp = nowTime;

        const now = new Date();
        const todayIso = iso(now);
        st.lastWorkoutDate = todayIso;
        st.lastWorkoutTime = now.toISOString();
        st.activityDates = st.activityDates || [];
        if (!st.activityDates.includes(todayIso)) {
          st.activityDates.push(todayIso);
        }
        x.ku = now.toISOString();
        const timerSeconds = customRestSec || getRecommendedRestSeconds(x, getLibItem(x.n), st.defaultRestSec, 's');
        onTriggerRestTimer(timerSeconds);

        const isAllDoneAfter = isSessionAllExercisesDone(week.ex, tabLabel);
        if (!wasAllDoneBefore && isAllDoneAfter) {
          completedTabNow = tabLabel;
        }
      }
    });

    if (completedTabNow) {
      triggerWorkoutConfetti(`${student.id}:${weekIdx}:${completedTabNow}`, true);
      appToast(`Parabéns! Todos os exercícios do Treino ${completedTabNow} concluídos!`, 'success');
    }
  };

  const handleAdjustExerciseRest = (weekIdx: number, exIdx: number, nextSeconds: number) => {
    const clamped = Math.min(600, Math.max(15, Math.round(nextSeconds)));
    updateStudent((st) => {
      const x = st.weeks[weekIdx].ex[exIdx];
      x.restSec = clamped;
    });
  };

  const handleSetRPE = (weekIdx: number, exIdx: number, setKey: string, val: number) => {
    if (!readOnly) return;
    updateStudent((st) => {
      const x = st.weeks[weekIdx].ex[exIdx];
      x.rpe = x.rpe || {};
      if (isNaN(val) || val <= 0) {
        delete x.rpe[setKey];
      } else {
        x.rpe[setKey] = Math.min(10, Math.max(1, val));
      }
    });
  };

  const handleSetFailureReps = (weekIdx: number, exIdx: number, setIndex: number, repsDone: number) => {
    if (!readOnly) return;
    updateStudent((st) => {
      const x = st.weeks[weekIdx].ex[exIdx];
      const targetLoad = getExerciseLoad(st, x);
      const targetReps = parseExercisePrescription(
        x.sr,
        isCardioExercise(x.n, store.lib)
      ).repsOrMinutes || 5;
      const estimated1RM = targetLoad > 0 ? Math.round(e1(targetLoad, repsDone)) : 0;

      x.fl = {
        n: repsDone,
        k: targetLoad,
        e: estimated1RM,
        t: targetReps,
        setIndex,
        date: iso(new Date()),
      };
      x.rpe = x.rpe || {};
      if (!x.rpe[`s${setIndex}`]) {
        x.rpe[`s${setIndex}`] = 10;
      }
      x.fp = null;
    });
  };

  const handleClearFailure = (weekIdx: number, exIdx: number) => {
    updateStudent((st) => {
      const x = st.weeks[weekIdx].ex[exIdx];
      x.fl = null;
      x.fp = null;
    });
  };

  const handleAddBackOff = (weekIdx: number, exIdx: number, customKg?: number) => {
    updateStudent((st) => {
      const x = st.weeks[weekIdx].ex[exIdx];
      const step = getStudentLoadRoundingStep(st);
      if (x.fl) {
        const dropKg =
          customKg && customKg > 0 ? customKg : Math.max(step, roundToStep(x.fl.k * 0.9, step));
        x.bo = {
          k: dropKg,
          n: x.fl.t,
          sets: 2,
          dropPct:
            x.fl.k > 0 ? Math.max(1, Math.round((1 - dropKg / x.fl.k) * 100)) : 10,
        };
      }
    });
  };

  const syncExBackOffIfAuto = (st: Student, ex: ExerciseSetItem) => {
    if (ex.method !== 'Top Set + Back-off' && !ex.bo) return;
    const cfg = resolveTopSetBackOffConfig(st, ex);
    if (!cfg.enabled) return;
    if (ex.method === 'Top Set + Back-off' || (ex.bo && !ex.bo.manualKg)) {
      ex.bo = {
        k: cfg.kg,
        n: cfg.reps,
        sets: cfg.sets,
        dropPct: cfg.dropPct,
        ...(cfg.isManualKg ? { manualKg: true } : {}),
      };
    }
  };

  const handleAdjustAccessoryLoad = (weekIdx: number, exIdx: number, newKg: number) => {
    const nowIso = new Date().toISOString();
    updateStudent((st) => {
      const x = st.weeks[weekIdx].ex[exIdx];
      const step = getStudentLoadRoundingStep(st);
      const cleanKg = Math.max(0, Math.round(newKg * 10) / 10);
      const prevKg = x.k || 0;
      if (readOnly && x.prescribedLoadSnapshot === undefined && prevKg > 0) {
        x.prescribedLoadSnapshot = prevKg;
      }
      x.k = cleanKg;
      x.ku = nowIso;
      if (readOnly) {
        x.studentLoadUpdatedAt = nowIso;
      }
      const parsed = parseExercisePrescription(x.sr, false);
      const effectiveSets = Math.max(1, x.actualSets || parsed.setsCount || 1);
      const effectiveReps = Math.max(1, x.actualReps || parsed.repsOrMinutes || 1);
      const rpeStats = getExerciseRecordedRpeStats(x);
      upsertAccessorySessionLog(st, {
        exerciseName: x.n,
        loadKg: cleanKg,
        reps: effectiveReps,
        sets: effectiveSets,
        notes: x.studentNotes,
        weekIndex: weekIdx,
        tab: x.d,
        source: 'accessory',
      });
      if (readOnly && cleanKg > 0) {
        recordStudentLoadChange(st, {
          exerciseName: x.n,
          weekIndex: weekIdx,
          tab: x.d,
          previousLoadKg: prevKg,
          newLoadKg: cleanKg,
          prescribedLoadKg: x.prescribedLoadSnapshot ?? prevKg,
          reps: effectiveReps,
          sets: effectiveSets,
          avgRpe: rpeStats.avgRpe,
          notes: x.studentNotes,
          updatedAt: nowIso,
        });
      }
      if (x.wu && !isCardioExercise(x.n, store.lib) && !isMobilityExercise(x.n, store.lib)) {
        if (!x.wlCustom) {
          const load = getExerciseLoad(st, x);
          x.wl = generateWarmupRoutine(load, x.n, effectiveReps, step).sets.map((s) => [s.kg, s.reps]);
        }
      } else {
        delete x.wl;
        delete x.wlCustom;
      }
    }, { immediate: readOnly });
  };

  const handleAdjustStudentPercentLiftLoad = (
    weekIdx: number,
    exIdx: number,
    newKg: number | undefined
  ) => {
    const nowIso = new Date().toISOString();
    updateStudent((st) => {
      const x = st.weeks[weekIdx]?.ex[exIdx];
      if (!x) return;
      const prescribedKg = getExerciseLoad(st, x);
      const prevKg =
        typeof x.actualLoadKg === 'number' && x.actualLoadKg > 0 ? x.actualLoadKg : prescribedKg;
      if (newKg === undefined || !Number.isFinite(newKg) || newKg <= 0) {
        delete x.actualLoadKg;
        x.ku = nowIso;
        x.studentLoadUpdatedAt = nowIso;
        return;
      }
      const cleanKg = Math.max(0, Math.round(newKg * 10) / 10);
      if (x.prescribedLoadSnapshot === undefined && prescribedKg > 0) {
        x.prescribedLoadSnapshot = prescribedKg;
      }
      x.actualLoadKg = cleanKg;
      x.ku = nowIso;
      x.studentLoadUpdatedAt = nowIso;
      const parsed = parseExercisePrescription(x.sr, false);
      const effectiveSets = Math.max(1, x.actualSets || parsed.setsCount || 1);
      const effectiveReps = Math.max(1, x.actualReps || parsed.repsOrMinutes || 1);
      const rpeStats = getExerciseRecordedRpeStats(x);
      upsertAccessorySessionLog(st, {
        exerciseName: x.n,
        loadKg: cleanKg,
        reps: effectiveReps,
        sets: effectiveSets,
        notes: x.studentNotes,
        weekIndex: weekIdx,
        tab: x.d,
        source: 'workout',
      });
      recordStudentLoadChange(st, {
        exerciseName: x.n,
        weekIndex: weekIdx,
        tab: x.d,
        previousLoadKg: prevKg,
        newLoadKg: cleanKg,
        prescribedLoadKg: prescribedKg,
        reps: effectiveReps,
        sets: effectiveSets,
        avgRpe: rpeStats.avgRpe,
        notes: x.studentNotes,
        updatedAt: nowIso,
      });
    }, { immediate: true });
  };

  const handleApplyProgressionSuggestion = async (
    weekIdx: number,
    exIdx: number,
    isPercentLift: boolean
  ) => {
    const nowIso = new Date().toISOString();
    updateStudent((st) => {
      const x = st.weeks[weekIdx]?.ex[exIdx];
      if (!x || !x.progressionSuggestion) return;
      const sug = x.progressionSuggestion;
      const prescribedKg = getExerciseLoad(st, x);
      const prevKg = getEffectiveExecutedLoadKg(st, x);
      let appliedLoadKg = prevKg;

      if (sug.suggestedLoadKg && sug.suggestedLoadKg > 0) {
        const cleanKg = Math.round(sug.suggestedLoadKg * 10) / 10;
        if (isPercentLift) {
          if (x.prescribedLoadSnapshot === undefined && prescribedKg > 0) {
            x.prescribedLoadSnapshot = prescribedKg;
          }
          x.actualLoadKg = cleanKg;
        } else {
          if (x.prescribedLoadSnapshot === undefined && (x.k || 0) > 0) {
            x.prescribedLoadSnapshot = x.k;
          }
          x.k = cleanKg;
        }
        appliedLoadKg = cleanKg;
      }

      if (sug.suggestedSets && sug.suggestedSets > 0) {
        x.actualSets = Math.max(1, Math.round(sug.suggestedSets));
      }

      if (sug.suggestedReps) {
        const repNum = parseInt(
          sug.suggestedReps.split(/[-–]/).pop()?.replace(/[^0-9]/g, '') || '',
          10
        );
        if (Number.isFinite(repNum) && repNum > 0) {
          x.actualReps = repNum;
        }
      }

      x.ku = nowIso;
      x.studentLoadUpdatedAt = nowIso;
      x.progressionSuggestion = {
        ...sug,
        seenByStudent: true,
        appliedAt: nowIso,
        ...(appliedLoadKg > 0 ? { appliedLoadKg } : {}),
        ...(x.actualReps ? { appliedReps: x.actualReps } : {}),
        ...(x.actualSets ? { appliedSets: x.actualSets } : {}),
      };

      const parsed = parseExercisePrescription(x.sr, false);
      const effectiveSets = Math.max(1, x.actualSets || parsed.setsCount || 1);
      const effectiveReps = Math.max(1, x.actualReps || parsed.repsOrMinutes || 1);
      if (appliedLoadKg > 0) {
        upsertAccessorySessionLog(st, {
          exerciseName: x.n,
          loadKg: appliedLoadKg,
          reps: effectiveReps,
          sets: effectiveSets,
          notes: x.studentNotes,
          weekIndex: weekIdx,
          tab: x.d,
          source: isPercentLift ? 'workout' : 'accessory',
        });
        recordStudentLoadChange(st, {
          exerciseName: x.n,
          weekIndex: weekIdx,
          tab: x.d,
          previousLoadKg: prevKg,
          newLoadKg: appliedLoadKg,
          prescribedLoadKg: prescribedKg,
          reps: effectiveReps,
          sets: effectiveSets,
          avgRpe: getExerciseRecordedRpeStats(x).avgRpe,
          notes: 'Aplicou sugestão de progressão do treinador',
          updatedAt: nowIso,
        });
      }
    }, { immediate: true });

    await handleSaveStudentLoadsToCloud();
  };

  const handleUpdateAccessoryDetails = (
    weekIdx: number,
    exIdx: number,
    patch: { actualSets?: number; actualReps?: number; studentNotes?: string }
  ) => {
    const nowIso = new Date().toISOString();
    updateStudent((st) => {
      const x = st.weeks[weekIdx].ex[exIdx];
      if (patch.actualSets !== undefined) {
        x.actualSets = Math.max(1, Math.round(patch.actualSets));
      }
      if (patch.actualReps !== undefined) {
        x.actualReps = Math.max(1, Math.round(patch.actualReps));
      }
      if (patch.studentNotes !== undefined) {
        x.studentNotes = patch.studentNotes;
      }
      x.ku = nowIso;
      if (readOnly) {
        x.studentLoadUpdatedAt = nowIso;
      }
      const parsed = parseExercisePrescription(x.sr, false);
      const effectiveSets = Math.max(1, x.actualSets || parsed.setsCount || 1);
      const effectiveReps = Math.max(1, x.actualReps || parsed.repsOrMinutes || 1);
      const effectiveLoad = getEffectiveExecutedLoadKg(st, x);
      upsertAccessorySessionLog(st, {
        exerciseName: x.n,
        loadKg: effectiveLoad,
        reps: effectiveReps,
        sets: effectiveSets,
        notes: x.studentNotes,
        weekIndex: weekIdx,
        tab: x.d,
      });
      if (readOnly && effectiveLoad > 0 && (patch.actualSets !== undefined || patch.actualReps !== undefined)) {
        recordStudentLoadChange(st, {
          exerciseName: x.n,
          weekIndex: weekIdx,
          tab: x.d,
          previousLoadKg: effectiveLoad,
          newLoadKg: effectiveLoad,
          prescribedLoadKg: x.prescribedLoadSnapshot ?? getExerciseLoad(st, x),
          reps: effectiveReps,
          sets: effectiveSets,
          avgRpe: getExerciseRecordedRpeStats(x).avgRpe,
          notes: x.studentNotes,
          updatedAt: nowIso,
        });
      }
    }, { immediate: readOnly });
  };

  const handleUpdateTargetLoadGoal = (
    weekIdx: number,
    exIdx: number,
    goalKg: number | undefined
  ) => {
    updateStudent((st) => {
      const x = st.weeks[weekIdx]?.ex[exIdx];
      if (!x) return;
      if (goalKg !== undefined && Number.isFinite(goalKg) && goalKg > 0) {
        x.targetLoadGoal = Math.round(goalKg * 10) / 10;
      } else {
        delete x.targetLoadGoal;
      }
      x.ku = new Date().toISOString();
    }, { immediate: readOnly });
  };

  const handleUpdateExerciseTrainingNotes = (
    weekIdx: number,
    exIdx: number,
    notes: string
  ) => {
    updateStudent((st) => {
      const x = st.weeks[weekIdx].ex[exIdx];
      x.studentNotes = notes;
      x.ku = new Date().toISOString();
      const isPwr = isPowerliftingExercise(x.n) && x.p > 0;
      if (!isPwr && !isMobilityExercise(x.n, store.lib)) {
        const parsed = parseExercisePrescription(x.sr, isCardioExercise(x.n, store.lib));
        const effectiveSets = Math.max(1, x.actualSets || parsed.setsCount || 1);
        const effectiveReps = Math.max(1, x.actualReps || parsed.repsOrMinutes || 1);
        const effectiveLoad = getExerciseLoad(st, x);
        upsertAccessorySessionLog(st, {
          exerciseName: x.n,
          loadKg: effectiveLoad,
          reps: effectiveReps,
          sets: effectiveSets,
          notes,
          weekIndex: weekIdx,
          tab: x.d,
        });
      }
    });
  };

  const handleSetStudentRoundingStep = (step: LoadRoundingStep) => {
    if (readOnly) return;
    updateStudent((st) => {
      st.loadRoundingStep = step;
      (st.weeks || []).forEach((wk) => {
        (wk.ex || []).forEach((ex) => {
          if (
            ex.wu &&
            !ex.wlCustom &&
            !isCardioExercise(ex.n, store.lib) &&
            !isMobilityExercise(ex.n, store.lib)
          ) {
            const load = getExerciseLoad(st, ex);
            const reps = parseExercisePrescription(ex.sr, false).repsOrMinutes || 5;
            ex.wl = generateWarmupRoutine(load, ex.n, reps, step).sets.map((s) => [s.kg, s.reps]);
          }
        });
      });
    });
    const meta = LOAD_ROUNDING_OPTIONS.find((o) => o.step === step);
    appToast(`Arredondamento ajustado para ${meta?.label || `${step} kg`}.`, 'success');
  };

  const handleGenerateExerciseWarmup = (weekIdx: number, exIdx: number, enable: boolean = true) => {
    updateStudent((st) => {
      const x = st.weeks[weekIdx]?.ex?.[exIdx];
      if (!x) return;
      const step = getStudentLoadRoundingStep(st);
      if (isCardioExercise(x.n, store.lib) || isMobilityExercise(x.n, store.lib)) {
        x.wu = 0;
        delete x.wl;
        delete x.wlCustom;
        return;
      }
      x.wu = enable ? 1 : 0;
      delete x.wlCustom;
      if (enable) {
        const load = getExerciseLoad(st, x);
        const reps = parseExercisePrescription(x.sr, false).repsOrMinutes || 5;
        x.wl = generateWarmupRoutine(load, x.n, reps, step).sets.map((s) => [s.kg, s.reps]);
      } else {
        delete x.wl;
      }
    });
  };

  const ensureMaterializedWarmup = (st: Student, x: ExerciseSetItem): [number, number][] => {
    if (x.wl && x.wl.length > 0) {
      return x.wl.map(([k, r]) => [Number(k) || 0, Math.max(1, Number(r) || 1)]);
    }
    const step = getStudentLoadRoundingStep(st);
    const load = getExerciseLoad(st, x);
    const reps = parseExercisePrescription(x.sr, false).repsOrMinutes || 5;
    return generateWarmupRoutine(load, x.n, reps, step).sets.map((s) => [s.kg, s.reps]);
  };

  const handleUpdateWarmupSet = (
    weekIdx: number,
    exIdx: number,
    wIdx: number,
    nextKg: number,
    nextReps: number
  ) => {
    updateStudent((st) => {
      const x = st.weeks[weekIdx].ex[exIdx];
      const list = ensureMaterializedWarmup(st, x);
      if (wIdx < 0 || wIdx >= list.length) return;
      const cleanKg = Math.max(0, Math.round((Number.isFinite(nextKg) ? nextKg : 0) * 100) / 100);
      const cleanReps = Math.max(1, Math.min(99, Math.round(Number.isFinite(nextReps) ? nextReps : 1)));
      list[wIdx] = [cleanKg, cleanReps];
      x.wu = 1;
      x.wl = list;
      x.wlCustom = true;
    });
  };

  const handleAddWarmupSet = (weekIdx: number, exIdx: number) => {
    updateStudent((st) => {
      const x = st.weeks[weekIdx].ex[exIdx];
      const step = getStudentLoadRoundingStep(st);
      const load = getExerciseLoad(st, x);
      const list = x.wu ? ensureMaterializedWarmup(st, x) : [];
      const last = list[list.length - 1];
      let suggestedKg = 20;
      let suggestedReps = 5;
      if (last) {
        const candidate = roundToStep(last[0] + step, step);
        suggestedKg = load > 0 ? Math.min(load, candidate) : Math.max(0, candidate);
        suggestedReps = Math.max(1, Math.min(last[1], 5));
      } else if (load > 0) {
        suggestedKg = Math.max(step, roundToStep(load * 0.5, step));
        suggestedReps = 5;
      }
      list.push([suggestedKg, suggestedReps]);
      x.wu = 1;
      x.wl = list;
      x.wlCustom = true;
    });
  };

  const handleRemoveWarmupSet = (weekIdx: number, exIdx: number, wIdx: number) => {
    updateStudent((st) => {
      const x = st.weeks[weekIdx].ex[exIdx];
      const list = ensureMaterializedWarmup(st, x);
      const filtered = list.filter((_, idx) => idx !== wIdx);
      if (filtered.length === 0) {
        x.wu = 0;
        delete x.wl;
        delete x.wlCustom;
      } else {
        x.wl = filtered;
        x.wlCustom = true;
      }
    });
  };

  const handleGenerateDayWarmups = (weekIdx: number, tab: string) => {
    updateStudent((st) => {
      const w = st.weeks[weekIdx];
      const step = getStudentLoadRoundingStep(st);
      w.ex.forEach((x) => {
        if (x.d === tab && !isCardioExercise(x.n, store.lib) && !isMobilityExercise(x.n, store.lib)) {
          const load = getExerciseLoad(st, x);
          const reps = parseExercisePrescription(x.sr, false).repsOrMinutes || 5;
          x.wu = 1;
          delete x.wlCustom;
          x.wl = generateWarmupRoutine(load, x.n, reps, step).sets.map((s) => [s.kg, s.reps]);
        }
      });
    });
  };

  const handleApplySmartAdjustments = (
    adjustments: { exerciseIndex: number; newLoadKg: number; newPct?: number }[]
  ) => {
    if (activeWeekIndex === null) return;
    updateStudent((st) => {
      const w = st.weeks[activeWeekIndex];
      if (!w || !w.ex) return;
      adjustments.forEach((adj) => {
        const exItem = w.ex[adj.exerciseIndex];
        if (exItem) {
          exItem.k = adj.newLoadKg;
          if (adj.newPct !== undefined && adj.newPct > 0) {
            exItem.p = adj.newPct;
          }
          exItem.ku = iso(new Date());
        }
      });
    });
  };

  const handleApplyRecalculated1RM = (weekIdx: number, exIdx: number, targetLiftKey?: string | null) => {
    updateStudent((st) => {
      const x = st.weeks[weekIdx].ex[exIdx];
      if (x.fl && x.fl.e > 0) {
        const key = targetLiftKey || x.n;
        st.rm[key] = x.fl.e;
        st.logs.push({
          d: iso(new Date()),
          l: key,
          k: x.fl.k,
          r: x.fl.n,
        });
        x.fl.ap = 1;
      }
    });
  };

  const handleAddExerciseToWorkout = (
    exerciseName: string,
    customConfig?: {
      sr: string;
      p: number;
      k: number;
      r: number;
      wu: number;
      usePercent?: boolean;
      rmRef?: string;
      rmFactor?: number;
      equip?: ExerciseEquipmentTag;
      method: TrainingMethodology;
      methodDetail: string;
      methodPair: string;
      methodPairs?: PairedMethodExercise[];
      techniqueNote?: string;
      mobilityMode?: MobilityPrescriptionMode;
      stretchType?: StretchType;
      restSec?: number;
    }
  ) => {
    if (activeWeekIndex === null) return;
    const isPwr = isPowerliftingExercise(exerciseName);
    const isOhp = isOhpExercise(exerciseName);
    const isPctCapable = isPwr || isOhp;
    const isCardio = isCardioExercise(exerciseName, store.lib);
    const libItem = getLibItem(exerciseName);
    const isMob = libItem?.g === 'Mobilidade' || isMobilityExercise(exerciseName, store.lib);
    const mobMode = customConfig?.mobilityMode || libItem?.mobilityMode || 'reps';
    const mobStretch = customConfig?.stretchType || libItem?.stretchType || 'dinamico';
    const libDefaultMethod = libItem?.defaultMethod || 'Tradicional';
    const libDefaultMeta = METHODOLOGIES.find((m) => m.id === libDefaultMethod);
    const libDefaultDetail =
      libItem?.defaultMethodDetail || libDefaultMeta?.defaultDetail || '';
    const activeWk = student.weeks[activeWeekIndex];
    const nextTabExCount = activeWk
      ? activeWk.ex.filter((item) => item.d === activeTab).length
      : 0;

    const chosenMethod = customConfig?.method ?? libDefaultMethod;
    const chosenDetail =
      customConfig !== undefined ? customConfig.methodDetail : libDefaultDetail;
    const chosenEquip =
      customConfig?.equip ??
      getDefaultEquipForExercise(exerciseName, activeWk?.division || student.division);
    const chosenRestSec =
      customConfig?.restSec && customConfig.restSec > 0
        ? customConfig.restSec
        : libItem?.defaultRestSec;
    const usesPercent = customConfig
      ? Boolean(customConfig.usePercent ?? customConfig.p > 0)
      : isPctCapable;

    let insertedGlobalIdx = -1;
    updateStudent(
      (st) => {
        const w = st.weeks[activeWeekIndex];
        if (!w.pub) {
          const pubIso = new Date().toISOString();
          w.pub = pubIso;
          recordWeekActivity(w, 'published', 'Publicado pela primeira vez', 'c', pubIso);
        }
        insertedGlobalIdx = w.ex.length;
        const cleanPairs = (customConfig?.methodPairs || [])
          .filter((p) => p.n.trim().length > 0)
          .map((p) => ({
            n: p.n.trim(),
            sr: (p.sr || customConfig?.sr || '3x12').trim(),
            k: Number.isFinite(Number(p.k)) ? Math.max(0, Number(p.k)) : 0,
            ...(p.videoUrl?.trim() ? { videoUrl: p.videoUrl.trim() } : {}),
          }));
        const pairSummary =
          cleanPairs.length > 0
            ? cleanPairs.map((p) => p.n).join(' + ')
            : customConfig?.methodPair || '';
        w.ex.push({
          d: activeTab,
          n: exerciseName,
          sr:
            customConfig?.sr ??
            (isPwr
              ? '4x5'
              : isOhp
              ? '4x6'
              : isCardio
              ? '20min'
              : isMob
              ? mobMode === 'isometria'
                ? '3x30s'
                : '3x10'
              : '3x12'),
          p: customConfig ? (usesPercent ? customConfig.p || w.p : 0) : isPctCapable ? w.p : 0,
          k: customConfig
            ? usesPercent
              ? 0
              : customConfig.k
            : isPctCapable || isCardio || isMob
            ? 0
            : 20,
          r: customConfig?.r ?? (isCardio || isMob ? Math.min(8, w.r || 7) : w.r || 8.5),
          wu: customConfig ? customConfig.wu : isPctCapable ? 1 : 0,
          ...(isMob ? { mobilityMode: mobMode, stretchType: mobStretch } : {}),
          ...(chosenRestSec && chosenRestSec > 0 ? { restSec: chosenRestSec } : {}),
          ...(chosenEquip ? { equip: chosenEquip } : {}),
          method: chosenMethod,
          ...(chosenDetail ? { methodDetail: chosenDetail } : {}),
          ...(pairSummary ? { methodPair: pairSummary } : {}),
          ...(cleanPairs.length > 0 ? { methodPairs: cleanPairs } : {}),
          ...(customConfig?.rmRef ? { rmRef: customConfig.rmRef } : {}),
          ...(customConfig?.rmFactor !== undefined ? { rmFactor: customConfig.rmFactor } : {}),
        });
        if (customConfig && customConfig.techniqueNote !== undefined) {
          st.techniqueNotes = st.techniqueNotes || {};
          const trimmed = customConfig.techniqueNote.trim();
          if (trimmed) {
            st.techniqueNotes[exerciseName] = trimmed;
          } else {
            delete st.techniqueNotes[exerciseName];
          }
        }
      }
    );
    if (insertedGlobalIdx >= 0) {
      setCollapsedExercises((prev) => {
        const next = { ...prev };
        delete next[insertedGlobalIdx];
        return next;
      });
    }
    setCurrentExIndex(nextTabExCount);
    setReplacingExIndex(null);
    setPendingPickerEx(null);
    setShowPicker(false);
    appToast(`${exerciseName} entregue no Treino ${activeTab}!`, 'success');
  };

  const handleReplaceExerciseInWorkout = (
    exerciseName: string,
    customConfig?: {
      sr: string;
      p: number;
      k: number;
      r: number;
      wu: number;
      usePercent?: boolean;
      rmRef?: string;
      rmFactor?: number;
      equip?: ExerciseEquipmentTag;
      method: TrainingMethodology;
      methodDetail: string;
      methodPair: string;
      methodPairs?: PairedMethodExercise[];
      techniqueNote?: string;
      mobilityMode?: MobilityPrescriptionMode;
      stretchType?: StretchType;
      restSec?: number;
    }
  ) => {
    if (activeWeekIndex === null || replacingExIndex === null) return;
    const activeWk = student.weeks[activeWeekIndex];
    const currentEx = activeWk?.ex?.[replacingExIndex];
    if (!activeWk || !currentEx) {
      setReplacingExIndex(null);
      setPendingPickerEx(null);
      setShowPicker(false);
      return;
    }

    const oldName = currentEx.n;
    const isPwr = isPowerliftingExercise(exerciseName);
    const isOhp = isOhpExercise(exerciseName);
    const isPctCapable = isPwr || isOhp;
    const isCardio = isCardioExercise(exerciseName, store.lib);
    const libItem = getLibItem(exerciseName);
    const isMob = libItem?.g === 'Mobilidade' || isMobilityExercise(exerciseName, store.lib);
    const mobMode = customConfig?.mobilityMode || libItem?.mobilityMode || 'reps';
    const mobStretch = customConfig?.stretchType || libItem?.stretchType || 'dinamico';

    const wasCardio = isCardioExercise(oldName, store.lib);
    const wasMob = Boolean(currentEx.mobilityMode) || isMobilityExercise(oldName, store.lib);
    const wasPctCapable = isPercentCapableExercise(oldName);

    const compatibleSr =
      customConfig?.sr ??
      ((!wasCardio && !wasMob && !isCardio && !isMob) ||
      (wasCardio && isCardio) ||
      (wasMob && isMob)
        ? currentEx.sr
        : isPwr
        ? '4x5'
        : isOhp
        ? '4x6'
        : isCardio
        ? '20min'
        : isMob
        ? mobMode === 'isometria'
          ? '3x30s'
          : '3x10'
        : '3x12');

    const chosenMethod: TrainingMethodology =
      customConfig?.method ??
      (currentEx.method as TrainingMethodology | undefined) ??
      libItem?.defaultMethod ??
      'Tradicional';
    const chosenMeta = METHODOLOGIES.find((m) => m.id === chosenMethod);
    const chosenDetail =
      customConfig !== undefined
        ? customConfig.methodDetail
        : currentEx.method
        ? currentEx.methodDetail || ''
        : libItem?.defaultMethodDetail || chosenMeta?.defaultDetail || '';
    const chosenPair =
      customConfig !== undefined ? customConfig.methodPair : currentEx.methodPair || '';
    const chosenRestSec =
      customConfig?.restSec && customConfig.restSec > 0
        ? customConfig.restSec
        : currentEx.restSec && currentEx.restSec > 0
        ? currentEx.restSec
        : libItem?.defaultRestSec;
    const chosenEquip =
      customConfig?.equip ??
      (isPctCapable
        ? currentEx.equip || getDefaultEquipForExercise(exerciseName, activeWk.division || student.division)
        : undefined);

    const usesPercent = customConfig
      ? Boolean(customConfig.usePercent ?? customConfig.p > 0)
      : isPctCapable && (currentEx.rmRef !== 'manual' || currentEx.p > 0);

    const targetIdx = replacingExIndex;
    updateStudent(
      (st) => {
        const w = st.weeks[activeWeekIndex];
        const target = w?.ex?.[targetIdx];
        if (!w || !target) return;

        const nextP =
          isCardio || isMob
            ? 0
            : customConfig
            ? usesPercent
              ? customConfig.p || w.p || 75
              : 0
            : isPctCapable
            ? target.p > 0
              ? target.p
              : w.p || 75
            : 0;

        const nextK =
          isCardio || isMob || usesPercent
            ? 0
            : customConfig
            ? customConfig.k
            : !wasPctCapable && target.k > 0
            ? target.k
            : 20;

        const nextWu =
          isCardio || isMob
            ? 0
            : customConfig
            ? customConfig.wu
            : isPctCapable
            ? target.wu || 1
            : target.wu || 0;

        const nextR =
          customConfig?.r ??
          target.r ??
          (isCardio || isMob ? Math.min(8, w.r || 7) : w.r || 8.5);

        const cleanPairs =
          customConfig?.methodPairs !== undefined
            ? customConfig.methodPairs
                .filter((p) => p.n.trim().length > 0)
                .map((p) => ({
                  n: p.n.trim(),
                  sr: (p.sr || compatibleSr || '3x12').trim(),
                  k: Number.isFinite(Number(p.k)) ? Math.max(0, Number(p.k)) : 0,
                  ...(p.videoUrl?.trim() ? { videoUrl: p.videoUrl.trim() } : {}),
                }))
            : target.methodPairs;
        const resolvedSummaryPair =
          cleanPairs && cleanPairs.length > 0
            ? cleanPairs.map((p) => p.n).join(' + ')
            : chosenPair;

        const nextEx: ExerciseSetItem = {
          d: target.d,
          n: exerciseName,
          sr: compatibleSr,
          p: nextP,
          k: nextK,
          r: nextR,
          wu: nextWu,
          ...(target.progression ? { progression: target.progression } : {}),
          ...(isMob ? { mobilityMode: mobMode, stretchType: mobStretch } : {}),
          ...(chosenRestSec && chosenRestSec > 0 ? { restSec: chosenRestSec } : {}),
          ...(chosenEquip ? { equip: chosenEquip } : {}),
          method: chosenMethod,
          ...(chosenDetail ? { methodDetail: chosenDetail } : {}),
          ...(resolvedSummaryPair ? { methodPair: resolvedSummaryPair } : {}),
          ...(cleanPairs && cleanPairs.length > 0 ? { methodPairs: cleanPairs } : {}),
          ...(customConfig?.rmRef
            ? { rmRef: customConfig.rmRef }
            : !isPctCapable && target.rmRef === 'manual'
            ? { rmRef: 'manual' }
            : {}),
          ...(customConfig?.rmFactor !== undefined ? { rmFactor: customConfig.rmFactor } : {}),
        };

        if (nextWu && !isCardio && !isMob) {
          const step = getStudentLoadRoundingStep(st);
          const load = getExerciseLoad(st, nextEx);
          const reps = parseExercisePrescription(nextEx.sr, false).repsOrMinutes || 5;
          nextEx.wl = generateWarmupRoutine(load, exerciseName, reps, step).sets.map((s) => [
            s.kg,
            s.reps,
          ]);
        }

        w.ex[targetIdx] = nextEx;

        if (customConfig && customConfig.techniqueNote !== undefined) {
          st.techniqueNotes = st.techniqueNotes || {};
          const trimmed = customConfig.techniqueNote.trim();
          if (trimmed) {
            st.techniqueNotes[exerciseName] = trimmed;
          } else {
            delete st.techniqueNotes[exerciseName];
          }
        }
      },
      { immediate: true }
    );

    setCollapsedExercises((prev) => {
      const next = { ...prev };
      delete next[targetIdx];
      return next;
    });
    setReplacingExIndex(null);
    setPendingPickerEx(null);
    setShowPicker(false);
    appToast(`${oldName} substituído por ${exerciseName} no Treino ${currentEx.d}!`, 'success');
  };

  const handleAddBatchExercisesToWorkout = (names: string[]) => {
    if (activeWeekIndex === null || names.length === 0) return;
    const activeWk = student.weeks[activeWeekIndex];
    const firstNewTabIdx = activeWk
      ? activeWk.ex.filter((item) => item.d === activeTab).length
      : 0;
    const newGlobalIndices: number[] = [];

    updateStudent(
      (st) => {
        const w = st.weeks[activeWeekIndex];
        if (!w.pub) {
          const pubIso = new Date().toISOString();
          w.pub = pubIso;
          recordWeekActivity(w, 'published', 'Publicado pela primeira vez', 'c', pubIso);
        }
        names.forEach((exerciseName) => {
          const isPwr = isPowerliftingExercise(exerciseName);
          const isOhp = isOhpExercise(exerciseName);
          const isCardio = isCardioExercise(exerciseName, store.lib);
          const libItem = getLibItem(exerciseName);
          const isMob = libItem?.g === 'Mobilidade' || isMobilityExercise(exerciseName, store.lib);
          const mobMode = libItem?.mobilityMode || 'reps';
          const mobStretch = libItem?.stretchType || 'dinamico';
          const libDefaultMethod = libItem?.defaultMethod || 'Tradicional';
          const chosenMethod: TrainingMethodology =
            batchMethod === 'lib_default' ? libDefaultMethod : batchMethod;
          const chosenMeta = METHODOLOGIES.find((m) => m.id === chosenMethod);
          const chosenDetail =
            batchMethod === 'lib_default'
              ? libItem?.defaultMethodDetail || chosenMeta?.defaultDetail || ''
              : chosenMeta?.defaultDetail || '';
          const chosenSr =
            batchSrPreset ||
            (isPwr
              ? '4x5'
              : isOhp
              ? '4x6'
              : isCardio
              ? '20min'
              : isMob
              ? mobMode === 'isometria'
                ? '3x30s'
                : '3x10'
              : '3x12');
          const chosenEquip = getDefaultEquipForExercise(
            exerciseName,
            w.division || st.division
          );
          const useBatchPercent =
            !isCardio && !isMob && (isPwr || isOhp || Boolean(batchRmRef));

          newGlobalIndices.push(w.ex.length);
          w.ex.push({
            d: activeTab,
            n: exerciseName,
            sr: chosenSr,
            p: useBatchPercent ? w.p || 75 : 0,
            k: useBatchPercent || isCardio || isMob ? 0 : 20,
            r: isCardio || isMob ? Math.min(8, w.r || 7) : w.r || 8.5,
            wu: isPwr || isOhp || Boolean(batchRmRef) ? 1 : 0,
            ...(isMob ? { mobilityMode: mobMode, stretchType: mobStretch } : {}),
            ...(libItem?.defaultRestSec ? { restSec: libItem.defaultRestSec } : {}),
            ...(chosenEquip ? { equip: chosenEquip } : {}),
            ...(batchRmRef && !isCardio && !isMob ? { rmRef: batchRmRef } : {}),
            method: chosenMethod,
            ...(chosenDetail ? { methodDetail: chosenDetail } : {}),
          });
        });
      },
      { immediate: true }
    );

    if (newGlobalIndices.length > 0) {
      setCollapsedExercises((prev) => {
        const next = { ...prev };
        newGlobalIndices.forEach((idx) => {
          delete next[idx];
        });
        return next;
      });
    }

    setCurrentExIndex(firstNewTabIdx);
    setBatchSelectedEx([]);
    setBatchRmRef('');
    setPendingPickerEx(null);
    setShowPicker(false);
    appToast(`${names.length} exercício(s) entregues no Treino ${activeTab}!`, 'success');
  };

  const handleToggleBatchSelect = (exerciseName: string) => {
    setBatchSelectedEx((prev) =>
      prev.includes(exerciseName)
        ? prev.filter((n) => n !== exerciseName)
        : [...prev, exerciseName]
    );
  };

  const handleQuickCreateAndSelectInPicker = (rawName: string, group: MuscleGroup) => {
    const trimmed = rawName.trim();
    if (!trimmed) return;
    const existing = store.lib.find(
      (item) => item.n.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) {
      if (replacingExIndex !== null) {
        setSearchQuery('');
        handleSelectExerciseInPicker(existing.n);
      } else {
        setBatchSelectedEx((prev) =>
          prev.includes(existing.n) ? prev : [...prev, existing.n]
        );
        setSearchQuery('');
      }
      return;
    }

    const latest = getLatestStore();
    const updatedRemoved = (latest.removedLibNames || []).filter(
      (r) => r.trim().toLowerCase() !== trimmed.toLowerCase()
    );
    const updatedStore: TeamStore = {
      ...latest,
      lib: [
        {
          n: trimmed,
          g: group,
          defaultMethod: 'Tradicional',
          ...(group === 'Mobilidade'
            ? { mobilityMode: 'reps', stretchType: 'dinamico', defaultRestSec: 30 }
            : {}),
        },
        ...latest.lib,
      ],
      removedLibNames: updatedRemoved,
    };
    const committed = saveStore(updatedStore);
    onUpdateStore(committed);
    if (replacingExIndex !== null) {
      setSearchQuery('');
      handleSelectExerciseInPicker(trimmed, committed.lib);
    } else {
      setBatchSelectedEx((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
      setSearchQuery('');
    }
  };

  const handleSelectExerciseInPicker = (
    exerciseName: string,
    libOverride?: ExerciseLibraryItem[]
  ) => {
    const activeLib = libOverride || store.lib;
    const isPwr = isPowerliftingExercise(exerciseName);
    const isOhp = isOhpExercise(exerciseName);
    const isPctCapable = isPwr || isOhp;
    const isCardio = isCardioExercise(exerciseName, activeLib);
    const activeWk = activeWeekIndex !== null ? student.weeks[activeWeekIndex] : null;
    const existingToReplace =
      replacingExIndex !== null && activeWk ? activeWk.ex?.[replacingExIndex] : undefined;
    const libItem = libOverride
      ? findExerciseLibraryItem(exerciseName, activeLib)
      : getLibItem(exerciseName);
    const isMob = libItem?.g === 'Mobilidade' || isMobilityExercise(exerciseName, activeLib);
    const isRpg = libItem?.g === 'RPG' || isRpgExercise(exerciseName, activeLib);
    const mobMode = libItem?.mobilityMode || 'reps';
    const mobStretch = libItem?.stretchType || 'dinamico';
    const defMethod: TrainingMethodology =
      (existingToReplace?.method as TrainingMethodology | undefined) ||
      libItem?.defaultMethod ||
      (isRpg ? 'Pausa Isométrica' : 'Tradicional');
    const defMeta = METHODOLOGIES.find((m) => m.id === defMethod);
    const defaultEquip = getDefaultEquipForExercise(
      exerciseName,
      activeWk?.division || student.division
    );

    const wasCardio = existingToReplace
      ? isCardioExercise(existingToReplace.n, store.lib)
      : false;
    const wasMob = existingToReplace
      ? Boolean(existingToReplace.mobilityMode) ||
        isMobilityExercise(existingToReplace.n, store.lib)
      : false;
    const wasPctCapable = existingToReplace
      ? isPercentCapableExercise(existingToReplace.n)
      : false;

    const preservedSr =
      existingToReplace &&
      ((!wasCardio && !wasMob && !isCardio && !isMob) ||
        (wasCardio && isCardio) ||
        (wasMob && isMob))
        ? existingToReplace.sr
        : isPwr
        ? '4x5'
        : isOhp
        ? '4x6'
        : isCardio
        ? '20min'
        : isRpg
        ? '3x45s'
        : isMob
        ? mobMode === 'isometria'
          ? '3x30s'
          : '3x10'
        : '3x12';

    const preservedUsePct = existingToReplace
      ? isPctCapable && (existingToReplace.rmRef !== 'manual' || existingToReplace.p > 0)
      : isPctCapable;

    setPendingPickerEx({
      name: exerciseName,
      sr: preservedSr,
      p:
        isCardio || isMob || isRpg
          ? 0
          : preservedUsePct
          ? existingToReplace && existingToReplace.p > 0
            ? existingToReplace.p
            : activeWk?.p || 75
          : 0,
      k:
        preservedUsePct || isCardio || isMob || isRpg
          ? 0
          : existingToReplace && !wasPctCapable && existingToReplace.k > 0
          ? existingToReplace.k
          : 20,
      r:
        existingToReplace?.r ??
        (isCardio || isMob || isRpg ? Math.min(8, activeWk?.r || 7) : activeWk?.r || 8.5),
      wu:
        isCardio || isMob || isRpg
          ? 0
          : existingToReplace
          ? existingToReplace.wu ?? (isPctCapable ? 1 : 0)
          : isPctCapable
          ? 1
          : 0,
      usePercent: preservedUsePct,
      ...(isMob ? { mobilityMode: mobMode, stretchType: mobStretch } : {}),
      ...(isRpg && libItem?.rpgChain ? { rpgChain: libItem.rpgChain, mobilityMode: 'isometria' } : {}),
      ...(existingToReplace?.restSec
        ? { restSec: existingToReplace.restSec }
        : libItem?.defaultRestSec
        ? { restSec: libItem.defaultRestSec }
        : {}),
      ...(existingToReplace && isPctCapable && existingToReplace.equip
        ? { equip: existingToReplace.equip as ExerciseEquipmentTag }
        : defaultEquip
        ? { equip: defaultEquip }
        : {}),
      method: defMethod,
      methodDetail:
        existingToReplace?.method
          ? existingToReplace.methodDetail || ''
          : libItem?.defaultMethodDetail || defMeta?.defaultDetail || '',
      methodPair: existingToReplace?.methodPair || '',
      methodPairs: existingToReplace ? getResolvedMethodPairs(existingToReplace) : [],
      techniqueNote: student.techniqueNotes?.[exerciseName] || '',
    });
  };

  // Calculate days since last workout for automatic inactivity reminder
  const getLastWorkoutDate = (): Date => {
    if (student.lastWorkoutDate) {
      return new Date(student.lastWorkoutDate + 'T12:00:00');
    }
    if (student.logs && student.logs.some((l) => l.kind !== 'diario' && l.l !== 'Diário de Bordo' && l.k > 0)) {
      const sortedLogs = student.logs
        .filter((l) => l.kind !== 'diario' && l.l !== 'Diário de Bordo' && l.k > 0)
        .sort((a, b) => (a.d > b.d ? -1 : 1));
      return new Date(sortedLogs[0].d + 'T12:00:00');
    }
    let latestKu: string | null = null;
    student.weeks.forEach((w) => {
      w.ex.forEach((x) => {
        if (x.ku && (!latestKu || x.ku > latestKu)) {
          latestKu = x.ku;
        }
      });
    });
    if (latestKu) return new Date(latestKu);

    return new Date((student.ps || iso(new Date())) + 'T12:00:00');
  };

  const lastWorkoutDateObj = getLastWorkoutDate();
  const daysInactive = Math.max(0, Math.floor((Date.now() - lastWorkoutDateObj.getTime()) / 864e5));
  const isInactiveAlert = daysInactive >= 3;

  const activeWeek = activeWeekIndex !== null ? student.weeks[activeWeekIndex] : null;

  return (
    <div className="space-y-3.5 sm:space-y-6">
      {!studentHomeEmbedded && (
        <>
      {/* Automatic Inactivity Reminder Banner (> 3 days without workout) */}
      {isInactiveAlert && (
        <div className="card-viking p-3 sm:p-4 border-[#c0261c] bg-gradient-to-r from-[#2a0b09] to-[#1a0706] flex flex-wrap items-center justify-between gap-2.5 sm:gap-4 shadow-lg animate-fade-in">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-[#c0261c]/20 border border-[#c0261c] flex items-center justify-center text-base sm:text-xl flex-none">
              ⚠️
            </div>
            <div>
              <strong className="text-xs sm:text-sm text-[#f2e8d2] block font-bold leading-snug">
                {readOnly
                  ? `${daysInactive} dias sem registro de treino`
                  : `⚠️ Alerta de Inatividade: ${student.name} está sem registrar treinos há ${daysInactive} dias!`}
              </strong>
              <span className="text-[11px] sm:text-xs text-[#ab9a86]">
                {readOnly
                  ? 'Abra sua semana ativa abaixo para registrar as séries.'
                  : `Último registro de treino em ${formatDateBR(iso(lastWorkoutDateObj))}.`}
              </span>
            </div>
          </div>

          {!readOnly && (
            <button
              onClick={() => {
                updateStudent((st) => {
                  st.remindedAt = new Date().toISOString();
                });
                appToast(`Notificação de lembrete de treino enviada com sucesso para ${student.name}!`, 'success');
              }}
              className="px-4 py-2 rounded-xl bg-[#c0261c] text-white font-bold text-xs hover:bg-[#a01f17] flex items-center gap-1.5 shadow-md"
            >
              <span>🔔 Enviar Cobrança ao Aluno</span>
            </button>
          )}
        </div>
      )}

      {/* Student Picker (Coach Mode) */}
      {!readOnly && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 bg-[#211312] border border-[#3b1b18] p-3 rounded-xl min-w-0 max-w-full overflow-hidden">
          <span className="text-[11px] sm:text-xs text-[#ab9a86] font-semibold uppercase tracking-wider shrink-0">
            Aluno Selecionado:
          </span>
          <select
            value={student.id}
            onChange={(e) => onSelectStudentId(e.target.value)}
            className="w-full min-w-0 flex-1 bg-[#150c0c] border border-[#3b1b18] rounded-lg px-3 py-2 sm:py-1.5 text-sm font-semibold text-[#f2e8d2] truncate focus:outline-none focus:border-[#d9ac3c]"
          >
            {store.students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.mod}
                {s.mod === 'Powerlifting' ? ` · ${getDivisionMeta(s.division).shortLabel}` : ''})
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Workspace Navigation Tabs ("Abas de Direcionamento" diferenciadas por função) */}
      <div className="p-1.5 rounded-2xl bg-[#110909] border border-[#3b1b18] grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        <button
          type="button"
          onClick={() => setPeriodizationViewMode('semanas')}
          className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            periodizationViewMode === 'semanas'
              ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] shadow-md'
              : 'bg-[#170c0b] text-[#ab9a86] border border-[#3b1b18]/80 hover:text-[#f2e8d2] hover:border-[#d9ac3c]/40'
          }`}
        >
          <Dumbbell className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Semanas & Treinos</span>
          <span
            className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums shrink-0 ${
              periodizationViewMode === 'semanas'
                ? 'bg-black/20 text-black'
                : 'bg-[#211312] text-[#d9ac3c]'
            }`}
          >
            {displayedWeekEntries.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setPeriodizationViewMode('mapa')}
          className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            periodizationViewMode === 'mapa'
              ? 'bg-[#2a1210] text-[#f87171] border border-[#c0261c]/80 shadow-md'
              : 'bg-[#170c0b] text-[#ab9a86] border border-[#3b1b18]/80 hover:text-[#f2e8d2] hover:border-[#c0261c]/50'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Mapa & Eventos</span>
          {(student.comps || []).length > 0 && (
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums shrink-0 ${
                periodizationViewMode === 'mapa'
                  ? 'bg-[#c0261c]/30 text-[#fecaca]'
                  : 'bg-[#211312] text-[#f87171]'
              }`}
            >
              {(student.comps || []).length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setPeriodizationViewMode('cargas')}
          className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            periodizationViewMode === 'cargas'
              ? 'bg-[#281b0c] text-[#fbbf24] border border-[#f59e0b]/70 shadow-md'
              : 'bg-[#170c0b] text-[#ab9a86] border border-[#3b1b18]/80 hover:text-[#f2e8d2] hover:border-[#f59e0b]/40'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">1RMs & Divisão</span>
        </button>

        <button
          type="button"
          onClick={() => setPeriodizationViewMode('calendario')}
          className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            periodizationViewMode === 'calendario'
              ? 'bg-[#0e1e2b] text-[#38bdf8] border border-[#38bdf8]/70 shadow-md'
              : 'bg-[#170c0b] text-[#ab9a86] border border-[#3b1b18]/80 hover:text-[#f2e8d2] hover:border-[#38bdf8]/40'
          }`}
        >
          <Calendar className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Calendário</span>
        </button>
      </div>

      {/* Window 3: 1RMs, Divisão & Arredondamento */}
      {periodizationViewMode === 'cargas' && (
      <div className="space-y-4 animate-fade-in">
      {/* Powerlifting Division & Equipment 1RMs Card */}
      {student.mod === 'Powerlifting' && (() => {
        const activeDivMeta = getDivisionMeta(student.division);
        return (
          <div className="card-viking p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="font-cinzel text-sm md:text-base font-bold text-[#d9ac3c]">
                  Categoria / Divisão de Powerlifting
                </h3>
                <span
                  style={{ color: activeDivMeta.color }}
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${activeDivMeta.badgeBg} ${activeDivMeta.badgeBorder}`}
                >
                  {activeDivMeta.badge}
                </span>
              </div>
              {!readOnly && (
                <button
                  type="button"
                  onClick={handleGenerateCycle}
                  className="px-3 py-1 rounded-lg bg-[#d9ac3c]/15 border border-[#d9ac3c]/50 text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black text-[11px] font-bold cursor-pointer transition-colors"
                  title="Gerar 4 semanas completas já ajustadas para esta divisão"
                >
                  ⚡ Gerar Ciclo ({activeDivMeta.shortLabel})
                </button>
              )}
            </div>

            {!readOnly ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {POWERLIFTING_DIVISIONS.map((div) => {
                    const isSelected = (student.division || 'raw_joelheira') === div.id;
                    return (
                      <button
                        key={div.id}
                        type="button"
                        onClick={() => {
                          updateStudent((st) => {
                            st.division = div.id;
                          });
                        }}
                        style={isSelected ? { borderColor: div.color } : undefined}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          isSelected
                            ? `${div.badgeBg} shadow-sm`
                            : 'bg-[#150c0c] border-[#3b1b18] hover:border-[#d9ac3c]/50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className="text-xs font-bold"
                            style={{ color: isSelected ? div.color : '#f2e8d2' }}
                          >
                            {div.badge}
                          </span>
                          {isSelected && (
                            <span className="text-[10px] font-bold text-[#d9ac3c]">Ativa</span>
                          )}
                        </div>
                        <p className="text-[10px] text-[#ab9a86] mt-1 leading-snug">
                          {div.description}
                        </p>
                      </button>
                    );
                  })}
                </div>

                    {/* 1RM Reference Inputs (3 Lifts Raw + OHP + Faixa/Equipado) */}
                <div className="pt-2 border-t border-[#3b1b18]/80 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#ab9a86]">
                      1RM Base (3 Lifts + OHP) & Cargas da Divisão (kg):
                    </span>
                    <div className="flex flex-wrap items-center gap-3">
                      {!student.rm.OHP && (student.rm.Supino || 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const estOhp = Math.max(
                              studentRoundingStep,
                              roundToStep((student.rm.Supino || 0) * OHP_DEFAULT_BENCH_RATIO, studentRoundingStep)
                            );
                            updateStudent((st) => {
                              st.rm[OHP_BASE_KEY] = estOhp;
                            });
                          }}
                          className="text-[10px] font-bold text-[#d9ac3c] hover:underline cursor-pointer"
                        >
                          Estimar OHP (65% Supino)
                        </button>
                      )}
                      {activeDivMeta.id === 'raw_faixa' && (
                        <button
                          type="button"
                          onClick={() => {
                            const est = round25((student.rm.Agachamento || 0) * 1.08);
                            if (est > 0) {
                              updateStudent((st) => {
                                st.rm['Agachamento (Faixa)'] = est;
                              });
                            }
                          }}
                          className="text-[10px] font-bold text-[#d9ac3c] hover:underline cursor-pointer"
                        >
                          Estimar Agachamento Faixa (+8%)
                        </button>
                      )}
                      {activeDivMeta.id === 'equipado' && (
                        <button
                          type="button"
                          onClick={() => {
                            updateStudent((st) => {
                              if (st.rm.Agachamento) {
                                st.rm['Agachamento (Equipado)'] = round25(st.rm.Agachamento * 1.25);
                              }
                              if (st.rm.Supino) {
                                st.rm['Supino (Equipado)'] = round25(st.rm.Supino * 1.22);
                              }
                              if (st.rm.Terra) {
                                st.rm['Terra (Equipado)'] = round25(st.rm.Terra * 1.08);
                              }
                            });
                          }}
                          className="text-[10px] font-bold text-[#d9ac3c] hover:underline cursor-pointer"
                        >
                          Estimar 1RMs Equipado (+25% / +22% / +8%)
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 text-xs">
                    {LIFTS.map((lift) => (
                      <div key={lift} className="bg-[#150c0c] border border-[#3b1b18] rounded-lg p-2">
                        <label className="block text-[10px] text-[#ab9a86] mb-1 truncate">
                          {lift === 'Agachamento'
                            ? 'Agach. Livre'
                            : lift === 'Terra'
                            ? 'Lev. Terra'
                            : lift}{' '}
                          (Raw)
                        </label>
                        <input
                          type="number"
                          step={studentRoundingStep}
                          min="0"
                          value={student.rm[lift] || ''}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0;
                            updateStudent((st) => {
                              st.rm[lift] = val;
                            });
                          }}
                          className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded px-2 py-1 text-xs font-bold text-[#f2e8d2] tabular-nums focus:outline-none"
                        />
                      </div>
                    ))}

                    <div className="bg-[#150c0c] border border-[#d9ac3c]/35 rounded-lg p-2">
                      <label className="block text-[10px] text-[#d9ac3c] font-semibold mb-1 truncate">
                        OHP / Press
                        {!student.rm[OHP_BASE_KEY] && ohpBaseInfo.isEstimated
                          ? ` (Est. ${ohpBaseInfo.rm})`
                          : ''}
                      </label>
                      <input
                        type="number"
                        step={studentRoundingStep}
                        min="0"
                        placeholder={ohpBaseInfo.isEstimated ? String(ohpBaseInfo.rm) : '0'}
                        value={student.rm[OHP_BASE_KEY] || student.rm['Desenvolvimento Militar'] || ''}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value) || 0;
                          updateStudent((st) => {
                            if (val > 0) st.rm[OHP_BASE_KEY] = val;
                            else delete st.rm[OHP_BASE_KEY];
                          });
                        }}
                        className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded px-2 py-1 text-xs font-bold text-[#d9ac3c] tabular-nums focus:outline-none"
                      />
                    </div>

                    {activeDivMeta.id === 'raw_faixa' && (
                      <div className="col-span-2 bg-[#150c0c] border border-[#d9ac3c]/45 rounded-lg p-2">
                        <label className="block text-[10px] text-[#d9ac3c] font-bold mb-1">
                          Agachamento (Faixa de Joelho)
                          {!student.rm['Agachamento (Faixa)'] && student.rm.Agachamento
                            ? ` · Est. ${round25(student.rm.Agachamento * 1.08)} kg`
                            : ''}
                        </label>
                        <input
                          type="number"
                          step="2.5"
                          min="0"
                          placeholder={
                            student.rm.Agachamento
                              ? String(round25(student.rm.Agachamento * 1.08))
                              : '0'
                          }
                          value={student.rm['Agachamento (Faixa)'] || ''}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0;
                            updateStudent((st) => {
                              if (val > 0) st.rm['Agachamento (Faixa)'] = val;
                              else delete st.rm['Agachamento (Faixa)'];
                            });
                          }}
                          className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded px-2 py-1 text-xs font-bold text-[#d9ac3c] tabular-nums focus:outline-none"
                        />
                      </div>
                    )}

                    {activeDivMeta.id === 'equipado' && (
                      <>
                        {(
                          [
                            ['Agachamento (Equipado)', 1.25, 'Agachamento'],
                            ['Supino (Equipado)', 1.22, 'Supino'],
                            ['Terra (Equipado)', 1.08, 'Terra'],
                          ] as const
                        ).map(([eqKey, mult, baseLift]) => {
                          const est = student.rm[baseLift]
                            ? round25(student.rm[baseLift] * mult)
                            : 0;
                          return (
                            <div
                              key={eqKey}
                              className="bg-[#150c0c] border border-[#c0261c]/45 rounded-lg p-2"
                            >
                              <label className="block text-[10px] text-[#f2e8d2] font-bold mb-1 truncate">
                                {baseLift} (Equip.)
                              </label>
                              <input
                                type="number"
                                step="2.5"
                                min="0"
                                placeholder={est > 0 ? String(est) : '0'}
                                value={student.rm[eqKey] || ''}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0;
                                  updateStudent((st) => {
                                    if (val > 0) st.rm[eqKey] = val;
                                    else delete st.rm[eqKey];
                                  });
                                }}
                                className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded px-2 py-1 text-xs font-bold text-[#d9ac3c] tabular-nums focus:outline-none"
                              />
                            </div>
                          );
                        })}
                      </>
                    )}
                  </div>

                  {/* Plate Increment / Load Rounding Option (Chain Gyms vs Powerlifting) */}
                  <div className="pt-2.5 border-t border-[#3b1b18]/70 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#ab9a86]">
                        Arredondamento de Cargas (Anilhas da Academia):
                      </span>
                      <span className="text-[10px] text-[#d9ac3c] font-semibold">
                        {LOAD_ROUNDING_OPTIONS.find((o) => o.step === studentRoundingStep)?.description}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {LOAD_ROUNDING_OPTIONS.map((opt) => {
                        const active = studentRoundingStep === opt.step;
                        return (
                          <button
                            key={opt.step}
                            type="button"
                            onClick={() => handleSetStudentRoundingStep(opt.step)}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors tabular-nums ${
                              active
                                ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                : 'bg-[#150c0c] text-[#f2e8d2] border-[#3b1b18] hover:border-[#d9ac3c]/60'
                            }`}
                            title={opt.description}
                          >
                            {opt.step === 5 || opt.step === 10
                              ? `${opt.shortLabel} (Rede)`
                              : opt.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-1.5">
                <p className="text-xs text-[#ab9a86]">{activeDivMeta.description}</p>
                <div className="flex flex-wrap gap-2 text-[11px]">
                  {LIFTS.map((lift) => (
                    <span
                      key={lift}
                      className="px-2.5 py-1 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-[#f2e8d2] tabular-nums"
                    >
                      {lift} Raw: <b className="text-[#d9ac3c]">{student.rm[lift] || 0} kg</b>
                    </span>
                  ))}
                  {ohpBaseInfo.rm > 0 && (
                    <span className="px-2.5 py-1 rounded-lg bg-[#150c0c] border border-[#d9ac3c]/35 text-[#f2e8d2] tabular-nums">
                      OHP / Press:{' '}
                      <b className="text-[#d9ac3c]">
                        {ohpBaseInfo.rm} kg{ohpBaseInfo.isEstimated ? ' (est.)' : ''}
                      </b>
                    </span>
                  )}
                  {activeDivMeta.id === 'raw_faixa' && (
                    <span className="px-2.5 py-1 rounded-lg bg-[#150c0c] border border-[#d9ac3c]/45 text-[#d9ac3c] tabular-nums font-semibold">
                      Agach. Faixa:{' '}
                      <b>
                        {student.rm['Agachamento (Faixa)'] ||
                          round25((student.rm.Agachamento || 0) * 1.08)}{' '}
                        kg
                      </b>
                    </span>
                  )}
                  {activeDivMeta.id === 'equipado' && (
                    <>
                      <span className="px-2.5 py-1 rounded-lg bg-[#150c0c] border border-[#c0261c]/45 text-[#f2e8d2] tabular-nums">
                        Agach. Equipado:{' '}
                        <b className="text-[#d9ac3c]">
                          {student.rm['Agachamento (Equipado)'] ||
                            round25((student.rm.Agachamento || 0) * 1.25)}{' '}
                          kg
                        </b>
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-[#150c0c] border border-[#c0261c]/45 text-[#f2e8d2] tabular-nums">
                        Supino Camisa:{' '}
                        <b className="text-[#d9ac3c]">
                          {student.rm['Supino (Equipado)'] ||
                            round25((student.rm.Supino || 0) * 1.22)}{' '}
                          kg
                        </b>
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-[#150c0c] border border-[#c0261c]/45 text-[#f2e8d2] tabular-nums">
                        Terra Equipado:{' '}
                        <b className="text-[#d9ac3c]">
                          {student.rm['Terra (Equipado)'] ||
                            round25((student.rm.Terra || 0) * 1.08)}{' '}
                          kg
                        </b>
                      </span>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* 1RM Reference Card for Non-Powerlifting Modalities (so % of 3 Lifts + OHP & rounding also work) */}
      {student.mod !== 'Powerlifting' && (
        <div className="card-viking p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-cinzel text-sm md:text-base font-bold text-[#d9ac3c]">
                1RM Base para %1RM (3 Lifts + OHP) &amp; Anilhas
              </h3>
              <p className="text-[11px] text-[#ab9a86]">
                {readOnly
                  ? 'Valores de 1RM usados como referência para o cálculo automático das cargas.'
                  : 'Defina os 1RMs de referência para prescrever qualquer exercício como % de Agachamento Livre, Supino, Terra ou OHP.'}
              </p>
            </div>
            {!readOnly && !student.rm[OHP_BASE_KEY] && (student.rm.Supino || 0) > 0 && (
              <button
                type="button"
                onClick={() => {
                  const estOhp = Math.max(
                    studentRoundingStep,
                    roundToStep((student.rm.Supino || 0) * OHP_DEFAULT_BENCH_RATIO, studentRoundingStep)
                  );
                  updateStudent((st) => {
                    st.rm[OHP_BASE_KEY] = estOhp;
                  });
                }}
                className="text-[10px] font-bold text-[#d9ac3c] hover:underline cursor-pointer"
              >
                Estimar OHP (65% Supino)
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {PERCENT_BASE_LIFT_OPTIONS.map((opt) => {
              const curVal =
                opt.id === 'OHP'
                  ? student.rm[OHP_BASE_KEY] || student.rm['Desenvolvimento Militar'] || 0
                  : student.rm[opt.id] || 0;
              return (
                <div
                  key={opt.id}
                  className={`bg-[#150c0c] border rounded-lg p-2 ${
                    opt.id === 'OHP' ? 'border-[#d9ac3c]/35' : 'border-[#3b1b18]'
                  }`}
                >
                  <label className="block text-[10px] text-[#ab9a86] mb-1 truncate">
                    {opt.label}
                    {opt.id === 'OHP' && !curVal && ohpBaseInfo.isEstimated
                      ? ` (Est. ${ohpBaseInfo.rm})`
                      : ''}
                  </label>
                  {readOnly ? (
                    <strong className="text-sm font-bold text-[#f2e8d2] tabular-nums block">
                      {curVal > 0
                        ? `${curVal} kg`
                        : opt.id === 'OHP' && ohpBaseInfo.isEstimated
                        ? `${ohpBaseInfo.rm} kg`
                        : '—'}
                    </strong>
                  ) : (
                    <input
                      type="number"
                      step={studentRoundingStep}
                      min="0"
                      placeholder={opt.id === 'OHP' && ohpBaseInfo.isEstimated ? String(ohpBaseInfo.rm) : '0'}
                      value={curVal || ''}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0;
                        updateStudent((st) => {
                          if (val > 0) st.rm[opt.id] = val;
                          else delete st.rm[opt.id];
                        });
                      }}
                      className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded px-2 py-1 text-xs font-bold text-[#f2e8d2] tabular-nums focus:outline-none"
                    />
                  )}
                </div>
              );
            })}
          </div>

          {!readOnly && (
            <div className="pt-2 border-t border-[#3b1b18]/70 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[#ab9a86] mr-1">
                Arredondamento:
              </span>
              {LOAD_ROUNDING_OPTIONS.map((opt) => {
                const active = studentRoundingStep === opt.step;
                return (
                  <button
                    key={opt.step}
                    type="button"
                    onClick={() => handleSetStudentRoundingStep(opt.step)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors tabular-nums ${
                      active
                        ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                        : 'bg-[#150c0c] text-[#f2e8d2] border-[#3b1b18] hover:border-[#d9ac3c]/60'
                    }`}
                    title={opt.description}
                  >
                    {opt.step === 5 || opt.step === 10
                      ? `${opt.shortLabel} (Rede)`
                      : opt.shortLabel}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
      </div>
      )}

      {/* Window 2: Mapa da Periodização & Competições */}
      {periodizationViewMode === 'mapa' && (
      <div className="space-y-4 animate-fade-in">
      {/* Periodization Timeline Map */}
      <div className="card-viking p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
                Mapa da Periodização de Força
              </h3>
              {newlyPublishedWeekIndex !== null && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-[#d9ac3c] text-black animate-pulse flex items-center gap-1 shadow">
                  <Sparkles className="w-3 h-3" />
                  Nova Atualização
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-[#ab9a86] mt-1 flex-wrap">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#22c55e]" />
                <b className="text-[#f2e8d2]">{publishedCount}</b> de {totalWeeksCount} semanas liberadas
              </span>
              {unpublishedCount > 0 && (
                <span className="text-[#ab9a86]">
                  · <b className="text-[#d9ac3c]">{unpublishedCount}</b> em planejamento
                </span>
              )}
            </div>
          </div>

          {!readOnly && unpublishedCount > 0 && (
            <button
              type="button"
              onClick={handlePublishAllWeeks}
              className="px-3 py-1.5 rounded-xl bg-[#2a2008] border border-[#d9ac3c]/60 text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black font-semibold text-xs transition-all flex items-center gap-1.5 cursor-pointer self-start sm:self-auto shadow-sm"
              title="Liberar todas as semanas no mapa para o aluno"
            >
              <CheckCircle className="w-3.5 h-3.5" />
              <span>Liberar Todas no Mapa</span>
            </button>
          )}
        </div>

        {/* Block Fatigue Alert Strip on Periodization Map */}
        {fatigueOverview.alertBlocksCount > 0 && (
          <div className="mb-4 space-y-2">
            {fatigueOverview.blocks
              .filter((blk) => blk.level !== 'ok')
              .map((blk) => (
                <div
                  key={blk.blockId}
                  className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    blk.level === 'critico'
                      ? 'bg-[#2a0c0b] border-[#c0261c]/70 text-red-100'
                      : 'bg-amber-950/35 border-amber-500/50 text-amber-100'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                        blk.level === 'critico'
                          ? 'bg-[#c0261c]/25 border border-[#c0261c] text-red-300'
                          : 'bg-amber-500/20 border border-amber-500/60 text-amber-300'
                      }`}
                    >
                      {blk.level === 'critico' ? (
                        <ShieldAlert className="w-4 h-4" />
                      ) : (
                        <AlertTriangle className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="text-xs sm:text-sm font-bold">
                          {blk.headline}
                        </strong>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-black uppercase tabular-nums ${
                            blk.level === 'critico'
                              ? 'bg-[#c0261c] text-white'
                              : 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                          }`}
                        >
                          Fadiga {blk.score}/100
                        </span>
                      </div>
                      <p className="text-[11px] opacity-90 leading-relaxed">
                        {readOnly ? blk.studentGuidance : blk.coachAction}
                      </p>
                      {blk.reasons.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {blk.reasons.map((reason, rIdx) => (
                            <span
                              key={rIdx}
                              className="px-2 py-0.5 rounded-md bg-black/30 border border-white/10 text-[10px] font-semibold"
                            >
                              {reason}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
          </div>
        )}

        {/* Banner when a new week is published */}
        {showNewPublicationBanner && latestNewPublishedWeek >= 0 && (
          <div className="mb-4 p-3.5 rounded-xl bg-gradient-to-r from-[#2c1c0a] via-[#21150a] to-[#1a100e] border border-[#d9ac3c] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-lg">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-[#d9ac3c]/20 border border-[#d9ac3c] flex items-center justify-center flex-none">
                <Sparkles className="w-5 h-5 text-[#d9ac3c]" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-[#d9ac3c] text-black">
                    ★ Nova Semana Publicada no Mapa
                  </span>
                  <span className="text-xs font-bold text-[#f2e8d2]">
                    Semana {latestNewPublishedWeek + 1} · {student.weeks[latestNewPublishedWeek]?.ph || 'Base'} ({student.weeks[latestNewPublishedWeek]?.p || 0}% 1RM)
                  </span>
                </div>
                <p className="text-xs text-[#ab9a86] mt-0.5">
                  {readOnly
                    ? 'Uma nova semana de treino foi liberada pelo seu treinador e já está ativa no mapa!'
                    : 'Semana liberada com sucesso e sincronizada em tempo real para o aluno.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-end sm:self-center flex-none">
              <button
                type="button"
                onClick={() => {
                  setActiveWeekIndex(latestNewPublishedWeek);
                  setActiveTab(getDefaultTabForWeek(student.weeks[latestNewPublishedWeek]));
                }}
                className="px-3 py-1.5 rounded-lg bg-[#d9ac3c] text-black font-bold text-xs hover:brightness-110 flex items-center gap-1 shadow cursor-pointer"
              >
                <span>Acessar Semana {latestNewPublishedWeek + 1}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowNewPublicationBanner(false)}
                className="p-1 rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] text-xs cursor-pointer"
                title="Ocultar aviso"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* Timeline SVG Waveform */}
        {mapWeekEntries.length === 0 ? (
          <div className="p-6 text-center rounded-xl bg-[#150c0c] border border-[#3b1b18] text-xs text-[#ab9a86]">
            Nenhuma semana criada ainda para exibir o mapa da periodização.
          </div>
        ) : (() => {
          const chartMetrics = mapWeekEntries.map(({ w, originalIndex }) => ({
            w,
            originalIndex,
            ...getWeekPctMetrics(w),
          }));
          const fallbackChartIdx =
            activeWeekIndex !== null
              ? activeWeekIndex
              : currentWeekIndex >= 0
              ? currentWeekIndex
              : latestPublishedWeekIndex >= 0
              ? latestPublishedWeekIndex
              : 0;
          const resolvedChartIdx =
            chartSelectedWeekIndex !== null &&
            student.weeks[chartSelectedWeekIndex] &&
            (!readOnly || Boolean(student.weeks[chartSelectedWeekIndex]?.pub))
              ? chartSelectedWeekIndex
              : fallbackChartIdx;
          const stripEntries = readOnly
            ? chartMetrics.filter((entry) => Boolean(entry.w.pub))
            : chartMetrics;
          const focusedChartEntry =
            chartMetrics.find((entry) => entry.originalIndex === resolvedChartIdx) ||
            stripEntries[0] ||
            chartMetrics[0];
          const focusedPrevEntry =
            focusedChartEntry && focusedChartEntry.originalIndex > 0
              ? chartMetrics[focusedChartEntry.originalIndex - 1]
              : null;
          const focusedDelta =
            focusedChartEntry && focusedPrevEntry
              ? Math.round((focusedChartEntry.effectivePct - focusedPrevEntry.effectivePct) * 10) / 10
              : null;

          return (
        <div className="space-y-3">
          <div className="overflow-x-auto no-scrollbar py-2">
            <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="w-full h-auto min-w-[540px]">
              <defs>
                <filter id="glow-gold" x="-20%" y="-20%" width="140%" height="140%">
                  <feDropShadow dx="0" dy="0" stdDeviation="3" floodColor="#d9ac3c" floodOpacity="0.8" />
                </filter>
                <linearGradient id="new-gold-grad" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#fde047" />
                  <stop offset="100%" stopColor="#b45309" />
                </linearGradient>
              </defs>

              {/* Grid Y-lines */}
              {[0, 1, 2, 3, 4].map((i) => {
                const y = topPadding + (svgHeight - topPadding - bottomPadding) * (1 - i / 4);
                return (
                  <g key={i}>
                    <line
                      x1="44"
                      x2={svgWidth - 16}
                      y1={y}
                      y2={y}
                      stroke="#3b1b18"
                      strokeWidth="1"
                      strokeDasharray="2 2"
                    />
                    <text
                      x="38"
                      y={y + 3.5}
                      textAnchor="end"
                      fill="#ab9a86"
                      fontSize="10"
                      fontFamily="sans-serif"
                    >
                      {i * 25}%
                    </text>
                  </g>
                );
              })}

              {/* Connecting intensity polyline */}
              {chartMetrics.length > 1 && (
                <path
                  d={chartMetrics
                    .map(({ effectivePct }, i) => {
                      const pct = Math.min(Math.max(effectivePct, 10), 100);
                      const availableHeight = svgHeight - topPadding - bottomPadding;
                      const barHeight = availableHeight * (pct / 100);
                      const y = svgHeight - bottomPadding - barHeight;
                      const cx = chartPlotStartX + i * slotWidth + slotWidth / 2;
                      return `${i === 0 ? 'M' : 'L'}${cx} ${y}`;
                    })
                    .join(' ')}
                  fill="none"
                  stroke="#d9ac3c"
                  strokeWidth="1.8"
                  strokeDasharray="3 3"
                  opacity="0.55"
                />
              )}

              {/* Week Bars */}
              {chartMetrics.map(({ w, originalIndex, effectivePct, minPct, maxPct, hasRange }, i) => {
                const pct = Math.min(Math.max(effectivePct, 10), 100);
                const availableHeight = svgHeight - topPadding - bottomPadding;
                const barHeight = availableHeight * (pct / 100);
                const cx = chartPlotStartX + i * slotWidth + slotWidth / 2;
                const x = cx - barWidth / 2;
                const barY = svgHeight - bottomPadding - barHeight;
                const phaseColor = PHASE_COLORS[w.ph] || '#d9ac3c';

                const isPublished = Boolean(w.pub);
                const isNewlyPublished =
                  isPublished &&
                  (newlyPublishedWeekIndex === originalIndex ||
                    newlyPublishedWeekIndex === -1 ||
                    (readOnly && (!student.seen || (w.pub && w.pub > student.seen))));
                const isFinished = Boolean(w.fin);
                const isFocused = originalIndex === resolvedChartIdx;
                const isActive =
                  originalIndex === activeWeekIndex ||
                  originalIndex === currentWeekIndex ||
                  isFocused;

                const handleWeekClick = () => {
                  if (isPublished || !readOnly) {
                    setChartSelectedWeekIndex(originalIndex);
                    setActiveWeekIndex(originalIndex);
                    setActiveTab(getDefaultTabForWeek(w));
                    if (newlyPublishedWeekIndex === originalIndex) {
                      setNewlyPublishedWeekIndex(null);
                    }
                  } else {
                    appToast(
                      `Semana ${originalIndex + 1} (${w.ph}) está no cronograma do seu treinador e será liberada em breve!`,
                      'info'
                    );
                  }
                };

                return (
                  <g
                    key={originalIndex}
                    className="cursor-pointer transition-all duration-200"
                    onClick={handleWeekClick}
                  >
                    <title>
                      {`Semana ${originalIndex + 1}: ${w.ph} (${effectivePct}% 1RM${
                        hasRange ? ` · ${minPct}-${maxPct}%` : ''
                      }) - ${
                        isNewlyPublished
                          ? '★ NOVA SEMANA PUBLICADA!'
                          : isPublished
                          ? 'Liberada para execução'
                          : readOnly
                          ? 'Em planejamento'
                          : 'Rascunho do treinador'
                      }`}
                    </title>

                    {/* Active week selection background highlight */}
                    {isActive && (
                      <rect
                        x={x - 4}
                        y={topPadding - 16}
                        width={barWidth + 8}
                        height={svgHeight - topPadding - bottomPadding + 20}
                        rx="7"
                        fill="#d9ac3c"
                        fillOpacity={isFocused ? '0.12' : '0.07'}
                        stroke="#d9ac3c"
                        strokeOpacity={isFocused ? '0.65' : '0.4'}
                        strokeWidth={isFocused ? '1.3' : '1'}
                      />
                    )}

                    {/* Publication status badge above bar */}
                    {isNewlyPublished ? (
                      <g>
                        <rect
                          x={cx - 18}
                          y={12}
                          width={36}
                          height={15}
                          rx={7.5}
                          fill="#d9ac3c"
                          filter="url(#glow-gold)"
                        />
                        <text
                          x={cx}
                          y={22.5}
                          textAnchor="middle"
                          fill="#140a08"
                          fontSize="8.5"
                          fontWeight="800"
                          letterSpacing="0.5"
                        >
                          ★ NOVA
                        </text>
                      </g>
                    ) : isPublished ? (
                      <g>
                        <rect
                          x={cx - 14}
                          y={13}
                          width={28}
                          height={13}
                          rx={6.5}
                          fill="#132c1b"
                          stroke="#22c55e"
                          strokeWidth="0.8"
                        />
                        <text
                          x={cx}
                          y={22}
                          textAnchor="middle"
                          fill="#4ade80"
                          fontSize="7.5"
                          fontWeight="700"
                        >
                          {isFinished ? '✔ OK' : '✓ PUB'}
                        </text>
                      </g>
                    ) : (
                      <g>
                        <rect
                          x={cx - 15}
                          y={13}
                          width={30}
                          height={13}
                          rx={6.5}
                          fill="#1d1413"
                          stroke="#3b2522"
                          strokeWidth="0.8"
                        />
                        <text
                          x={cx}
                          y={22}
                          textAnchor="middle"
                          fill="#736357"
                          fontSize="7"
                          fontWeight="600"
                        >
                          {readOnly ? 'BREVE' : 'RASC'}
                        </text>
                      </g>
                    )}

                    {/* Active week pointer arrow above badge */}
                    {isActive && (
                      <path
                        d={`M${cx - 4} 2 h8 l-4 6 z`}
                        fill="#d9ac3c"
                      />
                    )}

                    {/* Percentage label above the bar */}
                    <text
                      x={cx}
                      y={barY - 6}
                      textAnchor="middle"
                      fill={isNewlyPublished || isFocused ? '#fde047' : isPublished ? '#f2e8d2' : '#8c7b6c'}
                      fontSize="9.5"
                      fontWeight={isNewlyPublished || isActive ? '700' : '500'}
                    >
                      {effectivePct}%
                    </text>

                    {/* Main Bar */}
                    <rect
                      x={x}
                      y={barY}
                      width={barWidth}
                      height={barHeight}
                      rx="4"
                      fill={isNewlyPublished ? 'url(#new-gold-grad)' : phaseColor}
                      stroke={
                        isNewlyPublished || isFocused
                          ? '#fde047'
                          : isPublished
                          ? phaseColor
                          : '#6d4c41'
                      }
                      strokeWidth={isNewlyPublished ? 2 : isFocused ? 1.8 : isPublished ? 1 : 1.2}
                      strokeDasharray={!isPublished ? '3 3' : undefined}
                      opacity={isFinished ? 0.55 : !isPublished ? 0.35 : 1}
                      filter={isNewlyPublished ? 'url(#glow-gold)' : undefined}
                    />

                    {/* Intensity line node */}
                    <circle
                      cx={cx}
                      cy={barY}
                      r={isFocused ? 3.5 : 2.5}
                      fill={isFocused ? '#fde047' : '#d9ac3c'}
                      stroke="#150c0c"
                      strokeWidth="1"
                      opacity={!isPublished ? 0.4 : 1}
                    />

                    {/* Finished checkmark on the bar if completed */}
                    {isFinished && (
                      <text
                        x={cx}
                        y={barY + barHeight / 2 + 4}
                        textAnchor="middle"
                        fill="#f2e8d2"
                        fontSize="11"
                        fontWeight="bold"
                      >
                        ✓
                      </text>
                    )}

                    {/* Week Number (S1, S2, etc.) */}
                    <text
                      x={cx}
                      y={svgHeight - bottomPadding + 14}
                      textAnchor="middle"
                      fill={isNewlyPublished || isFocused ? '#d9ac3c' : isPublished ? '#f2e8d2' : '#736357'}
                      fontSize="10.5"
                      fontWeight={isNewlyPublished || isActive ? '700' : '600'}
                    >
                      S{originalIndex + 1}
                    </text>

                    {/* Phase short label directly below week number */}
                    <text
                      x={cx}
                      y={svgHeight - bottomPadding + 26}
                      textAnchor="middle"
                      fill={!isPublished && readOnly ? '#736357' : phaseColor}
                      fontSize="7.5"
                      fontWeight="700"
                    >
                      {PHASE_SHORT_LABELS[w.ph] || w.ph}
                    </text>

                    {/* Publication status label */}
                    <text
                      x={cx}
                      y={svgHeight - bottomPadding + 38}
                      textAnchor="middle"
                      fill={
                        isNewlyPublished
                          ? '#d9ac3c'
                          : isPublished
                          ? '#22c55e'
                          : readOnly
                          ? '#736357'
                          : '#ab9a86'
                      }
                      fontSize="7.5"
                      fontWeight={isNewlyPublished ? '700' : '500'}
                    >
                      {isNewlyPublished
                        ? '★ Nova'
                        : isPublished
                        ? isFinished
                          ? 'Feita'
                          : 'Liberada'
                        : readOnly
                        ? 'Em breve'
                        : 'Rascunho'}
                    </text>
                  </g>
                );
              })}

              {/* Competition Markers (grouped per week so multiple events never overlap) */}
              {(() => {
                const compsByWeek = new Map<number, Competition[]>();
                (student.comps || []).forEach((c) => {
                  const compWeekIdx = getWeekIndexFromDate(c.d);
                  if (compWeekIdx >= 0 && compWeekIdx < chartMetrics.length) {
                    const list = compsByWeek.get(compWeekIdx) || [];
                    list.push(c);
                    compsByWeek.set(compWeekIdx, list);
                  }
                });
                return Array.from(compsByWeek.entries()).map(([compWeekIdx, comps]) => {
                  const cx = chartPlotStartX + compWeekIdx * slotWidth + slotWidth / 2;
                  const summaryTitle = comps
                    .map(
                      (c) =>
                        `${c.isMaxTest ? `Teste máximo: ${c.n}` : c.n} (${formatDateBR(c.d)}${c.l ? ` · ${c.l}` : ''})`
                    )
                    .join(' | ');
                  return (
                    <g
                      key={`comp-week-${compWeekIdx}`}
                      className="cursor-pointer"
                      onClick={() => setChartSelectedWeekIndex(compWeekIdx)}
                    >
                      <title>{`${comps.some((c) => !c.isMaxTest) ? '🏆 ' : ''}${comps.some((c) => c.isMaxTest) ? '🏋️ ' : ''}${summaryTitle} — Toque para focar Semana ${compWeekIdx + 1}`}</title>
                      <line
                        x1={cx}
                        x2={cx}
                        y1={topPadding}
                        y2={svgHeight - bottomPadding}
                        stroke="#c0261c"
                        strokeWidth="2"
                        strokeDasharray="4 3"
                      />
                      <text x={cx} y={topPadding - 5} textAnchor="middle" fontSize="13">
                        {comps.length > 1
                          ? `${comps.some((c) => c.isMaxTest) ? '🏋️' : '🏆'}×${comps.length}`
                          : comps[0].isMaxTest
                            ? '🏋️'
                            : '🏆'}
                      </text>
                    </g>
                  );
                });
              })()}
            </svg>
          </div>
          <div className="sm:hidden text-[10px] text-[#ab9a86] text-center">
            Arraste lateralmente e toque em uma semana para abrir
          </div>

          {/* Interactive Weekly % Progression Strip & Selected Week Readout */}
          {stripEntries.length > 0 && focusedChartEntry && (() => {
            const fw = focusedChartEntry.w;
            const fwIdx = focusedChartEntry.originalIndex;
            const fwPhaseColor = PHASE_COLORS[fw.ph] || '#d9ac3c';
            const pctExercises = (fw.ex || []).filter((ex) => (Number(ex.p) || 0) > 0);
            const activeDivForWeek = fw.division || student.division;

            return (
              <div className="rounded-xl bg-[#150c0c] border border-[#3b1b18] p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[#d9ac3c] uppercase tracking-wider">
                    Acompanhamento das Porcentagens por Semana
                  </span>
                  <span className="text-[10px] text-[#ab9a86]">
                    Toque em uma semana para comparar o % 1RM
                  </span>
                </div>

                {/* Week selector strip */}
                <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                  {stripEntries.map((entry, idx) => {
                    const prev = idx > 0 ? stripEntries[idx - 1] : null;
                    const delta = prev
                      ? Math.round((entry.effectivePct - prev.effectivePct) * 10) / 10
                      : null;
                    const selected = entry.originalIndex === fwIdx;
                    const pColor = PHASE_COLORS[entry.w.ph] || '#d9ac3c';
                    const wkFatigue = fatigueOverview.weeksByIndex[entry.originalIndex];
                    return (
                      <button
                        key={entry.originalIndex}
                        type="button"
                        onClick={() => setChartSelectedWeekIndex(entry.originalIndex)}
                        className={`shrink-0 px-2.5 py-1.5 rounded-lg border text-left transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#2a2008] border-[#d9ac3c] shadow-sm'
                            : wkFatigue?.level === 'critico'
                            ? 'bg-[#260d0c] border-[#c0261c]/70 hover:border-[#c0261c]'
                            : wkFatigue?.level === 'atencao'
                            ? 'bg-[#23190c] border-amber-500/50 hover:border-amber-400'
                            : 'bg-[#211312] border-[#3b1b18] hover:border-[#d9ac3c]/60'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: pColor }}
                          />
                          <span className="text-[11px] font-bold text-[#f2e8d2] tabular-nums">
                            S{entry.originalIndex + 1}
                          </span>
                          <span className="text-xs font-extrabold text-[#d9ac3c] tabular-nums">
                            {entry.effectivePct}%
                          </span>
                          {wkFatigue && wkFatigue.level !== 'ok' && (
                            <AlertTriangle
                              className={`w-3 h-3 shrink-0 ${
                                wkFatigue.level === 'critico' ? 'text-red-400' : 'text-amber-400'
                              }`}
                              aria-label={wkFatigue.headline}
                            />
                          )}
                          {delta !== null && delta !== 0 && (
                            <span
                              className={`text-[9px] font-bold tabular-nums ${
                                delta > 0 ? 'text-[#4ade80]' : 'text-[#6fa8bf]'
                              }`}
                            >
                              {delta > 0 ? `+${delta}%` : `${delta}%`}
                            </span>
                          )}
                        </div>
                        <div
                          className="text-[9px] font-semibold mt-0.5 truncate max-w-[92px]"
                          style={{ color: pColor }}
                        >
                          {entry.w.ph}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Focused Week Detail Breakdown */}
                <div className="rounded-lg bg-[#211312]/80 border border-[#3b1b18]/80 p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-cinzel text-xs font-bold text-[#f2e8d2]">
                        Semana {fwIdx + 1}
                      </span>
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold border"
                        style={{
                          backgroundColor: fwPhaseColor + '22',
                          color: fwPhaseColor,
                          borderColor: fwPhaseColor + '66',
                        }}
                      >
                        {fw.ph}
                      </span>
                      <span className="text-xs font-extrabold text-[#d9ac3c] tabular-nums">
                        {focusedChartEntry.effectivePct}% 1RM
                        {focusedChartEntry.hasRange
                          ? ` (${focusedChartEntry.minPct}–${focusedChartEntry.maxPct}%)`
                          : ''}
                      </span>
                      {focusedDelta !== null && focusedDelta !== 0 && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums ${
                            focusedDelta > 0
                              ? 'bg-[#132c1b] text-[#4ade80]'
                              : 'bg-[#172530] text-[#6fa8bf]'
                          }`}
                        >
                          {focusedDelta > 0 ? `+${focusedDelta}%` : `${focusedDelta}%`} vs S{fwIdx}
                        </span>
                      )}
                      <span className="text-[11px] text-[#ab9a86] tabular-nums">
                        · RPE {fw.r}
                      </span>
                      {(student.comps || [])
                        .filter((c) => getWeekIndexFromDate(c.d) === fwIdx)
                        .map((c) => (
                          <span
                            key={c.id}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              c.isMaxTest
                                ? 'bg-[#6fa8bf]/15 text-[#9bc8d8] border-[#6fa8bf]/50'
                                : 'bg-[#c0261c]/20 text-[#f87171] border-[#c0261c]/50'
                            }`}
                          >
                            {c.isMaxTest ? `🏋️ Teste máximo: ${c.n}` : `🏆 ${c.n}`} ({formatDateBR(c.d)})
                          </span>
                        ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveWeekIndex(fwIdx);
                        setActiveTab(getDefaultTabForWeek(fw));
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#d9ac3c] text-black text-[11px] font-bold hover:brightness-110 cursor-pointer flex items-center gap-1"
                    >
                      <span>{readOnly ? 'Abrir Treino' : 'Editar Semana'}</span>
                      <ChevronRight className="w-3 h-3" />
                    </button>
                  </div>

                  {pctExercises.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {pctExercises.slice(0, 6).map((ex, exIdx) => {
                        const estLoad = getExerciseLoad(
                          activeDivForWeek && activeDivForWeek !== student.division
                            ? { ...student, division: activeDivForWeek }
                            : student,
                          ex
                        );
                        return (
                          <span
                            key={`${ex.d}-${ex.n}-${exIdx}`}
                            className="px-2 py-0.5 rounded-md bg-[#150c0c] border border-[#3b1b18] text-[10px] text-[#f2e8d2] tabular-nums"
                          >
                            <span className="text-[#ab9a86]">{ex.d}:</span> {ex.n}{' '}
                            <b className="text-[#d9ac3c]">{ex.p}%</b>
                            {estLoad > 0 ? (
                              <span className="text-[#ab9a86]"> ({estLoad} kg)</span>
                            ) : null}
                          </span>
                        );
                      })}
                      {pctExercises.length > 6 && (
                        <span className="px-2 py-0.5 text-[10px] text-[#ab9a86]">
                          +{pctExercises.length - 6} exerc.
                        </span>
                      )}
                    </div>
                  ) : (
                    <p className="text-[10px] text-[#ab9a86]">
                      Intensidade de referência da semana: {focusedChartEntry.basePct}% 1RM (exercícios com carga direta em kg).
                    </p>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
          );
        })()}

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#ab9a86] pt-3 border-t border-[#3b1b18]">
          {Object.entries(PHASE_COLORS).map(([name, color]) => (
            <span key={name} className="flex items-center gap-1.5">
              <i className="inline-block w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} />
              {name}
            </span>
          ))}
          <span className="flex items-center gap-1.5 text-[#d9ac3c] font-semibold">
            <span className="px-1.5 py-0.2 rounded bg-[#d9ac3c] text-black text-[9px] font-bold">★ NOVA</span>
            Nova Publicação
          </span>
          <span className="flex items-center gap-1.5 text-[#22c55e]">
            <span className="inline-block w-2.5 h-2.5 rounded-sm bg-[#22c55e]" />
            Liberada para o Aluno
          </span>
          <span className="flex items-center gap-1.5 text-[#736357]">
            <span className="inline-block w-2.5 h-2.5 rounded-sm border border-dashed border-[#736357]" />
            {readOnly ? 'Em Breve (Planejada)' : 'Rascunho do Treinador'}
          </span>
          <span className="flex items-center gap-1">
            <span>🏆</span> Competição
          </span>
          <span className="flex items-center gap-1 text-[#d9ac3c]">
            <span>▼</span> Semana atual
          </span>
        </div>

        {/* Coach Controls */}
        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2 mt-4 pt-3 border-t border-[#3b1b18]">
            <span className="text-xs text-[#ab9a86]">Início do plano:</span>
            <input
              type="date"
              value={student.ps || iso(new Date())}
              onChange={(e) => {
                const val = e.target.value;
                updateStudent((st) => {
                  st.ps = val || iso(new Date());
                });
              }}
              className="bg-[#211312] border border-[#3b1b18] rounded-lg px-2 py-1 text-xs text-[#f2e8d2]"
            />
            <button
              onClick={() => setShowCycleModal(true)}
              className="px-3 py-1.5 rounded-lg bg-[#d9ac3c] text-black font-bold text-xs hover:brightness-110 ml-auto"
            >
              + Novo Ciclo
            </button>
            <button
              onClick={handlePublishAllWeeks}
              className="px-3 py-1.5 rounded-lg border border-[#3b1b18] text-[#f2e8d2] font-semibold text-xs hover:border-[#d9ac3c]"
            >
              📤 Postar Todas as Semanas
            </button>
          </div>
        )}
      </div>

      {/* Annual Competition Roadmap */}
      <div className="card-viking p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
              <Trophy className="w-5 h-5 text-[#d9ac3c] shrink-0" />
              <span>Competições e Testes do Ano ({new Date().getFullYear()})</span>
            </h3>
            {(student.comps || []).length > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] tabular-nums">
                {(student.comps || []).length}
              </span>
            )}
          </div>
          {!readOnly && (
            <button
              type="button"
              onClick={openNewCompModal}
              className="px-3 py-1.5 rounded-lg bg-[#d9ac3c] text-black font-bold text-xs hover:brightness-110 cursor-pointer"
            >
              + Competição / Teste
            </button>
          )}
        </div>

        <div className="space-y-2">
          {[...(student.comps || [])]
            .sort((a, b) => (a.d || '').localeCompare(b.d || ''))
            .map((c) => {
              const todayStr = iso(new Date());
              const today = new Date(todayStr + 'T12:00:00');
              const compD = new Date((c.d || todayStr) + 'T12:00:00');
              const validDate = !Number.isNaN(compD.getTime());
              const diffDays = validDate
                ? Math.round((compD.getTime() - today.getTime()) / 864e5)
                : 0;
              const compWeekIdx = getWeekIndexFromDate(c.d);
              const targetWeek =
                compWeekIdx >= 0 && compWeekIdx < student.weeks.length
                  ? student.weeks[compWeekIdx]
                  : null;
              const canJumpToWeek =
                Boolean(targetWeek) && (!readOnly || Boolean(targetWeek?.pub));
              const isPast = validDate && diffDays < 0;
              const isSoon = validDate && diffDays >= 0 && diffDays <= 14;
              const isMaxTest = Boolean(c.isMaxTest);

              return (
                <div
                  key={c.id}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl border text-xs transition-colors ${
                    isMaxTest
                      ? 'bg-[#142029] border-[#6fa8bf]/70'
                      : isSoon
                      ? 'bg-[#251311] border-[#c0261c]/70'
                      : isPast
                      ? 'bg-[#1a0f0e] border-[#3b1b18]/70 opacity-85'
                      : 'bg-[#211312] border-[#3b1b18]'
                  }`}
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <span className="text-xl shrink-0">{isMaxTest ? '🏋️' : '🏆'}</span>
                    <div className="min-w-0 space-y-0.5">
                      <strong className="text-[#f2e8d2] text-sm block truncate">{c.n}</strong>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[#ab9a86]">
                        <span className={isMaxTest ? 'text-[#6fa8bf]' : undefined}>
                          {isMaxTest ? 'Teste máximo · ' : ''}
                          {validDate ? formatDateBR(c.d) : c.d}
                          {c.l ? ` · ${c.l}` : ''}
                        </span>
                        {targetWeek ? (
                          <button
                            type="button"
                            onClick={() => {
                              setChartSelectedWeekIndex(compWeekIdx);
                              if (canJumpToWeek) {
                                setActiveWeekIndex(compWeekIdx);
                                setActiveTab(getDefaultTabForWeek(targetWeek));
                              }
                            }}
                            className="px-1.5 py-0.5 rounded bg-[#150c0c] border border-[#d9ac3c]/45 text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black text-[10px] font-bold cursor-pointer transition-colors"
                            title={`Ver Semana ${compWeekIdx + 1} (${targetWeek.ph}) no mapa e nos treinos`}
                          >
                            Semana S{compWeekIdx + 1} · {targetWeek.ph}
                          </button>
                        ) : student.weeks.length > 0 && validDate ? (
                          <span className="text-[10px] text-[#ab9a86]/80">
                            · Fora das {student.weeks.length} sem. do mapa (início {formatDateBR(planStart)})
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                    <span
                      className={`font-bold tabular-nums px-2 py-0.5 rounded-md ${
                        diffDays === 0
                          ? 'bg-[#c0261c] text-white'
                          : isSoon
                          ? 'bg-[#d9ac3c]/20 text-[#f5d478]'
                          : isPast
                          ? 'text-[#ab9a86]'
                          : 'text-[#d9ac3c]'
                      }`}
                    >
                      {!validDate
                        ? 'Data inválida'
                        : diffDays > 0
                        ? `Faltam ${diffDays} d`
                        : diffDays === 0
                        ? 'Hoje!'
                        : `Há ${Math.abs(diffDays)} d`}
                    </span>

                    {!readOnly && student.weeks.length > 0 && !targetWeek && validDate && (
                      <button
                        type="button"
                        onClick={() => {
                          const peakStart = new Date(compD.getTime() - (student.weeks.length - 1) * 7 * 864e5);
                          const nextPs = iso(peakStart);
                          updateStudent((st) => {
                            st.ps = nextPs;
                          });
                          setChartSelectedWeekIndex(student.weeks.length - 1);
                          appToast(
                            `Início do plano ajustado para ${formatDateBR(nextPs)} — competição alinhada à Semana S${student.weeks.length}!`,
                            'success'
                          );
                        }}
                        className="px-2 py-1 rounded-lg bg-[#150c0c] border border-[#d9ac3c]/50 text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black text-[10px] font-bold cursor-pointer transition-colors whitespace-nowrap"
                        title={`Ajustar início do plano para que esta competição caia na Semana ${student.weeks.length}`}
                      >
                        Alinhar no Mapa
                      </button>
                    )}

                    {!readOnly && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditCompModal(c)}
                          className="p-1.5 rounded-lg text-[#ab9a86] hover:text-[#d9ac3c] hover:bg-[#150c0c] cursor-pointer"
                          title="Editar evento"
                          aria-label={`Editar evento ${c.n}`}
                        >
                          <PenLine className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCompetition(c.id)}
                          className="p-1.5 rounded-lg text-[#c0261c] hover:bg-[#c0261c]/20 cursor-pointer"
                          title="Remover competição"
                          aria-label={`Remover competição ${c.n}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          {(!student.comps || student.comps.length === 0) && (
            <p className="text-xs text-[#ab9a86] py-2 italic">
              Nenhuma competição ou teste máximo marcado.
            </p>
          )}
        </div>
      </div>
      </div>
      )}

      {/* Window 4: Calendário Visual de Treinos */}
      {periodizationViewMode === 'calendario' && (
        <div className="space-y-3 animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#170c0b] border border-[#3b1b18] p-2.5 sm:p-3 rounded-2xl">
            <span className="text-xs font-semibold text-[#ab9a86]">
              Navegação do Mês
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (calendarMonth === 0) {
                    setCalendarMonth(11);
                    setCalendarYear(calendarYear - 1);
                  } else {
                    setCalendarMonth(calendarMonth - 1);
                  }
                }}
                className="p-2 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-[#ab9a86] hover:text-[#d9ac3c] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-cinzel text-sm font-bold text-[#d9ac3c] min-w-[140px] text-center">
                {['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'][calendarMonth]} {calendarYear}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (calendarMonth === 11) {
                    setCalendarMonth(0);
                    setCalendarYear(calendarYear + 1);
                  } else {
                    setCalendarMonth(calendarMonth + 1);
                  }
                }}
                className="p-2 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-[#ab9a86] hover:text-[#d9ac3c] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCalendarMonth(new Date().getMonth());
                  setCalendarYear(new Date().getFullYear());
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-xs font-semibold text-[#ab9a86] hover:text-[#d9ac3c] cursor-pointer"
              >
                Hoje
              </button>
            </div>
          </div>

          <div className="card-viking p-3 sm:p-5 space-y-3 sm:space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c] flex items-center gap-2 min-w-0">
              <Calendar className="w-5 h-5 text-[#d9ac3c] shrink-0" />
              <span className="truncate">Agenda & Agendamento de Sessões · {student.name}</span>
            </h3>
            <span className="text-xs text-[#ab9a86]">
              Clique em qualquer dia para agendar ou ver o treino prescrito
            </span>
          </div>

          <div className="overflow-x-auto no-scrollbar -mx-1 px-1">
            <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center min-w-[300px]">
              {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => (
                <div key={d} className="py-1.5 sm:py-2 text-[10px] sm:text-xs font-bold text-[#ab9a86] uppercase tracking-wider">
                  {d}
                </div>
              ))}

              {Array.from({ length: new Date(calendarYear, calendarMonth, 1).getDay() }).map((_, i) => (
                <div key={`empty-${i}`} className="min-h-[72px] sm:h-28 bg-[#150c0c]/40 rounded-lg sm:rounded-xl border border-transparent" />
              ))}

              {Array.from({ length: new Date(calendarYear, calendarMonth + 1, 0).getDate() }).map((_, i) => {
                const dayNum = i + 1;
                const dateStr = `${calendarYear}-${String(calendarMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                const isToday = dateStr === iso(new Date());
                const sched = student.scheduledWorkouts?.[dateStr];
                const dayComps = (student.comps || []).filter((c) => c.d === dateStr);
                const isCompleted = student.activityDates?.includes(dateStr) || student.lastWorkoutDate === dateStr;
                const hasValidDefaultWeek = student.weeks.length > 0;

                return (
                  <div
                    key={dateStr}
                    onClick={() => {
                      if (readOnly && !sched && dayComps.length === 0) {
                        appToast('Nenhum treino agendado para esta data.', 'info');
                        return;
                      }
                      setCalendarModalDate(dateStr);
                      if (sched) {
                        const safeIdx =
                          student.weeks.length > 0
                            ? Math.min(Math.max(0, sched.weekIndex), student.weeks.length - 1)
                            : 0;
                        setCalSchedWeekIdx(safeIdx);
                        setCalSchedWorkoutLabel(
                          student.weeks[safeIdx]?.tr?.includes(sched.workoutLabel)
                            ? sched.workoutLabel
                            : student.weeks[safeIdx]?.tr?.[0] || sched.workoutLabel || 'A'
                        );
                        setCalSchedNotes(sched.notes || '');
                      } else {
                        setCalSchedWeekIdx(0);
                        setCalSchedWorkoutLabel(hasValidDefaultWeek ? student.weeks[0]?.tr?.[0] || 'A' : 'A');
                        setCalSchedNotes('');
                      }
                    }}
                    className={`min-h-[72px] sm:h-28 rounded-lg sm:rounded-xl p-1 sm:p-2 flex flex-col justify-between border transition-all cursor-pointer text-left select-none overflow-hidden ${
                      dayComps.length > 0
                        ? 'bg-[#2a1211] border-[#c0261c]/80 hover:border-[#d9ac3c]'
                        : isToday
                        ? 'bg-[#2a1715] border-[#d9ac3c] shadow-lg shadow-[#d9ac3c]/10'
                        : sched
                        ? 'bg-[#211312] border-[#d9ac3c]/60 hover:border-[#d9ac3c]'
                        : 'bg-[#150c0c] border-[#3b1b18] hover:border-[#ab9a86]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-0.5">
                      <span
                        className={`text-[11px] sm:text-sm font-bold w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center shrink-0 ${
                          isToday ? 'bg-[#d9ac3c] text-black' : 'text-[#f2e8d2]'
                        }`}
                      >
                        {dayNum}
                      </span>
                      <div className="flex items-center gap-0.5 shrink-0">
                        {dayComps.length > 0 && (
                          <span className="text-[10px]" title={dayComps.map((c) => c.n).join(', ')}>
                            🏆
                          </span>
                        )}
                        {isCompleted && (
                          <span className="text-[9px] sm:text-[10px] px-1 sm:px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 font-bold border border-emerald-500/30 shrink-0">
                            ✔<span className="hidden sm:inline"> Concluído</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex-1 flex flex-col justify-center overflow-hidden my-0.5 sm:my-1 gap-0.5">
                      {dayComps.length > 0 && (
                        <div className="px-1 py-0.5 rounded bg-[#c0261c]/20 border border-[#c0261c]/50 text-[9px] sm:text-[10px] text-[#f87171] font-bold truncate">
                          {dayComps[0].n}
                        </div>
                      )}
                      {sched ? (
                        <div className="bg-[#1e0f0d] border border-[#d9ac3c]/40 rounded-md sm:rounded-lg p-1 sm:p-1.5 text-[10px] sm:text-[11px] overflow-hidden">
                          <strong className="text-[#d9ac3c] block truncate font-cinzel">
                            <span className="sm:hidden">S{sched.weekIndex + 1}</span>
                            <span className="hidden sm:inline">Semana {sched.weekIndex + 1}</span>
                          </strong>
                          <span className="text-[#f2e8d2] block truncate font-semibold">
                            <span className="sm:hidden">{sched.workoutLabel}</span>
                            <span className="hidden sm:inline">Treino {sched.workoutLabel}</span>
                          </span>
                          {sched.notes && (
                            <span className="hidden sm:block text-[10px] text-[#ab9a86] truncate">
                              {sched.notes}
                            </span>
                          )}
                        </div>
                      ) : dayComps.length === 0 ? (
                        <span className="text-[9px] sm:text-[10px] text-[#ab9a86]/60 italic text-center truncate">
                          {!readOnly ? '+ Agendar' : ''}
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        </div>
      )}

      {/* Day Schedule Modal */}
      {calendarModalDate && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-[#3b1b18]">
              <h2 className="font-cinzel text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
                <Calendar className="w-5 h-5 text-[#d9ac3c]" />
                <span>Agendamento · {formatDateBR(calendarModalDate)}</span>
              </h2>
              <button onClick={() => setCalendarModalDate(null)} className="text-[#ab9a86] hover:text-[#f2e8d2]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {(student.comps || [])
              .filter((c) => c.d === calendarModalDate)
              .map((c) => (
                <div
                  key={c.id}
                  className="bg-[#2a1211] border border-[#c0261c]/70 rounded-xl p-3 flex items-center gap-2.5 text-xs"
                >
                  <span className="text-lg">🏆</span>
                  <div className="min-w-0">
                    <strong className="text-[#f2e8d2] block truncate">{c.n}</strong>
                    <span className="text-[#ab9a86]">
                      Competição marcada{c.l ? ` · ${c.l}` : ''}
                    </span>
                  </div>
                </div>
              ))}

            {student.scheduledWorkouts?.[calendarModalDate] ? (() => {
              const sched = student.scheduledWorkouts![calendarModalDate!];
              const targetWeek = student.weeks[sched.weekIndex];
              const canOpenWeek = Boolean(targetWeek) && (!readOnly || Boolean(targetWeek?.pub));
              return (
              <div className="bg-[#211312] border border-[#3b1b18] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#ab9a86]">Treino Agendado:</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#d9ac3c]/20 text-[#d9ac3c] border border-[#d9ac3c]/40">
                    Semana {sched.weekIndex + 1} · Treino {sched.workoutLabel}
                  </span>
                </div>
                {sched.notes && (
                  <p className="text-xs text-[#f2e8d2] bg-[#150c0c] p-2.5 rounded-lg border border-[#3b1b18]">
                    {sched.notes}
                  </p>
                )}
                {!targetWeek && (
                  <p className="text-[11px] text-[#f87171]">
                    A Semana {sched.weekIndex + 1} foi removida. Atualize ou remova este agendamento.
                  </p>
                )}
                {targetWeek && readOnly && !targetWeek.pub && (
                  <p className="text-[11px] text-[#ab9a86]">
                    Esta semana ainda está em preparação pelo treinador e será liberada em breve.
                  </p>
                )}
                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    disabled={!canOpenWeek}
                    onClick={() => {
                      if (!targetWeek) {
                        appToast('Esta semana não existe mais na periodização.', 'info');
                        return;
                      }
                      if (readOnly && !targetWeek.pub) {
                        appToast('Esta semana ainda não foi publicada pelo treinador.', 'info');
                        return;
                      }
                      const safeTab = targetWeek.tr?.includes(sched.workoutLabel)
                        ? sched.workoutLabel
                        : targetWeek.tr?.[0] || 'A';
                      setActiveWeekIndex(sched.weekIndex);
                      setActiveTab(safeTab);
                      setPeriodizationViewMode('semanas');
                      setCalendarModalDate(null);
                    }}
                    className="flex-1 py-2 rounded-xl bg-[#d9ac3c] text-black font-bold text-xs hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Abrir este Treino na Prescrição ›</span>
                  </button>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => handleRemoveScheduledWorkout(calendarModalDate)}
                      className="px-3 py-2 rounded-xl bg-[#c0261c]/20 text-[#c0261c] border border-[#c0261c]/40 font-bold text-xs hover:bg-[#c0261c]/30 cursor-pointer"
                      title="Remover agendamento"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
              );
            })() : null}

            {!readOnly && (
              student.weeks.length === 0 ? (
                <div className="p-3 rounded-xl bg-[#211312] border border-[#3b1b18] text-xs text-[#ab9a86]">
                  Crie pelo menos uma semana em <strong className="text-[#d9ac3c]">Semanas & Treinos</strong> para agendar sessões no calendário.
                </div>
              ) : (
              <form onSubmit={handleSaveScheduledWorkout} className="space-y-4 pt-2">
                <h4 className="text-xs font-bold text-[#f2e8d2] uppercase tracking-wider">
                  {student.scheduledWorkouts?.[calendarModalDate] ? 'Alterar Agendamento' : 'Agendar Treino para esta Data'}
                </h4>

                <div>
                  <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Selecione a Semana</label>
                  <select
                    value={calSchedWeekIdx}
                    onChange={(e) => {
                      const wIdx = parseInt(e.target.value, 10);
                      setCalSchedWeekIdx(wIdx);
                      const targetW = student.weeks[wIdx];
                      if (targetW && targetW.tr.length > 0 && !targetW.tr.includes(calSchedWorkoutLabel)) {
                        setCalSchedWorkoutLabel(targetW.tr[0]);
                      }
                    }}
                    className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] font-semibold focus:outline-none focus:border-[#d9ac3c]"
                  >
                    {student.weeks.map((w, wIdx) => (
                      <option key={wIdx} value={wIdx}>
                        Semana {wIdx + 1} ({w.ph} - {w.p}% 1RM)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Selecione o Treino (A, B, C...)</label>
                  <select
                    value={calSchedWorkoutLabel}
                    onChange={(e) => setCalSchedWorkoutLabel(e.target.value)}
                    className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] font-semibold focus:outline-none focus:border-[#d9ac3c]"
                  >
                    {((student.weeks[calSchedWeekIdx] || student.weeks[0])?.tr || ['A', 'B', 'C']).map((l) => (
                      <option key={l} value={l}>
                        Treino {l}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Observações / Foco da Sessão</label>
                  <textarea
                    value={calSchedNotes}
                    onChange={(e) => setCalSchedNotes(e.target.value)}
                    placeholder="Ex: Foco em velocidade na concêntrica, carga moderada..."
                    rows={3}
                    className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c] resize-none"
                  />
                </div>

                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setCalendarModalDate(null)}
                    className="px-4 py-2 rounded-xl border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] text-xs font-semibold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-[#d9ac3c] text-black font-bold text-xs hover:brightness-110 shadow-md cursor-pointer"
                  >
                    Salvar Agendamento
                  </button>
                </div>
              </form>
              )
            )}
          </div>
        </div>
      )}

      {/* Window 1: Semanas & Treinos */}
      {periodizationViewMode === 'semanas' && (
        <div className="space-y-3.5 animate-fade-in">
          {/* Header Box with Actions */}
          <div className="card-viking p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c]">
                  Semanas Prescritas
                </h3>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => void handleDeliverWorkout()}
                    disabled={isDelivering}
                    className="min-h-[30px] px-2.5 py-0.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap disabled:opacity-60"
                    title="Salvar no computador/nuvem, entregar ao aluno e registrar em Notificações"
                  >
                    <Zap
                      className={`w-3.5 h-3.5 ${
                        isDelivering || syncStatus.phase === 'syncing'
                          ? 'text-[#d9ac3c] animate-pulse'
                          : syncStatus.phase === 'offline' || syncStatus.phase === 'quota'
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                      }`}
                    />
                    <span>
                      {isDelivering
                        ? 'Salvando e Entregando...'
                        : syncStatus.phase === 'syncing'
                        ? 'Sincronizando...'
                        : syncStatus.phase === 'offline' || syncStatus.phase === 'quota'
                        ? 'Salvo no Dispositivo · Reconectar'
                        : syncStatus.hasPending ||
                          student.weeks.some((w) => !w.pub) ||
                          Boolean(
                            student.lastWorkoutEditedAt &&
                              (!student.lastWorkoutDelivery?.deliveredAt ||
                                student.lastWorkoutEditedAt > student.lastWorkoutDelivery.deliveredAt)
                          )
                        ? 'Entrega Pendente'
                        : 'Nuvem & Entrega OK'}
                    </span>
                  </button>
                )}
              </div>

              {(displayedWeekEntries.length > 0 || !readOnly) && (
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2">
                  {readOnly && displayedWeekEntries.length > 0 && (
                    <div
                      className="col-span-2 flex rounded-xl border border-[#3b1b18] bg-[#1a0f0e] p-1 sm:col-span-1"
                      role="group"
                      aria-label="Semanas visíveis"
                    >
                      <button
                        type="button"
                        onClick={() => handleStudentWeeksVisibilityChange(true)}
                        aria-pressed={showAllStudentWeeks}
                        className={`min-h-[34px] flex-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                          showAllStudentWeeks
                            ? 'bg-[#d9ac3c] text-[#17130a]'
                            : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                        }`}
                      >
                        Todas as semanas
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStudentWeeksVisibilityChange(false)}
                        aria-pressed={!showAllStudentWeeks}
                        className={`min-h-[34px] flex-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                          !showAllStudentWeeks
                            ? 'bg-[#d9ac3c] text-[#17130a]'
                            : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                        }`}
                      >
                        Só semana atual
                      </button>
                    </div>
                  )}
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={handleAddWeek}
                      className="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-[#d9ac3c] text-black font-bold text-xs hover:brightness-110 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>+ Semana</span>
                    </button>
                  )}
                  {canManageWorkoutTrash && (
                    <button
                      type="button"
                      onClick={() => setShowWorkoutTrash(true)}
                      className="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-[#1a0f0e] border border-[#d9ac3c]/50 text-[#d9ac3c] font-semibold text-xs hover:bg-[#d9ac3c]/10 flex items-center justify-center gap-1.5 cursor-pointer"
                      aria-label={`Abrir lixeira de treinos, ${student.workoutTrash?.length || 0} itens`}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Lixeira ({student.workoutTrash?.length || 0})</span>
                    </button>
                  )}
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => setShowApplyTemplateModal(true)}
                      className="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-[#1a0f0e] border border-[#d9ac3c]/60 text-[#d9ac3c] font-bold text-xs hover:bg-[#d9ac3c] hover:text-black flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Usar Modelo</span>
                    </button>
                  )}
                  {!readOnly && student.weeks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleOpenSaveTemplateModal('all')}
                      className="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-[#1a0f0e] border border-[#3b1b18] text-[#f2e8d2] font-semibold text-xs hover:border-[#d9ac3c] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5 text-[#d9ac3c]" />
                      <span>Salvar Modelo</span>
                    </button>
                  )}
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={handleGenerateCycle}
                      className="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-[#1a0f0e] border border-[#3b1b18] text-[#f2e8d2] font-semibold text-xs hover:border-[#d9ac3c] flex items-center justify-center cursor-pointer"
                    >
                      Gerar Ciclo ({getDivisionMeta(student.division).shortLabel})
                    </button>
                  )}
                  {displayedWeekEntries.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setExportModalConfig({
                            scope: 'week',
                            weekIndex:
                              displayedWeekEntries[displayedWeekEntries.length - 1]
                                ?.originalIndex ?? 0,
                          })
                        }
                        className="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-[#1a0f0e] border border-[#d9ac3c]/50 text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                        title="Exportar resumo em imagem ou PDF para compartilhar"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>Img / PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportWorkoutPDF('cycle')}
                        className="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-[#1a0f0e] border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] hover:text-[#d9ac3c] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                        title="Baixar toda a periodização publicada em PDF"
                      >
                        <FileDown className="w-3.5 h-3.5 text-[#d9ac3c]" />
                        <span>PDF Ciclo</span>
                      </button>
                    </>
                  )}
                  {!readOnly && student.weeks.some((w) => !w.pub) && (
                    <button
                      type="button"
                      onClick={handlePublishAllWeeks}
                      className="col-span-2 sm:col-span-1 min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/60 text-emerald-300 hover:bg-emerald-500/30 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Liberar Todas</span>
                    </button>
                  )}
                  {!readOnly && copiedWeekData && (
                    <button
                      type="button"
                      onClick={handlePasteWeekAsNew}
                      className="col-span-2 sm:col-span-1 min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-[#1a0f0e] border border-[#d9ac3c] text-[#d9ac3c] font-bold text-xs hover:bg-[#d9ac3c] hover:text-black flex items-center justify-center gap-1.5 shadow-md cursor-pointer"
                      title="Colar semana copiada como nova ao final"
                    >
                      📋 Colar Semana ({copiedWeekData.ph})
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Compact Delivery Strip + Expandable Details & Backup Drawer */}
            {!readOnly && student.weeks.length > 0 && (() => {
              const lastDelivery = student.lastWorkoutDelivery;
              const totalWeeksCount = student.weeks.length;
              const publishedIndices = student.weeks
                .map((w, idx) => (w.pub ? idx : -1))
                .filter((idx) => idx >= 0);
              const publishedCount = publishedIndices.length;
              const unpublishedCount = totalWeeksCount - publishedCount;
              const hasUnpublished = unpublishedCount > 0;
              const hasMixedDrafts = publishedCount > 0 && unpublishedCount > 0;
              const hasCoachEditsAfterDelivery = Boolean(
                student.lastWorkoutEditedAt &&
                  (!lastDelivery?.deliveredAt ||
                    student.lastWorkoutEditedAt > lastDelivery.deliveredAt)
              );
              const needsDelivery = hasUnpublished || hasCoachEditsAfterDelivery || syncStatus.hasPending;
              const isOfflineState = syncStatus.phase === 'offline' || syncStatus.phase === 'quota';
              const studentFirstName = (student.name || 'Aluno').trim().split(' ')[0];

              const effectiveTargetIndices =
                publishedCount === 0 || (hasMixedDrafts && deliveryScope === 'all_with_drafts')
                  ? student.weeks.map((_, idx) => idx)
                  : hasMixedDrafts && deliveryScope === 'published_only'
                  ? publishedIndices
                  : student.weeks.map((_, idx) => idx);

              const primaryButtonLabel = isDelivering
                ? 'Entregando...'
                : publishedCount === 0
                ? `Liberar e Entregar (${totalWeeksCount})`
                : hasMixedDrafts && deliveryScope === 'all_with_drafts'
                ? `Liberar +${unpublishedCount} e Entregar`
                : hasCoachEditsAfterDelivery || syncStatus.hasPending
                ? `Salvar e Entregar (${publishedCount})`
                : 'Reenviar Aviso';

              const directAccessUrl = student.accessToken
                ? buildStudentDirectAccessUrl(student.id, student.accessToken)
                : typeof window !== 'undefined'
                ? window.location.origin
                : '';

              const deliverySummaryText = lastDelivery?.summary
                ? ` (${lastDelivery.summary})`
                : publishedCount > 0
                ? ` (${publishedCount} semana(s) liberada(s))`
                : '';

              const whatsappText = `Olá ${studentFirstName}! Seu treino atualizado no Team John Consultorias já está pronto${deliverySummaryText}. Acesse direto pelo link: ${directAccessUrl}`;
              const whatsappHref = `https://api.whatsapp.com/send?text=${encodeURIComponent(whatsappText)}`;

              const stage1Done = publishedCount > 0;
              const stage2Done =
                !isOfflineState &&
                !hasCoachEditsAfterDelivery &&
                !syncStatus.hasPending &&
                Boolean(lastDelivery?.cloudConfirmedAt);
              const stage3Seen = Boolean(lastDelivery?.studentSeenAt);
              const stage3Received = Boolean(lastDelivery?.studentReceivedAt);

              return (
                <div
                  className={`p-3 rounded-xl border space-y-2.5 ${
                    isOfflineState
                      ? 'bg-[#251710] border-amber-500/50'
                      : needsDelivery
                      ? 'bg-[#21180b] border-[#d9ac3c]/60'
                      : 'bg-[#121c15] border-emerald-500/35'
                  }`}
                >
                  {/* Primary Compact Action Strip */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      {isOfflineState ? (
                        <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
                      ) : needsDelivery ? (
                        <Clock className="w-4 h-4 text-[#d9ac3c] shrink-0" />
                      ) : (
                        <CloudCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-[#f2e8d2] truncate">
                            {isOfflineState
                              ? 'Salvo localmente (sem conexão)'
                              : publishedCount === 0
                              ? `Rascunho (${totalWeeksCount} sem.)`
                              : hasCoachEditsAfterDelivery || syncStatus.hasPending
                              ? 'Alterações pendentes de entrega'
                              : `Atualizado para ${studentFirstName}`}
                          </span>
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-[#150c0c]/80 border border-[#3b1b18] text-[#ab9a86] tabular-nums">
                            {publishedCount}/{totalWeeksCount} liberada{publishedCount === 1 ? '' : 's'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isDelivering}
                        onClick={() => void handleDeliverWorkout(effectiveTargetIndices)}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center gap-1.5 shadow cursor-pointer disabled:opacity-60 whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5 shrink-0" />
                        <span>{primaryButtonLabel}</span>
                      </button>

                      <a
                        href={whatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#13261a] border border-emerald-500/45 hover:border-emerald-400 text-emerald-300 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        title={`Enviar link para ${student.name} via WhatsApp`}
                      >
                        <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                        <span>WhatsApp</span>
                      </a>

                      <button
                        type="button"
                        onClick={() => void handleCopyStudentDirectLink()}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#180e0d] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                        title={`Copiar link de acesso direto ao treino de ${student.name}`}
                      >
                        {copiedStudentLink ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span className="text-emerald-300">Copiado!</span>
                          </>
                        ) : (
                          <>
                            <Link2 className="w-3.5 h-3.5 text-[#d9ac3c] shrink-0" />
                            <span>Link</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowDeliveryDetails((prev) => !prev)}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#180e0d] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#ab9a86] hover:text-[#f2e8d2] text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        <span>{showDeliveryDetails ? 'Ocultar Detalhes' : 'Status & Backup'}</span>
                        {showDeliveryDetails ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Expandable Pipeline + Backup Box */}
                  {showDeliveryDetails && (
                    <div className="pt-2.5 border-t border-[#3b1b18]/80 space-y-2.5 animate-fade-in">
                      {lastDelivery && (
                        <p className="text-[11px] text-[#ab9a86] tabular-nums">
                          Última entrega: <strong className="text-[#f2e8d2]">{lastDelivery.summary}</strong> ({formatDateTimeBR(lastDelivery.deliveredAt)})
                        </p>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div
                          className={`px-3 py-2 rounded-xl border text-[11px] flex items-center gap-2 ${
                            stage1Done
                              ? 'bg-[#152118]/80 border-emerald-500/35 text-emerald-200'
                              : 'bg-[#1a100f] border-[#3b1b18] text-[#ab9a86]'
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                              stage1Done ? 'bg-emerald-500 text-black' : 'bg-[#2b1815] text-[#d9ac3c]'
                            }`}
                          >
                            {stage1Done ? '✓' : '1'}
                          </span>
                          <div className="min-w-0">
                            <span className="block font-bold text-[#f2e8d2]">1. Liberação</span>
                            <span className="block truncate tabular-nums">
                              {stage1Done
                                ? `${publishedCount} semana(s) visível(is)`
                                : 'Em rascunho (oculto ao aluno)'}
                            </span>
                          </div>
                        </div>

                        <div
                          className={`px-3 py-2 rounded-xl border text-[11px] flex items-center gap-2 ${
                            stage2Done
                              ? 'bg-[#152118]/80 border-emerald-500/35 text-emerald-200'
                              : 'bg-[#1a100f] border-[#3b1b18] text-[#ab9a86]'
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                              stage2Done ? 'bg-emerald-500 text-black' : 'bg-[#2b1815] text-[#d9ac3c]'
                            }`}
                          >
                            {stage2Done ? '✓' : '2'}
                          </span>
                          <div className="min-w-0">
                            <span className="block font-bold text-[#f2e8d2]">2. Nuvem</span>
                            <span className="block truncate tabular-nums">
                              {isOfflineState
                                ? 'Aguardando internet'
                                : stage2Done && lastDelivery?.cloudConfirmedAt
                                ? `Confirmado ${formatDateTimeBR(lastDelivery.cloudConfirmedAt)}`
                                : hasCoachEditsAfterDelivery || syncStatus.hasPending
                                ? 'Pendente de envio'
                                : 'Pronto para enviar'}
                            </span>
                          </div>
                        </div>

                        <div
                          className={`px-3 py-2 rounded-xl border text-[11px] flex items-center gap-2 ${
                            stage3Seen
                              ? 'bg-[#152118]/80 border-emerald-500/35 text-emerald-200'
                              : stage3Received
                              ? 'bg-[#101c26]/80 border-sky-500/35 text-sky-200'
                              : 'bg-[#1a100f] border-[#3b1b18] text-[#ab9a86]'
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                              stage3Seen
                                ? 'bg-emerald-500 text-black'
                                : stage3Received
                                ? 'bg-sky-400 text-black'
                                : 'bg-[#2b1815] text-[#d9ac3c]'
                            }`}
                          >
                            {stage3Seen ? '✓' : stage3Received ? '✓' : '3'}
                          </span>
                          <div className="min-w-0">
                            <span className="block font-bold text-[#f2e8d2]">3. App do Aluno</span>
                            <span className="block truncate tabular-nums">
                              {stage3Seen && lastDelivery?.studentSeenAt
                                ? `Visto ${formatDateTimeBR(lastDelivery.studentSeenAt)}`
                                : stage3Received && lastDelivery?.studentReceivedAt
                                ? `Recebido ${formatDateTimeBR(lastDelivery.studentReceivedAt)}`
                                : lastDelivery
                                ? `Aguardando ${studentFirstName} abrir`
                                : 'Ainda não enviado'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {hasMixedDrafts && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-[#ab9a86] font-semibold mr-1">
                            Escopo da entrega:
                          </span>
                          <button
                            type="button"
                            onClick={() => setDeliveryScope('published_only')}
                            className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                              deliveryScope === 'published_only'
                                ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                            }`}
                          >
                            Só liberadas ({publishedCount})
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeliveryScope('all_with_drafts')}
                            className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                              deliveryScope === 'all_with_drafts'
                                ? 'bg-emerald-500 text-black border-emerald-400'
                                : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                            }`}
                          >
                            Liberar +{unpublishedCount} rascunho{unpublishedCount === 1 ? '' : 's'} e entregar ({totalWeeksCount})
                          </button>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isRefreshingStatus}
                          onClick={() => {
                            if (isRefreshingStatus) return;
                            setIsRefreshingStatus(true);
                            void reconnectAndSyncNow((remoteStore) => {
                              onUpdateStore(remoteStore);
                            }, { manual: true })
                              .then((res) => {
                                if (res.ok) {
                                  const activeStore = res.store || store;
                                  const studentCount = (activeStore.students || []).length;
                                  const weekCount = (activeStore.students || []).reduce(
                                    (acc, s) => acc + (s.weeks || []).length,
                                    0
                                  );
                                  appToast(
                                    `Todos os ${studentCount} alunos e ${weekCount} semanas de treinos salvos e sincronizados com o servidor!`,
                                    'success'
                                  );
                                } else {
                                  appToast(
                                    'Sem conexão no momento. Alterações seguem protegidas neste dispositivo.',
                                    'info'
                                  );
                                }
                              })
                              .finally(() => {
                                setIsRefreshingStatus(false);
                              });
                          }}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 text-[#d9ac3c] shrink-0 ${
                              isRefreshingStatus ? 'animate-spin' : ''
                            }`}
                          />
                          <span>Sincronizar Agora</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleExportStudentBackup()}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#d9ac3c] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5 shrink-0" />
                          <span>Exportar Backup</span>
                        </button>

                        <label className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-emerald-400 text-emerald-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap">
                          <Upload className="w-3.5 h-3.5 shrink-0" />
                          <span>Restaurar Backup</span>
                          <input
                            type="file"
                            accept=".json,application/json"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void handleImportStudentBackup(f);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Student Cloud Load Status Banner on Semanas View */}
          {readOnly && (hasUnsyncedStudentLoads || student.lastStudentLoadSyncAt) && (
            <div
              className={`card-viking p-3 flex flex-wrap items-center justify-between gap-2.5 ${
                hasUnsyncedStudentLoads
                  ? 'border-[#d9ac3c]/70 bg-[#23170b]'
                  : 'border-emerald-500/35 bg-[#101c15]'
              }`}
            >
              <div className="flex items-center gap-2 text-xs min-w-0">
                {hasUnsyncedStudentLoads ? (
                  <CloudUpload className="w-4 h-4 text-[#d9ac3c] shrink-0" />
                ) : (
                  <CloudCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                )}
                <div className="min-w-0">
                  <strong className="text-[#f2e8d2] block truncate">
                    {hasUnsyncedStudentLoads
                      ? 'Você tem alterações de carga pendentes para salvar na nuvem'
                      : 'Alterações de cargas salvas na nuvem'}
                  </strong>
                  <span className="text-[11px] text-[#ab9a86]">
                    {hasUnsyncedStudentLoads
                      ? 'Toque no botão ao lado para sincronizar agora com seu treinador.'
                      : student.lastStudentLoadSyncAt
                      ? `Última sincronização confirmada às ${new Date(
                          student.lastStudentLoadSyncAt
                        ).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
                      : 'Seu treinador já visualiza suas cargas atualizadas.'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={isSavingStudentLoads}
                onClick={() => void handleSaveStudentLoadsToCloud()}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold flex items-center gap-1.5 hover:brightness-110 disabled:opacity-60 cursor-pointer shrink-0"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                <span>{isSavingStudentLoads ? 'Salvando...' : 'Salvar Cargas na Nuvem'}</span>
              </button>
            </div>
          )}

          {/* Coach Per-Student Monitoring Strip: Cloud Load Changes + Progression Ideas + Block Fatigue */}
          {!readOnly &&
            (studentProgressionIdeas.length > 0 ||
              (student.loadChangeLogs && student.loadChangeLogs.length > 0) ||
              fatigueOverview.alertBlocksCount > 0) && (
              <div className="card-viking p-3.5 sm:p-4 border-[#d9ac3c]/45 bg-gradient-to-r from-[#1c100f] via-[#150c0c] to-[#120a09] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <Sparkles className="w-4 h-4 text-[#d9ac3c] shrink-0" />
                    <h4 className="font-cinzel text-sm sm:text-base font-bold text-[#d9ac3c]">
                      Monitor de Progressão, Cargas na Nuvem &amp; Fadiga
                    </h4>
                    {unreadLoadChangeCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-[10px] font-black text-emerald-300 tabular-nums">
                        {unreadLoadChangeCount} carga(s) salva(s)
                      </span>
                    )}
                    {studentProgressionIdeas.length > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-[#d9ac3c]/15 border border-[#d9ac3c]/50 text-[10px] font-bold text-[#e8c056] tabular-nums">
                        {studentProgressionIdeas.length} ideia(s)
                      </span>
                    )}
                    {fatigueOverview.alertBlocksCount > 0 && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                          fatigueOverview.criticalBlocksCount > 0
                            ? 'bg-[#c0261c]/25 border border-[#c0261c] text-red-200'
                            : 'bg-amber-500/20 border border-amber-400/60 text-amber-200'
                        }`}
                      >
                        ⚠️ {fatigueOverview.alertBlocksCount} bloco(s) em fadiga
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCoachMonitorPanel((prev) => !prev)}
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>{showCoachMonitorPanel ? 'Recolher' : 'Abrir Monitor'}</span>
                    {showCoachMonitorPanel ? (
                      <ChevronUp className="w-3.5 h-3.5 text-[#d9ac3c]" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-[#d9ac3c]" />
                    )}
                  </button>
                </div>

                {showCoachMonitorPanel && (
                  <div className="space-y-3 pt-2 border-t border-[#3b1b18]">
                    {/* Recent cloud-saved load alterations by this student */}
                    {student.loadChangeLogs && student.loadChangeLogs.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                            <CloudCheck className="w-3.5 h-3.5" />
                            <span>Alterações de Carga Salvas na Nuvem pelo Aluno</span>
                          </span>
                          {unreadLoadChangeCount > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                const committed = markStudentLoadChangesSeen(student.id);
                                onUpdateStore(committed);
                                appToast('Alterações de carga marcadas como revisadas.', 'success');
                              }}
                              className="text-[11px] font-semibold text-[#d9ac3c] hover:underline cursor-pointer"
                            >
                              Marcar todas como revisadas
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {student.loadChangeLogs.slice(0, 4).map((lc) => {
                            const delta = Math.round((lc.newLoadKg - lc.previousLoadKg) * 10) / 10;
                            return (
                              <div
                                key={lc.id}
                                className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                                  !lc.seenByCoach
                                    ? 'bg-[#122019] border-emerald-500/45'
                                    : 'bg-[#180f0e] border-[#3b1b18]'
                                }`}
                              >
                                <div className="min-w-0">
                                  <strong className="text-[#f2e8d2] block truncate">
                                    {lc.exerciseName}
                                  </strong>
                                  <span className="text-[11px] text-[#ab9a86] tabular-nums block">
                                    S{lc.weekIndex + 1} · Treino {lc.tab}
                                    {lc.sets && lc.reps ? ` · ${lc.sets}×${lc.reps}` : ''}
                                    {lc.avgRpe ? ` · RPE ${lc.avgRpe}` : ''}
                                  </span>
                                </div>
                                <div className="text-right shrink-0 tabular-nums">
                                  <div className="font-bold text-[#d9ac3c]">
                                    {lc.previousLoadKg > 0 && lc.previousLoadKg !== lc.newLoadKg
                                      ? `${lc.previousLoadKg} → ${lc.newLoadKg} kg`
                                      : `${lc.newLoadKg} kg`}
                                  </div>
                                  <div className="text-[10px] flex items-center justify-end gap-1">
                                    {delta !== 0 && (
                                      <span
                                        className={`font-bold ${
                                          delta > 0 ? 'text-emerald-400' : 'text-red-400'
                                        }`}
                                      >
                                        {delta > 0 ? `+${delta} kg` : `${delta} kg`}
                                      </span>
                                    )}
                                    <span className="text-[#ab9a86]">
                                      · {formatDateBR(lc.updatedAt.slice(0, 10))}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Smart Progression Ideas for this student */}
                    {studentProgressionIdeas.length > 0 && (
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#d9ac3c] block">
                          Ideias Sugeridas de Progressão (Carga, Reps, Séries, Técnica &amp; Deload)
                        </span>
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
                          {studentProgressionIdeas.slice(0, 6).map((idea) => {
                            const catMeta = PROGRESSION_CATEGORY_META[idea.category];
                            return (
                              <div
                                key={idea.id}
                                className="p-3 rounded-xl bg-[#160d0c] border border-[#3b1b18] space-y-2"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <div className="min-w-0">
                                    <strong className="text-xs sm:text-sm text-[#f2e8d2] truncate block">
                                      {idea.exerciseName}
                                    </strong>
                                    <span className="text-[10px] text-[#ab9a86] tabular-nums">
                                      S{idea.weekIndex + 1} · Treino {idea.tab} · Atual: {idea.currentLoadKg} kg ({idea.currentSets}×{idea.currentReps})
                                      {idea.avgRpe ? ` · RPE ${idea.avgRpe}` : ''}
                                    </span>
                                  </div>
                                  <span
                                    className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${catMeta.badgeBg} ${catMeta.badgeBorder} ${catMeta.textColor}`}
                                  >
                                    {catMeta.shortLabel}
                                  </span>
                                </div>
                                <p className="text-xs font-bold text-[#f2e8d2]">{idea.headline}</p>
                                <p className="text-[11px] text-[#ab9a86] leading-relaxed">
                                  {idea.rationale}
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => handleQuickSendProgressionIdea(idea, false)}
                                    className="min-h-[34px] px-3 py-1 rounded-lg bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-[11px] font-bold flex items-center gap-1 hover:brightness-110 cursor-pointer"
                                  >
                                    <Send className="w-3 h-3" />
                                    <span>Enviar Ideia ao Aluno</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleQuickSendProgressionIdea(idea, true)}
                                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#d9ac3c]/50 text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black text-[11px] font-bold cursor-pointer transition-colors"
                                  >
                                    Aplicar na Semana
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActiveWeekIndex(idea.weekIndex);
                                      setActiveTab(idea.tab);
                                    }}
                                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#1a100e] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] text-[11px] font-semibold cursor-pointer"
                                  >
                                    Abrir
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

          {displayedWeekEntries.length === 0 && (
            <div className="card-viking p-6 sm:p-8 text-center space-y-3 border-dashed">
              <p className="text-xs sm:text-sm text-[#ab9a86]">
                {readOnly
                  ? 'Nenhuma semana publicada ainda pelo treinador.'
                  : 'Nenhuma semana prescrita ainda para este aluno.'}
              </p>
              {!readOnly && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowApplyTemplateModal(true)}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Layers className="w-4 h-4" />
                    <span>Aplicar Modelo Pronto</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleAddWeek}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-[#d9ac3c]" />
                    <span>Criar Semana do Zero</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Responsive Grid of Viking Parchment Workout Folders ("Pastas Pergaminho Viking") */}
          {displayedWeekEntries.length > 0 && (
            <>
            <p className="text-[11px] sm:text-xs text-[#ab9a86]">
              Selecione uma semana para ver os treinos. Apenas uma semana fica aberta por vez.
            </p>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
              {visibleWeekEntries.map(({ w, originalIndex }, i) => {
                const isPrevCycle = i > 0 && visibleWeekEntries[i - 1].w.cy !== w.cy;
                const weekDivMeta = w.division ? getDivisionMeta(w.division) : null;
                const wkPct = getWeekPctMetrics(w);
                const weekFatigue = fatigueOverview.weeksByIndex[originalIndex];
                const blockFatigue = fatigueOverview.blockByWeekIndex[originalIndex];
                const isFirstWeekOfBlock =
                  i === 0 ||
                  fatigueOverview.blockByWeekIndex[visibleWeekEntries[i - 1].originalIndex]
                    ?.blockId !== blockFatigue?.blockId;
                const totalExercisesInWeek = w.ex.length;
                const completedTabsCount = w.tr.filter((L) => Boolean(w.completedTabs?.includes(L))).length;
                const isWorkoutWeekExpanded = expandedWorkoutWeekIndex === originalIndex;
                const studentWorkoutTabs = w.tr.filter((L) => canStudentOpenWorkoutTab(w, L));
                const selectedStudentWorkoutTab = studentWorkoutTabs.includes(
                  studentWorkoutSelections[originalIndex]
                )
                  ? studentWorkoutSelections[originalIndex]
                  : studentWorkoutTabs.find((L) => !w.completedTabs?.includes(L)) ||
                    studentWorkoutTabs[0] ||
                    '';

                return (
                  <React.Fragment key={originalIndex}>
                    {((w.cy && (i === 0 || isPrevCycle)) ||
                      (isFirstWeekOfBlock && blockFatigue && blockFatigue.level !== 'ok')) && (
                      <div className="lg:col-span-2 space-y-2 pt-2">
                        {w.cy && (i === 0 || isPrevCycle) && (
                          <div className="flex items-center gap-3">
                            <h3 className="font-cinzel text-sm sm:text-base font-bold text-[#d9ac3c] whitespace-nowrap">
                              {w.cy}
                            </h3>
                            <div className="h-px flex-1 bg-[#3b1b18]" />
                          </div>
                        )}
                        {isFirstWeekOfBlock && blockFatigue && blockFatigue.level !== 'ok' && (
                          <div
                            role="alert"
                            className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                              blockFatigue.level === 'critico'
                                ? 'bg-gradient-to-r from-[#2c0c0b] to-[#1a0909] border-[#c0261c]/80 text-red-100'
                                : 'bg-gradient-to-r from-amber-950/50 to-[#1a110a] border-amber-500/55 text-amber-100'
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <div
                                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                                  blockFatigue.level === 'critico'
                                    ? 'bg-[#c0261c]/25 border border-[#c0261c] text-red-300'
                                    : 'bg-amber-500/20 border border-amber-400/60 text-amber-300'
                                }`}
                              >
                                {blockFatigue.level === 'critico' ? (
                                  <ShieldAlert className="w-4 h-4" />
                                ) : (
                                  <AlertTriangle className="w-4 h-4" />
                                )}
                              </div>
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <strong className="text-xs sm:text-sm font-bold">
                                    {blockFatigue.headline}
                                  </strong>
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-black uppercase tabular-nums ${
                                      blockFatigue.level === 'critico'
                                        ? 'bg-[#c0261c] text-white'
                                        : 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                                    }`}
                                  >
                                    {blockFatigue.level === 'critico'
                                      ? 'Risco de Ceder'
                                      : 'Atenção Fadiga'}{' '}
                                    · {blockFatigue.score}/100
                                  </span>
                                </div>
                                <p className="text-[11px] opacity-90 leading-relaxed">
                                  {readOnly
                                    ? blockFatigue.studentGuidance
                                    : blockFatigue.coachAction}
                                </p>
                                {blockFatigue.reasons.length > 0 && (
                                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                                    {blockFatigue.reasons.map((r, rIdx) => (
                                      <span
                                        key={rIdx}
                                        className="px-2 py-0.5 rounded-md bg-black/30 border border-white/10 text-[10px] font-semibold"
                                      >
                                        {r}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Viking Parchment Folder Card */}
                    <div
                      className="viking-folder-wrapper group"
                    >
                      {/* Folder Top Tab Row */}
                      <div className="flex flex-wrap items-center justify-between gap-1 pr-1">
                        <div className="viking-folder-tab max-w-full min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedWorkoutWeekIndex((previous) =>
                                previous === originalIndex ? null : originalIndex
                              )
                            }
                            aria-expanded={isWorkoutWeekExpanded}
                            aria-controls={`workout-week-${originalIndex}`}
                            className="inline-flex min-w-0 items-center gap-2 text-left cursor-pointer"
                          >
                            <FolderOpen className="w-4 h-4 text-[#e8c056] shrink-0" />
                            <b className="font-cinzel text-sm sm:text-base text-[#f5ebd3] truncate">
                              Semana {originalIndex + 1}
                            </b>
                            {w.fin && (
                              <span className="text-[10px] font-bold text-emerald-300 whitespace-nowrap shrink-0">
                                · Concluída
                              </span>
                            )}
                            {isWorkoutWeekExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5 text-[#d9ac3c] shrink-0" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-[#d9ac3c] shrink-0" />
                            )}
                          </button>
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handlePublishWeek(originalIndex, !w.pub);
                              }}
                              className={`min-h-[24px] px-2 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                                w.pub
                                  ? 'bg-[#3d2c0f] border-[#d9ac3c]/70 text-[#f0cb68]'
                                  : 'bg-[#1a100d] border-[#4d3321] text-[#c7b59a] hover:border-[#d9ac3c] hover:text-[#f5ebd3]'
                              }`}
                              title={
                                w.pub
                                  ? 'Toque para voltar para rascunho'
                                  : 'Toque para publicar para o aluno'
                              }
                            >
                              {w.pub ? 'Publicado' : 'Rascunho'}
                            </button>
                          )}
                        </div>

                        {/* Intensity & RPE Wax-Seal Stamp */}
                        <div className="ml-auto pb-1.5 flex items-center gap-2 text-[10px] sm:text-[11px] text-[#d8c6a6] tabular-nums shrink-0 whitespace-nowrap">
                          {weekFatigue && weekFatigue.level !== 'ok' && (
                            <span
                              title={weekFatigue.headline}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-black ${
                                weekFatigue.level === 'critico'
                                  ? 'bg-[#c0261c]/25 border-[#c0261c] text-red-200'
                                  : 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                              }`}
                            >
                              <AlertTriangle className="w-3 h-3" />
                              <span>{weekFatigue.level === 'critico' ? 'Fadiga Alta' : 'Fadiga'}</span>
                            </span>
                          )}
                          <span className="font-bold text-[#e8c056]">{wkPct.effectivePct}% 1RM</span>
                          <span aria-hidden="true" className="text-[#694c31]">·</span>
                          <span>RPE {w.r}</span>
                        </div>
                      </div>

                      {/* Aged Parchment Folder Body */}
                      <div
                        id={`workout-week-${originalIndex}`}
                        className={`viking-parchment-folder p-3 sm:p-4 pt-4 flex flex-col justify-between gap-3.5 flex-1 ${
                          isWorkoutWeekExpanded ? '' : 'hidden'
                        }`}
                      >
                        {/* Corner Viking Bracket Accents (Decorative SVG) */}
                        <svg
                          aria-hidden="true"
                          className="pointer-events-none absolute top-2 right-2.5 w-4 h-4 text-[#d9ac3c]/40"
                          viewBox="0 0 16 16"
                          fill="none"
                        >
                          <path d="M4 2H14V12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
                        </svg>
                        <svg
                          aria-hidden="true"
                          className="pointer-events-none absolute bottom-2 left-2.5 w-4 h-4 text-[#d9ac3c]/30"
                          viewBox="0 0 16 16"
                          fill="none"
                        >
                          <path d="M12 14H2V4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
                        </svg>

                        {/* Folder Subheader: Phase, Division & Summary */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#d9ac3c]/20">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            {!readOnly ? (
                              <div
                                className="relative inline-flex items-center"
                                onClick={(e) => e.stopPropagation()}
                                onMouseDown={(e) => e.stopPropagation()}
                              >
                                <select
                                  value={w.ph}
                                  onChange={(e) =>
                                    handleChangeWeekPhase(originalIndex, e.target.value as PhaseType)
                                  }
                                  aria-label={`Trocar fase da Semana ${originalIndex + 1}`}
                                  className="appearance-none min-h-[28px] pl-2.5 pr-6 py-0.5 rounded-lg text-[11px] font-bold border cursor-pointer focus:outline-none transition-colors"
                                  style={{
                                    backgroundColor: (PHASE_COLORS[w.ph] || '#d9ac3c') + '20',
                                    color: PHASE_COLORS[w.ph] || '#e8c056',
                                    borderColor: (PHASE_COLORS[w.ph] || '#d9ac3c') + '77',
                                  }}
                                >
                                  {PHASE_OPTIONS.map((ph) => (
                                    <option
                                      key={ph}
                                      value={ph}
                                      className="bg-[#1b120c] text-[#f5ebd3]"
                                    >
                                      {ph}
                                    </option>
                                  ))}
                                </select>
                                <ChevronDown
                                  className="w-3 h-3 pointer-events-none absolute right-2"
                                  style={{ color: PHASE_COLORS[w.ph] || '#e8c056' }}
                                />
                              </div>
                            ) : (
                              <span
                                className="text-xs font-bold tracking-wide"
                                style={{ color: PHASE_COLORS[w.ph] || '#e8c056' }}
                              >
                                {w.ph}
                              </span>
                            )}

                            {weekDivMeta && (
                              <>
                                <span aria-hidden="true" className="text-[#6e5034]">·</span>
                                <span
                                  style={{ color: weekDivMeta.color }}
                                  className="text-[11px] font-semibold"
                                >
                                  {weekDivMeta.badge}
                                </span>
                              </>
                            )}
                          </div>

                          <div className="text-[11px] text-[#cbb899] tabular-nums whitespace-nowrap">
                            {completedTabsCount}/{w.tr.length} treinos · {totalExercisesInWeek} ex
                          </div>
                        </div>

                        {/* Per-Week Fatigue Warning inside Expanded Folder */}
                        {weekFatigue && weekFatigue.level !== 'ok' && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className={`p-2.5 rounded-xl border text-[11px] flex items-start gap-2 ${
                              weekFatigue.level === 'critico'
                                ? 'bg-[#2a0c0b]/90 border-[#c0261c]/70 text-red-100'
                                : 'bg-amber-950/45 border-amber-500/50 text-amber-100'
                            }`}
                          >
                            <AlertTriangle
                              className={`w-4 h-4 shrink-0 mt-0.5 ${
                                weekFatigue.level === 'critico' ? 'text-red-300' : 'text-amber-300'
                              }`}
                            />
                            <div className="space-y-0.5 min-w-0">
                              <strong className="font-bold block">{weekFatigue.headline}</strong>
                              <span className="block opacity-90 leading-snug">
                                {readOnly ? weekFatigue.studentGuidance : weekFatigue.coachAction}
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Workout Parchment Scrolls Inside the Folder */}
                        <div
                          className="space-y-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center justify-between text-[11px] text-[#bca787]">
                            <span className="font-medium">
                              {readOnly ? 'Escolha qual treino começar' : 'Pergaminhos de treino na pasta'}
                            </span>
                            {!readOnly && (
                              <span className="text-[10px] text-[#d9ac3c]/85">Toque para abrir direto</span>
                            )}
                          </div>

                          {readOnly ? (
                            <div className="flex flex-col sm:flex-row gap-2">
                              <select
                                value={selectedStudentWorkoutTab}
                                onChange={(e) =>
                                  setStudentWorkoutSelections((current) => ({
                                    ...current,
                                    [originalIndex]: e.target.value,
                                  }))
                                }
                                aria-label={`Escolher treino da Semana ${originalIndex + 1}`}
                                className="min-h-[44px] flex-1 px-3 py-2 rounded-xl bg-[#22180f] border border-[#d9ac3c]/50 text-[#f5ebd3] text-xs font-semibold focus:outline-none focus:border-[#e8c056]"
                              >
                                {studentWorkoutTabs.map((L) => {
                                  const exCount = w.ex.filter((x) => x.d === L).length;
                                  const isTabDone = Boolean(w.completedTabs?.includes(L));
                                  return (
                                    <option key={L} value={L} className="bg-[#1b120c] text-[#f5ebd3]">
                                      Treino {L} · {exCount} {exCount === 1 ? 'exercício' : 'exercícios'}
                                      {isTabDone ? ' · Concluído' : ''}
                                    </option>
                                  );
                                })}
                              </select>
                              <button
                                type="button"
                                disabled={!selectedStudentWorkoutTab}
                                onClick={() => {
                                  if (!selectedStudentWorkoutTab) return;
                                  setActiveWeekIndex(originalIndex);
                                  setActiveTab(selectedStudentWorkoutTab);
                                }}
                                className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                <Play className="w-3.5 h-3.5" />
                                Iniciar Treino {selectedStudentWorkoutTab}
                              </button>
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              {w.tr.map((L) => {
                                const isTabDone = Boolean(w.completedTabs?.includes(L));
                                const exCount = w.ex.filter((x) => x.d === L).length;
                                return (
                                  <button
                                    key={L}
                                    type="button"
                                    onClick={() => {
                                      setActiveWeekIndex(originalIndex);
                                      setActiveTab(L);
                                    }}
                                    className={`min-h-[44px] px-2.5 py-2 rounded-xl text-left flex items-center justify-between gap-1.5 cursor-pointer ${
                                      isTabDone
                                        ? 'viking-parchment-scroll-done text-emerald-100'
                                        : 'viking-parchment-scroll text-[#f5ebd3]'
                                    }`}
                                    title={`Abrir Treino ${L} da Semana ${originalIndex + 1}`}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <ScrollText
                                        className={`w-3.5 h-3.5 shrink-0 ${
                                          isTabDone ? 'text-emerald-300' : 'text-[#e8c056]'
                                        }`}
                                      />
                                      <div className="min-w-0">
                                        <span className="font-cinzel text-xs font-bold block leading-tight truncate">
                                          Treino {L}
                                        </span>
                                        <span className="text-[10px] text-[#cbb899] tabular-nums block leading-tight">
                                          {exCount} {exCount === 1 ? 'exercício' : 'exercícios'}
                                        </span>
                                      </div>
                                    </div>
                                    {isTabDone ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                                    ) : (
                                      <ChevronRight className="w-3.5 h-3.5 text-[#d9ac3c]/75 shrink-0" />
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Folder Action Footer */}
                        <div
                          className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#d9ac3c]/20"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center gap-1 flex-wrap">
                            <button
                              type="button"
                              onClick={() =>
                                setExportModalConfig({
                                  scope: 'week',
                                  weekIndex: originalIndex,
                                })
                              }
                              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#1c130c] border border-[#523922] text-[#e8c056] hover:border-[#e8c056] text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              title="Exportar semana em Imagem ou PDF"
                            >
                              <Share2 className="w-3 h-3" />
                              <span>PDF</span>
                            </button>
                            {!readOnly && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOpenShareWeek(originalIndex)}
                                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#1c130c] border border-[#523922] text-[#e8c056] hover:border-[#e8c056] text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                  title="Repassar esta semana para outros alunos"
                                >
                                  <Users className="w-3 h-3" />
                                  <span>Repassar</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleCopyWeek(w)}
                                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#1c130c] border border-[#523922] text-[#cbb899] hover:text-[#e8c056] hover:border-[#e8c056] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                                  title="Copiar estrutura desta semana"
                                >
                                  Copiar
                                </button>
                                {copiedWeekData && (
                                  <button
                                    type="button"
                                    onClick={() => handlePasteWeekReplace(originalIndex)}
                                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#2a1d10] border border-[#d9ac3c] text-[#e8c056] hover:bg-[#d9ac3c] hover:text-[#17130a] text-[11px] font-bold cursor-pointer whitespace-nowrap"
                                    title="Colar semana copiada substituindo esta"
                                  >
                                    Colar
                                  </button>
                                )}
                                {canManageWorkoutTrash && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteWeek(originalIndex)}
                                    className="min-h-[34px] px-2 py-1 text-[#e05246] hover:bg-[#c0261c]/20 rounded-lg cursor-pointer"
                                    title="Mover semana para a lixeira"
                                    aria-label={`Mover Semana ${originalIndex + 1} para a lixeira`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setActiveWeekIndex(originalIndex);
                              setActiveTab(getDefaultTabForWeek(w));
                            }}
                            className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center gap-1.5 cursor-pointer ml-auto shadow-sm whitespace-nowrap shrink-0"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            <span>{!readOnly ? 'Abrir Pasta' : 'Abrir Treinos'}</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Compact Per-Week Log Strip */}
                        {(w.firstPublishedAt || w.pub || w.firstDeliveredAt || (w.activityLog && w.activityLog.length > 0)) && (() => {
                          const firstPub = w.firstPublishedAt || w.pub;
                          const logEntries = w.activityLog || [];
                          const isLogExpanded = Boolean(expandedLogWeeks[originalIndex]);
                          return (
                            <div
                              className="pt-2 border-t border-[#d9ac3c]/15 space-y-1.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[#bca787] tabular-nums">
                                  {firstPub && (
                                    <span className="inline-flex items-center gap-1">
                                      <History className="w-3 h-3 text-[#e8c056]" />
                                      <span>
                                        Pub: <strong className="text-[#f5ebd3]">{formatDateTimeBR(firstPub)}</strong>
                                      </span>
                                    </span>
                                  )}
                                  {w.firstDeliveredAt && (
                                    <span className="inline-flex items-center gap-1">
                                      <CloudCheck className="w-3 h-3 text-emerald-400" />
                                      <span>
                                        Ent: <strong className="text-emerald-300">{formatDateTimeBR(w.firstDeliveredAt)}</strong>
                                      </span>
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5">
                                  {!readOnly && (
                                    <button
                                      type="button"
                                      disabled={isDelivering}
                                      onClick={() => void handleDeliverWorkout([originalIndex])}
                                      className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/45 text-emerald-300 hover:bg-emerald-500/25 text-[10px] font-bold cursor-pointer"
                                      title="Salvar e entregar esta semana específica ao aluno"
                                    >
                                      Entregar
                                    </button>
                                  )}
                                  {logEntries.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedLogWeeks((prev) => ({
                                          ...prev,
                                          [originalIndex]: !prev[originalIndex],
                                        }))
                                      }
                                      className="px-2 py-0.5 rounded-md bg-[#18100a] border border-[#4a3320] hover:border-[#d9ac3c] text-[10px] font-semibold text-[#cbb899] hover:text-[#e8c056] flex items-center gap-1 cursor-pointer"
                                    >
                                      <span>Log ({logEntries.length})</span>
                                      {isLogExpanded ? (
                                        <ChevronUp className="w-3 h-3" />
                                      ) : (
                                        <ChevronDown className="w-3 h-3" />
                                      )}
                                    </button>
                                  )}
                                </div>
                              </div>

                              {isLogExpanded && logEntries.length > 0 && (
                                <div className="p-2 rounded-xl bg-[#140d08] border border-[#4a3320] space-y-1">
                                  {logEntries.map((ev) => (
                                    <div
                                      key={ev.id}
                                      className="flex flex-wrap items-center justify-between gap-2 text-[10px] tabular-nums"
                                    >
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <span
                                          className={`font-bold ${
                                            ev.actorRole === 'a' ? 'text-sky-300' : 'text-[#e8c056]'
                                          }`}
                                        >
                                          {ev.actorRole === 'a' ? 'Aluno' : 'Treinador'}
                                        </span>
                                        <span aria-hidden="true" className="text-[#5e4228]">·</span>
                                        <span className="text-[#f5ebd3] truncate">{ev.label}</span>
                                      </div>
                                      <span className="text-[10px] text-[#bca787] shrink-0">
                                        {formatDateTimeSecondsBR(ev.timestamp)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  </React.Fragment>
                );
              })}
            </div>
            </>
          )}
        </div>
      )}

      {/* Cycle Creator Modal */}
      {!readOnly && showCycleModal && (
        <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-[#3b1b18]">
              <h2 className="font-cinzel text-lg font-bold text-[#d9ac3c]">
                Novo Ciclo de Periodização
              </h2>
              <button type="button" onClick={() => setShowCycleModal(false)} className="text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddCustomCycle} className="space-y-4">
              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Nome do Ciclo</label>
                <input
                  type="text"
                  value={cycleName}
                  onChange={(e) => setCycleName(e.target.value)}
                  placeholder="Ex: Ciclo 1 - Hipertrofia"
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2]"
                />
              </div>

              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Objetivo do Ciclo</label>
                <select
                  value={cycleObjective}
                  onChange={(e) => setCycleObjective(e.target.value as 'b' | 'f' | 'p')}
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2]"
                >
                  <option value="b">Base / Hipertrofia (65% → 75%)</option>
                  <option value="f">Força Geral (75% → 90%)</option>
                  <option value="p">Pico para Competição (80% → 97%)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">
                  Divisão de Powerlifting do Ciclo
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {POWERLIFTING_DIVISIONS.map((div) => {
                    const selected = cycleDivision === div.id;
                    return (
                      <button
                        key={div.id}
                        type="button"
                        onClick={() => setCycleDivision(div.id)}
                        style={selected ? { borderColor: div.color, color: div.color } : undefined}
                        className={`px-2 py-2 rounded-xl border text-[11px] font-bold text-center cursor-pointer transition-colors ${
                          selected
                            ? `${div.badgeBg}`
                            : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                        }`}
                      >
                        {div.shortLabel}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] text-[#ab9a86] mt-1">
                  {getDivisionMeta(cycleDivision).description}
                </p>
              </div>

              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">
                  Quantidade de Semanas
                </label>
                <select
                  value={cycleWeeksCount}
                  onChange={(e) => setCycleWeeksCount(+e.target.value)}
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2]"
                >
                  {[4, 6, 8, 10, 12].map((num) => (
                    <option key={num} value={num}>
                      {num} semanas
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCycleModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold text-sm cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 cursor-pointer"
                >
                  Adicionar ao Final
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Competition Creator / Editor Modal */}
      {showCompModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-[#3b1b18]">
              <h2 className="font-cinzel text-lg font-bold text-[#d9ac3c]">
                {editingCompId ? 'Editar Evento' : 'Novo Evento'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setShowCompModal(false);
                  setEditingCompId(null);
                }}
                className="text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCompetition} className="space-y-4">
              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Nome</label>
                <input
                  type="text"
                  value={compName}
                  onChange={(e) => setCompName(e.target.value)}
                  placeholder="Ex: Campeonato Brasileiro de Powerlifting"
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Data</label>
                <input
                  type="date"
                  value={compDate}
                  onChange={(e) => setCompDate(e.target.value)}
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">
                  Local (opcional)
                </label>
                <input
                  type="text"
                  value={compLocation}
                  onChange={(e) => setCompLocation(e.target.value)}
                  placeholder="Ex: São Paulo - SP"
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2]"
                />
              </div>

              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#211312] border border-[#3b1b18] text-xs text-[#f2e8d2] cursor-pointer">
                <input
                  type="checkbox"
                  checked={compIsMaxTest}
                  onChange={(e) => setCompIsMaxTest(e.target.checked)}
                  className="w-4 h-4 accent-[#d9ac3c] cursor-pointer"
                />
                <span>Marcar como dia de teste máximo</span>
              </label>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowCompModal(false);
                    setEditingCompId(null);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold text-sm cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 cursor-pointer"
                >
                  {editingCompId ? 'Atualizar' : 'Salvar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
        </>
      )}

      {/* Workout Sheet Drawer Modal (or Inline Student Home Card) */}
      {activeWeekIndex !== null && activeWeek && (() => {
        const tabExercises = activeWeek.ex.filter((ex) => ex.d === activeTab);
        let tabTotalSets = 0;
        let tabDoneSets = 0;
        let tabCompletedExercises = 0;
        tabExercises.forEach((ex) => {
          const total = getExerciseSetsCount(ex, store.lib);
          const dn = ex.dn || {};
          const done = Object.keys(dn).filter((k) => k.startsWith('s') && dn[k]).length;
          tabTotalSets += total;
          tabDoneSets += Math.min(total, done);
          if (total > 0 && done >= total) tabCompletedExercises++;
        });
        const tabProgressPct =
          tabTotalSets > 0 ? Math.min(100, Math.round((tabDoneSets / tabTotalSets) * 100)) : 0;

        const workoutSheetContent = (
        <div
          className={
            studentHomeEmbedded
              ? 'w-full'
              : 'fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4 md:p-6 lg:p-8'
          }
        >
          <div
            className={
              studentHomeEmbedded
                ? 'card-viking border-[#d9ac3c]/60 rounded-2xl w-full flex flex-col shadow-xl overflow-hidden'
                : 'bg-[#150c0c] border-0 sm:border border-[#d9ac3c]/80 rounded-none sm:rounded-2xl w-full sm:max-w-2xl md:max-w-4xl lg:max-w-5xl xl:max-w-6xl mx-auto h-[100dvh] sm:h-[90dvh] md:h-[88dvh] sm:max-h-[860px] flex flex-col shadow-2xl overflow-hidden animate-slide-up'
            }
          >
            {/* Sheet Header with Live Session Progress */}
            <div className="shrink-0 border-b border-[#3b1b18] bg-[#211312]">
              <div
                className={
                  studentHomeEmbedded
                    ? 'flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 sm:px-5 sm:py-3'
                    : isSimplifiedStudentPresentation
                    ? 'relative flex flex-col items-center text-center lg:flex-row lg:items-center lg:justify-between gap-2 sm:gap-3 px-3.5 pt-[max(0.625rem,env(safe-area-inset-top))] pb-2.5 sm:px-5 sm:py-3.5 lg:px-6'
                    : 'flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 sm:gap-3 px-3.5 pt-[max(0.625rem,env(safe-area-inset-top))] pb-2.5 sm:px-5 sm:py-3.5 lg:px-6'
                }
              >
                <div
                  className={
                    isSimplifiedStudentPresentation
                      ? 'min-w-0 w-full flex-1 text-center lg:text-left'
                      : 'min-w-0 flex-1'
                  }
                >
                  <div
                    className={
                      studentHomeEmbedded
                        ? 'flex items-start justify-between gap-2'
                        : 'flex items-center justify-between gap-2'
                    }
                  >
                    {!studentHomeEmbedded && isSimplifiedStudentPresentation && (
                      <span className="sm:hidden w-10 shrink-0" aria-hidden="true" />
                    )}
                    <div
                      className={
                        studentHomeEmbedded
                          ? 'flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0 flex-1'
                          : isSimplifiedStudentPresentation
                          ? 'flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 min-w-0 flex-1'
                          : 'flex flex-wrap items-center justify-center sm:justify-start gap-1.5 sm:gap-2 min-w-0 flex-1 rounded-xl border border-[#d9ac3c]/45 bg-[#150c0c] px-2.5 py-1.5 shadow-sm sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none'
                      }
                    >
                      <h2
                        className={`font-cinzel font-bold text-[#d9ac3c] truncate ${
                          isSimplifiedStudentPresentation
                            ? 'text-base sm:text-xl px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full bg-[#150c0c] border border-[#d9ac3c]/50'
                            : studentHomeEmbedded
                            ? 'text-base md:text-lg'
                            : 'text-base md:text-lg px-2.5 py-0.5 rounded-full bg-[#211312] border border-[#d9ac3c]/40 sm:px-0 sm:py-0 sm:rounded-none sm:bg-transparent sm:border-0'
                        }`}
                      >
                        Semana {activeWeekIndex + 1}
                      </h2>
                      {!readOnly ? (
                        <div className="relative inline-flex items-center">
                          <select
                            value={activeWeek.ph}
                            onChange={(e) =>
                              handleChangeWeekPhase(activeWeekIndex, e.target.value as PhaseType)
                            }
                            aria-label="Fase da semana"
                            title="Trocar a fase desta semana"
                            className="appearance-none pl-2.5 pr-6 py-0.5 rounded-full border text-[11px] font-bold focus:outline-none cursor-pointer transition-colors"
                            style={{
                              backgroundColor: (PHASE_COLORS[activeWeek.ph] || '#d9ac3c') + '22',
                              color: PHASE_COLORS[activeWeek.ph] || '#d9ac3c',
                              borderColor: (PHASE_COLORS[activeWeek.ph] || '#d9ac3c') + '88',
                            }}
                          >
                            {PHASE_OPTIONS.map((ph) => (
                              <option
                                key={ph}
                                value={ph}
                                className="bg-[#150c0c] text-[#f2e8d2]"
                              >
                                {ph}
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            className="w-3 h-3 pointer-events-none absolute right-2"
                            style={{ color: PHASE_COLORS[activeWeek.ph] || '#d9ac3c' }}
                          />
                        </div>
                      ) : (
                        <span
                          className={`rounded-full border font-bold ${
                            studentHomeEmbedded
                              ? 'px-2 py-0.5 text-[11px]'
                              : 'px-2 py-0.5 text-[11px] sm:px-2.5 sm:py-1 sm:text-xs'
                          }`}
                          style={{
                            backgroundColor: (PHASE_COLORS[activeWeek.ph] || '#d9ac3c') + '22',
                            color: PHASE_COLORS[activeWeek.ph] || '#d9ac3c',
                            borderColor: (PHASE_COLORS[activeWeek.ph] || '#d9ac3c') + '66',
                          }}
                        >
                          {activeWeek.ph}
                        </span>
                      )}
                      {(!studentHomeEmbedded || isEmbeddedWorkoutExpanded) &&
                        (student.mod === 'Powerlifting' || activeWeek.division) && (() => {
                        const activeWkDiv = getDivisionMeta(activeWeek.division || student.division);
                        return !readOnly ? (
                          <select
                            value={activeWeek.division || student.division || 'raw_joelheira'}
                            onChange={(e) => {
                              const nextDiv = e.target.value as PowerliftingDivision;
                              updateStudent((st) => {
                                st.weeks[activeWeekIndex].division = nextDiv;
                              });
                            }}
                            className="px-2 py-0.5 rounded-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-[10px] font-bold text-[#f2e8d2] focus:outline-none cursor-pointer"
                            title="Divisão desta semana"
                          >
                            {POWERLIFTING_DIVISIONS.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.badge}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span
                            style={{ color: activeWkDiv.color }}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${activeWkDiv.badgeBg} ${activeWkDiv.badgeBorder}`}
                          >
                            {activeWkDiv.badge}
                          </span>
                        );
                      })()}
                      {tabExercises.length > 0 && (
                        <span
                          className={`rounded-full bg-[#150c0c] border border-[#3b1b18] font-bold text-[#d9ac3c] tabular-nums whitespace-nowrap ${
                            studentHomeEmbedded
                              ? 'px-2 py-0.5 text-[10px]'
                              : 'px-2 py-0.5 text-[11px]'
                          }`}
                        >
                          {tabProgressPct}%
                        </span>
                      )}
                    </div>
                    {!studentHomeEmbedded && (
                      <button
                        type="button"
                        onClick={() => {
                          if (readOnly && hasUnsyncedStudentLoads) {
                            void handleSaveStudentLoadsToCloud({ silent: true });
                          }
                          setSlideDirection(null);
                          setSwipeOffsetX(0);
                          setIsSwiping(false);
                          setActiveWeekIndex(null);
                        }}
                        className="sm:hidden w-10 h-10 flex items-center justify-center rounded-xl bg-[#150c0c] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#d9ac3c] cursor-pointer shrink-0"
                        aria-label="Fechar treino"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    )}
                  </div>
                  <div
                    className={`flex items-center gap-1.5 text-[11px] sm:text-xs text-[#ab9a86] tabular-nums mt-0.5 ${
                      isSimplifiedStudentPresentation
                        ? 'justify-center flex-wrap'
                        : 'justify-between'
                    }`}
                  >
                    {(studentHomeEmbedded && !isEmbeddedWorkoutExpanded) ||
                    isSimplifiedStudentPresentation ? (
                      <span className="truncate">
                        Treino {activeTab} · <strong className="text-[#f2e8d2]">{tabCompletedExercises}/{tabExercises.length}</strong> exercícios ·{' '}
                        <strong className="text-[#f2e8d2]">{tabDoneSets}/{tabTotalSets}</strong> séries
                      </span>
                    ) : (
                      <span className="truncate">
                        Treino {activeTab}: <strong className="text-[#f2e8d2]">{tabCompletedExercises}/{tabExercises.length}</strong> ex ·{' '}
                        <strong className="text-[#f2e8d2]">{tabDoneSets}/{tabTotalSets}</strong> sér ·{' '}
                        <strong className="text-[#d9ac3c]">{getWeekPctMetrics(activeWeek).effectivePct}%</strong> 1RM · RPE {activeWeek.r}
                      </span>
                    )}
                    {!readOnly && (
                      <label className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-[10px] sm:text-[11px] text-[#ab9a86] shrink-0">
                        <span>Base:</span>
                        <input
                          type="number"
                          min={40}
                          max={110}
                          step={2.5}
                          value={activeWeek.p || ''}
                          onChange={(e) =>
                            handleChangeWeekBasePct(activeWeekIndex, parseFloat(e.target.value))
                          }
                          className="w-8 sm:w-10 bg-transparent focus:outline-none text-[10px] sm:text-[11px] font-bold text-[#d9ac3c] text-center"
                          title="Ajustar porcentagem base da semana (atualiza o gráfico e ajusta os % 1RM)"
                        />
                        <span className="text-[#d9ac3c] font-bold">%</span>
                      </label>
                    )}
                  </div>
                </div>

                <div
                  className={
                    studentHomeEmbedded
                      ? 'flex items-center gap-1.5 shrink-0'
                      : 'flex flex-wrap items-center justify-center lg:justify-end gap-1.5 sm:gap-2 w-full lg:w-auto shrink-0'
                  }
                >
                  {studentHomeEmbedded && readOnly && onRequestFullscreen && (
                    <button
                      type="button"
                      onClick={() => onRequestFullscreen(activeWeekIndex, activeTab, currentExIndex)}
                      className="min-h-[34px] px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] hover:brightness-110 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all whitespace-nowrap shadow-sm"
                      title="Abrir treino em tela cheia para focar na execução"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>Tela Cheia</span>
                    </button>
                  )}
                  {studentHomeEmbedded && (
                    <button
                      type="button"
                      onClick={() => setIsEmbeddedWorkoutExpanded((prev) => !prev)}
                      className="min-h-[34px] px-3 py-1.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c]/60 text-[#f2e8d2] text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                      title={
                        isEmbeddedWorkoutExpanded
                          ? 'Recolher lista de exercícios'
                          : 'Expandir exercícios desta semana'
                      }
                    >
                      {isEmbeddedWorkoutExpanded ? (
                        <>
                          <ChevronUp className="w-3.5 h-3.5 text-[#d9ac3c]" />
                          <span>Recolher</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3.5 h-3.5 text-[#d9ac3c]" />
                          <span>Exercícios ({tabExercises.length})</span>
                        </>
                      )}
                    </button>
                  )}
                  {(!studentHomeEmbedded || isEmbeddedWorkoutExpanded) && (
                    <button
                      type="button"
                      onClick={() =>
                        setExportModalConfig({
                          scope: 'tab',
                          weekIndex: activeWeekIndex,
                          tab: activeTab,
                        })
                      }
                      className={`${
                        studentHomeEmbedded ? 'min-h-[34px] px-2' : 'flex-1 sm:flex-initial min-h-[36px] px-2.5'
                      } py-1.5 rounded-xl bg-[#150c0c] border border-[#d9ac3c]/60 text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap`}
                      title={`Exportar Treino ${activeTab} em Imagem ou PDF`}
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Exportar {activeTab}</span>
                      <span className="sm:hidden">Exportar</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={cycleWorkoutFontScale}
                    className={`min-h-[36px] px-2.5 py-1.5 rounded-xl border flex items-center justify-center gap-1 cursor-pointer transition-all whitespace-nowrap shadow-sm ${
                      workoutFontScale === 'extra'
                        ? 'bg-[#d9ac3c] text-black border-[#d9ac3c] font-black'
                        : workoutFontScale === 'large'
                        ? 'bg-[#2a2008] border-[#d9ac3c] text-[#d9ac3c] font-bold'
                        : 'bg-[#150c0c] border-[#3b1b18] hover:border-[#d9ac3c]/60 text-[#d9ac3c] font-semibold'
                    }`}
                    title={`Tamanho das letras e números para toda idade: ${
                      workoutFontScale === 'normal'
                        ? 'Padrão (toque para aumentar)'
                        : workoutFontScale === 'large'
                        ? 'Grande (toque para extra)'
                        : 'Toda Idade / Extra Grande (toque para voltar)'
                    }`}
                    aria-label="Aumentar ou diminuir tamanho das letras e números do treino"
                  >
                    <Type className="w-3.5 h-3.5 flex-none" />
                    <span className="text-xs font-black">
                      {workoutFontScale === 'normal' ? 'A' : workoutFontScale === 'large' ? 'A+' : 'A++'}
                    </span>
                    <span className="hidden sm:inline text-[10px] opacity-90">
                      {workoutFontScale === 'normal' ? 'Tamanho' : workoutFontScale === 'large' ? 'Grande' : 'Toda Idade'}
                    </span>
                  </button>
                  {!studentHomeEmbedded && (
                    <button
                      type="button"
                      onClick={() =>
                        setExportModalConfig({
                          scope: 'week',
                          weekIndex: activeWeekIndex,
                          tab: activeTab,
                        })
                      }
                      className="hidden sm:flex min-h-[36px] px-2.5 py-1.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-[#ab9a86] hover:text-[#d9ac3c] hover:border-[#d9ac3c] text-[11px] font-semibold items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                      title="Exportar toda a semana em Imagem ou PDF"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      <span>Sem.</span>
                    </button>
                  )}
                  {readOnly && (
                    <button
                      type="button"
                      disabled={isSavingStudentLoads}
                      onClick={() => void handleSaveStudentLoadsToCloud()}
                      className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-all whitespace-nowrap shadow-sm disabled:opacity-60 ${
                        hasUnsyncedStudentLoads
                          ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] hover:brightness-110'
                          : 'bg-[#102418] border border-emerald-500/45 text-emerald-300 hover:border-emerald-400'
                      }`}
                      title="Salvar em nuvem todas as alterações de cargas deste treino"
                    >
                      {hasUnsyncedStudentLoads ? (
                        <CloudUpload className="w-3.5 h-3.5" />
                      ) : (
                        <CloudCheck className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isSavingStudentLoads
                          ? 'Salvando...'
                          : hasUnsyncedStudentLoads
                          ? 'Salvar Cargas'
                          : 'Nuvem OK'}
                      </span>
                    </button>
                  )}
                  {!readOnly && (
                    <>
                      <button
                        type="button"
                        disabled={isDelivering}
                        onClick={() => void handleDeliverWorkout([activeWeekIndex])}
                        className="flex-1 sm:flex-initial min-h-[36px] px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-all hover:brightness-110 disabled:opacity-60 whitespace-nowrap shadow-sm"
                        title="Salvar alterações, publicar esta semana e enviar aviso em Notificações"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">
                          {isDelivering ? 'Entregando...' : 'Salvar e Entregar'}
                        </span>
                        <span className="sm:hidden">Entregar</span>
                      </button>
                      <span
                        role="status"
                        className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold border whitespace-nowrap flex items-center justify-center gap-1 ${
                          activeWeek.pub
                            ? 'bg-[#2a2008] border-[#d9ac3c] text-[#d9ac3c]'
                            : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                        }`}
                      >
                        {activeWeek.pub ? '✔ Publicado' : 'Rascunho'}
                      </span>
                    </>
                  )}
                  {!studentHomeEmbedded && (
                    <button
                      type="button"
                      onClick={() => {
                        if (readOnly && hasUnsyncedStudentLoads) {
                          void handleSaveStudentLoadsToCloud({ silent: true });
                        }
                        setSlideDirection(null);
                        setSwipeOffsetX(0);
                        setIsSwiping(false);
                        setActiveWeekIndex(null);
                      }}
                      className="hidden sm:flex min-w-[36px] min-h-[36px] items-center justify-center rounded-xl text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#3b1b18] cursor-pointer"
                      aria-label="Fechar treino"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  )}
                </div>
              </div>
              {tabExercises.length > 0 && (
                <div className="h-1 w-full bg-[#150c0c] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#c0261c] via-[#d9ac3c] to-[#e8c056] transition-all duration-300"
                    style={{ width: `${tabProgressPct}%` }}
                  />
                </div>
              )}
            </div>

            {/* Sheet Content */}
            <div
              ref={sheetBodyRef}
              className={
                studentHomeEmbedded
                  ? 'p-3 sm:p-4 space-y-3 sm:space-y-4'
                  : 'flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5 lg:p-6 space-y-3 sm:space-y-4'
              }
            >
              {/* Active Block / Week Fatigue Alert inside Workout Sheet */}
              {(() => {
                const activeWkFatigue = fatigueOverview.weeksByIndex[activeWeekIndex];
                const activeBlkFatigue = fatigueOverview.blockByWeekIndex[activeWeekIndex];
                const alertReport =
                  activeWkFatigue?.level === 'critico'
                    ? activeWkFatigue
                    : activeBlkFatigue?.level === 'critico'
                    ? activeBlkFatigue
                    : activeWkFatigue?.level === 'atencao'
                    ? activeWkFatigue
                    : activeBlkFatigue?.level === 'atencao'
                    ? activeBlkFatigue
                    : null;
                if (!alertReport) return null;
                return (
                  <div
                    role="alert"
                    className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                      alertReport.level === 'critico'
                        ? 'bg-gradient-to-r from-[#2c0c0b] to-[#1a0a0a] border-[#c0261c]/80 text-red-100'
                        : 'bg-gradient-to-r from-amber-950/50 to-[#19110a] border-amber-500/55 text-amber-100'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                          alertReport.level === 'critico'
                            ? 'bg-[#c0261c]/25 border border-[#c0261c] text-red-300'
                            : 'bg-amber-500/20 border border-amber-400/60 text-amber-300'
                        }`}
                      >
                        {alertReport.level === 'critico' ? (
                          <ShieldAlert className="w-4 h-4" />
                        ) : (
                          <AlertTriangle className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <strong className="text-xs sm:text-sm font-bold">
                            {alertReport.headline}
                          </strong>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-black uppercase tabular-nums ${
                              alertReport.level === 'critico'
                                ? 'bg-[#c0261c] text-white'
                                : 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                            }`}
                          >
                            Não ceder · {alertReport.score}/100
                          </span>
                        </div>
                        <p className="text-xs opacity-90 leading-relaxed">
                          {readOnly ? alertReport.studentGuidance : alertReport.coachAction}
                        </p>
                        {alertReport.reasons.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {alertReport.reasons.map((reason, rIdx) => (
                              <span
                                key={rIdx}
                                className="px-2 py-0.5 rounded-md bg-black/30 border border-white/10 text-[10px] font-semibold"
                              >
                                {reason}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}
              {!(studentHomeEmbedded && readOnly) && (activeWeek.firstPublishedAt || activeWeek.pub || activeWeek.firstDeliveredAt || (activeWeek.activityLog && activeWeek.activityLog.length > 0)) && (
                <div
                  className={`${
                    studentHomeEmbedded
                      ? '-mx-3 -mt-3 sm:-mx-4 sm:-mt-4'
                      : '-mx-3 -mt-3 sm:-mx-5 sm:-mt-5 lg:-mx-6 lg:-mt-6'
                  } border-b border-[#3b1b18]/70 bg-[#120a0a]`}
                >
                  <div className="px-3.5 sm:px-6 py-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10px] sm:text-[11px] text-[#ab9a86] tabular-nums">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      {(activeWeek.firstPublishedAt || activeWeek.pub) && (
                        <span className="inline-flex items-center gap-1">
                          <History className="w-3 h-3 text-[#d9ac3c]" />
                          <span>
                            1ª Publicação:{' '}
                            <strong className="text-[#f2e8d2]">
                              {formatDateTimeBR(activeWeek.firstPublishedAt || activeWeek.pub)}
                            </strong>
                          </span>
                        </span>
                      )}
                      {activeWeek.firstDeliveredAt && (
                        <span className="inline-flex items-center gap-1">
                          <CloudCheck className="w-3 h-3 text-emerald-400" />
                          <span>
                            1ª Entrega:{' '}
                            <strong className="text-emerald-300">
                              {formatDateTimeBR(activeWeek.firstDeliveredAt)}
                            </strong>
                          </span>
                        </span>
                      )}
                      {activeWeek.lastDeliveredAt && activeWeek.lastDeliveredAt !== activeWeek.firstDeliveredAt && (
                        <span>
                          Última Entrega:{' '}
                          <strong className="text-[#f2e8d2]">
                            {formatDateTimeBR(activeWeek.lastDeliveredAt)}
                          </strong>
                        </span>
                      )}
                    </div>
                    {(activeWeek.activityLog?.length || 0) > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedLogWeeks((prev) => ({
                            ...prev,
                            [activeWeekIndex]: !prev[activeWeekIndex],
                          }))
                        }
                        className="text-[#d9ac3c] hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <span>Ver log ({activeWeek.activityLog?.length})</span>
                        {expandedLogWeeks[activeWeekIndex] ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>
                    )}
                  </div>
                  {expandedLogWeeks[activeWeekIndex] && (activeWeek.activityLog?.length || 0) > 0 && (
                    <div className="px-3.5 sm:px-6 py-2 bg-[#100808] border-t border-[#3b1b18] space-y-1 max-h-36 overflow-y-auto">
                      {(activeWeek.activityLog || []).map((ev) => (
                        <div
                          key={ev.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                ev.actorRole === 'a'
                                  ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                                  : 'bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/30'
                              }`}
                            >
                              {ev.actorRole === 'a' ? 'Aluno' : 'Treinador'}
                            </span>
                            <span className="text-[#f2e8d2] truncate">{ev.label}</span>
                          </div>
                          <span className="text-[10px] text-[#ab9a86] shrink-0">
                            {formatDateTimeSecondsBR(ev.timestamp)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {/* Library Exercise Picker Overlay */}
              {showPicker ? (
                <div className="space-y-3.5">
                  {replacingExIndex !== null && activeWeek.ex[replacingExIndex] && (
                    <div className="p-3 rounded-xl bg-[#1c130a] border border-[#d9ac3c]/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="space-y-0.5 min-w-0">
                        <span className="font-bold text-[#d9ac3c] inline-flex items-center gap-1.5">
                          <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                          <span>Substituir exercício no Treino {activeWeek.ex[replacingExIndex].d}</span>
                        </span>
                        <div className="text-[#ab9a86] truncate">
                          Atual: <strong className="text-[#f2e8d2]">{activeWeek.ex[replacingExIndex].n}</strong>
                          {' · '}
                          <span className="tabular-nums">{activeWeek.ex[replacingExIndex].sr}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setReplacingExIndex(null);
                          setPendingPickerEx(null);
                          setShowPicker(false);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Cancelar troca
                      </button>
                    </div>
                  )}
                  {pendingPickerEx ? (() => {
                  const isPendingCardio = isCardioExercise(pendingPickerEx.name, store.lib);
                  const isPendingPwr = isPowerliftingExercise(pendingPickerEx.name);
                  const isPendingOhp = isOhpExercise(pendingPickerEx.name);
                  const pendingVarInfo = getPercentVariationInfo(pendingPickerEx.name);
                  const pendingLibItem = getLibItem(pendingPickerEx.name);
                  const isPendingMob =
                    pendingLibItem?.g === 'Mobilidade' ||
                    Boolean(pendingPickerEx.mobilityMode) ||
                    Boolean(pendingPickerEx.stretchType) ||
                    isMobilityExercise(pendingPickerEx.name, store.lib);
                  const pendingMobMode: MobilityPrescriptionMode =
                    pendingPickerEx.mobilityMode ||
                    pendingLibItem?.mobilityMode ||
                    (/^\d+\s*(?:x\s*\d+\s*)?(?:s|seg)/i.test(pendingPickerEx.sr || '')
                      ? 'isometria'
                      : 'reps');
                  const pendingStretch: StretchType =
                    pendingPickerEx.stretchType || pendingLibItem?.stretchType || 'dinamico';
                  const isPendingIso = pendingMobMode === 'isometria';
                  const isPendingPercentMode =
                    !isPendingCardio &&
                    !isPendingMob &&
                    Boolean(pendingPickerEx.usePercent ?? pendingPickerEx.p > 0);
                  const pendingResolvedRm = getResolvedExerciseRM(student, {
                    d: activeTab,
                    n: pendingPickerEx.name,
                    sr: pendingPickerEx.sr,
                    p: pendingPickerEx.p,
                    k: pendingPickerEx.k,
                    r: pendingPickerEx.r,
                    rmRef: pendingPickerEx.rmRef,
                    rmFactor: pendingPickerEx.rmFactor,
                    equip: pendingPickerEx.equip,
                  });
                  const pendingTargetLoad = getExerciseLoad(student, {
                    d: activeTab,
                    n: pendingPickerEx.name,
                    sr: pendingPickerEx.sr,
                    p: isPendingPercentMode ? pendingPickerEx.p : 0,
                    k: pendingPickerEx.k,
                    r: pendingPickerEx.r,
                    rmRef: pendingPickerEx.rmRef,
                    rmFactor: pendingPickerEx.rmFactor,
                    equip: pendingPickerEx.equip,
                  });

                  const adjustPendingCardioMinutes = (delta: number) => {
                    const currentMins = parseExercisePrescription(pendingPickerEx.sr, true).repsOrMinutes || 20;
                    const nextMins = Math.min(180, Math.max(5, currentMins + delta));
                    setPendingPickerEx({ ...pendingPickerEx, sr: `${nextMins}min` });
                  };
                  return (
                  <div className="space-y-4 animate-fade-in">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#3b1b18]">
                      <div>
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#d9ac3c] block">
                          {replacingExIndex !== null
                            ? `Substituir Exercício na Prescrição · Treino ${activeTab}`
                            : `Configurar Exercício na Prescrição · Treino ${activeTab}`}
                        </span>
                        <h3 className="font-cinzel text-lg font-bold text-[#f2e8d2] flex flex-wrap items-center gap-2">
                          <span>{pendingPickerEx.name}</span>
                          <span className="px-2 py-0.5 rounded text-[10px] font-sans font-semibold bg-[#211312] border border-[#3b1b18] text-[#ab9a86]">
                            {isPendingPwr
                              ? 'Powerlifting'
                              : isPendingOhp
                              ? `OHP / Press${pendingVarInfo ? ` · ${pendingVarInfo.label}` : ''}`
                              : isPendingCardio
                              ? 'Cardio · Minutos'
                              : isPendingMob
                              ? `Mobilidade · ${isPendingIso ? 'Isometria' : 'Séries/Reps'}`
                              : 'Acessório / Hipertrofia'}
                          </span>
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingPickerEx(null)}
                        className="px-3 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] text-xs font-semibold cursor-pointer"
                      >
                        ← Trocar exercício
                      </button>
                    </div>

                    {/* Volume, Load, Rest & RPE Setup */}
                    <div className="p-3.5 rounded-xl bg-[#211312] border border-[#3b1b18] space-y-3 text-xs">
                      {isPendingMob && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-2.5 border-b border-[#3b1b18]/80">
                          <div className="space-y-1">
                            <span className="text-[11px] font-bold text-[#d9ac3c] block">
                              Formato da Mobilidade
                            </span>
                            <div className="grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingPickerEx({
                                    ...pendingPickerEx,
                                    mobilityMode: 'reps',
                                    sr: /s$/i.test(pendingPickerEx.sr.trim())
                                      ? '3x10'
                                      : pendingPickerEx.sr,
                                  })
                                }
                                className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                                  !isPendingIso
                                    ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                    : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                                }`}
                              >
                                Séries / Reps
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingPickerEx({
                                    ...pendingPickerEx,
                                    mobilityMode: 'isometria',
                                    sr: !/s$/i.test(pendingPickerEx.sr.trim())
                                      ? '3x30s'
                                      : pendingPickerEx.sr,
                                  })
                                }
                                className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                                  isPendingIso
                                    ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                    : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                                }`}
                              >
                                Isometria (Tempo)
                              </button>
                            </div>
                          </div>

                          <div className="space-y-1">
                            <span className="text-[11px] font-bold text-[#d9ac3c] block">
                              Tipo de Alongamento
                            </span>
                            <div className="grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingPickerEx({
                                    ...pendingPickerEx,
                                    stretchType: 'dinamico',
                                  })
                                }
                                className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                                  pendingStretch === 'dinamico'
                                    ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                    : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                                }`}
                              >
                                Along. Dinâmico
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingPickerEx({
                                    ...pendingPickerEx,
                                    stretchType: 'estatico',
                                  })
                                }
                                className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                                  pendingStretch === 'estatico'
                                    ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                    : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                                }`}
                              >
                                Along. Estático
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {isPendingCardio ? (
                          <div className="col-span-2">
                            <label className="block text-[#d9ac3c] mb-1 font-semibold">
                              Duração (Minutos)
                            </label>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => adjustPendingCardioMinutes(-5)}
                                className="min-w-[40px] min-h-[40px] sm:min-w-[34px] sm:min-h-[34px] px-2 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-[#ab9a86] hover:text-[#d9ac3c] hover:border-[#d9ac3c] text-xs font-bold cursor-pointer tabular-nums whitespace-nowrap"
                                title="Diminuir 5 minutos"
                              >
                                −5m
                              </button>
                              <input
                                type="text"
                                value={pendingPickerEx.sr}
                                placeholder="20min"
                                onChange={(e) =>
                                  setPendingPickerEx({ ...pendingPickerEx, sr: e.target.value })
                                }
                                onBlur={() => {
                                  const raw = pendingPickerEx.sr.trim();
                                  if (/^\d+$/.test(raw)) {
                                    setPendingPickerEx({ ...pendingPickerEx, sr: `${raw}min` });
                                  }
                                }}
                                className="flex-1 min-w-0 min-h-[40px] sm:min-h-[34px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-sm sm:text-xs font-bold text-[#f2e8d2] text-center tabular-nums focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => adjustPendingCardioMinutes(5)}
                                className="min-w-[40px] min-h-[40px] sm:min-w-[34px] sm:min-h-[34px] px-2 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-[#ab9a86] hover:text-[#d9ac3c] hover:border-[#d9ac3c] text-xs font-bold cursor-pointer tabular-nums whitespace-nowrap"
                                title="Aumentar 5 minutos"
                              >
                                +5m
                              </button>
                            </div>
                            <div className="flex flex-wrap gap-1 mt-1.5">
                              {CARDIO_DURATION_PRESETS.map((minPreset) => (
                                <button
                                  key={minPreset}
                                  type="button"
                                  onClick={() =>
                                    setPendingPickerEx({ ...pendingPickerEx, sr: minPreset })
                                  }
                                  className={`min-h-[34px] sm:min-h-0 px-2 py-1 sm:py-0.5 rounded-md text-[11px] sm:text-[10px] font-semibold border cursor-pointer tabular-nums whitespace-nowrap ${
                                    pendingPickerEx.sr.replace(/\s+/g, '').toLowerCase() === minPreset
                                      ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                      : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                                  }`}
                                >
                                  {minPreset}
                                </button>
                              ))}
                            </div>
                            <span className="text-[10px] text-[#ab9a86] block mt-1">
                              Ex: 10min, 20min, 30min ou blocos como 2x15min
                            </span>
                          </div>
                        ) : (
                          <div className={isPendingMob ? 'col-span-2' : 'col-span-2 sm:col-span-1'}>
                            <label className="block text-[#ab9a86] mb-1 font-medium">
                              {isPendingMob && isPendingIso
                                ? 'Séries × Segundos (Isometria)'
                                : 'Séries × Reps'}
                            </label>
                            <input
                              type="text"
                              value={pendingPickerEx.sr}
                              onChange={(e) =>
                                setPendingPickerEx({ ...pendingPickerEx, sr: e.target.value })
                              }
                              onBlur={() => {
                                const raw = pendingPickerEx.sr.trim();
                                if (isPendingMob && isPendingIso && /^\d+$/.test(raw)) {
                                  setPendingPickerEx({ ...pendingPickerEx, sr: `${raw}s` });
                                }
                              }}
                              className="w-full min-h-[40px] sm:min-h-[34px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-[#f2e8d2] text-center tabular-nums focus:outline-none"
                            />
                            <div className="flex flex-wrap gap-1 mt-1.5">
                              {(isPendingMob
                                ? isPendingIso
                                  ? ISOMETRY_PRESETS
                                  : MOBILITY_REP_PRESETS
                                : ['3x10', '3x12', '4x10', '4x12', '4x5', '5x5']
                              ).map((srPreset) => (
                                <button
                                  key={srPreset}
                                  type="button"
                                  onClick={() =>
                                    setPendingPickerEx({ ...pendingPickerEx, sr: srPreset })
                                  }
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer tabular-nums whitespace-nowrap ${
                                    pendingPickerEx.sr.replace(/\s+/g, '').toLowerCase() === srPreset
                                      ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                      : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                                  }`}
                                >
                                  {srPreset}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {!isPendingCardio && !isPendingMob && (
                          <div className="col-span-2 sm:col-span-2 space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="text-[#ab9a86] font-medium">
                                {isPendingPercentMode ? '% 1RM' : 'Carga Inicial (kg)'}
                              </label>
                              <div className="inline-flex rounded-lg bg-[#150c0c] border border-[#3b1b18] p-0.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingPickerEx({
                                      ...pendingPickerEx,
                                      usePercent: true,
                                      p: pendingPickerEx.p || activeWeek.p || 75,
                                    })
                                  }
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                                    isPendingPercentMode
                                      ? 'bg-[#d9ac3c] text-black'
                                      : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                                  }`}
                                >
                                  % 1RM
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingPickerEx({
                                      ...pendingPickerEx,
                                      usePercent: false,
                                      k: pendingTargetLoad || pendingPickerEx.k || 20,
                                      p: 0,
                                    })
                                  }
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                                    !isPendingPercentMode
                                      ? 'bg-[#d9ac3c] text-black'
                                      : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                                  }`}
                                >
                                  Kg Fixo
                                </button>
                              </div>
                            </div>

                            {isPendingPercentMode ? (
                              <div className="space-y-2">
                                <PctInput
                                  value={pendingPickerEx.p || 0}
                                  onChange={(val) =>
                                    setPendingPickerEx({ ...pendingPickerEx, p: val, usePercent: true })
                                  }
                                />
                                <div className="p-2 rounded-lg bg-[#150c0c] border border-[#3b1b18] space-y-1.5">
                                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                                    <span className="text-[10px] font-semibold text-[#ab9a86]">
                                      Base do %1RM (3 Lifts / OHP):
                                    </span>
                                    <span className="text-[11px] font-bold text-[#d9ac3c] tabular-nums">
                                      {pendingResolvedRm.rm > 0
                                        ? `= ${pendingTargetLoad} kg (${pendingResolvedRm.sourceLift} × ${Math.round(pendingResolvedRm.factor * 100)}%)`
                                        : 'Escolha a base abaixo'}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap gap-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPendingPickerEx({
                                          ...pendingPickerEx,
                                          rmRef: undefined,
                                        })
                                      }
                                      className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                                        !pendingPickerEx.rmRef
                                          ? 'bg-[#d9ac3c]/20 border-[#d9ac3c] text-[#d9ac3c]'
                                          : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                                      }`}
                                    >
                                      Auto
                                    </button>
                                    {PERCENT_BASE_LIFT_OPTIONS.map((opt) => {
                                      const optRm =
                                        opt.id === 'OHP'
                                          ? ohpBaseInfo.rm
                                          : student.rm[opt.id] || 0;
                                      const active = pendingPickerEx.rmRef === opt.id;
                                      return (
                                        <button
                                          key={opt.id}
                                          type="button"
                                          onClick={() =>
                                            setPendingPickerEx({
                                              ...pendingPickerEx,
                                              rmRef: opt.id,
                                              usePercent: true,
                                            })
                                          }
                                          className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer tabular-nums ${
                                            active
                                              ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                              : 'bg-[#211312] border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c]/60'
                                          }`}
                                        >
                                          {opt.shortLabel} ({optRm} kg)
                                        </button>
                                      );
                                    })}
                                  </div>
                                  {pendingResolvedRm.rm > 0 && (
                                    <div className="flex items-center justify-between gap-2 pt-0.5 text-[10px] text-[#ab9a86]">
                                      <span>Fator sobre a base:</span>
                                      <div className="flex items-center gap-1">
                                        {[0.65, 0.75, 0.85, 1.0].map((f) => {
                                          const curF = Math.round(
                                            (pendingPickerEx.rmFactor ?? pendingResolvedRm.factor) *
                                              100
                                          );
                                          const isF = curF === Math.round(f * 100);
                                          return (
                                            <button
                                              key={f}
                                              type="button"
                                              onClick={() =>
                                                setPendingPickerEx({
                                                  ...pendingPickerEx,
                                                  rmFactor: f,
                                                })
                                              }
                                              className={`px-1.5 py-0.5 rounded border cursor-pointer tabular-nums ${
                                                isF
                                                  ? 'bg-[#d9ac3c]/20 border-[#d9ac3c] text-[#d9ac3c] font-bold'
                                                  : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                                              }`}
                                            >
                                              {Math.round(f * 100)}%
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <KgInput
                                value={pendingPickerEx.k}
                                step={studentRoundingStep}
                                onChange={(val) =>
                                  setPendingPickerEx({
                                    ...pendingPickerEx,
                                    k: val,
                                    p: 0,
                                    usePercent: false,
                                  })
                                }
                              />
                            )}
                          </div>
                        )}

                        <div>
                          <label className="block text-[#ab9a86] mb-1 font-medium">
                            RPE Alvo
                          </label>
                          <input
                            type="number"
                            step="0.5"
                            min="5"
                            max="10"
                            value={pendingPickerEx.r}
                            onChange={(e) =>
                              setPendingPickerEx({
                                ...pendingPickerEx,
                                r: parseFloat(e.target.value) || 8,
                              })
                            }
                            className="w-full min-h-[40px] sm:min-h-[34px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-[#f2e8d2] tabular-nums focus:outline-none"
                          />
                          {(isPendingCardio || isPendingMob) && (
                            <div className="flex flex-wrap gap-1 mt-1.5">
                              {[6, 6.5, 7, 7.5, 8].map((rChip) => (
                                <button
                                  key={rChip}
                                  type="button"
                                  onClick={() =>
                                    setPendingPickerEx({ ...pendingPickerEx, r: rChip })
                                  }
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer tabular-nums ${
                                    pendingPickerEx.r === rChip
                                      ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                      : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                                  }`}
                                >
                                  {rChip}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        {!isPendingCardio && !isPendingMob && (
                          <div className="flex items-center sm:pt-5">
                            <label className="flex items-center gap-2 cursor-pointer text-[#f2e8d2]">
                              <input
                                type="checkbox"
                                checked={!!pendingPickerEx.wu}
                                onChange={(e) =>
                                  setPendingPickerEx({
                                    ...pendingPickerEx,
                                    wu: e.target.checked ? 1 : 0,
                                  })
                                }
                                className="rounded bg-[#150c0c] border-[#3b1b18]"
                              />
                              <span>Incluir Aquecimento</span>
                            </label>
                          </div>
                        )}
                      </div>

                      {/* Custom Rest Duration for this Exercise */}
                      <div className="pt-2.5 border-t border-[#3b1b18]/80 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="text-[#d9ac3c] font-bold flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5" />
                            <span>Tempo de Descanso entre Séries</span>
                          </label>
                          <span className="text-[11px] text-[#ab9a86] tabular-nums">
                            {pendingPickerEx.restSec
                              ? formatRestDuration(pendingPickerEx.restSec)
                              : `Auto (${formatRestDuration(
                                  getRecommendedRestSeconds(
                                    {
                                      n: pendingPickerEx.name,
                                      p: pendingPickerEx.p,
                                      mobilityMode: pendingMobMode,
                                      stretchType: pendingStretch,
                                    },
                                    pendingLibItem,
                                    student.defaultRestSec
                                  )
                                )})`}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setPendingPickerEx({ ...pendingPickerEx, restSec: undefined })
                            }
                            className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                              !pendingPickerEx.restSec
                                ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                            }`}
                          >
                            Automático
                          </button>
                          {REST_TIME_PRESETS.map((sec) => (
                            <button
                              key={sec}
                              type="button"
                              onClick={() =>
                                setPendingPickerEx({ ...pendingPickerEx, restSec: sec })
                              }
                              className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold tabular-nums whitespace-nowrap cursor-pointer ${
                                pendingPickerEx.restSec === sec
                                  ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                  : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                              }`}
                            >
                              {formatRestDuration(sec)}
                            </button>
                          ))}
                        </div>
                      </div>

                      {isPowerliftingExercise(pendingPickerEx.name) && (
                        <div className="pt-2.5 border-t border-[#3b1b18]/80 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                          <label className="sm:col-span-4 text-[#ab9a86] font-semibold">
                            Equipamento / Modo (1RM):
                          </label>
                          <select
                            value={pendingPickerEx.equip || 'raw_joelheira'}
                            onChange={(e) =>
                              setPendingPickerEx({
                                ...pendingPickerEx,
                                equip: e.target.value as ExerciseEquipmentTag,
                              })
                            }
                            className="sm:col-span-8 bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-xs text-[#f2e8d2] focus:outline-none"
                          >
                            {EXERCISE_EQUIPMENT_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.badge} — {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {/* Visual Methodology Selector Chips */}
                      <div className="pt-3 border-t border-[#3b1b18]/80 space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-[#d9ac3c] font-bold flex items-center gap-1.5">
                            <Flame className="w-3.5 h-3.5" />
                            <span>Opções de Método de Execução</span>
                          </label>
                          <span className="text-[10px] text-[#ab9a86]">
                            Selecione o método desejado
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {(() => {
                            const recSet = new Set(
                              getRecommendedMethodologies(getLibItem(pendingPickerEx.name))
                            );
                            const ordered = [
                              ...METHODOLOGIES.filter((m) => recSet.has(m.id)),
                              ...METHODOLOGIES.filter((m) => !recSet.has(m.id)),
                            ];
                            return ordered.map((m) => {
                              const isSelected = pendingPickerEx.method === m.id;
                              const isRec = recSet.has(m.id) && m.id !== 'Tradicional';
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => {
                                    const allKnownDefaults = METHODOLOGIES.flatMap((item) => [
                                      item.defaultDetail,
                                      ...item.protocolPresets,
                                    ]);
                                    const shouldAutofill =
                                      !pendingPickerEx.methodDetail ||
                                      allKnownDefaults.includes(pendingPickerEx.methodDetail);
                                    setPendingPickerEx({
                                      ...pendingPickerEx,
                                      method: m.id,
                                      methodDetail: shouldAutofill
                                        ? m.defaultDetail
                                        : pendingPickerEx.methodDetail,
                                      methodPair: m.supportsPairing ? pendingPickerEx.methodPair : '',
                                      methodPairs: m.supportsPairing
                                        ? (() => {
                                            const needed = getExpectedPairedExtraCount(m.id);
                                            const cur = [...(pendingPickerEx.methodPairs || [])];
                                            while (cur.length < needed) {
                                              cur.push({ n: '', sr: pendingPickerEx.sr || '3x12', k: 0 });
                                            }
                                            return m.id === 'Tri-Set' ? cur.slice(0, 2) : cur.slice(0, Math.max(1, cur.length));
                                          })()
                                        : [],
                                    });
                                  }}
                                  style={
                                    isSelected
                                      ? {
                                          borderColor: m.color,
                                          color: m.color,
                                        }
                                      : undefined
                                  }
                                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-all flex items-center gap-1 ${
                                    isSelected
                                      ? `${m.badgeBg} ring-1 ring-current shadow-sm`
                                      : isRec
                                      ? 'bg-[#1a110e] border-[#d9ac3c]/35 text-[#f2e8d2] hover:border-[#d9ac3c]'
                                      : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#d9ac3c]/50'
                                  }`}
                                >
                                  {isRec && <span className="text-[#d9ac3c] text-[9px]">★</span>}
                                  <span>{m.shortLabel}</span>
                                </button>
                              );
                            });
                          })()}
                        </div>

                        {/* Method Pairing & Protocol Details */}
                        {(() => {
                          const selectedMeta = METHODOLOGIES.find(
                            (m) => m.id === pendingPickerEx.method
                          );
                          const sameDayOtherExercises = activeWeek.ex
                            .filter((item) => item.d === activeTab && item.n !== pendingPickerEx.name)
                            .map((item) => item.n);
                          const libraryPairOptions = Array.from(
                            new Set([
                              ...sameDayOtherExercises,
                              ...store.lib
                                .map((l) => l.n)
                                .filter((name) => name !== pendingPickerEx.name),
                            ])
                          );
                          const neededSlots = Math.max(
                            getExpectedPairedExtraCount(pendingPickerEx.method),
                            (pendingPickerEx.methodPairs || []).length
                          );
                          const pickerSlots: PairedMethodExercise[] = Array.from(
                            { length: neededSlots },
                            (_, idx) =>
                              pendingPickerEx.methodPairs?.[idx] || {
                                n: idx === 0 ? pendingPickerEx.methodPair || '' : '',
                                sr: pendingPickerEx.sr || '3x12',
                                k: 0,
                              }
                          );

                          const commitPickerSlots = (
                            nextSlots: PairedMethodExercise[],
                            overrideMethod?: TrainingMethodology
                          ) => {
                            const nextMethod = overrideMethod || pendingPickerEx.method;
                            const names = nextSlots.map((s) => s.n.trim()).filter(Boolean);
                            const summary = names.join(' + ');
                            const mLabel =
                              METHODOLOGIES.find((m) => m.id === nextMethod)?.shortLabel ||
                              nextMethod;
                            setPendingPickerEx({
                              ...pendingPickerEx,
                              method: nextMethod,
                              methodPairs: nextSlots,
                              methodPair: summary,
                              methodDetail:
                                names.length > 0
                                  ? `${mLabel} em sequência (${pendingPickerEx.name} + ${summary}) sem descanso entre eles.`
                                  : selectedMeta?.defaultDetail || '',
                            });
                          };

                          return (
                            <div className="space-y-2 pt-1">
                              {selectedMeta?.supportsPairing && (
                                <div className="p-2.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] space-y-2.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-[11px] font-bold text-[#d9ac3c]">
                                      Montar Bloco ({pickerSlots.length + 1} exercícios: 1º {pendingPickerEx.name})
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          commitPickerSlots(pickerSlots.slice(0, 1), 'Bi-Set / Super-Set')
                                        }
                                        className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                                          pendingPickerEx.method === 'Bi-Set / Super-Set' && pickerSlots.length <= 1
                                            ? 'bg-[#6fa8bf]/20 border-[#6fa8bf] text-[#6fa8bf]'
                                            : 'bg-[#1a110e] border-[#3b1b18] text-[#ab9a86]'
                                        }`}
                                      >
                                        Bi-Set (2)
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const twoSlots = [...pickerSlots];
                                          while (twoSlots.length < 2) {
                                            twoSlots.push({
                                              n: '',
                                              sr: pendingPickerEx.sr || '3x12',
                                              k: 0,
                                            });
                                          }
                                          commitPickerSlots(twoSlots.slice(0, 2), 'Tri-Set');
                                        }}
                                        className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                                          pendingPickerEx.method === 'Tri-Set' || pickerSlots.length >= 2
                                            ? 'bg-[#6fa8bf]/20 border-[#6fa8bf] text-[#6fa8bf]'
                                            : 'bg-[#1a110e] border-[#3b1b18] text-[#ab9a86]'
                                        }`}
                                      >
                                        Tri-Set (3)
                                      </button>
                                    </div>
                                  </div>

                                  {pickerSlots.map((slot, sIdx) => {
                                    const { sets, reps } = splitSrSetsReps(slot.sr || pendingPickerEx.sr);
                                    const libVideo = slot.n ? getVideoLibItem(slot.n) : undefined;
                                    return (
                                      <div
                                        key={sIdx}
                                        className="p-2 rounded-lg bg-[#1a110e] border border-[#3b1b18] space-y-2"
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="text-[11px] font-bold text-[#6fa8bf]">
                                            {sIdx + 2}º Exercício da Sequência
                                          </span>
                                          {libVideo && (libVideo.v || libVideo.vf) && (
                                            <span className="text-[10px] text-[#34d399] font-semibold">
                                              Vídeo na Biblioteca
                                            </span>
                                          )}
                                        </div>
                                        <select
                                          value={slot.n}
                                          onChange={(e) => {
                                            const pairName = e.target.value;
                                            const next = pickerSlots.map((item, i) =>
                                              i === sIdx ? { ...item, n: pairName } : item
                                            );
                                            commitPickerSlots(next);
                                          }}
                                          className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-[#f2e8d2] focus:outline-none"
                                        >
                                          <option value="">Selecionar {sIdx + 2}º exercício...</option>
                                          {libraryPairOptions.map((opt) => (
                                            <option key={opt} value={opt}>
                                              {opt}
                                            </option>
                                          ))}
                                        </select>
                                        <div className="grid grid-cols-3 gap-2">
                                          <div>
                                            <label className="block text-[10px] text-[#ab9a86] mb-0.5">
                                              Carga (kg)
                                            </label>
                                            <input
                                              type="number"
                                              min={0}
                                              step={0.5}
                                              value={slot.k ?? 0}
                                              onChange={(e) => {
                                                const val = Math.max(0, parseFloat(e.target.value) || 0);
                                                const next = pickerSlots.map((item, i) =>
                                                  i === sIdx ? { ...item, k: val } : item
                                                );
                                                commitPickerSlots(next);
                                              }}
                                              className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2 py-1 text-[#f2e8d2] text-xs focus:outline-none"
                                            />
                                          </div>
                                          <div>
                                            <label className="block text-[10px] text-[#ab9a86] mb-0.5">
                                              Séries
                                            </label>
                                            <input
                                              type="number"
                                              min={1}
                                              max={20}
                                              value={sets}
                                              onChange={(e) => {
                                                const nextSets = e.target.value.replace(/\D/g, '') || '3';
                                                const next = pickerSlots.map((item, i) =>
                                                  i === sIdx ? { ...item, sr: `${nextSets}x${reps}` } : item
                                                );
                                                commitPickerSlots(next);
                                              }}
                                              className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2 py-1 text-[#f2e8d2] text-xs focus:outline-none"
                                            />
                                          </div>
                                          <div>
                                            <label className="block text-[10px] text-[#ab9a86] mb-0.5">
                                              Repetições
                                            </label>
                                            <input
                                              type="text"
                                              value={reps}
                                              placeholder="12"
                                              onChange={(e) => {
                                                const nextReps = e.target.value.trim() || '12';
                                                const next = pickerSlots.map((item, i) =>
                                                  i === sIdx ? { ...item, sr: `${sets}x${nextReps}` } : item
                                                );
                                                commitPickerSlots(next);
                                              }}
                                              className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2 py-1 text-[#f2e8d2] text-xs focus:outline-none"
                                            />
                                          </div>
                                        </div>
                                        <div>
                                          <label className="block text-[10px] text-[#ab9a86] mb-0.5">
                                            Link do vídeo (opcional — sobrescreve ou complementa Biblioteca)
                                          </label>
                                          <input
                                            type="text"
                                            value={slot.videoUrl || ''}
                                            placeholder="https://youtube.com/... ou deixe vazio para usar vídeo da Biblioteca"
                                            onChange={(e) => {
                                              const next = pickerSlots.map((item, i) =>
                                                i === sIdx ? { ...item, videoUrl: e.target.value } : item
                                              );
                                              commitPickerSlots(next);
                                            }}
                                            className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2 py-1 text-[#f2e8d2] text-[11px] focus:outline-none"
                                          />
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              <div>
                                <label className="block text-[#ab9a86] mb-1 font-medium">
                                  Protocolo / Instrução do Método
                                </label>
                                <input
                                  type="text"
                                  value={pendingPickerEx.methodDetail}
                                  placeholder={
                                    selectedMeta?.defaultDetail ||
                                    'Ex: 2 drops (-20%), 15s pausa intra-série...'
                                  }
                                  onChange={(e) =>
                                    setPendingPickerEx({
                                      ...pendingPickerEx,
                                      methodDetail: e.target.value,
                                    })
                                  }
                                  className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-[#f2e8d2] focus:outline-none"
                                />
                                {selectedMeta && selectedMeta.protocolPresets.length > 0 && (
                                  <div className="flex flex-wrap gap-1 mt-1.5">
                                    {selectedMeta.protocolPresets.map((preset) => (
                                      <button
                                        key={preset}
                                        type="button"
                                        onClick={() =>
                                          setPendingPickerEx({
                                            ...pendingPickerEx,
                                            methodDetail: preset,
                                          })
                                        }
                                        className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer transition-colors text-left ${
                                          pendingPickerEx.methodDetail === preset
                                            ? 'bg-[#d9ac3c]/20 border-[#d9ac3c] text-[#d9ac3c] font-semibold'
                                            : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                                        }`}
                                      >
                                        {preset}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                      </div>

                      {/* Fixed Technique Notes inside Exercise Picker */}
                      <div className="pt-3 border-t border-[#3b1b18]/80 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="text-[#d9ac3c] font-bold flex items-center gap-1.5">
                            <Pin className="w-3.5 h-3.5" />
                            <span>Notas de Técnica (Lembrete Fixo)</span>
                          </label>
                          <span className="text-[10px] text-[#ab9a86]">
                            Fixado em todas as sessões deste exercício
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {TECHNIQUE_CUE_PRESETS.map((cue) => {
                            const isIncluded = pendingPickerEx.techniqueNote
                              .toLowerCase()
                              .includes(cue.toLowerCase());
                            return (
                              <button
                                key={cue}
                                type="button"
                                onClick={() => {
                                  const cur = pendingPickerEx.techniqueNote.trim();
                                  const next = !cur
                                    ? cue
                                    : isIncluded
                                    ? cur
                                    : `${cur} · ${cue}`;
                                  setPendingPickerEx({
                                    ...pendingPickerEx,
                                    techniqueNote: next,
                                  });
                                }}
                                className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer transition-colors ${
                                  isIncluded
                                    ? 'bg-[#d9ac3c]/20 border-[#d9ac3c] text-[#d9ac3c] font-semibold'
                                    : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                                }`}
                              >
                                + {cue}
                              </button>
                            );
                          })}
                        </div>
                        <input
                          type="text"
                          value={pendingPickerEx.techniqueNote}
                          placeholder="Ex: Foco em profundidade, travar escápulas..."
                          onChange={(e) =>
                            setPendingPickerEx({
                              ...pendingPickerEx,
                              techniqueNote: e.target.value,
                            })
                          }
                          className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-[#f2e8d2] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="sticky bottom-0 z-10 -mx-3.5 sm:mx-0 px-3.5 py-2.5 sm:p-0 bg-[#150c0c]/95 sm:bg-transparent backdrop-blur-xs border-t sm:border-t-0 border-[#3b1b18] flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          replacingExIndex !== null
                            ? handleReplaceExerciseInWorkout(pendingPickerEx.name, pendingPickerEx)
                            : handleAddExerciseToWorkout(pendingPickerEx.name, pendingPickerEx)
                        }
                        className="flex-1 min-h-[46px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 shadow-md cursor-pointer"
                      >
                        {replacingExIndex !== null
                          ? `✔ Confirmar Troca no Treino ${activeTab}`
                          : `✔ Confirmar e Adicionar ao Treino ${activeTab}`}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingPickerEx(null)}
                        className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-xs font-semibold cursor-pointer"
                      >
                        Voltar
                      </button>
                    </div>
                  </div>
                  );
                })() : (
                (() => {
                  const trimmedQuery = searchQuery.trim();
                  const qLower = trimmedQuery.toLowerCase();
                  const filteredLib = store.lib.filter((e) => {
                    if (qLower && !e.n.toLowerCase().includes(qLower) && !e.g.toLowerCase().includes(qLower)) {
                      return false;
                    }
                    if (pickerFilter === 'powerlifting' && !isPowerliftingExercise(e.n)) return false;
                    if (pickerFilter === 'acessorios' && isPowerliftingExercise(e.n)) return false;
                    if (pickerGroupFilter !== 'all' && e.g !== pickerGroupFilter) return false;
                    if (pickerGroupFilter === 'Mobilidade' && pickerMobilityFilter !== 'all') {
                      const mode = e.mobilityMode || 'reps';
                      const stretch = e.stretchType || 'dinamico';
                      if (pickerMobilityFilter === 'reps' && mode !== 'reps') return false;
                      if (pickerMobilityFilter === 'isometria' && mode !== 'isometria') return false;
                      if (pickerMobilityFilter === 'dinamico' && stretch !== 'dinamico') return false;
                      if (pickerMobilityFilter === 'estatico' && stretch !== 'estatico') return false;
                    }
                    if (pickerGroupFilter === 'RPG' && pickerRpgFilter !== 'all') {
                      if (e.rpgChain !== pickerRpgFilter) return false;
                    }
                    return true;
                  });
                  const hasExactMatch =
                    trimmedQuery.length > 0 &&
                    store.lib.some((e) => e.n.trim().toLowerCase() === qLower);
                  const limit =
                    pickerShowAll || qLower.length > 0 || pickerGroupFilter !== 'all' || pickerFilter !== 'all'
                      ? filteredLib.length
                      : 60;
                  const visibleLib = filteredLib.slice(0, limit);
                  const muscleGroups: MuscleGroup[] = [
                    'Pernas',
                    'Peito',
                    'Costas',
                    'Ombros',
                    'Braços',
                    'Core',
                    'Cardio',
                    'Mobilidade',
                    'RPG',
                  ];

                  return (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                          <Search className="w-4 h-4 text-[#ab9a86] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Buscar ou criar exercício na hora (ex: Tríceps corda, Low Bar)..."
                            className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl pl-9 pr-8 py-2.5 text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                            autoFocus
                          />
                          {searchQuery && (
                            <button
                              type="button"
                              onClick={() => setSearchQuery('')}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setShowPicker(false);
                            setReplacingExIndex(null);
                            setBatchSelectedEx([]);
                          }}
                          className="px-4 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-xs font-semibold cursor-pointer"
                        >
                          Voltar
                        </button>
                      </div>

                      {/* Inline Quick Create in Library when searching */}
                      {trimmedQuery.length >= 2 && !hasExactMatch && (
                        <div className="p-2.5 rounded-xl bg-[#1c130a] border border-[#d9ac3c]/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="text-[#efe6d2]">
                            Não encontrou exatamente? Crie{' '}
                            <strong className="text-[#d9ac3c]">"{trimmedQuery}"</strong> direto na biblioteca e já deixe selecionado:
                          </div>
                          <div className="flex items-center gap-1.5">
                            <select
                              value={quickNewGroup}
                              onChange={(e) => setQuickNewGroup(e.target.value as MuscleGroup)}
                              className="bg-[#150c0c] border border-[#3b1b18] rounded-lg px-2 py-1 text-xs text-[#f2e8d2]"
                            >
                              {muscleGroups.map((mg) => (
                                <option key={mg} value={mg}>
                                  {mg}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickCreateAndSelectInPicker(trimmedQuery, quickNewGroup)
                              }
                              className="px-3 py-1 rounded-lg bg-[#d9ac3c] text-black font-bold text-xs hover:brightness-110 cursor-pointer flex items-center gap-1"
                            >
                              <Plus className="w-3.5 h-3.5" /> Criar e Selecionar
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Quick filter tabs inside picker */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPickerFilter('all')}
                          className={`px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                            pickerFilter === 'all'
                              ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                              : 'bg-[#211312] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                          }`}
                        >
                          Todos ({store.lib.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setPickerFilter('acessorios')}
                          className={`px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                            pickerFilter === 'acessorios'
                              ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                              : 'bg-[#211312] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                          }`}
                        >
                          Acessórios & Hipertrofia
                        </button>
                        <button
                          type="button"
                          onClick={() => setPickerFilter('powerlifting')}
                          className={`px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors flex items-center gap-1.5 ${
                            pickerFilter === 'powerlifting'
                              ? 'bg-[#c0261c] text-white border-[#c0261c]'
                              : 'bg-[#211312] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                          }`}
                        >
                          <Dumbbell className="w-3.5 h-3.5" />
                          <span>Powerlifting & Variações</span>
                        </button>
                      </div>

                      {/* Muscle Group Filter Pills */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPickerGroupFilter('all')}
                          className={`px-2.5 py-0.5 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                            pickerGroupFilter === 'all'
                              ? 'bg-[#d9ac3c]/20 text-[#d9ac3c] border-[#d9ac3c]'
                              : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                          }`}
                        >
                          Todos os grupos
                        </button>
                        {muscleGroups.map((mg) => (
                          <button
                            key={mg}
                            type="button"
                            onClick={() => setPickerGroupFilter(mg)}
                            className={`px-2.5 py-0.5 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                              pickerGroupFilter === mg
                                ? 'bg-[#d9ac3c]/20 text-[#d9ac3c] border-[#d9ac3c]'
                                : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                            }`}
                          >
                            {mg}
                          </button>
                        ))}
                      </div>

                      {pickerGroupFilter === 'Mobilidade' && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {(
                            [
                              { id: 'all', label: 'Toda Mobilidade' },
                              { id: 'reps', label: 'Séries / Repetições' },
                              { id: 'isometria', label: 'Isometria' },
                              { id: 'dinamico', label: 'Along. Dinâmico' },
                              { id: 'estatico', label: 'Along. Estático' },
                            ] as const
                          ).map((sub) => (
                            <button
                              key={sub.id}
                              type="button"
                              onClick={() => setPickerMobilityFilter(sub.id)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                                pickerMobilityFilter === sub.id
                                  ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                  : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                              }`}
                            >
                              {sub.label}
                            </button>
                          ))}
                        </div>
                      )}

                      {pickerGroupFilter === 'RPG' && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {(
                            [
                              { id: 'all', label: 'Todas as Cadeias RPG' },
                              { id: 'cadeia_mestra', label: 'Cadeia Mestra' },
                              { id: 'cadeia_anterior', label: 'Cadeia Anterior' },
                              { id: 'cadeia_posterior', label: 'Cadeia Posterior' },
                              { id: 'cervical', label: 'Cervical / Ombro' },
                              { id: 'lombopelvica', label: 'Lombopélvica' },
                            ] as const
                          ).map((sub) => (
                            <button
                              key={sub.id}
                              type="button"
                              onClick={() => setPickerRpgFilter(sub.id)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                                pickerRpgFilter === sub.id
                                  ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                  : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                              }`}
                            >
                              {sub.label}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#ab9a86]">
                        <span>
                          {replacingExIndex !== null ? (
                            <>
                              Toque em <strong className="text-[#d9ac3c]">Trocar agora</strong> para substituir mantendo séries, RPE e metodologia, ou em <strong className="text-[#d9ac3c]">Configurar</strong> para ajustar antes de confirmar.
                            </>
                          ) : (
                            <>
                              Marque <strong className="text-[#d9ac3c]">✓ Selecionar</strong> em vários exercícios para inserir todos de uma vez, ou toque no nome para configurar um por um.
                            </>
                          )}
                        </span>
                        {batchSelectedEx.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setBatchSelectedEx([])}
                            className="text-[#c0261c] hover:underline font-semibold cursor-pointer"
                          >
                            Limpar selecionados ({batchSelectedEx.length})
                          </button>
                        )}
                      </div>

                      <div className="space-y-2 max-h-[48dvh] overflow-y-auto pr-1">
                        {visibleLib.map((e) => {
                          const pwrInfo = getPercentVariationInfo(e.n);
                          const isBatchSelected = batchSelectedEx.includes(e.n);
                          return (
                            <div
                              key={e.n}
                              className={`w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl border text-left text-sm text-[#f2e8d2] transition-colors ${
                                isBatchSelected
                                  ? 'bg-[#2a1a08] border-[#d9ac3c]'
                                  : 'bg-[#211312] border-[#3b1b18] hover:border-[#d9ac3c]/70'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                {replacingExIndex === null && (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleBatchSelect(e.n)}
                                    className={`w-8 h-8 sm:w-7 sm:h-7 rounded-lg border flex items-center justify-center flex-none cursor-pointer transition-colors ${
                                      isBatchSelected
                                        ? 'bg-[#d9ac3c] border-[#d9ac3c] text-black'
                                        : 'bg-[#150c0c] border-[#3b1b18] text-transparent hover:border-[#d9ac3c]'
                                    }`}
                                    title="Selecionar para inserção em lote"
                                  >
                                    <Check className="w-4 h-4" />
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleSelectExerciseInPicker(e.n)}
                                  className="flex-1 flex items-center gap-3 text-left cursor-pointer min-w-0"
                                >
                                  {e.im && (
                                    <img
                                      src={e.im}
                                      alt=""
                                      className="w-9 h-9 rounded-lg object-cover flex-none"
                                    />
                                  )}
                                  <div className="min-w-0">
                                    <span className="font-semibold block truncate">{e.n}</span>
                                    {pwrInfo ? (
                                      <span className="text-[11px] text-[#d9ac3c] block">
                                        {pwrInfo.baseLift === 'OHP'
                                          ? `Base %1RM: OHP / Press (${Math.round(pwrInfo.defaultFactor * 100)}%)`
                                          : `Base Powerlifting: ${pwrInfo.baseLift} (${Math.round(pwrInfo.defaultFactor * 100)}%)`}
                                      </span>
                                    ) : (
                                      <span className="text-[11px] text-[#ab9a86] block">
                                        {e.g}
                                        {e.g === 'Mobilidade'
                                          ? ` · ${
                                              e.mobilityMode === 'isometria'
                                                ? 'Isometria'
                                                : 'Séries/Reps'
                                            } · ${
                                              e.stretchType === 'estatico'
                                                ? 'Along. Estático'
                                                : 'Along. Dinâmico'
                                            }`
                                          : ''}
                                        {e.defaultRestSec
                                          ? ` · Descanso ${formatRestDuration(e.defaultRestSec)}`
                                          : ''}
                                        {e.defaultMethod && e.defaultMethod !== 'Tradicional'
                                          ? ` · Padrão: ${e.defaultMethod}`
                                          : ''}
                                      </span>
                                    )}
                                  </div>
                                </button>
                              </div>

                              <div className="grid grid-cols-2 sm:flex items-center gap-2 flex-none">
                                <button
                                  type="button"
                                  onClick={() => handleSelectExerciseInPicker(e.n)}
                                  className="min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#d9ac3c] text-xs font-bold cursor-pointer"
                                >
                                  Configurar
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    replacingExIndex !== null
                                      ? handleReplaceExerciseInWorkout(e.n)
                                      : handleAddExerciseToWorkout(e.n)
                                  }
                                  className="min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-lg bg-[#d9ac3c]/15 border border-[#d9ac3c]/50 text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black text-xs font-bold cursor-pointer whitespace-nowrap"
                                  title={
                                    replacingExIndex !== null
                                      ? 'Substituir exercício mantendo a prescrição atual'
                                      : 'Adicionar este exercício direto no treino'
                                  }
                                >
                                  {replacingExIndex !== null ? 'Trocar agora' : '+ Rápido'}
                                </button>
                              </div>
                            </div>
                          );
                        })}

                        {visibleLib.length === 0 && (
                          <div className="p-6 text-center text-xs text-[#ab9a86] bg-[#150c0c] rounded-xl border border-[#3b1b18]">
                            Nenhum exercício encontrado com este filtro.
                          </div>
                        )}

                        {filteredLib.length > visibleLib.length && (
                          <button
                            type="button"
                            onClick={() => setPickerShowAll(true)}
                            className="w-full py-2 rounded-xl bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#d9ac3c] cursor-pointer"
                          >
                            Mostrar todos os {filteredLib.length} exercícios
                          </button>
                        )}
                      </div>

                      {/* Batch Insert Sticky Footer */}
                      {replacingExIndex === null && batchSelectedEx.length > 0 && (
                        <div className="p-3 rounded-xl bg-gradient-to-r from-[#211312] to-[#2a1a08] border border-[#d9ac3c] space-y-2.5 shadow-lg">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#d9ac3c]">
                              ⚡ {batchSelectedEx.length} exercício(s) prontos para inserir no Treino{' '}
                              {activeTab}
                            </span>
                            <span className="text-[10px] text-[#ab9a86]">
                              Ao inserir, todos ficam abertos para editar carga, séries e métodos na hora.
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-1.5 max-h-16 overflow-y-auto">
                            {batchSelectedEx.map((name) => (
                              <span
                                key={name}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#150c0c] border border-[#d9ac3c]/40 text-[11px] text-[#f2e8d2]"
                              >
                                <span>{name}</span>
                                <button
                                  type="button"
                                  onClick={() => handleToggleBatchSelect(name)}
                                  className="text-[#c0261c] hover:text-white cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                            <div>
                              <label className="block text-[10px] text-[#ab9a86] mb-1">
                                Séries × Reps, Isometria ou Minutos para o lote
                              </label>
                              <select
                                value={batchSrPreset}
                                onChange={(e) => setBatchSrPreset(e.target.value)}
                                className="w-full bg-[#150c0c] border border-[#3b1b18] rounded-lg px-2.5 py-1.5 text-xs text-[#f2e8d2]"
                              >
                                <option value="">Automático (4x5 Power / 3x12 Acessório / 3x30s Iso / 20min Cardio)</option>
                                <option value="3x10">3x10</option>
                                <option value="3x12">3x12</option>
                                <option value="3x15">3x15</option>
                                <option value="4x8">4x8</option>
                                <option value="4x10">4x10</option>
                                <option value="4x12">4x12</option>
                                <option value="5x5">5x5</option>
                                <option value="2x30s">2x30s (Isometria)</option>
                                <option value="3x30s">3x30s (Isometria)</option>
                                <option value="3x45s">3x45s (Isometria)</option>
                                <option value="3x60s">3x60s (Isometria)</option>
                                <option value="10min">10min (Cardio)</option>
                                <option value="15min">15min (Cardio)</option>
                                <option value="20min">20min (Cardio)</option>
                                <option value="30min">30min (Cardio)</option>
                                <option value="45min">45min (Cardio)</option>
                                <option value="60min">60min (Cardio)</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] text-[#ab9a86] mb-1">
                                Metodologia inicial para o lote
                              </label>
                              <select
                                value={batchMethod}
                                onChange={(e) =>
                                  setBatchMethod(
                                    e.target.value as 'lib_default' | TrainingMethodology
                                  )
                                }
                                className="w-full bg-[#150c0c] border border-[#3b1b18] rounded-lg px-2.5 py-1.5 text-xs text-[#f2e8d2]"
                              >
                                <option value="lib_default">
                                  Padrão de cada exercício na Biblioteca
                                </option>
                                {METHODOLOGIES.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] text-[#ab9a86] mb-1">
                                Base %1RM para o lote (opcional)
                              </label>
                              <select
                                value={batchRmRef}
                                onChange={(e) => setBatchRmRef(e.target.value)}
                                className="w-full bg-[#150c0c] border border-[#3b1b18] rounded-lg px-2.5 py-1.5 text-xs text-[#f2e8d2]"
                              >
                                <option value="">Automático (Powerlifting/OHP em %)</option>
                                {PERCENT_BASE_LIFT_OPTIONS.map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    Usar % de {opt.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleAddBatchExercisesToWorkout(batchSelectedEx)}
                            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 shadow-md cursor-pointer"
                          >
                            ✔ Inserir Todos de Uma Vez no Treino {activeTab} ({batchSelectedEx.length})
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()
                )}
                </div>
              ) : (
                <>
                  {/* Workout Tabs A B C D E... & Completion Status */}
                  <div
                    className={`flex flex-wrap items-center gap-2 pb-1.5 border-b border-[#3b1b18] ${
                      isSimplifiedStudentPresentation
                        ? 'flex-col justify-center'
                        : 'justify-between'
                    }`}
                  >
                    <div
                      data-no-day-swipe="true"
                      className={`flex gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar py-0.5 min-w-0 max-w-full ${
                        isSimplifiedStudentPresentation
                          ? 'w-full justify-center'
                          : 'flex-1'
                      }`}
                    >
                      {(() => {
                        const workoutAlphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
                        const maxExistingIdx = activeWeek.tr.reduce(
                          (max, t) => Math.max(max, workoutAlphabet.indexOf(t)),
                          -1
                        );
                        const addableUpTo = Math.min(
                          workoutAlphabet.length - 1,
                          Math.max(4, maxExistingIdx + 1)
                        );
                        const addableLetters = workoutAlphabet
                          .slice(0, addableUpTo + 1)
                          .filter((L) => !activeWeek.tr.includes(L));

                        return (
                          <>
                            {activeWeek.tr.map((L, tabIdx) => {
                              const isActive = activeTab === L;
                              const isTabDone = Boolean(activeWeek.completedTabs?.includes(L));
                              if (readOnly && !canStudentOpenWorkoutTab(activeWeek, L)) {
                                return null;
                              }
                              const canDeleteTab =
                                canManageWorkoutTrash && activeWeek.tr.length > 1;
                              const canReorderTabs = !readOnly && activeWeek.tr.length > 1;
                              const isDraggingThis = dragTabState?.fromIndex === tabIdx;
                              const isDropTarget =
                                (dragTabState !== null &&
                                  dragTabState.fromIndex !== tabIdx &&
                                  dragTabState.overIndex === tabIdx) ||
                                (dragExerciseState !== null && dragExerciseState.overTab === L);

                              let shiftPx = 0;
                              if (dragTabState && !isDraggingThis) {
                                if (
                                  dragTabState.fromIndex < dragTabState.overIndex &&
                                  tabIdx > dragTabState.fromIndex &&
                                  tabIdx <= dragTabState.overIndex
                                ) {
                                  shiftPx = -dragTabState.itemWidth;
                                } else if (
                                  dragTabState.fromIndex > dragTabState.overIndex &&
                                  tabIdx >= dragTabState.overIndex &&
                                  tabIdx < dragTabState.fromIndex
                                ) {
                                  shiftPx = dragTabState.itemWidth;
                                }
                              }

                              return (
                                <div
                                  key={L}
                                  ref={(el) => {
                                    tabItemRefs.current[tabIdx] = el;
                                  }}
                                  style={
                                    isDraggingThis
                                      ? {
                                          transform: `translateX(${dragTabState.offsetX}px) scale(1.04)`,
                                          zIndex: 30,
                                          position: 'relative',
                                        }
                                      : shiftPx !== 0
                                      ? {
                                          transform: `translateX(${shiftPx}px)`,
                                          transition: 'transform 160ms ease',
                                        }
                                      : dragTabState
                                      ? {
                                          transition: 'transform 160ms ease',
                                        }
                                      : undefined
                                  }
                                  className="flex items-center flex-none"
                                >
                                  <button
                                    type="button"
                                    onPointerDown={
                                      canReorderTabs
                                        ? (e) => handleTabPointerDown(e, L, tabIdx)
                                        : undefined
                                    }
                                    onClick={() => {
                                      if (justDraggedTabRef.current) return;
                                      const prevTabIdx = activeWeek.tr.indexOf(activeTab);
                                      setSlideDirection(null);
                                      setSwipeOffsetX(0);
                                      setIsSwiping(false);
                                      setDaySlideDirection(
                                        prevTabIdx !== -1 && tabIdx !== prevTabIdx
                                          ? tabIdx > prevTabIdx
                                            ? 'next'
                                            : 'prev'
                                          : null
                                      );
                                      setDaySwipeOffsetX(0);
                                      setIsDaySwiping(false);
                                      setActiveTab(L);
                                      setCurrentExIndex(0);
                                    }}
                                    style={canReorderTabs ? { touchAction: 'pan-y' } : undefined}
                                    title={
                                      canReorderTabs
                                        ? 'Toque para abrir · Aperte e arraste para o lado para trocar os dias'
                                        : undefined
                                    }
                                    className={`px-3 py-1.5 min-h-[38px] text-xs font-bold flex-none flex items-center gap-1.5 ${
                                      isDraggingThis
                                        ? 'transition-none select-none cursor-grabbing ring-2 ring-[#d9ac3c] shadow-xl brightness-110'
                                        : canReorderTabs
                                        ? 'transition-all select-none cursor-grab active:cursor-grabbing'
                                        : 'transition-all cursor-pointer'
                                    } ${isDropTarget ? 'ring-2 ring-[#d9ac3c] scale-105 shadow-lg' : ''} ${
                                      canDeleteTab ? 'rounded-l-xl' : 'rounded-xl'
                                    } ${
                                      isActive
                                        ? 'bg-gradient-to-r from-[#c0261c] to-[#8f1a12] text-white border border-[#d9ac3c] shadow-md'
                                        : isDropTarget
                                        ? 'bg-[#2a2008] border border-[#d9ac3c] text-[#d9ac3c]'
                                        : isTabDone
                                        ? 'bg-[#2a2008] border border-[#d9ac3c]/50 text-[#d9ac3c]'
                                        : 'bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c]'
                                    }`}
                                  >
                                    <span>Treino {L}</span>
                                    {dragExerciseState?.overTab === L && (
                                      <span className="text-[10px] font-extrabold text-[#d9ac3c]">
                                        ⇄ Soltar
                                      </span>
                                    )}
                                    {isTabDone && <span className="text-[10px]">✔</span>}
                                  </button>
                                  {canDeleteTab && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDeleteWorkoutTab(L);
                                      }}
                                      className={`px-2 py-2 rounded-r-xl border border-l-0 text-xs flex items-center justify-center transition-colors cursor-pointer ${
                                        isActive
                                          ? 'bg-[#8f1a12] border-[#d9ac3c] text-white/90 hover:bg-[#c0261c] hover:text-white'
                                          : 'bg-[#1a0e0d] border-[#3b1b18] text-[#ab9a86] hover:text-[#f87171] hover:border-[#c0261c]'
                                      }`}
                                      title={`Excluir Treino ${L}`}
                                      aria-label={`Excluir Treino ${L}`}
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                            {!readOnly &&
                              addableLetters.map((L) => (
                                <button
                                  key={`add-${L}`}
                                  type="button"
                                  onClick={() => {
                                    updateStudent((st) => {
                                      const w = st.weeks[activeWeekIndex];
                                      if (!w.tr.includes(L)) {
                                        w.tr.push(L);
                                        w.tr.sort();
                                      }
                                    });
                                    setSlideDirection(null);
                                    setSwipeOffsetX(0);
                                    setIsSwiping(false);
                                    setDaySlideDirection('next');
                                    setDaySwipeOffsetX(0);
                                    setIsDaySwiping(false);
                                    setActiveTab(L);
                                    setCurrentExIndex(0);
                                    appToast(`Treino ${L} adicionado!`, 'success');
                                  }}
                                  className="px-3 py-2 rounded-xl text-xs font-semibold border border-dashed border-[#d9ac3c]/60 text-[#d9ac3c] hover:border-[#d9ac3c] hover:bg-[#d9ac3c]/10 flex-none cursor-pointer transition-colors"
                                  title={`Adicionar Treino ${L}`}
                                >
                                  + {L}
                                </button>
                              ))}
                          </>
                        );
                      })()}
                    </div>

                    {/* Finish Current Workout Tab (Student only) vs Prescription Status (Coach) */}
                    {readOnly ? (
                      <button
                        type="button"
                        onClick={() => activeWeekIndex !== null && handleFinishWorkoutTab(activeWeekIndex, activeTab)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm flex-none whitespace-nowrap ${
                          activeWeek.completedTabs?.includes(activeTab)
                            ? 'bg-[#211312] border border-[#3b1b18] text-[#d9ac3c]'
                            : 'bg-[#d9ac3c] text-black hover:brightness-110'
                        }`}
                      >
                        {activeWeek.completedTabs?.includes(activeTab) ? (
                          <><span>↺ Reabrir Treino {activeTab}</span></>
                        ) : (
                          <><span>✔ Concluir Treino {activeTab}</span></>
                        )}
                      </button>
                    ) : (
                      <span
                        className={`min-h-[36px] px-2.5 py-1 rounded-xl text-xs font-semibold flex items-center gap-1.5 flex-none border shadow-sm ${
                          activeWeek.completedTabs?.includes(activeTab) || activeWeek.fin
                            ? 'bg-[#2a2008] border-[#d9ac3c]/50 text-[#d9ac3c]'
                            : 'bg-[#180f0e] border-[#3b1b18] text-[#ab9a86]'
                        }`}
                      >
                        {activeWeek.completedTabs?.includes(activeTab) || activeWeek.fin
                          ? `✔ Treino ${activeTab} Concluído`
                          : `Prescrição Ativa`}
                      </span>
                    )}

                  </div>

                  {/* Swipe-Enabled Weekly Day Sheet Container (compact summary by default when embedded on Inicio) */}
                  {studentHomeEmbedded && !isEmbeddedWorkoutExpanded ? (
                    <div className="space-y-2.5 pt-1">
                      {tabExercises.length === 0 ? (
                        <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-center text-xs text-[#ab9a86]">
                          Nenhum exercício prescrito para o Treino {activeTab}.
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {tabExercises.map((exItem, exIdx) => {
                            const totalS = getExerciseSetsCount(exItem, store.lib);
                            const dnMap = exItem.dn || {};
                            const doneS = Object.keys(dnMap).filter((k) => k.startsWith('s') && dnMap[k]).length;
                            const doneEx = totalS > 0 && doneS >= totalS;
                            return (
                              <button
                                key={`${activeTab}_chip_${exIdx}_${exItem.n}`}
                                type="button"
                                onClick={() =>
                                  readOnly && onRequestFullscreen
                                    ? onRequestFullscreen(activeWeekIndex, activeTab, exIdx)
                                    : setIsEmbeddedWorkoutExpanded(true)
                                }
                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors ${
                                  doneEx
                                    ? 'bg-[#2a2008] border-[#d9ac3c]/60 text-[#d9ac3c]'
                                    : 'bg-[#160d0d] border-[#3b1b18] hover:border-[#d9ac3c]/50 text-[#f2e8d2]'
                                }`}
                              >
                                <span className="font-semibold truncate max-w-[170px] sm:max-w-[240px]">
                                  {exIdx + 1}. {exItem.n}
                                </span>
                                <span className="text-[10px] text-[#ab9a86] tabular-nums">
                                  {doneS}/{totalS}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#ab9a86]">
                        <span>
                          Toque em um exercício para iniciar ou clique em &quot;Exercícios&quot; para editar na tela inicial.
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsEmbeddedWorkoutExpanded(true)}
                          className="text-[#d9ac3c] font-semibold hover:underline cursor-pointer"
                        >
                          Expandir lista completa →
                        </button>
                      </div>
                    </div>
                  ) : (() => {
                    const activeTabIdx = activeWeek.tr.indexOf(activeTab);
                    const prevCandidate = activeTabIdx > 0 ? activeWeek.tr[activeTabIdx - 1] : null;
                    const nextCandidate =
                      activeTabIdx !== -1 && activeTabIdx < activeWeek.tr.length - 1
                        ? activeWeek.tr[activeTabIdx + 1]
                        : null;
                    const prevDayLetter =
                      prevCandidate && canStudentOpenWorkoutTab(activeWeek, prevCandidate)
                        ? prevCandidate
                        : null;
                    const nextDayLetter =
                      nextCandidate && canStudentOpenWorkoutTab(activeWeek, nextCandidate)
                        ? nextCandidate
                        : null;

                    return (
                      <div
                        className="relative overflow-x-clip touch-pan-y space-y-3.5 sm:space-y-4"
                        onClickCapture={(e) => {
                          if (justSwipedDayRef.current) {
                            e.preventDefault();
                            e.stopPropagation();
                            justSwipedDayRef.current = false;
                          }
                        }}
                        onTouchStart={(e) => {
                          if (e.touches.length !== 1) return;
                          if (!canStartDaySwipe(e.target as HTMLElement | null, e.currentTarget, false)) {
                            dayTouchStartRef.current = null;
                            return;
                          }
                          dayTouchStartRef.current = {
                            x: e.touches[0].clientX,
                            y: e.touches[0].clientY,
                            time: Date.now(),
                            lockedAxis: null,
                          };
                        }}
                        onTouchMove={(e) => {
                          if (!dayTouchStartRef.current || e.touches.length !== 1) return;
                          const dx = e.touches[0].clientX - dayTouchStartRef.current.x;
                          const dy = e.touches[0].clientY - dayTouchStartRef.current.y;

                          if (!dayTouchStartRef.current.lockedAxis) {
                            if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
                            dayTouchStartRef.current.lockedAxis =
                              Math.abs(dx) > Math.abs(dy) * 1.25 ? 'x' : 'y';
                          }

                          if (dayTouchStartRef.current.lockedAxis !== 'x') return;

                          const atStartEdge = !prevDayLetter && dx > 0;
                          const atEndEdge = !nextDayLetter && dx < 0;
                          const damped =
                            atStartEdge || atEndEdge
                              ? Math.max(-36, Math.min(36, dx * 0.25))
                              : Math.max(-160, Math.min(160, dx * 0.85));

                          setIsDaySwiping(true);
                          setDaySwipeOffsetX(damped);
                        }}
                        onTouchEnd={(e) => {
                          if (!dayTouchStartRef.current || e.changedTouches.length === 0) {
                            setIsDaySwiping(false);
                            setDaySwipeOffsetX(0);
                            return;
                          }
                          const dx = e.changedTouches[0].clientX - dayTouchStartRef.current.x;
                          const dy = e.changedTouches[0].clientY - dayTouchStartRef.current.y;
                          const elapsed = Math.max(1, Date.now() - dayTouchStartRef.current.time);
                          const velocity = Math.abs(dx) / elapsed;
                          const axis = dayTouchStartRef.current.lockedAxis;
                          dayTouchStartRef.current = null;

                          const isHorizontalSwipe =
                            axis === 'x' ||
                            (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4);
                          const triggered =
                            isHorizontalSwipe &&
                            (Math.abs(dx) > 54 || (Math.abs(dx) > 28 && velocity > 0.35));

                          if (triggered) {
                            if (dx < 0 && nextDayLetter && switchWorkoutTabByDelta(1)) {
                              justSwipedDayRef.current = true;
                              window.setTimeout(() => {
                                justSwipedDayRef.current = false;
                              }, 250);
                              return;
                            }
                            if (dx > 0 && prevDayLetter && switchWorkoutTabByDelta(-1)) {
                              justSwipedDayRef.current = true;
                              window.setTimeout(() => {
                                justSwipedDayRef.current = false;
                              }, 250);
                              return;
                            }
                          }

                          setIsDaySwiping(false);
                          setDaySwipeOffsetX(0);
                        }}
                        onTouchCancel={() => {
                          dayTouchStartRef.current = null;
                          setIsDaySwiping(false);
                          setDaySwipeOffsetX(0);
                        }}
                        onPointerDown={(e) => {
                          if (e.pointerType !== 'mouse' || e.button !== 0) return;
                          if (!canStartDaySwipe(e.target as HTMLElement | null, e.currentTarget, true)) {
                            return;
                          }
                          dayMouseDragCleanupRef.current?.();
                          const startX = e.clientX;
                          const startY = e.clientY;
                          const startTime = Date.now();
                          let lockedAxis: 'x' | 'y' | null = null;
                          const pointerId = e.pointerId;

                          const cleanupMouse = () => {
                            window.removeEventListener('pointermove', onMouseMove);
                            window.removeEventListener('pointerup', onMouseEnd);
                            window.removeEventListener('pointercancel', onMouseEnd);
                            dayMouseDragCleanupRef.current = null;
                          };

                          const onMouseMove = (ev: PointerEvent) => {
                            if (ev.pointerId !== pointerId) return;
                            const dx = ev.clientX - startX;
                            const dy = ev.clientY - startY;

                            if (!lockedAxis) {
                              if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
                              lockedAxis = Math.abs(dx) > Math.abs(dy) * 1.35 ? 'x' : 'y';
                              if (lockedAxis === 'y') {
                                cleanupMouse();
                                return;
                              }
                              try {
                                window.getSelection()?.removeAllRanges?.();
                              } catch {}
                            }

                            const atStartEdge = !prevDayLetter && dx > 0;
                            const atEndEdge = !nextDayLetter && dx < 0;
                            const damped =
                              atStartEdge || atEndEdge
                                ? Math.max(-36, Math.min(36, dx * 0.25))
                                : Math.max(-160, Math.min(160, dx * 0.85));

                            setIsDaySwiping(true);
                            setDaySwipeOffsetX(damped);
                          };

                          const onMouseEnd = (ev: PointerEvent) => {
                            if (ev.pointerId !== pointerId) return;
                            cleanupMouse();
                            const dx = ev.clientX - startX;
                            const elapsed = Math.max(1, Date.now() - startTime);
                            const velocity = Math.abs(dx) / elapsed;
                            const triggered =
                              lockedAxis === 'x' &&
                              (Math.abs(dx) > 54 || (Math.abs(dx) > 28 && velocity > 0.35));

                            if (triggered) {
                              if (dx < 0 && nextDayLetter && switchWorkoutTabByDelta(1)) {
                                justSwipedDayRef.current = true;
                                window.setTimeout(() => {
                                  justSwipedDayRef.current = false;
                                }, 250);
                                return;
                              }
                              if (dx > 0 && prevDayLetter && switchWorkoutTabByDelta(-1)) {
                                justSwipedDayRef.current = true;
                                window.setTimeout(() => {
                                  justSwipedDayRef.current = false;
                                }, 250);
                                return;
                              }
                            }

                            setIsDaySwiping(false);
                            setDaySwipeOffsetX(0);
                          };

                          dayMouseDragCleanupRef.current = cleanupMouse;
                          window.addEventListener('pointermove', onMouseMove);
                          window.addEventListener('pointerup', onMouseEnd);
                          window.addEventListener('pointercancel', onMouseEnd);
                        }}
                      >
                        {/* Live Day-Switch Peek Indicator Pills while dragging */}
                        {daySwipeOffsetX > 18 && prevDayLetter && (
                          <div className="pointer-events-none fixed sm:absolute left-3 top-1/2 -translate-y-1/2 z-30 px-3.5 py-2.5 rounded-xl bg-[#211312]/95 border border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] shadow-xl flex items-center gap-1.5">
                            <ChevronLeft className="w-4 h-4" />
                            <span>Treino {prevDayLetter}</span>
                          </div>
                        )}
                        {daySwipeOffsetX < -18 && nextDayLetter && (
                          <div className="pointer-events-none fixed sm:absolute right-3 top-1/2 -translate-y-1/2 z-30 px-3.5 py-2.5 rounded-xl bg-[#211312]/95 border border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] shadow-xl flex items-center gap-1.5">
                            <span>Treino {nextDayLetter}</span>
                            <ChevronRight className="w-4 h-4" />
                          </div>
                        )}

                        {activeWeek.tr.length > 1 && (
                          <div className="hidden sm:flex md:hidden items-center justify-between gap-2 px-1 text-[11px] text-[#ab9a86]">
                            <button
                              type="button"
                              disabled={!prevDayLetter}
                              onClick={() => switchWorkoutTabByDelta(-1)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#18100d] border border-[#3b1b18] text-[#f2e8d2] disabled:opacity-30 disabled:cursor-not-allowed hover:border-[#d9ac3c] cursor-pointer transition-colors"
                              title={prevDayLetter ? `Ir para Treino ${prevDayLetter}` : undefined}
                            >
                              <ChevronLeft className="w-3.5 h-3.5 text-[#d9ac3c]" />
                              <span>{prevDayLetter ? `Treino ${prevDayLetter}` : 'Início'}</span>
                            </button>
                            <span className="text-center text-[#c2b29d] font-medium truncate">
                              ← Deslize para trocar de dia ({activeTabIdx + 1}/{activeWeek.tr.length}) →
                            </span>
                            <button
                              type="button"
                              disabled={!nextDayLetter}
                              onClick={() => switchWorkoutTabByDelta(1)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#18100d] border border-[#3b1b18] text-[#f2e8d2] disabled:opacity-30 disabled:cursor-not-allowed hover:border-[#d9ac3c] cursor-pointer transition-colors"
                              title={nextDayLetter ? `Ir para Treino ${nextDayLetter}` : undefined}
                            >
                              <span>{nextDayLetter ? `Treino ${nextDayLetter}` : 'Fim'}</span>
                              <ChevronRight className="w-3.5 h-3.5 text-[#d9ac3c]" />
                            </button>
                          </div>
                        )}

                        <div
                          key={`${activeWeekIndex}-${activeTab}`}
                          style={{
                            transform: daySwipeOffsetX ? `translateX(${daySwipeOffsetX}px)` : undefined,
                            opacity: isDaySwiping
                              ? Math.max(0.76, 1 - Math.abs(daySwipeOffsetX) / 460)
                              : 1,
                            transition: isDaySwiping
                              ? 'none'
                              : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
                          }}
                          className={`space-y-3.5 sm:space-y-4 ${
                            !isDaySwiping && daySlideDirection === 'next'
                              ? 'animate-slide-next'
                              : !isDaySwiping && daySlideDirection === 'prev'
                              ? 'animate-slide-prev'
                              : ''
                          }`}
                        >
                  {/* Mode Switcher Bar (Todos vs 1 por vez) */}
                  {(() => {
                    const workoutExercises = activeWeek.ex
                      .map((x, j) => ({ x, j }))
                      .filter(({ x }) => x.d === activeTab);
                    const safeExIndex = workoutExercises.length > 0
                      ? Math.min(Math.max(0, currentExIndex), workoutExercises.length - 1)
                      : 0;

                    const renderExerciseCard = (
                      item: { x: ExerciseSetItem; j: number },
                      idxInWorkout: number,
                      isFocus: boolean
                    ) => {
                      const { x, j } = item;
                      const resolvedRm = getResolvedExerciseRM(student, x);
                      const targetLoad = getExerciseLoad(student, x);
                      const methodMeta = getMethodologyMeta(x.method);
                      const equipMeta = getEquipmentMeta(x.equip);
                      const libItem = getLibItem(x.n);
                      const videoLibItem = getVideoLibItem(x.n);
                      const hasExerciseVideo = Boolean(
                        videoLibItem &&
                          ((videoLibItem.v && !isNonDirectSearchVideoUrl(videoLibItem.v)) ||
                            videoLibItem.vf)
                      );
                      const isCardio = isCardioExercise(x.n, store.lib);
                      const isMobility =
                        libItem?.g === 'Mobilidade' ||
                        Boolean(x.mobilityMode) ||
                        Boolean(x.stretchType) ||
                        isMobilityExercise(x.n, store.lib);
                      const effectiveMobilityMode: MobilityPrescriptionMode =
                        x.mobilityMode ||
                        libItem?.mobilityMode ||
                        (/^\d+\s*(?:x\s*\d+\s*)?(?:s|seg)/i.test(x.sr || '') ? 'isometria' : 'reps');
                      const effectiveStretchType: StretchType =
                        x.stretchType || libItem?.stretchType || 'dinamico';
                      const isIsoMobility = effectiveMobilityMode === 'isometria';
                      const hasExplicitRmBase = Boolean(x.rmRef && x.rmRef !== 'manual');
                      const isLockedPercentLift =
                        (isPercentCapableExercise(x.n) || hasExplicitRmBase) &&
                        x.p > 0 &&
                        resolvedRm.rm > 0;
                      const isAccessory = !isLockedPercentLift;
                      const progressionText = getDefaultProgressionInstruction(
                        x,
                        isAccessory,
                        isCardio,
                        isMobility
                      );
                      const fixedTechNote = student.techniqueNotes?.[x.n] || '';
                      const failure = x.fl;
                      const failurePlan = failure
                        ? getFailureRecoveryPlan(failure, x, isAccessory)
                        : null;
                      const parsedRx = parseExercisePrescription(
                        x.sr,
                        isCardio,
                        isIsoMobility
                      );
                      const setsCount = parsedRx.setsCount;
                      const effectiveSetsCount =
                        !parsedRx.isDuration && x.actualSets && x.actualSets > 0
                          ? x.actualSets
                          : setsCount;
                      const repsCount = parsedRx.repsOrMinutes;
                      const doneMap = x.dn || {};
                      const effectiveRestSec = getRecommendedRestSeconds(
                        x,
                        libItem,
                        student.defaultRestSec,
                        's'
                      );

                      // Warm-up routine calculation based on day's work sets (skipped for duration cardio & mobility)
                      const warmupRoutine = generateWarmupRoutine(
                        targetLoad,
                        x.n,
                        repsCount,
                        studentRoundingStep
                      );
                      const warmupSuggestions: WarmupSetSuggestion[] =
                        x.wl && x.wl.length > 0
                          ? x.wl.map(([wKg, wReps], idx) => {
                              const matched = warmupRoutine.sets[idx];
                              return {
                                kg: wKg,
                                reps: wReps,
                                pct:
                                  targetLoad > 0
                                    ? Math.round((wKg / targetLoad) * 100)
                                    : matched?.pct || 50,
                                restSec: matched?.restSec || (idx === (x.wl?.length || 1) - 1 ? 60 : 45),
                                cue:
                                  x.wlCustom
                                    ? 'Aquecimento definido pelo treinador'
                                    : matched?.cue || 'Série preparatória',
                              };
                            })
                          : warmupRoutine.sets;

                      // Back-off & methodology sequence steps (pre-calculated for student & coach)
                      const boCfg = resolveTopSetBackOffConfig(
                        student,
                        x,
                        targetLoad,
                        repsCount,
                        studentRoundingStep
                      );
                      const methodSeqSteps =
                        !isCardio && !isMobility
                          ? getMethodologySequenceSteps(
                              student,
                              x,
                              targetLoad,
                              effectiveSetsCount,
                              repsCount,
                              studentRoundingStep
                            )
                          : [];

                      // Done count
                      const doneWorkingCount = Array.from({ length: effectiveSetsCount }).filter(
                        (_, sIdx) => doneMap[`s${sIdx}`]
                      ).length;
                      const isAllDone = effectiveSetsCount > 0 && doneWorkingCount >= effectiveSetsCount;
                      const isCollapsed = !isFocus && !!collapsedExercises[j];
                      const isCardObsVisible =
                        cardObsOverrides[j] !== undefined ? cardObsOverrides[j] : showObsDetails;
                      const isCardFullInfo =
                        !readOnly ||
                        (!isSimplifiedStudentPresentation &&
                          (cardInfoOverrides[j] !== undefined
                            ? cardInfoOverrides[j]
                            : effectiveStudentExecutionView === 'full'));
                      const isCardSetsOnly = readOnly && !isCardFullInfo;

                      // Recorded RPE subtle green-to-red color-coding
                      const rpeStats = getExerciseRecordedRpeStats(x);
                      const rpeStyle =
                        rpeStats.effectiveRpe !== null
                          ? getRpeColorStyle(rpeStats.effectiveRpe)
                          : null;

                      const nextPendingSetIdx = Array.from({ length: effectiveSetsCount }).findIndex(
                        (_, sIdx) => !doneMap[`s${sIdx}`]
                      );
                      const nextPendingSetLabel =
                        nextPendingSetIdx >= 0
                          ? parsedRx.unitLabel === 'min'
                            ? effectiveSetsCount === 1
                              ? 'o cardio'
                              : `o bloco ${nextPendingSetIdx + 1}`
                            : parsedRx.isIsometry
                            ? `a isometria ${nextPendingSetIdx + 1}`
                            : `a série ${nextPendingSetIdx + 1}`
                          : null;

                      const isThisCardDragging = !isFocus && dragExerciseState?.fromJ === j;
                      const isThisCardDropTarget =
                        !isFocus &&
                        dragExerciseState !== null &&
                        dragExerciseState.fromJ !== j &&
                        dragExerciseState.overJ === j;
                      const isOtherCardDuringDrag =
                        !isFocus &&
                        dragExerciseState !== null &&
                        dragExerciseState.fromJ !== j &&
                        dragExerciseState.overJ !== j;

                      const baseCardStyle: React.CSSProperties | undefined = rpeStyle
                        ? {
                            backgroundImage: rpeStyle.bgGradient,
                            borderColor: rpeStyle.borderColor,
                          }
                        : undefined;
                      const combinedCardStyle: React.CSSProperties | undefined = isThisCardDragging
                        ? {
                            ...(baseCardStyle || {}),
                            transform: `translate3d(${dragExerciseState.offsetX}px, ${dragExerciseState.offsetY}px, 0) scale(1.015)`,
                            zIndex: 40,
                            position: 'relative',
                          }
                        : baseCardStyle;

                      return (
                        <div
                          key={j}
                          ref={(el) => {
                            if (!isFocus) {
                              if (el) exerciseCardRefs.current[j] = el;
                              else delete exerciseCardRefs.current[j];
                            }
                          }}
                          style={combinedCardStyle}
                          className={`rounded-2xl border ${
                            isThisCardDragging
                              ? 'transition-none select-none shadow-2xl ring-2 ring-[#d9ac3c] border-[#d9ac3c] opacity-95'
                              : isThisCardDropTarget
                              ? 'transition-all duration-150 ring-2 ring-[#d9ac3c] border-[#d9ac3c] bg-[#21150e] shadow-xl scale-[1.01]'
                              : isOtherCardDuringDrag
                              ? 'transition-all duration-150 border-dashed border-[#d9ac3c]/40 opacity-90'
                              : 'transition-all duration-200'
                          } ${
                            isFocus
                              ? 'p-3.5 sm:p-5 bg-gradient-to-b from-[#180d0c] to-[#100706] border-[#d9ac3c] shadow-xl'
                              : isAllDone
                              ? 'p-3.5 sm:p-4 bg-[#140c0b] border-[#d9ac3c]/40 hover:border-[#d9ac3c]/70'
                              : 'p-3.5 sm:p-4 bg-[#140b0a] border-[#3b1b18] hover:border-[#d9ac3c]/45 shadow-md'
                          } space-y-3`}
                        >
                          {isThisCardDropTarget && dragExerciseState && (
                            <div className="px-3 py-1.5 rounded-xl bg-[#d9ac3c]/20 border border-[#d9ac3c] text-[#d9ac3c] text-[11px] font-bold flex items-center justify-between gap-2 animate-fade-in">
                              <span className="truncate">
                                ⇄ Soltar aqui para trocar com #{dragExerciseState.fromOrderIdx + 1}{' '}
                                ({dragExerciseState.name})
                              </span>
                            </div>
                          )}

                          {/* Card Header (Clean, Aligned & Ergonomic) */}
                          <div className="flex flex-col gap-2.5">
                            {/* Row 1: Identity + Drag Handle + Progress + Quick Controls */}
                            <div
                              className={`flex flex-wrap items-start justify-between gap-x-2 gap-y-1.5 ${
                                !isFocus ? 'cursor-pointer' : ''
                              }`}
                              onClick={() => {
                                if (!isFocus) {
                                  if (accordionOnlyOne) {
                                    setCollapsedExercises((prev) => {
                                      const next: Record<number, boolean> = {};
                                      workoutExercises.forEach((we) => {
                                        if (we.j !== j) next[we.j] = true;
                                      });
                                      next[j] = !prev[j];
                                      return next;
                                    });
                                  } else {
                                    setCollapsedExercises((prev) => ({ ...prev, [j]: !prev[j] }));
                                  }
                                }
                              }}
                            >
                              <div className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1">
                                {libItem?.im && isCardFullInfo && (
                                  <img
                                    src={libItem.im}
                                    alt=""
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenImageZoom(x.n);
                                    }}
                                    className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl object-cover border border-[#d9ac3c]/70 cursor-pointer flex-none"
                                  />
                                )}
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {!readOnly && !isFocus && (workoutExercises.length > 1 || activeWeek.tr.length > 1) && (
                                      <button
                                        type="button"
                                        data-no-day-swipe="true"
                                        data-no-swipe="true"
                                        onClick={(e) => e.stopPropagation()}
                                        onPointerDown={(e) =>
                                          handleExerciseDragPointerDown(e, j, idxInWorkout, x.n)
                                        }
                                        style={{ touchAction: 'none' }}
                                        title="Segurar e soltar sobre outro exercício para trocar de lado/posição ou sobre uma aba de treino"
                                        aria-label={`Segurar e mover ${x.n}`}
                                        className={`min-h-[28px] px-2 py-0.5 rounded-lg border flex items-center gap-1 text-[10px] font-bold select-none shrink-0 transition-colors ${
                                          isThisCardDragging
                                            ? 'bg-[#d9ac3c] text-black border-[#d9ac3c] cursor-grabbing shadow-md'
                                            : 'bg-[#1f1210] border-[#d9ac3c]/45 text-[#d9ac3c] hover:bg-[#d9ac3c]/15 hover:border-[#d9ac3c] cursor-grab active:cursor-grabbing'
                                        }`}
                                      >
                                        <GripVertical className="w-3.5 h-3.5 shrink-0" />
                                        <span>Segurar</span>
                                      </button>
                                    )}
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#ab9a86] tabular-nums">
                                      Exercício {idxInWorkout + 1}/{workoutExercises.length}
                                    </span>
                                    {equipMeta && (
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${equipMeta.badgeBg} ${equipMeta.badgeBorder}`}
                                        style={{ color: equipMeta.color }}
                                        title={equipMeta.label}
                                      >
                                        {equipMeta.badge}
                                      </span>
                                    )}
                                    {methodMeta && (x.method && x.method !== 'Tradicional') && (() => {
                                      const hdrPairSummary = formatMethodPairSummary(x);
                                      return readOnly ? (
                                        <span
                                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${methodMeta.badgeBg} ${methodMeta.badgeBorder}`}
                                          style={{ color: methodMeta.color }}
                                        >
                                          {methodMeta.shortLabel}
                                          {hdrPairSummary ? ` · ${hdrPairSummary}` : ''}
                                        </span>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setOpenMethodPanels((prev) => ({
                                              ...prev,
                                              [j]: !prev[j],
                                            }));
                                          }}
                                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer hover:brightness-110 transition-all ${methodMeta.badgeBg} ${methodMeta.badgeBorder}`}
                                          style={{ color: methodMeta.color }}
                                          title="Abrir ou alterar opções de metodologia deste exercício"
                                        >
                                          {methodMeta.shortLabel}
                                          {hdrPairSummary ? ` · ${hdrPairSummary}` : ''}
                                        </button>
                                      );
                                    })()}
                                    {!methodMeta && !readOnly && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setOpenMethodPanels((prev) => ({
                                            ...prev,
                                            [j]: !prev[j],
                                          }));
                                        }}
                                        className="px-1.5 py-0.5 rounded text-[10px] font-semibold border border-[#3b1b18] bg-[#1a110e] text-[#ab9a86] hover:text-[#d9ac3c] hover:border-[#d9ac3c]/60 cursor-pointer transition-colors"
                                        title="Escolher metodologia (Drop Set, Cluster, Bi-Set, etc.)"
                                      >
                                        + Metodologia
                                      </button>
                                    )}
                                  </div>

                                  <div className="flex items-center justify-between gap-2">
                                    <div className="min-w-0 flex-1">
                                      {!readOnly ? (
                                        <strong
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            openSwapExercisePicker(j);
                                          }}
                                          className={`text-[#f2e8d2] font-bold leading-tight break-words cursor-pointer hover:text-[#d9ac3c] transition-colors block ${
                                            workoutFontScale === 'extra'
                                              ? 'text-xl sm:text-2xl text-amber-100'
                                              : workoutFontScale === 'large'
                                              ? 'text-lg sm:text-xl'
                                              : 'text-base sm:text-lg'
                                          }`}
                                          title={`Clique para trocar ${x.n} sem excluir`}
                                        >
                                          {x.n}
                                        </strong>
                                      ) : (
                                        <strong className={`text-[#f2e8d2] font-bold leading-tight break-words block ${
                                          workoutFontScale === 'extra'
                                            ? 'text-xl sm:text-2xl text-amber-100'
                                            : workoutFontScale === 'large'
                                            ? 'text-lg sm:text-xl'
                                            : 'text-base sm:text-lg'
                                        }`}>
                                          {x.n}
                                        </strong>
                                      )}
                                    </div>
                                    {!readOnly && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openSwapExercisePicker(j);
                                        }}
                                        className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#211312] border border-[#d9ac3c]/50 text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                                        title={`Trocar exercício ${x.n} sem excluir`}
                                        aria-label={`Trocar exercício ${x.n}`}
                                      >
                                        <ArrowLeftRight className="w-3 h-3" />
                                        <span>Trocar</span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 pt-0.5 ml-auto">
                                {isCardSetsOnly && hasExerciseVideo && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const nextOpen = !openInlineVideoCards[j];
                                      setOpenInlineVideoCards((prev) => ({
                                        ...prev,
                                        [j]: nextOpen,
                                      }));
                                    }}
                                    className={`px-2 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                                      openInlineVideoCards[j]
                                        ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                        : 'bg-[#1a100e] text-[#d9ac3c] border-[#3b1b18] hover:border-[#d9ac3c]'
                                    }`}
                                    title="Assistir vídeo de execução"
                                  >
                                    <Play className="w-3 h-3 fill-current" />
                                    <span className="hidden sm:inline">Vídeo</span>
                                  </button>
                                )}
                                {isCardSetsOnly && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setCardObsOverrides((prev) => ({
                                        ...prev,
                                        [j]: !isCardObsVisible,
                                      }));
                                    }}
                                    className={`px-2 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                                      isCardObsVisible
                                        ? 'bg-[#d9ac3c]/20 border-[#d9ac3c] text-[#d9ac3c]'
                                        : 'bg-[#1a100e] border-[#3b1b18] text-[#ab9a86] hover:text-[#d9ac3c] hover:border-[#d9ac3c]/50'
                                    }`}
                                    title={
                                      isCardObsVisible
                                        ? 'Ocultar comentários e sugestões'
                                        : 'Ver comentários e sugestões deste exercício'
                                    }
                                  >
                                    <MessageSquare className="w-3 h-3 shrink-0" />
                                    <span className="hidden sm:inline">
                                      {isCardObsVisible ? 'Ocultar comentários' : 'Comentários'}
                                    </span>
                                  </button>
                                )}
                                {readOnly && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setCardInfoOverrides((prev) => ({
                                        ...prev,
                                        [j]: !isCardFullInfo,
                                      }));
                                    }}
                                    className={`px-2 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                                      isCardFullInfo
                                        ? 'bg-[#211312] border-[#d9ac3c]/40 text-[#ab9a86] hover:text-[#d9ac3c]'
                                        : 'bg-[#1a100e] border-[#d9ac3c]/50 text-[#d9ac3c] hover:bg-[#d9ac3c]/15'
                                    }`}
                                    title={
                                      isCardFullInfo
                                        ? 'Ocultar informações e mostrar só as séries para marcar rápido'
                                        : 'Visualizar todas as informações, carga alvo, descanso e vídeo'
                                    }
                                  >
                                    {isCardFullInfo ? (
                                      <EyeOff className="w-3 h-3 shrink-0" />
                                    ) : (
                                      <Eye className="w-3 h-3 shrink-0" />
                                    )}
                                    <span>{isCardFullInfo ? 'Só séries' : 'Ver info'}</span>
                                  </button>
                                )}
                                {effectiveSetsCount > 0 && (
                                  <span
                                    className={`px-2 py-1 rounded-lg text-[11px] font-bold tabular-nums border whitespace-nowrap ${
                                      isAllDone
                                        ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                        : 'bg-[#1a100e] text-[#d9ac3c] border-[#3b1b18]'
                                    }`}
                                  >
                                    {isAllDone ? `✔ ${doneWorkingCount}/${effectiveSetsCount}` : `${doneWorkingCount}/${effectiveSetsCount}`}
                                  </span>
                                )}
                                {!isFocus && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (accordionOnlyOne) {
                                        setCollapsedExercises((prev) => {
                                          const next: Record<number, boolean> = {};
                                          workoutExercises.forEach((we) => {
                                            if (we.j !== j) next[we.j] = true;
                                          });
                                          next[j] = !prev[j];
                                          return next;
                                        });
                                      } else {
                                        setCollapsedExercises((prev) => ({ ...prev, [j]: !prev[j] }));
                                      }
                                    }}
                                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#3b1b18] cursor-pointer"
                                    title={isCollapsed ? 'Expandir exercício' : 'Recolher exercício'}
                                    aria-label={isCollapsed ? 'Expandir exercício' : 'Recolher exercício'}
                                  >
                                    {isCollapsed ? (
                                      <ChevronDown className="w-4 h-4" />
                                    ) : (
                                      <ChevronUp className="w-4 h-4" />
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Row 2: Scannable 2x2 / 4-col Prescription Grid (Clear Student Guidance) */}
                            {isCardFullInfo && (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2">
                              <div className="px-2.5 py-1.5 rounded-lg bg-[#19100e] border border-[#3b1b18]/80 min-w-0">
                                <span className="block text-[10px] uppercase tracking-wider text-[#ab9a86] truncate">
                                  {parsedRx.unitLabel === 'min'
                                    ? 'Duração'
                                    : parsedRx.isIsometry
                                    ? 'Isometria'
                                    : 'Prescrição'}
                                </span>
                                <span className="block text-xs sm:text-sm font-bold text-[#f2e8d2] tabular-nums truncate">
                                  {parsedRx.isDuration
                                    ? parsedRx.displaySummary
                                    : `${effectiveSetsCount} × ${x.actualReps || repsCount} reps`}
                                </span>
                              </div>

                              <div className="px-2.5 py-1.5 rounded-lg bg-[#19100e] border border-[#3b1b18]/80 min-w-0">
                                <span className="block text-[10px] uppercase tracking-wider text-[#ab9a86] truncate">
                                  {isMobility ? 'Tipo' : 'Carga Alvo'}
                                </span>
                                <span className="block text-xs sm:text-sm font-bold text-[#d9ac3c] tabular-nums truncate">
                                  {isMobility
                                    ? effectiveStretchType === 'estatico'
                                      ? 'Along. Estático'
                                      : 'Along. Dinâmico'
                                    : targetLoad > 0
                                    ? `${targetLoad} kg`
                                    : x.targetLoadGoal && x.targetLoadGoal > 0
                                    ? `${x.targetLoadGoal} kg`
                                    : 'Carga livre'}
                                  {!isMobility && x.p > 0 && resolvedRm.rm > 0 ? (
                                    <span className="text-[10px] font-semibold text-[#ab9a86] ml-1">
                                      ({x.p}%)
                                    </span>
                                  ) : null}
                                </span>
                                {!isMobility &&
                                  x.targetLoadGoal &&
                                  x.targetLoadGoal > 0 &&
                                  targetLoad > 0 &&
                                  x.targetLoadGoal !== targetLoad && (
                                    <span className="block text-[10px] font-semibold text-emerald-400 tabular-nums truncate">
                                      Meta: {x.targetLoadGoal} kg
                                    </span>
                                  )}
                              </div>

                              <div className="px-2.5 py-1.5 rounded-lg bg-[#19100e] border border-[#3b1b18]/80 min-w-0">
                                <span className="block text-[10px] uppercase tracking-wider text-[#ab9a86] truncate">
                                  Esforço (RPE)
                                </span>
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-xs sm:text-sm font-bold text-[#f2e8d2] tabular-nums truncate">
                                    Alvo {x.r}
                                  </span>
                                  {rpeStats.avgRpe !== null && rpeStyle && (
                                    <span
                                      style={{
                                        backgroundColor: rpeStyle.badgeBg,
                                        borderColor: rpeStyle.badgeBorder,
                                        color: rpeStyle.color,
                                      }}
                                      className="px-1.5 py-0.5 rounded border text-[10px] font-bold tabular-nums shrink-0"
                                      title={`RPE médio: ${rpeStats.avgRpe} · ${rpeStyle.label}`}
                                    >
                                      {rpeStats.avgRpe}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="px-2.5 py-1.5 rounded-lg bg-[#19100e] border border-[#3b1b18]/80 min-w-0">
                                <span className="block text-[10px] uppercase tracking-wider text-[#ab9a86] truncate">
                                  Descanso
                                </span>
                                <span className="block text-xs sm:text-sm font-bold text-[#f2e8d2] tabular-nums truncate">
                                  {formatRestDuration(effectiveRestSec)}
                                </span>
                              </div>
                            </div>
                            )}

                            {/* Row 3 (Student Direction Cue): Next step at a glance */}
                            {readOnly && isCardFullInfo && !isCollapsed && effectiveSetsCount > 0 && (
                              <div
                                className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-[11px] ${
                                  isAllDone
                                    ? 'bg-[#251d08] border-[#d9ac3c]/50 text-[#d9ac3c]'
                                    : 'bg-[#170f0e] border-[#3b1b18]/70 text-[#c2b29d]'
                                }`}
                              >
                                <span className="font-medium truncate">
                                  {isAllDone
                                    ? '✔ Todas as séries concluídas neste exercício.'
                                    : nextPendingSetLabel
                                    ? `Próximo passo: faça ${nextPendingSetLabel} e toque em ✓`
                                    : 'Toque em ✓ ao concluir cada série.'}
                                </span>
                                {isAllDone && isFocus && idxInWorkout < workoutExercises.length - 1 && (
                                  <button
                                    type="button"
                                    onClick={() => goToExercise(idxInWorkout + 1)}
                                    className="px-2 py-0.5 rounded-md bg-[#d9ac3c] text-black font-bold text-[10px] hover:brightness-110 flex items-center gap-0.5 shrink-0 cursor-pointer"
                                  >
                                    <span>Próximo</span>
                                    <ChevronRight className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            )}

                            {/* Row 4: Clean, Uniform Action Bar */}
                            {readOnly ? (
                              isCardFullInfo ? (
                              <div
                                className={`grid gap-1.5 sm:flex sm:flex-wrap sm:items-center ${
                                  onOpenChatWithExercise ? 'grid-cols-3' : 'grid-cols-2'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const nextOpen = !openInlineVideoCards[j];
                                    setOpenInlineVideoCards((prev) => ({
                                      ...prev,
                                      [j]: nextOpen,
                                    }));
                                    if (nextOpen && isCollapsed) {
                                      setCollapsedExercises((prev) => ({
                                        ...prev,
                                        [j]: false,
                                      }));
                                    }
                                  }}
                                  className={`min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all truncate ${
                                    openInlineVideoCards[j]
                                      ? 'bg-[#211312] border border-[#d9ac3c] text-[#d9ac3c]'
                                      : hasExerciseVideo
                                      ? 'bg-[#d9ac3c] text-black hover:brightness-110'
                                      : 'bg-[#1a100e] border border-[#3b1b18] text-[#d9ac3c] hover:border-[#d9ac3c]'
                                  }`}
                                  title={
                                    hasExerciseVideo
                                      ? 'Assistir vídeo de execução do exercício'
                                      : 'Ver instruções de execução e vídeo'
                                  }
                                >
                                  {openInlineVideoCards[j] ? (
                                    <>
                                      <X className="w-3.5 h-3.5 shrink-0" />
                                      <span className="truncate">Fechar vídeo</span>
                                    </>
                                  ) : (
                                    <>
                                      <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                                      <span className="truncate">
                                        {hasExerciseVideo ? 'Ver execução' : 'Execução'}
                                      </span>
                                    </>
                                  )}
                                </button>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCardObsOverrides((prev) => ({
                                      ...prev,
                                      [j]: !isCardObsVisible,
                                    }));
                                  }}
                                  className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors truncate ${
                                    isCardObsVisible
                                      ? 'bg-[#211312] border-[#d9ac3c] text-[#d9ac3c] hover:bg-[#d9ac3c]/15'
                                      : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#d9ac3c]/50'
                                  }`}
                                  title={
                                    isCardObsVisible
                                      ? 'Ocultar comentários, notas e sugestões deste exercício'
                                      : 'Abrir comentários, notas técnicas e sugestões deste exercício'
                                  }
                                  aria-label={
                                    isCardObsVisible
                                      ? 'Ocultar comentários e sugestões'
                                      : 'Ver comentários e sugestões'
                                  }
                                >
                                  <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">
                                    {isCardObsVisible ? 'Ocultar sugestões' : 'Comentários e Sugestões'}
                                  </span>
                                  {isCardObsVisible ? (
                                    <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                                  ) : (
                                    <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                </button>

                                {onOpenChatWithExercise && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onOpenChatWithExercise(
                                        `${x.n} · Sem ${activeWeekIndex + 1} (${activeTab})`
                                      )
                                    }
                                    className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer truncate"
                                    title="Enviar vídeo ou mensagem para o treinador sobre este exercício"
                                  >
                                    <MessageSquare className="w-3.5 h-3.5 text-[#d9ac3c] shrink-0" />
                                    <span className="truncate">Enviar vídeo</span>
                                  </button>
                                )}
                              </div>
                              ) : null
                            ) : (
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setCardObsOverrides((prev) => ({
                                        ...prev,
                                        [j]: !isCardObsVisible,
                                      }));
                                    }}
                                    className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                                      isCardObsVisible
                                        ? 'bg-[#211312] border-[#d9ac3c]/50 text-[#d9ac3c] hover:bg-[#d9ac3c]/15'
                                        : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#d9ac3c]/40'
                                    }`}
                                    title={
                                      isCardObsVisible
                                        ? 'Ocultar observações e detalhes deste exercício'
                                        : 'Mostrar observações e detalhes deste exercício'
                                    }
                                  >
                                    {isCardObsVisible ? (
                                      <Eye className="w-3.5 h-3.5" />
                                    ) : (
                                      <EyeOff className="w-3.5 h-3.5" />
                                    )}
                                    <span>Obs.</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const nextOpen = !openInlineVideoCards[j];
                                      setOpenInlineVideoCards((prev) => ({
                                        ...prev,
                                        [j]: nextOpen,
                                      }));
                                      if (nextOpen && isCollapsed) {
                                        setCollapsedExercises((prev) => ({
                                          ...prev,
                                          [j]: false,
                                        }));
                                      }
                                    }}
                                    className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                                      openInlineVideoCards[j]
                                        ? 'bg-[#211312] border border-[#d9ac3c] text-[#d9ac3c]'
                                        : hasExerciseVideo
                                        ? 'bg-[#d9ac3c] text-black hover:brightness-110'
                                        : 'bg-[#1a100e] border border-[#3b1b18] text-[#d9ac3c] hover:border-[#d9ac3c]'
                                    }`}
                                  >
                                    {openInlineVideoCards[j] ? (
                                      <>
                                        <X className="w-3.5 h-3.5" />
                                        <span>Fechar vídeo</span>
                                      </>
                                    ) : (
                                      <>
                                        <Play className="w-3.5 h-3.5 fill-current" />
                                        <span>{hasExerciseVideo ? 'Ver execução' : 'Vídeo'}</span>
                                      </>
                                    )}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenVideoEdit(x.n);
                                    }}
                                    className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#d9ac3c] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                                    title={
                                      hasExerciseVideo
                                        ? 'Alterar ou remover vídeo de execução'
                                        : 'Enviar vídeo MP4 ou adicionar link de execução'
                                    }
                                  >
                                    <Video className="w-3.5 h-3.5" />
                                    <span>{hasExerciseVideo ? 'Editar vídeo' : '+ Vídeo'}</span>
                                  </button>

                                  {onOpenChatWithExercise && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onOpenChatWithExercise(
                                          `${x.n} · Sem ${activeWeekIndex + 1} (${activeTab})`
                                        )
                                      }
                                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                                      title="Abrir chat sobre este exercício"
                                    >
                                      <MessageSquare className="w-3.5 h-3.5 text-[#d9ac3c]" />
                                      <span>Chat</span>
                                    </button>
                                  )}

                                  {!isFocus && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCurrentExIndex(idxInWorkout);
                                        changeWorkoutViewMode('focus');
                                      }}
                                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#d9ac3c] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                                      title="Abrir este exercício em tela focada (1 por vez)"
                                    >
                                      <Smartphone className="w-3.5 h-3.5" />
                                      <span className="hidden sm:inline">Focar</span>
                                    </button>
                                  )}
                                </div>

                                <div className="flex items-center gap-2 ml-auto">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      updateStudent((st) => {
                                        const sourceEx = st.weeks[activeWeekIndex]?.ex?.[j];
                                        if (!sourceEx) return;
                                        const clonedEx: ExerciseSetItem = JSON.parse(
                                          JSON.stringify(sourceEx)
                                        );
                                        delete clonedEx.dn;
                                        delete clonedEx.rpe;
                                        delete clonedEx.fl;
                                        delete clonedEx.fp;
                                        delete clonedEx.fin;
                                        st.weeks[activeWeekIndex].ex.splice(j + 1, 0, clonedEx);
                                      });
                                      appToast(`${x.n} duplicado no Treino ${activeTab}.`, 'success');
                                    }}
                                    className="min-w-[32px] min-h-[32px] w-8 h-8 flex items-center justify-center rounded-lg bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#d9ac3c] hover:border-[#d9ac3c] cursor-pointer transition-colors"
                                    title="Duplicar exercício"
                                    aria-label={`Duplicar exercício ${x.n}`}
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const confirmed = await appConfirm(
                                        `Deseja excluir "${x.n}" do Treino ${activeTab}?`,
                                        {
                                          title: 'Excluir Exercício',
                                          confirmLabel: 'Excluir',
                                          danger: true,
                                        }
                                      );
                                      if (!confirmed) return;
                                      updateStudent((st) => {
                                        const targetExList = st.weeks[activeWeekIndex]?.ex;
                                        if (!targetExList || j < 0 || j >= targetExList.length) return;
                                        targetExList.splice(j, 1);
                                      });
                                      if (
                                        workoutExercises.length > 1 &&
                                        idxInWorkout >= workoutExercises.length - 1
                                      ) {
                                        setCurrentExIndex(Math.max(0, idxInWorkout - 1));
                                      }
                                      appToast(`${x.n} excluído do Treino ${activeTab}.`, 'info');
                                    }}
                                    className="min-h-[32px] h-8 px-2.5 py-1 ml-1 rounded-lg bg-[#211312] border border-[#c0261c]/45 text-[#f87171] hover:bg-[#c0261c] hover:text-white text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                                    title="Excluir exercício"
                                    aria-label={`Excluir exercício ${x.n}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span className="hidden sm:inline">Excluir</span>
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>

                          {!isCollapsed && (
                            <>
                              {/* Coach set inputs (Mobile-First Ergonomic Edit Mode) */}
                              {!readOnly && (() => {
                                const isAdvOpen = !!openAdvancedPanels[j];
                                const usePercentMode =
                                  x.p > 0 ||
                                  (isPercentCapableExercise(x.n) &&
                                    x.rmRef !== 'manual' &&
                                    !(x.k > 0 && x.p === 0));
                                const hasAdvDetails =
                                  Boolean(x.equip) ||
                                  Boolean(x.rmRef) ||
                                  Boolean(x.progression?.trim()) ||
                                  Boolean(fixedTechNote.trim());

                                return (
                                  <div className="space-y-3 p-3 sm:p-3.5 rounded-2xl bg-[#1c100f] border border-[#3b1b18] text-xs">
                                    {/* Mobility Format & Stretch Type Toggles */}
                                    {isMobility && (
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-2.5 rounded-xl bg-[#140b0a]/90 border border-[#3b1b18]/80">
                                        <div className="space-y-1">
                                          <span className="text-[11px] font-bold text-[#d9ac3c] block">
                                            Formato da Mobilidade
                                          </span>
                                          <div className="grid grid-cols-2 gap-1.5">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                updateStudent((st) => {
                                                  const ex = st.weeks[activeWeekIndex].ex[j];
                                                  ex.mobilityMode = 'reps';
                                                  if (/s$/i.test((ex.sr || '').trim())) {
                                                    ex.sr = '3x10';
                                                  }
                                                })
                                              }
                                              className={`min-h-[36px] px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                                                !isIsoMobility
                                                  ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                                  : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                                              }`}
                                            >
                                              Séries / Reps
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                updateStudent((st) => {
                                                  const ex = st.weeks[activeWeekIndex].ex[j];
                                                  ex.mobilityMode = 'isometria';
                                                  if (!/s$/i.test((ex.sr || '').trim())) {
                                                    ex.sr = '3x30s';
                                                  }
                                                })
                                              }
                                              className={`min-h-[36px] px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                                                isIsoMobility
                                                  ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                                  : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                                              }`}
                                            >
                                              Isometria (Tempo)
                                            </button>
                                          </div>
                                        </div>

                                        <div className="space-y-1">
                                          <span className="text-[11px] font-bold text-[#d9ac3c] block">
                                            Tipo de Alongamento
                                          </span>
                                          <div className="grid grid-cols-2 gap-1.5">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                updateStudent((st) => {
                                                  st.weeks[activeWeekIndex].ex[j].stretchType =
                                                    'dinamico';
                                                })
                                              }
                                              className={`min-h-[36px] px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                                                effectiveStretchType === 'dinamico'
                                                  ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                                  : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                                              }`}
                                            >
                                              Along. Dinâmico
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                updateStudent((st) => {
                                                  st.weeks[activeWeekIndex].ex[j].stretchType =
                                                    'estatico';
                                                })
                                              }
                                              className={`min-h-[36px] px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                                                effectiveStretchType === 'estatico'
                                                  ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                                  : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                                              }`}
                                            >
                                              Along. Estático
                                            </button>
                                          </div>
                                        </div>
                                      </div>
                                    )}

                                    {/* Core Row: Ergonomic Boxed Inputs (Cardio / Mobilidade / Força) */}
                                    <div
                                      className={`grid gap-2.5 items-stretch ${
                                        isCardio
                                          ? 'grid-cols-1 sm:grid-cols-12'
                                          : 'grid-cols-1 sm:grid-cols-2'
                                      }`}
                                    >
                                      {isCardio ? (
                                        <>
                                          <div className="sm:col-span-6 p-2.5 rounded-xl bg-[#140b0a]/90 border border-[#3b1b18]/80 space-y-1.5">
                                            <label className="block text-[#d9ac3c] font-semibold">
                                              Duração (Minutos)
                                            </label>
                                            <div className="flex items-center gap-1.5">
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  updateStudent((st) => {
                                                    const cur = parseExercisePrescription(
                                                      st.weeks[activeWeekIndex].ex[j].sr,
                                                      true
                                                    ).repsOrMinutes || 20;
                                                    const next = Math.max(5, cur - 5);
                                                    st.weeks[activeWeekIndex].ex[j].sr = `${next}min`;
                                                  })
                                                }
                                                className="min-w-[42px] min-h-[40px] sm:min-w-[36px] sm:min-h-[34px] px-2 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-[#ab9a86] hover:text-[#d9ac3c] hover:border-[#d9ac3c] font-bold cursor-pointer flex items-center justify-center tabular-nums whitespace-nowrap"
                                                title="Diminuir 5 minutos"
                                              >
                                                −5m
                                              </button>
                                              <input
                                                type="text"
                                                value={x.sr}
                                                placeholder="20min"
                                                onChange={(e) =>
                                                  updateStudent((st) => {
                                                    st.weeks[activeWeekIndex].ex[j].sr = e.target.value;
                                                  })
                                                }
                                                onBlur={() => {
                                                  const raw = (x.sr || '').trim();
                                                  if (/^\d+$/.test(raw)) {
                                                    updateStudent((st) => {
                                                      st.weeks[activeWeekIndex].ex[j].sr = `${raw}min`;
                                                    });
                                                  }
                                                }}
                                                className="flex-1 min-w-0 min-h-[40px] sm:min-h-[34px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-sm sm:text-xs font-bold text-[#f2e8d2] text-center tabular-nums focus:outline-none"
                                              />
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  updateStudent((st) => {
                                                    const cur = parseExercisePrescription(
                                                      st.weeks[activeWeekIndex].ex[j].sr,
                                                      true
                                                    ).repsOrMinutes || 20;
                                                    const next = Math.min(180, cur + 5);
                                                    st.weeks[activeWeekIndex].ex[j].sr = `${next}min`;
                                                  })
                                                }
                                                className="min-w-[42px] min-h-[40px] sm:min-w-[36px] sm:min-h-[34px] px-2 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-[#ab9a86] hover:text-[#d9ac3c] hover:border-[#d9ac3c] font-bold cursor-pointer flex items-center justify-center tabular-nums whitespace-nowrap"
                                                title="Aumentar 5 minutos"
                                              >
                                                +5m
                                              </button>
                                            </div>
                                            <div className="flex flex-wrap gap-1">
                                              {CARDIO_DURATION_PRESETS.map((minPreset) => {
                                                const isPresetActive =
                                                  (x.sr || '').replace(/\s+/g, '').toLowerCase() ===
                                                  minPreset;
                                                return (
                                                  <button
                                                    key={minPreset}
                                                    type="button"
                                                    onClick={() =>
                                                      updateStudent((st) => {
                                                        st.weeks[activeWeekIndex].ex[j].sr = minPreset;
                                                      })
                                                    }
                                                    className={`min-h-[34px] sm:min-h-0 px-2.5 py-1 sm:px-2 sm:py-0.5 rounded-md text-[11px] sm:text-[10px] font-semibold border cursor-pointer tabular-nums whitespace-nowrap ${
                                                      isPresetActive
                                                        ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                                        : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                                                    }`}
                                                  >
                                                    {minPreset}
                                                  </button>
                                                );
                                              })}
                                            </div>
                                          </div>

                                          <div className="sm:col-span-2 p-2.5 rounded-xl bg-[#140b0a]/90 border border-[#3b1b18]/80 space-y-1.5">
                                            <label className="block text-[#ab9a86] font-semibold">
                                              Carga (opc.)
                                            </label>
                                            <input
                                              type="number"
                                              inputMode="decimal"
                                              min="0"
                                              step="1"
                                              value={x.k || ''}
                                              placeholder="0"
                                              onFocus={(e) => e.target.select()}
                                              onChange={(e) =>
                                                updateStudent((st) => {
                                                  const ex = st.weeks[activeWeekIndex].ex[j];
                                                  ex.k = Math.max(0, parseFloat(e.target.value) || 0);
                                                  ex.p = 0;
                                                })
                                              }
                                              className="w-full min-h-[40px] sm:min-h-[34px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2 py-1.5 text-sm sm:text-xs font-bold text-[#d9ac3c] text-center tabular-nums focus:outline-none"
                                            />
                                            <span className="text-[10px] text-[#ab9a86] block">
                                              0 = sem carga
                                            </span>
                                          </div>
                                        </>
                                      ) : (
                                        <>
                                          {/* Séries x Reps or Isometria + 1-tap presets */}
                                          <div className="p-2.5 rounded-xl bg-[#140b0a]/90 border border-[#3b1b18]/80 space-y-1.5">
                                            <label className="block text-[#ab9a86] font-semibold">
                                              {isMobility && isIsoMobility
                                                ? 'Séries × Segundos (Isometria)'
                                                : 'Séries × Reps'}
                                            </label>
                                            <input
                                              type="text"
                                              value={x.sr}
                                              onChange={(e) =>
                                                updateStudent((st) => {
                                                  const ex = st.weeks[activeWeekIndex].ex[j];
                                                  ex.sr = e.target.value;
                                                  syncExBackOffIfAuto(st, ex);
                                                })
                                              }
                                              onBlur={() => {
                                                const raw = (x.sr || '').trim();
                                                if (isMobility && isIsoMobility && /^\d+$/.test(raw)) {
                                                  updateStudent((st) => {
                                                    st.weeks[activeWeekIndex].ex[j].sr = `${raw}s`;
                                                  });
                                                }
                                              }}
                                              className="w-full min-h-[40px] sm:min-h-[34px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-sm sm:text-xs font-bold text-[#f2e8d2] text-center tabular-nums focus:outline-none"
                                            />
                                            <div className="flex flex-wrap gap-1">
                                              {(isMobility
                                                ? isIsoMobility
                                                  ? ISOMETRY_PRESETS
                                                  : MOBILITY_REP_PRESETS
                                                : ['3x10', '3x12', '4x8', '4x5', '5x5']
                                              ).map((srPreset) => (
                                                <button
                                                  key={srPreset}
                                                  type="button"
                                                  onClick={() =>
                                                    updateStudent((st) => {
                                                      const ex = st.weeks[activeWeekIndex].ex[j];
                                                      ex.sr = srPreset;
                                                      syncExBackOffIfAuto(st, ex);
                                                    })
                                                  }
                                                  className={`min-h-[30px] sm:min-h-0 px-2 py-1 sm:px-1.5 sm:py-0.5 rounded-md text-[11px] sm:text-[10px] font-semibold border cursor-pointer tabular-nums whitespace-nowrap ${
                                                    (x.sr || '').replace(/\s+/g, '').toLowerCase() === srPreset
                                                      ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                                      : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                                                  }`}
                                                >
                                                  {srPreset}
                                                </button>
                                              ))}
                                            </div>
                                          </div>
                                        </>
                                      )}

                                      {/* RPE Alvo Stepper + Quick Chips */}
                                      <div
                                        className={`${
                                          isCardio ? 'sm:col-span-4' : ''
                                        } p-2.5 rounded-xl bg-[#140b0a]/90 border border-[#3b1b18]/80 space-y-1.5`}
                                      >
                                        <label className="block text-[#ab9a86] font-semibold">
                                          RPE Alvo
                                        </label>
                                        <div className="flex items-center gap-1.5">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              updateStudent((st) => {
                                                const cur = st.weeks[activeWeekIndex].ex[j].r || (isCardio || isMobility ? 7 : 8);
                                                st.weeks[activeWeekIndex].ex[j].r = Math.max(
                                                  5,
                                                  Math.round((cur - 0.5) * 2) / 2
                                                );
                                              })
                                            }
                                            className="min-w-[40px] min-h-[40px] sm:min-w-[32px] sm:min-h-[34px] rounded-lg bg-[#150c0c] border border-[#3b1b18] text-[#ab9a86] hover:text-[#d9ac3c] hover:border-[#d9ac3c] font-bold cursor-pointer flex items-center justify-center"
                                            title="Diminuir 0.5 RPE"
                                          >
                                            −
                                          </button>
                                          <input
                                            type="number"
                                            inputMode="decimal"
                                            step="0.5"
                                            min="1"
                                            max="10"
                                            value={x.r || ''}
                                            placeholder={isCardio || isMobility ? '7' : '8'}
                                            onFocus={(e) => e.target.select()}
                                            onChange={(e) =>
                                              updateStudent((st) => {
                                                st.weeks[activeWeekIndex].ex[j].r =
                                                  parseFloat(e.target.value) || 0;
                                              })
                                            }
                                            className="flex-1 min-w-0 min-h-[40px] sm:min-h-[34px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2 py-1.5 text-sm sm:text-xs font-bold text-[#f2e8d2] text-center tabular-nums focus:outline-none"
                                          />
                                          <button
                                            type="button"
                                            onClick={() =>
                                              updateStudent((st) => {
                                                const cur = st.weeks[activeWeekIndex].ex[j].r || (isCardio || isMobility ? 7 : 8);
                                                st.weeks[activeWeekIndex].ex[j].r = Math.min(
                                                  10,
                                                  Math.round((cur + 0.5) * 2) / 2
                                                );
                                              })
                                            }
                                            className="min-w-[40px] min-h-[40px] sm:min-w-[32px] sm:min-h-[34px] rounded-lg bg-[#150c0c] border border-[#3b1b18] text-[#ab9a86] hover:text-[#d9ac3c] hover:border-[#d9ac3c] font-bold cursor-pointer flex items-center justify-center"
                                            title="Aumentar 0.5 RPE"
                                          >
                                            +
                                          </button>
                                        </div>
                                        <div className="flex flex-wrap gap-1">
                                          {(isCardio || isMobility ? [6, 6.5, 7, 7.5, 8] : [7, 7.5, 8, 8.5, 9]).map((rPreset) => (
                                            <button
                                              key={rPreset}
                                              type="button"
                                              onClick={() =>
                                                updateStudent((st) => {
                                                  st.weeks[activeWeekIndex].ex[j].r = rPreset;
                                                })
                                              }
                                              className={`min-h-[30px] sm:min-h-0 px-2 py-1 sm:px-1.5 sm:py-0.5 rounded-md text-[11px] sm:text-[10px] font-semibold border cursor-pointer tabular-nums ${
                                                x.r === rPreset
                                                  ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                                  : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                                              }`}
                                            >
                                              {rPreset}
                                            </button>
                                          ))}
                                        </div>
                                      </div>

                                      {/* Full-width Ergonomic Load Box: %1RM (Powerlifting) or KgInput (Acessório/Manual) */}
                                      {!isCardio && !isMobility && (
                                        <div className="sm:col-span-2 p-2.5 rounded-xl bg-[#140b0a]/90 border border-[#3b1b18]/80 space-y-2">
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <label className="text-[#ab9a86] font-semibold">
                                              {usePercentMode ? '% 1RM' : 'Carga Alvo (kg)'}
                                            </label>
                                            <div className="flex flex-wrap items-center gap-2">
                                              <span className="text-[11px] font-bold text-[#d9ac3c] tabular-nums">
                                                {usePercentMode
                                                  ? resolvedRm.rm > 0
                                                    ? `= ${targetLoad} kg (arred. ${String(studentRoundingStep).replace('.', ',')}kg)`
                                                    : 'Sem 1RM base'
                                                  : 'Carga livre'}
                                              </span>
                                              {!usePercentMode &&
                                                x.k > 0 &&
                                                roundToStep(x.k, studentRoundingStep) !== x.k && (
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      updateStudent((st) => {
                                                        const ex = st.weeks[activeWeekIndex].ex[j];
                                                        ex.k = Math.max(
                                                          studentRoundingStep,
                                                          roundToStep(ex.k, studentRoundingStep)
                                                        );
                                                        if (!ex.wlCustom) delete ex.wl;
                                                        syncExBackOffIfAuto(st, ex);
                                                      })
                                                    }
                                                    className="px-1.5 py-0.5 rounded bg-[#150c0c] border border-[#d9ac3c]/50 text-[10px] font-bold text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black cursor-pointer transition-colors tabular-nums"
                                                  >
                                                    Arred. → {roundToStep(x.k, studentRoundingStep)} kg
                                                  </button>
                                                )}
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  updateStudent((st) => {
                                                    const ex = st.weeks[activeWeekIndex].ex[j];
                                                    if (ex.p > 0) {
                                                      ex.k = targetLoad || ex.k || 40;
                                                      ex.p = 0;
                                                    } else {
                                                      ex.p = activeWeek.p || 75;
                                                    }
                                                    if (!ex.wlCustom) delete ex.wl;
                                                    syncExBackOffIfAuto(st, ex);
                                                  })
                                                }
                                                className="text-[10px] font-bold text-[#d9ac3c] underline cursor-pointer"
                                              >
                                                {usePercentMode ? 'Usar Kg fixo' : 'Usar %1RM'}
                                              </button>
                                            </div>
                                          </div>

                                          {usePercentMode ? (
                                            <div className="space-y-2">
                                              <PctInput
                                                value={x.p || 0}
                                                onChange={(val) =>
                                                  updateStudent((st) => {
                                                    const ex = st.weeks[activeWeekIndex].ex[j];
                                                    ex.p = val;
                                                    if (!ex.wlCustom) delete ex.wl;
                                                    syncExBackOffIfAuto(st, ex);
                                                  })
                                                }
                                              />
                                              {/* Quick %1RM Reference Selector (3 Lifts + OHP) */}
                                              <div className="p-2 rounded-lg bg-[#150c0c] border border-[#3b1b18] space-y-1.5">
                                                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                                                  <span className="text-[#ab9a86] font-semibold">
                                                    Base do %1RM:
                                                  </span>
                                                  <span className="text-[#d9ac3c] font-bold tabular-nums">
                                                    {resolvedRm.rm > 0
                                                      ? `${resolvedRm.sourceLift} (${resolvedRm.rm} kg × ${Math.round(resolvedRm.factor * 100)}%)`
                                                      : 'Selecione um lift base'}
                                                  </span>
                                                </div>
                                                <div className="flex flex-wrap gap-1">
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      updateStudent((st) => {
                                                        const ex = st.weeks[activeWeekIndex].ex[j];
                                                        delete ex.rmRef;
                                                        if (!ex.wlCustom) delete ex.wl;
                                                        syncExBackOffIfAuto(st, ex);
                                                      })
                                                    }
                                                    className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                                                      !x.rmRef
                                                        ? 'bg-[#d9ac3c]/20 border-[#d9ac3c] text-[#d9ac3c]'
                                                        : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                                                    }`}
                                                  >
                                                    Auto
                                                  </button>
                                                  {PERCENT_BASE_LIFT_OPTIONS.map((opt) => {
                                                    const optRm =
                                                      opt.id === 'OHP'
                                                        ? ohpBaseInfo.rm
                                                        : student.rm[opt.id] || 0;
                                                    const active = x.rmRef === opt.id;
                                                    return (
                                                      <button
                                                        key={opt.id}
                                                        type="button"
                                                        onClick={() =>
                                                          updateStudent((st) => {
                                                            const ex =
                                                              st.weeks[activeWeekIndex].ex[j];
                                                            ex.rmRef = opt.id;
                                                            if (ex.p <= 0) {
                                                              ex.p = activeWeek.p || 75;
                                                            }
                                                            if (!ex.wlCustom) delete ex.wl;
                                                            syncExBackOffIfAuto(st, ex);
                                                          })
                                                        }
                                                        className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer tabular-nums ${
                                                          active
                                                            ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                                            : 'bg-[#211312] border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c]/60'
                                                        }`}
                                                        title={`Calcular como % de ${opt.label} (${optRm} kg)`}
                                                      >
                                                        {opt.id === 'Agachamento'
                                                          ? 'Agach. Livre'
                                                          : opt.id === 'Terra'
                                                          ? 'Lev. Terra'
                                                          : opt.id === 'OHP'
                                                          ? 'OHP'
                                                          : opt.id}{' '}
                                                        ({optRm}kg)
                                                      </button>
                                                    );
                                                  })}
                                                </div>
                                              </div>
                                            </div>
                                          ) : (
                                            <KgInput
                                              value={x.k || 0}
                                              step={studentRoundingStep}
                                              onChange={(val) =>
                                                updateStudent((st) => {
                                                  const ex = st.weeks[activeWeekIndex].ex[j];
                                                  ex.k = val;
                                                  ex.p = 0;
                                                  if (!ex.wlCustom) delete ex.wl;
                                                  syncExBackOffIfAuto(st, ex);
                                                })
                                              }
                                            />
                                          )}
                                        </div>
                                      )}
                                    </div>

                                    {/* Rest Time Selector (Coach) */}
                                    <div className="p-2.5 rounded-xl bg-[#140b0a]/90 border border-[#3b1b18]/80 space-y-1.5">
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-[11px] font-bold text-[#d9ac3c] flex items-center gap-1.5">
                                          <Clock className="w-3.5 h-3.5" />
                                          <span>Descanso do Exercício</span>
                                        </span>
                                        <span className="text-[11px] text-[#ab9a86] tabular-nums">
                                          Atual: <strong className="text-[#f2e8d2]">{formatRestDuration(effectiveRestSec)}</strong>
                                          {!x.restSec ? ' (automático)' : ''}
                                        </span>
                                      </div>
                                      <div className="flex flex-wrap items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateStudent((st) => {
                                              delete st.weeks[activeWeekIndex].ex[j].restSec;
                                            })
                                          }
                                          className={`min-h-[30px] px-2 py-0.5 rounded-md text-[11px] sm:text-[10px] font-semibold border cursor-pointer ${
                                            !x.restSec
                                              ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                              : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                                          }`}
                                        >
                                          Auto
                                        </button>
                                        {REST_TIME_PRESETS.map((sec) => (
                                          <button
                                            key={sec}
                                            type="button"
                                            onClick={() => handleAdjustExerciseRest(activeWeekIndex, j, sec)}
                                            className={`min-h-[30px] px-2 py-0.5 rounded-md text-[11px] sm:text-[10px] font-semibold border cursor-pointer tabular-nums whitespace-nowrap ${
                                              x.restSec === sec
                                                ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                                : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                                            }`}
                                          >
                                            {formatRestDuration(sec)}
                                          </button>
                                        ))}
                                      </div>
                                    </div>

                                    {/* Meta de Carga para o Dia (Coach) */}
                                    {!isMobility && !isCardio && (
                                      <div className="p-2.5 rounded-xl bg-[#140b0a]/90 border border-[#3b1b18]/80 flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          <Target className="w-3.5 h-3.5 text-[#d9ac3c] flex-none" />
                                          <span className="text-[11px] font-bold text-[#d9ac3c]">
                                            Meta de Carga (kg)
                                          </span>
                                          <span className="text-[10px] text-[#ab9a86] hidden sm:inline">
                                            · Peso alvo do dia para o aluno
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                          <div className="relative w-24">
                                            <input
                                              type="number"
                                              inputMode="decimal"
                                              min="0"
                                              step={studentRoundingStep}
                                              value={x.targetLoadGoal || ''}
                                              placeholder={targetLoad > 0 ? String(targetLoad) : '0'}
                                              onFocus={(e) => e.target.select()}
                                              onChange={(e) => {
                                                const val = parseFloat(e.target.value);
                                                handleUpdateTargetLoadGoal(
                                                  activeWeekIndex,
                                                  j,
                                                  Number.isFinite(val) && val > 0 ? val : undefined
                                                );
                                              }}
                                              className="w-full min-h-[34px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2 pr-6 text-xs font-bold text-[#d9ac3c] text-center tabular-nums focus:outline-none"
                                            />
                                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-[#ab9a86] pointer-events-none">
                                              kg
                                            </span>
                                          </div>
                                          {targetLoad > 0 && x.targetLoadGoal !== targetLoad && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleUpdateTargetLoadGoal(
                                                  activeWeekIndex,
                                                  j,
                                                  targetLoad
                                                )
                                              }
                                              className="min-h-[32px] px-2 py-1 rounded-md bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c] text-[10px] font-semibold text-[#d9ac3c] cursor-pointer tabular-nums whitespace-nowrap"
                                              title="Definir a carga prescrita atual como Meta de Carga do dia"
                                            >
                                              Usar {targetLoad} kg
                                            </button>
                                          )}
                                          {x.targetLoadGoal && x.targetLoadGoal > 0 && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleUpdateTargetLoadGoal(
                                                  activeWeekIndex,
                                                  j,
                                                  undefined
                                                )
                                              }
                                              className="min-h-[32px] px-2 py-1 rounded-md text-[10px] text-[#ab9a86] hover:text-[#f87171] cursor-pointer"
                                              title="Limpar meta de carga personalizada"
                                            >
                                              Limpar
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    )}

                                    {/* Quick Toggles Row: Warmup + Collapsible Advanced (1RM / Equip / Progression / Technique) */}
                                    <div className="pt-2.5 border-t border-[#3b1b18]/80 flex flex-wrap items-center justify-between gap-2">
                                      {!isCardio && !isMobility ? (
                                        <label
                                          className={`min-h-[40px] sm:min-h-[34px] px-3 py-1.5 rounded-xl border flex items-center gap-2 cursor-pointer transition-colors ${
                                            x.wu
                                              ? 'bg-[#2a2008] border-[#d9ac3c]/60 text-[#d9ac3c] font-bold'
                                              : 'bg-[#150c0c] border-[#3b1b18] text-[#f2e8d2]'
                                          }`}
                                        >
                                          <input
                                            type="checkbox"
                                            checked={!!x.wu}
                                            onChange={(e) =>
                                              handleGenerateExerciseWarmup(
                                                activeWeekIndex,
                                                j,
                                                e.target.checked
                                              )
                                            }
                                            className="w-4 h-4 accent-[#d9ac3c] rounded bg-[#150c0c] border-[#3b1b18]"
                                          />
                                          <span>Aquecimento</span>
                                        </label>
                                      ) : (
                                        <span className="text-[11px] text-[#ab9a86] font-medium">
                                          {isMobility
                                            ? `${isIsoMobility ? 'Isometria' : 'Séries/Reps'} · ${
                                                effectiveStretchType === 'estatico'
                                                  ? 'Along. Estático'
                                                  : 'Along. Dinâmico'
                                              } · ${parsedRx.displaySummary}`
                                            : `Prescrição em minutos · ${parsedRx.displaySummary}`}
                                        </span>
                                      )}

                                      <button
                                        type="button"
                                        onClick={() =>
                                          setOpenAdvancedPanels((prev) => ({
                                            ...prev,
                                            [j]: !prev[j],
                                          }))
                                        }
                                        className={`min-h-[40px] sm:min-h-[34px] px-3 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                                          isAdvOpen
                                            ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                            : hasAdvDetails
                                            ? 'bg-[#1a110e] border-[#d9ac3c]/50 text-[#d9ac3c]'
                                            : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                                        }`}
                                      >
                                        <SlidersHorizontal className="w-3.5 h-3.5" />
                                        <span>
                                          {isAdvOpen
                                            ? 'Fechar Detalhes'
                                            : isCardio
                                            ? 'Progressão · Técnica'
                                            : 'Base 1RM · Progressão · Técnica'}
                                        </span>
                                      </button>
                                    </div>

                                    {/* Collapsible Advanced Panel (Equipment, Base 1RM, Progression, Technique Notes) */}
                                    {isAdvOpen && (
                                      <div className="space-y-3 pt-2.5 border-t border-[#3b1b18]/80 animate-fade-in">
                                        {(isPowerliftingExercise(x.n) || x.equip || x.p > 0) && (
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
                                              <span className="text-[11px] font-semibold text-[#ab9a86]">
                                                Equipamento:
                                              </span>
                                              <select
                                                value={x.equip || ''}
                                                onChange={(e) => {
                                                  const val = e.target.value as ExerciseEquipmentTag | '';
                                                  updateStudent((st) => {
                                                    const ex = st.weeks[activeWeekIndex].ex[j];
                                                    if (val) {
                                                      ex.equip = val;
                                                    } else {
                                                      delete ex.equip;
                                                    }
                                                    delete ex.rmFactor;
                                                    if (!ex.wlCustom) delete ex.wl;
                                                    syncExBackOffIfAuto(st, ex);
                                                  });
                                                }}
                                                className="flex-1 sm:flex-none min-h-[38px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1 text-[11px] text-[#f2e8d2] focus:outline-none"
                                              >
                                                <option value="">Padrão do Exercício</option>
                                                {EXERCISE_EQUIPMENT_OPTIONS.map((opt) => (
                                                  <option key={opt.id} value={opt.id}>
                                                    {opt.badge} — {opt.label}
                                                  </option>
                                                ))}
                                              </select>
                                            </div>
                                            <span className="text-[11px] text-[#ab9a86] tabular-nums">
                                              {resolvedRm.rm > 0 ? (
                                                <>
                                                  Base: <b className="text-[#f2e8d2]">{resolvedRm.sourceLift}</b> (
                                                  {resolvedRm.rm} kg ×{Math.round(resolvedRm.factor * 100)}%)
                                                  {x.p > 0 ? (
                                                    <b className="text-[#d9ac3c]"> → {targetLoad} kg</b>
                                                  ) : null}
                                                </>
                                              ) : (
                                                'Defina o 1RM base para cálculo automático'
                                              )}
                                            </span>
                                          </div>
                                        )}

                                        {/* Base 1RM Controls (3 Lifts + OHP & Variations) */}
                                        <div>
                                          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                                            <label className="text-[#ab9a86] font-medium">
                                              {isPowerliftingExercise(x.n)
                                                ? 'Base 1RM (Powerlifting)'
                                                : isOhpExercise(x.n)
                                                ? 'Base 1RM (OHP / Press)'
                                                : 'Base 1RM (% de Agachamento, Supino, Terra ou OHP)'}
                                            </label>
                                            {resolvedRm.rm > 0 && (
                                              <span className="text-[10px] text-[#d9ac3c] tabular-nums">
                                                RM: {Math.round(resolvedRm.rm * resolvedRm.factor * 10) / 10} kg
                                              </span>
                                            )}
                                          </div>
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <select
                                              value={x.rmRef || ''}
                                              onChange={(e) => {
                                                const val = e.target.value;
                                                updateStudent((st) => {
                                                  const ex = st.weeks[activeWeekIndex].ex[j];
                                                  if (!val) {
                                                    delete ex.rmRef;
                                                  } else {
                                                    ex.rmRef = val;
                                                    if (val !== 'manual' && ex.p <= 0) {
                                                      ex.p = activeWeek.p || 75;
                                                    }
                                                  }
                                                  if (!ex.wlCustom) delete ex.wl;
                                                  syncExBackOffIfAuto(st, ex);
                                                });
                                              }}
                                              className="flex-1 min-w-[180px] min-h-[38px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-[#f2e8d2] focus:outline-none"
                                            >
                                              <option value="">
                                                Auto (
                                                {getPercentVariationInfo(x.n)?.baseLift ||
                                                  (student.rm[x.n] ? x.n : 'Manual')}
                                                )
                                              </option>
                                              {PERCENT_BASE_LIFT_OPTIONS.map((opt) => {
                                                const optRm =
                                                  opt.id === 'OHP'
                                                    ? ohpBaseInfo.rm
                                                    : student.rm[opt.id] || 0;
                                                return (
                                                  <option key={opt.id} value={opt.id}>
                                                    {opt.label} ({optRm} kg
                                                    {opt.id === 'OHP' && ohpBaseInfo.isEstimated
                                                      ? ' est.'
                                                      : ''}
                                                    )
                                                  </option>
                                                );
                                              })}
                                              <option value="manual">Manual (usar Kg fixo)</option>
                                            </select>

                                            {x.rmRef !== 'manual' && (
                                              <div className="flex items-center gap-1">
                                                {resolvedRm.suggestedFactor !== 1 && (
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      updateStudent((st) => {
                                                        const ex = st.weeks[activeWeekIndex].ex[j];
                                                        const curFactor =
                                                          ex.rmFactor ?? resolvedRm.suggestedFactor;
                                                        ex.rmFactor =
                                                          curFactor === 1 ? resolvedRm.suggestedFactor : 1;
                                                        if (!ex.wlCustom) delete ex.wl;
                                                        syncExBackOffIfAuto(st, ex);
                                                      })
                                                    }
                                                    className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border text-[10px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                                                      resolvedRm.factor !== 1
                                                        ? 'bg-[#d9ac3c]/15 border-[#d9ac3c] text-[#d9ac3c]'
                                                        : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:border-[#d9ac3c]'
                                                    }`}
                                                    title="Alternar entre 100% da RM base ou fator biomecânico da variação"
                                                  >
                                                    {resolvedRm.factor !== 1
                                                      ? `Variação ${Math.round(resolvedRm.factor * 100)}%`
                                                      : 'Base 100%'}
                                                  </button>
                                                )}
                                                <div className="flex items-center gap-1 bg-[#150c0c] border border-[#3b1b18] rounded-lg px-2 min-h-[38px]">
                                                  <span className="text-[10px] text-[#ab9a86]">Fator:</span>
                                                  <input
                                                    type="number"
                                                    min="20"
                                                    max="150"
                                                    step="5"
                                                    value={Math.round(resolvedRm.factor * 100)}
                                                    onChange={(e) => {
                                                      const pct = parseFloat(e.target.value);
                                                      if (!Number.isFinite(pct) || pct <= 0) return;
                                                      updateStudent((st) => {
                                                        const ex = st.weeks[activeWeekIndex].ex[j];
                                                        ex.rmFactor = Math.round(pct) / 100;
                                                        if (!ex.wlCustom) delete ex.wl;
                                                        syncExBackOffIfAuto(st, ex);
                                                      });
                                                    }}
                                                    className="w-11 bg-transparent text-xs font-bold text-[#d9ac3c] text-center tabular-nums focus:outline-none"
                                                    title="Fator percentual aplicado sobre o 1RM base"
                                                  />
                                                  <span className="text-[10px] text-[#ab9a86]">%</span>
                                                </div>
                                              </div>
                                            )}
                                          </div>
                                        </div>

                                        {/* Progression Instruction Editor (Coach) */}
                                        <div className="pt-2.5 border-t border-[#3b1b18]/80 space-y-1.5">
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <label className="text-[#ab9a86] font-medium flex items-center gap-1.5">
                                              <TrendingUp className="w-3.5 h-3.5 text-[#d9ac3c]" />
                                              <span>Instrução de Progressão</span>
                                            </label>
                                            <div className="flex flex-wrap gap-1">
                                              {PROGRESSION_PRESETS.map((preset) => (
                                                <button
                                                  key={preset.label}
                                                  type="button"
                                                  onClick={() =>
                                                    updateStudent((st) => {
                                                      st.weeks[activeWeekIndex].ex[j].progression =
                                                        preset.text;
                                                    })
                                                  }
                                                  className={`min-h-[30px] px-2 py-1 rounded-md text-[10px] font-semibold border cursor-pointer transition-colors ${
                                                    x.progression === preset.text
                                                      ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                                      : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:border-[#d9ac3c] hover:text-[#f2e8d2]'
                                                  }`}
                                                >
                                                  {preset.label}
                                                </button>
                                              ))}
                                            </div>
                                          </div>
                                          <input
                                            type="text"
                                            value={x.progression || ''}
                                            placeholder={progressionText}
                                            onChange={(e) =>
                                              updateStudent((st) => {
                                                st.weeks[activeWeekIndex].ex[j].progression =
                                                  e.target.value;
                                              })
                                            }
                                            className="w-full min-h-[38px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-[#f2e8d2] focus:outline-none"
                                          />
                                        </div>

                                        {/* Fixed Technique Notes Editor (Coach) */}
                                        <div className="pt-2.5 border-t border-[#3b1b18]/80 space-y-1.5">
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <label className="text-[#d9ac3c] font-bold flex items-center gap-1.5">
                                              <Pin className="w-3.5 h-3.5" />
                                              <span>Notas de Técnica · {x.n}</span>
                                            </label>
                                            {fixedTechNote.trim() && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  updateStudent((st) => {
                                                    if (st.techniqueNotes) {
                                                      delete st.techniqueNotes[x.n];
                                                    }
                                                  })
                                                }
                                                className="text-[10px] text-[#c0261c] hover:underline font-semibold cursor-pointer"
                                              >
                                                Limpar
                                              </button>
                                            )}
                                          </div>
                                          <div className="flex flex-wrap gap-1">
                                            {TECHNIQUE_CUE_PRESETS.map((cue) => {
                                              const isIncluded = fixedTechNote
                                                .toLowerCase()
                                                .includes(cue.toLowerCase());
                                              return (
                                                <button
                                                  key={cue}
                                                  type="button"
                                                  onClick={() =>
                                                    updateStudent((st) => {
                                                      st.techniqueNotes = st.techniqueNotes || {};
                                                      const cur = (st.techniqueNotes[x.n] || '').trim();
                                                      if (!cur) {
                                                        st.techniqueNotes[x.n] = cue;
                                                      } else if (!isIncluded) {
                                                        st.techniqueNotes[x.n] = `${cur} · ${cue}`;
                                                      }
                                                    })
                                                  }
                                                  className={`min-h-[30px] px-2 py-1 rounded-md text-[10px] font-semibold border cursor-pointer transition-colors ${
                                                    isIncluded
                                                      ? 'bg-[#d9ac3c]/20 border-[#d9ac3c] text-[#d9ac3c]'
                                                      : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:border-[#d9ac3c] hover:text-[#f2e8d2]'
                                                  }`}
                                                >
                                                  + {cue}
                                                </button>
                                              );
                                            })}
                                          </div>
                                          <textarea
                                            rows={2}
                                            value={fixedTechNote}
                                            placeholder="Insira pontos de atenção fixos para este exercício (ex: Foco em profundidade, travar escápulas...)"
                                            onChange={(e) => {
                                              const nextVal = e.target.value;
                                              updateStudent((st) => {
                                                st.techniqueNotes = st.techniqueNotes || {};
                                                if (nextVal === '') {
                                                  delete st.techniqueNotes[x.n];
                                                } else {
                                                  st.techniqueNotes[x.n] = nextVal;
                                                }
                                              });
                                            }}
                                            className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-2 text-[#f2e8d2] focus:outline-none resize-y"
                                          />
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}

                              {/* Embedded Execution Video Player inside Exercise Card */}
                              {openInlineVideoCards[j] && (
                                <div
                                  data-no-swipe="true"
                                  className="p-3 rounded-xl bg-[#150c0c] border border-[#d9ac3c]/50 space-y-2.5"
                                >
                                  <ExerciseVideoPlayer
                                    key={`inline-video-${activeWeekIndex}-${activeTab}-${j}-${x.n}-${videoLibItem?.v || videoLibItem?.vf || ''}`}
                                    exercise={
                                      videoLibItem ||
                                      libItem || {
                                        n: x.n,
                                        g: 'Pernas',
                                      }
                                    }
                                    instructionText={fixedTechNote || progressionText}
                                    compact={true}
                                    onAddOrEditVideo={
                                      !readOnly ? () => onOpenVideoEdit(x.n) : undefined
                                    }
                                    onRequestVideoFromCoach={
                                      readOnly && onOpenChatWithExercise
                                        ? () =>
                                            onOpenChatWithExercise(
                                              `${x.n} · Sem ${activeWeekIndex + 1} (${activeTab})`
                                            )
                                        : undefined
                                    }
                                  />
                                  <div className="flex flex-wrap items-center justify-end gap-2">
                                    {!readOnly && (
                                      <button
                                        type="button"
                                        onClick={() => onOpenVideoEdit(x.n)}
                                        className="min-h-[44px] px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] text-sm font-semibold text-[#f2e8d2] hover:border-[#d9ac3c] cursor-pointer"
                                      >
                                        {hasExerciseVideo ? 'Alterar vídeo' : 'Adicionar vídeo'}
                                      </button>
                                    )}
                                    {hasExerciseVideo && (
                                      <button
                                        type="button"
                                        onClick={() => onOpenVideoPlayer(x.n)}
                                        className="min-h-[44px] px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] text-sm font-semibold text-[#d9ac3c] hover:border-[#d9ac3c] cursor-pointer"
                                      >
                                        Abrir em tela cheia / Análise IA
                                      </button>
                                    )}
                                  </div>
                                </div>
                              )}

                              {/* Coach Progression Suggestion Banner */}
                              {x.progressionSuggestion && (() => {
                                const sug = x.progressionSuggestion!;
                                const sugCat = sug.category
                                  ? PROGRESSION_CATEGORY_META[sug.category]
                                  : PROGRESSION_CATEGORY_META.increase_load;
                                const isApplied = Boolean(sug.appliedAt);
                                const canApply = Boolean(
                                  readOnly &&
                                    ((sug.suggestedLoadKg && sug.suggestedLoadKg > 0) ||
                                      sug.suggestedReps ||
                                      (sug.suggestedSets && sug.suggestedSets > 0))
                                );
                                return (
                                  <div className="p-3.5 rounded-xl bg-[#102418] border border-[#34d399]/50 text-base space-y-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <strong className="text-[#34d399] font-bold flex items-center gap-1.5 text-sm sm:text-base">
                                          <Sparkles className="w-4 h-4 flex-none" />
                                          <span>Sugestão de Progressão do Treinador</span>
                                        </strong>
                                        <span
                                          className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${sugCat.badgeBg} ${sugCat.badgeBorder} ${sugCat.textColor}`}
                                        >
                                          {sugCat.shortLabel}
                                        </span>
                                      </div>
                                      <span className="text-xs text-[#c2b29d]">
                                        {formatDateBR(sug.date)}
                                      </span>
                                    </div>
                                    <p className="text-[#f2e8d2] text-sm sm:text-base leading-relaxed">
                                      {sug.text}
                                    </p>
                                    {(sug.suggestedLoadKg || sug.suggestedReps || sug.suggestedSets) && (
                                      <div className="flex flex-wrap items-center gap-1.5 text-xs tabular-nums">
                                        {sug.suggestedLoadKg && sug.suggestedLoadKg > 0 && (
                                          <span className="px-2 py-0.5 rounded-lg bg-[#150c0c] border border-[#34d399]/40 text-[#34d399] font-bold">
                                            Carga: {sug.suggestedLoadKg} kg
                                          </span>
                                        )}
                                        {sug.suggestedSets && sug.suggestedSets > 0 && (
                                          <span className="px-2 py-0.5 rounded-lg bg-[#150c0c] border border-[#d9ac3c]/40 text-[#e8c056] font-bold">
                                            Séries: {sug.suggestedSets}
                                          </span>
                                        )}
                                        {sug.suggestedReps && (
                                          <span className="px-2 py-0.5 rounded-lg bg-[#150c0c] border border-sky-400/40 text-sky-300 font-bold">
                                            Reps: {sug.suggestedReps}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                    {canApply && (
                                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                        <button
                                          type="button"
                                          disabled={isSavingStudentLoads}
                                          onClick={() =>
                                            void handleApplyProgressionSuggestion(
                                              activeWeekIndex,
                                              j,
                                              !isAccessory
                                            )
                                          }
                                          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#34d399] text-[#0b1f14] font-bold text-sm hover:brightness-110 cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
                                        >
                                          <CloudUpload className="w-4 h-4" />
                                          <span>
                                            {isApplied
                                              ? 'Reaplicar & Salvar na Nuvem'
                                              : 'Aplicar sugestão e salvar na nuvem'}
                                          </span>
                                        </button>
                                        {isApplied && (
                                          <span className="text-xs font-bold text-[#34d399] flex items-center gap-1">
                                            <CloudCheck className="w-3.5 h-3.5" />
                                            <span>Aplicada e salva na nuvem</span>
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}

                              {/* Student Exercise Monitoring: Carga, Meta de Carga, Execução & Cloud Save */}
                              {readOnly &&
                                !isMobility &&
                                (!isCardio || targetLoad > 0 || (x.targetLoadGoal ?? 0) > 0) && (() => {
                                  const effectiveGoalKg =
                                    x.targetLoadGoal && x.targetLoadGoal > 0
                                      ? x.targetLoadGoal
                                      : targetLoad > 0
                                      ? targetLoad
                                      : 0;
                                  const currentLoadKg = isAccessory
                                    ? x.k || 0
                                    : x.actualLoadKg && x.actualLoadKg > 0
                                    ? x.actualLoadKg
                                    : targetLoad;
                                  const hasCustomPercentLoad =
                                    !isAccessory &&
                                    typeof x.actualLoadKg === 'number' &&
                                    x.actualLoadKg > 0 &&
                                    x.actualLoadKg !== targetLoad;
                                  const hasCustomGoal = Boolean(x.targetLoadGoal && x.targetLoadGoal > 0);
                                  const diffKg =
                                    effectiveGoalKg > 0 && currentLoadKg > 0
                                      ? Math.round((currentLoadKg - effectiveGoalKg) * 10) / 10
                                      : null;
                                  const goalReached =
                                    effectiveGoalKg > 0 &&
                                    currentLoadKg > 0 &&
                                    currentLoadKg >= effectiveGoalKg;
                                  const isExerciseLoadPendingCloud = Boolean(
                                    x.studentLoadUpdatedAt &&
                                      (!x.studentLoadSyncedAt ||
                                        x.studentLoadUpdatedAt > x.studentLoadSyncedAt)
                                  );
                                  const syncedTimeLabel = x.studentLoadSyncedAt
                                    ? new Date(x.studentLoadSyncedAt).toLocaleTimeString('pt-BR', {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })
                                    : null;

                                  return (
                                    <div className="p-3.5 rounded-xl bg-[#1a100e] border border-[#d9ac3c]/50 space-y-3 text-base">
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                          <SlidersHorizontal className="w-4 h-4 text-[#d9ac3c] flex-none" />
                                          <strong className="text-[#f2e8d2] text-sm sm:text-base font-bold">
                                            Registro de Carga &amp; Execução
                                          </strong>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                          {isSavingStudentLoads || syncStatus.phase === 'syncing' ? (
                                            <span className="text-xs text-[#d9ac3c] font-semibold inline-flex items-center gap-1">
                                              <RefreshCw className="w-3 h-3 animate-spin" />
                                              <span>Salvando na nuvem...</span>
                                            </span>
                                          ) : isExerciseLoadPendingCloud || syncStatus.phase === 'offline' ? (
                                            <span className="text-xs text-amber-300 font-semibold inline-flex items-center gap-1">
                                              <CloudUpload className="w-3.5 h-3.5" />
                                              <span>Pendente de nuvem</span>
                                            </span>
                                          ) : (
                                            <span className="text-xs text-[#34d399] font-semibold inline-flex items-center gap-1 tabular-nums">
                                              <CloudCheck className="w-3.5 h-3.5" />
                                              <span>
                                                {syncedTimeLabel
                                                  ? `Nuvem ${syncedTimeLabel}`
                                                  : 'Salvo na nuvem'}
                                              </span>
                                            </span>
                                          )}
                                        </div>
                                      </div>

                                      {/* Load Monitoring Grid: Actual Load (Accessories & %1RM lifts!) + Meta de Carga */}
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                                        {isAccessory ? (
                                          <div className="space-y-1">
                                            <label className="block text-xs font-bold uppercase tracking-wider text-[#d9ac3c]">
                                              Carga Atual (kg)
                                            </label>
                                            <KgInput
                                              value={x.k || 0}
                                              step={studentRoundingStep}
                                              placeholder="Carga utilizada"
                                              onChange={(val) =>
                                                handleAdjustAccessoryLoad(activeWeekIndex, j, val)
                                              }
                                            />
                                          </div>
                                        ) : (
                                          <div className="space-y-1">
                                            <div className="flex items-center justify-between gap-2">
                                              <label className="block text-xs font-bold uppercase tracking-wider text-[#d9ac3c]">
                                                Carga Realizada ({x.p}% · {targetLoad} kg)
                                              </label>
                                              {hasCustomPercentLoad && (
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    handleAdjustStudentPercentLiftLoad(
                                                      activeWeekIndex,
                                                      j,
                                                      undefined
                                                    )
                                                  }
                                                  className="text-[10px] font-semibold text-[#ab9a86] hover:text-[#d9ac3c] underline cursor-pointer"
                                                >
                                                  Usar {targetLoad} kg
                                                </button>
                                              )}
                                            </div>
                                            <KgInput
                                              value={currentLoadKg}
                                              step={studentRoundingStep}
                                              placeholder={
                                                targetLoad > 0 ? `${targetLoad}` : 'Carga utilizada'
                                              }
                                              onChange={(val) =>
                                                handleAdjustStudentPercentLiftLoad(
                                                  activeWeekIndex,
                                                  j,
                                                  val > 0 ? val : undefined
                                                )
                                              }
                                            />
                                          </div>
                                        )}

                                        <div className="space-y-1">
                                          <div className="flex items-center justify-between gap-2">
                                            <label className="text-xs font-bold uppercase tracking-wider text-[#34d399] flex items-center gap-1">
                                              <Target className="w-3.5 h-3.5" />
                                              <span>Meta de Carga (kg)</span>
                                            </label>
                                            {hasCustomGoal && targetLoad > 0 && x.targetLoadGoal !== targetLoad && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleUpdateTargetLoadGoal(
                                                    activeWeekIndex,
                                                    j,
                                                    undefined
                                                  )
                                                }
                                                className="text-[10px] font-semibold text-[#ab9a86] hover:text-[#d9ac3c] underline cursor-pointer"
                                                title={`Voltar para ${targetLoad} kg`}
                                              >
                                                Usar {targetLoad} kg
                                              </button>
                                            )}
                                          </div>
                                          <KgInput
                                            value={x.targetLoadGoal ?? (targetLoad > 0 ? targetLoad : 0)}
                                            step={studentRoundingStep}
                                            placeholder={
                                              targetLoad > 0 ? `${targetLoad}` : 'Peso alvo do dia'
                                            }
                                            onChange={(val) =>
                                              handleUpdateTargetLoadGoal(
                                                activeWeekIndex,
                                                j,
                                                val > 0 ? val : undefined
                                              )
                                            }
                                          />
                                        </div>
                                      </div>

                                      {/* Daily Target Feedback Bar */}
                                      {effectiveGoalKg > 0 && (
                                        <div
                                          className={`px-3 py-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
                                            goalReached
                                              ? 'bg-[#102418] border-[#34d399]/50 text-[#34d399]'
                                              : 'bg-[#150c0c] border-[#3b1b18] text-[#c2b29d]'
                                          }`}
                                        >
                                          <span className="flex items-center gap-1.5 font-semibold">
                                            <Target className="w-3.5 h-3.5 shrink-0" />
                                            <span>
                                              Peso alvo para o dia:{' '}
                                              <strong className="text-[#f2e8d2] tabular-nums">
                                                {effectiveGoalKg} kg
                                              </strong>
                                            </span>
                                          </span>
                                          {diffKg !== null && (
                                            <span className="font-bold tabular-nums">
                                              {goalReached
                                                ? diffKg > 0
                                                  ? `✔ Meta superada (+${diffKg} kg)`
                                                  : '✔ Meta atingida!'
                                                : `Faltam ${Math.abs(diffKg)} kg para a meta`}
                                            </span>
                                          )}
                                        </div>
                                      )}

                                      {/* Sets & Reps Adjustments (Available for all exercises) */}
                                      <div className="grid grid-cols-2 gap-2.5">
                                        <div className="space-y-1">
                                          <label className="block text-xs font-bold uppercase tracking-wider text-[#c2b29d]">
                                            Séries Realizadas
                                          </label>
                                          <input
                                            type="number"
                                            min={1}
                                            max={30}
                                            inputMode="numeric"
                                            value={x.actualSets ?? setsCount}
                                            onChange={(e) => {
                                              const n = parseInt(e.target.value, 10);
                                              if (Number.isFinite(n) && n > 0) {
                                                handleUpdateAccessoryDetails(activeWeekIndex, j, {
                                                  actualSets: n,
                                                });
                                              }
                                            }}
                                            className="w-full min-h-[48px] sm:min-h-[40px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 text-base sm:text-lg font-bold text-[#f2e8d2] text-center tabular-nums focus:outline-none"
                                          />
                                        </div>

                                        <div className="space-y-1">
                                          <label className="block text-xs font-bold uppercase tracking-wider text-[#c2b29d]">
                                            Repetições
                                          </label>
                                          <input
                                            type="number"
                                            min={1}
                                            max={100}
                                            inputMode="numeric"
                                            value={x.actualReps ?? repsCount}
                                            onChange={(e) => {
                                              const n = parseInt(e.target.value, 10);
                                              if (Number.isFinite(n) && n > 0) {
                                                handleUpdateAccessoryDetails(activeWeekIndex, j, {
                                                  actualReps: n,
                                                });
                                              }
                                            }}
                                            className="w-full min-h-[48px] sm:min-h-[40px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 text-base sm:text-lg font-bold text-[#f2e8d2] text-center tabular-nums focus:outline-none"
                                          />
                                        </div>
                                      </div>

                                      {/* Explicit Cloud Save Action Button */}
                                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#3b1b18]/70">
                                        <span className="text-[11px] text-[#ab9a86]">
                                          Alterações sincronizam com o painel do treinador na nuvem.
                                        </span>
                                        <button
                                          type="button"
                                          disabled={isSavingStudentLoads}
                                          onClick={() => void handleSaveStudentLoadsToCloud()}
                                          className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-60 ${
                                            isExerciseLoadPendingCloud || hasUnsyncedStudentLoads
                                              ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] hover:brightness-110 shadow-md'
                                              : 'bg-[#211312] border border-emerald-500/45 text-emerald-300 hover:border-emerald-400'
                                          }`}
                                        >
                                          {isExerciseLoadPendingCloud || hasUnsyncedStudentLoads ? (
                                            <CloudUpload className="w-4 h-4" />
                                          ) : (
                                            <CloudCheck className="w-4 h-4" />
                                          )}
                                          <span>
                                            {isSavingStudentLoads
                                              ? 'Salvando na nuvem...'
                                              : isExerciseLoadPendingCloud || hasUnsyncedStudentLoads
                                              ? 'Salvar Carga na Nuvem'
                                              : 'Confirmar na Nuvem'}
                                          </span>
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })()}

                              {/* Student Rest Duration Control Strip */}
                              {readOnly && (
                                <div className="px-3 py-2 rounded-xl bg-[#180f0e] border border-[#3b1b18] flex items-center justify-between gap-2 text-xs">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <Clock className="w-4 h-4 text-[#d9ac3c] flex-none" />
                                    <span className="text-[#f2e8d2] font-semibold truncate">
                                      Descanso{' '}
                                      <strong className="text-[#d9ac3c] tabular-nums">
                                        {formatRestDuration(effectiveRestSec)}
                                      </strong>
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleAdjustExerciseRest(
                                          activeWeekIndex,
                                          j,
                                          effectiveRestSec - 15
                                        )
                                      }
                                      className="h-9 min-w-[42px] px-2 rounded-lg bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] text-xs font-bold tabular-nums cursor-pointer"
                                      title="Diminuir 15s no descanso deste exercício"
                                    >
                                      −15s
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleAdjustExerciseRest(
                                          activeWeekIndex,
                                          j,
                                          effectiveRestSec + 15
                                        )
                                      }
                                      className="h-9 min-w-[42px] px-2 rounded-lg bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] text-xs font-bold tabular-nums cursor-pointer"
                                      title="Aumentar 15s no descanso deste exercício"
                                    >
                                      +15s
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onTriggerRestTimer(effectiveRestSec)}
                                      className="h-9 px-3 rounded-lg bg-[#d9ac3c] text-black text-xs font-bold hover:brightness-110 cursor-pointer whitespace-nowrap"
                                    >
                                      Iniciar
                                    </button>
                                  </div>
                                </div>
                              )}

                              {/* Methodology Execution Banner & Interactive Options Inside Exercise */}
                              {(() => {
                                const resolvedPairs = getResolvedMethodPairs(x, x.sr || '3x12');
                                const hasPairedSequence = Boolean(methodMeta?.supportsPairing) && resolvedPairs.length > 0;
                                const isNonTraditionalMethod = Boolean(x.method && x.method !== 'Tradicional');
                                const hasStudentVisibleMethodInfo =
                                  isNonTraditionalMethod ||
                                  Boolean(x.methodDetail?.trim()) ||
                                  hasPairedSequence;
                                if (
                                  readOnly &&
                                  (!hasStudentVisibleMethodInfo ||
                                    (!hasPairedSequence && (!isCardFullInfo || !isCardObsVisible)))
                                ) {
                                  return null;
                                }
                                if (!(isCardObsVisible || (!readOnly && !!openMethodPanels[j]) || hasPairedSequence)) {
                                  return null;
                                }
                                const currentMethod = (x.method || 'Tradicional') as TrainingMethodology;
                                const activeMeta =
                                  methodMeta || METHODOLOGIES.find((m) => m.id === 'Tradicional')!;
                                const isPanelOpen = !!openMethodPanels[j];
                                const recSet = new Set(getRecommendedMethodologies(libItem));
                                const orderedMethods = [
                                  ...METHODOLOGIES.filter((m) => recSet.has(m.id)),
                                  ...METHODOLOGIES.filter((m) => !recSet.has(m.id)),
                                ];
                                const sameDayOthers = workoutExercises
                                  .filter((we) => we.j !== j)
                                  .map((we) => we.x);
                                const pairChoices = Array.from(
                                  new Set([
                                    ...sameDayOthers.map((item) => item.n),
                                    ...store.lib.map((l) => l.n).filter((n) => n !== x.n),
                                  ])
                                );
                                const pairSummary = formatMethodPairSummary(x);
                                const totalBlockExercises = 1 + resolvedPairs.length;

                                const updateMethodPairsInEx = (
                                  nextPairs: PairedMethodExercise[],
                                  overrideMethod?: TrainingMethodology
                                ) => {
                                  updateStudent((st) => {
                                    const ex = st.weeks[activeWeekIndex].ex[j];
                                    const nextMethod = overrideMethod || ((ex.method || 'Tradicional') as TrainingMethodology);
                                    if (overrideMethod) {
                                      ex.method = overrideMethod;
                                    }
                                    const clean = nextPairs.map((item) => ({
                                      n: item.n,
                                      sr: (item.sr || ex.sr || '3x12').trim(),
                                      k: Number.isFinite(Number(item.k)) ? Math.max(0, Number(item.k)) : 0,
                                      ...(item.videoUrl?.trim() ? { videoUrl: item.videoUrl.trim() } : {}),
                                    }));
                                    ex.methodPairs = clean;
                                    const validNames = clean.map((c) => c.n.trim()).filter(Boolean);
                                    if (validNames.length > 0) {
                                      ex.methodPair = validNames.join(' + ');
                                      const nextMeta =
                                        METHODOLOGIES.find((m) => m.id === nextMethod) || activeMeta;
                                      const seqNames = [ex.n, ...validNames].join(' → ');
                                      ex.methodDetail = `${nextMeta.shortLabel} (${validNames.length + 1} exercícios): ${seqNames} sem descanso entre eles.`;
                                    } else {
                                      delete ex.methodPair;
                                    }
                                  });
                                };

                                const expectedExtraCount = getExpectedPairedExtraCount(currentMethod);
                                const editorSlotCount = activeMeta.supportsPairing
                                  ? Math.max(expectedExtraCount, resolvedPairs.length, 1)
                                  : 0;
                                const editorSlots: PairedMethodExercise[] = Array.from(
                                  { length: editorSlotCount },
                                  (_, idx) =>
                                    resolvedPairs[idx] || {
                                      n: '',
                                      sr: x.sr || '3x12',
                                      k: 0,
                                    }
                                );

                                const primaryVideoUrl = getSafeExternalVideoUrl(videoLibItem?.v);

                                return (
                                  <div
                                    className={`p-3 rounded-xl border text-xs space-y-3 ${
                                      methodMeta
                                        ? `${methodMeta.badgeBg} ${methodMeta.badgeBorder}`
                                        : 'bg-[#18100d] border-[#3b1b18]'
                                    }`}
                                  >
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                        <Flame
                                          className="w-4 h-4 mt-0.5 flex-none"
                                          style={{ color: activeMeta.color }}
                                        />
                                        <div className="space-y-0.5 min-w-0">
                                          <strong
                                            className="font-bold block text-xs sm:text-sm"
                                            style={{
                                              color: methodMeta ? methodMeta.color : '#f2e8d2',
                                            }}
                                          >
                                            Metodologia: {activeMeta.name}
                                            {activeMeta.supportsPairing && resolvedPairs.length > 0
                                              ? ` · ${totalBlockExercises} Exercícios`
                                              : pairSummary
                                              ? ` (Combinado com ${pairSummary})`
                                              : ''}
                                          </strong>
                                          {(x.methodDetail || activeMeta.defaultDetail) ? (
                                            <span className="text-[#efe6d2] block leading-relaxed">
                                              {x.methodDetail || activeMeta.defaultDetail}
                                            </span>
                                          ) : (
                                            <span className="text-[#ab9a86] block text-[11px]">
                                              Execução padrão — toque em "Opções de Metodologia" para montar Bi-Set (2 exercícios), Tri-Set (3 exercícios), Drop Set ou Cluster.
                                            </span>
                                          )}
                                        </div>
                                      </div>

                                      {!readOnly && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setOpenMethodPanels((prev) => ({
                                              ...prev,
                                              [j]: !prev[j],
                                            }))
                                          }
                                          className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors flex-none ${
                                            isPanelOpen
                                              ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                              : 'bg-[#150c0c] border-[#d9ac3c]/45 text-[#d9ac3c] hover:bg-[#d9ac3c]/15'
                                          }`}
                                        >
                                          <SlidersHorizontal className="w-3 h-3" />
                                          <span>
                                            {isPanelOpen ? 'Fechar Opções' : 'Opções de Metodologia'}
                                          </span>
                                        </button>
                                      )}
                                    </div>

                                    {/* Visual Hypertrophy Bi-Set / Tri-Set Sequence Cards (Loads, Sets, Reps & Video Links) */}
                                    {activeMeta.supportsPairing && resolvedPairs.length > 0 && (
                                      <div className="space-y-2 pt-2 border-t border-[#3b1b18]/70">
                                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                          <span className="font-bold text-[#d9ac3c] flex items-center gap-1.5">
                                            <Layers className="w-3.5 h-3.5" />
                                            <span>
                                              Sequência do {currentMethod === 'Tri-Set' || resolvedPairs.length >= 2 ? 'Tri-Set' : activeMeta.shortLabel} ({totalBlockExercises} exercícios em sequência)
                                            </span>
                                          </span>
                                          <span className="text-[10px] text-[#c2b29d]">
                                            Transição sem pausa · Descanso após o {totalBlockExercises}º: {formatRestDuration(effectiveRestSec)}
                                          </span>
                                        </div>

                                        {/* 1st Exercise (Main Card Exercise) */}
                                        <div className="p-2.5 rounded-lg bg-[#150c0c]/90 border border-[#d9ac3c]/35 flex flex-wrap items-center justify-between gap-2">
                                          <div className="min-w-0 flex-1 space-y-1">
                                            <div className="flex items-center gap-2">
                                              <span className="px-1.5 py-0.5 rounded bg-[#d9ac3c] text-black text-[10px] font-extrabold shrink-0">
                                                1º
                                              </span>
                                              <strong className="text-xs sm:text-sm text-[#f2e8d2] font-bold truncate">
                                                {x.n}
                                              </strong>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#c2b29d] tabular-nums pl-7">
                                              <span className="px-1.5 py-0.5 rounded bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold">
                                                {effectiveSetsCount} séries × {x.actualReps || repsCount} reps
                                              </span>
                                              <span className="px-1.5 py-0.5 rounded bg-[#211312] border border-[#d9ac3c]/40 text-[#d9ac3c] font-bold">
                                                Carga: {targetLoad > 0 ? `${targetLoad} kg` : 'Carga livre'}
                                              </span>
                                            </div>
                                          </div>
                                          <div className="flex items-center gap-1.5 flex-none">
                                            {hasExerciseVideo && (
                                              <button
                                                type="button"
                                                onClick={() => onOpenVideoPlayer(x.n)}
                                                className="px-2.5 py-1.5 rounded-lg bg-[#d9ac3c] text-black text-[11px] font-bold inline-flex items-center gap-1 hover:brightness-110 cursor-pointer"
                                                title={`Assistir execução de ${x.n}`}
                                              >
                                                <Play className="w-3 h-3 fill-current" />
                                                <span>Ver vídeo</span>
                                              </button>
                                            )}
                                            {primaryVideoUrl && (
                                              <a
                                                href={primaryVideoUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="px-2.5 py-1.5 rounded-lg bg-[#211312] border border-[#d9ac3c]/45 text-[#d9ac3c] text-[11px] font-bold inline-flex items-center gap-1 hover:bg-[#d9ac3c]/15"
                                                title={`Abrir link de ${x.n}`}
                                              >
                                                <ExternalLink className="w-3 h-3" />
                                                <span>Link</span>
                                              </a>
                                            )}
                                          </div>
                                        </div>

                                        {/* 2nd and 3rd Paired Exercises */}
                                        {resolvedPairs.map((pair, pIdx) => {
                                          const { sets: pSets, reps: pReps } = splitSrSetsReps(pair.sr || x.sr);
                                          const pairVideoLib = getVideoLibItem(pair.n);
                                          const hasLibVideo = Boolean(
                                            (pairVideoLib && (pairVideoLib.v || pairVideoLib.vf)) ||
                                              pair.videoUrl?.trim()
                                          );
                                          const directUrl =
                                            getSafeExternalVideoUrl(pair.videoUrl) ||
                                            getSafeExternalVideoUrl(pairVideoLib?.v);
                                          const pairLoad = Number(pair.k) || 0;

                                          return (
                                            <div
                                              key={`${pair.n}_${pIdx}`}
                                              className="p-2.5 rounded-lg bg-[#150c0c]/90 border border-[#6fa8bf]/40 flex flex-wrap items-center justify-between gap-2.5"
                                            >
                                              <div className="min-w-0 flex-1 space-y-1.5">
                                                <div className="flex items-center gap-2">
                                                  <span className="px-1.5 py-0.5 rounded bg-[#6fa8bf] text-[#08151a] text-[10px] font-extrabold shrink-0">
                                                    {pIdx + 2}º
                                                  </span>
                                                  <strong className="text-xs sm:text-sm text-[#f2e8d2] font-bold truncate">
                                                    {pair.n}
                                                  </strong>
                                                </div>
                                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#c2b29d] tabular-nums pl-7">
                                                  <span className="px-1.5 py-0.5 rounded bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold">
                                                    {pSets} séries × {pReps} reps
                                                  </span>
                                                  {readOnly ? (
                                                    <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#211312] border border-[#d9ac3c]/40">
                                                      <span className="text-[#d9ac3c] font-bold">Carga:</span>
                                                      <input
                                                        type="number"
                                                        min={0}
                                                        step={studentRoundingStep}
                                                        aria-label={`Carga de ${pair.n} em kg`}
                                                        value={pairLoad || ''}
                                                        placeholder="0"
                                                        onChange={(e) => {
                                                          const nextVal = Math.max(0, parseFloat(e.target.value) || 0);
                                                          const updatedPairs = resolvedPairs.map((item, idx) =>
                                                            idx === pIdx ? { ...item, k: nextVal } : item
                                                          );
                                                          updateStudent((st) => {
                                                            st.weeks[activeWeekIndex].ex[j].methodPairs = updatedPairs;
                                                            st.weeks[activeWeekIndex].ex[j].ku = new Date().toISOString();
                                                          });
                                                        }}
                                                        className="w-14 bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded px-1.5 py-0.5 text-center text-[#d9ac3c] font-bold focus:outline-none"
                                                      />
                                                      <span className="text-[#d9ac3c] font-bold">kg</span>
                                                    </div>
                                                  ) : (
                                                    <span className="px-1.5 py-0.5 rounded bg-[#211312] border border-[#d9ac3c]/40 text-[#d9ac3c] font-bold">
                                                      Carga: {pairLoad > 0 ? `${pairLoad} kg` : 'Carga livre'}
                                                    </span>
                                                  )}
                                                </div>
                                              </div>

                                              <div className="flex flex-wrap items-center gap-1.5 flex-none">
                                                {hasLibVideo && (
                                                  <button
                                                    type="button"
                                                    onClick={() => onOpenVideoPlayer(pair.n, pair.videoUrl)}
                                                    className="px-2.5 py-1.5 rounded-lg bg-[#d9ac3c] text-black text-[11px] font-bold inline-flex items-center gap-1 hover:brightness-110 cursor-pointer"
                                                    title={`Assistir execução de ${pair.n}`}
                                                  >
                                                    <Play className="w-3 h-3 fill-current" />
                                                    <span>Ver vídeo</span>
                                                  </button>
                                                )}
                                                {directUrl && (
                                                  <a
                                                    href={directUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="px-2.5 py-1.5 rounded-lg bg-[#211312] border border-[#6fa8bf]/60 text-[#6fa8bf] text-[11px] font-bold inline-flex items-center gap-1 hover:bg-[#6fa8bf]/15"
                                                    title={`Abrir link do exercício ${pair.n}`}
                                                  >
                                                    <ExternalLink className="w-3 h-3" />
                                                    <span>Abrir link</span>
                                                  </a>
                                                )}
                                                {!hasLibVideo && !directUrl && !readOnly && (
                                                  <button
                                                    type="button"
                                                    onClick={() => onOpenVideoEdit(pair.n)}
                                                    className="px-2 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#d9ac3c] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                                    title={`Adicionar vídeo ou link para ${pair.n}`}
                                                  >
                                                    <Link2 className="w-3 h-3" />
                                                    <span>+ Link / Vídeo</span>
                                                  </button>
                                                )}
                                                {!hasLibVideo && !directUrl && readOnly && (
                                                  <span className="text-[10px] text-[#ab9a86] italic px-1.5">
                                                    Sem link cadastrado
                                                  </span>
                                                )}
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}

                                    {isPanelOpen && !readOnly && (
                                      <div className="pt-2.5 border-t border-[#3b1b18]/80 space-y-2.5">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <span className="text-[11px] text-[#d9ac3c] font-bold">
                                            Escolha a metodologia para {x.n}:
                                          </span>
                                          <span className="text-[10px] text-[#ab9a86]">
                                            ★ = Recomendadas para este exercício
                                          </span>
                                        </div>

                                        <div className="flex flex-wrap gap-1.5">
                                          {orderedMethods.map((m) => {
                                            const isSelected = currentMethod === m.id;
                                            const isRec =
                                              recSet.has(m.id) && m.id !== 'Tradicional';
                                            return (
                                              <button
                                                key={m.id}
                                                type="button"
                                                onClick={() => {
                                                  const allKnownDefaults = METHODOLOGIES.flatMap(
                                                    (item) => [
                                                      item.defaultDetail,
                                                      ...item.protocolPresets,
                                                    ]
                                                  );
                                                  updateStudent((st) => {
                                                    const ex = st.weeks[activeWeekIndex].ex[j];
                                                    ex.method = m.id;
                                                    if (!m.supportsPairing) {
                                                      delete ex.methodPair;
                                                      delete ex.methodPairs;
                                                    } else {
                                                      const needed = getExpectedPairedExtraCount(m.id);
                                                      const existingPairs = getResolvedMethodPairs(ex, ex.sr || '3x12');
                                                      const nextPairs = [...existingPairs];
                                                      while (nextPairs.length < needed) {
                                                        nextPairs.push({ n: '', sr: ex.sr || '3x12', k: 0 });
                                                      }
                                                      ex.methodPairs =
                                                        m.id === 'Tri-Set'
                                                          ? nextPairs.slice(0, 2)
                                                          : nextPairs.slice(0, Math.max(1, nextPairs.length));
                                                    }
                                                    if (
                                                      !ex.methodDetail ||
                                                      allKnownDefaults.includes(ex.methodDetail)
                                                    ) {
                                                      ex.methodDetail = m.defaultDetail || '';
                                                    }
                                                    if (m.id === 'Top Set + Back-off') {
                                                      const nextCfg = resolveTopSetBackOffConfig(st, ex);
                                                      if (nextCfg.enabled) {
                                                        ex.bo = {
                                                          k: nextCfg.kg,
                                                          n: nextCfg.reps,
                                                          sets: nextCfg.sets,
                                                          dropPct: nextCfg.dropPct,
                                                        };
                                                      }
                                                    } else if (!ex.fl && ex.bo && !ex.bo.manualKg) {
                                                      delete ex.bo;
                                                    }
                                                  });
                                                }}
                                                style={
                                                  isSelected
                                                    ? { borderColor: m.color, color: m.color }
                                                    : undefined
                                                }
                                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-all flex items-center gap-1 ${
                                                  isSelected
                                                    ? `${m.badgeBg} ring-1 ring-current shadow-sm`
                                                    : isRec
                                                    ? 'bg-[#1a110e] border-[#d9ac3c]/35 text-[#f2e8d2] hover:border-[#d9ac3c]'
                                                    : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#d9ac3c]/50'
                                                }`}
                                              >
                                                {isRec && (
                                                  <span className="text-[#d9ac3c] text-[9px]">★</span>
                                                )}
                                                <span>{m.shortLabel}</span>
                                              </button>
                                            );
                                          })}
                                        </div>

                                        {activeMeta.supportsPairing && (
                                          <div className="p-2.5 rounded-xl bg-[#150c0c] border border-[#6fa8bf]/35 space-y-2.5">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                              <div>
                                                <strong className="text-[11px] text-[#6fa8bf] block">
                                                  Configurar Exercícios do Bloco (2 ou 3 exercícios)
                                                </strong>
                                                <span className="text-[10px] text-[#ab9a86]">
                                                  1º Principal: <strong className="text-[#f2e8d2]">{x.n}</strong> ({effectiveSetsCount}×{x.actualReps || repsCount} · {targetLoad > 0 ? `${targetLoad} kg` : 'Carga livre'})
                                                </span>
                                              </div>
                                              <div className="flex items-center gap-1.5">
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    updateMethodPairsInEx(editorSlots.slice(0, 1), 'Bi-Set / Super-Set')
                                                  }
                                                  className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-colors ${
                                                    currentMethod === 'Bi-Set / Super-Set' && editorSlots.length <= 1
                                                      ? 'bg-[#6fa8bf]/20 border-[#6fa8bf] text-[#6fa8bf]'
                                                      : 'bg-[#1a110e] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                                                  }`}
                                                >
                                                  Bi-Set (2 exercícios)
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    const two = [...editorSlots];
                                                    while (two.length < 2) {
                                                      two.push({ n: '', sr: x.sr || '3x12', k: 0 });
                                                    }
                                                    updateMethodPairsInEx(two.slice(0, 2), 'Tri-Set');
                                                  }}
                                                  className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-colors ${
                                                    currentMethod === 'Tri-Set' || editorSlots.length >= 2
                                                      ? 'bg-[#6fa8bf]/20 border-[#6fa8bf] text-[#6fa8bf]'
                                                      : 'bg-[#1a110e] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                                                  }`}
                                                >
                                                  Tri-Set (3 exercícios)
                                                </button>
                                              </div>
                                            </div>

                                            <div className="space-y-2">
                                              {editorSlots.map((slot, sIdx) => {
                                                const { sets, reps } = splitSrSetsReps(slot.sr || x.sr);
                                                const slotVideoLib = slot.n ? getVideoLibItem(slot.n) : undefined;
                                                const hasSlotLibVideo = Boolean(slotVideoLib && (slotVideoLib.v || slotVideoLib.vf));
                                                const slotResolvedUrl =
                                                  getSafeExternalVideoUrl(slot.videoUrl) ||
                                                  getSafeExternalVideoUrl(slotVideoLib?.v);

                                                return (
                                                  <div
                                                    key={sIdx}
                                                    className="p-2.5 rounded-lg bg-[#1a110e] border border-[#3b1b18] space-y-2"
                                                  >
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                      <span className="text-[11px] font-bold text-[#6fa8bf] flex items-center gap-1.5">
                                                        <span className="px-1.5 py-0.5 rounded bg-[#6fa8bf] text-[#08151a] text-[10px] font-extrabold">
                                                          {sIdx + 2}º
                                                        </span>
                                                        <span>Exercício Pareado</span>
                                                      </span>
                                                      <div className="flex items-center gap-1.5">
                                                        {slot.n && (
                                                          <button
                                                            type="button"
                                                            onClick={() =>
                                                              hasSlotLibVideo
                                                                ? onOpenVideoPlayer(slot.n)
                                                                : onOpenVideoEdit(slot.n)
                                                            }
                                                            className="px-2 py-0.5 rounded bg-[#211312] border border-[#d9ac3c]/40 text-[#d9ac3c] text-[10px] font-semibold cursor-pointer hover:bg-[#d9ac3c]/15"
                                                          >
                                                            {hasSlotLibVideo ? 'Ver vídeo da Biblioteca' : '+ Vídeo na Biblioteca'}
                                                          </button>
                                                        )}
                                                        {sIdx > 0 && (
                                                          <button
                                                            type="button"
                                                            onClick={() =>
                                                              updateMethodPairsInEx(
                                                                editorSlots.filter((_, idx) => idx !== sIdx),
                                                                'Bi-Set / Super-Set'
                                                              )
                                                            }
                                                            className="px-2 py-0.5 rounded bg-[#210b0a] border border-[#c0261c]/40 text-[#f87171] text-[10px] font-semibold cursor-pointer hover:bg-[#c0261c]/15"
                                                          >
                                                            Remover 3º
                                                          </button>
                                                        )}
                                                      </div>
                                                    </div>

                                                    <select
                                                      value={slot.n}
                                                      onChange={(e) => {
                                                        const chosenName = e.target.value;
                                                        const sameDayMatch = sameDayOthers.find(
                                                          (item) => item.n === chosenName
                                                        );
                                                        const matchLoad = sameDayMatch
                                                          ? getExerciseLoad(student, sameDayMatch)
                                                          : 0;
                                                        const next = editorSlots.map((item, idx) =>
                                                          idx === sIdx
                                                            ? {
                                                                ...item,
                                                                n: chosenName,
                                                                ...(sameDayMatch
                                                                  ? {
                                                                      sr: sameDayMatch.sr || item.sr,
                                                                      k: matchLoad > 0 ? matchLoad : item.k || 0,
                                                                    }
                                                                  : {}),
                                                              }
                                                            : item
                                                        );
                                                        updateMethodPairsInEx(next);
                                                      }}
                                                      className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-[#f2e8d2] focus:outline-none"
                                                    >
                                                      <option value="">Selecionar {sIdx + 2}º exercício...</option>
                                                      {pairChoices.map((opt) => (
                                                        <option key={opt} value={opt}>
                                                          {opt}
                                                        </option>
                                                      ))}
                                                    </select>

                                                    <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                                                      <div className="min-w-0">
                                                        <label className="block text-[10px] text-[#ab9a86] mb-0.5 truncate">
                                                          Carga (kg)
                                                        </label>
                                                        <input
                                                          type="number"
                                                          min={0}
                                                          step={0.5}
                                                          value={slot.k ?? 0}
                                                          onChange={(e) => {
                                                            const val = Math.max(0, parseFloat(e.target.value) || 0);
                                                            const next = editorSlots.map((item, idx) =>
                                                              idx === sIdx ? { ...item, k: val } : item
                                                            );
                                                            updateMethodPairsInEx(next);
                                                          }}
                                                          className="w-full min-w-0 bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2 py-1.5 text-[#f2e8d2] font-bold tabular-nums focus:outline-none"
                                                        />
                                                      </div>
                                                      <div className="min-w-0">
                                                        <label className="block text-[10px] text-[#ab9a86] mb-0.5 truncate">
                                                          Séries
                                                        </label>
                                                        <input
                                                          type="number"
                                                          min={1}
                                                          max={20}
                                                          value={sets}
                                                          onChange={(e) => {
                                                            const nextSets = e.target.value.replace(/\D/g, '') || '3';
                                                            const next = editorSlots.map((item, idx) =>
                                                              idx === sIdx
                                                                ? { ...item, sr: `${nextSets}x${reps}` }
                                                                : item
                                                            );
                                                            updateMethodPairsInEx(next);
                                                          }}
                                                          className="w-full min-w-0 bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2 py-1.5 text-[#f2e8d2] font-bold tabular-nums focus:outline-none"
                                                        />
                                                      </div>
                                                      <div className="min-w-0">
                                                        <label className="block text-[10px] text-[#ab9a86] mb-0.5 truncate">
                                                          Repetições
                                                        </label>
                                                        <input
                                                          type="text"
                                                          value={reps}
                                                          placeholder="12 ou 10-12"
                                                          onChange={(e) => {
                                                            const nextReps = e.target.value || '12';
                                                            const next = editorSlots.map((item, idx) =>
                                                              idx === sIdx
                                                                ? { ...item, sr: `${sets}x${nextReps}` }
                                                                : item
                                                            );
                                                            updateMethodPairsInEx(next);
                                                          }}
                                                          className="w-full min-w-0 bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2 py-1.5 text-[#f2e8d2] font-bold tabular-nums focus:outline-none"
                                                        />
                                                      </div>
                                                    </div>

                                                    <div className="space-y-1">
                                                      <label className="block text-[10px] text-[#ab9a86]">
                                                        Link demonstrativo / execução (opcional — YouTube, Instagram, etc.)
                                                      </label>
                                                      <div className="flex items-center gap-1.5 min-w-0">
                                                        <input
                                                          type="text"
                                                          value={slot.videoUrl || ''}
                                                          placeholder={
                                                            slotVideoLib?.v
                                                              ? `Biblioteca: ${slotVideoLib.v}`
                                                              : 'https://youtube.com/... (para o aluno saber o exercício)'
                                                          }
                                                          onChange={(e) => {
                                                            const next = editorSlots.map((item, idx) =>
                                                              idx === sIdx ? { ...item, videoUrl: e.target.value } : item
                                                            );
                                                            updateMethodPairsInEx(next);
                                                          }}
                                                          className="flex-1 min-w-0 bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-[#f2e8d2] text-[11px] focus:outline-none"
                                                        />
                                                        {slotResolvedUrl && (
                                                          <a
                                                            href={slotResolvedUrl}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="px-2.5 py-1.5 rounded-lg bg-[#211312] border border-[#6fa8bf]/50 text-[#6fa8bf] text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                                                            title="Testar link do exercício"
                                                          >
                                                            <ExternalLink className="w-3 h-3" />
                                                            <span>Testar</span>
                                                          </a>
                                                        )}
                                                      </div>
                                                    </div>
                                                  </div>
                                                );
                                              })}

                                              {editorSlots.length < 2 && (
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    updateMethodPairsInEx(
                                                      [...editorSlots, { n: '', sr: x.sr || '3x12', k: 0 }],
                                                      'Tri-Set'
                                                    )
                                                  }
                                                  className="w-full py-1.5 rounded-lg border border-dashed border-[#6fa8bf]/60 text-[#6fa8bf] hover:bg-[#6fa8bf]/10 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors"
                                                >
                                                  <Plus className="w-3.5 h-3.5" />
                                                  <span>Adicionar 3º Exercício (Converter em Tri-Set)</span>
                                                </button>
                                              )}
                                            </div>
                                          </div>
                                        )}

                                        <div className="space-y-1.5">
                                          <input
                                            type="text"
                                            value={x.methodDetail || ''}
                                            placeholder={
                                              activeMeta.defaultDetail ||
                                              'Detalhes ou protocolo da execução...'
                                            }
                                            onChange={(e) =>
                                              updateStudent((st) => {
                                                const ex = st.weeks[activeWeekIndex].ex[j];
                                                ex.methodDetail = e.target.value;
                                                if (ex.method === 'Top Set + Back-off' && ex.bo && !ex.bo.manualKg) {
                                                  delete ex.bo.dropPct;
                                                  syncExBackOffIfAuto(st, ex);
                                                }
                                              })
                                            }
                                            className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-[#f2e8d2] focus:outline-none"
                                          />
                                          {activeMeta.protocolPresets.length > 0 && (
                                            <div className="flex flex-wrap gap-1">
                                              {activeMeta.protocolPresets.map((preset) => (
                                                <button
                                                  key={preset}
                                                  type="button"
                                                  onClick={() =>
                                                    updateStudent((st) => {
                                                      const ex = st.weeks[activeWeekIndex].ex[j];
                                                      ex.methodDetail = preset;
                                                      if (ex.method === 'Top Set + Back-off') {
                                                        if (ex.bo) {
                                                          delete ex.bo.dropPct;
                                                          delete ex.bo.sets;
                                                          delete ex.bo.manualKg;
                                                        }
                                                        syncExBackOffIfAuto(st, ex);
                                                      }
                                                    })
                                                  }
                                                  className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer transition-colors text-left ${
                                                    x.methodDetail === preset
                                                      ? 'bg-[#d9ac3c]/20 border-[#d9ac3c] text-[#d9ac3c] font-semibold'
                                                      : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                                                  }`}
                                                >
                                                  {preset}
                                                </button>
                                              ))}
                                            </div>
                                          )}

                                          {(currentMethod === 'Top Set + Back-off' || Boolean(x.bo)) && (
                                            <div className="mt-2 p-2.5 rounded-xl bg-[#150c0c] border border-[#c0261c]/45 space-y-2">
                                              <div className="flex flex-wrap items-center justify-between gap-2">
                                                <strong className="text-[11px] text-[#d9ac3c]">
                                                  Configuração dos Back-off Sets
                                                </strong>
                                                <span className="text-[10px] text-[#ab9a86] tabular-nums">
                                                  Top Set: {targetLoad > 0 ? `${targetLoad} kg` : 'Livre'} → Back-off: {boCfg.kg > 0 ? `${boCfg.kg} kg` : '—'} ({boCfg.sets}×{boCfg.reps})
                                                </span>
                                              </div>
                                              <div className="grid grid-cols-3 gap-2">
                                                <div>
                                                  <label className="block text-[10px] text-[#ab9a86] mb-0.5">
                                                    Carga (kg)
                                                  </label>
                                                  <input
                                                    type="number"
                                                    min={0}
                                                    step={studentRoundingStep}
                                                    value={boCfg.kg || ''}
                                                    onChange={(e) => {
                                                      const nextKg = Math.max(0, parseFloat(e.target.value) || 0);
                                                      updateStudent((st) => {
                                                        const ex = st.weeks[activeWeekIndex].ex[j];
                                                        ex.bo = {
                                                          k: nextKg,
                                                          n: boCfg.reps,
                                                          sets: boCfg.sets,
                                                          dropPct:
                                                            targetLoad > 0 && nextKg > 0
                                                              ? Math.max(1, Math.round((1 - nextKg / targetLoad) * 100))
                                                              : boCfg.dropPct,
                                                          manualKg: true,
                                                        };
                                                      });
                                                    }}
                                                    className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2 py-1 text-xs font-bold text-[#f2e8d2] text-center tabular-nums focus:outline-none"
                                                  />
                                                </div>
                                                <div>
                                                  <label className="block text-[10px] text-[#ab9a86] mb-0.5">
                                                    Séries Back-off
                                                  </label>
                                                  <input
                                                    type="number"
                                                    min={1}
                                                    max={6}
                                                    value={boCfg.sets || 3}
                                                    onChange={(e) => {
                                                      const nextSets = Math.min(
                                                        6,
                                                        Math.max(1, parseInt(e.target.value, 10) || 1)
                                                      );
                                                      updateStudent((st) => {
                                                        const ex = st.weeks[activeWeekIndex].ex[j];
                                                        ex.bo = {
                                                          k: boCfg.kg,
                                                          n: boCfg.reps,
                                                          sets: nextSets,
                                                          dropPct: boCfg.dropPct,
                                                          ...(boCfg.isManualKg ? { manualKg: true } : {}),
                                                        };
                                                      });
                                                    }}
                                                    className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2 py-1 text-xs font-bold text-[#f2e8d2] text-center tabular-nums focus:outline-none"
                                                  />
                                                </div>
                                                <div>
                                                  <label className="block text-[10px] text-[#ab9a86] mb-0.5">
                                                    Reps
                                                  </label>
                                                  <input
                                                    type="number"
                                                    min={1}
                                                    max={30}
                                                    value={boCfg.reps || 3}
                                                    onChange={(e) => {
                                                      const nextReps = Math.max(
                                                        1,
                                                        parseInt(e.target.value, 10) || 1
                                                      );
                                                      updateStudent((st) => {
                                                        const ex = st.weeks[activeWeekIndex].ex[j];
                                                        ex.bo = {
                                                          k: boCfg.kg,
                                                          n: nextReps,
                                                          sets: boCfg.sets,
                                                          dropPct: boCfg.dropPct,
                                                          ...(boCfg.isManualKg ? { manualKg: true } : {}),
                                                        };
                                                      });
                                                    }}
                                                    className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2 py-1 text-xs font-bold text-[#f2e8d2] text-center tabular-nums focus:outline-none"
                                                  />
                                                </div>
                                              </div>
                                              <div className="flex flex-wrap items-center gap-1">
                                                {[10, 12, 15, 20].map((pct) => (
                                                  <button
                                                    key={pct}
                                                    type="button"
                                                    onClick={() =>
                                                      updateStudent((st) => {
                                                        const ex = st.weeks[activeWeekIndex].ex[j];
                                                        const nextKg =
                                                          targetLoad > 0
                                                            ? Math.max(
                                                                studentRoundingStep,
                                                                roundToStep(
                                                                  targetLoad * (1 - pct / 100),
                                                                  studentRoundingStep
                                                                )
                                                              )
                                                            : boCfg.kg;
                                                        ex.bo = {
                                                          k: nextKg,
                                                          n: boCfg.reps,
                                                          sets: boCfg.sets,
                                                          dropPct: pct,
                                                        };
                                                      })
                                                    }
                                                    className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer tabular-nums ${
                                                      !boCfg.isManualKg && boCfg.dropPct === pct
                                                        ? 'bg-[#c0261c]/25 border-[#c0261c] text-[#ff8a80]'
                                                        : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                                                    }`}
                                                  >
                                                    −{pct}%
                                                  </button>
                                                ))}
                                                {boCfg.isManualKg && (
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      updateStudent((st) => {
                                                        const ex = st.weeks[activeWeekIndex].ex[j];
                                                        if (ex.bo) {
                                                          delete ex.bo.manualKg;
                                                          syncExBackOffIfAuto(st, ex);
                                                        }
                                                      })
                                                    }
                                                    className="ml-auto px-2 py-0.5 rounded text-[10px] font-bold border border-[#d9ac3c]/50 text-[#d9ac3c] hover:bg-[#d9ac3c]/15 cursor-pointer"
                                                  >
                                                    Recalcular Auto
                                                  </button>
                                                )}
                                              </div>
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}

                              {/* Fixed Technique Notes Pinned Box (Visible to Student on demand & Coach) */}
                              {(readOnly ? isCardObsVisible : isCardObsVisible) && fixedTechNote.trim() && (
                                <div className="p-2.5 rounded-lg bg-gradient-to-r from-[#24180c] to-[#17100c] border border-[#d9ac3c]/50 text-xs flex items-start gap-2.5 shadow-xs">
                                  <Pin className="w-4 h-4 text-[#d9ac3c] mt-0.5 flex-none" />
                                  <div className="space-y-0.5">
                                    <strong className="text-[#d9ac3c] font-bold flex items-center gap-1.5">
                                      <span>Notas de Técnica · Ponto de Atenção Fixo</span>
                                    </strong>
                                    <p className="text-[#f2e8d2] leading-relaxed whitespace-pre-line">
                                      {fixedTechNote}
                                    </p>
                                  </div>
                                </div>
                              )}

                              {/* Exercise / Methodology Block Fatigue Alert (Anti-Collapse Guard) */}
                              {(() => {
                                const exFatigueAlert = analyzeExerciseBlockFatigue(
                                  x,
                                  student,
                                  fatigueOverview.weeksByIndex[activeWeekIndex],
                                  fatigueOverview.blockByWeekIndex[activeWeekIndex]
                                );
                                if (!exFatigueAlert) return null;
                                return (
                                  <div
                                    role="alert"
                                    className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                                      exFatigueAlert.level === 'critico'
                                        ? 'bg-[#2a0b0a] border-[#c0261c]/80 text-red-100'
                                        : 'bg-amber-950/40 border-amber-500/55 text-amber-100'
                                    }`}
                                  >
                                    {exFatigueAlert.level === 'critico' ? (
                                      <ShieldAlert className="w-4 h-4 text-red-300 mt-0.5 flex-none" />
                                    ) : (
                                      <AlertTriangle className="w-4 h-4 text-amber-300 mt-0.5 flex-none" />
                                    )}
                                    <div className="space-y-0.5 min-w-0">
                                      <strong className="font-bold block">
                                        {exFatigueAlert.title}
                                      </strong>
                                      <span className="block opacity-95 leading-snug">
                                        {exFatigueAlert.message}
                                      </span>
                                      <span className="block text-[11px] opacity-85">
                                        💡 {exFatigueAlert.tip}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })()}

                              {/* Progression Instruction Guidance Box */}
                              {(readOnly ? isCardObsVisible : isCardObsVisible) && (
                                <div className="p-2.5 rounded-lg bg-[#191210] border border-[#3b1b18] text-xs flex items-start gap-2.5">
                                  <TrendingUp className="w-4 h-4 text-[#d9ac3c] mt-0.5 flex-none" />
                                  <div className="space-y-0.5">
                                    <strong className="text-[#d9ac3c] font-bold block">
                                      Sugestão de Progressão
                                    </strong>
                                    <span className="text-[#efe6d2]/90 block leading-relaxed">
                                      {progressionText}
                                    </span>
                                  </div>
                                </div>
                              )}

                              {/* Set execution rows */}
                              <div className="space-y-1.5 pt-1">
                                {/* Automatic / Coach-Customized Warm-Up Routine */}
                                {x.wu && !isCardio && !isMobility ? (
                                  <div className="space-y-1.5 p-2.5 rounded-xl bg-[#18100d] border border-[#3b1b18]">
                                    <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                        <Flame className="w-3.5 h-3.5 text-[#d9ac3c]" />
                                        <strong className="text-[#d9ac3c]">
                                          {x.wlCustom ? 'Aquecimento Personalizado' : warmupRoutine.protocolName}
                                        </strong>
                                        <span className="text-[#ab9a86] tabular-nums">
                                          · Base: {targetLoad > 0 ? `${targetLoad} kg` : 'Carga livre'}
                                        </span>
                                      </div>
                                      {!readOnly && (
                                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                          <select
                                            aria-label="Arredondamento de cargas"
                                            title="Adaptar arredondamento para anilhas da academia (ex: academias de rede sem 1,25kg ou 2,5kg)"
                                            value={studentRoundingStep}
                                            onChange={(e) =>
                                              handleSetStudentRoundingStep(
                                                Number(e.target.value) as LoadRoundingStep
                                              )
                                            }
                                            className="min-h-[28px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-md px-2 py-0.5 text-[10px] font-bold text-[#d9ac3c] focus:outline-none cursor-pointer"
                                          >
                                            {LOAD_ROUNDING_OPTIONS.map((opt) => (
                                              <option key={opt.step} value={opt.step}>
                                                Arred: {opt.label}
                                              </option>
                                            ))}
                                          </select>
                                          <button
                                            type="button"
                                            onClick={() => handleAddWarmupSet(activeWeekIndex, j)}
                                            className="min-h-[28px] px-2 py-0.5 rounded-md bg-[#211312] border border-[#d9ac3c]/50 hover:bg-[#d9ac3c] hover:text-black text-[#d9ac3c] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                                            title="Adicionar série manual de aquecimento (carga e repetições)"
                                          >
                                            <Plus className="w-3 h-3" />
                                            <span>Série</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleGenerateExerciseWarmup(activeWeekIndex, j, true)
                                            }
                                            className="min-h-[28px] px-1.5 text-[#d9ac3c] hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                                            title="Recalcular rampa automática com o arredondamento selecionado"
                                          >
                                            <RotateCcw className="w-3 h-3" />
                                            <span>Recalcular</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleGenerateExerciseWarmup(activeWeekIndex, j, false)
                                            }
                                            className="min-h-[28px] px-1 text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
                                          >
                                            Ocultar
                                          </button>
                                        </div>
                                      )}
                                    </div>

                                    {warmupSuggestions.map((ws, wIdx) => {
                                      const setKey = `w${wIdx}`;
                                      const isDone = doneMap[setKey];
                                      const setRpe = x.rpe?.[setKey];
                                      return (
                                        <div
                                          key={setKey}
                                          className={`flex items-center justify-between gap-2 p-2.5 sm:p-3 rounded-xl transition-all duration-300 ${
                                            workoutFontScale === 'extra' ? 'py-3.5' : ''
                                          } ${
                                            isDone
                                              ? 'bg-[#2a2008] border border-[#d9ac3c]/50 text-[#f2e8d2]/70'
                                              : 'bg-[#211312] border border-[#3b1b18] text-[#f2e8d2]'
                                          }`}
                                        >
                                          <div className="min-w-0 flex-1 space-y-0.5">
                                            <div className="flex items-center gap-1.5">
                                              <span className={`font-semibold ${
                                                workoutFontScale === 'extra'
                                                  ? 'text-sm sm:text-base text-[#e8c056]'
                                                  : workoutFontScale === 'large'
                                                  ? 'text-xs sm:text-sm text-[#d9ac3c]'
                                                  : 'text-[11px] sm:text-xs text-[#ab9a86]'
                                              }`}>
                                                Aquec. {wIdx + 1}
                                              </span>
                                              <span className={`px-1.5 py-0.5 rounded bg-[#150c0c] border border-[#3b1b18] text-[#d9ac3c] font-bold tabular-nums ${
                                                workoutFontScale === 'extra'
                                                  ? 'text-xs px-2 py-0.5'
                                                  : workoutFontScale === 'large'
                                                  ? 'text-[11px]'
                                                  : 'text-[10px]'
                                              }`}>
                                                {ws.pct}%
                                              </span>
                                            </div>
                                            {readOnly ? (
                                              <div>
                                                <b className={`block tabular-nums truncate ${
                                                  workoutFontScale === 'extra'
                                                    ? 'text-xl sm:text-2xl text-[#f6d77c] font-black'
                                                    : workoutFontScale === 'large'
                                                    ? 'text-lg sm:text-xl text-[#f2e8d2] font-black'
                                                    : 'text-base sm:text-lg text-[#f2e8d2] font-bold'
                                                }`}>
                                                  <span className="text-[#d9ac3c]">{ws.kg ? `${ws.kg} kg` : 'Leve'}</span>
                                                  <span className="text-[#ab9a86] mx-1">×</span>
                                                  <span>{ws.reps} reps</span>
                                                </b>
                                                {!isCardSetsOnly && (
                                                  <span className={`text-[#ab9a86] block truncate ${
                                                    workoutFontScale === 'extra' ? 'text-xs' : 'text-[10px]'
                                                  }`}>
                                                    {ws.cue} · Descanso {ws.restSec}s
                                                  </span>
                                                )}
                                              </div>
                                            ) : (
                                              <div className="space-y-1 pt-0.5">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                  <div className="flex items-center gap-1 bg-[#150c0c] border border-[#3b1b18] focus-within:border-[#d9ac3c] rounded-lg px-2 py-1">
                                                    <input
                                                      type="number"
                                                      inputMode="decimal"
                                                      min="0"
                                                      step={studentRoundingStep}
                                                      aria-label={`Carga aquecimento ${wIdx + 1} (kg)`}
                                                      value={ws.kg || ''}
                                                      placeholder="Leve"
                                                      onFocus={(e) => e.target.select()}
                                                      onChange={(e) => {
                                                        const val = parseFloat(e.target.value);
                                                        handleUpdateWarmupSet(
                                                          activeWeekIndex,
                                                          j,
                                                          wIdx,
                                                          Number.isFinite(val) ? val : 0,
                                                          ws.reps
                                                        );
                                                      }}
                                                      className="w-14 bg-transparent text-xs font-bold text-[#d9ac3c] text-center tabular-nums focus:outline-none"
                                                    />
                                                    <span className="text-[10px] text-[#ab9a86] font-semibold">
                                                      kg
                                                    </span>
                                                  </div>
                                                  <span className="text-[#ab9a86] font-bold">×</span>
                                                  <div className="flex items-center gap-1 bg-[#150c0c] border border-[#3b1b18] focus-within:border-[#d9ac3c] rounded-lg px-2 py-1">
                                                    <input
                                                      type="number"
                                                      inputMode="numeric"
                                                      min="1"
                                                      max="99"
                                                      aria-label={`Repetições aquecimento ${wIdx + 1}`}
                                                      value={ws.reps || ''}
                                                      onFocus={(e) => e.target.select()}
                                                      onChange={(e) => {
                                                        const val = parseInt(e.target.value, 10);
                                                        handleUpdateWarmupSet(
                                                          activeWeekIndex,
                                                          j,
                                                          wIdx,
                                                          ws.kg,
                                                          Number.isFinite(val) && val > 0 ? val : 1
                                                        );
                                                      }}
                                                      className="w-10 bg-transparent text-xs font-bold text-[#f2e8d2] text-center tabular-nums focus:outline-none"
                                                    />
                                                    <span className="text-[10px] text-[#ab9a86] font-semibold">
                                                      reps
                                                    </span>
                                                  </div>
                                                </div>
                                                <span className="text-[10px] text-[#ab9a86] block">
                                                  {ws.cue} · Descanso {ws.restSec}s
                                                </span>
                                              </div>
                                            )}
                                          </div>
                                          {readOnly ? (
                                            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                                              {(!isCardSetsOnly || setsOnlyShowRpeFailure) && (
                                                <div
                                                  className={`flex items-center gap-1 bg-[#150c0c] border border-[#3b1b18] rounded-xl focus-within:border-[#d9ac3c] ${
                                                    workoutFontScale === 'extra'
                                                      ? 'h-12 px-2.5'
                                                      : workoutFontScale === 'large'
                                                      ? 'h-11 px-2'
                                                      : 'h-10 px-2'
                                                  }`}
                                                  title="RPE Percebido nesta série"
                                                >
                                                  <span className={`text-[#ab9a86] font-bold uppercase ${
                                                    workoutFontScale === 'extra' ? 'text-xs' : 'text-[10px]'
                                                  }`}>
                                                    RPE
                                                  </span>
                                                  <input
                                                    type="number"
                                                    step="0.5"
                                                    min="1"
                                                    max="10"
                                                    value={setRpe !== undefined ? setRpe : ''}
                                                    placeholder="—"
                                                    onChange={(e) =>
                                                      handleSetRPE(
                                                        activeWeekIndex,
                                                        j,
                                                        setKey,
                                                        parseFloat(e.target.value)
                                                      )
                                                    }
                                                    className={`bg-transparent text-center font-black text-[#d9ac3c] focus:outline-none tabular-nums ${
                                                      workoutFontScale === 'extra'
                                                        ? 'w-9 text-base'
                                                        : workoutFontScale === 'large'
                                                        ? 'w-8 text-sm'
                                                        : 'w-8 text-xs'
                                                    }`}
                                                  />
                                                </div>
                                              )}
                                              <SetCheckButton
                                                isDone={Boolean(isDone)}
                                                size={
                                                  workoutFontScale === 'extra'
                                                    ? 'xl'
                                                    : workoutFontScale === 'large'
                                                    ? 'lg'
                                                    : 'md'
                                                }
                                                ariaLabel={`Marcar aquecimento ${wIdx + 1} como concluído`}
                                                onToggle={() =>
                                                  handleToggleSet(
                                                    activeWeekIndex,
                                                    j,
                                                    setKey,
                                                    ws.restSec
                                                  )
                                                }
                                              />
                                            </div>
                                          ) : (
                                            <div className="flex items-center gap-1.5 shrink-0">
                                              {setRpe !== undefined && (
                                                <span className="px-2 py-0.5 rounded-md bg-[#150c0c] border border-[#3b1b18] text-[10px] font-bold text-[#d9ac3c] tabular-nums">
                                                  RPE {setRpe}
                                                </span>
                                              )}
                                              <span
                                                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                                                  isDone
                                                    ? 'bg-[#d9ac3c]/20 border-[#d9ac3c]/60 text-[#d9ac3c]'
                                                    : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                                                }`}
                                              >
                                                {isDone ? '✔ Feito' : 'Aguardando'}
                                              </span>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleRemoveWarmupSet(activeWeekIndex, j, wIdx)
                                                }
                                                aria-label={`Remover série de aquecimento ${wIdx + 1}`}
                                                title="Remover série de aquecimento"
                                                className="min-w-[30px] min-h-[30px] rounded-lg bg-[#150c0c] border border-[#3b1b18] hover:border-[#c0261c] text-[#ab9a86] hover:text-[#f87171] flex items-center justify-center cursor-pointer transition-colors"
                                              >
                                                <Trash2 className="w-3.5 h-3.5" />
                                              </button>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  !readOnly && !isCardio && !isMobility && (
                                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#160f0d] border border-dashed border-[#3b1b18] text-xs">
                                      <span className="text-[#ab9a86] flex items-center gap-1.5">
                                        <Flame className="w-3.5 h-3.5 text-[#d9ac3c]" />
                                        <span>
                                          Sugestão:{' '}
                                          <strong className="text-[#f2e8d2]">
                                            {warmupRoutine.protocolName}
                                          </strong>
                                          {targetLoad > 0 ? ` (${warmupRoutine.sets.map((s) => `${s.kg}kg`).join(' → ')})` : ''}
                                        </span>
                                      </span>
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => handleAddWarmupSet(activeWeekIndex, j)}
                                          className="px-2.5 py-1 rounded-lg bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] font-semibold text-[11px] transition-colors cursor-pointer whitespace-nowrap"
                                        >
                                          + Manual
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleGenerateExerciseWarmup(activeWeekIndex, j, true)
                                          }
                                          className="px-2.5 py-1 rounded-lg bg-[#211312] border border-[#d9ac3c]/50 text-[#d9ac3c] font-bold text-[11px] hover:bg-[#d9ac3c] hover:text-black transition-colors cursor-pointer whitespace-nowrap"
                                        >
                                          + Calcular Aquecimento
                                        </button>
                                      </div>
                                    </div>
                                  )
                                )}

                                {/* Main Working Sets Header (distinguish clearly from warm-up) */}
                                {readOnly && effectiveSetsCount > 0 && (
                                  <div className={`flex flex-wrap items-center justify-between gap-2 px-1 pt-1 font-bold uppercase tracking-wider ${
                                    workoutFontScale === 'extra'
                                      ? 'text-xs sm:text-sm text-[#e8c056]'
                                      : workoutFontScale === 'large'
                                      ? 'text-[11px] text-[#d9ac3c]'
                                      : 'text-[10px] text-[#ab9a86]'
                                  }`}>
                                    <div className="flex items-center gap-2">
                                      <span>
                                        {parsedRx.unitLabel === 'min'
                                          ? 'Execução Prescrita'
                                          : parsedRx.isIsometry
                                          ? 'Séries de Isometria'
                                          : 'Séries Principais'}
                                      </span>
                                      <span className="tabular-nums text-[#d9ac3c]">
                                        {doneWorkingCount}/{effectiveSetsCount} feitas
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                      {isCardSetsOnly && (
                                        <button
                                          type="button"
                                          onClick={toggleSetsOnlyRpeFailure}
                                          className={`px-2 py-0.5 rounded-md border text-[10px] font-bold normal-case tracking-normal cursor-pointer transition-colors ${
                                            setsOnlyShowRpeFailure
                                              ? 'bg-[#d9ac3c]/20 border-[#d9ac3c] text-[#d9ac3c]'
                                              : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#d9ac3c]/50'
                                          }`}
                                          title="Mostrar ou ocultar campos de RPE e falha nas séries"
                                        >
                                          {setsOnlyShowRpeFailure ? 'Ocultar RPE/Falha' : '+ RPE / Falha'}
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                )}

                                {/* Main Working Sets */}
                                {Array.from({ length: effectiveSetsCount }).map((_, sIdx) => {
                                  const setKey = `s${sIdx}`;
                                  const isDone = doneMap[setKey];
                                  const isFailedSet = failure?.setIndex === sIdx;
                                  const setRpe = x.rpe?.[setKey];
                                  const rowRpeValue = isFailedSet ? 10 : setRpe;
                                  const setRpeStyle =
                                    typeof rowRpeValue === 'number' && rowRpeValue > 0
                                      ? getRpeColorStyle(rowRpeValue)
                                      : null;
                                  const waveInfo =
                                    x.method === 'Wave Loading'
                                      ? getWaveLoadingSetLoad(
                                          targetLoad,
                                          sIdx,
                                          effectiveSetsCount,
                                          x.methodDetail,
                                          studentRoundingStep
                                        )
                                      : null;
                                  const effectiveActiveLoad =
                                    x.actualLoadKg && x.actualLoadKg > 0 ? x.actualLoadKg : targetLoad;
                                  const displaySetLoad = waveInfo
                                    ? waveInfo.kg || effectiveActiveLoad
                                    : effectiveActiveLoad;
                                  const isTopSetMethodRow =
                                    !isCardio &&
                                    !isMobility &&
                                    (x.method === 'Top Set + Back-off' || boCfg.enabled);

                                  let methodSetBadge: { label: string; className: string } | null =
                                    null;
                                  if (!isCardio && !isMobility) {
                                    if (isTopSetMethodRow) {
                                      methodSetBadge = {
                                        label: 'TOP SET',
                                        className:
                                          'bg-[#d9ac3c]/20 border-[#d9ac3c]/70 text-[#d9ac3c]',
                                      };
                                    } else if (waveInfo) {
                                      methodSetBadge = {
                                        label: `ONDA ${waveInfo.waveIndex}.${waveInfo.stepIndex} · ${waveInfo.pctOfTop}%`,
                                        className:
                                          'bg-[#e67e22]/15 border-[#e67e22]/55 text-[#f39c12]',
                                      };
                                    } else if (
                                      x.method === 'Drop Set' &&
                                      sIdx === effectiveSetsCount - 1
                                    ) {
                                      methodSetBadge = {
                                        label: '+ DROP SET',
                                        className:
                                          'bg-[#c0261c]/20 border-[#c0261c]/70 text-[#ff8a80]',
                                      };
                                    } else if (x.method === 'Cluster Set') {
                                      methodSetBadge = {
                                        label: 'CLUSTER',
                                        className:
                                          'bg-[#d9ac3c]/15 border-[#d9ac3c]/55 text-[#d9ac3c]',
                                      };
                                    } else if (
                                      x.method === 'Rest-Pause' &&
                                      sIdx === effectiveSetsCount - 1
                                    ) {
                                      methodSetBadge = {
                                        label: '+ REST-PAUSE',
                                        className:
                                          'bg-[#e67e22]/15 border-[#e67e22]/55 text-[#f39c12]',
                                      };
                                    } else if (x.method === 'Myo-Reps' && sIdx === 0) {
                                      methodSetBadge = {
                                        label: 'ATIVAÇÃO MYO',
                                        className:
                                          'bg-[#9b59b6]/20 border-[#9b59b6]/60 text-[#d29be8]',
                                      };
                                    } else if (
                                      x.method === 'AMRAP' &&
                                      sIdx === effectiveSetsCount - 1
                                    ) {
                                      methodSetBadge = {
                                        label: 'AMRAP (MÁX)',
                                        className:
                                          'bg-[#c0261c]/20 border-[#c0261c]/70 text-[#ff8a80]',
                                      };
                                    } else if (x.method === 'Tempo Controlado') {
                                      methodSetBadge = {
                                        label: 'TEMPO',
                                        className:
                                          'bg-[#6fa8bf]/15 border-[#6fa8bf]/55 text-[#6fa8bf]',
                                      };
                                    } else if (x.method === 'Pausa Isométrica') {
                                      methodSetBadge = {
                                        label: 'PAUSA',
                                        className:
                                          'bg-[#d9ac3c]/15 border-[#d9ac3c]/55 text-[#d9ac3c]',
                                      };
                                    }
                                  }

                                  return (
                                    <div
                                      key={setKey}
                                      style={
                                        setRpeStyle
                                          ? {
                                              backgroundImage: setRpeStyle.rowGradient,
                                              borderColor: setRpeStyle.borderColor,
                                            }
                                          : undefined
                                      }
                                      className={`flex items-center justify-between gap-1.5 sm:gap-2 px-2.5 py-2.5 sm:px-3 sm:py-3 rounded-xl transition-all duration-300 ${
                                        workoutFontScale === 'extra' ? 'py-3.5 sm:py-4' : ''
                                      } ${
                                        isFailedSet
                                          ? 'bg-[#2a0b09] border border-[#c0261c]/80 text-[#f2e8d2]'
                                          : isDone
                                          ? 'bg-[#2a2008] border border-[#d9ac3c]/60 text-[#f2e8d2]/80 shadow-[0_0_12px_rgba(217,172,60,0.12)]'
                                          : isTopSetMethodRow
                                          ? 'bg-gradient-to-r from-[#281b0c] to-[#211312] border border-[#d9ac3c]/60 text-[#f2e8d2] shadow-[0_0_10px_rgba(217,172,60,0.08)]'
                                          : 'bg-[#211312] border border-[#3b1b18] text-[#f2e8d2]'
                                      }`}
                                    >
                                      <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center sm:gap-3">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className={`font-semibold ${
                                            workoutFontScale === 'extra'
                                              ? 'text-sm sm:text-base text-[#e8c056] font-bold'
                                              : workoutFontScale === 'large'
                                              ? 'text-xs sm:text-sm text-[#f2e8d2] font-semibold'
                                              : 'text-[11px] sm:text-xs text-[#ab9a86] sm:text-[#f2e8d2]'
                                          }`}>
                                            {parsedRx.unitLabel === 'min'
                                              ? setsCount === 1
                                                ? 'Cardio'
                                                : `Bloco ${sIdx + 1}`
                                              : parsedRx.isIsometry
                                              ? `Isom. ${sIdx + 1}`
                                              : `Série ${sIdx + 1}`}
                                          </span>
                                          {methodSetBadge && (
                                            <span
                                              className={`px-1.5 py-0.5 rounded border font-extrabold uppercase tracking-wide whitespace-nowrap ${
                                                workoutFontScale === 'extra' ? 'text-xs' : 'text-[9px] sm:text-[10px]'
                                              } ${methodSetBadge.className}`}
                                            >
                                              {methodSetBadge.label}
                                            </span>
                                          )}
                                          {isFailedSet && failure && (
                                            <span className={`font-bold text-[#ff8a80] ${
                                              workoutFontScale === 'extra' ? 'text-xs' : 'text-[10px]'
                                            }`}>
                                              · Falhou ({failure.n}/{failure.t})
                                            </span>
                                          )}
                                        </div>
                                        <b className={`text-[#d9ac3c] font-black tabular-nums truncate ${
                                          workoutFontScale === 'extra'
                                            ? 'text-2xl sm:text-3xl text-[#f6d77c] drop-shadow-sm'
                                            : workoutFontScale === 'large'
                                            ? 'text-xl sm:text-2xl text-[#d9ac3c]'
                                            : 'text-base sm:text-xl text-[#d9ac3c]'
                                        }`}>
                                          {parsedRx.unitLabel === 'min'
                                            ? `${repsCount} min${displaySetLoad ? ` · ${displaySetLoad} kg` : ''}`
                                            : parsedRx.isIsometry
                                            ? `${repsCount}s sustentação`
                                            : isMobility
                                            ? `${repsCount} reps`
                                            : `${displaySetLoad ? `${displaySetLoad} kg` : 'Livre'} × ${x.actualReps || repsCount} reps`}
                                        </b>
                                      </div>
                                      {readOnly ? (
                                        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                                          {(!isCardSetsOnly || setsOnlyShowRpeFailure) && (
                                            <div
                                              style={
                                                setRpeStyle
                                                  ? { borderColor: setRpeStyle.badgeBorder }
                                                  : undefined
                                              }
                                              className={`flex items-center gap-0.5 sm:gap-1 bg-[#150c0c] border border-[#3b1b18] rounded-xl focus-within:border-[#d9ac3c] ${
                                                workoutFontScale === 'extra'
                                                  ? 'h-12 px-2.5'
                                                  : workoutFontScale === 'large'
                                                  ? 'h-11 px-2'
                                                  : 'h-10 px-2'
                                              }`}
                                              title="Registrar RPE percebido nesta série"
                                            >
                                              <span className={`text-[#ab9a86] font-bold uppercase ${
                                                workoutFontScale === 'extra' ? 'text-xs' : 'text-[9px] sm:text-[10px]'
                                              }`}>
                                                RPE
                                              </span>
                                              <input
                                                type="number"
                                                step="0.5"
                                                min="1"
                                                max="10"
                                                value={setRpe !== undefined ? setRpe : ''}
                                                placeholder={String(x.r || (parsedRx.isDuration ? 7 : 8))}
                                                onChange={(e) =>
                                                  handleSetRPE(
                                                    activeWeekIndex,
                                                    j,
                                                    setKey,
                                                    parseFloat(e.target.value)
                                                  )
                                                }
                                                style={
                                                  setRpeStyle ? { color: setRpeStyle.color } : undefined
                                                }
                                                className={`bg-transparent text-center font-black text-[#d9ac3c] focus:outline-none tabular-nums ${
                                                  workoutFontScale === 'extra'
                                                    ? 'w-9 sm:w-12 text-base'
                                                    : workoutFontScale === 'large'
                                                    ? 'w-8 sm:w-11 text-sm'
                                                    : 'w-7 sm:w-10 text-xs sm:text-sm'
                                                }`}
                                              />
                                            </div>
                                          )}
                                          <SetCheckButton
                                            isDone={Boolean(isDone)}
                                            size={
                                              workoutFontScale === 'extra'
                                                ? 'xl'
                                                : workoutFontScale === 'large'
                                                ? 'lg'
                                                : 'md'
                                            }
                                            ariaLabel={`Marcar série ${sIdx + 1} como concluída`}
                                            onToggle={() =>
                                              handleToggleSet(activeWeekIndex, j, setKey)
                                            }
                                          />
                                          {!parsedRx.isDuration && (!isCardSetsOnly || setsOnlyShowRpeFailure) && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                updateStudent((st) => {
                                                  st.weeks[activeWeekIndex].ex[j].fp = sIdx;
                                                })
                                              }
                                              className={`flex-none rounded-full flex items-center justify-center border border-[#c0261c]/80 text-[#c0261c] hover:bg-[#c0261c] hover:text-white font-black cursor-pointer transition-colors ${
                                                workoutFontScale === 'extra'
                                                  ? 'w-12 h-12 text-base'
                                                  : workoutFontScale === 'large'
                                                  ? 'w-11 h-11 text-sm'
                                                  : 'w-9 h-9 sm:w-10 sm:h-10 text-xs'
                                              }`}
                                              title="Registrar falha nesta série"
                                              aria-label="Registrar falha nesta série"
                                            >
                                              ✕
                                            </button>
                                          )}
                                        </div>
                                      ) : (
                                        <div className="flex items-center gap-1.5 shrink-0">
                                          {setRpe !== undefined && (
                                            <span
                                              style={
                                                setRpeStyle
                                                  ? {
                                                      backgroundColor: setRpeStyle.badgeBg,
                                                      borderColor: setRpeStyle.badgeBorder,
                                                      color: setRpeStyle.color,
                                                    }
                                                  : undefined
                                              }
                                              className="px-2 py-0.5 rounded-md bg-[#150c0c] border border-[#3b1b18] text-[10px] font-bold text-[#d9ac3c] tabular-nums"
                                            >
                                              RPE {setRpe}
                                            </span>
                                          )}
                                          <span
                                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                                              isFailedSet
                                                ? 'bg-[#c0261c]/20 border-[#c0261c] text-[#ff8a80]'
                                                : isDone
                                                ? 'bg-[#d9ac3c]/20 border-[#d9ac3c]/60 text-[#d9ac3c]'
                                                : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                                            }`}
                                          >
                                            {isFailedSet
                                              ? '✕ Falhou'
                                              : isDone
                                              ? '✔ Feita'
                                              : 'Aguardando'}
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}

                                {/* Pre-Calculated Methodology Sequence (Back-off / Drop Set / Cluster / Rest-Pause / Myo-Reps / Wave) */}
                                {(methodSeqSteps.length > 0 ||
                                  (!readOnly &&
                                    !isCardio &&
                                    !isMobility &&
                                    Boolean(x.method && x.method !== 'Tradicional'))) && (
                                  <div className="mt-2 pt-2 border-t border-[#3b1b18]/80 space-y-1.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[10px] font-bold uppercase tracking-wider text-[#ab9a86]">
                                      <span className="text-[#d9ac3c]">
                                        {boCfg.enabled
                                          ? `Sequência Back-off (${boCfg.sets}×${boCfg.reps} · −${boCfg.dropPct}%)`
                                          : x.method === 'Drop Set'
                                          ? 'Sequência Drop Set (Cargas Calculadas)'
                                          : x.method === 'Cluster Set'
                                          ? 'Blocos Cluster Intra-Série'
                                          : x.method === 'Rest-Pause'
                                          ? 'Mini-Séries Rest-Pause'
                                          : x.method === 'Myo-Reps'
                                          ? 'Mini-Blocos Myo-Reps'
                                          : x.method === 'Wave Loading'
                                          ? 'Ondulação de Cargas Calculada'
                                          : `Sequência · ${x.method}`}
                                      </span>
                                      {methodSeqSteps.length > 0 && (
                                        <span className="tabular-nums text-[#d9ac3c]">
                                          {methodSeqSteps.filter((st) => doneMap[st.key]).length}/
                                          {methodSeqSteps.length} feitos
                                        </span>
                                      )}
                                    </div>

                                    {(() => {
                                      const seqFatigue = analyzeExerciseBlockFatigue(
                                        x,
                                        student,
                                        fatigueOverview.weeksByIndex[activeWeekIndex],
                                        fatigueOverview.blockByWeekIndex[activeWeekIndex]
                                      );
                                      if (!seqFatigue) return null;
                                      return (
                                        <div
                                          role="alert"
                                          className={`px-2.5 py-2 rounded-lg border text-[11px] flex items-start gap-2 ${
                                            seqFatigue.level === 'critico'
                                              ? 'bg-[#2a0b0a] border-[#c0261c]/80 text-red-100'
                                              : 'bg-amber-950/45 border-amber-500/55 text-amber-100'
                                          }`}
                                        >
                                          <AlertTriangle
                                            className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                              seqFatigue.level === 'critico'
                                                ? 'text-red-300'
                                                : 'text-amber-300'
                                            }`}
                                          />
                                          <span className="leading-snug">
                                            <strong className="font-bold">Alerta de Fadiga no Bloco:</strong>{' '}
                                            {seqFatigue.tip}
                                          </span>
                                        </div>
                                      );
                                    })()}

                                    {/* Coach quick-action buttons below working sets to add/configure calculated load sequences */}
                                    {!readOnly && !isCardio && !isMobility && (
                                      <div className="p-2 rounded-xl bg-[#18100d] border border-[#3b1b18] space-y-2 text-[11px]">
                                        {(x.method === 'Top Set + Back-off' || boCfg.enabled) && (
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="text-[10px] font-bold text-[#ab9a86] mr-0.5">
                                              Queda:
                                            </span>
                                            {[10, 12, 15, 20].map((pct) => (
                                              <button
                                                key={pct}
                                                type="button"
                                                onClick={() =>
                                                  updateStudent((st) => {
                                                    const ex = st.weeks[activeWeekIndex].ex[j];
                                                    const nextKg =
                                                      targetLoad > 0
                                                        ? Math.max(
                                                            studentRoundingStep,
                                                            roundToStep(
                                                              targetLoad * (1 - pct / 100),
                                                              studentRoundingStep
                                                            )
                                                          )
                                                        : boCfg.kg;
                                                    ex.bo = {
                                                      k: nextKg,
                                                      n: boCfg.reps,
                                                      sets: boCfg.sets,
                                                      dropPct: pct,
                                                    };
                                                  })
                                                }
                                                className={`px-2 py-1 rounded-md border font-bold text-[10px] cursor-pointer tabular-nums transition-colors ${
                                                  !boCfg.isManualKg && boCfg.dropPct === pct
                                                    ? 'bg-[#c0261c]/25 border-[#c0261c] text-[#ff8a80]'
                                                    : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                                                }`}
                                              >
                                                −{pct}%
                                                {targetLoad > 0
                                                  ? ` (${Math.max(
                                                      studentRoundingStep,
                                                      roundToStep(
                                                        targetLoad * (1 - pct / 100),
                                                        studentRoundingStep
                                                      )
                                                    )}kg)`
                                                  : ''}
                                              </button>
                                            ))}

                                            <div className="flex items-center gap-1 bg-[#150c0c] border border-[#3b1b18] rounded-md px-1.5 py-0.5">
                                              <span className="text-[10px] text-[#ab9a86]">Séries:</span>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  updateStudent((st) => {
                                                    const ex = st.weeks[activeWeekIndex].ex[j];
                                                    ex.bo = {
                                                      k: boCfg.kg,
                                                      n: boCfg.reps,
                                                      sets: Math.max(1, boCfg.sets - 1),
                                                      dropPct: boCfg.dropPct,
                                                      ...(boCfg.isManualKg ? { manualKg: true } : {}),
                                                    };
                                                  })
                                                }
                                                className="w-5 h-5 rounded bg-[#211312] text-[#f2e8d2] font-bold hover:text-[#d9ac3c] cursor-pointer"
                                              >
                                                −
                                              </button>
                                              <span className="px-1 font-bold text-[#f2e8d2] tabular-nums">
                                                {boCfg.sets}
                                              </span>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  updateStudent((st) => {
                                                    const ex = st.weeks[activeWeekIndex].ex[j];
                                                    ex.bo = {
                                                      k: boCfg.kg,
                                                      n: boCfg.reps,
                                                      sets: Math.min(6, boCfg.sets + 1),
                                                      dropPct: boCfg.dropPct,
                                                      ...(boCfg.isManualKg ? { manualKg: true } : {}),
                                                    };
                                                  })
                                                }
                                                className="w-5 h-5 rounded bg-[#211312] text-[#f2e8d2] font-bold hover:text-[#d9ac3c] cursor-pointer"
                                              >
                                                +
                                              </button>
                                            </div>

                                            <div className="flex items-center gap-1 bg-[#150c0c] border border-[#3b1b18] rounded-md px-1.5 py-0.5">
                                              <span className="text-[10px] text-[#ab9a86]">Reps:</span>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  updateStudent((st) => {
                                                    const ex = st.weeks[activeWeekIndex].ex[j];
                                                    ex.bo = {
                                                      k: boCfg.kg,
                                                      n: Math.max(1, boCfg.reps - 1),
                                                      sets: boCfg.sets,
                                                      dropPct: boCfg.dropPct,
                                                      ...(boCfg.isManualKg ? { manualKg: true } : {}),
                                                    };
                                                  })
                                                }
                                                className="w-5 h-5 rounded bg-[#211312] text-[#f2e8d2] font-bold hover:text-[#d9ac3c] cursor-pointer"
                                              >
                                                −
                                              </button>
                                              <span className="px-1 font-bold text-[#f2e8d2] tabular-nums">
                                                {boCfg.reps}
                                              </span>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  updateStudent((st) => {
                                                    const ex = st.weeks[activeWeekIndex].ex[j];
                                                    ex.bo = {
                                                      k: boCfg.kg,
                                                      n: Math.min(30, boCfg.reps + 1),
                                                      sets: boCfg.sets,
                                                      dropPct: boCfg.dropPct,
                                                      ...(boCfg.isManualKg ? { manualKg: true } : {}),
                                                    };
                                                  })
                                                }
                                                className="w-5 h-5 rounded bg-[#211312] text-[#f2e8d2] font-bold hover:text-[#d9ac3c] cursor-pointer"
                                              >
                                                +
                                              </button>
                                            </div>

                                            <div className="flex items-center gap-1 bg-[#150c0c] border border-[#3b1b18] focus-within:border-[#d9ac3c] rounded-md px-1.5 py-0.5">
                                              <input
                                                type="number"
                                                min={0}
                                                step={studentRoundingStep}
                                                aria-label="Carga back-off em kg"
                                                value={boCfg.kg || ''}
                                                onChange={(e) => {
                                                  const nextKg = Math.max(
                                                    0,
                                                    parseFloat(e.target.value) || 0
                                                  );
                                                  updateStudent((st) => {
                                                    const ex = st.weeks[activeWeekIndex].ex[j];
                                                    ex.bo = {
                                                      k: nextKg,
                                                      n: boCfg.reps,
                                                      sets: boCfg.sets,
                                                      dropPct:
                                                        targetLoad > 0 && nextKg > 0
                                                          ? Math.max(
                                                              1,
                                                              Math.round((1 - nextKg / targetLoad) * 100)
                                                            )
                                                          : boCfg.dropPct,
                                                      manualKg: true,
                                                    };
                                                  });
                                                }}
                                                className="w-12 bg-transparent text-center font-bold text-[#d9ac3c] tabular-nums focus:outline-none"
                                              />
                                              <span className="text-[10px] text-[#ab9a86]">kg</span>
                                            </div>

                                            {x.method !== 'Top Set + Back-off' && x.bo && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  updateStudent((st) => {
                                                    delete st.weeks[activeWeekIndex].ex[j].bo;
                                                  })
                                                }
                                                className="ml-auto px-2 py-1 rounded-md bg-[#210b0a] border border-[#c0261c]/40 text-[#f87171] text-[10px] font-semibold cursor-pointer"
                                              >
                                                Remover
                                              </button>
                                            )}
                                          </div>
                                        )}

                                        {x.method === 'Drop Set' && (
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="text-[10px] font-bold text-[#ab9a86]">
                                              Drops:
                                            </span>
                                            {[
                                              {
                                                label: '1 Drop (−25%)',
                                                detail: '1 drop na última série reduzindo -25% da carga sem descanso.',
                                              },
                                              {
                                                label: '2 Drops (−20%)',
                                                detail:
                                                  'Na última série, reduzir -20% da carga 2x seguidas sem descanso até a falha.',
                                              },
                                              {
                                                label: '3 Drops (−20%)',
                                                detail:
                                                  'Drop Set triplo: 3 reduções de -20% da carga na série final.',
                                              },
                                            ].map((opt) => (
                                              <button
                                                key={opt.label}
                                                type="button"
                                                onClick={() =>
                                                  updateStudent((st) => {
                                                    st.weeks[activeWeekIndex].ex[j].methodDetail =
                                                      opt.detail;
                                                  })
                                                }
                                                className={`px-2 py-1 rounded-md border text-[10px] font-bold cursor-pointer transition-colors ${
                                                  x.methodDetail === opt.detail
                                                    ? 'bg-[#c0261c]/25 border-[#c0261c] text-[#ff8a80]'
                                                    : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                                                }`}
                                              >
                                                {opt.label}
                                              </button>
                                            ))}
                                          </div>
                                        )}

                                        {x.method === 'Cluster Set' && (
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="text-[10px] font-bold text-[#ab9a86]">
                                              Blocos:
                                            </span>
                                            {[
                                              {
                                                label: '2+2+2 (15s)',
                                                detail:
                                                  'Blocos de 2+2+2 reps com 15s de pausa intra-série',
                                              },
                                              {
                                                label: '4+4+4 (15s)',
                                                detail:
                                                  'Blocos de 4+4+4 reps com 15s de pausa intra-série',
                                              },
                                              {
                                                label: '5×3 (20s)',
                                                detail:
                                                  '5 blocos de 3 reps com 20s de descanso entre blocos',
                                              },
                                            ].map((opt) => (
                                              <button
                                                key={opt.label}
                                                type="button"
                                                onClick={() =>
                                                  updateStudent((st) => {
                                                    st.weeks[activeWeekIndex].ex[j].methodDetail =
                                                      opt.detail;
                                                  })
                                                }
                                                className={`px-2 py-1 rounded-md border text-[10px] font-bold cursor-pointer transition-colors ${
                                                  x.methodDetail === opt.detail
                                                    ? 'bg-[#d9ac3c]/20 border-[#d9ac3c] text-[#d9ac3c]'
                                                    : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                                                }`}
                                              >
                                                {opt.label}
                                              </button>
                                            ))}
                                          </div>
                                        )}

                                        {x.method === 'Rest-Pause' && (
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="text-[10px] font-bold text-[#ab9a86]">
                                              Mini-séries:
                                            </span>
                                            {[
                                              {
                                                label: '+2 Mini (15s)',
                                                detail:
                                                  'Executar até RPE 9, descansar 15s e completar +2 mini-séries até a falha',
                                              },
                                              {
                                                label: '+3 Mini (15s)',
                                                detail:
                                                  'Executar até RPE 9, descansar 15s e completar +3 mini-séries até a falha',
                                              },
                                            ].map((opt) => (
                                              <button
                                                key={opt.label}
                                                type="button"
                                                onClick={() =>
                                                  updateStudent((st) => {
                                                    st.weeks[activeWeekIndex].ex[j].methodDetail =
                                                      opt.detail;
                                                  })
                                                }
                                                className={`px-2 py-1 rounded-md border text-[10px] font-bold cursor-pointer transition-colors ${
                                                  x.methodDetail === opt.detail
                                                    ? 'bg-[#e67e22]/20 border-[#e67e22] text-[#f39c12]'
                                                    : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                                                }`}
                                              >
                                                {opt.label}
                                              </button>
                                            ))}
                                          </div>
                                        )}

                                        {x.method === 'Myo-Reps' && (
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="text-[10px] font-bold text-[#ab9a86]">
                                              Myo-Reps:
                                            </span>
                                            {[
                                              {
                                                label: '3 Blocos (4 reps)',
                                                detail:
                                                  'Ativação 12-15 reps (RPE 9) + 3 mini-blocos de 4 reps (15s pausa)',
                                              },
                                              {
                                                label: '4 Blocos (4 reps)',
                                                detail:
                                                  'Ativação 12-15 reps (RPE 9) + 4 mini-blocos de 4 reps (15s pausa)',
                                              },
                                            ].map((opt) => (
                                              <button
                                                key={opt.label}
                                                type="button"
                                                onClick={() =>
                                                  updateStudent((st) => {
                                                    st.weeks[activeWeekIndex].ex[j].methodDetail =
                                                      opt.detail;
                                                  })
                                                }
                                                className={`px-2 py-1 rounded-md border text-[10px] font-bold cursor-pointer transition-colors ${
                                                  x.methodDetail === opt.detail
                                                    ? 'bg-[#9b59b6]/25 border-[#9b59b6] text-[#d29be8]'
                                                    : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                                                }`}
                                              >
                                                {opt.label}
                                              </button>
                                            ))}
                                          </div>
                                        )}

                                        {x.method === 'Wave Loading' && (
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="text-[10px] font-bold text-[#ab9a86]">
                                              Padrão de Onda:
                                            </span>
                                            {[
                                              {
                                                label: '3-2-1 (−10%/−5%/0%)',
                                                detail:
                                                  'Ondular cargas entre séries (3-2-1 reps subindo carga, repetir onda)',
                                              },
                                              {
                                                label: '6-4-2 (−6%/−3%/0%)',
                                                detail:
                                                  'Onda 6-4-2 reps aumentando carga a cada degrau',
                                              },
                                            ].map((opt) => (
                                              <button
                                                key={opt.label}
                                                type="button"
                                                onClick={() =>
                                                  updateStudent((st) => {
                                                    st.weeks[activeWeekIndex].ex[j].methodDetail =
                                                      opt.detail;
                                                  })
                                                }
                                                className={`px-2 py-1 rounded-md border text-[10px] font-bold cursor-pointer transition-colors ${
                                                  x.methodDetail === opt.detail
                                                    ? 'bg-[#e67e22]/20 border-[#e67e22] text-[#f39c12]'
                                                    : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                                                }`}
                                              >
                                                {opt.label}
                                              </button>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    )}

                                    {/* Pre-calculated sequence rows with interactive check buttons for the student */}
                                    {methodSeqSteps.map((step) => {
                                      const isDone = doneMap[step.key];
                                      const setRpe = x.rpe?.[step.key];
                                      const accentBorder =
                                        step.accent === 'gold'
                                          ? 'border-[#d9ac3c]/75'
                                          : step.accent === 'orange'
                                          ? 'border-[#e67e22]/75'
                                          : step.accent === 'purple'
                                          ? 'border-[#9b59b6]/75'
                                          : 'border-[#c0261c]/80';
                                      const accentBadgeClass =
                                        step.accent === 'gold'
                                          ? 'bg-[#d9ac3c]/15 border-[#d9ac3c]/50 text-[#d9ac3c]'
                                          : step.accent === 'orange'
                                          ? 'bg-[#e67e22]/15 border-[#e67e22]/50 text-[#f39c12]'
                                          : step.accent === 'purple'
                                          ? 'bg-[#9b59b6]/20 border-[#9b59b6]/55 text-[#d29be8]'
                                          : 'bg-[#c0261c]/15 border-[#c0261c]/55 text-[#ff8a80]';
                                      return (
                                        <div
                                          key={step.key}
                                          className={`flex items-center justify-between gap-2 px-2.5 py-2 sm:px-3 sm:py-2.5 rounded-xl text-xs border border-dashed ${accentBorder} transition-all duration-300 ${
                                            workoutFontScale === 'extra' ? 'py-3.5 sm:py-4' : ''
                                          } ${
                                            isDone
                                              ? 'bg-[#2a2008] text-[#f2e8d2]/80 shadow-[0_0_12px_rgba(217,172,60,0.12)]'
                                              : 'bg-[#1b100f] text-[#f2e8d2]'
                                          }`}
                                        >
                                          <div className="min-w-0 flex-1 space-y-0.5">
                                            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5">
                                              <span
                                                className={`px-1.5 py-0.5 rounded border font-extrabold uppercase tracking-wide whitespace-nowrap ${
                                                  workoutFontScale === 'extra' ? 'text-xs px-2 py-0.5' : 'text-[10px]'
                                                } ${accentBadgeClass}`}
                                              >
                                                {step.badge}
                                              </span>
                                              <b className={`tabular-nums truncate ${
                                                workoutFontScale === 'extra'
                                                  ? 'text-xl sm:text-2xl text-[#f6d77c] font-black'
                                                  : workoutFontScale === 'large'
                                                  ? 'text-lg sm:text-xl text-[#f2e8d2] font-black'
                                                  : 'text-sm sm:text-base text-[#f2e8d2] font-bold'
                                              }`}>
                                                <span className="text-[#d9ac3c]">{step.kg > 0 ? `${step.kg} kg` : 'Mesma carga'}</span>
                                                <span className="text-[#ab9a86] mx-1">×</span>
                                                <span>{step.repsLabel}</span>
                                              </b>
                                            </div>
                                            {step.hint && (
                                              <span className={`block text-[#ab9a86] truncate ${
                                                workoutFontScale === 'extra' ? 'text-xs' : 'text-[10px]'
                                              }`}>
                                                {step.hint}
                                              </span>
                                            )}
                                          </div>
                                          {readOnly ? (
                                            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                                              {(!isCardSetsOnly || setsOnlyShowRpeFailure) && (
                                                <div
                                                  className={`flex items-center gap-1 bg-[#150c0c] border border-[#3b1b18] rounded-xl focus-within:border-[#d9ac3c] ${
                                                    workoutFontScale === 'extra'
                                                      ? 'h-12 px-2.5'
                                                      : workoutFontScale === 'large'
                                                      ? 'h-11 px-2'
                                                      : 'h-10 px-2'
                                                  }`}
                                                  title="RPE Percebido nesta série"
                                                >
                                                  <span className={`text-[#ab9a86] font-bold uppercase ${
                                                    workoutFontScale === 'extra' ? 'text-xs' : 'text-[10px]'
                                                  }`}>
                                                    RPE
                                                  </span>
                                                  <input
                                                    type="number"
                                                    step="0.5"
                                                    min="1"
                                                    max="10"
                                                    value={setRpe !== undefined ? setRpe : ''}
                                                    placeholder="—"
                                                    onChange={(e) =>
                                                      handleSetRPE(
                                                        activeWeekIndex,
                                                        j,
                                                        step.key,
                                                        parseFloat(e.target.value)
                                                      )
                                                    }
                                                    className={`bg-transparent text-center font-black text-[#d9ac3c] focus:outline-none tabular-nums ${
                                                      workoutFontScale === 'extra'
                                                        ? 'w-9 text-base'
                                                        : workoutFontScale === 'large'
                                                        ? 'w-8 text-sm'
                                                        : 'w-8 text-xs'
                                                    }`}
                                                  />
                                                </div>
                                              )}
                                              <SetCheckButton
                                                isDone={Boolean(isDone)}
                                                size={
                                                  workoutFontScale === 'extra'
                                                    ? 'xl'
                                                    : workoutFontScale === 'large'
                                                    ? 'lg'
                                                    : 'md'
                                                }
                                                ariaLabel={`Marcar ${step.badge} como concluído`}
                                                onToggle={() =>
                                                  handleToggleSet(
                                                    activeWeekIndex,
                                                    j,
                                                    step.key,
                                                    step.restSec
                                                  )
                                                }
                                              />
                                            </div>
                                          ) : (
                                            <div className="flex items-center gap-1.5 shrink-0">
                                              {setRpe !== undefined && (
                                                <span className="px-2 py-0.5 rounded-md bg-[#150c0c] border border-[#3b1b18] text-[10px] font-bold text-[#d9ac3c] tabular-nums">
                                                  RPE {setRpe}
                                                </span>
                                              )}
                                              <span
                                                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                                                  isDone
                                                    ? 'bg-[#d9ac3c]/20 border-[#d9ac3c]/60 text-[#d9ac3c]'
                                                    : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                                                }`}
                                              >
                                                {isDone ? '✔ Feito' : 'Aguardando'}
                                              </span>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>

                              {/* Failure Selector prompt (Student only) */}
                              {readOnly && x.fp !== undefined && x.fp !== null && (
                                <div className="p-3.5 rounded-xl bg-[#2a0b09] border border-[#c0261c] text-xs text-[#f2e8d2] space-y-2.5 animate-fade-in">
                                  <div className="flex items-center justify-between gap-2">
                                    <p className="font-bold text-[#c0261c] flex items-center gap-1.5">
                                      <AlertTriangle className="w-4 h-4 flex-none" />
                                      <span>
                                        Falhou na Série {x.fp + 1}. Quantas repetições completas realizou?
                                      </span>
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateStudent((st) => {
                                          st.weeks[activeWeekIndex].ex[j].fp = null;
                                        })
                                      }
                                      className="px-2 py-1 rounded border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] text-[11px] cursor-pointer"
                                    >
                                      Cancelar
                                    </button>
                                  </div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {Array.from({ length: Math.max(1, repsCount) }).map((_, n) => (
                                      <button
                                        key={n}
                                        type="button"
                                        onClick={() =>
                                          handleSetFailureReps(activeWeekIndex, j, x.fp!, n)
                                        }
                                        className="px-3 py-1.5 rounded-lg border border-[#3b1b18] bg-[#211312] hover:border-[#d9ac3c] text-[#f2e8d2] font-semibold cursor-pointer tabular-nums"
                                      >
                                        {n} {n === 1 ? 'rep' : 'reps'}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* Failure Analysis, Progression Instructions & Auto Adjustment */}
                              {failure && failurePlan && (
                                <div className="p-4 rounded-xl bg-[#230a08] border border-[#c0261c] text-xs text-[#f2e8d2] space-y-3 animate-fade-in">
                                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#c0261c]/30">
                                    <div className="flex items-center gap-2">
                                      <AlertTriangle className="w-4 h-4 text-[#c0261c] flex-none" />
                                      <b className="text-sm font-bold text-[#f2e8d2]">
                                        Falha na{' '}
                                        {failure.setIndex !== undefined
                                          ? `Série ${failure.setIndex + 1}`
                                          : 'Série'}
                                        : {failure.n}/{failure.t} reps{' '}
                                        {failure.k > 0 ? `com ${failure.k} kg` : ''}
                                      </b>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <span
                                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                          failurePlan.severity === 'leve'
                                            ? 'bg-[#d9ac3c]/15 text-[#d9ac3c] border-[#d9ac3c]/50'
                                            : failurePlan.severity === 'moderada'
                                            ? 'bg-[#e67e22]/15 text-[#e67e22] border-[#e67e22]/50'
                                            : 'bg-[#c0261c]/20 text-[#ff6b6b] border-[#c0261c]'
                                        }`}
                                      >
                                        {failurePlan.severityLabel}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleClearFailure(activeWeekIndex, j)}
                                        className="text-[11px] text-[#ab9a86] hover:text-[#f2e8d2] underline cursor-pointer"
                                      >
                                        Limpar
                                      </button>
                                    </div>
                                  </div>

                                  {/* Quick Telemetry Summary */}
                                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#ab9a86] tabular-nums">
                                    <span>
                                      Execução:{' '}
                                      <strong className="text-[#f2e8d2]">
                                        {failurePlan.completionPct}%
                                      </strong>{' '}
                                      (faltaram {failurePlan.repsMissed})
                                    </span>
                                    {failure.e > 0 && (
                                      <span>
                                        1RM Estimado:{' '}
                                        <strong className="text-[#d9ac3c]">{failure.e} kg</strong>
                                      </span>
                                    )}
                                    {failurePlan.suggestedBackoffKg > 0 && (
                                      <span>
                                        Ajuste sugerido (−{failurePlan.suggestedDropPct}%):{' '}
                                        <strong className="text-[#f2e8d2]">
                                          {failurePlan.suggestedBackoffKg} kg
                                        </strong>
                                      </span>
                                    )}
                                  </div>

                                  {/* Actionable Progression Plan Steps */}
                                  <div className="p-3 rounded-lg bg-[#150c0c]/80 border border-[#3b1b18] space-y-1.5">
                                    <strong className="text-[#d9ac3c] font-bold flex items-center gap-1.5">
                                      <TrendingUp className="w-3.5 h-3.5" />
                                      <span>Instruções de Progressão Pós-Falha</span>
                                    </strong>
                                    <ul className="space-y-1 text-[#efe6d2]/90 leading-relaxed">
                                      {failurePlan.steps.map((step, sIdx) => (
                                        <li key={sIdx} className="flex items-start gap-1.5">
                                          <span className="text-[#d9ac3c] font-bold">
                                            {sIdx + 1}.
                                          </span>
                                          <span>{step}</span>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>

                                  {/* Immediate Action Buttons */}
                                  <div className="flex flex-wrap gap-2 pt-1">
                                    {isAccessory &&
                                      failurePlan.suggestedBackoffKg > 0 &&
                                      x.k !== failurePlan.suggestedBackoffKg && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleAdjustAccessoryLoad(
                                              activeWeekIndex,
                                              j,
                                              failurePlan.suggestedBackoffKg
                                            )
                                          }
                                          className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold hover:brightness-110 cursor-pointer"
                                        >
                                          Ajustar Acessório → {failurePlan.suggestedBackoffKg} kg (−
                                          {failurePlan.suggestedDropPct}%)
                                        </button>
                                      )}

                                    {!x.bo && failurePlan.suggestedBackoffKg > 0 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleAddBackOff(
                                            activeWeekIndex,
                                            j,
                                            failurePlan.suggestedBackoffKg
                                          )
                                        }
                                        className="px-3 py-1.5 rounded-lg bg-[#d9ac3c] text-black font-bold hover:brightness-110 cursor-pointer"
                                      >
                                        + Adicionar Back-off ({failurePlan.suggestedBackoffKg} kg)
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() =>
                                        onTriggerRestTimer(failurePlan.recommendedRestSeconds)
                                      }
                                      className="px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] font-semibold flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <Clock className="w-3.5 h-3.5 text-[#d9ac3c]" />
                                      <span>
                                        Descansar{' '}
                                        {Math.round(failurePlan.recommendedRestSeconds / 60)} min
                                      </span>
                                    </button>

                                    {!readOnly &&
                                      resolvedRm.rm > 0 &&
                                      failure.e > 0 &&
                                      failure.e < resolvedRm.rm &&
                                      !failure.ap && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleApplyRecalculated1RM(
                                              activeWeekIndex,
                                              j,
                                              resolvedRm.sourceLift || x.n
                                            )
                                          }
                                          className="px-3 py-1.5 rounded-lg border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] cursor-pointer"
                                        >
                                          Recalcular 1RM ({resolvedRm.sourceLift || x.n}) →{' '}
                                          {failure.e} kg
                                        </button>
                                      )}

                                    {failure.ap && (
                                      <span className="text-[#d9ac3c] font-semibold flex items-center gap-1">
                                        ✓ 1RM atualizado com sucesso!
                                      </span>
                                    )}
                                  </div>
                                </div>
                              )}

                              {/* Notas / Comentários de Treino (Student only opens on demand) */}
                              {readOnly ? (
                                isCardObsVisible ? (
                                <div className="p-3 rounded-xl bg-[#160e0d] border border-[#3b1b18] focus-within:border-[#d9ac3c]/60 space-y-2 text-xs transition-colors">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <label
                                      htmlFor={`training-notes-${activeWeekIndex}-${j}`}
                                      className="font-bold text-[#d9ac3c] flex items-center gap-1.5"
                                    >
                                      <PenLine className="w-3.5 h-3.5 flex-none" />
                                      <span>Notas de Treino</span>
                                    </label>
                                    <span className="text-[11px] text-[#ab9a86]">
                                      {x.studentNotes?.trim() ? 'Salvo automaticamente' : 'Execução, fadiga ou ajustes'}
                                    </span>
                                  </div>

                                  <div className="flex flex-wrap gap-1.5">
                                    {[
                                      'Execução sólida',
                                      'Fadiga alta',
                                      'Carga pesada',
                                      'Subir carga próxima',
                                      'Ajuste técnico',
                                    ].map((tag) => {
                                      const cur = x.studentNotes || '';
                                      const isAdded = cur.toLowerCase().includes(tag.toLowerCase());
                                      return (
                                        <button
                                          key={tag}
                                          type="button"
                                          onClick={() => {
                                            if (isAdded) return;
                                            const nextText = cur.trim() ? `${cur.trim()} · ${tag}` : tag;
                                            handleUpdateExerciseTrainingNotes(activeWeekIndex, j, nextText);
                                          }}
                                          className={`px-2 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                                            isAdded
                                              ? 'bg-[#d9ac3c]/20 border-[#d9ac3c]/60 text-[#d9ac3c]'
                                              : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#d9ac3c]/50'
                                          }`}
                                        >
                                          + {tag}
                                        </button>
                                      );
                                    })}
                                  </div>

                                  <textarea
                                    id={`training-notes-${activeWeekIndex}-${j}`}
                                    rows={2}
                                    value={x.studentNotes || ''}
                                    placeholder="Registre percepções sobre execução, fadiga, pegada, amplitude ou ajustes necessários..."
                                    onChange={(e) =>
                                      handleUpdateExerciseTrainingNotes(activeWeekIndex, j, e.target.value)
                                    }
                                    className="w-full min-h-[68px] bg-[#100908] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-base sm:text-xs text-[#f2e8d2] placeholder:text-[#ab9a86]/60 focus:outline-none resize-y leading-relaxed"
                                  />
                                </div>
                                ) : null
                              ) : x.studentNotes?.trim() ? (
                                <div className="p-3 rounded-xl bg-[#18100d] border border-[#d9ac3c]/35 space-y-1 text-xs">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-bold text-[#d9ac3c] flex items-center gap-1.5">
                                      <PenLine className="w-3.5 h-3.5 flex-none" />
                                      <span>Notas de Treino do Aluno</span>
                                    </span>
                                    {x.ku && (
                                      <span className="text-[10px] text-[#ab9a86] tabular-nums">
                                        Atualizado em {formatDateBR(x.ku.slice(0, 10))}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[#f2e8d2] leading-relaxed whitespace-pre-line">
                                    {x.studentNotes}
                                  </p>
                                </div>
                              ) : null}
                            </>
                          )}
                        </div>
                      );
                    };

                    const nextPendingIndex = workoutExercises.findIndex(({ x }) => {
                      const total = getExerciseSetsCount(x, store.lib);
                      const dnMap = x.dn || {};
                      const done = Object.keys(dnMap).filter((k) => k.startsWith('s') && dnMap[k]).length;
                      return total === 0 || done < total;
                    });

                    return (
                      <div className="space-y-3.5">
                        {/* Unified Collapsible Box: Options, Trainer Note, Mode, Counter, RPE Scale & Coach Tools */}
                        <div
                          ref={viewOptionsMenuRef}
                          className={`rounded-xl border transition-all shadow-sm ${
                            isViewOptionsOpen
                              ? 'w-full bg-[#1a0f0e] border-[#d9ac3c]/55 p-2.5 sm:p-3 space-y-2.5'
                              : 'w-full sm:w-fit max-w-full bg-[#211312] border-[#3b1b18] p-1'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setIsViewOptionsOpen((prev) => !prev)}
                            aria-expanded={isViewOptionsOpen}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex flex-wrap items-center gap-1.5 transition-all cursor-pointer ${
                              isViewOptionsOpen
                                ? 'w-full justify-between bg-[#211312] border border-[#d9ac3c]/40 text-[#f2e8d2]'
                                : 'w-full sm:w-auto justify-between bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c]/60 text-[#f2e8d2]'
                            }`}
                            title="Abrir caixinha com opções, comentário do treinador e ferramentas do treino"
                          >
                            <span className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <SlidersHorizontal className="w-3.5 h-3.5 text-[#d9ac3c] flex-none" />
                              <span>Opções</span>
                              <span className="text-[10px] font-semibold text-[#d9ac3c] bg-[#211312] border border-[#3b1b18] px-1.5 py-0.5 rounded whitespace-nowrap tabular-nums">
                                {workoutViewMode === 'focus' ? 'Foco' : 'Sanfona'}
                                {readOnly
                                  ? ` · ${effectiveStudentExecutionView === 'sets_only' ? 'Só Séries' : 'Com Info'}`
                                  : ''}
                                {workoutViewMode === 'focus' && workoutExercises.length > 0
                                  ? ` · Ex. ${safeExIndex + 1}/${workoutExercises.length}`
                                  : ''}
                              </span>
                              {activeWeek.notes?.[activeTab] && (
                                <span className="text-[10px] font-bold text-[#d9ac3c] bg-[#d9ac3c]/15 border border-[#d9ac3c]/40 px-1.5 py-0.5 rounded whitespace-nowrap">
                                  📝 Nota
                                </span>
                              )}
                            </span>
                            <ChevronDown
                              className={`w-3.5 h-3.5 text-[#ab9a86] transition-transform flex-none ${
                                isViewOptionsOpen ? 'rotate-180 text-[#d9ac3c]' : ''
                              }`}
                            />
                          </button>

                          {isViewOptionsOpen && (
                            <div className="space-y-2.5 pt-1 animate-fade-in">
                              {/* Trainer Comment / Session Note inside the box */}
                              {(activeWeek.notes?.[activeTab] || !readOnly) && (
                                <div className="p-2.5 rounded-lg bg-[#150c0c] border border-[#d9ac3c]/40 text-xs space-y-1.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-bold text-[#d9ac3c] flex items-center gap-1.5 text-[11px]">
                                      <MessageSquare className="w-3.5 h-3.5 flex-none" />
                                      <span>Comentário do Treinador · Treino {activeTab}</span>
                                    </span>
                                    {!readOnly && activeWeek.notes?.[activeTab] && (
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setNoteInput(activeWeek.notes?.[activeTab] || '');
                                            setShowNoteModal(true);
                                          }}
                                          className="text-[11px] text-[#d9ac3c] hover:underline font-semibold cursor-pointer"
                                        >
                                          Editar
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            updateStudent((st) => {
                                              if (st.weeks[activeWeekIndex]?.notes) {
                                                delete st.weeks[activeWeekIndex].notes[activeTab];
                                              }
                                            });
                                          }}
                                          className="text-[11px] text-[#c0261c] hover:underline cursor-pointer"
                                        >
                                          Excluir
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                  {activeWeek.notes?.[activeTab] ? (
                                    <p className="text-[#efe6d2] italic text-xs leading-relaxed">
                                      "{activeWeek.notes[activeTab]}"
                                    </p>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setNoteInput('');
                                        setShowNoteModal(true);
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#d9ac3c] text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <span>📝 + Adicionar Nota do Treino {activeTab}</span>
                                    </button>
                                  )}
                                </div>
                              )}

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between gap-2 px-0.5">
                                    <span className="text-[10px] uppercase tracking-wider font-bold text-[#ab9a86]">
                                      Formato do Treino
                                    </span>
                                    {workoutViewMode === 'focus' && workoutExercises.length > 0 && (
                                      <span className="text-[10px] text-[#d9ac3c] font-bold tabular-nums">
                                        Ex. {safeExIndex + 1}/{workoutExercises.length}
                                      </span>
                                    )}
                                  </div>
                                  <div className="grid grid-cols-2 gap-1 bg-[#120909] p-1 rounded-lg border border-[#3b1b18]">
                                    <button
                                      type="button"
                                      onClick={() => changeWorkoutViewMode('focus', workoutExercises)}
                                      className={`px-2 py-1.5 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                                        workoutViewMode === 'focus'
                                          ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] shadow-sm'
                                          : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                                      }`}
                                    >
                                      <Smartphone className="w-3 h-3 flex-none" />
                                      <span>Foco</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => changeWorkoutViewMode('accordion', workoutExercises)}
                                      className={`px-2 py-1.5 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                                        workoutViewMode === 'accordion'
                                          ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] shadow-sm'
                                          : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                                      }`}
                                    >
                                      <Layers className="w-3 h-3 flex-none" />
                                      <span>Sanfona</span>
                                    </button>
                                  </div>
                                </div>

                                {readOnly && (
                                  <div className="space-y-1">
                                    <span className="text-[10px] uppercase tracking-wider font-bold text-[#ab9a86] px-0.5 block">
                                      Visualização
                                    </span>
                                    <div className="grid grid-cols-2 gap-1 bg-[#120909] p-1 rounded-lg border border-[#3b1b18]">
                                      <button
                                        type="button"
                                        onClick={() => setStudentExecutionViewMode('full')}
                                        className={`px-2 py-1.5 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                                          effectiveStudentExecutionView === 'full'
                                            ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] shadow-sm'
                                            : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                                        }`}
                                      >
                                        <Eye className="w-3 h-3 flex-none" />
                                        <span>Com Info</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setStudentExecutionViewMode('sets_only')}
                                        className={`px-2 py-1.5 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                                          effectiveStudentExecutionView === 'sets_only'
                                            ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] shadow-sm'
                                            : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                                        }`}
                                      >
                                        <Check className="w-3 h-3 flex-none" />
                                        <span>Só Séries</span>
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>

                              <div className="space-y-1">
                                <div className="flex items-center justify-between gap-2 px-0.5">
                                  <span className="text-[10px] uppercase tracking-wider font-bold text-[#ab9a86] flex items-center gap-1">
                                    <Type className="w-3 h-3 text-[#d9ac3c]" />
                                    <span>Tamanho das Letras & Números (Toda Idade)</span>
                                  </span>
                                  <span className="text-[10px] text-[#d9ac3c] font-bold">
                                    {workoutFontScale === 'normal'
                                      ? 'Padrão'
                                      : workoutFontScale === 'large'
                                      ? 'Grande (A+)'
                                      : 'Extra (A++ / Toda Idade)'}
                                  </span>
                                </div>
                                <div className="grid grid-cols-3 gap-1 bg-[#120909] p-1 rounded-lg border border-[#3b1b18]">
                                  <button
                                    type="button"
                                    onClick={() => handleSetWorkoutFontScale('normal')}
                                    className={`px-2 py-1.5 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                                      workoutFontScale === 'normal'
                                        ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] shadow-sm'
                                        : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                                    }`}
                                    title="Tamanho padrão de fonte e botões"
                                  >
                                    <span>A</span>
                                    <span className="text-[10px] opacity-80">Padrão</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSetWorkoutFontScale('large')}
                                    className={`px-2 py-1.5 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                                      workoutFontScale === 'large'
                                        ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] shadow-sm'
                                        : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                                    }`}
                                    title="Tamanho grande para visualização facilitada"
                                  >
                                    <span className="text-xs font-black">A+</span>
                                    <span className="text-[10px] opacity-80">Grande</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSetWorkoutFontScale('extra')}
                                    className={`px-2 py-1.5 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                                      workoutFontScale === 'extra'
                                        ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] shadow-sm'
                                        : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                                    }`}
                                    title="Tamanho extra grande para idosos ou pessoas com dificuldade de leitura"
                                  >
                                    <span className="text-sm font-black text-amber-200">A++</span>
                                    <span className="text-[10px] font-bold">Toda Idade</span>
                                  </button>
                                </div>
                              </div>

                              <div className="space-y-1.5 pt-1.5 border-t border-[#3b1b18]/80">
                                {workoutViewMode === 'focus' &&
                                  nextPendingIndex !== -1 &&
                                  nextPendingIndex !== safeExIndex && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        goToExercise(nextPendingIndex);
                                        setIsViewOptionsOpen(false);
                                      }}
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#d9ac3c]/15 border border-[#d9ac3c]/50 text-[#d9ac3c] text-xs font-bold hover:bg-[#d9ac3c] hover:text-black transition-colors cursor-pointer text-center"
                                    >
                                      Ir para Ex. {nextPendingIndex + 1} pendente →
                                    </button>
                                  )}

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                  <button
                                    type="button"
                                    onClick={toggleGlobalObsDetails}
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c]/50 text-xs text-[#f2e8d2] flex items-center justify-between gap-2 cursor-pointer transition-colors"
                                  >
                                    <span className="flex items-center gap-1.5">
                                      {showObsDetails ? (
                                        <Eye className="w-3.5 h-3.5 text-[#d9ac3c]" />
                                      ) : (
                                        <EyeOff className="w-3.5 h-3.5 text-[#ab9a86]" />
                                      )}
                                      <span>{readOnly ? 'Comentários e Sugestões' : 'Obs. e Detalhes'}</span>
                                    </span>
                                    <span
                                      className={`w-4 h-4 rounded flex items-center justify-center border ${
                                        showObsDetails
                                          ? 'bg-[#d9ac3c] border-[#d9ac3c] text-[#17130a]'
                                          : 'bg-[#120909] border-[#3b1b18] text-transparent'
                                      }`}
                                    >
                                      <Check className="w-3 h-3" />
                                    </span>
                                  </button>

                                  {readOnly && effectiveStudentExecutionView === 'sets_only' && (
                                    <button
                                      type="button"
                                      onClick={toggleSetsOnlyRpeFailure}
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c]/50 text-xs text-[#f2e8d2] flex items-center justify-between gap-2 cursor-pointer transition-colors"
                                    >
                                      <span className="flex items-center gap-1.5">
                                        <Target className="w-3.5 h-3.5 text-[#d9ac3c]" />
                                        <span>Mostrar RPE e Falha</span>
                                      </span>
                                      <span
                                        className={`w-4 h-4 rounded flex items-center justify-center border ${
                                          setsOnlyShowRpeFailure
                                            ? 'bg-[#d9ac3c] border-[#d9ac3c] text-[#17130a]'
                                            : 'bg-[#120909] border-[#3b1b18] text-transparent'
                                        }`}
                                      >
                                        <Check className="w-3 h-3" />
                                      </span>
                                    </button>
                                  )}
                                </div>

                                {workoutViewMode === 'accordion' && workoutExercises.length > 1 && (
                                  <div className="grid grid-cols-2 gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCollapsedExercises({});
                                        setIsViewOptionsOpen(false);
                                      }}
                                      className="px-2 py-1.5 rounded-lg bg-[#120909] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
                                    >
                                      Expandir tudo
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const allCollapsed: Record<number, boolean> = {};
                                        workoutExercises.forEach((we) => {
                                          allCollapsed[we.j] = true;
                                        });
                                        setCollapsedExercises(allCollapsed);
                                        setIsViewOptionsOpen(false);
                                      }}
                                      className="px-2 py-1.5 rounded-lg bg-[#120909] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
                                    >
                                      Recolher tudo
                                    </button>
                                  </div>
                                )}

                                {workoutExercises.length > 0 && (
                                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#150c0c] border border-[#3b1b18]/80 text-[10px] sm:text-[11px] text-[#ab9a86]">
                                    <span className="font-medium text-[#f2e8d2]/80 truncate">
                                      Escala RPE:
                                    </span>
                                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                                      <span className="text-[hsl(132,82%,62%)] font-semibold">
                                        6 Leve
                                      </span>
                                      <span
                                        className="w-16 sm:w-28 h-1.5 rounded-full border border-[#3b1b18]"
                                        style={{
                                          background:
                                            'linear-gradient(90deg, hsla(138,76%,45%,0.75) 0%, hsla(90,76%,45%,0.75) 35%, hsla(44,78%,48%,0.8) 65%, hsla(2,78%,48%,0.85) 100%)',
                                        }}
                                      />
                                      <span className="text-[hsl(2,82%,62%)] font-semibold">
                                        10 Máx
                                      </span>
                                    </div>
                                  </div>
                                )}
                              </div>

                              {!readOnly && (
                                <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-[#3b1b18]/80">
                                  <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-[11px]">
                                    <Clock className="w-3.5 h-3.5 text-[#d9ac3c] flex-none" />
                                    <span className="text-[#ab9a86] whitespace-nowrap">Descanso Aluno:</span>
                                    <select
                                      value={student.defaultRestSec || 0}
                                      onChange={(e) => {
                                        const val = Number(e.target.value) || 0;
                                        updateStudent((st) => {
                                          if (val > 0) st.defaultRestSec = val;
                                          else delete st.defaultRestSec;
                                        });
                                      }}
                                      className="bg-transparent text-[#d9ac3c] font-bold focus:outline-none cursor-pointer tabular-nums"
                                    >
                                      <option value={0} className="bg-[#150c0c] text-[#f2e8d2]">
                                        Auto
                                      </option>
                                      {REST_TIME_PRESETS.map((sec) => (
                                        <option
                                          key={sec}
                                          value={sec}
                                          className="bg-[#150c0c] text-[#f2e8d2]"
                                        >
                                          {formatRestDuration(sec)}
                                        </option>
                                      ))}
                                    </select>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setIsViewOptionsOpen(false);
                                      openExercisePicker();
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] hover:brightness-110 text-xs font-bold flex items-center gap-1 cursor-pointer shadow-sm whitespace-nowrap"
                                    title={`Adicionar exercício ao Treino ${activeTab}`}
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>+ Ex. ({activeTab})</span>
                                  </button>

                                  {workoutExercises.length > 0 && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          handleGenerateDayWarmups(activeWeekIndex, activeTab);
                                          setIsViewOptionsOpen(false);
                                        }}
                                        className="px-2.5 py-1.5 rounded-lg bg-[#150c0c] border border-[#d9ac3c]/50 hover:border-[#d9ac3c] text-[#d9ac3c] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                                        title="Calcular e sugerir rotina de aquecimento automática para todos os exercícios deste treino com base nas cargas do dia"
                                      >
                                        <Flame className="w-3.5 h-3.5" />
                                        <span>Aquecimento do Dia</span>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => {
                                          setIsViewOptionsOpen(false);
                                          setIsSmartPlanningOpen(true);
                                        }}
                                        className="px-2.5 py-1.5 rounded-lg bg-[#211312] border border-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black text-[#d9ac3c] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shadow-sm"
                                        title="Planejamento Inteligente · Sugestões automáticas de carga com base na progressão histórica de 1RM e RPE"
                                      >
                                        <Sparkles className="w-3.5 h-3.5" />
                                        <span>Planejamento Inteligente</span>
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Exercises List / Single Focus Mode (Interactive Swipe Carousel) */}
                        {singleExerciseMode ? (
                          workoutExercises.length > 0 ? (() => {
                            const prevExercise =
                              safeExIndex > 0 ? workoutExercises[safeExIndex - 1].x : null;
                            const nextExercise =
                              safeExIndex < workoutExercises.length - 1
                                ? workoutExercises[safeExIndex + 1].x
                                : null;

                            return (
                              <div className="space-y-2">
                                {/* Exercise Tabs Bar (1 exercise at a time) */}
                                <div className="space-y-1">
                                  <div
                                    className={`flex items-center gap-2 px-0.5 ${
                                      isSimplifiedStudentPresentation
                                        ? 'justify-center text-center'
                                        : 'justify-between'
                                    }`}
                                  >
                                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#d9ac3c] truncate">
                                      Treino {activeTab} · Exercício {safeExIndex + 1}/
                                      {workoutExercises.length}
                                    </span>
                                    {workoutExercises.length > 1 &&
                                      !isSimplifiedStudentPresentation && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          changeWorkoutViewMode('accordion', workoutExercises)
                                        }
                                        className="text-[11px] text-[#d9ac3c] font-semibold hover:underline cursor-pointer shrink-0"
                                      >
                                        Sanfona
                                      </button>
                                    )}
                                  </div>
                                  {!isSimplifiedStudentPresentation && (
                                    <div
                                      ref={stepperContainerRef}
                                      data-no-swipe="true"
                                      className="grid grid-cols-2 sm:flex sm:flex-wrap justify-center gap-1.5 min-w-0 py-0.5"
                                    >
                                  {workoutExercises.map(({ x: exItem }, idx) => {
                                    const total = getExerciseSetsCount(exItem, store.lib);
                                    const dnMap = exItem.dn || {};
                                    const done = Object.keys(dnMap).filter(
                                      (k) => k.startsWith('s') && dnMap[k]
                                    ).length;
                                    const isDone = total > 0 && done >= total;
                                    const isActive = idx === safeExIndex;
                                    const itemRpeStats = getExerciseRecordedRpeStats(exItem);
                                    const itemRpeStyle =
                                      itemRpeStats.effectiveRpe !== null
                                        ? getRpeColorStyle(itemRpeStats.effectiveRpe)
                                        : null;
                                    return (
                                      <button
                                        key={idx}
                                        type="button"
                                        data-active-step={isActive ? 'true' : 'false'}
                                        onClick={() => goToExercise(idx)}
                                        style={
                                          !isActive && itemRpeStyle
                                            ? { borderColor: itemRpeStyle.borderColor }
                                            : undefined
                                        }
                                        title={exItem.n}
                                        className={`min-w-0 w-full sm:w-auto px-2.5 py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                                          workoutFontScale === 'extra' ? 'min-h-[42px] text-sm font-bold' : 'min-h-[42px] text-xs'
                                        } ${
                                          isActive
                                            ? 'bg-[#d9ac3c] text-black font-bold shadow-md ring-1 ring-[#d9ac3c]/60'
                                            : isDone
                                            ? 'bg-[#2a2008] border border-[#d9ac3c]/50 text-[#d9ac3c]'
                                            : 'bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                                        }`}
                                      >
                                        {itemRpeStyle && (
                                          <span
                                            className="w-2 h-2 rounded-full flex-none"
                                            style={{ backgroundColor: itemRpeStyle.color }}
                                            title={`RPE ${itemRpeStats.effectiveRpe} (${itemRpeStyle.label})`}
                                          />
                                        )}
                                        <span className="min-w-0 max-w-full sm:max-w-[140px] md:max-w-[230px] truncate">
                                          {idx + 1}. {exItem.n}
                                        </span>
                                        {isDone && <span className="font-bold">✔</span>}
                                      </button>
                                    );
                                  })}
                                    </div>
                                  )}
                                </div>

                                {/* Interactive Horizontal Touch-Drag Stage */}
                                <div
                                  data-no-day-swipe={workoutExercises.length > 1 ? 'true' : undefined}
                                  className="relative overflow-hidden touch-pan-y rounded-xl"
                                  onTouchStart={(e) => {
                                    if (e.touches.length !== 1) return;
                                    const target = e.target as HTMLElement | null;
                                    if (
                                      target &&
                                      (target.closest('input, textarea, select, [data-no-swipe="true"]'))
                                    ) {
                                      touchStartRef.current = null;
                                      return;
                                    }
                                    touchStartRef.current = {
                                      x: e.touches[0].clientX,
                                      y: e.touches[0].clientY,
                                      time: Date.now(),
                                      lockedAxis: null,
                                    };
                                  }}
                                  onTouchMove={(e) => {
                                    if (!touchStartRef.current || e.touches.length !== 1) return;
                                    const dx = e.touches[0].clientX - touchStartRef.current.x;
                                    const dy = e.touches[0].clientY - touchStartRef.current.y;

                                    if (!touchStartRef.current.lockedAxis) {
                                      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
                                      touchStartRef.current.lockedAxis =
                                        Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
                                    }

                                    if (touchStartRef.current.lockedAxis !== 'x') return;

                                    const tabIdxForEx = activeWeek.tr.indexOf(activeTab);
                                    const prevTabCandidate =
                                      tabIdxForEx > 0 ? activeWeek.tr[tabIdxForEx - 1] : null;
                                    const nextTabCandidate =
                                      tabIdxForEx !== -1 && tabIdxForEx < activeWeek.tr.length - 1
                                        ? activeWeek.tr[tabIdxForEx + 1]
                                        : null;
                                    const hasPrevDay = Boolean(
                                      prevTabCandidate && canStudentOpenWorkoutTab(activeWeek, prevTabCandidate)
                                    );
                                    const hasNextDay = Boolean(
                                      nextTabCandidate && canStudentOpenWorkoutTab(activeWeek, nextTabCandidate)
                                    );
                                    const atStartEdge = safeExIndex === 0 && dx > 0 && !hasPrevDay;
                                    const atEndEdge =
                                      safeExIndex === workoutExercises.length - 1 &&
                                      dx < 0 &&
                                      !hasNextDay;
                                    const damped =
                                      atStartEdge || atEndEdge
                                        ? Math.max(-42, Math.min(42, dx * 0.28))
                                        : Math.max(-160, Math.min(160, dx * 0.88));

                                    setIsSwiping(true);
                                    setSwipeOffsetX(damped);
                                  }}
                                  onTouchEnd={(e) => {
                                    if (!touchStartRef.current || e.changedTouches.length === 0) {
                                      setIsSwiping(false);
                                      setSwipeOffsetX(0);
                                      return;
                                    }
                                    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
                                    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
                                    const elapsed = Math.max(1, Date.now() - touchStartRef.current.time);
                                    const velocity = Math.abs(dx) / elapsed;
                                    const axis = touchStartRef.current.lockedAxis;
                                    touchStartRef.current = null;

                                    const isHorizontalSwipe =
                                      axis === 'x' ||
                                      (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4);
                                    const triggered =
                                      isHorizontalSwipe &&
                                      (Math.abs(dx) > 52 || (Math.abs(dx) > 26 && velocity > 0.35));

                                    if (triggered) {
                                      if (dx < 0 && safeExIndex < workoutExercises.length - 1) {
                                        goToExercise(safeExIndex + 1);
                                        return;
                                      }
                                      if (dx > 0 && safeExIndex > 0) {
                                        goToExercise(safeExIndex - 1);
                                        return;
                                      }
                                      if (
                                        dx < 0 &&
                                        safeExIndex === workoutExercises.length - 1 &&
                                        switchWorkoutTabByDelta(1)
                                      ) {
                                        return;
                                      }
                                      if (
                                        dx > 0 &&
                                        safeExIndex === 0 &&
                                        switchWorkoutTabByDelta(-1)
                                      ) {
                                        return;
                                      }
                                    }

                                    setIsSwiping(false);
                                    setSwipeOffsetX(0);
                                  }}
                                  onTouchCancel={() => {
                                    touchStartRef.current = null;
                                    setIsSwiping(false);
                                    setSwipeOffsetX(0);
                                  }}
                                >
                                  {/* Live Peek Pill for Previous Exercise or Previous Day while dragging right */}
                                  {swipeOffsetX > 18 && (() => {
                                    const prevTab =
                                      activeWeek.tr.indexOf(activeTab) > 0
                                        ? activeWeek.tr[activeWeek.tr.indexOf(activeTab) - 1]
                                        : null;
                                    const canGoPrevTab = Boolean(
                                      prevTab && canStudentOpenWorkoutTab(activeWeek, prevTab)
                                    );
                                    if (!prevExercise && !canGoPrevTab) return null;
                                    return (
                                      <div className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 z-20 px-3 py-2 rounded-xl bg-[#211312]/95 border border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] shadow-lg flex items-center gap-1.5">
                                        <ChevronLeft className="w-4 h-4" />
                                        <span className="max-w-[140px] truncate">
                                          {prevExercise ? prevExercise.n : `Treino ${prevTab}`}
                                        </span>
                                      </div>
                                    );
                                  })()}

                                  {/* Live Peek Pill for Next Exercise or Next Day while dragging left */}
                                  {swipeOffsetX < -18 && (() => {
                                    const currIdx = activeWeek.tr.indexOf(activeTab);
                                    const nextTab =
                                      currIdx !== -1 && currIdx < activeWeek.tr.length - 1
                                        ? activeWeek.tr[currIdx + 1]
                                        : null;
                                    const canGoNextTab = Boolean(
                                      nextTab && canStudentOpenWorkoutTab(activeWeek, nextTab)
                                    );
                                    if (!nextExercise && !canGoNextTab) return null;
                                    return (
                                      <div className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 z-20 px-3 py-2 rounded-xl bg-[#211312]/95 border border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] shadow-lg flex items-center gap-1.5">
                                        <span className="max-w-[140px] truncate">
                                          {nextExercise ? nextExercise.n : `Treino ${nextTab}`}
                                        </span>
                                        <ChevronRight className="w-4 h-4" />
                                      </div>
                                    );
                                  })()}

                                  {/* Animated Active Card Container */}
                                  <div
                                    key={`${activeWeekIndex}-${activeTab}-${safeExIndex}`}
                                    style={{
                                      transform: swipeOffsetX ? `translateX(${swipeOffsetX}px)` : undefined,
                                      opacity: isSwiping
                                        ? Math.max(0.72, 1 - Math.abs(swipeOffsetX) / 420)
                                        : 1,
                                      transition: isSwiping
                                        ? 'none'
                                        : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease',
                                    }}
                                    className={
                                      !isSwiping && slideDirection === 'next'
                                        ? 'animate-slide-next'
                                        : !isSwiping && slideDirection === 'prev'
                                        ? 'animate-slide-prev'
                                        : ''
                                    }
                                  >
                                    {renderExerciseCard(
                                      workoutExercises[safeExIndex],
                                      safeExIndex,
                                      true
                                    )}
                                  </div>
                                </div>

                                {/* Completion Notification if all sets of current exercise are done */}
                                {(() => {
                                  const curr = workoutExercises[safeExIndex].x;
                                  const currLib = getLibItem(curr.n);
                                  const currRx = parseExercisePrescription(
                                    curr.sr,
                                    isCardioExercise(curr.n, store.lib),
                                    (curr.mobilityMode || currLib?.mobilityMode) === 'isometria'
                                  );
                                  const total = currRx.setsCount;
                                  const dnMap = curr.dn || {};
                                  const done = Object.keys(dnMap).filter(
                                    (k) => k.startsWith('s') && dnMap[k]
                                  ).length;
                                  const isCurrentDone = total > 0 && done >= total;
                                  if (isCurrentDone && safeExIndex < workoutExercises.length - 1) {
                                    return (
                                      <div className="p-3.5 rounded-xl bg-gradient-to-r from-[#2a2008] to-[#1e1404] border border-[#d9ac3c] flex flex-wrap items-center justify-between gap-3 text-xs animate-fade-in shadow-md">
                                        <span className="text-[#d9ac3c] font-bold flex items-center gap-2">
                                          <span className="text-base">⚡</span>
                                          <span>
                                            {currRx.unitLabel === 'min'
                                              ? 'Cardio concluído!'
                                              : currRx.isIsometry
                                              ? 'Isometria concluída!'
                                              : 'Todas as séries concluídas!'}{' '}
                                            Próximo:{' '}
                                            <strong className="text-[#f2e8d2]">
                                              {nextExercise?.n}
                                            </strong>
                                          </span>
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => goToExercise(safeExIndex + 1)}
                                          className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold flex items-center gap-1 hover:brightness-110 cursor-pointer shadow-sm"
                                        >
                                          <span>Passar p/ Próximo</span>
                                          <ChevronRight className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    );
                                  }
                                  return null;
                                })()}

                                {/* Inline Step Navigation Bar */}
                                <div className={`${studentHomeEmbedded ? 'flex' : 'hidden md:flex'} items-center justify-between gap-2 pt-1.5`}>
                                  <button
                                    type="button"
                                    disabled={safeExIndex === 0}
                                    onClick={() => goToExercise(Math.max(0, safeExIndex - 1))}
                                    className="min-h-[40px] px-3 sm:px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed hover:border-[#d9ac3c] flex items-center gap-1.5 cursor-pointer shadow-sm max-w-[44%]"
                                  >
                                    <ChevronLeft className="w-4 h-4 shrink-0" />
                                    <span className="truncate">
                                      Anterior{prevExercise ? <span className="hidden sm:inline"> ({prevExercise.n})</span> : null}
                                    </span>
                                  </button>

                                  <span className="text-xs text-[#ab9a86] font-semibold tabular-nums whitespace-nowrap shrink-0">
                                    {safeExIndex + 1} / {workoutExercises.length}
                                  </span>

                                  {safeExIndex < workoutExercises.length - 1 ? (
                                    <button
                                      type="button"
                                      onClick={() => goToExercise(safeExIndex + 1)}
                                      className="min-h-[40px] px-3 sm:px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold hover:brightness-110 flex items-center gap-1.5 shadow-md cursor-pointer max-w-[44%]"
                                    >
                                      <span className="truncate">
                                        Próximo{nextExercise ? <span className="hidden sm:inline"> ({nextExercise.n})</span> : null}
                                      </span>
                                      <ChevronRight className="w-4 h-4 shrink-0" />
                                    </button>
                                  ) : readOnly ? (
                                    <button
                                      type="button"
                                      onClick={() => handleFinishWorkoutTab(activeWeekIndex, activeTab)}
                                      className={`min-h-[40px] px-3 sm:px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-md cursor-pointer whitespace-nowrap ${
                                        activeWeek.completedTabs?.includes(activeTab)
                                          ? 'bg-[#211312] border border-[#d9ac3c] text-[#d9ac3c]'
                                          : 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] hover:brightness-110'
                                      }`}
                                    >
                                      <span>
                                        {activeWeek.completedTabs?.includes(activeTab)
                                          ? `Reabrir ${activeTab}`
                                          : `Concluir ${activeTab}`}
                                      </span>
                                      <Check className="w-4 h-4 shrink-0" />
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setActiveWeekIndex(null)}
                                      className="min-h-[40px] px-3 sm:px-4 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 text-[#d9ac3c] text-xs font-bold hover:bg-[#d9ac3c] hover:text-black flex items-center gap-1.5 shadow-md cursor-pointer whitespace-nowrap"
                                    >
                                      <span>Fechar Prescrição</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })() : (
                            <div className="card-viking p-8 text-center text-[#ab9a86] text-xs space-y-3">
                              <p>Nenhum exercício cadastrado no Treino {activeTab}.</p>
                              {!readOnly && (
                                <button
                                  type="button"
                                  onClick={openExercisePicker}
                                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs inline-flex items-center gap-1.5 hover:brightness-110 shadow-md cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>+ Adicionar Exercício no Treino {activeTab}</span>
                                </button>
                              )}
                            </div>
                          )
                        ) : (
                          /* Full List or Accordion Mode (Ergonomic 2-col boxes on desktop for drag & drop swap) */
                          <div className="space-y-3">
                            {!readOnly && (workoutExercises.length > 1 || activeWeek.tr.length > 1) && (
                              <div className="px-3 py-2 rounded-xl bg-[#18100d] border border-[#3b1b18] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#ab9a86]">
                                <span className="flex items-center gap-1.5">
                                  <GripVertical className="w-3.5 h-3.5 text-[#d9ac3c] shrink-0" />
                                  <span>
                                    Segure em <strong className="text-[#f2e8d2]">Segurar</strong> e solte sobre outro exercício para trocar de lado ou sobre uma aba de treino para mover de dia.
                                  </span>
                                </span>
                                {dragExerciseState && (
                                  <span className="text-[#d9ac3c] font-bold animate-pulse">
                                    Arrastando: {dragExerciseState.name}
                                  </span>
                                )}
                              </div>
                            )}
                            <div
                              className={
                                workoutExercises.length > 1 && workoutViewMode === 'accordion'
                                  ? 'grid grid-cols-1 lg:grid-cols-2 gap-4 items-start'
                                  : 'space-y-3.5'
                              }
                            >
                              {workoutExercises.map((item, idx) =>
                                renderExerciseCard(item, idx, false)
                              )}
                              {workoutExercises.length === 0 && (
                                <div className="lg:col-span-2 card-viking p-8 text-center text-[#ab9a86] text-xs space-y-3">
                                  <p>Nenhum exercício cadastrado no Treino {activeTab}.</p>
                                  {!readOnly && (
                                    <button
                                      type="button"
                                      onClick={openExercisePicker}
                                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs inline-flex items-center gap-1.5 hover:brightness-110 shadow-md cursor-pointer"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                      <span>+ Adicionar Exercício no Treino {activeTab}</span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Footer Action Buttons */}
                  <div className="pt-4 space-y-3 border-t border-[#3b1b18]">
                    {tabExercises.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExportModalConfig({
                            scope: 'tab',
                            weekIndex: activeWeekIndex,
                            tab: activeTab,
                          })
                        }
                        className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <ImageIcon className="w-4 h-4 shrink-0" />
                        <span>
                          {readOnly
                            ? `Compartilhar Resultados do Treino ${activeTab} (Imagem / PDF)`
                            : `Enviar Resumo do Treino ${activeTab} (Imagem / PDF)`}
                        </span>
                      </button>
                    )}
                    {readOnly ? (
                      activeWeekIndex === student.weeks.length - 1 ? (
                        <button
                          type="button"
                          onClick={() => handleFinishWeek(activeWeekIndex)}
                          className={`w-full py-3 rounded-xl font-bold text-sm transition-all shadow-md cursor-pointer ${
                            activeWeek.fin
                              ? 'bg-[#211312] border border-[#3b1b18] text-[#f2e8d2]'
                              : 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] hover:brightness-110'
                          }`}
                        >
                          {activeWeek.fin ? '↺ Reabrir Semana' : '✔ Terminar Semana'}
                        </button>
                      ) : activeWeek.fin ? (
                        <button
                          type="button"
                          onClick={() => handleFinishWeek(activeWeekIndex)}
                          className="w-full py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-bold text-xs transition-all cursor-pointer"
                        >
                          ↺ Reabrir Semana
                        </button>
                      ) : null
                    ) : (() => {
                      const hasExecutionMarks =
                        Boolean(activeWeek.fin) ||
                        (activeWeek.completedTabs?.length || 0) > 0 ||
                        activeWeek.ex.some(
                          (exItem) =>
                            Object.values(exItem.dn || {}).some(Boolean) ||
                            Object.keys(exItem.rpe || {}).length > 0 ||
                            Boolean(exItem.fl)
                        );
                      return (
                        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#18100d] border border-[#3b1b18] text-xs">
                          <span className="text-[#ab9a86]">
                            {activeWeek.fin ? (
                              <span className="text-[#d9ac3c] font-bold">
                                ✔ Semana marcada como concluída pelo aluno em {formatDateBR(activeWeek.fin)}
                              </span>
                            ) : (
                              <span>
                                📋 <strong className="text-[#f2e8d2]">Modo Prescrição:</strong> apenas o aluno marca séries feitas e conclui o treino.
                              </span>
                            )}
                          </span>
                          {hasExecutionMarks && (
                            <button
                              type="button"
                              onClick={() => handleResetWeekExecution(activeWeekIndex)}
                              className="px-2.5 py-1 rounded-lg bg-[#211312] border border-[#c0261c]/60 text-[#f87171] hover:bg-[#c0261c]/20 text-[11px] font-semibold cursor-pointer"
                            >
                              ↺ Limpar marcações
                            </button>
                          )}
                        </div>
                      );
                    })()}

                    {!readOnly && (
                      <div className="space-y-3 pt-2">
                        <button
                          onClick={openExercisePicker}
                          className="w-full py-2.5 rounded-xl bg-[#211312] border border-[#d9ac3c] text-[#d9ac3c] font-bold text-xs hover:bg-[#d9ac3c] hover:text-black transition-colors"
                        >
                          + Adicionar Exercícios da Biblioteca (Individual ou Vários)
                        </button>

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl bg-[#211312] border border-[#3b1b18] text-xs">
                          <div className="space-y-0.5">
                            {activeWeek.firstPublishedAt || activeWeek.pub ? (
                              <span className="text-[#d9ac3c] font-semibold block">
                                📤 1ª Publicação: {formatDateTimeBR(activeWeek.firstPublishedAt || activeWeek.pub)}
                                {activeWeek.firstDeliveredAt
                                  ? ` · 1ª Entrega: ${formatDateTimeBR(activeWeek.firstDeliveredAt)}`
                                  : ''}
                              </span>
                            ) : (
                              <span className="text-[#ab9a86] block">
                                Rascunho: o aluno ainda não tem acesso a esta semana.
                              </span>
                            )}
                          </div>
                          {activeWeek.pub && (
                            <button
                              type="button"
                              onClick={() => handlePublishWeek(activeWeekIndex, false)}
                              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#3b1b18] text-[#f2e8d2] cursor-pointer"
                            >
                              Despublicar
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                        </div>
                      </div>
                    );
                  })()}
                </>
              )}
            </div>

            {/* Sticky Mobile Thumb-Zone Bottom Dock */}
            {!studentHomeEmbedded && !showPicker && (singleExerciseMode || !readOnly) && (() => {
              const clampedIdx =
                tabExercises.length > 0
                  ? Math.min(Math.max(0, currentExIndex), tabExercises.length - 1)
                  : 0;
              const prevDockEx =
                singleExerciseMode && clampedIdx > 0 ? tabExercises[clampedIdx - 1] : null;
              const nextDockEx =
                singleExerciseMode && clampedIdx < tabExercises.length - 1
                  ? tabExercises[clampedIdx + 1]
                  : null;

              if (!readOnly) {
                return (
                  <div className="md:hidden shrink-0 border-t border-[#3b1b18] bg-[#1a0f0e] px-3 py-2 flex items-center justify-between gap-2 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
                    {singleExerciseMode && tabExercises.length > 1 && (
                      <div className="flex items-center gap-1 flex-none">
                        <button
                          type="button"
                          disabled={clampedIdx === 0}
                          onClick={() => goToExercise(Math.max(0, clampedIdx - 1))}
                          className="min-w-[40px] min-h-[42px] rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] disabled:opacity-40 flex items-center justify-center cursor-pointer"
                          aria-label="Exercício anterior"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <span className="px-1.5 text-[11px] font-bold text-[#d9ac3c] tabular-nums">
                          {clampedIdx + 1}/{tabExercises.length}
                        </span>
                        <button
                          type="button"
                          disabled={clampedIdx >= tabExercises.length - 1}
                          onClick={() => goToExercise(Math.min(tabExercises.length - 1, clampedIdx + 1))}
                          className="min-w-[40px] min-h-[42px] rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] disabled:opacity-40 flex items-center justify-center cursor-pointer"
                          aria-label="Próximo exercício"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={openExercisePicker}
                      className="flex-1 min-h-[42px] py-2 px-3 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold flex items-center justify-center gap-1.5 shadow-md cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>+ Exercício ({activeTab})</span>
                    </button>

                  </div>
                );
              }

              if (!singleExerciseMode || tabExercises.length === 0) return null;

              return (
                <div className="md:hidden shrink-0 border-t border-[#3b1b18] bg-[#1a0f0e] px-3 py-2 flex items-center justify-between gap-2 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
                  <button
                    type="button"
                    disabled={clampedIdx === 0}
                    onClick={() => goToExercise(Math.max(0, clampedIdx - 1))}
                    className="flex-1 min-w-0 py-2 px-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-xs font-bold disabled:opacity-40 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4 flex-none" />
                    <div className="min-w-0 text-left">
                      <span className="block leading-tight">Anterior</span>
                      {prevDockEx && (
                        <span className="block text-[9px] font-normal text-[#ab9a86] truncate">
                          {prevDockEx.n}
                        </span>
                      )}
                    </div>
                  </button>

                  <span className="px-2 text-xs font-bold text-[#d9ac3c] tabular-nums whitespace-nowrap flex-none">
                    {clampedIdx + 1} / {tabExercises.length}
                  </span>

                  {nextDockEx ? (
                    <button
                      type="button"
                      onClick={() => goToExercise(clampedIdx + 1)}
                      className="flex-1 min-w-0 py-2 px-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold flex items-center justify-center gap-1.5 shadow-md cursor-pointer"
                    >
                      <div className="min-w-0 text-right">
                        <span className="block leading-tight">Próximo</span>
                        <span className="block text-[9px] font-semibold text-[#17130a]/75 truncate">
                          {nextDockEx.n}
                        </span>
                      </div>
                      <ChevronRight className="w-4 h-4 flex-none" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleFinishWorkoutTab(activeWeekIndex, activeTab)}
                      className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1 shadow-md cursor-pointer ${
                        activeWeek.completedTabs?.includes(activeTab)
                          ? 'bg-[#211312] border border-[#d9ac3c] text-[#d9ac3c]'
                          : 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] hover:brightness-110'
                      }`}
                    >
                      <span>
                        {activeWeek.completedTabs?.includes(activeTab)
                          ? 'Reabrir'
                          : `Concluir ${activeTab}`}
                      </span>
                      <Check className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
        );

        return !studentHomeEmbedded && typeof document !== 'undefined'
          ? createPortal(workoutSheetContent, document.body)
          : workoutSheetContent;
      })()}

      {/* Floating Quick Note Modal */}
      {!studentHomeEmbedded && (
        <>
      {showNoteModal && (
        <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl animate-fade-in">
            <div className="flex justify-between items-center pb-2 border-b border-[#3b1b18]">
              <h2 className="font-cinzel text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
                <span>📝 Nota Rápida · Treino {activeTab}</span>
              </h2>
              <button type="button" onClick={() => setShowNoteModal(false)} className="text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="block text-xs text-[#ab9a86] font-medium">
                Escreva uma orientação ou feedback rápido direcionado para esta sessão:
              </label>
              <textarea
                rows={4}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Ex: Pausa de 1 segundo no peito no supino. Foco na velocidade de saída no terra!"
                className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl p-3 text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                autoFocus
              />

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                {activeWeek?.notes?.[activeTab] && (
                  <button
                    type="button"
                    onClick={() => {
                      setNoteInput('');
                      handleSaveSessionNote('');
                    }}
                    className="mr-auto px-3.5 py-2.5 rounded-xl bg-[#c0261c]/15 border border-[#c0261c]/70 text-[#f87171] font-bold text-xs hover:bg-[#c0261c] hover:text-white cursor-pointer transition-colors"
                  >
                    Remover
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowNoteModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold text-sm cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveSessionNote()}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 cursor-pointer"
                >
                  Salvar Nota
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Apply Model / Template Modal directly inside Coach Periodização */}
      {!readOnly && (
        <ApplyTemplateModal
          isOpen={showApplyTemplateModal}
          store={store}
          template={null}
          preselectedStudentId={student.id}
          onClose={() => setShowApplyTemplateModal(false)}
          onUpdateStore={onUpdateStore}
          onApplied={(_stId, mode, weeksAdded, targetCount = 1) => {
            appToast(
              targetCount > 1
                ? `${weeksAdded} semana(s) ${
                    mode === 'append' ? 'adicionadas ao final' : 'aplicadas'
                  } individualmente para ${targetCount} alunos!`
                : `${weeksAdded} semana(s) ${
                    mode === 'append' ? 'adicionadas ao final' : 'aplicadas'
                  } em ${student.name}!`,
              'success'
            );
          }}
        />
      )}

      {/* Share / Repassar Semana Individualmente para Outros Alunos */}
      {!readOnly && shareWeekIndex !== null && student.weeks[shareWeekIndex] && (() => {
        const shareableStudents = store.students.filter(
          (s) =>
            s.id !== student.id &&
            (s.name.toLowerCase().includes(shareStudentSearch.trim().toLowerCase()) ||
              s.mod.toLowerCase().includes(shareStudentSearch.trim().toLowerCase()))
        );
        const toggleShareTarget = (id: string) => {
          setShareTargetStudentIds((prev) =>
            prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
          );
        };
        return (
          <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-t-2xl sm:rounded-2xl w-full max-w-lg max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl animate-slide-up">
              <div className="shrink-0 p-4 sm:p-5 border-b border-[#3b1b18] bg-[#1a0f0e] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
                    <Share2 className="w-4 h-4 flex-none" />
                    <span className="truncate">
                      Repassar Semana {shareWeekIndex + 1} ({student.weeks[shareWeekIndex].ph})
                    </span>
                  </h2>
                  <p className="text-[11px] text-[#ab9a86]">
                    Cada aluno recebe uma cópia limpa e independente recalculada pelo próprio 1RM, sem misturar treinos nem registros.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShareWeekIndex(null)}
                  className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleConfirmShareWeek} className="flex-1 flex flex-col overflow-hidden text-xs">
                <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#d9ac3c] font-bold flex items-center gap-1.5">
                      <Users className="w-4 h-4" />
                      <span>Selecionar Alunos ({shareTargetStudentIds.length})</span>
                    </span>
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() =>
                          setShareTargetStudentIds(
                            store.students.filter((s) => s.id !== student.id).map((s) => s.id)
                          )
                        }
                        className="text-[#d9ac3c] hover:underline font-semibold cursor-pointer"
                      >
                        Todos outros
                      </button>
                      <button
                        type="button"
                        onClick={() => setShareTargetStudentIds([])}
                        className="text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
                      >
                        Limpar
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={shareStudentSearch}
                    onChange={(e) => setShareStudentSearch(e.target.value)}
                    placeholder="Buscar aluno por nome ou modalidade..."
                    className="w-full min-h-[40px] bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none"
                  />

                  <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                    {shareableStudents.map((st) => {
                      const checked = shareTargetStudentIds.includes(st.id);
                      const isOrigin = st.id === student.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => toggleShareTarget(st.id)}
                          className={`w-full p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            checked
                              ? 'bg-[#2a2008] border-[#d9ac3c] text-[#f2e8d2]'
                              : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:border-[#d9ac3c]/50'
                          }`}
                        >
                          <div className="min-w-0">
                            <strong className="block text-xs text-[#f2e8d2] truncate">
                              {st.name}{' '}
                              {isOrigin && (
                                <span className="text-[10px] text-[#d9ac3c] font-normal">
                                  (origem)
                                </span>
                              )}
                            </strong>
                            <span className="text-[10px] text-[#ab9a86]">
                              {st.mod} · {st.weeks.length} sem · 1RM {st.rm.Agachamento || 0}/
                              {st.rm.Supino || 0}/{st.rm.Terra || 0} kg
                            </span>
                          </div>
                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center flex-none ${
                              checked
                                ? 'bg-[#d9ac3c] border-[#d9ac3c] text-black'
                                : 'bg-[#150c0c] border-[#3b1b18]'
                            }`}
                          >
                            {checked && <Check className="w-3.5 h-3.5" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShareMode('append')}
                      className={`p-2.5 rounded-xl border text-left cursor-pointer ${
                        shareMode === 'append'
                          ? 'bg-[#2a2008] border-[#d9ac3c] text-[#f2e8d2]'
                          : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86]'
                      }`}
                    >
                      <strong className="block text-xs text-[#d9ac3c]">Adicionar ao Final</strong>
                      <span className="text-[10px] block mt-0.5">
                        Preserva 100% das semanas já salvas no aluno.
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShareMode('replace')}
                      className={`p-2.5 rounded-xl border text-left cursor-pointer ${
                        shareMode === 'replace'
                          ? 'bg-[#2a2008] border-[#d9ac3c] text-[#f2e8d2]'
                          : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86]'
                      }`}
                    >
                      <strong className="block text-xs text-[#d9ac3c]">Atualizar Última</strong>
                      <span className="text-[10px] block mt-0.5">
                        Substitui a última semana do aluno (ou adiciona se vazio).
                      </span>
                    </button>
                  </div>

                  <label className="flex items-center gap-2 p-2.5 rounded-xl bg-[#1a0f0e] border border-[#3b1b18] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sharePublish}
                      onChange={(e) => setSharePublish(e.target.checked)}
                      className="accent-[#d9ac3c]"
                    />
                    <span className="text-xs text-[#f2e8d2] font-semibold">
                      Publicar imediatamente para os alunos selecionados
                    </span>
                  </label>
                </div>

                <div className="shrink-0 flex gap-2 px-4 py-3 sm:px-5 border-t border-[#3b1b18] bg-[#1a0f0e] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                  <button
                    type="button"
                    onClick={() => setShareWeekIndex(null)}
                    disabled={isSharingWeek}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={shareTargetStudentIds.length === 0 || isSharingWeek}
                    className="flex-1 min-h-[44px] py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 disabled:opacity-40 cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Send className="w-4 h-4" />
                    <span>
                      {isSharingWeek
                        ? 'Salvando e sincronizando...'
                        : `Repassar para ${shareTargetStudentIds.length || 0} Aluno(s)`}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Save Current Periodization / Week as Reusable Model Modal */}
      {!readOnly && showSaveTemplateModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-t-2xl sm:rounded-2xl w-full max-w-md p-5 sm:p-6 space-y-4 shadow-2xl animate-slide-up">
            <div className="flex justify-between items-center pb-2 border-b border-[#3b1b18]">
              <h2 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
                <BookmarkPlus className="w-5 h-5" />
                <span>Salvar como Modelo Novo</span>
              </h2>
              <button
                type="button"
                onClick={() => setShowSaveTemplateModal(false)}
                className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmSaveAsTemplate} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-[#ab9a86] font-semibold mb-1">
                  Nome do Modelo
                </label>
                <input
                  type="text"
                  value={tplDraftName}
                  onChange={(e) => setTplDraftName(e.target.value)}
                  required
                  className="w-full min-h-[44px] bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[#ab9a86] font-semibold mb-1">Escopo</label>
                  <select
                    value={tplSaveScope}
                    onChange={(e) => setTplSaveScope(e.target.value as 'all' | 'week')}
                    className="w-full min-h-[42px] bg-[#211312] border border-[#3b1b18] rounded-xl px-2.5 py-2 text-xs text-[#f2e8d2]"
                  >
                    <option value="all">Todas ({student.weeks.length} sem)</option>
                    {activeWeekIndex !== null && (
                      <option value="week">Apenas Semana {activeWeekIndex + 1}</option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-[#ab9a86] font-semibold mb-1">Fase</label>
                  <select
                    value={tplDraftPhase}
                    onChange={(e) => setTplDraftPhase(e.target.value as PhaseType)}
                    className="w-full min-h-[42px] bg-[#211312] border border-[#3b1b18] rounded-xl px-2.5 py-2 text-xs text-[#f2e8d2]"
                  >
                    {(['Acumulação', 'Intensificação', 'Realização', 'Deload'] as PhaseType[]).map(
                      (p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[#ab9a86] font-semibold mb-1">
                  Descrição (opcional)
                </label>
                <textarea
                  rows={2}
                  value={tplDraftDesc}
                  onChange={(e) => setTplDraftDesc(e.target.value)}
                  className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl p-2.5 text-xs text-[#f2e8d2] focus:outline-none"
                />
              </div>

              <div className="flex gap-2 pt-2 pb-[max(0.25rem,env(safe-area-inset-bottom))]">
                <button
                  type="button"
                  onClick={() => setShowSaveTemplateModal(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 min-h-[44px] py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 cursor-pointer"
                >
                  Salvar Modelo
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
        </>
      )}

      <WorkoutExportModal
        isOpen={exportModalConfig !== null}
        store={store}
        student={student}
        readOnly={readOnly}
        initialConfig={exportModalConfig}
        onClose={() => setExportModalConfig(null)}
      />

      {!studentHomeEmbedded && (
        <SmartPlanningModal
          isOpen={isSmartPlanningOpen}
          store={store}
          student={student}
          activeWeekIndex={activeWeekIndex ?? 0}
          onClose={() => setIsSmartPlanningOpen(false)}
          onApplyAdjustments={handleApplySmartAdjustments}
        />
      )}

      {canManageWorkoutTrash && showWorkoutTrash && (
        <div
          className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="workout-trash-title"
        >
          <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-t-2xl sm:rounded-2xl w-full max-w-xl max-h-[85dvh] flex flex-col shadow-2xl animate-slide-up">
            <div className="shrink-0 flex items-center justify-between gap-3 p-4 sm:p-5 border-b border-[#3b1b18]">
              <div>
                <h2
                  id="workout-trash-title"
                  className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c]"
                >
                  Lixeira de Treinos
                </h2>
                <p className="mt-1 text-xs text-[#ab9a86]">
                  Apenas o treinador pode restaurar itens desta lixeira.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowWorkoutTrash(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
                aria-label="Fechar lixeira"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-2.5">
              {(student.workoutTrash || []).length === 0 ? (
                <div className="py-10 text-center text-sm text-[#ab9a86]">
                  A lixeira está vazia.
                </div>
              ) : (
                [...(student.workoutTrash || [])]
                  .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt))
                  .map((entry) => (
                    <div
                      key={entry.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-[#211312] border border-[#3b1b18]"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#f2e8d2]">
                          {entry.kind === 'week'
                            ? `Semana ${entry.weekIndex + 1} · ${entry.week.tr.length} treino(s)`
                            : `Treino ${entry.tabLetter} · Semana ${entry.weekIndex + 1} · ${entry.exercises.length} exercício(s)`}
                        </p>
                        <p className="mt-1 text-[11px] text-[#ab9a86]">
                          Excluído em {new Date(entry.deletedAt).toLocaleString('pt-BR')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRestoreWorkoutTrashEntry(entry.id)}
                        className="shrink-0 min-h-[38px] px-3 py-1.5 rounded-lg bg-[#d9ac3c] text-black font-bold text-xs hover:brightness-110 flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restaurar
                      </button>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
