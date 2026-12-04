import { processAiDecisionTriage } from './_lib/aiDecisionTriage.ts';
import { ApiRequest, ApiResponse, handlePreflight, readJsonBody, sendJson } from './_lib/dbSync.ts';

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
    const rawMessage = err?.message || 'Erro ao executar triagem calibrada com Gemini Decision 1.';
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
