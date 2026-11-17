import React, { useEffect, useState, useMemo } from 'react';
import { Student, TeamStore } from '../types';
import { updateStudentInStore } from '../utils/storage';
import { appToast } from './AppDialogHost';
import { Scale, Target, Edit3, Check, X } from 'lucide-react';

interface BodyWeightGoalsSectionProps {
  student: Student;
  readOnly: boolean;
  onUpdateStore: (newStore: TeamStore) => void;
}

export const BodyWeightGoalsSection: React.FC<BodyWeightGoalsSectionProps> = ({
  student,
  readOnly,
  onUpdateStore,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [draftTarget, setDraftTarget] = useState<string>('');
  const [draftType, setDraftType] = useState<'cutting' | 'bulking' | 'manutencao'>('cutting');

  const currentBw = useMemo(() => {
    const logs = student.bwLogs || [];
    if (logs.length > 0) {
      const sorted = [...logs].sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
      if (Number.isFinite(Number(sorted[0]?.bw)) && Number(sorted[0].bw) > 0) {
        return Number(sorted[0].bw);
      }
    }
    return Number(student.bw) > 0 ? Number(student.bw) : 0;
  }, [student.bw, student.bwLogs]);

  const savedTarget = student.bwTarget && student.bwTarget > 0 ? student.bwTarget : 0;
  const savedType =
    student.bwGoalType || (savedTarget > 0 && savedTarget < currentBw ? 'cutting' : 'bulking');

  useEffect(() => {
    setDraftTarget(savedTarget > 0 ? String(savedTarget) : currentBw > 0 ? String(currentBw) : '');
    setDraftType(savedType);
    setIsEditing(false);
  }, [student.id, student.bwTarget, student.bwGoalType, currentBw]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;

    const raw = draftTarget.trim().replace(',', '.');
    const targetVal = parseFloat(raw);
    if (!Number.isFinite(targetVal) || targetVal <= 0 || targetVal > 500) {
      appToast('Informe um peso alvo válido em kg.', 'error');
      return;
    }

    const roundedTarget = Math.round(targetVal * 10) / 10;
    const committed = updateStudentInStore(
      student.id,
      (s) => {
        s.bwTarget = roundedTarget;
        s.bwGoalType = draftType;
      },
      { immediate: true }
    );

    onUpdateStore(committed);
    setIsEditing(false);
    appToast('Meta de peso corporal salva com sucesso!', 'success');
  };

  const hasTarget = savedTarget > 0;
  const diffKg = hasTarget ? Math.round((currentBw - savedTarget) * 10) / 10 : 0;
  const absDiff = Math.abs(diffKg);

  const initialBw = useMemo(() => {
    const logs = student.bwLogs || [];
    if (logs.length > 0) {
      const sorted = [...logs].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
      return Number(sorted[0]?.bw) || currentBw;
    }
    return currentBw;
  }, [student.bwLogs, currentBw]);

  const progressPct = useMemo(() => {
    if (!hasTarget) return 0;
    if (currentBw === savedTarget) return 100;
    if (initialBw === savedTarget) return currentBw === savedTarget ? 100 : 0;

    const totalDistance = Math.abs(initialBw - savedTarget);
    const coveredDistance = Math.abs(initialBw - currentBw);
    const pct = (coveredDistance / totalDistance) * 100;
    return Math.max(0, Math.min(100, Math.round(pct * 10) / 10));
  }, [hasTarget, currentBw, savedTarget, initialBw]);

  const isReached =
    hasTarget &&
    ((savedType === 'cutting' && currentBw <= savedTarget) ||
      (savedType === 'bulking' && currentBw >= savedTarget) ||
      currentBw === savedTarget);

  return (
    <div className="card-viking p-3.5 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
            <Scale className="w-5 h-5 text-[#d9ac3c] shrink-0" />
            <span>Meta de Peso Corporal (Body Weight)</span>
          </h3>
          <p className="text-xs text-[#ab9a86] mt-0.5">
            Defina sua meta de peso (Cutting, Bulking ou Manutenção) e acompanhe o progresso em tempo real
          </p>
        </div>

        {!readOnly && (
          <div className="flex items-center gap-2 self-start sm:self-auto">
            {isEditing ? (
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-3 py-2 min-h-[38px] rounded-xl bg-[#150c0c] border border-[#3b1b18] text-xs font-semibold text-[#ab9a86] hover:text-[#f2e8d2] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancelar</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setDraftTarget(
                    savedTarget > 0 ? String(savedTarget) : currentBw > 0 ? String(currentBw) : ''
                  );
                  setDraftType(savedType);
                  setIsEditing(true);
                }}
                className="px-3.5 py-2 min-h-[38px] rounded-xl bg-[#211312] border border-[#d9ac3c]/60 text-xs font-bold text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-[#17130a] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{hasTarget ? 'Editar Meta' : 'Definir Meta de Peso'}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {isEditing && !readOnly ? (
        <form
          onSubmit={handleSave}
          className="p-4 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 space-y-3.5 animate-fade-in"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#ab9a86] mb-1 font-semibold">
                Peso Alvo (kg)
              </label>
              <input
                type="number"
                step="0.1"
                min="30"
                max="300"
                value={draftTarget}
                onChange={(e) => setDraftTarget(e.target.value)}
                placeholder="Ex: 75.0"
                className="w-full bg-[#150c0c] border border-[#3b1b18] rounded-xl px-3.5 py-2 text-sm text-[#f2e8d2] font-mono focus:border-[#d9ac3c] focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-xs text-[#ab9a86] mb-1 font-semibold">
                Objetivo / Estratégia
              </label>
              <select
                value={draftType}
                onChange={(e) => setDraftType(e.target.value as any)}
                className="w-full bg-[#150c0c] border border-[#3b1b18] rounded-xl px-3.5 py-2 text-sm text-[#f2e8d2] focus:border-[#d9ac3c] focus:outline-none cursor-pointer"
              >
                <option value="cutting">Cutting (Perda de Peso / Secar)</option>
                <option value="bulking">Bulking (Ganho de Massa / Crescer)</option>
                <option value="manutencao">Manutenção (Recomposição)</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#3b1b18]">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#d9ac3c] text-black text-xs font-bold flex items-center gap-1.5 hover:brightness-110 cursor-pointer shadow-md"
            >
              <Check className="w-4 h-4" /> Salvar Meta de Peso
            </button>
          </div>
        </form>
      ) : hasTarget ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-[#211312] border border-[#3b1b18] space-y-1">
              <span className="text-[11px] text-[#ab9a86] uppercase tracking-wider block">
                Peso Atual
              </span>
              <strong className="text-lg font-mono font-bold text-[#f2e8d2] block tabular-nums">
                {currentBw > 0 ? `${currentBw.toFixed(1)} kg` : '—'}
              </strong>
            </div>

            <div className="p-3 rounded-xl bg-[#211312] border border-[#3b1b18] space-y-1">
              <span className="text-[11px] text-[#ab9a86] uppercase tracking-wider block">
                Peso Alvo
              </span>
              <strong className="text-lg font-mono font-bold text-[#d9ac3c] block tabular-nums">
                {savedTarget.toFixed(1)} kg
              </strong>
            </div>

            <div className="p-3 rounded-xl bg-[#211312] border border-[#3b1b18] space-y-1">
              <span className="text-[11px] text-[#ab9a86] uppercase tracking-wider block">
                Objetivo
              </span>
              <strong className="text-xs font-bold text-[#f2e8d2] block capitalize">
                {savedType === 'cutting'
                  ? '📉 Cutting'
                  : savedType === 'bulking'
                  ? '📈 Bulking'
                  : '⚖️ Manutenção'}
              </strong>
            </div>

            <div className="p-3 rounded-xl bg-[#211312] border border-[#3b1b18] space-y-1">
              <span className="text-[11px] text-[#ab9a86] uppercase tracking-wider block">
                Diferença
              </span>
              <strong
                className={`text-sm font-mono font-bold block tabular-nums ${
                  isReached ? 'text-emerald-400' : 'text-[#d9ac3c]'
                }`}
              >
                {isReached
                  ? 'Meta Atingida! 🎉'
                  : savedType === 'cutting'
                  ? `Faltam ${absDiff.toFixed(1)} kg`
                  : savedType === 'bulking'
                  ? `Faltam +${absDiff.toFixed(1)} kg`
                  : `${diffKg > 0 ? `+${diffKg.toFixed(1)}` : diffKg.toFixed(1)} kg`}
              </strong>
            </div>
          </div>

          {/* Visual Progress Line */}
          <div className="p-3.5 rounded-xl bg-[#160d0c] border border-[#3b1b18] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#ab9a86] font-semibold flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-[#d9ac3c]" />
                <span>Progresso do Objetivo</span>
              </span>
              <span className="font-mono font-bold text-[#d9ac3c] tabular-nums">
                {progressPct.toFixed(0)}% concluído
              </span>
            </div>

            <div className="h-3 w-full bg-[#211312] rounded-full overflow-hidden border border-[#3b1b18] p-0.5">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  isReached
                    ? 'bg-gradient-to-r from-emerald-500 to-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.5)]'
                    : 'bg-gradient-to-r from-[#c0261c] via-[#d9ac3c] to-[#e8c056]'
                }`}
                style={{ width: `${Math.min(100, Math.max(4, progressPct))}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-[11px] text-[#ab9a86] tabular-nums">
              <span>Início: {initialBw.toFixed(1)} kg</span>
              <span>Alvo: {savedTarget.toFixed(1)} kg</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-6 text-center card-viking space-y-3">
          <p className="text-xs text-[#ab9a86]">
            Nenhuma meta de peso corporal definida para este aluno.
          </p>
          {!readOnly && (
            <button
              type="button"
              onClick={() => {
                setDraftTarget(currentBw > 0 ? String(currentBw) : '75');
                setDraftType('cutting');
                setIsEditing(true);
              }}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold inline-flex items-center gap-1.5 hover:brightness-110 shadow-md cursor-pointer"
            >
              <Target className="w-4 h-4" /> Definir Meta de Peso Agora
            </button>
          )}
        </div>
      )}
    </div>
  );
};
