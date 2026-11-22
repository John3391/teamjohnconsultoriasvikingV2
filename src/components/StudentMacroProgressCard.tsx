import React, { useMemo } from 'react';
import { Student } from '../types';
import { formatDateBR } from '../utils/calc';
import { computeStudentMacroProgress, getLocalDateISO } from '../utils/nutrition';
import { Calculator, ChevronRight, Flame, Utensils } from 'lucide-react';

interface StudentMacroProgressCardProps {
  student: Student;
  dateISO?: string;
  onOpenMeals?: () => void;
  onOpenCalculator?: () => void;
  compact?: boolean;
}

export const StudentMacroProgressCard: React.FC<StudentMacroProgressCardProps> = ({
  student,
  dateISO,
  onOpenMeals,
  onOpenCalculator,
  compact = false,
}) => {
  const targetDate = dateISO || getLocalDateISO();
  const progress = useMemo(
    () => computeStudentMacroProgress(student, targetDate),
    [student, targetDate]
  );

  const macroGoal = student.macroGoal;
  const isCoachDefined = macroGoal?.updatedBy === 'coach';

  if (!progress.hasGoal) {
    return (
      <div className="card-viking p-4 sm:p-5 border-[#3b1b18] space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="font-cinzel text-base font-bold text-[#d9ac3c]">
              Objetivo Nutricional Diário
            </h3>
            <p className="text-xs text-[#ab9a86]">
              Nenhuma meta de macronutrientes foi definida ainda. Seu treinador pode definir suas metas no Painel do Treinador ou você pode calcular agora.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            {onOpenCalculator && (
              <button
                type="button"
                onClick={onOpenCalculator}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:brightness-110 whitespace-nowrap"
              >
                <Calculator className="w-4 h-4" />
                <span>Definir Meta</span>
              </button>
            )}
            {onOpenMeals && (
              <button
                type="button"
                onClick={onOpenMeals}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Utensils className="w-4 h-4 text-[#34d399]" />
                <span>Minhas Refeições</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const calBarColor =
    progress.status === 'acima'
      ? '#f87171'
      : progress.status === 'meta_atingida'
      ? '#34d399'
      : '#d9ac3c';

  const macroRows = [
    {
      key: 'protein',
      label: 'Proteína',
      metric: progress.protein,
      color: '#d9ac3c',
      textClass: 'text-[#d9ac3c]',
    },
    {
      key: 'carbs',
      label: 'Carboidratos',
      metric: progress.carbs,
      color: '#6fa8bf',
      textClass: 'text-[#6fa8bf]',
    },
    {
      key: 'fat',
      label: 'Gorduras',
      metric: progress.fat,
      color: '#e67e22',
      textClass: 'text-[#e67e22]',
    },
  ];

  return (
    <div className="card-viking p-4 sm:p-5 border-[#d9ac3c]/50 space-y-4">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#ab9a86] tabular-nums">
            <span className="font-semibold text-[#d9ac3c]">
              {isCoachDefined ? 'Meta do Treinador' : 'Meta Diária'}
            </span>
            {macroGoal?.updatedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span>Atualizada em {formatDateBR(macroGoal.updatedAt)}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{progress.statusLabel}</span>
          </div>

          <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#f2e8d2] flex items-center gap-2">
            <Flame className="w-4 h-4 text-[#d9ac3c] shrink-0" />
            <span>Progresso Nutricional de Hoje</span>
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenMeals && (
            <button
              type="button"
              onClick={onOpenMeals}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:brightness-110 whitespace-nowrap"
            >
              <Utensils className="w-3.5 h-3.5" />
              <span>Registrar Refeição</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
          {onOpenCalculator && (
            <button
              type="button"
              onClick={onOpenCalculator}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#d9ac3c] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>{compact ? 'Calculadora' : 'Detalhes'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Daily Calorie Objective Progress Bar */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2 tabular-nums">
          <div className="flex items-baseline gap-1.5">
            <strong className="font-cinzel text-xl sm:text-2xl font-bold text-[#f2e8d2]">
              {progress.calories.consumed}
            </strong>
            <span className="text-xs sm:text-sm text-[#ab9a86] font-semibold">
              / {progress.calories.target} kcal
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs font-semibold">
            <span
              className={
                progress.status === 'acima'
                  ? 'text-[#f87171]'
                  : progress.status === 'meta_atingida'
                  ? 'text-emerald-400'
                  : 'text-[#d9ac3c]'
              }
            >
              {progress.calories.rawPct}% concluído
            </span>
            <span aria-hidden="true" className="text-[#ab9a86]">
              ·
            </span>
            <span className="text-[#ab9a86]">
              {progress.calories.excess > 0
                ? `+${progress.calories.excess} kcal acima`
                : progress.calories.remaining === 0
                ? 'Objetivo atingido'
                : `Restam ${progress.calories.remaining} kcal`}
            </span>
          </div>
        </div>

        <div
          className="w-full h-3 rounded-full bg-[#160d0d] border border-[#3b1b18] overflow-hidden"
          role="progressbar"
          aria-valuenow={progress.calories.consumed}
          aria-valuemin={0}
          aria-valuemax={progress.calories.target}
          aria-label="Progresso calórico diário"
        >
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${progress.calories.barPct}%`,
              backgroundColor: calBarColor,
            }}
          />
        </div>
      </div>

      {/* Macro Breakdown Progress Bars (Proteína, Carboidratos, Gorduras) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {macroRows.map((m) => (
          <div
            key={m.key}
            className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className={`font-bold ${m.textClass}`}>{m.label}</span>
              <span className="text-[11px] font-semibold text-[#ab9a86] tabular-nums">
                {m.metric.rawPct}%
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-2 tabular-nums">
              <strong className="text-sm font-bold text-[#f2e8d2]">
                {m.metric.consumed}g
                <span className="text-xs font-normal text-[#ab9a86]"> / {m.metric.target}g</span>
              </strong>
              <span className="text-[11px] text-[#ab9a86]">
                {m.metric.excess > 0
                  ? `+${m.metric.excess}g`
                  : m.metric.remaining === 0
                  ? 'Concluído'
                  : `Faltam ${m.metric.remaining}g`}
              </span>
            </div>

            <div
              className="w-full h-2 rounded-full bg-[#241312] overflow-hidden"
              role="progressbar"
              aria-valuenow={m.metric.consumed}
              aria-valuemin={0}
              aria-valuemax={m.metric.target}
              aria-label={`Progresso de ${m.label}`}
            >
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${m.metric.barPct}%`,
                  backgroundColor: m.metric.rawPct > 115 ? '#f87171' : m.color,
                }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Coach note if present */}
      {macroGoal?.coachNote && (
        <p className="text-xs text-emerald-300 pt-1 border-t border-[#3b1b18]">
          <strong>Orientação do treinador:</strong> {macroGoal.coachNote}
        </p>
      )}
    </div>
  );
};
