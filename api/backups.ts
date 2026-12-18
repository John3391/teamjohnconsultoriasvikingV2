import { randomUUID } from 'node:crypto';
import {
  ApiRequest,
  ApiResponse,
  handlePreflight,
  hasDurableKvStore,
  kvDelete,
  kvGetJson,
  kvSetJson,
  readJsonBody,
  sendJson,
} from './_lib/dbSync.ts';

const BACKUP_INDEX_KEY = 'backup:index:v1';
const BACKUP_RETENTION_COUNT = 30;
const MAX_BACKUP_PARTS = 1000;

interface BackupManifest {
  id: string;
  filename: string;
  backupDate: string;
  backupType: 'manual' | 'auto-daily';
  savedAt: string;
  sizeBytes: number;
  studentCount: number;
  totalWeeks: number;
  chunkCount: number;
}

const getQueryValue = (value: string | string[] | undefined): string =>
  Array.isArray(value) ? String(value[0] || '') : String(value || '');

const isBackupFilename = (filename: string): boolean =>
  /^backup_(?:auto_\d{4}-\d{2}-\d{2}|snapshot_\d{4}-\d{2}-\d{2}_[\w-]+)\.json$/.test(
    filename
  );

const chunkKey = (id: string, index: number): string =>
  `backup:chunk:${id}:${index}`;

const manifestKey = (filename: string): string =>
  `backup:manifest:${filename}`;

const makeFilename = (
  backupType: BackupManifest['backupType'],
  backupDate: string,
  id: string,
  savedAt: string
): string => {
  if (backupType === 'auto-daily') return `backup_auto_${backupDate}.json`;
  const time = savedAt.slice(11, 19).replace(/:/g, '-');
  return `backup_snapshot_${backupDate}_${time}_${id.slice(0, 8)}.json`;
};

const removeBackup = async (
  manifest: BackupManifest,
  deleteManifestRecord = true
): Promise<boolean> => {
  const keys = Array.from({ length: manifest.chunkCount }, (_, index) =>
    chunkKey(manifest.id, index)
  );
  if (deleteManifestRecord) keys.push(manifestKey(manifest.filename));
  const results = await Promise.all(keys.map(kvDelete));
  return results.every(Boolean);
};

const saveManifest = async (manifest: BackupManifest): Promise<boolean> => {
  const previousIndex = (await kvGetJson<string[]>(BACKUP_INDEX_KEY)) || [];
  const previousManifest = await kvGetJson<BackupManifest>(
    manifestKey(manifest.filename)
  );
  const nextIndex = [
    manifest.filename,
    ...previousIndex.filter((name) => name !== manifest.filename),
  ].slice(0, BACKUP_RETENTION_COUNT);

  if (!(await kvSetJson(manifestKey(manifest.filename), manifest))) return false;
  if (!(await kvSetJson(BACKUP_INDEX_KEY, nextIndex))) return false;

  if (previousManifest && previousManifest.id !== manifest.id) {
    await removeBackup(previousManifest, false);
  }
  const removedNames = previousIndex.filter((name) => !nextIndex.includes(name));
  await Promise.all(
    removedNames.map(async (name) => {
      const oldManifest = await kvGetJson<BackupManifest>(manifestKey(name));
      if (oldManifest) await removeBackup(oldManifest);
    })
  );
  return true;
};

const toHistoryItem = (manifest: BackupManifest) => ({
  filename: manifest.filename,
  sizeBytes: manifest.sizeBytes,
  mtime: manifest.savedAt,
  studentCount: manifest.studentCount,
  totalWeeks: manifest.totalWeeks,
});

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (handlePreflight(req, res)) return;

  if (!hasDurableKvStore()) {
    return sendJson(res, 503, {
      ok: false,
      error: 'Armazenamento de backup indisponível: configure o Supabase/PostgreSQL ou Vercel KV/Upstash.',
    });
  }

  const action = getQueryValue(req.query?.action);
  const filename = getQueryValue(req.query?.filename);

  if (action === 'history') {
    if (req.method !== 'GET') {
      return sendJson(res, 405, { error: 'Método não permitido.' });
    }

    const names = (await kvGetJson<string[]>(BACKUP_INDEX_KEY)) || [];
    const manifestResults = await Promise.all(
      names.map((name) => kvGetJson<BackupManifest>(manifestKey(name)))
    );
    const backups = manifestResults
      .filter((manifest): manifest is BackupManifest => Boolean(manifest))
      .map(toHistoryItem);

    const legacyDates = Array.from({ length: 30 }, (_, offset) => {
      const date = new Date();
      date.setUTCDate(date.getUTCDate() - offset);
      return date.toISOString().slice(0, 10);
    });
    const legacyResults = await Promise.all(
      legacyDates.map(async (date) => ({
        date,
        record: await kvGetJson<{
          savedAt?: string;
          studentsCount?: number;
          store?: { students?: unknown[] };
        }>(`backup:auto:${date}`),
      }))
    );
    for (const { date, record } of legacyResults) {
      if (!record?.store || backups.some((backup) => backup.filename === `backup_auto_${date}.json`)) {
        continue;
      }
      const students = Array.isArray(record.store.students) ? record.store.students : [];
      backups.push({
        filename: `backup_auto_${date}.json`,
        sizeBytes: Buffer.byteLength(JSON.stringify(record.store), 'utf8'),
        mtime: record.savedAt || `${date}T00:00:00.000Z`,
        studentCount: record.studentsCount ?? students.length,
        totalWeeks: students.reduce<number>((total, student) => {
          const weeks = (student as { weeks?: unknown[] } | null)?.weeks;
          return total + (Array.isArray(weeks) ? weeks.length : 0);
        }, 0),
      });
    }

    backups.sort((a, b) => b.mtime.localeCompare(a.mtime));
    return sendJson(res, 200, { ok: true, backups: backups.slice(0, BACKUP_RETENTION_COUNT) });
  }

  if (
    action === 'auto' ||
    action === 'begin' ||
    action === 'chunk' ||
    action === 'finalize' ||
    action === 'abort'
  ) {
    if (req.method !== 'POST') {
      return sendJson(res, 405, { error: 'Método não permitido.' });
    }
    try {
      const payload = await readJsonBody(req);

      if (action === 'abort') {
        const id = String(payload?.id || '');
        const staging = id
          ? await kvGetJson<BackupManifest>(`backup:staging:${id}`)
          : null;
        if (staging) {
          await removeBackup(staging, false);
          await kvDelete(`backup:staging:${id}`);
        }
        return sendJson(res, 200, { ok: true });
      }

      if (action === 'begin') {
        const backupDate = String(payload?.backupDate || new Date().toISOString().slice(0, 10));
        const backupType =
          payload?.backupType === 'auto-daily' ? 'auto-daily' : 'manual';
        const chunkCount = Number(payload?.chunkCount);
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(backupDate) ||
          !Number.isInteger(chunkCount) ||
          chunkCount < 1 ||
          chunkCount > MAX_BACKUP_PARTS
        ) {
          return sendJson(res, 400, { error: 'Metadados de backup inválidos.' });
        }
        const id = randomUUID();
        const savedAt = new Date().toISOString();
        const filename = makeFilename(backupType, backupDate, id, savedAt);
        const manifest: BackupManifest = {
          id,
          filename,
          backupDate,
          backupType,
          savedAt,
          sizeBytes: Math.max(0, Number(payload?.sizeBytes) || 0),
          studentCount: Math.max(0, Number(payload?.studentCount) || 0),
          totalWeeks: Math.max(0, Number(payload?.totalWeeks) || 0),
          chunkCount,
        };
        if (!(await kvSetJson(`backup:staging:${id}`, manifest))) {
          return sendJson(res, 503, { error: 'Não foi possível iniciar o backup no armazenamento.' });
        }
        return sendJson(res, 200, { ok: true, id, filename });
      }

      if (action === 'chunk') {
        const id = String(payload?.id || '');
        const index = Number(payload?.index);
        const data = payload?.data;
        const staging = id
          ? await kvGetJson<BackupManifest>(`backup:staging:${id}`)
          : null;
        if (
          !staging ||
          !Number.isInteger(index) ||
          index < 0 ||
          index >= staging.chunkCount ||
          typeof data !== 'string' ||
          data.length > 250_000
        ) {
          return sendJson(res, 400, { error: 'Bloco de backup inválido ou expirado.' });
        }
        if (!(await kvSetJson(chunkKey(id, index), data))) {
          return sendJson(res, 503, { error: `Não foi possível salvar o bloco ${index + 1}.` });
        }
        return sendJson(res, 200, { ok: true });
      }

      if (action === 'finalize') {
        const id = String(payload?.id || '');
        const staging = id
          ? await kvGetJson<BackupManifest>(`backup:staging:${id}`)
          : null;
        if (!staging) return sendJson(res, 404, { error: 'Upload de backup não encontrado.' });

        const chunks = await Promise.all(
          Array.from({ length: staging.chunkCount }, (_, index) =>
            kvGetJson<string>(chunkKey(id, index))
          )
        );
        if (chunks.some((chunk) => typeof chunk !== 'string')) {
          return sendJson(res, 400, { error: 'O backup está incompleto; envie novamente os blocos ausentes.' });
        }
        const serializedStore = (chunks as string[]).join('');
        const storeData = JSON.parse(serializedStore);
        if (!storeData || !Array.isArray(storeData.students)) {
          return sendJson(res, 400, { error: 'Dados de backup inválidos.' });
        }
        const manifest: BackupManifest = {
          ...staging,
          sizeBytes: Buffer.byteLength(serializedStore, 'utf8'),
          studentCount: storeData.students.length,
          totalWeeks: storeData.students.reduce(
            (total: number, student: { weeks?: unknown[] }) =>
              total + (Array.isArray(student?.weeks) ? student.weeks.length : 0),
            0
          ),
        };
        if (!(await saveManifest(manifest))) {
          return sendJson(res, 503, { error: 'Não foi possível concluir o backup no armazenamento.' });
        }
        await kvDelete(`backup:staging:${id}`);
        return sendJson(res, 200, {
          ok: true,
          date: manifest.backupDate,
          filename: manifest.filename,
          studentsCount: manifest.studentCount,
        });
      }

      const storeData =
        payload?.store && typeof payload.store === 'object' ? payload.store : payload;
      if (!storeData || !Array.isArray(storeData.students)) {
        return sendJson(res, 400, { error: 'Dados de backup inválidos.' });
      }
      const serializedStore = JSON.stringify(storeData);
      const backupDate = new Date().toISOString().slice(0, 10);
      const backupType = payload?.snapshot ? 'manual' : 'auto-daily';
      const id = randomUUID();
      const savedAt = new Date().toISOString();
      const chunks = serializedStore.match(/[\s\S]{1,200000}/g) || ['{}'];
      const manifest: BackupManifest = {
        id,
        filename: makeFilename(backupType, backupDate, id, savedAt),
        backupDate,
        backupType,
        savedAt,
        sizeBytes: Buffer.byteLength(serializedStore, 'utf8'),
        studentCount: storeData.students.length,
        totalWeeks: storeData.students.reduce(
          (total: number, student: { weeks?: unknown[] }) =>
            total + (Array.isArray(student?.weeks) ? student.weeks.length : 0),
          0
        ),
        chunkCount: chunks.length,
      };
      for (let index = 0; index < chunks.length; index += 1) {
        if (!(await kvSetJson(chunkKey(id, index), chunks[index]))) {
          return sendJson(res, 503, { error: `Não foi possível salvar o bloco ${index + 1}.` });
        }
      }
      if (!(await saveManifest(manifest))) {
        return sendJson(res, 503, { error: 'Não foi possível concluir o backup no armazenamento.' });
      }
      return sendJson(res, 200, {
        ok: true,
        date: backupDate,
        filename: manifest.filename,
        kvSaved: true,
      });
    } catch (err) {
      return sendJson(res, 500, {
        ok: false,
        error: err instanceof Error ? err.message : 'Erro ao registrar backup.',
      });
    }
  }

  if (action === 'download') {
    if (req.method !== 'GET') {
      return sendJson(res, 405, { error: 'Método não permitido.' });
    }
    if (!isBackupFilename(filename)) {
      return sendJson(res, 400, { error: 'Nome de arquivo inválido.' });
    }
    const manifest = await kvGetJson<BackupManifest>(manifestKey(filename));
    if (manifest) {
      const rawPart = getQueryValue(req.query?.part);
      if (rawPart === '') return sendJson(res, 200, { ok: true, manifest });
      const part = Number(rawPart);
      if (!Number.isInteger(part) || part < 0 || part >= manifest.chunkCount) {
        return sendJson(res, 400, { error: 'Bloco de backup inválido.' });
      }
      const chunk = await kvGetJson<string>(chunkKey(manifest.id, part));
      if (typeof chunk !== 'string') {
        return sendJson(res, 404, { error: 'Bloco de backup não encontrado.' });
      }
      return sendJson(res, 200, { ok: true, chunk });
    }

    const date = filename.match(/^backup_auto_(\d{4}-\d{2}-\d{2})\.json$/)?.[1];
    const legacy = date
      ? await kvGetJson<{ store?: unknown }>(`backup:auto:${date}`)
      : null;
    if (legacy?.store) {
      return sendJson(res, 200, { ok: true, content: JSON.stringify(legacy.store) });
    }
    return sendJson(res, 404, { error: 'Arquivo de backup não encontrado.' });
  }

  if (action === 'delete') {
    if (req.method !== 'DELETE') {
      return sendJson(res, 405, { error: 'Método não permitido.' });
    }
    if (!isBackupFilename(filename)) {
      return sendJson(res, 400, { error: 'Nome de arquivo inválido.' });
    }
    const manifest = await kvGetJson<BackupManifest>(manifestKey(filename));
    if (manifest && !(await removeBackup(manifest))) {
      return sendJson(res, 503, { error: 'Não foi possível excluir o backup.' });
    }
    const nextIndex = ((await kvGetJson<string[]>(BACKUP_INDEX_KEY)) || []).filter(
      (name) => name !== filename
    );
    if (!(await kvSetJson(BACKUP_INDEX_KEY, nextIndex))) {
      return sendJson(res, 503, { error: 'Não foi possível atualizar o histórico de backups.' });
    }
    const legacyDate = filename.match(/^backup_auto_(\d{4}-\d{2}-\d{2})\.json$/)?.[1];
    if (legacyDate) await kvDelete(`backup:auto:${legacyDate}`);
    return sendJson(res, 200, { ok: true, filename });
  }

  return sendJson(res, 400, { error: 'Ação de backup inválida.' });
}
