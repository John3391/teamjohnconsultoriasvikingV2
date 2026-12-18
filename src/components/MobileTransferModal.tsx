import React, { useMemo, useState } from 'react';
import { TeamStore } from '../types';
import { iso } from '../utils/calc';
import {
  exportBackupJSON,
  getLatestStore,
  importBackupJSON,
  syncAllStudentsForTransfer,
} from '../utils/storage';
import { appConfirm, appToast } from './AppDialogHost';
import {
  Check,
  CloudUpload,
  Copy,
  Download,
  Loader2,
  MessageSquare,
  Share2,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';

interface MobileTransferModalProps {
  isOpen: boolean;
  store: TeamStore;
  onClose: () => void;
  onUpdateStore: (store: TeamStore) => void;
  onBackupCreated?: () => void;
}

export const MobileTransferModal: React.FC<MobileTransferModalProps> = ({
  isOpen,
  store,
  onClose,
  onUpdateStore,
  onBackupCreated,
}) => {
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [cloudResult, setCloudResult] = useState<{
    studentCount: number;
    cloudSyncedCount: number;
    firestoreCount: number;
    exerciseCount: number;
    templateCount: number;
    firestoreSynced: boolean;
    kvSynced: boolean;
    syncedAt: string;
  } | null>(null);
  const [isSharingFile, setIsSharingFile] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const appUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return window.location.origin;
  }, []);

  const isLocalhostOrigin = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const h = window.location.hostname.toLowerCase();
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
  }, []);

  const totalWeeks = useMemo(
    () => (store.students || []).reduce((acc, s) => acc + (s.weeks || []).length, 0),
    [store.students]
  );

  if (!isOpen) return null;

  const whatsappAppLinkText = [
    `📱 Link do app *${store.name || 'Team John Consultorias'}* para abrir no navegador do celular:`,
    appUrl,
    '',
    `Total salvo: ${store.students.length} aluno(s) e ${totalWeeks} semana(s) de treino.`,
  ].join('\n');

  const whatsappAppLinkUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(
    whatsappAppLinkText
  )}`;

  const handleSyncToCloud = async () => {
    if (isSyncingCloud) return;
    setIsSyncingCloud(true);
    try {
      const latest = getLatestStore();
      const res = await syncAllStudentsForTransfer(latest);
      if (res.ok) {
        const syncedCount = res.cloudSyncedCount ?? res.studentCount;
        setCloudResult({
          studentCount: res.studentCount,
          cloudSyncedCount: syncedCount,
          firestoreCount: res.firestoreCount,
          exerciseCount: res.exerciseCount ?? 0,
          templateCount: res.templateCount ?? 0,
          firestoreSynced: res.firestoreSynced,
          kvSynced: res.kvSynced,
          syncedAt: new Date().toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        });
        onBackupCreated?.();
        appToast(
          res.firestoreSynced
            ? `${res.firestoreCount || syncedCount} de ${res.studentCount} aluno(s), ${res.exerciseCount} exercício(s) e ${res.templateCount} template(s) salvos na nuvem (Firebase + Servidor)!`
            : `${syncedCount} de ${res.studentCount} aluno(s), ${res.exerciseCount} exercício(s) e ${res.templateCount} template(s) salvos na nuvem (Servidor)! Já pode abrir o app no navegador do celular.`,
          'success'
        );
      } else {
        appToast(
          res.error ||
            'Não foi possível sincronizar na nuvem agora. Use a opção de baixar o arquivo .json abaixo.',
          'error'
        );
      }
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const handleCopyUrl = async () => {
    if (!appUrl) return;
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopiedLink(true);
      appToast('Link do aplicativo copiado! Cole no navegador do celular.', 'success');
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      appToast(appUrl, 'info');
    }
  };

  const handleShareOrDownloadFile = async () => {
    if (isSharingFile) return;
    setIsSharingFile(true);
    try {
      const fileName = `backup_alunos_${iso(new Date())}.json`;
      const jsonStr = JSON.stringify(store, null, 2);
      const file = new File([jsonStr], fileName, { type: 'application/json' });
      const canShareFiles =
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] });

      if (canShareFiles) {
        try {
          await navigator.share({
            title: `Alunos - ${store.name || 'Team John'}`,
            text: `Backup com ${store.students.length} aluno(s) para abrir no celular.`,
            files: [file],
          });
          appToast('Arquivo de alunos compartilhado com sucesso!', 'success');
          return;
        } catch (err: any) {
          if (err?.name === 'AbortError') return;
        }
      }

      exportBackupJSON(store);
      appToast(
        'Arquivo .json baixado! Envie-o pelo WhatsApp/Drive para o celular e toque em "Restaurar Arquivo (.json)".',
        'success'
      );
    } finally {
      setIsSharingFile(false);
    }
  };

  const handleRestoreFileOnThisBrowser = async (file: File) => {
    if (!file || isImporting) return;
    const confirmed = await appConfirm(
      `Deseja importar e restaurar os alunos do arquivo "${file.name}" para este navegador e sincronizar com o servidor?`,
      {
        title: 'Importar Alunos para Este Navegador',
        confirmLabel: 'Importar Agora',
        danger: true,
      }
    );
    if (!confirmed) return;

    setIsImporting(true);
    try {
      const imported = await importBackupJSON(file);
      onUpdateStore(imported);
      const syncRes = await syncAllStudentsForTransfer(imported);
      onBackupCreated?.();
      if (syncRes.ok) {
        appToast(
          `${imported.students.length} aluno(s) restaurado(s) e sincronizado(s) na nuvem!`,
          'success'
        );
      } else {
        appToast(
          `${imported.students.length} aluno(s) carregado(s) neste navegador, mas o envio à nuvem falhou parcialmente: ${syncRes.error || 'verifique a conexão.'}`,
          'error'
        );
      }
      onClose();
    } catch (err: any) {
      appToast(err?.message || 'Arquivo .json inválido ou incompatível.', 'error');
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden shadow-[0_0_60px_rgba(217,172,60,0.22)]">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-[#3b1b18] flex items-start justify-between gap-3 bg-[#1b100f]">
          <div className="flex items-center gap-3 min-w-0">
            <span className="p-2.5 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40 shrink-0">
              <Smartphone className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c]">
                Salvar Alunos para Passar p/ Navegador do Celular
              </h2>
              <p className="text-xs text-[#ab9a86]">
                {store.students.length} aluno(s) · {totalWeeks} semana(s) de treino pronto(s) para transferência
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
            aria-label="Fechar janela de transferência para celular"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Option 1: Cloud Sync + Link */}
          <div className="p-4 rounded-xl bg-[#1a100f] border border-[#d9ac3c]/45 space-y-3">
            <div className="space-y-1">
              <h3 className="font-cinzel text-sm font-bold text-[#d9ac3c]">
                1. Salvar Todos no Firebase (PC e Celular)
              </h3>
              <p className="text-xs text-[#ab9a86] leading-relaxed">
                Envia todos os alunos cadastrados, senhas e treinos deste navegador para o Firebase (nuvem) e para o servidor, permitindo acesso completo no PC e no celular.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleSyncToCloud()}
              disabled={isSyncingCloud}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs sm:text-sm hover:brightness-110 disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer shadow-md"
            >
              {isSyncingCloud ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Salvando {store.students.length} aluno(s) no Firebase...</span>
                </>
              ) : (
                <>
                  <CloudUpload className="w-4 h-4" />
                  <span>Salvar Todos os Alunos no Firebase Agora</span>
                </>
              )}
            </button>

            {cloudResult && (
              <div className="p-2.5 rounded-lg bg-[#121c15] border border-emerald-500/50 text-xs text-emerald-200 flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  {cloudResult.firestoreSynced
                    ? `${cloudResult.firestoreCount || cloudResult.cloudSyncedCount} de ${cloudResult.studentCount} aluno(s), ${cloudResult.exerciseCount} exercício(s) e ${cloudResult.templateCount} template(s) salvos no Firebase + Servidor às ${cloudResult.syncedAt}.`
                    : `${cloudResult.cloudSyncedCount} de ${cloudResult.studentCount} aluno(s), ${cloudResult.exerciseCount} exercício(s) e ${cloudResult.templateCount} template(s) salvos no Servidor às ${cloudResult.syncedAt}.`}
                </span>
              </div>
            )}

            <div className="pt-1 space-y-2">
              <span className="text-[11px] font-semibold text-[#ab9a86] block">
                Link para abrir no navegador do celular:
              </span>
              {isLocalhostOrigin && (
                <div className="p-2.5 rounded-lg bg-amber-950/50 border border-amber-500/50 text-[11px] text-amber-200 leading-relaxed">
                  <strong>Aviso:</strong> você está acessando via <code className="font-mono">localhost</code>, que só abre neste mesmo PC. Para abrir no celular, acesse pelo link publicado (Vercel) ou envie o arquivo <strong className="text-[#f2e8d2]">.json</strong> abaixo.
                </div>
              )}
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  readOnly
                  value={appUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="flex-1 bg-[#120a0a] border border-[#3b1b18] rounded-xl px-3 py-2 text-xs font-mono text-[#f2e8d2] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className="min-h-[38px] px-3 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 hover:border-[#d9ac3c] text-xs font-semibold text-[#d9ac3c] flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'Copiado!' : 'Copiar Link'}</span>
                </button>
                <a
                  href={whatsappAppLinkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] px-3 py-2 rounded-xl bg-[#132c1d] border border-emerald-500/70 hover:bg-emerald-600/25 text-emerald-200 text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 transition-colors"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Mandar p/ Meu WhatsApp</span>
                </a>
              </div>
            </div>
          </div>

          {/* Option 2: Portable JSON Export */}
          <div className="p-4 rounded-xl bg-[#1a100f] border border-[#3b1b18] space-y-3">
            <div className="space-y-1">
              <h3 className="font-cinzel text-sm font-bold text-[#f2e8d2]">
                2. Salvar Arquivo Portátil (.json) para Passar ao Celular
              </h3>
              <p className="text-xs text-[#ab9a86] leading-relaxed">
                Gera um arquivo único com todos os alunos, treinos, dietas e senhas. Você pode mandar o arquivo pelo WhatsApp ou Google Drive e restaurá-lo direto no navegador do celular.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  exportBackupJSON(store);
                  appToast(
                    `Arquivo .json salvo com ${store.students.length} aluno(s)!`,
                    'success'
                  );
                }}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 hover:bg-[#d9ac3c] hover:text-black text-[#d9ac3c] font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Baixar Arquivo (.json)</span>
              </button>

              <button
                type="button"
                onClick={() => void handleShareOrDownloadFile()}
                disabled={isSharingFile}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#211312] border border-emerald-500/60 hover:bg-emerald-500/20 text-emerald-300 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
              >
                <Share2 className="w-4 h-4" />
                <span>Compartilhar p/ WhatsApp / Drive</span>
              </button>
            </div>
          </div>

          {/* Option 3: Restore on receiving phone browser */}
          <div className="p-4 rounded-xl bg-[#1a100f] border border-emerald-500/35 space-y-3">
            <div className="space-y-1">
              <h3 className="font-cinzel text-sm font-bold text-emerald-300">
                3. Já está no Celular? Restaurar Arquivo Recebido
              </h3>
              <p className="text-xs text-[#ab9a86] leading-relaxed">
                Se você abriu o app no navegador do celular e recebeu o arquivo <strong className="text-[#f2e8d2]">.json</strong>, selecione-o abaixo para carregar todos os alunos imediatamente.
              </p>
            </div>

            <label className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#121c15] border border-emerald-500/60 hover:bg-emerald-500/20 text-emerald-200 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors">
              {isImporting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Importando alunos...</span>
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  <span>Selecionar Arquivo (.json) e Restaurar Aqui</span>
                </>
              )}
              <input
                type="file"
                accept=".json,application/json,text/plain,*/*"
                className="hidden"
                disabled={isImporting}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleRestoreFileOnThisBrowser(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
