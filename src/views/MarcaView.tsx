import React, { useState } from 'react';
import { TeamStore } from '../types';
import {
  saveStore,
  createSeedData,
  exportBackupJSON,
  getLatestStore,
  importBackupJSON,
  syncAllStudentsForTransfer,
} from '../utils/storage';
import { IMAGE_ACCEPT_ATTR, compressImageToDataUrl } from '../utils/imageUpload';
import { Upload, Trash2, RefreshCw, Download, FileJson } from 'lucide-react';
import { appConfirm, appToast } from '../components/AppDialogHost';
import { TursoMigrationCard } from '../components/TursoMigrationCard';

interface MarcaViewProps {
  store: TeamStore;
  onUpdateStore: (newStore: TeamStore) => void;
}

export const MarcaView: React.FC<MarcaViewProps> = ({ store, onUpdateStore }) => {
  const [backupMessage, setBackupMessage] = useState<string | null>(null);

  const processImage = async (file: File, callback: (url: string) => void) => {
    try {
      const compressed = await compressImageToDataUrl(file, {
        maxDimension: 300,
        quality: 0.9,
        preferredFormat: 'auto',
      });
      callback(compressed);
    } catch (err: any) {
      appToast(err?.message || 'Não foi possível processar esta imagem.', 'error');
    }
  };

  const handleLogoUpload = (file: File) => {
    processImage(file, (url) => {
      const updatedStore = { ...store, logo: url };
      const committed = saveStore(updatedStore, { immediate: true });
      onUpdateStore(committed);
    });
  };

  const handleRemoveLogo = () => {
    const updatedStore = { ...store, logo: null };
    const committed = saveStore(updatedStore, { immediate: true });
    onUpdateStore(committed);
  };

  const handleNameChange = (name: string) => {
    const updatedStore = { ...store, name };
    const committed = saveStore(updatedStore, { immediate: true });
    onUpdateStore(committed);
  };

  const handleExportBackup = () => {
    exportBackupJSON(store);
    setBackupMessage('✔ Arquivo de backup JSON gerado e baixado com sucesso!');
    setTimeout(() => setBackupMessage(null), 5000);
  };

  const handleImportBackup = async (file: File) => {
    if (!file) return;
    if (
      await appConfirm(
        'Deseja importar este arquivo de backup? Os dados atuais serão substituídos pelos do arquivo.',
        { title: 'Restaurar Backup', confirmLabel: 'Importar', danger: true }
      )
    ) {
      try {
        const imported = await importBackupJSON(file);
        onUpdateStore(imported);
        const syncRes = await syncAllStudentsForTransfer(imported);
        if (syncRes.ok) {
          setBackupMessage('✔ Backup restaurado e sincronizado na nuvem com sucesso!');
          appToast('Backup restaurado e sincronizado na nuvem com sucesso!', 'success');
        } else {
          setBackupMessage('⚠ Backup restaurado neste navegador, mas falhou ao enviar tudo para a nuvem.');
          appToast(
            `Backup restaurado localmente, mas a nuvem retornou erro: ${syncRes.error || 'verifique a conexão.'}`,
            'error'
          );
        }
        setTimeout(() => setBackupMessage(null), 5000);
      } catch (err: any) {
        appToast(err?.message || String(err) || 'Falha ao importar arquivo JSON.', 'error');
      }
    }
  };

  const handleResetData = async () => {
    if (
      await appConfirm(
        'Deseja restaurar todos os dados para o exemplo inicial? As alterações locais serão substituídas.',
        { title: 'Restaurar Exemplo Inicial', confirmLabel: 'Restaurar', danger: true }
      )
    ) {
      const seed = createSeedData(true);
      saveStore(seed);
      onUpdateStore(seed);
      appToast('Dados restaurados com sucesso!', 'success');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-fade-in">
      {/* Team Logo & Name Card */}
      <div className="card-viking p-6 space-y-4">
        <h3 className="font-cinzel text-lg font-bold text-[#d9ac3c]">
          Logotipo e Nome da Equipe
        </h3>

        <div className="flex flex-wrap items-center gap-6 py-2">
          <div className="w-24 h-24 rounded-full border-2 border-[#d9ac3c] bg-[#211312] overflow-hidden flex items-center justify-center flex-none shadow-md">
            {store.logo ? (
              <img src={store.logo} alt="Logo" className="w-full h-full object-cover" />
            ) : (
              <svg viewBox="0 0 64 64" className="w-full h-full p-3">
                <path
                  d="M32 6 54 14v18c0 14-10 22-22 26C20 54 10 46 10 32V14z"
                  fill="none"
                  stroke="#d9ac3c"
                  strokeWidth="3"
                />
                <path
                  d="M20 24l24 18M44 24 20 42"
                  stroke="#d9ac3c"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <circle cx="32" cy="33" r="5" fill="#c0261c" />
              </svg>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <label className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 cursor-pointer flex items-center gap-1.5 shadow-md">
              <Upload className="w-4 h-4" />
              <span>Inserir Logotipo</span>
              <input
                type="file"
                accept={IMAGE_ACCEPT_ATTR}
                className="sr-only"
                onChange={(e) => {
                  if (e.target.files?.[0]) handleLogoUpload(e.target.files[0]);
                  e.target.value = '';
                }}
              />
            </label>

            {store.logo && (
              <button
                onClick={handleRemoveLogo}
                className="px-4 py-2 rounded-xl border border-[#3b1b18] text-[#f2e8d2] font-semibold text-xs hover:border-[#c0261c] flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4 text-[#c0261c]" />
                <span>Remover Logo</span>
              </button>
            )}
          </div>
        </div>

        <div className="pt-3 border-t border-[#3b1b18]">
          <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Nome da Equipe / Consultoria</label>
          <input
            type="text"
            value={store.name}
            onChange={(e) => handleNameChange(e.target.value)}
            className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
          />
        </div>
      </div>

      {/* Backup Export / Import Card */}
      <div className="card-viking p-6 space-y-4">
        <h3 className="font-cinzel text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
          <FileJson className="w-5 h-5 text-[#d9ac3c]" />
          <span>Backup e Exportação de Dados</span>
        </h3>
        <p className="text-xs text-[#ab9a86]">
          Faça o download de um arquivo JSON contendo todos os dados cadastrados no aplicativo (alunos, treinos, 1RM, biblioteca, histórico de pagamentos e competições). Você pode guardar esta cópia com segurança ou restaurá-la a qualquer momento.
        </p>

        <div className="flex flex-wrap gap-3 pt-2">
          <button
            onClick={handleExportBackup}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center gap-2 shadow-md transition-all"
          >
            <Download className="w-4 h-4" />
            <span>Exportar Backup (JSON)</span>
          </button>

          <label className="px-5 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] font-bold text-xs cursor-pointer flex items-center gap-2 transition-all">
            <Upload className="w-4 h-4 text-[#d9ac3c]" />
            <span>Restaurar Backup (JSON)</span>
            <input
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={(e) => {
                if (e.target.files?.[0]) {
                  handleImportBackup(e.target.files[0]);
                  e.target.value = '';
                }
              }}
            />
          </label>
        </div>

        {backupMessage && (
          <div className="p-3 rounded-xl bg-[#211312] border border-[#d9ac3c] text-[#d9ac3c] text-xs font-semibold animate-fade-in">
            {backupMessage}
          </div>
        )}
      </div>

      {/* Turso Cloud Migration Card */}
      <div className="card-viking p-6 space-y-3">
        <TursoMigrationCard
          onMigrated={() => {
            onUpdateStore(getLatestStore());
          }}
        />
      </div>

      {/* Demo Reset Card */}
      <div className="card-viking p-6 space-y-3">
        <h3 className="font-cinzel text-lg font-bold text-[#d9ac3c]">Restaurar Exemplo Inicial</h3>
        <p className="text-xs text-[#ab9a86]">
          Caso deseje reiniciar o aplicativo com os guerreiros e treinos de demonstração originais, clique no botão abaixo.
        </p>

        <div className="pt-2">
          <button
            onClick={handleResetData}
            className="px-4 py-2.5 rounded-xl bg-[#c0261c]/20 border border-[#c0261c] text-[#c0261c] font-bold text-xs hover:bg-[#c0261c] hover:text-white transition-all flex items-center gap-2"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Restaurar Dados Exemplo</span>
          </button>
        </div>
      </div>
    </div>
  );
};
