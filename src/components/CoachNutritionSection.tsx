import React, { useEffect, useMemo, useState } from 'react';
import {
  DietDayKey,
  DietPlanScope,
  DietWeekPlan,
  MealFoodItem,
  MealPeriod,
  MealReminderSlot,
  PrescribedMealOption,
  PrescribedMealSlot,
  PresetMealCategory,
  PresetMealTemplate,
  Student,
  StudentDietPlan,
  TeamStore,
} from '../types';
import { formatDateBR, iso, uid } from '../utils/calc';
import { updateStudentInStore } from '../utils/storage';
import {
  DIET_DAY_META,
  DIET_DAY_ORDER,
  DIET_PLAN_SCOPE_META,
  DIET_PLAN_SCOPE_ORDER,
  MEAL_PERIOD_META,
  MEAL_PERIOD_ORDER,
  buildMultiWeekPlansFromPlan,
  buildPlannedMealTimesFromDietPlan,
  buildWeeklyMealsFromPlan,
  cloneMealFoodItems,
  clonePrescribedMeals,
  computeDefaultEndDateForScope,
  getCoachPlannedMealTimes,
  getDietDayKeyFromDateISO,
  getDietScopeBadgeLabel,
  getEffectiveCycleWeeksCount,
  getLocalDateISO,
  isValidHHmm,
  suggestDefaultFiberGoal,
  sumMealItems,
  summarizeDayMeals,
  summarizeNutritionRange,
  summarizeWeeklyDietPlan,
} from '../utils/nutrition';
import { exportNutritionReportPDF } from '../utils/pdf';
import { appConfirm, appToast } from './AppDialogHost';
import { FoodPickerModal } from './FoodPickerModal';
import { MealMonitor } from './MealMonitor';
import { PresetMealCatalogModal } from './PresetMealCatalogModal';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bell,
  BellOff,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileDown,
  FileText,
  Layers,
  Loader2,
  Plus,
  Send,
  Trash2,
  Utensils,
} from 'lucide-react';

interface CoachNutritionSectionProps {
  store: TeamStore;
  onUpdateStore?: (newStore: TeamStore) => void;
}

export const CoachNutritionSection: React.FC<CoachNutritionSectionProps> = ({
  store,
  onUpdateStore,
}) => {
  const students = store.students || [];
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    () => students[0]?.id || ''
  );
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateISO());
  const [expandedMealIds, setExpandedMealIds] = useState<Record<string, boolean>>({});
  const [editingGoal, setEditingGoal] = useState(false);
  const [isExportingPDF, setIsExportingPDF] = useState(false);
  const [coachSectionTab, setCoachSectionTab] = useState<
    'montar_dieta' | 'preview_aluno' | 'acompanhamento'
  >('montar_dieta');

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentId) || students[0] || null,
    [students, selectedStudentId]
  );

  useEffect(() => {
    if (!selectedStudent && students[0]) {
      setSelectedStudentId(students[0].id);
    }
  }, [selectedStudent, students]);

  // Draft target form state
  const [draftCalories, setDraftCalories] = useState<string>('2200');
  const [draftProtein, setDraftProtein] = useState<string>('160');
  const [draftCarbs, setDraftCarbs] = useState<string>('230');
  const [draftFat, setDraftFat] = useState<string>('65');
  const [draftFiber, setDraftFiber] = useState<string>('30');
  const [draftCoachNote, setDraftCoachNote] = useState<string>('');
  const [draftPlannedMeals, setDraftPlannedMeals] = useState<MealReminderSlot[]>([]);

  // Draft prescribed diet builder state (diário, semanal, quinzenal, mensal, personalizado)
  const [activeDietDay, setActiveDietDay] = useState<DietDayKey>(() =>
    getDietDayKeyFromDateISO(getLocalDateISO())
  );
  const [draftDietScope, setDraftDietScope] = useState<DietPlanScope>('semanal');
  const [draftCustomScopeLabel, setDraftCustomScopeLabel] = useState<string>('');
  const [draftCycleWeeks, setDraftCycleWeeks] = useState<number>(1);
  const [draftStartDate, setDraftStartDate] = useState<string>('');
  const [draftEndDate, setDraftEndDate] = useState<string>('');
  const [activeCycleWeek, setActiveCycleWeek] = useState<number>(0);
  const [draftDietTitle, setDraftDietTitle] = useState<string>('Plano Alimentar Semanal');
  const [draftDietNotes, setDraftDietNotes] = useState<string>('');
  const [draftMultiWeekPlans, setDraftMultiWeekPlans] = useState<
    Record<
      number,
      {
        label?: string;
        weeklyMeals: Record<DietDayKey, PrescribedMealSlot[]>;
        dayNotes: Partial<Record<DietDayKey, string>>;
      }
    >
  >(() => buildMultiWeekPlansFromPlan(null, 1));
  const [syncScheduleOnPublish, setSyncScheduleOnPublish] = useState<boolean>(true);
  const [syncMacrosOnPublish, setSyncMacrosOnPublish] = useState<boolean>(false);
  const [copySourceStudentId, setCopySourceStudentId] = useState<string>('');
  const [copySourceDay, setCopySourceDay] = useState<string>('');
  const [foodPickerState, setFoodPickerState] = useState<{
    open: boolean;
    mealId: string;
    optionId?: string | null;
    mealTitle: string;
    editingItem?: MealFoodItem | null;
  }>({
    open: false,
    mealId: '',
    optionId: null,
    mealTitle: '',
    editingItem: null,
  });

  const [presetCatalogState, setPresetCatalogState] = useState<{
    open: boolean;
    mealId?: string;
    optionId?: string | null;
    mealTitle?: string;
    optionLabel?: string;
    defaultCategory: PresetMealCategory | 'all';
  }>({
    open: false,
    defaultCategory: 'all',
  });

  useEffect(() => {
    if (!selectedStudent) return;
    const g = selectedStudent.macroGoal;
    setDraftCalories(String(g?.calories ?? 2200));
    setDraftProtein(String(g?.proteinG ?? 160));
    setDraftCarbs(String(g?.carbsG ?? 230));
    setDraftFat(String(g?.fatG ?? 65));
    setDraftFiber(String(g?.fiberG ?? suggestDefaultFiberGoal(g?.calories ?? 2200)));
    setDraftCoachNote(g?.coachNote || '');
    setDraftPlannedMeals(getCoachPlannedMealTimes(selectedStudent));
    setEditingGoal(false);
    setExpandedMealIds({});
  }, [selectedStudent?.id, selectedStudent?.macroGoal?.coachUpdatedAt, selectedStudent?.macroGoal?.updatedAt]);

  useEffect(() => {
    if (!selectedStudent) return;
    const dp = selectedStudent.dietPlan;
    const scope: DietPlanScope = dp?.scope || 'semanal';
    const weeksCount = getEffectiveCycleWeeksCount(scope, dp?.cycleWeeks);
    setDraftDietScope(scope);
    setDraftCustomScopeLabel(dp?.customScopeLabel || '');
    setDraftCycleWeeks(weeksCount);
    setDraftStartDate(dp?.startDate || '');
    setDraftEndDate(dp?.endDate || '');
    setActiveCycleWeek(0);
    setDraftDietTitle(dp?.title || DIET_PLAN_SCOPE_META[scope].defaultTitle);
    setDraftDietNotes(dp?.generalNotes || '');
    setDraftMultiWeekPlans(buildMultiWeekPlansFromPlan(dp, weeksCount));
    setSyncMacrosOnPublish(!selectedStudent.macroGoal);
    setCopySourceStudentId('');
    setCopySourceDay('');
  }, [selectedStudent?.id, selectedStudent?.dietPlan?.updatedAt]);

  // Configurable 2-day inactivity alert across team
  const mealInactivityAlerts = useMemo(() => {
    return students
      .filter((s) => s.nutritionAlertEnabled !== false)
      .map((s) => {
        const range = summarizeNutritionRange(s, 7);
        return {
          student: s,
          daysWithoutLogs: range.daysWithoutLogs,
          lastLogDate: range.lastLogDate,
        };
      })
      .filter((item) => (item.student.mealLogs?.length || 0) > 0 && item.daysWithoutLogs >= 2);
  }, [students]);

  const weeklySummary = useMemo(
    () => (selectedStudent ? summarizeNutritionRange(selectedStudent, 7) : null),
    [selectedStudent]
  );

  const selectedDaySummary = useMemo(
    () => (selectedStudent ? summarizeDayMeals(selectedStudent.mealLogs, selectedDate) : null),
    [selectedStudent, selectedDate]
  );

  if (students.length === 0 || !selectedStudent || !weeklySummary || !selectedDaySummary) {
    return null;
  }

  const handleToggleAlertSetting = (student: Student) => {
    const nextVal = student.nutritionAlertEnabled === false;
    const committed = updateStudentInStore(
      student.id,
      (s) => {
        s.nutritionAlertEnabled = nextVal;
      },
      { immediate: true }
    );
    if (committed) onUpdateStore?.(committed);
    appToast(
      nextVal
        ? `Alerta de 2 dias sem registro ativado para ${student.name}.`
        : `Alerta de inatividade alimentar desativado para ${student.name}.`,
      'info'
    );
  };

  const handleSaveCoachGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const calories = Math.max(800, Math.round(Number(draftCalories) || 0));
    const proteinG = Math.max(0, Math.round(Number(draftProtein) || 0));
    const carbsG = Math.max(0, Math.round(Number(draftCarbs) || 0));
    const fatG = Math.max(0, Math.round(Number(draftFat) || 0));
    const fiberG = Math.max(0, Math.round(Number(draftFiber) || 0));
    const coachNote = draftCoachNote.trim();
    const nowIso = new Date().toISOString();
    const todayStr = iso(new Date());

    const cleanPlannedMeals: MealReminderSlot[] = draftPlannedMeals
      .map((slot) => ({
        id: slot.id || `meal_${uid()}`,
        period: slot.period || 'lanches',
        label: (slot.label || MEAL_PERIOD_META[slot.period || 'lanches'].label).trim(),
        time: isValidHHmm(slot.time || '') ? slot.time.trim() : '12:00',
        enabled: true,
      }))
      .sort((a, b) => a.time.localeCompare(b.time));

    const committed = updateStudentInStore(
      selectedStudent.id,
      (s) => {
        const prev = s.macroGoal;
        s.macroGoal = {
          bw: prev?.bw || s.bw || 75,
          activityLevel: prev?.activityLevel || 'moderado',
          objective: prev?.objective || 'manutencao',
          calories,
          proteinG,
          carbsG,
          fatG,
          fiberG,
          coachNote: coachNote || undefined,
          plannedMealTimes: cleanPlannedMeals,
          updatedBy: 'coach',
          coachUpdatedAt: nowIso,
          updatedAt: todayStr,
        };
      },
      { immediate: true }
    );

    if (committed) onUpdateStore?.(committed);
    setEditingGoal(false);
    appToast(`Meta nutricional de ${selectedStudent.name} atualizada e sincronizada!`, 'success');
  };

  const handleExportCSV = () => {
    const headers = [
      'Data',
      'Aluno',
      'Kcal Consumidas',
      'Meta Kcal',
      'Proteina (g)',
      'Carboidrato (g)',
      'Gordura (g)',
      'Fibras (g)',
      'Refeicoes',
      'Status Adesao',
    ];
    const rows = weeklySummary.dailyList.map((d) => [
      d.date,
      `"${selectedStudent.name.replace(/"/g, '""')}"`,
      d.totals.kcal,
      d.goalCalories ?? '',
      d.totals.protein,
      d.totals.carbs,
      d.totals.fat,
      d.totals.fiber,
      d.mealsCount,
      d.adherenceStatus === 'met'
        ? 'Na meta'
        : d.adherenceStatus === 'over'
        ? 'Acima'
        : d.adherenceStatus === 'under'
        ? 'Abaixo'
        : d.adherenceStatus === 'no_goal'
        ? 'Registrado'
        : 'Sem registro',
    ]);

    const csv = '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `nutricao_${selectedStudent.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_7d.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    appToast('Relatório CSV exportado!', 'success');
  };

  const handleExportPDF = async () => {
    if (isExportingPDF) return;
    setIsExportingPDF(true);
    try {
      const res = await exportNutritionReportPDF(store, selectedStudent, 7);
      if (res.method !== 'cancelled') {
        appToast('Relatório nutricional em PDF gerado!', 'success');
      }
    } catch {
      appToast('Erro ao gerar PDF nutricional.', 'error');
    } finally {
      setIsExportingPDF(false);
    }
  };

  const nonEmptyMeals = selectedDaySummary.meals.filter((m) => (m.items || []).length > 0);
  const currentGoal = selectedStudent.macroGoal;
  const fiberTarget = currentGoal
    ? currentGoal.fiberG ?? suggestDefaultFiberGoal(currentGoal.calories)
    : null;

  const effectiveWeeksCount = getEffectiveCycleWeeksCount(draftDietScope, draftCycleWeeks);
  const safeActiveCycleWeek = Math.min(activeCycleWeek, effectiveWeeksCount - 1);
  const currentCyclePlan = draftMultiWeekPlans[safeActiveCycleWeek] || {
    label: `Semana ${safeActiveCycleWeek + 1}`,
    weeklyMeals: buildWeeklyMealsFromPlan(null),
    dayNotes: {},
  };
  const draftWeeklyMeals = currentCyclePlan.weeklyMeals;
  const draftDayNotes = currentCyclePlan.dayNotes;
  const draftDietMeals = draftWeeklyMeals[activeDietDay] || [];

  const setDraftWeeklyMeals = (
    updater: (
      prev: Record<DietDayKey, PrescribedMealSlot[]>
    ) => Record<DietDayKey, PrescribedMealSlot[]>
  ) => {
    setDraftMultiWeekPlans((prev) => {
      const curr = prev[safeActiveCycleWeek] || {
        label: `Semana ${safeActiveCycleWeek + 1}`,
        weeklyMeals: buildWeeklyMealsFromPlan(null),
        dayNotes: {},
      };
      return {
        ...prev,
        [safeActiveCycleWeek]: {
          ...curr,
          weeklyMeals: updater(curr.weeklyMeals),
        },
      };
    });
  };

  const setDraftDayNotes = (
    updater: (prev: Partial<Record<DietDayKey, string>>) => Partial<Record<DietDayKey, string>>
  ) => {
    setDraftMultiWeekPlans((prev) => {
      const curr = prev[safeActiveCycleWeek] || {
        label: `Semana ${safeActiveCycleWeek + 1}`,
        weeklyMeals: buildWeeklyMealsFromPlan(null),
        dayNotes: {},
      };
      return {
        ...prev,
        [safeActiveCycleWeek]: {
          ...curr,
          dayNotes: updater(curr.dayNotes),
        },
      };
    });
  };

  const updateActiveDayMeals = (
    updater: (prevDayMeals: PrescribedMealSlot[]) => PrescribedMealSlot[]
  ) => {
    setDraftWeeklyMeals((prev) => ({
      ...prev,
      [activeDietDay]: updater(prev[activeDietDay] || []),
    }));
  };

  const weeklyDietSummary = useMemo(
    () =>
      summarizeWeeklyDietPlan(
        selectedStudent.dietPlan,
        draftWeeklyMeals,
        safeActiveCycleWeek
      ),
    [selectedStudent.dietPlan, draftWeeklyMeals, safeActiveCycleWeek]
  );

  const activeDayTotals = weeklyDietSummary.perDay[activeDietDay];

  const otherStudentsWithDiet = useMemo(
    () =>
      students.filter((s) => {
        if (s.id === selectedStudent.id || !s.dietPlan) return false;
        const summary = summarizeWeeklyDietPlan(s.dietPlan);
        return summary.configuredDaysCount > 0;
      }),
    [students, selectedStudent.id]
  );

  const handleAddPrescribedMeal = (
    period: MealPeriod,
    title: string,
    defaultTime: string
  ) => {
    updateActiveDayMeals((prev) => [
      ...prev,
      {
        id: `diet_${uid()}`,
        period,
        title,
        time: defaultTime,
        items: [],
      },
    ]);
  };

  const handleMovePrescribedMeal = (index: number, direction: -1 | 1) => {
    const nextIdx = index + direction;
    if (nextIdx < 0 || nextIdx >= draftDietMeals.length) return;
    updateActiveDayMeals((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  };

  const handleRemovePrescribedMeal = async (meal: PrescribedMealSlot) => {
    if ((meal.items || []).length > 0) {
      const ok = await appConfirm(
        `Remover a refeição "${meal.title}" com ${meal.items.length} alimento(s) de ${DIET_DAY_META[activeDietDay].label}?`,
        { title: 'Remover Refeição', confirmLabel: 'Remover', danger: true }
      );
      if (!ok) return;
    }
    updateActiveDayMeals((prev) => prev.filter((m) => m.id !== meal.id));
  };

  const mapPeriodToPresetCategory = (period: MealPeriod): PresetMealCategory => {
    if (period === 'cafe') return 'cafe';
    if (period === 'almoco' || period === 'jantar') return 'almoco_jantar';
    return 'lanches_pre';
  };

  const handleConfirmFoodForDiet = (item: MealFoodItem) => {
    updateActiveDayMeals((prev) =>
      prev.map((meal) => {
        if (meal.id !== foodPickerState.mealId) return meal;
        if (foodPickerState.optionId) {
          const nextOptions = (meal.options || []).map((opt) => {
            if (opt.id !== foodPickerState.optionId) return opt;
            const existingIdx = (opt.items || []).findIndex((it) => it.id === item.id);
            const nextItems = [...(opt.items || [])];
            if (existingIdx >= 0) nextItems[existingIdx] = item;
            else nextItems.push(item);
            return { ...opt, items: nextItems };
          });
          return { ...meal, options: nextOptions };
        }
        const existingIdx = (meal.items || []).findIndex((it) => it.id === item.id);
        const nextItems = [...(meal.items || [])];
        if (existingIdx >= 0) {
          nextItems[existingIdx] = item;
        } else {
          nextItems.push(item);
        }
        return { ...meal, items: nextItems };
      })
    );
    setFoodPickerState({
      open: false,
      mealId: '',
      optionId: null,
      mealTitle: '',
      editingItem: null,
    });
  };

  const handleRemoveFoodFromDietMeal = (
    mealId: string,
    itemId: string,
    optionId?: string
  ) => {
    updateActiveDayMeals((prev) =>
      prev.map((meal) => {
        if (meal.id !== mealId) return meal;
        if (optionId) {
          return {
            ...meal,
            options: (meal.options || []).map((opt) =>
              opt.id === optionId
                ? { ...opt, items: (opt.items || []).filter((it) => it.id !== itemId) }
                : opt
            ),
          };
        }
        return { ...meal, items: (meal.items || []).filter((it) => it.id !== itemId) };
      })
    );
  };

  const handleAddMealOption = (mealId: string) => {
    updateActiveDayMeals((prev) =>
      prev.map((meal) => {
        if (meal.id !== mealId) return meal;
        const currentOptions = meal.options || [];
        const nextNum = currentOptions.length + 2;
        const newOpt: PrescribedMealOption = {
          id: `opt_${uid()}`,
          label: `Opção ${nextNum}`,
          items: [],
        };
        return { ...meal, options: [...currentOptions, newOpt] };
      })
    );
  };

  const handleRemoveMealOption = (mealId: string, optionId: string) => {
    updateActiveDayMeals((prev) =>
      prev.map((meal) => {
        if (meal.id !== mealId) return meal;
        return {
          ...meal,
          options: (meal.options || []).filter((opt) => opt.id !== optionId),
        };
      })
    );
  };

  const handleApplyPresetTemplate = (
    template: PresetMealTemplate,
    mode: 'replace' | 'new_option' | 'new_meal'
  ) => {
    const clonedItems = cloneMealFoodItems(template.items);

    if (mode === 'new_meal' || !presetCatalogState.mealId) {
      updateActiveDayMeals((prev) => [
        ...prev,
        {
          id: `diet_${uid()}`,
          period: template.period,
          title: template.title,
          time: template.defaultTime,
          items: clonedItems,
          substitutions: template.substitutions,
          notes: template.notes,
        },
      ]);
      setPresetCatalogState((prev) => ({ ...prev, open: false }));
      appToast(`Refeição "${template.title}" adicionada ao cardápio!`, 'success');
      return;
    }

    const targetMealId = presetCatalogState.mealId;
    const targetOptionId = presetCatalogState.optionId;

    updateActiveDayMeals((prev) =>
      prev.map((meal) => {
        if (meal.id !== targetMealId) return meal;

        if (mode === 'new_option') {
          const currentOptions = meal.options || [];
          const nextNum = currentOptions.length + 2;
          const newOption: PrescribedMealOption = {
            id: `opt_${uid()}`,
            label: `Opção ${nextNum} · ${template.title}`,
            items: clonedItems,
            notes: template.notes,
          };
          return { ...meal, options: [...currentOptions, newOption] };
        }

        if (targetOptionId) {
          return {
            ...meal,
            options: (meal.options || []).map((opt, idx) =>
              opt.id === targetOptionId
                ? {
                    ...opt,
                    label:
                      /^Opção \d+$/i.test(opt.label.trim()) || !opt.label.trim()
                        ? `Opção ${idx + 2} · ${template.title}`
                        : opt.label,
                    items: clonedItems,
                    notes: opt.notes || template.notes,
                  }
                : opt
            ),
          };
        }

        return {
          ...meal,
          items: clonedItems,
          substitutions: meal.substitutions || template.substitutions,
          notes: meal.notes || template.notes,
        };
      })
    );

    setPresetCatalogState((prev) => ({ ...prev, open: false }));
    appToast(
      mode === 'new_option'
        ? `"${template.title}" adicionada como nova opção para o aluno!`
        : `Cardápio "${template.title}" aplicado na refeição!`,
      'success'
    );
  };

  const handleReplicateActiveDayTo = (targetDays: DietDayKey[], label: string) => {
    const sourceMeals = draftWeeklyMeals[activeDietDay] || [];
    const sourceNote = draftDayNotes[activeDietDay] || '';
    setDraftWeeklyMeals((prev) => {
      const next = { ...prev };
      targetDays.forEach((d) => {
        if (d !== activeDietDay) {
          next[d] = clonePrescribedMeals(sourceMeals);
        }
      });
      return next;
    });
    if (sourceNote) {
      setDraftDayNotes((prev) => {
        const next = { ...prev };
        targetDays.forEach((d) => {
          if (d !== activeDietDay && !next[d]) {
            next[d] = sourceNote;
          }
        });
        return next;
      });
    }
    appToast(
      `Cardápio de ${DIET_DAY_META[activeDietDay].shortLabel} replicado para ${label}!`,
      'success'
    );
  };

  const handleCopyDayIntoActive = (sourceDayKey: DietDayKey) => {
    if (!sourceDayKey || sourceDayKey === activeDietDay) return;
    const sourceMeals = draftWeeklyMeals[sourceDayKey] || [];
    updateActiveDayMeals(() => clonePrescribedMeals(sourceMeals));
    if (draftDayNotes[sourceDayKey]) {
      setDraftDayNotes((prev) => ({
        ...prev,
        [activeDietDay]: draftDayNotes[sourceDayKey],
      }));
    }
    setCopySourceDay('');
    appToast(
      `Refeições de ${DIET_DAY_META[sourceDayKey].label} copiadas para ${DIET_DAY_META[activeDietDay].label}.`,
      'info'
    );
  };

  const handleCopyDietFromStudent = async () => {
    if (!copySourceStudentId) return;
    const sourceStudent = students.find((s) => s.id === copySourceStudentId);
    if (!sourceStudent?.dietPlan) return;

    const hasExistingFoods = DIET_DAY_ORDER.some((d) =>
      (draftWeeklyMeals[d] || []).some((m) => (m.items || []).length > 0)
    );
    if (hasExistingFoods) {
      const ok = await appConfirm(
        `Substituir a dieta semanal atual em edição pela dieta de ${sourceStudent.name}?`,
        { title: 'Copiar Dieta Semanal', confirmLabel: 'Substituir' }
      );
      if (!ok) return;
    }

    const nextScope: DietPlanScope = sourceStudent.dietPlan.scope || 'semanal';
    const nextWeeks = getEffectiveCycleWeeksCount(nextScope, sourceStudent.dietPlan.cycleWeeks);
    setDraftDietScope(nextScope);
    setDraftCustomScopeLabel(sourceStudent.dietPlan.customScopeLabel || '');
    setDraftCycleWeeks(nextWeeks);
    setDraftStartDate(sourceStudent.dietPlan.startDate || '');
    setDraftEndDate(sourceStudent.dietPlan.endDate || '');
    setActiveCycleWeek(0);
    setDraftDietTitle(sourceStudent.dietPlan.title || `Plano baseado em ${sourceStudent.name}`);
    setDraftDietNotes(sourceStudent.dietPlan.generalNotes || '');
    setDraftMultiWeekPlans(buildMultiWeekPlansFromPlan(sourceStudent.dietPlan, nextWeeks));
    appToast(`Dieta copiada de ${sourceStudent.name}. Revise e poste!`, 'info');
  };

  const handleChangeScope = (nextScope: DietPlanScope, customWeeksOverride?: number) => {
    const nextWeeks = getEffectiveCycleWeeksCount(
      nextScope,
      customWeeksOverride ?? draftCycleWeeks
    );
    const defaultTitles = new Set(
      DIET_PLAN_SCOPE_ORDER.map((k) => DIET_PLAN_SCOPE_META[k].defaultTitle)
    );
    if (!draftDietTitle.trim() || defaultTitles.has(draftDietTitle.trim())) {
      setDraftDietTitle(DIET_PLAN_SCOPE_META[nextScope].defaultTitle);
    }

    setDraftDietScope(nextScope);
    setDraftCycleWeeks(nextWeeks);
    setActiveCycleWeek((prev) => Math.min(prev, nextWeeks - 1));

    if (draftStartDate) {
      setDraftEndDate(computeDefaultEndDateForScope(draftStartDate, nextScope, nextWeeks));
    }

    setDraftMultiWeekPlans((prev) => {
      const next = { ...prev };
      const week0 = next[0] || {
        label: 'Semana 1',
        weeklyMeals: buildWeeklyMealsFromPlan(null),
        dayNotes: {},
      };
      for (let w = 0; w < nextWeeks; w += 1) {
        if (!next[w]) {
          const clonedMeals = {} as Record<DietDayKey, PrescribedMealSlot[]>;
          DIET_DAY_ORDER.forEach((d) => {
            clonedMeals[d] = clonePrescribedMeals(week0.weeklyMeals[d] || []);
          });
          next[w] = {
            label: `Semana ${w + 1}`,
            weeklyMeals: clonedMeals,
            dayNotes: {},
          };
        }
      }
      return next;
    });
  };

  const handleReplicateActiveCycleWeekToAll = () => {
    const sourceWeek = draftMultiWeekPlans[safeActiveCycleWeek];
    if (!sourceWeek) return;
    setDraftMultiWeekPlans((prev) => {
      const next = { ...prev };
      for (let w = 0; w < effectiveWeeksCount; w += 1) {
        if (w === safeActiveCycleWeek) continue;
        const clonedMeals = {} as Record<DietDayKey, PrescribedMealSlot[]>;
        DIET_DAY_ORDER.forEach((d) => {
          clonedMeals[d] = clonePrescribedMeals(sourceWeek.weeklyMeals[d] || []);
        });
        next[w] = {
          label: prev[w]?.label || `Semana ${w + 1}`,
          weeklyMeals: clonedMeals,
          dayNotes: { ...sourceWeek.dayNotes },
        };
      }
      return next;
    });
    appToast(
      `Semana ${safeActiveCycleWeek + 1} replicada para todas as ${effectiveWeeksCount} semanas do ciclo!`,
      'success'
    );
  };

  const handleSaveDietPlan = (publishMode: 'publish' | 'draft' | 'unpublish') => {
    const sanitizeWeekMeals = (
      rawWeekMeals: Partial<Record<DietDayKey, PrescribedMealSlot[]>>
    ) => {
      const clean = {} as Record<DietDayKey, PrescribedMealSlot[]>;
      DIET_DAY_ORDER.forEach((dayKey) => {
        const daySlots = rawWeekMeals[dayKey] || [];
        clean[dayKey] = daySlots.map((m) => {
          const cleanOptions = (m.options || [])
            .map((opt, idx) => ({
              id: opt.id || `opt_${uid()}`,
              label: (opt.label || `Opção ${idx + 2}`).trim(),
              items: (opt.items || []).map((it) => ({ ...it })),
              notes: opt.notes?.trim() || undefined,
            }))
            .filter(
              (opt) => opt.items.length > 0 || Boolean(opt.notes) || opt.label.trim() !== ''
            );

          return {
            id: m.id || `diet_${uid()}`,
            period: m.period || 'extra',
            title: (m.title || MEAL_PERIOD_META[m.period || 'extra'].label).trim(),
            time: isValidHHmm(m.time || '')
              ? m.time.trim()
              : MEAL_PERIOD_META[m.period || 'extra'].defaultTime,
            items: (m.items || []).map((it) => ({ ...it })),
            options: cleanOptions.length > 0 ? cleanOptions : undefined,
            notes: m.notes?.trim() || undefined,
            substitutions: m.substitutions?.trim() || undefined,
          };
        });
      });
      return clean;
    };

    const sanitizeDayNotes = (rawNotes: Partial<Record<DietDayKey, string>>) => {
      const clean: Partial<Record<DietDayKey, string>> = {};
      DIET_DAY_ORDER.forEach((dayKey) => {
        const txt = rawNotes[dayKey]?.trim();
        if (txt) clean[dayKey] = txt;
      });
      return clean;
    };

    const cleanMultiWeekPlans: Record<number, DietWeekPlan> = {};
    for (let w = 0; w < effectiveWeeksCount; w += 1) {
      const weekDraft = draftMultiWeekPlans[w] || draftMultiWeekPlans[0];
      let weekMeals = sanitizeWeekMeals(weekDraft?.weeklyMeals || {});
      let weekNotes = sanitizeDayNotes(weekDraft?.dayNotes || {});

      // In 'diario' mode, keep all 7 days synced to activeDietDay so every day matches the daily protocol
      if (draftDietScope === 'diario' && w === 0) {
        const dailySlots = weekMeals[activeDietDay] || [];
        const dailyNote = weekNotes[activeDietDay];
        const syncedMeals = {} as Record<DietDayKey, PrescribedMealSlot[]>;
        const syncedNotes: Partial<Record<DietDayKey, string>> = {};
        DIET_DAY_ORDER.forEach((d) => {
          syncedMeals[d] = clonePrescribedMeals(dailySlots);
          if (dailyNote) syncedNotes[d] = dailyNote;
        });
        weekMeals = syncedMeals;
        weekNotes = syncedNotes;
      }

      cleanMultiWeekPlans[w] = {
        label: weekDraft?.label?.trim() || `Semana ${w + 1}`,
        weeklyMeals: weekMeals,
        dayNotes: Object.keys(weekNotes).length > 0 ? weekNotes : undefined,
      };
    }

    const cleanWeeklyMeals = cleanMultiWeekPlans[0].weeklyMeals as Record<
      DietDayKey,
      PrescribedMealSlot[]
    >;
    const cleanDayNotes = cleanMultiWeekPlans[0].dayNotes || {};

    const hasAnyFoodInCycle = Object.values(cleanMultiWeekPlans).some((wk) =>
      DIET_DAY_ORDER.some((d) =>
        (wk.weeklyMeals[d] || []).some(
          (m) =>
            m.items.length > 0 || (m.options || []).some((opt) => (opt.items || []).length > 0)
        )
      )
    );
    if (publishMode === 'publish' && !hasAnyFoodInCycle) {
      appToast(
        'Adicione pelo menos 1 alimento antes de postar a dieta.',
        'error'
      );
      return;
    }

    const fallbackDay =
      DIET_DAY_ORDER.find((d) => (cleanWeeklyMeals[d] || []).some((m) => m.items.length > 0)) ||
      activeDietDay;
    const baseMeals = clonePrescribedMeals(cleanWeeklyMeals[fallbackDay] || []);

    const nowIso = new Date().toISOString();
    const todayStr = iso(new Date());
    const nextPublished =
      publishMode === 'publish'
        ? true
        : publishMode === 'unpublish'
        ? false
        : Boolean(selectedStudent.dietPlan?.published);

    const nextDietPlan: StudentDietPlan = {
      title: draftDietTitle.trim() || DIET_PLAN_SCOPE_META[draftDietScope].defaultTitle,
      scope: draftDietScope,
      customScopeLabel:
        draftDietScope === 'personalizado'
          ? draftCustomScopeLabel.trim() || undefined
          : undefined,
      startDate: draftStartDate || undefined,
      endDate: draftEndDate || undefined,
      cycleWeeks: effectiveWeeksCount,
      generalNotes: draftDietNotes.trim() || undefined,
      meals: baseMeals,
      weeklyMeals: cleanWeeklyMeals,
      dayNotes: Object.keys(cleanDayNotes).length > 0 ? cleanDayNotes : undefined,
      multiWeekPlans: effectiveWeeksCount > 1 ? cleanMultiWeekPlans : undefined,
      published: nextPublished,
      publishedAt:
        publishMode === 'publish'
          ? nowIso
          : nextPublished
          ? selectedStudent.dietPlan?.publishedAt || nowIso
          : undefined,
      updatedAt: nowIso,
      updatedBy: 'coach',
    };

    const planWeeklySummary = summarizeWeeklyDietPlan(nextDietPlan, cleanWeeklyMeals, 0);

    const committed = updateStudentInStore(
      selectedStudent.id,
      (s) => {
        s.dietPlan = nextDietPlan;

        if (publishMode === 'publish' && (syncScheduleOnPublish || syncMacrosOnPublish)) {
          const prev = s.macroGoal;
          const nextCalories = syncMacrosOnPublish
            ? Math.max(800, planWeeklySummary.averages.kcal || prev?.calories || 2200)
            : prev?.calories ?? Math.max(800, planWeeklySummary.averages.kcal || 2200);
          const nextProtein = syncMacrosOnPublish
            ? Math.round(planWeeklySummary.averages.protein)
            : prev?.proteinG ?? Math.round(planWeeklySummary.averages.protein);
          const nextCarbs = syncMacrosOnPublish
            ? Math.round(planWeeklySummary.averages.carbs)
            : prev?.carbsG ?? Math.round(planWeeklySummary.averages.carbs);
          const nextFat = syncMacrosOnPublish
            ? Math.round(planWeeklySummary.averages.fat)
            : prev?.fatG ?? Math.round(planWeeklySummary.averages.fat);
          const nextFiber = syncMacrosOnPublish
            ? Math.round(planWeeklySummary.averages.fiber) || suggestDefaultFiberGoal(nextCalories)
            : prev?.fiberG ?? suggestDefaultFiberGoal(nextCalories);

          s.macroGoal = {
            bw: prev?.bw || s.bw || 75,
            activityLevel: prev?.activityLevel || 'moderado',
            objective: prev?.objective || 'manutencao',
            calories: nextCalories,
            proteinG: nextProtein,
            carbsG: nextCarbs,
            fatG: nextFat,
            fiberG: nextFiber,
            coachNote: prev?.coachNote,
            plannedMealTimes: syncScheduleOnPublish
              ? buildPlannedMealTimesFromDietPlan(cleanWeeklyMeals[activeDietDay] || baseMeals)
              : prev?.plannedMealTimes,
            updatedBy: 'coach',
            coachUpdatedAt: nowIso,
            updatedAt: todayStr,
          };
        }
      },
      { immediate: true }
    );

    if (committed) onUpdateStore?.(committed);

    const scopeLabel = getDietScopeBadgeLabel(nextDietPlan);
    if (publishMode === 'publish') {
      appToast(
        `Dieta (${scopeLabel}) postada para ${selectedStudent.name}!`,
        'success'
      );
    } else if (publishMode === 'unpublish') {
      appToast(`Dieta de ${selectedStudent.name} movida para rascunho (oculta do atleta).`, 'info');
    } else {
      appToast(`Rascunho (${scopeLabel}) de ${selectedStudent.name} salvo.`, 'success');
    }
  };

  const publishedDietStudentsCount = useMemo(
    () => students.filter((s) => Boolean(s.dietPlan?.published)).length,
    [students]
  );

  return (
    <section className="card-viking p-5 space-y-5 border-[#d9ac3c]/50">
      {/* Section Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-[#3b1b18]">
        <div className="flex items-center gap-2.5">
          <span className="p-2.5 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40">
            <ClipboardList className="w-5 h-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded-full bg-[#4f120e] border border-[#d9ac3c]/60 text-[10px] font-bold uppercase tracking-wider text-[#d9ac3c]">
                Painel do Treinador · Prescrição
              </span>
              <span className="px-2 py-0.5 rounded-full bg-[#211312] border border-[#3b1b18] text-[10px] font-semibold text-[#ab9a86] tabular-nums">
                {publishedDietStudentsCount}/{students.length} com dieta postada
              </span>
            </div>
            <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] mt-0.5">
              Prescrição de Dieta & Acompanhamento Nutricional
            </h3>
            <p className="text-xs text-[#ab9a86]">
              Monte o cardápio semanal do atleta, visualize exatamente como o aluno vê e acompanhe os registros diários
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCSV}
            className="min-h-[42px] px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#d9ac3c]" />
            <span>CSV (7d)</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportPDF()}
            disabled={isExportingPDF}
            className="min-h-[42px] px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {isExportingPDF ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#d9ac3c]" />
            ) : (
              <FileDown className="w-4 h-4 text-[#d9ac3c]" />
            )}
            <span>PDF (7d)</span>
          </button>
        </div>
      </div>

      {/* Optional 2-day Missing Meal Logs Alert */}
      {mealInactivityAlerts.length > 0 && (
        <div className="p-3.5 rounded-xl bg-[#241212] border border-amber-500/60 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Alunos há 2+ dias sem registrar refeições ({mealInactivityAlerts.length})
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {mealInactivityAlerts.map(({ student: s, daysWithoutLogs, lastLogDate }) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedStudentId(s.id)}
                className="px-3 py-1.5 rounded-lg bg-[#150c0c] border border-amber-500/40 hover:border-[#d9ac3c] text-xs text-[#f2e8d2] cursor-pointer text-left"
              >
                <strong>{s.name}</strong> · {daysWithoutLogs}d sem log
                {lastLogDate ? ` (último: ${formatDateBR(lastLogDate)})` : ''}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Student Selector + Alert Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex-1 min-w-0">
          <label className="text-[11px] font-bold text-[#ab9a86] uppercase tracking-wider block mb-1">
            Selecionar Aluno Vinculado
          </label>
          <select
            value={selectedStudent.id}
            onChange={(e) => setSelectedStudentId(e.target.value)}
            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#160d0d] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm font-bold text-[#f2e8d2] focus:outline-none cursor-pointer"
          >
            {students.map((s) => {
              const dietStatus = s.dietPlan?.published
                ? 'Dieta Postada'
                : s.dietPlan
                ? 'Rascunho'
                : 'Sem dieta';
              return (
                <option key={s.id} value={s.id}>
                  {s.name} · [{dietStatus}]{' '}
                  {s.macroGoal ? `(${s.macroGoal.calories} kcal/dia)` : '(Sem meta)'}
                </option>
              );
            })}
          </select>
        </div>

        <button
          type="button"
          onClick={() => handleToggleAlertSetting(selectedStudent)}
          className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 cursor-pointer self-start sm:self-end ${
            selectedStudent.nutritionAlertEnabled === false
              ? 'bg-[#160d0d] border-[#3b1b18] text-[#ab9a86]'
              : 'bg-[#211510] border-[#d9ac3c]/50 text-[#d9ac3c]'
          }`}
          title="Configurar notificação quando o aluno ficar 2 dias sem registrar refeições"
        >
          {selectedStudent.nutritionAlertEnabled === false ? (
            <>
              <BellOff className="w-4 h-4" />
              <span>Alerta 2d: Desativado</span>
            </>
          ) : (
            <>
              <Bell className="w-4 h-4" />
              <span>Alerta 2d: Ativo</span>
            </>
          )}
        </button>
      </div>

      {/* Mode Tabs: Coach Prescription vs Student Preview vs Tracking */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1.5 rounded-xl bg-[#110909] border border-[#3b1b18]">
        <button
          type="button"
          onClick={() => setCoachSectionTab('montar_dieta')}
          className={`min-h-[44px] px-3 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
            coachSectionTab === 'montar_dieta'
              ? 'bg-[#211512] text-[#d9ac3c] border border-[#d9ac3c]/60 shadow-sm'
              : 'text-[#ab9a86] hover:text-[#f2e8d2]'
          }`}
        >
          <ClipboardList className="w-4 h-4 shrink-0" />
          <span className="truncate">Prescrever Dieta</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
              selectedStudent.dietPlan?.published
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                : 'bg-[#1a1010] text-[#ab9a86] border-[#3b1b18]'
            }`}
          >
            {selectedStudent.dietPlan?.published ? 'Postada' : 'Rascunho'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setCoachSectionTab('preview_aluno')}
          className={`min-h-[44px] px-3 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
            coachSectionTab === 'preview_aluno'
              ? 'bg-[#0e2017] text-[#34d399] border border-[#34d399]/60 shadow-sm'
              : 'text-[#ab9a86] hover:text-[#f2e8d2]'
          }`}
        >
          <Eye className="w-4 h-4 shrink-0" />
          <span className="truncate">Visão do Aluno</span>
        </button>

        <button
          type="button"
          onClick={() => setCoachSectionTab('acompanhamento')}
          className={`min-h-[44px] px-3 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
            coachSectionTab === 'acompanhamento'
              ? 'bg-[#211512] text-[#d9ac3c] border border-[#d9ac3c]/60 shadow-sm'
              : 'text-[#ab9a86] hover:text-[#f2e8d2]'
          }`}
        >
          <Utensils className="w-4 h-4 shrink-0" />
          <span className="truncate">Acompanhamento & Diário</span>
        </button>
      </div>

      {coachSectionTab === 'montar_dieta' ? (
        <div className="space-y-4 animate-fade-in">
          {/* Status + Copy from another student */}
          <div className="p-4 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                    selectedStudent.dietPlan?.published
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/50'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/50'
                  }`}
                >
                  {selectedStudent.dietPlan?.published
                    ? 'Dieta postada e visível para o atleta'
                    : 'Rascunho (ainda não postada para o atleta)'}
                </span>
                {selectedStudent.dietPlan?.publishedAt && (
                  <span className="text-[11px] text-[#ab9a86]">
                    Última postagem:{' '}
                    {new Date(selectedStudent.dietPlan.publishedAt).toLocaleString('pt-BR', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </span>
                )}
              </div>

              {otherStudentsWithDiet.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <select
                    value={copySourceStudentId}
                    onChange={(e) => setCopySourceStudentId(e.target.value)}
                    className="min-h-[38px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] text-xs text-[#f2e8d2] focus:border-[#d9ac3c] focus:outline-none"
                  >
                    <option value="">Copiar dieta de outro atleta...</option>
                    {otherStudentsWithDiet.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({summarizeWeeklyDietPlan(s.dietPlan).averages.kcal} kcal/dia)
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!copySourceStudentId}
                    onClick={() => void handleCopyDietFromStudent()}
                    className="min-h-[38px] px-3 rounded-lg bg-[#211312] border border-[#d9ac3c]/50 hover:border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar</span>
                  </button>
                </div>
              )}
            </div>

            {/* Periodicity / Scope Options: Diário, Semanal, Quinzenal, Mensal, Personalizado */}
            <div className="p-3 rounded-xl bg-[#120a0a] border border-[#3b1b18] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#d9ac3c]">
                  Duração / Periodicidade da Dieta
                </span>
                <span className="text-[11px] text-[#ab9a86]">
                  {DIET_PLAN_SCOPE_META[draftDietScope].description}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {DIET_PLAN_SCOPE_ORDER.map((scopeKey) => {
                  const meta = DIET_PLAN_SCOPE_META[scopeKey];
                  const active = draftDietScope === scopeKey;
                  return (
                    <button
                      key={scopeKey}
                      type="button"
                      onClick={() => handleChangeScope(scopeKey)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                        active
                          ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c] shadow-sm'
                          : 'bg-[#1a1010] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#d9ac3c]/60'
                      }`}
                    >
                      {meta.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
                {draftDietScope === 'personalizado' && (
                  <>
                    <div>
                      <label className="text-[10px] text-[#ab9a86] block mb-1">
                        Nome do Ciclo (ex: Peak Week)
                      </label>
                      <input
                        type="text"
                        value={draftCustomScopeLabel}
                        onChange={(e) => setDraftCustomScopeLabel(e.target.value)}
                        placeholder="Ex: Peak Week, Prep..."
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-[#ab9a86] block mb-1">
                        Semanas no Ciclo (1–12)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={12}
                        value={draftCycleWeeks}
                        onChange={(e) => {
                          const val = Math.min(12, Math.max(1, Number(e.target.value) || 1));
                          handleChangeScope('personalizado', val);
                        }}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] tabular-nums focus:outline-none"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="text-[10px] text-[#ab9a86] block mb-1">
                    Início da Vigência (opcional)
                  </label>
                  <input
                    type="date"
                    value={draftStartDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraftStartDate(val);
                      if (val) {
                        setDraftEndDate(
                          computeDefaultEndDateForScope(val, draftDietScope, effectiveWeeksCount)
                        );
                      }
                    }}
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] tabular-nums focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[10px] text-[#ab9a86] block mb-1">
                    Término Previsto (opcional)
                  </label>
                  <input
                    type="date"
                    value={draftEndDate}
                    onChange={(e) => setDraftEndDate(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] tabular-nums focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-[#ab9a86] block mb-1">
                  Título do Plano ({DIET_PLAN_SCOPE_META[draftDietScope].label})
                </label>
                <input
                  type="text"
                  value={draftDietTitle}
                  onChange={(e) => setDraftDietTitle(e.target.value)}
                  placeholder={`Ex: ${DIET_PLAN_SCOPE_META[draftDietScope].defaultTitle}...`}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm font-semibold text-[#f2e8d2] focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#ab9a86] block mb-1">
                  Orientações Gerais (hidratação, preparo, temperos)
                </label>
                <input
                  type="text"
                  value={draftDietNotes}
                  onChange={(e) => setDraftDietNotes(e.target.value)}
                  placeholder="Ex: Beber 3,5L água/dia, usar azeite na medida prescrita..."
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm text-[#f2e8d2] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Multi-Week Selector when Quinzenal / Mensal / Personalizado (>1 semana) */}
          {effectiveWeeksCount > 1 && (
            <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#d9ac3c]/40 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#d9ac3c] flex items-center gap-1.5">
                  <Calendar className="w-4 h-4" />
                  <span>
                    Semanas do Ciclo ({DIET_PLAN_SCOPE_META[draftDietScope].label} ·{' '}
                    {effectiveWeeksCount} semanas)
                  </span>
                </span>
                <button
                  type="button"
                  onClick={handleReplicateActiveCycleWeekToAll}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#d9ac3c]/50 hover:border-[#d9ac3c] text-[11px] font-bold text-[#d9ac3c] flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  <span>Replicar Semana {safeActiveCycleWeek + 1} p/ todas</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {Array.from({ length: effectiveWeeksCount }, (_, idx) => {
                  const wk = draftMultiWeekPlans[idx];
                  const wkSummary = summarizeWeeklyDietPlan(
                    selectedStudent.dietPlan,
                    wk?.weeklyMeals,
                    idx
                  );
                  const isActive = safeActiveCycleWeek === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveCycleWeek(idx)}
                      className={`min-h-[42px] px-3 py-1.5 rounded-xl border text-left transition-all cursor-pointer tabular-nums ${
                        isActive
                          ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c] shadow-sm'
                          : 'bg-[#150c0c] border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c]/60'
                      }`}
                    >
                      <strong className="text-xs font-bold block">
                        {wk?.label || `Semana ${idx + 1}`}
                      </strong>
                      <span className="text-[10px] opacity-85 block">
                        Média {wkSummary.averages.kcal} kcal
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 7-Day Weekly Strip + Day Replication Tools */}
          <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#d9ac3c]/40 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#d9ac3c] flex items-center gap-1.5">
                <Calendar className="w-4 h-4" />
                <span>
                  {draftDietScope === 'diario'
                    ? `Protocolo Diário Base (Média ${weeklyDietSummary.averages.kcal} kcal/dia)`
                    : `${effectiveWeeksCount > 1 ? `Semana ${safeActiveCycleWeek + 1} · ` : ''}Cardápio da Semana (${weeklyDietSummary.configuredDaysCount}/7 dias preenchidos · Média ${weeklyDietSummary.averages.kcal} kcal/dia)`}
                </span>
              </span>
              {draftDietScope === 'diario' && (
                <span className="text-[11px] text-emerald-300 font-semibold">
                  Aplicado automaticamente para todos os dias
                </span>
              )}
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
              {DIET_DAY_ORDER.map((dayKey) => {
                const dayTotals = weeklyDietSummary.perDay[dayKey];
                const isSelected = activeDietDay === dayKey;
                const hasFood = dayTotals.itemsCount > 0;
                return (
                  <button
                    key={dayKey}
                    type="button"
                    onClick={() => setActiveDietDay(dayKey)}
                    className={`min-h-[52px] px-2 py-1.5 rounded-xl border text-center transition-all cursor-pointer tabular-nums ${
                      isSelected
                        ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c] shadow-md'
                        : hasFood
                        ? 'bg-[#211512] border-[#d9ac3c]/45 text-[#f2e8d2] hover:border-[#d9ac3c]'
                        : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:border-[#d9ac3c]/60'
                    }`}
                  >
                    <strong className="text-xs font-bold block">
                      {DIET_DAY_META[dayKey].shortLabel}
                    </strong>
                    <span className="text-[10px] font-semibold block opacity-85">
                      {hasFood ? `${dayTotals.kcal} kcal` : 'Vazio'}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#3b1b18]/80">
              <button
                type="button"
                onClick={() =>
                  handleReplicateActiveDayTo(DIET_DAY_ORDER, 'toda a semana (Seg–Dom)')
                }
                className="min-h-[36px] px-3 py-1 rounded-lg bg-[#211312] border border-[#d9ac3c]/50 hover:border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Replicar {DIET_DAY_META[activeDietDay].shortLabel} p/ toda a semana</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  handleReplicateActiveDayTo(
                    ['seg', 'ter', 'qua', 'qui', 'sex'],
                    'dias úteis (Seg–Sex)'
                  )
                }
                className="min-h-[36px] px-3 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5 text-[#d9ac3c]" />
                <span>Aplicar em Seg–Sex</span>
              </button>

              <select
                value={copySourceDay}
                onChange={(e) => handleCopyDayIntoActive(e.target.value as DietDayKey)}
                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-xs text-[#ab9a86] focus:border-[#d9ac3c] focus:outline-none cursor-pointer"
              >
                <option value="">Copiar de outro dia p/ {DIET_DAY_META[activeDietDay].shortLabel}...</option>
                {DIET_DAY_ORDER.filter((d) => d !== activeDietDay).map((d) => (
                  <option key={d} value={d}>
                    {DIET_DAY_META[d].label} ({weeklyDietSummary.perDay[d].kcal} kcal)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] text-[#ab9a86] block mb-1">
                Foco / Observação de {DIET_DAY_META[activeDietDay].label} (opcional)
              </label>
              <input
                type="text"
                value={draftDayNotes[activeDietDay] || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraftDayNotes((prev) => ({ ...prev, [activeDietDay]: val }));
                }}
                placeholder={`Ex: Dia de treino pesado (carbo mais alto), ou Dia de descanso...`}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs text-[#f2e8d2] focus:outline-none"
              />
            </div>
          </div>

          {/* Live Totals of Active Day vs Student Goal */}
          <div className="p-4 rounded-xl bg-[#1a1010] border border-[#d9ac3c]/50 space-y-2.5 tabular-nums">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#d9ac3c]">
                Resumo de {DIET_DAY_META[activeDietDay].label} ({draftDietMeals.length} refeição(ões))
              </span>
              {currentGoal && (
                <span className="text-[11px] text-[#ab9a86]">
                  Meta atual do atleta: {currentGoal.calories} kcal · P {currentGoal.proteinG}g · C{' '}
                  {currentGoal.carbsG}g · G {currentGoal.fatG}g
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {[
                {
                  label: 'Calorias',
                  val: `${activeDayTotals.kcal} kcal`,
                  target: currentGoal ? `${currentGoal.calories} kcal` : null,
                  cls: 'text-[#d9ac3c]',
                },
                {
                  label: 'Proteína',
                  val: `${activeDayTotals.protein}g`,
                  target: currentGoal ? `${currentGoal.proteinG}g` : null,
                  cls: 'text-[#d9ac3c]',
                },
                {
                  label: 'Carboidrato',
                  val: `${activeDayTotals.carbs}g`,
                  target: currentGoal ? `${currentGoal.carbsG}g` : null,
                  cls: 'text-[#6fa8bf]',
                },
                {
                  label: 'Gordura',
                  val: `${activeDayTotals.fat}g`,
                  target: currentGoal ? `${currentGoal.fatG}g` : null,
                  cls: 'text-[#e67e22]',
                },
                {
                  label: 'Fibras',
                  val: `${activeDayTotals.fiber}g`,
                  target: fiberTarget ? `${fiberTarget}g` : null,
                  cls: 'text-emerald-400',
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="p-2.5 rounded-lg bg-[#150c0c] border border-[#3b1b18]"
                >
                  <span className="text-[10px] text-[#ab9a86] block">{stat.label}</span>
                  <strong className={`text-sm font-bold ${stat.cls}`}>{stat.val}</strong>
                  {stat.target && (
                    <span className="text-[10px] text-[#ab9a86] block">Meta: {stat.target}</span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Add Meal Slot Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-[#ab9a86] mr-1">Adicionar refeição:</span>
            {[
              { period: 'cafe' as MealPeriod, title: 'Café da Manhã', time: '07:30' },
              { period: 'extra' as MealPeriod, title: 'Lanche da Manhã', time: '10:00' },
              { period: 'almoco' as MealPeriod, title: 'Almoço', time: '12:30' },
              { period: 'lanches' as MealPeriod, title: 'Lanche da Tarde', time: '16:00' },
              { period: 'extra' as MealPeriod, title: 'Pré-treino', time: '17:30' },
              { period: 'extra' as MealPeriod, title: 'Pós-treino', time: '19:30' },
              { period: 'jantar' as MealPeriod, title: 'Jantar', time: '20:30' },
              { period: 'extra' as MealPeriod, title: 'Ceia', time: '22:30' },
            ].map((preset) => (
              <button
                key={preset.title}
                type="button"
                onClick={() => handleAddPrescribedMeal(preset.period, preset.title, preset.time)}
                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#d9ac3c]" />
                <span>{preset.title}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() =>
                setPresetCatalogState({
                  open: true,
                  defaultCategory: 'all',
                })
              }
              className="min-h-[36px] px-3 py-1 rounded-lg bg-[#d9ac3c]/15 border border-[#d9ac3c]/60 hover:bg-[#d9ac3c]/25 text-xs font-bold text-[#d9ac3c] flex items-center gap-1.5 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Cardápio Pré-Montado</span>
            </button>
          </div>

          {/* Meal Cards List */}
          <div className="space-y-3">
            {draftDietMeals.map((meal, mealIdx) => {
              const mealTotals = sumMealItems(meal.items || []);
              const periodMeta = MEAL_PERIOD_META[meal.period] || MEAL_PERIOD_META.extra;

              return (
                <div
                  key={meal.id}
                  className="p-4 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-3"
                >
                  {/* Meal Header Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#3b1b18]">
                    <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: periodMeta.color }}
                      />
                      <select
                        value={meal.period}
                        onChange={(e) => {
                          const nextPeriod = e.target.value as MealPeriod;
                          updateActiveDayMeals((prev) =>
                            prev.map((m) =>
                              m.id === meal.id ? { ...m, period: nextPeriod } : m
                            )
                          );
                        }}
                        className="min-h-[38px] px-2.5 py-1 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-xs text-[#ab9a86] focus:border-[#d9ac3c] focus:outline-none"
                      >
                        {[...MEAL_PERIOD_ORDER, 'extra' as MealPeriod].map((p) => (
                          <option key={p} value={p}>
                            {MEAL_PERIOD_META[p].label}
                          </option>
                        ))}
                      </select>

                      <input
                        type="text"
                        value={meal.title}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateActiveDayMeals((prev) =>
                            prev.map((m) => (m.id === meal.id ? { ...m, title: val } : m))
                          );
                        }}
                        placeholder="Nome da refeição"
                        className="min-h-[38px] flex-1 min-w-[140px] px-3 py-1 rounded-lg bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm font-bold text-[#f2e8d2] focus:outline-none"
                      />

                      <div className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-[#d9ac3c]" />
                        <input
                          type="time"
                          value={meal.time}
                          onChange={(e) => {
                            const val = e.target.value;
                            updateActiveDayMeals((prev) =>
                              prev.map((m) => (m.id === meal.id ? { ...m, time: val } : m))
                            );
                          }}
                          className="min-h-[38px] px-2 py-1 rounded-lg bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] tabular-nums focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={mealIdx === 0}
                        onClick={() => handleMovePrescribedMeal(mealIdx, -1)}
                        className="min-w-[36px] min-h-[36px] rounded-lg bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] disabled:opacity-30 flex items-center justify-center cursor-pointer"
                        title="Mover para cima"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={mealIdx === draftDietMeals.length - 1}
                        onClick={() => handleMovePrescribedMeal(mealIdx, 1)}
                        className="min-w-[36px] min-h-[36px] rounded-lg bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] disabled:opacity-30 flex items-center justify-center cursor-pointer"
                        title="Mover para baixo"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemovePrescribedMeal(meal)}
                        className="min-w-[36px] min-h-[36px] rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#c0261c] text-[#f87171] flex items-center justify-center cursor-pointer"
                        title="Remover refeição"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Opção Principal Summary & Action Buttons */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      {(meal.options || []).length > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-[#d9ac3c]/15 border border-[#d9ac3c]/45 text-[10px] font-bold uppercase tracking-wider text-[#d9ac3c]">
                          Opção 1 (Principal)
                        </span>
                      )}
                      <span className="text-xs text-[#ab9a86] tabular-nums">
                        {(meal.items || []).length > 0
                          ? `${mealTotals.kcal} kcal · P ${mealTotals.protein}g · C ${mealTotals.carbs}g · G ${mealTotals.fat}g · Fib ${mealTotals.fiber}g`
                          : 'Nenhum alimento adicionado nesta opção'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setPresetCatalogState({
                            open: true,
                            mealId: meal.id,
                            optionId: null,
                            mealTitle: meal.title || periodMeta.label,
                            optionLabel: 'Opção 1 (Principal)',
                            defaultCategory: mapPeriodToPresetCategory(meal.period),
                          })
                        }
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#211510] border border-[#d9ac3c]/50 hover:border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] flex items-center gap-1.5 cursor-pointer"
                        title="Escolher um combo pronto do cardápio pré-montado"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Cardápio Pré-Montado</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleAddMealOption(meal.id)}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#1c2420] border border-emerald-500/45 hover:border-emerald-400 text-xs font-bold text-emerald-300 flex items-center gap-1.5 cursor-pointer"
                        title="Adicionar uma nova opção alternativa para o aluno escolher nesta refeição"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>+ Opção p/ Aluno</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setFoodPickerState({
                            open: true,
                            mealId: meal.id,
                            optionId: null,
                            mealTitle: meal.title || periodMeta.label,
                            editingItem: null,
                          })
                        }
                        className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#211312] border border-[#d9ac3c]/60 hover:border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Adicionar Alimento</span>
                      </button>
                    </div>
                  </div>

                  {/* Food Items inside Main Meal Option */}
                  {(meal.items || []).length > 0 && (
                    <div className="space-y-1.5">
                      {meal.items.map((item) => (
                        <div
                          key={item.id}
                          className="p-2.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <strong className="text-xs sm:text-sm font-bold text-[#f2e8d2] block truncate">
                              {item.foodName}
                            </strong>
                            <span className="text-[11px] text-[#ab9a86] tabular-nums block">
                              {item.quantity} {item.unitLabel}
                              {item.unitLabel !== 'g' && item.unitLabel !== 'ml'
                                ? ` (${item.gramsEquivalent}g)`
                                : ''}{' '}
                              · <strong className="text-[#d9ac3c]">{item.kcal} kcal</strong> · P{' '}
                              {item.protein}g · C {item.carbs}g · G {item.fat}g
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setFoodPickerState({
                                  open: true,
                                  mealId: meal.id,
                                  optionId: null,
                                  mealTitle: meal.title || periodMeta.label,
                                  editingItem: item,
                                })
                              }
                              className="min-w-[34px] min-h-[34px] rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#d9ac3c] flex items-center justify-center cursor-pointer"
                              title="Editar alimento"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveFoodFromDietMeal(meal.id, item.id)}
                              className="min-w-[34px] min-h-[34px] rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#c0261c] text-[#f87171] flex items-center justify-center cursor-pointer"
                              title="Remover alimento"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Additional Student Meal Options (Opção 2, Opção 3, ...) */}
                  {(meal.options || []).length > 0 && (
                    <div className="space-y-2.5 pt-2 border-t border-[#3b1b18]/80">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5" />
                        <span>
                          Opções Alternativas para o Aluno ({(meal.options || []).length})
                        </span>
                      </span>

                      {(meal.options || []).map((opt, optIdx) => {
                        const optTotals = sumMealItems(opt.items || []);
                        return (
                          <div
                            key={opt.id}
                            className="p-3 rounded-xl bg-[#120b0b] border border-emerald-500/35 space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-bold text-emerald-300 shrink-0">
                                  Opção {optIdx + 2}
                                </span>
                                <input
                                  type="text"
                                  value={opt.label}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    updateActiveDayMeals((prev) =>
                                      prev.map((m) =>
                                        m.id === meal.id
                                          ? {
                                              ...m,
                                              options: (m.options || []).map((o) =>
                                                o.id === opt.id ? { ...o, label: val } : o
                                              ),
                                            }
                                          : m
                                      )
                                    );
                                  }}
                                  placeholder={`Ex: Opção ${optIdx + 2} · Troca prática`}
                                  className="min-h-[34px] flex-1 min-w-[150px] px-2.5 py-1 rounded-lg bg-[#160d0d] border border-[#3b1b18] focus:border-emerald-400 text-xs font-bold text-[#f2e8d2] focus:outline-none"
                                />
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPresetCatalogState({
                                      open: true,
                                      mealId: meal.id,
                                      optionId: opt.id,
                                      mealTitle: meal.title || periodMeta.label,
                                      optionLabel: opt.label || `Opção ${optIdx + 2}`,
                                      defaultCategory: mapPeriodToPresetCategory(meal.period),
                                    })
                                  }
                                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#211510] border border-[#d9ac3c]/45 hover:border-[#d9ac3c] text-[11px] font-bold text-[#d9ac3c] flex items-center gap-1 cursor-pointer"
                                >
                                  <BookOpen className="w-3 h-3" />
                                  <span>Pré-Montado</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFoodPickerState({
                                      open: true,
                                      mealId: meal.id,
                                      optionId: opt.id,
                                      mealTitle: `${meal.title || periodMeta.label} · ${opt.label || `Opção ${optIdx + 2}`}`,
                                      editingItem: null,
                                    })
                                  }
                                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#211312] border border-emerald-500/45 hover:border-emerald-400 text-[11px] font-bold text-emerald-300 flex items-center gap-1 cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                  <span>Alimento</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveMealOption(meal.id, opt.id)}
                                  className="min-w-[34px] min-h-[34px] rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#c0261c] text-[#f87171] flex items-center justify-center cursor-pointer"
                                  title="Remover opção"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <span className="text-[11px] text-[#ab9a86] tabular-nums block">
                              {(opt.items || []).length > 0
                                ? `${optTotals.kcal} kcal · P ${optTotals.protein}g · C ${optTotals.carbs}g · G ${optTotals.fat}g · Fib ${optTotals.fiber}g`
                                : 'Adicione alimentos ou escolha um combo do Cardápio Pré-Montado'}
                            </span>

                            {(opt.items || []).length > 0 && (
                              <div className="space-y-1.5">
                                {opt.items.map((item) => (
                                  <div
                                    key={item.id}
                                    className="p-2 rounded-lg bg-[#160d0d] border border-[#3b1b18] flex items-center justify-between gap-2"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <strong className="text-xs font-bold text-[#f2e8d2] block truncate">
                                        {item.foodName}
                                      </strong>
                                      <span className="text-[11px] text-[#ab9a86] tabular-nums block">
                                        {item.quantity} {item.unitLabel}
                                        {item.unitLabel !== 'g' && item.unitLabel !== 'ml'
                                          ? ` (${item.gramsEquivalent}g)`
                                          : ''}{' '}
                                        · <strong className="text-[#d9ac3c]">{item.kcal} kcal</strong> · P{' '}
                                        {item.protein}g · C {item.carbs}g · G {item.fat}g
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setFoodPickerState({
                                            open: true,
                                            mealId: meal.id,
                                            optionId: opt.id,
                                            mealTitle: `${meal.title || periodMeta.label} · ${opt.label || `Opção ${optIdx + 2}`}`,
                                            editingItem: item,
                                          })
                                        }
                                        className="min-w-[32px] min-h-[32px] rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#d9ac3c] flex items-center justify-center cursor-pointer"
                                        title="Editar alimento"
                                      >
                                        <Edit3 className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleRemoveFoodFromDietMeal(meal.id, item.id, opt.id)
                                        }
                                        className="min-w-[32px] min-h-[32px] rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#c0261c] text-[#f87171] flex items-center justify-center cursor-pointer"
                                        title="Remover alimento"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}

                            <input
                              type="text"
                              value={opt.notes || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                updateActiveDayMeals((prev) =>
                                  prev.map((m) =>
                                    m.id === meal.id
                                      ? {
                                          ...m,
                                          options: (m.options || []).map((o) =>
                                            o.id === opt.id ? { ...o, notes: val } : o
                                          ),
                                        }
                                      : m
                                  )
                                );
                              }}
                              placeholder="Observação desta opção (opcional)"
                              className="w-full min-h-[34px] px-2.5 py-1 rounded-lg bg-[#160d0d] border border-[#3b1b18] focus:border-emerald-400 text-xs text-[#f2e8d2] placeholder:text-[#ab9a86]/60 focus:outline-none"
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Optional Substitutions & Notes per meal */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <input
                      type="text"
                      value={meal.substitutions || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateActiveDayMeals((prev) =>
                          prev.map((m) =>
                            m.id === meal.id ? { ...m, substitutions: val } : m
                          )
                        );
                      }}
                      placeholder="Opções de troca (ex: 150g arroz = 180g batata)"
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs text-[#f2e8d2] placeholder:text-[#ab9a86]/60 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={meal.notes || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateActiveDayMeals((prev) =>
                          prev.map((m) => (m.id === meal.id ? { ...m, notes: val } : m))
                        );
                      }}
                      placeholder="Observação / preparo (ex: 40min antes do treino)"
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs text-[#f2e8d2] placeholder:text-[#ab9a86]/60 focus:outline-none"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Sync options & Publish Actions */}
          <div className="p-4 rounded-xl bg-[#1a1010] border border-[#d9ac3c]/50 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 text-xs text-[#f2e8d2]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncScheduleOnPublish}
                  onChange={(e) => setSyncScheduleOnPublish(e.target.checked)}
                  className="accent-[#d9ac3c] w-4 h-4 rounded"
                />
                <span>Sincronizar horários das refeições para os lembretes do atleta</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncMacrosOnPublish}
                  onChange={(e) => setSyncMacrosOnPublish(e.target.checked)}
                  className="accent-[#d9ac3c] w-4 h-4 rounded"
                />
                <span>
                  Atualizar meta diária com a média semanal ({weeklyDietSummary.averages.kcal}{' '}
                  kcal/dia)
                </span>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {selectedStudent.dietPlan?.published && (
                <button
                  type="button"
                  onClick={() => handleSaveDietPlan('unpublish')}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-amber-500/60 text-xs font-semibold text-[#ab9a86] hover:text-amber-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <EyeOff className="w-4 h-4" />
                  <span>Ocultar do Atleta</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleSaveDietPlan('draft')}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4 text-[#d9ac3c]" />
                <span>Salvar Rascunho</span>
              </button>

              <button
                type="button"
                onClick={() => handleSaveDietPlan('publish')}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs sm:text-sm hover:brightness-110 flex items-center gap-2 cursor-pointer shadow-lg"
              >
                <Send className="w-4 h-4" />
                <span>
                  {selectedStudent.dietPlan?.published
                    ? `Atualizar Dieta (${draftDietScope === 'personalizado' && draftCustomScopeLabel.trim() ? draftCustomScopeLabel.trim() : DIET_PLAN_SCOPE_META[draftDietScope].label})`
                    : `Postar Dieta (${draftDietScope === 'personalizado' && draftCustomScopeLabel.trim() ? draftCustomScopeLabel.trim() : DIET_PLAN_SCOPE_META[draftDietScope].label}) para o Atleta`}
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : coachSectionTab === 'preview_aluno' ? (
        <div className="space-y-4 animate-fade-in">
          {/* Student View Preview Banner */}
          <div className="p-4 rounded-xl bg-gradient-to-r from-[#0e2117] to-[#150c0c] border border-[#34d399]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="p-2 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0">
                <Eye className="w-5 h-5" />
              </span>
              <div className="space-y-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 block">
                  Pré-visualização da Visão do Aluno
                </span>
                <strong className="text-sm font-bold text-[#f2e8d2] block">
                  Assim é como {selectedStudent.name} vê a dieta no Portal do Atleta
                </strong>
                <p className="text-xs text-[#ab9a86]">
                  O aluno vê apenas a dieta postada, suas metas e o botão de registrar refeições no dia. Ferramentas de edição e cópia do treinador não aparecem para ele.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!selectedStudent.dietPlan?.published && (
                <button
                  type="button"
                  onClick={() => handleSaveDietPlan('publish')}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs flex items-center gap-1.5 cursor-pointer hover:brightness-110"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Postar Dieta Agora</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setCoachSectionTab('montar_dieta')}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 text-[#d9ac3c] font-bold text-xs flex items-center gap-1.5 cursor-pointer hover:border-[#d9ac3c]"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Editar Prescrição</span>
              </button>
            </div>
          </div>

          {!selectedStudent.dietPlan?.published && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/50 text-xs text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                <strong>Rascunho não publicado:</strong> o aluno ainda vê a tela vazia de dieta postada abaixo até você clicar em <strong>Postar Dieta Agora</strong>.
              </span>
            </div>
          )}

          {/* Embedded Read-Only Athlete Portal View */}
          <div className="rounded-2xl border border-[#34d399]/50 bg-[#0d1410] p-3 sm:p-4">
            <MealMonitor
              store={store}
              student={selectedStudent}
              onUpdateStore={(next) => onUpdateStore?.(next)}
              onOpenCalculator={() => {}}
              readOnly={true}
              previewMode={true}
              initialMonitorTab="dieta"
              selectedDate={selectedDate}
              onChangeDate={setSelectedDate}
            />
          </div>
        </div>
      ) : (
        <>

      {/* KPI Strip: Today, Weekly Average, Adherence, Target */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
        <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] block">Dia Selecionado</span>
          <strong className="font-cinzel text-xl font-bold text-[#f2e8d2]">
            {selectedDaySummary.totals.kcal} kcal
          </strong>
          <span className="text-[11px] text-[#ab9a86] block">
            P {selectedDaySummary.totals.protein}g · C {selectedDaySummary.totals.carbs}g · G{' '}
            {selectedDaySummary.totals.fat}g
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] block">Média Semanal (7d)</span>
          <strong className="font-cinzel text-xl font-bold text-[#d9ac3c]">
            {weeklySummary.averages.kcal} kcal
          </strong>
          <span className="text-[11px] text-[#ab9a86] block">
            P {weeklySummary.averages.protein}g · C {weeklySummary.averages.carbs}g · G{' '}
            {weeklySummary.averages.fat}g
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] block">Média de Adesão</span>
          <strong className="font-cinzel text-xl font-bold text-emerald-400">
            {currentGoal
              ? `Cumpriu ${weeklySummary.metDaysCount} de ${weeklySummary.totalDays} dias`
              : `${weeklySummary.loggedDaysCount} de ${weeklySummary.totalDays} dias`}
          </strong>
          <span className="text-[11px] text-[#ab9a86] block">
            {weeklySummary.adherencePct}% na última semana
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#d9ac3c]/40 flex flex-col justify-between gap-1.5">
          <div>
            <span className="text-[11px] text-[#ab9a86] block">Meta Nutricional Atual</span>
            <strong className="font-cinzel text-xl font-bold text-[#f2e8d2]">
              {currentGoal ? `${currentGoal.calories} kcal` : 'Não definida'}
            </strong>
            {currentGoal && (
              <span className="text-[11px] text-[#ab9a86] block">
                P {currentGoal.proteinG}g · C {currentGoal.carbsG}g · G {currentGoal.fatG}g · Fib{' '}
                {fiberTarget}g
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setEditingGoal((prev) => !prev)}
            className="text-xs font-bold text-[#d9ac3c] hover:underline flex items-center gap-1 cursor-pointer self-start"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>{editingGoal ? 'Fechar edição' : 'Ajustar meta & comentário'}</span>
          </button>
        </div>
      </div>

      {/* Coach Macro Target Adjustment & Comment Form */}
      {editingGoal && (
        <form
          onSubmit={handleSaveCoachGoal}
          className="p-4 rounded-xl bg-[#1a1010] border border-[#d9ac3c]/60 space-y-3 animate-fade-in"
        >
          <strong className="text-xs font-bold text-[#d9ac3c] block">
            Ajuste da Meta Nutricional de {selectedStudent.name}
          </strong>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <div>
              <label className="text-[11px] text-[#ab9a86] block mb-1">Kcal / dia</label>
              <input
                type="number"
                min={800}
                max={7000}
                value={draftCalories}
                onChange={(e) => setDraftCalories(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm font-bold text-[#d9ac3c] focus:outline-none tabular-nums"
                required
              />
            </div>
            <div>
              <label className="text-[11px] text-[#ab9a86] block mb-1">Proteína (g)</label>
              <input
                type="number"
                min={0}
                value={draftProtein}
                onChange={(e) => setDraftProtein(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm font-bold text-[#f2e8d2] focus:outline-none tabular-nums"
                required
              />
            </div>
            <div>
              <label className="text-[11px] text-[#ab9a86] block mb-1">Carboidrato (g)</label>
              <input
                type="number"
                min={0}
                value={draftCarbs}
                onChange={(e) => setDraftCarbs(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm font-bold text-[#f2e8d2] focus:outline-none tabular-nums"
                required
              />
            </div>
            <div>
              <label className="text-[11px] text-[#ab9a86] block mb-1">Gordura (g)</label>
              <input
                type="number"
                min={0}
                value={draftFat}
                onChange={(e) => setDraftFat(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm font-bold text-[#f2e8d2] focus:outline-none tabular-nums"
                required
              />
            </div>
            <div>
              <label className="text-[11px] text-[#ab9a86] block mb-1">Fibras (g)</label>
              <input
                type="number"
                min={0}
                value={draftFiber}
                onChange={(e) => setDraftFiber(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm font-bold text-emerald-400 focus:outline-none tabular-nums"
                required
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] text-[#ab9a86] block mb-1">
              Comentário / Orientação de ajuste para o aluno
            </label>
            <textarea
              rows={2}
              value={draftCoachNote}
              onChange={(e) => setDraftCoachNote(e.target.value)}
              placeholder="Ex: Aumentamos +200 kcal de carboidrato nos dias de agachamento pesado."
              className="w-full px-3 py-2 rounded-lg bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm text-[#f2e8d2] focus:outline-none"
            />
          </div>

          <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[#d9ac3c] flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>Horários Planejados das Refeições (usados nos lembretes do aluno)</span>
              </span>
              <button
                type="button"
                onClick={() =>
                  setDraftPlannedMeals((prev) => [
                    ...prev,
                    {
                      id: `meal_${uid()}`,
                      period: 'extra',
                      label: 'Pré-treino',
                      time: '18:00',
                      enabled: true,
                    },
                  ])
                }
                className="px-2.5 py-1 rounded-lg bg-[#211312] border border-[#d9ac3c]/50 hover:bg-[#d9ac3c] hover:text-[#17130a] text-[11px] font-bold text-[#d9ac3c] flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Plus className="w-3 h-3" />
                <span>Horário</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {draftPlannedMeals.map((slot, idx) => (
                <div
                  key={slot.id || idx}
                  className="flex items-center gap-1.5 p-2 rounded-lg bg-[#1c1010] border border-[#3b1b18]"
                >
                  <select
                    value={slot.period}
                    onChange={(e) => {
                      const period = e.target.value as MealPeriod;
                      setDraftPlannedMeals((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? {
                                ...item,
                                period,
                                label:
                                  period === 'extra'
                                    ? item.label || 'Extra'
                                    : MEAL_PERIOD_META[period].label,
                              }
                            : item
                        )
                      );
                    }}
                    className="px-2 py-1.5 rounded-md bg-[#150c0c] border border-[#3b1b18] text-[11px] text-[#ab9a86] focus:border-[#d9ac3c] focus:outline-none"
                  >
                    {[...MEAL_PERIOD_ORDER, 'extra' as MealPeriod].map((p) => (
                      <option key={p} value={p}>
                        {MEAL_PERIOD_META[p].label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={slot.label}
                    maxLength={40}
                    onChange={(e) =>
                      setDraftPlannedMeals((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, label: e.target.value } : item
                        )
                      )
                    }
                    className="min-w-0 flex-1 px-2 py-1.5 rounded-md bg-[#150c0c] border border-[#3b1b18] text-xs font-semibold text-[#f2e8d2] focus:border-[#d9ac3c] focus:outline-none"
                  />
                  <input
                    type="time"
                    value={slot.time}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (isValidHHmm(val)) {
                        setDraftPlannedMeals((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, time: val } : item
                          )
                        );
                      }
                    }}
                    className="px-2 py-1.5 rounded-md bg-[#150c0c] border border-[#3b1b18] text-xs font-bold text-[#d9ac3c] tabular-nums focus:border-[#d9ac3c] focus:outline-none"
                  />
                  {draftPlannedMeals.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraftPlannedMeals((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={`Remover ${slot.label}`}
                      className="p-1.5 rounded-md text-[#ab9a86] hover:text-[#f87171] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingGoal(false)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-xs font-semibold text-[#ab9a86] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs flex items-center gap-1.5 cursor-pointer hover:brightness-110"
            >
              <Check className="w-4 h-4" />
              <span>Salvar e Notificar Aluno</span>
            </button>
          </div>
        </form>
      )}

      {/* Meal-by-Meal Breakdown for Selected Date */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-cinzel text-sm font-bold text-[#f2e8d2]">
            Detalhamento por Refeição
          </h4>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) setSelectedDate(e.target.value);
            }}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] focus:outline-none cursor-pointer"
          />
        </div>

        {nonEmptyMeals.length > 0 ? (
          <div className="space-y-2">
            {nonEmptyMeals.map((meal) => {
              const mealTotals = sumMealItems(meal.items || []);
              const isOpen = expandedMealIds[meal.id] ?? true;
              const title =
                meal.title || MEAL_PERIOD_META[meal.period]?.label || meal.period;
              return (
                <div
                  key={meal.id}
                  className="rounded-xl bg-[#160d0d] border border-[#3b1b18] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedMealIds((prev) => ({ ...prev, [meal.id]: !isOpen }))
                    }
                    className="w-full p-3 flex items-center justify-between gap-2 text-left hover:bg-[#1e1212] cursor-pointer"
                  >
                    <div>
                      <strong className="text-xs font-bold text-[#f2e8d2] block">
                        {title}
                        {meal.time ? ` · ${meal.time}` : ''}
                      </strong>
                      <span className="text-[11px] text-[#ab9a86] tabular-nums">
                        {mealTotals.kcal} kcal · P {mealTotals.protein}g · C {mealTotals.carbs}g · G{' '}
                        {mealTotals.fat}g · Fib {mealTotals.fiber}g
                      </span>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-[#ab9a86]" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#ab9a86]" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="px-3 pb-3 pt-1 border-t border-[#3b1b18]/70 space-y-1.5">
                      {meal.items.map((item) => (
                        <div
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-xs py-1"
                        >
                          <span className="text-[#f2e8d2]">
                            {item.foodName}{' '}
                            <span className="text-[#ab9a86]">
                              ({item.quantity} {item.unitLabel})
                            </span>
                          </span>
                          <span className="text-[#d9ac3c] font-semibold tabular-nums">
                            {item.kcal} kcal · P {item.protein}g · C {item.carbs}g · G {item.fat}g
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-5 rounded-xl bg-[#160d0d] border border-[#3b1b18] text-center text-xs text-[#ab9a86]">
            Nenhuma refeição registrada por {selectedStudent.name} em {formatDateBR(selectedDate)}.
          </div>
        )}

        {/* Athlete Daily Nutrition Note for Coach Inspection */}
        {selectedStudent.mealNotes?.[selectedDate]?.note && (
          <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#d9ac3c]/40 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-xs font-bold text-[#d9ac3c] flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5" />
                <span>Anotação diária do atleta ({formatDateBR(selectedDate)})</span>
              </strong>
              {selectedStudent.mealNotes[selectedDate]?.adherenceMood && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    selectedStudent.mealNotes[selectedDate].adherenceMood === 'no_foco'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                      : selectedStudent.mealNotes[selectedDate].adherenceMood === 'atencao'
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                      : 'bg-[#c0261c]/20 text-[#f87171] border-[#c0261c]/50'
                  }`}
                >
                  {selectedStudent.mealNotes[selectedDate].adherenceMood === 'no_foco'
                    ? 'No foco'
                    : selectedStudent.mealNotes[selectedDate].adherenceMood === 'atencao'
                    ? 'Atenção'
                    : 'Saiu do plano'}
                </span>
              )}
            </div>
            <p className="text-xs text-[#f2e8d2] whitespace-pre-wrap">
              {selectedStudent.mealNotes[selectedDate].note}
            </p>
          </div>
        )}
      </div>
        </>
      )}

      <FoodPickerModal
        isOpen={foodPickerState.open}
        mealTitle={foodPickerState.mealTitle}
        editingItem={foodPickerState.editingItem}
        onConfirm={handleConfirmFoodForDiet}
        onClose={() =>
          setFoodPickerState({
            open: false,
            mealId: '',
            optionId: null,
            mealTitle: '',
            editingItem: null,
          })
        }
      />

      <PresetMealCatalogModal
        isOpen={presetCatalogState.open}
        targetMealTitle={presetCatalogState.mealTitle}
        targetOptionLabel={presetCatalogState.optionLabel}
        hasTargetMeal={Boolean(presetCatalogState.mealId)}
        defaultCategory={presetCatalogState.defaultCategory}
        onSelectTemplate={handleApplyPresetTemplate}
        onClose={() =>
          setPresetCatalogState((prev) => ({
            ...prev,
            open: false,
          }))
        }
      />
    </section>
  );
};
