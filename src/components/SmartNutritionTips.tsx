import React, { useMemo, useState } from 'react';
import { FoodItem, Student } from '../types';
import { formatDateBR } from '../utils/calc';
import {
  MEAL_PERIOD_META,
  findFoodById,
  getLocalDateISO,
  round1,
  suggestDefaultFiberGoal,
  summarizeDayMeals,
} from '../utils/nutrition';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flame,
  Lightbulb,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';

interface SmartNutritionTipsProps {
  student: Student;
  selectedDate?: string;
  onOpenCalculator?: () => void;
  onSelectSuggestedFood?: (food: FoodItem) => void;
}

export type TipSeverity = 'priority' | 'warning' | 'info' | 'success';

export interface NutritionTip {
  id: string;
  severity: TipSeverity;
  title: string;
  message: string;
  metricBadge?: string;
  suggestedFoodIds?: string[];
  actionType?: 'open_calculator';
}

export interface DailyNutritionAnalysis {
  targetDate: string;
  isToday: boolean;
  totals: ReturnType<typeof summarizeDayMeals>['totals'];
  goalKcal: number | null;
  kcalBalance: number | null;
  proteinTarget: number;
  carbsTarget: number | null;
  fatTarget: number | null;
  fiberTarget: number;
  proteinRemaining: number;
  carbsRemaining: number | null;
  fatRemaining: number | null;
  fiberRemaining: number;
  isCoachGoal: boolean;
  tips: NutritionTip[];
}

export const analyzeDailyNutrition = (
  student: Student,
  selectedDate?: string
): DailyNutritionAnalysis => {
  const todayISO = getLocalDateISO();
  const targetDate = selectedDate || todayISO;
  const isToday = targetDate === todayISO;

  const daySummary = summarizeDayMeals(student.mealLogs, targetDate);
  const { totals, meals } = daySummary;
  const goal = student.macroGoal;
  const bw = student.bw > 0 ? student.bw : goal?.bw || 75;

  const goalKcal = goal?.calories && goal.calories > 0 ? goal.calories : null;
  const proteinTarget =
    goal?.proteinG && goal.proteinG > 0 ? goal.proteinG : Math.round(bw * 1.8);
  const carbsTarget = goal?.carbsG && goal.carbsG > 0 ? goal.carbsG : null;
  const fatTarget = goal?.fatG && goal.fatG > 0 ? goal.fatG : null;
  const fiberTarget = Math.max(
    25,
    goal?.fiberG && goal.fiberG > 0
      ? goal.fiberG
      : suggestDefaultFiberGoal(goalKcal || 2000)
  );

  const kcalBalance = goalKcal !== null ? Math.round(goalKcal - totals.kcal) : null;
  const proteinRemaining = round1(proteinTarget - totals.protein);
  const fiberRemaining = round1(fiberTarget - totals.fiber);
  const carbsRemaining = carbsTarget !== null ? round1(carbsTarget - totals.carbs) : null;
  const fatRemaining = fatTarget !== null ? round1(fatTarget - totals.fat) : null;

  const tips: NutritionTip[] = [];

  // 1. Empty Day or Caloric Balance Analysis
  if (totals.itemsCount === 0) {
    tips.push({
      id: 'empty_day',
      severity: 'info',
      title: isToday
        ? 'Nenhuma refeição registrada hoje ainda'
        : `Sem registros em ${formatDateBR(targetDate)}`,
      message: goalKcal
        ? `Seu saldo disponível é de ${goalKcal} kcal (${proteinTarget}g P · ${fiberTarget}g fibras). Comece com uma fonte de proteína magra para manter a saciedade.`
        : 'Registre os alimentos consumidos hoje para acompanhar seu saldo de calorias, proteínas e fibras em tempo real.',
      metricBadge: goalKcal ? `Saldo: +${goalKcal} kcal` : undefined,
      suggestedFoodIds: ['ovo_inteiro_cozido', 'aveia_flocos', 'whey_protein_concentrado'],
      actionType: goalKcal === null ? 'open_calculator' : undefined,
    });
  } else if (goalKcal === null) {
    tips.push({
      id: 'missing_kcal_goal',
      severity: 'info',
      title: 'Defina sua meta calórica para análise completa',
      message: `Você já registrou ${totals.kcal} kcal ${isToday ? 'hoje' : 'neste dia'}. Calcule ou salve uma meta para acompanhar o saldo diário exato.`,
      metricBadge: `${totals.kcal} kcal`,
      actionType: 'open_calculator',
    });
  } else if (kcalBalance !== null) {
    if (kcalBalance < -150) {
      tips.push({
        id: 'kcal_surplus',
        severity: 'warning',
        title: 'Saldo calórico acima da meta diária',
        message: `Você ultrapassou a meta em ${Math.abs(kcalBalance)} kcal (${totals.kcal} / ${goalKcal} kcal). Se fizer outra refeição, priorize vegetais leves e proteínas magras.`,
        metricBadge: `+${Math.abs(kcalBalance)} kcal`,
        suggestedFoodIds: ['alface_americana', 'brocolis_cozido', 'clara_ovo', 'tilapia_grelhada'],
      });
    } else if (kcalBalance >= -150 && kcalBalance <= 180) {
      tips.push({
        id: 'kcal_on_target',
        severity: 'success',
        title: 'Saldo calórico dentro da faixa ideal',
        message: `Você consumiu ${totals.kcal} de ${goalKcal} kcal (${Math.round(
          (totals.kcal / goalKcal) * 100
        )}% da meta). Ótimo controle energético!`,
        metricBadge:
          kcalBalance >= 0 ? `Restam ${kcalBalance} kcal` : `+${Math.abs(kcalBalance)} kcal`,
      });
    } else {
      tips.push({
        id: 'kcal_remaining',
        severity: 'info',
        title: `Saldo calórico disponível: ${kcalBalance} kcal`,
        message: `Você consumiu ${totals.kcal} de ${goalKcal} kcal. Distribua as calorias restantes priorizando os ajustes indicados abaixo.`,
        metricBadge: `Restam ${kcalBalance} kcal`,
      });
    }
  }

  // 2. Protein Check (below ~95% or missing >= 8g)
  if (
    totals.itemsCount > 0 &&
    proteinRemaining >= 8 &&
    totals.protein < proteinTarget * 0.95
  ) {
    const pctProt = Math.round((totals.protein / proteinTarget) * 100);
    tips.push({
      id: 'low_protein',
      severity: pctProt < 60 ? 'priority' : 'warning',
      title: 'Aumente o consumo de proteínas',
      message: `Consumo atual de ${totals.protein}g frente à meta de ${proteinTarget}g (${pctProt}%). Faltam ${proteinRemaining}g — adicione uma fonte de proteína magra.`,
      metricBadge: `-${proteinRemaining}g P`,
      suggestedFoodIds: [
        'frango_peito_grelhado',
        'tilapia_grelhada',
        'whey_protein_isolado',
        'clara_ovo',
      ],
    });
  }

  // 3. Fiber Intake Check (< 25g or below 85% of goal)
  if (totals.itemsCount > 0 && (totals.fiber < 25 || totals.fiber < fiberTarget * 0.85)) {
    const belowMin25 = totals.fiber < 25;
    tips.push({
      id: 'low_fiber',
      severity: totals.fiber < 15 ? 'priority' : 'warning',
      title: 'Sua ingestão de fibras está baixa',
      message: belowMin25
        ? `Você consumiu ${totals.fiber}g ${isToday ? 'hoje' : 'neste dia'} (abaixo do mínimo de 25g · meta: ${fiberTarget}g). Inclua aveia, feijão ou vegetais.`
        : `Foram registradas ${totals.fiber}g de ${fiberTarget}g da meta diária. Complete com vegetais ou grãos integrais.`,
      metricBadge: `${totals.fiber}/${fiberTarget}g Fib`,
      suggestedFoodIds: [
        'aveia_flocos',
        'feijao_carioca_cozido',
        'brocolis_cozido',
        'pao_forma_integral',
      ],
    });
  }

  // 4. Meal-level Protein Balance Check (detect >= 220 kcal meal with < 10g protein)
  if (totals.itemsCount > 0 && proteinRemaining > 10) {
    const lowProtMeal = meals.find((m) => {
      const mKcal = (m.items || []).reduce((acc, it) => acc + (Number(it.kcal) || 0), 0);
      const mProt = (m.items || []).reduce((acc, it) => acc + (Number(it.protein) || 0), 0);
      return mKcal >= 220 && mProt < 10;
    });
    if (lowProtMeal) {
      const mealName =
        lowProtMeal.title || MEAL_PERIOD_META[lowProtMeal.period]?.label || 'Refeição';
      tips.push({
        id: `meal_balance_${lowProtMeal.id}`,
        severity: 'info',
        title: `Equilibre "${mealName}" com mais proteína`,
        message: `Essa refeição teve baixa densidade proteica. Combinar carboidratos com proteína melhora a saciedade e a síntese muscular.`,
        suggestedFoodIds: ['ovo_inteiro_cozido', 'iogurte_natural_desnatado', 'cottage'],
      });
    }
  }

  // 5. Fat Excess or Healthy Fat Deficit
  if (totals.itemsCount > 0 && fatTarget !== null && fatRemaining !== null) {
    if (totals.fat > fatTarget * 1.15) {
      tips.push({
        id: 'high_fat',
        severity: 'warning',
        title: 'Consumo de gorduras acima do planejado',
        message: `Total atual de ${totals.fat}g frente à meta de ${fatTarget}g. Reduza azeite, castanhas ou queijos mais gordurosos nas próximas refeições.`,
        metricBadge: `${totals.fat}/${fatTarget}g G`,
      });
    } else if (
      fatRemaining >= 15 &&
      totals.fat < fatTarget * 0.5 &&
      (kcalBalance === null || kcalBalance >= 180)
    ) {
      tips.push({
        id: 'low_fat',
        severity: 'info',
        title: 'Inclua gorduras boas na dieta',
        message: `Restam ${fatRemaining}g de gorduras para a meta (${fatTarget}g). Pequenas porções auxiliam o equilíbrio hormonal.`,
        metricBadge: `-${fatRemaining}g G`,
        suggestedFoodIds: ['azeite_oliva', 'castanha_para', 'abacate', 'pasta_amendoim'],
      });
    }
  }

  // 6. Carbs Deficit when plenty of calories remain
  if (
    totals.itemsCount > 0 &&
    carbsTarget !== null &&
    carbsRemaining !== null &&
    carbsRemaining >= 45 &&
    (kcalBalance === null || kcalBalance >= 220)
  ) {
    tips.push({
      id: 'low_carbs',
      severity: 'info',
      title: 'Reforce os carboidratos para energia e treino',
      message: `Restam ${carbsRemaining}g de carboidratos (${totals.carbs}/${carbsTarget}g) para sustentar o rendimento nos treinos.`,
      metricBadge: `-${carbsRemaining}g C`,
      suggestedFoodIds: ['arroz_branco_cozido', 'batata_doce_cozida', 'banana_prata'],
    });
  }

  // 7. Balanced Praise when protein & fiber & kcal are aligned
  if (
    totals.itemsCount > 0 &&
    totals.protein >= proteinTarget * 0.95 &&
    totals.fiber >= 25 &&
    (kcalBalance === null || (kcalBalance >= -150 && kcalBalance <= 220)) &&
    !tips.some((t) => t.id === 'kcal_on_target')
  ) {
    tips.unshift({
      id: 'balanced_macros',
      severity: 'success',
      title: 'Excelente equilíbrio nutricional hoje!',
      message: `Proteínas (${totals.protein}g) e fibras (${totals.fiber}g) estão muito bem ajustadas com os registros do dia.`,
    });
  }

  return {
    targetDate,
    isToday,
    totals,
    goalKcal,
    kcalBalance,
    proteinTarget,
    carbsTarget,
    fatTarget,
    fiberTarget,
    proteinRemaining,
    carbsRemaining,
    fatRemaining,
    fiberRemaining,
    isCoachGoal: goal?.updatedBy === 'coach',
    tips: tips.slice(0, 4),
  };
};

export const SmartNutritionTips: React.FC<SmartNutritionTipsProps> = ({
  student,
  selectedDate,
  onOpenCalculator,
  onSelectSuggestedFood,
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);

  const analysis = useMemo(
    () => analyzeDailyNutrition(student, selectedDate),
    [student, selectedDate]
  );

  const visibleTips = useMemo(
    () => analysis.tips.filter((tip) => !dismissedIds.includes(tip.id)),
    [analysis.tips, dismissedIds]
  );

  const severityStyles: Record<
    TipSeverity,
    { card: string; badge: string; icon: React.ReactNode; titleColor: string }
  > = {
    priority: {
      card: 'bg-[#221212] border-[#c0261c]/70 border-l-4 border-l-[#e03e32]',
      badge: 'bg-[#c0261c]/20 border-[#c0261c]/60 text-[#f87171]',
      icon: <AlertTriangle className="w-4 h-4 text-[#f87171] shrink-0 mt-0.5" />,
      titleColor: 'text-[#f87171]',
    },
    warning: {
      card: 'bg-[#211710] border-amber-500/60 border-l-4 border-l-amber-400',
      badge: 'bg-amber-500/15 border-amber-500/50 text-amber-300',
      icon: <Flame className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />,
      titleColor: 'text-amber-300',
    },
    info: {
      card: 'bg-[#171211] border-[#d9ac3c]/45 border-l-4 border-l-[#d9ac3c]',
      badge: 'bg-[#d9ac3c]/15 border-[#d9ac3c]/50 text-[#d9ac3c]',
      icon: <Lightbulb className="w-4 h-4 text-[#d9ac3c] shrink-0 mt-0.5" />,
      titleColor: 'text-[#d9ac3c]',
    },
    success: {
      card: 'bg-[#121e17] border-emerald-500/60 border-l-4 border-l-emerald-400',
      badge: 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300',
      icon: <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />,
      titleColor: 'text-emerald-300',
    },
  };

  const leadTip = visibleTips[0] || analysis.tips[0];

  return (
    <section
      role="region"
      aria-label="Dicas de Nutrição"
      className="rounded-2xl bg-gradient-to-br from-[#1d1211] to-[#130a0a] border border-[#d9ac3c]/55 p-3.5 sm:p-4 space-y-3 shadow-md"
    >
      {/* Header & Collapse Toggle */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
        >
          <span className="w-9 h-9 rounded-xl bg-[#d9ac3c]/15 border border-[#d9ac3c]/50 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-[#d9ac3c]" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="font-cinzel text-sm sm:text-base font-bold text-[#d9ac3c] truncate">
                Dicas de Nutrição
              </h3>
              <span className="px-1.5 py-0.5 rounded bg-[#211312] border border-[#3b1b18] text-[10px] font-semibold text-[#ab9a86] whitespace-nowrap">
                {analysis.isToday ? 'Hoje' : formatDateBR(analysis.targetDate)}
              </span>
              {analysis.isCoachGoal && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-bold text-emerald-300 whitespace-nowrap">
                  Meta do treinador
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#ab9a86] truncate tabular-nums">
              {analysis.goalKcal !== null && analysis.kcalBalance !== null
                ? analysis.kcalBalance >= 0
                  ? `Saldo: ${analysis.kcalBalance} kcal disponíveis · ${visibleTips.length} aviso(s) contextual(is)`
                  : `Saldo: +${Math.abs(analysis.kcalBalance)} kcal acima da meta · ${visibleTips.length} alerta(s)`
                : `Análise de ${analysis.totals.kcal} kcal registradas · ${visibleTips.length} aviso(s)`}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {analysis.goalKcal === null && onOpenCalculator && (
            <button
              type="button"
              onClick={onOpenCalculator}
              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#d9ac3c]/50 text-[#d9ac3c] text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-[#2a1917]"
            >
              <Calculator className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Definir Meta</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#ab9a86] hover:text-[#f2e8d2] flex items-center justify-center cursor-pointer"
            aria-label={isExpanded ? 'Recolher dicas de nutrição' : 'Expandir dicas de nutrição'}
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Collapsed Contextual Preview */}
      {!isExpanded && leadTip && (
        <button
          type="button"
          onClick={() => setIsExpanded(true)}
          className={`w-full text-left px-3 py-2 rounded-xl border flex items-center justify-between gap-2 cursor-pointer ${
            severityStyles[leadTip.severity].card
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {severityStyles[leadTip.severity].icon}
            <span
              className={`text-xs font-semibold truncate ${
                severityStyles[leadTip.severity].titleColor
              }`}
            >
              {leadTip.title}
            </span>
          </div>
          {leadTip.metricBadge && (
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border whitespace-nowrap shrink-0 tabular-nums ${
                severityStyles[leadTip.severity].badge
              }`}
            >
              {leadTip.metricBadge}
            </span>
          )}
        </button>
      )}

      {/* Tips & Macro Balance */}
      {isExpanded && (
        <div className="space-y-2.5 pt-1 animate-fade-in">
          {/* Compact Macro Balance vs Goal Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-center tabular-nums">
            {[
              {
                label: 'Proteína',
                cur: analysis.totals.protein,
                target: analysis.proteinTarget,
                delta: analysis.proteinRemaining,
                unit: 'g',
                ok: analysis.totals.protein >= analysis.proteinTarget * 0.95,
              },
              {
                label: 'Carboidrato',
                cur: analysis.totals.carbs,
                target: analysis.carbsTarget,
                delta: analysis.carbsRemaining,
                unit: 'g',
                ok:
                  analysis.carbsTarget !== null
                    ? analysis.totals.carbs >= analysis.carbsTarget * 0.85
                    : true,
              },
              {
                label: 'Gordura',
                cur: analysis.totals.fat,
                target: analysis.fatTarget,
                delta: analysis.fatRemaining,
                unit: 'g',
                ok:
                  analysis.fatTarget !== null
                    ? analysis.totals.fat <= analysis.fatTarget * 1.15
                    : true,
              },
              {
                label: 'Fibras (≥25g)',
                cur: analysis.totals.fiber,
                target: analysis.fiberTarget,
                delta: analysis.fiberRemaining,
                unit: 'g',
                ok: analysis.totals.fiber >= 25,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="px-2 py-1.5 rounded-lg bg-[#160d0d] border border-[#3b1b18]"
              >
                <span className="text-[10px] text-[#ab9a86] block truncate">{item.label}</span>
                <strong className="text-xs font-bold text-[#f2e8d2] block">
                  {item.cur}
                  {item.unit}
                  {item.target !== null ? ` / ${item.target}${item.unit}` : ''}
                </strong>
                {item.delta !== null && (
                  <span
                    className={`text-[10px] font-semibold block ${
                      item.ok ? 'text-emerald-400' : 'text-amber-300'
                    }`}
                  >
                    {item.delta > 0
                      ? `Faltam ${item.delta}${item.unit}`
                      : item.delta < 0
                      ? `+${Math.abs(item.delta)}${item.unit}`
                      : 'Na meta'}
                  </span>
                )}
              </div>
            ))}
          </div>

          {visibleTips.length > 0 ? (
            visibleTips.map((tip) => {
              const st = severityStyles[tip.severity];
              const foods = (tip.suggestedFoodIds || [])
                .map((id) => findFoodById(id))
                .filter((f): f is FoodItem => Boolean(f));

              return (
                <div
                  key={tip.id}
                  role="status"
                  className={`p-3 rounded-xl border space-y-2 ${st.card}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0 flex-1">
                      {st.icon}
                      <div className="min-w-0 space-y-0.5">
                        <strong className={`text-xs sm:text-sm font-bold block ${st.titleColor}`}>
                          {tip.title}
                        </strong>
                        <p className="text-xs text-[#efe6d2]/90 leading-relaxed">
                          {tip.message}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {tip.metricBadge && (
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold border whitespace-nowrap tabular-nums ${st.badge}`}
                        >
                          {tip.metricBadge}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setDismissedIds((prev) => [...prev, tip.id])}
                        aria-label={`Ocultar aviso ${tip.title}`}
                        title="Ocultar aviso"
                        className="p-1 rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-black/25 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {tip.actionType === 'open_calculator' && onOpenCalculator && (
                    <div className="pl-6">
                      <button
                        type="button"
                        onClick={onOpenCalculator}
                        className="min-h-[34px] px-3 py-1 rounded-lg bg-[#d9ac3c] text-[#17130a] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer hover:brightness-110"
                      >
                        <Calculator className="w-3.5 h-3.5" />
                        <span>Calcular Meta Diária</span>
                      </button>
                    </div>
                  )}

                  {foods.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pl-6">
                      <span className="text-[10px] font-semibold text-[#ab9a86]">
                        Sugestões:
                      </span>
                      {foods.map((food) =>
                        onSelectSuggestedFood ? (
                          <button
                            key={food.id}
                            type="button"
                            onClick={() => onSelectSuggestedFood(food)}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#f2e8d2] flex items-center gap-1 cursor-pointer transition-colors"
                            title={`Adicionar ${food.name} (${food.kcal} kcal / 100g)`}
                          >
                            <Plus className="w-3 h-3 text-[#d9ac3c]" />
                            <span>{food.name}</span>
                          </button>
                        ) : (
                          <span
                            key={food.id}
                            className="px-2 py-0.5 rounded-lg bg-[#211312] border border-[#3b1b18] text-[11px] text-[#f2e8d2]"
                          >
                            {food.name}
                          </span>
                        )
                      )}
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <div className="p-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] flex items-center justify-between gap-2 text-xs text-[#ab9a86]">
              <span>Avisos ocultos nesta visualização.</span>
              <button
                type="button"
                onClick={() => setDismissedIds([])}
                className="text-[#d9ac3c] font-semibold hover:underline cursor-pointer"
              >
                Mostrar avisos ({analysis.tips.length})
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export const DicasDeNutricao = SmartNutritionTips;
