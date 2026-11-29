import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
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

export const googleSignIn = async (
  forceAccountSelect = false
): Promise<{ user: User; accessToken: string }> => {
  isSigningIn = true;
  try {
    const provider = createProvider(forceAccountSelect);
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Não foi possível obter o token de acesso do Google.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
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

export const buildStudentWorkoutSheetRows = (
  student: Student
): (string | number | boolean)[][] => {
  const header = [
    'Aluno',
    'Semana',
    'Fase',
    'Divisão',
    'Publicado',
    'Dia/Treino',
    'Exercício',
    'Séries x Reps',
    '% 1RM',
    'Carga (kg)',
    'RPE',
    'Metodologia',
    'Concluído',
    'Observações do Treinador / Aluno',
  ];

  const rows: (string | number | boolean)[][] = [];
  (student.weeks || []).forEach((w, weekIdx) => {
    const divLabel = DIVISION_LABELS[w.division || ''] || w.division || 'Raw (Joelheira)';
    const pubLabel = w.pub ? 'Sim' : 'Rascunho';
    if (!w.ex || w.ex.length === 0) {
      rows.push([
        student.name,
        `Semana ${weekIdx + 1}`,
        w.ph,
        divLabel,
        pubLabel,
        '-',
        '(Sem exercícios)',
        '',
        w.p || 0,
        '',
        w.r || 0,
        '',
        '',
        '',
      ]);
      return;
    }

    w.ex.forEach((ex) => {
      const doneCount = Object.values(ex.dn || {}).filter(Boolean).length;
      const doneText = ex.fin
        ? `Finalizado (${ex.fin})`
        : doneCount > 0
        ? `${doneCount} série(s) marcada(s)`
        : 'Pendente';
      const notesParts = [
        ex.progression ? `Progressão: ${ex.progression}` : '',
        ex.studentNotes ? `Aluno: ${ex.studentNotes}` : '',
        ex.fb?.t ? `Feedback: ${ex.fb.t}` : '',
      ].filter(Boolean);

      rows.push([
        student.name,
        `Semana ${weekIdx + 1}`,
        w.ph,
        divLabel,
        pubLabel,
        ex.d,
        ex.n,
        ex.sr,
        ex.p || 0,
        ex.k || 0,
        ex.r || 0,
        ex.method || 'Tradicional',
        doneText,
        notesParts.join(' | '),
      ]);
    });
  });

  if (rows.length === 0) {
    rows.push([student.name, 'Semana 1', '-', '-', 'Rascunho', '-', '(Sem treinos cadastrados)', '', '', '', '', '', '', '']);
  }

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

export interface ParsedImportStudentCandidate {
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
  alreadyExists: boolean;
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

export const parseStudentsFromSheetRows = (
  rows: string[][],
  existingStudents: Student[]
): ParsedImportStudentCandidate[] => {
  if (!rows || rows.length < 2) return [];

  const headers = rows[0].map((h) => normalizeColKey(String(h || '')));
  const findCol = (patterns: string[]): number =>
    headers.findIndex((h) => patterns.some((p) => h === p || h.includes(p)));

  const nameIdx = findCol(['nome', 'name', 'aluno', 'atleta']);
  const userIdx = findCol(['usuario', 'user', 'login']);
  const modIdx = findCol(['modalidade', 'mod', 'esporte']);
  const bwIdx = findCol(['peso', 'bw', 'weight']);
  const squatIdx = findCol(['agachamento', 'squat']);
  const benchIdx = findCol(['supino', 'bench']);
  const deadliftIdx = findCol(['terra', 'deadlift']);
  const emailIdx = findCol(['email', 'e-mail']);
  const phoneIdx = findCol(['telefone', 'celular', 'whatsapp', 'phone']);
  const planIdx = findCol(['plano', 'plan']);
  const valIdx = findCol(['mensalidade', 'valor', 'price']);
  const dueIdx = findCol(['vencimento', 'due']);

  const effectiveNameIdx = nameIdx >= 0 ? nameIdx : 0;
  const existingUsers = new Set(
    existingStudents.map((s) => normalizeColKey(s.user))
  );
  const existingNames = new Set(
    existingStudents.map((s) => normalizeColKey(s.name))
  );

  const candidates: ParsedImportStudentCandidate[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const name = String(row[effectiveNameIdx] || '').trim();
    if (!name) continue;

    const rawUser = userIdx >= 0 ? String(row[userIdx] || '').trim() : '';
    const generatedUser =
      rawUser ||
      normalizeColKey(name)
        .replace(/[^a-z0-9]+/g, '')
        .slice(0, 18) ||
      `atleta${i}`;

    const mod = modIdx >= 0 ? normalizeModality(row[modIdx]) : 'Powerlifting';
    const bw = bwIdx >= 0 ? parseNumericCell(row[bwIdx], 80) : 80;
    const squat = squatIdx >= 0 ? parseNumericCell(row[squatIdx], 100) : 100;
    const bench = benchIdx >= 0 ? parseNumericCell(row[benchIdx], 70) : 70;
    const deadlift = deadliftIdx >= 0 ? parseNumericCell(row[deadliftIdx], 120) : 120;
    const email = emailIdx >= 0 ? String(row[emailIdx] || '').trim() : '';
    const phone = phoneIdx >= 0 ? String(row[phoneIdx] || '').trim() : '';
    const plan = planIdx >= 0 ? normalizePlan(row[planIdx]) : 'Mensal';
    const monthlyValue = valIdx >= 0 ? parseNumericCell(row[valIdx], 250) : 250;
    const dueDate =
      dueIdx >= 0 && row[dueIdx]
        ? String(row[dueIdx]).trim()
        : new Date(Date.now() + 30 * 86400000).toLocaleDateString('en-CA');

    const alreadyExists =
      existingUsers.has(normalizeColKey(generatedUser)) ||
      existingNames.has(normalizeColKey(name));

    candidates.push({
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
      alreadyExists,
    });
  }

  return candidates;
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
