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
  CloudCheck,
  CloudUpload,
  AlertTriangle,
  ShieldAlert,
  Send,
  Eye,
  Clock,
  SlidersHorizontal,
  ArrowUpRight,
} from 'lucide-react';
import { ProgressionIdeaCategory, Student, TeamStore } from '../types';
import {
  formatDateBR,
  iso,
  parseExercisePrescription,
  uid,
} from '../utils/calc';
import { extractUnifiedExerciseSessions } from '../utils/performance';
import { summarizeNutritionRange, round1 } from '../utils/nutrition';
import {
  markStudentLoadChangesSeen,
  updateStudentInStore,
} from '../utils/storage';
import {
  analyzeStudentBlockFatigue,
  collectCloudLoadChanges,
  collectSentProgressionSuggestions,
  generateProgressionIdeasForStudent,
  PROGRESSION_CATEGORY_META,
  type BlockFatigueReport,
  type ProgressionIdea,
} from '../utils/fatigueAndProgression';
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

interface SuggestModalTarget {
  studentId: string;
  studentName: string;
  exerciseName: string;
  currentLoadKg: number;
  currentSets: number;
  currentReps: number;
  weekIndex?: number;
  exerciseIndex?: number;
  isPercentLift?: boolean;
}

type MonitorTab = 'ideias' | 'cargas_nuvem' | 'enviadas' | 'historico';

const CATEGORY_ORDER: ProgressionIdeaCategory[] = [
  'increase_load',
  'increase_reps',
  'increase_sets',
  'technique_density',
  'deload_reduce',
];

export const ProgressionTrackerSection: React.FC<ProgressionTrackerSectionProps> = ({
  store,
  onUpdateStore,
  onOpenStudentWorkout,
}) => {
  const [activeTab, setActiveTab] = useState<MonitorTab>('ideias');
  const [studentFilter, setStudentFilter] = useState<string>('all');
  const [exerciseFilter, setExerciseFilter] = useState<string>('all');
  const [periodFilter, setPeriodFilter] = useState<'7' | '30' | '90' | 'all'>('30');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ProgressionIdeaCategory>('all');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const [suggestTarget, setSuggestTarget] = useState<SuggestModalTarget | null>(null);
  const [suggestCategory, setSuggestCategory] = useState<ProgressionIdeaCategory>('increase_load');
  const [suggestLoadKg, setSuggestLoadKg] = useState<string>('');
  const [suggestSets, setSuggestSets] = useState<string>('');
  const [suggestReps, setSuggestReps] = useState<string>('');
  const [suggestText, setSuggestText] = useState<string>('');
  const [alsoApplyToPrescription, setAlsoApplyToPrescription] = useState<boolean>(false);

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

  const cutoffDate = useMemo(
    () =>
      periodFilter === 'all'
        ? ''
        : iso(new Date(Date.now() - Number(periodFilter) * 86400_000)),
    [periodFilter]
  );

  // 1. Block Fatigue Alerts across team
  const teamFatigueBlocks = useMemo(() => {
    const list: Array<{
      studentId: string;
      studentName: string;
      studentMod: string;
      block: BlockFatigueReport;
    }> = [];
    (store.students || []).forEach((st) => {
      if (studentFilter !== 'all' && st.id !== studentFilter) return;
      const overview = analyzeStudentBlockFatigue(st, store.lib || []);
      overview.blocks.forEach((blk) => {
        if (blk.level !== 'ok') {
          list.push({
            studentId: st.id,
            studentName: st.name,
            studentMod: st.mod,
            block: blk,
          });
        }
      });
    });
    list.sort((a, b) => b.block.score - a.block.score);
    return list;
  }, [store.students, store.lib, studentFilter]);

  // 2. Smart Progression Ideas across team
  const allProgressionIdeas = useMemo(() => {
    const list: ProgressionIdea[] = [];
    (store.students || []).forEach((st) => {
      if (studentFilter !== 'all' && st.id !== studentFilter) return;
      const studentIdeas = generateProgressionIdeasForStudent(st, store.lib || []);
      studentIdeas.forEach((idea) => {
        if (exerciseFilter !== 'all' && idea.exerciseName !== exerciseFilter) return;
        list.push(idea);
      });
    });
    const priorityRank = { alta: 0, media: 1, baixa: 2 };
    list.sort((a, b) => {
      if (priorityRank[a.priority] !== priorityRank[b.priority]) {
        return priorityRank[a.priority] - priorityRank[b.priority];
      }
      return a.lastUpdatedISO < b.lastUpdatedISO ? 1 : -1;
    });
    return list;
  }, [store.students, store.lib, studentFilter, exerciseFilter]);

  const filteredIdeas = useMemo(() => {
    if (categoryFilter === 'all') return allProgressionIdeas;
    return allProgressionIdeas.filter((i) => i.category === categoryFilter);
  }, [allProgressionIdeas, categoryFilter]);

  const ideaCountsByCategory = useMemo(() => {
    const counts: Record<ProgressionIdeaCategory, number> = {
      increase_load: 0,
      increase_reps: 0,
      increase_sets: 0,
      technique_density: 0,
      deload_reduce: 0,
    };
    allProgressionIdeas.forEach((i) => {
      counts[i.category] += 1;
    });
    return counts;
  }, [allProgressionIdeas]);

  // 3. Student Cloud-Saved Load Changes
  const cloudLoadChanges = useMemo(() => {
    return collectCloudLoadChanges(store.students || []).filter((item) => {
      if (studentFilter !== 'all' && item.studentId !== studentFilter) return false;
      if (exerciseFilter !== 'all' && item.exerciseName !== exerciseFilter) return false;
      if (cutoffDate && item.updatedAt.slice(0, 10) < cutoffDate) return false;
      return true;
    });
  }, [store.students, studentFilter, exerciseFilter, cutoffDate]);

  const unreadCloudLoadChangesCount = useMemo(
    () => cloudLoadChanges.filter((c) => !c.seenByCoach).length,
    [cloudLoadChanges]
  );

  // 4. Sent Progression Suggestions Monitor
  const sentSuggestions = useMemo(() => {
    return collectSentProgressionSuggestions(store.students || []).filter((item) => {
      if (studentFilter !== 'all' && item.studentId !== studentFilter) return false;
      if (exerciseFilter !== 'all' && item.exerciseName !== exerciseFilter) return false;
      return true;
    });
  }, [store.students, studentFilter, exerciseFilter]);

  const appliedSuggestionsCount = useMemo(
    () => sentSuggestions.filter((s) => s.status === 'aplicada').length,
    [sentSuggestions]
  );

  // 5. Historical Load Progression & Exercise Options
  const { summaries, exerciseOptions } = useMemo(() => {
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

    // Also include exercise names from ideas & cloud load changes in the filter dropdown
    allProgressionIdeas.forEach((i) => exNamesSet.add(i.exerciseName));
    cloudLoadChanges.forEach((c) => exNamesSet.add(c.exerciseName));

    rows.sort((a, b) => (a.latest.dateISO < b.latest.dateISO ? 1 : -1));
    return {
      summaries: rows,
      exerciseOptions: Array.from(exNamesSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    };
  }, [
    store.students,
    store.lib,
    studentFilter,
    exerciseFilter,
    cutoffDate,
    allProgressionIdeas,
    cloudLoadChanges,
  ]);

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
        protPerKg:
          bw > 0 && range.averages.protein > 0 ? round1(range.averages.protein / bw) : null,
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

  const handleMarkLoadChangeReviewed = (studentId: string, entryId?: string) => {
    const committed = markStudentLoadChangesSeen(studentId, entryId ? [entryId] : undefined);
    onUpdateStore(committed);
  };

  const handleMarkAllLoadChangesReviewed = () => {
    const uniqueStudentIds = Array.from(
      new Set(cloudLoadChanges.filter((c) => !c.seenByCoach).map((c) => c.studentId))
    );
    let latestStore = store;
    uniqueStudentIds.forEach((sid) => {
      latestStore = markStudentLoadChangesSeen(sid);
    });
    onUpdateStore(latestStore);
    appToast('Todas as alterações de cargas foram marcadas como revisadas.', 'success');
  };

  const commitProgressionSuggestion = (params: {
    studentId: string;
    studentName: string;
    exerciseName: string;
    weekIndex?: number;
    exerciseIndex?: number;
    isPercentLift?: boolean;
    category: ProgressionIdeaCategory;
    loadKg?: number;
    pct?: number;
    sets?: number;
    reps?: string;
    text: string;
    applyToPrescription?: boolean;
  }) => {
    const todayStr = iso(new Date());
    const committed = updateStudentInStore(
      params.studentId,
      (draft) => {
        const weeks = draft.weeks || [];
        const applyToExercise = (ex: (typeof weeks)[number]['ex'][number]) => {
          ex.progressionSuggestion = {
            id: `sug_${uid()}`,
            category: params.category,
            text: params.text,
            ...(params.loadKg && params.loadKg > 0
              ? { suggestedLoadKg: Math.round(params.loadKg * 10) / 10 }
              : {}),
            ...(params.reps?.trim() ? { suggestedReps: params.reps.trim() } : {}),
            ...(params.sets && params.sets > 0 ? { suggestedSets: Math.round(params.sets) } : {}),
            date: todayStr,
            coachName: 'Treinador',
            seenByStudent: false,
          };
          if (params.text) {
            ex.progression = params.text;
          }
          if (params.applyToPrescription) {
            if (params.pct && params.isPercentLift) {
              ex.p = params.pct;
            } else if (params.loadKg && params.loadKg > 0 && !params.isPercentLift) {
              ex.k = Math.round(params.loadKg * 10) / 10;
            }
            if ((params.sets && params.sets > 0) || params.reps?.trim()) {
              const parsed = parseExercisePrescription(ex.sr, false, false);
              const nextSets = params.sets && params.sets > 0 ? Math.round(params.sets) : parsed.setsCount || 3;
              const rawRep = params.reps?.trim()
                ? parseInt(params.reps.split(/[-–]/).pop()?.replace(/[^0-9]/g, '') || '', 10)
                : parsed.repsOrMinutes || 8;
              if (Number.isFinite(rawRep) && rawRep > 0) {
                ex.sr = `${nextSets}x${rawRep}`;
              }
            }
          }
        };

        if (
          params.weekIndex !== undefined &&
          params.exerciseIndex !== undefined &&
          weeks[params.weekIndex]?.ex?.[params.exerciseIndex]
        ) {
          applyToExercise(weeks[params.weekIndex].ex[params.exerciseIndex]);
          return;
        }

        let updatedAny = false;
        const targetLower = params.exerciseName.trim().toLowerCase();
        for (let i = weeks.length - 1; i >= 0; i--) {
          const wk = weeks[i];
          if (wk.fin && updatedAny) continue;
          (wk.ex || []).forEach((ex) => {
            if (ex.n.trim().toLowerCase() === targetLower) {
              applyToExercise(ex);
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
      params.applyToPrescription
        ? `Progressão aplicada no treino e enviada na nuvem para ${params.studentName}!`
        : `Ideia de progressão enviada para ${params.studentName} (${params.exerciseName})!`,
      'success'
    );
  };

  const handleOpenSuggestModalFromIdea = (idea: ProgressionIdea) => {
    setSuggestTarget({
      studentId: idea.studentId,
      studentName: idea.studentName,
      exerciseName: idea.exerciseName,
      currentLoadKg: idea.currentLoadKg,
      currentSets: idea.currentSets,
      currentReps: idea.currentReps,
      weekIndex: idea.weekIndex,
      exerciseIndex: idea.exerciseIndex,
      isPercentLift: idea.isPercentLift,
    });
    setSuggestCategory(idea.category);
    setSuggestLoadKg(idea.suggestedLoadKg ? String(idea.suggestedLoadKg) : String(idea.currentLoadKg || ''));
    setSuggestSets(idea.suggestedSets ? String(idea.suggestedSets) : String(idea.currentSets));
    setSuggestReps(idea.suggestedReps || String(idea.currentReps));
    setSuggestText(idea.studentMessage);
    setAlsoApplyToPrescription(false);
  };

  const handleOpenSuggestModalFromSummary = (item: ExerciseProgressionSummary) => {
    const suggestedDefault = Math.round((item.latest.weight + 2.5) * 10) / 10;
    setSuggestTarget({
      studentId: item.studentId,
      studentName: item.studentName,
      exerciseName: item.exerciseName,
      currentLoadKg: item.latest.weight,
      currentSets: item.latest.sets,
      currentReps: item.latest.reps,
    });
    setSuggestCategory('increase_load');
    setSuggestLoadKg(String(suggestedDefault));
    setSuggestSets(String(item.latest.sets));
    setSuggestReps(String(item.latest.reps));
    setSuggestText(
      `Subir carga para ${suggestedDefault} kg mantendo ${item.latest.sets}×${item.latest.reps} reps com boa execução.`
    );
    setAlsoApplyToPrescription(false);
  };

  const applyPresetToModal = (preset: 'load_25' | 'load_5' | 'reps_2' | 'sets_1' | 'deload_10') => {
    if (!suggestTarget) return;
    const baseKg = suggestTarget.currentLoadKg || 0;
    const baseSets = suggestTarget.currentSets || 3;
    const baseReps = suggestTarget.currentReps || 10;

    if (preset === 'load_25') {
      const nextKg = Math.round((baseKg + 2.5) * 10) / 10;
      setSuggestCategory('increase_load');
      setSuggestLoadKg(String(nextKg));
      setSuggestSets(String(baseSets));
      setSuggestReps(String(baseReps));
      setSuggestText(`Subir carga para ${nextKg} kg (+2.5 kg) mantendo ${baseSets}×${baseReps} com técnica sólida.`);
    } else if (preset === 'load_5') {
      const nextKg = Math.round((baseKg + 5) * 10) / 10;
      setSuggestCategory('increase_load');
      setSuggestLoadKg(String(nextKg));
      setSuggestSets(String(baseSets));
      setSuggestReps(String(baseReps));
      setSuggestText(`Subir carga para ${nextKg} kg (+5 kg) mantendo ${baseSets}×${baseReps} reps controladas.`);
    } else if (preset === 'reps_2') {
      const nextReps = baseReps + 2;
      setSuggestCategory('increase_reps');
      setSuggestLoadKg(baseKg > 0 ? String(baseKg) : '');
      setSuggestSets(String(baseSets));
      setSuggestReps(`${baseReps}-${nextReps}`);
      setSuggestText(`Dupla progressão: manter ${baseKg} kg e buscar ${nextReps} repetições (+2 reps) em cada série.`);
    } else if (preset === 'sets_1') {
      const nextSets = baseSets + 1;
      setSuggestCategory('increase_sets');
      setSuggestLoadKg(baseKg > 0 ? String(baseKg) : '');
      setSuggestSets(String(nextSets));
      setSuggestReps(String(baseReps));
      setSuggestText(`Progressão de volume: adicionar +1 série (${nextSets}×${baseReps}) mantendo ${baseKg} kg.`);
    } else if (preset === 'deload_10') {
      const nextKg = baseKg > 0 ? Math.max(2.5, Math.round(baseKg * 0.9 * 2) / 2) : 0;
      const nextSets = Math.max(2, baseSets - 1);
      setSuggestCategory('deload_reduce');
      setSuggestLoadKg(nextKg > 0 ? String(nextKg) : '');
      setSuggestSets(String(nextSets));
      setSuggestReps(String(baseReps));
      setSuggestText(
        `Alívio anti-fadiga: reduzir para ${nextKg} kg (−10%) e ${nextSets}×${baseReps} para recuperar o bloco sem ceder.`
      );
    }
  };

  const handleSaveSuggestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!suggestTarget) return;

    const cleanText = suggestText.trim();
    const parsedLoad = parseFloat(suggestLoadKg.replace(',', '.'));
    const parsedSets = parseInt(suggestSets, 10);
    if (!cleanText && (!Number.isFinite(parsedLoad) || parsedLoad <= 0) && !suggestReps.trim()) {
      appToast('Informe a carga, repetições/séries ou orientação para o aluno.', 'error');
      return;
    }

    commitProgressionSuggestion({
      studentId: suggestTarget.studentId,
      studentName: suggestTarget.studentName,
      exerciseName: suggestTarget.exerciseName,
      weekIndex: suggestTarget.weekIndex,
      exerciseIndex: suggestTarget.exerciseIndex,
      isPercentLift: suggestTarget.isPercentLift,
      category: suggestCategory,
      loadKg: Number.isFinite(parsedLoad) && parsedLoad > 0 ? parsedLoad : undefined,
      sets: Number.isFinite(parsedSets) && parsedSets > 0 ? parsedSets : undefined,
      reps: suggestReps.trim() || undefined,
      text:
        cleanText ||
        `Sugestão do treinador (${PROGRESSION_CATEGORY_META[suggestCategory].label})${
          Number.isFinite(parsedLoad) && parsedLoad > 0 ? `: ${parsedLoad} kg` : ''
        }${suggestReps.trim() ? ` × ${suggestReps.trim()} reps` : ''}.`,
      applyToPrescription: alsoApplyToPrescription,
    });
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

      {/* Main Coach Monitoring Hub: Cloud Loads + Progression Ideas + Block Fatigue */}
      <div className="card-viking p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-cinzel text-lg sm:text-xl font-bold text-[#d9ac3c] flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-[#d9ac3c]" />
              <span>Monitoramento de Progressão, Cargas na Nuvem &amp; Fadiga</span>
            </h3>
            <p className="text-sm text-[#ab9a86] mt-0.5">
              Acompanhe cargas salvas pelos alunos na nuvem, ideias sugeridas de progressão (carga, reps, séries, técnica) e alertas de fadiga nos blocos
            </p>
          </div>
        </div>

        {/* 4 Interactive KPI Summary Tiles */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 tabular-nums">
          <button
            type="button"
            onClick={() => setActiveTab('ideias')}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
              activeTab === 'ideias'
                ? 'bg-[#261a0c] border-[#d9ac3c]'
                : 'bg-[#160d0c] border-[#3b1b18] hover:border-[#d9ac3c]/60'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] text-[#ab9a86]">
              <span>Ideias de Progressão</span>
              <Sparkles className="w-3.5 h-3.5 text-[#d9ac3c]" />
            </div>
            <div className="mt-1 text-xl font-black text-[#e8c056]">
              {allProgressionIdeas.length}
            </div>
            <div className="text-[10px] text-[#ab9a86] truncate">
              {ideaCountsByCategory.increase_load} carga · {ideaCountsByCategory.increase_reps} reps · {ideaCountsByCategory.deload_reduce} deload
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('cargas_nuvem')}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
              activeTab === 'cargas_nuvem'
                ? 'bg-[#102418] border-emerald-400'
                : 'bg-[#160d0c] border-[#3b1b18] hover:border-emerald-500/60'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] text-[#ab9a86]">
              <span>Cargas Salvas (Nuvem)</span>
              <CloudCheck className="w-3.5 h-3.5 text-emerald-400" />
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-xl font-black text-emerald-300">
                {cloudLoadChanges.length}
              </span>
              {unreadCloudLoadChangesCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-[10px] font-bold text-emerald-200">
                  {unreadCloudLoadChangesCount} nova(s)
                </span>
              )}
            </div>
            <div className="text-[10px] text-[#ab9a86] truncate">
              Alterações registradas no treino
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('enviadas')}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
              activeTab === 'enviadas'
                ? 'bg-[#0e1e2b] border-sky-400'
                : 'bg-[#160d0c] border-[#3b1b18] hover:border-sky-500/60'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] text-[#ab9a86]">
              <span>Sugestões Enviadas</span>
              <Send className="w-3.5 h-3.5 text-sky-400" />
            </div>
            <div className="mt-1 text-xl font-black text-sky-300">
              {sentSuggestions.length}
            </div>
            <div className="text-[10px] text-[#ab9a86] truncate">
              {appliedSuggestionsCount} aplicada(s) pelos alunos
            </div>
          </button>

          <div
            className={`p-3 rounded-xl border text-left ${
              teamFatigueBlocks.some((b) => b.block.level === 'critico')
                ? 'bg-[#2a0c0b] border-[#c0261c]/75'
                : teamFatigueBlocks.length > 0
                ? 'bg-amber-950/40 border-amber-500/55'
                : 'bg-[#160d0c] border-[#3b1b18]'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] text-[#ab9a86]">
              <span>Blocos em Fadiga</span>
              {teamFatigueBlocks.some((b) => b.block.level === 'critico') ? (
                <ShieldAlert className="w-3.5 h-3.5 text-red-400" />
              ) : (
                <AlertTriangle
                  className={`w-3.5 h-3.5 ${
                    teamFatigueBlocks.length > 0 ? 'text-amber-400' : 'text-emerald-400'
                  }`}
                />
              )}
            </div>
            <div
              className={`mt-1 text-xl font-black ${
                teamFatigueBlocks.some((b) => b.block.level === 'critico')
                  ? 'text-red-300'
                  : teamFatigueBlocks.length > 0
                  ? 'text-amber-300'
                  : 'text-emerald-300'
              }`}
            >
              {teamFatigueBlocks.length}
            </div>
            <div className="text-[10px] text-[#ab9a86] truncate">
              {teamFatigueBlocks.length > 0
                ? 'Atenção para não ceder'
                : 'Todos os blocos controlados'}
            </div>
          </div>
        </div>

        {/* Active Block Fatigue Alerts across Athletes */}
        {teamFatigueBlocks.length > 0 && (
          <div className="p-3.5 rounded-xl bg-[#1a0d0c] border border-[#c0261c]/50 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-xs sm:text-sm font-bold text-red-200 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                <span>
                  Alertas de Fadiga nos Blocos ({teamFatigueBlocks.length}) — Intervenha para não ceder
                </span>
              </strong>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {teamFatigueBlocks.slice(0, 6).map(({ studentId, studentName, block }) => (
                <div
                  key={`${studentId}_${block.blockId}`}
                  className={`p-3 rounded-xl border flex flex-col justify-between gap-2 ${
                    block.level === 'critico'
                      ? 'bg-[#2a0c0b] border-[#c0261c]/70 text-red-100'
                      : 'bg-amber-950/40 border-amber-500/50 text-amber-100'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <strong className="text-xs sm:text-sm font-bold truncate">
                        {studentName} · {block.blockName}
                      </strong>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-black uppercase tabular-nums ${
                          block.level === 'critico'
                            ? 'bg-[#c0261c] text-white'
                            : 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                        }`}
                      >
                        {block.level === 'critico' ? 'Crítico' : 'Atenção'} · {block.score}/100
                      </span>
                    </div>
                    <p className="text-[11px] opacity-90 leading-snug">{block.coachAction}</p>
                    {block.reasons.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {block.reasons.map((r, rIdx) => (
                          <span
                            key={rIdx}
                            className="px-1.5 py-0.5 rounded bg-black/30 border border-white/10 text-[10px] font-semibold"
                          >
                            {r}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenStudentWorkout(
                          studentId,
                          block.weekIndices[block.weekIndices.length - 1]
                        )
                      }
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-black/35 border border-white/20 hover:border-[#d9ac3c] text-[11px] font-bold text-[#f2e8d2] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Abrir Bloco</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[#d9ac3c]" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Filters: Student, Exercise, Period */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          <div>
            <label className="block text-xs uppercase tracking-wider font-bold text-[#ab9a86] mb-1">
              Aluno
            </label>
            <select
              value={studentFilter}
              onChange={(e) => setStudentFilter(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm text-[#f2e8d2] focus:outline-none cursor-pointer"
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
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm text-[#f2e8d2] focus:outline-none cursor-pointer"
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
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm text-[#f2e8d2] focus:outline-none cursor-pointer"
            >
              <option value="7">Últimos 7 dias</option>
              <option value="30">Últimos 30 dias</option>
              <option value="90">Últimos 90 dias</option>
              <option value="all">Todo o histórico</option>
            </select>
          </div>
        </div>

        {/* Mode Switcher Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1.5 rounded-xl bg-[#120a09] border border-[#3b1b18]">
          {[
            { id: 'ideias' as const, label: `Ideias (${allProgressionIdeas.length})` },
            { id: 'cargas_nuvem' as const, label: `Cargas Nuvem (${cloudLoadChanges.length})` },
            { id: 'enviadas' as const, label: `Enviadas (${sentSuggestions.length})` },
            { id: 'historico' as const, label: `Histórico (${summaries.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer tabular-nums ${
                activeTab === tab.id
                  ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] shadow-sm'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#1e1210]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* TAB 1: Smart Suggested Progression Ideas */}
        {activeTab === 'ideias' && (
          <div className="space-y-3">
            {/* Category Filter Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                  categoryFilter === 'all'
                    ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                    : 'bg-[#180f0e] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                Todas ({allProgressionIdeas.length})
              </button>
              {CATEGORY_ORDER.map((cat) => {
                const meta = PROGRESSION_CATEGORY_META[cat];
                const count = ideaCountsByCategory[cat];
                const active = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(active ? 'all' : cat)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors tabular-nums ${
                      active
                        ? `${meta.badgeBg} ${meta.badgeBorder} ${meta.textColor}`
                        : 'bg-[#180f0e] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                    }`}
                  >
                    {meta.shortLabel} ({count})
                  </button>
                );
              })}
            </div>

            {filteredIdeas.length > 0 ? (
              <div className="space-y-2.5">
                {filteredIdeas.slice(0, 30).map((idea) => {
                  const catMeta = PROGRESSION_CATEGORY_META[idea.category];
                  return (
                    <div
                      key={idea.id}
                      className={`p-3.5 sm:p-4 rounded-xl border space-y-2.5 ${
                        idea.category === 'deload_reduce'
                          ? 'bg-[#21100f] border-amber-500/45'
                          : 'bg-[#180f0e] border-[#3b1b18]'
                      }`}
                    >
                      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <strong className="text-base sm:text-lg font-bold text-[#f2e8d2]">
                              {idea.exerciseName}
                            </strong>
                            <span className="text-sm text-[#d9ac3c] font-semibold">
                              · {idea.studentName}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${catMeta.badgeBg} ${catMeta.badgeBorder} ${catMeta.textColor}`}
                            >
                              {catMeta.label}
                            </span>
                            {idea.fatigueLevel !== 'ok' && (
                              <span
                                className={`px-2 py-0.5 rounded-md border text-[10px] font-black uppercase ${
                                  idea.fatigueLevel === 'critico'
                                    ? 'bg-[#c0261c]/25 border-[#c0261c] text-red-200'
                                    : 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                                }`}
                              >
                                {idea.fatigueLevel === 'critico'
                                  ? '⚠️ Fadiga Crítica'
                                  : '⚠️ Fadiga Atenção'}
                              </span>
                            )}
                            {idea.hasExistingSuggestion && (
                              <span className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/40 text-[10px] font-bold text-sky-300">
                                Já possui sugestão ativa
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#ab9a86] tabular-nums">
                            <span>
                              S{idea.weekIndex + 1} · Treino {idea.tab} · {idea.blockName} ({idea.phase})
                            </span>
                            <span className="text-[#f2e8d2] font-bold">
                              Atual: {idea.currentLoadKg > 0 ? `${idea.currentLoadKg} kg` : 'Livre'} ·{' '}
                              {idea.currentSets}×{idea.currentReps}
                            </span>
                            {idea.avgRpe !== null && (
                              <span
                                className={`font-bold ${
                                  idea.avgRpe >= 9
                                    ? 'text-red-300'
                                    : idea.avgRpe >= 8.3
                                    ? 'text-amber-300'
                                    : 'text-emerald-300'
                                }`}
                              >
                                RPE {idea.avgRpe} (alvo {idea.targetRpe})
                              </span>
                            )}
                          </div>

                          <p className="text-sm sm:text-base font-bold text-[#f2e8d2] pt-0.5">
                            {idea.headline}
                          </p>
                          <p className="text-xs sm:text-sm text-[#ab9a86] leading-relaxed">
                            {idea.rationale}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              commitProgressionSuggestion({
                                studentId: idea.studentId,
                                studentName: idea.studentName,
                                exerciseName: idea.exerciseName,
                                weekIndex: idea.weekIndex,
                                exerciseIndex: idea.exerciseIndex,
                                isPercentLift: idea.isPercentLift,
                                category: idea.category,
                                loadKg: idea.suggestedLoadKg,
                                pct: idea.suggestedPct,
                                sets: idea.suggestedSets,
                                reps: idea.suggestedReps,
                                text: idea.studentMessage,
                                applyToPrescription: false,
                              })
                            }
                            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs inline-flex items-center gap-1.5 hover:brightness-110 cursor-pointer"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Enviar ao Aluno</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              commitProgressionSuggestion({
                                studentId: idea.studentId,
                                studentName: idea.studentName,
                                exerciseName: idea.exerciseName,
                                weekIndex: idea.weekIndex,
                                exerciseIndex: idea.exerciseIndex,
                                isPercentLift: idea.isPercentLift,
                                category: idea.category,
                                loadKg: idea.suggestedLoadKg,
                                pct: idea.suggestedPct,
                                sets: idea.suggestedSets,
                                reps: idea.suggestedReps,
                                text: idea.studentMessage,
                                applyToPrescription: true,
                              })
                            }
                            className="min-h-[42px] px-3 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/55 text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black font-bold text-xs cursor-pointer transition-colors"
                          >
                            Aplicar no Treino
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenSuggestModalFromIdea(idea)}
                            className="min-h-[42px] px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5 text-[#d9ac3c]" />
                            <span>Personalizar</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-6 text-center text-sm text-[#ab9a86] bg-[#150c0c] rounded-xl border border-[#3b1b18]">
                Nenhuma ideia de progressão encontrada para os filtros selecionados. Assim que os alunos registrarem cargas e séries, novas sugestões aparecerão automaticamente.
              </div>
            )}
          </div>
        )}

        {/* TAB 2: Student Cloud-Saved Load Changes Feed */}
        {activeTab === 'cargas_nuvem' && (
          <div className="space-y-3">
            {unreadCloudLoadChangesCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#102418] border border-emerald-500/40 text-xs">
                <span className="text-emerald-200 font-semibold">
                  {unreadCloudLoadChangesCount} alteração(ões) de carga salva(s) na nuvem aguardando sua revisão.
                </span>
                <button
                  type="button"
                  onClick={handleMarkAllLoadChangesReviewed}
                  className="px-3 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/60 text-emerald-200 font-bold hover:bg-emerald-500/30 cursor-pointer"
                >
                  Marcar todas como revisadas
                </button>
              </div>
            )}

            {cloudLoadChanges.length > 0 ? (
              <div className="space-y-2">
                {cloudLoadChanges.slice(0, 35).map((item) => (
                  <div
                    key={item.id}
                    className={`p-3.5 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                      !item.seenByCoach
                        ? 'bg-[#122019] border-emerald-500/45'
                        : 'bg-[#180f0e] border-[#3b1b18]'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-base font-bold text-[#f2e8d2]">
                          {item.exerciseName}
                        </strong>
                        <span className="text-sm text-[#d9ac3c] font-semibold">
                          · {item.studentName}
                        </span>
                        {item.cloudSyncedAt ? (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-bold text-emerald-300 inline-flex items-center gap-1 tabular-nums">
                            <CloudCheck className="w-3 h-3" />
                            <span>
                              Nuvem{' '}
                              {new Date(item.cloudSyncedAt).toLocaleTimeString('pt-BR', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-[10px] font-bold text-amber-300 inline-flex items-center gap-1">
                            <CloudUpload className="w-3 h-3" />
                            <span>Sincronizando</span>
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm tabular-nums">
                        <span className="font-bold text-[#d9ac3c]">
                          {item.previousLoadKg > 0 && item.previousLoadKg !== item.newLoadKg
                            ? `${item.previousLoadKg} kg → ${item.newLoadKg} kg`
                            : `${item.newLoadKg} kg`}
                        </span>
                        {item.deltaKg !== 0 && (
                          <span
                            className={`inline-flex items-center gap-0.5 text-xs font-bold ${
                              item.deltaKg > 0 ? 'text-emerald-400' : 'text-red-400'
                            }`}
                          >
                            {item.deltaKg > 0 ? (
                              <ArrowUp className="w-3.5 h-3.5" />
                            ) : (
                              <ArrowDown className="w-3.5 h-3.5" />
                            )}
                            {item.deltaKg > 0 ? `+${item.deltaKg} kg` : `${item.deltaKg} kg`}
                          </span>
                        )}
                        <span className="text-xs text-[#ab9a86]">
                          S{item.weekIndex + 1} · Treino {item.tab}
                          {item.sets && item.reps ? ` · ${item.sets}×${item.reps} reps` : ''}
                          {item.avgRpe ? ` · RPE ${item.avgRpe}` : ''} ·{' '}
                          {formatDateBR(item.updatedAt.slice(0, 10))}
                        </span>
                      </div>

                      {item.notes && (
                        <p className="text-xs text-[#efe6d2]/85 italic">"{item.notes}"</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const suggestedNext = Math.round((item.newLoadKg + 2.5) * 10) / 10;
                          setSuggestTarget({
                            studentId: item.studentId,
                            studentName: item.studentName,
                            exerciseName: item.exerciseName,
                            currentLoadKg: item.newLoadKg,
                            currentSets: item.sets || 3,
                            currentReps: item.reps || 10,
                            weekIndex: item.weekIndex,
                          });
                          setSuggestCategory('increase_load');
                          setSuggestLoadKg(String(suggestedNext));
                          setSuggestSets(String(item.sets || 3));
                          setSuggestReps(String(item.reps || 10));
                          setSuggestText(
                            `Ótima atualização em ${item.newLoadKg} kg! Próximo passo: testar ${suggestedNext} kg mantendo execução limpa.`
                          );
                          setAlsoApplyToPrescription(false);
                        }}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs inline-flex items-center gap-1 cursor-pointer hover:brightness-110"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Sugerir Progressão</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (!item.seenByCoach) {
                            handleMarkLoadChangeReviewed(item.studentId, item.id);
                          }
                          onOpenStudentWorkout(item.studentId, item.weekIndex, item.tab);
                        }}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] text-xs font-semibold cursor-pointer"
                      >
                        Ver Treino
                      </button>

                      {!item.seenByCoach && (
                        <button
                          type="button"
                          onClick={() => handleMarkLoadChangeReviewed(item.studentId, item.id)}
                          className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-[#211312] border border-emerald-500/45 text-emerald-300 hover:bg-emerald-500/20 text-xs font-bold cursor-pointer"
                          title="Marcar alteração como revisada"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-6 text-center text-sm text-[#ab9a86] bg-[#150c0c] rounded-xl border border-[#3b1b18]">
                Nenhuma alteração de carga salva na nuvem pelos alunos neste período.
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Sent Progression Suggestions Monitor */}
        {activeTab === 'enviadas' && (
          <div className="space-y-2.5">
            {sentSuggestions.length > 0 ? (
              sentSuggestions.slice(0, 30).map((s) => {
                const catMeta = PROGRESSION_CATEGORY_META[s.category];
                return (
                  <div
                    key={s.id}
                    className="p-3.5 rounded-xl bg-[#180f0e] border border-[#3b1b18] flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-base font-bold text-[#f2e8d2]">
                          {s.exerciseName}
                        </strong>
                        <span className="text-sm text-[#d9ac3c] font-semibold">
                          · {s.studentName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${catMeta.badgeBg} ${catMeta.badgeBorder} ${catMeta.textColor}`}
                        >
                          {catMeta.shortLabel}
                        </span>
                        {s.status === 'aplicada' ? (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/60 text-[10px] font-black text-emerald-300 inline-flex items-center gap-1">
                            <Check className="w-3 h-3" />
                            <span>Aplicada pelo aluno</span>
                          </span>
                        ) : s.status === 'vista' ? (
                          <span className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/45 text-[10px] font-bold text-sky-300 inline-flex items-center gap-1">
                            <Eye className="w-3 h-3" />
                            <span>Visualizada</span>
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-[#d9ac3c]/15 border border-[#d9ac3c]/45 text-[10px] font-bold text-[#e8c056] inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>Aguardando aluno</span>
                          </span>
                        )}
                      </div>

                      <p className="text-sm text-[#efe6d2] leading-relaxed">{s.text}</p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#ab9a86] tabular-nums">
                        <span>
                          S{s.weekIndex + 1} · Treino {s.tab} · Enviada em {formatDateBR(s.date)}
                        </span>
                        {s.suggestedLoadKg && (
                          <span className="text-emerald-300 font-semibold">
                            Alvo: {s.suggestedLoadKg} kg
                          </span>
                        )}
                        {s.suggestedSets && (
                          <span className="text-[#e8c056] font-semibold">
                            {s.suggestedSets} séries
                          </span>
                        )}
                        {s.suggestedReps && (
                          <span className="text-sky-300 font-semibold">
                            {s.suggestedReps} reps
                          </span>
                        )}
                        {s.currentLoadKg > 0 && <span>Carga atual: {s.currentLoadKg} kg</span>}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenStudentWorkout(s.studentId, s.weekIndex, s.tab)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <span>Abrir Treino</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[#d9ac3c]" />
                    </button>
                  </div>
                );
              })
            ) : (
              <div className="p-6 text-center text-sm text-[#ab9a86] bg-[#150c0c] rounded-xl border border-[#3b1b18]">
                Nenhuma sugestão enviada ainda. Use a aba <strong className="text-[#d9ac3c]">Ideias</strong> para enviar progressões aos alunos em 1 toque.
              </div>
            )}
          </div>
        )}

        {/* TAB 4: Historical Exercise Load Comparison + Diet Adherence */}
        {activeTab === 'historico' && (
          <div className="space-y-4">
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
                            onClick={() => handleOpenSuggestModalFromSummary(item)}
                            className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm inline-flex items-center gap-1.5 hover:brightness-110 cursor-pointer"
                          >
                            <Sparkles className="w-4 h-4" />
                            <span>Sugerir progressão</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setExpandedKey(isExpanded ? null : item.key)}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] text-sm font-semibold inline-flex items-center gap-1 cursor-pointer"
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
        )}
      </div>

      {/* Upgraded Progression Suggestion Modal (Load, Reps, Sets, Technique, Deload) */}
      {suggestTarget && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setSuggestTarget(null);
          }}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <form
            onSubmit={handleSaveSuggestion}
            className="bg-[#150c0c] border-t sm:border border-[#d9ac3c] rounded-t-2xl sm:rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl max-h-[92dvh] overflow-y-auto"
          >
            <div>
              <h3 className="font-cinzel text-xl font-bold text-[#d9ac3c]">
                Sugerir Ideia de Progressão
              </h3>
              <p className="text-sm text-[#ab9a86] mt-0.5 tabular-nums">
                {suggestTarget.studentName} · {suggestTarget.exerciseName} (Atual:{' '}
                {suggestTarget.currentLoadKg} kg · {suggestTarget.currentSets}×
                {suggestTarget.currentReps})
              </p>
            </div>

            {/* Quick Idea Presets */}
            <div className="space-y-1.5">
              <span className="text-[11px] uppercase tracking-wider font-bold text-[#ab9a86] block">
                Atalhos Rápidos de Progressão
              </span>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'load_25' as const, label: '+2.5 kg' },
                  { id: 'load_5' as const, label: '+5 kg' },
                  { id: 'reps_2' as const, label: '+2 reps' },
                  { id: 'sets_1' as const, label: '+1 série' },
                  { id: 'deload_10' as const, label: '−10% Deload' },
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPresetToModal(p.id)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Category Selector */}
            <div>
              <label className="block text-xs uppercase tracking-wider font-bold text-[#ab9a86] mb-1">
                Tipo de Progressão
              </label>
              <select
                value={suggestCategory}
                onChange={(e) => setSuggestCategory(e.target.value as ProgressionIdeaCategory)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm font-bold text-[#f2e8d2] focus:outline-none cursor-pointer"
              >
                {CATEGORY_ORDER.map((cat) => (
                  <option key={cat} value={cat}>
                    {PROGRESSION_CATEGORY_META[cat].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-[#f2e8d2] mb-1">
                  Carga (kg)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={suggestLoadKg}
                  onChange={(e) => setSuggestLoadKg(e.target.value)}
                  placeholder="Ex: 82.5"
                  className="w-full min-h-[46px] px-3 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-base font-bold text-[#d9ac3c] focus:outline-none tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#f2e8d2] mb-1">
                  Séries
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={suggestSets}
                  onChange={(e) => setSuggestSets(e.target.value)}
                  placeholder="Ex: 4"
                  className="w-full min-h-[46px] px-3 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-base font-bold text-[#f2e8d2] focus:outline-none tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#f2e8d2] mb-1">
                  Reps Alvo
                </label>
                <input
                  type="text"
                  value={suggestReps}
                  onChange={(e) => setSuggestReps(e.target.value)}
                  placeholder="Ex: 10-12"
                  className="w-full min-h-[46px] px-3 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-base font-bold text-[#f2e8d2] focus:outline-none"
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
                placeholder="Ex: Aumente +2 reps ou +2.5 kg mantendo execução controlada."
                className="w-full px-3 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] text-sm text-[#f2e8d2] focus:outline-none"
              />
            </div>

            <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#1a100e] border border-[#3b1b18] text-xs text-[#f2e8d2] cursor-pointer">
              <input
                type="checkbox"
                checked={alsoApplyToPrescription}
                onChange={(e) => setAlsoApplyToPrescription(e.target.checked)}
                className="w-4 h-4 accent-[#d9ac3c] cursor-pointer"
              />
              <span>
                Também aplicar carga/séries/reps diretamente na prescrição da semana do aluno
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSuggestTarget(null)}
                className="min-h-[46px] px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-sm font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[46px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Enviar na Nuvem ao Aluno</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
