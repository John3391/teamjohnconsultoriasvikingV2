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
} from '../_lib/dbSync.ts';

const getUtf8Bytes = (text: string): number => Buffer.byteLength(text, 'utf8');

function sanitizeStudentForFirestore(
  raw: Record<string, any>,
  studentId: string
): Record<string, any> {
  const clean = JSON.parse(JSON.stringify(raw)) as Record<string, any>;
  delete clean.rosterSummaryOnly;

  const cleanRm: Record<string, number> = {};
  if (clean.rm && typeof clean.rm === 'object') {
    for (const [k, v] of Object.entries(clean.rm)) {
      const num = Number(v);
      if (Number.isFinite(num) && num >= 0) {
        cleanRm[String(k).slice(0, 60)] = num;
      }
    }
  }
  if (Object.keys(cleanRm).length === 0) {
    cleanRm.Agachamento = 100;
    cleanRm.Supino = 70;
    cleanRm.Terra = 120;
  }

  const nowIso = new Date().toISOString();
  const name = String(clean.name || '').trim().slice(0, 100) || 'Aluno';
  const user =
    String(clean.user || '').trim().replace(/^@+/, '').toLowerCase().slice(0, 50) ||
    name.split(' ')[0].toLowerCase().slice(0, 50) ||
    studentId.slice(0, 50);
  const mod = String(clean.mod || 'Powerlifting').trim().slice(0, 50) || 'Powerlifting';

  const out: Record<string, any> = {
    ...clean,
    id: studentId.slice(0, 128),
    name,
    user,
    mod,
    rm: cleanRm,
    updatedAt: clean.updatedAt || nowIso,
  };

  if (out.ph !== undefined && out.ph !== null) {
    out.ph = String(out.ph).slice(0, 128);
  }
  if (out.division !== undefined && out.division !== null) {
    out.division = String(out.division).slice(0, 30);
  }
  if (out.email !== undefined && out.email !== null) {
    out.email = String(out.email).slice(0, 160);
  }
  if (out.phone !== undefined && out.phone !== null) {
    out.phone = String(out.phone).slice(0, 40);
  }
  if (typeof out.photo === 'string') {
    if (out.photo.length > 480_000) out.photo = null;
  } else if (out.photo !== null && out.photo !== undefined) {
    out.photo = null;
  }
  if (Array.isArray(out.tags)) {
    out.tags = out.tags.slice(0, 50).map((t: any) => String(t ?? '').slice(0, 60));
  }
  if (Array.isArray(out.weeks)) {
    out.weeks = out.weeks.slice(-200);
  }
  if (Array.isArray(out.logs)) {
    out.logs = out.logs.slice(-5000);
  }

  try {
    const SAFE_UTF8_TARGET = 840_000;
    const measureBytes = () => getUtf8Bytes(JSON.stringify(out));
    if (measureBytes() > SAFE_UTF8_TARGET) {
      if (out.dietPlan && typeof out.dietPlan === 'object') {
        if (Array.isArray(out.dietPlan.versions)) out.dietPlan.versions = out.dietPlan.versions.slice(0, 2);
        if (Array.isArray(out.dietPlan.auditLog)) out.dietPlan.auditLog = out.dietPlan.auditLog.slice(0, 5);
      }
      if (Array.isArray(out.workoutDeliveryNotifications)) {
        out.workoutDeliveryNotifications = out.workoutDeliveryNotifications.slice(0, 5);
      }
      if (Array.isArray(out.weeks)) {
        out.weeks = out.weeks.map((w: any) =>
          w && Array.isArray(w.activityLog) && w.activityLog.length > 5
            ? { ...w, activityLog: w.activityLog.slice(0, 5) }
            : w
        );
      }
      if (Array.isArray(out.habitLogs) && out.habitLogs.length > 60) out.habitLogs = out.habitLogs.slice(-60);
      if (Array.isArray(out.mealLogs) && out.mealLogs.length > 60) out.mealLogs = out.mealLogs.slice(-60);
      if (Array.isArray(out.bwLogs) && out.bwLogs.length > 120) out.bwLogs = out.bwLogs.slice(-120);
      if (out.pay && Array.isArray(out.pay.hist) && out.pay.hist.length > 24) out.pay.hist = out.pay.hist.slice(-24);
      if (Array.isArray(out.athleteNotes) && out.athleteNotes.length > 15) out.athleteNotes = out.athleteNotes.slice(0, 15);
      if (Array.isArray(out.loadChangeLogs) && out.loadChangeLogs.length > 25) out.loadChangeLogs = out.loadChangeLogs.slice(0, 25);
    }
    for (const maxLogs of [500, 250, 100, 50]) {
      if (measureBytes() <= SAFE_UTF8_TARGET) break;
      if (Array.isArray(out.logs) && out.logs.length > maxLogs) {
        out.logs = out.logs.slice(-maxLogs);
      }
    }
    if (measureBytes() > SAFE_UTF8_TARGET && out.dietPlan && typeof out.dietPlan === 'object') {
      out.dietPlan = { ...out.dietPlan, versions: [], auditLog: [] };
    }
    if (measureBytes() > SAFE_UTF8_TARGET && Array.isArray(out.weeks)) {
      out.weeks = out.weeks.map((w: any) =>
        w && Array.isArray(w.activityLog) && w.activityLog.length > 0 ? { ...w, activityLog: [] } : w
      );
    }
    for (const maxWeeks of [24, 12, 6]) {
      if (measureBytes() <= SAFE_UTF8_TARGET) break;
      if (Array.isArray(out.weeks) && out.weeks.length > maxWeeks) {
        out.weeks = out.weeks.slice(-maxWeeks);
      }
    }
    if (
      typeof out.photo === 'string' &&
      out.photo.startsWith('data:image/') &&
      out.photo.length > 80_000 &&
      measureBytes() > 940_000
    ) {
      out.photo = null;
    }
  } catch {}

  return out;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (handlePreflight(req, res)) return;

  try {
    const studentId = getQueryParam(req, 'studentId').trim();
    if (!studentId) {
      return sendJson(res, 400, { error: 'studentId é obrigatório.' });
    }

    if (req.method === 'GET') {
      const bypass = getQueryParam(req, 'fresh') === '1';
      const result = await readDocWithCache<Record<string, any>>('students', studentId, {
        bypassMemory: bypass,
      });
      let resolvedStudent = result.data || null;
      let resolvedSource = result.source;
      let resolvedOk = result.ok;
      let resolvedQuota = Boolean(result.quotaExceeded);

      if (!resolvedStudent || resolvedStudent.rosterSummaryOnly) {
        const normKey = studentId.replace(/^@+/, '').toLowerCase();
        const colRes = await listCollectionWithCache<Record<string, any>>('students', {
          bypassMemory: bypass,
        });
        if (colRes.quotaExceeded) resolvedQuota = true;
        if (colRes.ok) resolvedOk = true;
        const matchedInCol = (colRes.data || []).find(
          (s) =>
            s &&
            !s.rosterSummaryOnly &&
            (String(s.id || '').toLowerCase() === normKey ||
              String(s.user || '').trim().replace(/^@+/, '').toLowerCase() === normKey)
        );
        if (matchedInCol) {
          resolvedStudent = matchedInCol;
          resolvedSource = colRes.source;
        } else {
          const mainRes = await readDocWithCache<Record<string, any>>('team_config', 'main_store', {
            bypassMemory: bypass,
          });
          if (mainRes.quotaExceeded) resolvedQuota = true;
          if (mainRes.ok) resolvedOk = true;
          const matchedInMain = Array.isArray(mainRes.data?.students)
            ? mainRes.data.students.find(
                (s: any) =>
                  s &&
                  (String(s.id || '').toLowerCase() === normKey ||
                    String(s.user || '').trim().replace(/^@+/, '').toLowerCase() === normKey)
              )
            : null;
          if (matchedInMain?.id) {
            const matchedId = String(matchedInMain.id);
            if (!matchedInMain.rosterSummaryOnly) {
              resolvedStudent = matchedInMain;
              resolvedSource = mainRes.source;
            } else {
              const fullRes = await readDocWithCache<Record<string, any>>('students', matchedId, {
                bypassMemory: bypass,
              });
              if (fullRes.quotaExceeded) resolvedQuota = true;
              if (fullRes.data && !fullRes.data.rosterSummaryOnly) {
                resolvedStudent = fullRes.data;
                resolvedSource = fullRes.source;
              } else if (!resolvedStudent) {
                resolvedStudent = matchedInMain;
                resolvedSource = mainRes.source;
              }
            }
          }
        }
      }

      const resolvedStudentId = String(resolvedStudent?.id || studentId);
      return sendJson(res, resolvedOk || resolvedStudent ? 200 : 503, {
        ok: resolvedOk,
        studentId: resolvedStudentId,
        student: resolvedStudent,
        updatedAt: resolvedStudent?.updatedAt || null,
        source: resolvedSource,
        quotaExceeded: resolvedQuota,
      });
    }

    if (req.method === 'PUT' || req.method === 'POST') {
      const body = await readJsonBody(req);
      const incomingStudent = body?.student || (body?.id === studentId ? body : null);
      if (!incomingStudent || typeof incomingStudent !== 'object') {
        return sendJson(res, 400, { error: 'Dados do aluno inválidos.' });
      }
      if (incomingStudent.rosterSummaryOnly) {
        return sendJson(res, 400, {
          error: 'Resumo leve não pode sobrescrever os treinos completos do aluno.',
        });
      }

      const payload = sanitizeStudentForFirestore(incomingStudent, studentId);
      try {
        const existing = await readDocWithCache<Record<string, any>>('students', studentId, {
          bypassMemory: true,
        });
        if (existing.data) {
          if (!existing.data.rosterSummaryOnly) {
            const existingTs = Date.parse(String(existing.data.updatedAt || ''));
            const incomingTs = Date.parse(String(payload.updatedAt || ''));
            const existingLogsLen = Array.isArray(existing.data.logs) ? existing.data.logs.length : 0;
            const incomingLogsLen = Array.isArray(payload.logs) ? payload.logs.length : 0;
            const existingWeeksLen = Array.isArray(existing.data.weeks) ? existing.data.weeks.length : 0;
            const incomingWeeksLen = Array.isArray(payload.weeks) ? payload.weeks.length : 0;
            const wouldLoseData =
              incomingLogsLen < existingLogsLen ||
              (incomingWeeksLen === 0 && existingWeeksLen > 0);
            if (
              Number.isFinite(existingTs) &&
              Number.isFinite(incomingTs) &&
              existingTs - incomingTs > 60_000 &&
              wouldLoseData
            ) {
              return sendJson(res, 200, {
                ok: true,
                studentId,
                updatedAt: existing.data.updatedAt,
                firestoreSynced: false,
                kvSynced: true,
                quotaExceeded: false,
                preservedNewer: true,
              });
            }
          }
          if (!payload.photo && typeof existing.data.photo === 'string') {
            payload.photo = existing.data.photo;
          }
        }
      } catch {}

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

    if (req.method === 'DELETE') {
      const skipFirestore = getQueryParam(req, 'skipFirestore') === '1';
      const delRes = await deleteDocWithCache('students', studentId, { skipFirestore });
      return sendJson(res, delRes.ok ? 200 : 503, {
        ok: delRes.ok,
        studentId,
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
      error: err?.message || 'Erro interno ao processar aluno.',
    });
  }
}
