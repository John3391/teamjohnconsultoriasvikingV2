import { generateVideoWithOmni } from './_lib/aiVideoGenerator.ts';
import { ApiRequest, ApiResponse, handlePreflight, readJsonBody, sendJson } from './_lib/dbSync.ts';
import { formatGeminiApiError } from './_lib/geminiClient.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'Método não permitido.' });
  }

  try {
    const body = await readJsonBody(req);
    const result = await generateVideoWithOmni(body || {});
    const videoUrl = result.videoBase64
      ? `data:${result.mimeType};base64,${result.videoBase64}`
      : result.videoUri;

    return sendJson(res, 200, {
      ok: true,
      interactionId: result.interactionId,
      videoUrl,
      mimeType: result.mimeType,
      aspectRatio: result.aspectRatio,
      duration: result.duration,
      resolution: result.resolution,
      model: result.model,
    });
  } catch (err: any) {
    const { status, message } = formatGeminiApiError(
      err,
      'Erro ao gerar vídeo com a IA.'
    );
    return sendJson(res, status, { ok: false, error: message });
  }
}
