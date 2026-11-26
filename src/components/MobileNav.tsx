import React from 'react';
import {
  Home,
  LayoutDashboard,
  Users,
  CalendarRange,
  MessageSquare,
  TrendingUp,
  User,
  DollarSign,
} from 'lucide-react';
import { ViewType } from './Sidebar';
import { UserSession } from '../types';

interface MobileNavProps {
  currentView: ViewType;
  session: UserSession | null;
  unreadChatCount?: number;
  onNavigate: (view: ViewType) => void;
  onPreloadView?: (view: ViewType) => void;
}

export const MobileNav: React.FC<MobileNavProps> = ({
  currentView,
  session,
  unreadChatCount = 0,
  onNavigate,
  onPreloadView,
}) => {
  const isStudent = session?.r === 'a';

  const items: { id: ViewType; label: string; Icon: React.ComponentType<{ className?: string }> }[] =
    isStudent
      ? [
          { id: 'inicio', label: 'Início', Icon: Home },
          { id: 'per', label: 'Treinos', Icon: CalendarRange },
          { id: 'chat', label: 'Chat', Icon: MessageSquare },
          { id: 'evol', label: 'Evolução', Icon: TrendingUp },
          { id: 'perfil', label: 'Perfil', Icon: User },
        ]
      : [
          { id: 'painel', label: 'Painel', Icon: LayoutDashboard },
          { id: 'alunos', label: 'Alunos', Icon: Users },
          { id: 'per', label: 'Treinos', Icon: CalendarRange },
          { id: 'chat', label: 'Chat', Icon: MessageSquare },
          { id: 'fin', label: 'Financeiro', Icon: DollarSign },
        ];

  return (
    <nav className="flex md:hidden fixed bottom-0 left-0 right-0 z-20 bg-[#120a0a]/95 backdrop-blur-md border-t border-[#d9ac3c]/70 px-1 pt-1 pb-[max(6px,env(safe-area-inset-bottom,0px))]">
      {items.map(({ id, label, Icon }) => {
        const isActive = currentView === id;
        const isChatItem = id === 'chat';
        const showChatBadge = isChatItem && unreadChatCount > 0;

        return (
          <button
            key={id}
            type="button"
            onPointerDown={() => onPreloadView?.(id)}
            onMouseEnter={() => onPreloadView?.(id)}
            onClick={() => onNavigate(id)}
            className={`relative flex-1 min-h-[48px] flex flex-col items-center justify-center py-1 text-[10px] font-semibold transition-all duration-150 active:scale-95 cursor-pointer ${
              isActive ? 'text-[#d9ac3c]' : showChatBadge ? 'text-[#f2e8d2]' : 'text-[#ab9a86]'
            }`}
          >
            {isActive && (
              <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-[#d9ac3c]" />
            )}

            <div className="relative flex items-center justify-center mb-0.5 h-6">
              <Icon
                className={`w-5 h-5 ${
                  isActive || showChatBadge ? 'text-[#d9ac3c]' : 'text-[#ab9a86]'
                }`}
              />
              {showChatBadge && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#c0261c] text-white text-[9px] font-bold flex items-center justify-center border border-[#d9ac3c] shadow-sm leading-none">
                  {unreadChatCount > 99 ? '99+' : unreadChatCount}
                </span>
              )}
            </div>
            <span className="truncate max-w-[64px]">{label}</span>
          </button>
        );
      })}
    </nav>
  );
};
