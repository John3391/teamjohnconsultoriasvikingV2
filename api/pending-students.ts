import {
  ApiRequest,
  ApiResponse,
  deleteDocWithCache,
  getQueryParam,
  handlePreflight,
  listCollectionWithCache,
  readDocWithCache,
  readJsonBody,
  sendJson,
  writeDocWithCache,
} from './_lib/dbSync.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (handlePreflight(req, res)) return;

  try {
    if (req.method === 'GET') {
      const fresh = getQueryParam(req, 'fresh') === '1';
      const [pendingRes, mainRes] = await Promise.all([
        listCollectionWithCache<Record<string, any>>('pending_students', { bypassMemory: fresh }),
        readDocWithCache<Record<string, any>>('team_config', 'main_store', { bypassMemory: fresh }),
      ]);

      return sendJson(res, pendingRes.ok || mainRes.ok ? 200 : 503, {
        ok: pendingRes.ok || mainRes.ok,
        pendingStudents: pendingRes.data || [],
        allowSelfRegistration: mainRes.data?.allowSelfRegistration !== false,
        quotaExceeded: Boolean(pendingRes.quotaExceeded || mainRes.quotaExceeded),
      });
    }

    if (req.method === 'POST' || req.method === 'PUT') {
      const body = await readJsonBody(req);
      const pending = body?.pending || (body?.id && body?.user ? body : null);
      if (!pending || typeof pending !== 'object' || !pending.id || !pending.user || !pending.ph) {
        return sendJson(res, 400, { error: 'Dados de cadastro inválidos.' });
      }

      const skipFirestore = Boolean(body?.skipFirestore);
      if (!skipFirestore) {
        const [mainRes, studentsRes, pendingRes] = await Promise.all([
          readDocWithCache<Record<string, any>>('team_config', 'main_store', { bypassMemory: true }),
          listCollectionWithCache<Record<string, any>>('students', { bypassMemory: true }),
          listCollectionWithCache<Record<string, any>>('pending_students', { bypassMemory: true }),
        ]);

        if (mainRes.data?.allowSelfRegistration === false) {
          return sendJson(res, 403, {
            ok: false,
            blocked: true,
            error:
              'O treinador desativou novos cadastros no momento. Entre em contato diretamente com ele.',
          });
        }

        const usernameLower = String(pending.user).trim().toLowerCase();
        const takenInStudents =
          (studentsRes.data || []).some(
            (s) => String(s?.user || '').trim().toLowerCase() === usernameLower
          ) ||
          (Array.isArray(mainRes.data?.students) &&
            mainRes.data.students.some(
              (s: any) => String(s?.user || '').trim().toLowerCase() === usernameLower
            ));
        const takenInPending =
          (pendingRes.data || []).some(
            (p) => p?.id !== pending.id && String(p?.user || '').trim().toLowerCase() === usernameLower
          ) ||
          (Array.isArray(mainRes.data?.pending) &&
            mainRes.data.pending.some(
              (p: any) =>
                p?.id !== pending.id && String(p?.user || '').trim().toLowerCase() === usernameLower
            ));

        if (takenInStudents || takenInPending) {
          return sendJson(res, 409, {
            ok: false,
            duplicate: true,
            error: 'Este nome de usuário já está cadastrado.',
          });
        }
      }

      const payload = {
        ...pending,
        id: String(pending.id).slice(0, 128),
        name: String(pending.name || '').trim().slice(0, 100),
        user: String(pending.user || '').trim().toLowerCase().slice(0, 50),
        ph: String(pending.ph || '').slice(0, 128),
        mod: String(pending.mod || 'Powerlifting').slice(0, 50),
        createdAt: String(pending.createdAt || new Date().toISOString()).slice(0, 64),
      };

      const writeRes = await writeDocWithCache('pending_students', payload.id, payload, {
        skipFirestore,
      });
      return sendJson(res, writeRes.ok ? 200 : 503, {
        ok: writeRes.ok,
        pending: payload,
        firestoreSynced: writeRes.firestoreSynced,
        kvSynced: writeRes.kvSynced,
        quotaExceeded: Boolean(writeRes.quotaExceeded),
        error: writeRes.error,
      });
    }

    if (req.method === 'DELETE') {
      const id = getQueryParam(req, 'id').trim();
      if (!id) {
        return sendJson(res, 400, { error: 'id é obrigatório.' });
      }
      const skipFirestore = getQueryParam(req, 'skipFirestore') === '1';
      const delRes = await deleteDocWithCache('pending_students', id, { skipFirestore });
      return sendJson(res, delRes.ok ? 200 : 503, {
        ok: delRes.ok,
        id,
        firestoreSynced: delRes.firestoreSynced,
        kvSynced: delRes.kvSynced,
        quotaExceeded: Boolean(delRes.quotaExceeded),
        error: delRes.error,
      });
    }

    return sendJson(res, 405, { error: 'Método não permitido.' });
  } catch (err: any) {
    return sendJson(res, 500, {
      ok: false,
      error: err?.message || 'Erro interno em cadastros pendentes.',
    });
  }
}
