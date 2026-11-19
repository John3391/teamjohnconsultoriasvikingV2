import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Calendar, Crown, Dumbbell, Flame, Users } from 'lucide-react';
import { TeamStore } from '../types';
import { extractUnifiedExerciseSessions } from '../utils/performance';
import { getLocalDateISO, shiftLocalDateISO } from '../utils/nutrition';

interface WeeklyPerformanceSummaryCardProps {
  store: TeamStore;
  onSelectStudent?: (studentId: string, view: 'per' | 'evol') => void;
}

interface StudentWeeklyVolumeRow {
  studentId: string;
  studentName: string;
  shortName: string;
  studentMod: string;
  photo: string | null;
  tonnageKg: number;
  tonnageTons: number;
  setsCount: number;
  sessionsCount: number;
  activeDays: number;
  avgRpe: number | null;
  sharePct: number;
  rank: number;
  [key: string]: string | number | null;
}

interface DailyClanVolumeRow {
  dateISO: string;
  dayLabel: string;
  isToday: boolean;
  tonnageKg: number;
  tonnageTons: number;
  activeAthletes: number;
  setsCount: number;
  [key: string]: string | number | boolean;
}

const WEEKDAY_SHORT_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const formatShortName = (fullName: string): string => {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return fullName.slice(0, 14);
  const first = parts[0];
  const lastInitial = parts[parts.length - 1][0] || '';
  const combined = `${first} ${lastInitial}.`;
  return combined.length > 15 ? `${first.slice(0, 11)} ${lastInitial}.` : combined;
};

const getRankBarColor = (rank: number, tonnageKg: number): string => {
  if (tonnageKg <= 0) return '#3b1b18';
  if (rank === 1) return '#d9ac3c'; // Viking Gold
  if (rank === 2) return '#34d399'; // Emerald
  if (rank === 3) return '#38bdf8'; // Sky Cyan
  return '#b88a22'; // Warm Gold
};

interface StudentBarTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: StudentWeeklyVolumeRow }>;
}

const StudentBarTooltip: React.FC<StudentBarTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="bg-[#150c0c]/95 border border-[#d9ac3c]/85 rounded-xl p-3 shadow-2xl min-w-[210px] text-xs space-y-1.5">
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#3b1b18]">
        <div className="min-w-0">
          <strong className="font-bold text-[#f2e8d2] block truncate">
            #{row.rank} · {row.studentName}
          </strong>
          <span className="text-[10px] text-[#ab9a86]">{row.studentMod}</span>
        </div>
        <span className="px-1.5 py-0.5 rounded bg-[#d9ac3c]/15 border border-[#d9ac3c]/45 text-[10px] font-bold text-[#d9ac3c] tabular-nums">
          {row.sharePct}% do clã
        </span>
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Volume Levantado</span>
        <strong className="font-mono text-[#d9ac3c]">
          {row.tonnageKg.toLocaleString('pt-BR')} kg ({row.tonnageTons.toFixed(2)} t)
        </strong>
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Frequência (7d)</span>
        <span className="font-semibold text-emerald-400">
          {row.activeDays}/7 dias · {row.setsCount} séries
        </span>
      </div>

      {row.avgRpe !== null && (
        <div className="flex items-center justify-between gap-3 tabular-nums">
          <span className="text-[#ab9a86]">RPE Médio</span>
          <span className="font-bold text-[#f2e8d2]">RPE {row.avgRpe}</span>
        </div>
      )}
    </div>
  );
};

interface DailyBarTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: DailyClanVolumeRow }>;
}

const DailyBarTooltip: React.FC<DailyBarTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="bg-[#150c0c]/95 border border-[#d9ac3c]/85 rounded-xl p-2.5 shadow-2xl min-w-[185px] text-xs space-y-1">
      <div className="pb-1 border-b border-[#3b1b18] flex items-center justify-between gap-2">
        <strong className="font-bold text-[#f2e8d2]">{row.dayLabel}</strong>
        {row.isToday && (
          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-[10px] font-bold text-emerald-300">
            Hoje
          </span>
        )}
      </div>
      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Carga Total</span>
        <strong className="font-mono text-[#d9ac3c]">
          {row.tonnageKg.toLocaleString('pt-BR')} kg ({row.tonnageTons.toFixed(2)} t)
        </strong>
      </div>
      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Atletas ativos</span>
        <span className="font-semibold text-emerald-400">
          {row.activeAthletes} · {row.setsCount} séries
        </span>
      </div>
    </div>
  );
};

export const WeeklyPerformanceSummaryCard: React.FC<WeeklyPerformanceSummaryCardProps> = ({
  store,
  onSelectStudent,
}) => {
  const [chartTab, setChartTab] = useState<'ranking' | 'daily'>('ranking');
  const [unitMode, setUnitMode] = useState<'t' | 'kg'>('t');

  const todayISO = useMemo(() => getLocalDateISO(), []);
  const startISO = useMemo(() => shiftLocalDateISO(todayISO, -6), [todayISO]);

  const model = useMemo(() => {
    const dayMap = new Map<
      string,
      { tonnageKg: number; setsCount: number; athleteIds: Set<string> }
    >();

    for (let i = 0; i < 7; i++) {
      const d = shiftLocalDateISO(startISO, i);
      dayMap.set(d, { tonnageKg: 0, setsCount: 0, athleteIds: new Set() });
    }

    const rawRows = store.students.map((student) => {
      const sessions = extractUnifiedExerciseSessions(student, store.lib).filter(
        (s) => s.dateISO >= startISO && s.dateISO <= todayISO && s.tonnageKg > 0
      );

      let tonnageKg = 0;
      let setsCount = 0;
      const activeDaySet = new Set<string>();
      const rpes: number[] = [];

      sessions.forEach((sess) => {
        tonnageKg += sess.tonnageKg;
        setsCount += sess.sets;
        activeDaySet.add(sess.dateISO);
        if (sess.avgRpe !== null && Number.isFinite(sess.avgRpe)) {
          rpes.push(sess.avgRpe);
        }

        const bucket = dayMap.get(sess.dateISO);
        if (bucket) {
          bucket.tonnageKg += sess.tonnageKg;
          bucket.setsCount += sess.sets;
          bucket.athleteIds.add(student.id);
        }
      });

      const avgRpe =
        rpes.length > 0
          ? Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 10) / 10
          : null;

      return {
        studentId: student.id,
        studentName: student.name,
        shortName: formatShortName(student.name),
        studentMod: student.mod,
        photo: student.photo,
        tonnageKg: Math.round(tonnageKg),
        tonnageTons: +(tonnageKg / 1000).toFixed(2),
        setsCount,
        sessionsCount: sessions.length,
        activeDays: activeDaySet.size,
        avgRpe,
      };
    });

    const totalTeamKg = rawRows.reduce((acc, r) => acc + r.tonnageKg, 0);
    const totalTeamTons = +(totalTeamKg / 1000).toFixed(2);
    const totalTeamSets = rawRows.reduce((acc, r) => acc + r.setsCount, 0);

    const sortedRows: StudentWeeklyVolumeRow[] = [...rawRows]
      .sort((a, b) => {
        if (b.tonnageKg !== a.tonnageKg) return b.tonnageKg - a.tonnageKg;
        if (b.activeDays !== a.activeDays) return b.activeDays - a.activeDays;
        return a.studentName.localeCompare(b.studentName);
      })
      .map((row, idx) => ({
        ...row,
        rank: idx + 1,
        sharePct: totalTeamKg > 0 ? Math.round((row.tonnageKg / totalTeamKg) * 100) : 0,
      }));

    const activeAthletesRows = sortedRows.filter((r) => r.tonnageKg > 0);
    const displayRankingRows =
      activeAthletesRows.length > 0 ? activeAthletesRows.slice(0, 10) : sortedRows.slice(0, 8);

    const dailyRows: DailyClanVolumeRow[] = Array.from(dayMap.entries()).map(([dateISO, d]) => {
      const [y, m, day] = dateISO.split('-').map(Number);
      const dt = new Date(y || 2026, (m || 1) - 1, day || 1, 12, 0, 0);
      const isToday = dateISO === todayISO;
      const dayLabel = isToday ? 'Hoje' : `${WEEKDAY_SHORT_PT[dt.getDay()]} ${String(day).padStart(2, '0')}`;
      return {
        dateISO,
        dayLabel,
        isToday,
        tonnageKg: Math.round(d.tonnageKg),
        tonnageTons: +(d.tonnageKg / 1000).toFixed(2),
        activeAthletes: d.athleteIds.size,
        setsCount: d.setsCount,
      };
    });

    const leader = activeAthletesRows[0] || null;
    const activeCount = activeAthletesRows.length;

    return {
      totalTeamKg,
      totalTeamTons,
      totalTeamSets,
      activeCount,
      leader,
      sortedRows,
      displayRankingRows,
      dailyRows,
    };
  }, [store.students, store.lib, startISO, todayISO]);

  const dataKey = unitMode === 't' ? 'tonnageTons' : 'tonnageKg';
  const rankingChartHeight = Math.max(220, model.displayRankingRows.length * 38 + 30);

  return (
    <div className="card-viking p-4 sm:p-5 space-y-4 border-[#d9ac3c]/60">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-[#3b1b18]">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40 shrink-0 mt-0.5">
            <BarChart3 className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
                Resumo de Performance Semanal
              </h3>
              <span className="px-2 py-0.5 rounded-md bg-[#2a2008] border border-[#d9ac3c]/45 text-[10px] font-bold uppercase tracking-wider text-[#d9ac3c]">
                Últimos 7 dias
              </span>
            </div>
            <p className="text-xs text-[#ab9a86] mt-0.5">
              Volume total de carga levantada (séries × reps × kg) por aluno na última semana — identifique rapidamente quem mais treinou.
            </p>
          </div>
        </div>

        {/* View & Unit Controls */}
        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-xs">
            <button
              type="button"
              onClick={() => setChartTab('ranking')}
              className={`min-h-[34px] px-2.5 py-1 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                chartTab === 'ranking'
                  ? 'bg-[#d9ac3c] text-black shadow'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Por Aluno</span>
            </button>
            <button
              type="button"
              onClick={() => setChartTab('daily')}
              className={`min-h-[34px] px-2.5 py-1 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                chartTab === 'daily'
                  ? 'bg-[#d9ac3c] text-black shadow'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Por Dia</span>
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-xs">
            <button
              type="button"
              onClick={() => setUnitMode('t')}
              className={`min-h-[34px] px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                unitMode === 't'
                  ? 'bg-[#d9ac3c] text-black'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              t
            </button>
            <button
              type="button"
              onClick={() => setUnitMode('kg')}
              className={`min-h-[34px] px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                unitMode === 'kg'
                  ? 'bg-[#d9ac3c] text-black'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              kg
            </button>
          </div>
        </div>
      </div>

      {/* 3 Quick Highlight KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#ab9a86] block">
              Carga Levantada (7d)
            </span>
            <strong className="font-cinzel text-lg sm:text-xl font-bold text-[#d9ac3c] tabular-nums block">
              {unitMode === 't'
                ? `${model.totalTeamTons.toLocaleString('pt-BR')} t`
                : `${model.totalTeamKg.toLocaleString('pt-BR')} kg`}
            </strong>
            <span className="text-[11px] text-[#ab9a86] tabular-nums">
              {model.totalTeamSets.toLocaleString('pt-BR')} séries executadas
            </span>
          </div>
          <span className="p-2.5 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/35 shrink-0">
            <Dumbbell className="w-4 h-4" />
          </span>
        </div>

        <div className="p-3 rounded-xl bg-[#160d0d] border border-[#d9ac3c]/40 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#d9ac3c] block">
              Quem Mais Treinou (7d)
            </span>
            {model.leader ? (
              <>
                <strong className="text-sm font-bold text-[#f2e8d2] truncate block">
                  {model.leader.studentName}
                </strong>
                <span className="text-[11px] text-emerald-400 font-semibold tabular-nums block">
                  {unitMode === 't'
                    ? `${model.leader.tonnageTons.toFixed(2)} t`
                    : `${model.leader.tonnageKg.toLocaleString('pt-BR')} kg`}{' '}
                  · {model.leader.activeDays}d ativos
                </span>
              </>
            ) : (
              <span className="text-xs text-[#ab9a86] block pt-0.5">
                Sem cargas registradas nos últimos 7 dias
              </span>
            )}
          </div>
          <span className="p-2.5 rounded-xl bg-[#d9ac3c]/20 text-[#d9ac3c] border border-[#d9ac3c]/45 shrink-0">
            <Crown className="w-4 h-4" />
          </span>
        </div>

        <div className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#ab9a86] block">
              Atletas com Carga (7d)
            </span>
            <strong className="font-cinzel text-lg sm:text-xl font-bold text-emerald-400 tabular-nums block">
              {model.activeCount} / {store.students.length}
            </strong>
            <span className="text-[11px] text-[#ab9a86]">
              {store.students.length > 0
                ? `${Math.round((model.activeCount / store.students.length) * 100)}% do clã com registro`
                : 'Nenhum aluno cadastrado'}
            </span>
          </div>
          <span className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/35 shrink-0">
            <Flame className="w-4 h-4" />
          </span>
        </div>
      </div>

      {/* Recharts Visualization */}
      {store.students.length === 0 ? (
        <div className="p-6 rounded-xl bg-[#160d0d] border border-[#3b1b18] text-center text-xs text-[#ab9a86]">
          Cadastre alunos e treinos para visualizar o volume semanal levantado.
        </div>
      ) : model.totalTeamKg === 0 ? (
        <div className="p-6 rounded-xl bg-[#160d0d] border border-[#3b1b18] text-center space-y-1.5">
          <p className="text-xs font-semibold text-[#f2e8d2]">
            Nenhuma carga levantada foi registrada nos últimos 7 dias.
          </p>
          <p className="text-[11px] text-[#ab9a86]">
            Assim que os alunos concluírem séries ou registrarem cargas no app, o ranking semanal aparecerá automaticamente aqui.
          </p>
        </div>
      ) : chartTab === 'ranking' ? (
        <div className="space-y-3">
          <div className="w-full min-w-0" style={{ height: rankingChartHeight }}>
            <ResponsiveContainer width="100%" height={rankingChartHeight}>
              <BarChart
                data={model.displayRankingRows}
                layout="vertical"
                margin={{ top: 6, right: 54, left: 4, bottom: 6 }}
                barCategoryGap="22%"
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" horizontal={false} />
                <XAxis
                  type="number"
                  stroke="#ab9a86"
                  fontSize={11}
                  tickLine={false}
                  axisLine={{ stroke: '#3b1b18' }}
                  tickFormatter={(val) =>
                    unitMode === 't'
                      ? `${Number(val).toFixed(1)}t`
                      : val >= 1000
                      ? `${(Number(val) / 1000).toFixed(1).replace('.0', '')}k`
                      : `${val}`
                  }
                />
                <YAxis
                  type="category"
                  dataKey="shortName"
                  width={108}
                  stroke="#f2e8d2"
                  fontSize={11}
                  tickLine={false}
                  axisLine={{ stroke: '#3b1b18' }}
                />
                <Tooltip
                  content={<StudentBarTooltip />}
                  cursor={{ fill: 'rgba(217, 172, 60, 0.08)' }}
                />
                <Bar
                  dataKey={dataKey}
                  radius={[0, 6, 6, 0]}
                  isAnimationActive={false}
                  cursor="pointer"
                  onClick={(entry) => {
                    const row = entry as unknown as StudentWeeklyVolumeRow;
                    if (row?.studentId && onSelectStudent) {
                      onSelectStudent(row.studentId, 'evol');
                    }
                  }}
                >
                  {model.displayRankingRows.map((row) => (
                    <Cell
                      key={row.studentId}
                      fill={getRankBarColor(row.rank, row.tonnageKg)}
                    />
                  ))}
                  <LabelList
                    dataKey={dataKey}
                    position="right"
                    fill="#f2e8d2"
                    fontSize={10}
                    fontWeight={700}
                    formatter={(val) => {
                      const num = Number(val) || 0;
                      return unitMode === 't'
                        ? `${num.toFixed(1)} t`
                        : `${Math.round(num).toLocaleString('pt-BR')} kg`;
                    }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Clickable Athlete Quick Chips */}
          {onSelectStudent && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#3b1b18]/70 text-[11px]">
              <span className="text-[#ab9a86] font-semibold mr-1">Top semana:</span>
              {model.displayRankingRows.slice(0, 5).map((row) => (
                <button
                  key={row.studentId}
                  type="button"
                  onClick={() => onSelectStudent(row.studentId, 'evol')}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#160d0d] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: getRankBarColor(row.rank, row.tonnageKg) }}
                  />
                  <span className="font-semibold truncate max-w-[130px]">
                    #{row.rank} {row.shortName}
                  </span>
                  <span className="text-[#d9ac3c] font-mono font-bold tabular-nums">
                    {unitMode === 't'
                      ? `${row.tonnageTons.toFixed(1)}t`
                      : `${row.tonnageKg.toLocaleString('pt-BR')}kg`}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="w-full min-w-0 h-[240px]">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart
              data={model.dailyRows}
              margin={{ top: 14, right: 12, left: 4, bottom: 4 }}
              barCategoryGap="24%"
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" vertical={false} />
              <XAxis
                dataKey="dayLabel"
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
                axisLine={{ stroke: '#3b1b18' }}
              />
              <YAxis
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
                width={56}
                tickFormatter={(val) =>
                  unitMode === 't'
                    ? `${Number(val).toFixed(1)}t`
                    : val >= 1000
                    ? `${(Number(val) / 1000).toFixed(1).replace('.0', '')}k`
                    : `${val}`
                }
              />
              <Tooltip
                content={<DailyBarTooltip />}
                cursor={{ fill: 'rgba(217, 172, 60, 0.08)' }}
              />
              <Bar dataKey={dataKey} radius={[6, 6, 0, 0]} isAnimationActive={false}>
                {model.dailyRows.map((day) => (
                  <Cell
                    key={day.dateISO}
                    fill={day.isToday ? '#34d399' : '#d9ac3c'}
                    fillOpacity={day.tonnageKg > 0 ? 1 : 0.25}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};
