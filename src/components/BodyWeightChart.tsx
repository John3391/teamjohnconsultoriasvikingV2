import React, { useMemo, useState } from 'react';
import { BodyWeightLog, Student } from '../types';
import { formatDateBR } from '../utils/calc';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Brush,
} from 'recharts';
import { Scale, Plus, RotateCcw, Target } from 'lucide-react';

interface BodyWeightChartProps {
  student: Student;
  onLogFirstBw?: () => void;
}

type RangeFilter = '30d' | '90d' | '6m' | '1y' | 'all';

interface BwChartPoint {
  dateISO: string;
  dateLabel: string;
  bw: number;
  deltaPrev: number | null;
  deltaStart: number;
  deltaStartPct: number;
}

interface CustomTooltipPayloadItem {
  value?: number;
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

  return (
    <div className="bg-[#150c0c]/95 border border-[#34d399]/70 rounded-xl p-3 shadow-xl min-w-[205px] text-xs space-y-1.5">
      <div className="border-b border-[#3b1b18] pb-1.5 flex items-center justify-between gap-3">
        <span className="font-bold text-[#f2e8d2] tabular-nums">
          {formatDateBR(point.dateISO)}
        </span>
        <span className="text-[11px] text-[#ab9a86]">Peso Corporal</span>
      </div>

      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[#ab9a86]">Medição</span>
        <span className="font-mono text-sm font-bold text-[#34d399] tabular-nums">
          {point.bw.toFixed(1)} kg
        </span>
      </div>

      {point.deltaPrev !== null && (
        <div className="flex items-center justify-between gap-3 text-[11px] tabular-nums">
          <span className="text-[#ab9a86]">Vs. anterior</span>
          <span
            className={`font-semibold ${
              point.deltaPrev > 0
                ? 'text-[#34d399]'
                : point.deltaPrev < 0
                ? 'text-[#f87171]'
                : 'text-[#ab9a86]'
            }`}
          >
            {point.deltaPrev > 0 ? '+' : ''}
            {point.deltaPrev.toFixed(1)} kg
          </span>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 text-[11px] tabular-nums">
        <span className="text-[#ab9a86]">No período</span>
        <span
          className={`font-semibold ${
            point.deltaStart > 0
              ? 'text-[#34d399]'
              : point.deltaStart < 0
              ? 'text-[#f87171]'
              : 'text-[#ab9a86]'
          }`}
        >
          {point.deltaStart > 0 ? '+' : ''}
          {point.deltaStart.toFixed(1)} kg ({point.deltaStartPct > 0 ? '+' : ''}
          {point.deltaStartPct.toFixed(1)}%)
        </span>
      </div>
    </div>
  );
};

export const BodyWeightChart: React.FC<BodyWeightChartProps> = ({
  student,
  onLogFirstBw,
}) => {
  const [rangeFilter, setRangeFilter] = useState<RangeFilter>('all');
  const [showAverageLine, setShowAverageLine] = useState<boolean>(true);

  const activeBwGoal = useMemo(() => {
    return (student.goals || []).find(
      (g) => g.type === 'peso_corporal' && g.status !== 'expirada' && g.targetVal > 0
    );
  }, [student.goals]);

  const model = useMemo(() => {
    const validSorted: BodyWeightLog[] = (student.bwLogs || [])
      .filter((item) => Boolean(item?.d) && Number.isFinite(Number(item.bw)) && Number(item.bw) > 0)
      .map((item) => ({
        d: String(item.d),
        bw: Math.round(Number(item.bw) * 10) / 10,
      }))
      .sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));

    // Deduplicate identical dates keeping the last logged weight
    const dedupMap = new Map<string, BodyWeightLog>();
    validSorted.forEach((entry) => {
      dedupMap.set(entry.d, entry);
    });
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
    }

    const spansMultipleYears =
      filtered.length > 1 &&
      filtered[0].d.slice(0, 4) !== filtered[filtered.length - 1].d.slice(0, 4);

    const firstBw = filtered.length > 0 ? filtered[0].bw : student.bw || 0;

    const points: BwChartPoint[] = filtered.map((item, idx) => {
      const parts = item.d.split('-');
      const dateLabel =
        parts.length === 3
          ? spansMultipleYears
            ? `${parts[2]}/${parts[1]}/${parts[0].slice(2)}`
            : `${parts[2]}/${parts[1]}`
          : item.d;
      const prevBw = idx > 0 ? filtered[idx - 1].bw : null;
      const deltaPrev = prevBw !== null ? Math.round((item.bw - prevBw) * 10) / 10 : null;
      const deltaStart = Math.round((item.bw - firstBw) * 10) / 10;
      const deltaStartPct =
        firstBw > 0 ? Math.round(((item.bw - firstBw) / firstBw) * 1000) / 10 : 0;

      return {
        dateISO: item.d,
        dateLabel,
        bw: item.bw,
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
    const startBw = values.length > 0 ? values[0] : student.bw || 0;
    const diffKg =
      values.length > 0 ? Math.round((latestBw - startBw) * 10) / 10 : 0;
    const diffPct =
      values.length > 0 && startBw > 0
        ? Math.round(((latestBw - startBw) / startBw) * 1000) / 10
        : 0;

    let yMin: number | 'auto' = 'auto';
    let yMax: number | 'auto' = 'auto';
    if (minBw !== null && maxBw !== null) {
      const targetVal = activeBwGoal?.targetVal;
      const low = targetVal ? Math.min(minBw, targetVal) : minBw;
      const high = targetVal ? Math.max(maxBw, targetVal) : maxBw;
      const padding = Math.max(1.5, Math.round(((high - low) * 0.2 + 1) * 10) / 10);
      yMin = Math.max(0, Math.floor((low - padding) * 10) / 10);
      yMax = Math.ceil((high + padding) * 10) / 10;
    }

    return {
      totalAllCount: allLogs.length,
      points,
      startBw,
      latestBw,
      minBw,
      maxBw,
      avgBw,
      diffKg,
      diffPct,
      yMin,
      yMax,
    };
  }, [student.bwLogs, student.bw, rangeFilter, activeBwGoal?.targetVal]);

  return (
    <div className="card-viking p-3.5 sm:p-5 space-y-4">
      {/* Header & Range Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
            <Scale className="w-5 h-5 text-[#34d399] shrink-0" />
            <span>Evolução do Peso Corporal (BW)</span>
          </h3>
          <p className="text-xs text-[#ab9a86] mt-0.5">
            Acompanhamento cronológico das pesagens em kg ao longo do tempo
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {model.points.length >= 2 && model.avgBw !== null && (
            <button
              type="button"
              onClick={() => setShowAverageLine((prev) => !prev)}
              aria-pressed={showAverageLine}
              className={`px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                showAverageLine
                  ? 'bg-[#211312] text-[#d9ac3c] border-[#d9ac3c]/60'
                  : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
              }`}
            >
              Média ({model.avgBw} kg)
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
                className={`px-2.5 py-1.5 min-h-[34px] rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                  rangeFilter === key
                    ? 'bg-[#34d399] text-[#081510]'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Tabular Summary Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
        <div className="px-3.5 py-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] block">Peso Atual</span>
          <strong className="font-mono text-base font-bold text-[#34d399]">
            {model.latestBw > 0 ? `${model.latestBw.toFixed(1)} kg` : '—'}
          </strong>
        </div>

        <div className="px-3.5 py-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] block">Início do Recorte</span>
          <strong className="font-mono text-base font-bold text-[#f2e8d2]">
            {model.points.length > 0 ? `${model.startBw.toFixed(1)} kg` : '—'}
          </strong>
        </div>

        <div className="px-3.5 py-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] block">Variação</span>
          <strong
            className={`font-mono text-base font-bold ${
              model.diffKg > 0
                ? 'text-[#34d399]'
                : model.diffKg < 0
                ? 'text-[#f87171]'
                : 'text-[#d9ac3c]'
            }`}
          >
            {model.points.length > 0
              ? `${model.diffKg > 0 ? '+' : ''}${model.diffKg.toFixed(1)} kg (${model.diffPct > 0 ? '+' : ''}${model.diffPct.toFixed(1)}%)`
              : '—'}
          </strong>
        </div>

        <div className="px-3.5 py-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] block">Mín / Máx · Reg.</span>
          <strong className="font-mono text-sm sm:text-base font-bold text-[#d9ac3c]">
            {model.minBw !== null && model.maxBw !== null
              ? `${model.minBw.toFixed(1)}–${model.maxBw.toFixed(1)} kg`
              : '—'}
          </strong>
          {model.points.length > 0 && (
            <span className="text-[10px] text-[#ab9a86] ml-1.5">
              · {model.points.length}x
            </span>
          )}
        </div>
      </div>

      {/* Active Bodyweight Goal Notice (if set) */}
      {activeBwGoal && (
        <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-xs tabular-nums">
          <span className="inline-flex items-center gap-1.5 text-[#ab9a86]">
            <Target className="w-3.5 h-3.5 text-[#d9ac3c] shrink-0" />
            <span>{activeBwGoal.title}</span>
          </span>
          <span className="font-mono font-bold text-[#d9ac3c] shrink-0">
            Meta: {activeBwGoal.targetVal} {activeBwGoal.unit || 'kg'}
          </span>
        </div>
      )}

      {/* Recharts LineChart */}
      <div className="pt-1">
        {model.points.length > 0 ? (
          <ResponsiveContainer width="100%" height={model.points.length >= 6 ? 300 : 265}>
            <LineChart
              data={model.points}
              margin={{ top: 14, right: 16, left: -4, bottom: 8 }}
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
                width={54}
                domain={[model.yMin, model.yMax]}
                unit="kg"
              />
              <Tooltip content={<BodyWeightTooltip />} />

              {showAverageLine && model.points.length >= 2 && model.avgBw !== null && (
                <ReferenceLine
                  y={model.avgBw}
                  stroke="#d9ac3c"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                  label={{
                    value: `Média ${model.avgBw.toFixed(1)} kg`,
                    position: 'insideBottomRight',
                    fill: '#d9ac3c',
                    fontSize: 10,
                    fontWeight: 'bold',
                  }}
                />
              )}

              {activeBwGoal && (
                <ReferenceLine
                  y={activeBwGoal.targetVal}
                  stroke="#f59e0b"
                  strokeDasharray="6 4"
                  strokeWidth={2}
                  label={{
                    value: `Meta: ${activeBwGoal.targetVal} kg`,
                    position: 'insideTopRight',
                    fill: '#f59e0b',
                    fontSize: 11,
                    fontWeight: 'bold',
                  }}
                />
              )}

              <Line
                type="monotone"
                dataKey="bw"
                name="Peso Corporal (kg)"
                stroke="#34d399"
                strokeWidth={3}
                dot={{
                  fill: '#34d399',
                  r: model.points.length <= 4 ? 5 : 3.5,
                  strokeWidth: 0,
                }}
                activeDot={{ r: 7, stroke: '#f2e8d2', strokeWidth: 1.5 }}
                isAnimationActive={false}
              />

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
              Nenhuma medição de peso corporal registrada neste período.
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
            {onLogFirstBw && (
              <button
                type="button"
                onClick={onLogFirstBw}
                className="px-4 py-2 min-h-[40px] rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Registrar primeira medição</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
