import { ExerciseLibraryItem, Student, WeekPeriod } from '../types';
import {
  e1,
  getExerciseLoad,
  isCardioExercise,
  isMobilityExercise,
  isRpgExercise,
  iso,
  parseExercisePrescription,
} from './calc';
import { isDiarioLogEntry } from '../components/DiarioBordo';

export interface WeekVolumeData {
  weekIndex: number;
  weekLabel: string;
  phase: string;
  intensityPct: number;
  prescribedVolumeKg: number;
  executedVolumeKg: number;
  prescribedTons: number;
  executedTons: number;
  isPublished: boolean;
  isFinished: boolean;
  exercisesCount: number;
  setsCount: number;
  executedSetsCount: number;
  repsCount: number;
}

export interface StudentVolumeSummary {
  studentId: string;
  studentName: string;
  studentMod: string;
  studentDivision?: string;
  photo: string | null;
  totalPrescribedVolumeKg: number;
  totalExecutedVolumeKg: number;
  totalPrescribedTons: number;
  totalExecutedTons: number;
  adherencePct: number;
  peakWeekIndex: number;
  peakVolumeKg: number;
  peakExecutedWeekIndex: number;
  peakExecutedVolumeKg: number;
  weeks: WeekVolumeData[];
}

export interface UnifiedPerformanceSession {
  dateISO: string;
  liftName: string;
  weight: number;
  reps: number;
  sets: number;
  e1rm: number;
  tonnageKg: number;
  avgRpe: number | null;
  source: 'log' | 'workout';
  weekIndex?: number;
  notes?: string;
}

const VALID_DATE_RE = /^\d{4}-\d{2}-\d{2}/;

export const resolveWeekReferenceDate = (
  student: Student,
  week: WeekPeriod,
  weekIndex: number
): string => {
  // 1. Scheduled workouts matching this weekIndex (latest scheduled date for this week)
  const schedDates = Object.entries(student.scheduledWorkouts || {})
    .filter(([, meta]) => meta && meta.weekIndex === weekIndex)
    .map(([dateStr]) => dateStr.slice(0, 10))
    .filter((d) => VALID_DATE_RE.test(d))
    .sort();
  if (schedDates.length > 0) {
    return schedDates[schedDates.length - 1];
  }

  // 2. Latest exercise execution timestamp (x.ku) inside this week
  const kuDates = (week.ex || [])
    .map((x) => (x.ku ? String(x.ku).slice(0, 10) : ''))
    .filter((d) => VALID_DATE_RE.test(d))
    .sort();
  if (kuDates.length > 0) {
    return kuDates[kuDates.length - 1];
  }

  // 3. Explicit week completion date if formatted as YYYY-MM-DD
  if (typeof week.fin === 'string' && VALID_DATE_RE.test(week.fin)) {
    return week.fin.slice(0, 10);
  }

  // 4. Plan start (student.ps) + weekIndex * 7 days
  const baseStr =
    student.ps && VALID_DATE_RE.test(student.ps)
      ? student.ps.slice(0, 10)
      : week.pub && VALID_DATE_RE.test(week.pub)
      ? week.pub.slice(0, 10)
      : '';

  if (baseStr) {
    const [y, m, d] = baseStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, (d || 1) + weekIndex * 7));
    return dt.toISOString().slice(0, 10);
  }

  // 5. Fallback spread backwards from today so weeks remain chronologically separated
  const totalWeeks = Math.max(1, (student.weeks || []).length);
  const offsetDays = (totalWeeks - 1 - weekIndex) * 7;
  const now = new Date();
  const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offsetDays));
  return dt.toISOString().slice(0, 10);
};

export const calculateStudentVolumeSummary = (
  student: Student,
  lib: ExerciseLibraryItem[]
): StudentVolumeSummary => {
  const weeksData: WeekVolumeData[] = (student.weeks || []).map((w, wIdx) => {
    let weekPrescribedKg = 0;
    let weekExecutedKg = 0;
    let weekSets = 0;
    let weekExecutedSets = 0;
    let weekReps = 0;
    const completedTabsSet = new Set(w.completedTabs || []);

    (w.ex || []).forEach((x) => {
      const isCardio = isCardioExercise(x.n, lib);
      const isMob = isMobilityExercise(x.n, lib) || isRpgExercise(x.n, lib);
      const parsed = parseExercisePrescription(x.sr, isCardio, isMob);

      if (parsed.isDuration) return;

      const sets = Math.max(1, parsed.setsCount || 1);
      const reps = Math.max(1, parsed.repsOrMinutes || 1);
      const load = getExerciseLoad(student, x);

      // Working sets volume
      const workingTonnage = sets * reps * load;
      weekPrescribedKg += workingTonnage;
      weekSets += sets;
      weekReps += sets * reps;

      // Warmup sets volume
      if (x.wl && x.wl.length > 0) {
        x.wl.forEach(([wKg, wR], wSetIdx) => {
          const wVol = (wKg || 0) * (wR || 0);
          weekPrescribedKg += wVol;
          if (x.dn?.[`w${wSetIdx}`]) {
            weekExecutedKg += wVol;
          }
        });
      }

      // Back-off sets volume
      if (x.bo && (x.bo.k || 0) > 0) {
        const boLoad = x.bo.k || 0;
        const boReps = Math.max(1, x.bo.n || 5);
        const boTonnage = boReps * boLoad;
        weekPrescribedKg += boTonnage;
        weekSets += 1;
        weekReps += boReps;
      }

      // Executed working sets (explicit checkmarks s0..sN, or completed tab/exercise/week)
      const doneWorkingKeys = Object.keys(x.dn || {}).filter(
        (k) => /^s\d+$/.test(k) && Boolean(x.dn?.[k])
      );
      const isMarkedComplete = Boolean(w.fin || x.fin || completedTabsSet.has(x.d));

      let doneCount = Math.min(sets, doneWorkingKeys.length);
      if (doneCount === 0 && isMarkedComplete) {
        doneCount = sets;
      }

      if (doneCount > 0) {
        weekExecutedSets += doneCount;
        weekExecutedKg += doneCount * reps * load;

        // Include back-off set if checked OR if whole exercise/week marked finished
        if (x.bo && (x.bo.k || 0) > 0 && (x.dn?.['b0'] || isMarkedComplete)) {
          const boLoad = x.bo.k || 0;
          const boReps = Math.max(1, x.bo.n || 5);
          weekExecutedKg += boReps * boLoad;
          weekExecutedSets += 1;
        }
      }
    });

    const isWeekDone = Boolean(
      w.fin ||
        ((w.tr || []).length > 0 && (w.tr || []).every((tab) => completedTabsSet.has(tab)))
    );

    return {
      weekIndex: wIdx,
      weekLabel: `Sem ${wIdx + 1}`,
      phase: w.ph || 'Acumulação',
      intensityPct: w.p || 0,
      prescribedVolumeKg: Math.round(weekPrescribedKg),
      executedVolumeKg: Math.round(weekExecutedKg),
      prescribedTons: +(weekPrescribedKg / 1000).toFixed(2),
      executedTons: +(weekExecutedKg / 1000).toFixed(2),
      isPublished: Boolean(w.pub),
      isFinished: isWeekDone,
      exercisesCount: (w.ex || []).length,
      setsCount: weekSets,
      executedSetsCount: weekExecutedSets,
      repsCount: weekReps,
    };
  });

  const totalPrescribed = weeksData.reduce((acc, w) => acc + w.prescribedVolumeKg, 0);
  const totalExecuted = weeksData.reduce((acc, w) => acc + w.executedVolumeKg, 0);
  const adherencePct =
    totalPrescribed > 0
      ? Math.min(100, Math.round((totalExecuted / totalPrescribed) * 100))
      : 0;

  let peakWeekIdx = 0;
  let peakKg = 0;
  let peakExecWeekIdx = 0;
  let peakExecKg = 0;
  weeksData.forEach((w) => {
    if (w.prescribedVolumeKg > peakKg) {
      peakKg = w.prescribedVolumeKg;
      peakWeekIdx = w.weekIndex;
    }
    if (w.executedVolumeKg > peakExecKg) {
      peakExecKg = w.executedVolumeKg;
      peakExecWeekIdx = w.weekIndex;
    }
  });

  return {
    studentId: student.id,
    studentName: student.name,
    studentMod: student.mod,
    studentDivision: student.division,
    photo: student.photo,
    totalPrescribedVolumeKg: totalPrescribed,
    totalExecutedVolumeKg: totalExecuted,
    totalPrescribedTons: +(totalPrescribed / 1000).toFixed(2),
    totalExecutedTons: +(totalExecuted / 1000).toFixed(2),
    adherencePct,
    peakWeekIndex: peakWeekIdx,
    peakVolumeKg: peakKg,
    peakExecutedWeekIndex: peakExecWeekIdx,
    peakExecutedVolumeKg: peakExecKg,
    weeks: weeksData,
  };
};

/**
 * Extracts chronological performance sessions combining:
 * 1) Explicit manual logs in `student.logs`
 * 2) Actual executed exercises from `student.weeks` (sets checked in `x.dn`, completed tabs/weeks, or load updates)
 */
export const extractUnifiedExerciseSessions = (
  student: Student,
  lib: ExerciseLibraryItem[] = []
): UnifiedPerformanceSession[] => {
  const sessions: UnifiedPerformanceSession[] = [];
  const manualKeys = new Set<string>();

  // 1. Explicit logs
  (student.logs || []).forEach((log) => {
    if (isDiarioLogEntry(log) || !log.k || log.k <= 0 || !log.d) return;
    const dateISO = String(log.d).slice(0, 10);
    if (!VALID_DATE_RE.test(dateISO)) return;
    const reps = Math.max(1, Math.round(Number(log.r) || 1));
    const sets = Math.max(1, Math.round(Number(log.sets) || 1));
    const weight = Number(log.k) || 0;
    const est = Math.round(e1(weight, reps) * 10) / 10;
    manualKeys.add(`${dateISO}::${log.l.trim().toLowerCase()}`);

    sessions.push({
      dateISO,
      liftName: log.l,
      weight,
      reps,
      sets,
      e1rm: est,
      tonnageKg: Math.round(weight * reps * sets),
      avgRpe: null,
      source: 'log',
      weekIndex: log.weekIndex,
      notes: log.notes,
    });
  });

  // 2. Executed workout exercises inside student.weeks
  (student.weeks || []).forEach((w, wIdx) => {
    const fallbackWeekDate = resolveWeekReferenceDate(student, w, wIdx);
    const completedTabsSet = new Set(w.completedTabs || []);

    (w.ex || []).forEach((x) => {
      const isCardio = isCardioExercise(x.n, lib);
      const isMob = isMobilityExercise(x.n, lib) || isRpgExercise(x.n, lib);
      const parsed = parseExercisePrescription(x.sr, isCardio, isMob);
      if (parsed.isDuration) return;

      const doneWorkingKeys = Object.keys(x.dn || {}).filter(
        (k) => /^s\d+$/.test(k) && Boolean(x.dn?.[k])
      );
      const isCompleted = Boolean(w.fin || x.fin || completedTabsSet.has(x.d));
      const hasExecution = doneWorkingKeys.length > 0 || isCompleted || Boolean(x.ku);
      if (!hasExecution) return;

      const load = getExerciseLoad(student, x);
      if (load <= 0) return;

      const sets = Math.max(1, x.actualSets || parsed.setsCount || 1);
      const executedSets =
        doneWorkingKeys.length > 0
          ? Math.min(sets, doneWorkingKeys.length)
          : isCompleted
          ? sets
          : x.actualSets || 1;
      const reps = Math.max(1, x.actualReps || parsed.repsOrMinutes || 1);

      const dateISO =
        x.ku && VALID_DATE_RE.test(String(x.ku)) ? String(x.ku).slice(0, 10) : fallbackWeekDate;

      // Average RPE recorded on this exercise
      const rpeVals = Object.values(x.rpe || {})
        .map(Number)
        .filter((n) => Number.isFinite(n) && n > 0);
      const avgRpe =
        rpeVals.length > 0
          ? Math.round((rpeVals.reduce((a, b) => a + b, 0) / rpeVals.length) * 10) / 10
          : null;

      let tonnageKg = executedSets * reps * load;
      if (x.bo && (x.bo.k || 0) > 0 && (x.dn?.['b0'] || isCompleted)) {
        tonnageKg += (x.bo.k || 0) * Math.max(1, x.bo.n || 5);
      }

      const est = Math.round(e1(load, reps) * 10) / 10;

      // Avoid double-adding tonnage if exact same date+exercise was also manually logged
      const dedupeKey = `${dateISO}::${x.n.trim().toLowerCase()}`;
      const duplicateManual = manualKeys.has(dedupeKey);

      sessions.push({
        dateISO,
        liftName: x.n,
        weight: Math.round(load * 10) / 10,
        reps,
        sets: executedSets,
        e1rm: est,
        tonnageKg: duplicateManual ? 0 : Math.round(tonnageKg),
        avgRpe,
        source: 'workout',
        weekIndex: wIdx,
        notes: x.studentNotes || x.fb?.t,
      });
    });
  });

  sessions.sort((a, b) => (a.dateISO < b.dateISO ? -1 : a.dateISO > b.dateISO ? 1 : 0));
  return sessions;
};

export const getTodayIsoSafe = (): string => iso(new Date());
