import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { Pool } from 'pg';
import { withSupabase } from '@supabase/server';
import { createAdminClient } from '@supabase/server/core';

export { withSupabase };

export type PrimaryStorageBackend = 'supabase' | 'postgres';

export interface SupabaseConfig {
  url: string;
  publishableKey: string;
  secretKey: string;
  jwksUrl: string;
}

export interface StorageOpResult<T = void> {
  ok: boolean;
  data?: T;
  backend: PrimaryStorageBackend | 'none';
  error?: string;
}

export interface SupabaseHealthStatus {
  configured: boolean;
  supabaseApiConfigured: boolean;
  postgresConfigured: boolean;
  reachable: boolean;
  backend: PrimaryStorageBackend | 'none';
  error?: string;
}

let envFilesAttempted = false;

function ensureLocalEnvLoaded(): void {
  if (envFilesAttempted) return;
  envFilesAttempted = true;
  try {
    const cwd = process.cwd();
    const candidates = [path.resolve(cwd, '.env.local'), path.resolve(cwd, '.env')];
    for (const filePath of candidates) {
      if (fs.existsSync(filePath)) {
        dotenv.config({ path: filePath, override: false });
      }
    }
  } catch {
    // Serverless or restricted FS environments inject env vars directly
  }
}

function cleanEnvValue(raw: unknown): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (
    val.includes('•') ||
    val.includes('[YOUR-DATABASE-PASSWORD]') ||
    val.includes('YOUR-DATABASE-PASSWORD') ||
    val.includes('REPLACE_WITH') ||
    val.includes('REPLACE_ME') ||
    val.includes('CHANGEME') ||
    val.startsWith('MY_')
  ) {
    return '';
  }
  return val;
}

export function getSupabaseConfig(): SupabaseConfig {
  ensureLocalEnvLoaded();
  const url = cleanEnvValue(process.env.SUPABASE_URL).replace(/\/$/, '');
  const publishableKey = cleanEnvValue(
    process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  );
  const secretKey = cleanEnvValue(
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  );
  const explicitJwks = cleanEnvValue(process.env.SUPABASE_JWKS_URL);
  const jwksUrl = explicitJwks || (url ? `${url}/auth/v1/.well-known/jwks.json` : '');
  return {
    url,
    publishableKey,
    secretKey,
    jwksUrl,
  };
}

export function getPostgresConnectionString(): string {
  ensureLocalEnvLoaded();
  const candidates = [
    process.env.DATABASE_URL_POOLED,
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.SUPABASE_DB_URL,
    process.env.POSTGRES_PRISMA_URL,
  ];
  for (const raw of candidates) {
    const cleaned = cleanEnvValue(raw);
    if (cleaned) return cleaned;
  }
  return '';
}

export function hasSupabaseApiConfigured(): boolean {
  const cfg = getSupabaseConfig();
  return Boolean(cfg.url && cfg.secretKey);
}

export function hasPostgresConfigured(): boolean {
  return Boolean(getPostgresConnectionString());
}

export function hasSupabaseOrPostgresConfigured(): boolean {
  return hasSupabaseApiConfigured() || hasPostgresConfigured();
}

export function getActivePrimaryBackend(): PrimaryStorageBackend | null {
  if (hasSupabaseApiConfigured()) return 'supabase';
  if (hasPostgresConfigured()) return 'postgres';
  return null;
}

type AdminClient = ReturnType<typeof createAdminClient<any>>;

let cachedAdminClient: { cacheKey: string; client: AdminClient } | null = null;

export function getSupabaseAdminClient(): AdminClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.secretKey) return null;
  const cacheKey = `${cfg.url}|${cfg.secretKey}|${cfg.publishableKey}`;
  if (cachedAdminClient && cachedAdminClient.cacheKey === cacheKey) {
    return cachedAdminClient.client;
  }
  try {
    const client = createAdminClient<any>({
      env: {
        url: cfg.url,
        secretKeys: { default: cfg.secretKey },
        ...(cfg.publishableKey ? { publishableKeys: { default: cfg.publishableKey } } : {}),
      },
    });
    cachedAdminClient = { cacheKey, client };
    return client;
  } catch (err) {
    console.warn('[supabaseStorage] Failed to create Supabase admin client:', err);
    return null;
  }
}

let cachedPool: { connectionString: string; pool: Pool } | null = null;
let schemaInitPromise: { connectionString: string; promise: Promise<void> } | null = null;

function shouldUseRemoteSsl(connectionString: string): boolean {
  const lower = connectionString.toLowerCase();
  if (lower.includes('sslmode=disable') || String(process.env.PGSSLMODE || '').toLowerCase() === 'disable') {
    return false;
  }
  if (lower.includes('supabase.co') || lower.includes('supabase.com') || lower.includes('pooler.supabase.com')) {
    return true;
  }
  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    return host !== 'localhost' && host !== '127.0.0.1' && host !== '::1';
  } catch {
    return true;
  }
}

function getPgPool(): Pool | null {
  const connectionString = getPostgresConnectionString();
  if (!connectionString) return null;
  if (cachedPool && cachedPool.connectionString === connectionString) {
    return cachedPool.pool;
  }
  if (cachedPool) {
    void cachedPool.pool.end().catch(() => {});
    cachedPool = null;
    schemaInitPromise = null;
  }
  const pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 15_000,
    connectionTimeoutMillis: 8_000,
    ...(shouldUseRemoteSsl(connectionString) ? { ssl: { rejectUnauthorized: false } } : {}),
  });
  pool.on('error', (err) => {
    console.warn('[supabaseStorage] Postgres idle pool error:', err?.message || err);
  });
  cachedPool = { connectionString, pool };
  return pool;
}

const SCHEMA_STATEMENTS = [
  `create table if not exists public.app_documents (
    collection text not null,
    doc_id text not null,
    data jsonb not null,
    updated_at timestamptz not null default now(),
    primary key (collection, doc_id)
  );`,
  `create index if not exists idx_app_documents_collection_updated
    on public.app_documents (collection, updated_at desc);`,
  `create table if not exists public.app_kv (
    key text primary key,
    value jsonb not null,
    updated_at timestamptz not null default now()
  );`,
  `alter table public.app_documents enable row level security;`,
  `alter table public.app_kv enable row level security;`,
];

export async function ensurePostgresSchema(): Promise<boolean> {
  const connectionString = getPostgresConnectionString();
  const pool = getPgPool();
  if (!connectionString || !pool) return false;

  if (!schemaInitPromise || schemaInitPromise.connectionString !== connectionString) {
    const promise = (async () => {
      for (const sql of SCHEMA_STATEMENTS) {
        await pool.query(sql);
      }
    })().catch((err) => {
      if (schemaInitPromise?.connectionString === connectionString) {
        schemaInitPromise = null;
      }
      throw err;
    });
    schemaInitPromise = { connectionString, promise };
  }

  try {
    await schemaInitPromise.promise;
    return true;
  } catch (err) {
    console.warn('[supabaseStorage] Failed to initialize PostgreSQL schema:', err);
    return false;
  }
}

function isMissingTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

async function runSupabaseWithSchemaRetry<T>(
  operation: (client: AdminClient) => Promise<{ data: T | null; error: { code?: string; message?: string } | null }>
): Promise<{ data: T | null; error: string | null }> {
  const client = getSupabaseAdminClient();
  if (!client) {
    return { data: null, error: 'Supabase admin client não configurado.' };
  }
  try {
    let result = await operation(client);
    if (result.error && isMissingTableError(result.error) && hasPostgresConfigured()) {
      const initialized = await ensurePostgresSchema();
      if (initialized) {
        result = await operation(client);
      }
    }
    if (result.error) {
      return { data: null, error: result.error.message || String(result.error.code || 'Supabase error') };
    }
    return { data: result.data, error: null };
  } catch (err: any) {
    return { data: null, error: err?.message || 'Erro de comunicação com o Supabase.' };
  }
}

export async function pgReadDoc<T = Record<string, any>>(
  collectionName: string,
  docId: string
): Promise<StorageOpResult<T | null>> {
  let supabaseError: string | undefined;

  if (hasSupabaseApiConfigured()) {
    const res = await runSupabaseWithSchemaRetry<{ data: T } | null>(async (client) => {
      const { data, error } = await client
        .from('app_documents')
        .select('data')
        .eq('collection', collectionName)
        .eq('doc_id', docId)
        .maybeSingle();
      return { data: (data as { data: T } | null) ?? null, error };
    });
    if (!res.error) {
      return {
        ok: true,
        data: (res.data?.data ?? null) as T | null,
        backend: 'supabase',
      };
    }
    supabaseError = res.error;
  }

  if (hasPostgresConfigured()) {
    const pool = getPgPool();
    if (pool) {
      try {
        await ensurePostgresSchema();
        const { rows } = await pool.query<{ data: T }>(
          'SELECT data FROM public.app_documents WHERE collection = $1 AND doc_id = $2',
          [collectionName, docId]
        );
        return {
          ok: true,
          data: (rows[0]?.data ?? null) as T | null,
          backend: 'postgres',
        };
      } catch (err: any) {
        return {
          ok: false,
          data: null,
          backend: 'postgres',
          error: err?.message || supabaseError || 'Erro ao ler documento no PostgreSQL.',
        };
      }
    }
  }

  return {
    ok: false,
    data: null,
    backend: 'none',
    error: supabaseError || 'Supabase/PostgreSQL não configurado.',
  };
}

export async function pgListCollection<T = Record<string, any>>(
  collectionName: string
): Promise<StorageOpResult<T[]>> {
  let supabaseError: string | undefined;

  if (hasSupabaseApiConfigured()) {
    const PAGE_SIZE = 1000;
    const collected: T[] = [];
    let failed = false;

    for (let from = 0; from < 50_000; from += PAGE_SIZE) {
      const res = await runSupabaseWithSchemaRetry<Array<{ data: T }>>(async (client) => {
        const { data, error } = await client
          .from('app_documents')
          .select('data')
          .eq('collection', collectionName)
          .order('updated_at', { ascending: false })
          .range(from, from + PAGE_SIZE - 1);
        return { data: (data as Array<{ data: T }> | null) ?? [], error };
      });

      if (res.error) {
        supabaseError = res.error;
        failed = true;
        break;
      }

      const pageRows = res.data || [];
      for (const row of pageRows) {
        if (row && row.data !== undefined && row.data !== null) {
          collected.push(row.data);
        }
      }
      if (pageRows.length < PAGE_SIZE) {
        break;
      }
    }

    if (!failed) {
      return {
        ok: true,
        data: collected,
        backend: 'supabase',
      };
    }
  }

  if (hasPostgresConfigured()) {
    const pool = getPgPool();
    if (pool) {
      try {
        await ensurePostgresSchema();
        const { rows } = await pool.query<{ data: T }>(
          'SELECT data FROM public.app_documents WHERE collection = $1 ORDER BY updated_at DESC',
          [collectionName]
        );
        return {
          ok: true,
          data: rows.map((row) => row.data),
          backend: 'postgres',
        };
      } catch (err: any) {
        return {
          ok: false,
          data: [],
          backend: 'postgres',
          error: err?.message || supabaseError || 'Erro ao listar coleção no PostgreSQL.',
        };
      }
    }
  }

  return {
    ok: false,
    data: [],
    backend: 'none',
    error: supabaseError || 'Supabase/PostgreSQL não configurado.',
  };
}

export async function pgWriteDoc(
  collectionName: string,
  docId: string,
  data: Record<string, any>
): Promise<StorageOpResult> {
  let supabaseError: string | undefined;

  if (hasSupabaseApiConfigured()) {
    const res = await runSupabaseWithSchemaRetry<null>(async (client) => {
      const { error } = await client.from('app_documents').upsert(
        {
          collection: collectionName,
          doc_id: docId,
          data,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'collection,doc_id' }
      );
      return { data: null, error };
    });
    if (!res.error) {
      return { ok: true, backend: 'supabase' };
    }
    supabaseError = res.error;
  }

  if (hasPostgresConfigured()) {
    const pool = getPgPool();
    if (pool) {
      try {
        await ensurePostgresSchema();
        await pool.query(
          `INSERT INTO public.app_documents (collection, doc_id, data, updated_at)
           VALUES ($1, $2, $3::jsonb, NOW())
           ON CONFLICT (collection, doc_id)
           DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
          [collectionName, docId, JSON.stringify(data)]
        );
        return { ok: true, backend: 'postgres' };
      } catch (err: any) {
        return {
          ok: false,
          backend: 'postgres',
          error: err?.message || supabaseError || 'Erro ao gravar documento no PostgreSQL.',
        };
      }
    }
  }

  return {
    ok: false,
    backend: 'none',
    error: supabaseError || 'Supabase/PostgreSQL não configurado.',
  };
}

export async function pgDeleteDoc(
  collectionName: string,
  docId: string
): Promise<StorageOpResult> {
  let supabaseError: string | undefined;

  if (hasSupabaseApiConfigured()) {
    const res = await runSupabaseWithSchemaRetry<null>(async (client) => {
      const { error } = await client
        .from('app_documents')
        .delete()
        .eq('collection', collectionName)
        .eq('doc_id', docId);
      return { data: null, error };
    });
    if (!res.error) {
      return { ok: true, backend: 'supabase' };
    }
    supabaseError = res.error;
  }

  if (hasPostgresConfigured()) {
    const pool = getPgPool();
    if (pool) {
      try {
        await ensurePostgresSchema();
        await pool.query(
          'DELETE FROM public.app_documents WHERE collection = $1 AND doc_id = $2',
          [collectionName, docId]
        );
        return { ok: true, backend: 'postgres' };
      } catch (err: any) {
        return {
          ok: false,
          backend: 'postgres',
          error: err?.message || supabaseError || 'Erro ao excluir documento no PostgreSQL.',
        };
      }
    }
  }

  return {
    ok: false,
    backend: 'none',
    error: supabaseError || 'Supabase/PostgreSQL não configurado.',
  };
}

export async function pgKvGetJson<T = any>(key: string): Promise<StorageOpResult<T | null>> {
  let supabaseError: string | undefined;

  if (hasSupabaseApiConfigured()) {
    const res = await runSupabaseWithSchemaRetry<{ value: T } | null>(async (client) => {
      const { data, error } = await client
        .from('app_kv')
        .select('value')
        .eq('key', key)
        .maybeSingle();
      return { data: (data as { value: T } | null) ?? null, error };
    });
    if (!res.error) {
      return {
        ok: true,
        data: (res.data?.value ?? null) as T | null,
        backend: 'supabase',
      };
    }
    supabaseError = res.error;
  }

  if (hasPostgresConfigured()) {
    const pool = getPgPool();
    if (pool) {
      try {
        await ensurePostgresSchema();
        const { rows } = await pool.query<{ value: T }>(
          'SELECT value FROM public.app_kv WHERE key = $1',
          [key]
        );
        return {
          ok: true,
          data: (rows[0]?.value ?? null) as T | null,
          backend: 'postgres',
        };
      } catch (err: any) {
        return {
          ok: false,
          data: null,
          backend: 'postgres',
          error: err?.message || supabaseError || 'Erro ao ler chave KV no PostgreSQL.',
        };
      }
    }
  }

  return {
    ok: false,
    data: null,
    backend: 'none',
    error: supabaseError || 'Supabase/PostgreSQL não configurado.',
  };
}

export async function pgKvSetJson(key: string, value: unknown): Promise<StorageOpResult> {
  const normalizedValue = value === undefined ? null : value;
  let supabaseError: string | undefined;

  if (hasSupabaseApiConfigured()) {
    const res = await runSupabaseWithSchemaRetry<null>(async (client) => {
      const { error } = await client.from('app_kv').upsert(
        {
          key,
          value: normalizedValue,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      );
      return { data: null, error };
    });
    if (!res.error) {
      return { ok: true, backend: 'supabase' };
    }
    supabaseError = res.error;
  }

  if (hasPostgresConfigured()) {
    const pool = getPgPool();
    if (pool) {
      try {
        await ensurePostgresSchema();
        await pool.query(
          `INSERT INTO public.app_kv (key, value, updated_at)
           VALUES ($1, $2::jsonb, NOW())
           ON CONFLICT (key)
           DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
          [key, JSON.stringify(normalizedValue)]
        );
        return { ok: true, backend: 'postgres' };
      } catch (err: any) {
        return {
          ok: false,
          backend: 'postgres',
          error: err?.message || supabaseError || 'Erro ao gravar chave KV no PostgreSQL.',
        };
      }
    }
  }

  return {
    ok: false,
    backend: 'none',
    error: supabaseError || 'Supabase/PostgreSQL não configurado.',
  };
}

export async function pgKvDelete(key: string): Promise<StorageOpResult> {
  let supabaseError: string | undefined;

  if (hasSupabaseApiConfigured()) {
    const res = await runSupabaseWithSchemaRetry<null>(async (client) => {
      const { error } = await client.from('app_kv').delete().eq('key', key);
      return { data: null, error };
    });
    if (!res.error) {
      return { ok: true, backend: 'supabase' };
    }
    supabaseError = res.error;
  }

  if (hasPostgresConfigured()) {
    const pool = getPgPool();
    if (pool) {
      try {
        await ensurePostgresSchema();
        await pool.query('DELETE FROM public.app_kv WHERE key = $1', [key]);
        return { ok: true, backend: 'postgres' };
      } catch (err: any) {
        return {
          ok: false,
          backend: 'postgres',
          error: err?.message || supabaseError || 'Erro ao excluir chave KV no PostgreSQL.',
        };
      }
    }
  }

  return {
    ok: false,
    backend: 'none',
    error: supabaseError || 'Supabase/PostgreSQL não configurado.',
  };
}

export async function checkSupabaseHealth(): Promise<SupabaseHealthStatus> {
  const supabaseApiConfigured = hasSupabaseApiConfigured();
  const postgresConfigured = hasPostgresConfigured();
  const configured = supabaseApiConfigured || postgresConfigured;

  if (!configured) {
    return {
      configured: false,
      supabaseApiConfigured: false,
      postgresConfigured: false,
      reachable: false,
      backend: 'none',
    };
  }

  let lastError: string | undefined;

  if (supabaseApiConfigured) {
    const res = await runSupabaseWithSchemaRetry<unknown[]>(async (client) => {
      const { data, error } = await client.from('app_documents').select('doc_id').limit(1);
      return { data: (data as unknown[] | null) ?? [], error };
    });
    if (!res.error) {
      return {
        configured: true,
        supabaseApiConfigured,
        postgresConfigured,
        reachable: true,
        backend: 'supabase',
      };
    }
    lastError = res.error;
  }

  if (postgresConfigured) {
    const pool = getPgPool();
    if (pool) {
      try {
        await ensurePostgresSchema();
        await pool.query('SELECT 1');
        return {
          configured: true,
          supabaseApiConfigured,
          postgresConfigured,
          reachable: true,
          backend: 'postgres',
        };
      } catch (err: any) {
        lastError = err?.message || lastError || 'Erro ao conectar ao PostgreSQL.';
      }
    }
  }

  return {
    configured: true,
    supabaseApiConfigured,
    postgresConfigured,
    reachable: false,
    backend: supabaseApiConfigured ? 'supabase' : 'postgres',
    error: lastError,
  };
}
