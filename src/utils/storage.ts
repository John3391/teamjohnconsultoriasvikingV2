import { TeamStore, Student, PendingStudent, ExerciseLibraryItem, UserSession, SavedStudentAccount, WorkoutTemplate, MuscleGroup, HabitPillar, DailyHabitEntry, WorkoutDeliveryNotice, WorkoutDeliveryStatus, WeekPeriod, WeekActivityLogAction, WeekActivityLogEntry, StudentDietPlan, SyncLogEntry, StudentLoadChangeEntry } from '../types';
import { e1, iso, uid, hashPassword, genWeeks, COACH_HASH, isPowerliftingExercise, getExerciseStandardDescription, getExerciseSetsCount } from './calc';
import {
  Bytes,
  doc,
  setDoc,
  getDoc,
  getDocFromServer,
  getDocsFromServer,
  deleteDoc,
  collection,
  onSnapshot,
  writeBatch,
} from 'firebase/firestore';
import {
  getDb,
  checkFirestoreConnectivity,
  probeFirestoreRecovery,
  ensureFirestoreNetwork,
  resetFirestoreNetwork,
  pauseFirestoreNetwork,
  FIRESTORE_QUOTA_BLOCK_KEY,
  isQuotaStorageFlagActive,
  setQuotaStorageFlag,
  clearQuotaStorageFlag,
  handleFirestoreError,
  logFirestoreError,
  OperationType,
  isFirestoreSdkUnavailable,
  isFirestoreInternalAssertionError,
  reportFirestoreInternalFailure,
  registerFirestoreLifecycleHandlers,
  markFirestoreSnapshotReceived,
} from './firebase';
import { appToast } from '../components/AppDialogHost';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  absorbServerQuotaUsage,
  isQuotaSaverModeEnabled,
  recordClientFirestoreOp,
  setQuotaSaverModeFlag,
  type ServerQuotaUsagePayload,
} from './firebaseQuota';
import { saveServerBackup } from './serverBackup';

async function safeFetchApiJson<T = any>(
  url: string,
  init?: RequestInit,
  timeoutMs = 8000
): Promise<{ ok: boolean; status: number; data: T | null }> {
  if (typeof fetch === 'undefined') return { ok: false, status: 0, data: null };
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller && typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), timeoutMs)
      : null;
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      ...init,
      signal: controller?.signal ?? init?.signal,
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.toLowerCase().includes('application/json')) {
      return { ok: false, status: res.status, data: null };
    }
    const data = (await res.json()) as T;
    if (data && typeof data === 'object' && 'quotaUsage' in (data as Record<string, unknown>)) {
      absorbServerQuotaUsage((data as Record<string, unknown>).quotaUsage as ServerQuotaUsagePayload);
    }
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    if (timer !== null && typeof window !== 'undefined') {
      window.clearTimeout(timer);
    }
  }
}

const STORAGE_KEY = 'teamjohn_v1';
const LEGACY_CHAT_STORAGE_KEY = 'teamjohn_chat_v1';
const SESSION_KEY = 'teamjohn_v1_s';
const SAVED_STUDENTS_KEY = 'teamjohn_v1_saved_students';
const LOGIN_TAB_KEY = 'teamjohn_v1_login_tab';
const COLLAPSED_KEY = 'teamjohn_v1_c';
const DELETED_STUDENTS_KEY = 'tj_deleted_students_v1';
const DELETED_STUDENT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const readPersistedDeletedStudentMap = (): Record<string, number> => {
  try {
    const raw = localStorage.getItem(DELETED_STUDENTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const now = Date.now();
    const clean: Record<string, number> = {};
    for (const [id, ts] of Object.entries(parsed)) {
      if (id && typeof ts === 'number' && now - ts < DELETED_STUDENT_TTL_MS) {
        clean[id] = ts;
      }
    }
    return clean;
  } catch {
    return {};
  }
};

const readPersistedDeletedStudentIds = (): Set<string> =>
  new Set(Object.keys(readPersistedDeletedStudentMap()));

const recordPersistedDeletedStudentIds = (ids: string[]) => {
  if (!ids || ids.length === 0) return;
  try {
    const cur = readPersistedDeletedStudentMap();
    const now = Date.now();
    ids.forEach((id) => {
      if (id) cur[id] = now;
    });
    localStorage.setItem(DELETED_STUDENTS_KEY, JSON.stringify(cur));
  } catch {}
};

const clearPersistedDeletedStudentId = (id: string) => {
  if (!id) return;
  try {
    const cur = readPersistedDeletedStudentMap();
    if (id in cur) {
      delete cur[id];
      localStorage.setItem(DELETED_STUDENTS_KEY, JSON.stringify(cur));
    }
  } catch {}
};

export const DEFAULT_HABIT_PILLARS: HabitPillar[] = [
  {
    id: 'hab_sono',
    label: 'Sono de qualidade',
    target: '7h a 9h por noite',
    category: 'sono',
    active: true,
  },
  {
    id: 'hab_hidratacao',
    label: 'Hidratação diária',
    target: '2,5L+ de água',
    category: 'hidratacao',
    active: true,
  },
  {
    id: 'hab_vegetais',
    label: 'Vegetais e fibras',
    target: '3+ porções no dia',
    category: 'nutricao',
    active: true,
  },
  {
    id: 'hab_proteina',
    label: 'Meta de proteína',
    target: 'Distribuída nas refeições',
    category: 'nutricao',
    active: true,
  },
  {
    id: 'hab_movimento',
    label: 'Passos e mobilidade',
    target: '8.000+ passos ou 10 min',
    category: 'movimento',
    active: true,
  },
];

const createSeedHabitLogs = (isHighAdherence: boolean): DailyHabitEntry[] => {
  const entries: DailyHabitEntry[] = [];
  for (let offset = 6; offset >= 1; offset--) {
    const d = new Date(Date.now() - offset * 864e5).toISOString().slice(0, 10);
    const completedIds = isHighAdherence
      ? offset % 3 === 0
        ? ['hab_sono', 'hab_hidratacao', 'hab_vegetais', 'hab_proteina']
        : ['hab_sono', 'hab_hidratacao', 'hab_vegetais', 'hab_proteina', 'hab_movimento']
      : offset % 2 === 0
      ? ['hab_sono', 'hab_hidratacao', 'hab_proteina']
      : ['hab_hidratacao', 'hab_vegetais'];
    entries.push({
      d,
      completedIds,
      updatedAt: new Date(Date.now() - offset * 864e5).toISOString(),
    });
  }
  return entries;
};

const baseExercises: { n: string; g: MuscleGroup }[] = [
  // Pernas
  { n: 'Agachamento', g: 'Pernas' }, { n: 'Squat Low Bar', g: 'Pernas' }, { n: 'Squat High Bar', g: 'Pernas' },
  { n: 'Squat Safety Bar', g: 'Pernas' }, { n: 'Pause Squat', g: 'Pernas' }, { n: 'Pin Squat', g: 'Pernas' },
  { n: 'Box Squat', g: 'Pernas' }, { n: 'Tempo Squat', g: 'Pernas' }, { n: 'Agachamento Frontal', g: 'Pernas' },
  { n: 'Leg Press 45', g: 'Pernas' }, { n: 'Leg Press Horizontal', g: 'Pernas' }, { n: 'Cadeira Extensora', g: 'Pernas' },
  { n: 'Mesa Flexora', g: 'Pernas' }, { n: 'Cadeira Flexora', g: 'Pernas' }, { n: 'Flexor em Pé', g: 'Pernas' },
  { n: 'Afundo com Halteres', g: 'Pernas' }, { n: 'Afundo na Barra', g: 'Pernas' }, { n: 'Búlgaro com Halteres', g: 'Pernas' },
  { n: 'Stiff com Barra', g: 'Pernas' }, { n: 'Stiff com Halteres', g: 'Pernas' }, { n: 'RDL com Barra', g: 'Pernas' },
  { n: 'Elevação Pélvica Barra', g: 'Pernas' }, { n: 'Elevação Pélvica Máquina', g: 'Pernas' }, { n: 'Panturrilha em Pé', g: 'Pernas' },
  { n: 'Panturrilha Sentado', g: 'Pernas' }, { n: 'Panturrilha no Leg Press', g: 'Pernas' }, { n: 'Hack Machine', g: 'Pernas' },
  { n: 'Cadeira Adutora', g: 'Pernas' }, { n: 'Cadeira Abdutora', g: 'Pernas' }, { n: 'Sissy Squat', g: 'Pernas' },
  // Peito
  { n: 'Supino Reto Barra', g: 'Peito' }, { n: 'Supino Reto Halteres', g: 'Peito' }, { n: 'Supino Inclinado Barra', g: 'Peito' },
  { n: 'Supino Inclinado Halteres', g: 'Peito' }, { n: 'Supino Declinado', g: 'Peito' }, { n: 'Supino Pau-de-Carga', g: 'Peito' },
  { n: 'Crucifixo Reto', g: 'Peito' }, { n: 'Crucifixo Inclinado', g: 'Peito' }, { n: 'Crucifixo na Polia', g: 'Peito' },
  { n: 'Peck Deck', g: 'Peito' }, { n: 'Crossover Alto', g: 'Peito' }, { n: 'Crossover Médio', g: 'Peito' },
  { n: 'Crossover Baixo', g: 'Peito' }, { n: 'Flexão de Braço', g: 'Peito' }, { n: 'Flexão Declinada', g: 'Peito' },
  { n: 'Paralelas para Peito', g: 'Peito' }, { n: 'Pullover com Halter', g: 'Peito' }, { n: 'Chest Press Máquina', g: 'Peito' },
  // Costas
  { n: 'Levantamento Terra', g: 'Costas' }, { n: 'Deadlift Convencional', g: 'Costas' }, { n: 'Deadlift Sumô', g: 'Costas' },
  { n: 'Remada Curvada Barra', g: 'Costas' }, { n: 'Remada Curvada Pronada', g: 'Costas' }, { n: 'Remada Curvada Supinada', g: 'Costas' },
  { n: 'Remada Baixa Polia', g: 'Costas' }, { n: 'Remada Unilateral Halter', g: 'Costas' }, { n: 'Remada Cavalinho', g: 'Costas' },
  { n: 'Remada T-Bar', g: 'Costas' }, { n: 'Puxada Frontal Polia', g: 'Costas' }, { n: 'Puxada Triângulo', g: 'Costas' },
  { n: 'Puxada Pegada Aberta', g: 'Costas' }, { n: 'Barra Fixa Pronada', g: 'Costas' }, { n: 'Barra Fixa Supinada', g: 'Costas' },
  { n: 'Pulldown na Polia', g: 'Costas' }, { n: 'Remada Alta na Polia', g: 'Costas' }, { n: 'Extensão Lombar', g: 'Costas' },
  // Ombros
  { n: 'OHP / Press Militar', g: 'Ombros' }, { n: 'Desenvolvimento Militar', g: 'Ombros' }, { n: 'Push Press', g: 'Ombros' },
  { n: 'Desenvolvimento Sentado Barra', g: 'Ombros' }, { n: 'Z-Press', g: 'Ombros' }, { n: 'Pin Press (OHP)', g: 'Ombros' },
  { n: 'Desenvolvimento Halteres', g: 'Ombros' }, { n: 'Desenvolvimento Arnold', g: 'Ombros' }, { n: 'Desenvolvimento Máquina', g: 'Ombros' },
  { n: 'Elevação Lateral Halteres', g: 'Ombros' }, { n: 'Elevação Lateral Polia', g: 'Ombros' },
  { n: 'Elevação Lateral Inclinada', g: 'Ombros' }, { n: 'Elevação Frontal Barra', g: 'Ombros' }, { n: 'Elevação Frontal Halteres', g: 'Ombros' },
  { n: 'Crucifixo Inverso Halteres', g: 'Ombros' }, { n: 'Crucifixo Inverso Peck Deck', g: 'Ombros' }, { n: 'Face Pull', g: 'Ombros' },
  { n: 'Remada Alta Barra', g: 'Ombros' }, { n: 'Encolhimento com Barra', g: 'Ombros' }, { n: 'Encolhimento com Halteres', g: 'Ombros' },
  // Braços
  { n: 'Rosca Direta Barra', g: 'Braços' }, { n: 'Rosca Direta W', g: 'Braços' }, { n: 'Rosca Alternada Halteres', g: 'Braços' },
  { n: 'Rosca Scott Barra W', g: 'Braços' }, { n: 'Rosca Scott Unilateral', g: 'Braços' }, { n: 'Rosca Concentrada', g: 'Braços' },
  { n: 'Rosca Martelo Halteres', g: 'Braços' }, { n: 'Rosca Martelo Polia', g: 'Braços' }, { n: 'Rosca Inversa Barra', g: 'Braços' },
  { n: 'Tríceps Testa Barra W', g: 'Braços' }, { n: 'Tríceps Testa Halteres', g: 'Braços' }, { n: 'Tríceps Corda Polia', g: 'Braços' },
  { n: 'Tríceps Pulley Barra', g: 'Braços' }, { n: 'Tríceps Coice Halter', g: 'Braços' }, { n: 'Tríceps Francês Barra', g: 'Braços' },
  { n: 'Tríceps Coice Polia', g: 'Braços' }, { n: 'Mergulho no Banco', g: 'Braços' }, { n: 'Paralelas para Tríceps', g: 'Braços' },
  // Core
  { n: 'Prancha Isométrica', g: 'Core' }, { n: 'Prancha Lateral', g: 'Core' }, { n: 'Abdominal Supra Solo', g: 'Core' },
  { n: 'Abdominal Infra Elevação', g: 'Core' }, { n: 'Abdominal na Polia', g: 'Core' }, { n: 'Roda Abdominal', g: 'Core' },
  { n: 'Russian Twist com Peso', g: 'Core' }, { n: 'Abdominal Oblíquo', g: 'Core' }, { n: 'Elevação de Pernas na Barra', g: 'Core' },
  // Cardio
  { n: 'Corrida Esteira', g: 'Cardio' }, { n: 'Caminhada Inclinada', g: 'Cardio' }, { n: 'Bicicleta Ergométrica', g: 'Cardio' },
  { n: 'Bicicleta de Spinning', g: 'Cardio' }, { n: 'Elíptico', g: 'Cardio' }, { n: 'Remo Seco (Ergômetro)', g: 'Cardio' },
  { n: 'Corda Naval', g: 'Cardio' }, { n: 'Burpee', g: 'Cardio' }, { n: 'Stairmaster (Escada)', g: 'Cardio' }
];

export const DEFAULT_LIBRARY: ExerciseLibraryItem[] = (() => {
  const list: ExerciseLibraryItem[] = [];
  const modifiers = [
    'Unilateral', 'Na Polia', 'com Elástico', 'com Pausa', 'Drop-Set',
    'Excêntrico Lento', 'Amplitude Total', 'Pegada Supinada', 'Pegada Pronada',
    'Pegada Neutra', 'Alternado', 'Sentado', 'Em Pé', 'Deitado', 'Inclinado', 'Declinado',
    'Com Cabo', 'Na Máquina', 'No Smith', 'Livre'
  ];
  
  baseExercises.forEach((item) => {
    const std = getExerciseStandardDescription(item.n, { n: item.n, g: item.g });
    list.push({
      n: item.n,
      g: item.g,
      desc: `Postura: ${std.postura} Profundidade: ${std.profundidade} Trajetória: ${std.trajetoria}`,
      methodOptions: ['Tradicional', 'Top Set + Back-off', 'Cluster Set', 'Drop Set', 'Rest-Pause', 'Myo-Reps']
    });
    modifiers.forEach((mod, mIdx) => {
      list.push({
        n: `${item.n} (${mod} v${mIdx + 1})`,
        g: item.g,
        methodOptions: ['Tradicional', 'Drop Set', 'Cluster Set', 'Rest-Pause', 'Myo-Reps']
      });
    });
  });

  const divisionExercises: { n: string; g: MuscleGroup }[] = [
    { n: 'Agachamento c/ Faixa', g: 'Pernas' },
    { n: 'Agachamento Equipado', g: 'Pernas' },
    { n: 'Macaquinho Alças Baixas', g: 'Pernas' },
    { n: 'Supino c/ Camisa', g: 'Peito' },
    { n: 'Supino Camisa + Board', g: 'Peito' },
    { n: 'Terra Equipado', g: 'Costas' },
    { n: 'Deadlift Sumô Equipado', g: 'Costas' },
  ];
  divisionExercises.forEach((item) => {
    const std = getExerciseStandardDescription(item.n, { n: item.n, g: item.g });
    list.push({
      n: item.n,
      g: item.g,
      desc: `Postura: ${std.postura} Profundidade: ${std.profundidade} Trajetória: ${std.trajetoria}`,
      methodOptions: ['Tradicional', 'Top Set + Back-off', 'Pausa Isométrica', 'Wave Loading'],
    });
  });

  const mobilityExercises: ExerciseLibraryItem[] = [
    // Mobilidade · Séries / Repetições + Alongamento Dinâmico
    {
      n: 'Mobilidade de Tornozelo na Parede',
      g: 'Mobilidade',
      mobilityMode: 'reps',
      stretchType: 'dinamico',
      defaultRestSec: 30,
      defaultMethod: 'Tradicional',
      methodOptions: ['Tradicional', 'Tempo Controlado', 'Pausa Isométrica'],
    },
    {
      n: 'Mobilidade de Quadril 90/90',
      g: 'Mobilidade',
      mobilityMode: 'reps',
      stretchType: 'dinamico',
      defaultRestSec: 30,
      defaultMethod: 'Tempo Controlado',
      methodOptions: ['Tradicional', 'Tempo Controlado', 'Pausa Isométrica'],
    },
    {
      n: 'Rotação Torácica em 4 Apoios',
      g: 'Mobilidade',
      mobilityMode: 'reps',
      stretchType: 'dinamico',
      defaultRestSec: 30,
      defaultMethod: 'Tradicional',
      methodOptions: ['Tradicional', 'Tempo Controlado', 'Pausa Isométrica'],
    },
    {
      n: 'Gato-Camelo (Mobilidade Espinhal)',
      g: 'Mobilidade',
      mobilityMode: 'reps',
      stretchType: 'dinamico',
      defaultRestSec: 30,
      defaultMethod: 'Tempo Controlado',
      methodOptions: ['Tradicional', 'Tempo Controlado'],
    },
    {
      n: "World's Greatest Stretch (Mobilidade Global)",
      g: 'Mobilidade',
      mobilityMode: 'reps',
      stretchType: 'dinamico',
      defaultRestSec: 30,
      defaultMethod: 'Tradicional',
      methodOptions: ['Tradicional', 'Tempo Controlado', 'Bi-Set / Super-Set'],
    },
    {
      n: 'Dissociação de Ombro com Bastão',
      g: 'Mobilidade',
      mobilityMode: 'reps',
      stretchType: 'dinamico',
      defaultRestSec: 30,
      defaultMethod: 'Tradicional',
      methodOptions: ['Tradicional', 'Tempo Controlado'],
    },
    {
      n: 'Alongamento Dinâmico de Posterior (Leg Swing)',
      g: 'Mobilidade',
      mobilityMode: 'reps',
      stretchType: 'dinamico',
      defaultRestSec: 30,
      defaultMethod: 'Tradicional',
      methodOptions: ['Tradicional', 'Tempo Controlado'],
    },
    {
      n: 'Alongamento Dinâmico de Quadril (Inchworm)',
      g: 'Mobilidade',
      mobilityMode: 'reps',
      stretchType: 'dinamico',
      defaultRestSec: 30,
      defaultMethod: 'Tradicional',
      methodOptions: ['Tradicional', 'Tempo Controlado'],
    },
    {
      n: 'Alongamento Dinâmico de Ombros e Peitoral',
      g: 'Mobilidade',
      mobilityMode: 'reps',
      stretchType: 'dinamico',
      defaultRestSec: 30,
      defaultMethod: 'Tradicional',
      methodOptions: ['Tradicional', 'Tempo Controlado'],
    },
    // Mobilidade · Isometria + Alongamento Estático
    {
      n: 'Agachamento Profundo Isométrico (Pry Squat)',
      g: 'Mobilidade',
      mobilityMode: 'isometria',
      stretchType: 'dinamico',
      defaultRestSec: 30,
      defaultMethod: 'Pausa Isométrica',
      methodOptions: ['Tradicional', 'Pausa Isométrica', 'Tempo Controlado'],
    },
    {
      n: 'Alongamento Estático de Flexores de Quadril (Couch Stretch)',
      g: 'Mobilidade',
      mobilityMode: 'isometria',
      stretchType: 'estatico',
      defaultRestSec: 30,
      defaultMethod: 'Pausa Isométrica',
      methodOptions: ['Tradicional', 'Pausa Isométrica'],
    },
    {
      n: 'Alongamento Estático de Posterior',
      g: 'Mobilidade',
      mobilityMode: 'isometria',
      stretchType: 'estatico',
      defaultRestSec: 30,
      defaultMethod: 'Pausa Isométrica',
      methodOptions: ['Tradicional', 'Pausa Isométrica'],
    },
    {
      n: 'Alongamento Estático de Peitoral na Parede',
      g: 'Mobilidade',
      mobilityMode: 'isometria',
      stretchType: 'estatico',
      defaultRestSec: 30,
      defaultMethod: 'Pausa Isométrica',
      methodOptions: ['Tradicional', 'Pausa Isométrica'],
    },
    {
      n: 'Alongamento Estático de Piriforme / Glúteo',
      g: 'Mobilidade',
      mobilityMode: 'isometria',
      stretchType: 'estatico',
      defaultRestSec: 30,
      defaultMethod: 'Pausa Isométrica',
      methodOptions: ['Tradicional', 'Pausa Isométrica'],
    },
    {
      n: 'Alongamento Estático de Dorsal na Barra',
      g: 'Mobilidade',
      mobilityMode: 'isometria',
      stretchType: 'estatico',
      defaultRestSec: 30,
      defaultMethod: 'Pausa Isométrica',
      methodOptions: ['Tradicional', 'Pausa Isométrica'],
    },
  ];
  mobilityExercises.forEach((item) => {
    const std = getExerciseStandardDescription(item.n, { n: item.n, g: item.g });
    list.push({
      ...item,
      desc: `Postura: ${std.postura} Profundidade: ${std.profundidade} Trajetória: ${std.trajetoria}`,
    });
  });

  const rpgExercises: ExerciseLibraryItem[] = [
    {
      n: 'RPG · Postura Mestra Global no Solo',
      g: 'RPG',
      rpgChain: 'cadeia_mestra',
      rpgInjuryTarget: 'Lombalgia / Hiperlordose',
      rpgProtocolNote: 'Descompressão da coluna lombar e alinhamento tônico global antes de cargas pesadas.',
      mobilityMode: 'isometria',
      defaultRestSec: 60,
      defaultMethod: 'Pausa Isométrica',
      methodOptions: ['Pausa Isométrica', 'Tradicional', 'Tempo Controlado'],
    },
    {
      n: 'RPG · Reeducação Cervico-Escapular',
      g: 'RPG',
      rpgChain: 'cervical',
      rpgInjuryTarget: 'Cervicalgia / Cabeça Adiante',
      rpgProtocolNote: 'Ativação de flexores profundos do pescoço e alívio de tensão cervical alta.',
      mobilityMode: 'isometria',
      defaultRestSec: 45,
      defaultMethod: 'Pausa Isométrica',
      methodOptions: ['Pausa Isométrica', 'Tradicional'],
    },
    {
      n: 'RPG · Descompressão Lombopélvica',
      g: 'RPG',
      rpgChain: 'lombopelvica',
      rpgInjuryTarget: 'Lombalgia Crônica / Hérnia Discal',
      rpgProtocolNote: 'Respiração diafragmática com retroversão pélvica controlada para descompressão de L4-S1.',
      mobilityMode: 'isometria',
      defaultRestSec: 60,
      defaultMethod: 'Pausa Isométrica',
      methodOptions: ['Pausa Isométrica', 'Tradicional'],
    },
    {
      n: 'RPG · Alinhamento de Cadeia Anterior',
      g: 'RPG',
      rpgChain: 'cadeia_anterior',
      rpgInjuryTarget: 'Retração Peitoral / Dor Torácica',
      rpgProtocolNote: 'Abertura da cadeia anterior e alongamento de pectoral e psoas com sustentação isométrica.',
      mobilityMode: 'isometria',
      defaultRestSec: 45,
      defaultMethod: 'Pausa Isométrica',
      methodOptions: ['Pausa Isométrica', 'Tradicional'],
    },
    {
      n: 'RPG · Postura em Pé contra a Parede',
      g: 'RPG',
      rpgChain: 'cadeia_posterior',
      rpgInjuryTarget: 'Má Postura / Cifose Torácica',
      rpgProtocolNote: 'Alinhamento parietal de occipital, dorsal e sacro com auto-crescimento axial.',
      mobilityMode: 'isometria',
      defaultRestSec: 60,
      defaultMethod: 'Pausa Isométrica',
      methodOptions: ['Pausa Isométrica', 'Tradicional'],
    },
    {
      n: 'RPG · Reabilitação de Joelho / Patelar',
      g: 'RPG',
      rpgChain: 'cadeia_posterior',
      rpgInjuryTarget: 'Tendinite Patelar / Condromalácia',
      rpgProtocolNote: 'Isometria controlada para recrutamento de vasto medial e descarga equilibrada patelar.',
      mobilityMode: 'isometria',
      defaultRestSec: 45,
      defaultMethod: 'Pausa Isométrica',
      methodOptions: ['Pausa Isométrica', 'Tradicional'],
    },
    {
      n: 'RPG · Reabilitação de Ombro / Manguito',
      g: 'RPG',
      rpgChain: 'cervical',
      rpgInjuryTarget: 'Impingement / Síndrome do Impacto',
      rpgProtocolNote: 'Estabilização escapular com rotação externa controlada para preservação do espaço subacromial.',
      mobilityMode: 'isometria',
      defaultRestSec: 45,
      defaultMethod: 'Pausa Isométrica',
      methodOptions: ['Pausa Isométrica', 'Tradicional'],
    },
  ];
  rpgExercises.forEach((item) => {
    const std = getExerciseStandardDescription(item.n, { n: item.n, g: item.g });
    list.push({
      ...item,
      desc: `Postura: ${std.postura} Profundidade: ${std.profundidade} Trajetória: ${std.trajetoria}`,
    });
  });

  return list;
})();

export const DEFAULT_TEMPLATES: WorkoutTemplate[] = [
  {
    id: 'tpl_pwr_base_4w',
    name: 'Powerlifting SBD · Base Ondulatória 4 Semanas',
    description:
      'Estrutura 3x/semana (A/B/C) com progressão ondulatória de %1RM, variações técnicas (Pause Squat / Tempo) e acessórios com Top Set + Back-off, Drop Set e Cluster.',
    modality: 'Powerlifting',
    division: 'raw_joelheira',
    phase: 'Acumulação',
    objective: 'b',
    weeksCount: 4,
    tags: ['Powerlifting', 'SBD', '4 Semanas', 'Acumulação'],
    createdAt: '2026-01-10',
    updatedAt: '2026-11-14',
    weeks: genWeeks(4, { Agachamento: 100, Supino: 80, Terra: 120 }),
  },
  {
    id: 'tpl_pwr_peaking_3w',
    name: 'Powerlifting Peaking & Taper · 3 Semanas',
    description:
      'Bloco de realização pré-campeonato com singles pesados (@ RPE 8.5–9.5), back-offs controlados e semana final de taper para supercompensação.',
    modality: 'Powerlifting',
    division: 'raw_joelheira',
    phase: 'Realização',
    objective: 'p',
    weeksCount: 3,
    tags: ['Powerlifting', 'Peaking', 'Competição', '3 Semanas'],
    createdAt: '2026-11-14',
    updatedAt: '2026-11-14',
    weeks: [
      {
        ph: 'Intensificação',
        p: 86,
        r: 8.5,
        tr: ['A', 'B', 'C'],
        division: 'raw_joelheira',
        notes: {
          A: 'Semana 1 Peaking: Top single firme em RPE 8 seguido de back-offs técnicos.',
          B: 'Terra pesado em singles limpos; preservar velocidade na saída do chão.',
          C: 'Supino com pausa oficial de competição (1s no peito).',
        },
        ex: [
          {
            d: 'A',
            n: 'Agachamento',
            sr: '1x2',
            p: 88,
            k: 0,
            r: 8.5,
            wu: 1,
            equip: 'raw_joelheira',
            method: 'Top Set + Back-off',
            methodDetail: '1 dupla pesada (RPE 8.5) + 3x3 Back-off com -10% da carga.',
          },
          {
            d: 'A',
            n: 'Supino Pausa (Competição)',
            sr: '4x3',
            p: 84,
            k: 0,
            r: 8,
            wu: 1,
            equip: 'raw_joelheira',
            method: 'Pausa Isométrica',
            methodDetail: 'Pausa limpa de 1s no esterno aguardando comando imaginário.',
          },
          {
            d: 'B',
            n: 'Terra',
            sr: '3x2',
            p: 86,
            k: 0,
            r: 8.5,
            wu: 1,
            equip: 'raw_joelheira',
            method: 'Tradicional',
          },
          {
            d: 'B',
            n: 'Remada Curvada Barra',
            sr: '3x8',
            p: 0,
            k: 65,
            r: 7.5,
            wu: 0,
            method: 'Tradicional',
          },
          {
            d: 'C',
            n: 'Agachamento',
            sr: '3x3',
            p: 76,
            k: 0,
            r: 7,
            wu: 1,
            equip: 'raw_joelheira',
            method: 'Tradicional',
          },
          {
            d: 'C',
            n: 'Supino',
            sr: '1x1',
            p: 90,
            k: 0,
            r: 8.5,
            wu: 1,
            equip: 'raw_joelheira',
            method: 'Top Set + Back-off',
            methodDetail: '1 single de comando oficial + 3x3 com -12%.',
          },
        ],
      },
      {
        ph: 'Realização',
        p: 92,
        r: 9,
        tr: ['A', 'B', 'C'],
        division: 'raw_joelheira',
        notes: {
          A: 'Semana de abertura/segundo pedido: singles em 92–95% com técnica impecável.',
          B: 'Último Terra pesado antes da semana de taper.',
          C: 'Supino em ritmo de plataforma.',
        },
        ex: [
          {
            d: 'A',
            n: 'Agachamento',
            sr: '2x1',
            p: 92,
            k: 0,
            r: 9,
            wu: 1,
            equip: 'raw_joelheira',
            method: 'Top Set + Back-off',
            methodDetail: '2 singles pesados (simulação de 2ª pedida) + 2x2 com -12%.',
          },
          {
            d: 'A',
            n: 'Supino Pausa (Competição)',
            sr: '3x2',
            p: 88,
            k: 0,
            r: 8.5,
            wu: 1,
            equip: 'raw_joelheira',
            method: 'Pausa Isométrica',
          },
          {
            d: 'B',
            n: 'Terra',
            sr: '2x1',
            p: 92,
            k: 0,
            r: 9,
            wu: 1,
            equip: 'raw_joelheira',
            method: 'Tradicional',
          },
          {
            d: 'C',
            n: 'Supino',
            sr: '2x1',
            p: 93,
            k: 0,
            r: 9,
            wu: 1,
            equip: 'raw_joelheira',
            method: 'Top Set + Back-off',
            methodDetail: '2 singles em ritmo de plataforma + 2x2 com -12%.',
          },
        ],
      },
      {
        ph: 'Deload',
        p: 65,
        r: 6,
        tr: ['A', 'B'],
        division: 'raw_joelheira',
        notes: {
          A: 'Taper final: manter padrão neural rápido, zero fadiga antes da pesagem.',
          B: 'Ativação leve 3–4 dias antes da competição.',
        },
        ex: [
          {
            d: 'A',
            n: 'Agachamento',
            sr: '3x2',
            p: 65,
            k: 0,
            r: 6,
            wu: 1,
            equip: 'raw_joelheira',
            method: 'Tradicional',
          },
          {
            d: 'A',
            n: 'Supino Pausa (Competição)',
            sr: '3x2',
            p: 65,
            k: 0,
            r: 6,
            wu: 1,
            equip: 'raw_joelheira',
            method: 'Pausa Isométrica',
          },
          {
            d: 'B',
            n: 'Terra',
            sr: '2x2',
            p: 62,
            k: 0,
            r: 5.5,
            wu: 1,
            equip: 'raw_joelheira',
            method: 'Tradicional',
          },
        ],
      },
    ],
  },
  {
    id: 'tpl_powerbuilding_abcd_4w',
    name: 'Powerbuilding Híbrido ABCD · 4 Semanas',
    description:
      'Combina levantamentos principais de força (%1RM + Top Set) com blocos de hipertrofia avançada (Drop Set, Rest-Pause e Myo-Reps) em 4 dias.',
    modality: 'Powerlifting',
    division: 'raw_joelheira',
    phase: 'Intensificação',
    objective: 'f',
    weeksCount: 4,
    tags: ['Powerbuilding', 'ABCD', 'Força + Hipertrofia'],
    createdAt: '2026-11-14',
    updatedAt: '2026-11-14',
    weeks: [0, 1, 2, 3].map((idx) => {
      const isDeload = idx === 3;
      const ph = isDeload ? 'Deload' : idx === 2 ? 'Intensificação' : 'Acumulação';
      const pct = isDeload ? 65 : 75 + idx * 4;
      const rpe = isDeload ? 6.5 : 8 + idx * 0.5;
      return {
        ph,
        p: pct,
        r: rpe,
        tr: ['A', 'B', 'C', 'D'],
        division: 'raw_joelheira',
        notes: {
          A: 'Dia de Agachamento pesado + hipertrofia de quadríceps.',
          B: 'Dia de Supino pesado + peitoral/ombros/tríceps.',
          C: 'Dia de Levantamento Terra + densidade dorsal e posterior.',
          D: 'Volume técnico de Supino + braços e deltoides.',
        },
        ex: [
          {
            d: 'A',
            n: 'Agachamento',
            sr: isDeload ? '3x4' : '4x4',
            p: pct,
            k: 0,
            r: rpe,
            wu: 1,
            equip: 'raw_joelheira',
            method: isDeload ? 'Tradicional' : 'Top Set + Back-off',
          },
          {
            d: 'A',
            n: 'Leg Press 45',
            sr: isDeload ? '2x10' : '3x10',
            p: 0,
            k: isDeload ? 120 : 180 + idx * 10,
            r: rpe,
            wu: 0,
            method: 'Tradicional',
          },
          {
            d: 'A',
            n: 'Cadeira Extensora',
            sr: isDeload ? '2x12' : '3x12',
            p: 0,
            k: isDeload ? 35 : 50,
            r: Math.min(9.5, rpe + 0.5),
            wu: 0,
            method: isDeload ? 'Tradicional' : 'Drop Set',
          },
          {
            d: 'B',
            n: 'Supino',
            sr: isDeload ? '3x4' : '4x5',
            p: pct,
            k: 0,
            r: rpe,
            wu: 1,
            equip: 'raw_joelheira',
            method: 'Tradicional',
          },
          {
            d: 'B',
            n: 'Supino Inclinado Halteres',
            sr: isDeload ? '2x10' : '3x10',
            p: 0,
            k: isDeload ? 20 : 28 + idx * 2,
            r: rpe,
            wu: 0,
            method: 'Tempo Controlado',
          },
          {
            d: 'B',
            n: 'Elevação Lateral Halteres',
            sr: isDeload ? '2x12' : '4x15',
            p: 0,
            k: isDeload ? 8 : 12,
            r: Math.min(9.5, rpe + 0.5),
            wu: 0,
            method: isDeload ? 'Tradicional' : 'Myo-Reps',
          },
          {
            d: 'C',
            n: 'Terra',
            sr: isDeload ? '3x3' : '4x3',
            p: pct,
            k: 0,
            r: rpe,
            wu: 1,
            equip: 'raw_joelheira',
            method: 'Tradicional',
          },
          {
            d: 'C',
            n: 'Puxada Frontal Polia',
            sr: isDeload ? '2x10' : '4x10',
            p: 0,
            k: isDeload ? 45 : 60 + idx * 2.5,
            r: rpe,
            wu: 0,
            method: isDeload ? 'Tradicional' : 'Rest-Pause',
          },
          {
            d: 'C',
            n: 'Mesa Flexora',
            sr: isDeload ? '2x12' : '3x12',
            p: 0,
            k: isDeload ? 30 : 45,
            r: rpe,
            wu: 0,
            method: 'Tradicional',
          },
          {
            d: 'D',
            n: 'Spotto Press',
            sr: isDeload ? '2x5' : '4x6',
            p: Math.max(60, pct - 8),
            k: 0,
            r: Math.max(6.5, rpe - 0.5),
            wu: 1,
            equip: 'raw_joelheira',
            method: 'Pausa Isométrica',
          },
          {
            d: 'D',
            n: 'Rosca Direta Barra',
            sr: '3x12',
            p: 0,
            k: isDeload ? 20 : 28,
            r: rpe,
            wu: 0,
            method: 'Bi-Set / Super-Set',
            methodPair: 'Tríceps Corda Polia',
          },
          {
            d: 'D',
            n: 'Tríceps Corda Polia',
            sr: '3x12',
            p: 0,
            k: isDeload ? 18 : 25,
            r: rpe,
            wu: 0,
            method: 'Bi-Set / Super-Set',
            methodPair: 'Rosca Direta Barra',
          },
        ],
      };
    }),
  },
  {
    id: 'tpl_hip_abc_4w',
    name: 'Hipertrofia Push / Pull / Legs (ABC) · 4 Semanas',
    description:
      'Divisão Push / Pull / Legs com técnicas de densidade metabólica (Drop Set, Rest-Pause, Myo-Reps e Bi-Set) e RPE progressivo.',
    modality: 'Hipertrofia',
    phase: 'Acumulação',
    objective: 'b',
    weeksCount: 4,
    tags: ['Hipertrofia', 'ABC', 'Push Pull Legs', 'Metodologias'],
    createdAt: '2026-01-10',
    updatedAt: '2026-11-14',
    weeks: [0, 1, 2, 3].map((idx) => {
      const isDeload = idx === 3;
      const ph = isDeload ? 'Deload' : idx === 2 ? 'Intensificação' : 'Acumulação';
      const basePct = isDeload ? 60 : 68 + idx * 4;
      const baseRpe = isDeload ? 6.5 : 7.5 + idx * 0.5;
      return {
        ph,
        p: basePct,
        r: baseRpe,
        tr: ['A', 'B', 'C'],
        notes: {
          A: isDeload ? 'Deload técnico: reduzir volume pela metade.' : 'Push: Peito, ombros e tríceps com tensão mecânica e controle.',
          B: 'Pull: Dorsais e bíceps com amplitude completa e controle excêntrico.',
          C: 'Legs: Quadríceps, posteriores e panturrilha sem encurtar amplitude.',
        },
        ex: [
          {
            d: 'A',
            n: 'Supino Inclinado Halteres',
            sr: isDeload ? '2x10' : '4x10',
            p: 0,
            k: isDeload ? 20 : 26 + idx * 2,
            r: baseRpe,
            wu: 1,
            method: 'Tradicional',
            progression: 'Ao bater 4×10 com RPE ≤ 8.5, aumente +2 kg por halter.',
          },
          {
            d: 'A',
            n: 'Crucifixo na Polia',
            sr: isDeload ? '2x12' : '3x12',
            p: 0,
            k: isDeload ? 12 : 16,
            r: baseRpe,
            wu: 0,
            method: isDeload ? 'Tradicional' : 'Rest-Pause',
            methodDetail: 'Última série até RPE 9, pausar 15s e completar +2 mini-séries.',
          },
          {
            d: 'A',
            n: 'Elevação Lateral Halteres',
            sr: isDeload ? '2x15' : '4x15',
            p: 0,
            k: isDeload ? 8 : 12,
            r: Math.min(9.5, baseRpe + 0.5),
            wu: 0,
            method: isDeload ? 'Tradicional' : 'Myo-Reps',
            methodDetail: 'Ativação 15 reps + 3 mini-blocos de 4 reps com 15s de pausa.',
          },
          {
            d: 'A',
            n: 'Tríceps Corda Polia',
            sr: isDeload ? '2x12' : '3x12',
            p: 0,
            k: isDeload ? 18 : 25,
            r: Math.min(9.5, baseRpe + 0.5),
            wu: 0,
            method: isDeload ? 'Tradicional' : 'Drop Set',
            methodDetail: 'Última série com 2 reduções de -20% na carga sem descanso.',
          },
          {
            d: 'B',
            n: 'Puxada Frontal Polia',
            sr: isDeload ? '2x10' : '4x10',
            p: 0,
            k: isDeload ? 45 : 60 + idx * 2.5,
            r: baseRpe,
            wu: 1,
            method: 'Tradicional',
          },
          {
            d: 'B',
            n: 'Remada Curvada Barra',
            sr: isDeload ? '2x10' : '4x10',
            p: 0,
            k: isDeload ? 45 : 65 + idx * 2.5,
            r: baseRpe,
            wu: 0,
            method: isDeload ? 'Tradicional' : 'Cluster Set',
            methodDetail: 'Blocos de 4+3+3 reps com 15s de pausa intra-série.',
          },
          {
            d: 'B',
            n: 'Rosca Direta Barra',
            sr: isDeload ? '2x12' : '3x12',
            p: 0,
            k: isDeload ? 18 : 25,
            r: Math.min(9.5, baseRpe + 0.5),
            wu: 0,
            method: 'Bi-Set / Super-Set',
            methodPair: 'Tríceps Corda Polia',
            methodDetail: 'Execução controlada sem balanço de tronco.',
          },
          {
            d: 'C',
            n: 'Leg Press 45',
            sr: isDeload ? '2x10' : '4x12',
            p: 0,
            k: isDeload ? 120 : 180 + idx * 10,
            r: baseRpe,
            wu: 1,
            method: 'Tradicional',
          },
          {
            d: 'C',
            n: 'Cadeira Extensora',
            sr: isDeload ? '2x12' : '3x12',
            p: 0,
            k: isDeload ? 35 : 50,
            r: Math.min(9.5, baseRpe + 0.5),
            wu: 0,
            method: isDeload ? 'Tradicional' : 'Drop Set',
            methodDetail: 'Última série com 2 drops de -20% até a falha técnica.',
          },
          {
            d: 'C',
            n: 'Mesa Flexora',
            sr: isDeload ? '2x12' : '3x12',
            p: 0,
            k: isDeload ? 30 : 45,
            r: baseRpe,
            wu: 0,
            method: 'Tempo Controlado',
            methodDetail: 'Descida controlada em 3s em todas as repetições.',
          },
        ],
      };
    }),
  },
  {
    id: 'tpl_hip_upper_lower_4w',
    name: 'Hipertrofia Upper / Lower 4x · 4 Semanas',
    description:
      'Frequência 2x/semana por grupamento muscular (Upper A, Lower A, Upper B, Lower B) equilibrando compostos e isoladores.',
    modality: 'Hipertrofia',
    phase: 'Intensificação',
    objective: 'b',
    weeksCount: 4,
    tags: ['Hipertrofia', 'Upper Lower', 'ABCD', '4 Semanas'],
    createdAt: '2026-11-14',
    updatedAt: '2026-11-14',
    weeks: [0, 1, 2, 3].map((idx) => {
      const isDeload = idx === 3;
      const ph = isDeload ? 'Deload' : idx === 2 ? 'Intensificação' : 'Acumulação';
      const rpe = isDeload ? 6.5 : 8 + idx * 0.5;
      return {
        ph,
        p: isDeload ? 62 : 72 + idx * 4,
        r: rpe,
        tr: ['A', 'B', 'C', 'D'],
        notes: {
          A: 'Upper A (Força/Tensão): compostos horizontais e verticais.',
          B: 'Lower A (Quadríceps + Posterior): foco em amplitude.',
          C: 'Upper B (Densidade): ângulos variados e isoladores.',
          D: 'Lower B (Posterior + Glúteo): cadeia posterior forte.',
        },
        ex: [
          {
            d: 'A',
            n: 'Supino Reto Barra',
            sr: isDeload ? '2x8' : '4x8',
            p: 0,
            k: isDeload ? 45 : 65 + idx * 2.5,
            r: rpe,
            wu: 1,
            method: 'Tradicional',
          },
          {
            d: 'A',
            n: 'Remada Baixa Polia',
            sr: isDeload ? '2x10' : '4x10',
            p: 0,
            k: isDeload ? 40 : 55 + idx * 2.5,
            r: rpe,
            wu: 0,
            method: 'Tradicional',
          },
          {
            d: 'A',
            n: 'Desenvolvimento Halteres',
            sr: isDeload ? '2x10' : '3x10',
            p: 0,
            k: isDeload ? 14 : 20,
            r: rpe,
            wu: 0,
            method: 'Tradicional',
          },
          {
            d: 'B',
            n: 'Hack Machine',
            sr: isDeload ? '2x10' : '4x10',
            p: 0,
            k: isDeload ? 80 : 120 + idx * 10,
            r: rpe,
            wu: 1,
            method: 'Tradicional',
          },
          {
            d: 'B',
            n: 'Mesa Flexora',
            sr: isDeload ? '2x12' : '3x12',
            p: 0,
            k: isDeload ? 30 : 45,
            r: rpe,
            wu: 0,
            method: 'Tempo Controlado',
          },
          {
            d: 'B',
            n: 'Panturrilha em Pé',
            sr: '4x15',
            p: 0,
            k: 40,
            r: rpe,
            wu: 0,
            method: 'Pausa Isométrica',
            methodDetail: 'Pausa de 2s no alongamento máximo embaixo.',
          },
          {
            d: 'C',
            n: 'Puxada Triângulo',
            sr: isDeload ? '2x10' : '4x10',
            p: 0,
            k: isDeload ? 45 : 60,
            r: rpe,
            wu: 1,
            method: isDeload ? 'Tradicional' : 'Rest-Pause',
          },
          {
            d: 'C',
            n: 'Supino Inclinado Halteres',
            sr: isDeload ? '2x10' : '3x10',
            p: 0,
            k: isDeload ? 18 : 26,
            r: rpe,
            wu: 0,
            method: 'Tradicional',
          },
          {
            d: 'C',
            n: 'Elevação Lateral Polia',
            sr: '4x15',
            p: 0,
            k: 10,
            r: Math.min(9.5, rpe + 0.5),
            wu: 0,
            method: isDeload ? 'Tradicional' : 'Drop Set',
          },
          {
            d: 'D',
            n: 'Stiff com Barra',
            sr: isDeload ? '2x8' : '4x8',
            p: 0,
            k: isDeload ? 50 : 75 + idx * 5,
            r: rpe,
            wu: 1,
            method: 'Tempo Controlado',
          },
          {
            d: 'D',
            n: 'Búlgaro com Halteres',
            sr: isDeload ? '2x10' : '3x10',
            p: 0,
            k: isDeload ? 12 : 16,
            r: rpe,
            wu: 0,
            method: 'Tradicional',
          },
          {
            d: 'D',
            n: 'Elevação Pélvica Máquina',
            sr: isDeload ? '2x10' : '3x12',
            p: 0,
            k: isDeload ? 70 : 100,
            r: rpe,
            wu: 0,
            method: 'Tradicional',
          },
        ],
      };
    }),
  },
  {
    id: 'tpl_fullbody_base_4w',
    name: 'Full Body Base & Técnica 3x · 4 Semanas',
    description:
      'Ideal para adaptação inicial, retorno aos treinos ou atletas de 3 sessões semanais com alta qualidade motora em padrões globais.',
    modality: 'Funcional',
    phase: 'Acumulação',
    objective: 'b',
    weeksCount: 4,
    tags: ['Full Body', 'Base', 'Iniciantes', '3x Semana'],
    createdAt: '2026-11-14',
    updatedAt: '2026-11-14',
    weeks: [0, 1, 2, 3].map((idx) => {
      const isDeload = idx === 3;
      const ph = isDeload ? 'Deload' : 'Acumulação';
      const rpe = isDeload ? 6 : 7 + idx * 0.5;
      return {
        ph,
        p: isDeload ? 60 : 65 + idx * 4,
        r: rpe,
        tr: ['A', 'B', 'C'],
        notes: {
          A: 'Full Body A: Agachamento, Empurrar Horizontal, Puxar Horizontal e Core.',
          B: 'Full Body B: Cadeia Posterior, Empurrar Vertical e Puxar Vertical.',
          C: 'Full Body C: Unilaterais, Peito Inclinado e Condicionamento.',
        },
        ex: [
          {
            d: 'A',
            n: 'Agachamento',
            sr: isDeload ? '2x6' : '3x8',
            p: isDeload ? 60 : 66 + idx * 3,
            k: 0,
            r: rpe,
            wu: 1,
            method: 'Tempo Controlado',
          },
          {
            d: 'A',
            n: 'Supino Reto Halteres',
            sr: '3x10',
            p: 0,
            k: isDeload ? 14 : 20,
            r: rpe,
            wu: 1,
            method: 'Tradicional',
          },
          {
            d: 'A',
            n: 'Remada Baixa Polia',
            sr: '3x12',
            p: 0,
            k: isDeload ? 35 : 45,
            r: rpe,
            wu: 0,
            method: 'Tradicional',
          },
          {
            d: 'A',
            n: 'Prancha Isométrica',
            sr: '3x40',
            p: 0,
            k: 0,
            r: 7,
            wu: 0,
            method: 'Pausa Isométrica',
          },
          {
            d: 'B',
            n: 'Stiff com Barra',
            sr: '3x10',
            p: 0,
            k: isDeload ? 40 : 55,
            r: rpe,
            wu: 1,
            method: 'Tradicional',
          },
          {
            d: 'B',
            n: 'Desenvolvimento Halteres',
            sr: '3x10',
            p: 0,
            k: isDeload ? 10 : 14,
            r: rpe,
            wu: 0,
            method: 'Tradicional',
          },
          {
            d: 'B',
            n: 'Puxada Frontal Polia',
            sr: '3x12',
            p: 0,
            k: isDeload ? 35 : 45,
            r: rpe,
            wu: 0,
            method: 'Tradicional',
          },
          {
            d: 'C',
            n: 'Afundo com Halteres',
            sr: '3x10',
            p: 0,
            k: isDeload ? 10 : 14,
            r: rpe,
            wu: 0,
            method: 'Tradicional',
          },
          {
            d: 'C',
            n: 'Supino Inclinado Halteres',
            sr: '3x12',
            p: 0,
            k: isDeload ? 12 : 18,
            r: rpe,
            wu: 0,
            method: 'Tradicional',
          },
          {
            d: 'C',
            n: 'Face Pull',
            sr: '3x15',
            p: 0,
            k: 15,
            r: 7.5,
            wu: 0,
            method: 'Tradicional',
          },
        ],
      };
    }),
  },
  {
    id: 'tpl_transicao_deload_2w',
    name: 'Transição & Deload Estruturado · 2 Semanas',
    description:
      'Bloco ideal para períodos de transição entre ciclos ou recuperação ativa pós-campeonato, mantendo padrão técnico com fadiga reduzida.',
    modality: 'Powerlifting',
    division: 'raw_joelheira',
    phase: 'Deload',
    objective: 'b',
    weeksCount: 2,
    tags: ['Transição', 'Deload', 'Recuperação'],
    createdAt: '2026-01-10',
    updatedAt: '2026-11-14',
    weeks: [0, 1].map((idx) => ({
      ph: 'Deload',
      p: idx === 0 ? 60 : 65,
      r: idx === 0 ? 6 : 6.5,
      tr: ['A', 'B'],
      division: 'raw_joelheira',
      notes: {
        A: 'Semana de transição: velocidade explosiva na concêntrica, zero falha.',
        B: 'Foco em mobilidade, estabilidade e ritmo técnico limpo.',
      },
      ex: [
        {
          d: 'A',
          n: 'Pause Squat',
          sr: '3x4',
          p: idx === 0 ? 60 : 65,
          k: 0,
          r: 6.5,
          wu: 1,
          equip: 'raw_joelheira',
          method: 'Pausa Isométrica',
          methodDetail: 'Pausa de 2s no fundo mantendo tensão de core.',
        },
        {
          d: 'A',
          n: 'Spotto Press',
          sr: '3x5',
          p: idx === 0 ? 62 : 66,
          k: 0,
          r: 6.5,
          wu: 1,
          equip: 'raw_joelheira',
          method: 'Pausa Isométrica',
          methodDetail: 'Pausa de 2s a 3cm do peito.',
        },
        {
          d: 'B',
          n: 'Paused Deadlift',
          sr: '3x3',
          p: idx === 0 ? 60 : 65,
          k: 0,
          r: 6.5,
          wu: 1,
          equip: 'raw_joelheira',
          method: 'Tempo Controlado',
          methodDetail: 'Pausa logo abaixo do joelho por 2 segundos.',
        },
        {
          d: 'B',
          n: 'Puxada Frontal Polia',
          sr: '3x10',
          p: 0,
          k: 45,
          r: 7,
          wu: 0,
          method: 'Tradicional',
        },
      ],
    })),
  },
];

const makeStudent = (
  name: string,
  mod: 'Powerlifting' | 'Hipertrofia' | 'Funcional' | 'Emagrecimento' | 'Crossfit',
  base: [number, number, number], // [Agachamento, Supino, Terra]
  gain: [number, number, number],
  user: string
): Student => {
  const logs: Student['logs'] = [];
  const now = new Date();
  const lifts = ['Agachamento', 'Supino', 'Terra'] as const;

  lifts.forEach((L, j) => {
    for (let i = 0; i < 60; i++) {
      const d = new Date(now.getTime() - (59 - i) * 7 * 864e5);
      const k = Math.round((base[j] + gain[j] * i + ((i * 7) % 5) - 2) / 2.5) * 2.5;
      const r = 3 + (i % 3);
      logs.push({ d: iso(d), l: L, k, r });
    }
  });

  const rm: Record<string, number> = {};
  lifts.forEach((L) => {
    rm[L] = Math.round(Math.max(...logs.filter((x) => x.l === L).map((x) => e1(x.k, x.r))));
  });

  const weeks = genWeeks(8, rm);
  const nowIso = iso(new Date());

  // Mark all starter weeks as published and populate realistic RPE logs for instant student experience
  weeks.forEach((w, idx) => {
    w.pub = new Date(Date.now() - Math.max(0, 4 - idx) * 864e5 * 7).toISOString();
    if (idx < 3) {
      w.ex.forEach((x, exIdx) => {
        const numSets = getExerciseSetsCount(x);
        x.dn = x.dn || {};
        x.rpe = x.rpe || {};
        for (let s = 0; s < numSets; s++) {
          x.dn[`s${s}`] = true;
          // Perceived RPE around prescribed RPE x.r +/- 0.5
          const variance = (s * 0.5) - (exIdx % 2 === 0 ? 0 : 0.5);
          const rpeVal = Math.min(10, Math.max(6.5, (x.r || 8) + variance));
          x.rpe[`s${s}`] = Math.round(rpeVal * 2) / 2;
        }
        x.ku = new Date(Date.now() - (3 - idx) * 864e5 * 7 + (exIdx % 3) * 864e5).toISOString().slice(0, 10);
      });
    }
  });

  // Generate sample bodyweight logs over the last 10 weeks
  const bwLogs: Student['bwLogs'] = [];
  const startBw = mod === 'Powerlifting' ? 82 : 65;
  for (let i = 0; i < 10; i++) {
    const d = new Date(now.getTime() - (9 - i) * 7 * 864e5);
    const varWeight = Math.round((startBw + i * 0.3 + (i % 2 === 0 ? 0.2 : -0.1)) * 10) / 10;
    bwLogs.push({ d: iso(d), bw: varWeight });
  }

  const currentBw = bwLogs[bwLogs.length - 1]?.bw || startBw;

  const rmTargets: Record<string, number> = {};
  lifts.forEach((L) => {
    rmTargets[L] = Math.round(((rm[L] || 80) * 1.1) / 2.5) * 2.5;
  });

  const isRagnar = name.includes('Ragnar');
  const lastWorkoutTime = isRagnar
    ? new Date(Date.now() - 2 * 3600 * 1000).toISOString()
    : new Date(Date.now() - 5 * 864e5).toISOString();
  const lastWorkoutDate = lastWorkoutTime.slice(0, 10);

  return {
    id: uid(),
    name,
    user,
    ph: hashPassword('1234'),
    photo: null,
    mod,
    ...(mod === 'Powerlifting' ? { division: 'raw_joelheira' as const } : {}),
    tags:
      mod === 'Powerlifting'
        ? ['Powerlifting', 'Força', 'Competidor']
        : ['Hipertrofia', 'Recomposição'],
    bw: currentBw,
    bwLogs,
    rm,
    rmTargets,
    rmGoals: {
      Agachamento: { target: rmTargets['Agachamento'] || 135, deadline: new Date(now.getFullYear(), now.getMonth() + 2, 0).toISOString().slice(0, 10), notes: 'Trabalho de estabilidade e base profunda' },
      Supino: { target: rmTargets['Supino'] || 90, deadline: new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10), notes: 'Pausa de 2s no peito' },
      Terra: { target: rmTargets['Terra'] || 155, deadline: new Date(now.getFullYear(), now.getMonth() + 3, 0).toISOString().slice(0, 10), notes: 'Reforço de lockout e pegada' },
    },
    weeks,
    logs,
    techniqueNotes: {
      Agachamento: 'Foco em profundidade abaixo da paralela e bracing abdominal forte.',
      Supino: 'Travar escápulas no banco, peito alto e leg drive firme.',
      Terra: 'Dorsais travadas antes de tirar a barra do chão; manter barra rente à canela.',
      'Tríceps corda': 'Cotovelos fixos ao lado do tronco e extensão completa no final.',
    },
    lastWorkoutTime,
    lastWorkoutDate,
    activityDates: isRagnar
      ? Array.from({ length: 7 }).map((_, idx) =>
          new Date(Date.now() - (6 - idx) * 864e5).toISOString().slice(0, 10)
        )
      : [lastWorkoutDate],
    badges: [],
    habitPillars: DEFAULT_HABIT_PILLARS.map((p) => ({ ...p })),
    habitLogs: createSeedHabitLogs(isRagnar),
    ps: nowIso,
    seen: nowIso,
    comps: [
      {
        id: uid(),
        n: 'Campeonato Estadual de Powerlifting',
        d: new Date(Date.now() + 45 * 864e5).toISOString().slice(0, 10),
        l: 'Ginásio Principal, Porto Alegre',
      },
    ],
    goals: [
      {
        id: uid(),
        title: mod === 'Powerlifting' ? 'Bater recorde de 1RM no supino até o fim do mês' : 'Atingir 75kg no Agachamento com técnica sólida',
        term: 'curto',
        type: '1rm',
        targetLift: mod === 'Powerlifting' ? 'Supino' : 'Agachamento',
        startVal: mod === 'Powerlifting' ? 80 : 65,
        currentVal: mod === 'Powerlifting' ? 82.5 : 70,
        targetVal: mod === 'Powerlifting' ? 90 : 75,
        unit: 'kg',
        deadline: new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10),
        createdAt: iso(new Date(now.getTime() - 14 * 864e5)),
        status: 'em_andamento',
        notes: mod === 'Powerlifting' ? 'Foco em pausa de 2s no peito e overshooting controlado na semana 4.' : 'Controle excêntrico de 3s para recrutamento de quadríceps.',
      },
      {
        id: uid(),
        title: mod === 'Powerlifting' ? 'Alcançar Total de 400kg no Powerlifting (SBD)' : 'Consolidar 68kg de peso corporal com qualidade',
        term: 'longo',
        type: mod === 'Powerlifting' ? 'outro' : 'peso_corporal',
        targetLift: undefined,
        startVal: mod === 'Powerlifting' ? 340 : 65,
        currentVal: mod === 'Powerlifting' ? 365 : 66.8,
        targetVal: mod === 'Powerlifting' ? 400 : 68,
        unit: 'kg',
        deadline: new Date(now.getTime() + 150 * 864e5).toISOString().slice(0, 10),
        createdAt: nowIso,
        status: 'em_andamento',
        notes: mod === 'Powerlifting' ? 'Preparação direcionada para o Campeonato Estadual do clã.' : 'Progressão contínua com superávit controlado.',
      },
    ],
    pay: {
      plan: 'Mensal',
      val: 250,
      due: new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10),
      start: nowIso,
      hist: [
        {
          id: uid(),
          d: new Date(Date.now() - 15 * 864e5).toISOString().slice(0, 10),
          v: 250,
          m: 'Pix',
        },
      ],
    },
  };
};

export const createSeedData = (includeDemoStudents = false): TeamStore => {
  const students = includeDemoStudents
    ? [
        makeStudent('Ragnar Lima', 'Powerlifting', [120, 80, 140], [1, 0.7, 1.2], 'ragnar'),
        makeStudent('Freya Santos', 'Hipertrofia', [70, 45, 80], [0.6, 0.3, 0.7], 'freya'),
      ]
    : [];

  return {
    name: 'Team John Consultorias',
    logo: null,
    students,
    pending: [],
    lib: DEFAULT_LIBRARY,
    templates: DEFAULT_TEMPLATES,
    pubm: 2,
  };
};

const DEFAULT_LIB_BY_NAME = new Map<string, ExerciseLibraryItem>(
  DEFAULT_LIBRARY.map((d) => [d.n, d])
);

const sameStringArray = (a?: string[], b?: string[]): boolean => {
  if (!a && !b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
};

export const getExerciseDocId = (name: string): string => {
  const clean = String(name || '').trim();
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const slug = clean
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return `ex_${slug || 'item'}_${(hash >>> 0).toString(36)}`;
};

const sanitizeExerciseForFirestore = (ex: ExerciseLibraryItem): Record<string, any> => {
  const n = String(ex.n || '').trim().slice(0, 100) || 'Exercício';
  const g = String(ex.g || 'Pernas').trim().slice(0, 50) || 'Pernas';
  const docId = getExerciseDocId(n);
  const raw: Record<string, any> = {
    ...ex,
    id: docId,
    n,
    g,
    updatedAt: new Date().toISOString(),
  };
  for (const key of Object.keys(raw)) {
    if (raw[key] === undefined) {
      delete raw[key];
    }
  }
  return raw;
};

const isUnmodifiedDefaultLibItem = (item: ExerciseLibraryItem): boolean => {
  const def = DEFAULT_LIB_BY_NAME.get(item.n);
  if (!def) return false;
  if (
    item.im ||
    item.v ||
    item.vf ||
    item.defaultMethodDetail ||
    (item.defaultMethod && item.defaultMethod !== def.defaultMethod) ||
    (item.mobilityMode && item.mobilityMode !== def.mobilityMode) ||
    (item.stretchType && item.stretchType !== def.stretchType) ||
    (typeof item.defaultRestSec === 'number' && item.defaultRestSec !== def.defaultRestSec) ||
    (item.rpgChain && item.rpgChain !== def.rpgChain) ||
    (item.rpgInjuryTarget || '') !== (def.rpgInjuryTarget || '') ||
    (item.rpgProtocolNote || '') !== (def.rpgProtocolNote || '')
  ) {
    return false;
  }
  if (item.g !== def.g) return false;
  if ((item.desc || '') !== (def.desc || '')) return false;
  return sameStringArray(item.methodOptions, def.methodOptions);
};

export const getCustomExerciseLibraryItems = (store: TeamStore): ExerciseLibraryItem[] =>
  (store.lib || []).filter((ex) => !isUnmodifiedDefaultLibItem(ex));

const DEFAULT_TEMPLATE_BY_ID = new Map<string, WorkoutTemplate>(
  DEFAULT_TEMPLATES.map((t) => [t.id, t])
);

const isUnmodifiedDefaultTemplate = (tpl: WorkoutTemplate): boolean => {
  const def = DEFAULT_TEMPLATE_BY_ID.get(tpl.id);
  if (!def) return false;
  return (
    tpl.name === def.name &&
    (tpl.description || '') === (def.description || '') &&
    tpl.modality === def.modality &&
    (tpl.division || '') === (def.division || '') &&
    tpl.phase === def.phase &&
    (tpl.objective || '') === (def.objective || '') &&
    tpl.weeksCount === def.weeksCount &&
    sameStringArray(tpl.tags, def.tags) &&
    JSON.stringify(tpl.weeks || []) === JSON.stringify(def.weeks || [])
  );
};

export const getCustomOrModifiedTemplates = (store: TeamStore): WorkoutTemplate[] =>
  (store.templates || []).filter((tpl) => Boolean(tpl && tpl.id) && !isUnmodifiedDefaultTemplate(tpl));

const sanitizeTemplateForFirestore = (tpl: WorkoutTemplate): Record<string, any> => {
  const id = String(tpl.id || `tpl_${uid()}`).trim().slice(0, 128) || `tpl_${uid()}`;
  const name = String(tpl.name || 'Estrutura de Treino').trim().slice(0, 120) || 'Estrutura de Treino';
  const cleanWeeks = Array.isArray(tpl.weeks) ? tpl.weeks : [];
  const raw: Record<string, any> = JSON.parse(
    JSON.stringify({
      ...tpl,
      id,
      name,
      weeks: cleanWeeks,
      weeksCount: cleanWeeks.length || tpl.weeksCount || 1,
      updatedAt: tpl.updatedAt || new Date().toISOString(),
    })
  );
  delete raw.templateSummaryOnly;
  return raw;
};

export const normalizeStudentUsername = (raw: unknown): string =>
  String(raw ?? '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();

export const normalizePersonName = (raw: unknown): string =>
  String(raw ?? '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();

export const scoreStudentRichness = (st: Partial<Student> | null | undefined): number => {
  if (!st) return -1;
  let score = st.rosterSummaryOnly ? 0 : 1_000_000;
  const logsCount = Array.isArray(st.logs) ? Math.min(st.logs.length, 5000) : 0;
  const weeksCount = Array.isArray(st.weeks) ? Math.min(st.weeks.length, 200) : 0;
  const pubWeeksCount = Array.isArray(st.weeks) ? st.weeks.filter((w) => w?.pub).length : 0;
  const payHistCount = Array.isArray(st.pay?.hist) ? Math.min(st.pay!.hist.length, 500) : 0;
  const notesCount = Array.isArray(st.athleteNotes) ? Math.min(st.athleteNotes.length, 100) : 0;
  const compsCount = Array.isArray(st.comps) ? Math.min(st.comps.length, 100) : 0;
  const schedCount =
    st.scheduledWorkouts && typeof st.scheduledWorkouts === 'object'
      ? Math.min(Object.keys(st.scheduledWorkouts).length, 400)
      : 0;
  score += logsCount * 100;
  score += pubWeeksCount * 20;
  score += compsCount * 12;
  score += weeksCount * 10;
  score += payHistCount * 8;
  score += schedCount * 5;
  score += notesCount * 4;
  if (st.anamnesis?.status) score += 6;
  if (st.dietPlan) score += 6;
  if (Array.isArray(st.tags) && st.tags.length > 0) score += 3;
  if (st.photo) score += 2;
  return score;
};

export const pickCanonicalStudent = (a: Student, b: Student): Student => {
  const scoreA = scoreStudentRichness(a);
  const scoreB = scoreStudentRichness(b);
  let winner = a;
  let loser = b;
  if (scoreB > scoreA) {
    winner = b;
    loser = a;
  } else if (scoreB === scoreA && (b.updatedAt || '') > (a.updatedAt || '')) {
    winner = b;
    loser = a;
  }
  const cleanUser = normalizeStudentUsername(winner.user) || normalizeStudentUsername(loser.user);
  const preserveComps =
    (!Array.isArray(winner.comps) || winner.comps.length === 0) &&
    Array.isArray(loser.comps) &&
    loser.comps.length > 0 &&
    (winner.updatedAt || '') <= (loser.updatedAt || '');
  const preservePs = !winner.ps && Boolean(loser.ps);
  if (cleanUser !== winner.user || (!winner.photo && loser.photo) || preserveComps || preservePs) {
    return {
      ...winner,
      user: cleanUser || winner.user,
      ...(!winner.photo && loser.photo ? { photo: loser.photo } : {}),
      ...(preserveComps ? { comps: loser.comps } : {}),
      ...(preservePs ? { ps: loser.ps } : {}),
    };
  }
  return winner;
};

export const dedupeStudentsList = (
  students: Student[]
): { students: Student[]; droppedIds: string[] } => {
  const byId = new Map<string, Student>();
  const idByUsername = new Map<string, string>();
  const idByFullName = new Map<string, string>();
  const droppedIds: string[] = [];

  const registerKeys = (st: Student) => {
    const u = normalizeStudentUsername(st.user);
    const n = normalizePersonName(st.name);
    if (u) idByUsername.set(u, st.id);
    if (n.length >= 3 && !st.allowDuplicateName) {
      idByFullName.set(n, st.id);
    }
  };

  const unregisterStudentKeys = (st: Student) => {
    const u = normalizeStudentUsername(st.user);
    const n = normalizePersonName(st.name);
    if (u && idByUsername.get(u) === st.id) idByUsername.delete(u);
    if (n && idByFullName.get(n) === st.id) idByFullName.delete(n);
  };

  for (const rawSt of students) {
    if (!rawSt || !rawSt.id) continue;
    const u = normalizeStudentUsername(rawSt.user);
    const n = normalizePersonName(rawSt.name);
    const st = u && rawSt.user !== u ? { ...rawSt, user: u } : rawSt;

    const existingSameId = byId.get(st.id);
    if (existingSameId) {
      const winner = pickCanonicalStudent(existingSameId, st);
      unregisterStudentKeys(existingSameId);
      byId.set(winner.id, winner);
      registerKeys(winner);
      continue;
    }

    const conflictByUserId = u ? idByUsername.get(u) : undefined;
    const conflictByNameId =
      !conflictByUserId && n.length >= 3 && !st.allowDuplicateName
        ? idByFullName.get(n)
        : undefined;
    const conflictId = conflictByUserId || conflictByNameId;

    if (conflictId && conflictId !== st.id) {
      const conflictSt = byId.get(conflictId);
      if (conflictSt && (conflictByUserId || !conflictSt.allowDuplicateName)) {
        const winner = pickCanonicalStudent(conflictSt, st);
        const loserId = winner.id === conflictSt.id ? st.id : conflictSt.id;
        droppedIds.push(loserId);
        unregisterStudentKeys(conflictSt);
        byId.delete(conflictId);
        byId.set(winner.id, winner);
        registerKeys(winner);
        continue;
      }
    }

    byId.set(st.id, st);
    registerKeys(st);
  }

  return { students: Array.from(byId.values()), droppedIds };
};

export const dedupePendingList = (
  pending: PendingStudent[],
  activeStudents: Student[] = []
): { pending: PendingStudent[]; droppedIds: string[] } => {
  const activeIds = new Set(activeStudents.map((s) => s?.id).filter(Boolean));
  const activeUsers = new Set(
    activeStudents.map((s) => normalizeStudentUsername(s?.user)).filter(Boolean)
  );
  const activeNames = new Set(
    activeStudents
      .filter((s) => !s?.allowDuplicateName)
      .map((s) => normalizePersonName(s?.name))
      .filter((n) => n.length >= 3)
  );
  const byKey = new Map<string, PendingStudent>();
  const droppedIds: string[] = [];

  for (const rawP of pending) {
    if (!rawP || !rawP.id) continue;
    const u = normalizeStudentUsername(rawP.user);
    const nKey = normalizePersonName(rawP.name);
    if (
      activeIds.has(rawP.id) ||
      (u && activeUsers.has(u)) ||
      (nKey.length >= 3 && activeNames.has(nKey))
    ) {
      droppedIds.push(rawP.id);
      continue;
    }
    const cleanP: PendingStudent =
      u && rawP.user !== u ? { ...rawP, user: u } : rawP;
    const dedupeKey = u ? `u:${u}` : nKey ? `n:${nKey}` : `id:${cleanP.id}`;
    const existingByUserOrName =
      byKey.get(dedupeKey) ||
      (nKey ? Array.from(byKey.values()).find((x) => normalizePersonName(x.name) === nKey) : undefined);

    if (existingByUserOrName) {
      const incomingNewer = (cleanP.createdAt || '') >= (existingByUserOrName.createdAt || '');
      if (incomingNewer) {
        if (existingByUserOrName.id !== cleanP.id) droppedIds.push(existingByUserOrName.id);
        Array.from(byKey.entries()).forEach(([k, v]) => {
          if (v.id === existingByUserOrName.id) byKey.delete(k);
        });
        byKey.set(dedupeKey, cleanP);
      } else {
        droppedIds.push(cleanP.id);
      }
      continue;
    }

    byKey.set(dedupeKey, cleanP);
  }

  return { pending: Array.from(byKey.values()), droppedIds };
};

export const normalizeStore = (raw: Partial<TeamStore> | null | undefined): TeamStore => {
  if (!raw || !Array.isArray(raw.students)) {
    return createSeedData();
  }

  const rawTemplates = Array.isArray(raw.templates) ? raw.templates : [];
  const removedTplSet = new Set(Array.isArray(raw.removedTemplateIds) ? raw.removedTemplateIds : []);
  const defaultById = new Map(DEFAULT_TEMPLATES.map((t) => [t.id, t]));

  // Upgrade untouched legacy built-in templates (2026-01-10) and append new built-in models
  const mergedTemplates: WorkoutTemplate[] = rawTemplates.map((tpl) => {
    const def = defaultById.get(tpl.id);
    if (def && (!tpl.updatedAt || tpl.updatedAt === '2026-01-10')) {
      return def;
    }
    return tpl;
  });
  const presentTplIds = new Set(mergedTemplates.map((t) => t.id));
  DEFAULT_TEMPLATES.forEach((def) => {
    if (!presentTplIds.has(def.id) && !removedTplSet.has(def.id)) {
      mergedTemplates.push(def);
      presentTplIds.add(def.id);
    }
  });

  const CURRENT_PUB_MIGRATION = 2;
  const needsPubReleaseMigration = typeof raw.pubm !== 'number' || raw.pubm < CURRENT_PUB_MIGRATION;

  const parsed: TeamStore = {
    name: raw.name || 'Team John Consultorias',
    logo: raw.logo ?? null,
    students: Array.isArray(raw.students) ? raw.students : [],
    pending: Array.isArray(raw.pending) ? raw.pending : [],
    lib: Array.isArray(raw.lib) ? [...raw.lib] : [],
    removedLibNames: Array.isArray(raw.removedLibNames) ? [...raw.removedLibNames] : [],
    templates: mergedTemplates.length > 0 ? mergedTemplates : [...DEFAULT_TEMPLATES],
    removedTemplateIds: Array.from(removedTplSet).filter((id) => !presentTplIds.has(id)),
    customFoods: Array.isArray(raw.customFoods) ? [...raw.customFoods] : [],
    favoriteDietTemplateIds: Array.isArray(raw.favoriteDietTemplateIds)
      ? [...raw.favoriteDietTemplateIds]
      : [],
    customDietTemplates: Array.isArray(raw.customDietTemplates) ? [...raw.customDietTemplates] : [],
    allowSelfRegistration: raw.allowSelfRegistration !== false,
    pubm: CURRENT_PUB_MIGRATION,
  };

  const removedSet = new Set(parsed.removedLibNames || []);

  // Hydrate library items with defaults & ensure missing built-in exercises (not explicitly removed) exist
  parsed.lib = parsed.lib.map((ex) => {
    const def = DEFAULT_LIB_BY_NAME.get(ex.n);
    if (!def) return ex;
    return {
      ...ex,
      ...(ex.desc ? {} : def.desc ? { desc: def.desc } : {}),
      ...(ex.methodOptions && ex.methodOptions.length > 0
        ? {}
        : def.methodOptions
        ? { methodOptions: def.methodOptions }
        : {}),
      ...(ex.defaultMethod
        ? {}
        : def.defaultMethod
        ? { defaultMethod: def.defaultMethod }
        : {}),
      ...(ex.mobilityMode
        ? {}
        : def.mobilityMode
        ? { mobilityMode: def.mobilityMode }
        : {}),
      ...(ex.stretchType
        ? {}
        : def.stretchType
        ? { stretchType: def.stretchType }
        : {}),
      ...(typeof ex.defaultRestSec === 'number'
        ? {}
        : typeof def.defaultRestSec === 'number'
        ? { defaultRestSec: def.defaultRestSec }
        : {}),
      ...(ex.rpgInjuryTarget
        ? {}
        : def.rpgInjuryTarget
        ? { rpgInjuryTarget: def.rpgInjuryTarget }
        : {}),
      ...(ex.rpgProtocolNote
        ? {}
        : def.rpgProtocolNote
        ? { rpgProtocolNote: def.rpgProtocolNote }
        : {}),
    };
  });

  const existingNames = new Set(parsed.lib.map((ex) => ex.n));
  DEFAULT_LIBRARY.forEach((defEx) => {
    if (!existingNames.has(defEx.n) && !removedSet.has(defEx.n)) {
      parsed.lib.push(defEx);
      existingNames.add(defEx.n);
    }
  });

  // Clean up removedLibNames to only contain names that are truly absent from parsed.lib
  parsed.removedLibNames = Array.from(removedSet).filter((name) => !existingNames.has(name));

  parsed.students.forEach((s) => {
    normalizeStudentRecord(s, needsPubReleaseMigration);
  });

  const { students: dedupedStudents } = dedupeStudentsList(parsed.students);
  const { pending: dedupedPending } = dedupePendingList(parsed.pending, dedupedStudents);
  parsed.students = dedupedStudents;
  parsed.pending = dedupedPending;

  return parsed;
};

const normalizeStudentRecord = (
  s: Student,
  needsPubReleaseMigration: boolean
): Student => {
  s.user = normalizeStudentUsername(s.user) || normalizePersonName(s.name).split(' ')[0] || 'atleta';
  s.ph = s.ph || hashPassword('1234');
  const stableBaseDate = s.ps || '2026-01-01';
  s.ps = stableBaseDate;
  const baseMs = Date.parse(`${stableBaseDate}T12:00:00.000Z`) || Date.UTC(2026, 0, 1);
  const baseDateObj = new Date(baseMs);
  s.weeks =
    Array.isArray(s.weeks) && s.weeks.length > 0
      ? s.weeks
      : genWeeks(4, s.rm || { Agachamento: 100, Supino: 70, Terra: 120 }, 0, s.division || 'raw_joelheira', true);
  s.weeks.forEach((w, wIdx) => {
    if (w.pub && !w.firstPublishedAt) {
      w.firstPublishedAt = w.pub;
    }
    if (!Array.isArray(w.activityLog)) {
      w.activityLog = [];
    }
    if (w.pub && !w.activityLog.some((entry) => entry.action === 'published')) {
      w.activityLog.unshift({
        id: `legacy_pub_${s.id}_${wIdx}`,
        action: 'published',
        timestamp: w.firstPublishedAt || w.pub,
        actorRole: 'c',
        label: 'Publicado pela primeira vez',
      });
    }
  });
  s.logs = Array.isArray(s.logs) ? s.logs : [];
  s.rm = s.rm || { Agachamento: 100, Supino: 70, Terra: 120 };
  s.comps = s.comps || [];
  s.bwLogs = s.bwLogs || [];
  s.goals = s.goals || [];
  if (!Array.isArray(s.tags)) {
    s.tags = [];
  }
  if (s.goals.length === 0) {
    const endOfMonth = new Date(Date.UTC(baseDateObj.getUTCFullYear(), baseDateObj.getUTCMonth() + 1, 0))
      .toISOString()
      .slice(0, 10);
    const isPwr = s.mod === 'Powerlifting';
    const liftName = isPwr ? 'Supino' : 'Agachamento';
    const currentRm = s.rm[liftName] || (isPwr ? 80 : 70);
    s.goals = [
      {
        id: `goal_short_${s.id}`,
        title: isPwr ? 'Bater recorde de 1RM no supino até o fim do mês' : `Superar 1RM no ${liftName} até o fim do mês`,
        term: 'curto',
        type: '1rm',
        targetLift: liftName,
        startVal: currentRm,
        currentVal: currentRm,
        targetVal: currentRm + 5,
        unit: 'kg',
        deadline: endOfMonth,
        createdAt: stableBaseDate,
        status: 'em_andamento',
        notes: isPwr ? 'Foco em pausa no peito de 2s e overshooting controlado na semana 4.' : 'Trabalho de aceleração e consistência técnica na base.',
      },
      {
        id: `goal_long_${s.id}`,
        title: isPwr ? 'Alcançar Total de 400kg no Powerlifting (SBD)' : 'Consolidar evolução e peso corporal estável',
        term: 'longo',
        type: isPwr ? 'outro' : 'peso_corporal',
        startVal: isPwr ? 340 : (s.bw || 65),
        currentVal: isPwr ? 365 : (s.bw || 65),
        targetVal: isPwr ? 400 : ((s.bw || 65) + 3),
        unit: 'kg',
        deadline: new Date(baseMs + 150 * 864e5).toISOString().slice(0, 10),
        createdAt: stableBaseDate,
        status: 'em_andamento',
        notes: isPwr ? 'Preparação direcionada para o Campeonato Estadual do clã.' : 'Foco em hipertrofia de membros inferiores e retenção de força.',
      },
    ];
  }
  if (s.bwLogs.length === 0 && s.bw) {
    s.bwLogs.push({ d: stableBaseDate, bw: s.bw });
  }

  s.rmTargets = s.rmTargets || {};
  s.rmGoals = s.rmGoals || {};
  const LIFTS_LIST = ['Agachamento', 'Supino', 'Terra'];
  const defaultGoalDeadline = new Date(baseMs + 60 * 864e5).toISOString().slice(0, 10);
  LIFTS_LIST.forEach((L) => {
    if (!s.rmTargets![L]) {
      const cur = s.rm[L] || (L === 'Agachamento' ? 100 : L === 'Supino' ? 70 : 120);
      s.rmTargets![L] = Math.round((cur * 1.1) / 2.5) * 2.5;
    }
    if (!s.rmGoals![L]) {
      s.rmGoals![L] = {
        target: s.rmTargets![L],
        deadline: defaultGoalDeadline,
        notes: 'Progresso focado em sobrecarga progressiva e técnica sólida',
      };
    }
  });

  if (!s.lastWorkoutTime && Array.isArray(s.logs) && s.logs.length > 0) {
    const workoutLogs = s.logs.filter((l) => l.kind !== 'diario' && l.l !== 'Diário de Bordo' && l.k > 0);
    if (workoutLogs.length > 0) {
      const latestLog = [...workoutLogs].sort((a, b) => (a.d > b.d ? -1 : 1))[0];
      s.lastWorkoutDate = latestLog.d;
      s.lastWorkoutTime = `${latestLog.d}T12:00:00.000Z`;
    }
  }
  s.pay = s.pay || {
    plan: 'Mensal',
    val: 200,
    due: stableBaseDate,
    start: stableBaseDate,
    hist: [],
  };

  if (!Array.isArray(s.activityDates)) {
    s.activityDates = s.lastWorkoutDate ? [s.lastWorkoutDate] : [];
  }
  s.badges = s.badges || [];
  if (!Array.isArray(s.habitPillars) || s.habitPillars.length === 0) {
    s.habitPillars = DEFAULT_HABIT_PILLARS.map((p) => ({ ...p }));
  }
  if (!Array.isArray(s.habitLogs)) {
    s.habitLogs = [];
  }

  if (!s.techniqueNotes) {
    s.techniqueNotes = {};
  }

  s.weeks.forEach((w) => {
    w.tr = w.tr || ['A', 'B', 'C'];
    w.ex = w.ex || [];
    if (w.pub === undefined) {
      w.pub = needsPubReleaseMigration
        ? w.firstPublishedAt || `${stableBaseDate}T12:00:00.000Z`
        : null;
    }
    w.ex.forEach((x) => {
      if (x.wu == null) x.wu = isPowerliftingExercise(x.n) ? 1 : 0;
    });
  });

  return s;
};

const UNSYNCED_FLAG_KEY = 'tj_local_unsynced_v1';
const UNSYNCED_STUDENTS_KEY = 'tj_local_unsynced_students_v1';
const DEFERRED_WORKOUT_STUDENTS_KEY = 'tj_deferred_workout_students_v1';
const UNSYNCED_LIB_KEY = 'tj_local_unsynced_lib_v1';
const UNSYNCED_TEMPLATES_KEY = 'tj_local_unsynced_templates_v1';
const LEGACY_CHAT_OUTBOX_KEY = 'tj_chat_outbox_v1';

// Clean up legacy chat storage keys once chat has been removed so stale outbox entries never linger
if (typeof window !== 'undefined') {
  try {
    localStorage.removeItem(LEGACY_CHAT_STORAGE_KEY);
    localStorage.removeItem(LEGACY_CHAT_OUTBOX_KEY);
  } catch {}
}
const REMOTE_SYNC_DEBOUNCE_MS = 2500; // Coalesces rapid prescription & workout load taps into 1 write
const IMMEDIATE_SYNC_COALESCE_MS = 1200; // Coalesces rapid back-to-back immediate edits into 1 write
const FOLLOWUP_FLUSH_DELAY_MS = 2500; // Prevents 250ms chained write storms during active editing
const HYDRATION_NEGATIVE_TTL_MS = 10 * 60 * 1000; // 10 min negative cache for missing/ghost student docs
const WRITE_LOOP_WINDOW_MS = 30 * 1000;
const WRITE_LOOP_MAX_OPS = 5;
const WRITE_LOOP_COOLDOWN_MS = 12 * 1000;
const INITIAL_QUOTA_COOLDOWN_MS = 15 * 60 * 1000;
const MAX_QUOTA_COOLDOWN_MS = 60 * 60 * 1000;
const QUOTA_BACKOFF_STORAGE_KEY = 'tj_firestore_quota_backoff_ms';
const QUOTA_TOAST_AT_KEY = 'tj_firestore_quota_last_toast_at';
const QUOTA_TOAST_MIN_INTERVAL_MS = 4 * 60 * 60 * 1000;
const FIRESTORE_BACKFILL_KEY = 'tj_firestore_backfill_v1';

const getUtf8ByteLength = (text: string): number => {
  try {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(text).length;
    }
  } catch {}
  return unescape(encodeURIComponent(text)).length;
};

const chunkItemsByUtf8Bytes = <T>(
  items: T[],
  maxBytes = 1_400_000,
  maxItems = 10
): T[][] => {
  if (!Array.isArray(items) || items.length === 0) return [];
  const batches: T[][] = [];
  let currentBatch: T[] = [];
  let currentBytes = 0;
  for (const item of items) {
    let itemBytes = 0;
    try {
      itemBytes = getUtf8ByteLength(JSON.stringify(item));
    } catch {
      itemBytes = 50_000;
    }
    if (
      currentBatch.length > 0 &&
      (currentBatch.length >= maxItems || currentBytes + itemBytes > maxBytes)
    ) {
      batches.push(currentBatch);
      currentBatch = [];
      currentBytes = 0;
    }
    currentBatch.push(item);
    currentBytes += itemBytes;
  }
  if (currentBatch.length > 0) {
    batches.push(currentBatch);
  }
  return batches;
};

export const requestPersistentBrowserStorage = async (): Promise<boolean> => {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
      return false;
    }
    const already =
      typeof navigator.storage.persisted === 'function'
        ? await navigator.storage.persisted()
        : false;
    if (already) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
};

const readPersistedQuotaBackoffMs = (): number => {
  try {
    const raw = localStorage.getItem(QUOTA_BACKOFF_STORAGE_KEY);
    const num = Number(raw);
    if (Number.isFinite(num) && num >= INITIAL_QUOTA_COOLDOWN_MS) {
      return Math.min(num, MAX_QUOTA_COOLDOWN_MS);
    }
  } catch {}
  return INITIAL_QUOTA_COOLDOWN_MS;
};

const writePersistedQuotaBackoffMs = (ms: number) => {
  try {
    localStorage.setItem(
      QUOTA_BACKOFF_STORAGE_KEY,
      String(Math.max(INITIAL_QUOTA_COOLDOWN_MS, Math.min(ms, MAX_QUOTA_COOLDOWN_MS)))
    );
  } catch {}
};

const clearPersistedQuotaBackoffMs = () => {
  try {
    localStorage.removeItem(QUOTA_BACKOFF_STORAGE_KEY);
  } catch {}
};

const getRemainingQuotaBlockMs = (): number => {
  try {
    const raw =
      localStorage.getItem(FIRESTORE_QUOTA_BLOCK_KEY) ||
      sessionStorage.getItem(FIRESTORE_QUOTA_BLOCK_KEY);
    const until = Number(raw);
    if (Number.isFinite(until) && until > Date.now()) {
      return until - Date.now();
    }
  } catch {}
  return 0;
};

const shouldShowQuotaToastNow = (): boolean => {
  if (quotaToastShown) return false;
  try {
    const raw = localStorage.getItem(QUOTA_TOAST_AT_KEY);
    const last = Number(raw);
    if (Number.isFinite(last) && Date.now() - last < QUOTA_TOAST_MIN_INTERVAL_MS) {
      quotaToastShown = true;
      return false;
    }
  } catch {}
  return true;
};

const markQuotaToastShownNow = () => {
  quotaToastShown = true;
  try {
    localStorage.setItem(QUOTA_TOAST_AT_KEY, String(Date.now()));
  } catch {}
};

const readFirestoreBackfillState = (): { studentIds: string[]; mainConfig: boolean } => {
  try {
    const raw = localStorage.getItem(FIRESTORE_BACKFILL_KEY);
    if (!raw) return { studentIds: [], mainConfig: false };
    const parsed = JSON.parse(raw);
    return {
      studentIds: Array.isArray(parsed?.studentIds)
        ? parsed.studentIds.filter((x: any) => typeof x === 'string' && x)
        : [],
      mainConfig: Boolean(parsed?.mainConfig),
    };
  } catch {
    return { studentIds: [], mainConfig: false };
  }
};

const recordFirestoreBackfill = (studentIds: string[], mainConfig: boolean) => {
  if (studentIds.length === 0 && !mainConfig) return;
  const cur = readFirestoreBackfillState();
  const nextIds = Array.from(new Set([...cur.studentIds, ...studentIds]));
  try {
    localStorage.setItem(
      FIRESTORE_BACKFILL_KEY,
      JSON.stringify({ studentIds: nextIds, mainConfig: cur.mainConfig || mainConfig })
    );
  } catch {}
};

const clearFirestoreBackfill = () => {
  try {
    localStorage.removeItem(FIRESTORE_BACKFILL_KEY);
  } catch {}
};

let quotaCooldownMs = readPersistedQuotaBackoffMs();
let quotaProbeTimer: number | null = null;
const SDK_WRITE_DEGRADED_COOLDOWN_MS = 60_000;
let sdkWriteDegradedUntil = 0;
let vercelKvPrimaryStorage: boolean | null = null;
let detectedPrimaryBackend: string | null = null;
let storageModeCheck: Promise<boolean> | null = null;

export const getDetectedPrimaryBackend = (): string | null => detectedPrimaryBackend;

const isVercelKvPrimaryStorage = (): Promise<boolean> => {
  if (vercelKvPrimaryStorage !== null) return Promise.resolve(vercelKvPrimaryStorage);
  if (storageModeCheck) return storageModeCheck;

  storageModeCheck = safeFetchApiJson<{ ok?: boolean; backend?: string }>('/api/status?action=storage')
    .then(({ ok, data }) => {
      if (ok && data?.ok) {
        detectedPrimaryBackend = data.backend || null;
        vercelKvPrimaryStorage =
          data.backend === 'turso' ||
          data.backend === 'supabase' ||
          data.backend === 'postgres' ||
          data.backend === 'vercel-kv';
        if (vercelKvPrimaryStorage) {
          clearQuotaStorageFlag();
          clearPersistedQuotaBackoffMs();
          quotaToastShown = false;
          updateSyncStatus({
            connectionSource: 'server-fallback',
            primaryBackend: data.backend,
          });
        } else if (data.backend) {
          updateSyncStatus({ primaryBackend: data.backend });
        }
      }
      return vercelKvPrimaryStorage === true;
    })
    .finally(() => {
      storageModeCheck = null;
    });

  return storageModeCheck;
};

void isVercelKvPrimaryStorage();

export type SyncStatusPhase = 'idle' | 'syncing' | 'synced' | 'offline' | 'quota';
export interface SyncStatus {
  phase: SyncStatusPhase;
  lastSyncedAt: string | null;
  hasPending: boolean;
  pendingCount: number;
  connectionSource?: 'firestore' | 'server-fallback' | 'local';
  primaryBackend?: string;
}

let latestAuthoritativeStore: TeamStore | null = null;
let lastPersistedStoreJson: string | null = null;
let lastSyncedRemoteJson: string | null = null;
let lastSyncedExpressMainJson: string | null = null;
let pendingRemoteStore: TeamStore | null = null;
let pendingMainConfigSync = false;
const pendingStudentMap = new Map<string, Student>();
const pendingDeletedStudentIds = new Set<string>();
const recentlyDeletedStudentIds = new Map<string, number>();
const pendingDeletedPendingIds = new Set<string>();
const recentlyProcessedPendingIds = new Map<string, number>();
const inFlightPendingAcceptIds = new Set<string>();
const inFlightPendingRegisterKeys = new Set<string>();
const pendingExerciseMap = new Map<string, ExerciseLibraryItem>();
const pendingDeletedExerciseIds = new Set<string>();
const pendingTemplateMap = new Map<string, WorkoutTemplate>();
const pendingDeletedTemplateIds = new Set<string>();
let lastRemoteMainStoreRaw: Partial<TeamStore> | null = null;
const remoteStudentDocsMap = new Map<string, Student>();
const remotePendingDocsMap = new Map<string, PendingStudent>();
const remoteExerciseDocsMap = new Map<string, ExerciseLibraryItem>();
const remoteTemplateDocsMap = new Map<string, WorkoutTemplate>();
const localPendingRegisterMap = new Map<string, PendingStudent>();
let remoteSyncTimer: number | null = null;
let retrySyncTimer: number | null = null;
let retrySyncAttempt = 0;
let remoteSyncInFlight = false;
let inFlightSyncPromise: Promise<boolean> | null = null;
let inFlightServerRefreshPromise: Promise<RefreshStoreResult> | null = null;
let idbSnapshotTimer: number | null = null;
let pendingHydratedFromLocal = false;
let immediateSyncRequested = false;
let storeMutationSeq = 0;
let activeFlushStartSeq = 0;
let followupFlushNeeded = false;
let followupFlushTimer: number | null = null;
let quotaToastShown = false;
let lastLifecycleFlushAt = 0;
const failedStudentHydrationAt = new Map<string, number>();
const lastConfirmedStudentWriteSig = new Map<string, string>();
const recentDocWriteTimestamps = new Map<string, number[]>();

const recordDocWriteAndCheckLoop = (docKey: string): boolean => {
  const now = Date.now();
  const prev = recentDocWriteTimestamps.get(docKey) || [];
  const filtered = prev.filter((ts) => now - ts < WRITE_LOOP_WINDOW_MS);
  filtered.push(now);
  recentDocWriteTimestamps.set(docKey, filtered);
  return filtered.length > WRITE_LOOP_MAX_OPS;
};

const isAnyDocInWriteLoopCooldown = (): boolean => {
  const now = Date.now();
  for (const [, stamps] of recentDocWriteTimestamps.entries()) {
    const recent = stamps.filter((ts) => now - ts < WRITE_LOOP_WINDOW_MS);
    if (recent.length >= WRITE_LOOP_MAX_OPS) return true;
  }
  return false;
};

const mainManifestSignatureWithoutTimestamps = (manifest: TeamStore): string => {
  try {
    const normalized = {
      ...manifest,
      students: Array.isArray(manifest.students)
        ? manifest.students.map((s) => {
            if (!s || typeof s !== 'object') return s;
            const { updatedAt: _u, ...rest } = s as any;
            return rest;
          })
        : [],
      templates: Array.isArray(manifest.templates)
        ? manifest.templates.map((t) => {
            if (!t || typeof t !== 'object') return t;
            const { updatedAt: _u, ...rest } = t as any;
            return rest;
          })
        : undefined,
    };
    return JSON.stringify(normalized);
  } catch {
    return JSON.stringify(manifest);
  }
};
let lastServerRefreshAt = 0;
let lastSnapshotSuccessAt = 0;
let activeFilterStudentId: string | null = null;
const AUTO_REFRESH_MIN_INTERVAL_MS = 20_000;
const RETRY_BACKOFF_MS = [15_000, 60_000];
const syncStatusListeners = new Set<(status: SyncStatus) => void>();
let currentSyncStatus: SyncStatus = {
  phase: typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'idle',
  lastSyncedAt: null,
  hasPending: false,
  pendingCount: 0,
  connectionSource: 'local',
};

const hasPendingStoreWork = (): boolean =>
  pendingStudentMap.size > 0 ||
  pendingExerciseMap.size > 0 ||
  pendingTemplateMap.size > 0 ||
  pendingMainConfigSync ||
  pendingDeletedStudentIds.size > 0 ||
  pendingDeletedPendingIds.size > 0 ||
  pendingDeletedExerciseIds.size > 0 ||
  pendingDeletedTemplateIds.size > 0 ||
  Boolean(pendingRemoteStore);

export const getPendingSyncCount = (): number => {
  const count =
    pendingStudentMap.size +
    pendingExerciseMap.size +
    pendingTemplateMap.size +
    (pendingMainConfigSync ? 1 : 0) +
    pendingDeletedStudentIds.size +
    pendingDeletedPendingIds.size +
    pendingDeletedExerciseIds.size +
    pendingDeletedTemplateIds.size;
  if (count > 0) return count;
  return pendingRemoteStore ? 1 : 0;
};

export const isLocalSyncBusy = (): boolean =>
  remoteSyncTimer !== null ||
  followupFlushTimer !== null ||
  Boolean(inFlightSyncPromise) ||
  remoteSyncInFlight;

const hasPendingSyncWork = (): boolean => getPendingSyncCount() > 0;

const updateSyncStatus = (patch: Partial<SyncStatus>) => {
  const pendingCount =
    typeof patch.pendingCount === 'number' ? patch.pendingCount : getPendingSyncCount();
  const hasPending =
    typeof patch.hasPending === 'boolean' ? patch.hasPending : pendingCount > 0;
  currentSyncStatus = {
    ...currentSyncStatus,
    ...patch,
    ...(detectedPrimaryBackend && !patch.primaryBackend ? { primaryBackend: detectedPrimaryBackend } : {}),
    pendingCount,
    hasPending,
  };
  syncStatusListeners.forEach((cb) => {
    try {
      cb(currentSyncStatus);
    } catch {}
  });
};

export const getSyncStatus = (): SyncStatus => currentSyncStatus;

export const subscribeToSyncStatus = (listener: (status: SyncStatus) => void) => {
  syncStatusListeners.add(listener);
  try {
    listener(currentSyncStatus);
  } catch {}
  return () => {
    syncStatusListeners.delete(listener);
  };
};

export const releaseAllStudentsWeeks = (
  store: TeamStore
): { updatedStore: TeamStore; releasedCount: number } => {
  const releaseIso = new Date().toISOString();
  let releasedCount = 0;
  const updatedStudents = store.students.map((s) => {
    let changed = false;
    const nextWeeks = s.weeks.map((w) => {
      if (!w.pub) {
        releasedCount++;
        changed = true;
        return { ...w, pub: releaseIso };
      }
      return w;
    });
    return changed ? { ...s, weeks: nextWeeks } : s;
  });
  return {
    updatedStore: releasedCount > 0 ? { ...store, students: updatedStudents, pubm: 2 } : store,
    releasedCount,
  };
};

export const isQuotaExceededError = (err: unknown): boolean => {
  if (!err) return false;
  const code = typeof err === 'object' && err !== null ? String((err as any).code || '') : '';
  const msg = err instanceof Error ? err.message : String(err);
  const combined = `${code} ${msg}`.toLowerCase();
  return (
    combined.includes('resource-exhausted') ||
    combined.includes('quota limit exceeded') ||
    combined.includes('quota exceeded')
  );
};

export const isConnectionError = (err: unknown): boolean => {
  if (!err) return false;
  const code = typeof err === 'object' && err !== null ? String((err as any).code || '') : '';
  const msg = err instanceof Error ? err.message : String(err);
  const combined = `${code} ${msg}`.toLowerCase();
  return (
    combined.includes('unavailable') ||
    combined.includes('offline') ||
    combined.includes('network') ||
    combined.includes('failed-precondition') ||
    combined.includes('deadline-exceeded')
  );
};

export const isRemoteSyncQuotaBlocked = (): boolean => {
  if (vercelKvPrimaryStorage === true) return false;
  return isQuotaStorageFlagActive();
};

export const clearQuotaCircuitBreaker = () => {
  quotaCooldownMs = INITIAL_QUOTA_COOLDOWN_MS;
  clearPersistedQuotaBackoffMs();
  if (quotaProbeTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(quotaProbeTimer);
    quotaProbeTimer = null;
  }
  clearQuotaStorageFlag();
  quotaToastShown = false;
  void ensureFirestoreNetwork();
};

export const getFirestoreBackfillPendingCount = (): { students: number; mainConfig: boolean; total: number } => {
  const state = readFirestoreBackfillState();
  const students = state.studentIds.length;
  const mainConfig = Boolean(state.mainConfig);
  return { students, mainConfig, total: students + (mainConfig ? 1 : 0) };
};

export const fetchServerQuotaUsage = async (): Promise<void> => {
  await safeFetchApiJson<{ ok?: boolean; quotaUsage?: ServerQuotaUsagePayload }>('/api/status?action=quota', undefined, 5000);
};

export const setQuotaSaverMode = (enabled: boolean): boolean => {
  setQuotaSaverModeFlag(enabled);
  if (typeof window === 'undefined') return enabled;
  if (enabled) {
    detachStoreSdkListeners(true);
    void pauseFirestoreNetwork();
    if (activeStoreListenerCallback) {
      startStoreRestFallbackPolling(activeStoreListenerCallback, activeFilterStudentId, { skipImmediate: true });
    }
    updateSyncStatus({
      connectionSource: 'server-fallback',
    });
  } else {
    if (!isRemoteSyncQuotaBlocked()) {
      void ensureFirestoreNetwork();
      if (activeStoreListenerCallback) {
        attachStoreListeners(storeSubToken, activeStoreListenerCallback, activeFilterStudentId);
      }
      if (hasPendingStoreWork()) {
        void flushPendingStoreSync();
      }
    }
  }
  return enabled;
};

export const retryFirestoreQuotaRecovery = async (): Promise<{ ok: boolean; reason?: 'offline' | 'quota' | 'error' }> => {
  const probe = await probeFirestoreRecovery();
  if (probe.ok) {
    quotaCooldownMs = INITIAL_QUOTA_COOLDOWN_MS;
    clearPersistedQuotaBackoffMs();
    quotaToastShown = false;
    const hasBackfill = requeueFirestoreBackfillIfNeeded();
    if (activeStoreListenerCallback && !isQuotaSaverModeEnabled()) {
      attachStoreListeners(storeSubToken, activeStoreListenerCallback, activeFilterStudentId);
    }
    if (hasPendingStoreWork() || hasBackfill) {
      void flushPendingStoreSync();
    }
    updateSyncStatus({
      phase: hasPendingSyncWork() ? 'syncing' : 'synced',
      connectionSource: isQuotaSaverModeEnabled() ? 'server-fallback' : 'firestore',
    });
  } else if (probe.reason === 'quota') {
    setQuotaStorageFlag(Math.max(quotaCooldownMs, INITIAL_QUOTA_COOLDOWN_MS));
  }
  return probe;
};

const requeueFirestoreBackfillIfNeeded = () => {
  const backfill = readFirestoreBackfillState();
  if (backfill.studentIds.length === 0 && !backfill.mainConfig) return false;
  const latest = getLatestStore();
  let queued = false;
  if (backfill.studentIds.length > 0) {
    const byId = new Map(latest.students.map((s) => [s.id, s]));
    backfill.studentIds.forEach((id) => {
      const st = byId.get(id);
      if (st && !pendingStudentMap.has(id)) {
        pendingStudentMap.set(id, st);
        queued = true;
      }
    });
  }
  if (backfill.mainConfig && !pendingMainConfigSync) {
    pendingMainConfigSync = true;
    pendingRemoteStore = latest;
    queued = true;
  }
  clearFirestoreBackfill();
  return queued;
};

const scheduleQuotaProbe = (delayMs: number) => {
  if (typeof window === 'undefined' || quotaProbeTimer !== null) return;
  const clampedDelay = Math.max(30_000, Math.min(delayMs, MAX_QUOTA_COOLDOWN_MS + 5000));
  quotaProbeTimer = window.setTimeout(() => {
    quotaProbeTimer = null;
    if (
      (typeof document !== 'undefined' && document.visibilityState === 'hidden') ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)
    ) {
      scheduleQuotaProbe(120_000);
      return;
    }
    void (async () => {
      // Single lightweight 1-doc connectivity probe before re-attaching collection listeners or flushing batches
      const probe = await probeFirestoreRecovery();
      if (probe.ok) {
        quotaCooldownMs = INITIAL_QUOTA_COOLDOWN_MS;
        clearPersistedQuotaBackoffMs();
        quotaToastShown = false;
        const hasBackfill = requeueFirestoreBackfillIfNeeded();
        if (activeStoreListenerCallback) {
          attachStoreListeners(storeSubToken, activeStoreListenerCallback, activeFilterStudentId);
        }
        if (hasPendingStoreWork() || hasBackfill) {
          void flushPendingStoreSync();
        }
      } else if (probe.reason === 'quota') {
        const nextDelay = Math.min(quotaCooldownMs * 2, MAX_QUOTA_COOLDOWN_MS);
        quotaCooldownMs = nextDelay;
        writePersistedQuotaBackoffMs(nextDelay);
        setQuotaStorageFlag(nextDelay);
        scheduleQuotaProbe(nextDelay + 2000);
      } else {
        scheduleQuotaProbe(5 * 60 * 1000);
      }
    })();
  }, clampedDelay);
};

const tripQuotaCircuitBreaker = () => {
  const alreadyBlocked = isQuotaStorageFlagActive();
  const activeCooldown = readPersistedQuotaBackoffMs();
  quotaCooldownMs = activeCooldown;
  if (!alreadyBlocked) {
    setQuotaStorageFlag(activeCooldown);
    const nextBackoff = Math.min(activeCooldown * 2, MAX_QUOTA_COOLDOWN_MS);
    quotaCooldownMs = nextBackoff;
    writePersistedQuotaBackoffMs(nextBackoff);
  }
  void pauseFirestoreNetwork();
  if (remoteSyncTimer !== null) {
    window.clearTimeout(remoteSyncTimer);
    remoteSyncTimer = null;
  }
  if (retrySyncTimer !== null) {
    window.clearTimeout(retrySyncTimer);
    retrySyncTimer = null;
  }
  pendingRemoteStore = null;

  // Keep REST polling active against Express/KV cloud relay while Firestore is resting
  if (activeStoreListenerCallback) {
    startStoreRestFallbackPolling(activeStoreListenerCallback, activeFilterStudentId, { skipImmediate: true });
  }

  // Schedule any pending student/coach saves immediately onto Express/KV cloud relay so nothing stays stuck locally
  if (hasPendingStoreWork() && !remoteSyncInFlight && !inFlightSyncPromise) {
    void flushPendingStoreSync();
  }

  updateSyncStatus({
    phase: hasPendingStoreWork() ? 'syncing' : 'synced',
    hasPending: hasPendingStoreWork(),
    connectionSource: 'server-fallback',
  });

  // Schedule a single deduplicated 1-doc probe (no collection storms!)
  scheduleQuotaProbe(Math.max(getRemainingQuotaBlockMs(), activeCooldown) + 2000);

  if (shouldShowQuotaToastNow()) {
    markQuotaToastShownNow();
    appToast(
      'Limite diário do Firebase atingido. O salvamento em nuvem pelo servidor continua funcionando normalmente para todos os alunos.',
      'info'
    );
  }
};

const resolveSummaryPhoto = (photo: unknown): string | null => {
  if (typeof photo !== 'string') return null;
  const trimmed = photo.trim();
  if (!trimmed) return null;
  if (!trimmed.startsWith('data:')) return trimmed.length <= 2000 ? trimmed : null;
  return trimmed.length <= 60_000 ? trimmed : null;
};

const buildSlimStudentSummaryForManifest = (st: Student): Student => ({
  id: st.id,
  name: st.name || 'Aluno',
  user: st.user || '',
  ph: st.ph || '',
  photo: resolveSummaryPhoto(st.photo),
  mod: st.mod || 'Powerlifting',
  ...(st.division ? { division: st.division } : {}),
  ...(Array.isArray(st.tags) && st.tags.length > 0 ? { tags: st.tags.slice(0, 10) } : {}),
  ...(Array.isArray(st.athleteNotes) && st.athleteNotes.length > 0
    ? { athleteNotes: st.athleteNotes.slice(0, 5) }
    : {}),
  bw: typeof st.bw === 'number' ? st.bw : 80,
  rm: st.rm && typeof st.rm === 'object' ? st.rm : { Agachamento: 0, Supino: 0, Terra: 0 },
  ...(st.rmTargets ? { rmTargets: st.rmTargets } : {}),
  ...(st.pay
    ? {
        pay: {
          ...st.pay,
          hist: Array.isArray(st.pay.hist) ? st.pay.hist.slice(-6) : [],
        },
      }
    : {}),
  ...(st.seen ? { seen: st.seen } : {}),
  ...(st.ps ? { ps: st.ps } : {}),
  ...(st.lastWorkoutDate ? { lastWorkoutDate: st.lastWorkoutDate } : {}),
  ...(st.lastWorkoutTime ? { lastWorkoutTime: st.lastWorkoutTime } : {}),
  ...(typeof st.mustChangePassword === 'boolean' ? { mustChangePassword: st.mustChangePassword } : {}),
  ...(st.tempPasswordPreview ? { tempPasswordPreview: st.tempPasswordPreview } : {}),
  ...(st.tempPasswordUpdatedAt ? { tempPasswordUpdatedAt: st.tempPasswordUpdatedAt } : {}),
  ...(st.passwordUpdatedAt ? { passwordUpdatedAt: st.passwordUpdatedAt } : {}),
  ...(st.passwordNote ? { passwordNote: st.passwordNote } : {}),
  ...(st.phone ? { phone: st.phone } : {}),
  ...(st.email ? { email: st.email } : {}),
  ...(st.accessToken ? { accessToken: st.accessToken } : {}),
  ...(typeof st.blocked === 'boolean' ? { blocked: st.blocked } : {}),
  ...(st.overdueMessage ? { overdueMessage: st.overdueMessage } : {}),
  ...(st.updatedAt ? { updatedAt: st.updatedAt } : {}),
  weeks: [],
  logs: [],
  rosterSummaryOnly: true,
});

const compactStoreForRemote = (store: TeamStore): TeamStore => {
  const libNames = new Set((store.lib || []).map((ex) => ex.n));
  const customOrModifiedLib = (store.lib || []).filter((ex) => !isUnmodifiedDefaultLibItem(ex));
  const removedBuiltIns = DEFAULT_LIBRARY.filter((def) => !libNames.has(def.n)).map((def) => def.n);
  const mergedRemoved = Array.from(
    new Set([...(store.removedLibNames || []).filter((n) => !libNames.has(n)), ...removedBuiltIns])
  );
  const students = (store.students || []).map(compactStudentForRemote);

  return {
    ...store,
    studentIds: Array.from(new Set(students.map((s) => s.id).filter(Boolean))),
    students,
    lib: customOrModifiedLib,
    removedLibNames: mergedRemoved,
  };
};

// Firestore enforces a strict 1 MiB per-document limit.
// team_config/main_store stores studentIds + slim roster summaries while full student records live in /students/{id}
// and full workout templates live in /workout_templates/{id}.
const compactMainStoreForFirestore = (store: TeamStore): TeamStore => {
  const compacted = compactStoreForRemote(store);
  const slimStudents = compacted.students.map(buildSlimStudentSummaryForManifest);
  const slimTemplates = Array.isArray(compacted.templates)
    ? compacted.templates.map((tpl) => ({
        id: tpl.id,
        name: tpl.name,
        modality: tpl.modality,
        phase: tpl.phase,
        weeksCount: Array.isArray(tpl.weeks) ? tpl.weeks.length : (tpl as any).weeksCount || 0,
        tags: tpl.tags,
        updatedAt: tpl.updatedAt,
        weeks: [],
        templateSummaryOnly: true,
      }))
    : undefined;
  const manifest: TeamStore = {
    ...compacted,
    studentIds: Array.from(new Set(compacted.students.map((s) => s.id).filter(Boolean))),
    students: slimStudents,
    ...(slimTemplates ? { templates: slimTemplates as any } : {}),
  };
  try {
    if (getUtf8ByteLength(JSON.stringify(manifest)) > 550_000) {
      manifest.students = slimStudents.map((s) => ({
        id: s.id,
        name: s.name,
        user: s.user,
        ph: s.ph,
        photo: s.photo && !s.photo.startsWith('data:') ? s.photo : null,
        mod: s.mod,
        bw: s.bw,
        rm: s.rm,
        ...(s.accessToken ? { accessToken: s.accessToken } : {}),
        ...(typeof s.blocked === 'boolean' ? { blocked: s.blocked } : {}),
        ...(typeof s.mustChangePassword === 'boolean' ? { mustChangePassword: s.mustChangePassword } : {}),
        weeks: [],
        logs: [],
        updatedAt: s.updatedAt,
        rosterSummaryOnly: true,
      }));
    }
    if (getUtf8ByteLength(JSON.stringify(manifest)) > 650_000 && Array.isArray(manifest.lib)) {
      // Base64 thumbnails remain safely inside /exercise_library/{id}, Express disk cache, and IndexedDB
      manifest.lib = manifest.lib.map((ex) => {
        if (ex && typeof ex.im === 'string' && ex.im.startsWith('data:image/')) {
          const { im: _droppedIm, ...rest } = ex;
          return rest;
        }
        return ex;
      });
    }
    if (getUtf8ByteLength(JSON.stringify(manifest)) > 780_000) {
      // Ultra-compact fallback so even 1000+ students stay comfortably under Firestore's 1 MiB ceiling
      manifest.students = slimStudents.map((s) => ({
        id: s.id,
        name: s.name,
        user: s.user,
        ph: s.ph,
        photo: s.photo && !s.photo.startsWith('data:') ? s.photo : null,
        mod: s.mod,
        rm: { Agachamento: 0, Supino: 0, Terra: 0 },
        weeks: [],
        logs: [],
        updatedAt: s.updatedAt,
        rosterSummaryOnly: true,
      })) as any;
    }
  } catch {}
  return manifest;
};

const STUDENT_PHOTO_CACHE_KEY = 'tj_student_photo_cache_v1';
const studentPhotoMemoryCache = new Map<string, string>();
let studentPhotoCacheHydrated = false;

const hydrateStudentPhotoCache = () => {
  if (studentPhotoCacheHydrated) return;
  studentPhotoCacheHydrated = true;
  try {
    const raw = localStorage.getItem(STUDENT_PHOTO_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      Object.entries(parsed).forEach(([id, val]) => {
        if (id && typeof val === 'string' && val.trim() && val.length <= 480_000) {
          studentPhotoMemoryCache.set(id, val);
        }
      });
    }
  } catch {}
};

const persistStudentPhotoCache = () => {
  try {
    const entries = Array.from(studentPhotoMemoryCache.entries());
    const obj: Record<string, string> = {};
    let totalChars = 0;
    // Keep cache compact inside localStorage (up to ~1.5 MB)
    for (let i = entries.length - 1; i >= 0; i--) {
      const [id, photo] = entries[i];
      if (totalChars + photo.length > 1_500_000) continue;
      obj[id] = photo;
      totalChars += photo.length;
    }
    localStorage.setItem(STUDENT_PHOTO_CACHE_KEY, JSON.stringify(obj));
  } catch {}
};

const rememberStudentPhoto = (studentId: string | undefined, photo: string | null | undefined) => {
  if (!studentId || typeof photo !== 'string') return;
  const trimmed = photo.trim();
  if (!trimmed || trimmed.length > 480_000) return;
  hydrateStudentPhotoCache();
  if (studentPhotoMemoryCache.get(studentId) === trimmed) return;
  studentPhotoMemoryCache.set(studentId, trimmed);
  persistStudentPhotoCache();
};

const getRememberedStudentPhoto = (studentId: string | undefined): string | null => {
  if (!studentId) return null;
  hydrateStudentPhotoCache();
  return studentPhotoMemoryCache.get(studentId) || null;
};

const STORAGE_BACKUP_KEY = 'tj_team_store_backup_v2';

const readUnsyncedStudentIds = (): Set<string> => {
  try {
    const raw = localStorage.getItem(UNSYNCED_STUDENTS_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
};

const writeUnsyncedStudentIds = (ids: Set<string>) => {
  try {
    if (ids.size === 0) {
      localStorage.removeItem(UNSYNCED_STUDENTS_KEY);
    } else {
      localStorage.setItem(UNSYNCED_STUDENTS_KEY, JSON.stringify(Array.from(ids)));
    }
  } catch {}
};

const readDeferredWorkoutStudentIds = (): Set<string> => {
  try {
    const raw = localStorage.getItem(DEFERRED_WORKOUT_STUDENTS_KEY);
    if (!raw) return new Set();
    const ids = JSON.parse(raw);
    return Array.isArray(ids) ? new Set(ids.filter((id) => typeof id === 'string')) : new Set();
  } catch {
    return new Set();
  }
};

const writeDeferredWorkoutStudentIds = (ids: Set<string>) => {
  try {
    if (ids.size === 0) {
      localStorage.removeItem(DEFERRED_WORKOUT_STUDENTS_KEY);
    } else {
      localStorage.setItem(DEFERRED_WORKOUT_STUDENTS_KEY, JSON.stringify(Array.from(ids)));
    }
  } catch {}
};

const clearDeferredWorkoutStudentIds = (studentIds: string[]) => {
  const deferredIds = readDeferredWorkoutStudentIds();
  let changed = false;
  studentIds.forEach((id) => {
    changed = deferredIds.delete(id) || changed;
  });
  if (changed) {
    writeDeferredWorkoutStudentIds(deferredIds);
  }
};

interface UnsyncedLibState {
  dirtyNames: string[];
  deletedNames: string[];
}

const readUnsyncedLibState = (): UnsyncedLibState => {
  try {
    const raw = localStorage.getItem(UNSYNCED_LIB_KEY);
    if (!raw) return { dirtyNames: [], deletedNames: [] };
    const parsed = JSON.parse(raw);
    return {
      dirtyNames: Array.isArray(parsed?.dirtyNames)
        ? parsed.dirtyNames.filter((x: any) => typeof x === 'string' && x.trim())
        : [],
      deletedNames: Array.isArray(parsed?.deletedNames)
        ? parsed.deletedNames.filter((x: any) => typeof x === 'string' && x.trim())
        : [],
    };
  } catch {
    return { dirtyNames: [], deletedNames: [] };
  }
};

const writeUnsyncedLibState = (state: UnsyncedLibState) => {
  try {
    const dirtyNames = Array.from(new Set(state.dirtyNames.filter(Boolean)));
    const deletedNames = Array.from(new Set(state.deletedNames.filter(Boolean)));
    if (dirtyNames.length === 0 && deletedNames.length === 0) {
      localStorage.removeItem(UNSYNCED_LIB_KEY);
    } else {
      localStorage.setItem(UNSYNCED_LIB_KEY, JSON.stringify({ dirtyNames, deletedNames }));
    }
  } catch {}
};

interface UnsyncedTemplatesState {
  dirtyIds: string[];
  deletedIds: string[];
}

const readUnsyncedTemplatesState = (): UnsyncedTemplatesState => {
  try {
    const raw = localStorage.getItem(UNSYNCED_TEMPLATES_KEY);
    if (!raw) return { dirtyIds: [], deletedIds: [] };
    const parsed = JSON.parse(raw);
    return {
      dirtyIds: Array.isArray(parsed?.dirtyIds)
        ? parsed.dirtyIds.filter((x: any) => typeof x === 'string' && x.trim())
        : [],
      deletedIds: Array.isArray(parsed?.deletedIds)
        ? parsed.deletedIds.filter((x: any) => typeof x === 'string' && x.trim())
        : [],
    };
  } catch {
    return { dirtyIds: [], deletedIds: [] };
  }
};

const writeUnsyncedTemplatesState = (state: UnsyncedTemplatesState) => {
  try {
    const dirtyIds = Array.from(new Set(state.dirtyIds.filter(Boolean)));
    const deletedIds = Array.from(new Set(state.deletedIds.filter(Boolean)));
    if (dirtyIds.length === 0 && deletedIds.length === 0) {
      localStorage.removeItem(UNSYNCED_TEMPLATES_KEY);
    } else {
      localStorage.setItem(UNSYNCED_TEMPLATES_KEY, JSON.stringify({ dirtyIds, deletedIds }));
    }
  } catch {}
};

const studentSignatureWithoutTimestamp = (s: Student): string => {
  const { updatedAt: _omit, ...rest } = s;
  return JSON.stringify(rest);
};

const nonStudentConfigSignature = (store: TeamStore): string => {
  const compacted = compactStoreForRemote(store);
  return JSON.stringify({
    name: compacted.name,
    logo: compacted.logo,
    pending: compacted.pending,
    lib: compacted.lib,
    removedLibNames: compacted.removedLibNames,
    templates: compacted.templates,
    removedTemplateIds: compacted.removedTemplateIds,
    customFoods: compacted.customFoods,
    favoriteDietTemplateIds: compacted.favoriteDietTemplateIds,
    customDietTemplates: compacted.customDietTemplates,
    allowSelfRegistration: compacted.allowSelfRegistration !== false,
    pubm: compacted.pubm,
  });
};

export const recordWeekActivity = (
  week: WeekPeriod,
  action: WeekActivityLogAction,
  label: string,
  actorRole: 'c' | 'a' = 'c',
  timestampIso?: string
) => {
  const ts = timestampIso || new Date().toISOString();
  if (!Array.isArray(week.activityLog)) {
    week.activityLog = [];
  }

  if (action === 'published') {
    week.pub = week.pub || ts;
    if (!week.firstPublishedAt) {
      week.firstPublishedAt = week.pub;
    } else if (week.activityLog.some((e) => e.action === 'published')) {
      return; // Preserve original first publication log
    }
  } else if (action === 'delivered') {
    if (!week.firstDeliveredAt) {
      week.firstDeliveredAt = ts;
    }
    week.lastDeliveredAt = ts;
  } else if (action === 'edited') {
    const latestEdit = week.activityLog[0];
    if (latestEdit && latestEdit.action === 'edited') {
      const elapsed = Math.abs(Date.parse(ts) - Date.parse(latestEdit.timestamp));
      if (Number.isFinite(elapsed) && elapsed < 10_000 && latestEdit.label === label) {
        return;
      }
      week.lastEditedAt = ts;
      if (Number.isFinite(elapsed) && elapsed < 120_000) {
        latestEdit.timestamp = ts;
        latestEdit.label = label;
        return;
      }
    } else {
      week.lastEditedAt = ts;
    }
  }

  const entry: WeekActivityLogEntry = {
    id: `wlog_${uid()}`,
    action,
    timestamp: ts,
    actorRole,
    label,
  };
  week.activityLog = [entry, ...week.activityLog].slice(0, 25);
};

const STORE_IDB_NAME = 'tj_store_backup_idb_v1';
const STORE_IDB_STORE = 'snapshots';

const flushSnapshotToIndexedDBNow = (jsonStr: string) => {
  if (typeof indexedDB === 'undefined') return;
  try {
    const dbReq = indexedDB.open(STORE_IDB_NAME, 1);
    dbReq.onupgradeneeded = () => {
      const idb = dbReq.result;
      if (!idb.objectStoreNames.contains(STORE_IDB_STORE)) {
        idb.createObjectStore(STORE_IDB_STORE);
      }
    };
    dbReq.onsuccess = () => {
      const idb = dbReq.result;
      try {
        const tx = idb.transaction(STORE_IDB_STORE, 'readwrite');
        tx.oncomplete = () => {
          try {
            idb.close();
          } catch {}
        };
        tx.onerror = () => {
          try {
            idb.close();
          } catch {}
        };
        tx.onabort = () => {
          try {
            idb.close();
          } catch {}
        };
        tx.objectStore(STORE_IDB_STORE).put(jsonStr, 'latest');
      } catch {
        try {
          idb.close();
        } catch {}
      }
    };
  } catch {}
};

const saveSnapshotToIndexedDB = (jsonStr: string) => {
  if (typeof indexedDB === 'undefined') return;
  if (typeof window === 'undefined') {
    flushSnapshotToIndexedDBNow(jsonStr);
    return;
  }
  if (idbSnapshotTimer !== null) {
    window.clearTimeout(idbSnapshotTimer);
  }
  idbSnapshotTimer = window.setTimeout(() => {
    idbSnapshotTimer = null;
    flushSnapshotToIndexedDBNow(jsonStr);
  }, 400);
};

export const restoreIndexedDBBackupIfNeeded = async (): Promise<TeamStore | null> => {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const hasLocal = Boolean(localStorage.getItem(STORAGE_KEY));
    if (hasLocal) return null;
    return await new Promise((resolve) => {
      const req = indexedDB.open(STORE_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const idb = req.result;
        if (!idb.objectStoreNames.contains(STORE_IDB_STORE)) {
          idb.createObjectStore(STORE_IDB_STORE);
        }
      };
      req.onerror = () => resolve(null);
      req.onsuccess = () => {
        const idb = req.result;
        const closeDb = () => {
          try {
            idb.close();
          } catch {}
        };
        try {
          const tx = idb.transaction(STORE_IDB_STORE, 'readonly');
          tx.oncomplete = closeDb;
          tx.onerror = closeDb;
          tx.onabort = closeDb;
          const getReq = tx.objectStore(STORE_IDB_STORE).get('latest');
          getReq.onerror = () => resolve(null);
          getReq.onsuccess = () => {
            try {
              const raw = typeof getReq.result === 'string' ? getReq.result : null;
              if (!raw) return resolve(null);
              const parsed = normalizeStore(JSON.parse(raw));
              latestAuthoritativeStore = parsed;
              lastPersistedStoreJson = JSON.stringify(parsed);
              resolve(parsed);
            } catch {
              resolve(null);
            }
          };
        } catch {
          closeDb();
          resolve(null);
        }
      };
    });
  } catch {
    return null;
  }
};

export interface IndexedDbBackupSnapshotInfo {
  latestStore: TeamStore | null;
  latestSignificant: AutoBackupSnapshotRecord | null;
  keys: string[];
  totalBytes: number;
  hasIndexedDb: boolean;
}

export const readIndexedDBBackupSnapshot = async (): Promise<IndexedDbBackupSnapshotInfo> => {
  if (typeof indexedDB === 'undefined') {
    return {
      latestStore: null,
      latestSignificant: null,
      keys: [],
      totalBytes: 0,
      hasIndexedDb: false,
    };
  }
  try {
    return await new Promise((resolve) => {
      const req = indexedDB.open(STORE_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const idb = req.result;
        if (!idb.objectStoreNames.contains(STORE_IDB_STORE)) {
          idb.createObjectStore(STORE_IDB_STORE);
        }
      };
      req.onerror = () =>
        resolve({
          latestStore: null,
          latestSignificant: null,
          keys: [],
          totalBytes: 0,
          hasIndexedDb: false,
        });
      req.onsuccess = () => {
        const idb = req.result;
        const closeDb = () => {
          try {
            idb.close();
          } catch {}
        };
        try {
          const tx = idb.transaction(STORE_IDB_STORE, 'readonly');
          const os = tx.objectStore(STORE_IDB_STORE);
          let latestRaw: string | null = null;
          let sigRaw: string | null = null;
          let keys: string[] = [];

          const getKeysReq = os.getAllKeys();
          const getLatestReq = os.get('latest');
          const getSigReq = os.get('latest_significant');

          getKeysReq.onsuccess = () => {
            keys = Array.isArray(getKeysReq.result)
              ? getKeysReq.result.map((k) => String(k))
              : [];
          };
          getLatestReq.onsuccess = () => {
            latestRaw = typeof getLatestReq.result === 'string' ? getLatestReq.result : null;
          };
          getSigReq.onsuccess = () => {
            sigRaw = typeof getSigReq.result === 'string' ? getSigReq.result : null;
          };

          tx.oncomplete = () => {
            closeDb();
            let latestStore: TeamStore | null = null;
            let latestSignificant: AutoBackupSnapshotRecord | null = null;
            try {
              if (latestRaw) {
                const parsed = JSON.parse(latestRaw);
                if (parsed && Array.isArray(parsed.students)) {
                  latestStore = normalizeStore(parsed);
                }
              }
            } catch {}
            try {
              if (sigRaw) {
                const parsedSig = JSON.parse(sigRaw) as AutoBackupSnapshotRecord;
                if (parsedSig && parsedSig.store && Array.isArray(parsedSig.store.students)) {
                  latestSignificant = parsedSig;
                }
              }
            } catch {}
            const totalBytes =
              (latestRaw ? new Blob([latestRaw]).size : 0) +
              (sigRaw ? new Blob([sigRaw]).size : 0);
            resolve({
              latestStore,
              latestSignificant,
              keys,
              totalBytes,
              hasIndexedDb: true,
            });
          };

          const onFail = () => {
            closeDb();
            resolve({
              latestStore: null,
              latestSignificant: null,
              keys: [],
              totalBytes: 0,
              hasIndexedDb: true,
            });
          };
          tx.onerror = onFail;
          tx.onabort = onFail;
        } catch {
          closeDb();
          resolve({
            latestStore: null,
            latestSignificant: null,
            keys: [],
            totalBytes: 0,
            hasIndexedDb: true,
          });
        }
      };
    });
  } catch {
    return {
      latestStore: null,
      latestSignificant: null,
      keys: [],
      totalBytes: 0,
      hasIndexedDb: false,
    };
  }
};

export const writeIndexedDBBackupSnapshot = async (
  rawStore: Partial<TeamStore>,
  options?: { reason?: string; preserveToAppStore?: boolean }
): Promise<TeamStore> => {
  const normalized = normalizeStore(rawStore);
  const jsonStr = JSON.stringify(normalized);

  if (typeof indexedDB !== 'undefined') {
    await new Promise<void>((resolve) => {
      try {
        const req = indexedDB.open(STORE_IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const idb = req.result;
          if (!idb.objectStoreNames.contains(STORE_IDB_STORE)) {
            idb.createObjectStore(STORE_IDB_STORE);
          }
        };
        req.onerror = () => resolve();
        req.onsuccess = () => {
          const idb = req.result;
          const closeDb = () => {
            try {
              idb.close();
            } catch {}
          };
          try {
            const tx = idb.transaction(STORE_IDB_STORE, 'readwrite');
            tx.oncomplete = () => {
              closeDb();
              resolve();
            };
            tx.onerror = () => {
              closeDb();
              resolve();
            };
            tx.onabort = () => {
              closeDb();
              resolve();
            };
            tx.objectStore(STORE_IDB_STORE).put(jsonStr, 'latest');
          } catch {
            closeDb();
            resolve();
          }
        };
      } catch {
        resolve();
      }
    });
  }

  if (options?.preserveToAppStore !== false) {
    saveStore(normalized, { immediate: true });
    checkAndSaveSignificantStoreBackup(
      normalized,
      options?.reason || 'Restauração manual de backup do Firebase Storage'
    );
  }

  return normalized;
};

export const AUTO_BACKUP_SIGNIFICANT_KEY = 'tj_auto_backup_significant_v1';
export const AUTO_BACKUP_META_KEY = 'tj_auto_backup_meta_v1';
export const AUTO_BACKUP_HISTORY_KEY = 'tj_auto_backup_history_v1';

export interface AutoBackupSnapshotMetadata {
  id: string;
  timestamp: string;
  reason: string;
  studentCount: number;
  totalWeeks: number;
  publishedWeeks: number;
  totalLogs: number;
  summary: string;
}

export interface AutoBackupSnapshotRecord {
  version: 1;
  id: string;
  timestamp: string;
  reason: string;
  metadata: AutoBackupSnapshotMetadata;
  store: TeamStore;
}

interface StoreSummaryMetrics {
  studentCount: number;
  studentIds: string[];
  totalWeeks: number;
  publishedWeeks: number;
  totalLogs: number;
  dietPlansCount: number;
  libCount: number;
  customLibCount: number;
  templateCount: number;
}

const computeStoreSummaryMetrics = (store: TeamStore): StoreSummaryMetrics => {
  const students = store.students || [];
  let totalWeeks = 0;
  let publishedWeeks = 0;
  let totalLogs = 0;
  let dietPlansCount = 0;

  for (const s of students) {
    const weeks = s.weeks || [];
    totalWeeks += weeks.length;
    for (const w of weeks) {
      if (w.pub) publishedWeeks++;
    }
    totalLogs += (s.logs || []).length + (s.bwLogs || []).length;
    if (s.dietPlan && ((Array.isArray(s.dietPlan.meals) && s.dietPlan.meals.length > 0) || s.dietPlan.published)) {
      dietPlansCount++;
    }
  }

  return {
    studentCount: students.length,
    studentIds: students.map((s) => s.id).sort(),
    totalWeeks,
    publishedWeeks,
    totalLogs,
    dietPlansCount,
    libCount: (store.lib || []).length,
    customLibCount: getCustomExerciseLibraryItems(store).length,
    templateCount: (store.templates || []).length,
  };
};

let lastAutoBackupMetrics: StoreSummaryMetrics | null = null;
let lastAutoBackupTime = 0;

export const detectSignificantStoreChange = (
  prev: StoreSummaryMetrics | null,
  next: StoreSummaryMetrics
): string | null => {
  if (!prev) return 'Ponto inicial de segurança consolidado';
  if (prev.studentCount !== next.studentCount) {
    return next.studentCount > prev.studentCount
      ? `Novo aluno cadastrado (${next.studentCount} alunos)`
      : `Aluno removido (${next.studentCount} alunos restantes)`;
  }
  if (prev.studentIds.join(',') !== next.studentIds.join(',')) {
    return 'Cadastro de alunos modificado';
  }
  if (next.publishedWeeks !== prev.publishedWeeks) {
    return `Treinos entregues/publicados (${next.publishedWeeks} semana(s) ativas)`;
  }
  if (next.totalWeeks !== prev.totalWeeks) {
    return next.totalWeeks > prev.totalWeeks
      ? `Nova semana prescrita (${next.totalWeeks} semanas)`
      : `Semana de treino removida (${next.totalWeeks} semanas)`;
  }
  if (Math.abs(next.totalLogs - prev.totalLogs) >= 3) {
    return `Execuções de treino registradas (${next.totalLogs} logs)`;
  }
  if (next.dietPlansCount !== prev.dietPlansCount) {
    return 'Plano alimentar nutricional atualizado';
  }
  if (
    next.libCount !== prev.libCount ||
    next.customLibCount !== prev.customLibCount ||
    next.templateCount !== prev.templateCount
  ) {
    return 'Biblioteca de exercícios ou modelos alterada';
  }
  return null;
};

export const checkAndSaveSignificantStoreBackup = (
  store: TeamStore,
  explicitReason?: string
): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    const currentMetrics = computeStoreSummaryMetrics(store);
    const reason = explicitReason || detectSignificantStoreChange(lastAutoBackupMetrics, currentMetrics);
    if (!reason) {
      return false;
    }

    const now = Date.now();
    // Debounce non-explicit significant backups by 12 seconds
    if (!explicitReason && lastAutoBackupMetrics && now - lastAutoBackupTime < 12_000) {
      return false;
    }

    lastAutoBackupMetrics = currentMetrics;
    lastAutoBackupTime = now;

    const snapshotId = `ab_${now}`;
    const isoDate = new Date(now).toISOString();
    const summary = `${currentMetrics.studentCount} aluno(s) · ${currentMetrics.totalWeeks} semana(s) · ${currentMetrics.publishedWeeks} publicada(s)`;

    const meta: AutoBackupSnapshotMetadata = {
      id: snapshotId,
      timestamp: isoDate,
      reason,
      studentCount: currentMetrics.studentCount,
      totalWeeks: currentMetrics.totalWeeks,
      publishedWeeks: currentMetrics.publishedWeeks,
      totalLogs: currentMetrics.totalLogs,
      summary,
    };

    const record: AutoBackupSnapshotRecord = {
      version: 1,
      id: snapshotId,
      timestamp: isoDate,
      reason,
      metadata: meta,
      store,
    };

    const jsonStr = JSON.stringify(record);

    // 1. Primary fast localStorage slot
    try {
      localStorage.setItem(AUTO_BACKUP_SIGNIFICANT_KEY, jsonStr);
      localStorage.setItem(AUTO_BACKUP_META_KEY, JSON.stringify(meta));
    } catch (quotaErr) {
      try {
        localStorage.setItem(AUTO_BACKUP_META_KEY, JSON.stringify(meta));
      } catch {}
    }

    // 2. Rolling history in localStorage (last 5 metadata entries)
    try {
      const rawHist = localStorage.getItem(AUTO_BACKUP_HISTORY_KEY);
      const hist: AutoBackupSnapshotMetadata[] = rawHist ? JSON.parse(rawHist) : [];
      const updatedHist = [meta, ...hist.filter((h) => h.id !== snapshotId)].slice(0, 5);
      localStorage.setItem(AUTO_BACKUP_HISTORY_KEY, JSON.stringify(updatedHist));
    } catch {}

    // 3. Mirror to IndexedDB (virtually unlimited capacity)
    if (typeof indexedDB !== 'undefined') {
      try {
        const req = indexedDB.open(STORE_IDB_NAME, 1);
        req.onsuccess = () => {
          const idb = req.result;
          try {
            const tx = idb.transaction(STORE_IDB_STORE, 'readwrite');
            tx.oncomplete = () => {
              try {
                idb.close();
              } catch {}
            };
            tx.onerror = () => {
              try {
                idb.close();
              } catch {}
            };
            const os = tx.objectStore(STORE_IDB_STORE);
            os.put(jsonStr, 'latest_significant');
            os.put(jsonStr, `sig_${now}`);
          } catch {
            try {
              idb.close();
            } catch {}
          }
        };
      } catch {}
    }

    // 4. Background serverless backup replication
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      void saveServerBackup(store).then((result) => {
        if (!result.ok) console.warn('Falha ao replicar backup no servidor:', result.error);
      });
    }

    return true;
  } catch (err) {
    console.warn('Falha no backup automático significativo:', err);
    return false;
  }
};

export const getLatestSignificantAutoBackupMetadata = (): AutoBackupSnapshotMetadata | null => {
  try {
    const raw = localStorage.getItem(AUTO_BACKUP_META_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AutoBackupSnapshotMetadata;
  } catch {
    return null;
  }
};

export const getLatestSignificantAutoBackup = (): AutoBackupSnapshotRecord | null => {
  try {
    const raw = localStorage.getItem(AUTO_BACKUP_SIGNIFICANT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AutoBackupSnapshotRecord;
    if (parsed && parsed.store && Array.isArray(parsed.store.students)) {
      return parsed;
    }
  } catch {}
  return null;
};

export const restoreFromSignificantAutoBackup = (
  customBackup?: AutoBackupSnapshotRecord | null
): TeamStore | null => {
  const backup = customBackup || getLatestSignificantAutoBackup();
  if (!backup || !backup.store || !Array.isArray(backup.store.students)) {
    return null;
  }
  const norm = normalizeStore(backup.store);
  saveStore(norm, { immediate: true });
  return norm;
};

export const getSignificantAutoBackupHistory = (): AutoBackupSnapshotMetadata[] => {
  try {
    const raw = localStorage.getItem(AUTO_BACKUP_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const downloadSignificantAutoBackupJSON = (backupRecord?: AutoBackupSnapshotRecord | null) => {
  const target = backupRecord || getLatestSignificantAutoBackup();
  if (!target || !target.store) {
    appToast('Nenhum backup automático disponível para download.', 'info');
    return;
  }
  const dataStr = JSON.stringify(target, null, 2);
  const blob = new Blob([dataStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const dateStr = target.timestamp.replace(/[:.]/g, '-');
  const a = document.createElement('a');
  a.href = url;
  a.download = `backup_automatico_team_john_${dateStr}.json`;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

const persistLocalStoreSnapshot = (store: TeamStore, markMainUnsynced: boolean, unsyncedStudentIds?: string[]) => {
  latestAuthoritativeStore = store;
  // Always persist small dirty markers FIRST so quota pressure on large JSON never drops pending sync flags
  if (markMainUnsynced) {
    try {
      localStorage.setItem(UNSYNCED_FLAG_KEY, '1');
    } catch {}
  }
  if (unsyncedStudentIds && unsyncedStudentIds.length > 0) {
    try {
      const existing = readUnsyncedStudentIds();
      unsyncedStudentIds.forEach((id) => existing.add(id));
      writeUnsyncedStudentIds(existing);
    } catch {}
  }
  try {
    const jsonStr = JSON.stringify(store);
    if (jsonStr === lastPersistedStoreJson) {
      return;
    }
    lastPersistedStoreJson = jsonStr;
    try {
      localStorage.setItem(STORAGE_KEY, jsonStr);
    } catch (quotaErr) {
      // On PC/Notebook if 5MB localStorage limit is tight, drop secondary backup and retry primary key
      try {
        localStorage.removeItem(STORAGE_BACKUP_KEY);
        localStorage.setItem(STORAGE_KEY, jsonStr);
      } catch {
        console.error('localStorage quota exceeded for primary store; IndexedDB mirror active.', quotaErr);
      }
    }
    if (jsonStr.length <= 1_500_000) {
      try {
        localStorage.setItem(STORAGE_BACKUP_KEY, jsonStr);
      } catch {}
    }
    saveSnapshotToIndexedDB(jsonStr);
    checkAndSaveSignificantStoreBackup(store);
  } catch (e) {
    console.error('Failed saving store to localStorage/IndexedDB:', e);
  }
};

const hydratePendingSyncFromLocalStorage = (storeSnapshot: TeamStore) => {
  try {
    const unsyncedIds = readUnsyncedStudentIds();
    const legacyDeferredIds = readDeferredWorkoutStudentIds();
    if (legacyDeferredIds.size > 0) {
      legacyDeferredIds.forEach((id) => unsyncedIds.add(id));
      writeUnsyncedStudentIds(unsyncedIds);
      clearDeferredWorkoutStudentIds(Array.from(legacyDeferredIds));
    }
    if (unsyncedIds.size > 0) {
      let pruned = false;
      const validIds = new Set(storeSnapshot.students.map((s) => s.id));
      Array.from(unsyncedIds).forEach((id) => {
        if (!validIds.has(id) || pendingDeletedStudentIds.has(id) || recentlyDeletedStudentIds.has(id)) {
          unsyncedIds.delete(id);
          pruned = true;
          return;
        }
        if (!pendingStudentMap.has(id)) {
          const found = storeSnapshot.students.find((s) => s.id === id);
          if (found) {
            pendingStudentMap.set(id, found);
          }
        }
      });
      if (pruned) {
        writeUnsyncedStudentIds(unsyncedIds);
      }
    }
    if (localStorage.getItem(UNSYNCED_FLAG_KEY) === '1' && !pendingMainConfigSync) {
      pendingMainConfigSync = true;
      if (!pendingRemoteStore) {
        pendingRemoteStore = storeSnapshot;
      }
    }
    const unsyncedLib = readUnsyncedLibState();
    if (unsyncedLib.dirtyNames.length > 0 || unsyncedLib.deletedNames.length > 0) {
      const libByName = new Map((storeSnapshot.lib || []).map((ex) => [ex.n, ex]));
      unsyncedLib.dirtyNames.forEach((name) => {
        const ex = libByName.get(name);
        if (ex) {
          pendingExerciseMap.set(getExerciseDocId(ex.n), ex);
        }
      });
      unsyncedLib.deletedNames.forEach((name) => {
        if (!libByName.has(name)) {
          pendingDeletedExerciseIds.add(getExerciseDocId(name));
        }
      });
    }
    const unsyncedTemplates = readUnsyncedTemplatesState();
    if (unsyncedTemplates.dirtyIds.length > 0 || unsyncedTemplates.deletedIds.length > 0) {
      const tplById = new Map((storeSnapshot.templates || []).map((t) => [t.id, t]));
      unsyncedTemplates.dirtyIds.forEach((id) => {
        const tpl = tplById.get(id);
        if (tpl) {
          pendingTemplateMap.set(id, tpl);
        }
      });
      unsyncedTemplates.deletedIds.forEach((id) => {
        if (!tplById.has(id)) {
          pendingDeletedTemplateIds.add(id);
        }
      });
    }
    const hasPending = hasPendingStoreWork();
    if (hasPending) {
      updateSyncStatus({ hasPending: true });
    }
  } catch {}
  pendingHydratedFromLocal = true;
};

export const getLatestStore = (): TeamStore => {
  if (latestAuthoritativeStore) {
    if (!pendingHydratedFromLocal) {
      hydratePendingSyncFromLocalStorage(latestAuthoritativeStore);
    }
    return latestAuthoritativeStore;
  }
  return loadStore();
};

export const loadStore = (): TeamStore => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: Partial<TeamStore> = JSON.parse(raw);
      const norm = normalizeStore(parsed);
      latestAuthoritativeStore = norm;
      hydratePendingSyncFromLocalStorage(norm);
      void checkAndRunDailyAutoBackup(norm);
      if (!lastAutoBackupMetrics) {
        lastAutoBackupMetrics = computeStoreSummaryMetrics(norm);
      }
      return norm;
    }
  } catch (e) {
    console.error('Failed loading store from localStorage:', e);
  }
  try {
    const autoRec = getLatestSignificantAutoBackup();
    if (autoRec && autoRec.store && Array.isArray(autoRec.store.students) && autoRec.store.students.length > 0) {
      const norm = normalizeStore(autoRec.store);
      latestAuthoritativeStore = norm;
      hydratePendingSyncFromLocalStorage(norm);
      if (!lastAutoBackupMetrics) {
        lastAutoBackupMetrics = computeStoreSummaryMetrics(norm);
      }
      console.info('Store recuperada automaticamente a partir do backup seguro de alterações significativas.');
      return norm;
    }
  } catch (e) {}
  try {
    const rawBackup = localStorage.getItem(STORAGE_BACKUP_KEY);
    if (rawBackup) {
      const parsedBackup: Partial<TeamStore> = JSON.parse(rawBackup);
      const norm = normalizeStore(parsedBackup);
      latestAuthoritativeStore = norm;
      hydratePendingSyncFromLocalStorage(norm);
      return norm;
    }
  } catch (e) {}
  const seed = createSeedData();
  latestAuthoritativeStore = seed;
  hydratePendingSyncFromLocalStorage(seed);
  return seed;
};

const pruneExpiredDeletions = () => {
  const cutoff = Date.now() - 60000;
  recentlyDeletedStudentIds.forEach((ts, id) => {
    if (ts < cutoff) recentlyDeletedStudentIds.delete(id);
  });
  recentlyProcessedPendingIds.forEach((ts, id) => {
    if (ts < cutoff) recentlyProcessedPendingIds.delete(id);
  });
};

const buildMergedRemoteStore = (
  mainRaw: Partial<TeamStore> | null,
  studentDocs: Map<string, Student>,
  serverDeletedStudentIds?: Set<string>
): TeamStore => {
  pruneExpiredDeletions();
  const localCurrent = getLatestStore();
  const hasMainUnsynced = (() => {
    try {
      return localStorage.getItem(UNSYNCED_FLAG_KEY) === '1';
    } catch {
      return false;
    }
  })();
  const unsyncedStudentIds = readUnsyncedStudentIds();
  const deferredWorkoutStudentIds = readDeferredWorkoutStudentIds();
  const persistedDeletedIds = readPersistedDeletedStudentIds();
  const isStudentDeleted = (id: string) =>
    pendingDeletedStudentIds.has(id) ||
    recentlyDeletedStudentIds.has(id) ||
    persistedDeletedIds.has(id) ||
    Boolean(serverDeletedStudentIds?.has(id));

  // Base non-student config comes from server main_store unless local main config has unsynced edits
  const hasUsableMainRaw = Boolean(
    mainRaw &&
      typeof mainRaw === 'object' &&
      (Array.isArray(mainRaw.students) ||
        Array.isArray(mainRaw.studentIds) ||
        typeof mainRaw.name === 'string')
  );
  const baseSource: Partial<TeamStore> =
    hasMainUnsynced && pendingMainConfigSync
      ? localCurrent
      : hasUsableMainRaw
      ? mainRaw!
      : localCurrent;

  const baseNormalized = normalizeStore(baseSource);
  const localById = new Map(localCurrent.students.map((s) => [s.id, s]));
  const mergedStudentsMap = new Map<string, Student>();
  const idByUsername = new Map<string, string>();
  const idByFullName = new Map<string, string>();
  const seenUsernames = new Set<string>();

  const unregisterMergedKeys = (st: Student) => {
    const prevU = normalizeStudentUsername(st.user);
    const prevN = normalizePersonName(st.name);
    if (prevU && idByUsername.get(prevU) === st.id) {
      idByUsername.delete(prevU);
      seenUsernames.delete(prevU);
    }
    if (prevN && idByFullName.get(prevN) === st.id) {
      idByFullName.delete(prevN);
    }
  };

  const registerMergedKeys = (st: Student) => {
    const nextU = normalizeStudentUsername(st.user);
    const nextN = normalizePersonName(st.name);
    if (nextU) {
      idByUsername.set(nextU, st.id);
      seenUsernames.add(nextU);
    }
    if (nextN.length >= 3 && !st.allowDuplicateName) {
      idByFullName.set(nextN, st.id);
    }
  };

  const setMergedStudent = (rawSt: Student) => {
    if (!rawSt || !rawSt.id || isStudentDeleted(rawSt.id)) return;
    const u = normalizeStudentUsername(rawSt.user);
    const n = normalizePersonName(rawSt.name);
    const st = u && rawSt.user !== u ? { ...rawSt, user: u } : rawSt;

    // Resolve same-id overwrite first
    const existingById = mergedStudentsMap.get(st.id);
    if (existingById) {
      const winner = pickCanonicalStudent(existingById, st);
      unregisterMergedKeys(existingById);
      mergedStudentsMap.set(winner.id, winner);
      registerMergedKeys(winner);
      return;
    }

    // Resolve cross-id duplicate sharing normalized username or normalized full name
    const conflictByUserId = u ? idByUsername.get(u) : undefined;
    const conflictByNameId =
      !conflictByUserId && n.length >= 3 && !st.allowDuplicateName
        ? idByFullName.get(n)
        : undefined;
    const existingConflictId = conflictByUserId || conflictByNameId;

    if (existingConflictId && existingConflictId !== st.id) {
      const existingSt = mergedStudentsMap.get(existingConflictId);
      if (existingSt && (conflictByUserId || !existingSt.allowDuplicateName)) {
        const winner = pickCanonicalStudent(existingSt, st);
        const loserId = winner.id === existingSt.id ? st.id : existingSt.id;
        recentlyDeletedStudentIds.set(loserId, Date.now());
        if (winner.id === existingSt.id) {
          return;
        }
        unregisterMergedKeys(existingSt);
        mergedStudentsMap.delete(existingConflictId);
        mergedStudentsMap.set(winner.id, winner);
        registerMergedKeys(winner);
        return;
      }
    }

    mergedStudentsMap.set(st.id, st);
    registerMergedKeys(st);
  };

  // 1. Preserve all students from main_store (legacy or migrated)
  baseNormalized.students.forEach((s) => {
    setMergedStudent(s);
  });

  // 2. Overlay per-student isolated docs whenever full, newer, or replacing a slim manifest summary
  studentDocs.forEach((docStudent, id) => {
    if (isStudentDeleted(id)) return;
    const normalizedDoc = normalizeStudentRecord({ ...docStudent }, false);
    if (!normalizedDoc) return;
    if (!docStudent.rosterSummaryOnly && normalizedDoc.rosterSummaryOnly) {
      delete normalizedDoc.rosterSummaryOnly;
    }
    if (normalizedDoc.photo) {
      rememberStudentPhoto(id, normalizedDoc.photo);
    }
    const existing = mergedStudentsMap.get(id);
    if (!existing) {
      setMergedStudent(normalizedDoc);
      return;
    }
    const preservedDoc =
      !normalizedDoc.photo && existing.photo
        ? { ...normalizedDoc, photo: existing.photo }
        : normalizedDoc;
    if (existing.rosterSummaryOnly && !preservedDoc.rosterSummaryOnly) {
      setMergedStudent(preservedDoc);
      return;
    }
    if (!existing.rosterSummaryOnly && preservedDoc.rosterSummaryOnly) {
      return;
    }
    const docTs = preservedDoc.updatedAt || '';
    const existingTs = existing.updatedAt || '';
    if (docTs >= existingTs || scoreStudentRichness(preservedDoc) > scoreStudentRichness(existing)) {
      setMergedStudent(preservedDoc);
    }
  });

  // 3. Preserve local registered students (never silently drop registered students) and protect unsynced local edits & photos
  const hasRemoteStudents = mergedStudentsMap.size > 0;
  localById.forEach((localSt, id) => {
    if (isStudentDeleted(id)) return;
    if (localSt.photo) {
      rememberStudentPhoto(id, localSt.photo);
    }
    if (deferredWorkoutStudentIds.has(id)) {
      setMergedStudent(localSt);
      return;
    }
    const pendingStudent = pendingStudentMap.get(id);
    if (pendingStudent) {
      setMergedStudent(
        !pendingStudent.photo && localSt.photo
          ? { ...pendingStudent, photo: localSt.photo }
          : pendingStudent
      );
      return;
    }
    const remoteSt = mergedStudentsMap.get(id);
    if (!remoteSt) {
      const localU = normalizeStudentUsername(localSt.user);
      const localN = normalizePersonName(localSt.name);
      const isAppCreatedDemoSeed =
        hasRemoteStudents &&
        !unsyncedStudentIds.has(id) &&
        ((localU === 'ragnar' && localN === 'ragnar lima') ||
          (localU === 'freya' && localN === 'freya santos'));
      if (!isAppCreatedDemoSeed) {
        setMergedStudent(localSt);
      }
      return;
    }
    // Never let a slim manifest summary (weeks: [], logs: [], photo: null) wipe out a full local student record
    if (remoteSt.rosterSummaryOnly && !localSt.rosterSummaryOnly) {
      const remoteTs = remoteSt.updatedAt || '';
      const localTs = localSt.updatedAt || '';
      if (remoteTs > localTs) {
        const nextMustChange =
          typeof remoteSt.mustChangePassword === 'boolean'
            ? remoteSt.mustChangePassword
            : false;
        setMergedStudent({
          ...localSt,
          name: remoteSt.name || localSt.name,
          user: normalizeStudentUsername(remoteSt.user || localSt.user) || localSt.user,
          ph: remoteSt.ph || localSt.ph,
          photo: remoteSt.photo || localSt.photo || getRememberedStudentPhoto(id),
          mustChangePassword: nextMustChange,
          tempPasswordPreview: nextMustChange
            ? remoteSt.tempPasswordPreview ?? localSt.tempPasswordPreview
            : undefined,
          tempPasswordUpdatedAt: nextMustChange
            ? remoteSt.tempPasswordUpdatedAt ?? localSt.tempPasswordUpdatedAt
            : undefined,
          passwordUpdatedAt: remoteSt.passwordUpdatedAt || localSt.passwordUpdatedAt,
          accessToken: remoteSt.accessToken || localSt.accessToken,
          blocked: remoteSt.blocked ?? localSt.blocked,
          overdueMessage: remoteSt.overdueMessage ?? localSt.overdueMessage,
          pay: remoteSt.pay ?? localSt.pay,
          athleteNotes: remoteSt.athleteNotes ?? localSt.athleteNotes,
        });
      } else {
        setMergedStudent(localSt);
      }
      return;
    }
    if (unsyncedStudentIds.has(id)) {
      const localTs = localSt.updatedAt || '';
      const remoteTs = remoteSt.updatedAt || '';
      if (localTs > remoteTs) {
        setMergedStudent(
          !localSt.photo && remoteSt.photo ? { ...localSt, photo: remoteSt.photo } : localSt
        );
        return;
      }
    }
    // Never let a cloud doc with photo: null erase a valid student photo
    if (!remoteSt.photo) {
      const fallbackPhoto = localSt.photo || getRememberedStudentPhoto(id);
      if (fallbackPhoto) {
        mergedStudentsMap.set(id, { ...remoteSt, photo: fallbackPhoto });
      }
    }
  });

  // Final pass: remember valid photos and restore from persistent photo cache if any remote student arrived with photo: null
  mergedStudentsMap.forEach((st, id) => {
    if (st.photo) {
      rememberStudentPhoto(id, st.photo);
    } else {
      const cached = getRememberedStudentPhoto(id);
      if (cached) {
        mergedStudentsMap.set(id, { ...st, photo: cached });
      }
    }
  });

  // Keep deterministic student order matching base + newly added students at the end
  const orderedIds: string[] = [];
  baseNormalized.students.forEach((s) => {
    if (mergedStudentsMap.has(s.id) && !orderedIds.includes(s.id)) orderedIds.push(s.id);
  });
  mergedStudentsMap.forEach((_, id) => {
    if (!orderedIds.includes(id)) orderedIds.push(id);
  });

  // Merge pending registrations from main_store (legacy), isolated /pending_students docs, and local newly submitted entries
  const rawPendingCandidates: PendingStudent[] = [];
  const collectPendingCandidate = (p?: PendingStudent | null) => {
    if (!p || !p.id) return;
    if (pendingDeletedPendingIds.has(p.id) || recentlyProcessedPendingIds.has(p.id)) return;
    if (mergedStudentsMap.has(p.id)) return;
    const pUser = normalizeStudentUsername(p.user);
    if (pUser && seenUsernames.has(pUser)) return;
    rawPendingCandidates.push(pUser && p.user !== pUser ? { ...p, user: pUser } : p);
  };
  (baseNormalized.pending || []).forEach(collectPendingCandidate);
  remotePendingDocsMap.forEach((p) => collectPendingCandidate(p));
  localPendingRegisterMap.forEach((p) => collectPendingCandidate(p));
  const { pending: dedupedPending } = dedupePendingList(
    rawPendingCandidates,
    Array.from(mergedStudentsMap.values())
  );
  const mergedPendingMap = new Map<string, PendingStudent>(
    dedupedPending.map((p) => [p.id, p])
  );

  // Merge exercise library safely: never wipe custom/modified local or cloud exercises with stale main_store snapshots
  const unsyncedLib = readUnsyncedLibState();
  const localDeletedNamesSet = new Set(unsyncedLib.deletedNames);
  const localDirtyNamesSet = new Set(unsyncedLib.dirtyNames);
  const mainRemovedSet = new Set(
    Array.isArray(mainRaw?.removedLibNames) ? mainRaw!.removedLibNames : []
  );

  const combinedRemovedSet = new Set<string>(baseNormalized.removedLibNames || []);
  localDeletedNamesSet.forEach((n) => combinedRemovedSet.add(n));
  pendingExerciseMap.forEach((ex) => combinedRemovedSet.delete(ex.n));
  localDirtyNamesSet.forEach((n) => combinedRemovedSet.delete(n));

  const mergedLibByName = new Map<string, ExerciseLibraryItem>();
  const upsertLibEntry = (item: ExerciseLibraryItem | null | undefined, allowIfMainRemoved = false) => {
    if (!item || !item.n) return;
    if (combinedRemovedSet.has(item.n)) return;
    if (!allowIfMainRemoved && mainRemovedSet.has(item.n)) return;
    const prev = mergedLibByName.get(item.n);
    if (!prev) {
      mergedLibByName.set(item.n, item);
      return;
    }
    const next: ExerciseLibraryItem = { ...prev, ...item };
    if (!item.im && prev.im) {
      next.im = prev.im;
    }
    mergedLibByName.set(item.n, next);
  };

  // 1. Base library from resolved config
  (baseNormalized.lib || []).forEach((ex) => upsertLibEntry(ex, false));
  // 2. Preserve local custom/edited exercises (even if mainRaw came from an older snapshot without them)
  getCustomExerciseLibraryItems(localCurrent).forEach((ex) => {
    const isLocallyDirty =
      localDirtyNamesSet.has(ex.n) || pendingExerciseMap.has(getExerciseDocId(ex.n));
    upsertLibEntry(ex, isLocallyDirty);
  });
  // 3. Overlay dedicated /exercise_library Firestore collection docs
  remoteExerciseDocsMap.forEach((ex) => upsertLibEntry(ex, true));
  // 4. Highest priority: unsaved local exercise edits in pendingExerciseMap
  pendingExerciseMap.forEach((ex) => upsertLibEntry(ex, true));

  // Ensure built-in exercises not explicitly removed exist
  DEFAULT_LIBRARY.forEach((defEx) => {
    if (!mergedLibByName.has(defEx.n) && !combinedRemovedSet.has(defEx.n)) {
      mergedLibByName.set(defEx.n, defEx);
    }
  });

  // Put newly custom exercises near the front while keeping deterministic order
  const customFirst: ExerciseLibraryItem[] = [];
  const defaultLater: ExerciseLibraryItem[] = [];
  mergedLibByName.forEach((ex) => {
    if (!DEFAULT_LIB_BY_NAME.has(ex.n) || !isUnmodifiedDefaultLibItem(ex)) {
      customFirst.push(ex);
    } else {
      defaultLater.push(ex);
    }
  });
  const finalLib = [...customFirst, ...defaultLater];
  const finalLibNames = new Set(finalLib.map((ex) => ex.n));
  const finalRemovedLibNames = Array.from(combinedRemovedSet).filter((n) => !finalLibNames.has(n));

  // Merge workout templates safely: preserve local custom/edited templates + dedicated /workout_templates docs
  const unsyncedTpls = readUnsyncedTemplatesState();
  const localDeletedTplIds = new Set(unsyncedTpls.deletedIds);
  const localDirtyTplIds = new Set(unsyncedTpls.dirtyIds);
  const mainRemovedTplIds = new Set(
    Array.isArray(mainRaw?.removedTemplateIds) ? mainRaw!.removedTemplateIds : []
  );

  const combinedRemovedTplSet = new Set<string>(baseNormalized.removedTemplateIds || []);
  localDeletedTplIds.forEach((id) => combinedRemovedTplSet.add(id));
  pendingDeletedTemplateIds.forEach((id) => combinedRemovedTplSet.add(id));
  pendingTemplateMap.forEach((_, id) => combinedRemovedTplSet.delete(id));
  localDirtyTplIds.forEach((id) => combinedRemovedTplSet.delete(id));

  const mergedTemplatesById = new Map<string, WorkoutTemplate>();
  const upsertTemplateEntry = (
    tpl: (WorkoutTemplate & { templateSummaryOnly?: boolean }) | null | undefined,
    allowIfMainRemoved = false
  ) => {
    if (!tpl || !tpl.id) return;
    if (combinedRemovedTplSet.has(tpl.id)) return;
    if (!allowIfMainRemoved && mainRemovedTplIds.has(tpl.id)) return;
    const isSummary = Boolean(tpl.templateSummaryOnly) || (!Array.isArray(tpl.weeks) || tpl.weeks.length === 0);
    const prev = mergedTemplatesById.get(tpl.id);
    if (!prev) {
      if (!isSummary) {
        const cleanTpl = { ...tpl };
        delete (cleanTpl as any).templateSummaryOnly;
        mergedTemplatesById.set(tpl.id, cleanTpl);
      }
      return;
    }
    if (isSummary && Array.isArray(prev.weeks) && prev.weeks.length > 0) {
      return;
    }
    const prevTs = prev.updatedAt || '';
    const nextTs = tpl.updatedAt || '';
    if (allowIfMainRemoved || nextTs >= prevTs) {
      const cleanTpl = { ...tpl };
      delete (cleanTpl as any).templateSummaryOnly;
      mergedTemplatesById.set(tpl.id, cleanTpl);
    }
  };

  (baseNormalized.templates || []).forEach((tpl) => upsertTemplateEntry(tpl, false));
  getCustomOrModifiedTemplates(localCurrent).forEach((tpl) => {
    const isLocallyDirty = localDirtyTplIds.has(tpl.id) || pendingTemplateMap.has(tpl.id);
    upsertTemplateEntry(tpl, isLocallyDirty);
  });
  remoteTemplateDocsMap.forEach((tpl) => upsertTemplateEntry(tpl, true));
  pendingTemplateMap.forEach((tpl) => upsertTemplateEntry(tpl, true));

  DEFAULT_TEMPLATES.forEach((defTpl) => {
    if (!mergedTemplatesById.has(defTpl.id) && !combinedRemovedTplSet.has(defTpl.id)) {
      mergedTemplatesById.set(defTpl.id, defTpl);
    }
  });

  const customTplsFirst: WorkoutTemplate[] = [];
  const defaultTplsLater: WorkoutTemplate[] = [];
  mergedTemplatesById.forEach((tpl) => {
    if (!DEFAULT_TEMPLATE_BY_ID.has(tpl.id) || !isUnmodifiedDefaultTemplate(tpl)) {
      customTplsFirst.push(tpl);
    } else {
      defaultTplsLater.push(tpl);
    }
  });
  const finalTemplates = [...customTplsFirst, ...defaultTplsLater];
  const finalTplIds = new Set(finalTemplates.map((t) => t.id));
  const finalRemovedTemplateIds = Array.from(combinedRemovedTplSet).filter((id) => !finalTplIds.has(id));

  return {
    ...baseNormalized,
    studentIds: orderedIds,
    students: orderedIds.map((id) => mergedStudentsMap.get(id)!).filter(Boolean),
    pending: Array.from(mergedPendingMap.values()),
    lib: finalLib,
    removedLibNames: finalRemovedLibNames,
    templates: finalTemplates,
    removedTemplateIds: finalRemovedTemplateIds,
  };
};

const enforceFirestoreStudentConstraints = (cloned: Student): Student => {
  delete cloned.rosterSummaryOnly;
  const fallbackName = String(cloned.name || 'Aluno').trim().slice(0, 100) || 'Aluno';
  const fallbackUser =
    String(cloned.user || fallbackName.split(' ')[0] || 'atleta')
      .trim()
      .toLowerCase()
      .slice(0, 50) || 'atleta';
  cloned.id = String(cloned.id || uid()).trim().slice(0, 128) || uid();
  cloned.name = fallbackName;
  cloned.user = fallbackUser;
  cloned.mod = (String(cloned.mod || 'Powerlifting').trim().slice(0, 50) || 'Powerlifting') as Student['mod'];

  const cleanRm: Record<string, number> = {};
  if (cloned.rm && typeof cloned.rm === 'object') {
    for (const [k, v] of Object.entries(cloned.rm)) {
      const n = Number(v);
      cleanRm[k] = Number.isFinite(n) && n >= 0 ? n : 0;
    }
  }
  cloned.rm = cleanRm;

  if (typeof cloned.ph === 'string') {
    cloned.ph = cloned.ph.slice(0, 128);
  } else if (cloned.ph !== null && cloned.ph !== undefined) {
    cloned.ph = String(cloned.ph).slice(0, 128);
  }
  if (typeof cloned.division === 'string') {
    cloned.division = cloned.division.slice(0, 30) as Student['division'];
  }
  if (typeof cloned.email === 'string') {
    cloned.email = cloned.email.slice(0, 160);
  }
  if (typeof cloned.phone === 'string') {
    cloned.phone = cloned.phone.slice(0, 40);
  }
  if (typeof cloned.photo === 'string' && cloned.photo.length > 480_000) {
    cloned.photo = null;
  }
  if (Array.isArray(cloned.tags) && cloned.tags.length > 50) {
    cloned.tags = cloned.tags.slice(0, 50);
  }
  if (Array.isArray(cloned.weeks) && cloned.weeks.length > 200) {
    cloned.weeks = cloned.weeks.slice(-200);
  }
  if (Array.isArray(cloned.logs) && cloned.logs.length > 5000) {
    cloned.logs = cloned.logs.slice(-5000);
  }
  return cloned;
};

const compactStudentForRemote = (student: Student): Student => {
  const cloned: Student = JSON.parse(JSON.stringify(student));
  enforceFirestoreStudentConstraints(cloned);
  if (cloned.dietPlan) {
    if (Array.isArray(cloned.dietPlan.versions) && cloned.dietPlan.versions.length > 5) {
      cloned.dietPlan.versions = cloned.dietPlan.versions.slice(0, 5);
    }
    if (Array.isArray(cloned.dietPlan.auditLog) && cloned.dietPlan.auditLog.length > 15) {
      cloned.dietPlan.auditLog = cloned.dietPlan.auditLog.slice(0, 15);
    }
  }
  if (Array.isArray(cloned.workoutDeliveryNotifications) && cloned.workoutDeliveryNotifications.length > 10) {
    cloned.workoutDeliveryNotifications = cloned.workoutDeliveryNotifications.slice(0, 10);
  }
  if (Array.isArray(cloned.loadChangeLogs) && cloned.loadChangeLogs.length > 60) {
    cloned.loadChangeLogs = cloned.loadChangeLogs.slice(0, 60);
  }
  if (Array.isArray(cloned.weeks)) {
    cloned.weeks = cloned.weeks.map((w) => {
      if (Array.isArray(w.activityLog) && w.activityLog.length > 15) {
        return { ...w, activityLog: w.activityLog.slice(0, 15) };
      }
      return w;
    });
  }
  return cloned;
};

const withWriteTimeout = async <T>(promise: Promise<T>, timeoutMs = 15_000): Promise<T> => {
  if (typeof window === 'undefined') return promise;
  let timer: number | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error('firestore-write-timeout')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
};

const shouldBypassSdkWrites = (): boolean =>
  vercelKvPrimaryStorage === true ||
  isFirestoreSdkUnavailable() ||
  isQuotaSaverModeEnabled() ||
  sdkWriteDegradedUntil > Date.now();

const markSdkWriteDegradedIfTimeoutOrNetwork = (err: unknown): boolean => {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err || '').toLowerCase();
  if (msg.includes('firestore-write-timeout') || isConnectionError(err)) {
    sdkWriteDegradedUntil = Date.now() + SDK_WRITE_DEGRADED_COOLDOWN_MS;
    return true;
  }
  return false;
};

async function runTasksWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workerCount = Math.max(1, Math.min(concurrency, items.length));
  const runners = Array.from({ length: workerCount }, async () => {
    while (cursor < items.length) {
      const currentIdx = cursor++;
      results[currentIdx] = await worker(items[currentIdx], currentIdx);
    }
  });
  await Promise.all(runners);
  return results;
}

const prepareOutgoingStudentPayload = (student: Student): Student => {
  const compacted = compactStudentForRemote(student);
  const cleanPayload = enforceFirestoreStudentConstraints(
    JSON.parse(JSON.stringify(compacted)) as Student
  );

  // Stamp cloud confirmation directly into outgoing payload so Firestore + local stay 100% in sync in 1 write
  if (cleanPayload.lastWorkoutDelivery?.status === 'pending_cloud') {
    const deliveryId = cleanPayload.lastWorkoutDelivery.id;
    const cloudConfirmedAt =
      cleanPayload.lastWorkoutDelivery.cloudConfirmedAt || new Date().toISOString();
    const nextStatus: WorkoutDeliveryStatus = cleanPayload.lastWorkoutDelivery.studentSeenAt
      ? 'seen_student'
      : cleanPayload.lastWorkoutDelivery.studentReceivedAt
      ? 'received_student'
      : 'delivered_cloud';
    cleanPayload.lastWorkoutDelivery = {
      ...cleanPayload.lastWorkoutDelivery,
      cloudConfirmedAt,
      status: nextStatus,
    };
    if (Array.isArray(cleanPayload.workoutDeliveryNotifications)) {
      cleanPayload.workoutDeliveryNotifications = cleanPayload.workoutDeliveryNotifications.map((n) =>
        n.id === deliveryId ? { ...n, cloudConfirmedAt: n.cloudConfirmedAt || cloudConfirmedAt } : n
      );
    }
  }

  // Stamp cloud sync confirmation onto pending student workout load alterations in the same single write
  const hasUnsyncedLoadChanges =
    (Array.isArray(cleanPayload.loadChangeLogs) &&
      cleanPayload.loadChangeLogs.some((entry) => entry && !entry.cloudSyncedAt)) ||
    (Array.isArray(cleanPayload.weeks) &&
      cleanPayload.weeks.some((w) =>
        (w?.ex || []).some(
          (ex) =>
            Boolean(ex?.studentLoadUpdatedAt) &&
            (!ex.studentLoadSyncedAt || (ex.studentLoadUpdatedAt || '') > ex.studentLoadSyncedAt)
        )
      ));
  if (hasUnsyncedLoadChanges) {
    const loadSyncIso = new Date().toISOString();
    cleanPayload.lastStudentLoadSyncAt = loadSyncIso;
    if (Array.isArray(cleanPayload.loadChangeLogs)) {
      cleanPayload.loadChangeLogs = cleanPayload.loadChangeLogs.map((entry) =>
        entry && !entry.cloudSyncedAt ? { ...entry, cloudSyncedAt: loadSyncIso } : entry
      );
    }
    if (Array.isArray(cleanPayload.weeks)) {
      cleanPayload.weeks = cleanPayload.weeks.map((w) => ({
        ...w,
        ex: (w.ex || []).map((ex) =>
          ex?.studentLoadUpdatedAt &&
          (!ex.studentLoadSyncedAt || ex.studentLoadUpdatedAt > ex.studentLoadSyncedAt)
            ? { ...ex, studentLoadSyncedAt: loadSyncIso }
            : ex
        ),
      }));
    }
  }

  // Protect prescribed & executed workouts AND student profile photo against Firestore's 1 MiB UTF-8 byte ceiling
  // by trimming secondary bloat (version snapshots, old logs) first — never wiping the student's avatar photo prematurely.
  try {
    const SAFE_UTF8_TARGET = 820_000;
    const measurePayloadBytes = () => getUtf8ByteLength(JSON.stringify(cleanPayload));

    if (cleanPayload.photo) {
      rememberStudentPhoto(cleanPayload.id, cleanPayload.photo);
    } else {
      const cachedPhoto = getRememberedStudentPhoto(cleanPayload.id);
      if (cachedPhoto) {
        cleanPayload.photo = cachedPhoto;
      }
    }

    if (measurePayloadBytes() > SAFE_UTF8_TARGET) {
      if (cleanPayload.dietPlan) {
        if (Array.isArray(cleanPayload.dietPlan.versions)) {
          cleanPayload.dietPlan.versions = cleanPayload.dietPlan.versions.slice(0, 2);
        }
        if (Array.isArray(cleanPayload.dietPlan.auditLog)) {
          cleanPayload.dietPlan.auditLog = cleanPayload.dietPlan.auditLog.slice(0, 5);
        }
      }
      if (Array.isArray(cleanPayload.workoutDeliveryNotifications)) {
        cleanPayload.workoutDeliveryNotifications = cleanPayload.workoutDeliveryNotifications.slice(0, 5);
      }
      if (Array.isArray(cleanPayload.weeks)) {
        cleanPayload.weeks = cleanPayload.weeks.map((w) =>
          Array.isArray(w.activityLog) && w.activityLog.length > 5
            ? { ...w, activityLog: w.activityLog.slice(0, 5) }
            : w
        );
      }
    }
    if (measurePayloadBytes() > SAFE_UTF8_TARGET) {
      if (Array.isArray(cleanPayload.habitLogs) && cleanPayload.habitLogs.length > 60) {
        cleanPayload.habitLogs = cleanPayload.habitLogs.slice(-60);
      }
      if (Array.isArray(cleanPayload.mealLogs) && cleanPayload.mealLogs.length > 60) {
        cleanPayload.mealLogs = cleanPayload.mealLogs.slice(-60);
      }
      if (Array.isArray(cleanPayload.bwLogs) && cleanPayload.bwLogs.length > 120) {
        cleanPayload.bwLogs = cleanPayload.bwLogs.slice(-120);
      }
      if (cleanPayload.pay && Array.isArray(cleanPayload.pay.hist) && cleanPayload.pay.hist.length > 24) {
        cleanPayload.pay.hist = cleanPayload.pay.hist.slice(-24);
      }
      if (Array.isArray(cleanPayload.athleteNotes) && cleanPayload.athleteNotes.length > 15) {
        cleanPayload.athleteNotes = cleanPayload.athleteNotes.slice(0, 15);
      }
      if (Array.isArray(cleanPayload.loadChangeLogs) && cleanPayload.loadChangeLogs.length > 25) {
        cleanPayload.loadChangeLogs = cleanPayload.loadChangeLogs.slice(0, 25);
      }
    }
    for (const maxLogs of [500, 250, 100, 50]) {
      if (measurePayloadBytes() <= SAFE_UTF8_TARGET) break;
      if (Array.isArray(cleanPayload.logs) && cleanPayload.logs.length > maxLogs) {
        cleanPayload.logs = cleanPayload.logs.slice(-maxLogs);
      }
    }
    if (measurePayloadBytes() > SAFE_UTF8_TARGET && cleanPayload.dietPlan) {
      cleanPayload.dietPlan = {
        ...cleanPayload.dietPlan,
        versions: [],
        auditLog: [],
      };
    }
    if (measurePayloadBytes() > SAFE_UTF8_TARGET && Array.isArray(cleanPayload.weeks)) {
      cleanPayload.weeks = cleanPayload.weeks.map((w) =>
        Array.isArray(w.activityLog) && w.activityLog.length > 0 ? { ...w, activityLog: [] } : w
      );
    }
    for (const maxWeeks of [24, 12, 6]) {
      if (measurePayloadBytes() <= SAFE_UTF8_TARGET) break;
      if (Array.isArray(cleanPayload.weeks) && cleanPayload.weeks.length > maxWeeks) {
        cleanPayload.weeks = cleanPayload.weeks.slice(-maxWeeks);
      }
    }
    // Only drop oversized inline data:image photo as absolute last resort if doc STILL exceeds 940 KB
    if (
      typeof cleanPayload.photo === 'string' &&
      cleanPayload.photo.startsWith('data:image/') &&
      cleanPayload.photo.length > 80_000 &&
      measurePayloadBytes() > 940_000
    ) {
      cleanPayload.photo = null;
    }
  } catch {}

  return cleanPayload;
};

const applySyncedStudentToLocalState = (
  id: string,
  originalRef: Student,
  syncedStudent: Student,
  syncedStudentIds: string[]
) => {
  remoteStudentDocsMap.set(id, syncedStudent);
  lastConfirmedStudentWriteSig.set(id, studentSignatureWithoutTimestamp(syncedStudent));
  failedStudentHydrationAt.delete(id);
  if (pendingStudentMap.get(id) === originalRef) {
    pendingStudentMap.delete(id);
    syncedStudentIds.push(id);
  }
  if (
    latestAuthoritativeStore &&
    (syncedStudent.lastWorkoutDelivery?.cloudConfirmedAt || syncedStudent.lastStudentLoadSyncAt)
  ) {
    const idx = latestAuthoritativeStore.students.findIndex((item) => item.id === id);
    if (idx >= 0 && latestAuthoritativeStore.students[idx] === originalRef) {
      const nextStudents = [...latestAuthoritativeStore.students];
      nextStudents[idx] = {
        ...latestAuthoritativeStore.students[idx],
        ...(syncedStudent.lastWorkoutDelivery?.cloudConfirmedAt
          ? {
              lastWorkoutDelivery: syncedStudent.lastWorkoutDelivery,
              workoutDeliveryNotifications: syncedStudent.workoutDeliveryNotifications,
            }
          : {}),
        ...(syncedStudent.lastStudentLoadSyncAt
          ? {
              lastStudentLoadSyncAt: syncedStudent.lastStudentLoadSyncAt,
              loadChangeLogs: syncedStudent.loadChangeLogs,
              weeks: syncedStudent.weeks,
            }
          : {}),
      };
      const nextStore: TeamStore = { ...latestAuthoritativeStore, students: nextStudents };
      persistLocalStoreSnapshot(nextStore, pendingMainConfigSync);
      if (activeStoreListenerCallback) {
        try {
          activeStoreListenerCallback(nextStore);
        } catch {}
      }
    }
  }
};

const writeStudentDocToFirebase = async (
  student: Student,
  options?: { skipExpressCachePing?: boolean; skipRelayFallback?: boolean }
): Promise<Student> => {
  await isVercelKvPrimaryStorage();
  if (vercelKvPrimaryStorage !== true && isRemoteSyncQuotaBlocked()) {
    throw new Error('resource-exhausted: quota limit exceeded');
  }
  const cleanPayload = prepareOutgoingStudentPayload(student);

  if (!shouldBypassSdkWrites()) {
    try {
      await withWriteTimeout(setDoc(doc(getDb(), 'students', student.id), cleanPayload));
      sdkWriteDegradedUntil = 0;
      if (!options?.skipExpressCachePing) {
        // Update Express/KV server cache only (skip duplicate Firestore REST write!)
        await safeFetchApiJson(`/api/students/${encodeURIComponent(student.id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ student: cleanPayload, skipFirestore: true }),
        });
      }
      return cleanPayload;
    } catch (err) {
      if (isFirestoreInternalAssertionError(err)) {
        void reportFirestoreInternalFailure(err);
      } else if (isQuotaExceededError(err)) {
        void safeFetchApiJson(`/api/students/${encodeURIComponent(student.id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ student: cleanPayload, skipFirestore: true }),
        });
        throw err;
      } else {
        markSdkWriteDegradedIfTimeoutOrNetwork(err);
      }
      if (options?.skipRelayFallback) {
        throw err;
      }
      // Fall back to Vercel/Express API relay below without disabling live onSnapshot listeners
    }
  } else if (options?.skipRelayFallback) {
    throw new Error('firestore-sdk-degraded');
  }

  // Fall back to Vercel/Express API relay without disabling live onSnapshot listeners
  const relay = await safeFetchApiJson<{
    ok?: boolean;
    firestoreSynced?: boolean;
    kvSynced?: boolean;
    quotaExceeded?: boolean;
  }>(`/api/students/${encodeURIComponent(student.id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ student: cleanPayload }),
  });
  if (relay.data?.quotaExceeded) {
    if (relay.data?.kvSynced || relay.data?.ok) {
      tripQuotaCircuitBreaker();
      return cleanPayload;
    }
    throw new Error('resource-exhausted: quota limit exceeded');
  }
  if (relay.ok && (relay.data?.ok || relay.data?.firestoreSynced || relay.data?.kvSynced)) {
    return cleanPayload;
  }
  throw new Error('sync-relay-failed');
};

const syncPendingToExpressCacheOnly = async (): Promise<boolean> => {
  remoteSyncInFlight = true;
  updateSyncStatus({ phase: 'syncing', hasPending: true, connectionSource: 'server-fallback' });

  const syncedStudentIds: string[] = [];
  let mainSyncedToExpress = false;
  let hadPartialFailure = false;

  try {
    if (pendingDeletedStudentIds.size > 0) {
      await runTasksWithConcurrency(Array.from(pendingDeletedStudentIds), 4, async (delId) => {
        const delRelay = await safeFetchApiJson<{
          ok?: boolean;
          kvSynced?: boolean;
          firestoreSynced?: boolean;
          error?: string;
        }>(`/api/students/${encodeURIComponent(delId)}?skipFirestore=1`, { method: 'DELETE' });
        if (delRelay.ok && (delRelay.data?.kvSynced || delRelay.data?.firestoreSynced)) {
          pendingDeletedStudentIds.delete(delId);
          remoteStudentDocsMap.delete(delId);
        } else {
          hadPartialFailure = true;
        }
      });
    }

    if (pendingDeletedPendingIds.size > 0) {
      await runTasksWithConcurrency(Array.from(pendingDeletedPendingIds), 4, async (delPendingId) => {
        const delRelay = await safeFetchApiJson<{
          ok?: boolean;
          kvSynced?: boolean;
          firestoreSynced?: boolean;
          error?: string;
        }>(`/api/pending-students?id=${encodeURIComponent(delPendingId)}&skipFirestore=1`, {
          method: 'DELETE',
        });
        if (delRelay.ok && (delRelay.data?.kvSynced || delRelay.data?.firestoreSynced)) {
          pendingDeletedPendingIds.delete(delPendingId);
          remotePendingDocsMap.delete(delPendingId);
          localPendingRegisterMap.delete(delPendingId);
        } else {
          hadPartialFailure = true;
        }
      });
    }

    const entries = Array.from(pendingStudentMap.entries());
    let mainStoreHandledInBatch = false;
    let mainCompactedPayload: TeamStore | null = null;
    let mainCompactedJson: string | null = null;

    if (pendingMainConfigSync) {
      const authoritative = getLatestStore();
      const compactedManifest = compactMainStoreForFirestore(authoritative);
      mainCompactedJson = JSON.stringify(compactedManifest);
      if (mainCompactedJson !== lastSyncedExpressMainJson) {
        mainCompactedPayload = JSON.parse(mainCompactedJson) as TeamStore;
      } else {
        pendingMainConfigSync = false;
        pendingRemoteStore = null;
        try {
          localStorage.removeItem(UNSYNCED_FLAG_KEY);
        } catch {}
      }
    } else {
      pendingRemoteStore = null;
    }

    if (entries.length > 0) {
      const preparedAll = entries.map(([id, st]) => ({
        id,
        original: st,
        payload: prepareOutgoingStudentPayload(st),
      }));
      const preparedBatches = chunkItemsByUtf8Bytes(preparedAll, 1_400_000, 10);
      for (let i = 0; i < preparedBatches.length; i += 1) {
        const prepared = preparedBatches[i];
        const includeMain = i === 0 && Boolean(mainCompactedPayload);
        const batchRes = await safeFetchApiJson<{
          ok?: boolean;
          syncedStudentIds?: string[];
          kvSynced?: boolean;
          firestoreSynced?: boolean;
          error?: string;
        }>(
          '/api/sync',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              students: prepared.map((p) => p.payload),
              ...(includeMain && mainCompactedPayload
                ? {
                    mainStore: mainCompactedPayload,
                    deletedStudentIds: Array.from(
                      new Set([
                        ...recentlyDeletedStudentIds.keys(),
                        ...readPersistedDeletedStudentIds(),
                      ])
                    ),
                  }
                : {}),
              skipFirestore: true,
            }),
          },
          20_000
        );
        if (batchRes.ok && (batchRes.data?.kvSynced || batchRes.data?.firestoreSynced)) {
          const confirmed = new Set(
            Array.isArray(batchRes.data?.syncedStudentIds) && batchRes.data.syncedStudentIds.length > 0
              ? batchRes.data.syncedStudentIds
              : prepared.map((p) => p.id)
          );
          prepared.forEach((p) => {
            if (confirmed.has(p.id)) {
              applySyncedStudentToLocalState(p.id, p.original, p.payload, syncedStudentIds);
            } else {
              hadPartialFailure = true;
            }
          });
          if (includeMain && mainCompactedJson) {
            mainStoreHandledInBatch = true;
            mainSyncedToExpress = true;
            lastSyncedExpressMainJson = mainCompactedJson;
            pendingMainConfigSync = false;
            pendingRemoteStore = null;
            try {
              localStorage.removeItem(UNSYNCED_FLAG_KEY);
            } catch {}
          }
        } else {
          if (batchRes.data?.error) {
            addSyncLog({
              type: 'error',
              source: 'syncPendingToExpressCacheOnly',
              message: `Falha ao salvar alterações na nuvem: ${batchRes.data.error}`,
            });
          }
          hadPartialFailure = true;
        }
      }
    }

    if (pendingMainConfigSync && !mainStoreHandledInBatch && mainCompactedPayload) {
      const relayMain = await safeFetchApiJson<{
        ok?: boolean;
        kvSynced?: boolean;
        firestoreSynced?: boolean;
        error?: string;
      }>(
        '/api/sync',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mainStore: mainCompactedPayload,
            deletedStudentIds: Array.from(
              new Set([
                ...recentlyDeletedStudentIds.keys(),
                ...readPersistedDeletedStudentIds(),
              ])
            ),
            skipFirestore: true,
          }),
        },
        20_000
      );
      if (relayMain.ok && (relayMain.data?.kvSynced || relayMain.data?.firestoreSynced)) {
        if (mainCompactedJson) lastSyncedExpressMainJson = mainCompactedJson;
        mainSyncedToExpress = true;
        pendingMainConfigSync = false;
        pendingRemoteStore = null;
        try {
          localStorage.removeItem(UNSYNCED_FLAG_KEY);
        } catch {}
      } else {
        if (relayMain.data?.error) {
          addSyncLog({
            type: 'error',
            source: 'syncPendingToExpressCacheOnly',
            message: `Falha ao salvar configurações na nuvem: ${relayMain.data.error}`,
          });
        }
        hadPartialFailure = true;
      }
    }

    if (pendingDeletedExerciseIds.size > 0 || pendingExerciseMap.size > 0) {
      const exPayloads = Array.from(pendingExerciseMap.entries()).map(([docId, ex]) => ({
        docId,
        original: ex,
        payload: sanitizeExerciseForFirestore(ex),
      }));
      const delExIds = Array.from(pendingDeletedExerciseIds);
      const exBatches = chunkItemsByUtf8Bytes(exPayloads, 1_400_000, 20);
      const loopBatches = exBatches.length > 0 ? exBatches : [[]];
      let exAllOk = true;
      for (let i = 0; i < loopBatches.length; i += 1) {
        const batch = loopBatches[i];
        const exRelay = await safeFetchApiJson<{
          ok?: boolean;
          syncedExerciseIds?: string[];
          kvSynced?: boolean;
          firestoreSynced?: boolean;
        }>(
          '/api/sync',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...(batch.length > 0 ? { exerciseLibrary: batch.map((p) => p.payload) } : {}),
              ...(i === 0 && delExIds.length > 0 ? { deletedExerciseIds: delExIds } : {}),
              skipFirestore: true,
            }),
          },
          20_000
        );
        if (exRelay.ok && (exRelay.data?.kvSynced || exRelay.data?.firestoreSynced)) {
          if (i === 0) {
            delExIds.forEach((delId) => {
              pendingDeletedExerciseIds.delete(delId);
              remoteExerciseDocsMap.forEach((val, key) => {
                if (getExerciseDocId(val.n) === delId) {
                  remoteExerciseDocsMap.delete(key);
                }
              });
            });
          }
          batch.forEach((p) => {
            remoteExerciseDocsMap.set(p.original.n, p.original);
            if (pendingExerciseMap.get(p.docId) === p.original) {
              pendingExerciseMap.delete(p.docId);
            }
          });
        } else {
          exAllOk = false;
          hadPartialFailure = true;
        }
      }
      if (exAllOk) {
        writeUnsyncedLibState({ dirtyNames: [], deletedNames: [] });
      }
    }

    if (pendingDeletedTemplateIds.size > 0 || pendingTemplateMap.size > 0) {
      const tplPayloads = Array.from(pendingTemplateMap.entries()).map(([id, tpl]) => ({
        id,
        original: tpl,
        payload: sanitizeTemplateForFirestore(tpl),
      }));
      const delTplIds = Array.from(pendingDeletedTemplateIds);
      const tplBatches = chunkItemsByUtf8Bytes(tplPayloads, 1_400_000, 10);
      const loopTplBatches = tplBatches.length > 0 ? tplBatches : [[]];
      for (let i = 0; i < loopTplBatches.length; i += 1) {
        const batch = loopTplBatches[i];
        const tplRelay = await safeFetchApiJson<{
          ok?: boolean;
          syncedTemplateIds?: string[];
          kvSynced?: boolean;
          firestoreSynced?: boolean;
        }>(
          '/api/sync',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...(batch.length > 0 ? { workoutTemplates: batch.map((p) => p.payload) } : {}),
              ...(i === 0 && delTplIds.length > 0 ? { deletedTemplateIds: delTplIds } : {}),
              skipFirestore: true,
            }),
          },
          20_000
        );
        if (tplRelay.ok && (tplRelay.data?.kvSynced || tplRelay.data?.firestoreSynced)) {
          if (i === 0) {
            delTplIds.forEach((delId) => {
              pendingDeletedTemplateIds.delete(delId);
              remoteTemplateDocsMap.delete(delId);
            });
          }
          batch.forEach((p) => {
            remoteTemplateDocsMap.set(p.id, p.original);
            if (pendingTemplateMap.get(p.id) === p.original) {
              pendingTemplateMap.delete(p.id);
            }
          });
        } else {
          hadPartialFailure = true;
        }
      }
    }

    if (syncedStudentIds.length > 0 || mainSyncedToExpress) {
      recordFirestoreBackfill(syncedStudentIds, mainSyncedToExpress);
    }

    if (syncedStudentIds.length > 0) {
      const unsynced = readUnsyncedStudentIds();
      syncedStudentIds.forEach((id) => unsynced.delete(id));
      writeUnsyncedStudentIds(unsynced);
    }
    if (pendingTemplateMap.size === 0 && pendingDeletedTemplateIds.size === 0) {
      writeUnsyncedTemplatesState({ dirtyIds: [], deletedIds: [] });
    } else {
      writeUnsyncedTemplatesState({
        dirtyIds: Array.from(pendingTemplateMap.keys()),
        deletedIds: Array.from(pendingDeletedTemplateIds),
      });
    }

    const stillPending = hasPendingSyncWork();
    if (hadPartialFailure) {
      updateSyncStatus({
        phase: vercelKvPrimaryStorage !== true && isRemoteSyncQuotaBlocked() ? 'quota' : 'offline',
        hasPending: stillPending,
        connectionSource: stillPending ? 'local' : 'server-fallback',
      });
      return false;
    }

    retrySyncAttempt = 0;
    if (retrySyncTimer !== null) {
      window.clearTimeout(retrySyncTimer);
      retrySyncTimer = null;
    }
    updateSyncStatus({
      phase: stillPending ? 'idle' : 'synced',
      lastSyncedAt: new Date().toISOString(),
      hasPending: stillPending,
      connectionSource: 'server-fallback',
    });
    return true;
  } catch {
    updateSyncStatus({
      phase: 'offline',
      hasPending: hasPendingSyncWork(),
      connectionSource: 'local',
    });
    return false;
  } finally {
    remoteSyncInFlight = false;
  }
};

export const syncStoreToFirebase = async (_store: TeamStore): Promise<boolean> => {
  await isVercelKvPrimaryStorage();
  if (vercelKvPrimaryStorage !== true && isRemoteSyncQuotaBlocked()) {
    void pauseFirestoreNetwork();
    updateSyncStatus({
      phase: 'quota',
      hasPending: Boolean(pendingRemoteStore || pendingStudentMap.size > 0 || pendingMainConfigSync),
      connectionSource: 'server-fallback',
    });
    return false;
  }

  remoteSyncInFlight = true;
  updateSyncStatus({ phase: 'syncing', hasPending: true });

  const syncedStudentIds: string[] = [];
  let hadPartialFailure = false;
  let usedRelayFallback = shouldBypassSdkWrites();

  try {
    // 1. Delete any removed student docs (concurrent SDK + Express/KV relay fallback)
    if (pendingDeletedStudentIds.size > 0) {
      await runTasksWithConcurrency(Array.from(pendingDeletedStudentIds), 4, async (delId) => {
        let deleted = false;
        if (!shouldBypassSdkWrites()) {
          try {
            recordClientFirestoreOp('delete', 1, 'students');
            await withWriteTimeout(deleteDoc(doc(getDb(), 'students', delId)));
            void safeFetchApiJson(`/api/students/${encodeURIComponent(delId)}?skipFirestore=1`, {
              method: 'DELETE',
            });
            deleted = true;
          } catch (err) {
            if (isFirestoreInternalAssertionError(err)) {
              void reportFirestoreInternalFailure(err);
            } else if (isQuotaExceededError(err)) {
              throw err;
            } else {
              markSdkWriteDegradedIfTimeoutOrNetwork(err);
              logFirestoreError(err, OperationType.DELETE, `students/${delId}`);
            }
          }
        }
        if (!deleted) {
          usedRelayFallback = true;
          const delRelay = await safeFetchApiJson<{ ok?: boolean }>(
            `/api/students/${encodeURIComponent(delId)}`,
            { method: 'DELETE' }
          );
          if (delRelay.ok) {
            deleted = true;
          }
        }
        if (deleted) {
          pendingDeletedStudentIds.delete(delId);
          remoteStudentDocsMap.delete(delId);
        } else {
          hadPartialFailure = true;
        }
      });
    }

    // 1b. Delete any processed (accepted/rejected) pending_students docs
    if (pendingDeletedPendingIds.size > 0) {
      await runTasksWithConcurrency(Array.from(pendingDeletedPendingIds), 4, async (delPendingId) => {
        let deletedPending = false;
        if (!shouldBypassSdkWrites()) {
          try {
            recordClientFirestoreOp('delete', 1, 'pending');
            await withWriteTimeout(deleteDoc(doc(getDb(), 'pending_students', delPendingId)));
            void safeFetchApiJson(`/api/pending-students?id=${encodeURIComponent(delPendingId)}&skipFirestore=1`, {
              method: 'DELETE',
            });
            deletedPending = true;
          } catch (err) {
            if (isFirestoreInternalAssertionError(err)) {
              void reportFirestoreInternalFailure(err);
            } else if (isQuotaExceededError(err)) {
              throw err;
            } else {
              markSdkWriteDegradedIfTimeoutOrNetwork(err);
            }
          }
        }
        if (!deletedPending) {
          usedRelayFallback = true;
          const delRelay = await safeFetchApiJson<{ ok?: boolean }>(
            `/api/pending-students?id=${encodeURIComponent(delPendingId)}`,
            { method: 'DELETE' }
          );
          if (delRelay.ok) {
            deletedPending = true;
          }
        }
        if (deletedPending) {
          pendingDeletedPendingIds.delete(delPendingId);
          remotePendingDocsMap.delete(delPendingId);
          localPendingRegisterMap.delete(delPendingId);
        } else {
          hadPartialFailure = true;
        }
      });
    }

    // 1c. Delete any removed /exercise_library docs
    const deletedExIdsToRelay: string[] = [];
    if (pendingDeletedExerciseIds.size > 0) {
      await runTasksWithConcurrency(Array.from(pendingDeletedExerciseIds), 4, async (delExId) => {
        let deletedEx = false;
        if (!shouldBypassSdkWrites()) {
          try {
            recordClientFirestoreOp('delete', 1, 'library');
            await withWriteTimeout(deleteDoc(doc(getDb(), 'exercise_library', delExId)));
            deletedEx = true;
            deletedExIdsToRelay.push(delExId);
          } catch (err) {
            if (isFirestoreInternalAssertionError(err)) {
              void reportFirestoreInternalFailure(err);
            } else if (isQuotaExceededError(err)) {
              throw err;
            } else {
              markSdkWriteDegradedIfTimeoutOrNetwork(err);
            }
          }
        }
        if (!deletedEx) {
          usedRelayFallback = true;
          const delRelay = await safeFetchApiJson<{ ok?: boolean }>('/api/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              deletedExerciseIds: [delExId],
              skipFirestore: isRemoteSyncQuotaBlocked(),
            }),
          });
          if (delRelay.ok) {
            deletedEx = true;
          }
        }
        if (deletedEx) {
          pendingDeletedExerciseIds.delete(delExId);
          remoteExerciseDocsMap.forEach((val, key) => {
            if (getExerciseDocId(val.n) === delExId) {
              remoteExerciseDocsMap.delete(key);
            }
          });
        } else {
          hadPartialFailure = true;
        }
      });
      if (deletedExIdsToRelay.length > 0) {
        await safeFetchApiJson('/api/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deletedExerciseIds: deletedExIdsToRelay,
            skipFirestore: true,
          }),
        });
      }
    }

    // 1d. Write dirty custom/modified exercises to isolated /exercise_library/{docId} docs
    if (pendingExerciseMap.size > 0) {
      const stripUpdatedAtJson = (obj: Record<string, any>) => {
        const { updatedAt: _omit, ...rest } = obj;
        return JSON.stringify(rest);
      };
      const exEntries = Array.from(pendingExerciseMap.entries()).filter(([docId, ex]) => {
        const known = remoteExerciseDocsMap.get(ex.n);
        if (
          known &&
          stripUpdatedAtJson(sanitizeExerciseForFirestore(known)) ===
            stripUpdatedAtJson(sanitizeExerciseForFirestore(ex))
        ) {
          remoteExerciseDocsMap.set(ex.n, ex);
          if (pendingExerciseMap.get(docId) === ex) {
            pendingExerciseMap.delete(docId);
          }
          return false;
        }
        return true;
      });
      const sdkSyncedExercises: Record<string, any>[] = [];
      const fallbackExercises: { docId: string; original: ExerciseLibraryItem; payload: Record<string, any> }[] = [];
      let quotaAbortedEx = false;

      if (exEntries.length === 0) {
        // All queued exercises matched existing remote documents
      } else if (!shouldBypassSdkWrites()) {
        await runTasksWithConcurrency(exEntries, 4, async ([docId, ex]) => {
          const payload = sanitizeExerciseForFirestore(ex);
          if (quotaAbortedEx || shouldBypassSdkWrites()) {
            fallbackExercises.push({ docId, original: ex, payload });
            return;
          }
          try {
            recordClientFirestoreOp('write', 1, 'library');
            await withWriteTimeout(setDoc(doc(getDb(), 'exercise_library', docId), payload));
            sdkWriteDegradedUntil = 0;
            sdkSyncedExercises.push(payload);
            remoteExerciseDocsMap.set(ex.n, ex);
            if (pendingExerciseMap.get(docId) === ex) {
              pendingExerciseMap.delete(docId);
            }
          } catch (err) {
            if (isQuotaExceededError(err)) {
              quotaAbortedEx = true;
              throw err;
            }
            if (isFirestoreInternalAssertionError(err)) {
              void reportFirestoreInternalFailure(err);
            } else {
              markSdkWriteDegradedIfTimeoutOrNetwork(err);
            }
            fallbackExercises.push({ docId, original: ex, payload });
          }
        });

        if (sdkSyncedExercises.length > 0) {
          for (const exBatch of chunkItemsByUtf8Bytes(sdkSyncedExercises, 1_400_000, 20)) {
            await safeFetchApiJson('/api/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ exerciseLibrary: exBatch, skipFirestore: true }),
            });
          }
        }
      } else {
        for (const [docId, ex] of exEntries) {
          fallbackExercises.push({ docId, original: ex, payload: sanitizeExerciseForFirestore(ex) });
        }
      }

      if (fallbackExercises.length > 0) {
        usedRelayFallback = true;
        const exChunks = chunkItemsByUtf8Bytes(fallbackExercises, 1_400_000, 20);
        for (const chunk of exChunks) {
          const relayRes = await safeFetchApiJson<{
            ok?: boolean;
            syncedExerciseIds?: string[];
            firestoreSynced?: boolean;
            kvSynced?: boolean;
            quotaExceeded?: boolean;
          }>(
            '/api/sync',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                exerciseLibrary: chunk.map((c) => c.payload),
                skipFirestore: isRemoteSyncQuotaBlocked(),
              }),
            },
            20_000
          );
          if (relayRes.data?.quotaExceeded) {
            if (relayRes.data?.kvSynced || relayRes.data?.ok) {
              tripQuotaCircuitBreaker();
              chunk.forEach((c) => {
                remoteExerciseDocsMap.set(c.original.n, c.original);
                if (pendingExerciseMap.get(c.docId) === c.original) {
                  pendingExerciseMap.delete(c.docId);
                }
              });
              continue;
            }
            throw new Error('resource-exhausted: quota limit exceeded');
          }
          if (relayRes.ok && (relayRes.data?.firestoreSynced || relayRes.data?.kvSynced || relayRes.data?.ok)) {
            const confirmedExIds = new Set(
              Array.isArray(relayRes.data?.syncedExerciseIds) && relayRes.data.syncedExerciseIds.length > 0
                ? relayRes.data.syncedExerciseIds
                : chunk.map((c) => c.docId)
            );
            chunk.forEach((c) => {
              if (confirmedExIds.has(c.docId)) {
                remoteExerciseDocsMap.set(c.original.n, c.original);
                if (pendingExerciseMap.get(c.docId) === c.original) {
                  pendingExerciseMap.delete(c.docId);
                }
              } else {
                hadPartialFailure = true;
              }
            });
          } else {
            hadPartialFailure = true;
          }
        }
      }
    }

    // 1e. Delete any removed /workout_templates docs
    const deletedTplIdsToRelay: string[] = [];
    if (pendingDeletedTemplateIds.size > 0) {
      await runTasksWithConcurrency(Array.from(pendingDeletedTemplateIds), 4, async (delTplId) => {
        let deletedTpl = false;
        if (!shouldBypassSdkWrites()) {
          try {
            recordClientFirestoreOp('delete', 1, 'templates');
            await withWriteTimeout(deleteDoc(doc(getDb(), 'workout_templates', delTplId)));
            deletedTpl = true;
            deletedTplIdsToRelay.push(delTplId);
          } catch (err) {
            if (isFirestoreInternalAssertionError(err)) {
              void reportFirestoreInternalFailure(err);
            } else if (isQuotaExceededError(err)) {
              throw err;
            } else {
              markSdkWriteDegradedIfTimeoutOrNetwork(err);
            }
          }
        }
        if (!deletedTpl) {
          usedRelayFallback = true;
          const delRelay = await safeFetchApiJson<{ ok?: boolean }>('/api/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              deletedTemplateIds: [delTplId],
              skipFirestore: isRemoteSyncQuotaBlocked(),
            }),
          });
          if (delRelay.ok) {
            deletedTpl = true;
          }
        }
        if (deletedTpl) {
          pendingDeletedTemplateIds.delete(delTplId);
          remoteTemplateDocsMap.delete(delTplId);
        } else {
          hadPartialFailure = true;
        }
      });
      if (deletedTplIdsToRelay.length > 0) {
        await safeFetchApiJson('/api/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deletedTemplateIds: deletedTplIdsToRelay,
            skipFirestore: true,
          }),
        });
      }
    }

    // 1f. Write dirty custom/modified workout templates to isolated /workout_templates/{id} docs
    if (pendingTemplateMap.size > 0) {
      const stripUpdatedAtJson = (obj: Record<string, any>) => {
        const { updatedAt: _omit, ...rest } = obj;
        return JSON.stringify(rest);
      };
      const tplEntries = Array.from(pendingTemplateMap.entries()).filter(([tplId, tpl]) => {
        const known = remoteTemplateDocsMap.get(tplId);
        if (
          known &&
          !(known as any).templateSummaryOnly &&
          stripUpdatedAtJson(sanitizeTemplateForFirestore(known)) ===
            stripUpdatedAtJson(sanitizeTemplateForFirestore(tpl))
        ) {
          remoteTemplateDocsMap.set(tplId, tpl);
          if (pendingTemplateMap.get(tplId) === tpl) {
            pendingTemplateMap.delete(tplId);
          }
          return false;
        }
        return true;
      });
      const sdkSyncedTemplates: Record<string, any>[] = [];
      const fallbackTemplates: { id: string; original: WorkoutTemplate; payload: Record<string, any> }[] = [];
      let quotaAbortedTpl = false;

      if (tplEntries.length === 0) {
        // All queued templates matched existing remote documents
      } else if (!shouldBypassSdkWrites()) {
        await runTasksWithConcurrency(tplEntries, 4, async ([tplId, tpl]) => {
          const payload = sanitizeTemplateForFirestore(tpl);
          if (quotaAbortedTpl || shouldBypassSdkWrites()) {
            fallbackTemplates.push({ id: tplId, original: tpl, payload });
            return;
          }
          try {
            recordClientFirestoreOp('write', 1, 'templates');
            await withWriteTimeout(setDoc(doc(getDb(), 'workout_templates', tplId), payload));
            sdkWriteDegradedUntil = 0;
            sdkSyncedTemplates.push(payload);
            remoteTemplateDocsMap.set(tplId, tpl);
            if (pendingTemplateMap.get(tplId) === tpl) {
              pendingTemplateMap.delete(tplId);
            }
          } catch (err) {
            if (isQuotaExceededError(err)) {
              quotaAbortedTpl = true;
              throw err;
            }
            if (isFirestoreInternalAssertionError(err)) {
              void reportFirestoreInternalFailure(err);
            } else {
              markSdkWriteDegradedIfTimeoutOrNetwork(err);
            }
            fallbackTemplates.push({ id: tplId, original: tpl, payload });
          }
        });

        if (sdkSyncedTemplates.length > 0) {
          for (const tplBatch of chunkItemsByUtf8Bytes(sdkSyncedTemplates, 1_400_000, 10)) {
            await safeFetchApiJson('/api/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ workoutTemplates: tplBatch, skipFirestore: true }),
            });
          }
        }
      } else {
        for (const [tplId, tpl] of tplEntries) {
          fallbackTemplates.push({ id: tplId, original: tpl, payload: sanitizeTemplateForFirestore(tpl) });
        }
      }

      if (fallbackTemplates.length > 0) {
        usedRelayFallback = true;
        const tplChunks = chunkItemsByUtf8Bytes(fallbackTemplates, 1_400_000, 10);
        for (const chunk of tplChunks) {
          const relayRes = await safeFetchApiJson<{
            ok?: boolean;
            syncedTemplateIds?: string[];
            firestoreSynced?: boolean;
            kvSynced?: boolean;
            quotaExceeded?: boolean;
          }>(
            '/api/sync',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                workoutTemplates: chunk.map((c) => c.payload),
                skipFirestore: isRemoteSyncQuotaBlocked(),
              }),
            },
            20_000
          );
          if (relayRes.data?.quotaExceeded) {
            if (relayRes.data?.kvSynced || relayRes.data?.ok) {
              tripQuotaCircuitBreaker();
              chunk.forEach((c) => {
                remoteTemplateDocsMap.set(c.id, c.original);
                if (pendingTemplateMap.get(c.id) === c.original) {
                  pendingTemplateMap.delete(c.id);
                }
              });
              continue;
            }
            throw new Error('resource-exhausted: quota limit exceeded');
          }
          if (relayRes.ok && (relayRes.data?.firestoreSynced || relayRes.data?.kvSynced || relayRes.data?.ok)) {
            const confirmedTplIds = new Set(
              Array.isArray(relayRes.data?.syncedTemplateIds) && relayRes.data.syncedTemplateIds.length > 0
                ? relayRes.data.syncedTemplateIds
                : chunk.map((c) => c.id)
            );
            chunk.forEach((c) => {
              if (confirmedTplIds.has(c.id)) {
                remoteTemplateDocsMap.set(c.id, c.original);
                if (pendingTemplateMap.get(c.id) === c.original) {
                  pendingTemplateMap.delete(c.id);
                }
              } else {
                hadPartialFailure = true;
              }
            });
          } else {
            hadPartialFailure = true;
          }
        }
      }
    }

    // Prepare main_store manifest if needed so batch relay can coalesce it in 1 round-trip
    let mainCompactedExpress: TeamStore | null = null;
    let mainFirestoreManifestJson: string | null = null;
    let mainFirestoreManifestSig: string | null = null;
    let mainSyncedViaBatch = false;
    if (pendingMainConfigSync) {
      const authoritative = getLatestStore();
      const firestoreManifest = compactMainStoreForFirestore(authoritative);
      mainFirestoreManifestJson = JSON.stringify(firestoreManifest);
      mainFirestoreManifestSig = mainManifestSignatureWithoutTimestamps(firestoreManifest);
      if (mainFirestoreManifestSig !== lastSyncedRemoteJson) {
        mainCompactedExpress = JSON.parse(mainFirestoreManifestJson) as TeamStore;
      } else {
        pendingMainConfigSync = false;
        pendingRemoteStore = null;
        try {
          localStorage.removeItem(UNSYNCED_FLAG_KEY);
        } catch {}
      }
    } else {
      pendingRemoteStore = null;
    }

    // 2. Write ONLY dirty students to isolated /students/{studentId} docs with bounded concurrency + single batch fallback
    if (pendingStudentMap.size > 0) {
      const preparedEntries: { id: string; original: Student; payload: Student }[] = [];
      Array.from(pendingStudentMap.entries()).forEach(([id, st]) => {
        const payload = prepareOutgoingStudentPayload(st);
        const payloadSig = studentSignatureWithoutTimestamp(payload);
        const knownRemote = remoteStudentDocsMap.get(id);
        const lastWrittenSig = lastConfirmedStudentWriteSig.get(id);
        const isPendingDelivery = st.lastWorkoutDelivery?.status === 'pending_cloud';
        const hasPendingStudentLoads =
          (Array.isArray(st.loadChangeLogs) && st.loadChangeLogs.some((e) => e && !e.cloudSyncedAt)) ||
          (Array.isArray(st.weeks) &&
            st.weeks.some((w) =>
              (w?.ex || []).some(
                (ex) =>
                  Boolean(ex?.studentLoadUpdatedAt) &&
                  (!ex.studentLoadSyncedAt || (ex.studentLoadUpdatedAt || '') > ex.studentLoadSyncedAt)
              )
            ));
        if (
          !isPendingDelivery &&
          !hasPendingStudentLoads &&
          ((lastWrittenSig && lastWrittenSig === payloadSig) ||
            (knownRemote &&
              !knownRemote.rosterSummaryOnly &&
              studentSignatureWithoutTimestamp(prepareOutgoingStudentPayload(knownRemote)) === payloadSig))
        ) {
          applySyncedStudentToLocalState(id, st, payload, syncedStudentIds);
          return;
        }
        if (recordDocWriteAndCheckLoop(`student:${id}`)) {
          addSyncLog({
            type: 'warn',
            source: 'writeLoopGuard',
            message: `Proteção anti-loop ativada para aluno ${st.name || id}; agrupando salvamentos repetidos.`,
          });
        }
        preparedEntries.push({ id, original: st, payload });
      });

      const sdkSucceededPayloads: Student[] = [];
      const fallbackEntries: { id: string; original: Student; payload: Student }[] = [];
      let quotaAborted = false;

      if (preparedEntries.length === 0) {
        // All queued student changes matched existing remote documents
      } else if (!shouldBypassSdkWrites()) {
        await runTasksWithConcurrency(preparedEntries, 4, async ({ id, original: st, payload }) => {
          if (quotaAborted || shouldBypassSdkWrites()) {
            fallbackEntries.push({ id, original: st, payload });
            return;
          }
          try {
            recordClientFirestoreOp('write', 1, 'students');
            await withWriteTimeout(setDoc(doc(getDb(), 'students', id), payload));
            sdkWriteDegradedUntil = 0;
            sdkSucceededPayloads.push(payload);
            applySyncedStudentToLocalState(id, st, payload, syncedStudentIds);
          } catch (err) {
            if (isQuotaExceededError(err)) {
              quotaAborted = true;
              throw err;
            }
            if (isFirestoreInternalAssertionError(err)) {
              void reportFirestoreInternalFailure(err);
            } else {
              markSdkWriteDegradedIfTimeoutOrNetwork(err);
            }
            fallbackEntries.push({ id, original: st, payload });
          }
        });

        // Warm Express cache for all SDK-synced students in byte-bounded calls
        if (sdkSucceededPayloads.length > 0) {
          for (const studentBatch of chunkItemsByUtf8Bytes(sdkSucceededPayloads, 1_400_000, 10)) {
            await safeFetchApiJson('/api/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ students: studentBatch, skipFirestore: true }),
            });
          }
        }
      } else {
        for (const item of preparedEntries) {
          fallbackEntries.push(item);
        }
      }

      // Single batched REST relay fallback for any students that timed out / skipped SDK
      if (fallbackEntries.length > 0) {
        usedRelayFallback = true;
        const entryBatches = chunkItemsByUtf8Bytes(fallbackEntries, 1_400_000, 10);
        for (let i = 0; i < entryBatches.length; i += 1) {
          const chunk = entryBatches[i];
          const includeMain = i === 0 && Boolean(mainCompactedExpress);
          const batchRes = await safeFetchApiJson<{
            ok?: boolean;
            syncedStudentIds?: string[];
            mainSynced?: boolean;
            firestoreSynced?: boolean;
            kvSynced?: boolean;
            quotaExceeded?: boolean;
          }>(
            '/api/sync',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                students: chunk.map((c) => c.payload),
                ...(includeMain && mainCompactedExpress
                  ? {
                      mainStore: mainCompactedExpress,
                      deletedStudentIds: Array.from(
                        new Set([
                          ...recentlyDeletedStudentIds.keys(),
                          ...readPersistedDeletedStudentIds(),
                        ])
                      ),
                    }
                  : {}),
                skipFirestore: vercelKvPrimaryStorage !== true && isRemoteSyncQuotaBlocked(),
              }),
            },
            20_000
          );

          if (batchRes.data?.quotaExceeded) {
            if (batchRes.data?.kvSynced || batchRes.data?.ok) {
              tripQuotaCircuitBreaker();
              chunk.forEach((c) => applySyncedStudentToLocalState(c.id, c.original, c.payload, syncedStudentIds));
              if (includeMain && mainFirestoreManifestSig) {
                mainSyncedViaBatch = true;
                lastSyncedRemoteJson = mainFirestoreManifestSig;
                pendingMainConfigSync = false;
                pendingRemoteStore = null;
                try {
                  localStorage.removeItem(UNSYNCED_FLAG_KEY);
                } catch {}
              }
              continue;
            }
            throw new Error('resource-exhausted: quota limit exceeded');
          }

          if (batchRes.ok && (batchRes.data?.firestoreSynced || batchRes.data?.kvSynced || batchRes.data?.ok)) {
            const confirmedIds = new Set(
              Array.isArray(batchRes.data?.syncedStudentIds) && batchRes.data.syncedStudentIds.length > 0
                ? batchRes.data.syncedStudentIds
                : chunk.map((c) => c.id)
            );
            chunk.forEach((c) => {
              if (confirmedIds.has(c.id)) {
                applySyncedStudentToLocalState(c.id, c.original, c.payload, syncedStudentIds);
              } else {
                hadPartialFailure = true;
              }
            });
            if (includeMain && (batchRes.data?.mainSynced || batchRes.data?.ok) && mainFirestoreManifestSig) {
              mainSyncedViaBatch = true;
              lastSyncedRemoteJson = mainFirestoreManifestSig;
              pendingMainConfigSync = false;
              pendingRemoteStore = null;
              try {
                localStorage.removeItem(UNSYNCED_FLAG_KEY);
              } catch {}
            }
          } else {
            hadPartialFailure = true;
          }
        }
      }
    }

    // 3. Write team_config/main_store if still pending (not already synced in batch above)
    if (pendingMainConfigSync && !mainSyncedViaBatch && mainCompactedExpress && mainFirestoreManifestJson) {
      const cleanFirestorePayload = JSON.parse(mainFirestoreManifestJson) as TeamStore;
      let mainWrittenDirectly = false;
      if (!shouldBypassSdkWrites()) {
        try {
          recordClientFirestoreOp('write', 1, 'main');
          await withWriteTimeout(setDoc(doc(getDb(), 'team_config', 'main_store'), cleanFirestorePayload));
          sdkWriteDegradedUntil = 0;
          mainWrittenDirectly = true;
          // Keep Express/KV cache warm without duplicating Firestore write
          await safeFetchApiJson('/api/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mainStore: mainCompactedExpress, skipFirestore: true }),
          });
        } catch (mainErr) {
          if (isFirestoreInternalAssertionError(mainErr)) {
            void reportFirestoreInternalFailure(mainErr);
          } else if (isQuotaExceededError(mainErr)) {
            void safeFetchApiJson('/api/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ mainStore: mainCompactedExpress, skipFirestore: true }),
            });
            throw mainErr;
          } else {
            markSdkWriteDegradedIfTimeoutOrNetwork(mainErr);
          }
        }
      }

      let mainWriteFailed = false;
      if (!mainWrittenDirectly) {
        usedRelayFallback = true;
        const relayMain = await safeFetchApiJson<{
          ok?: boolean;
          mainSynced?: boolean;
          firestoreSynced?: boolean;
          kvSynced?: boolean;
          quotaExceeded?: boolean;
        }>(
          '/api/sync',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mainStore: mainCompactedExpress,
              skipFirestore: vercelKvPrimaryStorage !== true && isRemoteSyncQuotaBlocked(),
            }),
          },
          20_000
        );
        if (relayMain.data?.quotaExceeded) {
          if (relayMain.data?.kvSynced || relayMain.data?.ok) {
            tripQuotaCircuitBreaker();
          } else {
            throw new Error('resource-exhausted: quota limit exceeded');
          }
        } else if (
          !relayMain.ok &&
          !relayMain.data?.ok &&
          !relayMain.data?.mainSynced &&
          !relayMain.data?.firestoreSynced &&
          !relayMain.data?.kvSynced
        ) {
          mainWriteFailed = true;
          hadPartialFailure = true;
        }
      }

      if (!mainWriteFailed) {
        if (recordDocWriteAndCheckLoop('main_store')) {
          addSyncLog({
            type: 'warn',
            source: 'writeLoopGuard',
            message: 'Proteção anti-loop ativada para configurações principais; agrupando salvamentos.',
          });
        }
        lastSyncedRemoteJson = mainFirestoreManifestSig || mainFirestoreManifestJson;
        pendingMainConfigSync = false;
        pendingRemoteStore = null;
        try {
          localStorage.removeItem(UNSYNCED_FLAG_KEY);
        } catch {}
      }
    }

    if (syncedStudentIds.length > 0) {
      const unsynced = readUnsyncedStudentIds();
      syncedStudentIds.forEach((id) => unsynced.delete(id));
      writeUnsyncedStudentIds(unsynced);
    }

    const stillPending = hasPendingSyncWork();
    if (!pendingMainConfigSync) {
      try {
        localStorage.removeItem(UNSYNCED_FLAG_KEY);
      } catch {}
    }
    if (pendingExerciseMap.size === 0 && pendingDeletedExerciseIds.size === 0) {
      writeUnsyncedLibState({ dirtyNames: [], deletedNames: [] });
    } else {
      const remainingDirty = Array.from(pendingExerciseMap.values()).map((ex) => ex.n);
      const remainingDeleted = readUnsyncedLibState().deletedNames.filter((name) =>
        pendingDeletedExerciseIds.has(getExerciseDocId(name))
      );
      writeUnsyncedLibState({ dirtyNames: remainingDirty, deletedNames: remainingDeleted });
    }
    if (pendingTemplateMap.size === 0 && pendingDeletedTemplateIds.size === 0) {
      writeUnsyncedTemplatesState({ dirtyIds: [], deletedIds: [] });
    } else {
      writeUnsyncedTemplatesState({
        dirtyIds: Array.from(pendingTemplateMap.keys()),
        deletedIds: Array.from(pendingDeletedTemplateIds),
      });
    }
    if (hadPartialFailure) {
      updateSyncStatus({
        phase: 'offline',
        hasPending: stillPending,
        connectionSource: shouldBypassSdkWrites() || usedRelayFallback ? 'server-fallback' : 'firestore',
      });
      return false;
    }
    retrySyncAttempt = 0;
    if (retrySyncTimer !== null) {
      window.clearTimeout(retrySyncTimer);
      retrySyncTimer = null;
    }
    updateSyncStatus({
      phase: stillPending ? 'idle' : 'synced',
      lastSyncedAt: new Date().toISOString(),
      hasPending: stillPending,
      connectionSource: shouldBypassSdkWrites() || usedRelayFallback ? 'server-fallback' : 'firestore',
    });
    addSyncLog({
      type: 'success',
      source: 'syncStoreToFirebase',
      message: `Nuvem sincronizada com sucesso (${syncedStudentIds.length} alunos).`,
    });
    return true;
  } catch (err) {
    addSyncLog({
      type: 'error',
      source: 'syncStoreToFirebase',
      message: `Erro na sincronização com nuvem: ${String((err as any)?.message || err)}`,
    });
    if (syncedStudentIds.length > 0) {
      const unsynced = readUnsyncedStudentIds();
      syncedStudentIds.forEach((id) => unsynced.delete(id));
      writeUnsyncedStudentIds(unsynced);
    }
    if (isFirestoreInternalAssertionError(err)) {
      void reportFirestoreInternalFailure(err);
      updateSyncStatus({ phase: 'offline', hasPending: true, connectionSource: 'local' });
      return false;
    }
    if (isQuotaExceededError(err)) {
      tripQuotaCircuitBreaker();
      console.warn('Firestore daily write quota exceeded; handing pending saves over to Express/KV cloud relay.');
      return false;
    }
    updateSyncStatus({ phase: 'offline', hasPending: true, connectionSource: 'local' });
    const code = typeof err === 'object' && err !== null ? String((err as any).code || '') : '';
    if (code === 'permission-denied') {
      retrySyncAttempt = RETRY_BACKOFF_MS.length; // Stop endless retries on fatal permission errors
      handleFirestoreError(err, OperationType.WRITE, 'students');
    }
    logFirestoreError(err, OperationType.WRITE, 'students');
    return false;
  } finally {
    remoteSyncInFlight = false;
  }
};

const MAX_SYNC_RETRIES = RETRY_BACKOFF_MS.length;

const scheduleRetryBackoffIfOnline = () => {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (retrySyncTimer !== null) return;
  if (!hasPendingSyncWork()) return;
  if (retrySyncAttempt >= MAX_SYNC_RETRIES) return;
  const delay = RETRY_BACKOFF_MS[Math.min(retrySyncAttempt, RETRY_BACKOFF_MS.length - 1)];
  retrySyncAttempt += 1;
  retrySyncTimer = window.setTimeout(() => {
    retrySyncTimer = null;
    if (hasPendingStoreWork()) {
      void flushPendingStoreSync();
    }
  }, delay);
};

const flushPendingStoreSyncInternal = async (): Promise<boolean> => {
  if (inFlightSyncPromise) {
    if (storeMutationSeq > activeFlushStartSeq && hasPendingStoreWork()) {
      followupFlushNeeded = true;
    }
    return inFlightSyncPromise;
  }

  if (typeof window !== 'undefined') {
    if (remoteSyncTimer !== null) {
      window.clearTimeout(remoteSyncTimer);
      remoteSyncTimer = null;
    }
    if (followupFlushTimer !== null) {
      window.clearTimeout(followupFlushTimer);
      followupFlushTimer = null;
    }
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    updateSyncStatus({ phase: 'offline', hasPending: hasPendingSyncWork(), connectionSource: 'local' });
    return false;
  }

  activeFlushStartSeq = storeMutationSeq;
  followupFlushNeeded = false;
  let lastFlushOk = false;

  const runFlush = async (): Promise<boolean> => {
    const latest = getLatestStore();
    if (!pendingHydratedFromLocal) {
      hydratePendingSyncFromLocalStorage(latest);
    }

    if (!hasPendingStoreWork()) {
      updateSyncStatus({
        phase: 'synced',
        hasPending: hasPendingSyncWork(),
        connectionSource: shouldBypassSdkWrites() ? 'server-fallback' : 'firestore',
      });
      return true;
    }

    if (vercelKvPrimaryStorage !== true && isRemoteSyncQuotaBlocked()) {
      const cacheOk = await syncPendingToExpressCacheOnly();
      if (!cacheOk) {
        scheduleRetryBackoffIfOnline();
      }
      return cacheOk;
    }

    // Single unified pass: Firestore SDK (concurrent) + batched REST fallback (no double loops)
    const ok = await syncStoreToFirebase(latest);
    if (!ok) {
      if (vercelKvPrimaryStorage !== true && isRemoteSyncQuotaBlocked() && hasPendingStoreWork()) {
        const cacheOk = await syncPendingToExpressCacheOnly();
        if (!cacheOk) {
          scheduleRetryBackoffIfOnline();
        }
        return cacheOk;
      }
      scheduleRetryBackoffIfOnline();
    }
    return ok;
  };

  inFlightSyncPromise = runFlush()
    .then((ok) => {
      lastFlushOk = ok;
      return ok;
    })
    .finally(() => {
      const hadNewMutations = followupFlushNeeded || storeMutationSeq > activeFlushStartSeq;
      followupFlushNeeded = false;
      inFlightSyncPromise = null;
      const stillHasStoreWork = hasPendingStoreWork();
      if (!stillHasStoreWork && currentSyncStatus.phase === 'syncing') {
        updateSyncStatus({
          phase: 'synced',
          hasPending: hasPendingSyncWork(),
        });
      }
      if (
        lastFlushOk &&
        hadNewMutations &&
        stillHasStoreWork &&
        (typeof navigator === 'undefined' || navigator.onLine !== false)
      ) {
        if (typeof window === 'undefined') {
          void flushPendingStoreSyncInternal();
        } else if (followupFlushTimer === null) {
          const delayMs = isAnyDocInWriteLoopCooldown()
            ? WRITE_LOOP_COOLDOWN_MS
            : FOLLOWUP_FLUSH_DELAY_MS;
          followupFlushTimer = window.setTimeout(() => {
            followupFlushTimer = null;
            if (!inFlightSyncPromise && hasPendingStoreWork()) {
              void flushPendingStoreSyncInternal();
            }
          }, delayMs);
        }
      }
    });
  return inFlightSyncPromise;
};

export const flushPendingStoreSync = async (): Promise<boolean> => flushPendingStoreSyncInternal();

export const reconnectAndSyncNow = async (
  onUpdate?: (store: TeamStore) => void,
  options?: { manual?: boolean }
): Promise<RefreshStoreResult> => {
  retrySyncAttempt = 0;
  if (retrySyncTimer !== null) {
    window.clearTimeout(retrySyncTimer);
    retrySyncTimer = null;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    updateSyncStatus({ phase: 'offline', connectionSource: 'local' });
    return { ok: false, reason: 'offline' };
  }
  let canForceFirestore = true;
  if (isRemoteSyncQuotaBlocked()) {
    canForceFirestore = false;
    if (options?.manual) {
      const probe = await probeFirestoreRecovery();
      if (probe.ok) {
        quotaCooldownMs = INITIAL_QUOTA_COOLDOWN_MS;
        clearPersistedQuotaBackoffMs();
        quotaToastShown = false;
        requeueFirestoreBackfillIfNeeded();
        if (activeStoreListenerCallback) {
          attachStoreListeners(storeSubToken, activeStoreListenerCallback, activeFilterStudentId);
        }
        canForceFirestore = true;
      }
    }
  }
  const result = await refreshStoreFromServer(onUpdate, {
    force: canForceFirestore,
    filterStudentId: activeFilterStudentId,
  });
  if (options?.manual && result.ok && result.store) {
    void saveServerBackup(result.store).then((backup) => {
      if (!backup.ok) console.warn('Falha ao salvar backup manual no servidor:', backup.error);
    });
  }
  return result;
};

export interface RefreshStoreResult {
  ok: boolean;
  updated?: boolean;
  flushedLocal?: boolean;
  store?: TeamStore;
  reason?: 'quota' | 'offline' | 'error';
  source?: 'firestore' | 'vercel-api';
}

export const refreshStoreFromServer = async (
  onUpdate?: (store: TeamStore) => void,
  options?: { force?: boolean; filterStudentId?: string | null }
): Promise<RefreshStoreResult> => {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    updateSyncStatus({ phase: 'offline', connectionSource: 'local' });
    return { ok: false, reason: 'offline' };
  }

  const now = Date.now();
  if (!options?.force && now - lastServerRefreshAt < AUTO_REFRESH_MIN_INTERVAL_MS && inFlightServerRefreshPromise) {
    return inFlightServerRefreshPromise;
  }

  if (inFlightServerRefreshPromise && !options?.force) {
    return inFlightServerRefreshPromise;
  }

  const scopedId = options?.filterStudentId ?? activeFilterStudentId;

  const runRefresh = async (): Promise<RefreshStoreResult> => {
    lastServerRefreshAt = Date.now();
    let flushedLocal = false;

    if (hasPendingStoreWork()) {
      flushedLocal = await flushPendingStoreSync();
    }

    const isForced = Boolean(options?.force && !isRemoteSyncQuotaBlocked());
    const url = scopedId
      ? `/api/sync?studentId=${encodeURIComponent(scopedId)}${isForced ? '&fresh=1' : ''}`
      : `/api/sync${isForced ? '?fresh=1' : ''}`;
    const res = await safeFetchApiJson<{
      ok?: boolean;
      mainStore?: Partial<TeamStore> | null;
      students?: Student[];
      pendingStudents?: PendingStudent[];
      exerciseLibrary?: ExerciseLibraryItem[];
      workoutTemplates?: WorkoutTemplate[];
      deletedStudentIds?: string[];
      syncedAt?: string;
    }>(url, undefined, 10000);

    if (!res.ok || !res.data) {
      addSyncLog({
        type: 'error',
        source: 'refreshStoreFromServer',
        message: 'Falha ao buscar dados do servidor (/api/sync).',
      });
      updateSyncStatus({
        phase: 'offline',
        hasPending: hasPendingSyncWork(),
        connectionSource: 'local',
      });
      return { ok: false, flushedLocal, reason: 'offline' };
    }

    const serverMain = res.data.mainStore || null;
    const serverStudents = Array.isArray(res.data.students) ? res.data.students : [];
    const serverPending = Array.isArray(res.data.pendingStudents) ? res.data.pendingStudents : [];
    const serverExerciseLibrary = Array.isArray(res.data.exerciseLibrary) ? res.data.exerciseLibrary : [];
    const serverWorkoutTemplates = Array.isArray(res.data.workoutTemplates) ? res.data.workoutTemplates : [];
    const serverDeletedIds = new Set<string>(
      Array.isArray(res.data.deletedStudentIds)
        ? res.data.deletedStudentIds.map((id) => String(id || '').trim()).filter(Boolean)
        : []
    );

    // Seed Express disk cache automatically on first boot if server has no data yet and local store exists
    if (!scopedId && !serverMain && serverStudents.length === 0) {
      const localStore = getLatestStore();
      const customEx = getCustomExerciseLibraryItems(localStore);
      const customTpls = getCustomOrModifiedTemplates(localStore);
      if ((localStore.students || []).length > 0 || customEx.length > 0 || customTpls.length > 0) {
        const manifest = compactMainStoreForFirestore(localStore);
        const studentBatches = chunkItemsByUtf8Bytes(
          localStore.students.map((st) => prepareOutgoingStudentPayload(st)),
          1_400_000,
          10
        );
        const exBatches = chunkItemsByUtf8Bytes(
          customEx.map(sanitizeExerciseForFirestore),
          1_400_000,
          20
        );
        const tplBatches = chunkItemsByUtf8Bytes(
          customTpls.map(sanitizeTemplateForFirestore),
          1_400_000,
          10
        );
        let sentMain = false;
        const skipFsPush = vercelKvPrimaryStorage !== true && isRemoteSyncQuotaBlocked();
        for (const batch of studentBatches) {
          await safeFetchApiJson('/api/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...(!sentMain ? { mainStore: manifest } : {}),
              students: batch,
              skipFirestore: skipFsPush,
            }),
          });
          sentMain = true;
        }
        for (const batch of exBatches) {
          await safeFetchApiJson('/api/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...(!sentMain ? { mainStore: manifest } : {}),
              exerciseLibrary: batch,
              skipFirestore: skipFsPush,
            }),
          });
          sentMain = true;
        }
        for (const batch of tplBatches) {
          await safeFetchApiJson('/api/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...(!sentMain ? { mainStore: manifest } : {}),
              workoutTemplates: batch,
              skipFirestore: skipFsPush,
            }),
          });
          sentMain = true;
        }
        if (!sentMain) {
          await safeFetchApiJson('/api/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mainStore: manifest,
              skipFirestore: skipFsPush,
            }),
          });
        }
        updateSyncStatus({
          phase: 'synced',
          lastSyncedAt: new Date().toISOString(),
          hasPending: hasPendingSyncWork(),
          connectionSource: 'server-fallback',
        });
        if (onUpdate) onUpdate(localStore);
        return { ok: true, updated: false, flushedLocal: true, store: localStore, source: 'vercel-api' };
      }
    }

    if (serverMain) {
      lastRemoteMainStoreRaw = serverMain;
      addSyncLog({
        type: 'success',
        source: 'refreshStoreFromServer',
        message: `Servidor sincronizado com sucesso (${serverStudents.length} alunos carregados).`,
      });
    }

    if (!scopedId) {
      remoteStudentDocsMap.clear();
      remotePendingDocsMap.clear();
      remoteExerciseDocsMap.clear();
      remoteTemplateDocsMap.clear();
    } else {
      serverDeletedIds.forEach((delId) => remoteStudentDocsMap.delete(delId));
    }

    serverStudents.forEach((st) => {
      if (
        st?.id &&
        !pendingDeletedStudentIds.has(st.id) &&
        !recentlyDeletedStudentIds.has(st.id) &&
        !serverDeletedIds.has(st.id)
      ) {
        remoteStudentDocsMap.set(st.id, st);
      }
    });
    serverPending.forEach((p) => {
      if (p?.id && !pendingDeletedPendingIds.has(p.id) && !recentlyProcessedPendingIds.has(p.id)) {
        remotePendingDocsMap.set(p.id, p);
      }
    });
    serverExerciseLibrary.forEach((ex) => {
      if (ex?.n && !pendingDeletedExerciseIds.has(getExerciseDocId(ex.n))) {
        remoteExerciseDocsMap.set(ex.n, ex);
      }
    });
    serverWorkoutTemplates.forEach((tpl) => {
      if (tpl?.id && !pendingDeletedTemplateIds.has(tpl.id)) {
        remoteTemplateDocsMap.set(tpl.id, tpl);
      }
    });

    const merged = buildMergedRemoteStore(lastRemoteMainStoreRaw, remoteStudentDocsMap, serverDeletedIds);

    // Warm Express cache only (skipFirestore: true) when Express missed local records;
    // never perform read-triggered Firestore write-backs from a GET refresh.
    if (!scopedId && (merged.students.length > 0 || (merged.templates || []).length > 0)) {
      const serverIds = new Set<string>();
      (serverMain?.students || []).forEach((s) => {
        if (s?.id) serverIds.add(s.id);
      });
      serverStudents.forEach((s) => {
        if (s?.id) serverIds.add(s.id);
      });
      const missingOnServer = merged.students.filter(
        (s) => s?.id && !serverIds.has(s.id) && !serverDeletedIds.has(s.id) && !pendingDeletedStudentIds.has(s.id)
      );
      const serverTemplateIds = new Set(
        serverWorkoutTemplates.map((t) => t?.id).filter((id): id is string => Boolean(id))
      );
      const missingTemplates = getCustomOrModifiedTemplates(merged).filter(
        (tpl) => tpl?.id && !serverTemplateIds.has(tpl.id) && !pendingDeletedTemplateIds.has(tpl.id)
      );
      if (missingOnServer.length > 0 || missingTemplates.length > 0) {
        const manifest = compactMainStoreForFirestore(merged);
        const compactedMissing = missingOnServer.map((st) => prepareOutgoingStudentPayload(st));
        const missingTemplatePayloads = missingTemplates.map(sanitizeTemplateForFirestore);
        const studentBatches = chunkItemsByUtf8Bytes(compactedMissing, 1_400_000, 10);
        const tplBatches = chunkItemsByUtf8Bytes(missingTemplatePayloads, 1_400_000, 10);
        let sentManifest = false;
        let pushAllOk = true;
        const skipFsPush = vercelKvPrimaryStorage !== true && isRemoteSyncQuotaBlocked();

        for (const batch of studentBatches) {
          const pushRes = await safeFetchApiJson<{
            ok?: boolean;
            firestoreSynced?: boolean;
            kvSynced?: boolean;
          }>('/api/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...(!sentManifest ? { mainStore: manifest } : {}),
              students: batch,
              skipFirestore: skipFsPush,
            }),
          });
          sentManifest = true;
          if (pushRes.ok && (pushRes.data?.firestoreSynced || pushRes.data?.kvSynced)) {
            batch.forEach((st) => remoteStudentDocsMap.set(st.id, st));
          } else {
            pushAllOk = false;
          }
        }
        for (const batch of tplBatches) {
          const pushRes = await safeFetchApiJson<{
            ok?: boolean;
            firestoreSynced?: boolean;
            kvSynced?: boolean;
          }>('/api/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...(!sentManifest ? { mainStore: manifest } : {}),
              workoutTemplates: batch,
              skipFirestore: skipFsPush,
            }),
          });
          sentManifest = true;
          if (!(pushRes.ok && (pushRes.data?.firestoreSynced || pushRes.data?.kvSynced))) {
            pushAllOk = false;
          }
        }
        if (pushAllOk) {
          lastRemoteMainStoreRaw = manifest;
          lastSyncedExpressMainJson = JSON.stringify(manifest);
          missingTemplates.forEach((tpl) => remoteTemplateDocsMap.set(tpl.id, tpl));
        }
      }
    }

    const deduplicated = dedupeStudentsList(merged.students);
    let finalMerged = merged;
    if (deduplicated.droppedIds.length > 0) {
      finalMerged = {
        ...merged,
        students: deduplicated.students,
        studentIds: deduplicated.students.map((s) => String(s.id)),
      };
      deduplicated.droppedIds.forEach((duplicateId) => {
        serverDeletedIds.add(duplicateId);
        remoteStudentDocsMap.delete(duplicateId);
        pendingDeletedStudentIds.add(duplicateId);
        void safeFetchApiJson(
          `/api/students/${encodeURIComponent(duplicateId)}?skipFirestore=0`,
          { method: 'DELETE', keepalive: true }
        );
      });
    }

    const prevJson = lastPersistedStoreJson ?? JSON.stringify(getLatestStore());
    const nextJson = JSON.stringify(finalMerged);
    const updated = prevJson !== nextJson;

    if (updated) {
      persistLocalStoreSnapshot(finalMerged, pendingMainConfigSync);
      if (onUpdate) onUpdate(finalMerged);
      if (activeStoreListenerCallback && activeStoreListenerCallback !== onUpdate) {
        activeStoreListenerCallback(finalMerged);
      }
    } else {
      latestAuthoritativeStore = finalMerged;
    }

    const stillPending = hasPendingSyncWork();
    updateSyncStatus({
      phase: stillPending ? (remoteSyncInFlight ? 'syncing' : 'idle') : 'synced',
      lastSyncedAt: res.data.syncedAt || new Date().toISOString(),
      hasPending: stillPending,
      connectionSource: 'server-fallback',
    });

    return {
      ok: true,
      updated,
      flushedLocal,
      store: finalMerged,
      source: 'vercel-api',
    };
  };

  const p = runRefresh().finally(() => {
    if (inFlightServerRefreshPromise === p) {
      inFlightServerRefreshPromise = null;
    }
  });
  inFlightServerRefreshPromise = p;
  return p;
};

let activeStoreListenerCallback: ((store: TeamStore) => void) | null = null;

if (typeof window !== 'undefined') {
  const flushOnLifecycleExit = () => {
    if (!hasPendingSyncWork()) return;
    const now = Date.now();
    if (now - lastLifecycleFlushAt < 3000) return;
    lastLifecycleFlushAt = now;
    // Best-effort keepalive relay for dirty student docs so mobile tab closes don't drop saved workout loads
    if (
      pendingStudentMap.size > 0 &&
      typeof fetch !== 'undefined' &&
      (typeof navigator === 'undefined' || navigator.onLine !== false)
    ) {
      pendingStudentMap.forEach((st, id) => {
        try {
          let payload = prepareOutgoingStudentPayload(st);
          const skipFs = vercelKvPrimaryStorage !== true && isRemoteSyncQuotaBlocked();
          let body = JSON.stringify({
            student: payload,
            skipFirestore: skipFs,
          });
          if (
            getUtf8ByteLength(body) >= 58_000 &&
            typeof payload.photo === 'string' &&
            payload.photo.startsWith('data:image/')
          ) {
            payload = { ...payload, photo: null };
            body = JSON.stringify({
              student: payload,
              skipFirestore: skipFs,
            });
          }
          const canKeepalive = getUtf8ByteLength(body) < 60_000;
          void fetch(`/api/students/${encodeURIComponent(id)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body,
            ...(canKeepalive ? { keepalive: true } : {}),
          }).catch(() => {});
        } catch {}
      });
    }
    void flushPendingStoreSync();
  };
  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushOnLifecycleExit();
    }
  });
  window.addEventListener('pagehide', flushOnLifecycleExit);
  window.addEventListener('beforeunload', flushOnLifecycleExit);
  window.addEventListener('offline', () => {
    updateSyncStatus({ phase: 'offline', connectionSource: 'local' });
  });
  window.addEventListener('online', () => {
    retrySyncAttempt = 0;
    if (retrySyncTimer !== null) {
      window.clearTimeout(retrySyncTimer);
      retrySyncTimer = null;
    }
    if (hasPendingSyncWork()) {
      void flushPendingStoreSync();
    }
  });
}

let storeSubToken = 0;
let activeStoreUnsubs: (() => void)[] = [];
let storeFallbackPollTimer: number | null = null;

const detachStoreSdkListeners = (callUnsub: boolean) => {
  if (storeFallbackPollTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(storeFallbackPollTimer);
    storeFallbackPollTimer = null;
  }
  const toClose = activeStoreUnsubs;
  activeStoreUnsubs = [];
  if (callUnsub && !isFirestoreSdkUnavailable()) {
    toClose.forEach((fn) => {
      try {
        fn();
      } catch {}
    });
  }
};

const startStoreRestFallbackPolling = (
  onUpdate: (store: TeamStore) => void,
  filterStudentId?: string | null,
  options?: { skipImmediate?: boolean }
) => {
  if (typeof window === 'undefined') return;
  if (storeFallbackPollTimer !== null) {
    window.clearInterval(storeFallbackPollTimer);
  }
  if (!options?.skipImmediate) {
    void refreshStoreFromServer(onUpdate, { force: false, filterStudentId });
  }
  storeFallbackPollTimer = window.setInterval(() => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (isLocalSyncBusy()) return;
    void refreshStoreFromServer(onUpdate, { force: false, filterStudentId });
  }, vercelKvPrimaryStorage === true
    ? filterStudentId
      ? 20_000
      : 30_000
    : isQuotaSaverModeEnabled()
      ? 180_000
      : 120_000);
};

const attachStoreListeners = (
  token: number,
  onUpdate: (store: TeamStore) => void,
  filterStudentId?: string | null
) => {
  detachStoreSdkListeners(true);
  if (token !== storeSubToken) return;

  if (vercelKvPrimaryStorage === true || isFirestoreSdkUnavailable() || isQuotaSaverModeEnabled()) {
    if (isQuotaSaverModeEnabled()) {
      void pauseFirestoreNetwork();
    }
    startStoreRestFallbackPolling(onUpdate, filterStudentId, { skipImmediate: isQuotaSaverModeEnabled() });
    return;
  }

  const emitMergedFromRemote = () => {
    if (token !== storeSubToken) return;
    markFirestoreSnapshotReceived();
    lastSnapshotSuccessAt = Date.now();
    const merged = buildMergedRemoteStore(lastRemoteMainStoreRaw, remoteStudentDocsMap);
    const stillPending = hasPendingSyncWork();

    updateSyncStatus({
      phase: remoteSyncInFlight
        ? 'syncing'
        : stillPending
        ? currentSyncStatus.phase === 'offline'
          ? 'offline'
          : 'idle'
        : 'synced',
      lastSyncedAt: new Date().toISOString(),
      hasPending: stillPending,
      connectionSource: 'firestore',
    });

    const prevJson = lastPersistedStoreJson ?? JSON.stringify(getLatestStore());
    const nextJson = JSON.stringify(merged);
    if (prevJson === nextJson) {
      latestAuthoritativeStore = merged;
      return;
    }

    // buildMergedRemoteStore already preserves dirty local students and dirty main config,
    // so emitting incoming remote updates for other docs never clobbers unsaved local edits.
    persistLocalStoreSnapshot(merged, pendingMainConfigSync);
    onUpdate(merged);
  };

  const currentDb = getDb();
  const inFlightStudentHydrations = new Set<string>();

  const hydrateMissingStudentsFromFirestore = async (candidateIds: string[]) => {
    if (token !== storeSubToken || filterStudentId) return;
    if (isRemoteSyncQuotaBlocked() || isFirestoreSdkUnavailable() || isQuotaSaverModeEnabled()) return;
    const now = Date.now();
    const missingIds = candidateIds.filter((id) => {
      if (!id || inFlightStudentHydrations.has(id)) return false;
      if (pendingDeletedStudentIds.has(id) || recentlyDeletedStudentIds.has(id)) return false;
      const failedAt = failedStudentHydrationAt.get(id);
      if (failedAt && now - failedAt < HYDRATION_NEGATIVE_TTL_MS) return false;
      const existing = remoteStudentDocsMap.get(id);
      return !existing || Boolean(existing.rosterSummaryOnly);
    });
    if (missingIds.length === 0) return;

    missingIds.forEach((id) => inFlightStudentHydrations.add(id));
    let anyHydrated = false;
    try {
      for (let i = 0; i < missingIds.length; i += 4) {
        if (token !== storeSubToken || isRemoteSyncQuotaBlocked()) break;
        const batchIds = missingIds.slice(i, i + 4);
        await Promise.all(
          batchIds.map(async (id) => {
            let confirmedMissingInFirestore = false;
            try {
              recordClientFirestoreOp('read', 1, 'students');
              const snap = await getDoc(doc(getDb(), 'students', id));
              if (snap.exists()) {
                const stData = snap.data() as Student;
                if (stData?.id && !stData.rosterSummaryOnly) {
                  remoteStudentDocsMap.set(stData.id, stData);
                  failedStudentHydrationAt.delete(id);
                  anyHydrated = true;
                  return;
                }
              } else {
                confirmedMissingInFirestore = true;
              }
            } catch (err) {
              if (isQuotaExceededError(err)) {
                tripQuotaCircuitBreaker();
                return;
              }
            }
            // Fallback to single-student Express cache endpoint (skip Firestore re-read if SDK already confirmed 404)
            const apiRes = await safeFetchApiJson<{ ok?: boolean; student?: Student }>(
              `/api/students/${encodeURIComponent(id)}${confirmedMissingInFirestore ? '?cacheOnly=1' : ''}`
            );
            if (apiRes.ok && apiRes.data?.student && !apiRes.data.student.rosterSummaryOnly) {
              remoteStudentDocsMap.set(apiRes.data.student.id, apiRes.data.student);
              failedStudentHydrationAt.delete(id);
              anyHydrated = true;
            } else {
              // Negative cache: stop endlessly re-querying ghost/unhydratable student IDs on every snapshot
              failedStudentHydrationAt.set(id, Date.now());
            }
          })
        );
      }
      if (anyHydrated && token === storeSubToken) {
        emitMergedFromRemote();
      }
    } finally {
      missingIds.forEach((id) => inFlightStudentHydrations.delete(id));
    }
  };

  const unsubMain = onSnapshot(
    doc(currentDb, 'team_config', 'main_store'),
    (snapshot) => {
      if (token !== storeSubToken) return;
      if (!snapshot.exists()) return;
      if (snapshot.metadata.hasPendingWrites) return;
      if (!snapshot.metadata.fromCache) {
        recordClientFirestoreOp('read', 1, 'main');
      }

      lastRemoteMainStoreRaw = snapshot.data() as Partial<TeamStore>;
      try {
        const normalizedMain = normalizeStore(lastRemoteMainStoreRaw);
        lastSyncedRemoteJson = mainManifestSignatureWithoutTimestamps(
          compactMainStoreForFirestore(normalizedMain)
        );
      } catch {}

      const manifestIds = Array.from(
        new Set([
          ...(Array.isArray(lastRemoteMainStoreRaw?.studentIds) ? lastRemoteMainStoreRaw!.studentIds : []),
          ...(Array.isArray(lastRemoteMainStoreRaw?.students)
            ? lastRemoteMainStoreRaw!.students.map((s) => s?.id).filter(Boolean)
            : []),
        ])
      ).map((id) => String(id));

      emitMergedFromRemote();
      if (!filterStudentId && manifestIds.length > 0) {
        void hydrateMissingStudentsFromFirestore(manifestIds);
      }
    },
    (error) => {
      if (isFirestoreInternalAssertionError(error)) {
        void reportFirestoreInternalFailure(error);
        return;
      }
      if (isQuotaExceededError(error)) {
        tripQuotaCircuitBreaker();
        return;
      }
      if (isConnectionError(error) || String(error).toLowerCase().includes('not-found')) {
        startStoreRestFallbackPolling(onUpdate, filterStudentId);
        return;
      }
      logFirestoreError(error, OperationType.GET, 'team_config/main_store');
    }
  );

  // If filtered to a specific student (athlete view), listen ONLY to that student's doc
  // This drastically reduces Firestore read quota and avoids downloading all students across devices
  const unsubStudents = filterStudentId
    ? onSnapshot(
        doc(currentDb, 'students', filterStudentId),
        (snapshot) => {
          if (token !== storeSubToken) return;
          if (snapshot.metadata.hasPendingWrites) return;
          if (!snapshot.exists()) return;
          if (!snapshot.metadata.fromCache) {
            recordClientFirestoreOp('read', 1, 'students');
          }

          const stData = snapshot.data() as Student;
          if (stData && stData.id) {
            remoteStudentDocsMap.set(stData.id, stData);
            emitMergedFromRemote();
          }
        },
        (error) => {
          if (isFirestoreInternalAssertionError(error)) {
            void reportFirestoreInternalFailure(error);
            return;
          }
          if (isQuotaExceededError(error)) {
            tripQuotaCircuitBreaker();
            return;
          }
          if (isConnectionError(error) || String(error).toLowerCase().includes('not-found')) {
            startStoreRestFallbackPolling(onUpdate, filterStudentId);
            return;
          }
          logFirestoreError(error, OperationType.GET, `students/${filterStudentId}`);
        }
      )
    : onSnapshot(
        collection(currentDb, 'students'),
        (snapshot) => {
          if (token !== storeSubToken) return;
          if (snapshot.metadata.hasPendingWrites) return;
          if (snapshot.empty && remoteStudentDocsMap.size === 0) return;
          if (!snapshot.metadata.fromCache) {
            const changes = snapshot.docChanges().length;
            recordClientFirestoreOp('read', Math.max(1, changes), 'students');
          }

          snapshot.forEach((d) => {
            const stData = d.data() as Student;
            if (stData && stData.id && !stData.rosterSummaryOnly) {
              remoteStudentDocsMap.set(stData.id, stData);
            }
          });
          emitMergedFromRemote();
        },
        (error) => {
          if (isFirestoreInternalAssertionError(error)) {
            void reportFirestoreInternalFailure(error);
            return;
          }
          if (isQuotaExceededError(error)) {
            tripQuotaCircuitBreaker();
            return;
          }
          const code = typeof error === 'object' && error !== null ? String((error as any).code || '') : '';
          if (code === 'permission-denied') {
            // Single-doc hydration via team_config/main_store studentIds handles full roster if collection list is restricted
            const fallbackIds = Array.from(
              new Set([
                ...(Array.isArray(lastRemoteMainStoreRaw?.studentIds) ? lastRemoteMainStoreRaw!.studentIds : []),
                ...(Array.isArray(lastRemoteMainStoreRaw?.students)
                  ? lastRemoteMainStoreRaw!.students.map((s) => s?.id).filter(Boolean)
                  : []),
              ])
            ).map((id) => String(id));
            if (fallbackIds.length > 0) {
              void hydrateMissingStudentsFromFirestore(fallbackIds);
            }
            return;
          }
          if (isConnectionError(error) || String(error).toLowerCase().includes('not-found')) {
            startStoreRestFallbackPolling(onUpdate, filterStudentId);
            return;
          }
          logFirestoreError(error, OperationType.LIST, 'students');
        }
      );

  const unsubPending = !filterStudentId
    ? onSnapshot(
        collection(currentDb, 'pending_students'),
        (snapshot) => {
          if (token !== storeSubToken) return;
          if (snapshot.metadata.hasPendingWrites) return;
          if (!snapshot.metadata.fromCache) {
            const changes = snapshot.docChanges().length;
            recordClientFirestoreOp('read', Math.max(1, changes), 'pending');
          }
          remotePendingDocsMap.clear();
          snapshot.forEach((d) => {
            const pData = d.data() as PendingStudent;
            if (pData && pData.id) {
              remotePendingDocsMap.set(pData.id, pData);
            }
          });
          emitMergedFromRemote();
        },
        (error) => {
          if (isFirestoreInternalAssertionError(error)) {
            void reportFirestoreInternalFailure(error);
            return;
          }
          if (isQuotaExceededError(error)) {
            tripQuotaCircuitBreaker();
            return;
          }
          const code = typeof error === 'object' && error !== null ? String((error as any).code || '') : '';
          if (code === 'permission-denied') {
            return;
          }
          if (!isConnectionError(error)) {
            logFirestoreError(error, OperationType.LIST, 'pending_students');
          }
        }
      )
    : () => {};

  const unsubExerciseLib = !filterStudentId
    ? onSnapshot(
        collection(currentDb, 'exercise_library'),
        (snapshot) => {
          if (token !== storeSubToken) return;
          if (snapshot.metadata.hasPendingWrites) return;
          if (snapshot.empty && remoteExerciseDocsMap.size === 0) return;
          if (!snapshot.metadata.fromCache) {
            const changes = snapshot.docChanges().length;
            recordClientFirestoreOp('read', Math.max(1, changes), 'library');
          }

          remoteExerciseDocsMap.clear();
          snapshot.forEach((d) => {
            const exData = d.data() as ExerciseLibraryItem & { id?: string; updatedAt?: string };
            if (exData && exData.n && !pendingDeletedExerciseIds.has(getExerciseDocId(exData.n))) {
              remoteExerciseDocsMap.set(exData.n, exData);
            }
          });
          emitMergedFromRemote();
        },
        (error) => {
          if (isFirestoreInternalAssertionError(error)) {
            void reportFirestoreInternalFailure(error);
            return;
          }
          if (isQuotaExceededError(error)) {
            tripQuotaCircuitBreaker();
            return;
          }
          const code = typeof error === 'object' && error !== null ? String((error as any).code || '') : '';
          if (code === 'permission-denied') {
            return;
          }
          if (!isConnectionError(error)) {
            logFirestoreError(error, OperationType.LIST, 'exercise_library');
          }
        }
      )
    : () => {};

  const unsubWorkoutTemplates = !filterStudentId
    ? onSnapshot(
        collection(currentDb, 'workout_templates'),
        (snapshot) => {
          if (token !== storeSubToken) return;
          if (snapshot.metadata.hasPendingWrites) return;
          if (snapshot.empty && remoteTemplateDocsMap.size === 0) return;
          if (!snapshot.metadata.fromCache) {
            const changes = snapshot.docChanges().length;
            recordClientFirestoreOp('read', Math.max(1, changes), 'templates');
          }

          remoteTemplateDocsMap.clear();
          snapshot.forEach((d) => {
            const tplData = d.data() as WorkoutTemplate & { templateSummaryOnly?: boolean };
            if (tplData && tplData.id && !tplData.templateSummaryOnly && !pendingDeletedTemplateIds.has(tplData.id)) {
              remoteTemplateDocsMap.set(tplData.id, tplData);
            }
          });
          emitMergedFromRemote();
        },
        (error) => {
          if (isFirestoreInternalAssertionError(error)) {
            void reportFirestoreInternalFailure(error);
            return;
          }
          if (isQuotaExceededError(error)) {
            tripQuotaCircuitBreaker();
            return;
          }
          const code = typeof error === 'object' && error !== null ? String((error as any).code || '') : '';
          if (code === 'permission-denied') {
            return;
          }
          if (!isConnectionError(error)) {
            logFirestoreError(error, OperationType.LIST, 'workout_templates');
          }
        }
      )
    : () => {};

  activeStoreUnsubs = [unsubMain, unsubStudents, unsubPending, unsubExerciseLib, unsubWorkoutTemplates];
};

registerFirestoreLifecycleHandlers({
  onBeforeReset: () => {
    // Do NOT invoke SDK unsub on a poisoned AsyncQueue (avoids cascading b815 errors)
    detachStoreSdkListeners(false);
  },
  onRecovered: () => {
    if (activeStoreListenerCallback) {
      attachStoreListeners(storeSubToken, activeStoreListenerCallback, activeFilterStudentId);
    }
  },
  onPermanentFallback: () => {
    if (activeStoreListenerCallback) {
      startStoreRestFallbackPolling(activeStoreListenerCallback, activeFilterStudentId);
    }
  },
});

export const subscribeToFirebaseStore = (
  onUpdate: (store: TeamStore) => void,
  filterStudentId?: string | null
) => {
  activeStoreListenerCallback = onUpdate;
  activeFilterStudentId = filterStudentId ?? null;
  storeSubToken += 1;
  const myToken = storeSubToken;
  const latest = getLatestStore();
  if (latest) onUpdate(latest);
  if (typeof window !== 'undefined') {
    void isVercelKvPrimaryStorage().then(() => {
      if (myToken !== storeSubToken) return;
      if (!isRemoteSyncQuotaBlocked()) {
        attachStoreListeners(myToken, onUpdate, activeFilterStudentId);
      } else {
        void pauseFirestoreNetwork();
        startStoreRestFallbackPolling(onUpdate, activeFilterStudentId, { skipImmediate: true });
        scheduleQuotaProbe(Math.max(getRemainingQuotaBlockMs(), INITIAL_QUOTA_COOLDOWN_MS) + 2000);
      }
    });
  }
  return () => {
    if (activeStoreListenerCallback === onUpdate) {
      activeStoreListenerCallback = null;
    }
    if (storeSubToken === myToken) {
      detachStoreSdkListeners(true);
    }
  };
};

const scheduleRemoteFlush = (immediate?: boolean) => {
  const quotaBlocked = isRemoteSyncQuotaBlocked();
  const quotaSaver = isQuotaSaverModeEnabled();
  updateSyncStatus({
    hasPending: true,
    ...(quotaBlocked || quotaSaver ? { connectionSource: 'server-fallback' } : {}),
  });

  if (typeof window === 'undefined') {
    immediateSyncRequested = Boolean(immediate);
    if (inFlightSyncPromise) {
      if (storeMutationSeq !== activeFlushStartSeq) {
        followupFlushNeeded = true;
      }
      return;
    }
    void flushPendingStoreSync();
    return;
  }

  if (immediate) {
    immediateSyncRequested = true;
  }

  const loopCooldownActive = isAnyDocInWriteLoopCooldown();
  const delayMs = loopCooldownActive
    ? WRITE_LOOP_COOLDOWN_MS
    : immediate
      ? quotaSaver
        ? 2500
        : IMMEDIATE_SYNC_COALESCE_MS
      : quotaBlocked
        ? 1800
        : quotaSaver
          ? 8000
          : REMOTE_SYNC_DEBOUNCE_MS;

  if (remoteSyncTimer !== null) {
    window.clearTimeout(remoteSyncTimer);
  }
  remoteSyncTimer = window.setTimeout(() => {
    remoteSyncTimer = null;
    if (inFlightSyncPromise) {
      if (storeMutationSeq !== activeFlushStartSeq) {
        followupFlushNeeded = true;
      }
      return;
    }
    void flushPendingStoreSync();
  }, delayMs);
};

// Atomic single-student updater: guarantees no cross-student overwriting and writes ONLY /students/{studentId}
export const updateStudentInStore = (
  studentId: string,
  mutator: (draft: Student) => Student | void,
  options?: {
    immediate?: boolean;
    force?: boolean;
    skipRemoteSync?: boolean;
    deferRemoteSync?: boolean;
    skipUpdatedAt?: boolean;
  }
): TeamStore => {
  const prevStore = getLatestStore();
  const nowIso = new Date().toISOString();
  let updatedStudent: Student | null = null;

  const updatedStudents = prevStore.students.map((s) => {
    if (s.id !== studentId) return s;
    const clone: Student = JSON.parse(JSON.stringify(s));
    const result = mutator(clone);
    const finalStudent = (result || clone) as Student;
    if (!options?.force && studentSignatureWithoutTimestamp(s) === studentSignatureWithoutTimestamp(finalStudent)) {
      return s;
    }
    if (!options?.skipUpdatedAt) {
      finalStudent.updatedAt = nowIso;
    }
    updatedStudent = finalStudent;
    return finalStudent;
  });

  if (!updatedStudent) return prevStore;

  const nextStore: TeamStore = {
    ...prevStore,
    students: updatedStudents,
  };

  if (options?.skipRemoteSync || options?.deferRemoteSync) {
    persistLocalStoreSnapshot(nextStore, false);
    if (options.deferRemoteSync) {
      const deferredIds = readDeferredWorkoutStudentIds();
      deferredIds.add(studentId);
      writeDeferredWorkoutStudentIds(deferredIds);
    }
    return nextStore;
  }

  clearDeferredWorkoutStudentIds([studentId]);
  storeMutationSeq += 1;
  pendingStudentMap.set(studentId, updatedStudent);
  persistLocalStoreSnapshot(nextStore, false, [studentId]);
  scheduleRemoteFlush(options?.immediate);
  return nextStore;
};

export interface WorkoutDeliveryResult {
  ok: boolean;
  cloudConfirmedAt?: string;
  offline?: boolean;
  quota?: boolean;
  notice: WorkoutDeliveryNotice;
  store: TeamStore;
}

const buildWorkoutDeliverySummary = (student: Student, targetIndices: number[]): string => {
  const weeks = student.weeks || [];
  if (targetIndices.length === 1) {
    const idx = targetIndices[0];
    const w = weeks[idx];
    const tabs = (w?.tr || []).join(', ');
    const exCount = (w?.ex || []).length;
    return `Semana ${idx + 1}${tabs ? ` (Treinos ${tabs})` : ''} · ${exCount} exercício(s)`;
  }
  const totalEx = targetIndices.reduce((acc, idx) => acc + ((weeks[idx]?.ex || []).length), 0);
  const weekLabels = targetIndices.map((idx) => `S${idx + 1}`).slice(0, 4).join(', ');
  const suffix = targetIndices.length > 4 ? ` +${targetIndices.length - 4}` : '';
  return `${targetIndices.length} semana(s) (${weekLabels}${suffix}) · ${totalEx} exercício(s)`;
};

// Saves all pending student workout changes, publishes targeted weeks, writes to Firestore, verifies on server, and creates a delivery notification record
export const deliverStudentWorkoutToServer = async (
  studentId: string,
  options?: { weekIndices?: number[]; activeWeekIndex?: number | null }
): Promise<WorkoutDeliveryResult | null> => {
  const currentStore = getLatestStore();
  const targetStudent = currentStore.students.find((s) => s.id === studentId);
  if (!targetStudent) return null;

  const nowIso = new Date().toISOString();
  const weeks = targetStudent.weeks || [];
  let targetIndices: number[] = [];

  if (options?.weekIndices && options.weekIndices.length > 0) {
    targetIndices = options.weekIndices.filter((i) => i >= 0 && i < weeks.length);
  } else {
    const unpublishedIndices = weeks
      .map((w, idx) => (!w.pub ? idx : -1))
      .filter((idx) => idx >= 0);
    if (unpublishedIndices.length > 0) {
      targetIndices = unpublishedIndices;
      if (
        typeof options?.activeWeekIndex === 'number' &&
        options.activeWeekIndex >= 0 &&
        options.activeWeekIndex < weeks.length &&
        !targetIndices.includes(options.activeWeekIndex)
      ) {
        targetIndices.push(options.activeWeekIndex);
      }
    } else if (
      typeof options?.activeWeekIndex === 'number' &&
      options.activeWeekIndex >= 0 &&
      options.activeWeekIndex < weeks.length
    ) {
      targetIndices = [options.activeWeekIndex];
    } else {
      targetIndices = weeks.map((_, idx) => idx);
    }
  }
  targetIndices.sort((a, b) => a - b);
  if (targetIndices.length === 0) return null;

  const summary = buildWorkoutDeliverySummary(targetStudent, targetIndices);
  const noticeId = `del_${uid()}`;
  const initialNotice: WorkoutDeliveryNotice = {
    id: noticeId,
    studentId: targetStudent.id,
    studentName: targetStudent.name,
    weekIndices: targetIndices,
    summary,
    deliveredAt: nowIso,
    readByStudent: false,
    readByCoach: false,
  };

  let latestStore = updateStudentInStore(
    studentId,
    (st) => {
      st.weeks = (st.weeks || []).map((w, idx) => {
        if (!targetIndices.includes(idx)) return w;
        const cloneWeek: WeekPeriod = { ...w, activityLog: [...(w.activityLog || [])] };
        const wasPublished = Boolean(cloneWeek.pub);
        const wasDeliveredBefore = Boolean(cloneWeek.firstDeliveredAt);
        if (!wasPublished) {
          cloneWeek.pub = nowIso;
          recordWeekActivity(cloneWeek, 'published', 'Publicado pela primeira vez', 'c', nowIso);
        } else if (!cloneWeek.firstPublishedAt) {
          cloneWeek.firstPublishedAt = cloneWeek.pub || nowIso;
          recordWeekActivity(cloneWeek, 'published', 'Publicado pela primeira vez', 'c', cloneWeek.firstPublishedAt);
        }
        recordWeekActivity(
          cloneWeek,
          'delivered',
          wasDeliveredBefore ? 'Treino atualizado e entregue' : 'Entregue ao aluno pela primeira vez',
          'c',
          nowIso
        );
        return cloneWeek;
      });
      st.lastWorkoutEditedAt = nowIso;
      if (!st.accessToken) {
        st.accessToken = generateStudentAccessToken();
      }
      st.lastWorkoutDelivery = {
        id: noticeId,
        deliveredAt: nowIso,
        weekIndices: targetIndices,
        summary,
        status: 'pending_cloud',
      };
      st.workoutDeliveryNotifications = [
        initialNotice,
        ...(st.workoutDeliveryNotifications || []).filter((n) => n.id !== noticeId),
      ].slice(0, 20);
    },
    { immediate: true }
  );

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, offline: true, notice: initialNotice, store: latestStore };
  }

  const flushed = await flushPendingStoreSync();
  if (!flushed) {
    return {
      ok: false,
      offline: currentSyncStatus.phase === 'offline',
      quota: currentSyncStatus.phase === 'quota',
      notice: initialNotice,
      store: getLatestStore(),
    };
  }

  const baseStore = getLatestStore();
  const syncedStudent = baseStore.students.find((st) => st.id === studentId);
  const cloudConfirmedAt =
    syncedStudent?.lastWorkoutDelivery?.id === noticeId && syncedStudent.lastWorkoutDelivery.cloudConfirmedAt
      ? syncedStudent.lastWorkoutDelivery.cloudConfirmedAt
      : new Date().toISOString();
  const confirmedNotice: WorkoutDeliveryNotice = {
    ...initialNotice,
    cloudConfirmedAt,
  };

  const needsLocalPatch =
    syncedStudent?.lastWorkoutDelivery?.id === noticeId &&
    (!syncedStudent.lastWorkoutDelivery.cloudConfirmedAt ||
      syncedStudent.lastWorkoutDelivery.status === 'pending_cloud');

  let finalStore = baseStore;
  if (needsLocalPatch) {
    finalStore = {
      ...baseStore,
      students: baseStore.students.map((st) => {
        if (st.id !== studentId) return st;
        const nextStatus: WorkoutDeliveryStatus = st.lastWorkoutDelivery?.studentSeenAt
          ? 'seen_student'
          : st.lastWorkoutDelivery?.studentReceivedAt
          ? 'received_student'
          : 'delivered_cloud';
        const patched: Student = {
          ...st,
          lastWorkoutDelivery:
            st.lastWorkoutDelivery?.id === noticeId
              ? {
                  ...st.lastWorkoutDelivery,
                  cloudConfirmedAt,
                  status: nextStatus,
                }
              : st.lastWorkoutDelivery,
          workoutDeliveryNotifications: (st.workoutDeliveryNotifications || []).map((n) =>
            n.id === noticeId ? { ...n, cloudConfirmedAt } : n
          ),
        };
        remoteStudentDocsMap.set(studentId, patched);
        return patched;
      }),
    };
    persistLocalStoreSnapshot(finalStore, false);
  }

  return {
    ok: true,
    cloudConfirmedAt,
    notice: confirmedNotice,
    store: finalStore,
  };
};

export interface StudentLoadCloudSaveResult {
  ok: boolean;
  cloudConfirmedAt?: string;
  offline?: boolean;
  quota?: boolean;
  store: TeamStore;
}

// Explicitly saves and verifies the student's workout load alterations in the cloud (Firestore + server relay)
export const saveStudentWorkoutLoadsToCloud = async (
  studentId: string
): Promise<StudentLoadCloudSaveResult> => {
  const currentStore = getLatestStore();
  const targetStudent = currentStore.students.find((s) => s.id === studentId);
  if (!targetStudent) {
    return { ok: false, store: currentStore };
  }

  const needsKuStamp = (targetStudent.weeks || []).some((w) =>
    (w.ex || []).some((ex) => Boolean(ex.ku) && !ex.studentLoadUpdatedAt)
  );
  const hasUnsyncedLoadChanges =
    needsKuStamp ||
    (Array.isArray(targetStudent.loadChangeLogs) &&
      targetStudent.loadChangeLogs.some((entry) => entry && !entry.cloudSyncedAt)) ||
    (targetStudent.weeks || []).some((w) =>
      (w.ex || []).some(
        (ex) =>
          Boolean(ex.studentLoadUpdatedAt) &&
          (!ex.studentLoadSyncedAt || (ex.studentLoadUpdatedAt || '') > ex.studentLoadSyncedAt)
      )
    );
  const isAlreadyQueued = pendingStudentMap.has(studentId);

  if (!isAlreadyQueued && !hasUnsyncedLoadChanges && !hasPendingStoreWork()) {
    return {
      ok: true,
      cloudConfirmedAt: targetStudent.lastStudentLoadSyncAt || new Date().toISOString(),
      store: currentStore,
    };
  }

  let activeStore = currentStore;
  if (needsKuStamp || (!isAlreadyQueued && hasUnsyncedLoadChanges)) {
    activeStore = updateStudentInStore(
      studentId,
      (draft) => {
        const nowIso = new Date().toISOString();
        draft.updatedAt = nowIso;
        (draft.weeks || []).forEach((w) => {
          (w.ex || []).forEach((ex) => {
            if (ex.ku && !ex.studentLoadUpdatedAt) {
              ex.studentLoadUpdatedAt = ex.ku;
            }
          });
        });
      },
      { immediate: false, force: !isAlreadyQueued }
    );
  }

  if (remoteSyncTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(remoteSyncTimer);
    remoteSyncTimer = null;
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, offline: true, store: activeStore };
  }

  const flushed = await flushPendingStoreSync();
  const finalStore = getLatestStore();
  const syncedStudent = finalStore.students.find((s) => s.id === studentId);
  const cloudConfirmedAt =
    syncedStudent?.lastStudentLoadSyncAt || (flushed ? new Date().toISOString() : undefined);

  if (flushed) {
    addSyncLog({
      type: 'success',
      source: 'studentLoadCloudSave',
      message: `Alterações de carga de ${targetStudent.name} salvas na nuvem.`,
    });
    return {
      ok: true,
      cloudConfirmedAt,
      store: finalStore,
    };
  }

  return {
    ok: false,
    offline: currentSyncStatus.phase === 'offline',
    quota: currentSyncStatus.phase === 'quota',
    store: finalStore,
  };
};

// Marks student cloud-saved load change entries as reviewed by coach
export const markStudentLoadChangesSeen = (
  studentId: string,
  entryIds?: string[]
): TeamStore => {
  const idSet = entryIds && entryIds.length > 0 ? new Set(entryIds) : null;
  return updateStudentInStore(
    studentId,
    (draft) => {
      if (!Array.isArray(draft.loadChangeLogs) || draft.loadChangeLogs.length === 0) return;
      draft.loadChangeLogs = draft.loadChangeLogs.map((entry) =>
        !idSet || idSet.has(entry.id) ? { ...entry, seenByCoach: true } : entry
      );
    },
    { immediate: true }
  );
};

// Records or coalesces a student load alteration inside student.loadChangeLogs (cloud-synced)
export const recordStudentLoadChange = (
  student: Student,
  params: {
    exerciseName: string;
    weekIndex: number;
    tab: string;
    previousLoadKg: number;
    newLoadKg: number;
    prescribedLoadKg?: number;
    reps?: number;
    sets?: number;
    avgRpe?: number | null;
    notes?: string;
    updatedAt?: string;
  }
) => {
  const cleanName = params.exerciseName.trim();
  if (!cleanName) return;
  const nowIso = params.updatedAt || new Date().toISOString();
  const todayISO = nowIso.slice(0, 10);
  const prevKg = Math.max(0, Math.round((Number(params.previousLoadKg) || 0) * 10) / 10);
  const nextKg = Math.max(0, Math.round((Number(params.newLoadKg) || 0) * 10) / 10);
  const prescribedKg =
    params.prescribedLoadKg !== undefined && params.prescribedLoadKg > 0
      ? Math.round(params.prescribedLoadKg * 10) / 10
      : undefined;

  const list: StudentLoadChangeEntry[] = Array.isArray(student.loadChangeLogs)
    ? [...student.loadChangeLogs]
    : [];

  // Coalesce rapid adjustments to the same exercise on the same day, preserving original previousLoadKg
  const existingIdx = list.findIndex(
    (entry) =>
      entry &&
      entry.weekIndex === params.weekIndex &&
      entry.tab === params.tab &&
      entry.exerciseName.trim().toLowerCase() === cleanName.toLowerCase() &&
      String(entry.updatedAt || '').slice(0, 10) === todayISO
  );

  if (existingIdx >= 0) {
    const existing = list[existingIdx];
    const updated: StudentLoadChangeEntry = {
      ...existing,
      newLoadKg: nextKg,
      ...(prescribedKg !== undefined ? { prescribedLoadKg: prescribedKg } : {}),
      ...(params.reps !== undefined ? { reps: params.reps } : {}),
      ...(params.sets !== undefined ? { sets: params.sets } : {}),
      ...(params.avgRpe !== undefined ? { avgRpe: params.avgRpe } : {}),
      ...(params.notes?.trim() ? { notes: params.notes.trim() } : {}),
      updatedAt: nowIso,
      cloudSyncedAt: undefined,
      seenByCoach: false,
    };
    list.splice(existingIdx, 1);
    list.unshift(updated);
  } else {
    list.unshift({
      id: `lc_${uid()}`,
      exerciseName: cleanName,
      weekIndex: params.weekIndex,
      tab: params.tab,
      previousLoadKg: prevKg,
      newLoadKg: nextKg,
      ...(prescribedKg !== undefined ? { prescribedLoadKg: prescribedKg } : {}),
      ...(params.reps !== undefined ? { reps: params.reps } : {}),
      ...(params.sets !== undefined ? { sets: params.sets } : {}),
      ...(params.avgRpe !== undefined ? { avgRpe: params.avgRpe } : {}),
      ...(params.notes?.trim() ? { notes: params.notes.trim() } : {}),
      updatedAt: nowIso,
      seenByCoach: false,
    });
  }

  student.loadChangeLogs = list.slice(0, 60);
};

// Called automatically by the student's device when it receives a newly delivered workout
export const acknowledgeStudentWorkoutDelivery = async (
  studentId: string,
  deliveryId: string
): Promise<TeamStore> => {
  const current = getLatestStore();
  const target = current.students.find((s) => s.id === studentId);
  if (
    !target ||
    (target.lastWorkoutDelivery?.id === deliveryId && target.lastWorkoutDelivery.studentReceivedAt)
  ) {
    return current;
  }

  const nowIso = new Date().toISOString();
  const committed = updateStudentInStore(
    studentId,
    (st) => {
      let targetWeeks: number[] = [];
      if (st.lastWorkoutDelivery?.id === deliveryId && !st.lastWorkoutDelivery.studentReceivedAt) {
        targetWeeks = st.lastWorkoutDelivery.weekIndices || [];
        const nextStatus: WorkoutDeliveryStatus = st.lastWorkoutDelivery.studentSeenAt
          ? 'seen_student'
          : 'received_student';
        st.lastWorkoutDelivery = {
          ...st.lastWorkoutDelivery,
          studentReceivedAt: nowIso,
          status: nextStatus,
        };
      }
      st.workoutDeliveryNotifications = (st.workoutDeliveryNotifications || []).map((n) => {
        if (n.id === deliveryId && !n.studentReceivedAt) {
          if (targetWeeks.length === 0) targetWeeks = n.weekIndices || [];
          return { ...n, studentReceivedAt: nowIso };
        }
        return n;
      });
      if (targetWeeks.length > 0) {
        st.weeks = (st.weeks || []).map((w, idx) => {
          if (!targetWeeks.includes(idx)) return w;
          const cloneWeek: WeekPeriod = { ...w, activityLog: [...(w.activityLog || [])] };
          recordWeekActivity(cloneWeek, 'received', 'Recebido no app do aluno', 'a', nowIso);
          return cloneWeek;
        });
      }
    },
    { immediate: false }
  );
  if (
    !isRemoteSyncQuotaBlocked() &&
    (typeof navigator === 'undefined' || navigator.onLine !== false) &&
    hasPendingStoreWork()
  ) {
    await flushPendingStoreSync();
  }
  return getLatestStore() || committed;
};

// Called when the student opens a workout or dismisses a delivery notification
export const markStudentWorkoutDeliverySeen = (
  studentId: string,
  noticeId?: string
): TeamStore => {
  const nowIso = new Date().toISOString();
  return updateStudentInStore(
    studentId,
    (st) => {
      st.seen = nowIso;
      if (
        st.lastWorkoutDelivery &&
        (!noticeId || st.lastWorkoutDelivery.id === noticeId)
      ) {
        st.lastWorkoutDelivery = {
          ...st.lastWorkoutDelivery,
          studentReceivedAt: st.lastWorkoutDelivery.studentReceivedAt || nowIso,
          studentSeenAt: st.lastWorkoutDelivery.studentSeenAt || nowIso,
          status: 'seen_student',
        };
      }
      st.workoutDeliveryNotifications = (st.workoutDeliveryNotifications || []).map((n) =>
        !noticeId || n.id === noticeId
          ? {
              ...n,
              readByStudent: true,
              studentReceivedAt: n.studentReceivedAt || nowIso,
              studentSeenAt: n.studentSeenAt || nowIso,
            }
          : n
      );
    },
    { immediate: true }
  );
};

// Called when the coach marks a delivery notice as read inside Notificações
export const markCoachDeliveryNotificationRead = (
  studentId: string,
  noticeId?: string
): TeamStore => {
  return updateStudentInStore(
    studentId,
    (st) => {
      st.workoutDeliveryNotifications = (st.workoutDeliveryNotifications || []).map((n) =>
        !noticeId || n.id === noticeId ? { ...n, readByCoach: true } : n
      );
    },
    { immediate: true }
  );
};

// Batch-mark all unread notifications as read after viewing (low memory & single debounced sync)
export const markAllNotificationsRead = (
  isStudentViewer: boolean,
  targetStudentId?: string
): TeamStore => {
  const current = getLatestStore();
  const nowIso = new Date().toISOString();
  const targets: { studentId: string; mutator: (draft: Student) => void }[] = [];

  for (const s of current.students || []) {
    if (isStudentViewer && targetStudentId && s.id !== targetStudentId) continue;

    const hasUnreadWorkout =
      !isStudentViewer && (s.workoutNotifications || []).some((n) => !n.readByCoach);
    const hasUnreadDelivery = (s.workoutDeliveryNotifications || []).some((n) =>
      isStudentViewer ? !n.readByStudent : !n.readByCoach
    );

    if (!hasUnreadWorkout && !hasUnreadDelivery) continue;

    targets.push({
      studentId: s.id,
      mutator: (st) => {
        if (!isStudentViewer && st.workoutNotifications?.length) {
          st.workoutNotifications = st.workoutNotifications
            .slice(-8)
            .map((n) => (n.readByCoach ? n : { ...n, readByCoach: true }));
        }
        if (st.workoutDeliveryNotifications?.length) {
          st.workoutDeliveryNotifications = st.workoutDeliveryNotifications
            .slice(-8)
            .map((n) => {
              if (isStudentViewer) {
                return n.readByStudent
                  ? n
                  : {
                      ...n,
                      readByStudent: true,
                      studentReceivedAt: n.studentReceivedAt || nowIso,
                      studentSeenAt: n.studentSeenAt || nowIso,
                    };
              }
              return n.readByCoach ? n : { ...n, readByCoach: true };
            });
        }
      },
    });
  }

  if (targets.length === 0) return current;
  return updateStudentsBatchInStore(targets, { immediate: false });
};

// Batch release & deliver unpublished weeks for multiple students with server confirmation + Notificações notice
export const deliverBatchStudentWorkoutsToServer = async (
  studentIds?: string[]
): Promise<{
  ok: boolean;
  releasedCount: number;
  studentCount: number;
  offline?: boolean;
  quota?: boolean;
  store: TeamStore;
}> => {
  const currentStore = getLatestStore();
  const idFilter = studentIds ? new Set(studentIds) : null;
  const nowIso = new Date().toISOString();
  const targets: { studentId: string; mutator: (draft: Student) => void }[] = [];
  const deliveredMeta = new Map<string, { noticeId: string; weekIndices: number[] }>();
  let releasedCount = 0;

  currentStore.students.forEach((s) => {
    if (idFilter && !idFilter.has(s.id)) return;
    const pendingIndices = (s.weeks || [])
      .map((w, idx) => (!w.pub ? idx : -1))
      .filter((idx) => idx >= 0);
    if (pendingIndices.length === 0) return;

    releasedCount += pendingIndices.length;
    const noticeId = `del_${uid()}`;
    const summary = buildWorkoutDeliverySummary(s, pendingIndices);
    deliveredMeta.set(s.id, { noticeId, weekIndices: pendingIndices });

    targets.push({
      studentId: s.id,
      mutator: (draft) => {
        draft.weeks = (draft.weeks || []).map((w) => {
          if (w.pub) return w;
          const cloneWeek: WeekPeriod = { ...w, activityLog: [...(w.activityLog || [])], pub: nowIso };
          recordWeekActivity(cloneWeek, 'published', 'Publicado pela primeira vez', 'c', nowIso);
          recordWeekActivity(
            cloneWeek,
            'delivered',
            cloneWeek.firstDeliveredAt ? 'Treino atualizado e entregue' : 'Entregue ao aluno pela primeira vez',
            'c',
            nowIso
          );
          return cloneWeek;
        });
        draft.lastWorkoutEditedAt = nowIso;
        draft.lastWorkoutDelivery = {
          id: noticeId,
          deliveredAt: nowIso,
          weekIndices: pendingIndices,
          summary,
          status: 'pending_cloud',
        };
        const notice: WorkoutDeliveryNotice = {
          id: noticeId,
          studentId: draft.id,
          studentName: draft.name,
          weekIndices: pendingIndices,
          summary,
          deliveredAt: nowIso,
          readByStudent: false,
          readByCoach: false,
        };
        draft.workoutDeliveryNotifications = [
          notice,
          ...(draft.workoutDeliveryNotifications || []).filter((n) => n.id !== noticeId),
        ].slice(0, 20);
      },
    });
  });

  if (releasedCount === 0 || targets.length === 0) {
    return { ok: true, releasedCount: 0, studentCount: 0, store: currentStore };
  }

  let latestStore = updateStudentsBatchInStore(targets, { immediate: true, bumpPubm: 2 });

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      releasedCount,
      studentCount: targets.length,
      offline: true,
      store: latestStore,
    };
  }

  const flushed = await flushPendingStoreSync();
  if (!flushed) {
    return {
      ok: false,
      releasedCount,
      studentCount: targets.length,
      offline: currentSyncStatus.phase === 'offline',
      quota: currentSyncStatus.phase === 'quota',
      store: getLatestStore(),
    };
  }

  const confirmedAt = new Date().toISOString();
  const baseBatchStore = getLatestStore();
  let needsBatchLocalPatch = false;
  const patchedStudents = baseBatchStore.students.map((st) => {
    const meta = deliveredMeta.get(st.id);
    if (!meta) return st;
    if (
      st.lastWorkoutDelivery?.id === meta.noticeId &&
      st.lastWorkoutDelivery.cloudConfirmedAt &&
      st.lastWorkoutDelivery.status !== 'pending_cloud'
    ) {
      return st;
    }
    needsBatchLocalPatch = true;
    const nextStatus: WorkoutDeliveryStatus = st.lastWorkoutDelivery?.studentSeenAt
      ? 'seen_student'
      : st.lastWorkoutDelivery?.studentReceivedAt
      ? 'received_student'
      : 'delivered_cloud';
    const patched: Student = {
      ...st,
      lastWorkoutDelivery:
        st.lastWorkoutDelivery?.id === meta.noticeId
          ? {
              ...st.lastWorkoutDelivery,
              cloudConfirmedAt: st.lastWorkoutDelivery.cloudConfirmedAt || confirmedAt,
              status: nextStatus,
            }
          : st.lastWorkoutDelivery,
      workoutDeliveryNotifications: (st.workoutDeliveryNotifications || []).map((n) =>
        n.id === meta.noticeId ? { ...n, cloudConfirmedAt: n.cloudConfirmedAt || confirmedAt } : n
      ),
    };
    remoteStudentDocsMap.set(st.id, patched);
    return patched;
  });

  const finalBatchStore = needsBatchLocalPatch
    ? { ...baseBatchStore, students: patchedStudents }
    : baseBatchStore;
  if (needsBatchLocalPatch) {
    persistLocalStoreSnapshot(finalBatchStore, false);
  }

  return {
    ok: true,
    releasedCount,
    studentCount: targets.length,
    store: finalBatchStore,
  };
};

// Atomic batch updater for passing/distributing workouts or releasing weeks across selected students cleanly
export const updateStudentsBatchInStore = (
  targets: { studentId: string; mutator: (draft: Student) => Student | void }[],
  options?: { immediate?: boolean; bumpPubm?: number }
): TeamStore => {
  const prevStore = getLatestStore();
  const nowIso = new Date().toISOString();
  const mutatorById = new Map(targets.map((t) => [t.studentId, t.mutator]));
  const changedIds: string[] = [];

  const updatedStudents = prevStore.students.map((s) => {
    const mut = mutatorById.get(s.id);
    if (!mut) return s;
    const clone: Student = JSON.parse(JSON.stringify(s));
    const result = mut(clone);
    const finalStudent = (result || clone) as Student;
    if (studentSignatureWithoutTimestamp(s) === studentSignatureWithoutTimestamp(finalStudent)) {
      return s;
    }
    finalStudent.updatedAt = nowIso;
    pendingStudentMap.set(s.id, finalStudent);
    changedIds.push(s.id);
    return finalStudent;
  });

  const configChanged = typeof options?.bumpPubm === 'number' && options.bumpPubm !== prevStore.pubm;
  if (changedIds.length === 0 && !configChanged) return prevStore;

  clearDeferredWorkoutStudentIds(changedIds);
  const nextStore: TeamStore = {
    ...prevStore,
    ...(typeof options?.bumpPubm === 'number' ? { pubm: options.bumpPubm } : {}),
    students: updatedStudents,
  };

  storeMutationSeq += 1;
  if (configChanged) {
    pendingMainConfigSync = true;
  }
  persistLocalStoreSnapshot(nextStore, configChanged, changedIds);
  scheduleRemoteFlush(options?.immediate ?? true);
  return nextStore;
};

// Explicit isolated student delete
export const deleteStudentFromStore = (studentId: string): TeamStore => {
  const prevStore = getLatestStore();
  const updatedStudents = prevStore.students.filter((s) => s.id !== studentId);
  const nextStore: TeamStore = { ...prevStore, students: updatedStudents };

  storeMutationSeq += 1;
  pendingStudentMap.delete(studentId);
  remoteStudentDocsMap.delete(studentId);
  pendingDeletedStudentIds.add(studentId);
  recentlyDeletedStudentIds.set(studentId, Date.now());
  recordPersistedDeletedStudentIds([studentId]);
  pendingMainConfigSync = true;
  pendingRemoteStore = nextStore;

  const unsynced = readUnsyncedStudentIds();
  unsynced.delete(studentId);
  writeUnsyncedStudentIds(unsynced);
  clearDeferredWorkoutStudentIds([studentId]);

  persistLocalStoreSnapshot(nextStore, true);
  void safeFetchApiJson(
    `/api/students/${encodeURIComponent(studentId)}?skipFirestore=${isRemoteSyncQuotaBlocked() ? '1' : '0'}`,
    { method: 'DELETE', keepalive: true }
  );
  scheduleRemoteFlush(true);
  return nextStore;
};

const sanitizePendingStudentPayload = (p: PendingStudent): PendingStudent => {
  const cleanRm: Record<string, number> = {};
  Object.entries(p.rm || {}).forEach(([k, v]) => {
    const num = Number(v);
    if (Number.isFinite(num) && num >= 0) {
      cleanRm[String(k).slice(0, 40)] = num;
    }
  });
  const payload: PendingStudent = {
    id: String(p.id || uid()).slice(0, 128),
    name: String(p.name || '').trim().slice(0, 100),
    user: String(p.user || '').trim().replace(/^@+/, '').toLowerCase().slice(0, 50),
    ph: String(p.ph || '').slice(0, 128),
    mod: (String(p.mod || 'Powerlifting').slice(0, 50) as PendingStudent['mod']),
    rm: cleanRm,
    photo: typeof p.photo === 'string' && p.photo.length <= 340000 ? p.photo : null,
    createdAt: String(p.createdAt || new Date().toISOString()).slice(0, 64),
  };
  if (p.division) {
    payload.division = String(p.division).slice(0, 30) as PendingStudent['division'];
  }
  if (Array.isArray(p.tags) && p.tags.length > 0) {
    payload.tags = p.tags.slice(0, 15).map((t) => String(t).slice(0, 32));
  }
  return payload;
};

export interface PendingRegisterResult {
  ok: boolean;
  store: TeamStore;
  error?: string;
  quotaExceeded?: boolean;
  blocked?: boolean;
  duplicate?: boolean;
}

export const registerPendingStudent = async (
  rawPending: PendingStudent
): Promise<PendingRegisterResult> => {
  const cleanPayload = sanitizePendingStudentPayload(rawPending);
  const usernameLower = normalizeStudentUsername(cleanPayload.user);
  const nameNormalized = normalizePersonName(cleanPayload.name);
  const lockKey = usernameLower || nameNormalized || cleanPayload.id;

  if (inFlightPendingRegisterKeys.has(lockKey)) {
    return {
      ok: false,
      store: getLatestStore(),
      duplicate: true,
      error: 'Seu cadastro já está sendo processado. Aguarde um instante.',
    };
  }

  inFlightPendingRegisterKeys.add(lockKey);
  try {
    try {
      await refreshStoreFromServer(undefined, { force: true, filterStudentId: null });
    } catch {}

    const currentStore = getLatestStore();
    if (currentStore.allowSelfRegistration === false) {
      return {
        ok: false,
        store: currentStore,
        blocked: true,
        error: 'O treinador desativou novos cadastros no momento. Entre em contato diretamente com ele.',
      };
    }

    if (usernameLower === 'treinador') {
      return {
        ok: false,
        store: currentStore,
        duplicate: true,
        error: 'Este nome de usuário é reservado ao treinador.',
      };
    }

    const allKnownStudents: Student[] = [
      ...currentStore.students,
      ...Array.from(remoteStudentDocsMap.values()),
    ];
    const matchedStudentByUser = allKnownStudents.find(
      (s) => normalizeStudentUsername(s.user) === usernameLower
    );
    if (matchedStudentByUser) {
      return {
        ok: false,
        store: currentStore,
        duplicate: true,
        error: `O usuário @${usernameLower} já está cadastrado. Acesse pela aba "Aluno" em vez de cadastrar novamente.`,
      };
    }

    const matchedStudentByName = nameNormalized
      ? allKnownStudents.find((s) => normalizePersonName(s.name) === nameNormalized)
      : undefined;
    if (matchedStudentByName) {
      const existingUser = normalizeStudentUsername(matchedStudentByName.user);
      return {
        ok: false,
        store: currentStore,
        duplicate: true,
        error: existingUser
          ? `O aluno "${matchedStudentByName.name}" já está cadastrado (usuário: @${existingUser}). Faça login na aba "Aluno" sem duplicar o cadastro.`
          : `O aluno "${matchedStudentByName.name}" já está cadastrado. Faça login na aba "Aluno".`,
      };
    }

    const allKnownPending: PendingStudent[] = [
      ...currentStore.pending,
      ...Array.from(remotePendingDocsMap.values()),
      ...Array.from(localPendingRegisterMap.values()),
    ];
    const matchedPendingByUser = allKnownPending.find(
      (p) => normalizeStudentUsername(p.user) === usernameLower
    );
    if (matchedPendingByUser) {
      return {
        ok: false,
        store: currentStore,
        duplicate: true,
        error: `O usuário @${usernameLower} já enviou uma solicitação de cadastro e aguarda aprovação do treinador.`,
      };
    }
    const matchedPendingByName = nameNormalized
      ? allKnownPending.find((p) => normalizePersonName(p.name) === nameNormalized)
      : undefined;
    if (matchedPendingByName) {
      return {
        ok: false,
        store: currentStore,
        duplicate: true,
        error: `Já existe uma solicitação de cadastro pendente para "${matchedPendingByName.name}" (@${normalizeStudentUsername(matchedPendingByName.user)}). Aguarde a aprovação do treinador.`,
      };
    }

    const relay = await safeFetchApiJson<{
      ok?: boolean;
      blocked?: boolean;
      duplicate?: boolean;
      firestoreSynced?: boolean;
      kvSynced?: boolean;
      error?: string;
    }>('/api/pending-students', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pending: cleanPayload, skipFirestore: isRemoteSyncQuotaBlocked() }),
    });

    if (relay.data?.blocked) {
      return { ok: false, store: currentStore, blocked: true, error: relay.data.error };
    }
    if (relay.data?.duplicate) {
      return { ok: false, store: currentStore, duplicate: true, error: relay.data.error };
    }
    if (!relay.ok) {
      return {
        ok: false,
        store: currentStore,
        error: relay.data?.error || 'Não foi possível enviar o cadastro agora. Verifique sua conexão e tente novamente.',
      };
    }

    if (!relay.data?.firestoreSynced && !isFirestoreSdkUnavailable() && !isRemoteSyncQuotaBlocked()) {
      try {
        await withWriteTimeout(setDoc(doc(getDb(), 'pending_students', cleanPayload.id), cleanPayload));
      } catch {}
    }

    remotePendingDocsMap.set(cleanPayload.id, cleanPayload);
    localPendingRegisterMap.set(cleanPayload.id, cleanPayload);

    const latestAfter = getLatestStore();
    const { pending: nextPending } = dedupePendingList(
      [...latestAfter.pending.filter((p) => p.id !== cleanPayload.id), cleanPayload],
      latestAfter.students
    );
    const nextStore: TeamStore = {
      ...latestAfter,
      pending: nextPending,
    };
    persistLocalStoreSnapshot(nextStore, false);
    return { ok: true, store: nextStore };
  } finally {
    inFlightPendingRegisterKeys.delete(lockKey);
  }
};

export const acceptPendingStudentInStore = async (
  pendingId: string
): Promise<{ ok: boolean; store: TeamStore; student?: Student; alreadyExists?: boolean }> => {
  const latest = getLatestStore();
  if (inFlightPendingAcceptIds.has(pendingId)) {
    return { ok: false, store: latest };
  }
  const p = latest.pending.find((x) => x.id === pendingId) || remotePendingDocsMap.get(pendingId);
  if (!p) {
    return { ok: false, store: latest };
  }

  inFlightPendingAcceptIds.add(pendingId);
  try {
    const cleanUser = normalizeStudentUsername(p.user) || normalizePersonName(p.name).split(' ')[0] || p.id.slice(0, 20);
    const cleanNameNorm = normalizePersonName(p.name);

    const relatedPendingIds = new Set<string>([pendingId]);
    latest.pending.forEach((item) => {
      const sameUser = normalizeStudentUsername(item.user) === cleanUser;
      const sameName = Boolean(cleanNameNorm && normalizePersonName(item.name) === cleanNameNorm);
      if (item.id === pendingId || sameUser || sameName) {
        relatedPendingIds.add(item.id);
      }
    });
    relatedPendingIds.forEach((pid) => {
      recentlyProcessedPendingIds.set(pid, Date.now());
      pendingDeletedPendingIds.add(pid);
      remotePendingDocsMap.delete(pid);
      localPendingRegisterMap.delete(pid);
    });

    const existingStudent = latest.students.find(
      (s) =>
        s.id === p.id ||
        normalizeStudentUsername(s.user) === cleanUser ||
        Boolean(cleanNameNorm && normalizePersonName(s.name) === cleanNameNorm)
    );

    const updatedPending = latest.pending.filter((x) => !relatedPendingIds.has(x.id));

    if (existingStudent) {
      const nextStore: TeamStore = {
        ...latest,
        pending: updatedPending,
      };
      pendingMainConfigSync = true;
      pendingRemoteStore = nextStore;
      persistLocalStoreSnapshot(nextStore, true);
      scheduleRemoteFlush(true);
      return { ok: true, store: nextStore, student: existingStudent, alreadyExists: true };
    }

    const today = iso(new Date());
    const division = p.mod === 'Powerlifting' ? p.division || 'raw_joelheira' : undefined;
    const newStudent: Student = {
      id: p.id,
      name: p.name.trim(),
      user: cleanUser,
      ph: p.ph,
      photo: p.photo,
      mod: p.mod,
      ...(division ? { division } : {}),
      tags: p.tags || [],
      bw: 80,
      rm: { ...p.rm },
      rmTargets: {
        Agachamento: Math.round(((p.rm?.Agachamento || 100) * 1.1) / 2.5) * 2.5,
        Supino: Math.round(((p.rm?.Supino || 70) * 1.1) / 2.5) * 2.5,
        Terra: Math.round(((p.rm?.Terra || 120) * 1.1) / 2.5) * 2.5,
      },
      weeks: genWeeks(4, p.rm, 0, division || 'raw_joelheira'),
      logs: [],
      bwLogs: [],
      comps: [],
      goals: [],
      ps: today,
      accessToken: generateStudentAccessToken(),
      updatedAt: new Date().toISOString(),
      pay: {
        plan: 'Mensal',
        val: 200,
        due: today,
        start: today,
        hist: [],
      },
    };

    const { students: dedupedStudents } = dedupeStudentsList([
      ...latest.students.filter((s) => s.id !== newStudent.id),
      newStudent,
    ]);
    const nextStore: TeamStore = {
      ...latest,
      pending: updatedPending,
      students: dedupedStudents,
    };

    pendingStudentMap.set(newStudent.id, newStudent);
    pendingMainConfigSync = true;
    pendingRemoteStore = nextStore;

    persistLocalStoreSnapshot(nextStore, true, [newStudent.id]);
    scheduleRemoteFlush(true);

    return { ok: true, store: nextStore, student: newStudent };
  } finally {
    inFlightPendingAcceptIds.delete(pendingId);
  }
};

export const rejectPendingStudentInStore = async (
  pendingId: string
): Promise<{ ok: boolean; store: TeamStore }> => {
  const latest = getLatestStore();
  recentlyProcessedPendingIds.set(pendingId, Date.now());
  pendingDeletedPendingIds.add(pendingId);
  remotePendingDocsMap.delete(pendingId);
  localPendingRegisterMap.delete(pendingId);

  const updatedPending = latest.pending.filter((x) => x.id !== pendingId);
  const nextStore: TeamStore = {
    ...latest,
    pending: updatedPending,
  };

  const existedInRemoteMainPending = Boolean(
    Array.isArray(lastRemoteMainStoreRaw?.pending) &&
      lastRemoteMainStoreRaw!.pending.some((x) => x.id === pendingId)
  );
  if (existedInRemoteMainPending) {
    pendingMainConfigSync = true;
    pendingRemoteStore = nextStore;
  }

  persistLocalStoreSnapshot(nextStore, existedInRemoteMainPending);
  scheduleRemoteFlush(true);

  return { ok: true, store: nextStore };
};

export const setAllowSelfRegistration = (allowed: boolean): TeamStore => {
  const latest = getLatestStore();
  return saveStore({ ...latest, allowSelfRegistration: allowed }, { immediate: true });
};

// Diff-aware saveStore: automatically isolates student-only edits onto /students/{id} and prevents stale closure clobbering
export const saveStore = (store: TeamStore, options?: { immediate?: boolean }): TeamStore => {
  const prevStore = getLatestStore();
  const nowIso = new Date().toISOString();

  const { students: dedupedIncomingStudents, droppedIds: dedupDroppedIds } = dedupeStudentsList(
    Array.isArray(store.students) ? store.students : []
  );
  const { pending: dedupedIncomingPending } = dedupePendingList(
    Array.isArray(store.pending) ? store.pending : [],
    dedupedIncomingStudents
  );
  const sanitizedInputStore: TeamStore = {
    ...store,
    students: dedupedIncomingStudents,
    pending: dedupedIncomingPending,
  };

  const prevById = new Map(prevStore.students.map((s) => [s.id, s]));
  const nextById = new Map(sanitizedInputStore.students.map((s) => [s.id, s]));

  const addedIds: string[] = [];
  const removedIds: string[] = [...dedupDroppedIds];
  const modifiedStudents = new Map<string, Student>();

  prevById.forEach((_, id) => {
    if (!nextById.has(id) && !removedIds.includes(id)) removedIds.push(id);
  });

  nextById.forEach((rawNextSt, id) => {
    const prevSt = prevById.get(id);
    const preservedPhoto =
      rawNextSt.photo || prevSt?.photo || getRememberedStudentPhoto(id) || null;
    if (preservedPhoto) {
      rememberStudentPhoto(id, preservedPhoto);
    }
    const nextSt =
      preservedPhoto && !rawNextSt.photo
        ? { ...rawNextSt, photo: preservedPhoto }
        : rawNextSt;
    if (!prevSt) {
      const stamped = { ...nextSt, updatedAt: nowIso };
      addedIds.push(id);
      modifiedStudents.set(id, stamped);
      return;
    }
    if (studentSignatureWithoutTimestamp(prevSt) !== studentSignatureWithoutTimestamp(nextSt)) {
      const stamped = { ...nextSt, updatedAt: nowIso };
      modifiedStudents.set(id, stamped);
    }
  });

  const configChanged =
    nonStudentConfigSignature(prevStore) !== nonStudentConfigSignature(sanitizedInputStore);
  const rosterChanged = addedIds.length > 0 || removedIds.length > 0;

  // Merge non-clobberingly: keep prevStore's latest version of any student NOT modified in this call!
  const mergedStudents = sanitizedInputStore.students.map((nextSt) => {
    if (modifiedStudents.has(nextSt.id)) {
      return modifiedStudents.get(nextSt.id)!;
    }
    const prevSt = prevById.get(nextSt.id);
    if (prevSt && (prevSt.updatedAt || '') >= (nextSt.updatedAt || '')) {
      return prevSt;
    }
    return nextSt;
  });

  const finalStore: TeamStore = {
    ...sanitizedInputStore,
    students: mergedStudents,
  };

  const changedIds = Array.from(modifiedStudents.keys());
  const needsMainSync = configChanged || rosterChanged;
  if (changedIds.length === 0 && !needsMainSync && removedIds.length === 0) {
    return prevStore;
  }

  // Diff custom/modified exercise library items so additions/edits/deletions sync directly to /exercise_library/{id}
  const prevCustomByName = new Map(
    getCustomExerciseLibraryItems(prevStore).map((ex) => [ex.n, ex])
  );
  const nextCustomByName = new Map(
    getCustomExerciseLibraryItems(finalStore).map((ex) => [ex.n, ex])
  );
  const prevRemovedSet = new Set(prevStore.removedLibNames || []);
  const nextRemovedSet = new Set(finalStore.removedLibNames || []);
  const dirtyLibNames: string[] = [];
  const deletedLibNames: string[] = [];

  nextCustomByName.forEach((ex, name) => {
    const docId = getExerciseDocId(name);
    pendingDeletedExerciseIds.delete(docId);
    const prevEx = prevCustomByName.get(name);
    if (!prevEx || JSON.stringify(prevEx) !== JSON.stringify(ex)) {
      pendingExerciseMap.set(docId, ex);
      dirtyLibNames.push(name);
    }
  });

  prevCustomByName.forEach((_, name) => {
    if (!nextCustomByName.has(name)) {
      const docId = getExerciseDocId(name);
      pendingExerciseMap.delete(docId);
      pendingDeletedExerciseIds.add(docId);
      deletedLibNames.push(name);
    }
  });

  nextRemovedSet.forEach((name) => {
    if (!prevRemovedSet.has(name)) {
      const docId = getExerciseDocId(name);
      pendingExerciseMap.delete(docId);
      pendingDeletedExerciseIds.add(docId);
      deletedLibNames.push(name);
    }
  });

  if (dirtyLibNames.length > 0 || deletedLibNames.length > 0) {
    const existingLibDirty = readUnsyncedLibState();
    const deletedSetNow = new Set(deletedLibNames);
    const dirtySetNow = new Set(dirtyLibNames);
    writeUnsyncedLibState({
      dirtyNames: [
        ...existingLibDirty.dirtyNames.filter((n) => !deletedSetNow.has(n)),
        ...dirtyLibNames,
      ],
      deletedNames: [
        ...existingLibDirty.deletedNames.filter((n) => !dirtySetNow.has(n)),
        ...deletedLibNames,
      ],
    });
  }

  // Diff custom/modified workout templates so additions/edits/deletions sync directly to /workout_templates/{id}
  const prevTemplatesById = new Map(
    getCustomOrModifiedTemplates(prevStore).map((tpl) => [tpl.id, tpl])
  );
  const nextTemplatesById = new Map(
    getCustomOrModifiedTemplates(finalStore).map((tpl) => [tpl.id, tpl])
  );
  const prevRemovedTplSet = new Set(prevStore.removedTemplateIds || []);
  const nextRemovedTplSet = new Set(finalStore.removedTemplateIds || []);
  const dirtyTemplateIds: string[] = [];
  const deletedTemplateIdsNow: string[] = [];

  nextTemplatesById.forEach((tpl, tplId) => {
    pendingDeletedTemplateIds.delete(tplId);
    const prevTpl = prevTemplatesById.get(tplId);
    if (!prevTpl || JSON.stringify(prevTpl) !== JSON.stringify(tpl)) {
      pendingTemplateMap.set(tplId, tpl);
      dirtyTemplateIds.push(tplId);
    }
  });

  prevTemplatesById.forEach((_, tplId) => {
    if (!nextTemplatesById.has(tplId)) {
      pendingTemplateMap.delete(tplId);
      pendingDeletedTemplateIds.add(tplId);
      deletedTemplateIdsNow.push(tplId);
    }
  });

  nextRemovedTplSet.forEach((tplId) => {
    if (!prevRemovedTplSet.has(tplId)) {
      pendingTemplateMap.delete(tplId);
      pendingDeletedTemplateIds.add(tplId);
      deletedTemplateIdsNow.push(tplId);
    }
  });

  if (dirtyTemplateIds.length > 0 || deletedTemplateIdsNow.length > 0) {
    const existingTplDirty = readUnsyncedTemplatesState();
    const deletedTplSetNow = new Set(deletedTemplateIdsNow);
    const dirtyTplSetNow = new Set(dirtyTemplateIds);
    writeUnsyncedTemplatesState({
      dirtyIds: [
        ...existingTplDirty.dirtyIds.filter((id) => !deletedTplSetNow.has(id)),
        ...dirtyTemplateIds,
      ],
      deletedIds: [
        ...existingTplDirty.deletedIds.filter((id) => !dirtyTplSetNow.has(id)),
        ...deletedTemplateIdsNow,
      ],
    });
  }

  storeMutationSeq += 1;
  clearDeferredWorkoutStudentIds(changedIds);
  modifiedStudents.forEach((st, id) => {
    pendingStudentMap.set(id, st);
    clearPersistedDeletedStudentId(id);
  });
  if (removedIds.length > 0) {
    recordPersistedDeletedStudentIds(removedIds);
    removedIds.forEach((id) => {
      pendingStudentMap.delete(id);
      pendingDeletedStudentIds.add(id);
      recentlyDeletedStudentIds.set(id, Date.now());
    });
  }

  if (needsMainSync) {
    pendingMainConfigSync = true;
    pendingRemoteStore = finalStore;
  }

  persistLocalStoreSnapshot(finalStore, needsMainSync, changedIds);
  scheduleRemoteFlush(options?.immediate);
  return finalStore;
};

const FIRESTORE_MEDIA_PREFIX = 'firestore-media://';
const FIRESTORE_MEDIA_MAX_BYTES = 250 * 1024 * 1024; // 250 MB
const FIRESTORE_MEDIA_CHUNK_BYTES = 600 * 1024; // 600 KB binary (< 1 MB Firestore doc limit)

const resolvedFirestoreMediaCache = new Map<
  string,
  { url: string; mimeType: string; name: string }
>();
const resolvedFirestoreMediaInFlight = new Map<
  string,
  Promise<{ url: string; mimeType: string; name: string }>
>();
let serverUploadEndpointUnavailable = false;

const sanitizeMediaMimeType = (
  rawMime: string,
  fallback: string
): string => {
  const base = (rawMime || '').split(';')[0].trim().toLowerCase();
  if (!base || base === 'application/octet-stream' || base.length > 80) {
    return fallback;
  }
  return base;
};

export const normalizePlayableMediaUrl = (url?: string | null): string => {
  let raw = (url || '').trim();
  if (!raw) return '';
  if (raw.startsWith(FIRESTORE_MEDIA_PREFIX) || raw.startsWith('blob:') || raw.startsWith('data:')) {
    return raw;
  }
  if (raw.startsWith('/api/chat/media/')) {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return `${window.location.origin}${raw}`;
    }
    return raw;
  }
  if (
    !/^https?:\/\//i.test(raw) &&
    /^(?:www\.|m\.)?(?:youtube\.com|youtube-nocookie\.com|youtu\.be|vimeo\.com|player\.vimeo\.com|instagram\.com|tiktok\.com|drive\.google\.com|dropbox\.com)\/\S+/i.test(
      raw
    )
  ) {
    raw = `https://${raw}`;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.pathname.startsWith('/api/chat/media/')) {
      const rel = `${parsed.pathname}${parsed.search}`;
      if (typeof window !== 'undefined' && window.location?.origin) {
        return `${window.location.origin}${rel}`;
      }
      return rel;
    }
  } catch {}
  if (/dropbox\.com/i.test(raw)) {
    return raw.includes('raw=1')
      ? raw
      : raw.includes('?')
      ? raw.replace(/[?&]dl=[01]/g, (m) => `${m[0]}raw=1`)
      : `${raw}?raw=1`;
  }
  return raw;
};

export const getAppMediaCompatUrl = (url?: string | null): string | null => {
  const normalized = normalizePlayableMediaUrl(url);
  if (!normalized || normalized.startsWith('blob:') || normalized.startsWith('data:')) {
    return null;
  }
  if (normalized.includes('/api/chat/media/')) {
    const clean = normalized.split('#')[0].split('?')[0];
    return `${clean}?compat=1`;
  }
  return null;
};

const inferChatMediaDescriptor = (
  file: Blob,
  fileName: string,
  mediaHint?: 'video' | 'image' | 'audio'
): { mediaType: 'video' | 'image' | 'audio'; mimeType: string } => {
  const rawMime = (file.type || '').toLowerCase().trim();
  const mime = rawMime.split(';')[0].trim();
  const ext = (fileName.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  if (
    mediaHint === 'image' ||
    mime.startsWith('image/') ||
    ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif'].includes(ext)
  ) {
    const fallback =
      ext === 'png'
        ? 'image/png'
        : ext === 'webp'
        ? 'image/webp'
        : ext === 'gif'
        ? 'image/gif'
        : 'image/jpeg';
    const imageMime = sanitizeMediaMimeType(
      mime.startsWith('image/') ? mime : fallback,
      fallback
    );
    return { mediaType: 'image', mimeType: imageMime };
  }

  if (
    mediaHint === 'audio' ||
    mime.startsWith('audio/') ||
    ['mp3', 'm4a', 'ogg', 'oga', 'opus', 'wav', 'aac', 'flac'].includes(ext)
  ) {
    const fallback =
      ext === 'mp3'
        ? 'audio/mpeg'
        : ext === 'ogg' || ext === 'oga'
        ? 'audio/ogg'
        : ext === 'wav'
        ? 'audio/wav'
        : ext === 'webm'
        ? 'audio/webm'
        : 'audio/mp4';
    const audioMime = sanitizeMediaMimeType(
      mime.startsWith('audio/') ? mime : fallback,
      fallback
    );
    return { mediaType: 'audio', mimeType: audioMime };
  }

  const fallbackVideo =
    ext === 'webm'
      ? 'video/webm'
      : ext === 'mov'
      ? 'video/quicktime'
      : ext === '3gp'
      ? 'video/3gpp'
      : 'video/mp4';
  const videoMime = sanitizeMediaMimeType(
    mime.startsWith('video/') ? mime : fallbackVideo,
    fallbackVideo
  );
  return { mediaType: 'video', mimeType: videoMime };
};

const openMediaCacheDb = (): Promise<IDBDatabase | null> =>
  new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open('teamjohn_chat_media_v1', 1);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains('media')) {
          database.createObjectStore('media');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

const readMediaBlobFromCache = async (
  mediaId: string
): Promise<{ blob: Blob; mimeType: string; name: string } | null> => {
  const database = await openMediaCacheDb();
  if (!database) return null;
  return new Promise((resolve) => {
    const closeDb = () => {
      try {
        database.close();
      } catch {}
    };
    try {
      const tx = database.transaction('media', 'readonly');
      tx.oncomplete = closeDb;
      tx.onerror = closeDb;
      tx.onabort = closeDb;
      const req = tx.objectStore('media').get(mediaId);
      req.onsuccess = () => resolve((req.result as any) || null);
      req.onerror = () => resolve(null);
    } catch {
      closeDb();
      resolve(null);
    }
  });
};

const writeMediaBlobToCache = async (
  mediaId: string,
  entry: { blob: Blob; mimeType: string; name: string }
): Promise<void> => {
  const database = await openMediaCacheDb();
  if (!database) return;
  await new Promise<void>((resolve) => {
    const closeDb = () => {
      try {
        database.close();
      } catch {}
    };
    try {
      const tx = database.transaction('media', 'readwrite');
      tx.objectStore('media').put(entry, mediaId);
      tx.oncomplete = () => {
        closeDb();
        resolve();
      };
      tx.onerror = () => {
        closeDb();
        resolve();
      };
      tx.onabort = () => {
        closeDb();
        resolve();
      };
    } catch {
      closeDb();
      resolve();
    }
  });
};

export const isFirestoreMediaUrl = (url?: string | null): boolean =>
  Boolean(url && url.startsWith(FIRESTORE_MEDIA_PREFIX));

const decodeBase64ToUint8Array = (b64: string): Uint8Array => {
  const normalized = b64.replace(/-/g, '+').replace(/_/g, '/');
  const binStr = atob(normalized);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
};

const fetchFirestoreMediaDocViaRest = async (
  collectionName: string,
  docId: string
): Promise<Record<string, any> | null> => {
  const projectId = firebaseConfig?.projectId;
  const databaseId = (firebaseConfig as any).firestoreDatabaseId || '(default)';
  const apiKey = firebaseConfig?.apiKey;
  if (!projectId || !apiKey) return null;

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents/${encodeURIComponent(
    collectionName
  )}/${encodeURIComponent(docId)}?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, { cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Falha ao baixar mídia da nuvem (HTTP ${res.status}).`);
  }
  const json = (await res.json()) as { fields?: Record<string, any> };
  const fields = json?.fields;
  if (!fields) return null;

  const out: Record<string, any> = {};
  for (const [k, fv] of Object.entries(fields)) {
    if (!fv || typeof fv !== 'object') continue;
    if ('stringValue' in fv) out[k] = String(fv.stringValue);
    else if ('integerValue' in fv) out[k] = Number(fv.integerValue);
    else if ('doubleValue' in fv) out[k] = Number(fv.doubleValue);
    else if ('booleanValue' in fv) out[k] = Boolean(fv.booleanValue);
    else if ('bytesValue' in fv) out[k] = decodeBase64ToUint8Array(String(fv.bytesValue || ''));
    else if ('nullValue' in fv) out[k] = null;
  }
  return out;
};

const readChatMediaManifestWithRetry = async (mediaId: string) => {
  if (!isFirestoreSdkUnavailable()) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const ref = doc(getDb(), 'chat_media', mediaId);
        let snap = attempt === 0 ? await getDoc(ref) : await getDocFromServer(ref);
        if (!snap.exists() && attempt === 0) {
          snap = await getDocFromServer(ref);
        }
        if (snap.exists()) {
          return snap.data() as {
            id: string;
            mediaType: 'video' | 'image' | 'audio';
            mimeType: string;
            name: string;
            size: number;
            totalChunks: number;
          };
        }
      } catch (err) {
        if (isFirestoreInternalAssertionError(err)) {
          void reportFirestoreInternalFailure(err);
          break;
        }
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 350));
        }
      }
    }
  }

  const restDoc = await fetchFirestoreMediaDocViaRest('chat_media', mediaId);
  if (!restDoc) {
    throw new Error('Mídia não encontrada na nuvem.');
  }
  return restDoc as {
    id: string;
    mediaType: 'video' | 'image' | 'audio';
    mimeType: string;
    name: string;
    size: number;
    totalChunks: number;
  };
};

const readChatMediaChunkWithRetry = async (mediaId: string, idx: number): Promise<Uint8Array> => {
  const chunkId = `${mediaId}_${idx}`;
  let lastErr: unknown = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    if (!isFirestoreSdkUnavailable()) {
      try {
        const chunkRef = doc(getDb(), 'chat_media_chunks', chunkId);
        let chunkSnap = attempt === 0 ? await getDoc(chunkRef) : await getDocFromServer(chunkRef);
        if (!chunkSnap.exists() && attempt === 0) {
          chunkSnap = await getDocFromServer(chunkRef);
        }
        if (chunkSnap.exists()) {
          const chunkData = chunkSnap.data() as { data?: Bytes | Uint8Array };
          const rawBytes = chunkData?.data;
          if (rawBytes && typeof (rawBytes as Bytes).toUint8Array === 'function') {
            return (rawBytes as Bytes).toUint8Array();
          }
          if (rawBytes instanceof Uint8Array) {
            return rawBytes;
          }
        }
      } catch (err) {
        lastErr = err;
        if (isFirestoreInternalAssertionError(err)) {
          void reportFirestoreInternalFailure(err);
        }
      }
    }

    try {
      const restChunk = await fetchFirestoreMediaDocViaRest('chat_media_chunks', chunkId);
      if (restChunk?.data instanceof Uint8Array && restChunk.data.byteLength > 0) {
        return restChunk.data;
      }
    } catch (restErr) {
      lastErr = restErr;
    }

    if (attempt < 2) {
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }

  if (lastErr instanceof Error) {
    throw lastErr;
  }
  throw new Error(`Parte ${idx + 1} da mídia ausente ou indisponível.`);
};

export const resolveFirestoreChatMedia = async (
  mediaUrl: string
): Promise<{ url: string; mimeType: string; name: string }> => {
  if (!mediaUrl.startsWith(FIRESTORE_MEDIA_PREFIX)) {
    return { url: normalizePlayableMediaUrl(mediaUrl), mimeType: '', name: '' };
  }

  const mediaId = mediaUrl.slice(FIRESTORE_MEDIA_PREFIX.length).split(/[?#]/)[0];
  const cached = resolvedFirestoreMediaCache.get(mediaId);
  if (cached) return cached;

  const existingPromise = resolvedFirestoreMediaInFlight.get(mediaId);
  if (existingPromise) return existingPromise;

  const job = (async () => {
    try {
      const idbEntry = await readMediaBlobFromCache(mediaId);
      if (idbEntry?.blob && idbEntry.blob.size > 0) {
        const objUrl = URL.createObjectURL(idbEntry.blob);
        const result = {
          url: objUrl,
          mimeType: sanitizeMediaMimeType(idbEntry.mimeType || idbEntry.blob.type || '', 'video/mp4'),
          name: idbEntry.name || 'midia',
        };
        resolvedFirestoreMediaCache.set(mediaId, result);
        return result;
      }

      const manifest = await readChatMediaManifestWithRetry(mediaId);
      const totalChunks = Math.max(1, Number(manifest.totalChunks) || 1);
      const chunkBuffers: Uint8Array[] = new Array(totalChunks);

      const CONCURRENCY = 6;
      for (let start = 0; start < totalChunks; start += CONCURRENCY) {
        const end = Math.min(totalChunks, start + CONCURRENCY);
        const batchIndices: number[] = [];
        for (let i = start; i < end; i++) batchIndices.push(i);

        await Promise.all(
          batchIndices.map(async (idx) => {
            chunkBuffers[idx] = await readChatMediaChunkWithRetry(mediaId, idx);
          })
        );
      }

      const mimeType = sanitizeMediaMimeType(manifest.mimeType || '', 'video/mp4');
      const blobParts: BlobPart[] = chunkBuffers.map((u8) => {
        const copy = new Uint8Array(u8.byteLength);
        copy.set(u8);
        return copy.buffer;
      });
      const blob = new Blob(blobParts, { type: mimeType });
      await writeMediaBlobToCache(mediaId, {
        blob,
        mimeType,
        name: manifest.name || 'midia',
      });

      const objUrl = URL.createObjectURL(blob);
      const result = {
        url: objUrl,
        mimeType,
        name: manifest.name || 'midia',
      };
      resolvedFirestoreMediaCache.set(mediaId, result);
      return result;
    } finally {
      resolvedFirestoreMediaInFlight.delete(mediaId);
    }
  })();

  resolvedFirestoreMediaInFlight.set(mediaId, job);
  return job;
};

const uploadChatMediaToFirestore = async (
  file: Blob,
  fileName: string,
  options?: {
    mediaHint?: 'video' | 'image' | 'audio';
    onProgress?: (percent: number) => void;
  }
): Promise<{ url: string; mediaType: 'video' | 'image' | 'audio'; name: string; size: number }> => {
  if (isRemoteSyncQuotaBlocked()) {
    throw new Error('Limite diário de gravações na nuvem atingido. Tente novamente após a renovação da cota.');
  }
  if (file.size > FIRESTORE_MEDIA_MAX_BYTES) {
    throw new Error(
      'O arquivo excede o limite de 95 MB para envio direto na nuvem. Reduza a resolução (ex: 1080p) ou envie o link do vídeo.'
    );
  }

  const safeName = (fileName || 'midia').slice(0, 240);
  const { mediaType, mimeType } = inferChatMediaDescriptor(file, safeName, options?.mediaHint);
  const mediaId = 'med_' + uid();
  const totalChunks = Math.ceil(file.size / FIRESTORE_MEDIA_CHUNK_BYTES);
  let completedChunks = 0;

  const uploadSingleChunk = async (index: number) => {
    const start = index * FIRESTORE_MEDIA_CHUNK_BYTES;
    const end = Math.min(file.size, start + FIRESTORE_MEDIA_CHUNK_BYTES);
    const ab = await file.slice(start, end).arrayBuffer();
    const bytes = Bytes.fromUint8Array(new Uint8Array(ab));

    let attempt = 0;
    while (true) {
      try {
        await setDoc(doc(getDb(), 'chat_media_chunks', `${mediaId}_${index}`), {
          mediaId,
          index,
          data: bytes,
        });
        break;
      } catch (err) {
        if (isFirestoreInternalAssertionError(err)) {
          void reportFirestoreInternalFailure(err);
        }
        attempt += 1;
        if (isQuotaExceededError(err)) {
          tripQuotaCircuitBreaker();
          throw new Error('Limite diário de gravações na nuvem atingido. Tente novamente mais tarde.');
        }
        if (attempt >= 3) throw err;
        await new Promise((r) => setTimeout(r, 700 * attempt));
      }
    }

    completedChunks += 1;
    options?.onProgress?.(Math.min(95, Math.round((completedChunks / totalChunks) * 95)));
  };

  const CONCURRENCY = 3;
  for (let start = 0; start < totalChunks; start += CONCURRENCY) {
    const batch: Promise<void>[] = [];
    for (let i = start; i < Math.min(totalChunks, start + CONCURRENCY); i++) {
      batch.push(uploadSingleChunk(i));
    }
    await Promise.all(batch);
  }

  await setDoc(doc(getDb(), 'chat_media', mediaId), {
    id: mediaId,
    mediaType,
    mimeType,
    name: safeName,
    size: file.size,
    totalChunks,
    createdAt: new Date().toISOString(),
  });

  // Pre-seed local cache so sender sees it immediately with zero extra reads
  const objUrl = URL.createObjectURL(file);
  resolvedFirestoreMediaCache.set(mediaId, {
    url: objUrl,
    mimeType,
    name: safeName,
  });
  void writeMediaBlobToCache(mediaId, {
    blob: file,
    mimeType,
    name: safeName,
  });

  options?.onProgress?.(100);
  return {
    url: `${FIRESTORE_MEDIA_PREFIX}${mediaId}`,
    mediaType,
    name: safeName,
    size: file.size,
  };
};

export const uploadChatMedia = async (
  file: Blob,
  fileName: string,
  options?: {
    mediaHint?: 'video' | 'image' | 'audio';
    preferFirestore?: boolean;
    onProgress?: (percent: number) => void;
  }
): Promise<{ url: string; mediaType: 'video' | 'image' | 'audio'; name: string; size: number }> => {
  if (!file || file.size === 0) {
    throw new Error('O arquivo selecionado está vazio (0 bytes).');
  }

  const safeName = fileName || 'midia';
  const contentType = file.type || 'application/octet-stream';
  const mediaHint = options?.mediaHint;
  const CHUNK_SIZE = 1024 * 1024; // 1 MB per request (safe on mobile 4G, iOS/Android & all proxies)

  if (serverUploadEndpointUnavailable) {
    return uploadChatMediaToFirestore(file, safeName, options);
  }

  if (
    options?.preferFirestore &&
    file.size <= FIRESTORE_MEDIA_MAX_BYTES &&
    !isRemoteSyncQuotaBlocked() &&
    !isFirestoreSdkUnavailable()
  ) {
    try {
      return await uploadChatMediaToFirestore(file, safeName, options);
    } catch {
      // Fall through to relative /api/chat/upload fallback
    }
  }

  const isStaticHostMissingBackendErr = (err: any) => {
    const st = err?.status;
    return st === 404 || st === 405 || st === 501 || Boolean(err?.nonJson);
  };

  const parseJsonResponse = async (res: Response, fallbackMsg: string) => {
    const rawText = await res.text();
    let data: any = null;
    try {
      data = JSON.parse(rawText);
    } catch {}
    if (!res.ok) {
      const err: any = new Error(data?.error || `${fallbackMsg} (HTTP ${res.status}).`);
      err.status = res.status;
      if (!data) err.nonJson = true;
      throw err;
    }
    if (!data || typeof data !== 'object') {
      const err: any = new Error(`${fallbackMsg} (resposta inválida do servidor).`);
      err.status = res.status;
      err.nonJson = true;
      throw err;
    }
    return data;
  };

  const fetchWithTimeout = async (url: string, init: RequestInit, timeoutMs: number) => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        const timeoutErr: any = new Error('Tempo limite excedido ao enviar mídia. Verifique sua conexão e tente novamente.');
        timeoutErr.status = 408;
        throw timeoutErr;
      }
      throw err;
    } finally {
      window.clearTimeout(timer);
    }
  };

  const withRetry = async <T,>(fn: () => Promise<T>, maxAttempts = 4): Promise<T> => {
    let attempt = 0;
    while (true) {
      try {
        return await fn();
      } catch (err: any) {
        attempt += 1;
        const status = err?.status;
        if (
          isStaticHostMissingBackendErr(err) ||
          attempt >= maxAttempts ||
          (status && status >= 400 && status < 500 && status !== 429 && status !== 408)
        ) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 700 * attempt));
      }
    }
  };

  const normalizeMediaResult = (data: {
    url: string;
    mediaType: 'video' | 'image' | 'audio';
    name: string;
    size: number;
  }) => {
    const resolvedUrl = String(data?.url || '');
    // Keep /api/chat/media/... paths relative so links never bind to trainer-only ais-dev-* origins
    return { ...data, url: resolvedUrl.slice(0, 950) };
  };

  const tryMirrorUploadedMediaToFirestore = async (
    serverRelativeUrl: string,
    fallbackBlob: Blob,
    mediaTypeHint: 'video' | 'image' | 'audio'
  ): Promise<{ url: string; mediaType: 'video' | 'image' | 'audio'; name: string; size: number } | null> => {
    if (isRemoteSyncQuotaBlocked() || isFirestoreSdkUnavailable()) return null;
    let blobToStore: Blob = fallbackBlob;
    try {
      if (serverRelativeUrl.startsWith('/')) {
        const fetched = await fetch(serverRelativeUrl);
        if (fetched.ok) {
          const downloaded = await fetched.blob();
          if (downloaded && downloaded.size > 0 && downloaded.size <= FIRESTORE_MEDIA_MAX_BYTES) {
            blobToStore = downloaded;
          }
        }
      }
    } catch {}
    if (!blobToStore || blobToStore.size <= 0 || blobToStore.size > FIRESTORE_MEDIA_MAX_BYTES) {
      return null;
    }
    try {
      return await uploadChatMediaToFirestore(blobToStore, safeName, {
        mediaHint: mediaTypeHint,
        onProgress: options?.onProgress,
      });
    } catch {
      if (blobToStore !== fallbackBlob && fallbackBlob.size > 0 && fallbackBlob.size <= FIRESTORE_MEDIA_MAX_BYTES) {
        try {
          return await uploadChatMediaToFirestore(fallbackBlob, safeName, {
            mediaHint: mediaTypeHint,
            onProgress: options?.onProgress,
          });
        } catch {}
      }
      return null;
    }
  };

  try {
    // Small files (<= 1 MB): single fast request using materialized ArrayBuffer
    if (file.size <= CHUNK_SIZE) {
      options?.onProgress?.(30);
      const params = new URLSearchParams({ name: safeName });
      if (mediaHint) params.set('kind', mediaHint);

      const buffer = await file.arrayBuffer();
      const data = await withRetry(async () => {
        const res = await fetchWithTimeout(
          `/api/chat/upload?${params.toString()}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': contentType,
              'X-File-Name': encodeURIComponent(safeName),
              ...(mediaHint ? { 'X-Media-Kind': mediaHint } : {}),
            },
            body: buffer,
          },
          60_000
        );
        return parseJsonResponse(res, 'Falha ao enviar arquivo');
      });

      const normalized = normalizeMediaResult(data);
      options?.onProgress?.(100);
      return normalized;
    }

    // Larger files (> 1 MB, up to 500 MB): 1 MB chunked upload with ArrayBuffer + offset + retry
    const { uploadId } = await withRetry(async () => {
      const initRes = await fetchWithTimeout(
        '/api/chat/upload/init',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: safeName,
            contentType,
            totalSize: file.size,
            mediaHint: mediaHint || 'video',
          }),
        },
        30_000
      );
      return parseJsonResponse(initRes, 'Falha ao iniciar envio do vídeo');
    });

    if (!uploadId) {
      throw new Error('Não foi possível inicializar a sessão de upload.');
    }

    const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
    let uploadedBytes = 0;

    for (let index = 0; index < totalChunks; index++) {
      const start = index * CHUNK_SIZE;
      const end = Math.min(file.size, start + CHUNK_SIZE);
      const chunkBlob = file.slice(start, end);
      const chunkBuffer = await chunkBlob.arrayBuffer();

      await withRetry(async () => {
        const chunkRes = await fetchWithTimeout(
          `/api/chat/upload/chunk?uploadId=${encodeURIComponent(uploadId)}&offset=${start}&index=${index}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: chunkBuffer,
          },
          60_000
        );
        return parseJsonResponse(chunkRes, 'Falha ao enviar parte do vídeo');
      });

      uploadedBytes = end;
      options?.onProgress?.(Math.min(98, Math.round((uploadedBytes / file.size) * 100)));
    }

    const result = await withRetry(async () => {
      const completeRes = await fetchWithTimeout(
        '/api/chat/upload/complete',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uploadId }),
        },
        180_000
      );
      return parseJsonResponse(completeRes, 'Falha ao finalizar o envio do vídeo');
    }, 2);

    const normalized = normalizeMediaResult(result);
    options?.onProgress?.(100);
    return normalized;
  } catch (err: any) {
    if (isStaticHostMissingBackendErr(err) || file.size <= FIRESTORE_MEDIA_MAX_BYTES) {
      if (isStaticHostMissingBackendErr(err)) {
        serverUploadEndpointUnavailable = true;
      }
      if (file.size <= FIRESTORE_MEDIA_MAX_BYTES && !isRemoteSyncQuotaBlocked()) {
        try {
          return await uploadChatMediaToFirestore(file, safeName, options);
        } catch {}
      }
    }
    throw err;
  }
};

const hashMediaUrlKey = (url: string): string => {
  let hash = 2166136261;
  for (let i = 0; i < url.length; i++) {
    hash ^= url.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `ext_${(hash >>> 0).toString(36)}`;
};

const resolvedExternalMediaCache = new Map<string, { url: string; mimeType: string; fromCache: boolean }>();

const extractYouTubeVideoId = (rawUrl: string): string | null => {
  if (!rawUrl || /youtube\.com\/results/i.test(rawUrl)) return null;
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (host.includes('youtu.be')) {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      if (id && /^[\w-]{11}$/.test(id)) return id;
    }
    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      const vParam = parsed.searchParams.get('v');
      if (vParam && /^[\w-]{11}$/.test(vParam)) return vParam;
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (
        parts.length >= 2 &&
        ['shorts', 'embed', 'live', 'v'].includes(parts[0].toLowerCase()) &&
        /^[\w-]{11}$/.test(parts[1])
      ) {
        return parts[1];
      }
    }
  } catch {}
  const ytMatch = rawUrl.match(
    /(?:youtu\.be\/|[?&]v=|\/(?:shorts|embed|live|v)\/)([\w-]{11})(?:[?&#/]|$)/i
  );
  return ytMatch ? ytMatch[1] : null;
};

const isNonDirectWebPageVideoUrl = (rawUrl: string): boolean => {
  const lower = rawUrl.toLowerCase();
  if (lower.startsWith('blob:') || lower.startsWith('data:') || lower.includes('/api/chat/media/')) {
    return false;
  }
  if (/\.(mp4|m4v|mov|webm|mkv|avi|3gp|ogv)(?:[?#]|$)/i.test(lower)) {
    return false;
  }
  return /(?:youtube\.com\/(?:results|@|channel\/|c\/|playlist)|instagram\.com|tiktok\.com|facebook\.com|fb\.watch)/i.test(
    lower
  );
};

export const cacheDirectVideoUrl = async (videoUrl: string): Promise<boolean> => {
  const normalizedUrl = normalizePlayableMediaUrl(videoUrl);
  if (!normalizedUrl || isFirestoreMediaUrl(normalizedUrl)) return false;
  if (
    /youtu\.be\/|youtube\.com|youtube-nocookie\.com|vimeo\.com|drive\.google\.com|instagram\.com|tiktok\.com/i.test(
      normalizedUrl
    )
  ) {
    return false;
  }
  const cacheKey = hashMediaUrlKey(normalizedUrl);
  try {
    const existing = await readMediaBlobFromCache(cacheKey);
    if (existing?.blob && existing.blob.size > 0) return true;
    const res = await fetch(normalizedUrl, { mode: 'cors' });
    if (!res.ok) return false;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html') || contentType.includes('application/json')) {
      return false;
    }
    const blob = await res.blob();
    if (!blob || blob.size === 0 || blob.size > FIRESTORE_MEDIA_MAX_BYTES) return false;
    if ((blob.type || '').toLowerCase().includes('text/html')) return false;
    const mimeType = sanitizeMediaMimeType(blob.type || '', 'video/mp4');
    await writeMediaBlobToCache(cacheKey, {
      blob,
      mimeType,
      name: 'exercicio.mp4',
    });
    const objUrl = URL.createObjectURL(blob);
    resolvedExternalMediaCache.set(cacheKey, { url: objUrl, mimeType, fromCache: true });
    return true;
  } catch {
    return false;
  }
};

export const resolveExerciseVideoForPlayback = async (
  videoUrl?: string | null,
  localBlobKey?: string | null
): Promise<{
  kind: 'direct' | 'youtube' | 'vimeo' | 'embed';
  url: string;
  mimeType: string;
  fromCache: boolean;
} | null> => {
  if (localBlobKey) {
    const localBlob = await getVideoBlob(localBlobKey);
    if (localBlob && localBlob.size > 0) {
      return {
        kind: 'direct',
        url: URL.createObjectURL(localBlob),
        mimeType: sanitizeMediaMimeType(localBlob.type || '', 'video/mp4'),
        fromCache: true,
      };
    }
  }

  let raw = normalizePlayableMediaUrl(videoUrl);
  if (!raw) return null;

  const ytId = extractYouTubeVideoId(raw);
  if (ytId) {
    return {
      kind: 'youtube',
      url: `https://www.youtube.com/embed/${ytId}?playsinline=1&rel=0`,
      mimeType: 'text/html',
      fromCache: false,
    };
  }

  const vimeoMatch = raw.match(/vimeo\.com\/(?:(?:channels\/[\w-]+\/|groups\/[\w-]+\/videos\/|video\/))?(\d+)/i);
  if (vimeoMatch) {
    return {
      kind: 'vimeo',
      url: `https://player.vimeo.com/video/${vimeoMatch[1]}?playsinline=1`,
      mimeType: 'text/html',
      fromCache: false,
    };
  }

  const driveMatch =
    raw.match(/drive\.google\.com\/file\/d\/([\w-]+)/i) ||
    raw.match(/drive\.google\.com\/open\?id=([\w-]+)/i) ||
    raw.match(/drive\.google\.com\/uc\?(?:[^#]*&)?id=([\w-]+)/i);
  if (driveMatch) {
    return {
      kind: 'embed',
      url: `https://drive.google.com/file/d/${driveMatch[1]}/preview`,
      mimeType: 'text/html',
      fromCache: false,
    };
  }

  if (isNonDirectWebPageVideoUrl(raw)) {
    return null;
  }

  if (isFirestoreMediaUrl(raw)) {
    const resolved = await resolveFirestoreChatMedia(raw);
    return {
      kind: 'direct',
      url: resolved.url,
      mimeType: resolved.mimeType || 'video/mp4',
      fromCache: true,
    };
  }

  const cacheKey = hashMediaUrlKey(raw);
  const mem = resolvedExternalMediaCache.get(cacheKey);
  if (mem) {
    return {
      kind: 'direct',
      url: mem.url,
      mimeType: mem.mimeType,
      fromCache: true,
    };
  }

  const cachedEntry = await readMediaBlobFromCache(cacheKey);
  if (cachedEntry?.blob && cachedEntry.blob.size > 0) {
    const objUrl = URL.createObjectURL(cachedEntry.blob);
    const mimeType = sanitizeMediaMimeType(
      cachedEntry.mimeType || cachedEntry.blob.type || '',
      'video/mp4'
    );
    resolvedExternalMediaCache.set(cacheKey, { url: objUrl, mimeType, fromCache: true });
    return {
      kind: 'direct',
      url: objUrl,
      mimeType,
      fromCache: true,
    };
  }

  return {
    kind: 'direct',
    url: raw,
    mimeType: raw.toLowerCase().includes('.webm')
      ? 'video/webm'
      : raw.toLowerCase().includes('.mov')
      ? 'video/quicktime'
      : 'video/mp4',
    fromCache: false,
  };
};

export const upsertAccessorySessionLog = (
  student: Student,
  params: {
    exerciseName: string;
    loadKg: number;
    reps: number;
    sets: number;
    notes?: string;
    weekIndex?: number;
    tab?: string;
    dateISO?: string;
    source?: 'accessory' | 'workout';
  }
) => {
  const dateISO = params.dateISO || iso(new Date());
  const nowIso = new Date().toISOString();
  const cleanName = params.exerciseName.trim();
  const cleanNotes = params.notes?.trim() || undefined;
  const cleanLoad = Math.max(0, Math.round((Number(params.loadKg) || 0) * 10) / 10);
  const cleanReps = Math.max(1, Math.round(Number(params.reps) || 1));
  const cleanSets = Math.max(1, Math.round(Number(params.sets) || 1));
  const entrySource = params.source || 'accessory';

  student.logs = student.logs || [];
  const existingIdx = student.logs.findIndex(
    (entry) =>
      entry.kind !== 'diario' &&
      entry.d === dateISO &&
      entry.l.trim().toLowerCase() === cleanName.toLowerCase() &&
      (entry.source === 'accessory' ||
        entry.source === 'workout' ||
        (params.weekIndex !== undefined && entry.weekIndex === params.weekIndex))
  );

  const nextEntry = {
    d: dateISO,
    l: cleanName,
    k: cleanLoad,
    r: cleanReps,
    sets: cleanSets,
    kind: 'lift' as const,
    source: entrySource,
    ...(params.weekIndex !== undefined ? { weekIndex: params.weekIndex } : {}),
    ...(params.tab ? { tab: params.tab } : {}),
    ...(cleanNotes ? { notes: cleanNotes } : {}),
    createdAt: nowIso,
  };

  if (existingIdx >= 0) {
    student.logs[existingIdx] = nextEntry;
  } else {
    student.logs.push(nextEntry);
  }

  student.lastWorkoutDate = dateISO;
  student.lastWorkoutTime = nowIso;
  student.activityDates = student.activityDates || [];
  if (!student.activityDates.includes(dateISO)) {
    student.activityDates.push(dateISO);
  }
};

export const loadSession = (): UserSession | null => {
  try {
    const rawLocal = localStorage.getItem(SESSION_KEY);
    if (rawLocal) return JSON.parse(rawLocal);
    const rawSession = sessionStorage.getItem(SESSION_KEY);
    if (rawSession) return JSON.parse(rawSession);
  } catch (e) {}
  return null;
};

export const saveSession = (sess: UserSession | null, persist = true) => {
  try {
    if (sess) {
      const serialized = JSON.stringify(sess);
      sessionStorage.setItem(SESSION_KEY, serialized);
      if (persist) {
        localStorage.setItem(SESSION_KEY, serialized);
      } else {
        localStorage.removeItem(SESSION_KEY);
      }
    } else {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_KEY);
    }
  } catch (e) {}
};

export const loadLastLoginTab = (): 'c' | 'a' => {
  try {
    const raw = localStorage.getItem(LOGIN_TAB_KEY);
    if (raw === 'c' || raw === 'a') return raw;
  } catch {}
  return 'a';
};

export const saveLastLoginTab = (tab: 'c' | 'a') => {
  try {
    localStorage.setItem(LOGIN_TAB_KEY, tab);
  } catch {}
};

export const loadSavedStudentAccounts = (): SavedStudentAccount[] => {
  try {
    const raw = localStorage.getItem(SAVED_STUDENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is SavedStudentAccount => Boolean(x && typeof x.id === 'string' && typeof x.user === 'string'))
      : [];
  } catch {
    return [];
  }
};

export const saveStudentAccountLogin = (student: Student): SavedStudentAccount[] => {
  const entry: SavedStudentAccount = {
    id: student.id,
    name: student.name,
    user: student.user,
    ph: student.ph,
    photo: student.photo || null,
    mod: student.mod,
    savedAt: new Date().toISOString(),
  };
  const existing = loadSavedStudentAccounts().filter((a) => a.id !== student.id);
  const next = [entry, ...existing].slice(0, 5);
  try {
    localStorage.setItem(SAVED_STUDENTS_KEY, JSON.stringify(next));
  } catch {
    // Retry without photo thumbnails if localStorage quota is tight
    const slim = next.map((a) => ({ ...a, photo: null }));
    try {
      localStorage.setItem(SAVED_STUDENTS_KEY, JSON.stringify(slim));
    } catch {}
  }
  return next;
};

export const removeSavedStudentAccount = (studentId: string): SavedStudentAccount[] => {
  const next = loadSavedStudentAccounts().filter((a) => a.id !== studentId);
  try {
    if (next.length === 0) {
      localStorage.removeItem(SAVED_STUDENTS_KEY);
    } else {
      localStorage.setItem(SAVED_STUDENTS_KEY, JSON.stringify(next));
    }
  } catch {}
  return next;
};

export const generateStudentAccessToken = (): string => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let token = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(20);
      crypto.getRandomValues(bytes);
      for (let i = 0; i < bytes.length; i++) {
        token += alphabet[bytes[i] % alphabet.length];
      }
      return token;
    }
  } catch {}
  return `${uid()}${Math.random().toString(36).slice(2, 10)}`.slice(0, 20);
};

export const buildStudentDirectAccessUrl = (studentId: string, token: string): string => {
  if (typeof window === 'undefined') return `?acesso=${encodeURIComponent(studentId)}.${encodeURIComponent(token)}`;
  const url = new URL(window.location.href);
  url.searchParams.delete('view');
  url.searchParams.delete('anamnese');
  url.searchParams.set('acesso', `${studentId}.${token}`);
  return url.toString();
};

export const buildStudentAnamnesisUrl = (studentId: string, token: string): string => {
  if (typeof window === 'undefined') return `?anamnese=${encodeURIComponent(studentId)}.${encodeURIComponent(token)}`;
  const url = new URL(window.location.href);
  url.searchParams.delete('view');
  url.searchParams.delete('acesso');
  url.searchParams.set('anamnese', `${studentId}.${token}`);
  return url.toString();
};

export const fetchStudentDocFromServer = async (
  studentIdOrUser: string,
  options?: { fresh?: boolean }
): Promise<Student | null> => {
  const absorbDoc = (data: Student | undefined | null): Student | null => {
    if (!data?.id) return null;
    if (data.rosterSummaryOnly) {
      const current = getLatestStore();
      const existingFull = current.students.find((s) => s.id === data.id && !s.rosterSummaryOnly);
      return existingFull || data;
    }
    const current = getLatestStore();
    const existing = current.students.find((s) => s.id === data.id);
    const resolvedPhoto =
      data.photo || existing?.photo || getRememberedStudentPhoto(data.id) || null;
    if (resolvedPhoto) {
      rememberStudentPhoto(data.id, resolvedPhoto);
    }
    const hydratedData: Student =
      !data.photo && resolvedPhoto ? { ...data, photo: resolvedPhoto } : data;
    remoteStudentDocsMap.set(hydratedData.id, hydratedData);
    const updatedStudents = existing
      ? current.students.map((s) =>
          s.id === hydratedData.id &&
          (s.rosterSummaryOnly || (hydratedData.updatedAt || '') >= (s.updatedAt || ''))
            ? hydratedData
            : s
        )
      : [...current.students, hydratedData];
    latestAuthoritativeStore = normalizeStore({
      ...current,
      students: updatedStudents,
    });
    persistLocalStoreSnapshot(latestAuthoritativeStore, false);
    return latestAuthoritativeStore.students.find((s) => s.id === hydratedData.id) || hydratedData;
  };

  const querySuffix = options?.fresh ? '?fresh=1' : '';
  const relay = await safeFetchApiJson<{ student?: Student | null; id?: string }>(
    `/api/students/${encodeURIComponent(studentIdOrUser)}${querySuffix}`
  );
  if (relay.ok && relay.data) {
    const st = (relay.data.student || (relay.data.id ? relay.data : null)) as Student | null;
    if (st && st.id && !st.rosterSummaryOnly) {
      return absorbDoc(st);
    }
  }

  const isKvPrimary = await isVercelKvPrimaryStorage();
  if (!isKvPrimary && !isFirestoreSdkUnavailable() && !isRemoteSyncQuotaBlocked()) {
    try {
      const snap = await getDoc(doc(getDb(), 'students', studentIdOrUser));
      if (snap.exists()) {
        const sdkStudent = snap.data() as Student;
        if (sdkStudent?.id && !sdkStudent.rosterSummaryOnly) {
          return absorbDoc(sdkStudent);
        }
      }
    } catch {}
  }

  return null;
};

export const loadSidebarCollapsed = (): boolean => {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1';
  } catch (e) {
    return false;
  }
};

export const saveSidebarCollapsed = (col: boolean) => {
  try {
    localStorage.setItem(COLLAPSED_KEY, col ? '1' : '0');
  } catch (e) {}
};

// IndexedDB Helper for Local Video Blobs (guarded for mobile private browsing)
const openIDB = (): Promise<IDBDatabase> => {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível'));
      return;
    }
    try {
      const request = indexedDB.open('tj_videos_db', 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('videos')) {
          request.result.createObjectStore('videos');
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    } catch (err) {
      reject(err);
    }
  });
};

export const saveVideoBlob = async (key: string, blob: Blob): Promise<void> => {
  const idb = await openIDB();
  return new Promise((resolve, reject) => {
    const closeDb = () => {
      try {
        idb.close();
      } catch {}
    };
    try {
      const tx = idb.transaction('videos', 'readwrite');
      tx.objectStore('videos').put(blob, key);
      tx.oncomplete = () => {
        closeDb();
        resolve();
      };
      tx.onerror = () => {
        closeDb();
        reject(tx.error);
      };
      tx.onabort = () => {
        closeDb();
        reject(tx.error);
      };
    } catch (err) {
      closeDb();
      reject(err);
    }
  });
};

export const getVideoBlob = async (key: string): Promise<Blob | null> => {
  try {
    const idb = await openIDB();
    return await new Promise((resolve, reject) => {
      const closeDb = () => {
        try {
          idb.close();
        } catch {}
      };
      try {
        const tx = idb.transaction('videos', 'readonly');
        tx.oncomplete = closeDb;
        tx.onerror = closeDb;
        tx.onabort = closeDb;
        const req = tx.objectStore('videos').get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      } catch (err) {
        closeDb();
        reject(err);
      }
    });
  } catch {
    return null;
  }
};

export const removeVideoBlob = async (key: string): Promise<void> => {
  try {
    const idb = await openIDB();
    await new Promise<void>((resolve, reject) => {
      const closeDb = () => {
        try {
          idb.close();
        } catch {}
      };
      try {
        const tx = idb.transaction('videos', 'readwrite');
        tx.objectStore('videos').delete(key);
        tx.oncomplete = () => {
          closeDb();
          resolve();
        };
        tx.onerror = () => {
          closeDb();
          reject(tx.error);
        };
        tx.onabort = () => {
          closeDb();
          reject(tx.error);
        };
      } catch (err) {
        closeDb();
        reject(err);
      }
    });
  } catch {}
};

// JSON Data Backup & Restore Helpers
export const exportBackupJSON = (store: TeamStore) => {
  const dataStr = JSON.stringify(store, null, 2);
  const blob = new Blob([dataStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const dateStr = iso(new Date());
  const a = document.createElement('a');
  a.href = url;
  a.download = `backup_team_john_${dateStr}.json`;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
};

export const exportStudentBackupJSON = (
  student: Student,
  options?: { onlyPublishedWeeks?: boolean }
) => {
  const { ph: _ignoredPh, accessToken: _ignoredToken, ...restStudent } = student;
  const exportWeeks = options?.onlyPublishedWeeks
    ? (student.weeks || []).filter((w) => Boolean(w.pub))
    : student.weeks || [];
  const safeStudent = {
    ...restStudent,
    weeks: exportWeeks,
  };
  const payload = {
    version: 1,
    scope: 'student_backup' as const,
    exportedAt: new Date().toISOString(),
    summary: {
      weeksCount: exportWeeks.length,
      logsCount: (student.logs || []).length,
      bwLogsCount: (student.bwLogs || []).length,
      mealLogsCount: (student.mealLogs || []).length,
      goalsCount: (student.goals || []).length,
      badgesCount: (student.badges || []).length,
    },
    student: safeStudent,
  };

  const dataStr = JSON.stringify(payload, null, 2);
  const blob = new Blob([dataStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const dateStr = iso(new Date());
  const rawSlug = (student.name || student.user || 'atleta')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const slug = rawSlug || 'atleta';

  const a = document.createElement('a');
  a.href = url;
  a.download = `backup_progresso_${slug}_${dateStr}.json`;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
};

export const importStudentBackupJSON = (file: File, currentStudentId: string): Promise<TeamStore> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string;
        const parsed = JSON.parse(text);
        if (!parsed || (parsed.scope !== 'student_backup' && !parsed.student)) {
          throw new Error('Arquivo de backup do aluno inválido.');
        }
        const incomingStudent = parsed.student || parsed;
        if (!incomingStudent || !incomingStudent.id) {
          throw new Error('Dados do aluno ausentes no backup.');
        }
        const targetId = currentStudentId || incomingStudent.id;
        const currentStore = getLatestStore();
        const updatedStudents = currentStore.students.map((s) => {
          if (s.id === targetId) {
            return {
              ...s,
              ...incomingStudent,
              id: targetId,
              ph: s.ph,
              accessToken: s.accessToken || incomingStudent.accessToken,
              updatedAt: new Date().toISOString(),
            };
          }
          return s;
        });
        const nextStore = {
          ...currentStore,
          students: updatedStudents,
        };
        const normalized = normalizeStore(nextStore);
        saveStore(normalized);
        resolve(normalized);
      } catch (err: any) {
        reject(err?.message || 'Erro ao importar backup do aluno.');
      }
    };
    reader.onerror = () => reject('Erro ao ler o arquivo.');
    reader.readAsText(file);
  });
};

export const importBackupJSON = (file: File): Promise<TeamStore> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string;
        const rawParsed = JSON.parse(text) as Partial<TeamStore> & { store?: Partial<TeamStore> };
        const candidate: Partial<TeamStore> | null =
          rawParsed && Array.isArray(rawParsed.students)
            ? rawParsed
            : rawParsed?.store && Array.isArray(rawParsed.store.students)
            ? rawParsed.store
            : null;

        if (!candidate || !Array.isArray(candidate.students)) {
          throw new Error('Formato de arquivo JSON inválido. O arquivo não contém a estrutura de dados da plataforma.');
        }

        const normalized = normalizeStore(candidate);
        const committed = saveStore(normalized, { immediate: true });
        resolve(committed);
      } catch (err: any) {
        reject(err?.message || 'Erro ao processar o arquivo de backup.');
      }
    };
    reader.onerror = () => reject('Erro ao ler o arquivo.');
    reader.readAsText(file);
  });
};

export const exportExerciseLibraryJSON = (store: TeamStore): { customCount: number; totalCount: number } => {
  const customItems = getCustomExerciseLibraryItems(store);
  const payload = {
    version: 1,
    scope: 'exercise_library_backup' as const,
    exportedAt: new Date().toISOString(),
    customCount: customItems.length,
    totalCount: (store.lib || []).length,
    items: customItems,
    removedLibNames: store.removedLibNames || [],
  };
  const dataStr = JSON.stringify(payload, null, 2);
  const blob = new Blob([dataStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const dateStr = iso(new Date());
  const a = document.createElement('a');
  a.href = url;
  a.download = `backup_biblioteca_exercicios_team_john_${dateStr}.json`;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);

  return { customCount: customItems.length, totalCount: (store.lib || []).length };
};

export const importExerciseLibraryJSON = (
  file: File
): Promise<{ store: TeamStore; importedCount: number; totalCustomCount: number }> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string;
        const parsed = JSON.parse(text);
        let incomingRaw: any[] = [];
        if (Array.isArray(parsed)) {
          incomingRaw = parsed;
        } else if (parsed && Array.isArray(parsed.items)) {
          incomingRaw = parsed.items;
        } else if (parsed && Array.isArray(parsed.lib)) {
          incomingRaw = parsed.lib;
        } else {
          throw new Error(
            'Arquivo inválido. Selecione um backup da biblioteca de exercícios (.json) ou backup completo da plataforma.'
          );
        }

        const validIncoming: ExerciseLibraryItem[] = incomingRaw
          .filter((item) => item && typeof item.n === 'string' && item.n.trim().length > 0)
          .map((item) => ({
            ...item,
            n: String(item.n).trim().slice(0, 100),
            g: (item.g || 'Pernas') as MuscleGroup,
          }));

        if (validIncoming.length === 0) {
          throw new Error('Nenhum exercício válido encontrado neste arquivo.');
        }

        const latest = getLatestStore();
        const incomingByLower = new Map<string, ExerciseLibraryItem>();
        validIncoming.forEach((ex) => {
          incomingByLower.set(ex.n.toLowerCase(), ex);
        });

        let importedCount = 0;
        const mergedLib: ExerciseLibraryItem[] = [];
        const seenLower = new Set<string>();

        // First update existing matches or place imported custom exercises cleanly at the top
        validIncoming.forEach((ex) => {
          const lower = ex.n.toLowerCase();
          if (seenLower.has(lower)) return;
          seenLower.add(lower);
          const existing = latest.lib.find((cur) => cur.n.toLowerCase() === lower);
          const mergedItem = existing ? { ...existing, ...ex, n: ex.n } : ex;
          if (!isUnmodifiedDefaultLibItem(mergedItem) || !existing) {
            importedCount += 1;
          }
          mergedLib.push(mergedItem);
        });

        latest.lib.forEach((cur) => {
          const lower = cur.n.toLowerCase();
          if (!seenLower.has(lower)) {
            seenLower.add(lower);
            mergedLib.push(cur);
          }
        });

        const nextRemoved = (latest.removedLibNames || []).filter(
          (name) => !incomingByLower.has(name.toLowerCase())
        );

        const nextStore = normalizeStore({
          ...latest,
          lib: mergedLib,
          removedLibNames: nextRemoved,
        });

        const committed = saveStore(nextStore, { immediate: true });
        void syncExerciseLibraryToCloud(committed);
        resolve({
          store: committed,
          importedCount,
          totalCustomCount: getCustomExerciseLibraryItems(committed).length,
        });
      } catch (err: any) {
        reject(new Error(err?.message || 'Erro ao importar arquivo da biblioteca.'));
      }
    };
    reader.onerror = () => reject(new Error('Erro ao ler o arquivo selecionado.'));
    reader.readAsText(file);
  });
};

export const syncExerciseLibraryToCloud = async (
  storeOverride?: TeamStore
): Promise<{
  ok: boolean;
  customCount: number;
  firestoreSynced: boolean;
  kvSynced: boolean;
  quotaExceeded: boolean;
  offline?: boolean;
  error?: string;
}> => {
  const normalized = normalizeStore(storeOverride || getLatestStore());
  const customItems = getCustomExerciseLibraryItems(normalized);

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    persistLocalStoreSnapshot(normalized, true);
    customItems.forEach((ex) => pendingExerciseMap.set(getExerciseDocId(ex.n), ex));
    writeUnsyncedLibState({
      dirtyNames: customItems.map((ex) => ex.n),
      deletedNames: readUnsyncedLibState().deletedNames,
    });
    updateSyncStatus({ phase: 'offline', hasPending: true, connectionSource: 'local' });
    return {
      ok: false,
      customCount: customItems.length,
      firestoreSynced: false,
      kvSynced: false,
      quotaExceeded: false,
      offline: true,
      error: 'Sem conexão com a internet. Os exercícios estão salvos no dispositivo e serão enviados assim que conectar.',
    };
  }

  // Persist locally & IndexedDB first
  customItems.forEach((ex) => pendingExerciseMap.set(getExerciseDocId(ex.n), ex));
  pendingMainConfigSync = true;
  pendingRemoteStore = normalized;
  persistLocalStoreSnapshot(normalized, true);
  updateSyncStatus({ phase: 'syncing', hasPending: true });

  await isVercelKvPrimaryStorage();
  const firestoreManifest = compactMainStoreForFirestore(normalized);
  const cleanFirestoreManifest = JSON.parse(JSON.stringify(firestoreManifest)) as TeamStore;

  let anyOk = false;
  let firestoreSynced = false;
  let kvSynced = false;
  let quotaExceeded = false;
  let lastError: string | undefined;

  const exPayloads = customItems.map((ex) => ({
    docId: getExerciseDocId(ex.n),
    original: ex,
    payload: sanitizeExerciseForFirestore(ex),
  }));
  const fallbackExercises: typeof exPayloads = [];
  const sdkSucceededPayloads: Record<string, any>[] = [];

  if (
    !shouldBypassSdkWrites() &&
    !isRemoteSyncQuotaBlocked() &&
    !isQuotaSaverModeEnabled() &&
    exPayloads.length > 0
  ) {
    let quotaHit = false;
    await runTasksWithConcurrency(exPayloads, 4, async (entry) => {
      if (quotaHit || shouldBypassSdkWrites() || isRemoteSyncQuotaBlocked()) {
        fallbackExercises.push(entry);
        return;
      }
      try {
        await withWriteTimeout(setDoc(doc(getDb(), 'exercise_library', entry.docId), entry.payload));
        sdkWriteDegradedUntil = 0;
        firestoreSynced = true;
        anyOk = true;
        sdkSucceededPayloads.push(entry.payload);
        remoteExerciseDocsMap.set(entry.original.n, entry.original);
        pendingExerciseMap.delete(entry.docId);
      } catch (err: any) {
        if (isQuotaExceededError(err)) {
          quotaHit = true;
          quotaExceeded = true;
          tripQuotaCircuitBreaker();
          fallbackExercises.push(entry);
        } else {
          if (isFirestoreInternalAssertionError(err)) {
            void reportFirestoreInternalFailure(err);
          } else {
            markSdkWriteDegradedIfTimeoutOrNetwork(err);
          }
          lastError = err?.message || String(err);
          fallbackExercises.push(entry);
        }
      }
    });
  } else {
    fallbackExercises.push(...exPayloads);
  }

  let mainWrittenToFirestore = false;
  if (!shouldBypassSdkWrites() && !isRemoteSyncQuotaBlocked() && !isQuotaSaverModeEnabled()) {
    try {
      await withWriteTimeout(setDoc(doc(getDb(), 'team_config', 'main_store'), cleanFirestoreManifest));
      sdkWriteDegradedUntil = 0;
      mainWrittenToFirestore = true;
      firestoreSynced = true;
      anyOk = true;
    } catch (err: any) {
      if (isQuotaExceededError(err)) {
        quotaExceeded = true;
        tripQuotaCircuitBreaker();
      } else if (isFirestoreInternalAssertionError(err)) {
        void reportFirestoreInternalFailure(err);
      } else {
        markSdkWriteDegradedIfTimeoutOrNetwork(err);
        lastError = err?.message || String(err);
      }
    }
  }

  const deletedExIds = Array.from(pendingDeletedExerciseIds);
  if (sdkSucceededPayloads.length > 0) {
    for (const exBatch of chunkItemsByUtf8Bytes(sdkSucceededPayloads, 1_400_000, 20)) {
      const cacheRes = await safeFetchApiJson<{ ok?: boolean; kvSynced?: boolean }>(
        '/api/sync',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ exerciseLibrary: exBatch, skipFirestore: true }),
        },
        20_000
      );
      if (cacheRes.ok && cacheRes.data?.kvSynced) kvSynced = true;
    }
  }

  const fallbackBatches = chunkItemsByUtf8Bytes(fallbackExercises, 1_400_000, 20);
  const relayLoopBatches = fallbackBatches.length > 0 ? fallbackBatches : [[]];
  let allRelayOk = true;
  for (let i = 0; i < relayLoopBatches.length; i += 1) {
    const batch = relayLoopBatches[i];
    const isFirst = i === 0;
    const relayRes = await safeFetchApiJson<{
      ok?: boolean;
      firestoreSynced?: boolean;
      kvSynced?: boolean;
      quotaExceeded?: boolean;
      error?: string;
    }>(
      '/api/sync',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(isFirst ? { mainStore: cleanFirestoreManifest } : {}),
          ...(batch.length > 0 ? { exerciseLibrary: batch.map((e) => e.payload) } : {}),
          ...(isFirst && deletedExIds.length > 0 ? { deletedExerciseIds: deletedExIds } : {}),
          skipFirestore:
            (mainWrittenToFirestore && batch.length === 0 && deletedExIds.length === 0) ||
            isRemoteSyncQuotaBlocked() ||
            isQuotaSaverModeEnabled(),
        }),
      },
      20_000
    );

    if (relayRes.ok && relayRes.data?.ok) {
      anyOk = true;
      if (relayRes.data.firestoreSynced) firestoreSynced = true;
      if (relayRes.data.kvSynced) kvSynced = true;
      if (relayRes.data.quotaExceeded) quotaExceeded = true;
      batch.forEach((e) => {
        remoteExerciseDocsMap.set(e.original.n, e.original);
        pendingExerciseMap.delete(e.docId);
      });
      if (isFirst) pendingDeletedExerciseIds.clear();
    } else {
      allRelayOk = false;
      if (relayRes.data?.error) lastError = relayRes.data.error;
    }
  }
  if (!allRelayOk && !mainWrittenToFirestore && fallbackExercises.length > 0) {
    anyOk = false;
  }

  // Guarantee explicit significant backup + server backup file
  checkAndSaveSignificantStoreBackup(
    normalized,
    `Backup manual da biblioteca (${customItems.length} exercício(s) personalizados)`
  );
  void saveServerBackup(normalized, 'manual').then((backup) => {
    if (!backup.ok) console.warn('Falha ao criar snapshot da biblioteca:', backup.error);
  });

  if (!anyOk) {
    addSyncLog({
      type: 'error',
      source: 'syncExerciseLibraryToCloud',
      message: `Falha ao salvar biblioteca (${customItems.length} itens): ${lastError || 'erro de conexão'}`,
    });
    updateSyncStatus({
      phase: quotaExceeded ? 'quota' : 'offline',
      hasPending: true,
      connectionSource: 'local',
    });
    return {
      ok: false,
      customCount: customItems.length,
      firestoreSynced,
      kvSynced,
      quotaExceeded,
      error: lastError || 'Não foi possível confirmar o envio na nuvem agora.',
    };
  }

  lastRemoteMainStoreRaw = cleanFirestoreManifest;
  lastSyncedRemoteJson = mainManifestSignatureWithoutTimestamps(cleanFirestoreManifest);
  pendingMainConfigSync = false;
  pendingRemoteStore = null;
  try {
    localStorage.removeItem(UNSYNCED_FLAG_KEY);
  } catch {}
  writeUnsyncedLibState({ dirtyNames: [], deletedNames: [] });

  updateSyncStatus({
    phase: hasPendingSyncWork() ? 'syncing' : 'synced',
    lastSyncedAt: new Date().toISOString(),
    hasPending: hasPendingSyncWork(),
    connectionSource: firestoreSynced ? 'firestore' : 'server-fallback',
  });
  addSyncLog({
    type: 'success',
    source: 'syncExerciseLibraryToCloud',
    message: `Biblioteca protegida na nuvem (${customItems.length} exercícios personalizados/editados e ${normalized.lib.length} no catálogo total).`,
  });

  return {
    ok: true,
    customCount: customItems.length,
    firestoreSynced,
    kvSynced,
    quotaExceeded,
  };
};

export const syncAllStudentsForTransfer = async (
  store?: TeamStore
): Promise<{
  ok: boolean;
  studentCount: number;
  firestoreCount: number;
  cloudSyncedCount: number;
  templateCount: number;
  exerciseCount: number;
  failedStudentCount: number;
  firestoreSynced: boolean;
  kvSynced: boolean;
  quotaExceeded: boolean;
  error?: string;
}> => {
  const normalized = normalizeStore(store || getLatestStore());
  const customExercises = getCustomExerciseLibraryItems(normalized);
  const customTemplates = getCustomOrModifiedTemplates(normalized);

  if (
    normalized.students.length === 0 &&
    customExercises.length === 0 &&
    customTemplates.length === 0
  ) {
    return {
      ok: false,
      studentCount: 0,
      firestoreCount: 0,
      cloudSyncedCount: 0,
      templateCount: 0,
      exerciseCount: 0,
      failedStudentCount: 0,
      firestoreSynced: false,
      kvSynced: false,
      quotaExceeded: false,
      error:
        'Nenhum aluno ou conteúdo encontrado para enviar à nuvem. Sincronize primeiro para evitar sobrescrever dados.',
    };
  }

  await isVercelKvPrimaryStorage();
  const firestoreManifest = compactMainStoreForFirestore(normalized);
  const cleanFirestoreManifest = JSON.parse(JSON.stringify(firestoreManifest)) as TeamStore;
  const compactedStudents = normalized.students.map((st) => prepareOutgoingStudentPayload(st));
  const exPayloads = customExercises.map((ex) => ({
    docId: getExerciseDocId(ex.n),
    original: ex,
    payload: sanitizeExerciseForFirestore(ex),
  }));
  const tplPayloads = customTemplates.map((tpl) => ({
    id: tpl.id,
    original: tpl,
    payload: sanitizeTemplateForFirestore(tpl),
  }));

  persistLocalStoreSnapshot(normalized, false);

  let firestoreCount = 0;
  let firestoreSynced = false;
  let kvSynced = false;
  let quotaExceeded = false;
  let lastError: string | undefined;

  const confirmedStudentIds = new Set<string>();
  const sdkStudentIds = new Set<string>();
  const failedStudentIds = new Set<string>();

  // 1. Write each student to Firebase Firestore (/students/{id}) when SDK writes are active, or relay in byte-bounded batches
  const sdkSyncedForCache: Student[] = [];
  const fallbackStudents: Student[] = [];

  if (!shouldBypassSdkWrites() && !isRemoteSyncQuotaBlocked() && !isQuotaSaverModeEnabled()) {
    let quotaHit = false;
    await runTasksWithConcurrency(compactedStudents, 4, async (st) => {
      if (quotaHit || shouldBypassSdkWrites() || isRemoteSyncQuotaBlocked()) {
        fallbackStudents.push(st);
        return;
      }
      try {
        const saved = await writeStudentDocToFirebase(st, {
          skipExpressCachePing: true,
          skipRelayFallback: true,
        });
        remoteStudentDocsMap.set(st.id, saved);
        sdkSyncedForCache.push(saved);
        sdkStudentIds.add(st.id);
        confirmedStudentIds.add(st.id);
        firestoreSynced = true;
        firestoreCount += 1;
      } catch (err: any) {
        if (isQuotaExceededError(err)) {
          quotaHit = true;
          quotaExceeded = true;
          tripQuotaCircuitBreaker();
        }
        fallbackStudents.push(st);
      }
    });

    if (sdkSyncedForCache.length > 0) {
      for (const batch of chunkItemsByUtf8Bytes(sdkSyncedForCache, 1_400_000, 10)) {
        const cacheRes = await safeFetchApiJson<{ ok?: boolean; kvSynced?: boolean }>(
          '/api/sync',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ students: batch, skipFirestore: true }),
          },
          25_000
        );
        if (cacheRes.ok && cacheRes.data?.kvSynced) {
          kvSynced = true;
        }
      }
    }
  } else {
    fallbackStudents.push(...compactedStudents);
  }

  if (fallbackStudents.length > 0) {
    const studentBatches = chunkItemsByUtf8Bytes(fallbackStudents, 1_400_000, 10);
    for (const batch of studentBatches) {
      const batchRes = await safeFetchApiJson<{
        ok?: boolean;
        syncedStudentIds?: string[];
        firestoreSynced?: boolean;
        kvSynced?: boolean;
        quotaExceeded?: boolean;
        error?: string;
      }>(
        '/api/sync',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            students: batch,
            skipFirestore: isRemoteSyncQuotaBlocked() || isQuotaSaverModeEnabled(),
          }),
        },
        25_000
      );
      if (batchRes.ok && (batchRes.data?.ok || batchRes.data?.firestoreSynced || batchRes.data?.kvSynced)) {
        const syncedIds = Array.isArray(batchRes.data?.syncedStudentIds)
          ? batchRes.data.syncedStudentIds
          : batch.map((b) => b.id);
        const syncedSet = new Set(syncedIds);
        batch.forEach((st) => {
          if (syncedSet.has(st.id)) {
            confirmedStudentIds.add(st.id);
            remoteStudentDocsMap.set(st.id, st);
            if (batchRes.data?.firestoreSynced && !sdkStudentIds.has(st.id)) {
              firestoreCount += 1;
            }
          } else {
            failedStudentIds.add(st.id);
          }
        });
        if (batchRes.data?.firestoreSynced) firestoreSynced = true;
        if (batchRes.data?.kvSynced) kvSynced = true;
        if (batchRes.data?.quotaExceeded) quotaExceeded = true;
      } else {
        batch.forEach((st) => failedStudentIds.add(st.id));
        if (batchRes.data?.error) lastError = batchRes.data.error;
      }
    }
  }

  // 1b. Sync custom/modified exercises to /exercise_library/{docId}
  const sdkSyncedExPayloads: Record<string, any>[] = [];
  const fallbackExercises: typeof exPayloads = [];
  let exerciseOk = true;
  if (!shouldBypassSdkWrites() && !isRemoteSyncQuotaBlocked() && !isQuotaSaverModeEnabled() && exPayloads.length > 0) {
    let quotaHitEx = false;
    await runTasksWithConcurrency(exPayloads, 4, async (entry) => {
      if (quotaHitEx || shouldBypassSdkWrites() || isRemoteSyncQuotaBlocked()) {
        fallbackExercises.push(entry);
        return;
      }
      try {
        await withWriteTimeout(setDoc(doc(getDb(), 'exercise_library', entry.docId), entry.payload));
        sdkWriteDegradedUntil = 0;
        sdkSyncedExPayloads.push(entry.payload);
        remoteExerciseDocsMap.set(entry.original.n, entry.original);
        pendingExerciseMap.delete(entry.docId);
        firestoreSynced = true;
      } catch (err: any) {
        if (isQuotaExceededError(err)) {
          quotaHitEx = true;
          quotaExceeded = true;
          tripQuotaCircuitBreaker();
        } else if (isFirestoreInternalAssertionError(err)) {
          void reportFirestoreInternalFailure(err);
        } else {
          markSdkWriteDegradedIfTimeoutOrNetwork(err);
        }
        fallbackExercises.push(entry);
      }
    });
    if (sdkSyncedExPayloads.length > 0) {
      for (const batch of chunkItemsByUtf8Bytes(sdkSyncedExPayloads, 1_400_000, 20)) {
        const cacheRes = await safeFetchApiJson<{ ok?: boolean; kvSynced?: boolean }>(
          '/api/sync',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ exerciseLibrary: batch, skipFirestore: true }),
          },
          20_000
        );
        if (cacheRes.ok && cacheRes.data?.kvSynced) kvSynced = true;
      }
    }
  } else {
    fallbackExercises.push(...exPayloads);
  }

  const deletedExIds = Array.from(pendingDeletedExerciseIds);
  if (fallbackExercises.length > 0 || deletedExIds.length > 0) {
    const exBatches = chunkItemsByUtf8Bytes(fallbackExercises, 1_400_000, 20);
    const loopExBatches = exBatches.length > 0 ? exBatches : [[]];
    for (let i = 0; i < loopExBatches.length; i += 1) {
      const batch = loopExBatches[i];
      const exRes = await safeFetchApiJson<{
        ok?: boolean;
        firestoreSynced?: boolean;
        kvSynced?: boolean;
        quotaExceeded?: boolean;
        error?: string;
      }>(
        '/api/sync',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(batch.length > 0 ? { exerciseLibrary: batch.map((e) => e.payload) } : {}),
            ...(i === 0 && deletedExIds.length > 0 ? { deletedExerciseIds: deletedExIds } : {}),
            skipFirestore: isRemoteSyncQuotaBlocked() || isQuotaSaverModeEnabled(),
          }),
        },
        20_000
      );
      if (exRes.ok && (exRes.data?.ok || exRes.data?.firestoreSynced || exRes.data?.kvSynced)) {
        if (exRes.data.firestoreSynced) firestoreSynced = true;
        if (exRes.data.kvSynced) kvSynced = true;
        if (exRes.data.quotaExceeded) quotaExceeded = true;
        batch.forEach((e) => {
          remoteExerciseDocsMap.set(e.original.n, e.original);
          pendingExerciseMap.delete(e.docId);
        });
        if (i === 0) pendingDeletedExerciseIds.clear();
      } else {
        exerciseOk = false;
        if (exRes.data?.error) lastError = exRes.data.error;
      }
    }
  }

  // 1c. Sync custom/modified workout templates to /workout_templates/{id}
  const sdkSyncedTplPayloads: Record<string, any>[] = [];
  const fallbackTemplates: typeof tplPayloads = [];
  let templateOk = true;
  if (!shouldBypassSdkWrites() && !isRemoteSyncQuotaBlocked() && !isQuotaSaverModeEnabled() && tplPayloads.length > 0) {
    let quotaHitTpl = false;
    await runTasksWithConcurrency(tplPayloads, 4, async (entry) => {
      if (quotaHitTpl || shouldBypassSdkWrites() || isRemoteSyncQuotaBlocked()) {
        fallbackTemplates.push(entry);
        return;
      }
      try {
        await withWriteTimeout(setDoc(doc(getDb(), 'workout_templates', entry.id), entry.payload));
        sdkWriteDegradedUntil = 0;
        sdkSyncedTplPayloads.push(entry.payload);
        remoteTemplateDocsMap.set(entry.id, entry.original);
        pendingTemplateMap.delete(entry.id);
        firestoreSynced = true;
      } catch (err: any) {
        if (isQuotaExceededError(err)) {
          quotaHitTpl = true;
          quotaExceeded = true;
          tripQuotaCircuitBreaker();
        } else if (isFirestoreInternalAssertionError(err)) {
          void reportFirestoreInternalFailure(err);
        } else {
          markSdkWriteDegradedIfTimeoutOrNetwork(err);
        }
        fallbackTemplates.push(entry);
      }
    });
    if (sdkSyncedTplPayloads.length > 0) {
      for (const batch of chunkItemsByUtf8Bytes(sdkSyncedTplPayloads, 1_400_000, 10)) {
        const cacheRes = await safeFetchApiJson<{ ok?: boolean; kvSynced?: boolean }>(
          '/api/sync',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ workoutTemplates: batch, skipFirestore: true }),
          },
          20_000
        );
        if (cacheRes.ok && cacheRes.data?.kvSynced) kvSynced = true;
      }
    }
  } else {
    fallbackTemplates.push(...tplPayloads);
  }

  const deletedTplIds = Array.from(pendingDeletedTemplateIds);
  if (fallbackTemplates.length > 0 || deletedTplIds.length > 0) {
    const tplBatches = chunkItemsByUtf8Bytes(fallbackTemplates, 1_400_000, 10);
    const loopTplBatches = tplBatches.length > 0 ? tplBatches : [[]];
    for (let i = 0; i < loopTplBatches.length; i += 1) {
      const batch = loopTplBatches[i];
      const tplRes = await safeFetchApiJson<{
        ok?: boolean;
        firestoreSynced?: boolean;
        kvSynced?: boolean;
        quotaExceeded?: boolean;
        error?: string;
      }>(
        '/api/sync',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(batch.length > 0 ? { workoutTemplates: batch.map((t) => t.payload) } : {}),
            ...(i === 0 && deletedTplIds.length > 0 ? { deletedTemplateIds: deletedTplIds } : {}),
            skipFirestore: isRemoteSyncQuotaBlocked() || isQuotaSaverModeEnabled(),
          }),
        },
        20_000
      );
      if (tplRes.ok && (tplRes.data?.ok || tplRes.data?.firestoreSynced || tplRes.data?.kvSynced)) {
        if (tplRes.data.firestoreSynced) firestoreSynced = true;
        if (tplRes.data.kvSynced) kvSynced = true;
        if (tplRes.data.quotaExceeded) quotaExceeded = true;
        batch.forEach((t) => {
          remoteTemplateDocsMap.set(t.id, t.original);
          pendingTemplateMap.delete(t.id);
        });
        if (i === 0) pendingDeletedTemplateIds.clear();
      } else {
        templateOk = false;
        if (tplRes.data?.error) lastError = tplRes.data.error;
      }
    }
  }

  // 2. Write slim team_config/main_store manifest to Firestore & /api/sync
  let mainWrittenToFirestore = false;
  if (!shouldBypassSdkWrites() && !isRemoteSyncQuotaBlocked() && !isQuotaSaverModeEnabled()) {
    try {
      await withWriteTimeout(setDoc(doc(getDb(), 'team_config', 'main_store'), cleanFirestoreManifest));
      sdkWriteDegradedUntil = 0;
      mainWrittenToFirestore = true;
      firestoreSynced = true;
    } catch (err: any) {
      if (isQuotaExceededError(err)) {
        quotaExceeded = true;
        tripQuotaCircuitBreaker();
      } else if (isFirestoreInternalAssertionError(err)) {
        void reportFirestoreInternalFailure(err);
      } else {
        markSdkWriteDegradedIfTimeoutOrNetwork(err);
        lastError = err?.message || String(err);
      }
    }
  }

  const mainRes = await safeFetchApiJson<{
    ok?: boolean;
    mainSynced?: boolean;
    firestoreSynced?: boolean;
    kvSynced?: boolean;
    quotaExceeded?: boolean;
    error?: string;
  }>(
    '/api/sync',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mainStore: cleanFirestoreManifest,
        deletedStudentIds: Array.from(
          new Set([...recentlyDeletedStudentIds.keys(), ...readPersistedDeletedStudentIds()])
        ),
        skipFirestore:
          mainWrittenToFirestore || isRemoteSyncQuotaBlocked() || isQuotaSaverModeEnabled(),
      }),
    },
    25_000
  );

  if (mainRes.ok && mainRes.data) {
    if (mainRes.data.firestoreSynced) firestoreSynced = true;
    if (mainRes.data.kvSynced) kvSynced = true;
    if (mainRes.data.quotaExceeded) quotaExceeded = true;
  } else if (mainRes.data?.error) {
    lastError = mainRes.data.error;
  }

  const mainSynced = Boolean(
    mainWrittenToFirestore ||
      (mainRes.ok &&
        (mainRes.data?.ok ||
          mainRes.data?.mainSynced ||
          mainRes.data?.kvSynced ||
          mainRes.data?.firestoreSynced))
  );

  // Clear pending markers ONLY for confirmed students
  if (confirmedStudentIds.size > 0) {
    const unsynced = readUnsyncedStudentIds();
    confirmedStudentIds.forEach((id) => {
      pendingStudentMap.delete(id);
      unsynced.delete(id);
    });
    writeUnsyncedStudentIds(unsynced);
    clearDeferredWorkoutStudentIds(Array.from(confirmedStudentIds));
  }

  // Also record a server snapshot .json for audit/restore
  void saveServerBackup(normalized, 'manual').then((backup) => {
    if (!backup.ok) console.warn('Falha ao criar snapshot de transferência:', backup.error);
  });

  const allOk = failedStudentIds.size === 0 && mainSynced && exerciseOk && templateOk;

  if (!allOk) {
    const stillPending = hasPendingSyncWork();
    addSyncLog({
      type: 'error',
      source: 'syncAllStudentsForTransfer',
      message: `Sincronização parcial/falha (${confirmedStudentIds.size}/${normalized.students.length} alunos): ${lastError || 'erro de rede'}`,
    });
    updateSyncStatus({
      phase: quotaExceeded ? 'quota' : 'offline',
      hasPending: stillPending,
      connectionSource: confirmedStudentIds.size > 0 ? 'server-fallback' : 'local',
    });
    return {
      ok: false,
      studentCount: normalized.students.length,
      firestoreCount,
      cloudSyncedCount: confirmedStudentIds.size,
      templateCount: customTemplates.length,
      exerciseCount: customExercises.length,
      failedStudentCount: failedStudentIds.size,
      firestoreSynced,
      kvSynced,
      quotaExceeded,
      error:
        lastError ||
        (failedStudentIds.size > 0
          ? `Não foi possível enviar ${failedStudentIds.size} aluno(s) para a nuvem.`
          : 'Não foi possível confirmar todas as coleções na nuvem.'),
    };
  }

  lastRemoteMainStoreRaw = cleanFirestoreManifest;
  lastSyncedRemoteJson = mainManifestSignatureWithoutTimestamps(cleanFirestoreManifest);
  pendingMainConfigSync = false;
  pendingRemoteStore = null;
  try {
    localStorage.removeItem(UNSYNCED_FLAG_KEY);
    writeUnsyncedLibState({ dirtyNames: [], deletedNames: [] });
    writeUnsyncedTemplatesState({ dirtyIds: [], deletedIds: [] });
  } catch {}

  updateSyncStatus({
    phase: 'synced',
    lastSyncedAt: new Date().toISOString(),
    hasPending: false,
    connectionSource: firestoreSynced ? 'firestore' : 'server-fallback',
  });

  addSyncLog({
    type: 'success',
    source: 'syncAllStudentsForTransfer',
    message: `${confirmedStudentIds.size}/${normalized.students.length} aluno(s), ${customExercises.length} exercício(s) e ${customTemplates.length} template(s) salvos na nuvem.`,
  });

  return {
    ok: true,
    studentCount: normalized.students.length,
    firestoreCount,
    cloudSyncedCount: confirmedStudentIds.size,
    templateCount: customTemplates.length,
    exerciseCount: customExercises.length,
    failedStudentCount: 0,
    firestoreSynced,
    kvSynced,
    quotaExceeded,
  };
};

export const syncAllWorkoutsToCloudNow = async (
  storeOverride?: TeamStore
): Promise<{
  ok: boolean;
  studentCount: number;
  totalWeeks: number;
  templateCount: number;
  firestoreSynced: boolean;
  kvSynced: boolean;
  quotaExceeded: boolean;
  offline?: boolean;
  error?: string;
}> => {
  const normalized = normalizeStore(storeOverride || getLatestStore());
  const totalWeeks = normalized.students.reduce(
    (sum, s) => sum + (Array.isArray(s.weeks) ? s.weeks.length : 0),
    0
  );
  const customTemplates = getCustomOrModifiedTemplates(normalized);

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const unsyncedIds = readUnsyncedStudentIds();
    normalized.students.forEach((st) => {
      pendingStudentMap.set(st.id, st);
      unsyncedIds.add(st.id);
    });
    writeUnsyncedStudentIds(unsyncedIds);
    customTemplates.forEach((tpl) => pendingTemplateMap.set(tpl.id, tpl));
    writeUnsyncedTemplatesState({
      dirtyIds: customTemplates.map((t) => t.id),
      deletedIds: Array.from(pendingDeletedTemplateIds),
    });
    persistLocalStoreSnapshot(normalized, true, normalized.students.map((s) => s.id));
    updateSyncStatus({ phase: 'offline', hasPending: true, connectionSource: 'local' });
    return {
      ok: false,
      studentCount: normalized.students.length,
      totalWeeks,
      templateCount: customTemplates.length,
      firestoreSynced: false,
      kvSynced: false,
      quotaExceeded: false,
      offline: true,
      error: 'Sem conexão com a internet. Os treinos estão protegidos no dispositivo e serão enviados assim que conectar.',
    };
  }

  checkAndSaveSignificantStoreBackup(
    normalized,
    `Backup completo de treinos (${normalized.students.length} alunos · ${totalWeeks} semanas)`
  );
  const transferRes = await syncAllStudentsForTransfer(normalized);
  return {
    ok: transferRes.ok,
    studentCount: transferRes.studentCount,
    totalWeeks,
    templateCount: transferRes.templateCount,
    firestoreSynced: transferRes.firestoreSynced,
    kvSynced: transferRes.kvSynced,
    quotaExceeded: transferRes.quotaExceeded,
    error: transferRes.error,
  };
};

export interface OfflineWeekSnapshot {
  studentId: string;
  studentName: string;
  weekIndex: number;
  weekPhase: string;
  week: WeekPeriod;
  rm: Record<string, number>;
  techniqueNotes: Record<string, string>;
  savedAt: string;
}

const OFFLINE_WEEK_CACHE_NAME = 'app-offline-workouts-v1';
const OFFLINE_WEEK_LOCAL_PREFIX = 'tj_offline_week_v1_';

export const getOfflineWeekCachePath = (studentId: string): string =>
  `/offline-cache/week-${encodeURIComponent(studentId)}.json`;

export const saveOfflineWeekSnapshot = async (
  snapshot: OfflineWeekSnapshot
): Promise<OfflineWeekSnapshot> => {
  const payloadStr = JSON.stringify(snapshot);
  try {
    localStorage.setItem(`${OFFLINE_WEEK_LOCAL_PREFIX}${snapshot.studentId}`, payloadStr);
  } catch {
    // Ignore localStorage quota errors; Cache Storage below still handles persistence
  }

  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cache = await window.caches.open(OFFLINE_WEEK_CACHE_NAME);
      const cacheUrl = new URL(getOfflineWeekCachePath(snapshot.studentId), window.location.origin).toString();
      const response = new Response(payloadStr, {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=2592000',
          'X-Offline-Saved-At': snapshot.savedAt,
        },
      });
      await cache.put(cacheUrl, response);
    } catch {
      // Ignore Cache Storage access errors in restricted contexts
    }
  }

  return snapshot;
};

export const loadOfflineWeekSnapshot = async (
  studentId: string
): Promise<{ snapshot: OfflineWeekSnapshot | null; source: 'cache-storage' | 'local-storage' | 'none' }> => {
  if (!studentId) return { snapshot: null, source: 'none' };

  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cache = await window.caches.open(OFFLINE_WEEK_CACHE_NAME);
      const cacheUrl = new URL(getOfflineWeekCachePath(studentId), window.location.origin).toString();
      const matched = (await cache.match(cacheUrl)) || (await window.caches.match(cacheUrl));
      if (matched) {
        const parsed = (await matched.json()) as OfflineWeekSnapshot;
        if (parsed && parsed.studentId === studentId && parsed.week) {
          return { snapshot: parsed, source: 'cache-storage' };
        }
      }
    } catch {
      // Fall back to localStorage below
    }
  }

  try {
    const raw = localStorage.getItem(`${OFFLINE_WEEK_LOCAL_PREFIX}${studentId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as OfflineWeekSnapshot;
      if (parsed && parsed.studentId === studentId && parsed.week) {
        // Hydrate Cache Storage opportunistically for CacheFirst consistency
        void saveOfflineWeekSnapshot(parsed);
        return { snapshot: parsed, source: 'local-storage' };
      }
    }
  } catch {
    // Ignore parse errors
  }

  return { snapshot: null, source: 'none' };
};

export const fetchStudentDietFromServer = async (
  studentId: string
): Promise<StudentDietPlan | null> => {
  if (!studentId) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  const res = await safeFetchApiJson<{ dietPlan?: StudentDietPlan | null; updatedAt?: string }>(
    `/api/dietas/${encodeURIComponent(studentId)}`,
    {
      headers: { 'x-actor-role': 'a', 'x-student-id': studentId },
    }
  );
  if (!res.ok || !res.data) return null;
  if (res.data.dietPlan) {
    const current = getLatestStore();
    const st = current.students.find((s) => s.id === studentId);
    if (st) {
      const localUpdated = st.dietPlan?.updatedAt || '';
      const serverUpdated = res.data.dietPlan.updatedAt || res.data.updatedAt || '';
      const dietDiffers =
        JSON.stringify(st.dietPlan || null) !== JSON.stringify(res.data.dietPlan);
      if (dietDiffers && (serverUpdated > localUpdated || !st.dietPlan?.published)) {
        updateStudentInStore(
          studentId,
          (draft) => {
            draft.dietPlan = res.data!.dietPlan!;
          },
          { skipRemoteSync: true, skipUpdatedAt: true }
        );
        return res.data.dietPlan;
      }
    }
  }
  return res.data.dietPlan || null;
};

const AUTO_BACKUP_DATE_KEY = 'tj_last_auto_backup_date';

export const checkAndRunDailyAutoBackup = async (store: TeamStore) => {
  if (typeof window === 'undefined') return;
  try {
    const now = new Date();
    const todayStr = iso(now);
    const lastBackup = localStorage.getItem(AUTO_BACKUP_DATE_KEY);
    const currentHour = now.getHours();

    if (lastBackup !== todayStr && currentHour >= 3) {
      localStorage.setItem(AUTO_BACKUP_DATE_KEY, todayStr);
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        try {
          void saveServerBackup(store).then((backup) => {
            if (!backup.ok) console.warn('Falha no backup diário do servidor:', backup.error);
          });
        } catch {}
      }
      saveSnapshotToIndexedDB(JSON.stringify(store));
    }
  } catch {}
};

const SYNC_LOGS_STORAGE_KEY = 'teamjohn_v1_sync_logs';

export const getSyncLogs = (): SyncLogEntry[] => {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(SYNC_LOGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed;
  } catch {}
  return [];
};

export const addSyncLog = (entry: Omit<SyncLogEntry, 'id' | 'timestamp'>) => {
  try {
    if (typeof localStorage === 'undefined') return;
    const current = getSyncLogs();
    const newEntry: SyncLogEntry = {
      id: Math.random().toString(36).slice(2, 9),
      timestamp: new Date().toISOString(),
      ...entry,
    };
    const next = [newEntry, ...current].slice(0, 80);
    localStorage.setItem(SYNC_LOGS_STORAGE_KEY, JSON.stringify(next));
  } catch {}
};

export const clearSyncLogs = () => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(SYNC_LOGS_STORAGE_KEY);
    }
  } catch {}
};




