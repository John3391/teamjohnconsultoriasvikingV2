import React, { useState, useEffect } from 'react';
import { Student, TeamStore, WeekPeriod, WeeklyCheckpoint, BodyWeightLog } from '../types';
import { iso, formatDateBR } from '../utils/calc';
import { updateStudentInStore, recordWeekActivity } from '../utils/storage';
import { appToast } from './AppDialogHost';
import {
  Scale,
  Calendar,
  CheckCircle2,
  Clock,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Edit3,
  TrendingDown,
  TrendingUp,
  Minus,
  Plus,
  Flame,
  BatteryCharging,
} from 'lucide-react';

interface WeeklyCheckpointCardProps {
  student: Student;
  week: WeekPeriod;
  weekIndex: number;
  onUpdateStore: (newStore: TeamStore) => void;
  defaultExpanded?: boolean;
}

const QUICK_TAGS = [
  'Recuperação 100%',
  'Cargas subiram fácil',
  'Sem dores articulares',
  'Sono regular e reparador',
  'Dieta 100% no foco',
  'Cansaço acumulado',
  'Leve dor muscular tardia',
  'Bati recorde de carga',
];

const ENERGY_OPTIONS = [
  { val: 1, label: 'Esgotado', icon: '⚡' },
  { val: 2, label: 'Cansado', icon: '🔋' },
  { val: 3, label: 'Normal', icon: '⚖️' },
  { val: 4, label: 'Forte', icon: '🛡️' },
  { val: 5, label: 'Pronto pra Batalha', icon: '⚔️' },
];

export const WeeklyCheckpointCard: React.FC<WeeklyCheckpointCardProps> = ({
  student,
  week,
  weekIndex,
  onUpdateStore,
  defaultExpanded,
}) => {
  const existingCheckpoint = week.checkpoint;
  const isCompleted = Boolean(existingCheckpoint);

  const [isExpanded, setIsExpanded] = useState<boolean>(() => {
    if (typeof defaultExpanded === 'boolean') return defaultExpanded;
    return !isCompleted;
  });

  const latestBw = student.bw || (student.bwLogs && student.bwLogs.length > 0 ? student.bwLogs[student.bwLogs.length - 1].bw : 75);

  const [bwInput, setBwInput] = useState<string>(() =>
    existingCheckpoint?.bw ? String(existingCheckpoint.bw) : String(latestBw)
  );
  const [notesInput, setNotesInput] = useState<string>(() => existingCheckpoint?.notes || '');
  const [energyLevel, setEnergyLevel] = useState<number>(() => existingCheckpoint?.energyLevel || 4);
  const [dateInput, setDateInput] = useState<string>(() => existingCheckpoint?.date || iso(new Date()));
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (existingCheckpoint) {
      setBwInput(String(existingCheckpoint.bw));
      setNotesInput(existingCheckpoint.notes || '');
      setEnergyLevel(existingCheckpoint.energyLevel || 4);
      setDateInput(existingCheckpoint.date || iso(new Date()));
    } else {
      setBwInput(String(latestBw));
      setDateInput(iso(new Date()));
    }
  }, [existingCheckpoint, latestBw]);

  // Previous bodyweight comparison
  const previousBw = (() => {
    const logs = [...(student.bwLogs || [])].sort((a, b) => a.d.localeCompare(b.d));
    if (existingCheckpoint) {
      const olderLogs = logs.filter((l) => l.d < existingCheckpoint.date);
      if (olderLogs.length > 0) return olderLogs[olderLogs.length - 1].bw;
    } else if (logs.length > 0) {
      return logs[logs.length - 1].bw;
    }
    return null;
  })();

  const currentVal = parseFloat(bwInput.replace(',', '.'));
  const deltaFromPrevious = previousBw && !isNaN(currentVal) ? Math.round((currentVal - previousBw) * 10) / 10 : null;

  const handleAdjustBw = (step: number) => {
    const val = parseFloat(bwInput.replace(',', '.')) || latestBw;
    const nextVal = Math.max(30, Math.min(300, Math.round((val + step) * 10) / 10));
    setBwInput(String(nextVal));
  };

  const handleToggleTag = (tag: string) => {
    const trimmed = notesInput.trim();
    if (trimmed.includes(tag)) {
      const removed = trimmed
        .replace(new RegExp(`(\\s*•\\s*${tag}|${tag}\\s*,?\\s*)`, 'gi'), '')
        .trim();
      setNotesInput(removed);
    } else {
      const separator = trimmed.length > 0 ? (trimmed.includes('•') ? '\n• ' : ' · ') : '• ';
      setNotesInput(trimmed ? `${trimmed}${separator}${tag}` : `${separator}${tag}`);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalBw = parseFloat(bwInput.replace(',', '.'));
    if (isNaN(finalBw) || finalBw <= 20 || finalBw > 350) {
      appToast('Insira um peso corporal válido (ex: 82.5 kg).', 'error');
      return;
    }

    setIsSaving(true);
    const nowIso = new Date().toISOString();
    const targetDate = dateInput || iso(new Date());
    const cleanNotes = notesInput.trim();

    try {
      const committed = updateStudentInStore(
        student.id,
        (draft) => {
          // 1. Update current bodyweight
          draft.bw = finalBw;

          // 2. Append/update in draft.bwLogs
          const existingBwLogs: BodyWeightLog[] = draft.bwLogs ? [...draft.bwLogs] : [];
          const existingIndex = existingBwLogs.findIndex((b) => b.d === targetDate);
          const newEntry: BodyWeightLog = {
            d: targetDate,
            bw: finalBw,
            notes: cleanNotes || undefined,
            weekIndex,
          };

          if (existingIndex >= 0) {
            existingBwLogs[existingIndex] = newEntry;
          } else {
            existingBwLogs.push(newEntry);
          }
          existingBwLogs.sort((a, b) => a.d.localeCompare(b.d));
          draft.bwLogs = existingBwLogs;

          // 3. Save checkpoint in the target week
          if (draft.weeks && draft.weeks[weekIndex]) {
            const targetWeek = draft.weeks[weekIndex];
            const checkpointObj: WeeklyCheckpoint = {
              date: targetDate,
              bw: finalBw,
              notes: cleanNotes || undefined,
              energyLevel,
              completedAt: nowIso,
              weekIndex,
            };
            targetWeek.checkpoint = checkpointObj;

            recordWeekActivity(
              targetWeek,
              'edited',
              `Checkpoint semanal registrado (${finalBw} kg${cleanNotes ? ' · notas inclusas' : ''})`,
              'a',
              nowIso
            );
          }

          // 4. Update checkInDates
          const datesSet = new Set(draft.checkInDates || []);
          datesSet.add(targetDate);
          draft.checkInDates = Array.from(datesSet);
        },
        { immediate: true }
      );

      onUpdateStore(committed);
      appToast(
        `Checkpoint da Semana ${weekIndex + 1} salvo com sucesso! Peso de ${finalBw} kg registrado no histórico.`,
        'success'
      );
      setIsExpanded(false);
    } catch (err) {
      console.error('Erro ao salvar checkpoint semanal:', err);
      appToast('Não foi possível salvar o checkpoint semanal.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section
      aria-label="Checkpoint Semanal"
      className={`card-viking p-4 sm:p-5 transition-all duration-300 border ${
        isCompleted
          ? 'border-[#34d399]/40 bg-gradient-to-br from-[#101c14] to-[#150c0c]'
          : 'border-[#d9ac3c]/60 bg-gradient-to-br from-[#1c120c] to-[#150c0c] shadow-lg'
      }`}
    >
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
              isCompleted
                ? 'bg-[#153424] border-[#34d399]/60 text-[#34d399]'
                : 'bg-[#2f1c0d] border-[#d9ac3c]/60 text-[#d9ac3c]'
            }`}
          >
            <Scale className="w-5 h-5" />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-cinzel text-base sm:text-lg font-bold text-[#f2e8d2] truncate">
                Checkpoint Semanal · Semana {weekIndex + 1}
              </span>
              {isCompleted ? (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-bold text-emerald-300 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Concluído ({existingCheckpoint?.bw} kg)</span>
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-[#d9ac3c]/15 border border-[#d9ac3c]/50 text-[10px] font-bold text-[#d9ac3c] inline-flex items-center gap-1">
                  <Flame className="w-3 h-3 animate-pulse" />
                  <span>Pendente · Final de Semana</span>
                </span>
              )}
            </div>

            <p className="text-xs text-[#ab9a86] truncate">
              {isCompleted
                ? `Registrado em ${formatDateBR(existingCheckpoint?.date || '')}${
                    existingCheckpoint?.notes ? ` · "${existingCheckpoint.notes}"` : ''
                  }`
                : 'Registre seu peso e deixe um resumo de como foi a semana para o treinador.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className={`min-h-[40px] px-3.5 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
            isCompleted
              ? 'bg-[#1c1212] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#d9ac3c]'
              : 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] hover:brightness-110 shadow-sm'
          }`}
        >
          {isCompleted ? (
            <>
              <Edit3 className="w-3.5 h-3.5" />
              <span>{isExpanded ? 'Recolher' : 'Editar Checkpoint'}</span>
              {isExpanded ? <ChevronUp className="w-4 h-4 ml-0.5" /> : <ChevronDown className="w-4 h-4 ml-0.5" />}
            </>
          ) : (
            <>
              <BatteryCharging className="w-4 h-4" />
              <span>{isExpanded ? 'Ocultar' : 'Fazer Checkpoint'}</span>
              {isExpanded ? <ChevronUp className="w-4 h-4 ml-0.5" /> : <ChevronDown className="w-4 h-4 ml-0.5" />}
            </>
          )}
        </button>
      </div>

      {/* Expandable Form Body */}
      {isExpanded && (
        <form onSubmit={handleSubmit} className="mt-4 pt-4 border-t border-[#3b1b18] space-y-4 animate-fade-in">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Peso Corporal (kg) */}
            <div className="space-y-1.5">
              <label htmlFor="checkpoint-bw" className="block text-xs font-bold text-[#f2e8d2]">
                Peso Corporal (kg) <span className="text-[#d9ac3c]">*</span>
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleAdjustBw(-0.5)}
                  className="min-w-[42px] min-h-[44px] rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] flex items-center justify-center font-bold text-xs cursor-pointer"
                  title="Diminuir 0.5kg"
                >
                  -0.5
                </button>
                <button
                  type="button"
                  onClick={() => handleAdjustBw(-0.1)}
                  className="min-w-[38px] min-h-[44px] rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] flex items-center justify-center font-bold text-xs cursor-pointer"
                  title="Diminuir 0.1kg"
                >
                  -0.1
                </button>

                <div className="relative flex-1">
                  <input
                    id="checkpoint-bw"
                    type="number"
                    step="0.1"
                    min="20"
                    max="350"
                    required
                    value={bwInput}
                    onChange={(e) => setBwInput(e.target.value)}
                    placeholder="Ex: 82.5"
                    className="w-full min-h-[44px] px-3.5 pr-9 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-[#f2e8d2] font-bold text-base focus:border-[#d9ac3c] outline-hidden tabular-nums"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#ab9a86] pointer-events-none">
                    kg
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => handleAdjustBw(0.1)}
                  className="min-w-[38px] min-h-[44px] rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] flex items-center justify-center font-bold text-xs cursor-pointer"
                  title="Aumentar 0.1kg"
                >
                  +0.1
                </button>
                <button
                  type="button"
                  onClick={() => handleAdjustBw(0.5)}
                  className="min-w-[42px] min-h-[44px] rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] flex items-center justify-center font-bold text-xs cursor-pointer"
                  title="Aumentar 0.5kg"
                >
                  +0.5
                </button>
              </div>

              {/* Delta indicator */}
              {previousBw !== null && deltaFromPrevious !== null && (
                <div className="flex items-center gap-1.5 text-[11px] text-[#ab9a86] pt-0.5">
                  <span>Anterior: {previousBw} kg</span>
                  <span className="text-[#3b1b18]">·</span>
                  <span
                    className={`inline-flex items-center font-bold gap-0.5 ${
                      deltaFromPrevious > 0
                        ? 'text-amber-400'
                        : deltaFromPrevious < 0
                        ? 'text-emerald-400'
                        : 'text-[#ab9a86]'
                    }`}
                  >
                    {deltaFromPrevious > 0 ? (
                      <TrendingUp className="w-3 h-3" />
                    ) : deltaFromPrevious < 0 ? (
                      <TrendingDown className="w-3 h-3" />
                    ) : (
                      <Minus className="w-3 h-3" />
                    )}
                    <span>
                      {deltaFromPrevious > 0 ? `+${deltaFromPrevious}` : deltaFromPrevious} kg
                    </span>
                  </span>
                </div>
              )}
            </div>

            {/* Data do Checkpoint */}
            <div className="space-y-1.5">
              <label htmlFor="checkpoint-date" className="block text-xs font-bold text-[#f2e8d2]">
                Data da Pesagem
              </label>
              <div className="relative">
                <input
                  id="checkpoint-date"
                  type="date"
                  value={dateInput}
                  onChange={(e) => setDateInput(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 pr-10 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-[#f2e8d2] text-xs font-semibold focus:border-[#d9ac3c] outline-hidden cursor-pointer"
                />
                <Calendar className="w-4 h-4 text-[#ab9a86] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
              <p className="text-[11px] text-[#ab9a86]">
                Salva automaticamente no gráfico de evolução e histórico de peso corporal.
              </p>
            </div>
          </div>

          {/* Nível de Energia / Disposição Semanal */}
          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-[#f2e8d2]">
              Sensação Geral & Disposição na Semana
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
              {ENERGY_OPTIONS.map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => setEnergyLevel(opt.val)}
                  className={`min-h-[44px] px-2 py-1.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    energyLevel === opt.val
                      ? 'bg-[#2f1f0e] border-[#d9ac3c] text-[#d9ac3c] shadow-sm'
                      : 'bg-[#180f0e] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#3b1b18]'
                  }`}
                >
                  <span className="text-base leading-none">{opt.icon}</span>
                  <span className="truncate">{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Quick feedback tags */}
          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-[#f2e8d2]">
              Tags Rápidas de Feedback
            </span>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_TAGS.map((tag) => {
                const active = notesInput.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => handleToggleTag(tag)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                      active
                        ? 'bg-[#3b2711] border-[#d9ac3c] text-[#d9ac3c]'
                        : 'bg-[#1c1110] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#4f120e]'
                    }`}
                  >
                    {active ? '✔ ' : '+ '}
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Notas Curtas */}
          <div className="space-y-1.5">
            <label htmlFor="checkpoint-notes" className="block text-xs font-bold text-[#f2e8d2]">
              Notas Curtas para o Treinador
            </label>
            <textarea
              id="checkpoint-notes"
              rows={3}
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
              placeholder="Ex: Treino de pernas foi intenso, supino evoluiu bem, cansaço normal na quinta, sono ok..."
              className="w-full p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-[#f2e8d2] text-xs focus:border-[#d9ac3c] outline-hidden resize-none leading-relaxed"
            />
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            {isCompleted && (
              <button
                type="button"
                onClick={() => setIsExpanded(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#1c1110] border border-[#3b1b18] text-xs font-bold text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
              >
                Cancelar
              </button>
            )}

            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs sm:text-sm hover:brightness-110 flex items-center justify-center gap-2 cursor-pointer shadow-md disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{isSaving ? 'Salvando...' : 'Salvar Checkpoint Semanal'}</span>
            </button>
          </div>
        </form>
      )}
    </section>
  );
};
