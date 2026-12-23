import React, { useEffect, useState } from 'react';
import { getLatestStore, refreshStoreFromServer } from '../utils/storage';
import { appConfirm, appToast } from './AppDialogHost';
import { CheckCircle2, Database, Loader2, RefreshCw, AlertTriangle } from 'lucide-react';

interface TursoStatusPayload {
  ok?: boolean;
  configured?: boolean;
  reachable?: boolean;
  error?: string;
  counts?: {
    students?: number;
    pendingStudents?: number;
    exerciseLibrary?: number;
    workoutTemplates?: number;
    hasMainConfig?: boolean;
  };
}

interface TursoMigrationResult {
  ok: boolean;
  studentsMigrated: number;
  totalStudentsFound: number;
  totalWeeksMigrated: number;
  contactsMigrated: number;
  pendingMigrated: number;
  exercisesMigrated: number;
  templatesMigrated: number;
  mainConfigMigrated: boolean;
  errors?: string[];
  error?: string;
}

export const TursoMigrationCard: React.FC<{ onMigrated?: () => void }> = ({ onMigrated }) => {
  const [status, setStatus] = useState<TursoStatusPayload | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [showManualCreds, setShowManualCreds] = useState(false);
  const [tursoUrl, setTursoUrl] = useState('');
  const [tursoAuthToken, setTursoAuthToken] = useState('');
  const [result, setResult] = useState<TursoMigrationResult | null>(null);

  const loadTursoStatus = async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch('/api/migrate-to-turso', { cache: 'no-store' });
      const data = (await res.json()) as TursoStatusPayload;
      setStatus(data);
    } catch {
      setStatus({ configured: false, reachable: false, error: 'Falha ao verificar status do Turso.' });
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    void loadTursoStatus();
  }, []);

  const handleMigrate = async () => {
    if (migrating) return;
    const confirmed = await appConfirm(
      'Isso copiará todos os alunos, semanas de treino, cargas, contatos (WhatsApp e e-mail), cadastros pendentes, biblioteca de exercícios e modelos do Firebase e deste dispositivo para o banco Turso. Nenhum dado do Firebase será apagado.',
      {
        title: 'Migrar Firebase → Turso',
        confirmLabel: 'Migrar Agora',
      }
    );
    if (!confirmed) return;

    setMigrating(true);
    setResult(null);
    try {
      const localStore = getLatestStore();
      const bodyPayload: Record<string, any> = {
        localStore,
      };
      if (tursoUrl.trim() && tursoAuthToken.trim()) {
        bodyPayload.tursoUrl = tursoUrl.trim();
        bodyPayload.tursoAuthToken = tursoAuthToken.trim();
      }

      const res = await fetch('/api/migrate-to-turso', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      const data = (await res.json()) as TursoMigrationResult;
      setResult(data);

      if (res.ok && data.ok) {
        await refreshStoreFromServer(undefined, { force: true });
        appToast(
          `Migração concluída! ${data.studentsMigrated} alunos, ${data.totalWeeksMigrated} semanas de treino e ${data.contactsMigrated} contatos salvos no Turso.`,
          'success'
        );
        void loadTursoStatus();
        onMigrated?.();
      } else {
        appToast(
          data.error ||
            'A migração terminou com avisos. Verifique os detalhes abaixo.',
          'error'
        );
      }
    } catch (err: any) {
      appToast(err?.message || 'Erro de rede ao migrar para o Turso.', 'error');
    } finally {
      setMigrating(false);
    }
  };

  const isConfiguredAndReady = Boolean(status?.configured && status?.reachable);

  return (
    <div className="p-4 rounded-xl bg-[#180f0e] border border-[#d9ac3c]/50 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Database className="w-4 h-4 text-[#d9ac3c] shrink-0" />
          <div className="min-w-0">
            <strong className="text-xs sm:text-sm text-[#f2e8d2] block">
              Migração Firebase → Turso (Nuvem Principal)
            </strong>
            <span className="text-[11px] text-[#ab9a86] block">
              Transfere todos os alunos, treinos, cargas, contatos, exercícios e modelos para o Turso.
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold ${
              isConfiguredAndReady
                ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                : status?.configured
                ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86]'
            }`}
          >
            {loadingStatus
              ? 'Verificando...'
              : isConfiguredAndReady
              ? `Turso conectado (${status?.counts?.students ?? 0} alunos)`
              : status?.configured
              ? 'Turso configurado (inacessível)'
              : 'Turso não configurado'}
          </span>
          <button
            type="button"
            onClick={() => void loadTursoStatus()}
            disabled={loadingStatus}
            className="p-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#ab9a86] hover:text-[#d9ac3c] cursor-pointer disabled:opacity-50"
            title="Atualizar status do Turso"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {!isConfiguredAndReady && (
        <div className="text-[11px] text-[#ab9a86] bg-[#120a09] border border-[#3b1b18] rounded-lg p-2.5 space-y-1.5">
          <p>
            Configure <code className="text-[#d9ac3c]">TURSO_DATABASE_URL</code> e{' '}
            <code className="text-[#d9ac3c]">TURSO_AUTH_TOKEN</code> no Vercel para que todo novo salvamento vá direto para o Turso.
          </p>
          <button
            type="button"
            onClick={() => setShowManualCreds((prev) => !prev)}
            className="text-[#d9ac3c] font-semibold hover:underline cursor-pointer"
          >
            {showManualCreds
              ? 'Ocultar campos manuais'
              : 'Ou informar URL e Token do Turso agora apenas para migrar'}
          </button>
          {showManualCreds && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <input
                type="text"
                value={tursoUrl}
                onChange={(e) => setTursoUrl(e.target.value)}
                placeholder="libsql://seu-banco.turso.io"
                className="bg-[#1c100e] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-xs text-[#f2e8d2] focus:outline-none"
              />
              <input
                type="password"
                value={tursoAuthToken}
                onChange={(e) => setTursoAuthToken(e.target.value)}
                placeholder="TURSO_AUTH_TOKEN"
                className="bg-[#1c100e] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-xs text-[#f2e8d2] focus:outline-none"
              />
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={migrating}
          onClick={() => void handleMigrate()}
          className="min-h-[38px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 disabled:opacity-60 cursor-pointer flex items-center gap-1.5 shadow-md"
        >
          {migrating ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Database className="w-4 h-4" />
          )}
          <span>
            {migrating
              ? 'Migrando alunos, treinos e contatos...'
              : 'Migrar Firebase → Turso'}
          </span>
        </button>
      </div>

      {result && (
        <div
          className={`p-3 rounded-lg border text-xs space-y-1 ${
            result.ok
              ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
              : 'bg-amber-500/10 border-amber-500/40 text-amber-200'
          }`}
        >
          <div className="flex items-center gap-1.5 font-bold">
            {result.ok ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <span>
              {result.ok
                ? 'Migração concluída com sucesso!'
                : result.error || 'Migração finalizada com avisos'}
            </span>
          </div>
          {typeof result.studentsMigrated === 'number' && (
            <p className="text-[11px] opacity-90">
              Alunos: <strong>{result.studentsMigrated}/{result.totalStudentsFound}</strong> ·
              Semanas de treino: <strong>{result.totalWeeksMigrated}</strong> ·
              Contatos: <strong>{result.contactsMigrated}</strong> ·
              Pendentes: <strong>{result.pendingMigrated}</strong> ·
              Exercícios: <strong>{result.exercisesMigrated}</strong> ·
              Modelos: <strong>{result.templatesMigrated}</strong>
            </p>
          )}
          {Array.isArray(result.errors) && result.errors.length > 0 && (
            <p className="text-[11px] text-red-300">{result.errors.join(' | ')}</p>
          )}
        </div>
      )}
    </div>
  );
};
