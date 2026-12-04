import { processAiDecisionTriage } from './_lib/aiDecisionTriage.ts';
import { ApiRequest, ApiResponse, handlePreflight, readJsonBody, sendJson } from './_lib/dbSync.ts';
import { formatGeminiApiError } from './_lib/geminiClient.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'Método não permitido.' });
  }

  try {
    const body = await readJsonBody(req);
    const result = await processAiDecisionTriage(body || {});
    return sendJson(res, 200, { ok: true, ...result });
  } catch (err: any) {
    const { status, message } = formatGeminiApiError(
      err,
      'Erro ao executar triagem calibrada com Gemini Decision 1.'
    );
    return sendJson(res, status, { ok: false, error: message });
  }
}
