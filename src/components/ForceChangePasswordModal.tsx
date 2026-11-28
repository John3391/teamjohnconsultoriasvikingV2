import React, { useState } from 'react';
import { Student, TeamStore } from '../types';
import { hashPassword } from '../utils/calc';
import {
  flushPendingStoreSync,
  loadSession,
  saveStudentAccountLogin,
  updateStudentInStore,
} from '../utils/storage';
import { appToast } from './AppDialogHost';
import { Check, Eye, EyeOff, KeyRound, Lock, LogOut, ShieldCheck } from 'lucide-react';

interface ForceChangePasswordModalProps {
  student: Student;
  teamName?: string;
  onCompleted: (updatedStore: TeamStore) => void;
  onLogout: () => void;
}

export const ForceChangePasswordModal: React.FC<ForceChangePasswordModalProps> = ({
  student,
  teamName,
  onCompleted,
  onLogout,
}) => {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setErrorMsg('');

    const cleanNew = newPassword.trim();
    const cleanConfirm = confirmPassword.trim();

    if (cleanNew.length < 4) {
      setErrorMsg('A nova senha deve ter pelo menos 4 caracteres.');
      return;
    }

    if (cleanNew !== cleanConfirm) {
      setErrorMsg('As duas senhas digitadas não conferem.');
      return;
    }

    const nextHash = hashPassword(cleanNew);
    if (nextHash === student.ph) {
      setErrorMsg('Escolha uma senha diferente da senha temporária enviada pelo treinador.');
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const updatedStore = updateStudentInStore(
        student.id,
        (s) => {
          s.ph = nextHash;
          s.mustChangePassword = false;
          s.passwordUpdatedAt = nowIso;
          delete s.tempPasswordUpdatedAt;
          delete s.tempPasswordPreview;
        },
        { immediate: true }
      );
      const updatedStudent = updatedStore.students.find((s) => s.id === student.id);
      if (updatedStudent && loadSession()?.id === student.id) {
        saveStudentAccountLogin(updatedStudent);
      }
      onCompleted(updatedStore);
      await flushPendingStoreSync();
      appToast('Nova senha salva com sucesso! Bom treino!', 'success');
    } catch {
      setErrorMsg('Não foi possível salvar a nova senha agora. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto px-4 py-6 flex items-center justify-center bg-[#080505]/95 backdrop-blur-sm">
      <div className="w-full max-w-md bg-gradient-to-b from-[#250f0d] to-[#0d0707] border border-[#d9ac3c] rounded-2xl p-6 sm:p-7 shadow-[0_0_70px_rgba(217,172,60,0.28)] space-y-5 animate-fade-in">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-14 h-14 rounded-full border-2 border-[#d9ac3c] bg-[#211312] flex items-center justify-center shadow-md">
            <KeyRound className="w-7 h-7 text-[#d9ac3c]" />
          </div>
          <span className="text-[11px] uppercase tracking-wider font-bold text-[#d9ac3c]">
            {teamName || 'Team John Consultorias'}
          </span>
          <h2 className="font-cinzel text-xl font-bold text-[#f2e8d2]">
            Crie sua Nova Senha
          </h2>
          <p className="text-xs text-[#ab9a86] leading-relaxed">
            Olá, <strong className="text-[#f2e8d2]">{student.name}</strong> (@{student.user}). Você entrou com uma senha temporária enviada pelo treinador. Defina agora uma nova senha pessoal para seus próximos acessos.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label
              htmlFor="force-new-password"
              className="block text-xs text-[#d9ac3c] mb-1.5 font-semibold"
            >
              Nova senha pessoal (mín. 4 caracteres)
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#ab9a86] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="force-new-password"
                type={showNew ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Digite sua nova senha"
                autoComplete="new-password"
                autoFocus
                className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl pl-10 pr-10 py-2.5 text-base sm:text-sm text-[#f2e8d2] focus:outline-none"
                required
              />
              <button
                type="button"
                onClick={() => setShowNew((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer p-1"
                tabIndex={-1}
              >
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="force-confirm-password"
              className="block text-xs text-[#ab9a86] mb-1.5 font-medium"
            >
              Confirmar nova senha
            </label>
            <div className="relative">
              <ShieldCheck className="w-4 h-4 text-[#ab9a86] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="force-confirm-password"
                type={showConfirm ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repita a nova senha"
                autoComplete="new-password"
                className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl pl-10 pr-10 py-2.5 text-base sm:text-sm text-[#f2e8d2] focus:outline-none"
                required
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer p-1"
                tabIndex={-1}
              >
                {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-[#2a1210] border border-[#c0261c] text-[#f87171] text-xs font-semibold text-center">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[48px] py-3 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 disabled:opacity-60 transition-all shadow-md cursor-pointer flex items-center justify-center gap-2"
          >
            <Check className="w-4 h-4 stroke-[2.5]" />
            <span>{saving ? 'Salvando nova senha...' : 'Salvar Nova Senha e Acessar'}</span>
          </button>
        </form>

        <div className="pt-2 border-t border-[#3b1b18]/70 flex justify-center">
          <button
            type="button"
            onClick={onLogout}
            className="text-xs text-[#ab9a86] hover:text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer py-1"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Voltar para a tela de login</span>
          </button>
        </div>
      </div>
    </div>
  );
};
