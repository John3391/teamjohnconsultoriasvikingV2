import React, { useMemo, useState } from 'react';
import { ExerciseLibraryItem, Student } from '../types';
import {
  LIFTS,
  LIFT_COLORS,
  formatDateBR,
  getExerciseLoad,
  getPercentVariationInfo,
  getStudentLoadRoundingStep,
  isCardioExercise,
  isMobilityExercise,
  isRpgExercise,
  parseExercisePrescription,
  resolveTopSetBackOffConfig,
} from '../utils/calc';
import { extractUnifiedExerciseSessions, resolveWeekReferenceDate } from '../utils/performance';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { BarChart3, Plus, RotateCcw } from 'lucide-react';

type MainLift = (typeof LIFTS)[number];
type VolumeSourceMode = 'executed' | 'prescribed';
type VolumeUnitMode = 'kg' | 't';
type VolumeGroupingMode = 'week' | 'month';
export type SbdMonthsRange = '3m' | '6m' | '1y' | 'all';

const PT_MONTH_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const formatYearMonthShort = (ym: string): string => {
  const [yr, mo] = ym.split('-');
  const mIdx = Math.max(0, Math.min(11, Number(mo) - 1));
  return `${PT_MONTH_SHORT[mIdx] || mo}/${(yr || '').slice(-2)}`;
};

interface WeeklySbdVolumeBarChartProps {
  student: Student;
  lib?: ExerciseLibraryItem[];
  onLogFirstLoad?: () => void;
  monthsRange?: SbdMonthsRange;
}

interface LiftWeekStats {
  volumeKg: number;
  sets: number;
  reps: number;
  sessionsCount: number;
  exercises: string[];
}

interface WeeklySbdVolumePoint {
  weekKey: string;
  weekShort: string;
  rangeLabel: string;
  phase?: string;
  Agachamento: number;
  Supino: number;
  Terra: number;
  totalKg: number;
  _details: Record<MainLift, LiftWeekStats>;
}

const MS_PER_DAY = 86400000;

const LIFT_META: Record<MainLift, { barColor: string; textColor: string; label: string }> = {
  Agachamento: { barColor: LIFT_COLORS[0], textColor: '#d9ac3c', label: 'Agachamento' },
  Supino: { barColor: LIFT_COLORS[1], textColor: '#f87171', label: 'Supino' },
  Terra: { barColor: LIFT_COLORS[2], textColor: '#6fa8bf', label: 'Terra' },
};

const normalizeName = (raw: string): string =>
  raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const COMPETITION_SBD_MAP: Record<string, MainLift> = {
  agachamento: 'Agachamento',
  'agachamento livre': 'Agachamento',
  squat: 'Agachamento',
  'squat low bar': 'Agachamento',
  supino: 'Supino',
  'supino reto': 'Supino',
  'supino reto barra': 'Supino',
  bench: 'Supino',
  'bench press': 'Supino',
  terra: 'Terra',
  'levantamento terra': 'Terra',
  deadlift: 'Terra',
  'deadlift convencional': 'Terra',
  'deadlift sumo': 'Terra',
};

const classifySbdLift = (
  liftName: string
): { lift: MainLift; isVariation: boolean } | null => {
  if (!liftName) return null;
  const clean = normalizeName(liftName);
  const direct = COMPETITION_SBD_MAP[clean];
  if (direct) {
    return { lift: direct, isVariation: false };
  }

  const varInfo = getPercentVariationInfo(liftName);
  if (
    varInfo &&
    (varInfo.baseLift === 'Agachamento' ||
      varInfo.baseLift === 'Supino' ||
      varInfo.baseLift === 'Terra')
  ) {
    return {
      lift: varInfo.baseLift,
      isVariation: varInfo.defaultFactor !== 1.0,
    };
  }

  if (/\bagach|squat\b/.test(clean)) {
    return { lift: 'Agachamento', isVariation: true };
  }
  if (/\bsupino|bench\b/.test(clean)) {
    return { lift: 'Supino', isVariation: true };
  }
  if (/\bterra|deadlift\b/.test(clean)) {
    return { lift: 'Terra', isVariation: true };
  }

  return null;
};

const getUtcMondayMs = (dateISO: string): number | null => {
  if (!/^\d{4}-\d{2}-\d{2}/.test(dateISO)) return null;
  const [y, m, d] = dateISO.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay() || 7;
  return dt.getTime() - (day - 1) * MS_PER_DAY;
};

const formatUtcShortDate = (utcMs: number): string => {
  const isoDate = new Date(utcMs).toISOString().slice(0, 10);
  const [, mm, dd] = isoDate.split('-');
  return `${dd}/${mm}`;
};

const createEmptyLiftStats = (): LiftWeekStats => ({
  volumeKg: 0,
  sets: 0,
  reps: 0,
  sessionsCount: 0,
  exercises: [],
});

interface CustomTooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
  payload?: WeeklySbdVolumePoint;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  unitMode: VolumeUnitMode;
}

const CustomSbdVolumeTooltip: React.FC<CustomTooltipProps> = ({
  active,
  payload,
  unitMode,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="bg-[#150c0c]/95 border border-[#d9ac3c]/70 rounded-xl p-3 shadow-xl min-w-[240px] max-w-[320px] text-xs space-y-2">
      <div className="border-b border-[#3b1b18] pb-1.5 flex items-center justify-between gap-3">
        <span className="font-bold text-[#f2e8d2] tabular-nums">{point.rangeLabel}</span>
        {point.phase && (
          <span className="text-[10px] font-semibold text-[#d9ac3c] uppercase tracking-wider">
            {point.phase}
          </span>
        )}
      </div>

      <div className="space-y-2">
        {payload.map((entry) => {
          const lift = String(entry.name || '') as MainLift;
          const stats = point._details?.[lift];
          if (!stats) return null;
          const sharePct =
            point.totalKg > 0 ? Math.round((stats.volumeKg / point.totalKg) * 100) : 0;

          return (
            <div key={lift} className="space-y-0.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{
                      backgroundColor: entry.color || LIFT_META[lift]?.barColor || '#d9ac3c',
                    }}
                  />
                  <span className="font-semibold text-[#f2e8d2] truncate">{lift}</span>
                </div>
                <span className="font-mono font-bold text-[#d9ac3c] tabular-nums shrink-0">
                  {unitMode === 't'
                    ? `${(stats.volumeKg / 1000).toFixed(2)} t (${stats.volumeKg.toLocaleString('pt-BR')} kg)`
                    : `${stats.volumeKg.toLocaleString('pt-BR')} kg (${(stats.volumeKg / 1000).toFixed(2)} t)`}
                </span>
              </div>
              <div className="pl-4 flex items-center justify-between gap-2 text-[11px] text-[#ab9a86] tabular-nums">
                <span>
                  {stats.sets} séries · {stats.reps} reps
                </span>
                <span>{sharePct}% do SBD</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="border-t border-[#3b1b18] pt-1.5 flex items-center justify-between text-[11px] tabular-nums">
        <span className="text-[#ab9a86] font-semibold">Total SBD da semana:</span>
        <strong className="text-[#34d399] font-mono">
          {point.totalKg.toLocaleString('pt-BR')} kg ({(point.totalKg / 1000).toFixed(2)} t)
        </strong>
      </div>
    </div>
  );
};

export const WeeklySbdVolumeBarChart: React.FC<WeeklySbdVolumeBarChartProps> = ({
  student,
  lib = [],
  onLogFirstLoad,
  monthsRange = 'all',
}) => {
  const [sourceMode, setSourceMode] = useState<VolumeSourceMode>('executed');
  const [unitMode, setUnitMode] = useState<VolumeUnitMode>('kg');
  const [groupingMode, setGroupingMode] = useState<VolumeGroupingMode>('week');
  const [includeVariations, setIncludeVariations] = useState<boolean>(true);
  const [visibleLifts, setVisibleLifts] = useState<MainLift[]>([...LIFTS]);

  const model = useMemo(() => {
    // 1. Build executed volume buckets from unified sessions (respecting monthsRange)
    const allSessions = extractUnifiedExerciseSessions(student, lib);
    let cutoffISO: string | null = null;
    if (monthsRange !== 'all' && allSessions.length > 0) {
      const latestISO = allSessions[allSessions.length - 1].dateISO;
      const [ly, lm] = latestISO.slice(0, 7).split('-').map(Number);
      const monthsBack = monthsRange === '3m' ? 2 : monthsRange === '6m' ? 5 : 11;
      cutoffISO = new Date(Date.UTC(ly || 2026, (lm || 1) - 1 - monthsBack, 1))
        .toISOString()
        .slice(0, 10);
    }

    const rangedSessions = cutoffISO
      ? allSessions.filter((s) => s.dateISO >= cutoffISO)
      : allSessions;

    let executedVariationCount = 0;
    let executedExactCount = 0;

    interface BucketEntry {
      mondayMs: number;
      yearMonth: string;
      lift: MainLift;
      isVariation: boolean;
      volumeKg: number;
      sets: number;
      reps: number;
      exerciseName: string;
    }

    const executedEntries: BucketEntry[] = [];
    rangedSessions.forEach((sess) => {
      if (sess.source === 'assessment') return;
      const vol = sess.tonnageKg || Math.round((sess.weight || 0) * (sess.reps || 1) * (sess.sets || 1));
      if (vol <= 0) return;
      const match = classifySbdLift(sess.liftName);
      if (!match) return;
      const mondayMs = getUtcMondayMs(sess.dateISO);
      if (mondayMs === null) return;

      if (match.isVariation) executedVariationCount += 1;
      else executedExactCount += 1;

      executedEntries.push({
        mondayMs,
        yearMonth: sess.dateISO.slice(0, 7),
        lift: match.lift,
        isVariation: match.isVariation,
        volumeKg: Math.round(vol),
        sets: Math.max(1, sess.sets || 1),
        reps: Math.max(1, sess.reps || 1) * Math.max(1, sess.sets || 1),
        exerciseName: sess.liftName,
      });
    });

    const buildExecutedPoints = (withVariations: boolean): WeeklySbdVolumePoint[] => {
      const scoped = executedEntries.filter((e) => withVariations || !e.isVariation);

      if (groupingMode === 'month') {
        const monthMap = new Map<string, Record<MainLift, LiftWeekStats>>();
        scoped.forEach((entry) => {
          let bucket = monthMap.get(entry.yearMonth);
          if (!bucket) {
            bucket = {
              Agachamento: createEmptyLiftStats(),
              Supino: createEmptyLiftStats(),
              Terra: createEmptyLiftStats(),
            };
            monthMap.set(entry.yearMonth, bucket);
          }
          const target = bucket[entry.lift];
          target.volumeKg += entry.volumeKg;
          target.sets += entry.sets;
          target.reps += entry.reps;
          target.sessionsCount += 1;
          if (!target.exercises.includes(entry.exerciseName)) {
            target.exercises.push(entry.exerciseName);
          }
        });

        const sortedMonths = Array.from(monthMap.keys()).sort();
        return sortedMonths.map((ym) => {
          const details = monthMap.get(ym)!;
          const totalKg =
            details.Agachamento.volumeKg + details.Supino.volumeKg + details.Terra.volumeKg;
          return {
            weekKey: ym,
            weekShort: formatYearMonthShort(ym),
            rangeLabel: formatYearMonthShort(ym),
            Agachamento:
              unitMode === 't'
                ? +(details.Agachamento.volumeKg / 1000).toFixed(2)
                : details.Agachamento.volumeKg,
            Supino:
              unitMode === 't'
                ? +(details.Supino.volumeKg / 1000).toFixed(2)
                : details.Supino.volumeKg,
            Terra:
              unitMode === 't'
                ? +(details.Terra.volumeKg / 1000).toFixed(2)
                : details.Terra.volumeKg,
            totalKg,
            _details: details,
          };
        });
      }

      const weekMap = new Map<number, Record<MainLift, LiftWeekStats>>();

      scoped.forEach((entry) => {
        let bucket = weekMap.get(entry.mondayMs);
        if (!bucket) {
          bucket = {
            Agachamento: createEmptyLiftStats(),
            Supino: createEmptyLiftStats(),
            Terra: createEmptyLiftStats(),
          };
          weekMap.set(entry.mondayMs, bucket);
        }
        const target = bucket[entry.lift];
        target.volumeKg += entry.volumeKg;
        target.sets += entry.sets;
        target.reps += entry.reps;
        target.sessionsCount += 1;
        if (!target.exercises.includes(entry.exerciseName)) {
          target.exercises.push(entry.exerciseName);
        }
      });

      const allMondays = Array.from(weekMap.keys()).sort((a, b) => a - b);
      const sortedMondays = monthsRange === 'all' ? allMondays.slice(-24) : allMondays;

      return sortedMondays.map((mondayMs) => {
        const startISO = new Date(mondayMs).toISOString().slice(0, 10);
        const endISO = new Date(mondayMs + 6 * MS_PER_DAY).toISOString().slice(0, 10);
        const details = weekMap.get(mondayMs)!;
        const totalKg =
          details.Agachamento.volumeKg + details.Supino.volumeKg + details.Terra.volumeKg;

        return {
          weekKey: startISO,
          weekShort: formatUtcShortDate(mondayMs),
          rangeLabel: `${formatDateBR(startISO).slice(0, 5)} – ${formatDateBR(endISO).slice(0, 5)}`,
          Agachamento:
            unitMode === 't'
              ? +(details.Agachamento.volumeKg / 1000).toFixed(2)
              : details.Agachamento.volumeKg,
          Supino:
            unitMode === 't'
              ? +(details.Supino.volumeKg / 1000).toFixed(2)
              : details.Supino.volumeKg,
          Terra:
            unitMode === 't'
              ? +(details.Terra.volumeKg / 1000).toFixed(2)
              : details.Terra.volumeKg,
          totalKg,
          _details: details,
        };
      });
    };

    // 2. Build prescribed volume buckets from student.weeks
    let prescribedVariationCount = 0;
    let prescribedExactCount = 0;

    const buildPrescribedPoints = (withVariations: boolean): WeeklySbdVolumePoint[] => {
      const step = getStudentLoadRoundingStep(student);
      const allWeeks = student.weeks || [];
      const weekDates = allWeeks.map((w, idx) => resolveWeekReferenceDate(student, w, idx));
      let weekCutoff: string | null = null;
      if (monthsRange !== 'all' && weekDates.length > 0) {
        const latestWeekISO = weekDates.slice().sort()[weekDates.length - 1];
        const [wy, wm] = latestWeekISO.slice(0, 7).split('-').map(Number);
        const monthsBack = monthsRange === '3m' ? 2 : monthsRange === '6m' ? 5 : 11;
        weekCutoff = new Date(Date.UTC(wy || 2026, (wm || 1) - 1 - monthsBack, 1))
          .toISOString()
          .slice(0, 10);
      }

      const rawWeeksWithIdx = allWeeks
        .map((w, idx) => ({ w, idx, refDate: weekDates[idx] }))
        .filter((item) => !weekCutoff || item.refDate >= weekCutoff);
      const weeksSlice = monthsRange === 'all' ? rawWeeksWithIdx.slice(-24) : rawWeeksWithIdx;

      const perWeekPoints = weeksSlice
        .map(({ w, idx, refDate }) => {
          const details: Record<MainLift, LiftWeekStats> = {
            Agachamento: createEmptyLiftStats(),
            Supino: createEmptyLiftStats(),
            Terra: createEmptyLiftStats(),
          };

          (w.ex || []).forEach((x) => {
            const isCardio = isCardioExercise(x.n, lib);
            const isMob = isMobilityExercise(x.n, lib) || isRpgExercise(x.n, lib);
            const parsed = parseExercisePrescription(x.sr, isCardio, isMob);
            if (parsed.isDuration) return;

            const match = classifySbdLift(x.n);
            if (!match) return;
            if (match.isVariation) prescribedVariationCount += 1;
            else prescribedExactCount += 1;
            if (!withVariations && match.isVariation) return;

            const load = getExerciseLoad(student, x);
            const sets = Math.max(1, parsed.setsCount || 1);
            const reps = Math.max(1, parsed.repsOrMinutes || 1);

            let exVolumeKg = load > 0 ? sets * reps * load : 0;
            let exSets = load > 0 ? sets : 0;
            let exReps = load > 0 ? sets * reps : 0;

            if (x.wl && x.wl.length > 0) {
              x.wl.forEach(([wKg, wR]) => {
                if ((wKg || 0) > 0 && (wR || 0) > 0) {
                  exVolumeKg += wKg * wR;
                  exSets += 1;
                  exReps += wR;
                }
              });
            }

            const boCfg = resolveTopSetBackOffConfig(student, x, load, reps, step);
            if (boCfg.enabled && boCfg.kg > 0) {
              const boSets = Math.max(1, boCfg.sets || 1);
              const boReps = Math.max(1, boCfg.reps || 3);
              exVolumeKg += boSets * boReps * boCfg.kg;
              exSets += boSets;
              exReps += boSets * boReps;
            }

            if (exVolumeKg <= 0) return;

            const target = details[match.lift];
            target.volumeKg += Math.round(exVolumeKg);
            target.sets += exSets;
            target.reps += exReps;
            target.sessionsCount += 1;
            if (!target.exercises.includes(x.n)) {
              target.exercises.push(x.n);
            }
          });

          const totalKg =
            details.Agachamento.volumeKg + details.Supino.volumeKg + details.Terra.volumeKg;
          const weekNum = idx + 1;

          return {
            weekKey: `w-${weekNum}`,
            weekShort: `Sem ${weekNum}`,
            rangeLabel: `Semana ${weekNum}`,
            yearMonth: refDate.slice(0, 7),
            phase: w.ph || 'Acumulação',
            Agachamento:
              unitMode === 't'
                ? +(details.Agachamento.volumeKg / 1000).toFixed(2)
                : details.Agachamento.volumeKg,
            Supino:
              unitMode === 't'
                ? +(details.Supino.volumeKg / 1000).toFixed(2)
                : details.Supino.volumeKg,
            Terra:
              unitMode === 't'
                ? +(details.Terra.volumeKg / 1000).toFixed(2)
                : details.Terra.volumeKg,
            totalKg,
            _details: details,
          };
        })
        .filter((pt) => pt.totalKg > 0);

      if (groupingMode === 'month') {
        const monthMap = new Map<string, Record<MainLift, LiftWeekStats>>();
        perWeekPoints.forEach((wp) => {
          let bucket = monthMap.get(wp.yearMonth);
          if (!bucket) {
            bucket = {
              Agachamento: createEmptyLiftStats(),
              Supino: createEmptyLiftStats(),
              Terra: createEmptyLiftStats(),
            };
            monthMap.set(wp.yearMonth, bucket);
          }
          LIFTS.forEach((lift) => {
            bucket![lift].volumeKg += wp._details[lift].volumeKg;
            bucket![lift].sets += wp._details[lift].sets;
            bucket![lift].reps += wp._details[lift].reps;
            bucket![lift].sessionsCount += wp._details[lift].sessionsCount;
          });
        });

        return Array.from(monthMap.keys())
          .sort()
          .map((ym) => {
            const details = monthMap.get(ym)!;
            const totalKg =
              details.Agachamento.volumeKg + details.Supino.volumeKg + details.Terra.volumeKg;
            return {
              weekKey: ym,
              weekShort: formatYearMonthShort(ym),
              rangeLabel: formatYearMonthShort(ym),
              Agachamento:
                unitMode === 't'
                  ? +(details.Agachamento.volumeKg / 1000).toFixed(2)
                  : details.Agachamento.volumeKg,
              Supino:
                unitMode === 't'
                  ? +(details.Supino.volumeKg / 1000).toFixed(2)
                  : details.Supino.volumeKg,
              Terra:
                unitMode === 't'
                  ? +(details.Terra.volumeKg / 1000).toFixed(2)
                  : details.Terra.volumeKg,
              totalKg,
              _details: details,
            };
          });
      }

      return perWeekPoints;
    };

    const executedPoints = buildExecutedPoints(includeVariations);
    const prescribedPoints = buildPrescribedPoints(includeVariations);

    const effectiveSource: VolumeSourceMode =
      sourceMode === 'executed' && executedPoints.length === 0 && prescribedPoints.length > 0
        ? 'prescribed'
        : sourceMode;

    const activePoints = effectiveSource === 'executed' ? executedPoints : prescribedPoints;
    const grandTotalKg = activePoints.reduce((acc, p) => acc + p.totalKg, 0);

    const summaries = LIFTS.map((lift) => {
      const totalKg = activePoints.reduce((acc, p) => acc + p._details[lift].volumeKg, 0);
      const totalSets = activePoints.reduce((acc, p) => acc + p._details[lift].sets, 0);
      const totalReps = activePoints.reduce((acc, p) => acc + p._details[lift].reps, 0);
      const peakKg = activePoints.reduce(
        (max, p) => Math.max(max, p._details[lift].volumeKg),
        0
      );
      const sharePct = grandTotalKg > 0 ? Math.round((totalKg / grandTotalKg) * 100) : 0;

      return {
        lift,
        totalKg,
        totalTons: +(totalKg / 1000).toFixed(2),
        totalSets,
        totalReps,
        peakKg,
        sharePct,
      };
    });

    const hasVariations =
      effectiveSource === 'executed'
        ? executedVariationCount > 0 && executedExactCount > 0
        : prescribedVariationCount > 0 && prescribedExactCount > 0;

    return {
      points: activePoints,
      executedCount: executedPoints.length,
      prescribedCount: prescribedPoints.length,
      effectiveSource,
      grandTotalKg,
      summaries,
      hasVariations,
    };
  }, [student, lib, sourceMode, unitMode, includeVariations, monthsRange, groupingMode]);

  const toggleLift = (lift: MainLift) => {
    setVisibleLifts((prev) => {
      if (prev.includes(lift)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== lift);
      }
      return LIFTS.filter((item) => prev.includes(item) || item === lift);
    });
  };

  return (
    <div className="card-viking p-5 space-y-4 border-[#d9ac3c]/60">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#d9ac3c] shrink-0" />
            <span>
              {groupingMode === 'month'
                ? 'Volume Mensal Comparativo · Agachamento, Supino e Terra'
                : 'Volume Semanal Comparativo · Agachamento, Supino e Terra'}
            </span>
          </h3>
          <p className="text-xs text-[#ab9a86]">
            {groupingMode === 'month'
              ? 'Comparativo mensal do volume total de treino (séries × repetições × carga) por levantamento básico'
              : 'Comparativo semanal do volume total de treino (séries × repetições × carga) por levantamento básico'}
            {model.points.length > 0 &&
              ` · ${model.points.length} ${
                groupingMode === 'month'
                  ? model.points.length === 1
                    ? 'mês'
                    : 'meses'
                  : model.points.length === 1
                  ? 'semana'
                  : 'semanas'
              }`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Grouping Toggle: Week vs Month */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
            <button
              type="button"
              onClick={() => setGroupingMode('week')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                groupingMode === 'week'
                  ? 'bg-[#d9ac3c] text-black'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              Por Semana
            </button>
            <button
              type="button"
              onClick={() => setGroupingMode('month')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                groupingMode === 'month'
                  ? 'bg-[#d9ac3c] text-black'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              Por Mês
            </button>
          </div>

          {/* Source Toggle: Executed vs Prescribed */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
            <button
              type="button"
              onClick={() => setSourceMode('executed')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                model.effectiveSource === 'executed'
                  ? 'bg-[#d9ac3c] text-black'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
              title="Exibir volume realizado nos treinos e registros"
            >
              Executado
            </button>
            <button
              type="button"
              onClick={() => setSourceMode('prescribed')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                model.effectiveSource === 'prescribed'
                  ? 'bg-[#d9ac3c] text-black'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
              title="Exibir volume planejado nas semanas da periodização"
            >
              Prescrito
            </button>
          </div>

          {/* Unit Toggle: kg vs Toneladas */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
            <button
              type="button"
              onClick={() => setUnitMode('kg')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                unitMode === 'kg'
                  ? 'bg-[#d9ac3c] text-black'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              kg
            </button>
            <button
              type="button"
              onClick={() => setUnitMode('t')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                unitMode === 't'
                  ? 'bg-[#d9ac3c] text-black'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              Toneladas (t)
            </button>
          </div>
        </div>
      </div>

      {/* Lift Filter Chips + Variations Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {LIFTS.map((lift) => {
            const active = visibleLifts.includes(lift);
            const meta = LIFT_META[lift];
            return (
              <button
                key={lift}
                type="button"
                onClick={() => toggleLift(lift)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                  active
                    ? 'bg-[#211312] text-[#f2e8d2] border-[#3b1b18]'
                    : 'bg-[#150c0c]/60 text-[#ab9a86]/60 border-[#3b1b18]/50'
                }`}
                style={active ? { borderColor: meta.barColor } : undefined}
              >
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{
                    backgroundColor: active ? meta.barColor : '#57463e',
                  }}
                />
                <span>{meta.label}</span>
              </button>
            );
          })}

          {visibleLifts.length < LIFTS.length && (
            <button
              type="button"
              onClick={() => setVisibleLifts([...LIFTS])}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-semibold text-[#ab9a86] hover:text-[#f2e8d2] bg-[#150c0c] border border-[#3b1b18] cursor-pointer"
              title="Mostrar todos os 3 levantamentos básicos"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Todos</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setIncludeVariations((v) => !v)}
          className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition-colors cursor-pointer ${
            includeVariations
              ? 'bg-[#d9ac3c]/15 text-[#d9ac3c] border-[#d9ac3c]/50'
              : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
          }`}
          title="Agrupar variações (ex: Agachamento Pausado, Supino Fechado, Terra Sumô) no levantamento básico correspondente"
        >
          {includeVariations ? 'Incluindo variações' : 'Apenas SBD clássico'}
        </button>
      </div>

      {/* Per-Lift Volume Summary Cards */}
      {model.points.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {model.summaries.map((item) => {
            const meta = LIFT_META[item.lift];
            return (
              <div
                key={item.lift}
                className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: meta.barColor }}
                    />
                    <span className="text-[11px] uppercase tracking-wider font-bold text-[#ab9a86] truncate">
                      {item.lift}
                    </span>
                  </div>
                  <strong
                    className="font-cinzel text-lg sm:text-xl font-bold block tabular-nums mt-0.5"
                    style={{ color: meta.textColor }}
                  >
                    {unitMode === 't'
                      ? `${item.totalTons} t`
                      : `${item.totalKg.toLocaleString('pt-BR')} kg`}
                  </strong>
                  <span className="text-[11px] text-[#ab9a86] block tabular-nums">
                    {item.totalSets} séries · {item.totalReps} reps
                  </span>
                </div>
                <div className="text-right tabular-nums shrink-0">
                  <span className="inline-block px-2 py-0.5 rounded-lg bg-[#211312] border border-[#3b1b18] text-[11px] font-bold text-[#f2e8d2]">
                    {item.sharePct}%
                  </span>
                  <span className="block text-[10px] text-[#ab9a86] mt-1">
                    Pico: {unitMode === 't' ? `${(item.peakKg / 1000).toFixed(2)}t` : `${item.peakKg.toLocaleString('pt-BR')}kg`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Comparative Grouped Bar Chart */}
      <div className="pt-1">
        {model.points.length > 0 ? (
          <ResponsiveContainer width="100%" height={300}>
            <BarChart
              data={model.points}
              margin={{ top: 10, right: 16, left: -4, bottom: 5 }}
              barGap={4}
              barCategoryGap="20%"
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" vertical={false} />
              <XAxis
                dataKey="weekShort"
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
                minTickGap={10}
              />
              <YAxis
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
                width={56}
                tickFormatter={(v) => {
                  const num = Number(v);
                  if (unitMode === 't') return `${num}t`;
                  return num >= 1000 ? `${(num / 1000).toFixed(1)}t` : `${num}kg`;
                }}
              />
              <Tooltip
                cursor={{ fill: 'rgba(217, 172, 60, 0.08)' }}
                content={<CustomSbdVolumeTooltip unitMode={unitMode} />}
              />
              <Legend
                wrapperStyle={{ paddingTop: '10px', fontSize: '12px', fontWeight: 'bold' }}
              />
              {visibleLifts.includes('Agachamento') && (
                <Bar
                  dataKey="Agachamento"
                  name="Agachamento"
                  fill={LIFT_META.Agachamento.barColor}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              )}
              {visibleLifts.includes('Supino') && (
                <Bar
                  dataKey="Supino"
                  name="Supino"
                  fill={LIFT_META.Supino.barColor}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              )}
              {visibleLifts.includes('Terra') && (
                <Bar
                  dataKey="Terra"
                  name="Terra"
                  fill={LIFT_META.Terra.barColor}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              )}
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="p-8 text-center text-[#ab9a86] bg-[#211312] rounded-xl border border-[#3b1b18] space-y-3">
            <p className="text-xs sm:text-sm">
              Nenhum registro semanal de volume encontrado para Agachamento, Supino ou Terra.
            </p>
            {onLogFirstLoad && (
              <button
                type="button"
                onClick={onLogFirstLoad}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Registrar Primeira Carga</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
