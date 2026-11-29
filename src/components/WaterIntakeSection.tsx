import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Student, TeamStore } from '../types';
import { updateStudentInStore } from '../utils/storage';
import { iso } from '../utils/calc';
import { appToast } from './AppDialogHost';
import { Droplet, Plus, Minus, Edit3, Check, X } from 'lucide-react';

interface WaterIntakeSectionProps {
  student: Student;
  readOnly: boolean;
  onUpdateStore: (newStore: TeamStore) => void;
}

export const WaterIntakeSection: React.FC<WaterIntakeSectionProps> = ({
  student,
  readOnly,
  onUpdateStore,
}) => {
  const todayIso = iso(new Date());
  const [isEditingGoal, setIsEditingGoal] = useState(false);
  const [draftTarget, setDraftTarget] = useState<string>(
    String(student.waterTargetMl && student.waterTargetMl > 0 ? student.waterTargetMl : 3000)
  );

  const targetMl = student.waterTargetMl && student.waterTargetMl > 0 ? student.waterTargetMl : 3000;
  const consumedMl = student.waterLogs?.[todayIso] || 0;
  const progressPct = Math.min(100, Math.round((consumedMl / targetMl) * 100));
  const isReached = consumedMl >= targetMl;

  useEffect(() => {
    setDraftTarget(String(targetMl));
  }, [targetMl]);

  const handleAddWater = (deltaMl: number) => {
    const nextConsumed = Math.max(0, consumedMl + deltaMl);
    const committed = updateStudentInStore(
      student.id,
      (s) => {
        s.waterLogs = s.waterLogs || {};
        if (nextConsumed > 0) {
          s.waterLogs[todayIso] = nextConsumed;
        } else {
          delete s.waterLogs[todayIso];
        }
      },
      { immediate: true }
    );
    onUpdateStore(committed);
    if (deltaMl > 0) {
      appToast(`+${deltaMl} ml de água registrados! 💧`, 'success');
    }
  };

  const handleSaveGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseInt(draftTarget, 10);
    if (!Number.isFinite(val) || val < 500 || val > 10000) {
      appToast('Informe uma meta diária válida entre 500 ml e 10.000 ml.', 'error');
      return;
    }
    const committed = updateStudentInStore(
      student.id,
      (s) => {
        s.waterTargetMl = val;
      },
      { immediate: true }
    );
    onUpdateStore(committed);
    setIsEditingGoal(false);
    appToast('Meta diária de água atualizada!', 'success');
  };

  return (
    <div className="card-viking p-3.5 sm:p-5 space-y-4 border-[#0284c7]/40 shadow-[0_0_20px_rgba(2,132,199,0.1)]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-cinzel text-base md:text-lg font-bold text-[#38bdf8] flex items-center gap-2">
            <Droplet className="w-5 h-5 text-[#38bdf8] fill-[#38bdf8]/20 shrink-0" />
            <span>Hidratação Diária & Ingestão de Água</span>
          </h3>
          <p className="text-xs text-[#ab9a86] mt-0.5">
            Acompanhe seu consumo diário de água para otimizar a performance e recuperação muscular
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {isEditingGoal ? (
            <button
              type="button"
              onClick={() => setIsEditingGoal(false)}
              className="px-3 py-2 min-h-[38px] rounded-xl bg-[#150c0c] border border-[#3b1b18] text-xs font-semibold text-[#ab9a86] hover:text-[#f2e8d2] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancelar</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setDraftTarget(String(targetMl));
                setIsEditingGoal(true);
              }}
              className="px-3 py-2 min-h-[38px] rounded-xl bg-[#211312] border border-[#0284c7]/60 text-xs font-bold text-[#38bdf8] hover:bg-[#0284c7]/20 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Ajustar Meta ({targetMl} ml)</span>
            </button>
          )}
        </div>
      </div>

      {isEditingGoal ? (
        <form
          onSubmit={handleSaveGoal}
          className="p-4 rounded-xl bg-[#211312] border border-[#0284c7]/50 space-y-3.5 animate-fade-in"
        >
          <div>
            <label className="block text-xs text-[#ab9a86] mb-1 font-semibold">
              Meta Diária de Água (ml)
            </label>
            <input
              type="number"
              step="100"
              min="500"
              max="10000"
              value={draftTarget}
              onChange={(e) => setDraftTarget(e.target.value)}
              placeholder="Ex: 3000"
              className="w-full bg-[#150c0c] border border-[#3b1b18] rounded-xl px-3.5 py-2 text-sm text-[#f2e8d2] font-mono focus:border-[#38bdf8] focus:outline-none"
              required
            />
            <span className="text-[11px] text-[#ab9a86] mt-1 block">
              Sugestão comum: 35ml a 40ml por kg de peso corporal.
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#3b1b18]">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#0284c7] text-white text-xs font-bold flex items-center gap-1.5 hover:brightness-110 cursor-pointer shadow-md"
            >
              <Check className="w-4 h-4" /> Salvar Meta de Água
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-[#211312] border border-[#3b1b18] space-y-1">
              <span className="text-[11px] text-[#ab9a86] uppercase tracking-wider block">
                Consumido Hoje
              </span>
              <strong className="text-lg font-mono font-bold text-[#38bdf8] block tabular-nums">
                {(consumedMl / 1000).toFixed(2)} L{' '}
                <span className="text-xs text-[#ab9a86] font-normal">({consumedMl} ml)</span>
              </strong>
            </div>

            <div className="p-3 rounded-xl bg-[#211312] border border-[#3b1b18] space-y-1">
              <span className="text-[11px] text-[#ab9a86] uppercase tracking-wider block">
                Meta Diária
              </span>
              <strong className="text-lg font-mono font-bold text-[#f2e8d2] block tabular-nums">
                {(targetMl / 1000).toFixed(1)} L{' '}
                <span className="text-xs text-[#ab9a86] font-normal">({targetMl} ml)</span>
              </strong>
            </div>

            <div className="col-span-2 sm:col-span-1 p-3 rounded-xl bg-[#211312] border border-[#3b1b18] space-y-1">
              <span className="text-[11px] text-[#ab9a86] uppercase tracking-wider block">
                Status
              </span>
              <strong
                className={`text-xs font-bold block ${
                  isReached ? 'text-emerald-400' : 'text-[#38bdf8]'
                }`}
              >
                {isReached ? 'Meta Atingida! 💧🎉' : `${progressPct}% concluído`}
              </strong>
            </div>
          </div>

          {/* Visual Progress Bar */}
          <div className="p-3.5 rounded-xl bg-[#101922] border border-[#0284c7]/40 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#ab9a86] font-semibold flex items-center gap-1.5">
                <Droplet className="w-3.5 h-3.5 text-[#38bdf8]" />
                <span>Nível de Hidratação</span>
              </span>
              <span className="font-mono font-bold text-[#38bdf8] tabular-nums">
                {progressPct}%
              </span>
            </div>

            <div className="h-3.5 w-full bg-[#150c0c] rounded-full overflow-hidden border border-[#3b1b18] p-0.5">
              <motion.div
                className={`h-full rounded-full ${
                  isReached
                    ? 'bg-gradient-to-r from-emerald-500 to-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.5)]'
                    : 'bg-gradient-to-r from-[#0284c7] via-[#38bdf8] to-[#7dd3fc]'
                }`}
                initial={{ width: 0 }}
                animate={{ width: `${Math.min(100, Math.max(3, progressPct))}%` }}
                transition={{ type: 'spring', damping: 22, stiffness: 120, mass: 0.8 }}
              />
            </div>
          </div>

          {/* Quick Add / Remove Buttons */}
          <div className="space-y-2">
            <span className="text-[11px] font-semibold text-[#ab9a86] block">
              Registrar Ingestão Rápida:
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => handleAddWater(250)}
                className="py-2.5 px-3 rounded-xl bg-[#211312] border border-[#0284c7]/50 text-[#38bdf8] hover:bg-[#0284c7] hover:text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" /> +250 ml (Copo)
              </button>
              <button
                type="button"
                onClick={() => handleAddWater(500)}
                className="py-2.5 px-3 rounded-xl bg-[#211312] border border-[#0284c7]/50 text-[#38bdf8] hover:bg-[#0284c7] hover:text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" /> +500 ml (Garrafa)
              </button>
              <button
                type="button"
                onClick={() => handleAddWater(1000)}
                className="py-2.5 px-3 rounded-xl bg-[#211312] border border-[#0284c7]/50 text-[#38bdf8] hover:bg-[#0284c7] hover:text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" /> +1000 ml (1 Litro)
              </button>
              <button
                type="button"
                onClick={() => handleAddWater(-250)}
                disabled={consumedMl <= 0}
                className="py-2.5 px-3 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f87171] hover:border-[#f87171]/50 disabled:opacity-40 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm"
              >
                <Minus className="w-3.5 h-3.5" /> -250 ml
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
