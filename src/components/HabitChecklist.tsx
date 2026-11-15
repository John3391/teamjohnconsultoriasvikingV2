import React, { useMemo, useState } from 'react';
import { DailyHabitEntry, HabitCategory, HabitPillar, Student, TeamStore } from '../types';
import { formatDateBR, iso, uid } from '../utils/calc';
import { DEFAULT_HABIT_PILLARS, saveStore } from '../utils/storage';
import { appConfirm, appToast } from './AppDialogHost';
import {
  Check,
  CheckSquare,
  Plus,
  RotateCcw,
  Settings2,
  Trash2,
} from 'lucide-react';

interface HabitChecklistProps {
  store: TeamStore;
  student: Student;
  onUpdateStore: (newStore: TeamStore) => void;
  canEdit?: boolean;
  canManagePillars?: boolean;
}

const CATEGORY_LABELS: Record<HabitCategory, string> = {
  sono: 'Sono',
  hidratacao: 'Hidratação',
  nutricao: 'Nutrição',
  movimento: 'Movimento',
  recuperacao: 'Recuperação',
};

const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const shiftIsoDate = (baseIso: string, deltaDays: number): string => {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  return iso(dt);
};

export const HabitChecklist: React.FC<HabitChecklistProps> = ({
  store,
  student,
  onUpdateStore,
  canEdit = true,
  canManagePillars = true,
}) => {
  const todayStr = iso(new Date());
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [isManaging, setIsManaging] = useState<boolean>(false);
  const [newLabel, setNewLabel] = useState<string>('');
  const [newTarget, setNewTarget] = useState<string>('');
  const [newCategory, setNewCategory] = useState<HabitCategory>('nutricao');

  const allPillars = useMemo<HabitPillar[]>(() => {
    if (Array.isArray(student.habitPillars) && student.habitPillars.length > 0) {
      return student.habitPillars;
    }
    return DEFAULT_HABIT_PILLARS;
  }, [student.habitPillars]);

  const activePillars = useMemo(
    () => allPillars.filter((p) => p.active !== false),
    [allPillars]
  );

  const habitLogs = useMemo<DailyHabitEntry[]>(
    () => (Array.isArray(student.habitLogs) ? student.habitLogs : []),
    [student.habitLogs]
  );

  const logByDate = useMemo(() => {
    const map = new Map<string, Set<string>>();
    habitLogs.forEach((entry) => {
      if (entry?.d) {
        map.set(entry.d, new Set(Array.isArray(entry.completedIds) ? entry.completedIds : []));
      }
    });
    return map;
  }, [habitLogs]);

  const last7Days = useMemo(() => {
    return Array.from({ length: 7 }, (_, idx) => {
      const dateStr = shiftIsoDate(todayStr, idx - 6);
      const [y, m, d] = dateStr.split('-').map(Number);
      const dt = new Date(y, (m || 1) - 1, d || 1);
      const doneSet = logByDate.get(dateStr) || new Set<string>();
      const doneCount = activePillars.filter((p) => doneSet.has(p.id)).length;
      const total = activePillars.length;
      const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;
      return {
        dateStr,
        weekday: WEEKDAY_SHORT[dt.getDay()],
        dayNum: String(d).padStart(2, '0'),
        isToday: dateStr === todayStr,
        doneCount,
        total,
        pct,
      };
    });
  }, [todayStr, logByDate, activePillars]);

  const selectedDoneSet = useMemo(
    () => logByDate.get(selectedDate) || new Set<string>(),
    [logByDate, selectedDate]
  );

  const selectedDoneCount = useMemo(
    () => activePillars.filter((p) => selectedDoneSet.has(p.id)).length,
    [activePillars, selectedDoneSet]
  );

  const selectedPct =
    activePillars.length > 0
      ? Math.round((selectedDoneCount / activePillars.length) * 100)
      : 0;

  const adherence7dPct = useMemo(() => {
    if (activePillars.length === 0) return 0;
    const totalPossible = activePillars.length * 7;
    const totalDone = last7Days.reduce((acc, day) => acc + day.doneCount, 0);
    return Math.round((totalDone / totalPossible) * 100);
  }, [activePillars.length, last7Days]);

  const streakDays = useMemo(() => {
    if (activePillars.length === 0) return 0;
    let streak = 0;
    const todayDone = activePillars.filter((p) => (logByDate.get(todayStr) || new Set()).has(p.id)).length;
    const startOffset = todayDone / activePillars.length >= 0.8 ? 0 : -1;

    for (let offset = startOffset; offset >= -60; offset--) {
      const dStr = shiftIsoDate(todayStr, offset);
      const doneSet = logByDate.get(dStr);
      if (!doneSet) break;
      const doneCount = activePillars.filter((p) => doneSet.has(p.id)).length;
      if (doneCount / activePillars.length >= 0.8) {
        streak++;
      } else {
        break;
      }
    }
    return streak;
  }, [activePillars, logByDate, todayStr]);

  const pillarWeeklyCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    allPillars.forEach((p) => {
      let n = 0;
      last7Days.forEach((day) => {
        if (logByDate.get(day.dateStr)?.has(p.id)) n++;
      });
      counts[p.id] = n;
    });
    return counts;
  }, [allPillars, last7Days, logByDate]);

  const persistStudentPatch = (updater: (st: Student) => Student) => {
    const updatedStudents = store.students.map((s) =>
      s.id === student.id ? updater(s) : s
    );
    const updatedStore: TeamStore = { ...store, students: updatedStudents };
    saveStore(updatedStore);
    onUpdateStore(updatedStore);
  };

  const handleToggleHabit = (pillarId: string) => {
    if (!canEdit) return;
    let completedAllNow = false;

    persistStudentPatch((st) => {
      const currentPillars =
        Array.isArray(st.habitPillars) && st.habitPillars.length > 0
          ? st.habitPillars
          : DEFAULT_HABIT_PILLARS.map((p) => ({ ...p }));
      const activeIds = new Set(
        currentPillars.filter((p) => p.active !== false).map((p) => p.id)
      );

      const nextLogs = [...(st.habitLogs || [])];
      const existingIdx = nextLogs.findIndex((entry) => entry.d === selectedDate);
      const prevIds = existingIdx >= 0 ? [...(nextLogs[existingIdx].completedIds || [])] : [];
      const exists = prevIds.includes(pillarId);
      const nextIds = exists
        ? prevIds.filter((id) => id !== pillarId)
        : [...prevIds, pillarId];

      const activeDoneCount = nextIds.filter((id) => activeIds.has(id)).length;
      if (!exists && activeIds.size > 0 && activeDoneCount >= activeIds.size) {
        completedAllNow = true;
      }

      const entryPayload: DailyHabitEntry = {
        d: selectedDate,
        completedIds: nextIds,
        updatedAt: new Date().toISOString(),
      };

      if (existingIdx >= 0) {
        nextLogs[existingIdx] = entryPayload;
      } else {
        nextLogs.push(entryPayload);
      }

      nextLogs.sort((a, b) => a.d.localeCompare(b.d));

      return {
        ...st,
        habitPillars: currentPillars,
        habitLogs: nextLogs.slice(-90),
      };
    });

    if (completedAllNow) {
      appToast(
        selectedDate === todayStr
          ? 'Todos os pilares de hoje concluídos!'
          : `100% dos hábitos registrados em ${formatDateBR(selectedDate)}.`,
        'success'
      );
    }
  };

  const handleToggleAllForSelectedDate = () => {
    if (!canEdit || activePillars.length === 0) return;
    const shouldClear = selectedDoneCount === activePillars.length;

    persistStudentPatch((st) => {
      const currentPillars =
        Array.isArray(st.habitPillars) && st.habitPillars.length > 0
          ? st.habitPillars
          : DEFAULT_HABIT_PILLARS.map((p) => ({ ...p }));
      const activeIds = currentPillars
        .filter((p) => p.active !== false)
        .map((p) => p.id);

      const nextLogs = [...(st.habitLogs || [])];
      const existingIdx = nextLogs.findIndex((entry) => entry.d === selectedDate);
      const entryPayload: DailyHabitEntry = {
        d: selectedDate,
        completedIds: shouldClear ? [] : activeIds,
        updatedAt: new Date().toISOString(),
      };

      if (existingIdx >= 0) {
        nextLogs[existingIdx] = entryPayload;
      } else {
        nextLogs.push(entryPayload);
      }
      nextLogs.sort((a, b) => a.d.localeCompare(b.d));

      return {
        ...st,
        habitPillars: currentPillars,
        habitLogs: nextLogs.slice(-90),
      };
    });
  };

  const handleAddPillar = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManagePillars) return;
    const cleanLabel = newLabel.trim();
    if (!cleanLabel) {
      appToast('Informe o nome do hábito ou pilar.', 'error');
      return;
    }

    const created: HabitPillar = {
      id: `hab_${uid()}`,
      label: cleanLabel,
      ...(newTarget.trim() ? { target: newTarget.trim() } : {}),
      category: newCategory,
      active: true,
    };

    persistStudentPatch((st) => {
      const base =
        Array.isArray(st.habitPillars) && st.habitPillars.length > 0
          ? st.habitPillars
          : DEFAULT_HABIT_PILLARS.map((p) => ({ ...p }));
      return {
        ...st,
        habitPillars: [...base, created],
      };
    });

    setNewLabel('');
    setNewTarget('');
    appToast(`Pilar "${cleanLabel}" adicionado ao checklist.`, 'success');
  };

  const handleTogglePillarActive = (pillarId: string) => {
    if (!canManagePillars) return;
    persistStudentPatch((st) => {
      const base =
        Array.isArray(st.habitPillars) && st.habitPillars.length > 0
          ? st.habitPillars
          : DEFAULT_HABIT_PILLARS.map((p) => ({ ...p }));
      return {
        ...st,
        habitPillars: base.map((p) =>
          p.id === pillarId ? { ...p, active: p.active === false } : p
        ),
      };
    });
  };

  const handleDeletePillar = async (pillar: HabitPillar) => {
    if (!canManagePillars) return;
    const ok = await appConfirm(
      `Remover o pilar "${pillar.label}" do checklist diário?`,
      { title: 'Remover Pilar', confirmLabel: 'Remover', danger: true }
    );
    if (!ok) return;

    persistStudentPatch((st) => {
      const base =
        Array.isArray(st.habitPillars) && st.habitPillars.length > 0
          ? st.habitPillars
          : DEFAULT_HABIT_PILLARS.map((p) => ({ ...p }));
      return {
        ...st,
        habitPillars: base.filter((p) => p.id !== pillar.id),
      };
    });
    appToast('Pilar removido do checklist.', 'info');
  };

  const handleRestoreDefaults = async () => {
    if (!canManagePillars) return;
    const ok = await appConfirm(
      'Restaurar os 5 pilares padrão da consultoria (Sono, Hidratação, Vegetais, Proteína e Passos/Mobilidade)? Seus registros de dias anteriores serão mantidos.',
      { title: 'Restaurar Pilares Padrão', confirmLabel: 'Restaurar' }
    );
    if (!ok) return;

    persistStudentPatch((st) => ({
      ...st,
      habitPillars: DEFAULT_HABIT_PILLARS.map((p) => ({ ...p })),
    }));
    appToast('Pilares padrão restaurados.', 'success');
  };

  return (
    <section className="card-viking p-4 sm:p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <CheckSquare className="w-4 h-4 text-[#d9ac3c] flex-none" />
            <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c]">
              Checklist Diário de Hábitos
            </h3>
          </div>
          <p className="text-xs text-[#ab9a86] tabular-nums">
            <span>
              {selectedDate === todayStr ? 'Hoje' : formatDateBR(selectedDate)}:{' '}
              <strong className="text-[#f2e8d2]">
                {selectedDoneCount}/{activePillars.length} pilares ({selectedPct}%)
              </strong>
            </span>
            <span aria-hidden="true"> · </span>
            <span>
              Adesão 7d: <strong className="text-[#d9ac3c]">{adherence7dPct}%</strong>
            </span>
            <span aria-hidden="true"> · </span>
            <span>
              Sequência:{' '}
              <strong className="text-[#f2e8d2]">
                {streakDays} {streakDays === 1 ? 'dia' : 'dias'}
              </strong>
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && activePillars.length > 0 && !isManaging && (
            <button
              type="button"
              onClick={handleToggleAllForSelectedDate}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] transition-colors cursor-pointer"
            >
              {selectedDoneCount === activePillars.length ? 'Desmarcar dia' : 'Concluir dia'}
            </button>
          )}
          {canManagePillars && (
            <button
              type="button"
              onClick={() => setIsManaging((prev) => !prev)}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                isManaging
                  ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                  : 'bg-[#211312] text-[#d9ac3c] border-[#3b1b18] hover:border-[#d9ac3c]'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>{isManaging ? 'Concluir Edição' : 'Personalizar Pilares'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Daily Progress Bar */}
      <div className="w-full h-2 rounded-full bg-[#211312] overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-[#c0261c] to-[#d9ac3c] transition-all duration-300"
          style={{ width: `${selectedPct}%` }}
        />
      </div>

      {/* Interactive 7-Day Adherence Strip */}
      <div className="grid grid-cols-7 gap-1.5">
        {last7Days.map((day) => {
          const isSelected = day.dateStr === selectedDate;
          const isComplete = day.total > 0 && day.doneCount === day.total;
          const isPartial = day.doneCount > 0 && day.doneCount < day.total;
          return (
            <button
              key={day.dateStr}
              type="button"
              onClick={() => setSelectedDate(day.dateStr)}
              aria-pressed={isSelected}
              title={`${formatDateBR(day.dateStr)}: ${day.doneCount}/${day.total} pilares (${day.pct}%)`}
              className={`min-h-[54px] rounded-xl border px-1 py-1.5 flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9ac3c] ${
                isSelected
                  ? 'bg-[#2a2008] border-[#d9ac3c] text-[#f2e8d2]'
                  : isComplete
                  ? 'bg-[#182218] border-emerald-500/40 text-[#f2e8d2] hover:border-[#d9ac3c]/70'
                  : 'bg-[#180f0e] border-[#3b1b18] text-[#ab9a86] hover:border-[#d9ac3c]/60 hover:text-[#f2e8d2]'
              }`}
            >
              <span className="text-[10px] font-semibold leading-none">
                {day.isToday ? 'Hoje' : day.weekday}
              </span>
              <span className="text-xs font-bold leading-tight">{day.dayNum}</span>
              <span
                className={`text-[10px] font-semibold leading-none ${
                  isComplete
                    ? 'text-emerald-400'
                    : isPartial
                    ? 'text-[#d9ac3c]'
                    : 'text-[#ab9a86]/70'
                }`}
              >
                {day.doneCount}/{day.total}
              </span>
            </button>
          );
        })}
      </div>

      {/* Manage Pillars Panel */}
      {isManaging && canManagePillars ? (
        <div className="space-y-4 pt-2 border-t border-[#3b1b18]">
          <form onSubmit={handleAddPillar} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label
                  htmlFor={`habit-label-${student.id}`}
                  className="block text-xs font-semibold text-[#ab9a86]"
                >
                  Novo pilar / hábito
                </label>
                <input
                  id={`habit-label-${student.id}`}
                  type="text"
                  maxLength={60}
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="Ex.: Creatina 5g diária"
                  className="w-full min-h-[40px] bg-[#180f0e] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] placeholder-[#ab9a86]/50 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`habit-target-${student.id}`}
                  className="block text-xs font-semibold text-[#ab9a86]"
                >
                  Meta sugerida (opcional)
                </label>
                <input
                  id={`habit-target-${student.id}`}
                  type="text"
                  maxLength={50}
                  value={newTarget}
                  onChange={(e) => setNewTarget(e.target.value)}
                  placeholder="Ex.: Após o almoço"
                  className="w-full min-h-[40px] bg-[#180f0e] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] placeholder-[#ab9a86]/50 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`habit-category-${student.id}`}
                  className="block text-xs font-semibold text-[#ab9a86]"
                >
                  Categoria
                </label>
                <div className="flex gap-2">
                  <select
                    id={`habit-category-${student.id}`}
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as HabitCategory)}
                    className="flex-1 min-h-[40px] bg-[#180f0e] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none"
                  >
                    {(Object.keys(CATEGORY_LABELS) as HabitCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs flex items-center gap-1 hover:brightness-110 cursor-pointer flex-none"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar</span>
                  </button>
                </div>
              </div>
            </div>
          </form>

          <div className="divide-y divide-[#3b1b18]/60">
            {allPillars.map((pillar) => {
              const isActive = pillar.active !== false;
              return (
                <div
                  key={pillar.id}
                  className="py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <span
                      className={`font-semibold block truncate ${
                        isActive ? 'text-[#f2e8d2]' : 'text-[#ab9a86] line-through'
                      }`}
                    >
                      {pillar.label}
                    </span>
                    <span className="text-[11px] text-[#ab9a86] tabular-nums">
                      {CATEGORY_LABELS[pillar.category] || 'Geral'}
                      {pillar.target ? ` · ${pillar.target}` : ''}
                      {` · ${pillarWeeklyCounts[pillar.id] ?? 0}/7 dias`}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-none">
                    <button
                      type="button"
                      onClick={() => handleTogglePillarActive(pillar.id)}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-[#211312] border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c]'
                          : 'bg-[#180f0e] border-[#3b1b18] text-[#ab9a86] hover:text-[#d9ac3c]'
                      }`}
                    >
                      {isActive ? 'Ativo' : 'Pausado'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePillar(pillar)}
                      className="min-h-[34px] p-2 rounded-lg text-[#c0261c] hover:bg-[#c0261c]/15 cursor-pointer"
                      title="Remover pilar"
                      aria-label={`Remover pilar ${pillar.label}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={handleRestoreDefaults}
              className="text-xs font-semibold text-[#ab9a86] hover:text-[#d9ac3c] flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restaurar pilares padrão</span>
            </button>
          </div>
        </div>
      ) : activePillars.length === 0 ? (
        <div className="py-4 text-center text-xs text-[#ab9a86] space-y-2 border-t border-[#3b1b18]">
          <p>Nenhum pilar ativo no checklist.</p>
          {canManagePillars && (
            <button
              type="button"
              onClick={() => setIsManaging(true)}
              className="text-xs font-semibold text-[#d9ac3c] hover:underline cursor-pointer"
            >
              Configurar pilares diários
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-[#3b1b18]/60 border-t border-[#3b1b18]">
          {activePillars.map((pillar) => {
            const checked = selectedDoneSet.has(pillar.id);
            const weekCount = pillarWeeklyCounts[pillar.id] ?? 0;

            return (
              <div
                key={pillar.id}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() => handleToggleHabit(pillar.id)}
                  aria-pressed={checked}
                  className={`flex-1 min-h-[44px] flex items-center gap-3 text-left rounded-xl px-2 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9ac3c] ${
                    canEdit
                      ? 'cursor-pointer hover:bg-[#211312]/70'
                      : 'cursor-default'
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-lg border flex items-center justify-center flex-none transition-colors ${
                      checked
                        ? 'bg-[#d9ac3c] border-[#d9ac3c] text-[#17130a]'
                        : 'bg-[#180f0e] border-[#3b1b18] text-transparent'
                    }`}
                  >
                    <Check className="w-4 h-4 stroke-[2.75]" />
                  </span>

                  <div className="min-w-0 flex-1">
                    <span
                      className={`text-sm font-semibold block leading-snug transition-colors ${
                        checked ? 'text-[#d9ac3c]' : 'text-[#f2e8d2]'
                      }`}
                    >
                      {pillar.label}
                    </span>
                    <span className="text-xs text-[#ab9a86] block leading-snug">
                      {CATEGORY_LABELS[pillar.category] || 'Pilar'}
                      {pillar.target ? ` · Meta: ${pillar.target}` : ''}
                    </span>
                  </div>
                </button>

                <span
                  className={`text-xs font-semibold tabular-nums flex-none pr-1 ${
                    weekCount >= 6
                      ? 'text-emerald-400'
                      : weekCount >= 4
                      ? 'text-[#d9ac3c]'
                      : 'text-[#ab9a86]'
                  }`}
                >
                  {weekCount}/7d
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
