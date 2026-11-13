import React, { useState } from 'react';
import { TeamStore, UserSession, Modality } from '../types';
import { hashPassword, COACH_HASH, uid } from '../utils/calc';
import { saveStore } from '../utils/storage';
import { signInWithPopup, GoogleAuthProvider, signInWithEmailAndPassword, createUserWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../utils/firebase';

interface LoginViewProps {
  store: TeamStore;
  onUpdateStore: (newStore: TeamStore) => void;
  onLoginSuccess: (sess: UserSession) => void;
  teamLogoUrl: string | null;
  teamName: string;
}

export const LoginView: React.FC<LoginViewProps> = ({
  store,
  onUpdateStore,
  onLoginSuccess,
  teamLogoUrl,
  teamName,
}) => {
  const [tab, setTab] = useState<'c' | 'a' | 'n'>('c'); // 'c'=Coach, 'a'=Student, 'n'=Register
  const [coachAuthMode, setCoachAuthMode] = useState<'firebase' | 'local'>('firebase');
  const [email, setEmail] = useState('');
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [regName, setRegName] = useState('');
  const [regMod, setRegMod] = useState<Modality>('Powerlifting');
  const [regRm, setRegRm] = useState<{ Agachamento: number; Supino: number; Terra: number }>({
    Agachamento: 100,
    Supino: 70,
    Terra: 120,
  });
  const [regPhoto, setRegPhoto] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const handleFirebaseGoogleLogin = async () => {
    setLoading(true);
    setMessage('');
    try {
      const provider = new GoogleAuthProvider();
      const result = await signInWithPopup(auth, provider);
      if (result.user) {
        onLoginSuccess({ r: 'c' });
      }
    } catch (err: any) {
      console.error('Firebase Auth Error:', err);
      setMessage(`Erro na autenticação Firebase: ${err.message || 'Falha no login Google'}`);
    } finally {
      setLoading(false);
    }
  };

  const handleFirebaseEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setMessage('Informe o email e senha do Firebase.');
      return;
    }
    setLoading(true);
    setMessage('');
    try {
      const result = await signInWithEmailAndPassword(auth, email, password);
      if (result.user) {
        onLoginSuccess({ r: 'c' });
      }
    } catch (err: any) {
      if (err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential') {
        try {
          const createResult = await createUserWithEmailAndPassword(auth, email, password);
          if (createResult.user) {
            onLoginSuccess({ r: 'c' });
            return;
          }
        } catch (createErr: any) {
          setMessage(`Erro ao registrar no Firebase Auth: ${createErr.message || 'Credenciais inválidas'}`);
        }
      } else {
        setMessage(`Erro Firebase Auth: ${err.message || 'Falha na autenticação'}`);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setMessage('');

    if (tab === 'c') {
      if (hashPassword(password) === COACH_HASH) {
        onLoginSuccess({ r: 'c' });
      } else {
        setMessage('Senha incorreta.');
      }
    } else {
      const u = user.trim().toLowerCase();
      const ph = hashPassword(password);
      const student = store.students.find((s) => s.user === u && s.ph === ph);

      if (student) {
        onLoginSuccess({ r: 'a', id: student.id });
      } else {
        const isPending = store.pending.some((p) => p.user === u && p.ph === ph);
        setMessage(
          isPending
            ? 'Seu cadastro aguarda aprovação do treinador.'
            : 'Usuário ou senha incorretos.'
        );
      }
    }
  };

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');

    const n = regName.trim();
    const u = user.trim().toLowerCase();
    const p = password;

    if (!n || !u || p.length < 4) {
      setMessage('Preencha nome, usuário e senha (mínimo de 4 caracteres).');
      return;
    }

    const existsInStudents = store.students.some((s) => s.user === u);
    const existsInPending = store.pending.some((p) => p.user === u);

    if (existsInStudents || existsInPending) {
      setMessage('Este nome de usuário já está cadastrado.');
      return;
    }

    const newPending = {
      id: uid(),
      name: n,
      user: u,
      ph: hashPassword(p),
      mod: regMod,
      rm: { ...regRm },
      photo: regPhoto,
    };

    const updatedStore = {
      ...store,
      pending: [...store.pending, newPending],
    };

    saveStore(updatedStore);
    onUpdateStore(updatedStore);

    setTab('a');
    setMessage('✔ Cadastro enviado! Aguarde a aprovação do seu treinador.');
    setPassword('');
  };

  const processImageUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 320;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        setRegPhoto(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto p-4 flex items-center justify-center bg-[#080505]">
      <div className="w-full max-w-md bg-gradient-to-b from-[#250f0d] to-[#0d0707] border border-[#d9ac3c] rounded-2xl p-6 md:p-8 shadow-[0_0_70px_rgba(192,38,28,0.35)]">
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
        <div className="text-center text-[#d9ac3c]/50 text-xs tracking-[0.4em] my-2 font-mono">
          ᚠ ᚢ ᚦ ᚨ ᚱ ᚲ
        </div>

        {/* Tab selector */}
        <div className="flex gap-1.5 my-5 p-1 bg-[#211312] border border-[#3b1b18] rounded-xl">
          <button
            onClick={() => {
              setTab('c');
              setMessage('');
            }}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${
              tab === 'c'
                ? 'bg-gradient-to-r from-[#c0261c] to-[#8f1a12] text-white shadow-md border border-[#d9ac3c]'
                : 'text-[#ab9a86] hover:text-[#f2e8d2]'
            }`}
          >
            Treinador
          </button>
          <button
            onClick={() => {
              setTab('a');
              setMessage('');
            }}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${
              tab === 'a'
                ? 'bg-gradient-to-r from-[#c0261c] to-[#8f1a12] text-white shadow-md border border-[#d9ac3c]'
                : 'text-[#ab9a86] hover:text-[#f2e8d2]'
            }`}
          >
            Aluno
          </button>
          <button
            onClick={() => {
              setTab('n');
              setMessage('');
            }}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${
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
          <div className="space-y-4">
            {/* Sub-mode selector: Firebase vs Local */}
            <div className="flex justify-center gap-4 text-xs font-semibold border-b border-[#3b1b18] pb-2">
              <button
                type="button"
                onClick={() => setCoachAuthMode('firebase')}
                className={`pb-1 transition-colors ${
                  coachAuthMode === 'firebase'
                    ? 'text-[#d9ac3c] border-b-2 border-[#d9ac3c]'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                🔥 Firebase Auth (Recomendado)
              </button>
              <button
                type="button"
                onClick={() => setCoachAuthMode('local')}
                className={`pb-1 transition-colors ${
                  coachAuthMode === 'local'
                    ? 'text-[#d9ac3c] border-b-2 border-[#d9ac3c]'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                🔑 Senha Local
              </button>
            </div>

            {coachAuthMode === 'firebase' ? (
              <div className="space-y-3">
                {/* Google Sign In Button */}
                <button
                  type="button"
                  onClick={handleFirebaseGoogleLogin}
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#211312] border border-[#d9ac3c] text-[#f2e8d2] font-bold text-xs hover:bg-[#d9ac3c] hover:text-black transition-all flex items-center justify-center gap-2.5 shadow-md disabled:opacity-50"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                  <span>Entrar com Conta Google (Firebase)</span>
                </button>

                <div className="relative flex items-center justify-center my-2">
                  <div className="border-t border-[#3b1b18] w-full" />
                  <span className="bg-[#120a09] px-2 text-[10px] text-[#ab9a86] uppercase">ou Email & Senha Firebase</span>
                </div>

                <form onSubmit={handleFirebaseEmailLogin} className="space-y-3">
                  <div>
                    <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Email Firebase</label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="treinador@teamjohn.com"
                      className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Senha Firebase</label>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Sua senha do Firebase Auth"
                      className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 transition-all shadow-md disabled:opacity-50"
                  >
                    {loading ? 'Autenticando...' : 'Entrar com Firebase Auth'}
                  </button>
                </form>
              </div>
            ) : (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Usuário</label>
                  <input
                    type="text"
                    value="treinador"
                    readOnly
                    className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2] opacity-80 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Senha Local</label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Digite sua senha de treinador"
                    className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                    autoFocus
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 transition-all shadow-md mt-2"
                >
                  Entrar como Treinador (Local)
                </button>
              </form>
            )}
          </div>
        )}

        {tab === 'a' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Usuário</label>
              <input
                type="text"
                value={user}
                onChange={(e) => setUser(e.target.value)}
                placeholder="Ex: ragnar"
                className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                autoFocus
              />
            </div>
            <div>
              <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Senha</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Sua senha"
                className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
              />
            </div>
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 transition-all shadow-md mt-2"
            >
              Entrar como Aluno
            </button>
          </form>
        )}

        {tab === 'n' && (
          <form onSubmit={handleRegister} className="space-y-3.5">
            <div>
              <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Nome completo</label>
              <input
                type="text"
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="Seu nome"
                className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2 text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                required
              />
            </div>

            <div>
              <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Modalidade</label>
              <select
                value={regMod}
                onChange={(e) => setRegMod(e.target.value as Modality)}
                className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2 text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
              >
                <option value="Powerlifting">Powerlifting</option>
                <option value="Hipertrofia">Hipertrofia</option>
                <option value="Funcional">Funcional</option>
                <option value="Emagrecimento">Emagrecimento</option>
                <option value="Crossfit">Crossfit</option>
              </select>
            </div>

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
                  className="bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] text-center focus:outline-none focus:border-[#d9ac3c]"
                />
                <input
                  type="number"
                  value={regRm.Supino}
                  onChange={(e) =>
                    setRegRm({ ...regRm, Supino: +e.target.value || 0 })
                  }
                  className="bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] text-center focus:outline-none focus:border-[#d9ac3c]"
                />
                <input
                  type="number"
                  value={regRm.Terra}
                  onChange={(e) =>
                    setRegRm({ ...regRm, Terra: +e.target.value || 0 })
                  }
                  className="bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] text-center focus:outline-none focus:border-[#d9ac3c]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Usuário para Login</label>
              <input
                type="text"
                value={user}
                onChange={(e) => setUser(e.target.value)}
                placeholder="Ex: ragnar.viking"
                className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2 text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                required
              />
            </div>

            <div>
              <label className="block text-xs text-[#ab9a86] mb-1 font-medium">
                Senha (mínimo de 4 caracteres)
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2 text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                required
              />
            </div>

            <div>
              <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Foto de Perfil</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  if (e.target.files?.[0]) processImageUpload(e.target.files[0]);
                }}
                className="w-full text-xs text-[#ab9a86] file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-[#3b1b18] file:text-[#f2e8d2] hover:file:bg-[#d9ac3c] hover:file:text-black cursor-pointer"
              />
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 transition-all shadow-md mt-2"
            >
              Solicitar Cadastro
            </button>
          </form>
        )}

        {message && (
          <div className="mt-4 p-3 rounded-xl bg-[#211312] border border-[#d9ac3c] text-[#d9ac3c] text-xs text-center font-semibold animate-fade-in">
            {message}
          </div>
        )}
      </div>
    </div>
  );
};
