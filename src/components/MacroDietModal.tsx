import React from 'react';
import { X, Utensils } from 'lucide-react';
import { Student, TeamStore } from '../types';
import { DietMacroCalculator } from './DietMacroCalculator';

interface MacroDietModalProps {
  isOpen: boolean;
  store: TeamStore;
  student: Student;
  onUpdateStore: (newStore: TeamStore) => void;
  onClose: () => void;
}

export const MacroDietModal: React.FC<MacroDietModalProps> = ({
  isOpen,
  store,
  student,
  onUpdateStore,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
    >
      <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-t-2xl sm:rounded-2xl w-full max-w-2xl h-[92dvh] sm:h-auto sm:max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#3b1b18] bg-[#211312] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full border border-[#d9ac3c] bg-[#4f120e] flex items-center justify-center shrink-0">
              <Utensils className="w-5 h-5 text-[#d9ac3c]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c] truncate">
                Dieta & Calculadora de Macros
              </h2>
              <p className="text-xs text-[#ab9a86] truncate">
                Calorias, proteínas, carboidratos, gorduras, água e média por refeição · {student.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#3b1b18] cursor-pointer shrink-0"
            aria-label="Fechar Dieta e Macros"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <DietMacroCalculator
            store={store}
            student={student}
            onUpdateStore={onUpdateStore}
          />
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#3b1b18] bg-[#150c0c] flex justify-end shrink-0 pb-[calc(12px+env(safe-area-inset-bottom,0px))] sm:pb-3">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 min-h-[40px] rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold text-xs hover:border-[#d9ac3c] cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
