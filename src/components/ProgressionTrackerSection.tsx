import React, { useMemo, useState } from 'react';
import {
  TrendingUp,
  ArrowUp,
  ArrowDown,
  Minus,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Check,
  Bell,
  Calendar,
  Utensils,
} from 'lucide-react';
import { Student, TeamStore } from '../types';
import { formatDateBR, iso } from '../utils/calc';
import { extractUnifiedExerciseSessions } from '../utils/performance';
import { summarizeNutritionRange, round1 } from '../utils/nutrition';
import { updateStudentInStore } from '../utils/storage';
import { appToast } from './AppDialogHost';

interface ProgressionTrackerSectionProps {
  store: TeamStore;
  onUpdateStore: (newStore: TeamStore) => void;
  onOpenStudentWorkout: (studentId: string, weekIndex?: number, tab?: string) => void;
}

interface ExerciseHistoryPoint {
  dateISO: string;
  weight: number;
  reps: number;
  sets: number;
  notes?: string;
}

interface ExerciseProgressionSummary {
  key: string;
  studentId: string;
  studentName: string;
  exerciseName: string;
  latest: ExerciseHistoryPoint;
  previous: ExerciseHistoryPoint | null;
  deltaKg: number;
  trend: 'up' | 'down' | 'same' | 'new';
  history: ExerciseHistoryPoint[];
}

export const ProgressionTrackerSection: React.FC<ProgressionTrackerSectionProps> = ({
  store,
  onUpdateStore,
  onOpenStudentWorkout,
}) => {
  const [studentFilter, setStudentFilter] = useState<string>('all');
  const [exerciseFilter, setExerciseFilter] = useState<string>('all');
  const [periodFilter, setPeriodFilter] = useState<'7' | '30' | '90' | 'all'>('30');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const [suggestTarget, setSuggestTarget] = useState<ExerciseProgressionSummary | null>(null);
  const [suggestLoadKg, setSuggestLoadKg] = useState<string>('');
  const [suggestReps, setSuggestReps] = useState<string>('');
  const [suggestText, setSuggestText] = useState<string>('');

  const unreadNotifications = useMemo(() => {
    const items: {
      id: string;
      studentId: string;
      studentName: string;
      weekIndex: number;
      tab: string;
      completedAt: string;
      summary?: string;
      readByCoach?: boolean;
    }[] = [];

    (store.students || []).forEach((s) => {
      (s.workoutNotifications || []).forEach((n) => {
        if (!n.readByCoach) {
          items.push({ ...n, studentId: s.id, studentName: s.name });
        }
      });
    });

    items.sort((a, b) => (a.completedAt < b.completedAt ? 1 : -1));
    return items;
  }, [store.students]);

  const { summaries, exerciseOptions } = useMemo(() => {
    const cutoffDate =
      periodFilter === 'all'
        ? ''
        : new Date(Date.now() - Number(periodFilter) * 86400_000).toISOString().slice(0, 10);

    const exNamesSet = new Set<string>();
    const rows: ExerciseProgressionSummary[] = [];

    (store.students || []).forEach((st) => {
      if (studentFilter !== 'all' && st.id !== studentFilter) return;

      const allSessions = extractUnifiedExerciseSessions(st, store.lib || []);
      const grouped = new Map<string, ExerciseHistoryPoint[]>();

      allSessions.forEach((sess) => {
        if (sess.weight <= 0) return;
        exNamesSet.add(sess.liftName);
        if (cutoffDate && sess.dateISO < cutoffDate) return;
        if (exerciseFilter !== 'all' && sess.liftName !== exerciseFilter) return;

        const list = grouped.get(sess.liftName) || [];
        // Merge duplicate same-date points keeping highest weight or latest note
        const sameDate = list.find((item) => item.dateISO === sess.dateISO);
        if (sameDate) {
          if (sess.weight >= sameDate.weight) {
            sameDate.weight = sess.weight;
            sameDate.reps = sess.reps;
            sameDate.sets = sess.sets;
          }
          if (sess.notes) sameDate.notes = sess.notes;
        } else {
          list.push({
            dateISO: sess.dateISO,
            weight: sess.weight,
            reps: sess.reps,
            sets: sess.sets,
            notes: sess.notes,
          });
        }
        grouped.set(sess.liftName, list);
      });

      grouped.forEach((points, exName) => {
        points.sort((a, b) => (a.dateISO < b.dateISO ? 1 : a.dateISO > b.dateISO ? -1 : 0));
        if (points.length === 0) return;
        const latest = points[0];
        const previous = points.length > 1 ? points[1] : null;
        const deltaKg = previous ? Math.round((latest.weight - previous.weight) * 10) / 10 : 0;
        const trend: 'up' | 'down' | 'same' | 'new' = !previous
          ? 'new'
          : deltaKg > 0
          ? 'up'
          : deltaKg < 0
          ? 'down'
          : 'same';

        rows.push({
          key: `${st.id}::${exName}`,
          studentId: st.id,
          studentName: st.name,
          exerciseName: exName,
          latest,
          previous,
          deltaKg,
          trend,
          history: points,
        });
      });
    });

    rows.sort((a, b) => (a.latest.dateISO < b.latest.dateISO ? 1 : -1));
    return {
      summaries: rows,
      exerciseOptions: Array.from(exNamesSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    };
  }, [store.students, store.lib, studentFilter, exerciseFilter, periodFilter]);

  const adherenceByStudentId = useMemo(() => {
    const days = periodFilter === '7' ? 7 : 30;
    const map = new Map<
      string,
      {
        student: Student;
        adherencePct: number;
        loggedDaysCount: number;
        metDaysCount: number;
        totalDays: number;
        avgKcal: number;
        protPerKg: number | null;
      }
    >();
    (store.students || []).forEach((st) => {
      const range = summarizeNutritionRange(st, days);
      const bw = st.bw && st.bw > 0 ? st.bw : 0;
      map.set(st.id, {
        student: st,
        adherencePct: range.adherencePct,
        loggedDaysCount: range.loggedDaysCount,
        metDaysCount: range.metDaysCount,
        totalDays: range.totalDays,
        avgKcal: range.averages.kcal,
        protPerKg: bw > 0 && range.averages.protein > 0 ? round1(range.averages.protein / bw) : null,
      });
    });
    return map;
  }, [store.students, periodFilter]);

  const handleMarkNotificationRead = (studentId: string, notifId: string) => {
    const committed = updateStudentInStore(
      studentId,
      (draft) => {
        draft.workoutNotifications = (draft.workoutNotifications || []).map((n) =>
          n.id === notifId ? { ...n, readByCoach: true } : n
        );
      },
      { immediate: true }
    );
    onUpdateStore(committed);
  };

  const handleOpenSuggestModal = (item: ExerciseProgressionSummary) => {
    const suggestedDefault = Math.round((item.latest.weight + 2) * 10) / 10;
    setSuggestTarget(item);
    setSuggestLoadKg(String(suggestedDefault));
    setSuggestReps(String(item.latest.reps));
    setSuggestText(
      `Subir carga para ${suggestedDefault} kg mantendo ${item.latest.reps} reps com boa execução.`
    );
  };

  const handleSaveSuggestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!suggestTarget) return;

    const cleanText = suggestText.trim();
    const parsedLoad = parseFloat(suggestLoadKg.replace(',', '.'));
    if (!cleanText && (!Number.isFinite(parsedLoad) || parsedLoad <= 0)) {
      appToast('Informe a carga sugerida ou uma orientação para o aluno.', 'error');
      return;
    }

    const todayStr = iso(new Date());
    const committed = updateStudentInStore(
      suggestTarget.studentId,
      (draft) => {
        let updatedAny = false;
        const targetLower = suggestTarget.exerciseName.trim().toLowerCase();

        // Update matching exercises on active/unfinished weeks first, or latest week
        const weeks = draft.weeks || [];
        for (let i = weeks.length - 1; i >= 0; i--) {
          const wk = weeks[i];
          if (wk.fin && updatedAny) continue;
          (wk.ex || []).forEach((ex) => {
            if (ex.n.trim().toLowerCase() === targetLower) {
              ex.progressionSuggestion = {
                text:
                  cleanText ||
                  `Sugestão do treinador: progredir para ${parsedLoad} kg${
                    suggestReps ? ` × ${suggestReps}` : ''
                  }.`,
                ...(Number.isFinite(parsedLoad) && parsedLoad > 0
                  ? { suggestedLoadKg: Math.round(parsedLoad * 10) / 10 }
                  : {}),
                ...(suggestReps.trim() ? { suggestedReps: suggestReps.trim() } : {}),
                date: todayStr,
                coachName: 'Treinador',
                seenByStudent: false,
              };
              if (cleanText) {
                ex.progression = cleanText;
              }
              updatedAny = true;
            }
          });
          if (updatedAny && !wk.fin) break;
        }
      },
      { immediate: true }
    );

    onUpdateStore(committed);
    appToast(
      `Progressão enviada para ${suggestTarget.studentName} (${suggestTarget.exerciseName})!`,
      'success'
    );
    setSuggestTarget(null);
  };

  return (
    <div className="space-y-4">
      {/* Unread Athlete Workout Completion Alerts */}
      {unreadNotifications.length > 0 && (
        <div className="card-viking p-4 sm:p-5 border-[#d9ac3c] bg-gradient-to-r from-[#271709] to-[#150c0c] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-cinzel text-lg sm:text-xl font-bold text-[#d9ac3c] flex items-center gap-2">
              <Bell className="w-5 h-5 text-[#d9ac3c]" />
              <span>Treinos Finalizados pelos Alunos ({unreadNotifications.length})</span>
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {unreadNotifications.slice(0, 6).map((n) => (
              <div
                key={n.id}
                className="p-3.5 rounded-xl bg-[#1a100e] border border-[#d9ac3c]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <strong className="text-base font-bold text-[#f2e8d2] block truncate">
                    {n.studentName} concluiu Treino {n.tab}
                  </strong>
                  <span className="text-sm text-[#ab9a86] block">
                    Semana {n.weekIndex + 1} · {formatDateBR(n.completedAt.slice(0, 10))}
                    {n.summary ? ` · ${n.summary}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      handleMarkNotificationRead(n.studentId, n.id);
                      onOpenStudentWorkout(n.studentId, n.weekIndex, n.tab);
                    }}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#d9ac3c] text-[#17130a] font-bold text-sm hover:brightness-110 cursor-pointer"
                  >
                    Ver Treino
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMarkNotificationRead(n.studentId, n.id)}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] text-sm font-semibold cursor-pointer"
                    title="Marcar notificação como lida"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Coach Load Progression & History Card */}
      <div className="card-viking p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-cinzel text-lg sm:text-xl font-bold text-[#d9ac3c] flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-[#d9ac3c]" />
              <span>Progressão de Cargas & Histórico</span>
            </h3>
            <p className="text-sm text-[#ab9a86] mt-0.5">
              Compare cargas registradas por aluno e envie sugestões de progressão
            </p>
          </div>
          <span className="text-sm font-semibold text-[#d9ac3c] tabular-nums">
            {summaries.length} exercício(s) no período
          </span>
        </div>

        {/* Filters: Student, Exercise, Period */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          <div>
            <label className="block text-xs uppercase tracking-wider font-bold text-[#ab9a86] mb-1">
              Aluno
            </label>
            <select
              value={studentFilter}
              onChange={(e) => setStudentFilter(e.target.value)}
              className="w-full min-h-[48px] px-3 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-base text-[#f2e8d2] focus:outline-none cursor-pointer"
            >
              <option value="all">Todos os alunos</option>
              {(store.students || []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider font-bold text-[#ab9a86] mb-1">
              Exercício
            </label>
            <select
              value={exerciseFilter}
              onChange={(e) => setExerciseFilter(e.target.value)}
              className="w-full min-h-[48px] px-3 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-base text-[#f2e8d2] focus:outline-none cursor-pointer"
            >
              <option value="all">Todos os exercícios</option>
              {exerciseOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider font-bold text-[#ab9a86] mb-1">
              Período
            </label>
            <select
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value as '7' | '30' | '90' | 'all')}
              className="w-full min-h-[48px] px-3 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-base text-[#f2e8d2] focus:outline-none cursor-pointer"
            >
              <option value="7">Últimos 7 dias</option>
              <option value="30">Últimos 30 dias</option>
              <option value="90">Últimos 90 dias</option>
              <option value="all">Todo o histórico</option>
            </select>
          </div>
        </div>

        {/* Diet Adherence vs Load Correlation Strip */}
        {(store.students || []).length > 0 && (
          <div className="p-3.5 rounded-xl bg-[#180f0e] border border-[#3b1b18] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#d9ac3c] inline-flex items-center gap-1.5">
                <Utensils className="w-3.5 h-3.5" />
                <span>
                  Adesão à Dieta junto com Cargas ({periodFilter === '7' ? '7d' : '30d'})
                </span>
              </span>
              <span className="text-xs text-[#ab9a86]">
                Acompanhe consistência nutricional junto da evolução de força
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {Array.from(adherenceByStudentId.values())
                .filter((row) => studentFilter === 'all' || row.student.id === studentFilter)
                .map((row) => (
                  <div
                    key={row.student.id}
                    className="px-3 py-2 rounded-lg bg-[#120a09] border border-[#3b1b18] text-xs tabular-nums flex items-center gap-2"
                  >
                    <strong className="text-[#f2e8d2]">{row.student.name}:</strong>
                    <span
                      className={`font-bold ${
                        row.adherencePct >= 75
                          ? 'text-emerald-400'
                          : row.adherencePct >= 45
                          ? 'text-[#d9ac3c]'
                          : 'text-[#ab9a86]'
                      }`}
                    >
                      {row.adherencePct}% adesão
                    </span>
                    <span className="text-[#ab9a86]">
                      ({row.loggedDaysCount}/{row.totalDays}d reg.
                      {row.avgKcal > 0 ? ` · ${row.avgKcal} kcal/d` : ''}
                      {row.protPerKg ? ` · ${row.protPerKg}g/kg P` : ''})
                    </span>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* Exercise Progression List */}
        {summaries.length > 0 ? (
          <div className="space-y-2.5">
            {summaries.slice(0, 24).map((item) => {
              const isExpanded = expandedKey === item.key;
              const dietInfo = adherenceByStudentId.get(item.studentId);
              return (
                <div
                  key={item.key}
                  className="rounded-xl bg-[#180f0e] border border-[#3b1b18] overflow-hidden"
                >
                  <div className="p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-lg sm:text-xl font-bold text-[#f2e8d2]">
                          {item.exerciseName}
                        </strong>
                        <span className="text-sm text-[#d9ac3c] font-semibold">
                          · {item.studentName}
                        </span>
                        {dietInfo && dietInfo.loggedDaysCount > 0 && (
                          <span className="px-2 py-0.5 rounded-md bg-[#11241a] border border-emerald-500/40 text-xs font-bold text-emerald-300 tabular-nums inline-flex items-center gap-1">
                            <Utensils className="w-3 h-3" />
                            <span>
                              Dieta {dietInfo.adherencePct}% · {dietInfo.avgKcal} kcal/d
                            </span>
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base tabular-nums">
                        <span className="text-[#f2e8d2] font-bold text-lg">
                          Última: {item.latest.weight} kg
                        </span>
                        <span className="text-[#ab9a86]">
                          {item.latest.sets}×{item.latest.reps} reps
                        </span>
                        <span className="text-sm text-[#ab9a86] inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-[#d9ac3c]" />
                          {formatDateBR(item.latest.dateISO)}
                        </span>
                        {item.trend === 'up' && (
                          <span className="inline-flex items-center gap-1 text-sm font-bold text-[#34d399]">
                            <ArrowUp className="w-4 h-4" /> +{item.deltaKg} kg vs anterior (
                            {item.previous?.weight} kg)
                          </span>
                        )}
                        {item.trend === 'down' && (
                          <span className="inline-flex items-center gap-1 text-sm font-bold text-[#f87171]">
                            <ArrowDown className="w-4 h-4" /> {item.deltaKg} kg vs anterior (
                            {item.previous?.weight} kg)
                          </span>
                        )}
                        {item.trend === 'same' && (
                          <span className="inline-flex items-center gap-1 text-sm font-bold text-[#d9ac3c]">
                            <Minus className="w-4 h-4" /> = Mantida ({item.previous?.weight} kg)
                          </span>
                        )}
                        {item.trend === 'new' && (
                          <span className="text-sm font-semibold text-[#ab9a86]">
                            Primeiro registro
                          </span>
                        )}
                      </div>

                      {item.latest.notes && (
                        <p className="text-sm text-[#efe6d2]/85 italic">
                          Obs.: "{item.latest.notes}"
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenSuggestModal(item)}
                        className="min-h-[48px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm inline-flex items-center gap-1.5 hover:brightness-110 cursor-pointer"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>Sugerir progressão</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setExpandedKey(isExpanded ? null : item.key)}
                        className="min-h-[48px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] text-sm font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>Histórico ({item.history.length})</span>
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="px-4 pb-4 pt-2 border-t border-[#3b1b18] bg-[#120a09] space-y-2">
                      {item.history.map((pt, hIdx) => (
                        <div
                          key={`${pt.dateISO}-${hIdx}`}
                          className="flex flex-wrap items-center justify-between gap-2 py-2 px-3 rounded-lg bg-[#1a100e] border border-[#3b1b18]/70 text-sm tabular-nums"
                        >
                          <div className="flex items-center gap-3">
                            <span className="text-[#ab9a86] font-medium">
                              {formatDateBR(pt.dateISO)}
                            </span>
                            <strong className="text-base text-[#d9ac3c] font-bold">
                              {pt.weight} kg
                            </strong>
                            <span className="text-[#f2e8d2]">
                              {pt.sets}×{pt.reps} reps
                            </span>
                          </div>
                          {pt.notes && (
                            <span className="text-sm text-[#ab9a86] italic">"{pt.notes}"</span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-6 text-center text-base text-[#ab9a86] bg-[#150c0c] rounded-xl border border-[#3b1b18]">
            Nenhum registro de carga encontrado para os filtros selecionados.
          </div>
        )}
      </div>

      {/* Inline Progression Suggestion Modal */}
      {suggestTarget && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setSuggestTarget(null);
          }}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <form
            onSubmit={handleSaveSuggestion}
            className="bg-[#150c0c] border-t sm:border border-[#d9ac3c] rounded-t-2xl sm:rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl"
          >
            <div>
              <h3 className="font-cinzel text-xl font-bold text-[#d9ac3c]">
                Sugerir Progressão
              </h3>
              <p className="text-sm text-[#ab9a86] mt-0.5">
                {suggestTarget.studentName} · {suggestTarget.exerciseName} (Atual:{' '}
                {suggestTarget.latest.weight} kg)
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-semibold text-[#f2e8d2] mb-1">
                  Nova Carga (kg)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={suggestLoadKg}
                  onChange={(e) => setSuggestLoadKg(e.target.value)}
                  placeholder="Ex: 22.5"
                  className="w-full min-h-[48px] px-3 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-base font-bold text-[#f2e8d2] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-[#f2e8d2] mb-1">
                  Reps Sugeridas
                </label>
                <input
                  type="text"
                  value={suggestReps}
                  onChange={(e) => setSuggestReps(e.target.value)}
                  placeholder="Ex: 10-12"
                  className="w-full min-h-[48px] px-3 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-base font-bold text-[#f2e8d2] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#f2e8d2] mb-1">
                Orientação para o aluno
              </label>
              <textarea
                rows={3}
                value={suggestText}
                onChange={(e) => setSuggestText(e.target.value)}
                placeholder="Ex: Aumente +2 kg mantendo execução controlada."
                className="w-full px-3 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-base text-[#f2e8d2] focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSuggestTarget(null)}
                className="min-h-[48px] px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-sm font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[48px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Enviar ao Aluno</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
