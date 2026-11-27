import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Calculator, ChevronDown, ChevronUp } from 'lucide-react';
import { DietDayKey, MealEntry, Student } from '../types';
import { formatDateBR } from '../utils/calc';
import { getCarbCycleTargetForDay } from '../utils/dietEngine';
import {
  DIET_DAY_META,
  DIET_DAY_ORDER,
  getDateISOForDietDayInWeek,
  getDietMealsForDay,
  getLocalDateISO,
  getWeekIndexForDate,
  round1,
  sumMealItems,
  summarizeDayMeals,
} from '../utils/nutrition';

interface WeeklyNutritionBarChartProps {
  student: Student;
  mealLogs?: MealEntry[];
  referenceDate?: string;
  onSelectDate?: (dateISO: string) => void;
  onOpenCalculator?: () => void;
}

type ChartMetricMode = 'kcal' | 'macros' | 'protein' | 'carbs' | 'fat';
type AdherenceStatus = 'met' | 'under' | 'over' | 'logged' | 'empty';

interface WeeklyDayDatum {
  dayKey: DietDayKey;
  shortLabel: string;
  fullLabel: string;
  dateISO: string;
  isToday: boolean;
  isSelected: boolean;
  hasLogs: boolean;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  targetKcal: number | null;
  targetProtein: number | null;
  targetCarbs: number | null;
  targetFat: number | null;
  kcalPct: number | null;
  proteinPct: number | null;
  carbsPct: number | null;
  fatPct: number | null;
  kcalStatus: AdherenceStatus;
  proteinStatus: AdherenceStatus;
  carbsStatus: AdherenceStatus;
  fatStatus: AdherenceStatus;
}

const MACRO_COLORS = {
  protein: '#d9ac3c',
  carbs: '#6fa8bf',
  fat: '#e67e22',
} as const;

const STATUS_COLORS: Record<AdherenceStatus, string> = {
  met: '#34d399',
  over: '#f87171',
  under: '#d9ac3c',
  logged: '#d9ac3c',
  empty: '#2c1816',
};

const STATUS_LABELS: Record<AdherenceStatus, string> = {
  met: 'Na meta',
  over: 'Acima da meta',
  under: 'Abaixo da meta',
  logged: 'Registrado',
  empty: 'Sem registro',
};

const computeStatus = (value: number, target: number | null, hasLogs: boolean): AdherenceStatus => {
  if (!hasLogs && value <= 0) return 'empty';
  if (!target || target <= 0) return 'logged';
  const ratio = value / target;
  if (ratio >= 0.85 && ratio <= 1.15) return 'met';
  if (ratio > 1.15) return 'over';
  return 'under';
};

interface WeeklyTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: WeeklyDayDatum }>;
  metricMode: ChartMetricMode;
}

const WeeklyChartTooltip: React.FC<WeeklyTooltipProps> = ({ active, payload, metricMode }) => {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  const activeStatus =
    metricMode === 'protein'
      ? item.proteinStatus
      : metricMode === 'carbs'
      ? item.carbsStatus
      : metricMode === 'fat'
      ? item.fatStatus
      : item.kcalStatus;

  const activeStatusColor = STATUS_COLORS[activeStatus];
  const activeStatusText = STATUS_LABELS[activeStatus];

  return (
    <div className="bg-[#150c0c]/95 border border-[#d9ac3c]/80 rounded-xl p-2.5 shadow-xl min-w-[200px] text-xs space-y-1.5">
      <div className="flex items-center justify-between gap-3 pb-1 border-b border-[#3b1b18] tabular-nums">
        <strong className="font-bold text-[#f2e8d2]">
          {item.fullLabel} · {formatDateBR(item.dateISO)}
        </strong>
        <span className="text-[11px] font-semibold" style={{ color: activeStatusColor }}>
          {activeStatusText}
        </span>
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Calorias</span>
        <span className="font-mono font-bold text-[#f2e8d2]">
          {item.kcal}
          {item.targetKcal ? ` / ${item.targetKcal}` : ''} kcal
          {item.kcalPct !== null ? ` (${item.kcalPct}%)` : ''}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-[#3b1b18]/70 tabular-nums text-[11px]">
        <div>
          <span className="text-[#d9ac3c] block font-semibold">Prot</span>
          <strong className="font-mono text-[#f2e8d2]">
            {item.protein}g
            {item.targetProtein ? (
              <span className="text-[#ab9a86] font-normal">/{item.targetProtein}</span>
            ) : null}
          </strong>
        </div>
        <div>
          <span className="text-[#6fa8bf] block font-semibold">Carb</span>
          <strong className="font-mono text-[#f2e8d2]">
            {item.carbs}g
            {item.targetCarbs ? (
              <span className="text-[#ab9a86] font-normal">/{item.targetCarbs}</span>
            ) : null}
          </strong>
        </div>
        <div>
          <span className="text-[#e67e22] block font-semibold">Gord</span>
          <strong className="font-mono text-[#f2e8d2]">
            {item.fat}g
            {item.targetFat ? (
              <span className="text-[#ab9a86] font-normal">/{item.targetFat}</span>
            ) : null}
          </strong>
        </div>
      </div>
    </div>
  );
};

export const WeeklyNutritionBarChart: React.FC<WeeklyNutritionBarChartProps> = ({
  student,
  mealLogs,
  referenceDate,
  onSelectDate,
  onOpenCalculator,
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const [metricMode, setMetricMode] = useState<ChartMetricMode>('kcal');

  const todayISO = useMemo(() => getLocalDateISO(), []);
  const anchorDate = referenceDate || todayISO;
  const effectiveLogs = mealLogs ?? student.mealLogs ?? [];

  const {
    daysData,
    weekRangeLabel,
    isCurrentWeek,
    loggedDaysCount,
    metDaysCount,
    avgKcal,
    avgProtein,
    avgCarbs,
    avgFat,
    referenceTarget,
    hasAnyTarget,
  } = useMemo(() => {
    const firstDate = getDateISOForDietDayInWeek(anchorDate, 'seg');
    const lastDate = getDateISOForDietDayInWeek(anchorDate, 'dom');
    const currentWeekFlag = todayISO >= firstDate && todayISO <= lastDate;
    const weekIdx = student.dietPlan?.published
      ? getWeekIndexForDate(student.dietPlan, firstDate)
      : 0;

    const list: WeeklyDayDatum[] = DIET_DAY_ORDER.map((dayKey) => {
      const dateISO = getDateISOForDietDayInWeek(anchorDate, dayKey);
      const { totals } = summarizeDayMeals(effectiveLogs, dateISO);
      const hasLogs = totals.itemsCount > 0;

      const cycleTarget = getCarbCycleTargetForDay(student, dayKey);
      let prescribedFallback: {
        kcal: number;
        protein: number;
        carbs: number;
        fat: number;
      } | null = null;

      if (!cycleTarget && student.dietPlan?.published) {
        const prescribedSlots = getDietMealsForDay(student.dietPlan, dayKey, weekIdx);
        const prescribedItems = prescribedSlots.flatMap((s) => s.items || []);
        if (prescribedItems.length > 0) {
          const sum = sumMealItems(prescribedItems);
          prescribedFallback = {
            kcal: Math.round(sum.kcal),
            protein: Math.round(sum.protein),
            carbs: Math.round(sum.carbs),
            fat: Math.round(sum.fat),
          };
        }
      }

      const targetKcal = cycleTarget?.kcal || prescribedFallback?.kcal || null;
      const targetProtein = cycleTarget?.protein || prescribedFallback?.protein || null;
      const targetCarbs = cycleTarget?.carbs || prescribedFallback?.carbs || null;
      const targetFat = cycleTarget?.fat || prescribedFallback?.fat || null;

      const pct = (val: number, tgt: number | null) =>
        tgt && tgt > 0 ? Math.round((val / tgt) * 100) : null;

      const isToday = dateISO === todayISO;
      const baseShort = DIET_DAY_META[dayKey].shortLabel;

      return {
        dayKey,
        shortLabel: isToday ? `${baseShort}*` : baseShort,
        fullLabel: DIET_DAY_META[dayKey].label,
        dateISO,
        isToday,
        isSelected: dateISO === anchorDate,
        hasLogs,
        kcal: Math.round(totals.kcal),
        protein: round1(totals.protein),
        carbs: round1(totals.carbs),
        fat: round1(totals.fat),
        targetKcal,
        targetProtein,
        targetCarbs,
        targetFat,
        kcalPct: pct(totals.kcal, targetKcal),
        proteinPct: pct(totals.protein, targetProtein),
        carbsPct: pct(totals.carbs, targetCarbs),
        fatPct: pct(totals.fat, targetFat),
        kcalStatus: computeStatus(totals.kcal, targetKcal, hasLogs),
        proteinStatus: computeStatus(totals.protein, targetProtein, hasLogs),
        carbsStatus: computeStatus(totals.carbs, targetCarbs, hasLogs),
        fatStatus: computeStatus(totals.fat, targetFat, hasLogs),
      };
    });

    const logged = list.filter((d) => d.hasLogs);
    const metCount = list.filter((d) => d.kcalStatus === 'met').length;

    const avg = (getter: (d: WeeklyDayDatum) => number, decimals = 0) => {
      if (logged.length === 0) return 0;
      const total = logged.reduce((acc, d) => acc + getter(d), 0);
      return decimals === 0 ? Math.round(total / logged.length) : round1(total / logged.length);
    };

    const avgTarget = (getter: (d: WeeklyDayDatum) => number | null): number | null => {
      const vals = list.map(getter).filter((v): v is number => v !== null && v > 0);
      if (vals.length === 0) return null;
      return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
    };

    const refTarget =
      metricMode === 'protein'
        ? avgTarget((d) => d.targetProtein)
        : metricMode === 'carbs'
        ? avgTarget((d) => d.targetCarbs)
        : metricMode === 'fat'
        ? avgTarget((d) => d.targetFat)
        : avgTarget((d) => d.targetKcal);

    const anyTarget = list.some((d) => d.targetKcal !== null && d.targetKcal > 0);

    return {
      daysData: list,
      weekRangeLabel: `${formatDateBR(firstDate).slice(0, 5)} – ${formatDateBR(lastDate).slice(0, 5)}`,
      isCurrentWeek: currentWeekFlag,
      loggedDaysCount: logged.length,
      metDaysCount: metCount,
      avgKcal: avg((d) => d.kcal, 0),
      avgProtein: avg((d) => d.protein, 1),
      avgCarbs: avg((d) => d.carbs, 1),
      avgFat: avg((d) => d.fat, 1),
      referenceTarget: refTarget,
      hasAnyTarget: anyTarget,
    };
  }, [anchorDate, todayISO, effectiveLogs, student, metricMode]);

  const singleMetricKey: 'kcal' | 'protein' | 'carbs' | 'fat' =
    metricMode === 'protein'
      ? 'protein'
      : metricMode === 'carbs'
      ? 'carbs'
      : metricMode === 'fat'
      ? 'fat'
      : 'kcal';

  const singleMetricUnit = metricMode === 'kcal' ? 'kcal' : 'g';

  const yDomainMax = useMemo(() => {
    if (metricMode === 'macros') {
      const maxVal = Math.max(
        10,
        ...daysData.flatMap((d) => [d.protein, d.carbs, d.fat])
      );
      return Math.ceil((maxVal * 1.15) / 10) * 10;
    }
    const maxActual = Math.max(0, ...daysData.map((d) => d[singleMetricKey]));
    const maxTarget = referenceTarget || 0;
    const peak = Math.max(maxActual, maxTarget, metricMode === 'kcal' ? 500 : 30);
    const step = metricMode === 'kcal' ? 250 : 20;
    return Math.ceil((peak * 1.15) / step) * step;
  }, [daysData, metricMode, singleMetricKey, referenceTarget]);

  const metricTabs: Array<{ id: ChartMetricMode; label: string }> = [
    { id: 'kcal', label: 'Calorias' },
    { id: 'macros', label: 'Macros' },
    { id: 'protein', label: 'Prot' },
    { id: 'carbs', label: 'Carb' },
    { id: 'fat', label: 'Gord' },
  ];

  const getBarColorForDay = (day: WeeklyDayDatum): string => {
    const status =
      metricMode === 'protein'
        ? day.proteinStatus
        : metricMode === 'carbs'
        ? day.carbsStatus
        : metricMode === 'fat'
        ? day.fatStatus
        : day.kcalStatus;
    if (status === 'empty') return STATUS_COLORS.empty;
    if (status === 'met') return STATUS_COLORS.met;
    if (status === 'over') return STATUS_COLORS.over;
    if (metricMode === 'carbs') return MACRO_COLORS.carbs;
    if (metricMode === 'fat') return MACRO_COLORS.fat;
    return STATUS_COLORS.under;
  };

  return (
    <section
      aria-label="Consumo Semanal de Calorias e Macronutrientes"
      className="rounded-2xl bg-gradient-to-br from-[#19100f] to-[#120909] border border-[#3b1b18] p-3.5 sm:p-4 space-y-3"
    >
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
        >
          <span className="w-9 h-9 rounded-xl bg-[#d9ac3c]/15 border border-[#d9ac3c]/40 flex items-center justify-center shrink-0">
            <BarChart3 className="w-4 h-4 text-[#d9ac3c]" />
          </span>
          <div className="min-w-0">
            <h3 className="font-cinzel text-sm sm:text-base font-bold text-[#f2e8d2] truncate">
              {isCurrentWeek ? 'Consumo da Semana Atual' : `Consumo da Semana (${weekRangeLabel})`}
            </h3>
            <p className="text-[11px] text-[#ab9a86] truncate tabular-nums">
              <span>{weekRangeLabel}</span>
              <span aria-hidden="true"> · </span>
              <span>
                {hasAnyTarget
                  ? `${metDaysCount}/7 dias na meta`
                  : `${loggedDaysCount}/7 dias registrados`}
              </span>
              {loggedDaysCount > 0 && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>
                    Média {avgKcal} kcal (P {avgProtein}g · C {avgCarbs}g · G {avgFat}g)
                  </span>
                </>
              )}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {!hasAnyTarget && onOpenCalculator && (
            <button
              type="button"
              onClick={onOpenCalculator}
              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#d9ac3c]/40 text-[#d9ac3c] text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:border-[#d9ac3c] whitespace-nowrap"
            >
              <Calculator className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Meta</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#ab9a86] hover:text-[#f2e8d2] flex items-center justify-center cursor-pointer"
            aria-label={isExpanded ? 'Recolher gráfico semanal' : 'Expandir gráfico semanal'}
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="space-y-2.5 animate-fade-in">
          {/* Metric Switcher + Weekly Average Summary */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-[#110909] border border-[#3b1b18] w-full sm:w-auto"
              role="tablist"
              aria-label="Métrica do gráfico semanal"
            >
              {metricTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={metricMode === tab.id}
                  onClick={() => setMetricMode(tab.id)}
                  className={`min-h-[34px] px-2 sm:px-2.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    metricMode === tab.id
                      ? 'bg-[#d9ac3c] text-[#17130a] shadow-sm'
                      : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {metricMode !== 'macros' && referenceTarget !== null && (
              <span className="text-[11px] text-[#ab9a86] tabular-nums">
                Meta:{' '}
                <strong className="font-mono text-[#d9ac3c]">
                  {referenceTarget} {singleMetricUnit}
                </strong>
                /dia
              </span>
            )}
          </div>

          {/* Bar Chart Viewport */}
          <div className="w-full h-[172px]">
            <ResponsiveContainer width="100%" height={172}>
              <BarChart
                data={daysData}
                margin={{ top: 8, right: 8, left: -8, bottom: 0 }}
                barCategoryGap={metricMode === 'macros' ? '18%' : '26%'}
                onClick={(state) => {
                  const clickedLabel = state?.activeLabel;
                  if (!clickedLabel || !onSelectDate) return;
                  const match = daysData.find((d) => d.shortLabel === clickedLabel);
                  if (match) onSelectDate(match.dateISO);
                }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" vertical={false} />
                <XAxis
                  dataKey="shortLabel"
                  stroke="#ab9a86"
                  fontSize={11}
                  tickLine={false}
                  axisLine={{ stroke: '#3b1b18' }}
                />
                <YAxis
                  stroke="#ab9a86"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                  width={44}
                  domain={[0, yDomainMax]}
                  tickFormatter={(val) =>
                    metricMode === 'kcal'
                      ? val >= 1000
                        ? `${(val / 1000).toFixed(1).replace('.0', '')}k`
                        : `${val}`
                      : `${val}g`
                  }
                />
                <Tooltip
                  cursor={{ fill: 'rgba(217, 172, 60, 0.08)' }}
                  content={<WeeklyChartTooltip metricMode={metricMode} />}
                />

                {metricMode !== 'macros' && referenceTarget !== null && (
                  <ReferenceLine
                    y={referenceTarget}
                    stroke="#34d399"
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                  />
                )}

                {metricMode === 'macros' ? (
                  <>
                    <Bar
                      dataKey="protein"
                      name="Proteína (g)"
                      fill={MACRO_COLORS.protein}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={14}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="carbs"
                      name="Carboidratos (g)"
                      fill={MACRO_COLORS.carbs}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={14}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="fat"
                      name="Gorduras (g)"
                      fill={MACRO_COLORS.fat}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={14}
                      isAnimationActive={false}
                    />
                  </>
                ) : (
                  <Bar
                    dataKey={singleMetricKey}
                    name={
                      metricMode === 'kcal'
                        ? 'Calorias'
                        : metricMode === 'protein'
                        ? 'Proteína'
                        : metricMode === 'carbs'
                        ? 'Carboidratos'
                        : 'Gorduras'
                    }
                    radius={[5, 5, 0, 0]}
                    maxBarSize={28}
                    isAnimationActive={false}
                  >
                    {daysData.map((entry) => (
                      <Cell
                        key={entry.dayKey}
                        fill={getBarColorForDay(entry)}
                        stroke={entry.isSelected ? '#f2e8d2' : 'none'}
                        strokeWidth={entry.isSelected ? 1.5 : 0}
                        className={onSelectDate ? 'cursor-pointer' : undefined}
                      />
                    ))}
                  </Bar>
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Clean Unboxed Legend + Hint */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#3b1b18]/70 text-[11px] text-[#ab9a86]">
            {metricMode === 'macros' ? (
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: MACRO_COLORS.protein }}
                  />
                  <span>Proteína ({avgProtein}g/d)</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: MACRO_COLORS.carbs }}
                  />
                  <span>Carboidratos ({avgCarbs}g/d)</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: MACRO_COLORS.fat }}
                  />
                  <span>Gorduras ({avgFat}g/d)</span>
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: STATUS_COLORS.met }}
                  />
                  <span>Na meta (85–115%)</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{
                      backgroundColor:
                        metricMode === 'carbs'
                          ? MACRO_COLORS.carbs
                          : metricMode === 'fat'
                          ? MACRO_COLORS.fat
                          : STATUS_COLORS.under,
                    }}
                  />
                  <span>Abaixo / Parcial</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: STATUS_COLORS.over }}
                  />
                  <span>Acima</span>
                </span>
                {referenceTarget !== null && (
                  <span className="flex items-center gap-1.5">
                    <span className="w-3.5 border-t-2 border-dashed border-[#34d399] shrink-0" />
                    <span>Meta</span>
                  </span>
                )}
              </div>
            )}
            <span className="text-[10px] text-[#ab9a86]/80">* Hoje · Toque na barra para abrir o dia</span>
          </div>
        </div>
      )}
    </section>
  );
};
