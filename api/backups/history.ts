import {
  ApiRequest,
  ApiResponse,
  handlePreflight,
  sendJson,
} from '../_lib/dbSync.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Método não permitido.' });
  }

  return sendJson(res, 200, {
    ok: true,
    backups: [],
    runtime: 'vercel-serverless',
  });
}
