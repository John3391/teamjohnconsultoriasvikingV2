import React, { useState, useRef, useEffect } from 'react';
import { Menu, ChevronLeft, ChevronRight, Eye, Sword, LogOut, Bot, Bell, Check, X, UserPlus, MessageSquare, Calculator, RefreshCw, Utensils } from 'lucide-react';
import { UserSession, PendingStudent } from '../types';
import { appConfirm } from './AppDialogHost';

interface HeaderProps {
  title: string;
  session: UserSession | null;
  readOnlyMode: boolean;
  canNavigateBack: boolean;
  canNavigateForward: boolean;
  pendingStudents: PendingStudent[];
  unreadChatCount?: number;
  isSyncing?: boolean;
  onToggleSidebar: () => void;
  onNavigateBack: () => void;
  onNavigateForward: () => void;
  onToggleReadOnly: () => void;
  onLogout: () => void;
  onOpenAICoach: () => void;
  onOpenChat: () => void;
  onOpen1RMCalculator: () => void;
  onOpenMacroDiet?: () => void;
  onRefreshSync?: () => void;
  onAcceptPending: (id: string) => void;
  onRejectPending: (id: string) => void;
  onGoToPanel: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  title,
  session,
  readOnlyMode,
  canNavigateBack,
  canNavigateForward,
  pendingStudents,
  unreadChatCount = 0,
  isSyncing = false,
  onToggleSidebar,
  onNavigateBack,
  onNavigateForward,
  onToggleReadOnly,
  onLogout,
  onOpenAICoach,
  onOpenChat,
  onOpen1RMCalculator,
  onOpenMacroDiet,
  onRefreshSync,
  onAcceptPending,
  onRejectPending,
  onGoToPanel,
}) => {
  const isStudent = session?.r === 'a';
  const [showNotifications, setShowNotifications] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const pendingCount = pendingStudents.length;

  return (
    <header className="sticky top-0 z-20 flex items-center gap-2 md:gap-3 px-3 py-2.5 md:px-6 md:py-3 bg-[#0a0505]/90 backdrop-blur-md border-b border-[#3b1b18]">
      <button
        onClick={onToggleSidebar}
        className="flex items-center justify-center w-9 h-9 md:w-10 md:h-10 rounded-lg bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] transition-colors"
        title="Abrir / Fechar menu"
      >
        <Menu className="w-5 h-5 text-[#d9ac3c]" />
      </button>

      <button
        onClick={onNavigateBack}
        disabled={!canNavigateBack}
        className="flex items-center justify-center w-9 h-9 md:w-10 md:h-10 rounded-lg bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] disabled:opacity-30 disabled:cursor-not-allowed hover:enabled:border-[#d9ac3c] transition-colors"
        title="Voltar"
      >
        <ChevronLeft className="w-5 h-5" />
      </button>

      <button
        onClick={onNavigateForward}
        disabled={!canNavigateForward}
        className="flex items-center justify-center w-9 h-9 md:w-10 md:h-10 rounded-lg bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] disabled:opacity-30 disabled:cursor-not-allowed hover:enabled:border-[#d9ac3c] transition-colors"
        title="Avançar"
      >
        <ChevronRight className="w-5 h-5" />
      </button>

      <h1 className="flex-1 font-cinzel text-base md:text-xl font-bold text-[#d9ac3c] truncate ml-1">
        {title}
      </h1>

      {/* Notification Bell Dropdown (For Coach) */}
      {!isStudent && (
        <div className="relative" ref={popoverRef}>
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className={`relative flex items-center justify-center w-9 h-9 md:w-10 md:h-10 rounded-lg bg-[#211312] border transition-all ${
              pendingCount > 0
                ? 'border-[#c0261c] text-[#d9ac3c]'
                : 'border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#d9ac3c]'
            }`}
            title="Notificações de Cadastro"
          >
            <Bell className={`w-5 h-5 ${pendingCount > 0 ? 'animate-bounce text-[#d9ac3c]' : ''}`} />
            {pendingCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#c0261c] text-white font-bold text-[10px] flex items-center justify-center border border-[#d9ac3c] shadow-md animate-pulse">
                {pendingCount}
              </span>
            )}
          </button>

          {/* Dropdown Popover */}
          {showNotifications && (
            <div className="absolute right-0 mt-2 w-80 md:w-96 bg-[#150c0c] border border-[#d9ac3c] rounded-2xl shadow-2xl p-4 z-50 space-y-3 animate-fade-in">
              <div className="flex items-center justify-between pb-2 border-b border-[#3b1b18]">
                <h3 className="font-cinzel text-sm font-bold text-[#d9ac3c] flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-[#d9ac3c]" />
                  <span>Solicitações Pendentes</span>
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-[#c0261c] text-white font-bold text-xs">
                  {pendingCount}
                </span>
              </div>

              {pendingCount > 0 ? (
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1 no-scrollbar">
                  {pendingStudents.map((p) => (
                    <div
                      key={p.id}
                      className="p-3 rounded-xl bg-[#211312] border border-[#3b1b18] space-y-2"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full border border-[#d9ac3c] bg-[#150c0c] overflow-hidden flex items-center justify-center font-cinzel text-sm font-bold text-[#d9ac3c] flex-none">
                          {p.photo ? (
                            <img src={p.photo} alt={p.name} className="w-full h-full object-cover" />
                          ) : (
                            p.name[0] || '?'
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <strong className="text-xs text-[#f2e8d2] font-bold block truncate">
                            {p.name}
                          </strong>
                          <span className="text-[10px] text-[#ab9a86] block truncate">
                            {p.mod} · @{p.user}
                          </span>
                        </div>
                      </div>

                      <div className="flex gap-2 pt-1 border-t border-[#3b1b18]/60">
                        <button
                          onClick={() => {
                            onAcceptPending(p.id);
                          }}
                          className="flex-1 py-1.5 rounded-lg bg-[#d9ac3c] text-black font-bold text-xs flex items-center justify-center gap-1 hover:brightness-110"
                        >
                          <Check className="w-3.5 h-3.5" /> Aceitar
                        </button>
                        <button
                          onClick={() => {
                            onRejectPending(p.id);
                          }}
                          className="flex-1 py-1.5 rounded-lg bg-[#c0261c] text-white font-bold text-xs flex items-center justify-center gap-1 hover:bg-[#a01f17]"
                        >
                          <X className="w-3.5 h-3.5" /> Recusar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-6 text-center text-xs text-[#ab9a86] italic">
                  Nenhuma solicitação de aluno pendente no momento.
                </div>
              )}

              {pendingCount > 0 && (
                <button
                  onClick={() => {
                    setShowNotifications(false);
                    onGoToPanel();
                  }}
                  className="w-full py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#d9ac3c] hover:border-[#d9ac3c] text-xs font-bold transition-colors"
                >
                  Ver no Painel do Treinador →
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Sync / Atualizar Button */}
      {onRefreshSync && (
        <button
          type="button"
          onClick={onRefreshSync}
          disabled={isSyncing}
          className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] hover:text-[#d9ac3c] disabled:opacity-60 transition-colors text-xs md:text-sm font-semibold cursor-pointer"
          title="Atualizar dados e treinos do servidor"
          aria-label="Atualizar dados e treinos"
        >
          <RefreshCw className={`w-4 h-4 text-[#d9ac3c] ${isSyncing ? 'animate-spin' : ''}`} />
          <span className="hidden md:inline">{isSyncing ? 'Atualizando...' : 'Atualizar'}</span>
        </button>
      )}

      {/* Chat Quick Button */}
      <button
        onClick={onOpenChat}
        className={`relative flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg border transition-all text-xs md:text-sm font-semibold cursor-pointer ${
          unreadChatCount > 0
            ? 'bg-gradient-to-r from-[#4b130f] to-[#211312] border-[#c0261c] text-[#f2e8d2] shadow-[0_0_12px_rgba(192,38,28,0.45)] hover:border-[#d9ac3c]'
            : 'bg-[#211312] border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c]'
        }`}
        title={
          unreadChatCount > 0
            ? `${unreadChatCount} mensagem(ns) não lida(s) no chat`
            : isStudent
            ? 'Chat com o Treinador (mensagens e vídeos)'
            : 'Mensagens dos Alunos'
        }
      >
        <div className="relative flex items-center justify-center">
          <MessageSquare
            className={`w-4 h-4 md:w-4.5 md:h-4.5 ${
              unreadChatCount > 0 ? 'text-[#d9ac3c] animate-pulse' : 'text-[#d9ac3c]'
            }`}
          />
        </div>
        <span className="hidden sm:inline">Chat</span>
        {unreadChatCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-[#c0261c] text-white font-bold text-[10px] flex items-center justify-center border border-[#d9ac3c] shadow-md animate-pulse leading-none">
            {unreadChatCount > 99 ? '99+' : unreadChatCount}
          </span>
        )}
      </button>

      {/* Diet & Macros Quick Button */}
      {onOpenMacroDiet && (
        <button
          type="button"
          onClick={onOpenMacroDiet}
          className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg bg-[#211312] border border-[#34d399]/60 text-[#34d399] hover:border-[#34d399] hover:bg-[#34d399]/10 transition-all text-xs md:text-sm font-semibold shadow-md cursor-pointer whitespace-nowrap shrink-0"
          title="Dieta & Calculadora de Macros"
        >
          <Utensils className="w-4 h-4 text-[#34d399]" />
          <span className="hidden sm:inline">Dieta</span>
        </button>
      )}

      {/* 1RM Calculator Button */}
      <button
        type="button"
        onClick={onOpen1RMCalculator}
        className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg bg-[#211312] border border-[#d9ac3c] text-[#d9ac3c] hover:border-[#e8c056] hover:bg-[#d9ac3c]/15 transition-all text-xs md:text-sm font-semibold shadow-md cursor-pointer whitespace-nowrap shrink-0"
        title="Calculadoras de 1RM, RPE & Anilhas"
      >
        <Calculator className="w-4 h-4 text-[#d9ac3c]" />
        <span className="hidden sm:inline">Calc 1RM</span>
      </button>

      {/* AI Coach Button */}
      <button
        onClick={onOpenAICoach}
        className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-gradient-to-r from-[#5a0f0a] to-[#211312] border border-[#d9ac3c] text-[#f2e8d2] hover:border-[#e8c056] transition-all text-xs md:text-sm font-semibold shadow-md"
        title="Consultor Viking AI"
      >
        <Bot className="w-4 h-4 text-[#d9ac3c]" />
        <span className="hidden sm:inline">Mimir AI</span>
      </button>

      {/* Mode Switcher for Coach */}
      {!isStudent && (
        <button
          onClick={onToggleReadOnly}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#3b1b18] bg-[#211312] text-[#f2e8d2] hover:border-[#d9ac3c] transition-colors text-xs md:text-sm font-semibold"
        >
          {readOnlyMode ? (
            <>
              <Eye className="w-4 h-4 text-[#efe6d2]" />
              <span className="hidden sm:inline">Modo aluno</span>
            </>
          ) : (
            <>
              <Sword className="w-4 h-4 text-[#d9ac3c]" />
              <span className="hidden sm:inline">Modo treinador</span>
            </>
          )}
        </button>
      )}

      {/* Logout button */}
      <button
        onClick={async () => {
          if (await appConfirm('Deseja sair do aplicativo?', { title: 'Sair da Conta', confirmLabel: 'Sair', danger: true })) {
            onLogout();
          }
        }}
        className="flex items-center justify-center w-9 h-9 md:w-10 md:h-10 rounded-lg bg-[#211312] border border-[#c0261c] text-[#c0261c] hover:bg-[#c0261c] hover:text-white transition-colors"
        title="Sair do app"
      >
        <LogOut className="w-4 h-4" />
      </button>
    </header>
  );
};
