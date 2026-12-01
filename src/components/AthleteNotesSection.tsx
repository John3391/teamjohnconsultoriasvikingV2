import React, { useMemo, useState } from 'react';
import { AthleteNote, AthleteNoteColor, Student, TeamStore } from '../types';
import { formatDateBR, uid } from '../utils/calc';
import { updateStudentInStore } from '../utils/storage';
import {
  ATHLETE_NOTE_COLOR_LIST,
  getAthleteNoteColorMeta,
  getVisibleAthleteNotes,
} from '../utils/athleteNotes';
import { appConfirm, appToast } from './AppDialogHost';
import {
  Check,
  Edit3,
  Eye,
  EyeOff,
  Pin,
  Plus,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';

interface AthleteNotesSectionProps {
  student: Student;
  viewerRole: 'c' | 'a';
  readOnly?: boolean;
  onUpdateStore: (newStore: TeamStore) => void;
  compact?: boolean;
}

export const AthleteNotesSection: React.FC<AthleteNotesSectionProps> = ({
  student,
  viewerRole,
  readOnly = false,
  onUpdateStore,
  compact = false,
}) => {
  const canEdit = viewerRole === 'c' && !readOnly;
  const visibleNotes = useMemo(
    () => getVisibleAthleteNotes(student, viewerRole),
    [student, viewerRole]
  );

  const [colorFilter, setColorFilter] = useState<'all' | AthleteNoteColor>('all');
  const [showForm, setShowForm] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftText, setDraftText] = useState('');
  const [draftColor, setDraftColor] = useState<AthleteNoteColor>('gold');
  const [draftPinned, setDraftPinned] = useState(false);
  const [draftVisible, setDraftVisible] = useState(true);

  const filteredNotes = useMemo(() => {
    if (colorFilter === 'all') return visibleNotes;
    return visibleNotes.filter((n) => n.color === colorFilter);
  }, [visibleNotes, colorFilter]);

  const countByColor = useMemo(() => {
    const counts: Record<AthleteNoteColor, number> = {
      gold: 0,
      green: 0,
      blue: 0,
      amber: 0,
      red: 0,
      purple: 0,
    };
    visibleNotes.forEach((n) => {
      if (counts[n.color] !== undefined) counts[n.color] += 1;
    });
    return counts;
  }, [visibleNotes]);

  // On compact Home view for athletes, hide entirely if no notes are shared yet
  if (compact && viewerRole === 'a' && visibleNotes.length === 0) {
    return null;
  }

  const resetForm = () => {
    setShowForm(false);
    setEditingNoteId(null);
    setDraftTitle('');
    setDraftText('');
    setDraftColor('gold');
    setDraftPinned(false);
    setDraftVisible(true);
  };

  const openNewForm = () => {
    setEditingNoteId(null);
    setDraftTitle('');
    setDraftText('');
    setDraftColor('gold');
    setDraftPinned(false);
    setDraftVisible(true);
    setShowForm(true);
  };

  const openEditForm = (note: AthleteNote) => {
    setEditingNoteId(note.id);
    setDraftTitle(note.title || '');
    setDraftText(note.text);
    setDraftColor(note.color || 'gold');
    setDraftPinned(Boolean(note.pinned));
    setDraftVisible(note.visibleToStudent !== false);
    setShowForm(true);
  };

  const handleSaveNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    const cleanText = draftText.trim();
    if (!cleanText) {
      appToast('Escreva o conteúdo da anotação.', 'error');
      return;
    }

    const nowIso = new Date().toISOString();
    const cleanTitle = draftTitle.trim();

    const updatedStore = updateStudentInStore(
      student.id,
      (s) => {
        const currentNotes = [...(s.athleteNotes || [])];
        if (editingNoteId) {
          s.athleteNotes = currentNotes.map((n) =>
            n.id === editingNoteId
              ? {
                  ...n,
                  title: cleanTitle || undefined,
                  text: cleanText,
                  color: draftColor,
                  pinned: draftPinned,
                  visibleToStudent: draftVisible,
                  updatedAt: nowIso,
                }
              : n
          );
        } else {
          const newNote: AthleteNote = {
            id: `note_${uid()}`,
            ...(cleanTitle ? { title: cleanTitle } : {}),
            text: cleanText,
            color: draftColor,
            pinned: draftPinned,
            visibleToStudent: draftVisible,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          s.athleteNotes = [newNote, ...currentNotes];
        }
      },
      { immediate: true }
    );
    if (updatedStore) onUpdateStore(updatedStore);
    appToast(
      editingNoteId ? 'Anotação atualizada!' : 'Anotação colorida adicionada!',
      'success'
    );
    resetForm();
  };

  const handleTogglePin = (note: AthleteNote) => {
    if (!canEdit) return;
    const updatedStore = updateStudentInStore(
      student.id,
      (s) => {
        s.athleteNotes = (s.athleteNotes || []).map((n) =>
          n.id === note.id
            ? { ...n, pinned: !n.pinned, updatedAt: new Date().toISOString() }
            : n
        );
      },
      { immediate: true }
    );
    if (updatedStore) onUpdateStore(updatedStore);
  };

  const handleToggleVisibility = (note: AthleteNote) => {
    if (!canEdit) return;
    const nextVisible = note.visibleToStudent === false;
    const updatedStore = updateStudentInStore(
      student.id,
      (s) => {
        s.athleteNotes = (s.athleteNotes || []).map((n) =>
          n.id === note.id
            ? { ...n, visibleToStudent: nextVisible, updatedAt: new Date().toISOString() }
            : n
        );
      },
      { immediate: true }
    );
    if (updatedStore) onUpdateStore(updatedStore);
    appToast(
      nextVisible
        ? 'Anotação agora está visível para o atleta.'
        : 'Anotação definida como privada (apenas treinador).',
      'info'
    );
  };

  const handleDeleteNote = async (note: AthleteNote) => {
    if (!canEdit) return;
    const ok = await appConfirm('Deseja excluir esta anotação do atleta?', {
      title: 'Excluir Anotação',
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (!ok) return;
    const updatedStore = updateStudentInStore(
      student.id,
      (s) => {
        s.athleteNotes = (s.athleteNotes || []).filter((n) => n.id !== note.id);
      },
      { immediate: true }
    );
    if (updatedStore) onUpdateStore(updatedStore);
    if (editingNoteId === note.id) resetForm();
    appToast('Anotação removida.', 'info');
  };

  return (
    <section className="card-viking p-4 sm:p-5 space-y-3.5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-[#3b1b18]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40 flex-none">
            <StickyNote className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h3 className="font-cinzel text-sm md:text-base font-bold text-[#d9ac3c]">
              {viewerRole === 'c'
                ? 'Anotações em Cores do Atleta'
                : 'Anotações & Orientações do Treinador'}
            </h3>
            <p className="text-[11px] sm:text-xs text-[#ab9a86]">
              {viewerRole === 'c'
                ? 'Registre observações por cor (lesões, foco técnico, evolução, estratégia) e escolha se aparecem para o atleta.'
                : 'Notas e avisos organizados por cor e prioridade registrados pelo seu treinador.'}
            </p>
          </div>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={() => (showForm ? resetForm() : openNewForm())}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold hover:brightness-110 flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
          >
            {showForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{showForm ? 'Fechar' : 'Nova Anotação'}</span>
          </button>
        )}
      </div>

      {/* Add / Edit Note Form */}
      {canEdit && showForm && (
        <form
          onSubmit={handleSaveNote}
          className="p-4 rounded-xl bg-[#160d0d] border border-[#d9ac3c]/50 space-y-3 animate-fade-in"
        >
          <div className="flex items-center justify-between gap-2">
            <strong className="text-xs font-bold text-[#d9ac3c]">
              {editingNoteId ? 'Editar Anotação Colorida' : 'Nova Anotação Colorida'}
            </strong>
            <button
              type="button"
              onClick={resetForm}
              className="text-xs text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
            >
              Cancelar
            </button>
          </div>

          {/* Color Palette Picker */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-semibold text-[#ab9a86] block">
              Cor da Anotação
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {ATHLETE_NOTE_COLOR_LIST.map((c) => {
                const selected = draftColor === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setDraftColor(c.id)}
                    className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-2 cursor-pointer transition-all ${
                      selected
                        ? `${c.badgeClass} ring-1 ring-white/25`
                        : 'bg-[#120a0a] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                    }`}
                  >
                    <span className={`w-3 h-3 rounded-full flex-none ${c.dotClass}`} />
                    <span className="truncate">{c.label}</span>
                    {selected && <Check className="w-3.5 h-3.5 ml-auto shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <input
              type="text"
              maxLength={80}
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder="Título curto (opcional · ex: Foco no Supino, Dor lombar)"
              className="w-full bg-[#0f0808] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] placeholder:text-[#ab9a86]/50 focus:outline-none"
            />
            <textarea
              rows={3}
              maxLength={1000}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder="Escreva a anotação sobre o atleta..."
              className="w-full bg-[#0f0808] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] placeholder:text-[#ab9a86]/50 focus:outline-none resize-y"
              required
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setDraftPinned((prev) => !prev)}
                className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  draftPinned
                    ? 'bg-[#d9ac3c]/20 border-[#d9ac3c]/60 text-[#d9ac3c]'
                    : 'bg-[#120a0a] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                <Pin className="w-3 h-3" />
                <span>{draftPinned ? 'Fixada no topo' : 'Fixar no topo'}</span>
              </button>

              <button
                type="button"
                onClick={() => setDraftVisible((prev) => !prev)}
                className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  draftVisible
                    ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                    : 'bg-[#120a0a] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                {draftVisible ? (
                  <Eye className="w-3 h-3" />
                ) : (
                  <EyeOff className="w-3 h-3" />
                )}
                <span>{draftVisible ? 'Visível p/ atleta' : 'Privada (só treinador)'}</span>
              </button>
            </div>

            <button
              type="submit"
              className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold hover:brightness-110 flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{editingNoteId ? 'Salvar Alteração' : 'Salvar Anotação'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Color Filter Strip */}
      {visibleNotes.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setColorFilter('all')}
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
              colorFilter === 'all'
                ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
            }`}
          >
            Todas ({visibleNotes.length})
          </button>
          {ATHLETE_NOTE_COLOR_LIST.filter((c) => countByColor[c.id] > 0).map((c) => {
            const active = colorFilter === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setColorFilter(active ? 'all' : c.id)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  active
                    ? `${c.badgeClass}`
                    : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                <span className={`w-2.5 h-2.5 rounded-full ${c.dotClass}`} />
                <span>
                  {c.label} ({countByColor[c.id]})
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Notes List */}
      {filteredNotes.length === 0 ? (
        <div className="p-5 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-center text-xs text-[#ab9a86]">
          {visibleNotes.length === 0
            ? viewerRole === 'c'
              ? 'Nenhuma anotação colorida registrada para este atleta ainda. Clique em "Nova Anotação" para criar.'
              : 'Nenhuma anotação do treinador disponível no momento.'
            : 'Nenhuma anotação encontrada para a cor selecionada.'}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredNotes.map((note) => {
            const meta = getAthleteNoteColorMeta(note.color);
            const displayDate = (note.updatedAt || note.createdAt || '').slice(0, 10);
            const isShared = note.visibleToStudent !== false;
            return (
              <div
                key={note.id}
                className={`relative overflow-hidden rounded-xl border p-3.5 pl-4 transition-all ${meta.cardClass}`}
              >
                {/* Left Colored Accent Strip */}
                <span
                  aria-hidden="true"
                  className={`absolute left-0 top-0 bottom-0 w-1.5 ${meta.accentBarClass}`}
                />

                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-bold ${meta.badgeClass}`}
                    >
                      <span className={`w-2 h-2 rounded-full ${meta.dotClass}`} />
                      <span>{meta.label}</span>
                    </span>

                    {note.pinned && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#d9ac3c]/15 border border-[#d9ac3c]/40 text-[10px] font-bold text-[#d9ac3c]">
                        <Pin className="w-2.5 h-2.5" />
                        <span>Fixada</span>
                      </span>
                    )}

                    {viewerRole === 'c' && (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${
                          isShared
                            ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                            : 'bg-[#120a0a] border-[#3b1b18] text-[#ab9a86]'
                        }`}
                      >
                        {isShared ? (
                          <Eye className="w-2.5 h-2.5" />
                        ) : (
                          <EyeOff className="w-2.5 h-2.5" />
                        )}
                        <span>{isShared ? 'Visível p/ Atleta' : 'Privada'}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    {displayDate && (
                      <span className="text-[10px] text-[#ab9a86] tabular-nums mr-1">
                        {formatDateBR(displayDate)}
                      </span>
                    )}
                    {canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleTogglePin(note)}
                          title={note.pinned ? 'Desafixar' : 'Fixar no topo'}
                          aria-label={note.pinned ? 'Desafixar anotação' : 'Fixar anotação'}
                          className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
                            note.pinned
                              ? 'bg-[#d9ac3c]/20 border-[#d9ac3c]/50 text-[#d9ac3c]'
                              : 'bg-[#120a0a]/60 border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                          }`}
                        >
                          <Pin className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleVisibility(note)}
                          title={
                            isShared
                              ? 'Tornar privada (ocultar do atleta)'
                              : 'Tornar visível para o atleta'
                          }
                          aria-label="Alternar visibilidade para atleta"
                          className="p-1.5 rounded-lg bg-[#120a0a]/60 border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer transition-colors"
                        >
                          {isShared ? (
                            <Eye className="w-3.5 h-3.5 text-emerald-300" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditForm(note)}
                          title="Editar anotação"
                          aria-label="Editar anotação"
                          className="p-1.5 rounded-lg bg-[#120a0a]/60 border border-[#3b1b18] text-[#ab9a86] hover:text-[#d9ac3c] cursor-pointer transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteNote(note)}
                          title="Excluir anotação"
                          aria-label="Excluir anotação"
                          className="p-1.5 rounded-lg bg-[#120a0a]/60 border border-[#3b1b18] text-[#ab9a86] hover:text-[#f87171] cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {note.title && (
                  <h4 className="text-xs sm:text-sm font-bold text-[#f2e8d2] mt-2">
                    {note.title}
                  </h4>
                )}
                <p className="text-xs text-[#f2e8d2]/90 whitespace-pre-line leading-relaxed mt-1">
                  {note.text}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
