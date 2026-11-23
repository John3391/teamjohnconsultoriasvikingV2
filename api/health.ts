import {
  ApiRequest,
  ApiResponse,
  getFirebaseRestConfig,
  hasKvConfigured,
  readDocWithCache,
  sendJson,
} from './_lib/dbSync.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Método não permitido.' });
  }

  const cfg = getFirebaseRestConfig();
  const mainCheck = await readDocWithCache('team_config', 'main_store');

  return sendJson(res, 200, {
    ok: true,
    runtime: 'vercel-serverless',
    firestoreConfigured: Boolean(cfg.projectId && cfg.apiKey),
    databaseId: cfg.firestoreDatabaseId,
    kvConfigured: hasKvConfigured(),
    firestoreReachable: mainCheck.ok && mainCheck.source === 'firestore',
    cacheSource: mainCheck.source,
    quotaExceeded: Boolean(mainCheck.quotaExceeded),
    timestamp: new Date().toISOString(),
  });
}
