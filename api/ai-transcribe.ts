import { transcribeAudioWithGemini } from './_lib/aiTranscribeAudio.ts';
import { ApiRequest, ApiResponse, handlePreflight, readJsonBody, sendJson } from './_lib/dbSync.ts';
import { formatGeminiApiError } from './_lib/geminiClient.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'Método não permitido.' });
  }

  try {
    const body = await readJsonBody(req);
    const result = await transcribeAudioWithGemini(body || {});
    return sendJson(res, 200, { ok: true, ...result });
  } catch (err: any) {
    const { status, message } = formatGeminiApiError(
      err,
      'Erro ao transcrever o áudio com a IA.'
    );
    return sendJson(res, status, { ok: false, error: message });
  }
}
