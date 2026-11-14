import React, { useState } from 'react';
import { X, Calculator, Trophy, Sparkles, Check } from 'lucide-react';
import { Student } from '../types';
import { e1, LIFTS } from '../utils/calc';
import { appToast } from './AppDialogHost';

interface Powerlifting1RMCalculatorModalProps {
  isOpen: boolean;
  student: Student | null;
  onClose: () => void;
  onApplyRM?: (liftName: string, calculatedRm: number) => void;
}

export const Powerlifting1RMCalculatorModal: React.FC<Powerlifting1RMCalculatorModalProps> = ({
  isOpen,
  student,
  onClose,
  onApplyRM,
}) => {
  const [weightKg, setWeightKg] = useState<string>('100');
  const [reps, setReps] = useState<number>(5);
  const [rpe, setRpe] = useState<number>(8);
  const [selectedLift, setSelectedLift] = useState<string>('Agachamento');

  if (!isOpen) return null;

  const w = parseFloat(weightKg) || 0;

  // Powerlifting RPE / Reps coefficient adjustment for e1RM
  // RPE 10 = 0 RIR, RPE 9.5 = 0.5 RIR, RPE 9 = 1 RIR, etc.
  // Effective reps = reps + (10 - rpe)
  const effectiveReps = Math.max(1, reps + (10 - rpe));
  const estimated1RM = w > 0 ? Math.round(e1(w, effectiveReps)) : 0;

  const RPE_LEVELS = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];
  const REP_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12];

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
    >
      <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#3b1b18] bg-[#211312]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full border border-[#d9ac3c] bg-[#4f120e] flex items-center justify-center">
              <Calculator className="w-5 h-5 text-[#d9ac3c]" />
            </div>
            <div>
              <h2 className="font-cinzel text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
                Calculadora de 1RM (Powerlifting & RPE)
              </h2>
              <p className="text-xs text-[#ab9a86]">
                Cálculo preciso de 1RM baseado em carga, repetições e RPE (Taxa de Esforço Percebido)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#3b1b18] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Inputs Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-[#211312] border border-[#3b1b18]">
            <div>
              <label className="block text-xs font-bold text-[#ab9a86] uppercase tracking-wider mb-1.5">
                Carga Utilizada (kg)
              </label>
              <input
                type="number"
                step="0.5"
                min="1"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2.5 text-sm text-[#d9ac3c] font-bold tabular-nums focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#ab9a86] uppercase tracking-wider mb-1.5">
                Repetições Executadas ({reps})
              </label>
              <select
                value={reps}
                onChange={(e) => setReps(Number(e.target.value))}
                className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2.5 text-sm text-[#f2e8d2] font-semibold focus:outline-none cursor-pointer"
              >
                {REP_LEVELS.map((r) => (
                  <option key={r} value={r}>
                    {r} {r === 1 ? 'repetição' : 'repetições'}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#ab9a86] uppercase tracking-wider mb-1.5">
                RPE (Esforço Percebido: {rpe})
              </label>
              <select
                value={rpe}
                onChange={(e) => setRpe(Number(e.target.value))}
                className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2.5 text-sm text-[#d9ac3c] font-bold focus:outline-none cursor-pointer"
              >
                {RPE_LEVELS.map((val) => (
                  <option key={val} value={val}>
                    RPE {val} {val === 10 ? '(Máximo)' : val >= 8.5 ? '(Forte)' : '(Moderado)'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Result Highlight Card */}
          <div className="card-viking p-5 border-[#d9ac3c] bg-gradient-to-r from-[#2a1d08] to-[#150c0c] flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-xs text-[#ab9a86] uppercase tracking-wider font-semibold block">
                1RM Estimado (e1RM)
              </span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="font-cinzel text-3xl md:text-4xl font-bold text-[#d9ac3c] tabular-nums">
                  {estimated1RM} kg
                </span>
                <span className="text-xs text-[#ab9a86]">
                  ({w} kg × {reps} reps @ RPE {rpe})
                </span>
              </div>
            </div>

            {student && onApplyRM && (
              <div className="flex items-center gap-2">
                <select
                  value={selectedLift}
                  onChange={(e) => setSelectedLift(e.target.value)}
                  className="bg-[#150c0c] border border-[#3b1b18] rounded-xl px-3 py-2 text-xs font-bold text-[#f2e8d2] focus:outline-none"
                >
                  {Array.from(new Set([...LIFTS, ...Object.keys(student.rm)])).map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    onApplyRM(selectedLift, estimated1RM);
                    appToast(`1RM de ${selectedLift} atualizado para ${estimated1RM} kg!`, 'success');
                    onClose();
                  }}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center gap-1.5 shadow-md cursor-pointer whitespace-nowrap"
                >
                  <Check className="w-4 h-4" />
                  <span>Aplicar ao Aluno</span>
                </button>
              </div>
            )}
          </div>

          {/* RPE & Reps Matrix Table */}
          <div className="space-y-3">
            <h3 className="font-cinzel text-sm font-bold text-[#d9ac3c] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#d9ac3c]" />
              <span>Matriz de Carga por Repetições e RPE (para {w} kg)</span>
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-center text-xs border-collapse">
                <thead>
                  <tr className="bg-[#211312] text-[#ab9a86] border-b border-[#3b1b18] text-[10px] uppercase">
                    <th className="py-2.5 px-2 text-left">Reps \ RPE</th>
                    {RPE_LEVELS.filter((v) => v >= 7).map((lvl) => (
                      <th key={lvl} className="py-2.5 px-2 font-bold text-[#d9ac3c]">
                        RPE {lvl}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[1, 2, 3, 4, 5, 6, 8, 10].map((rCount) => (
                    <tr key={rCount} className="border-b border-[#3b1b18]/60 hover:bg-[#211312]/60">
                      <td className="py-2 px-2 text-left font-semibold text-[#f2e8d2]">
                        {rCount} {rCount === 1 ? 'rep' : 'reps'}
                      </td>
                      {RPE_LEVELS.filter((v) => v >= 7).map((lvl) => {
                        const effR = Math.max(1, rCount + (10 - lvl));
                        const val = w > 0 ? Math.round(e1(w, effR)) : 0;
                        const isCurrent = rCount === reps && lvl === rpe;
                        return (
                          <td
                            key={lvl}
                            className={`py-2 px-2 font-mono tabular-nums ${
                              isCurrent
                                ? 'bg-[#d9ac3c]/20 text-[#d9ac3c] font-bold ring-1 ring-[#d9ac3c]'
                                : 'text-[#ab9a86]'
                            }`}
                          >
                            {val} kg
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-[#ab9a86] italic text-center">
              * Estimativa calculada com fórmulas validadas em Powerlifting (Epley + Ajuste RPE / RIR).
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-[#3b1b18] bg-[#150c0c] flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold text-xs hover:border-[#d9ac3c] cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
