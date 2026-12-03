import { processAiMealLog } from './_lib/aiMealParser.ts';
import { ApiRequest, ApiResponse, handlePreflight, readJsonBody, sendJson } from './_lib/dbSync.ts';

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
    const rawMessage = err?.message || 'Erro ao analisar refeição com a IA.';
    let friendlyMessage = rawMessage;
    try {
      const parsed = JSON.parse(rawMessage);
      if (parsed?.error?.message) {
        friendlyMessage = parsed.error.message;
      }
    } catch {}
    const status = typeof err?.status === 'number' && err.status >= 400 ? err.status : 500;
    return sendJson(res, status, { ok: false, error: friendlyMessage });
  }
}
