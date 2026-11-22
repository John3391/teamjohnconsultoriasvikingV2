import React, { useEffect, useMemo, useState } from 'react';
import { ActivityLevel, MacroObjective, Student, TeamStore } from '../types';
import {
  ACTIVITY_LEVELS,
  MACRO_OBJECTIVES,
  calculateDailyMacros,
  formatDateBR,
  iso,
} from '../utils/calc';
import { updateStudentInStore } from '../utils/storage';
import {
  calculateMacroDailyObjective,
  computeStudentMacroProgress,
  getLocalDateISO,
  round1,
} from '../utils/nutrition';
import { appToast } from './AppDialogHost';
import {
  Calculator,
  Check,
  Edit3,
  Flame,
  Scale,
  Search,
  Target,
  Utensils,
} from 'lucide-react';

interface CoachMacroGoalsSectionProps {
  store: TeamStore;
  onUpdateStore?: (newStore: TeamStore) => void;
  onOpenDietPrescription?: () => void;
}

interface MacroPresetOption {
  id: string;
  label: string;
  objective: MacroObjective;
  proteinPerKg: number;
  carbsPerKg: number;
  fatPerKg: number;
}

const MACRO_PRESETS: MacroPresetOption[] = [
  {
    id: 'cutting',
    label: 'Cutting',
    objective: 'cutting',
    proteinPerKg: 2.2,
    carbsPerKg: 2.0,
    fatPerKg: 0.7,
  },
  {
    id: 'manutencao',
    label: 'Manutenção',
    objective: 'manutencao',
    proteinPerKg: 2.0,
    carbsPerKg: 3.2,
    fatPerKg: 0.85,
  },
  {
    id: 'bulking',
    label: 'Bulking',
    objective: 'bulking',
    proteinPerKg: 2.0,
    carbsPerKg: 4.8,
    fatPerKg: 0.9,
  },
  {
    id: 'cetogenica',
    label: 'Low-Carb / Ceto',
    objective: 'cutting',
    proteinPerKg: 2.0,
    carbsPerKg: 0.5,
    fatPerKg: 1.5,
  },
];

export const CoachMacroGoalsSection: React.FC<CoachMacroGoalsSectionProps> = ({
  store,
  onUpdateStore,
  onOpenDietPrescription,
}) => {
  const students = store.students || [];
  const todayISO = useMemo(() => getLocalDateISO(), []);

  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    () => students[0]?.id || ''
  );
  const [searchQuery, setSearchQuery] = useState<string>('');

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentId) || students[0] || null,
    [students, selectedStudentId]
  );

  useEffect(() => {
    if (!selectedStudent && students[0]) {
      setSelectedStudentId(students[0].id);
    }
  }, [selectedStudent, students]);

  // Form states for selected student
  const [proteinInput, setProteinInput] = useState<string>('160');
  const [carbsInput, setCarbsInput] = useState<string>('240');
  const [fatInput, setFatInput] = useState<string>('65');
  const [fiberOverride, setFiberOverride] = useState<string>('');
  const [objective, setObjective] = useState<MacroObjective>('manutencao');
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>('moderado');
  const [bwInput, setBwInput] = useState<string>('75');
  const [coachNote, setCoachNote] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);

  // Sync form inputs when selected student or their saved macroGoal changes
  useEffect(() => {
    if (!selectedStudent) return;
    const goal = selectedStudent.macroGoal;
    const baseBw = goal?.bw || selectedStudent.bw || 75;
    setBwInput(String(baseBw));
    setObjective(goal?.objective || 'manutencao');
    setActivityLevel(goal?.activityLevel || 'moderado');
    setCoachNote(goal?.coachNote || '');

    if (goal) {
      setProteinInput(String(Math.round(goal.proteinG || 0)));
      setCarbsInput(String(Math.round(goal.carbsG || 0)));
      setFatInput(String(Math.round(goal.fatG || 0)));
      setFiberOverride(goal.fiberG ? String(goal.fiberG) : '');
    } else {
      const defaults = calculateDailyMacros(baseBw, 'moderado', 'manutencao');
      setProteinInput(String(defaults.proteinG));
      setCarbsInput(String(defaults.carbsG));
      setFatInput(String(defaults.fatG));
      setFiberOverride('');
    }
  }, [
    selectedStudent?.id,
    selectedStudent?.bw,
    selectedStudent?.macroGoal?.coachUpdatedAt,
    selectedStudent?.macroGoal?.updatedAt,
    selectedStudent?.macroGoal?.proteinG,
    selectedStudent?.macroGoal?.carbsG,
    selectedStudent?.macroGoal?.fatG,
  ]);

  const parsedBw = useMemo(() => {
    const num = parseFloat(bwInput.replace(',', '.'));
    return Number.isFinite(num) && num > 0 ? num : selectedStudent?.bw || 75;
  }, [bwInput, selectedStudent?.bw]);

  const parsedProtein = Math.max(0, Math.round(Number(proteinInput) || 0));
  const parsedCarbs = Math.max(0, Math.round(Number(carbsInput) || 0));
  const parsedFat = Math.max(0, Math.round(Number(fatInput) || 0));

  // Automatic daily objective calculation from Proteína, Carboidratos and Gorduras
  const autoDailyObjective = useMemo(
    () => calculateMacroDailyObjective(parsedProtein, parsedCarbs, parsedFat, parsedBw),
    [parsedProtein, parsedCarbs, parsedFat, parsedBw]
  );

  const effectiveFiberTarget = useMemo(() => {
    const manual = Number(fiberOverride);
    if (fiberOverride.trim() !== '' && Number.isFinite(manual) && manual >= 0) {
      return Math.round(manual);
    }
    return autoDailyObjective.suggestedFiberG;
  }, [fiberOverride, autoDailyObjective.suggestedFiberG]);

  const studentProgressMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeStudentMacroProgress>>();
    students.forEach((s) => {
      map.set(s.id, computeStudentMacroProgress(s, todayISO));
    });
    return map;
  }, [students, todayISO]);

  const configuredCount = useMemo(
    () => students.filter((s) => Boolean(s.macroGoal && s.macroGoal.calories > 0)).length,
    [students]
  );

  const filteredRoster = useMemo(() => {
    const q = searchQuery
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (!q) return students;
    return students.filter((s) =>
      s.name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .includes(q)
    );
  }, [students, searchQuery]);

  const handleApplyPreset = (preset: MacroPresetOption) => {
    const bw = parsedBw > 0 ? parsedBw : 75;
    setObjective(preset.objective);
    setProteinInput(String(Math.round((bw * preset.proteinPerKg) / 5) * 5));
    setCarbsInput(String(Math.round((bw * preset.carbsPerKg) / 5) * 5));
    setFatInput(String(Math.round((bw * preset.fatPerKg) / 5) * 5));
    setFiberOverride('');
  };

  const handleAutoCalculateFromTMB = () => {
    const result = calculateDailyMacros(parsedBw, activityLevel, objective);
    setProteinInput(String(result.proteinG));
    setCarbsInput(String(result.carbsG));
    setFatInput(String(result.fatG));
    setFiberOverride('');
    appToast(
      `Macros preenchidos automaticamente pela TMB (${result.calories} kcal/dia).`,
      'info'
    );
  };

  const adjustMacroInput = (
    setter: React.Dispatch<React.SetStateAction<string>>,
    currentVal: number,
    delta: number
  ) => {
    setter(String(Math.max(0, currentVal + delta)));
  };

  const handleSaveStudentMacros = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent || isSaving) return;

    if (autoDailyObjective.calories < 600) {
      appToast(
        'Defina pelo menos proteína, carboidrato ou gordura para gerar um objetivo diário válido (mínimo 600 kcal).',
        'error'
      );
      return;
    }

    setIsSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const todayStr = iso(new Date());

      const committed = updateStudentInStore(
        selectedStudent.id,
        (s) => {
          const prev = s.macroGoal;
          s.macroGoal = {
            bw: round1(parsedBw),
            activityLevel,
            objective,
            calories: autoDailyObjective.calories,
            proteinG: autoDailyObjective.proteinG,
            carbsG: autoDailyObjective.carbsG,
            fatG: autoDailyObjective.fatG,
            fiberG: effectiveFiberTarget,
            coachNote: coachNote.trim() || undefined,
            plannedMealTimes: prev?.plannedMealTimes,
            updatedBy: 'coach',
            coachUpdatedAt: nowIso,
            updatedAt: todayStr,
          };
        },
        { immediate: true }
      );

      if (committed) {
        onUpdateStore?.(committed);
      }

      appToast(
        `Metas de ${selectedStudent.name} salvas (${autoDailyObjective.calories} kcal/dia · P ${autoDailyObjective.proteinG}g · C ${autoDailyObjective.carbsG}g · G ${autoDailyObjective.fatG}g)!`,
        'success'
      );
    } finally {
      setIsSaving(false);
    }
  };

  if (students.length === 0 || !selectedStudent) {
    return (
      <section
        id="coach-macro-goals-section"
        className="card-viking p-5 border-[#d9ac3c]/40 space-y-2"
      >
        <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
          Metas Macro Nutricionais por Aluno
        </h3>
        <p className="text-xs text-[#ab9a86]">
          Nenhum aluno encontrado para os filtros selecionados. Limpe os filtros ou cadastre um atleta para definir metas personalizadas.
        </p>
      </section>
    );
  }

  const selectedProgress = studentProgressMap.get(selectedStudent.id);

  return (
    <section
      id="coach-macro-goals-section"
      className="card-viking p-5 border-[#d9ac3c]/50 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3.5 border-b border-[#3b1b18]">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#ab9a86] tabular-nums">
            <span className="font-semibold text-[#d9ac3c]">Painel do Treinador</span>
            <span aria-hidden="true">·</span>
            <span>Nutrição Personalizada</span>
            <span aria-hidden="true">·</span>
            <span>
              {configuredCount} de {students.length} alunos com meta definida
            </span>
          </div>
          <h3 className="font-cinzel text-lg md:text-xl font-bold text-[#f2e8d2]">
            Metas Macro Nutricionais Personalizadas
          </h3>
          <p className="text-xs text-[#ab9a86]">
            Defina proteínas, carboidratos e gorduras por aluno. O objetivo diário em calorias é calculado automaticamente e exibido em barra de progresso no painel do aluno.
          </p>
        </div>

        {onOpenDietPrescription && (
          <button
            type="button"
            onClick={onOpenDietPrescription}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Utensils className="w-4 h-4" />
            <span>Abrir Prescrição de Dieta</span>
          </button>
        )}
      </div>

      {/* Main Split: Athlete Macro Form + Automatic Daily Objective Readout */}
      <form onSubmit={handleSaveStudentMacros} className="space-y-4">
        {/* Student Selection & Context Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <div className="md:col-span-2 space-y-1.5">
            <label
              htmlFor="coach-macro-student-select"
              className="block text-xs font-semibold text-[#ab9a86]"
            >
              Aluno Selecionado
            </label>
            <select
              id="coach-macro-student-select"
              value={selectedStudent.id}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#160d0d] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm font-bold text-[#f2e8d2] focus:outline-none cursor-pointer"
            >
              {students.map((s) => {
                const g = s.macroGoal;
                return (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.bw || 0} kg) —{' '}
                    {g
                      ? `${g.calories} kcal/dia (P ${g.proteinG}g · C ${g.carbsG}g · G ${g.fatG}g)`
                      : 'Sem meta definida'}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="coach-macro-bw-input"
              className="flex items-center justify-between text-xs font-semibold text-[#ab9a86]"
            >
              <span className="flex items-center gap-1">
                <Scale className="w-3.5 h-3.5 text-[#d9ac3c]" />
                <span>Peso Base (kg)</span>
              </span>
              {selectedStudent.bw > 0 && Math.abs(parsedBw - selectedStudent.bw) > 0.1 && (
                <button
                  type="button"
                  onClick={() => setBwInput(String(selectedStudent.bw))}
                  className="text-[11px] text-[#d9ac3c] hover:underline cursor-pointer"
                >
                  Usar {selectedStudent.bw} kg
                </button>
              )}
            </label>
            <input
              id="coach-macro-bw-input"
              type="number"
              step="0.5"
              min={30}
              max={250}
              value={bwInput}
              onChange={(e) => setBwInput(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#160d0d] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm font-bold text-[#d9ac3c] text-center tabular-nums focus:outline-none"
            />
          </div>
        </div>

        {/* Strategy & Quick Auto-Calculation Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-[#ab9a86] mr-1">Sugerir por peso ({round1(parsedBw)} kg):</span>
            {MACRO_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyPreset(preset)}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] hover:text-[#d9ac3c] transition-colors cursor-pointer whitespace-nowrap"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={activityLevel}
              onChange={(e) => setActivityLevel(e.target.value as ActivityLevel)}
              aria-label="Nível de atividade para cálculo automático"
              className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#160d0d] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs text-[#f2e8d2] focus:outline-none"
            >
              {ACTIVITY_LEVELS.map((lv) => (
                <option key={lv.id} value={lv.id}>
                  {lv.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleAutoCalculateFromTMB}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#211312] border border-[#d9ac3c]/50 hover:border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>Calcular por TMB</span>
            </button>
          </div>
        </div>

        {/* 3 Macro Inputs + Auto-Calculated Daily Calorie Objective Card */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Left 7 cols: Protein, Carbs, Fat personalized inputs */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Proteína */}
            <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#d9ac3c]/45 space-y-2 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="coach-macro-protein"
                  className="text-xs font-bold text-[#d9ac3c]"
                >
                  Proteína (g)
                </label>
                <span className="text-[11px] text-[#ab9a86] tabular-nums">4 kcal/g</span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => adjustMacroInput(setProteinInput, parsedProtein, -5)}
                  aria-label="Diminuir 5g de proteína"
                  className="min-w-[38px] min-h-[42px] rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] cursor-pointer"
                >
                  -5
                </button>
                <input
                  id="coach-macro-protein"
                  type="number"
                  min={0}
                  max={600}
                  value={proteinInput}
                  onChange={(e) => setProteinInput(e.target.value)}
                  className="w-full min-h-[42px] px-2 py-1.5 rounded-lg bg-[#110909] border border-[#3b1b18] focus:border-[#d9ac3c] text-lg font-bold text-[#f2e8d2] text-center tabular-nums focus:outline-none"
                  required
                />
                <button
                  type="button"
                  onClick={() => adjustMacroInput(setProteinInput, parsedProtein, 5)}
                  aria-label="Aumentar 5g de proteína"
                  className="min-w-[38px] min-h-[42px] rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] cursor-pointer"
                >
                  +5
                </button>
              </div>

              <div className="flex items-center justify-between text-[11px] text-[#ab9a86] tabular-nums pt-0.5">
                <span>
                  {autoDailyObjective.proteinPerKg !== null
                    ? `${autoDailyObjective.proteinPerKg} g/kg`
                    : '—'}
                </span>
                <strong className="text-[#d9ac3c]">
                  {autoDailyObjective.proteinKcal} kcal ({autoDailyObjective.proteinPct}%)
                </strong>
              </div>
            </div>

            {/* Carboidratos */}
            <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#6fa8bf]/45 space-y-2 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="coach-macro-carbs"
                  className="text-xs font-bold text-[#6fa8bf]"
                >
                  Carboidratos (g)
                </label>
                <span className="text-[11px] text-[#ab9a86] tabular-nums">4 kcal/g</span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => adjustMacroInput(setCarbsInput, parsedCarbs, -5)}
                  aria-label="Diminuir 5g de carboidratos"
                  className="min-w-[38px] min-h-[42px] rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#6fa8bf] text-xs font-bold text-[#f2e8d2] cursor-pointer"
                >
                  -5
                </button>
                <input
                  id="coach-macro-carbs"
                  type="number"
                  min={0}
                  max={1200}
                  value={carbsInput}
                  onChange={(e) => setCarbsInput(e.target.value)}
                  className="w-full min-h-[42px] px-2 py-1.5 rounded-lg bg-[#110909] border border-[#3b1b18] focus:border-[#6fa8bf] text-lg font-bold text-[#f2e8d2] text-center tabular-nums focus:outline-none"
                  required
                />
                <button
                  type="button"
                  onClick={() => adjustMacroInput(setCarbsInput, parsedCarbs, 5)}
                  aria-label="Aumentar 5g de carboidratos"
                  className="min-w-[38px] min-h-[42px] rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#6fa8bf] text-xs font-bold text-[#f2e8d2] cursor-pointer"
                >
                  +5
                </button>
              </div>

              <div className="flex items-center justify-between text-[11px] text-[#ab9a86] tabular-nums pt-0.5">
                <span>
                  {autoDailyObjective.carbsPerKg !== null
                    ? `${autoDailyObjective.carbsPerKg} g/kg`
                    : '—'}
                </span>
                <strong className="text-[#6fa8bf]">
                  {autoDailyObjective.carbsKcal} kcal ({autoDailyObjective.carbsPct}%)
                </strong>
              </div>
            </div>

            {/* Gorduras */}
            <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#e67e22]/45 space-y-2 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="coach-macro-fat"
                  className="text-xs font-bold text-[#e67e22]"
                >
                  Gorduras (g)
                </label>
                <span className="text-[11px] text-[#ab9a86] tabular-nums">9 kcal/g</span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => adjustMacroInput(setFatInput, parsedFat, -5)}
                  aria-label="Diminuir 5g de gorduras"
                  className="min-w-[38px] min-h-[42px] rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#e67e22] text-xs font-bold text-[#f2e8d2] cursor-pointer"
                >
                  -5
                </button>
                <input
                  id="coach-macro-fat"
                  type="number"
                  min={0}
                  max={400}
                  value={fatInput}
                  onChange={(e) => setFatInput(e.target.value)}
                  className="w-full min-h-[42px] px-2 py-1.5 rounded-lg bg-[#110909] border border-[#3b1b18] focus:border-[#e67e22] text-lg font-bold text-[#f2e8d2] text-center tabular-nums focus:outline-none"
                  required
                />
                <button
                  type="button"
                  onClick={() => adjustMacroInput(setFatInput, parsedFat, 5)}
                  aria-label="Aumentar 5g de gorduras"
                  className="min-w-[38px] min-h-[42px] rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#e67e22] text-xs font-bold text-[#f2e8d2] cursor-pointer"
                >
                  +5
                </button>
              </div>

              <div className="flex items-center justify-between text-[11px] text-[#ab9a86] tabular-nums pt-0.5">
                <span>
                  {autoDailyObjective.fatPerKg !== null
                    ? `${autoDailyObjective.fatPerKg} g/kg`
                    : '—'}
                </span>
                <strong className="text-[#e67e22]">
                  {autoDailyObjective.fatKcal} kcal ({autoDailyObjective.fatPct}%)
                </strong>
              </div>
            </div>
          </div>

          {/* Right 5 cols: Auto-calculated Daily Objective Panel */}
          <div className="lg:col-span-5 p-4 rounded-xl bg-[#110909] border border-[#d9ac3c]/60 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-xs font-semibold text-[#d9ac3c] flex items-center gap-1.5">
                  <Flame className="w-4 h-4" />
                  <span>Objetivo Diário Calculado</span>
                </span>
                <div className="flex items-baseline gap-2 mt-1 tabular-nums">
                  <strong className="font-cinzel text-3xl font-bold text-[#f2e8d2]">
                    {autoDailyObjective.calories}
                  </strong>
                  <span className="text-xs font-bold text-[#d9ac3c]">kcal / dia</span>
                </div>
              </div>

              <div className="text-right text-[11px] text-[#ab9a86] tabular-nums">
                <span className="block">Fibras sug.: {effectiveFiberTarget}g</span>
                <span className="block">
                  Água sug.: {(autoDailyObjective.suggestedWaterMl / 1000).toFixed(1)}L
                </span>
              </div>
            </div>

            {/* Energy Distribution Stacked Bar */}
            <div className="space-y-1.5">
              <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-[#211312] border border-[#3b1b18]">
                <div
                  style={{ width: `${autoDailyObjective.proteinPct}%` }}
                  className="bg-[#d9ac3c] h-full transition-all duration-200"
                  title={`Proteína: ${autoDailyObjective.proteinPct}%`}
                />
                <div
                  style={{ width: `${autoDailyObjective.carbsPct}%` }}
                  className="bg-[#6fa8bf] h-full transition-all duration-200"
                  title={`Carboidratos: ${autoDailyObjective.carbsPct}%`}
                />
                <div
                  style={{ width: `${autoDailyObjective.fatPct}%` }}
                  className="bg-[#e67e22] h-full transition-all duration-200"
                  title={`Gorduras: ${autoDailyObjective.fatPct}%`}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
                <span className="text-[#d9ac3c] font-semibold">
                  P {autoDailyObjective.proteinG}g ({autoDailyObjective.proteinPct}%)
                </span>
                <span className="text-[#6fa8bf] font-semibold">
                  C {autoDailyObjective.carbsG}g ({autoDailyObjective.carbsPct}%)
                </span>
                <span className="text-[#e67e22] font-semibold">
                  G {autoDailyObjective.fatG}g ({autoDailyObjective.fatPct}%)
                </span>
              </div>
            </div>

            {selectedProgress && (
              <div className="pt-2 border-t border-[#3b1b18] flex items-center justify-between text-xs text-[#ab9a86] tabular-nums">
                <span>Consumo hoje ({selectedStudent.name.split(' ')[0]}):</span>
                <strong className="text-[#f2e8d2]">
                  {selectedProgress.calories.consumed} kcal
                  {selectedProgress.hasGoal ? ` (${selectedProgress.calories.rawPct}%)` : ''}
                </strong>
              </div>
            )}
          </div>
        </div>

        {/* Secondary Metadata: Objective, Fiber override & Coach Note */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-3 space-y-1">
            <label
              htmlFor="coach-macro-objective"
              className="text-xs font-semibold text-[#ab9a86] flex items-center gap-1"
            >
              <Target className="w-3.5 h-3.5 text-[#d9ac3c]" />
              <span>Fase / Objetivo</span>
            </label>
            <select
              id="coach-macro-objective"
              value={objective}
              onChange={(e) => setObjective(e.target.value as MacroObjective)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#160d0d] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] focus:outline-none"
            >
              {MACRO_OBJECTIVES.map((obj) => (
                <option key={obj.id} value={obj.id}>
                  {obj.shortLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label
              htmlFor="coach-macro-fiber"
              className="block text-xs font-semibold text-[#ab9a86]"
            >
              Fibras (g/dia)
            </label>
            <input
              id="coach-macro-fiber"
              type="number"
              min={0}
              max={120}
              value={fiberOverride}
              placeholder={String(autoDailyObjective.suggestedFiberG)}
              onChange={(e) => setFiberOverride(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#160d0d] border border-[#3b1b18] focus:border-emerald-400 text-xs font-bold text-emerald-300 text-center tabular-nums focus:outline-none"
            />
          </div>

          <div className="sm:col-span-4 space-y-1">
            <label
              htmlFor="coach-macro-note"
              className="block text-xs font-semibold text-[#ab9a86]"
            >
              Orientação ao Aluno (opcional)
            </label>
            <input
              id="coach-macro-note"
              type="text"
              maxLength={220}
              value={coachNote}
              onChange={(e) => setCoachNote(e.target.value)}
              placeholder="Ex: Priorizar carboidratos no pré e pós-treino."
              className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#160d0d] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs text-[#f2e8d2] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={isSaving}
              className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center justify-center gap-1.5 shadow-md cursor-pointer transition-all disabled:opacity-50 whitespace-nowrap"
            >
              <Check className="w-4 h-4 shrink-0" />
              <span>Salvar Meta do Aluno</span>
            </button>
          </div>
        </div>
      </form>

      {/* Roster Overview Table: All Students Macro Targets & Today's Progress */}
      <div className="pt-4 border-t border-[#3b1b18] space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="font-cinzel text-sm font-bold text-[#f2e8d2]">
              Quadro de Metas por Aluno
            </h4>
            <p className="text-xs text-[#ab9a86]">
              Clique em um aluno para editar suas metas e acompanhar a barra de progresso de hoje
            </p>
          </div>

          {students.length > 4 && (
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#ab9a86] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar aluno..."
                aria-label="Buscar aluno no quadro de metas"
                className="w-full min-h-[38px] pl-8 pr-3 py-1.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs text-[#f2e8d2] focus:outline-none"
              />
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs tabular-nums">
            <thead>
              <tr className="border-b border-[#3b1b18] text-[#ab9a86]">
                <th className="py-2 pr-3 font-semibold">Aluno</th>
                <th className="py-2 px-2 font-semibold text-right">Proteína</th>
                <th className="py-2 px-2 font-semibold text-right">Carboidratos</th>
                <th className="py-2 px-2 font-semibold text-right">Gorduras</th>
                <th className="py-2 px-2 font-semibold text-right">Objetivo Diário</th>
                <th className="py-2 px-3 font-semibold min-w-[140px]">Progresso Hoje</th>
                <th className="py-2 pl-2 font-semibold text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#3b1b18]/70">
              {filteredRoster.map((student) => {
                const goal = student.macroGoal;
                const progress = studentProgressMap.get(student.id);
                const isSelected = student.id === selectedStudent.id;
                return (
                  <tr
                    key={student.id}
                    className={`transition-colors ${
                      isSelected ? 'bg-[#211510]' : 'hover:bg-[#190f0f]'
                    }`}
                  >
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full border border-[#d9ac3c]/60 bg-[#150c0c] overflow-hidden flex items-center justify-center font-cinzel text-xs font-bold text-[#d9ac3c] shrink-0">
                          {student.photo ? (
                            <img
                              src={student.photo}
                              alt={student.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            student.name[0] || '?'
                          )}
                        </div>
                        <div className="min-w-0">
                          <strong className="text-[#f2e8d2] block truncate max-w-[170px]">
                            {student.name}
                          </strong>
                          <span className="text-[11px] text-[#ab9a86]">
                            {student.bw || 0} kg
                            {goal?.updatedAt ? ` · ${formatDateBR(goal.updatedAt)}` : ''}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-right font-semibold text-[#d9ac3c]">
                      {goal ? `${goal.proteinG}g` : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right font-semibold text-[#6fa8bf]">
                      {goal ? `${goal.carbsG}g` : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right font-semibold text-[#e67e22]">
                      {goal ? `${goal.fatG}g` : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right font-bold text-[#f2e8d2]">
                      {goal ? `${goal.calories} kcal` : 'Não definida'}
                    </td>
                    <td className="py-2.5 px-3">
                      {progress && progress.hasGoal ? (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[#f2e8d2] font-semibold">
                              {progress.calories.consumed} kcal
                            </span>
                            <span
                              className={
                                progress.status === 'acima'
                                  ? 'text-[#f87171] font-bold'
                                  : progress.status === 'meta_atingida'
                                  ? 'text-emerald-400 font-bold'
                                  : 'text-[#d9ac3c] font-bold'
                              }
                            >
                              {progress.calories.rawPct}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-[#241312] overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${progress.calories.barPct}%`,
                                backgroundColor:
                                  progress.status === 'acima'
                                    ? '#f87171'
                                    : progress.status === 'meta_atingida'
                                    ? '#34d399'
                                    : '#d9ac3c',
                              }}
                            />
                          </div>
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#ab9a86]">Aguardando meta</span>
                      )}
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedStudentId(student.id);
                          document
                            .getElementById('coach-macro-goals-section')
                            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className={`min-h-[36px] px-3 py-1 rounded-lg border text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                          isSelected
                            ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                            : 'bg-[#211312] border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c]'
                        }`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>{goal ? 'Editar' : 'Definir'}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};
