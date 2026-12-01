import React, { useMemo, useState } from 'react';
import { ExerciseLibraryItem, Student } from '../types';
import { LIFTS, LIFT_COLORS, formatDateBR } from '../utils/calc';
import { extractUnifiedExerciseSessions } from '../utils/performance';
import { SbdMonthsRange } from './WeeklySbdVolumeBarChart';
import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  ZAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
  Cell,
} from 'recharts';
import { Scale, TrendingUp, Plus } from 'lucide-react';

interface BodyWeightVsRmScatterChartProps {
  student: Student;
  lib?: ExerciseLibraryItem[];
  monthsRange?: SbdMonthsRange;
  onLogFirstLoad?: () => void;
  onLogFirstBw?: () => void;
}

type LiftSelection = 'sbd_all' | 'Agachamento' | 'Supino' | 'Terra' | 'sbd_total' | string;

interface BwRmPoint {
  x: number; // bodyweight in kg
  y: number; // 1RM in kg
  z: number; // point weight/order for subtle sizing
  dateISO: string;
  bwDateISO: string;
  liftName: string;
  weight: number;
  reps: number;
  relativeStrength: number; // 1RM / BW
  orderIndex: number;
  totalPoints: number;
  color: string;
}

const LIFT_COLOR_MAP: Record<string, string> = {
  Agachamento: LIFT_COLORS[0],
  Supino: '#e04f44',
  Terra: LIFT_COLORS[2],
  'Total SBD': '#34d399',
};

const getColorForLift = (name: string): string => {
  if (LIFT_COLOR_MAP[name]) return LIFT_COLOR_MAP[name];
  const low = name.toLowerCase();
  if (low.includes('agach') || low.includes('squat')) return LIFT_COLORS[0];
  if (low.includes('supino') || low.includes('bench')) return '#e04f44';
  if (low.includes('terra') || low.includes('deadlift')) return LIFT_COLORS[2];
  return '#34d399';
};

const computeLinearRegression = (
  points: Array<{ x: number; y: number }>
): {
  r: number | null;
  slope: number | null;
  segment: [{ x: number; y: number }, { x: number; y: number }] | null;
} => {
  if (points.length < 2) return { r: null, slope: null, segment: null };
  const n = points.length;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumX2 = 0;
  let sumY2 = 0;

  points.forEach((p) => {
    sumX += p.x;
    sumY += p.y;
    sumXY += p.x * p.y;
    sumX2 += p.x * p.x;
    sumY2 += p.y * p.y;
  });

  const meanX = sumX / n;
  const meanY = sumY / n;
  const cov = sumXY - n * meanX * meanY;
  const varX = sumX2 - n * meanX * meanX;
  const varY = sumY2 - n * meanY * meanY;

  if (varX <= 0.0001) {
    return { r: null, slope: null, segment: null };
  }

  const slope = cov / varX;
  const intercept = meanY - slope * meanX;
  const r = varY > 0.0001 ? Math.max(-1, Math.min(1, cov / Math.sqrt(varX * varY))) : null;

  const xs = points.map((p) => p.x);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  if (maxX - minX < 0.05) {
    return { r, slope, segment: null };
  }

  return {
    r: r !== null ? Math.round(r * 100) / 100 : null,
    slope: Math.round(slope * 100) / 100,
    segment: [
      { x: Math.round(minX * 10) / 10, y: Math.round((slope * minX + intercept) * 10) / 10 },
      { x: Math.round(maxX * 10) / 10, y: Math.round((slope * maxX + intercept) * 10) / 10 },
    ],
  };
};

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: BwRmPoint }>;
}

const BwRmScatterTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const p = payload[0]?.payload;
  if (!p) return null;

  return (
    <div className="bg-[#150c0c]/95 border border-[#d9ac3c]/75 rounded-xl p-3 shadow-xl min-w-[225px] max-w-[300px] text-xs space-y-1.5">
      <div className="border-b border-[#3b1b18] pb-1.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: p.color }}
          />
          <span className="font-cinzel font-bold text-[#f2e8d2] truncate">{p.liftName}</span>
        </div>
        <span className="text-[11px] text-[#ab9a86] tabular-nums shrink-0">
          {formatDateBR(p.dateISO)}
        </span>
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Peso Corporal</span>
        <span className="font-mono font-bold text-[#34d399]">
          {p.x.toFixed(1)} kg
          {p.bwDateISO && p.bwDateISO !== p.dateISO && (
            <span className="text-[10px] font-normal text-[#ab9a86] ml-1">
              ({formatDateBR(p.bwDateISO).slice(0, 5)})
            </span>
          )}
        </span>
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Carga Máxima (1RM)</span>
        <span className="font-mono font-bold text-[#d9ac3c]">{p.y} kg</span>
      </div>

      {p.weight > 0 && p.liftName !== 'Total SBD' && (
        <div className="flex items-center justify-between gap-3 tabular-nums text-[11px]">
          <span className="text-[#ab9a86]">Série Base</span>
          <span className="text-[#f2e8d2]">
            {p.weight} kg × {p.reps} {p.reps === 1 ? 'rep' : 'reps'}
          </span>
        </div>
      )}

      <div className="border-t border-[#3b1b18] pt-1.5 flex items-center justify-between gap-3 tabular-nums text-[11px]">
        <span className="text-[#ab9a86]">Força Relativa</span>
        <strong className="font-mono text-[#6fa8bf]">
          {p.relativeStrength.toFixed(2)}× Peso Corp.
        </strong>
      </div>
    </div>
  );
};

export const BodyWeightVsRmScatterChart: React.FC<BodyWeightVsRmScatterChartProps> = ({
  student,
  lib = [],
  monthsRange = 'all',
  onLogFirstLoad,
  onLogFirstBw,
}) => {
  const [selectedLift, setSelectedLift] = useState<LiftSelection>('Agachamento');

  const model = useMemo(() => {
    // 1. Collect sorted bodyweight history (bwLogs + student.bw fallback)
    const dedupBw = new Map<string, number>();
    (student.bwLogs || []).forEach((item) => {
      if (item?.d && Number.isFinite(Number(item.bw)) && Number(item.bw) > 0) {
        dedupBw.set(String(item.d).slice(0, 10), Math.round(Number(item.bw) * 10) / 10);
      }
    });
    const sortedBwLogs = Array.from(dedupBw.entries())
      .map(([d, bw]) => ({ d, bw }))
      .sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));

    const resolveBwAtDate = (dateISO: string): { bw: number; bwDateISO: string } | null => {
      if (sortedBwLogs.length === 0) {
        if (student.bw && student.bw > 0) {
          return { bw: Math.round(student.bw * 10) / 10, bwDateISO: dateISO };
        }
        return null;
      }
      let chosen = sortedBwLogs[0];
      for (const entry of sortedBwLogs) {
        if (entry.d <= dateISO) {
          chosen = entry;
        } else {
          break;
        }
      }
      return { bw: chosen.bw, bwDateISO: chosen.d };
    };

    // 2. Extract unified 1RM sessions and apply monthsRange filter
    const allSessions = extractUnifiedExerciseSessions(student, lib).filter(
      (s) => s.e1rm > 0 && s.dateISO
    );

    let rangedSessions = allSessions;
    if (monthsRange !== 'all' && allSessions.length > 0) {
      const latestISO = allSessions[allSessions.length - 1].dateISO;
      const [ly, lm] = latestISO.slice(0, 7).split('-').map(Number);
      const monthsBack = monthsRange === '3m' ? 2 : monthsRange === '6m' ? 5 : 11;
      const cutoffISO = new Date(Date.UTC(ly || 2026, (lm || 1) - 1 - monthsBack, 1))
        .toISOString()
        .slice(0, 10);
      rangedSessions = allSessions.filter((s) => s.dateISO >= cutoffISO);
    }

    const availableLiftSet = new Set<string>();
    rangedSessions.forEach((s) => {
      if (s.liftName) availableLiftSet.add(s.liftName);
    });
    const availableLifts = Array.from(availableLiftSet).sort((a, b) => {
      const idxA = LIFTS.indexOf(a as (typeof LIFTS)[number]);
      const idxB = LIFTS.indexOf(b as (typeof LIFTS)[number]);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b);
    });

    // Ensure selectedLift falls back cleanly if a specific non-SBD lift isn't in range
    const effectiveLift: LiftSelection =
      selectedLift === 'sbd_all' ||
      selectedLift === 'sbd_total' ||
      availableLiftSet.has(selectedLift)
        ? selectedLift
        : availableLifts.includes('Agachamento')
        ? 'Agachamento'
        : availableLifts[0] || 'Agachamento';

    // 3. Build scatter points depending on effectiveLift
    const seriesMap: Record<string, BwRmPoint[]> = {};

    if (effectiveLift === 'sbd_total') {
      // Track running best SBD e1RM across session dates
      const sbdSessions = rangedSessions.filter((s) =>
        LIFTS.includes(s.liftName as (typeof LIFTS)[number])
      );
      const bestByLift: Record<string, number> = {};
      const byDate = new Map<string, typeof sbdSessions>();
      sbdSessions.forEach((s) => {
        const list = byDate.get(s.dateISO) || [];
        list.push(s);
        byDate.set(s.dateISO, list);
      });

      const dates = Array.from(byDate.keys()).sort();
      const totalPointsList: BwRmPoint[] = [];

      dates.forEach((dateISO) => {
        (byDate.get(dateISO) || []).forEach((s) => {
          bestByLift[s.liftName] = Math.max(bestByLift[s.liftName] || 0, s.e1rm);
        });
        const hasAll3 = LIFTS.every((l) => (bestByLift[l] || 0) > 0);
        if (!hasAll3) return;
        const bwInfo = resolveBwAtDate(dateISO);
        if (!bwInfo || bwInfo.bw <= 0) return;

        const total1RM = Math.round(
          LIFTS.reduce((sum, l) => sum + (bestByLift[l] || 0), 0)
        );
        totalPointsList.push({
          x: bwInfo.bw,
          y: total1RM,
          z: 80,
          dateISO,
          bwDateISO: bwInfo.bwDateISO,
          liftName: 'Total SBD',
          weight: total1RM,
          reps: 1,
          relativeStrength: Math.round((total1RM / bwInfo.bw) * 100) / 100,
          orderIndex: totalPointsList.length,
          totalPoints: 0,
          color: LIFT_COLOR_MAP['Total SBD'],
        });
      });

      totalPointsList.forEach((pt, i) => {
        pt.orderIndex = i;
        pt.totalPoints = totalPointsList.length;
        pt.z = 55 + Math.round(((i + 1) / Math.max(1, totalPointsList.length)) * 85);
      });
      if (totalPointsList.length > 0) {
        seriesMap['Total SBD'] = totalPointsList;
      }
    } else {
      const targetLifts =
        effectiveLift === 'sbd_all' ? [...LIFTS] : [effectiveLift];

      targetLifts.forEach((liftName) => {
        // Collapse same-day entries keeping highest e1RM
        const bestPerDate = new Map<string, (typeof rangedSessions)[number]>();
        rangedSessions
          .filter((s) => s.liftName === liftName)
          .forEach((s) => {
            const prev = bestPerDate.get(s.dateISO);
            if (!prev || s.e1rm > prev.e1rm) {
              bestPerDate.set(s.dateISO, s);
            }
          });

        const sortedDates = Array.from(bestPerDate.keys()).sort();
        const pts: BwRmPoint[] = [];

        sortedDates.forEach((dateISO) => {
          const sess = bestPerDate.get(dateISO)!;
          const bwInfo = resolveBwAtDate(dateISO);
          if (!bwInfo || bwInfo.bw <= 0) return;
          const rmVal = Math.round(sess.e1rm * 10) / 10;

          pts.push({
            x: bwInfo.bw,
            y: rmVal,
            z: 80,
            dateISO,
            bwDateISO: bwInfo.bwDateISO,
            liftName,
            weight: Math.round(sess.weight * 10) / 10,
            reps: sess.reps,
            relativeStrength: Math.round((rmVal / bwInfo.bw) * 100) / 100,
            orderIndex: pts.length,
            totalPoints: 0,
            color: getColorForLift(liftName),
          });
        });

        pts.forEach((pt, i) => {
          pt.orderIndex = i;
          pt.totalPoints = pts.length;
          pt.z = 55 + Math.round(((i + 1) / Math.max(1, pts.length)) * 85);
        });

        if (pts.length > 0) {
          seriesMap[liftName] = pts;
        }
      });
    }

    const allPoints = Object.values(seriesMap)
      .flat()
      .sort((a, b) => (a.dateISO < b.dateISO ? -1 : a.dateISO > b.dateISO ? 1 : 0));

    // Compute regression & KPI metrics for single-series selections
    const singleSeriesKey =
      effectiveLift !== 'sbd_all' ? Object.keys(seriesMap)[0] : undefined;
    const singlePoints = singleSeriesKey ? seriesMap[singleSeriesKey] || [] : [];
    const regression = singleSeriesKey
      ? computeLinearRegression(singlePoints)
      : { r: null, slope: null, segment: null };

    const sortedByDate = singleSeriesKey ? singlePoints : allPoints;
    const firstPt = sortedByDate.length > 0 ? sortedByDate[0] : null;
    const lastPt =
      sortedByDate.length > 0 ? sortedByDate[sortedByDate.length - 1] : null;

    const bwDelta =
      firstPt && lastPt
        ? Math.round((lastPt.x - firstPt.x) * 10) / 10
        : null;
    const rmDelta =
      singleSeriesKey && firstPt && lastPt
        ? Math.round((lastPt.y - firstPt.y) * 10) / 10
        : null;
    const relStrengthStart =
      singleSeriesKey && firstPt ? firstPt.relativeStrength : null;
    const relStrengthLatest =
      singleSeriesKey && lastPt ? lastPt.relativeStrength : null;

    return {
      seriesMap,
      allPoints,
      availableLifts,
      effectiveLift,
      hasMultipleBwMeasurements: sortedBwLogs.length >= 2,
      bwLogsCount: sortedBwLogs.length,
      regression,
      bwDelta,
      rmDelta,
      relStrengthStart,
      relStrengthLatest,
      firstBw: firstPt?.x ?? null,
      latestBw: lastPt?.x ?? null,
      firstRm: singleSeriesKey ? firstPt?.y ?? null : null,
      latestRm: singleSeriesKey ? lastPt?.y ?? null : null,
    };
  }, [student, lib, monthsRange, selectedLift]);

  const seriesEntries = Object.entries(model.seriesMap);

  const correlationBadge = useMemo(() => {
    const r = model.regression.r;
    if (r === null) return null;
    if (r >= 0.7) {
      return {
        label: `r = +${r.toFixed(2)} · Correlação Positiva Forte`,
        className: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
      };
    }
    if (r >= 0.35) {
      return {
        label: `r = +${r.toFixed(2)} · Correlação Positiva Moderada`,
        className: 'bg-[#d9ac3c]/15 text-[#d9ac3c] border-[#d9ac3c]/40',
      };
    }
    if (r <= -0.35) {
      return {
        label: `r = ${r.toFixed(2)} · Força Subiu c/ Redução de Peso`,
        className: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
      };
    }
    return {
      label: `r = ${r >= 0 ? '+' : ''}${r.toFixed(2)} · Correlação Neutra`,
      className: 'bg-[#211312] text-[#ab9a86] border-[#3b1b18]',
    };
  }, [model.regression.r]);

  return (
    <div className="card-viking p-5 space-y-4">
      {/* Header & Exercise Selector */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
            <Scale className="w-5 h-5 text-[#34d399] shrink-0" />
            <span>Dispersão: Peso Corporal × Carga Máxima (1RM)</span>
          </h3>
          <p className="text-xs text-[#ab9a86] mt-0.5">
            Cruza a evolução do peso corporal (kg) com a 1RM estimada (kg) para analisar ganho de massa e força ao longo do tempo
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
            {LIFTS.map((lift) => (
              <button
                key={lift}
                type="button"
                onClick={() => setSelectedLift(lift)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  model.effectiveLift === lift
                    ? 'bg-[#d9ac3c] text-black'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                {lift}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setSelectedLift('sbd_all')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                model.effectiveLift === 'sbd_all'
                  ? 'bg-[#d9ac3c] text-black'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              Todos SBD
            </button>
            <button
              type="button"
              onClick={() => setSelectedLift('sbd_total')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                model.effectiveLift === 'sbd_total'
                  ? 'bg-[#34d399] text-[#071810]'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
              title="Soma das melhores 1RMs de Agachamento, Supino e Terra comparada ao peso corporal"
            >
              Total SBD
            </button>
          </div>
        </div>
      </div>

      {/* KPI Insights Row */}
      {model.allPoints.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-0.5 tabular-nums">
            <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] font-bold block">
              Peso Corporal (Início → Atual)
            </span>
            <strong className="font-cinzel text-base sm:text-lg font-bold text-[#34d399] block">
              {model.firstBw !== null && model.latestBw !== null
                ? `${model.firstBw} → ${model.latestBw} kg`
                : '—'}
            </strong>
            {model.bwDelta !== null && (
              <span
                className={`text-[11px] font-semibold block ${
                  model.bwDelta >= 0 ? 'text-emerald-400' : 'text-sky-300'
                }`}
              >
                {model.bwDelta >= 0 ? '+' : ''}
                {model.bwDelta} kg no período
              </span>
            )}
          </div>

          <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-0.5 tabular-nums">
            <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] font-bold block">
              1RM ({model.effectiveLift === 'sbd_all' ? 'SBD' : model.effectiveLift === 'sbd_total' ? 'Total SBD' : model.effectiveLift})
            </span>
            <strong className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c] block">
              {model.firstRm !== null && model.latestRm !== null
                ? `${model.firstRm} → ${model.latestRm} kg`
                : `${model.allPoints.length} pontos`}
            </strong>
            {model.rmDelta !== null && (
              <span
                className={`text-[11px] font-semibold block ${
                  model.rmDelta >= 0 ? 'text-emerald-400' : 'text-[#f87171]'
                }`}
              >
                {model.rmDelta >= 0 ? '+' : ''}
                {model.rmDelta} kg de força
              </span>
            )}
          </div>

          <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-0.5 tabular-nums">
            <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] font-bold block">
              Força Relativa (1RM / Peso)
            </span>
            <strong className="font-cinzel text-base sm:text-lg font-bold text-[#6fa8bf] block">
              {model.relStrengthLatest !== null
                ? `${model.relStrengthLatest.toFixed(2)}× BW`
                : '—'}
            </strong>
            {model.relStrengthStart !== null && model.relStrengthLatest !== null && (
              <span className="text-[11px] text-[#ab9a86] block">
                Início: {model.relStrengthStart.toFixed(2)}× (
                {model.relStrengthLatest - model.relStrengthStart >= 0 ? '+' : ''}
                {(model.relStrengthLatest - model.relStrengthStart).toFixed(2)}×)
              </span>
            )}
          </div>

          <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] flex flex-col justify-between gap-1">
            <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] font-bold block">
              Relação Massa × Força
            </span>
            {correlationBadge ? (
              <span
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold ${correlationBadge.className}`}
              >
                <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{correlationBadge.label}</span>
              </span>
            ) : (
              <span className="text-[11px] text-[#ab9a86]">
                {!model.hasMultipleBwMeasurements
                  ? 'Registre mais pesagens para calcular correlação'
                  : 'Selecione 1 levantamento para linha de tendência'}
              </span>
            )}
          </div>
        </div>
      )}

      {!model.hasMultipleBwMeasurements && model.allPoints.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/35 text-xs text-[#ab9a86]">
          <span>
            Dica: apenas {model.bwLogsCount === 0 ? 'o peso corporal atual está cadastrado' : '1 pesagem histórica encontrada'}. Adicione medições periódicas de peso corporal para visualizar a dispersão horizontal completa.
          </span>
          {onLogFirstBw && (
            <button
              type="button"
              onClick={onLogFirstBw}
              className="px-3 py-1 rounded-lg bg-[#d9ac3c] text-black font-bold text-[11px] hover:brightness-110 cursor-pointer shrink-0"
            >
              Registrar Peso Corporal
            </button>
          )}
        </div>
      )}

      {/* Scatter Plot */}
      <div className="pt-1">
        {seriesEntries.length > 0 && model.allPoints.length > 0 ? (
          <ResponsiveContainer width="100%" height={300}>
            <ScatterChart margin={{ top: 14, right: 20, left: -4, bottom: 12 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" />
              <XAxis
                type="number"
                dataKey="x"
                name="Peso Corporal"
                unit=" kg"
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
                domain={['dataMin - 1.5', 'dataMax + 1.5']}
                tickFormatter={(v) => `${Math.round(Number(v) * 10) / 10}kg`}
              />
              <YAxis
                type="number"
                dataKey="y"
                name="1RM"
                unit=" kg"
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
                width={56}
                domain={['auto', 'auto']}
              />
              <ZAxis type="number" dataKey="z" range={[55, 145]} />
              <Tooltip
                cursor={{ strokeDasharray: '3 3', stroke: '#d9ac3c' }}
                content={<BwRmScatterTooltip />}
              />
              <Legend
                wrapperStyle={{ paddingTop: '8px', fontSize: '12px', fontWeight: 'bold' }}
              />
              {model.regression.segment && (
                <ReferenceLine
                  segment={model.regression.segment}
                  stroke="#34d399"
                  strokeDasharray="6 4"
                  strokeWidth={2}
                  ifOverflow="extendDomain"
                />
              )}
              {seriesEntries.map(([seriesName, pts]) => {
                const baseColor = getColorForLift(seriesName);
                return (
                  <Scatter
                    key={seriesName}
                    name={seriesName}
                    data={pts}
                    fill={baseColor}
                    isAnimationActive={false}
                  >
                    {pts.map((pt, idx) => {
                      const ratio =
                        pts.length <= 1 ? 1 : 0.45 + 0.55 * (idx / (pts.length - 1));
                      return (
                        <Cell
                          key={`${seriesName}-${pt.dateISO}-${idx}`}
                          fill={baseColor}
                          fillOpacity={ratio}
                          stroke={idx === pts.length - 1 ? '#f2e8d2' : baseColor}
                          strokeWidth={idx === pts.length - 1 ? 1.5 : 0.5}
                        />
                      );
                    })}
                  </Scatter>
                );
              })}
            </ScatterChart>
          </ResponsiveContainer>
        ) : (
          <div className="p-8 text-center text-[#ab9a86] bg-[#211312] rounded-xl border border-[#3b1b18] space-y-3 text-xs">
            <p>
              Registre medições de peso corporal e cargas máximas (1RM) para visualizar a relação entre ganho de massa e força.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {onLogFirstBw && (
                <button
                  type="button"
                  onClick={onLogFirstBw}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#150c0c] border border-[#34d399]/60 text-[#34d399] font-bold text-xs hover:border-[#34d399] cursor-pointer"
                >
                  <Scale className="w-3.5 h-3.5" />
                  <span>Registrar Peso Corporal</span>
                </button>
              )}
              {onLogFirstLoad && (
                <button
                  type="button"
                  onClick={onLogFirstLoad}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Registrar Carga / 1RM</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {model.allPoints.length > 0 && (
        <p className="text-[11px] text-[#ab9a86] text-right">
          Pontos maiores com borda clara representam os registros mais recentes no tempo.
        </p>
      )}
    </div>
  );
};
