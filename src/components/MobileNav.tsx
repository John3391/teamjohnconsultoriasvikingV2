import React from 'react';
import { MessageSquare } from 'lucide-react';
import { ViewType } from './Sidebar';
import { UserSession } from '../types';

interface MobileNavProps {
  currentView: ViewType;
  session: UserSession | null;
  unreadChatCount?: number;
  onNavigate: (view: ViewType) => void;
}

export const MobileNav: React.FC<MobileNavProps> = ({
  currentView,
  session,
  unreadChatCount = 0,
  onNavigate,
}) => {
  const isStudent = session?.r === 'a';

  const items: { id: ViewType; rune: string; label: string }[] = isStudent
    ? [
        { id: 'inicio', rune: 'ᚠ', label: 'Início' },
        { id: 'per', rune: 'ᛏ', label: 'Treinos' },
        { id: 'chat', rune: 'ᚲ', label: 'Chat' },
        { id: 'evol', rune: 'ᛊ', label: 'Evolução' },
        { id: 'perfil', rune: 'ᚱ', label: 'Perfil' },
      ]
    : [
        { id: 'painel', rune: 'ᚠ', label: 'Painel' },
        { id: 'alunos', rune: 'ᛉ', label: 'Alunos' },
        { id: 'per', rune: 'ᛏ', label: 'Treinos' },
        { id: 'chat', rune: 'ᚲ', label: 'Chat' },
        { id: 'fin', rune: 'ᛈ', label: 'Financeiro' },
      ];

  return (
    <nav className="flex md:hidden fixed bottom-0 left-0 right-0 z-20 bg-[#150c0c] border-t border-[#d9ac3c] px-1 py-1 pb-[calc(4px+env(safe-area-inset-bottom,0px))]">
      {items.map((item) => {
        const isActive = currentView === item.id;
        const isChatItem = item.id === 'chat';
        const showChatBadge = isChatItem && unreadChatCount > 0;
        return (
          <button
            key={item.id}
            onClick={() => onNavigate(item.id)}
            className={`relative flex-1 flex flex-col items-center justify-center py-1.5 text-[10px] font-semibold transition-colors ${
              isActive || showChatBadge ? 'text-[#f2e8d2]' : 'text-[#ab9a86]'
            }`}
          >
            <div className="relative flex items-center justify-center mb-0.5 h-6">
              {isChatItem ? (
                <MessageSquare
                  className={`w-5 h-5 ${
                    showChatBadge
                      ? 'text-[#d9ac3c] animate-pulse'
                      : isActive
                      ? 'text-[#d9ac3c]'
                      : 'text-[#ab9a86]'
                  }`}
                />
              ) : (
                <i
                  className={`not-italic text-lg ${
                    isActive ? 'text-[#d9ac3c]' : 'text-[#ab9a86]'
                  }`}
                >
                  {item.rune}
                </i>
              )}
              {showChatBadge && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#c0261c] text-white text-[9px] font-bold flex items-center justify-center border border-[#d9ac3c] shadow-sm animate-pulse leading-none">
                  {unreadChatCount > 99 ? '99+' : unreadChatCount}
                </span>
              )}
            </div>
            <span className="truncate max-w-[64px]">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
