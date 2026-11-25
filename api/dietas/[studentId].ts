import {
  ApiRequest,
  ApiResponse,
  getQueryParam,
  handlePreflight,
  readDocWithCache,
  readJsonBody,
  sendJson,
  writeDocWithCache,
} from '../_lib/dbSync.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (handlePreflight(req, res)) return;

  try {
    const studentId = getQueryParam(req, 'studentId').trim();
    if (!studentId) {
      return sendJson(res, 400, { error: 'studentId é obrigatório.' });
    }

    if (req.method === 'GET') {
      const actorRole = String(req.headers['x-actor-role'] || getQueryParam(req, 'role') || '').trim();
      const actorStudentId = String(
        req.headers['x-student-id'] || getQueryParam(req, 'actorStudentId') || ''
      ).trim();

      if (actorRole === 'a' && actorStudentId && actorStudentId !== studentId) {
        return sendJson(res, 403, { error: 'Acesso negado ao plano nutricional de outro aluno.' });
      }

      const result = await readDocWithCache<Record<string, any>>('students', studentId);
      const dietPlan = result.data?.dietPlan || null;
      return sendJson(res, result.ok || dietPlan ? 200 : 503, {
        ok: result.ok,
        studentId,
        dietPlan,
        updatedAt: dietPlan?.updatedAt || result.data?.updatedAt || null,
        source: result.source,
        quotaExceeded: Boolean(result.quotaExceeded),
      });
    }

    if (req.method === 'PUT' || req.method === 'POST') {
      const body = await readJsonBody(req);
      const actorRole = String(req.headers['x-actor-role'] || body?.actorRole || '').trim();
      if (actorRole === 'a') {
        return sendJson(res, 403, {
          error: 'Apenas o treinador pode editar ou publicar a dieta prescrita.',
        });
      }

      const incomingPlan = body?.dietPlan;
      if (!incomingPlan || typeof incomingPlan !== 'object' || !Array.isArray(incomingPlan.meals)) {
        return sendJson(res, 400, { error: 'Estrutura de dietPlan inválida.' });
      }

      const existingRes = await readDocWithCache<Record<string, any>>('students', studentId);
      const existingStudent = existingRes.data;
      if (!existingStudent) {
        return sendJson(res, 404, { error: 'Aluno não encontrado no banco para atualizar dieta.' });
      }

      const nowIso = new Date().toISOString();
      const prevPlan = existingStudent.dietPlan;
      const nextVersion = Math.max(
        Number(incomingPlan.currentVersion) || 1,
        Number(prevPlan?.currentVersion) || 1
      );

      const sanitizedPlan = {
        ...incomingPlan,
        currentVersion: nextVersion,
        updatedAt: nowIso,
        auditLog:
          Array.isArray(incomingPlan.auditLog) && incomingPlan.auditLog.length > 0
            ? incomingPlan.auditLog.slice(0, 20)
            : prevPlan?.auditLog || [],
        versions:
          Array.isArray(incomingPlan.versions) && incomingPlan.versions.length > 0
            ? incomingPlan.versions.slice(0, 8)
            : prevPlan?.versions || [],
      };

      const updatedStudent = {
        ...existingStudent,
        dietPlan: sanitizedPlan,
        updatedAt: nowIso,
      };

      const writeRes = await writeDocWithCache('students', studentId, updatedStudent);
      return sendJson(res, writeRes.ok ? 200 : 503, {
        ok: writeRes.ok,
        studentId,
        dietPlan: sanitizedPlan,
        updatedAt: nowIso,
        firestoreSynced: writeRes.firestoreSynced,
        kvSynced: writeRes.kvSynced,
        quotaExceeded: Boolean(writeRes.quotaExceeded),
      });
    }

    return sendJson(res, 405, { error: 'Método não permitido.' });
  } catch (err: any) {
    return sendJson(res, 500, {
      ok: false,
      error: err?.message || 'Erro interno ao processar dieta.',
    });
  }
}
