import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { createClient, type Client } from '@libsql/client/web';

export interface TursoConfig {
  url: string;
  authToken: string;
}

export interface TursoOpResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
}

export interface TursoHealthStatus {
  configured: boolean;
  reachable: boolean;
  error?: string;
}

let envFilesAttempted = false;

function ensureLocalEnvLoaded(): void {
  if (envFilesAttempted) return;
  envFilesAttempted = true;
  try {
    const cwd = process.cwd();
    const candidates = [
      path.resolve(cwd, '.env.local'),
      path.resolve(cwd, '.env.development.local'),
      path.resolve(cwd, '.env'),
    ];
    for (const filePath of candidates) {
      if (fs.existsSync(filePath)) {
        dotenv.config({ path: filePath, override: false });
      }
    }
  } catch {
    // Serverless environments inject env vars directly
  }
}

function cleanEnvValue(raw: unknown): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (
    val.includes('REPLACE_WITH') ||
    val.includes('REPLACE_ME') ||
    val.includes('CHANGEME') ||
    val.startsWith('MY_')
  ) {
    return '';
  }
  return val;
}

export function normalizeTursoUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim().replace(/\/$/, '');
  if (!trimmed) return '';
  if (trimmed.startsWith('libsql://')) {
    return `https://${trimmed.slice('libsql://'.length)}`;
  }
  return trimmed;
}

export function getTursoConfig(override?: Partial<TursoConfig>): TursoConfig {
  ensureLocalEnvLoaded();
  let rawUrl = override?.url ?? process.env.TURSO_DATABASE_URL ?? process.env.LIBSQL_URL ?? '';
  let rawToken =
    override?.authToken ?? process.env.TURSO_AUTH_TOKEN ?? process.env.LIBSQL_AUTH_TOKEN ?? '';

  if (!cleanEnvValue(rawUrl) || !cleanEnvValue(rawToken)) {
    const entries = Object.entries(process.env);
    const prefixed = entries
      .filter(([key, val]) => key.endsWith('_TURSO_DATABASE_URL') && Boolean(cleanEnvValue(val)))
      .map(([urlKey, urlVal]) => {
        const prefix = urlKey.slice(0, -'_TURSO_DATABASE_URL'.length);
        const tokenVal = process.env[`${prefix}_TURSO_AUTH_TOKEN`] || '';
        return cleanEnvValue(tokenVal)
          ? { prefix, url: cleanEnvValue(urlVal), authToken: cleanEnvValue(tokenVal) }
          : null;
      })
      .filter((item): item is { prefix: string; url: string; authToken: string } => Boolean(item));

    if (prefixed.length > 0) {
      const preferred =
        prefixed.find((p) => p.prefix.toUpperCase().includes('JOHNCONSULTORIAS')) || prefixed[0];
      rawUrl = preferred.url;
      rawToken = preferred.authToken;
    }
  }

  return {
    url: normalizeTursoUrl(cleanEnvValue(rawUrl)),
    authToken: cleanEnvValue(rawToken),
  };
}

export function hasTursoConfigured(override?: Partial<TursoConfig>): boolean {
  const cfg = getTursoConfig(override);
  return Boolean(cfg.url && cfg.authToken);
}

let cachedClient: { cacheKey: string; client: Client } | null = null;
const schemaInitializedKeys = new Set<string>();
const schemaInitInFlight = new Map<string, Promise<boolean>>();

export function getTursoClient(override?: Partial<TursoConfig>): Client | null {
  const cfg = getTursoConfig(override);
  if (!cfg.url || !cfg.authToken) return null;
  const cacheKey = `${cfg.url}|${cfg.authToken}`;
  if (cachedClient && cachedClient.cacheKey === cacheKey) {
    return cachedClient.client;
  }
  try {
    const client = createClient({
      url: cfg.url,
      authToken: cfg.authToken,
    });
    cachedClient = { cacheKey, client };
    return client;
  } catch (err) {
    console.warn('[tursoStorage] Failed to create Turso client:', err);
    return null;
  }
}

const TURSO_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS app_documents (
    collection TEXT NOT NULL,
    doc_id TEXT NOT NULL,
    data TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (collection, doc_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_app_documents_collection_updated
    ON app_documents (collection, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS app_kv (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
];

export async function ensureTursoSchema(override?: Partial<TursoConfig>): Promise<boolean> {
  const cfg = getTursoConfig(override);
  const client = getTursoClient(override);
  if (!cfg.url || !cfg.authToken || !client) return false;
  const cacheKey = `${cfg.url}|${cfg.authToken}`;
  if (schemaInitializedKeys.has(cacheKey)) return true;

  const existing = schemaInitInFlight.get(cacheKey);
  if (existing) return existing;

  const job = (async () => {
    try {
      for (const sql of TURSO_SCHEMA_STATEMENTS) {
        await client.execute(sql);
      }
      schemaInitializedKeys.add(cacheKey);
      return true;
    } catch (err) {
      console.warn('[tursoStorage] Failed to initialize Turso schema:', err);
      return false;
    } finally {
      schemaInitInFlight.delete(cacheKey);
    }
  })();

  schemaInitInFlight.set(cacheKey, job);
  return job;
}

export async function tursoReadDoc<T = Record<string, any>>(
  collectionName: string,
  docId: string,
  override?: Partial<TursoConfig>
): Promise<TursoOpResult<T | null>> {
  const client = getTursoClient(override);
  if (!client) {
    return { ok: false, data: null, error: 'Turso não configurado.' };
  }
  try {
    await ensureTursoSchema(override);
    const rs = await client.execute({
      sql: 'SELECT data FROM app_documents WHERE collection = ? AND doc_id = ? LIMIT 1',
      args: [collectionName, docId],
    });
    const raw = rs.rows?.[0]?.data;
    if (typeof raw !== 'string') {
      return { ok: true, data: null };
    }
    return { ok: true, data: JSON.parse(raw) as T };
  } catch (err: any) {
    return {
      ok: false,
      data: null,
      error: err?.message || 'Erro ao ler documento no Turso.',
    };
  }
}

export async function tursoListCollection<T = Record<string, any>>(
  collectionName: string,
  override?: Partial<TursoConfig>
): Promise<TursoOpResult<T[]>> {
  const client = getTursoClient(override);
  if (!client) {
    return { ok: false, data: [], error: 'Turso não configurado.' };
  }
  try {
    await ensureTursoSchema(override);
    const rs = await client.execute({
      sql: 'SELECT data FROM app_documents WHERE collection = ? ORDER BY updated_at DESC',
      args: [collectionName],
    });
    const docs: T[] = [];
    for (const row of rs.rows || []) {
      const raw = row?.data;
      if (typeof raw === 'string' && raw) {
        try {
          docs.push(JSON.parse(raw) as T);
        } catch {}
      }
    }
    return { ok: true, data: docs };
  } catch (err: any) {
    return {
      ok: false,
      data: [],
      error: err?.message || 'Erro ao listar coleção no Turso.',
    };
  }
}

export async function tursoWriteDoc(
  collectionName: string,
  docId: string,
  data: Record<string, any>,
  override?: Partial<TursoConfig>
): Promise<TursoOpResult> {
  const client = getTursoClient(override);
  if (!client) {
    return { ok: false, error: 'Turso não configurado.' };
  }
  try {
    await ensureTursoSchema(override);
    await client.execute({
      sql: `INSERT INTO app_documents (collection, doc_id, data, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT (collection, doc_id)
            DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
      args: [collectionName, docId, JSON.stringify(data), new Date().toISOString()],
    });
    return { ok: true };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Erro ao gravar documento no Turso.',
    };
  }
}

export async function tursoDeleteDoc(
  collectionName: string,
  docId: string,
  override?: Partial<TursoConfig>
): Promise<TursoOpResult> {
  const client = getTursoClient(override);
  if (!client) {
    return { ok: false, error: 'Turso não configurado.' };
  }
  try {
    await ensureTursoSchema(override);
    await client.execute({
      sql: 'DELETE FROM app_documents WHERE collection = ? AND doc_id = ?',
      args: [collectionName, docId],
    });
    return { ok: true };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Erro ao excluir documento no Turso.',
    };
  }
}

export async function tursoKvGetJson<T = any>(
  key: string,
  override?: Partial<TursoConfig>
): Promise<TursoOpResult<T | null>> {
  const client = getTursoClient(override);
  if (!client) {
    return { ok: false, data: null, error: 'Turso não configurado.' };
  }
  try {
    await ensureTursoSchema(override);
    const rs = await client.execute({
      sql: 'SELECT value FROM app_kv WHERE key = ? LIMIT 1',
      args: [key],
    });
    const raw = rs.rows?.[0]?.value;
    if (typeof raw !== 'string') {
      return { ok: true, data: null };
    }
    return { ok: true, data: JSON.parse(raw) as T };
  } catch (err: any) {
    return {
      ok: false,
      data: null,
      error: err?.message || 'Erro ao ler chave KV no Turso.',
    };
  }
}

export async function tursoKvSetJson(
  key: string,
  value: unknown,
  override?: Partial<TursoConfig>
): Promise<TursoOpResult> {
  const client = getTursoClient(override);
  if (!client) {
    return { ok: false, error: 'Turso não configurado.' };
  }
  try {
    await ensureTursoSchema(override);
    const normalizedValue = value === undefined ? null : value;
    await client.execute({
      sql: `INSERT INTO app_kv (key, value, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT (key)
            DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      args: [key, JSON.stringify(normalizedValue), new Date().toISOString()],
    });
    return { ok: true };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Erro ao gravar chave KV no Turso.',
    };
  }
}

export async function tursoKvDelete(
  key: string,
  override?: Partial<TursoConfig>
): Promise<TursoOpResult> {
  const client = getTursoClient(override);
  if (!client) {
    return { ok: false, error: 'Turso não configurado.' };
  }
  try {
    await ensureTursoSchema(override);
    await client.execute({
      sql: 'DELETE FROM app_kv WHERE key = ?',
      args: [key],
    });
    return { ok: true };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Erro ao excluir chave KV no Turso.',
    };
  }
}

export async function checkTursoHealth(
  override?: Partial<TursoConfig>
): Promise<TursoHealthStatus> {
  if (!hasTursoConfigured(override)) {
    return { configured: false, reachable: false };
  }
  const client = getTursoClient(override);
  if (!client) {
    return { configured: true, reachable: false, error: 'Cliente Turso inválido.' };
  }
  try {
    const initialized = await ensureTursoSchema(override);
    if (!initialized) {
      return {
        configured: true,
        reachable: false,
        error: 'Não foi possível inicializar as tabelas no Turso.',
      };
    }
    await client.execute('SELECT 1');
    return { configured: true, reachable: true };
  } catch (err: any) {
    return {
      configured: true,
      reachable: false,
      error: err?.message || 'Erro ao conectar ao Turso.',
    };
  }
}
