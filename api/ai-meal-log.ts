import { processAiMealLog } from './_lib/aiMealParser.ts';
import { ApiRequest, ApiResponse, handlePreflight, readJsonBody, sendJson } from './_lib/dbSync.ts';
import { formatGeminiApiError } from './_lib/geminiClient.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Método não permitido.' });
  }

  try {
    const body = await readJsonBody(req);
    const result = await processAiMealLog(body || {});
    return sendJson(res, 200, { ok: true, ...result });
  } catch (err: any) {
    const { status, message, code } = formatGeminiApiError(
      err,
      'Erro ao analisar refeição com a IA.'
    );
    return sendJson(res, status, { ok: false, error: message, ...(code ? { code } : {}) });
  }
}
