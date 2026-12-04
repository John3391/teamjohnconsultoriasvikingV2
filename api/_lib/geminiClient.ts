import { GoogleGenAI } from '@google/genai';

const PLACEHOLDER_KEYS = new Set([
  'MY_GEMINI_API_KEY',
  'SUA_CHAVE_AQUI',
  'YOUR_API_KEY',
  'YOUR_GEMINI_API_KEY',
]);

function normalizeEnvKey(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/^["']|["']$/g, '').trim();
  if (!trimmed || PLACEHOLDER_KEYS.has(trimmed.toUpperCase())) {
    return null;
  }
  return trimmed;
}

/**
 * Resolves the Gemini API key exclusively from server-side environment variables.
 * Follows official Google GenAI SDK precedence: GOOGLE_API_KEY takes priority over GEMINI_API_KEY.
 */
export function resolveGeminiApiKey(): string {
  const apiKey =
    normalizeEnvKey(process.env.GOOGLE_API_KEY) ||
    normalizeEnvKey(process.env.GEMINI_API_KEY);

  if (!apiKey) {
    const err = new Error(
      'Chave da API do Gemini não configurada no servidor. Defina GEMINI_API_KEY (ou GOOGLE_API_KEY) nas variáveis de ambiente / Settings > Secrets.'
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
