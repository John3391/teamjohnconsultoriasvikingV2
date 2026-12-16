import { ExerciseLibraryItem, Student, WeekPeriod } from '../types';
import {
  LIFTS,
  e1,
  findExerciseLibraryItem,
  getExerciseLoad,
  getStudentLoadRoundingStep,
  isCardioExercise,
  isMobilityExercise,
  isRpgExercise,
  iso,
  parseExercisePrescription,
  resolveTopSetBackOffConfig,
} from './calc';
import { isDiarioLogEntry } from '../components/DiarioBordo';

export interface WeekExerciseDetail {
  name: string;
  muscleGroup: string;
  load: number;
  setsPrescribed: number;
  setsExecuted: number;
  reps: number;
  prescribedVolumeKg: number;
  executedVolumeKg: number;
  avgRpe: number | null;
  isFinished: boolean;
}

export interface ExerciseAggregateDetail {
  name: string;
  muscleGroup: string;
  sessionsCount: number;
  maxLoadKg: number;
  bestE1rmKg: number;
  setsPrescribed: number;
  setsExecuted: number;
  prescribedVolumeKg: number;
  executedVolumeKg: number;
  adherencePct: number;
  avgRpe: number | null;
}

export interface MuscleGroupVolumeDetail {
  group: string;
  prescribedVolumeKg: number;
  executedVolumeKg: number;
  setsPrescribed: number;
  setsExecuted: number;
  adherencePct: number;
}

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
  avgRpe: number | null;
  rpeSamplesCount: number;
  totalTabsCount: number;
  completedTabsCount: number;
  exercises: WeekExerciseDetail[];
}

export interface StudentVolumeSummary {
  studentId: string;
  studentName: string;
  studentMod: string;
  studentDivision?: string;
  photo: string | null;
  bw: number;
  rm: Record<string, number>;
  sbdTotal: number;
  lastWorkoutDate?: string;
  lastWorkoutTime?: string;
  totalPrescribedVolumeKg: number;
  totalExecutedVolumeKg: number;
  totalPrescribedTons: number;
  totalExecutedTons: number;
  adherencePct: number;
  totalSetsPrescribed: number;
  totalSetsExecuted: number;
  totalRepsPrescribed: number;
  avgRpe: number | null;
  avgIntensityPct: number | null;
  finishedWeeksCount: number;
  publishedWeeksCount: number;
  peakWeekIndex: number;
  peakVolumeKg: number;
  peakExecutedWeekIndex: number;
  peakExecutedVolumeKg: number;
  weeks: WeekVolumeData[];
  exerciseBreakdown: ExerciseAggregateDetail[];
  muscleGroupVolume: MuscleGroupVolumeDetail[];
}

const resolveExerciseMuscleGroup = (name: string, lib: ExerciseLibraryItem[]): string => {
  const found = findExerciseLibraryItem(name, lib);
  if (found?.g) return found.g;
  const low = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (/agach|squat|leg|hack|extensora|flexora|panturrilha|passada|bulgaro/.test(low)) return 'Pernas';
  if (/supino|bench|crucifixo|peito|crossover|peck/.test(low)) return 'Peito';
  if (/terra|deadlift|remada|puxada|pulldown|barra fixa|stiff|serrote|dorsal/.test(low)) return 'Costas';
  if (/desenvolvimento|militar|elevacao lateral|ombro|face pull/.test(low)) return 'Ombros';
  if (/rosca|biceps|martelo|scott/.test(low)) return 'Bíceps';
  if (/triceps|testa|frances|corda|mergulho/.test(low)) return 'Tríceps';
  if (/abdom|prancha|core/.test(low)) return 'Core';
  return 'Geral';
};

export interface UnifiedPerformanceSession {
  dateISO: string;
  liftName: string;
  weight: number;
  reps: number;
  sets: number;
  e1rm: number;
  tonnageKg: number;
  avgRpe: number | null;
  source: 'log' | 'workout' | 'assessment';
  weekIndex?: number;
  notes?: string;
}

const VALID_DATE_RE = /^\d{4}-\d{2}-\d{2}/;

export const recordLoadAssessment = (
  student: Student,
  liftName: string,
  loadKg: number,
  dateISO = iso(new Date())
): void => {
  const date = String(dateISO).slice(0, 10);
  const dateValue = new Date(`${date}T00:00:00.000Z`);
  if (
    !liftName.trim() ||
    !Number.isFinite(loadKg) ||
    loadKg <= 0 ||
    !VALID_DATE_RE.test(date) ||
    Number.isNaN(dateValue.getTime()) ||
    dateValue.toISOString().slice(0, 10) !== date
  ) {
    return;
  }

  const roundedLoad = Math.round(loadKg * 10) / 10;
  const logs = Array.isArray(student.logs) ? [...student.logs] : [];
  const existingIndex = logs.findIndex(
    (log) =>
      log.source === 'assessment' &&
      log.d === date &&
      log.l.trim().toLowerCase() === liftName.trim().toLowerCase()
  );
  const assessment = {
    d: date,
    l: liftName.trim(),
    k: roundedLoad,
    r: 1,
    source: 'assessment' as const,
  };

  if (existingIndex >= 0) {
    logs[existingIndex] = { ...logs[existingIndex], ...assessment };
  } else {
    logs.push(assessment);
  }

  logs.sort((a, b) => a.d.localeCompare(b.d) || a.l.localeCompare(b.l));
  student.rm = { ...(student.rm || {}), [liftName.trim()]: roundedLoad };
  student.logs = logs;
};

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

  // 3. Matching workoutNotifications completedAt for this weekIndex
  const notifDates = (student.workoutNotifications || [])
    .filter((n) => n && n.weekIndex === weekIndex && n.completedAt)
    .map((n) => String(n.completedAt).slice(0, 10))
    .filter((d) => VALID_DATE_RE.test(d))
    .sort();
  if (notifDates.length > 0) {
    return notifDates[notifDates.length - 1];
  }

  // 4. Explicit week completion date if formatted as YYYY-MM-DD
  if (typeof week.fin === 'string' && VALID_DATE_RE.test(week.fin)) {
    return week.fin.slice(0, 10);
  }

  // 5. Plan start (student.ps) + weekIndex * 7 days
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

  // 6. Fallback spread backwards from today so weeks remain chronologically separated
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
  const exerciseMap = new Map<
    string,
    {
      name: string;
      muscleGroup: string;
      sessionsCount: number;
      maxLoadKg: number;
      bestE1rmKg: number;
      setsPrescribed: number;
      setsExecuted: number;
      prescribedVolumeKg: number;
      executedVolumeKg: number;
      rpeValues: number[];
    }
  >();

  const muscleMap = new Map<
    string,
    {
      group: string;
      prescribedVolumeKg: number;
      executedVolumeKg: number;
      setsPrescribed: number;
      setsExecuted: number;
    }
  >();

  const allRpeValues: number[] = [];

  const weeksData: WeekVolumeData[] = (student.weeks || []).map((w, wIdx) => {
    let weekPrescribedKg = 0;
    let weekExecutedKg = 0;
    let weekSets = 0;
    let weekExecutedSets = 0;
    let weekReps = 0;
    const weekRpeValues: number[] = [];
    const weekExercises: WeekExerciseDetail[] = [];
    const completedTabsSet = new Set(w.completedTabs || []);

    (w.ex || []).forEach((x) => {
      const isCardio = isCardioExercise(x.n, lib);
      const isMob = isMobilityExercise(x.n, lib) || isRpgExercise(x.n, lib);
      const parsed = parseExercisePrescription(x.sr, isCardio, isMob);

      if (parsed.isDuration) return;

      const sets = Math.max(1, parsed.setsCount || 1);
      const reps = Math.max(1, parsed.repsOrMinutes || 1);
      const prescribedLoad = getExerciseLoad(student, x);
      const load =
        typeof x.actualLoadKg === 'number' && Number.isFinite(x.actualLoadKg) && x.actualLoadKg > 0
          ? x.actualLoadKg
          : prescribedLoad;
      const muscleGroup = resolveExerciseMuscleGroup(x.n, lib);

      let exPrescribedKg = sets * reps * prescribedLoad;
      let exExecutedKg = 0;
      let exTotalSets = sets;

      // Working sets volume
      weekPrescribedKg += exPrescribedKg;
      weekSets += sets;
      weekReps += sets * reps;

      // Warmup sets volume
      if (x.wl && x.wl.length > 0) {
        x.wl.forEach(([wKg, wR], wSetIdx) => {
          const wVol = (wKg || 0) * (wR || 0);
          weekPrescribedKg += wVol;
          exPrescribedKg += wVol;
          if (x.dn?.[`w${wSetIdx}`]) {
            weekExecutedKg += wVol;
            exExecutedKg += wVol;
          }
        });
      }

      // Back-off sets volume (supports both Top Set + Back-off and failure-added back-offs)
      const boCfg = resolveTopSetBackOffConfig(
        student,
        x,
        load,
        reps,
        getStudentLoadRoundingStep(student)
      );
      if (boCfg.enabled && boCfg.kg > 0) {
        const boLoad = boCfg.kg;
        const boReps = Math.max(1, boCfg.reps || 3);
        const boSetsCount = Math.max(1, boCfg.sets || 1);
        const boTonnage = boSetsCount * boReps * boLoad;
        weekPrescribedKg += boTonnage;
        exPrescribedKg += boTonnage;
        weekSets += boSetsCount;
        exTotalSets += boSetsCount;
        weekReps += boSetsCount * boReps;
      }

      // Executed working sets (explicit checkmarks s0..sN, logged RPE s0..sN, or completed tab/exercise/week)
      const doneWorkingKeys = Object.keys(x.dn || {}).filter(
        (k) => /^s\d+$/.test(k) && Boolean(x.dn?.[k])
      );
      const rpeWorkingKeys = Object.keys(x.rpe || {}).filter(
        (k) => /^s\d+$/.test(k) && Number(x.rpe?.[k]) >= 1
      );
      const isMarkedComplete = Boolean(w.fin || x.fin || completedTabsSet.has(x.d));
      const execReps = Math.max(1, x.actualReps || reps);

      let doneCount = Math.min(sets, Math.max(doneWorkingKeys.length, rpeWorkingKeys.length));
      if (doneCount === 0 && isMarkedComplete) {
        doneCount = x.actualSets && x.actualSets > 0 ? Math.min(sets, x.actualSets) : sets;
      }

      let exDoneSets = doneCount;
      if (doneCount > 0) {
        weekExecutedSets += doneCount;
        const doneVol = doneCount * execReps * load;
        weekExecutedKg += doneVol;
        exExecutedKg += doneVol;
      }

      if (boCfg.enabled && boCfg.kg > 0) {
        const boSetsCount = Math.max(1, boCfg.sets || 1);
        const boDoneKeys = Array.from({ length: boSetsCount }, (_, bIdx) => `b${bIdx}`).filter(
          (k) => Boolean(x.dn?.[k]) || Number(x.rpe?.[k]) >= 1
        );
        const boDoneCount =
          isMarkedComplete && boDoneKeys.length === 0 ? boSetsCount : boDoneKeys.length;
        if (boDoneCount > 0) {
          const boLoad = boCfg.kg;
          const boReps = Math.max(1, boCfg.reps || 3);
          const boDoneVol = boDoneCount * boReps * boLoad;
          weekExecutedKg += boDoneVol;
          exExecutedKg += boDoneVol;
          weekExecutedSets += boDoneCount;
          exDoneSets += boDoneCount;
        }
      }

      // Collect RPE values
      const exRpes = Object.values(x.rpe || {})
        .map(Number)
        .filter((n) => Number.isFinite(n) && n >= 1 && n <= 10);
      if (exRpes.length > 0) {
        weekRpeValues.push(...exRpes);
        allRpeValues.push(...exRpes);
      }
      const exAvgRpe =
        exRpes.length > 0
          ? Math.round((exRpes.reduce((a, b) => a + b, 0) / exRpes.length) * 10) / 10
          : null;

      weekExercises.push({
        name: x.n,
        muscleGroup,
        load: Math.round(load * 10) / 10,
        setsPrescribed: exTotalSets,
        setsExecuted: exDoneSets,
        reps,
        prescribedVolumeKg: Math.round(exPrescribedKg),
        executedVolumeKg: Math.round(exExecutedKg),
        avgRpe: exAvgRpe,
        isFinished: isMarkedComplete || exDoneSets >= exTotalSets,
      });

      // Aggregate per exercise
      const exKey = x.n.trim().toLowerCase();
      const prevEx = exerciseMap.get(exKey) || {
        name: x.n,
        muscleGroup,
        sessionsCount: 0,
        maxLoadKg: 0,
        bestE1rmKg: 0,
        setsPrescribed: 0,
        setsExecuted: 0,
        prescribedVolumeKg: 0,
        executedVolumeKg: 0,
        rpeValues: [],
      };
      prevEx.sessionsCount += 1;
      prevEx.maxLoadKg = Math.max(prevEx.maxLoadKg, Math.round(load * 10) / 10);
      const est1rm = load > 0 ? Math.round(e1(load, reps) * 10) / 10 : 0;
      prevEx.bestE1rmKg = Math.max(prevEx.bestE1rmKg, est1rm);
      prevEx.setsPrescribed += exTotalSets;
      prevEx.setsExecuted += exDoneSets;
      prevEx.prescribedVolumeKg += Math.round(exPrescribedKg);
      prevEx.executedVolumeKg += Math.round(exExecutedKg);
      if (exRpes.length > 0) prevEx.rpeValues.push(...exRpes);
      exerciseMap.set(exKey, prevEx);

      // Aggregate per muscle group
      const prevGrp = muscleMap.get(muscleGroup) || {
        group: muscleGroup,
        prescribedVolumeKg: 0,
        executedVolumeKg: 0,
        setsPrescribed: 0,
        setsExecuted: 0,
      };
      prevGrp.prescribedVolumeKg += Math.round(exPrescribedKg);
      prevGrp.executedVolumeKg += Math.round(exExecutedKg);
      prevGrp.setsPrescribed += exTotalSets;
      prevGrp.setsExecuted += exDoneSets;
      muscleMap.set(muscleGroup, prevGrp);
    });

    const totalTabsCount = (w.tr || []).length;
    const completedTabsCount = (w.tr || []).filter((tab) => completedTabsSet.has(tab)).length;
    const isWeekDone = Boolean(
      w.fin || (totalTabsCount > 0 && completedTabsCount >= totalTabsCount)
    );
    const weekAvgRpe =
      weekRpeValues.length > 0
        ? Math.round((weekRpeValues.reduce((a, b) => a + b, 0) / weekRpeValues.length) * 10) / 10
        : null;

    const pctExercises = (w.ex || []).filter((item) => (Number(item.p) || 0) > 0);
    const effectiveIntensityPct =
      pctExercises.length > 0
        ? Math.round(
            (pctExercises.reduce((sum, item) => sum + (Number(item.p) || 0), 0) /
              pctExercises.length) *
              10
          ) / 10
        : w.p || 0;

    return {
      weekIndex: wIdx,
      weekLabel: `Sem ${wIdx + 1}`,
      phase: w.ph || 'Acumulação',
      intensityPct: effectiveIntensityPct,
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
      avgRpe: weekAvgRpe,
      rpeSamplesCount: weekRpeValues.length,
      totalTabsCount,
      completedTabsCount,
      exercises: weekExercises,
    };
  });

  const totalPrescribed = weeksData.reduce((acc, w) => acc + w.prescribedVolumeKg, 0);
  const totalExecuted = weeksData.reduce((acc, w) => acc + w.executedVolumeKg, 0);
  const totalSetsPrescribed = weeksData.reduce((acc, w) => acc + w.setsCount, 0);
  const totalSetsExecuted = weeksData.reduce((acc, w) => acc + w.executedSetsCount, 0);
  const totalRepsPrescribed = weeksData.reduce((acc, w) => acc + w.repsCount, 0);
  const finishedWeeksCount = weeksData.filter((w) => w.isFinished).length;
  const publishedWeeksCount = weeksData.filter((w) => w.isPublished).length;
  const adherencePct =
    totalPrescribed > 0
      ? Math.min(100, Math.round((totalExecuted / totalPrescribed) * 100))
      : 0;

  const avgRpe =
    allRpeValues.length > 0
      ? Math.round((allRpeValues.reduce((a, b) => a + b, 0) / allRpeValues.length) * 10) / 10
      : null;

  const intensityWeeks = weeksData.filter((w) => w.intensityPct > 0);
  const avgIntensityPct =
    intensityWeeks.length > 0
      ? Math.round(
          intensityWeeks.reduce((acc, w) => acc + w.intensityPct, 0) / intensityWeeks.length
        )
      : null;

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

  const exerciseBreakdown: ExerciseAggregateDetail[] = Array.from(exerciseMap.values())
    .map((ex) => ({
      name: ex.name,
      muscleGroup: ex.muscleGroup,
      sessionsCount: ex.sessionsCount,
      maxLoadKg: ex.maxLoadKg,
      bestE1rmKg: ex.bestE1rmKg,
      setsPrescribed: ex.setsPrescribed,
      setsExecuted: ex.setsExecuted,
      prescribedVolumeKg: ex.prescribedVolumeKg,
      executedVolumeKg: ex.executedVolumeKg,
      adherencePct:
        ex.prescribedVolumeKg > 0
          ? Math.min(100, Math.round((ex.executedVolumeKg / ex.prescribedVolumeKg) * 100))
          : 0,
      avgRpe:
        ex.rpeValues.length > 0
          ? Math.round((ex.rpeValues.reduce((a, b) => a + b, 0) / ex.rpeValues.length) * 10) / 10
          : null,
    }))
    .sort((a, b) => b.prescribedVolumeKg - a.prescribedVolumeKg);

  const muscleGroupVolume: MuscleGroupVolumeDetail[] = Array.from(muscleMap.values())
    .map((g) => ({
      ...g,
      adherencePct:
        g.prescribedVolumeKg > 0
          ? Math.min(100, Math.round((g.executedVolumeKg / g.prescribedVolumeKg) * 100))
          : 0,
    }))
    .sort((a, b) => b.prescribedVolumeKg - a.prescribedVolumeKg);

  const sbdTotal = LIFTS.reduce((sum, lift) => sum + (Number(student.rm?.[lift]) || 0), 0);

  return {
    studentId: student.id,
    studentName: student.name,
    studentMod: student.mod,
    studentDivision: student.division,
    photo: student.photo,
    bw: student.bw || 0,
    rm: student.rm || {},
    sbdTotal: Math.round(sbdTotal * 10) / 10,
    lastWorkoutDate: student.lastWorkoutDate,
    lastWorkoutTime: student.lastWorkoutTime,
    totalPrescribedVolumeKg: totalPrescribed,
    totalExecutedVolumeKg: totalExecuted,
    totalPrescribedTons: +(totalPrescribed / 1000).toFixed(2),
    totalExecutedTons: +(totalExecuted / 1000).toFixed(2),
    adherencePct,
    totalSetsPrescribed,
    totalSetsExecuted,
    totalRepsPrescribed,
    avgRpe,
    avgIntensityPct,
    finishedWeeksCount,
    publishedWeeksCount,
    peakWeekIndex: peakWeekIdx,
    peakVolumeKg: peakKg,
    peakExecutedWeekIndex: peakExecWeekIdx,
    peakExecutedVolumeKg: peakExecKg,
    weeks: weeksData,
    exerciseBreakdown,
    muscleGroupVolume,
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
    const isAssessment = log.source === 'assessment';
    if (!isAssessment) {
      manualKeys.add(`${dateISO}::${log.l.trim().toLowerCase()}`);
    }

    sessions.push({
      dateISO,
      liftName: log.l,
      weight,
      reps,
      sets,
      e1rm: est,
      tonnageKg: isAssessment ? 0 : Math.round(weight * reps * sets),
      avgRpe: null,
      source: isAssessment ? 'assessment' : 'log',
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
      const rpeWorkingKeys = Object.keys(x.rpe || {}).filter(
        (k) => /^s\d+$/.test(k) && Number(x.rpe?.[k]) >= 1
      );
      const recordedSetCount = Math.max(doneWorkingKeys.length, rpeWorkingKeys.length);
      const isCompleted = Boolean(w.fin || x.fin || completedTabsSet.has(x.d));
      const hasExecution = recordedSetCount > 0 || isCompleted || Boolean(x.ku);
      if (!hasExecution) return;

      const prescribedLoad = getExerciseLoad(student, x);
      const load =
        typeof x.actualLoadKg === 'number' && Number.isFinite(x.actualLoadKg) && x.actualLoadKg > 0
          ? x.actualLoadKg
          : prescribedLoad;
      if (load <= 0) return;

      const sets = Math.max(1, x.actualSets || parsed.setsCount || 1);
      const executedSets =
        recordedSetCount > 0
          ? Math.min(sets, recordedSetCount)
          : isCompleted
          ? sets
          : x.actualSets || 1;
      const reps = Math.max(1, x.actualReps || parsed.repsOrMinutes || 1);

      const matchingNotif = (student.workoutNotifications || []).find(
        (n) => n && n.weekIndex === wIdx && n.tab === x.d && VALID_DATE_RE.test(String(n.completedAt))
      );
      const dateISO =
        x.ku && VALID_DATE_RE.test(String(x.ku))
          ? String(x.ku).slice(0, 10)
          : matchingNotif
          ? String(matchingNotif.completedAt).slice(0, 10)
          : fallbackWeekDate;

      // Average RPE recorded on this exercise
      const rpeVals = Object.values(x.rpe || {})
        .map(Number)
        .filter((n) => Number.isFinite(n) && n > 0);
      const avgRpe =
        rpeVals.length > 0
          ? Math.round((rpeVals.reduce((a, b) => a + b, 0) / rpeVals.length) * 10) / 10
          : null;

      let tonnageKg = executedSets * reps * load;
      const boSessionCfg = resolveTopSetBackOffConfig(
        student,
        x,
        load,
        reps,
        getStudentLoadRoundingStep(student)
      );
      if (boSessionCfg.enabled && boSessionCfg.kg > 0) {
        const boSetsCount = Math.max(1, boSessionCfg.sets || 1);
        const boDoneCount = isCompleted
          ? boSetsCount
          : Array.from({ length: boSetsCount }, (_, bIdx) => `b${bIdx}`).filter(
              (k) => Boolean(x.dn?.[k]) || Number(x.rpe?.[k]) >= 1
            ).length;
        if (boDoneCount > 0) {
          tonnageKg += boDoneCount * boSessionCfg.kg * Math.max(1, boSessionCfg.reps || 3);
        }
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
