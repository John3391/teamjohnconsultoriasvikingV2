import React, { useEffect, useMemo, useState } from 'react';
import { ActivityLevel, MacroObjective, Student, TeamStore } from '../types';
import {
  ACTIVITY_LEVELS,
  formatDateBR,
  iso,
  suggestAutoMacroTargetsForStudent,
} from '../utils/calc';
import { saveStore, updateStudentInStore } from '../utils/storage';
import { appToast } from './AppDialogHost';
import {
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Droplets,
  Flame,
  Scale,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';

interface AutoMacroSuggestionCardProps {
  store: TeamStore;
  student: Student;
  readOnly?: boolean;
  onUpdateStore: (newStore: TeamStore) => void;
  onOpenCalculatorWithPreset?: (preset: {
    bw: number;
    objective: MacroObjective;
    activityLevel: ActivityLevel;
  }) => void;
}

const OBJECTIVE_CARDS: {
  id: MacroObjective;
  title: string;
  tag: string;
  description: string;
}[] = [
  {
    id: 'cutting',
    title: 'Perda de Gordura',
    tag: '−15% kcal · 2,2 g/kg P',
    description: 'Déficit moderado para secar preservando massa magra',
  },
  {
    id: 'bulking',
    title: 'Ganho de Massa',
    tag: '+12% kcal · 1,9 g/kg P',
    description: 'Superávit limpo para hipertrofia e força',
  },
  {
    id: 'manutencao',
    title: 'Manutenção',
    tag: '0% kcal · 2,0 g/kg P',
    description: 'Recomposição corporal e performance estável',
  },
];

export const AutoMacroSuggestionCard: React.FC<AutoMacroSuggestionCardProps> = ({
  store,
  student,
  readOnly = false,
  onUpdateStore,
  onOpenCalculatorWithPreset,
}) => {
  const baseSuggestion = useMemo(
    () => suggestAutoMacroTargetsForStudent(student),
    [student]
  );

  const [selectedObjective, setSelectedObjective] = useState<MacroObjective>(
    baseSuggestion.inferredObjective
  );
  const [selectedActivity, setSelectedActivity] = useState<ActivityLevel>(
    baseSuggestion.activityLevel
  );
  const [isExpanded, setIsExpanded] = useState<boolean>(baseSuggestion.needsUpdate);

  useEffect(() => {
    setSelectedObjective(baseSuggestion.inferredObjective);
    setSelectedActivity(baseSuggestion.activityLevel);
    setIsExpanded(baseSuggestion.needsUpdate);
  }, [
    student.id,
    baseSuggestion.inferredObjective,
    baseSuggestion.activityLevel,
    baseSuggestion.needsUpdate,
  ]);

  const suggestion = useMemo(
    () =>
      suggestAutoMacroTargetsForStudent(
        student,
        selectedObjective,
        selectedActivity,
        baseSuggestion.currentBw
      ),
    [student, selectedObjective, selectedActivity, baseSuggestion.currentBw]
  );

  const { result, fiberG, currentBw, bwSource, bwDate } = suggestion;

  const isExactMatchWithSaved = Boolean(
    student.macroGoal &&
      Math.abs(student.macroGoal.calories - result.calories) <= 25 &&
      student.macroGoal.objective === result.objective &&
      student.macroGoal.activityLevel === result.activityLevel
  );

  const bwOriginLabel =
    bwSource === 'bwLogs' && bwDate
      ? `último registro em ${formatDateBR(bwDate)}`
      : bwSource === 'profile'
      ? 'peso do perfil'
      : bwSource === 'macroGoal'
      ? 'meta anterior'
      : 'estimado';

  const objectiveLabelPt =
    selectedObjective === 'cutting'
      ? 'Perda de Gordura'
      : selectedObjective === 'bulking'
      ? 'Ganho de Massa'
      : 'Manutenção';

  const handleApplySuggestion = () => {
    if (readOnly) {
      appToast(
        `(Prévia) Meta sugerida de ${result.calories} kcal (${result.proteinG}g P · ${result.carbsG}g C · ${result.fatG}g G) calculada para ${currentBw} kg.`,
        'success'
      );
      return;
    }

    const todayStr = iso(new Date());
    const committed = updateStudentInStore(
      student.id,
      (s) => {
        s.bwGoalType = selectedObjective;
        if (!s.bw || s.bw <= 0) {
          s.bw = currentBw;
        }
        s.macroGoal = {
          bw: currentBw,
          activityLevel: selectedActivity,
          objective: selectedObjective,
          calories: result.calories,
          proteinG: result.proteinG,
          carbsG: result.carbsG,
          fatG: result.fatG,
          fiberG,
          coachNote: s.macroGoal?.coachNote,
          updatedBy: 'student',
          updatedAt: todayStr,
        };
      },
      { immediate: true }
    );

    if (committed) {
      onUpdateStore(committed);
    } else {
      const updatedStore = { ...store };
      saveStore(updatedStore);
      onUpdateStore(updatedStore);
    }

    appToast(
      `Meta automática aplicada: ${result.calories} kcal (${result.proteinG}g P · ${result.carbsG}g C · ${result.fatG}g G)!`,
      'success'
    );
    setIsExpanded(false);
  };

  return (
    <section
      aria-label="Sugestão Automática de Metas"
      className="rounded-2xl bg-gradient-to-br from-[#17211b] via-[#15120f] to-[#130a0a] border border-[#34d399]/55 p-3.5 sm:p-4 space-y-3 shadow-md"
    >
      {/* Header & Collapse Toggle */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
        >
          <span className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/50 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-[#34d399]" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="font-cinzel text-sm sm:text-base font-bold text-[#34d399] truncate">
                Sugestão Automática de Metas
              </h3>
              {isExactMatchWithSaved ? (
                <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/45 text-[10px] font-bold text-emerald-300 inline-flex items-center gap-1 whitespace-nowrap">
                  <CheckCircle2 className="w-3 h-3" />
                  Meta aplicada
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-md bg-[#d9ac3c]/20 border border-[#d9ac3c]/50 text-[10px] font-bold text-[#d9ac3c] whitespace-nowrap">
                  Recomendada p/ {currentBw} kg
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#ab9a86] truncate tabular-nums">
              Peso atual: <strong className="text-[#f2e8d2]">{currentBw} kg</strong> ({bwOriginLabel}) ·{' '}
              <strong className="text-[#34d399]">{objectiveLabelPt}</strong> →{' '}
              <strong className="text-[#d9ac3c]">{result.calories} kcal/dia</strong>
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className="min-w-[40px] min-h-[40px] rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#34d399] text-[#ab9a86] hover:text-[#f2e8d2] flex items-center justify-center cursor-pointer shrink-0"
          aria-label={isExpanded ? 'Recolher sugestão de metas' : 'Expandir sugestão de metas'}
        >
          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {isExpanded && (
        <div className="space-y-3 pt-1 animate-fade-in">
          {/* Context Chips: Current Weight + Goal Reason */}
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="px-2.5 py-1 rounded-lg bg-[#160d0d] border border-[#3b1b18] text-[#f2e8d2] inline-flex items-center gap-1.5 tabular-nums">
              <Scale className="w-3.5 h-3.5 text-[#d9ac3c]" />
              <span>
                Peso base: <strong>{currentBw} kg</strong>
              </span>
            </span>
            {student.bwTarget && student.bwTarget > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-[#160d0d] border border-[#3b1b18] text-[#ab9a86] inline-flex items-center gap-1 tabular-nums">
                {student.bwTarget < currentBw ? (
                  <TrendingDown className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <TrendingUp className="w-3.5 h-3.5 text-[#d9ac3c]" />
                )}
                <span>Meta de peso: {student.bwTarget} kg</span>
              </span>
            )}
            {suggestion.updateReason && !isExactMatchWithSaved && (
              <span className="px-2.5 py-1 rounded-lg bg-[#d9ac3c]/10 border border-[#d9ac3c]/35 text-[#d9ac3c] font-semibold">
                {suggestion.updateReason}
              </span>
            )}
          </div>

          {/* Objective Selector (Perda de Gordura / Ganho de Massa / Manutenção) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {OBJECTIVE_CARDS.map((card) => {
              const active = selectedObjective === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setSelectedObjective(card.id)}
                  className={`min-h-[54px] p-2.5 rounded-xl border text-left transition-all cursor-pointer space-y-0.5 ${
                    active
                      ? 'bg-[#12261c] border-[#34d399] ring-1 ring-[#34d399]/40'
                      : 'bg-[#160d0d] border-[#3b1b18] hover:border-[#34d399]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <strong
                      className={`text-xs font-bold ${
                        active ? 'text-[#34d399]' : 'text-[#f2e8d2]'
                      }`}
                    >
                      {card.title}
                    </strong>
                    {card.id === 'cutting' && (
                      <TrendingDown
                        className={`w-3.5 h-3.5 ${active ? 'text-[#34d399]' : 'text-[#ab9a86]'}`}
                      />
                    )}
                    {card.id === 'bulking' && (
                      <TrendingUp
                        className={`w-3.5 h-3.5 ${active ? 'text-[#34d399]' : 'text-[#ab9a86]'}`}
                      />
                    )}
                  </div>
                  <span className="text-[10px] font-semibold text-[#d9ac3c] block tabular-nums">
                    {card.tag}
                  </span>
                  <span className="text-[10px] text-[#ab9a86] leading-snug block">
                    {card.description}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Activity Level Selector */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
            <span className="text-[11px] font-semibold text-[#ab9a86]">
              Nível de atividade:
            </span>
            <select
              value={selectedActivity}
              onChange={(e) => setSelectedActivity(e.target.value as ActivityLevel)}
              aria-label="Nível de atividade física para sugestão automática"
              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] focus:border-[#34d399] text-xs font-semibold text-[#f2e8d2] focus:outline-none cursor-pointer"
            >
              {ACTIVITY_LEVELS.map((lvl) => (
                <option key={lvl.id} value={lvl.id}>
                  {lvl.label} ({lvl.multiplier}×)
                </option>
              ))}
            </select>
          </div>

          {/* Calculated Calorie & Macro Targets Grid */}
          <div className="p-3 rounded-xl bg-[#110c0b] border border-[#3b1b18] space-y-2.5 tabular-nums">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Flame className="w-4 h-4 text-[#d9ac3c]" />
                <span className="text-xs text-[#ab9a86]">Meta Calórica Sugerida:</span>
                <strong className="font-cinzel text-lg font-bold text-[#d9ac3c]">
                  {result.calories} kcal
                </strong>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-[#ab9a86]">
                <span>TDEE est.: {result.tdee} kcal</span>
                <span className="text-[#6fa8bf] inline-flex items-center gap-1">
                  <Droplets className="w-3 h-3" />
                  {result.waterLiters} L água
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="p-2 rounded-lg bg-[#160d0d] border border-[#d9ac3c]/40">
                <span className="text-[10px] font-bold text-[#d9ac3c] block">Proteína</span>
                <strong className="text-sm font-bold text-[#f2e8d2] block">
                  {result.proteinG}g
                </strong>
                <span className="text-[10px] text-[#ab9a86]">{result.proteinPerKg} g/kg</span>
              </div>
              <div className="p-2 rounded-lg bg-[#160d0d] border border-[#6fa8bf]/40">
                <span className="text-[10px] font-bold text-[#6fa8bf] block">Carboidrato</span>
                <strong className="text-sm font-bold text-[#f2e8d2] block">
                  {result.carbsG}g
                </strong>
                <span className="text-[10px] text-[#ab9a86]">{result.carbsPerKg} g/kg</span>
              </div>
              <div className="p-2 rounded-lg bg-[#160d0d] border border-[#e67e22]/40">
                <span className="text-[10px] font-bold text-[#e67e22] block">Gordura</span>
                <strong className="text-sm font-bold text-[#f2e8d2] block">
                  {result.fatG}g
                </strong>
                <span className="text-[10px] text-[#ab9a86]">{result.fatPerKg} g/kg</span>
              </div>
              <div className="p-2 rounded-lg bg-[#160d0d] border border-emerald-500/40">
                <span className="text-[10px] font-bold text-emerald-400 block">Fibras</span>
                <strong className="text-sm font-bold text-[#f2e8d2] block">{fiberG}g</strong>
                <span className="text-[10px] text-[#ab9a86]">14g / 1000 kcal</span>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={handleApplySuggestion}
              className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#34d399] to-[#059669] text-[#071810] font-bold text-xs sm:text-sm hover:brightness-110 flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Check className="w-4 h-4" />
              <span>
                {isExactMatchWithSaved
                  ? 'Meta já aplicada — Recalcular'
                  : 'Aplicar Meta Sugerida'}
              </span>
            </button>
            {onOpenCalculatorWithPreset && (
              <button
                type="button"
                onClick={() =>
                  onOpenCalculatorWithPreset({
                    bw: currentBw,
                    objective: selectedObjective,
                    activityLevel: selectedActivity,
                  })
                }
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 hover:border-[#d9ac3c] text-[#d9ac3c] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Calculator className="w-4 h-4" />
                <span>Ajustar na Calculadora</span>
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
