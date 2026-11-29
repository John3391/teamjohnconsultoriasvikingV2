import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  ClipboardList,
  ExternalLink,
  FileText,
  FolderOpen,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type { Student, TeamStore } from '../types';
import { hashPassword, uid } from '../utils/calc';
import { flushPendingStoreSync, saveStore } from '../utils/storage';
import {
  createAnamnesisGoogleForm,
  deleteDriveFile,
  type DriveFormFile,
  getAccessToken,
  getCurrentGoogleUser,
  getFormMetadata,
  getFormResponses,
  googleSignIn,
  googleSignInRedirect,
  initWorkspaceAuth,
  listDriveForms,
  createSpreadsheet,
  addSheetTab,
  updateSheetValues,
  buildStudentAnamnesisAndEvolutionSheetRows,
  type FormMetadata,
  type FormResponsesResponse,
  WorkspaceAuthExpiredError,
  workspaceLogout,
} from '../utils/googleWorkspace';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { appToast } from '../components/AppDialogHost';

interface GoogleFormsViewProps {
  store: TeamStore;
  onUpdateStore: (newStore: TeamStore) => void;
}

interface PendingConfirmation {
  title: string;
  description: string;
  details: string[];
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
}

const formatDriveDate = (iso?: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const GoogleFormsView: React.FC<GoogleFormsViewProps> = ({
  store,
  onUpdateStore,
}) => {
  const [needsAuth, setNeedsAuth] = useState<boolean>(true);
  const [googleUser, setGoogleUser] = useState<User | null>(getCurrentGoogleUser);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);

  const [driveForms, setDriveForms] = useState<DriveFormFile[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [directUrlInput, setDirectUrlInput] = useState<string>('');
  const [isLoadingForms, setIsLoadingForms] = useState<boolean>(false);

  const [activeForm, setActiveForm] = useState<FormMetadata | null>(null);
  const [formResponses, setFormResponses] = useState<FormResponsesResponse | null>(null);
  const [isLoadingFormDetails, setIsLoadingFormDetails] = useState<boolean>(false);

  const [isBusyAction, setIsBusyAction] = useState<boolean>(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(
    null
  );

  const handleApiError = useCallback((err: unknown, fallbackMessage: string) => {
    if (err instanceof WorkspaceAuthExpiredError) {
      setNeedsAuth(true);
      appToast(err.message, 'info');
      return;
    }
    const msg = err instanceof Error ? err.message : fallbackMessage;
    appToast(msg || fallbackMessage, 'error');
  }, []);

  const fetchDriveForms = useCallback(
    async (queryText = searchQuery) => {
      const token = await getAccessToken();
      if (!token) {
        setNeedsAuth(true);
        return;
      }
      setIsLoadingForms(true);
      try {
        const files = await listDriveForms(queryText);
        setDriveForms(files);
      } catch (err) {
        handleApiError(err, 'Não foi possível listar os formulários do Google Drive.');
      } finally {
        setIsLoadingForms(false);
      }
    },
    [searchQuery, handleApiError]
  );

  useEffect(() => {
    const unsubscribe = initWorkspaceAuth(
      (user) => {
        setGoogleUser(user);
        setNeedsAuth(false);
      },
      (user) => {
        setGoogleUser(user);
        setNeedsAuth(true);
      }
    );

    void getAccessToken().then((token) => {
      if (token) {
        setNeedsAuth(false);
        void fetchDriveForms('');
      }
    });

    return () => unsubscribe();
  }, [fetchDriveForms]);

  const handleGoogleLogin = async (forceSelect = false) => {
    setIsLoggingIn(true);
    try {
      const result = await googleSignIn(forceSelect);
      setGoogleUser(result.user);
      setNeedsAuth(false);
      appToast('Conta Google conectada ao Google Forms!', 'success');
      await fetchDriveForms(searchQuery);
    } catch (err: any) {
      console.error('[GoogleFormsView] Login Error:', {
        code: err?.code,
        message: err?.message,
        stack: err?.stack,
        full: err,
      });
      const msg =
        err?.code === 'auth/popup-closed-by-user'
          ? 'Login cancelado antes da conclusão.'
          : err?.message || 'Não foi possível conectar com o Google.';
      appToast(msg, 'error');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleRedirectLogin = async (forceSelect = false) => {
    setIsLoggingIn(true);
    try {
      await googleSignInRedirect(forceSelect);
    } catch (err: any) {
      console.error('[GoogleFormsView] Redirect Login Error:', {
        message: err?.message,
        stack: err?.stack,
        full: err,
      });
      appToast(err?.message || 'Erro ao redirecionar para o Google.', 'error');
      setIsLoggingIn(false);
    }
  };

  const handleGoogleLogout = async () => {
    await workspaceLogout();
    setGoogleUser(null);
    setNeedsAuth(true);
    setDriveForms([]);
    setActiveForm(null);
    setFormResponses(null);
    appToast('Sessão do Google desconectada.', 'info');
  };

  const loadFormDetails = async (formId: string) => {
    if (!formId.trim()) return;
    setIsLoadingFormDetails(true);
    try {
      const [meta, resp] = await Promise.all([
        getFormMetadata(formId),
        getFormResponses(formId),
      ]);
      setActiveForm(meta);
      setFormResponses(resp);
    } catch (err) {
      handleApiError(err, 'Não foi possível carregar os detalhes ou respostas do formulário.');
    } finally {
      setIsLoadingFormDetails(false);
    }
  };

  const requestCreateAnamnesisForm = () => {
    setPendingConfirm({
      title: 'Criar Formulário Oficial de Anamnese no Google Drive?',
      description:
        'Um novo Google Form profissional com perguntas de triagem de força, modalidade, 1RM, lesões e sono será criado na sua conta Google Drive.',
      details: [
        `Título: ${store.name} - Anamnese & Avaliação Inicial`,
        'Perguntas incluídas: Nome, Modalidade, 1RM, E-mail, Telefone, Lesões e Sono',
      ],
      confirmLabel: 'Criar Formulário',
      onConfirm: async () => {
        const created = await createAnamnesisGoogleForm(store.name);
        await fetchDriveForms(searchQuery);
        await loadFormDetails(created.formId);
        appToast('Formulário de anamnese criado com sucesso!', 'success');
      },
    });
  };

  const requestDeleteForm = (file: DriveFormFile) => {
    setPendingConfirm({
      title: `Excluir o formulário "${file.name}" do Google Drive?`,
      description:
        'Esta ação removerá permanentemente o formulário da sua conta do Google Drive e não pode ser desfeita.',
      details: [`Arquivo: ${file.name}`, `ID: ${file.id}`],
      confirmLabel: 'Confirmar Exclusão',
      danger: true,
      onConfirm: async () => {
        await deleteDriveFile(file.id);
        if (activeForm?.formId === file.id) {
          setActiveForm(null);
          setFormResponses(null);
        }
        await fetchDriveForms(searchQuery);
        appToast(`Formulário "${file.name}" excluído do Google Drive.`, 'success');
      },
    });
  };

  const [selectedStudentIdForExport, setSelectedStudentIdForExport] = useState<string>(
    () => store.students[0]?.id || ''
  );

  const runConfirmedAction = async () => {
    if (!pendingConfirm || isBusyAction) return;
    setIsBusyAction(true);
    try {
      await pendingConfirm.onConfirm();
      setPendingConfirm(null);
    } catch (err) {
      handleApiError(err, 'Não foi possível concluir a operação no Google Forms.');
    } finally {
      setIsBusyAction(false);
    }
  };

  const requestExportStudentAnamnesisToSheets = () => {
    const targetStudent = store.students.find(
      (s) => s.id === selectedStudentIdForExport
    );
    if (!targetStudent) {
      appToast('Selecione um aluno para exportar a anamnese e histórico.', 'info');
      return;
    }

    const todayBr = new Date().toLocaleDateString('pt-BR');
    const sheetTitle = `Anamnese & Evolução - ${targetStudent.name} (${todayBr})`;
    const tabTitle = `Anamnese_${targetStudent.name.slice(0, 20).replace(/[^a-zA-Z0-9]/g, '_')}`;
    const rows = buildStudentAnamnesisAndEvolutionSheetRows(targetStudent);

    setPendingConfirm({
      title: `Exportar anamnese e evolução de "${targetStudent.name}" para o Google Sheets?`,
      description:
        'Uma nova planilha será criada no seu Google Drive contendo o perfil de anamnese, histórico de 1RM, evolução de peso e registros de treino organizados em abas.',
      details: [
        `Aluno: ${targetStudent.name}`,
        `Planilha: ${sheetTitle}`,
        `Aba: ${tabTitle} (${rows.length} linhas de dados)`,
      ],
      confirmLabel: 'Criar Planilha no Drive',
      onConfirm: async () => {
        await createSpreadsheet(sheetTitle, [
          { title: 'Anamnese & Histórico', rows },
        ]);
        appToast(`Anamnese de ${targetStudent.name} exportada para o Google Sheets!`, 'success');
      },
    });
  };

  const handleImportResponseAsStudent = (responseEntity: any) => {
    const answers = responseEntity.answers || {};
    let studentName = 'Atleta do Forms';
    let studentMod = 'Powerlifting';
    let bw = 80;
    let squat = 100;
    let bench = 70;
    let deadlift = 120;
    let email = '';
    let phone = '';

    Object.values(answers).forEach((ans: any) => {
      const val = ans?.textAnswers?.values?.[0]?.value || '';
      if (!val) return;
      const lower = val.toLowerCase();
      if (lower.includes('powerlifting') || lower.includes('hipertrofia')) {
        studentMod = val;
      } else if (!isNaN(Number(val))) {
        const num = Number(val);
        if (num > 30 && num < 250) bw = num;
        else if (num >= 50) squat = num;
      } else if (val.includes('@')) {
        email = val;
      } else if (val.length >= 8 && /\d/.test(val)) {
        phone = val;
      } else if (studentName === 'Atleta do Forms' && val.length > 2) {
        studentName = val;
      }
    });

    setPendingConfirm({
      title: `Cadastrar "${studentName}" como aluno no app?`,
      description:
        'Os dados extraídos da resposta do Google Form serão utilizados para criar o perfil do atleta e o mapa de periodização inicial.',
      details: [
        `Nome: ${studentName}`,
        `Modalidade: ${studentMod}`,
        `Peso: ${bw} kg | 1RM: ${squat}/${bench}/${deadlift} kg`,
      ],
      confirmLabel: 'Cadastrar Aluno',
      onConfirm: async () => {
        const defaultHash = hashPassword('1234');
        const todayIso = new Date().toLocaleDateString('en-CA');
        const generatedUser =
          studentName
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]/g, '')
            .slice(0, 16) || `atleta${Date.now()}`;

        const newStudent: Student = {
          id: uid(),
          name: studentName.slice(0, 100),
          user: generatedUser,
          ph: defaultHash,
          mustChangePassword: true,
          tempPasswordPreview: '1234',
          tempPasswordUpdatedAt: new Date().toISOString(),
          photo: null,
          mod: studentMod as any,
          division: 'raw_joelheira',
          bw,
          rm: { Agachamento: squat, Supino: bench, Terra: deadlift },
          weeks: [],
          logs: [],
          email: email || undefined,
          phone: phone || undefined,
          ps: todayIso,
          pay: {
            plan: 'Mensal',
            val: 250,
            due: new Date(Date.now() + 30 * 86400000).toLocaleDateString('en-CA'),
            start: todayIso,
            hist: [],
          },
          updatedAt: new Date().toISOString(),
        };

        const committed = saveStore(
          {
            ...store,
            students: [...store.students, newStudent],
          },
          { immediate: true }
        );
        onUpdateStore(committed);
        void flushPendingStoreSync();
        appToast(`Aluno "${newStudent.name}" importado com sucesso para o app!`, 'success');
      },
    });
  };

  if (needsAuth) {
    return (
      <div className="max-w-3xl mx-auto space-y-6 animate-fade-in">
        <div className="card-viking p-6 sm:p-8 text-center space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-[#34d399]/15 border border-[#34d399]/50 flex items-center justify-center mx-auto">
            <ClipboardList className="w-8 h-8 text-[#34d399]" />
          </div>

          <div className="space-y-2 max-w-xl mx-auto">
            <h2 className="font-cinzel text-xl sm:text-2xl font-bold text-[#d9ac3c]">
              Conectar ao Google Forms
            </h2>
            <p className="text-sm text-[#f2e8d2]/90">
              Conecte sua conta Google para criar formulários de anamnese automáticos no Google Drive, visualizar respostas de atletas e importar novos cadastros direto para o Team John.
            </p>
            <p className="text-xs text-[#ab9a86]">
              O acesso ocorre com sua autorização e nenhuma exclusão ou alteração de formulário é realizada sem confirmação explícita.
            </p>
          </div>

          <div className="flex flex-col items-center gap-3 pt-2">
            <GoogleSignInButton
              onClick={() => void handleGoogleLogin(false)}
              disabled={isLoggingIn}
              label={isLoggingIn ? 'Conectando...' : 'Sign in with Google'}
            />
            <button
              type="button"
              onClick={() => void handleGoogleRedirectLogin(false)}
              disabled={isLoggingIn}
              className="text-xs text-[#34d399] hover:underline bg-transparent border-none cursor-pointer py-1"
            >
              Problemas com pop-up? Conectar via Redirecionamento
            </button>
            {googleUser?.email && (
              <p className="text-xs text-[#ab9a86]">
                Conta detectada ({googleUser.email}) — clique acima para renovar o acesso.
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Connected Google Account Banner */}
      <div className="card-viking p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-full border border-[#34d399]/60 bg-[#211312] overflow-hidden flex items-center justify-center shrink-0">
            {googleUser?.photoURL ? (
              <img
                src={googleUser.photoURL}
                alt={googleUser.displayName || 'Google'}
                className="w-full h-full object-cover"
              />
            ) : (
              <ClipboardList className="w-5 h-5 text-[#34d399]" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <strong className="text-sm font-bold text-[#f2e8d2] truncate">
                {googleUser?.displayName || 'Conta Google Conectada'}
              </strong>
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold">
                Google Forms Ativo
              </span>
            </div>
            <span className="text-xs text-[#ab9a86] block truncate">
              {googleUser?.email || 'Permissão ativa nesta sessão'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleGoogleLogin(true)}
            disabled={isLoggingIn}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] cursor-pointer flex items-center gap-1.5"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#d9ac3c] ${isLoggingIn ? 'animate-spin' : ''}`}
            />
            <span>Trocar Conta</span>
          </button>
          <button
            type="button"
            onClick={() => void handleGoogleLogout()}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#c0261c]/70 hover:bg-[#c0261c] text-[#f87171] hover:text-white text-xs font-bold cursor-pointer flex items-center gap-1.5 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Desconectar</span>
          </button>
        </div>
      </div>

      {/* Quick Creator Banner */}
      <div className="card-viking p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="font-cinzel text-sm sm:text-base font-bold text-[#d9ac3c] flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#d9ac3c]" />
            <span>Criar Formulário de Anamnese Automático</span>
          </h3>
          <p className="text-xs text-[#ab9a86]">
            Gere instantaneamente um questionário completo de avaliação de atletas no seu Google Drive.
          </p>
        </div>

        <button
          type="button"
          onClick={requestCreateAnamnesisForm}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold flex items-center gap-2 hover:brightness-110 cursor-pointer shadow-md"
        >
          <Plus className="w-4 h-4" />
          <span>Criar Anamnese no Drive</span>
        </button>
      </div>

      {/* Main Split Workspace: Drive Forms List + Active Form Inspector & Responses */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: Drive Forms Browser */}
        <div className="lg:col-span-4 space-y-4">
          <div className="card-viking p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-cinzel text-sm font-bold text-[#d9ac3c] flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-[#d9ac3c]" />
                <span>Formulários no Drive</span>
              </h3>
              <button
                type="button"
                onClick={() => void fetchDriveForms(searchQuery)}
                disabled={isLoadingForms}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs text-[#f2e8d2] flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-[#d9ac3c] ${isLoadingForms ? 'animate-spin' : ''}`}
                />
                <span>Atualizar</span>
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void fetchDriveForms(searchQuery);
              }}
              className="flex gap-1.5"
            >
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[#ab9a86] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar formulário..."
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl pl-8 pr-3 py-2 text-xs text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                />
              </div>
              <button
                type="submit"
                disabled={isLoadingForms}
                className="min-h-[36px] px-3 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 text-xs font-bold text-[#d9ac3c] hover:bg-[#d9ac3c]/15 cursor-pointer"
              >
                Buscar
              </button>
            </form>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (directUrlInput.trim()) {
                  void loadFormDetails(directUrlInput);
                }
              }}
              className="flex gap-1.5"
            >
              <input
                type="text"
                value={directUrlInput}
                onChange={(e) => setDirectUrlInput(e.target.value)}
                placeholder="Ou cole o ID do formulário..."
                className="flex-1 min-w-0 bg-[#150c0c] border border-[#3b1b18] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
              />
              <button
                type="submit"
                disabled={!directUrlInput.trim() || isLoadingFormDetails}
                className="min-h-[36px] px-3 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] disabled:opacity-40 cursor-pointer"
              >
                Abrir
              </button>
            </form>

            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1 no-scrollbar">
              {isLoadingForms ? (
                <div className="py-8 flex flex-col items-center gap-2 text-xs text-[#ab9a86]">
                  <Loader2 className="w-5 h-5 text-[#d9ac3c] animate-spin" />
                  <span>Carregando formulários...</span>
                </div>
              ) : driveForms.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#ab9a86] italic">
                  Nenhum Google Form encontrado no Drive.
                </div>
              ) : (
                driveForms.map((file) => {
                  const isSelected = activeForm?.formId === file.id;
                  return (
                    <div
                      key={file.id}
                      className={`p-2.5 rounded-xl border transition-colors flex items-start justify-between gap-2 ${
                        isSelected
                          ? 'bg-[#2a1714] border-[#d9ac3c]'
                          : 'bg-[#1a100f] border-[#3b1b18] hover:border-[#d9ac3c]/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void loadFormDetails(file.id)}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <strong className="text-xs font-bold text-[#f2e8d2] block truncate">
                          {file.name}
                        </strong>
                        <span className="text-[10px] text-[#ab9a86] block truncate">
                          {file.modifiedTime
                            ? `Atualizado em ${formatDriveDate(file.modifiedTime)}`
                            : 'Google Forms'}
                        </span>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        {file.responderUri && (
                          <a
                            href={file.responderUri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-7 h-7 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#ab9a86] hover:text-[#d9ac3c] flex items-center justify-center"
                            title="Abrir formulário público para preenchimento"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => requestDeleteForm(file)}
                          className="w-7 h-7 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#c0261c] text-[#ab9a86] hover:text-[#f87171] flex items-center justify-center cursor-pointer"
                          title="Excluir formulário do Google Drive"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Active Form Details & Responses */}
        <div className="lg:col-span-8 space-y-4">
          {!activeForm ? (
            <div className="card-viking p-8 text-center space-y-3">
              <FileText className="w-10 h-10 text-[#d9ac3c]/70 mx-auto" />
              <h3 className="font-cinzel text-base font-bold text-[#d9ac3c]">
                Selecione um formulário para ver perguntas e respostas
              </h3>
              <p className="text-xs text-[#ab9a86] max-w-md mx-auto">
                Escolha um formulário na lista do Google Drive ao lado ou crie uma anamnese nova para começar a receber respostas dos atletas.
              </p>
            </div>
          ) : (
            <div className="card-viking p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#3b1b18]">
                <div className="min-w-0">
                  <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c] truncate">
                    {activeForm.title}
                  </h3>
                  {activeForm.description && (
                    <p className="text-xs text-[#ab9a86] mt-0.5">
                      {activeForm.description}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {activeForm.responderUri && (
                    <a
                      href={activeForm.responderUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] hover:bg-[#d9ac3c]/15 flex items-center gap-1.5"
                    >
                      <span>Preencher Link</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => void loadFormDetails(activeForm.formId)}
                    disabled={isLoadingFormDetails}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 text-[#d9ac3c] ${isLoadingFormDetails ? 'animate-spin' : ''}`}
                    />
                    <span>Atualizar</span>
                  </button>
                </div>
              </div>

              {/* Form questions list */}
              <div className="space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#d9ac3c] block">
                  Perguntas do Formulário ({activeForm.items.length})
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1 no-scrollbar">
                  {activeForm.items.map((item, idx) => (
                    <div
                      key={item.questionId || idx}
                      className="p-2.5 rounded-xl bg-[#160d0c] border border-[#3b1b18] space-y-0.5"
                    >
                      <span className="text-[10px] text-[#ab9a86] block">
                        Q{idx + 1} · {item.type}
                      </span>
                      <strong className="text-xs text-[#f2e8d2] font-semibold block truncate">
                        {item.title}
                      </strong>
                    </div>
                  ))}
                </div>
              </div>

              {/* Form responses list */}
              <div className="space-y-3 pt-3 border-t border-[#3b1b18]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#d9ac3c]">
                    Respostas Recebidas ({formResponses?.responses?.length || 0})
                  </span>
                </div>

                {!formResponses || formResponses.responses.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[#ab9a86] italic border border-dashed border-[#3b1b18] rounded-xl">
                    Nenhuma resposta recebida neste formulário ainda.
                  </div>
                ) : (
                  <div className="space-y-3 max-h-96 overflow-y-auto pr-1 no-scrollbar">
                    {formResponses.responses.map((resp) => {
                      const ansMap = resp.answers || {};
                      return (
                        <div
                          key={resp.responseId}
                          className="p-3.5 rounded-xl bg-[#1c1110] border border-[#3b1b18] space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#3b1b18]/60">
                            <span className="text-[11px] text-[#ab9a86]">
                              Enviado em {formatDriveDate(resp.createTime)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleImportResponseAsStudent(resp)}
                              className="min-h-[32px] px-3 py-1 rounded-lg bg-[#34d399]/20 border border-[#34d399]/60 hover:border-[#34d399] text-[#34d399] text-xs font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Users className="w-3.5 h-3.5" />
                              <span>Cadastrar como Aluno</span>
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                            {Object.entries(ansMap).map(([qKey, rawAns]) => {
                              const ansVal = rawAns as any;
                              const text = ansVal?.textAnswers?.values?.[0]?.value || '-';
                              const qMeta = activeForm.items.find(
                                (it) => it.questionId === qKey
                              );
                              return (
                                <div key={qKey} className="min-w-0">
                                  <span className="text-[10px] text-[#ab9a86] block truncate">
                                    {qMeta?.title || 'Resposta'}
                                  </span>
                                  <strong className="text-[#f2e8d2] font-semibold block truncate">
                                    {text}
                                  </strong>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Confirmation Modal */}
      {pendingConfirm && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="card-viking max-w-lg w-full p-5 sm:p-6 space-y-4 border-[#d9ac3c] shadow-2xl animate-fade-in">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                    pendingConfirm.danger
                      ? 'bg-[#c0261c]/20 border-[#c0261c] text-[#f87171]'
                      : 'bg-[#d9ac3c]/15 border-[#d9ac3c]/60 text-[#d9ac3c]'
                  }`}
                >
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <h3 className="font-cinzel text-base font-bold text-[#f2e8d2]">
                  {pendingConfirm.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => !isBusyAction && setPendingConfirm(null)}
                disabled={isBusyAction}
                className="text-[#ab9a86] hover:text-[#f2e8d2] p-1 cursor-pointer"
                aria-label="Cancelar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#f2e8d2]/90 leading-relaxed">
              {pendingConfirm.description}
            </p>

            {pendingConfirm.details.length > 0 && (
              <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-1">
                {pendingConfirm.details.map((item, idx) => (
                  <p key={idx} className="text-xs text-[#ab9a86]">
                    • {item}
                  </p>
                ))}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#3b1b18]">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                disabled={isBusyAction}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void runConfirmedAction()}
                disabled={isBusyAction}
                className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                  pendingConfirm.danger
                    ? 'bg-[#c0261c] hover:bg-[#a01f17] text-white'
                    : 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] hover:brightness-110'
                }`}
              >
                {isBusyAction ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>{isBusyAction ? 'Processando...' : pendingConfirm.confirmLabel}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
