import React, { useEffect, useMemo, useState } from 'react';
import { FoodItem, MealFoodItem } from '../types';
import { uid } from '../utils/calc';
import {
  FOOD_CATEGORY_LIST,
  FOOD_DATABASE,
  calculateFoodNutrition,
  findFoodById,
  round1,
  searchFoodsLocal,
} from '../utils/nutrition';
import { appToast } from './AppDialogHost';
import { Check, Plus, Search, Sparkles, X } from 'lucide-react';

interface FoodPickerModalProps {
  isOpen: boolean;
  mealTitle: string;
  editingItem?: MealFoodItem | null;
  onConfirm: (item: MealFoodItem) => void;
  onClose: () => void;
}

export const FoodPickerModal: React.FC<FoodPickerModalProps> = ({
  isOpen,
  mealTitle,
  editingItem,
  onConfirm,
  onClose,
}) => {
  const [mode, setMode] = useState<'database' | 'custom'>('database');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchCategory, setSearchCategory] = useState<string>('all');
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [quantityInput, setQuantityInput] = useState<string>('100');
  const [selectedUnitIdx, setSelectedUnitIdx] = useState<number>(0);

  // Custom food inputs
  const [customName, setCustomName] = useState('');
  const [customQty, setCustomQty] = useState('1');
  const [customUnit, setCustomUnit] = useState('porção');
  const [customGrams, setCustomGrams] = useState('100');
  const [customKcal, setCustomKcal] = useState('');
  const [customProtein, setCustomProtein] = useState('');
  const [customCarbs, setCustomCarbs] = useState('');
  const [customFat, setCustomFat] = useState('');
  const [customFiber, setCustomFiber] = useState('0');

  useEffect(() => {
    if (!isOpen) return;
    setSearchQuery('');
    setSearchCategory('all');

    if (editingItem) {
      const dbFood = findFoodById(editingItem.foodId);
      if (dbFood) {
        setMode('database');
        setSelectedFood(dbFood);
        setQuantityInput(String(editingItem.quantity));
        const unitIdx = Math.max(
          0,
          dbFood.units.findIndex((u) => u.label === editingItem.unitLabel)
        );
        setSelectedUnitIdx(unitIdx);
      } else {
        setMode('custom');
        setSelectedFood(null);
        setCustomName(editingItem.foodName);
        setCustomQty(String(editingItem.quantity));
        setCustomUnit(editingItem.unitLabel);
        setCustomGrams(String(editingItem.gramsEquivalent));
        setCustomKcal(String(editingItem.kcal));
        setCustomProtein(String(editingItem.protein));
        setCustomCarbs(String(editingItem.carbs));
        setCustomFat(String(editingItem.fat));
        setCustomFiber(String(editingItem.fiber));
      }
    } else {
      setMode('database');
      setSelectedFood(null);
      setQuantityInput('100');
      setSelectedUnitIdx(0);
      setCustomName('');
      setCustomQty('1');
      setCustomUnit('porção');
      setCustomGrams('100');
      setCustomKcal('');
      setCustomProtein('');
      setCustomCarbs('');
      setCustomFat('');
      setCustomFiber('0');
    }
  }, [isOpen, editingItem]);

  const searchResults = useMemo(
    () => searchFoodsLocal(searchQuery, searchCategory, 1, 60).items,
    [searchQuery, searchCategory]
  );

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
      editingItem?.id
    );
  }, [selectedFood, activeUnit, parsedQty, editingItem?.id]);

  if (!isOpen) return null;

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

  const handleConfirmDatabase = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFood || !activeUnit) return;
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      appToast('Informe uma quantidade maior que zero.', 'error');
      return;
    }
    const item = calculateFoodNutrition(
      selectedFood,
      parsedQty,
      activeUnit.grams,
      activeUnit.label,
      editingItem?.id
    );
    if (!item) {
      appToast('Quantidade inválida.', 'error');
      return;
    }
    onConfirm(item);
  };

  const handleConfirmCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const name = customName.trim();
    if (!name) {
      appToast('Informe o nome do alimento.', 'error');
      return;
    }
    const qty = Math.max(0.1, round1(Number(customQty.replace(',', '.')) || 1));
    const grams = Math.max(1, round1(Number(customGrams.replace(',', '.')) || 100));
    const protein = Math.max(0, round1(Number(customProtein.replace(',', '.')) || 0));
    const carbs = Math.max(0, round1(Number(customCarbs.replace(',', '.')) || 0));
    const fat = Math.max(0, round1(Number(customFat.replace(',', '.')) || 0));
    const fiber = Math.max(0, round1(Number(customFiber.replace(',', '.')) || 0));
    const rawKcal = Number(customKcal.replace(',', '.'));
    const kcal =
      Number.isFinite(rawKcal) && rawKcal >= 0 && customKcal.trim() !== ''
        ? Math.round(rawKcal)
        : Math.round(protein * 4 + carbs * 4 + fat * 9);

    onConfirm({
      id: editingItem?.id || uid(),
      foodId: editingItem?.foodId?.startsWith('custom_')
        ? editingItem.foodId
        : `custom_${uid()}`,
      foodName: name,
      quantity: qty,
      unitLabel: customUnit.trim() || 'porção',
      unitGrams: round1(grams / qty),
      gramsEquivalent: grams,
      kcal,
      protein,
      carbs,
      fat,
      fiber,
    });
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
    >
      <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-t-2xl sm:rounded-2xl w-full max-w-xl h-[92dvh] sm:h-auto sm:max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-[#3b1b18] bg-[#211312] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h3 className="font-cinzel text-base font-bold text-[#d9ac3c] truncate">
              {editingItem
                ? `Editar alimento — ${mealTitle}`
                : `Adicionar alimento em ${mealTitle}`}
            </h3>
            <p className="text-xs text-[#ab9a86] truncate">
              Escolha da tabela nutricional ou crie um item personalizado
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] rounded-xl text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#3b1b18] flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Fechar seletor de alimento"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode switch */}
        <div className="px-4 pt-3 shrink-0">
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#110909] border border-[#3b1b18]">
            <button
              type="button"
              onClick={() => setMode('database')}
              className={`min-h-[40px] px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                mode === 'database'
                  ? 'bg-[#211512] text-[#d9ac3c] border border-[#d9ac3c]/60'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>Tabela TACO/USDA</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('custom')}
              className={`min-h-[40px] px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                mode === 'custom'
                  ? 'bg-[#211512] text-[#d9ac3c] border border-[#d9ac3c]/60'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Alimento Personalizado</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {mode === 'database' ? (
            !selectedFood ? (
              <>
                <div className="relative">
                  <Search className="w-5 h-5 text-[#ab9a86] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar alimento (ex: frango, arroz, ovo, aveia...)"
                    className="w-full min-h-[46px] pl-11 pr-4 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm text-[#f2e8d2] placeholder:text-[#ab9a86]/70 focus:outline-none"
                    autoFocus
                  />
                </div>

                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {FOOD_CATEGORY_LIST.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSearchCategory(cat)}
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-bold border whitespace-nowrap cursor-pointer transition-colors ${
                        searchCategory === cat
                          ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                          : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                      }`}
                    >
                      {cat === 'all' ? 'Todos' : cat}
                    </button>
                  ))}
                </div>

                <div className="space-y-2">
                  <span className="text-xs text-[#ab9a86] block tabular-nums">
                    {searchResults.length} de {FOOD_DATABASE.length} alimento(s)
                  </span>
                  {searchResults.length > 0 ? (
                    searchResults.map((food) => (
                      <button
                        key={food.id}
                        type="button"
                        onClick={() => handleSelectFoodForPreview(food)}
                        className="w-full p-3 rounded-xl bg-[#1c1110] border border-[#3b1b18] hover:border-[#d9ac3c]/80 flex items-center justify-between gap-2 text-left cursor-pointer"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <strong className="text-sm font-bold text-[#f2e8d2] block truncate">
                            {food.name}
                          </strong>
                          <span className="text-xs text-[#ab9a86] block tabular-nums">
                            {food.category} ·{' '}
                            <strong className="text-[#d9ac3c]">{food.kcal} kcal</strong> /100g · P{' '}
                            {food.protein}g · C {food.carbs}g · G {food.fat}g
                          </span>
                        </div>
                        <span className="p-2 rounded-lg bg-[#211312] border border-[#d9ac3c]/40 text-[#d9ac3c] shrink-0">
                          <Plus className="w-4 h-4" />
                        </span>
                      </button>
                    ))
                  ) : (
                    <div className="p-5 rounded-xl bg-[#160d0d] border border-[#3b1b18] text-center space-y-2">
                      <p className="text-sm text-[#ab9a86]">
                        Nenhum alimento encontrado para &ldquo;{searchQuery}&rdquo;.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomName(searchQuery.trim());
                          setMode('custom');
                        }}
                        className="px-3.5 py-2 rounded-xl bg-[#211510] border border-[#d9ac3c]/60 text-xs font-bold text-[#d9ac3c] cursor-pointer"
                      >
                        Criar &ldquo;{searchQuery.trim() || 'alimento'}&rdquo; manualmente
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <form onSubmit={handleConfirmDatabase} className="space-y-4">
                <div className="p-3.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#d9ac3c] block">
                      {selectedFood.category} · Base 100g ({selectedFood.kcal} kcal)
                    </span>
                    <strong className="text-base font-bold text-[#f2e8d2] block truncate">
                      {selectedFood.name}
                    </strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedFood(null)}
                    className="min-h-[40px] px-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] cursor-pointer shrink-0"
                  >
                    Trocar
                  </button>
                </div>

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
                      className="w-full min-h-[46px] px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-base font-bold text-[#d9ac3c] focus:outline-none tabular-nums"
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
                      className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm font-semibold text-[#f2e8d2] focus:outline-none cursor-pointer"
                    >
                      {selectedFood.units.map((u, idx) => (
                        <option key={u.label} value={idx}>
                          {u.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(activeUnit && activeUnit.grams > 1
                    ? [0.5, 1, 2, 3, 4]
                    : [50, 100, 150, 200, 250]
                  ).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setQuantityInput(String(preset))}
                      className="min-h-[38px] px-3 rounded-xl bg-[#1c1110] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] cursor-pointer tabular-nums"
                    >
                      {preset} {activeUnit?.grams === 1 ? activeUnit.label : 'x'}
                    </button>
                  ))}
                </div>

                {livePreview && (
                  <div className="p-3.5 rounded-xl bg-[#1c1110] border border-[#d9ac3c]/60 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#d9ac3c]">Resumo do item</span>
                      <span className="text-[#ab9a86] tabular-nums">
                        {livePreview.gramsEquivalent}g equivalentes
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5 text-center tabular-nums">
                      <div className="p-2 rounded-lg bg-[#150c0c] border border-[#3b1b18]">
                        <span className="text-[10px] text-[#ab9a86] block">Kcal</span>
                        <strong className="text-sm font-bold text-[#f2e8d2]">
                          {livePreview.kcal}
                        </strong>
                      </div>
                      <div className="p-2 rounded-lg bg-[#150c0c] border border-[#3b1b18]">
                        <span className="text-[10px] text-[#d9ac3c] block">Prot</span>
                        <strong className="text-sm font-bold text-[#f2e8d2]">
                          {livePreview.protein}g
                        </strong>
                      </div>
                      <div className="p-2 rounded-lg bg-[#150c0c] border border-[#3b1b18]">
                        <span className="text-[10px] text-[#6fa8bf] block">Carb</span>
                        <strong className="text-sm font-bold text-[#f2e8d2]">
                          {livePreview.carbs}g
                        </strong>
                      </div>
                      <div className="p-2 rounded-lg bg-[#150c0c] border border-[#3b1b18]">
                        <span className="text-[10px] text-[#e67e22] block">Gord</span>
                        <strong className="text-sm font-bold text-[#f2e8d2]">
                          {livePreview.fat}g
                        </strong>
                      </div>
                      <div className="p-2 rounded-lg bg-[#150c0c] border border-[#3b1b18]">
                        <span className="text-[10px] text-emerald-400 block">Fib</span>
                        <strong className="text-sm font-bold text-[#f2e8d2]">
                          {livePreview.fiber}g
                        </strong>
                      </div>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!livePreview}
                  className="w-full min-h-[46px] py-3 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 disabled:opacity-40 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Check className="w-5 h-5" />
                  <span>{editingItem ? 'Salvar Alteração' : 'Adicionar na Refeição'}</span>
                </button>
              </form>
            )
          ) : (
            <form onSubmit={handleConfirmCustom} className="space-y-3">
              <div>
                <label className="text-xs font-bold text-[#f2e8d2] block mb-1">
                  Nome do Alimento / Preparação
                </label>
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="Ex: Panqueca de Aveia com Banana, Shake Pós-treino..."
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm text-[#f2e8d2] focus:outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] text-[#ab9a86] block mb-1">Qtd</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.1"
                    value={customQty}
                    onChange={(e) => setCustomQty(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm font-bold text-[#d9ac3c] focus:outline-none tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#ab9a86] block mb-1">Unidade</label>
                  <input
                    type="text"
                    value={customUnit}
                    onChange={(e) => setCustomUnit(e.target.value)}
                    placeholder="porção / g / ml"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm text-[#f2e8d2] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#ab9a86] block mb-1">Peso aprox. (g)</label>
                  <input
                    type="number"
                    min="1"
                    value={customGrams}
                    onChange={(e) => setCustomGrams(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm text-[#f2e8d2] focus:outline-none tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div>
                  <label className="text-[11px] text-[#ab9a86] block mb-1">Kcal (opc.)</label>
                  <input
                    type="number"
                    min="0"
                    value={customKcal}
                    onChange={(e) => setCustomKcal(e.target.value)}
                    placeholder="Auto"
                    className="w-full min-h-[42px] px-2.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm font-bold text-[#d9ac3c] focus:outline-none tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#d9ac3c] block mb-1">Prot (g)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={customProtein}
                    onChange={(e) => setCustomProtein(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[42px] px-2.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm text-[#f2e8d2] focus:outline-none tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#6fa8bf] block mb-1">Carb (g)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={customCarbs}
                    onChange={(e) => setCustomCarbs(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[42px] px-2.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm text-[#f2e8d2] focus:outline-none tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#e67e22] block mb-1">Gord (g)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={customFat}
                    onChange={(e) => setCustomFat(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[42px] px-2.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm text-[#f2e8d2] focus:outline-none tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-emerald-400 block mb-1">Fibra (g)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={customFiber}
                    onChange={(e) => setCustomFiber(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[42px] px-2.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm text-[#f2e8d2] focus:outline-none tabular-nums"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full min-h-[46px] py-3 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Check className="w-5 h-5" />
                <span>{editingItem ? 'Salvar Alimento' : 'Adicionar Alimento Personalizado'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
