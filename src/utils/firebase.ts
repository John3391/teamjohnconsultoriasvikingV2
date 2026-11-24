import { initializeApp } from 'firebase/app';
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

export function setQuotaStorageFlag(cooldownMs: number): void {
  const until = Date.now() + cooldownMs;
  try {
    localStorage.setItem(FIRESTORE_QUOTA_BLOCK_KEY, String(until));
  } catch {}
  try {
    sessionStorage.setItem(FIRESTORE_QUOTA_BLOCK_KEY, String(until));
  } catch {}
}

export function clearQuotaStorageFlag(): void {
  try {
    localStorage.removeItem(FIRESTORE_QUOTA_BLOCK_KEY);
  } catch {}
  try {
    sessionStorage.removeItem(FIRESTORE_QUOTA_BLOCK_KEY);
  } catch {}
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

const app = initializeApp(firebaseConfig);

// CRITICAL: The app will break without specifying firestoreDatabaseId.
// memoryLocalCache avoids persisting failed writes across reloads (which would otherwise cause
// infinite SDK backoff retries on resource-exhausted), while experimentalAutoDetectLongPolling
// avoids mobile/iframe WebChannel drops.
let dbInstance: Firestore;
try {
  dbInstance = initializeFirestore(
    app,
    {
      localCache: memoryLocalCache(),
      experimentalAutoDetectLongPolling: true,
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  try {
    dbInstance = initializeFirestore(
      app,
      { experimentalAutoDetectLongPolling: true },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    dbInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = dbInstance;
export const auth = getAuth(app);

let firestoreNetworkPaused = false;

export async function pauseFirestoreNetwork(): Promise<void> {
  firestoreNetworkPaused = true;
  try {
    await disableNetwork(db);
  } catch {
    // Ignore if already disabled
  }
}

export async function ensureFirestoreNetwork(): Promise<void> {
  if (isQuotaStorageFlagActive()) {
    await pauseFirestoreNetwork();
    return;
  }
  firestoreNetworkPaused = false;
  try {
    await enableNetwork(db);
  } catch {
    // Ignore if already enabled or offline
  }
}

export async function resetFirestoreNetwork(): Promise<void> {
  if (isQuotaStorageFlagActive()) {
    await pauseFirestoreNetwork();
    return;
  }
  try {
    await disableNetwork(db);
    await new Promise((resolve) => setTimeout(resolve, 250));
  } catch {
    // Ignore
  }
  firestoreNetworkPaused = false;
  try {
    await enableNetwork(db);
  } catch {
    // Ignore
  }
}

export function isFirestoreNetworkPaused(): boolean {
  return firestoreNetworkPaused || isQuotaStorageFlagActive();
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
  try {
    await withConnectivityTimeout(getDocFromServer(doc(db, 'team_config', 'main_store')));
    return { ok: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    if (msg.includes('resource-exhausted') || msg.includes('quota')) {
      setQuotaStorageFlag(30 * 60 * 1000);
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

export async function testConnection() {
  if (isQuotaStorageFlagActive()) {
    void pauseFirestoreNetwork();
    return;
  }
  try {
    await withConnectivityTimeout(getDocFromServer(doc(db, 'team_config', 'main_store')), 8000);
    console.log('Firebase Firestore connection active.');
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    if (msg.includes('resource-exhausted') || msg.includes('quota')) {
      setQuotaStorageFlag(30 * 60 * 1000);
      void pauseFirestoreNetwork();
      return;
    }
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
