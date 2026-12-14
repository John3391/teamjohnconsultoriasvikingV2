import React, { useEffect, useMemo, useState } from 'react';
import {
  DailyNutritionMood,
  DietDayKey,
  FoodItem,
  MealEntry,
  MealFoodItem,
  MealPeriod,
  PrescribedMealSlot,
  Student,
  TeamStore,
} from '../types';
import { formatDateBR, uid } from '../utils/calc';
import { fetchStudentDietFromServer, resolveExerciseVideoForPlayback, updateStudentInStore } from '../utils/storage';
import {
  DIET_DAY_META,
  DIET_DAY_ORDER,
  DIET_PLAN_SCOPE_META,
  FOOD_DATABASE,
  MEAL_PERIOD_META,
  MEAL_PERIOD_ORDER,
  calculateFoodNutrition,
  cloneMealFoodItems,
  findFoodById,
  findMatchingLoggedMealForSlot,
  getDateISOForDietDayInWeek,
  getDietDayKeyFromDateISO,
  getDietDayNote,
  getDietMealsForDay,
  getDietScopeBadgeLabel,
  getEffectiveCycleWeeksCount,
  getLocalDateISO,
  getWeekIndexForDate,
  isPrescribedSlotLoggedOnDate,
  searchFoodsLocal,
  shiftLocalDateISO,
  suggestDefaultFiberGoal,
  sumMealItems,
  summarizeDayMeals,
  summarizeNutritionRange,
  summarizeWeeklyDietPlan,
  registerPushNotificationServiceWorker,
} from '../utils/nutrition';
import {
  CARB_CYCLE_DAY_META,
  findSmartFoodSubstitutions,
  getCarbCycleDayType,
  getCarbCycleTargetForDay,
  getMergedFoodCatalog,
  sumMicronutrients,
} from '../utils/dietEngine';
import { appConfirm, appToast } from './AppDialogHost';
import { motion } from 'motion/react';
import {
  ArrowLeftRight,
  Bell,
  Calculator,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  Clock,
  Droplet,
  Download,
  Edit3,
  FileText,
  History,
  Loader2,
  Mic,
  Minus,
  PlayCircle,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Target,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { WeeklyNutritionBarChart } from './WeeklyNutritionBarChart';
import { AIMealLoggerCard } from './AIMealLoggerCard';
import { DailyRecipeSuggesterCard } from './DailyRecipeSuggesterCard';
import { exportPrescribedDietPDF } from '../utils/pdf';

interface MealMonitorProps {
  store: TeamStore;
  student: Student;
  onUpdateStore: (newStore: TeamStore) => void;
  onOpenCalculator: () => void;
  readOnly?: boolean;
  previewMode?: boolean;
  initialMonitorTab?: 'dia' | 'dieta' | 'historico';
  selectedDate?: string;
  onChangeDate?: (date: string) => void;
  quickFoodRequest?: { food: FoodItem; nonce: number } | null;
  onConsumeQuickFoodRequest?: () => void;
  autoFocusAiLogger?: boolean;
}

const FOOD_CATEGORIES = [
  'all',
  'Proteínas',
  'Carboidratos',
  'Frutas',
  'Vegetais',
  'Gorduras',
  'Laticínios',
  'Suplementos',
  'Bebidas',
] as const;

const getDefaultPeriodByTime = (): MealPeriod => {
  const hour = new Date().getHours();
  if (hour < 11) return 'cafe';
  if (hour < 15) return 'almoco';
  if (hour < 19) return 'lanches';
  return 'jantar';
};

export const MealMonitor: React.FC<MealMonitorProps> = ({
  store: _store,
  student,
  onUpdateStore,
  onOpenCalculator,
  readOnly = false,
  previewMode = false,
  initialMonitorTab = 'dia',
  selectedDate: controlledDate,
  onChangeDate,
  quickFoodRequest,
  onConsumeQuickFoodRequest,
  autoFocusAiLogger = false,
}) => {
  const todayISO = useMemo(() => getLocalDateISO(), []);
  const [internalDate, setInternalDate] = useState<string>(todayISO);
  const selectedDate = controlledDate || internalDate;
  const setSelectedDate = (updater: string | ((prev: string) => string)) => {
    const next = typeof updater === 'function' ? updater(selectedDate) : updater;
    if (onChangeDate) {
      onChangeDate(next);
    } else {
      setInternalDate(next);
    }
  };
  const [monitorTab, setMonitorTab] = useState<'dia' | 'dieta' | 'historico'>(initialMonitorTab);
  const [historyDays, setHistoryDays] = useState<7 | 14>(7);
  const [selectedOptionBySlot, setSelectedOptionBySlot] = useState<Record<string, string>>({});
  const [expandedMeals, setExpandedMeals] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setExpandedMeals({});
  }, [selectedDate]);

  useEffect(() => {
    setMonitorTab(initialMonitorTab);
  }, [initialMonitorTab]);

  useEffect(() => {
    if (!student?.id || readOnly) return;
    let active = true;
    void registerPushNotificationServiceWorker();
    void fetchStudentDietFromServer(student.id).then((serverDiet) => {
      if (!active || !serverDiet) return;
      if (
        serverDiet.published &&
        JSON.stringify(student.dietPlan || null) !== JSON.stringify(serverDiet)
      ) {
        const committed = updateStudentInStore(
          student.id,
          (st) => {
            st.dietPlan = serverDiet;
          },
          { skipRemoteSync: true, skipUpdatedAt: true }
        );
        onUpdateStore(committed);
      }
    });
    return () => {
      active = false;
    };
  }, [student.id]);

  // Food search & edit modal state
  const [foodModalState, setFoodModalState] = useState<{
    open: boolean;
    targetPeriod: MealPeriod;
    targetMealId?: string;
    targetCustomName?: string;
    editingItem?: MealFoodItem;
  }>({
    open: false,
    targetPeriod: 'cafe',
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [searchCategory, setSearchCategory] = useState<string>('all');
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [quantityInput, setQuantityInput] = useState<string>('100');
  const [selectedUnitIdx, setSelectedUnitIdx] = useState<number>(0);

  // Extra custom meal modal state
  const [extraMealModalOpen, setExtraMealModalOpen] = useState(false);
  const [extraMealName, setExtraMealName] = useState('Pré-treino');
  const [extraMealTime, setExtraMealTime] = useState('18:00');
  const [aiLoggerFocusNonce, setAiLoggerFocusNonce] = useState(0);

  useEffect(() => {
    if (autoFocusAiLogger && !readOnly) {
      setMonitorTab('dia');
      setAiLoggerFocusNonce((n) => n + 1);
    }
  }, [autoFocusAiLogger, readOnly]);

  // Student-side day-level food swap overrides (persisted locally for the student, applied when logging)
  const swapStorageKey = `teamjohn_diet_swaps_v1_${student.id}`;
  const [localSwapsBySlotItem, setLocalSwapsBySlotItem] = useState<Record<string, MealFoodItem>>(() => {
    if (readOnly || typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem(swapStorageKey);
      return raw ? (JSON.parse(raw) as Record<string, MealFoodItem>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    if (readOnly || typeof window === 'undefined') {
      setLocalSwapsBySlotItem({});
      return;
    }
    try {
      const raw = window.localStorage.getItem(swapStorageKey);
      setLocalSwapsBySlotItem(raw ? (JSON.parse(raw) as Record<string, MealFoodItem>) : {});
    } catch {
      setLocalSwapsBySlotItem({});
    }
  }, [swapStorageKey, readOnly]);

  useEffect(() => {
    if (readOnly || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(swapStorageKey, JSON.stringify(localSwapsBySlotItem));
    } catch {
      // ignore storage quota errors
    }
  }, [localSwapsBySlotItem, swapStorageKey, readOnly]);

  const [swapPickerState, setSwapPickerState] = useState<{
    slot: PrescribedMealSlot;
    item: MealFoodItem;
  } | null>(null);
  const [swapModalTab, setSwapModalTab] = useState<'equivalentes' | 'buscar'>('equivalentes');
  const [swapSearchQuery, setSwapSearchQuery] = useState('');
  const [swapSearchCategory, setSwapSearchCategory] = useState<string>('all');
  const [swapCustomFood, setSwapCustomFood] = useState<FoodItem | null>(null);
  const [swapCustomQty, setSwapCustomQty] = useState<string>('100');
  const [swapCustomUnitIdx, setSwapCustomUnitIdx] = useState<number>(0);
  const [versionModalOpen, setVersionModalOpen] = useState(false);
  const [isExportingDietPDF, setIsExportingDietPDF] = useState(false);
  const [prepVideoPreview, setPrepVideoPreview] = useState<{
    title: string;
    resolvedUrl: string;
    kind: 'direct' | 'youtube' | 'vimeo' | 'embed';
  } | null>(null);

  const macroGoal = student.macroGoal;
  const fiberGoal = macroGoal
    ? macroGoal.fiberG ?? suggestDefaultFiberGoal(macroGoal.calories)
    : null;

  // Water intake tracking metrics for selectedDate
  const waterTargetMl =
    student.waterTargetMl && student.waterTargetMl > 0 ? student.waterTargetMl : 3000;
  const consumedWaterMl = student.waterLogs?.[selectedDate] || 0;
  const waterProgressPct = Math.min(100, Math.round((consumedWaterMl / waterTargetMl) * 100));
  const isWaterGoalReached = waterTargetMl > 0 && consumedWaterMl >= waterTargetMl;
  const [isEditingWaterGoal, setIsEditingWaterGoal] = useState(false);
  const [waterTargetDraft, setWaterTargetDraft] = useState(String(waterTargetMl));

  useEffect(() => {
    setWaterTargetDraft(String(waterTargetMl));
  }, [waterTargetMl]);

  const handleAddWater = (deltaMl: number) => {
    if (readOnly) return;
    const nextConsumed = Math.max(0, consumedWaterMl + deltaMl);
    const committed = updateStudentInStore(student.id, (s) => {
      s.waterLogs = s.waterLogs || {};
      if (nextConsumed > 0) {
        s.waterLogs[selectedDate] = nextConsumed;
      } else {
        delete s.waterLogs[selectedDate];
      }
    });
    onUpdateStore(committed);
    if (deltaMl > 0) {
      appToast(`+${deltaMl} ml de água registrados! 💧`, 'success');
    }
  };

  const handleSaveWaterTarget = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseInt(waterTargetDraft, 10);
    if (!Number.isFinite(val) || val < 500 || val > 10000) {
      appToast('Informe uma meta diária válida entre 500 ml e 10.000 ml.', 'error');
      return;
    }
    const committed = updateStudentInStore(student.id, (s) => {
      s.waterTargetMl = val;
    });
    onUpdateStore(committed);
    setIsEditingWaterGoal(false);
    appToast('Meta diária de água atualizada!', 'success');
  };

  const hasUnseenCoachUpdate = Boolean(
    macroGoal?.updatedBy === 'coach' &&
      macroGoal?.coachUpdatedAt &&
      macroGoal.coachUpdatedAt !== student.nutritionGoalSeenAt
  );

  const totalCycleWeeks = useMemo(
    () =>
      student.dietPlan?.published
        ? getEffectiveCycleWeeksCount(student.dietPlan.scope, student.dietPlan.cycleWeeks)
        : 1,
    [student.dietPlan]
  );

  const autoWeekForDate = useMemo(
    () => getWeekIndexForDate(student.dietPlan, selectedDate),
    [student.dietPlan, selectedDate]
  );

  const [selectedCycleWeek, setSelectedCycleWeek] = useState<number>(autoWeekForDate);

  useEffect(() => {
    setSelectedCycleWeek(autoWeekForDate);
  }, [autoWeekForDate, student.id]);

  const activeCycleWeek = Math.min(
    Math.max(0, selectedCycleWeek),
    Math.max(0, totalCycleWeeks - 1)
  );

  const publishedWeeklySummary = useMemo(
    () =>
      student.dietPlan && student.dietPlan.published
        ? summarizeWeeklyDietPlan(student.dietPlan, undefined, activeCycleWeek)
        : null,
    [student.dietPlan, activeCycleWeek]
  );

  const publishedDietPlan =
    student.dietPlan &&
    student.dietPlan.published &&
    ((student.dietPlan.meals || []).length > 0 ||
      (publishedWeeklySummary?.configuredDaysCount || 0) > 0 ||
      Boolean(student.dietPlan.multiWeekPlans))
      ? student.dietPlan
      : null;

  const dietScopeBadge = useMemo(
    () => getDietScopeBadgeLabel(publishedDietPlan),
    [publishedDietPlan]
  );

  const hasUnseenDietPlan = Boolean(
    publishedDietPlan?.publishedAt && publishedDietPlan.publishedAt !== student.dietPlanSeenAt
  );

  const activeDietDayKey: DietDayKey = useMemo(
    () => getDietDayKeyFromDateISO(selectedDate),
    [selectedDate]
  );

  const todayDietDayKey: DietDayKey = useMemo(
    () => getDietDayKeyFromDateISO(todayISO),
    [todayISO]
  );

  const activeCycleDayType = useMemo(
    () => getCarbCycleDayType(publishedDietPlan, activeDietDayKey),
    [publishedDietPlan, activeDietDayKey]
  );

  const activeCycleTarget = useMemo(
    () => getCarbCycleTargetForDay(student, activeDietDayKey),
    [student, activeDietDayKey]
  );

  const activePrescribedMeals = useMemo(
    () => getDietMealsForDay(publishedDietPlan, activeDietDayKey, activeCycleWeek),
    [publishedDietPlan, activeDietDayKey, activeCycleWeek]
  );

  const activePrescribedDayNote = useMemo(
    () => getDietDayNote(publishedDietPlan, activeDietDayKey, activeCycleWeek),
    [publishedDietPlan, activeDietDayKey, activeCycleWeek]
  );

  const effectivePrescribedItems = useMemo(
    () =>
      activePrescribedMeals.flatMap((slot) => {
        const selectedKey = selectedOptionBySlot[slot.id] || 'main';
        const matchedOpt =
          selectedKey !== 'main'
            ? (slot.options || []).find((o) => o.id === selectedKey)
            : undefined;
        const baseItems = matchedOpt ? matchedOpt.items || [] : slot.items || [];
        return baseItems.map((item) => {
          const swapKey = `${selectedDate}::${slot.id}::${item.id}`;
          return localSwapsBySlotItem[swapKey] || item;
        });
      }),
    [activePrescribedMeals, selectedOptionBySlot, localSwapsBySlotItem, selectedDate]
  );

  const activePrescribedTotals = useMemo(
    () => sumMealItems(effectivePrescribedItems),
    [effectivePrescribedItems]
  );

  const activePrescribedMicros = useMemo(
    () => sumMicronutrients(effectivePrescribedItems, _store.customFoods || []),
    [effectivePrescribedItems, _store.customFoods]
  );

  const smartSwapSuggestions = useMemo(() => {
    if (!swapPickerState) return [];
    const customFoods = _store.customFoods || [];
    const approvedIds = swapPickerState.item.approvedSubstituteIds;
    if (approvedIds && approvedIds.length > 0) {
      const approved = findSmartFoodSubstitutions(swapPickerState.item, {
        customFoods,
        preferredIdsOnly: approvedIds,
        maxResults: 10,
      });
      if (approved.length > 0) return approved;
    }
    return findSmartFoodSubstitutions(swapPickerState.item, {
      customFoods,
      maxResults: 12,
    });
  }, [swapPickerState, _store.customFoods]);

  const swapSearchResults = useMemo(
    () =>
      searchFoodsLocal(
        swapSearchQuery,
        swapSearchCategory,
        1,
        40,
        [],
        _store.customFoods || []
      ).items,
    [swapSearchQuery, swapSearchCategory, _store.customFoods]
  );

  const parsedSwapCustomQty = parseFloat(swapCustomQty.replace(',', '.'));
  const activeSwapCustomUnit =
    swapCustomFood?.units[swapCustomUnitIdx] || swapCustomFood?.units[0];

  const swapCustomPreview = useMemo(() => {
    if (
      !swapPickerState ||
      !swapCustomFood ||
      !activeSwapCustomUnit ||
      !Number.isFinite(parsedSwapCustomQty) ||
      parsedSwapCustomQty <= 0
    ) {
      return null;
    }
    return calculateFoodNutrition(
      swapCustomFood,
      parsedSwapCustomQty,
      activeSwapCustomUnit.grams,
      activeSwapCustomUnit.label,
      swapPickerState.item.id
    );
  }, [swapPickerState, swapCustomFood, activeSwapCustomUnit, parsedSwapCustomQty]);

  // In-memory simulation state when readOnly previewing (never touches Firestore)
  const [previewMealLogs, setPreviewMealLogs] = useState<MealEntry[] | null>(null);
  const [previewMealNotes, setPreviewMealNotes] = useState<NonNullable<Student['mealNotes']> | null>(
    null
  );

  useEffect(() => {
    setPreviewMealLogs(null);
    setPreviewMealNotes(null);
  }, [student.id, readOnly]);

  const effectiveMealLogs = readOnly
    ? previewMealLogs ?? student.mealLogs ?? []
    : student.mealLogs ?? [];
  const effectiveMealNotes = readOnly
    ? previewMealNotes ?? student.mealNotes ?? {}
    : student.mealNotes ?? {};

  // Daily athlete nutrition notes state synced to selectedDate
  const savedDailyNote = effectiveMealNotes?.[selectedDate];
  const [dailyNoteText, setDailyNoteText] = useState<string>(savedDailyNote?.note || '');
  const [dailyNoteMood, setDailyNoteMood] = useState<DailyNutritionMood>(
    savedDailyNote?.adherenceMood || 'no_foco'
  );

  useEffect(() => {
    const entry = effectiveMealNotes?.[selectedDate];
    setDailyNoteText(entry?.note || '');
    setDailyNoteMood(entry?.adherenceMood || 'no_foco');
  }, [selectedDate, student.id, savedDailyNote?.updatedAt]);

  const daySummary = useMemo(
    () => summarizeDayMeals(effectiveMealLogs, selectedDate),
    [effectiveMealLogs, selectedDate]
  );

  const rangeSummary = useMemo(
    () => summarizeNutritionRange(student, historyDays),
    [student, historyDays]
  );

  const mergedCatalog = useMemo(
    () => getMergedFoodCatalog(_store.customFoods || []),
    [_store.customFoods]
  );

  const favoriteFoods = useMemo(() => {
    const favIds = student.favoriteFoodIds || [];
    return favIds
      .map((id) => mergedCatalog.find((f) => f.id === id) || findFoodById(id))
      .filter((item): item is FoodItem => Boolean(item));
  }, [student.favoriteFoodIds, mergedCatalog]);

  const recentFoods = useMemo(() => {
    const recIds = student.recentFoodIds || [];
    return recIds
      .map((id) => mergedCatalog.find((f) => f.id === id) || findFoodById(id))
      .filter((item): item is FoodItem => Boolean(item))
      .slice(0, 6);
  }, [student.recentFoodIds, mergedCatalog]);

  const searchResults = useMemo(
    () => searchFoodsLocal(searchQuery, searchCategory, 1, 50, [], _store.customFoods || []).items,
    [searchQuery, searchCategory, _store.customFoods]
  );

  // Best-effort background REST sync (offline-first: localStorage + Firestore remain primary)
  const syncMealEndpointBestEffort = (
    method: 'POST' | 'PUT' | 'DELETE',
    meal: MealEntry
  ) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const url = method === 'POST' ? '/api/refeicoes' : `/api/refeicoes/${encodeURIComponent(meal.id)}`;
    void fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body:
        method === 'DELETE'
          ? JSON.stringify({ studentId: student.id })
          : JSON.stringify({
              ...meal,
              studentId: student.id,
            }),
    }).catch(() => {
      // Offline / transient network errors are safely covered by Firestore + localStorage queue
    });
  };

  const handleDismissCoachBanner = () => {
    if (previewMode || readOnly || !macroGoal?.coachUpdatedAt) return;
    const committed = updateStudentInStore(
      student.id,
      (s) => {
        s.nutritionGoalSeenAt = macroGoal.coachUpdatedAt;
      },
      { immediate: true }
    );
    if (committed) onUpdateStore(committed);
  };

  const handleMarkDietPlanSeen = (openTab: boolean) => {
    if (openTab) {
      setMonitorTab('dieta');
    }
    if (previewMode || readOnly || !publishedDietPlan?.publishedAt) return;
    const committed = updateStudentInStore(
      student.id,
      (s) => {
        s.dietPlanSeenAt = publishedDietPlan.publishedAt;
      },
      { immediate: true }
    );
    if (committed) onUpdateStore(committed);
  };

  const handleExportPublishedDiet = async () => {
    if (!publishedDietPlan || isExportingDietPDF) return;
    setIsExportingDietPDF(true);
    try {
      const result = await exportPrescribedDietPDF(_store, student, publishedDietPlan);
      if (result.method !== 'cancelled') {
        appToast('PDF da dieta prescrita gerado!', 'success');
      }
    } catch (error) {
      console.error('Erro ao exportar a dieta prescrita:', error);
      appToast('Não foi possível gerar o PDF da dieta prescrita.', 'error');
    } finally {
      setIsExportingDietPDF(false);
    }
  };

  const handleSaveDailyNote = (
    overrideText?: string,
    overrideMood?: DailyNutritionMood,
    silent?: boolean
  ) => {
    const nextText = (overrideText !== undefined ? overrideText : dailyNoteText).trim();
    const nextMood = overrideMood || dailyNoteMood;
    const nowIso = new Date().toISOString();

    if (readOnly) {
      setPreviewMealNotes((prev) => {
        const notes = { ...(prev ?? student.mealNotes ?? {}) };
        if (!nextText && nextMood === 'no_foco') {
          delete notes[selectedDate];
        } else {
          notes[selectedDate] = {
            date: selectedDate,
            note: nextText,
            adherenceMood: nextMood,
            updatedAt: nowIso,
          };
        }
        return notes;
      });
      if (!silent) {
        appToast(
          nextText || nextMood !== 'no_foco'
            ? `Anotação simulada para ${selectedDate === todayISO ? 'Hoje' : formatDateBR(selectedDate)}!`
            : 'Anotação simulada limpa.',
          'success'
        );
      }
      return;
    }

    const committed = updateStudentInStore(
      student.id,
      (s) => {
        const notes = { ...(s.mealNotes || {}) };
        if (!nextText && nextMood === 'no_foco') {
          delete notes[selectedDate];
        } else {
          notes[selectedDate] = {
            date: selectedDate,
            note: nextText,
            adherenceMood: nextMood,
            updatedAt: nowIso,
          };
        }
        s.mealNotes = notes;
      },
      { immediate: true }
    );

    if (committed) {
      onUpdateStore(committed);
      if (!silent) {
        appToast(
          nextText || nextMood !== 'no_foco'
            ? `Anotação de ${selectedDate === todayISO ? 'Hoje' : formatDateBR(selectedDate)} salva!`
            : 'Anotação do dia limpa.',
          'success'
        );
      }
    }
  };

  const handleQuickTagDailyNote = (tag: string) => {
    const trimmed = dailyNoteText.trim();
    if (trimmed.toLowerCase().includes(tag.toLowerCase())) return;
    const next = trimmed ? `${trimmed}\n• ${tag}` : `• ${tag}`;
    setDailyNoteText(next);
  };

  const getSelectedSlotChoice = (slot: PrescribedMealSlot) => {
    const selectedKey = selectedOptionBySlot[slot.id] || 'main';
    let baseChoice: {
      key: string;
      label: string;
      items: MealFoodItem[];
      notes: string | undefined;
    };
    if (selectedKey !== 'main') {
      const matchedOpt = (slot.options || []).find((o) => o.id === selectedKey);
      if (matchedOpt) {
        baseChoice = {
          key: matchedOpt.id,
          label: matchedOpt.label,
          items: matchedOpt.items || [],
          notes: matchedOpt.notes,
        };
      } else {
        baseChoice = {
          key: 'main',
          label: 'Opção 1 (Principal)',
          items: slot.items || [],
          notes: undefined,
        };
      }
    } else {
      baseChoice = {
        key: 'main',
        label: 'Opção 1 (Principal)',
        items: slot.items || [],
        notes: undefined,
      };
    }

    const effectiveItems = baseChoice.items.map((item) => {
      const swapKey = `${selectedDate}::${slot.id}::${item.id}`;
      return localSwapsBySlotItem[swapKey] || item;
    });

    return {
      ...baseChoice,
      items: effectiveItems,
    };
  };

  const handleOpenPrepVideo = async (title: string, rawUrl: string) => {
    const clean = rawUrl.trim();
    if (!clean) return;
    try {
      const resolved = await resolveExerciseVideoForPlayback(clean);
      if (!resolved) {
        appToast('Vídeo de preparo não pôde ser reproduzido.', 'error');
        return;
      }
      setPrepVideoPreview({
        title,
        resolvedUrl: resolved.url,
        kind: resolved.kind,
      });
    } catch {
      appToast('Não foi possível abrir o vídeo de preparo.', 'error');
    }
  };

  const openSwapPicker = (slot: PrescribedMealSlot, item: MealFoodItem) => {
    setSwapPickerState({ slot, item });
    setSwapModalTab('equivalentes');
    setSwapSearchQuery('');
    setSwapSearchCategory('all');
    setSwapCustomFood(null);
    setSwapCustomQty('100');
    setSwapCustomUnitIdx(0);
  };

  const handleSelectCustomSwapFood = (food: FoodItem) => {
    setSwapCustomFood(food);
    setSwapCustomUnitIdx(0);
    const defaultUnit = food.units[0];
    const targetKcal = swapPickerState?.item.kcal || 0;
    if (defaultUnit && targetKcal > 0 && food.kcal > 0) {
      const targetGrams = (targetKcal / food.kcal) * 100;
      if (defaultUnit.grams <= 1) {
        const rounded = Math.max(5, Math.round(targetGrams / 5) * 5);
        setSwapCustomQty(String(rounded));
      } else {
        const units = Math.max(0.5, Math.round((targetGrams / defaultUnit.grams) * 2) / 2);
        setSwapCustomQty(String(units));
      }
    } else if (defaultUnit && defaultUnit.grams > 1) {
      setSwapCustomQty('1');
    } else {
      setSwapCustomQty('100');
    }
  };

  const handleApplyStudentSwap = (replacement: MealFoodItem) => {
    if (!swapPickerState) return;
    const swapKey = `${selectedDate}::${swapPickerState.slot.id}::${swapPickerState.item.id}`;
    setLocalSwapsBySlotItem((prev) => ({
      ...prev,
      [swapKey]: { ...replacement, id: swapPickerState.item.id },
    }));
    setSwapPickerState(null);
    appToast(
      readOnly
        ? `Troca simulada: ${replacement.foodName} (${replacement.quantity} ${replacement.unitLabel}).`
        : `Troca aplicada para hoje: ${replacement.foodName} (${replacement.quantity} ${replacement.unitLabel}). Toque em "Marcar como feito" para registrar no diário!`,
      'success'
    );
  };

  const handleFollowPrescribedMeal = (
    slot: PrescribedMealSlot,
    overrideItems?: MealFoodItem[],
    overrideLabel?: string
  ) => {
    const choice = getSelectedSlotChoice(slot);
    const itemsToLog = overrideItems ?? choice.items;
    if (!itemsToLog || itemsToLog.length === 0) {
      appToast('Esta opção não possui alimentos cadastrados.', 'info');
      return;
    }

    const clonedItems = cloneMealFoodItems(itemsToLog);

    if (readOnly) {
      const nowIso = new Date().toISOString();
      const baseLogs = [...effectiveMealLogs];
      const existingMatch = findMatchingLoggedMealForSlot(baseLogs, selectedDate, slot);
      const existingIdx = existingMatch
        ? baseLogs.findIndex((m) => m.id === existingMatch.id)
        : -1;
      if (existingIdx >= 0) {
        baseLogs[existingIdx] = {
          ...baseLogs[existingIdx],
          items: [...(baseLogs[existingIdx].items || []), ...clonedItems],
          updatedAt: nowIso,
        };
      } else {
        baseLogs.push({
          id: `meal_preview_${uid()}`,
          date: selectedDate,
          period: slot.period || 'extra',
          title: slot.title || MEAL_PERIOD_META[slot.period || 'extra'].label,
          time: slot.time || MEAL_PERIOD_META[slot.period || 'extra'].defaultTime,
          items: clonedItems,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
      setPreviewMealLogs(baseLogs);
      const slotTotals = sumMealItems(itemsToLog);
      appToast(
        `(Prévia) ${slot.title} marcada como feita (+${slotTotals.kcal} kcal).`,
        'success'
      );
      return;
    }

    let syncedMeal: MealEntry | null = null;
    let syncMethod: 'POST' | 'PUT' = 'POST';

    const committed = updateStudentInStore(
      student.id,
      (s) => {
        const logs = [...(s.mealLogs || [])];
        const nowIso = new Date().toISOString();
        if (publishedDietPlan?.publishedAt) {
          s.dietPlanSeenAt = publishedDietPlan.publishedAt;
        }

        const existingMatch = findMatchingLoggedMealForSlot(logs, selectedDate, slot);
        const existingIdx = existingMatch
          ? logs.findIndex((m) => m.id === existingMatch.id)
          : -1;

        if (existingIdx >= 0) {
          const target = {
            ...logs[existingIdx],
            items: [...(logs[existingIdx].items || []), ...clonedItems],
            updatedAt: nowIso,
          };
          logs[existingIdx] = target;
          syncedMeal = target;
          syncMethod = 'PUT';
        } else {
          const newMeal: MealEntry = {
            id: `meal_${uid()}`,
            date: selectedDate,
            period: slot.period || 'extra',
            title: slot.title || MEAL_PERIOD_META[slot.period || 'extra'].label,
            time: slot.time || MEAL_PERIOD_META[slot.period || 'extra'].defaultTime,
            items: clonedItems,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          logs.push(newMeal);
          syncedMeal = newMeal;
          syncMethod = 'POST';
        }

        s.mealLogs = logs;
      },
      { immediate: true }
    );

    if (committed) {
      onUpdateStore(committed);
      if (syncedMeal) syncMealEndpointBestEffort(syncMethod, syncedMeal);
      const slotTotals = sumMealItems(itemsToLog);
      const optionSuffix =
        (slot.options || []).length > 0
          ? ` (${overrideLabel || choice.label})`
          : '';
      appToast(
        `${slot.title}${optionSuffix} registrada em ${
          selectedDate === todayISO ? 'Hoje' : formatDateBR(selectedDate)
        } (+${slotTotals.kcal} kcal)!`,
        'success'
      );
    }
  };

  const handleCommitAIMeal = (period: MealPeriod, title: string, items: MealFoodItem[]) => {
    if (readOnly || !items || items.length === 0) return;

    let syncedMeal: MealEntry | null = null;
    let syncMethod: 'POST' | 'PUT' = 'POST';

    const committed = updateStudentInStore(
      student.id,
      (s) => {
        const logs = [...(s.mealLogs || [])];
        const nowIso = new Date().toISOString();
        const existingIdx =
          period !== 'extra'
            ? logs.findIndex((m) => m.date === selectedDate && m.period === period)
            : -1;

        if (existingIdx >= 0) {
          const updated: MealEntry = {
            ...logs[existingIdx],
            items: [...(logs[existingIdx].items || []), ...items],
            updatedAt: nowIso,
          };
          logs[existingIdx] = updated;
          syncedMeal = updated;
          syncMethod = 'PUT';
        } else {
          const newMeal: MealEntry = {
            id: `meal_${uid()}`,
            date: selectedDate,
            period,
            title: title || MEAL_PERIOD_META[period].label,
            time: MEAL_PERIOD_META[period].defaultTime,
            items,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          logs.push(newMeal);
          syncedMeal = newMeal;
          syncMethod = 'POST';
        }

        s.mealLogs = logs;
      },
      { immediate: true }
    );

    if (committed) {
      onUpdateStore(committed);
      if (syncedMeal) syncMealEndpointBestEffort(syncMethod, syncedMeal);
      const addedTotals = sumMealItems(items);
      const projectedKcal = daySummary.totals.kcal + addedTotals.kcal;
      const goalNote =
        macroGoal && macroGoal.calories > 0
          ? projectedKcal >= macroGoal.calories
            ? ' Meta calórica atingida!'
            : ` Faltam ${macroGoal.calories - projectedKcal} kcal para a meta.`
          : '';
      appToast(
        `IA registrou ${items.length} ${items.length === 1 ? 'item' : 'itens'} em ${
          title || MEAL_PERIOD_META[period].label
        } (+${addedTotals.kcal} kcal).${goalNote}`,
        'success'
      );
    }
  };

  const handleFollowAllRemainingMeals = () => {
    if (!publishedDietPlan) return;
    const pendingSlots = activePrescribedMeals.filter((slot) => {
      const choice = getSelectedSlotChoice(slot);
      return (
        choice.items.length > 0 &&
        !isPrescribedSlotLoggedOnDate(effectiveMealLogs, selectedDate, slot)
      );
    });
    if (pendingSlots.length === 0) {
      appToast('Todas as refeições deste dia já foram registradas!', 'info');
      return;
    }

    if (readOnly) {
      const nowIso = new Date().toISOString();
      const baseLogs = [...effectiveMealLogs];
      pendingSlots.forEach((slot) => {
        const choice = getSelectedSlotChoice(slot);
        const clonedItems = cloneMealFoodItems(choice.items);
        const existingMatch = findMatchingLoggedMealForSlot(baseLogs, selectedDate, slot);
        const existingIdx = existingMatch
          ? baseLogs.findIndex((m) => m.id === existingMatch.id)
          : -1;
        if (existingIdx >= 0) {
          baseLogs[existingIdx] = {
            ...baseLogs[existingIdx],
            items: [...(baseLogs[existingIdx].items || []), ...clonedItems],
            updatedAt: nowIso,
          };
        } else {
          baseLogs.push({
            id: `meal_preview_${uid()}`,
            date: selectedDate,
            period: slot.period || 'extra',
            title: slot.title || MEAL_PERIOD_META[slot.period || 'extra'].label,
            time: slot.time || MEAL_PERIOD_META[slot.period || 'extra'].defaultTime,
            items: clonedItems,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
      });
      setPreviewMealLogs(baseLogs);
      appToast(
        `(Prévia) ${pendingSlots.length} refeição(ões) marcada(s) como feita(s)!`,
        'success'
      );
      return;
    }

    const syncedMeals: { method: 'POST' | 'PUT'; meal: MealEntry }[] = [];

    const committed = updateStudentInStore(
      student.id,
      (s) => {
        const logs = [...(s.mealLogs || [])];
        const nowIso = new Date().toISOString();
        if (publishedDietPlan.publishedAt) {
          s.dietPlanSeenAt = publishedDietPlan.publishedAt;
        }

        pendingSlots.forEach((slot) => {
          const choice = getSelectedSlotChoice(slot);
          const clonedItems = cloneMealFoodItems(choice.items);
          const existingMatch = findMatchingLoggedMealForSlot(logs, selectedDate, slot);
          const existingIdx = existingMatch
            ? logs.findIndex((m) => m.id === existingMatch.id)
            : -1;

          if (existingIdx >= 0) {
            const target = {
              ...logs[existingIdx],
              items: [...(logs[existingIdx].items || []), ...clonedItems],
              updatedAt: nowIso,
            };
            logs[existingIdx] = target;
            syncedMeals.push({ method: 'PUT', meal: target });
          } else {
            const newMeal: MealEntry = {
              id: `meal_${uid()}`,
              date: selectedDate,
              period: slot.period || 'extra',
              title: slot.title || MEAL_PERIOD_META[slot.period || 'extra'].label,
              time: slot.time || MEAL_PERIOD_META[slot.period || 'extra'].defaultTime,
              items: clonedItems,
              createdAt: nowIso,
              updatedAt: nowIso,
            };
            logs.push(newMeal);
            syncedMeals.push({ method: 'POST', meal: newMeal });
          }
        });

        s.mealLogs = logs;
      },
      { immediate: true }
    );

    if (committed) {
      onUpdateStore(committed);
      syncedMeals.forEach((entry) => syncMealEndpointBestEffort(entry.method, entry.meal));
      appToast(
        `${pendingSlots.length} refeição(ões) da dieta registrada(s) no seu diário!`,
        'success'
      );
    }
  };

  const handleToggleFavoriteFood = (foodId: string) => {
    const committed = updateStudentInStore(
      student.id,
      (s) => {
        const cur = s.favoriteFoodIds || [];
        if (cur.includes(foodId)) {
          s.favoriteFoodIds = cur.filter((id) => id !== foodId);
        } else {
          s.favoriteFoodIds = [foodId, ...cur].slice(0, 25);
        }
      },
      { immediate: true }
    );
    if (committed) onUpdateStore(committed);
  };

  const openAddFoodModal = (
    period: MealPeriod,
    mealId?: string,
    customName?: string
  ) => {
    setFoodModalState({
      open: true,
      targetPeriod: period,
      targetMealId: mealId,
      targetCustomName: customName,
      editingItem: undefined,
    });
    setSearchQuery('');
    setSearchCategory('all');
    setSelectedFood(null);
    setQuantityInput('100');
    setSelectedUnitIdx(0);
  };

  const openEditFoodModal = (meal: MealEntry, item: MealFoodItem) => {
    let food =
      mergedCatalog.find((f) => f.id === item.foodId) || findFoodById(item.foodId);
    if (!food) {
      // Synthesize a temporary FoodItem for coach-created custom foods so quantity can still be adjusted
      const eq = Math.max(1, item.gramsEquivalent || 100);
      const scale = 100 / eq;
      food = {
        id: item.foodId,
        name: item.foodName,
        category: 'Suplementos',
        kcal: Math.round(item.kcal * scale),
        protein: Math.round(item.protein * scale * 10) / 10,
        carbs: Math.round(item.carbs * scale * 10) / 10,
        fat: Math.round(item.fat * scale * 10) / 10,
        fiber: Math.round(item.fiber * scale * 10) / 10,
        units: [{ label: item.unitLabel || 'porção', grams: item.unitGrams || eq }],
      };
    }
    const unitIdx = Math.max(
      0,
      food.units.findIndex((u) => u.label === item.unitLabel)
    );
    setFoodModalState({
      open: true,
      targetPeriod: meal.period,
      targetMealId: meal.id,
      targetCustomName: meal.title,
      editingItem: item,
    });
    setSelectedFood(food);
    setQuantityInput(String(item.quantity));
    setSelectedUnitIdx(unitIdx);
  };

  const handleSelectFoodForPreview = (food: FoodItem) => {
    setSelectedFood(food);
    setSelectedUnitIdx(0);
    const defaultUnit = food.units[0];
    if (defaultUnit && defaultUnit.grams > 1) {
      setQuantityInput('1');
    } else {
      setQuantityInput('100');
    }
  };

  useEffect(() => {
    if (!quickFoodRequest || readOnly) return;
    const period = getDefaultPeriodByTime();
    const existing = daySummary.meals.find((m) => m.period === period);
    setMonitorTab('dia');
    setFoodModalState({
      open: true,
      targetPeriod: period,
      targetMealId: existing?.id,
      targetCustomName: existing?.title,
      editingItem: undefined,
    });
    handleSelectFoodForPreview(quickFoodRequest.food);
    onConsumeQuickFoodRequest?.();
  }, [quickFoodRequest?.nonce]);

  const parsedQty = parseFloat(quantityInput.replace(',', '.'));
  const activeUnit = selectedFood?.units[selectedUnitIdx] || selectedFood?.units[0];

  const livePreview = useMemo(() => {
    if (!selectedFood || !activeUnit || !Number.isFinite(parsedQty) || parsedQty <= 0) {
      return null;
    }
    return calculateFoodNutrition(
      selectedFood,
      parsedQty,
      activeUnit.grams,
      activeUnit.label,
      foodModalState.editingItem?.id
    );
  }, [selectedFood, activeUnit, parsedQty, foodModalState.editingItem?.id]);

  const handleConfirmFood = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFood || !activeUnit) return;
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      appToast('Informe uma quantidade maior que zero.', 'error');
      return;
    }

    const computedItem = calculateFoodNutrition(
      selectedFood,
      parsedQty,
      activeUnit.grams,
      activeUnit.label,
      foodModalState.editingItem?.id
    );
    if (!computedItem) {
      appToast('Quantidade inválida.', 'error');
      return;
    }

    let syncedMeal: MealEntry | null = null;
    let syncMethod: 'POST' | 'PUT' = 'POST';

    const committed = updateStudentInStore(
      student.id,
      (s) => {
        const logs = [...(s.mealLogs || [])];
        const nowIso = new Date().toISOString();

        // Update recent foods list
        const prevRecents = (s.recentFoodIds || []).filter((id) => id !== selectedFood.id);
        s.recentFoodIds = [selectedFood.id, ...prevRecents].slice(0, 12);

        let mealIdx = -1;
        if (foodModalState.targetMealId) {
          mealIdx = logs.findIndex((m) => m.id === foodModalState.targetMealId);
        }
        if (mealIdx < 0 && foodModalState.targetPeriod !== 'extra') {
          mealIdx = logs.findIndex(
            (m) => m.date === selectedDate && m.period === foodModalState.targetPeriod
          );
        }

        if (mealIdx >= 0) {
          const targetMeal = { ...logs[mealIdx], items: [...(logs[mealIdx].items || [])] };
          if (foodModalState.editingItem) {
            const itemIdx = targetMeal.items.findIndex(
              (it) => it.id === foodModalState.editingItem?.id
            );
            if (itemIdx >= 0) {
              targetMeal.items[itemIdx] = computedItem;
            } else {
              targetMeal.items.push(computedItem);
            }
          } else {
            targetMeal.items.push(computedItem);
          }
          targetMeal.updatedAt = nowIso;
          logs[mealIdx] = targetMeal;
          syncedMeal = targetMeal;
          syncMethod = 'PUT';
        } else {
          const newMeal: MealEntry = {
            id: foodModalState.targetMealId || `meal_${uid()}`,
            date: selectedDate,
            period: foodModalState.targetPeriod,
            title:
              foodModalState.targetCustomName ||
              MEAL_PERIOD_META[foodModalState.targetPeriod].label,
            time: MEAL_PERIOD_META[foodModalState.targetPeriod].defaultTime,
            items: [computedItem],
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          logs.push(newMeal);
          syncedMeal = newMeal;
          syncMethod = 'POST';
        }

        s.mealLogs = logs;
      },
      { immediate: true }
    );

    if (committed) {
      onUpdateStore(committed);
      if (syncedMeal) syncMealEndpointBestEffort(syncMethod, syncedMeal);
      appToast(
        foodModalState.editingItem
          ? `${selectedFood.name} atualizado!`
          : `${selectedFood.name} adicionado (+${computedItem.kcal} kcal)`,
        'success'
      );
    }

    setFoodModalState({ open: false, targetPeriod: 'cafe' });
  };

  const handleDeleteFoodItem = async (meal: MealEntry, item: MealFoodItem) => {
    const ok = await appConfirm(
      `Remover "${item.foodName}" (${item.kcal} kcal) desta refeição?`,
      { title: 'Remover Alimento', confirmLabel: 'Remover', danger: true }
    );
    if (!ok) return;

    let updatedOrDeletedMeal: MealEntry = meal;
    let deletedEntireMeal = false;

    const committed = updateStudentInStore(
      student.id,
      (s) => {
        const logs = [...(s.mealLogs || [])];
        const idx = logs.findIndex((m) => m.id === meal.id);
        if (idx < 0) return;

        const nextItems = (logs[idx].items || []).filter((it) => it.id !== item.id);
        if (nextItems.length === 0 && logs[idx].period === 'extra') {
          deletedEntireMeal = true;
          logs.splice(idx, 1);
        } else {
          const nextMeal: MealEntry = {
            ...logs[idx],
            items: nextItems,
            updatedAt: new Date().toISOString(),
          };
          logs[idx] = nextMeal;
          updatedOrDeletedMeal = nextMeal;
        }
        s.mealLogs = logs;
      },
      { immediate: true }
    );

    if (committed) {
      onUpdateStore(committed);
      syncMealEndpointBestEffort(deletedEntireMeal ? 'DELETE' : 'PUT', updatedOrDeletedMeal);
      appToast('Alimento removido e totais recalculados.', 'info');
    }
  };

  const handleCreateExtraMeal = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = extraMealName.trim() || 'Refeição Extra';
    const nowIso = new Date().toISOString();
    const newMeal: MealEntry = {
      id: `meal_${uid()}`,
      date: selectedDate,
      period: 'extra',
      title: trimmedName,
      time: extraMealTime || '18:00',
      items: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const committed = updateStudentInStore(
      student.id,
      (s) => {
        s.mealLogs = [...(s.mealLogs || []), newMeal];
      },
      { immediate: true }
    );

    if (committed) {
      onUpdateStore(committed);
      syncMealEndpointBestEffort('POST', newMeal);
    }

    setExtraMealModalOpen(false);
    openAddFoodModal('extra', newMeal.id, trimmedName);
  };

  const handleDeleteExtraMeal = async (meal: MealEntry) => {
    const ok = await appConfirm(
      `Excluir a refeição "${meal.title || 'Refeição Extra'}" e todos os seus itens?`,
      { title: 'Excluir Refeição', confirmLabel: 'Excluir', danger: true }
    );
    if (!ok) return;

    const committed = updateStudentInStore(
      student.id,
      (s) => {
        s.mealLogs = (s.mealLogs || []).filter((m) => m.id !== meal.id);
      },
      { immediate: true }
    );

    if (committed) {
      onUpdateStore(committed);
      syncMealEndpointBestEffort('DELETE', meal);
      appToast('Refeição removida.', 'info');
    }
  };

  // Calorie progress ring metrics
  const goalKcal = macroGoal?.calories && macroGoal.calories > 0 ? macroGoal.calories : null;
  const kcalPct = goalKcal
    ? Math.min(100, Math.round((daySummary.totals.kcal / goalKcal) * 100))
    : 0;
  const remainingKcal = goalKcal ? goalKcal - daySummary.totals.kcal : null;
  const ringRadius = 36;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference - (kcalPct / 100) * ringCircumference;

  const extraMealsForDay = daySummary.meals.filter((m) => m.period === 'extra');

  return (
    <div className="space-y-4 pb-20 sm:pb-6 relative">
      {/* Coach Goal Update Banner */}
      {!previewMode && hasUnseenCoachUpdate && macroGoal && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-[#1c281f] to-[#150c0c] border border-emerald-500/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg animate-fade-in">
          <div className="flex items-start gap-3">
            <span className="p-2 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0">
              <Bell className="w-5 h-5" />
            </span>
            <div className="space-y-1">
              <strong className="text-sm font-bold text-emerald-300 block">
                Seu treinador atualizou sua meta nutricional!
              </strong>
              <p className="text-xs text-[#f2e8d2] tabular-nums">
                Nova meta: <strong>{macroGoal.calories} kcal/dia</strong> ({macroGoal.proteinG}g P ·{' '}
                {macroGoal.carbsG}g C · {macroGoal.fatG}g G
                {fiberGoal ? ` · ${fiberGoal}g Fibras` : ''})
              </p>
              {macroGoal.coachNote && (
                <p className="text-xs text-emerald-200/90 italic">
                  &ldquo;{macroGoal.coachNote}&rdquo;
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismissCoachBanner}
            className="min-h-[48px] px-4 py-2 rounded-xl bg-emerald-500 text-[#0c1a10] font-bold text-xs hover:brightness-110 cursor-pointer shrink-0 flex items-center justify-center gap-1.5"
          >
            <Check className="w-4 h-4" />
            <span>Entendido</span>
          </button>
        </div>
      )}

      {/* Coach Posted Diet Plan Banner */}
      {!previewMode && hasUnseenDietPlan && publishedDietPlan && publishedWeeklySummary && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-[#241b0f] to-[#150c0c] border border-[#d9ac3c] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg animate-fade-in">
          <div className="flex items-start gap-3">
            <span className="p-2 rounded-xl bg-[#d9ac3c]/20 text-[#d9ac3c] border border-[#d9ac3c]/40 shrink-0">
              <ClipboardList className="w-5 h-5" />
            </span>
            <div className="space-y-1">
              <strong className="text-sm font-bold text-[#d9ac3c] block">
                Seu treinador postou sua dieta ({dietScopeBadge}) para você seguir!
              </strong>
              <p className="text-xs text-[#f2e8d2] tabular-nums">
                <strong>
                  {publishedDietPlan.title ||
                    DIET_PLAN_SCOPE_META[publishedDietPlan.scope || 'semanal'].defaultTitle}
                </strong>{' '}
                ·{' '}
                {totalCycleWeeks > 1
                  ? `${totalCycleWeeks} semanas · `
                  : publishedDietPlan.scope === 'diario'
                  ? 'Protocolo diário · '
                  : `${publishedWeeklySummary.configuredDaysCount}/7 dias · `}
                Média <strong>{publishedWeeklySummary.averages.kcal} kcal/dia</strong> (P{' '}
                {publishedWeeklySummary.averages.protein}g · C{' '}
                {publishedWeeklySummary.averages.carbs}g · G {publishedWeeklySummary.averages.fat}g)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleMarkDietPlanSeen(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 cursor-pointer flex items-center gap-1.5"
            >
              <ClipboardList className="w-4 h-4" />
              <span>Ver Dieta</span>
            </button>
            <button
              type="button"
              onClick={() => handleMarkDietPlanSeen(false)}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] text-xs font-semibold cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* Sub-navigation: Diário & IA (Emerald) | Dieta Postada (Gold) | Histórico (Sky) */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2 p-1 rounded-2xl bg-[#110909] border border-[#3b1b18]">
        <button
          type="button"
          onClick={() => setMonitorTab('dia')}
          className={`min-h-[48px] px-1.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition-all cursor-pointer ${
            monitorTab === 'dia'
              ? 'bg-[#102219] text-[#34d399] border border-[#34d399]/60 shadow-sm'
              : 'text-[#ab9a86] hover:text-[#f2e8d2]'
          }`}
        >
          <Mic className="w-4 h-4 shrink-0" />
          <span className="truncate">Diário & IA</span>
        </button>
        <button
          type="button"
          onClick={() => handleMarkDietPlanSeen(true)}
          className={`min-h-[48px] px-1.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition-all cursor-pointer relative ${
            monitorTab === 'dieta'
              ? 'bg-[#241b0f] text-[#d9ac3c] border border-[#d9ac3c]/60 shadow-sm'
              : 'text-[#ab9a86] hover:text-[#f2e8d2]'
          }`}
        >
          <ClipboardList className="w-4 h-4 shrink-0" />
          <span className="truncate">
            <span className="sm:hidden">Dieta</span>
            <span className="hidden sm:inline">Dieta Postada</span>
          </span>
          {publishedDietPlan && (
            <span
              className={`px-1.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-bold shrink-0 ${
                hasUnseenDietPlan
                  ? 'bg-emerald-500 text-[#0c1a10]'
                  : 'bg-[#d9ac3c]/20 text-[#d9ac3c]'
              }`}
            >
              {hasUnseenDietPlan
                ? 'Nova'
                : publishedDietPlan.scope === 'diario'
                ? 'Diário'
                : totalCycleWeeks > 1
                ? `${totalCycleWeeks}sem`
                : `${publishedWeeklySummary?.configuredDaysCount || 7}d`}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setMonitorTab('historico')}
          className={`min-h-[48px] px-1.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition-all cursor-pointer ${
            monitorTab === 'historico'
              ? 'bg-[#0e1e2b] text-[#38bdf8] border border-[#38bdf8]/60 shadow-sm'
              : 'text-[#ab9a86] hover:text-[#f2e8d2]'
          }`}
        >
          <History className="w-4 h-4 shrink-0" />
          <span className="truncate">
            Histórico{rangeSummary.loggedDaysCount > 0 ? ` (${rangeSummary.loggedDaysCount}d)` : ''}
          </span>
        </button>
      </div>

      {monitorTab === 'dia' ? (
        <>
          {/* Date Selector Bar */}
          <div className="flex items-center justify-between gap-2 p-2 rounded-2xl bg-[#150c0c] border border-[#3b1b18]">
            <button
              type="button"
              onClick={() => setSelectedDate((prev) => shiftLocalDateISO(prev, -1))}
              className="min-w-[48px] min-h-[48px] rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] flex items-center justify-center cursor-pointer"
              aria-label="Dia anterior"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <div className="flex flex-wrap items-center justify-center gap-2 flex-1 min-w-0">
              <div className="flex items-center gap-1.5 px-2">
                <Calendar className="w-4 h-4 text-[#d9ac3c] shrink-0" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => {
                    if (e.target.value) setSelectedDate(e.target.value);
                  }}
                  className="bg-transparent text-base sm:text-sm font-bold text-[#f2e8d2] focus:outline-none cursor-pointer tabular-nums"
                  aria-label="Selecionar data"
                />
              </div>
              {selectedDate !== todayISO && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayISO)}
                  className="px-3 py-1.5 min-h-[36px] rounded-lg bg-[#d9ac3c]/15 border border-[#d9ac3c]/50 text-[#d9ac3c] text-xs font-bold cursor-pointer hover:bg-[#d9ac3c]/25"
                >
                  Ir para Hoje
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSelectedDate((prev) => shiftLocalDateISO(prev, 1))}
              className="min-w-[48px] min-h-[48px] rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] flex items-center justify-center cursor-pointer"
              aria-label="Próximo dia"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          {/* Quick Follow Strip for Coach's Posted Diet inside Daily View */}
          {publishedDietPlan && (
            <div className="p-3.5 rounded-2xl bg-[#160d0d] border border-[#d9ac3c]/50 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <strong className="text-xs font-bold text-[#d9ac3c] flex flex-wrap items-center gap-1.5">
                    <ClipboardList className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {publishedDietPlan.title || 'Dieta Postada'} (
                      {publishedDietPlan.scope === 'diario'
                        ? 'Diário'
                        : `${totalCycleWeeks > 1 ? `Sem ${activeCycleWeek + 1} · ` : ''}${DIET_DAY_META[activeDietDayKey].label}`}
                      )
                    </span>
                    <span className="px-1.5 py-0.5 rounded-full bg-[#d9ac3c]/15 border border-[#d9ac3c]/40 text-[10px] font-bold text-[#d9ac3c]">
                      {dietScopeBadge}
                    </span>
                  </strong>
                  <span className="text-[11px] text-[#ab9a86] block tabular-nums">
                    {
                      activePrescribedMeals.filter((m) =>
                        isPrescribedSlotLoggedOnDate(effectiveMealLogs, selectedDate, m)
                      ).length
                    }{' '}
                    de {activePrescribedMeals.length} refeições registradas neste dia
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMonitorTab('dieta')}
                  className="min-h-[36px] px-3 rounded-lg bg-[#211510] border border-[#d9ac3c]/50 hover:border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] cursor-pointer"
                >
                  Ver dieta ({dietScopeBadge})
                </button>
              </div>

              {!readOnly && (
                <div className="flex flex-wrap gap-1.5">
                  {activePrescribedMeals
                    .filter(
                      (slot) =>
                        (slot.items || []).length > 0 ||
                        (slot.options || []).some((opt) => (opt.items || []).length > 0)
                    )
                    .map((slot) => {
                      const logged = isPrescribedSlotLoggedOnDate(
                        effectiveMealLogs,
                        selectedDate,
                        slot
                      );
                      const choice = getSelectedSlotChoice(slot);
                      const slotTotals = sumMealItems(choice.items);
                      const optionsCount = (slot.options || []).filter(
                        (opt) => (opt.items || []).length > 0
                      ).length;
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => handleFollowPrescribedMeal(slot)}
                          className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors tabular-nums ${
                            logged
                              ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                              : 'bg-[#211312] border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2]'
                          }`}
                          title={
                            logged
                              ? 'Já registrada hoje (clique para adicionar novamente)'
                              : 'Registrar os alimentos desta refeição no dia'
                          }
                        >
                          {logged ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          ) : (
                            <Plus className="w-3.5 h-3.5 text-[#d9ac3c] shrink-0" />
                          )}
                          <span>{slot.title}</span>
                          <span className="text-[10px] opacity-75">
                            ({slotTotals.kcal} kcal
                            {optionsCount > 0 ? ` · ${optionsCount + 1} opções` : ''})
                          </span>
                        </button>
                      );
                    })}
                </div>
              )}
            </div>
          )}

          {/* Daily Nutrition Summary Card */}
          <div className="card-viking p-4 sm:p-5 border-[#d9ac3c]/60 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                {/* Progress Ring */}
                <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                  <svg className="w-24 h-24 -rotate-90" viewBox="0 0 88 88">
                    <circle
                      cx="44"
                      cy="44"
                      r={ringRadius}
                      fill="none"
                      stroke="#2a1614"
                      strokeWidth="8"
                    />
                    <circle
                      cx="44"
                      cy="44"
                      r={ringRadius}
                      fill="none"
                      stroke={
                        goalKcal && daySummary.totals.kcal > goalKcal * 1.15
                          ? '#f87171'
                          : '#d9ac3c'
                      }
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={goalKcal ? ringDashOffset : ringCircumference * 0.25}
                      className="transition-all duration-500"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center tabular-nums">
                    <strong className="font-cinzel text-lg font-bold text-[#f2e8d2] leading-none">
                      {goalKcal ? `${kcalPct}%` : daySummary.totals.kcal}
                    </strong>
                    <span className="text-[10px] text-[#ab9a86] mt-0.5">
                      {goalKcal ? 'da meta' : 'kcal'}
                    </span>
                  </div>
                </div>

                <div className="min-w-0 space-y-1">
                  <span className="text-xs font-semibold text-[#ab9a86] block">
                    {selectedDate === todayISO ? 'Consumo de Hoje' : `Consumo em ${formatDateBR(selectedDate)}`}
                  </span>
                  <div className="flex items-baseline gap-1.5 flex-wrap tabular-nums">
                    <strong className="font-cinzel text-2xl sm:text-3xl font-bold text-[#f2e8d2]">
                      {daySummary.totals.kcal}
                    </strong>
                    {goalKcal ? (
                      <span className="text-sm text-[#ab9a86] font-semibold">
                        / {goalKcal} kcal
                      </span>
                    ) : (
                      <span className="text-sm text-[#d9ac3c] font-semibold">kcal consumidas</span>
                    )}
                  </div>
                  <p className="text-xs tabular-nums">
                    {remainingKcal !== null ? (
                      remainingKcal >= 0 ? (
                        <span className="text-emerald-400 font-semibold">
                          Restam {remainingKcal} kcal para a meta diária
                        </span>
                      ) : (
                        <span className="text-[#f87171] font-semibold">
                          +{Math.abs(remainingKcal)} kcal acima da meta diária
                        </span>
                      )
                    ) : (
                      <span className="text-[#ab9a86]">
                        Sem meta diária definida — exibindo apenas o total consumido.
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenCalculator}
                className="w-full sm:w-auto min-h-[48px] px-4 py-2.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 hover:border-[#d9ac3c] hover:bg-[#2a1917] text-[#d9ac3c] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors shrink-0"
              >
                <Calculator className="w-4 h-4" />
                <span>{goalKcal ? 'Recalcular meta' : 'Definir meta na Calculadora'}</span>
              </button>
            </div>

            {goalKcal && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-[#ab9a86] font-semibold">
                    Progresso do Objetivo Diário
                  </span>
                  <span className="font-bold text-[#d9ac3c]">
                    {kcalPct}% ({daySummary.totals.kcal} / {goalKcal} kcal)
                  </span>
                </div>
                <div
                  className="w-full h-2.5 rounded-full bg-[#160d0d] border border-[#3b1b18] overflow-hidden"
                  role="progressbar"
                  aria-valuenow={daySummary.totals.kcal}
                  aria-valuemin={0}
                  aria-valuemax={goalKcal}
                  aria-label="Progresso do objetivo calórico diário"
                >
                  <motion.div
                    className="h-full rounded-full"
                    initial={{ width: 0 }}
                    animate={{
                      width: `${Math.min(100, Math.max(0, kcalPct))}%`,
                      backgroundColor:
                        daySummary.totals.kcal > goalKcal * 1.15
                          ? '#f87171'
                          : kcalPct >= 85
                          ? '#34d399'
                          : '#d9ac3c',
                    }}
                    transition={{ type: 'spring', damping: 24, stiffness: 120, mass: 0.8 }}
                  />
                </div>
              </div>
            )}

            {/* Coach note reminder if present */}
            {macroGoal?.coachNote && (
              <div className="p-2.5 rounded-xl bg-[#160d0d] border border-[#34d399]/40 text-xs text-[#34d399]">
                <strong>Nota do treinador:</strong> {macroGoal.coachNote}
              </div>
            )}

            {/* Macro Progress Bars (Proteína, Carboidrato, Gordura, Fibras) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                {
                  label: 'Proteína',
                  consumed: daySummary.totals.protein,
                  target: macroGoal?.proteinG || null,
                  color: '#d9ac3c',
                  textClass: 'text-[#d9ac3c]',
                },
                {
                  label: 'Carboidrato',
                  consumed: daySummary.totals.carbs,
                  target: macroGoal?.carbsG || null,
                  color: '#6fa8bf',
                  textClass: 'text-[#6fa8bf]',
                },
                {
                  label: 'Gordura',
                  consumed: daySummary.totals.fat,
                  target: macroGoal?.fatG || null,
                  color: '#e67e22',
                  textClass: 'text-[#e67e22]',
                },
                {
                  label: 'Fibras',
                  consumed: daySummary.totals.fiber,
                  target: fiberGoal,
                  color: '#34d399',
                  textClass: 'text-emerald-400',
                },
              ].map((m) => {
                const pct = m.target && m.target > 0 ? Math.min(100, (m.consumed / m.target) * 100) : 0;
                return (
                  <div
                    key={m.label}
                    className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className={`font-bold ${m.textClass}`}>{m.label}</span>
                    </div>
                    <div className="text-sm font-bold text-[#f2e8d2] tabular-nums">
                      {m.consumed}g
                      {m.target ? (
                        <span className="text-xs font-normal text-[#ab9a86]"> / {m.target}g</span>
                      ) : null}
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#241312] overflow-hidden border border-[#3b1b18]">
                      <motion.div
                        className="h-full rounded-full"
                        initial={{ width: 0 }}
                        animate={{
                          width: `${m.target ? pct : m.consumed > 0 ? 100 : 0}%`,
                          backgroundColor: m.color,
                          boxShadow: pct >= 100 ? `0 0 10px ${m.color}80` : 'none',
                        }}
                        transition={{ type: 'spring', damping: 22, stiffness: 130, mass: 0.8 }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Water Intake Progress Bar inside Daily Nutrition Card */}
            <div className="p-3.5 rounded-xl bg-[#101922] border border-[#0284c7]/40 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-[#0284c7]/20 border border-[#0284c7]/50 flex items-center justify-center shrink-0">
                    <Droplet className="w-4 h-4 text-[#38bdf8] fill-[#38bdf8]/20" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-[#38bdf8] block">
                      Hidratação Diária & Ingestão de Água
                    </span>
                    <span className="text-[11px] text-[#ab9a86] block">
                      {consumedWaterMl} ml de {waterTargetMl} ml
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                      isWaterGoalReached
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                        : 'bg-[#0284c7]/20 text-[#38bdf8] border-[#0284c7]/50'
                    }`}
                  >
                    {isWaterGoalReached ? 'Meta Batida! 💧' : `${waterProgressPct}%`}
                  </span>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => setIsEditingWaterGoal((prev) => !prev)}
                      className="p-1 rounded-md text-[#ab9a86] hover:text-[#38bdf8] cursor-pointer transition-colors"
                      title="Ajustar meta de água"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {isEditingWaterGoal && !readOnly ? (
                <form onSubmit={handleSaveWaterTarget} className="flex items-center gap-2 pt-1">
                  <input
                    type="number"
                    step="100"
                    min="500"
                    max="10000"
                    value={waterTargetDraft}
                    onChange={(e) => setWaterTargetDraft(e.target.value)}
                    className="w-28 px-2.5 py-1 text-xs rounded-lg bg-[#160d0d] border border-[#0284c7]/60 text-[#f2e8d2] focus:outline-none"
                    placeholder="ml"
                  />
                  <button
                    type="button"
                    onClick={() => setIsEditingWaterGoal(false)}
                    className="px-2 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] text-[#ab9a86] text-[11px] cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded-lg bg-[#0284c7] hover:bg-[#0369a1] text-white text-[11px] font-bold cursor-pointer"
                  >
                    Salvar
                  </button>
                </form>
              ) : null}

              {/* Water Animated Progress Bar */}
              <div
                className="w-full h-3 rounded-full bg-[#150c0c] border border-[#3b1b18] overflow-hidden p-0.5"
                role="progressbar"
                aria-valuenow={consumedWaterMl}
                aria-valuemin={0}
                aria-valuemax={waterTargetMl}
                aria-label="Progresso de hidratação e consumo de água"
              >
                <motion.div
                  className={`h-full rounded-full ${
                    isWaterGoalReached
                      ? 'bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-300'
                      : 'bg-gradient-to-r from-[#0284c7] via-[#38bdf8] to-[#7dd3fc]'
                  }`}
                  initial={{ width: 0 }}
                  animate={{
                    width: `${Math.min(100, Math.max(consumedWaterMl > 0 ? 3 : 0, waterProgressPct))}%`,
                    boxShadow: isWaterGoalReached
                      ? '0 0 14px rgba(52, 211, 153, 0.6)'
                      : '0 0 8px rgba(56, 189, 248, 0.4)',
                  }}
                  transition={{ type: 'spring', damping: 22, stiffness: 120, mass: 0.8 }}
                />
              </div>

              {/* Quick Add / Subtract Water Buttons */}
              {!readOnly && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[10px] text-[#ab9a86] mr-0.5">Registrar:</span>
                  <button
                    type="button"
                    onClick={() => handleAddWater(250)}
                    className="px-2.5 py-1 rounded-lg bg-[#160d0d] border border-[#0284c7]/40 text-[#38bdf8] hover:bg-[#0284c7] hover:text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3 h-3" /> +250ml
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddWater(500)}
                    className="px-2.5 py-1 rounded-lg bg-[#160d0d] border border-[#0284c7]/40 text-[#38bdf8] hover:bg-[#0284c7] hover:text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3 h-3" /> +500ml
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddWater(1000)}
                    className="px-2.5 py-1 rounded-lg bg-[#160d0d] border border-[#0284c7]/40 text-[#38bdf8] hover:bg-[#0284c7] hover:text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3 h-3" /> +1L
                  </button>
                  {consumedWaterMl > 0 && (
                    <button
                      type="button"
                      onClick={() => handleAddWater(-250)}
                      className="px-2 py-1 rounded-lg bg-[#160d0d] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f87171] text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors ml-auto"
                    >
                      <Minus className="w-3 h-3" /> -250ml
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* AI Voice & Natural Text Meal Logger + Daily Consumption Calculator */}
          {!readOnly && (
            <AIMealLoggerCard
              studentName={student.name}
              studentWeightKg={student.bw}
              currentTotals={daySummary.totals}
              macroGoal={macroGoal}
              fiberGoal={fiberGoal}
              defaultPeriod={getDefaultPeriodByTime()}
              selectedDateLabel={selectedDate === todayISO ? 'Hoje' : formatDateBR(selectedDate)}
              focusNonce={aiLoggerFocusNonce}
              onCommitMeal={handleCommitAIMeal}
            />
          )}

          {!readOnly && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setExtraMealName('Pré-treino');
                  setExtraMealTime('18:00');
                  setExtraMealModalOpen(true);
                }}
                className="min-h-[42px] w-full sm:w-auto px-4 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 hover:border-[#d9ac3c] text-[#d9ac3c] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Criar refeição personalizada manual</span>
              </button>
            </div>
          )}

          {/* Chef IA · Sugerir Receita Diária */}
          {!readOnly && (
            <DailyRecipeSuggesterCard
              currentTotals={daySummary.totals}
              macroGoal={macroGoal}
            />
          )}

          {/* Standard Meal Period Cards */}
          <div className="space-y-3">
            {MEAL_PERIOD_ORDER.map((periodKey) => {
              const meta = MEAL_PERIOD_META[periodKey];
              const existingMeal = daySummary.meals.find((m) => m.period === periodKey);
              const items = existingMeal?.items || [];
              const mealTotals = sumMealItems(items);
              const isExpanded = expandedMeals[periodKey] ?? items.length > 0;

              return (
                <div
                  key={periodKey}
                  className="card-viking p-4 space-y-3 border-[#3b1b18]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#3b1b18]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: meta.color }}
                      />
                      <div className="min-w-0">
                        <h4 className="font-cinzel text-base font-bold text-[#f2e8d2] truncate">
                          {meta.label}
                        </h4>
                        <span className="text-xs text-[#ab9a86] tabular-nums block">
                          {items.length > 0
                            ? `${mealTotals.kcal} kcal · ${mealTotals.protein}g P · ${mealTotals.carbs}g C · ${mealTotals.fat}g G · ${mealTotals.fiber}g Fib`
                            : 'Nenhum alimento lançado'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedMeals((prev) => ({
                            ...prev,
                            [periodKey]: !isExpanded,
                          }))
                        }
                        className="min-w-[44px] min-h-[44px] rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#ab9a86] hover:text-[#f2e8d2] flex items-center justify-center cursor-pointer"
                        aria-label={`${isExpanded ? 'Recolher' : 'Expandir'} ${meta.label}`}
                        aria-expanded={isExpanded}
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                      {!readOnly && (
                        <button
                          type="button"
                          onClick={() => openAddFoodModal(periodKey, existingMeal?.id)}
                          className="min-h-[48px] px-3 sm:px-4 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 hover:border-[#d9ac3c] hover:bg-[#2b1a18] text-[#d9ac3c] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Adicionar alimento</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && items.length > 0 && (
                    <div className="space-y-2">
                      {items.map((item) => (
                        <div
                          key={item.id}
                          className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <strong className="text-sm font-bold text-[#f2e8d2] block truncate">
                              {item.foodName}
                            </strong>
                            <span className="text-xs text-[#ab9a86] block tabular-nums">
                              {item.quantity} {item.unitLabel}
                              {item.unitLabel !== 'g' && item.unitLabel !== 'ml'
                                ? ` (${item.gramsEquivalent}g)`
                                : ''}{' '}
                              · <strong className="text-[#d9ac3c]">{item.kcal} kcal</strong>
                            </span>
                            <span className="text-[11px] text-[#ab9a86] block tabular-nums">
                              P: {item.protein}g · C: {item.carbs}g · G: {item.fat}g · Fib: {item.fiber}g
                            </span>
                          </div>

                          {!readOnly && existingMeal && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEditFoodModal(existingMeal, item)}
                                className="min-w-[44px] min-h-[44px] rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] flex items-center justify-center cursor-pointer"
                                aria-label={`Editar ${item.foodName}`}
                                title="Editar quantidade"
                              >
                                <Edit3 className="w-4 h-4 text-[#d9ac3c]" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteFoodItem(existingMeal, item)}
                                className="min-w-[44px] min-h-[44px] rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#c0261c] hover:bg-[#c0261c]/20 text-[#f87171] flex items-center justify-center cursor-pointer"
                                aria-label={`Excluir ${item.foodName}`}
                                title="Excluir item"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {isExpanded && items.length === 0 && (
                    <p className="text-xs text-[#ab9a86]">
                      Nenhum alimento nesta refeição. Use “Adicionar alimento” para registrar.
                    </p>
                  )}
                </div>
              );
            })}

            {/* Custom Extra Meals */}
            {extraMealsForDay.map((meal) => {
              const items = meal.items || [];
              const mealTotals = sumMealItems(items);
              const mealKey = `extra-${meal.id}`;
              const isExpanded = expandedMeals[mealKey] ?? items.length > 0;
              return (
                <div
                  key={meal.id}
                  className="card-viking p-4 space-y-3 border-[#c084fc]/50"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#3b1b18]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-3 h-3 rounded-full bg-[#c084fc] shrink-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="font-cinzel text-base font-bold text-[#f2e8d2] truncate">
                            {meal.title || 'Refeição Extra'}
                          </h4>
                          {meal.time && (
                            <span className="text-xs text-[#ab9a86] flex items-center gap-1 tabular-nums">
                              <Clock className="w-3 h-3" />
                              {meal.time}
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-[#ab9a86] tabular-nums block">
                          {items.length > 0
                            ? `${mealTotals.kcal} kcal · ${mealTotals.protein}g P · ${mealTotals.carbs}g C · ${mealTotals.fat}g G · ${mealTotals.fiber}g Fib`
                            : 'Refeição extra vazia'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedMeals((prev) => ({
                            ...prev,
                            [mealKey]: !isExpanded,
                          }))
                        }
                        className="min-w-[44px] min-h-[44px] rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#ab9a86] hover:text-[#f2e8d2] flex items-center justify-center cursor-pointer"
                        aria-label={`${isExpanded ? 'Recolher' : 'Expandir'} ${meal.title || 'Refeição Extra'}`}
                        aria-expanded={isExpanded}
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                      {!readOnly && (
                        <>
                          <button
                            type="button"
                            onClick={() => openAddFoodModal('extra', meal.id, meal.title)}
                            className="min-h-[48px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 hover:border-[#d9ac3c] text-[#d9ac3c] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                            <span>+ Adicionar alimento</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteExtraMeal(meal)}
                            className="min-w-[48px] min-h-[48px] rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#c0261c] text-[#f87171] flex items-center justify-center cursor-pointer"
                            title="Excluir refeição extra"
                            aria-label="Excluir refeição extra"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {isExpanded && items.length > 0 && (
                    <div className="space-y-2">
                      {items.map((item) => (
                        <div
                          key={item.id}
                          className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <strong className="text-sm font-bold text-[#f2e8d2] block truncate">
                              {item.foodName}
                            </strong>
                            <span className="text-xs text-[#ab9a86] block tabular-nums">
                              {item.quantity} {item.unitLabel} ·{' '}
                              <strong className="text-[#d9ac3c]">{item.kcal} kcal</strong>
                            </span>
                            <span className="text-[11px] text-[#ab9a86] block tabular-nums">
                              P: {item.protein}g · C: {item.carbs}g · G: {item.fat}g · Fib: {item.fiber}g
                            </span>
                          </div>
                          {!readOnly && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEditFoodModal(meal, item)}
                                className="min-w-[44px] min-h-[44px] rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] flex items-center justify-center cursor-pointer"
                                aria-label={`Editar ${item.foodName}`}
                              >
                                <Edit3 className="w-4 h-4 text-[#d9ac3c]" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteFoodItem(meal, item)}
                                className="min-w-[44px] min-h-[44px] rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#c0261c] text-[#f87171] flex items-center justify-center cursor-pointer"
                                aria-label={`Excluir ${item.foodName}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {isExpanded && items.length === 0 && (
                    <p className="text-xs text-[#ab9a86]">
                      Refeição extra vazia. Adicione alimentos para preencher.
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Daily Athlete Nutrition Notes Card */}
          <div className="card-viking p-4 space-y-3 border-[#d9ac3c]/40">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-xs sm:text-sm font-bold text-[#d9ac3c] flex items-center gap-1.5">
                <FileText className="w-4 h-4 shrink-0" />
                <span>
                  Anotações Diárias ({selectedDate === todayISO ? 'Hoje' : formatDateBR(selectedDate)})
                </span>
              </strong>
              {savedDailyNote?.note === dailyNoteText.trim() &&
                (savedDailyNote?.adherenceMood || 'no_foco') === dailyNoteMood &&
                (dailyNoteText.trim() !== '' || dailyNoteMood !== 'no_foco') && (
                  <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Salva
                  </span>
                )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  {
                    key: 'no_foco' as DailyNutritionMood,
                    label: 'No foco',
                    activeCls: 'bg-emerald-500/20 border-emerald-400 text-emerald-300',
                  },
                  {
                    key: 'atencao' as DailyNutritionMood,
                    label: 'Atenção / Fome',
                    activeCls: 'bg-amber-500/20 border-amber-400 text-amber-300',
                  },
                  {
                    key: 'saiu_do_plano' as DailyNutritionMood,
                    label: 'Saiu do plano',
                    activeCls: 'bg-[#c0261c]/20 border-[#f87171] text-[#f87171]',
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  disabled={readOnly}
                  onClick={() => {
                    setDailyNoteMood(opt.key);
                    if (!readOnly) {
                      handleSaveDailyNote(dailyNoteText, opt.key, true);
                    }
                  }}
                  className={`min-h-[36px] px-3 py-1 rounded-xl border text-xs font-bold cursor-pointer transition-colors disabled:opacity-60 ${
                    dailyNoteMood === opt.key
                      ? opt.activeCls
                      : 'bg-[#160d0d] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {!readOnly && (
              <div className="flex flex-wrap gap-1.5">
                {[
                  'Bati a meta de água',
                  'Senti fome à noite',
                  'Fiz troca equivalente',
                  'Refeição fora do plano controlada',
                  'Digestão / energia OK',
                ].map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => handleQuickTagDailyNote(tag)}
                    className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] text-[#f2e8d2] cursor-pointer"
                  >
                    + {tag}
                  </button>
                ))}
              </div>
            )}

            <textarea
              rows={3}
              readOnly={readOnly}
              value={dailyNoteText}
              onChange={(e) => setDailyNoteText(e.target.value)}
              placeholder="Anote aqui o que comeu fora do planejado, horários, saciedade, água ou qualquer detalhe para manter sua rotina sob controle..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm text-[#f2e8d2] placeholder:text-[#ab9a86]/65 focus:outline-none"
            />

            {!readOnly && (
              <div className="flex justify-end gap-2">
                {(dailyNoteText.trim() !== '' || savedDailyNote) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDailyNoteText('');
                      setDailyNoteMood('no_foco');
                      handleSaveDailyNote('', 'no_foco');
                    }}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#c0261c] text-xs font-semibold text-[#ab9a86] hover:text-[#f87171] cursor-pointer"
                  >
                    Limpar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleSaveDailyNote()}
                  className="min-h-[40px] px-4 py-1.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs flex items-center gap-1.5 cursor-pointer hover:brightness-110"
                >
                  <Check className="w-4 h-4" />
                  <span>Salvar Anotação</span>
                </button>
              </div>
            )}
          </div>

        </>
      ) : monitorTab === 'dieta' ? (
        /* Coach Posted Weekly Diet Tab — Mobile-First (>=16px labels, >=48px buttons, zero overflow) */
        <div className="space-y-4 animate-fade-in overflow-x-hidden">
          {/* Date Selector Bar synced with Diário */}
          <div className="flex items-center justify-between gap-2 p-2 rounded-2xl bg-[#150c0c] border border-[#3b1b18]">
            <button
              type="button"
              onClick={() => setSelectedDate((prev) => shiftLocalDateISO(prev, -1))}
              className="min-w-[48px] min-h-[48px] rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] flex items-center justify-center cursor-pointer shrink-0"
              aria-label="Dia anterior"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <div className="flex flex-wrap items-center justify-center gap-2 flex-1 min-w-0">
              <div className="flex items-center gap-1.5 px-2">
                <Calendar className="w-4 h-4 text-[#d9ac3c] shrink-0" />
                <span className="text-base font-bold text-[#f2e8d2] tabular-nums">
                  {DIET_DAY_META[activeDietDayKey].shortLabel} ·{' '}
                  {selectedDate === todayISO ? 'Hoje' : formatDateBR(selectedDate)}
                </span>
              </div>
              {selectedDate !== todayISO && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayISO)}
                  className="px-3 py-1.5 min-h-[40px] rounded-lg bg-[#d9ac3c]/15 border border-[#d9ac3c]/50 text-[#d9ac3c] text-xs font-bold cursor-pointer hover:bg-[#d9ac3c]/25"
                >
                  Ir para Hoje
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSelectedDate((prev) => shiftLocalDateISO(prev, 1))}
              className="min-w-[48px] min-h-[48px] rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] flex items-center justify-center cursor-pointer shrink-0"
              aria-label="Próximo dia"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          {publishedDietPlan && publishedWeeklySummary ? (
            <>
              {/* Multi-week + 7-Day Diet Selector Strip with Carb Cycle Badges */}
              <div className="card-viking p-3.5 border-[#d9ac3c]/50 space-y-2.5">
                {totalCycleWeeks > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5 pb-2.5 border-b border-[#3b1b18]">
                    <span className="text-xs font-bold text-[#ab9a86] mr-1">
                      Ciclo ({dietScopeBadge}):
                    </span>
                    {Array.from({ length: totalCycleWeeks }, (_, idx) => {
                      const wkLabel =
                        publishedDietPlan.multiWeekPlans?.[idx]?.label || `Semana ${idx + 1}`;
                      const isActiveWeek = activeCycleWeek === idx;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setSelectedCycleWeek(idx)}
                          className={`min-h-[42px] px-3 py-1 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                            isActiveWeek
                              ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c] shadow-sm'
                              : 'bg-[#150c0c] border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c]/60'
                          }`}
                        >
                          {wkLabel}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <strong className="text-[#d9ac3c] flex items-center gap-1.5">
                    <Calendar className="w-4 h-4" />
                    <span>
                      {publishedDietPlan.scope === 'diario'
                        ? 'Protocolo Diário (igual todos os dias)'
                        : totalCycleWeeks > 1
                        ? `Semana ${activeCycleWeek + 1} de ${totalCycleWeeks} (${publishedWeeklySummary.configuredDaysCount}/7 dias)`
                        : `Calendário Semanal (${publishedWeeklySummary.configuredDaysCount}/7 dias)`}
                    </span>
                  </strong>
                  <span className="text-[#ab9a86] tabular-nums">
                    Média semanal: {publishedWeeklySummary.averages.kcal} kcal/dia
                  </span>
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                  {DIET_DAY_ORDER.map((dayKey) => {
                    const dayTotals = publishedWeeklySummary.perDay[dayKey];
                    const isSelected = activeDietDayKey === dayKey;
                    const isTodayDay = todayDietDayKey === dayKey;
                    const hasFood = dayTotals.itemsCount > 0;
                    const dayCcType = publishedDietPlan.carbCycle?.enabled
                      ? publishedDietPlan.carbCycle.dayTypes?.[dayKey] || 'normal'
                      : null;
                    const dayCcMeta = dayCcType ? CARB_CYCLE_DAY_META[dayCcType] : null;
                    return (
                      <button
                        key={dayKey}
                        type="button"
                        onClick={() =>
                          setSelectedDate(getDateISOForDietDayInWeek(selectedDate, dayKey))
                        }
                        className={`min-h-[58px] px-1.5 py-1.5 rounded-xl border text-center transition-all cursor-pointer tabular-nums flex flex-col items-center justify-center gap-0.5 ${
                          isSelected
                            ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c] shadow-md'
                            : hasFood
                            ? 'bg-[#211512] border-[#d9ac3c]/45 text-[#f2e8d2] hover:border-[#d9ac3c]'
                            : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                        }`}
                      >
                        <strong className="text-xs font-bold block">
                          {DIET_DAY_META[dayKey].shortLabel}
                          {isTodayDay && !isSelected ? ' •' : ''}
                        </strong>
                        {dayCcMeta && (
                          <span
                            className={`text-[9px] font-bold px-1 rounded uppercase ${
                              isSelected ? 'bg-[#17130a]/20 text-[#17130a]' : dayCcMeta.textClass
                            }`}
                          >
                            {dayCcMeta.shortLabel}
                          </span>
                        )}
                        <span className="text-[10px] font-semibold block opacity-85">
                          {hasFood ? `${dayTotals.kcal}` : '—'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Card do Dia: Overview, Live Goal Progress, Day Type Badge & Actions */}
              {(() => {
                const postedTargetKcal =
                  activeCycleTarget?.kcal ??
                  goalKcal ??
                  (activePrescribedTotals.kcal > 0 ? activePrescribedTotals.kcal : null);
                const postedTargetProtein =
                  activeCycleTarget?.protein ??
                  macroGoal?.proteinG ??
                  (activePrescribedTotals.protein > 0 ? activePrescribedTotals.protein : null);
                const postedTargetCarbs =
                  activeCycleTarget?.carbs ??
                  macroGoal?.carbsG ??
                  (activePrescribedTotals.carbs > 0 ? activePrescribedTotals.carbs : null);
                const postedTargetFat =
                  activeCycleTarget?.fat ??
                  macroGoal?.fatG ??
                  (activePrescribedTotals.fat > 0 ? activePrescribedTotals.fat : null);
                const postedTargetFiber =
                  fiberGoal ??
                  (activePrescribedTotals.fiber > 0 ? activePrescribedTotals.fiber : null);

                const consumedKcal = daySummary.totals.kcal;
                const postedKcalPct = postedTargetKcal
                  ? Math.min(100, Math.round((consumedKcal / postedTargetKcal) * 100))
                  : 0;
                const postedRemainingKcal = postedTargetKcal ? postedTargetKcal - consumedKcal : null;
                const isGoalHit =
                  postedTargetKcal !== null &&
                  consumedKcal >= Math.round(postedTargetKcal * 0.9) &&
                  consumedKcal <= Math.round(postedTargetKcal * 1.1);
                const isOverGoal =
                  postedTargetKcal !== null && consumedKcal > Math.round(postedTargetKcal * 1.1);

                const trackableSlots = activePrescribedMeals.filter(
                  (slot) => getSelectedSlotChoice(slot).items.length > 0
                );
                const doneSlotsCount = trackableSlots.filter((slot) =>
                  isPrescribedSlotLoggedOnDate(effectiveMealLogs, selectedDate, slot)
                ).length;

                return (
                  <div className="card-viking p-4 sm:p-5 border-[#34d399]/50 space-y-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/50 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                            {previewMode
                              ? 'Prévia · Modo Aluno (Interativa)'
                              : readOnly
                              ? 'Modo Aluno · Visualização'
                              : 'Dieta Pronta para Seguir'}
                          </span>
                          {activeCycleDayType && (
                            <span
                              className={`px-2.5 py-0.5 rounded-md border text-[11px] font-bold uppercase tracking-wider ${CARB_CYCLE_DAY_META[activeCycleDayType].bgClass} ${CARB_CYCLE_DAY_META[activeCycleDayType].borderClass} ${CARB_CYCLE_DAY_META[activeCycleDayType].textClass}`}
                            >
                              {CARB_CYCLE_DAY_META[activeCycleDayType].badgeText}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-md bg-[#d9ac3c]/15 border border-[#d9ac3c]/45 text-[11px] font-bold uppercase tracking-wider text-[#d9ac3c]">
                            v{publishedDietPlan.currentVersion || 1} · {dietScopeBadge}
                          </span>
                        </div>
                        <h3 className="font-cinzel text-lg sm:text-xl font-bold text-[#f2e8d2]">
                          {publishedDietPlan.title ||
                            DIET_PLAN_SCOPE_META[publishedDietPlan.scope || 'semanal'].defaultTitle}
                        </h3>
                        {activeCycleTarget && (
                          <p className="text-sm text-[#ab9a86] tabular-nums">
                            Meta do dia ({DIET_DAY_META[activeDietDayKey].label}):{' '}
                            <strong className="text-[#d9ac3c]">{activeCycleTarget.kcal} kcal</strong> · P{' '}
                            {activeCycleTarget.protein}g · C {activeCycleTarget.carbs}g · G{' '}
                            {activeCycleTarget.fat}g
                          </p>
                        )}
                        {publishedDietPlan.carbCycle?.nextWeekNote && (
                          <p className="text-xs text-emerald-300">
                            Próxima semana: {publishedDietPlan.carbCycle.nextWeekNote}
                          </p>
                        )}
                        {(publishedDietPlan.startDate || publishedDietPlan.endDate) && (
                          <span className="text-xs text-[#d9ac3c]/90 font-semibold block tabular-nums">
                            Vigência:{' '}
                            {publishedDietPlan.startDate
                              ? formatDateBR(publishedDietPlan.startDate)
                              : 'Início imediato'}
                            {publishedDietPlan.endDate
                              ? ` até ${formatDateBR(publishedDietPlan.endDate)}`
                              : ''}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2 w-full sm:w-auto">
                        <button
                          type="button"
                          onClick={() => void handleExportPublishedDiet()}
                          disabled={isExportingDietPDF}
                          aria-busy={isExportingDietPDF}
                          className="min-h-[48px] flex-1 sm:flex-initial px-3.5 py-2 rounded-xl bg-[#211312] border border-[#34d399]/50 hover:border-[#34d399] text-emerald-300 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-wait"
                        >
                          {isExportingDietPDF ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Download className="w-4 h-4" />
                          )}
                          <span>{isExportingDietPDF ? 'Gerando PDF…' : 'Baixar dieta PDF'}</span>
                        </button>
                        {(publishedDietPlan.versions?.length || 0) > 0 && (
                          <button
                            type="button"
                            onClick={() => setVersionModalOpen(true)}
                            className="min-h-[48px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <History className="w-4 h-4 text-[#d9ac3c]" />
                            <span>Versões ({publishedDietPlan.versions?.length})</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleFollowAllRemainingMeals}
                          className="min-h-[48px] flex-1 sm:flex-initial px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 flex items-center justify-center gap-1.5 cursor-pointer shadow-md"
                        >
                          <Check className="w-4 h-4" />
                          <span>Registrar Restantes</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setMonitorTab('dia')}
                          className="min-h-[48px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 hover:border-[#d9ac3c] text-[#d9ac3c] font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Diário Livre</span>
                        </button>
                      </div>
                    </div>

                    {/* Live Goal Tracking ("Bater a Meta" Today) */}
                    {postedTargetKcal !== null && (
                      <div className="p-3.5 rounded-xl bg-[#111915] border border-[#34d399]/35 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Target className="w-4 h-4 text-[#34d399] shrink-0" />
                            <strong className="text-xs sm:text-sm font-bold text-[#f2e8d2]">
                              Progresso para Bater a Meta ({selectedDate === todayISO ? 'Hoje' : formatDateBR(selectedDate)})
                            </strong>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
                            {trackableSlots.length > 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-[#160d0d] border border-[#3b1b18] text-[11px] font-semibold text-[#ab9a86]">
                                {doneSlotsCount}/{trackableSlots.length} refeições feitas
                              </span>
                            )}
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                                isGoalHit
                                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                                  : isOverGoal
                                  ? 'bg-[#c0261c]/20 border-[#f87171] text-[#f87171]'
                                  : 'bg-[#d9ac3c]/15 border-[#d9ac3c]/45 text-[#d9ac3c]'
                              }`}
                            >
                              {isGoalHit
                                ? 'Meta batida!'
                                : isOverGoal
                                ? `+${Math.abs(postedRemainingKcal || 0)} kcal acima`
                                : `Faltam ${Math.max(0, postedRemainingKcal || 0)} kcal`}
                            </span>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-xs tabular-nums">
                            <span className="text-[#ab9a86]">
                              Consumido:{' '}
                              <strong className="text-[#f2e8d2]">{consumedKcal} kcal</strong> de{' '}
                              <strong className="text-[#d9ac3c]">{postedTargetKcal} kcal</strong>
                            </span>
                            <strong className="text-[#34d399]">{postedKcalPct}%</strong>
                          </div>
                          <div className="h-2.5 w-full rounded-full bg-[#160d0d] border border-[#3b1b18] overflow-hidden">
                            <motion.div
                              className={`h-full rounded-full ${
                                isOverGoal
                                  ? 'bg-[#f87171]'
                                  : isGoalHit
                                  ? 'bg-emerald-400'
                                  : 'bg-gradient-to-r from-[#d9ac3c] to-[#34d399]'
                              }`}
                              initial={{ width: 0 }}
                              animate={{ width: `${Math.min(100, Math.max(0, postedKcalPct))}%` }}
                              transition={{ type: 'spring', damping: 24, stiffness: 120, mass: 0.8 }}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
                          {[
                            {
                              label: 'Proteína',
                              val: daySummary.totals.protein,
                              target: postedTargetProtein,
                              barCls: 'bg-[#d9ac3c]',
                              textCls: 'text-[#d9ac3c]',
                              color: '#d9ac3c',
                            },
                            {
                              label: 'Carboidrato',
                              val: daySummary.totals.carbs,
                              target: postedTargetCarbs,
                              barCls: 'bg-[#6fa8bf]',
                              textCls: 'text-[#6fa8bf]',
                              color: '#6fa8bf',
                            },
                            {
                              label: 'Gordura',
                              val: daySummary.totals.fat,
                              target: postedTargetFat,
                              barCls: 'bg-[#e67e22]',
                              textCls: 'text-[#e67e22]',
                              color: '#e67e22',
                            },
                            {
                              label: 'Fibras',
                              val: daySummary.totals.fiber,
                              target: postedTargetFiber,
                              barCls: 'bg-emerald-400',
                              textCls: 'text-emerald-400',
                              color: '#34d399',
                            },
                          ].map((m) => {
                            const pct =
                              m.target && m.target > 0
                                ? Math.min(100, Math.round((m.val / m.target) * 100))
                                : 0;
                            return (
                              <div
                                key={m.label}
                                className="p-2 rounded-lg bg-[#160d0d] border border-[#3b1b18] space-y-1"
                              >
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className={m.textCls}>{m.label}</span>
                                  <strong className="text-[#f2e8d2]">
                                    {m.val}
                                    {m.target ? `/${m.target}g` : 'g'}
                                  </strong>
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-[#211312] overflow-hidden">
                                  <motion.div
                                    className={`h-full rounded-full ${m.barCls}`}
                                    initial={{ width: 0 }}
                                    animate={{
                                      width: `${Math.min(100, Math.max(0, pct))}%`,
                                      boxShadow: pct >= 100 ? `0 0 8px ${m.color}80` : 'none',
                                    }}
                                    transition={{ type: 'spring', damping: 22, stiffness: 130, mass: 0.8 }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Live Water Goal Tracking */}
                        <div className="p-2.5 rounded-lg bg-[#160d0d] border border-[#0284c7]/30 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[#38bdf8] font-bold flex items-center gap-1.5">
                              <Droplet className="w-3.5 h-3.5 text-[#38bdf8] fill-[#38bdf8]/20" />
                              <span>Meta de Água</span>
                            </span>
                            <div className="flex items-center gap-2">
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                                  isWaterGoalReached
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                                    : 'bg-[#0284c7]/20 text-[#38bdf8] border-[#0284c7]/50'
                                }`}
                              >
                                {isWaterGoalReached ? 'Batida! 💧' : `${waterProgressPct}%`}
                              </span>
                              <strong className="text-[#f2e8d2]">
                                {consumedWaterMl} / {waterTargetMl} ml
                              </strong>
                            </div>
                          </div>
                          <div className="h-2 w-full rounded-full bg-[#211312] overflow-hidden p-0.5 border border-[#3b1b18]">
                            <motion.div
                              className={`h-full rounded-full ${
                                isWaterGoalReached
                                  ? 'bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-300'
                                  : 'bg-gradient-to-r from-[#0284c7] via-[#38bdf8] to-[#7dd3fc]'
                              }`}
                              initial={{ width: 0 }}
                              animate={{
                                width: `${Math.min(100, Math.max(consumedWaterMl > 0 ? 3 : 0, waterProgressPct))}%`,
                                boxShadow: isWaterGoalReached
                                  ? '0 0 10px rgba(52, 211, 153, 0.5)'
                                  : '0 0 6px rgba(56, 189, 248, 0.4)',
                              }}
                              transition={{ type: 'spring', damping: 20, stiffness: 120, mass: 0.8 }}
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {activePrescribedDayNote && (
                      <div className="p-3 rounded-xl bg-[#211510] border border-[#d9ac3c]/45 text-sm text-[#f2e8d2]">
                        <strong className="text-[#d9ac3c]">
                          Foco de {DIET_DAY_META[activeDietDayKey].label}:
                        </strong>{' '}
                        {activePrescribedDayNote}
                      </div>
                    )}

                    {publishedDietPlan.generalNotes && (
                      <div className="p-3 rounded-xl bg-[#160d0d] border border-[#34d399]/40 text-sm text-emerald-200">
                        <strong>Orientações do treinador:</strong> {publishedDietPlan.generalNotes}
                      </div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 tabular-nums">
                      <div className="p-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
                        <span className="text-xs text-[#ab9a86] block">Plano do Dia</span>
                        <strong className="text-base font-bold text-[#d9ac3c]">
                          {activePrescribedTotals.kcal} kcal
                        </strong>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
                        <span className="text-xs text-[#d9ac3c] block">Proteína</span>
                        <strong className="text-base font-bold text-[#f2e8d2]">
                          {activePrescribedTotals.protein}g
                        </strong>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
                        <span className="text-xs text-[#6fa8bf] block">Carboidrato</span>
                        <strong className="text-base font-bold text-[#f2e8d2]">
                          {activePrescribedTotals.carbs}g
                        </strong>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
                        <span className="text-xs text-[#e67e22] block">Gordura</span>
                        <strong className="text-base font-bold text-[#f2e8d2]">
                          {activePrescribedTotals.fat}g
                        </strong>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
                        <span className="text-xs text-emerald-400 block">Fibras</span>
                        <strong className="text-base font-bold text-[#f2e8d2]">
                          {activePrescribedTotals.fiber}g
                        </strong>
                      </div>
                    </div>

                    {activePrescribedTotals.itemsCount > 0 && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-xs text-[#ab9a86] tabular-nums">
                        <span className="font-bold text-[#d9ac3c]">Micronutrientes TACO:</span>
                        <span>Ca {activePrescribedMicros.calciumMg}mg</span>
                        <span>Fe {activePrescribedMicros.ironMg}mg</span>
                        <span>Mg {activePrescribedMicros.magnesiumMg}mg</span>
                        <span>K {activePrescribedMicros.potassiumMg}mg</span>
                        <span>Na {activePrescribedMicros.sodiumMg}mg</span>
                        <span>Vit. C {activePrescribedMicros.vitaminCMg}mg</span>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Daily Athlete Nutrition Notes Card inside Posted Diet Tab (Goal Tracking & Adherence) */}
              <div className="card-viking p-4 space-y-3 border-[#d9ac3c]/45">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <strong className="text-xs sm:text-sm font-bold text-[#d9ac3c] flex items-center gap-1.5">
                      <FileText className="w-4 h-4 shrink-0" />
                      <span>
                        Anotação Diária · Bater a Meta ({selectedDate === todayISO ? 'Hoje' : formatDateBR(selectedDate)})
                      </span>
                    </strong>
                    <p className="text-[11px] text-[#ab9a86]">
                      Registre seu check-in diário para acompanhar se bateu calorias, proteínas, água e trocas feitas.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {readOnly && (
                      <span className="px-2 py-0.5 rounded-md bg-[#211312] border border-[#3b1b18] text-[10px] font-bold text-[#ab9a86] uppercase">
                        Prévia
                      </span>
                    )}
                    {savedDailyNote?.note === dailyNoteText.trim() &&
                      (savedDailyNote?.adherenceMood || 'no_foco') === dailyNoteMood &&
                      (dailyNoteText.trim() !== '' || dailyNoteMood !== 'no_foco') && (
                        <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Salva
                        </span>
                      )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      {
                        key: 'no_foco' as DailyNutritionMood,
                        label: 'No foco (Meta OK)',
                        activeCls: 'bg-emerald-500/20 border-emerald-400 text-emerald-300',
                      },
                      {
                        key: 'atencao' as DailyNutritionMood,
                        label: 'Atenção / Fome',
                        activeCls: 'bg-amber-500/20 border-amber-400 text-amber-300',
                      },
                      {
                        key: 'saiu_do_plano' as DailyNutritionMood,
                        label: 'Saiu do plano',
                        activeCls: 'bg-[#c0261c]/20 border-[#f87171] text-[#f87171]',
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        setDailyNoteMood(opt.key);
                        handleSaveDailyNote(dailyNoteText, opt.key, true);
                      }}
                      className={`min-h-[38px] px-3 py-1 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                        dailyNoteMood === opt.key
                          ? opt.activeCls
                          : 'bg-[#160d0d] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Bati a meta calórica',
                    'Bati a meta de proteína',
                    'Bati a meta de água',
                    'Fiz troca equivalente',
                    'Senti fome à noite',
                    'Digestão / energia OK',
                  ].map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => handleQuickTagDailyNote(tag)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] text-[#f2e8d2] cursor-pointer"
                    >
                      + {tag}
                    </button>
                  ))}
                </div>

                <textarea
                  rows={2}
                  value={dailyNoteText}
                  onChange={(e) => setDailyNoteText(e.target.value)}
                  placeholder="Anote aqui se bateu a meta do dia, trocas feitas, horários, água ou saciedade..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm text-[#f2e8d2] placeholder:text-[#ab9a86]/65 focus:outline-none"
                />

                <div className="flex justify-end gap-2">
                  {(dailyNoteText.trim() !== '' || savedDailyNote) && (
                    <button
                      type="button"
                      onClick={() => {
                        setDailyNoteText('');
                        setDailyNoteMood('no_foco');
                        handleSaveDailyNote('', 'no_foco');
                      }}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#c0261c] text-xs font-semibold text-[#ab9a86] hover:text-[#f87171] cursor-pointer"
                    >
                      Limpar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleSaveDailyNote()}
                    className="min-h-[40px] px-4 py-1.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs flex items-center gap-1.5 cursor-pointer hover:brightness-110"
                  >
                    <Check className="w-4 h-4" />
                    <span>Salvar Anotação</span>
                  </button>
                </div>
              </div>

              {/* Prescribed Meal Slots for Active Day */}
              <div className="space-y-3">
                {activePrescribedMeals.map((slot) => {
                  const choice = getSelectedSlotChoice(slot);
                  const slotTotals = sumMealItems(choice.items);
                  const validOptions = (slot.options || []).filter(
                    (opt) => (opt.items || []).length > 0 || Boolean(opt.notes)
                  );
                  const hasMultipleOptions = validOptions.length > 0;
                  const meta = MEAL_PERIOD_META[slot.period] || MEAL_PERIOD_META.extra;
                  const alreadyLogged = isPrescribedSlotLoggedOnDate(
                    effectiveMealLogs,
                    selectedDate,
                    slot
                  );
                  const matchedMeal = findMatchingLoggedMealForSlot(
                    effectiveMealLogs,
                    selectedDate,
                    slot
                  );

                  return (
                    <div
                      key={slot.id}
                      className={`card-viking p-4 space-y-3 ${
                        alreadyLogged ? 'border-emerald-500/60' : 'border-[#3b1b18]'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2.5 border-b border-[#3b1b18]">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className="w-3.5 h-3.5 rounded-full shrink-0 mt-1.5"
                            style={{ backgroundColor: meta.color }}
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className="font-cinzel text-base sm:text-lg font-bold text-[#f2e8d2]">
                                {slot.title}
                              </h4>
                              {slot.time && (
                                <span className="text-xs sm:text-sm text-[#ab9a86] flex items-center gap-1 tabular-nums">
                                  <Clock className="w-3.5 h-3.5" />
                                  {slot.time}
                                </span>
                              )}
                              {hasMultipleOptions && (
                                <span className="px-2 py-0.5 rounded-md bg-[#d9ac3c]/15 border border-[#d9ac3c]/45 text-[#d9ac3c] text-[11px] font-bold">
                                  {validOptions.length + 1} opções
                                </span>
                              )}
                              {alreadyLogged && (
                                <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 text-[11px] font-bold flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Feita hoje
                                </span>
                              )}
                            </div>
                            <span className="text-sm text-[#ab9a86] tabular-nums block">
                              {slotTotals.kcal} kcal · P {slotTotals.protein}g · C{' '}
                              {slotTotals.carbs}g · G {slotTotals.fat}g · Fib {slotTotals.fiber}g
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                          {slot.prepVideoUrl?.trim() && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleOpenPrepVideo(slot.title, slot.prepVideoUrl || '')
                              }
                              className="min-h-[48px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 hover:border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <PlayCircle className="w-4 h-4" />
                              <span>Ver Preparo</span>
                            </button>
                          )}

                          {choice.items.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                handleFollowPrescribedMeal(slot, choice.items, choice.label)
                              }
                              className={`min-h-[48px] flex-1 sm:flex-initial px-4 py-2 rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                                alreadyLogged
                                  ? 'bg-[#211312] border border-emerald-500/50 text-emerald-300 hover:border-emerald-400'
                                  : 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] hover:brightness-110 shadow-sm'
                              }`}
                            >
                              {alreadyLogged ? (
                                <>
                                  <Plus className="w-4 h-4" />
                                  <span>Registrar novamente</span>
                                </>
                              ) : (
                                <>
                                  <Check className="w-4 h-4" />
                                  <span>Marcar como feito</span>
                                </>
                              )}
                            </button>
                          )}
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() =>
                                openAddFoodModal(
                                  slot.period || 'extra',
                                  matchedMeal?.id,
                                  slot.title
                                )
                              }
                              className="min-h-[48px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Plus className="w-4 h-4 text-[#d9ac3c]" />
                              <span>Extra</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Meal Option Selector Tabs for the Student */}
                      {hasMultipleOptions && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(() => {
                            const mainTotals = sumMealItems(slot.items || []);
                            const isMainActive = choice.key === 'main';
                            return (
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedOptionBySlot((prev) => ({
                                    ...prev,
                                    [slot.id]: 'main',
                                  }))
                                }
                                className={`min-h-[42px] px-3 py-1 rounded-lg border text-xs font-bold cursor-pointer transition-all tabular-nums ${
                                  isMainActive
                                    ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c] shadow-sm'
                                    : 'bg-[#160d0d] border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c]/60'
                                }`}
                              >
                                Opção 1 (Principal) · {mainTotals.kcal} kcal
                              </button>
                            );
                          })()}

                          {validOptions.map((opt, idx) => {
                            const optTotals = sumMealItems(opt.items || []);
                            const isOptActive = choice.key === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  setSelectedOptionBySlot((prev) => ({
                                    ...prev,
                                    [slot.id]: opt.id,
                                  }))
                                }
                                className={`min-h-[42px] px-3 py-1 rounded-lg border text-xs font-bold cursor-pointer transition-all tabular-nums ${
                                  isOptActive
                                    ? 'bg-emerald-500 text-[#0c1a10] border-emerald-400 shadow-sm'
                                    : 'bg-[#160d0d] border-emerald-500/35 text-emerald-200 hover:border-emerald-400'
                                }`}
                              >
                                {opt.label || `Opção ${idx + 2}`} · {optTotals.kcal} kcal
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {choice.items.length > 0 ? (
                        <div className="space-y-2">
                          {choice.items.map((item) => {
                            const swapKey = `${selectedDate}::${slot.id}::${item.id}`;
                            const isSwapped = Boolean(localSwapsBySlotItem[swapKey]);
                            const rawOriginalItem =
                              (choice.key === 'main'
                                ? slot.items
                                : (slot.options || []).find((o) => o.id === choice.key)?.items || []
                              ).find((orig) => orig.id === item.id) || item;
                            return (
                              <div
                                key={item.id}
                                className={`p-3 rounded-xl bg-[#160d0d] border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                                  isSwapped ? 'border-emerald-500/60' : 'border-[#3b1b18]'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <strong className="text-base font-bold text-[#f2e8d2]">
                                      {item.foodName}
                                    </strong>
                                    {isSwapped && (
                                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/45 text-[10px] font-bold uppercase text-emerald-300">
                                        Trocado
                                      </span>
                                    )}
                                  </div>
                                  {isSwapped && rawOriginalItem.foodName !== item.foodName && (
                                    <span className="text-[11px] text-[#ab9a86] block">
                                      No lugar de: {rawOriginalItem.foodName} ({rawOriginalItem.quantity}{' '}
                                      {rawOriginalItem.unitLabel})
                                    </span>
                                  )}
                                  <span className="text-sm text-[#ab9a86] tabular-nums block">
                                    {item.quantity} {item.unitLabel}
                                    {item.unitLabel !== 'g' && item.unitLabel !== 'ml'
                                      ? ` (${item.gramsEquivalent}g)`
                                      : ''}{' '}
                                    · <strong className="text-[#d9ac3c]">{item.kcal} kcal</strong> · P{' '}
                                    {item.protein}g · C {item.carbs}g · G {item.fat}g
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => openSwapPicker(slot, rawOriginalItem)}
                                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <ArrowLeftRight className="w-4 h-4" />
                                    <span>{isSwapped ? 'Trocar outro' : 'Trocar alimento'}</span>
                                  </button>
                                  {isSwapped && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setLocalSwapsBySlotItem((prev) => {
                                          const next = { ...prev };
                                          delete next[swapKey];
                                          return next;
                                        })
                                      }
                                      className="min-h-[44px] px-3 py-2 rounded-xl bg-[#11241a] border border-emerald-500/50 text-xs font-bold text-emerald-300 flex items-center gap-1 cursor-pointer"
                                      title="Voltar para o alimento original"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                      <span>Original</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-sm text-[#ab9a86] italic">
                          Sem alimentos fixos — siga as observações do treinador ou adicione seus
                          alimentos.
                        </p>
                      )}

                      {choice.notes && (
                        <div className="p-2.5 rounded-lg bg-[#0f1c15] border border-emerald-500/35 text-sm text-emerald-200">
                          <strong>Nota da opção:</strong> {choice.notes}
                        </div>
                      )}

                      {(slot.substitutions || slot.notes) && (
                        <div className="space-y-1.5 pt-1 text-sm">
                          {slot.substitutions && (
                            <div className="p-2.5 rounded-lg bg-[#211510] border border-[#d9ac3c]/35 text-[#f2e8d2]">
                              <strong className="text-[#d9ac3c]">Opções de troca:</strong>{' '}
                              {slot.substitutions}
                            </div>
                          )}
                          {slot.notes && (
                            <div className="p-2.5 rounded-lg bg-[#160d0d] border border-[#3b1b18] text-[#ab9a86]">
                              <strong className="text-[#f2e8d2]">Observação do treinador:</strong>{' '}
                              {slot.notes}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="card-viking p-6 text-center space-y-3 border-[#3b1b18]">
              <ClipboardList className="w-10 h-10 text-[#d9ac3c]/60 mx-auto" />
              <div className="space-y-1">
                <strong className="text-sm font-bold text-[#f2e8d2] block">
                  Nenhuma dieta postada pelo treinador ainda
                </strong>
                <p className="text-xs text-[#ab9a86] max-w-md mx-auto">
                  Assim que seu treinador montar e postar seu plano alimentar semanal, ele aparecerá
                  aqui dia a dia para você seguir ou registrar suas refeições com um clique.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMonitorTab('dia')}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 text-xs font-bold text-[#d9ac3c] cursor-pointer"
              >
                Adicionar alimentos manualmente no Diário
              </button>
            </div>
          )}
        </div>
      ) : (
        /* History Tab */
        <div className="space-y-4 animate-fade-in">
          <WeeklyNutritionBarChart
            student={student}
            mealLogs={effectiveMealLogs}
            referenceDate={selectedDate}
            onSelectDate={(dateISO) => setSelectedDate(dateISO)}
            onOpenCalculator={onOpenCalculator}
          />
          <div className="card-viking p-4 sm:p-5 space-y-4 border-[#38bdf8]/40">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#3b1b18]">
              <div>
                <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c]">
                  Histórico & Adesão Alimentar
                </h3>
                <p className="text-xs text-[#ab9a86]">
                  Média dos dias registrados e comparação diária com sua meta
                </p>
              </div>
              <div className="flex gap-1.5">
                {([7, 14] as const).map((daysOpt) => (
                  <button
                    key={daysOpt}
                    type="button"
                    onClick={() => setHistoryDays(daysOpt)}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-bold border cursor-pointer ${
                      historyDays === daysOpt
                        ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                        : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                    }`}
                  >
                    {daysOpt} dias
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center tabular-nums">
              <div className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
                <span className="text-[11px] text-[#ab9a86] block">Média Calórica</span>
                <strong className="font-cinzel text-xl font-bold text-[#d9ac3c]">
                  {rangeSummary.averages.kcal} kcal
                </strong>
              </div>
              <div className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
                <span className="text-[11px] text-[#ab9a86] block">Média P / C / G</span>
                <strong className="text-sm font-bold text-[#f2e8d2] block mt-1">
                  {rangeSummary.averages.protein} / {rangeSummary.averages.carbs} /{' '}
                  {rangeSummary.averages.fat}g
                </strong>
              </div>
              <div className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
                <span className="text-[11px] text-[#ab9a86] block">Média Fibras</span>
                <strong className="font-cinzel text-xl font-bold text-emerald-400">
                  {rangeSummary.averages.fiber}g
                </strong>
              </div>
              <div className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
                <span className="text-[11px] text-[#ab9a86] block">
                  {goalKcal ? 'Adesão à Meta' : 'Dias Registrados'}
                </span>
                <strong className="font-cinzel text-xl font-bold text-[#f2e8d2]">
                  {goalKcal
                    ? `${rangeSummary.metDaysCount}/${rangeSummary.totalDays}d`
                    : `${rangeSummary.loggedDaysCount}/${rangeSummary.totalDays}d`}
                </strong>
              </div>
            </div>

            <div className="space-y-2">
              {rangeSummary.dailyList.map((day) => {
                const pct =
                  day.goalCalories && day.goalCalories > 0
                    ? Math.min(100, Math.round((day.totals.kcal / day.goalCalories) * 100))
                    : 0;
                const badge =
                  day.adherenceStatus === 'met'
                    ? { label: 'Na meta', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50' }
                    : day.adherenceStatus === 'over'
                    ? { label: 'Acima', cls: 'bg-[#c0261c]/20 text-[#f87171] border-[#c0261c]/50' }
                    : day.adherenceStatus === 'under'
                    ? { label: 'Abaixo', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/50' }
                    : day.adherenceStatus === 'no_goal'
                    ? { label: 'Registrado', cls: 'bg-[#d9ac3c]/20 text-[#d9ac3c] border-[#d9ac3c]/40' }
                    : { label: 'Sem registro', cls: 'bg-[#211312] text-[#ab9a86] border-[#3b1b18]' };

                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => {
                      setSelectedDate(day.date);
                      setMonitorTab('dia');
                    }}
                    className="w-full text-left p-3.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] hover:border-[#d9ac3c] transition-colors cursor-pointer space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong className="text-sm font-bold text-[#f2e8d2]">
                          {day.date === todayISO
                            ? `Hoje (${formatDateBR(day.date)})`
                            : formatDateBR(day.date)}
                        </strong>
                        <span className="text-xs text-[#ab9a86] ml-2">
                          {day.mealsCount} refeição(ões)
                        </span>
                      </div>
                      <div className="flex items-center gap-2 tabular-nums">
                        <strong className="text-sm font-bold text-[#d9ac3c]">
                          {day.totals.kcal}
                          {day.goalCalories ? ` / ${day.goalCalories}` : ''} kcal
                        </strong>
                        <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>
                    </div>

                    {Boolean(day.goalCalories && day.goalCalories > 0) && day.totals.itemsCount > 0 && (
                      <div className="w-full h-1.5 rounded-full bg-[#241312] overflow-hidden">
                        <motion.div
                          className="h-full rounded-full"
                          initial={{ width: 0 }}
                          animate={{
                            width: `${pct}%`,
                            backgroundColor:
                              day.adherenceStatus === 'over' ? '#f87171' : '#d9ac3c',
                          }}
                          transition={{ type: 'spring', damping: 20, stiffness: 120, mass: 0.8 }}
                        />
                      </div>
                    )}

                    {day.totals.itemsCount > 0 && (
                      <div className="text-xs text-[#ab9a86] tabular-nums">
                        P: {day.totals.protein}g · C: {day.totals.carbs}g · G: {day.totals.fat}g · Fibras:{' '}
                        {day.totals.fiber}g
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Food Search & Quantity Modal */}
      {foodModalState.open && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setFoodModalState({ open: false, targetPeriod: 'cafe' });
            }
          }}
          className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
        >
          <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-t-2xl sm:rounded-2xl w-full max-w-xl h-[92dvh] sm:h-auto sm:max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom,0px)] sm:pb-0">
            <div className="px-4 py-3.5 border-b border-[#3b1b18] bg-[#211312] flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h3 className="font-cinzel text-base font-bold text-[#d9ac3c] truncate">
                  {foodModalState.editingItem
                    ? 'Editar Alimento'
                    : `Adicionar em ${
                        foodModalState.targetCustomName ||
                        MEAL_PERIOD_META[foodModalState.targetPeriod].label
                      }`}
                </h3>
                <p className="text-xs text-[#ab9a86] truncate">
                  Valores nutricionais por 100g/100ml com conversão de medidas caseiras
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFoodModalState({ open: false, targetPeriod: 'cafe' })}
                className="min-w-[48px] min-h-[48px] rounded-xl text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#3b1b18] flex items-center justify-center cursor-pointer shrink-0"
                aria-label="Fechar busca de alimento"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {!selectedFood ? (
                <>
                  {/* Search Input */}
                  <div className="relative">
                    <Search className="w-5 h-5 text-[#ab9a86] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Buscar alimento (ex: frango, arroz, ovo, whey...)"
                      className="w-full min-h-[48px] pl-11 pr-4 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-base text-[#f2e8d2] placeholder:text-[#ab9a86]/70 focus:outline-none"
                      autoFocus
                    />
                  </div>

                  {/* Category Chips */}
                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {FOOD_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSearchCategory(cat)}
                        className={`min-h-[40px] px-3 rounded-xl text-xs font-bold border whitespace-nowrap cursor-pointer transition-colors ${
                          searchCategory === cat
                            ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                            : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                        }`}
                      >
                        {cat === 'all' ? 'Todos' : cat}
                      </button>
                    ))}
                  </div>

                  {/* Favorites & Recents quick section when query is empty */}
                  {!searchQuery.trim() && searchCategory === 'all' && (favoriteFoods.length > 0 || recentFoods.length > 0) && (
                    <div className="space-y-3">
                      {favoriteFoods.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="text-xs font-bold text-[#d9ac3c] flex items-center gap-1.5">
                            <Star className="w-3.5 h-3.5 fill-[#d9ac3c]" />
                            <span>Favoritos</span>
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {favoriteFoods.map((f) => (
                              <button
                                key={f.id}
                                type="button"
                                onClick={() => handleSelectFoodForPreview(f)}
                                className="min-h-[44px] px-3 py-1.5 rounded-xl bg-[#211510] border border-[#d9ac3c]/50 hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] cursor-pointer text-left"
                              >
                                {f.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {recentFoods.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="text-xs font-bold text-[#ab9a86] flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5" />
                            <span>Recentes</span>
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {recentFoods.map((f) => (
                              <button
                                key={f.id}
                                type="button"
                                onClick={() => handleSelectFoodForPreview(f)}
                                className="min-h-[44px] px-3 py-1.5 rounded-xl bg-[#1c1110] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] cursor-pointer text-left"
                              >
                                {f.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Food Results List */}
                  <div className="space-y-2">
                    <span className="text-xs text-[#ab9a86] block tabular-nums">
                      {searchResults.length} de {mergedCatalog.length} alimento(s)
                    </span>
                    {searchResults.length > 0 ? (
                      searchResults.map((food) => {
                        const isFav = (student.favoriteFoodIds || []).includes(food.id);
                        return (
                          <div
                            key={food.id}
                            className="p-3 rounded-xl bg-[#1c1110] border border-[#3b1b18] hover:border-[#d9ac3c]/70 flex items-center justify-between gap-2"
                          >
                            <button
                              type="button"
                              onClick={() => handleSelectFoodForPreview(food)}
                              className="flex-1 min-w-0 text-left cursor-pointer space-y-0.5 py-1"
                            >
                              <strong className="text-sm font-bold text-[#f2e8d2] block truncate">
                                {food.name}
                              </strong>
                              <span className="text-xs text-[#ab9a86] block tabular-nums">
                                {food.source === 'TACO' ? 'Tabela TACO · ' : ''}
                                {food.category} · <strong className="text-[#d9ac3c]">{food.kcal} kcal</strong> /100g
                                {' · '}P {food.protein}g · C {food.carbs}g · G {food.fat}g · Fib {food.fiber}g
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleFavoriteFood(food.id)}
                              className="min-w-[48px] min-h-[48px] rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] flex items-center justify-center cursor-pointer shrink-0"
                              aria-label={isFav ? 'Remover dos favoritos' : 'Favoritar alimento'}
                            >
                              <Star
                                className={`w-4 h-4 ${
                                  isFav ? 'text-[#d9ac3c] fill-[#d9ac3c]' : 'text-[#ab9a86]'
                                }`}
                              />
                            </button>
                          </div>
                        );
                      })
                    ) : (
                      <div className="p-6 rounded-xl bg-[#160d0d] border border-[#3b1b18] text-center text-sm text-[#ab9a86]">
                        Nenhum alimento encontrado para &ldquo;{searchQuery}&rdquo;.
                      </div>
                    )}
                  </div>
                </>
              ) : (
                /* Quantity + Unit + Real-Time Nutrition Preview */
                <form onSubmit={handleConfirmFood} className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#d9ac3c] block tabular-nums">
                        {selectedFood.source === 'TACO' ? 'Tabela TACO · ' : ''}
                        {selectedFood.category} · Base 100g ({selectedFood.kcal} kcal)
                      </span>
                      <strong className="text-base font-bold text-[#f2e8d2] block truncate">
                        {selectedFood.name}
                      </strong>
                    </div>
                    {!foodModalState.editingItem && (
                      <button
                        type="button"
                        onClick={() => setSelectedFood(null)}
                        className="min-h-[44px] px-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] cursor-pointer shrink-0"
                      >
                        Trocar
                      </button>
                    )}
                  </div>

                  {/* Quantity + Unit Inputs (16px font size for mobile) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-[#f2e8d2] block">
                        Quantidade
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min="0.1"
                        inputMode="decimal"
                        value={quantityInput}
                        onChange={(e) => setQuantityInput(e.target.value)}
                        className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-base font-bold text-[#d9ac3c] focus:outline-none tabular-nums"
                        required
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-[#f2e8d2] block">
                        Unidade / Medida caseira
                      </label>
                      <select
                        value={selectedUnitIdx}
                        onChange={(e) => {
                          const idx = Number(e.target.value);
                          setSelectedUnitIdx(idx);
                          const nextUnit = selectedFood.units[idx];
                          if (nextUnit) {
                            setQuantityInput(nextUnit.grams > 1 ? '1' : '100');
                          }
                        }}
                        className="w-full min-h-[48px] px-3 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-base font-semibold text-[#f2e8d2] focus:outline-none cursor-pointer"
                      >
                        {selectedFood.units.map((u, idx) => (
                          <option key={u.label} value={idx}>
                            {u.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Quick portion helpers */}
                  <div className="flex flex-wrap gap-1.5">
                    {(activeUnit && activeUnit.grams > 1
                      ? [0.5, 1, 2, 3, 4]
                      : [50, 100, 150, 200, 250]
                    ).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setQuantityInput(String(preset))}
                        className="min-h-[40px] px-3 rounded-xl bg-[#1c1110] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] cursor-pointer tabular-nums"
                      >
                        {preset} {activeUnit?.grams === 1 ? activeUnit.label : 'x'}
                      </button>
                    ))}
                  </div>

                  {/* Real-time Calculation Preview */}
                  <div className="p-4 rounded-2xl bg-[#1c1110] border border-[#d9ac3c]/60 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#d9ac3c]">
                        Prévia em tempo real
                      </span>
                      {livePreview && (
                        <span className="text-xs text-[#ab9a86] tabular-nums">
                          Equivalente: {livePreview.gramsEquivalent}g
                        </span>
                      )}
                    </div>

                    {livePreview ? (
                      <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 text-center tabular-nums">
                        <div className="p-2 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
                          <span className="text-[10px] text-[#ab9a86] block">Kcal</span>
                          <strong className="text-sm font-bold text-[#f2e8d2]">
                            {livePreview.kcal}
                          </strong>
                        </div>
                        <div className="p-2 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
                          <span className="text-[10px] text-[#d9ac3c] block">Prot</span>
                          <strong className="text-sm font-bold text-[#f2e8d2]">
                            {livePreview.protein}g
                          </strong>
                        </div>
                        <div className="p-2 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
                          <span className="text-[10px] text-[#6fa8bf] block">Carb</span>
                          <strong className="text-sm font-bold text-[#f2e8d2]">
                            {livePreview.carbs}g
                          </strong>
                        </div>
                        <div className="p-2 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
                          <span className="text-[10px] text-[#e67e22] block">Gord</span>
                          <strong className="text-sm font-bold text-[#f2e8d2]">
                            {livePreview.fat}g
                          </strong>
                        </div>
                        <div className="p-2 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
                          <span className="text-[10px] text-emerald-400 block">Fibra</span>
                          <strong className="text-sm font-bold text-[#f2e8d2]">
                            {livePreview.fiber}g
                          </strong>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-[#f87171]">
                        Informe uma quantidade positiva para visualizar os nutrientes.
                      </p>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setFoodModalState({ open: false, targetPeriod: 'cafe' })}
                      className="min-h-[48px] px-4 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold text-sm cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={!livePreview}
                      className="flex-1 min-h-[48px] py-3 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-base sm:text-sm hover:brightness-110 disabled:opacity-40 flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Check className="w-5 h-5" />
                      <span>
                        {foodModalState.editingItem ? 'Salvar alteração' : 'Confirmar alimento'}
                      </span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Extra Custom Meal Modal */}
      {extraMealModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setExtraMealModalOpen(false);
          }}
          className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
        >
          <form
            onSubmit={handleCreateExtraMeal}
            className="bg-[#150c0c] border border-[#d9ac3c] rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:pb-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#3b1b18]">
              <h3 className="font-cinzel text-base font-bold text-[#d9ac3c]">
                Nova Refeição Personalizada
              </h3>
              <button
                type="button"
                onClick={() => setExtraMealModalOpen(false)}
                className="min-w-[48px] min-h-[48px] rounded-xl text-[#ab9a86] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-[#f2e8d2] block mb-1">
                  Nome da Refeição
                </label>
                <input
                  type="text"
                  value={extraMealName}
                  onChange={(e) => setExtraMealName(e.target.value)}
                  placeholder="Ex: Pré-treino, Ceia, Pós-treino"
                  className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-base text-[#f2e8d2] focus:outline-none"
                  required
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {['Pré-treino', 'Pós-treino', 'Ceia', 'Lanche da Manhã'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setExtraMealName(preset)}
                    className="min-h-[40px] px-3 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs text-[#f2e8d2] cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <div>
                <label className="text-xs font-bold text-[#f2e8d2] block mb-1">
                  Horário aproximado
                </label>
                <input
                  type="time"
                  value={extraMealTime}
                  onChange={(e) => setExtraMealTime(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-base text-[#f2e8d2] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setExtraMealModalOpen(false)}
                className="min-h-[48px] px-4 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold text-sm cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[48px] py-3 px-3 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Criar Refeição</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Student Food Swap Modal (Smart Equivalents + Full Catalog Search) */}
      {swapPickerState && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setSwapPickerState(null);
          }}
          className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
        >
          <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-t-2xl sm:rounded-2xl w-full max-w-lg max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom,0px)] sm:pb-0">
            <div className="px-4 py-3.5 border-b border-[#3b1b18] bg-[#211312] flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h3 className="font-cinzel text-base font-bold text-[#d9ac3c] truncate">
                  Trocar Alimento
                </h3>
                <p className="text-xs text-[#ab9a86] truncate tabular-nums">
                  Original: {swapPickerState.item.foodName} ({swapPickerState.item.quantity}{' '}
                  {swapPickerState.item.unitLabel} · {swapPickerState.item.kcal} kcal · P{' '}
                  {swapPickerState.item.protein}g)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSwapPickerState(null)}
                className="min-w-[48px] min-h-[48px] rounded-xl text-[#ab9a86] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mode Switcher: Equivalentes vs Buscar Outro */}
            <div className="px-4 pt-3 pb-2 bg-[#150c0c] border-b border-[#3b1b18] shrink-0">
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#110909] border border-[#3b1b18]">
                <button
                  type="button"
                  onClick={() => setSwapModalTab('equivalentes')}
                  className={`min-h-[42px] px-3 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                    swapModalTab === 'equivalentes'
                      ? 'bg-[#d9ac3c] text-[#17130a] shadow-sm'
                      : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                  }`}
                >
                  Equivalentes ({smartSwapSuggestions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSwapModalTab('buscar')}
                  className={`min-h-[42px] px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                    swapModalTab === 'buscar'
                      ? 'bg-[#d9ac3c] text-[#17130a] shadow-sm'
                      : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                  }`}
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Buscar Alimento</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {swapModalTab === 'equivalentes' ? (
                <>
                  {smartSwapSuggestions.length > 0 ? (
                    smartSwapSuggestions.map((sug) => (
                      <button
                        key={sug.food.id}
                        type="button"
                        onClick={() => handleApplyStudentSwap(sug.calculatedItem)}
                        className="w-full min-h-[56px] p-3.5 rounded-xl bg-[#1a1010] border border-[#3b1b18] hover:border-emerald-400 text-left flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <strong className="text-base font-bold text-[#f2e8d2] block truncate">
                            {sug.grams} {sug.calculatedItem.unitLabel} de {sug.food.name}
                          </strong>
                          <span className="text-xs text-[#ab9a86] block tabular-nums">
                            {sug.calculatedItem.kcal} kcal · P {sug.calculatedItem.protein}g · C{' '}
                            {sug.calculatedItem.carbs}g · G {sug.calculatedItem.fat}g
                          </span>
                          <span className="text-[11px] text-emerald-300 block">{sug.matchReason}</span>
                        </div>
                        <span className="px-3 py-2 rounded-lg bg-[#d9ac3c] text-[#17130a] text-xs font-bold shrink-0">
                          Selecionar
                        </span>
                      </button>
                    ))
                  ) : (
                    <div className="p-6 text-center space-y-3">
                      <p className="text-sm text-[#ab9a86]">
                        Nenhuma sugestão automática equivalente encontrada para este item.
                      </p>
                      <button
                        type="button"
                        onClick={() => setSwapModalTab('buscar')}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-[#d9ac3c] text-[#17130a] text-xs font-bold cursor-pointer"
                      >
                        Buscar qualquer alimento no catálogo
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-3">
                  {/* Search input & Category filter */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#ab9a86] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={swapSearchQuery}
                      onChange={(e) => setSwapSearchQuery(e.target.value)}
                      placeholder="Buscar alimento (ex: batata doce, frango, ovo, banana...)"
                      className="w-full min-h-[46px] pl-10 pr-3.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm text-[#f2e8d2] placeholder:text-[#ab9a86]/70 focus:outline-none"
                    />
                  </div>

                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {FOOD_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSwapSearchCategory(cat)}
                        className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                          swapSearchCategory === cat
                            ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                            : 'bg-[#1a1010] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                        }`}
                      >
                        {cat === 'all' ? 'Todos' : cat}
                      </button>
                    ))}
                  </div>

                  {swapCustomFood && (
                    <div className="p-3.5 rounded-xl bg-[#16221b] border border-emerald-500/60 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[10px] font-bold uppercase text-emerald-300 block">
                            Alimento selecionado para troca
                          </span>
                          <strong className="text-sm font-bold text-[#f2e8d2] block truncate">
                            {swapCustomFood.name}
                          </strong>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSwapCustomFood(null)}
                          className="text-xs font-semibold text-[#ab9a86] hover:text-white cursor-pointer"
                        >
                          Trocar seleção
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[11px] font-bold text-[#ab9a86] block mb-1">
                            Quantidade
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={swapCustomQty}
                            onChange={(e) => setSwapCustomQty(e.target.value)}
                            className="w-full min-h-[44px] px-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm font-bold text-[#f2e8d2] focus:outline-none tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-[#ab9a86] block mb-1">
                            Unidade
                          </label>
                          <select
                            value={swapCustomUnitIdx}
                            onChange={(e) => setSwapCustomUnitIdx(Number(e.target.value))}
                            className="w-full min-h-[44px] px-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm text-[#f2e8d2] focus:outline-none"
                          >
                            {swapCustomFood.units.map((u, idx) => (
                              <option key={`${u.label}-${idx}`} value={idx}>
                                {u.label} ({u.grams}g)
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {swapCustomPreview && (
                        <div className="p-2.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-xs tabular-nums space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-[#ab9a86]">Novo alimento:</span>
                            <strong className="text-emerald-300">
                              {swapCustomPreview.kcal} kcal · P {swapCustomPreview.protein}g · C{' '}
                              {swapCustomPreview.carbs}g · G {swapCustomPreview.fat}g
                            </strong>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-[#ab9a86]">
                            <span>Diferença p/ original:</span>
                            <span>
                              {swapCustomPreview.kcal - swapPickerState.item.kcal >= 0 ? '+' : ''}
                              {swapCustomPreview.kcal - swapPickerState.item.kcal} kcal
                            </span>
                          </div>
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={!swapCustomPreview}
                        onClick={() => {
                          if (swapCustomPreview) handleApplyStudentSwap(swapCustomPreview);
                        }}
                        className="w-full min-h-[46px] py-2.5 rounded-xl bg-gradient-to-r from-[#34d399] to-[#059669] text-[#071810] font-bold text-xs hover:brightness-110 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <Check className="w-4 h-4" />
                        <span>Confirmar Troca</span>
                      </button>
                    </div>
                  )}

                  <div className="space-y-2">
                    {swapSearchResults.length > 0 ? (
                      swapSearchResults.map((food) => {
                        const isPicked = swapCustomFood?.id === food.id;
                        return (
                          <button
                            key={food.id}
                            type="button"
                            onClick={() => handleSelectCustomSwapFood(food)}
                            className={`w-full min-h-[54px] p-3 rounded-xl border text-left flex items-center justify-between gap-2.5 cursor-pointer ${
                              isPicked
                                ? 'bg-[#16221b] border-emerald-400'
                                : 'bg-[#1a1010] border-[#3b1b18] hover:border-[#d9ac3c]'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <strong className="text-sm font-bold text-[#f2e8d2] block truncate">
                                {food.name}
                              </strong>
                              <span className="text-[11px] text-[#ab9a86] tabular-nums block">
                                100g: {food.kcal} kcal · P {food.protein}g · C {food.carbs}g · G{' '}
                                {food.fat}g
                              </span>
                            </div>
                            <span className="px-2.5 py-1.5 rounded-lg bg-[#211312] border border-[#d9ac3c]/50 text-[#d9ac3c] text-xs font-bold shrink-0">
                              Escolher
                            </span>
                          </button>
                        );
                      })
                    ) : (
                      <div className="p-6 text-center text-xs text-[#ab9a86]">
                        Nenhum alimento encontrado para &ldquo;{swapSearchQuery}&rdquo;.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Student Read-Only Diet Version History Modal */}
      {versionModalOpen && publishedDietPlan && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setVersionModalOpen(false);
          }}
          className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
        >
          <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-t-2xl sm:rounded-2xl w-full max-w-lg max-h-[85dvh] flex flex-col shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom,0px)] sm:pb-0">
            <div className="px-4 py-3.5 border-b border-[#3b1b18] bg-[#211312] flex items-center justify-between gap-2">
              <h3 className="font-cinzel text-base font-bold text-[#d9ac3c]">
                Histórico de Versões da Dieta
              </h3>
              <button
                type="button"
                onClick={() => setVersionModalOpen(false)}
                className="min-w-[48px] min-h-[48px] rounded-xl text-[#ab9a86] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {(publishedDietPlan.versions || []).map((ver) => (
                <div
                  key={`${ver.version}-${ver.savedAt}`}
                  className="p-3 rounded-xl bg-[#1a1010] border border-[#3b1b18]"
                >
                  <strong className="text-sm font-bold text-[#f2e8d2] block">
                    {ver.label} · {ver.snapshot.title || 'Plano Alimentar'}
                  </strong>
                  <span className="text-xs text-[#ab9a86] block mt-0.5">
                    {new Date(ver.savedAt).toLocaleString('pt-BR', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                    {ver.note ? ` · ${ver.note}` : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Prep Video Player Modal */}
      {prepVideoPreview && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setPrepVideoPreview(null);
          }}
          className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
        >
          <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-[#3b1b18] bg-[#211312] flex items-center justify-between gap-2">
              <strong className="font-cinzel text-sm font-bold text-[#d9ac3c] truncate">
                Preparo · {prepVideoPreview.title}
              </strong>
              <button
                type="button"
                onClick={() => setPrepVideoPreview(null)}
                className="min-w-[48px] min-h-[48px] rounded-xl text-[#ab9a86] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4">
              {prepVideoPreview.kind === 'direct' ? (
                <video
                  src={prepVideoPreview.resolvedUrl}
                  controls
                  playsInline
                  className="w-full aspect-video rounded-xl bg-black"
                />
              ) : (
                <iframe
                  src={prepVideoPreview.resolvedUrl}
                  title={prepVideoPreview.title}
                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                  className="w-full aspect-video rounded-xl border border-[#3b1b18] bg-black"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
