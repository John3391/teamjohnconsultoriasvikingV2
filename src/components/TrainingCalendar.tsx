import React, { useState, useMemo } from 'react';
import { Student, TeamStore } from '../types';
import { e1, formatDateBR, iso, getExerciseSetsCount } from '../utils/calc';
import { updateStudentInStore } from '../utils/storage';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  CheckCircle2,
  Clock,
  AlertCircle,
  Trophy,
  TrendingUp,
  ArrowUpRight,
  History,
  Flame,
  ClipboardCheck,
  Plus,
  Check,
} from 'lucide-react';

interface TrainingCalendarProps {
  students: Student[];
  store?: TeamStore;
  onUpdateStore?: (newStore: TeamStore) => void;
  onOpenWorkout: (studentId: string, weekIndex: number, tab: string) => void;
  onOpenStudentView: (studentId: string, view: 'per' | 'evol') => void;
}

interface ScheduledWorkoutEvent {
  kind: 'workout';
  id: string;
  date: string;
  student: Student;
  weekIndex: number;
  tab: string;
  phase: string;
  exerciseCount: number;
  doneSets: number;
  totalSets: number;
  status: 'concluido' | 'em_andamento' | 'agendado' | 'atrasado';
  isIntense: boolean;
}

interface CheckInEvent {
  kind: 'checkin';
  id: string;
  date: string;
  student: Student;
}

interface HistoricalLogEvent {
  kind: 'log_session';
  id: string;
  date: string;
  student: Student;
  entries: { lift: string; kg: number; reps: number; est1rm: number }[];
}

interface CompetitionEvent {
  kind: 'competition';
  id: string;
  date: string;
  student: Student;
  name: string;
  location?: string;
  isMaxTest?: boolean;
}

type DayEvents = {
  workouts: ScheduledWorkoutEvent[];
  checkins: CheckInEvent[];
  logs: HistoricalLogEvent[];
  comps: CompetitionEvent[];
  hasActivityMarker: boolean;
};

const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const MONTH_SHORT_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

const WEEKDAYS_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const addDaysISO = (baseIso: string, offsetDays: number): string => {
  const [y, m, d] = baseIso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return baseIso;
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return dt.toISOString().slice(0, 10);
};

const getSplitOffsets = (count: number): number[] => {
  if (count <= 1) return [0];
  if (count === 2) return [0, 3];
  if (count === 3) return [0, 2, 4];
  if (count === 4) return [0, 1, 3, 4];
  if (count === 5) return [0, 1, 2, 3, 4];
  return Array.from({ length: count }, (_, i) => i % 7);
};

export const TrainingCalendar: React.FC<TrainingCalendarProps> = ({
  students,
  store,
  onUpdateStore,
  onOpenWorkout,
  onOpenStudentView,
}) => {
  const todayIso = iso(new Date());
  const nowDate = new Date();
  const [viewYear, setViewYear] = useState<number>(nowDate.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(nowDate.getMonth()); // 0..11
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [studentFilter, setStudentFilter] = useState<string>('all');

  const filteredStudents = useMemo(
    () =>
      studentFilter === 'all'
        ? students
        : students.filter((s) => s.id === studentFilter),
    [students, studentFilter]
  );

  // Build full calendar index across all months (scheduled workouts, check-ins, actual executed dates, 1RM logs, competitions)
  const eventsByDate = useMemo(() => {
    const map: Record<string, DayEvents> = {};

    const ensureDay = (d: string): DayEvents => {
      if (!map[d]) {
        map[d] = { workouts: [], checkins: [], logs: [], comps: [], hasActivityMarker: false };
      }
      return map[d];
    };

    filteredStudents.forEach((student) => {
      const planStart = (student.ps || todayIso).slice(0, 10);

      // 1. Prescribed weeks, workouts & intense workout identification
      (student.weeks || []).forEach((w, wIdx) => {
        const tabs = w.tr && w.tr.length > 0 ? w.tr : ['A'];
        const offsets = getSplitOffsets(tabs.length);
        const weekStart = addDaysISO(planStart, wIdx * 7);

        tabs.forEach((tab, tIdx) => {
          const tabExercises = (w.ex || []).filter((x) => x.d === tab);
          let totalSets = 0;
          let doneSets = 0;
          const loggedDates: string[] = [];

          tabExercises.forEach((x) => {
            const sCount = getExerciseSetsCount(x, store?.lib);
            totalSets += sCount;
            const dnMap = x.dn || {};
            doneSets += Object.keys(dnMap).filter((k) => k.startsWith('s') && dnMap[k]).length;
            if (x.ku && x.ku.length >= 10) {
              loggedDates.push(x.ku.slice(0, 10));
            }
          });

          const isWeekFinished = Boolean(w.fin);
          const isTabCompleted = Boolean(w.completedTabs?.includes(tab));
          const isWorkoutCompleted =
            isWeekFinished || isTabCompleted || (totalSets > 0 && doneSets >= totalSets);
          const isInProgress = !isWorkoutCompleted && doneSets > 0;

          const scheduledDate = addDaysISO(weekStart, offsets[tIdx] ?? tIdx);
          const displayDate =
            loggedDates.length > 0
              ? [...loggedDates].sort()[loggedDates.length - 1]
              : scheduledDate;

          let status: ScheduledWorkoutEvent['status'] = 'agendado';
          if (isWorkoutCompleted) status = 'concluido';
          else if (isInProgress) status = 'em_andamento';
          else if (displayDate < todayIso) status = 'atrasado';

          // Intense workout detection: phase is 'Intensificação' or 'Realização' or exercises have high %1RM / RPE
          const isIntense =
            w.ph === 'Intensificação' ||
            w.ph === 'Realização' ||
            tabExercises.some((x) => x.p >= 80 || x.r >= 8.5);

          ensureDay(displayDate).workouts.push({
            kind: 'workout',
            id: `${student.id}-w${wIdx}-${tab}`,
            date: displayDate,
            student,
            weekIndex: wIdx,
            tab,
            phase: w.ph,
            exerciseCount: tabExercises.length,
            doneSets,
            totalSets,
            status,
            isIntense,
          });
        });
      });

      // 2. Check-in dates (explicitly scheduled in student.checkInDates or recurring weekly check-ins)
      (student.checkInDates || []).forEach((cd) => {
        if (!cd) return;
        const dKey = cd.slice(0, 10);
        const dayEv = ensureDay(dKey);
        if (!dayEv.checkins.some((c) => c.student.id === student.id)) {
          dayEv.checkins.push({
            kind: 'checkin',
            id: `${student.id}-checkin-${dKey}`,
            date: dKey,
            student,
          });
        }
      });

      // Default recurring weekly check-in (e.g. every Friday or Sunday)
      const checkInDayOfWeek = student.checkInDayOfWeek ?? 5; // Default Friday (5)
      (student.weeks || []).forEach((_, wIdx) => {
        const weekStart = addDaysISO(planStart, wIdx * 7);
        const baseDt = new Date(weekStart + 'T12:00:00');
        const dayOfWeek = baseDt.getDay();
        const diff = (checkInDayOfWeek - dayOfWeek + 7) % 7;
        const checkInDate = addDaysISO(weekStart, diff);

        const dayEv = ensureDay(checkInDate);
        if (!dayEv.checkins.some((c) => c.student.id === student.id)) {
          dayEv.checkins.push({
            kind: 'checkin',
            id: `${student.id}-wcheckin-${wIdx}`,
            date: checkInDate,
            student,
          });
        }
      });

      // 3. Historical 1RM / load logs grouped by date
      const logsByDay: Record<string, { lift: string; kg: number; reps: number; est1rm: number }[]> = {};
      (student.logs || []).forEach((l) => {
        if (!l.d || l.kind === 'diario' || l.l === 'Diário de Bordo' || !l.k || l.k <= 0) return;
        const dKey = l.d.slice(0, 10);
        if (!logsByDay[dKey]) logsByDay[dKey] = [];
        logsByDay[dKey].push({
          lift: l.l,
          kg: l.k,
          reps: l.r,
          est1rm: Math.round(e1(l.k, l.r || 1)),
        });
      });
      Object.entries(logsByDay).forEach(([dKey, entries]) => {
        ensureDay(dKey).logs.push({
          kind: 'log_session',
          id: `${student.id}-log-${dKey}`,
          date: dKey,
          student,
          entries,
        });
      });

      // 4. Activity dates
      (student.activityDates || []).forEach((d) => {
        if (d && d.length >= 10) {
          ensureDay(d.slice(0, 10)).hasActivityMarker = true;
        }
      });

      // 5. Competitions
      (student.comps || []).forEach((c) => {
        if (!c.d) return;
        const dKey = c.d.slice(0, 10);
        ensureDay(dKey).comps.push({
          kind: 'competition',
          id: `${student.id}-comp-${c.id}`,
          date: dKey,
          student,
          name: c.n,
          location: c.l,
          isMaxTest: c.isMaxTest,
        });
      });
    });

    return map;
  }, [filteredStudents, todayIso]);

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;

  // Monthly statistics
  const monthStats = useMemo(() => {
    let scheduled = 0;
    let completed = 0;
    let intenseCount = 0;
    let checkinsCount = 0;
    let overdue = 0;
    let logSessions = 0;
    let competitions = 0;

    Object.entries(eventsByDate).forEach(([dateStr, ev]) => {
      if (!dateStr.startsWith(monthPrefix)) return;
      ev.workouts.forEach((w) => {
        scheduled += 1;
        if (w.status === 'concluido') completed += 1;
        else if (w.status === 'atrasado') overdue += 1;
        if (w.isIntense) intenseCount += 1;
      });
      checkinsCount += ev.checkins.length;
      logSessions += ev.logs.length;
      competitions += ev.comps.length;
    });

    return { scheduled, completed, intenseCount, checkinsCount, overdue, logSessions, competitions };
  }, [eventsByDate, monthPrefix]);

  // Quick month pills for rapid jump
  const quickMonths = useMemo(() => {
    const items: { year: number; month: number; label: string; count: number }[] = [];
    for (let delta = -5; delta <= 1; delta++) {
      const dt = new Date(nowDate.getFullYear(), nowDate.getMonth() + delta, 1);
      const y = dt.getFullYear();
      const m = dt.getMonth();
      const prefix = `${y}-${String(m + 1).padStart(2, '0')}`;
      let count = 0;
      Object.entries(eventsByDate).forEach(([d, ev]) => {
        if (d.startsWith(prefix)) {
          count += ev.workouts.length + ev.checkins.length + ev.logs.length + ev.comps.length;
        }
      });
      items.push({
        year: y,
        month: m,
        label: `${MONTH_SHORT_PT[m]} ${String(y).slice(2)}`,
        count,
      });
    }
    return items;
  }, [eventsByDate]);

  const navigateToMonth = (targetYear: number, targetMonth: number) => {
    setViewYear(targetYear);
    setViewMonth(targetMonth);
    const prefix = `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}`;
    if (todayIso.startsWith(prefix)) {
      setSelectedDate(todayIso);
      return;
    }
    const datesInMonth = Object.keys(eventsByDate)
      .filter((d) => {
        if (!d.startsWith(prefix)) return false;
        const ev = eventsByDate[d];
        return ev.workouts.length > 0 || ev.checkins.length > 0 || ev.logs.length > 0 || ev.comps.length > 0;
      })
      .sort();
    if (datesInMonth.length > 0) {
      setSelectedDate(datesInMonth[datesInMonth.length - 1]);
    } else {
      setSelectedDate(`${prefix}-01`);
    }
  };

  const handleStepMonth = (delta: number) => {
    const dt = new Date(viewYear, viewMonth + delta, 1);
    navigateToMonth(dt.getFullYear(), dt.getMonth());
  };

  const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const leadingBlanks = Array.from({ length: firstDayOfMonth }, () => null);
  const monthDays = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const totalCells = leadingBlanks.length + monthDays.length;
  const trailingCount = (7 - (totalCells % 7)) % 7;
  const trailingBlanks = Array.from({ length: trailingCount }, () => null);
  const calendarCells: (number | null)[] = [...leadingBlanks, ...monthDays, ...trailingBlanks];

  const selectedDayEvents: DayEvents = eventsByDate[selectedDate] || {
    workouts: [],
    checkins: [],
    logs: [],
    comps: [],
    hasActivityMarker: false,
  };

  const activeDatesSorted = useMemo(() => {
    return Object.keys(eventsByDate)
      .filter((d) => {
        const ev = eventsByDate[d];
        return ev.workouts.length > 0 || ev.checkins.length > 0 || ev.logs.length > 0 || ev.comps.length > 0;
      })
      .sort();
  }, [eventsByDate]);

  const nearestPrevDate = useMemo(() => {
    const prev = activeDatesSorted.filter((d) => d < selectedDate);
    return prev.length > 0 ? prev[prev.length - 1] : null;
  }, [activeDatesSorted, selectedDate]);

  const nearestNextDate = useMemo(() => {
    const next = activeDatesSorted.filter((d) => d > selectedDate);
    return next.length > 0 ? next[0] : null;
  }, [activeDatesSorted, selectedDate]);

  const jumpToDate = (dateStr: string) => {
    const [y, m] = dateStr.split('-').map(Number);
    if (y && m) {
      setViewYear(y);
      setViewMonth(m - 1);
    }
    setSelectedDate(dateStr);
  };

  const handleToggleCheckIn = (studentId: string) => {
    if (!store || !onUpdateStore) return;
    const committedStore = updateStudentInStore(
      studentId,
      (draft) => {
        const existing = draft.checkInDates || [];
        if (existing.includes(selectedDate)) {
          draft.checkInDates = existing.filter((d) => d !== selectedDate);
        } else {
          draft.checkInDates = [...existing, selectedDate].sort();
        }
      },
      { immediate: true }
    );
    onUpdateStore(committedStore);
  };

  return (
    <div className="card-viking p-4 sm:p-5 space-y-4 border border-[#3b1b18] hover:border-[#d9ac3c]/50 transition-all">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-[#3b1b18]">
        <div className="flex items-center gap-2.5">
          <span className="p-2 rounded-xl bg-gradient-to-br from-[#d9ac3c]/20 to-[#211312] text-[#d9ac3c] border border-[#d9ac3c]/40">
            <CalendarIcon className="w-5 h-5" />
          </span>
          <div>
            <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex flex-wrap items-center gap-2">
              <span>Calendário de Treinos, Check-ins & Dias Intensos</span>
              <span className="text-[11px] font-sans px-2 py-0.5 rounded-full bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] tabular-nums">
                {MONTH_NAMES_PT[viewMonth]} {viewYear}
              </span>
            </h3>
            <p className="text-xs text-[#ab9a86]">
              Gestão de cronograma semanal destacando check-ins agendados e dias de treino intenso.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={studentFilter}
            onChange={(e) => setStudentFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] text-xs font-semibold text-[#f2e8d2] focus:border-[#d9ac3c] outline-none cursor-pointer"
          >
            <option value="all">Todos os Alunos ({students.length})</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <input
            type="month"
            value={monthPrefix}
            onChange={(e) => {
              const [y, m] = e.target.value.split('-').map(Number);
              if (y && m) navigateToMonth(y, m - 1);
            }}
            className="px-2.5 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] text-xs font-semibold text-[#d9ac3c] focus:border-[#d9ac3c] outline-none cursor-pointer"
            title="Ir para mês específico"
          />
        </div>
      </div>

      {/* Quick Month History Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#ab9a86] flex items-center gap-1 mr-1 flex-none">
            <History className="w-3 h-3 text-[#d9ac3c]" /> Meses:
          </span>
          {quickMonths.map((qm) => {
            const isActive = qm.year === viewYear && qm.month === viewMonth;
            return (
              <button
                key={`${qm.year}-${qm.month}`}
                type="button"
                onClick={() => navigateToMonth(qm.year, qm.month)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 flex-none ${
                  isActive
                    ? 'bg-[#d9ac3c] text-black border-[#d9ac3c] shadow-sm'
                    : 'bg-[#160d0d] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#d9ac3c]/50'
                }`}
              >
                <span>{qm.label}</span>
                {qm.count > 0 && (
                  <span
                    className={`px-1 rounded text-[9px] tabular-nums ${
                      isActive ? 'bg-black/20 text-black' : 'bg-[#211312] text-[#d9ac3c]'
                    }`}
                  >
                    {qm.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 self-end sm:self-auto flex-none">
          <button
            type="button"
            onClick={() => handleStepMonth(-1)}
            className="p-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              navigateToMonth(nowDate.getFullYear(), nowDate.getMonth());
              setSelectedDate(todayIso);
            }}
            className="px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-bold text-[#d9ac3c] cursor-pointer"
          >
            Hoje
          </button>
          <button
            type="button"
            onClick={() => handleStepMonth(1)}
            className="p-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Month Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
        <div className="p-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
          <span className="text-[10px] text-[#ab9a86] uppercase block">Check-ins Agendados</span>
          <strong className="font-cinzel text-base text-[#6fa8bf] tabular-nums">
            {monthStats.checkinsCount}
          </strong>
        </div>
        <div className="p-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
          <span className="text-[10px] text-[#ab9a86] uppercase block">Treinos Intensos (🔥)</span>
          <strong className="font-cinzel text-base text-amber-400 tabular-nums">
            {monthStats.intenseCount}
          </strong>
        </div>
        <div className="p-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
          <span className="text-[10px] text-[#ab9a86] uppercase block">Concluídos</span>
          <strong className="font-cinzel text-base text-emerald-400 tabular-nums">
            {monthStats.completed} / {monthStats.scheduled}
          </strong>
        </div>
        <div className="p-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
          <span className="text-[10px] text-[#ab9a86] uppercase block">Competições / Testes</span>
          <strong className="font-cinzel text-base text-[#d9ac3c] tabular-nums">
            {monthStats.competitions}
          </strong>
        </div>
      </div>

      {/* Calendar Grid + Day Detail Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Monthly Grid */}
        <div className="lg:col-span-7 space-y-2">
          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS_PT.map((wd) => (
              <div key={wd} className="text-[10px] font-bold uppercase tracking-wider text-[#ab9a86] py-1">
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((dayNum, idx) => {
              if (dayNum === null) {
                return (
                  <div
                    key={`blank-${idx}`}
                    className="min-h-[58px] sm:min-h-[70px] rounded-xl bg-[#100808]/40 border border-[#3b1b18]/30"
                  />
                );
              }

              const dateStr = `${monthPrefix}-${String(dayNum).padStart(2, '0')}`;
              const ev = eventsByDate[dateStr];
              const isToday = dateStr === todayIso;
              const isSelected = dateStr === selectedDate;

              const workoutsCount = ev?.workouts.length || 0;
              const completedCount = ev?.workouts.filter((w) => w.status === 'concluido').length || 0;
              const intenseCount = ev?.workouts.filter((w) => w.isIntense).length || 0;
              const checkinsCount = ev?.checkins.length || 0;
              const compsCount = ev?.comps.length || 0;
              const hasAny = workoutsCount > 0 || checkinsCount > 0 || compsCount > 0 || (ev?.logs.length || 0) > 0;

              return (
                <button
                  key={dateStr}
                  type="button"
                  onClick={() => setSelectedDate(dateStr)}
                  className={`min-h-[58px] sm:min-h-[70px] p-1.5 rounded-xl border text-left flex flex-col justify-between transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#2a1912] border-[#d9ac3c] ring-1 ring-[#d9ac3c] shadow-md'
                      : isToday
                      ? 'bg-[#211312] border-[#d9ac3c]/70'
                      : hasAny
                      ? 'bg-[#180f0e] border-[#3b1b18] hover:border-[#d9ac3c]/50'
                      : 'bg-[#120a09] border-[#3b1b18]/60 hover:border-[#3b1b18]'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span
                      className={`text-[11px] font-bold tabular-nums leading-none ${
                        isSelected || isToday ? 'text-[#d9ac3c]' : hasAny ? 'text-[#f2e8d2]' : 'text-[#ab9a86]/75'
                      }`}
                    >
                      {dayNum}
                    </span>
                    <div className="flex items-center gap-0.5 text-[10px]">
                      {checkinsCount > 0 && <span title={`${checkinsCount} check-in(s)`}>📋</span>}
                      {intenseCount > 0 && <span title={`${intenseCount} treino(s) intenso(s)`}>🔥</span>}
                      {compsCount > 0 && (
                        <span title="Competição ou teste máximo">
                          {ev?.comps.some((comp) => comp.isMaxTest) ? '🏋️' : '🏆'}
                        </span>
                      )}
                    </div>
                  </div>

                  {hasAny && (
                    <div className="space-y-0.5 w-full">
                      <div className="flex flex-wrap items-center gap-1">
                        {checkinsCount > 0 && (
                          <span className="w-2 h-2 rounded-full bg-[#6fa8bf]" title="Check-in" />
                        )}
                        {intenseCount > 0 && (
                          <span className="w-2 h-2 rounded-full bg-amber-400" title="Treino Intenso" />
                        )}
                        {completedCount > 0 && (
                          <span className="w-2 h-2 rounded-full bg-emerald-400" title="Concluído" />
                        )}
                      </div>
                      <span className="hidden sm:block text-[9px] text-[#ab9a86] truncate tabular-nums">
                        {workoutsCount > 0 ? `${workoutsCount} tr.` : ''}
                        {checkinsCount > 0 ? ` · ${checkinsCount} check` : ''}
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1 text-[10px] text-[#ab9a86]">
            <span className="flex items-center gap-1">
              <i className="w-2 h-2 rounded-full bg-[#6fa8bf] inline-block" /> Check-in (📋)
            </span>
            <span className="flex items-center gap-1">
              <i className="w-2 h-2 rounded-full bg-amber-400 inline-block" /> Treino Intenso (🔥)
            </span>
            <span className="flex items-center gap-1">
              <i className="w-2 h-2 rounded-full bg-emerald-400 inline-block" /> Concluído
            </span>
          </div>
        </div>

        {/* Selected Date Agenda & Check-in Management */}
        <div className="lg:col-span-5 rounded-xl bg-[#140b0b] border border-[#3b1b18] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#3b1b18]">
            <div>
              <span className="text-[10px] uppercase tracking-wider font-bold text-[#d9ac3c] block">
                {selectedDate === todayIso ? 'Agenda de Hoje' : 'Detalhes da Data'}
              </span>
              <strong className="font-cinzel text-sm font-bold text-[#f2e8d2] tabular-nums">
                {formatDateBR(selectedDate)}
              </strong>
            </div>

            <div className="flex items-center gap-1">
              {nearestPrevDate && (
                <button
                  type="button"
                  onClick={() => jumpToDate(nearestPrevDate)}
                  className="px-2 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[10px] text-[#ab9a86] hover:text-[#d9ac3c] cursor-pointer"
                >
                  ‹ Anterior
                </button>
              )}
              {nearestNextDate && (
                <button
                  type="button"
                  onClick={() => jumpToDate(nearestNextDate)}
                  className="px-2 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[10px] text-[#ab9a86] hover:text-[#d9ac3c] cursor-pointer"
                >
                  Próximo ›
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-0.5">
            {/* Check-ins on Selected Date */}
            {selectedDayEvents.checkins.map((chk) => (
              <div
                key={chk.id}
                className="p-3 rounded-xl bg-[#121c22] border border-[#6fa8bf]/50 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#6fa8bf] flex items-center gap-1.5">
                    <ClipboardCheck className="w-4 h-4 text-[#6fa8bf]" />
                    <span>Check-in Agendado · {chk.student.name}</span>
                  </span>
                  {store && onUpdateStore && studentFilter !== 'all' && (
                    <button
                      type="button"
                      onClick={() => handleToggleCheckIn(chk.student.id)}
                      className="px-2 py-0.5 rounded bg-[#211312] border border-[#3b1b18] text-[10px] text-[#ab9a86] hover:text-[#f2e8d2]"
                    >
                      Remover
                    </button>
                  )}
                </div>
                <p className="text-[#f2e8d2] text-[11px]">
                  Dia de avaliação física, feedback de peso corporal e ajustes de periodização.
                </p>
              </div>
            ))}

            {/* Quick action to schedule check-in if student is filtered */}
            {store && onUpdateStore && studentFilter !== 'all' && (
              <div className="pt-1">
                {(() => {
                  const targetStudent = students.find((s) => s.id === studentFilter);
                  const isAlreadyCheckIn = targetStudent?.checkInDates?.includes(selectedDate);
                  return (
                    <button
                      type="button"
                      onClick={() => handleToggleCheckIn(studentFilter)}
                      className={`w-full py-2 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        isAlreadyCheckIn
                          ? 'bg-[#c0261c]/20 border-[#c0261c] text-[#f87171] hover:bg-[#c0261c]/30'
                          : 'bg-[#211514] border-[#6fa8bf]/50 text-[#6fa8bf] hover:bg-[#6fa8bf]/10'
                      }`}
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      <span>
                        {isAlreadyCheckIn ? 'Remover Check-in desta Data' : '📋 Agendar Check-in nesta Data'}
                      </span>
                    </button>
                  );
                })()}
              </div>
            )}

            {/* Competitions */}
            {selectedDayEvents.comps.map((comp) => (
              <div
                key={comp.id}
                className="p-3 rounded-xl bg-gradient-to-r from-[#2a1510] to-[#1a0d0b] border border-[#d9ac3c] text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#d9ac3c] flex items-center gap-1.5">
                    {comp.isMaxTest ? (
                      <Dumbbell className="w-3.5 h-3.5" />
                    ) : (
                      <Trophy className="w-3.5 h-3.5" />
                    )}
                    <span>{comp.isMaxTest ? 'Teste máximo' : 'Competição'} · {comp.student.name}</span>
                  </span>
                </div>
                <p className="text-[#f2e8d2] font-semibold">{comp.name}</p>
                {comp.location && <span className="text-[11px] text-[#ab9a86] block">{comp.location}</span>}
              </div>
            ))}

            {/* Workouts & Intense Workouts */}
            {selectedDayEvents.workouts.map((wk) => {
              const statusMeta = {
                concluido: {
                  label: 'Concluído',
                  cls: 'bg-emerald-950/70 text-emerald-300 border-emerald-600/50',
                  icon: CheckCircle2,
                },
                em_andamento: {
                  label: 'Em andamento',
                  cls: 'bg-amber-950/70 text-amber-300 border-amber-500/50',
                  icon: Clock,
                },
                agendado: {
                  label: 'Agendado',
                  cls: 'bg-[#211312] text-[#d9ac3c] border-[#d9ac3c]/50',
                  icon: CalendarIcon,
                },
                atrasado: {
                  label: 'Pendente',
                  cls: 'bg-[#401210] text-[#f87171] border-[#c0261c]/70',
                  icon: AlertCircle,
                },
              }[wk.status];
              const StatusIcon = statusMeta.icon;

              return (
                <div
                  key={wk.id}
                  className={`p-3 rounded-xl border transition-colors space-y-2 text-xs ${
                    wk.isIntense
                      ? 'bg-gradient-to-br from-[#24150b] to-[#160d0a] border-amber-500/60'
                      : 'bg-[#1c1110] border-[#3b1b18]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <strong className="text-[#f2e8d2] block leading-tight">{wk.student.name}</strong>
                        {wk.isIntense && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 inline-flex items-center gap-0.5">
                            <Flame className="w-3 h-3 text-amber-400" />
                            <span>Treino Intenso</span>
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-[#d9ac3c] font-semibold">
                        Semana {wk.weekIndex + 1} · Treino {wk.tab} ({wk.phase})
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border flex items-center gap-1 flex-none ${statusMeta.cls}`}
                    >
                      <StatusIcon className="w-3 h-3" />
                      <span>{statusMeta.label}</span>
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#3b1b18]/70">
                    <span className="text-[11px] text-[#ab9a86] tabular-nums flex items-center gap-1">
                      <Dumbbell className="w-3.5 h-3.5 text-[#d9ac3c]" />
                      {wk.exerciseCount} exerc. · {wk.doneSets}/{wk.totalSets} séries
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenWorkout(wk.student.id, wk.weekIndex, wk.tab)}
                      className="px-2.5 py-1 rounded-lg bg-[#d9ac3c] text-black font-bold text-[11px] hover:brightness-110 flex items-center gap-1 cursor-pointer"
                    >
                      <span>Abrir Treino</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Historical Logs */}
            {selectedDayEvents.logs.map((logEv) => (
              <div key={logEv.id} className="p-3 rounded-xl bg-[#141c22]/80 border border-[#6fa8bf]/40 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <strong className="text-[#f2e8d2] block leading-tight">{logEv.student.name}</strong>
                    <span className="text-[11px] text-[#6fa8bf] font-semibold">Histórico de Cargas Registrado</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenStudentView(logEv.student.id, 'evol')}
                    className="px-2.5 py-1 rounded-lg bg-[#211312] border border-[#6fa8bf]/50 hover:border-[#d9ac3c] text-[#6fa8bf] hover:text-[#d9ac3c] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <TrendingUp className="w-3 h-3" />
                    <span>Evolução</span>
                  </button>
                </div>

                <div className="space-y-1 pt-1 border-t border-[#3b1b18]/70">
                  {logEv.entries.map((entry, idx) => (
                    <div key={idx} className="flex items-center justify-between text-[11px] tabular-nums">
                      <span className="text-[#f2e8d2]">{entry.lift}</span>
                      <span className="text-[#ab9a86]">
                        <strong className="text-[#d9ac3c]">{entry.kg} kg</strong> × {entry.reps}{' '}
                        <span className="text-[10px] opacity-80">(~{entry.est1rm} kg 1RM)</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}

            {/* Empty Date State */}
            {selectedDayEvents.workouts.length === 0 &&
              selectedDayEvents.checkins.length === 0 &&
              selectedDayEvents.logs.length === 0 &&
              selectedDayEvents.comps.length === 0 && (
                <div className="p-6 text-center space-y-2.5 text-xs text-[#ab9a86]">
                  <CalendarIcon className="w-7 h-7 text-[#d9ac3c]/35 mx-auto" />
                  <p>Nenhum treino, check-in ou registro encontrado nesta data.</p>
                  <div className="flex flex-wrap justify-center gap-2 pt-1">
                    {nearestPrevDate && (
                      <button
                        type="button"
                        onClick={() => jumpToDate(nearestPrevDate)}
                        className="px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#d9ac3c] cursor-pointer"
                      >
                        ← Anterior ({formatDateBR(nearestPrevDate)})
                      </button>
                    )}
                    {nearestNextDate && (
                      <button
                        type="button"
                        onClick={() => jumpToDate(nearestNextDate)}
                        className="px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#d9ac3c] cursor-pointer"
                      >
                        Próximo ({formatDateBR(nearestNextDate)}) →
                      </button>
                    )}
                  </div>
                </div>
              )}
          </div>
        </div>
      </div>
    </div>
  );
};
