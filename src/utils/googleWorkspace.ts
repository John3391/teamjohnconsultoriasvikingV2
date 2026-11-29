import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  type User,
} from 'firebase/auth';
import { auth } from './firebase';
import type { Modality, PaymentPlan, Student } from '../types';
import { genWeeks } from './calc';

export const SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
  'https://www.googleapis.com/auth/forms.body',
  'https://www.googleapis.com/auth/forms.body.readonly',
  'https://www.googleapis.com/auth/forms.responses.readonly',
] as const;

const createProvider = (forceAccountSelect = false): GoogleAuthProvider => {
  const provider = new GoogleAuthProvider();
  SCOPES.forEach((scope) => provider.addScope(scope));
  provider.setCustomParameters({
    prompt: forceAccountSelect ? 'consent select_account' : 'select_account',
  });
  return provider;
};

let isSigningIn = false;
// Access token is cached strictly in memory (never in localStorage or sessionStorage).
let cachedAccessToken: string | null = null;

void getRedirectResult(auth)
  .then((result) => {
    if (result) {
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        cachedAccessToken = credential.accessToken;
      }
    }
  })
  .catch((err) => {
    console.error('Erro ao processar redirecionamento do Google:', err);
  });

export class WorkspaceAuthExpiredError extends Error {
  constructor(message = 'Sessão do Google expirada. Faça login com o Google novamente.') {
    super(message);
    this.name = 'WorkspaceAuthExpiredError';
  }
}

export const initWorkspaceAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.(user);
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.(null);
    }
  });
};

export const googleSignInRedirect = async (
  forceAccountSelect = false
): Promise<void> => {
  const provider = createProvider(forceAccountSelect);
  await signInWithRedirect(auth, provider);
};

export const googleSignIn = async (
  forceAccountSelect = false
): Promise<{ user: User; accessToken: string }> => {
  isSigningIn = true;
  try {
    const provider = createProvider(forceAccountSelect);
    try {
      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error('Não foi possível obter o token de acesso do Google.');
      }
      cachedAccessToken = credential.accessToken;
      return { user: result.user, accessToken: cachedAccessToken };
    } catch (popupErr: any) {
      console.error('[Google Workspace Auth Error]', {
        code: popupErr?.code,
        message: popupErr?.message,
        customData: popupErr?.customData,
        credential: popupErr?.credential,
        stack: popupErr?.stack,
        raw: popupErr,
      });
      const code = popupErr?.code;
      let friendlyMsg = 'Não foi possível conectar com o Google.';
      if (code === 'auth/popup-blocked') {
        friendlyMsg = 'O navegador bloqueou a janela pop-up de login do Google. Utilize o botão de Redirecionamento.';
      } else if (code === 'auth/popup-closed-by-user') {
        friendlyMsg = 'A janela de login do Google foi fechada antes de concluir.';
      } else if (code === 'auth/cancelled-popup-request') {
        friendlyMsg = 'A solicitação de login foi cancelada.';
      } else if (code === 'auth/unauthorized-domain') {
        friendlyMsg = 'Este domínio não está autorizado nas configurações do Firebase.';
      } else if (code === 'auth/operation-not-allowed') {
        friendlyMsg = 'O login com Google não está habilitado no Firebase Auth.';
      } else if (code === 'auth/account-exists-with-different-credential') {
        const email = popupErr?.customData?.email || '';
        friendlyMsg = email
          ? `Já existe uma conta no Firebase cadastrada com o e-mail ${email} usando outro método de acesso.`
          : 'Já existe uma conta no Firebase com este e-mail usando outro método de acesso.';
      } else if (code === 'auth/credential-already-in-use') {
        friendlyMsg = 'Esta conta Google já está vinculada a outro usuário.';
      } else if (code === 'auth/network-request-failed') {
        friendlyMsg = 'Falha de rede ao conectar com os servidores do Google/Firebase. Verifique sua conexão.';
      } else if (popupErr?.message) {
        friendlyMsg = popupErr.message;
      }
      throw new Error(friendlyMsg);
    }
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

export const getCurrentGoogleUser = (): User | null => {
  return auth.currentUser;
};

export const clearWorkspaceAccessToken = (): void => {
  cachedAccessToken = null;
};

export const workspaceLogout = async (): Promise<void> => {
  cachedAccessToken = null;
  await auth.signOut();
};

export interface DriveSpreadsheetFile {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
  owners?: { displayName?: string }[];
}

export interface SheetTabInfo {
  sheetId: number;
  title: string;
  index: number;
  rowCount?: number;
  columnCount?: number;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl?: string;
  sheets: SheetTabInfo[];
}

export interface SheetValuesResponse {
  range: string;
  majorDimension: string;
  values: string[][];
}

export const escapeSheetTitle = (title: string): string => {
  const clean = title.trim() || 'Dados';
  return `'${clean.replace(/'/g, "''")}'`;
};

export const extractSpreadsheetId = (input: string): string => {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match?.[1]) return match[1];
  return trimmed;
};

async function googleApiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const accessToken = await getAccessToken();
  if (!accessToken) {
    throw new WorkspaceAuthExpiredError();
  }

  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...init,
    headers,
  });

  if (response.status === 401) {
    cachedAccessToken = null;
    throw new WorkspaceAuthExpiredError();
  }

  if (response.status === 204) {
    return {} as T;
  }

  const text = await response.text();
  let parsed: any = null;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { message: text };
  }

  if (!response.ok) {
    const apiMessage =
      parsed?.error?.message ||
      parsed?.message ||
      `Erro HTTP ${response.status} na API do Google.`;
    console.error('[Google Workspace API Error]', {
      url,
      status: response.status,
      statusText: response.statusText,
      apiMessage,
      parsed,
    });
    if (response.status === 403 && /insufficient|scope|permission/i.test(apiMessage)) {
      cachedAccessToken = null;
      throw new WorkspaceAuthExpiredError(
        'Permissão do Google insuficiente ou expirada. Conecte sua conta Google novamente.'
      );
    }
    throw new Error(apiMessage);
  }

  return parsed as T;
}

export const listDriveSpreadsheets = async (
  searchQuery = ''
): Promise<DriveSpreadsheetFile[]> => {
  const parts = [
    "mimeType='application/vnd.google-apps.spreadsheet'",
    'trashed=false',
  ];
  const cleanSearch = searchQuery.trim().replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  if (cleanSearch) {
    parts.push(`name contains '${cleanSearch}'`);
  }

  const params = new URLSearchParams({
    q: parts.join(' and '),
    fields: 'files(id,name,modifiedTime,webViewLink,owners(displayName))',
    orderBy: 'modifiedTime desc',
    pageSize: '30',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const data = await googleApiFetch<{ files?: DriveSpreadsheetFile[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`
  );
  return data.files || [];
};

export const getSpreadsheetMetadata = async (
  spreadsheetIdOrUrl: string
): Promise<SpreadsheetMetadata> => {
  const id = extractSpreadsheetId(spreadsheetIdOrUrl);
  if (!id) {
    throw new Error('Informe um ID ou link válido de planilha do Google Sheets.');
  }

  const params = new URLSearchParams({
    fields:
      'spreadsheetId,properties.title,spreadsheetUrl,sheets(properties(sheetId,title,index,gridProperties(rowCount,columnCount)))',
  });

  const data = await googleApiFetch<any>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}?${params.toString()}`
  );

  return {
    spreadsheetId: data.spreadsheetId || id,
    title: data.properties?.title || 'Planilha sem título',
    spreadsheetUrl: data.spreadsheetUrl,
    sheets: (data.sheets || []).map((s: any, idx: number) => ({
      sheetId: Number(s?.properties?.sheetId ?? idx),
      title: String(s?.properties?.title || `Aba ${idx + 1}`),
      index: Number(s?.properties?.index ?? idx),
      rowCount: s?.properties?.gridProperties?.rowCount,
      columnCount: s?.properties?.gridProperties?.columnCount,
    })),
  };
};

export const readSheetValues = async (
  spreadsheetId: string,
  sheetTitle: string,
  rangeSuffix = 'A1:Z200'
): Promise<SheetValuesResponse> => {
  const cleanSuffix = rangeSuffix.trim() || 'A1:Z200';
  const fullRange = cleanSuffix.includes('!')
    ? cleanSuffix
    : `${escapeSheetTitle(sheetTitle)}!${cleanSuffix}`;

  const data = await googleApiFetch<{
    range?: string;
    majorDimension?: string;
    values?: any[][];
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(fullRange)}`
  );

  return {
    range: data.range || fullRange,
    majorDimension: data.majorDimension || 'ROWS',
    values: (data.values || []).map((row) =>
      Array.isArray(row) ? row.map((cell) => (cell == null ? '' : String(cell))) : []
    ),
  };
};

export const createSpreadsheet = async (
  title: string,
  initialSheets: { title: string; rows?: (string | number | boolean)[][] }[] = []
): Promise<SpreadsheetMetadata> => {
  const cleanTitle = title.trim() || 'Team John - Planilha';
  const sheetsPayload =
    initialSheets.length > 0
      ? initialSheets.map((sh, index) => ({
          properties: { title: sh.title.trim() || `Aba ${index + 1}` },
        }))
      : [{ properties: { title: 'Dados' } }];

  const created = await googleApiFetch<any>(
    'https://sheets.googleapis.com/v4/spreadsheets',
    {
      method: 'POST',
      body: JSON.stringify({
        properties: { title: cleanTitle },
        sheets: sheetsPayload,
      }),
    }
  );

  const spreadsheetId = String(created.spreadsheetId || '');
  const valueData = initialSheets
    .filter((sh) => Array.isArray(sh.rows) && sh.rows.length > 0)
    .map((sh, index) => ({
      range: `${escapeSheetTitle(sh.title.trim() || `Aba ${index + 1}`)}!A1`,
      values: sh.rows!,
    }));

  if (spreadsheetId && valueData.length > 0) {
    await googleApiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}/values:batchUpdate`,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: valueData,
        }),
      }
    );
  }

  return getSpreadsheetMetadata(spreadsheetId);
};

export const addSheetTab = async (
  spreadsheetId: string,
  tabTitle: string
): Promise<SpreadsheetMetadata> => {
  const cleanTitle = tabTitle.trim();
  if (!cleanTitle) {
    throw new Error('Informe o nome da nova aba.');
  }

  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}:batchUpdate`,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            addSheet: {
              properties: { title: cleanTitle },
            },
          },
        ],
      }),
    }
  );

  return getSpreadsheetMetadata(spreadsheetId);
};

export const clearSheetRange = async (
  spreadsheetId: string,
  sheetTitle: string,
  rangeSuffix = 'A:ZZ'
): Promise<void> => {
  const fullRange = `${escapeSheetTitle(sheetTitle)}!${rangeSuffix}`;
  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(fullRange)}:clear`,
    { method: 'POST' }
  );
};

export const updateSheetValues = async (
  spreadsheetId: string,
  sheetTitle: string,
  rows: (string | number | boolean)[][],
  options: { startCell?: string; clearTabFirst?: boolean } = {}
): Promise<{ updatedRows: number; updatedCells: number }> => {
  if (options.clearTabFirst) {
    await clearSheetRange(spreadsheetId, sheetTitle);
  }

  const targetRange = `${escapeSheetTitle(sheetTitle)}!${options.startCell || 'A1'}`;
  const res = await googleApiFetch<{
    updatedRows?: number;
    updatedCells?: number;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(targetRange)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      body: JSON.stringify({
        range: targetRange,
        majorDimension: 'ROWS',
        values: rows,
      }),
    }
  );

  return {
    updatedRows: Number(res.updatedRows ?? rows.length),
    updatedCells: Number(res.updatedCells ?? 0),
  };
};

export const appendSheetRows = async (
  spreadsheetId: string,
  sheetTitle: string,
  rows: (string | number | boolean)[][]
): Promise<{ updatedRows: number }> => {
  const targetRange = `${escapeSheetTitle(sheetTitle)}!A1`;
  const res = await googleApiFetch<{ updates?: { updatedRows?: number } }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      targetRange
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      body: JSON.stringify({
        majorDimension: 'ROWS',
        values: rows,
      }),
    }
  );

  return {
    updatedRows: Number(res.updates?.updatedRows ?? rows.length),
  };
};

export const deleteDriveFile = async (fileId: string): Promise<void> => {
  await googleApiFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      fileId
    )}?supportsAllDrives=true`,
    { method: 'DELETE' }
  );
};

const DIVISION_LABELS: Record<string, string> = {
  raw_joelheira: 'Raw (Joelheira)',
  raw_faixa: 'Raw (Faixa)',
  equipado: 'Equipado',
};

export const buildStudentsSheetRows = (
  students: Student[]
): (string | number | boolean)[][] => {
  const header = [
    'ID',
    'Nome',
    'Usuário',
    'Modalidade',
    'Divisão',
    'Peso Corporal (kg)',
    '1RM Agachamento (kg)',
    '1RM Supino (kg)',
    '1RM Terra (kg)',
    'Semanas Prescritas',
    'Plano',
    'Mensalidade (R$)',
    'Vencimento',
    'Status Acesso',
    'E-mail',
    'Telefone',
    'Tags',
  ];

  const rows = students.map((s) => [
    s.id,
    s.name,
    s.user,
    s.mod,
    DIVISION_LABELS[s.division || ''] || s.division || 'Raw (Joelheira)',
    s.bw || 0,
    s.rm?.Agachamento ?? 0,
    s.rm?.Supino ?? 0,
    s.rm?.Terra ?? 0,
    (s.weeks || []).length,
    s.pay?.plan || 'Mensal',
    s.pay?.val ?? 0,
    s.pay?.due || '',
    s.blocked ? 'Bloqueado' : 'Ativo',
    s.email || '',
    s.phone || '',
    (s.tags || []).join(', '),
  ]);

  return [header, ...rows];
};

export type PeriodizationColumnKey =
  | 'student'
  | 'week'
  | 'cycle'
  | 'phase'
  | 'division'
  | 'published'
  | 'day'
  | 'exercise'
  | 'setsReps'
  | 'pct1RM'
  | 'loadKg'
  | 'rpe'
  | 'methodology'
  | 'rest'
  | 'execution'
  | 'notes';

export const PERIODIZATION_COLUMN_DEFS: {
  key: PeriodizationColumnKey;
  label: string;
}[] = [
  { key: 'student', label: 'Aluno' },
  { key: 'week', label: 'Semana' },
  { key: 'cycle', label: 'Ciclo' },
  { key: 'phase', label: 'Fase' },
  { key: 'division', label: 'Divisão' },
  { key: 'published', label: 'Publicado' },
  { key: 'day', label: 'Dia/Treino' },
  { key: 'exercise', label: 'Exercício' },
  { key: 'setsReps', label: 'Séries x Reps' },
  { key: 'pct1RM', label: '% 1RM' },
  { key: 'loadKg', label: 'Carga (kg)' },
  { key: 'rpe', label: 'RPE Alvo' },
  { key: 'methodology', label: 'Metodologia' },
  { key: 'rest', label: 'Descanso (s)' },
  { key: 'execution', label: 'Execução / RPE Real' },
  { key: 'notes', label: 'Notas & Progressão' },
];

export const DEFAULT_PERIODIZATION_COLUMNS: PeriodizationColumnKey[] = [
  'student',
  'week',
  'phase',
  'division',
  'published',
  'day',
  'exercise',
  'setsReps',
  'pct1RM',
  'loadKg',
  'rpe',
  'methodology',
  'execution',
  'notes',
];

export interface CustomPeriodizationExportOptions {
  weekFilter?: 'all' | 'published' | 'completed';
  columns?: PeriodizationColumnKey[];
}

export const buildCustomPeriodizationSheetRows = (
  students: Student[],
  options: CustomPeriodizationExportOptions = {}
): (string | number | boolean)[][] => {
  const weekFilter = options.weekFilter || 'all';
  const activeCols: PeriodizationColumnKey[] =
    options.columns && options.columns.length > 0
      ? options.columns
      : DEFAULT_PERIODIZATION_COLUMNS;

  const labelByKey = new Map(PERIODIZATION_COLUMN_DEFS.map((d) => [d.key, d.label]));
  const header = activeCols.map((k) => labelByKey.get(k) || k);
  const rows: (string | number | boolean)[][] = [];

  students.forEach((student) => {
    const weeks = student.weeks || [];
    weeks.forEach((w, weekIdx) => {
      if (weekFilter === 'published' && !w.pub) return;
      if (weekFilter === 'completed' && !w.fin && !(w.completedTabs?.length)) return;

      const divLabel =
        DIVISION_LABELS[w.division || student.division || ''] ||
        w.division ||
        'Raw (Joelheira)';
      const pubLabel = w.fin ? 'Concluída' : w.pub ? 'Publicada' : 'Rascunho';

      if (!w.ex || w.ex.length === 0) {
        const emptyMap: Record<PeriodizationColumnKey, string | number | boolean> = {
          student: student.name,
          week: `Semana ${weekIdx + 1}`,
          cycle: w.cy || '-',
          phase: w.ph,
          division: divLabel,
          published: pubLabel,
          day: '-',
          exercise: '(Sem exercícios)',
          setsReps: '',
          pct1RM: w.p || 0,
          loadKg: '',
          rpe: w.r || 0,
          methodology: '',
          rest: '',
          execution: '',
          notes: '',
        };
        rows.push(activeCols.map((k) => emptyMap[k]));
        return;
      }

      w.ex.forEach((ex) => {
        const doneCount = Object.values(ex.dn || {}).filter(Boolean).length;
        const rpeValues = Object.values(ex.rpe || {}).filter(
          (v) => typeof v === 'number' && Number.isFinite(v)
        );
        const avgRpe =
          rpeValues.length > 0
            ? (
                rpeValues.reduce((sum, v) => sum + v, 0) / rpeValues.length
              ).toFixed(1)
            : '';

        const execParts = [
          ex.fin
            ? `Finalizado (${ex.fin})`
            : doneCount > 0
            ? `${doneCount} série(s) feita(s)`
            : 'Pendente',
          avgRpe ? `RPE médio ${avgRpe}` : '',
        ].filter(Boolean);

        const notesParts = [
          ex.progression ? `Progressão: ${ex.progression}` : '',
          ex.methodDetail ? `Detalhe: ${ex.methodDetail}` : '',
          ex.studentNotes ? `Aluno: ${ex.studentNotes}` : '',
          ex.fb?.t ? `Feedback: ${ex.fb.t}` : '',
          ex.fr ? `Resposta: ${ex.fr}` : '',
        ].filter(Boolean);

        const rowMap: Record<PeriodizationColumnKey, string | number | boolean> = {
          student: student.name,
          week: `Semana ${weekIdx + 1}`,
          cycle: w.cy || '-',
          phase: w.ph,
          division: divLabel,
          published: pubLabel,
          day: ex.d,
          exercise: ex.n,
          setsReps: ex.sr,
          pct1RM: ex.p || 0,
          loadKg: ex.k || 0,
          rpe: ex.r || 0,
          methodology: ex.method || 'Tradicional',
          rest: ex.restSec ?? student.defaultRestSec ?? 120,
          execution: execParts.join(' · '),
          notes: notesParts.join(' | '),
        };

        rows.push(activeCols.map((k) => rowMap[k]));
      });
    });
  });

  if (rows.length === 0) {
    const emptyFallback = activeCols.map((k, idx) =>
      idx === 0
        ? students.length === 1
          ? students[0].name
          : 'Equipe'
        : k === 'exercise'
        ? '(Nenhum treino encontrado para este filtro)'
        : ''
    );
    rows.push(emptyFallback);
  }

  return [header, ...rows];
};

export const buildStudentWorkoutSheetRows = (
  student: Student
): (string | number | boolean)[][] => {
  return buildCustomPeriodizationSheetRows([student], {
    weekFilter: 'all',
    columns: DEFAULT_PERIODIZATION_COLUMNS,
  });
};

export const buildRmSummarySheetRows = (
  students: Student[]
): (string | number | boolean)[][] => {
  const extraLifts = new Set<string>(['Agachamento', 'Supino', 'Terra']);
  students.forEach((s) => {
    Object.keys(s.rm || {}).forEach((lift) => {
      if (lift.trim()) extraLifts.add(lift);
    });
  });
  const liftCols = Array.from(extraLifts).slice(0, 12);
  const header = ['Aluno', 'Modalidade', 'Divisão', 'Peso (kg)', ...liftCols];
  const rows = students.map((s) => [
    s.name,
    s.mod,
    DIVISION_LABELS[s.division || ''] || s.division || 'Raw (Joelheira)',
    s.bw || 0,
    ...liftCols.map((lift) => s.rm?.[lift] ?? 0),
  ]);
  return [header, ...rows];
};

export const buildFinancialSheetRows = (
  students: Student[]
): (string | number | boolean)[][] => {
  const header = [
    'Aluno',
    'Modalidade',
    'Plano',
    'Mensalidade (R$)',
    'Vencimento',
    'Status',
    'Qtd. Pagamentos',
    'Total Recebido (R$)',
    'Último Pagamento',
  ];

  const todayIso = new Date().toLocaleDateString('en-CA');
  const rows = students.map((s) => {
    const hist = s.pay?.hist || [];
    const totalPaid = hist.reduce((acc, item) => acc + (Number(item.v) || 0), 0);
    const lastPay = hist[hist.length - 1];
    const due = s.pay?.due || '';
    const status = s.blocked
      ? 'Bloqueado'
      : due && due < todayIso
      ? 'Em atraso'
      : 'Em dia';

    return [
      s.name,
      s.mod,
      s.pay?.plan || 'Mensal',
      s.pay?.val ?? 0,
      due,
      status,
      hist.length,
      totalPaid,
      lastPay ? `${lastPay.d} (R$ ${lastPay.v} - ${lastPay.m})` : '-',
    ];
  });

  return [header, ...rows];
};

export const buildStudentAnamnesisAndEvolutionSheetRows = (
  student: Student
): (string | number | boolean)[][] => {
  const anam = student.anamnesis?.data || {};
  const rows: (string | number | boolean)[][] = [
    ['=== PERFIL E ANAMNESE DO ATLETA ===', ''],
    ['Nome Completo', student.name],
    ['Usuário / Login', student.user],
    ['Modalidade', student.mod],
    ['Peso Corporal Atual (kg)', student.bw],
    ['E-mail', student.email || '-'],
    ['Telefone / WhatsApp', student.phone || '-'],
    ['Status Anamnese', student.anamnesis?.status || 'nao_enviada'],
    ['Idade (Anos)', anam.age || '-'],
    ['Altura (cm)', anam.heightCm || '-'],
    ['Peso Inicial (kg)', anam.initialWeightKg || '-'],
    ['Profissão', anam.occupation || '-'],
    ['Objetivo Principal', anam.primaryObjective || '-'],
    ['Experiência de Treino', anam.trainingExperience || '-'],
    ['Disponibilidade Semanal (dias)', anam.weeklyAvailabilityDays || '-'],
    ['Duração da Sessão (min)', anam.sessionDurationMinutes || '-'],
    ['Média de Horas de Sono', anam.sleepHoursAvg || '-'],
    ['Qualidade do Sono', anam.sleepQuality || '-'],
    ['Nível de Estresse', anam.stressLevel || '-'],
    ['Ingestão de Água (L)', anam.waterIntakeLiters || '-'],
    ['Lesões ou Cirurgias', anam.injuriesOrSurgeries || '-'],
    ['Condições Médicas', anam.medicalConditions || '-'],
    ['Medicamentos em Uso', anam.medications || '-'],
    ['Liberação Médica', anam.medicalClearance || '-'],
    ['Alergias / Restrições Alimentares', anam.foodAllergiesOrRestrictions || '-'],
    ['Rotina e Notas de Dieta', anam.dietRoutineNotes || '-'],
    ['Observações Adicionais', anam.additionalNotes || '-'],
    ['', ''],
    ['=== HISTÓRICO DE 1RM ===', ''],
    ['Exercício / Lift', 'Carga (kg)'],
    ...Object.entries(student.rm || {}).map(([lift, val]) => [lift, val]),
    ['', ''],
    ['=== HISTÓRICO DE PESO CORPORAL (BW LOGS) ===', 'Data', 'Peso (kg)', 'Notas'],
    ...(student.bwLogs || []).map((b) => ['Peso', b.d, b.bw, b.notes || '']),
    ['', ''],
    ['=== REGISTROS DE EVOLUÇÃO E TREINOS (LOGS) ===', 'Data', 'Exercício / Lift', 'Carga (kg)', 'Reps', 'Observações'],
    ...(student.logs || []).slice(-50).map((l) => ['Treino', l.d, l.l, l.k, l.r, l.notes || '']),
  ];

  return rows;
};

export interface StudentImportColumnMap {
  name: number;
  user: number;
  mod: number;
  bw: number;
  squat: number;
  bench: number;
  deadlift: number;
  email: number;
  phone: number;
  plan: number;
  monthlyValue: number;
  dueDate: number;
  tags: number;
}

export interface ParsedImportStudentCandidate {
  rowNumber: number;
  name: string;
  user: string;
  mod: Modality;
  bw: number;
  squat: number;
  bench: number;
  deadlift: number;
  email: string;
  phone: string;
  plan: PaymentPlan;
  monthlyValue: number;
  dueDate: string;
  tags: string[];
  alreadyExists: boolean;
  matchedStudentId?: string;
  matchedStudentName?: string;
}

const normalizeColKey = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const parseNumericCell = (raw: string | undefined, fallback = 0): number => {
  if (!raw) return fallback;
  const cleaned = raw.replace(/[^\d.,-]/g, '').replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : fallback;
};

const normalizeModality = (raw: string | undefined): Modality => {
  const norm = normalizeColKey(raw || '');
  if (norm.includes('hiper')) return 'Hipertrofia';
  if (norm.includes('func')) return 'Funcional';
  if (norm.includes('emag')) return 'Emagrecimento';
  if (norm.includes('cross')) return 'Crossfit';
  return 'Powerlifting';
};

const normalizePlan = (raw: string | undefined): PaymentPlan => {
  const norm = normalizeColKey(raw || '');
  if (norm.includes('trim')) return 'Trimestral';
  if (norm.includes('sem')) return 'Semestral';
  if (norm.includes('anu')) return 'Anual';
  return 'Mensal';
};

export const detectStudentImportColumns = (
  headerRow: string[]
): StudentImportColumnMap => {
  const headers = (headerRow || []).map((h) => normalizeColKey(String(h || '')));
  const findCol = (patterns: string[]): number =>
    headers.findIndex((h) => patterns.some((p) => h === p || h.includes(p)));

  const nameIdx = findCol(['nome', 'name', 'aluno', 'atleta']);
  return {
    name: nameIdx >= 0 ? nameIdx : 0,
    user: findCol(['usuario', 'user', 'login']),
    mod: findCol(['modalidade', 'mod', 'esporte']),
    bw: findCol(['peso', 'bw', 'weight']),
    squat: findCol(['agachamento', 'squat', 'agach']),
    bench: findCol(['supino', 'bench']),
    deadlift: findCol(['terra', 'deadlift']),
    email: findCol(['email', 'e-mail']),
    phone: findCol(['telefone', 'celular', 'whatsapp', 'phone']),
    plan: findCol(['plano', 'plan']),
    monthlyValue: findCol(['mensalidade', 'valor', 'price']),
    dueDate: findCol(['vencimento', 'due']),
    tags: findCol(['tags', 'etiquetas', 'grupo']),
  };
};

export const parseStudentsWithMapping = (
  rows: string[][],
  existingStudents: Student[],
  mapping?: StudentImportColumnMap,
  hasHeaderRow = true
): ParsedImportStudentCandidate[] => {
  if (!rows || rows.length === 0) return [];
  if (hasHeaderRow && rows.length < 2) return [];

  const resolvedMap = mapping || detectStudentImportColumns(rows[0] || []);
  const startIdx = hasHeaderRow ? 1 : 0;

  const existingByUser = new Map<string, Student>();
  const existingByName = new Map<string, Student>();
  existingStudents.forEach((s) => {
    existingByUser.set(normalizeColKey(s.user), s);
    existingByName.set(normalizeColKey(s.name), s);
  });

  const candidates: ParsedImportStudentCandidate[] = [];

  for (let i = startIdx; i < rows.length; i++) {
    const row = rows[i] || [];
    const name =
      resolvedMap.name >= 0 ? String(row[resolvedMap.name] || '').trim() : '';
    if (!name) continue;

    const rawUser =
      resolvedMap.user >= 0 ? String(row[resolvedMap.user] || '').trim() : '';
    const generatedUser =
      rawUser ||
      normalizeColKey(name)
        .replace(/[^a-z0-9]+/g, '')
        .slice(0, 18) ||
      `atleta${i + 1}`;

    const mod =
      resolvedMap.mod >= 0 ? normalizeModality(row[resolvedMap.mod]) : 'Powerlifting';
    const bw =
      resolvedMap.bw >= 0 ? parseNumericCell(row[resolvedMap.bw], 80) : 80;
    const squat =
      resolvedMap.squat >= 0 ? parseNumericCell(row[resolvedMap.squat], 100) : 100;
    const bench =
      resolvedMap.bench >= 0 ? parseNumericCell(row[resolvedMap.bench], 70) : 70;
    const deadlift =
      resolvedMap.deadlift >= 0
        ? parseNumericCell(row[resolvedMap.deadlift], 120)
        : 120;
    const email =
      resolvedMap.email >= 0 ? String(row[resolvedMap.email] || '').trim() : '';
    const phone =
      resolvedMap.phone >= 0 ? String(row[resolvedMap.phone] || '').trim() : '';
    const plan =
      resolvedMap.plan >= 0 ? normalizePlan(row[resolvedMap.plan]) : 'Mensal';
    const monthlyValue =
      resolvedMap.monthlyValue >= 0
        ? parseNumericCell(row[resolvedMap.monthlyValue], 250)
        : 250;
    const dueDate =
      resolvedMap.dueDate >= 0 && row[resolvedMap.dueDate]
        ? String(row[resolvedMap.dueDate]).trim()
        : new Date(Date.now() + 30 * 86400000).toLocaleDateString('en-CA');
    const tags =
      resolvedMap.tags >= 0 && row[resolvedMap.tags]
        ? String(row[resolvedMap.tags])
            .split(/[,;]/)
            .map((t) => t.trim())
            .filter(Boolean)
            .slice(0, 10)
        : [];

    const matched =
      existingByUser.get(normalizeColKey(generatedUser)) ||
      existingByName.get(normalizeColKey(name));

    candidates.push({
      rowNumber: i + 1,
      name,
      user: generatedUser,
      mod,
      bw: bw > 0 ? bw : 80,
      squat: squat > 0 ? squat : 100,
      bench: bench > 0 ? bench : 70,
      deadlift: deadlift > 0 ? deadlift : 120,
      email,
      phone,
      plan,
      monthlyValue: monthlyValue >= 0 ? monthlyValue : 250,
      dueDate,
      tags,
      alreadyExists: Boolean(matched),
      matchedStudentId: matched?.id,
      matchedStudentName: matched?.name,
    });
  }

  return candidates;
};

export const parseStudentsFromSheetRows = (
  rows: string[][],
  existingStudents: Student[]
): ParsedImportStudentCandidate[] => {
  return parseStudentsWithMapping(rows, existingStudents);
};

export const buildStudentFromImportCandidate = (
  cand: ParsedImportStudentCandidate,
  id: string,
  defaultPasswordHash: string,
  tempPassword = '1234'
): Student => {
  const rm = {
    Agachamento: cand.squat || 100,
    Supino: cand.bench || 70,
    Terra: cand.deadlift || 120,
  };
  const todayIso = new Date().toLocaleDateString('en-CA');
  return {
    id,
    name: cand.name.slice(0, 100),
    user: cand.user.toLowerCase().slice(0, 50),
    ph: defaultPasswordHash,
    mustChangePassword: true,
    tempPasswordPreview: tempPassword,
    tempPasswordUpdatedAt: new Date().toISOString(),
    photo: null,
    mod: cand.mod,
    division: 'raw_joelheira',
    bw: cand.bw || 80,
    rm,
    weeks: genWeeks(4, rm, 0, 'raw_joelheira', true),
    logs: [],
    tags: cand.tags.length > 0 ? cand.tags : undefined,
    email: cand.email || undefined,
    phone: cand.phone || undefined,
    ps: todayIso,
    pay: {
      plan: cand.plan,
      val: cand.monthlyValue,
      due: cand.dueDate,
      start: todayIso,
      hist: [],
    },
    updatedAt: new Date().toISOString(),
  };
};

export const mergeImportCandidateIntoStudent = (
  existing: Student,
  cand: ParsedImportStudentCandidate,
  mapping: StudentImportColumnMap
): Student => {
  const nextRm = { ...(existing.rm || {}) };
  if (mapping.squat >= 0 && cand.squat > 0) nextRm.Agachamento = cand.squat;
  if (mapping.bench >= 0 && cand.bench > 0) nextRm.Supino = cand.bench;
  if (mapping.deadlift >= 0 && cand.deadlift > 0) nextRm.Terra = cand.deadlift;

  const nextTags =
    mapping.tags >= 0 && cand.tags.length > 0
      ? Array.from(new Set([...(existing.tags || []), ...cand.tags]))
      : existing.tags;

  return {
    ...existing,
    name: cand.name.slice(0, 100) || existing.name,
    mod: mapping.mod >= 0 ? cand.mod : existing.mod,
    bw: mapping.bw >= 0 && cand.bw > 0 ? cand.bw : existing.bw,
    rm: nextRm,
    email: mapping.email >= 0 && cand.email ? cand.email : existing.email,
    phone: mapping.phone >= 0 && cand.phone ? cand.phone : existing.phone,
    tags: nextTags,
    pay:
      mapping.plan >= 0 || mapping.monthlyValue >= 0 || mapping.dueDate >= 0
        ? {
            plan: mapping.plan >= 0 ? cand.plan : existing.pay?.plan || 'Mensal',
            val:
              mapping.monthlyValue >= 0
                ? cand.monthlyValue
                : existing.pay?.val ?? 0,
            due:
              mapping.dueDate >= 0 && cand.dueDate
                ? cand.dueDate
                : existing.pay?.due || '',
            start: existing.pay?.start || new Date().toLocaleDateString('en-CA'),
            hist: existing.pay?.hist || [],
          }
        : existing.pay,
    updatedAt: new Date().toISOString(),
  };
};

export interface DriveFormFile {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
  responderUri?: string;
}

export interface FormQuestionItem {
  questionId: string;
  title: string;
  type: string;
}

export interface FormMetadata {
  formId: string;
  title: string;
  description?: string;
  responderUri?: string;
  items: FormQuestionItem[];
}

export interface FormResponseEntity {
  responseId: string;
  createTime: string;
  lastSubmittedTime: string;
  answers: Record<string, { questionId: string; textAnswers?: { value: string }[] }>;
}

export interface FormResponsesResponse {
  responses: FormResponseEntity[];
}

export const listDriveForms = async (
  searchQuery = ''
): Promise<DriveFormFile[]> => {
  const parts = [
    "mimeType='application/vnd.google-apps.form'",
    'trashed=false',
  ];
  const cleanSearch = searchQuery.trim().replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  if (cleanSearch) {
    parts.push(`name contains '${cleanSearch}'`);
  }

  const params = new URLSearchParams({
    q: parts.join(' and '),
    fields: 'files(id,name,modifiedTime,webViewLink,responderUri)',
    orderBy: 'modifiedTime desc',
    pageSize: '30',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const data = await googleApiFetch<{ files?: DriveFormFile[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`
  );
  return data.files || [];
};

export const getFormMetadata = async (formId: string): Promise<FormMetadata> => {
  const safeId = encodeURIComponent(formId.trim());
  const data = await googleApiFetch<any>(`https://forms.googleapis.com/v1/forms/${safeId}`);
  const items: FormQuestionItem[] = [];
  (data.items || []).forEach((item: any) => {
    if (item?.questionItem?.question) {
      const q = item.questionItem.question;
      const typeKey = Object.keys(q).find((k) => k.endsWith('Question')) || 'question';
      items.push({
        questionId: q.questionId || item.itemId,
        title: item.title || 'Pergunta',
        type: typeKey,
      });
    }
  });

  return {
    formId: data.formId || formId,
    title: data.info?.title || 'Formulário sem título',
    description: data.info?.description,
    responderUri: data.responderUri,
    items,
  };
};

export const createGoogleForm = async (
  title: string,
  description: string,
  questions: {
    title: string;
    type: 'text' | 'paragraph' | 'choice' | 'scale';
    options?: string[];
  }[]
): Promise<FormMetadata> => {
  const cleanTitle = title.trim() || 'Team John - Formulário';
  const created = await googleApiFetch<any>('https://forms.googleapis.com/v1/forms', {
    method: 'POST',
    body: JSON.stringify({
      info: {
        title: cleanTitle,
        description: description.trim(),
      },
    }),
  });

  const formId = String(created.formId || '');
  if (!formId) {
    throw new Error('Falha ao criar o Google Form.');
  }

  if (questions.length > 0) {
    const requests = questions.map((q, idx) => {
      const qConfig: any = {};
      if (q.type === 'paragraph') {
        qConfig.textQuestion = { paragraph: true };
      } else if (q.type === 'choice' && q.options && q.options.length > 0) {
        qConfig.choiceQuestion = {
          type: 'RADIO',
          options: q.options.map((opt) => ({ value: opt })),
        };
      } else if (q.type === 'scale') {
        qConfig.scaleQuestion = { low: 1, high: 5, lowLabel: 'Ruim', highLabel: 'Excelente' };
      } else {
        qConfig.textQuestion = { paragraph: false };
      }

      return {
        createItem: {
          item: {
            title: q.title,
            questionItem: {
              question: qConfig,
            },
          },
          location: { index: idx },
        },
      };
    });

    await googleApiFetch(
      `https://forms.googleapis.com/v1/forms/${encodeURIComponent(formId)}:batchUpdate`,
      {
        method: 'POST',
        body: JSON.stringify({ requests }),
      }
    );
  }

  return getFormMetadata(formId);
};

export const createAnamnesisGoogleForm = async (teamName = 'Team John'): Promise<FormMetadata> => {
  const title = `${teamName} - Anamnese & Avaliação Inicial`;
  const description =
    'Formulário oficial de anamnese e triagem inicial de atletas para periodização de força e hipertrofia.';
  const questions = [
    { title: 'Nome Completo', type: 'text' as const },
    { title: 'Usuário / Apelido no App', type: 'text' as const },
    {
      title: 'Modalidade Principal',
      type: 'choice' as const,
      options: ['Powerlifting', 'Hipertrofia', 'Funcional', 'Emagrecimento', 'Crossfit'],
    },
    { title: 'Peso Corporal Atual (kg)', type: 'text' as const },
    { title: '1RM Estimado - Agachamento (kg)', type: 'text' as const },
    { title: '1RM Estimado - Supino (kg)', type: 'text' as const },
    { title: '1RM Estimado - Terra (kg)', type: 'text' as const },
    { title: 'E-mail para Notificações', type: 'text' as const },
    { title: 'Telefone / WhatsApp', type: 'text' as const },
    {
      title: 'Histórico de Lesões, Cirurgias ou Condições Médicas',
      type: 'paragraph' as const,
    },
    {
      title: 'Qualidade Média do Sono (1 a 5)',
      type: 'scale' as const,
    },
  ];

  return createGoogleForm(title, description, questions);
};

export const getFormResponses = async (formId: string): Promise<FormResponsesResponse> => {
  const safeId = encodeURIComponent(formId.trim());
  const data = await googleApiFetch<any>(
    `https://forms.googleapis.com/v1/forms/${safeId}/responses`
  );
  return {
    responses: (data.responses || []).map((resp: any) => ({
      responseId: resp.responseId,
      createTime: resp.createTime,
      lastSubmittedTime: resp.lastSubmittedTime || resp.createTime,
      answers: resp.answers || {},
    })),
  };
};


