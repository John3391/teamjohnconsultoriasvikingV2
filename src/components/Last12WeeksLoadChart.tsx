import React, { useMemo, useState } from 'react';
import { ExerciseLibraryItem, Student } from '../types';
import {
  LIFTS,
  LIFT_COLORS,
  formatDateBR,
  getPercentVariationInfo,
  iso,
} from '../utils/calc';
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
} from 'recharts';
import { TrendingUp, Plus, RotateCcw } from 'lucide-react';

type MainLift = (typeof LIFTS)[number];
type MetricMode = 'weight' | 'e1rm';

interface Last12WeeksLoadChartProps {
  student: Student;
  lib?: ExerciseLibraryItem[];
  onLogFirstLoad?: () => void;
}

interface WeekLiftDetail {
  weight: number;
  e1rm: number;
  reps: number;
  sets: number;
  avgRpe: number | null;
  source: UnifiedPerformanceSession['source'];
  dateISO: string;
  exerciseName: string;
  sessionsInWeek: number;
}

interface WeeklyChartPoint {
  weekKey: string;
  weekShort: string;
  weekNumber: number;
  rangeLabel: string;
  Agachamento: number | null;
  Supino: number | null;
  Terra: number | null;
  _details: Partial<Record<MainLift, WeekLiftDetail>>;
}

interface CustomTooltipPayloadEntry {
  dataKey?: string | number;
  name?: string;
  value?: number | null;
  color?: string;
  payload?: WeeklyChartPoint;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadEntry[];
  metricMode: MetricMode;
  baselines: Record<MainLift, number | null>;
}

const MS_PER_DAY = 86400000;

const LIFT_META: Record<MainLift, { color: string; shortLabel: string }> = {
  Agachamento: { color: LIFT_COLORS[0], shortLabel: 'Agachamento' },
  Supino: { color: LIFT_COLORS[1], shortLabel: 'Supino' },
  Terra: { color: LIFT_COLORS[2], shortLabel: 'Terra' },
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

const classifySbdSession = (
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

  return null;
};

const getUtcMondayMs = (dateISO: string): number | null => {
  if (!/^\d{4}-\d{2}-\d{2}/.test(dateISO)) return null;
  const [y, m, d] = dateISO.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay() || 7; // Mon=1 .. Sun=7
  return dt.getTime() - (day - 1) * MS_PER_DAY;
};

const formatUtcShortDate = (utcMs: number): string => {
  const iso = new Date(utcMs).toISOString().slice(0, 10);
  const [, mm, dd] = iso.split('-');
  return `${dd}/${mm}`;
};

const Custom12WeekTooltip: React.FC<CustomTooltipProps> = ({
  active,
  payload,
  metricMode,
  baselines,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const visibleEntries = payload.filter(
    (entry) => entry.value !== null && entry.value !== undefined && entry.name
  );
  if (visibleEntries.length === 0) return null;

  const metricLabel =
    metricMode === 'weight' ? 'Carga máxima na semana' : '1RM estimado na semana';

  return (
    <div className="bg-[#150c0c]/95 border border-[#d9ac3c]/70 rounded-xl p-3 shadow-xl min-w-[235px] max-w-[310px] text-xs space-y-2">
      <div className="border-b border-[#3b1b18] pb-1.5 flex items-center justify-between gap-3">
        <span className="font-bold text-[#f2e8d2] tabular-nums">
          Sem {point.weekNumber} · {point.rangeLabel}
        </span>
      </div>
      <div className="text-[11px] text-[#ab9a86]">{metricLabel}</div>

      <div className="space-y-2">
        {visibleEntries.map((entry) => {
          const lift = String(entry.name || '') as MainLift;
          const val = Number(entry.value);
          const detail = point._details?.[lift];
          const base = baselines[lift];
          const delta =
            base !== null && base !== undefined
              ? Math.round((val - base) * 10) / 10
              : null;

          return (
            <div key={lift} className="space-y-0.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: entry.color || LIFT_META[lift]?.color || '#d9ac3c' }}
                  />
                  <span className="font-semibold text-[#f2e8d2] truncate">{lift}</span>
                </div>
                <span className="font-mono font-bold text-[#d9ac3c] tabular-nums shrink-0">
                  {val} kg
                </span>
              </div>

              {detail && (
                <div className="pl-4 text-[11px] text-[#ab9a86] tabular-nums space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span>
                      {detail.source === 'assessment'
                        ? 'Avaliação'
                        : detail.source === 'workout'
                        ? 'Treino'
                        : 'Registro'}
                      {' · '}
                      {detail.weight} kg × {detail.reps}{' '}
                      {detail.reps === 1 ? 'rep' : 'reps'}
                      {detail.e1rm > 0 ? ` · e1RM ${detail.e1rm} kg` : ''}
                    </span>
                    {delta !== null && (
                      <span className={delta >= 0 ? 'text-emerald-400' : 'text-[#f87171]'}>
                        {delta >= 0 ? '+' : ''}
                        {delta} kg
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px] text-[#ab9a86]/80">
                    <span>
                      {detail.exerciseName} · {formatDateBR(detail.dateISO)}
                    </span>
                    {detail.avgRpe !== null && (
                      <span className="text-amber-400">RPE {detail.avgRpe}</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const Last12WeeksLoadChart: React.FC<Last12WeeksLoadChartProps> = ({
  student,
  lib = [],
  onLogFirstLoad,
}) => {
  const [metricMode, setMetricMode] = useState<MetricMode>('weight');
  const [visibleLifts, setVisibleLifts] = useState<MainLift[]>([...LIFTS]);
  const [includeVariations, setIncludeVariations] = useState(false);

  const model = useMemo(() => {
    const allSessions = extractUnifiedExerciseSessions(student, lib);

    interface ClassifiedSession {
      session: UnifiedPerformanceSession;
      lift: MainLift;
      isVariation: boolean;
      mondayMs: number;
    }

    const classified: ClassifiedSession[] = [];
    let exactCount = 0;
    let variationCount = 0;

    allSessions.forEach((sess) => {
      if (!sess.weight || sess.weight <= 0) return;
      const match = classifySbdSession(sess.liftName);
      if (!match) return;
      const mondayMs = getUtcMondayMs(sess.dateISO);
      if (mondayMs === null) return;
      if (match.isVariation) variationCount += 1;
      else exactCount += 1;
      classified.push({
        session: sess,
        lift: match.lift,
        isVariation: match.isVariation,
        mondayMs,
      });
    });

    const effectivelyIncludeVariations =
      includeVariations || (exactCount === 0 && variationCount > 0);

    const scopedSessions = classified.filter(
      (item) => effectivelyIncludeVariations || !item.isVariation
    );

    const todayIso = iso();
    const todayMondayMs = getUtcMondayMs(todayIso) || Date.now();
    const latestSessionMondayMs =
      scopedSessions.length > 0
        ? Math.max(...scopedSessions.map((s) => s.mondayMs))
        : todayMondayMs;

    // Build exactly 12 consecutive ISO-week buckets ending at the most recent week with SBD data (or current week)
    const windowMondayList: number[] = [];
    for (let i = 11; i >= 0; i--) {
      windowMondayList.push(latestSessionMondayMs - i * 7 * MS_PER_DAY);
    }
    const minWindowMs = windowMondayList[0];

    const groupedByWeekLift = new Map<
      number,
      Partial<Record<MainLift, { bestWeight: ClassifiedSession; bestE1rm: ClassifiedSession; count: number }>>
    >();

    scopedSessions.forEach((item) => {
      if (item.mondayMs < minWindowMs || item.mondayMs > latestSessionMondayMs) return;
      let weekBucket = groupedByWeekLift.get(item.mondayMs);
      if (!weekBucket) {
        weekBucket = {};
        groupedByWeekLift.set(item.mondayMs, weekBucket);
      }

      const prev = weekBucket[item.lift];
      if (!prev) {
        weekBucket[item.lift] = {
          bestWeight: item,
          bestE1rm: item,
          count: 1,
        };
      } else {
        const nextBestWeight =
          item.session.weight > prev.bestWeight.session.weight ||
          (item.session.weight === prev.bestWeight.session.weight &&
            item.session.e1rm > prev.bestWeight.session.e1rm)
            ? item
            : prev.bestWeight;

        const nextBestE1rm =
          item.session.e1rm > prev.bestE1rm.session.e1rm ||
          (item.session.e1rm === prev.bestE1rm.session.e1rm &&
            item.session.weight > prev.bestE1rm.session.weight)
            ? item
            : prev.bestE1rm;

        weekBucket[item.lift] = {
          bestWeight: nextBestWeight,
          bestE1rm: nextBestE1rm,
          count: prev.count + 1,
        };
      }
    });

    const points: WeeklyChartPoint[] = windowMondayList.map((mondayMs, idx) => {
      const startISO = new Date(mondayMs).toISOString().slice(0, 10);
      const endISO = new Date(mondayMs + 6 * MS_PER_DAY).toISOString().slice(0, 10);
      const weekBucket = groupedByWeekLift.get(mondayMs);
      const details: Partial<Record<MainLift, WeekLiftDetail>> = {};

      const pointValues: Record<MainLift, number | null> = {
        Agachamento: null,
        Supino: null,
        Terra: null,
      };

      LIFTS.forEach((lift) => {
        const rec = weekBucket?.[lift];
        if (!rec) return;
        const chosen = metricMode === 'weight' ? rec.bestWeight : rec.bestE1rm;
        const s = chosen.session;
        const displayVal =
          metricMode === 'weight'
            ? Math.round(s.weight * 10) / 10
            : Math.round(s.e1rm);
        pointValues[lift] = displayVal;
        details[lift] = {
          weight: Math.round(s.weight * 10) / 10,
          e1rm: Math.round(s.e1rm),
          reps: s.reps,
          sets: s.sets,
          avgRpe: s.avgRpe,
          source: s.source,
          dateISO: s.dateISO,
          exerciseName: s.liftName,
          sessionsInWeek: rec.count,
        };
      });

      return {
        weekKey: startISO,
        weekShort: formatUtcShortDate(mondayMs),
        weekNumber: idx + 1,
        rangeLabel: `${formatDateBR(startISO).slice(0, 5)} – ${formatDateBR(endISO).slice(0, 5)}`,
        Agachamento: pointValues.Agachamento,
        Supino: pointValues.Supino,
        Terra: pointValues.Terra,
        _details: details,
      };
    });

    const baselines: Record<MainLift, number | null> = {
      Agachamento: null,
      Supino: null,
      Terra: null,
    };

    const summaries = LIFTS.map((lift) => {
      const recordedPoints = points.filter((p) => p[lift] !== null);
      const vals = recordedPoints.map((p) => p[lift] as number);
      const first = vals.length > 0 ? vals[0] : null;
      const latest = vals.length > 0 ? vals[vals.length - 1] : null;
      const peak = vals.length > 0 ? Math.max(...vals) : null;
      baselines[lift] = first;

      const deltaKg =
        first !== null && latest !== null
          ? Math.round((latest - first) * 10) / 10
          : null;
      const deltaPct =
        first !== null && latest !== null && first > 0
          ? Math.round(((latest - first) / first) * 1000) / 10
          : null;

      return {
        lift,
        color: LIFT_META[lift].color,
        first,
        latest,
        peak,
        deltaKg,
        deltaPct,
        weeksLogged: recordedPoints.length,
      };
    });

    const totalWeeksWithData = points.some(
      (p) => p.Agachamento !== null || p.Supino !== null || p.Terra !== null
    );

    return {
      points,
      baselines,
      summaries,
      totalWeeksWithData,
      hasVariations: variationCount > 0,
      hasOnlyVariations: exactCount === 0 && variationCount > 0,
      windowRangeLabel:
        points.length === 12
          ? `${formatDateBR(points[0].weekKey)} a ${formatDateBR(
              new Date(
                (getUtcMondayMs(points[11].weekKey) || 0) + 6 * MS_PER_DAY
              )
                .toISOString()
                .slice(0, 10)
            )}`
          : '',
    };
  }, [student, lib, metricMode, includeVariations]);

  const toggleLift = (lift: MainLift) => {
    setVisibleLifts((prev) => {
      if (prev.includes(lift)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== lift);
      }
      return LIFTS.filter((item) => prev.includes(item) || item === lift);
    });
  };

  const singleLift = visibleLifts.length === 1 ? visibleLifts[0] : null;
  const singleLiftTarget = singleLift
    ? student.rmTargets?.[singleLift] ?? student.rmGoals?.[singleLift]?.target ?? 0
    : 0;

  return (
    <div className="card-viking p-4 sm:p-5 space-y-4">
      {/* Header + Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-[#d9ac3c] shrink-0" />
            <span>Progresso de Cargas · Últimas 12 Semanas</span>
          </h3>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#ab9a86]">
            <span>Agachamento, Supino e Terra semana a semana</span>
            {model.windowRangeLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{model.windowRangeLabel}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Metric Segmented Control */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
            {(
              [
                ['weight', 'Carga Real (kg)'],
                ['e1rm', '1RM Estimado'],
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

          {/* Variation Inclusion Toggle (only shown when athlete has SBD variations) */}
          {model.hasVariations && !model.hasOnlyVariations && (
            <button
              type="button"
              onClick={() => setIncludeVariations((prev) => !prev)}
              aria-pressed={includeVariations}
              className={`px-3 py-1.5 min-h-[38px] rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                includeVariations
                  ? 'bg-[#211312] text-[#d9ac3c] border-[#d9ac3c]/70'
                  : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
              }`}
              title="Incluir variações como Pause Squat, Supino Pausa ou Deficit Deadlift"
            >
              {includeVariations ? 'Com variações SBD' : 'Incluir variações'}
            </button>
          )}
        </div>
      </div>

      {/* Interactive Series Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setVisibleLifts([...LIFTS])}
          className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
            visibleLifts.length === LIFTS.length
              ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
              : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
          }`}
        >
          {visibleLifts.length < LIFTS.length && <RotateCcw className="w-3.5 h-3.5" />}
          <span>Todos (SBD)</span>
        </button>

        {LIFTS.map((lift) => {
          const isSelected = visibleLifts.includes(lift);
          const color = LIFT_META[lift].color;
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
            </button>
          );
        })}
      </div>

      {/* 12-Week Tabular KPI Strip per Lift */}
      {model.totalWeeksWithData && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {model.summaries.map((item) => {
            const isSelected = visibleLifts.includes(item.lift);
            return (
              <div
                key={item.lift}
                className={`px-3.5 py-2.5 rounded-xl bg-[#150c0c] border transition-colors flex items-center justify-between gap-3 ${
                  isSelected ? 'border-[#3b1b18]' : 'border-[#3b1b18]/50 opacity-55'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="text-xs font-semibold text-[#f2e8d2] truncate">
                      {item.lift}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#ab9a86] tabular-nums mt-0.5 flex items-center gap-1.5">
                    <span>Sem 1: {item.first !== null ? `${item.first} kg` : '—'}</span>
                    <span aria-hidden="true">·</span>
                    <span>Pico: {item.peak !== null ? `${item.peak} kg` : '—'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.weeksLogged}/12 sem</span>
                  </div>
                </div>

                <div className="text-right shrink-0 tabular-nums">
                  <span className="font-mono text-sm font-bold text-[#d9ac3c] block">
                    {item.latest !== null ? `${item.latest} kg` : '—'}
                  </span>
                  {item.deltaKg !== null ? (
                    <span
                      className={`text-[11px] font-semibold block ${
                        item.deltaKg >= 0 ? 'text-emerald-400' : 'text-[#f87171]'
                      }`}
                    >
                      {item.deltaKg >= 0 ? '+' : ''}
                      {item.deltaKg} kg
                      {item.deltaPct !== null
                        ? ` (${item.deltaPct >= 0 ? '+' : ''}${item.deltaPct}%)`
                        : ''}
                    </span>
                  ) : (
                    <span className="text-[11px] text-[#ab9a86] block">Sem registros</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Recharts Interactive Line Chart */}
      <div className="pt-1">
        {model.totalWeeksWithData ? (
          <ResponsiveContainer width="100%" height={330}>
            <LineChart
              data={model.points}
              margin={{ top: 14, right: 16, left: -4, bottom: 6 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" />
              <XAxis
                dataKey="weekShort"
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
                interval={0}
                minTickGap={10}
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
                  <Custom12WeekTooltip
                    metricMode={metricMode}
                    baselines={model.baselines}
                  />
                }
              />
              <Legend
                wrapperStyle={{
                  paddingTop: '10px',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
                onClick={(entry) => {
                  const val = typeof entry?.value === 'string' ? entry.value : '';
                  if (LIFTS.includes(val as MainLift)) {
                    toggleLift(val as MainLift);
                  }
                }}
              />

              {singleLift && singleLiftTarget > 0 && metricMode === 'e1rm' && (
                <ReferenceLine
                  y={singleLiftTarget}
                  stroke="#34d399"
                  strokeDasharray="6 4"
                  strokeWidth={2}
                  label={{
                    value: `Meta ${singleLift}: ${singleLiftTarget} kg`,
                    position: 'insideTopRight',
                    fill: '#34d399',
                    fontSize: 11,
                    fontWeight: 'bold',
                  }}
                />
              )}

              {visibleLifts.map((lift) => {
                const color = LIFT_META[lift].color;
                return (
                  <Line
                    key={lift}
                    type="monotone"
                    dataKey={lift}
                    name={lift}
                    stroke={color}
                    strokeWidth={3}
                    dot={{ fill: color, r: 4, strokeWidth: 0 }}
                    activeDot={{ r: 7, stroke: '#f2e8d2', strokeWidth: 1.5 }}
                    connectNulls
                    isAnimationActive={false}
                  />
                );
              })}
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="p-8 text-center bg-[#150c0c] rounded-xl border border-[#3b1b18] space-y-3">
            <p className="text-sm text-[#ab9a86]">
              Ainda não há registros de carga para Agachamento, Supino ou Terra nas últimas 12 semanas.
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
