import React, { useEffect, useMemo, useState } from 'react';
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
  Eye,
  EyeOff,
  KeyRound,
  MessageSquare,
  Phone,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';

interface StudentPasswordResetModalProps {
  student: Student | null;
  teamName?: string;
  onClose: () => void;
  onUpdateStore: (store: TeamStore) => void;
}

export const StudentPasswordResetModal: React.FC<StudentPasswordResetModalProps> = ({
  student,
  teamName,
  onClose,
  onUpdateStore,
}) => {
  const [tempPassword, setTempPassword] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [requireChange, setRequireChange] = useState(true);
  const [showPassword, setShowPassword] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedPlainPassword, setSavedPlainPassword] = useState<string | null>(null);
  const [copiedMessage, setCopiedMessage] = useState(false);

  useEffect(() => {
    if (!student) return;
    setTempPassword(generateTemporaryPassword(6));
    setPhoneInput(student.phone || '');
    setRequireChange(true);
    setShowPassword(true);
    setSaving(false);
    setSavedPlainPassword(null);
    setCopiedMessage(false);
  }, [student?.id]);

  const appUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return window.location.origin;
  }, []);

  if (!student) return null;

  const activePassword = savedPlainPassword ?? tempPassword.trim();
  const whatsappText = buildStudentTempPasswordWhatsAppText({
    studentName: student.name,
    username: student.user,
    tempPassword: activePassword,
    appUrl,
    teamName,
    requirePasswordChange: requireChange,
  });
  const whatsappUrl = buildStudentTempPasswordWhatsAppUrl({
    studentName: student.name,
    username: student.user,
    tempPassword: activePassword,
    appUrl,
    phone: phoneInput,
    teamName,
    requirePasswordChange: requireChange,
  });

  const handleSaveTempPassword = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanPass = tempPassword.trim();
    if (cleanPass.length < 4) {
      appToast('A senha temporária deve ter pelo menos 4 caracteres.', 'error');
      return;
    }

    setSaving(true);
    try {
      const cleanPhone = phoneInput.trim();
      const nowIso = new Date().toISOString();
      const updated = updateStudentInStore(
        student.id,
        (s) => {
          s.ph = hashPassword(cleanPass);
          s.mustChangePassword = requireChange;
          s.passwordUpdatedAt = nowIso;
          if (requireChange) {
            s.tempPasswordUpdatedAt = nowIso;
            s.tempPasswordPreview = cleanPass;
          } else {
            delete s.tempPasswordUpdatedAt;
            delete s.tempPasswordPreview;
          }
          if (cleanPhone) {
            s.phone = cleanPhone;
          } else {
            delete s.phone;
          }
        },
        { immediate: true, force: true }
      );
      if (updated) {
        onUpdateStore(updated);
      }
      const synced = await flushPendingStoreSync();
      setSavedPlainPassword(cleanPass);
      appToast(
        synced
          ? requireChange
            ? `Senha temporária salva e sincronizada para ${student.name}. Ao entrar, o app pedirá para criar uma nova senha.`
            : `Nova senha salva e sincronizada para ${student.name}!`
          : `Senha salva localmente para ${student.name}; sincronização automática pendente.`,
        synced ? 'success' : 'info'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(whatsappText);
      setCopiedMessage(true);
      appToast('Mensagem com usuário e senha temporária copiada!', 'success');
      window.setTimeout(() => setCopiedMessage(false), 2500);
    } catch {
      appToast('Não foi possível copiar automaticamente. Selecione o texto abaixo.', 'info');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-md max-h-[92dvh] overflow-y-auto p-5 sm:p-6 space-y-4 shadow-[0_0_50px_rgba(217,172,60,0.2)]">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#3b1b18]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40 shrink-0">
              <KeyRound className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c] truncate">
                Senha & Recuperação
              </h2>
              <p className="text-xs text-[#ab9a86] truncate">
                {student.name} · <span className="text-[#f2e8d2] font-semibold">@{student.user}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
            aria-label="Fechar janela de recuperação de senha"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!savedPlainPassword ? (
          <form onSubmit={(e) => void handleSaveTempPassword(e)} className="space-y-4">
            <div className="p-3 rounded-xl bg-[#211312] border border-[#3b1b18] text-xs text-[#ab9a86] leading-relaxed">
              Defina uma <strong className="text-[#f2e8d2]">senha temporária</strong> para o aluno acessar o aplicativo caso tenha esquecido a anterior. Depois de salvar, você pode enviar direto pelo WhatsApp.
            </div>

            <div>
              <label className="block text-xs text-[#d9ac3c] mb-1.5 font-semibold">
                Senha Temporária (mín. 4 caracteres)
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={tempPassword}
                    onChange={(e) => setTempPassword(e.target.value)}
                    placeholder="Ex: K7M4P9"
                    className="w-full bg-[#211312] border border-[#d9ac3c]/50 focus:border-[#d9ac3c] rounded-xl pl-3.5 pr-10 py-2.5 text-sm font-mono font-bold tracking-wider text-[#f2e8d2] focus:outline-none"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer p-1"
                    title={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setTempPassword(generateTemporaryPassword(6))}
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#d9ac3c] flex items-center gap-1.5 cursor-pointer shrink-0"
                  title="Gerar outra senha automática"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Gerar</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#ab9a86] mb-1 font-medium flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-[#d9ac3c]" />
                <span>WhatsApp do Aluno (opcional)</span>
              </label>
              <input
                type="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="Ex: (11) 99999-9999 — vazio para escolher no WhatsApp"
                className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2.5 text-xs text-[#f2e8d2] focus:outline-none"
              />
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#180e0d] border border-[#3b1b18] cursor-pointer select-none">
              <span
                className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center transition-colors shrink-0 ${
                  requireChange
                    ? 'bg-[#d9ac3c] border-[#d9ac3c] text-black'
                    : 'bg-[#211312] border-[#5c3631] text-transparent'
                }`}
              >
                <Check className="w-3.5 h-3.5 stroke-[3]" />
              </span>
              <input
                type="checkbox"
                checked={requireChange}
                onChange={(e) => setRequireChange(e.target.checked)}
                className="sr-only"
              />
              <div className="space-y-0.5">
                <span className="text-xs font-semibold text-[#f2e8d2] block">
                  Direcionar aluno para criar nova senha ao entrar
                </span>
                <span className="text-[11px] text-[#ab9a86] block leading-relaxed">
                  Quando o aluno logar com esta senha temporária, o app pedirá automaticamente que ele defina sua nova senha pessoal.
                </span>
              </div>
            </label>

            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs sm:text-sm hover:brightness-110 disabled:opacity-60 cursor-pointer flex items-center justify-center gap-1.5 shadow-md"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{saving ? 'Salvando...' : 'Salvar Senha e Preparar Envio'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 min-h-[44px] py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold text-xs sm:text-sm cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4 animate-fade-in">
            <div className="p-3.5 rounded-xl bg-[#121c15] border border-emerald-500/50 space-y-2">
              <div className="flex items-center gap-2 text-emerald-300 text-xs font-bold">
                <Check className="w-4 h-4 shrink-0" />
                <span>Senha salva e sincronizada para @{student.user}!</span>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="p-2 rounded-lg bg-[#0d140f] border border-emerald-500/30">
                  <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] block">
                    Usuário
                  </span>
                  <strong className="text-xs font-mono text-[#f2e8d2]">{student.user}</strong>
                </div>
                <div className="p-2 rounded-lg bg-[#0d140f] border border-emerald-500/30">
                  <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] block">
                    Senha Temporária
                  </span>
                  <strong className="text-xs font-mono text-[#d9ac3c] tracking-wider">
                    {savedPlainPassword}
                  </strong>
                </div>
              </div>
              {requireChange && (
                <p className="text-[11px] text-emerald-200/85">
                  Assim que o aluno entrar com essa senha, o app solicitará a criação de uma nova senha pessoal.
                </p>
              )}
            </div>

            <div className="p-3 rounded-xl bg-[#180e0d] border border-[#3b1b18] space-y-2">
              <span className="text-[10px] uppercase tracking-wider font-bold text-[#ab9a86] block">
                Prévia da mensagem para enviar
              </span>
              <pre className="text-[11px] text-[#f2e8d2] whitespace-pre-wrap font-sans leading-relaxed bg-[#100909] p-2.5 rounded-lg border border-[#3b1b18]/70">
                {whatsappText}
              </pre>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-[#132c1d] border border-emerald-500/70 hover:bg-emerald-600/25 text-emerald-200 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors shadow-md"
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span>Enviar via WhatsApp</span>
              </a>

              <button
                type="button"
                onClick={() => void handleCopyMessage()}
                className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 hover:bg-[#d9ac3c] hover:text-black text-[#d9ac3c] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                {copiedMessage ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedMessage ? 'Copiada!' : 'Copiar'}</span>
              </button>
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => setSavedPlainPassword(null)}
                className="text-xs text-[#ab9a86] hover:text-[#d9ac3c] cursor-pointer underline"
              >
                Ajustar senha novamente
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-xs font-semibold text-[#f2e8d2] hover:border-[#d9ac3c] cursor-pointer"
              >
                Concluir
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
