import React, { useMemo, useState } from 'react';
import { Student, TeamStore } from '../types';
import {
  buildStudentTempPasswordWhatsAppText,
  buildStudentTempPasswordWhatsAppUrl,
  generateTemporaryPassword,
  hashPassword,
} from '../utils/calc';
import { flushPendingStoreSync, updateStudentInStore } from '../utils/storage';
import { appToast } from './AppDialogHost';
import {
  Check,
  Copy,
  KeyRound,
  MessageSquare,
  RefreshCw,
  Save,
  Search,
} from 'lucide-react';

interface StudentInviteTableSectionProps {
  store: TeamStore;
  onUpdateStore?: (newStore: TeamStore) => void;
}

export const StudentInviteTableSection: React.FC<StudentInviteTableSectionProps> = ({
  store,
  onUpdateStore,
}) => {
  const [search, setSearch] = useState('');
  const [requirePasswordChange, setRequirePasswordChange] = useState(true);
  const [draftPasswords, setDraftPasswords] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const defaultPassHash = useMemo(() => hashPassword('1234'), []);

  const appUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return window.location.origin;
  }, []);

  const getInitialFieldValue = (s: Student): string => {
    if (draftPasswords[s.id] !== undefined) return draftPasswords[s.id];
    if (s.mustChangePassword && s.tempPasswordPreview) return s.tempPasswordPreview;
    if (s.ph === defaultPassHash) return '1234';
    return '';
  };

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = [...store.students].sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR')
    );
    if (!q) return sorted;
    return sorted.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.user.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q)
    );
  }, [store.students, search]);

  const persistPasswordForStudent = (
    student: Student,
    plainPassword: string,
    notifySuccess: boolean
  ): boolean => {
    const cleanPass = plainPassword.trim();
    if (cleanPass.length < 4) {
      appToast(
        `Digite uma senha com pelo menos 4 caracteres para ${student.name}.`,
        'error'
      );
      return false;
    }

    const nextHash = hashPassword(cleanPass);
    const alreadySynced =
      student.ph === nextHash &&
      Boolean(student.mustChangePassword) === requirePasswordChange &&
      (!requirePasswordChange || student.tempPasswordPreview === cleanPass);

    if (alreadySynced) {
      if (notifySuccess) {
        appToast(`A senha de ${student.name} já está salva e atualizada.`, 'info');
      }
      return true;
    }

    const nowIso = new Date().toISOString();
    const updated = updateStudentInStore(
      student.id,
      (s) => {
        s.ph = nextHash;
        s.mustChangePassword = requirePasswordChange;
        s.passwordUpdatedAt = nowIso;
        if (requirePasswordChange) {
          s.tempPasswordUpdatedAt = nowIso;
          s.tempPasswordPreview = cleanPass;
        } else {
          delete s.tempPasswordUpdatedAt;
          delete s.tempPasswordPreview;
        }
      },
      { immediate: true, force: true }
    );

    if (updated && onUpdateStore) {
      onUpdateStore(updated);
    }

    setSavingId(student.id);
    void flushPendingStoreSync().finally(() => {
      setSavingId((curr) => (curr === student.id ? null : curr));
    });

    if (notifySuccess) {
      appToast(
        requirePasswordChange
          ? `Senha temporária "${cleanPass}" salva para ${student.name}.`
          : `Senha inicial salva para ${student.name}.`,
        'success'
      );
    }
    return true;
  };

  const handleCopyInvite = async (student: Student, rawPassword: string) => {
    let cleanPass = rawPassword.trim();
    if (cleanPass.length < 4) {
      cleanPass = generateTemporaryPassword(6);
      setDraftPasswords((prev) => ({ ...prev, [student.id]: cleanPass }));
    }
    if (!persistPasswordForStudent(student, cleanPass, false)) return;

    const text = buildStudentTempPasswordWhatsAppText({
      studentName: student.name,
      username: student.user,
      tempPassword: cleanPass,
      appUrl,
      teamName: store.name,
      requirePasswordChange,
    });

    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(student.id);
      appToast(`Convite de ${student.name} salvo e copiado!`, 'success');
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === student.id ? null : curr));
      }, 2200);
    } catch {
      appToast('Senha salva! Não foi possível copiar automaticamente.', 'info');
    }
  };

  return (
    <section className="card-viking p-4 sm:p-5 border-[#d9ac3c]/50 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-[#3b1b18]">
        <div className="flex items-start gap-2.5">
          <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40 shrink-0 mt-0.5">
            <KeyRound className="w-5 h-5" />
          </span>
          <div>
            <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
              Tabela Consolidada de Acessos &amp; Convites WhatsApp
            </h3>
            <p className="text-xs text-[#ab9a86]">
              Edite a senha inicial ou temporária de qualquer aluno e dispare o convite direto no WhatsApp.
            </p>
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-[#f2e8d2] cursor-pointer select-none bg-[#150c0c] border border-[#3b1b18] rounded-xl px-3 py-2 shrink-0">
          <span
            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
              requirePasswordChange
                ? 'bg-[#d9ac3c] border-[#d9ac3c] text-black'
                : 'bg-[#211312] border-[#5c3631] text-transparent'
            }`}
          >
            <Check className="w-3 h-3 stroke-[3]" />
          </span>
          <input
            type="checkbox"
            checked={requirePasswordChange}
            onChange={(e) => setRequirePasswordChange(e.target.checked)}
            className="sr-only"
          />
          <span>Exigir criação de nova senha ao entrar</span>
        </label>
      </div>

      {/* Search bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#ab9a86] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar por nome, @usuário, ID ou WhatsApp..."
            className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl pl-9 pr-3 py-2 text-xs text-[#f2e8d2] focus:outline-none"
          />
        </div>
        <span className="text-xs text-[#ab9a86] tabular-nums">
          {filteredStudents.length} de {store.students.length} aluno(s)
        </span>
      </div>

      {/* Consolidated Table */}
      <div className="overflow-x-auto rounded-xl border border-[#3b1b18] bg-[#120909]">
        <table className="w-full text-left border-collapse min-w-[740px]">
          <thead>
            <tr className="border-b border-[#3b1b18] bg-[#1a0f0e] text-[11px] uppercase tracking-wider text-[#ab9a86]">
              <th className="py-3 px-3.5 font-semibold">Aluno</th>
              <th className="py-3 px-3.5 font-semibold">Usuário / ID</th>
              <th className="py-3 px-3.5 font-semibold">Senha Inicial / Temporária</th>
              <th className="py-3 px-3.5 font-semibold text-right">Convite WhatsApp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#3b1b18]/70 text-xs">
            {filteredStudents.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-8 px-4 text-center text-[#ab9a86]">
                  Nenhum aluno encontrado para a busca informada.
                </td>
              </tr>
            ) : (
              filteredStudents.map((s) => {
                const fieldValue = getInitialFieldValue(s);
                const cleanPass = fieldValue.trim();
                const isDefault = s.ph === defaultPassHash && !s.mustChangePassword;
                const isTempActive = Boolean(s.mustChangePassword);
                const isDirty =
                  draftPasswords[s.id] !== undefined &&
                  cleanPass.length >= 4 &&
                  (s.ph !== hashPassword(cleanPass) ||
                    Boolean(s.mustChangePassword) !== requirePasswordChange);

                const whatsappUrl =
                  cleanPass.length >= 4
                    ? buildStudentTempPasswordWhatsAppUrl({
                        studentName: s.name,
                        username: s.user,
                        tempPassword: cleanPass,
                        appUrl,
                        phone: s.phone,
                        teamName: store.name,
                        requirePasswordChange,
                      })
                    : '#';

                return (
                  <tr
                    key={s.id}
                    className="hover:bg-[#1a0f0e]/80 transition-colors align-middle"
                  >
                    {/* Nome */}
                    <td className="py-3 px-3.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full border border-[#d9ac3c]/60 bg-[#211312] overflow-hidden flex items-center justify-center font-cinzel text-xs font-bold text-[#d9ac3c] shrink-0">
                          {s.photo ? (
                            <img
                              src={s.photo}
                              alt={s.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            s.name[0] || '?'
                          )}
                        </div>
                        <div className="min-w-0">
                          <strong className="text-sm font-bold text-[#f2e8d2] block truncate">
                            {s.name}
                          </strong>
                          <span className="text-[11px] text-[#ab9a86] block truncate">
                            {s.mod}
                            {s.phone ? ` · ${s.phone}` : ''}
                          </span>
                        </div>
                      </div>
                    </td>

                    {/* Usuário / ID */}
                    <td className="py-3 px-3.5">
                      <div className="space-y-0.5">
                        <span className="font-mono font-semibold text-[#d9ac3c] block">
                          @{s.user}
                        </span>
                        <span className="font-mono text-[11px] text-[#ab9a86] block">
                          ID: {s.id}
                        </span>
                      </div>
                    </td>

                    {/* Senha editável */}
                    <td className="py-3 px-3.5">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={fieldValue}
                            onChange={(e) =>
                              setDraftPasswords((prev) => ({
                                ...prev,
                                [s.id]: e.target.value,
                              }))
                            }
                            placeholder={
                              isTempActive
                                ? 'Senha temp. ativa'
                                : 'Definir senha (mín. 4)'
                            }
                            aria-label={`Senha inicial ou temporária de ${s.name}`}
                            className="w-36 sm:w-40 bg-[#1d100f] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-xs font-mono text-[#f2e8d2] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const generated = generateTemporaryPassword(6);
                              setDraftPasswords((prev) => ({
                                ...prev,
                                [s.id]: generated,
                              }));
                            }}
                            className="min-h-[32px] px-2 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#d9ac3c] flex items-center gap-1 cursor-pointer shrink-0"
                            title="Gerar senha temporária aleatória"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Gerar</span>
                          </button>
                          <button
                            type="button"
                            disabled={cleanPass.length < 4 || savingId === s.id}
                            onClick={() =>
                              persistPasswordForStudent(s, fieldValue, true)
                            }
                            className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0 transition-colors ${
                              isDirty
                                ? 'bg-[#d9ac3c] text-black hover:brightness-110'
                                : 'bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:border-[#d9ac3c] hover:text-[#f2e8d2]'
                            } disabled:opacity-45 disabled:cursor-not-allowed`}
                            title="Salvar senha no sistema"
                          >
                            <Save className="w-3 h-3" />
                            <span>Salvar</span>
                          </button>
                        </div>
                        <span className="text-[11px] text-[#ab9a86] block">
                          {isTempActive
                            ? 'Status: Temporária aguardando troca'
                            : isDefault
                            ? 'Status: Senha padrão (1234)'
                            : 'Status: Senha pessoal definida'}
                        </span>
                      </div>
                    </td>

                    {/* Disparo WhatsApp */}
                    <td className="py-3 px-3.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <a
                          href={whatsappUrl}
                          target={cleanPass.length >= 4 ? '_blank' : undefined}
                          rel={cleanPass.length >= 4 ? 'noopener noreferrer' : undefined}
                          onClick={(e) => {
                            if (cleanPass.length < 4) {
                              e.preventDefault();
                              appToast(
                                `Informe ou gere uma senha (mín. 4 caracteres) para ${s.name} antes de enviar no WhatsApp.`,
                                'error'
                              );
                              return;
                            }
                            persistPasswordForStudent(s, fieldValue, false);
                            appToast(
                              `Senha de ${s.name} salva e link do WhatsApp aberto!`,
                              'success'
                            );
                          }}
                          className={`min-h-[36px] px-3 py-1.5 rounded-lg font-bold text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                            cleanPass.length >= 4
                              ? 'bg-[#132c1d] border border-emerald-500/70 hover:bg-emerald-600/30 text-emerald-200 cursor-pointer'
                              : 'bg-[#211312] border border-[#3b1b18] text-[#ab9a86] opacity-75 cursor-pointer'
                          }`}
                        >
                          <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                          <span>Enviar WhatsApp</span>
                        </a>

                        <button
                          type="button"
                          onClick={() => void handleCopyInvite(s, fieldValue)}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#d9ac3c] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                          title="Salvar senha e copiar mensagem de convite"
                          aria-label={`Copiar convite de ${s.name}`}
                        >
                          {copiedId === s.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
