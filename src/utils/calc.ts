import {
  Student,
  WeekPeriod,
  ExerciseSetItem,
  PairedMethodExercise,
  PhaseType,
  PaymentPlan,
  TrainingMethodology,
  ActivityLevel,
  MacroObjective,
  WorkoutTemplate,
  PowerliftingDivision,
  ExerciseEquipmentTag,
  ExerciseLibraryItem,
  MuscleGroup,
  StudentNotificationPreferences,
  LoadRoundingStep,
} from '../types';

export const LIFTS = ['Agachamento', 'Supino', 'Terra'] as const;
export const LIFT_COLORS = ['#d9ac3c', '#c0261c', '#6fa8bf'] as const;
export const COACH_HASH = 'sy1wkb'; // Hash for default coach password "1234"

export const OHP_BASE_KEY = 'OHP' as const;
export type PercentBaseLiftKey = 'Agachamento' | 'Supino' | 'Terra' | 'OHP';

export const PERCENT_BASE_LIFT_OPTIONS: {
  id: PercentBaseLiftKey;
  label: string;
  shortLabel: string;
  rmKeys: string[];
}[] = [
  {
    id: 'Agachamento',
    label: 'Agachamento Livre',
    shortLabel: 'Agachamento Livre',
    rmKeys: ['Agachamento'],
  },
  {
    id: 'Supino',
    label: 'Supino',
    shortLabel: 'Supino',
    rmKeys: ['Supino'],
  },
  {
    id: 'Terra',
    label: 'Levantamento Terra',
    shortLabel: 'Levantamento Terra',
    rmKeys: ['Terra'],
  },
  {
    id: 'OHP',
    label: 'OHP / Press Militar',
    shortLabel: 'OHP / Press',
    rmKeys: ['OHP', 'Desenvolvimento Militar'],
  },
];

export interface PowerliftingVariationInfo {
  baseLift: PercentBaseLiftKey;
  defaultFactor: number;
  label: string;
}

export const POWERLIFTING_VARIATIONS: Record<string, PowerliftingVariationInfo> = {
  // Squat Variations
  Agachamento: { baseLift: 'Agachamento', defaultFactor: 1.0, label: 'Competição' },
  'Squat Low Bar': { baseLift: 'Agachamento', defaultFactor: 1.0, label: 'Low Bar' },
  'Squat High Bar': { baseLift: 'Agachamento', defaultFactor: 0.92, label: 'High Bar' },
  'Squat Safety Bar (SSB)': { baseLift: 'Agachamento', defaultFactor: 0.85, label: 'Safety Bar (SSB)' },
  'Squat Safety Bar': { baseLift: 'Agachamento', defaultFactor: 0.85, label: 'Safety Bar (SSB)' },
  'Pause Squat': { baseLift: 'Agachamento', defaultFactor: 0.88, label: 'Pausa 2s' },
  'Pin Squat': { baseLift: 'Agachamento', defaultFactor: 0.85, label: 'Pin Squat' },
  'Box Squat': { baseLift: 'Agachamento', defaultFactor: 0.90, label: 'Box Squat' },
  'Tempo Squat (3-1-0)': { baseLift: 'Agachamento', defaultFactor: 0.85, label: 'Tempo Controlado' },
  'Tempo Squat': { baseLift: 'Agachamento', defaultFactor: 0.85, label: 'Tempo Controlado' },
  'Agachamento frontal': { baseLift: 'Agachamento', defaultFactor: 0.80, label: 'Front Squat' },
  'Agachamento Frontal': { baseLift: 'Agachamento', defaultFactor: 0.80, label: 'Front Squat' },

  // Deadlift Variations
  Terra: { baseLift: 'Terra', defaultFactor: 1.0, label: 'Competição' },
  'Levantamento Terra': { baseLift: 'Terra', defaultFactor: 1.0, label: 'Convencional' },
  'Deadlift Convencional': { baseLift: 'Terra', defaultFactor: 1.0, label: 'Convencional' },
  'Deadlift Sumô': { baseLift: 'Terra', defaultFactor: 1.0, label: 'Sumô' },
  'Deficit Deadlift': { baseLift: 'Terra', defaultFactor: 0.90, label: 'Déficit' },
  'Block Pull / Rack Pull': { baseLift: 'Terra', defaultFactor: 1.05, label: 'Blocos / Rack' },
  'Paused Deadlift': { baseLift: 'Terra', defaultFactor: 0.88, label: 'Pausado' },
  'Levantamento terra romeno': { baseLift: 'Terra', defaultFactor: 0.78, label: 'RDL' },
  'RDL com Barra': { baseLift: 'Terra', defaultFactor: 0.78, label: 'RDL Barra' },
  'Stiff com Barra': { baseLift: 'Terra', defaultFactor: 0.75, label: 'Stiff Barra' },
  'Stiff / RDL': { baseLift: 'Terra', defaultFactor: 0.75, label: 'Stiff / RDL' },

  // Bench Variations
  Supino: { baseLift: 'Supino', defaultFactor: 1.0, label: 'Competição' },
  'Supino Reto Barra': { baseLift: 'Supino', defaultFactor: 1.0, label: 'Supino Reto' },
  'Supino Pausa (Competição)': { baseLift: 'Supino', defaultFactor: 0.95, label: 'Pausa Comp.' },
  'Supino Pegada Fechada': { baseLift: 'Supino', defaultFactor: 0.88, label: 'Close Grip' },
  'Spotto Press': { baseLift: 'Supino', defaultFactor: 0.90, label: 'Spotto Press' },
  'Board Press': { baseLift: 'Supino', defaultFactor: 1.05, label: 'Board Press' },
  'Supino inclinado': { baseLift: 'Supino', defaultFactor: 0.80, label: 'Inclinado' },
  'Supino Inclinado Barra': { baseLift: 'Supino', defaultFactor: 0.80, label: 'Inclinado Barra' },
  'Supino Reto Halteres': { baseLift: 'Supino', defaultFactor: 0.75, label: 'Reto Halteres' },
  'Supino Inclinado Halteres': { baseLift: 'Supino', defaultFactor: 0.65, label: 'Inclinado Halteres' },
  'Agachamento c/ Faixa': { baseLift: 'Agachamento', defaultFactor: 1.08, label: 'Faixa de Joelho' },
  'Agachamento Equipado': { baseLift: 'Agachamento', defaultFactor: 1.25, label: 'Equipado' },
  'Macaquinho Alças Baixas': { baseLift: 'Agachamento', defaultFactor: 1.12, label: 'Alças Baixas' },
  'Supino c/ Camisa': { baseLift: 'Supino', defaultFactor: 1.22, label: 'Camisa de Supino' },
  'Supino Camisa + Board': { baseLift: 'Supino', defaultFactor: 1.28, label: 'Camisa + Board' },
  'Terra Equipado': { baseLift: 'Terra', defaultFactor: 1.08, label: 'Equipado' },
  'Deadlift Sumô Equipado': { baseLift: 'Terra', defaultFactor: 1.08, label: 'Sumô Equipado' },
};

export const OHP_DEFAULT_BENCH_RATIO = 0.65;

export const OHP_VARIATIONS: Record<string, PowerliftingVariationInfo> = {
  OHP: { baseLift: 'OHP', defaultFactor: 1.0, label: 'Overhead Press' },
  'OHP / Press Militar': { baseLift: 'OHP', defaultFactor: 1.0, label: 'OHP / Press Militar' },
  'Overhead Press': { baseLift: 'OHP', defaultFactor: 1.0, label: 'Overhead Press' },
  'Overhead Press (OHP)': { baseLift: 'OHP', defaultFactor: 1.0, label: 'OHP' },
  'Press Militar': { baseLift: 'OHP', defaultFactor: 1.0, label: 'Press Militar' },
  'Desenvolvimento Militar': { baseLift: 'OHP', defaultFactor: 1.0, label: 'OHP / Militar' },
  'Desenvolvimento Barra': { baseLift: 'OHP', defaultFactor: 1.0, label: 'OHP Barra' },
  'Desenvolvimento Sentado Barra': { baseLift: 'OHP', defaultFactor: 0.95, label: 'OHP Sentado' },
  'Push Press': { baseLift: 'OHP', defaultFactor: 1.15, label: 'Push Press' },
  'Z-Press': { baseLift: 'OHP', defaultFactor: 0.82, label: 'Z-Press' },
  'Pin Press (OHP)': { baseLift: 'OHP', defaultFactor: 0.90, label: 'Pin Press OHP' },
  'OHP com Pausa': { baseLift: 'OHP', defaultFactor: 0.92, label: 'OHP Pausado' },
  'Desenvolvimento Halteres': { baseLift: 'OHP', defaultFactor: 0.85, label: 'OHP Halteres' },
  'Desenvolvimento Arnold': { baseLift: 'OHP', defaultFactor: 0.75, label: 'Arnold Press' },
  'Desenvolvimento Máquina': { baseLift: 'OHP', defaultFactor: 0.90, label: 'OHP Máquina' },
  'Desenvolvimento Smith': { baseLift: 'OHP', defaultFactor: 0.92, label: 'OHP Smith' },
};

const ALL_VARIATION_ENTRIES: [string, PowerliftingVariationInfo][] = [
  ...Object.entries(POWERLIFTING_VARIATIONS),
  ...Object.entries(OHP_VARIATIONS),
];

const stripLibraryModifierSuffix = (name: string): string =>
  name.replace(/\s*\([^)]*\bv\d+\)\s*$/i, '').trim();

export const getPercentVariationInfo = (name: string): PowerliftingVariationInfo | null => {
  if (!name) return null;
  const trimmed = name.trim();
  if (POWERLIFTING_VARIATIONS[trimmed]) return POWERLIFTING_VARIATIONS[trimmed];
  if (OHP_VARIATIONS[trimmed]) return OHP_VARIATIONS[trimmed];

  const clean = stripLibraryModifierSuffix(trimmed);
  if (POWERLIFTING_VARIATIONS[clean]) return POWERLIFTING_VARIATIONS[clean];
  if (OHP_VARIATIONS[clean]) return OHP_VARIATIONS[clean];

  const lowerClean = clean.toLowerCase();
  const matched = ALL_VARIATION_ENTRIES.find(([k]) => k.toLowerCase() === lowerClean);
  if (matched) return matched[1];

  // Flexible keyword match for custom OHP / Press variations
  if (
    /\bohp\b|overhead press|press militar|push press|z-press|arnold press|desenvolvimento\b/i.test(
      lowerClean
    )
  ) {
    if (lowerClean.includes('push press')) return OHP_VARIATIONS['Push Press'];
    if (lowerClean.includes('z-press') || lowerClean.includes('z press'))
      return OHP_VARIATIONS['Z-Press'];
    if (lowerClean.includes('arnold')) return OHP_VARIATIONS['Desenvolvimento Arnold'];
    if (lowerClean.includes('halter')) return OHP_VARIATIONS['Desenvolvimento Halteres'];
    if (lowerClean.includes('máquina') || lowerClean.includes('maquina'))
      return OHP_VARIATIONS['Desenvolvimento Máquina'];
    if (lowerClean.includes('smith')) return OHP_VARIATIONS['Desenvolvimento Smith'];
    if (lowerClean.includes('pin')) return OHP_VARIATIONS['Pin Press (OHP)'];
    if (lowerClean.includes('pausa')) return OHP_VARIATIONS['OHP com Pausa'];
    if (lowerClean.includes('sentado')) return OHP_VARIATIONS['Desenvolvimento Sentado Barra'];
    return OHP_VARIATIONS['OHP / Press Militar'];
  }

  return null;
};

export const getStudentOhpBaseRM = (st: Student): {
  rm: number;
  isEstimated: boolean;
  sourceLabel: string;
} => {
  const direct = Number(st.rm?.OHP || st.rm?.['Desenvolvimento Militar'] || 0);
  if (direct > 0) {
    return { rm: direct, isEstimated: false, sourceLabel: 'OHP' };
  }
  const bench = Number(st.rm?.Supino || 0);
  if (bench > 0) {
    const step = getStudentLoadRoundingStep(st);
    const est = Math.max(step, roundToStep(bench * OHP_DEFAULT_BENCH_RATIO, step));
    return {
      rm: est,
      isEstimated: true,
      sourceLabel: `Supino (Est. OHP ${Math.round(OHP_DEFAULT_BENCH_RATIO * 100)}%)`,
    };
  }
  return { rm: 0, isEstimated: false, sourceLabel: 'OHP' };
};

export const isOhpExercise = (name: string): boolean => {
  return getPercentVariationInfo(name)?.baseLift === 'OHP';
};

export const isPowerliftingExercise = (name: string): boolean => {
  if (!name) return false;
  if (POWERLIFTING_VARIATIONS[name] || LIFTS.includes(name as any)) return true;
  const info = getPercentVariationInfo(name);
  return Boolean(info && info.baseLift !== 'OHP');
};

export const isPercentCapableExercise = (name: string): boolean => {
  return isPowerliftingExercise(name) || isOhpExercise(name);
};

export const CARDIO_DURATION_PRESETS = [
  '10min',
  '15min',
  '20min',
  '25min',
  '30min',
  '40min',
  '45min',
  '60min',
] as const;

export const MOBILITY_REP_PRESETS = ['2x10', '3x10', '3x12', '2x15'] as const;
export const ISOMETRY_PRESETS = ['2x20s', '2x30s', '3x30s', '3x45s', '3x60s', '4x30s'] as const;
export const REST_TIME_PRESETS = [30, 45, 60, 90, 120, 150, 180, 240] as const;

export const formatRestDuration = (seconds: number): string => {
  const s = Math.max(0, Math.round(seconds || 0));
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  if (rem === 0) return `${mins}min`;
  return `${mins}m${String(rem).padStart(2, '0')}s`;
};

const BUILTIN_CARDIO_NAMES = new Set([
  'corrida esteira',
  'caminhada inclinada',
  'bicicleta ergométrica',
  'bicicleta ergonométrica',
  'bicicleta de spinning',
  'elíptico',
  'eliptico',
  'remo seco (ergômetro)',
  'remo seco (ergometro)',
  'corda naval',
  'burpee',
  'stairmaster (escada)',
]);

const CARDIO_KEYWORD_REGEX =
  /esteira|caminhada|corrida|bicicleta|bike|spinning|el[íi]ptico|remo seco|erg[ôo]metro|stairmaster|escada|corda naval|burpee|cardio|aer[óo]b|trote|hiit|nata[çc][aã]o|pular corda/i;

interface BasicLibEntry {
  n: string;
  g?: string | null;
  v?: string | null;
  vf?: string | null;
}

interface LibLookupIndex<T extends BasicLibEntry = BasicLibEntry> {
  len: number;
  exactMap: Map<string, T>;
  lowerMap: Map<string, T>;
  noAccentMap: Map<string, T>;
  sortedEntries: { item: T; lower: string }[];
  videoNoAccentMap: Map<string, T>;
  videoSortedEntries: { item: T; lower: string }[];
  matchCache: Map<string, T | undefined>;
  findCache: Map<string, T | undefined>;
  videoCache: Map<string, T | undefined>;
}

const stripExerciseAccentsFast = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const libLookupCache = new WeakMap<readonly BasicLibEntry[], LibLookupIndex<any>>();

const getLibLookupIndex = <T extends BasicLibEntry>(lib: readonly T[]): LibLookupIndex<T> => {
  const cached = libLookupCache.get(lib);
  if (cached && cached.len === lib.length) {
    return cached as LibLookupIndex<T>;
  }

  const exactMap = new Map<string, T>();
  const lowerMap = new Map<string, T>();
  const noAccentMap = new Map<string, T>();
  const videoNoAccentMap = new Map<string, T>();
  const sortedEntries: { item: T; lower: string; hasVariant: number }[] = [];
  const videoSortedEntries: { item: T; lower: string; hasVariant: number }[] = [];

  for (let i = 0; i < lib.length; i++) {
    const item = lib[i];
    if (!item || !item.n) continue;
    const rawName = item.n;
    const lower = rawName.trim().toLowerCase();
    const noAccent = stripExerciseAccentsFast(rawName);
    const hasVideo = Boolean(item.v || item.vf);
    const hasVariant = rawName.includes('(') ? 1 : 0;

    if (!exactMap.has(rawName)) exactMap.set(rawName, item);
    if (!lowerMap.has(lower)) lowerMap.set(lower, item);
    if (!noAccentMap.has(noAccent)) noAccentMap.set(noAccent, item);

    const entry = { item, lower: rawName.toLowerCase(), hasVariant };
    sortedEntries.push(entry);

    if (hasVideo) {
      if (!videoNoAccentMap.has(noAccent)) videoNoAccentMap.set(noAccent, item);
      videoSortedEntries.push(entry);
    }
  }

  const comparator = (
    a: { item: T; hasVariant: number },
    b: { item: T; hasVariant: number }
  ) => {
    if (a.hasVariant !== b.hasVariant) return a.hasVariant - b.hasVariant;
    return b.item.n.length - a.item.n.length;
  };

  sortedEntries.sort(comparator);
  videoSortedEntries.sort(comparator);

  const built: LibLookupIndex<T> = {
    len: lib.length,
    exactMap,
    lowerMap,
    noAccentMap,
    sortedEntries: sortedEntries.map(({ item, lower }) => ({ item, lower })),
    videoNoAccentMap,
    videoSortedEntries: videoSortedEntries.map(({ item, lower }) => ({ item, lower })),
    matchCache: new Map(),
    findCache: new Map(),
    videoCache: new Map(),
  };

  libLookupCache.set(lib, built);
  return built;
};

export const isCardioExercise = (
  name: string,
  lib?: { n: string; g?: string }[]
): boolean => {
  const clean = (name || '').trim().toLowerCase();
  if (!clean) return false;
  if (lib && lib.length > 0) {
    const matched = getLibLookupIndex(lib).lowerMap.get(clean);
    if (matched) return matched.g === 'Cardio';
  }
  if (BUILTIN_CARDIO_NAMES.has(clean)) return true;
  return CARDIO_KEYWORD_REGEX.test(clean);
};

const MOBILITY_KEYWORD_REGEX =
  /mobilidade|alongamento|isom[ée]tric|couch stretch|90\/90|gato-camelo|world's greatest|tor[áa]cic|dissocia[çc][aã]o|piriforme|pry squat|leg swing|inchworm/i;

export const isMobilityExercise = (
  name: string,
  lib?: { n: string; g?: string }[]
): boolean => {
  const clean = (name || '').trim().toLowerCase();
  if (!clean) return false;
  if (lib && lib.length > 0) {
    const matched = getLibLookupIndex(lib).lowerMap.get(clean);
    if (matched) return matched.g === 'Mobilidade';
  }
  return MOBILITY_KEYWORD_REGEX.test(clean);
};

const RPG_KEYWORD_REGEX =
  /rpg|reeduca[çc][aã]o postural|cadeia mestre|cadeia anterior|cadeia posterior|postural|libera[çc][aã]o miofascial|reabilita[çc][aã]o|les[ãa]o|cervical|lombop[ée]lvica/i;

export const isRpgExercise = (
  name: string,
  lib?: { n: string; g?: string }[]
): boolean => {
  const clean = (name || '').trim().toLowerCase();
  if (!clean) return false;
  if (lib && lib.length > 0) {
    const matched = getLibLookupIndex(lib).lowerMap.get(clean);
    if (matched) return matched.g === 'RPG';
  }
  return RPG_KEYWORD_REGEX.test(clean);
};

export const RPG_CHAIN_LABELS: Record<string, { label: string; desc: string }> = {
  cadeia_mestra: {
    label: 'Cadeia Mestra Global',
    desc: 'Postura global de reeducação com auto-crescimento e expiração prolongada.',
  },
  cadeia_anterior: {
    label: 'Cadeia Anterior',
    desc: 'Alinhamento e liberação de pectoral, psoas e cadeia inspiratória.',
  },
  cadeia_posterior: {
    label: 'Cadeia Posterior',
    desc: 'Descompressão da coluna e alongamento de isquiotibiais e eretores da espinha.',
  },
  cervical: {
    label: 'Cadeia Cervico-Escapular',
    desc: 'Correção de cabeça adiante, alívio de tensão cervical e manguito.',
  },
  lombopelvica: {
    label: 'Estabilização Lombopélvica',
    desc: 'Tratamento de lombalgia, ativação de transverso e controle pélvico.',
  },
};

export interface ParsedExercisePrescription {
  isDuration: boolean;
  isIsometry?: boolean;
  setsCount: number;
  repsOrMinutes: number;
  unitLabel: 'min' | 's' | 'reps';
  displaySummary: string;
}

export const parseExercisePrescription = (
  sr?: string,
  isCardio: boolean = false,
  isIsometryHint: boolean = false
): ParsedExercisePrescription => {
  const raw = (sr || '').trim();
  const normalized = raw.toLowerCase();

  // Multi-block duration (e.g. "2x15min", "3x10 min")
  const multiDurMatch = normalized.match(/^(\d+)\s*x\s*(\d+)\s*(?:min|m|minutos?)$/i);
  if (multiDurMatch) {
    const setsCount = Math.max(1, parseInt(multiDurMatch[1], 10) || 1);
    const mins = Math.max(1, parseInt(multiDurMatch[2], 10) || 10);
    return {
      isDuration: true,
      isIsometry: false,
      setsCount,
      repsOrMinutes: mins,
      unitLabel: 'min',
      displaySummary: setsCount === 1 ? `${mins} min` : `${setsCount}×${mins} min`,
    };
  }

  // Single continuous duration (e.g. "20min", "30 min", "45m")
  const singleDurMatch = normalized.match(/^(\d+)\s*(?:min|m|minutos?)$/i);
  if (singleDurMatch) {
    const mins = Math.max(1, parseInt(singleDurMatch[1], 10) || 20);
    return {
      isDuration: true,
      isIsometry: false,
      setsCount: 1,
      repsOrMinutes: mins,
      unitLabel: 'min',
      displaySummary: `${mins} min`,
    };
  }

  // Multi-set isometric hold in seconds (e.g. "3x30s", "2x45seg", "3x60 segundos")
  const multiSecMatch = normalized.match(/^(\d+)\s*x\s*(\d+)\s*(?:s|seg|segundos?)$/i);
  if (multiSecMatch) {
    const setsCount = Math.max(1, parseInt(multiSecMatch[1], 10) || 1);
    const secs = Math.max(5, parseInt(multiSecMatch[2], 10) || 30);
    return {
      isDuration: true,
      isIsometry: true,
      setsCount,
      repsOrMinutes: secs,
      unitLabel: 's',
      displaySummary: setsCount === 1 ? `${secs}s` : `${setsCount}×${secs}s`,
    };
  }

  // Single isometric hold in seconds (e.g. "30s", "45seg")
  const singleSecMatch = normalized.match(/^(\d+)\s*(?:s|seg|segundos?)$/i);
  if (singleSecMatch) {
    const secs = Math.max(5, parseInt(singleSecMatch[1], 10) || 30);
    return {
      isDuration: true,
      isIsometry: true,
      setsCount: 1,
      repsOrMinutes: secs,
      unitLabel: 's',
      displaySummary: `${secs}s`,
    };
  }

  // Bare number on a cardio or isometry exercise
  const bareNumMatch = normalized.match(/^(\d+)$/);
  if (bareNumMatch && isCardio) {
    const mins = Math.max(1, parseInt(bareNumMatch[1], 10) || 20);
    return {
      isDuration: true,
      isIsometry: false,
      setsCount: 1,
      repsOrMinutes: mins,
      unitLabel: 'min',
      displaySummary: `${mins} min`,
    };
  }
  if (bareNumMatch && isIsometryHint) {
    const secs = Math.max(5, parseInt(bareNumMatch[1], 10) || 30);
    return {
      isDuration: true,
      isIsometry: true,
      setsCount: 1,
      repsOrMinutes: secs,
      unitLabel: 's',
      displaySummary: `${secs}s`,
    };
  }

  // Standard Sets x Reps (e.g. "3x12", "4x5")
  const parts = raw.split(/x/i);
  if (parts.length >= 2) {
    const setsCount = Math.max(0, parseInt(parts[0], 10) || 0);
    const repsCount = Math.max(0, parseInt(parts[1], 10) || 0);
    return {
      isDuration: false,
      isIsometry: false,
      setsCount,
      repsOrMinutes: repsCount,
      unitLabel: 'reps',
      displaySummary:
        setsCount > 0 && repsCount > 0 ? `${setsCount}×${repsCount}` : raw || '3×10',
    };
  }

  if (isCardio) {
    return {
      isDuration: true,
      isIsometry: false,
      setsCount: 1,
      repsOrMinutes: 20,
      unitLabel: 'min',
      displaySummary: raw || '20 min',
    };
  }

  if (isIsometryHint) {
    return {
      isDuration: true,
      isIsometry: true,
      setsCount: 3,
      repsOrMinutes: 30,
      unitLabel: 's',
      displaySummary: raw || '3×30s',
    };
  }

  const fallbackSets = parseInt(raw, 10) || 3;
  return {
    isDuration: false,
    isIsometry: false,
    setsCount: fallbackSets,
    repsOrMinutes: 10,
    unitLabel: 'reps',
    displaySummary: raw || `${fallbackSets}×10`,
  };
};

export const getExerciseSetsCount = (
  ex: { sr?: string; n?: string; mobilityMode?: 'reps' | 'isometria' },
  lib?: { n: string; g?: string }[]
): number => {
  return parseExercisePrescription(
    ex.sr,
    isCardioExercise(ex.n || '', lib),
    ex.mobilityMode === 'isometria'
  ).setsCount;
};

export const getRecommendedRestSeconds = (
  ex: {
    n: string;
    p?: number;
    restSec?: number;
    mobilityMode?: 'reps' | 'isometria';
    stretchType?: 'dinamico' | 'estatico';
  },
  libItem?: { n: string; g?: string; defaultRestSec?: number } | null,
  studentDefaultRestSec?: number,
  setType: 'w' | 'b' | 's' = 's'
): number => {
  if (setType === 'w') {
    if (ex.restSec && ex.restSec > 0 && ex.restSec < 45) return ex.restSec;
    return 45;
  }
  const baseWorkingRest = (() => {
    if (typeof ex.restSec === 'number' && ex.restSec > 0) return ex.restSec;
    if (libItem?.defaultRestSec && libItem.defaultRestSec > 0) return libItem.defaultRestSec;
    if (typeof studentDefaultRestSec === 'number' && studentDefaultRestSec > 0) {
      return studentDefaultRestSec;
    }
    if (
      libItem?.g === 'Mobilidade' ||
      libItem?.g === 'Cardio' ||
      Boolean(ex.mobilityMode) ||
      Boolean(ex.stretchType) ||
      isMobilityExercise(ex.n) ||
      isCardioExercise(ex.n)
    ) {
      return 30;
    }
    if (isPowerliftingExercise(ex.n) || (ex.p || 0) >= 80) {
      return 150;
    }
    return 90;
  })();

  if (setType === 'b') {
    return Math.max(45, Math.round(baseWorkingRest * 0.75));
  }
  return baseWorkingRest;
};

export interface DivisionMeta {
  id: PowerliftingDivision;
  label: string;
  shortLabel: string;
  badge: string;
  description: string;
  color: string;
  badgeBg: string;
  badgeBorder: string;
  defaultSquatEquip: ExerciseEquipmentTag;
  defaultBenchEquip: ExerciseEquipmentTag;
  defaultDeadliftEquip: ExerciseEquipmentTag;
  squatCarryoverDefault: number;
  benchCarryoverDefault: number;
  deadliftCarryoverDefault: number;
}

export const POWERLIFTING_DIVISIONS: DivisionMeta[] = [
  {
    id: 'raw_joelheira',
    label: 'Raw (Joelheira)',
    shortLabel: 'Raw Joelheira',
    badge: '🦵 Raw · Joelheira',
    description:
      'Powerlifting Clássico com cinto, munhequeiras e joelheiras (sleeves). Progressão direta sobre 1RM Raw.',
    color: '#6fa8bf',
    badgeBg: 'bg-[#6fa8bf]/15',
    badgeBorder: 'border-[#6fa8bf]/50',
    defaultSquatEquip: 'raw_joelheira',
    defaultBenchEquip: 'raw_joelheira',
    defaultDeadliftEquip: 'raw_joelheira',
    squatCarryoverDefault: 1.0,
    benchCarryoverDefault: 1.0,
    deadliftCarryoverDefault: 1.0,
  },
  {
    id: 'raw_faixa',
    label: 'Raw com Faixa',
    shortLabel: 'Raw de Faixa',
    badge: '🩹 Raw · Faixa',
    description:
      'Agachamento com faixas de joelho (wraps); supino e terra em padrão Raw. Alterna blocos sem faixa na base e faixas progressivas no pico.',
    color: '#d9ac3c',
    badgeBg: 'bg-[#d9ac3c]/15',
    badgeBorder: 'border-[#d9ac3c]/50',
    defaultSquatEquip: 'raw_faixa',
    defaultBenchEquip: 'raw_joelheira',
    defaultDeadliftEquip: 'raw_joelheira',
    squatCarryoverDefault: 1.08,
    benchCarryoverDefault: 1.0,
    deadliftCarryoverDefault: 1.0,
  },
  {
    id: 'equipado',
    label: 'Equipado',
    shortLabel: 'Equipado',
    badge: '🛡️ Equipado',
    description:
      'Macaquinho de agachamento/terra, faixa de joelho e camisa de supino. Periodiza alças baixas, board press e equipamento completo.',
    color: '#c0261c',
    badgeBg: 'bg-[#c0261c]/15',
    badgeBorder: 'border-[#c0261c]/50',
    defaultSquatEquip: 'equipado_completo',
    defaultBenchEquip: 'camisa_supino',
    defaultDeadliftEquip: 'equipado_completo',
    squatCarryoverDefault: 1.25,
    benchCarryoverDefault: 1.22,
    deadliftCarryoverDefault: 1.08,
  },
];

export const getDivisionMeta = (division?: PowerliftingDivision): DivisionMeta => {
  return (
    POWERLIFTING_DIVISIONS.find((d) => d.id === division) || POWERLIFTING_DIVISIONS[0]
  );
};

export interface EquipmentOptionMeta {
  id: ExerciseEquipmentTag;
  label: string;
  shortLabel: string;
  badge: string;
  color: string;
  badgeBg: string;
  badgeBorder: string;
}

export const EXERCISE_EQUIPMENT_OPTIONS: EquipmentOptionMeta[] = [
  {
    id: 'sem_acessorios',
    label: 'Sem Acessórios (Sem Cinto / Joelheira)',
    shortLabel: 'Sem Acessórios',
    badge: '🚫 Sem Acessórios',
    color: '#34d399',
    badgeBg: 'bg-[#34d399]/15',
    badgeBorder: 'border-[#34d399]/45',
  },
  {
    id: 'raw_joelheira',
    label: 'Raw (Joelheira / Sem Faixa)',
    shortLabel: 'Joelheira',
    badge: '🦵 Joelheira',
    color: '#6fa8bf',
    badgeBg: 'bg-[#6fa8bf]/15',
    badgeBorder: 'border-[#6fa8bf]/45',
  },
  {
    id: 'faixa_treino',
    label: 'Faixa Moderada (Treino)',
    shortLabel: 'Faixa Treino',
    badge: '🩹 Faixa Treino',
    color: '#e67e22',
    badgeBg: 'bg-[#e67e22]/15',
    badgeBorder: 'border-[#e67e22]/45',
  },
  {
    id: 'raw_faixa',
    label: 'Faixa de Joelho (Competição)',
    shortLabel: 'Faixa Comp.',
    badge: '🩹 Faixa Comp.',
    color: '#d9ac3c',
    badgeBg: 'bg-[#d9ac3c]/15',
    badgeBorder: 'border-[#d9ac3c]/50',
  },
  {
    id: 'alcas_baixas',
    label: 'Macaquinho (Alças Baixas)',
    shortLabel: 'Alças Baixas',
    badge: '🥋 Alças Baixas',
    color: '#9b59b6',
    badgeBg: 'bg-[#9b59b6]/15',
    badgeBorder: 'border-[#9b59b6]/50',
  },
  {
    id: 'equipado_completo',
    label: 'Equipado Completo (Macaquinho + Faixa)',
    shortLabel: 'Equipado',
    badge: '🛡️ Equipado',
    color: '#c0261c',
    badgeBg: 'bg-[#c0261c]/15',
    badgeBorder: 'border-[#c0261c]/50',
  },
  {
    id: 'camisa_supino',
    label: 'Camisa de Supino',
    shortLabel: 'Camisa Supino',
    badge: '👕 Camisa',
    color: '#c0261c',
    badgeBg: 'bg-[#c0261c]/15',
    badgeBorder: 'border-[#c0261c]/50',
  },
  {
    id: 'board_press',
    label: 'Camisa + Board / Toque',
    shortLabel: 'Camisa + Board',
    badge: '🪵 Camisa + Board',
    color: '#e67e22',
    badgeBg: 'bg-[#e67e22]/15',
    badgeBorder: 'border-[#e67e22]/50',
  },
];

export const getEquipmentMeta = (equip?: string): EquipmentOptionMeta | null => {
  if (!equip) return null;
  return EXERCISE_EQUIPMENT_OPTIONS.find((item) => item.id === equip) || null;
};

export interface MethodologyMeta {
  id: TrainingMethodology;
  name: string;
  shortLabel: string;
  defaultDetail: string;
  protocolPresets: string[];
  supportsPairing?: boolean;
  color: string;
  badgeBg: string;
  badgeBorder: string;
}

export const METHODOLOGIES: MethodologyMeta[] = [
  {
    id: 'Tradicional',
    name: 'Série Tradicional',
    shortLabel: 'Tradicional',
    defaultDetail: '',
    protocolPresets: ['Séries diretas com 60-90s de descanso', 'Execução controlada e amplitude total'],
    color: '#ab9a86',
    badgeBg: 'bg-[#211312]',
    badgeBorder: 'border-[#3b1b18]',
  },
  {
    id: 'Drop Set',
    name: 'Drop Set',
    shortLabel: 'Drop Set',
    defaultDetail: 'Última série com 2 reduções de -20% na carga até a falha sem descanso.',
    protocolPresets: [
      'Última série com 2 drops de -20% até a falha sem descanso',
      'Todas as séries com 1 drop de -25% imediato',
      'Drop Triplo (-20% / -20% / -20%) na última série',
    ],
    color: '#c0261c',
    badgeBg: 'bg-[#c0261c]/15',
    badgeBorder: 'border-[#c0261c]/50',
  },
  {
    id: 'Cluster Set',
    name: 'Cluster Set',
    shortLabel: 'Cluster Set',
    defaultDetail: 'Dividir cada série em blocos de 2+2+2 reps com 15s de pausa intra-série.',
    protocolPresets: [
      'Blocos de 2+2+2 reps com 15s de pausa intra-série',
      'Blocos de 4+4+4 reps com 15s de pausa intra-série',
      '5 blocos de 3 reps com 20s de descanso entre blocos',
    ],
    color: '#d9ac3c',
    badgeBg: 'bg-[#d9ac3c]/15',
    badgeBorder: 'border-[#d9ac3c]/50',
  },
  {
    id: 'Bi-Set / Super-Set',
    name: 'Bi-Set / Super-Set',
    shortLabel: 'Bi-Set',
    defaultDetail: 'Executar em sequência direta com o exercício pareado sem descanso entre eles.',
    protocolPresets: [
      'Executar em sequência direta com o próximo exercício sem descanso',
      'Super-set antagonista: alternar sem pausa e descansar 90s ao final',
      'Bi-set agonista para máximo estresse metabólico',
    ],
    supportsPairing: true,
    color: '#6fa8bf',
    badgeBg: 'bg-[#6fa8bf]/15',
    badgeBorder: 'border-[#6fa8bf]/50',
  },
  {
    id: 'Rest-Pause',
    name: 'Rest-Pause',
    shortLabel: 'Rest-Pause',
    defaultDetail: 'Executar até RPE 9, descansar 15s e completar +2 mini-séries até a falha.',
    protocolPresets: [
      'Executar até RPE 9, descansar 15s e completar +2 mini-séries até a falha',
      'Série principal + 15s pausa + máx reps + 15s pausa + máx reps',
    ],
    color: '#e67e22',
    badgeBg: 'bg-[#e67e22]/15',
    badgeBorder: 'border-[#e67e22]/50',
  },
  {
    id: 'Myo-Reps',
    name: 'Myo-Reps',
    shortLabel: 'Myo-Reps',
    defaultDetail: 'Série de ativação (12-15 reps) + 3-4 mini-blocos de 3-5 reps com 15s de pausa.',
    protocolPresets: [
      'Ativação 12-15 reps (RPE 9) + 3 a 4 mini-blocos de 4 reps (15s pausa)',
      'Ativação 15 reps + mini-séries de 3 reps até cair a velocidade',
    ],
    color: '#9b59b6',
    badgeBg: 'bg-[#9b59b6]/15',
    badgeBorder: 'border-[#9b59b6]/50',
  },
  {
    id: 'Tri-Set',
    name: 'Tri-Set / Giant Set',
    shortLabel: 'Tri-Set',
    defaultDetail: 'Executar 3 exercícios em circuito contínuo sem descanso entre eles.',
    protocolPresets: [
      'Sequência de 3 exercícios seguidos sem descanso, pausa 90s após o 3º',
      'Circuito metabólico focado no mesmo grupamento',
    ],
    supportsPairing: true,
    color: '#6fa8bf',
    badgeBg: 'bg-[#6fa8bf]/15',
    badgeBorder: 'border-[#6fa8bf]/50',
  },
  {
    id: 'Pré-Exaustão',
    name: 'Pré-Exaustão',
    shortLabel: 'Pré-Exaustão',
    defaultDetail: 'Isolador até próximo à falha seguido imediatamente de exercício composto.',
    protocolPresets: [
      'Executar isolador antes do composto sem descanso entre eles',
      '12 reps no isolador (RPE 9) + série imediata no multiarticular',
    ],
    supportsPairing: true,
    color: '#e67e22',
    badgeBg: 'bg-[#e67e22]/15',
    badgeBorder: 'border-[#e67e22]/50',
  },
  {
    id: 'Top Set + Back-off',
    name: 'Top Set + Back-off',
    shortLabel: 'Top + Back-off',
    defaultDetail: '1 série principal pesada (Top Set) + séries de volume com -12% da carga.',
    protocolPresets: [
      '1 série principal pesada (Top Set) + séries de volume com -12% da carga',
      'Top Set RPE 8.5 + 3 séries Back-off com -15% de carga',
    ],
    color: '#d9ac3c',
    badgeBg: 'bg-[#d9ac3c]/15',
    badgeBorder: 'border-[#d9ac3c]/50',
  },
  {
    id: 'AMRAP',
    name: 'AMRAP (Máx. Reps)',
    shortLabel: 'AMRAP',
    defaultDetail: 'Na última série, realizar o máximo de repetições válidas mantendo a técnica.',
    protocolPresets: [
      'Na última série, realizar o máximo de repetições válidas mantendo a técnica',
      'Última série com RIR 0-1 (parar antes de perder a forma)',
    ],
    color: '#c0261c',
    badgeBg: 'bg-[#c0261c]/15',
    badgeBorder: 'border-[#c0261c]/50',
  },
  {
    id: 'Tempo Controlado',
    name: 'Tempo / Excêntrica Controlada',
    shortLabel: 'Tempo Controlado',
    defaultDetail: 'Descida controlada em 3s, pausa de 1s na base, subida explosiva (3-1-X-0).',
    protocolPresets: [
      'Descida controlada em 3s, pausa de 1s na base, subida explosiva (3-1-X-0)',
      'Excêntrica lenta de 4 segundos em todas as repetições',
    ],
    color: '#6fa8bf',
    badgeBg: 'bg-[#6fa8bf]/15',
    badgeBorder: 'border-[#6fa8bf]/50',
  },
  {
    id: 'Pausa Isométrica',
    name: 'Pausa Isométrica',
    shortLabel: 'Pausa Isométrica',
    defaultDetail: 'Sustentar pausa rígida de 2s no ponto de maior tensão (sticking point).',
    protocolPresets: [
      'Sustentar pausa rígida de 2s no ponto de maior tensão (sticking point)',
      'Pico de contração isométrica de 2s em cada repetição',
    ],
    color: '#d9ac3c',
    badgeBg: 'bg-[#d9ac3c]/15',
    badgeBorder: 'border-[#d9ac3c]/50',
  },
  {
    id: 'Wave Loading',
    name: 'Wave Loading (Ondulatório)',
    shortLabel: 'Wave Loading',
    defaultDetail: 'Ondular cargas entre séries (ex: 3-2-1 reps subindo carga, repetir onda).',
    protocolPresets: [
      'Ondular cargas entre séries (3-2-1 reps subindo carga, repetir onda)',
      'Onda 6-4-2 reps aumentando carga a cada degrau',
    ],
    color: '#e67e22',
    badgeBg: 'bg-[#e67e22]/15',
    badgeBorder: 'border-[#e67e22]/50',
  },
];

export const getMethodologyMeta = (method?: string): MethodologyMeta | null => {
  if (!method || method === 'Tradicional') return null;
  return METHODOLOGIES.find((m) => m.id === method) || null;
};

export const getExpectedPairedExtraCount = (method?: string): number => {
  if (method === 'Tri-Set') return 2;
  if (method === 'Bi-Set / Super-Set' || method === 'Pré-Exaustão') return 1;
  return 0;
};

export const getSafeExternalVideoUrl = (url?: string | null): string | null => {
  const trimmed = (url || '').trim();
  if (!trimmed || trimmed.startsWith('firestore-media://')) return null;
  if (trimmed.startsWith('/api/chat/media/')) {
    return typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}${trimmed}`
      : trimmed;
  }
  if (/^https?:\/\/\S+/i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.pathname.startsWith('/api/chat/media/')) {
        const rel = `${parsed.pathname}${parsed.search}`;
        return typeof window !== 'undefined' && window.location?.origin
          ? `${window.location.origin}${rel}`
          : rel;
      }
    } catch {}
    return trimmed;
  }
  if (/^(?:www\.)?(?:youtube\.com|youtu\.be|vimeo\.com|instagram\.com|drive\.google\.com|dropbox\.com)\/\S+/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
};

export const getResolvedMethodPairs = (
  ex: Pick<ExerciseSetItem, 'method' | 'methodPair' | 'methodPairs'> & {
    sr?: string;
    k?: number;
  },
  fallbackSr = '3x12'
): PairedMethodExercise[] => {
  const meta = getMethodologyMeta(ex.method);
  if (!meta?.supportsPairing) return [];

  if (Array.isArray(ex.methodPairs) && ex.methodPairs.length > 0) {
    return ex.methodPairs
      .filter((item) => item && typeof item.n === 'string' && item.n.trim().length > 0)
      .map((item) => ({
        n: item.n.trim(),
        sr: (item.sr || ex.sr || fallbackSr).trim(),
        k: Number.isFinite(Number(item.k)) ? Math.max(0, Number(item.k)) : 0,
        ...(item.videoUrl?.trim() ? { videoUrl: item.videoUrl.trim() } : {}),
      }));
  }

  const rawPair = (ex.methodPair || '').trim();
  if (!rawPair) return [];

  const splitNames = rawPair
    .split(/\s*\+\s*/)
    .map((part) => part.trim())
    .filter(Boolean);

  return splitNames.map((name) => ({
    n: name,
    sr: (ex.sr || fallbackSr).trim(),
    k: 0,
  }));
};

export const formatMethodPairSummary = (
  ex: Pick<ExerciseSetItem, 'method' | 'methodPair' | 'methodPairs'>
): string => {
  const pairs = getResolvedMethodPairs(ex);
  if (pairs.length > 0) {
    return pairs.map((p) => p.n).join(' + ');
  }
  return (ex.methodPair || '').trim();
};

export const getRecommendedMethodologies = (item?: {
  n: string;
  g?: string;
  methodOptions?: TrainingMethodology[];
  defaultMethod?: TrainingMethodology;
}): TrainingMethodology[] => {
  if (item?.methodOptions && item.methodOptions.length > 0) {
    return item.methodOptions;
  }
  if (!item) {
    return ['Tradicional', 'Drop Set', 'Cluster Set', 'Bi-Set / Super-Set', 'Rest-Pause'];
  }
  if (isPowerliftingExercise(item.n)) {
    return [
      'Tradicional',
      'Top Set + Back-off',
      'Cluster Set',
      'Pausa Isométrica',
      'Tempo Controlado',
      'Wave Loading',
      'AMRAP',
    ];
  }
  if (item.g === 'Cardio' || item.g === 'Core') {
    return ['Tradicional', 'Tempo Controlado', 'Pausa Isométrica', 'AMRAP', 'Bi-Set / Super-Set'];
  }
  if (item.g === 'Mobilidade') {
    return ['Tradicional', 'Pausa Isométrica', 'Tempo Controlado', 'Bi-Set / Super-Set'];
  }
  return [
    'Tradicional',
    'Drop Set',
    'Cluster Set',
    'Bi-Set / Super-Set',
    'Rest-Pause',
    'Myo-Reps',
    'Pré-Exaustão',
    'Tempo Controlado',
  ];
};

export const esc = (s?: string | null): string =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] || c));

export const e1 = (k: number, r: number): number => k * (1 + r / 30);

export const iso = (d: Date = new Date()): string => {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const uid = (): string => Math.random().toString(36).slice(2, 9);

export const round25 = (v: number): number => Math.round(v / 2.5) * 2.5;

export const LOAD_ROUNDING_OPTIONS: {
  step: LoadRoundingStep;
  shortLabel: string;
  label: string;
  description: string;
}[] = [
  {
    step: 2.5,
    shortLabel: '2,5 kg',
    label: '2,5 kg (Padrão · anilhas de 1,25 kg)',
    description: 'Padrão powerlifting com anilhas de 1,25 kg por lado',
  },
  {
    step: 5,
    shortLabel: '5 kg',
    label: '5 kg (Academia de rede · menor anilha 2,5 kg)',
    description: 'Para academias sem anilhas de 1,25 kg (salto de 2,5 kg por lado)',
  },
  {
    step: 10,
    shortLabel: '10 kg',
    label: '10 kg (Academia de rede · menor anilha 5 kg)',
    description: 'Para academias sem anilhas de 1,25 kg e 2,5 kg (salto de 5 kg por lado)',
  },
  {
    step: 2,
    shortLabel: '2 kg',
    label: '2 kg (Anilhas de 1 kg por lado)',
    description: 'Progressão em incrementos pares de 2 kg totais',
  },
  {
    step: 1,
    shortLabel: '1 kg',
    label: '1 kg (Máquinas / Microcargas)',
    description: 'Ajuste fino de 1 em 1 kg para máquinas ou halteres',
  },
];

export const getStudentLoadRoundingStep = (
  st?: Partial<Student> | null
): LoadRoundingStep => {
  const step = st?.loadRoundingStep;
  return step === 1 || step === 2 || step === 2.5 || step === 5 || step === 10
    ? step
    : 2.5;
};

export const roundToStep = (v: number, step: number = 2.5): number => {
  if (!Number.isFinite(v) || v <= 0) return 0;
  const safeStep = step > 0 ? step : 2.5;
  const rounded = Math.round(v / safeStep) * safeStep;
  return Math.round(rounded * 100) / 100;
};

export const hashPassword = (s: string): string => {
  let x = 5381;
  const str = 'tj' + s;
  for (let i = 0; i < str.length; i++) {
    x = ((x * 33) ^ str.charCodeAt(i)) >>> 0;
  }
  return x.toString(36);
};

export const buildPasswordCandidates = (rawPass: string): string[] => {
  const hashes = new Set<string>();
  const trimmed = String(rawPass || '').trim();
  const unwrapped = trimmed.replace(/^[*_`"']+|[*_`"']+$/g, '').trim();
  [rawPass, trimmed, unwrapped].forEach((val) => {
    if (val) {
      hashes.add(hashPassword(val));
      hashes.add(hashPassword(val.toLowerCase()));
      hashes.add(hashPassword(val.toUpperCase()));
      hashes.add(hashPassword(val.charAt(0).toUpperCase() + val.slice(1)));
      hashes.add(hashPassword(val.charAt(0).toLowerCase() + val.slice(1)));
    }
  });
  return Array.from(hashes);
};

export const generateTemporaryPassword = (length = 6): string => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(length);
      crypto.getRandomValues(bytes);
      for (let i = 0; i < bytes.length; i++) {
        result += chars[bytes[i] % chars.length];
      }
      return result;
    }
  } catch {}
  for (let i = 0; i < length; i++) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }
  return result;
};

export const formatWhatsAppPhoneDigits = (raw?: string): string => {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  if (digits.length >= 12) {
    return digits;
  }
  return '';
};

export const buildStudentTempPasswordWhatsAppText = (params: {
  studentName: string;
  username: string;
  tempPassword: string;
  appUrl: string;
  teamName?: string;
  requirePasswordChange?: boolean;
}): string => {
  const firstName = (params.studentName || 'Aluno').trim().split(/\s+/)[0];
  const appLabel = params.teamName?.trim() || 'Team John Consultorias';
  const isTemp = params.requirePasswordChange !== false;
  const lines = [
    `Olá ${firstName}! Seguem seus dados para entrar no app *${appLabel}*:`,
    '',
    `👤 Usuário: *${params.username}*`,
    isTemp
      ? `🔑 Senha temporária: *${params.tempPassword}*`
      : `🔑 Senha de acesso: *${params.tempPassword}*`,
  ];
  if (params.appUrl) {
    lines.push(`📱 Acesse o app: ${params.appUrl}`);
  }
  if (isTemp) {
    lines.push('');
    lines.push('Assim que entrar com esta senha, o próprio app vai pedir para você criar a sua nova senha pessoal.');
  }
  return lines.join('\n');
};

export const buildStudentTempPasswordWhatsAppUrl = (params: {
  studentName: string;
  username: string;
  tempPassword: string;
  appUrl: string;
  phone?: string;
  teamName?: string;
  requirePasswordChange?: boolean;
}): string => {
  const text = buildStudentTempPasswordWhatsAppText(params);
  const phoneDigits = formatWhatsAppPhoneDigits(params.phone);
  const query = phoneDigits
    ? `phone=${encodeURIComponent(phoneDigits)}&text=${encodeURIComponent(text)}`
    : `text=${encodeURIComponent(text)}`;
  return `https://api.whatsapp.com/send?${query}`;
};

export const formatBRL = (v: number): string =>
  'R$ ' + (+v || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export const formatDateBR = (s: string): string => {
  if (!s) return '';
  const parts = s.split('-');
  if (parts.length !== 3) return s;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

export const addMonthsToISO = (startDateStr: string, months: number): string => {
  const d = new Date(startDateStr + 'T12:00:00');
  d.setMonth(d.getMonth() + months);
  return iso(d);
};

export interface WarmupSetSuggestion {
  kg: number;
  reps: number;
  pct: number;
  restSec: number;
  cue: string;
}

export interface WarmupRoutine {
  protocolName: string;
  summary: string;
  sets: WarmupSetSuggestion[];
}

const roundWarmupKg = (rawKg: number, step: LoadRoundingStep = 2.5): number => {
  if (rawKg <= 0) return 0;
  if (rawKg < 10 && step <= 2.5) return Math.max(1, Math.round(rawKg));
  return Math.max(step, roundToStep(rawKg, step));
};

// Intelligent warm-up routine generator based on work sets weight, exercise type, and target reps
export const generateWarmupRoutine = (
  targetWeight: number,
  exerciseName: string = '',
  workReps: number = 5,
  roundingStep: LoadRoundingStep = 2.5
): WarmupRoutine => {
  const isPwr = isPowerliftingExercise(exerciseName);
  const w = Math.max(0, +targetWeight || 0);

  if (w === 0) {
    return {
      protocolName: isPwr ? 'Ativação Técnica' : 'Ativação Articular Leve',
      summary: 'Defina a carga de trabalho para cálculo exato em kg',
      sets: [
        { kg: 0, reps: 10, pct: 50, restSec: 45, cue: '50% da carga alvo · Amplitude e controle' },
        { kg: 0, reps: 5, pct: 75, restSec: 60, cue: '75% da carga alvo · Aproximação técnica' },
      ],
    };
  }

  let template: { kg: number; reps: number; pct: number; restSec: number; cue: string }[] = [];
  let protocolName = 'Rampa Progressiva';

  if (isPwr || w >= 80) {
    if (w >= 140) {
      protocolName = 'Rampa Powerlifting Pesada (5 séries)';
      template = [
        { kg: isPwr ? 20 : w * 0.3, reps: 8, pct: isPwr ? Math.round((20 / w) * 100) : 30, restSec: 45, cue: isPwr ? 'Barra vazia · Mobilidade e padrão motor' : 'Carga leve · Fluxo e técnica' },
        { kg: w * 0.45, reps: 5, pct: 45, restSec: 45, cue: 'Ativação muscular e brace' },
        { kg: w * 0.65, reps: 3, pct: 65, restSec: 60, cue: 'Ritmo técnico e aceleração' },
        { kg: w * 0.8, reps: 2, pct: 80, restSec: 75, cue: 'Aproximação de carga' },
        { kg: w * 0.9, reps: 1, pct: 90, restSec: 90, cue: 'Potenciação neural (PAP)' },
      ];
    } else if (w >= 60) {
      protocolName = isPwr ? 'Rampa Powerlifting Padrão (4 séries)' : 'Rampa Composta (4 séries)';
      template = [
        { kg: isPwr ? 20 : w * 0.35, reps: 8, pct: isPwr ? Math.round((20 / w) * 100) : 35, restSec: 45, cue: isPwr ? 'Barra vazia · Soltura e técnica' : 'Carga leve · Mobilidade' },
        { kg: w * 0.5, reps: 5, pct: 50, restSec: 45, cue: 'Ativação e controle' },
        { kg: w * 0.7, reps: 3, pct: 70, restSec: 60, cue: 'Aproximação de carga' },
        { kg: w * 0.85, reps: workReps <= 3 ? 1 : 2, pct: 85, restSec: 90, cue: 'Potenciação antes do work set' },
      ];
    } else if (w >= 25) {
      protocolName = 'Rampa Moderada (3 séries)';
      template = [
        { kg: isPwr ? 20 : w * 0.45, reps: 8, pct: isPwr ? Math.round((20 / w) * 100) : 45, restSec: 45, cue: 'Aquecimento articular' },
        { kg: w * 0.65, reps: 5, pct: 65, restSec: 45, cue: 'Ativação técnica' },
        { kg: w * 0.82, reps: 3, pct: 82, restSec: 60, cue: 'Aproximação final' },
      ];
    } else {
      protocolName = 'Ativação Leve (2 séries)';
      template = [
        { kg: w * 0.5, reps: 8, pct: 50, restSec: 45, cue: 'Aquecimento local' },
        { kg: w * 0.75, reps: 4, pct: 75, restSec: 45, cue: 'Preparação final' },
      ];
    }
  } else {
    // Accessory / Hypertrophy specific ramp (avoids unnecessary 20kg barbell step)
    if (w >= 40) {
      protocolName = 'Rampa Acessório / Hipertrofia (3 séries)';
      template = [
        { kg: w * 0.45, reps: Math.min(12, Math.max(8, workReps)), pct: 45, restSec: 45, cue: 'Fluxo sanguíneo e amplitude' },
        { kg: w * 0.7, reps: Math.min(6, Math.max(4, Math.ceil(workReps * 0.6))), pct: 70, restSec: 60, cue: 'Aproximação de carga' },
        { kg: w * 0.85, reps: 3, pct: 85, restSec: 60, cue: 'Potenciação sem gerar fadiga' },
      ];
    } else {
      protocolName = 'Rampa Acessório Leve (2 séries)';
      template = [
        { kg: w * 0.55, reps: Math.min(10, Math.max(6, workReps)), pct: 55, restSec: 45, cue: 'Aquecimento articular local' },
        { kg: w * 0.8, reps: Math.min(5, Math.max(3, Math.ceil(workReps * 0.5))), pct: 80, restSec: 45, cue: 'Preparação antes da série válida' },
      ];
    }
  }

  // Round weights and ensure strictly ascending steps below targetWeight
  const sets: WarmupSetSuggestion[] = [];
  for (const step of template) {
    const roundedKg = roundWarmupKg(step.kg, roundingStep);
    if (roundedKg <= 0 || roundedKg >= w) continue;
    if (sets.length > 0 && roundedKg <= sets[sets.length - 1].kg) continue;
    sets.push({
      kg: roundedKg,
      reps: step.reps,
      pct: Math.round((roundedKg / w) * 100),
      restSec: step.restSec,
      cue: step.cue,
    });
  }

  if (sets.length === 0 && w > 0) {
    const fallbackKg =
      w < 10 && roundingStep <= 2.5
        ? Math.max(1, Math.floor(w * 0.6))
        : roundToStep(w * 0.6, roundingStep);
    if (fallbackKg > 0 && fallbackKg < w) {
      sets.push({
        kg: fallbackKg,
        reps: 6,
        pct: Math.round((fallbackKg / w) * 100),
        restSec: 45,
        cue: 'Ativação pré-carga',
      });
    }
  }

  return {
    protocolName,
    summary: `Calculado automaticamente para work sets de ${w} kg (arred. ${String(roundingStep).replace('.', ',')} kg)`,
    sets,
  };
};

// Ramp generator for warm-up sets (backward-compatible tuple output)
export const calcRamp = (
  targetWeight: number,
  exerciseName: string = '',
  workReps: number = 5,
  roundingStep: LoadRoundingStep = 2.5
): [number, number][] => {
  return generateWarmupRoutine(targetWeight, exerciseName, workReps, roundingStep).sets.map((s) => [s.kg, s.reps]);
};

export interface ResolvedExerciseRM {
  rm: number;
  sourceLift: string | null;
  factor: number;
  suggestedFactor: number;
  isVariation: boolean;
}

export const getResolvedExerciseRM = (st: Student, x: ExerciseSetItem): ResolvedExerciseRM => {
  const variation = getPercentVariationInfo(x.n);
  const suggestedFactor = variation ? variation.defaultFactor : 1.0;

  if (x.rmRef === 'manual') {
    return { rm: 0, sourceLift: null, factor: 1, suggestedFactor, isVariation: Boolean(variation) };
  }

  // 1. Explicit coach link (Agachamento, Supino, Terra, OHP, Agachamento (Faixa), etc.)
  if (x.rmRef === OHP_BASE_KEY || x.rmRef === 'Desenvolvimento Militar') {
    const directOhp = Number(st.rm?.[OHP_BASE_KEY] || st.rm?.['Desenvolvimento Militar'] || 0);
    const varFactor = variation?.baseLift === 'OHP' ? variation.defaultFactor : 1.0;
    if (directOhp > 0) {
      const factor = x.rmFactor ?? varFactor;
      return {
        rm: directOhp,
        sourceLift: OHP_BASE_KEY,
        factor,
        suggestedFactor: varFactor,
        isVariation: factor !== 1.0 || varFactor !== 1.0 || x.n !== 'Desenvolvimento Militar',
      };
    }
    if (st.rm?.Supino && st.rm.Supino > 0) {
      const estSuggest = Math.round(OHP_DEFAULT_BENCH_RATIO * varFactor * 100) / 100;
      const factor = x.rmFactor ?? estSuggest;
      return {
        rm: st.rm.Supino,
        sourceLift: `Supino (Est. OHP ${Math.round(OHP_DEFAULT_BENCH_RATIO * 100)}%)`,
        factor,
        suggestedFactor: estSuggest,
        isVariation: true,
      };
    }
    return {
      rm: 0,
      sourceLift: OHP_BASE_KEY,
      factor: x.rmFactor ?? varFactor,
      suggestedFactor: varFactor,
      isVariation: true,
    };
  }

  if (x.rmRef && st.rm[x.rmRef]) {
    const factor = x.rmFactor ?? 1.0;
    return {
      rm: st.rm[x.rmRef],
      sourceLift: x.rmRef,
      factor,
      suggestedFactor,
      isVariation: Boolean(variation) || x.rmRef !== x.n || factor !== 1.0,
    };
  }

  // 2. Equipment-aware 1RM resolution (Raw de Faixa / Equipado) for the 3 Powerlifting lifts
  const inferredBaseLift: 'Agachamento' | 'Supino' | 'Terra' | null =
    variation && variation.baseLift !== 'OHP'
      ? variation.baseLift
      : LIFTS.includes(x.n as any)
      ? (x.n as 'Agachamento' | 'Supino' | 'Terra')
      : null;

  if (x.equip && inferredBaseLift) {
    if (
      (x.equip === 'raw_faixa' || x.equip === 'faixa_treino') &&
      inferredBaseLift === 'Agachamento'
    ) {
      const wrapsKey = 'Agachamento (Faixa)';
      if (st.rm[wrapsKey] && st.rm[wrapsKey] > 0) {
        const wrapsFactor =
          x.rmFactor ??
          (x.equip === 'faixa_treino'
            ? 0.94
            : variation && variation.baseLift === 'Agachamento' && variation.defaultFactor < 1
            ? variation.defaultFactor
            : 1.0);
        return {
          rm: st.rm[wrapsKey],
          sourceLift: wrapsKey,
          factor: wrapsFactor,
          suggestedFactor: wrapsFactor,
          isVariation: wrapsFactor !== 1.0 || x.n !== 'Agachamento',
        };
      }
      if (st.rm.Agachamento && st.rm.Agachamento > 0) {
        const carryover = x.equip === 'raw_faixa' ? 1.08 : 1.04;
        const factor =
          x.rmFactor ??
          (variation && variation.defaultFactor < 1
            ? Math.round(variation.defaultFactor * carryover * 100) / 100
            : carryover);
        return {
          rm: st.rm.Agachamento,
          sourceLift: 'Agachamento (Raw + Est. Faixa)',
          factor,
          suggestedFactor: carryover,
          isVariation: true,
        };
      }
    }

    if (
      x.equip === 'equipado_completo' ||
      x.equip === 'alcas_baixas' ||
      x.equip === 'camisa_supino' ||
      x.equip === 'board_press'
    ) {
      const eqKey = `${inferredBaseLift} (Equipado)`;
      const subFactor =
        x.equip === 'alcas_baixas'
          ? 0.9
          : x.equip === 'board_press'
          ? 1.05
          : variation && variation.defaultFactor < 1
          ? variation.defaultFactor
          : 1.0;

      if (st.rm[eqKey] && st.rm[eqKey] > 0) {
        const factor = x.rmFactor ?? subFactor;
        return {
          rm: st.rm[eqKey],
          sourceLift: eqKey,
          factor,
          suggestedFactor: subFactor,
          isVariation: factor !== 1.0 || x.n !== inferredBaseLift,
        };
      }
      if (st.rm[inferredBaseLift] && st.rm[inferredBaseLift] > 0) {
        const baseCarryover =
          inferredBaseLift === 'Agachamento'
            ? x.equip === 'alcas_baixas'
              ? 1.12
              : 1.25
            : inferredBaseLift === 'Supino'
            ? x.equip === 'board_press'
              ? 1.28
              : 1.22
            : 1.08;
        const factor = x.rmFactor ?? baseCarryover;
        return {
          rm: st.rm[inferredBaseLift],
          sourceLift: `${inferredBaseLift} (Raw + Est. Equip.)`,
          factor,
          suggestedFactor: baseCarryover,
          isVariation: true,
        };
      }
    }

    if (
      (x.equip === 'raw_joelheira' || x.equip === 'sem_acessorios') &&
      st.rm[inferredBaseLift] &&
      st.rm[inferredBaseLift] > 0
    ) {
      const baseFactor = variation ? variation.defaultFactor : 1.0;
      const factor = x.rmFactor ?? (baseFactor > 1.06 ? 1.0 : baseFactor);
      return {
        rm: st.rm[inferredBaseLift],
        sourceLift: inferredBaseLift,
        factor,
        suggestedFactor: factor,
        isVariation: variation ? variation.baseLift !== x.n : false,
      };
    }
  }

  // 3. Direct exercise 1RM in student profile
  if (st.rm[x.n]) {
    const factor = x.rmFactor ?? 1.0;
    return {
      rm: st.rm[x.n],
      sourceLift: x.n,
      factor,
      suggestedFactor,
      isVariation: Boolean(variation),
    };
  }

  // 4. Automatic OHP Press & variations resolution (direct OHP 1RM or 65% Bench carryover fallback)
  if (variation && variation.baseLift === 'OHP') {
    const directOhp = Number(st.rm?.[OHP_BASE_KEY] || st.rm?.['Desenvolvimento Militar'] || 0);
    if (directOhp > 0) {
      const factor = x.rmFactor ?? variation.defaultFactor;
      return {
        rm: directOhp,
        sourceLift: OHP_BASE_KEY,
        factor,
        suggestedFactor: variation.defaultFactor,
        isVariation: factor !== 1.0 || x.n !== 'Desenvolvimento Militar',
      };
    }
    if (st.rm?.Supino && st.rm.Supino > 0) {
      const estFactor = Math.round(OHP_DEFAULT_BENCH_RATIO * variation.defaultFactor * 100) / 100;
      const factor = x.rmFactor ?? estFactor;
      return {
        rm: st.rm.Supino,
        sourceLift: `Supino (Est. OHP ${Math.round(OHP_DEFAULT_BENCH_RATIO * 100)}%)`,
        factor,
        suggestedFactor: estFactor,
        isVariation: true,
      };
    }
  }

  // 5. Automatic Powerlifting variation mapping to base lift (Agachamento / Supino / Terra)
  if (variation && variation.baseLift !== 'OHP' && st.rm[variation.baseLift]) {
    const factor = x.rmFactor ?? variation.defaultFactor;
    return {
      rm: st.rm[variation.baseLift],
      sourceLift: variation.baseLift,
      factor,
      suggestedFactor,
      isVariation: variation.baseLift !== x.n,
    };
  }

  return {
    rm: 0,
    sourceLift: variation ? variation.baseLift : null,
    factor: x.rmFactor ?? suggestedFactor,
    suggestedFactor,
    isVariation: Boolean(variation),
  };
};

// Calculate load for exercise set item
export const getExerciseLoad = (st: Student, x: ExerciseSetItem): number => {
  const step = getStudentLoadRoundingStep(st);
  if (x.p > 0) {
    const resolved = getResolvedExerciseRM(st, x);
    if (resolved.rm > 0) {
      const raw = (resolved.rm * resolved.factor * x.p) / 100;
      return Math.max(step, roundToStep(raw, step));
    }
  }
  return +x.k || 0;
};

export interface ResolvedBackOffConfig {
  enabled: boolean;
  sets: number;
  reps: number;
  kg: number;
  dropPct: number;
  isManualKg: boolean;
}

export const resolveTopSetBackOffConfig = (
  st: Student,
  x: ExerciseSetItem,
  targetLoadInput?: number,
  mainRepsInput?: number,
  stepInput?: LoadRoundingStep
): ResolvedBackOffConfig => {
  const step = stepInput || getStudentLoadRoundingStep(st);
  const targetLoad = targetLoadInput !== undefined ? targetLoadInput : getExerciseLoad(st, x);
  const parsed = parseExercisePrescription(x.sr, false, false);
  const mainReps = mainRepsInput && mainRepsInput > 0 ? mainRepsInput : parsed.repsOrMinutes || 5;
  const isTopSetMethod = x.method === 'Top Set + Back-off';
  const hasExplicitBo = Boolean(x.bo && (x.bo.k > 0 || (x.bo.dropPct ?? 0) > 0 || (x.bo.sets ?? 0) > 0));

  if (!isTopSetMethod && !hasExplicitBo) {
    return { enabled: false, sets: 0, reps: 0, kg: 0, dropPct: 0, isManualKg: false };
  }

  const detail = (x.methodDetail || '').trim();
  const dropMatch = detail.match(/-\s*(\d{1,2})\s*%/);
  const parsedDropPct = dropMatch ? Math.min(40, Math.max(5, parseInt(dropMatch[1], 10) || 12)) : 12;

  const boSrMatch = detail.match(/(\d+)\s*[x×]\s*(\d+)\s*(?:back-?off|bo)/i);
  const boSetsLabelMatch = detail.match(/(\d+)\s*s[eé]ries?\s*(?:de\s*)?back-?off/i);
  const parsedSets = boSrMatch
    ? Math.min(6, Math.max(1, parseInt(boSrMatch[1], 10) || 3))
    : boSetsLabelMatch
    ? Math.min(6, Math.max(1, parseInt(boSetsLabelMatch[1], 10) || 3))
    : isTopSetMethod
    ? 3
    : 2;
  const parsedReps = boSrMatch
    ? Math.max(1, parseInt(boSrMatch[2], 10) || 3)
    : mainReps <= 2
    ? 3
    : mainReps;

  const sets = Math.min(6, Math.max(1, x.bo?.sets || parsedSets));
  const reps = Math.max(1, x.bo?.n || parsedReps);
  const dropPct =
    x.bo?.dropPct !== undefined && x.bo.dropPct > 0
      ? x.bo.dropPct
      : isTopSetMethod
      ? parsedDropPct
      : targetLoad > 0 && x.bo?.k
      ? Math.max(1, Math.round((1 - x.bo.k / targetLoad) * 100))
      : 10;

  const isManualKg = Boolean(x.bo?.manualKg && (x.bo?.k || 0) > 0);
  let kg = x.bo?.k || 0;

  if (isManualKg) {
    kg = x.bo!.k;
  } else if (x.bo && !x.bo.dropPct && x.bo.k > 0 && !isTopSetMethod) {
    kg = x.bo.k;
  } else if (targetLoad > 0) {
    kg = Math.max(step, roundToStep(targetLoad * (1 - dropPct / 100), step));
  }

  return {
    enabled: true,
    sets,
    reps,
    kg,
    dropPct,
    isManualKg,
  };
};

export interface WaveLoadingSetInfo {
  kg: number;
  pctOfTop: number;
  waveIndex: number;
  stepIndex: number;
  label: string;
}

export const getWaveLoadingSetLoad = (
  targetLoad: number,
  setIdx: number,
  _setsCount: number,
  methodDetail?: string,
  step: number = 2.5
): WaveLoadingSetInfo => {
  const detail = (methodDetail || '').toLowerCase();
  const isCompactWave = detail.includes('6-4-2') || detail.includes('compact');
  const pattern = isCompactWave ? [0.94, 0.97, 1] : [0.9, 0.95, 1];
  const waveIndex = Math.floor(setIdx / pattern.length) + 1;
  const stepIndex = (setIdx % pattern.length) + 1;
  const factor = pattern[setIdx % pattern.length];
  const pctOfTop = Math.round(factor * 100);
  const kg = targetLoad > 0 ? Math.max(step, roundToStep(targetLoad * factor, step)) : 0;
  return {
    kg,
    pctOfTop,
    waveIndex,
    stepIndex,
    label: `Onda ${waveIndex} · ${pctOfTop}%`,
  };
};

export interface MethodologySequenceStep {
  key: string;
  badge: string;
  title: string;
  kg: number;
  repsLabel: string;
  hint: string;
  restSec?: number;
  accent: 'crimson' | 'gold' | 'orange' | 'purple';
  type: 'backoff' | 'dropset' | 'cluster' | 'restpause' | 'myoreps';
}

export const getMethodologySequenceSteps = (
  st: Student,
  x: ExerciseSetItem,
  targetLoadInput?: number,
  _setsCount?: number,
  repsCountInput?: number,
  stepInput?: LoadRoundingStep
): MethodologySequenceStep[] => {
  const step = stepInput || getStudentLoadRoundingStep(st);
  const targetLoad = targetLoadInput !== undefined ? targetLoadInput : getExerciseLoad(st, x);
  const parsed = parseExercisePrescription(x.sr, false, false);
  const repsCount = repsCountInput && repsCountInput > 0 ? repsCountInput : parsed.repsOrMinutes || 5;
  const detail = (x.methodDetail || '').trim();
  const method = x.method || 'Tradicional';

  // 1. Top Set + Back-off (or explicit failure back-off x.bo)
  const boCfg = resolveTopSetBackOffConfig(st, x, targetLoad, repsCount, step);
  if (boCfg.enabled && (boCfg.kg > 0 || targetLoad > 0 || method === 'Top Set + Back-off')) {
    const restSec = getRecommendedRestSeconds(x, undefined, st.defaultRestSec, 'b');
    return Array.from({ length: boCfg.sets }, (_, idx) => ({
      key: `b${idx}`,
      badge: `Back-off ${idx + 1}`,
      title: `Série Back-off ${idx + 1}`,
      kg: boCfg.kg,
      repsLabel: `${boCfg.reps} reps`,
      hint:
        targetLoad > 0
          ? `−${boCfg.dropPct}% do Top Set (${targetLoad} kg)`
          : 'Carga de volume pós Top Set',
      restSec,
      accent: 'crimson',
      type: 'backoff',
    }));
  }

  // 2. Drop Set
  if (method === 'Drop Set') {
    const triplo = /triplo|3\s*drops?|3\s*redu/i.test(detail);
    const singleDrop = /1\s*drop|1\s*redu/i.test(detail);
    const dropCount = triplo ? 3 : singleDrop ? 1 : 2;
    const pctMatch = detail.match(/-\s*(\d{1,2})\s*%/);
    const dropPct = pctMatch ? Math.min(45, Math.max(10, parseInt(pctMatch[1], 10) || 20)) : 20;
    const steps: MethodologySequenceStep[] = [];
    let runningKg = targetLoad;
    for (let i = 0; i < dropCount; i++) {
      const prevKg = runningKg;
      runningKg = runningKg > 0 ? Math.max(step, roundToStep(runningKg * (1 - dropPct / 100), step)) : 0;
      steps.push({
        key: `d${i}`,
        badge: `Drop ${i + 1} (−${dropPct}%)`,
        title: `Redução ${i + 1}`,
        kg: runningKg,
        repsLabel: 'até a falha',
        hint:
          prevKg > 0
            ? `Reduzir de ${prevKg} kg → ${runningKg} kg sem descanso`
            : 'Reduzir carga imediatamente sem descanso',
        restSec: 0,
        accent: 'crimson',
        type: 'dropset',
      });
    }
    return steps;
  }

  // 3. Cluster Set
  if (method === 'Cluster Set') {
    const plusMatch = detail.match(/(\d+(?:\s*\+\s*\d+)+)/);
    const blocksCountMatch = detail.match(/(\d+)\s*blocos?\s*de\s*(\d+)/i);
    const pauseMatch = detail.match(/(\d+)\s*s\b/i);
    const intraRest = pauseMatch ? Math.min(45, Math.max(10, parseInt(pauseMatch[1], 10) || 15)) : 15;
    let blockReps: number[] = [2, 2, 2];
    if (plusMatch) {
      blockReps = plusMatch[1]
        .split('+')
        .map((n) => Math.max(1, parseInt(n.trim(), 10) || 2))
        .slice(0, 6);
    } else if (blocksCountMatch) {
      const count = Math.min(6, Math.max(2, parseInt(blocksCountMatch[1], 10) || 4));
      const r = Math.max(1, parseInt(blocksCountMatch[2], 10) || 3);
      blockReps = Array.from({ length: count }, () => r);
    }
    return blockReps.map((r, idx) => ({
      key: `c${idx}`,
      badge: `Bloco ${idx + 1}`,
      title: `Mini-bloco ${idx + 1}`,
      kg: targetLoad,
      repsLabel: `${r} reps`,
      hint: idx < blockReps.length - 1 ? `Pausa intra-série de ${intraRest}s após concluir` : 'Último bloco da série',
      restSec: idx < blockReps.length - 1 ? intraRest : undefined,
      accent: 'gold',
      type: 'cluster',
    }));
  }

  // 4. Rest-Pause
  if (method === 'Rest-Pause') {
    const miniMatch = detail.match(/\+\s*(\d+)\s*mini/i);
    const miniCount = miniMatch ? Math.min(4, Math.max(1, parseInt(miniMatch[1], 10) || 2)) : 2;
    const pauseMatch = detail.match(/(\d+)\s*s\b/i);
    const intraRest = pauseMatch ? Math.min(30, Math.max(10, parseInt(pauseMatch[1], 10) || 15)) : 15;
    return Array.from({ length: miniCount }, (_, idx) => ({
      key: `rp${idx}`,
      badge: `Rest-Pause ${idx + 1}`,
      title: `Mini-série ${idx + 1}`,
      kg: targetLoad,
      repsLabel: 'Máx. reps',
      hint: `Descansar ${intraRest}s antes desta mini-série mantendo a carga`,
      restSec: intraRest,
      accent: 'orange',
      type: 'restpause',
    }));
  }

  // 5. Myo-Reps
  if (method === 'Myo-Reps') {
    const miniMatch = detail.match(/(\d+)\s*(?:-\s*\d+\s*)?mini/i);
    const miniCount = miniMatch ? Math.min(5, Math.max(2, parseInt(miniMatch[1], 10) || 3)) : 3;
    const repsMatch = detail.match(/de\s*(\d+)\s*reps/i);
    const miniReps = repsMatch ? Math.max(2, parseInt(repsMatch[1], 10) || 4) : 4;
    return Array.from({ length: miniCount }, (_, idx) => ({
      key: `rp${idx}`,
      badge: `Myo-Rep ${idx + 1}`,
      title: `Mini-bloco ${idx + 1}`,
      kg: targetLoad,
      repsLabel: `${miniReps} reps`,
      hint: 'Pausa de 15s entre blocos mantendo a mesma carga',
      restSec: 15,
      accent: 'purple',
      type: 'myoreps',
    }));
  }

  return [];
};

// Auto generator for periodization weeks tailored by Powerlifting Division
export const genWeeks = (
  n: number,
  _rm: Record<string, number>,
  fromIndex: number = 0,
  division: PowerliftingDivision = 'raw_joelheira',
  autoPublish: boolean = true
): WeekPeriod[] => {
  const W: WeekPeriod[] = [];
  const pubTimestamp = autoPublish ? new Date().toISOString() : null;
  for (let i = 0; i < n; i++) {
    const k = i % 4;
    const b = Math.floor((fromIndex + i) / 4) * 3;
    const ph: PhaseType = (['Acumulação', 'Acumulação', 'Intensificação', 'Deload'] as const)[k];
    const p = [72, 77, 85, 62][k] + b;
    const r = [7, 7.5, 8.5, 6][k];
    const isDeload = ph === 'Deload';
    const isIntense = ph === 'Intensificação';

    let presetExercises: ExerciseSetItem[];
    let notes: Record<string, string> | undefined;

    if (division === 'raw_faixa') {
      const mainSquatEquip: ExerciseEquipmentTag = isDeload
        ? 'raw_joelheira'
        : isIntense
        ? 'raw_faixa'
        : 'faixa_treino';
      presetExercises = [
        {
          d: 'A',
          n: 'Agachamento',
          sr: isDeload ? '3x4' : isIntense ? '4x3' : '4x5',
          p,
          k: 0,
          r,
          wu: 1,
          equip: mainSquatEquip,
          method: 'Tradicional',
          progression: isIntense
            ? 'Usar faixa de joelho padrão competição (6–7 voltas firmes). Foco em profundidade e controle.'
            : 'Faixa moderada para adaptação do rebote mantendo profundidade.',
        },
        {
          d: 'A',
          n: 'Supino',
          sr: isDeload ? '3x4' : '5x5',
          p,
          k: 0,
          r,
          wu: 1,
          equip: 'raw_joelheira',
          method: 'Tradicional',
        },
        {
          d: 'A',
          n: 'Tríceps corda',
          sr: '3x12',
          p: 0,
          k: 25,
          r: 8.5,
          wu: 0,
          method: 'Drop Set',
          methodDetail: 'Última série com 2 reduções de -20% na carga até a falha sem descanso.',
        },
        {
          d: 'B',
          n: 'Terra',
          sr: isDeload ? '3x3' : '4x4',
          p,
          k: 0,
          r,
          wu: 1,
          equip: 'raw_joelheira',
          method: 'Tradicional',
        },
        {
          d: 'B',
          n: 'Remada curvada',
          sr: '3x10',
          p: 0,
          k: 60,
          r: 8,
          wu: 0,
          method: 'Cluster Set',
          methodDetail: 'Blocos de 4+3+3 reps com 15s de pausa intra-série.',
        },
        {
          d: 'C',
          n: 'Pause Squat',
          sr: isDeload ? '2x4' : '3x5',
          p: Math.max(60, p - 8),
          k: 0,
          r: Math.max(6, r - 0.5),
          wu: 1,
          equip: 'raw_joelheira',
          method: 'Pausa Isométrica',
          methodDetail: 'Sem faixa (apenas joelheira): pausa firme de 2s no fundo para construir força bruta sem rebote.',
        },
        {
          d: 'C',
          n: 'Supino',
          sr: '4x6',
          p: Math.max(60, p - 5),
          k: 0,
          r,
          wu: 1,
          equip: 'raw_joelheira',
          method: 'Tradicional',
        },
        {
          d: 'C',
          n: 'Rosca direta',
          sr: '3x12',
          p: 0,
          k: 25,
          r: 8,
          wu: 0,
          method: 'Bi-Set / Super-Set',
          methodPair: 'Tríceps corda',
          methodDetail: 'Executar em sequência direta com Tríceps corda sem descanso entre eles.',
        },
      ];
      notes = {
        A: `Raw de Faixa: Agachamento com ${isDeload ? 'joelheira (deload)' : isIntense ? 'faixa firme de competição' : 'faixa moderada'}.`,
        C: 'Agachamento Pausado SEM faixa (apenas joelheira) para fortalecer a saída do fundo.',
      };
    } else if (division === 'equipado') {
      const sqEquip: ExerciseEquipmentTag = isDeload
        ? 'raw_joelheira'
        : isIntense
        ? 'equipado_completo'
        : 'alcas_baixas';
      const benchEquip: ExerciseEquipmentTag = isDeload
        ? 'raw_joelheira'
        : isIntense
        ? 'camisa_supino'
        : 'board_press';
      const dlEquip: ExerciseEquipmentTag = isDeload ? 'raw_joelheira' : 'equipado_completo';

      presetExercises = [
        {
          d: 'A',
          n: 'Agachamento Equipado',
          sr: isDeload ? '3x4' : isIntense ? '4x2' : '4x4',
          p: isDeload ? 60 : p,
          k: 0,
          r,
          wu: 1,
          equip: sqEquip,
          method: isIntense ? 'Top Set + Back-off' : 'Tradicional',
          methodDetail: isIntense
            ? 'Macaquinho completo (alças no ombro) + faixa de joelho firme. Buscar profundidade válida.'
            : isDeload
            ? 'Deload técnico em Raw (joelheira) sem macaquinho.'
            : 'Macaquinho com alças baixas + faixa moderada para volume técnico.',
        },
        {
          d: 'A',
          n: 'Supino c/ Camisa',
          sr: isDeload ? '3x5' : isIntense ? '4x2' : '4x3',
          p: isDeload ? 60 : p,
          k: 0,
          r,
          wu: 1,
          equip: benchEquip,
          method: 'Tradicional',
          progression: isIntense
            ? 'Camisa de supino trabalhando até toque no peito (ou 1-board controlado).'
            : isDeload
            ? 'Supino Raw leve para recuperação de ombros e cotovelos.'
            : 'Camisa + Board (2-3 boards) para sobrecarga de lockout e adaptação da camisa.',
        },
        {
          d: 'A',
          n: 'Tríceps corda',
          sr: '4x10',
          p: 0,
          k: 30,
          r: 8.5,
          wu: 0,
          method: 'Drop Set',
          methodDetail: 'Foco em força de lockout no tríceps. Última série com 2 drops (-20%).',
        },
        {
          d: 'B',
          n: 'Terra Equipado',
          sr: isDeload ? '3x3' : isIntense ? '3x2' : '4x3',
          p: isDeload ? 60 : p,
          k: 0,
          r,
          wu: 1,
          equip: dlEquip,
          method: 'Tradicional',
        },
        {
          d: 'B',
          n: 'Block Pull / Rack Pull',
          sr: '3x4',
          p: Math.max(65, p - 5),
          k: 0,
          r: 8,
          wu: 0,
          equip: 'raw_joelheira',
          method: 'Tradicional',
        },
        {
          d: 'B',
          n: 'Remada curvada',
          sr: '4x8',
          p: 0,
          k: 65,
          r: 8.5,
          wu: 0,
          method: 'Cluster Set',
          methodDetail: 'Dorsais fortes para estabilizar a camisa de supino e o macaquinho.',
        },
        {
          d: 'C',
          n: 'Box Squat',
          sr: isDeload ? '2x4' : '4x4',
          p: Math.max(60, p - 12),
          k: 0,
          r: 7.5,
          wu: 1,
          equip: 'raw_joelheira',
          method: 'Pausa Isométrica',
          methodDetail: 'Sem equipamento (joelheira) na caixa paralela para transferência explosiva no macaquinho.',
        },
        {
          d: 'C',
          n: 'Supino Pegada Fechada',
          sr: '4x6',
          p: Math.max(60, p - 15),
          k: 0,
          r: 8,
          wu: 1,
          equip: 'raw_joelheira',
          method: 'Tradicional',
          progression: 'Supino Raw complementar focado em força de extensão do tríceps.',
        },
      ];
      notes = {
        A: `Sessão Equipada (${isDeload ? 'Deload Raw' : isIntense ? 'Equipado Completo' : 'Alças Baixas + Board'}).`,
        C: 'Sessão complementar Raw/Velocidade para base muscular e lockout.',
      };
    } else {
      // raw_joelheira (Padrão Clássico)
      presetExercises = [
        {
          d: 'A',
          n: 'Agachamento',
          sr: isDeload ? '3x4' : '5x5',
          p,
          k: 0,
          r,
          wu: 1,
          equip: 'raw_joelheira',
          method: 'Tradicional',
        },
        {
          d: 'A',
          n: 'Supino',
          sr: isDeload ? '3x4' : '5x5',
          p,
          k: 0,
          r,
          wu: 1,
          equip: 'raw_joelheira',
          method: 'Tradicional',
        },
        {
          d: 'A',
          n: 'Tríceps corda',
          sr: '3x12',
          p: 0,
          k: 25,
          r: 8.5,
          wu: 0,
          method: 'Drop Set',
          methodDetail: 'Última série com 2 reduções de -20% na carga até a falha sem descanso.',
        },
        {
          d: 'B',
          n: 'Terra',
          sr: isDeload ? '3x3' : '4x4',
          p,
          k: 0,
          r,
          wu: 1,
          equip: 'raw_joelheira',
          method: 'Tradicional',
        },
        {
          d: 'B',
          n: 'Remada curvada',
          sr: '3x10',
          p: 0,
          k: 60,
          r: 8,
          wu: 0,
          method: 'Cluster Set',
          methodDetail: 'Blocos de 4+3+3 reps com 15s de pausa intra-série.',
        },
        {
          d: 'C',
          n: 'Supino',
          sr: '4x6',
          p: p - 5,
          k: 0,
          r,
          wu: 1,
          equip: 'raw_joelheira',
          method: 'Tradicional',
        },
        {
          d: 'C',
          n: 'Agachamento frontal',
          sr: '3x8',
          p: 0,
          k: 65,
          r: 7.5,
          wu: 0,
          equip: 'raw_joelheira',
          method: 'Tradicional',
        },
        {
          d: 'C',
          n: 'Rosca direta',
          sr: '3x12',
          p: 0,
          k: 25,
          r: 8,
          wu: 0,
          method: 'Bi-Set / Super-Set',
          methodPair: 'Tríceps corda',
          methodDetail: 'Executar em sequência direta com Tríceps corda sem descanso entre eles.',
        },
        {
          d: 'C',
          n: 'Tríceps corda',
          sr: '3x12',
          p: 0,
          k: 25,
          r: 8.5,
          wu: 0,
          method: 'Bi-Set / Super-Set',
          methodPair: 'Rosca direta',
          methodDetail: 'Super-set antagonista imediatamente após Rosca direta; descansar 90s ao fim.',
        },
      ];
    }

    W.push({
      ph,
      p,
      r,
      tr: ['A', 'B', 'C'],
      division,
      pub: pubTimestamp,
      ex: presetExercises,
      ...(notes ? { notes } : {}),
    });
  }
  return W;
};

// Custom Cycle Generator with goals: base/hypertrophy ('b'), strength ('f'), peak/competition ('p')
export const genCustomCycle = (
  n: number,
  type: 'b' | 'f' | 'p',
  rm: Record<string, number>,
  cycleName: string,
  division: PowerliftingDivision = 'raw_joelheira'
): WeekPeriod[] => {
  const P = {
    b: [65, 75, 'Acumulação', 7],
    f: [75, 90, 'Intensificação', 8],
    p: [80, 97, 'Intensificação', 8.5],
  }[type];

  const baseWeeks = genWeeks(n, rm, 0, division);
  return baseWeeks.map((w, i) => {
    const factor = n > 1 ? i / (n - 1) : 0;
    const origPct = w.p;
    w.p = Math.round((P[0] as number) + ((P[1] as number) - (P[0] as number)) * factor);
    w.ph = P[2] as PhaseType;
    w.r = Math.min(10, (P[3] as number) + Math.round(factor * 2) / 2);

    if (type !== 'p' && (i + 1) % 4 === 0 && i < n - 1) {
      w.ph = 'Deload';
      w.p = 62;
      w.r = 6;
    }
    if (type === 'p' && i === n - 1) {
      w.ph = 'Realização';
      w.p = 97;
      w.r = 9;
    }

    w.ex.forEach((x) => {
      if (x.p > 0) {
        x.p = Math.max(55, x.p - origPct + w.p);
      }
      x.r = x.p ? w.r : 7;

      // Division-specific progression across Base -> Strength -> Peak
      if (division === 'raw_faixa' && x.n === 'Agachamento') {
        if (w.ph === 'Deload') {
          x.equip = 'raw_joelheira';
          x.sr = '3x3';
        } else if (type === 'p' || w.ph === 'Realização' || (type === 'f' && i >= Math.floor(n / 2))) {
          x.equip = 'raw_faixa';
          x.sr = w.ph === 'Realização' ? '3x1' : type === 'p' ? '3x2' : '4x3';
        } else {
          x.equip = type === 'b' && i === 0 ? 'raw_joelheira' : 'faixa_treino';
          x.sr = type === 'b' ? '4x5' : '4x4';
        }
      }

      if (division === 'equipado') {
        if (x.n === 'Agachamento Equipado') {
          if (w.ph === 'Deload') {
            x.equip = 'raw_joelheira';
            x.sr = '3x3';
          } else if (type === 'b' && i < Math.ceil(n / 2)) {
            x.equip = 'alcas_baixas';
            x.sr = '4x4';
          } else {
            x.equip = 'equipado_completo';
            x.sr = w.ph === 'Realização' ? '3x1' : type === 'p' ? '3x2' : '4x2';
          }
        }
        if (x.n === 'Supino c/ Camisa') {
          if (w.ph === 'Deload') {
            x.equip = 'raw_joelheira';
            x.sr = '3x4';
          } else if (type === 'b') {
            x.equip = 'board_press';
            x.sr = '4x4';
          } else {
            x.equip = 'camisa_supino';
            x.sr = w.ph === 'Realização' ? '3x1' : type === 'p' ? '3x2' : '4x2';
          }
        }
        if (x.n === 'Terra Equipado') {
          x.equip = w.ph === 'Deload' ? 'raw_joelheira' : 'equipado_completo';
          x.sr = w.ph === 'Realização' ? '2x1' : type === 'p' ? '3x2' : '3x3';
        }
      }
    });

    w.cy = cycleName;
    w.ct = type;
    w.division = division;
    return w;
  });
};

// Plan duration in months mapping
export const PLAN_MONTHS: Record<PaymentPlan, number> = {
  Mensal: 1,
  Trimestral: 3,
  Semestral: 6,
  Anual: 12,
};

// Student payment status helper
export const getPaymentStatus = (st: Student) => {
  const p = st.pay;
  if (!p || !p.due) {
    return { k: 'sem', t: 'Sem vencimento', c: '#ab9a86' };
  }
  const today = new Date(iso(new Date()) + 'T12:00:00');
  const dueDate = new Date(p.due + 'T12:00:00');
  const diffDays = Math.round((dueDate.getTime() - today.getTime()) / 864e5);

  if (diffDays < 0) {
    return { k: 'atr', t: `Atrasado ${-diffDays} d`, c: '#c0261c' };
  }
  if (diffDays <= 5) {
    return { k: 'ven', t: diffDays === 0 ? 'Vence hoje' : `Vence em ${diffDays} d`, c: '#d9ac3c' };
  }
  return { k: 'ok', t: 'Em dia', c: '#6fa8bf' };
};

export const PROGRESSION_PRESETS: { label: string; text: string }[] = [
  {
    label: 'Dupla Progressão',
    text: 'Mantenha a carga até completar todas as séries e reps alvo com RPE ≤ 8.5, depois aumente +2.5 kg na próxima sessão.',
  },
  {
    label: 'Linear (+2.5 kg/sem)',
    text: 'Conclua todas as séries dentro do RPE alvo com técnica limpa para progredir +2.5 kg na semana seguinte.',
  },
  {
    label: 'Auto-regulação RPE',
    text: 'Se o RPE ficar abaixo do alvo, suba +2.5 kg; se bater RPE 9.5+, mantenha ou reduza 5% para preservar a técnica.',
  },
  {
    label: 'Pausa & Velocidade',
    text: 'Priorize velocidade na concêntrica e pausa firme. Só aumente carga quando não houver perda de padrão motor.',
  },
];

export const TECHNIQUE_CUE_PRESETS: string[] = [
  'Foco em profundidade',
  'Travar escápulas',
  'Bracing abdominal forte',
  'Pausa firme sem quicar',
  'Joelhos alinhados',
  'Cotovelos fixos',
  'Controle excêntrico (3s)',
  'Lockout completo',
];

export const getDefaultProgressionInstruction = (
  x: ExerciseSetItem,
  isAccessory: boolean,
  isCardio: boolean = false,
  isMobility: boolean = false
): string => {
  if (x.progression?.trim()) return x.progression.trim();
  const isIsoMode = x.mobilityMode === 'isometria';
  const parsed = parseExercisePrescription(x.sr, isCardio, isIsoMode);
  const setsCount = parsed.setsCount || 1;
  const repsCount = parsed.repsOrMinutes || 10;
  const rpeTarget = x.r || (isCardio || parsed.isDuration ? 7 : isAccessory ? 8 : 8.5);

  if (parsed.isIsometry || (isMobility && isIsoMode)) {
    const stretchNote =
      x.stretchType === 'estatico'
        ? 'Alongamento estático: respire lento e aprofunde a amplitude na expiração sem forçar dor.'
        : x.stretchType === 'dinamico'
        ? 'Controle isométrico dinâmico: mantenha estabilidade articular durante toda a sustentação.'
        : 'Sustente a posição isométrica com respiração controlada.';
    return `${stretchNote} Complete ${parsed.displaySummary} dentro do RPE ${rpeTarget}; ao ganhar conforto articular, avance +5–10s por série.`;
  }

  if (isMobility || x.stretchType) {
    const stretchLabel =
      x.stretchType === 'estatico'
        ? 'Alongamento estático com transição suave e controle respiratório.'
        : 'Alongamento dinâmico / mobilidade ativa buscando ganho progressivo de amplitude a cada repetição.';
    return `${stretchLabel} Execute ${setsCount}×${repsCount} reps fluidas dentro do RPE ${rpeTarget}.`;
  }

  if (isCardio || parsed.isDuration) {
    const durationLabel = parsed.isDuration
      ? parsed.displaySummary
      : `${setsCount}×${repsCount}`;
    return `Mantenha ritmo contínuo e respiração controlada durante ${durationLabel} dentro do RPE ${rpeTarget}. Ao concluir com conforto abaixo do RPE alvo, evolua +5 min ou aumente levemente a velocidade/inclinação na próxima semana.`;
  }

  if (x.method === 'AMRAP') {
    return `Na última série, busque superar ${repsCount} reps mantendo técnica sólida. A cada +2 reps acima do alvo, suba +2.5 kg na semana seguinte.`;
  }
  if (x.method === 'Top Set + Back-off') {
    return `Foque em execução explosiva no Top Set dentro do RPE ${rpeTarget}. Se o Top Set sair abaixo do RPE alvo, avance +2.5 kg no próximo treino.`;
  }
  if (x.method === 'Drop Set') {
    return `Complete as ${repsCount} reps iniciais com carga firme antes de iniciar as reduções (-20%). Só suba a carga base quando bater todas as reps antes do drop com RPE ≤ ${rpeTarget}.`;
  }
  if (x.method === 'Cluster Set') {
    return `Mantenha a mesma velocidade técnica do primeiro ao último mini-bloco com pausas curtas de 15–20s. Ao fechar todos os blocos limpos, avance +2.5 kg.`;
  }
  if (x.method === 'Rest-Pause' || x.method === 'Myo-Reps') {
    return `Respeite rigorosamente os 15s intra-série para maximizar recrutamento metabólico. Registre o RPE final e aumente +2.5 kg ao superar o volume alvo.`;
  }
  if (x.method === 'Bi-Set / Super-Set' || x.method === 'Tri-Set' || x.method === 'Pré-Exaustão') {
    const pairSummary = formatMethodPairSummary(x);
    return `Realize a transição imediata sem pausa${pairSummary ? ` com ${pairSummary}` : ''}. Ajuste as cargas para manter execução limpa até o fim da sequência.`;
  }
  if (isAccessory) {
    return `Dupla progressão: ajuste a carga livremente para trabalhar próximo ao RPE ${rpeTarget}. Ao completar ${setsCount}×${repsCount} limpas, aumente +2.5 kg na próxima sessão.`;
  }
  return `Complete ${setsCount}×${repsCount} mantendo RPE ≤ ${rpeTarget} e padrão técnico firme. A evolução de carga seguirá o percentual da próxima semana.`;
};

export interface FailureRecoveryPlan {
  severity: 'leve' | 'moderada' | 'severa';
  severityLabel: string;
  completionPct: number;
  repsMissed: number;
  suggestedBackoffKg: number;
  suggestedDropPct: number;
  recommendedRestSeconds: number;
  steps: string[];
}

export const getFailureRecoveryPlan = (
  failure: { n: number; k: number; e: number; t: number },
  x: ExerciseSetItem,
  isAccessory: boolean
): FailureRecoveryPlan => {
  const targetReps = Math.max(1, failure.t || 5);
  const repsDone = Math.max(0, failure.n || 0);
  const repsMissed = Math.max(1, targetReps - repsDone);
  const completionPct = Math.round((repsDone / targetReps) * 100);

  let severity: 'leve' | 'moderada' | 'severa' = 'moderada';
  let severityLabel = 'Falha Moderada';
  let suggestedDropPct = 10;
  let recommendedRestSeconds = 180;

  if (repsMissed === 1 && completionPct >= 75) {
    severity = 'leve';
    severityLabel = 'Falta 1 rep (Quase lá)';
    suggestedDropPct = 5;
    recommendedRestSeconds = 180;
  } else if (completionPct < 50 || repsDone <= 1) {
    severity = 'severa';
    severityLabel = 'Falha Precoce / Carga Alta';
    suggestedDropPct = 15;
    recommendedRestSeconds = 240;
  }

  const baseLoad = failure.k || x.k || 0;
  const suggestedBackoffKg =
    baseLoad > 0 ? Math.max(2.5, round25(baseLoad * (1 - suggestedDropPct / 100))) : 0;

  const restLabel = `${Math.round(recommendedRestSeconds / 60)} min`;

  const steps: string[] = isAccessory
    ? [
        `Hoje (séries restantes): ${
          suggestedBackoffKg > 0
            ? `reduza a carga em ${suggestedDropPct}% (para ${suggestedBackoffKg} kg) e descanse ${restLabel}`
            : `descanse ${restLabel} e reduza a carga em ${suggestedDropPct}%`
        } para completar o volume restante sem perder a técnica.`,
        `Próxima sessão: mantenha ${
          baseLoad > 0 ? `${baseLoad} kg` : 'a carga atual'
        } até conseguir fechar todas as ${targetReps} reps alvo em todas as séries (RPE ≤ ${x.r || 8.5}).`,
        `Regra de avanço: só aumente +2.5 kg depois de completar 2 treinos seguidos batendo o alvo de repetições sem falha.`,
      ]
    : [
        `Hoje (recuperação imediata): descanse ${restLabel} e use Back-off com ${suggestedDropPct}% menos carga${
          suggestedBackoffKg > 0 ? ` (${suggestedBackoffKg} kg)` : ''
        } focando em máxima velocidade concêntrica.`,
        `Próxima sessão: ${
          severity === 'leve'
            ? `mantenha a mesma carga (${baseLoad} kg) antes de progredir — faltou apenas 1 repetição.`
            : `reduza o %1RM em 5% na próxima sessão ou peça ao treinador para recalibrar a 1RM base (estimativa atual: ${failure.e} kg).`
        }`,
        `Checklist antes do próximo treino: garanta hidratação, sono adequado e pausas de 3–5 min entre as séries principais.`,
      ];

  return {
    severity,
    severityLabel,
    completionPct,
    repsMissed,
    suggestedBackoffKg,
    suggestedDropPct,
    recommendedRestSeconds,
    steps,
  };
};

export interface RpeHeatmapStyle {
  rpe: number;
  hue: number;
  color: string;
  bgGradient: string;
  borderColor: string;
  badgeBg: string;
  badgeBorder: string;
  rowGradient: string;
  label: string;
}

// Smooth green-to-red color scale based on recorded RPE (6 = green -> 8.5 = amber -> 10 = crimson red)
export const getRpeColorStyle = (rpe: number): RpeHeatmapStyle => {
  const clamped = Math.min(10, Math.max(5, rpe));
  let hue: number;
  if (clamped <= 7.0) {
    // 5..7 -> hue 142 (emerald green) down to 105 (lime green)
    hue = 142 - ((Math.max(5, clamped) - 5) / 2.0) * 37;
  } else if (clamped <= 8.5) {
    // 7..8.5 -> hue 105 down to 44 (amber/gold)
    hue = 105 - ((clamped - 7.0) / 1.5) * 61;
  } else {
    // 8.5..10 -> hue 44 down to 2 (crimson red)
    hue = 44 - ((clamped - 8.5) / 1.5) * 42;
  }
  const roundedHue = Math.round(hue);

  let label = 'Confortável';
  if (clamped >= 9.8) label = 'Falha / Limite';
  else if (clamped >= 9.0) label = 'Próximo à Falha';
  else if (clamped >= 8.0) label = 'Esforço Alto';
  else if (clamped >= 7.0) label = 'Moderado';

  return {
    rpe: Math.round(clamped * 10) / 10,
    hue: roundedHue,
    color: `hsl(${roundedHue}, 82%, 62%)`,
    bgGradient: `linear-gradient(135deg, hsla(${roundedHue}, 76%, 44%, 0.14) 0%, hsla(${roundedHue}, 65%, 24%, 0.06) 55%, rgba(18, 10, 9, 0.96) 100%)`,
    rowGradient: `linear-gradient(90deg, hsla(${roundedHue}, 76%, 44%, 0.13) 0%, rgba(28, 16, 15, 0.92) 70%)`,
    borderColor: `hsla(${roundedHue}, 75%, 52%, 0.45)`,
    badgeBg: `hsla(${roundedHue}, 78%, 45%, 0.16)`,
    badgeBorder: `hsla(${roundedHue}, 78%, 54%, 0.48)`,
    label,
  };
};

export interface ExerciseRpeStats {
  avgRpe: number | null;
  maxRpe: number | null;
  effectiveRpe: number | null;
  count: number;
  hasFailure: boolean;
}

export const getExerciseRecordedRpeStats = (x: ExerciseSetItem): ExerciseRpeStats => {
  const entries = x.rpe ? Object.entries(x.rpe) : [];
  const workingValues = entries
    .filter(([k, v]) => k.startsWith('s') && typeof v === 'number' && !isNaN(v) && v > 0)
    .map(([, v]) => v);
  const allValues = entries
    .filter(([, v]) => typeof v === 'number' && !isNaN(v) && v > 0)
    .map(([, v]) => v);

  const values = workingValues.length > 0 ? workingValues : allValues;
  const hasFailure = Boolean(x.fl);

  if (values.length === 0 && !hasFailure) {
    return { avgRpe: null, maxRpe: null, effectiveRpe: null, count: 0, hasFailure: false };
  }

  const avgRpe =
    values.length > 0
      ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10
      : hasFailure
      ? 10
      : null;

  const maxFromSets = values.length > 0 ? Math.max(...values) : 0;
  const maxRpe = hasFailure ? Math.max(10, maxFromSets) : maxFromSets || null;

  // Highlight peak intensity when student reaches >= 9.5 or failure so coach spots it immediately
  const effectiveRpe =
    hasFailure || (maxRpe !== null && maxRpe >= 9.5) ? maxRpe : avgRpe;

  return {
    avgRpe,
    maxRpe,
    effectiveRpe,
    count: values.length,
    hasFailure,
  };
};

export interface EvaluatedBadge {
  id: string;
  title: string;
  description: string;
  category: 'pr' | 'sequencia';
  tier: 'bronze' | 'prata' | 'ouro' | 'lendario';
  iconKey: 'trophy' | 'flame' | 'medal' | 'crown' | 'zap' | 'target';
  unlocked: boolean;
  unlockedAt?: string;
  progressCurrent: number;
  progressTarget: number;
  progressLabel: string;
}

export interface StudentAchievementSummary {
  badges: EvaluatedBadge[];
  stats: {
    totalUnlocked: number;
    totalCount: number;
    prCount: number;
    latestPrDate?: string;
    latestPrLift?: string;
    longestStreak: number;
    currentStreak: number;
    streak7UnlockedDate?: string;
    totalActiveDays: number;
    completedWeeks: number;
    totalRm: number;
  };
}

const parseIsoDayUTC = (dayStr: string): number => {
  const [y, m, d] = dayStr.split('-').map(Number);
  if (!y || !m || !d) return NaN;
  return Date.UTC(y, m - 1, d);
};

export const evaluateStudentBadges = (student: Student): StudentAchievementSummary => {
  const persistedMap = new Map<string, string>(
    (student.badges || []).map((b) => [b.id, b.unlockedAt])
  );

  // 1. Analyze PRs chronologically from logs
  const sortedLogs = [...(student.logs || [])]
    .filter((l) => l.d && l.k > 0)
    .sort((a, b) => a.d.localeCompare(b.d));

  const bestByLift: Record<string, number> = {};
  const prDates: { d: string; lift: string; est: number }[] = [];

  sortedLogs.forEach((entry) => {
    const est = Math.round(e1(entry.k, entry.r || 1));
    if (bestByLift[entry.l] === undefined) {
      bestByLift[entry.l] = est;
    } else if (est > bestByLift[entry.l]) {
      bestByLift[entry.l] = est;
      prDates.push({ d: entry.d.slice(0, 10), lift: entry.l, est });
    }
  });

  // Account for any 1RM in student.rm exceeding recorded baseline if no PRs counted yet
  let prCount = prDates.length;
  LIFTS.forEach((L) => {
    const cur = student.rm?.[L] || 0;
    const baseline = bestByLift[L];
    if (baseline !== undefined && cur > baseline) {
      prCount += 1;
      prDates.push({ d: iso(new Date()), lift: L, est: cur });
    }
  });

  const latestPr = prDates.length > 0 ? prDates[prDates.length - 1] : undefined;

  // 2. Collect all unique active workout dates (YYYY-MM-DD)
  const dateSet = new Set<string>();
  (student.activityDates || []).forEach((d) => {
    if (d && d.length >= 10) dateSet.add(d.slice(0, 10));
  });
  (student.logs || []).forEach((l) => {
    if (l.kind !== 'diario' && l.l !== 'Diário de Bordo' && l.k > 0 && l.d && l.d.length >= 10) {
      dateSet.add(l.d.slice(0, 10));
    }
  });
  (student.weeks || []).forEach((w) => {
    if (w.fin && w.fin.length >= 10) dateSet.add(w.fin.slice(0, 10));
    (w.ex || []).forEach((x) => {
      if (x.ku && x.ku.length >= 10) dateSet.add(x.ku.slice(0, 10));
    });
  });
  if (student.lastWorkoutDate && student.lastWorkoutDate.length >= 10) {
    dateSet.add(student.lastWorkoutDate.slice(0, 10));
  }

  const sortedDates = Array.from(dateSet)
    .filter((d) => !isNaN(parseIsoDayUTC(d)))
    .sort();

  let longestStreak = sortedDates.length > 0 ? 1 : 0;
  let runningStreak = sortedDates.length > 0 ? 1 : 0;
  let streak3Date: string | undefined;
  let streak7Date: string | undefined;
  let streak14Date: string | undefined;

  if (sortedDates.length === 1) {
    runningStreak = 1;
  }

  for (let i = 1; i < sortedDates.length; i++) {
    const prevMs = parseIsoDayUTC(sortedDates[i - 1]);
    const currMs = parseIsoDayUTC(sortedDates[i]);
    const diffDays = Math.round((currMs - prevMs) / 86400000);
    if (diffDays === 1) {
      runningStreak += 1;
      if (runningStreak > longestStreak) longestStreak = runningStreak;
      if (runningStreak >= 3 && !streak3Date) streak3Date = sortedDates[i];
      if (runningStreak >= 7 && !streak7Date) streak7Date = sortedDates[i];
      if (runningStreak >= 14 && !streak14Date) streak14Date = sortedDates[i];
    } else if (diffDays > 1) {
      runningStreak = 1;
    }
  }

  // Current active streak (ending today or yesterday)
  let currentStreak = 0;
  if (sortedDates.length > 0) {
    const todayMs = parseIsoDayUTC(iso(new Date()));
    const lastMs = parseIsoDayUTC(sortedDates[sortedDates.length - 1]);
    const daysSinceLast = Math.round((todayMs - lastMs) / 86400000);
    if (daysSinceLast <= 1) {
      currentStreak = 1;
      for (let i = sortedDates.length - 1; i > 0; i--) {
        const currMs = parseIsoDayUTC(sortedDates[i]);
        const prevMs = parseIsoDayUTC(sortedDates[i - 1]);
        if (Math.round((currMs - prevMs) / 86400000) === 1) {
          currentStreak += 1;
        } else {
          break;
        }
      }
    }
  }

  const totalRm = LIFTS.reduce((acc, L) => acc + (student.rm?.[L] || 0), 0);
  const completedWeeks = (student.weeks || []).filter((w) => !!w.fin).length;

  const hitRmGoal = LIFTS.some((L) => {
    const target = student.rmTargets?.[L] ?? student.rmGoals?.[L]?.target ?? 0;
    const cur = student.rm?.[L] || 0;
    return target > 0 && cur >= target;
  });

  const bestGoalProgressPct = Math.max(
    0,
    ...LIFTS.map((L) => {
      const target = student.rmTargets?.[L] ?? student.rmGoals?.[L]?.target ?? 0;
      const cur = student.rm?.[L] || 0;
      return target > 0 ? Math.min(100, Math.round((cur / target) * 100)) : 0;
    })
  );

  const todayStr = iso(new Date());

  const definitions: EvaluatedBadge[] = [
    {
      id: 'pr_first',
      title: 'Quebrador de Limites',
      description: 'Bateu seu primeiro novo recorde pessoal (PR) de carga em 1RM.',
      category: 'pr',
      tier: 'bronze',
      iconKey: 'zap',
      unlocked: prCount >= 1,
      unlockedAt: prCount >= 1 ? persistedMap.get('pr_first') || prDates[0]?.d || todayStr : undefined,
      progressCurrent: Math.min(1, prCount),
      progressTarget: 1,
      progressLabel: `${Math.min(1, prCount)} / 1 PR`,
    },
    {
      id: 'pr_5',
      title: 'Caçador de Recordes',
      description: 'Acumulou 5 novos marcos de carga (PRs) nos levantamentos.',
      category: 'pr',
      tier: 'prata',
      iconKey: 'medal',
      unlocked: prCount >= 5,
      unlockedAt: prCount >= 5 ? persistedMap.get('pr_5') || prDates[4]?.d || todayStr : undefined,
      progressCurrent: Math.min(5, prCount),
      progressTarget: 5,
      progressLabel: `${Math.min(5, prCount)} / 5 PRs`,
    },
    {
      id: 'pr_10',
      title: 'Lenda dos PRs',
      description: 'Superou 10 marcos de carga (PRs) registrados no histórico.',
      category: 'pr',
      tier: 'ouro',
      iconKey: 'trophy',
      unlocked: prCount >= 10,
      unlockedAt: prCount >= 10 ? persistedMap.get('pr_10') || prDates[9]?.d || todayStr : undefined,
      progressCurrent: Math.min(10, prCount),
      progressTarget: 10,
      progressLabel: `${Math.min(10, prCount)} / 10 PRs`,
    },
    {
      id: 'rm_goal_hit',
      title: 'Alvo Abatido',
      description: 'Atingiu ou superou a meta oficial de 1RM definida pelo treinador.',
      category: 'pr',
      tier: 'ouro',
      iconKey: 'target',
      unlocked: hitRmGoal,
      unlockedAt: hitRmGoal ? persistedMap.get('rm_goal_hit') || todayStr : undefined,
      progressCurrent: hitRmGoal ? 100 : bestGoalProgressPct,
      progressTarget: 100,
      progressLabel: hitRmGoal ? 'Meta atingida!' : `${bestGoalProgressPct}% do alvo mais próximo`,
    },
    {
      id: 'sbd_300',
      title: 'Clube dos 300 kg',
      description: 'Soma das 1RMs (Agachamento + Supino + Terra) atingiu 300 kg.',
      category: 'pr',
      tier: 'prata',
      iconKey: 'medal',
      unlocked: totalRm >= 300,
      unlockedAt: totalRm >= 300 ? persistedMap.get('sbd_300') || todayStr : undefined,
      progressCurrent: Math.min(300, totalRm),
      progressTarget: 300,
      progressLabel: `${totalRm} / 300 kg`,
    },
    {
      id: 'sbd_400',
      title: 'Força de Elite · 400 kg',
      description: 'Total SBD combinado igual ou superior a 400 kg.',
      category: 'pr',
      tier: 'lendario',
      iconKey: 'crown',
      unlocked: totalRm >= 400,
      unlockedAt: totalRm >= 400 ? persistedMap.get('sbd_400') || todayStr : undefined,
      progressCurrent: Math.min(400, totalRm),
      progressTarget: 400,
      progressLabel: `${totalRm} / 400 kg`,
    },
    {
      id: 'streak_3',
      title: 'Ritmo Constante',
      description: 'Completou 3 dias consecutivos de treino registrado.',
      category: 'sequencia',
      tier: 'bronze',
      iconKey: 'flame',
      unlocked: longestStreak >= 3,
      unlockedAt: longestStreak >= 3 ? persistedMap.get('streak_3') || streak3Date || todayStr : undefined,
      progressCurrent: Math.min(3, longestStreak),
      progressTarget: 3,
      progressLabel: `${Math.min(3, longestStreak)} / 3 dias`,
    },
    {
      id: 'streak_7',
      title: 'Fúria Viking · 7 Dias Seguidos',
      description: 'Completou uma sequência de 7 dias consecutivos de treino sem falhar.',
      category: 'sequencia',
      tier: 'ouro',
      iconKey: 'flame',
      unlocked: longestStreak >= 7,
      unlockedAt: longestStreak >= 7 ? persistedMap.get('streak_7') || streak7Date || todayStr : undefined,
      progressCurrent: Math.min(7, longestStreak),
      progressTarget: 7,
      progressLabel: `${Math.min(7, longestStreak)} / 7 dias consecutivos`,
    },
    {
      id: 'streak_14',
      title: 'Inquebrável · 14 Dias Seguidos',
      description: 'Manteve disciplina máxima por 14 dias consecutivos de treino.',
      category: 'sequencia',
      tier: 'lendario',
      iconKey: 'crown',
      unlocked: longestStreak >= 14,
      unlockedAt: longestStreak >= 14 ? persistedMap.get('streak_14') || streak14Date || todayStr : undefined,
      progressCurrent: Math.min(14, longestStreak),
      progressTarget: 14,
      progressLabel: `${Math.min(14, longestStreak)} / 14 dias`,
    },
    {
      id: 'weeks_4',
      title: 'Mestre do Ciclo',
      description: 'Concluiu 4 semanas de periodização ou somou 15+ dias ativos.',
      category: 'sequencia',
      tier: 'prata',
      iconKey: 'trophy',
      unlocked: completedWeeks >= 4 || sortedDates.length >= 15,
      unlockedAt:
        completedWeeks >= 4 || sortedDates.length >= 15
          ? persistedMap.get('weeks_4') || todayStr
          : undefined,
      progressCurrent: Math.min(15, Math.max(completedWeeks * 4, sortedDates.length)),
      progressTarget: 15,
      progressLabel: `${sortedDates.length} dias ativos · ${completedWeeks}/4 sem`,
    },
  ];

  const totalUnlocked = definitions.filter((b) => b.unlocked).length;

  return {
    badges: definitions,
    stats: {
      totalUnlocked,
      totalCount: definitions.length,
      prCount,
      latestPrDate: latestPr?.d,
      latestPrLift: latestPr?.lift,
      longestStreak,
      currentStreak,
      streak7UnlockedDate: streak7Date || persistedMap.get('streak_7'),
      totalActiveDays: sortedDates.length,
      completedWeeks,
      totalRm,
    },
  };
};

export interface ActivityLevelOption {
  id: ActivityLevel;
  label: string;
  multiplier: number;
  subtitle: string;
}

export const ACTIVITY_LEVELS: ActivityLevelOption[] = [
  {
    id: 'sedentario',
    label: 'Sedentário',
    multiplier: 1.2,
    subtitle: 'Pouco ou nenhum exercício (rotina de escritório)',
  },
  {
    id: 'leve',
    label: 'Levemente Ativo',
    multiplier: 1.375,
    subtitle: 'Treino leve 1–3× por semana ou caminhadas',
  },
  {
    id: 'moderado',
    label: 'Moderadamente Ativo',
    multiplier: 1.55,
    subtitle: 'Treino de força/hipertrofia 3–5× por semana',
  },
  {
    id: 'intenso',
    label: 'Muito Ativo',
    multiplier: 1.725,
    subtitle: 'Treino intenso 5–6× por semana ou trabalho físico',
  },
  {
    id: 'atleta',
    label: 'Atleta / Alta Demanda',
    multiplier: 1.9,
    subtitle: 'Treinos pesados diários ou 2 sessões por dia',
  },
];

export interface MacroObjectiveOption {
  id: MacroObjective;
  label: string;
  shortLabel: string;
  kcalDeltaPct: number;
  proteinPerKg: number;
  fatPerKg: number;
  subtitle: string;
}

export const MACRO_OBJECTIVES: MacroObjectiveOption[] = [
  {
    id: 'cutting',
    label: 'Definição (Cutting)',
    shortLabel: 'Cutting (-15%)',
    kcalDeltaPct: -0.15,
    proteinPerKg: 2.2,
    fatPerKg: 0.8,
    subtitle: 'Déficit calórico moderado preservando massa muscular',
  },
  {
    id: 'manutencao',
    label: 'Manutenção / Recomposição',
    shortLabel: 'Manutenção',
    kcalDeltaPct: 0,
    proteinPerKg: 2.0,
    fatPerKg: 0.9,
    subtitle: 'Equilíbrio calórico para sustentar performance e força',
  },
  {
    id: 'bulking',
    label: 'Ganho de Massa (Bulking)',
    shortLabel: 'Bulking (+12%)',
    kcalDeltaPct: 0.12,
    proteinPerKg: 1.9,
    fatPerKg: 1.0,
    subtitle: 'Superávit limpo para hipertrofia e ganho de força',
  },
];

export interface MacroCalculationResult {
  bw: number;
  activityLevel: ActivityLevel;
  activityLabel: string;
  multiplier: number;
  objective: MacroObjective;
  objectiveLabel: string;
  tdee: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  proteinKcal: number;
  carbsKcal: number;
  fatKcal: number;
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
  proteinPerKg: number;
  carbsPerKg: number;
  fatPerKg: number;
  waterLiters: number;
}

export const calculateDailyMacros = (
  bwKg: number,
  activityLevel: ActivityLevel = 'moderado',
  objective: MacroObjective = 'manutencao'
): MacroCalculationResult => {
  const safeBw = Math.max(30, Math.min(250, Math.round((+bwKg || 70) * 10) / 10));
  const actMeta =
    ACTIVITY_LEVELS.find((a) => a.id === activityLevel) || ACTIVITY_LEVELS[2];
  const objMeta =
    MACRO_OBJECTIVES.find((o) => o.id === objective) || MACRO_OBJECTIVES[1];

  const tdee = Math.round(safeBw * 22 * actMeta.multiplier);
  const targetKcalRaw = Math.round(tdee * (1 + objMeta.kcalDeltaPct));

  const proteinG = Math.round(safeBw * objMeta.proteinPerKg);
  const fatG = Math.round(safeBw * objMeta.fatPerKg);
  const proteinKcal = proteinG * 4;
  const fatKcal = fatG * 9;

  const carbsG = Math.max(50, Math.round((targetKcalRaw - (proteinKcal + fatKcal)) / 4));
  const carbsKcal = carbsG * 4;
  const calories = proteinKcal + carbsKcal + fatKcal;

  const proteinPct = Math.round((proteinKcal / calories) * 100);
  const fatPct = Math.round((fatKcal / calories) * 100);
  const carbsPct = Math.max(0, 100 - proteinPct - fatPct);

  return {
    bw: safeBw,
    activityLevel: actMeta.id,
    activityLabel: actMeta.label,
    multiplier: actMeta.multiplier,
    objective: objMeta.id,
    objectiveLabel: objMeta.label,
    tdee,
    calories,
    proteinG,
    carbsG,
    fatG,
    proteinKcal,
    carbsKcal,
    fatKcal,
    proteinPct,
    carbsPct,
    fatPct,
    proteinPerKg: Math.round((proteinG / safeBw) * 10) / 10,
    carbsPerKg: Math.round((carbsG / safeBw) * 10) / 10,
    fatPerKg: Math.round((fatG / safeBw) * 10) / 10,
    waterLiters: Math.round(safeBw * 0.035 * 10) / 10,
  };
};

export interface StudentAutoMacroSuggestion {
  currentBw: number;
  bwSource: 'bwLogs' | 'profile' | 'macroGoal' | 'default';
  bwDate?: string;
  inferredObjective: MacroObjective;
  objectiveSource: 'bwGoalType' | 'bwTarget' | 'macroGoal' | 'anamnesis_tags' | 'default';
  activityLevel: ActivityLevel;
  result: MacroCalculationResult;
  fiberG: number;
  needsUpdate: boolean;
  updateReason: string | null;
}

export const suggestAutoMacroTargetsForStudent = (
  student: Student,
  overrideObjective?: MacroObjective,
  overrideActivity?: ActivityLevel,
  overrideBw?: number
): StudentAutoMacroSuggestion => {
  const logs = student.bwLogs || [];
  let latestLogBw = 0;
  let latestLogDate: string | undefined;
  if (logs.length > 0) {
    const sorted = [...logs]
      .filter((entry) => Number.isFinite(Number(entry?.bw)) && Number(entry.bw) > 0)
      .sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
    if (sorted[0]) {
      latestLogBw = Math.round(Number(sorted[0].bw) * 10) / 10;
      latestLogDate = sorted[0].d;
    }
  }

  let currentBw = 75;
  let bwSource: StudentAutoMacroSuggestion['bwSource'] = 'default';
  if (overrideBw && overrideBw > 0) {
    currentBw = Math.round(overrideBw * 10) / 10;
    bwSource = 'profile';
  } else if (latestLogBw > 0) {
    currentBw = latestLogBw;
    bwSource = 'bwLogs';
  } else if (Number(student.bw) > 0) {
    currentBw = Math.round(Number(student.bw) * 10) / 10;
    bwSource = 'profile';
  } else if (Number(student.macroGoal?.bw) > 0) {
    currentBw = Math.round(Number(student.macroGoal!.bw) * 10) / 10;
    bwSource = 'macroGoal';
  }

  let inferredObjective: MacroObjective = 'manutencao';
  let objectiveSource: StudentAutoMacroSuggestion['objectiveSource'] = 'default';

  if (student.bwGoalType) {
    inferredObjective = student.bwGoalType;
    objectiveSource = 'bwGoalType';
  } else if (Number(student.bwTarget) > 0 && currentBw > 0) {
    const target = Number(student.bwTarget);
    if (target < currentBw - 0.5) {
      inferredObjective = 'cutting';
    } else if (target > currentBw + 0.5) {
      inferredObjective = 'bulking';
    } else {
      inferredObjective = 'manutencao';
    }
    objectiveSource = 'bwTarget';
  } else if (student.macroGoal?.objective) {
    inferredObjective = student.macroGoal.objective;
    objectiveSource = 'macroGoal';
  } else {
    const goalText = [
      student.anamnesis?.data?.primaryObjective || '',
      ...(student.tags || []),
      ...(student.goals || []).map((g) => `${g.title} ${g.notes || ''}`),
    ]
      .join(' ')
      .toLowerCase();
    if (/cutting|emagrec|perda de gordura|secar|defini[çc][ãa]o|reduzir peso|bajar/i.test(goalText)) {
      inferredObjective = 'cutting';
      objectiveSource = 'anamnesis_tags';
    } else if (/bulking|ganho de massa|hipertrof|ganhar peso|massa muscular|super[áa]vit/i.test(goalText)) {
      inferredObjective = 'bulking';
      objectiveSource = 'anamnesis_tags';
    }
  }

  const effectiveObjective = overrideObjective || inferredObjective;
  const effectiveActivity: ActivityLevel =
    overrideActivity || student.macroGoal?.activityLevel || 'moderado';

  const result = calculateDailyMacros(currentBw, effectiveActivity, effectiveObjective);
  const fiberG = Math.max(25, Math.round((result.calories / 1000) * 14));

  const savedGoal = student.macroGoal;
  let needsUpdate = false;
  let updateReason: string | null = null;

  if (!savedGoal || !savedGoal.calories) {
    needsUpdate = true;
    updateReason = 'Nenhuma meta diária definida ainda';
  } else if (savedGoal.objective !== effectiveObjective) {
    needsUpdate = true;
    updateReason = `Objetivo atual diferente da meta salva (${savedGoal.objective})`;
  } else if (Math.abs((savedGoal.bw || currentBw) - currentBw) >= 0.8) {
    needsUpdate = true;
    updateReason = `Peso atual (${currentBw} kg) difere da meta salva (${savedGoal.bw} kg)`;
  }

  return {
    currentBw,
    bwSource,
    bwDate: latestLogDate,
    inferredObjective,
    objectiveSource,
    activityLevel: effectiveActivity,
    result,
    fiberG,
    needsUpdate,
    updateReason,
  };
};

// Strip athlete execution logs when saving weeks into a reusable WorkoutTemplate
export const sanitizeTemplateWeeks = (weeks: WeekPeriod[]): WeekPeriod[] => {
  return weeks.map((w) => {
    const baseTabs = w.tr && w.tr.length > 0 ? [...w.tr] : ['A', 'B', 'C'];
    const tabSet = new Set(baseTabs);
    const cleanExercises = (w.ex || []).map((x) => {
      const dayLabel = x.d || baseTabs[0] || 'A';
      if (!tabSet.has(dayLabel)) {
        tabSet.add(dayLabel);
        baseTabs.push(dayLabel);
      }
      const cleanEx: ExerciseSetItem = {
        d: dayLabel,
        n: x.n,
        sr: x.sr || '3x10',
        p: Number(x.p) || 0,
        k: Number(x.k) || 0,
        r: Number(x.r) || 8,
        wu: x.wu ? 1 : 0,
        method: x.method || 'Tradicional',
      };
      if (x.rmRef) cleanEx.rmRef = x.rmRef;
      if (x.rmFactor !== undefined) cleanEx.rmFactor = x.rmFactor;
      if (x.equip) cleanEx.equip = x.equip;
      if (x.methodDetail) cleanEx.methodDetail = x.methodDetail;
      if (x.methodPair) cleanEx.methodPair = x.methodPair;
      if (x.methodPairs && x.methodPairs.length > 0) {
        cleanEx.methodPairs = x.methodPairs.map((pair) => ({
          n: pair.n,
          ...(pair.sr ? { sr: pair.sr } : {}),
          ...(pair.k !== undefined ? { k: Number(pair.k) || 0 } : {}),
          ...(pair.videoUrl ? { videoUrl: pair.videoUrl } : {}),
        }));
      }
      if (x.progression) cleanEx.progression = x.progression;
      if (x.mobilityMode) cleanEx.mobilityMode = x.mobilityMode;
      if (x.stretchType) cleanEx.stretchType = x.stretchType;
      if (x.rpgChain) cleanEx.rpgChain = x.rpgChain;
      if (typeof x.restSec === 'number' && x.restSec > 0) cleanEx.restSec = x.restSec;
      if (typeof x.targetLoadGoal === 'number' && x.targetLoadGoal > 0) {
        cleanEx.targetLoadGoal = x.targetLoadGoal;
      }
      if (x.wlCustom && Array.isArray(x.wl) && x.wl.length > 0) {
        cleanEx.wl = x.wl.map(([kg, reps]) => [Number(kg) || 0, Math.max(1, Number(reps) || 1)]);
        cleanEx.wlCustom = true;
      }
      if (x.bo && (x.bo.k > 0 || (x.bo.dropPct ?? 0) > 0 || (x.bo.sets ?? 0) > 0)) {
        cleanEx.bo = {
          k: Number(x.bo.k) || 0,
          n: Math.max(1, Number(x.bo.n) || 3),
          ...(x.bo.sets ? { sets: Math.max(1, Number(x.bo.sets)) } : {}),
          ...(x.bo.dropPct ? { dropPct: Number(x.bo.dropPct) } : {}),
          ...(x.bo.manualKg ? { manualKg: true } : {}),
        };
      }
      return cleanEx;
    });

    return {
      ph: w.ph || 'Acumulação',
      p: Number(w.p) || 70,
      r: Number(w.r) || 8,
      tr: baseTabs,
      ...(w.notes && Object.keys(w.notes).length > 0 ? { notes: { ...w.notes } } : {}),
      ...(w.ct ? { ct: w.ct } : {}),
      ...(w.division ? { division: w.division } : {}),
      ex: cleanExercises,
    };
  });
};

// Instantiate a saved WorkoutTemplate into clean student WeekPeriod[] items
export const instantiateTemplateWeeks = (
  template: WorkoutTemplate,
  _rm: Record<string, number>,
  options?: {
    cycleName?: string;
    autoPublish?: boolean;
  }
): WeekPeriod[] => {
  const cycleLabel = (options?.cycleName || template.name || 'Ciclo Aplicado').trim();
  const shouldPublish = options?.autoPublish !== false;
  const pubTimestamp = shouldPublish ? new Date().toISOString() : null;
  const cleanSource = sanitizeTemplateWeeks(template.weeks || []);

  return cleanSource.map((w, idx) => ({
    ...w,
    cy: cycleLabel,
    ...(template.objective ? { ct: template.objective } : w.ct ? { ct: w.ct } : {}),
    ...(template.division ? { division: template.division } : w.division ? { division: w.division } : {}),
    fin: null,
    completedTabs: [],
    pub: pubTimestamp,
    ...(pubTimestamp
      ? {
          firstPublishedAt: pubTimestamp,
          activityLog: [
            {
              id: `tpl_pub_${Date.now()}_${idx}`,
              action: 'published' as const,
              timestamp: pubTimestamp,
              actorRole: 'c' as const,
              label: 'Publicado pela primeira vez',
            },
          ],
        }
      : { activityLog: [] }),
    ex: w.ex.map((x) => ({
      ...x,
      k: x.p > 0 ? 0 : x.k,
    })),
    ...(w.notes ? { notes: { ...w.notes } } : {}),
  }));
};

export interface ExerciseTechnicalStandard {
  postura: string;
  profundidade: string;
  trajetoria: string;
  summary: string;
}

const MUSCLE_GROUP_STANDARDS: Record<MuscleGroup, Omit<ExerciseTechnicalStandard, 'summary'>> = {
  RPG: {
    postura:
      'Auto-crescimento axial máximo, respiração diafragmática profunda e controle tônico postural contínuo.',
    profundidade:
      'Manutenção das posturas de reeducação postural global com relaxamento das cadeias retraídas sem dor.',
    trajetoria:
      'Alinhamento articular preciso e sustentação isométrica com foco na correção de compensações e alívio de lesões.',
  },
  Pernas: {
    postura:
      'Pés estáveis com pressão distribuída em tripé, joelhos alinhados à ponta dos pés, coluna neutra e bracing abdominal firme antes da descida.',
    profundidade:
      'Amplitude completa controlada até o alongamento máximo sem retroversão pélvica excessiva (butt wink) ou perda de tensão.',
    trajetoria:
      'Deslocamento estável no plano vertical sobre o médio-pé, evitando valgo dinâmico de joelhos ou inclinação súbita do tronco.',
  },
  Peito: {
    postura:
      'Escápulas retraídas e deprimidas contra o banco/apoio, peito aberto, punhos neutros alinhados ao antebraço e pés firmes no solo.',
    profundidade:
      'Descida controlada até o limite seguro de alongamento peitoral (barra tocando o esterno ou amplitude plena com halteres/polia) sem perder o arco torácico.',
    trajetoria:
      'Linha firme alinhando cotovelos a cerca de 45–60° do tronco, empurrando de volta ao ponto inicial sem abrir excessivamente os cotovelos.',
  },
  Costas: {
    postura:
      'Coluna neutra preservada, peito projetado para frente e ombros afastados das orelhas antes de iniciar a tração.',
    profundidade:
      'Amplitude plena do alongamento dorsal na fase excêntrica até contração escapular completa no pico da concêntrica.',
    trajetoria:
      'Puxada conduzida pelos cotovelos próximos ao tronco/quadril, evitando balanço excessivo de lombar ou compensação cervical.',
  },
  Ombros: {
    postura:
      'Core travado, glúteos contraídos para evitar hiperextensão lombar e escápulas estabilizadas no plano escapular.',
    profundidade:
      'Amplitude limpa até a linha do queixo/ombro nos desenvolvimentos ou alinhamento horizontal nas elevações, mantendo tensão contínua.',
    trajetoria:
      'Trajetória vertical/diagonal controlada sem encolher o trapézio superior nem usar impulso excessivo de pernas ou tronco.',
  },
  Braços: {
    postura:
      'Tronco estabilizado, ombros encaixados para trás e úmero fixo como ponto de pivô durante toda a série.',
    profundidade:
      'Extensão quase completa sem hiperestender a articulação e flexão máxima sem perder a posição fixa do cotovelo.',
    trajetoria:
      'Arco limpo de flexão/extensão do cotovelo sem jogar o tronco para trás ou adiantar o ombro na subida.',
  },
  Core: {
    postura:
      'Costelas abaixadas em direção à pelve, glúteos ativos e alinhamento cervical neutro sem tensionar o pescoço.',
    profundidade:
      'Flexão ou sustentação isométrica dentro do controle pélvico, sem deixar a lombar arquear ou colapsar.',
    trajetoria:
      'Movimento cadenciado guiado pelo abdômen (sem impulso de flexores de quadril), mantendo respiração sob tensão.',
  },
  Cardio: {
    postura:
      'Tronco ereto, olhar à frente, ombros relaxados e alinhamento simétrico de joelhos e tornozelos a cada passada/ciclo.',
    profundidade:
      'Amplitude natural de passada ou remada sem encurtar o ciclo mecânico por fadiga precoce.',
    trajetoria:
      'Cadência rítmica e eficiente, minimizando oscilações laterais de quadril e impactos desnecessários.',
  },
  Mobilidade: {
    postura:
      'Alinhamento articular neutro no início do movimento, respiração diafragmática fluida e tronco estabilizado para isolar a articulação alvo.',
    profundidade:
      'Explore o limite confortável de amplitude sem compensações lombares ou rebote brusco (especialmente em isometria/alongamento estático).',
    trajetoria:
      'Transição lenta e controlada nas repetições dinâmicas ou sustentação contínua sem perda de alinhamento nas pausas isométricas.',
  },
};

const EXERCISE_SPECIFIC_STANDARDS: {
  match: RegExp;
  std: Omit<ExerciseTechnicalStandard, 'summary'>;
}[] = [
  {
    match: /agachamento|squat|macaquinho/i,
    std: {
      postura:
        'Barra encaixada firme nos trapézios/deltoide posterior, cotovelos apontando para baixo/alinhados ao tronco, bracing abdominal 360° e pés fixos em tripé.',
      profundidade:
        'Quebrar a paralela com segurança (dobra do quadril abaixo da linha superior do joelho), mantendo lombar neutra e joelhos seguindo a linha dos pés.',
      trajetoria:
        'Trajetória vertical retilínea da barra sobre o médio-pé na descida e na subida, subindo quadril e peito simultaneamente sem perder o tronco para frente.',
    },
  },
  {
    match: /supino|bench|spotto|board/i,
    std: {
      postura:
        'Escápulas aduzidas e deprimidas no banco, glúteos em contato contínuo com o assento, leg drive ativo nos pés e punhos alinhados sobre os cotovelos.',
      profundidade:
        'Descida controlada até o toque firme na região inferior do esterno (ou altura da tábua no Board / pausa 2–3cm acima no Spotto) sem quicar a barra.',
      trajetoria:
        'Arco leve em "J" invertido: barra desce para o ponto de toque baixo com cotovelos em ~45–60° e sobe em direção à linha dos ombros.',
    },
  },
  {
    match: /terra|deadlift|sum[oô]|deficit|block pull|rack pull|stiff|rdl/i,
    std: {
      postura:
        'Barra colada às canelas sobre o médio-pé, latíssimo travado ("proteger as axilas"), coluna neutra e folga da barra retirada (slack pull) antes de sair do chão.',
      profundidade:
        'Posição inicial de quadril equilibrada (nem agachado demais, nem pernas esticadas no convencional; quadril aberto no sumô) e bloqueio final estendendo quadril e joelhos sem hiperestender a lombar.',
      trajetoria:
        'Barra desliza rente às canelas e coxas em linha vertical contínua, evitando que a barra afaste do centro de gravidade ou que o quadril suba antes dos ombros.',
    },
  },
  {
    match: /leg press|hack/i,
    std: {
      postura:
        'Lombar e glúteos totalmente apoiados no encosto durante toda a série, mãos firmes nas alças laterais e joelhos alinhados aos pés.',
      profundidade:
        'Descida máxima até ~90–110° de flexão de joelho sem permitir que o sacro/glúteo descole do banco.',
      trajetoria:
        'Empurrar pela planta inteira dos pés sem travar/hiperestender os joelhos no topo e sem deixar os joelhos colapsarem para dentro.',
    },
  },
  {
    match: /eleva[çc][aã]o p[eé]lvica|hip thrust/i,
    std: {
      postura:
        'Apoio escapular firme no banco, queixo levemente recolhido (olhar à frente) e canelas verticais em 90° no topo da extensão.',
      profundidade:
        'Descida controlada preservando pelve neutra até próximo da amplitude inferior e subida até extensão total de quadril com retroversão pélvica leve no pico.',
      trajetoria:
        'Movimento guiado pelo pivô do quadril, sem compensar com hiperextensão da coluna lombar no topo.',
    },
  },
  {
    match: /remada|puxada|pulldown|barra fixa/i,
    std: {
      postura:
        'Peito aberto, escápulas livres para prostração controlada no início e coluna estável sem arredondar a lombar ou projetar a cabeça à frente.',
      profundidade:
        'Alongamento completo dos dorsais no retorno e condução dos cotovelos até a linha do tronco/tórax sem encolher os ombros.',
      trajetoria:
        'Linha de tração constante em direção ao umbigo/tórax inferior (remadas) ou clavícula (puxadas), evitando balanço do tronco.',
    },
  },
  {
    match: /desenvolvimento|militar|arnold/i,
    std: {
      postura:
        'Glúteos e abdômen contraídos, antebraços verticais sob a barra/halteres e cabeça recuando levemente na passagem inicial.',
      profundidade:
        'Descida até a linha clavicular/queixo e extensão completa acima da cabeça com encaixe escapular estável.',
      trajetoria:
        'Linha vertical reta o mais próximo possível do rosto, encaixando a cabeça à frente assim que a barra passa da testa.',
    },
  },
];

export const getExerciseStandardDescription = (
  exerciseName: string,
  libItem?: ExerciseLibraryItem | null
): ExerciseTechnicalStandard => {
  const name = (exerciseName || libItem?.n || '').trim();
  const group: MuscleGroup = libItem?.g || 'Pernas';

  const specific = EXERCISE_SPECIFIC_STANDARDS.find((entry) => entry.match.test(name));
  const base = specific ? specific.std : MUSCLE_GROUP_STANDARDS[group] || MUSCLE_GROUP_STANDARDS.Pernas;

  const customDesc = libItem?.desc?.trim();
  const summary = customDesc
    ? `${customDesc} | Postura: ${base.postura} Profundidade: ${base.profundidade} Trajetória: ${base.trajetoria}`
    : `Postura: ${base.postura} Profundidade: ${base.profundidade} Trajetória: ${base.trajetoria}`;

  return {
    postura: base.postura,
    profundidade: base.profundidade,
    trajetoria: base.trajetoria,
    summary,
  };
};

const matchSortedEntries = (
  hintText: string,
  sortedEntries: { item: ExerciseLibraryItem; lower: string }[],
  exactMap: Map<string, ExerciseLibraryItem>,
  lowerMap: Map<string, ExerciseLibraryItem>
): ExerciseLibraryItem | undefined => {
  // Strip chat tag metadata such as "Agachamento · Sem 2 (A)" -> "Agachamento"
  const primarySegment = hintText.split('·')[0].replace(/\(.*?\)/g, '').trim().toLowerCase();
  const fullLower = hintText.toLowerCase();

  // Exact match on primary segment first
  const exact = exactMap.get(primarySegment) || lowerMap.get(primarySegment);
  if (exact && exact.n.toLowerCase() === primarySegment) return exact;

  if (primarySegment.length >= 3) {
    for (let i = 0; i < sortedEntries.length; i++) {
      const entry = sortedEntries[i];
      if (entry.lower.includes(primarySegment) || primarySegment.includes(entry.lower)) {
        return entry.item;
      }
    }
  }

  for (let i = 0; i < sortedEntries.length; i++) {
    const entry = sortedEntries[i];
    if (fullLower.includes(entry.lower)) {
      return entry.item;
    }
  }
  return undefined;
};

export const matchLibraryExercise = (
  hintText: string | null | undefined,
  lib: ExerciseLibraryItem[]
): ExerciseLibraryItem | undefined => {
  if (!hintText || !lib.length) return undefined;
  const idx = getLibLookupIndex<ExerciseLibraryItem>(lib);
  if (idx.matchCache.has(hintText)) {
    return idx.matchCache.get(hintText);
  }
  const res = matchSortedEntries(hintText, idx.sortedEntries, idx.exactMap, idx.lowerMap);
  if (idx.matchCache.size < 2000) idx.matchCache.set(hintText, res);
  return res;
};

const stripExerciseAccents = stripExerciseAccentsFast;

const EXERCISE_VIDEO_ALIASES: Record<string, string[]> = {
  terra: ['levantamento terra', 'deadlift convencional'],
  supino: ['supino reto barra', 'supino reto halteres'],
  agachamento: ['agachamento', 'squat low bar', 'squat high bar'],
  'triceps corda': ['triceps corda polia'],
  'remada curvada': ['remada curvada barra'],
  'rosca direta': ['rosca direta barra'],
};

export const findExerciseLibraryItem = (
  exerciseName: string | null | undefined,
  lib: ExerciseLibraryItem[]
): ExerciseLibraryItem | undefined => {
  const clean = (exerciseName || '').trim();
  if (!clean || !lib.length) return undefined;

  const idx = getLibLookupIndex<ExerciseLibraryItem>(lib);
  if (idx.findCache.has(clean)) {
    return idx.findCache.get(clean);
  }

  let resolved = idx.exactMap.get(clean) || idx.lowerMap.get(clean.toLowerCase());
  if (!resolved) {
    const noAccent = stripExerciseAccents(clean);
    const aliases = EXERCISE_VIDEO_ALIASES[noAccent];
    if (aliases) {
      for (const alias of aliases) {
        const aliasItem = idx.noAccentMap.get(alias);
        if (aliasItem) {
          resolved = aliasItem;
          break;
        }
      }
    }
  }
  if (!resolved) {
    resolved = matchLibraryExercise(clean, lib);
  }

  if (idx.findCache.size < 2000) idx.findCache.set(clean, resolved);
  return resolved;
};

export const isNonDirectSearchVideoUrl = (url?: string | null): boolean => {
  const clean = (url || '').trim();
  if (!clean) return false;
  return /(?:youtube\.com\/results|youtube\.com\/@|youtube\.com\/channel\/|youtube\.com\/c\/)/i.test(
    clean
  );
};

export const findExerciseVideoItem = (
  exerciseName: string | null | undefined,
  lib: ExerciseLibraryItem[] = []
): ExerciseLibraryItem | undefined => {
  const clean = (exerciseName || '').trim();
  if (!clean) return undefined;

  const lower = clean.toLowerCase();
  const hasPlayableMedia = (item?: ExerciseLibraryItem) =>
    Boolean(item && ((item.v && !isNonDirectSearchVideoUrl(item.v)) || item.vf));

  const exactMatches = lib.filter((e) => e.n.trim().toLowerCase() === lower);
  const aliasedMatch = findExerciseLibraryItem(clean, lib);
  const fallbackMatch = matchLibraryExercise(clean, lib);

  const candidates = [...exactMatches, aliasedMatch, fallbackMatch].filter(
    (item): item is ExerciseLibraryItem => Boolean(item)
  );
  const foundWithMedia = candidates.find(hasPlayableMedia);
  const found = foundWithMedia || candidates[0];

  const rawV = found?.v?.trim() || null;
  const usableV = rawV && !isNonDirectSearchVideoUrl(rawV) ? rawV : null;

  return {
    n: found?.n || clean,
    g: found?.g || 'Pernas',
    v: usableV,
    vf: found?.vf || null,
    desc: found?.desc,
    im: found?.im,
  };
};

export const DEFAULT_STUDENT_NOTIFICATION_PREFS: StudentNotificationPreferences = {
  workout: { push: true, email: true },
  diet: { push: true, email: true },
  chat: { push: true, email: true },
  financial: { push: true, email: true },
};

export const getStudentNotificationPreferences = (
  student: Student
): StudentNotificationPreferences => {
  const saved = student.notificationPreferences;
  return {
    emailAddress: saved?.emailAddress ?? student.email ?? '',
    workout: {
      push: saved?.workout?.push ?? DEFAULT_STUDENT_NOTIFICATION_PREFS.workout.push,
      email: saved?.workout?.email ?? DEFAULT_STUDENT_NOTIFICATION_PREFS.workout.email,
    },
    diet: {
      push: saved?.diet?.push ?? DEFAULT_STUDENT_NOTIFICATION_PREFS.diet!.push,
      email: saved?.diet?.email ?? DEFAULT_STUDENT_NOTIFICATION_PREFS.diet!.email,
    },
    chat: {
      push: saved?.chat?.push ?? DEFAULT_STUDENT_NOTIFICATION_PREFS.chat.push,
      email: saved?.chat?.email ?? DEFAULT_STUDENT_NOTIFICATION_PREFS.chat.email,
    },
    financial: {
      push: saved?.financial?.push ?? DEFAULT_STUDENT_NOTIFICATION_PREFS.financial.push,
      email: saved?.financial?.email ?? DEFAULT_STUDENT_NOTIFICATION_PREFS.financial.email,
    },
    waterReminders: saved?.waterReminders,
    supplementReminders: saved?.supplementReminders,
    workoutReminder: saved?.workoutReminder,
    updatedAt: saved?.updatedAt,
  };
};

export const getExerciseThumbnailUrl = (ex: ExerciseLibraryItem): string | null => {
  if (ex.im) return ex.im;
  if (!ex.v) return null;
  const url = ex.v.trim();
  const ytMatch = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/))([\w-]{11})/);
  if (ytMatch && ytMatch[1]) {
    return `https://img.youtube.com/vi/${ytMatch[1]}/hqdefault.jpg`;
  }
  return null;
};
