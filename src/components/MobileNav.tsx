import React from 'react';
import {
  Home,
  LayoutDashboard,
  Users,
  CalendarRange,
  Utensils,
  TrendingUp,
  User,
  DollarSign,
} from 'lucide-react';
import { ViewType } from './Sidebar';
import { UserSession } from '../types';

interface MobileNavProps {
  currentView: ViewType;
  session: UserSession | null;
  onNavigate: (view: ViewType) => void;
  onPreloadView?: (view: ViewType) => void;
}

export const MobileNav: React.FC<MobileNavProps> = ({
  currentView,
  session,
  onNavigate,
  onPreloadView,
}) => {
  const isStudent = session?.r === 'a';

  const items: {
    id: ViewType;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    accentText: string;
    accentBar: string;
  }[] = isStudent
    ? [
        { id: 'inicio', label: 'Início', Icon: Home, accentText: 'text-[#d9ac3c]', accentBar: 'bg-[#d9ac3c]' },
        { id: 'per', label: 'Treinos', Icon: CalendarRange, accentText: 'text-[#e8c056]', accentBar: 'bg-[#e8c056]' },
        { id: 'dieta', label: 'Dieta', Icon: Utensils, accentText: 'text-[#34d399]', accentBar: 'bg-[#34d399]' },
        { id: 'evol', label: 'Evolução', Icon: TrendingUp, accentText: 'text-[#f59e0b]', accentBar: 'bg-[#f59e0b]' },
        { id: 'perfil', label: 'Perfil', Icon: User, accentText: 'text-[#e2d4bc]', accentBar: 'bg-[#e2d4bc]' },
      ]
    : [
        { id: 'painel', label: 'Painel', Icon: LayoutDashboard, accentText: 'text-[#d9ac3c]', accentBar: 'bg-[#d9ac3c]' },
        { id: 'alunos', label: 'Alunos', Icon: Users, accentText: 'text-[#fbbf24]', accentBar: 'bg-[#fbbf24]' },
        { id: 'per', label: 'Treinos', Icon: CalendarRange, accentText: 'text-[#e8c056]', accentBar: 'bg-[#e8c056]' },
        { id: 'dieta', label: 'Dieta', Icon: Utensils, accentText: 'text-[#34d399]', accentBar: 'bg-[#34d399]' },
        { id: 'fin', label: 'Financeiro', Icon: DollarSign, accentText: 'text-[#10b981]', accentBar: 'bg-[#10b981]' },
      ];

  return (
    <nav className="flex md:hidden fixed bottom-0 left-0 right-0 z-20 bg-[#120a0a]/95 backdrop-blur-md border-t border-[#d9ac3c]/70 px-1 pt-1 pb-[max(6px,env(safe-area-inset-bottom,0px))]">
      {items.map(({ id, label, Icon, accentText, accentBar }) => {
        const isActive = currentView === id;

        return (
          <button
            key={id}
            type="button"
            onPointerDown={() => onPreloadView?.(id)}
            onMouseEnter={() => onPreloadView?.(id)}
            onClick={() => onNavigate(id)}
            className={`relative flex-1 min-h-[48px] flex flex-col items-center justify-center py-1 text-[10px] font-semibold transition-all duration-150 active:scale-95 cursor-pointer ${
              isActive ? accentText : 'text-[#ab9a86]'
            }`}
          >
            {isActive && (
              <span className={`absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full ${accentBar}`} />
            )}

            <div className="relative flex items-center justify-center mb-0.5 h-6">
              <Icon className={`w-5 h-5 ${isActive ? accentText : 'text-[#ab9a86]'}`} />
            </div>
            <span className="truncate max-w-[64px]">{label}</span>
          </button>
        );
      })}
    </nav>
  );
};
