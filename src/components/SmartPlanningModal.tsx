import React, { useMemo, useState } from 'react';
import { Student, TeamStore, WeekPeriod } from '../types';
import {
  getResolvedExerciseRM,
  parseExercisePrescription,
  isCardioExercise,
  isMobilityExercise,
  isRpgExercise,
} from '../utils/calc';
import { extractUnifiedExerciseSessions } from '../utils/performance';
import { appToast } from './AppDialogHost';
import {
  Sparkles,
  Check,
  X,
  ArrowRight,
  Loader2,
} from 'lucide-react';

interface SmartPlanningModalProps {
  isOpen: boolean;
  store: TeamStore;
  student: Student;
  activeWeekIndex: number;
  onClose: () => void;
  onApplyAdjustments: (adjustments: { exerciseIndex: number; newLoadKg: number; newPct?: number }[]) => void;
}

interface ExerciseSuggestionItem {
  globalIndex: number;
  exerciseName: string;
  tab: string;
  prescription: string;
  currentLoadKg: number;
  suggestedLoadKg: number;
  currentPct: number;
  suggestedPct: number;
  reason: string;
  tone: 'increase' | 'maintain' | 'decrease';
  avgRecentRpe: number | null;
}

export const SmartPlanningModal: React.FC<SmartPlanningModalProps> = ({
  isOpen,
  store,
  student,
  activeWeekIndex,
  onClose,
  onApplyAdjustments,
}) => {
  const [isApplying, setIsApplying] = useState<boolean>(false);
  const [selectedIndices, setSelectedIndices] = useState<Record<number, boolean>>({});

  const activeWeek: WeekPeriod | undefined = student.weeks?.[activeWeekIndex];

  // Analyze unified sessions and generate intelligent load suggestions for the active week exercises
  const suggestions = useMemo(() => {
    if (!activeWeek || !activeWeek.ex) return [];

    const unified = extractUnifiedExerciseSessions(student, store.lib);
    // Group recent sessions by exercise name (case-insensitive)
    const recentByEx = new Map<string, typeof unified>();
    unified.forEach((s) => {
      const key = s.liftName.trim().toLowerCase();
      const list = recentByEx.get(key) || [];
      list.push(s);
      recentByEx.set(key, list);
    });

    const items: ExerciseSuggestionItem[] = [];

    activeWeek.ex.forEach((ex, gIdx) => {
      const isCardio = isCardioExercise(ex.n, store.lib);
      const isMob = isMobilityExercise(ex.n, store.lib) || isRpgExercise(ex.n, store.lib);
      if (isCardio || isMob) {
        return;
      }

      const parsed = parseExercisePrescription(ex.sr, isCardio, isMob);
      if (parsed.isDuration) return;

      const currentLoadKg = ex.k || 0;
      const currentPct = ex.p || 0;
      const resolvedRm = getResolvedExerciseRM(student, ex).rm;

      // Find recent sessions for this exercise
      const exKey = ex.n.trim().toLowerCase();
      const historyList = recentByEx.get(exKey) || [];
      const latestSession = historyList.length > 0 ? historyList[historyList.length - 1] : null;

      // Compute average RPE recorded recently on this exercise
      const recentRpeValues: number[] = [];
      historyList.slice(-3).forEach((sess) => {
        if (sess.avgRpe !== null && sess.avgRpe > 0) recentRpeValues.push(sess.avgRpe);
      });
      // Also check explicit RPE map on the exercise item itself
      const itemRpeVals = Object.values(ex.rpe || {}).map(Number).filter((n) => Number.isFinite(n) && n > 0);
      const combinedRpe = [...recentRpeValues, ...itemRpeVals];
      const avgRecentRpe = combinedRpe.length > 0 ? combinedRpe.reduce((a, b) => a + b, 0) / combinedRpe.length : null;

      let suggestedLoadKg = currentLoadKg;
      let suggestedPct = currentPct;
      let reason = 'Mantido com base na prescrição atual.';
      let tone: 'increase' | 'maintain' | 'decrease' = 'maintain';

      // Intelligent decision tree based on RPE & 1RM progression
      if (currentPct > 0 && resolvedRm > 0) {
        // Percentage-based prescription
        if (avgRecentRpe !== null && avgRecentRpe <= 7.5 && !ex.fl) {
          suggestedPct = Math.min(105, currentPct + 2.5);
          suggestedLoadKg = Math.round((resolvedRm * suggestedPct) / 100 / 2.5) * 2.5;
          reason = `RPE médio anterior (${avgRecentRpe.toFixed(1)}) foi confortável. Sugestão: +2.5% 1RM.`;
          tone = 'increase';
        } else if ((avgRecentRpe !== null && avgRecentRpe >= 9.2) || ex.fl) {
          suggestedPct = Math.max(50, currentPct - 2.5);
          suggestedLoadKg = Math.round((resolvedRm * suggestedPct) / 100 / 2.5) * 2.5;
          reason = `RPE alto (${avgRecentRpe?.toFixed(1)}) ou falha detectada. Sugestão: Deload de -2.5% 1RM.`;
          tone = 'decrease';
        } else {
          suggestedLoadKg = Math.round((resolvedRm * currentPct) / 100 / 2.5) * 2.5;
          reason = `Alinhado ao 1RM atual (${resolvedRm} kg) e % prescrito (${currentPct}%).`;
          tone = 'maintain';
        }
      } else if (currentLoadKg > 0) {
        // Absolute kg-based prescription
        if (avgRecentRpe !== null && avgRecentRpe <= 7.5 && !ex.fl) {
          const step = currentLoadKg >= 100 ? 5 : 2.5;
          suggestedLoadKg = Math.round((currentLoadKg + step) * 10) / 10;
          reason = `RPE anterior (${avgRecentRpe.toFixed(1)}) < 7.5. Sugestão de progressão: +${step} kg.`;
          tone = 'increase';
        } else if ((avgRecentRpe !== null && avgRecentRpe >= 9.2) || ex.fl) {
          const step = currentLoadKg >= 100 ? 5 : 2.5;
          suggestedLoadKg = Math.max(5, Math.round((currentLoadKg - step) * 10) / 10);
          reason = `RPE alto (${avgRecentRpe?.toFixed(1)}) ou falha. Sugestão de ajuste: -${step} kg.`;
          tone = 'decrease';
        } else if (latestSession && latestSession.weight > currentLoadKg) {
          suggestedLoadKg = latestSession.weight;
          reason = `Atualizado com base na última carga executada (${latestSession.weight} kg).`;
          tone = 'increase';
        } else {
          suggestedLoadKg = currentLoadKg;
          reason = 'Carga mantida estável para consolidação.';
          tone = 'maintain';
        }
      } else if (resolvedRm > 0) {
        // Default fallback using base %
        suggestedPct = 75;
        suggestedLoadKg = Math.round((resolvedRm * 0.75) / 2.5) * 2.5;
        reason = `Sugerida carga inicial a 75% do 1RM (${resolvedRm} kg).`;
        tone = 'increase';
      }

      items.push({
        globalIndex: gIdx,
        exerciseName: ex.n,
        tab: ex.d,
        prescription: ex.sr,
        currentLoadKg,
        suggestedLoadKg,
        currentPct,
        suggestedPct,
        reason,
        tone,
        avgRecentRpe,
      });
    });

    return items;
  }, [activeWeek, student, store.lib]);

  // Default select all items that suggest an increase or change
  React.useEffect(() => {
    if (!isOpen) return;
    const map: Record<number, boolean> = {};
    suggestions.forEach((item) => {
      if (item.tone === 'increase' || item.tone === 'decrease') {
        map[item.globalIndex] = true;
      }
    });
    setSelectedIndices(map);
  }, [isOpen, suggestions]);

  if (!isOpen || !activeWeek) return null;

  const handleToggleSelect = (gIdx: number) => {
    setSelectedIndices((prev) => ({ ...prev, [gIdx]: !prev[gIdx] }));
  };

  const handleSelectAll = (select: boolean) => {
    const map: Record<number, boolean> = {};
    if (select) {
      suggestions.forEach((s) => {
        map[s.globalIndex] = true;
      });
    }
    setSelectedIndices(map);
  };

  const handleApplySelected = () => {
    setIsApplying(true);
    try {
      const list = suggestions
        .filter((s) => selectedIndices[s.globalIndex])
        .map((s) => ({
          exerciseIndex: s.globalIndex,
          newLoadKg: s.suggestedLoadKg,
          newPct: s.suggestedPct > 0 ? s.suggestedPct : undefined,
        }));

      if (list.length === 0) {
        appToast('Nenhum exercício selecionado para ajuste.', 'info');
        setIsApplying(false);
        return;
      }

      onApplyAdjustments(list);
      appToast(`${list.length} exercício(s) atualizados com sucesso pelo planejamento inteligente!`, 'success');
      onClose();
    } catch (err) {
      appToast('Erro ao aplicar ajustes de carga.', 'error');
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#0e0808] border border-[#d9ac3c]/60 shadow-2xl p-6 space-y-6 text-[#f2e8d2]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#3b1b18] pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#e8c056] to-[#b88a22] flex items-center justify-center text-[#17130a]">
              <Sparkles className="w-5 h-5 font-bold" />
            </div>
            <div>
              <h2 className="font-cinzel text-lg sm:text-xl font-bold text-[#d9ac3c]">
                Planejamento Inteligente de Cargas
              </h2>
              <p className="text-xs text-[#ab9a86]">
                Sugestões automáticas baseadas na progressão histórica de 1RM e RPE para a Semana {activeWeekIndex + 1}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Suggestions List */}
        {suggestions.length > 0 ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs pb-2 border-b border-[#3b1b18]">
              <span className="text-[#ab9a86]">
                {Object.values(selectedIndices).filter(Boolean).length} de {suggestions.length} selecionados
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSelectAll(true)}
                  className="text-[#d9ac3c] hover:underline font-semibold cursor-pointer"
                >
                  Selecionar Todos
                </button>
                <span className="text-[#3b1b18]">|</span>
                <button
                  type="button"
                  onClick={() => handleSelectAll(false)}
                  className="text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
                >
                  Desmarcar
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              {suggestions.map((item) => {
                const isSelected = Boolean(selectedIndices[item.globalIndex]);
                return (
                  <div
                    key={item.globalIndex}
                    onClick={() => handleToggleSelect(item.globalIndex)}
                    className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                      isSelected ? 'border-[#d9ac3c] bg-[#1a100e]' : 'border-[#3b1b18] bg-[#120a0a] opacity-75'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggleSelect(item.globalIndex)}
                        className="w-4 h-4 rounded accent-[#d9ac3c] cursor-pointer"
                        onClick={(e) => e.stopPropagation()}
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-[#211312] border border-[#3b1b18] text-[10px] font-bold text-[#d9ac3c]">
                            Treino {item.tab}
                          </span>
                          <strong className="text-xs sm:text-sm font-bold text-[#f2e8d2] truncate">
                            {item.exerciseName}
                          </strong>
                          <span className="text-[11px] text-[#ab9a86]">({item.prescription})</span>
                        </div>
                        <p className="text-[11px] text-[#ab9a86] leading-relaxed">{item.reason}</p>
                      </div>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-[11px] text-[#ab9a86]">
                        Atual: <strong className="text-[#f2e8d2]">{item.currentLoadKg} kg</strong>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs font-bold mt-0.5">
                        <ArrowRight className="w-3.5 h-3.5 text-[#d9ac3c]" />
                        <span className={item.tone === 'increase' ? 'text-emerald-400' : item.tone === 'decrease' ? 'text-[#f87171]' : 'text-[#d9ac3c]'}>
                          {item.suggestedLoadKg} kg
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="p-8 text-center text-xs text-[#ab9a86] bg-[#150c0c] rounded-xl border border-[#3b1b18]">
            Nenhum exercício de força elegível encontrado nesta semana para planejamento inteligente.
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#3b1b18]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] text-xs font-bold cursor-pointer transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleApplySelected}
            disabled={isApplying || suggestions.length === 0}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center gap-2 shadow-lg disabled:opacity-50 transition-all cursor-pointer"
          >
            {isApplying ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Aplicando Ajustes...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>Aplicar Ajustes Selecionados</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
