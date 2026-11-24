import React, { useState, useEffect } from 'react';
import { TeamStore, WorkoutDeliveryNotice, WorkoutTemplate } from '../types';
import { instantiateTemplateWeeks, uid } from '../utils/calc';
import {
  updateStudentsBatchInStore,
  recordWeekActivity,
  flushPendingStoreSync,
  getLatestStore,
} from '../utils/storage';
import { X, Layers, Check, Users, CalendarPlus, RefreshCw, Send, Search } from 'lucide-react';

interface ApplyTemplateModalProps {
  isOpen: boolean;
  store: TeamStore;
  template: WorkoutTemplate | null;
  preselectedStudentId?: string;
  onClose: () => void;
  onUpdateStore: (newStore: TeamStore) => void;
  onApplied?: (studentId: string, mode: 'append' | 'replace', weeksAdded: number, targetCount?: number) => void;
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
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>(() =>
    preselectedStudentId ? [preselectedStudentId] : store.students[0]?.id ? [store.students[0].id] : []
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    template?.id || store.templates?.[0]?.id || ''
  );
  const [tplSearch, setTplSearch] = useState<string>('');
  const [studentSearch, setStudentSearch] = useState<string>('');
  const [applyMode, setApplyMode] = useState<'append' | 'replace'>('append');
  const [cycleName, setCycleName] = useState<string>('');
  const [autoPublish, setAutoPublish] = useState<boolean>(true);

  const templates = store.templates || [];
  const filteredTemplates = templates.filter((t) => {
    const q = tplSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      t.name.toLowerCase().includes(q) ||
      t.modality.toLowerCase().includes(q) ||
      t.phase.toLowerCase().includes(q)
    );
  });

  const activeTemplate =
    template ||
    templates.find((t) => t.id === selectedTemplateId) ||
    filteredTemplates[0] ||
    templates[0] ||
    null;

  useEffect(() => {
    if (isOpen) {
      const initId = preselectedStudentId || store.students[0]?.id || '';
      setSelectedStudentIds(initId ? [initId] : []);
      const initialTpl = template || templates[0] || null;
      setSelectedTemplateId(initialTpl?.id || '');
      setCycleName(initialTpl?.name || '');
      setTplSearch('');
      setStudentSearch('');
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

  const filteredStudents = store.students.filter((s) => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return true;
    return s.name.toLowerCase().includes(q) || s.mod.toLowerCase().includes(q);
  });

  const toggleStudentSelection = (id: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleConfirmApply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTemplate || selectedStudentIds.length === 0) return;

    const validTargets = store.students.filter((s) => selectedStudentIds.includes(s.id));
    if (validTargets.length === 0) return;

    const chosenCycleName = cycleName.trim() || activeTemplate.name;
    let weeksAddedCount = activeTemplate.weeks.length;
    const nowIso = new Date().toISOString();

    // Instantiate independently for each selected student so 1RM, logs, and weeks stay strictly isolated
    const batchTargets = validTargets.map((targetStudent) => ({
      studentId: targetStudent.id,
      mutator: (draft: typeof targetStudent) => {
        const generatedWeeks = instantiateTemplateWeeks(activeTemplate, draft.rm, {
          cycleName: chosenCycleName,
          autoPublish,
        });
        weeksAddedCount = generatedWeeks.length;
        const startIdx = applyMode === 'replace' ? 0 : (draft.weeks || []).length;
        const addedIndices = generatedWeeks.map((_, idx) => startIdx + idx);

        if (autoPublish) {
          generatedWeeks.forEach((wk) => {
            recordWeekActivity(wk, 'delivered', 'Entregue ao aluno pela primeira vez', 'c', nowIso);
          });
        }

        if (applyMode === 'replace') {
          draft.weeks = generatedWeeks;
        } else {
          const existingWeeks = (draft.weeks || []).map((w) =>
            w.cy ? w : { ...w, cy: 'Ciclo Anterior' }
          );
          draft.weeks = [...existingWeeks, ...generatedWeeks];
        }

        draft.lastWorkoutEditedAt = nowIso;
        if (autoPublish && addedIndices.length > 0) {
          const weekLabels = addedIndices.map((idx) => `S${idx + 1}`).slice(0, 4).join(', ');
          const suffix = addedIndices.length > 4 ? ` +${addedIndices.length - 4}` : '';
          const totalEx = generatedWeeks.reduce((acc, w) => acc + (w.ex || []).length, 0);
          const summary = `${generatedWeeks.length} semana(s) (${weekLabels}${suffix}) · ${totalEx} exercício(s)`;
          const noticeId = `del_${uid()}`;
          draft.lastWorkoutDelivery = {
            id: noticeId,
            deliveredAt: nowIso,
            weekIndices: addedIndices,
            summary,
            status: 'pending_cloud',
          };
          const notice: WorkoutDeliveryNotice = {
            id: noticeId,
            studentId: draft.id,
            studentName: draft.name,
            weekIndices: addedIndices,
            summary,
            deliveredAt: nowIso,
            readByStudent: false,
            readByCoach: false,
          };
          draft.workoutDeliveryNotifications = [
            notice,
            ...(draft.workoutDeliveryNotifications || []).filter((n) => n.id !== noticeId),
          ].slice(0, 20);
        }
      },
    }));

    const committedStore = updateStudentsBatchInStore(batchTargets, { immediate: true });
    onUpdateStore(committedStore);
    if (autoPublish) {
      void flushPendingStoreSync()
        .then((ok) => {
          if (ok) onUpdateStore(getLatestStore());
        })
        .catch(() => {});
    }
    onApplied?.(validTargets[0].id, applyMode, weeksAddedCount, validTargets.length);
    onClose();
  };

  const totalExercisesPerWeek = activeTemplate?.weeks[0]?.ex?.length || 0;
  const splitsPreview = activeTemplate?.weeks[0]?.tr?.join(' · ') || 'A · B · C';

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="card-viking w-full max-w-lg max-h-[94dvh] flex flex-col border-[#d9ac3c] rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden animate-slide-up">
        <div className="shrink-0 flex items-start justify-between gap-3 border-b border-[#3b1b18] bg-[#1a0f0e] px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] flex-none">
              <Layers className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c] truncate">
                Aplicar & Repassar Modelo de Treino
              </h3>
              <p className="text-[11px] sm:text-xs text-[#ab9a86]">
                Cada aluno recebe uma cópia individual e independente com sua própria carga.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#211312] cursor-pointer flex-none"
            aria-label="Fechar"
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
          <form onSubmit={handleConfirmApply} className="flex-1 flex flex-col overflow-hidden text-xs">
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              {/* Template Selector (when opened from PeriodizacaoView without locked template) */}
              {!template && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[#ab9a86] font-semibold">
                      Modelo de Treino ({templates.length} disponíveis)
                    </label>
                  </div>

                  {templates.length > 4 && (
                    <div className="relative">
                      <Search className="w-4 h-4 text-[#ab9a86] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={tplSearch}
                        onChange={(e) => setTplSearch(e.target.value)}
                        placeholder="Filtrar modelos (ex: Powerlifting, Upper, Peaking)..."
                        className="w-full min-h-[42px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl pl-9 pr-3 py-2 text-xs text-[#f2e8d2] focus:outline-none"
                      />
                    </div>
                  )}

                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                    {filteredTemplates.map((t) => {
                      const isSelected = activeTemplate.id === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setSelectedTemplateId(t.id);
                            setCycleName(t.name);
                          }}
                          className={`w-full min-h-[48px] p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                            isSelected
                              ? 'bg-[#2a2008] border-[#d9ac3c] text-[#f2e8d2]'
                              : 'bg-[#170e0e] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                          }`}
                        >
                          <div className="min-w-0">
                            <strong className="block text-xs sm:text-sm text-[#f2e8d2] truncate">
                              {t.name}
                            </strong>
                            <span className="text-[11px] text-[#ab9a86] tabular-nums block">
                              {t.modality} · {t.weeks.length} sem · Treinos{' '}
                              {t.weeks[0]?.tr?.join(' · ') || 'A·B·C'}
                            </span>
                          </div>
                          {isSelected && <Check className="w-4 h-4 text-[#d9ac3c] flex-none" />}
                        </button>
                      );
                    })}
                    {filteredTemplates.length === 0 && (
                      <p className="text-center text-[#ab9a86] py-3">
                        Nenhum modelo encontrado para "{tplSearch}".
                      </p>
                    )}
                  </div>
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
                {activeTemplate.description && (
                  <p className="text-[11px] text-[#efe6d2]/80 pt-1 leading-relaxed">
                    {activeTemplate.description}
                  </p>
                )}
              </div>

              {/* Target Students Multi-Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[#ab9a86] font-semibold flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#d9ac3c]" />
                    <span>Alunos de Destino ({selectedStudentIds.length} selecionado(s))</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedStudentIds(store.students.map((s) => s.id))}
                      className="text-[11px] text-[#d9ac3c] hover:underline font-semibold cursor-pointer"
                    >
                      Todos
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedStudentIds(preselectedStudentId ? [preselectedStudentId] : [])
                      }
                      className="text-[11px] text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
                    >
                      Limpar
                    </button>
                  </div>
                </div>

                {store.students.length > 4 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#ab9a86] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder="Buscar aluno..."
                      className="w-full min-h-[38px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl pl-8 pr-3 py-1.5 text-xs text-[#f2e8d2] focus:outline-none"
                    />
                  </div>
                )}

                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                  {filteredStudents.map((s) => {
                    const checked = selectedStudentIds.includes(s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => toggleStudentSelection(s.id)}
                        className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                          checked
                            ? 'bg-[#2a2008] border-[#d9ac3c] text-[#f2e8d2]'
                            : 'bg-[#170e0e] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                        }`}
                      >
                        <div className="min-w-0">
                          <strong className="text-xs text-[#f2e8d2] block truncate">{s.name}</strong>
                          <span className="text-[10px] text-[#ab9a86] block">
                            {s.mod} · {s.weeks.length} sem. atuais
                          </span>
                        </div>
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center flex-none ${
                            checked
                              ? 'bg-[#d9ac3c] border-[#d9ac3c] text-black'
                              : 'border-[#5a4a42] bg-[#150c0c]'
                          }`}
                        >
                          {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Application Mode */}
              <div className="space-y-1.5">
                <label className="block text-[#ab9a86] font-semibold">Modo de Aplicação</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setApplyMode('append')}
                    className={`min-h-[56px] p-3 rounded-xl border text-left transition-all cursor-pointer ${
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
                      Mantém histórico atual e inicia novo ciclo.
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setApplyMode('replace')}
                    className={`min-h-[56px] p-3 rounded-xl border text-left transition-all cursor-pointer ${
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
                      Ideal para novo aluno ou reinício da planilha.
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
                  className="w-full min-h-[44px] bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] focus:outline-none"
                />
              </div>

              {/* Auto-publish */}
              <label className="flex items-center justify-between min-h-[56px] p-3 rounded-xl bg-[#170e0e] border border-[#3b1b18] cursor-pointer">
                <div className="flex items-center gap-2.5 pr-3">
                  <Send className="w-4 h-4 text-[#d9ac3c] flex-none" />
                  <div>
                    <strong className="text-[#f2e8d2] block">Publicar semanas automaticamente</strong>
                    <span className="text-[11px] text-[#ab9a86]">
                      Libera imediatamente para visualização de cada aluno
                    </span>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={autoPublish}
                  onChange={(e) => setAutoPublish(e.target.checked)}
                  className="w-5 h-5 accent-[#d9ac3c] flex-none"
                />
              </label>
            </div>

            <div className="shrink-0 flex items-center justify-end gap-2 px-4 py-3 sm:px-6 border-t border-[#3b1b18] bg-[#1a0f0e] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={selectedStudentIds.length === 0}
                className="flex-1 sm:flex-none min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold hover:brightness-110 flex items-center justify-center gap-1.5 shadow-md cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>
                  {selectedStudentIds.length > 1
                    ? `Repassar para ${selectedStudentIds.length} Alunos`
                    : 'Aplicar Modelo'}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
