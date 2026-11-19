import React, { useMemo, useState } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { PieChart as PieChartIcon, ChevronDown, ChevronUp, Calculator } from 'lucide-react';
import { Student } from '../types';
import { formatDateBR } from '../utils/calc';
import { getLocalDateISO, round1, summarizeDayMeals } from '../utils/nutrition';

interface MacroDistributionPieCardProps {
  student: Student;
  selectedDate: string;
  onOpenCalculator?: () => void;
}

interface MacroSliceDatum {
  key: 'protein' | 'carbs' | 'fat';
  name: string;
  series: 'Atual' | 'Meta';
  grams: number;
  goalGrams: number | null;
  kcal: number;
  pct: number;
  goalPct: number | null;
  completionPct: number | null;
  color: string;
  [key: string]: string | number | null;
}

interface MacroPieTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: MacroSliceDatum }>;
}

const MACRO_COLORS = {
  protein: '#d9ac3c',
  carbs: '#6fa8bf',
  fat: '#e67e22',
} as const;

const MacroPieTooltip: React.FC<MacroPieTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="bg-[#150c0c]/95 border border-[#d9ac3c]/80 rounded-xl p-2.5 shadow-xl min-w-[185px] text-xs space-y-1">
      <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#3b1b18]">
        <div className="flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: item.color }}
          />
          <strong className="font-bold text-[#f2e8d2]">{item.name}</strong>
        </div>
        <span className="px-1.5 py-0.5 rounded bg-[#211312] border border-[#3b1b18] text-[10px] font-bold text-[#d9ac3c]">
          {item.series}
        </span>
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Quantidade</span>
        <span className="font-mono font-bold text-[#f2e8d2]">
          {item.grams}g{item.goalGrams !== null ? ` / ${item.goalGrams}g` : ''}
        </span>
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Energia</span>
        <span className="font-mono text-[#f2e8d2]">{item.kcal} kcal</span>
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Proporção</span>
        <span className="font-mono font-bold text-[#d9ac3c]">
          {item.pct}%
          {item.series === 'Atual' && item.goalPct !== null ? ` (meta ${item.goalPct}%)` : ''}
        </span>
      </div>

      {item.series === 'Atual' && item.completionPct !== null && (
        <div className="pt-1 border-t border-[#3b1b18]/70 flex items-center justify-between gap-3 tabular-nums text-[11px]">
          <span className="text-[#ab9a86]">Atingido da meta</span>
          <span
            className={`font-bold ${
              item.completionPct >= 85 && item.completionPct <= 115
                ? 'text-emerald-400'
                : item.completionPct > 115
                ? 'text-amber-300'
                : 'text-[#d9ac3c]'
            }`}
          >
            {item.completionPct}%
          </span>
        </div>
      )}
    </div>
  );
};

export const MacroDistributionPieCard: React.FC<MacroDistributionPieCardProps> = ({
  student,
  selectedDate,
  onOpenCalculator,
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const todayISO = useMemo(() => getLocalDateISO(), []);
  const isToday = selectedDate === todayISO;

  const {
    actualData,
    goalData,
    hasActualLogs,
    hasGoal,
    totalActualMacroKcal,
    rows,
  } = useMemo(() => {
    const { totals } = summarizeDayMeals(student.mealLogs, selectedDate);
    const goal = student.macroGoal;
    const hasGoalData = Boolean(
      goal && (goal.proteinG > 0 || goal.carbsG > 0 || goal.fatG > 0)
    );

    const pActualKcal = Math.round(totals.protein * 4);
    const cActualKcal = Math.round(totals.carbs * 4);
    const fActualKcal = Math.round(totals.fat * 9);
    const totalActualKcal = pActualKcal + cActualKcal + fActualKcal;

    const pGoalG = hasGoalData && goal ? round1(goal.proteinG) : null;
    const cGoalG = hasGoalData && goal ? round1(goal.carbsG) : null;
    const fGoalG = hasGoalData && goal ? round1(goal.fatG) : null;

    const pGoalKcal = pGoalG !== null ? Math.round(pGoalG * 4) : 0;
    const cGoalKcal = cGoalG !== null ? Math.round(cGoalG * 4) : 0;
    const fGoalKcal = fGoalG !== null ? Math.round(fGoalG * 9) : 0;
    const totalGoalKcal = pGoalKcal + cGoalKcal + fGoalKcal;

    const calcPct = (part: number, whole: number) =>
      whole > 0 ? Math.round((part / whole) * 100) : 0;

    const pGoalPct = totalGoalKcal > 0 ? calcPct(pGoalKcal, totalGoalKcal) : null;
    const cGoalPct = totalGoalKcal > 0 ? calcPct(cGoalKcal, totalGoalKcal) : null;
    const fGoalPct = totalGoalKcal > 0 ? Math.max(0, 100 - (pGoalPct || 0) - (cGoalPct || 0)) : null;

    const pActualPct = totalActualKcal > 0 ? calcPct(pActualKcal, totalActualKcal) : 0;
    const cActualPct = totalActualKcal > 0 ? calcPct(cActualKcal, totalActualKcal) : 0;
    const fActualPct =
      totalActualKcal > 0 ? Math.max(0, 100 - pActualPct - cActualPct) : 0;

    const actualSlices: MacroSliceDatum[] = [
      {
        key: 'protein',
        name: 'Proteína',
        series: 'Atual',
        grams: totals.protein,
        goalGrams: pGoalG,
        kcal: pActualKcal,
        pct: pActualPct,
        goalPct: pGoalPct,
        completionPct: pGoalG && pGoalG > 0 ? Math.round((totals.protein / pGoalG) * 100) : null,
        color: MACRO_COLORS.protein,
      },
      {
        key: 'carbs',
        name: 'Carboidratos',
        series: 'Atual',
        grams: totals.carbs,
        goalGrams: cGoalG,
        kcal: cActualKcal,
        pct: cActualPct,
        goalPct: cGoalPct,
        completionPct: cGoalG && cGoalG > 0 ? Math.round((totals.carbs / cGoalG) * 100) : null,
        color: MACRO_COLORS.carbs,
      },
      {
        key: 'fat',
        name: 'Gorduras',
        series: 'Atual',
        grams: totals.fat,
        goalGrams: fGoalG,
        kcal: fActualKcal,
        pct: fActualPct,
        goalPct: fGoalPct,
        completionPct: fGoalG && fGoalG > 0 ? Math.round((totals.fat / fGoalG) * 100) : null,
        color: MACRO_COLORS.fat,
      },
    ];

    const goalSlices: MacroSliceDatum[] =
      hasGoalData && totalGoalKcal > 0
        ? [
            {
              key: 'protein',
              name: 'Proteína',
              series: 'Meta',
              grams: pGoalG || 0,
              goalGrams: pGoalG,
              kcal: pGoalKcal,
              pct: pGoalPct || 0,
              goalPct: pGoalPct,
              completionPct: 100,
              color: MACRO_COLORS.protein,
            },
            {
              key: 'carbs',
              name: 'Carboidratos',
              series: 'Meta',
              grams: cGoalG || 0,
              goalGrams: cGoalG,
              kcal: cGoalKcal,
              pct: cGoalPct || 0,
              goalPct: cGoalPct,
              completionPct: 100,
              color: MACRO_COLORS.carbs,
            },
            {
              key: 'fat',
              name: 'Gorduras',
              series: 'Meta',
              grams: fGoalG || 0,
              goalGrams: fGoalG,
              kcal: fGoalKcal,
              pct: fGoalPct || 0,
              goalPct: fGoalPct,
              completionPct: 100,
              color: MACRO_COLORS.fat,
            },
          ]
        : [];

    return {
      actualData: actualSlices,
      goalData: goalSlices,
      hasActualLogs: totalActualKcal > 0,
      hasGoal: hasGoalData && totalGoalKcal > 0,
      totalActualMacroKcal: totalActualKcal,
      rows: actualSlices,
    };
  }, [student.mealLogs, student.macroGoal, selectedDate]);

  const activeOuterData = useMemo(() => {
    if (hasActualLogs) {
      return actualData.filter((d) => d.kcal > 0);
    }
    if (hasGoal) {
      return goalData.filter((d) => d.kcal > 0);
    }
    return [
      {
        key: 'protein' as const,
        name: 'Sem registros',
        series: 'Atual' as const,
        grams: 0,
        goalGrams: null,
        kcal: 1,
        pct: 0,
        goalPct: null,
        completionPct: null,
        color: '#2c1816',
      },
    ];
  }, [hasActualLogs, hasGoal, actualData, goalData]);

  return (
    <section
      aria-label="Distribuição de Macronutrientes"
      className="rounded-2xl bg-gradient-to-br from-[#19100f] to-[#120909] border border-[#3b1b18] p-3.5 sm:p-4 space-y-3"
    >
      {/* Card Header */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
        >
          <span className="w-9 h-9 rounded-xl bg-[#d9ac3c]/15 border border-[#d9ac3c]/40 flex items-center justify-center shrink-0">
            <PieChartIcon className="w-4 h-4 text-[#d9ac3c]" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="font-cinzel text-sm sm:text-base font-bold text-[#f2e8d2] truncate">
                Distribuição de Macronutrientes
              </h3>
              <span className="px-1.5 py-0.5 rounded bg-[#211312] border border-[#3b1b18] text-[10px] font-semibold text-[#ab9a86] whitespace-nowrap">
                {isToday ? 'Hoje' : formatDateBR(selectedDate)}
              </span>
            </div>
            <p className="text-[11px] text-[#ab9a86] truncate tabular-nums">
              {hasActualLogs
                ? hasGoal
                  ? 'Anel externo: consumido hoje · Anel interno: proporção da meta'
                  : `${totalActualMacroKcal} kcal de macros registrados no dia`
                : hasGoal
                ? 'Exibindo proporção da meta diária · registre refeições para comparar'
                : 'Registre alimentos ou defina sua meta para visualizar a divisão'}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {!hasGoal && onOpenCalculator && (
            <button
              type="button"
              onClick={onOpenCalculator}
              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#d9ac3c]/40 text-[#d9ac3c] text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:border-[#d9ac3c]"
            >
              <Calculator className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Meta</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#ab9a86] hover:text-[#f2e8d2] flex items-center justify-center cursor-pointer"
            aria-label={isExpanded ? 'Recolher gráfico de macros' : 'Expandir gráfico de macros'}
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Collapsed Quick Ratio Bar */}
      {!isExpanded && (
        <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
          {rows.map((row) => (
            <div
              key={row.key}
              className="px-2 py-1.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] flex items-center justify-center gap-1.5"
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: row.color }}
              />
              <span className="text-[11px] font-bold text-[#f2e8d2] truncate">
                {row.name.slice(0, 4)}: {hasActualLogs ? `${row.pct}%` : row.goalPct !== null ? `${row.goalPct}%` : '0%'}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Expanded Pie Chart + Breakdown */}
      {isExpanded && (
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center pt-1 animate-fade-in">
          {/* Pie Chart Area */}
          <div className="sm:col-span-5 relative min-w-0 h-[196px] flex items-center justify-center">
            <ResponsiveContainer width="100%" height={196}>
              <PieChart>
                {hasActualLogs && hasGoal && (
                  <Pie
                    data={goalData.filter((d) => d.kcal > 0)}
                    dataKey="kcal"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={28}
                    outerRadius={44}
                    paddingAngle={2}
                    stroke="#150c0c"
                    strokeWidth={1.5}
                    isAnimationActive={false}
                  >
                    {goalData
                      .filter((d) => d.kcal > 0)
                      .map((entry) => (
                        <Cell
                          key={`goal-${entry.key}`}
                          fill={entry.color}
                          fillOpacity={0.45}
                        />
                      ))}
                  </Pie>
                )}

                <Pie
                  data={activeOuterData}
                  dataKey="kcal"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={hasActualLogs && hasGoal ? 50 : 44}
                  outerRadius={78}
                  paddingAngle={hasActualLogs || hasGoal ? 2.5 : 0}
                  stroke="#150c0c"
                  strokeWidth={2}
                  isAnimationActive={false}
                >
                  {activeOuterData.map((entry) => (
                    <Cell
                      key={`outer-${entry.key}`}
                      fill={entry.color}
                      fillOpacity={hasActualLogs ? 1 : 0.65}
                    />
                  ))}
                </Pie>

                {(hasActualLogs || hasGoal) && (
                  <Tooltip content={<MacroPieTooltip />} />
                )}
              </PieChart>
            </ResponsiveContainer>

            {/* Center Label inside Donut */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-2">
              {hasActualLogs ? (
                hasGoal ? (
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#ab9a86]">
                    Meta
                  </span>
                ) : (
                  <>
                    <strong className="text-xs font-bold text-[#f2e8d2] tabular-nums">
                      {totalActualMacroKcal}
                    </strong>
                    <span className="text-[9px] text-[#ab9a86]">kcal</span>
                  </>
                )
              ) : (
                <>
                  <strong className="text-[11px] font-bold text-[#f2e8d2]">
                    {hasGoal ? 'Meta' : '0 kcal'}
                  </strong>
                  <span className="text-[9px] text-[#ab9a86]">
                    {hasGoal ? 'planejada' : 'sem logs'}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Macro Comparison Breakdown */}
          <div className="sm:col-span-7 space-y-2.5 min-w-0">
            {rows.map((row) => {
              const barPct =
                row.completionPct !== null
                  ? Math.min(100, Math.max(0, row.completionPct))
                  : row.pct;

              return (
                <div
                  key={row.key}
                  className="p-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: row.color }}
                      />
                      <strong className="font-bold text-[#f2e8d2] truncate">
                        {row.name}
                      </strong>
                      <span className="text-[11px] text-[#ab9a86] whitespace-nowrap">
                        {hasActualLogs ? `${row.pct}%` : '0%'}
                        {row.goalPct !== null ? ` · meta ${row.goalPct}%` : ''}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-[#f2e8d2] whitespace-nowrap">
                      {row.grams}g
                      {row.goalGrams !== null ? (
                        <span className="text-[#ab9a86] font-normal"> / {row.goalGrams}g</span>
                      ) : null}
                    </span>
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-[#241312] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${barPct}%`,
                        backgroundColor: row.color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
