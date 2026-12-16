import {
  ExerciseLibraryItem,
  ExerciseSetItem,
  PhaseType,
  ProgressionIdeaCategory,
  Student,
  StudentLoadChangeEntry,
  WeekPeriod,
} from '../types';
import {
  getExerciseLoad,
  getExerciseRecordedRpeStats,
  getResolvedExerciseRM,
  getStudentLoadRoundingStep,
  isCardioExercise,
  isMobilityExercise,
  isPercentCapableExercise,
  isRpgExercise,
  parseExercisePrescription,
  roundToStep,
} from './calc';
import { calculateStudentVolumeSummary, extractUnifiedExerciseSessions } from './performance';
import { isDiarioLogEntry } from '../components/DiarioBordo';

export type FatigueLevel = 'ok' | 'atencao' | 'critico';

export interface WeekFatigueReport {
  weekIndex: number;
  blockId: string;
  blockName: string;
  phase: PhaseType;
  level: FatigueLevel;
  score: number;
  avgRpe: number | null;
  maxRpe: number | null;
  highRpeSetsCount: number;
  failureCount: number;
  fatigueNotesCount: number;
  consecutiveHardWeeks: number;
  volumeSpikePct: number | null;
  loadRegressionCount: number;
  reasons: string[];
  headline: string;
  coachAction: string;
  studentGuidance: string;
}

export interface BlockFatigueReport {
  blockId: string;
  blockName: string;
  weekIndices: number[];
  level: FatigueLevel;
  score: number;
  avgRpe: number | null;
  maxRpe: number | null;
  failureCount: number;
  highRpeWeeksCount: number;
  nonDeloadStreak: number;
  hasDeloadWeek: boolean;
  recentSubjectiveFatigue: number | null;
  recentSleepScore: number | null;
  recentReadiness: number | null;
  needsDeload: boolean;
  reasons: string[];
  headline: string;
  coachAction: string;
  studentGuidance: string;
}

export interface StudentFatigueOverview {
  blocks: BlockFatigueReport[];
  weeksByIndex: Record<number, WeekFatigueReport>;
  blockByWeekIndex: Record<number, BlockFatigueReport>;
  highestLevel: FatigueLevel;
  highestScore: number;
  alertBlocksCount: number;
  criticalBlocksCount: number;
}

export interface ExerciseBlockFatigueAlert {
  level: 'atencao' | 'critico';
  title: string;
  message: string;
  tip: string;
  isMethodologyBlock: boolean;
}

export interface ProgressionIdea {
  id: string;
  studentId: string;
  studentName: string;
  studentMod: string;
  exerciseName: string;
  weekIndex: number;
  exerciseIndex: number;
  tab: string;
  blockName: string;
  phase: string;
  isPercentLift: boolean;
  category: ProgressionIdeaCategory;
  priority: 'alta' | 'media' | 'baixa';
  currentLoadKg: number;
  currentPct: number;
  currentSets: number;
  currentReps: number;
  suggestedLoadKg?: number;
  suggestedPct?: number;
  suggestedReps?: string;
  suggestedSets?: number;
  avgRpe: number | null;
  targetRpe: number;
  fatigueLevel: FatigueLevel;
  lastUpdatedISO: string;
  headline: string;
  rationale: string;
  studentMessage: string;
  hasExistingSuggestion: boolean;
}

export interface SentProgressionMonitorItem {
  id: string;
  studentId: string;
  studentName: string;
  exerciseName: string;
  weekIndex: number;
  exerciseIndex: number;
  tab: string;
  category: ProgressionIdeaCategory;
  text: string;
  suggestedLoadKg?: number;
  suggestedReps?: string;
  suggestedSets?: number;
  date: string;
  status: 'aplicada' | 'vista' | 'aguardando';
  appliedAt?: string;
  currentLoadKg: number;
}

export interface CloudLoadChangeMonitorItem extends StudentLoadChangeEntry {
  studentId: string;
  studentName: string;
  studentMod: string;
  deltaKg: number;
}

export const PROGRESSION_CATEGORY_META: Record<
  ProgressionIdeaCategory,
  {
    label: string;
    shortLabel: string;
    badgeBg: string;
    badgeBorder: string;
    textColor: string;
    description: string;
  }
> = {
  increase_load: {
    label: 'Aumentar Carga',
    shortLabel: 'Subir Carga',
    badgeBg: 'bg-emerald-500/15',
    badgeBorder: 'border-emerald-500/45',
    textColor: 'text-emerald-300',
    description: 'Progressão de peso (+kg ou +%1RM) com técnica consolidada',
  },
  increase_reps: {
    label: 'Aumentar Repetições',
    shortLabel: 'Subir Reps',
    badgeBg: 'bg-sky-500/15',
    badgeBorder: 'border-sky-500/45',
    textColor: 'text-sky-300',
    description: 'Dupla progressão: adicionar +1 a +2 reps antes de subir o peso',
  },
  increase_sets: {
    label: 'Aumentar Volume / Séries',
    shortLabel: '+ Séries',
    badgeBg: 'bg-[#d9ac3c]/15',
    badgeBorder: 'border-[#d9ac3c]/50',
    textColor: 'text-[#e8c056]',
    description: 'Adicionar 1 série de trabalho em fase de acumulação controlada',
  },
  technique_density: {
    label: 'Técnica / Pausa / Densidade',
    shortLabel: 'Técnica',
    badgeBg: 'bg-purple-500/15',
    badgeBorder: 'border-purple-500/45',
    textColor: 'text-purple-300',
    description: 'Consolidar carga atual refinando pausa, cadência ou descanso',
  },
  deload_reduce: {
    label: 'Reduzir Carga / Deload',
    shortLabel: 'Deload',
    badgeBg: 'bg-amber-500/15',
    badgeBorder: 'border-amber-500/50',
    textColor: 'text-amber-300',
    description: 'Alívio preventivo de carga/volume para controlar fadiga e não ceder',
  },
};

const HIGH_STRESS_METHODS = new Set([
  'Cluster Set',
  'Myo-Reps',
  'Drop Set',
  'Rest-Pause',
  'Bi-Set / Super-Set',
  'Tri-Set',
  'Pré-Exaustão',
  'Top Set + Back-off',
  'Wave Loading',
  'AMRAP',
]);

const FATIGUE_NOTE_REGEX =
  /fadig|exaust|cansad|dor|pesad[oa]|cedend|cedeu|sem for[çc]a|travou|queimad|sobrecarg|lombar|joelho|ombro|inflama|estaf/i;

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

const round1 = (n: number) => Math.round(n * 10) / 10;

export const getEffectiveExecutedLoadKg = (student: Student, ex: ExerciseSetItem): number => {
  if (typeof ex.actualLoadKg === 'number' && Number.isFinite(ex.actualLoadKg) && ex.actualLoadKg > 0) {
    return round1(ex.actualLoadKg);
  }
  return round1(getExerciseLoad(student, ex));
};

const getRecentRecoverySignals = (student: Student) => {
  const cutoffMs = Date.now() - 14 * 86400_000;

  // Health logs (fatigue 1-10, sleep 1-10)
  const recentHealth = (student.healthLogs || [])
    .filter((h) => {
      if (!h?.d) return false;
      const t = new Date(`${h.d.slice(0, 10)}T12:00:00`).getTime();
      return Number.isFinite(t) && t >= cutoffMs;
    })
    .slice(-5);

  const avgHealthFatigue =
    recentHealth.length > 0
      ? round1(recentHealth.reduce((acc, h) => acc + (Number(h.fatigue) || 0), 0) / recentHealth.length)
      : null;
  const avgHealthSleep =
    recentHealth.length > 0
      ? round1(recentHealth.reduce((acc, h) => acc + (Number(h.sleep) || 0), 0) / recentHealth.length)
      : null;

  // Diario de Bordo logs (readiness 1-5, stressLevel 1-5, sleepQuality 1-5)
  const recentDiario = (student.logs || [])
    .filter((l) => {
      if (!isDiarioLogEntry(l) || !l.d) return false;
      const t = new Date(`${l.d.slice(0, 10)}T12:00:00`).getTime();
      return Number.isFinite(t) && t >= cutoffMs;
    })
    .slice(-5);

  const readinessVals = recentDiario
    .map((l) => Number(l.readiness))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 5);
  const stressVals = recentDiario
    .map((l) => Number(l.stressLevel))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 5);
  const sleepQVals = recentDiario
    .map((l) => Number(l.sleepQuality))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 5);

  const avgReadiness =
    readinessVals.length > 0
      ? round1(readinessVals.reduce((a, b) => a + b, 0) / readinessVals.length)
      : null;
  const avgStress =
    stressVals.length > 0
      ? round1(stressVals.reduce((a, b) => a + b, 0) / stressVals.length)
      : null;
  const avgSleepQuality =
    sleepQVals.length > 0
      ? round1(sleepQVals.reduce((a, b) => a + b, 0) / sleepQVals.length)
      : null;

  return {
    avgHealthFatigue,
    avgHealthSleep,
    avgReadiness,
    avgStress,
    avgSleepQuality,
  };
};

interface BlockGroup {
  blockId: string;
  blockName: string;
  weekIndices: number[];
}

const groupWeeksIntoBlocks = (weeks: WeekPeriod[]): BlockGroup[] => {
  if (!weeks || weeks.length === 0) return [];
  const hasExplicitCycles = weeks.some((w) => Boolean(w.cy?.trim()));

  if (hasExplicitCycles) {
    const groups: BlockGroup[] = [];
    weeks.forEach((w, idx) => {
      const label = w.cy?.trim() || 'Bloco Principal';
      const last = groups[groups.length - 1];
      if (last && last.blockName === label) {
        last.weekIndices.push(idx);
      } else {
        groups.push({
          blockId: `blk_${groups.length}_${label.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
          blockName: label,
          weekIndices: [idx],
        });
      }
    });
    return groups;
  }

  // When no cycle labels exist, split into logical 4-week mesocycle blocks (or single block if <= 5 weeks)
  if (weeks.length <= 5) {
    return [
      {
        blockId: 'blk_0_principal',
        blockName: 'Bloco Atual',
        weekIndices: weeks.map((_, idx) => idx),
      },
    ];
  }

  const groups: BlockGroup[] = [];
  for (let start = 0; start < weeks.length; start += 4) {
    const slice = weeks
      .slice(start, start + 4)
      .map((_, offset) => start + offset);
    const blockNum = groups.length + 1;
    groups.push({
      blockId: `blk_${blockNum}`,
      blockName: `Bloco ${blockNum} (S${slice[0] + 1}–S${slice[slice.length - 1] + 1})`,
      weekIndices: slice,
    });
  }
  return groups;
};

export const analyzeStudentBlockFatigue = (
  student: Student,
  lib: ExerciseLibraryItem[] = []
): StudentFatigueOverview => {
  const weeks = student.weeks || [];
  if (weeks.length === 0) {
    return {
      blocks: [],
      weeksByIndex: {},
      blockByWeekIndex: {},
      highestLevel: 'ok',
      highestScore: 0,
      alertBlocksCount: 0,
      criticalBlocksCount: 0,
    };
  }

  const volumeSummary = calculateStudentVolumeSummary(student, lib);
  const recovery = getRecentRecoverySignals(student);
  const blockGroups = groupWeeksIntoBlocks(weeks);

  const weekToBlockMeta = new Map<number, { blockId: string; blockName: string }>();
  blockGroups.forEach((bg) => {
    bg.weekIndices.forEach((wIdx) => {
      weekToBlockMeta.set(wIdx, { blockId: bg.blockId, blockName: bg.blockName });
    });
  });

  const weeksByIndex: Record<number, WeekFatigueReport> = {};
  let nonDeloadRunning = 0;

  weeks.forEach((w, wIdx) => {
    const meta = weekToBlockMeta.get(wIdx) || { blockId: 'blk_0', blockName: 'Bloco Atual' };
    const phase: PhaseType = w.ph || 'Acumulação';
    const isDeload = phase === 'Deload';
    const weekVol = volumeSummary.weeks[wIdx];

    if (isDeload) {
      nonDeloadRunning = 0;
    } else {
      nonDeloadRunning += 1;
    }

    const rpeValues: number[] = [];
    let highRpeSetsCount = 0;
    let failureCount = 0;
    let fatigueNotesCount = 0;
    let loadRegressionCount = 0;

    (w.ex || []).forEach((ex) => {
      const stats = getExerciseRecordedRpeStats(ex);
      if (ex.rpe) {
        Object.values(ex.rpe).forEach((val) => {
          const n = Number(val);
          if (Number.isFinite(n) && n >= 1 && n <= 10) {
            rpeValues.push(n);
            if (n >= 9) highRpeSetsCount += 1;
          }
        });
      }
      if (stats.hasFailure) failureCount += 1;

      const combinedNotes = `${ex.studentNotes || ''} ${ex.fb?.t || ''}`.trim();
      if (combinedNotes && FATIGUE_NOTE_REGEX.test(combinedNotes)) {
        fatigueNotesCount += 1;
      }

      const prescribedKg =
        typeof ex.prescribedLoadSnapshot === 'number' && ex.prescribedLoadSnapshot > 0
          ? ex.prescribedLoadSnapshot
          : getExerciseLoad(student, ex);
      const actualKg = getEffectiveExecutedLoadKg(student, ex);
      if (prescribedKg > 0 && actualKg > 0 && actualKg < prescribedKg * 0.94) {
        loadRegressionCount += 1;
      }
    });

    const avgRpe =
      rpeValues.length > 0
        ? round1(rpeValues.reduce((a, b) => a + b, 0) / rpeValues.length)
        : null;
    const maxRpe = rpeValues.length > 0 ? Math.max(...rpeValues) : null;

    // Week-over-week volume spike (compare executed if available, otherwise prescribed)
    let volumeSpikePct: number | null = null;
    if (wIdx > 0 && weekVol) {
      const prevVol = volumeSummary.weeks[wIdx - 1];
      const currVal = weekVol.executedVolumeKg > 0 ? weekVol.executedVolumeKg : weekVol.prescribedVolumeKg;
      const prevVal =
        weekVol.executedVolumeKg > 0 && prevVol.executedVolumeKg > 0
          ? prevVol.executedVolumeKg
          : prevVol.prescribedVolumeKg;
      if (prevVal > 0 && currVal > prevVal) {
        const spike = Math.round(((currVal - prevVal) / prevVal) * 100);
        if (spike >= 18) {
          volumeSpikePct = spike;
        }
      }
    }

    const checkpointLowEnergy =
      typeof w.checkpoint?.energyLevel === 'number' && w.checkpoint.energyLevel <= 2;

    // Calculate Fatigue Score (0..100)
    let score = 0;
    const reasons: string[] = [];

    if (avgRpe !== null) {
      if (avgRpe >= 9.3) {
        score += 42;
        reasons.push(`RPE médio muito alto (${avgRpe})`);
      } else if (avgRpe >= 8.8) {
        score += 28;
        reasons.push(`RPE médio elevado (${avgRpe})`);
      } else if (avgRpe >= 8.4) {
        score += 14;
      }
    } else if (!isDeload && (w.r || 0) >= 9.0 && (w.p || 0) >= 88) {
      // Prescribed peaking/high-intensity warning even before execution
      score += 22;
      reasons.push(`Prescrição intensa (${w.p}% 1RM · RPE alvo ${w.r})`);
    }

    if (maxRpe !== null && maxRpe >= 9.5) {
      score += maxRpe >= 10 ? 18 : 10;
      if (highRpeSetsCount >= 2) {
        reasons.push(`${highRpeSetsCount} séries em RPE ≥ 9`);
      }
    }

    if (failureCount > 0) {
      score += Math.min(35, failureCount * 22);
      reasons.push(
        failureCount === 1
          ? '1 falha técnica/muscular registrada'
          : `${failureCount} falhas registradas na semana`
      );
    }

    if (fatigueNotesCount > 0) {
      score += Math.min(20, fatigueNotesCount * 12);
      reasons.push(
        fatigueNotesCount === 1
          ? 'Relato de fadiga/desconforto nas notas'
          : `${fatigueNotesCount} relatos de fadiga nas notas`
      );
    }

    if (loadRegressionCount > 0) {
      score += Math.min(20, loadRegressionCount * 12);
      reasons.push(
        `${loadRegressionCount} exercício(s) com queda de carga vs prescrito`
      );
    }

    if (checkpointLowEnergy) {
      score += 18;
      reasons.push(`Check-in com energia baixa (${w.checkpoint?.energyLevel}/5)`);
    }

    if (!isDeload && nonDeloadRunning >= 4) {
      score += nonDeloadRunning >= 5 ? 24 : 16;
      reasons.push(`${nonDeloadRunning} semanas seguidas sem Deload`);
    }

    if (!isDeload && volumeSpikePct !== null && volumeSpikePct >= 22) {
      score += volumeSpikePct >= 35 ? 18 : 12;
      reasons.push(`Salto de volume de +${volumeSpikePct}% vs S${wIdx}`);
    }

    // Apply subjective recovery pressure to the latest active/unfinished week
    const isLatestRelevantWeek = wIdx === weeks.length - 1 || (!w.fin && wIdx >= weeks.length - 2);
    if (isLatestRelevantWeek && !isDeload) {
      if (recovery.avgHealthFatigue !== null && recovery.avgHealthFatigue >= 7) {
        score += recovery.avgHealthFatigue >= 8 ? 22 : 14;
        reasons.push(`Fadiga subjetiva ${recovery.avgHealthFatigue}/10`);
      }
      if (recovery.avgHealthSleep !== null && recovery.avgHealthSleep <= 5.5) {
        score += 12;
        reasons.push(`Sono reduzido (${recovery.avgHealthSleep}/10)`);
      }
      if (recovery.avgReadiness !== null && recovery.avgReadiness <= 2.3) {
        score += 14;
        reasons.push(`Disposição baixa (${recovery.avgReadiness}/5)`);
      }
      if (recovery.avgStress !== null && recovery.avgStress >= 4) {
        score += 10;
        reasons.push(`Estresse alto (${recovery.avgStress}/5)`);
      }
    }

    if (isDeload) {
      score = Math.round(score * 0.4);
    }

    score = clamp(Math.round(score), 0, 100);
    const level: FatigueLevel =
      score >= 52 ? 'critico' : score >= 28 ? 'atencao' : 'ok';

    const headline =
      level === 'critico'
        ? 'Alerta de Fadiga Alta — Atenção para não ceder'
        : level === 'atencao'
        ? 'Fadiga em Acúmulo — Controle o ritmo do bloco'
        : 'Fadiga sob controle';

    const coachAction =
      level === 'critico'
        ? 'Risco de ceder técnica ou rendimento: reduza 5–10% da carga, corte 1 série de back-off/acessório ou insira semana de Deload.'
        : level === 'atencao'
        ? 'Segure saltos agressivos de carga nesta semana; monitore RPE das séries principais e preserve recuperação.'
        : 'Recuperação compatível com a fase atual — liberado para progredir conforme plano.';

    const studentGuidance =
      level === 'critico'
        ? 'Atenção para não ceder: priorize execução limpa, respeite 3–5 min de descanso nos principais e reduza 5–10% se a técnica oscilar.'
        : level === 'atencao'
        ? 'Fadiga acumulando no bloco: mantenha a carga sólida sem forçar falha desnecessária e cuide do sono e hidratação.'
        : 'Bloco equilibrado — mantenha foco técnico e registre seu RPE a cada série.';

    weeksByIndex[wIdx] = {
      weekIndex: wIdx,
      blockId: meta.blockId,
      blockName: meta.blockName,
      phase,
      level,
      score,
      avgRpe,
      maxRpe,
      highRpeSetsCount,
      failureCount,
      fatigueNotesCount,
      consecutiveHardWeeks: nonDeloadRunning,
      volumeSpikePct,
      loadRegressionCount,
      reasons: reasons.slice(0, 4),
      headline,
      coachAction,
      studentGuidance,
    };
  });

  const blocks: BlockFatigueReport[] = [];
  const blockByWeekIndex: Record<number, BlockFatigueReport> = {};

  blockGroups.forEach((bg, bgIdx) => {
    const reports = bg.weekIndices.map((idx) => weeksByIndex[idx]).filter(Boolean);
    const rpeWeeks = reports.filter((r) => r.avgRpe !== null);
    const avgRpe =
      rpeWeeks.length > 0
        ? round1(rpeWeeks.reduce((acc, r) => acc + (r.avgRpe || 0), 0) / rpeWeeks.length)
        : null;
    const maxRpeVals = reports.map((r) => r.maxRpe).filter((v): v is number => v !== null);
    const maxRpe = maxRpeVals.length > 0 ? Math.max(...maxRpeVals) : null;
    const failureCount = reports.reduce((acc, r) => acc + r.failureCount, 0);
    const highRpeWeeksCount = reports.filter((r) => (r.avgRpe ?? 0) >= 8.8 || (r.maxRpe ?? 0) >= 9.5).length;
    const hasDeloadWeek = reports.some((r) => r.phase === 'Deload');
    const nonDeloadStreak = Math.max(0, ...reports.map((r) => r.consecutiveHardWeeks));

    const maxWeekScore = Math.max(0, ...reports.map((r) => r.score));
    const avgWeekScore =
      reports.length > 0
        ? Math.round(reports.reduce((acc, r) => acc + r.score, 0) / reports.length)
        : 0;

    let blockScore = Math.round(maxWeekScore * 0.72 + avgWeekScore * 0.28);
    const reasonsSet = new Set<string>();

    if (highRpeWeeksCount >= 2) {
      blockScore += 12;
      reasonsSet.add(`${highRpeWeeksCount} semanas com RPE ≥ 8.8 no bloco`);
    }
    if (failureCount >= 2) {
      blockScore += 12;
      reasonsSet.add(`${failureCount} falhas acumuladas no bloco`);
    } else if (failureCount === 1) {
      reasonsSet.add('1 falha registrada no bloco');
    }
    if (!hasDeloadWeek && nonDeloadStreak >= 4) {
      blockScore += 10;
      reasonsSet.add(`${nonDeloadStreak} semanas seguidas sem Deload`);
    }

    // Collect top reasons from worst week in the block
    const sortedByScore = [...reports].sort((a, b) => b.score - a.score);
    sortedByScore[0]?.reasons.forEach((r) => reasonsSet.add(r));

    const isLatestBlock = bgIdx === blockGroups.length - 1;
    if (isLatestBlock && recovery.avgHealthFatigue !== null && recovery.avgHealthFatigue >= 7) {
      reasonsSet.add(`Fadiga reportada ${recovery.avgHealthFatigue}/10`);
    }
    if (isLatestBlock && recovery.avgHealthSleep !== null && recovery.avgHealthSleep <= 5.5) {
      reasonsSet.add(`Sono médio ${recovery.avgHealthSleep}/10`);
    }

    blockScore = clamp(blockScore, 0, 100);
    const level: FatigueLevel =
      blockScore >= 52 ? 'critico' : blockScore >= 28 ? 'atencao' : 'ok';
    const needsDeload =
      level === 'critico' || (nonDeloadStreak >= 4 && !hasDeloadWeek && blockScore >= 32);

    const headline =
      level === 'critico'
        ? `Alerta de Fadiga no ${bg.blockName} — Risco de ceder`
        : level === 'atencao'
        ? `Atenção à Fadiga no ${bg.blockName} — Controle de desgaste`
        : `${bg.blockName} com fadiga controlada`;

    const coachAction =
      level === 'critico'
        ? 'Intervenha antes de o aluno ceder: aplique Deload (-10% carga / -30% séries), reduza RPE alvo para 7.5 ou alivie acessórios.'
        : level === 'atencao'
        ? 'Evite aumentar carga e volume ao mesmo tempo; prefira consolidar técnica ou progredir apenas +1 rep em exercícios seguros.'
        : 'Bloco respondendo bem — janela favorável para progressão de carga ou repetições.';

    const studentGuidance =
      level === 'critico'
        ? 'Sinal de fadiga acumulada neste bloco! Para não ceder, segure o ego na carga, aumente o descanso entre séries e avise seu treinador se sentir queda de técnica ou dor.'
        : level === 'atencao'
        ? 'Fadiga subindo neste bloco: execute cada série com técnica firme, evite ir até a falha absoluta e reforce sono e alimentação.'
        : 'Seu ritmo está equilibrado neste bloco — siga a prescrição e registre cargas e RPE.';

    const report: BlockFatigueReport = {
      blockId: bg.blockId,
      blockName: bg.blockName,
      weekIndices: bg.weekIndices,
      level,
      score: blockScore,
      avgRpe,
      maxRpe,
      failureCount,
      highRpeWeeksCount,
      nonDeloadStreak,
      hasDeloadWeek,
      recentSubjectiveFatigue: isLatestBlock ? recovery.avgHealthFatigue : null,
      recentSleepScore: isLatestBlock ? recovery.avgHealthSleep : null,
      recentReadiness: isLatestBlock ? recovery.avgReadiness : null,
      needsDeload,
      reasons: Array.from(reasonsSet).slice(0, 4),
      headline,
      coachAction,
      studentGuidance,
    };

    blocks.push(report);
    bg.weekIndices.forEach((wIdx) => {
      blockByWeekIndex[wIdx] = report;
    });
  });

  const highestScore = Math.max(0, ...blocks.map((b) => b.score));
  const criticalBlocksCount = blocks.filter((b) => b.level === 'critico').length;
  const alertBlocksCount = blocks.filter((b) => b.level !== 'ok').length;
  const highestLevel: FatigueLevel =
    criticalBlocksCount > 0 ? 'critico' : alertBlocksCount > 0 ? 'atencao' : 'ok';

  return {
    blocks,
    weeksByIndex,
    blockByWeekIndex,
    highestLevel,
    highestScore,
    alertBlocksCount,
    criticalBlocksCount,
  };
};

export const analyzeExerciseBlockFatigue = (
  ex: ExerciseSetItem,
  student: Student,
  weekFatigue?: WeekFatigueReport,
  blockFatigue?: BlockFatigueReport
): ExerciseBlockFatigueAlert | null => {
  const stats = getExerciseRecordedRpeStats(ex);
  const isMethodologyBlock = Boolean(ex.method && HIGH_STRESS_METHODS.has(ex.method));
  const combinedNotes = `${ex.studentNotes || ''} ${ex.fb?.t || ''}`.trim();
  const hasFatigueNote = Boolean(combinedNotes && FATIGUE_NOTE_REGEX.test(combinedNotes));

  const prescribedKg =
    typeof ex.prescribedLoadSnapshot === 'number' && ex.prescribedLoadSnapshot > 0
      ? ex.prescribedLoadSnapshot
      : getExerciseLoad(student, ex);
  const actualKg = getEffectiveExecutedLoadKg(student, ex);
  const droppedLoad = prescribedKg > 0 && actualKg > 0 && actualKg < prescribedKg * 0.94;

  const isCriticalExercise =
    stats.hasFailure ||
    (stats.maxRpe !== null && stats.maxRpe >= 9.5) ||
    (stats.avgRpe !== null && stats.avgRpe >= 9.2);

  const isElevatedExercise =
    (stats.avgRpe !== null && stats.avgRpe >= 8.7) ||
    hasFatigueNote ||
    droppedLoad;

  if (isCriticalExercise) {
    return {
      level: 'critico',
      title: isMethodologyBlock
        ? `Alerta de Fadiga no Bloco (${ex.method}) — Não force até ceder`
        : 'Alerta de Fadiga Alta no Exercício — Risco de ceder',
      message: stats.hasFailure
        ? 'Falha registrada neste bloco. Reduza 5–10% da carga ou encerre o bloco antes que a postura ceda.'
        : `RPE ${stats.maxRpe ?? stats.avgRpe} detectado — muito próximo do limite técnico.`,
      tip: isMethodologyBlock
        ? 'Adicione +15–30s de pausa entre mini-blocos ou corte 1 bloco/drop para preservar a técnica.'
        : 'Aumente o descanso em +60s e reduza 5–10% nas séries restantes se a barra perder velocidade.',
      isMethodologyBlock,
    };
  }

  if (isElevatedExercise) {
    return {
      level: 'atencao',
      title: isMethodologyBlock
        ? `Atenção à Fadiga no Bloco (${ex.method})`
        : 'Fadiga Elevada Detectada — Mantenha controle técnico',
      message: hasFatigueNote
        ? 'Nota de treino indica desgaste/fadiga neste exercício.'
        : droppedLoad
        ? `Carga ajustada abaixo da meta (${actualKg} kg vs ${prescribedKg} kg) — sinal de desgaste.`
        : `RPE médio ${stats.avgRpe} exige atenção redobrada para não perder padrão motor.`,
      tip: 'Mantenha a carga firme sem subir peso hoje; priorize cadência controlada e descanso completo.',
      isMethodologyBlock,
    };
  }

  // Preventive alert on intense methodology blocks when surrounding week/block is already fatigued
  if (
    isMethodologyBlock &&
    (blockFatigue?.level === 'critico' || weekFatigue?.level === 'critico')
  ) {
    return {
      level: 'atencao',
      title: `Aviso Preventivo de Fadiga · ${ex.method}`,
      message:
        'O bloco atual já apresenta fadiga acumulada. Controle este método intensificador para não ceder.',
      tip: 'Deixe 1–2 repetições na reserva (RIR 1–2) e interrompa se a amplitude ou estabilidade cair.',
      isMethodologyBlock: true,
    };
  }

  return null;
};

export const generateProgressionIdeasForStudent = (
  student: Student,
  lib: ExerciseLibraryItem[] = []
): ProgressionIdea[] => {
  const weeks = student.weeks || [];
  if (weeks.length === 0) return [];

  const fatigueOverview = analyzeStudentBlockFatigue(student, lib);
  const unifiedSessions = extractUnifiedExerciseSessions(student, lib);
  const roundingStep = getStudentLoadRoundingStep(student);

  const historyByEx = new Map<string, typeof unifiedSessions>();
  unifiedSessions.forEach((sess) => {
    const key = sess.liftName.trim().toLowerCase();
    const list = historyByEx.get(key) || [];
    list.push(sess);
    historyByEx.set(key, list);
  });

  // Evaluate exercises from latest active/recent weeks (deduplicated by exercise name, keeping latest occurrence)
  const seenExNames = new Set<string>();
  const ideas: ProgressionIdea[] = [];

  for (let wIdx = weeks.length - 1; wIdx >= Math.max(0, weeks.length - 3); wIdx--) {
    const week = weeks[wIdx];
    const weekFatigue = fatigueOverview.weeksByIndex[wIdx];
    const blockFatigue = fatigueOverview.blockByWeekIndex[wIdx];
    const blockName = blockFatigue?.blockName || week.cy || `Semana ${wIdx + 1}`;
    const phase = week.ph || 'Acumulação';

    (week.ex || []).forEach((ex, exIdx) => {
      const nameKey = ex.n.trim().toLowerCase();
      if (!nameKey || seenExNames.has(nameKey)) return;

      const isCardio = isCardioExercise(ex.n, lib);
      const isMob = isMobilityExercise(ex.n, lib) || isRpgExercise(ex.n, lib);
      if (isCardio || isMob) return;

      const parsed = parseExercisePrescription(ex.sr, false, false);
      if (parsed.isDuration) return;

      const resolvedRm = getResolvedExerciseRM(student, ex);
      const isPercentLift =
        (isPercentCapableExercise(ex.n) || Boolean(ex.rmRef && ex.rmRef !== 'manual')) &&
        (ex.p || 0) > 0 &&
        resolvedRm.rm > 0;

      const currentLoadKg = getEffectiveExecutedLoadKg(student, ex);
      const prescribedLoadKg = getExerciseLoad(student, ex);
      const currentSets = Math.max(1, ex.actualSets || parsed.setsCount || 3);
      const currentReps = Math.max(1, ex.actualReps || parsed.repsOrMinutes || 8);
      const targetRpe = ex.r || week.r || (isPercentLift ? 8.5 : 8);

      const history = historyByEx.get(nameKey) || [];
      const latestSession = history.length > 0 ? history[history.length - 1] : null;
      const prevSession = history.length > 1 ? history[history.length - 2] : null;

      // Require at least some recorded data (load > 0, sets checked, RPE, or student load edit)
      const doneWorkingCount = Object.keys(ex.dn || {}).filter(
        (k) => /^s\d+$/.test(k) && Boolean(ex.dn?.[k])
      ).length;
      const rpeStats = getExerciseRecordedRpeStats(ex);
      const hasAnyActivity =
        Boolean(ex.ku) ||
        doneWorkingCount > 0 ||
        rpeStats.count > 0 ||
        Boolean(ex.fl) ||
        Boolean(latestSession) ||
        currentLoadKg > 0;

      if (!hasAnyActivity) return;
      seenExNames.add(nameKey);

      // Compute effective RPE combining current exercise & recent history
      const recentRpes: number[] = [];
      if (rpeStats.avgRpe !== null) recentRpes.push(rpeStats.avgRpe);
      history.slice(-2).forEach((s) => {
        if (s.avgRpe !== null && s.avgRpe > 0) recentRpes.push(s.avgRpe);
      });
      const avgRpe =
        recentRpes.length > 0
          ? round1(recentRpes.reduce((a, b) => a + b, 0) / recentRpes.length)
          : null;

      const fatigueLevel: FatigueLevel =
        blockFatigue?.level === 'critico' || weekFatigue?.level === 'critico'
          ? 'critico'
          : blockFatigue?.level === 'atencao' || weekFatigue?.level === 'atencao'
          ? 'atencao'
          : 'ok';

      const loadDeltaRecent =
        latestSession && prevSession
          ? round1(latestSession.weight - prevSession.weight)
          : 0;
      const studentBeatPrescribed =
        prescribedLoadKg > 0 && currentLoadKg > prescribedLoadKg;
      const studentDroppedBelowPrescribed =
        prescribedLoadKg > 0 && currentLoadKg > 0 && currentLoadKg < prescribedLoadKg * 0.94;
      const hasFatigueNote = Boolean(
        ex.studentNotes && FATIGUE_NOTE_REGEX.test(ex.studentNotes)
      );

      // Step size tailored to lift weight & student's plate rounding step
      const loadStep =
        currentLoadKg >= 120
          ? Math.max(roundingStep, 5)
          : currentLoadKg >= 40
          ? Math.max(roundingStep, 2.5)
          : Math.min(Math.max(roundingStep, 1), 2.5);

      let category: ProgressionIdeaCategory;
      let priority: 'alta' | 'media' | 'baixa' = 'media';
      let suggestedLoadKg: number | undefined;
      let suggestedPct: number | undefined;
      let suggestedReps: string | undefined;
      let suggestedSets: number | undefined;
      let headline = '';
      let rationale = '';
      let studentMessage = '';

      // Decision Tree: Fatigue-First Safety -> Load -> Reps -> Sets -> Technique/Density
      if (
        ex.fl ||
        (avgRpe !== null && avgRpe >= 9.2) ||
        studentDroppedBelowPrescribed ||
        (fatigueLevel === 'critico' && (avgRpe === null || avgRpe >= 8.5 || hasFatigueNote))
      ) {
        category = 'deload_reduce';
        priority = 'alta';
        const dropPct = ex.fl || (avgRpe !== null && avgRpe >= 9.5) ? 10 : 7.5;
        if (currentLoadKg > 0) {
          suggestedLoadKg = Math.max(
            roundingStep,
            roundToStep(currentLoadKg * (1 - dropPct / 100), roundingStep)
          );
        }
        if (isPercentLift && ex.p > 0) {
          suggestedPct = Math.max(55, round1(ex.p - 5));
        }
        suggestedSets = currentSets >= 4 ? currentSets - 1 : currentSets;
        suggestedReps = String(currentReps);
        headline = suggestedLoadKg
          ? `Aliviar para ${suggestedLoadKg} kg (−${dropPct}%) para não ceder`
          : `Reduzir volume (−1 série) para aliviar fadiga`;
        rationale = ex.fl
          ? `Falha registrada em ${currentLoadKg} kg. Reduzir carga preserva técnica e evita estagnação no bloco.`
          : avgRpe !== null && avgRpe >= 9.2
          ? `RPE médio ${avgRpe} acima da zona segura (${targetRpe}). Deload curto evita que o aluno ceda.`
          : studentDroppedBelowPrescribed
          ? `Aluno precisou baixar para ${currentLoadKg} kg (prescrito ${prescribedLoadKg} kg) — ajustar alvo.`
          : `Bloco "${blockName}" em alerta crítico de fadiga — priorizar recuperação antes de novas cargas.`;
        studentMessage = suggestedLoadKg
          ? `Ajuste anti-fadiga: reduza para ${suggestedLoadKg} kg (${suggestedSets}×${currentReps}) com foco técnico total para recuperar o bloco.`
          : `Ajuste anti-fadiga: execute ${suggestedSets}×${currentReps} mantendo técnica limpa e 2 reps na reserva.`;
      } else if (
        // High-confidence load progression (low RPE, beat target, or steady 2+ sessions)
        ((avgRpe !== null && avgRpe <= Math.min(8.0, targetRpe - 0.5)) ||
          studentBeatPrescribed ||
          (history.length >= 2 && loadDeltaRecent === 0 && (avgRpe === null || avgRpe <= 8.2))) &&
        fatigueLevel !== 'critico' &&
        (isPercentLift || currentReps >= 10 || currentReps <= 5)
      ) {
        category = 'increase_load';
        priority = avgRpe !== null && avgRpe <= 7.5 ? 'alta' : 'media';
        suggestedLoadKg =
          currentLoadKg > 0
            ? round1(currentLoadKg + loadStep)
            : undefined;
        if (isPercentLift && ex.p > 0) {
          suggestedPct = Math.min(102.5, round1(ex.p + 2.5));
          if (!suggestedLoadKg && resolvedRm.rm > 0) {
            suggestedLoadKg = roundToStep((resolvedRm.rm * resolvedRm.factor * suggestedPct) / 100, roundingStep);
          }
        }
        suggestedReps = String(currentReps);
        suggestedSets = currentSets;
        headline = isPercentLift && suggestedPct
          ? `Subir carga para ${suggestedLoadKg} kg (+2.5% → ${suggestedPct}% 1RM)`
          : suggestedLoadKg
          ? `Subir carga para ${suggestedLoadKg} kg (+${loadStep} kg)`
          : `Avançar carga (+${loadStep} kg)`;
        rationale = studentBeatPrescribed
          ? `Aluno já executou ${currentLoadKg} kg (acima dos ${prescribedLoadKg} kg prescritos)${avgRpe ? ` com RPE ${avgRpe}` : ''}. Pronto para consolidar novo patamar.`
          : avgRpe !== null
          ? `RPE médio ${avgRpe} abaixo do alvo (${targetRpe}) com execução sólida — boa margem para +${loadStep} kg.`
          : `Carga estabilizada em ${currentLoadKg} kg nas últimas sessões sem sinais de falha — pronta para progressão.`;
        studentMessage = suggestedLoadKg
          ? `Progressão sugerida: subir para ${suggestedLoadKg} kg mantendo ${currentSets}×${currentReps} reps limpas (RPE alvo ${targetRpe}).`
          : `Progressão sugerida: adicionar +${loadStep} kg mantendo ${currentSets}×${currentReps} reps com boa técnica.`;
      } else if (
        // Double progression: increase reps before next load jump (great for accessories & hypertrophy!)
        !isPercentLift &&
        currentReps >= 6 &&
        currentReps <= 14 &&
        fatigueLevel !== 'critico' &&
        (loadDeltaRecent > 0 || (avgRpe !== null && avgRpe >= 7.5 && avgRpe <= 8.6) || currentReps < 12)
      ) {
        category = 'increase_reps';
        priority = loadDeltaRecent > 0 ? 'alta' : 'media';
        const repBump = currentReps <= 8 ? 2 : 1;
        const nextReps = currentReps + repBump;
        suggestedLoadKg = currentLoadKg > 0 ? currentLoadKg : undefined;
        suggestedReps = `${currentReps}-${nextReps}`;
        suggestedSets = currentSets;
        headline = `Aumentar repetições: ${currentSets}×${currentReps} → ${currentSets}×${nextReps} (${currentLoadKg > 0 ? `${currentLoadKg} kg` : 'mesma carga'})`;
        rationale =
          loadDeltaRecent > 0
            ? `Carga subiu recentemente (+${loadDeltaRecent} kg). Consolidar aumentando +${repBump} rep(s) antes do próximo salto de peso.`
            : avgRpe !== null
            ? `RPE ${avgRpe} na zona produtiva — dupla progressão (+${repBump} reps) gera sobrecarga segura sem elevar risco articular.`
            : `Faixa atual de ${currentReps} reps comporta avanço para ${nextReps} reps mantendo ${currentLoadKg} kg.`;
        studentMessage = `Dupla progressão: mantenha ${currentLoadKg > 0 ? `${currentLoadKg} kg` : 'a carga atual'} e busque ${nextReps} reps por série (antes de subir o peso novamente).`;
      } else if (
        // Increase sets / volume during Accumulation with low fatigue
        phase === 'Acumulação' &&
        fatigueLevel === 'ok' &&
        currentSets <= 3 &&
        (avgRpe === null || avgRpe <= 8.0)
      ) {
        category = 'increase_sets';
        priority = 'media';
        const nextSets = currentSets + 1;
        suggestedLoadKg = currentLoadKg > 0 ? currentLoadKg : undefined;
        suggestedReps = String(currentReps);
        suggestedSets = nextSets;
        headline = `Adicionar +1 série: ${currentSets}×${currentReps} → ${nextSets}×${currentReps}`;
        rationale = `Fase de Acumulação com fadiga controlada e apenas ${currentSets} séries — ampliar volume semanal fortalece a base.`;
        studentMessage = `Progressão de volume: adicione +1 série (${nextSets}×${currentReps}) mantendo ${currentLoadKg > 0 ? `${currentLoadKg} kg` : 'a mesma carga'} e descanso controlado.`;
      } else if (
        // Consolidate with technique / tempo / density when RPE is 8.3–9.0 or fatigue is atencao
        (avgRpe !== null && avgRpe >= 8.3) ||
        fatigueLevel === 'atencao'
      ) {
        category = 'technique_density';
        priority = 'baixa';
        suggestedLoadKg = currentLoadKg > 0 ? currentLoadKg : undefined;
        suggestedReps = String(currentReps);
        suggestedSets = currentSets;
        headline = `Consolidar ${currentLoadKg > 0 ? `${currentLoadKg} kg` : 'carga'} · Refinar pausa e controle excêntrico`;
        rationale =
          fatigueLevel === 'atencao'
            ? `Fadiga em atenção no bloco (${blockName}). Manter carga atual e evoluir controle técnico evita sobrecarga.`
            : `RPE médio ${avgRpe} está próximo do teto do bloco — estabilizar velocidade e pausa antes de adicionar peso.`;
        studentMessage = `Consolidação técnica: mantenha ${currentLoadKg > 0 ? `${currentLoadKg} kg` : 'a carga atual'} em ${currentSets}×${currentReps} com excêntrica controlada (3s) e pausa limpa.`;
      } else {
        // Default constructive load progression
        category = 'increase_load';
        priority = 'baixa';
        suggestedLoadKg = currentLoadKg > 0 ? round1(currentLoadKg + loadStep) : undefined;
        suggestedReps = String(currentReps);
        suggestedSets = currentSets;
        headline = suggestedLoadKg
          ? `Testar +${loadStep} kg → ${suggestedLoadKg} kg`
          : `Registrar carga base e evoluir +${loadStep} kg`;
        rationale = `Execução registrada sem intercorrências. Pequeno incremento de +${loadStep} kg mantém estímulo progressivo.`;
        studentMessage = suggestedLoadKg
          ? `Sugestão de progressão: avance para ${suggestedLoadKg} kg mantendo ${currentSets}×${currentReps} com técnica firme.`
          : `Sugestão de progressão: avance +${loadStep} kg mantendo execução controlada.`;
      }

      ideas.push({
        id: `idea_${student.id}_${wIdx}_${exIdx}`,
        studentId: student.id,
        studentName: student.name,
        studentMod: student.mod,
        exerciseName: ex.n,
        weekIndex: wIdx,
        exerciseIndex: exIdx,
        tab: ex.d,
        blockName,
        phase,
        isPercentLift,
        category,
        priority,
        currentLoadKg,
        currentPct: ex.p || 0,
        currentSets,
        currentReps,
        suggestedLoadKg,
        suggestedPct,
        suggestedReps,
        suggestedSets,
        avgRpe,
        targetRpe,
        fatigueLevel,
        lastUpdatedISO: (ex.studentLoadUpdatedAt || ex.ku || latestSession?.dateISO || '').slice(0, 10),
        headline,
        rationale,
        studentMessage,
        hasExistingSuggestion: Boolean(ex.progressionSuggestion),
      });
    });
  }

  const priorityRank = { alta: 0, media: 1, baixa: 2 };
  ideas.sort((a, b) => {
    if (priorityRank[a.priority] !== priorityRank[b.priority]) {
      return priorityRank[a.priority] - priorityRank[b.priority];
    }
    return a.lastUpdatedISO < b.lastUpdatedISO ? 1 : -1;
  });

  return ideas;
};

export const collectSentProgressionSuggestions = (
  students: Student[]
): SentProgressionMonitorItem[] => {
  const items: SentProgressionMonitorItem[] = [];
  (students || []).forEach((st) => {
    (st.weeks || []).forEach((wk, wIdx) => {
      (wk.ex || []).forEach((ex, exIdx) => {
        const sug = ex.progressionSuggestion;
        if (!sug) return;
        const category: ProgressionIdeaCategory =
          sug.category ||
          (sug.suggestedSets && !sug.suggestedLoadKg
            ? 'increase_sets'
            : sug.suggestedReps && (!sug.suggestedLoadKg || sug.suggestedLoadKg === getEffectiveExecutedLoadKg(st, ex))
            ? 'increase_reps'
            : 'increase_load');
        const status: 'aplicada' | 'vista' | 'aguardando' = sug.appliedAt
          ? 'aplicada'
          : sug.seenByStudent
          ? 'vista'
          : 'aguardando';

        items.push({
          id: sug.id || `sent_${st.id}_${wIdx}_${exIdx}`,
          studentId: st.id,
          studentName: st.name,
          exerciseName: ex.n,
          weekIndex: wIdx,
          exerciseIndex: exIdx,
          tab: ex.d,
          category,
          text: sug.text,
          suggestedLoadKg: sug.suggestedLoadKg,
          suggestedReps: sug.suggestedReps,
          suggestedSets: sug.suggestedSets,
          date: sug.date,
          status,
          appliedAt: sug.appliedAt,
          currentLoadKg: getEffectiveExecutedLoadKg(st, ex),
        });
      });
    });
  });

  items.sort((a, b) => (a.date < b.date ? 1 : -1));
  return items;
};

export const collectCloudLoadChanges = (students: Student[]): CloudLoadChangeMonitorItem[] => {
  const items: CloudLoadChangeMonitorItem[] = [];
  const seenKeys = new Set<string>();

  (students || []).forEach((st) => {
    // 1. Authoritative structured cloud load change logs
    (st.loadChangeLogs || []).forEach((entry) => {
      if (!entry || !entry.exerciseName) return;
      const key = `${st.id}::${entry.weekIndex}::${entry.tab}::${entry.exerciseName.toLowerCase()}::${entry.updatedAt.slice(0, 10)}`;
      seenKeys.add(key);
      items.push({
        ...entry,
        studentId: st.id,
        studentName: st.name,
        studentMod: st.mod,
        deltaKg: round1((entry.newLoadKg || 0) - (entry.previousLoadKg || 0)),
      });
    });

    // 2. Backwards-compatible fallback for older exercise edits that only have x.ku
    (st.weeks || []).forEach((wk, wIdx) => {
      (wk.ex || []).forEach((ex, exIdx) => {
        if (!ex.ku) return;
        const effectiveKg = getEffectiveExecutedLoadKg(st, ex);
        if (effectiveKg <= 0) return;
        const dayKey = `${st.id}::${wIdx}::${ex.d}::${ex.n.toLowerCase()}::${String(ex.ku).slice(0, 10)}`;
        if (seenKeys.has(dayKey)) return;
        seenKeys.add(dayKey);
        const prescribedKg =
          typeof ex.prescribedLoadSnapshot === 'number' && ex.prescribedLoadSnapshot > 0
            ? ex.prescribedLoadSnapshot
            : getExerciseLoad(st, ex);
        const rpeStats = getExerciseRecordedRpeStats(ex);
        const parsed = parseExercisePrescription(ex.sr, false, false);
        items.push({
          id: `legacy_${st.id}_${wIdx}_${exIdx}`,
          studentId: st.id,
          studentName: st.name,
          studentMod: st.mod,
          exerciseName: ex.n,
          weekIndex: wIdx,
          tab: ex.d,
          previousLoadKg: prescribedKg,
          newLoadKg: effectiveKg,
          prescribedLoadKg: prescribedKg,
          deltaKg: round1(effectiveKg - prescribedKg),
          reps: ex.actualReps || parsed.repsOrMinutes,
          sets: ex.actualSets || parsed.setsCount,
          avgRpe: rpeStats.avgRpe,
          notes: ex.studentNotes,
          updatedAt: ex.studentLoadUpdatedAt || ex.ku,
          cloudSyncedAt: ex.studentLoadSyncedAt || st.lastStudentLoadSyncAt,
          seenByCoach: true,
        });
      });
    });
  });

  items.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  return items;
};
