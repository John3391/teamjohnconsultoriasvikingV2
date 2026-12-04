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

const normalizeUserKey = (val: unknown): string =>
  String(val || '').trim().toLowerCase().replace(/^@+/, '');

const normalizeNameKey = (val: unknown): string =>
  String(val || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

const sanitizePendingPayload = (raw: Record<string, any>): Record<string, any> => {
  const cleanRm: Record<string, number> = {};
  if (raw.rm && typeof raw.rm === 'object' && !Array.isArray(raw.rm)) {
    for (const [k, v] of Object.entries(raw.rm)) {
      const num = Number(v);
      if (Number.isFinite(num) && num >= 0) {
        cleanRm[String(k).slice(0, 40)] = num;
      }
    }
  }
  const clean: Record<string, any> = {
    id: String(raw.id || '').trim().slice(0, 128),
    name: String(raw.name || '').trim().replace(/\s+/g, ' ').slice(0, 100),
    user: normalizeUserKey(raw.user).slice(0, 50),
    ph: String(raw.ph || '').slice(0, 128),
    mod: String(raw.mod || 'Powerlifting').slice(0, 50),
    rm: cleanRm,
    photo: typeof raw.photo === 'string' && raw.photo.length <= 340000 ? raw.photo : null,
    createdAt: String(raw.createdAt || new Date().toISOString()).slice(0, 64),
  };
  if (typeof raw.division === 'string' && raw.division.trim()) {
    clean.division = raw.division.trim().slice(0, 30);
  }
  if (Array.isArray(raw.tags) && raw.tags.length > 0) {
    clean.tags = raw.tags.map((t: any) => String(t).slice(0, 32)).slice(0, 30);
  }
  return clean;
};

const dedupePendingList = (
  rawPending: any[],
  activeStudents: any[]
): Record<string, any>[] => {
  const activeIds = new Set(activeStudents.map((s) => String(s?.id || '')));
  const activeUsers = new Set(
    activeStudents.map((s) => normalizeUserKey(s?.user)).filter(Boolean)
  );
  const byId = new Map<string, Record<string, any>>();
  const byUser = new Map<string, Record<string, any>>();

  for (const item of rawPending) {
    if (!item || typeof item !== 'object' || !item.id || !item.user) continue;
    const id = String(item.id);
    const uKey = normalizeUserKey(item.user);
    if (!uKey) continue;
    if (activeIds.has(id) || activeUsers.has(uKey)) continue;

    const existing = byId.get(id) || byUser.get(uKey);
    const normalized = sanitizePendingPayload(item);
    if (!existing) {
      byId.set(id, normalized);
      byUser.set(uKey, normalized);
    } else {
      const existingTime = Date.parse(String(existing.createdAt || '')) || 0;
      const incomingTime = Date.parse(String(normalized.createdAt || '')) || 0;
      if (incomingTime > existingTime) {
        byId.delete(String(existing.id));
        byId.set(id, normalized);
        byUser.set(uKey, normalized);
      }
    }
  }

  return Array.from(byId.values());
};

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (handlePreflight(req, res)) return;

  try {
    if (req.method === 'GET') {
      const fresh = getQueryParam(req, 'fresh') === '1';
      const [pendingRes, mainRes, studentsRes] = await Promise.all([
        listCollectionWithCache<Record<string, any>>('pending_students', { bypassMemory: fresh }),
        readDocWithCache<Record<string, any>>('team_config', 'main_store', { bypassMemory: fresh }),
        listCollectionWithCache<Record<string, any>>('students', { bypassMemory: fresh }),
      ]);

      const activeStudents = [
        ...(Array.isArray(mainRes.data?.students) ? mainRes.data.students : []),
        ...(studentsRes.data || []),
      ];
      const rawPending = [
        ...(Array.isArray(mainRes.data?.pending) ? mainRes.data.pending : []),
        ...(pendingRes.data || []),
      ];

      return sendJson(res, pendingRes.ok || mainRes.ok ? 200 : 503, {
        ok: pendingRes.ok || mainRes.ok,
        pendingStudents: dedupePendingList(rawPending, activeStudents),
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
      const [mainRes, studentsRes, pendingRes] = await Promise.all([
        readDocWithCache<Record<string, any>>('team_config', 'main_store', {
          bypassMemory: false,
        }),
        listCollectionWithCache<Record<string, any>>('students', {
          bypassMemory: false,
        }),
        listCollectionWithCache<Record<string, any>>('pending_students', {
          bypassMemory: false,
        }),
      ]);

      if (mainRes.data?.allowSelfRegistration === false) {
        return sendJson(res, 403, {
          ok: false,
          blocked: true,
          error:
            'O treinador desativou novos cadastros no momento. Entre em contato diretamente com ele.',
        });
      }

      const payload = sanitizePendingPayload(pending);
      const usernameKey = normalizeUserKey(payload.user);
      const nameKey = normalizeNameKey(payload.name);

      if (!payload.id || !usernameKey) {
        return sendJson(res, 400, { error: 'Dados de cadastro inválidos.' });
      }

      const combinedPending = [
        ...(pendingRes.data || []),
        ...(Array.isArray(mainRes.data?.pending) ? mainRes.data.pending : []),
      ];
      const existingSameId = combinedPending.find((p: any) => String(p?.id || '') === payload.id);
      if (existingSameId) {
        return sendJson(res, 200, {
          ok: true,
          pending: sanitizePendingPayload(existingSameId),
          idempotent: true,
          firestoreSynced: false,
          kvSynced: true,
        });
      }

      const combinedStudents = [
        ...(studentsRes.data || []),
        ...(Array.isArray(mainRes.data?.students) ? mainRes.data.students : []),
      ];

      const takenInStudentsByUser = combinedStudents.some(
        (s: any) => normalizeUserKey(s?.user) === usernameKey
      );
      const takenInPendingByUser = combinedPending.some(
        (p: any) =>
          String(p?.id || '') !== payload.id && normalizeUserKey(p?.user) === usernameKey
      );

      if (takenInStudentsByUser) {
        return sendJson(res, 409, {
          ok: false,
          duplicate: true,
          reason: 'user_active',
          error: 'Este aluno já possui cadastro ativo. Faça login na aba "Aluno" ou recupere seu acesso com o treinador.',
        });
      }
      if (takenInPendingByUser) {
        return sendJson(res, 409, {
          ok: false,
          duplicate: true,
          reason: 'user_pending',
          error: 'Já existe uma solicitação de cadastro pendente para este usuário. Aguarde a aprovação do treinador.',
        });
      }

      if (nameKey.length >= 3) {
        const takenInStudentsByName = combinedStudents.some(
          (s: any) => normalizeNameKey(s?.name) === nameKey
        );
        if (takenInStudentsByName) {
          return sendJson(res, 409, {
            ok: false,
            duplicate: true,
            reason: 'name_active',
            error: 'Já existe um aluno cadastrado com este nome completo. Entre com seu usuário na aba "Aluno" ou fale com o treinador.',
          });
        }
        const takenInPendingByName = combinedPending.some(
          (p: any) =>
            String(p?.id || '') !== payload.id && normalizeNameKey(p?.name) === nameKey
        );
        if (takenInPendingByName) {
          return sendJson(res, 409, {
            ok: false,
            duplicate: true,
            reason: 'name_pending',
            error: 'Já existe uma solicitação de cadastro pendente com este nome completo. Aguarde a aprovação do treinador.',
          });
        }
      }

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
