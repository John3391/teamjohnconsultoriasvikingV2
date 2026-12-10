import React, { useMemo, useState } from 'react';
import { UnifiedPerformanceSession } from '../utils/performance';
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
import { CalendarRange, TrendingUp, TrendingDown, Minus } from 'lucide-react';

interface MonthlyProgressSummaryCardProps {
  sessions: UnifiedPerformanceSession[];
}

type VolumeBarMode = 'total' | 'avgSession';

interface MonthAggregate {
  yearMonth: string;
  shortLabel: string;
  fullLabel: string;
  entriesCount: number;
  activeDaysCount: number;
  avgLoadKg: number;
  totalVolumeKg: number;
  avgVolumePerSessionKg: number;
}

interface MonthlyBarDatum {
  monthKey: 'previous' | 'current';
  label: string;
  fullLabel: string;
  avgLoadKg: number;
  volumeBarValue: number;
  totalVolumeKg: number;
  avgVolumePerSessionKg: number;
  activeDaysCount: number;
  entriesCount: number;
}

const PT_MONTH_SHORT = [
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

const PT_MONTH_FULL = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const buildYearMonth = (year: number, monthIndex: number): string =>
  `${year}-${String(monthIndex + 1).padStart(2, '0')}`;

const formatKg = (kg: number, decimals = 0): string =>
  kg.toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

const formatVolumeSmart = (kg: number): string => {
  if (kg <= 0) return '0 kg';
  if (kg >= 1000) {
    return `${(kg / 1000).toLocaleString('pt-BR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })} t`;
  }
  return `${formatKg(Math.round(kg))} kg`;
};

const computeDelta = (
  current: number,
  previous: number
): {
  diff: number;
  pct: number | null;
  status: 'up' | 'down' | 'flat' | 'new';
} => {
  const diff = Math.round((current - previous) * 10) / 10;
  if (previous <= 0 && current > 0) {
    return { diff, pct: null, status: 'new' };
  }
  if (previous <= 0 && current <= 0) {
    return { diff: 0, pct: null, status: 'flat' };
  }
  const pct = Math.round(((current - previous) / previous) * 1000) / 10;
  if (Math.abs(diff) < 0.05) {
    return { diff: 0, pct: 0, status: 'flat' };
  }
  return {
    diff,
    pct,
    status: diff > 0 ? 'up' : 'down',
  };
};

const aggregateMonth = (
  sessions: UnifiedPerformanceSession[],
  year: number,
  monthIndex: number
): MonthAggregate => {
  const yearMonth = buildYearMonth(year, monthIndex);
  const shortYear = String(year).slice(-2);
  const shortLabel = `${PT_MONTH_SHORT[monthIndex]}/${shortYear}`;
  const fullLabel = `${PT_MONTH_FULL[monthIndex]} ${year}`;

  const monthSessions = sessions.filter(
    (s) =>
      s.dateISO.startsWith(yearMonth) &&
      s.weight > 0 &&
      s.source !== 'assessment' &&
      !(s.source === 'workout' && s.tonnageKg === 0)
  );

  const entriesCount = monthSessions.length;
  const distinctDays = new Set(monthSessions.map((s) => s.dateISO));
  const activeDaysCount = distinctDays.size;

  const weightSum = monthSessions.reduce((acc, s) => acc + s.weight, 0);
  const avgLoadKg =
    entriesCount > 0 ? Math.round((weightSum / entriesCount) * 10) / 10 : 0;

  const totalVolumeKg = Math.round(
    sessions
      .filter((s) => s.dateISO.startsWith(yearMonth) && s.source !== 'assessment')
      .reduce((acc, s) => acc + (s.tonnageKg || 0), 0)
  );

  const avgVolumePerSessionKg =
    activeDaysCount > 0 ? Math.round(totalVolumeKg / activeDaysCount) : 0;

  return {
    yearMonth,
    shortLabel,
    fullLabel,
    entriesCount,
    activeDaysCount,
    avgLoadKg,
    totalVolumeKg,
    avgVolumePerSessionKg,
  };
};

interface CustomBarTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: MonthlyBarDatum }>;
  volumeMode: VolumeBarMode;
}

const MonthlyComparisonTooltip: React.FC<CustomBarTooltipProps> = ({
  active,
  payload,
  volumeMode,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="bg-[#150c0c]/95 border border-[#d9ac3c]/70 rounded-xl p-3 shadow-xl text-xs space-y-1.5 min-w-[205px]">
      <div className="font-bold text-[#f2e8d2] border-b border-[#3b1b18] pb-1 flex items-center justify-between gap-3">
        <span>{item.fullLabel}</span>
        <span className="text-[11px] font-normal text-[#ab9a86] tabular-nums">
          {item.activeDaysCount} {item.activeDaysCount === 1 ? 'dia' : 'dias'}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="text-[#ab9a86]">Média de carga</span>
        <span className="font-bold text-[#d9ac3c]">
          {item.avgLoadKg > 0 ? `${formatKg(item.avgLoadKg, 1)} kg` : '—'}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="text-[#ab9a86]">Volume médio / sessão</span>
        <span className="font-bold text-[#34d399]">
          {item.avgVolumePerSessionKg > 0
            ? `${formatKg(item.avgVolumePerSessionKg)} kg`
            : '—'}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="text-[#ab9a86]">
          Volume total{volumeMode === 'total' ? '' : ' no mês'}
        </span>
        <span className="font-semibold text-[#f2e8d2]">
          {item.totalVolumeKg > 0 ? formatVolumeSmart(item.totalVolumeKg) : '—'}
        </span>
      </div>
      <div className="text-[10px] text-[#ab9a86] pt-0.5 tabular-nums">
        {item.entriesCount}{' '}
        {item.entriesCount === 1 ? 'exercício registrado' : 'exercícios registrados'}
      </div>
    </div>
  );
};

export const MonthlyProgressSummaryCard: React.FC<
  MonthlyProgressSummaryCardProps
> = ({ sessions }) => {
  const [volumeMode, setVolumeMode] = useState<VolumeBarMode>('total');

  const model = useMemo(() => {
    const now = new Date();
    const currYear = now.getFullYear();
    const currMonth = now.getMonth();

    const prevDate = new Date(currYear, currMonth - 1, 1);
    const prevYear = prevDate.getFullYear();
    const prevMonth = prevDate.getMonth();

    const previous = aggregateMonth(sessions, prevYear, prevMonth);
    const current = aggregateMonth(sessions, currYear, currMonth);

    const loadDelta = computeDelta(current.avgLoadKg, previous.avgLoadKg);
    const avgVolDelta = computeDelta(
      current.avgVolumePerSessionKg,
      previous.avgVolumePerSessionKg
    );
    const totalVolDelta = computeDelta(
      current.totalVolumeKg,
      previous.totalVolumeKg
    );

    const hasAnyData =
      previous.entriesCount > 0 ||
      current.entriesCount > 0 ||
      previous.totalVolumeKg > 0 ||
      current.totalVolumeKg > 0;

    const chartData: MonthlyBarDatum[] = [
      {
        monthKey: 'previous',
        label: `Anterior (${previous.shortLabel})`,
        fullLabel: previous.fullLabel,
        avgLoadKg: previous.avgLoadKg,
        volumeBarValue:
          volumeMode === 'total'
            ? Math.round((previous.totalVolumeKg / 1000) * 100) / 100
            : previous.avgVolumePerSessionKg,
        totalVolumeKg: previous.totalVolumeKg,
        avgVolumePerSessionKg: previous.avgVolumePerSessionKg,
        activeDaysCount: previous.activeDaysCount,
        entriesCount: previous.entriesCount,
      },
      {
        monthKey: 'current',
        label: `Atual (${current.shortLabel})`,
        fullLabel: current.fullLabel,
        avgLoadKg: current.avgLoadKg,
        volumeBarValue:
          volumeMode === 'total'
            ? Math.round((current.totalVolumeKg / 1000) * 100) / 100
            : current.avgVolumePerSessionKg,
        totalVolumeKg: current.totalVolumeKg,
        avgVolumePerSessionKg: current.avgVolumePerSessionKg,
        activeDaysCount: current.activeDaysCount,
        entriesCount: current.entriesCount,
      },
    ];

    return {
      previous,
      current,
      loadDelta,
      avgVolDelta,
      totalVolDelta,
      hasAnyData,
      chartData,
    };
  }, [sessions, volumeMode]);

  const renderDeltaLine = (
    delta: ReturnType<typeof computeDelta>,
    unitSuffix: string,
    decimals = 0
  ) => {
    if (delta.status === 'new') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#34d399] tabular-nums">
          <TrendingUp className="w-3 h-3 shrink-0" />
          <span>Primeiro registro</span>
        </span>
      );
    }
    if (delta.status === 'flat') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#ab9a86] tabular-nums">
          <Minus className="w-3 h-3 shrink-0" />
          <span>Estável vs mês anterior</span>
        </span>
      );
    }

    const isPositive = delta.status === 'up';
    const Icon = isPositive ? TrendingUp : TrendingDown;
    const sign = isPositive ? '+' : '-';
    const absDiffFormatted =
      unitSuffix === 't'
        ? (Math.abs(delta.diff) / 1000).toLocaleString('pt-BR', {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
          })
        : formatKg(Math.abs(delta.diff), decimals);

    return (
      <span
        className={`inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums ${
          isPositive ? 'text-[#34d399]' : 'text-[#f87171]'
        }`}
      >
        <Icon className="w-3 h-3 shrink-0" />
        <span>
          {sign}
          {absDiffFormatted} {unitSuffix}
          {delta.pct !== null
            ? ` (${delta.pct >= 0 ? '+' : ''}${delta.pct}%)`
            : ''}
        </span>
      </span>
    );
  };

  return (
    <div className="card-viking p-4 sm:p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
            <CalendarRange className="w-5 h-5 text-[#d9ac3c] shrink-0" />
            <span>Resumo de Progresso Mensal</span>
          </h3>
          <p className="text-xs text-[#ab9a86] tabular-nums">
            Comparativo automático · {model.previous.shortLabel} vs{' '}
            {model.current.shortLabel}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18] self-start sm:self-auto">
          {(
            [
              ['total', 'Volume Total (t)'],
              ['avgSession', 'Média / Sessão (kg)'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setVolumeMode(key)}
              className={`px-2.5 py-1.5 min-h-[34px] rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                volumeMode === key
                  ? 'bg-[#d9ac3c] text-black'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Comparison Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Average Load */}
        <div className="rounded-xl bg-[#150c0c] border border-[#3b1b18] p-3.5 space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px] text-[#ab9a86] uppercase tracking-wider">
            <span>Média de Carga</span>
            <span className="tabular-nums normal-case">
              {model.current.entriesCount} reg.
            </span>
          </div>
          <div className="font-cinzel text-xl sm:text-2xl font-bold text-[#d9ac3c] tabular-nums">
            {model.current.avgLoadKg > 0
              ? `${formatKg(model.current.avgLoadKg, 1)} kg`
              : '—'}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] text-[#ab9a86] tabular-nums">
              {model.previous.shortLabel}:{' '}
              {model.previous.avgLoadKg > 0
                ? `${formatKg(model.previous.avgLoadKg, 1)} kg`
                : '—'}
            </span>
            {renderDeltaLine(model.loadDelta, 'kg', 1)}
          </div>
        </div>

        {/* Average Volume per Session */}
        <div className="rounded-xl bg-[#150c0c] border border-[#3b1b18] p-3.5 space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px] text-[#ab9a86] uppercase tracking-wider">
            <span>Volume Médio / Sessão</span>
            <span className="tabular-nums normal-case">
              {model.current.activeDaysCount}{' '}
              {model.current.activeDaysCount === 1 ? 'dia' : 'dias'}
            </span>
          </div>
          <div className="font-cinzel text-xl sm:text-2xl font-bold text-[#34d399] tabular-nums">
            {model.current.avgVolumePerSessionKg > 0
              ? `${formatKg(model.current.avgVolumePerSessionKg)} kg`
              : '—'}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] text-[#ab9a86] tabular-nums">
              {model.previous.shortLabel}:{' '}
              {model.previous.avgVolumePerSessionKg > 0
                ? `${formatKg(model.previous.avgVolumePerSessionKg)} kg`
                : '—'}
            </span>
            {renderDeltaLine(model.avgVolDelta, 'kg', 0)}
          </div>
        </div>

        {/* Total Monthly Volume */}
        <div className="rounded-xl bg-[#150c0c] border border-[#3b1b18] p-3.5 space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px] text-[#ab9a86] uppercase tracking-wider">
            <span>Volume Total Mensal</span>
            <span className="tabular-nums normal-case">
              {model.current.shortLabel}
            </span>
          </div>
          <div className="font-cinzel text-xl sm:text-2xl font-bold text-[#f2e8d2] tabular-nums">
            {model.current.totalVolumeKg > 0
              ? formatVolumeSmart(model.current.totalVolumeKg)
              : '—'}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] text-[#ab9a86] tabular-nums">
              {model.previous.shortLabel}:{' '}
              {model.previous.totalVolumeKg > 0
                ? formatVolumeSmart(model.previous.totalVolumeKg)
                : '—'}
            </span>
            {renderDeltaLine(
              model.totalVolDelta,
              Math.abs(model.totalVolDelta.diff) >= 1000 ? 't' : 'kg',
              0
            )}
          </div>
        </div>
      </div>

      {/* Compact Comparative Bar Chart */}
      <div className="rounded-xl bg-[#150c0c] border border-[#3b1b18] p-3 sm:p-4">
        {model.hasAnyData ? (
          <ResponsiveContainer width="100%" height={205}>
            <BarChart
              data={model.chartData}
              margin={{ top: 10, right: 8, left: -8, bottom: 2 }}
              barCategoryGap="26%"
              barGap={10}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" />
              <XAxis
                dataKey="label"
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
              />
              <YAxis
                yAxisId="load"
                stroke="#d9ac3c"
                fontSize={11}
                tickLine={false}
                width={50}
                unit="kg"
              />
              <YAxis
                yAxisId="volume"
                orientation="right"
                stroke="#34d399"
                fontSize={11}
                tickLine={false}
                width={52}
                unit={volumeMode === 'total' ? 't' : 'kg'}
              />
              <Tooltip
                cursor={{ fill: 'rgba(217, 172, 60, 0.06)' }}
                content={<MonthlyComparisonTooltip volumeMode={volumeMode} />}
              />
              <Legend
                wrapperStyle={{
                  fontSize: '12px',
                  fontWeight: 600,
                  paddingTop: '6px',
                }}
              />
              <Bar
                yAxisId="load"
                dataKey="avgLoadKg"
                name="Média de Carga (kg)"
                fill="#d9ac3c"
                radius={[6, 6, 0, 0]}
                maxBarSize={48}
                isAnimationActive={false}
              />
              <Bar
                yAxisId="volume"
                dataKey="volumeBarValue"
                name={
                  volumeMode === 'total'
                    ? 'Volume Total (t)'
                    : 'Volume Médio / Sessão (kg)'
                }
                fill="#34d399"
                radius={[6, 6, 0, 0]}
                maxBarSize={48}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="py-8 px-4 text-center text-xs text-[#ab9a86]">
            Ainda não há treinos concluídos ou cargas registradas em{' '}
            <strong className="text-[#f2e8d2]">{model.previous.shortLabel}</strong>{' '}
            e <strong className="text-[#f2e8d2]">{model.current.shortLabel}</strong>{' '}
            para gerar o comparativo mensal.
          </div>
        )}
      </div>
    </div>
  );
};
