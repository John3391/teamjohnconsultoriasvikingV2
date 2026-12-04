import React, { useState } from 'react';
import {
  TeamStore,
  WorkoutTemplate,
  WeekPeriod,
  ExerciseSetItem,
  Modality,
  PhaseType,
  TrainingMethodology,
  MuscleGroup,
  MobilityPrescriptionMode,
  StretchType,
} from '../types';
import {
  METHODOLOGIES,
  sanitizeTemplateWeeks,
  isPowerliftingExercise,
  isCardioExercise,
  isMobilityExercise,
  CARDIO_DURATION_PRESETS,
  MOBILITY_REP_PRESETS,
  ISOMETRY_PRESETS,
  REST_TIME_PRESETS,
  formatRestDuration,
  iso,
  uid,
  genWeeks,
} from '../utils/calc';
import { flushPendingStoreSync, getLatestStore, saveStore } from '../utils/storage';
import { appConfirm } from './AppDialogHost';
import {
  Plus,
  Copy,
  Edit,
  Trash2,
  Send,
  Layers,
  X,
  Check,
  Search,
  Download,
  Sparkles,
} from 'lucide-react';
import { ApplyTemplateModal } from './ApplyTemplateModal';

interface TemplateManagerProps {
  store: TeamStore;
  readOnly: boolean;
  onUpdateStore: (newStore: TeamStore) => void;
}

const MODALITIES: Modality[] = [
  'Powerlifting',
  'Fisiculturismo',
  'LPO',
  'Hipertrofia',
  'Funcional',
  'Emagrecimento',
  'Crossfit',
];

const PHASES: PhaseType[] = ['Acumulação', 'Intensificação', 'Realização', 'Deload'];
const SPLIT_LETTERS = ['A', 'B', 'C', 'D', 'E'];

export const TemplateManager: React.FC<TemplateManagerProps> = ({
  store,
  readOnly,
  onUpdateStore,
}) => {
  const templates = store.templates || [];
  const [filterModality, setFilterModality] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  // Apply modal state
  const [applyingTemplate, setApplyingTemplate] = useState<WorkoutTemplate | null>(null);

  // Builder modal state
  const [isBuilderOpen, setIsBuilderOpen] = useState<boolean>(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState<string>('');
  const [draftDescription, setDraftDescription] = useState<string>('');
  const [draftModality, setDraftModality] = useState<Modality>('Powerlifting');
  const [draftPhase, setDraftPhase] = useState<PhaseType>('Acumulação');
  const [draftWeeks, setDraftWeeks] = useState<WeekPeriod[]>([]);
  const [builderWeekIdx, setBuilderWeekIdx] = useState<number>(0);
  const [builderTab, setBuilderTab] = useState<string>('A');
  const [exSearch, setExSearch] = useState<string>('');
  const [exGroupFilter, setExGroupFilter] = useState<'all' | MuscleGroup>('all');
  const [importStudentId, setImportStudentId] = useState<string>('');

  const showToast = (msg: string) => {
    setStatusFeedback(msg);
    setTimeout(() => {
      setStatusFeedback((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const filteredTemplates = templates.filter((t) => {
    if (filterModality !== 'all' && t.modality !== filterModality) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const hitName = t.name.toLowerCase().includes(q);
      const hitDesc = (t.description || '').toLowerCase().includes(q);
      const hitTag = (t.tags || []).some((tag) => tag.toLowerCase().includes(q));
      if (!hitName && !hitDesc && !hitTag) return false;
    }
    return true;
  });

  const openCreateBuilder = () => {
    const starterWeeks = sanitizeTemplateWeeks(
      genWeeks(2, { Agachamento: 100, Supino: 80, Terra: 120 })
    );
    setEditingTemplateId(null);
    setDraftName('');
    setDraftDescription('');
    setDraftModality('Powerlifting');
    setDraftPhase('Acumulação');
    setDraftWeeks(starterWeeks);
    setBuilderWeekIdx(0);
    setBuilderTab(starterWeeks[0]?.tr[0] || 'A');
    setExSearch('');
    setExGroupFilter('all');
    setImportStudentId('');
    setIsBuilderOpen(true);
  };

  const openEditBuilder = (tpl: WorkoutTemplate) => {
    const cloned = sanitizeTemplateWeeks(tpl.weeks || []);
    setEditingTemplateId(tpl.id);
    setDraftName(tpl.name);
    setDraftDescription(tpl.description || '');
    setDraftModality(tpl.modality);
    setDraftPhase(tpl.phase);
    setDraftWeeks(cloned.length > 0 ? cloned : sanitizeTemplateWeeks(genWeeks(1, {})));
    setBuilderWeekIdx(0);
    setBuilderTab(cloned[0]?.tr?.[0] || 'A');
    setExSearch('');
    setExGroupFilter('all');
    setImportStudentId('');
    setIsBuilderOpen(true);
  };

  const handleDuplicateTemplate = (tpl: WorkoutTemplate) => {
    const today = iso(new Date());
    const latest = getLatestStore();
    const copy: WorkoutTemplate = {
      ...tpl,
      id: `tpl_${uid()}`,
      name: `${tpl.name} (Cópia)`,
      weeks: sanitizeTemplateWeeks(tpl.weeks),
      createdAt: today,
      updatedAt: today,
    };
    const updatedStore: TeamStore = {
      ...latest,
      templates: [copy, ...(latest.templates || [])],
    };
    const committed = saveStore(updatedStore, { immediate: true });
    onUpdateStore(committed);
    void flushPendingStoreSync()
      .then((ok) => {
        if (ok) onUpdateStore(getLatestStore());
      })
      .catch(() => {});
    showToast(`Template "${tpl.name}" duplicado e salvo na nuvem.`);
  };

  const handleDeleteTemplate = async (tpl: WorkoutTemplate) => {
    if (
      !(await appConfirm(`Excluir a estrutura "${tpl.name}"?`, {
        title: 'Excluir Estrutura',
        confirmLabel: 'Excluir',
        danger: true,
      }))
    ) {
      return;
    }
    const latest = getLatestStore();
    const nextRemoved = Array.from(new Set([...(latest.removedTemplateIds || []), tpl.id]));
    const updatedStore: TeamStore = {
      ...latest,
      templates: (latest.templates || []).filter((t) => t.id !== tpl.id),
      removedTemplateIds: nextRemoved,
    };
    const committed = saveStore(updatedStore, { immediate: true });
    onUpdateStore(committed);
    void flushPendingStoreSync()
      .then((ok) => {
        if (ok) onUpdateStore(getLatestStore());
      })
      .catch(() => {});
    showToast(`Estrutura "${tpl.name}" removida.`);
  };

  const handleImportFromStudent = (studentId: string) => {
    setImportStudentId(studentId);
    const st = store.students.find((s) => s.id === studentId);
    if (!st || st.weeks.length === 0) return;
    const cleaned = sanitizeTemplateWeeks(st.weeks);
    setDraftWeeks(cleaned);
    setDraftModality(st.mod);
    setDraftPhase(cleaned[0]?.ph || 'Acumulação');
    if (!draftName.trim()) {
      setDraftName(`Estrutura ${st.mod} · Base ${st.name.split(' ')[0]}`);
    }
    setBuilderWeekIdx(0);
    setBuilderTab(cleaned[0]?.tr?.[0] || 'A');
  };

  const handleChangeWeeksCount = (count: number) => {
    const clamped = Math.min(12, Math.max(1, count));
    setDraftWeeks((prev) => {
      if (clamped === prev.length) return prev;
      if (clamped < prev.length) {
        const sliced = prev.slice(0, clamped);
        if (builderWeekIdx >= clamped) setBuilderWeekIdx(clamped - 1);
        return sliced;
      }
      const next = [...prev];
      const base = prev[prev.length - 1] || prev[0];
      while (next.length < clamped) {
        next.push(
          sanitizeTemplateWeeks([
            base || {
              ph: draftPhase,
              p: 72,
              r: 8,
              tr: ['A', 'B', 'C'],
              ex: [],
            },
          ])[0]
        );
      }
      return next;
    });
  };

  const updateCurrentBuilderWeek = (mutator: (w: WeekPeriod) => void) => {
    setDraftWeeks((prev) =>
      prev.map((w, idx) => {
        if (idx !== builderWeekIdx) return w;
        const clone: WeekPeriod = JSON.parse(JSON.stringify(w));
        mutator(clone);
        return clone;
      })
    );
  };

  const handleReplicateWeekOne = () => {
    if (draftWeeks.length <= 1) return;
    const w0 = draftWeeks[0];
    setDraftWeeks((prev) =>
      prev.map((w, idx) =>
        idx === 0
          ? w
          : {
              ...sanitizeTemplateWeeks([w0])[0],
              ph: w.ph,
              p: w.p,
              r: w.r,
            }
      )
    );
    showToast('Exercícios e divisão da Semana 1 replicados para todas as semanas.');
  };

  const handleSaveTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = draftName.trim();
    if (!cleanName) return;

    const today = iso(new Date());
    const cleanWeeks = sanitizeTemplateWeeks(draftWeeks);
    const derivedTags = Array.from(
      new Set([
        draftModality,
        draftPhase,
        `${cleanWeeks.length} Semanas`,
        ...(cleanWeeks[0]?.tr ? [`Divisão ${cleanWeeks[0].tr.join('')}`] : []),
      ])
    );

    const latest = getLatestStore();
    const latestTemplates = latest.templates || [];
    let nextTemplates: WorkoutTemplate[];
    if (editingTemplateId) {
      nextTemplates = latestTemplates.map((t) =>
        t.id === editingTemplateId
          ? {
              ...t,
              name: cleanName,
              ...(draftDescription.trim() ? { description: draftDescription.trim() } : {}),
              modality: draftModality,
              phase: draftPhase,
              weeksCount: cleanWeeks.length,
              weeks: cleanWeeks,
              tags: derivedTags,
              updatedAt: today,
            }
          : t
      );
    } else {
      const created: WorkoutTemplate = {
        id: `tpl_${uid()}`,
        name: cleanName,
        ...(draftDescription.trim() ? { description: draftDescription.trim() } : {}),
        modality: draftModality,
        phase: draftPhase,
        weeksCount: cleanWeeks.length,
        weeks: cleanWeeks,
        tags: derivedTags,
        createdAt: today,
        updatedAt: today,
      };
      nextTemplates = [created, ...latestTemplates];
    }

    const updatedStore: TeamStore = { ...latest, templates: nextTemplates };
    const committed = saveStore(updatedStore, { immediate: true });
    onUpdateStore(committed);
    void flushPendingStoreSync()
      .then((ok) => {
        if (ok) onUpdateStore(getLatestStore());
      })
      .catch(() => {});
    setIsBuilderOpen(false);
    showToast(
      editingTemplateId
        ? `Estrutura "${cleanName}" atualizada e salva.`
        : `Estrutura "${cleanName}" salva na nuvem e biblioteca.`
    );
  };

  const currentWeek = draftWeeks[builderWeekIdx] || draftWeeks[0];
  const currentTabExercises = (currentWeek?.ex || [])
    .map((ex, idx) => ({ ex, idx }))
    .filter(({ ex }) => ex.d === builderTab);

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="card-viking p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
              <Layers className="w-5 h-5" />
              <span>Estruturas de Treino (Templates)</span>
            </h3>
            <p className="text-xs text-[#ab9a86] mt-0.5">
              Salve blocos completos (divisão, %1RM, metodologias e séries) para aplicar rapidamente em novos alunos ou períodos de transição.
            </p>
          </div>

          {!readOnly && (
            <button
              type="button"
              onClick={openCreateBuilder}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center justify-center gap-1.5 shadow-md cursor-pointer whitespace-nowrap flex-none"
            >
              <Plus className="w-4 h-4" />
              <span>Nova Estrutura de Treino</span>
            </button>
          )}
        </div>

        {/* Search & Filter Row */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#ab9a86] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar estrutura por nome, fase ou tag..."
              className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl pl-9 pr-3 py-2 text-xs text-[#f2e8d2] focus:outline-none"
            />
          </div>

          <select
            value={filterModality}
            onChange={(e) => setFilterModality(e.target.value)}
            className="bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none cursor-pointer"
          >
            <option value="all">Todas Modalidades ({templates.length})</option>
            {MODALITIES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        {statusFeedback && (
          <div className="p-2.5 rounded-xl bg-[#2a2008] border border-[#d9ac3c]/60 text-xs text-[#d9ac3c] font-semibold flex items-center gap-2">
            <Sparkles className="w-4 h-4 flex-none" />
            <span>{statusFeedback}</span>
          </div>
        )}
      </div>

      {/* Templates Grid */}
      {filteredTemplates.length === 0 ? (
        <div className="card-viking p-10 text-center space-y-3 border-dashed">
          <Layers className="w-9 h-9 text-[#d9ac3c]/40 mx-auto" />
          <p className="text-sm text-[#ab9a86]">Nenhuma estrutura de treino encontrada.</p>
          {!readOnly && (
            <button
              type="button"
              onClick={openCreateBuilder}
              className="px-4 py-2 rounded-xl bg-[#d9ac3c] text-black font-bold text-xs cursor-pointer"
            >
              + Criar Primeira Estrutura
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTemplates.map((tpl) => {
            const splits = tpl.weeks[0]?.tr?.join(' · ') || 'A · B · C';
            const totalExercises = tpl.weeks[0]?.ex?.length || 0;
            const customMethods = Array.from(
              new Set(
                tpl.weeks
                  .flatMap((w) => w.ex)
                  .map((ex) => ex.method)
                  .filter((m): m is string => Boolean(m && m !== 'Tradicional'))
              )
            );

            return (
              <div key={tpl.id} className="card-viking p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-cinzel text-sm sm:text-base font-bold text-[#f2e8d2] leading-snug">
                      {tpl.name}
                    </h4>
                  </div>

                  {/* Clean unboxed typographic metadata */}
                  <p className="text-[11px] font-semibold text-[#d9ac3c] tabular-nums">
                    {tpl.modality} · {tpl.phase} · {tpl.weeks.length}{' '}
                    {tpl.weeks.length === 1 ? 'semana' : 'semanas'}
                  </p>

                  {tpl.description && (
                    <p className="text-xs text-[#ab9a86] leading-relaxed line-clamp-3">
                      {tpl.description}
                    </p>
                  )}

                  <div className="pt-2 border-t border-[#3b1b18]/70 space-y-1 text-[11px] text-[#ab9a86] tabular-nums">
                    <div className="flex items-center justify-between">
                      <span>Divisão de Treinos</span>
                      <strong className="text-[#f2e8d2]">{splits}</strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Exercícios / Semana</span>
                      <strong className="text-[#f2e8d2]">{totalExercises}</strong>
                    </div>
                    {customMethods.length > 0 && (
                      <div className="pt-1 text-[#d9ac3c]/90 truncate">
                        Métodos: {customMethods.slice(0, 3).join(', ')}
                        {customMethods.length > 3 ? ` +${customMethods.length - 3}` : ''}
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-[#3b1b18] flex flex-wrap items-center gap-1.5">
                  {!readOnly && (
                    <>
                      <button
                        type="button"
                        onClick={() => setApplyingTemplate(tpl)}
                        className="flex-1 px-3 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Aplicar em Aluno</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditBuilder(tpl)}
                        className="p-2 rounded-xl border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] hover:text-[#d9ac3c] cursor-pointer"
                        title="Editar estrutura"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDuplicateTemplate(tpl)}
                        className="p-2 rounded-xl border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] hover:text-[#d9ac3c] cursor-pointer"
                        title="Duplicar estrutura"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteTemplate(tpl)}
                        className="p-2 rounded-xl border border-[#3b1b18] text-[#c0261c] hover:bg-[#c0261c] hover:text-white cursor-pointer"
                        title="Excluir estrutura"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Template Builder Modal */}
      {isBuilderOpen && currentWeek && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="card-viking w-full max-w-3xl h-[100dvh] sm:h-auto sm:max-h-[92vh] flex flex-col border-[#d9ac3c] rounded-none sm:rounded-2xl shadow-2xl overflow-hidden animate-slide-up">
            {/* Builder Header */}
            <div className="shrink-0 p-4 sm:p-5 border-b border-[#3b1b18] bg-[#1a0f0e] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c] truncate">
                  {editingTemplateId ? 'Editar Modelo de Treino' : 'Novo Modelo de Treino'}
                </h3>
                <p className="text-[11px] text-[#ab9a86]">
                  Configure divisão, semanas, cargas base e metodologias reutilizáveis.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsBuilderOpen(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#3b1b18] cursor-pointer flex-none"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTemplate} className="flex-1 flex flex-col overflow-hidden text-xs">
              <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4">
                {/* Quick Import From Student Strip */}
                {store.students.length > 0 && (
                  <div className="p-3 rounded-xl bg-[#1a100e] border border-[#3b1b18] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[#d9ac3c] font-semibold">
                      <Download className="w-4 h-4 flex-none" />
                      <span>Importar estrutura de um aluno existente:</span>
                    </div>
                    <select
                      value={importStudentId}
                      onChange={(e) => handleImportFromStudent(e.target.value)}
                      className="min-h-[42px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none cursor-pointer"
                    >
                      <option value="">Selecionar aluno para clonar...</option>
                      {store.students
                        .filter((s) => s.weeks.length > 0)
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.weeks.length} semanas · {s.mod})
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                {/* Metadata Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-12 gap-3">
                  <div className="col-span-2 sm:col-span-6">
                    <label className="block text-[#ab9a86] font-semibold mb-1">
                      Nome do Modelo
                    </label>
                    <input
                      type="text"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      placeholder="Ex: Powerlifting Acumulação 4 Semanas"
                      required
                      className="w-full min-h-[44px] bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] focus:outline-none"
                    />
                  </div>

                  <div className="col-span-1 sm:col-span-3">
                    <label className="block text-[#ab9a86] font-semibold mb-1">Modalidade</label>
                    <select
                      value={draftModality}
                      onChange={(e) => setDraftModality(e.target.value as Modality)}
                      className="w-full min-h-[44px] bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] focus:outline-none"
                    >
                      {MODALITIES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="col-span-1 sm:col-span-3">
                    <label className="block text-[#ab9a86] font-semibold mb-1">Semanas</label>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={draftWeeks.length}
                      onChange={(e) => handleChangeWeeksCount(parseInt(e.target.value) || 1)}
                      className="w-full min-h-[44px] bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] text-center font-bold tabular-nums focus:outline-none"
                    />
                  </div>

                  <div className="col-span-2 sm:col-span-8">
                    <label className="block text-[#ab9a86] font-semibold mb-1">
                      Descrição / Objetivo do Bloco
                    </label>
                    <input
                      type="text"
                      value={draftDescription}
                      onChange={(e) => setDraftDescription(e.target.value)}
                      placeholder="Ex: Bloco de transição pós-competição ou base para novos alunos"
                      className="w-full min-h-[42px] bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none"
                    />
                  </div>

                  <div className="col-span-2 sm:col-span-4">
                    <label className="block text-[#ab9a86] font-semibold mb-1">Fase Principal</label>
                    <select
                      value={draftPhase}
                      onChange={(e) => setDraftPhase(e.target.value as PhaseType)}
                      className="w-full min-h-[42px] bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none"
                    >
                      {PHASES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Week Selector Bar */}
                <div className="p-3 rounded-xl bg-[#1a0f0e] border border-[#3b1b18] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5 max-w-full">
                      {draftWeeks.map((w, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setBuilderWeekIdx(idx);
                            if (!w.tr.includes(builderTab)) {
                              setBuilderTab(w.tr[0] || 'A');
                            }
                          }}
                          className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer tabular-nums transition-colors flex-none ${
                            builderWeekIdx === idx
                              ? 'bg-[#d9ac3c] text-black'
                              : 'bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                          }`}
                        >
                          Sem {idx + 1} · {w.p}%
                        </button>
                      ))}
                    </div>

                    {draftWeeks.length > 1 && (
                      <button
                        type="button"
                        onClick={handleReplicateWeekOne}
                        className="text-[11px] text-[#d9ac3c] hover:underline font-semibold cursor-pointer py-1"
                      >
                        Replicar S1 p/ todas
                      </button>
                    )}
                  </div>

                  {/* Week Parameters */}
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#3b1b18]/70">
                    <div>
                      <label className="block text-[10px] text-[#ab9a86] mb-1">Fase (S{builderWeekIdx + 1})</label>
                      <select
                        value={currentWeek.ph}
                        onChange={(e) =>
                          updateCurrentBuilderWeek((w) => {
                            w.ph = e.target.value as PhaseType;
                          })
                        }
                        className="w-full min-h-[40px] bg-[#150c0c] border border-[#3b1b18] rounded-lg px-2 py-1.5 text-xs text-[#f2e8d2]"
                      >
                        {PHASES.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] text-[#ab9a86] mb-1">%1RM Base</label>
                      <input
                        type="number"
                        value={currentWeek.p}
                        onChange={(e) =>
                          updateCurrentBuilderWeek((w) => {
                            w.p = Number(e.target.value) || 0;
                          })
                        }
                        className="w-full min-h-[40px] bg-[#150c0c] border border-[#3b1b18] rounded-lg px-2 py-1.5 text-xs text-[#f2e8d2] text-center tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-[#ab9a86] mb-1">RPE Base</label>
                      <input
                        type="number"
                        step="0.5"
                        min={5}
                        max={10}
                        value={currentWeek.r}
                        onChange={(e) =>
                          updateCurrentBuilderWeek((w) => {
                            w.r = Number(e.target.value) || 8;
                          })
                        }
                        className="w-full min-h-[40px] bg-[#150c0c] border border-[#3b1b18] rounded-lg px-2 py-1.5 text-xs text-[#f2e8d2] text-center tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Split Tabs A B C D E */}
                  <div className="flex gap-1.5 overflow-x-auto no-scrollbar pt-2 border-t border-[#3b1b18]/70">
                    {SPLIT_LETTERS.map((L) => {
                      const enabled = currentWeek.tr.includes(L);
                      const isActive = builderTab === L;
                      if (enabled) {
                        return (
                          <button
                            key={L}
                            type="button"
                            onClick={() => setBuilderTab(L)}
                            className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer flex-none ${
                              isActive
                                ? 'bg-[#c0261c] text-white border border-[#d9ac3c]'
                                : 'bg-[#211312] border border-[#3b1b18] text-[#f2e8d2]'
                            }`}
                          >
                            Treino {L}
                          </button>
                        );
                      }
                      return (
                        <button
                          key={L}
                          type="button"
                          onClick={() => {
                            updateCurrentBuilderWeek((w) => {
                              if (!w.tr.includes(L)) {
                                w.tr.push(L);
                                w.tr.sort();
                              }
                            });
                            setBuilderTab(L);
                          }}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs border border-dashed border-[#3b1b18] text-[#d9ac3c] hover:border-[#d9ac3c] cursor-pointer flex-none"
                        >
                          + {L}
                        </button>
                      );
                    })}
                  </div>

                  {/* Exercises inside current tab (Mobile-First Labeled Rows) */}
                  <div className="space-y-2.5">
                    {currentTabExercises.map(({ ex, idx }) => {
                      const usePct = ex.p > 0;
                      const isCardio = isCardioExercise(ex.n, store.lib);
                      const libItem = store.lib.find((l) => l.n === ex.n);
                      const isMobility =
                        libItem?.g === 'Mobilidade' ||
                        Boolean(ex.mobilityMode) ||
                        Boolean(ex.stretchType) ||
                        isMobilityExercise(ex.n, store.lib);
                      const effectiveMobilityMode: MobilityPrescriptionMode =
                        ex.mobilityMode ||
                        libItem?.mobilityMode ||
                        (/^\d+\s*(?:x\s*\d+\s*)?(?:s|seg)/i.test(ex.sr || '') ? 'isometria' : 'reps');
                      const effectiveStretchType: StretchType =
                        ex.stretchType || libItem?.stretchType || 'dinamico';
                      const isIso = effectiveMobilityMode === 'isometria';

                      return (
                        <div
                          key={idx}
                          className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <strong className="text-xs sm:text-sm font-bold text-[#f2e8d2] truncate">
                              {ex.n}
                            </strong>
                            <div className="flex items-center gap-1 flex-none">
                              <button
                                type="button"
                                onClick={() =>
                                  updateCurrentBuilderWeek((w) => {
                                    w.ex.splice(idx + 1, 0, JSON.parse(JSON.stringify(w.ex[idx])));
                                  })
                                }
                                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#d9ac3c] cursor-pointer"
                                title="Duplicar exercício"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateCurrentBuilderWeek((w) => {
                                    w.ex.splice(idx, 1);
                                  })
                                }
                                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg bg-[#211312] border border-[#3b1b18] text-[#c0261c] hover:bg-[#c0261c]/20 cursor-pointer"
                                title="Remover exercício"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {isMobility && (
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <div className="inline-flex rounded-lg bg-[#211312] border border-[#3b1b18] p-0.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateCurrentBuilderWeek((w) => {
                                      w.ex[idx].mobilityMode = 'reps';
                                      if (/s$/i.test((w.ex[idx].sr || '').trim())) {
                                        w.ex[idx].sr = '3x10';
                                      }
                                    })
                                  }
                                  className={`px-2 py-1 rounded-md font-semibold cursor-pointer ${
                                    !isIso ? 'bg-[#d9ac3c] text-black' : 'text-[#ab9a86]'
                                  }`}
                                >
                                  Séries/Reps
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateCurrentBuilderWeek((w) => {
                                      w.ex[idx].mobilityMode = 'isometria';
                                      if (!/s$/i.test((w.ex[idx].sr || '').trim())) {
                                        w.ex[idx].sr = '3x30s';
                                      }
                                    })
                                  }
                                  className={`px-2 py-1 rounded-md font-semibold cursor-pointer ${
                                    isIso ? 'bg-[#d9ac3c] text-black' : 'text-[#ab9a86]'
                                  }`}
                                >
                                  Isometria
                                </button>
                              </div>

                              <div className="inline-flex rounded-lg bg-[#211312] border border-[#3b1b18] p-0.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateCurrentBuilderWeek((w) => {
                                      w.ex[idx].stretchType = 'dinamico';
                                    })
                                  }
                                  className={`px-2 py-1 rounded-md font-semibold cursor-pointer ${
                                    effectiveStretchType === 'dinamico'
                                      ? 'bg-[#d9ac3c] text-black'
                                      : 'text-[#ab9a86]'
                                  }`}
                                >
                                  Along. Dinâmico
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateCurrentBuilderWeek((w) => {
                                      w.ex[idx].stretchType = 'estatico';
                                    })
                                  }
                                  className={`px-2 py-1 rounded-md font-semibold cursor-pointer ${
                                    effectiveStretchType === 'estatico'
                                      ? 'bg-[#d9ac3c] text-black'
                                      : 'text-[#ab9a86]'
                                  }`}
                                >
                                  Along. Estático
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end">
                            <div className={isCardio || isMobility ? 'col-span-2 sm:col-span-4' : 'sm:col-span-3'}>
                              <label className="block text-[10px] text-[#ab9a86] mb-1">
                                {isCardio
                                  ? 'Duração (Minutos)'
                                  : isMobility && isIso
                                  ? 'Séries × Segundos (Isometria)'
                                  : 'Séries×Reps'}
                              </label>
                              <input
                                type="text"
                                value={ex.sr}
                                onChange={(e) =>
                                  updateCurrentBuilderWeek((w) => {
                                    w.ex[idx].sr = e.target.value;
                                  })
                                }
                                onBlur={() => {
                                  const raw = (ex.sr || '').trim();
                                  if (isCardio && /^\d+$/.test(raw)) {
                                    updateCurrentBuilderWeek((w) => {
                                      w.ex[idx].sr = `${raw}min`;
                                    });
                                  } else if (isMobility && isIso && /^\d+$/.test(raw)) {
                                    updateCurrentBuilderWeek((w) => {
                                      w.ex[idx].sr = `${raw}s`;
                                    });
                                  }
                                }}
                                placeholder={isCardio ? '20min' : isMobility && isIso ? '3x30s' : '4x8'}
                                className="w-full min-h-[40px] bg-[#211312] border border-[#3b1b18] rounded-lg px-2 py-1 text-center text-[#f2e8d2] tabular-nums"
                              />
                              {isCardio && (
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                  {CARDIO_DURATION_PRESETS.map((minPreset) => (
                                    <button
                                      key={minPreset}
                                      type="button"
                                      onClick={() =>
                                        updateCurrentBuilderWeek((w) => {
                                          w.ex[idx].sr = minPreset;
                                        })
                                      }
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer tabular-nums whitespace-nowrap ${
                                        (ex.sr || '').replace(/\s+/g, '').toLowerCase() === minPreset
                                          ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                          : 'bg-[#211312] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                                      }`}
                                    >
                                      {minPreset}
                                    </button>
                                  ))}
                                </div>
                              )}
                              {isMobility && (
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                  {(isIso ? ISOMETRY_PRESETS : MOBILITY_REP_PRESETS).map((preset) => (
                                    <button
                                      key={preset}
                                      type="button"
                                      onClick={() =>
                                        updateCurrentBuilderWeek((w) => {
                                          w.ex[idx].sr = preset;
                                        })
                                      }
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer tabular-nums whitespace-nowrap ${
                                        (ex.sr || '').replace(/\s+/g, '').toLowerCase() === preset
                                          ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                          : 'bg-[#211312] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                                      }`}
                                    >
                                      {preset}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>

                            {!isMobility && (
                              <div className={isCardio ? 'sm:col-span-2' : 'sm:col-span-3'}>
                                <div className="flex items-center justify-between mb-1">
                                  <label className="text-[10px] text-[#ab9a86]">
                                    {isCardio ? 'Carga (opc.)' : usePct ? '%1RM' : 'Carga (kg)'}
                                  </label>
                                  {!isCardio && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateCurrentBuilderWeek((w) => {
                                          if (w.ex[idx].p > 0) {
                                            w.ex[idx].k = w.ex[idx].k || 40;
                                            w.ex[idx].p = 0;
                                          } else {
                                            w.ex[idx].p = currentWeek.p || 75;
                                            w.ex[idx].k = 0;
                                          }
                                        })
                                      }
                                      className="text-[10px] font-bold text-[#d9ac3c] underline cursor-pointer"
                                    >
                                      {usePct ? 'Usar Kg' : 'Usar %'}
                                    </button>
                                  )}
                                </div>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  value={usePct && !isCardio ? ex.p : ex.k}
                                  onChange={(e) => {
                                    const val = Number(e.target.value) || 0;
                                    updateCurrentBuilderWeek((w) => {
                                      if (usePct && !isCardio) {
                                        w.ex[idx].p = val;
                                      } else {
                                        w.ex[idx].k = val;
                                        w.ex[idx].p = 0;
                                      }
                                    });
                                  }}
                                  className="w-full min-h-[40px] bg-[#211312] border border-[#3b1b18] rounded-lg px-2 py-1 text-center text-[#d9ac3c] font-bold tabular-nums"
                                />
                              </div>
                            )}

                            <div className="sm:col-span-2">
                              <label className="block text-[10px] text-[#ab9a86] mb-1">RPE</label>
                              <input
                                type="number"
                                step="0.5"
                                min="5"
                                max="10"
                                inputMode="decimal"
                                value={ex.r || (isCardio || isMobility ? 7 : 8)}
                                onChange={(e) =>
                                  updateCurrentBuilderWeek((w) => {
                                    w.ex[idx].r = Number(e.target.value) || 8;
                                  })
                                }
                                className="w-full min-h-[40px] bg-[#211312] border border-[#3b1b18] rounded-lg px-2 py-1 text-center text-[#f2e8d2] tabular-nums"
                              />
                            </div>

                            <div className="sm:col-span-2">
                              <label className="block text-[10px] text-[#ab9a86] mb-1">Descanso</label>
                              <select
                                value={ex.restSec || 0}
                                onChange={(e) =>
                                  updateCurrentBuilderWeek((w) => {
                                    const v = Number(e.target.value) || 0;
                                    if (v > 0) w.ex[idx].restSec = v;
                                    else delete w.ex[idx].restSec;
                                  })
                                }
                                className="w-full min-h-[40px] bg-[#211312] border border-[#3b1b18] rounded-lg px-2 py-1 text-[11px] text-[#f2e8d2] tabular-nums"
                              >
                                <option value={0}>Auto</option>
                                {REST_TIME_PRESETS.map((sec) => (
                                  <option key={sec} value={sec}>
                                    {formatRestDuration(sec)}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className={isMobility ? 'col-span-2 sm:col-span-4' : 'sm:col-span-2'}>
                              <label className="block text-[10px] text-[#ab9a86] mb-1">Método</label>
                              <select
                                value={ex.method || 'Tradicional'}
                                onChange={(e) =>
                                  updateCurrentBuilderWeek((w) => {
                                    const mId = e.target.value as TrainingMethodology;
                                    w.ex[idx].method = mId;
                                    const meta = METHODOLOGIES.find((m) => m.id === mId);
                                    if (meta?.defaultDetail) {
                                      w.ex[idx].methodDetail = meta.defaultDetail;
                                    }
                                  })
                                }
                                className="w-full min-h-[40px] bg-[#211312] border border-[#3b1b18] rounded-lg px-2 py-1 text-[11px] text-[#f2e8d2]"
                              >
                                {METHODOLOGIES.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.shortLabel}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {/* Mobile-Friendly Searchable Quick Add Exercise Bar */}
                    <div className="p-3 rounded-xl bg-[#150c0c] border border-dashed border-[#d9ac3c]/45 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[#d9ac3c]">
                          + Adicionar Exercício ao Treino {builderTab}
                        </span>
                      </div>

                      <div className="relative">
                        <Search className="w-4 h-4 text-[#ab9a86] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={exSearch}
                          onChange={(e) => setExSearch(e.target.value)}
                          placeholder="Buscar exercício por nome ou grupo..."
                          className="w-full min-h-[42px] bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl pl-9 pr-8 py-2 text-xs text-[#f2e8d2] focus:outline-none"
                        />
                        {exSearch && (
                          <button
                            type="button"
                            onClick={() => setExSearch('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                        {(['all', 'Pernas', 'Peito', 'Costas', 'Ombros', 'Braços', 'Core', 'Cardio', 'Mobilidade', 'RPG'] as const).map(
                          (grp) => (
                            <button
                              key={grp}
                              type="button"
                              onClick={() => setExGroupFilter(grp)}
                              className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-semibold border flex-none cursor-pointer ${
                                exGroupFilter === grp
                                  ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                  : 'bg-[#211312] text-[#ab9a86] border-[#3b1b18]'
                              }`}
                            >
                              {grp === 'all' ? 'Todos' : grp}
                            </button>
                          )
                        )}
                      </div>

                      {(() => {
                        const q = exSearch.trim().toLowerCase();
                        const matched = store.lib
                          .filter((item) => {
                            if (exGroupFilter !== 'all' && item.g !== exGroupFilter) return false;
                            if (q && !item.n.toLowerCase().includes(q) && !item.g.toLowerCase().includes(q)) {
                              return false;
                            }
                            return true;
                          })
                          .slice(0, 12);

                        return (
                          <div className="space-y-1 max-h-44 overflow-y-auto pr-0.5">
                            {matched.map((libEx) => (
                              <button
                                key={libEx.n}
                                type="button"
                                onClick={() => {
                                  const isPwr = isPowerliftingExercise(libEx.n);
                                  const isCardio = isCardioExercise(libEx.n, store.lib);
                                  const isMob = libEx.g === 'Mobilidade';
                                  const isRpg = libEx.g === 'RPG';
                                  const mobMode = libEx.mobilityMode || 'reps';
                                  const newItem: ExerciseSetItem = {
                                    d: builderTab,
                                    n: libEx.n,
                                    sr: isPwr
                                      ? '4x5'
                                      : isCardio
                                      ? '20min'
                                      : isRpg
                                      ? '3x45s'
                                      : isMob
                                      ? mobMode === 'isometria'
                                        ? '3x30s'
                                        : '3x10'
                                      : '3x12',
                                    p: isPwr ? currentWeek.p || 75 : 0,
                                    k: isPwr || isCardio || isMob || isRpg ? 0 : 25,
                                    r: isCardio || isMob || isRpg ? 7 : currentWeek.r || 8,
                                    wu: isPwr ? 1 : 0,
                                    ...(isMob
                                      ? {
                                          mobilityMode: mobMode,
                                          stretchType: libEx.stretchType || 'dinamico',
                                        }
                                      : {}),
                                    ...(isRpg && libEx.rpgChain
                                      ? { rpgChain: libEx.rpgChain, mobilityMode: 'isometria' }
                                      : {}),
                                    ...(libEx.defaultRestSec ? { restSec: libEx.defaultRestSec } : {}),
                                    method: libEx.defaultMethod || (isRpg ? 'Pausa Isométrica' : 'Tradicional'),
                                    ...(libEx.defaultMethodDetail
                                      ? { methodDetail: libEx.defaultMethodDetail }
                                      : {}),
                                  };
                                  updateCurrentBuilderWeek((w) => {
                                    w.ex.push(newItem);
                                  });
                                }}
                                className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] flex items-center justify-between gap-2 text-left cursor-pointer"
                              >
                                <div className="min-w-0">
                                  <span className="font-semibold text-[#f2e8d2] block truncate">
                                    {libEx.n}
                                  </span>
                                  <span className="text-[10px] text-[#ab9a86]">
                                    {libEx.g}
                                    {libEx.g === 'Mobilidade'
                                      ? ` · ${
                                          libEx.mobilityMode === 'isometria' ? 'Isometria' : 'Séries/Reps'
                                        } · ${libEx.stretchType === 'estatico' ? 'Estático' : 'Dinâmico'}`
                                      : libEx.g === 'RPG' && libEx.rpgChain
                                      ? ` · ${libEx.rpgChain.replace('_', ' ')}`
                                      : ''}
                                  </span>
                                </div>
                                <span className="px-2.5 py-1 rounded-lg bg-[#d9ac3c]/15 border border-[#d9ac3c]/40 text-[#d9ac3c] font-bold text-[11px] flex-none">
                                  + Adicionar
                                </span>
                              </button>
                            ))}
                            {matched.length === 0 && (
                              <p className="text-center text-[#ab9a86] py-2">
                                Nenhum exercício encontrado.
                              </p>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              </div>

              {/* Sticky Footer Save */}
              <div className="shrink-0 flex items-center justify-end gap-2 px-4 py-3 sm:px-5 border-t border-[#3b1b18] bg-[#1a0f0e] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <button
                  type="button"
                  onClick={() => setIsBuilderOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 sm:flex-none min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold hover:brightness-110 flex items-center justify-center gap-1.5 shadow-md cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{editingTemplateId ? 'Salvar Alterações' : 'Salvar Modelo'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Apply Template Modal */}
      <ApplyTemplateModal
        isOpen={Boolean(applyingTemplate)}
        store={store}
        template={applyingTemplate}
        onClose={() => setApplyingTemplate(null)}
        onUpdateStore={onUpdateStore}
        onApplied={(studentId, mode, weeksAdded, targetCount = 1) => {
          if (targetCount > 1) {
            showToast(
              `${weeksAdded} semana(s) ${
                mode === 'append' ? 'adicionadas ao final' : 'aplicadas'
              } individualmente em ${targetCount} alunos!`
            );
            return;
          }
          const stName = store.students.find((s) => s.id === studentId)?.name || 'aluno';
          showToast(
            `${weeksAdded} semana(s) ${
              mode === 'append' ? 'adicionadas ao final de' : 'aplicadas em'
            } ${stName}!`
          );
        }}
      />
    </div>
  );
};
