import React, { useMemo, useState } from 'react';
import { BodyWeightLog, Student } from '../types';
import { formatDateBR, iso } from '../utils/calc';
import { appToast } from './AppDialogHost';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
  Brush,
} from 'recharts';
import {
  Scale,
  Plus,
  RotateCcw,
  Target,
  TrendingUp,
  TrendingDown,
  Minus,
  Calendar,
  Activity,
  Check,
  X,
  Flame,
} from 'lucide-react';

interface BodyWeightChartProps {
  student: Student;
  onLogFirstBw?: () => void;
  onAddBwLog?: (date: string, weight: number) => void;
}

type RangeFilter = '30d' | '90d' | '6m' | '1y' | 'all';

interface BwChartPoint {
  dateISO: string;
  dateLabel: string;
  bw: number;
  trend: number;
  deltaPrev: number | null;
  deltaStart: number;
  deltaStartPct: number;
}

interface CustomTooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
  payload?: BwChartPoint;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
}

const BodyWeightTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const bwVal = point.bw;
  const trendVal = point.trend;
  const diffFromTrend = Math.round((bwVal - trendVal) * 10) / 10;

  return (
    <div className="bg-[#150c0c]/95 border border-[#34d399]/70 rounded-xl p-3.5 shadow-2xl min-w-[220px] text-xs space-y-2 backdrop-blur-sm">
      <div className="border-b border-[#3b1b18] pb-1.5 flex items-center justify-between gap-3">
        <span className="font-bold text-[#f2e8d2] tabular-nums flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5 text-[#d9ac3c]" />
          <span>{formatDateBR(point.dateISO)}</span>
        </span>
        <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] font-semibold">
          Histórico BW
        </span>
      </div>

      <div className="space-y-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[#ab9a86] flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#34d399]" />
            <span>Pesagem Real</span>
          </span>
          <span className="font-mono text-sm font-bold text-[#34d399] tabular-nums">
            {bwVal.toFixed(1)} kg
          </span>
        </div>

        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[#ab9a86] flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#d9ac3c]" />
            <span>Tendência Suavizada</span>
          </span>
          <span className="font-mono text-sm font-bold text-[#d9ac3c] tabular-nums">
            {trendVal.toFixed(1)} kg
          </span>
        </div>

        {Math.abs(diffFromTrend) >= 0.1 && (
          <div className="flex items-center justify-between gap-3 text-[11px] tabular-nums pt-0.5">
            <span className="text-[#ab9a86]">Oscilação vs. tendência</span>
            <span
              className={`font-semibold ${
                diffFromTrend > 0
                  ? 'text-amber-300'
                  : 'text-sky-300'
              }`}
            >
              {diffFromTrend > 0 ? '+' : ''}
              {diffFromTrend.toFixed(1)} kg (retenção/glicogênio)
            </span>
          </div>
        )}
      </div>

      <div className="pt-1.5 border-t border-[#3b1b18]/70 space-y-1 text-[11px] tabular-nums">
        {point.deltaPrev !== null && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-[#ab9a86]">Vs. pesagem anterior</span>
            <span
              className={`font-semibold ${
                point.deltaPrev > 0
                  ? 'text-amber-400'
                  : point.deltaPrev < 0
                  ? 'text-emerald-400'
                  : 'text-[#ab9a86]'
              }`}
            >
              {point.deltaPrev > 0 ? '+' : ''}
              {point.deltaPrev.toFixed(1)} kg
            </span>
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          <span className="text-[#ab9a86]">Acumulado no período</span>
          <span
            className={`font-semibold ${
              point.deltaStart > 0
                ? 'text-amber-400'
                : point.deltaStart < 0
                ? 'text-emerald-400'
                : 'text-[#ab9a86]'
            }`}
          >
            {point.deltaStart > 0 ? '+' : ''}
            {point.deltaStart.toFixed(1)} kg ({point.deltaStartPct > 0 ? '+' : ''}
            {point.deltaStartPct.toFixed(1)}%)
          </span>
        </div>
      </div>
    </div>
  );
};

export const BodyWeightChart: React.FC<BodyWeightChartProps> = ({
  student,
  onLogFirstBw,
  onAddBwLog,
}) => {
  const [rangeFilter, setRangeFilter] = useState<RangeFilter>('90d');
  const [showTrendLine, setShowTrendLine] = useState<boolean>(true);
  const [showRawLine, setShowRawLine] = useState<boolean>(true);
  const [showAverageLine, setShowAverageLine] = useState<boolean>(false);
  const [showTargetLine, setShowTargetLine] = useState<boolean>(true);

  // Quick Inline Weight Log Modal state
  const [isQuickLogOpen, setIsQuickLogOpen] = useState(false);
  const [quickDate, setQuickDate] = useState(iso(new Date()));
  const [quickWeight, setQuickWeight] = useState('');

  // Target Resolution
  const activeBwGoal = useMemo(() => {
    return (student.goals || []).find(
      (g) => g.type === 'peso_corporal' && g.status !== 'expirada' && g.targetVal > 0
    );
  }, [student.goals]);

  const targetWeight = useMemo(() => {
    if (student.bwTarget && student.bwTarget > 0) return student.bwTarget;
    if (activeBwGoal && activeBwGoal.targetVal > 0) return activeBwGoal.targetVal;
    return null;
  }, [student.bwTarget, activeBwGoal]);

  const goalType = useMemo<'cutting' | 'bulking' | 'manutencao'>(() => {
    if (student.bwGoalType) return student.bwGoalType;
    if (targetWeight && student.bw && student.bw > 0) {
      if (targetWeight < student.bw - 0.5) return 'cutting';
      if (targetWeight > student.bw + 0.5) return 'bulking';
    }
    return 'manutencao';
  }, [student.bwGoalType, targetWeight, student.bw]);

  const model = useMemo(() => {
    // 1. Gather all logs deduplicated by date
    const validSorted: BodyWeightLog[] = (student.bwLogs || [])
      .filter((item) => Boolean(item?.d) && Number.isFinite(Number(item.bw)) && Number(item.bw) > 0)
      .map((item) => ({
        d: String(item.d),
        bw: Math.round(Number(item.bw) * 10) / 10,
      }))
      .sort((a, b) => a.d.localeCompare(b.d));

    const dedupMap = new Map<string, BodyWeightLog>();
    validSorted.forEach((entry) => {
      dedupMap.set(entry.d, entry);
    });

    // If no logs in bwLogs, but student.bw exists, create a baseline anchor
    if (dedupMap.size === 0 && student.bw && student.bw > 0) {
      const todayISO = iso(new Date());
      dedupMap.set(todayISO, { d: todayISO, bw: Math.round(Number(student.bw) * 10) / 10 });
    }

    const allLogs = Array.from(dedupMap.values());

    let filtered = allLogs;
    if (rangeFilter !== 'all' && allLogs.length > 0) {
      const latestMs = new Date(allLogs[allLogs.length - 1].d + 'T12:00:00').getTime();
      const daysMap: Record<Exclude<RangeFilter, 'all'>, number> = {
        '30d': 30,
        '90d': 90,
        '6m': 183,
        '1y': 365,
      };
      const cutoffMs = latestMs - daysMap[rangeFilter] * 86400000;
      filtered = allLogs.filter(
        (item) => new Date(item.d + 'T12:00:00').getTime() >= cutoffMs
      );
      if (filtered.length === 0 && allLogs.length > 0) {
        filtered = [allLogs[allLogs.length - 1]];
      }
    }

    const spansMultipleYears =
      filtered.length > 1 &&
      filtered[0].d.slice(0, 4) !== filtered[filtered.length - 1].d.slice(0, 4);

    const firstBw = filtered.length > 0 ? filtered[0].bw : student.bw || 0;
    let runningTrend = firstBw;

    const points: BwChartPoint[] = filtered.map((item, idx) => {
      const parts = item.d.split('-');
      const dateLabel =
        parts.length === 3
          ? spansMultipleYears
            ? `${parts[2]}/${parts[1]}/${parts[0].slice(2)}`
            : `${parts[2]}/${parts[1]}`
          : item.d;

      // Exponential moving average trend line (filters short-term water/sodium retention):
      if (idx === 0) {
        runningTrend = item.bw;
      } else {
        const prevDateMs = new Date(filtered[idx - 1].d + 'T12:00:00').getTime();
        const currDateMs = new Date(item.d + 'T12:00:00').getTime();
        const elapsedDays = Math.max(1, Math.min(30, Math.round((currDateMs - prevDateMs) / 86400000)));
        const dailyAlpha = 0.20; // ~5-day smoothing half-life
        const effectiveAlpha = 1 - Math.pow(1 - dailyAlpha, elapsedDays);
        runningTrend = Math.round((effectiveAlpha * item.bw + (1 - effectiveAlpha) * runningTrend) * 10) / 10;
      }

      const prevBw = idx > 0 ? filtered[idx - 1].bw : null;
      const deltaPrev = prevBw !== null ? Math.round((item.bw - prevBw) * 10) / 10 : null;
      const deltaStart = Math.round((item.bw - firstBw) * 10) / 10;
      const deltaStartPct =
        firstBw > 0 ? Math.round(((item.bw - firstBw) / firstBw) * 1000) / 10 : 0;

      return {
        dateISO: item.d,
        dateLabel,
        bw: item.bw,
        trend: runningTrend,
        deltaPrev,
        deltaStart,
        deltaStartPct,
      };
    });

    const values = points.map((p) => p.bw);
    const minBw = values.length > 0 ? Math.min(...values) : null;
    const maxBw = values.length > 0 ? Math.max(...values) : null;
    const avgBw =
      values.length > 0
        ? Math.round((values.reduce((acc, v) => acc + v, 0) / values.length) * 10) / 10
        : null;
    const latestBw = values.length > 0 ? values[values.length - 1] : student.bw || 0;
    const latestTrend = points.length > 0 ? points[points.length - 1].trend : latestBw;
    const startBw = values.length > 0 ? values[0] : student.bw || 0;
    const diffKg = values.length > 0 ? Math.round((latestBw - startBw) * 10) / 10 : 0;
    const diffPct =
      values.length > 0 && startBw > 0
        ? Math.round(((latestBw - startBw) / startBw) * 1000) / 10
        : 0;

    // Rate of change calculation (kg per week) over the last 14-30 days
    let rateKgPerWeek = 0;
    let ratePctPerWeek = 0;
    if (points.length >= 2) {
      const pEnd = points[points.length - 1];
      const endMs = new Date(pEnd.dateISO + 'T12:00:00').getTime();
      let bestStart = points[0];
      let bestDiff = Math.abs(endMs - new Date(bestStart.dateISO + 'T12:00:00').getTime() - 14 * 86400000);
      for (let i = 0; i < points.length - 1; i++) {
        const diff = Math.abs(endMs - new Date(points[i].dateISO + 'T12:00:00').getTime() - 14 * 86400000);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestStart = points[i];
        }
      }
      const elapsedDays = Math.max(1, (endMs - new Date(bestStart.dateISO + 'T12:00:00').getTime()) / 86400000);
      rateKgPerWeek = Math.round(((pEnd.trend - bestStart.trend) / elapsedDays) * 7 * 100) / 100;
      ratePctPerWeek = bestStart.trend > 0 ? Math.round((rateKgPerWeek / bestStart.trend) * 1000) / 10 : 0;
    }

    // Y Axis domain padding
    let yMin: number | 'auto' = 'auto';
    let yMax: number | 'auto' = 'auto';
    if (minBw !== null && maxBw !== null) {
      const low = targetWeight ? Math.min(minBw, targetWeight) : minBw;
      const high = targetWeight ? Math.max(maxBw, targetWeight) : maxBw;
      const padding = Math.max(1.5, Math.round(((high - low) * 0.2 + 1) * 10) / 10);
      yMin = Math.max(0, Math.floor((low - padding) * 10) / 10);
      yMax = Math.ceil((high + padding) * 10) / 10;
    }

    // Distance and projected time to target
    let targetDiffKg: number | null = null;
    let projectedWeeksToTarget: number | null = null;
    if (targetWeight !== null && latestBw > 0) {
      targetDiffKg = Math.round((latestBw - targetWeight) * 10) / 10;
      if (Math.abs(rateKgPerWeek) >= 0.1) {
        // If cutting and moving down, or bulking and moving up
        const isMovingTowards =
          (targetDiffKg > 0 && rateKgPerWeek < 0) || (targetDiffKg < 0 && rateKgPerWeek > 0);
        if (isMovingTowards) {
          projectedWeeksToTarget = Math.max(1, Math.round(Math.abs(targetDiffKg) / Math.abs(rateKgPerWeek)));
        }
      }
    }

    return {
      totalAllCount: allLogs.length,
      points,
      startBw,
      latestBw,
      latestTrend,
      minBw,
      maxBw,
      avgBw,
      diffKg,
      diffPct,
      rateKgPerWeek,
      ratePctPerWeek,
      targetDiffKg,
      projectedWeeksToTarget,
      yMin,
      yMax,
    };
  }, [student.bwLogs, student.bw, rangeFilter, targetWeight]);

  const handleQuickLogSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const w = parseFloat(quickWeight);
    if (!w || w <= 0) {
      appToast('Informe um peso válido em kg.', 'info');
      return;
    }
    if (onAddBwLog) {
      onAddBwLog(quickDate, w);
      appToast(`Pesagem de ${w.toFixed(1)} kg registrada em ${formatDateBR(quickDate)}!`, 'success');
      setIsQuickLogOpen(false);
      setQuickWeight('');
    } else if (onLogFirstBw) {
      onLogFirstBw();
    }
  };

  const getRateBadge = () => {
    const rate = model.rateKgPerWeek;
    if (model.points.length < 2) {
      return {
        label: 'Aguardando 2ª pesagem',
        detail: 'Registre mais pesagens para calcular o ritmo',
        badgeCls: 'bg-[#211312] text-[#ab9a86] border-[#3b1b18]',
        icon: Activity,
      };
    }
    if (Math.abs(rate) <= 0.15) {
      return {
        label: 'Manutenção / Estável',
        detail: `${rate > 0 ? '+' : ''}${rate} kg/sem (flutuação neutra)`,
        badgeCls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
        icon: Minus,
      };
    }
    if (rate < 0) {
      if (rate >= -0.75) {
        return {
          label: 'Cutting Saudável (Ritmo Ótimo)',
          detail: `${rate} kg/sem (${model.ratePctPerWeek}% do peso corporal)`,
          badgeCls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
          icon: TrendingDown,
        };
      }
      return {
        label: 'Perda Acelerada (Atenção)',
        detail: `${rate} kg/sem (cuidar preservação de força/massa)`,
        badgeCls: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
        icon: Flame,
      };
    }
    if (rate <= 0.5) {
      return {
        label: 'Bulking Controlado (Ganho Limpo)',
        detail: `+${rate} kg/sem (superávit ideal para força)`,
        badgeCls: 'bg-[#d9ac3c]/15 text-[#d9ac3c] border-[#d9ac3c]/50',
        icon: TrendingUp,
      };
    }
    return {
      label: 'Ganho Rápido de Peso',
      detail: `+${rate} kg/sem (superávit calórico elevado)`,
      badgeCls: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
      icon: TrendingUp,
    };
  };

  const rateBadge = getRateBadge();
  const RateIcon = rateBadge.icon;

  return (
    <div id="bodyweight-trend-chart" className="card-viking p-4 sm:p-5 space-y-4 border-[#34d399]/60">
      {/* Header & Range Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center shrink-0">
              <Scale className="w-4 h-4 text-[#34d399]" />
            </span>
            <div>
              <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] leading-tight">
                Evolução do Peso Corporal & Tendências
              </h3>
              <p className="text-[11px] sm:text-xs text-[#ab9a86]">
                Curva real com linha de tendência suavizada para filtrar retenção e acompanhar o ritmo semanal
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons & Period Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {onAddBwLog && (
            <button
              type="button"
              onClick={() => {
                setQuickDate(iso(new Date()));
                setIsQuickLogOpen(true);
              }}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#34d399] to-[#059669] text-[#071810] font-bold text-xs flex items-center gap-1.5 cursor-pointer hover:brightness-110 shadow"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Registrar Peso</span>
            </button>
          )}

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
            {(
              [
                ['30d', '30D'],
                ['90d', '90D'],
                ['6m', '6M'],
                ['1y', '1A'],
                ['all', 'Tudo'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setRangeFilter(key)}
                className={`px-2.5 py-1 min-h-[30px] rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                  rangeFilter === key
                    ? 'bg-[#34d399] text-[#081510] font-bold shadow-sm'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Quick Modal for Adding Weigh-in */}
      {isQuickLogOpen && (
        <div className="p-3.5 rounded-xl bg-[#1a1110] border border-[#34d399]/60 space-y-2.5 animate-fade-in">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#f2e8d2] flex items-center gap-1.5">
              <Scale className="w-3.5 h-3.5 text-[#34d399]" />
              <span>Nova Pesagem para {student.name}</span>
            </span>
            <button
              type="button"
              onClick={() => setIsQuickLogOpen(false)}
              className="p-1 text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
              aria-label="Fechar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleQuickLogSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label className="text-[11px] text-[#ab9a86] block mb-1">Data:</label>
              <input
                type="date"
                value={quickDate}
                onChange={(e) => setQuickDate(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg bg-[#120b0b] border border-[#3b1b18] text-xs text-[#f2e8d2] focus:border-[#34d399] focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="text-[11px] text-[#ab9a86] block mb-1">Peso Corporal (kg):</label>
              <input
                type="number"
                step="0.1"
                placeholder="Ex: 82.5"
                value={quickWeight}
                onChange={(e) => setQuickWeight(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg bg-[#120b0b] border border-[#3b1b18] text-xs text-[#f2e8d2] focus:border-[#34d399] focus:outline-none"
                required
                autoFocus
              />
            </div>
            <div className="flex items-end gap-2">
              <button
                type="submit"
                className="w-full min-h-[34px] px-3 py-1.5 rounded-lg bg-[#34d399] text-[#071810] font-bold text-xs hover:brightness-110 cursor-pointer flex items-center justify-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Salvar</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Tabular Summary Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
        {/* Latest Actual Weight */}
        <div className="px-3.5 py-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-0.5">
          <span className="text-[11px] text-[#ab9a86] block">Pesagem Atual</span>
          <div className="flex items-baseline gap-1.5">
            <strong className="font-mono text-base sm:text-lg font-bold text-[#34d399]">
              {model.latestBw > 0 ? `${model.latestBw.toFixed(1)} kg` : '—'}
            </strong>
          </div>
          <span className="text-[10px] text-[#ab9a86] block">
            {model.points.length > 0 ? formatDateBR(model.points[model.points.length - 1].dateISO) : 'Sem registros'}
          </span>
        </div>

        {/* Smoothed Trend Weight */}
        <div className="px-3.5 py-2.5 rounded-xl bg-[#150c0c] border border-[#d9ac3c]/40 space-y-0.5">
          <span className="text-[11px] text-[#d9ac3c] font-semibold block">Tendência Atual</span>
          <div className="flex items-baseline gap-1.5">
            <strong className="font-mono text-base sm:text-lg font-bold text-[#f2e8d2]">
              {model.latestTrend > 0 ? `${model.latestTrend.toFixed(1)} kg` : '—'}
            </strong>
          </div>
          <span className="text-[10px] text-[#ab9a86] block">Média móvel sem oscilações</span>
        </div>

        {/* Rate of Change per Week */}
        <div className="px-3.5 py-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-0.5">
          <span className="text-[11px] text-[#ab9a86] block">Ritmo Semanal</span>
          <strong
            className={`font-mono text-base sm:text-lg font-bold block ${
              model.rateKgPerWeek > 0
                ? 'text-amber-400'
                : model.rateKgPerWeek < 0
                ? 'text-emerald-400'
                : 'text-[#d9ac3c]'
            }`}
          >
            {model.points.length >= 2
              ? `${model.rateKgPerWeek > 0 ? '+' : ''}${model.rateKgPerWeek.toFixed(2)} kg/sem`
              : '—'}
          </strong>
          <span className="text-[10px] text-[#ab9a86] block">
            {model.ratePctPerWeek !== 0 ? `(${model.ratePctPerWeek > 0 ? '+' : ''}${model.ratePctPerWeek}%/sem)` : 'Estável'}
          </span>
        </div>

        {/* Net Period Change */}
        <div className="px-3.5 py-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-0.5">
          <span className="text-[11px] text-[#ab9a86] block">No Recorte</span>
          <strong
            className={`font-mono text-base sm:text-lg font-bold block ${
              model.diffKg > 0
                ? 'text-amber-400'
                : model.diffKg < 0
                ? 'text-emerald-400'
                : 'text-[#d9ac3c]'
            }`}
          >
            {model.points.length > 0
              ? `${model.diffKg > 0 ? '+' : ''}${model.diffKg.toFixed(1)} kg`
              : '—'}
          </strong>
          <span className="text-[10px] text-[#ab9a86] block">
            {model.points.length > 0 ? `${model.diffPct > 0 ? '+' : ''}${model.diffPct.toFixed(1)}% · ${model.points.length} pesagens` : '—'}
          </span>
        </div>
      </div>

      {/* Sports Science Weight Trend Interpretation Badge */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
        <div className="flex items-center gap-2">
          <span
            className={`px-2.5 py-1 rounded-lg text-xs font-bold border flex items-center gap-1.5 ${rateBadge.badgeCls}`}
          >
            <RateIcon className="w-3.5 h-3.5" />
            <span>{rateBadge.label}</span>
          </span>
          <span className="text-xs text-[#ab9a86]">{rateBadge.detail}</span>
        </div>

        {/* Goal Projection if target is set */}
        {targetWeight && (
          <div className="text-xs text-right">
            <span className="text-[#ab9a86] mr-1">Meta ({goalType}):</span>
            <strong className="font-mono text-[#d9ac3c]">{targetWeight.toFixed(1)} kg</strong>
            {model.targetDiffKg !== null && (
              <span className="ml-1 text-[11px] text-[#ab9a86] tabular-nums">
                ({Math.abs(model.targetDiffKg) <= 0.2
                  ? 'Meta batida! 🎉'
                  : model.targetDiffKg > 0
                  ? `faltam -${model.targetDiffKg} kg`
                  : `faltam +${Math.abs(model.targetDiffKg)} kg`}
                {model.projectedWeeksToTarget !== null && ` · ~${model.projectedWeeksToTarget} sem.`})
              </span>
            )}
          </div>
        )}
      </div>

      {/* Chart Visibility Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
        <span className="text-[11px] text-[#ab9a86] font-semibold">Exibir no gráfico:</span>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowTrendLine((prev) => !prev)}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer flex items-center gap-1.5 ${
              showTrendLine
                ? 'bg-[#d9ac3c]/20 text-[#d9ac3c] border-[#d9ac3c]'
                : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18]'
            }`}
          >
            <span className="w-2.5 h-0.5 bg-[#d9ac3c]" />
            <span>Tendência</span>
          </button>

          <button
            type="button"
            onClick={() => setShowRawLine((prev) => !prev)}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer flex items-center gap-1.5 ${
              showRawLine
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400'
                : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18]'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-[#34d399]" />
            <span>Pesagens Reais</span>
          </button>

          {targetWeight && (
            <button
              type="button"
              onClick={() => setShowTargetLine((prev) => !prev)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                showTargetLine
                  ? 'bg-amber-500/20 text-amber-300 border-amber-400'
                  : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18]'
              }`}
            >
              <Target className="w-3 h-3 text-[#f59e0b]" />
              <span>Meta ({targetWeight} kg)</span>
            </button>
          )}

          {model.avgBw !== null && (
            <button
              type="button"
              onClick={() => setShowAverageLine((prev) => !prev)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                showAverageLine
                  ? 'bg-sky-500/20 text-sky-300 border-sky-400'
                  : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18]'
              }`}
            >
              <span className="w-2.5 h-0.5 border-t border-dashed border-sky-400" />
              <span>Média ({model.avgBw} kg)</span>
            </button>
          )}
        </div>
      </div>

      {/* Recharts LineChart */}
      <div className="pt-1">
        {model.points.length > 0 ? (
          <ResponsiveContainer width="100%" height={model.points.length >= 6 ? 320 : 275}>
            <LineChart
              data={model.points}
              margin={{ top: 16, right: 18, left: -4, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" />
              <XAxis
                dataKey="dateLabel"
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
                minTickGap={16}
              />
              <YAxis
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
                width={56}
                domain={[model.yMin, model.yMax]}
                unit="kg"
              />
              <Tooltip content={<BodyWeightTooltip />} />
              <Legend
                verticalAlign="top"
                height={32}
                iconType="circle"
                wrapperStyle={{ fontSize: 11, color: '#ab9a86' }}
              />

              {/* Reference: Average */}
              {showAverageLine && model.avgBw !== null && (
                <ReferenceLine
                  y={model.avgBw}
                  stroke="#6fa8bf"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                  label={{
                    value: `Média ${model.avgBw.toFixed(1)} kg`,
                    position: 'insideBottomRight',
                    fill: '#6fa8bf',
                    fontSize: 10,
                    fontWeight: 'bold',
                  }}
                />
              )}

              {/* Reference: Goal Target */}
              {showTargetLine && targetWeight !== null && (
                <ReferenceLine
                  y={targetWeight}
                  stroke="#f59e0b"
                  strokeDasharray="5 5"
                  strokeWidth={2}
                  label={{
                    value: `Meta: ${targetWeight} kg (${goalType})`,
                    position: 'insideTopRight',
                    fill: '#f59e0b',
                    fontSize: 11,
                    fontWeight: 'bold',
                  }}
                />
              )}

              {/* Line 1: Actual Measured Weight (Points & Connection) */}
              {showRawLine && (
                <Line
                  type="monotone"
                  dataKey="bw"
                  name="Pesagem Real"
                  stroke="#34d399"
                  strokeWidth={2}
                  strokeOpacity={0.8}
                  dot={{
                    fill: '#34d399',
                    r: model.points.length <= 4 ? 5 : 3.5,
                    strokeWidth: 0,
                  }}
                  activeDot={{ r: 6.5, stroke: '#f2e8d2', strokeWidth: 1.5 }}
                  isAnimationActive={false}
                />
              )}

              {/* Line 2: Smoothed Trend Line (Viking Gold) */}
              {showTrendLine && (
                <Line
                  type="monotone"
                  dataKey="trend"
                  name="Tendência de Peso"
                  stroke="#d9ac3c"
                  strokeWidth={3}
                  dot={false}
                  activeDot={{
                    r: 6,
                    fill: '#d9ac3c',
                    stroke: '#150c0c',
                    strokeWidth: 2,
                  }}
                  isAnimationActive={false}
                />
              )}

              {model.points.length >= 6 && (
                <Brush
                  dataKey="dateLabel"
                  height={24}
                  stroke="#34d399"
                  fill="#150c0c"
                  travellerWidth={10}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        ) : model.totalAllCount > 0 ? (
          <div className="p-8 text-center bg-[#150c0c] rounded-xl border border-[#3b1b18] space-y-3">
            <p className="text-sm text-[#ab9a86]">
              Nenhuma pesagem encontrada para este intervalo selecionado.
            </p>
            <button
              type="button"
              onClick={() => setRangeFilter('all')}
              className="px-4 py-2 min-h-[40px] rounded-xl bg-[#211312] border border-[#d9ac3c]/60 text-xs font-semibold text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Mostrar todo o histórico</span>
            </button>
          </div>
        ) : (
          <div className="p-8 text-center bg-[#150c0c] rounded-xl border border-[#3b1b18] space-y-3">
            <p className="text-sm text-[#ab9a86]">
              Nenhuma medição de peso corporal registrada para {student.name}.
            </p>
            {(onAddBwLog || onLogFirstBw) && (
              <button
                type="button"
                onClick={() => {
                  if (onAddBwLog) {
                    setIsQuickLogOpen(true);
                  } else if (onLogFirstBw) {
                    onLogFirstBw();
                  }
                }}
                className="px-4 py-2 min-h-[40px] rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Registrar primeira pesagem</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
