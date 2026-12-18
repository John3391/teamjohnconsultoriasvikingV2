import {
  ApiRequest,
  ApiResponse,
  deleteDocWithCache,
  getQueryParam,
  getServerFirestoreQuotaUsage,
  handlePreflight,
  hasDurableKvStore,
  listCollectionWithCache,
  readDocWithCache,
  readJsonBody,
  runWithConcurrency,
  sendJson,
  writeDocWithCache,
} from './_lib/dbSync.ts';

function getExerciseDocId(name: string): string {
  const clean = String(name || '').trim();
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const slug = clean
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return `ex_${slug || 'item'}_${(hash >>> 0).toString(36)}`;
}

function sanitizeExerciseDoc(ex: Record<string, any>): Record<string, any> | null {
  const n = String(ex?.n || '').trim().slice(0, 100);
  const g = String(ex?.g || 'Pernas').trim().slice(0, 50);
  if (!n || !g) return null;
  const id = String(ex?.id || '').trim() || getExerciseDocId(n);
  const out: Record<string, any> = { ...ex, id, n, g };
  for (const key of Object.keys(out)) {
    if (out[key] === undefined) delete out[key];
  }
  return out;
}

function sanitizeTemplateDoc(tpl: Record<string, any>): Record<string, any> | null {
  const id = String(tpl?.id || '').trim().slice(0, 128);
  const name = String(tpl?.name || '').trim().slice(0, 120);
  if (!id || !name) return null;
  const clean = JSON.parse(JSON.stringify(tpl)) as Record<string, any>;
  delete clean.templateSummaryOnly;
  const weeks = Array.isArray(clean.weeks) ? clean.weeks.slice(0, 52) : [];
  return {
    ...clean,
    id,
    name,
    weeksCount: typeof clean.weeksCount === 'number' ? clean.weeksCount : weeks.length,
    weeks,
    updatedAt: String(clean.updatedAt || new Date().toISOString()).slice(0, 64),
  };
}

const getUtf8Bytes = (text: string): number => Buffer.byteLength(text, 'utf8');

function sanitizeStudentDoc(st: Record<string, any>): Record<string, any> | null {
  if (!st || typeof st !== 'object' || st.rosterSummaryOnly) return null;
  const id = String(st.id || '').trim().slice(0, 128);
  if (!id) return null;
  const clean = JSON.parse(JSON.stringify(st)) as Record<string, any>;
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
  const name = String(clean.name || '').trim().slice(0, 100) || 'Aluno';
  const user =
    String(clean.user || '').trim().replace(/^@+/, '').toLowerCase().slice(0, 50) ||
    name.split(' ')[0].toLowerCase().slice(0, 50) ||
    id.slice(0, 50);
  const mod = String(clean.mod || 'Powerlifting').trim().slice(0, 50) || 'Powerlifting';
  const out: Record<string, any> = {
    ...clean,
    id,
    name,
    user,
    mod,
    rm: cleanRm,
    updatedAt: clean.updatedAt || new Date().toISOString(),
  };
  if (out.ph !== undefined && out.ph !== null) out.ph = String(out.ph).slice(0, 128);
  if (out.division !== undefined && out.division !== null) out.division = String(out.division).slice(0, 30);
  if (out.email !== undefined && out.email !== null) out.email = String(out.email).slice(0, 160);
  if (out.phone !== undefined && out.phone !== null) out.phone = String(out.phone).slice(0, 40);
  if (typeof out.photo === 'string') {
    if (out.photo.length > 480_000) out.photo = null;
  } else if (out.photo !== null && out.photo !== undefined) {
    out.photo = null;
  }
  if (Array.isArray(out.tags)) out.tags = out.tags.slice(0, 50).map((t: any) => String(t ?? '').slice(0, 60));
  if (Array.isArray(out.weeks)) out.weeks = out.weeks.slice(-200);
  if (Array.isArray(out.logs)) out.logs = out.logs.slice(-5000);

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

function normalizeStudentKeyValue(value: unknown): string {
  return String(value || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function studentRichness(st: Record<string, any>): number {
  let score = st.rosterSummaryOnly ? 0 : 1_000_000;
  score += Array.isArray(st.logs) ? Math.min(st.logs.length, 5000) * 100 : 0;
  score += Array.isArray(st.weeks) ? st.weeks.length * 10 : 0;
  score += st.dietPlan ? 6 : 0;
  score += st.photo ? 2 : 0;
  return score;
}

function dedupeStudentRecords(
  students: Record<string, any>[]
): { students: Record<string, any>[]; duplicateIds: string[] } {
  const byId = new Map<string, Record<string, any>>();
  const idByUser = new Map<string, string>();
  const idByName = new Map<string, string>();
  const duplicateIds = new Set<string>();

  for (const raw of students) {
    const st = sanitizeStudentDoc(raw);
    if (!st) continue;
    const id = String(st.id);
    const user = normalizeStudentKeyValue(st.user).replace(/^@+/, '');
    const name = normalizeStudentKeyValue(st.name);

    const sameId = byId.get(id);
    if (sameId) {
      const winner =
        studentRichness(st) > studentRichness(sameId) ||
        (studentRichness(st) === studentRichness(sameId) &&
          String(st.updatedAt || '') >= String(sameId.updatedAt || ''))
          ? st
          : sameId;
      byId.set(id, winner);
      continue;
    }

    const conflictId =
      (user && idByUser.get(user)) ||
      (name && !st.allowDuplicateName ? idByName.get(name) : undefined);
    if (conflictId && conflictId !== id) {
      const conflict = byId.get(conflictId);
      if (conflict && (Boolean(user && idByUser.get(user)) || !conflict.allowDuplicateName)) {
        const conflictWins =
          studentRichness(conflict) > studentRichness(st) ||
          (studentRichness(conflict) === studentRichness(st) &&
            String(conflict.updatedAt || '') >= String(st.updatedAt || ''));
        const loserId = conflictWins ? id : conflictId;
        duplicateIds.add(loserId);
        if (conflictWins) continue;
        byId.delete(conflictId);
      }
    }

    byId.set(id, st);
    if (user) idByUser.set(user, id);
    if (name && !st.allowDuplicateName) idByName.set(name, id);
  }

  return { students: Array.from(byId.values()), duplicateIds: Array.from(duplicateIds) };
}

function buildSlimStudentSummary(st: Record<string, any>): Record<string, any> {
  return {
    id: st.id,
    name: st.name || 'Aluno',
    user: st.user || '',
    ph: st.ph || '',
    mod: st.mod || 'Powerlifting',
    ...(st.division ? { division: st.division } : {}),
    ...(Array.isArray(st.tags) && st.tags.length > 0 ? { tags: st.tags.slice(0, 10) } : {}),
    bw: typeof st.bw === 'number' ? st.bw : 80,
    rm: st.rm && typeof st.rm === 'object' ? st.rm : { Agachamento: 0, Supino: 0, Terra: 0 },
    ...(st.rmTargets ? { rmTargets: st.rmTargets } : {}),
    ...(st.pay
      ? {
          pay: {
            ...st.pay,
            hist: Array.isArray(st.pay.hist) ? st.pay.hist.slice(-6) : [],
          },
        }
      : {}),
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
    photo:
      typeof st.photo === 'string' && st.photo.trim()
        ? !st.photo.startsWith('data:')
          ? st.photo.length <= 2000
            ? st.photo
            : null
          : st.photo.length <= 60_000
          ? st.photo
          : null
        : null,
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

  const slimTemplates = Array.isArray(mainStore?.templates)
    ? mainStore.templates.map((tpl: any) =>
        tpl && tpl.id
          ? {
              id: tpl.id,
              name: tpl.name,
              modality: tpl.modality,
              phase: tpl.phase,
              weeksCount: Array.isArray(tpl.weeks) ? tpl.weeks.length : tpl.weeksCount || 0,
              tags: tpl.tags,
              updatedAt: tpl.updatedAt,
              weeks: [],
              templateSummaryOnly: true,
            }
          : tpl
      )
    : undefined;

  const safeName =
    String(mainStore?.name || 'Team John Consultorias').trim().slice(0, 100) ||
    'Team John Consultorias';
  const boundedStudentIds = studentIds.slice(0, 1000);
  const boundedStudents = slimStudents.slice(0, 1000);
  const boundedPending = Array.isArray(mainStore?.pending)
    ? mainStore.pending.slice(0, 500)
    : undefined;

  const payload: Record<string, any> = {
    ...mainStore,
    name: safeName,
    studentIds: boundedStudentIds,
    students: boundedStudents,
    ...(boundedPending !== undefined ? { pending: boundedPending } : {}),
    ...(slimTemplates ? { templates: slimTemplates } : {}),
  };

  if (getUtf8Bytes(JSON.stringify(payload)) > 550_000) {
    payload.students = slimStudents.map((s: any) => ({
      id: s.id,
      name: s.name,
      user: s.user,
      ph: s.ph,
      mod: s.mod,
      bw: s.bw,
      rm: s.rm,
      ...(s.accessToken ? { accessToken: s.accessToken } : {}),
      ...(typeof s.blocked === 'boolean' ? { blocked: s.blocked } : {}),
      ...(typeof s.mustChangePassword === 'boolean' ? { mustChangePassword: s.mustChangePassword } : {}),
      updatedAt: s.updatedAt,
      photo: typeof s.photo === 'string' && !s.photo.startsWith('data:') ? s.photo : null,
      weeks: [],
      logs: [],
      rosterSummaryOnly: true,
    }));
  }
  if (getUtf8Bytes(JSON.stringify(payload)) > 650_000 && Array.isArray(payload.lib)) {
    payload.lib = payload.lib.map((ex: any) => {
      if (ex && typeof ex.im === 'string' && ex.im.startsWith('data:image/')) {
        const { im: _droppedIm, ...rest } = ex;
        return rest;
      }
      return ex;
    });
  }
  if (getUtf8Bytes(JSON.stringify(payload)) > 780_000) {
    payload.students = slimStudents.map((s: any) => ({
      id: s.id,
      name: s.name,
      user: s.user,
      ph: s.ph,
      mod: s.mod,
      rm: { Agachamento: 0, Supino: 0, Terra: 0 },
      updatedAt: s.updatedAt,
      photo: typeof s.photo === 'string' && !s.photo.startsWith('data:') ? s.photo : null,
      weeks: [],
      logs: [],
      rosterSummaryOnly: true,
    }));
  }
  return payload;
}

function mergeExerciseLibraryLists(
  mainData: Record<string, any> | null | undefined,
  dedicatedExercises: Record<string, any>[],
  extraExercises: Record<string, any>[] = [],
  deletedExIds: string[] = []
): { lib: Record<string, any>[]; removedLibNames: string[] } {
  const deletedExIdSet = new Set(deletedExIds.map((id) => String(id || '').trim()).filter(Boolean));
  const extraNames = new Set(
    extraExercises.map((ex) => String(ex?.n || '').trim()).filter(Boolean)
  );
  const removedLibSet = new Set<string>(
    Array.isArray(mainData?.removedLibNames)
      ? mainData.removedLibNames
          .map((n: any) => String(n || '').trim())
          .filter((n: string) => Boolean(n) && !extraNames.has(n))
      : []
  );

  const mergedLibMap = new Map<string, Record<string, any>>();
  const upsertLibItem = (item: any, fromDedicated = false) => {
    if (!item?.n) return;
    const name = String(item.n).trim();
    if (!name) return;
    const docId = String(item.id || getExerciseDocId(name));
    if (deletedExIdSet.has(docId)) {
      removedLibSet.add(name);
      return;
    }
    if (removedLibSet.has(name)) return;
    if (!fromDedicated && removedLibSet.has(name)) return;
    const prev = mergedLibMap.get(name);
    if (!prev) {
      mergedLibMap.set(name, item);
      return;
    }
    const merged = { ...prev, ...item };
    if (!item.im && prev.im) merged.im = prev.im;
    mergedLibMap.set(name, merged);
  };

  if (Array.isArray(mainData?.lib)) {
    mainData.lib.forEach((ex: any) => upsertLibItem(ex, false));
  }
  dedicatedExercises.forEach((ex: any) => upsertLibItem(ex, true));
  extraExercises.forEach((ex: any) => upsertLibItem(ex, true));

  return {
    lib: Array.from(mergedLibMap.values()),
    removedLibNames: Array.from(removedLibSet),
  };
}

let cachedFullSyncAt = 0;
let cachedFullSyncBody: Record<string, any> | null = null;
const FULL_SYNC_MEMORY_TTL_MS = 15_000;

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (handlePreflight(req, res)) return;

  try {
    if (req.method === 'GET') {
      const studentId = getQueryParam(req, 'studentId').trim();
      const fresh = getQueryParam(req, 'fresh') === '1';

      if (studentId) {
        const [mainRes, stRes, exerciseLibRes] = await Promise.all([
          readDocWithCache<Record<string, any>>('team_config', 'main_store', {
            bypassMemory: fresh,
          }),
          readDocWithCache<Record<string, any>>('students', studentId, {
            bypassMemory: fresh,
          }),
          listCollectionWithCache<Record<string, any>>('exercise_library', {
            bypassMemory: fresh,
          }),
        ]);
        let resolvedStudent = stRes.data || null;
        if (
          (!resolvedStudent || resolvedStudent.rosterSummaryOnly) &&
          Array.isArray(mainRes.data?.students)
        ) {
          const fromMain = mainRes.data.students.find(
            (s: any) => s && String(s.id) === studentId && !s.rosterSummaryOnly
          );
          if (fromMain) {
            resolvedStudent = fromMain;
          }
        }
        const students = resolvedStudent ? [resolvedStudent] : [];
        const { lib: finalExerciseLib } = mergeExerciseLibraryLists(
          mainRes.data,
          exerciseLibRes.data || []
        );
        return sendJson(res, mainRes.ok || stRes.ok ? 200 : 503, {
          ok: mainRes.ok || stRes.ok,
          mainStore: mainRes.data || null,
          students,
          exerciseLibrary: finalExerciseLib,
          scopedStudentId: studentId,
          source: stRes.source !== 'none' ? stRes.source : mainRes.source,
          quotaExceeded: Boolean(
            mainRes.quotaExceeded || stRes.quotaExceeded || exerciseLibRes.quotaExceeded
          ),
          quotaUsage: getServerFirestoreQuotaUsage(),
          syncedAt: new Date().toISOString(),
        });
      }

      if (
        !fresh &&
        !hasDurableKvStore() &&
        cachedFullSyncBody &&
        Date.now() - cachedFullSyncAt < FULL_SYNC_MEMORY_TTL_MS
      ) {
        return sendJson(res, 200, {
          ...cachedFullSyncBody,
          quotaUsage: getServerFirestoreQuotaUsage(),
        });
      }

      const [mainRes, studentsRes, pendingRes, exerciseLibRes, templatesRes] = await Promise.all([
        readDocWithCache<Record<string, any>>('team_config', 'main_store', {
          bypassMemory: fresh,
        }),
        listCollectionWithCache<Record<string, any>>('students', {
          bypassMemory: fresh,
        }),
        listCollectionWithCache<Record<string, any>>('pending_students', {
          bypassMemory: fresh,
        }),
        listCollectionWithCache<Record<string, any>>('exercise_library', {
          bypassMemory: fresh,
        }),
        listCollectionWithCache<Record<string, any>>('workout_templates', {
          bypassMemory: fresh,
        }),
      ]);

      const normalizeUser = (raw: unknown) => String(raw ?? '').trim().replace(/^@+/, '').toLowerCase();
      const normalizeName = (raw: unknown) =>
        String(raw ?? '')
          .trim()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/\s+/g, ' ')
          .toLowerCase();
      const scoreRichness = (st: Record<string, any> | null | undefined): number => {
        if (!st) return -1;
        let s = st.rosterSummaryOnly ? 0 : 1_000_000;
        s += (Array.isArray(st.logs) ? Math.min(st.logs.length, 5000) : 0) * 100;
        s += (Array.isArray(st.weeks) ? st.weeks.filter((w: any) => w?.pub).length : 0) * 20;
        s += (Array.isArray(st.weeks) ? Math.min(st.weeks.length, 200) : 0) * 10;
        s += (Array.isArray(st.pay?.hist) ? Math.min(st.pay.hist.length, 500) : 0) * 8;
        s += (Array.isArray(st.athleteNotes) ? Math.min(st.athleteNotes.length, 100) : 0) * 4;
        if (st.anamnesis?.status) s += 6;
        if (st.dietPlan) s += 6;
        if (Array.isArray(st.tags) && st.tags.length > 0) s += 3;
        if (st.photo) s += 2;
        return s;
      };
      const mergedMap = new Map<string, Record<string, any>>();
      const idByUser = new Map<string, string>();
      const idByName = new Map<string, string>();
      const duplicateIds = new Set<string>();
      const registerApiKeys = (st: Record<string, any>) => {
        const sid = String(st.id);
        const u = normalizeUser(st.user);
        const n = normalizeName(st.name);
        if (u) idByUser.set(u, sid);
        if (n.length >= 3 && !st.allowDuplicateName) idByName.set(n, sid);
      };
      const unregisterApiKeys = (st: Record<string, any>) => {
        const sid = String(st.id);
        const u = normalizeUser(st.user);
        const n = normalizeName(st.name);
        if (u && idByUser.get(u) === sid) idByUser.delete(u);
        if (n && idByName.get(n) === sid) idByName.delete(n);
      };
      const upsertStudent = (st: Record<string, any> | null | undefined) => {
        if (!st?.id) return;
        const sid = String(st.id);
        const u = normalizeUser(st.user);
        const n = normalizeName(st.name);
        const normSt = u && st.user !== u ? { ...st, user: u } : st;
        const existing = mergedMap.get(sid);
        if (existing) {
          const incomingIsSummary = Boolean(normSt.rosterSummaryOnly);
          const existingIsFull = Boolean(!existing.rosterSummaryOnly);
          if (existingIsFull && incomingIsSummary) {
            if (!existing.photo && normSt.photo) {
              mergedMap.set(sid, { ...existing, photo: normSt.photo });
            }
            return;
          }
          if (
            (!existingIsFull && !incomingIsSummary) ||
            scoreRichness(normSt) > scoreRichness(existing) ||
            String(normSt.updatedAt || '') >= String(existing.updatedAt || '')
          ) {
            const preserved = !normSt.photo && existing.photo ? { ...normSt, photo: existing.photo } : normSt;
            unregisterApiKeys(existing);
            mergedMap.set(sid, preserved);
            registerApiKeys(preserved);
          } else if (!existing.photo && normSt.photo) {
            mergedMap.set(sid, { ...existing, photo: normSt.photo });
          }
          return;
        }
        const conflictByUserId = u ? idByUser.get(u) : undefined;
        const conflictByNameId =
          !conflictByUserId && n.length >= 3 && !normSt.allowDuplicateName
            ? idByName.get(n)
            : undefined;
        const otherId = conflictByUserId || conflictByNameId;
        if (otherId && otherId !== sid) {
          const otherSt = mergedMap.get(otherId);
          if (otherSt && (conflictByUserId || !otherSt.allowDuplicateName)) {
            const otherScore = scoreRichness(otherSt);
            const newScore = scoreRichness(normSt);
            if (otherScore > newScore || (otherScore === newScore && String(otherSt.updatedAt || '') >= String(normSt.updatedAt || ''))) {
              duplicateIds.add(sid);
              return;
            }
            unregisterApiKeys(otherSt);
            mergedMap.delete(otherId);
            duplicateIds.add(otherId);
          }
        }
        mergedMap.set(sid, normSt);
        registerApiKeys(normSt);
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
      if (duplicateIds.size > 0) {
        await runWithConcurrency(Array.from(duplicateIds), 4, async (duplicateId) =>
          deleteDocWithCache('students', duplicateId)
        );
      }
      const activeIdSet = new Set(finalStudents.map((s) => String(s.id)));
      const activeUserSet = new Set(finalStudents.map((s) => normalizeUser(s.user)).filter(Boolean));
      const activeNameSet = new Set(
        finalStudents
          .filter((s) => !s?.allowDuplicateName)
          .map((s) => normalizeName(s.name))
          .filter((n) => n.length >= 3)
      );
      const rawPending =
        (pendingRes.data && pendingRes.data.length > 0)
          ? pendingRes.data
          : Array.isArray(mainRes.data?.pending)
          ? mainRes.data.pending
          : [];
      const finalPending = rawPending.filter(
        (p: any) =>
          p?.id &&
          !activeIdSet.has(String(p.id)) &&
          !activeUserSet.has(normalizeUser(p.user)) &&
          !activeNameSet.has(normalizeName(p.name))
      );

      const removedLibSet = new Set<string>(
        Array.isArray(mainRes.data?.removedLibNames)
          ? mainRes.data.removedLibNames.map((n: any) => String(n || '').trim()).filter(Boolean)
          : []
      );
      const mergedLibMap = new Map<string, Record<string, any>>();
      const upsertLibItem = (item: any, fromDedicatedCollection = false) => {
        if (!item?.n) return;
        const name = String(item.n).trim();
        if (!name || (!fromDedicatedCollection && removedLibSet.has(name))) return;
        if (fromDedicatedCollection && removedLibSet.has(name)) return;
        const prev = mergedLibMap.get(name);
        if (!prev) {
          mergedLibMap.set(name, item);
          return;
        }
        const merged = { ...prev, ...item };
        if (!item.im && prev.im) merged.im = prev.im;
        mergedLibMap.set(name, merged);
      };
      if (Array.isArray(mainRes.data?.lib)) {
        mainRes.data.lib.forEach((ex: any) => upsertLibItem(ex, false));
      }
      (exerciseLibRes.data || []).forEach((ex: any) => upsertLibItem(ex, true));
      const finalExerciseLib = Array.from(mergedLibMap.values());

      const removedTplSet = new Set<string>(
        Array.isArray(mainRes.data?.removedTemplateIds)
          ? mainRes.data.removedTemplateIds.map((id: any) => String(id || '').trim()).filter(Boolean)
          : []
      );
      const mergedTemplatesMap = new Map<string, Record<string, any>>();
      const upsertTemplate = (tpl: any, fromDedicated = false) => {
        if (!tpl?.id || !tpl?.name) return;
        const tid = String(tpl.id).trim();
        if (!tid || removedTplSet.has(tid)) return;
        const prev = mergedTemplatesMap.get(tid);
        const incomingIsSummary = Boolean(tpl.templateSummaryOnly);
        const prevIsFull = Boolean(prev && !prev.templateSummaryOnly && Array.isArray(prev.weeks) && prev.weeks.length > 0);
        if (prevIsFull && incomingIsSummary) return;
        if (!prev || fromDedicated || String(tpl.updatedAt || '') >= String(prev.updatedAt || '')) {
          mergedTemplatesMap.set(tid, tpl);
        }
      };
      if (Array.isArray(mainRes.data?.templates)) {
        mainRes.data.templates.forEach((t: any) => upsertTemplate(t, false));
      }
      (templatesRes.data || []).forEach((t: any) => upsertTemplate(t, true));
      const finalTemplates = Array.from(mergedTemplatesMap.values());

      const hasOk =
        mainRes.ok ||
        studentsRes.ok ||
        pendingRes.ok ||
        exerciseLibRes.ok ||
        templatesRes.ok ||
        finalStudents.length > 0;
      const responsePayload = {
        ok: hasOk,
        mainStore: mainRes.data
          ? {
              ...mainRes.data,
              studentIds: finalStudents.map((s) => String(s.id)),
              students: finalStudents,
              lib: finalExerciseLib,
              ...(finalTemplates.length > 0 ? { templates: finalTemplates } : {}),
            }
          : null,
        students: finalStudents,
        pendingStudents: finalPending,
        exerciseLibrary: finalExerciseLib,
        workoutTemplates: finalTemplates,
        deletedStudentIds: Array.from(duplicateIds),
        source:
          studentsRes.source !== 'none'
            ? studentsRes.source
            : mainRes.source !== 'none'
              ? mainRes.source
              : finalStudents.length > 0
                ? 'firestore'
                : 'none',
        quotaExceeded: Boolean(
          mainRes.quotaExceeded || studentsRes.quotaExceeded || pendingRes.quotaExceeded || exerciseLibRes.quotaExceeded || templatesRes.quotaExceeded
        ),
        quotaUsage: getServerFirestoreQuotaUsage(),
        syncedAt: new Date().toISOString(),
      };
      if (hasOk) {
        cachedFullSyncBody = responsePayload;
        cachedFullSyncAt = Date.now();
      }
      return sendJson(res, hasOk ? 200 : 503, responsePayload);
    }

    if (req.method === 'POST') {
      cachedFullSyncAt = 0;
      cachedFullSyncBody = null;
      const body = await readJsonBody(req);
      const rawStudents: Record<string, any>[] = Array.isArray(body?.students)
        ? body.students
        : [];
      const dedupedStudents = dedupeStudentRecords(rawStudents);
      const validStudents = dedupedStudents.students;
      if (dedupedStudents.duplicateIds.length > 0) {
        await runWithConcurrency(dedupedStudents.duplicateIds, 4, async (duplicateId) =>
          deleteDocWithCache('students', duplicateId, { skipFirestore: Boolean(body?.skipFirestore) })
        );
      }
      const mainStore: Record<string, any> | null =
        body?.mainStore && typeof body.mainStore === 'object' ? body.mainStore : null;

      const rawExercises: Record<string, any>[] = Array.isArray(body?.exerciseLibrary)
        ? body.exerciseLibrary
        : [];
      const validExercises = rawExercises
        .map((ex) => sanitizeExerciseDoc(ex))
        .filter((ex): ex is Record<string, any> => Boolean(ex));
      const deletedExerciseIds: string[] = Array.isArray(body?.deletedExerciseIds)
        ? body.deletedExerciseIds.map((id: any) => String(id || '').trim()).filter(Boolean)
        : [];

      const rawTemplates: Record<string, any>[] = Array.isArray(body?.workoutTemplates)
        ? body.workoutTemplates
        : [];
      const validTemplates = rawTemplates
        .map((tpl) => sanitizeTemplateDoc(tpl))
        .filter((tpl): tpl is Record<string, any> => Boolean(tpl));
      const deletedTemplateIds: string[] = Array.isArray(body?.deletedTemplateIds)
        ? body.deletedTemplateIds.map((id: any) => String(id || '').trim()).filter(Boolean)
        : [];

      const results: {
        syncedStudentIds: string[];
        syncedExerciseIds: string[];
        syncedTemplateIds: string[];
        mainSynced: boolean;
        firestoreSynced: boolean;
        kvSynced: boolean;
        quotaExceeded: boolean;
      } = {
        syncedStudentIds: [],
        syncedExerciseIds: [],
        syncedTemplateIds: [],
        mainSynced: false,
        firestoreSynced: false,
        kvSynced: false,
        quotaExceeded: false,
      };
      const skipFirestore = Boolean(body?.skipFirestore);
      const incomingDeletedStudentIds: string[] = Array.isArray(body?.deletedStudentIds)
        ? body.deletedStudentIds.map((id: any) => String(id || '').trim()).filter(Boolean)
        : [];
      const deletedStudentIdSet = new Set<string>([
        ...incomingDeletedStudentIds,
        ...dedupedStudents.duplicateIds,
      ]);

      const shouldLoadExistingMain =
        Boolean(mainStore) || deletedExerciseIds.length > 0 || deletedTemplateIds.length > 0;
      const existingMainRes = shouldLoadExistingMain
        ? await readDocWithCache<Record<string, any>>('team_config', 'main_store', {
            bypassMemory: true,
          })
        : null;
      const existingMain =
        existingMainRes?.data && typeof existingMainRes.data === 'object'
          ? existingMainRes.data
          : null;

      const studentWriteResults = await runWithConcurrency(validStudents, 5, async (st) => {
        let payloadToWrite = st;
        try {
          const existing = await readDocWithCache<Record<string, any>>('students', String(st.id), {
            bypassMemory: true,
          });
          if (existing.data) {
            if (!existing.data.rosterSummaryOnly) {
              const existingTs = Date.parse(String(existing.data.updatedAt || ''));
              const incomingTs = Date.parse(String(payloadToWrite.updatedAt || ''));
              const existingLogsLen = Array.isArray(existing.data.logs) ? existing.data.logs.length : 0;
              const incomingLogsLen = Array.isArray(payloadToWrite.logs) ? payloadToWrite.logs.length : 0;
              const existingWeeksLen = Array.isArray(existing.data.weeks) ? existing.data.weeks.length : 0;
              const incomingWeeksLen = Array.isArray(payloadToWrite.weeks) ? payloadToWrite.weeks.length : 0;
              const wouldLoseData =
                incomingLogsLen < existingLogsLen ||
                (incomingWeeksLen === 0 && existingWeeksLen > 0);
              if (
                Number.isFinite(existingTs) &&
                Number.isFinite(incomingTs) &&
                existingTs - incomingTs > 60_000 &&
                wouldLoseData
              ) {
                return {
                  id: String(st.id),
                  student: existing.data,
                  res: {
                    ok: true,
                    firestoreSynced: false,
                    kvSynced: true,
                    quotaExceeded: false,
                  },
                };
              }
            }
            if (!payloadToWrite.photo && existing.data.photo && typeof existing.data.photo === 'string') {
              payloadToWrite = { ...payloadToWrite, photo: existing.data.photo };
            }
          }
        } catch {}
        return {
          id: String(st.id),
          student: payloadToWrite,
          res: await writeDocWithCache('students', String(st.id), payloadToWrite, { skipFirestore }),
        };
      });

      let mainForFirestore: Record<string, any> | null = null;
      if (mainStore) {
        const manifestStudentsById = new Map<string, Record<string, any>>();
        const upsertManifestStudent = (rawSt: any) => {
          if (!rawSt || typeof rawSt !== 'object' || !rawSt.id) return;
          const sid = String(rawSt.id).trim();
          if (!sid || deletedStudentIdSet.has(sid)) return;
          const slim = buildSlimStudentSummary(rawSt);
          const prev = manifestStudentsById.get(sid);
          if (!prev) {
            manifestStudentsById.set(sid, slim);
            return;
          }
          const prevTs = String(prev.updatedAt || '');
          const nextTs = String(slim.updatedAt || '');
          const preservedPhoto = slim.photo || prev.photo || null;
          if (nextTs >= prevTs) {
            manifestStudentsById.set(sid, { ...slim, photo: preservedPhoto });
          } else if (!prev.photo && preservedPhoto) {
            manifestStudentsById.set(sid, { ...prev, photo: preservedPhoto });
          }
        };

        if (Array.isArray(existingMain?.students)) {
          existingMain.students.forEach(upsertManifestStudent);
        }
        if (Array.isArray(mainStore.students)) {
          mainStore.students.forEach(upsertManifestStudent);
        }
        studentWriteResults.forEach((item) => {
          if (item.student) upsertManifestStudent(item.student);
        });

        const mergedManifestStudents = Array.from(manifestStudentsById.values());
        const mergedStudentIds = Array.from(
          new Set([
            ...(Array.isArray(existingMain?.studentIds) ? existingMain.studentIds : []),
            ...(Array.isArray(mainStore.studentIds) ? mainStore.studentIds : []),
            ...mergedManifestStudents.map((s) => String(s.id)),
          ])
        )
          .map((id) => String(id).trim())
          .filter((id) => Boolean(id) && !deletedStudentIdSet.has(id));

        const { lib: mergedLib, removedLibNames: mergedRemovedLib } = mergeExerciseLibraryLists(
          existingMain,
          Array.isArray(mainStore.lib) ? mainStore.lib : [],
          validExercises,
          deletedExerciseIds
        );
        const existingRemovedLib = Array.isArray(existingMain?.removedLibNames)
          ? existingMain.removedLibNames
          : [];
        const incomingRemovedLib = Array.isArray(mainStore.removedLibNames)
          ? mainStore.removedLibNames
          : [];
        const validExNames = new Set(validExercises.map((ex) => String(ex.n || '').trim()));
        const finalRemovedLibNames = Array.from(
          new Set([...existingRemovedLib, ...incomingRemovedLib, ...mergedRemovedLib])
        ).filter((n) => Boolean(n) && !validExNames.has(String(n).trim()));
        const finalRemovedLibSet = new Set(finalRemovedLibNames);
        const finalMergedLib = mergedLib.filter((ex) => !finalRemovedLibSet.has(String(ex.n || '').trim()));

        const validTplIdSet = new Set(validTemplates.map((t) => String(t.id)));
        const removedTplSet = new Set<string>(
          [
            ...(Array.isArray(existingMain?.removedTemplateIds) ? existingMain.removedTemplateIds : []),
            ...(Array.isArray(mainStore.removedTemplateIds) ? mainStore.removedTemplateIds : []),
            ...deletedTemplateIds,
          ]
            .map((id: any) => String(id || '').trim())
            .filter((id) => Boolean(id) && !validTplIdSet.has(id))
        );
        const mergedTplMap = new Map<string, Record<string, any>>();
        const upsertManifestTpl = (tpl: any) => {
          if (!tpl || !tpl.id || !tpl.name) return;
          const tid = String(tpl.id).trim();
          if (!tid || removedTplSet.has(tid)) return;
          const prev = mergedTplMap.get(tid);
          if (!prev) {
            mergedTplMap.set(tid, tpl);
            return;
          }
          const incomingIsSummary = Boolean(tpl.templateSummaryOnly);
          const prevIsFull = Boolean(
            !prev.templateSummaryOnly && Array.isArray(prev.weeks) && prev.weeks.length > 0
          );
          if (prevIsFull && incomingIsSummary) return;
          if (String(tpl.updatedAt || '') >= String(prev.updatedAt || '')) {
            mergedTplMap.set(tid, tpl);
          }
        };
        if (Array.isArray(existingMain?.templates)) {
          existingMain.templates.forEach(upsertManifestTpl);
        }
        if (Array.isArray(mainStore.templates)) {
          mainStore.templates.forEach(upsertManifestTpl);
        }
        validTemplates.forEach(upsertManifestTpl);
        const mergedTemplates = Array.from(mergedTplMap.values());

        const incomingMainEmpty =
          (!Array.isArray(mainStore.students) || mainStore.students.length === 0) &&
          validStudents.length === 0 &&
          deletedStudentIdSet.size === 0 &&
          Boolean(existingMain?.students?.length);

        const mergedMainPayload: Record<string, any> = {
          ...(existingMain || {}),
          ...mainStore,
          ...(incomingMainEmpty
            ? {
                studentIds: existingMain!.studentIds,
                students: existingMain!.students,
              }
            : {
                studentIds: mergedStudentIds,
                students: mergedManifestStudents,
              }),
          lib: finalMergedLib,
          removedLibNames: finalRemovedLibNames,
          ...(mergedTemplates.length > 0 ? { templates: mergedTemplates } : {}),
          removedTemplateIds: Array.from(removedTplSet),
        };
        mainForFirestore = buildCompactMainForFirestore(mergedMainPayload);
      } else if (existingMain && (deletedExerciseIds.length > 0 || deletedTemplateIds.length > 0)) {
        const deletedExIdSet = new Set(deletedExerciseIds);
        const deletedTplIdSet = new Set(deletedTemplateIds);
        const filteredLib = Array.isArray(existingMain.lib)
          ? existingMain.lib.filter((ex: any) => ex?.n && !deletedExIdSet.has(getExerciseDocId(ex.n)))
          : [];
        const filteredTemplates = Array.isArray(existingMain.templates)
          ? existingMain.templates.filter((t: any) => t?.id && !deletedTplIdSet.has(String(t.id)))
          : [];
        const nextRemovedTplIds = Array.from(
          new Set([
            ...(Array.isArray(existingMain.removedTemplateIds) ? existingMain.removedTemplateIds : []),
            ...deletedTemplateIds,
          ])
        );
        mainForFirestore = buildCompactMainForFirestore({
          ...existingMain,
          lib: filteredLib,
          ...(filteredTemplates.length > 0 || Array.isArray(existingMain.templates)
            ? { templates: filteredTemplates }
            : {}),
          removedTemplateIds: nextRemovedTplIds,
        });
      }

      const [
        mainWriteResult,
        exWriteResults,
        exDeleteResults,
        tplWriteResults,
        tplDeleteResults,
      ] = await Promise.all([
        mainForFirestore
          ? writeDocWithCache('team_config', 'main_store', mainForFirestore, { skipFirestore })
          : Promise.resolve(null),
        runWithConcurrency(validExercises, 5, async (ex) => ({
          id: String(ex.id),
          res: await writeDocWithCache('exercise_library', String(ex.id), ex, { skipFirestore }),
        })),
        runWithConcurrency(deletedExerciseIds, 5, async (delId) => ({
          id: delId,
          res: await deleteDocWithCache('exercise_library', delId, { skipFirestore }),
        })),
        runWithConcurrency(validTemplates, 5, async (tpl) => ({
          id: String(tpl.id),
          res: await writeDocWithCache('workout_templates', String(tpl.id), tpl, { skipFirestore }),
        })),
        runWithConcurrency(deletedTemplateIds, 5, async (delId) => ({
          id: delId,
          res: await deleteDocWithCache('workout_templates', delId, { skipFirestore }),
        })),
      ]);

      const errorSet = new Set<string>();
      const recordWriteError = (err?: string) => {
        if (err && typeof err === 'string' && errorSet.size < 5) {
          errorSet.add(err.slice(0, 200));
        }
      };

      for (const item of studentWriteResults) {
        if (item.res.ok) results.syncedStudentIds.push(item.id);
        if (item.res.firestoreSynced) results.firestoreSynced = true;
        if (item.res.kvSynced) results.kvSynced = true;
        if (item.res.quotaExceeded) results.quotaExceeded = true;
        if (!item.res.ok) recordWriteError((item.res as { error?: string }).error);
      }
      for (const item of exWriteResults) {
        if (item.res.ok) results.syncedExerciseIds.push(item.id);
        if (item.res.firestoreSynced) results.firestoreSynced = true;
        if (item.res.kvSynced) results.kvSynced = true;
        if (item.res.quotaExceeded) results.quotaExceeded = true;
        if (!item.res.ok) recordWriteError(item.res.error);
      }
      for (const item of exDeleteResults) {
        if (item.res.firestoreSynced) results.firestoreSynced = true;
        if (item.res.kvSynced) results.kvSynced = true;
        if (item.res.quotaExceeded) results.quotaExceeded = true;
        if (!item.res.ok) recordWriteError(item.res.error);
      }
      for (const item of tplWriteResults) {
        if (item.res.ok) results.syncedTemplateIds.push(item.id);
        if (item.res.firestoreSynced) results.firestoreSynced = true;
        if (item.res.kvSynced) results.kvSynced = true;
        if (item.res.quotaExceeded) results.quotaExceeded = true;
        if (!item.res.ok) recordWriteError(item.res.error);
      }
      for (const item of tplDeleteResults) {
        if (item.res.firestoreSynced) results.firestoreSynced = true;
        if (item.res.kvSynced) results.kvSynced = true;
        if (item.res.quotaExceeded) results.quotaExceeded = true;
        if (!item.res.ok) recordWriteError(item.res.error);
      }

      if (mainWriteResult) {
        results.mainSynced = mainWriteResult.ok;
        if (mainWriteResult.firestoreSynced) results.firestoreSynced = true;
        if (mainWriteResult.kvSynced) results.kvSynced = true;
        if (mainWriteResult.quotaExceeded) results.quotaExceeded = true;
        if (!mainWriteResult.ok) recordWriteError(mainWriteResult.error);
      }

      const overallOk =
        results.syncedStudentIds.length === validStudents.length &&
        results.syncedExerciseIds.length === validExercises.length &&
        results.syncedTemplateIds.length === validTemplates.length &&
        exDeleteResults.every((item) => item.res.ok) &&
        tplDeleteResults.every((item) => item.res.ok) &&
        (!mainStore || results.mainSynced);

      const errors = Array.from(errorSet);
      return sendJson(res, overallOk ? 200 : 503, {
        ok: overallOk,
        ...results,
        ...(errors.length > 0 ? { error: errors[0], errors } : {}),
        quotaUsage: getServerFirestoreQuotaUsage(),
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
