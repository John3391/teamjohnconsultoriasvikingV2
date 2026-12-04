import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

const PLACEHOLDER_KEYS = new Set([
  'MY_GEMINI_API_KEY',
  'SUA_CHAVE_AQUI',
  'YOUR_API_KEY',
  'YOUR_GEMINI_API_KEY',
  'REPLACE_ME',
  'CHANGEME',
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

function readCandidateApiKey(): string | null {
  return (
    normalizeEnvKey(process.env.GOOGLE_API_KEY) ||
    normalizeEnvKey(process.env.GEMINI_API_KEY) ||
    normalizeEnvKey(process.env.GOOGLE_GENERATIVE_AI_API_KEY)
  );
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
 * Follows official Google GenAI SDK precedence: GOOGLE_API_KEY takes priority over GEMINI_API_KEY.
 */
export function resolveGeminiApiKey(): string {
  let apiKey = readCandidateApiKey();
  if (!apiKey) {
    ensureLocalEnvLoaded();
    apiKey = readCandidateApiKey();
  }

  if (!apiKey) {
    const err = new Error(
      'Chave da API do Gemini não configurada no servidor. Defina GEMINI_API_KEY (ou GOOGLE_API_KEY) em Settings > Secrets ou nas variáveis de ambiente do servidor.'
    ) as Error & { status?: number };
    err.status = 500;
    throw err;
  }

  return apiKey;
}

const clientCache = new Map<string, GoogleGenAI>();

/**
 * Returns a shared server-side GoogleGenAI client for the given API version (default SDK v1).
 */
export function getGeminiClient(apiVersion?: string): GoogleGenAI {
  const apiKey = resolveGeminiApiKey();
  const cacheKey = `${apiVersion || 'default'}::${apiKey}`;
  const cached = clientCache.get(cacheKey);
  if (cached) return cached;

  const client = new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  // Prevent unbounded growth if env rotates during long process lifetime
  if (clientCache.size > 6) {
    clientCache.clear();
  }
  clientCache.set(cacheKey, client);
  return client;
}

/**
 * Returns a shared server-side GoogleGenAI client pinned to v1beta
 * (required for gemini-3.5-transcribe, gemini-decision-1, and TTS speechConfig).
 */
export function getGeminiBetaClient(): GoogleGenAI {
  return getGeminiClient('v1beta');
}

/**
 * Normalizes Gemini API errors into clear, actionable Portuguese responses
 * without masking upstream errors.
 */
export function formatGeminiApiError(
  err: any,
  fallbackMessage: string
): { status: number; message: string } {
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

  const combined = `${rawMessage} ${parsedMessage} ${parsedReason} ${parsedStatus}`.toUpperCase();
  const status = typeof err?.status === 'number' && err.status >= 400 ? err.status : 500;

  if (
    combined.includes('API_KEY_INVALID') ||
    combined.includes('API KEY NOT VALID') ||
    combined.includes('INVALID API KEY')
  ) {
    return {
      status: 400,
      message:
        'A chave da API do Gemini configurada no servidor é inválida. Verifique ou selecione uma chave válida em Settings > Secrets (variável GEMINI_API_KEY).',
    };
  }

  if (status === 403 || combined.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      message:
        'A chave da API do Gemini não tem permissão para esta chamada. Verifique a chave configurada em Settings > Secrets (variável GEMINI_API_KEY).',
    };
  }

  if (status === 429 || combined.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'Limite de cota da API do Gemini atingido no momento. Aguarde alguns instantes ou selecione uma chave com faturamento ativo em Settings > Secrets.',
    };
  }

  return {
    status,
    message: parsedMessage || fallbackMessage,
  };
}
