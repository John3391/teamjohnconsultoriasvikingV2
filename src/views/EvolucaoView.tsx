import React, { useState, useRef, useMemo, useEffect } from 'react';
import { Student, TeamStore } from '../types';
import { LIFTS, e1, iso, formatDateBR, getExerciseSetsCount } from '../utils/calc';
import { updateStudentInStore } from '../utils/storage';
import { exportPersonalRecordsPDF, exportStrengthEvolutionPDF } from '../utils/pdf';
import {
  calculateStudentVolumeSummary,
  extractUnifiedExerciseSessions,
  resolveWeekReferenceDate,
} from '../utils/performance';
import { appConfirm, appPrompt, appToast } from '../components/AppDialogHost';
import { DiarioBordo, isDiarioLogEntry } from '../components/DiarioBordo';
import { RmHistoryChart } from '../components/RmHistoryChart';
import { Last12WeeksLoadChart } from '../components/Last12WeeksLoadChart';
import { WeeklySbdVolumeBarChart, SbdMonthsRange } from '../components/WeeklySbdVolumeBarChart';
import { MonthlyProgressSummaryCard } from '../components/MonthlyProgressSummaryCard';
import { WeightRpeScatterChart } from '../components/WeightRpeScatterChart';
import { RpeTrendSection } from '../components/RpeTrendSection';
import { BodyWeightChart } from '../components/BodyWeightChart';
import { BodyWeightVsRmScatterChart } from '../components/BodyWeightVsRmScatterChart';
import { RmGoalsSection } from '../components/RmGoalsSection';
import { BodyWeightGoalsSection } from '../components/BodyWeightGoalsSection';
import { WaterIntakeSection } from '../components/WaterIntakeSection';
import { CardioRankingSection } from '../components/CardioRankingSection';
import { TeamRmRankingSection } from '../components/TeamRmRankingSection';
import { TopLiftsRankingSection } from '../components/TopLiftsRankingSection';
import { CompetitiveRmComparisonSection } from '../components/CompetitiveRmComparisonSection';
import { BadgesSection } from '../components/BadgesSection';
import {
  Plus,
  Edit,
  Trash2,
  LineChart as LineChartIcon,
  FileDown,
  Loader2,
  TrendingUp,
  Target,
  ArrowLeftRight,
  GitCompare,
  Medal,
  Award,
  Layers,
  Dumbbell,
  Calendar,
} from 'lucide-react';
import { WeeklyReportModal } from '../components/WeeklyReportModal';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';

interface EvolucaoViewProps {
  store: TeamStore;
  student: Student;
  readOnly: boolean;
  onUpdateStore: (newStore: TeamStore) => void;
  onSelectStudentId: (id: string) => void;
}

export const EvolucaoView: React.FC<EvolucaoViewProps> = ({
  store,
  student,
  readOnly,
  onUpdateStore,
  onSelectStudentId,
}) => {
  const [evolTab, setEvolTab] = useState<'graficos' | 'metas' | 'registros'>('graficos');
  const [periodFilter, setPeriodFilter] = useState<'w' | 'm' | 'y'>('m');
  const [longTermRange, setLongTermRange] = useState<SbdMonthsRange>('all');
  const [gainMode, setGainMode] = useState<'kg' | 'pct'>('kg');
  const [focusedLift, setFocusedLift] = useState<'all' | 'Agachamento' | 'Supino' | 'Terra'>('all');
  const [prFilterMode, setPrFilterMode] = useState<'all' | 'prs'>('all');
  const [isWeeklyReportModalOpen, setIsWeeklyReportModalOpen] = useState(false);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [isGeneratingRecordsPDF, setIsGeneratingRecordsPDF] = useState(false);
  const reportRef = useRef<HTMLDivElement>(null);
  const loadWeightInputRef = useRef<HTMLInputElement>(null);
  const bwWeightInputRef = useRef<HTMLInputElement>(null);

  const handleJumpToLoadLogger = () => {
    setEvolTab('registros');
    setTimeout(() => {
      const el = document.getElementById('manual-load-logger');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      setTimeout(() => loadWeightInputRef.current?.focus(), 200);
    }, 60);
  };

  const handleJumpToBwLogger = () => {
    setEvolTab('registros');
    setTimeout(() => {
      const el = document.getElementById('bw-logger');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      setTimeout(() => bwWeightInputRef.current?.focus(), 200);
    }, 60);
  };

  // Load logger state
  const [logDate, setLogDate] = useState<string>(iso(new Date()));
  const [logLift, setLogLift] = useState<string>(LIFTS[0]);
  const [logWeight, setLogWeight] = useState<string>('');
  const [logReps, setLogReps] = useState<string>('');

  // Bodyweight logger state
  const [bwDate, setBwDate] = useState<string>(iso(new Date()));
  const [bwWeight, setBwWeight] = useState<string>(String(student.bw || ''));

  useEffect(() => {
    setBwWeight(String(student.bw || ''));
  }, [student.id, student.bw]);

  // Side-by-side two-exercise comparison state
  const [compareExA, setCompareExA] = useState<string>('Agachamento');
  const [compareExB, setCompareExB] = useState<string>('Supino');
  const [compareMode, setCompareMode] = useState<'kg' | 'pct'>('kg');

  const getISOWeek = (d: Date): string => {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dayNum = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - dayNum);
    const year = t.getUTCFullYear();
    const weekNo = Math.ceil(((t.getTime() - Date.UTC(year, 0, 1)) / 864e5 + 1) / 7);
    return `${year}-W${String(weekNo).padStart(2, '0')}`;
  };

  // Unified sessions combining manual load logs + executed prescribed workouts
  const unifiedSessions = useMemo(
    () => extractUnifiedExerciseSessions(student, store.lib),
    [student, store.lib]
  );

  // Month-horizon filter (3M / 6M / 1A / Tudo) for long-term 1RM and training volume charts
  const { rangeFilteredSessions, rangeCutoffISO, rangeWindowLabel } = useMemo(() => {
    const labelMap: Record<SbdMonthsRange, string> = {
      '3m': 'Últimos 3 meses',
      '6m': 'Últimos 6 meses',
      '1y': 'Último 1 ano',
      all: 'Todo o histórico',
    };
    if (longTermRange === 'all' || unifiedSessions.length === 0) {
      return {
        rangeFilteredSessions: unifiedSessions,
        rangeCutoffISO: null as string | null,
        rangeWindowLabel: labelMap[longTermRange],
      };
    }
    const latestISO = unifiedSessions[unifiedSessions.length - 1].dateISO;
    const [ly, lm] = latestISO.slice(0, 7).split('-').map(Number);
    const monthsBack = longTermRange === '3m' ? 2 : longTermRange === '6m' ? 5 : 11;
    const cutoff = new Date(Date.UTC(ly || 2026, (lm || 1) - 1 - monthsBack, 1))
      .toISOString()
      .slice(0, 10);

    return {
      rangeFilteredSessions: unifiedSessions.filter((s) => s.dateISO >= cutoff),
      rangeCutoffISO: cutoff,
      rangeWindowLabel: labelMap[longTermRange],
    };
  }, [unifiedSessions, longTermRange]);

  // Latest all-time e1RM per main lift for RM goal fallback
  const latestRmByLift = useMemo(() => {
    const map: Record<string, number> = {};
    unifiedSessions.forEach((sess) => {
      if (sess.e1rm > 0) {
        map[sess.liftName] = Math.round(sess.e1rm);
      }
    });
    return map;
  }, [unifiedSessions]);

  // Bi-Set & Tri-Set completion summary across weeks
  const complexSetsSummary = useMemo(() => {
    const weeks = student.weeks || [];
    let totalPrescribed = 0;
    let totalCompleted = 0;
    const weeklyData: Array<{ weekLabel: string; prescribed: number; completed: number; rate: number }> = [];

    weeks.forEach((w, idx) => {
      let weekPrescribed = 0;
      let weekCompleted = 0;
      const exList = Array.isArray(w.ex) ? w.ex : [];
      exList.forEach((x) => {
        const methodLower = String(x.method || '').toLowerCase();
        const isComplex =
          methodLower.includes('bi-set') ||
          methodLower.includes('biset') ||
          methodLower.includes('super-set') ||
          methodLower.includes('tri-set') ||
          methodLower.includes('triset') ||
          (Array.isArray(x.methodPairs) && x.methodPairs.length > 0);
        if (!isComplex) return;

        const pairCount =
          Array.isArray(x.methodPairs) && x.methodPairs.length > 0
            ? x.methodPairs.length
            : methodLower.includes('tri-set') || methodLower.includes('triset')
            ? 2
            : 1;
        const subCount = 1 + pairCount;
        const baseSets = getExerciseSetsCount(x, store.lib);
        const sets =
          x.actualSets && x.actualSets > 0 ? x.actualSets : baseSets > 0 ? baseSets : 3;
        const prescribedForEx = subCount * sets;
        weekPrescribed += prescribedForEx;

        const dnPairs = x.dnPairs || {};
        const pairDoneCount = Object.values(dnPairs).filter(Boolean).length;
        const mainDoneCount = Object.entries(x.dn || {}).filter(
          ([k, v]) => k.startsWith('s') && Boolean(v)
        ).length;
        const completedForEx =
          pairDoneCount > 0
            ? Math.min(prescribedForEx, pairDoneCount)
            : Math.min(prescribedForEx, mainDoneCount * subCount);
        weekCompleted += completedForEx;
      });
      totalPrescribed += weekPrescribed;
      totalCompleted += weekCompleted;
      const rate = weekPrescribed > 0 ? Math.round((weekCompleted / weekPrescribed) * 100) : 0;
      weeklyData.push({
        weekLabel: w.cy || `Semana ${idx + 1}`,
        prescribed: weekPrescribed,
        completed: weekCompleted,
        rate,
      });
    });

    const overallRate = totalPrescribed > 0 ? Math.round((totalCompleted / totalPrescribed) * 100) : 0;
    return {
      totalPrescribed,
      totalCompleted,
      overallRate,
      weeklyData,
    };
  }, [student.weeks, store.lib]);

  // Personal Record (PR) analysis per exercise & per historical entry
  const prModel = useMemo(() => {
    interface ExercisePrStatus {
      liftName: string;
      latestWeight: number;
      latestReps: number;
      latestE1rm: number;
      latestDate: string;
      bestWeight: number;
      bestReps: number;
      bestDate: string;
      bestE1rm: number;
      bestE1rmDate: string;
      previousWeight: number | null;
      previousReps: number | null;
      previousE1rm: number | null;
      previousDate: string | null;
      priorMaxWeight: number | null;
      deltaWeightKg: number | null;
      deltaWeightPct: number | null;
      isAllTimePR: boolean;
      hasSurpassedPrevious: boolean;
      sessionsCount: number;
    }

    interface EntryPrFlag {
      isAllTimePR: boolean;
      hasSurpassedPrevious: boolean;
      deltaKg: number;
    }

    const groupedByExercise: Record<string, typeof unifiedSessions> = {};
    unifiedSessions.forEach((sess) => {
      if (!sess.liftName || sess.weight <= 0) return;
      if (!groupedByExercise[sess.liftName]) groupedByExercise[sess.liftName] = [];
      groupedByExercise[sess.liftName].push(sess);
    });

    const byExercise: Record<string, ExercisePrStatus> = {};

    Object.entries(groupedByExercise).forEach(([liftName, rawList]) => {
      // Collapse duplicate entries on the exact same date (e.g. manual log + workout sync) keeping best weight
      const byDateMap = new Map<string, (typeof unifiedSessions)[number]>();
      rawList.forEach((entry) => {
        const existing = byDateMap.get(entry.dateISO);
        if (
          !existing ||
          entry.weight > existing.weight ||
          (entry.weight === existing.weight && entry.e1rm > existing.e1rm)
        ) {
          byDateMap.set(entry.dateISO, entry);
        }
      });

      const timeline =
        byDateMap.size >= 2
          ? Array.from(byDateMap.values()).sort((a, b) =>
              a.dateISO < b.dateISO ? -1 : a.dateISO > b.dateISO ? 1 : 0
            )
          : rawList;

      if (timeline.length === 0) return;

      const latest = timeline[timeline.length - 1];
      const priorEntries = timeline.slice(0, -1);
      const previous = priorEntries.length > 0 ? priorEntries[priorEntries.length - 1] : null;
      const priorMaxWeight =
        priorEntries.length > 0 ? Math.max(...priorEntries.map((p) => p.weight)) : null;

      let bestWeightEntry = rawList[0];
      let bestE1rmEntry = rawList[0];
      rawList.forEach((entry) => {
        if (
          entry.weight > bestWeightEntry.weight ||
          (entry.weight === bestWeightEntry.weight && entry.reps > bestWeightEntry.reps) ||
          (entry.weight === bestWeightEntry.weight &&
            entry.reps === bestWeightEntry.reps &&
            entry.dateISO > bestWeightEntry.dateISO)
        ) {
          bestWeightEntry = entry;
        }
        if (
          entry.e1rm > bestE1rmEntry.e1rm ||
          (entry.e1rm === bestE1rmEntry.e1rm && entry.dateISO > bestE1rmEntry.dateISO)
        ) {
          bestE1rmEntry = entry;
        }
      });

      const deltaWeightKg =
        previous !== null ? Math.round((latest.weight - previous.weight) * 10) / 10 : null;
      const deltaWeightPct =
        previous !== null && previous.weight > 0
          ? Math.round(((latest.weight - previous.weight) / previous.weight) * 1000) / 10
          : null;

      const hasSurpassedPrevious = previous !== null && latest.weight > previous.weight;
      const isAllTimePR = priorMaxWeight !== null && latest.weight > priorMaxWeight;

      byExercise[liftName] = {
        liftName,
        latestWeight: latest.weight,
        latestReps: latest.reps,
        latestE1rm: Math.round(latest.e1rm),
        latestDate: latest.dateISO,
        bestWeight: bestWeightEntry.weight,
        bestReps: bestWeightEntry.reps,
        bestDate: bestWeightEntry.dateISO,
        bestE1rm: Math.round(bestE1rmEntry.e1rm),
        bestE1rmDate: bestE1rmEntry.dateISO,
        previousWeight: previous ? previous.weight : null,
        previousReps: previous ? previous.reps : null,
        previousE1rm: previous ? Math.round(previous.e1rm) : null,
        previousDate: previous ? previous.dateISO : null,
        priorMaxWeight,
        deltaWeightKg,
        deltaWeightPct,
        isAllTimePR,
        hasSurpassedPrevious,
        sessionsCount: timeline.length,
      };
    });

    const orderedList = Object.values(byExercise).sort((a, b) => {
      if (a.isAllTimePR !== b.isAllTimePR) return a.isAllTimePR ? -1 : 1;
      if (a.hasSurpassedPrevious !== b.hasSurpassedPrevious) {
        return a.hasSurpassedPrevious ? -1 : 1;
      }
      const deltaA = a.deltaWeightKg ?? -9999;
      const deltaB = b.deltaWeightKg ?? -9999;
      if (deltaA !== deltaB) return deltaB - deltaA;
      const idxA = LIFTS.indexOf(a.liftName as (typeof LIFTS)[number]);
      const idxB = LIFTS.indexOf(b.liftName as (typeof LIFTS)[number]);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.liftName.localeCompare(b.liftName);
    });

    // Per-session PR status for "Histórico de Cargas Recentes"
    const sessionPrLookup = new WeakMap<(typeof unifiedSessions)[number], EntryPrFlag>();
    const runningSessionTrack: Record<string, { lastWeight: number; maxWeight: number; lastDate: string }> = {};
    unifiedSessions.forEach((sess) => {
      if (!sess.liftName || sess.weight <= 0) return;
      const prev = runningSessionTrack[sess.liftName];
      if (!prev) {
        runningSessionTrack[sess.liftName] = {
          lastWeight: sess.weight,
          maxWeight: sess.weight,
          lastDate: sess.dateISO,
        };
        return;
      }
      // Avoid flagging same-day sync duplicate with identical weight
      const isSameDayIdentical = prev.lastDate === sess.dateISO && prev.lastWeight === sess.weight;
      if (!isSameDayIdentical && sess.weight > prev.lastWeight) {
        sessionPrLookup.set(sess, {
          hasSurpassedPrevious: true,
          isAllTimePR: sess.weight > prev.maxWeight,
          deltaKg: Math.round((sess.weight - prev.lastWeight) * 10) / 10,
        });
      }
      runningSessionTrack[sess.liftName] = {
        lastWeight: sess.weight,
        maxWeight: Math.max(prev.maxWeight, sess.weight),
        lastDate: sess.dateISO,
      };
    });

    // Per-manual-log PR status for "Todos os Registros de Carga"
    const manualLogPrLookup = new WeakMap<(typeof student.logs)[number], EntryPrFlag>();
    const validManualLogs = (student.logs || [])
      .filter((log) => !isDiarioLogEntry(log) && log.k > 0)
      .slice()
      .sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
    const runningManualTrack: Record<string, { lastWeight: number; maxWeight: number }> = {};
    validManualLogs.forEach((log) => {
      const prev = runningManualTrack[log.l];
      if (!prev) {
        runningManualTrack[log.l] = { lastWeight: log.k, maxWeight: log.k };
        return;
      }
      if (log.k > prev.lastWeight) {
        manualLogPrLookup.set(log, {
          hasSurpassedPrevious: true,
          isAllTimePR: log.k > prev.maxWeight,
          deltaKg: Math.round((log.k - prev.lastWeight) * 10) / 10,
        });
      }
      runningManualTrack[log.l] = {
        lastWeight: log.k,
        maxWeight: Math.max(prev.maxWeight, log.k),
      };
    });

    return {
      byExercise,
      orderedList,
      prCount: orderedList.filter((item) => item.hasSurpassedPrevious).length,
      allTimePrCount: orderedList.filter((item) => item.isAllTimePR).length,
      sessionPrLookup,
      manualLogPrLookup,
    };
  }, [unifiedSessions, student.logs]);

  // Weekly prescribed vs executed tonnage summary
  const weeklyVolumeSummary = useMemo(
    () => calculateStudentVolumeSummary(student, store.lib),
    [student, store.lib]
  );

  const filteredWeeklyVolumeSummary = useMemo(() => {
    const allWeeks = weeklyVolumeSummary.weeks || [];
    if (longTermRange === 'all' || allWeeks.length === 0) {
      return weeklyVolumeSummary;
    }
    const weekRefDates = allWeeks.map((w) => {
      const wkObj = student.weeks?.[w.weekIndex];
      return wkObj ? resolveWeekReferenceDate(student, wkObj, w.weekIndex) : '';
    });
    const validDates = weekRefDates.filter(Boolean).sort();
    if (validDates.length === 0) return weeklyVolumeSummary;

    const latestWkISO = validDates[validDates.length - 1];
    const [wy, wm] = latestWkISO.slice(0, 7).split('-').map(Number);
    const monthsBack = longTermRange === '3m' ? 2 : longTermRange === '6m' ? 5 : 11;
    const wkCutoff = new Date(Date.UTC(wy || 2026, (wm || 1) - 1 - monthsBack, 1))
      .toISOString()
      .slice(0, 10);

    const filteredWeeks = allWeeks.filter((_, idx) => {
      const ref = weekRefDates[idx];
      return !ref || ref >= wkCutoff;
    });
    const totalPrescribed = filteredWeeks.reduce((acc, w) => acc + w.prescribedVolumeKg, 0);
    const totalExecuted = filteredWeeks.reduce((acc, w) => acc + w.executedVolumeKg, 0);
    const adherencePct =
      totalPrescribed > 0
        ? Math.min(100, Math.round((totalExecuted / totalPrescribed) * 100))
        : 0;

    return {
      ...weeklyVolumeSummary,
      weeks: filteredWeeks,
      totalPrescribedVolumeKg: totalPrescribed,
      totalExecutedVolumeKg: totalExecuted,
      totalPrescribedTons: +(totalPrescribed / 1000).toFixed(2),
      totalExecutedTons: +(totalExecuted / 1000).toFixed(2),
      adherencePct,
    };
  }, [weeklyVolumeSummary, longTermRange, student]);

  const periodTrendVolume = useMemo(() => {
    const PT_MONTH_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const weeks = filteredWeeklyVolumeSummary.weeks || [];

    if (periodFilter === 'm' || periodFilter === 'y') {
      const bucketMap = new Map<string, { executedKg: number; prescribedKg: number }>();
      weeks.forEach((w) => {
        const wkObj = student.weeks?.[w.weekIndex];
        const refDate = wkObj ? resolveWeekReferenceDate(student, wkObj, w.weekIndex) : '';
        if (!refDate) return;
        const key = periodFilter === 'y' ? refDate.slice(0, 4) : refDate.slice(0, 7);
        const prev = bucketMap.get(key) || { executedKg: 0, prescribedKg: 0 };
        prev.executedKg += w.executedVolumeKg || 0;
        prev.prescribedKg += w.prescribedVolumeKg || 0;
        bucketMap.set(key, prev);
      });

      const sortedKeys = Array.from(bucketMap.keys()).sort();
      if (sortedKeys.length > 0) {
        return sortedKeys.map((k) => {
          const item = bucketMap.get(k)!;
          let label = k;
          if (periodFilter === 'm') {
            const [yr, mo] = k.split('-');
            const mIdx = Math.max(0, Math.min(11, Number(mo) - 1));
            label = `${PT_MONTH_SHORT[mIdx] || mo}/${(yr || '').slice(-2)}`;
          }
          return {
            weekLabel: label,
            phase: periodFilter === 'y' ? 'Anual' : 'Mensal',
            executedKg: Math.round(item.executedKg),
            prescribedKg: Math.round(item.prescribedKg),
            executedTons: +(item.executedKg / 1000).toFixed(2),
            prescribedTons: +(item.prescribedKg / 1000).toFixed(2),
          };
        });
      }
    }

    const scopedWeeks = longTermRange === 'all' ? weeks.slice(-16) : weeks;
    return scopedWeeks.map((w) => ({
      weekLabel: w.weekLabel || `Sem ${w.weekIndex + 1}`,
      phase: w.phase || 'Base',
      executedKg: w.executedVolumeKg || 0,
      prescribedKg: w.prescribedVolumeKg || 0,
      executedTons: w.executedTons || 0,
      prescribedTons: w.prescribedTons || 0,
    }));
  }, [filteredWeeklyVolumeSummary.weeks, periodFilter, longTermRange, student]);

  // Aggregation of unified performance sessions into period buckets (honoring longTermRange)
  const aggData = useMemo(() => {
    const PT_MONTH_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const map: Record<string, { e: Record<string, number>; v: number }> = {};

    rangeFilteredSessions.forEach((x) => {
      const dateObj = new Date(x.dateISO + 'T12:00:00');
      let key = x.dateISO.slice(0, 7); // monthly default
      if (periodFilter === 'w') key = getISOWeek(dateObj);
      if (periodFilter === 'y') key = x.dateISO.slice(0, 4);

      if (!map[key]) map[key] = { e: {}, v: 0 };
      map[key].e[x.liftName] = Math.max(map[key].e[x.liftName] || 0, x.e1rm);
      map[key].v += x.tonnageKg;
    });

    let keys = Object.keys(map).sort();
    if (longTermRange === 'all' && periodFilter === 'w') {
      keys = keys.slice(-24);
    }

    const labels = keys.map((k) => {
      if (periodFilter === 'w') return 'S' + k.slice(-2);
      if (periodFilter === 'm') {
        const [yr, mo] = k.split('-');
        const mIdx = Math.max(0, Math.min(11, Number(mo) - 1));
        return `${PT_MONTH_SHORT[mIdx] || mo}/${(yr || '').slice(-2)}`;
      }
      return k;
    });

    const series = LIFTS.map((L) => ({
      name: L,
      values: keys.map((k) => (map[k].e[L] ? Math.round(map[k].e[L]) : null)),
    }));

    const volumeValues = keys.map((k) => +(map[k].v / 1000).toFixed(2)); // Tons with decimals

    const baselines: Record<string, number | null> = {};
    series.forEach((s) => {
      const firstValid = s.values.find((v): v is number => v !== null && v > 0) ?? null;
      baselines[s.name] = firstValid;
    });

    const chartData = labels.map((label, idx) => {
      const item: Record<string, any> = { period: label };
      let totalCurrent = 0;
      let totalBase = 0;
      let hasAllBase = true;

      series.forEach((s) => {
        const val = s.values[idx];
        const base = baselines[s.name];
        item[s.name] = val;

        if (val !== null && base !== null && base > 0) {
          const gainKg = Math.round((val - base) * 10) / 10;
          const gainPct = Math.round(((val - base) / base) * 1000) / 10;
          item[`${s.name}_gainKg`] = gainKg;
          item[`${s.name}_gainPct`] = gainPct;
          totalCurrent += val;
          totalBase += base;
        } else {
          item[`${s.name}_gainKg`] = null;
          item[`${s.name}_gainPct`] = null;
          if (base === null) hasAllBase = false;
        }
      });

      item.Total_gainKg = hasAllBase && totalBase > 0 ? Math.round((totalCurrent - totalBase) * 10) / 10 : null;
      item.Total_gainPct = hasAllBase && totalBase > 0 ? Math.round(((totalCurrent - totalBase) / totalBase) * 1000) / 10 : null;
      item.volume = volumeValues[idx];
      return item;
    });

    return { labels, series, volumeValues, chartData, baselines };
  }, [rangeFilteredSessions, periodFilter, longTermRange]);

  // Build side-by-side comparison dataset across filtered exercise sessions
  const comparisonModel = useMemo(() => {
    const exercisePointsMap: Record<string, { date: string; val: number }[]> = {};

    rangeFilteredSessions.forEach((sess) => {
      if (!sess.liftName || !sess.dateISO || sess.e1rm <= 0) return;
      if (!exercisePointsMap[sess.liftName]) exercisePointsMap[sess.liftName] = [];
      exercisePointsMap[sess.liftName].push({
        date: sess.dateISO,
        val: Math.round(sess.e1rm * 10) / 10,
      });
    });

    const availableExercises = Object.keys(exercisePointsMap).sort((a, b) => {
      const idxA = LIFTS.indexOf(a as any);
      const idxB = LIFTS.indexOf(b as any);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b);
    });

    const bucketOf = (dateStr: string) => {
      if (periodFilter === 'w') return getISOWeek(new Date(dateStr + 'T12:00:00'));
      if (periodFilter === 'y') return dateStr.slice(0, 4);
      return dateStr.slice(0, 7);
    };

    const formatBucket = (k: string) => {
      if (periodFilter === 'w') return 'S' + k.slice(-2);
      if (periodFilter === 'm') return k.slice(5) + '/' + k.slice(2, 4);
      return k;
    };

    const buildSeriesMap = (exName: string) => {
      const m: Record<string, number> = {};
      (exercisePointsMap[exName] || []).forEach((pt) => {
        const bk = bucketOf(pt.date);
        m[bk] = Math.max(m[bk] || 0, pt.val);
      });
      return m;
    };

    const mapA = buildSeriesMap(compareExA);
    const mapB = buildSeriesMap(compareExB);

    let keys = Array.from(new Set([...Object.keys(mapA), ...Object.keys(mapB)])).sort();
    if (periodFilter !== 'y') keys = keys.slice(-12);

    const valsA = keys.map((k) => mapA[k] ?? null);
    const valsB = keys.map((k) => mapB[k] ?? null);
    const baseA = valsA.find((v): v is number => v !== null && v > 0) ?? null;
    const baseB = valsB.find((v): v is number => v !== null && v > 0) ?? null;

    const chartData = keys.map((k, idx) => {
      const a = valsA[idx];
      const b = valsB[idx];
      return {
        period: formatBucket(k),
        exA: a,
        exB: b,
        exA_pct:
          a !== null && baseA !== null && baseA > 0
            ? Math.round(((a - baseA) / baseA) * 1000) / 10
            : null,
        exB_pct:
          b !== null && baseB !== null && baseB > 0
            ? Math.round(((b - baseB) / baseB) * 1000) / 10
            : null,
      };
    });

    const validA = valsA.filter((v): v is number => v !== null);
    const validB = valsB.filter((v): v is number => v !== null);
    const latestA = validA.length > 0 ? validA[validA.length - 1] : null;
    const latestB = validB.length > 0 ? validB[validB.length - 1] : null;

    return {
      availableExercises,
      chartData,
      baseA,
      baseB,
      latestA,
      latestB,
      deltaAKg: latestA !== null && baseA !== null ? Math.round((latestA - baseA) * 10) / 10 : null,
      deltaBKg: latestB !== null && baseB !== null ? Math.round((latestB - baseB) * 10) / 10 : null,
      deltaAPct:
        latestA !== null && baseA !== null && baseA > 0
          ? Math.round(((latestA - baseA) / baseA) * 1000) / 10
          : null,
      deltaBPct:
        latestB !== null && baseB !== null && baseB > 0
          ? Math.round(((latestB - baseB) / baseB) * 1000) / 10
          : null,
    };
  }, [rangeFilteredSessions, periodFilter, compareExA, compareExB]);

  // Last 4 weeks main lifts volume summary (séries x repetições x carga)
  const mainLiftsVolumeLast4Weeks = useMemo(() => {
    const mainLiftNames = ['Agachamento', 'Supino', 'Terra'];
    const now = new Date();
    const fourWeeksAgo = new Date(now.getTime() - 28 * 24 * 60 * 60 * 1000);
    const fourWeeksAgoStr = iso(fourWeeksAgo);

    const recentMainLiftSessions = unifiedSessions.filter(
      (sess) =>
        sess.source !== 'assessment' &&
        mainLiftNames.some((l) => sess.liftName.toLowerCase().includes(l.toLowerCase())) &&
        sess.dateISO >= fourWeeksAgoStr
    );

    let totalVolumeKg = 0;
    let totalSets = 0;
    let totalReps = 0;
    const weeklyMap: Record<string, { volumeKg: number; sets: number; reps: number }> = {};

    recentMainLiftSessions.forEach((sess) => {
      const vol = sess.tonnageKg || sess.weight * sess.reps * (sess.sets || 1);
      totalVolumeKg += vol;
      totalSets += sess.sets || 1;
      totalReps += (sess.reps || 1) * (sess.sets || 1);

      const dt = new Date(sess.dateISO + 'T12:00:00');
      const weekKey = getISOWeek(dt);
      if (!weeklyMap[weekKey]) {
        weeklyMap[weekKey] = { volumeKg: 0, sets: 0, reps: 0 };
      }
      weeklyMap[weekKey].volumeKg += vol;
      weeklyMap[weekKey].sets += sess.sets || 1;
      weeklyMap[weekKey].reps += (sess.reps || 1) * (sess.sets || 1);
    });

    const sortedWeeks = Object.entries(weeklyMap)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-4);

    const weeksData = sortedWeeks.map(([wk, data]) => ({
      week: wk,
      label: 'S' + wk.slice(-2),
      volumeKg: Math.round(data.volumeKg),
      volumeTons: +(data.volumeKg / 1000).toFixed(2),
      sets: data.sets,
      reps: data.reps,
    }));

    let trendPct = 0;
    if (weeksData.length >= 2) {
      const firstVol = weeksData[0].volumeKg;
      const lastVol = weeksData[weeksData.length - 1].volumeKg;
      if (firstVol > 0) {
        trendPct = Math.round(((lastVol - firstVol) / firstVol) * 1000) / 10;
      }
    }

    return {
      totalVolumeKg: Math.round(totalVolumeKg),
      totalVolumeTons: +(totalVolumeKg / 1000).toFixed(2),
      totalSets,
      totalReps,
      weeksData,
      trendPct,
      sessionsCount: recentMainLiftSessions.length,
    };
  }, [unifiedSessions]);

  useEffect(() => {
    const list = comparisonModel.availableExercises;
    if (list.length === 0) return;
    if (!list.includes(compareExA)) {
      setCompareExA(list[0]);
    }
    if (!list.includes(compareExB)) {
      setCompareExB(list[1] || list[0]);
    }
  }, [comparisonModel.availableExercises, compareExA, compareExB]);

  // Sorted bodyweight history for table & current bodyweight readout
  const bwLogsList = [...(student.bwLogs || [])].sort((a, b) => (a.d < b.d ? -1 : 1));
  const currentBw = bwLogsList.length > 0 ? bwLogsList[bwLogsList.length - 1].bw : student.bw || 0;

  // PDF Export Handler (exports structured progress tables + all evolution charts)
  const handleExportPDF = async () => {
    if (isGeneratingPDF) return;
    setIsGeneratingPDF(true);

    try {
      if (evolTab !== 'graficos') {
        await new Promise<void>((resolve) => {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              window.setTimeout(resolve, 350);
            });
          });
        });
      }

      const basePeriodLabel =
        periodFilter === 'w' ? 'Semanal' : periodFilter === 'y' ? 'Anual' : 'Mensal';
      const periodLabel = `${basePeriodLabel} · ${rangeWindowLabel}`;

      const result = await exportStrengthEvolutionPDF({
        store,
        student,
        chartsContainer: reportRef.current,
        periodLabel,
        currentBw,
        unifiedSessions: rangeFilteredSessions,
        weeklyVolumeSummary: filteredWeeklyVolumeSummary,
        prItems: prModel.orderedList,
        aggSeries: aggData.series,
        latestRmByLift,
      });

      if (result.method !== 'cancelled') {
        appToast(
          result.method === 'shared'
            ? 'PDF de gráficos e tabelas pronto para salvar ou compartilhar!'
            : 'PDF de evolução (gráficos e tabelas) exportado com sucesso!',
          'success'
        );
      }
    } catch (err) {
      console.error('Failed generating PDF:', err);
      appToast('Erro ao gerar relatório PDF.', 'error');
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  // Personal Records Summary PDF Handler (pure jsPDF vector summary)
  const handleExportRecordsPDF = async () => {
    if (isGeneratingRecordsPDF) return;
    setIsGeneratingRecordsPDF(true);

    try {
      const result = await exportPersonalRecordsPDF({
        store,
        student,
        currentBw,
        prItems: prModel.orderedList,
        latestRmByLift,
      });

      if (result.method !== 'cancelled') {
        appToast(
          result.method === 'shared'
            ? 'PDF de recordes pronto para salvar ou compartilhar!'
            : 'Resumo em PDF dos recordes baixado com sucesso!',
          'success'
        );
      }
    } catch (err) {
      console.error('Failed generating Personal Records PDF:', err);
      appToast('Erro ao gerar PDF dos recordes.', 'error');
    } finally {
      setIsGeneratingRecordsPDF(false);
    }
  };

  // Handlers for Load Logs
  const handleAddLog = (e: React.FormEvent) => {
    e.preventDefault();
    const k = parseFloat(logWeight);
    const r = parseInt(logReps);

    if (!k || !r || k <= 0 || r <= 0) return;

    const committed = updateStudentInStore(student.id, (s) => {
      const newLogs = [...(s.logs || []), { d: logDate, l: logLift, k, r }];
      newLogs.sort((a, b) => (a.d < b.d ? -1 : 1));
      s.logs = newLogs;
      s.rm = s.rm || {};
      s.rm[logLift] = Math.max(s.rm[logLift] || 0, Math.round(e1(k, r)));
    });
    onUpdateStore(committed);

    setLogWeight('');
    setLogReps('');
  };

  const findMatchingLogIndex = (
    logs: Student['logs'] | undefined,
    target: { d: string; l: string; k: number; r: number },
    fallbackIdx: number
  ) => {
    const list = logs || [];
    if (
      fallbackIdx >= 0 &&
      fallbackIdx < list.length &&
      list[fallbackIdx].d === target.d &&
      list[fallbackIdx].l === target.l &&
      list[fallbackIdx].k === target.k &&
      list[fallbackIdx].r === target.r
    ) {
      return fallbackIdx;
    }
    return list.findIndex(
      (item) =>
        item.d === target.d &&
        item.l === target.l &&
        item.k === target.k &&
        item.r === target.r
    );
  };

  const handleDeleteLog = async (index: number) => {
    const targetLog = (student.logs || [])[index];
    if (!targetLog) return;
    if (
      await appConfirm('Deseja excluir este registro de carga?', {
        title: 'Excluir Registro',
        confirmLabel: 'Excluir',
        danger: true,
      })
    ) {
      const committed = updateStudentInStore(student.id, (s) => {
        const newLogs = [...(s.logs || [])];
        const targetIdx = findMatchingLogIndex(newLogs, targetLog, index);
        if (targetIdx < 0 || targetIdx >= newLogs.length) return;
        newLogs.splice(targetIdx, 1);
        s.logs = newLogs;
      });
      onUpdateStore(committed);
    }
  };

  const handleEditLog = async (index: number) => {
    const log = (student.logs || [])[index];
    if (!log) return;
    const values = await appPrompt({
      title: `Editar Registro · ${log.l}`,
      subtitle: `Data: ${formatDateBR(log.d)}`,
      confirmLabel: 'Salvar',
      fields: [
        {
          key: 'k',
          label: 'Nova Carga (kg)',
          defaultValue: String(log.k),
          type: 'number',
          step: '0.5',
          min: '1',
        },
        {
          key: 'r',
          label: 'Novas Repetições',
          defaultValue: String(log.r),
          type: 'number',
          step: '1',
          min: '1',
        },
      ],
    });
    if (!values) return;

    const parsedK = parseFloat(values.k);
    const parsedR = parseInt(values.r, 10);
    const k = Number.isFinite(parsedK) && parsedK > 0 ? parsedK : log.k;
    const r = Number.isFinite(parsedR) && parsedR > 0 ? parsedR : log.r;

    const committed = updateStudentInStore(student.id, (s) => {
      const newLogs = [...(s.logs || [])];
      const targetIdx = findMatchingLogIndex(newLogs, log, index);
      if (targetIdx < 0 || targetIdx >= newLogs.length) return;
      newLogs[targetIdx] = { ...newLogs[targetIdx], k, r };
      s.logs = newLogs;
      s.rm = s.rm || {};
      s.rm[log.l] = Math.max(s.rm[log.l] || 0, Math.round(e1(k, r)));
    });
    onUpdateStore(committed);
    appToast('Registro de carga atualizado.', 'success');
  };

  // Handlers for Bodyweight Logs
  const handleAddBwLog = (e: React.FormEvent) => {
    e.preventDefault();
    const w = parseFloat(bwWeight);
    if (!w || w <= 0) return;

    const committed = updateStudentInStore(student.id, (s) => {
      const logs = [...(s.bwLogs || [])];
      const existingIdx = logs.findIndex((item) => item.d === bwDate);
      if (existingIdx >= 0) {
        logs[existingIdx].bw = w;
      } else {
        logs.push({ d: bwDate, bw: w });
      }
      logs.sort((a, b) => (a.d < b.d ? -1 : 1));
      s.bw = logs[logs.length - 1]?.bw || w;
      s.bwLogs = logs;
    });
    onUpdateStore(committed);

    setBwWeight('');
  };

  const handleDeleteBwLog = async (dateStr: string) => {
    if (
      await appConfirm('Deseja excluir esta medição de peso corporal?', {
        title: 'Excluir Medição',
        confirmLabel: 'Excluir',
        danger: true,
      })
    ) {
      const committed = updateStudentInStore(student.id, (s) => {
        const logs = [...(s.bwLogs || [])]
          .filter((entry) => entry.d !== dateStr)
          .sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
        s.bw = logs.length > 0 ? logs[logs.length - 1].bw : s.bw;
        s.bwLogs = logs;
      });
      onUpdateStore(committed);
    }
  };

  return (
    <div className="space-y-3.5 sm:space-y-6 animate-fade-in">
      {/* Top Header Bar & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
        {/* Student Selector (Coach mode) */}
        {!readOnly ? (
          <div className="flex-1 min-w-0 max-w-full overflow-hidden flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 bg-[#211312] border border-[#3b1b18] p-3 rounded-xl">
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
                  {s.name} ({s.mod})
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="text-[#d9ac3c] font-cinzel text-lg font-bold truncate">
            Relatório de {student.name}
          </div>
        )}

        {/* Action Buttons: Weekly Report, Records PDF & Full Charts PDF */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5">
          <button
            type="button"
            onClick={() => setIsWeeklyReportModalOpen(true)}
            className="min-h-[42px] px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center justify-center gap-1.5 sm:gap-2 shadow-md transition-all flex-none cursor-pointer"
            title="Gerar Relatório Semanal compilando recordes pessoais batidos, variações de carga e volume semanal"
          >
            <Award className="w-4 h-4 shrink-0" />
            <span className="truncate">Relatório Semanal</span>
          </button>

          <button
            type="button"
            onClick={handleExportRecordsPDF}
            disabled={isGeneratingRecordsPDF}
            className="min-h-[42px] px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 hover:border-[#d9ac3c] hover:bg-[#2a1715] text-[#f5d478] font-bold text-xs flex items-center justify-center gap-1.5 sm:gap-2 shadow-md disabled:opacity-50 transition-all flex-none cursor-pointer"
            title="Gerar e baixar resumo em PDF com todos os recordes pessoais (PRs e 1RMs) do aluno"
          >
            {isGeneratingRecordsPDF ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-[#d9ac3c] shrink-0" />
                <span className="truncate">Gerando...</span>
              </>
            ) : (
              <>
                <Medal className="w-4 h-4 text-[#d9ac3c] shrink-0" />
                <span className="truncate sm:hidden">Recordes (PDF)</span>
                <span className="truncate hidden sm:inline">Resumo de Recordes (PDF)</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleExportPDF}
            disabled={isGeneratingPDF}
            className="col-span-2 sm:col-span-1 min-h-[42px] px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 hover:border-[#d9ac3c] hover:bg-[#2a1715] text-[#f2e8d2] font-bold text-xs flex items-center justify-center gap-1.5 sm:gap-2 shadow-md disabled:opacity-50 transition-all flex-none cursor-pointer"
            title="Exportar gráficos de evolução e tabelas de progresso do aluno para PDF"
          >
            {isGeneratingPDF ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-[#d9ac3c] shrink-0" />
                <span className="truncate">Gerando PDF...</span>
              </>
            ) : (
              <>
                <FileDown className="w-4 h-4 text-[#d9ac3c] shrink-0" />
                <span className="truncate sm:hidden">Gráficos e Tabelas (PDF)</span>
                <span className="truncate hidden sm:inline">Exportar Gráficos e Tabelas (PDF)</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Navigation Tabs + Period Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="p-1.5 rounded-2xl bg-[#110909] border border-[#3b1b18] grid grid-cols-3 gap-1.5 flex-1">
          <button
            type="button"
            onClick={() => setEvolTab('graficos')}
            className={`min-h-[46px] px-1.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition-all cursor-pointer ${
              evolTab === 'graficos'
                ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] shadow-md'
                : 'bg-[#170c0b] text-[#ab9a86] border border-[#3b1b18]/80 hover:text-[#f2e8d2]'
            }`}
          >
            <LineChartIcon className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              <span className="sm:hidden">Gráficos</span>
              <span className="hidden sm:inline">Resumo & Gráficos</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setEvolTab('metas')}
            className={`min-h-[46px] px-1.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition-all cursor-pointer ${
              evolTab === 'metas'
                ? 'bg-[#281b0c] text-[#fbbf24] border border-[#f59e0b]/70 shadow-md'
                : 'bg-[#170c0b] text-[#ab9a86] border border-[#3b1b18]/80 hover:text-[#f2e8d2]'
            }`}
          >
            <Medal className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              <span className="sm:hidden">Metas & PRs</span>
              <span className="hidden sm:inline">Metas, PRs & Rankings</span>
            </span>
            {prModel.prCount > 0 && (
              <span
                className={`hidden sm:inline-block px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums shrink-0 ${
                  evolTab === 'metas' ? 'bg-[#f59e0b]/25 text-[#fde68a]' : 'bg-[#211312] text-[#fbbf24]'
                }`}
              >
                {prModel.prCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setEvolTab('registros')}
            className={`min-h-[46px] px-1.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition-all cursor-pointer ${
              evolTab === 'registros'
                ? 'bg-[#0e2118] text-[#34d399] border border-[#34d399]/70 shadow-md'
                : 'bg-[#170c0b] text-[#ab9a86] border border-[#3b1b18]/80 hover:text-[#f2e8d2]'
            }`}
          >
            <Dumbbell className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              <span className="sm:hidden">Registros</span>
              <span className="hidden sm:inline">Registrar & Histórico</span>
            </span>
          </button>
        </div>

        {/* Period & Month Range Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          <div className="flex gap-1 p-1 rounded-xl bg-[#110909] border border-[#3b1b18]">
            {(
              [
                ['w', 'Semanal'],
                ['m', 'Mensal'],
                ['y', 'Anual'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPeriodFilter(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  periodFilter === key
                    ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] shadow'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div
            className="flex items-center gap-1 p-1 rounded-xl bg-[#110909] border border-[#d9ac3c]/40"
            title="Filtrar janela de meses para gráficos de Volume e Recordes (1RM)"
          >
            <span className="hidden sm:inline-flex items-center gap-1 px-2 text-[11px] font-semibold text-[#ab9a86]">
              <Calendar className="w-3.5 h-3.5 text-[#d9ac3c]" />
              <span>Janela:</span>
            </span>
            {(
              [
                ['3m', '3 Meses'],
                ['6m', '6 Meses'],
                ['1y', '1 Ano'],
                ['all', 'Tudo'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setLongTermRange(key)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap tabular-nums ${
                  longTermRange === key
                    ? 'bg-[#d9ac3c] text-black shadow'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Printable Report Wrapper Container (Tab 1: Resumo & Gráficos) */}
      <div
        ref={reportRef}
        className={`${
          evolTab === 'graficos'
            ? 'block'
            : isGeneratingPDF
            ? 'fixed -left-[99999px] top-0 w-[1100px] block pointer-events-none'
            : 'hidden'
        } space-y-5 p-2 rounded-2xl bg-[#080505]`}
      >
        {/* PDF Header Card */}
        <div className="card-viking p-4 sm:p-5 border-[#d9ac3c] flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-cinzel text-lg sm:text-xl font-bold text-[#d9ac3c]">
              {store.name} · Relatório de Evolução
            </h2>
            <p className="text-xs text-[#ab9a86] mt-0.5">
              Atleta: <strong className="text-[#f2e8d2]">{student.name}</strong> ({student.mod}) · Emitido em {formatDateBR(iso(new Date()))}
            </p>
          </div>
          <div className="text-left sm:text-right text-xs shrink-0">
            <span className="text-[#ab9a86] block">Peso Corporal Atual:</span>
            <button
              type="button"
              onClick={() => {
                document.getElementById('bodyweight-trend-chart')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }}
              className="text-[#34d399] hover:underline text-base font-bold inline-flex items-center gap-1 cursor-pointer"
              title="Ir para o gráfico de tendências de peso corporal"
            >
              <span>{currentBw} kg</span>
              <TrendingUp className="w-3.5 h-3.5 text-[#34d399]" />
            </button>
          </div>
        </div>

        {/* Stat Cards for Main Lifts */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {aggData.series.map((s) => {
            const valid = s.values.filter((v): v is number => v !== null);
            const current = valid.length ? valid[valid.length - 1] : student.rm[s.name] || 0;
            const diff = valid.length > 1 ? current - valid[0] : 0;
            const target = student.rmTargets?.[s.name] ?? student.rmGoals?.[s.name]?.target ?? 0;
            const pctTarget = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
            const prInfo = prModel.byExercise[s.name];
            const hasPR = Boolean(prInfo?.hasSurpassedPrevious);

            return (
              <div
                key={s.name}
                className={`card-viking p-4 space-y-1.5 transition-all ${
                  hasPR
                    ? 'border-[#d9ac3c]/80 bg-gradient-to-br from-[#231710] via-[#180f0e] to-[#120b0b] shadow-[0_0_24px_rgba(217,172,60,0.14)]'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs text-[#ab9a86] uppercase tracking-wider">
                    {s.name} e1RM
                  </span>
                  <div className="flex items-center gap-1.5">
                    {hasPR && prInfo && (
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-[#e8c056]/25 to-[#b88a22]/25 border border-[#d9ac3c] text-[#f5d478] text-[10px] font-bold uppercase tracking-wider shadow-sm"
                        title={`Carga atual (${prInfo.latestWeight} kg) superou o registro anterior (${prInfo.previousWeight} kg)`}
                      >
                        <Medal className="w-3 h-3 text-[#e8c056] shrink-0" />
                        <span>
                          {prInfo.isAllTimePR ? 'Personal Record' : 'Superou Anterior'}
                          {prInfo.deltaWeightKg !== null ? ` +${prInfo.deltaWeightKg}kg` : ''}
                        </span>
                      </span>
                    )}
                    {target > 0 && (
                      <span className="text-[11px] font-mono tabular-nums text-[#d9ac3c] inline-flex items-center gap-1">
                        <Target className="w-3 h-3" /> Meta: {target} kg
                      </span>
                    )}
                  </div>
                </div>
                <b className="font-cinzel text-2xl font-bold text-[#d9ac3c] block tabular-nums">
                  {current ? `${current} kg` : '—'}
                </b>
                <div className="flex items-center justify-between text-xs gap-2">
                  <span
                    className={`font-semibold tabular-nums ${
                      diff >= 0 ? 'text-emerald-400' : 'text-[#c0261c]'
                    }`}
                  >
                    {diff >= 0 ? '▲ +' : '▼ -'}{Math.abs(diff)} kg no período
                  </span>
                  {target > 0 && (
                    <span className="text-[11px] text-[#ab9a86] font-mono tabular-nums">
                      {pctTarget}% da meta
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Resumo de Progresso Mensal (Média de Carga e Volume vs Mês Anterior) */}
        <MonthlyProgressSummaryCard sessions={unifiedSessions} />

        {/* Resumo de Volume dos Levantamentos Principais (Últimas 4 Semanas) */}
        <div className="card-viking p-5 space-y-4 border-[#d9ac3c]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2.5 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40">
                <Dumbbell className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
                  Volume dos Levantamentos Principais (Últimas 4 Semanas)
                </h3>
                <p className="text-xs text-[#ab9a86]">
                  Soma de séries × repetições × carga (Agachamento, Supino e Terra) para identificar tendências de progressão
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {mainLiftsVolumeLast4Weeks.trendPct !== 0 && (
                <span
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold tabular-nums border ${
                    mainLiftsVolumeLast4Weeks.trendPct >= 0
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                      : 'bg-[#c0261c]/15 text-[#f87171] border-[#c0261c]/30'
                  }`}
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>
                    {mainLiftsVolumeLast4Weeks.trendPct >= 0 ? '+' : ''}
                    {mainLiftsVolumeLast4Weeks.trendPct}% tendência
                  </span>
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-1">
              <span className="text-[11px] text-[#ab9a86] block uppercase tracking-wider">Volume Total</span>
              <strong className="font-cinzel text-xl sm:text-2xl font-bold text-[#d9ac3c] block tabular-nums">
                {mainLiftsVolumeLast4Weeks.totalVolumeTons} t
              </strong>
              <span className="text-[11px] text-[#ab9a86] tabular-nums">
                ({mainLiftsVolumeLast4Weeks.totalVolumeKg.toLocaleString('pt-BR')} kg)
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-1">
              <span className="text-[11px] text-[#ab9a86] block uppercase tracking-wider">Séries Executadas</span>
              <strong className="font-cinzel text-xl sm:text-2xl font-bold text-[#f2e8d2] block tabular-nums">
                {mainLiftsVolumeLast4Weeks.totalSets}
              </strong>
              <span className="text-[11px] text-[#ab9a86] tabular-nums">
                nos lifts principais
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-1">
              <span className="text-[11px] text-[#ab9a86] block uppercase tracking-wider">Repetições Totais</span>
              <strong className="font-cinzel text-xl sm:text-2xl font-bold text-[#f2e8d2] block tabular-nums">
                {mainLiftsVolumeLast4Weeks.totalReps}
              </strong>
              <span className="text-[11px] text-[#ab9a86] tabular-nums">
                acumuladas
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-1">
              <span className="text-[11px] text-[#ab9a86] block uppercase tracking-wider">Sessões Registradas</span>
              <strong className="font-cinzel text-xl sm:text-2xl font-bold text-[#34d399] block tabular-nums">
                {mainLiftsVolumeLast4Weeks.sessionsCount}
              </strong>
              <span className="text-[11px] text-[#ab9a86] tabular-nums">
                nos últimos 28 dias
              </span>
            </div>
          </div>

          {mainLiftsVolumeLast4Weeks.weeksData.length > 0 && (
            <div className="space-y-2 pt-1 border-t border-[#3b1b18]">
              <span className="text-xs font-bold text-[#ab9a86] uppercase tracking-wider block">
                Progresso Semanal (Últimas 4 Semanas)
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {mainLiftsVolumeLast4Weeks.weeksData.map((w) => {
                  const maxVol = Math.max(
                    ...mainLiftsVolumeLast4Weeks.weeksData.map((x) => x.volumeKg),
                    1
                  );
                  const fillPct = Math.round((w.volumeKg / maxVol) * 100);
                  return (
                    <div
                      key={w.week}
                      className="p-3 rounded-xl bg-[#211312] border border-[#3b1b18] space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#f2e8d2]">{w.label}</span>
                        <span className="text-[#d9ac3c] font-bold tabular-nums">
                          {w.volumeTons} t
                        </span>
                      </div>
                      <div className="w-full h-2 bg-[#150c0c] rounded-full overflow-hidden border border-[#3b1b18]">
                        <div
                          className="h-full bg-gradient-to-r from-[#e8c056] to-[#b88a22] rounded-full transition-all"
                          style={{ width: `${Math.max(6, fillPct)}%` }}
                        />
                      </div>
                      <span className="text-[10px] text-[#ab9a86] block tabular-nums">
                        {w.sets} séries · {w.reps} reps
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Comparative Grouped Bar Chart - Weekly/Monthly Volume (Sets x Reps x Load) for Squat, Bench, Deadlift */}
        <div data-pdf-chart-card="true">
          <WeeklySbdVolumeBarChart
            student={student}
            lib={store.lib}
            onLogFirstLoad={handleJumpToLoadLogger}
            monthsRange={longTermRange}
          />
        </div>

        {/* Interactive Recharts Line Chart - Last 12 Weeks SBD Load Progression */}
        <div data-pdf-chart-card="true">
          <Last12WeeksLoadChart
            student={student}
            lib={store.lib}
            onLogFirstLoad={handleJumpToLoadLogger}
          />
        </div>

        {/* Interactive Recharts RM History Line Chart (All Lifts Chronological) */}
        <div data-pdf-chart-card="true">
          <RmHistoryChart
            student={student}
            lib={store.lib}
            onLogFirstLoad={handleJumpToLoadLogger}
            externalRangeFilter={longTermRange === '3m' ? '90d' : longTermRange}
          />
        </div>

        {/* Recharts Scatter Chart - Load vs RPE Correlation */}
        <div data-pdf-chart-card="true">
          <WeightRpeScatterChart student={student} lib={store.lib} />
        </div>

        {/* Recharts Line Chart - RPE Trend & Fatigue Peaks over Last 8 Weeks */}
        <div data-pdf-chart-card="true">
          <RpeTrendSection student={student} lib={store.lib} />
        </div>

        {/* Recharts Line Chart Card - Strength Evolution (Absolute 1RM + Target Line) */}
        <div data-pdf-chart-card="true" className="card-viking p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
                <LineChartIcon className="w-5 h-5 text-[#d9ac3c]" />
                <span>Evolução de 1RM ao Longo do Tempo</span>
              </h3>
              <span className="text-xs text-[#ab9a86]">
                Curva de força máxima estimada (kg) — selecione um exercício para exibir a linha da meta de RM
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
              {(['all', 'Agachamento', 'Supino', 'Terra'] as const).map((liftKey) => (
                <button
                  key={liftKey}
                  type="button"
                  onClick={() => setFocusedLift(liftKey)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    focusedLift === liftKey
                      ? 'bg-[#d9ac3c] text-black'
                      : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                  }`}
                >
                  {liftKey === 'all' ? 'Todos' : liftKey}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-1">
            {aggData.chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={320}>
                <LineChart data={aggData.chartData} margin={{ top: 14, right: 16, left: -8, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" />
                  <XAxis dataKey="period" stroke="#ab9a86" fontSize={11} tickLine={false} minTickGap={14} />
                  <YAxis
                    stroke="#ab9a86"
                    fontSize={11}
                    tickLine={false}
                    width={52}
                    domain={['auto', 'auto']}
                    unit="kg"
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#150c0c',
                      borderColor: '#d9ac3c',
                      borderRadius: '12px',
                      color: '#f2e8d2',
                      fontSize: '12px',
                      fontWeight: 'bold',
                    }}
                    itemStyle={{ color: '#f2e8d2' }}
                    formatter={(value: any, name: any) => [`${value} kg`, `${name} e1RM`]}
                  />
                  <Legend wrapperStyle={{ paddingTop: '10px', fontSize: '12px', fontWeight: 'bold' }} />
                  {focusedLift !== 'all' &&
                    Number(student.rmTargets?.[focusedLift] ?? student.rmGoals?.[focusedLift]?.target) > 0 && (
                      <ReferenceLine
                        y={Number(student.rmTargets?.[focusedLift] ?? student.rmGoals?.[focusedLift]?.target)}
                        stroke="#34d399"
                        strokeDasharray="6 4"
                        strokeWidth={2}
                        label={{
                          value: `Meta ${focusedLift}: ${student.rmTargets?.[focusedLift] ?? student.rmGoals?.[focusedLift]?.target}kg`,
                          position: 'insideTopRight',
                          fill: '#34d399',
                          fontSize: 11,
                          fontWeight: 'bold',
                        }}
                      />
                    )}
                  {(focusedLift === 'all' || focusedLift === 'Agachamento') && (
                    <Line
                      type="monotone"
                      dataKey="Agachamento"
                      name="Agachamento"
                      stroke="#d9ac3c"
                      strokeWidth={3}
                      dot={{ fill: '#d9ac3c', r: aggData.chartData.length <= 2 ? 5 : 4 }}
                      activeDot={{ r: 7 }}
                      connectNulls
                      isAnimationActive={false}
                    />
                  )}
                  {(focusedLift === 'all' || focusedLift === 'Supino') && (
                    <Line
                      type="monotone"
                      dataKey="Supino"
                      name="Supino"
                      stroke="#c0261c"
                      strokeWidth={3}
                      dot={{ fill: '#c0261c', r: aggData.chartData.length <= 2 ? 5 : 4 }}
                      activeDot={{ r: 7 }}
                      connectNulls
                      isAnimationActive={false}
                    />
                  )}
                  {(focusedLift === 'all' || focusedLift === 'Terra') && (
                    <Line
                      type="monotone"
                      dataKey="Terra"
                      name="Terra"
                      stroke="#6fa8bf"
                      strokeWidth={3}
                      dot={{ fill: '#6fa8bf', r: aggData.chartData.length <= 2 ? 5 : 4 }}
                      activeDot={{ r: 7 }}
                      connectNulls
                      isAnimationActive={false}
                    />
                  )}
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="p-8 text-center text-[#ab9a86] bg-[#211312] rounded-xl border border-[#3b1b18]">
                Nenhum registro de carga no período selecionado.
              </div>
            )}
          </div>
        </div>

        {/* Recharts Line Chart Card - Cumulative Load Gain Curve (RM Progression Delta) */}
        <div data-pdf-chart-card="true" className="card-viking p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-emerald-400" />
                <span>Curva de Ganho de Carga das RMs</span>
              </h3>
              <span className="text-xs text-[#ab9a86]">
                Evolução acumulada desde o início do período selecionado ({gainMode === 'kg' ? 'ganho líquido em kg' : 'ganho percentual %'})
              </span>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
              <button
                type="button"
                onClick={() => setGainMode('kg')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  gainMode === 'kg'
                    ? 'bg-[#d9ac3c] text-black'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                Ganho (+kg)
              </button>
              <button
                type="button"
                onClick={() => setGainMode('pct')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  gainMode === 'pct'
                    ? 'bg-[#d9ac3c] text-black'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                Ganho (+%)
              </button>
            </div>
          </div>

          {/* Summary Gain Row */}
          {aggData.chartData.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              {(['Agachamento', 'Supino', 'Terra', 'Total'] as const).map((key) => {
                const lastPoint = aggData.chartData[aggData.chartData.length - 1];
                const val =
                  gainMode === 'kg'
                    ? lastPoint?.[`${key}_gainKg`]
                    : lastPoint?.[`${key}_gainPct`];
                const colorText =
                  key === 'Agachamento'
                    ? 'text-[#d9ac3c]'
                    : key === 'Supino'
                    ? 'text-[#f87171]'
                    : key === 'Terra'
                    ? 'text-[#6fa8bf]'
                    : 'text-emerald-400';

                return (
                  <div
                    key={key}
                    className="p-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] flex items-center justify-between"
                  >
                    <span className="text-[#ab9a86] font-medium">
                      {key === 'Total' ? 'Total SBD' : key}
                    </span>
                    <strong className={`font-mono tabular-nums font-bold ${colorText}`}>
                      {val !== null && val !== undefined
                        ? `${val >= 0 ? '+' : ''}${val}${gainMode === 'kg' ? ' kg' : '%'}`
                        : '—'}
                    </strong>
                  </div>
                );
              })}
            </div>
          )}

          <div className="pt-1">
            {aggData.chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={aggData.chartData} margin={{ top: 10, right: 16, left: -8, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" />
                  <XAxis dataKey="period" stroke="#ab9a86" fontSize={11} tickLine={false} minTickGap={14} />
                  <YAxis
                    stroke="#ab9a86"
                    fontSize={11}
                    tickLine={false}
                    width={56}
                    domain={['auto', 'auto']}
                    tickFormatter={(v) =>
                      `${Math.round(Number(v) * 10) / 10}${gainMode === 'kg' ? ' kg' : '%'}`
                    }
                  />
                  <ReferenceLine y={0} stroke="#57463e" strokeDasharray="4 4" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#150c0c',
                      borderColor: '#34d399',
                      borderRadius: '12px',
                      color: '#f2e8d2',
                      fontSize: '12px',
                      fontWeight: 'bold',
                    }}
                    itemStyle={{ color: '#f2e8d2' }}
                    formatter={(value: any, name: any) => {
                      const num = Number(value);
                      const prefix = num >= 0 ? '+' : '';
                      return [`${prefix}${num} ${gainMode === 'kg' ? 'kg' : '%'}`, name];
                    }}
                  />
                  <Legend wrapperStyle={{ paddingTop: '10px', fontSize: '12px', fontWeight: 'bold' }} />
                  <Line
                    type="monotone"
                    dataKey={gainMode === 'kg' ? 'Agachamento_gainKg' : 'Agachamento_gainPct'}
                    name="Agachamento"
                    stroke="#d9ac3c"
                    strokeWidth={2.5}
                    dot={{ fill: '#d9ac3c', r: 3.5 }}
                    activeDot={{ r: 6.5 }}
                    connectNulls
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey={gainMode === 'kg' ? 'Supino_gainKg' : 'Supino_gainPct'}
                    name="Supino"
                    stroke="#c0261c"
                    strokeWidth={2.5}
                    dot={{ fill: '#c0261c', r: 3.5 }}
                    activeDot={{ r: 6.5 }}
                    connectNulls
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey={gainMode === 'kg' ? 'Terra_gainKg' : 'Terra_gainPct'}
                    name="Terra"
                    stroke="#6fa8bf"
                    strokeWidth={2.5}
                    dot={{ fill: '#6fa8bf', r: 3.5 }}
                    activeDot={{ r: 6.5 }}
                    connectNulls
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey={gainMode === 'kg' ? 'Total_gainKg' : 'Total_gainPct'}
                    name="Total SBD"
                    stroke="#34d399"
                    strokeWidth={3}
                    strokeDasharray="5 3"
                    dot={{ fill: '#34d399', r: 4 }}
                    activeDot={{ r: 7 }}
                    connectNulls
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="p-8 text-center text-[#ab9a86] bg-[#211312] rounded-xl border border-[#3b1b18]">
                Registre cargas de treino para visualizar a curva de ganho das RMs.
              </div>
            )}
          </div>
        </div>

        {/* Side-by-Side Comparison Chart: Two Selected Exercises */}
        <div data-pdf-chart-card="true" className="card-viking p-5 space-y-4 border-[#3b1b18] hover:border-[#d9ac3c]/50 transition-all">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
                <GitCompare className="w-5 h-5 text-[#6fa8bf]" />
                <span>Comparação Lado a Lado Entre Exercícios</span>
              </h3>
              <span className="text-xs text-[#ab9a86]">
                Selecione dois exercícios diferentes para comparar suas curvas de evolução em um único gráfico
              </span>
            </div>

            {/* Metric Mode Switcher (Absolute kg vs Relative %) */}
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18] self-start lg:self-auto">
              <button
                type="button"
                onClick={() => setCompareMode('kg')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  compareMode === 'kg'
                    ? 'bg-[#d9ac3c] text-black'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                Carga (kg)
              </button>
              <button
                type="button"
                onClick={() => setCompareMode('pct')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  compareMode === 'pct'
                    ? 'bg-[#d9ac3c] text-black'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                Evolução (%)
              </button>
            </div>
          </div>

          {/* Exercise Pair Selectors & Quick Presets */}
          <div className="space-y-2.5 p-3.5 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
            <div className="grid grid-cols-1 sm:grid-cols-11 gap-2 items-center">
              <div className="sm:col-span-5">
                <label className="text-[10px] uppercase tracking-wider font-bold text-[#d9ac3c] block mb-1">
                  Exercício A (Curva Dourada)
                </label>
                <select
                  value={compareExA}
                  onChange={(e) => setCompareExA(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 text-xs font-bold text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c] cursor-pointer"
                >
                  {comparisonModel.availableExercises.map((exName) => (
                    <option key={exName} value={exName}>
                      {exName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-1 flex justify-center sm:pt-4">
                <button
                  type="button"
                  onClick={() => {
                    const prevA = compareExA;
                    setCompareExA(compareExB);
                    setCompareExB(prevA);
                  }}
                  className="p-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#d9ac3c] cursor-pointer transition-colors"
                  title="Inverter exercícios"
                >
                  <ArrowLeftRight className="w-4 h-4" />
                </button>
              </div>

              <div className="sm:col-span-5">
                <label className="text-[10px] uppercase tracking-wider font-bold text-[#6fa8bf] block mb-1">
                  Exercício B (Curva Azul)
                </label>
                <select
                  value={compareExB}
                  onChange={(e) => setCompareExB(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#211312] border border-[#6fa8bf]/60 text-xs font-bold text-[#f2e8d2] focus:outline-none focus:border-[#6fa8bf] cursor-pointer"
                >
                  {comparisonModel.availableExercises.map((exName) => (
                    <option key={exName} value={exName}>
                      {exName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Quick Pair Chips */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] text-[#ab9a86] font-semibold mr-1">Pares rápidos:</span>
              {[
                ['Agachamento', 'Supino'],
                ['Agachamento', 'Terra'],
                ['Supino', 'Terra'],
              ]
                .filter(
                  ([a, b]) =>
                    comparisonModel.availableExercises.includes(a) &&
                    comparisonModel.availableExercises.includes(b)
                )
                .map(([a, b]) => {
                  const isActivePair = compareExA === a && compareExB === b;
                  return (
                    <button
                      key={`${a}-${b}`}
                      type="button"
                      onClick={() => {
                        setCompareExA(a);
                        setCompareExB(b);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                        isActivePair
                          ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                          : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                      }`}
                    >
                      {a} × {b}
                    </button>
                  );
                })}
            </div>
          </div>

          {/* Side-by-Side KPI Cards for Exercício A vs Exercício B */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#d9ac3c]/50 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] uppercase tracking-wider font-bold text-[#d9ac3c] truncate">
                    {compareExA}
                  </span>
                  {prModel.byExercise[compareExA]?.hasSurpassedPrevious && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#d9ac3c]/20 border border-[#d9ac3c] text-[#f5d478] text-[9px] font-bold uppercase">
                      <Medal className="w-2.5 h-2.5 text-[#e8c056]" />
                      PR
                    </span>
                  )}
                </div>
                <strong className="font-cinzel text-xl font-bold text-[#f2e8d2] tabular-nums">
                  {comparisonModel.latestA !== null ? `${comparisonModel.latestA} kg` : '—'}
                </strong>
                <span className="text-[11px] text-[#ab9a86] block tabular-nums">
                  Início: {comparisonModel.baseA !== null ? `${comparisonModel.baseA} kg` : '—'}
                </span>
              </div>
              {comparisonModel.deltaAKg !== null && (
                <div className="text-right tabular-nums flex-none">
                  <span
                    className={`text-xs font-bold block ${
                      comparisonModel.deltaAKg >= 0 ? 'text-emerald-400' : 'text-[#f87171]'
                    }`}
                  >
                    {comparisonModel.deltaAKg >= 0 ? '+' : ''}
                    {comparisonModel.deltaAKg} kg
                  </span>
                  {comparisonModel.deltaAPct !== null && (
                    <span className="text-[11px] text-[#d9ac3c] font-semibold">
                      ({comparisonModel.deltaAPct >= 0 ? '+' : ''}
                      {comparisonModel.deltaAPct}%)
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#6fa8bf]/50 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] uppercase tracking-wider font-bold text-[#6fa8bf] truncate">
                    {compareExB}
                  </span>
                  {prModel.byExercise[compareExB]?.hasSurpassedPrevious && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#d9ac3c]/20 border border-[#d9ac3c] text-[#f5d478] text-[9px] font-bold uppercase">
                      <Medal className="w-2.5 h-2.5 text-[#e8c056]" />
                      PR
                    </span>
                  )}
                </div>
                <strong className="font-cinzel text-xl font-bold text-[#f2e8d2] tabular-nums">
                  {comparisonModel.latestB !== null ? `${comparisonModel.latestB} kg` : '—'}
                </strong>
                <span className="text-[11px] text-[#ab9a86] block tabular-nums">
                  Início: {comparisonModel.baseB !== null ? `${comparisonModel.baseB} kg` : '—'}
                </span>
              </div>
              {comparisonModel.deltaBKg !== null && (
                <div className="text-right tabular-nums flex-none">
                  <span
                    className={`text-xs font-bold block ${
                      comparisonModel.deltaBKg >= 0 ? 'text-emerald-400' : 'text-[#f87171]'
                    }`}
                  >
                    {comparisonModel.deltaBKg >= 0 ? '+' : ''}
                    {comparisonModel.deltaBKg} kg
                  </span>
                  {comparisonModel.deltaBPct !== null && (
                    <span className="text-[11px] text-[#6fa8bf] font-semibold">
                      ({comparisonModel.deltaBPct >= 0 ? '+' : ''}
                      {comparisonModel.deltaBPct}%)
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Unified Single Chart Comparing Both Exercises */}
          <div className="pt-1">
            {compareExA === compareExB && (
              <div className="mb-3 p-2.5 rounded-xl bg-amber-950/50 border border-amber-500/40 text-xs text-amber-200">
                Selecione dois exercícios distintos acima para visualizar o comparativo lado a lado.
              </div>
            )}

            {comparisonModel.chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={300}>
                <LineChart
                  data={comparisonModel.chartData}
                  margin={{ top: 10, right: 16, left: -8, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" />
                  <XAxis dataKey="period" stroke="#ab9a86" fontSize={11} tickLine={false} minTickGap={14} />
                  <YAxis
                    stroke="#ab9a86"
                    fontSize={11}
                    tickLine={false}
                    width={56}
                    domain={['auto', 'auto']}
                    tickFormatter={(v) =>
                      `${Math.round(Number(v) * 10) / 10}${compareMode === 'kg' ? ' kg' : '%'}`
                    }
                  />
                  {compareMode === 'pct' && (
                    <ReferenceLine y={0} stroke="#57463e" strokeDasharray="4 4" />
                  )}
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#150c0c',
                      borderColor: '#d9ac3c',
                      borderRadius: '12px',
                      color: '#f2e8d2',
                      fontSize: '12px',
                      fontWeight: 'bold',
                    }}
                    itemStyle={{ color: '#f2e8d2' }}
                    formatter={(value: any, name: any) => {
                      const num = Number(value);
                      if (compareMode === 'pct') {
                        const prefix = num >= 0 ? '+' : '';
                        return [`${prefix}${num}%`, name];
                      }
                      return [`${num} kg`, name];
                    }}
                  />
                  <Legend
                    wrapperStyle={{ paddingTop: '10px', fontSize: '12px', fontWeight: 'bold' }}
                  />
                  <Line
                    type="monotone"
                    dataKey={compareMode === 'kg' ? 'exA' : 'exA_pct'}
                    name={compareExA}
                    stroke="#d9ac3c"
                    strokeWidth={3}
                    dot={{ fill: '#d9ac3c', r: comparisonModel.chartData.length <= 2 ? 5 : 4 }}
                    activeDot={{ r: 7 }}
                    connectNulls
                    isAnimationActive={false}
                  />
                  {compareExB !== compareExA && (
                    <Line
                      type="monotone"
                      dataKey={compareMode === 'kg' ? 'exB' : 'exB_pct'}
                      name={compareExB}
                      stroke="#6fa8bf"
                      strokeWidth={3}
                      dot={{ fill: '#6fa8bf', r: comparisonModel.chartData.length <= 2 ? 5 : 4 }}
                      activeDot={{ r: 7 }}
                      connectNulls
                      isAnimationActive={false}
                    />
                  )}
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="p-8 text-center text-[#ab9a86] bg-[#211312] rounded-xl border border-[#3b1b18]">
                Registre cargas nos exercícios para comparar a evolução lado a lado.
              </div>
            )}
          </div>

          {/* Relative Ratio Insight Strip */}
          {comparisonModel.latestA !== null &&
            comparisonModel.latestB !== null &&
            comparisonModel.latestA > 0 &&
            compareExA !== compareExB && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] text-xs text-[#ab9a86] tabular-nums">
                <span>
                  Diferença atual:{' '}
                  <strong className="text-[#f2e8d2]">
                    {Math.round(Math.abs(comparisonModel.latestA - comparisonModel.latestB) * 10) / 10} kg
                  </strong>
                </span>
                <span>
                  Proporção ({compareExB} / {compareExA}):{' '}
                  <strong className="text-[#d9ac3c]">
                    {Math.round((comparisonModel.latestB / comparisonModel.latestA) * 100)}%
                  </strong>
                </span>
              </div>
            )}
        </div>

        {/* Recharts Bodyweight (bwLogs) Line Chart Component */}
        <div data-pdf-chart-card="true" id="bodyweight-trend-chart">
          <BodyWeightChart
            student={student}
            onLogFirstBw={handleJumpToBwLogger}
            onAddBwLog={(date, weight) => {
              const committed = updateStudentInStore(student.id, (s) => {
                const logs = [...(s.bwLogs || [])];
                const existingIdx = logs.findIndex((item) => item.d === date);
                if (existingIdx >= 0) {
                  logs[existingIdx].bw = weight;
                } else {
                  logs.push({ d: date, bw: weight });
                }
                logs.sort((a, b) => (a.d < b.d ? -1 : 1));
                s.bw = logs[logs.length - 1]?.bw || weight;
                s.bwLogs = logs;
              });
              onUpdateStore(committed);
            }}
          />
        </div>

        {/* Scatter Plot: Body Weight vs Max Load (1RM) */}
        <div data-pdf-chart-card="true">
          <BodyWeightVsRmScatterChart
            student={student}
            lib={store.lib}
            monthsRange={longTermRange}
            onLogFirstLoad={handleJumpToLoadLogger}
            onLogFirstBw={handleJumpToBwLogger}
          />
        </div>

        {/* Recharts Line Chart - Volume Trend over Selected Period (Séries x Reps x Carga) */}
        <div data-pdf-chart-card="true" className="card-viking p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-[#d9ac3c]" />
                <span>
                  Tendência do Volume Total de Treino ({periodFilter === 'm' ? 'Por Mês' : periodFilter === 'y' ? 'Por Ano' : 'Por Semana'})
                </span>
              </h3>
              <span className="text-xs text-[#ab9a86]">
                Evolução do volume acumulado (séries × repetições × carga em kg) · {rangeWindowLabel}
              </span>
            </div>
          </div>

          <div className="pt-2">
            {periodTrendVolume.length > 0 ? (
              <ResponsiveContainer width="100%" height={260}>
                <LineChart
                  data={periodTrendVolume}
                  margin={{ top: 10, right: 16, left: -4, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" />
                  <XAxis dataKey="weekLabel" stroke="#ab9a86" fontSize={11} tickLine={false} />
                  <YAxis
                    stroke="#ab9a86"
                    fontSize={11}
                    tickLine={false}
                    width={56}
                    tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}t` : `${v}kg`)}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#150c0c',
                      borderColor: '#d9ac3c',
                      borderRadius: '12px',
                      color: '#f2e8d2',
                      fontSize: '12px',
                    }}
                    formatter={(value: any, name: any) => [
                      typeof value === 'number'
                        ? `${value.toLocaleString('pt-BR')} kg (${(value / 1000).toFixed(2)} t)`
                        : `${value} kg`,
                      name,
                    ]}
                  />
                  <Legend wrapperStyle={{ paddingTop: '8px', fontSize: '12px', fontWeight: 'bold' }} />
                  <Line
                    type="monotone"
                    dataKey="executedKg"
                    name="Volume Realizado (kg)"
                    stroke="#34d399"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#34d399' }}
                    activeDot={{ r: 6, stroke: '#f2e8d2', strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="prescribedKg"
                    name="Volume Prescrito (kg)"
                    stroke="#d9ac3c"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    dot={{ r: 3, fill: '#d9ac3c' }}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="p-8 text-center text-[#ab9a86] bg-[#211312] rounded-xl border border-[#3b1b18]">
                Nenhum dado de volume disponível para este período.
              </div>
            )}
          </div>
        </div>

        {/* Weekly Prescribed vs Executed Tonnage Chart */}
        <div data-pdf-chart-card="true" className="card-viking p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
                Volume Prescrito vs Realizado por Semana (Toneladas)
              </h3>
              <span className="text-xs text-[#ab9a86]">
                Acompanhamento semanal da carga planejada e do volume executado nos treinos · {rangeWindowLabel}
              </span>
            </div>

            {filteredWeeklyVolumeSummary.weeks.length > 0 && (
              <div className="flex items-center gap-3 px-3 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-xs tabular-nums">
                <span className="text-[#ab9a86]">
                  Adesão Geral:{' '}
                  <strong className="text-[#10b981] font-bold">
                    {filteredWeeklyVolumeSummary.adherencePct}%
                  </strong>
                </span>
                <span className="text-[#3b1b18]">|</span>
                <span className="text-[#ab9a86]">
                  Executado:{' '}
                  <strong className="text-[#d9ac3c] font-bold">
                    {filteredWeeklyVolumeSummary.totalExecutedTons} t
                  </strong>
                </span>
              </div>
            )}
          </div>

          <div className="pt-2">
            {filteredWeeklyVolumeSummary.weeks.length > 0 ? (
              <ResponsiveContainer width="100%" height={240}>
                <BarChart
                  data={filteredWeeklyVolumeSummary.weeks}
                  margin={{ top: 10, right: 16, left: -8, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" />
                  <XAxis dataKey="weekLabel" stroke="#ab9a86" fontSize={11} tickLine={false} />
                  <YAxis stroke="#ab9a86" fontSize={11} tickLine={false} width={48} unit="t" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#150c0c',
                      borderColor: '#d9ac3c',
                      borderRadius: '12px',
                      color: '#f2e8d2',
                      fontSize: '12px',
                    }}
                    formatter={(value: any, name: any) => [`${value} t`, name]}
                  />
                  <Legend wrapperStyle={{ paddingTop: '8px', fontSize: '12px', fontWeight: 'bold' }} />
                  <Bar
                    dataKey="prescribedTons"
                    name="Prescrito (t)"
                    fill="#d9ac3c"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="executedTons"
                    name="Realizado (t)"
                    fill="#10b981"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="p-8 text-center text-[#ab9a86] bg-[#211312] rounded-xl border border-[#3b1b18]">
                Nenhuma semana prescrita para o período selecionado.
              </div>
            )}
          </div>
        </div>

        {/* Recharts Volume Tonnage Bar Chart */}
        <div data-pdf-chart-card="true" className="card-viking p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
              Volume Total Levantado por Período (Toneladas)
            </h3>
            <span className="text-xs text-[#ab9a86]">
              {periodFilter === 'm' ? 'Mensal' : periodFilter === 'y' ? 'Anual' : 'Semanal'} · {rangeWindowLabel}
            </span>
          </div>
          <div className="pt-2">
            {aggData.chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={aggData.chartData} margin={{ top: 10, right: 16, left: -8, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" />
                  <XAxis dataKey="period" stroke="#ab9a86" fontSize={11} tickLine={false} />
                  <YAxis stroke="#ab9a86" fontSize={11} tickLine={false} width={48} unit="t" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#150c0c',
                      borderColor: '#d9ac3c',
                      borderRadius: '12px',
                      color: '#f2e8d2',
                      fontSize: '12px',
                    }}
                    formatter={(value: any) => [`${value} t`, 'Volume Total']}
                  />
                  <Bar
                    dataKey="volume"
                    name="Volume Total (t)"
                    fill="#d9ac3c"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="p-8 text-center text-[#ab9a86] bg-[#211312] rounded-xl border border-[#3b1b18]">
                Nenhum registro de volume no período selecionado.
              </div>
            )}
          </div>
        </div>

        {/* Bi-Sets & Tri-Sets Completion Summary Card */}
        <div data-pdf-chart-card="true" className="card-viking p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/30">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
                  Aderência em Bi-Sets e Tri-Sets (Conjuntos Complexos)
                </h3>
                <p className="text-xs text-[#ab9a86]">
                  Taxa de conclusão de séries independentes em superséries ao longo das semanas
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 px-3 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-xs tabular-nums">
              <span className="text-[#ab9a86]">
                Conclusão Geral:{' '}
                <strong className="text-[#10b981] font-bold">
                  {complexSetsSummary.overallRate}%
                </strong>
              </span>
              <span className="text-[#3b1b18]">|</span>
              <span className="text-[#ab9a86]">
                Séries Concluídas:{' '}
                <strong className="text-[#d9ac3c] font-bold">
                  {complexSetsSummary.totalCompleted} / {complexSetsSummary.totalPrescribed}
                </strong>
              </span>
            </div>
          </div>

          <div className="pt-2">
            {complexSetsSummary.weeklyData.length > 0 && complexSetsSummary.totalPrescribed > 0 ? (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart
                  data={complexSetsSummary.weeklyData}
                  margin={{ top: 10, right: 16, left: -8, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" />
                  <XAxis dataKey="weekLabel" stroke="#ab9a86" fontSize={11} tickLine={false} />
                  <YAxis stroke="#ab9a86" fontSize={11} tickLine={false} width={48} unit="%" domain={[0, 100]} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#150c0c',
                      borderColor: '#d9ac3c',
                      borderRadius: '12px',
                      color: '#f2e8d2',
                      fontSize: '12px',
                    }}
                    formatter={(value: any, name: any) => [
                      name === 'Taxa (%)' ? `${value}%` : value,
                      name,
                    ]}
                  />
                  <Bar
                    dataKey="rate"
                    name="Taxa (%)"
                    fill="#10b981"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="p-8 text-center text-xs text-[#ab9a86] bg-[#211312] rounded-xl border border-[#3b1b18]">
                Nenhum Bi-Set ou Tri-Set prescrito ou concluído com marcação de checklist nas semanas atuais.
              </div>
            )}
          </div>
        </div>

        {/* Unified Performance Sessions Table Summary */}
        <div className="card-viking p-5 space-y-3">
          <h3 className="font-cinzel text-base font-bold text-[#d9ac3c]">Histórico de Cargas Recentes</h3>
          <div className="overflow-x-auto">
            {unifiedSessions.length > 0 ? (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="text-[#ab9a86] border-b border-[#3b1b18] uppercase tracking-wider text-[10px]">
                    <th className="py-2 px-2">Data</th>
                    <th className="py-2 px-2">Exercício</th>
                    <th className="py-2 px-2">Origem</th>
                    <th className="py-2 px-2">Carga × Reps</th>
                    <th className="py-2 px-2">e1RM</th>
                  </tr>
                </thead>
                <tbody>
                  {unifiedSessions
                    .slice(-10)
                    .reverse()
                    .map((sess, idx) => {
                      const prFlag = prModel.sessionPrLookup.get(sess);
                      return (
                        <tr
                          key={idx}
                          className={`border-b border-[#3b1b18]/50 ${
                            prFlag?.hasSurpassedPrevious ? 'bg-[#d9ac3c]/[0.06]' : ''
                          }`}
                        >
                          <td className="py-2 px-2 text-[#f2e8d2] tabular-nums">
                            {formatDateBR(sess.dateISO)}
                          </td>
                          <td className="py-2 px-2 font-semibold text-[#f2e8d2]">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span>{sess.liftName}</span>
                              {prFlag?.hasSurpassedPrevious && (
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-[#e8c056]/25 to-[#b88a22]/25 border border-[#d9ac3c] text-[#f5d478] text-[10px] font-bold uppercase whitespace-nowrap"
                                  title={`Superou registro anterior em +${prFlag.deltaKg} kg`}
                                >
                                  <Medal className="w-3 h-3 text-[#e8c056]" />
                                  <span>
                                    {prFlag.isAllTimePR ? 'PR' : 'Avanço'} +{prFlag.deltaKg}kg
                                  </span>
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2 px-2">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                                sess.source === 'assessment'
                                  ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
                                  : sess.source === 'workout'
                                  ? 'bg-[#10b981]/15 text-[#10b981] border-[#10b981]/40'
                                  : 'bg-[#d9ac3c]/15 text-[#d9ac3c] border-[#d9ac3c]/40'
                              }`}
                            >
                              {sess.source === 'assessment'
                                ? 'Avaliação'
                                : sess.source === 'workout'
                                ? 'Treino'
                                : 'Manual'}
                            </span>
                          </td>
                          <td className="py-2 px-2 text-[#d9ac3c] font-bold tabular-nums">
                            {sess.weight} kg × {sess.reps}
                            {sess.sets > 1 ? ` (${sess.sets}s)` : ''}
                          </td>
                          <td className="py-2 px-2 text-[#ab9a86] tabular-nums">
                            {Math.round(sess.e1rm)} kg
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            ) : (
              <div className="p-6 text-center text-xs text-[#ab9a86] bg-[#211312] rounded-xl border border-[#3b1b18]">
                Nenhuma carga executada ou registrada até o momento.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tab 2 Window: Metas, PRs & Rankings */}
      {evolTab === 'metas' && (
        <div className="space-y-5 animate-fade-in">
          {/* Personal Record (PR) Badges Showcase per Exercise */}
          <div className="card-viking p-4 sm:p-5 space-y-4 border-[#d9ac3c]/60">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
                    <Medal className="w-5 h-5 text-[#e8c056] shrink-0" />
                    <span>Badges de Personal Record (PR)</span>
                  </h3>
                  {prModel.prCount > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#d9ac3c]/20 border border-[#d9ac3c]/70 text-[#f5d478] text-xs font-bold tabular-nums">
                      <Medal className="w-3.5 h-3.5 text-[#e8c056]" />
                      {prModel.prCount} {prModel.prCount === 1 ? 'exercício em PR' : 'exercícios em PR'}
                    </span>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-[#ab9a86]">
                  Exercícios onde a carga atual superou o registro anterior recebem automaticamente a medalha de Personal Record.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={handleExportRecordsPDF}
                  disabled={isGeneratingRecordsPDF}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 hover:border-[#d9ac3c] text-[#f5d478] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                  title="Baixar resumo em PDF com todos os recordes do aluno"
                >
                  {isGeneratingRecordsPDF ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#d9ac3c]" />
                  ) : (
                    <FileDown className="w-3.5 h-3.5 text-[#d9ac3c]" />
                  )}
                  <span>{isGeneratingRecordsPDF ? 'Gerando...' : 'Baixar Recordes (PDF)'}</span>
                </button>

                {prModel.orderedList.length > 0 && (
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
                    <button
                      type="button"
                      onClick={() => setPrFilterMode('all')}
                      className={`min-h-[38px] px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        prFilterMode === 'all'
                          ? 'bg-[#d9ac3c] text-black'
                          : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                      }`}
                    >
                      Todos ({prModel.orderedList.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPrFilterMode('prs')}
                      className={`min-h-[38px] px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                        prFilterMode === 'prs'
                          ? 'bg-[#d9ac3c] text-black'
                          : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                      }`}
                    >
                      <Medal className="w-3.5 h-3.5" />
                      <span>Somente PRs ({prModel.prCount})</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {(() => {
              const visibleExercises =
                prFilterMode === 'prs'
                  ? prModel.orderedList.filter((item) => item.hasSurpassedPrevious)
                  : prModel.orderedList;

              if (prModel.orderedList.length === 0) {
                return (
                  <div className="p-6 text-center text-sm text-[#ab9a86] bg-[#150c0c] rounded-xl border border-[#3b1b18]">
                    Registre cargas em dois ou mais treinos para desbloquear automaticamente seus Badges de Personal Record.
                  </div>
                );
              }

              if (visibleExercises.length === 0) {
                return (
                  <div className="p-6 text-center text-sm text-[#ab9a86] bg-[#150c0c] rounded-xl border border-[#3b1b18]">
                    Nenhum exercício superou o registro anterior ainda. Continue progredindo suas cargas para conquistar a medalha de PR!
                  </div>
                );
              }

              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {visibleExercises.map((item) => {
                    const hasPR = item.hasSurpassedPrevious;
                    return (
                      <div
                        key={item.liftName}
                        className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-2.5 min-w-0 ${
                          hasPR
                            ? 'bg-gradient-to-br from-[#261a10] via-[#1a100e] to-[#140b0b] border-[#d9ac3c] shadow-[0_0_18px_rgba(217,172,60,0.14)]'
                            : 'bg-[#150c0c] border-[#3b1b18]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <div className="min-w-0 flex-1">
                            <h4 className="font-bold text-sm sm:text-base text-[#f2e8d2] truncate">
                              {item.liftName}
                            </h4>
                            <span className="text-[11px] text-[#ab9a86] block tabular-nums">
                              Atualizado em {formatDateBR(item.latestDate)}
                            </span>
                          </div>

                          {hasPR ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-[11px] font-extrabold uppercase tracking-wide shadow shrink-0">
                              <Medal className="w-3.5 h-3.5 shrink-0" />
                              <span>{item.isAllTimePR ? 'Personal Record' : 'Novo Avanço'}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#211312] border border-[#3b1b18] text-[#ab9a86] text-[10px] font-semibold shrink-0">
                              {item.sessionsCount > 1 ? 'Estável' : '1º Registro'}
                            </span>
                          )}
                        </div>

                        <div className="flex items-baseline justify-between gap-2 pt-1 border-t border-[#3b1b18]/60">
                          <div className="tabular-nums">
                            <span className="text-[11px] text-[#ab9a86] block">Carga Atual</span>
                            <strong
                              className={`font-cinzel text-lg sm:text-xl font-bold ${
                                hasPR ? 'text-[#e8c056]' : 'text-[#f2e8d2]'
                              }`}
                            >
                              {item.latestWeight} kg
                            </strong>
                            <span className="text-xs text-[#ab9a86] ml-1.5">
                              × {item.latestReps} {item.latestReps === 1 ? 'rep' : 'reps'}
                            </span>
                          </div>

                          {item.previousWeight !== null ? (
                            <div className="text-right tabular-nums shrink-0">
                              <span className="text-[11px] text-[#ab9a86] block">
                                Anterior: {item.previousWeight} kg
                              </span>
                              {item.deltaWeightKg !== null && (
                                <span
                                  className={`text-xs font-bold inline-flex items-center gap-1 ${
                                    item.deltaWeightKg > 0
                                      ? 'text-emerald-400'
                                      : item.deltaWeightKg < 0
                                      ? 'text-[#f87171]'
                                      : 'text-[#ab9a86]'
                                  }`}
                                >
                                  {item.deltaWeightKg > 0 ? `+${item.deltaWeightKg}` : item.deltaWeightKg} kg
                                  {item.deltaWeightPct !== null && (
                                    <span className="text-[11px] opacity-90">
                                      ({item.deltaWeightPct > 0 ? '+' : ''}
                                      {item.deltaWeightPct}%)
                                    </span>
                                  )}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-[#ab9a86] tabular-nums">
                              e1RM: {item.latestE1rm} kg
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          <RmGoalsSection
            student={student}
            readOnly={readOnly}
            currentRms={latestRmByLift}
            onUpdateStore={onUpdateStore}
          />

          <BodyWeightGoalsSection
            student={student}
            readOnly={readOnly}
            onUpdateStore={onUpdateStore}
          />

          <WaterIntakeSection
            student={student}
            readOnly={readOnly}
            onUpdateStore={onUpdateStore}
          />

          <BadgesSection student={student} lib={store.lib} />

          <CardioRankingSection students={store.students} lib={store.lib} />

          <TeamRmRankingSection students={store.students} lib={store.lib} />

          <TopLiftsRankingSection
            students={store.students}
            currentStudentId={student.id}
            lib={store.lib}
            readOnly={readOnly}
            onSelectStudentId={onSelectStudentId}
          />

          <CompetitiveRmComparisonSection student={student} store={store} />
        </div>
      )}

      {/* Tab 3 Window: Registrar & Histórico */}
      {evolTab === 'registros' && (
        <div className="space-y-5 animate-fade-in">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            {/* Manual Load Logger */}
            <div id="manual-load-logger" className="card-viking p-4 sm:p-5 space-y-3">
              <h3 className="font-cinzel text-base font-bold text-[#d9ac3c]">
                Registrar Carga de Treino
              </h3>
              <form onSubmit={handleAddLog} className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <input
                  type="date"
                  value={logDate}
                  onChange={(e) => setLogDate(e.target.value)}
                  className="col-span-2 sm:col-span-2 bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-xs text-[#f2e8d2]"
                />
                <select
                  value={logLift}
                  onChange={(e) => setLogLift(e.target.value)}
                  className="col-span-2 sm:col-span-2 bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-xs text-[#f2e8d2]"
                >
                  {Array.from(
                    new Set([
                      ...LIFTS,
                      ...store.lib.map((item) => item.n),
                    ])
                  ).map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
                <input
                  ref={loadWeightInputRef}
                  type="number"
                  step="0.5"
                  placeholder="Carga (kg)"
                  value={logWeight}
                  onChange={(e) => setLogWeight(e.target.value)}
                  className="bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-xs text-[#f2e8d2]"
                  required
                />
                <input
                  type="number"
                  placeholder="Reps"
                  value={logReps}
                  onChange={(e) => setLogReps(e.target.value)}
                  className="bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-xs text-[#f2e8d2]"
                  required
                />
                <button
                  type="submit"
                  className="col-span-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Salvar Carga
                </button>
              </form>
            </div>

            {/* Bodyweight Registration Form & Log List */}
            <div id="bw-logger" className="card-viking p-4 sm:p-5 space-y-3">
              <h3 className="font-cinzel text-base font-bold text-[#d9ac3c]">
                Registrar Peso Corporal
              </h3>
              <form onSubmit={handleAddBwLog} className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <input
                  type="date"
                  value={bwDate}
                  onChange={(e) => setBwDate(e.target.value)}
                  className="bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-xs text-[#f2e8d2]"
                  required
                />
                <input
                  ref={bwWeightInputRef}
                  type="number"
                  step="0.1"
                  placeholder="Peso (kg)"
                  value={bwWeight}
                  onChange={(e) => setBwWeight(e.target.value)}
                  className="bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-xs text-[#f2e8d2]"
                  required
                />
                <button
                  type="submit"
                  className="col-span-2 sm:col-span-1 px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Registrar Peso
                </button>
              </form>

              {bwLogsList.length > 0 && (
                <div className="overflow-x-auto pt-1 max-h-48 overflow-y-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="text-[#ab9a86] border-b border-[#3b1b18] uppercase tracking-wider text-[10px]">
                        <th className="py-1.5 px-2">Data</th>
                        <th className="py-1.5 px-2">Peso Corporal</th>
                        <th className="py-1.5 px-2 text-right">Ação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...bwLogsList].reverse().map((item) => (
                        <tr key={item.d} className="border-b border-[#3b1b18]/50 hover:bg-[#211312]">
                          <td className="py-1.5 px-2 text-[#f2e8d2]">{formatDateBR(item.d)}</td>
                          <td className="py-1.5 px-2 text-[#34d399] font-bold">{item.bw} kg</td>
                          <td className="py-1.5 px-2 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteBwLog(item.d)}
                              className="p-1 text-[#c0261c] hover:bg-[#c0261c]/20 rounded cursor-pointer"
                              title="Excluir medição"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setEvolTab('graficos');
                  setTimeout(() => {
                    document.getElementById('bodyweight-trend-chart')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }, 80);
                }}
                className="w-full py-2 px-3 rounded-xl bg-[#150c0c] border border-[#34d399]/40 hover:border-[#34d399] text-xs font-semibold text-[#34d399] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Visualizar Gráfico de Tendências de Peso</span>
              </button>
            </div>
          </div>

          {/* Log History Table (Full Management) */}
          <div className="card-viking p-5 space-y-3">
        <h3 className="font-cinzel text-base font-bold text-[#d9ac3c]">Todos os Registros de Carga</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="text-[#ab9a86] border-b border-[#3b1b18] uppercase tracking-wider text-[10px]">
                <th className="py-2 px-2">Data</th>
                <th className="py-2 px-2">Exercício</th>
                <th className="py-2 px-2">Carga × Reps</th>
                <th className="py-2 px-2">e1RM</th>
                <th className="py-2 px-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {(student.logs || [])
                .filter((log) => !isDiarioLogEntry(log) && log.k > 0)
                .slice(-12)
                .reverse()
                .map((log, idx) => {
                  const actualIdx = (student.logs || []).indexOf(log);
                  const est1RM = Math.round(e1(log.k, log.r));
                  const prFlag = prModel.manualLogPrLookup.get(log);
                  return (
                    <tr
                      key={idx}
                      className={`border-b border-[#3b1b18]/50 hover:bg-[#211312] ${
                        prFlag?.hasSurpassedPrevious ? 'bg-[#d9ac3c]/[0.06]' : ''
                      }`}
                    >
                      <td className="py-2 px-2 text-[#f2e8d2] tabular-nums">
                        {formatDateBR(log.d)}
                      </td>
                      <td className="py-2 px-2 font-semibold text-[#f2e8d2]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{log.l}</span>
                          {prFlag?.hasSurpassedPrevious && (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-[#e8c056]/25 to-[#b88a22]/25 border border-[#d9ac3c] text-[#f5d478] text-[10px] font-bold uppercase whitespace-nowrap"
                              title={`Superou registro anterior em +${prFlag.deltaKg} kg`}
                            >
                              <Medal className="w-3 h-3 text-[#e8c056]" />
                              <span>
                                {prFlag.isAllTimePR ? 'PR' : 'Avanço'} +{prFlag.deltaKg}kg
                              </span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-2 text-[#d9ac3c] font-bold tabular-nums">
                        {log.k} kg × {log.r}
                      </td>
                      <td className="py-2 px-2 text-[#ab9a86] tabular-nums">{est1RM} kg</td>
                      <td className="py-2 px-2 text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleEditLog(actualIdx)}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[#d9ac3c] hover:bg-[#3b1b18] rounded-lg cursor-pointer"
                            title="Editar"
                            aria-label="Editar registro"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteLog(actualIdx)}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[#c0261c] hover:bg-[#c0261c]/20 rounded-lg cursor-pointer"
                            title="Excluir"
                            aria-label="Excluir registro"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Subjective Daily Logbook (Editable by student, viewable by coach) */}
      <DiarioBordo
        store={store}
        student={student}
        onUpdateStore={onUpdateStore}
        canEdit={readOnly}
      />
        </div>
      )}

      {/* Bottom Comprehensive PDF Export Banner (Charts & Progress Tables) */}
      <div className="pt-6 pb-4 flex justify-center">
        <button
          type="button"
          onClick={handleExportPDF}
          disabled={isGeneratingPDF}
          className="px-6 py-3.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs md:text-sm hover:brightness-110 flex items-center gap-2.5 shadow-2xl disabled:opacity-50 transition-all cursor-pointer"
        >
          {isGeneratingPDF ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Gerando PDF com Gráficos e Tabelas...</span>
            </>
          ) : (
            <>
              <FileDown className="w-5 h-5" />
              <span>Exportar Gráficos e Tabelas de Progresso (PDF)</span>
            </>
          )}
        </button>
      </div>

      {/* Weekly Report Modal */}
      <WeeklyReportModal
        isOpen={isWeeklyReportModalOpen}
        student={student}
        store={store}
        onClose={() => setIsWeeklyReportModalOpen(false)}
      />
    </div>
  );
};
