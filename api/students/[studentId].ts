import {
  ApiRequest,
  ApiResponse,
  getQueryParam,
  readDocWithCache,
  readJsonBody,
  sendJson,
  writeDocWithCache,
} from '../_lib/dbSync.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  const studentId = getQueryParam(req, 'studentId').trim();
  if (!studentId) {
    return sendJson(res, 400, { error: 'studentId é obrigatório.' });
  }

  if (req.method === 'GET') {
    const bypass = getQueryParam(req, 'fresh') === '1';
    const result = await readDocWithCache<Record<string, any>>('students', studentId, {
      bypassMemory: bypass,
    });
    return sendJson(res, result.ok || result.data ? 200 : 503, {
      ok: result.ok,
      studentId,
      student: result.data || null,
      updatedAt: result.data?.updatedAt || null,
      source: result.source,
      quotaExceeded: Boolean(result.quotaExceeded),
    });
  }

  if (req.method === 'PUT' || req.method === 'POST') {
    const body = await readJsonBody(req);
    const incomingStudent = body?.student || (body?.id === studentId ? body : null);
    if (!incomingStudent || typeof incomingStudent !== 'object') {
      return sendJson(res, 400, { error: 'Dados do aluno inválidos.' });
    }

    const nowIso = new Date().toISOString();
    const payload = {
      ...incomingStudent,
      id: studentId,
      updatedAt: incomingStudent.updatedAt || nowIso,
    };

    const skipFirestore = Boolean(body?.skipFirestore);
    const writeRes = await writeDocWithCache('students', studentId, payload, { skipFirestore });
    return sendJson(res, writeRes.ok ? 200 : 503, {
      ok: writeRes.ok,
      studentId,
      updatedAt: payload.updatedAt,
      firestoreSynced: writeRes.firestoreSynced,
      kvSynced: writeRes.kvSynced,
      quotaExceeded: Boolean(writeRes.quotaExceeded),
      error: writeRes.error,
    });
  }

  return sendJson(res, 405, { error: 'Método não permitido.' });
}
