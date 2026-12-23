import {
  ApiRequest,
  ApiResponse,
  fromFirestoreDocument,
  getFirebaseRestConfig,
  handlePreflight,
  readJsonBody,
  runWithConcurrency,
  sendJson,
} from './_lib/dbSync.ts';
import {
  checkTursoHealth,
  hasTursoConfigured,
  tursoKvSetJson,
  tursoListCollection,
  tursoReadDoc,
  tursoWriteDoc,
  type TursoConfig,
} from './_lib/tursoStorage.ts';

async function fetchFirestoreDocDirect(
  collectionName: string,
  docId: string
): Promise<{ ok: boolean; data: Record<string, any> | null; error?: string }> {
  const cfg = getFirebaseRestConfig();
  if (!cfg.projectId || !cfg.apiKey) {
    return { ok: false, data: null, error: 'Configuração do Firestore ausente.' };
  }
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/${encodeURIComponent(
    collectionName
  )}/${encodeURIComponent(docId)}?key=${encodeURIComponent(cfg.apiKey)}`;
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (res.status === 404) return { ok: true, data: null };
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, data: null, error: txt.slice(0, 300) || `HTTP ${res.status}` };
    }
    const json = await res.json();
    return { ok: true, data: fromFirestoreDocument(json) };
  } catch (err: any) {
    return { ok: false, data: null, error: err?.message || 'Erro ao ler Firestore.' };
  }
}

async function fetchFirestoreCollectionAllPages(
  collectionName: string
): Promise<{ ok: boolean; docs: Record<string, any>[]; error?: string }> {
  const cfg = getFirebaseRestConfig();
  if (!cfg.projectId || !cfg.apiKey) {
    return { ok: false, docs: [], error: 'Configuração do Firestore ausente.' };
  }

  const docs: Record<string, any>[] = [];
  let pageToken = '';
  for (let page = 0; page < 50; page++) {
    const pageParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      cfg.projectId
    )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/${encodeURIComponent(
      collectionName
    )}?pageSize=200${pageParam}&key=${encodeURIComponent(cfg.apiKey)}`;
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        return { ok: false, docs, error: txt.slice(0, 300) || `HTTP ${res.status}` };
      }
      const json = (await res.json()) as { documents?: any[]; nextPageToken?: string };
      if (Array.isArray(json?.documents)) {
        for (const d of json.documents) {
          const parsed = fromFirestoreDocument(d);
          if (parsed) {
            const fallbackId =
              typeof d?.name === 'string' ? d.name.split('/').pop() || '' : '';
            if (!parsed.id && fallbackId && collectionName !== 'exercise_library') {
              parsed.id = fallbackId;
            }
            if (!parsed._docId && fallbackId) {
              parsed._docId = fallbackId;
            }
            docs.push(parsed);
          }
        }
      }
      if (!json?.nextPageToken) break;
      pageToken = json.nextPageToken;
    } catch (err: any) {
      return { ok: false, docs, error: err?.message || 'Erro de rede ao listar Firestore.' };
    }
  }
  return { ok: true, docs };
}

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

function studentRichness(st: Record<string, any> | null | undefined): number {
  if (!st || typeof st !== 'object') return -1;
  let score = st.rosterSummaryOnly ? 0 : 1_000_000;
  score += (Array.isArray(st.logs) ? Math.min(st.logs.length, 5000) : 0) * 100;
  score += (Array.isArray(st.weeks) ? st.weeks.length : 0) * 10;
  score += st.dietPlan ? 6 : 0;
  score += st.phone ? 3 : 0;
  score += st.email ? 3 : 0;
  score += st.photo ? 2 : 0;
  return score;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (handlePreflight(req, res)) return;

  try {
    if (req.method === 'GET') {
      const configured = hasTursoConfigured();
      const health = await checkTursoHealth();
      if (!configured || !health.reachable) {
        return sendJson(res, 200, {
          ok: true,
          configured,
          reachable: false,
          error: health.error,
          counts: { students: 0, pendingStudents: 0, exerciseLibrary: 0, workoutTemplates: 0 },
        });
      }

      const [studentsRes, pendingRes, exRes, tplRes, mainRes] = await Promise.all([
        tursoListCollection('students'),
        tursoListCollection('pending_students'),
        tursoListCollection('exercise_library'),
        tursoListCollection('workout_templates'),
        tursoReadDoc('team_config', 'main_store'),
      ]);

      return sendJson(res, 200, {
        ok: true,
        configured: true,
        reachable: true,
        counts: {
          students: studentsRes.data?.length || 0,
          pendingStudents: pendingRes.data?.length || 0,
          exerciseLibrary: exRes.data?.length || 0,
          workoutTemplates: tplRes.data?.length || 0,
          hasMainConfig: Boolean(mainRes.data),
        },
      });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const override: Partial<TursoConfig> | undefined =
        body?.tursoUrl || body?.tursoAuthToken
          ? {
              url: String(body?.tursoUrl || '').trim(),
              authToken: String(body?.tursoAuthToken || '').trim(),
            }
          : undefined;

      if (!hasTursoConfigured(override)) {
        return sendJson(res, 400, {
          ok: false,
          error:
            'Turso não configurado. Defina TURSO_DATABASE_URL e TURSO_AUTH_TOKEN nas variáveis do Vercel ou informe a URL e o Token para migrar.',
        });
      }

      const health = await checkTursoHealth(override);
      if (!health.reachable) {
        return sendJson(res, 503, {
          ok: false,
          error: health.error || 'Não foi possível conectar ao banco Turso.',
        });
      }

      const [fsMainRes, fsStudentsRes, fsPendingRes, fsExRes, fsTplRes] = await Promise.all([
        fetchFirestoreDocDirect('team_config', 'main_store'),
        fetchFirestoreCollectionAllPages('students'),
        fetchFirestoreCollectionAllPages('pending_students'),
        fetchFirestoreCollectionAllPages('exercise_library'),
        fetchFirestoreCollectionAllPages('workout_templates'),
      ]);

      const localStore =
        body?.localStore && typeof body.localStore === 'object' ? body.localStore : null;

      // 1. Merge students (Firebase full docs + main_store fallback + localStore)
      const studentsMap = new Map<string, Record<string, any>>();
      const mergeStudent = (raw: any) => {
        if (!raw || typeof raw !== 'object' || !raw.id) return;
        const id = String(raw.id).trim();
        if (!id) return;
        const existing = studentsMap.get(id);
        if (!existing) {
          studentsMap.set(id, { ...raw, id });
          return;
        }
        const incomingRich = studentRichness(raw);
        const existingRich = studentRichness(existing);
        const useIncoming =
          incomingRich > existingRich ||
          (incomingRich === existingRich &&
            String(raw.updatedAt || '') >= String(existing.updatedAt || ''));
        const winner = useIncoming ? { ...existing, ...raw, id } : { ...raw, ...existing, id };
        if (!winner.photo && (existing.photo || raw.photo)) {
          winner.photo = existing.photo || raw.photo;
        }
        if (!winner.phone && (existing.phone || raw.phone)) {
          winner.phone = existing.phone || raw.phone;
        }
        if (!winner.email && (existing.email || raw.email)) {
          winner.email = existing.email || raw.email;
        }
        if (winner.rosterSummaryOnly && Array.isArray(winner.weeks) && winner.weeks.length > 0) {
          delete winner.rosterSummaryOnly;
        }
        studentsMap.set(id, winner);
      };

      if (Array.isArray(fsMainRes.data?.students)) {
        fsMainRes.data.students.forEach(mergeStudent);
      }
      fsStudentsRes.docs.forEach(mergeStudent);
      if (Array.isArray(localStore?.students)) {
        localStore.students.forEach(mergeStudent);
      }

      // Hydrate any remaining summary-only students directly from Firestore students/{id}
      const summaryOnlyIds = Array.from(studentsMap.values())
        .filter((s) => s.rosterSummaryOnly)
        .map((s) => String(s.id));
      if (summaryOnlyIds.length > 0) {
        await runWithConcurrency(summaryOnlyIds, 6, async (id) => {
          const single = await fetchFirestoreDocDirect('students', id);
          if (single.ok && single.data && !single.data.rosterSummaryOnly) {
            mergeStudent(single.data);
          }
        });
      }

      // 2. Merge pending students
      const pendingMap = new Map<string, Record<string, any>>();
      const mergePending = (raw: any) => {
        if (!raw || typeof raw !== 'object' || !raw.id) return;
        const id = String(raw.id).trim();
        if (!id || studentsMap.has(id)) return;
        pendingMap.set(id, { ...raw, id });
      };
      if (Array.isArray(fsMainRes.data?.pending)) {
        fsMainRes.data.pending.forEach(mergePending);
      }
      fsPendingRes.docs.forEach(mergePending);
      if (Array.isArray(localStore?.pending)) {
        localStore.pending.forEach(mergePending);
      }

      // 3. Merge exercise library
      const exerciseMap = new Map<string, Record<string, any>>();
      const mergeExercise = (raw: any) => {
        if (!raw || typeof raw !== 'object' || !raw.n) return;
        const docId = String(raw.id || raw._docId || getExerciseDocId(raw.n)).trim();
        if (!docId) return;
        const clean = { ...raw, id: docId };
        delete clean._docId;
        const prev = exerciseMap.get(docId);
        exerciseMap.set(docId, prev ? { ...prev, ...clean } : clean);
      };
      if (Array.isArray(fsMainRes.data?.lib)) {
        fsMainRes.data.lib.forEach(mergeExercise);
      }
      fsExRes.docs.forEach(mergeExercise);
      if (Array.isArray(localStore?.lib)) {
        localStore.lib.forEach(mergeExercise);
      }

      // 4. Merge workout templates
      const templateMap = new Map<string, Record<string, any>>();
      const mergeTemplate = (raw: any) => {
        if (!raw || typeof raw !== 'object' || !raw.id || !raw.name) return;
        const id = String(raw.id).trim();
        const prev = templateMap.get(id);
        if (!prev || (!raw.templateSummaryOnly && prev.templateSummaryOnly)) {
          templateMap.set(id, { ...raw, id });
        }
      };
      if (Array.isArray(fsMainRes.data?.templates)) {
        fsMainRes.data.templates.forEach(mergeTemplate);
      }
      fsTplRes.docs.forEach(mergeTemplate);
      if (Array.isArray(localStore?.templates)) {
        localStore.templates.forEach(mergeTemplate);
      }

      const finalStudents = Array.from(studentsMap.values());
      const finalPending = Array.from(pendingMap.values());
      const finalExercises = Array.from(exerciseMap.values());
      const finalTemplates = Array.from(templateMap.values());

      // 5. Write everything into Turso
      const errors: string[] = [];
      let studentsMigrated = 0;
      let pendingMigrated = 0;
      let exercisesMigrated = 0;
      let templatesMigrated = 0;
      let mainConfigMigrated = false;

      await runWithConcurrency(finalStudents, 5, async (st) => {
        const clean = { ...st };
        delete clean._docId;
        if (Array.isArray(clean.weeks) && clean.weeks.length > 0) {
          delete clean.rosterSummaryOnly;
        }
        const wr = await tursoWriteDoc('students', String(st.id), clean, override);
        if (wr.ok) studentsMigrated += 1;
        else if (wr.error && errors.length < 10) errors.push(`Aluno ${st.name || st.id}: ${wr.error}`);
      });

      await runWithConcurrency(finalPending, 5, async (p) => {
        const clean = { ...p };
        delete clean._docId;
        const wr = await tursoWriteDoc('pending_students', String(p.id), clean, override);
        if (wr.ok) pendingMigrated += 1;
        else if (wr.error && errors.length < 10) errors.push(`Pendente ${p.name || p.id}: ${wr.error}`);
      });

      await runWithConcurrency(finalExercises, 5, async (ex) => {
        const wr = await tursoWriteDoc('exercise_library', String(ex.id), ex, override);
        if (wr.ok) exercisesMigrated += 1;
        else if (wr.error && errors.length < 10) errors.push(`Exercício ${ex.n}: ${wr.error}`);
      });

      await runWithConcurrency(finalTemplates, 5, async (tpl) => {
        const clean = { ...tpl };
        delete clean._docId;
        const wr = await tursoWriteDoc('workout_templates', String(tpl.id), clean, override);
        if (wr.ok) templatesMigrated += 1;
        else if (wr.error && errors.length < 10) errors.push(`Modelo ${tpl.name}: ${wr.error}`);
      });

      const baseMain = fsMainRes.data || localStore || {};
      const mergedMainStore: Record<string, any> = {
        ...baseMain,
        name: String(baseMain.name || localStore?.name || 'Team John Consultorias').slice(0, 100),
        studentIds: finalStudents.map((s) => String(s.id)),
        students: finalStudents.map((s) => ({
          id: s.id,
          name: s.name || 'Aluno',
          user: s.user || '',
          ph: s.ph || '',
          mod: s.mod || 'Powerlifting',
          ...(s.division ? { division: s.division } : {}),
          ...(s.phone ? { phone: s.phone } : {}),
          ...(s.email ? { email: s.email } : {}),
          ...(s.accessToken ? { accessToken: s.accessToken } : {}),
          bw: typeof s.bw === 'number' ? s.bw : 80,
          rm: s.rm && typeof s.rm === 'object' ? s.rm : { Agachamento: 100, Supino: 70, Terra: 120 },
          ...(s.pay ? { pay: s.pay } : {}),
          ...(s.updatedAt ? { updatedAt: s.updatedAt } : {}),
          weeks: [],
          logs: [],
          rosterSummaryOnly: true,
        })),
        pending: finalPending,
        lib: finalExercises,
        templates: finalTemplates,
      };
      delete mergedMainStore._docId;

      const mainWr = await tursoWriteDoc('team_config', 'main_store', mergedMainStore, override);
      if (mainWr.ok) {
        mainConfigMigrated = true;
      } else if (mainWr.error) {
        errors.push(`Configuração principal: ${mainWr.error}`);
      }

      // Mark collections as seeded in Turso KV so empty collections don't fall back to Firestore
      await Promise.all(
        ['students', 'pending_students', 'exercise_library', 'workout_templates', 'team_config'].map(
          (col) => tursoKvSetJson(`col_seeded:${col}`, { seededAt: Date.now() }, override)
        )
      );

      const totalWeeksMigrated = finalStudents.reduce(
        (acc, s) => acc + (Array.isArray(s.weeks) ? s.weeks.length : 0),
        0
      );
      const contactsMigrated =
        finalStudents.filter((s) => Boolean(String(s.phone || '').trim() || String(s.email || '').trim()))
          .length +
        finalPending.filter((p) => Boolean(String(p.phone || '').trim() || String(p.email || '').trim()))
          .length;

      const ok =
        errors.length === 0 &&
        studentsMigrated === finalStudents.length &&
        mainConfigMigrated;

      return sendJson(res, ok ? 200 : 207, {
        ok,
        studentsMigrated,
        totalStudentsFound: finalStudents.length,
        totalWeeksMigrated,
        contactsMigrated,
        pendingMigrated,
        exercisesMigrated,
        templatesMigrated,
        mainConfigMigrated,
        firestoreErrors: [
          fsMainRes.error,
          fsStudentsRes.error,
          fsPendingRes.error,
          fsExRes.error,
          fsTplRes.error,
        ].filter(Boolean),
        errors,
        migratedAt: new Date().toISOString(),
      });
    }

    return sendJson(res, 405, { ok: false, error: 'Método não permitido.' });
  } catch (err: any) {
    return sendJson(res, 500, {
      ok: false,
      error: err?.message || 'Erro interno ao migrar dados para o Turso.',
    });
  }
}
