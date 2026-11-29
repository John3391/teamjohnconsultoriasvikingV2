import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  Database,
  DollarSign,
  Dumbbell,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  Search,
  Table2,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type { TeamStore } from '../types';
import { hashPassword, uid } from '../utils/calc';
import { saveStore } from '../utils/storage';
import {
  addSheetTab,
  appendSheetRows,
  buildFinancialSheetRows,
  buildStudentFromImportCandidate,
  buildStudentsSheetRows,
  buildStudentWorkoutSheetRows,
  createSpreadsheet,
  deleteDriveFile,
  type DriveSpreadsheetFile,
  getAccessToken,
  getCurrentGoogleUser,
  getSpreadsheetMetadata,
  googleSignIn,
  initWorkspaceAuth,
  listDriveSpreadsheets,
  parseStudentsFromSheetRows,
  readSheetValues,
  type SpreadsheetMetadata,
  updateSheetValues,
  WorkspaceAuthExpiredError,
  workspaceLogout,
} from '../utils/googleWorkspace';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { appToast } from '../components/AppDialogHost';

interface GoogleSheetsViewProps {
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

export const GoogleSheetsView: React.FC<GoogleSheetsViewProps> = ({
  store,
  onUpdateStore,
}) => {
  const [needsAuth, setNeedsAuth] = useState<boolean>(true);
  const [googleUser, setGoogleUser] = useState<User | null>(getCurrentGoogleUser);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);

  const [driveFiles, setDriveFiles] = useState<DriveSpreadsheetFile[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [directUrlInput, setDirectUrlInput] = useState<string>('');
  const [isLoadingFiles, setIsLoadingFiles] = useState<boolean>(false);

  const [activeSpreadsheet, setActiveSpreadsheet] = useState<SpreadsheetMetadata | null>(
    null
  );
  const [selectedTabTitle, setSelectedTabTitle] = useState<string>('');
  const [rangeSuffix, setRangeSuffix] = useState<string>('A1:Z200');
  const [isLoadingSheet, setIsLoadingSheet] = useState<boolean>(false);

  const [rows, setRows] = useState<string[][]>([]);
  const [editedRows, setEditedRows] = useState<string[][]>([]);
  const [hasUnsavedEdits, setHasUnsavedEdits] = useState<boolean>(false);

  const [newSpreadsheetTitle, setNewSpreadsheetTitle] = useState<string>('');
  const [newTabTitle, setNewTabTitle] = useState<string>('');
  const [newRowInput, setNewRowInput] = useState<string>('');
  const [selectedStudentIdForExport, setSelectedStudentIdForExport] = useState<string>(
    () => store.students[0]?.id || ''
  );

  const [isBusyAction, setIsBusyAction] = useState<boolean>(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(
    null
  );

  useEffect(() => {
    if (
      store.students.length > 0 &&
      !store.students.some((s) => s.id === selectedStudentIdForExport)
    ) {
      setSelectedStudentIdForExport(store.students[0].id);
    }
  }, [store.students, selectedStudentIdForExport]);

  const handleApiError = useCallback((err: unknown, fallbackMessage: string) => {
    if (err instanceof WorkspaceAuthExpiredError) {
      setNeedsAuth(true);
      appToast(err.message, 'info');
      return;
    }
    const msg = err instanceof Error ? err.message : fallbackMessage;
    appToast(msg || fallbackMessage, 'error');
  }, []);

  const fetchSpreadsheets = useCallback(
    async (queryText = searchQuery) => {
      const token = await getAccessToken();
      if (!token) {
        setNeedsAuth(true);
        return;
      }
      setIsLoadingFiles(true);
      try {
        const files = await listDriveSpreadsheets(queryText);
        setDriveFiles(files);
      } catch (err) {
        handleApiError(err, 'Não foi possível listar as planilhas do Google Drive.');
      } finally {
        setIsLoadingFiles(false);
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
        void fetchSpreadsheets('');
      }
    });

    return () => unsubscribe();
  }, [fetchSpreadsheets]);

  const handleGoogleLogin = async (forceSelect = false) => {
    setIsLoggingIn(true);
    try {
      const result = await googleSignIn(forceSelect);
      setGoogleUser(result.user);
      setNeedsAuth(false);
      appToast('Conta Google conectada ao Google Sheets!', 'success');
      await fetchSpreadsheets(searchQuery);
    } catch (err: any) {
      const msg =
        err?.code === 'auth/popup-closed-by-user'
          ? 'Login cancelado antes da conclusão.'
          : err?.message || 'Não foi possível conectar com o Google.';
      appToast(msg, 'error');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleLogout = async () => {
    await workspaceLogout();
    setGoogleUser(null);
    setNeedsAuth(true);
    setDriveFiles([]);
    setActiveSpreadsheet(null);
    setSelectedTabTitle('');
    setRows([]);
    setEditedRows([]);
    setHasUnsavedEdits(false);
    appToast('Sessão do Google desconectada.', 'info');
  };

  const loadTabContent = useCallback(
    async (spreadsheetId: string, tabTitle: string, suffix = rangeSuffix) => {
      if (!spreadsheetId || !tabTitle) return;
      setIsLoadingSheet(true);
      try {
        const result = await readSheetValues(spreadsheetId, tabTitle, suffix);
        setRows(result.values);
        setEditedRows(result.values.map((r) => [...r]));
        setHasUnsavedEdits(false);
      } catch (err) {
        handleApiError(err, 'Não foi possível ler os dados desta aba.');
      } finally {
        setIsLoadingSheet(false);
      }
    },
    [rangeSuffix, handleApiError]
  );

  const handleOpenSpreadsheet = async (spreadsheetIdOrUrl: string) => {
    setIsLoadingSheet(true);
    try {
      const meta = await getSpreadsheetMetadata(spreadsheetIdOrUrl);
      setActiveSpreadsheet(meta);
      const firstTab = meta.sheets[0]?.title || '';
      setSelectedTabTitle(firstTab);
      if (firstTab) {
        const result = await readSheetValues(meta.spreadsheetId, firstTab, rangeSuffix);
        setRows(result.values);
        setEditedRows(result.values.map((r) => [...r]));
        setHasUnsavedEdits(false);
      } else {
        setRows([]);
        setEditedRows([]);
        setHasUnsavedEdits(false);
      }
    } catch (err) {
      handleApiError(err, 'Não foi possível abrir a planilha selecionada.');
    } finally {
      setIsLoadingSheet(false);
    }
  };

  const colCount = useMemo(() => {
    const maxCols = editedRows.reduce((max, r) => Math.max(max, r.length), 0);
    return Math.max(maxCols, 1);
  }, [editedRows]);

  const importCandidates = useMemo(
    () => parseStudentsFromSheetRows(editedRows, store.students),
    [editedRows, store.students]
  );

  const runConfirmedAction = async () => {
    if (!pendingConfirm || isBusyAction) return;
    setIsBusyAction(true);
    try {
      await pendingConfirm.onConfirm();
      setPendingConfirm(null);
    } catch (err) {
      handleApiError(err, 'Não foi possível concluir a operação no Google Sheets.');
    } finally {
      setIsBusyAction(false);
    }
  };

  const requestCreateBlankSpreadsheet = () => {
    const title =
      newSpreadsheetTitle.trim() ||
      `Team John - Planilha (${new Date().toLocaleDateString('pt-BR')})`;
    setPendingConfirm({
      title: `Criar nova planilha "${title}" no Google Drive?`,
      description:
        'Uma nova planilha do Google Sheets será criada na sua conta Google Drive.',
      details: [`Título: ${title}`, 'Aba inicial: Dados'],
      confirmLabel: 'Confirmar e Criar',
      onConfirm: async () => {
        const created = await createSpreadsheet(title, [
          { title: 'Dados', rows: [['Coluna 1', 'Coluna 2', 'Observações']] },
        ]);
        setNewSpreadsheetTitle('');
        await fetchSpreadsheets(searchQuery);
        setActiveSpreadsheet(created);
        const firstTab = created.sheets[0]?.title || 'Dados';
        setSelectedTabTitle(firstTab);
        await loadTabContent(created.spreadsheetId, firstTab);
        appToast(`Planilha "${created.title}" criada com sucesso!`, 'success');
      },
    });
  };

  const requestCreateCoachingSpreadsheet = (
    kind: 'students' | 'workout' | 'financial'
  ) => {
    const todayBr = new Date().toLocaleDateString('pt-BR');
    if (kind === 'students') {
      const sheetRows = buildStudentsSheetRows(store.students);
      const title = `Team John - Alunos (${todayBr})`;
      setPendingConfirm({
        title: `Criar nova planilha "${title}" com todos os alunos?`,
        description:
          'Os dados cadastrados dos alunos serão gravados em uma nova planilha do Google Sheets.',
        details: [
          `Planilha: ${title}`,
          'Aba: Alunos',
          `Registros: ${store.students.length} aluno(s)`,
        ],
        confirmLabel: 'Confirmar Exportação',
        onConfirm: async () => {
          const created = await createSpreadsheet(title, [
            { title: 'Alunos', rows: sheetRows },
          ]);
          await fetchSpreadsheets(searchQuery);
          setActiveSpreadsheet(created);
          setSelectedTabTitle('Alunos');
          await loadTabContent(created.spreadsheetId, 'Alunos');
          appToast('Planilha de alunos criada no Google Sheets!', 'success');
        },
      });
      return;
    }

    if (kind === 'financial') {
      const sheetRows = buildFinancialSheetRows(store.students);
      const title = `Team John - Financeiro (${todayBr})`;
      setPendingConfirm({
        title: `Criar nova planilha "${title}" com o resumo financeiro?`,
        description:
          'Os planos, valores, vencimentos e histórico resumido dos alunos serão gravados em uma nova planilha.',
        details: [
          `Planilha: ${title}`,
          'Aba: Financeiro',
          `Registros: ${store.students.length} aluno(s)`,
        ],
        confirmLabel: 'Confirmar Exportação',
        onConfirm: async () => {
          const created = await createSpreadsheet(title, [
            { title: 'Financeiro', rows: sheetRows },
          ]);
          await fetchSpreadsheets(searchQuery);
          setActiveSpreadsheet(created);
          setSelectedTabTitle('Financeiro');
          await loadTabContent(created.spreadsheetId, 'Financeiro');
          appToast('Planilha financeira criada no Google Sheets!', 'success');
        },
      });
      return;
    }

    const targetStudent = store.students.find(
      (s) => s.id === selectedStudentIdForExport
    );
    if (!targetStudent) {
      appToast('Selecione um aluno para exportar os treinos.', 'info');
      return;
    }
    const sheetRows = buildStudentWorkoutSheetRows(targetStudent);
    const title = `Treino - ${targetStudent.name} (${todayBr})`;
    setPendingConfirm({
      title: `Criar nova planilha "${title}" com os treinos de ${targetStudent.name}?`,
      description:
        'Todas as semanas, exercícios, cargas e RPE do aluno serão exportados para o Google Sheets.',
      details: [
        `Planilha: ${title}`,
        'Aba: Periodização',
        `Semanas: ${(targetStudent.weeks || []).length} | Linhas: ${Math.max(sheetRows.length - 1, 0)}`,
      ],
      confirmLabel: 'Confirmar Exportação',
      onConfirm: async () => {
        const created = await createSpreadsheet(title, [
          { title: 'Periodização', rows: sheetRows },
        ]);
        await fetchSpreadsheets(searchQuery);
        setActiveSpreadsheet(created);
        setSelectedTabTitle('Periodização');
        await loadTabContent(created.spreadsheetId, 'Periodização');
        appToast(`Treinos de ${targetStudent.name} exportados!`, 'success');
      },
    });
  };

  const requestOverwriteCurrentTabWithCoachingData = (
    kind: 'students' | 'workout' | 'financial'
  ) => {
    if (!activeSpreadsheet || !selectedTabTitle) return;

    let sheetRows: (string | number | boolean)[][] = [];
    let label = '';
    if (kind === 'students') {
      sheetRows = buildStudentsSheetRows(store.students);
      label = `${store.students.length} aluno(s)`;
    } else if (kind === 'financial') {
      sheetRows = buildFinancialSheetRows(store.students);
      label = `${store.students.length} registro(s) financeiros`;
    } else {
      const targetStudent = store.students.find(
        (s) => s.id === selectedStudentIdForExport
      );
      if (!targetStudent) {
        appToast('Selecione um aluno para exportar o treino.', 'info');
        return;
      }
      sheetRows = buildStudentWorkoutSheetRows(targetStudent);
      label = `Treinos de ${targetStudent.name} (${Math.max(sheetRows.length - 1, 0)} linhas)`;
    }

    setPendingConfirm({
      title: `Substituir o conteúdo da aba "${selectedTabTitle}"?`,
      description: `Os dados atuais da aba "${selectedTabTitle}" na planilha "${activeSpreadsheet.title}" serão limpos e substituídos pelos dados do aplicativo.`,
      details: [
        `Planilha: ${activeSpreadsheet.title}`,
        `Aba afetada: ${selectedTabTitle}`,
        `Dados a gravar: ${label}`,
      ],
      confirmLabel: 'Confirmar Substituição',
      danger: true,
      onConfirm: async () => {
        await updateSheetValues(
          activeSpreadsheet.spreadsheetId,
          selectedTabTitle,
          sheetRows,
          { clearTabFirst: true }
        );
        await loadTabContent(activeSpreadsheet.spreadsheetId, selectedTabTitle);
        appToast(`Aba "${selectedTabTitle}" atualizada com sucesso!`, 'success');
      },
    });
  };

  const requestSaveEditedCells = () => {
    if (!activeSpreadsheet || !selectedTabTitle) return;
    setPendingConfirm({
      title: `Atualizar os dados da aba "${selectedTabTitle}"?`,
      description: `As alterações feitas na tabela serão gravadas na planilha "${activeSpreadsheet.title}".`,
      details: [
        `Planilha: ${activeSpreadsheet.title}`,
        `Aba: ${selectedTabTitle}`,
        `Total de linhas a gravar: ${editedRows.length}`,
      ],
      confirmLabel: 'Salvar Alterações',
      onConfirm: async () => {
        await updateSheetValues(
          activeSpreadsheet.spreadsheetId,
          selectedTabTitle,
          editedRows,
          { clearTabFirst: true }
        );
        await loadTabContent(activeSpreadsheet.spreadsheetId, selectedTabTitle);
        appToast('Alterações salvas no Google Sheets!', 'success');
      },
    });
  };

  const requestAddTab = () => {
    if (!activeSpreadsheet) return;
    const title = newTabTitle.trim();
    if (!title) {
      appToast('Digite o nome da nova aba.', 'info');
      return;
    }
    setPendingConfirm({
      title: `Criar nova aba "${title}" na planilha "${activeSpreadsheet.title}"?`,
      description: 'Uma nova aba vazia será adicionada à planilha selecionada.',
      details: [`Planilha: ${activeSpreadsheet.title}`, `Nova aba: ${title}`],
      confirmLabel: 'Criar Aba',
      onConfirm: async () => {
        const updated = await addSheetTab(activeSpreadsheet.spreadsheetId, title);
        setActiveSpreadsheet(updated);
        setSelectedTabTitle(title);
        setNewTabTitle('');
        await loadTabContent(updated.spreadsheetId, title);
        appToast(`Aba "${title}" adicionada!`, 'success');
      },
    });
  };

  const requestAppendRow = () => {
    if (!activeSpreadsheet || !selectedTabTitle) return;
    const cells = newRowInput
      .split(';')
      .map((cell) => cell.trim());
    if (cells.every((c) => !c)) {
      appToast('Preencha ao menos um valor separado por ponto e vírgula (;).', 'info');
      return;
    }

    setPendingConfirm({
      title: `Adicionar nova linha na aba "${selectedTabTitle}"?`,
      description: `Uma nova linha será inserida ao final da aba "${selectedTabTitle}" em "${activeSpreadsheet.title}".`,
      details: [
        `Planilha: ${activeSpreadsheet.title}`,
        `Aba: ${selectedTabTitle}`,
        `Valores: ${cells.join(' | ')}`,
      ],
      confirmLabel: 'Adicionar Linha',
      onConfirm: async () => {
        await appendSheetRows(activeSpreadsheet.spreadsheetId, selectedTabTitle, [
          cells,
        ]);
        setNewRowInput('');
        await loadTabContent(activeSpreadsheet.spreadsheetId, selectedTabTitle);
        appToast('Nova linha adicionada à planilha!', 'success');
      },
    });
  };

  const requestDeleteSpreadsheet = (file: DriveSpreadsheetFile) => {
    setPendingConfirm({
      title: `Excluir a planilha "${file.name}" do Google Drive?`,
      description:
        'Esta ação removerá permanentemente a planilha da sua conta do Google Drive e não pode ser desfeita.',
      details: [
        `Arquivo: ${file.name}`,
        `ID: ${file.id}`,
        'Quantidade afetada: 1 arquivo no Google Drive',
      ],
      confirmLabel: 'Confirmar Exclusão',
      danger: true,
      onConfirm: async () => {
        await deleteDriveFile(file.id);
        if (activeSpreadsheet?.spreadsheetId === file.id) {
          setActiveSpreadsheet(null);
          setSelectedTabTitle('');
          setRows([]);
          setEditedRows([]);
          setHasUnsavedEdits(false);
        }
        await fetchSpreadsheets(searchQuery);
        appToast(`Planilha "${file.name}" excluída do Google Drive.`, 'success');
      },
    });
  };

  const requestImportStudents = () => {
    const newCandidates = importCandidates.filter((c) => !c.alreadyExists);
    if (newCandidates.length === 0) {
      appToast(
        'Nenhum aluno novo encontrado nesta aba (verifique se há coluna "Nome" e se os alunos ainda não existem).',
        'info'
      );
      return;
    }

    const previewNames = newCandidates
      .slice(0, 5)
      .map((c) => `${c.name} (@${c.user})`)
      .join(', ');
    const moreSuffix =
      newCandidates.length > 5 ? ` e mais ${newCandidates.length - 5}` : '';

    setPendingConfirm({
      title: `Importar ${newCandidates.length} novo(s) aluno(s) para o aplicativo?`,
      description:
        'Os alunos lidos da aba atual serão cadastrados no Team John com senha temporária padrão "1234" e salvos no banco de dados.',
      details: [
        `Origem: ${activeSpreadsheet?.title || 'Planilha'} · Aba "${selectedTabTitle}"`,
        `Novos alunos: ${newCandidates.length} (${importCandidates.length - newCandidates.length} já cadastrados ignorados)`,
        `Lista: ${previewNames}${moreSuffix}`,
      ],
      confirmLabel: 'Importar Alunos',
      onConfirm: async () => {
        const defaultHash = hashPassword('1234');
        const createdStudents = newCandidates.map((cand) =>
          buildStudentFromImportCandidate(cand, uid(), defaultHash, '1234')
        );
        const committed = saveStore(
          {
            ...store,
            students: [...store.students, ...createdStudents],
          },
          { immediate: true }
        );
        onUpdateStore(committed);
        appToast(
          `${createdStudents.length} aluno(s) importado(s) e salvo(s) na nuvem!`,
          'success'
        );
      },
    });
  };

  const handleCellChange = (rowIdx: number, colIdx: number, value: string) => {
    setEditedRows((prev) => {
      const next = prev.map((r) => [...r]);
      while (next[rowIdx].length <= colIdx) {
        next[rowIdx].push('');
      }
      next[rowIdx][colIdx] = value;
      return next;
    });
    setHasUnsavedEdits(true);
  };

  const handleAddLocalColumn = () => {
    if (editedRows.length === 0) {
      setEditedRows([['Coluna 1']]);
    } else {
      setEditedRows((prev) => prev.map((r, i) => [...r, i === 0 ? `Coluna ${colCount + 1}` : '']));
    }
    setHasUnsavedEdits(true);
  };

  if (needsAuth) {
    return (
      <div className="max-w-3xl mx-auto space-y-6 animate-fade-in">
        <div className="card-viking p-6 sm:p-8 text-center space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-[#34d399]/15 border border-[#34d399]/50 flex items-center justify-center mx-auto">
            <FileSpreadsheet className="w-8 h-8 text-[#34d399]" />
          </div>

          <div className="space-y-2 max-w-xl mx-auto">
            <h2 className="font-cinzel text-xl sm:text-2xl font-bold text-[#d9ac3c]">
              Conectar ao Google Sheets
            </h2>
            <p className="text-sm text-[#f2e8d2]/90">
              Conecte sua conta Google para listar planilhas do Google Drive, ler e editar abas em tempo real, exportar seus alunos, treinos e financeiro ou importar novos cadastros.
            </p>
            <p className="text-xs text-[#ab9a86]">
              O acesso aos arquivos acontece somente com sua permissão, e toda alteração ou exclusão em planilhas exige sua confirmação explícita antes de ser executada.
            </p>
          </div>

          <div className="flex flex-col items-center gap-3 pt-2">
            <GoogleSignInButton
              onClick={() => void handleGoogleLogin(false)}
              disabled={isLoggingIn}
              label={isLoggingIn ? 'Conectando...' : 'Sign in with Google'}
            />
            {googleUser?.email && (
              <p className="text-xs text-[#ab9a86]">
                Conta detectada ({googleUser.email}) — clique acima para renovar a permissão das planilhas nesta sessão.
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
              <FileSpreadsheet className="w-5 h-5 text-[#34d399]" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <strong className="text-sm font-bold text-[#f2e8d2] truncate">
                {googleUser?.displayName || 'Conta Google Conectada'}
              </strong>
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold">
                Google Sheets Ativo
              </span>
            </div>
            <span className="text-xs text-[#ab9a86] block truncate">
              {googleUser?.email || 'Permissão ativa apenas nesta sessão'}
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
            <RefreshCw className={`w-3.5 h-3.5 text-[#d9ac3c] ${isLoggingIn ? 'animate-spin' : ''}`} />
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

      {/* Quick Export to New Google Sheet */}
      <div className="card-viking p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-cinzel text-sm sm:text-base font-bold text-[#d9ac3c] flex items-center gap-2">
              <Database className="w-4 h-4 text-[#d9ac3c]" />
              <span>Exportar Dados do Team John para Nova Planilha</span>
            </h3>
            <p className="text-xs text-[#ab9a86]">
              Crie uma planilha pronta no seu Google Drive com alunos, periodização de treinos ou controle financeiro.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => requestCreateCoachingSpreadsheet('students')}
            className="min-h-[46px] p-3 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 hover:border-[#d9ac3c] hover:bg-[#2a1715] text-left flex items-center gap-3 cursor-pointer transition-colors"
          >
            <span className="w-9 h-9 rounded-lg bg-[#d9ac3c]/15 border border-[#d9ac3c]/40 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4 text-[#d9ac3c]" />
            </span>
            <div className="min-w-0">
              <strong className="text-xs font-bold text-[#f2e8d2] block truncate">
                Exportar Todos os Alunos
              </strong>
              <span className="text-[11px] text-[#ab9a86] block truncate">
                {store.students.length} aluno(s) · 1RM, planos e contatos
              </span>
            </div>
          </button>

          <div className="p-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <Dumbbell className="w-4 h-4 text-[#6fa8bf] shrink-0" />
              <select
                value={selectedStudentIdForExport}
                onChange={(e) => setSelectedStudentIdForExport(e.target.value)}
                aria-label="Selecionar aluno para exportar treino"
                className="flex-1 min-w-0 bg-[#150c0c] border border-[#3b1b18] rounded-lg px-2.5 py-1.5 text-xs text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
              >
                {store.students.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name} ({st.weeks?.length || 0} sem.)
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => requestCreateCoachingSpreadsheet('workout')}
              disabled={!selectedStudentIdForExport}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#6fa8bf]/15 border border-[#6fa8bf]/50 hover:border-[#6fa8bf] text-[#9ed3e8] text-xs font-bold cursor-pointer disabled:opacity-40"
            >
              Criar Planilha com Treinos do Aluno
            </button>
          </div>

          <button
            type="button"
            onClick={() => requestCreateCoachingSpreadsheet('financial')}
            className="min-h-[46px] p-3 rounded-xl bg-[#211312] border border-[#34d399]/50 hover:border-[#34d399] hover:bg-[#19231d] text-left flex items-center gap-3 cursor-pointer transition-colors"
          >
            <span className="w-9 h-9 rounded-lg bg-[#34d399]/15 border border-[#34d399]/40 flex items-center justify-center shrink-0">
              <DollarSign className="w-4 h-4 text-[#34d399]" />
            </span>
            <div className="min-w-0">
              <strong className="text-xs font-bold text-[#f2e8d2] block truncate">
                Exportar Financeiro
              </strong>
              <span className="text-[11px] text-[#ab9a86] block truncate">
                Mensalidades, vencimentos e status
              </span>
            </div>
          </button>
        </div>
      </div>

      {/* Main Split Workspace: Drive Files + Active Spreadsheet Viewer/Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: Drive Browser & Create Blank */}
        <div className="lg:col-span-4 space-y-4">
          <div className="card-viking p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-cinzel text-sm font-bold text-[#d9ac3c] flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-[#d9ac3c]" />
                <span>Planilhas no Google Drive</span>
              </h3>
              <button
                type="button"
                onClick={() => void fetchSpreadsheets(searchQuery)}
                disabled={isLoadingFiles}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs text-[#f2e8d2] flex items-center gap-1 cursor-pointer"
                title="Atualizar lista do Drive"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-[#d9ac3c] ${isLoadingFiles ? 'animate-spin' : ''}`}
                />
                <span>Atualizar</span>
              </button>
            </div>

            {/* Search Drive */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void fetchSpreadsheets(searchQuery);
              }}
              className="flex gap-1.5"
            >
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[#ab9a86] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar planilha por nome..."
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl pl-8 pr-3 py-2 text-xs text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                />
              </div>
              <button
                type="submit"
                disabled={isLoadingFiles}
                className="min-h-[36px] px-3 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 text-xs font-bold text-[#d9ac3c] hover:bg-[#d9ac3c]/15 cursor-pointer"
              >
                Buscar
              </button>
            </form>

            {/* Open by URL or ID */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (directUrlInput.trim()) {
                  void handleOpenSpreadsheet(directUrlInput);
                }
              }}
              className="flex gap-1.5"
            >
              <input
                type="text"
                value={directUrlInput}
                onChange={(e) => setDirectUrlInput(e.target.value)}
                placeholder="Ou cole o link / ID da planilha..."
                className="flex-1 min-w-0 bg-[#150c0c] border border-[#3b1b18] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
              />
              <button
                type="submit"
                disabled={!directUrlInput.trim() || isLoadingSheet}
                className="min-h-[36px] px-3 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] disabled:opacity-40 cursor-pointer"
              >
                Abrir
              </button>
            </form>

            {/* Create new blank spreadsheet */}
            <div className="pt-2 border-t border-[#3b1b18] flex gap-1.5">
              <input
                type="text"
                value={newSpreadsheetTitle}
                onChange={(e) => setNewSpreadsheetTitle(e.target.value)}
                placeholder="Nome da nova planilha..."
                className="flex-1 min-w-0 bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
              />
              <button
                type="button"
                onClick={requestCreateBlankSpreadsheet}
                className="min-h-[36px] px-3 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold flex items-center gap-1 hover:brightness-110 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nova</span>
              </button>
            </div>

            {/* Drive file list */}
            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1 no-scrollbar">
              {isLoadingFiles ? (
                <div className="py-8 flex flex-col items-center gap-2 text-xs text-[#ab9a86]">
                  <Loader2 className="w-5 h-5 text-[#d9ac3c] animate-spin" />
                  <span>Carregando planilhas do Google Drive...</span>
                </div>
              ) : driveFiles.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#ab9a86] italic">
                  Nenhuma planilha encontrada no Drive para esta busca.
                </div>
              ) : (
                driveFiles.map((file) => {
                  const isSelected = activeSpreadsheet?.spreadsheetId === file.id;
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
                        onClick={() => void handleOpenSpreadsheet(file.id)}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <strong className="text-xs font-bold text-[#f2e8d2] block truncate">
                          {file.name}
                        </strong>
                        <span className="text-[10px] text-[#ab9a86] block truncate">
                          {file.modifiedTime
                            ? `Atualizada em ${formatDriveDate(file.modifiedTime)}`
                            : 'Google Sheets'}
                        </span>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        {file.webViewLink && (
                          <a
                            href={file.webViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-7 h-7 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#ab9a86] hover:text-[#d9ac3c] flex items-center justify-center"
                            title="Abrir no Google Sheets"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => requestDeleteSpreadsheet(file)}
                          className="w-7 h-7 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#c0261c] text-[#ab9a86] hover:text-[#f87171] flex items-center justify-center cursor-pointer"
                          title="Excluir planilha do Google Drive"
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

        {/* Right Column: Active Spreadsheet Inspector, Editor & Coaching Sync */}
        <div className="lg:col-span-8 space-y-4">
          {!activeSpreadsheet ? (
            <div className="card-viking p-8 text-center space-y-3">
              <Table2 className="w-10 h-10 text-[#d9ac3c]/70 mx-auto" />
              <h3 className="font-cinzel text-base font-bold text-[#d9ac3c]">
                Selecione ou crie uma planilha
              </h3>
              <p className="text-xs text-[#ab9a86] max-w-md mx-auto">
                Escolha uma planilha na lista do Google Drive ao lado, cole um link do Google Sheets ou use os botões acima para exportar seus alunos, treinos ou financeiro.
              </p>
            </div>
          ) : (
            <div className="card-viking p-4 sm:p-5 space-y-4">
              {/* Header of active spreadsheet */}
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#3b1b18]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c] truncate">
                      {activeSpreadsheet.title}
                    </h3>
                    {activeSpreadsheet.spreadsheetUrl && (
                      <a
                        href={activeSpreadsheet.spreadsheetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] text-[#d9ac3c]"
                      >
                        <span>Abrir no Google</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <span className="text-[11px] text-[#ab9a86] block">
                    {activeSpreadsheet.sheets.length} aba(s) disponível(is) · {rows.length} linha(s) lida(s)
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={rangeSuffix}
                    onChange={(e) => setRangeSuffix(e.target.value)}
                    placeholder="A1:Z200"
                    className="w-24 bg-[#211312] border border-[#3b1b18] rounded-xl px-2.5 py-1.5 text-xs text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                    title="Intervalo (ex: A1:Z200)"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void loadTabContent(
                        activeSpreadsheet.spreadsheetId,
                        selectedTabTitle,
                        rangeSuffix
                      )
                    }
                    disabled={isLoadingSheet}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 text-[#d9ac3c] ${isLoadingSheet ? 'animate-spin' : ''}`}
                    />
                    <span>Recarregar</span>
                  </button>
                </div>
              </div>

              {/* Dynamic Sheet Tabs Selector */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeSpreadsheet.sheets.map((tab) => {
                    const active = tab.title === selectedTabTitle;
                    return (
                      <button
                        key={tab.sheetId}
                        type="button"
                        onClick={() => {
                          setSelectedTabTitle(tab.title);
                          void loadTabContent(
                            activeSpreadsheet.spreadsheetId,
                            tab.title,
                            rangeSuffix
                          );
                        }}
                        className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                            : 'bg-[#211312] text-[#f2e8d2] border-[#3b1b18] hover:border-[#d9ac3c]'
                        }`}
                      >
                        {tab.title}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newTabTitle}
                    onChange={(e) => setNewTabTitle(e.target.value)}
                    placeholder="Nova aba..."
                    className="w-32 bg-[#211312] border border-[#3b1b18] rounded-xl px-2.5 py-1.5 text-xs text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                  />
                  <button
                    type="button"
                    onClick={requestAddTab}
                    className="min-h-[34px] px-2.5 py-1 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 text-xs font-bold text-[#d9ac3c] hover:bg-[#d9ac3c]/15 cursor-pointer flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Aba</span>
                  </button>
                </div>
              </div>

              {/* Coaching Sync Actions for Selected Tab */}
              <div className="p-3 rounded-xl bg-[#160d0c] border border-[#3b1b18] space-y-2.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#d9ac3c] block">
                  Ações na Aba "{selectedTabTitle}"
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => requestOverwriteCurrentTabWithCoachingData('students')}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5 text-[#d9ac3c]" />
                    <span>Atualizar Aba com Alunos</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => requestOverwriteCurrentTabWithCoachingData('workout')}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#6fa8bf]/50 hover:border-[#6fa8bf] text-xs font-semibold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer"
                  >
                    <Dumbbell className="w-3.5 h-3.5 text-[#6fa8bf]" />
                    <span>Atualizar Aba com Treino do Aluno</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => requestOverwriteCurrentTabWithCoachingData('financial')}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#34d399]/50 hover:border-[#34d399] text-xs font-semibold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer"
                  >
                    <DollarSign className="w-3.5 h-3.5 text-[#34d399]" />
                    <span>Atualizar Aba com Financeiro</span>
                  </button>

                  <button
                    type="button"
                    onClick={requestImportStudents}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#211510] border border-[#e8c056] text-xs font-bold text-[#e8c056] hover:bg-[#d9ac3c]/15 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      Importar Alunos desta Aba (
                      {importCandidates.filter((c) => !c.alreadyExists).length} novo(s))
                    </span>
                  </button>
                </div>
              </div>

              {/* Save Edits & Append Row Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    requestAppendRow();
                  }}
                  className="flex flex-1 min-w-[240px] gap-1.5"
                >
                  <input
                    type="text"
                    value={newRowInput}
                    onChange={(e) => setNewRowInput(e.target.value)}
                    placeholder="Nova linha (valores separados por ; ex: João; Powerlifting; 140)"
                    className="flex-1 min-w-0 bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                  />
                  <button
                    type="submit"
                    className="min-h-[36px] px-3 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] cursor-pointer shrink-0"
                  >
                    + Linha
                  </button>
                </form>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAddLocalColumn}
                    className="min-h-[36px] px-3 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
                  >
                    + Coluna
                  </button>
                  <button
                    type="button"
                    onClick={requestSaveEditedCells}
                    disabled={!hasUnsavedEdits}
                    className="min-h-[36px] px-4 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer hover:brightness-110"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Salvar Edições</span>
                  </button>
                </div>
              </div>

              {/* Spreadsheet Table */}
              {isLoadingSheet ? (
                <div className="py-12 flex flex-col items-center gap-2 text-xs text-[#ab9a86]">
                  <Loader2 className="w-6 h-6 text-[#d9ac3c] animate-spin" />
                  <span>Carregando células da aba "{selectedTabTitle}"...</span>
                </div>
              ) : editedRows.length === 0 ? (
                <div className="py-10 text-center space-y-2 border border-dashed border-[#3b1b18] rounded-xl">
                  <p className="text-xs text-[#ab9a86]">
                    Esta aba está vazia no intervalo {rangeSuffix}.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditedRows([['Coluna 1', 'Coluna 2', 'Coluna 3'], ['', '', '']]);
                      setHasUnsavedEdits(true);
                    }}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 text-xs font-bold text-[#d9ac3c] cursor-pointer"
                  >
                    Iniciar Tabela Manualmente
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto border border-[#3b1b18] rounded-xl bg-[#120a0a] max-h-[520px] overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <tbody>
                      {editedRows.map((row, rowIdx) => (
                        <tr
                          key={rowIdx}
                          className={
                            rowIdx === 0
                              ? 'bg-[#231412] border-b border-[#d9ac3c]/40 font-bold text-[#d9ac3c] sticky top-0 z-10'
                              : 'border-b border-[#3b1b18]/60 hover:bg-[#1a0f0e]'
                          }
                        >
                          <td className="px-2 py-1.5 text-[10px] text-[#ab9a86] border-r border-[#3b1b18]/60 w-9 text-center select-none tabular-nums">
                            {rowIdx + 1}
                          </td>
                          {Array.from({ length: colCount }).map((_, colIdx) => (
                            <td
                              key={colIdx}
                              className="p-0.5 border-r border-[#3b1b18]/50 min-w-[120px]"
                            >
                              <input
                                type="text"
                                value={row[colIdx] ?? ''}
                                onChange={(e) =>
                                  handleCellChange(rowIdx, colIdx, e.target.value)
                                }
                                className={`w-full bg-transparent px-2 py-1.5 text-xs focus:outline-none focus:bg-[#2a1715] rounded ${
                                  rowIdx === 0
                                    ? 'text-[#d9ac3c] font-bold'
                                    : 'text-[#f2e8d2]'
                                }`}
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Explicit Confirmation Modal for ALL Mutating / Destructive Operations */}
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
