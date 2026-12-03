import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  enableNetwork,
  disableNetwork,
  doc,
  getDocFromServer,
  Firestore,
} from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

export const FIRESTORE_QUOTA_BLOCK_KEY = 'tj_firestore_quota_blocked_until';

export function isQuotaStorageFlagActive(): boolean {
  try {
    const raw =
      (typeof localStorage !== 'undefined' && localStorage.getItem(FIRESTORE_QUOTA_BLOCK_KEY)) ||
      (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(FIRESTORE_QUOTA_BLOCK_KEY));
    if (!raw) return false;
    const until = Number(raw);
    if (!Number.isFinite(until) || until <= Date.now()) {
      try {
        localStorage.removeItem(FIRESTORE_QUOTA_BLOCK_KEY);
      } catch {}
      try {
        sessionStorage.removeItem(FIRESTORE_QUOTA_BLOCK_KEY);
      } catch {}
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function getRemainingQuotaBlockMs(): number {
  try {
    const raw =
      (typeof localStorage !== 'undefined' && localStorage.getItem(FIRESTORE_QUOTA_BLOCK_KEY)) ||
      (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(FIRESTORE_QUOTA_BLOCK_KEY));
    if (!raw) return 0;
    const until = Number(raw);
    if (!Number.isFinite(until) || until <= Date.now()) return 0;
    return until - Date.now();
  } catch {
    return 0;
  }
}

function emitFirebaseTelemetry(name: string, detail?: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  } catch {}
}

export function setQuotaStorageFlag(cooldownMs: number): void {
  const until = Date.now() + cooldownMs;
  try {
    localStorage.setItem(FIRESTORE_QUOTA_BLOCK_KEY, String(until));
  } catch {}
  try {
    sessionStorage.setItem(FIRESTORE_QUOTA_BLOCK_KEY, String(until));
  } catch {}
  emitFirebaseTelemetry('tj:firebase-quota-flag', { blocked: true, until });
}

export function clearQuotaStorageFlag(): void {
  try {
    localStorage.removeItem(FIRESTORE_QUOTA_BLOCK_KEY);
  } catch {}
  try {
    sessionStorage.removeItem(FIRESTORE_QUOTA_BLOCK_KEY);
  } catch {}
  emitFirebaseTelemetry('tj:firebase-quota-flag', { blocked: false, until: 0 });
}

// Clean up any stale Firestore IndexedDB write queues left by previous persistentLocalCache sessions
// so old failed mutations never replay in the background. Our app keeps its own local/IDB backups.
if (typeof window !== 'undefined' && typeof window.indexedDB?.databases === 'function') {
  void window.indexedDB
    .databases()
    .then((dbs) => {
      dbs.forEach((entry) => {
        if (entry?.name && entry.name.startsWith('firestore/')) {
          try {
            window.indexedDB.deleteDatabase(entry.name);
          } catch {}
        }
      });
    })
    .catch(() => {});
}

export function isFirestoreInternalAssertionError(err: unknown): boolean {
  if (!err) return false;
  const msg =
    err instanceof Error ? `${err.name} ${err.message} ${err.stack || ''}` : String(err);
  const lower = msg.toLowerCase();
  return (
    lower.includes('internal assertion failed') ||
    lower.includes('unexpected state (id: ca9)') ||
    lower.includes('unexpected state (id: b815)') ||
    /\(id:\s*(ca9|b815)\b/i.test(msg)
  );
}

// CRITICAL: The app will break without specifying firestoreDatabaseId.
// memoryLocalCache avoids persisting failed writes across reloads (which would otherwise cause
// infinite SDK backoff retries on resource-exhausted), while experimentalForceLongPolling
// avoids WebChannel proxy buffering & transport-switch target races (ID: ca9) inside Cloud Run/iframes.
const RESOLVED_FIRESTORE_DB_ID =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  '(default)';

function createFirestoreInstance(targetApp: FirebaseApp, forceLongPolling = true): Firestore {
  const pollingSetting = forceLongPolling
    ? { experimentalForceLongPolling: true }
    : { experimentalAutoDetectLongPolling: true };

  try {
    return initializeFirestore(
      targetApp,
      {
        localCache: memoryLocalCache(),
        ...pollingSetting,
      },
      RESOLVED_FIRESTORE_DB_ID
    );
  } catch {
    try {
      return initializeFirestore(
        targetApp,
        pollingSetting,
        RESOLVED_FIRESTORE_DB_ID
      );
    } catch {
      return getFirestore(targetApp, RESOLVED_FIRESTORE_DB_ID);
    }
  }
}

const primaryApp = initializeApp(firebaseConfig);
let currentFirebaseApp: FirebaseApp = primaryApp;
let dbInstance: Firestore = createFirestoreInstance(primaryApp, true);

export const firebaseApp: FirebaseApp = primaryApp;
export let db: Firestore = dbInstance;
export const auth = getAuth(primaryApp);

let storageInstance: FirebaseStorage | null = null;
try {
  storageInstance = getStorage(primaryApp);
  storageInstance.maxOperationRetryTime = 10_000;
  storageInstance.maxUploadRetryTime = 15_000;
} catch (err) {
  console.warn('Firebase Storage initialization skipped:', err);
}

export const storage: FirebaseStorage | null = storageInstance;

export function getDb(): Firestore {
  return dbInstance;
}

export function getFirebaseStorage(): FirebaseStorage | null {
  return storageInstance;
}

export function getFirebaseStorageBucket(): string {
  return (firebaseConfig as { storageBucket?: string }).storageBucket || '';
}

const APP_BOOT_AT = Date.now();
let firestoreNetworkPaused = false;
let firestoreClientFailed = false;
let firestorePermanentFallback = false;
let hasSnapshotSucceeded = false;
let lastNetworkResetAt = 0;
let networkTransitionChain: Promise<void> = Promise.resolve();

let recoveryAttempts = 0;
const MAX_RECOVERY_ATTEMPTS = 2;
let recoveryInFlight: Promise<boolean> | null = null;

export interface FirestoreLifecycleHandlers {
  onBeforeReset?: () => void;
  onRecovered?: () => void;
  onPermanentFallback?: () => void;
}

const lifecycleHandlers = new Set<FirestoreLifecycleHandlers>();

export function registerFirestoreLifecycleHandlers(handlers: FirestoreLifecycleHandlers): () => void {
  lifecycleHandlers.add(handlers);
  return () => {
    lifecycleHandlers.delete(handlers);
  };
}

export function markFirestoreSnapshotReceived(): void {
  hasSnapshotSucceeded = true;
}

export function isFirestoreSdkUnavailable(): boolean {
  return firestoreClientFailed || firestorePermanentFallback;
}

export async function reportFirestoreInternalFailure(err: unknown): Promise<boolean> {
  if (!isFirestoreInternalAssertionError(err)) return false;

  // Trip synchronously so no in-flight or queued calls touch the poisoned AsyncQueue (prevents b815 flood)
  firestoreClientFailed = true;

  if (firestorePermanentFallback) {
    return false;
  }
  if (recoveryInFlight) {
    return recoveryInFlight;
  }

  recoveryInFlight = (async () => {
    try {
      lifecycleHandlers.forEach((h) => {
        try {
          h.onBeforeReset?.();
        } catch {}
      });

      const previousApp = currentFirebaseApp;

      // Allow queued microtasks on the poisoned instance to drain before spinning up a fresh client
      await new Promise((resolve) => setTimeout(resolve, 500));

      recoveryAttempts += 1;
      if (recoveryAttempts > MAX_RECOVERY_ATTEMPTS) {
        firestorePermanentFallback = true;
        console.warn('Firestore client recovery limit reached; continuing via server REST sync fallback.');
        lifecycleHandlers.forEach((h) => {
          try {
            h.onPermanentFallback?.();
          } catch {}
        });
        return false;
      }

      const useLongPolling = recoveryAttempts === 1;
      const recoveryApp = initializeApp(
        firebaseConfig,
        `tj-recovery-${recoveryAttempts}-${Date.now()}`
      );
      const recoveryDb = createFirestoreInstance(recoveryApp, useLongPolling);

      currentFirebaseApp = recoveryApp;
      dbInstance = recoveryDb;
      db = recoveryDb;
      firestoreClientFailed = false;
      firestoreNetworkPaused = false;
      hasSnapshotSucceeded = false;

      if (previousApp !== primaryApp) {
        void deleteApp(previousApp).catch(() => {});
      }

      console.warn(`Firestore client recovered with fresh session (#${recoveryAttempts}).`);
      lifecycleHandlers.forEach((h) => {
        try {
          h.onRecovered?.();
        } catch {}
      });
      return true;
    } catch {
      firestorePermanentFallback = true;
      lifecycleHandlers.forEach((h) => {
        try {
          h.onPermanentFallback?.();
        } catch {}
      });
      return false;
    } finally {
      recoveryInFlight = null;
    }
  })();

  return recoveryInFlight;
}

if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (event) => {
    if (isFirestoreInternalAssertionError(event.reason)) {
      event.preventDefault();
      void reportFirestoreInternalFailure(event.reason);
    }
  });
  window.addEventListener('error', (event) => {
    if (isFirestoreInternalAssertionError(event.error || event.message)) {
      event.preventDefault();
      void reportFirestoreInternalFailure(event.error || event.message);
    }
  });
}

function enqueueNetworkTransition(task: () => Promise<void>): Promise<void> {
  const next = networkTransitionChain.then(task, task);
  networkTransitionChain = next.catch(() => {});
  return next;
}

export async function pauseFirestoreNetwork(): Promise<void> {
  if (isFirestoreSdkUnavailable() || firestoreNetworkPaused) {
    firestoreNetworkPaused = true;
    return;
  }
  await enqueueNetworkTransition(async () => {
    if (isFirestoreSdkUnavailable() || firestoreNetworkPaused) return;
    firestoreNetworkPaused = true;
    try {
      await disableNetwork(getDb());
    } catch (err) {
      if (isFirestoreInternalAssertionError(err)) {
        void reportFirestoreInternalFailure(err);
      }
    }
  });
}

export async function ensureFirestoreNetwork(): Promise<void> {
  if (isFirestoreSdkUnavailable()) return;
  if (isQuotaStorageFlagActive()) {
    await pauseFirestoreNetwork();
    return;
  }
  // True no-op if already enabled — avoids redundant enableNetwork() calls on every window focus
  if (!firestoreNetworkPaused) return;

  await enqueueNetworkTransition(async () => {
    if (isFirestoreSdkUnavailable()) return;
    if (isQuotaStorageFlagActive()) {
      firestoreNetworkPaused = true;
      return;
    }
    if (!firestoreNetworkPaused) return;
    firestoreNetworkPaused = false;
    try {
      await enableNetwork(getDb());
    } catch (err) {
      if (isFirestoreInternalAssertionError(err)) {
        void reportFirestoreInternalFailure(err);
      }
    }
  });
}

export async function resetFirestoreNetwork(): Promise<void> {
  if (isFirestoreSdkUnavailable()) return;
  if (isQuotaStorageFlagActive()) {
    await pauseFirestoreNetwork();
    return;
  }
  const now = Date.now();
  // Avoid tearing down Listen streams during initial startup or rapid consecutive calls
  if (now - APP_BOOT_AT < 10_000 || now - lastNetworkResetAt < 20_000) {
    return;
  }
  lastNetworkResetAt = now;

  await enqueueNetworkTransition(async () => {
    if (isFirestoreSdkUnavailable() || isQuotaStorageFlagActive()) return;
    try {
      firestoreNetworkPaused = true;
      await disableNetwork(getDb());
      await new Promise((resolve) => setTimeout(resolve, 250));
    } catch (err) {
      if (isFirestoreInternalAssertionError(err)) {
        void reportFirestoreInternalFailure(err);
        return;
      }
    }
    if (isFirestoreSdkUnavailable() || isQuotaStorageFlagActive()) return;
    firestoreNetworkPaused = false;
    try {
      await enableNetwork(getDb());
    } catch (err) {
      if (isFirestoreInternalAssertionError(err)) {
        void reportFirestoreInternalFailure(err);
      }
    }
  });
}

export function isFirestoreNetworkPaused(): boolean {
  return firestoreNetworkPaused || isQuotaStorageFlagActive() || isFirestoreSdkUnavailable();
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
}

export function logFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  return errInfo;
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo = logFirestoreError(error, operationType, path);
  throw new Error(JSON.stringify(errInfo));
}

const withConnectivityTimeout = async <T>(promise: Promise<T>, timeoutMs = 6500): Promise<T> => {
  if (typeof window === 'undefined') return promise;
  let timer: number | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error('firestore-connectivity-timeout')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
};

export async function checkFirestoreConnectivity(): Promise<{ ok: boolean; reason?: 'offline' | 'quota' | 'error' }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, reason: 'offline' };
  }
  if (isQuotaStorageFlagActive()) {
    return { ok: false, reason: 'quota' };
  }
  if (isFirestoreSdkUnavailable()) {
    return { ok: false, reason: 'error' };
  }
  try {
    emitFirebaseTelemetry('tj:firebase-op', { op: 'read', count: 1, category: 'main' });
    await withConnectivityTimeout(getDocFromServer(doc(getDb(), 'team_config', 'main_store')));
    return { ok: true };
  } catch (error) {
    if (isFirestoreInternalAssertionError(error)) {
      void reportFirestoreInternalFailure(error);
      return { ok: false, reason: 'error' };
    }
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    if (msg.includes('resource-exhausted') || msg.includes('quota')) {
      setQuotaStorageFlag(15 * 60 * 1000);
      void pauseFirestoreNetwork();
      return { ok: false, reason: 'quota' };
    }
    if (
      msg.includes('offline') ||
      msg.includes('unavailable') ||
      msg.includes('network') ||
      msg.includes('deadline') ||
      msg.includes('timeout')
    ) {
      return { ok: false, reason: 'offline' };
    }
    return { ok: false, reason: 'error' };
  }
}

export async function probeFirestoreRecovery(): Promise<{ ok: boolean; reason?: 'offline' | 'quota' | 'error' }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, reason: 'offline' };
  }
  if (isFirestoreSdkUnavailable()) {
    return { ok: false, reason: 'error' };
  }
  try {
    await enqueueNetworkTransition(async () => {
      if (isFirestoreSdkUnavailable()) return;
      firestoreNetworkPaused = false;
      try {
        await enableNetwork(getDb());
      } catch (err) {
        if (isFirestoreInternalAssertionError(err)) {
          void reportFirestoreInternalFailure(err);
        }
      }
    });
    emitFirebaseTelemetry('tj:firebase-op', { op: 'read', count: 1, category: 'main' });
    await withConnectivityTimeout(getDocFromServer(doc(getDb(), 'team_config', 'main_store')), 6500);
    clearQuotaStorageFlag();
    return { ok: true };
  } catch (error) {
    if (isFirestoreInternalAssertionError(error)) {
      void reportFirestoreInternalFailure(error);
      return { ok: false, reason: 'error' };
    }
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    if (msg.includes('resource-exhausted') || msg.includes('quota')) {
      await pauseFirestoreNetwork();
      return { ok: false, reason: 'quota' };
    }
    if (
      msg.includes('offline') ||
      msg.includes('unavailable') ||
      msg.includes('network') ||
      msg.includes('deadline') ||
      msg.includes('timeout')
    ) {
      await pauseFirestoreNetwork();
      return { ok: false, reason: 'offline' };
    }
    await pauseFirestoreNetwork();
    return { ok: false, reason: 'error' };
  }
}

export async function testConnection() {
  if (isQuotaStorageFlagActive()) {
    void pauseFirestoreNetwork();
    return;
  }
  if (isFirestoreSdkUnavailable() || hasSnapshotSucceeded) {
    return;
  }
  try {
    emitFirebaseTelemetry('tj:firebase-op', { op: 'read', count: 1, category: 'other' });
    await withConnectivityTimeout(getDocFromServer(doc(getDb(), 'test', 'connection')), 4000);
    console.log('Firebase Firestore connection active.');
  } catch (error) {
    if (isFirestoreInternalAssertionError(error)) {
      void reportFirestoreInternalFailure(error);
      return;
    }
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    if (msg.includes('resource-exhausted') || msg.includes('quota')) {
      setQuotaStorageFlag(5 * 60 * 1000);
      void pauseFirestoreNetwork();
      return;
    }
    if (
      msg.includes('the client is offline') ||
      msg.includes('unavailable') ||
      msg.includes('not-found') ||
      msg.includes('not found') ||
      msg.includes('failed-precondition') ||
      msg.includes('connectivity-timeout')
    ) {
      firestorePermanentFallback = true;
      console.warn('Firebase Firestore remote endpoint unreachable; continuing with fast Express server sync fallback.');
      lifecycleHandlers.forEach((h) => {
        try {
          h.onPermanentFallback?.();
        } catch {}
      });
    }
  }
}

export function setFirestorePermanentFallback(val: boolean): void {
  firestorePermanentFallback = val;
}
// Connection health is validated passively by live onSnapshot listeners and Express sync;
// avoid burning an extra Firestore getDoc read on every page boot.


