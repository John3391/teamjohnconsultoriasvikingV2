import React from 'react';
import {
  Home,
  LayoutDashboard,
  Users,
  CalendarRange,
  TrendingUp,
  Dumbbell,
  DollarSign,
  Shield,
  User,
  LogOut,
  X,
  MessageSquare,
  Utensils,
  FileSpreadsheet,
  ClipboardList,
} from 'lucide-react';
import { UserSession } from '../types';
import { appConfirm } from './AppDialogHost';

export type ViewType =
  | 'inicio'
  | 'painel'
  | 'alunos'
  | 'per'
  | 'dieta'
  | 'evol'
  | 'lib'
  | 'chat'
  | 'fin'
  | 'sheets'
  | 'forms'
  | 'marca'
  | 'perfil';

export interface NavItemConfig {
  id: ViewType;
  rune: string;
  label: string;
  icon: React.ReactNode;
}

interface SidebarProps {
  currentView: ViewType;
  session: UserSession | null;
  teamName: string;
  logoUrl: string | null;
  pendingCount: number;
  unreadChatCount?: number;
  collapsed: boolean;
  isOpenMobile: boolean;
  onNavigate: (view: ViewType) => void;
  onPreloadView?: (view: ViewType) => void;
  onCloseMobile: () => void;
  onLogout: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentView,
  session,
  teamName,
  logoUrl,
  pendingCount,
  unreadChatCount = 0,
  collapsed,
  isOpenMobile,
  onNavigate,
  onPreloadView,
  onCloseMobile,
  onLogout,
}) => {
  const isStudent = session?.r === 'a';

  const COACH_NAV: NavItemConfig[] = [
    { id: 'painel', rune: 'ᚠ', label: 'Painel', icon: <LayoutDashboard className="w-5 h-5 text-[#d9ac3c]" /> },
    { id: 'alunos', rune: 'ᛉ', label: 'Alunos', icon: <Users className="w-5 h-5 text-[#d9ac3c]" /> },
    { id: 'per', rune: 'ᛏ', label: 'Periodização', icon: <CalendarRange className="w-5 h-5 text-[#d9ac3c]" /> },
    { id: 'dieta', rune: 'ᛖ', label: 'Prescrever Dieta', icon: <Utensils className="w-5 h-5 text-[#34d399]" /> },
    { id: 'evol', rune: 'ᛊ', label: 'Evolução', icon: <TrendingUp className="w-5 h-5 text-[#d9ac3c]" /> },
    { id: 'perfil', rune: 'ᚱ', label: 'Perfil & Anamnese', icon: <User className="w-5 h-5 text-[#d9ac3c]" /> },
    { id: 'lib', rune: 'ᚹ', label: 'Biblioteca', icon: <Dumbbell className="w-5 h-5 text-[#d9ac3c]" /> },
    { id: 'chat', rune: 'ᚲ', label: 'Chat Alunos', icon: <MessageSquare className="w-5 h-5 text-[#d9ac3c]" /> },
    { id: 'fin', rune: 'ᛈ', label: 'Financeiro', icon: <DollarSign className="w-5 h-5 text-[#d9ac3c]" /> },
    { id: 'sheets', rune: 'ᛜ', label: 'Google Sheets', icon: <FileSpreadsheet className="w-5 h-5 text-[#34d399]" /> },
    { id: 'forms', rune: 'ᛡ', label: 'Google Forms', icon: <ClipboardList className="w-5 h-5 text-[#38bdf8]" /> },
    { id: 'marca', rune: 'ᛟ', label: 'Marca', icon: <Shield className="w-5 h-5 text-[#d9ac3c]" /> },
  ];

  const STUDENT_NAV: NavItemConfig[] = [
    { id: 'inicio', rune: 'ᚠ', label: 'Início', icon: <Home className="w-5 h-5 text-[#d9ac3c]" /> },
    { id: 'per', rune: 'ᛏ', label: 'Meus treinos', icon: <CalendarRange className="w-5 h-5 text-[#d9ac3c]" /> },
    { id: 'evol', rune: 'ᛊ', label: 'Evolução', icon: <TrendingUp className="w-5 h-5 text-[#d9ac3c]" /> },
    { id: 'chat', rune: 'ᚲ', label: 'Chat Treinador', icon: <MessageSquare className="w-5 h-5 text-[#d9ac3c]" /> },
    { id: 'perfil', rune: 'ᚱ', label: 'Perfil', icon: <User className="w-5 h-5 text-[#d9ac3c]" /> },
  ];

  const navItems = isStudent ? STUDENT_NAV : COACH_NAV;

  return (
    <>
      {/* Mobile backdrop */}
      {isOpenMobile && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 bg-black/75 backdrop-blur-xs z-30 md:hidden"
        />
      )}

      <aside
        className={`fixed top-0 left-0 bottom-0 z-40 flex flex-col bg-gradient-to-b from-[#2a0907] to-[#0a0505] border-r border-[#d9ac3c] p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] transition-all duration-300 ${
          collapsed ? 'w-20' : 'w-68'
        } ${
          isOpenMobile
            ? 'translate-x-0 shadow-2xl w-72'
            : '-translate-x-full md:translate-x-0'
        }`}
      >
        {/* Mobile close button */}
        <div className="flex md:hidden justify-end mb-2">
          <button
            type="button"
            onClick={onCloseMobile}
            className="w-10 h-10 rounded-xl flex items-center justify-center text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
            aria-label="Fechar menu lateral"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Brand header */}
        <div className="flex items-center gap-3 pb-4 mb-4 border-b border-[#3b1b18] overflow-hidden">
          <div className="w-12 h-12 flex-none rounded-full border-2 border-[#d9ac3c] bg-[#211312] overflow-hidden flex items-center justify-center shadow-md">
            {logoUrl ? (
              <img src={logoUrl} alt="Logo" className="w-full h-full object-cover" />
            ) : (
              <img
                src="/assets/aistudio/WhatsApp_Image_2026-09-10_at_00.05.22_ac8a69a4.jpeg"
                alt={teamName || 'Team John Logo'}
                className="w-full h-full object-contain bg-white p-0.5"
              />
            )}
          </div>

          {(!collapsed || isOpenMobile) && (
            <div className="min-w-0">
              <b className="font-cinzel text-[#d9ac3c] text-sm md:text-base leading-tight block truncate uppercase">
                {teamName}
              </b>
              <small className="block text-[#ab9a86] text-[10px] tracking-wider uppercase">
                {isStudent ? 'Portal do Atleta' : 'Painel Técnico'}
              </small>
            </div>
          )}
        </div>

        {/* Nav Items */}
        <nav className="flex-1 space-y-1.5 overflow-y-auto no-scrollbar">
          {navItems.map((item) => {
            const isActive = currentView === item.id;
            const isChatItem = item.id === 'chat';
            const badgeCount =
              item.id === 'painel'
                ? pendingCount
                : isChatItem
                ? unreadChatCount
                : 0;
            const hasBadge = badgeCount > 0;
            const badgeLabel = badgeCount > 99 ? '99+' : String(badgeCount);

            return (
              <button
                key={item.id}
                type="button"
                onPointerDown={() => onPreloadView?.(item.id)}
                onMouseEnter={() => onPreloadView?.(item.id)}
                onClick={() => {
                  onNavigate(item.id);
                  onCloseMobile();
                }}
                title={
                  hasBadge && isChatItem
                    ? `${item.label} (${badgeCount} não lida${badgeCount > 1 ? 's' : ''})`
                    : item.label
                }
                className={`relative w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-sm font-medium transition-all cursor-pointer ${
                  isActive
                    ? 'bg-gradient-to-r from-[#4f120e] via-[#2b100d] to-transparent text-[#f2e8d2] ring-1 ring-[#d9ac3c]/50 shadow-inner'
                    : hasBadge && isChatItem
                    ? 'bg-gradient-to-r from-[#45110e]/90 to-[#1c0c0b] text-[#f2e8d2] border border-[#c0261c]/80 shadow-[0_0_12px_rgba(192,38,28,0.25)] hover:border-[#d9ac3c]'
                    : 'text-[#ab9a86] hover:bg-[#211312] hover:text-[#f2e8d2]'
                }`}
              >
                <div className="relative w-6 h-6 flex-none flex items-center justify-center">
                  {item.icon}

                  {/* Collapsed sidebar counter badge on icon */}
                  {hasBadge && collapsed && !isOpenMobile && (
                    <span className="absolute -top-2 -right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-[#c0261c] text-white text-[10px] font-bold flex items-center justify-center border border-[#d9ac3c] shadow-md leading-none">
                      {badgeLabel}
                    </span>
                  )}
                </div>

                {(!collapsed || isOpenMobile) && (
                  <span className="flex-1 truncate flex items-center justify-between gap-2">
                    <span className="truncate">{item.label}</span>
                    {hasBadge && (
                      <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-[#c0261c] text-white border border-[#d9ac3c]/80 shadow-sm leading-tight">
                        {badgeLabel}
                      </span>
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Footer Logout */}
        <div className="pt-4 border-t border-[#3b1b18]">
          <button
            type="button"
            onClick={async () => {
              if (await appConfirm('Deseja sair do aplicativo?', { title: 'Sair da Conta', confirmLabel: 'Sair', danger: true })) {
                onLogout();
              }
            }}
            className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-[#ab9a86] hover:text-[#c0261c] hover:bg-[#211312] transition-colors text-sm font-medium cursor-pointer"
          >
            <LogOut className="w-5 h-5 text-[#c0261c] shrink-0" />
            {(!collapsed || isOpenMobile) && <span>Sair</span>}
          </button>
        </div>
      </aside>
    </>
  );
};
