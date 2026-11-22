import React, { useEffect, useMemo, useState } from 'react';
import {
  DietDayKey,
  DietaryRestrictionTag,
  FoodItem,
  ReadyDietCategory,
  ReadyDietPlanTemplate,
  Student,
} from '../types';
import {
  DIET_DAY_META,
  DIET_DAY_ORDER,
  READY_DIET_CATEGORY_LABELS,
  READY_DIET_CATEGORY_ORDER,
  READY_DIET_PLAN_TEMPLATES,
  round1,
  sumMealItems,
} from '../utils/nutrition';
import {
  DIETARY_RESTRICTION_META,
  RESTRICTION_TAG_ORDER,
  estimateTemplateAverageCalories,
  templateMatchesRestrictions,
} from '../utils/dietEngine';
import { BookOpen, Check, Flame, Scale, Search, Sparkles, Star, Trash2, X } from 'lucide-react';

interface ReadyDietCatalogModalProps {
  isOpen: boolean;
  student: Student;
  customFoods?: FoodItem[];
  favoriteIds?: string[];
  onToggleFavorite?: (templateId: string) => void;
  customTemplates?: ReadyDietPlanTemplate[];
  onDeleteCustomTemplate?: (templateId: string) => void;
  onApplyModel: (
    template: ReadyDietPlanTemplate,
    scaleFactor: number,
    syncMacros: boolean
  ) => void;
  onClose: () => void;
}

const MANUAL_SCALE_OPTIONS = [
  { label: '75%', value: 0.75 },
  { label: '85%', value: 0.85 },
  { label: '100%', value: 1 },
  { label: '115%', value: 1.15 },
  { label: '130%', value: 1.3 },
];

const CALORIE_TIERS = [1500, 1800, 2000, 2200, 2500, 2800, 3200];

export const ReadyDietCatalogModal: React.FC<ReadyDietCatalogModalProps> = ({
  isOpen,
  student,
  customFoods = [],
  favoriteIds = [],
  onToggleFavorite,
  customTemplates = [],
  onDeleteCustomTemplate,
  onApplyModel,
  onClose,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<ReadyDietCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRestrictions, setSelectedRestrictions] = useState<DietaryRestrictionTag[]>([]);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [scaleMode, setScaleMode] = useState<'kcal_tier' | 'manual' | 'auto_bw'>('manual');
  const [targetTierKcal, setTargetTierKcal] = useState<number>(
    student.macroGoal?.calories && student.macroGoal.calories > 800
      ? Math.round(student.macroGoal.calories)
      : 2000
  );
  const [manualScale, setManualScale] = useState<number>(1);
  const [syncMacros, setSyncMacros] = useState<boolean>(true);
  const [expandedModelId, setExpandedModelId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedCategory('all');
    setSearchQuery('');
    setSelectedRestrictions([]);
    setOnlyFavorites(false);
    setScaleMode('manual');
    setManualScale(1);
    setTargetTierKcal(
      student.macroGoal?.calories && student.macroGoal.calories > 800
        ? Math.round(student.macroGoal.calories)
        : 2000
    );
    setSyncMacros(true);
    setExpandedModelId(null);
  }, [isOpen, student.id, student.macroGoal?.calories]);

  const allTemplates = useMemo(
    () => [...customTemplates, ...READY_DIET_PLAN_TEMPLATES],
    [customTemplates]
  );

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const filteredModels = useMemo(() => {
    const normalized = searchQuery
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    return allTemplates
      .filter((tpl) => {
        if (onlyFavorites && !favoriteSet.has(tpl.id)) return false;
        if (selectedCategory !== 'all' && tpl.category !== selectedCategory) return false;
        if (
          selectedRestrictions.length > 0 &&
          !templateMatchesRestrictions(tpl, selectedRestrictions, customFoods)
        ) {
          return false;
        }
        if (!normalized) return true;
        const haystack = [
          tpl.title,
          tpl.badge,
          tpl.objectiveSummary,
          tpl.description,
          tpl.macroSplitLabel,
        ]
          .join(' ')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        return haystack.includes(normalized);
      })
      .sort((a, b) => Number(favoriteSet.has(b.id)) - Number(favoriteSet.has(a.id)));
  }, [
    allTemplates,
    onlyFavorites,
    favoriteSet,
    selectedCategory,
    selectedRestrictions,
    customFoods,
    searchQuery,
  ]);

  if (!isOpen) return null;

  const studentBw = student.bw && student.bw > 0 ? student.bw : 75;

  const toggleRestriction = (tag: DietaryRestrictionTag) => {
    setSelectedRestrictions((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const resolveScaleFactor = (tpl: ReadyDietPlanTemplate): number => {
    if (scaleMode === 'kcal_tier') {
      const baseKcal = Math.max(800, estimateTemplateAverageCalories(tpl));
      const clampedTarget = Math.max(1000, Math.min(5000, targetTierKcal || 2000));
      return Math.max(0.55, Math.min(2.1, Math.round((clampedTarget / baseKcal) * 20) / 20));
    }
    if (scaleMode === 'auto_bw') {
      const baseBw = tpl.baseWeightKg > 0 ? tpl.baseWeightKg : 75;
      return Math.max(0.6, Math.min(1.6, Math.round((studentBw / baseBw) * 20) / 20));
    }
    return manualScale;
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-4xl max-h-[92dvh] rounded-t-2xl sm:rounded-2xl bg-[#150c0c] border border-[#d9ac3c]/60 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-[#3b1b18] flex items-start justify-between gap-3 bg-[#1a0f0f]">
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#d9ac3c] flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5" />
              <span>Biblioteca de Templates Prontos · Base TACO</span>
            </span>
            <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#f2e8d2] truncate mt-0.5">
              Protocolos para {student.name}
            </h3>
            <p className="text-xs text-[#ab9a86]">
              Emagrecimento, Cutting, Hipertrofia, Manutenção, Bulking, Cetogênica e Ciclo 2×1 / 3×1 com escalonamento calórico
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Fechar modelos de dieta"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Portion Adjustment + Filters */}
        <div className="p-3.5 border-b border-[#3b1b18] bg-[#120a0a] space-y-3">
          {/* Scale controls */}
          <div className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-2.5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#d9ac3c] flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5" />
                <span>Escalonamento Calórico / Porções</span>
              </span>
              <label className="flex items-center gap-2 text-xs text-[#f2e8d2] cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={syncMacros}
                  onChange={(e) => setSyncMacros(e.target.checked)}
                  className="w-4 h-4 accent-[#d9ac3c] rounded cursor-pointer"
                />
                <span>Sincronizar meta diária com o template aplicado</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setScaleMode('manual')}
                className={`min-h-[36px] px-3 py-1 rounded-lg border text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                  scaleMode === 'manual'
                    ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                    : 'bg-[#1a1010] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                Escala Manual (%)
              </button>
              <button
                type="button"
                onClick={() => setScaleMode('kcal_tier')}
                className={`min-h-[36px] px-3 py-1 rounded-lg border text-xs font-bold whitespace-nowrap cursor-pointer transition-colors inline-flex items-center gap-1 ${
                  scaleMode === 'kcal_tier'
                    ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                    : 'bg-[#1a1010] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Por Faixa Calórica (kcal)</span>
              </button>
              <button
                type="button"
                onClick={() => setScaleMode('auto_bw')}
                className={`min-h-[36px] px-3 py-1 rounded-lg border text-xs font-bold whitespace-nowrap cursor-pointer transition-colors tabular-nums ${
                  scaleMode === 'auto_bw'
                    ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                    : 'bg-[#1a1010] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                Proporcional ao Peso ({studentBw} kg)
              </button>
            </div>

            {scaleMode === 'manual' && (
              <div className="flex flex-wrap gap-1.5">
                {MANUAL_SCALE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setManualScale(opt.value)}
                    className={`min-h-[36px] px-3 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap cursor-pointer tabular-nums transition-colors ${
                      manualScale === opt.value
                        ? 'bg-[#211510] border-[#d9ac3c] text-[#d9ac3c]'
                        : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {scaleMode === 'kcal_tier' && (
              <div className="flex flex-wrap items-center gap-1.5">
                {CALORIE_TIERS.map((kcal) => (
                  <button
                    key={kcal}
                    type="button"
                    onClick={() => setTargetTierKcal(kcal)}
                    className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-bold cursor-pointer tabular-nums ${
                      targetTierKcal === kcal
                        ? 'bg-[#211510] border-[#d9ac3c] text-[#d9ac3c]'
                        : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                    }`}
                  >
                    {kcal} kcal
                  </button>
                ))}
                <input
                  type="number"
                  min={1000}
                  max={5000}
                  step={50}
                  value={targetTierKcal}
                  onChange={(e) => setTargetTierKcal(Number(e.target.value) || 2000)}
                  className="w-24 min-h-[36px] px-2.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] tabular-nums focus:outline-none"
                  aria-label="Kcal alvo customizada"
                />
              </div>
            )}
          </div>

          {/* Search + Favorite + Restriction Filters */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#ab9a86] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar modelo (ex: manutenção, cutting, vegetariano, ciclo 2x1)..."
                className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl bg-[#1a1010] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs sm:text-sm text-[#f2e8d2] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setOnlyFavorites((prev) => !prev)}
                className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  onlyFavorites
                    ? 'bg-[#211510] border-[#d9ac3c] text-[#d9ac3c]'
                    : 'bg-[#1a1010] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${onlyFavorites ? 'fill-[#d9ac3c]' : ''}`} />
                <span>Favoritos</span>
              </button>
              {RESTRICTION_TAG_ORDER.map((tag) => {
                const active = selectedRestrictions.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleRestriction(tag)}
                    className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                      active
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                        : 'bg-[#1a1010] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                    }`}
                  >
                    {DIETARY_RESTRICTION_META[tag].shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {READY_DIET_CATEGORY_ORDER.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[36px] px-3 py-1 rounded-lg border text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                  selectedCategory === cat
                    ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                    : 'bg-[#1a1010] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                {READY_DIET_CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>
        </div>

        {/* Models List */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {filteredModels.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#ab9a86] rounded-xl bg-[#1a1010] border border-[#3b1b18]">
              Nenhum template compatível com os filtros selecionados.
            </div>
          ) : (
            filteredModels.map((tpl) => {
              const scale = resolveScaleFactor(tpl);
              const perDayTotals = DIET_DAY_ORDER.reduce(
                (acc, dayKey) => {
                  const slots = tpl.weeklyMeals[dayKey] || [];
                  const items = slots.flatMap((s) => s.items || []);
                  const base = sumMealItems(items);
                  acc[dayKey] = {
                    kcal: Math.round(base.kcal * scale),
                    protein: round1(base.protein * scale),
                    carbs: round1(base.carbs * scale),
                    fat: round1(base.fat * scale),
                    fiber: round1(base.fiber * scale),
                  };
                  return acc;
                },
                {} as Record<
                  DietDayKey,
                  { kcal: number; protein: number; carbs: number; fat: number; fiber: number }
                >
              );

              const avgKcal = Math.round(
                DIET_DAY_ORDER.reduce((sum, d) => sum + perDayTotals[d].kcal, 0) / 7
              );
              const avgP = round1(
                DIET_DAY_ORDER.reduce((sum, d) => sum + perDayTotals[d].protein, 0) / 7
              );
              const avgC = round1(
                DIET_DAY_ORDER.reduce((sum, d) => sum + perDayTotals[d].carbs, 0) / 7
              );
              const avgG = round1(
                DIET_DAY_ORDER.reduce((sum, d) => sum + perDayTotals[d].fat, 0) / 7
              );
              const avgFib = round1(
                DIET_DAY_ORDER.reduce((sum, d) => sum + perDayTotals[d].fiber, 0) / 7
              );
              const isExpanded = expandedModelId === tpl.id;
              const segSlots = tpl.weeklyMeals.seg || [];
              const isFav = favoriteSet.has(tpl.id);
              const isCustomTpl = customTemplates.some((c) => c.id === tpl.id);

              return (
                <div
                  key={tpl.id}
                  className="p-4 rounded-xl bg-[#1a1010] border border-[#3b1b18] hover:border-[#d9ac3c]/60 transition-colors space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#d9ac3c] tabular-nums">
                        <span>{tpl.badge}</span>
                        <span>· v{tpl.version || 1}</span>
                        <span>· {tpl.macroSplitLabel}</span>
                        <span>· Escala {Math.round(scale * 100)}%</span>
                        {isCustomTpl && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/40 text-emerald-300">
                            Template Salvo
                          </span>
                        )}
                      </div>
                      <h4 className="font-cinzel text-sm sm:text-base font-bold text-[#f2e8d2]">
                        {tpl.title}
                      </h4>
                      <p className="text-xs text-[#ab9a86]">{tpl.description}</p>
                      {tpl.restrictionTags && tpl.restrictionTags.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {tpl.restrictionTags.map((tag) => (
                            <span
                              key={tag}
                              className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#13261d] border border-emerald-500/40 text-emerald-300"
                            >
                              {DIETARY_RESTRICTION_META[tag].shortLabel}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {onToggleFavorite && (
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(tpl.id)}
                          className={`min-w-[42px] min-h-[42px] rounded-xl border flex items-center justify-center cursor-pointer ${
                            isFav
                              ? 'bg-[#211510] border-[#d9ac3c] text-[#d9ac3c]'
                              : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#d9ac3c]'
                          }`}
                          title={isFav ? 'Remover dos favoritos' : 'Favoritar template'}
                        >
                          <Star className={`w-4 h-4 ${isFav ? 'fill-[#d9ac3c]' : ''}`} />
                        </button>
                      )}
                      {isCustomTpl && onDeleteCustomTemplate && (
                        <button
                          type="button"
                          onClick={() => onDeleteCustomTemplate(tpl.id)}
                          className="min-w-[42px] min-h-[42px] rounded-xl bg-[#150c0c] border border-red-900/50 text-red-400 hover:bg-red-950/30 flex items-center justify-center cursor-pointer"
                          title="Excluir template salvo"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedModelId((prev) => (prev === tpl.id ? null : tpl.id))
                        }
                        className="min-h-[42px] px-3 py-1.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] cursor-pointer whitespace-nowrap"
                      >
                        {isExpanded ? 'Ocultar Cardápio' : 'Ver Refeições'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onApplyModel(tpl, scale, syncMacros)}
                        className="min-h-[42px] px-4 py-1.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold hover:brightness-110 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Check className="w-4 h-4" />
                        <span>Aplicar Protocolo</span>
                      </button>
                    </div>
                  </div>

                  {/* Weekly Average Bar */}
                  <div className="p-2.5 rounded-lg bg-[#120a0a] border border-[#3b1b18] flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                    <span className="text-[#ab9a86]">
                      Média semanal estimada:{' '}
                      <strong className="text-[#d9ac3c]">{avgKcal} kcal/dia</strong>
                    </span>
                    <span className="text-[#f2e8d2]">
                      <strong className="text-[#d9ac3c]">{avgP}g P</strong> ·{' '}
                      <strong className="text-[#6fa8bf]">{avgC}g C</strong> ·{' '}
                      <strong className="text-[#e67e22]">{avgG}g G</strong> ·{' '}
                      <span className="text-emerald-400">{avgFib}g Fib</span>
                    </span>
                  </div>

                  {/* Day-by-Day Strip (Highlights Low vs High Carb days on Ciclo de Carboidratos) */}
                  {tpl.category === 'ciclo_carbo' && (
                    <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5 tabular-nums">
                      {DIET_DAY_ORDER.map((dayKey) => {
                        const dt = perDayTotals[dayKey];
                        const isHigh = dt.carbs >= avgC * 1.15;
                        const isMod = !isHigh && dt.carbs >= avgC * 0.92;
                        return (
                          <div
                            key={dayKey}
                            className={`p-2 rounded-lg border text-center ${
                              isHigh
                                ? 'bg-[#13261d] border-emerald-500/45 text-emerald-300'
                                : isMod
                                ? 'bg-[#211810] border-[#d9ac3c]/45 text-[#d9ac3c]'
                                : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                            }`}
                          >
                            <strong className="text-[11px] font-bold block text-[#f2e8d2]">
                              {DIET_DAY_META[dayKey].shortLabel}
                            </strong>
                            <span className="text-[10px] font-bold block">
                              {isHigh ? 'HIGH' : isMod ? 'MOD' : 'LOW'}
                            </span>
                            <span className="text-[10px] block opacity-90">
                              {dt.carbs}g C · {dt.kcal}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Expandable Day 1 meal breakdown */}
                  {isExpanded && (
                    <div className="p-3 rounded-xl bg-[#120a0a] border border-[#3b1b18] space-y-2 animate-fade-in">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#ab9a86] flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-[#d9ac3c]" />
                        <span>
                          Estrutura base de {tpl.category === 'ciclo_carbo' ? 'Segunda (Low Carb)' : 'um dia'} ({segSlots.length} refeições)
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {segSlots.map((slot) => {
                          const slotSum = sumMealItems(slot.items);
                          return (
                            <div
                              key={slot.id}
                              className="p-2.5 rounded-lg bg-[#160d0d] border border-[#3b1b18] space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                                <strong className="font-bold text-[#f2e8d2] truncate">
                                  {slot.time} · {slot.title}
                                </strong>
                                <span className="text-[#d9ac3c] font-bold shrink-0">
                                  {Math.round(slotSum.kcal * scale)} kcal
                                </span>
                              </div>
                              <p className="text-[11px] text-[#ab9a86]">
                                {slot.items
                                  .map((it) => `${it.foodName} (${round1(it.quantity * scale)} ${it.unitLabel})`)
                                  .join(' · ')}
                              </p>
                              {slot.substitutions && (
                                <p className="text-[10px] text-[#d9ac3c]">
                                  Substituições: {slot.substitutions}
                                </p>
                              )}
                              {(slot.options || []).length > 0 && (
                                <p className="text-[10px] text-emerald-300">
                                  +{slot.options!.length} opção(ões) alternativa(s) de troca incluída(s)
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      {tpl.generalNotes && (
                        <p className="text-[11px] text-[#ab9a86] pt-1 border-t border-[#3b1b18]/70">
                          <strong className="text-[#d9ac3c]">Conduta sugerida:</strong>{' '}
                          {tpl.generalNotes}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
