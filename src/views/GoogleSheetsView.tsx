import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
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
  SlidersHorizontal,
  Table2,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type { Student, TeamStore } from '../types';
import { hashPassword, uid } from '../utils/calc';
import { flushPendingStoreSync, saveStore } from '../utils/storage';
import {
  addSheetTab,
  appendSheetRows,
  buildCustomPeriodizationSheetRows,
  buildFinancialSheetRows,
  buildRmSummarySheetRows,
  buildStudentFromImportCandidate,
  buildStudentsSheetRows,
  createSpreadsheet,
  DEFAULT_PERIODIZATION_COLUMNS,
  deleteDriveFile,
  detectStudentImportColumns,
  type DriveSpreadsheetFile,
  getAccessToken,
  getCurrentGoogleUser,
  getSpreadsheetMetadata,
  googleSignIn,
  googleSignInRedirect,
  initWorkspaceAuth,
  listDriveSpreadsheets,
  mergeImportCandidateIntoStudent,
  parseStudentsWithMapping,
  PERIODIZATION_COLUMN_DEFS,
  type PeriodizationColumnKey,
  readSheetValues,
  type SpreadsheetMetadata,
  type StudentImportColumnMap,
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

type ExportKind = 'periodization' | 'students' | 'financial';

const IMPORT_FIELD_LABELS: { key: keyof StudentImportColumnMap; label: string }[] = [
  { key: 'name', label: 'Nome *' },
  { key: 'user', label: 'Usuário' },
  { key: 'mod', label: 'Modalidade' },
  { key: 'bw', label: 'Peso (kg)' },
  { key: 'squat', label: '1RM Agachamento' },
  { key: 'bench', label: '1RM Supino' },
  { key: 'deadlift', label: '1RM Terra' },
  { key: 'email', label: 'E-mail' },
  { key: 'phone', label: 'Telefone' },
  { key: 'plan', label: 'Plano' },
  { key: 'monthlyValue', label: 'Mensalidade' },
  { key: 'dueDate', label: 'Vencimento' },
  { key: 'tags', label: 'Tags' },
];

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

  // Custom Export Builder state
  const [exportKind, setExportKind] = useState<ExportKind>('periodization');
  const [exportScopeMode, setExportScopeMode] = useState<'single' | 'all'>('single');
  const [selectedStudentIdForExport, setSelectedStudentIdForExport] = useState<string>(
    () => store.students[0]?.id || ''
  );
  const [weekFilter, setWeekFilter] = useState<'all' | 'published' | 'completed'>('all');
  const [selectedColumns, setSelectedColumns] = useState<PeriodizationColumnKey[]>(
    DEFAULT_PERIODIZATION_COLUMNS
  );
  const [includeRmSummaryTab, setIncludeRmSummaryTab] = useState<boolean>(true);
  const [customExportSheetTitle, setCustomExportSheetTitle] = useState<string>('');
  const [customExportTabTitle, setCustomExportTabTitle] = useState<string>('');
  const [showColumnCustomizer, setShowColumnCustomizer] = useState<boolean>(false);

  // Student Import Wizard state
  const [showImportPanel, setShowImportPanel] = useState<boolean>(false);
  const [importHasHeader, setImportHasHeader] = useState<boolean>(true);
  const [importMapping, setImportMapping] = useState<StudentImportColumnMap>(() =>
    detectStudentImportColumns([])
  );
  const [updateExistingOnImport, setUpdateExistingOnImport] = useState<boolean>(false);
  const [selectedImportRowNums, setSelectedImportRowNums] = useState<Set<number>>(
    new Set()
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
      console.error('[GoogleSheetsView] Login Error:', {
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
      console.error('[GoogleSheetsView] Redirect Login Error:', {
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
    setDriveFiles([]);
    setActiveSpreadsheet(null);
    setSelectedTabTitle('');
    setRows([]);
    setEditedRows([]);
    setHasUnsavedEdits(false);
    appToast('Sessão do Google desconectada.', 'info');
  };

  const applyLoadedRows = useCallback(
    (loadedRows: string[][]) => {
      setRows(loadedRows);
      setEditedRows(loadedRows.map((r) => [...r]));
      setHasUnsavedEdits(false);
      const detected = detectStudentImportColumns(loadedRows[0] || []);
      setImportMapping(detected);
      const parsed = parseStudentsWithMapping(
        loadedRows,
        store.students,
        detected,
        importHasHeader
      );
      setSelectedImportRowNums(
        new Set(parsed.filter((c) => !c.alreadyExists).map((c) => c.rowNumber))
      );
    },
    [store.students, importHasHeader]
  );

  const loadTabContent = useCallback(
    async (spreadsheetId: string, tabTitle: string, suffix = rangeSuffix) => {
      if (!spreadsheetId || !tabTitle) return;
      setIsLoadingSheet(true);
      try {
        const result = await readSheetValues(spreadsheetId, tabTitle, suffix);
        applyLoadedRows(result.values);
      } catch (err) {
        handleApiError(err, 'Não foi possível ler os dados desta aba.');
      } finally {
        setIsLoadingSheet(false);
      }
    },
    [rangeSuffix, handleApiError, applyLoadedRows]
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
        applyLoadedRows(result.values);
      } else {
        applyLoadedRows([]);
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
    () =>
      parseStudentsWithMapping(
        editedRows,
        store.students,
        importMapping,
        importHasHeader
      ),
    [editedRows, store.students, importMapping, importHasHeader]
  );

  const selectableImportCandidates = useMemo(
    () =>
      importCandidates.filter(
        (c) => !c.alreadyExists || updateExistingOnImport
      ),
    [importCandidates, updateExistingOnImport]
  );

  const defaultExportTitles = useMemo(() => {
    const todayBr = new Date().toLocaleDateString('pt-BR');
    const selectedStudent = store.students.find(
      (s) => s.id === selectedStudentIdForExport
    );
    if (exportKind === 'students') {
      return {
        sheetTitle: `Team John - Alunos (${todayBr})`,
        tabTitle: 'Alunos',
      };
    }
    if (exportKind === 'financial') {
      return {
        sheetTitle: `Team John - Financeiro (${todayBr})`,
        tabTitle: 'Financeiro',
      };
    }
    if (exportScopeMode === 'single' && selectedStudent) {
      return {
        sheetTitle: `Periodização - ${selectedStudent.name} (${todayBr})`,
        tabTitle: 'Periodização',
      };
    }
    return {
      sheetTitle: `Team John - Periodização Geral (${todayBr})`,
      tabTitle: 'Periodização',
    };
  }, [
    exportKind,
    exportScopeMode,
    selectedStudentIdForExport,
    store.students,
  ]);

  const buildExportPayload = useCallback((): {
    sheetTitle: string;
    tabTitle: string;
    rows: (string | number | boolean)[][];
    summaryLabel: string;
    extraTabs: { title: string; rows: (string | number | boolean)[][] }[];
  } | null => {
    const sheetTitle =
      customExportSheetTitle.trim() || defaultExportTitles.sheetTitle;
    const tabTitle = customExportTabTitle.trim() || defaultExportTitles.tabTitle;

    if (exportKind === 'students') {
      const sheetRows = buildStudentsSheetRows(store.students);
      return {
        sheetTitle,
        tabTitle,
        rows: sheetRows,
        summaryLabel: `${store.students.length} aluno(s)`,
        extraTabs: [],
      };
    }

    if (exportKind === 'financial') {
      const sheetRows = buildFinancialSheetRows(store.students);
      return {
        sheetTitle,
        tabTitle,
        rows: sheetRows,
        summaryLabel: `${store.students.length} registro(s) financeiros`,
        extraTabs: [],
      };
    }

    let targetStudents: Student[] = [];
    if (exportScopeMode === 'single') {
      const st = store.students.find((s) => s.id === selectedStudentIdForExport);
      if (!st) {
        appToast('Selecione um aluno para exportar a periodização.', 'info');
        return null;
      }
      targetStudents = [st];
    } else {
      targetStudents = store.students;
    }

    const sheetRows = buildCustomPeriodizationSheetRows(targetStudents, {
      weekFilter,
      columns: selectedColumns,
    });

    const extraTabs =
      includeRmSummaryTab && tabTitle.toLowerCase() !== 'resumo 1rm'
        ? [
            {
              title: 'Resumo 1RM',
              rows: buildRmSummarySheetRows(targetStudents),
            },
          ]
        : [];

    const scopeLabel =
      exportScopeMode === 'single'
        ? `Aluno: ${targetStudents[0].name}`
        : `Todos os alunos (${targetStudents.length})`;

    return {
      sheetTitle,
      tabTitle,
      rows: sheetRows,
      summaryLabel: `${scopeLabel} · ${Math.max(sheetRows.length - 1, 0)} exercício(s)/linha(s) · ${selectedColumns.length} coluna(s)`,
      extraTabs,
    };
  }, [
    customExportSheetTitle,
    customExportTabTitle,
    defaultExportTitles,
    exportKind,
    exportScopeMode,
    selectedStudentIdForExport,
    store.students,
    weekFilter,
    selectedColumns,
    includeRmSummaryTab,
  ]);

  const togglePeriodizationColumn = (colKey: PeriodizationColumnKey) => {
    setSelectedColumns((prev) => {
      if (prev.includes(colKey)) {
        if (prev.length <= 1) return prev;
        return prev.filter((k) => k !== colKey);
      }
      const order = PERIODIZATION_COLUMN_DEFS.map((d) => d.key);
      return [...prev, colKey].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    });
  };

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

  const requestCreateCustomSpreadsheet = () => {
    const payload = buildExportPayload();
    if (!payload) return;

    const tabsList = [payload.tabTitle, ...payload.extraTabs.map((t) => t.title)];

    setPendingConfirm({
      title: `Criar planilha personalizada "${payload.sheetTitle}"?`,
      description:
        'Uma nova planilha do Google Sheets será criada no seu Google Drive com os dados configurados.',
      details: [
        `Planilha: ${payload.sheetTitle}`,
        `Aba(s): ${tabsList.join(', ')}`,
        `Conteúdo: ${payload.summaryLabel}`,
      ],
      confirmLabel: 'Criar e Exportar',
      onConfirm: async () => {
        const created = await createSpreadsheet(payload.sheetTitle, [
          { title: payload.tabTitle, rows: payload.rows },
          ...payload.extraTabs,
        ]);
        await fetchSpreadsheets(searchQuery);
        setActiveSpreadsheet(created);
        setSelectedTabTitle(payload.tabTitle);
        await loadTabContent(created.spreadsheetId, payload.tabTitle);
        appToast(`Planilha "${created.title}" criada no Google Sheets!`, 'success');
      },
    });
  };

  const requestExportAsNewTabInActive = () => {
    if (!activeSpreadsheet) return;
    const payload = buildExportPayload();
    if (!payload) return;

    const uniqueTabTitle = activeSpreadsheet.sheets.some(
      (s) => s.title.toLowerCase() === payload.tabTitle.toLowerCase()
    )
      ? `${payload.tabTitle} (${new Date().toLocaleTimeString('pt-BR', {
          hour: '2-digit',
          minute: '2-digit',
        })})`
      : payload.tabTitle;

    setPendingConfirm({
      title: `Adicionar nova aba "${uniqueTabTitle}" em "${activeSpreadsheet.title}"?`,
      description:
        'Uma nova aba será criada na planilha aberta e preenchida com os dados exportados.',
      details: [
        `Planilha destino: ${activeSpreadsheet.title}`,
        `Nova aba: ${uniqueTabTitle}`,
        `Conteúdo: ${payload.summaryLabel}`,
      ],
      confirmLabel: 'Criar Aba e Gravar',
      onConfirm: async () => {
        const updated = await addSheetTab(
          activeSpreadsheet.spreadsheetId,
          uniqueTabTitle
        );
        await updateSheetValues(
          activeSpreadsheet.spreadsheetId,
          uniqueTabTitle,
          payload.rows,
          { clearTabFirst: false }
        );
        setActiveSpreadsheet(updated);
        setSelectedTabTitle(uniqueTabTitle);
        await loadTabContent(updated.spreadsheetId, uniqueTabTitle);
        appToast(`Aba "${uniqueTabTitle}" criada e exportada!`, 'success');
      },
    });
  };

  const requestOverwriteCurrentTab = () => {
    if (!activeSpreadsheet || !selectedTabTitle) return;
    const payload = buildExportPayload();
    if (!payload) return;

    setPendingConfirm({
      title: `Substituir a aba "${selectedTabTitle}" de "${activeSpreadsheet.title}"?`,
      description: `Todo o conteúdo atual da aba "${selectedTabTitle}" será apagado e substituído pelos dados selecionados.`,
      details: [
        `Planilha: ${activeSpreadsheet.title}`,
        `Aba afetada: ${selectedTabTitle}`,
        `Novos dados: ${payload.summaryLabel}`,
      ],
      confirmLabel: 'Confirmar Substituição',
      danger: true,
      onConfirm: async () => {
        await updateSheetValues(
          activeSpreadsheet.spreadsheetId,
          selectedTabTitle,
          payload.rows,
          { clearTabFirst: true }
        );
        await loadTabContent(activeSpreadsheet.spreadsheetId, selectedTabTitle);
        appToast(`Aba "${selectedTabTitle}" atualizada com sucesso!`, 'success');
      },
    });
  };

  const requestCreateBlankSpreadsheet = () => {
    const title =
      newSpreadsheetTitle.trim() ||
      `Team John - Planilha (${new Date().toLocaleDateString('pt-BR')})`;
    setPendingConfirm({
      title: `Criar nova planilha "${title}" no Google Drive?`,
      description:
        'Uma nova planilha em branco do Google Sheets será criada na sua conta Google Drive.',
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
    const cells = newRowInput.split(';').map((cell) => cell.trim());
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
          applyLoadedRows([]);
        }
        await fetchSpreadsheets(searchQuery);
        appToast(`Planilha "${file.name}" excluída do Google Drive.`, 'success');
      },
    });
  };

  const requestImportSelectedStudents = () => {
    const selectedList = selectableImportCandidates.filter((c) =>
      selectedImportRowNums.has(c.rowNumber)
    );
    const toCreate = selectedList.filter((c) => !c.alreadyExists);
    const toUpdate = updateExistingOnImport
      ? selectedList.filter((c) => c.alreadyExists && c.matchedStudentId)
      : [];

    if (toCreate.length === 0 && toUpdate.length === 0) {
      appToast(
        'Selecione ao menos um aluno na pré-visualização para importar ou atualizar.',
        'info'
      );
      return;
    }

    const previewNames = selectedList
      .slice(0, 6)
      .map(
        (c) =>
          `${c.name} (${c.alreadyExists ? 'atualizar' : 'novo · @' + c.user})`
      )
      .join(', ');
    const moreSuffix =
      selectedList.length > 6 ? ` e mais ${selectedList.length - 6}` : '';

    setPendingConfirm({
      title: `Confirmar importação de ${selectedList.length} aluno(s) da planilha?`,
      description:
        'Os novos alunos serão cadastrados no Team John (com senha temporária "1234") e sincronizados com o banco de dados na nuvem.',
      details: [
        `Origem: ${activeSpreadsheet?.title || 'Planilha'} · Aba "${selectedTabTitle}"`,
        `Novos cadastros: ${toCreate.length} | Atualizações: ${toUpdate.length}`,
        `Alunos: ${previewNames}${moreSuffix}`,
      ],
      confirmLabel: 'Importar para o App',
      onConfirm: async () => {
        const defaultHash = hashPassword('1234');
        const updateMap = new Map(
          toUpdate.map((cand) => [cand.matchedStudentId!, cand])
        );

        const updatedStudents = store.students.map((st) => {
          const cand = updateMap.get(st.id);
          return cand ? mergeImportCandidateIntoStudent(st, cand, importMapping) : st;
        });

        const createdStudents = toCreate.map((cand) =>
          buildStudentFromImportCandidate(cand, uid(), defaultHash, '1234')
        );

        const committed = saveStore(
          {
            ...store,
            students: [...updatedStudents, ...createdStudents],
          },
          { immediate: true }
        );
        onUpdateStore(committed);
        void flushPendingStoreSync();
        appToast(
          `Importação concluída: ${createdStudents.length} novo(s) e ${toUpdate.length} atualizado(s)!`,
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
      setEditedRows((prev) =>
        prev.map((r, i) => [...r, i === 0 ? `Coluna ${colCount + 1}` : ''])
      );
    }
    setHasUnsavedEdits(true);
  };

  const toggleImportRowSelection = (rowNumber: number) => {
    setSelectedImportRowNums((prev) => {
      const next = new Set(prev);
      if (next.has(rowNumber)) next.delete(rowNumber);
      else next.add(rowNumber);
      return next;
    });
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
              Conecte sua conta Google para exportar dados de periodização, cadastro de alunos e financeiro para planilhas personalizadas, além de importar alunos diretamente de qualquer aba do seu Google Drive.
            </p>
            <p className="text-xs text-[#ab9a86]">
              O acesso ocorre somente com sua permissão e toda gravação, criação ou exclusão de planilhas exige sua confirmação explícita antes de acontecer.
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
                Conta detectada ({googleUser.email}) — clique acima para renovar o acesso nesta sessão.
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  const headerOptions = editedRows[0] || [];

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

      {/* Custom Spreadsheet Export Builder */}
      <div className="card-viking p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-cinzel text-sm sm:text-base font-bold text-[#d9ac3c] flex items-center gap-2">
              <Database className="w-4 h-4 text-[#d9ac3c]" />
              <span>Exportar para Planilha Personalizada</span>
            </h3>
            <p className="text-xs text-[#ab9a86]">
              Personalize colunas, filtros e destino para criar novas planilhas ou atualizar abas existentes no Google Sheets.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setExportKind('periodization')}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                exportKind === 'periodization'
                  ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                  : 'bg-[#211312] text-[#f2e8d2] border-[#3b1b18] hover:border-[#d9ac3c]'
              }`}
            >
              <Dumbbell className="w-3.5 h-3.5" />
              <span>Periodização</span>
            </button>

            <button
              type="button"
              onClick={() => setExportKind('students')}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                exportKind === 'students'
                  ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                  : 'bg-[#211312] text-[#f2e8d2] border-[#3b1b18] hover:border-[#d9ac3c]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Alunos</span>
            </button>

            <button
              type="button"
              onClick={() => setExportKind('financial')}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                exportKind === 'financial'
                  ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                  : 'bg-[#211312] text-[#f2e8d2] border-[#3b1b18] hover:border-[#d9ac3c]'
              }`}
            >
              <DollarSign className="w-3.5 h-3.5" />
              <span>Financeiro</span>
            </button>
          </div>
        </div>

        {/* Periodization-specific options */}
        {exportKind === 'periodization' && (
          <div className="p-3.5 rounded-xl bg-[#160d0c] border border-[#3b1b18] space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#ab9a86] block">
                  Escopo dos Atletas
                </label>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setExportScopeMode('single')}
                    className={`flex-1 min-h-[36px] px-2.5 rounded-lg text-xs font-bold border cursor-pointer ${
                      exportScopeMode === 'single'
                        ? 'bg-[#6fa8bf]/20 border-[#6fa8bf] text-[#9ed3e8]'
                        : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86]'
                    }`}
                  >
                    1 Aluno
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportScopeMode('all')}
                    className={`flex-1 min-h-[36px] px-2.5 rounded-lg text-xs font-bold border cursor-pointer ${
                      exportScopeMode === 'all'
                        ? 'bg-[#6fa8bf]/20 border-[#6fa8bf] text-[#9ed3e8]'
                        : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86]'
                    }`}
                  >
                    Todos ({store.students.length})
                  </button>
                </div>
              </div>

              {exportScopeMode === 'single' && (
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[#ab9a86] block">
                    Selecionar Aluno
                  </label>
                  <select
                    value={selectedStudentIdForExport}
                    onChange={(e) => setSelectedStudentIdForExport(e.target.value)}
                    className="w-full min-h-[36px] bg-[#211312] border border-[#3b1b18] rounded-lg px-2.5 py-1.5 text-xs text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                  >
                    {store.students.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name} ({st.weeks?.length || 0} sem.)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#ab9a86] block">
                  Filtro de Semanas
                </label>
                <select
                  value={weekFilter}
                  onChange={(e) =>
                    setWeekFilter(e.target.value as 'all' | 'published' | 'completed')
                  }
                  className="w-full min-h-[36px] bg-[#211312] border border-[#3b1b18] rounded-lg px-2.5 py-1.5 text-xs text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                >
                  <option value="all">Todas as semanas (inclui rascunhos)</option>
                  <option value="published">Somente semanas publicadas</option>
                  <option value="completed">Somente semanas concluídas</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-[#f2e8d2] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeRmSummaryTab}
                  onChange={(e) => setIncludeRmSummaryTab(e.target.checked)}
                  className="accent-[#d9ac3c] w-4 h-4"
                />
                <span>Incluir aba extra "Resumo 1RM" ao criar nova planilha</span>
              </label>

              <button
                type="button"
                onClick={() => setShowColumnCustomizer((prev) => !prev)}
                className="min-h-[32px] px-3 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#d9ac3c] flex items-center gap-1.5 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Personalizar Colunas ({selectedColumns.length})</span>
                {showColumnCustomizer ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {showColumnCustomizer && (
              <div className="pt-2 border-t border-[#3b1b18] space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedColumns(DEFAULT_PERIODIZATION_COLUMNS)}
                    className="px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] text-[#f2e8d2] cursor-pointer"
                  >
                    Padrão Completo
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedColumns([
                        'student',
                        'week',
                        'phase',
                        'day',
                        'exercise',
                        'setsReps',
                        'pct1RM',
                        'loadKg',
                        'rpe',
                      ])
                    }
                    className="px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] text-[#f2e8d2] cursor-pointer"
                  >
                    Somente Prescrição
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedColumns(PERIODIZATION_COLUMN_DEFS.map((d) => d.key))
                    }
                    className="px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] text-[#f2e8d2] cursor-pointer"
                  >
                    Todas as Colunas
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {PERIODIZATION_COLUMN_DEFS.map((col) => {
                    const active = selectedColumns.includes(col.key);
                    return (
                      <button
                        key={col.key}
                        type="button"
                        onClick={() => togglePeriodizationColumn(col.key)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#d9ac3c]/20 border-[#d9ac3c] text-[#f2e8d2]'
                            : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                        }`}
                      >
                        {active ? '✓ ' : ''}
                        {col.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Custom Title / Tab Name + Export Targets */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-[#ab9a86] block">
              Nome da Nova Planilha (opcional)
            </label>
            <input
              type="text"
              value={customExportSheetTitle}
              onChange={(e) => setCustomExportSheetTitle(e.target.value)}
              placeholder={defaultExportTitles.sheetTitle}
              className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-[#ab9a86] block">
              Nome da Aba (opcional)
            </label>
            <input
              type="text"
              value={customExportTabTitle}
              onChange={(e) => setCustomExportTabTitle(e.target.value)}
              placeholder={defaultExportTitles.tabTitle}
              className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={requestCreateCustomSpreadsheet}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold flex items-center gap-2 hover:brightness-110 cursor-pointer shadow-md"
          >
            <Plus className="w-4 h-4" />
            <span>Criar Nova Planilha Personalizada</span>
          </button>

          {activeSpreadsheet && (
            <>
              <button
                type="button"
                onClick={requestExportAsNewTabInActive}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 hover:border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nova Aba em "{activeSpreadsheet.title}"</span>
              </button>

              {selectedTabTitle && (
                <button
                  type="button"
                  onClick={requestOverwriteCurrentTab}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#34d399]/60 hover:border-[#34d399] text-xs font-bold text-[#34d399] flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Atualizar Aba "{selectedTabTitle}"</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Main Split Workspace: Drive Files + Active Spreadsheet Viewer/Editor & Student Importer */}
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
                placeholder="Nome de planilha em branco..."
                className="flex-1 min-w-0 bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
              />
              <button
                type="button"
                onClick={requestCreateBlankSpreadsheet}
                className="min-h-[36px] px-3 rounded-xl bg-[#211312] border border-[#d9ac3c] text-[#d9ac3c] text-xs font-bold flex items-center gap-1 hover:bg-[#d9ac3c]/15 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Em Branco</span>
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

        {/* Right Column: Active Spreadsheet Inspector, Student Importer & Editor */}
        <div className="lg:col-span-8 space-y-4">
          {!activeSpreadsheet ? (
            <div className="card-viking p-8 text-center space-y-3">
              <Table2 className="w-10 h-10 text-[#d9ac3c]/70 mx-auto" />
              <h3 className="font-cinzel text-base font-bold text-[#d9ac3c]">
                Selecione uma planilha para visualizar, editar ou importar alunos
              </h3>
              <p className="text-xs text-[#ab9a86] max-w-md mx-auto">
                Escolha uma planilha do Google Drive ao lado, cole o link/ID de uma planilha compartilhada ou use o painel acima para gerar uma planilha personalizada de periodização.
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
                    {activeSpreadsheet.sheets.length} aba(s) · {rows.length} linha(s) lida(s)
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

              {/* Student Import Panel Toggle & Interactive Mapper */}
              <div className="rounded-xl bg-[#160d0c] border border-[#d9ac3c]/40 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowImportPanel((prev) => !prev)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#1f1210] cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Upload className="w-4 h-4 text-[#e8c056] shrink-0" />
                    <strong className="text-xs font-bold text-[#e8c056] truncate">
                      Importar Alunos desta Aba ("{selectedTabTitle}")
                    </strong>
                    <span className="px-2 py-0.5 rounded-md bg-[#211312] border border-[#3b1b18] text-[10px] text-[#f2e8d2] shrink-0">
                      {importCandidates.filter((c) => !c.alreadyExists).length} novo(s) ·{' '}
                      {importCandidates.filter((c) => c.alreadyExists).length} existente(s)
                    </span>
                  </div>
                  {showImportPanel ? (
                    <ChevronUp className="w-4 h-4 text-[#d9ac3c] shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#d9ac3c] shrink-0" />
                  )}
                </button>

                {showImportPanel && (
                  <div className="p-3.5 pt-2 border-t border-[#3b1b18] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-xs text-[#f2e8d2] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={importHasHeader}
                          onChange={(e) => setImportHasHeader(e.target.checked)}
                          className="accent-[#d9ac3c] w-4 h-4"
                        />
                        <span>Primeira linha contém os nomes das colunas</span>
                      </label>

                      <label className="inline-flex items-center gap-2 text-xs text-[#f2e8d2] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={updateExistingOnImport}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setUpdateExistingOnImport(checked);
                            if (checked) {
                              setSelectedImportRowNums(
                                new Set(importCandidates.map((c) => c.rowNumber))
                              );
                            } else {
                              setSelectedImportRowNums(
                                new Set(
                                  importCandidates
                                    .filter((c) => !c.alreadyExists)
                                    .map((c) => c.rowNumber)
                                )
                              );
                            }
                          }}
                          className="accent-[#d9ac3c] w-4 h-4"
                        />
                        <span>Permitir atualizar alunos já cadastrados (1RM, contato e plano)</span>
                      </label>
                    </div>

                    {/* Column mapping dropdowns */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                      {IMPORT_FIELD_LABELS.map(({ key, label }) => (
                        <div key={key} className="space-y-1">
                          <label className="text-[10px] text-[#ab9a86] font-semibold block truncate">
                            {label}
                          </label>
                          <select
                            value={importMapping[key]}
                            onChange={(e) => {
                              const colIdx = Number(e.target.value);
                              setImportMapping((prev) => ({
                                ...prev,
                                [key]: colIdx,
                              }));
                            }}
                            className="w-full bg-[#211312] border border-[#3b1b18] rounded-lg px-2 py-1 text-[11px] text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                          >
                            <option value={-1}>— Ignorar —</option>
                            {Array.from({ length: colCount }).map((_, idx) => (
                              <option key={idx} value={idx}>
                                Col {idx + 1}
                                {importHasHeader && headerOptions[idx]
                                  ? ` (${headerOptions[idx]})`
                                  : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>

                    {/* Preview table of detected students */}
                    {selectableImportCandidates.length === 0 ? (
                      <p className="text-xs text-[#ab9a86] italic py-2">
                        Nenhum aluno novo detectado nesta aba com o mapeamento atual. Ajuste a coluna "Nome" acima ou marque a opção para atualizar alunos existentes.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        <div className="max-h-52 overflow-y-auto border border-[#3b1b18] rounded-lg bg-[#120a0a]">
                          <table className="w-full text-left text-[11px] border-collapse">
                            <thead className="bg-[#231412] text-[#d9ac3c] sticky top-0">
                              <tr>
                                <th className="p-2 w-8 text-center">Sel</th>
                                <th className="p-2">Nome</th>
                                <th className="p-2">Modalidade</th>
                                <th className="p-2">S / B / D (kg)</th>
                                <th className="p-2">Status</th>
                              </tr>
                            </thead>
                            <tbody>
                              {selectableImportCandidates.map((cand) => {
                                const checked = selectedImportRowNums.has(
                                  cand.rowNumber
                                );
                                return (
                                  <tr
                                    key={cand.rowNumber}
                                    className="border-t border-[#3b1b18]/60 hover:bg-[#1d1110]"
                                  >
                                    <td className="p-2 text-center">
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() =>
                                          toggleImportRowSelection(cand.rowNumber)
                                        }
                                        className="accent-[#d9ac3c] w-3.5 h-3.5"
                                      />
                                    </td>
                                    <td className="p-2 font-semibold text-[#f2e8d2]">
                                      {cand.name}
                                      <span className="block text-[10px] text-[#ab9a86]">
                                        @{cand.user}
                                      </span>
                                    </td>
                                    <td className="p-2 text-[#f2e8d2]">{cand.mod}</td>
                                    <td className="p-2 text-[#ab9a86] tabular-nums">
                                      {cand.squat} / {cand.bench} / {cand.deadlift}
                                    </td>
                                    <td className="p-2">
                                      {cand.alreadyExists ? (
                                        <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/40 text-sky-300 text-[10px] font-bold">
                                          Atualizar
                                        </span>
                                      ) : (
                                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold">
                                          Novo
                                        </span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-[#ab9a86]">
                            {
                              selectableImportCandidates.filter((c) =>
                                selectedImportRowNums.has(c.rowNumber)
                              ).length
                            }{' '}
                            selecionado(s) de {selectableImportCandidates.length}
                          </span>
                          <button
                            type="button"
                            onClick={requestImportSelectedStudents}
                            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:brightness-110"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>Importar Selecionados para o App</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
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
                      setEditedRows([
                        ['Coluna 1', 'Coluna 2', 'Coluna 3'],
                        ['', '', ''],
                      ]);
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
