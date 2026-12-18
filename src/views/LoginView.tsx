import React, { useEffect, useRef, useState } from 'react';
import {
  TeamStore,
  UserSession,
  Modality,
  PowerliftingDivision,
  PendingStudent,
  SavedStudentAccount,
  Student,
} from '../types';
import { hashPassword, COACH_HASH, uid, POWERLIFTING_DIVISIONS, buildPasswordCandidates } from '../utils/calc';
import {
  registerPendingStudent,
  loadLastLoginTab,
  saveLastLoginTab,
  loadSavedStudentAccounts,
  removeSavedStudentAccount,
  saveStudentAccountLogin,
  refreshStoreFromServer,
  fetchStudentDocFromServer,
  getLatestStore,
  normalizeStudentUsername,
  normalizePersonName,
} from '../utils/storage';
import { IMAGE_ACCEPT_ATTR, compressImageToDataUrl } from '../utils/imageUpload';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { ArrowRight, Check, KeyRound, Loader2, Lock, RefreshCw, X } from 'lucide-react';

interface LoginViewProps {
  store: TeamStore;
  onUpdateStore: (newStore: TeamStore) => void;
  onLoginSuccess: (sess: UserSession, persist?: boolean) => void;
  teamLogoUrl: string | null;
  teamName: string;
  initialMessage?: string | null;
  hasSyncedServer?: boolean;
  syncStatus?: { phase: string; hasPending?: boolean };
  onRefreshSync?: () => Promise<void>;
}

export const LoginView: React.FC<LoginViewProps> = ({
  store,
  onUpdateStore,
  onLoginSuccess,
  teamLogoUrl,
  teamName,
  initialMessage,
  hasSyncedServer,
  syncStatus,
  onRefreshSync,
}) => {
  const [tab, setTab] = useState<'c' | 'a' | 'n'>(loadLastLoginTab); // 'c'=Coach, 'a'=Student, 'n'=Register
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState<boolean>(true);
  const [savedAccounts, setSavedAccounts] = useState<SavedStudentAccount[]>(
    loadSavedStudentAccounts
  );
  const [regName, setRegName] = useState('');
  const [regMod, setRegMod] = useState<Modality>('Powerlifting');
  const [regDivision, setRegDivision] = useState<PowerliftingDivision>('raw_joelheira');
  const [regRm, setRegRm] = useState<{ Agachamento: number; Supino: number; Terra: number }>({
    Agachamento: 100,
    Supino: 70,
    Terra: 120,
  });
  const [regPhoto, setRegPhoto] = useState<string | null>(null);
  const [isRegistering, setIsRegistering] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [message, setMessage] = useState(initialMessage || '');
  const [showForgotPasswordHelp, setShowForgotPasswordHelp] = useState(false);
  const studentPassInputRef = useRef<HTMLInputElement>(null);
  const registerLockRef = useRef(false);
  const allowSelfRegistration = store.allowSelfRegistration !== false;

  useEffect(() => {
    if (initialMessage) {
      setMessage(initialMessage);
    }
  }, [initialMessage]);

  // Keep only saved accounts whose student record still exists in store (once loaded)
  const validSavedAccounts = savedAccounts.filter((saved) =>
    store.students.some((s) => s.id === saved.id)
  );

  const normalizeLoginUser = (raw: string) => raw.trim().replace(/^@+/, '').toLowerCase();

  const findMatchingStudent = (
    studentsList: Student[],
    normalizedUser: string,
    rawPass: string
  ): Student | undefined => {
    if (!normalizedUser) return undefined;
    const hashes = buildPasswordCandidates(rawPass);

    // 1. Exact username or ID matches
    const exactMatches = studentsList.filter((s) => {
      const u = normalizeLoginUser(s.user || '');
      const id = (s.id || '').toLowerCase();
      return u === normalizedUser || id === normalizedUser;
    });
    for (const candidate of exactMatches) {
      if (hashes.includes(candidate.ph)) return candidate;
    }

    // 2. Exact full name match
    const nameMatches = studentsList.filter((s) => {
      const name = (s.name || '').trim().toLowerCase();
      return name === normalizedUser;
    });
    for (const candidate of nameMatches) {
      if (hashes.includes(candidate.ph)) return candidate;
    }

    // 3. Fallback: unique prefix match on username
    const prefixMatches = studentsList.filter((s) => {
      const u = normalizeLoginUser(s.user || '');
      return u.startsWith(normalizedUser) || normalizedUser.startsWith(u);
    });
    if (prefixMatches.length === 1 && hashes.includes(prefixMatches[0].ph)) {
      return prefixMatches[0];
    }

    return undefined;
  };

  const handleLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isLoggingIn) return;
    setMessage('');

    if (tab === 'c') {
      if (hashPassword(password) === COACH_HASH || hashPassword(password.trim()) === COACH_HASH) {
        saveLastLoginTab('c');
        onLoginSuccess({ r: 'c' }, rememberMe);
      } else {
        setMessage('Senha incorreta.');
      }
      return;
    }

    const u = normalizeLoginUser(user);
    const rawPass = password;
    if (!u || !rawPass.trim()) {
      setMessage('Informe seu usuário e senha para entrar.');
      return;
    }

    setIsLoggingIn(true);
    try {
      let currentStore = getLatestStore();
      let student =
        findMatchingStudent(store.students, u, rawPass) ||
        findMatchingStudent(currentStore.students, u, rawPass);

      if (!student && user.trim().length >= 3) {
        const fetched = await fetchStudentDocFromServer(user.trim(), { fresh: true });
        if (fetched) {
          currentStore = getLatestStore();
          student = findMatchingStudent(currentStore.students, u, rawPass);
        }
      }

      if (!student) {
        await refreshStoreFromServer(onUpdateStore, { force: true });
        currentStore = getLatestStore();
        student = findMatchingStudent(currentStore.students, u, rawPass);
      }

      if (student) {
        if (student.rosterSummaryOnly) {
          const fullStudent = await fetchStudentDocFromServer(student.id, { fresh: true });
          if (fullStudent) {
            student = fullStudent;
            onUpdateStore(getLatestStore());
          }
        }
        saveLastLoginTab('a');
        onLoginSuccess({ r: 'a', id: student.id }, rememberMe);
        return;
      }

      // Check if student exists by username to give a precise, helpful error
      const existingStudent = currentStore.students.find((s) => {
        const uNorm = normalizeLoginUser(s.user || '');
        const idNorm = (s.id || '').toLowerCase();
        const nameNorm = (s.name || '').trim().toLowerCase();
        return uNorm === u || idNorm === u || nameNorm === u;
      });

      if (existingStudent) {
        if (existingStudent.mustChangePassword) {
          setMessage(
            `Senha incorreta para @${existingStudent.user}. O treinador emitiu uma senha temporária. Verifique maiúsculas e minúsculas no seu WhatsApp ou solicite nova emissão ao treinador.`
          );
        } else if (existingStudent.ph === hashPassword('1234')) {
          setMessage(
            `Senha incorreta para @${existingStudent.user}. Se for o seu primeiro acesso ao app, tente a senha padrão 1234.`
          );
        } else {
          setMessage(
            `Senha incorreta para @${existingStudent.user}. Verifique os caracteres ou solicite a recuperação de senha ao treinador.`
          );
        }
        return;
      }

      const pendingHashes = buildPasswordCandidates(rawPass);
      const isPending = currentStore.pending.some(
        (p) => normalizeLoginUser(p.user || '') === u && pendingHashes.includes(p.ph)
      );
      setMessage(
        isPending
          ? 'Seu cadastro aguarda aprovação do treinador.'
          : 'Usuário não encontrado. Confira o usuário informado ou cadastre-se abaixo.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleQuickSavedLogin = async (saved: SavedStudentAccount) => {
    if (isLoggingIn) return;
    setMessage('');
    setIsLoggingIn(true);
    try {
      const fetched = await fetchStudentDocFromServer(saved.id, { fresh: true });
      let latest = getLatestStore();
      let liveStudent =
        fetched ||
        latest.students.find((s) => s.id === saved.id) ||
        store.students.find((s) => s.id === saved.id);

      if (!liveStudent) {
        await refreshStoreFromServer(onUpdateStore, { force: true });
        latest = getLatestStore();
        liveStudent = latest.students.find((s) => s.id === saved.id);
      } else {
        onUpdateStore(latest);
      }

      if (liveStudent?.rosterSummaryOnly) {
        const fullStudent = await fetchStudentDocFromServer(liveStudent.id, { fresh: true });
        if (fullStudent) {
          liveStudent = fullStudent;
          onUpdateStore(getLatestStore());
        }
      }

      if (!liveStudent) {
        const next = removeSavedStudentAccount(saved.id);
        setSavedAccounts(next);
        setMessage('Conta não encontrada na base atual.');
        return;
      }

      if (liveStudent.ph !== saved.ph) {
        setUser(liveStudent.user);
        setPassword('');
        setMessage(
          liveStudent.mustChangePassword
            ? `O treinador enviou uma senha temporária para @${liveStudent.user}. Digite-a abaixo para entrar e criar sua nova senha.`
            : `A senha de @${liveStudent.user} foi alterada. Digite a nova senha abaixo para entrar.`
        );
        window.setTimeout(() => {
          studentPassInputRef.current?.focus();
        }, 50);
        return;
      }

      saveStudentAccountLogin(liveStudent);
      setSavedAccounts(loadSavedStudentAccounts());
      saveLastLoginTab('a');
      onLoginSuccess({ r: 'a', id: liveStudent.id }, true);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleForgetSavedAccount = (e: React.MouseEvent, studentId: string) => {
    e.stopPropagation();
    const next = removeSavedStudentAccount(studentId);
    setSavedAccounts(next);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isRegistering || registerLockRef.current) return;
    setMessage('');

    if (!allowSelfRegistration) {
      setMessage('O treinador desativou novos cadastros no momento. Entre em contato diretamente com ele.');
      return;
    }

    const n = regName.trim();
    const u = normalizeStudentUsername(user);
    const nNorm = normalizePersonName(n);
    const p = password;

    if (!n || !u || p.length < 4) {
      setMessage('Preencha nome, usuário e senha (mínimo de 4 caracteres).');
      return;
    }

    if (u === 'treinador') {
      setMessage('O nome de usuário "treinador" é reservado.');
      return;
    }

    const latestStore = getLatestStore();
    const allStudents = [...store.students, ...latestStore.students];
    const allPending = [...store.pending, ...latestStore.pending];

    const studentByUser = allStudents.find((s) => normalizeStudentUsername(s.user) === u);
    if (studentByUser) {
      setMessage(`O usuário @${u} já está cadastrado. Acesse pela aba "Aluno" em vez de cadastrar novamente.`);
      return;
    }

    const studentByName = nNorm
      ? allStudents.find((s) => normalizePersonName(s.name) === nNorm)
      : undefined;
    if (studentByName) {
      const existingUser = normalizeStudentUsername(studentByName.user);
      setMessage(
        existingUser
          ? `O aluno "${studentByName.name}" já está cadastrado (usuário: @${existingUser}). Entre pela aba "Aluno" sem duplicar o cadastro.`
          : `O aluno "${studentByName.name}" já está cadastrado. Entre pela aba "Aluno".`
      );
      return;
    }

    const pendingByUser = allPending.find((item) => normalizeStudentUsername(item.user) === u);
    if (pendingByUser) {
      setMessage(`O usuário @${u} já enviou solicitação de cadastro e aguarda aprovação do treinador.`);
      return;
    }

    const pendingByName = nNorm
      ? allPending.find((item) => normalizePersonName(item.name) === nNorm)
      : undefined;
    if (pendingByName) {
      setMessage(
        `Já existe uma solicitação de cadastro pendente para "${pendingByName.name}" (@${normalizeStudentUsername(pendingByName.user)}). Aguarde a aprovação do treinador.`
      );
      return;
    }

    const newPending: PendingStudent = {
      id: uid(),
      name: n,
      user: u,
      ph: hashPassword(p),
      mod: regMod,
      ...(regMod === 'Powerlifting' ? { division: regDivision } : {}),
      rm: { ...regRm },
      photo: regPhoto,
      createdAt: new Date().toISOString(),
    };

    registerLockRef.current = true;
    setIsRegistering(true);
    try {
      const result = await registerPendingStudent(newPending);
      onUpdateStore(result.store);

      if (!result.ok) {
        setMessage(result.error || 'Não foi possível enviar o cadastro. Tente novamente.');
        return;
      }

      setTab('a');
      setUser(u);
      setMessage('✔ Cadastro enviado! O treinador foi notificado e aprovará seu acesso em breve.');
      setPassword('');
      setRegName('');
      setRegPhoto(null);
    } finally {
      registerLockRef.current = false;
      setIsRegistering(false);
    }
  };

  const processImageUpload = async (file: File) => {
    try {
      const compressed = await compressImageToDataUrl(file, {
        maxDimension: 320,
        quality: 0.82,
        preferredFormat: 'auto',
        maxDataUrlChars: 45_000,
      });
      setRegPhoto(compressed);
    } catch (err: any) {
      setMessage(
        err?.message || 'Formato de imagem inválido. Envie JPG, PNG, WEBP, GIF, HEIC ou HEIF.'
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto px-4 py-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] flex items-start sm:items-center justify-center bg-[#080505]">
      <div className="w-full max-w-md my-auto bg-gradient-to-b from-[#250f0d] to-[#0d0707] border border-[#d9ac3c] rounded-2xl p-5 sm:p-6 md:p-8 shadow-[0_0_70px_rgba(192,38,28,0.35)]">
        {/* Logo */}
        <div className="w-20 h-20 mx-auto mb-3 rounded-full border-2 border-[#d9ac3c] bg-[#211312] overflow-hidden flex items-center justify-center shadow-md">
          {teamLogoUrl ? (
            <img src={teamLogoUrl} alt="Logo" className="w-full h-full object-cover" />
          ) : (
            <svg viewBox="0 0 64 64" className="w-full h-full p-2">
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

        <h1 className="font-cinzel text-xl md:text-2xl font-bold text-center text-[#d9ac3c] uppercase tracking-wide">
          {teamName}
        </h1>
        <p className="text-center text-[#ab9a86] text-xs mt-1 mb-4">
          Treinos, Periodização & Evolução de Carga
        </p>

        {/* Tab selector */}
        <div className="flex gap-1.5 my-4 p-1 bg-[#211312] border border-[#3b1b18] rounded-xl">
          <button
            type="button"
            onClick={() => {
              setTab('a');
              setMessage('');
              setPassword('');
              setShowForgotPasswordHelp(false);
            }}
            className={`flex-1 min-h-[44px] py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              tab === 'a'
                ? 'bg-gradient-to-r from-[#c0261c] to-[#8f1a12] text-white shadow-md border border-[#d9ac3c]'
                : 'text-[#ab9a86] hover:text-[#f2e8d2]'
            }`}
          >
            Aluno
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('c');
              setMessage('');
              setPassword('');
              setShowForgotPasswordHelp(false);
            }}
            className={`flex-1 min-h-[44px] py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              tab === 'c'
                ? 'bg-gradient-to-r from-[#c0261c] to-[#8f1a12] text-white shadow-md border border-[#d9ac3c]'
                : 'text-[#ab9a86] hover:text-[#f2e8d2]'
            }`}
          >
            Treinador
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('n');
              setMessage('');
              setPassword('');
              setShowForgotPasswordHelp(false);
            }}
            className={`flex-1 min-h-[44px] py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              tab === 'n'
                ? 'bg-gradient-to-r from-[#c0261c] to-[#8f1a12] text-white shadow-md border border-[#d9ac3c]'
                : 'text-[#ab9a86] hover:text-[#f2e8d2]'
            }`}
          >
            Cadastrar-se
          </button>
        </div>

        {/* Forms */}
        {tab === 'c' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="coach-user-input" className="block text-xs text-[#ab9a86] mb-1 font-medium">
                Usuário
              </label>
              <input
                id="coach-user-input"
                name="username"
                type="text"
                value="treinador"
                readOnly
                autoComplete="username"
                className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-base sm:text-sm text-[#f2e8d2] opacity-80 cursor-not-allowed"
              />
            </div>
            <div>
              <label htmlFor="coach-pass-input" className="block text-xs text-[#ab9a86] mb-1 font-medium">
                Senha
              </label>
              <input
                id="coach-pass-input"
                name="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Digite sua senha de treinador"
                autoComplete="current-password"
                className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-base sm:text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                autoFocus
              />
            </div>
            <label className="flex items-center gap-2.5 min-h-[44px] px-3 py-2 rounded-xl bg-[#180e0d] border border-[#3b1b18] cursor-pointer select-none">
              <span
                className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors shrink-0 ${
                  rememberMe
                    ? 'bg-[#d9ac3c] border-[#d9ac3c] text-black'
                    : 'bg-[#211312] border-[#5c3631] text-transparent'
                }`}
              >
                <Check className="w-3.5 h-3.5 stroke-[3]" />
              </span>
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="sr-only"
              />
              <span className="text-xs text-[#f2e8d2] font-medium">
                Manter conectado neste dispositivo
              </span>
            </label>
            <button
              type="submit"
              className="w-full min-h-[48px] py-3 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 transition-all shadow-md mt-2 cursor-pointer"
            >
              Entrar como Treinador
            </button>
          </form>
        )}

        {tab === 'a' && (
          <div className="space-y-4">
            {/* Saved Student Quick-Access Accounts */}
            {validSavedAccounts.length > 0 && (
              <div className="space-y-2 pb-3 border-b border-[#3b1b18]">
                <span className="text-[11px] uppercase tracking-wider font-bold text-[#d9ac3c] flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Acessos Salvos · Entrar Direto</span>
                </span>
                <div className="space-y-2">
                  {validSavedAccounts.map((saved) => {
                    const live = store.students.find((s) => s.id === saved.id);
                    const displayName = live?.name || saved.name;
                    const displayPhoto = live?.photo ?? saved.photo;
                    const displayUser = live?.user || saved.user;
                    const passwordChanged = Boolean(live && live.ph !== saved.ph);

                    return (
                      <div
                        key={saved.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => handleQuickSavedLogin(saved)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleQuickSavedLogin(saved);
                          }
                        }}
                        className="w-full min-h-[56px] p-2.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 hover:border-[#d9ac3c] hover:bg-[#2a1715] flex items-center justify-between gap-2.5 cursor-pointer transition-all shadow-sm"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div className="w-10 h-10 rounded-full border border-[#d9ac3c] bg-[#150c0c] overflow-hidden flex items-center justify-center font-cinzel text-sm font-bold text-[#d9ac3c] shrink-0">
                            {displayPhoto ? (
                              <img
                                src={displayPhoto}
                                alt={displayName}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              displayName[0] || '?'
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <strong className="text-sm font-bold text-[#f2e8d2] block truncate">
                              {displayName}
                            </strong>
                            <span className="text-[11px] text-[#ab9a86] block truncate">
                              @{displayUser} ·{' '}
                              {live?.mustChangePassword ? (
                                <span className="text-amber-300 font-semibold">Senha temporária</span>
                              ) : passwordChanged ? (
                                <span className="text-[#d9ac3c]">Digite a nova senha</span>
                              ) : (
                                <span className="text-emerald-400 font-semibold">Login salvo</span>
                              )}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setUser(displayUser);
                              setPassword('');
                              setShowForgotPasswordHelp(true);
                              setMessage(`Informe a senha temporária de @${displayUser} enviada pelo treinador.`);
                              window.setTimeout(() => {
                                studentPassInputRef.current?.focus();
                              }, 50);
                            }}
                            className="px-2 py-1 rounded-lg bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c] text-[10px] font-semibold text-[#d9ac3c] cursor-pointer"
                            title="Recuperar ou usar senha temporária"
                          >
                            Esqueceu?
                          </button>
                          <span className="px-2.5 py-1.5 rounded-lg bg-[#d9ac3c] text-black font-bold text-xs flex items-center gap-1">
                            <span>{passwordChanged ? 'Usar' : 'Entrar'}</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </span>
                          <button
                            type="button"
                            onClick={(e) => handleForgetSavedAccount(e, saved.id)}
                            className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-[#ab9a86] hover:text-[#f87171] hover:bg-[#150c0c] cursor-pointer"
                            title="Remover acesso salvo deste dispositivo"
                            aria-label={`Remover login salvo de ${displayName}`}
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="student-user-input" className="block text-xs text-[#ab9a86] mb-1 font-medium">
                  Usuário
                </label>
                <input
                  id="student-user-input"
                  name="username"
                  type="text"
                  value={user}
                  onChange={(e) => setUser(e.target.value)}
                  placeholder="Ex: ragnar"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-base sm:text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                  autoFocus={validSavedAccounts.length === 0}
                />
              </div>
              <div>
                <label htmlFor="student-pass-input" className="block text-xs text-[#ab9a86] mb-1 font-medium">
                  Senha
                </label>
                <input
                  ref={studentPassInputRef}
                  id="student-pass-input"
                  name="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Sua senha"
                  autoComplete="current-password"
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-base sm:text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                />
              </div>

              <label className="flex items-center gap-2.5 min-h-[44px] px-3 py-2 rounded-xl bg-[#180e0d] border border-[#3b1b18] cursor-pointer select-none">
                <span
                  className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors shrink-0 ${
                    rememberMe
                      ? 'bg-[#d9ac3c] border-[#d9ac3c] text-black'
                      : 'bg-[#211312] border-[#5c3631] text-transparent'
                  }`}
                >
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </span>
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="sr-only"
                />
                <span className="text-xs text-[#f2e8d2] font-medium">
                  Deixar login salvo neste dispositivo (acessar direto)
                </span>
              </label>

              <button
                type="submit"
                disabled={isLoggingIn}
                className="w-full min-h-[48px] py-3 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 disabled:opacity-60 transition-all shadow-md mt-2 cursor-pointer flex items-center justify-center gap-2"
              >
                {isLoggingIn ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verificando acesso...</span>
                  </>
                ) : (
                  <span>Entrar como Aluno</span>
                )}
              </button>

              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => setShowForgotPasswordHelp((prev) => !prev)}
                  className="text-xs text-[#d9ac3c] hover:underline font-medium cursor-pointer py-1"
                >
                  {showForgotPasswordHelp ? 'Ocultar ajuda de senha' : 'Esqueceu sua senha?'}
                </button>
              </div>

              {showForgotPasswordHelp && (
                <div className="p-3.5 rounded-xl bg-[#180e0d] border border-[#d9ac3c]/50 text-xs text-[#ab9a86] leading-relaxed space-y-1.5 animate-fade-in">
                  <p className="font-bold text-[#d9ac3c] flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 shrink-0" />
                    <span>Como recuperar seu acesso</span>
                  </p>
                  <p>
                    1. Peça ao seu treinador uma <strong className="text-[#f2e8d2]">senha temporária</strong> pelo WhatsApp.
                  </p>
                  <p>
                    2. Entre aqui com seu usuário e a senha enviada por ele.
                  </p>
                  <p>
                    3. Assim que entrar, o aplicativo vai direcionar você automaticamente para criar sua <strong className="text-[#f2e8d2]">nova senha pessoal</strong>.
                  </p>
                </div>
              )}
            </form>
          </div>
        )}

        {tab === 'n' && !allowSelfRegistration && (
          <div className="p-4 rounded-xl bg-[#211312] border border-[#c0261c]/70 text-center space-y-3">
            <div className="w-10 h-10 mx-auto rounded-full bg-[#c0261c]/20 border border-[#c0261c] flex items-center justify-center">
              <Lock className="w-5 h-5 text-[#f87171]" />
            </div>
            <div className="space-y-1">
              <h3 className="font-cinzel text-sm font-bold text-[#d9ac3c]">
                Novos Cadastros Pausados
              </h3>
              <p className="text-xs text-[#ab9a86] leading-relaxed">
                O treinador desativou o auto-cadastro no momento. Solicite seu usuário e senha diretamente ao treinador para acessar seus treinos.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setTab('a');
                setMessage('');
              }}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] cursor-pointer transition-colors"
            >
              Voltar para Login do Aluno
            </button>
          </div>
        )}

        {tab === 'n' && allowSelfRegistration && (
          <form onSubmit={handleRegister} className="space-y-3.5">
            <div>
              <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Nome completo</label>
              <input
                type="text"
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="Seu nome"
                autoComplete="name"
                className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2 text-base sm:text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                required
              />
            </div>

            <div>
              <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Modalidade</label>
              <select
                value={regMod}
                onChange={(e) => setRegMod(e.target.value as Modality)}
                className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2 text-base sm:text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
              >
                <option value="Powerlifting">Powerlifting</option>
                <option value="Fisiculturismo">Fisiculturismo</option>
                <option value="LPO">LPO (Levantamento Olímpico)</option>
                <option value="Hipertrofia">Hipertrofia</option>
                <option value="Funcional">Funcional</option>
                <option value="Emagrecimento">Emagrecimento</option>
                <option value="Crossfit">Crossfit</option>
              </select>
            </div>

            {regMod === 'Powerlifting' && (
              <div>
                <label className="block text-xs text-[#d9ac3c] mb-1.5 font-medium">
                  Divisão / Equipamento
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {POWERLIFTING_DIVISIONS.map((div) => (
                    <button
                      key={div.id}
                      type="button"
                      onClick={() => setRegDivision(div.id)}
                      className={`px-2 py-2 min-h-[40px] rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                        regDivision === div.id
                          ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                          : 'bg-[#211312] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                      }`}
                    >
                      {div.shortLabel}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs text-[#ab9a86] mb-1 font-medium">
                1RM Agachamento / Supino / Terra (kg)
              </label>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  value={regRm.Agachamento}
                  onChange={(e) =>
                    setRegRm({ ...regRm, Agachamento: +e.target.value || 0 })
                  }
                  className="bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-base sm:text-sm text-[#f2e8d2] text-center focus:outline-none focus:border-[#d9ac3c]"
                />
                <input
                  type="number"
                  value={regRm.Supino}
                  onChange={(e) =>
                    setRegRm({ ...regRm, Supino: +e.target.value || 0 })
                  }
                  className="bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-base sm:text-sm text-[#f2e8d2] text-center focus:outline-none focus:border-[#d9ac3c]"
                />
                <input
                  type="number"
                  value={regRm.Terra}
                  onChange={(e) =>
                    setRegRm({ ...regRm, Terra: +e.target.value || 0 })
                  }
                  className="bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-base sm:text-sm text-[#f2e8d2] text-center focus:outline-none focus:border-[#d9ac3c]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Usuário para Login</label>
              <input
                type="text"
                name="username"
                value={user}
                onChange={(e) => setUser(e.target.value)}
                placeholder="Ex: ragnar.viking"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2 text-base sm:text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                required
              />
            </div>

            <div>
              <label className="block text-xs text-[#ab9a86] mb-1 font-medium">
                Senha (mínimo de 4 caracteres)
              </label>
              <input
                type="password"
                name="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2 text-base sm:text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                required
              />
            </div>

            <div>
              <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Foto de Perfil</label>
              <input
                type="file"
                accept={IMAGE_ACCEPT_ATTR}
                onChange={(e) => {
                  if (e.target.files?.[0]) void processImageUpload(e.target.files[0]);
                  e.target.value = '';
                }}
                className="w-full text-xs text-[#ab9a86] file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-[#3b1b18] file:text-[#f2e8d2] hover:file:bg-[#d9ac3c] hover:file:text-black cursor-pointer"
              />
            </div>

            <button
              type="submit"
              disabled={isRegistering}
              className="w-full min-h-[48px] py-3 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 disabled:opacity-60 transition-all shadow-md mt-2 cursor-pointer flex items-center justify-center gap-2"
            >
              {isRegistering ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Enviando cadastro...</span>
                </>
              ) : (
                <span>Solicitar Cadastro</span>
              )}
            </button>
          </form>
        )}

        {message && (
          <div className="mt-4 p-3 rounded-xl bg-[#211312] border border-[#d9ac3c] text-[#d9ac3c] text-xs text-center font-semibold animate-fade-in">
            {message}
          </div>
        )}

        <PWAInstallButton variant="banner" />

        {/* Server Sync Status Indicator for Coach & Students */}
        <div className="mt-4 pt-3 border-t border-[#3b1b18] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                syncStatus?.phase === 'synced' && hasSyncedServer !== false
                  ? 'bg-emerald-400 animate-pulse'
                  : syncStatus?.phase === 'syncing'
                  ? 'bg-amber-400 animate-spin'
                  : 'bg-red-400'
              }`}
            />
            <span className="text-[11px] text-[#ab9a86] truncate">
              {syncStatus?.phase === 'synced' && hasSyncedServer !== false
                ? 'Servidor Sincronizado (Dados atualizados)'
                : syncStatus?.phase === 'syncing'
                ? 'Sincronizando com o servidor...'
                : 'Modo Offline / Aguardando Conexão'}
            </span>
          </div>
          {onRefreshSync && (
            <button
              type="button"
              onClick={() => void onRefreshSync()}
              className="px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[10px] font-semibold text-[#d9ac3c] shrink-0 cursor-pointer flex items-center gap-1"
              title="Atualizar dados do servidor agora"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Atualizar</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
