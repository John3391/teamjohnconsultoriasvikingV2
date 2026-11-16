import React, { useState } from 'react';
import { TeamStore, UserSession, Modality, PowerliftingDivision, PendingStudent } from '../types';
import { hashPassword, COACH_HASH, uid, POWERLIFTING_DIVISIONS } from '../utils/calc';
import { saveStore } from '../utils/storage';
import { PWAInstallButton } from '../components/PWAInstallButton';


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
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [regName, setRegName] = useState('');
  const [regMod, setRegMod] = useState<Modality>('Powerlifting');
  const [regDivision, setRegDivision] = useState<PowerliftingDivision>('raw_joelheira');
  const [regRm, setRegRm] = useState<{ Agachamento: number; Supino: number; Terra: number }>({
    Agachamento: 100,
    Supino: 70,
    Terra: 120,
  });
  const [regPhoto, setRegPhoto] = useState<string | null>(null);
  const [message, setMessage] = useState('');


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

    if (u === 'treinador') {
      setMessage('O nome de usuário "treinador" é reservado.');
      return;
    }

    const existsInStudents = store.students.some((s) => s.user === u);
    const existsInPending = store.pending.some((p) => p.user === u);

    if (existsInStudents || existsInPending) {
      setMessage('Este nome de usuário já está cadastrado.');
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
    setRegName('');
    setRegPhoto(null);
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
              setTab('c');
              setMessage('');
              setPassword('');
            }}
            className={`flex-1 min-h-[42px] py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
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
              setTab('a');
              setMessage('');
              setPassword('');
            }}
            className={`flex-1 min-h-[42px] py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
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
              setTab('n');
              setMessage('');
              setPassword('');
            }}
            className={`flex-1 min-h-[42px] py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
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
              <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Usuário</label>
              <input
                type="text"
                value="treinador"
                readOnly
                className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-base sm:text-sm text-[#f2e8d2] opacity-80 cursor-not-allowed"
              />
            </div>
            <div>
              <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Senha</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Digite sua senha de treinador"
                className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-base sm:text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                autoFocus
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[46px] py-3 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 transition-all shadow-md mt-2 cursor-pointer"
            >
              Entrar como Treinador
            </button>
          </form>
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
                className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-base sm:text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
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
                className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-base sm:text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[46px] py-3 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 transition-all shadow-md mt-2 cursor-pointer"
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
                value={user}
                onChange={(e) => setUser(e.target.value)}
                placeholder="Ex: ragnar.viking"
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
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2 text-base sm:text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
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
              className="w-full min-h-[46px] py-3 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 transition-all shadow-md mt-2 cursor-pointer"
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

        <PWAInstallButton variant="banner" />
      </div>
    </div>
  );
};
