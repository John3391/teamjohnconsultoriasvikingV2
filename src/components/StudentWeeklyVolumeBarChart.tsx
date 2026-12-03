import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Minus,
  TrendingUp,
  User,
  Users,
} from 'lucide-react';
import { Student, TeamStore } from '../types';
import { formatDateBR } from '../utils/calc';
import {
  calculateStudentVolumeSummary,
  extractUnifiedExerciseSessions,
  StudentVolumeSummary,
} from '../utils/performance';

interface StudentWeeklyVolumeBarChartProps {
  store: TeamStore;
  students: Student[];
  onSelectStudent?: (studentId: string, view: 'per' | 'evol' | 'perfil') => void;
}

type ChartMode = 'individual' | 'compare';
type MetricMode = 't' | 'kg' | 'sets';
type SourceFilterMode = 'both' | 'executed' | 'prescribed';
type WeekWindowMode = '8' | '12' | 'all';

interface IndividualWeekPoint {
  weekKey: string;
  weekLabel: string;
  phase: string;
  intensityPct: number;
  prescribedValue: number;
  executedValue: number;
  prescribedKg: number;
  executedKg: number;
  setsPrescribed: number;
  setsExecuted: number;
  repsCount: number;
  avgRpe: number | null;
  adherencePct: number;
  exercisesCount: number;
  dateRangeHint?: string;
}

interface CompareStudentSeries {
  studentId: string;
  studentName: string;
  shortName: string;
  studentMod: string;
  color: string;
  totalKg: number;
}

interface CompareWeekPoint {
  weekLabel: string;
  weekIndex: number;
  [studentKey: string]: string | number;
}

const COMPARE_COLORS = [
  '#d9ac3c', // Viking Gold
  '#34d399', // Emerald
  '#6fa8bf', // Nordic Steel Blue
  '#f87171', // Crimson Coral
  '#a78bfa', // Violet
] as const;

const MS_PER_DAY = 86400000;

const getUtcMondayISO = (dateISO: string): string | null => {
  if (!/^\d{4}-\d{2}-\d{2}/.test(dateISO)) return null;
  const [y, m, d] = dateISO.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay() || 7;
  const mondayMs = dt.getTime() - (day - 1) * MS_PER_DAY;
  return new Date(mondayMs).toISOString().slice(0, 10);
};

const formatShortName = (fullName: string): string => {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return fullName.slice(0, 14);
  const first = parts[0];
  const lastInitial = parts[parts.length - 1][0] || '';
  const combined = `${first} ${lastInitial}.`;
  return combined.length > 15 ? `${first.slice(0, 11)} ${lastInitial}.` : combined;
};

const formatMetricValue = (val: number, metric: MetricMode, compact = false): string => {
  if (metric === 'sets') {
    return `${Math.round(val)} sér.`;
  }
  if (metric === 't') {
    const rounded = compact ? Number(val.toFixed(1)) : Number(val.toFixed(2));
    return `${rounded.toLocaleString('pt-BR')} t`;
  }
  return `${Math.round(val).toLocaleString('pt-BR')} kg`;
};

const buildStudentWeeklyPoints = (
  student: Student,
  summary: StudentVolumeSummary,
  lib: TeamStore['lib'],
  metric: MetricMode
): IndividualWeekPoint[] => {
  const weekPoints: IndividualWeekPoint[] = summary.weeks
    .filter(
      (w) => w.prescribedVolumeKg > 0 || w.executedVolumeKg > 0 || w.setsCount > 0 || w.executedSetsCount > 0
    )
    .map((w) => {
      const prescribedValue =
        metric === 'sets'
          ? w.setsCount
          : metric === 't'
          ? +(w.prescribedVolumeKg / 1000).toFixed(2)
          : w.prescribedVolumeKg;
      const executedValue =
        metric === 'sets'
          ? w.executedSetsCount
          : metric === 't'
          ? +(w.executedVolumeKg / 1000).toFixed(2)
          : w.executedVolumeKg;
      const adherencePct =
        w.prescribedVolumeKg > 0
          ? Math.min(100, Math.round((w.executedVolumeKg / w.prescribedVolumeKg) * 100))
          : w.executedVolumeKg > 0
          ? 100
          : 0;

      return {
        weekKey: `w-${w.weekIndex}`,
        weekLabel: w.weekLabel,
        phase: w.phase,
        intensityPct: w.intensityPct,
        prescribedValue,
        executedValue,
        prescribedKg: w.prescribedVolumeKg,
        executedKg: w.executedVolumeKg,
        setsPrescribed: w.setsCount,
        setsExecuted: w.executedSetsCount,
        repsCount: w.repsCount,
        avgRpe: w.avgRpe,
        adherencePct,
        exercisesCount: w.exercisesCount,
      };
    });

  if (weekPoints.length > 0) {
    return weekPoints;
  }

  // Fallback for students who only have logged sessions without periodization weeks
  const sessions = extractUnifiedExerciseSessions(student, lib).filter((s) => s.tonnageKg > 0);
  if (sessions.length === 0) return [];

  const mondayMap = new Map<
    string,
    { tonnageKg: number; sets: number; reps: number; rpes: number[]; exercises: Set<string> }
  >();

  sessions.forEach((sess) => {
    const mondayISO = getUtcMondayISO(sess.dateISO);
    if (!mondayISO) return;
    const prev = mondayMap.get(mondayISO) || {
      tonnageKg: 0,
      sets: 0,
      reps: 0,
      rpes: [],
      exercises: new Set<string>(),
    };
    prev.tonnageKg += sess.tonnageKg;
    prev.sets += sess.sets;
    prev.reps += sess.sets * sess.reps;
    if (sess.avgRpe !== null && Number.isFinite(sess.avgRpe)) {
      prev.rpes.push(sess.avgRpe);
    }
    prev.exercises.add(sess.liftName);
    mondayMap.set(mondayISO, prev);
  });

  return Array.from(mondayMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([mondayISO, stats], idx) => {
      const execKg = Math.round(stats.tonnageKg);
      const execValue =
        metric === 'sets' ? stats.sets : metric === 't' ? +(execKg / 1000).toFixed(2) : execKg;
      const avgRpe =
        stats.rpes.length > 0
          ? Math.round((stats.rpes.reduce((a, b) => a + b, 0) / stats.rpes.length) * 10) / 10
          : null;

      return {
        weekKey: mondayISO,
        weekLabel: formatDateBR(mondayISO).slice(0, 5) || `Sem ${idx + 1}`,
        phase: 'Registros',
        intensityPct: 0,
        prescribedValue: 0,
        executedValue: execValue,
        prescribedKg: 0,
        executedKg: execKg,
        setsPrescribed: 0,
        setsExecuted: stats.sets,
        repsCount: stats.reps,
        avgRpe,
        adherencePct: 100,
        exercisesCount: stats.exercises.size,
        dateRangeHint: `Semana de ${formatDateBR(mondayISO)}`,
      };
    });
};

interface IndividualTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: IndividualWeekPoint }>;
  metric: MetricMode;
}

const IndividualVolumeTooltip: React.FC<IndividualTooltipProps> = ({
  active,
  payload,
  metric,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="bg-[#150c0c]/95 border border-[#d9ac3c]/80 rounded-xl p-3 shadow-2xl min-w-[230px] text-xs space-y-1.5">
      <div className="flex items-center justify-between gap-3 pb-1.5 border-b border-[#3b1b18]">
        <strong className="font-cinzel font-bold text-[#f2e8d2]">
          {pt.dateRangeHint || pt.weekLabel}
        </strong>
        <span className="text-[11px] font-semibold text-[#d9ac3c]">
          {pt.phase}
          {pt.intensityPct > 0 ? ` · ${pt.intensityPct}%` : ''}
        </span>
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Volume Prescrito</span>
        <strong className="font-mono text-[#d9ac3c]">
          {metric === 'sets'
            ? `${pt.setsPrescribed} séries`
            : `${pt.prescribedKg.toLocaleString('pt-BR')} kg (${(pt.prescribedKg / 1000).toFixed(2)} t)`}
        </strong>
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Volume Realizado</span>
        <strong className="font-mono text-emerald-400">
          {metric === 'sets'
            ? `${pt.setsExecuted} séries`
            : `${pt.executedKg.toLocaleString('pt-BR')} kg (${(pt.executedKg / 1000).toFixed(2)} t)`}
        </strong>
      </div>

      <div className="pt-1.5 border-t border-[#3b1b18] flex items-center justify-between gap-3 text-[11px] text-[#ab9a86] tabular-nums">
        <span>
          {pt.setsExecuted}/{pt.setsPrescribed || pt.setsExecuted} séries · {pt.exercisesCount} ex.
        </span>
        <span className="font-semibold text-[#f2e8d2]">
          Adesão {pt.adherencePct}%
          {pt.avgRpe !== null ? ` · RPE ${pt.avgRpe}` : ''}
        </span>
      </div>
    </div>
  );
};

interface CompareTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
    dataKey?: string | number;
  }>;
  label?: string;
  metric: MetricMode;
}

const CompareVolumeTooltip: React.FC<CompareTooltipProps> = ({
  active,
  payload,
  label,
  metric,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const sorted = [...payload].sort((a, b) => Number(b.value || 0) - Number(a.value || 0));

  return (
    <div className="bg-[#150c0c]/95 border border-[#d9ac3c]/80 rounded-xl p-3 shadow-2xl min-w-[225px] text-xs space-y-1.5">
      <div className="pb-1.5 border-b border-[#3b1b18] flex items-center justify-between gap-2">
        <strong className="font-cinzel font-bold text-[#f2e8d2]">{label}</strong>
        <span className="text-[11px] text-[#ab9a86]">Volume Semanal</span>
      </div>

      <div className="space-y-1">
        {sorted.map((entry) => {
          const val = Number(entry.value || 0);
          return (
            <div
              key={String(entry.dataKey || entry.name)}
              className="flex items-center justify-between gap-3 tabular-nums"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: entry.color || '#d9ac3c' }}
                />
                <span className="text-[#f2e8d2] truncate">{entry.name}</span>
              </div>
              <strong className="font-mono text-[#d9ac3c] shrink-0">
                {formatMetricValue(val, metric)}
              </strong>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const StudentWeeklyVolumeBarChart: React.FC<StudentWeeklyVolumeBarChartProps> = ({
  store,
  students,
  onSelectStudent,
}) => {
  const [chartMode, setChartMode] = useState<ChartMode>('individual');
  const [metric, setMetric] = useState<MetricMode>('t');
  const [sourceFilter, setSourceFilter] = useState<SourceFilterMode>('both');
  const [weekWindow, setWeekWindow] = useState<WeekWindowMode>('12');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [compareStudentIds, setCompareStudentIds] = useState<string[]>([]);

  const studentSummaries = useMemo(() => {
    return students.map((student) => {
      const summary = calculateStudentVolumeSummary(student, store.lib);
      const points = buildStudentWeeklyPoints(student, summary, store.lib, metric);
      const totalExecutedKg = points.reduce((acc, p) => acc + p.executedKg, 0);
      const totalPrescribedKg = points.reduce((acc, p) => acc + p.prescribedKg, 0);
      return {
        student,
        summary,
        points,
        hasData: points.length > 0,
        rankScore: totalExecutedKg * 2 + totalPrescribedKg + points.length * 100,
      };
    });
  }, [students, store.lib, metric]);

  const rankedForDefault = useMemo(() => {
    return [...studentSummaries].sort((a, b) => {
      if (b.rankScore !== a.rankScore) return b.rankScore - a.rankScore;
      return a.student.name.localeCompare(b.student.name);
    });
  }, [studentSummaries]);

  const activeStudentRecord = useMemo(() => {
    if (studentSummaries.length === 0) return null;
    const found = studentSummaries.find((item) => item.student.id === selectedStudentId);
    if (found) return found;
    return rankedForDefault[0] || studentSummaries[0];
  }, [studentSummaries, selectedStudentId, rankedForDefault]);

  useEffect(() => {
    if (
      students.length > 0 &&
      (!selectedStudentId || !students.some((s) => s.id === selectedStudentId))
    ) {
      const preferred = rankedForDefault[0]?.student.id || students[0].id;
      setSelectedStudentId(preferred);
    }
  }, [students, selectedStudentId, rankedForDefault]);

  // Keep compare selection synced with valid filtered students (up to 5 top athletes by default)
  const effectiveCompareIds = useMemo(() => {
    const validIds = new Set(students.map((s) => s.id));
    const currentValid = compareStudentIds.filter((id) => validIds.has(id));
    if (currentValid.length > 0) return currentValid.slice(0, 5);
    return rankedForDefault
      .filter((item) => item.hasData)
      .slice(0, 5)
      .map((item) => item.student.id);
  }, [students, compareStudentIds, rankedForDefault]);

  const toggleCompareStudent = (studentId: string) => {
    setCompareStudentIds((prev) => {
      const base = prev.length > 0 ? prev : effectiveCompareIds;
      if (base.includes(studentId)) {
        if (base.length <= 1) return base;
        return base.filter((id) => id !== studentId);
      }
      if (base.length >= 5) {
        return [...base.slice(1), studentId];
      }
      return [...base, studentId];
    });
  };

  // Individual Chart Data & Summary KPIs
  const individualView = useMemo(() => {
    if (!activeStudentRecord) {
      return {
        points: [] as IndividualWeekPoint[],
        totalPrescribedKg: 0,
        totalExecutedKg: 0,
        totalSetsExecuted: 0,
        totalSetsPrescribed: 0,
        peakWeek: null as IndividualWeekPoint | null,
        deltaPct: null as number | null,
        avgWeeklyKg: 0,
      };
    }

    const allPoints = activeStudentRecord.points;
    const sliced =
      weekWindow === '8'
        ? allPoints.slice(-8)
        : weekWindow === '12'
        ? allPoints.slice(-12)
        : allPoints;

    const totalPrescribedKg = sliced.reduce((acc, p) => acc + p.prescribedKg, 0);
    const totalExecutedKg = sliced.reduce((acc, p) => acc + p.executedKg, 0);
    const totalSetsExecuted = sliced.reduce((acc, p) => acc + p.setsExecuted, 0);
    const totalSetsPrescribed = sliced.reduce((acc, p) => acc + p.setsPrescribed, 0);

    const compareSource =
      sourceFilter === 'prescribed'
        ? 'prescribed'
        : sourceFilter === 'executed'
        ? 'executed'
        : totalExecutedKg > 0
        ? 'executed'
        : 'prescribed';

    let peakWeek: IndividualWeekPoint | null = null;
    sliced.forEach((p) => {
      const val = compareSource === 'executed' ? p.executedValue : p.prescribedValue;
      const peakVal = peakWeek
        ? compareSource === 'executed'
          ? peakWeek.executedValue
          : peakWeek.prescribedValue
        : -1;
      if (val > peakVal) peakWeek = p;
    });

    let deltaPct: number | null = null;
    if (sliced.length >= 2) {
      const prevPt = sliced[sliced.length - 2];
      const currPt = sliced[sliced.length - 1];
      const prevVal = compareSource === 'executed' ? prevPt.executedKg : prevPt.prescribedKg;
      const currVal = compareSource === 'executed' ? currPt.executedKg : currPt.prescribedKg;
      if (prevVal > 0) {
        deltaPct = Math.round(((currVal - prevVal) / prevVal) * 100);
      }
    }

    const activeWeeksCount = sliced.length;
    const avgWeeklyKg =
      activeWeeksCount > 0
        ? Math.round((compareSource === 'executed' ? totalExecutedKg : totalPrescribedKg) / activeWeeksCount)
        : 0;

    return {
      points: sliced,
      totalPrescribedKg,
      totalExecutedKg,
      totalSetsExecuted,
      totalSetsPrescribed,
      peakWeek,
      deltaPct,
      avgWeeklyKg,
    };
  }, [activeStudentRecord, weekWindow, sourceFilter]);

  // Comparative Multi-Student Weekly Chart Data
  const compareView = useMemo(() => {
    const selectedRecords: { rec: (typeof studentSummaries)[number]; color: string }[] = [];
    effectiveCompareIds.forEach((id, idx) => {
      const rec = studentSummaries.find((item) => item.student.id === id);
      if (rec) {
        selectedRecords.push({
          rec,
          color: COMPARE_COLORS[idx % COMPARE_COLORS.length],
        });
      }
    });

    const maxWeeks = Math.max(0, ...selectedRecords.map((item) => item.rec.points.length));
    const windowSize = weekWindow === '8' ? 8 : weekWindow === '12' ? 12 : maxWeeks;
    const startIdx = Math.max(0, maxWeeks - windowSize);

    const series: CompareStudentSeries[] = selectedRecords.map(({ rec, color }) => ({
      studentId: rec.student.id,
      studentName: rec.student.name,
      shortName: formatShortName(rec.student.name),
      studentMod: rec.student.mod,
      color,
      totalKg: rec.points.reduce(
        (acc, p) =>
          acc + (sourceFilter === 'prescribed' ? p.prescribedKg : p.executedKg || p.prescribedKg),
        0
      ),
    }));

    const points: CompareWeekPoint[] = [];
    for (let i = startIdx; i < maxWeeks; i++) {
      const row: CompareWeekPoint = {
        weekLabel: `Sem ${i + 1}`,
        weekIndex: i,
      };
      selectedRecords.forEach(({ rec }) => {
        const pt = rec.points[i];
        const key = `st_${rec.student.id}`;
        if (!pt) {
          row[key] = 0;
          return;
        }
        if (sourceFilter === 'prescribed') {
          row[key] = pt.prescribedValue;
        } else if (sourceFilter === 'executed') {
          row[key] = pt.executedValue;
        } else {
          row[key] = pt.executedValue > 0 ? pt.executedValue : pt.prescribedValue;
        }
      });
      points.push(row);
    }

    return { series, points };
  }, [effectiveCompareIds, studentSummaries, weekWindow, sourceFilter]);

  const currentStudentIndex = activeStudentRecord
    ? students.findIndex((s) => s.id === activeStudentRecord.student.id)
    : -1;

  const handleCycleStudent = (dir: -1 | 1) => {
    if (students.length <= 1 || currentStudentIndex < 0) return;
    const nextIndex = (currentStudentIndex + dir + students.length) % students.length;
    setSelectedStudentId(students[nextIndex].id);
  };

  return (
    <section
      className="card-viking p-4 sm:p-5 space-y-4 border-[#d9ac3c]/60 min-w-0"
      aria-label="Evolução dos volumes de treino semanais por aluno"
    >
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-[#3b1b18]">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/35 shrink-0 mt-0.5">
            <BarChart3 className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
              Evolução Semanal de Volume por Aluno
            </h3>
            <p className="text-xs text-[#ab9a86] mt-0.5">
              Acompanhamento semana a semana da carga total levantada (séries × reps × kg) e séries concluídas
            </p>
          </div>
        </div>

        {/* Interactive Mode & Unit Segmented Controls */}
        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-xs">
            <button
              type="button"
              onClick={() => setChartMode('individual')}
              className={`min-h-[36px] px-3 py-1 rounded-lg font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                chartMode === 'individual'
                  ? 'bg-[#d9ac3c] text-[#17130a]'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              <User className="w-3.5 h-3.5 shrink-0" />
              <span>Por Aluno</span>
            </button>
            <button
              type="button"
              onClick={() => setChartMode('compare')}
              className={`min-h-[36px] px-3 py-1 rounded-lg font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                chartMode === 'compare'
                  ? 'bg-[#d9ac3c] text-[#17130a]'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>Comparar Alunos</span>
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-xs">
            {(
              [
                { id: 't', label: 't' },
                { id: 'kg', label: 'kg' },
                { id: 'sets', label: 'Séries' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMetric(opt.id)}
                className={`min-h-[36px] px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  metric === opt.id
                    ? 'bg-[#d9ac3c] text-[#17130a]'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Filter & Student Selector Toolbar */}
      {students.length > 0 && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          {chartMode === 'individual' ? (
            <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
              <label
                htmlFor="painel-weekly-volume-student"
                className="text-xs font-semibold text-[#ab9a86] shrink-0"
              >
                Aluno:
              </label>
              <div className="flex items-center gap-1.5 min-w-0 flex-1 sm:max-w-xs">
                <button
                  type="button"
                  onClick={() => handleCycleStudent(-1)}
                  disabled={students.length <= 1}
                  aria-label="Aluno anterior"
                  className="min-h-[38px] min-w-[38px] rounded-xl bg-[#160d0d] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] flex items-center justify-center cursor-pointer disabled:opacity-40 transition-colors shrink-0"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <select
                  id="painel-weekly-volume-student"
                  value={activeStudentRecord?.student.id || ''}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="w-full min-w-0 flex-1 min-h-[38px] px-3 py-1.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] truncate focus:outline-none"
                >
                  {studentSummaries.map((item) => (
                    <option key={item.student.id} value={item.student.id}>
                      {item.student.name} ({item.points.length} sem.)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleCycleStudent(1)}
                  disabled={students.length <= 1}
                  aria-label="Próximo aluno"
                  className="min-h-[38px] min-w-[38px] rounded-xl bg-[#160d0d] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] flex items-center justify-center cursor-pointer disabled:opacity-40 transition-colors shrink-0"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {activeStudentRecord && onSelectStudent && (
                <button
                  type="button"
                  onClick={() => onSelectStudent(activeStudentRecord.student.id, 'per')}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#d9ac3c] flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors shrink-0"
                >
                  <span>Abrir Treinos</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5 flex-1">
              <span className="text-xs font-semibold text-[#ab9a86] mr-1">
                Comparar (até 5):
              </span>
              {rankedForDefault.slice(0, 10).map((item) => {
                const idxInCompare = effectiveCompareIds.indexOf(item.student.id);
                const isSelected = idxInCompare >= 0;
                const chipColor = isSelected
                  ? COMPARE_COLORS[idxInCompare % COMPARE_COLORS.length]
                  : '#57463e';
                return (
                  <button
                    key={item.student.id}
                    type="button"
                    onClick={() => toggleCompareStudent(item.student.id)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold border flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'bg-[#211312] text-[#f2e8d2]'
                        : 'bg-[#160d0d] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                    }`}
                    style={isSelected ? { borderColor: chipColor } : undefined}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: chipColor }}
                    />
                    <span className="truncate max-w-[110px]">
                      {formatShortName(item.student.name)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Source & Week Range Controls */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-xs">
              {(chartMode === 'individual'
                ? ([
                    { id: 'both', label: 'Ambos' },
                    { id: 'executed', label: 'Realizado' },
                    { id: 'prescribed', label: 'Prescrito' },
                  ] as const)
                : ([
                    { id: 'executed', label: 'Realizado' },
                    { id: 'prescribed', label: 'Prescrito' },
                  ] as const)
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSourceFilter(opt.id)}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    (chartMode === 'compare' && sourceFilter === 'both'
                      ? opt.id === 'executed'
                      : sourceFilter === opt.id)
                      ? 'bg-[#211312] text-[#d9ac3c] border border-[#d9ac3c]/50'
                      : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-xs">
              {(
                [
                  { id: '8', label: '8 sem' },
                  { id: '12', label: '12 sem' },
                  { id: 'all', label: 'Tudo' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setWeekWindow(opt.id)}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    weekWindow === opt.id
                      ? 'bg-[#211312] text-[#f2e8d2] border border-[#d9ac3c]/50'
                      : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Individual Student Summary Metrics Strip */}
      {chartMode === 'individual' && activeStudentRecord && individualView.points.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
            <span className="text-[11px] font-semibold text-[#ab9a86] block">
              Volume Prescrito
            </span>
            <strong className="font-cinzel text-lg font-bold text-[#d9ac3c] tabular-nums block mt-0.5">
              {metric === 'sets'
                ? `${individualView.totalSetsPrescribed} séries`
                : metric === 't'
                ? `${(individualView.totalPrescribedKg / 1000).toFixed(2)} t`
                : `${individualView.totalPrescribedKg.toLocaleString('pt-BR')} kg`}
            </strong>
            <span className="text-[11px] text-[#ab9a86] tabular-nums">
              {individualView.points.length} semana(s) no recorte
            </span>
          </div>

          <div className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
            <span className="text-[11px] font-semibold text-[#ab9a86] block">
              Volume Realizado
            </span>
            <strong className="font-cinzel text-lg font-bold text-emerald-400 tabular-nums block mt-0.5">
              {metric === 'sets'
                ? `${individualView.totalSetsExecuted} séries`
                : metric === 't'
                ? `${(individualView.totalExecutedKg / 1000).toFixed(2)} t`
                : `${individualView.totalExecutedKg.toLocaleString('pt-BR')} kg`}
            </strong>
            <span className="text-[11px] text-[#ab9a86] tabular-nums">
              Média {metric === 't' ? `${(individualView.avgWeeklyKg / 1000).toFixed(2)} t/sem` : `${individualView.avgWeeklyKg.toLocaleString('pt-BR')} kg/sem`}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
            <span className="text-[11px] font-semibold text-[#ab9a86] block">
              Pico Semanal
            </span>
            <strong className="font-cinzel text-lg font-bold text-[#f2e8d2] tabular-nums block mt-0.5">
              {individualView.peakWeek
                ? formatMetricValue(
                    sourceFilter === 'prescribed'
                      ? individualView.peakWeek.prescribedValue
                      : individualView.peakWeek.executedValue || individualView.peakWeek.prescribedValue,
                    metric
                  )
                : '—'}
            </strong>
            <span className="text-[11px] text-[#ab9a86] tabular-nums">
              {individualView.peakWeek
                ? `${individualView.peakWeek.weekLabel} · ${individualView.peakWeek.phase}`
                : 'Sem pico registrado'}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
            <span className="text-[11px] font-semibold text-[#ab9a86] block">
              Evolução Última Semana
            </span>
            <div className="flex items-center gap-1.5 mt-0.5 tabular-nums">
              {individualView.deltaPct === null ? (
                <strong className="font-cinzel text-lg font-bold text-[#ab9a86] flex items-center gap-1">
                  <Minus className="w-4 h-4" /> Base
                </strong>
              ) : individualView.deltaPct >= 0 ? (
                <strong className="font-cinzel text-lg font-bold text-emerald-400 flex items-center gap-1">
                  <ArrowUpRight className="w-4 h-4" /> +{individualView.deltaPct}%
                </strong>
              ) : (
                <strong className="font-cinzel text-lg font-bold text-[#f87171] flex items-center gap-1">
                  <ArrowDownRight className="w-4 h-4" /> {individualView.deltaPct}%
                </strong>
              )}
            </div>
            <span className="text-[11px] text-[#ab9a86] tabular-nums">
              {activeStudentRecord.student.mod} · {activeStudentRecord.summary.adherencePct}% adesão
            </span>
          </div>
        </div>
      )}

      {/* Recharts BarChart Viewport */}
      {students.length === 0 ? (
        <div className="p-6 rounded-xl bg-[#160d0d] border border-[#3b1b18] text-center text-xs text-[#ab9a86]">
          Cadastre ou ajuste os filtros de alunos para acompanhar a evolução semanal dos volumes de treino.
        </div>
      ) : chartMode === 'individual' ? (
        individualView.points.length > 0 ? (
          <div className="w-full min-w-0 h-[290px] sm:h-[310px] pt-1">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={individualView.points}
                margin={{ top: 10, right: 12, left: -4, bottom: 4 }}
                barGap={4}
                barCategoryGap="22%"
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" vertical={false} />
                <XAxis
                  dataKey="weekLabel"
                  stroke="#ab9a86"
                  fontSize={11}
                  tickLine={false}
                  axisLine={{ stroke: '#3b1b18' }}
                  minTickGap={8}
                />
                <YAxis
                  stroke="#ab9a86"
                  fontSize={11}
                  tickLine={false}
                  axisLine={{ stroke: '#3b1b18' }}
                  width={54}
                  tickFormatter={(val) => {
                    const num = Number(val);
                    if (metric === 'sets') return `${num}`;
                    if (metric === 't') return `${num.toFixed(1)}t`;
                    return num >= 1000 ? `${(num / 1000).toFixed(1).replace('.0', '')}k` : `${num}`;
                  }}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(217, 172, 60, 0.08)' }}
                  content={<IndividualVolumeTooltip metric={metric} />}
                />
                <Legend
                  wrapperStyle={{ paddingTop: '8px', fontSize: '12px', fontWeight: '600' }}
                />
                {(sourceFilter === 'both' || sourceFilter === 'prescribed') && (
                  <Bar
                    dataKey="prescribedValue"
                    name={metric === 'sets' ? 'Séries Prescritas' : 'Volume Prescrito'}
                    fill="#d9ac3c"
                    radius={[5, 5, 0, 0]}
                    maxBarSize={34}
                    isAnimationActive={false}
                  />
                )}
                {(sourceFilter === 'both' || sourceFilter === 'executed') && (
                  <Bar
                    dataKey="executedValue"
                    name={metric === 'sets' ? 'Séries Realizadas' : 'Volume Realizado'}
                    fill="#34d399"
                    radius={[5, 5, 0, 0]}
                    maxBarSize={34}
                    isAnimationActive={false}
                  />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="p-6 rounded-xl bg-[#160d0d] border border-[#3b1b18] text-center space-y-2.5">
            <p className="text-xs sm:text-sm font-semibold text-[#f2e8d2]">
              {activeStudentRecord?.student.name} ainda não possui semanas ou cargas registradas.
            </p>
            <p className="text-xs text-[#ab9a86]">
              Prescreva semanas na periodização ou aguarde o aluno registrar os treinos para visualizar a evolução por barras.
            </p>
            {activeStudentRecord && onSelectStudent && (
              <button
                type="button"
                onClick={() => onSelectStudent(activeStudentRecord.student.id, 'per')}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#d9ac3c] text-[#17130a] text-xs font-bold inline-flex items-center gap-1.5 hover:brightness-110 cursor-pointer"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Prescrever Treino</span>
              </button>
            )}
          </div>
        )
      ) : compareView.points.length > 0 && compareView.series.length > 0 ? (
        <div className="w-full min-w-0 h-[300px] sm:h-[320px] pt-1">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart
              data={compareView.points}
              margin={{ top: 10, right: 12, left: -4, bottom: 4 }}
              barGap={3}
              barCategoryGap="18%"
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" vertical={false} />
              <XAxis
                dataKey="weekLabel"
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
                axisLine={{ stroke: '#3b1b18' }}
                minTickGap={8}
              />
              <YAxis
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
                axisLine={{ stroke: '#3b1b18' }}
                width={54}
                tickFormatter={(val) => {
                  const num = Number(val);
                  if (metric === 'sets') return `${num}`;
                  if (metric === 't') return `${num.toFixed(1)}t`;
                  return num >= 1000 ? `${(num / 1000).toFixed(1).replace('.0', '')}k` : `${num}`;
                }}
              />
              <Tooltip
                cursor={{ fill: 'rgba(217, 172, 60, 0.08)' }}
                content={<CompareVolumeTooltip metric={metric} />}
              />
              <Legend
                wrapperStyle={{ paddingTop: '8px', fontSize: '12px', fontWeight: '600' }}
              />
              {compareView.series.map((series) => (
                <Bar
                  key={series.studentId}
                  dataKey={`st_${series.studentId}`}
                  name={series.shortName}
                  fill={series.color}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={24}
                  isAnimationActive={false}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="p-6 rounded-xl bg-[#160d0d] border border-[#3b1b18] text-center text-xs text-[#ab9a86]">
          Nenhum dos alunos selecionados possui semanas com volume calculado para comparação.
        </div>
      )}
    </section>
  );
};
