import React, { useEffect, useState } from 'react';
import { SyncLogEntry } from '../types';
import {
  getSyncLogs,
  clearSyncLogs,
  refreshStoreFromServer,
  getSyncStatus,
  SyncStatus,
} from '../utils/storage';
import { appToast } from './AppDialogHost';
import { AlertCircle, CheckCircle2, Clock, Info, Loader2, RefreshCw, Trash2, X } from 'lucide-react';
import { TursoMigrationCard } from './TursoMigrationCard';

interface SyncDiagnosticsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRefreshStore: () => void;
}

export const SyncDiagnosticsModal: React.FC<SyncDiagnosticsModalProps> = ({
  isOpen,
  onClose,
  onRefreshStore,
}) => {
  const [logs, setLogs] = useState<SyncLogEntry[]>([]);
  const [status, setStatus] = useState<SyncStatus>(getSyncStatus);
  const [refreshing, setRefreshing] = useState(false);

  const loadLogs = () => {
    setLogs(getSyncLogs());
    setStatus(getSyncStatus());
  };

  useEffect(() => {
    if (isOpen) {
      loadLogs();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleManualRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const res = await refreshStoreFromServer(undefined, { force: true });
      onRefreshStore();
      loadLogs();
      if (res.ok) {
        appToast('Sincronização forçada concluída!', 'success');
      } else if (res.reason === 'quota') {
        appToast('Cota diária do Firebase atingida; usando servidor de reserva.', 'info');
      } else {
        appToast('Sem resposta da nuvem no momento. Dados seguem salvos localmente.', 'error');
      }
    } catch (err: any) {
      appToast(err?.message || 'Erro ao sincronizar com o servidor.', 'error');
      loadLogs();
    } finally {
      setRefreshing(false);
    }
  };

  const handleClearLogs = () => {
    clearSyncLogs();
    setLogs([]);
    appToast('Histórico de logs de sincronização limpo.', 'info');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-2xl max-h-[90dvh] flex flex-col shadow-[0_0_60px_rgba(217,172,60,0.25)]">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-[#3b1b18]">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40">
              <Clock className="w-5 h-5" />
            </span>
            <div>
              <h2 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
                Diagnóstico &amp; Log de Sincronização
              </h2>
              <p className="text-xs text-[#ab9a86]">
                Histórico detalhado de requisições, sucessos, erros de rede e estado dos alunos.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
            aria-label="Fechar modal de diagnóstico"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Actions bar */}
        <div className="px-5 py-3 bg-[#1a0f0e] border-b border-[#3b1b18] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void handleManualRefresh()}
              className="min-h-[38px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 disabled:opacity-60 cursor-pointer flex items-center gap-1.5 shadow-md transition-all"
            >
              {refreshing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>Forçar Sincronização Agora</span>
            </button>

            <span
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                status.phase === 'offline' || status.phase === 'quota'
                  ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                  : status.hasPending
                  ? 'bg-[#d9ac3c]/15 border-[#d9ac3c]/50 text-[#d9ac3c]'
                  : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              }`}
            >
              {status.phase === 'offline'
                ? `Offline${status.pendingCount > 0 ? ` · ${status.pendingCount} pendente(s)` : ''}`
                : status.phase === 'quota'
                ? 'Modo econômico'
                : status.hasPending
                ? `Pendente (${status.pendingCount})`
                : status.primaryBackend === 'turso'
                ? 'Sincronizado (Turso)'
                : status.connectionSource === 'server-fallback'
                ? 'Sincronizado (Servidor)'
                : 'Sincronizado'}
            </span>
          </div>

          {logs.length > 0 && (
            <button
              type="button"
              onClick={handleClearLogs}
              className="min-h-[38px] px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-red-500/60 text-xs font-semibold text-[#ab9a86] hover:text-red-300 cursor-pointer flex items-center gap-1.5 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Limpar Logs</span>
            </button>
          )}
        </div>

        {/* Logs list */}
        <div className="flex-1 overflow-y-auto p-5 space-y-2.5 divide-y divide-[#3b1b18]/40">
          <div className="pb-3">
            <TursoMigrationCard
              onMigrated={() => {
                onRefreshStore();
                loadLogs();
              }}
            />
          </div>
          {logs.length === 0 ? (
            <div className="py-12 text-center text-[#ab9a86] space-y-2">
              <Info className="w-8 h-8 mx-auto text-[#d9ac3c]/50" />
              <p className="text-sm font-medium">Nenhum evento de sincronização registrado ainda.</p>
              <p className="text-xs text-[#ab9a86]/70">
                Os eventos de salvamento, carregamento e erros de rede aparecerão aqui automaticamente.
              </p>
            </div>
          ) : (
            logs.map((log) => {
              const timeStr = new Date(log.timestamp).toLocaleTimeString('pt-BR', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              });
              const dateStr = new Date(log.timestamp).toLocaleDateString('pt-BR');

              return (
                <div key={log.id} className="pt-2.5 first:pt-0 flex items-start gap-3">
                  <div className="mt-0.5 shrink-0">
                    {log.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : log.type === 'error' ? (
                      <AlertCircle className="w-4 h-4 text-red-400" />
                    ) : (
                      <Info className="w-4 h-4 text-[#d9ac3c]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#f2e8d2] truncate">
                        {log.source}
                      </span>
                      <span className="font-mono text-[10px] text-[#ab9a86] shrink-0">
                        {dateStr} às {timeStr}
                      </span>
                    </div>
                    <p className="text-xs text-[#ab9a86] leading-relaxed">{log.message}</p>
                    {log.details && (
                      <pre className="text-[10px] font-mono text-[#d9ac3c]/90 bg-[#100808] p-2 rounded-lg border border-[#3b1b18] overflow-x-auto whitespace-pre-wrap">
                        {log.details}
                      </pre>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-[#3b1b18] bg-[#1a0f0e] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
