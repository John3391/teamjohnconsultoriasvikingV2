import {
  ApiRequest,
  ApiResponse,
  getQueryParam,
  handlePreflight,
  listCollectionWithCache,
  readDocWithCache,
  readJsonBody,
  runWithConcurrency,
  sendJson,
  writeDocWithCache,
} from './_lib/dbSync.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (handlePreflight(req, res)) return;

  try {
    if (req.method === 'GET') {
      const studentId = getQueryParam(req, 'studentId').trim();
      const fresh = getQueryParam(req, 'fresh') === '1';

      if (studentId) {
        const [mainRes, stRes] = await Promise.all([
          readDocWithCache<Record<string, any>>('team_config', 'main_store', {
            bypassMemory: fresh,
          }),
          readDocWithCache<Record<string, any>>('students', studentId, {
            bypassMemory: fresh,
          }),
        ]);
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

      const [mainRes, studentsRes, pendingRes] = await Promise.all([
        readDocWithCache<Record<string, any>>('team_config', 'main_store', {
          bypassMemory: fresh,
        }),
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
        quotaExceeded: Boolean(
          mainRes.quotaExceeded || studentsRes.quotaExceeded || pendingRes.quotaExceeded
        ),
        syncedAt: new Date().toISOString(),
      });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const rawStudents: Record<string, any>[] = Array.isArray(body?.students)
        ? body.students
        : [];
      const validStudents = rawStudents.filter(
        (st): st is Record<string, any> => Boolean(st && typeof st === 'object' && st.id)
      );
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
      const [studentWriteResults, mainWriteResult] = await Promise.all([
        runWithConcurrency(validStudents, 5, async (st) => ({
          id: String(st.id),
          res: await writeDocWithCache('students', String(st.id), st, { skipFirestore }),
        })),
        mainStore
          ? writeDocWithCache('team_config', 'main_store', mainStore, { skipFirestore })
          : Promise.resolve(null),
      ]);

      for (const item of studentWriteResults) {
        if (item.res.ok) results.syncedStudentIds.push(item.id);
        if (item.res.firestoreSynced) results.firestoreSynced = true;
        if (item.res.kvSynced) results.kvSynced = true;
        if (item.res.quotaExceeded) results.quotaExceeded = true;
      }

      if (mainWriteResult) {
        results.mainSynced = mainWriteResult.ok;
        if (mainWriteResult.firestoreSynced) results.firestoreSynced = true;
        if (mainWriteResult.kvSynced) results.kvSynced = true;
        if (mainWriteResult.quotaExceeded) results.quotaExceeded = true;
      }

      const overallOk =
        results.syncedStudentIds.length === validStudents.length &&
        (!mainStore || results.mainSynced);

      return sendJson(res, overallOk ? 200 : 503, {
        ok: overallOk,
        ...results,
        syncedAt: new Date().toISOString(),
      });
    }

    return sendJson(res, 405, { error: 'Método não permitido.' });
  } catch (err: any) {
    return sendJson(res, 500, {
      ok: false,
      error: err?.message || 'Erro interno ao sincronizar dados.',
    });
  }
}
