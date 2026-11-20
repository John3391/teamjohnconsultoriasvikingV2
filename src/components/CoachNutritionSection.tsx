import React, { useEffect, useMemo, useState } from 'react';
import {
  MealFoodItem,
  MealPeriod,
  MealReminderSlot,
  PrescribedMealSlot,
  Student,
  StudentDietPlan,
  TeamStore,
} from '../types';
import { formatDateBR, iso, uid } from '../utils/calc';
import { updateStudentInStore } from '../utils/storage';
import {
  MEAL_PERIOD_META,
  MEAL_PERIOD_ORDER,
  buildPlannedMealTimesFromDietPlan,
  cloneMealFoodItems,
  createDefaultPrescribedMeals,
  getCoachPlannedMealTimes,
  getLocalDateISO,
  isValidHHmm,
  suggestDefaultFiberGoal,
  sumMealItems,
  summarizeDayMeals,
  summarizeDietPlan,
  summarizeNutritionRange,
} from '../utils/nutrition';
import { exportNutritionReportPDF } from '../utils/pdf';
import { appConfirm, appToast } from './AppDialogHost';
import { FoodPickerModal } from './FoodPickerModal';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bell,
  BellOff,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Copy,
  Download,
  Edit3,
  EyeOff,
  FileDown,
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
  const [coachSectionTab, setCoachSectionTab] = useState<'acompanhamento' | 'montar_dieta'>(
    'montar_dieta'
  );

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

  // Draft prescribed diet builder state
  const [draftDietTitle, setDraftDietTitle] = useState<string>('Plano Alimentar Personalizado');
  const [draftDietNotes, setDraftDietNotes] = useState<string>('');
  const [draftDietMeals, setDraftDietMeals] = useState<PrescribedMealSlot[]>([]);
  const [syncScheduleOnPublish, setSyncScheduleOnPublish] = useState<boolean>(true);
  const [syncMacrosOnPublish, setSyncMacrosOnPublish] = useState<boolean>(false);
  const [copySourceStudentId, setCopySourceStudentId] = useState<string>('');
  const [foodPickerState, setFoodPickerState] = useState<{
    open: boolean;
    mealId: string;
    mealTitle: string;
    editingItem?: MealFoodItem | null;
  }>({
    open: false,
    mealId: '',
    mealTitle: '',
    editingItem: null,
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
    setDraftDietTitle(dp?.title || 'Plano Alimentar Personalizado');
    setDraftDietNotes(dp?.generalNotes || '');
    setDraftDietMeals(
      dp?.meals && dp.meals.length > 0
        ? dp.meals.map((m) => ({
            ...m,
            items: (m.items || []).map((it) => ({ ...it })),
          }))
        : createDefaultPrescribedMeals()
    );
    setSyncMacrosOnPublish(!selectedStudent.macroGoal);
    setCopySourceStudentId('');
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

  const draftDietSummary = useMemo(
    () =>
      summarizeDietPlan({
        title: draftDietTitle,
        generalNotes: draftDietNotes,
        meals: draftDietMeals,
        published: Boolean(selectedStudent.dietPlan?.published),
        updatedAt: '',
        updatedBy: 'coach',
      }),
    [draftDietTitle, draftDietNotes, draftDietMeals, selectedStudent.dietPlan?.published]
  );

  const otherStudentsWithDiet = useMemo(
    () =>
      students.filter(
        (s) =>
          s.id !== selectedStudent.id &&
          (s.dietPlan?.meals || []).some((m) => (m.items || []).length > 0)
      ),
    [students, selectedStudent.id]
  );

  const handleAddPrescribedMeal = (
    period: MealPeriod,
    title: string,
    defaultTime: string
  ) => {
    setDraftDietMeals((prev) => [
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
    setDraftDietMeals((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  };

  const handleRemovePrescribedMeal = async (meal: PrescribedMealSlot) => {
    if ((meal.items || []).length > 0) {
      const ok = await appConfirm(
        `Remover a refeição "${meal.title}" com ${meal.items.length} alimento(s) da dieta montada?`,
        { title: 'Remover Refeição', confirmLabel: 'Remover', danger: true }
      );
      if (!ok) return;
    }
    setDraftDietMeals((prev) => prev.filter((m) => m.id !== meal.id));
  };

  const handleConfirmFoodForDiet = (item: MealFoodItem) => {
    setDraftDietMeals((prev) =>
      prev.map((meal) => {
        if (meal.id !== foodPickerState.mealId) return meal;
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
    setFoodPickerState({ open: false, mealId: '', mealTitle: '', editingItem: null });
  };

  const handleRemoveFoodFromDietMeal = (mealId: string, itemId: string) => {
    setDraftDietMeals((prev) =>
      prev.map((meal) =>
        meal.id === mealId
          ? { ...meal, items: (meal.items || []).filter((it) => it.id !== itemId) }
          : meal
      )
    );
  };

  const handleCopyDietFromStudent = async () => {
    if (!copySourceStudentId) return;
    const sourceStudent = students.find((s) => s.id === copySourceStudentId);
    if (!sourceStudent?.dietPlan) return;

    const hasExistingFoods = draftDietMeals.some((m) => (m.items || []).length > 0);
    if (hasExistingFoods) {
      const ok = await appConfirm(
        `Substituir a dieta atual em edição pela dieta de ${sourceStudent.name}?`,
        { title: 'Copiar Dieta', confirmLabel: 'Substituir' }
      );
      if (!ok) return;
    }

    setDraftDietTitle(sourceStudent.dietPlan.title || `Plano baseado em ${sourceStudent.name}`);
    setDraftDietNotes(sourceStudent.dietPlan.generalNotes || '');
    setDraftDietMeals(
      (sourceStudent.dietPlan.meals || []).map((m) => ({
        ...m,
        id: `diet_${uid()}`,
        items: cloneMealFoodItems(m.items || []),
      }))
    );
    appToast(`Refeições copiadas de ${sourceStudent.name}. Revise e clique em Postar Dieta!`, 'info');
  };

  const handleSaveDietPlan = (publishMode: 'publish' | 'draft' | 'unpublish') => {
    const cleanMeals: PrescribedMealSlot[] = draftDietMeals.map((m) => ({
      id: m.id || `diet_${uid()}`,
      period: m.period || 'extra',
      title: (m.title || MEAL_PERIOD_META[m.period || 'extra'].label).trim(),
      time: isValidHHmm(m.time || '')
        ? m.time.trim()
        : MEAL_PERIOD_META[m.period || 'extra'].defaultTime,
      items: (m.items || []).map((it) => ({ ...it })),
      notes: m.notes?.trim() || undefined,
      substitutions: m.substitutions?.trim() || undefined,
    }));

    const hasAnyFood = cleanMeals.some((m) => m.items.length > 0);
    if (publishMode === 'publish' && !hasAnyFood) {
      appToast('Adicione pelo menos 1 alimento antes de postar a dieta para o atleta.', 'error');
      return;
    }

    const nowIso = new Date().toISOString();
    const todayStr = iso(new Date());
    const nextPublished =
      publishMode === 'publish'
        ? true
        : publishMode === 'unpublish'
        ? false
        : Boolean(selectedStudent.dietPlan?.published);

    const nextDietPlan: StudentDietPlan = {
      title: draftDietTitle.trim() || 'Plano Alimentar Personalizado',
      generalNotes: draftDietNotes.trim() || undefined,
      meals: cleanMeals,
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

    const planSummary = summarizeDietPlan(nextDietPlan);

    const committed = updateStudentInStore(
      selectedStudent.id,
      (s) => {
        s.dietPlan = nextDietPlan;

        if (publishMode === 'publish' && (syncScheduleOnPublish || syncMacrosOnPublish)) {
          const prev = s.macroGoal;
          const nextCalories = syncMacrosOnPublish
            ? Math.max(800, planSummary.totals.kcal || prev?.calories || 2200)
            : prev?.calories ?? Math.max(800, planSummary.totals.kcal || 2200);
          const nextProtein = syncMacrosOnPublish
            ? Math.round(planSummary.totals.protein)
            : prev?.proteinG ?? Math.round(planSummary.totals.protein);
          const nextCarbs = syncMacrosOnPublish
            ? Math.round(planSummary.totals.carbs)
            : prev?.carbsG ?? Math.round(planSummary.totals.carbs);
          const nextFat = syncMacrosOnPublish
            ? Math.round(planSummary.totals.fat)
            : prev?.fatG ?? Math.round(planSummary.totals.fat);
          const nextFiber = syncMacrosOnPublish
            ? Math.round(planSummary.totals.fiber) || suggestDefaultFiberGoal(nextCalories)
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
              ? buildPlannedMealTimesFromDietPlan(cleanMeals)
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

    if (publishMode === 'publish') {
      appToast(
        `Dieta postada para ${selectedStudent.name}! O atleta já pode visualizar e seguir.`,
        'success'
      );
    } else if (publishMode === 'unpublish') {
      appToast(`Dieta de ${selectedStudent.name} movida para rascunho (oculta do atleta).`, 'info');
    } else {
      appToast(`Rascunho da dieta de ${selectedStudent.name} salvo.`, 'success');
    }
  };

  return (
    <section className="card-viking p-5 space-y-5 border-[#d9ac3c]/50">
      {/* Section Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-[#3b1b18]">
        <div className="flex items-center gap-2.5">
          <span className="p-2 rounded-xl bg-[#34d399]/15 text-[#34d399] border border-[#34d399]/40">
            <Utensils className="w-5 h-5" />
          </span>
          <div>
            <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
              Acompanhamento Nutricional dos Alunos
            </h3>
            <p className="text-xs text-[#ab9a86]">
              Totais diários e semanais, adesão à meta, refeições lançadas e ajustes de dieta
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
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.macroGoal ? `${s.macroGoal.calories} kcal/dia` : 'Sem meta definida'})
              </option>
            ))}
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

      {/* Mode Tabs: Montar Dieta vs Acompanhamento */}
      <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#110909] border border-[#3b1b18]">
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
          <span className="truncate">Montar Dieta</span>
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
          onClick={() => setCoachSectionTab('acompanhamento')}
          className={`min-h-[44px] px-3 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
            coachSectionTab === 'acompanhamento'
              ? 'bg-[#211512] text-[#d9ac3c] border border-[#d9ac3c]/60 shadow-sm'
              : 'text-[#ab9a86] hover:text-[#f2e8d2]'
          }`}
        >
          <Utensils className="w-4 h-4 shrink-0" />
          <span className="truncate">Acompanhamento & Metas</span>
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
                        {s.name} ({summarizeDietPlan(s.dietPlan).totals.kcal} kcal)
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

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-[#ab9a86] block mb-1">
                  Título do Plano Alimentar
                </label>
                <input
                  type="text"
                  value={draftDietTitle}
                  onChange={(e) => setDraftDietTitle(e.target.value)}
                  placeholder="Ex: Dieta Cutting Fase 1, Plano Ganho de Massa..."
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

          {/* Live Totals of Assembled Diet vs Student Goal */}
          <div className="p-4 rounded-xl bg-[#1a1010] border border-[#d9ac3c]/50 space-y-2.5 tabular-nums">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#d9ac3c]">
                Resumo Nutricional da Dieta Montada ({draftDietMeals.length} refeição(ões))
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
                  val: `${draftDietSummary.totals.kcal} kcal`,
                  target: currentGoal ? `${currentGoal.calories} kcal` : null,
                  cls: 'text-[#d9ac3c]',
                },
                {
                  label: 'Proteína',
                  val: `${draftDietSummary.totals.protein}g`,
                  target: currentGoal ? `${currentGoal.proteinG}g` : null,
                  cls: 'text-[#d9ac3c]',
                },
                {
                  label: 'Carboidrato',
                  val: `${draftDietSummary.totals.carbs}g`,
                  target: currentGoal ? `${currentGoal.carbsG}g` : null,
                  cls: 'text-[#6fa8bf]',
                },
                {
                  label: 'Gordura',
                  val: `${draftDietSummary.totals.fat}g`,
                  target: currentGoal ? `${currentGoal.fatG}g` : null,
                  cls: 'text-[#e67e22]',
                },
                {
                  label: 'Fibras',
                  val: `${draftDietSummary.totals.fiber}g`,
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
                          setDraftDietMeals((prev) =>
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
                          setDraftDietMeals((prev) =>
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
                            setDraftDietMeals((prev) =>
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

                  {/* Meal Macro Summary */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-[#ab9a86] tabular-nums">
                      {(meal.items || []).length > 0
                        ? `${mealTotals.kcal} kcal · P ${mealTotals.protein}g · C ${mealTotals.carbs}g · G ${mealTotals.fat}g · Fib ${mealTotals.fiber}g`
                        : 'Nenhum alimento adicionado nesta refeição'}
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        setFoodPickerState({
                          open: true,
                          mealId: meal.id,
                          mealTitle: meal.title || periodMeta.label,
                          editingItem: null,
                        })
                      }
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#211312] border border-[#d9ac3c]/60 hover:border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Adicionar Alimento</span>
                    </button>
                  </div>

                  {/* Food Items inside Meal */}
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

                  {/* Optional Substitutions & Notes per meal */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <input
                      type="text"
                      value={meal.substitutions || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftDietMeals((prev) =>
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
                        setDraftDietMeals((prev) =>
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
                  Atualizar meta diária com os totais desta dieta ({draftDietSummary.totals.kcal}{' '}
                  kcal)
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
                    ? 'Atualizar Dieta Postada'
                    : 'Postar Dieta para o Atleta'}
                </span>
              </button>
            </div>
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
      </div>
        </>
      )}

      <FoodPickerModal
        isOpen={foodPickerState.open}
        mealTitle={foodPickerState.mealTitle}
        editingItem={foodPickerState.editingItem}
        onConfirm={handleConfirmFoodForDiet}
        onClose={() =>
          setFoodPickerState({ open: false, mealId: '', mealTitle: '', editingItem: null })
        }
      />
    </section>
  );
};
