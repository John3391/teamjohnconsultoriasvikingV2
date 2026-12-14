import {
  GEMINI_FALLBACK_MODELS,
  GEMINI_TRANSCRIBE_MODEL,
  isGeminiAuthOrConfigError,
  runWithGeminiClientFallback,
  runWithGeminiModelFallback,
} from './geminiClient.ts';

export interface TranscribeAudioInput {
  audioBase64?: string;
  audioMimeType?: string;
  language?: string;
  context?: string;
}

export interface TranscribeAudioResult {
  transcript: string;
  mimeType: string;
  model: string;
}

function normalizeAudioMimeType(raw?: string): string {
  const clean = String(raw || '').split(';')[0].trim().toLowerCase();
  if (clean === 'video/webm') return 'audio/webm';
  if (clean === 'audio/x-wav') return 'audio/wav';
  if (clean === 'audio/m4a' || clean === 'audio/x-m4a' || clean === 'video/mp4') return 'audio/mp4';
  if (clean === 'audio/opus') return 'audio/ogg';
  if (
    clean === 'audio/webm' ||
    clean === 'audio/mp4' ||
    clean === 'audio/mpeg' ||
    clean === 'audio/mp3' ||
    clean === 'audio/ogg' ||
    clean === 'audio/wav' ||
    clean === 'audio/aac' ||
    clean === 'audio/flac'
  ) {
    return clean;
  }
  return 'audio/webm';
}

function extractTextFromResponse(response: any): string {
  if (!response) return '';
  try {
    const direct = typeof response.text === 'string' ? response.text.trim() : '';
    if (direct) return direct;
  } catch {
    // Some responses throw if parts are empty
  }
  const parts = response?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    return parts
      .map((p: any) => (typeof p?.text === 'string' ? p.text : ''))
      .join(' ')
      .trim();
  }
  return '';
}

function isNonSpeechPlaceholder(text: string): boolean {
  const cleaned = text.trim();
  if (!cleaned) return true;
  return /^[\[\(\s\-–—]*(sil[eê]ncio|silence|inaud[ií]vel|inaudible|sem[_\s]+fala|sem\s+[aá]udio|no\s+speech|nenhuma\s+fala|ru[ií]do|noise|empty|blank_audio)[\]\)\s\.!\-–—]*$/i.test(
    cleaned
  );
}

async function withTransientRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastErr = err;
      const status = err?.status;
      const msg = String(err?.message || '');
      const isTransient =
        status === 503 ||
        status === 429 ||
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('high demand');
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 700 * attempt));
    }
  }
  throw lastErr || new Error('Falha temporária ao transcrever áudio.');
}

export async function transcribeAudioWithGemini(
  input: TranscribeAudioInput
): Promise<TranscribeAudioResult> {
  const rawBase64 = typeof input.audioBase64 === 'string' ? input.audioBase64 : '';
  const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/, '').trim();

  if (!cleanBase64) {
    const err = new Error('Envie ou grave um áudio para transcrever.') as Error & {
      status?: number;
    };
    err.status = 400;
    throw err;
  }

  if (cleanBase64.length < 240) {
    const err = new Error(
      'O áudio está muito curto. Fale por pelo menos 1 segundo e tente novamente.'
    ) as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  if (cleanBase64.length > 24_000_000) {
    const err = new Error(
      'O arquivo de áudio ultrapassa o limite permitido (máximo ~18 MB).'
    ) as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  const mimeType = normalizeAudioMimeType(input.audioMimeType);
  const languageLabel = String(input.language || 'Brazilian Portuguese').trim();
  const contextHint = String(input.context || '').trim();

  const prompt = contextHint
    ? `Transcribe this audio accurately in ${languageLabel}. Preserve names, quantities, units, and wording; do not guess inaudible speech. Context: ${contextHint}. Return only the spoken transcript. If there is no intelligible speech, return SEM_FALA.`
    : `Transcribe this audio accurately in ${languageLabel}. Preserve names, quantities, units, and wording; do not guess inaudible speech. Return only the spoken transcript. If there is no intelligible speech, return SEM_FALA.`;

  const audioPart = {
    inlineData: {
      mimeType,
      data: cleanBase64,
    },
  };

  let transcript = '';
  let usedModel: string = GEMINI_TRANSCRIBE_MODEL;

  try {
    const response = await withTransientRetry(() =>
      runWithGeminiClientFallback('v1beta', (betaAi) =>
        betaAi.models.generateContent({
          model: GEMINI_TRANSCRIBE_MODEL,
          contents: {
            parts: [audioPart, { text: prompt }],
          },
        })
      )
    );
    const candidate = extractTextFromResponse(response);
    if (candidate && !isNonSpeechPlaceholder(candidate)) {
      transcript = candidate;
    }
  } catch (err: any) {
    if (isGeminiAuthOrConfigError(err)) {
      throw err;
    }
    console.warn('[aiTranscribeAudio] gemini-3.5-transcribe failed, falling back to Gemini Flash:', err?.message || err);
  }

  if (!transcript) {
    const { result: fallbackResponse, model } = await withTransientRetry(() =>
      runWithGeminiModelFallback(GEMINI_FALLBACK_MODELS, undefined, (ai, fallbackModel) =>
        ai.models.generateContent({
          model: fallbackModel,
          contents: {
            parts: [audioPart, { text: prompt }],
          },
        })
      )
    );
    usedModel = model;
    transcript = extractTextFromResponse(fallbackResponse);
  }

  if (!transcript || isNonSpeechPlaceholder(transcript)) {
    const err = new Error(
      'Não foi possível identificar fala clara no áudio. Verifique o microfone e tente falar mais perto.'
    ) as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  return {
    transcript,
    mimeType,
    model: usedModel,
  };
}
