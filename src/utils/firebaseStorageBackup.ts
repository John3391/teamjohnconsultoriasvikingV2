import {
  ref,
  uploadBytes,
  listAll,
  getMetadata,
  getBytes,
  getDownloadURL,
  deleteObject,
  type StorageReference,
} from 'firebase/storage';
import { TeamStore } from '../types';
import { getFirebaseStorage, getFirebaseStorageBucket } from './firebase';
import {
  AutoBackupSnapshotRecord,
  getLatestStore,
  readIndexedDBBackupSnapshot,
  writeIndexedDBBackupSnapshot,
} from './storage';
import { saveServerBackup } from './serverBackup';

export const FIREBASE_STORAGE_BACKUP_FOLDER = 'backups/indexeddb';
const DAILY_BACKUP_STATE_KEY = 'tj_fb_storage_daily_backup_state_v1';
const STORAGE_BUCKET_404_UNTIL_KEY = 'tj_fb_storage_bucket_404_until_v1';
const STORAGE_BUCKET_404_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24h cooldown when bucket returns HTTP 404
const DAILY_ERROR_COOLDOWN_MS = 30 * 60 * 1000; // 30 min cooldown before retrying automatic daily backup after transient failure
const DEFAULT_RETENTION_DAYS = 30;

export type StorageBackupType = 'auto-daily' | 'manual';

export type StorageBackupErrorCode =
  | 'unavailable'
  | 'bucket-not-ready'
  | 'unauthorized'
  | 'network'
  | 'quota'
  | 'unknown';

export interface IndexedDbBackupArchivePayload {
  version: 1;
  format: 'team_john_indexeddb_backup_v1';
  backupType: StorageBackupType;
  backupDate: string; // YYYY-MM-DD local calendar date
  createdAt: string; // ISO timestamp
  source: 'indexeddb' | 'indexeddb+memory';
  deviceLabel: string;
  metadata: {
    studentCount: number;
    totalWeeks: number;
    publishedWeeks: number;
    totalLogs: number;
    idbSnapshotKeys: string[];
    idbEntriesCount: number;
    estimatedSizeBytes: number;
    summary: string;
  };
  store: TeamStore;
  idbLatestSignificant?: AutoBackupSnapshotRecord | null;
}

export interface FirebaseStorageBackupItem {
  name: string;
  fullPath: string;
  sizeBytes: number;
  timeCreated: string;
  updatedAt: string;
  backupType: StorageBackupType;
  backupDate: string;
  studentCount: number | null;
  totalWeeks: number | null;
  publishedWeeks: number | null;
  totalLogs: number | null;
  source: string | null;
  deviceLabel: string | null;
  origin?: 'firebase-storage' | 'server-backup';
}

export interface DailyStorageBackupState {
  enabled: boolean;
  retentionDays: number;
  lastDailyDate: string | null;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastBackupPath: string | null;
  lastBackupName: string | null;
  lastStatus: 'idle' | 'running' | 'success' | 'error';
  lastErrorCode: StorageBackupErrorCode | null;
  lastErrorMessage: string | null;
  lastOrigin?: 'firebase-storage' | 'server-backup' | null;
}

export interface StorageOperationDiagnostic {
  code: StorageBackupErrorCode;
  message: string;
  rawMessage: string;
}

export interface BackupRunResult {
  ok: boolean;
  skipped?: boolean;
  usedServerFallback?: boolean;
  item?: FirebaseStorageBackupItem;
  error?: StorageOperationDiagnostic;
}

export interface ListBackupsResult {
  ok: boolean;
  items: FirebaseStorageBackupItem[];
  bucket: string;
  usedServerFallback?: boolean;
  error?: StorageOperationDiagnostic;
}

export interface RestoreBackupResult {
  store: TeamStore;
  sourceName: string;
  backupDate: string;
  studentCount: number;
  totalWeeks: number;
}

type StateListener = (state: DailyStorageBackupState) => void;
const listeners = new Set<StateListener>();
let inFlightDailyBackup: Promise<BackupRunResult> | null = null;

export const getLocalCalendarDateISO = (date: Date = new Date()): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const getDeviceLabel = (): string => {
  if (typeof navigator === 'undefined') return 'Servidor';
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'Android';
  if (/iphone|ipad|ipod/i.test(ua)) return 'iOS';
  if (/windows/i.test(ua)) return 'Windows PC';
  if (/macintosh|mac os/i.test(ua)) return 'Mac';
  if (/linux/i.test(ua)) return 'Linux';
  return 'Navegador Web';
};

const defaultDailyState = (): DailyStorageBackupState => ({
  enabled: true,
  retentionDays: DEFAULT_RETENTION_DAYS,
  lastDailyDate: null,
  lastAttemptAt: null,
  lastSuccessAt: null,
  lastBackupPath: null,
  lastBackupName: null,
  lastStatus: 'idle',
  lastErrorCode: null,
  lastErrorMessage: null,
});

export const loadDailyStorageBackupState = (): DailyStorageBackupState => {
  if (typeof localStorage === 'undefined') return defaultDailyState();
  try {
    const raw = localStorage.getItem(DAILY_BACKUP_STATE_KEY);
    if (!raw) return defaultDailyState();
    const parsed = JSON.parse(raw) as Partial<DailyStorageBackupState>;
    return {
      ...defaultDailyState(),
      ...parsed,
      enabled: parsed.enabled !== false,
      retentionDays:
        typeof parsed.retentionDays === 'number' && parsed.retentionDays >= 5
          ? parsed.retentionDays
          : DEFAULT_RETENTION_DAYS,
      lastStatus: parsed.lastStatus === 'running' ? 'idle' : parsed.lastStatus || 'idle',
    };
  } catch {
    return defaultDailyState();
  }
};

const saveDailyStorageBackupState = (next: DailyStorageBackupState): DailyStorageBackupState => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DAILY_BACKUP_STATE_KEY, JSON.stringify(next));
    }
  } catch {}
  listeners.forEach((cb) => {
    try {
      cb(next);
    } catch {}
  });
  return next;
};

export const subscribeDailyStorageBackupState = (listener: StateListener): (() => void) => {
  listeners.add(listener);
  listener(loadDailyStorageBackupState());
  return () => {
    listeners.delete(listener);
  };
};

export const updateDailyStorageBackupSettings = (patch: {
  enabled?: boolean;
  retentionDays?: number;
}): DailyStorageBackupState => {
  const cur = loadDailyStorageBackupState();
  return saveDailyStorageBackupState({
    ...cur,
    ...patch,
  });
};

export const isStorageBucket404CooldownActive = (): boolean => {
  if (typeof localStorage === 'undefined') return false;
  try {
    const raw = localStorage.getItem(STORAGE_BUCKET_404_UNTIL_KEY);
    const until = Number(raw || '0');
    return Number.isFinite(until) && until > Date.now();
  } catch {
    return false;
  }
};

const markStorageBucket404Cooldown = (): void => {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      STORAGE_BUCKET_404_UNTIL_KEY,
      String(Date.now() + STORAGE_BUCKET_404_COOLDOWN_MS)
    );
  } catch {}
};

export const clearStorageBucket404Cooldown = (): void => {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(STORAGE_BUCKET_404_UNTIL_KEY);
  } catch {}
};

const saveBackupToServerFallback = async (
  targetStore: TeamStore,
  backupType: StorageBackupType,
  todayDate: string,
  nowIso: string,
  deviceLabel: string
): Promise<{ ok: boolean; item?: FirebaseStorageBackupItem; errorMessage?: string }> => {
  try {
    const serializedStore = JSON.stringify(targetStore);
    const saved = await saveServerBackup(targetStore, backupType, todayDate);
    if (!saved.ok) throw new Error(saved.error || 'Não foi possível salvar o backup no servidor.');
    const metrics = computeMetrics(targetStore);
    const filename =
      saved.filename || `backup_auto_${todayDate}.json`;
    const serializedBytes = new Blob([serializedStore]).size;
    return {
      ok: true,
      item: {
        name: filename,
        fullPath: `server:${filename}`,
        sizeBytes: serializedBytes,
        timeCreated: nowIso,
        updatedAt: nowIso,
        backupType,
        backupDate: saved.date || todayDate,
        studentCount: metrics.studentCount,
        totalWeeks: metrics.totalWeeks,
        publishedWeeks: metrics.publishedWeeks,
        totalLogs: metrics.totalLogs,
        source: 'server-backup',
        deviceLabel,
        origin: 'server-backup',
      },
    };
  } catch (err) {
    return {
      ok: false,
      errorMessage: err instanceof Error ? err.message : String(err || 'Erro de conexão'),
    };
  }
};

export const saveServerBackupSnapshot = async (
  store: TeamStore
): Promise<{ ok: boolean; item?: FirebaseStorageBackupItem; errorMessage?: string }> =>
  saveBackupToServerFallback(
    store,
    'manual',
    getLocalCalendarDateISO(),
    new Date().toISOString(),
    getDeviceLabel()
  );

const listServerBackupsFallback = async (): Promise<FirebaseStorageBackupItem[]> => {
  const res = await withStorageTimeout(
    fetch('/api/backups?action=history', { cache: 'no-store' }),
    10_000
  );
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    backups?: Array<{
      filename: string;
      sizeBytes?: number;
      mtime?: string;
      studentCount?: number;
      totalWeeks?: number;
    }>;
  };
  if (!res.ok || !data?.ok || !Array.isArray(data.backups)) {
    throw new Error(
      data.error || `Não foi possível carregar o histórico de backups (HTTP ${res.status}).`
    );
  }
  return data.backups.map((b) => {
    const name = String(b.filename || 'backup.json');
    const dateMatch = name.match(/(\d{4}-\d{2}-\d{2})/);
    return {
      name,
      fullPath: `server:${name}`,
      sizeBytes: Number(b.sizeBytes || 0),
      timeCreated: b.mtime || new Date().toISOString(),
      updatedAt: b.mtime || new Date().toISOString(),
      backupType: name.includes('snapshot') ? 'manual' : 'auto-daily',
      backupDate: dateMatch?.[1] || (b.mtime ? b.mtime.slice(0, 10) : getLocalCalendarDateISO()),
      studentCount: typeof b.studentCount === 'number' ? b.studentCount : null,
      totalWeeks: typeof b.totalWeeks === 'number' ? b.totalWeeks : null,
      publishedWeeks: null,
      totalLogs: null,
      source: 'server-backup',
      deviceLabel: 'Servidor do App',
      origin: 'server-backup',
    };
  });
};

export const classifyFirebaseStorageError = (err: unknown): StorageOperationDiagnostic => {
  const codeProp =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const serverResponse =
    typeof err === 'object' && err !== null && 'serverResponse' in err
      ? String((err as { serverResponse?: unknown }).serverResponse || '')
      : '';
  const rawMessage = err instanceof Error ? err.message : String(err || 'Erro desconhecido');
  const combined = `${codeProp} ${rawMessage} ${serverResponse}`.toLowerCase();
  const bucket = getFirebaseStorageBucket() || 'bucket do projeto';

  if (
    combined.includes('storage/bucket-not-found') ||
    combined.includes('storage/project-not-found') ||
    combined.includes('404') ||
    combined.includes('not found') ||
    combined.includes('storage/object-not-found')
  ) {
    return {
      code: 'bucket-not-ready',
      message: `O bucket Firebase Storage (${bucket}) ainda não foi ativado neste projeto Firebase. Ative o Firebase Storage no Console do Firebase (Build > Storage > Get Started) para habilitar o envio e histórico na nuvem.`,
      rawMessage,
    };
  }

  if (
    combined.includes('storage/unauthorized') ||
    combined.includes('storage/unauthenticated') ||
    combined.includes('403') ||
    combined.includes('permission') ||
    combined.includes('unauthorized')
  ) {
    return {
      code: 'unauthorized',
      message:
        'Permissão negada pelo Firebase Storage. Verifique as regras de segurança (Storage Rules) ou sua autenticação no Firebase.',
      rawMessage,
    };
  }

  if (combined.includes('storage/quota-exceeded') || combined.includes('quota')) {
    return {
      code: 'quota',
      message: 'Cota de armazenamento ou transferência do Firebase Storage excedida.',
      rawMessage,
    };
  }

  if (
    combined.includes('storage/retry-limit-exceeded') ||
    combined.includes('timeout') ||
    combined.includes('network') ||
    combined.includes('offline') ||
    combined.includes('failed to fetch')
  ) {
    return {
      code: 'network',
      message: 'Falha de conexão ao tentar comunicar com o Firebase Storage.',
      rawMessage,
    };
  }

  return {
    code: 'unknown',
    message: `Não foi possível concluir a operação no Firebase Storage (${rawMessage}).`,
    rawMessage,
  };
};

const withStorageTimeout = async <T>(promise: Promise<T>, timeoutMs = 15_000): Promise<T> => {
  if (typeof window === 'undefined') return promise;
  let timer: number | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = window.setTimeout(() => {
          reject(new Error('storage-operation-timeout'));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
};

const computeMetrics = (store: TeamStore) => {
  const students = store.students || [];
  let totalWeeks = 0;
  let publishedWeeks = 0;
  let totalLogs = 0;

  for (const s of students) {
    const weeks = s.weeks || [];
    totalWeeks += weeks.length;
    for (const w of weeks) {
      if (w.pub) publishedWeeks += 1;
    }
    totalLogs += (s.logs || []).length + (s.bwLogs || []).length;
  }

  return {
    studentCount: students.length,
    totalWeeks,
    publishedWeeks,
    totalLogs,
    summary: `${students.length} aluno(s) · ${totalWeeks} semana(s) · ${publishedWeeks} publicada(s) · ${totalLogs} registro(s)`,
  };
};

const parseMetadataNumber = (value: string | undefined): number | null => {
  if (value === undefined || value === null || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

const extractItemFromRefAndMeta = async (
  itemRef: StorageReference
): Promise<FirebaseStorageBackupItem> => {
  const meta = await withStorageTimeout(getMetadata(itemRef), 10_000);
  const custom = meta.customMetadata || {};
  const name = itemRef.name || meta.name || 'backup.json';
  const inferredType: StorageBackupType =
    custom.backupType === 'manual' || name.startsWith('manual_') ? 'manual' : 'auto-daily';

  const dateMatch = name.match(/(\d{4}-\d{2}-\d{2})/);
  const backupDate =
    custom.backupDate ||
    dateMatch?.[1] ||
    (meta.timeCreated ? meta.timeCreated.slice(0, 10) : getLocalCalendarDateISO());

  return {
    name,
    fullPath: itemRef.fullPath,
    sizeBytes: Number(meta.size || 0),
    timeCreated: meta.timeCreated || meta.updated || new Date().toISOString(),
    updatedAt: meta.updated || meta.timeCreated || new Date().toISOString(),
    backupType: inferredType,
    backupDate,
    studentCount: parseMetadataNumber(custom.studentCount),
    totalWeeks: parseMetadataNumber(custom.totalWeeks),
    publishedWeeks: parseMetadataNumber(custom.publishedWeeks),
    totalLogs: parseMetadataNumber(custom.totalLogs),
    source: custom.source || 'indexeddb',
    deviceLabel: custom.deviceLabel || null,
  };
};

const pruneOldDailyBackups = async (retentionDays: number): Promise<void> => {
  const storage = getFirebaseStorage();
  if (!storage || retentionDays < 5) return;
  try {
    const folderRef = ref(storage, FIREBASE_STORAGE_BACKUP_FOLDER);
    const listRes = await withStorageTimeout(listAll(folderRef), 10_000);
    const dailyItems = listRes.items
      .filter((item) => item.name.startsWith('daily_') && item.name.endsWith('.json'))
      .sort((a, b) => b.name.localeCompare(a.name));

    if (dailyItems.length <= retentionDays) return;
    const toDelete = dailyItems.slice(retentionDays);
    await Promise.allSettled(toDelete.map((item) => deleteObject(item)));
  } catch {
    // Non-critical housekeeping
  }
};

export const backupIndexedDbToFirebaseStorage = async (options?: {
  backupType?: StorageBackupType;
  storeFallback?: TeamStore;
  forceFirebaseProbe?: boolean;
}): Promise<BackupRunResult> => {
  const backupType: StorageBackupType = options?.backupType || 'manual';
  const storage = getFirebaseStorage();
  const prevState = loadDailyStorageBackupState();
  const now = new Date();
  const nowIso = now.toISOString();
  const todayDate = getLocalCalendarDateISO(now);

  if (options?.forceFirebaseProbe) {
    clearStorageBucket404Cooldown();
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const diag: StorageOperationDiagnostic = {
      code: 'network',
      message: 'Dispositivo offline. O backup automático diário será enviado quando houver conexão.',
      rawMessage: 'navigator.onLine === false',
    };
    return { ok: false, error: diag };
  }

  saveDailyStorageBackupState({
    ...prevState,
    lastAttemptAt: nowIso,
    lastStatus: 'running',
    lastErrorCode: null,
    lastErrorMessage: null,
  });

  let idbSnapshot = await readIndexedDBBackupSnapshot();
  let targetStore = idbSnapshot.latestStore;
  let source: 'indexeddb' | 'indexeddb+memory' = 'indexeddb';

  if (!targetStore) {
    const fallback = options?.storeFallback || getLatestStore();
    targetStore = await writeIndexedDBBackupSnapshot(fallback, {
      preserveToAppStore: false,
    });
    idbSnapshot = await readIndexedDBBackupSnapshot();
    source = 'indexeddb+memory';
  }

  const deviceLabel = getDeviceLabel();

  const tryServerFallback = async (firebaseDiag?: StorageOperationDiagnostic): Promise<BackupRunResult> => {
    const serverRes = await saveBackupToServerFallback(
      targetStore!,
      backupType,
      todayDate,
      nowIso,
      deviceLabel
    );
    if (serverRes.ok && serverRes.item) {
      saveDailyStorageBackupState({
        ...prevState,
        lastDailyDate: backupType === 'auto-daily' ? todayDate : prevState.lastDailyDate || todayDate,
        lastAttemptAt: nowIso,
        lastSuccessAt: nowIso,
        lastBackupPath: serverRes.item.fullPath,
        lastBackupName: serverRes.item.name,
        lastStatus: 'success',
        lastErrorCode: null,
        lastErrorMessage: null,
        lastOrigin: 'server-backup',
      });
      return { ok: true, usedServerFallback: true, item: serverRes.item };
    }
    const diag: StorageOperationDiagnostic = firebaseDiag || {
      code: 'unavailable',
      message: `Não foi possível enviar o backup agora (${serverRes.errorMessage || 'erro de conexão'}).`,
      rawMessage: serverRes.errorMessage || 'server backup fallback failed',
    };
    saveDailyStorageBackupState({
      ...prevState,
      lastAttemptAt: nowIso,
      lastStatus: 'error',
      lastErrorCode: diag.code,
      lastErrorMessage: diag.message,
    });
    return { ok: false, error: diag };
  };

  // Skip hitting Firebase Storage when bucket already returned HTTP 404 within the 24h cooldown
  if (!storage || (!options?.forceFirebaseProbe && isStorageBucket404CooldownActive())) {
    return tryServerFallback();
  }

  try {
    const metrics = computeMetrics(targetStore);
    const compactTime = [
      String(now.getHours()).padStart(2, '0'),
      String(now.getMinutes()).padStart(2, '0'),
      String(now.getSeconds()).padStart(2, '0'),
    ].join('');
    const prefix = backupType === 'auto-daily' ? 'daily' : 'manual';
    const filename = `${prefix}_${todayDate}_${compactTime}.json`;
    const fullPath = `${FIREBASE_STORAGE_BACKUP_FOLDER}/${filename}`;

    const basePayload: IndexedDbBackupArchivePayload = {
      version: 1,
      format: 'team_john_indexeddb_backup_v1',
      backupType,
      backupDate: todayDate,
      createdAt: nowIso,
      source,
      deviceLabel,
      metadata: {
        studentCount: metrics.studentCount,
        totalWeeks: metrics.totalWeeks,
        publishedWeeks: metrics.publishedWeeks,
        totalLogs: metrics.totalLogs,
        idbSnapshotKeys: idbSnapshot.keys,
        idbEntriesCount: idbSnapshot.keys.length,
        estimatedSizeBytes: idbSnapshot.totalBytes,
        summary: metrics.summary,
      },
      store: targetStore,
      idbLatestSignificant: idbSnapshot.latestSignificant || null,
    };

    const jsonString = JSON.stringify(basePayload);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const storageRef = ref(storage, fullPath);

    await withStorageTimeout(
      uploadBytes(storageRef, blob, {
        contentType: 'application/json',
        customMetadata: {
          backupType,
          backupDate: todayDate,
          createdAt: nowIso,
          studentCount: String(metrics.studentCount),
          totalWeeks: String(metrics.totalWeeks),
          publishedWeeks: String(metrics.publishedWeeks),
          totalLogs: String(metrics.totalLogs),
          source,
          deviceLabel,
        },
      }),
      25_000
    );

    clearStorageBucket404Cooldown();

    const createdItem: FirebaseStorageBackupItem = {
      name: filename,
      fullPath,
      sizeBytes: blob.size,
      timeCreated: nowIso,
      updatedAt: nowIso,
      backupType,
      backupDate: todayDate,
      studentCount: metrics.studentCount,
      totalWeeks: metrics.totalWeeks,
      publishedWeeks: metrics.publishedWeeks,
      totalLogs: metrics.totalLogs,
      source,
      deviceLabel,
      origin: 'firebase-storage',
    };

    saveDailyStorageBackupState({
      ...prevState,
      lastDailyDate: backupType === 'auto-daily' ? todayDate : prevState.lastDailyDate || todayDate,
      lastAttemptAt: nowIso,
      lastSuccessAt: nowIso,
      lastBackupPath: fullPath,
      lastBackupName: filename,
      lastStatus: 'success',
      lastErrorCode: null,
      lastErrorMessage: null,
      lastOrigin: 'firebase-storage',
    });

    if (backupType === 'auto-daily') {
      void pruneOldDailyBackups(prevState.retentionDays);
    }

    return { ok: true, item: createdItem };
  } catch (err) {
    const diag = classifyFirebaseStorageError(err);
    if (diag.code === 'bucket-not-ready' || diag.code === 'unauthorized') {
      markStorageBucket404Cooldown();
      return tryServerFallback(diag);
    }
    saveDailyStorageBackupState({
      ...prevState,
      lastAttemptAt: nowIso,
      lastStatus: 'error',
      lastErrorCode: diag.code,
      lastErrorMessage: diag.message,
    });
    return { ok: false, error: diag };
  }
};

export const runDailyIndexedDbBackupIfDue = async (
  storeFallback?: TeamStore
): Promise<BackupRunResult> => {
  if (typeof window === 'undefined') {
    return { ok: false, skipped: true };
  }
  if (inFlightDailyBackup) {
    return inFlightDailyBackup;
  }

  const state = loadDailyStorageBackupState();
  if (!state.enabled) {
    return { ok: true, skipped: true };
  }

  const todayDate = getLocalCalendarDateISO();
  if (state.lastDailyDate === todayDate) {
    return { ok: true, skipped: true };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, skipped: true };
  }

  // Avoid repeatedly failing in the same 30-minute window if network is unstable
  if (state.lastStatus === 'error' && state.lastAttemptAt) {
    const elapsed = Date.now() - new Date(state.lastAttemptAt).getTime();
    if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < DAILY_ERROR_COOLDOWN_MS) {
      return { ok: false, skipped: true };
    }
  }

  inFlightDailyBackup = backupIndexedDbToFirebaseStorage({
    backupType: 'auto-daily',
    storeFallback,
  }).finally(() => {
    inFlightDailyBackup = null;
  });

  return inFlightDailyBackup;
};

export const listFirebaseStorageBackups = async (options?: {
  forceFirebaseProbe?: boolean;
}): Promise<ListBackupsResult> => {
  const storage = getFirebaseStorage();
  const bucket = getFirebaseStorageBucket();

  if (options?.forceFirebaseProbe) {
    clearStorageBucket404Cooldown();
  }

  if (!storage || (!options?.forceFirebaseProbe && isStorageBucket404CooldownActive())) {
    try {
      const serverItems = await listServerBackupsFallback();
      return {
        ok: true,
        items: serverItems,
        bucket,
        usedServerFallback: true,
      };
    } catch (err) {
      return {
        ok: false,
        items: [],
        bucket,
        error: {
          code: 'unavailable',
          message: err instanceof Error ? err.message : 'Não foi possível carregar os backups do servidor.',
          rawMessage: err instanceof Error ? err.message : String(err),
        },
      };
    }
  }

  try {
    const folderRef = ref(storage, FIREBASE_STORAGE_BACKUP_FOLDER);
    const listRes = await withStorageTimeout(listAll(folderRef), 15_000);
    clearStorageBucket404Cooldown();
    const jsonRefs = listRes.items.filter((item) => item.name.toLowerCase().endsWith('.json'));

    const settled = await Promise.allSettled(
      jsonRefs.map((itemRef) => extractItemFromRefAndMeta(itemRef))
    );

    const items: FirebaseStorageBackupItem[] = [];
    settled.forEach((entry, idx) => {
      if (entry.status === 'fulfilled') {
        items.push({ ...entry.value, origin: 'firebase-storage' });
      } else {
        const refItem = jsonRefs[idx];
        items.push({
          name: refItem.name,
          fullPath: refItem.fullPath,
          sizeBytes: 0,
          timeCreated: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          backupType: refItem.name.startsWith('manual_') ? 'manual' : 'auto-daily',
          backupDate: refItem.name.match(/(\d{4}-\d{2}-\d{2})/)?.[1] || '',
          studentCount: null,
          totalWeeks: null,
          publishedWeeks: null,
          totalLogs: null,
          source: 'indexeddb',
          deviceLabel: null,
          origin: 'firebase-storage',
        });
      }
    });

    items.sort((a, b) => {
      const timeDiff = new Date(b.timeCreated).getTime() - new Date(a.timeCreated).getTime();
      if (Number.isFinite(timeDiff) && timeDiff !== 0) return timeDiff;
      return b.name.localeCompare(a.name);
    });

    return { ok: true, items, bucket, usedServerFallback: false };
  } catch (err) {
    const diag = classifyFirebaseStorageError(err);
    if (diag.code === 'bucket-not-ready' || diag.code === 'unauthorized') {
      markStorageBucket404Cooldown();
      try {
        const serverItems = await listServerBackupsFallback();
        return {
          ok: true,
          items: serverItems,
          bucket,
          usedServerFallback: true,
        };
      } catch (serverErr) {
        const serverDiag = classifyFirebaseStorageError(serverErr);
        return { ok: false, items: [], bucket, error: serverDiag };
      }
    }
    return {
      ok: false,
      items: [],
      bucket,
      error: diag,
    };
  }
};

const fetchServerBackupRawText = async (filename: string): Promise<string> => {
  const query = `filename=${encodeURIComponent(filename)}`;
  const response = await withStorageTimeout(
    fetch(`/api/backups?action=download&${query}`, { cache: 'no-store' }),
    25_000
  );
  const data = (await response.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    content?: string;
    manifest?: { chunkCount?: number };
  };
  if (!response.ok || !data.ok) {
    throw new Error(
      data.error || `Não foi possível baixar o backup do servidor (HTTP ${response.status}).`
    );
  }
  if (typeof data.content === 'string') return data.content;
  const chunkCount = Number(data.manifest?.chunkCount);
  if (!Number.isInteger(chunkCount) || chunkCount < 1 || chunkCount > 1000) {
    throw new Error('O backup do servidor não possui blocos válidos para download.');
  }
  const chunks: string[] = [];
  for (let part = 0; part < chunkCount; part += 1) {
    const partResponse = await withStorageTimeout(
      fetch(`/api/backups?action=download&${query}&part=${part}`, { cache: 'no-store' }),
      25_000
    );
    const partData = (await partResponse.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      chunk?: string;
    };
    if (!partResponse.ok || !partData.ok || typeof partData.chunk !== 'string') {
      throw new Error(
        partData.error || `Não foi possível baixar o bloco ${part + 1} do backup.`
      );
    }
    chunks.push(partData.chunk);
  }
  return chunks.join('');
};

const fetchBackupRawText = async (item: FirebaseStorageBackupItem): Promise<string> => {
  if (item.origin === 'server-backup' || item.fullPath.startsWith('server:')) {
    return fetchServerBackupRawText(item.name);
  }

  const storage = getFirebaseStorage();
  if (!storage) {
    throw new Error('Firebase Storage não inicializado.');
  }
  const fileRef = ref(storage, item.fullPath);

  try {
    const buffer = await withStorageTimeout(getBytes(fileRef), 25_000);
    return new TextDecoder('utf-8').decode(buffer);
  } catch (bytesErr) {
    try {
      const downloadUrl = await withStorageTimeout(getDownloadURL(fileRef), 12_000);
      const response = await withStorageTimeout(fetch(downloadUrl, { cache: 'no-store' }), 25_000);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return await response.text();
    } catch {
      throw bytesErr;
    }
  }
};

const downloadBackupText = (rawText: string, filename: string): void => {
  const blob = new Blob([rawText], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.json') ? filename : `${filename}.json`;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

export const downloadFirebaseStorageBackup = async (
  item: FirebaseStorageBackupItem
): Promise<void> => downloadBackupText(await fetchBackupRawText(item), item.name);

export const downloadServerBackupByName = async (filename: string): Promise<void> =>
  downloadBackupText(await fetchServerBackupRawText(filename), filename);

export const restoreFirebaseStorageBackup = async (
  item: FirebaseStorageBackupItem
): Promise<RestoreBackupResult> => {
  const rawText = await fetchBackupRawText(item);
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('O arquivo de backup selecionado não contém um JSON válido.');
  }

  const record = parsed as Partial<IndexedDbBackupArchivePayload> & Partial<TeamStore>;
  const candidateStore: Partial<TeamStore> | null =
    record && record.store && Array.isArray(record.store.students)
      ? record.store
      : record && Array.isArray(record.students)
      ? record
      : null;

  if (!candidateStore || !Array.isArray(candidateStore.students)) {
    throw new Error(
      'Estrutura de backup inválida. O arquivo não possui os dados dos alunos do IndexedDB.'
    );
  }

  const backupDate = record.backupDate || item.backupDate || getLocalCalendarDateISO();
  const restoredStore = await writeIndexedDBBackupSnapshot(candidateStore, {
    reason: `Restaurado do backup (${item.name})`,
    preserveToAppStore: true,
  });

  const totalWeeks = (restoredStore.students || []).reduce(
    (acc, s) => acc + (s.weeks || []).length,
    0
  );

  return {
    store: restoredStore,
    sourceName: item.name,
    backupDate,
    studentCount: (restoredStore.students || []).length,
    totalWeeks,
  };
};

export const deleteFirebaseStorageBackup = async (
  item: FirebaseStorageBackupItem
): Promise<void> => {
  if (item.origin === 'server-backup' || item.fullPath.startsWith('server:')) {
    const res = await withStorageTimeout(
      fetch(
        `/api/backups?action=delete&filename=${encodeURIComponent(item.name)}`,
        { method: 'DELETE' }
      ),
      12_000
    );
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      throw new Error(
        data.error || `Não foi possível excluir o backup do servidor (HTTP ${res.status}).`
      );
    }
    return;
  }
  const storage = getFirebaseStorage();
  if (!storage) {
    throw new Error('Firebase Storage não inicializado.');
  }
  const fileRef = ref(storage, item.fullPath);
  await withStorageTimeout(deleteObject(fileRef), 12_000);
};
