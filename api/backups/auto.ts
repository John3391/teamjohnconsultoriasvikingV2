import {
  ApiRequest,
  ApiResponse,
  handlePreflight,
  hasKvConfigured,
  kvSetJson,
  readJsonBody,
  sendJson,
} from '../_lib/dbSync.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Método não permitido.' });
  }

  try {
    const payload = await readJsonBody(req);
    const storeData = payload?.store && typeof payload.store === 'object' ? payload.store : payload;
    if (!storeData || typeof storeData !== 'object' || !Array.isArray(storeData.students)) {
      return sendJson(res, 400, { error: 'Dados de backup inválidos.' });
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    let kvSaved = false;
    if (hasKvConfigured()) {
      kvSaved = await kvSetJson(`backup:auto:${todayStr}`, {
        savedAt: new Date().toISOString(),
        studentsCount: storeData.students.length,
        store: storeData,
      });
    }

    return sendJson(res, 200, {
      ok: true,
      date: todayStr,
      kvSaved,
      runtime: 'vercel-serverless',
    });
  } catch (err: any) {
    return sendJson(res, 500, {
      ok: false,
      error: err?.message || 'Erro ao registrar backup automático.',
    });
  }
}
