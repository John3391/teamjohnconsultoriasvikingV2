import React from 'react';
import { ViewType } from './Sidebar';
import { UserSession } from '../types';

interface MobileNavProps {
  currentView: ViewType;
  session: UserSession | null;
  onNavigate: (view: ViewType) => void;
}

export const MobileNav: React.FC<MobileNavProps> = ({ currentView, session, onNavigate }) => {
  const isStudent = session?.r === 'a';

  const items: { id: ViewType; rune: string; label: string }[] = isStudent
    ? [
        { id: 'inicio', rune: 'ᚠ', label: 'Início' },
        { id: 'per', rune: 'ᛏ', label: 'Treinos' },
        { id: 'evol', rune: 'ᛊ', label: 'Evolução' },
        { id: 'perfil', rune: 'ᚱ', label: 'Perfil' },
      ]
    : [
        { id: 'painel', rune: 'ᚠ', label: 'Painel' },
        { id: 'alunos', rune: 'ᛉ', label: 'Alunos' },
        { id: 'per', rune: 'ᛏ', label: 'Periodização' },
        { id: 'evol', rune: 'ᛊ', label: 'Evolução' },
        { id: 'fin', rune: 'ᛈ', label: 'Financeiro' },
      ];

  return (
    <nav className="flex md:hidden fixed bottom-0 left-0 right-0 z-20 bg-[#150c0c] border-t border-[#d9ac3c] px-1 py-1 pb-[calc(4px+env(safe-area-inset-bottom,0px))]">
      {items.map((item) => {
        const isActive = currentView === item.id;
        return (
          <button
            key={item.id}
            onClick={() => onNavigate(item.id)}
            className={`flex-1 flex flex-col items-center justify-center py-1.5 text-[10px] font-semibold transition-colors ${
              isActive ? 'text-[#f2e8d2]' : 'text-[#ab9a86]'
            }`}
          >
            <i className={`not-italic text-lg mb-0.5 ${isActive ? 'text-[#d9ac3c]' : 'text-[#ab9a86]'}`}>
              {item.rune}
            </i>
            <span className="truncate max-w-[64px]">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
