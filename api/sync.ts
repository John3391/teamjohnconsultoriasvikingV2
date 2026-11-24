import {
  ApiRequest,
  ApiResponse,
  getQueryParam,
  listCollectionWithCache,
  readDocWithCache,
  readJsonBody,
  sendJson,
  writeDocWithCache,
} from './_lib/dbSync.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method === 'GET') {
    const studentId = getQueryParam(req, 'studentId').trim();
    const fresh = getQueryParam(req, 'fresh') === '1';

    const mainRes = await readDocWithCache<Record<string, any>>('team_config', 'main_store', {
      bypassMemory: fresh,
    });

    if (studentId) {
      const stRes = await readDocWithCache<Record<string, any>>('students', studentId, {
        bypassMemory: fresh,
      });
      const students = stRes.data ? [stRes.data] : [];
      return sendJson(res, mainRes.ok || stRes.ok ? 200 : 503, {
        ok: mainRes.ok || stRes.ok,
        mainStore: mainRes.data || null,
        students,
        scopedStudentId: studentId,
        source: stRes.source !== 'none' ? stRes.source : mainRes.source,
        quotaExceeded: Boolean(mainRes.quotaExceeded || stRes.quotaExceeded),
        syncedAt: new Date().toISOString(),
      });
    }

    const [studentsRes, pendingRes] = await Promise.all([
      listCollectionWithCache<Record<string, any>>('students', {
        bypassMemory: fresh,
      }),
      listCollectionWithCache<Record<string, any>>('pending_students', {
        bypassMemory: fresh,
      }),
    ]);
    return sendJson(res, mainRes.ok || studentsRes.ok || pendingRes.ok ? 200 : 503, {
      ok: mainRes.ok || studentsRes.ok || pendingRes.ok,
      mainStore: mainRes.data || null,
      students: studentsRes.data || [],
      pendingStudents: pendingRes.data || [],
      source: studentsRes.source !== 'none' ? studentsRes.source : mainRes.source,
      quotaExceeded: Boolean(mainRes.quotaExceeded || studentsRes.quotaExceeded || pendingRes.quotaExceeded),
      syncedAt: new Date().toISOString(),
    });
  }

  if (req.method === 'POST') {
    const body = await readJsonBody(req);
    const students: Record<string, any>[] = Array.isArray(body?.students) ? body.students : [];
    const mainStore: Record<string, any> | null =
      body?.mainStore && typeof body.mainStore === 'object' ? body.mainStore : null;

    const results: {
      syncedStudentIds: string[];
      mainSynced: boolean;
      firestoreSynced: boolean;
      kvSynced: boolean;
      quotaExceeded: boolean;
    } = {
      syncedStudentIds: [],
      mainSynced: false,
      firestoreSynced: false,
      kvSynced: false,
      quotaExceeded: false,
    };

    const skipFirestore = Boolean(body?.skipFirestore);
    for (const st of students) {
      if (!st || typeof st !== 'object' || !st.id) continue;
      const w = await writeDocWithCache('students', String(st.id), st, { skipFirestore });
      if (w.ok) results.syncedStudentIds.push(String(st.id));
      if (w.firestoreSynced) results.firestoreSynced = true;
      if (w.kvSynced) results.kvSynced = true;
      if (w.quotaExceeded) results.quotaExceeded = true;
    }

    if (mainStore) {
      const wMain = await writeDocWithCache('team_config', 'main_store', mainStore, {
        skipFirestore,
      });
      results.mainSynced = wMain.ok;
      if (wMain.firestoreSynced) results.firestoreSynced = true;
      if (wMain.kvSynced) results.kvSynced = true;
      if (wMain.quotaExceeded) results.quotaExceeded = true;
    }

    const overallOk =
      results.syncedStudentIds.length === students.length && (!mainStore || results.mainSynced);

    return sendJson(res, overallOk ? 200 : 503, {
      ok: overallOk,
      ...results,
      syncedAt: new Date().toISOString(),
    });
  }

  return sendJson(res, 405, { error: 'Método não permitido.' });
}
