import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

const PLACEHOLDER_KEYS = new Set([
  'MY_GEMINI_API_KEY',
  'SUA_CHAVE_AQUI',
  'YOUR_API_KEY',
  'YOUR_GEMINI_API_KEY',
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'API_KEY',
  'REPLACE_ME',
  'CHANGEME',
  'NULL',
  'UNDEFINED',
  'NONE',
]);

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

function normalizeEnvKey(raw?: string): string | null {
  if (!raw) return null;
  let cleaned = raw.trim().replace(/^["']|["']$/g, '').trim();
  // Strip accidental "GEMINI_API_KEY=..." or "GOOGLE_API_KEY=..." pasted into a secret value
  cleaned = cleaned.replace(/^(?:export\s+)?(?:GEMINI_API_KEY|GOOGLE_API_KEY)\s*=\s*/i, '');
  cleaned = cleaned.trim().replace(/^["']|["']$/g, '').trim();
  if (!cleaned || PLACEHOLDER_KEYS.has(cleaned.toUpperCase())) {
    return null;
  }
  return cleaned;
}

export const GEMINI_PRIMARY_MODEL = 'gemini-3.8-flash';
export const GEMINI_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
export const GEMINI_FALLBACK_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
] as const;

const CANDIDATE_ENV_NAMES_LOWER = [
  'gemini_api_key',
  'google_api_key',
  'google_generative_ai_api_key',
];

function collectCandidateApiKeys(): string[] {
  const ordered: Array<string | null> = [
    normalizeEnvKey(process.env.GEMINI_API_KEY),
    normalizeEnvKey(process.env.Gemini_API_Key),
    normalizeEnvKey(process.env.GOOGLE_API_KEY),
    normalizeEnvKey(process.env.GOOGLE_GENERATIVE_AI_API_KEY),
  ];

  // Case-insensitive scan so Vercel/Linux env vars like "Gemini_API_Key" or "gemini_api_key" are always found
  try {
    const entries = Object.entries(process.env);
    for (const targetLower of CANDIDATE_ENV_NAMES_LOWER) {
      for (const [envName, envVal] of entries) {
        if (envName.toLowerCase() === targetLower && envVal) {
          ordered.push(normalizeEnvKey(envVal));
        }
      }
    }
  } catch {
    // Ignore restricted process.env enumeration
  }

  return Array.from(new Set(ordered.filter((k): k is string => Boolean(k))));
}

function readCandidateApiKey(): string | null {
  return collectCandidateApiKeys()[0] || null;
}

/**
 * Returns all distinct non-placeholder Gemini API keys configured on the server,
 * prioritizing GEMINI_API_KEY (AI Studio Secrets) before GOOGLE_API_KEY.
 */
export function getCandidateGeminiApiKeys(): string[] {
  let keys = collectCandidateApiKeys();
  if (keys.length === 0) {
    ensureLocalEnvLoaded();
    keys = collectCandidateApiKeys();
  }
  return keys;
}

/**
 * Checks whether a non-placeholder server-side Gemini API key is present.
 */
export function hasGeminiApiKey(): boolean {
  if (readCandidateApiKey()) return true;
  ensureLocalEnvLoaded();
  return Boolean(readCandidateApiKey());
}

/**
 * Resolves the Gemini API key exclusively from server-side environment variables.
 * Prioritizes GEMINI_API_KEY (managed by Settings > Secrets), falling back to GOOGLE_API_KEY.
 */
export function resolveGeminiApiKey(): string {
  const keys = getCandidateGeminiApiKeys();
  const apiKey = keys[0];

  if (!apiKey) {
    const err = new Error(
      'Chave da API do Gemini não configurada no servidor. Defina GEMINI_API_KEY em Settings > Secrets ou nas variáveis de ambiente do servidor.'
    ) as Error & { status?: number; code?: string };
    err.status = 500;
    err.code = 'MISSING_API_KEY';
    throw err;
  }

  return apiKey;
}

const clientCache = new Map<string, GoogleGenAI>();

function getClientForKey(apiKey: string, apiVersion?: string): GoogleGenAI {
  const cacheKey = `${apiVersion || 'default'}::${apiKey}`;
  const cached = clientCache.get(cacheKey);
  if (cached) return cached;

  const client = new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
  });

  // Prevent unbounded growth if env rotates during long process lifetime
  if (clientCache.size > 12) {
    clientCache.clear();
  }
  clientCache.set(cacheKey, client);
  return client;
}

/**
 * Returns a shared server-side GoogleGenAI client for the given API version (default SDK v1).
 */
export function getGeminiClient(apiVersion?: string): GoogleGenAI {
  const apiKey = resolveGeminiApiKey();
  return getClientForKey(apiKey, apiVersion);
}

/**
 * Returns a shared server-side GoogleGenAI client pinned to v1beta
 * (required for gemini-3.5-transcribe, gemini-decision-1, and TTS speechConfig).
 */
export function getGeminiBetaClient(): GoogleGenAI {
  return getGeminiClient('v1beta');
}

function extractCombinedErrorText(err: any): string {
  const rawMessage = String(err?.message || '');
  let parsedMessage = rawMessage;
  let parsedReason = '';
  let parsedStatus = '';

  try {
    const parsed = JSON.parse(rawMessage);
    if (parsed?.error?.message) {
      parsedMessage = String(parsed.error.message);
    }
    if (parsed?.error?.status) {
      parsedStatus = String(parsed.error.status);
    }
    const details = Array.isArray(parsed?.error?.details) ? parsed.error.details : [];
    const info = details.find((d: any) => d?.reason);
    if (info?.reason) {
      parsedReason = String(info.reason);
    }
  } catch {
    // Raw message is plain text
  }

  return `${err?.code || ''} ${rawMessage} ${parsedMessage} ${parsedReason} ${parsedStatus}`.toUpperCase();
}

/**
 * Detects fatal API key / authentication / permission errors that should never be
 * swallowed or masked as user input / microphone errors.
 */
export function isGeminiAuthOrConfigError(err: any): boolean {
  if (!err) return false;
  if (err?.code === 'MISSING_API_KEY' || err?.code === 'API_KEY_INVALID' || err?.code === 'PERMISSION_DENIED') {
    return true;
  }
  const combined = extractCombinedErrorText(err);
  return (
    combined.includes('API_KEY_INVALID') ||
    combined.includes('API KEY NOT VALID') ||
    combined.includes('INVALID API KEY') ||
    combined.includes('PERMISSION_DENIED') ||
    combined.includes('MISSING_API_KEY') ||
    err?.status === 401 ||
    err?.status === 403
  );
}

/**
 * Runs a Gemini API operation using the primary server API key, automatically
 * trying any secondary configured env key (e.g. GOOGLE_API_KEY vs GEMINI_API_KEY)
 * if the primary fails with an invalid-key/permission error.
 */
export async function runWithGeminiClientFallback<T>(
  apiVersion: string | undefined,
  operation: (client: GoogleGenAI) => Promise<T>
): Promise<T> {
  const keys = getCandidateGeminiApiKeys();
  if (keys.length === 0) {
    // Throws standardized MISSING_API_KEY error
    resolveGeminiApiKey();
  }

  let lastErr: unknown = null;
  for (let i = 0; i < keys.length; i++) {
    const client = getClientForKey(keys[i], apiVersion);
    try {
      return await operation(client);
    } catch (err: any) {
      lastErr = err;
      if (isGeminiAuthOrConfigError(err) && i + 1 < keys.length) {
        continue;
      }
      throw err;
    }
  }

  throw lastErr;
}

/**
 * Detects model-not-found / unsupported-model / temporary overload errors where trying
 * the next official Gemini model in a fallback list makes sense.
 */
export function isGeminiModelUnavailableError(err: any): boolean {
  if (!err || isGeminiAuthOrConfigError(err)) return false;
  const status = err?.status;
  const combined = extractCombinedErrorText(err);
  return (
    status === 404 ||
    status === 400 ||
    status === 503 ||
    combined.includes('NOT_FOUND') ||
    combined.includes('MODEL') && combined.includes('NOT FOUND') ||
    combined.includes('NOT SUPPORTED') ||
    combined.includes('UNAVAILABLE') ||
    combined.includes('UNSUPPORTED')
  );
}

/**
 * Runs a Gemini operation across an ordered list of models, falling back cleanly
 * if a model is unavailable on the configured API key/tier while never masking auth errors.
 */
export async function runWithGeminiModelFallback<T>(
  models: readonly string[],
  apiVersion: string | undefined,
  operation: (client: GoogleGenAI, model: string) => Promise<T>
): Promise<{ result: T; model: string }> {
  let lastErr: unknown = null;
  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    try {
      const result = await runWithGeminiClientFallback(apiVersion, (client) =>
        operation(client, model)
      );
      return { result, model };
    } catch (err: any) {
      lastErr = err;
      if (isGeminiAuthOrConfigError(err) || i === models.length - 1) {
        throw err;
      }
      if (!isGeminiModelUnavailableError(err)) {
        throw err;
      }
      console.warn(`[geminiClient] model "${model}" unavailable, trying next fallback:`, err?.message || err);
    }
  }
  throw lastErr;
}

/**
 * Normalizes Gemini API errors into clear, actionable Portuguese responses
 * without masking upstream errors.
 */
export function formatGeminiApiError(
  err: any,
  fallbackMessage: string
): { status: number; message: string; code?: string } {
  const rawMessage = String(err?.message || fallbackMessage);
  let parsedMessage = rawMessage;
  let parsedReason = '';
  let parsedStatus = '';

  try {
    const parsed = JSON.parse(rawMessage);
    if (parsed?.error?.message) {
      parsedMessage = String(parsed.error.message);
    }
    if (parsed?.error?.status) {
      parsedStatus = String(parsed.error.status);
    }
    const details = Array.isArray(parsed?.error?.details) ? parsed.error.details : [];
    const info = details.find((d: any) => d?.reason);
    if (info?.reason) {
      parsedReason = String(info.reason);
    }
  } catch {
    // Raw message is plain text
  }

  const combined = `${err?.code || ''} ${rawMessage} ${parsedMessage} ${parsedReason} ${parsedStatus}`.toUpperCase();
  const status = typeof err?.status === 'number' && err.status >= 400 ? err.status : 500;

  if (combined.includes('MISSING_API_KEY') || combined.includes('NÃO CONFIGURADA NO SERVIDOR')) {
    return {
      status: 500,
      code: 'MISSING_API_KEY',
      message:
        'Chave da API do Gemini não configurada no servidor. Defina GEMINI_API_KEY em Settings > Secrets ou nas variáveis de ambiente do servidor.',
    };
  }

  if (
    combined.includes('API_KEY_INVALID') ||
    combined.includes('API KEY NOT VALID') ||
    combined.includes('INVALID API KEY')
  ) {
    return {
      status: 401,
      code: 'API_KEY_INVALID',
      message:
        'A chave da API do Gemini configurada no servidor é inválida. Verifique ou selecione uma chave válida em Settings > Secrets (variável GEMINI_API_KEY).',
    };
  }

  if (status === 403 || combined.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message:
        'A chave da API do Gemini não tem permissão para esta chamada. Verifique a chave configurada em Settings > Secrets (variável GEMINI_API_KEY).',
    };
  }

  if (status === 429 || combined.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message:
        'Limite de cota da API do Gemini atingido no momento. Aguarde alguns instantes ou selecione uma chave com faturamento ativo em Settings > Secrets.',
    };
  }

  return {
    status,
    message: parsedMessage || fallbackMessage,
  };
}
