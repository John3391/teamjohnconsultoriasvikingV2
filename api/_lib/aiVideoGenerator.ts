import { runWithGeminiClientFallback } from './geminiClient.ts';

export type VideoAspectRatio = '16:9' | '9:16';
export type VideoResolution = '360p' | '720p' | '1080p';

export interface GenerateVideoInput {
  prompt?: string;
  aspectRatio?: VideoAspectRatio;
  duration?: string;
  resolution?: VideoResolution;
  previousInteractionId?: string;
  referenceImageBase64?: string;
  referenceImageMimeType?: string;
}

export interface GenerateVideoResult {
  interactionId: string | null;
  videoBase64: string | null;
  videoUri: string | null;
  mimeType: string;
  aspectRatio: VideoAspectRatio;
  duration: string;
  resolution: VideoResolution;
  model: string;
}

function normalizeAspectRatio(raw?: string): VideoAspectRatio {
  return raw === '9:16' ? '9:16' : '16:9';
}

function normalizeResolution(raw?: string): VideoResolution {
  if (raw === '360p' || raw === '1080p') return raw;
  return '720p';
}

function normalizeDuration(raw?: string): string {
  const match = String(raw || '').trim().match(/^(\d{1,2})s?$/i);
  if (!match) return '8s';
  const sec = Math.max(3, Math.min(15, Number(match[1])));
  return `${sec}s`;
}

function normalizeImageMime(raw?: string): string {
  const clean = String(raw || '').split(';')[0].trim().toLowerCase();
  if (clean === 'image/png' || clean === 'image/jpeg' || clean === 'image/webp') {
    return clean;
  }
  return 'image/jpeg';
}

export async function generateVideoWithOmni(
  input: GenerateVideoInput
): Promise<GenerateVideoResult> {
  const prompt = String(input.prompt || '').trim();
  if (!prompt || prompt.length < 4) {
    const err = new Error(
      'Descreva a cena ou exercício que deseja gerar em vídeo (mínimo de 4 caracteres).'
    ) as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  if (prompt.length > 2000) {
    const err = new Error('O prompt de vídeo deve ter no máximo 2000 caracteres.') as Error & {
      status?: number;
    };
    err.status = 400;
    throw err;
  }

  const aspectRatio = normalizeAspectRatio(input.aspectRatio);
  const resolution = normalizeResolution(input.resolution);
  const duration = normalizeDuration(input.duration);
  const previousInteractionId = String(input.previousInteractionId || '').trim() || undefined;

  const cleanRefImage =
    typeof input.referenceImageBase64 === 'string' && input.referenceImageBase64.trim().length > 50
      ? input.referenceImageBase64.replace(/^data:[^;]+;base64,/, '').trim()
      : null;

  const interactionInput: any = cleanRefImage
    ? [
        {
          type: 'image',
          mime_type: normalizeImageMime(input.referenceImageMimeType),
          data: cleanRefImage,
        },
        {
          type: 'text',
          text: prompt,
        },
      ]
    : prompt;

  const responseFormat: Record<string, any> = {
    type: 'video',
    aspect_ratio: aspectRatio,
    duration,
    resolution,
  };

  const omniModel = 'gemini-omni-1.1-flash';

  const interactionParams: Record<string, any> = {
    model: omniModel,
    input: interactionInput,
    background: false,
    store: true,
    stream: false,
    response_format: responseFormat,
  };

  if (previousInteractionId) {
    interactionParams.previous_interaction_id = previousInteractionId;
  }

  const interaction = await runWithGeminiClientFallback<any>(undefined, (ai) =>
    (ai.interactions.create as any)(interactionParams, {
      timeout: 300000,
    })
  );

  const videoPart = interaction?.output_video;
  let videoBase64: string | null =
    typeof videoPart?.data === 'string' && videoPart.data.trim() ? videoPart.data.trim() : null;
  let videoUri: string | null =
    typeof videoPart?.uri === 'string' && videoPart.uri.trim() ? videoPart.uri.trim() : null;
  let mimeType =
    typeof videoPart?.mime_type === 'string' && videoPart.mime_type.trim()
      ? videoPart.mime_type.trim()
      : 'video/mp4';

  // Fallback inspection across model_output steps if output_video getter wasn't populated
  if (!videoBase64 && !videoUri && Array.isArray(interaction?.steps)) {
    for (let i = interaction.steps.length - 1; i >= 0; i--) {
      const step = interaction.steps[i];
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        const found = step.content.find((c: any) => c?.type === 'video');
        if (found) {
          if (typeof found.data === 'string' && found.data.trim()) {
            videoBase64 = found.data.trim();
          }
          if (typeof found.uri === 'string' && found.uri.trim()) {
            videoUri = found.uri.trim();
          }
          if (typeof found.mime_type === 'string' && found.mime_type.trim()) {
            mimeType = found.mime_type.trim();
          }
          break;
        }
      }
    }
  }

  if (!videoBase64 && !videoUri) {
    const err = new Error(
      'O modelo concluiu a solicitação, mas não retornou dados de vídeo. Tente reformular o prompt.'
    ) as Error & { status?: number };
    err.status = 502;
    throw err;
  }

  return {
    interactionId: typeof interaction?.id === 'string' ? interaction.id : null,
    videoBase64,
    videoUri,
    mimeType,
    aspectRatio,
    duration,
    resolution,
    model: omniModel,
  };
}
