import React, { useEffect, useMemo, useState } from 'react';
import { Student, Modality, TeamStore, PowerliftingDivision, AthleteNoteColor } from '../types';
import { LIFTS, hashPassword, uid, genWeeks, instantiateTemplateWeeks, POWERLIFTING_DIVISIONS, getDivisionMeta, iso, formatDateBR, getPaymentStatus } from '../utils/calc';
import {
  deleteStudentFromStore,
  getLatestStore,
  saveStore,
  updateStudentInStore,
  generateStudentAccessToken,
  buildStudentDirectAccessUrl,
  syncAllStudentsForTransfer,
  flushPendingStoreSync,
  normalizeStudentUsername,
  normalizePersonName,
} from '../utils/storage';
import { IMAGE_ACCEPT_ATTR, compressImageToDataUrl } from '../utils/imageUpload';
import { recordLoadAssessment } from '../utils/performance';
import { Plus, Camera, Edit, Trash2, Calendar, TrendingUp, X, Target, Layers, AlertTriangle, Clock, Tag, Search, Link2, RefreshCw, ClipboardCheck, KeyRound, Phone, Check, Smartphone, CloudUpload, Loader2, StickyNote } from 'lucide-react';
import { ApplyTemplateModal } from '../components/ApplyTemplateModal';
import { StudentPasswordResetModal } from '../components/StudentPasswordResetModal';
import { StudentPasswordsDirectoryModal } from '../components/StudentPasswordsDirectoryModal';
import { MobileTransferModal } from '../components/MobileTransferModal';
import { AthleteNotesSection } from '../components/AthleteNotesSection';
import { ATHLETE_NOTE_COLOR_LIST, getAthleteNoteColorMeta, sortAthleteNotes } from '../utils/athleteNotes';
import { appConfirm, appToast } from '../components/AppDialogHost';

const PRESET_STUDENT_TAGS = [
  'Hipertrofia',
  'Força',
  'Iniciante',
  'Intermediário',
  'Avançado',
  'Powerlifting',
  'Competidor',
  'Recomposição',
  'Online',
];

interface AlunosViewProps {
  store: TeamStore;
  readOnly: boolean;
  initialEditStudentId?: string | null;
  onClearInitialEditStudentId?: () => void;
  onUpdateStore: (newStore: TeamStore) => void;
  onSelectStudent: (id: string, view: 'per' | 'evol' | 'perfil') => void;
}

export const AlunosView: React.FC<AlunosViewProps> = ({
  store,
  readOnly,
  initialEditStudentId,
  onClearInitialEditStudentId,
  onUpdateStore,
  onSelectStudent,
}) => {
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTagFilter, setSelectedTagFilter] = useState<string>('all');
  const [selectedModalityFilter, setSelectedModalityFilter] = useState<string>('all');
  const [selectedNoteColorFilter, setSelectedNoteColorFilter] = useState<'all' | AthleteNoteColor>('all');
  const [notesModalStudentId, setNotesModalStudentId] = useState<string | null>(null);

  // New Student state
  const [newName, setNewName] = useState('');
  const [newMod, setNewMod] = useState<Modality>('Powerlifting');
  const [newDivision, setNewDivision] = useState<PowerliftingDivision>('raw_joelheira');
  const [newRm, setNewRm] = useState<Record<string, number>>({
    Agachamento: 100,
    Supino: 70,
    Terra: 120,
  });
  const [newPhoto, setNewPhoto] = useState<string | null>(null);
  const [newTemplateId, setNewTemplateId] = useState<string>('default');
  const [newTags, setNewTags] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState('');
  const [templateStudentId, setTemplateStudentId] = useState<string | null>(null);
  const [passwordModalStudent, setPasswordModalStudent] = useState<Student | null>(null);
  const [showPasswordsDirectory, setShowPasswordsDirectory] = useState(false);
  const [showMobileTransfer, setShowMobileTransfer] = useState(false);
  const [isSyncingAllFirebase, setIsSyncingAllFirebase] = useState(false);
  const [isCreatingStudent, setIsCreatingStudent] = useState(false);
  const [isSavingStudent, setIsSavingStudent] = useState(false);

  // Edit Student state
  const [editName, setEditName] = useState('');
  const [editMod, setEditMod] = useState<Modality>('Powerlifting');
  const [editDivision, setEditDivision] = useState<PowerliftingDivision>('raw_joelheira');
  const [editBw, setEditBw] = useState(80);
  const [editRm, setEditRm] = useState<Record<string, number>>({
    Agachamento: 0,
    Supino: 0,
    Terra: 0,
  });
  const [editRmTargets, setEditRmTargets] = useState<Record<string, number>>({
    Agachamento: 0,
    Supino: 0,
    Terra: 0,
  });
  const [editUser, setEditUser] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editRequirePasswordChange, setEditRequirePasswordChange] = useState(true);
  const [editTags, setEditTags] = useState<string[]>([]);
  const [editTagInput, setEditTagInput] = useState('');

  const addTagToList = (list: string[], rawTag: string): string[] => {
    const clean = rawTag.trim().slice(0, 28);
    if (!clean) return list;
    if (list.some((t) => t.toLowerCase() === clean.toLowerCase())) return list;
    return [...list, clean];
  };

  const toggleTagInList = (list: string[], tag: string): string[] => {
    if (list.some((t) => t.toLowerCase() === tag.toLowerCase())) {
      return list.filter((t) => t.toLowerCase() !== tag.toLowerCase());
    }
    return [...list, tag];
  };

  const processImage = async (file: File, callback: (url: string) => void) => {
    try {
      const compressed = await compressImageToDataUrl(file, {
        maxDimension: 320,
        quality: 0.82,
        preferredFormat: 'auto',
        maxDataUrlChars: 45_000,
      });
      callback(compressed);
    } catch (err: any) {
      appToast(err?.message || 'Não foi possível processar esta imagem.', 'error');
    }
  };

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreatingStudent || !newName.trim()) return;

    setIsCreatingStudent(true);
    try {
      const cleanName = newName.trim();
      const normalizedNewName = normalizePersonName(cleanName);
      const latestBefore = getLatestStore();

      const pendingWithSameName = latestBefore.pending.find(
        (p) => normalizedNewName && normalizePersonName(p.name) === normalizedNewName
      );
      if (pendingWithSameName) {
        appToast(
          `Já existe uma solicitação pendente para "${pendingWithSameName.name}" (@${normalizeStudentUsername(pendingWithSameName.user)}). Aprove a solicitação nas notificações em vez de duplicar.`,
          'error'
        );
        return;
      }

      const existingWithSameName = latestBefore.students.find(
        (s) => normalizedNewName && normalizePersonName(s.name) === normalizedNewName
      );
      let confirmedHomonym = false;
      if (existingWithSameName) {
        const proceedHomonym = await appConfirm(
          `Já existe um aluno cadastrado como "${existingWithSameName.name}" (@${normalizeStudentUsername(existingWithSameName.user)}). Deseja criar outro cadastro mesmo assim?`,
          {
            title: 'Aluno já cadastrado',
            confirmLabel: 'Criar Mesmo Assim',
            cancelLabel: 'Cancelar (Não Duplicar)',
          }
        );
        if (!proceedHomonym) return;
        confirmedHomonym = true;
      }

      const latest = getLatestStore();
      const baseUser =
        cleanName
          .split(/\s+/)[0]
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9._-]/g, '') || 'atleta';

      const takenUsers = new Set([
        'treinador',
        ...latest.students.map((s) => normalizeStudentUsername(s.user)).filter(Boolean),
        ...latest.pending.map((p) => normalizeStudentUsername(p.user)).filter(Boolean),
      ]);
      let username = baseUser;
      let suffix = 2;
      while (takenUsers.has(username)) {
        username = `${baseUser}${suffix}`;
        suffix++;
      }

      const selectedTpl =
        newTemplateId !== 'default'
          ? (latest.templates || []).find((t) => t.id === newTemplateId)
          : undefined;

      const starterWeeks = selectedTpl
        ? instantiateTemplateWeeks(selectedTpl, newRm, {
            cycleName: selectedTpl.name,
            autoPublish: true,
          })
        : genWeeks(4, newRm, 0, newMod === 'Powerlifting' ? newDivision : 'raw_joelheira');

      const cleanRm: Record<string, number> = { ...newRm };
      const newStudent: Student = {
        id: uid(),
        name: cleanName,
        user: username,
        ...(confirmedHomonym ? { allowDuplicateName: true } : {}),
        ph: hashPassword('1234'),
        photo: newPhoto,
        mod: newMod,
        ...(newMod === 'Powerlifting' ? { division: newDivision } : {}),
        tags: newTags,
        bw: 80,
        rm: cleanRm,
        weeks: starterWeeks,
        logs: [],
        ps: iso(),
        accessToken: generateStudentAccessToken(),
        comps: [],
        updatedAt: new Date().toISOString(),
        pay: {
          plan: 'Mensal',
          val: 200,
          due: iso(),
          start: iso(),
          hist: [],
        },
      };

      const updatedStore = {
        ...latest,
        students: [...latest.students, newStudent],
      };

      const committed = saveStore(updatedStore, { immediate: true });
      onUpdateStore(committed);
      setShowCreateModal(false);
      setNewName('');
      setNewPhoto(null);
      setNewTemplateId('default');
      setNewTags([]);
      setNewTagInput('');
      appToast(`Aluno "${newStudent.name}" criado (login: @${username}, senha padrão: 1234).`, 'success');
    } catch (err: any) {
      appToast(err?.message || 'Erro ao criar aluno. Tente novamente.', 'error');
    } finally {
      setIsCreatingStudent(false);
    }
  };

  const openEditModal = (student: Student) => {
    setEditingStudent(student);
    setEditName(student.name);
    setEditMod(student.mod);
    setEditDivision(student.division || 'raw_joelheira');
    setEditBw(student.bw || 80);
    setEditRm({
      ...student.rm,
      Agachamento: student.rm.Agachamento || 0,
      Supino: student.rm.Supino || 0,
      Terra: student.rm.Terra || 0,
    });
    setEditRmTargets({
      Agachamento: student.rmTargets?.Agachamento ?? student.rmGoals?.Agachamento?.target ?? Math.round(((student.rm.Agachamento || 0) * 1.1) / 2.5) * 2.5,
      Supino: student.rmTargets?.Supino ?? student.rmGoals?.Supino?.target ?? Math.round(((student.rm.Supino || 0) * 1.1) / 2.5) * 2.5,
      Terra: student.rmTargets?.Terra ?? student.rmGoals?.Terra?.target ?? Math.round(((student.rm.Terra || 0) * 1.1) / 2.5) * 2.5,
    });
    setEditUser(student.user);
    setEditPhone(student.phone || '');
    setEditPassword('');
    setEditRequirePasswordChange(true);
    setEditTags(Array.isArray(student.tags) ? student.tags : []);
    setEditTagInput('');
  };

  useEffect(() => {
    if (!initialEditStudentId || readOnly) return;
    const target = store.students.find((s) => s.id === initialEditStudentId);
    if (target) {
      openEditModal(target);
      onClearInitialEditStudentId?.();
    }
  }, [initialEditStudentId, readOnly, store.students, onClearInitialEditStudentId]);

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingStudent || !editingStudent || !editName.trim() || !editUser.trim()) return;

    const u = normalizeStudentUsername(editUser);
    if (!u) {
      appToast('Informe um nome de usuário válido.', 'error');
      return;
    }
    if (u === 'treinador') {
      appToast('O usuário "treinador" é reservado ao treinador.', 'error');
      return;
    }
    const latest = getLatestStore();
    if (!latest.students.some((s) => s.id === editingStudent.id)) {
      appToast('Este aluno não está mais cadastrado. Atualize a tela e tente novamente.', 'error');
      setEditingStudent(null);
      return;
    }
    const existsInStudents = latest.students.some(
      (s) => s.id !== editingStudent.id && normalizeStudentUsername(s.user) === u
    );
    const existsInPending = latest.pending.some(
      (p) => normalizeStudentUsername(p.user) === u
    );
    if (existsInStudents || existsInPending) {
      appToast('Este nome de usuário já está sendo usado por outro aluno.', 'error');
      return;
    }

    const cleanEditPass = editPassword.trim();
    if (cleanEditPass.length > 0 && cleanEditPass.length < 4) {
      appToast('A nova senha deve ter pelo menos 4 caracteres.', 'error');
      return;
    }

    setIsSavingStudent(true);
    try {
      const updatedStore = updateStudentInStore(
        editingStudent.id,
        (s) => {
          const assessmentDate = iso();
          const updatedGoals: NonNullable<Student['rmGoals']> = { ...(s.rmGoals || {}) };
          LIFTS.forEach((L) => {
            const target = editRmTargets[L] || 0;
            const currentGoal = updatedGoals[L];
            if (!currentGoal || currentGoal.target !== target) {
              updatedGoals[L] = {
                ...currentGoal,
                target,
                updatedAt: assessmentDate,
              };
            }
          });
          s.name = editName.trim();
          s.mod = editMod;
          if (editMod === 'Powerlifting') {
            s.division = editDivision;
          }
          s.tags = editTags;
          s.bw = editBw;
          const currentRm = s.rm;
          LIFTS.forEach((lift) => {
            const previousLoad = Number(currentRm?.[lift]) || 0;
            const assessedLoad = Number(editRm[lift]) || 0;
            if (assessedLoad > 0 && assessedLoad !== previousLoad) {
              recordLoadAssessment(s, lift, assessedLoad, assessmentDate);
            }
          });
          s.rm = { ...currentRm, ...editRm };
          s.rmTargets = { ...editRmTargets };
          s.rmGoals = updatedGoals;
          s.user = u;
          const cleanPhone = editPhone.trim();
          if (cleanPhone) {
            s.phone = cleanPhone;
          } else {
            delete s.phone;
          }
          if (cleanEditPass.length >= 4) {
            const nowIso = new Date().toISOString();
            s.ph = hashPassword(cleanEditPass);
            s.mustChangePassword = editRequirePasswordChange;
            s.passwordUpdatedAt = nowIso;
            if (editRequirePasswordChange) {
              s.tempPasswordUpdatedAt = nowIso;
              s.tempPasswordPreview = cleanEditPass;
            } else {
              delete s.tempPasswordUpdatedAt;
              delete s.tempPasswordPreview;
            }
          }
        },
        { immediate: true, force: Boolean(cleanEditPass.length >= 4) }
      );
      if (updatedStore !== latest) {
        onUpdateStore(updatedStore);
        void flushPendingStoreSync();
      }
      setEditingStudent(null);
      appToast(
        updatedStore === latest ? 'Nenhuma alteração para salvar.' : 'Alterações salvas com sucesso!',
        updatedStore === latest ? 'info' : 'success'
      );
    } catch (err) {
      appToast(
        err instanceof Error ? err.message : 'Erro ao salvar as alterações do aluno.',
        'error'
      );
    } finally {
      setIsSavingStudent(false);
    }
  };

  const handleDelete = async (id: string) => {
    const confirmed = await appConfirm(
      'Deseja realmente remover este aluno? Todos os treinos serão apagados.',
      { title: 'Excluir Aluno', confirmLabel: 'Excluir', danger: true }
    );
    if (confirmed) {
      const updatedStore = deleteStudentFromStore(id);
      onUpdateStore(updatedStore);
      appToast('Aluno removido.', 'info');
    }
  };

  const handleCopyDirectAccessLink = async (student: Student, regenerate = false) => {
    let token = student.accessToken;
    let updatedStudent = student;

    if (!token || regenerate) {
      const nextToken = generateStudentAccessToken();
      const updatedStore = updateStudentInStore(
        student.id,
        (s) => {
          s.accessToken = nextToken;
        },
        { immediate: true }
      );
      if (updatedStore) {
        onUpdateStore(updatedStore);
        const found = updatedStore.students.find((s) => s.id === student.id);
        if (found) {
          updatedStudent = found;
          if (editingStudent && editingStudent.id === found.id) {
            setEditingStudent(found);
          }
        }
      }
      token = nextToken;
    }

    const directUrl = buildStudentDirectAccessUrl(updatedStudent.id, token);

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(directUrl);
        appToast(
          regenerate
            ? `Novo link direto de ${updatedStudent.name} gerado e copiado!`
            : `Link direto de ${updatedStudent.name} copiado! Ao abrir, o login fica salvo no celular.`,
          'success'
        );
        return;
      }
    } catch {}

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Acesso direto · ${updatedStudent.name}`,
          text: `Entre direto no seu treino:`,
          url: directUrl,
        });
        return;
      } catch {}
    }

    appToast(`Link direto: ${directUrl}`, 'info');
  };

  const handleSyncAllToFirebase = async () => {
    if (isSyncingAllFirebase) return;
    setIsSyncingAllFirebase(true);
    try {
      const latest = getLatestStore();
      const res = await syncAllStudentsForTransfer(latest);
      if (res.ok) {
        const syncedCount = res.cloudSyncedCount ?? res.firestoreCount ?? res.studentCount;
        appToast(
          res.firestoreSynced
            ? `${syncedCount} de ${res.studentCount} aluno(s), ${res.exerciseCount ?? 0} exercício(s) e ${res.templateCount ?? 0} template(s) salvos no Firebase e Servidor! Disponível no PC e celular.`
            : `${syncedCount} de ${res.studentCount} aluno(s), ${res.exerciseCount ?? 0} exercício(s) e ${res.templateCount ?? 0} template(s) salvos no servidor!`,
          'success'
        );
      } else {
        appToast(
          res.error || 'Não foi possível salvar todos os alunos no Firebase agora. Tente novamente.',
          'error'
        );
      }
    } catch (err: any) {
      appToast(err?.message || 'Erro ao sincronizar alunos com o Firebase.', 'error');
    } finally {
      setIsSyncingAllFirebase(false);
    }
  };

  const handleUpdatePhoto = (id: string, file: File) => {
    processImage(file, (url) => {
      const updatedStore = updateStudentInStore(
        id,
        (s) => {
          s.photo = url;
        },
        { immediate: true }
      );
      if (updatedStore) onUpdateStore(updatedStore);
    });
  };

  const daysInactiveByStudentId = useMemo(() => {
    const result = new Map<string, number>();
    const now = Date.now();
    store.students.forEach((s) => {
      let lastWorkoutAt = s.lastWorkoutTime ? new Date(s.lastWorkoutTime).getTime() : NaN;
      if (!Number.isFinite(lastWorkoutAt) && s.lastWorkoutDate) {
        lastWorkoutAt = new Date(`${s.lastWorkoutDate}T12:00:00`).getTime();
      }
      if (!Number.isFinite(lastWorkoutAt)) {
        let latestLogDate = '';
        (s.logs || []).forEach((log) => {
          if (
            log.kind !== 'diario' &&
            log.l !== 'Diário de Bordo' &&
            log.k > 0 &&
            log.d > latestLogDate
          ) {
            latestLogDate = log.d;
          }
        });
        if (latestLogDate) {
          lastWorkoutAt = new Date(`${latestLogDate}T12:00:00`).getTime();
        }
      }
      if (!Number.isFinite(lastWorkoutAt)) {
        lastWorkoutAt = new Date(`${s.ps || iso()}T12:00:00`).getTime();
      }
      result.set(
        s.id,
        Number.isFinite(lastWorkoutAt)
          ? Math.max(0, Math.floor((now - lastWorkoutAt) / 864e5))
          : 0
      );
    });
    return result;
  }, [store.students]);
  const inactiveStudentsCount = useMemo(
    () =>
      store.students.reduce(
        (count, s) => count + ((daysInactiveByStudentId.get(s.id) ?? 0) > 7 ? 1 : 0),
        0
      ),
    [store.students, daysInactiveByStudentId]
  );

  const usedTags = useMemo(() => {
    const tagSet = new Set<string>();
    store.students.forEach((s) => {
      (s.tags || []).forEach((t) => {
        if (t.trim()) tagSet.add(t.trim());
      });
    });
    return Array.from(tagSet).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [store.students]);

  const normalizeSearchText = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

  const filteredStudents = useMemo(() => {
    const rawQ = normalizeSearchText(searchQuery);
    const cleanQ = rawQ.replace(/^@+/, '');
    return store.students.filter((s) => {
      if (selectedModalityFilter !== 'all' && s.mod !== selectedModalityFilter) {
        return false;
      }
      if (
        selectedNoteColorFilter !== 'all' &&
        !(s.athleteNotes || []).some((n) => n.color === selectedNoteColorFilter)
      ) {
        return false;
      }
      const tags = s.tags || [];
      if (selectedTagFilter === '__none__' && tags.length > 0) return false;
      if (
        selectedTagFilter !== 'all' &&
        selectedTagFilter !== '__none__' &&
        !tags.some((t) => t.toLowerCase() === selectedTagFilter.toLowerCase())
      ) {
        return false;
      }
      if (cleanQ || rawQ) {
        const nameNorm = normalizeSearchText(s.name || '');
        const userNorm = normalizeSearchText(s.user || '');
        const modNorm = normalizeSearchText(s.mod || '');
        const notesNorm = normalizeSearchText(
          (s.athleteNotes || []).map((n) => `${n.title || ''} ${n.text}`).join(' ')
        );
        const matchesName = Boolean(cleanQ) && nameNorm.includes(cleanQ);
        const matchesUser =
          (Boolean(cleanQ) && userNorm.includes(cleanQ)) ||
          (Boolean(rawQ) && `@${userNorm}`.includes(rawQ));
        const matchesMod = Boolean(cleanQ) && modNorm.includes(cleanQ);
        const matchesTag =
          Boolean(cleanQ) && tags.some((t) => normalizeSearchText(t).includes(cleanQ));
        const matchesNotes = Boolean(cleanQ) && notesNorm.includes(cleanQ);
        return matchesName || matchesUser || matchesMod || matchesTag || matchesNotes;
      }
      return true;
    });
  }, [store.students, selectedModalityFilter, selectedTagFilter, selectedNoteColorFilter, searchQuery]);

  const hasActiveFilter =
    searchQuery.trim().length > 0 ||
    selectedModalityFilter !== 'all' ||
    selectedTagFilter !== 'all' ||
    selectedNoteColorFilter !== 'all';

  const hasAnyNotes = useMemo(
    () => store.students.some((s) => (s.athleteNotes || []).length > 0),
    [store.students]
  );

  const notesModalStudent = notesModalStudentId
    ? store.students.find((s) => s.id === notesModalStudentId) || null
    : null;

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Top Real-Time Student Search Bar */}
      <div className="card-viking p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#d9ac3c] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Pesquisar aluno por nome ou @usuário..."
              aria-label="Pesquisar aluno por nome ou nome de usuário"
              className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl pl-10 pr-24 py-2.5 text-sm text-[#f2e8d2] placeholder:text-[#ab9a86]/70 focus:outline-none transition-colors"
            />
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-[#ab9a86] tabular-nums select-none hidden xs:inline sm:inline">
                {hasActiveFilter
                  ? `${filteredStudents.length}/${store.students.length}`
                  : `${store.students.length} aluno${store.students.length === 1 ? '' : 's'}`}
              </span>
              {searchQuery.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpar pesquisa"
                  title="Limpar pesquisa"
                  className="p-1 rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#3b1b18]/60 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Category / Training Modality filter dropdown */}
          <select
            value={selectedModalityFilter}
            onChange={(e) => setSelectedModalityFilter(e.target.value)}
            aria-label="Filtrar por modalidade"
            className="bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2.5 text-xs text-[#f2e8d2] focus:outline-none cursor-pointer sm:w-48"
          >
            <option value="all">Todas as Modalidades</option>
            <option value="Powerlifting">Powerlifting</option>
            <option value="Fisiculturismo">Fisiculturismo</option>
            <option value="LPO">LPO (Levantamento Olímpico)</option>
            <option value="Hipertrofia">Hipertrofia</option>
            <option value="Funcional">Funcional</option>
            <option value="Emagrecimento">Emagrecimento</option>
            <option value="Crossfit">Crossfit</option>
          </select>
        </div>

        {/* Action Buttons + Tag Filters */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1 border-t border-[#3b1b18]/60">
          {/* Tag Filter Bar */}
          <div className="flex flex-wrap items-center gap-1.5 flex-1">
            <span className="text-[11px] font-semibold text-[#ab9a86] flex items-center gap-1 mr-1">
              <Tag className="w-3.5 h-3.5 text-[#d9ac3c]" /> Tags:
            </span>
            <button
              type="button"
              onClick={() => setSelectedTagFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                selectedTagFilter === 'all'
                  ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                  : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
              }`}
            >
              Todos ({store.students.length})
            </button>
            {usedTags.map((tag) => {
              const count = store.students.filter((s) =>
                (s.tags || []).some((t) => t.toLowerCase() === tag.toLowerCase())
              ).length;
              const active = selectedTagFilter.toLowerCase() === tag.toLowerCase();
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTagFilter(active ? 'all' : tag)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                      : 'bg-[#150c0c] text-[#f2e8d2] border-[#3b1b18] hover:border-[#d9ac3c]/60'
                  }`}
                >
                  {tag} ({count})
                </button>
              );
            })}
            {store.students.some((s) => !(s.tags && s.tags.length > 0)) && usedTags.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setSelectedTagFilter(selectedTagFilter === '__none__' ? 'all' : '__none__')
                }
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                  selectedTagFilter === '__none__'
                    ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                    : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                }`}
              >
                Sem tag
              </button>
            )}
          </div>

          {!readOnly && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="w-full sm:w-auto px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs sm:text-sm hover:brightness-110 flex items-center justify-center gap-1.5 shadow-md cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Novo Aluno</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSyncAllToFirebase()}
                disabled={isSyncingAllFirebase}
                className="px-3 py-2 rounded-xl bg-[#132c1d] border border-emerald-500/60 text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-60 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                title="Cadastrar e salvar todos os alunos no Firebase (Nuvem) e Servidor para acesso no PC e celular"
              >
                {isSyncingAllFirebase ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CloudUpload className="w-3.5 h-3.5" />
                )}
                <span>
                  {isSyncingAllFirebase
                    ? 'Salvando...'
                    : `Firebase (${store.students.length})`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowMobileTransfer(true)}
                className="px-3 py-2 rounded-xl bg-[#211312] border border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/20 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                title="Salvar alunos na nuvem ou arquivo para abrir no navegador do celular"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Passar p/ Celular</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPasswordsDirectory(true)}
                className="px-3 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                title="Organizar usuários, status de senhas, observações e links dos alunos"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Senhas</span>
              </button>
            </div>
          )}
        </div>

        {/* Colored Athlete Note Filter Bar */}
        {hasAnyNotes && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#3b1b18]/50">
            <span className="text-[11px] font-semibold text-[#ab9a86] flex items-center gap-1 mr-1">
              <StickyNote className="w-3.5 h-3.5 text-[#d9ac3c]" /> Cores de Notas:
            </span>
            <button
              type="button"
              onClick={() => setSelectedNoteColorFilter('all')}
              className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold border cursor-pointer transition-colors ${
                selectedNoteColorFilter === 'all'
                  ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                  : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
              }`}
            >
              Todas
            </button>
            {ATHLETE_NOTE_COLOR_LIST.map((c) => {
              const count = store.students.filter((st) =>
                (st.athleteNotes || []).some((n) => n.color === c.id)
              ).length;
              if (count === 0) return null;
              const active = selectedNoteColorFilter === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedNoteColorFilter(active ? 'all' : c.id)}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold border flex items-center gap-1 cursor-pointer transition-colors ${
                    active
                      ? c.badgeClass
                      : 'bg-[#150c0c] text-[#f2e8d2] border-[#3b1b18] hover:border-[#d9ac3c]/60'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${c.dotClass}`} />
                  <span>
                    {c.label} ({count})
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {inactiveStudentsCount > 0 && (
        <div className="p-4 rounded-xl bg-amber-950/40 border border-amber-500/60 flex flex-wrap items-center justify-between gap-3 text-xs shadow-md">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-400 flex-none" />
            <span className="text-amber-200">
              Alerta de Inatividade: <strong>{inactiveStudentsCount} aluno(s)</strong> sem registrar treinos há mais de 7 dias (destacados abaixo com borda de atenção).
            </span>
          </div>
        </div>
      )}

      {/* Grid */}
      {filteredStudents.length === 0 ? (
        <div className="card-viking p-8 text-center text-xs text-[#ab9a86] space-y-3">
          <p>Nenhum aluno encontrado para a pesquisa ou filtro selecionado.</p>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedModalityFilter('all');
                setSelectedTagFilter('all');
                setSelectedNoteColorFilter('all');
              }}
              className="px-3.5 py-1.5 rounded-lg bg-[#211312] border border-[#d9ac3c]/60 text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black font-semibold text-xs transition-colors cursor-pointer"
            >
              Limpar filtros
            </button>
          )}
        </div>
      ) : (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredStudents.map((s) => {
          const totalRm = LIFTS.reduce((acc, L) => acc + (s.rm[L] || 0), 0);
          const totalTargetRm = LIFTS.reduce(
            (acc, L) => acc + (s.rmTargets?.[L] ?? s.rmGoals?.[L]?.target ?? s.rm[L] ?? 0),
            0
          );
          const targetPct = totalTargetRm > 0 ? Math.min(100, Math.round((totalRm / totalTargetRm) * 100)) : 0;
          const daysInactive = daysInactiveByStudentId.get(s.id) || 0;
          const isInactive = daysInactive > 7;
          return (
            <div
              key={s.id}
              className={`card-viking p-5 flex flex-col justify-between transition-all ${
                isInactive ? 'border-amber-500/80 bg-gradient-to-br from-[#211210] to-[#150c0c] shadow-lg' : ''
              }`}
            >
              <div className="space-y-3">
                {isInactive && (
                  <div className="px-3 py-1.5 rounded-lg bg-amber-950/70 border border-amber-500/50 text-[11px] font-semibold text-amber-300 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-amber-400 flex-none" />
                      <span>Sem registrar treinos há {daysInactive} dias</span>
                    </span>
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-amber-500/20 text-amber-300">
                      Inativo (&gt;7d)
                    </span>
                  </div>
                )}
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-full border-2 border-[#d9ac3c] bg-[#211312] overflow-hidden flex items-center justify-center font-cinzel text-2xl font-bold text-[#d9ac3c] flex-none">
                    {s.photo ? (
                      <img src={s.photo} alt={s.name} className="w-full h-full object-cover" />
                    ) : (
                      s.name[0] || '?'
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-cinzel text-base font-bold text-[#f2e8d2] leading-tight truncate">
                      {s.name}
                    </h3>
                    <span className="text-[11px] text-[#d9ac3c]/80 font-mono block truncate">
                      @{s.user}
                    </span>
                    <span className="text-xs text-[#ab9a86] block">
                      {s.mod}
                      {s.mod === 'Powerlifting' ? ` · ${getDivisionMeta(s.division).shortLabel}` : ''}
                    </span>
                    <div className="text-xs text-[#d9ac3c] font-semibold mt-1 tabular-nums">
                      Total 1RM: {totalRm} kg
                    </div>
                    {s.mustChangePassword && (
                      <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md bg-amber-950/70 border border-amber-500/50 text-[10px] font-bold text-amber-300">
                        <KeyRound className="w-3 h-3" />
                        <span>Aguardando aluno criar nova senha</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Student Tags */}
                {(s.tags && s.tags.length > 0) && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {s.tags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setSelectedTagFilter(tag)}
                        className="px-2 py-0.5 rounded-md bg-[#211312] border border-[#d9ac3c]/35 text-[10px] font-semibold text-[#d9ac3c] hover:border-[#d9ac3c] cursor-pointer"
                        title={`Filtrar por ${tag}`}
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>
                )}

                {/* Color-coded Athlete Notes Preview */}
                {(() => {
                  const sortedNotes = sortAthleteNotes(s.athleteNotes || []);
                  if (sortedNotes.length === 0) return null;
                  const topNotes = sortedNotes.slice(0, 2);
                  return (
                    <div className="space-y-1.5 pt-1">
                      {topNotes.map((note) => {
                        const meta = getAthleteNoteColorMeta(note.color);
                        return (
                          <button
                            key={note.id}
                            type="button"
                            onClick={() => setNotesModalStudentId(s.id)}
                            className={`w-full text-left relative overflow-hidden rounded-lg border px-2.5 py-1.5 pl-3 text-[11px] transition-all hover:brightness-110 cursor-pointer ${meta.cardClass}`}
                            title="Abrir anotações coloridas do atleta"
                          >
                            <span
                              aria-hidden="true"
                              className={`absolute left-0 top-0 bottom-0 w-1 ${meta.accentBarClass}`}
                            />
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="font-bold text-[#f2e8d2] truncate">
                                {note.title || meta.label}
                              </span>
                              <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} />
                            </div>
                            <p className="text-[10px] text-[#f2e8d2]/80 truncate">{note.text}</p>
                          </button>
                        );
                      })}
                      {sortedNotes.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setNotesModalStudentId(s.id)}
                          className="text-[10px] font-semibold text-[#d9ac3c] hover:underline cursor-pointer"
                        >
                          +{sortedNotes.length - 2} anotação(ões)...
                        </button>
                      )}
                    </div>
                  );
                })()}

                {/* Plan & Due Date Mini Strip */}
                {(() => {
                  const pStat = getPaymentStatus(s);
                  return (
                    <div className="flex items-center justify-between gap-2 text-[11px] pt-1 text-[#ab9a86]">
                      <span className="truncate">
                        Plano: <strong className="text-[#f2e8d2]">{s.pay?.plan || 'Mensal'}</strong>
                        {s.pay?.due ? ` · Venc. ${formatDateBR(s.pay.due)}` : ''}
                      </span>
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0"
                        style={{ color: s.blocked ? '#c0261c' : pStat.c, borderColor: s.blocked ? '#c0261c' : pStat.c }}
                      >
                        {s.blocked ? 'Bloqueado' : pStat.t}
                      </span>
                    </div>
                  );
                })()}

                {/* RM Target Progress Mini Comparison */}
                <div className="pt-2 border-t border-[#3b1b18]/60 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between text-[#ab9a86]">
                    <span className="flex items-center gap-1">
                      <Target className="w-3.5 h-3.5 text-[#d9ac3c]" /> Meta Total 1RM
                    </span>
                    <span className="font-mono tabular-nums text-[#f2e8d2]">
                      {totalRm} / <strong className="text-[#d9ac3c]">{totalTargetRm} kg</strong> ({targetPct}%)
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[#241312] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#d9ac3c] to-[#e8c056]"
                      style={{ width: `${targetPct}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2 mt-5 pt-4 border-t border-[#3b1b18]">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectStudent(s.id, 'per')}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#d9ac3c] text-black font-semibold text-xs flex items-center gap-1 hover:brightness-110 cursor-pointer"
                  >
                    <Calendar className="w-3.5 h-3.5" /> Semanas
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectStudent(s.id, 'evol')}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#3b1b18] text-[#f2e8d2] font-semibold text-xs flex items-center gap-1 hover:border-[#d9ac3c] cursor-pointer"
                  >
                    <TrendingUp className="w-3.5 h-3.5" /> Evolução
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectStudent(s.id, 'perfil')}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#3b1b18] text-[#f2e8d2] font-semibold text-xs flex items-center gap-1 hover:border-[#d9ac3c] cursor-pointer"
                    title="Abrir perfil e agendamento de anamnese"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5 text-[#d9ac3c]" /> Perfil & Anamnese
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotesModalStudentId(s.id)}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#3b1b18] text-[#f2e8d2] font-semibold text-xs flex items-center gap-1 hover:border-[#d9ac3c] cursor-pointer"
                    title="Adicionar ou visualizar anotações em cores deste atleta"
                  >
                    <StickyNote className="w-3.5 h-3.5 text-[#d9ac3c]" />
                    <span>
                      Notas{(s.athleteNotes?.length || 0) > 0 ? ` (${s.athleteNotes?.length})` : ''}
                    </span>
                  </button>
                </div>

                {!readOnly && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#3b1b18]/50">
                    <button
                      type="button"
                      onClick={() => void handleCopyDirectAccessLink(s, false)}
                      className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] hover:text-[#d9ac3c] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      title="Copiar link de acesso direto (salva o login do aluno)"
                    >
                      <Link2 className="w-3.5 h-3.5 text-[#d9ac3c]" />
                      <span>Link Direto</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPasswordModalStudent(s)}
                      className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] hover:text-[#d9ac3c] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      title="Criar ou redefinir senha temporária e enviar via WhatsApp"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-[#d9ac3c]" />
                      <span>Senha</span>
                    </button>

                    <label
                      title="Alterar foto do aluno"
                      aria-label={`Alterar foto de ${s.name}`}
                      className="min-w-[36px] min-h-[36px] p-1.5 rounded-lg border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] cursor-pointer flex items-center justify-center"
                    >
                      <Camera className="w-4 h-4 text-[#d9ac3c]" />
                      <input
                        type="file"
                        accept={IMAGE_ACCEPT_ATTR}
                        className="sr-only"
                        onChange={(e) => {
                          if (e.target.files?.[0]) handleUpdatePhoto(s.id, e.target.files[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => setTemplateStudentId(s.id)}
                      className="min-w-[36px] min-h-[36px] p-1.5 rounded-lg border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] cursor-pointer flex items-center justify-center"
                      title="Aplicar estrutura (template)"
                      aria-label={`Aplicar template em ${s.name}`}
                    >
                      <Layers className="w-4 h-4 text-[#d9ac3c]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(s)}
                      className="min-w-[36px] min-h-[36px] p-1.5 rounded-lg border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] cursor-pointer flex items-center justify-center"
                      title="Editar aluno"
                      aria-label={`Editar aluno ${s.name}`}
                    >
                      <Edit className="w-4 h-4 text-[#d9ac3c]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(s.id)}
                      className="ml-auto min-w-[36px] min-h-[36px] p-1.5 rounded-lg border border-[#c0261c]/40 text-[#c0261c] hover:bg-[#c0261c] hover:text-white cursor-pointer flex items-center justify-center transition-colors"
                      title="Excluir aluno"
                      aria-label={`Excluir aluno ${s.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      )}

      {/* Create Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-[#3b1b18]">
              <h2 className="font-cinzel text-lg font-bold text-[#d9ac3c]">Novo Aluno</h2>
              <button type="button" onClick={() => setShowCreateModal(false)} className="text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateStudent} className="space-y-4">
              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Nome completo</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nome do guerreiro"
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Modalidade</label>
                <select
                  value={newMod}
                  onChange={(e) => setNewMod(e.target.value as Modality)}
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2]"
                >
                  <option value="Powerlifting">Powerlifting</option>
                  <option value="Fisiculturismo">Fisiculturismo</option>
                  <option value="LPO">LPO (Levantamento Olímpico)</option>
                  <option value="Hipertrofia">Hipertrofia</option>
                  <option value="Funcional">Funcional</option>
                  <option value="Emagrecimento">Emagrecimento</option>
                  <option value="Crossfit">Crossfit</option>
                </select>
              </div>

              {newMod === 'Powerlifting' && (
                <div>
                  <label className="block text-xs text-[#d9ac3c] mb-1.5 font-medium">
                    Divisão / Equipamento da Periodização
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {POWERLIFTING_DIVISIONS.map((div) => (
                      <button
                        key={div.id}
                        type="button"
                        onClick={() => setNewDivision(div.id)}
                        className={`px-2 py-2 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                          newDivision === div.id
                            ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                            : 'bg-[#211312] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                        }`}
                      >
                        {div.shortLabel}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">
                  1RM Agachamento / Supino / Terra (kg)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    value={newRm.Agachamento}
                    onChange={(e) =>
                      setNewRm({ ...newRm, Agachamento: +e.target.value || 0 })
                    }
                    className="bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] text-center"
                  />
                  <input
                    type="number"
                    value={newRm.Supino}
                    onChange={(e) => setNewRm({ ...newRm, Supino: +e.target.value || 0 })}
                    className="bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] text-center"
                  />
                  <input
                    type="number"
                    value={newRm.Terra}
                    onChange={(e) => setNewRm({ ...newRm, Terra: +e.target.value || 0 })}
                    className="bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] text-center"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#d9ac3c] mb-1 font-medium">
                  Estrutura Inicial de Treino (Template)
                </label>
                <select
                  value={newTemplateId}
                  onChange={(e) => setNewTemplateId(e.target.value)}
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2]"
                >
                  <option value="default">Padrão 4 Semanas (Automático)</option>
                  {(store.templates || []).map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} ({tpl.weeks.length} sem · {tpl.modality})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-[#ab9a86] mb-1.5 font-medium">
                  Tags de Organização
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {PRESET_STUDENT_TAGS.map((tag) => {
                    const active = newTags.some((t) => t.toLowerCase() === tag.toLowerCase());
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setNewTags((prev) => toggleTagInList(prev, tag))}
                        className={`px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                          active
                            ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                            : 'bg-[#211312] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                        }`}
                      >
                        {active ? `✓ ${tag}` : `+ ${tag}`}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newTagInput}
                    onChange={(e) => setNewTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        setNewTags((prev) => addTagToList(prev, newTagInput));
                        setNewTagInput('');
                      }
                    }}
                    placeholder="Tag personalizada (ex: Sub-23)"
                    className="flex-1 bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-1.5 text-xs text-[#f2e8d2]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setNewTags((prev) => addTagToList(prev, newTagInput));
                      setNewTagInput('');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 text-[#d9ac3c] text-xs font-semibold cursor-pointer"
                  >
                    Adicionar
                  </button>
                </div>
                {newTags.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {newTags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#d9ac3c]/15 border border-[#d9ac3c]/40 text-[11px] text-[#d9ac3c]"
                      >
                        #{tag}
                        <button
                          type="button"
                          onClick={() => setNewTags((prev) => prev.filter((t) => t !== tag))}
                          className="hover:text-white cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Foto</label>
                <input
                  type="file"
                  accept={IMAGE_ACCEPT_ATTR}
                  onChange={(e) => {
                    if (e.target.files?.[0]) void processImage(e.target.files[0], setNewPhoto);
                    e.target.value = '';
                  }}
                  className="w-full text-xs text-[#ab9a86] file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-[#3b1b18] file:text-[#f2e8d2]"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold text-sm cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isCreatingStudent}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 disabled:opacity-60 cursor-pointer"
                >
                  {isCreatingStudent ? 'Criando...' : 'Criar Aluno'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editingStudent && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-[#3b1b18]">
              <h2 className="font-cinzel text-lg font-bold text-[#d9ac3c]">Editar Aluno</h2>
              <button type="button" onClick={() => setEditingStudent(null)} className="text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Nome</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Modalidade</label>
                <select
                  value={editMod}
                  onChange={(e) => setEditMod(e.target.value as Modality)}
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2]"
                >
                  <option value="Powerlifting">Powerlifting</option>
                  <option value="Fisiculturismo">Fisiculturismo</option>
                  <option value="LPO">LPO (Levantamento Olímpico)</option>
                  <option value="Hipertrofia">Hipertrofia</option>
                  <option value="Funcional">Funcional</option>
                  <option value="Emagrecimento">Emagrecimento</option>
                  <option value="Crossfit">Crossfit</option>
                </select>
              </div>

              {editMod === 'Powerlifting' && (
                <div>
                  <label className="block text-xs text-[#d9ac3c] mb-1.5 font-medium">
                    Divisão / Equipamento da Periodização
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {POWERLIFTING_DIVISIONS.map((div) => (
                      <button
                        key={div.id}
                        type="button"
                        onClick={() => setEditDivision(div.id)}
                        className={`px-2 py-2 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                          editDivision === div.id
                            ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                            : 'bg-[#211312] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                        }`}
                      >
                        {div.shortLabel}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Peso Corporal (kg)</label>
                <input
                  type="number"
                  value={editBw}
                  onChange={(e) => setEditBw(+e.target.value || 0)}
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2]"
                />
              </div>

              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">
                  1RM Raw Atual — Agachamento / Supino / Terra (kg)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    value={editRm.Agachamento}
                    onChange={(e) =>
                      setEditRm({ ...editRm, Agachamento: +e.target.value || 0 })
                    }
                    className="bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] text-center tabular-nums"
                  />
                  <input
                    type="number"
                    value={editRm.Supino}
                    onChange={(e) => setEditRm({ ...editRm, Supino: +e.target.value || 0 })}
                    className="bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] text-center tabular-nums"
                  />
                  <input
                    type="number"
                    value={editRm.Terra}
                    onChange={(e) => setEditRm({ ...editRm, Terra: +e.target.value || 0 })}
                    className="bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] text-center tabular-nums"
                  />
                </div>
              </div>

              {editMod === 'Powerlifting' && editDivision === 'raw_faixa' && (
                <div>
                  <label className="block text-xs text-[#d9ac3c] mb-1 font-medium">
                    1RM Agachamento com Faixa de Joelho (kg)
                  </label>
                  <input
                    type="number"
                    value={editRm['Agachamento (Faixa)'] || ''}
                    placeholder={`Sugerido: ${Math.round(((editRm.Agachamento || 0) * 1.08) / 2.5) * 2.5} kg`}
                    onChange={(e) =>
                      setEditRm({ ...editRm, 'Agachamento (Faixa)': +e.target.value || 0 })
                    }
                    className="w-full bg-[#211312] border border-[#d9ac3c]/50 rounded-xl px-3 py-2 text-sm text-[#d9ac3c] font-bold text-center tabular-nums"
                  />
                </div>
              )}

              {editMod === 'Powerlifting' && editDivision === 'equipado' && (
                <div>
                  <label className="block text-xs text-[#c0261c] mb-1 font-medium">
                    1RM Equipado — Agachamento / Supino / Terra (kg)
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="number"
                      value={editRm['Agachamento (Equipado)'] || ''}
                      placeholder={`${Math.round(((editRm.Agachamento || 0) * 1.25) / 2.5) * 2.5}`}
                      onChange={(e) =>
                        setEditRm({ ...editRm, 'Agachamento (Equipado)': +e.target.value || 0 })
                      }
                      className="bg-[#211312] border border-[#c0261c]/50 rounded-xl px-3 py-2 text-sm text-[#f2e8d2] text-center tabular-nums"
                    />
                    <input
                      type="number"
                      value={editRm['Supino (Equipado)'] || ''}
                      placeholder={`${Math.round(((editRm.Supino || 0) * 1.22) / 2.5) * 2.5}`}
                      onChange={(e) =>
                        setEditRm({ ...editRm, 'Supino (Equipado)': +e.target.value || 0 })
                      }
                      className="bg-[#211312] border border-[#c0261c]/50 rounded-xl px-3 py-2 text-sm text-[#f2e8d2] text-center tabular-nums"
                    />
                    <input
                      type="number"
                      value={editRm['Terra (Equipado)'] || ''}
                      placeholder={`${Math.round(((editRm.Terra || 0) * 1.08) / 2.5) * 2.5}`}
                      onChange={(e) =>
                        setEditRm({ ...editRm, 'Terra (Equipado)': +e.target.value || 0 })
                      }
                      className="bg-[#211312] border border-[#c0261c]/50 rounded-xl px-3 py-2 text-sm text-[#f2e8d2] text-center tabular-nums"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs text-[#d9ac3c] mb-1 font-medium">
                  Meta de 1RM (Alvo) — Agachamento / Supino / Terra (kg)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    value={editRmTargets.Agachamento}
                    onChange={(e) =>
                      setEditRmTargets({ ...editRmTargets, Agachamento: +e.target.value || 0 })
                    }
                    className="bg-[#211312] border border-[#d9ac3c]/50 rounded-xl px-3 py-2 text-sm text-[#d9ac3c] font-bold text-center tabular-nums"
                  />
                  <input
                    type="number"
                    value={editRmTargets.Supino}
                    onChange={(e) => setEditRmTargets({ ...editRmTargets, Supino: +e.target.value || 0 })}
                    className="bg-[#211312] border border-[#d9ac3c]/50 rounded-xl px-3 py-2 text-sm text-[#d9ac3c] font-bold text-center tabular-nums"
                  />
                  <input
                    type="number"
                    value={editRmTargets.Terra}
                    onChange={(e) => setEditRmTargets({ ...editRmTargets, Terra: +e.target.value || 0 })}
                    className="bg-[#211312] border border-[#d9ac3c]/50 rounded-xl px-3 py-2 text-sm text-[#d9ac3c] font-bold text-center tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#ab9a86] mb-1.5 font-medium">
                  Tags de Organização
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {PRESET_STUDENT_TAGS.map((tag) => {
                    const active = editTags.some((t) => t.toLowerCase() === tag.toLowerCase());
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setEditTags((prev) => toggleTagInList(prev, tag))}
                        className={`px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                          active
                            ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                            : 'bg-[#211312] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                        }`}
                      >
                        {active ? `✓ ${tag}` : `+ ${tag}`}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={editTagInput}
                    onChange={(e) => setEditTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        setEditTags((prev) => addTagToList(prev, editTagInput));
                        setEditTagInput('');
                      }
                    }}
                    placeholder="Nova tag personalizada"
                    className="flex-1 bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-1.5 text-xs text-[#f2e8d2]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setEditTags((prev) => addTagToList(prev, editTagInput));
                      setEditTagInput('');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 text-[#d9ac3c] text-xs font-semibold cursor-pointer"
                  >
                    Adicionar
                  </button>
                </div>
                {editTags.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {editTags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#d9ac3c]/15 border border-[#d9ac3c]/40 text-[11px] text-[#d9ac3c]"
                      >
                        #{tag}
                        <button
                          type="button"
                          onClick={() => setEditTags((prev) => prev.filter((t) => t !== tag))}
                          className="hover:text-white cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Usuário</label>
                <input
                  type="text"
                  value={editUser}
                  onChange={(e) => setEditUser(e.target.value)}
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-[#d9ac3c]" />
                  <span>WhatsApp do Aluno (opcional)</span>
                </label>
                <input
                  type="tel"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="Ex: (11) 99999-9999"
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2]"
                />
              </div>

              <div className="p-3 rounded-xl bg-[#211312]/70 border border-[#3b1b18] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs text-[#ab9a86] font-medium">
                    Nova senha (deixe em branco para manter)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const target = editingStudent;
                      setEditingStudent(null);
                      setPasswordModalStudent(target);
                    }}
                    className="text-[11px] font-bold text-[#d9ac3c] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <KeyRound className="w-3 h-3" />
                    <span>Gerar &amp; Enviar no WhatsApp</span>
                  </button>
                </div>
                <input
                  type="password"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="Mínimo 4 caracteres"
                  className="w-full bg-[#150c0c] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2]"
                />
                {editPassword.length > 0 && (
                  <label className="flex items-center gap-2 text-xs text-[#f2e8d2] cursor-pointer select-none pt-1">
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        editRequirePasswordChange
                          ? 'bg-[#d9ac3c] border-[#d9ac3c] text-black'
                          : 'bg-[#150c0c] border-[#5c3631] text-transparent'
                      }`}
                    >
                      <Check className="w-3 h-3 stroke-[3]" />
                    </span>
                    <input
                      type="checkbox"
                      checked={editRequirePasswordChange}
                      onChange={(e) => setEditRequirePasswordChange(e.target.checked)}
                      className="sr-only"
                    />
                    <span>Exigir que o aluno crie uma nova senha ao entrar</span>
                  </label>
                )}
              </div>

              <div className="p-3 rounded-xl bg-[#211312] border border-[#d9ac3c]/40 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#d9ac3c] flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Acesso Direto sem Redigitar Senha</span>
                  </span>
                  <span className="text-[11px] text-[#ab9a86]">@{editingStudent.user}</span>
                </div>
                <p className="text-[11px] text-[#ab9a86]">
                  Ao abrir o link no celular, o login do aluno fica salvo automaticamente neste dispositivo.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyDirectAccessLink(editingStudent, false)}
                    className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-[#150c0c] border border-[#d9ac3c]/60 text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Copiar Link Direto</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyDirectAccessLink(editingStudent, true)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#d9ac3c] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    title="Gerar novo link (invalida o link anterior)"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Renovar</span>
                  </button>
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  className="px-4 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold text-sm cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingStudent}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isSavingStudent ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Apply Template Modal for Existing Student */}
      <ApplyTemplateModal
        isOpen={Boolean(templateStudentId)}
        store={store}
        template={null}
        preselectedStudentId={templateStudentId || undefined}
        onClose={() => setTemplateStudentId(null)}
        onUpdateStore={onUpdateStore}
      />

      {/* Coach Temporary Password Reset & WhatsApp Share Modal */}
      <StudentPasswordResetModal
        student={passwordModalStudent}
        teamName={store.name}
        onClose={() => setPasswordModalStudent(null)}
        onUpdateStore={onUpdateStore}
      />

      {/* Organized Student Passwords & Credentials Directory */}
      <StudentPasswordsDirectoryModal
        isOpen={showPasswordsDirectory}
        store={store}
        readOnly={readOnly}
        onClose={() => setShowPasswordsDirectory(false)}
        onUpdateStore={onUpdateStore}
      />

      {/* Save & Transfer Students to Mobile Browser */}
      <MobileTransferModal
        isOpen={showMobileTransfer}
        store={store}
        onClose={() => setShowMobileTransfer(false)}
        onUpdateStore={onUpdateStore}
      />

      {/* Quick Color-Coded Athlete Notes Modal */}
      {notesModalStudent && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-2xl max-h-[90dvh] overflow-y-auto p-5 space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-[#3b1b18]">
              <div>
                <h2 className="font-cinzel text-lg font-bold text-[#d9ac3c]">
                  Anotações · {notesModalStudent.name}
                </h2>
                <span className="text-xs text-[#ab9a86]">@{notesModalStudent.user}</span>
              </div>
              <button
                type="button"
                onClick={() => setNotesModalStudentId(null)}
                aria-label="Fechar janela de anotações"
                className="text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <AthleteNotesSection
              student={notesModalStudent}
              viewerRole="c"
              readOnly={readOnly}
              onUpdateStore={onUpdateStore}
            />
          </div>
        </div>
      )}
    </div>
  );
};
