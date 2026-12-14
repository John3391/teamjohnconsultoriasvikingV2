import React, { useEffect, useState } from 'react';
import { X, Utensils, Calculator } from 'lucide-react';
import { ActivityLevel, FoodItem, MacroObjective, Student, TeamStore } from '../types';
import { DietMacroCalculator } from './DietMacroCalculator';
import { MealMonitor } from './MealMonitor';
import { SmartNutritionTips } from './SmartNutritionTips';
import { MacroDistributionPieCard } from './MacroDistributionPieCard';
import { AutoMacroSuggestionCard } from './AutoMacroSuggestionCard';
import { getLocalDateISO, summarizeDayMeals } from '../utils/nutrition';

interface MacroDietModalProps {
  isOpen: boolean;
  store: TeamStore;
  student: Student;
  onUpdateStore: (newStore: TeamStore) => void;
  onClose: () => void;
  readOnly?: boolean;
  initialMonitorTab?: 'dia' | 'dieta' | 'historico';
  autoFocusAiLogger?: boolean;
}

export const MacroDietModal: React.FC<MacroDietModalProps> = ({
  isOpen,
  store,
  student,
  onUpdateStore,
  onClose,
  readOnly = false,
  initialMonitorTab,
  autoFocusAiLogger = false,
}) => {
  const [activeTab, setActiveTab] = useState<'refeicoes' | 'calculadora'>('refeicoes');
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateISO());
  const [quickFoodRequest, setQuickFoodRequest] = useState<{
    food: FoodItem;
    nonce: number;
  } | null>(null);
  const [calculatorPreset, setCalculatorPreset] = useState<{
    bw: number;
    objective: MacroObjective;
    activityLevel: ActivityLevel;
    nonce: number;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedDate(getLocalDateISO());
      setActiveTab('refeicoes');
      setCalculatorPreset(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const todayTotals = summarizeDayMeals(student.mealLogs, selectedDate).totals;

  const handleSelectSuggestedFood = (food: FoodItem) => {
    if (readOnly) return;
    setActiveTab('refeicoes');
    setQuickFoodRequest({ food, nonce: Date.now() });
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="macro-diet-modal-title"
        className="bg-[#150c0c] border border-[#34d399]/70 rounded-t-2xl sm:rounded-2xl w-full max-w-2xl h-[94dvh] sm:h-auto sm:max-h-[92dvh] min-h-0 flex flex-col shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-[#3b1b18] bg-[#16221b] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full border border-[#34d399] bg-[#0e1e16] flex items-center justify-center shrink-0">
              <Utensils className="w-5 h-5 text-[#34d399]" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="macro-diet-modal-title" className="font-cinzel text-base sm:text-lg font-bold text-[#34d399] truncate">
                  Minha Dieta & Refeições
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-bold text-emerald-300 uppercase">
                  {readOnly ? 'Prévia · Modo Aluno' : 'Portal do Atleta'}
                </span>
              </div>
              <p className="text-xs text-[#ab9a86] truncate tabular-nums">
                {student.name} · {selectedDate === getLocalDateISO() ? 'Hoje' : selectedDate}:{' '}
                {todayTotals.kcal}
                {student.macroGoal ? ` / ${student.macroGoal.calories}` : ''} kcal
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[48px] min-h-[48px] rounded-xl text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#3b1b18] flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Fechar Dieta e Macros"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Segmented Navigation: Refeições & IA (Emerald) | Calculadora & Metas (Amber) */}
        <div className="px-4 sm:px-6 pt-3 pb-2 bg-[#150c0c] border-b border-[#3b1b18] shrink-0">
          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#110909] border border-[#3b1b18]">
            <button
              type="button"
              onClick={() => setActiveTab('refeicoes')}
              className={`min-h-[46px] px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                activeTab === 'refeicoes'
                  ? 'bg-gradient-to-r from-[#34d399] to-[#059669] text-[#071810] shadow-md'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#211312]'
              }`}
            >
              <Utensils className="w-4 h-4 shrink-0" />
              <span className="truncate">Consumo & Dieta</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('calculadora')}
              className={`min-h-[46px] px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                activeTab === 'calculadora'
                  ? 'bg-gradient-to-r from-[#f59e0b] to-[#d97706] text-[#17130a] shadow-md'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#211312]'
              }`}
            >
              <Calculator className="w-4 h-4 shrink-0" />
              <span className="truncate">Calculadora & Metas</span>
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
          {activeTab === 'refeicoes' ? (
            <MealMonitor
              store={store}
              student={student}
              onUpdateStore={onUpdateStore}
              onOpenCalculator={() => setActiveTab('calculadora')}
              readOnly={readOnly}
              initialMonitorTab={initialMonitorTab}
              autoFocusAiLogger={autoFocusAiLogger}
              selectedDate={selectedDate}
              onChangeDate={setSelectedDate}
              quickFoodRequest={quickFoodRequest}
              onConsumeQuickFoodRequest={() => setQuickFoodRequest(null)}
            />
          ) : (
            <div className="space-y-4 animate-fade-in">
              <AutoMacroSuggestionCard
                store={store}
                student={student}
                readOnly={readOnly}
                onUpdateStore={onUpdateStore}
                onOpenCalculatorWithPreset={(preset) => {
                  setCalculatorPreset({ ...preset, nonce: Date.now() });
                }}
              />

              <MacroDistributionPieCard
                student={student}
                selectedDate={selectedDate}
                onOpenCalculator={() => setActiveTab('calculadora')}
              />

              <SmartNutritionTips
                key={selectedDate}
                student={student}
                selectedDate={selectedDate}
                onOpenCalculator={() => setActiveTab('calculadora')}
                onSelectSuggestedFood={readOnly ? undefined : handleSelectSuggestedFood}
              />

              <DietMacroCalculator
                store={store}
                student={student}
                onUpdateStore={onUpdateStore}
                onUseGoalAndMonitor={() => setActiveTab('refeicoes')}
                presetOverride={calculatorPreset}
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#3b1b18] bg-[#150c0c] flex justify-end shrink-0 pb-[calc(12px+env(safe-area-inset-bottom,0px))] sm:pb-3">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 min-h-[44px] rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold text-xs hover:border-[#d9ac3c] cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
