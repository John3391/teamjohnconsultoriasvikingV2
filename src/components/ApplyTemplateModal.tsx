import React, { useState, useEffect } from 'react';
import { TeamStore, WorkoutTemplate } from '../types';
import { instantiateTemplateWeeks } from '../utils/calc';
import { saveStore } from '../utils/storage';
import { X, Layers, Check, Users, CalendarPlus, RefreshCw, Send } from 'lucide-react';

interface ApplyTemplateModalProps {
  isOpen: boolean;
  store: TeamStore;
  template: WorkoutTemplate | null;
  preselectedStudentId?: string;
  onClose: () => void;
  onUpdateStore: (newStore: TeamStore) => void;
  onApplied?: (studentId: string, mode: 'append' | 'replace', weeksAdded: number) => void;
}

export const ApplyTemplateModal: React.FC<ApplyTemplateModalProps> = ({
  isOpen,
  store,
  template,
  preselectedStudentId,
  onClose,
  onUpdateStore,
  onApplied,
}) => {
  const [targetStudentId, setTargetStudentId] = useState<string>(
    preselectedStudentId || store.students[0]?.id || ''
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    template?.id || store.templates?.[0]?.id || ''
  );
  const [applyMode, setApplyMode] = useState<'append' | 'replace'>('append');
  const [cycleName, setCycleName] = useState<string>('');
  const [autoPublish, setAutoPublish] = useState<boolean>(true);

  const templates = store.templates || [];
  const activeTemplate =
    template || templates.find((t) => t.id === selectedTemplateId) || templates[0] || null;

  useEffect(() => {
    if (isOpen) {
      setTargetStudentId(preselectedStudentId || store.students[0]?.id || '');
      const initialTpl = template || templates[0] || null;
      setSelectedTemplateId(initialTpl?.id || '');
      setCycleName(initialTpl?.name || '');
      setApplyMode(
        preselectedStudentId &&
          (store.students.find((s) => s.id === preselectedStudentId)?.weeks.length || 0) === 0
          ? 'replace'
          : 'append'
      );
      setAutoPublish(true);
    }
  }, [isOpen, template?.id, preselectedStudentId]);

  if (!isOpen) return null;

  const targetStudent = store.students.find((s) => s.id === targetStudentId);

  const handleConfirmApply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTemplate || !targetStudent) return;

    const generatedWeeks = instantiateTemplateWeeks(activeTemplate, targetStudent.rm, {
      cycleName: cycleName.trim() || activeTemplate.name,
      autoPublish,
    });

    const updatedStudents = store.students.map((s) => {
      if (s.id !== targetStudent.id) return s;
      if (applyMode === 'replace') {
        return { ...s, weeks: generatedWeeks };
      }
      const existingWeeks = s.weeks.map((w) => (w.cy ? w : { ...w, cy: 'Ciclo Anterior' }));
      return { ...s, weeks: [...existingWeeks, ...generatedWeeks] };
    });

    const updatedStore: TeamStore = { ...store, students: updatedStudents };
    saveStore(updatedStore);
    onUpdateStore(updatedStore);
    onApplied?.(targetStudent.id, applyMode, generatedWeeks.length);
    onClose();
  };

  const totalExercisesPerWeek = activeTemplate?.weeks[0]?.ex?.length || 0;
  const splitsPreview = activeTemplate?.weeks[0]?.tr?.join(' · ') || 'A · B · C';

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="card-viking w-full max-w-lg p-5 sm:p-6 space-y-4 border-[#d9ac3c] shadow-2xl my-6">
        <div className="flex items-start justify-between gap-3 border-b border-[#3b1b18] pb-3">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c]">
              <Layers className="w-5 h-5" />
            </span>
            <div>
              <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c]">
                Aplicar Estrutura de Treino
              </h3>
              <p className="text-xs text-[#ab9a86]">
                Aplique o template em novos alunos ou como bloco de transição.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#211312] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!activeTemplate ? (
          <div className="p-6 text-center text-xs text-[#ab9a86]">
            Nenhuma estrutura salva ainda. Crie uma na aba Estruturas de Treino da Biblioteca.
          </div>
        ) : store.students.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#ab9a86]">
            Cadastre pelo menos um aluno antes de aplicar uma estrutura.
          </div>
        ) : (
          <form onSubmit={handleConfirmApply} className="space-y-4 text-xs">
            {/* Template Selector (when opened from PeriodizacaoView without locked template) */}
            {!template && (
              <div>
                <label className="block text-[#ab9a86] font-semibold mb-1">
                  Estrutura de Treino (Template)
                </label>
                <select
                  value={activeTemplate.id}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedTemplateId(nextId);
                    const found = templates.find((t) => t.id === nextId);
                    if (found) setCycleName(found.name);
                  }}
                  className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2.5 text-sm text-[#f2e8d2] focus:outline-none"
                >
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.weeks.length} sem · {t.modality})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Template Summary Strip */}
            <div className="p-3 rounded-xl bg-[#1a0f0e] border border-[#3b1b18] space-y-1">
              <strong className="text-sm text-[#f2e8d2] block">{activeTemplate.name}</strong>
              <p className="text-[11px] text-[#ab9a86] tabular-nums">
                {activeTemplate.modality} · {activeTemplate.phase} · {activeTemplate.weeks.length}{' '}
                {activeTemplate.weeks.length === 1 ? 'semana' : 'semanas'} · Treinos {splitsPreview} ·{' '}
                {totalExercisesPerWeek} exerc./semana
              </p>
            </div>

            {/* Target Student Selector */}
            <div>
              <label className="text-[#ab9a86] font-semibold mb-1 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#d9ac3c]" />
                <span>Aluno de Destino</span>
              </label>
              <select
                value={targetStudentId}
                onChange={(e) => setTargetStudentId(e.target.value)}
                disabled={Boolean(preselectedStudentId)}
                className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2.5 text-sm text-[#f2e8d2] focus:outline-none disabled:opacity-75"
              >
                {store.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.mod} · {s.weeks.length} sem. atuais)
                  </option>
                ))}
              </select>
            </div>

            {/* Application Mode */}
            <div className="space-y-1.5">
              <label className="block text-[#ab9a86] font-semibold">Modo de Aplicação</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setApplyMode('append')}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    applyMode === 'append'
                      ? 'bg-[#2a2008] border-[#d9ac3c] text-[#f2e8d2]'
                      : 'bg-[#170e0e] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                  }`}
                >
                  <div className="font-bold flex items-center gap-1.5 text-[#d9ac3c] mb-0.5">
                    <CalendarPlus className="w-3.5 h-3.5" />
                    <span>Adicionar ao Final</span>
                  </div>
                  <span className="text-[11px] block leading-snug">
                    Mantém histórico atual e inicia novo ciclo / transição.
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setApplyMode('replace')}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    applyMode === 'replace'
                      ? 'bg-[#2a1210] border-[#c0261c] text-[#f2e8d2]'
                      : 'bg-[#170e0e] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                  }`}
                >
                  <div className="font-bold flex items-center gap-1.5 text-[#f2e8d2] mb-0.5">
                    <RefreshCw className="w-3.5 h-3.5 text-[#c0261c]" />
                    <span>Substituir Periodização</span>
                  </div>
                  <span className="text-[11px] block leading-snug">
                    Ideal para novo aluno ou reinício completo da planilha.
                  </span>
                </button>
              </div>
            </div>

            {/* Cycle Name */}
            <div>
              <label className="block text-[#ab9a86] font-semibold mb-1">
                Nome do Ciclo na Periodização
              </label>
              <input
                type="text"
                value={cycleName}
                onChange={(e) => setCycleName(e.target.value)}
                placeholder={activeTemplate.name}
                className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] focus:outline-none"
              />
            </div>

            {/* Auto-publish */}
            <label className="flex items-center justify-between p-3 rounded-xl bg-[#170e0e] border border-[#3b1b18] cursor-pointer">
              <div className="flex items-center gap-2">
                <Send className="w-4 h-4 text-[#d9ac3c]" />
                <div>
                  <strong className="text-[#f2e8d2] block">Publicar semanas automaticamente</strong>
                  <span className="text-[11px] text-[#ab9a86]">
                    Libera imediatamente para visualização do aluno
                  </span>
                </div>
              </div>
              <input
                type="checkbox"
                checked={autoPublish}
                onChange={(e) => setAutoPublish(e.target.checked)}
                className="w-4 h-4 accent-[#d9ac3c]"
              />
            </label>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#3b1b18]">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold hover:brightness-110 flex items-center gap-1.5 shadow-md cursor-pointer whitespace-nowrap"
              >
                <Check className="w-4 h-4" />
                <span>Aplicar Estrutura</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
