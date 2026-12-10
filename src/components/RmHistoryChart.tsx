import React, { useMemo, useState, useEffect } from 'react';
import { ExerciseLibraryItem, Student } from '../types';
import { LIFTS, formatDateBR } from '../utils/calc';
import {
  extractUnifiedExerciseSessions,
  UnifiedPerformanceSession,
} from '../utils/performance';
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
import { Activity, Plus, RotateCcw } from 'lucide-react';

interface RmHistoryChartProps {
  student: Student;
  lib?: ExerciseLibraryItem[];
  onLogFirstLoad?: () => void;
  externalRangeFilter?: RangeFilter;
}

type MetricMode = 'e1rm' | 'pr' | 'raw';
type RangeFilter = '30d' | '90d' | '6m' | '1y' | 'all';

const LIFT_PALETTE = [
  '#d9ac3c',
  '#e04f44',
  '#6fa8bf',
  '#34d399',
  '#f59e0b',
  '#a78bfa',
  '#38bdf8',
  '#fb7185',
  '#2dd4bf',
  '#facc15',
];

const FIXED_COLORS: Record<string, string> = {
  Agachamento: '#d9ac3c',
  Supino: '#e04f44',
  Terra: '#6fa8bf',
};

interface DateLiftDetail {
  e1rm: number;
  pr: number;
  raw: number;
  weight: number;
  reps: number;
  isPR: boolean;
  source: UnifiedPerformanceSession['source'];
  avgRpe: number | null;
}

interface ChartPoint {
  dateISO: string;
  dateLabel: string;
  [key: string]: string | number | boolean | null | DateLiftDetail | Record<string, DateLiftDetail>;
}

interface CustomTooltipPayloadItem {
  dataKey?: string | number;
  name?: string;
  value?: number | null;
  color?: string;
  payload?: ChartPoint;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  metricMode: MetricMode;
  baselines: Record<string, number | null>;
}

const RmCustomTooltip: React.FC<CustomTooltipProps> = ({
  active,
  payload,
  metricMode,
  baselines,
}) => {
  if (!active || !payload || payload.length === 0) return null;

  const point = payload[0]?.payload;
  if (!point) return null;

  const detailsMap = (point._details || {}) as Record<string, DateLiftDetail>;
  const visibleItems = payload.filter(
    (entry) => entry.value !== null && entry.value !== undefined && entry.name
  );

  if (visibleItems.length === 0) return null;

  const metricTitle =
    metricMode === 'e1rm'
      ? '1RM Estimada (e1RM)'
      : metricMode === 'pr'
      ? 'Recorde Pessoal Acumulado'
      : 'Carga Máxima Levantada';

  return (
    <div className="bg-[#150c0c]/95 border border-[#d9ac3c]/70 rounded-xl p-3 shadow-xl min-w-[220px] max-w-[300px] text-xs space-y-2">
      <div className="border-b border-[#3b1b18] pb-1.5 flex items-center justify-between gap-3">
        <span className="font-bold text-[#f2e8d2] tabular-nums">
          {formatDateBR(point.dateISO)}
        </span>
        <span className="text-[11px] text-[#ab9a86]">{metricTitle}</span>
      </div>

      <div className="space-y-2">
        {visibleItems.map((entry) => {
          const liftName = String(entry.name || '');
          const val = Number(entry.value);
          const detail = detailsMap[liftName];
          const base = baselines[liftName];
          const diff =
            base !== null && base !== undefined ? Math.round((val - base) * 10) / 10 : null;

          return (
            <div key={liftName} className="space-y-0.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: entry.color || '#d9ac3c' }}
                  />
                  <span className="font-semibold text-[#f2e8d2] truncate">{liftName}</span>
                </div>
                <span className="font-mono font-bold text-[#d9ac3c] tabular-nums shrink-0">
                  {val} kg
                </span>
              </div>

              {detail && (
                <div className="space-y-0.5 pl-4 text-[11px] text-[#ab9a86] tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span>
                      {detail.source === 'assessment'
                        ? 'Avaliação'
                        : detail.source === 'workout'
                        ? 'Treino'
                        : 'Registro'}
                      : {detail.weight} kg ×{' '}
                      {detail.reps}
                      {detail.isPR ? ' · Novo PR' : ''}
                    </span>
                    {diff !== null && (
                      <span className={diff >= 0 ? 'text-emerald-400' : 'text-[#f87171]'}>
                        {diff >= 0 ? '+' : ''}
                        {diff} kg
                      </span>
                    )}
                  </div>
                  {detail.avgRpe !== null && (
                    <div className="text-[10px] text-amber-400">
                      RPE médio: {detail.avgRpe}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const RmHistoryChart: React.FC<RmHistoryChartProps> = ({
  student,
  lib = [],
  onLogFirstLoad,
  externalRangeFilter,
}) => {
  const [metricMode, setMetricMode] = useState<MetricMode>('e1rm');
  const [rangeFilter, setRangeFilter] = useState<RangeFilter>(externalRangeFilter || 'all');
  const [selectedLifts, setSelectedLifts] = useState<string[]>([]);

  useEffect(() => {
    if (externalRangeFilter) {
      setRangeFilter(externalRangeFilter);
    }
  }, [externalRangeFilter]);

  // Extract all valid lift logs + executed workouts and build chronological history
  const model = useMemo(() => {
    const validSessions = extractUnifiedExerciseSessions(student, lib);

    const liftCountMap: Record<string, number> = {};
    validSessions.forEach((l) => {
      liftCountMap[l.liftName] = (liftCountMap[l.liftName] || 0) + 1;
    });

    const allLifts = Object.keys(liftCountMap).sort((a, b) => {
      const idxA = LIFTS.indexOf(a as (typeof LIFTS)[number]);
      const idxB = LIFTS.indexOf(b as (typeof LIFTS)[number]);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return (liftCountMap[b] || 0) - (liftCountMap[a] || 0) || a.localeCompare(b);
    });

    const liftColors: Record<string, string> = {};
    let extraIdx = 3;
    allLifts.forEach((lift) => {
      if (FIXED_COLORS[lift]) {
        liftColors[lift] = FIXED_COLORS[lift];
      } else {
        liftColors[lift] = LIFT_PALETTE[extraIdx % LIFT_PALETTE.length];
        extraIdx += 1;
      }
    });

    // Apply time-range filter relative to latest session date
    let filteredSessions = validSessions;
    if (rangeFilter !== 'all' && validSessions.length > 0) {
      const latestDateStr = validSessions[validSessions.length - 1].dateISO;
      const latestMs = new Date(latestDateStr + 'T12:00:00').getTime();
      const daysMap: Record<Exclude<RangeFilter, 'all'>, number> = {
        '30d': 30,
        '90d': 90,
        '6m': 183,
        '1y': 365,
      };
      const cutoffMs = latestMs - daysMap[rangeFilter] * 86400000;
      filteredSessions = validSessions.filter(
        (l) => new Date(l.dateISO + 'T12:00:00').getTime() >= cutoffMs
      );
    }

    // Group by exact date + lift to get best set on each session date
    const dateSet = new Set<string>();
    const byDateLift: Record<
      string,
      Record<
        string,
        {
          bestE1: number;
          bestRaw: number;
          bestWeight: number;
          bestReps: number;
          source: UnifiedPerformanceSession['source'];
          avgRpe: number | null;
        }
      >
    > = {};

    filteredSessions.forEach((entry) => {
      const d = entry.dateISO;
      dateSet.add(d);
      if (!byDateLift[d]) byDateLift[d] = {};
      const prev = byDateLift[d][entry.liftName];
      if (!prev) {
        byDateLift[d][entry.liftName] = {
          bestE1: entry.e1rm,
          bestRaw: entry.weight,
          bestWeight: entry.weight,
          bestReps: entry.reps,
          source: entry.source,
          avgRpe: entry.avgRpe,
        };
      } else {
        const isBetterE1 = entry.e1rm > prev.bestE1;
        byDateLift[d][entry.liftName] = {
          bestE1: Math.max(prev.bestE1, entry.e1rm),
          bestRaw: Math.max(prev.bestRaw, entry.weight),
          bestWeight: isBetterE1 ? entry.weight : prev.bestWeight,
          bestReps: isBetterE1 ? entry.reps : prev.bestReps,
          source: isBetterE1 ? entry.source : prev.source,
          avgRpe: entry.avgRpe ?? prev.avgRpe,
        };
      }
    });

    const sortedDates = Array.from(dateSet).sort();
    const runningPR: Record<string, number> = {};
    const seenLiftCount: Record<string, number> = {};

    const points: ChartPoint[] = sortedDates.map((d) => {
      const parts = d.split('-');
      const shortDate = parts.length === 3 ? `${parts[2]}/${parts[1]}` : d;
      const details: Record<string, DateLiftDetail> = {};
      const point: ChartPoint = {
        dateISO: d,
        dateLabel: shortDate,
        _details: details,
      };

      allLifts.forEach((lift) => {
        const rec = byDateLift[d]?.[lift];
        if (rec) {
          seenLiftCount[lift] = (seenLiftCount[lift] || 0) + 1;
          const prevPR = runningPR[lift] || 0;
          const isPR = seenLiftCount[lift] > 1 && rec.bestE1 > prevPR;
          const nextPR = Math.max(prevPR, rec.bestE1);
          runningPR[lift] = nextPR;

          details[lift] = {
            e1rm: Math.round(rec.bestE1),
            pr: Math.round(nextPR),
            raw: Math.round(rec.bestRaw * 10) / 10,
            weight: rec.bestWeight,
            reps: rec.bestReps,
            isPR,
            source: rec.source,
            avgRpe: rec.avgRpe,
          };

          point[`${lift}__e1rm`] = Math.round(rec.bestE1);
          point[`${lift}__pr`] = Math.round(nextPR);
          point[`${lift}__raw`] = Math.round(rec.bestRaw * 10) / 10;
        } else {
          if (runningPR[lift]) {
            point[`${lift}__pr`] = Math.round(runningPR[lift]);
          } else {
            point[`${lift}__pr`] = null;
          }
          point[`${lift}__e1rm`] = null;
          point[`${lift}__raw`] = null;
        }
      });

      return point;
    });

    return {
      allLifts,
      liftColors,
      liftCountMap,
      points,
      totalValidLogs: validSessions.length,
    };
  }, [student, lib, rangeFilter]);

  // Initialize / reconcile selected lifts when student changes
  useEffect(() => {
    setSelectedLifts((prev) => {
      const validPrev = prev.filter((l) => model.allLifts.includes(l));
      if (validPrev.length > 0) return validPrev;
      // Default to SBD lifts that have data, or up to first 4 lifts
      const sbdPresent = model.allLifts.filter((l) =>
        LIFTS.includes(l as (typeof LIFTS)[number])
      );
      if (sbdPresent.length > 0) return sbdPresent;
      return model.allLifts.slice(0, 4);
    });
  }, [student.id, model.allLifts]);

  const activeLifts = useMemo(
    () => selectedLifts.filter((l) => model.allLifts.includes(l)),
    [selectedLifts, model.allLifts]
  );

  // Baselines and summary stats per active lift in the filtered points
  const liftSummaries = useMemo(() => {
    const baselines: Record<string, number | null> = {};
    const rows = activeLifts.map((lift) => {
      const dataKey = `${lift}__${metricMode}`;
      const vals = model.points
        .map((pt) => pt[dataKey])
        .filter((v): v is number => typeof v === 'number' && v > 0);
      const first = vals.length > 0 ? vals[0] : null;
      const latest = vals.length > 0 ? vals[vals.length - 1] : null;
      const peak = vals.length > 0 ? Math.max(...vals) : null;
      const deltaKg =
        first !== null && latest !== null ? Math.round((latest - first) * 10) / 10 : null;
      const deltaPct =
        first !== null && latest !== null && first > 0
          ? Math.round(((latest - first) / first) * 1000) / 10
          : null;
      baselines[lift] = first;

      return {
        lift,
        color: model.liftColors[lift] || '#d9ac3c',
        first,
        latest,
        peak,
        deltaKg,
        deltaPct,
        sessions: model.points.filter((pt) => {
          const det = pt._details as Record<string, DateLiftDetail> | undefined;
          return Boolean(det?.[lift]);
        }).length,
      };
    });

    return { baselines, rows };
  }, [activeLifts, metricMode, model]);

  const toggleLift = (lift: string) => {
    setSelectedLifts((prev) => {
      if (prev.includes(lift)) {
        if (prev.length === 1) return prev; // Keep at least one lift selected
        return prev.filter((l) => l !== lift);
      }
      return [...prev, lift];
    });
  };

  const singleSelectedLift = activeLifts.length === 1 ? activeLifts[0] : null;
  const singleLiftTarget = singleSelectedLift
    ? student.rmTargets?.[singleSelectedLift] ?? student.rmGoals?.[singleSelectedLift]?.target ?? 0
    : 0;

  const sbdAvailable = model.allLifts.filter((l) =>
    LIFTS.includes(l as (typeof LIFTS)[number])
  );

  return (
    <div className="card-viking p-3.5 sm:p-5 space-y-4">
      {/* Header & Interactive Metric / Range Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
            <Activity className="w-5 h-5 text-[#d9ac3c] shrink-0" />
            <span>Histórico de RM por Levantamento</span>
          </h3>
          <p className="text-xs text-[#ab9a86] mt-0.5">
            Evolução cronológica de cada levantamento — ative ou oculte séries, alterne a métrica e arraste o seletor inferior para dar zoom
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Metric Segmented Control */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
            {(
              [
                ['e1rm', 'e1RM (kg)'],
                ['pr', 'Recorde PR'],
                ['raw', 'Carga Real'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setMetricMode(key)}
                className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  metricMode === key
                    ? 'bg-[#d9ac3c] text-black'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Time Range Segmented Control */}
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
                className={`px-2.5 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                  rangeFilter === key
                    ? 'bg-[#211312] text-[#d9ac3c] border border-[#d9ac3c]/60'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Interactive Lift Selector Toolbar */}
      {model.allLifts.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedLifts(model.allLifts)}
            className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeLifts.length === model.allLifts.length
                ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
            }`}
          >
            Todos ({model.allLifts.length})
          </button>

          {sbdAvailable.length > 1 && model.allLifts.length > sbdAvailable.length && (
            <button
              type="button"
              onClick={() => setSelectedLifts(sbdAvailable)}
              className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeLifts.length === sbdAvailable.length &&
                sbdAvailable.every((l) => activeLifts.includes(l))
                  ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                  : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              Apenas SBD
            </button>
          )}

          <span className="text-[#3b1b18] select-none hidden sm:inline">|</span>

          {model.allLifts.map((lift) => {
            const isSelected = activeLifts.includes(lift);
            const color = model.liftColors[lift] || '#d9ac3c';
            return (
              <button
                key={lift}
                type="button"
                onClick={() => toggleLift(lift)}
                aria-pressed={isSelected}
                className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold border transition-colors cursor-pointer inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${
                  isSelected
                    ? 'bg-[#211312] text-[#f2e8d2] border-[#d9ac3c]/60'
                    : 'bg-[#150c0c] text-[#ab9a86]/70 border-[#3b1b18] hover:text-[#f2e8d2]'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{
                    backgroundColor: color,
                    opacity: isSelected ? 1 : 0.35,
                  }}
                />
                <span>{lift}</span>
                <span className="text-[11px] font-mono tabular-nums text-[#ab9a86]">
                  {model.liftCountMap[lift]}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Tabular Summary Strip per Selected Lift */}
      {liftSummaries.rows.length > 0 && model.points.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {liftSummaries.rows.map((row) => (
            <div
              key={row.lift}
              className="px-3.5 py-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: row.color }}
                  />
                  <span className="text-xs font-semibold text-[#f2e8d2] truncate">
                    {row.lift}
                  </span>
                </div>
                <div className="text-[11px] text-[#ab9a86] tabular-nums mt-0.5 flex items-center gap-1.5">
                  <span>Início: {row.first !== null ? `${row.first} kg` : '—'}</span>
                  <span aria-hidden="true">·</span>
                  <span>Pico: {row.peak !== null ? `${row.peak} kg` : '—'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{row.sessions} reg.</span>
                </div>
              </div>

              <div className="text-right shrink-0 tabular-nums">
                <span className="font-mono text-sm font-bold text-[#d9ac3c] block">
                  {row.latest !== null ? `${row.latest} kg` : '—'}
                </span>
                {row.deltaKg !== null && (
                  <span
                    className={`text-[11px] font-semibold block ${
                      row.deltaKg >= 0 ? 'text-emerald-400' : 'text-[#f87171]'
                    }`}
                  >
                    {row.deltaKg >= 0 ? '+' : ''}
                    {row.deltaKg} kg
                    {row.deltaPct !== null ? ` (${row.deltaPct >= 0 ? '+' : ''}${row.deltaPct}%)` : ''}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Main Interactive Recharts LineChart */}
      <div className="pt-1">
        {model.points.length > 0 && activeLifts.length > 0 ? (
          <ResponsiveContainer width="100%" height={model.points.length >= 3 ? 370 : 320}>
            <LineChart
              data={model.points}
              margin={{ top: 14, right: 16, left: 0, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" />
              <XAxis
                dataKey="dateLabel"
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
                minTickGap={18}
              />
              <YAxis
                width={54}
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
                domain={['auto', 'auto']}
                unit="kg"
              />
              <Tooltip
                content={
                  <RmCustomTooltip
                    metricMode={metricMode}
                    baselines={liftSummaries.baselines}
                  />
                }
              />
              <Legend
                wrapperStyle={{ paddingTop: '8px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                onClick={(entry) => {
                  const liftName = typeof entry?.value === 'string' ? entry.value : '';
                  if (liftName && model.allLifts.includes(liftName)) {
                    toggleLift(liftName);
                  }
                }}
              />

              {singleSelectedLift && singleLiftTarget > 0 && metricMode !== 'raw' && (
                <ReferenceLine
                  y={singleLiftTarget}
                  stroke="#34d399"
                  strokeDasharray="6 4"
                  strokeWidth={2}
                  label={{
                    value: `Meta ${singleSelectedLift}: ${singleLiftTarget} kg`,
                    position: 'insideTopRight',
                    fill: '#34d399',
                    fontSize: 11,
                    fontWeight: 'bold',
                  }}
                />
              )}

              {activeLifts.map((lift) => {
                const color = model.liftColors[lift] || '#d9ac3c';
                return (
                  <Line
                    key={lift}
                    type="monotone"
                    dataKey={`${lift}__${metricMode}`}
                    name={lift}
                    stroke={color}
                    strokeWidth={2.5}
                    dot={{ fill: color, r: model.points.length <= 2 ? 5 : 3.5, strokeWidth: 0 }}
                    activeDot={{ r: 6.5, stroke: '#f2e8d2', strokeWidth: 1.5 }}
                    connectNulls
                    isAnimationActive={false}
                  />
                );
              })}

              {model.points.length >= 3 && (
                <Brush
                  dataKey="dateLabel"
                  height={26}
                  stroke="#d9ac3c"
                  fill="#150c0c"
                  travellerWidth={10}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        ) : model.totalValidLogs > 0 ? (
          <div className="p-8 text-center bg-[#150c0c] rounded-xl border border-[#3b1b18] space-y-3">
            <p className="text-sm text-[#ab9a86]">
              Nenhum registro de RM encontrado neste recorte de período.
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
              Ainda não há registros de carga para montar o histórico de RM deste atleta.
            </p>
            {onLogFirstLoad && (
              <button
                type="button"
                onClick={onLogFirstLoad}
                className="px-4 py-2 min-h-[40px] rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Registrar primeira carga</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
