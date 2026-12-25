import firebaseConfig from '../../firebase-applet-config.json';
import { TeamStore, Student } from '../types';
import { getRemainingQuotaBlockMs, isQuotaStorageFlagActive } from './firebase';

export const FIREBASE_DAILY_READ_LIMIT = 50_000;
export const FIREBASE_DAILY_WRITE_LIMIT = 20_000;
export const FIREBASE_DAILY_DELETE_LIMIT = 20_000;
export const FIRESTORE_DOC_BYTE_LIMIT = 1_048_576; // 1 MiB

export const TURSO_MONTHLY_READ_LIMIT = 500_000_000; // 500M row reads / month (Starter)
export const TURSO_MONTHLY_WRITE_LIMIT = 10_000_000; // 10M row writes / month (Starter)
export const TURSO_STORAGE_BYTE_LIMIT = 5 * 1024 * 1024 * 1024; // 5 GB (Starter)

export const FIREBASE_QUOTA_WARNING_PCT = 65;
export const FIREBASE_QUOTA_CRITICAL_PCT = 85;

const QUOTA_STORAGE_KEY = 'tj_firebase_quota_usage_v1';
const QUOTA_SAVER_KEY = 'tj_firebase_quota_saver_v1';
const QUOTA_ALERT_EMITTED_KEY = 'tj_firebase_quota_alert_emitted_v1';

export type QuotaOperationType = 'read' | 'write' | 'delete';
export type QuotaCategory = 'students' | 'main' | 'library' | 'templates' | 'chat' | 'pending' | 'other';
export type QuotaSeverity = 'normal' | 'warning' | 'critical' | 'exceeded';

export interface CategoryCounter {
  reads: number;
  writes: number;
  deletes: number;
}

export interface ServerQuotaUsagePayload {
  dayKey?: string;
  reads?: number;
  writes?: number;
  deletes?: number;
  quotaBlocked?: boolean;
  updatedAt?: string;
}

export interface QuotaSmartAlert {
  id: string;
  level: 'info' | 'warning' | 'critical' | 'exceeded';
  title: string;
  description: string;
  actionHint: string;
}

export interface StoreSyncFootprint {
  studentCount: number;
  pendingCount: number;
  manifestBytes: number;
  manifestPct: number;
  largestStudentBytes: number;
  largestStudentName: string;
  largestStudentPct: number;
  heavyStudentsCount: number;
  totalEstimatedBytes: number;
}

export interface FirebaseQuotaSnapshot {
  dayKey: string;
  reads: number;
  writes: number;
  deletes: number;
  clientReads: number;
  clientWrites: number;
  clientDeletes: number;
  serverReads: number;
  serverWrites: number;
  serverDeletes: number;
  readLimit: number;
  writeLimit: number;
  deleteLimit: number;
  readPct: number;
  writePct: number;
  deletePct: number;
  maxPct: number;
  dominantMetric: 'reads' | 'writes' | 'deletes';
  severity: QuotaSeverity;
  quotaBlocked: boolean;
  quotaBlockRemainingMs: number;
  quotaSaverMode: boolean;
  resetInLabel: string;
  lastOpAt: string | null;
  breakdown: Record<QuotaCategory, CategoryCounter>;
  alerts: QuotaSmartAlert[];
}

interface PersistedQuotaState {
  dayKey: string;
  clientReads: number;
  clientWrites: number;
  clientDeletes: number;
  serverReads: number;
  serverWrites: number;
  serverDeletes: number;
  serverQuotaBlocked: boolean;
  lastOpAt: string | null;
  breakdown: Record<QuotaCategory, CategoryCounter>;
}

const ALL_CATEGORIES: QuotaCategory[] = ['students', 'main', 'library', 'templates', 'chat', 'pending', 'other'];

function createEmptyBreakdown(): Record<QuotaCategory, CategoryCounter> {
  return {
    students: { reads: 0, writes: 0, deletes: 0 },
    main: { reads: 0, writes: 0, deletes: 0 },
    library: { reads: 0, writes: 0, deletes: 0 },
    templates: { reads: 0, writes: 0, deletes: 0 },
    chat: { reads: 0, writes: 0, deletes: 0 },
    pending: { reads: 0, writes: 0, deletes: 0 },
    other: { reads: 0, writes: 0, deletes: 0 },
  };
}

export function getPacificDayKey(now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function getTimeUntilPacificReset(now: Date = new Date()): { hours: number; minutes: number; label: string } {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(now);
    const hourVal = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
    const minVal = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
    const totalMinutesElapsed = hourVal * 60 + minVal;
    const remaining = Math.max(1, 24 * 60 - totalMinutesElapsed);
    const hours = Math.floor(remaining / 60);
    const minutes = remaining % 60;
    const label = hours > 0 ? `${hours}h ${String(minutes).padStart(2, '0')}m` : `${minutes}m`;
    return { hours, minutes, label };
  } catch {
    return { hours: 12, minutes: 0, label: '00h PT' };
  }
}

export const FIREBASE_QUOTA_CONSOLE_URL = (() => {
  const projectId = (firebaseConfig as any)?.projectId;
  const databaseId = (firebaseConfig as any)?.firestoreDatabaseId || '(default)';
  if (!projectId) return 'https://console.firebase.google.com/';
  return `https://console.firebase.google.com/project/${encodeURIComponent(
    projectId
  )}/firestore/databases/${encodeURIComponent(databaseId)}/data?openUpgradeDialog=true`;
})();

function createFreshState(dayKey: string): PersistedQuotaState {
  return {
    dayKey,
    clientReads: 0,
    clientWrites: 0,
    clientDeletes: 0,
    serverReads: 0,
    serverWrites: 0,
    serverDeletes: 0,
    serverQuotaBlocked: false,
    lastOpAt: null,
    breakdown: createEmptyBreakdown(),
  };
}

let inMemoryState: PersistedQuotaState | null = null;
const quotaListeners = new Set<(snapshot: FirebaseQuotaSnapshot) => void>();
let persistTimer: number | null = null;

function readPersistedState(): PersistedQuotaState {
  const today = getPacificDayKey();
  if (inMemoryState && inMemoryState.dayKey === today) {
    return inMemoryState;
  }
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(QUOTA_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedQuotaState>;
        if (parsed && parsed.dayKey === today) {
          const breakdown = createEmptyBreakdown();
          if (parsed.breakdown && typeof parsed.breakdown === 'object') {
            for (const cat of ALL_CATEGORIES) {
              const entry = (parsed.breakdown as any)[cat];
              if (entry && typeof entry === 'object') {
                breakdown[cat] = {
                  reads: Math.max(0, Number(entry.reads) || 0),
                  writes: Math.max(0, Number(entry.writes) || 0),
                  deletes: Math.max(0, Number(entry.deletes) || 0),
                };
              }
            }
          }
          inMemoryState = {
            dayKey: today,
            clientReads: Math.max(0, Number(parsed.clientReads) || 0),
            clientWrites: Math.max(0, Number(parsed.clientWrites) || 0),
            clientDeletes: Math.max(0, Number(parsed.clientDeletes) || 0),
            serverReads: Math.max(0, Number(parsed.serverReads) || 0),
            serverWrites: Math.max(0, Number(parsed.serverWrites) || 0),
            serverDeletes: Math.max(0, Number(parsed.serverDeletes) || 0),
            serverQuotaBlocked: Boolean(parsed.serverQuotaBlocked),
            lastOpAt: typeof parsed.lastOpAt === 'string' ? parsed.lastOpAt : null,
            breakdown,
          };
          return inMemoryState;
        }
      }
    } catch {}
  }
  inMemoryState = createFreshState(today);
  return inMemoryState;
}

function schedulePersistState() {
  if (typeof window === 'undefined') return;
  if (persistTimer !== null) return;
  persistTimer = window.setTimeout(() => {
    persistTimer = null;
    try {
      if (inMemoryState) {
        localStorage.setItem(QUOTA_STORAGE_KEY, JSON.stringify(inMemoryState));
      }
    } catch {}
  }, 400);
}

export function isQuotaSaverModeEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(QUOTA_SAVER_KEY) === '1';
  } catch {
    return false;
  }
}

export function setQuotaSaverModeFlag(enabled: boolean): void {
  if (typeof window !== 'undefined') {
    try {
      if (enabled) {
        localStorage.setItem(QUOTA_SAVER_KEY, '1');
      } else {
        localStorage.removeItem(QUOTA_SAVER_KEY);
      }
    } catch {}
  }
  notifyQuotaListeners();
}

function buildSmartAlerts(params: {
  readPct: number;
  writePct: number;
  deletePct: number;
  quotaBlocked: boolean;
  quotaSaverMode: boolean;
  resetInLabel: string;
}): QuotaSmartAlert[] {
  const { readPct, writePct, deletePct, quotaBlocked, quotaSaverMode, resetInLabel } = params;
  const alerts: QuotaSmartAlert[] = [];

  if (quotaBlocked || readPct >= 100 || writePct >= 100 || deletePct >= 100) {
    alerts.push({
      id: 'quota-exceeded',
      level: 'exceeded',
      title: 'Limite diário do Firebase atingido',
      description: `O salvamento dos treinos continua protegido via servidor em nuvem. A cota do Firebase renova em ${resetInLabel}.`,
      actionHint: quotaSaverMode
        ? 'Modo Economia já está ativo. Evite atualizações manuais forçadas até a renovação.'
        : 'Ative o Modo Economia abaixo para suspender leituras em tempo real até a renovação.',
    });
    return alerts;
  }

  if (writePct >= FIREBASE_QUOTA_CRITICAL_PCT) {
    alerts.push({
      id: 'writes-critical',
      level: 'critical',
      title: `Gravações em nível crítico (${Math.round(writePct)}%)`,
      description: 'O volume de salvamentos de hoje está muito próximo do teto de 20.000 gravações/dia.',
      actionHint: quotaSaverMode
        ? 'Edições estão sendo agrupadas automaticamente. Evite salvar o mesmo treino repetidamente.'
        : 'Ative o Modo Economia para agrupar edições e reduzir gravações no Firebase.',
    });
  } else if (readPct >= FIREBASE_QUOTA_CRITICAL_PCT) {
    alerts.push({
      id: 'reads-critical',
      level: 'critical',
      title: `Leituras em nível crítico (${Math.round(readPct)}%)`,
      description: 'O consumo de leituras se aproxima de 50.000/dia no plano gratuito.',
      actionHint: quotaSaverMode
        ? 'Listeners em tempo real pausados. Use o botão Sincronizar apenas quando necessário.'
        : 'Ative o Modo Economia para pausar listeners contínuos e economizar leituras.',
    });
  } else if (deletePct >= FIREBASE_QUOTA_CRITICAL_PCT) {
    alerts.push({
      id: 'deletes-critical',
      level: 'critical',
      title: `Exclusões em nível crítico (${Math.round(deletePct)}%)`,
      description: 'Muitas exclusões registradas hoje no banco de dados.',
      actionHint: 'Evite limpezas em massa até a renovação diária.',
    });
  } else if (
    writePct >= FIREBASE_QUOTA_WARNING_PCT ||
    readPct >= FIREBASE_QUOTA_WARNING_PCT ||
    deletePct >= FIREBASE_QUOTA_WARNING_PCT
  ) {
    const metricLabel =
      writePct >= readPct && writePct >= deletePct
        ? `gravações (${Math.round(writePct)}%)`
        : readPct >= deletePct
        ? `leituras (${Math.round(readPct)}%)`
        : `exclusões (${Math.round(deletePct)}%)`;
    alerts.push({
      id: 'quota-warning',
      level: 'warning',
      title: `Atenção: ${metricLabel} acima de ${FIREBASE_QUOTA_WARNING_PCT}%`,
      description: 'O consumo diário está acelerado. O gerenciamento preventivo evita bloqueio para os alunos.',
      actionHint: quotaSaverMode
        ? 'Modo Economia ativo: sincronizações estão otimizadas.'
        : 'Considere ativar o Modo Economia para agrupar edições e preservar cota para os alunos.',
    });
  } else if (quotaSaverMode) {
    alerts.push({
      id: 'saver-active',
      level: 'info',
      title: 'Modo Economia de Cota ativo',
      description: 'Listeners em tempo real pausados e edições agrupadas automaticamente via cache do servidor.',
      actionHint: 'Desative quando desejar sincronização instantânea em tempo real.',
    });
  }

  return alerts;
}

export function getFirebaseQuotaSnapshot(): FirebaseQuotaSnapshot {
  const state = readPersistedState();
  const clientBlocked = isQuotaStorageFlagActive();
  const quotaBlockRemainingMs = clientBlocked ? getRemainingQuotaBlockMs() : 0;
  const quotaBlocked = clientBlocked || state.serverQuotaBlocked;
  const quotaSaverMode = isQuotaSaverModeEnabled();
  const reset = getTimeUntilPacificReset();

  const reads = state.clientReads + state.serverReads;
  const writes = state.clientWrites + state.serverWrites;
  const deletes = state.clientDeletes + state.serverDeletes;

  const readPct = Math.min(100, Number(((reads / FIREBASE_DAILY_READ_LIMIT) * 100).toFixed(1)));
  const writePct = Math.min(100, Number(((writes / FIREBASE_DAILY_WRITE_LIMIT) * 100).toFixed(1)));
  const deletePct = Math.min(100, Number(((deletes / FIREBASE_DAILY_DELETE_LIMIT) * 100).toFixed(1)));

  let dominantMetric: 'reads' | 'writes' | 'deletes' = 'reads';
  let maxPct = readPct;
  if (writePct > maxPct) {
    maxPct = writePct;
    dominantMetric = 'writes';
  }
  if (deletePct > maxPct) {
    maxPct = deletePct;
    dominantMetric = 'deletes';
  }

  let severity: QuotaSeverity = 'normal';
  if (quotaBlocked || maxPct >= 100) {
    severity = 'exceeded';
  } else if (maxPct >= FIREBASE_QUOTA_CRITICAL_PCT) {
    severity = 'critical';
  } else if (maxPct >= FIREBASE_QUOTA_WARNING_PCT) {
    severity = 'warning';
  }

  const alerts = buildSmartAlerts({
    readPct,
    writePct,
    deletePct,
    quotaBlocked,
    quotaSaverMode,
    resetInLabel: reset.label,
  });

  return {
    dayKey: state.dayKey,
    reads,
    writes,
    deletes,
    clientReads: state.clientReads,
    clientWrites: state.clientWrites,
    clientDeletes: state.clientDeletes,
    serverReads: state.serverReads,
    serverWrites: state.serverWrites,
    serverDeletes: state.serverDeletes,
    readLimit: FIREBASE_DAILY_READ_LIMIT,
    writeLimit: FIREBASE_DAILY_WRITE_LIMIT,
    deleteLimit: FIREBASE_DAILY_DELETE_LIMIT,
    readPct,
    writePct,
    deletePct,
    maxPct: quotaBlocked ? Math.max(maxPct, 100) : maxPct,
    dominantMetric,
    severity,
    quotaBlocked,
    quotaBlockRemainingMs,
    quotaSaverMode,
    resetInLabel: reset.label,
    lastOpAt: state.lastOpAt,
    breakdown: {
      students: { ...state.breakdown.students },
      main: { ...state.breakdown.main },
      library: { ...state.breakdown.library },
      templates: { ...state.breakdown.templates },
      chat: { ...state.breakdown.chat },
      pending: { ...state.breakdown.pending },
      other: { ...state.breakdown.other },
    },
    alerts,
  };
}

export function notifyQuotaListeners(): void {
  if (quotaListeners.size === 0) return;
  const snap = getFirebaseQuotaSnapshot();
  quotaListeners.forEach((cb) => {
    try {
      cb(snap);
    } catch {}
  });
}

export function subscribeToFirebaseQuota(cb: (snapshot: FirebaseQuotaSnapshot) => void): () => void {
  quotaListeners.add(cb);
  cb(getFirebaseQuotaSnapshot());
  return () => {
    quotaListeners.delete(cb);
  };
}

export function recordClientFirestoreOp(
  op: QuotaOperationType,
  count = 1,
  category: QuotaCategory = 'other'
): void {
  const safeCount = Math.max(0, Math.floor(count));
  if (safeCount <= 0) return;
  const state = readPersistedState();
  const cat = state.breakdown[category] || state.breakdown.other;
  if (op === 'read') {
    state.clientReads += safeCount;
    cat.reads += safeCount;
  } else if (op === 'write') {
    state.clientWrites += safeCount;
    cat.writes += safeCount;
  } else if (op === 'delete') {
    state.clientDeletes += safeCount;
    cat.deletes += safeCount;
  }
  state.lastOpAt = new Date().toISOString();
  schedulePersistState();
  notifyQuotaListeners();
}

if (typeof window !== 'undefined') {
  window.addEventListener('tj:firebase-quota-flag', () => {
    notifyQuotaListeners();
  });
  window.addEventListener('tj:firebase-op', (evt: Event) => {
    const detail = (evt as CustomEvent<{ op?: QuotaOperationType; count?: number; category?: QuotaCategory }>).detail;
    if (detail?.op) {
      recordClientFirestoreOp(detail.op, detail.count ?? 1, detail.category ?? 'other');
    }
  });
}

export function absorbServerQuotaUsage(payload?: ServerQuotaUsagePayload | null): void {
  if (!payload || typeof payload !== 'object') return;
  const state = readPersistedState();
  if (payload.dayKey && payload.dayKey !== state.dayKey) {
    return;
  }
  let changed = false;
  if (typeof payload.reads === 'number' && payload.reads > state.serverReads) {
    state.serverReads = Math.floor(payload.reads);
    changed = true;
  }
  if (typeof payload.writes === 'number' && payload.writes > state.serverWrites) {
    state.serverWrites = Math.floor(payload.writes);
    changed = true;
  }
  if (typeof payload.deletes === 'number' && payload.deletes > state.serverDeletes) {
    state.serverDeletes = Math.floor(payload.deletes);
    changed = true;
  }
  if (typeof payload.quotaBlocked === 'boolean' && payload.quotaBlocked !== state.serverQuotaBlocked) {
    state.serverQuotaBlocked = payload.quotaBlocked;
    changed = true;
  }
  if (changed) {
    state.lastOpAt = payload.updatedAt || new Date().toISOString();
    schedulePersistState();
    notifyQuotaListeners();
  }
}

export function resetLocalQuotaCounters(): void {
  const today = getPacificDayKey();
  const prev = readPersistedState();
  inMemoryState = {
    ...createFreshState(today),
    serverReads: prev.serverReads,
    serverWrites: prev.serverWrites,
    serverDeletes: prev.serverDeletes,
    serverQuotaBlocked: prev.serverQuotaBlocked,
  };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(QUOTA_STORAGE_KEY, JSON.stringify(inMemoryState));
    } catch {}
  }
  notifyQuotaListeners();
}

export function shouldEmitSmartQuotaAlert(severity: QuotaSeverity): boolean {
  if (severity === 'normal' || typeof window === 'undefined') return false;
  const key = `${getPacificDayKey()}:${severity}`;
  try {
    const raw = localStorage.getItem(QUOTA_ALERT_EMITTED_KEY);
    const list: string[] = raw ? JSON.parse(raw) : [];
    return !list.includes(key);
  } catch {
    return true;
  }
}

export function markSmartQuotaAlertEmitted(severity: QuotaSeverity): void {
  if (severity === 'normal' || typeof window === 'undefined') return;
  const today = getPacificDayKey();
  const key = `${today}:${severity}`;
  try {
    const raw = localStorage.getItem(QUOTA_ALERT_EMITTED_KEY);
    const prev: string[] = raw ? JSON.parse(raw) : [];
    const filtered = prev.filter((item) => item.startsWith(`${today}:`));
    if (!filtered.includes(key)) {
      filtered.push(key);
      localStorage.setItem(QUOTA_ALERT_EMITTED_KEY, JSON.stringify(filtered));
    }
  } catch {}
}

const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

export function getUtf8ByteSize(text: string): number {
  if (!text) return 0;
  if (utf8Encoder) {
    return utf8Encoder.encode(text).length;
  }
  return text.length * 2;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function estimateStoreSyncFootprint(store: TeamStore | null | undefined): StoreSyncFootprint {
  if (!store) {
    return {
      studentCount: 0,
      pendingCount: 0,
      manifestBytes: 0,
      manifestPct: 0,
      largestStudentBytes: 0,
      largestStudentName: '',
      largestStudentPct: 0,
      heavyStudentsCount: 0,
      totalEstimatedBytes: 0,
    };
  }

  const students: Student[] = Array.isArray(store.students) ? store.students : [];
  const pendingCount = Array.isArray(store.pending) ? store.pending.length : 0;

  let largestStudentBytes = 0;
  let largestStudentName = '';
  let heavyStudentsCount = 0;
  let totalStudentBytes = 0;

  for (const st of students) {
    try {
      const size = getUtf8ByteSize(JSON.stringify(st));
      totalStudentBytes += size;
      if (size > 600_000) heavyStudentsCount += 1;
      if (size > largestStudentBytes) {
        largestStudentBytes = size;
        largestStudentName = st.name || st.user || 'Aluno';
      }
    } catch {}
  }

  // Approximate compact manifest size (team_config/main_store stores slim student summaries, not weeks/logs)
  let manifestBytes = 0;
  try {
    const slimStudents = students.map((s) => ({
      id: s.id,
      name: s.name,
      user: s.user,
      mod: s.mod,
      rm: s.rm,
      updatedAt: s.updatedAt,
    }));
    const { students: _omitStudents, ...storeRest } = store;
    const manifestApprox = {
      ...storeRest,
      studentIds: students.map((s) => s.id),
      students: slimStudents,
      lib: Array.isArray(store.lib)
        ? store.lib.map((ex) => ({ n: ex.n, g: ex.g }))
        : [],
      templates: Array.isArray(store.templates)
        ? store.templates.map((t) => ({ id: t.id, name: t.name }))
        : [],
      pendingCount,
    };
    manifestBytes = getUtf8ByteSize(JSON.stringify(manifestApprox));
  } catch {}

  const manifestPct = Math.min(100, Number(((manifestBytes / FIRESTORE_DOC_BYTE_LIMIT) * 100).toFixed(1)));
  const largestStudentPct = Math.min(
    100,
    Number(((largestStudentBytes / FIRESTORE_DOC_BYTE_LIMIT) * 100).toFixed(1))
  );

  return {
    studentCount: students.length,
    pendingCount,
    manifestBytes,
    manifestPct,
    largestStudentBytes,
    largestStudentName,
    largestStudentPct,
    heavyStudentsCount,
    totalEstimatedBytes: totalStudentBytes + manifestBytes,
  };
}
