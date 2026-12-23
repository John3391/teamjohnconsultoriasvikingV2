import React, { useState, useEffect, useMemo } from 'react';
import { LogEntry, Student, TeamStore } from '../types';
import { formatDateBR, iso } from '../utils/calc';
import { saveStore } from '../utils/storage';
import { appConfirm, appToast } from './AppDialogHost';
import {
  BookOpen,
  Moon,
  Flame,
  BatteryCharging,
  ChevronDown,
  ChevronUp,
  Trash2,
  Edit3,
  Check,
} from 'lucide-react';

interface DiarioBordoProps {
  store: TeamStore;
  student: Student;
  onUpdateStore: (newStore: TeamStore) => void;
  canEdit?: boolean;
  compact?: boolean;
}

export const isDiarioLogEntry = (entry: LogEntry): boolean =>
  entry.kind === 'diario' || entry.l === 'Diário de Bordo';

const SLEEP_LABELS = ['Péssimo', 'Ruim', 'Regular', 'Bom', 'Excelente'];
const STRESS_LABELS = ['Muito baixo', 'Baixo', 'Moderado', 'Alto', 'Muito alto'];
const READINESS_LABELS = ['Exausto', 'Cansado', 'Normal', 'Disposto', 'No auge'];

const computeReadinessScore = (sleep: number, stress: number, readiness: number): number => {
  // Invert stress (5 -> 1, 1 -> 5) so higher score always means better recovery/readiness
  const invertedStress = 6 - stress;
  return Math.round(((sleep + invertedStress + readiness) / 3) * 10) / 10;
};

const getReadinessSummary = (score: number): { label: string; colorClass: string } => {
  if (score >= 4.0) return { label: 'Ótima condição para treinar', colorClass: 'text-emerald-400' };
  if (score >= 3.0) return { label: 'Condição moderada', colorClass: 'text-[#d9ac3c]' };
  if (score >= 2.0) return { label: 'Fadiga perceptível · priorize técnica', colorClass: 'text-amber-400' };
  return { label: 'Recuperação baixa · considere ajustar carga', colorClass: 'text-[#f87171]' };
};

export const DiarioBordo: React.FC<DiarioBordoProps> = ({
  store,
  student,
  onUpdateStore,
  canEdit = true,
  compact = false,
}) => {
  const todayStr = iso(new Date());

  const diaryEntries = useMemo(() => {
    return (student.logs || [])
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry }) => isDiarioLogEntry(entry))
      .sort((a, b) => {
        if (a.entry.d !== b.entry.d) return b.entry.d.localeCompare(a.entry.d);
        return (b.entry.createdAt || '').localeCompare(a.entry.createdAt || '');
      });
  }, [student.logs]);

  const todayEntry = useMemo(
    () => diaryEntries.find(({ entry }) => entry.d === todayStr)?.entry || null,
    [diaryEntries, todayStr]
  );

  const [isExpanded, setIsExpanded] = useState<boolean>(() => !compact);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [sleepQuality, setSleepQuality] = useState<number>(4);
  const [stressLevel, setStressLevel] = useState<number>(2);
  const [readiness, setReadiness] = useState<number>(4);
  const [notes, setNotes] = useState<string>('');
  const [showAllHistory, setShowAllHistory] = useState<boolean>(false);

  const existingForSelectedDate = useMemo(
    () => diaryEntries.find(({ entry }) => entry.d === selectedDate) || null,
    [diaryEntries, selectedDate]
  );

  // Sync form fields when switching student or date
  useEffect(() => {
    if (existingForSelectedDate) {
      const e = existingForSelectedDate.entry;
      setSleepQuality(e.sleepQuality ?? 4);
      setStressLevel(e.stressLevel ?? 2);
      setReadiness(e.readiness ?? 4);
      setNotes(e.notes || '');
    } else {
      setSleepQuality(4);
      setStressLevel(2);
      setReadiness(4);
      setNotes('');
    }
  }, [student.id, selectedDate, existingForSelectedDate?.index]);

  // Reset to today when student changes
  useEffect(() => {
    setSelectedDate(iso(new Date()));
  }, [student.id]);

  // Recent 7-entry subjective averages
  const recentStats = useMemo(() => {
    const sample = diaryEntries.slice(0, 7).map((item) => item.entry);
    if (sample.length === 0) return null;
    const avg = (vals: number[]) =>
      Math.round((vals.reduce((sum, v) => sum + v, 0) / vals.length) * 10) / 10;
    return {
      count: sample.length,
      avgSleep: avg(sample.map((e) => e.sleepQuality ?? 3)),
      avgStress: avg(sample.map((e) => e.stressLevel ?? 3)),
      avgReadiness: avg(sample.map((e) => e.readiness ?? 3)),
    };
  }, [diaryEntries]);

  const currentScore = computeReadinessScore(sleepQuality, stressLevel, readiness);
  const currentSummary = getReadinessSummary(currentScore);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;

    const newEntry: LogEntry = {
      d: selectedDate,
      l: 'Diário de Bordo',
      k: 0,
      r: 0,
      kind: 'diario',
      sleepQuality,
      stressLevel,
      readiness,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      createdAt: new Date().toISOString(),
    };

    const updatedStudents = store.students.map((s) => {
      if (s.id !== student.id) return s;
      const existingLogs = [...(s.logs || [])];
      const matchIdx = existingLogs.findIndex(
        (item) => isDiarioLogEntry(item) && item.d === selectedDate
      );
      if (matchIdx >= 0) {
        existingLogs[matchIdx] = newEntry;
      } else {
        existingLogs.push(newEntry);
      }
      return { ...s, logs: existingLogs };
    });

    const updatedStore = { ...store, students: updatedStudents };
    const committed = saveStore(updatedStore);
    onUpdateStore(committed);
    appToast(
      existingForSelectedDate
        ? 'Diário de Bordo atualizado nos seus registros!'
        : 'Diário de Bordo salvo antes do treino!',
      'success'
    );
    if (compact) {
      setIsExpanded(false);
    }
  };

  const handleDeleteEntry = async (logIndex: number, dateStr: string) => {
    if (!canEdit) return;
    const ok = await appConfirm(
      `Deseja remover o registro do Diário de Bordo de ${formatDateBR(dateStr)}?`,
      { title: 'Excluir Registro', confirmLabel: 'Excluir', danger: true }
    );
    if (!ok) return;

    const updatedStudents = store.students.map((s) => {
      if (s.id !== student.id) return s;
      const nextLogs = (s.logs || []).filter((_, idx) => idx !== logIndex);
      return { ...s, logs: nextLogs };
    });

    const updatedStore = { ...store, students: updatedStudents };
    const committed = saveStore(updatedStore);
    onUpdateStore(committed);
    appToast('Registro do Diário de Bordo removido.', 'info');
  };

  const renderScaleButtons = (
    label: string,
    icon: React.ReactNode,
    value: number,
    onChange: (val: number) => void,
    scaleDescriptions: string[],
    invertTone = false
  ) => (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[#f2e8d2] flex items-center gap-1.5">
          {icon}
          <span>{label}</span>
        </span>
        <span className="text-[11px] text-[#ab9a86] tabular-nums">
          {value}/5 · {scaleDescriptions[value - 1]}
        </span>
      </div>
      <div className="grid grid-cols-5 gap-1.5">
        {[1, 2, 3, 4, 5].map((num) => {
          const active = value === num;
          let activeStyle = 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]';
          if (active && invertTone) {
            if (num >= 4) activeStyle = 'bg-[#c0261c] text-white border-[#c0261c]';
            else if (num === 3) activeStyle = 'bg-amber-500 text-[#17130a] border-amber-500';
            else activeStyle = 'bg-emerald-500 text-[#0c1a12] border-emerald-500';
          } else if (active) {
            if (num <= 2) activeStyle = 'bg-amber-500 text-[#17130a] border-amber-500';
            else if (num === 5) activeStyle = 'bg-emerald-500 text-[#0c1a12] border-emerald-500';
          }

          return (
            <button
              key={num}
              type="button"
              onClick={() => onChange(num)}
              aria-label={`${label}: ${num} - ${scaleDescriptions[num - 1]}`}
              aria-pressed={active}
              className={`min-h-[44px] rounded-xl border text-sm font-bold tabular-nums transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9ac3c] ${
                active
                  ? activeStyle
                  : 'bg-[#180f0e] border-[#3b1b18] text-[#ab9a86] hover:border-[#d9ac3c]/60 hover:text-[#f2e8d2]'
              }`}
            >
              {num}
            </button>
          );
        })}
      </div>
    </div>
  );

  const visibleHistory = showAllHistory ? diaryEntries : diaryEntries.slice(0, compact ? 3 : 6);

  return (
    <section className={`card-viking ${compact ? 'p-3 sm:p-4 space-y-3' : 'p-4 sm:p-5 space-y-4'}`}>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="space-y-0.5 min-w-0 flex-1">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <BookOpen className="w-4 h-4 text-[#d9ac3c] flex-none" />
            <h3 className="font-cinzel text-sm sm:text-lg font-bold text-[#d9ac3c] truncate">
              Diário de Bordo Pré-Treino
            </h3>
          </div>
          <p className="text-[11px] sm:text-xs text-[#ab9a86] leading-snug">
            {todayEntry ? (
              <span className="tabular-nums">
                Hoje ({formatDateBR(todayEntry.d)}): Sono {todayEntry.sleepQuality ?? '-'}/5 · Estresse{' '}
                {todayEntry.stressLevel ?? '-'}/5 · Disposição {todayEntry.readiness ?? '-'}/5
              </span>
            ) : canEdit ? (
              'Registre sono, estresse e disposição antes de iniciar seu treino.'
            ) : (
              'Observações subjetivas diárias registradas pelo aluno antes dos treinos.'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {recentStats && !compact && (
            <div className="hidden sm:flex items-center gap-2 text-xs text-[#ab9a86] tabular-nums">
              <span>Média ({recentStats.count}d):</span>
              <span className="text-[#f2e8d2] font-semibold">Sono {recentStats.avgSleep}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#f2e8d2] font-semibold">Estresse {recentStats.avgStress}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#d9ac3c] font-semibold">Disposição {recentStats.avgReadiness}</span>
            </div>
          )}

          {compact && (
            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              className="min-h-[38px] px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] sm:text-xs font-semibold text-[#d9ac3c] flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            >
              <span>{isExpanded ? 'Recolher' : todayEntry ? 'Editar' : 'Registrar'}</span>
              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>

      {isExpanded && (
        <div className="space-y-5 pt-2 border-t border-[#3b1b18]">
          {/* Mobile 7-day averages */}
          {recentStats && (
            <div className="sm:hidden flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#ab9a86] tabular-nums">
              <span>Média ({recentStats.count} reg.):</span>
              <span className="text-[#f2e8d2] font-semibold">Sono {recentStats.avgSleep}/5</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#f2e8d2] font-semibold">Estresse {recentStats.avgStress}/5</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#d9ac3c] font-semibold">Disposição {recentStats.avgReadiness}/5</span>
            </div>
          )}

          {/* Student Check-in Form */}
          {canEdit && (
            <form onSubmit={handleSave} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <label htmlFor={`diario-date-${student.id}`} className="text-xs font-semibold text-[#ab9a86]">
                    Data do registro:
                  </label>
                  <input
                    id={`diario-date-${student.id}`}
                    type="date"
                    value={selectedDate}
                    max={todayStr}
                    onChange={(e) => setSelectedDate(e.target.value || todayStr)}
                    className="bg-[#180f0e] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-1.5 text-xs text-[#f2e8d2] focus:outline-none tabular-nums"
                    required
                  />
                </div>

                <div className="text-xs tabular-nums flex items-center gap-1.5">
                  <span className="text-[#ab9a86]">Prontidão:</span>
                  <strong className="text-[#f2e8d2]">{currentScore}/5</strong>
                  <span aria-hidden="true" className="text-[#ab9a86]">·</span>
                  <span className={`font-semibold ${currentSummary.colorClass}`}>
                    {currentSummary.label}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {renderScaleButtons(
                  'Qualidade do Sono',
                  <Moon className="w-3.5 h-3.5 text-[#d9ac3c]" />,
                  sleepQuality,
                  setSleepQuality,
                  SLEEP_LABELS
                )}
                {renderScaleButtons(
                  'Nível de Estresse',
                  <Flame className="w-3.5 h-3.5 text-[#c0261c]" />,
                  stressLevel,
                  setStressLevel,
                  STRESS_LABELS,
                  true
                )}
                {renderScaleButtons(
                  'Disposição para o Treino',
                  <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" />,
                  readiness,
                  setReadiness,
                  READINESS_LABELS
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor={`diario-notes-${student.id}`}
                  className="block text-xs font-semibold text-[#ab9a86]"
                >
                  Observações antes do treino (opcional)
                </label>
                <textarea
                  id={`diario-notes-${student.id}`}
                  rows={2}
                  maxLength={500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex.: Dormi 7h seguidas, leve rigidez na lombar, alimentação em dia e bom foco mental."
                  className="w-full bg-[#180f0e] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2.5 text-sm text-[#f2e8d2] placeholder-[#ab9a86]/50 focus:outline-none resize-y"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[#ab9a86]">
                  {existingForSelectedDate
                    ? `Já existe um registro em ${formatDateBR(selectedDate)} — ao salvar ele será atualizado.`
                    : 'Salvo diretamente no histórico de logs do atleta.'}
                </span>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center gap-1.5 cursor-pointer transition-all shadow-md"
                >
                  <Check className="w-4 h-4" />
                  <span>{existingForSelectedDate ? 'Atualizar Diário' : 'Salvar Diário'}</span>
                </button>
              </div>
            </form>
          )}

          {/* History List */}
          {diaryEntries.length > 0 ? (
            <div className="space-y-2.5 pt-3 border-t border-[#3b1b18]/70">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#ab9a86]">
                  Histórico Subjetivo ({diaryEntries.length})
                </h4>
                {diaryEntries.length > (compact ? 3 : 6) && (
                  <button
                    type="button"
                    onClick={() => setShowAllHistory((prev) => !prev)}
                    className="text-xs font-semibold text-[#d9ac3c] hover:underline cursor-pointer"
                  >
                    {showAllHistory ? 'Mostrar menos' : `Ver todos (${diaryEntries.length})`}
                  </button>
                )}
              </div>

              <div className="divide-y divide-[#3b1b18]/60">
                {visibleHistory.map(({ entry, index }) => {
                  const score = computeReadinessScore(
                    entry.sleepQuality ?? 3,
                    entry.stressLevel ?? 3,
                    entry.readiness ?? 3
                  );
                  const summary = getReadinessSummary(score);

                  return (
                    <div
                      key={`${entry.d}-${index}`}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                          <strong className="text-[#f2e8d2]">{formatDateBR(entry.d)}</strong>
                          <span aria-hidden="true" className="text-[#ab9a86]">·</span>
                          <span className="text-[#ab9a86]">
                            Sono <strong className="text-[#f2e8d2]">{entry.sleepQuality ?? '-'}/5</strong>
                          </span>
                          <span aria-hidden="true" className="text-[#ab9a86]">·</span>
                          <span className="text-[#ab9a86]">
                            Estresse <strong className="text-[#f2e8d2]">{entry.stressLevel ?? '-'}/5</strong>
                          </span>
                          <span aria-hidden="true" className="text-[#ab9a86]">·</span>
                          <span className="text-[#ab9a86]">
                            Disposição <strong className="text-[#f2e8d2]">{entry.readiness ?? '-'}/5</strong>
                          </span>
                          <span aria-hidden="true" className="text-[#ab9a86]">·</span>
                          <span className={`font-semibold ${summary.colorClass}`}>
                            {score}/5
                          </span>
                        </div>
                        {entry.notes && (
                          <p className="text-[#ab9a86] leading-relaxed break-words">
                            {entry.notes}
                          </p>
                        )}
                      </div>

                      {canEdit && (
                        <div className="flex items-center gap-1 flex-none self-end sm:self-center">
                          <button
                            type="button"
                            onClick={() => setSelectedDate(entry.d)}
                            className="p-2 rounded-lg text-[#d9ac3c] hover:bg-[#211312] cursor-pointer"
                            title="Editar este registro"
                            aria-label={`Editar registro de ${formatDateBR(entry.d)}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteEntry(index, entry.d)}
                            className="p-2 rounded-lg text-[#c0261c] hover:bg-[#c0261c]/15 cursor-pointer"
                            title="Excluir registro"
                            aria-label={`Excluir registro de ${formatDateBR(entry.d)}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            !canEdit && (
              <p className="text-xs text-[#ab9a86] py-2">
                Nenhum registro de Diário de Bordo encontrado para este aluno ainda.
              </p>
            )
          )}
        </div>
      )}
    </section>
  );
};
