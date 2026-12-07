import React, { useEffect, useState } from 'react';
import { Database, Download, FileText, Loader2, PlusCircle, RefreshCw } from 'lucide-react';
import { TeamStore } from '../types';
import { formatDateBR } from '../utils/calc';
import {
  downloadServerBackupByName,
  saveServerBackupSnapshot,
} from '../utils/firebaseStorageBackup';
import { appToast } from './AppDialogHost';

interface BackupItem {
  filename: string;
  sizeBytes: number;
  mtime: string;
  studentCount: number;
  totalWeeks: number;
}

interface BackupHistorySectionProps {
  store?: TeamStore;
  refreshKey?: number;
}

export const BackupHistorySection: React.FC<BackupHistorySectionProps> = ({
  store,
  refreshKey = 0,
}) => {
  const [backups, setBackups] = useState<BackupItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);

  const loadBackups = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/backups?action=history', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && Array.isArray(data.backups)) {
        setBackups(data.backups);
      } else {
        appToast(
          data?.error || 'Não foi possível carregar o histórico de backups do servidor.',
          'error'
        );
      }
    } catch {
      appToast('Não foi possível carregar o histórico de backups do servidor.', 'info');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadBackups();
  }, [refreshKey]);

  const handleCreateSnapshot = async () => {
    if (!store || creating) return;
    setCreating(true);
    try {
      const result = await saveServerBackupSnapshot(store);
      if (result.ok && result.item) {
        appToast(`Ponto de backup salvo (${result.item.name}).`, 'success');
        await loadBackups();
      } else {
        appToast(
          result.errorMessage || 'Não foi possível gerar o arquivo de backup no servidor.',
          'error'
        );
      }
    } catch {
      appToast('Erro de conexão ao salvar backup no servidor.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleDownload = async (filename: string) => {
    if (downloading) return;
    setDownloading(filename);
    try {
      await downloadServerBackupByName(filename);
    } catch (err) {
      appToast(
        err instanceof Error ? err.message : 'Não foi possível baixar o backup do servidor.',
        'error'
      );
    } finally {
      setDownloading(null);
    }
  };

  const formatSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="card-viking p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#3b1b18]">
        <div className="flex items-center gap-2.5">
          <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40">
            <Database className="w-5 h-5" />
          </span>
          <div>
            <h3 className="font-cinzel text-base font-bold text-[#f2e8d2]">
              Histórico dos Últimos 5 Backups (.json)
            </h3>
            <p className="text-xs text-[#ab9a86]">
              Auditoria de quando os dados dos alunos e treinos foram salvos pela última vez
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {store && (
            <button
              type="button"
              onClick={() => void handleCreateSnapshot()}
              disabled={creating}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold flex items-center gap-1.5 hover:brightness-110 disabled:opacity-60 cursor-pointer shadow-sm"
            >
              {creating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <PlusCircle className="w-3.5 h-3.5" />
              )}
              <span>Gerar Backup Agora (.json)</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadBackups()}
            disabled={loading}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#d9ac3c] flex items-center gap-1.5 cursor-pointer transition-colors"
            title="Atualizar histórico"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>
        </div>
      </div>

      {backups.length === 0 ? (
        <div className="p-6 text-center text-xs text-[#ab9a86] bg-[#150c0c] rounded-xl border border-[#3b1b18]">
          Nenhum arquivo de backup automático (.json) encontrado no servidor ainda.
        </div>
      ) : (
        <div className="space-y-2.5">
          {backups.map((b, idx) => {
            const dateObj = new Date(b.mtime);
            const dateStr = !isNaN(dateObj.getTime())
              ? `${formatDateBR(b.mtime.slice(0, 10))} às ${dateObj.toLocaleTimeString('pt-BR', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}`
              : b.mtime;

            return (
              <div
                key={b.filename}
                className="p-3.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-[#211312] border border-[#d9ac3c]/30 flex items-center justify-center text-[#d9ac3c] shrink-0 mt-0.5">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      {idx === 0 && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">
                          Mais recente
                        </span>
                      )}
                      <strong className="text-xs font-mono font-bold text-[#f2e8d2] truncate">
                        {b.filename}
                      </strong>
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#211312] text-[#d9ac3c] border border-[#3b1b18]">
                        {formatSize(b.sizeBytes)}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#ab9a86] flex items-center gap-2 flex-wrap">
                      <span>Gerado em: <strong className="text-[#f2e8d2]">{dateStr}</strong></span>
                      <span>·</span>
                      <span>{b.studentCount} aluno(s)</span>
                      <span>·</span>
                      <span>{b.totalWeeks} semana(s)</span>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleDownload(b.filename)}
                  disabled={Boolean(downloading)}
                  className="min-h-[38px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center justify-center gap-1.5 shrink-0 shadow-sm disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{downloading === b.filename ? 'Baixando...' : 'Baixar .json'}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
