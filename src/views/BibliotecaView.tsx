import React, { useState } from 'react';
import { ExerciseLibraryItem, MuscleGroup, TeamStore, TrainingMethodology } from '../types';
import { saveStore } from '../utils/storage';
import { METHODOLOGIES, getRecommendedMethodologies } from '../utils/calc';
import { Plus, Play, Camera, Film, Edit, Trash2, Flame, X, Check, Dumbbell, Layers } from 'lucide-react';
import { TemplateManager } from '../components/TemplateManager';

interface BibliotecaViewProps {
  store: TeamStore;
  readOnly: boolean;
  onUpdateStore: (newStore: TeamStore) => void;
  onOpenVideoPlayer: (name: string) => void;
  onOpenVideoEdit: (name: string) => void;
  onOpenImageZoom: (name: string) => void;
}

const MUSCLE_GROUPS: MuscleGroup[] = [
  'Pernas',
  'Peito',
  'Costas',
  'Ombros',
  'Braços',
  'Core',
  'Cardio',
];

export const BibliotecaView: React.FC<BibliotecaViewProps> = ({
  store,
  readOnly,
  onUpdateStore,
  onOpenVideoPlayer,
  onOpenVideoEdit,
  onOpenImageZoom,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'exercicios' | 'templates'>('exercicios');
  const [newExName, setNewExName] = useState('');
  const [newExGroup, setNewExGroup] = useState<MuscleGroup>('Pernas');
  const [newExMethods, setNewExMethods] = useState<TrainingMethodology[]>([
    'Tradicional',
    'Drop Set',
    'Cluster Set',
    'Bi-Set / Super-Set',
  ]);
  const [editingMethodEx, setEditingMethodEx] = useState<ExerciseLibraryItem | null>(null);
  const [draftDefaultMethod, setDraftDefaultMethod] = useState<TrainingMethodology>('Tradicional');
  const [draftDefaultDetail, setDraftDefaultDetail] = useState<string>('');
  const [draftMethodOptions, setDraftMethodOptions] = useState<TrainingMethodology[]>([]);

  const openMethodModal = (ex: ExerciseLibraryItem) => {
    const rec = getRecommendedMethodologies(ex);
    const defMethod = ex.defaultMethod || 'Tradicional';
    const defMeta = METHODOLOGIES.find((m) => m.id === defMethod);
    setEditingMethodEx(ex);
    setDraftDefaultMethod(defMethod);
    setDraftDefaultDetail(ex.defaultMethodDetail ?? defMeta?.defaultDetail ?? '');
    setDraftMethodOptions(rec);
  };

  const handleSaveExerciseMethods = () => {
    if (!editingMethodEx) return;
    const ensuredOptions = draftMethodOptions.includes(draftDefaultMethod)
      ? draftMethodOptions
      : [draftDefaultMethod, ...draftMethodOptions];

    const updatedLib = store.lib.map((ex) => {
      if (ex.n !== editingMethodEx.n) return ex;
      const { defaultMethodDetail: _removed, ...rest } = ex;
      return {
        ...rest,
        defaultMethod: draftDefaultMethod,
        ...(draftDefaultDetail.trim()
          ? { defaultMethodDetail: draftDefaultDetail.trim() }
          : {}),
        methodOptions: ensuredOptions,
      };
    });

    const updatedStore = { ...store, lib: updatedLib };
    saveStore(updatedStore);
    onUpdateStore(updatedStore);
    setEditingMethodEx(null);
  };

  const processImage = (file: File, callback: (url: string) => void) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 600;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        callback(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleAddExercise = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newExName.replace(/['"<>]/g, '').trim();
    if (!name || store.lib.some((ex) => ex.n === name)) return;

    const newItem: ExerciseLibraryItem = {
      n: name,
      g: newExGroup,
      defaultMethod: 'Tradicional',
      methodOptions: newExMethods.length > 0 ? newExMethods : ['Tradicional'],
    };

    const updatedStore = {
      ...store,
      lib: [...store.lib, newItem],
    };

    saveStore(updatedStore);
    onUpdateStore(updatedStore);
    setNewExName('');
  };

  const handleSetImage = (name: string, file: File) => {
    processImage(file, (url) => {
      const updatedLib = store.lib.map((ex) => (ex.n === name ? { ...ex, im: url } : ex));
      const updatedStore = { ...store, lib: updatedLib };
      saveStore(updatedStore);
      onUpdateStore(updatedStore);
    });
  };

  const handleRenameExercise = (name: string) => {
    if (['Agachamento', 'Supino', 'Terra'].includes(name)) {
      alert('Os exercícios principais de competição não podem ser renomeados.');
      return;
    }

    const newName = prompt('Novo nome do exercício:', name);
    if (!newName) return;
    const cleanName = newName.replace(/['"<>]/g, '').trim();
    if (!cleanName || store.lib.some((ex) => ex.n === cleanName)) return;

    const updatedLib = store.lib.map((ex) => (ex.n === name ? { ...ex, n: cleanName } : ex));

    // Update in all student workout weeks
    const updatedStudents = store.students.map((s) => ({
      ...s,
      weeks: s.weeks.map((w) => ({
        ...w,
        ex: w.ex.map((x) => (x.n === name ? { ...x, n: cleanName } : x)),
      })),
    }));

    const updatedStore = { ...store, lib: updatedLib, students: updatedStudents };
    saveStore(updatedStore);
    onUpdateStore(updatedStore);
  };

  const handleDeleteExercise = (name: string) => {
    if (confirm(`Remover "${name}" da biblioteca de exercícios?`)) {
      const updatedLib = store.lib.filter((ex) => ex.n !== name);
      const updatedStore = { ...store, lib: updatedLib };
      saveStore(updatedStore);
      onUpdateStore(updatedStore);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Workspace Tab Switcher: Exercícios vs Estruturas de Treino (Templates) */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-1.5 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
        <div className="grid grid-cols-2 sm:flex items-center gap-1.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveSubTab('exercicios')}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
              activeSubTab === 'exercicios'
                ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] shadow-md'
                : 'text-[#ab9a86] hover:text-[#f2e8d2]'
            }`}
          >
            <Dumbbell className="w-4 h-4" />
            <span>Exercícios ({store.lib.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('templates')}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
              activeSubTab === 'templates'
                ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] shadow-md'
                : 'text-[#ab9a86] hover:text-[#f2e8d2]'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Estruturas / Templates ({(store.templates || []).length})</span>
          </button>
        </div>
        <span className="hidden md:block text-[11px] text-[#ab9a86] pr-3">
          {activeSubTab === 'exercicios'
            ? 'Catálogo de movimentos, mídias e metodologias padrão'
            : 'Estruturas reutilizáveis para novos alunos e blocos de transição'}
        </span>
      </div>

      {activeSubTab === 'templates' ? (
        <TemplateManager
          store={store}
          readOnly={readOnly}
          onUpdateStore={onUpdateStore}
        />
      ) : (
        <>
          {/* Create Exercise Form */}
          {!readOnly && (
            <div className="card-viking p-5 space-y-3">
              <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
                Novo Exercício na Biblioteca
              </h3>
          <form onSubmit={handleAddExercise} className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                placeholder="Nome do exercício (ex: Cadeira Adutora)"
                value={newExName}
                onChange={(e) => setNewExName(e.target.value)}
                className="flex-1 min-w-[200px] bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                required
              />
              <select
                value={newExGroup}
                onChange={(e) => setNewExGroup(e.target.value as MuscleGroup)}
                className="bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
              >
                {MUSCLE_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 flex items-center gap-1 shadow-md cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Adicionar
              </button>
            </div>

            <div className="space-y-1.5 pt-1">
              <span className="text-[11px] text-[#ab9a86] font-semibold flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-[#d9ac3c]" />
                Metodologias disponíveis neste exercício:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {METHODOLOGIES.map((m) => {
                  const selected = newExMethods.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        setNewExMethods((prev) =>
                          prev.includes(m.id)
                            ? prev.length > 1
                              ? prev.filter((item) => item !== m.id)
                              : prev
                            : [...prev, m.id]
                        )
                      }
                      style={selected ? { borderColor: m.color, color: m.color } : undefined}
                      className={`px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-all ${
                        selected
                          ? `${m.badgeBg} ring-1 ring-current`
                          : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                      }`}
                    >
                      {m.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          </form>
          <p className="text-xs text-[#ab9a86]">
            Clique em <strong className="text-[#d9ac3c]">Metodologias</strong> em qualquer exercício para definir método padrão, variações permitidas e protocolo.
          </p>
        </div>
      )}

      {/* Muscle Group Sections */}
      {MUSCLE_GROUPS.map((g) => {
        const groupExercises = store.lib.filter((e) => e.g === g);
        if (!groupExercises.length) return null;

        return (
          <div key={g} className="space-y-3">
            <h3 className="font-cinzel text-lg font-bold text-[#d9ac3c] flex items-center gap-2 border-b border-[#3b1b18] pb-1">
              <span>{g}</span>
              <span className="text-xs text-[#ab9a86] font-normal">
                ({groupExercises.length} exercícios)
              </span>
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {groupExercises.map((e) => {
                const methodsForEx = getRecommendedMethodologies(e);
                const nonTradMethods = methodsForEx.filter((m) => m !== 'Tradicional');
                const previewMethods = (nonTradMethods.length > 0 ? nonTradMethods : methodsForEx).slice(0, 2);
                const extraCount = Math.max(0, methodsForEx.length - previewMethods.length);

                return (
                  <div key={e.n} className="card-viking p-3 flex flex-col justify-between space-y-2">
                    {/* Aspect Ratio Box */}
                    <div
                      onClick={() => e.im && onOpenImageZoom(e.n)}
                      className="aspect-4/3 rounded-lg bg-[#211312] border border-[#3b1b18] overflow-hidden flex items-center justify-center cursor-pointer group"
                    >
                      {e.im ? (
                        <img
                          src={e.im}
                          alt={e.n}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                      ) : (
                        <span className="font-cinzel text-3xl text-[#d9ac3c] opacity-60">
                          ᚠ
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <strong className="text-xs font-bold text-[#f2e8d2] truncate block" title={e.n}>
                        {e.n}
                      </strong>

                      {/* Methodology Options Inside Exercise Card */}
                      <button
                        type="button"
                        onClick={() => openMethodModal(e)}
                        className="w-full text-left flex flex-wrap items-center gap-1 group cursor-pointer"
                        title="Ver ou configurar metodologias deste exercício"
                      >
                        {previewMethods.map((mId) => {
                          const meta = METHODOLOGIES.find((m) => m.id === mId);
                          const isDef = e.defaultMethod === mId;
                          return (
                            <span
                              key={mId}
                              style={
                                meta && mId !== 'Tradicional'
                                  ? { borderColor: `${meta.color}66`, color: meta.color }
                                  : undefined
                              }
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold border leading-tight ${
                                meta && mId !== 'Tradicional'
                                  ? meta.badgeBg
                                  : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                              } ${isDef ? 'ring-1 ring-[#d9ac3c]/60' : ''}`}
                            >
                              {meta?.shortLabel || mId}
                            </span>
                          );
                        })}
                        {extraCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-[#150c0c] border border-[#3b1b18] text-[#d9ac3c] group-hover:border-[#d9ac3c]">
                            +{extraCount}
                          </span>
                        )}
                      </button>
                    </div>

                    {/* Action Controls */}
                    <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-[#3b1b18]">
                      {(e.v || e.vf) && (
                        <button
                          onClick={() => onOpenVideoPlayer(e.n)}
                          className="p-1.5 rounded bg-[#d9ac3c] text-black font-bold text-xs cursor-pointer"
                          title="Ver vídeo"
                        >
                          <Play className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openMethodModal(e)}
                        className="p-1.5 rounded border border-[#3b1b18] text-[#d9ac3c] hover:border-[#d9ac3c] cursor-pointer flex items-center gap-1 text-[10px] font-semibold"
                        title={
                          readOnly
                            ? 'Ver opções de metodologias deste exercício'
                            : 'Configurar metodologias deste exercício'
                        }
                      >
                        <Flame className="w-3.5 h-3.5" />
                        {readOnly && <span>Métodos</span>}
                      </button>

                      {!readOnly && (
                        <>
                          <label
                            className="p-1.5 rounded border border-[#3b1b18] text-[#d9ac3c] hover:border-[#d9ac3c] cursor-pointer"
                            title="Carregar foto"
                          >
                            <Camera className="w-3.5 h-3.5" />
                            <input
                              type="file"
                              accept="image/*"
                              hidden
                              onChange={(ev) => {
                                if (ev.target.files?.[0]) handleSetImage(e.n, ev.target.files[0]);
                              }}
                            />
                          </label>

                          <button
                            onClick={() => onOpenVideoEdit(e.n)}
                            className="p-1.5 rounded border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] cursor-pointer"
                            title="Editar vídeo"
                          >
                            <Film className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => handleRenameExercise(e.n)}
                            className="p-1.5 rounded border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] cursor-pointer"
                            title="Renomear"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => handleDeleteExercise(e.n)}
                            className="p-1.5 rounded border border-[#3b1b18] text-[#c0261c] hover:bg-[#c0261c] hover:text-white ml-auto cursor-pointer"
                            title="Excluir"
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
          </div>
        );
      })}

      {/* Per-Exercise Methodologies Modal */}
      {editingMethodEx && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="card-viking w-full max-w-xl max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#3b1b18] pb-3">
              <div>
                <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
                  <Flame className="w-4 h-4" />
                  <span>Metodologias · {editingMethodEx.n}</span>
                </h3>
                <p className="text-xs text-[#ab9a86] mt-0.5">
                  {readOnly
                    ? 'Protocolos e opções de execução recomendadas para este exercício'
                    : 'Defina o método padrão e as metodologias disponíveis ao prescrever este exercício'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMethodEx(null)}
                className="p-1.5 rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#3b1b18] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!readOnly ? (
              <div className="space-y-4 text-xs">
                {/* Default Method */}
                <div className="space-y-1.5">
                  <label className="text-[#d9ac3c] font-bold block">
                    Metodologia Padrão ao Adicionar no Treino
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {METHODOLOGIES.map((m) => {
                      const isSelected = draftDefaultMethod === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setDraftDefaultMethod(m.id);
                            if (!draftMethodOptions.includes(m.id)) {
                              setDraftMethodOptions((prev) => [m.id, ...prev]);
                            }
                            const allKnown = METHODOLOGIES.flatMap((x) => [
                              x.defaultDetail,
                              ...x.protocolPresets,
                            ]);
                            if (!draftDefaultDetail || allKnown.includes(draftDefaultDetail)) {
                              setDraftDefaultDetail(m.defaultDetail || '');
                            }
                          }}
                          style={isSelected ? { borderColor: m.color, color: m.color } : undefined}
                          className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-all ${
                            isSelected
                              ? `${m.badgeBg} ring-1 ring-current shadow-sm`
                              : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                          }`}
                        >
                          {m.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Available Methodologies Toggle */}
                <div className="space-y-1.5 pt-2 border-t border-[#3b1b18]">
                  <div className="flex items-center justify-between">
                    <label className="text-[#d9ac3c] font-bold">
                      Opções de Metodologias neste Exercício
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDraftMethodOptions(METHODOLOGIES.map((m) => m.id))}
                        className="text-[10px] text-[#d9ac3c] hover:underline cursor-pointer font-semibold"
                      >
                        Selecionar todas
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftMethodOptions(
                            getRecommendedMethodologies({
                              n: editingMethodEx.n,
                              g: editingMethodEx.g,
                            })
                          )
                        }
                        className="text-[10px] text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
                      >
                        Sugeridas
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {METHODOLOGIES.map((m) => {
                      const active = draftMethodOptions.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            setDraftMethodOptions((prev) =>
                              prev.includes(m.id)
                                ? prev.length > 1
                                  ? prev.filter((id) => id !== m.id)
                                  : prev
                                : [...prev, m.id]
                            )
                          }
                          className={`px-2.5 py-2 rounded-lg border text-left text-[11px] font-semibold flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#241610] border-[#d9ac3c]/70 text-[#f2e8d2]'
                              : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                          }`}
                        >
                          <span className="truncate">{m.shortLabel}</span>
                          {active && <Check className="w-3.5 h-3.5 text-[#d9ac3c] flex-none" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Default Protocol Instruction */}
                <div className="space-y-1.5 pt-2 border-t border-[#3b1b18]">
                  <label className="text-[#ab9a86] font-semibold block">
                    Protocolo Padrão ({draftDefaultMethod})
                  </label>
                  <input
                    type="text"
                    value={draftDefaultDetail}
                    onChange={(e) => setDraftDefaultDetail(e.target.value)}
                    placeholder={
                      METHODOLOGIES.find((m) => m.id === draftDefaultMethod)?.defaultDetail ||
                      'Instrução de execução padrão...'
                    }
                    className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-3 py-2 text-[#f2e8d2] focus:outline-none"
                  />
                  {(() => {
                    const meta = METHODOLOGIES.find((m) => m.id === draftDefaultMethod);
                    if (!meta || meta.protocolPresets.length === 0) return null;
                    return (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {meta.protocolPresets.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setDraftDefaultDetail(preset)}
                            className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer text-left ${
                              draftDefaultDetail === preset
                                ? 'bg-[#d9ac3c]/20 border-[#d9ac3c] text-[#d9ac3c] font-semibold'
                                : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#3b1b18]">
                  <button
                    type="button"
                    onClick={() => setEditingMethodEx(null)}
                    className="px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-xs font-semibold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveExerciseMethods}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold hover:brightness-110 cursor-pointer"
                  >
                    ✔ Salvar Metodologias
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                {getRecommendedMethodologies(editingMethodEx).map((mId) => {
                  const meta = METHODOLOGIES.find((m) => m.id === mId);
                  if (!meta) return null;
                  const isDef = editingMethodEx.defaultMethod === mId;
                  return (
                    <div
                      key={mId}
                      className={`p-3 rounded-xl border space-y-1 ${meta.badgeBg} ${meta.badgeBorder}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <strong className="font-bold text-sm" style={{ color: meta.color }}>
                          {meta.name}
                        </strong>
                        {isDef && (
                          <span className="px-2 py-0.5 rounded bg-[#d9ac3c] text-black text-[10px] font-bold">
                            Padrão
                          </span>
                        )}
                      </div>
                      <p className="text-[#efe6d2]/90 leading-relaxed">
                        {(isDef && editingMethodEx.defaultMethodDetail) ||
                          meta.defaultDetail ||
                          meta.protocolPresets[0]}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};

