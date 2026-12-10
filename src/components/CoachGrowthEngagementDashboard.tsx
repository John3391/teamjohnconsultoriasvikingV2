import React, { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, TrendingUp, Users, Zap } from 'lucide-react';
import { Student, TeamStore } from '../types';
import { iso } from '../utils/calc';
import {
  calculateStudentVolumeSummary,
  extractUnifiedExerciseSessions,
} from '../utils/performance';

interface CoachGrowthEngagementDashboardProps {
  store: TeamStore;
}

type DashboardRangeMonths = 6 | 12;

interface MonthlyGrowthEngagementPoint {
  monthKey: string;
  monthLabel: string;
  isCurrent: boolean;
  newStudents: number;
  newStudentNames: string[];
  totalStudents: number;
  activeStudents: number;
  engagementPct: number;
  totalSessions: number;
  avgSessionsPerStudent: number;
}

const MONTH_ABBR_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

const VALID_DATE_PREFIX_RE = /^\d{4}-\d{2}-\d{2}/;

const toMonthIndex = (monthKey: string): number => {
  const [y, m] = monthKey.split('-').map(Number);
  return (y || 2026) * 12 + ((m || 1) - 1);
};

const fromMonthIndex = (idx: number): string => {
  const y = Math.floor(idx / 12);
  const m = (idx % 12) + 1;
  return `${y}-${String(m).padStart(2, '0')}`;
};

const formatMonthShort = (monthKey: string): string => {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return monthKey;
  return `${MONTH_ABBR_PT[m - 1]}/${String(y).slice(-2)}`;
};

const resolveStudentJoinMonthKey = (student: Student, fallbackMonthKey: string): string => {
  const candidates: string[] = [];

  if (student.pay?.start && VALID_DATE_PREFIX_RE.test(student.pay.start)) {
    candidates.push(student.pay.start.slice(0, 7));
  }
  if (student.ps && VALID_DATE_PREFIX_RE.test(student.ps)) {
    candidates.push(student.ps.slice(0, 7));
  }
  (student.pay?.hist || []).forEach((h) => {
    if (h.d && VALID_DATE_PREFIX_RE.test(h.d)) {
      candidates.push(h.d.slice(0, 7));
    }
  });
  (student.activityDates || []).forEach((d) => {
    if (d && VALID_DATE_PREFIX_RE.test(d)) {
      candidates.push(d.slice(0, 7));
    }
  });
  (student.logs || []).forEach((l) => {
    if (l.d && VALID_DATE_PREFIX_RE.test(l.d)) {
      candidates.push(l.d.slice(0, 7));
    }
  });

  if (candidates.length === 0) return fallbackMonthKey;
  candidates.sort();
  return candidates[0];
};

const collectStudentWorkoutDaysByMonth = (
  student: Student,
  lib: TeamStore['lib']
): Map<string, Set<string>> => {
  const byMonth = new Map<string, Set<string>>();

  const addDate = (dateStr?: string) => {
    if (!dateStr || !VALID_DATE_PREFIX_RE.test(dateStr)) return;
    const clean = dateStr.slice(0, 10);
    const mKey = clean.slice(0, 7);
    let set = byMonth.get(mKey);
    if (!set) {
      set = new Set<string>();
      byMonth.set(mKey, set);
    }
    set.add(clean);
  };

  (student.activityDates || []).forEach((d) => addDate(d));
  addDate(student.lastWorkoutDate);

  (student.logs || []).forEach((l) => {
    if (l.kind === 'diario' || l.l === 'Diário de Bordo' || l.source === 'assessment') return;
    addDate(l.d);
  });

  const sessions = extractUnifiedExerciseSessions(student, lib);
  sessions.forEach((sess) => {
    if (sess.source !== 'assessment' && (sess.sets > 0 || sess.tonnageKg > 0)) {
      addDate(sess.dateISO);
    }
  });

  return byMonth;
};

interface GrowthTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: MonthlyGrowthEngagementPoint }>;
}

const GrowthChartTooltip: React.FC<GrowthTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="bg-[#150c0c]/95 border border-[#d9ac3c]/80 rounded-xl p-3 shadow-xl min-w-[215px] max-w-[270px] text-xs space-y-1.5">
      <div className="pb-1.5 border-b border-[#3b1b18] flex items-center justify-between gap-2">
        <strong className="font-cinzel font-bold text-[#f2e8d2]">{pt.monthLabel}</strong>
        {pt.isCurrent && (
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#d9ac3c]">
            Mês atual
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Novos alunos</span>
        <strong className="font-mono text-[#d9ac3c]">+{pt.newStudents}</strong>
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Base acumulada</span>
        <strong className="font-mono text-emerald-400">{pt.totalStudents} aluno(s)</strong>
      </div>

      {pt.newStudentNames.length > 0 && (
        <div className="pt-1 border-t border-[#3b1b18]/80 text-[11px] text-[#f2e8d2]">
          <span className="text-[#ab9a86] block mb-0.5">Entradas no mês:</span>
          <span className="block leading-snug">
            {pt.newStudentNames.slice(0, 4).join(', ')}
            {pt.newStudentNames.length > 4
              ? ` e +${pt.newStudentNames.length - 4}`
              : ''}
          </span>
        </div>
      )}
    </div>
  );
};

const EngagementChartTooltip: React.FC<GrowthTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="bg-[#150c0c]/95 border border-[#6fa8bf]/80 rounded-xl p-3 shadow-xl min-w-[220px] text-xs space-y-1.5">
      <div className="pb-1.5 border-b border-[#3b1b18] flex items-center justify-between gap-2">
        <strong className="font-cinzel font-bold text-[#f2e8d2]">{pt.monthLabel}</strong>
        {pt.isCurrent && (
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#6fa8bf]">
            Mês atual
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Engajamento mensal</span>
        <strong className="font-mono text-[#6fa8bf]">{pt.engagementPct}%</strong>
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Alunos ativos no mês</span>
        <strong className="font-mono text-emerald-400">
          {pt.activeStudents} / {pt.totalStudents}
        </strong>
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Média de treinos / aluno</span>
        <strong className="font-mono text-[#d9ac3c]">
          {pt.avgSessionsPerStudent.toFixed(1)} treinos
        </strong>
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums text-[11px] pt-1 border-t border-[#3b1b18]/80">
        <span className="text-[#ab9a86]">Sessões registradas</span>
        <span className="text-[#f2e8d2] font-semibold">{pt.totalSessions}</span>
      </div>
    </div>
  );
};

export const CoachGrowthEngagementDashboard: React.FC<CoachGrowthEngagementDashboardProps> = ({
  store,
}) => {
  const [rangeMonths, setRangeMonths] = useState<DashboardRangeMonths>(6);
  const students = store.students || [];

  const analytics = useMemo(() => {
    const todayStr = iso(new Date());
    const currentMonthKey = todayStr.slice(0, 7);
    const currentMonthIdx = toMonthIndex(currentMonthKey);

    const monthKeys = Array.from({ length: rangeMonths }, (_, i) =>
      fromMonthIndex(currentMonthIdx - (rangeMonths - 1 - i))
    );

    const studentRecords = students.map((student) => ({
      student,
      joinMonthKey: resolveStudentJoinMonthKey(student, currentMonthKey),
      workoutDaysByMonth: collectStudentWorkoutDaysByMonth(student, store.lib),
    }));

    const points: MonthlyGrowthEngagementPoint[] = monthKeys.map((mKey) => {
      const joinedThisMonth = studentRecords.filter((r) => r.joinMonthKey === mKey);
      const rosterUpToMonth = studentRecords.filter((r) => r.joinMonthKey <= mKey);

      let activeStudents = 0;
      let totalSessions = 0;

      rosterUpToMonth.forEach((rec) => {
        const daysSet = rec.workoutDaysByMonth.get(mKey);
        const count = daysSet ? daysSet.size : 0;
        if (count > 0) {
          activeStudents += 1;
          totalSessions += count;
        }
      });

      const totalStudents = rosterUpToMonth.length;
      const engagementPct =
        totalStudents > 0 ? Math.round((activeStudents / totalStudents) * 100) : 0;
      const avgSessionsPerStudent =
        totalStudents > 0 ? Math.round((totalSessions / totalStudents) * 10) / 10 : 0;

      return {
        monthKey: mKey,
        monthLabel: formatMonthShort(mKey),
        isCurrent: mKey === currentMonthKey,
        newStudents: joinedThisMonth.length,
        newStudentNames: joinedThisMonth.map((r) => r.student.name),
        totalStudents,
        activeStudents,
        engagementPct,
        totalSessions,
        avgSessionsPerStudent,
      };
    });

    const totalNewInRange = points.reduce((acc, p) => acc + p.newStudents, 0);
    const startRosterCount = points[0]?.totalStudents ?? 0;
    const endRosterCount = students.length;
    const baseBeforeRange = Math.max(0, endRosterCount - totalNewInRange);
    const growthPct =
      baseBeforeRange > 0
        ? Math.round((totalNewInRange / baseBeforeRange) * 100)
        : totalNewInRange > 0
        ? 100
        : 0;

    const monthsWithRoster = points.filter((p) => p.totalStudents > 0);
    const avgMonthlyEngagementPct =
      monthsWithRoster.length > 0
        ? Math.round(
            monthsWithRoster.reduce((acc, p) => acc + p.engagementPct, 0) /
              monthsWithRoster.length
          )
        : 0;

    const avgMonthlySessionsPerStudent =
      monthsWithRoster.length > 0
        ? Math.round(
            (monthsWithRoster.reduce((acc, p) => acc + p.avgSessionsPerStudent, 0) /
              monthsWithRoster.length) *
              10
          ) / 10
        : 0;

    // Prescribed set adherence across current students
    let prescribedSetsSum = 0;
    let executedSetsSum = 0;
    students.forEach((s) => {
      const vol = calculateStudentVolumeSummary(s, store.lib);
      prescribedSetsSum += vol.totalSetsPrescribed;
      executedSetsSum += vol.totalSetsExecuted;
    });
    const avgPrescriptionAdherencePct =
      prescribedSetsSum > 0
        ? Math.min(100, Math.round((executedSetsSum / prescribedSetsSum) * 100))
        : 0;

    const currentPoint = points[points.length - 1];

    return {
      points,
      totalNewInRange,
      startRosterCount,
      endRosterCount,
      growthPct,
      avgMonthlyEngagementPct,
      avgMonthlySessionsPerStudent,
      avgPrescriptionAdherencePct,
      prescribedSetsSum,
      executedSetsSum,
      currentPoint,
    };
  }, [students, store.lib, rangeMonths]);

  return (
    <section className="card-viking p-4 sm:p-5 space-y-4 border-[#d9ac3c]/50">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#3b1b18]">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#d9ac3c] block">
            Painel Analítico · Crescimento &amp; Engajamento
          </span>
          <h3 className="font-cinzel text-base md:text-lg font-bold text-[#f2e8d2] mt-0.5">
            Crescimento Mensal de Alunos &amp; Engajamento nos Treinos
          </h3>
          <p className="text-xs text-[#ab9a86]">
            Evolução mensal de novas entradas no clã, base acumulada e frequência média de treinos registrados
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18] self-start sm:self-auto shrink-0">
          {([6, 12] as const).map((months) => (
            <button
              key={months}
              type="button"
              onClick={() => setRangeMonths(months)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                rangeMonths === months
                  ? 'bg-[#d9ac3c] text-[#17130a]'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              Últimos {months} meses
            </button>
          ))}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[11px] font-semibold text-[#ab9a86] block">
              Novos Alunos ({rangeMonths}m)
            </span>
            <strong className="font-cinzel text-xl sm:text-2xl font-bold text-[#d9ac3c] tabular-nums block mt-0.5">
              +{analytics.totalNewInRange}
            </strong>
            <span className="text-[11px] text-[#ab9a86] tabular-nums">
              {analytics.growthPct > 0 ? `+${analytics.growthPct}%` : '0%'} no período ·{' '}
              {analytics.endRosterCount} no clã
            </span>
          </div>
          <span className="p-2.5 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/35 shrink-0">
            <TrendingUp className="w-4 h-4" />
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[11px] font-semibold text-[#ab9a86] block">
              Engajamento Médio Mensal
            </span>
            <strong className="font-cinzel text-xl sm:text-2xl font-bold text-[#6fa8bf] tabular-nums block mt-0.5">
              {analytics.avgMonthlyEngagementPct}%
            </strong>
            <span className="text-[11px] text-[#ab9a86] tabular-nums">
              Mês atual: {analytics.currentPoint?.engagementPct ?? 0}% (
              {analytics.currentPoint?.activeStudents ?? 0}/
              {analytics.currentPoint?.totalStudents ?? 0})
            </span>
          </div>
          <span className="p-2.5 rounded-xl bg-[#6fa8bf]/15 text-[#6fa8bf] border border-[#6fa8bf]/35 shrink-0">
            <Users className="w-4 h-4" />
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[11px] font-semibold text-[#ab9a86] block">
              Média de Treinos / Aluno
            </span>
            <strong className="font-cinzel text-xl sm:text-2xl font-bold text-emerald-400 tabular-nums block mt-0.5">
              {analytics.avgMonthlySessionsPerStudent.toFixed(1)}
            </strong>
            <span className="text-[11px] text-[#ab9a86] tabular-nums">
              sessões por aluno/mês ({analytics.currentPoint?.totalSessions ?? 0} este mês)
            </span>
          </div>
          <span className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/35 shrink-0">
            <Activity className="w-4 h-4" />
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[11px] font-semibold text-[#ab9a86] block">
              Adesão às Séries Prescritas
            </span>
            <strong className="font-cinzel text-xl sm:text-2xl font-bold text-[#f2e8d2] tabular-nums block mt-0.5">
              {analytics.avgPrescriptionAdherencePct}%
            </strong>
            <span className="text-[11px] text-[#ab9a86] tabular-nums">
              {analytics.executedSetsSum} de {analytics.prescribedSetsSum} séries concluídas
            </span>
          </div>
          <span className="p-2.5 rounded-xl bg-[#211312] text-[#d9ac3c] border border-[#3b1b18] shrink-0">
            <Zap className="w-4 h-4" />
          </span>
        </div>
      </div>

      {/* Dual Charts Grid */}
      {students.length === 0 ? (
        <div className="p-6 rounded-xl bg-[#160d0d] border border-[#3b1b18] text-center space-y-1.5">
          <p className="text-sm font-semibold text-[#f2e8d2]">
            Nenhum aluno cadastrado para os filtros selecionados.
          </p>
          <p className="text-xs text-[#ab9a86]">
            Limpe os filtros ou cadastre novos alunos para acompanhar a curva de crescimento e engajamento mensal.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Chart 1: Crescimento Mensal de Novos Alunos + Base Acumulada */}
          <div className="p-4 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-cinzel text-sm font-bold text-[#d9ac3c]">
                  Crescimento Mensal de Alunos
                </h4>
                <p className="text-[11px] text-[#ab9a86]">
                  Novas entradas no mês (barras) e total acumulado (linha)
                </p>
              </div>
              <span className="text-[11px] font-semibold text-emerald-400 tabular-nums">
                +{analytics.currentPoint?.newStudents ?? 0} este mês
              </span>
            </div>

            <div className="w-full h-[250px] min-w-0">
              <ResponsiveContainer width="100%" height={250} minWidth={0}>
                <ComposedChart
                  data={analytics.points}
                  margin={{ top: 10, right: 12, left: -12, bottom: 2 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" vertical={false} />
                  <XAxis
                    dataKey="monthLabel"
                    stroke="#ab9a86"
                    fontSize={11}
                    tickLine={false}
                    axisLine={{ stroke: '#3b1b18' }}
                  />
                  <YAxis
                    yAxisId="left"
                    allowDecimals={false}
                    stroke="#d9ac3c"
                    fontSize={11}
                    tickLine={false}
                    axisLine={{ stroke: '#3b1b18' }}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    allowDecimals={false}
                    stroke="#34d399"
                    fontSize={11}
                    tickLine={false}
                    axisLine={{ stroke: '#3b1b18' }}
                  />
                  <Tooltip
                    content={<GrowthChartTooltip />}
                    cursor={{ fill: 'rgba(217, 172, 60, 0.08)' }}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: '11px', color: '#ab9a86', paddingTop: '6px' }}
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="newStudents"
                    name="Novos Alunos"
                    fill="#d9ac3c"
                    radius={[5, 5, 0, 0]}
                    maxBarSize={32}
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="totalStudents"
                    name="Base Acumulada"
                    stroke="#34d399"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#34d399', stroke: '#150c0c', strokeWidth: 1.5 }}
                    activeDot={{ r: 5 }}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Chart 2: Média de Engajamento nos Treinos */}
          <div className="p-4 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-cinzel text-sm font-bold text-[#6fa8bf]">
                  Média de Engajamento nos Treinos
                </h4>
                <p className="text-[11px] text-[#ab9a86]">
                  % de alunos ativos no mês e média de sessões por aluno
                </p>
              </div>
              <span className="text-[11px] font-semibold text-[#6fa8bf] tabular-nums">
                Média {analytics.avgMonthlyEngagementPct}% ·{' '}
                {analytics.avgMonthlySessionsPerStudent.toFixed(1)} treinos/aluno
              </span>
            </div>

            <div className="w-full h-[250px] min-w-0">
              <ResponsiveContainer width="100%" height={250} minWidth={0}>
                <ComposedChart
                  data={analytics.points}
                  margin={{ top: 10, right: 12, left: -10, bottom: 2 }}
                >
                  <defs>
                    <linearGradient id="engagementAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6fa8bf" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#6fa8bf" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" vertical={false} />
                  <XAxis
                    dataKey="monthLabel"
                    stroke="#ab9a86"
                    fontSize={11}
                    tickLine={false}
                    axisLine={{ stroke: '#3b1b18' }}
                  />
                  <YAxis
                    yAxisId="pct"
                    domain={[0, 100]}
                    stroke="#6fa8bf"
                    fontSize={11}
                    tickLine={false}
                    axisLine={{ stroke: '#3b1b18' }}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <YAxis
                    yAxisId="sessions"
                    orientation="right"
                    stroke="#d9ac3c"
                    fontSize={11}
                    tickLine={false}
                    axisLine={{ stroke: '#3b1b18' }}
                  />
                  <Tooltip
                    content={<EngagementChartTooltip />}
                    cursor={{ fill: 'rgba(111, 168, 191, 0.08)' }}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: '11px', color: '#ab9a86', paddingTop: '6px' }}
                  />
                  <Bar
                    yAxisId="sessions"
                    dataKey="avgSessionsPerStudent"
                    name="Treinos / Aluno"
                    fill="#d9ac3c"
                    fillOpacity={0.55}
                    radius={[5, 5, 0, 0]}
                    maxBarSize={28}
                    isAnimationActive={false}
                  />
                  <Area
                    yAxisId="pct"
                    type="monotone"
                    dataKey="engagementPct"
                    name="% Engajamento"
                    stroke="#6fa8bf"
                    strokeWidth={2.5}
                    fill="url(#engagementAreaGrad)"
                    dot={{ r: 3.5, fill: '#6fa8bf', stroke: '#150c0c', strokeWidth: 1.5 }}
                    activeDot={{ r: 5 }}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
