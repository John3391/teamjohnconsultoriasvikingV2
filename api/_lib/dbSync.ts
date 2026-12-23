import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  checkSupabaseHealth,
  getActivePrimaryBackend as getSupabasePrimaryBackend,
  hasPostgresConfigured,
  hasSupabaseApiConfigured,
  hasSupabaseOrPostgresConfigured,
  pgDeleteDoc,
  pgKvDelete,
  pgKvGetJson,
  pgKvSetJson,
  pgListCollection,
  pgReadDoc,
  pgWriteDoc,
} from './supabaseStorage.ts';
import {
  checkTursoHealth,
  ensureTursoSchema,
  hasTursoConfigured,
  tursoDeleteDoc,
  tursoKvDelete,
  tursoKvGetJson,
  tursoKvSetJson,
  tursoListCollection,
  tursoReadDoc,
  tursoWriteDoc,
} from './tursoStorage.ts';

export {
  checkSupabaseHealth,
  checkTursoHealth,
  ensureTursoSchema,
  hasPostgresConfigured,
  hasSupabaseApiConfigured,
  hasSupabaseOrPostgresConfigured,
  hasTursoConfigured,
  tursoListCollection,
  tursoReadDoc,
  tursoWriteDoc,
  tursoKvSetJson,
};

export function getActivePrimaryBackend(): 'turso' | 'supabase' | 'postgres' | null {
  if (hasTursoConfigured()) return 'turso';
  return getSupabasePrimaryBackend();
}

export interface ApiRequest extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
  body?: any;
}

export interface ApiResponse extends ServerResponse {
  status?: (code: number) => ApiResponse;
  json?: (data: any) => void;
}

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

let cachedConfig: FirebaseAppletConfig | null = null;

function readFirebaseConfigFile(): Partial<FirebaseAppletConfig> {
  const candidates: string[] = [path.resolve(process.cwd(), 'firebase-applet-config.json')];
  try {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    candidates.push(
      path.resolve(currentDir, '../../firebase-applet-config.json'),
      path.resolve(currentDir, '../firebase-applet-config.json'),
      path.resolve(currentDir, '../../../firebase-applet-config.json')
    );
  } catch {}

  for (const cfgPath of candidates) {
    try {
      if (fs.existsSync(cfgPath)) {
        const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
        if (parsed && typeof parsed === 'object' && parsed.projectId) {
          return parsed;
        }
      }
    } catch {}
  }
  return {};
}

export function getFirebaseRestConfig(): FirebaseAppletConfig {
  if (cachedConfig) return cachedConfig;
  const fileCfg = readFirebaseConfigFile();

  const envDbId = String(process.env.FIREBASE_DATABASE_ID || '').trim();
  const fileDbId = String(fileCfg.firestoreDatabaseId || '').trim();
  // Never let a generic '(default)' env fallback override a provisioned named database ID (which triggers HTTP 404)
  const resolvedDbId =
    envDbId && (envDbId !== '(default)' || !fileDbId)
      ? envDbId
      : fileDbId || '(default)';

  cachedConfig = {
    projectId: String(process.env.FIREBASE_PROJECT_ID || fileCfg.projectId || '').trim(),
    apiKey: String(process.env.FIREBASE_API_KEY || fileCfg.apiKey || '').trim(),
    firestoreDatabaseId: resolvedDbId,
  };
  return cachedConfig;
}

function isValidFirestoreSegment(seg: string): boolean {
  const trimmed = String(seg || '').trim();
  return Boolean(trimmed) && trimmed.length <= 256 && !trimmed.includes('/') && !trimmed.includes('\\') && !trimmed.includes('..');
}

function getFirestoreBaseUrl(): string {
  const cfg = getFirebaseRestConfig();
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents`;
}

// Convert JS value to Firestore REST Value
export function toFirestoreValue(val: unknown): Record<string, any> {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { nullValue: null };
    if (Number.isInteger(val) && Math.abs(val) <= Number.MAX_SAFE_INTEGER) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.map((item) => toFirestoreValue(item === undefined ? null : item)),
      },
    };
  }
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = toFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

// Convert Firestore REST Value to JS value
export function fromFirestoreValue(fv: any): any {
  if (!fv || typeof fv !== 'object') return null;
  if ('nullValue' in fv) return null;
  if ('booleanValue' in fv) return Boolean(fv.booleanValue);
  if ('integerValue' in fv) return Number(fv.integerValue);
  if ('doubleValue' in fv) return Number(fv.doubleValue);
  if ('stringValue' in fv) return String(fv.stringValue);
  if ('timestampValue' in fv) return String(fv.timestampValue);
  if ('bytesValue' in fv) return String(fv.bytesValue);
  if ('referenceValue' in fv) return String(fv.referenceValue);
  if ('arrayValue' in fv) {
    const vals = fv.arrayValue?.values;
    return Array.isArray(vals) ? vals.map((item: any) => fromFirestoreValue(item)) : [];
  }
  if ('mapValue' in fv) {
    const out: Record<string, any> = {};
    const fields = fv.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return null;
}

export function fromFirestoreDocument(docJson: any): Record<string, any> | null {
  if (!docJson || typeof docJson !== 'object' || !docJson.fields) return null;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(docJson.fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

export function toFirestoreDocumentFields(obj: Record<string, any>): { fields: Record<string, any> } {
  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = toFirestoreValue(v);
    }
  }
  return { fields };
}

// Optional Vercel KV / Upstash Redis edge cache helper
function getKvCredentials(): { url: string; token: string } | null {
  const entries = Object.entries(process.env);
  const prefixedCredentials = entries
    .filter(([key, value]) => key.endsWith('_KV_REST_API_URL') && Boolean(value))
    .map(([urlKey, urlValue]) => {
      const prefix = urlKey.slice(0, -'_KV_REST_API_URL'.length);
      const tokenValue = process.env[`${prefix}_KV_REST_API_TOKEN`];
      return tokenValue
        ? { url: String(urlValue), token: String(tokenValue) }
        : null;
    })
    .filter((credentials): credentials is { url: string; token: string } => Boolean(credentials));
  const directUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const directToken = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  const url = directUrl || (prefixedCredentials.length === 1 ? prefixedCredentials[0].url : '');
  const token = directToken || (prefixedCredentials.length === 1 ? prefixedCredentials[0].token : '');
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ''), token };
}

export function hasKvConfigured(): boolean {
  return Boolean(getKvCredentials());
}

export function hasDurableKvStore(): boolean {
  return hasTursoConfigured() || hasSupabaseOrPostgresConfigured() || hasKvConfigured();
}

const isKvTombstone = (value: unknown): boolean =>
  Boolean(value && typeof value === 'object' && (value as Record<string, unknown>).__tjKvDeleted === true);

const deletedMarkerKey = (col: string, id: string): string => `deleted:${col}:${id}`;
const collectionSeededKey = (col: string): string => `col_seeded:${col}`;

const isKvBackedCollection = (collectionName: string): boolean =>
  ['students', 'pending_students', 'exercise_library', 'workout_templates', 'team_config'].includes(
    collectionName
  );

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function kvGetJson<T = any>(key: string): Promise<T | null> {
  if (hasTursoConfigured()) {
    const tursoRes = await tursoKvGetJson<T>(key);
    if (tursoRes.ok) {
      if (tursoRes.data !== null && tursoRes.data !== undefined) {
        return tursoRes.data;
      }
      if (!hasSupabaseOrPostgresConfigured() && !hasKvConfigured()) return null;
    }
  }
  if (hasSupabaseOrPostgresConfigured()) {
    const pgRes = await pgKvGetJson<T>(key);
    if (pgRes.ok) {
      if (pgRes.data !== null && pgRes.data !== undefined) {
        return pgRes.data;
      }
      if (!hasKvConfigured()) return null;
    }
  }
  const kv = getKvCredentials();
  if (!kv) return null;
  try {
    const res = await fetchWithTimeout(
      `${kv.url}/get/${encodeURIComponent(key)}`,
      { headers: { Authorization: `Bearer ${kv.token}` } },
      5000
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: unknown };
    if (data?.result === null || data?.result === undefined) return null;
    let parsed: unknown =
      typeof data.result === 'string' ? JSON.parse(data.result) : data.result;
    // Recover gracefully if an older deploy double-stringified the JSON payload
    if (typeof parsed === 'string') {
      try {
        parsed = JSON.parse(parsed);
      } catch {}
    }
    return (parsed ?? null) as T | null;
  } catch {
    return null;
  }
}

async function kvSetJson(key: string, value: unknown): Promise<boolean> {
  let saved = false;
  if (hasTursoConfigured()) {
    const tursoRes = await tursoKvSetJson(key, value);
    if (tursoRes.ok) {
      saved = true;
      if (!hasSupabaseOrPostgresConfigured() && !hasKvConfigured()) return true;
    }
  }
  if (hasSupabaseOrPostgresConfigured()) {
    const pgRes = await pgKvSetJson(key, value);
    if (pgRes.ok) {
      saved = true;
      if (!hasKvConfigured()) return true;
    }
  }
  const kv = getKvCredentials();
  if (!kv) return saved;
  try {
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);
    const res = await fetchWithTimeout(
      `${kv.url}/set/${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${kv.token}`,
          'Content-Type': 'text/plain; charset=utf-8',
        },
        body: serialized,
      },
      5000
    );
    return res.ok || saved;
  } catch {
    return saved;
  }
}

async function kvDelete(key: string): Promise<boolean> {
  let deleted = false;
  if (hasTursoConfigured()) {
    const tursoRes = await tursoKvDelete(key);
    if (tursoRes.ok) {
      deleted = true;
      if (!hasSupabaseOrPostgresConfigured() && !hasKvConfigured()) return true;
    }
  }
  if (hasSupabaseOrPostgresConfigured()) {
    const pgRes = await pgKvDelete(key);
    if (pgRes.ok) {
      deleted = true;
      if (!hasKvConfigured()) return true;
    }
  }
  const kv = getKvCredentials();
  if (!kv) return deleted;
  try {
    const res = await fetchWithTimeout(
      `${kv.url}/del/${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${kv.token}` },
      },
      5000
    );
    return res.ok || deleted;
  } catch {
    return deleted;
  }
}

async function kvGetSetMembers(key: string): Promise<string[] | null> {
  const kv = getKvCredentials();
  if (!kv) return null;
  try {
    const res = await fetchWithTimeout(
      `${kv.url}/smembers/${encodeURIComponent(key)}`,
      { headers: { Authorization: `Bearer ${kv.token}` } },
      5000
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: unknown };
    return Array.isArray(data?.result) ? data.result.map(String) : null;
  } catch {
    return null;
  }
}

async function kvAddSetMembers(key: string, members: string[]): Promise<boolean> {
  if (members.length === 0) return true;
  const kv = getKvCredentials();
  if (!kv) return false;
  for (let start = 0; start < members.length; start += 25) {
    try {
      const encodedMembers = members
        .slice(start, start + 25)
        .map(encodeURIComponent)
        .join('/');
      const res = await fetchWithTimeout(
        `${kv.url}/sadd/${encodeURIComponent(key)}/${encodedMembers}`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${kv.token}` },
        },
        5000
      );
      if (!res.ok) return false;
    } catch {
      return false;
    }
  }
  return true;
}

async function kvRemoveSetMember(key: string, member: string): Promise<boolean> {
  const kv = getKvCredentials();
  if (!kv) return false;
  try {
    const res = await fetchWithTimeout(
      `${kv.url}/srem/${encodeURIComponent(key)}/${encodeURIComponent(member)}`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${kv.token}` },
      },
      5000
    );
    return res.ok;
  } catch {
    return false;
  }
}

export { kvDelete, kvGetJson, kvSetJson };

// Warm-instance in-memory TTL cache (reduces duplicate Firestore reads within the same serverless container)
interface MemoryEntry {
  data: any;
  updatedAt: number;
}
const memoryCache = new Map<string, MemoryEntry>();
const negativeDocCache = new Map<string, number>();
const lastConfirmedFirestoreDocJson = new Map<string, string>();
const inFlightReadPromises = new Map<string, Promise<FirestoreReadResult<any>>>();
const inFlightListPromises = new Map<string, Promise<FirestoreReadResult<any[]>>>();
const MEMORY_TTL_MS = 20_000;
const NEGATIVE_DOC_TTL_MS = 5 * 60 * 1000;
const INITIAL_SERVER_QUOTA_COOLDOWN_MS = 5 * 60 * 1000;
const MAX_SERVER_QUOTA_COOLDOWN_MS = 30 * 60 * 1000;
let serverFirestoreQuotaBlockedUntil = 0;
let serverFirestoreQuotaCooldownMs = INITIAL_SERVER_QUOTA_COOLDOWN_MS;

function docDedupSignature(data: unknown): string {
  try {
    return JSON.stringify(data, (key, value) => (key === 'updatedAt' ? undefined : value));
  } catch {
    return '';
  }
}

export function isServerFirestoreQuotaBlocked(): boolean {
  return serverFirestoreQuotaBlockedUntil > Date.now();
}

export function markServerFirestoreQuotaBlocked() {
  if (isServerFirestoreQuotaBlocked()) return;
  serverFirestoreQuotaBlockedUntil = Date.now() + serverFirestoreQuotaCooldownMs;
  serverFirestoreQuotaCooldownMs = Math.min(
    serverFirestoreQuotaCooldownMs * 2,
    MAX_SERVER_QUOTA_COOLDOWN_MS
  );
}

export function resetServerFirestoreQuota() {
  serverFirestoreQuotaBlockedUntil = 0;
  serverFirestoreQuotaCooldownMs = INITIAL_SERVER_QUOTA_COOLDOWN_MS;
}

function getServerPacificDayKey(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

const serverQuotaStats = {
  dayKey: getServerPacificDayKey(),
  reads: 0,
  writes: 0,
  deletes: 0,
  updatedAt: new Date().toISOString(),
};

function ensureCurrentQuotaDay() {
  const today = getServerPacificDayKey();
  if (serverQuotaStats.dayKey !== today) {
    serverQuotaStats.dayKey = today;
    serverQuotaStats.reads = 0;
    serverQuotaStats.writes = 0;
    serverQuotaStats.deletes = 0;
    serverQuotaStats.updatedAt = new Date().toISOString();
  }
}

function recordServerFirestoreOp(op: 'read' | 'write' | 'delete', count = 1) {
  const n = Math.max(0, Math.floor(count));
  if (n <= 0) return;
  ensureCurrentQuotaDay();
  if (op === 'read') serverQuotaStats.reads += n;
  else if (op === 'write') serverQuotaStats.writes += n;
  else if (op === 'delete') serverQuotaStats.deletes += n;
  serverQuotaStats.updatedAt = new Date().toISOString();
}

export function getServerFirestoreQuotaUsage() {
  ensureCurrentQuotaDay();
  return {
    dayKey: serverQuotaStats.dayKey,
    reads: serverQuotaStats.reads,
    writes: serverQuotaStats.writes,
    deletes: serverQuotaStats.deletes,
    quotaBlocked: isServerFirestoreQuotaBlocked(),
    updatedAt: serverQuotaStats.updatedAt,
  };
}

function getFreshMemory<T = any>(key: string): T | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.updatedAt > MEMORY_TTL_MS) return null;
  return entry.data as T;
}

function getStaleMemory<T = any>(key: string): T | null {
  const entry = memoryCache.get(key);
  return entry ? (entry.data as T) : null;
}

function setMemory(key: string, data: any) {
  memoryCache.set(key, { data, updatedAt: Date.now() });
}

export interface FirestoreReadResult<T = any> {
  ok: boolean;
  data: T | null;
  source: 'turso' | 'supabase' | 'postgres' | 'firestore' | 'vercel-kv' | 'memory-cache' | 'none';
  quotaExceeded?: boolean;
  error?: string;
}

export async function readDocWithCache<T = Record<string, any>>(
  collectionName: string,
  docId: string,
  options?: { bypassMemory?: boolean }
): Promise<FirestoreReadResult<T>> {
  const cacheKey = `doc:${collectionName}:${docId}`;

  // 1. Check warm-instance memory cache and negative 404 cache unless forced bypass
  if (!options?.bypassMemory && !hasDurableKvStore()) {
    const mem = getFreshMemory<T>(cacheKey);
    if (mem) {
      return { ok: true, data: mem, source: 'memory-cache' };
    }
    const negAt = negativeDocCache.get(cacheKey);
    if (negAt && Date.now() - negAt < NEGATIVE_DOC_TTL_MS) {
      return { ok: true, data: null, source: 'memory-cache' };
    }
  }

  // Coalesce concurrent identical doc reads so multiple tabs/clients never stampede Firestore
  const flightKey = `${cacheKey}:${options?.bypassMemory ? '1' : '0'}`;
  const existingFlight = inFlightReadPromises.get(flightKey);
  if (existingFlight) {
    return existingFlight as Promise<FirestoreReadResult<T>>;
  }

  const job = (async (): Promise<FirestoreReadResult<T>> => {
    // 1a. Check Turso primary durable storage if configured
    let tursoEmpty = false;
    if (hasTursoConfigured()) {
      const tursoRes = await tursoReadDoc<T>(collectionName, docId);
      if (tursoRes.ok) {
        if (tursoRes.data) {
          setMemory(cacheKey, tursoRes.data);
          return { ok: true, data: tursoRes.data, source: 'turso' };
        }
        const tombstone = await tursoKvGetJson(deletedMarkerKey(collectionName, docId));
        if (tombstone.ok && tombstone.data) {
          return { ok: true, data: null, source: 'turso' };
        }
        tursoEmpty = true;
      } else if (tursoRes.error) {
        console.warn('[dbSync] Turso read failed, falling back:', tursoRes.error);
      }
    }

    // 1b. Check Supabase / PostgreSQL primary durable storage if configured
    let pgEmptyBackend: 'supabase' | 'postgres' | null = null;
    if (hasSupabaseOrPostgresConfigured()) {
      const pgRes = await pgReadDoc<T>(collectionName, docId);
      if (pgRes.ok && pgRes.backend !== 'none') {
        if (pgRes.data) {
          setMemory(cacheKey, pgRes.data);
          if (tursoEmpty && typeof pgRes.data === 'object') {
            void tursoWriteDoc(collectionName, docId, pgRes.data as Record<string, any>);
          }
          return { ok: true, data: pgRes.data, source: pgRes.backend };
        }
        const tombstone = await pgKvGetJson(deletedMarkerKey(collectionName, docId));
        if (tombstone.ok && tombstone.data) {
          return { ok: true, data: null, source: pgRes.backend };
        }
        pgEmptyBackend = pgRes.backend;
      } else if (!pgRes.ok && pgRes.error) {
        console.warn('[dbSync] Supabase/Postgres read failed, falling back:', pgRes.error);
      }
    }

    const emptyPrimarySource = tursoEmpty ? 'turso' : pgEmptyBackend;

    // 2. Check Vercel KV / Upstash Redis first if configured (ultra-fast, zero Firestore quota cost)
    if (hasKvConfigured()) {
      const kvData = await kvGetJson<T>(cacheKey);
      if (isKvTombstone(kvData)) {
        return { ok: true, data: null, source: 'vercel-kv' };
      }
      if (kvData) {
        setMemory(cacheKey, kvData);
        if (tursoEmpty && typeof kvData === 'object') {
          void tursoWriteDoc(collectionName, docId, kvData as Record<string, any>);
        }
        if (pgEmptyBackend && typeof kvData === 'object') {
          void pgWriteDoc(collectionName, docId, kvData as Record<string, any>);
        }
        return { ok: true, data: kvData, source: 'vercel-kv' };
      }
    }

    // 3. Respect active quota cooldown before hitting Firestore REST API
    if (isServerFirestoreQuotaBlocked()) {
      if (emptyPrimarySource) {
        return { ok: true, data: null, source: emptyPrimarySource };
      }
      const stale = getStaleMemory<T>(cacheKey);
      return {
        ok: Boolean(stale),
        data: stale,
        source: stale ? 'memory-cache' : 'none',
        quotaExceeded: true,
        error: 'Cota diária do Firestore temporariamente excedida.',
      };
    }

    // 4. Read directly from Firestore REST API
    const cfg = getFirebaseRestConfig();
    if (!cfg.projectId || !cfg.apiKey) {
      if (pgEmptyBackend) {
        return { ok: true, data: null, source: pgEmptyBackend };
      }
      const fallback = getStaleMemory<T>(cacheKey);
      return {
        ok: Boolean(fallback),
        data: fallback,
        source: fallback ? 'memory-cache' : 'none',
        error: 'Configuração do Firestore ausente.',
      };
    }

    if (!isValidFirestoreSegment(collectionName) || !isValidFirestoreSegment(docId)) {
      return { ok: false, data: null, source: 'none', error: 'Caminho de documento Firestore inválido.' };
    }

    const url = `${getFirestoreBaseUrl()}/${encodeURIComponent(collectionName.trim())}/${encodeURIComponent(
      docId.trim()
    )}?key=${encodeURIComponent(cfg.apiKey)}`;

    try {
      recordServerFirestoreOp('read', 1);
      const res = await fetchWithTimeout(url, { cache: 'no-store' }, 8000);
      if (res.status === 404) {
        const errBody = await res.text().catch(() => '');
        const isMissingDb = errBody.toLowerCase().includes('database') && errBody.toLowerCase().includes('does not exist');
        if (isMissingDb) {
          if (pgEmptyBackend) {
            return { ok: true, data: null, source: pgEmptyBackend };
          }
          const stale = getStaleMemory<T>(cacheKey);
          return {
            ok: Boolean(stale),
            data: stale,
            source: stale ? 'memory-cache' : 'none',
            error: `Banco Firestore não encontrado (${cfg.firestoreDatabaseId}).`,
          };
        }
        negativeDocCache.set(cacheKey, Date.now());
        return { ok: true, data: null, source: pgEmptyBackend ?? 'firestore' };
      }
      if (res.status === 429) {
        markServerFirestoreQuotaBlocked();
        if (pgEmptyBackend) {
          return { ok: true, data: null, source: pgEmptyBackend };
        }
        const stale = getStaleMemory<T>(cacheKey);
        return {
          ok: Boolean(stale),
          data: stale,
          source: stale ? 'memory-cache' : 'none',
          quotaExceeded: true,
          error: 'Cota diária do Firestore temporariamente excedida.',
        };
      }
      if (!res.ok) {
        const txt = await res.text();
        const isQuota = txt.toLowerCase().includes('quota') || txt.toLowerCase().includes('resource_exhausted');
        if (isQuota) {
          markServerFirestoreQuotaBlocked();
        }
        if (pgEmptyBackend) {
          return { ok: true, data: null, source: pgEmptyBackend };
        }
        const stale = getStaleMemory<T>(cacheKey);
        return {
          ok: Boolean(stale),
          data: stale,
          source: stale ? 'memory-cache' : 'none',
          quotaExceeded: isQuota,
          error: txt.slice(0, 300),
        };
      }
      const json = await res.json();
      const decoded = fromFirestoreDocument(json) as T | null;
      resetServerFirestoreQuota();
      if (decoded) {
        setMemory(cacheKey, decoded);
        const sig = docDedupSignature(decoded);
        if (sig) lastConfirmedFirestoreDocJson.set(cacheKey, sig);
        if (tursoEmpty && typeof decoded === 'object') {
          void tursoWriteDoc(collectionName, docId, decoded as Record<string, any>);
        }
        if (pgEmptyBackend && typeof decoded === 'object') {
          void pgWriteDoc(collectionName, docId, decoded as Record<string, any>);
        }
        if (hasKvConfigured()) {
          void kvSetJson(cacheKey, decoded);
        }
      }
      return { ok: true, data: decoded, source: decoded ? 'firestore' : emptyPrimarySource ?? 'firestore' };
    } catch (err: any) {
      if (pgEmptyBackend) {
        return { ok: true, data: null, source: pgEmptyBackend };
      }
      const stale = getStaleMemory<T>(cacheKey);
      return {
        ok: Boolean(stale),
        data: stale,
        source: stale ? 'memory-cache' : 'none',
        error: err?.message || 'Erro de conexão com o Firestore.',
      };
    }
  })().finally(() => {
    inFlightReadPromises.delete(flightKey);
  });

  inFlightReadPromises.set(flightKey, job);
  return job;
}

export async function listCollectionWithCache<T = Record<string, any>>(
  collectionName: string,
  options?: { bypassMemory?: boolean; pageSize?: number }
): Promise<FirestoreReadResult<T[]>> {
  const cacheKey = `col:${collectionName}`;

  if (!options?.bypassMemory && !hasDurableKvStore()) {
    const mem = getFreshMemory<T[]>(cacheKey);
    if (mem) {
      return { ok: true, data: mem, source: 'memory-cache' };
    }
  }

  const pageSize = options?.pageSize || 200;
  const flightKey = `${cacheKey}:${pageSize}:${options?.bypassMemory ? '1' : '0'}`;
  const existingFlight = inFlightListPromises.get(flightKey);
  if (existingFlight) {
    return existingFlight as Promise<FirestoreReadResult<T[]>>;
  }

  const job = (async (): Promise<FirestoreReadResult<T[]>> => {
    let tursoEmpty = false;
    if (hasTursoConfigured()) {
      const tursoRes = await tursoListCollection<T>(collectionName);
      if (tursoRes.ok) {
        const docs = Array.isArray(tursoRes.data) ? tursoRes.data : [];
        if (docs.length > 0) {
          setMemory(cacheKey, docs);
          return { ok: true, data: docs, source: 'turso' };
        }
        const seededMarker = await tursoKvGetJson(collectionSeededKey(collectionName));
        if (seededMarker.ok && seededMarker.data) {
          setMemory(cacheKey, []);
          return { ok: true, data: [], source: 'turso' };
        }
        tursoEmpty = true;
      } else if (tursoRes.error) {
        console.warn('[dbSync] Turso list failed, falling back:', tursoRes.error);
      }
    }

    let pgEmptyBackend: 'supabase' | 'postgres' | null = null;
    if (hasSupabaseOrPostgresConfigured()) {
      const pgRes = await pgListCollection<T>(collectionName);
      if (pgRes.ok && pgRes.backend !== 'none') {
        const docs = Array.isArray(pgRes.data) ? pgRes.data : [];
        if (docs.length > 0) {
          setMemory(cacheKey, docs);
          if (tursoEmpty) {
            await runWithConcurrency(docs, 4, async (docData) => {
              const id = String((docData as Record<string, any>)?.id || (docData as Record<string, any>)?._docId || '');
              if (id) await tursoWriteDoc(collectionName, id, docData as Record<string, any>);
            });
            await tursoKvSetJson(collectionSeededKey(collectionName), { seededAt: Date.now() });
          }
          return { ok: true, data: docs, source: pgRes.backend };
        }
        const seededMarker = await pgKvGetJson(collectionSeededKey(collectionName));
        if (seededMarker.ok && seededMarker.data) {
          setMemory(cacheKey, []);
          return { ok: true, data: [], source: pgRes.backend };
        }
        pgEmptyBackend = pgRes.backend;
      } else if (!pgRes.ok && pgRes.error) {
        console.warn('[dbSync] Supabase/Postgres list failed, falling back:', pgRes.error);
      }
    }

    if (hasKvConfigured()) {
      const indexedIds = await kvGetSetMembers(`colids:${collectionName}`);
      if (indexedIds && indexedIds.length > 0) {
        const records = await runWithConcurrency(indexedIds, 8, async (id) =>
          readDocWithCache<T>(collectionName, id)
        );
        const cachedDocs = records
          .map((record) => record.data)
          .filter((record): record is T => Boolean(record) && !isKvTombstone(record));
        if (pgEmptyBackend && cachedDocs.length > 0) {
          await runWithConcurrency(cachedDocs, 4, async (docData) => {
            const id = String((docData as Record<string, any>)?.id || (docData as Record<string, any>)?._docId || '');
            if (id) await pgWriteDoc(collectionName, id, docData as Record<string, any>);
          });
          await pgKvSetJson(collectionSeededKey(collectionName), { seededAt: Date.now() });
        }
        setMemory(cacheKey, cachedDocs);
        return { ok: true, data: cachedDocs, source: 'vercel-kv' };
      }

      const kvData = await kvGetJson<unknown[]>(cacheKey);
      if (Array.isArray(kvData)) {
        if (kvData.length === 0) {
          const seeded = await kvGetJson(collectionSeededKey(collectionName));
          if (seeded) {
            setMemory(cacheKey, []);
            return { ok: true, data: [], source: 'vercel-kv' };
          }
        } else {
          let cachedDocs: T[];
          if (kvData.every((item) => typeof item === 'string')) {
            await kvAddSetMembers(`colids:${collectionName}`, kvData as string[]);
            const records = await runWithConcurrency(kvData as string[], 8, async (id) =>
              readDocWithCache<T>(collectionName, id)
            );
            cachedDocs = records
              .map((record) => record.data)
              .filter((record): record is T => Boolean(record) && !isKvTombstone(record));
          } else {
            cachedDocs = kvData.filter(
              (item): item is T =>
                Boolean(item) &&
                typeof item === 'object' &&
                !isKvTombstone(item) &&
                (item as Record<string, unknown>).__tjKvDeleted !== true
            );
            const legacyDocs = cachedDocs
              .map((item) => ({
                id: String((item as Record<string, any>)?.id || (item as Record<string, any>)?._docId || ''),
                data: item,
              }))
              .filter((item) => item.id);
            const ids = legacyDocs.map((item) => item.id);
            const docWrites = await runWithConcurrency(legacyDocs, 8, ({ id, data }) =>
              kvSetJson(`doc:${collectionName}:${id}`, data)
            );
            if (legacyDocs.length === cachedDocs.length && docWrites.every(Boolean)) {
              await kvAddSetMembers(`colids:${collectionName}`, ids);
            }
          }
          if (pgEmptyBackend && cachedDocs.length > 0) {
            await runWithConcurrency(cachedDocs, 4, async (docData) => {
              const id = String((docData as Record<string, any>)?.id || (docData as Record<string, any>)?._docId || '');
              if (id) await pgWriteDoc(collectionName, id, docData as Record<string, any>);
            });
            await pgKvSetJson(collectionSeededKey(collectionName), { seededAt: Date.now() });
          }
          setMemory(cacheKey, cachedDocs);
          return { ok: true, data: cachedDocs, source: 'vercel-kv' };
        }
      }
    }

    if (isServerFirestoreQuotaBlocked()) {
      if (pgEmptyBackend) {
        return { ok: true, data: [], source: pgEmptyBackend };
      }
      const stale = getStaleMemory<T[]>(cacheKey);
      return {
        ok: Boolean(stale),
        data: stale,
        source: stale ? 'memory-cache' : 'none',
        quotaExceeded: true,
        error: 'Cota diária do Firestore excedida.',
      };
    }

    const cfg = getFirebaseRestConfig();
    if (!cfg.projectId || !cfg.apiKey) {
      if (pgEmptyBackend) {
        return { ok: true, data: [], source: pgEmptyBackend };
      }
      const stale = getStaleMemory<T[]>(cacheKey);
      return {
        ok: Boolean(stale),
        data: stale,
        source: stale ? 'memory-cache' : 'none',
      };
    }

    try {
      const docs: T[] = [];
      const firestoreIdByDoc = new WeakMap<object, string>();
      let pageToken = '';
      for (let page = 0; page < 5; page++) {
        const pageParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
        const url = `${getFirestoreBaseUrl()}/${encodeURIComponent(
          collectionName
        )}?pageSize=${pageSize}${pageParam}&key=${encodeURIComponent(cfg.apiKey)}`;
        const res = await fetchWithTimeout(url, { cache: 'no-store' }, 8000);
        if (res.status === 429) {
          markServerFirestoreQuotaBlocked();
          if (pgEmptyBackend) {
            return { ok: true, data: [], source: pgEmptyBackend };
          }
          const stale = getStaleMemory<T[]>(cacheKey);
          return {
            ok: Boolean(stale),
            data: stale,
            source: stale ? 'memory-cache' : 'none',
            quotaExceeded: true,
            error: 'Cota diária do Firestore excedida.',
          };
        }
        if (!res.ok) {
          const txt = await res.text();
          const isQuota =
            txt.toLowerCase().includes('quota') ||
            txt.toLowerCase().includes('resource_exhausted');
          if (isQuota) {
            markServerFirestoreQuotaBlocked();
          }
          if (pgEmptyBackend) {
            return { ok: true, data: [], source: pgEmptyBackend };
          }
          const stale = getStaleMemory<T[]>(cacheKey);
          return {
            ok: Boolean(stale),
            data: stale,
            source: stale ? 'memory-cache' : 'none',
            quotaExceeded: isQuota,
            error: txt.slice(0, 300),
          };
        }
        const json = (await res.json()) as { documents?: any[]; nextPageToken?: string };
        if (Array.isArray(json?.documents)) {
          for (const d of json.documents) {
            const parsed = fromFirestoreDocument(d) as T | null;
            if (parsed) {
              docs.push(parsed);
              const parsedId =
                (parsed as Record<string, any>)?.id ||
                (typeof d?.name === 'string' ? d.name.split('/').pop() : '');
              if (parsedId) {
                if (typeof parsed === 'object') {
                  firestoreIdByDoc.set(parsed as object, String(parsedId));
                }
                const sig = docDedupSignature(parsed);
                if (sig) {
                  lastConfirmedFirestoreDocJson.set(`doc:${collectionName}:${parsedId}`, sig);
                }
              }
            }
          }
        }
        if (!json?.nextPageToken) break;
        pageToken = json.nextPageToken;
      }
      recordServerFirestoreOp('read', Math.max(1, docs.length));
      resetServerFirestoreQuota();
      setMemory(cacheKey, docs);
      if (tursoEmpty) {
        if (docs.length > 0) {
          await runWithConcurrency(docs, 4, async (docData) => {
            const id = String(
              (docData as Record<string, any>)?.id ||
                (docData as Record<string, any>)?._docId ||
                (typeof docData === 'object' && docData ? firestoreIdByDoc.get(docData as object) : '') ||
                ''
            );
            if (id) {
              await tursoWriteDoc(collectionName, id, docData as Record<string, any>);
            }
          });
        }
        await tursoKvSetJson(collectionSeededKey(collectionName), { seededAt: Date.now() });
      }
      if (pgEmptyBackend) {
        if (docs.length > 0) {
          await runWithConcurrency(docs, 4, async (docData) => {
            const id = String(
              (docData as Record<string, any>)?.id ||
                (docData as Record<string, any>)?._docId ||
                (typeof docData === 'object' && docData ? firestoreIdByDoc.get(docData as object) : '') ||
                ''
            );
            if (id) {
              await pgWriteDoc(collectionName, id, docData as Record<string, any>);
            }
          });
        }
        await pgKvSetJson(collectionSeededKey(collectionName), { seededAt: Date.now() });
      }
      if (hasKvConfigured()) {
        const docWrites = await runWithConcurrency(docs, 8, async (docData) => {
          const id =
            (docData as Record<string, any>)?.id ||
            (docData as Record<string, any>)?._docId ||
            (typeof docData === 'object' && docData ? firestoreIdByDoc.get(docData as object) : '');
          return id
            ? kvSetJson(`doc:${collectionName}:${String(id)}`, docData)
            : false;
        });
        if (docWrites.every(Boolean)) {
          const ids = docs
            .map((docData) =>
              String(
                (docData as Record<string, any>)?.id ||
                  (docData as Record<string, any>)?._docId ||
                  (typeof docData === 'object' && docData ? firestoreIdByDoc.get(docData as object) : '') ||
                  ''
              )
            )
            .filter(Boolean);
          await kvSetJson(cacheKey, ids);
          await kvAddSetMembers(`colids:${collectionName}`, ids);
          await kvSetJson(collectionSeededKey(collectionName), { seededAt: Date.now() });
        }
      }
      return { ok: true, data: docs, source: docs.length > 0 ? 'firestore' : pgEmptyBackend ?? 'firestore' };
    } catch (err: any) {
      if (pgEmptyBackend) {
        return { ok: true, data: [], source: pgEmptyBackend };
      }
      const stale = getStaleMemory<T[]>(cacheKey);
      return {
        ok: Boolean(stale),
        data: stale,
        source: stale ? 'memory-cache' : 'none',
        error: err?.message || 'Erro ao listar coleção.',
      };
    }
  })().finally(() => {
    inFlightListPromises.delete(flightKey);
  });

  inFlightListPromises.set(flightKey, job);
  return job;
}

async function getCollectionIdsForKv(
  collectionName: string
): Promise<{ ids: string[]; needsSeed: boolean } | null> {
  const indexKey = `colids:${collectionName}`;
  const indexedIds = await kvGetSetMembers(indexKey);
  if (indexedIds && indexedIds.length > 0) return { ids: indexedIds, needsSeed: false };

  const cachedIds = await kvGetJson<unknown[]>(`col:${collectionName}`);
  if (Array.isArray(cachedIds)) {
    return {
      ids: cachedIds
        .map((item) =>
          typeof item === 'string'
            ? item
            : String((item as Record<string, any>)?.id || (item as Record<string, any>)?._docId || '')
        )
        .filter(Boolean),
      needsSeed: true,
    };
  }

  const collection = await listCollectionWithCache<Record<string, any>>(collectionName);
  if (collection.source !== 'firestore' && collection.source !== 'vercel-kv') return null;
  return Array.isArray(collection.data)
    ? {
        ids: collection.data
          .map((item) => String(item?.id || item?._docId || ''))
          .filter(Boolean),
        needsSeed: true,
      }
    : null;
}

export interface FirestoreWriteResult {
  ok: boolean;
  firestoreSynced: boolean;
  kvSynced: boolean;
  tursoSynced?: boolean;
  postgresSynced?: boolean;
  supabaseSynced?: boolean;
  quotaExceeded?: boolean;
  error?: string;
}

export async function writeDocWithCache(
  collectionName: string,
  docId: string,
  data: Record<string, any>,
  options?: { skipFirestore?: boolean }
): Promise<FirestoreWriteResult> {
  const cacheKey = `doc:${collectionName}:${docId}`;
  negativeDocCache.delete(cacheKey);
  setMemory(cacheKey, data);

  // Update warm memory collection cache too if present
  if (
    collectionName === 'students' ||
    collectionName === 'pending_students' ||
    collectionName === 'exercise_library' ||
    collectionName === 'workout_templates'
  ) {
    const colKey = `col:${collectionName}`;
    const staleCol = getStaleMemory<Record<string, any>[]>(colKey);
    if (Array.isArray(staleCol)) {
      const idx = staleCol.findIndex((s) => (s?.id || s?._docId) === docId);
      const nextList =
        idx >= 0 ? staleCol.map((s, i) => (i === idx ? data : s)) : [...staleCol, data];
      setMemory(colKey, nextList);
    }
  }

  if (hasTursoConfigured()) {
    const tursoRes = await tursoWriteDoc(collectionName, docId, data);
    if (tursoRes.ok) {
      void tursoKvDelete(deletedMarkerKey(collectionName, docId));
      if (isKvBackedCollection(collectionName)) {
        void tursoKvSetJson(collectionSeededKey(collectionName), { seededAt: Date.now() });
      }
      return {
        ok: true,
        firestoreSynced: false,
        kvSynced: true,
        tursoSynced: true,
      };
    }
    console.warn('[dbSync] Turso write failed, falling back:', tursoRes.error);
  }

  if (hasSupabaseOrPostgresConfigured()) {
    const pgRes = await pgWriteDoc(collectionName, docId, data);
    if (pgRes.ok && pgRes.backend !== 'none') {
      void pgKvDelete(deletedMarkerKey(collectionName, docId));
      if (isKvBackedCollection(collectionName)) {
        void pgKvSetJson(collectionSeededKey(collectionName), { seededAt: Date.now() });
      }
      return {
        ok: true,
        firestoreSynced: false,
        kvSynced: true,
        postgresSynced: true,
        supabaseSynced: pgRes.backend === 'supabase',
      };
    }
    console.warn('[dbSync] Supabase/Postgres write failed, falling back:', pgRes.error);
  }

  let kvSynced = false;
  if (hasKvConfigured()) {
    kvSynced = await kvSetJson(cacheKey, data);
    if (
      collectionName === 'students' ||
      collectionName === 'pending_students' ||
      collectionName === 'exercise_library' ||
      collectionName === 'workout_templates'
    ) {
      const colKey = `col:${collectionName}`;
      const collectionIndex = await getCollectionIdsForKv(collectionName);
      if (collectionIndex) {
        const ids = Array.from(new Set([...collectionIndex.ids, docId]));
        const indexSeeded = collectionIndex.needsSeed
          ? await kvAddSetMembers(`colids:${collectionName}`, collectionIndex.ids)
          : true;
        const indexSynced = await kvAddSetMembers(`colids:${collectionName}`, [docId]);
        const collectionSynced = await kvSetJson(colKey, ids);
        kvSynced = indexSeeded && indexSynced && collectionSynced && kvSynced;
      } else {
        kvSynced = false;
      }
    }
    if (kvSynced && isKvBackedCollection(collectionName)) {
      void kvSetJson(collectionSeededKey(collectionName), { seededAt: Date.now() });
    }
  }

  if (options?.skipFirestore) {
    return {
      ok: kvSynced,
      firestoreSynced: false,
      kvSynced,
    };
  }

  if (kvSynced && hasKvConfigured() && isKvBackedCollection(collectionName)) {
    return { ok: true, firestoreSynced: false, kvSynced: true };
  }

  const incomingSig = docDedupSignature(data);

  if (isServerFirestoreQuotaBlocked()) {
    return {
      ok: kvSynced,
      firestoreSynced: false,
      kvSynced,
      quotaExceeded: true,
      error: 'Cota diária do Firestore excedida.',
    };
  }

  const cfg = getFirebaseRestConfig();
  if (!cfg.projectId || !cfg.apiKey) {
    return {
      ok: kvSynced,
      firestoreSynced: false,
      kvSynced,
      error: 'Configuração do Firestore ausente.',
    };
  }

  if (!isValidFirestoreSegment(collectionName) || !isValidFirestoreSegment(docId)) {
    return {
      ok: kvSynced,
      firestoreSynced: false,
      kvSynced,
      error: 'ID de coleção ou documento inválido para o Firestore.',
    };
  }

  const url = `${getFirestoreBaseUrl()}/${encodeURIComponent(collectionName.trim())}/${encodeURIComponent(
    docId.trim()
  )}?key=${encodeURIComponent(cfg.apiKey)}`;

  try {
    recordServerFirestoreOp('write', 1);
    const body = JSON.stringify(toFirestoreDocumentFields(data));
    const res = await fetchWithTimeout(
      url,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body,
      },
      10_000
    );
    if (res.status === 429) {
      markServerFirestoreQuotaBlocked();
      return {
        ok: kvSynced,
        firestoreSynced: false,
        kvSynced,
        quotaExceeded: true,
        error: 'Cota diária do Firestore excedida.',
      };
    }
    if (!res.ok) {
      const txt = await res.text();
      const lower = txt.toLowerCase();
      const isQuota = lower.includes('quota') || lower.includes('resource_exhausted');
      if (isQuota) {
        markServerFirestoreQuotaBlocked();
      }
      const friendlyError =
        res.status === 404
          ? `Documento ou banco Firestore não encontrado (HTTP 404 · db: ${cfg.firestoreDatabaseId}).`
          : txt.slice(0, 300);
      return {
        ok: kvSynced,
        firestoreSynced: false,
        kvSynced,
        quotaExceeded: isQuota,
        error: friendlyError,
      };
    }
    resetServerFirestoreQuota();
    if (incomingSig) {
      lastConfirmedFirestoreDocJson.set(cacheKey, incomingSig);
    }
    return {
      ok: true,
      firestoreSynced: true,
      kvSynced,
    };
  } catch (err: any) {
    return {
      ok: kvSynced,
      firestoreSynced: false,
      kvSynced,
      error: err?.message || 'Erro de rede ao gravar no Firestore.',
    };
  }
}

export async function deleteDocWithCache(
  collectionName: string,
  docId: string,
  options?: { skipFirestore?: boolean }
): Promise<FirestoreWriteResult> {
  const cacheKey = `doc:${collectionName}:${docId}`;

  memoryCache.delete(cacheKey);
  lastConfirmedFirestoreDocJson.delete(cacheKey);

  if (
    collectionName === 'students' ||
    collectionName === 'pending_students' ||
    collectionName === 'exercise_library' ||
    collectionName === 'workout_templates'
  ) {
    const colKey = `col:${collectionName}`;
    const staleCol = getStaleMemory<Record<string, any>[]>(colKey);
    if (Array.isArray(staleCol)) {
      setMemory(
        colKey,
        staleCol.filter((s) => (s?.id || s?._docId) !== docId)
      );
    }
  }

  if (hasTursoConfigured()) {
    const tursoRes = await tursoDeleteDoc(collectionName, docId);
    if (tursoRes.ok) {
      await tursoKvSetJson(deletedMarkerKey(collectionName, docId), { deletedAt: Date.now() });
      return {
        ok: true,
        firestoreSynced: false,
        kvSynced: true,
        tursoSynced: true,
      };
    }
    console.warn('[dbSync] Turso delete failed, falling back:', tursoRes.error);
  }

  if (hasSupabaseOrPostgresConfigured()) {
    const pgRes = await pgDeleteDoc(collectionName, docId);
    if (pgRes.ok && pgRes.backend !== 'none') {
      await pgKvSetJson(deletedMarkerKey(collectionName, docId), { deletedAt: Date.now() });
      return {
        ok: true,
        firestoreSynced: false,
        kvSynced: true,
        postgresSynced: true,
        supabaseSynced: pgRes.backend === 'supabase',
      };
    }
    console.warn('[dbSync] Supabase/Postgres delete failed, falling back:', pgRes.error);
  }

  let kvSynced = false;
  if (hasKvConfigured()) {
    if (
      collectionName === 'students' ||
      collectionName === 'pending_students' ||
      collectionName === 'exercise_library' ||
      collectionName === 'workout_templates'
    ) {
      const colKey = `col:${collectionName}`;
      const collectionIndex = await getCollectionIdsForKv(collectionName);
      if (collectionIndex) {
        const ids = collectionIndex.ids.filter((id) => id !== docId);
        kvSynced = await kvSetJson(cacheKey, { __tjKvDeleted: true });
        const indexSeeded = collectionIndex.needsSeed
          ? await kvAddSetMembers(`colids:${collectionName}`, collectionIndex.ids)
          : true;
        const indexUpdated = await kvRemoveSetMember(`colids:${collectionName}`, docId);
        const collectionSynced = await kvSetJson(colKey, ids);
        kvSynced = indexSeeded && indexUpdated && collectionSynced && kvSynced;
      }
    } else {
      kvSynced = await kvSetJson(cacheKey, { __tjKvDeleted: true });
    }
  }

  if (options?.skipFirestore) {
    return {
      ok: kvSynced,
      firestoreSynced: false,
      kvSynced,
    };
  }

  if (kvSynced && hasKvConfigured() && isKvBackedCollection(collectionName)) {
    return { ok: true, firestoreSynced: false, kvSynced: true };
  }

  if (isServerFirestoreQuotaBlocked()) {
    return {
      ok: kvSynced,
      firestoreSynced: false,
      kvSynced,
      quotaExceeded: true,
      error: 'Cota diária do Firestore excedida.',
    };
  }

  const cfg = getFirebaseRestConfig();
  if (!cfg.projectId || !cfg.apiKey) {
    return {
      ok: kvSynced,
      firestoreSynced: false,
      kvSynced,
      error: 'Configuração do Firestore ausente.',
    };
  }

  if (!isValidFirestoreSegment(collectionName) || !isValidFirestoreSegment(docId)) {
    return {
      ok: kvSynced,
      firestoreSynced: false,
      kvSynced,
      error: 'ID de coleção ou documento inválido para exclusão no Firestore.',
    };
  }

  const url = `${getFirestoreBaseUrl()}/${encodeURIComponent(collectionName.trim())}/${encodeURIComponent(
    docId.trim()
  )}?key=${encodeURIComponent(cfg.apiKey)}`;

  try {
    recordServerFirestoreOp('delete', 1);
    const res = await fetchWithTimeout(url, { method: 'DELETE' }, 8000);
    if (res.status === 404) {
      return { ok: true, firestoreSynced: true, kvSynced };
    }
    if (res.status === 429) {
      markServerFirestoreQuotaBlocked();
      return {
        ok: kvSynced,
        firestoreSynced: false,
        kvSynced,
        quotaExceeded: true,
        error: 'Cota diária do Firestore excedida.',
      };
    }
    if (!res.ok) {
      const txt = await res.text();
      return {
        ok: kvSynced,
        firestoreSynced: false,
        kvSynced,
        error: txt.slice(0, 300),
      };
    }
    return { ok: true, firestoreSynced: true, kvSynced };
  } catch (err: any) {
    return {
      ok: kvSynced,
      firestoreSynced: false,
      kvSynced,
      error: err?.message || 'Erro de rede ao excluir no Firestore.',
    };
  }
}

export async function readJsonBody(req: ApiRequest): Promise<any> {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return await new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf-8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

export function sendJson(res: ApiResponse, statusCode: number, payload: unknown) {
  if (res.writableEnded) return;
  res.statusCode = statusCode;
  if (!res.headersSent) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  }
  res.end(JSON.stringify(payload));
}

export function handlePreflight(req: ApiRequest, res: ApiResponse): boolean {
  if (req.method === 'OPTIONS') {
    if (!res.headersSent) {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, x-actor-role, x-student-id'
      );
      res.setHeader('Cache-Control', 'no-store');
    }
    res.statusCode = 204;
    res.end();
    return true;
  }
  return false;
}

export async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const workersCount = Math.max(1, Math.min(limit, items.length));
  await Promise.all(
    Array.from({ length: workersCount }, async () => {
      while (cursor < items.length) {
        const index = cursor;
        cursor += 1;
        results[index] = await worker(items[index]);
      }
    })
  );
  return results;
}

export function getQueryParam(req: ApiRequest, key: string): string {
  if (req.query && req.query[key] !== undefined) {
    const v = req.query[key];
    return Array.isArray(v) ? String(v[0] || '') : String(v || '');
  }
  try {
    const url = new URL(req.url || '', 'http://localhost');
    return url.searchParams.get(key) || '';
  } catch {
    return '';
  }
}
