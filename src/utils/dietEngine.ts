import {
  CarbCycleConfig,
  CarbCycleDayTarget,
  CarbCycleDayType,
  CarbCyclePattern,
  DietAuditEntry,
  DietDayKey,
  DietPlanVersion,
  DietaryRestrictionTag,
  FoodItem,
  MealFoodItem,
  PrescribedMealSlot,
  ReadyDietPlanTemplate,
  Student,
  StudentDietPlan,
  TacoMicronutrients,
} from '../types';
import { uid } from './calc';
import {
  FOOD_DATABASE,
  NutritionTotals,
  calculateFoodNutrition,
  clonePrescribedMeals,
  DIET_DAY_ORDER,
  findFoodById,
  round1,
  scalePrescribedMeals,
  sumMealItems,
} from './nutrition';

const OFFLINE_TACO_CACHE_KEY = 'tj_offline_taco_foods_cache_v1';
const OFFLINE_CUSTOM_FOODS_CACHE_KEY = 'tj_offline_custom_foods_cache_v1';

export const DIETARY_RESTRICTION_META: Record<
  DietaryRestrictionTag,
  { id: DietaryRestrictionTag; label: string; shortLabel: string }
> = {
  sem_lactose: { id: 'sem_lactose', label: 'Sem Lactose', shortLabel: 'Sem Lactose' },
  sem_gluten: { id: 'sem_gluten', label: 'Sem Glúten', shortLabel: 'Sem Glúten' },
  vegetariano: { id: 'vegetariano', label: 'Vegetariano', shortLabel: 'Vegetariano' },
};

export const RESTRICTION_TAG_ORDER: DietaryRestrictionTag[] = [
  'sem_lactose',
  'sem_gluten',
  'vegetariano',
];

export const getOfflineCachedCustomFoods = (): FoodItem[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(OFFLINE_CUSTOM_FOODS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const saveOfflineCachedCustomFoods = (foods: FoodItem[]) => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(OFFLINE_CUSTOM_FOODS_CACHE_KEY, JSON.stringify(foods));
  } catch {}
};

export const saveOfflineTacoCacheSnapshot = (foods: FoodItem[]) => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      OFFLINE_TACO_CACHE_KEY,
      JSON.stringify({
        cachedAt: new Date().toISOString(),
        count: foods.length,
        idsCount: foods.length,
      })
    );
  } catch {}
};

export const getOfflineTacoCacheInfo = (): { cachedAt: string | null; count: number } => {
  const baseCount = FOOD_DATABASE.length;
  if (typeof window === 'undefined') {
    return { cachedAt: null, count: baseCount };
  }
  try {
    const raw = localStorage.getItem(OFFLINE_TACO_CACHE_KEY);
    if (!raw) {
      saveOfflineTacoCacheSnapshot(FOOD_DATABASE);
      return { cachedAt: new Date().toISOString(), count: baseCount };
    }
    const parsed = JSON.parse(raw);
    return {
      cachedAt: parsed?.cachedAt || new Date().toISOString(),
      count: Math.max(baseCount, Number(parsed?.count) || baseCount),
    };
  } catch {
    return { cachedAt: null, count: baseCount };
  }
};

export const getMergedFoodCatalog = (customFoods: FoodItem[] = []): FoodItem[] => {
  const merged = new Map<string, FoodItem>();
  FOOD_DATABASE.forEach((item) => merged.set(item.id, item));
  getOfflineCachedCustomFoods().forEach((item) => {
    if (item && item.id) merged.set(item.id, { ...item, source: item.source || 'Personalizado' });
  });
  customFoods.forEach((item) => {
    if (item && item.id) merged.set(item.id, { ...item, source: item.source || 'Personalizado' });
  });
  return Array.from(merged.values());
};

export const sumMicronutrients = (
  items: MealFoodItem[],
  customFoods: FoodItem[] = []
): Required<TacoMicronutrients> => {
  const catalogById = new Map<string, FoodItem>();
  getMergedFoodCatalog(customFoods).forEach((f) => catalogById.set(f.id, f));

  let calciumMg = 0;
  let ironMg = 0;
  let sodiumMg = 0;
  let potassiumMg = 0;
  let vitaminCMg = 0;
  let magnesiumMg = 0;

  items.forEach((item) => {
    const gramsFactor = (Number(item.gramsEquivalent) || 0) / 100;
    if (item.micronutrients) {
      calciumMg += Number(item.micronutrients.calciumMg) || 0;
      ironMg += Number(item.micronutrients.ironMg) || 0;
      sodiumMg += Number(item.micronutrients.sodiumMg) || 0;
      potassiumMg += Number(item.micronutrients.potassiumMg) || 0;
      vitaminCMg += Number(item.micronutrients.vitaminCMg) || 0;
      magnesiumMg += Number(item.micronutrients.magnesiumMg) || 0;
      return;
    }
    const dbFood = catalogById.get(item.foodId) || findFoodById(item.foodId);
    if (dbFood?.micronutrients && gramsFactor > 0) {
      calciumMg += (Number(dbFood.micronutrients.calciumMg) || 0) * gramsFactor;
      ironMg += (Number(dbFood.micronutrients.ironMg) || 0) * gramsFactor;
      sodiumMg += (Number(dbFood.micronutrients.sodiumMg) || 0) * gramsFactor;
      potassiumMg += (Number(dbFood.micronutrients.potassiumMg) || 0) * gramsFactor;
      vitaminCMg += (Number(dbFood.micronutrients.vitaminCMg) || 0) * gramsFactor;
      magnesiumMg += (Number(dbFood.micronutrients.magnesiumMg) || 0) * gramsFactor;
    }
  });

  return {
    calciumMg: Math.round(calciumMg),
    ironMg: round1(ironMg),
    sodiumMg: Math.round(sodiumMg),
    potassiumMg: Math.round(potassiumMg),
    vitaminCMg: round1(vitaminCMg),
    magnesiumMg: Math.round(magnesiumMg),
  };
};

// --- Smart Food Substitutions ---

export interface SmartFoodSubstituteSuggestion {
  food: FoodItem;
  grams: number;
  calculatedItem: MealFoodItem;
  matchReason: string;
  kcalDelta: number;
}

export const findSmartFoodSubstitutions = (
  sourceItem: MealFoodItem,
  options?: {
    customFoods?: FoodItem[];
    restrictions?: DietaryRestrictionTag[];
    preferredIdsOnly?: string[];
    maxResults?: number;
  }
): SmartFoodSubstituteSuggestion[] => {
  const catalog = getMergedFoodCatalog(options?.customFoods || []);
  const sourceFood =
    catalog.find((f) => f.id === sourceItem.foodId) || findFoodById(sourceItem.foodId);

  const restrictions = options?.restrictions || [];
  const preferredIds = options?.preferredIdsOnly?.length
    ? new Set(options.preferredIdsOnly)
    : null;

  // Determine matching axis by category
  const targetCategory = sourceFood?.category || inferCategoryFromMacros(sourceItem);
  const matchAxis: 'protein' | 'carbs' | 'fat' | 'kcal' =
    targetCategory === 'Proteínas'
      ? 'protein'
      : targetCategory === 'Carboidratos' || targetCategory === 'Frutas'
      ? 'carbs'
      : targetCategory === 'Gorduras'
      ? 'fat'
      : 'kcal';

  const candidates = catalog.filter((cand) => {
    if (cand.id === sourceItem.foodId) return false;
    if (preferredIds && !preferredIds.has(cand.id)) return false;
    if (!preferredIds && cand.category !== targetCategory) {
      // Allow cross between Carboidratos & Frutas when carb matching
      const bothCarbSources =
        (targetCategory === 'Carboidratos' || targetCategory === 'Frutas') &&
        (cand.category === 'Carboidratos' || cand.category === 'Frutas');
      if (!bothCarbSources) return false;
    }
    if (restrictions.length > 0) {
      const candTags = new Set(cand.restrictionTags || []);
      if (!restrictions.every((r) => candTags.has(r))) return false;
    }
    if (matchAxis === 'protein' && cand.protein < 6) return false;
    if (matchAxis === 'carbs' && cand.carbs < 5) return false;
    if (matchAxis === 'fat' && cand.fat < 5) return false;
    if (cand.kcal <= 0) return false;
    return true;
  });

  const targetAxisAmount =
    matchAxis === 'protein'
      ? Math.max(1, sourceItem.protein)
      : matchAxis === 'carbs'
      ? Math.max(1, sourceItem.carbs)
      : matchAxis === 'fat'
      ? Math.max(1, sourceItem.fat)
      : Math.max(10, sourceItem.kcal);

  const suggestions: SmartFoodSubstituteSuggestion[] = [];

  candidates.forEach((cand) => {
    const per100Axis =
      matchAxis === 'protein'
        ? cand.protein
        : matchAxis === 'carbs'
        ? cand.carbs
        : matchAxis === 'fat'
        ? cand.fat
        : cand.kcal;

    if (per100Axis <= 0) return;

    const rawGrams = (targetAxisAmount / per100Axis) * 100;
    const roundedGrams =
      rawGrams >= 20 ? Math.max(10, Math.round(rawGrams / 5) * 5) : Math.max(5, Math.round(rawGrams));

    if (roundedGrams > 600 || roundedGrams < 5) return;

    const unitLabel = cand.units?.[0]?.label === 'ml' ? 'ml' : 'g';
    const calculated = calculateFoodNutrition(cand, roundedGrams, 1, unitLabel);
    if (!calculated) return;

    const kcalDelta = calculated.kcal - sourceItem.kcal;
    const reasonLabel =
      matchAxis === 'protein'
        ? `Equivalente em proteína (~${calculated.protein}g P)`
        : matchAxis === 'carbs'
        ? `Equivalente em carboidrato (~${calculated.carbs}g C)`
        : matchAxis === 'fat'
        ? `Equivalente em gordura (~${calculated.fat}g G)`
        : `Equivalente calórico (~${calculated.kcal} kcal)`;

    suggestions.push({
      food: cand,
      grams: roundedGrams,
      calculatedItem: calculated,
      matchReason: reasonLabel,
      kcalDelta,
    });
  });

  suggestions.sort((a, b) => {
    // Prefer core TACO entries without " · " variants first, then lowest kcal deviation
    const aVariant = a.food.name.includes(' · ') ? 1 : 0;
    const bVariant = b.food.name.includes(' · ') ? 1 : 0;
    if (aVariant !== bVariant) return aVariant - bVariant;
    return Math.abs(a.kcalDelta) - Math.abs(b.kcalDelta);
  });

  return suggestions.slice(0, options?.maxResults || 12);
};

const inferCategoryFromMacros = (item: MealFoodItem): FoodItem['category'] => {
  if (item.protein >= item.carbs && item.protein >= item.fat && item.protein >= 8) return 'Proteínas';
  if (item.fat * 2 > item.carbs && item.fat >= 6) return 'Gorduras';
  return 'Carboidratos';
};

// --- Carb Cycling Engine (2x1, 3x1, Custom) ---

export const CARB_CYCLE_DAY_META: Record<
  CarbCycleDayType,
  {
    id: CarbCycleDayType;
    label: string;
    shortLabel: string;
    badgeText: string;
    bgClass: string;
    textClass: string;
    borderClass: string;
  }
> = {
  low: {
    id: 'low',
    label: 'Dia LOW Carb',
    shortLabel: 'LOW',
    badgeText: 'DIA LOW CARBO',
    bgClass: 'bg-[#1a1110]',
    textClass: 'text-[#e67e22]',
    borderClass: 'border-[#e67e22]/60',
  },
  high: {
    id: 'high',
    label: 'Dia HIGH Carb (Refeed)',
    shortLabel: 'HIGH',
    badgeText: 'DIA HIGH / REFEED',
    bgClass: 'bg-[#0e2117]',
    textClass: 'text-emerald-300',
    borderClass: 'border-emerald-400/60',
  },
  normal: {
    id: 'normal',
    label: 'Dia Normal / Moderado',
    shortLabel: 'NORMAL',
    badgeText: 'DIA NORMAL',
    bgClass: 'bg-[#1a1210]',
    textClass: 'text-[#6fa8bf]',
    borderClass: 'border-[#6fa8bf]/50',
  },
};

export const buildCarbCycleDayTypes = (
  pattern: CarbCyclePattern,
  weekOffset: number = 0
): Record<DietDayKey, CarbCycleDayType> => {
  const result = {} as Record<DietDayKey, CarbCycleDayType>;
  const safeOffset = ((weekOffset % 7) + 7) % 7;

  if (pattern === '2x1') {
    const seq: CarbCycleDayType[] = ['low', 'low', 'high', 'low', 'low', 'high', 'normal'];
    DIET_DAY_ORDER.forEach((dayKey, idx) => {
      result[dayKey] = seq[(idx + safeOffset) % 7];
    });
    return result;
  }

  if (pattern === '3x1') {
    const seq: CarbCycleDayType[] = ['low', 'low', 'low', 'high', 'low', 'low', 'low'];
    DIET_DAY_ORDER.forEach((dayKey, idx) => {
      result[dayKey] = seq[(idx + safeOffset) % 7];
    });
    return result;
  }

  // custom default: seg/ter/qui/sex low, qua/sab high, dom normal
  const seq: CarbCycleDayType[] = ['low', 'low', 'high', 'low', 'low', 'high', 'normal'];
  DIET_DAY_ORDER.forEach((dayKey, idx) => {
    result[dayKey] = seq[idx];
  });
  return result;
};

export const deriveDefaultCarbCycleTargets = (
  baseGoal?: { calories?: number; proteinG?: number; carbsG?: number; fatG?: number } | null
): {
  lowDayTarget: CarbCycleDayTarget;
  highDayTarget: CarbCycleDayTarget;
  normalDayTarget: CarbCycleDayTarget;
} => {
  const baseKcal = Math.max(1200, Math.round(Number(baseGoal?.calories) || 2100));
  const baseP = Math.max(80, Math.round(Number(baseGoal?.proteinG) || 160));
  const baseC = Math.max(80, Math.round(Number(baseGoal?.carbsG) || 220));
  const baseF = Math.max(35, Math.round(Number(baseGoal?.fatG) || 65));

  // LOW day: carbo reduzido (~50-55%), proteína alta (+10%), gordura moderada (+10%)
  const lowP = Math.round(baseP * 1.1);
  const lowC = Math.max(45, Math.round(baseC * 0.5));
  const lowF = Math.round(baseF * 1.12);
  const lowKcal = lowP * 4 + lowC * 4 + lowF * 9;

  // HIGH / Refeed day: carbo elevado (+45-55%), proteína estável, gordura reduzida (-25%)
  const highP = baseP;
  const highC = Math.round(baseC * 1.5);
  const highF = Math.max(30, Math.round(baseF * 0.72));
  const highKcal = highP * 4 + highC * 4 + highF * 9;

  return {
    lowDayTarget: { kcal: lowKcal, protein: lowP, carbs: lowC, fat: lowF },
    highDayTarget: { kcal: highKcal, protein: highP, carbs: highC, fat: highF },
    normalDayTarget: { kcal: baseKcal, protein: baseP, carbs: baseC, fat: baseF },
  };
};

export const getCarbCycleDayType = (
  dietPlan: StudentDietPlan | undefined | null,
  dayKey: DietDayKey
): CarbCycleDayType | null => {
  if (!dietPlan?.carbCycle?.enabled) return null;
  return dietPlan.carbCycle.dayTypes?.[dayKey] || 'normal';
};

export const getCarbCycleTargetForDay = (
  student: Student,
  dayKey: DietDayKey
): CarbCycleDayTarget | null => {
  const cc = student.dietPlan?.carbCycle;
  if (!cc?.enabled) {
    if (!student.macroGoal) return null;
    return {
      kcal: Math.round(student.macroGoal.calories || 0),
      protein: Math.round(student.macroGoal.proteinG || 0),
      carbs: Math.round(student.macroGoal.carbsG || 0),
      fat: Math.round(student.macroGoal.fatG || 0),
    };
  }
  const dayType = cc.dayTypes?.[dayKey] || 'normal';
  const defaults = deriveDefaultCarbCycleTargets(student.macroGoal);
  if (dayType === 'low') return cc.lowDayTarget || defaults.lowDayTarget;
  if (dayType === 'high') return cc.highDayTarget || defaults.highDayTarget;
  return cc.normalDayTarget || defaults.normalDayTarget;
};

export const computeCarbCycleWeeklySummary = (
  weeklyMeals: Partial<Record<DietDayKey, PrescribedMealSlot[]>>,
  carbCycle?: CarbCycleConfig | null
) => {
  let sumKcal = 0;
  let sumP = 0;
  let sumC = 0;
  let sumF = 0;
  let sumFib = 0;
  let lowDays = 0;
  let highDays = 0;
  let normalDays = 0;
  let activeDays = 0;

  const perDay = DIET_DAY_ORDER.map((day) => {
    const slots = weeklyMeals[day] || [];
    const totals = sumMealItems(slots.flatMap((s) => s.items || []));
    const dayType: CarbCycleDayType = carbCycle?.enabled
      ? carbCycle.dayTypes?.[day] || 'normal'
      : 'normal';

    if (dayType === 'low') lowDays++;
    else if (dayType === 'high') highDays++;
    else normalDays++;

    if (totals.itemsCount > 0) {
      activeDays++;
      sumKcal += totals.kcal;
      sumP += totals.protein;
      sumC += totals.carbs;
      sumF += totals.fat;
      sumFib += totals.fiber;
    }

    return {
      day,
      dayType,
      totals,
    };
  });

  const divisor = Math.max(1, activeDays);
  return {
    perDay,
    lowDays,
    highDays,
    normalDays,
    activeDays,
    weeklyAverages: {
      kcal: activeDays > 0 ? Math.round(sumKcal / divisor) : 0,
      protein: activeDays > 0 ? round1(sumP / divisor) : 0,
      carbs: activeDays > 0 ? round1(sumC / divisor) : 0,
      fat: activeDays > 0 ? round1(sumF / divisor) : 0,
      fiber: activeDays > 0 ? round1(sumFib / divisor) : 0,
    },
  };
};

export const rotateCarbCycleForNextWeek = (
  current: CarbCycleConfig
): CarbCycleConfig => {
  const nextOffset = ((current.weekOffset || 0) + 1) % 7;
  if (current.pattern === '2x1' || current.pattern === '3x1') {
    return {
      ...current,
      weekOffset: nextOffset,
      dayTypes: buildCarbCycleDayTypes(current.pattern, nextOffset),
    };
  }
  // Custom: rotate seg->ter->...->dom->seg
  const shifted = {} as Record<DietDayKey, CarbCycleDayType>;
  DIET_DAY_ORDER.forEach((day, idx) => {
    const prevKey = DIET_DAY_ORDER[(idx + 6) % 7];
    shifted[day] = current.dayTypes?.[prevKey] || 'normal';
  });
  return {
    ...current,
    weekOffset: nextOffset,
    dayTypes: shifted,
  };
};

// --- Real-Time Prescription Alerts ---

export interface DietPrescriptionAlert {
  id: string;
  severity: 'danger' | 'warning' | 'ok';
  title: string;
  detail: string;
}

export const analyzeDietPrescriptionAlerts = (
  dayTotals: NutritionTotals,
  target: { kcal: number; protein: number; carbs: number; fat: number } | null,
  studentBwKg?: number | null,
  dayType?: CarbCycleDayType | null
): DietPrescriptionAlert[] => {
  const alerts: DietPrescriptionAlert[] = [];
  if (dayTotals.itemsCount === 0) return alerts;

  const validBw = studentBwKg && studentBwKg > 20 ? studentBwKg : 0;

  if (validBw > 0) {
    const pPerKg = round1(dayTotals.protein / validBw);
    if (pPerKg < 1.5) {
      alerts.push({
        id: 'low_protein',
        severity: 'danger',
        title: `Proteína baixa (${pPerKg} g/kg)`,
        detail: `Prescrição atual fornece ${dayTotals.protein}g para ${validBw}kg. Recomendado mínimo ~1.6 g/kg (${Math.round(validBw * 1.6)}g) para preservação muscular.`,
      });
    } else if (dayType === 'low' && pPerKg < 1.8) {
      alerts.push({
        id: 'low_day_protein',
        severity: 'warning',
        title: `Dia LOW com proteína limítrofe (${pPerKg} g/kg)`,
        detail: `Em dias LOW Carb, prefira manter proteína ≥ 1.8–2.2 g/kg (${Math.round(validBw * 1.8)}g+) para saciedade e retenção de massa magra.`,
      });
    }
  }

  if (dayTotals.kcal > 0 && dayTotals.kcal < 1150) {
    alerts.push({
      id: 'very_low_kcal',
      severity: 'danger',
      title: `Valor calórico muito restrito (${dayTotals.kcal} kcal)`,
      detail: 'Abaixo de 1.150 kcal/dia pode comprometer adesão, performance e aporte de micronutrientes.',
    });
  }

  if (target && target.kcal > 0) {
    const diffKcal = dayTotals.kcal - target.kcal;
    const pctDiff = Math.round((diffKcal / target.kcal) * 100);

    if (diffKcal < -500 || pctDiff < -22) {
      alerts.push({
        id: 'excess_deficit',
        severity: 'danger',
        title: `Déficit acentuado (${diffKcal} kcal / ${pctDiff}% da meta)`,
        detail: `Prescrito ${dayTotals.kcal} kcal vs. meta de ${target.kcal} kcal. Adicione alimentos ou ajuste a meta.`,
      });
    } else if (diffKcal > 500 || pctDiff > 22) {
      alerts.push({
        id: 'excess_surplus',
        severity: 'warning',
        title: `Superávit elevado (+${diffKcal} kcal / +${pctDiff}% da meta)`,
        detail: `Prescrito ${dayTotals.kcal} kcal vs. meta de ${target.kcal} kcal. Verifique se o superávit é intencional.`,
      });
    }

    if (dayType === 'high' && target.carbs > 0 && dayTotals.carbs < target.carbs * 0.75) {
      alerts.push({
        id: 'high_day_low_carbs',
        severity: 'warning',
        title: 'Dia HIGH com carboidratos abaixo do alvo de Refeed',
        detail: `Atual ${dayTotals.carbs}g vs. meta High Carb de ${target.carbs}g.`,
      });
    }
    if (dayType === 'low' && target.carbs > 0 && dayTotals.carbs > target.carbs * 1.3) {
      alerts.push({
        id: 'low_day_high_carbs',
        severity: 'warning',
        title: 'Dia LOW excedendo carboidratos planejados',
        detail: `Atual ${dayTotals.carbs}g vs. limite Low Carb de ${target.carbs}g.`,
      });
    }
  }

  if (alerts.length === 0) {
    alerts.push({
      id: 'balanced',
      severity: 'ok',
      title: 'Prescrição alinhada à meta',
      detail: target?.kcal
        ? `Dentro da faixa ideal para a meta de ${target.kcal} kcal/dia.`
        : 'Distribuição equilibrada de macronutrientes.',
    });
  }

  return alerts;
};

// --- Ready Diet Template Filtering & Calorie Tier Scaling ---

export const templateMatchesRestrictions = (
  tpl: ReadyDietPlanTemplate,
  selectedRestrictions: DietaryRestrictionTag[],
  customFoods: FoodItem[] = []
): boolean => {
  if (selectedRestrictions.length === 0) return true;
  if (tpl.restrictionTags && tpl.restrictionTags.length > 0) {
    if (selectedRestrictions.every((r) => tpl.restrictionTags!.includes(r))) {
      return true;
    }
  }
  const catalog = getMergedFoodCatalog(customFoods);
  const byId = new Map(catalog.map((f) => [f.id, f]));
  const items = Object.values(tpl.weeklyMeals || {})
    .flat()
    .flatMap((slot) => slot.items || []);
  if (items.length === 0) return false;
  return items.every((it) => {
    const dbFood = byId.get(it.foodId) || findFoodById(it.foodId);
    if (!dbFood) return false;
    const tags = new Set(dbFood.restrictionTags || []);
    return selectedRestrictions.every((r) => tags.has(r));
  });
};

export const estimateTemplateAverageCalories = (tpl: ReadyDietPlanTemplate): number => {
  if (tpl.baseCalories && tpl.baseCalories > 0) return tpl.baseCalories;
  const days = DIET_DAY_ORDER.map((d) => tpl.weeklyMeals?.[d] || []);
  const dayKcals = days
    .map((slots) => sumMealItems(slots.flatMap((s) => s.items || [])).kcal)
    .filter((k) => k > 0);
  if (dayKcals.length === 0) return 2000;
  return Math.round(dayKcals.reduce((a, b) => a + b, 0) / dayKcals.length);
};

export const scaleTemplateWeeklyMealsByCalories = (
  tpl: ReadyDietPlanTemplate,
  targetCalories: number
): Record<DietDayKey, PrescribedMealSlot[]> => {
  const baseKcal = Math.max(800, estimateTemplateAverageCalories(tpl));
  const factor = Math.max(0.55, Math.min(2.2, targetCalories / baseKcal));
  const out = {} as Record<DietDayKey, PrescribedMealSlot[]>;
  DIET_DAY_ORDER.forEach((day) => {
    const source = tpl.weeklyMeals?.[day] || [];
    out[day] =
      Math.abs(factor - 1) <= 0.04
        ? clonePrescribedMeals(source)
        : scalePrescribedMeals(source, factor);
  });
  return out;
};

// --- Versioning & Audit Trail Helpers ---

export const createDietVersionSnapshot = (
  plan: StudentDietPlan,
  note?: string
): DietPlanVersion => {
  const nextVersionNum = (plan.versions?.reduce((max, v) => Math.max(max, v.version), 0) || 0) + 1;
  return {
    version: nextVersionNum,
    label: `v${nextVersionNum}`,
    savedAt: new Date().toISOString(),
    published: Boolean(plan.published),
    note: note?.trim() || undefined,
    snapshot: {
      title: plan.title,
      scope: plan.scope,
      customScopeLabel: plan.customScopeLabel,
      cycleWeeks: plan.cycleWeeks,
      generalNotes: plan.generalNotes,
      meals: clonePrescribedMeals(plan.meals || []),
      weeklyMeals: plan.weeklyMeals
        ? DIET_DAY_ORDER.reduce((acc, d) => {
            if (plan.weeklyMeals?.[d]) acc[d] = clonePrescribedMeals(plan.weeklyMeals[d]!);
            return acc;
          }, {} as Partial<Record<DietDayKey, PrescribedMealSlot[]>>)
        : undefined,
      dayNotes: plan.dayNotes ? { ...plan.dayNotes } : undefined,
      carbCycle: plan.carbCycle ? JSON.parse(JSON.stringify(plan.carbCycle)) : undefined,
    },
  };
};

export const createDietAuditEntry = (
  action: string,
  summary: string,
  versionNumber?: number
): DietAuditEntry => ({
  id: `audit_${uid()}`,
  at: new Date().toISOString(),
  actorRole: 'c',
  action,
  summary,
  versionNumber,
});
