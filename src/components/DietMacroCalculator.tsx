import React, { useState, useEffect, useMemo } from 'react';
import { Student, TeamStore, ActivityLevel, MacroObjective } from '../types';
import {
  ACTIVITY_LEVELS,
  MACRO_OBJECTIVES,
  calculateDailyMacros,
  formatDateBR,
  iso,
  suggestAutoMacroTargetsForStudent,
} from '../utils/calc';
import { saveStore, updateStudentInStore } from '../utils/storage';
import { suggestDefaultFiberGoal } from '../utils/nutrition';
import { appToast } from './AppDialogHost';
import {
  Check,
  Calculator,
  Scale,
  Activity,
  Target,
  Droplets,
  Utensils,
} from 'lucide-react';

interface DietMacroCalculatorProps {
  store: TeamStore;
  student: Student;
  onUpdateStore: (newStore: TeamStore) => void;
  onSaved?: () => void;
  onUseGoalAndMonitor?: () => void;
  presetOverride?: {
    bw: number;
    objective: MacroObjective;
    activityLevel: ActivityLevel;
    nonce: number;
  } | null;
}

export const DietMacroCalculator: React.FC<DietMacroCalculatorProps> = ({
  store,
  student,
  onUpdateStore,
  onSaved,
  onUseGoalAndMonitor,
  presetOverride,
}) => {
  const autoDefaults = useMemo(() => suggestAutoMacroTargetsForStudent(student), [student]);

  const [macroBw, setMacroBw] = useState<number>(
    () => student.macroGoal?.bw || autoDefaults.currentBw
  );
  const [macroActivity, setMacroActivity] = useState<ActivityLevel>(
    () => student.macroGoal?.activityLevel || autoDefaults.activityLevel
  );
  const [macroObjective, setMacroObjective] = useState<MacroObjective>(
    () => student.macroGoal?.objective || autoDefaults.inferredObjective
  );
  const [mealsPerDay, setMealsPerDay] = useState<number>(4);
  const [syncProfileBw, setSyncProfileBw] = useState<boolean>(true);
  const [macroSavedFeedback, setMacroSavedFeedback] = useState<boolean>(false);

  useEffect(() => {
    if (presetOverride) {
      setMacroBw(presetOverride.bw);
      setMacroObjective(presetOverride.objective);
      setMacroActivity(presetOverride.activityLevel);
      setMacroSavedFeedback(false);
      return;
    }
    setMacroBw(student.macroGoal?.bw || autoDefaults.currentBw);
    setMacroActivity(student.macroGoal?.activityLevel || autoDefaults.activityLevel);
    setMacroObjective(student.macroGoal?.objective || autoDefaults.inferredObjective);
    setMacroSavedFeedback(false);
  }, [
    student.id,
    student.macroGoal?.updatedAt,
    student.macroGoal?.coachUpdatedAt,
    presetOverride?.nonce,
  ]);

  const macroResult = useMemo(
    () => calculateDailyMacros(macroBw, macroActivity, macroObjective),
    [macroBw, macroActivity, macroObjective]
  );

  const suggestedFiberG = useMemo(
    () => suggestDefaultFiberGoal(macroResult.calories),
    [macroResult.calories]
  );

  const handleSaveMacroGoal = () => {
    const todayStr = iso(new Date());
    const committed = updateStudentInStore(
      student.id,
      (s) => {
        const nextBw = syncProfileBw && macroResult.bw !== s.bw ? macroResult.bw : s.bw;
        const nextBwLogs = [...(s.bwLogs || [])];
        if (syncProfileBw && macroResult.bw !== s.bw) {
          const existingIdx = nextBwLogs.findIndex((b) => b.d === todayStr);
          if (existingIdx >= 0) {
            nextBwLogs[existingIdx] = { d: todayStr, bw: macroResult.bw };
          } else {
            nextBwLogs.push({ d: todayStr, bw: macroResult.bw });
          }
        }
        s.bw = nextBw;
        s.bwLogs = nextBwLogs;
        s.bwGoalType = macroResult.objective;
        s.macroGoal = {
          bw: macroResult.bw,
          activityLevel: macroResult.activityLevel,
          objective: macroResult.objective,
          calories: macroResult.calories,
          proteinG: macroResult.proteinG,
          carbsG: macroResult.carbsG,
          fatG: macroResult.fatG,
          fiberG: suggestedFiberG,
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

    setMacroSavedFeedback(true);
    appToast(`Meta diária de ${macroResult.calories} kcal definida para suas refeições!`, 'success');
    if (onSaved) onSaved();
    if (onUseGoalAndMonitor) onUseGoalAndMonitor();
    setTimeout(() => setMacroSavedFeedback(false), 3500);
  };

  return (
    <div className="space-y-5">
      {/* Saved Goal Status Banner */}
      {student.macroGoal && (
        <div className="p-3.5 rounded-xl bg-gradient-to-r from-[#211510] to-[#150c0c] border border-[#d9ac3c]/50 space-y-1.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 text-[#d9ac3c] flex-none" />
              <span className="text-[#f2e8d2]">
                Meta ativa ({student.macroGoal.updatedBy === 'coach' ? 'ajustada pelo treinador' : 'salva'} em{' '}
                <strong>{formatDateBR(student.macroGoal.updatedAt)}</strong>):{' '}
                <strong className="text-[#d9ac3c] tabular-nums">{student.macroGoal.calories} kcal/dia</strong>{' '}
                <span className="text-[#ab9a86] tabular-nums">
                  ({student.macroGoal.proteinG}g P · {student.macroGoal.carbsG}g C · {student.macroGoal.fatG}g G
                  {student.macroGoal.fiberG ? ` · ${student.macroGoal.fiberG}g Fib` : ''})
                </span>
              </span>
            </div>
            <span className="text-[11px] text-[#ab9a86] tabular-nums">
              Peso base: {student.macroGoal.bw} kg
            </span>
          </div>
          {student.macroGoal.coachNote && (
            <p className="text-[11px] text-[#34d399] pl-6 italic">
              Orientação do treinador: &ldquo;{student.macroGoal.coachNote}&rdquo;
            </p>
          )}
        </div>
      )}

      {/* Input Configuration Card */}
      <div className="card-viking p-5 space-y-5">
        <div className="flex items-center gap-2.5 pb-3 border-b border-[#3b1b18]">
          <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40">
            <Calculator className="w-5 h-5" />
          </span>
          <div>
            <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
              Calculadora de Dieta & Macronutrientes
            </h3>
            <p className="text-xs text-[#ab9a86]">
              Calcule sua meta diária de calorias, proteínas, carboidratos, gorduras e divisão por refeições.
            </p>
          </div>
        </div>

        {/* Bodyweight Input */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-bold text-[#f2e8d2] flex items-center gap-1.5">
              <Scale className="w-4 h-4 text-[#d9ac3c]" />
              <span>Peso Corporal (kg)</span>
            </label>
            {student.bw > 0 && Math.abs(macroBw - student.bw) > 0.05 && (
              <button
                type="button"
                onClick={() => setMacroBw(student.bw)}
                className="text-[11px] text-[#d9ac3c] hover:underline cursor-pointer"
              >
                Restaurar peso do perfil ({student.bw} kg)
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMacroBw((prev) => Math.max(30, Math.round((prev - 1) * 10) / 10))}
              className="px-3 py-2.5 min-h-[42px] rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] cursor-pointer select-none whitespace-nowrap"
            >
              −1 kg
            </button>
            <div className="relative flex-1">
              <input
                type="number"
                step="0.5"
                min={30}
                max={250}
                value={macroBw || ''}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setMacroBw(isNaN(val) ? 0 : val);
                }}
                className="w-full px-4 py-2.5 pr-10 min-h-[42px] rounded-xl bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-base font-bold text-[#d9ac3c] text-center tabular-nums focus:outline-none"
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-[#ab9a86] pointer-events-none">
                kg
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMacroBw((prev) => Math.min(250, Math.round((prev + 1) * 10) / 10))}
              className="px-3 py-2.5 min-h-[42px] rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] cursor-pointer select-none whitespace-nowrap"
            >
              +1 kg
            </button>
          </div>

          {student.bw > 0 && Math.abs(macroResult.bw - student.bw) > 0.05 && (
            <label className="flex items-center gap-2 text-[11px] text-[#ab9a86] pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={syncProfileBw}
                onChange={(e) => setSyncProfileBw(e.target.checked)}
                className="rounded bg-[#150c0c] border-[#3b1b18]"
              />
              <span>
                Atualizar peso corporal do perfil ao salvar ({student.bw} kg → {macroResult.bw} kg)
              </span>
            </label>
          )}
        </div>

        {/* Activity Level Selector */}
        <div className="space-y-2">
          <label className="text-xs font-bold text-[#f2e8d2] flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-[#d9ac3c]" />
            <span>Nível de Atividade Física</span>
          </label>
          <div className="grid grid-cols-1 gap-2">
            {ACTIVITY_LEVELS.map((level) => {
              const selected = macroActivity === level.id;
              return (
                <button
                  key={level.id}
                  type="button"
                  onClick={() => setMacroActivity(level.id)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                    selected
                      ? 'bg-[#211510] border-[#d9ac3c] shadow-sm ring-1 ring-[#d9ac3c]/40'
                      : 'bg-[#160d0d] border-[#3b1b18] hover:border-[#d9ac3c]/50'
                  }`}
                >
                  <div className="min-w-0">
                    <strong
                      className={`text-xs font-bold block ${
                        selected ? 'text-[#d9ac3c]' : 'text-[#f2e8d2]'
                      }`}
                    >
                      {level.label}
                    </strong>
                    <span className="text-[11px] text-[#ab9a86] block">{level.subtitle}</span>
                  </div>
                  <span
                    className={`px-2 py-1 rounded-lg text-[11px] font-mono font-bold tabular-nums flex-none ${
                      selected
                        ? 'bg-[#d9ac3c] text-black'
                        : 'bg-[#211312] border border-[#3b1b18] text-[#ab9a86]'
                    }`}
                  >
                    {level.multiplier}×
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Objective Selector */}
        <div className="space-y-2">
          <label className="text-xs font-bold text-[#f2e8d2] flex items-center gap-1.5">
            <Target className="w-4 h-4 text-[#d9ac3c]" />
            <span>Objetivo da Meta Diária</span>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {MACRO_OBJECTIVES.map((obj) => {
              const selected = macroObjective === obj.id;
              return (
                <button
                  key={obj.id}
                  type="button"
                  onClick={() => setMacroObjective(obj.id)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer space-y-1 ${
                    selected
                      ? 'bg-[#211510] border-[#d9ac3c] ring-1 ring-[#d9ac3c]/40'
                      : 'bg-[#160d0d] border-[#3b1b18] hover:border-[#d9ac3c]/50'
                  }`}
                >
                  <strong
                    className={`text-xs font-bold block ${
                      selected ? 'text-[#d9ac3c]' : 'text-[#f2e8d2]'
                    }`}
                  >
                    {obj.shortLabel}
                  </strong>
                  <span className="text-[10px] text-[#ab9a86] leading-snug block">
                    {obj.subtitle}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Suggested Daily Target Output Card */}
      <div className="card-viking p-5 space-y-5 border-[#d9ac3c]/60">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#3b1b18]">
          <div>
            <span className="text-[11px] font-semibold text-[#d9ac3c] block">
              Meta Diária Sugerida · {macroResult.objectiveLabel}
            </span>
            <div className="flex items-baseline gap-2 mt-0.5">
              <strong className="font-cinzel text-3xl font-bold text-[#f2e8d2] tabular-nums">
                {macroResult.calories}
              </strong>
              <span className="text-xs font-bold text-[#d9ac3c]">kcal / dia</span>
            </div>
          </div>

          <div className="text-right text-xs space-y-0.5">
            <span className="text-[#ab9a86] block tabular-nums">
              Manutenção est. (TDEE): <strong className="text-[#f2e8d2]">{macroResult.tdee} kcal</strong>
            </span>
            <span className="text-[#6fa8bf] font-semibold inline-flex items-center gap-1 tabular-nums">
              <Droplets className="w-3.5 h-3.5" />
              Hidratação sugerida: {macroResult.waterLiters} L/dia
            </span>
          </div>
        </div>

        {/* Calorie Split Stacked Bar */}
        <div className="space-y-1.5">
          <div className="h-3 w-full rounded-full overflow-hidden flex border border-[#3b1b18] bg-[#150c0c]">
            <div
              style={{ width: `${macroResult.proteinPct}%` }}
              className="bg-[#d9ac3c] h-full transition-all duration-300"
              title={`Proteínas: ${macroResult.proteinPct}%`}
            />
            <div
              style={{ width: `${macroResult.carbsPct}%` }}
              className="bg-[#6fa8bf] h-full transition-all duration-300"
              title={`Carboidratos: ${macroResult.carbsPct}%`}
            />
            <div
              style={{ width: `${macroResult.fatPct}%` }}
              className="bg-[#e67e22] h-full transition-all duration-300"
              title={`Gorduras: ${macroResult.fatPct}%`}
            />
          </div>
          <div className="flex justify-between text-[11px] text-[#ab9a86] tabular-nums">
            <span className="text-[#d9ac3c] font-semibold">Proteína {macroResult.proteinPct}%</span>
            <span className="text-[#6fa8bf] font-semibold">Carboidrato {macroResult.carbsPct}%</span>
            <span className="text-[#e67e22] font-semibold">Gordura {macroResult.fatPct}%</span>
          </div>
        </div>

        {/* 3 Macro Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-4 rounded-xl bg-[#160d0d] border border-[#d9ac3c]/50 text-center space-y-1">
            <span className="text-[11px] font-bold text-[#d9ac3c] block">
              Proteínas
            </span>
            <strong className="font-cinzel text-2xl font-bold text-[#f2e8d2] block tabular-nums">
              {macroResult.proteinG}g
            </strong>
            <span className="text-[11px] text-[#ab9a86] block tabular-nums">
              {macroResult.proteinPerKg} g/kg · {macroResult.proteinKcal} kcal
            </span>
          </div>

          <div className="p-4 rounded-xl bg-[#160d0d] border border-[#6fa8bf]/50 text-center space-y-1">
            <span className="text-[11px] font-bold text-[#6fa8bf] block">
              Carboidratos
            </span>
            <strong className="font-cinzel text-2xl font-bold text-[#f2e8d2] block tabular-nums">
              {macroResult.carbsG}g
            </strong>
            <span className="text-[11px] text-[#ab9a86] block tabular-nums">
              {macroResult.carbsPerKg} g/kg · {macroResult.carbsKcal} kcal
            </span>
          </div>

          <div className="p-4 rounded-xl bg-[#160d0d] border border-[#e67e22]/50 text-center space-y-1">
            <span className="text-[11px] font-bold text-[#e67e22] block">
              Gorduras
            </span>
            <strong className="font-cinzel text-2xl font-bold text-[#f2e8d2] block tabular-nums">
              {macroResult.fatG}g
            </strong>
            <span className="text-[11px] text-[#ab9a86] block tabular-nums">
              {macroResult.fatPerKg} g/kg · {macroResult.fatKcal} kcal
            </span>
          </div>
        </div>

        <div className="px-3.5 py-2 rounded-xl bg-[#160d0d] border border-emerald-500/35 flex items-center justify-between text-xs tabular-nums">
          <span className="text-[#ab9a86]">Meta sugerida de fibras (14g / 1.000 kcal):</span>
          <strong className="text-emerald-400 font-bold">{suggestedFiberG}g / dia</strong>
        </div>

        {/* Per-Meal Breakdown Helper */}
        <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#f2e8d2] flex items-center gap-1.5">
              <Utensils className="w-3.5 h-3.5 text-[#d9ac3c]" />
              <span>Média por Refeição</span>
            </span>
            <div className="flex items-center gap-1">
              {[3, 4, 5, 6].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setMealsPerDay(n)}
                  className={`px-2.5 py-1.5 min-h-[34px] rounded-lg text-[11px] font-bold border cursor-pointer transition-colors whitespace-nowrap ${
                    mealsPerDay === n
                      ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                      : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                  }`}
                >
                  {n} ref.
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2 text-center text-xs tabular-nums">
            <div className="p-2 rounded-lg bg-[#211312] border border-[#3b1b18]">
              <span className="text-[10px] text-[#ab9a86] block">Calorias</span>
              <strong className="text-[#f2e8d2]">{Math.round(macroResult.calories / mealsPerDay)}</strong>
            </div>
            <div className="p-2 rounded-lg bg-[#211312] border border-[#3b1b18]">
              <span className="text-[10px] text-[#d9ac3c] block">Prot.</span>
              <strong className="text-[#f2e8d2]">{Math.round(macroResult.proteinG / mealsPerDay)}g</strong>
            </div>
            <div className="p-2 rounded-lg bg-[#211312] border border-[#3b1b18]">
              <span className="text-[10px] text-[#6fa8bf] block">Carb.</span>
              <strong className="text-[#f2e8d2]">{Math.round(macroResult.carbsG / mealsPerDay)}g</strong>
            </div>
            <div className="p-2 rounded-lg bg-[#211312] border border-[#3b1b18]">
              <span className="text-[10px] text-[#e67e22] block">Gord.</span>
              <strong className="text-[#f2e8d2]">{Math.round(macroResult.fatG / mealsPerDay)}g</strong>
            </div>
          </div>
        </div>

        {/* Save Daily Goal Button */}
        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={handleSaveMacroGoal}
            className="w-full py-3 min-h-[48px] rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-base sm:text-sm hover:brightness-110 flex items-center justify-center gap-2 shadow-md cursor-pointer transition-all"
          >
            <Check className="w-4 h-4" />
            <span>Usar como meta do dia</span>
          </button>

          {macroSavedFeedback && (
            <div className="p-2.5 rounded-xl bg-emerald-950/50 border border-emerald-500/50 text-emerald-300 text-xs font-semibold text-center animate-fade-in">
              Meta diária de {macroResult.calories} kcal definida para o monitor de refeições!
            </div>
          )}

          <p className="text-[11px] text-[#ab9a86] text-center leading-relaxed">
            Estimativa orientativa para treinos de força e hipertrofia. Para ajustes clínicos individuais, consulte seu treinador ou nutricionista.
          </p>
        </div>
      </div>
    </div>
  );
};
