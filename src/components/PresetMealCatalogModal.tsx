import React, { useEffect, useMemo, useState } from 'react';
import { PresetMealCategory, PresetMealTemplate } from '../types';
import {
  PRESET_MEAL_CATEGORY_META,
  PRESET_MEAL_CATEGORY_ORDER,
  PRESET_MEAL_TEMPLATES,
  sumMealItems,
} from '../utils/nutrition';
import { BookOpen, Check, Plus, Search, Sparkles, X } from 'lucide-react';

interface PresetMealCatalogModalProps {
  isOpen: boolean;
  targetMealTitle?: string;
  targetOptionLabel?: string;
  hasTargetMeal: boolean;
  defaultCategory?: PresetMealCategory | 'all';
  onSelectTemplate: (
    template: PresetMealTemplate,
    mode: 'replace' | 'new_option' | 'new_meal'
  ) => void;
  onClose: () => void;
}

export const PresetMealCatalogModal: React.FC<PresetMealCatalogModalProps> = ({
  isOpen,
  targetMealTitle,
  targetOptionLabel,
  hasTargetMeal,
  defaultCategory = 'all',
  onSelectTemplate,
  onClose,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<PresetMealCategory | 'all'>(
    defaultCategory
  );
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setSelectedCategory(defaultCategory);
    setSearchQuery('');
  }, [isOpen, defaultCategory]);

  const filteredTemplates = useMemo(() => {
    const normalized = searchQuery
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    return PRESET_MEAL_TEMPLATES.filter((tpl) => {
      if (selectedCategory !== 'all' && tpl.category !== selectedCategory) return false;
      if (!normalized) return true;
      const haystack = [
        tpl.title,
        tpl.goalTag,
        tpl.description,
        ...tpl.items.map((it) => it.foodName),
      ]
        .join(' ')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      return haystack.includes(normalized);
    });
  }, [selectedCategory, searchQuery]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-3xl max-h-[92vh] rounded-t-2xl sm:rounded-2xl bg-[#150c0c] border border-[#d9ac3c]/60 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 border-b border-[#3b1b18] flex items-start justify-between gap-3 bg-[#1a0f0f]">
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#d9ac3c] flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5" />
              <span>Cardápio de Opções Pré-Montadas</span>
            </span>
            <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#f2e8d2] truncate mt-0.5">
              {hasTargetMeal
                ? `${targetMealTitle || 'Refeição'}${targetOptionLabel ? ` · ${targetOptionLabel}` : ''}`
                : 'Adicionar Refeição Pré-Montada ao Dia'}
            </h3>
            <p className="text-xs text-[#ab9a86]">
              Escolha um combo pronto com macros calculados e personalize livremente depois
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[42px] min-h-[42px] rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Fechar cardápio pré-montado"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search + Category Filters */}
        <div className="p-3.5 border-b border-[#3b1b18] bg-[#120a0a] space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-[#ab9a86] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por prato, objetivo (cutting, bulking) ou alimento (frango, aveia, tilápia)..."
              className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl bg-[#1a1010] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs sm:text-sm text-[#f2e8d2] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                selectedCategory === 'all'
                  ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                  : 'bg-[#1a1010] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              Todos ({PRESET_MEAL_TEMPLATES.length})
            </button>
            {PRESET_MEAL_CATEGORY_ORDER.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                  selectedCategory === cat
                    ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                    : 'bg-[#1a1010] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                {PRESET_MEAL_CATEGORY_META[cat].shortLabel}
              </button>
            ))}
          </div>
        </div>

        {/* Templates List */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {filteredTemplates.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#ab9a86] rounded-xl bg-[#1a1010] border border-[#3b1b18]">
              Nenhuma opção pré-montada encontrada para &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            filteredTemplates.map((tpl) => {
              const totals = sumMealItems(tpl.items);
              return (
                <div
                  key={tpl.id}
                  className="p-3.5 rounded-xl bg-[#1a1010] border border-[#3b1b18] hover:border-[#d9ac3c]/60 transition-colors space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-full bg-[#211510] border border-[#d9ac3c]/40 text-[10px] font-bold text-[#d9ac3c]">
                          {PRESET_MEAL_CATEGORY_META[tpl.category].shortLabel}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-bold text-emerald-300 flex items-center gap-1">
                          <Sparkles className="w-2.5 h-2.5" />
                          {tpl.goalTag}
                        </span>
                      </div>
                      <h4 className="font-cinzel text-sm sm:text-base font-bold text-[#f2e8d2]">
                        {tpl.title}
                      </h4>
                      <p className="text-xs text-[#ab9a86]">{tpl.description}</p>
                    </div>

                    <div className="text-right tabular-nums shrink-0 px-2.5 py-1.5 rounded-lg bg-[#150c0c] border border-[#3b1b18]">
                      <strong className="text-sm font-bold text-[#d9ac3c] block">
                        {totals.kcal} kcal
                      </strong>
                      <span className="text-[11px] text-[#ab9a86]">
                        P {totals.protein}g · C {totals.carbs}g · G {totals.fat}g
                      </span>
                    </div>
                  </div>

                  {/* Food items preview */}
                  <div className="flex flex-wrap gap-1.5">
                    {tpl.items.map((item) => (
                      <span
                        key={item.id}
                        className="px-2 py-1 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-[11px] text-[#f2e8d2] tabular-nums"
                      >
                        <strong className="text-[#d9ac3c]">
                          {item.quantity} {item.unitLabel}
                        </strong>{' '}
                        {item.foodName}
                      </span>
                    ))}
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-[#3b1b18]/70">
                    {hasTargetMeal ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onSelectTemplate(tpl, 'replace')}
                          className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#211312] border border-[#d9ac3c]/60 hover:border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] flex items-center gap-1.5 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>
                            Aplicar em {targetOptionLabel || 'Opção 1 (Principal)'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectTemplate(tpl, 'new_option')}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold hover:brightness-110 flex items-center gap-1.5 cursor-pointer shadow-sm"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>+ Adicionar como Nova Opção p/ Aluno</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectTemplate(tpl, 'new_meal')}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold hover:brightness-110 flex items-center gap-1.5 cursor-pointer shadow-sm"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Adicionar Refeição ao Dia</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
