import React, { useMemo, useState } from 'react';
import {
  ChefHat,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  Loader2,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import { Student } from '../types';
import {
  DailyRecipeMealType,
  sugerirRefeicaoDiaria,
} from '../utils/firebaseAI';
import { appToast } from './AppDialogHost';

interface MacroTotals {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
}

interface DailyRecipeSuggesterCardProps {
  currentTotals: MacroTotals;
  macroGoal?: Student['macroGoal'] | null;
}

const MEAL_TYPE_OPTIONS: Array<{ id: DailyRecipeMealType; label: string }> = [
  { id: 'cafe', label: 'Café' },
  { id: 'almoco', label: 'Almoço' },
  { id: 'lanche', label: 'Lanche' },
  { id: 'jantar', label: 'Jantar' },
  { id: 'pos_treino', label: 'Pós-Treino' },
];

const QUICK_INGREDIENTS = [
  'Frango',
  'Ovos',
  'Arroz',
  'Batata doce',
  'Patinho moído',
  'Aveia',
  'Banana',
  'Atum',
  'Brócolis',
  'Queijo cottage',
];

export const DailyRecipeSuggesterCard: React.FC<DailyRecipeSuggesterCardProps> = ({
  currentTotals,
  macroGoal,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [mealType, setMealType] = useState<DailyRecipeMealType>('almoco');
  const [ingredients, setIngredients] = useState('');
  const [loading, setLoading] = useState(false);
  const [recipeText, setRecipeText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const remainingMacros = useMemo(() => {
    if (!macroGoal || !macroGoal.calories) return null;
    return {
      kcal: Math.max(0, Math.round(macroGoal.calories - currentTotals.kcal)),
      protein: Math.max(0, Math.round(macroGoal.proteinG - currentTotals.protein)),
      carbs: Math.max(0, Math.round(macroGoal.carbsG - currentTotals.carbs)),
      fat: Math.max(0, Math.round(macroGoal.fatG - currentTotals.fat)),
    };
  }, [macroGoal, currentTotals]);

  const handleAppendIngredient = (item: string) => {
    setIngredients((prev) => {
      const clean = prev.trim();
      if (!clean) return item;
      const parts = clean.split(',').map((p) => p.trim().toLowerCase());
      if (parts.includes(item.toLowerCase())) return prev;
      return `${clean}, ${item}`;
    });
  };

  const handleGenerate = async () => {
    const clean = ingredients.trim();
    if (!clean || loading) return;

    setLoading(true);
    setErrorMsg(null);
    setRecipeText('');
    setCopied(false);

    try {
      const { recipe } = await sugerirRefeicaoDiaria(clean, {
        mealType,
        objective: macroGoal?.objective,
        remainingMacros,
        onStreamChunk: (partial) => setRecipeText(partial),
      });
      setRecipeText(recipe);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível gerar a sugestão de receita agora.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!recipeText) return;
    try {
      await navigator.clipboard.writeText(recipeText);
      setCopied(true);
      appToast('Receita copiada!', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      appToast('Não foi possível copiar automaticamente.', 'info');
    }
  };

  return (
    <section
      aria-label="Sugestão de receita saudável com Firebase AI Logic"
      className="card-viking p-4 sm:p-5 border-[#3b1b18] space-y-3"
    >
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
        >
          <span className="w-9 h-9 rounded-xl bg-[#d9ac3c]/15 border border-[#d9ac3c]/40 flex items-center justify-center shrink-0">
            <ChefHat className="w-4 h-4 text-[#d9ac3c]" />
          </span>
          <div className="min-w-0 flex-1">
            <h4 className="font-cinzel text-sm sm:text-base font-bold text-[#f2e8d2] group-hover:text-[#d9ac3c] transition-colors truncate">
              Chef IA · Sugerir Receita com o que Você Tem
            </h4>
            <p className="text-[11px] sm:text-xs text-[#ab9a86] truncate">
              Firebase AI Logic (Gemini 2.5 Flash) · Crie uma receita rápida adaptada aos seus ingredientes
            </p>
          </div>
          <span className="p-1.5 rounded-lg bg-[#1c1010] border border-[#3b1b18] text-[#ab9a86] group-hover:text-[#d9ac3c] shrink-0">
            {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>
      </div>

      {isOpen && (
        <div className="space-y-3.5 pt-2 border-t border-[#3b1b18]">
          {/* Meal Type Selector */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Tipo de refeição"
              className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]"
            >
              {MEAL_TYPE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={loading}
                  onClick={() => setMealType(opt.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    mealType === opt.id
                      ? 'bg-[#d9ac3c] text-[#17130a]'
                      : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {remainingMacros && (
              <span className="text-[11px] text-[#ab9a86] tabular-nums">
                Restante hoje: <strong className="text-[#f2e8d2]">{remainingMacros.kcal} kcal</strong> ·{' '}
                {remainingMacros.protein}g P · {remainingMacros.carbs}g C
              </span>
            )}
          </div>

          {/* Quick Ingredient Buttons */}
          <div className="space-y-1.5">
            <span className="text-[11px] text-[#ab9a86] block">
              Toque para adicionar ingredientes comuns:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_INGREDIENTS.map((item) => (
                <button
                  key={item}
                  type="button"
                  disabled={loading}
                  onClick={() => handleAppendIngredient(item)}
                  className="px-2.5 py-1 rounded-lg bg-[#1c1010] border border-[#3b1b18] hover:border-[#d9ac3c]/60 text-[11px] text-[#e7dcc7] hover:text-[#d9ac3c] transition-colors cursor-pointer"
                >
                  + {item}
                </button>
              ))}
            </div>
          </div>

          {/* Ingredients Input + Submit */}
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={ingredients}
              disabled={loading}
              onChange={(e) => setIngredients(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && ingredients.trim() && !loading) {
                  e.preventDefault();
                  void handleGenerate();
                }
              }}
              placeholder="Ex: frango desfiado, batata doce, ovos, brócolis..."
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#120b0b] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm text-[#f2e8d2] placeholder:text-[#ab9a86]/65 focus:outline-none"
            />
            <button
              type="button"
              disabled={loading || !ingredients.trim()}
              onClick={() => void handleGenerate()}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 hover:brightness-110 transition-all disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>{loading ? 'Criando receita...' : 'Sugerir Receita'}</span>
            </button>
          </div>

          {/* Error Notice */}
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-950/40 border border-red-500/45 text-xs text-red-200">
              {errorMsg}
            </div>
          )}

          {/* Recipe Result */}
          {recipeText && (
            <div className="rounded-xl bg-[#160d0d] border border-[#d9ac3c]/35 p-3.5 sm:p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#3b1b18]">
                <span className="font-cinzel text-xs sm:text-sm font-bold text-[#d9ac3c]">
                  Sua Receita Sugerida
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleGenerate()}
                    className="px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#ab9a86] hover:text-[#f2e8d2] flex items-center gap-1 cursor-pointer"
                    title="Gerar outra variação"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Outra</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#d9ac3c] flex items-center gap-1 cursor-pointer"
                  >
                    {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copied ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>
              </div>

              <div className="text-xs sm:text-sm text-[#f2e8d2] whitespace-pre-wrap leading-relaxed font-sans">
                {recipeText}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
