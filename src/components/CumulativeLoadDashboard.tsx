import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  TrendingUp,
  ArrowUpRight,
  ArrowDownRight,
  ChevronRight,
  BarChart3,
  Layers,
  Calendar,
} from 'lucide-react';
import { ExerciseLibraryItem, Student } from '../types';
import { calculateStudentVolumeSummary, WeekVolumeData } from '../utils/performance';

interface CumulativeLoadDashboardProps {
  student: Student;
  lib: ExerciseLibraryItem[];
  onSelectWeek?: (weekIndex: number) => void;
  onNavigateToPeriodizacao?: () => void;
}

type ChartMode = 'acumulado' | 'combinado';
type RangeFilter = '4' | '8' | '12' | 'all';
type LoadUnit = 't' | 'kg';

interface CumulativeChartDatum {
  weekIndex: number;
  weekLabel: string;
  shortLabel: string;
  phase: string;
  weeklyExecutedKg: number;
  weeklyPrescribedKg: number;
  cumulativeExecutedKg: number;
  cumulativePrescribedKg: number;
  weeklyExecutedVal: number;
  weeklyPrescribedVal: number;
  cumulativeExecutedVal: number;
  cumulativePrescribedVal: number;
  executedSetsCount: number;
  setsCount: number;
  adherencePct: number;
  avgRpe: number | null;
  isFinished: boolean;
}

const formatLoad = (kg: number, unit: LoadUnit): string => {
  if (!Number.isFinite(kg) || kg <= 0) {
    return unit === 't' ? '0,0 t' : '0 kg';
  }
  if (unit === 't') {
    const tons = kg / 1000;
    const decimals = tons >= 100 ? 1 : 2;
    return `${tons.toLocaleString('pt-BR', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })} t`;
  }
  return `${Math.round(kg).toLocaleString('pt-BR')} kg`;
};

const formatAxisTick = (val: number, unit: LoadUnit): string => {
  if (!Number.isFinite(val)) return '';
  if (unit === 't') {
    if (val === 0) return '0';
    return val >= 10 ? `${Math.round(val)}t` : `${val.toFixed(1).replace('.', ',')}t`;
  }
  if (val >= 1000) {
    const k = val / 1000;
    return k >= 10 ? `${Math.round(k)}k` : `${k.toFixed(1).replace('.', ',')}k`;
  }
  return `${Math.round(val)}`;
};

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: CumulativeChartDatum }>;
  unit: LoadUnit;
}

const CumulativeLoadTooltip: React.FC<CustomTooltipProps> = ({ active, payload, unit }) => {
  if (!active || !payload || payload.length === 0) return null;
  const d = payload[0]?.payload;
  if (!d) return null;

  return (
    <div className="rounded-xl bg-[#120909]/95 border border-[#d9ac3c]/50 px-3.5 py-2.5 shadow-xl text-xs min-w-[210px] space-y-2">
      <div className="border-b border-[#3b1b18] pb-1.5">
        <div className="font-cinzel font-bold text-[#f2e8d2] text-sm">
          Semana {d.weekIndex + 1}
        </div>
        <div className="text-[11px] text-[#ab9a86] truncate">
          {d.phase || 'Fase Geral'}
        </div>
      </div>

      <div className="space-y-1 tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-[#d9ac3c] font-semibold">
            <span className="w-2 h-2 rounded-full bg-[#d9ac3c]" />
            Acumulado Realizado
          </span>
          <strong className="text-[#f2e8d2]">
            {formatLoad(d.cumulativeExecutedKg, unit)}
          </strong>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-[#6fa8bf]">
            <span className="w-2 h-2 rounded-full bg-[#6fa8bf]" />
            Acumulado Prescrito
          </span>
          <span className="text-[#e7decb]">
            {formatLoad(d.cumulativePrescribedKg, unit)}
          </span>
        </div>

        <div className="pt-1 mt-1 border-t border-[#3b1b18]/80 space-y-1">
          <div className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-emerald-400">
              <span className="w-2 h-2 rounded-sm bg-emerald-400" />
              Carga da Semana
            </span>
            <strong className="text-emerald-300">
              {formatLoad(d.weeklyExecutedKg, unit)}
            </strong>
          </div>

          <div className="flex items-center justify-between gap-4 text-[#ab9a86]">
            <span>Prescrito na Semana</span>
            <span>{formatLoad(d.weeklyPrescribedKg, unit)}</span>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 pt-1.5 border-t border-[#3b1b18] text-[11px] text-[#ab9a86] tabular-nums">
        <span>
          Adesão:{' '}
          <strong
            className={
              d.adherencePct >= 85
                ? 'text-emerald-400'
                : d.adherencePct >= 50
                ? 'text-[#d9ac3c]'
                : 'text-[#ab9a86]'
            }
          >
            {d.adherencePct}%
          </strong>
        </span>
        <span>
          Séries: {d.executedSetsCount}/{d.setsCount}
        </span>
      </div>
    </div>
  );
};

export const CumulativeLoadDashboard: React.FC<CumulativeLoadDashboardProps> = ({
  student,
  lib,
  onSelectWeek,
  onNavigateToPeriodizacao,
}) => {
  const [chartMode, setChartMode] = useState<ChartMode>('acumulado');
  const [rangeFilter, setRangeFilter] = useState<RangeFilter>('all');
  const [unit, setUnit] = useState<LoadUnit>('t');

  const summary = useMemo(
    () => calculateStudentVolumeSummary(student, lib),
    [student, lib]
  );

  // Use published weeks or weeks with executed work; fallback to all weeks if none are flagged published
  const visibleWeeks: WeekVolumeData[] = useMemo(() => {
    const publishedOrLogged = summary.weeks.filter(
      (w) => w.isPublished || w.executedVolumeKg > 0 || w.isFinished
    );
    return publishedOrLogged.length > 0 ? publishedOrLogged : summary.weeks;
  }, [summary.weeks]);

  // Build full chronological cumulative series first so cumulative totals stay accurate even when zoomed
  const fullSeries: CumulativeChartDatum[] = useMemo(() => {
    let runningExecutedKg = 0;
    let runningPrescribedKg = 0;
    const divisor = unit === 't' ? 1000 : 1;

    return visibleWeeks.map((w) => {
      runningExecutedKg += w.executedVolumeKg;
      runningPrescribedKg += w.prescribedVolumeKg;
      const adherencePct =
        w.prescribedVolumeKg > 0
          ? Math.round((w.executedVolumeKg / w.prescribedVolumeKg) * 100)
          : w.executedVolumeKg > 0
          ? 100
          : 0;

      return {
        weekIndex: w.weekIndex,
        weekLabel: `Semana ${w.weekIndex + 1}`,
        shortLabel: w.weekLabel,
        phase: w.phase || 'Geral',
        weeklyExecutedKg: w.executedVolumeKg,
        weeklyPrescribedKg: w.prescribedVolumeKg,
        cumulativeExecutedKg: runningExecutedKg,
        cumulativePrescribedKg: runningPrescribedKg,
        weeklyExecutedVal: Number((w.executedVolumeKg / divisor).toFixed(unit === 't' ? 2 : 0)),
        weeklyPrescribedVal: Number((w.prescribedVolumeKg / divisor).toFixed(unit === 't' ? 2 : 0)),
        cumulativeExecutedVal: Number((runningExecutedKg / divisor).toFixed(unit === 't' ? 2 : 0)),
        cumulativePrescribedVal: Number((runningPrescribedKg / divisor).toFixed(unit === 't' ? 2 : 0)),
        executedSetsCount: w.executedSetsCount,
        setsCount: w.setsCount,
        adherencePct,
        avgRpe: w.avgRpe,
        isFinished: w.isFinished,
      };
    });
  }, [visibleWeeks, unit]);

  const displayedSeries = useMemo(() => {
    if (rangeFilter === 'all') return fullSeries;
    const count = Number(rangeFilter);
    if (!Number.isFinite(count) || count <= 0 || fullSeries.length <= count) {
      return fullSeries;
    }
    return fullSeries.slice(fullSeries.length - count);
  }, [fullSeries, rangeFilter]);

  const stats = useMemo(() => {
    if (fullSeries.length === 0) {
      return {
        totalExecutedKg: 0,
        totalPrescribedKg: 0,
        totalExecutedSets: 0,
        totalPrescribedSets: 0,
        adherencePct: 0,
        avgWeeklyExecutedKg: 0,
        deltaPct: null as number | null,
        peakWeek: null as CumulativeChartDatum | null,
        latestPhase: '',
      };
    }

    const last = fullSeries[fullSeries.length - 1];
    const totalExecutedKg = last.cumulativeExecutedKg;
    const totalPrescribedKg = last.cumulativePrescribedKg;
    const totalExecutedSets = fullSeries.reduce((acc, w) => acc + w.executedSetsCount, 0);
    const totalPrescribedSets = fullSeries.reduce((acc, w) => acc + w.setsCount, 0);
    const adherencePct =
      totalPrescribedKg > 0
        ? Math.round((totalExecutedKg / totalPrescribedKg) * 100)
        : 0;

    const activeWeeks = fullSeries.filter((w) => w.weeklyExecutedKg > 0);
    const avgBaseCount = activeWeeks.length > 0 ? activeWeeks.length : fullSeries.length;
    const avgWeeklyExecutedKg =
      activeWeeks.length > 0
        ? totalExecutedKg / activeWeeks.length
        : totalPrescribedKg / Math.max(1, avgBaseCount);

    let deltaPct: number | null = null;
    if (activeWeeks.length >= 2) {
      const latest = activeWeeks[activeWeeks.length - 1].weeklyExecutedKg;
      const prev = activeWeeks[activeWeeks.length - 2].weeklyExecutedKg;
      if (prev > 0) {
        deltaPct = Math.round(((latest - prev) / prev) * 100);
      }
    }

    const peakSource = activeWeeks.length > 0 ? activeWeeks : fullSeries;
    const peakWeek = peakSource.reduce<CumulativeChartDatum | null>((best, curr) => {
      const currVal = activeWeeks.length > 0 ? curr.weeklyExecutedKg : curr.weeklyPrescribedKg;
      const bestVal = best
        ? activeWeeks.length > 0
          ? best.weeklyExecutedKg
          : best.weeklyPrescribedKg
        : -1;
      return currVal > bestVal ? curr : best;
    }, null);

    return {
      totalExecutedKg,
      totalPrescribedKg,
      totalExecutedSets,
      totalPrescribedSets,
      adherencePct,
      avgWeeklyExecutedKg,
      deltaPct,
      peakWeek,
      latestPhase: last.phase,
      hasExecutedData: activeWeeks.length > 0,
    };
  }, [fullSeries]);

  const recentMilestones = useMemo(() => {
    return displayedSeries.slice(-4).reverse();
  }, [displayedSeries]);

  const hasAnyLoad = stats.totalExecutedKg > 0 || stats.totalPrescribedKg > 0;
  const availableRangeOptions: Array<{ id: RangeFilter; label: string }> = useMemo(() => {
    const opts: Array<{ id: RangeFilter; label: string }> = [];
    if (fullSeries.length > 4) opts.push({ id: '4', label: '4S' });
    if (fullSeries.length > 8) opts.push({ id: '8', label: '8S' });
    if (fullSeries.length > 12) opts.push({ id: '12', label: '12S' });
    if (opts.length > 0) opts.push({ id: 'all', label: 'Todas' });
    return opts;
  }, [fullSeries.length]);

  if (fullSeries.length === 0 || !hasAnyLoad) {
    return (
      <section className="card-viking p-4 sm:p-5 border-[#3b1b18] space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
              <TrendingUp className="w-4 h-4 shrink-0" />
              <span>Progressão de Carga Acumulada</span>
            </h3>
            <p className="text-xs text-[#ab9a86]">
              Assim que suas semanas de treino tiverem cargas prescritas ou séries registradas, sua curva de carga total acumulada aparecerá aqui.
            </p>
          </div>
          {onNavigateToPeriodizacao && (
            <button
              type="button"
              onClick={onNavigateToPeriodizacao}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
            >
              <Calendar className="w-3.5 h-3.5 text-[#d9ac3c]" />
              <span>Abrir Periodização</span>
              <ChevronRight className="w-3.5 h-3.5 text-[#ab9a86]" />
            </button>
          )}
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Dashboard de progressão de carga acumulada"
      className="card-viking p-4 sm:p-5 border-[#3b1b18] space-y-4"
    >
      {/* Header + Functional Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#ab9a86] tabular-nums">
            <span className="font-semibold text-[#d9ac3c]">
              {fullSeries.length} {fullSeries.length === 1 ? 'semana' : 'semanas'} no ciclo
            </span>
            <span aria-hidden="true">·</span>
            <span>Adesão {stats.adherencePct}%</span>
            {stats.latestPhase && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[200px]">Fase: {stats.latestPhase}</span>
              </>
            )}
          </div>
          <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#f2e8d2] flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#d9ac3c] shrink-0" />
            <span>Progressão de Carga Acumulada</span>
          </h3>
        </div>

        {/* Controls Bar */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Chart Mode Switcher */}
          <div
            role="group"
            aria-label="Modo de visualização do gráfico"
            className="inline-flex items-center p-0.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]"
          >
            <button
              type="button"
              onClick={() => setChartMode('acumulado')}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                chartMode === 'acumulado'
                  ? 'bg-[#d9ac3c] text-[#17130a]'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Acumulado</span>
            </button>
            <button
              type="button"
              onClick={() => setChartMode('combinado')}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                chartMode === 'combinado'
                  ? 'bg-[#d9ac3c] text-[#17130a]'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Semanal + Curva</span>
            </button>
          </div>

          {/* Range Window Filter */}
          {availableRangeOptions.length > 0 && (
            <div
              role="group"
              aria-label="Janela de semanas"
              className="inline-flex items-center p-0.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] tabular-nums"
            >
              {availableRangeOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRangeFilter(opt.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    rangeFilter === opt.id
                      ? 'bg-[#2a1715] text-[#d9ac3c] border border-[#d9ac3c]/40'
                      : 'text-[#ab9a86] hover:text-[#f2e8d2] border border-transparent'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {/* Unit Toggle */}
          <div
            role="group"
            aria-label="Unidade de carga"
            className="inline-flex items-center p-0.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] tabular-nums"
          >
            {(['t', 'kg'] as LoadUnit[]).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setUnit(u)}
                className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  unit === u
                    ? 'bg-[#2a1715] text-[#f2e8d2] border border-[#3b1b18]'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2] border border-transparent'
                }`}
              >
                {u}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* KPI Summary Strip (Single Elevation Divided Grid) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#3b1b18] rounded-xl bg-[#160d0d] border border-[#3b1b18] overflow-hidden tabular-nums">
        {/* KPI 1: Acumulado Realizado */}
        <div className="p-3 sm:p-3.5 space-y-1">
          <div className="text-[11px] text-[#ab9a86] font-medium">
            Acumulado Realizado
          </div>
          <div className="font-cinzel text-lg sm:text-xl font-bold text-[#d9ac3c] leading-tight">
            {formatLoad(stats.totalExecutedKg, unit)}
          </div>
          <div className="text-[11px] text-[#ab9a86]">
            {stats.totalPrescribedKg > 0 ? (
              <span>
                <strong
                  className={
                    stats.adherencePct >= 85
                      ? 'text-emerald-400'
                      : stats.adherencePct >= 50
                      ? 'text-[#d9ac3c]'
                      : 'text-[#ab9a86]'
                  }
                >
                  {stats.adherencePct}%
                </strong>{' '}
                do total prescrito
              </span>
            ) : (
              <span>Volume executado registrado</span>
            )}
          </div>
        </div>

        {/* KPI 2: Acumulado Prescrito */}
        <div className="p-3 sm:p-3.5 space-y-1 border-l border-[#3b1b18] lg:border-l-0">
          <div className="text-[11px] text-[#ab9a86] font-medium">
            Acumulado Prescrito
          </div>
          <div className="font-cinzel text-lg sm:text-xl font-bold text-[#f2e8d2] leading-tight">
            {formatLoad(stats.totalPrescribedKg, unit)}
          </div>
          <div className="text-[11px] text-[#ab9a86]">
            {stats.totalExecutedSets} / {stats.totalPrescribedSets} séries concluídas
          </div>
        </div>

        {/* KPI 3: Média Semanal */}
        <div className="p-3 sm:p-3.5 space-y-1">
          <div className="text-[11px] text-[#ab9a86] font-medium">
            {stats.hasExecutedData ? 'Média Semanal Realizada' : 'Média Semanal Prescrita'}
          </div>
          <div className="font-cinzel text-lg sm:text-xl font-bold text-[#f2e8d2] leading-tight">
            {formatLoad(stats.avgWeeklyExecutedKg, unit)}
          </div>
          <div className="text-[11px] flex items-center gap-1">
            {stats.deltaPct !== null ? (
              <span
                className={`inline-flex items-center gap-0.5 font-semibold ${
                  stats.deltaPct >= 0 ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {stats.deltaPct >= 0 ? (
                  <ArrowUpRight className="w-3.5 h-3.5" />
                ) : (
                  <ArrowDownRight className="w-3.5 h-3.5" />
                )}
                {stats.deltaPct > 0 ? `+${stats.deltaPct}%` : `${stats.deltaPct}%`} vs sem. anterior
              </span>
            ) : (
              <span className="text-[#ab9a86]">Por semana ativa</span>
            )}
          </div>
        </div>

        {/* KPI 4: Semana Pico */}
        <div className="p-3 sm:p-3.5 space-y-1 border-l border-[#3b1b18] lg:border-l-0">
          <div className="text-[11px] text-[#ab9a86] font-medium">
            {stats.hasExecutedData ? 'Semana Pico Realizada' : 'Maior Semana Prescrita'}
          </div>
          {stats.peakWeek ? (
            <>
              <div className="flex items-baseline justify-between gap-2">
                <div className="font-cinzel text-lg sm:text-xl font-bold text-emerald-400 leading-tight truncate">
                  {formatLoad(
                    stats.hasExecutedData
                      ? stats.peakWeek.weeklyExecutedKg
                      : stats.peakWeek.weeklyPrescribedKg,
                    unit
                  )}
                </div>
                {onSelectWeek && (
                  <button
                    type="button"
                    onClick={() => onSelectWeek(stats.peakWeek!.weekIndex)}
                    className="text-[11px] text-[#d9ac3c] hover:underline font-semibold inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
                  >
                    <span>{stats.peakWeek.shortLabel}</span>
                    <ChevronRight className="w-3 h-3" />
                  </button>
                )}
              </div>
              <div className="text-[11px] text-[#ab9a86] truncate">
                {stats.peakWeek.weekLabel} · {stats.peakWeek.phase}
              </div>
            </>
          ) : (
            <div className="text-sm text-[#ab9a86]">—</div>
          )}
        </div>
      </div>

      {/* Contextual guidance when prescription exists but no sets checked off yet */}
      {!stats.hasExecutedData && stats.totalPrescribedKg > 0 && (
        <p className="text-xs text-[#ab9a86] px-1">
          Exibindo a curva de carga prescrita acumulada. Marque suas séries concluídas na folha de treino para construir sua linha de carga realizada.
        </p>
      )}

      {/* Main Recharts Visualization */}
      <div className="rounded-xl bg-[#120909]/80 border border-[#3b1b18] p-3 sm:p-4 space-y-3">
        <div className="w-full h-[240px] sm:h-[275px] min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            {chartMode === 'acumulado' ? (
              <AreaChart
                data={displayedSeries}
                margin={{ top: 10, right: 12, left: -6, bottom: 2 }}
              >
                <defs>
                  <linearGradient id="cumExecGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#d9ac3c" stopOpacity={0.42} />
                    <stop offset="95%" stopColor="#d9ac3c" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="cumPrescGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6fa8bf" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#6fa8bf" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke="#3b1b18"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="shortLabel"
                  stroke="#ab9a86"
                  tick={{ fill: '#ab9a86', fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: '#3b1b18' }}
                />
                <YAxis
                  stroke="#ab9a86"
                  tick={{ fill: '#ab9a86', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => formatAxisTick(Number(v), unit)}
                  width={52}
                />
                <Tooltip
                  content={<CumulativeLoadTooltip unit={unit} />}
                  cursor={{ stroke: '#d9ac3c', strokeWidth: 1, strokeDasharray: '4 4' }}
                />
                <Area
                  type="monotone"
                  dataKey="cumulativePrescribedVal"
                  name="Acumulado Prescrito"
                  stroke="#6fa8bf"
                  strokeWidth={1.75}
                  strokeDasharray="5 4"
                  fill="url(#cumPrescGrad)"
                  dot={false}
                  activeDot={{ r: 4, fill: '#6fa8bf', stroke: '#120909', strokeWidth: 2 }}
                />
                <Area
                  type="monotone"
                  dataKey="cumulativeExecutedVal"
                  name="Acumulado Realizado"
                  stroke="#d9ac3c"
                  strokeWidth={2.5}
                  fill="url(#cumExecGrad)"
                  dot={{ r: 3.5, fill: '#d9ac3c', stroke: '#120909', strokeWidth: 1.5 }}
                  activeDot={{ r: 5.5, fill: '#f2e8d2', stroke: '#d9ac3c', strokeWidth: 2 }}
                />
              </AreaChart>
            ) : (
              <ComposedChart
                data={displayedSeries}
                margin={{ top: 10, right: 6, left: -6, bottom: 2 }}
              >
                <CartesianGrid
                  stroke="#3b1b18"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="shortLabel"
                  stroke="#ab9a86"
                  tick={{ fill: '#ab9a86', fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: '#3b1b18' }}
                />
                <YAxis
                  yAxisId="weekly"
                  stroke="#ab9a86"
                  tick={{ fill: '#ab9a86', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => formatAxisTick(Number(v), unit)}
                  width={48}
                />
                <YAxis
                  yAxisId="cumulative"
                  orientation="right"
                  stroke="#d9ac3c"
                  tick={{ fill: '#d9ac3c', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => formatAxisTick(Number(v), unit)}
                  width={48}
                />
                <Tooltip
                  content={<CumulativeLoadTooltip unit={unit} />}
                  cursor={{ fill: 'rgba(217, 172, 60, 0.06)' }}
                />
                <Bar
                  yAxisId="weekly"
                  dataKey="weeklyPrescribedVal"
                  name="Semanal Prescrito"
                  fill="rgba(111, 168, 191, 0.28)"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={26}
                />
                <Bar
                  yAxisId="weekly"
                  dataKey="weeklyExecutedVal"
                  name="Semanal Realizado"
                  fill="#34d399"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={26}
                />
                <Line
                  yAxisId="cumulative"
                  type="monotone"
                  dataKey="cumulativeExecutedVal"
                  name="Curva Acumulada"
                  stroke="#d9ac3c"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#d9ac3c', stroke: '#120909', strokeWidth: 1.5 }}
                  activeDot={{ r: 5.5, fill: '#f2e8d2', stroke: '#d9ac3c', strokeWidth: 2 }}
                />
              </ComposedChart>
            )}
          </ResponsiveContainer>
        </div>

        {/* Clean Minimal Legend */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#3b1b18]/80 text-[11px] text-[#ab9a86]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-[#d9ac3c] rounded-full" />
              <span className="text-[#f2e8d2]">Acumulado Realizado</span>
            </span>
            {chartMode === 'acumulado' ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 border-t border-dashed border-[#6fa8bf]" />
                <span>Acumulado Prescrito</span>
              </span>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#34d399]" />
                  <span>Carga Semanal Realizada</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#6fa8bf]/40" />
                  <span>Carga Semanal Prescrita</span>
                </span>
              </>
            )}
          </div>
          {rangeFilter !== 'all' && (
            <span className="tabular-nums text-[#ab9a86]">
              Exibindo últimas {displayedSeries.length} de {fullSeries.length} semanas
            </span>
          )}
        </div>
      </div>

      {/* Compact Recent Weeks Breakdown Table */}
      {recentMilestones.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs tabular-nums">
            <thead>
              <tr className="border-b border-[#3b1b18] text-[11px] text-[#ab9a86] font-medium">
                <th className="py-2 pr-3 font-medium">Semana</th>
                <th className="py-2 px-2 font-medium hidden sm:table-cell">Fase</th>
                <th className="py-2 px-2 font-medium text-right">Na Semana</th>
                <th className="py-2 px-2 font-medium text-right">Acumulado</th>
                <th className="py-2 pl-2 font-medium text-right">Adesão</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#3b1b18]/60">
              {recentMilestones.map((row) => (
                <tr
                  key={row.weekIndex}
                  onClick={() => onSelectWeek?.(row.weekIndex)}
                  className={
                    onSelectWeek
                      ? 'hover:bg-[#211312]/70 transition-colors cursor-pointer'
                      : ''
                  }
                >
                  <td className="py-2 pr-3 font-semibold text-[#f2e8d2] whitespace-nowrap">
                    <span className="inline-flex items-center gap-1">
                      <span>{row.weekLabel}</span>
                      {onSelectWeek && (
                        <ChevronRight className="w-3.5 h-3.5 text-[#ab9a86]" />
                      )}
                    </span>
                  </td>
                  <td className="py-2 px-2 text-[#ab9a86] hidden sm:table-cell truncate max-w-[180px]">
                    {row.phase}
                  </td>
                  <td className="py-2 px-2 text-right text-emerald-300 font-medium whitespace-nowrap">
                    {formatLoad(row.weeklyExecutedKg, unit)}
                  </td>
                  <td className="py-2 px-2 text-right text-[#d9ac3c] font-semibold whitespace-nowrap">
                    {formatLoad(row.cumulativeExecutedKg, unit)}
                  </td>
                  <td className="py-2 pl-2 text-right whitespace-nowrap">
                    <span
                      className={
                        row.adherencePct >= 85
                          ? 'text-emerald-400 font-semibold'
                          : row.adherencePct >= 50
                          ? 'text-[#d9ac3c] font-semibold'
                          : 'text-[#ab9a86]'
                      }
                    >
                      {row.adherencePct}%
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
