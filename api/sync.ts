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

function buildSlimStudentSummary(st: Record<string, any>): Record<string, any> {
  return {
    id: st.id,
    name: st.name || 'Aluno',
    user: st.user || '',
    ph: st.ph || '',
    mod: st.mod || 'Powerlifting',
    ...(st.division ? { division: st.division } : {}),
    ...(Array.isArray(st.tags) && st.tags.length > 0 ? { tags: st.tags.slice(0, 15) } : {}),
    bw: typeof st.bw === 'number' ? st.bw : 80,
    rm: st.rm && typeof st.rm === 'object' ? st.rm : { Agachamento: 0, Supino: 0, Terra: 0 },
    ...(st.rmTargets ? { rmTargets: st.rmTargets } : {}),
    ...(st.pay ? { pay: st.pay } : {}),
    ...(st.seen ? { seen: st.seen } : {}),
    ...(st.ps ? { ps: st.ps } : {}),
    ...(st.lastWorkoutDate ? { lastWorkoutDate: st.lastWorkoutDate } : {}),
    ...(st.lastWorkoutTime ? { lastWorkoutTime: st.lastWorkoutTime } : {}),
    ...(typeof st.mustChangePassword === 'boolean' ? { mustChangePassword: st.mustChangePassword } : {}),
    ...(st.tempPasswordPreview ? { tempPasswordPreview: st.tempPasswordPreview } : {}),
    ...(st.tempPasswordUpdatedAt ? { tempPasswordUpdatedAt: st.tempPasswordUpdatedAt } : {}),
    ...(st.passwordUpdatedAt ? { passwordUpdatedAt: st.passwordUpdatedAt } : {}),
    ...(st.passwordNote ? { passwordNote: st.passwordNote } : {}),
    ...(st.phone ? { phone: st.phone } : {}),
    ...(st.email ? { email: st.email } : {}),
    ...(st.accessToken ? { accessToken: st.accessToken } : {}),
    ...(typeof st.blocked === 'boolean' ? { blocked: st.blocked } : {}),
    ...(st.overdueMessage ? { overdueMessage: st.overdueMessage } : {}),
    ...(st.updatedAt ? { updatedAt: st.updatedAt } : {}),
    photo: null,
    weeks: [],
    logs: [],
    rosterSummaryOnly: true,
  };
}

function buildCompactMainForFirestore(mainStore: Record<string, any>): Record<string, any> {
  const rawStudents = Array.isArray(mainStore?.students) ? mainStore.students : [];
  const studentIds = Array.from(
    new Set([
      ...(Array.isArray(mainStore?.studentIds) ? mainStore.studentIds : []),
      ...rawStudents.map((s: any) => s?.id).filter(Boolean),
    ])
  ).map((id) => String(id));

  const slimStudents = rawStudents
    .filter((s: any) => s && s.id)
    .map((s: any) => buildSlimStudentSummary(s));

  const payload: Record<string, any> = {
    ...mainStore,
    studentIds,
    students: slimStudents,
  };

  if (JSON.stringify(payload).length > 750_000) {
    payload.students = slimStudents.map((s: any) => ({
      id: s.id,
      name: s.name,
      user: s.user,
      ph: s.ph,
      mod: s.mod,
      rm: s.rm,
      updatedAt: s.updatedAt,
      photo: null,
      weeks: [],
      logs: [],
      rosterSummaryOnly: true,
    }));
  }
  return payload;
}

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

      const mergedMap = new Map<string, Record<string, any>>();
      const upsertStudent = (st: Record<string, any> | null | undefined) => {
        if (!st?.id) return;
        const sid = String(st.id);
        const existing = mergedMap.get(sid);
        const incomingIsSummary = Boolean(st.rosterSummaryOnly);
        const existingIsFull = Boolean(existing && !existing.rosterSummaryOnly);
        if (existingIsFull && incomingIsSummary) return;
        if (!existing || (!existingIsFull && !incomingIsSummary) || String(st.updatedAt || '') >= String(existing.updatedAt || '')) {
          mergedMap.set(sid, st);
        }
      };

      if (Array.isArray(mainRes.data?.students)) {
        mainRes.data.students.forEach(upsertStudent);
      }
      (studentsRes.data || []).forEach(upsertStudent);

      const candidateIds = Array.from(
        new Set([
          ...(Array.isArray(mainRes.data?.studentIds) ? mainRes.data.studentIds : []),
          ...(Array.isArray(mainRes.data?.students) ? mainRes.data.students.map((s: any) => s?.id).filter(Boolean) : []),
          ...Array.from(mergedMap.keys()),
        ])
      ).map((id) => String(id));

      const idsToHydrate = candidateIds.filter((id) => {
        const cur = mergedMap.get(id);
        return !cur || Boolean(cur.rosterSummaryOnly);
      });

      if (idsToHydrate.length > 0 && !mainRes.quotaExceeded) {
        const fetched = await runWithConcurrency(idsToHydrate, 8, async (id) => ({
          id,
          res: await readDocWithCache<Record<string, any>>('students', id, { bypassMemory: fresh }),
        }));
        for (const item of fetched) {
          if (item.res.ok && item.res.data && !item.res.data.rosterSummaryOnly) {
            upsertStudent(item.res.data);
          }
        }
      }

      const finalStudents = Array.from(mergedMap.values());
      const finalPending =
        (pendingRes.data && pendingRes.data.length > 0)
          ? pendingRes.data
          : Array.isArray(mainRes.data?.pending)
          ? mainRes.data.pending
          : [];

      return sendJson(res, mainRes.ok || studentsRes.ok || pendingRes.ok || finalStudents.length > 0 ? 200 : 503, {
        ok: mainRes.ok || studentsRes.ok || pendingRes.ok || finalStudents.length > 0,
        mainStore: mainRes.data
          ? {
              ...mainRes.data,
              studentIds: finalStudents.map((s) => String(s.id)),
              students: finalStudents,
            }
          : null,
        students: finalStudents,
        pendingStudents: finalPending,
        source: finalStudents.length > 0 ? 'firestore' : mainRes.source,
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
      const mainForFirestore = mainStore ? buildCompactMainForFirestore(mainStore) : null;
      const [studentWriteResults, mainWriteResult] = await Promise.all([
        runWithConcurrency(validStudents, 5, async (st) => ({
          id: String(st.id),
          res: await writeDocWithCache('students', String(st.id), st, { skipFirestore }),
        })),
        mainForFirestore
          ? writeDocWithCache('team_config', 'main_store', mainForFirestore, { skipFirestore })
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
