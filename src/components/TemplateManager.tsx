import React, { useState } from 'react';
import {
  TeamStore,
  WorkoutTemplate,
  WeekPeriod,
  ExerciseSetItem,
  Modality,
  PhaseType,
  TrainingMethodology,
} from '../types';
import {
  METHODOLOGIES,
  sanitizeTemplateWeeks,
  isPowerliftingExercise,
  iso,
  uid,
  genWeeks,
} from '../utils/calc';
import { saveStore } from '../utils/storage';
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
  const [quickAddExName, setQuickAddExName] = useState<string>(store.lib[0]?.n || 'Agachamento');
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
    setQuickAddExName(store.lib[0]?.n || 'Agachamento');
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
    setQuickAddExName(store.lib[0]?.n || 'Agachamento');
    setImportStudentId('');
    setIsBuilderOpen(true);
  };

  const handleDuplicateTemplate = (tpl: WorkoutTemplate) => {
    const today = iso(new Date());
    const copy: WorkoutTemplate = {
      ...tpl,
      id: `tpl_${uid()}`,
      name: `${tpl.name} (Cópia)`,
      weeks: sanitizeTemplateWeeks(tpl.weeks),
      createdAt: today,
      updatedAt: today,
    };
    const updatedStore: TeamStore = {
      ...store,
      templates: [copy, ...templates],
    };
    saveStore(updatedStore);
    onUpdateStore(updatedStore);
    showToast(`Template "${tpl.name}" duplicado com sucesso.`);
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
    const updatedStore: TeamStore = {
      ...store,
      templates: templates.filter((t) => t.id !== tpl.id),
    };
    saveStore(updatedStore);
    onUpdateStore(updatedStore);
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

    let nextTemplates: WorkoutTemplate[];
    if (editingTemplateId) {
      nextTemplates = templates.map((t) =>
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
      nextTemplates = [created, ...templates];
    }

    const updatedStore: TeamStore = { ...store, templates: nextTemplates };
    saveStore(updatedStore);
    onUpdateStore(updatedStore);
    setIsBuilderOpen(false);
    showToast(
      editingTemplateId
        ? `Estrutura "${cleanName}" atualizada.`
        : `Estrutura "${cleanName}" salva na biblioteca.`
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
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="card-viking w-full max-w-3xl max-h-[92vh] flex flex-col border-[#d9ac3c] shadow-2xl overflow-hidden">
            {/* Builder Header */}
            <div className="p-4 sm:p-5 border-b border-[#3b1b18] bg-[#1a0f0e] flex items-center justify-between gap-3">
              <div>
                <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c]">
                  {editingTemplateId ? 'Editar Estrutura de Treino' : 'Nova Estrutura de Treino'}
                </h3>
                <p className="text-[11px] text-[#ab9a86]">
                  Configure divisão, semanas, cargas base e metodologias reutilizáveis.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsBuilderOpen(false)}
                className="p-1.5 rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#3b1b18] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTemplate} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
              {/* Quick Import From Student Strip */}
              {store.students.length > 0 && (
                <div className="p-3 rounded-xl bg-[#1a100e] border border-[#3b1b18] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[#d9ac3c] font-semibold">
                    <Download className="w-4 h-4" />
                    <span>Importar estrutura de um aluno existente:</span>
                  </div>
                  <select
                    value={importStudentId}
                    onChange={(e) => handleImportFromStudent(e.target.value)}
                    className="bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-3 py-1.5 text-xs text-[#f2e8d2] focus:outline-none cursor-pointer"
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
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-6">
                  <label className="block text-[#ab9a86] font-semibold mb-1">
                    Nome da Estrutura
                  </label>
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="Ex: Powerlifting Acumulação 4 Semanas"
                    required
                    className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-[#ab9a86] font-semibold mb-1">Modalidade</label>
                  <select
                    value={draftModality}
                    onChange={(e) => setDraftModality(e.target.value as Modality)}
                    className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] focus:outline-none"
                  >
                    {MODALITIES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-[#ab9a86] font-semibold mb-1">Semanas</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={draftWeeks.length}
                    onChange={(e) => handleChangeWeeksCount(parseInt(e.target.value) || 1)}
                    className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] text-center font-bold tabular-nums focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-8">
                  <label className="block text-[#ab9a86] font-semibold mb-1">
                    Descrição / Objetivo do Bloco
                  </label>
                  <input
                    type="text"
                    value={draftDescription}
                    onChange={(e) => setDraftDescription(e.target.value)}
                    placeholder="Ex: Bloco de transição pós-competição ou base para novos alunos"
                    className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label className="block text-[#ab9a86] font-semibold mb-1">Fase Principal</label>
                  <select
                    value={draftPhase}
                    onChange={(e) => setDraftPhase(e.target.value as PhaseType)}
                    className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none"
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
                  <div className="flex flex-wrap gap-1.5">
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
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer tabular-nums transition-colors ${
                          builderWeekIdx === idx
                            ? 'bg-[#d9ac3c] text-black'
                            : 'bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                        }`}
                      >
                        Semana {idx + 1} · {w.p}%
                      </button>
                    ))}
                  </div>

                  {draftWeeks.length > 1 && (
                    <button
                      type="button"
                      onClick={handleReplicateWeekOne}
                      className="text-[11px] text-[#d9ac3c] hover:underline font-semibold cursor-pointer"
                    >
                      Replicar exercícios da S1 para todas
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
                      className="w-full bg-[#150c0c] border border-[#3b1b18] rounded-lg px-2 py-1.5 text-xs text-[#f2e8d2]"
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
                      className="w-full bg-[#150c0c] border border-[#3b1b18] rounded-lg px-2 py-1.5 text-xs text-[#f2e8d2] text-center tabular-nums"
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
                      className="w-full bg-[#150c0c] border border-[#3b1b18] rounded-lg px-2 py-1.5 text-xs text-[#f2e8d2] text-center tabular-nums"
                    />
                  </div>
                </div>

                {/* Split Tabs A B C D E */}
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#3b1b18]/70">
                  {SPLIT_LETTERS.map((L) => {
                    const enabled = currentWeek.tr.includes(L);
                    const isActive = builderTab === L;
                    if (enabled) {
                      return (
                        <button
                          key={L}
                          type="button"
                          onClick={() => setBuilderTab(L)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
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
                        className="px-2.5 py-1.5 rounded-lg text-xs border border-dashed border-[#3b1b18] text-[#d9ac3c] hover:border-[#d9ac3c] cursor-pointer"
                      >
                        + {L}
                      </button>
                    );
                  })}
                </div>

                {/* Exercises inside current tab */}
                <div className="space-y-2">
                  {currentTabExercises.map(({ ex, idx }) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] grid grid-cols-12 gap-2 items-center"
                    >
                      <div className="col-span-12 sm:col-span-4 font-bold text-[#f2e8d2] truncate">
                        {ex.n}
                      </div>
                      <div className="col-span-4 sm:col-span-2">
                        <input
                          type="text"
                          value={ex.sr}
                          onChange={(e) =>
                            updateCurrentBuilderWeek((w) => {
                              w.ex[idx].sr = e.target.value;
                            })
                          }
                          placeholder="4x8"
                          className="w-full bg-[#211312] border border-[#3b1b18] rounded px-2 py-1 text-center text-[#f2e8d2] tabular-nums"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-2">
                        <input
                          type="number"
                          value={ex.p > 0 ? ex.p : ex.k}
                          onChange={(e) => {
                            const val = Number(e.target.value) || 0;
                            updateCurrentBuilderWeek((w) => {
                              if (isPowerliftingExercise(ex.n) && ex.p > 0) {
                                w.ex[idx].p = val;
                              } else {
                                w.ex[idx].k = val;
                              }
                            });
                          }}
                          title={ex.p > 0 ? '%1RM' : 'Carga (kg)'}
                          className="w-full bg-[#211312] border border-[#3b1b18] rounded px-2 py-1 text-center text-[#d9ac3c] font-bold tabular-nums"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-3">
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
                          className="w-full bg-[#211312] border border-[#3b1b18] rounded px-2 py-1 text-[11px] text-[#f2e8d2]"
                        >
                          {METHODOLOGIES.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.shortLabel}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-12 sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            updateCurrentBuilderWeek((w) => {
                              w.ex.splice(idx, 1);
                            })
                          }
                          className="p-1 rounded text-[#c0261c] hover:bg-[#c0261c]/20 cursor-pointer"
                          title="Remover exercício"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}

                  {/* Quick Add Exercise Bar */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <select
                      value={quickAddExName}
                      onChange={(e) => setQuickAddExName(e.target.value)}
                      className="flex-1 min-w-[180px] bg-[#211312] border border-[#3b1b18] rounded-lg px-2.5 py-1.5 text-xs text-[#f2e8d2]"
                    >
                      {store.lib.map((ex) => (
                        <option key={ex.n} value={ex.n}>
                          {ex.n} ({ex.g})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const libEx = store.lib.find((l) => l.n === quickAddExName);
                        const isPwr = isPowerliftingExercise(quickAddExName);
                        const newItem: ExerciseSetItem = {
                          d: builderTab,
                          n: quickAddExName,
                          sr: isPwr ? '4x5' : '3x12',
                          p: isPwr ? currentWeek.p || 75 : 0,
                          k: isPwr ? 0 : 25,
                          r: currentWeek.r || 8,
                          wu: isPwr ? 1 : 0,
                          method: libEx?.defaultMethod || 'Tradicional',
                          ...(libEx?.defaultMethodDetail
                            ? { methodDetail: libEx.defaultMethodDetail }
                            : {}),
                        };
                        updateCurrentBuilderWeek((w) => {
                          w.ex.push(newItem);
                        });
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#211312] border border-[#d9ac3c] text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black font-bold text-xs cursor-pointer whitespace-nowrap"
                    >
                      + Adicionar ao Treino {builderTab}
                    </button>
                  </div>
                </div>
              </div>

              {/* Footer Save */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#3b1b18]">
                <button
                  type="button"
                  onClick={() => setIsBuilderOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold hover:brightness-110 flex items-center gap-1.5 shadow-md cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{editingTemplateId ? 'Salvar Alterações' : 'Salvar Estrutura'}</span>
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
        onApplied={(studentId, mode, weeksAdded) => {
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
