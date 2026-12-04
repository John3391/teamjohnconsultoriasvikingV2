import {
  ApiRequest,
  ApiResponse,
  getServerFirestoreQuotaUsage,
  handlePreflight,
  sendJson,
} from './_lib/dbSync.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'GET') {
    return sendJson(res, 405, { ok: false, error: 'Método não permitido.' });
  }

  try {
    return sendJson(res, 200, {
      ok: true,
      quotaUsage: getServerFirestoreQuotaUsage(),
    });
  } catch (err: any) {
    return sendJson(res, 500, {
      ok: false,
      error: err?.message || 'Erro ao consultar cota do Firebase.',
    });
  }
}
