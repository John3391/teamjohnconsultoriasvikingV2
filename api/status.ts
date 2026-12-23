import {
  ApiRequest,
  ApiResponse,
  getActivePrimaryBackend,
  getFirebaseRestConfig,
  getServerFirestoreQuotaUsage,
  handlePreflight,
  hasKvConfigured,
  hasPostgresConfigured,
  hasSupabaseApiConfigured,
  hasTursoConfigured,
  readDocWithCache,
  sendJson,
} from './_lib/dbSync.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'GET') {
    return sendJson(res, 405, { ok: false, error: 'Método não permitido.' });
  }

  const action = Array.isArray(req.query?.action)
    ? req.query.action[0]
    : req.query?.action;

  try {
    const primaryBackend = getActivePrimaryBackend();
    if (action === 'storage') {
      return sendJson(res, 200, {
        ok: true,
        backend: primaryBackend ?? (hasKvConfigured() ? 'vercel-kv' : 'firestore'),
      });
    }

    if (action === 'quota') {
      return sendJson(res, 200, {
        ok: true,
        quotaUsage: getServerFirestoreQuotaUsage(),
      });
    }

    const cfg = getFirebaseRestConfig();
    const mainCheck = await readDocWithCache('team_config', 'main_store');
    return sendJson(res, 200, {
      ok: true,
      runtime: 'vercel-serverless',
      primaryBackend: primaryBackend ?? (hasKvConfigured() ? 'vercel-kv' : 'firestore'),
      tursoConfigured: hasTursoConfigured(),
      tursoReachable: mainCheck.ok && mainCheck.source === 'turso',
      supabaseConfigured: hasSupabaseApiConfigured(),
      postgresConfigured: hasPostgresConfigured(),
      supabaseReachable:
        mainCheck.ok && (mainCheck.source === 'supabase' || mainCheck.source === 'postgres'),
      firestoreConfigured: Boolean(cfg.projectId && cfg.apiKey),
      databaseId: cfg.firestoreDatabaseId,
      kvConfigured: hasKvConfigured(),
      firestoreReachable: mainCheck.ok && mainCheck.source === 'firestore',
      cacheSource: mainCheck.source,
      quotaExceeded: Boolean(mainCheck.quotaExceeded),
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return sendJson(res, 500, {
      ok: false,
      error: err?.message || 'Erro ao consultar o status do servidor.',
    });
  }
}
