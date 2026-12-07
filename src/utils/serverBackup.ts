import type { TeamStore } from '../types';

export type ServerBackupType = 'auto-daily' | 'manual';

export interface ServerBackupResult {
  ok: boolean;
  filename?: string;
  date?: string;
  error?: string;
}

const BACKUP_CHUNK_SIZE = 200_000;

export const saveServerBackup = async (
  store: TeamStore,
  backupType: ServerBackupType = 'auto-daily',
  backupDate = new Date().toISOString().slice(0, 10)
): Promise<ServerBackupResult> => {
  if (!Array.isArray(store.students)) {
    return { ok: false, error: 'Dados de backup inválidos.' };
  }

  const serializedStore = JSON.stringify(store);
  const chunks = Array.from(
    { length: Math.ceil(serializedStore.length / BACKUP_CHUNK_SIZE) },
    (_, index) =>
      serializedStore.slice(
        index * BACKUP_CHUNK_SIZE,
        (index + 1) * BACKUP_CHUNK_SIZE
      )
  );
  const totalWeeks = store.students.reduce(
    (total, student) => total + (Array.isArray(student.weeks) ? student.weeks.length : 0),
    0
  );

  const post = async (
    action: string,
    body: Record<string, unknown>
  ): Promise<Record<string, unknown>> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const response = await fetch(`/api/backups?action=${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok || data.ok !== true) {
        throw new Error(
          typeof data.error === 'string'
            ? data.error
            : `Falha no servidor de backup (HTTP ${response.status}).`
        );
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  };

  let uploadId: string | null = null;
  try {
    const begin = await post('begin', {
      backupType,
      backupDate,
      sizeBytes: new Blob([serializedStore]).size,
      studentCount: store.students.length,
      totalWeeks,
      chunkCount: chunks.length,
    });
    if (typeof begin.id !== 'string' || !begin.id) {
      throw new Error('O servidor não iniciou o upload do backup.');
    }
    uploadId = begin.id;

    for (let index = 0; index < chunks.length; index += 1) {
      await post('chunk', { id: begin.id, index, data: chunks[index] });
    }

    const finalized = await post('finalize', { id: begin.id });
    uploadId = null;
    return {
      ok: true,
      filename:
        typeof finalized.filename === 'string' ? finalized.filename : undefined,
      date: typeof finalized.date === 'string' ? finalized.date : undefined,
    };
  } catch (err) {
    if (uploadId) {
      try {
        const aborted = await post('abort', { id: uploadId });
        if (aborted.ok !== true) console.warn('O servidor não limpou o upload incompleto do backup.');
      } catch {
        console.warn('Não foi possível limpar o upload incompleto do backup.');
      }
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err || 'Erro de conexão'),
    };
  }
};
