import React, { useState } from 'react';
import { X, Dumbbell, Sparkles } from 'lucide-react';

interface RMCalculatorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

// RPE % table (Reps 1 to 10 vs RPE 6 to 10)
const RPE_TABLE: Record<number, Record<number, number>> = {
  1: { 6: 0.86, 7: 0.89, 8: 0.92, 9: 0.96, 10: 1.00 },
  2: { 6: 0.83, 7: 0.86, 8: 0.89, 9: 0.92, 10: 0.955 },
  3: { 6: 0.80, 7: 0.83, 8: 0.86, 9: 0.89, 10: 0.92 },
  4: { 6: 0.77, 7: 0.80, 8: 0.83, 9: 0.86, 10: 0.89 },
  5: { 6: 0.74, 7: 0.77, 8: 0.80, 9: 0.83, 10: 0.86 },
  6: { 6: 0.71, 7: 0.74, 8: 0.77, 9: 0.80, 10: 0.83 },
  7: { 6: 0.68, 7: 0.71, 8: 0.74, 9: 0.77, 10: 0.80 },
  8: { 6: 0.65, 7: 0.68, 8: 0.71, 9: 0.74, 10: 0.77 },
  9: { 6: 0.62, 7: 0.65, 8: 0.68, 9: 0.71, 10: 0.74 },
  10: { 6: 0.59, 7: 0.62, 8: 0.65, 9: 0.68, 10: 0.71 },
};

export const RMCalculatorModal: React.FC<RMCalculatorModalProps> = ({ isOpen, onClose }) => {
  const [weight, setWeight] = useState<string>('100');
  const [reps, setReps] = useState<number>(5);
  const [rpe, setRpe] = useState<number>(8.5);

  if (!isOpen) return null;

  const w = parseFloat(weight) || 0;
  const rpeFactor = RPE_TABLE[reps]?.[rpe] || (1 / (1 + (reps + (10 - rpe) * 0.5) / 30));
  const estimated1RM = w > 0 ? Math.round(w / (rpeFactor > 0 ? rpeFactor : 1)) : 0;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-fade-in">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#3b1b18] bg-[#211312]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full border border-[#d9ac3c] bg-[#4f120e] flex items-center justify-center">
              <Dumbbell className="w-5 h-5 text-[#d9ac3c]" />
            </div>
            <div>
              <h2 className="font-cinzel text-lg font-bold text-[#d9ac3c]">
                Calculadora de 1RM · Powerlifting
              </h2>
              <p className="text-xs text-[#ab9a86]">
                Estime sua força máxima com base em Carga, Repetições e RPE (Tabela RTS)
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
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Inputs Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-[#211312] border border-[#3b1b18]">
            <div>
              <label className="block text-xs text-[#ab9a86] uppercase tracking-wider mb-1 font-bold">
                Carga (kg)
              </label>
              <input
                type="number"
                step="0.5"
                min="1"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-base font-bold text-[#f2e8d2] text-center focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-[#ab9a86] uppercase tracking-wider mb-1 font-bold">
                Repetições ({reps})
              </label>
              <select
                value={reps}
                onChange={(e) => setReps(parseInt(e.target.value, 10))}
                className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-sm font-bold text-[#f2e8d2] focus:outline-none cursor-pointer"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'repetição' : 'repetições'}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-[#ab9a86] uppercase tracking-wider mb-1 font-bold">
                RPE ({rpe})
              </label>
              <select
                value={rpe}
                onChange={(e) => setRpe(parseFloat(e.target.value))}
                className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-sm font-bold text-[#d9ac3c] focus:outline-none cursor-pointer"
              >
                {[6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((val) => (
                  <option key={val} value={val}>
                    RPE {val} {val === 10 ? '(Esforço Máximo)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Result Banner */}
          <div className="p-5 rounded-xl bg-gradient-to-r from-[#2a1a08] to-[#1c1004] border border-[#d9ac3c] text-center space-y-1 shadow-lg">
            <span className="text-xs text-[#ab9a86] uppercase tracking-wider font-semibold">
              1RM Estimado (Powerlifting e1RM)
            </span>
            <div className="font-cinzel text-3xl md:text-4xl font-bold text-[#d9ac3c] tabular-nums">
              {estimated1RM > 0 ? `${estimated1RM} kg` : '—'}
            </div>
            <p className="text-[11px] text-[#ab9a86]">
              Calculado com base em {w}kg para {reps} reps @ RPE {rpe}.
            </p>
          </div>

          {/* Reps vs RPE Matrix Table */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#d9ac3c]" />
              <h3 className="font-cinzel text-sm font-bold text-[#f2e8d2]">
                Matriz de Cargas por Repetições e RPE (Baseada no 1RM de {estimated1RM}kg)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-center text-xs border-collapse">
                <thead>
                  <tr className="bg-[#211312] text-[#ab9a86] border-b border-[#3b1b18] text-[10px] uppercase">
                    <th className="py-2 px-2 text-left">Reps</th>
                    {[6, 7, 8, 9, 10].map((rVal) => (
                      <th key={rVal} className="py-2 px-2">RPE {rVal}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((rNum) => (
                    <tr key={rNum} className="border-b border-[#3b1b18]/60 hover:bg-[#211312]/60">
                      <td className="py-2 px-2 text-left font-bold text-[#d9ac3c]">{rNum}r</td>
                      {[6, 7, 8, 9, 10].map((rpeVal) => {
                        const pct = RPE_TABLE[rNum]?.[rpeVal] || 1;
                        const load = estimated1RM > 0 ? Math.round(estimated1RM * pct) : 0;
                        const isSelected = rNum === reps && rpeVal === rpe;
                        return (
                          <td
                            key={rpeVal}
                            className={`py-2 px-2 font-mono tabular-nums font-semibold ${
                              isSelected
                                ? 'bg-[#d9ac3c] text-black font-bold rounded'
                                : 'text-[#f2e8d2]'
                            }`}
                          >
                            {load > 0 ? `${load}kg` : '—'}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
