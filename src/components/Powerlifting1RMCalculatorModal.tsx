import React, { useState, useEffect, useMemo } from 'react';
import { X, Calculator, Sparkles, Check, Disc } from 'lucide-react';
import { Student } from '../types';
import { e1, LIFTS, round25 } from '../utils/calc';
import { appToast } from './AppDialogHost';

export type CalculatorTab = '1rm' | 'plates';

interface Powerlifting1RMCalculatorModalProps {
  isOpen: boolean;
  student: Student | null;
  initialTab?: CalculatorTab;
  onClose: () => void;
  onApplyRM?: (liftName: string, calculatedRm: number) => void;
}

const PLATE_WEIGHTS = [25, 20, 15, 10, 5, 2.5, 1.25] as const;

const PLATE_STYLE: Record<number, { color: string; heightClass: string; textColor: string }> = {
  25: { color: '#c0261c', heightClass: 'h-16', textColor: '#ffffff' },
  20: { color: '#2563eb', heightClass: 'h-15', textColor: '#ffffff' },
  15: { color: '#d9ac3c', heightClass: 'h-13', textColor: '#17130a' },
  10: { color: '#16a34a', heightClass: 'h-11', textColor: '#ffffff' },
  5: { color: '#f2e8d2', heightClass: 'h-9', textColor: '#17130a' },
  2.5: { color: '#57463e', heightClass: 'h-7', textColor: '#f2e8d2' },
  1.25: { color: '#78716c', heightClass: 'h-6', textColor: '#f2e8d2' },
};

export const Powerlifting1RMCalculatorModal: React.FC<Powerlifting1RMCalculatorModalProps> = ({
  isOpen,
  student,
  initialTab = '1rm',
  onClose,
  onApplyRM,
}) => {
  const [activeTab, setActiveTab] = useState<CalculatorTab>(initialTab);
  const [weightKg, setWeightKg] = useState<string>('100');
  const [reps, setReps] = useState<number>(5);
  const [rpe, setRpe] = useState<number>(8);
  const [selectedLift, setSelectedLift] = useState<string>('Agachamento');

  // %1RM & Plates calculator state
  const [pctLift, setPctLift] = useState<string>('Agachamento');
  const [pctPercent, setPctPercent] = useState<number>(80);
  const [customTargetWeight, setCustomTargetWeight] = useState<string>('');
  const [barWeight, setBarWeight] = useState<number>(20);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const baseRmForPct = useMemo(() => {
    if (!student) return 100;
    return student.rm?.[pctLift] || 100;
  }, [student, pctLift]);

  const computedTargetFromPct = useMemo(() => {
    return round25((baseRmForPct * pctPercent) / 100);
  }, [baseRmForPct, pctPercent]);

  const activePlateLoad = useMemo(() => {
    const custom = parseFloat(customTargetWeight);
    if (customTargetWeight.trim() !== '' && Number.isFinite(custom) && custom > 0) {
      return custom;
    }
    return computedTargetFromPct;
  }, [customTargetWeight, computedTargetFromPct]);

  const plateBreakdown = useMemo(() => {
    const perSideTarget = Math.max(0, (activePlateLoad - barWeight) / 2);
    let remaining = Math.round(perSideTarget * 100) / 100;
    const plates: { kg: number; count: number }[] = [];

    for (const plate of PLATE_WEIGHTS) {
      const count = Math.floor((remaining + 0.001) / plate);
      if (count > 0) {
        plates.push({ kg: plate, count });
        remaining = Math.round((remaining - count * plate) * 100) / 100;
      }
    }

    const totalLoaded = barWeight + plates.reduce((acc, p) => acc + p.kg * p.count * 2, 0);
    return {
      perSideWeight: Math.round(perSideTarget * 100) / 100,
      plates,
      remainderPerSide: remaining,
      totalLoaded: Math.round(totalLoaded * 100) / 100,
    };
  }, [activePlateLoad, barWeight]);

  if (!isOpen) return null;

  const w = parseFloat(weightKg) || 0;
  const effectiveReps = Math.max(1, reps + (10 - rpe));
  const estimated1RM = w > 0 ? Math.round(e1(w, effectiveReps)) : 0;

  const RPE_LEVELS = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];
  const REP_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12];
  const PCT_PRESETS = [60, 65, 70, 75, 80, 85, 90, 95, 100];

  const availableLifts = Array.from(
    new Set([...LIFTS, ...Object.keys(student?.rm || {})])
  );

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
    >
      <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-t-2xl sm:rounded-2xl w-full max-w-3xl h-[92dvh] sm:h-auto sm:max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#3b1b18] bg-[#211312] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full border border-[#d9ac3c] bg-[#4f120e] flex items-center justify-center shrink-0">
              <Calculator className="w-5 h-5 text-[#d9ac3c]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c] truncate">
                Calculadoras de Treino & Força
              </h2>
              <p className="text-xs text-[#ab9a86] truncate">
                1RM por RPE, matriz de cargas, cálculo de %1RM e montagem de anilhas na barra
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#3b1b18] cursor-pointer shrink-0"
            aria-label="Fechar calculadoras"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Calculator Mode Tabs */}
        <div className="px-5 pt-3 pb-2 bg-[#150c0c] border-b border-[#3b1b18] shrink-0">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#0e0707] border border-[#3b1b18]">
            <button
              type="button"
              onClick={() => setActiveTab('1rm')}
              className={`py-2 px-3 min-h-[40px] rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === '1rm'
                  ? 'bg-[#d9ac3c] text-black'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              <Calculator className="w-4 h-4 shrink-0" />
              <span>1RM & Matriz RPE</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('plates')}
              className={`py-2 px-3 min-h-[40px] rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'plates'
                  ? 'bg-[#d9ac3c] text-black'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              <Disc className="w-4 h-4 shrink-0" />
              <span>%1RM & Anilhas</span>
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {activeTab === '1rm' ? (
            <>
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
                    <span className="text-xs text-[#ab9a86] tabular-nums">
                      ({w} kg × {reps} reps @ RPE {rpe})
                    </span>
                  </div>
                </div>

                {student && onApplyRM && (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={selectedLift}
                      onChange={(e) => setSelectedLift(e.target.value)}
                      className="bg-[#150c0c] border border-[#3b1b18] rounded-xl px-3 py-2 text-xs font-bold text-[#f2e8d2] focus:outline-none"
                    >
                      {availableLifts.map((l) => (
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
                      <span>Aplicar 1RM</span>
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
                <p className="text-[11px] text-[#ab9a86] text-center">
                  Estimativa calculada com fórmulas validadas em Powerlifting (Epley + Ajuste RPE / RIR).
                </p>
              </div>
            </>
          ) : (
            /* %1RM & Barbell Plate Loader Tab */
            <div className="space-y-5">
              {/* %1RM Calculator Card */}
              <div className="p-4 rounded-xl bg-[#211312] border border-[#3b1b18] space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#ab9a86] uppercase tracking-wider mb-1.5">
                      Levantamento Base (1RM: {baseRmForPct} kg)
                    </label>
                    <select
                      value={pctLift}
                      onChange={(e) => {
                        setPctLift(e.target.value);
                        setCustomTargetWeight('');
                      }}
                      className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2.5 text-sm text-[#f2e8d2] font-semibold focus:outline-none cursor-pointer"
                    >
                      {availableLifts.map((l) => (
                        <option key={l} value={l}>
                          {l} ({student?.rm?.[l] || 100} kg)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#ab9a86] uppercase tracking-wider mb-1.5">
                      Percentual do 1RM ({pctPercent}%)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={40}
                        max={105}
                        step={2.5}
                        value={pctPercent}
                        onChange={(e) => {
                          setPctPercent(Number(e.target.value));
                          setCustomTargetWeight('');
                        }}
                        className="flex-1 accent-[#d9ac3c] cursor-pointer"
                      />
                      <span className="font-mono font-bold text-sm text-[#d9ac3c] tabular-nums w-14 text-right">
                        {pctPercent}%
                      </span>
                    </div>
                  </div>
                </div>

                {/* Preset % buttons */}
                <div className="flex flex-wrap gap-1.5">
                  {PCT_PRESETS.map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        setPctPercent(pct);
                        setCustomTargetWeight('');
                      }}
                      className={`px-2.5 py-1.5 min-h-[34px] rounded-lg text-xs font-bold font-mono tabular-nums border cursor-pointer transition-colors ${
                        pctPercent === pct && customTargetWeight === ''
                          ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                          : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>

              {/* Target Weight & Bar Weight Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
                <div>
                  <label className="block text-xs font-bold text-[#ab9a86] uppercase tracking-wider mb-1.5">
                    Carga Alvo Total na Barra (kg)
                  </label>
                  <input
                    type="number"
                    step="2.5"
                    min="10"
                    placeholder={String(computedTargetFromPct)}
                    value={customTargetWeight}
                    onChange={(e) => setCustomTargetWeight(e.target.value)}
                    className="w-full bg-[#211312] border border-[#d9ac3c]/60 focus:border-[#d9ac3c] rounded-xl px-3.5 py-2.5 text-base font-bold text-[#d9ac3c] tabular-nums focus:outline-none"
                  />
                  <span className="text-[11px] text-[#ab9a86] block mt-1 tabular-nums">
                    Calculado automaticamente ({pctPercent}% de {baseRmForPct} kg):{' '}
                    <strong className="text-[#f2e8d2]">{computedTargetFromPct} kg</strong>
                  </span>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-[#ab9a86] uppercase tracking-wider">
                      Peso da Barra
                    </label>
                    <span className="text-[11px] font-bold text-[#d9ac3c]">
                      {barWeight === 25
                        ? 'Barra de Agachamento / Squat Bar (25 kg)'
                        : barWeight === 20
                        ? 'Barra Olímpica Padrão IPF (20 kg)'
                        : barWeight === 15
                        ? 'Barra Feminina / Técnica (15 kg)'
                        : `Barra Personalizada (${barWeight} kg)`}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { kg: 20, label: '20 kg', desc: 'Olímpica / Padrão' },
                      { kg: 25, label: '25 kg', desc: 'Squat Bar' },
                      { kg: 15, label: '15 kg', desc: 'Feminina / Técnica' },
                      { kg: 10, label: '10 kg', desc: 'Barra Leve' },
                    ].map((bw) => (
                      <button
                        key={bw.kg}
                        type="button"
                        onClick={() => setBarWeight(bw.kg)}
                        className={`py-2 px-2 min-h-[46px] rounded-xl text-center border cursor-pointer transition-all ${
                          barWeight === bw.kg
                            ? 'bg-[#d9ac3c] text-black border-[#d9ac3c] shadow-md font-bold'
                            : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#d9ac3c]/50'
                        }`}
                      >
                        <span className="block text-xs font-mono font-bold leading-tight tabular-nums">
                          {bw.label}
                        </span>
                        <span
                          className={`block text-[9.5px] leading-tight truncate ${
                            barWeight === bw.kg ? 'text-black/80 font-semibold' : 'text-[#ab9a86]'
                          }`}
                        >
                          {bw.desc}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Visual Barbell + Plates Breakdown */}
              <div className="card-viking p-5 space-y-4 border-[#d9ac3c]/60">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#3b1b18]">
                  <div>
                    <span className="text-xs font-semibold text-[#ab9a86] block">
                      Montagem por Lado da Barra ({barWeight} kg)
                    </span>
                    <strong className="font-cinzel text-2xl font-bold text-[#d9ac3c] tabular-nums">
                      {plateBreakdown.totalLoaded} kg totais
                    </strong>
                  </div>
                  <span className="text-xs text-[#ab9a86] font-mono tabular-nums">
                    {plateBreakdown.perSideWeight} kg de anilhas em cada lado
                  </span>
                </div>

                {plateBreakdown.plates.length > 0 ? (
                  <>
                    {/* Visual Sleeve Preview */}
                    <div className="flex items-center justify-center py-4 px-2 bg-[#120909] rounded-xl border border-[#3b1b18] overflow-x-auto">
                      <div className="flex items-center">
                        <div className="w-18 h-4 bg-gradient-to-b from-zinc-300 via-zinc-400 to-zinc-600 rounded-l flex items-center justify-center text-[8px] font-bold text-zinc-900 tracking-tighter truncate px-1">
                          {barWeight === 25 ? '25kg SQUAT' : `${barWeight}kg BAR`}
                        </div>
                        <div className="w-2.5 h-8 bg-zinc-400 border-r border-zinc-600 mr-1" />
                        <div className="flex items-center gap-1">
                          {plateBreakdown.plates.flatMap((p) =>
                            Array.from({ length: p.count }).map((_, i) => {
                              const st = PLATE_STYLE[p.kg] || PLATE_STYLE[5];
                              return (
                                <div
                                  key={`${p.kg}-${i}`}
                                  className={`w-7 ${st.heightClass} rounded flex items-center justify-center text-[10px] font-mono font-bold shadow border border-black/30`}
                                  style={{ backgroundColor: st.color, color: st.textColor }}
                                >
                                  {p.kg}
                                </div>
                              );
                            })
                          )}
                        </div>
                        <div className="w-10 h-2.5 bg-zinc-400 rounded-r ml-1" />
                      </div>
                    </div>

                    {/* Numeric Summary */}
                    <div className="flex flex-wrap gap-2">
                      {plateBreakdown.plates.map((p) => (
                        <div
                          key={p.kg}
                          className="px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-xs font-mono tabular-nums"
                        >
                          <strong className="text-[#d9ac3c]">{p.count}×</strong>{' '}
                          <span className="text-[#f2e8d2]">{p.kg} kg</span>
                          <span className="text-[#ab9a86]"> / lado</span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-[#ab9a86] text-center py-4">
                    Carga igual ou inferior ao peso da barra ({barWeight} kg) — utilize apenas a barra ou aumente a carga alvo.
                  </p>
                )}

                {plateBreakdown.remainderPerSide > 0 && (
                  <p className="text-[11px] text-amber-300 text-center tabular-nums">
                    Diferença não divisível por anilhas de 1,25 kg: {plateBreakdown.remainderPerSide} kg por lado.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#3b1b18] bg-[#150c0c] flex justify-end shrink-0 pb-[calc(12px+env(safe-area-inset-bottom,0px))] sm:pb-3">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 min-h-[40px] rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold text-xs hover:border-[#d9ac3c] cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
