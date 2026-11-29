import React, { useMemo, useState } from 'react';
import { Student, TeamStore } from '../types';
import { formatDateBR, hashPassword } from '../utils/calc';
import {
  buildStudentDirectAccessUrl,
  flushPendingStoreSync,
  generateStudentAccessToken,
  updateStudentInStore,
} from '../utils/storage';
import { appToast } from './AppDialogHost';
import { StudentPasswordResetModal } from './StudentPasswordResetModal';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  KeyRound,
  Link2,
  Save,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';

interface StudentPasswordsDirectoryModalProps {
  isOpen: boolean;
  store: TeamStore;
  readOnly?: boolean;
  onClose: () => void;
  onUpdateStore: (store: TeamStore) => void;
}

type PasswordFilter = 'all' | 'default' | 'temp' | 'custom';

export const StudentPasswordsDirectoryModal: React.FC<StudentPasswordsDirectoryModalProps> = ({
  isOpen,
  store,
  readOnly = false,
  onClose,
  onUpdateStore,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<PasswordFilter>('all');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);
  const [resetTargetStudent, setResetTargetStudent] = useState<Student | null>(null);

  const defaultPassHash = useMemo(() => hashPassword('1234'), []);

  const duplicateUsers = useMemo(() => {
    const counts = new Map<string, number>();
    store.students.forEach((s) => {
      const key = (s.user || '').trim().toLowerCase();
      if (!key) return;
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    const dupes = new Set<string>();
    counts.forEach((count, key) => {
      if (count > 1) dupes.add(key);
    });
    return dupes;
  }, [store.students]);

  const getPasswordStatus = (s: Student): 'temp' | 'default' | 'custom' => {
    if (s.mustChangePassword) return 'temp';
    if (s.ph === defaultPassHash) return 'default';
    return 'custom';
  };

  const counts = useMemo(() => {
    let def = 0;
    let temp = 0;
    let custom = 0;
    store.students.forEach((s) => {
      const st = getPasswordStatus(s);
      if (st === 'default') def++;
      else if (st === 'temp') temp++;
      else custom++;
    });
    return { total: store.students.length, def, temp, custom };
  }, [store.students, defaultPassHash]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.students.filter((s) => {
      const st = getPasswordStatus(s);
      if (filter !== 'all' && st !== filter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.user.toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q) ||
        (s.passwordNote || '').toLowerCase().includes(q)
      );
    });
  }, [store.students, search, filter, defaultPassHash]);

  if (!isOpen) return null;

  const handleSaveNote = async (student: Student) => {
    const draft = (noteDrafts[student.id] ?? student.passwordNote ?? '').trim();
    setSavingNoteId(student.id);
    try {
      const updated = updateStudentInStore(
        student.id,
        (s) => {
          if (draft) {
            s.passwordNote = draft;
          } else {
            delete s.passwordNote;
          }
        },
        { immediate: true }
      );
      onUpdateStore(updated);
      await flushPendingStoreSync();
      appToast(`Anotação de acesso salva para ${student.name}.`, 'success');
    } finally {
      setSavingNoteId(null);
    }
  };

  const handleCopyUsername = async (student: Student) => {
    try {
      await navigator.clipboard.writeText(student.user);
      appToast(`Usuário "${student.user}" copiado!`, 'success');
    } catch {
      appToast(`Usuário: ${student.user}`, 'info');
    }
  };

  const handleCopyDirectLink = async (student: Student) => {
    let token = student.accessToken;
    if (!token) {
      token = generateStudentAccessToken();
      const updated = updateStudentInStore(
        student.id,
        (s) => {
          s.accessToken = token;
        },
        { immediate: true }
      );
      onUpdateStore(updated);
      void flushPendingStoreSync();
    }
    const url = buildStudentDirectAccessUrl(student.id, token);
    try {
      await navigator.clipboard.writeText(url);
      appToast(`Link direto de ${student.name} copiado!`, 'success');
    } catch {
      appToast(url, 'info');
    }
  };

  const handleCopyAllSummary = async () => {
    const lines = store.students.map((s, idx) => {
      const st = getPasswordStatus(s);
      const statusText =
        st === 'default'
          ? 'Senha padrão: 1234'
          : st === 'temp'
          ? `Senha temporária: ${s.tempPasswordPreview || '(definida)'}`
          : 'Senha personalizada pelo aluno';
      const noteText = s.passwordNote ? ` | Obs: ${s.passwordNote}` : '';
      const phoneText = s.phone ? ` | WhatsApp: ${s.phone}` : '';
      return `${idx + 1}. ${s.name} | Usuário: ${s.user} | ${statusText}${phoneText}${noteText}`;
    });
    const text = `ORGANIZAÇÃO DE ACESSOS · ${store.name}\n\n${lines.join('\n')}`;
    try {
      await navigator.clipboard.writeText(text);
      appToast('Lista organizada de usuários e acessos copiada!', 'success');
    } catch {
      appToast('Não foi possível copiar automaticamente.', 'info');
    }
  };

  const handleExportAccessJson = () => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      teamName: store.name,
      totalStudents: store.students.length,
      accesses: store.students.map((s) => ({
        id: s.id,
        name: s.name,
        user: s.user,
        phone: s.phone || null,
        passwordStatus: getPasswordStatus(s),
        defaultPassword: s.ph === defaultPassHash ? '1234' : null,
        tempPasswordPreview: s.mustChangePassword ? s.tempPasswordPreview || null : null,
        mustChangePassword: Boolean(s.mustChangePassword),
        passwordUpdatedAt: s.passwordUpdatedAt || s.tempPasswordUpdatedAt || null,
        passwordNote: s.passwordNote || null,
        ph: s.ph,
        accessToken: s.accessToken || null,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `organizacao_senhas_alunos_${new Date().toISOString().slice(0, 10)}.json`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    appToast('Arquivo .json com a organização de acessos exportado!', 'success');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-4xl max-h-[92dvh] flex flex-col overflow-hidden shadow-[0_0_60px_rgba(217,172,60,0.2)]">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-[#3b1b18] flex items-start justify-between gap-3 bg-[#1b100f]">
          <div className="flex items-center gap-3 min-w-0">
            <span className="p-2.5 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40 shrink-0">
              <KeyRound className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c]">
                Organização de Senhas &amp; Acessos dos Alunos
              </h2>
              <p className="text-xs text-[#ab9a86]">
                Gerencie usuários, senhas temporárias, anotações e links diretos de todos os alunos salvos para nunca perder o acesso.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
            aria-label="Fechar organização de senhas"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary + Controls */}
        <div className="p-4 sm:p-5 border-b border-[#3b1b18] space-y-3 bg-[#120a0a]">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="p-2.5 rounded-xl bg-[#1a100f] border border-[#3b1b18] text-center">
              <strong className="font-cinzel text-lg text-[#f2e8d2] block tabular-nums">{counts.total}</strong>
              <span className="text-[10px] uppercase tracking-wider text-[#ab9a86]">Alunos Salvos</span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#1a100f] border border-emerald-500/35 text-center">
              <strong className="font-cinzel text-lg text-emerald-300 block tabular-nums">{counts.custom}</strong>
              <span className="text-[10px] uppercase tracking-wider text-[#ab9a86]">Senha Pessoal</span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#1a100f] border border-amber-500/35 text-center">
              <strong className="font-cinzel text-lg text-amber-300 block tabular-nums">{counts.temp}</strong>
              <span className="text-[10px] uppercase tracking-wider text-[#ab9a86]">Temp. Pendente</span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#1a100f] border border-[#d9ac3c]/35 text-center">
              <strong className="font-cinzel text-lg text-[#d9ac3c] block tabular-nums">{counts.def}</strong>
              <span className="text-[10px] uppercase tracking-wider text-[#ab9a86]">Padrão (1234)</span>
            </div>
          </div>

          {duplicateUsers.size > 0 && (
            <div className="p-2.5 rounded-xl bg-amber-950/50 border border-amber-500/60 text-xs text-amber-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Atenção: há usuário repetido ({Array.from(duplicateUsers).join(', ')}). Edite um deles na aba Alunos para evitar conflito de login.
              </span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#ab9a86] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nome, @usuário, WhatsApp ou anotação..."
                className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl pl-9 pr-3 py-2 text-xs text-[#f2e8d2] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all' as const, label: 'Todos' },
                { id: 'temp' as const, label: `Temporária (${counts.temp})` },
                { id: 'default' as const, label: `Padrão 1234 (${counts.def})` },
                { id: 'custom' as const, label: `Personalizada (${counts.custom})` },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilter(item.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                    filter === item.id
                      ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                      : 'bg-[#211312] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleCopyAllSummary()}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 hover:border-[#d9ac3c] text-xs font-semibold text-[#d9ac3c] flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copiar Lista Organizada</span>
            </button>
            <button
              type="button"
              onClick={handleExportAccessJson}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#211312] border border-emerald-500/50 hover:bg-emerald-500/15 text-xs font-semibold text-emerald-300 flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar Acessos (.json)</span>
            </button>
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2.5">
          {filteredStudents.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#ab9a86] bg-[#1a100f] rounded-xl border border-[#3b1b18]">
              Nenhum aluno encontrado para o filtro selecionado.
            </div>
          ) : (
            filteredStudents.map((s) => {
              const status = getPasswordStatus(s);
              const isDupe = duplicateUsers.has((s.user || '').trim().toLowerCase());
              const currentDraft = noteDrafts[s.id] ?? s.passwordNote ?? '';
              const isNoteDirty =
                noteDrafts[s.id] !== undefined &&
                noteDrafts[s.id].trim() !== (s.passwordNote || '').trim();
              const updatedDate = s.passwordUpdatedAt || s.tempPasswordUpdatedAt;

              return (
                <div
                  key={s.id}
                  className="p-3.5 rounded-xl bg-[#1a100f] border border-[#3b1b18] hover:border-[#d9ac3c]/50 space-y-2.5 transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full border border-[#d9ac3c] bg-[#211312] overflow-hidden flex items-center justify-center font-cinzel text-sm font-bold text-[#d9ac3c] shrink-0">
                        {s.photo ? (
                          <img src={s.photo} alt={s.name} className="w-full h-full object-cover" />
                        ) : (
                          s.name[0] || '?'
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <strong className="text-sm font-bold text-[#f2e8d2] truncate">
                            {s.name}
                          </strong>
                          {status === 'temp' && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-950/80 border border-amber-500/60 text-[10px] font-bold text-amber-300">
                              {s.tempPasswordPreview
                                ? `Temp: ${s.tempPasswordPreview}`
                                : 'Temp. ativa (aguardando troca)'}
                            </span>
                          )}
                          {status === 'default' && (
                            <span className="px-2 py-0.5 rounded-md bg-[#211312] border border-[#d9ac3c]/60 text-[10px] font-bold text-[#d9ac3c]">
                              Padrão: 1234
                            </span>
                          )}
                          {status === 'custom' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-950/60 border border-emerald-500/45 text-[10px] font-bold text-emerald-300">
                              <ShieldCheck className="w-3 h-3" />
                              <span>Senha Pessoal</span>
                            </span>
                          )}
                          {isDupe && (
                            <span className="px-2 py-0.5 rounded-md bg-[#c0261c]/20 border border-[#c0261c] text-[10px] font-bold text-[#f87171]">
                              Usuário duplicado
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap text-[11px] text-[#ab9a86] mt-0.5">
                          <button
                            type="button"
                            onClick={() => void handleCopyUsername(s)}
                            className="inline-flex items-center gap-1 text-[#d9ac3c] hover:underline font-mono cursor-pointer"
                            title="Copiar usuário"
                          >
                            <span>@{s.user}</span>
                            <Copy className="w-3 h-3" />
                          </button>
                          {s.phone && <span>· WhatsApp: {s.phone}</span>}
                          {updatedDate && (
                            <span>· Atualizada em {formatDateBR(updatedDate.slice(0, 10))}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {!readOnly && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleCopyDirectLink(s)}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#f2e8d2] flex items-center gap-1 cursor-pointer"
                          title="Copiar link direto de acesso sem senha"
                        >
                          <Link2 className="w-3.5 h-3.5 text-[#d9ac3c]" />
                          <span>Link Direto</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setResetTargetStudent(s)}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-[11px] hover:brightness-110 flex items-center gap-1 cursor-pointer shadow-sm"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Senha / WhatsApp</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {!readOnly && (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={currentDraft}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({ ...prev, [s.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleSaveNote(s);
                          }
                        }}
                        placeholder="Anotação/lembrete de senha ou observação de acesso (salvo no backup)..."
                        className="flex-1 bg-[#120a0a] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-3 py-1.5 text-xs text-[#f2e8d2] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={!isNoteDirty || savingNoteId === s.id}
                        onClick={() => void handleSaveNote(s)}
                        className={`min-h-[32px] px-3 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                          isNoteDirty
                            ? 'bg-[#d9ac3c] text-black hover:brightness-110'
                            : 'bg-[#211312] text-[#ab9a86] border border-[#3b1b18] opacity-60 cursor-default'
                        }`}
                      >
                        {savingNoteId === s.id ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Save className="w-3.5 h-3.5" />
                        )}
                        <span>{savingNoteId === s.id ? 'Salvando' : 'Salvar Nota'}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      <StudentPasswordResetModal
        student={resetTargetStudent}
        teamName={store.name}
        onClose={() => setResetTargetStudent(null)}
        onUpdateStore={(nextStore) => {
          onUpdateStore(nextStore);
          if (resetTargetStudent) {
            const fresh = nextStore.students.find((s) => s.id === resetTargetStudent.id);
            if (fresh) setResetTargetStudent(fresh);
          }
        }}
      />
    </div>
  );
};
