import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  ExerciseLibraryItem,
  MobilityPrescriptionMode,
  MuscleGroup,
  RpgChain,
  StretchType,
  TeamStore,
  TrainingMethodology,
} from '../types';
import {
  SyncStatus,
  exportExerciseLibraryJSON,
  getCustomExerciseLibraryItems,
  getLatestStore,
  getSyncStatus,
  importExerciseLibraryJSON,
  saveStore,
  subscribeToSyncStatus,
  syncExerciseLibraryToCloud,
} from '../utils/storage';
import { IMAGE_ACCEPT_ATTR, compressImageToDataUrl } from '../utils/imageUpload';
import {
  METHODOLOGIES,
  REST_TIME_PRESETS,
  RPG_CHAIN_LABELS,
  formatRestDuration,
  getRecommendedMethodologies,
  getExerciseStandardDescription,
  getExerciseThumbnailUrl,
} from '../utils/calc';
import { appConfirm, appToast } from '../components/AppDialogHost';
import {
  Plus,
  Play,
  Camera,
  Film,
  Edit,
  Trash2,
  Flame,
  X,
  Check,
  Dumbbell,
  Layers,
  Search,
  ListPlus,
  SlidersHorizontal,
  Video,
  Sparkles,
  Clock,
  CloudUpload,
  Download,
  Upload,
  ShieldCheck,
  Loader2,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import { TemplateManager } from '../components/TemplateManager';
import { AIVideoStudioPanel } from '../components/AIVideoStudioPanel';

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
  'Mobilidade',
  'RPG',
];

const DEFAULT_SELECTED_METHODS: TrainingMethodology[] = [
  'Tradicional',
  'Drop Set',
  'Cluster Set',
  'Bi-Set / Super-Set',
];

type MobilityCatalogFilter = 'all' | 'reps' | 'isometria' | 'dinamico' | 'estatico';

export const BibliotecaView: React.FC<BibliotecaViewProps> = ({
  store,
  readOnly,
  onUpdateStore,
  onOpenVideoPlayer,
  onOpenVideoEdit,
  onOpenImageZoom,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'exercicios' | 'templates' | 'video_ia'>(
    'exercicios'
  );

  // Search & filter across 500+ exercises
  const [searchQuery, setSearchQuery] = useState('');
  const [filterGroup, setFilterGroup] = useState<'all' | MuscleGroup>('all');
  const [mobilitySubFilter, setMobilitySubFilter] = useState<MobilityCatalogFilter>('all');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [recentAddedNames, setRecentAddedNames] = useState<string[]>([]);
  const [feedbackBanner, setFeedbackBanner] = useState<{ msg: string; editName?: string } | null>(
    null
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() => getSyncStatus());
  const [isCloudSaving, setIsCloudSaving] = useState(false);
  const [isImportingLib, setIsImportingLib] = useState(false);
  const libImportInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => subscribeToSyncStatus(setSyncStatus), []);

  const customExercisesCount = useMemo(
    () => getCustomExerciseLibraryItems(store).length,
    [store]
  );

  const handleCloudSaveLibrary = async () => {
    if (isCloudSaving) return;
    setIsCloudSaving(true);
    try {
      const res = await syncExerciseLibraryToCloud(getLatestStore());
      if (res.ok) {
        appToast(
          `Biblioteca salva na nuvem! ${res.customCount} exercício(s) personalizados protegidos no servidor e Firebase.`,
          'success'
        );
      } else {
        appToast(
          res.error ||
            'Salvo localmente no aparelho; a sincronização com a nuvem será concluída ao reconectar.',
          res.offline ? 'info' : 'error'
        );
      }
    } catch (err: any) {
      appToast(err?.message || 'Erro ao salvar biblioteca na nuvem.', 'error');
    } finally {
      setIsCloudSaving(false);
    }
  };

  const handleExportLibrary = () => {
    const res = exportExerciseLibraryJSON(store);
    appToast(
      `Backup baixado (${res.customCount} exercício(s) personalizados de ${res.totalCount} no catálogo).`,
      'success'
    );
  };

  const handleImportLibraryFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsImportingLib(true);
    try {
      const res = await importExerciseLibraryJSON(file);
      onUpdateStore(res.store);
      appToast(
        `${res.importedCount} exercício(s) restaurado(s) e enviados para a nuvem!`,
        'success'
      );
    } catch (err: any) {
      appToast(err?.message || 'Erro ao importar biblioteca.', 'error');
    } finally {
      setIsImportingLib(false);
    }
  };

  // Create Exercise Form state (Single & Batch)
  const [createMode, setCreateMode] = useState<'single' | 'batch'>('single');
  const [showAdvancedCreate, setShowAdvancedCreate] = useState<boolean>(false);
  const [newExName, setNewExName] = useState('');
  const [newExGroup, setNewExGroup] = useState<MuscleGroup>('Pernas');
  const [newExMobilityMode, setNewExMobilityMode] = useState<MobilityPrescriptionMode>('reps');
  const [newExStretchType, setNewExStretchType] = useState<StretchType>('dinamico');
  const [newExDefaultRestSec, setNewExDefaultRestSec] = useState<number>(0);
  const [newExDefaultMethod, setNewExDefaultMethod] =
    useState<TrainingMethodology>('Tradicional');
  const [newExDefaultDetail, setNewExDefaultDetail] = useState<string>('');
  const [newExMethods, setNewExMethods] =
    useState<TrainingMethodology[]>(DEFAULT_SELECTED_METHODS);
  const [newExVideoUrl, setNewExVideoUrl] = useState<string>('');
  const [newExPhoto, setNewExPhoto] = useState<string | null>(null);
  const [newExDesc, setNewExDesc] = useState<string>('');
  const [batchText, setBatchText] = useState<string>('');

  // Unified Full Exercise Editor Modal state
  const [editingEx, setEditingEx] = useState<ExerciseLibraryItem | null>(null);
  const [draftName, setDraftName] = useState<string>('');
  const [draftGroup, setDraftGroup] = useState<MuscleGroup>('Pernas');
  const [draftMobilityMode, setDraftMobilityMode] = useState<MobilityPrescriptionMode>('reps');
  const [draftStretchType, setDraftStretchType] = useState<StretchType>('dinamico');
  const [draftRpgChain, setDraftRpgChain] = useState<RpgChain>('cadeia_mestra');
  const [draftRpgInjuryTarget, setDraftRpgInjuryTarget] = useState<string>('');
  const [draftRpgProtocolNote, setDraftRpgProtocolNote] = useState<string>('');
  const [draftDefaultRestSec, setDraftDefaultRestSec] = useState<number>(0);
  const [draftPhoto, setDraftPhoto] = useState<string | null>(null);
  const [draftVideoUrl, setDraftVideoUrl] = useState<string>('');
  const [draftDesc, setDraftDesc] = useState<string>('');
  const [draftDefaultMethod, setDraftDefaultMethod] =
    useState<TrainingMethodology>('Tradicional');
  const [draftDefaultDetail, setDraftDefaultDetail] = useState<string>('');
  const [draftMethodOptions, setDraftMethodOptions] = useState<TrainingMethodology[]>([]);
  const [newExRpgChain, setNewExRpgChain] = useState<RpgChain>('cadeia_mestra');
  const [newExRpgInjuryTarget, setNewExRpgInjuryTarget] = useState<string>('');
  const [newExRpgProtocolNote, setNewExRpgProtocolNote] = useState<string>('');

  const processImage = async (file: File, callback: (url: string) => void) => {
    try {
      const compressed = await compressImageToDataUrl(file, {
        maxDimension: 600,
        quality: 0.85,
        preferredFormat: 'auto',
      });
      callback(compressed);
    } catch (err: any) {
      appToast(err?.message || 'Não foi possível processar esta imagem.', 'error');
    }
  };

  const openUnifiedEditor = (ex: ExerciseLibraryItem) => {
    const rec = getRecommendedMethodologies(ex);
    const defMethod = ex.defaultMethod || 'Tradicional';
    const defMeta = METHODOLOGIES.find((m) => m.id === defMethod);
    const fallbackStd = getExerciseStandardDescription(ex.n, ex);
    setEditingEx(ex);
    setDraftName(ex.n);
    setDraftGroup(ex.g);
    setDraftMobilityMode(ex.mobilityMode || 'reps');
    setDraftStretchType(ex.stretchType || 'dinamico');
    setDraftRpgChain(ex.rpgChain || 'cadeia_mestra');
    setDraftRpgInjuryTarget(ex.rpgInjuryTarget || '');
    setDraftRpgProtocolNote(ex.rpgProtocolNote || '');
    setDraftDefaultRestSec(ex.defaultRestSec || 0);
    setDraftPhoto(ex.im || null);
    setDraftVideoUrl(ex.v || '');
    setDraftDesc(
      ex.desc?.trim() ||
        `Postura: ${fallbackStd.postura}\nProfundidade: ${fallbackStd.profundidade}\nTrajetória: ${fallbackStd.trajetoria}`
    );
    setDraftDefaultMethod(defMethod);
    setDraftDefaultDetail(ex.defaultMethodDetail ?? defMeta?.defaultDetail ?? '');
    setDraftMethodOptions(rec);
  };

  const buildNewExerciseItem = (name: string): ExerciseLibraryItem => {
    const ensuredMethods = newExMethods.includes(newExDefaultMethod)
      ? newExMethods
      : [newExDefaultMethod, ...newExMethods];

    const item: ExerciseLibraryItem = {
      n: name,
      g: newExGroup,
      defaultMethod: newExDefaultMethod,
      ...(newExDefaultDetail.trim() ? { defaultMethodDetail: newExDefaultDetail.trim() } : {}),
      ...(newExDesc.trim() ? { desc: newExDesc.trim() } : {}),
      methodOptions: ensuredMethods.length > 0 ? ensuredMethods : ['Tradicional'],
      ...(newExGroup === 'Mobilidade'
        ? { mobilityMode: newExMobilityMode, stretchType: newExStretchType }
        : {}),
      ...(newExGroup === 'RPG'
        ? {
            rpgChain: newExRpgChain,
            ...(newExRpgInjuryTarget.trim() ? { rpgInjuryTarget: newExRpgInjuryTarget.trim() } : {}),
            ...(newExRpgProtocolNote.trim() ? { rpgProtocolNote: newExRpgProtocolNote.trim() } : {}),
          }
        : {}),
      ...(newExDefaultRestSec > 0
        ? { defaultRestSec: newExDefaultRestSec }
        : newExGroup === 'Mobilidade'
        ? { defaultRestSec: 30 }
        : newExGroup === 'RPG'
        ? { defaultRestSec: 45 }
        : {}),
      ...(newExPhoto ? { im: newExPhoto } : {}),
      ...(newExVideoUrl.trim() ? { v: newExVideoUrl.trim() } : {}),
    };

    const autoThumb = getExerciseThumbnailUrl(item);
    if (autoThumb && !item.im) {
      item.im = autoThumb;
    }
    return item;
  };

  const handleAddExercise = (openEditorAfter = false) => {
    const name = newExName.replace(/['"<>]/g, '').trim();
    if (!name) return;

    const existing = store.lib.find((ex) => ex.n.toLowerCase() === name.toLowerCase());
    if (existing) {
      setFeedbackBanner({
        msg: `"${existing.n}" já existe na biblioteca. Você pode editar suas funções agora.`,
        editName: existing.n,
      });
      if (openEditorAfter) {
        openUnifiedEditor(existing);
      }
      return;
    }

    const latest = getLatestStore();
    const newItem = buildNewExerciseItem(name);
    const updatedRemoved = (latest.removedLibNames || []).filter(
      (r) => r.toLowerCase() !== newItem.n.toLowerCase()
    );
    const updatedStore: TeamStore = {
      ...latest,
      lib: [newItem, ...latest.lib],
      removedLibNames: updatedRemoved,
    };

    const committed = saveStore(updatedStore, { immediate: true });
    onUpdateStore(committed);
    setRecentAddedNames((prev) => [newItem.n, ...prev.filter((n) => n !== newItem.n)].slice(0, 12));
    setNewExName('');
    setNewExVideoUrl('');
    setNewExPhoto(null);
    setNewExDesc('');
    setNewExRpgInjuryTarget('');
    setNewExRpgProtocolNote('');

    if (openEditorAfter) {
      openUnifiedEditor(newItem);
    } else {
      setFeedbackBanner({
        msg: `Exercício "${newItem.n}" adicionado em ${newItem.g}!`,
        editName: newItem.n,
      });
    }
  };

  const handleBatchAddExercises = (e: React.FormEvent) => {
    e.preventDefault();
    const rawNames = batchText
      .split(/[\n,;]+/)
      .map((item) => item.replace(/['"<>]/g, '').trim())
      .filter(Boolean);

    if (rawNames.length === 0) return;

    const existingLower = new Set(store.lib.map((ex) => ex.n.toLowerCase()));
    const uniqueNewItems: ExerciseLibraryItem[] = [];

    rawNames.forEach((name) => {
      const lower = name.toLowerCase();
      if (!existingLower.has(lower)) {
        existingLower.add(lower);
        uniqueNewItems.push(buildNewExerciseItem(name));
      }
    });

    if (uniqueNewItems.length === 0) {
      setFeedbackBanner({ msg: 'Todos os exercícios digitados já existem na biblioteca.' });
      return;
    }

    const latest = getLatestStore();
    const addedLower = new Set(uniqueNewItems.map((i) => i.n.toLowerCase()));
    const updatedRemoved = (latest.removedLibNames || []).filter(
      (r) => !addedLower.has(r.toLowerCase())
    );
    const updatedStore: TeamStore = {
      ...latest,
      lib: [...uniqueNewItems, ...latest.lib],
      removedLibNames: updatedRemoved,
    };

    const committed = saveStore(updatedStore, { immediate: true });
    onUpdateStore(committed);
    setRecentAddedNames((prev) =>
      [...uniqueNewItems.map((i) => i.n), ...prev].slice(0, 15)
    );
    setBatchText('');
    setNewExRpgInjuryTarget('');
    setNewExRpgProtocolNote('');
    setFeedbackBanner({
      msg: `${uniqueNewItems.length} exercício(s) inserido(s) de uma vez em ${newExGroup}!`,
      editName: uniqueNewItems[0].n,
    });
  };

  const handleSaveUnifiedExercise = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEx) return;

    const isCoreLift = ['Agachamento', 'Supino', 'Terra'].includes(editingEx.n);
    const cleanedName = isCoreLift
      ? editingEx.n
      : draftName.replace(/['"<>]/g, '').trim() || editingEx.n;

    if (
      cleanedName !== editingEx.n &&
      store.lib.some((ex) => ex.n.toLowerCase() === cleanedName.toLowerCase())
    ) {
      appToast(`Já existe um exercício chamado "${cleanedName}".`, 'error');
      return;
    }

    const ensuredOptions = draftMethodOptions.includes(draftDefaultMethod)
      ? draftMethodOptions
      : [draftDefaultMethod, ...draftMethodOptions];

    const latest = getLatestStore();
    const updatedLib = latest.lib.map((ex) => {
      if (ex.n !== editingEx.n) return ex;
      const {
        defaultMethodDetail: _removedDetail,
        im: _removedIm,
        v: _removedV,
        desc: _removedDesc,
        mobilityMode: _removedMobMode,
        stretchType: _removedStretch,
        defaultRestSec: _removedRest,
        rpgChain: _removedRpgChain,
        rpgInjuryTarget: _removedRpgTarget,
        rpgProtocolNote: _removedRpgNote,
        ...rest
      } = ex;
      const updatedItem: ExerciseLibraryItem = {
        ...rest,
        n: cleanedName,
        g: draftGroup,
        defaultMethod: draftDefaultMethod,
        ...(draftDefaultDetail.trim()
          ? { defaultMethodDetail: draftDefaultDetail.trim() }
          : {}),
        ...(draftDesc.trim() ? { desc: draftDesc.trim() } : {}),
        methodOptions: ensuredOptions,
        ...(draftGroup === 'Mobilidade'
          ? { mobilityMode: draftMobilityMode, stretchType: draftStretchType }
          : {}),
        ...(draftGroup === 'RPG'
          ? {
              rpgChain: draftRpgChain,
              ...(draftRpgInjuryTarget.trim()
                ? { rpgInjuryTarget: draftRpgInjuryTarget.trim() }
                : {}),
              ...(draftRpgProtocolNote.trim()
                ? { rpgProtocolNote: draftRpgProtocolNote.trim() }
                : {}),
            }
          : {}),
        ...(draftDefaultRestSec > 0 ? { defaultRestSec: draftDefaultRestSec } : {}),
        ...(draftPhoto ? { im: draftPhoto } : {}),
        ...(draftVideoUrl.trim() ? { v: draftVideoUrl.trim() } : {}),
      };

      const autoThumb = getExerciseThumbnailUrl(updatedItem);
      if (autoThumb && !updatedItem.im) {
        updatedItem.im = autoThumb;
      }
      return updatedItem;
    });

    const updatedStudents =
      cleanedName !== editingEx.n
        ? latest.students.map((s) => ({
            ...s,
            updatedAt: new Date().toISOString(),
            weeks: s.weeks.map((w) => ({
              ...w,
              ex: w.ex.map((x) => (x.n === editingEx.n ? { ...x, n: cleanedName } : x)),
            })),
          }))
        : latest.students;

    const nextRemoved = new Set(latest.removedLibNames || []);
    if (cleanedName !== editingEx.n) {
      nextRemoved.add(editingEx.n);
    }
    nextRemoved.delete(cleanedName);

    const updatedStore: TeamStore = {
      ...latest,
      lib: updatedLib,
      students: updatedStudents,
      removedLibNames: Array.from(nextRemoved),
    };

    const committed = saveStore(updatedStore, { immediate: true });
    onUpdateStore(committed);
    setEditingEx(null);
    setFeedbackBanner({
      msg: `Funções e dados de "${cleanedName}" salvos!`,
      editName: cleanedName,
    });
  };

  const handleSetImage = (name: string, file: File) => {
    processImage(file, (url) => {
      const latest = getLatestStore();
      const updatedLib = latest.lib.map((ex) => (ex.n === name ? { ...ex, im: url } : ex));
      const updatedStore = { ...latest, lib: updatedLib };
      const committed = saveStore(updatedStore, { immediate: true });
      onUpdateStore(committed);
    });
  };

  const handleDeleteExercise = async (name: string) => {
    if (
      await appConfirm(`Remover "${name}" da biblioteca de exercícios?`, {
        title: 'Remover Exercício',
        confirmLabel: 'Remover',
        danger: true,
      })
    ) {
      const latest = getLatestStore();
      const updatedLib = latest.lib.filter((ex) => ex.n !== name);
      const nextRemoved = Array.from(new Set([...(latest.removedLibNames || []), name]));
      const updatedStore = { ...latest, lib: updatedLib, removedLibNames: nextRemoved };
      const committed = saveStore(updatedStore, { immediate: true });
      onUpdateStore(committed);
      appToast(`"${name}" removido da biblioteca.`, 'info');
    }
  };

  const filteredExercises = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return store.lib.filter((e) => {
      if (filterGroup !== 'all' && e.g !== filterGroup) return false;
      if (q) {
        return e.n.toLowerCase().includes(q) || e.g.toLowerCase().includes(q);
      }
      return true;
    });
  }, [store.lib, searchQuery, filterGroup]);

  const isSearchingOrFiltering = searchQuery.trim().length > 0 || filterGroup !== 'all';

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Workspace Tab Switcher: Exercícios vs Estruturas de Treino vs Estúdio de Vídeo IA */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-1.5 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveSubTab('exercicios')}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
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
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeSubTab === 'templates'
                ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] shadow-md'
                : 'text-[#ab9a86] hover:text-[#f2e8d2]'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Estruturas / Templates ({(store.templates || []).length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('video_ia')}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeSubTab === 'video_ia'
                ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] shadow-md'
                : 'text-[#ab9a86] hover:text-[#f2e8d2]'
            }`}
          >
            <Film className="w-4 h-4" />
            <span>Estúdio de Vídeo IA</span>
          </button>
        </div>
        <span className="hidden md:block text-[11px] text-[#ab9a86] pr-3">
          {activeSubTab === 'exercicios'
            ? 'Catálogo de movimentos, mídias e metodologias padrão'
            : activeSubTab === 'templates'
            ? 'Estruturas reutilizáveis para novos alunos e blocos de transição'
            : 'Geração de vídeos demonstrativos em 16:9 ou 9:16 com texto ou voz'}
        </span>
      </div>

      {activeSubTab === 'templates' ? (
        <TemplateManager
          store={store}
          readOnly={readOnly}
          onUpdateStore={onUpdateStore}
        />
      ) : activeSubTab === 'video_ia' ? (
        <AIVideoStudioPanel
          store={store}
          readOnly={readOnly}
          onUpdateStore={onUpdateStore}
        />
      ) : (
        <>
          {/* Proteção & Backup da Biblioteca */}
          {!readOnly && (
            <div className="card-viking p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-[#d9ac3c]/35 bg-gradient-to-r from-[#1a0f0e] via-[#1f1210] to-[#170d0c]">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#d9ac3c]/15 border border-[#d9ac3c]/40 flex items-center justify-center shrink-0 text-[#d9ac3c]">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-cinzel text-sm md:text-base font-bold text-[#f2e8d2]">
                      Proteção &amp; Backup da Biblioteca
                    </h3>
                    {syncStatus.phase === 'syncing' || isCloudSaving ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] font-semibold">
                        <RefreshCw className="w-3 h-3 animate-spin" />
                        Salvando na nuvem...
                      </span>
                    ) : syncStatus.phase === 'offline' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-500/15 border border-orange-500/40 text-orange-300 text-[11px] font-semibold">
                        <WifiOff className="w-3 h-3" />
                        Salvo no dispositivo (aguardando rede)
                      </span>
                    ) : syncStatus.hasPending ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] font-semibold">
                        <Clock className="w-3 h-3" />
                        Envio pendente
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold">
                        <Check className="w-3 h-3" />
                        Salvo na nuvem
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#ab9a86]">
                    <strong className="text-[#d9ac3c]">{customExercisesCount}</strong> exercício(s) personalizados/editados e{' '}
                    <strong className="text-[#f2e8d2]">{store.lib.length}</strong> no catálogo total gravados automaticamente no Firebase, servidor e dispositivo.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCloudSaveLibrary}
                  disabled={isCloudSaving}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs flex items-center gap-1.5 hover:brightness-110 disabled:opacity-60 cursor-pointer shadow-md"
                >
                  {isCloudSaving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CloudUpload className="w-4 h-4" />
                  )}
                  <span>{isCloudSaving ? 'Salvando...' : 'Salvar Biblioteca na Nuvem'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportLibrary}
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] font-semibold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-[#d9ac3c]" />
                  <span>Exportar (.json)</span>
                </button>

                <button
                  type="button"
                  onClick={() => libImportInputRef.current?.click()}
                  disabled={isImportingLib}
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] font-semibold text-xs flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
                >
                  {isImportingLib ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#d9ac3c]" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-[#d9ac3c]" />
                  )}
                  <span>Importar (.json)</span>
                </button>
                <input
                  ref={libImportInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportLibraryFile}
                  className="hidden"
                />
              </div>
            </div>
          )}

          {/* Create Exercise Card (Fast Single + All-at-Once Batch Mode) */}
          {!readOnly && (
            <div className="card-viking p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
                    Adicionar Exercício na Biblioteca
                  </h3>
                  <p className="text-xs text-[#ab9a86]">
                    Cadastre com todas as funções de uma vez ou insira vários exercícios em lote.
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
                  <button
                    type="button"
                    onClick={() => setCreateMode('single')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                      createMode === 'single'
                        ? 'bg-[#d9ac3c] text-black'
                        : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Um Exercício</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateMode('batch')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                      createMode === 'batch'
                        ? 'bg-[#d9ac3c] text-black'
                        : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                    }`}
                  >
                    <ListPlus className="w-3.5 h-3.5" />
                    <span>Vários de uma vez</span>
                  </button>
                </div>
              </div>

              {createMode === 'single' ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAddExercise(false);
                  }}
                  className="space-y-3"
                >
                  <div className="flex flex-wrap items-center gap-2.5">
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
                      className="bg-[#211312] border border-[#3b1b18] rounded-xl px-3.5 py-2.5 text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                    >
                      {MUSCLE_GROUPS.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setShowAdvancedCreate((prev) => !prev)}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                        showAdvancedCreate
                          ? 'bg-[#2a2008] border-[#d9ac3c] text-[#d9ac3c]'
                          : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                      }`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>{showAdvancedCreate ? 'Ocultar Mídia/Protocolo' : 'Mídia e Protocolo'}</span>
                    </button>
                  </div>

                  {/* Expanded inline fields to fill everything at once */}
                  {showAdvancedCreate && (
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 p-3.5 rounded-xl bg-[#1a0f0e] border border-[#3b1b18] text-xs">
                      <div className="md:col-span-4 space-y-1">
                        <label className="text-[#d9ac3c] font-bold block">Metodologia Padrão</label>
                        <select
                          value={newExDefaultMethod}
                          onChange={(e) => {
                            const nextM = e.target.value as TrainingMethodology;
                            setNewExDefaultMethod(nextM);
                            if (!newExMethods.includes(nextM)) {
                              setNewExMethods((prev) => [nextM, ...prev]);
                            }
                            const meta = METHODOLOGIES.find((m) => m.id === nextM);
                            if (meta?.defaultDetail && !newExDefaultDetail.trim()) {
                              setNewExDefaultDetail(meta.defaultDetail);
                            }
                          }}
                          className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-3 py-2 text-[#f2e8d2] focus:outline-none"
                        >
                          {METHODOLOGIES.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="md:col-span-8 space-y-1">
                        <label className="text-[#ab9a86] font-semibold block">
                          Protocolo / Instrução Padrão (Opcional)
                        </label>
                        <input
                          type="text"
                          value={newExDefaultDetail}
                          onChange={(e) => setNewExDefaultDetail(e.target.value)}
                          placeholder={
                            METHODOLOGIES.find((m) => m.id === newExDefaultMethod)?.defaultDetail ||
                            'Ex: 2 drops (-20%), pausa de 2s no fundo...'
                          }
                          className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-3 py-2 text-[#f2e8d2] focus:outline-none"
                        />
                      </div>

                      <div className="md:col-span-7 space-y-1">
                        <label className="text-[#ab9a86] font-semibold flex items-center gap-1.5">
                          <Video className="w-3.5 h-3.5 text-[#d9ac3c]" />
                          <span>URL do Vídeo Demonstrativo (YouTube/MP4 - Opcional)</span>
                        </label>
                        <input
                          type="text"
                          value={newExVideoUrl}
                          onChange={(e) => setNewExVideoUrl(e.target.value)}
                          placeholder="https://youtube.com/watch?v=..."
                          className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-3 py-2 text-[#f2e8d2] focus:outline-none"
                        />
                      </div>

                      <div className="md:col-span-5 space-y-1">
                        <label className="text-[#ab9a86] font-semibold block">
                          Foto / Thumbnail (Opcional)
                        </label>
                        <div className="flex items-center gap-2">
                          <label className="flex-1 px-3 py-2 rounded-lg bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#d9ac3c] font-semibold cursor-pointer flex items-center justify-center gap-1.5">
                            <Camera className="w-3.5 h-3.5" />
                            <span>{newExPhoto ? 'Trocar Foto' : 'Carregar Foto'}</span>
                            <input
                              type="file"
                              accept={IMAGE_ACCEPT_ATTR}
                              className="sr-only"
                              onChange={(ev) => {
                                if (ev.target.files?.[0]) {
                                  void processImage(ev.target.files[0], (url) => setNewExPhoto(url));
                                }
                                ev.target.value = '';
                              }}
                            />
                          </label>
                          {newExPhoto && (
                            <button
                              type="button"
                              onClick={() => setNewExPhoto(null)}
                              className="px-2.5 py-2 rounded-lg border border-[#3b1b18] text-[#c0261c] hover:bg-[#c0261c]/20 cursor-pointer"
                            >
                              Remover
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="md:col-span-12 space-y-1">
                        <label className="text-[#ab9a86] font-semibold block">
                          Tempo de Descanso Padrão (Opcional)
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => setNewExDefaultRestSec(0)}
                            className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                              newExDefaultRestSec === 0
                                ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                            }`}
                          >
                            Automático
                          </button>
                          {REST_TIME_PRESETS.map((sec) => (
                            <button
                              key={sec}
                              type="button"
                              onClick={() => setNewExDefaultRestSec(sec)}
                              className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-semibold tabular-nums whitespace-nowrap cursor-pointer ${
                                newExDefaultRestSec === sec
                                  ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                  : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                              }`}
                            >
                              {formatRestDuration(sec)}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="md:col-span-12 space-y-1">
                        <label className="text-[#ab9a86] font-semibold block">
                          Descrição Técnica Padrão (Postura, Profundidade, Trajetória — usada pela IA nos vídeos)
                        </label>
                        <textarea
                          rows={2}
                          value={newExDesc}
                          onChange={(e) => setNewExDesc(e.target.value)}
                          placeholder="Ex: Postura firme e bracing ativo; amplitude completa sem perder alinhamento lombar; trajetória controlada."
                          className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-3 py-2 text-[#f2e8d2] focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {/* Mobility Configuration when Mobilidade is selected */}
                  {newExGroup === 'Mobilidade' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#1a0f0e] border border-[#d9ac3c]/40 text-xs">
                      <div className="space-y-1.5">
                        <label className="text-[#d9ac3c] font-bold block">
                          Formato da Mobilidade
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setNewExMobilityMode('reps')}
                            className={`min-h-[40px] px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                              newExMobilityMode === 'reps'
                                ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                            }`}
                          >
                            Séries / Repetições
                          </button>
                          <button
                            type="button"
                            onClick={() => setNewExMobilityMode('isometria')}
                            className={`min-h-[40px] px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                              newExMobilityMode === 'isometria'
                                ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                            }`}
                          >
                            Isometria (Tempo)
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[#d9ac3c] font-bold block">
                          Tipo de Alongamento
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setNewExStretchType('dinamico')}
                            className={`min-h-[40px] px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                              newExStretchType === 'dinamico'
                                ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                            }`}
                          >
                            Along. Dinâmico
                          </button>
                          <button
                            type="button"
                            onClick={() => setNewExStretchType('estatico')}
                            className={`min-h-[40px] px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                              newExStretchType === 'estatico'
                                ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                            }`}
                          >
                            Along. Estático
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* RPG Configuration when RPG is selected */}
                  {newExGroup === 'RPG' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#1a0f0e] border border-[#d9ac3c]/40 text-xs">
                      <div className="space-y-1">
                        <label className="text-[#d9ac3c] font-bold block">Cadeia Postural (RPG)</label>
                        <select
                          value={newExRpgChain}
                          onChange={(e) => setNewExRpgChain(e.target.value as RpgChain)}
                          className="w-full min-h-[38px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-[#f2e8d2] focus:outline-none"
                        >
                          {Object.entries(RPG_CHAIN_LABELS).map(([key, info]) => (
                            <option key={key} value={key}>
                              {info.label}
                            </option>
                          ))}
                        </select>
                        <p className="text-[10px] text-[#ab9a86]">
                          {RPG_CHAIN_LABELS[newExRpgChain]?.desc}
                        </p>
                      </div>
                      <div className="space-y-2">
                        <div>
                          <label className="text-[#d9ac3c] font-bold block mb-1">
                            Região / Alvo Clínico
                          </label>
                          <input
                            type="text"
                            value={newExRpgInjuryTarget}
                            onChange={(e) => setNewExRpgInjuryTarget(e.target.value)}
                            placeholder="Ex: Lombalgia, Escápula, Hérnia L4-L5"
                            className="w-full min-h-[38px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-[#f2e8d2] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[#ab9a86] font-semibold block mb-1">
                            Nota / Alerta do Protocolo RPG
                          </label>
                          <input
                            type="text"
                            value={newExRpgProtocolNote}
                            onChange={(e) => setNewExRpgProtocolNote(e.target.value)}
                            placeholder="Ex: Expiração lenta contínua; evitar compensação lombar"
                            className="w-full min-h-[38px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-[#f2e8d2] focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Quick Methodology Chips */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-[#ab9a86] font-semibold flex items-center gap-1.5">
                        <Flame className="w-3.5 h-3.5 text-[#d9ac3c]" />
                        Metodologias liberadas neste exercício:
                      </span>
                      <div className="flex items-center gap-2 text-[10px]">
                        <button
                          type="button"
                          onClick={() => setNewExMethods(METHODOLOGIES.map((m) => m.id))}
                          className="text-[#d9ac3c] hover:underline font-semibold cursor-pointer"
                        >
                          Selecionar todas
                        </button>
                        <button
                          type="button"
                          onClick={() => setNewExMethods(DEFAULT_SELECTED_METHODS)}
                          className="text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
                        >
                          Padrão
                        </button>
                      </div>
                    </div>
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

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="submit"
                      className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs sm:text-sm hover:brightness-110 flex items-center gap-1.5 shadow-md cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Adicionar na Biblioteca</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddExercise(true)}
                      className="px-4 py-2.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black font-bold text-xs sm:text-sm flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <SlidersHorizontal className="w-4 h-4" />
                      <span>Adicionar e Editar Funções Agora</span>
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleBatchAddExercises} className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="md:col-span-8">
                      <label className="block text-xs text-[#ab9a86] font-semibold mb-1">
                        Lista de Exercícios (1 por linha ou separados por vírgula)
                      </label>
                      <textarea
                        value={batchText}
                        onChange={(e) => setBatchText(e.target.value)}
                        rows={4}
                        placeholder={`Ex:\nCadeira Adutora Máquina\nElevação Pélvica Unilateral\nPanturrilha no Smith`}
                        className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl p-3 text-sm text-[#f2e8d2] focus:outline-none"
                        required
                      />
                    </div>
                    <div className="md:col-span-4 space-y-2.5">
                      <div>
                        <label className="block text-xs text-[#ab9a86] font-semibold mb-1">
                          Grupo Muscular do Lote
                        </label>
                        <select
                          value={newExGroup}
                          onChange={(e) => setNewExGroup(e.target.value as MuscleGroup)}
                          className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                        >
                          {MUSCLE_GROUPS.map((g) => (
                            <option key={g} value={g}>
                              {g}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-[#ab9a86] font-semibold mb-1">
                          Metodologia Padrão do Lote
                        </label>
                        <select
                          value={newExDefaultMethod}
                          onChange={(e) =>
                            setNewExDefaultMethod(e.target.value as TrainingMethodology)
                          }
                          className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                        >
                          {METHODOLOGIES.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      {newExGroup === 'Mobilidade' && (
                        <div className="space-y-2 p-2.5 rounded-xl bg-[#1a0f0e] border border-[#d9ac3c]/40 text-xs">
                          <div className="space-y-1">
                            <span className="text-[11px] font-bold text-[#d9ac3c] block">
                              Formato do Lote
                            </span>
                            <div className="grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                onClick={() => setNewExMobilityMode('reps')}
                                className={`min-h-[36px] px-2 py-1 rounded-lg border font-semibold cursor-pointer ${
                                  newExMobilityMode === 'reps'
                                    ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                    : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                                }`}
                              >
                                Séries / Reps
                              </button>
                              <button
                                type="button"
                                onClick={() => setNewExMobilityMode('isometria')}
                                className={`min-h-[36px] px-2 py-1 rounded-lg border font-semibold cursor-pointer ${
                                  newExMobilityMode === 'isometria'
                                    ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                    : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                                }`}
                              >
                                Isometria
                              </button>
                            </div>
                          </div>
                          <div className="space-y-1">
                            <span className="text-[11px] font-bold text-[#d9ac3c] block">
                              Tipo de Alongamento
                            </span>
                            <div className="grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                onClick={() => setNewExStretchType('dinamico')}
                                className={`min-h-[36px] px-2 py-1 rounded-lg border font-semibold cursor-pointer ${
                                  newExStretchType === 'dinamico'
                                    ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                    : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                                }`}
                              >
                                Dinâmico
                              </button>
                              <button
                                type="button"
                                onClick={() => setNewExStretchType('estatico')}
                                className={`min-h-[36px] px-2 py-1 rounded-lg border font-semibold cursor-pointer ${
                                  newExStretchType === 'estatico'
                                    ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                    : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                                }`}
                              >
                                Estático
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                      {newExGroup === 'RPG' && (
                        <div className="space-y-2 p-2.5 rounded-xl bg-[#1a0f0e] border border-[#d9ac3c]/40 text-xs">
                          <div>
                            <label className="text-[11px] font-bold text-[#d9ac3c] block mb-1">
                              Cadeia Postural do Lote
                            </label>
                            <select
                              value={newExRpgChain}
                              onChange={(e) => setNewExRpgChain(e.target.value as RpgChain)}
                              className="w-full bg-[#150c0c] border border-[#3b1b18] rounded-lg px-2 py-1.5 text-xs text-[#f2e8d2]"
                            >
                              {Object.entries(RPG_CHAIN_LABELS).map(([key, info]) => (
                                <option key={key} value={key}>
                                  {info.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="text-[11px] font-semibold text-[#ab9a86] block mb-1">
                              Alvo Clínico (opcional)
                            </label>
                            <input
                              type="text"
                              value={newExRpgInjuryTarget}
                              onChange={(e) => setNewExRpgInjuryTarget(e.target.value)}
                              placeholder="Ex: Lombalgia, Cervicalgia"
                              className="w-full bg-[#150c0c] border border-[#3b1b18] rounded-lg px-2 py-1.5 text-xs text-[#f2e8d2]"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-semibold text-[#ab9a86] block mb-1">
                              Protocolo / Alerta (opcional)
                            </label>
                            <input
                              type="text"
                              value={newExRpgProtocolNote}
                              onChange={(e) => setNewExRpgProtocolNote(e.target.value)}
                              placeholder="Ex: Expiração ativa e auto-crescimento"
                              className="w-full bg-[#150c0c] border border-[#3b1b18] rounded-lg px-2 py-1.5 text-xs text-[#f2e8d2]"
                            />
                          </div>
                        </div>
                      )}
                      <button
                        type="submit"
                        className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs sm:text-sm hover:brightness-110 flex items-center justify-center gap-1.5 shadow-md cursor-pointer"
                      >
                        <ListPlus className="w-4 h-4" />
                        <span>Inserir Todos de Uma Vez</span>
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* Quick Feedback Toast with Instant "Edit Functions" Button */}
              {feedbackBanner && (
                <div className="p-3 rounded-xl bg-[#2a2008] border border-[#d9ac3c]/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-[#f2e8d2] font-semibold">
                    <Sparkles className="w-4 h-4 text-[#d9ac3c] flex-none" />
                    <span>{feedbackBanner.msg}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {feedbackBanner.editName && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = store.lib.find((x) => x.n === feedbackBanner.editName);
                          if (target) openUnifiedEditor(target);
                        }}
                        className="px-3 py-1 rounded-lg bg-[#d9ac3c] text-black font-bold hover:brightness-110 cursor-pointer flex items-center gap-1"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span>Editar Funções & Mídia</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setFeedbackBanner(null)}
                      className="text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Recently Added / Edited Quick Strip */}
          {!readOnly && recentAddedNames.length > 0 && (
            <div className="card-viking p-4 space-y-2 border-[#d9ac3c]/40">
              <span className="text-xs font-bold text-[#d9ac3c] block">
                ⚡ Adicionados Agora (clique para editar funções rapidamente):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {recentAddedNames.map((name) => {
                  const item = store.lib.find((x) => x.n === name);
                  if (!item) return null;
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => openUnifiedEditor(item)}
                      className="px-3 py-1.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 hover:bg-[#d9ac3c] hover:text-black text-xs font-bold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Edit className="w-3 h-3" />
                      <span>{item.n}</span>
                      <span className="opacity-70 text-[10px]">({item.g})</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Fast Search & Muscle Group Filter Bar (for 500+ exercises) */}
          <div className="card-viking p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-[#ab9a86] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={`Buscar entre ${store.lib.length} exercícios...`}
                  className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl pl-10 pr-8 py-2 text-sm text-[#f2e8d2] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <span className="text-xs text-[#ab9a86] font-semibold tabular-nums">
                {filteredExercises.length} encontrado(s)
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setFilterGroup('all')}
                className={`px-3 py-1 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                  filterGroup === 'all'
                    ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                    : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                Todos ({store.lib.length})
              </button>
              {MUSCLE_GROUPS.map((g) => {
                const count = store.lib.filter((e) => e.g === g).length;
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setFilterGroup(g)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                      filterGroup === g
                        ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                        : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                    }`}
                  >
                    {g} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Muscle Group Sections */}
          {MUSCLE_GROUPS.map((g) => {
            if (filterGroup !== 'all' && filterGroup !== g) return null;
            const rawGroupExercises = filteredExercises.filter((e) => e.g === g);
            if (!rawGroupExercises.length) return null;

            const isMobilityGroup = g === 'Mobilidade';
            const groupExercises = isMobilityGroup
              ? rawGroupExercises.filter((e) => {
                  const mode = e.mobilityMode || 'reps';
                  const stretch = e.stretchType || 'dinamico';
                  if (mobilitySubFilter === 'reps') return mode === 'reps';
                  if (mobilitySubFilter === 'isometria') return mode === 'isometria';
                  if (mobilitySubFilter === 'dinamico') return stretch === 'dinamico';
                  if (mobilitySubFilter === 'estatico') return stretch === 'estatico';
                  return true;
                })
              : rawGroupExercises;

            const isExpanded =
              isSearchingOrFiltering ||
              (isMobilityGroup && mobilitySubFilter !== 'all') ||
              !!expandedGroups[g];
            const visibleExercises = isExpanded ? groupExercises : groupExercises.slice(0, 18);
            const hiddenCount = groupExercises.length - visibleExercises.length;

            const renderExerciseCard = (e: ExerciseLibraryItem) => {
              const methodsForEx = getRecommendedMethodologies(e);
              const nonTradMethods = methodsForEx.filter((m) => m !== 'Tradicional');
              const previewMethods = (
                nonTradMethods.length > 0 ? nonTradMethods : methodsForEx
              ).slice(0, 2);
              const extraCount = Math.max(0, methodsForEx.length - previewMethods.length);
              const mobLabel =
                e.g === 'Mobilidade'
                  ? `${e.mobilityMode === 'isometria' ? 'Isometria' : 'Séries/Reps'} · ${
                      e.stretchType === 'estatico' ? 'Estático' : 'Dinâmico'
                    }${e.defaultRestSec ? ` · ${formatRestDuration(e.defaultRestSec)}` : ''}`
                  : e.defaultRestSec
                  ? `Descanso: ${formatRestDuration(e.defaultRestSec)}`
                  : '';

              return (
                <div
                  key={e.n}
                  className="card-viking p-3 flex flex-col justify-between space-y-2"
                >
                  {/* Aspect Ratio Box */}
                  <div
                    onClick={() => (getExerciseThumbnailUrl(e) ? onOpenImageZoom(e.n) : !readOnly && openUnifiedEditor(e))}
                    className="aspect-4/3 rounded-lg bg-[#211312] border border-[#3b1b18] overflow-hidden flex items-center justify-center cursor-pointer group relative"
                  >
                    {getExerciseThumbnailUrl(e) ? (
                      <>
                        <img
                          src={getExerciseThumbnailUrl(e)!}
                          alt={e.n}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                        <div className="absolute bottom-1.5 right-1.5 bg-black/75 px-1.5 py-0.5 rounded text-[10px] font-bold text-[#d9ac3c] flex items-center gap-1 border border-[#d9ac3c]/30">
                          <Play className="w-2.5 h-2.5 fill-current" /> Vídeo
                        </div>
                      </>
                    ) : (
                      <span className="font-cinzel text-3xl text-[#d9ac3c] opacity-60">
                        ᚠ
                      </span>
                    )}
                  </div>

                  <div className="space-y-1">
                    <strong
                      className="text-xs font-bold text-[#f2e8d2] truncate block"
                      title={e.n}
                    >
                      {e.n}
                    </strong>

                    {mobLabel && (
                      <span className="text-[11px] font-medium text-[#d9ac3c]/90 block truncate">
                        {mobLabel}
                      </span>
                    )}

                    {/* Methodology Options Inside Exercise Card */}
                    <button
                      type="button"
                      onClick={() => openUnifiedEditor(e)}
                      className="w-full text-left flex flex-wrap items-center gap-1 group cursor-pointer"
                      title={
                        readOnly
                          ? 'Ver metodologias deste exercício'
                          : 'Editar funções e metodologias deste exercício'
                      }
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
                  <div className="space-y-1.5 pt-1.5 border-t border-[#3b1b18]">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenVideoPlayer(e.n)}
                        className="min-h-[32px] px-2 py-1 rounded bg-[#d9ac3c] text-black font-bold text-xs cursor-pointer flex items-center gap-1"
                        title="Ver vídeo demonstrativo"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        {readOnly && <span className="text-[10px] font-bold">Vídeo</span>}
                      </button>

                      {readOnly ? (
                        <button
                          type="button"
                          onClick={() => openUnifiedEditor(e)}
                          className="min-h-[32px] px-2 py-1 rounded border border-[#3b1b18] text-[#d9ac3c] hover:border-[#d9ac3c] cursor-pointer flex items-center gap-1 text-[10px] font-semibold"
                          title="Ver opções de metodologias deste exercício"
                        >
                          <Flame className="w-3.5 h-3.5" />
                          <span>Métodos</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openUnifiedEditor(e)}
                          className="flex-1 min-h-[32px] px-2 py-1 rounded border border-[#3b1b18] bg-[#211312] text-[#d9ac3c] hover:border-[#d9ac3c] cursor-pointer flex items-center justify-center gap-1 text-[10px] font-bold"
                          title="Editar nome, grupo, métodos, descanso, foto e vídeo"
                        >
                          <Edit className="w-3 h-3" />
                          <span>Editar</span>
                        </button>
                      )}
                    </div>

                    {!readOnly && (
                      <div className="flex items-center gap-1.5">
                        <label
                          className="min-w-[32px] min-h-[32px] p-1.5 rounded border border-[#3b1b18] text-[#d9ac3c] hover:border-[#d9ac3c] cursor-pointer flex items-center justify-center"
                          title="Carregar foto rápida"
                          aria-label={`Carregar foto de ${e.n}`}
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <input
                            type="file"
                            accept={IMAGE_ACCEPT_ATTR}
                            className="sr-only"
                            onChange={(ev) => {
                              if (ev.target.files?.[0]) handleSetImage(e.n, ev.target.files[0]);
                              ev.target.value = '';
                            }}
                          />
                        </label>

                        <button
                          type="button"
                          onClick={() => onOpenVideoEdit(e.n)}
                          className="min-w-[32px] min-h-[32px] p-1.5 rounded border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] cursor-pointer flex items-center justify-center"
                          title="Upload / Editar vídeo"
                          aria-label={`Editar vídeo de ${e.n}`}
                        >
                          <Film className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteExercise(e.n)}
                          className="ml-auto min-w-[32px] min-h-[32px] p-1.5 rounded border border-[#c0261c]/40 text-[#c0261c] hover:bg-[#c0261c] hover:text-white cursor-pointer flex items-center justify-center transition-colors"
                          title="Excluir"
                          aria-label={`Excluir exercício ${e.n}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            };

            const repMobilityList = isMobilityGroup
              ? visibleExercises.filter((e) => (e.mobilityMode || 'reps') === 'reps')
              : [];
            const isoMobilityList = isMobilityGroup
              ? visibleExercises.filter((e) => e.mobilityMode === 'isometria')
              : [];

            return (
              <div key={g} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3b1b18] pb-1.5">
                  <h3 className="font-cinzel text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
                    <span>{g}</span>
                    <span className="text-xs text-[#ab9a86] font-normal">
                      ({groupExercises.length} exercícios)
                    </span>
                  </h3>
                  {!isSearchingOrFiltering && !isMobilityGroup && groupExercises.length > 18 && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedGroups((prev) => ({ ...prev, [g]: !prev[g] }))
                      }
                      className="text-xs font-bold text-[#d9ac3c] hover:underline cursor-pointer"
                    >
                      {isExpanded
                        ? 'Recolher lista'
                        : `Mostrar todos os ${groupExercises.length}`}
                    </button>
                  )}
                </div>

                {/* Mobility Sub-Filter Bar (Séries/Reps vs Isometria, Dinâmico vs Estático) */}
                {isMobilityGroup && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'all', label: `Todos (${rawGroupExercises.length})` },
                        {
                          id: 'reps',
                          label: `Séries / Repetições (${
                            rawGroupExercises.filter((e) => (e.mobilityMode || 'reps') === 'reps')
                              .length
                          })`,
                        },
                        {
                          id: 'isometria',
                          label: `Isometria (${
                            rawGroupExercises.filter((e) => e.mobilityMode === 'isometria').length
                          })`,
                        },
                        {
                          id: 'dinamico',
                          label: `Along. Dinâmico (${
                            rawGroupExercises.filter(
                              (e) => (e.stretchType || 'dinamico') === 'dinamico'
                            ).length
                          })`,
                        },
                        {
                          id: 'estatico',
                          label: `Along. Estático (${
                            rawGroupExercises.filter((e) => e.stretchType === 'estatico').length
                          })`,
                        },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setMobilitySubFilter(opt.id)}
                        className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                          mobilitySubFilter === opt.id
                            ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                            : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}

                {isMobilityGroup && mobilitySubFilter === 'all' ? (
                  <div className="space-y-5">
                    {repMobilityList.length > 0 && (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between text-xs border-l-2 border-[#d9ac3c]/60 pl-2.5">
                          <strong className="text-[#f2e8d2] font-bold">
                            Mobilidade · Séries e Repetições ({repMobilityList.length})
                          </strong>
                          <span className="text-[11px] text-[#ab9a86]">
                            Execução por repetições controladas
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                          {repMobilityList.map(renderExerciseCard)}
                        </div>
                      </div>
                    )}

                    {isoMobilityList.length > 0 && (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between text-xs border-l-2 border-[#d9ac3c]/60 pl-2.5">
                          <strong className="text-[#f2e8d2] font-bold">
                            Mobilidade · Isometria ({isoMobilityList.length})
                          </strong>
                          <span className="text-[11px] text-[#ab9a86]">
                            Sustentação isométrica por tempo (seg)
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                          {isoMobilityList.map(renderExerciseCard)}
                        </div>
                      </div>
                    )}
                  </div>
                ) : groupExercises.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                    {visibleExercises.map(renderExerciseCard)}
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-xs text-[#ab9a86]">
                    Nenhum exercício de mobilidade corresponde a este filtro.
                  </div>
                )}

                {hiddenCount > 0 && (
                  <div className="pt-1 flex justify-center">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedGroups((prev) => ({ ...prev, [g]: true }))
                      }
                      className="px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] cursor-pointer"
                    >
                      + Mostrar mais {hiddenCount} exercícios de {g}
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {filteredExercises.length === 0 && (
            <div className="card-viking p-8 text-center text-sm text-[#ab9a86]">
              Nenhum exercício encontrado para "{searchQuery}". Use o formulário acima para adicioná-lo!
            </div>
          )}

          {/* Unified Full Exercise & Functions Editor Modal */}
          {editingEx && (
            <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="card-viking w-full max-w-2xl max-h-[90dvh] overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4">
                <div className="flex items-center justify-between border-b border-[#3b1b18] pb-3">
                  <div>
                    <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
                      <SlidersHorizontal className="w-4 h-4" />
                      <span>
                        {readOnly
                          ? `Metodologias · ${editingEx.n}`
                          : `Editar Funções do Exercício`}
                      </span>
                    </h3>
                    <p className="text-xs text-[#ab9a86] mt-0.5">
                      {readOnly
                        ? 'Protocolos e opções de execução recomendadas para este exercício'
                        : 'Configure nome, grupo muscular, mídias, método padrão e metodologias permitidas de uma vez só'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingEx(null)}
                    className="p-1.5 rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#3b1b18] cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {!readOnly ? (
                  <form onSubmit={handleSaveUnifiedExercise} className="space-y-4 text-xs">
                    {/* Name & Group */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-8">
                        <label className="block text-[#ab9a86] font-semibold mb-1">
                          Nome do Exercício
                        </label>
                        <input
                          type="text"
                          value={draftName}
                          onChange={(e) => setDraftName(e.target.value)}
                          disabled={['Agachamento', 'Supino', 'Terra'].includes(editingEx.n)}
                          className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-3 py-2 text-sm text-[#f2e8d2] focus:outline-none disabled:opacity-60"
                          required
                        />
                        {['Agachamento', 'Supino', 'Terra'].includes(editingEx.n) && (
                          <span className="text-[10px] text-[#ab9a86] mt-0.5 block">
                            Exercícios base de competição mantêm o nome fixo.
                          </span>
                        )}
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block text-[#ab9a86] font-semibold mb-1">
                          Grupo Muscular
                        </label>
                        <select
                          value={draftGroup}
                          onChange={(e) => setDraftGroup(e.target.value as MuscleGroup)}
                          className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-3 py-2 text-sm text-[#f2e8d2] focus:outline-none"
                        >
                          {MUSCLE_GROUPS.map((g) => (
                            <option key={g} value={g}>
                              {g}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Mobility Format & Stretch Type when draftGroup === 'Mobilidade' */}
                    {draftGroup === 'Mobilidade' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-[#1a0f0e] border border-[#d9ac3c]/40">
                        <div className="space-y-1.5">
                          <label className="text-[#d9ac3c] font-bold block">
                            Formato da Mobilidade
                          </label>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setDraftMobilityMode('reps')}
                              className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                                draftMobilityMode === 'reps'
                                  ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                  : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                              }`}
                            >
                              Séries / Reps
                            </button>
                            <button
                              type="button"
                              onClick={() => setDraftMobilityMode('isometria')}
                              className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                                draftMobilityMode === 'isometria'
                                  ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                  : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                              }`}
                            >
                              Isometria (Tempo)
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[#d9ac3c] font-bold block">
                            Tipo de Alongamento
                          </label>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setDraftStretchType('dinamico')}
                              className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                                draftStretchType === 'dinamico'
                                  ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                  : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                              }`}
                            >
                              Along. Dinâmico
                            </button>
                            <button
                              type="button"
                              onClick={() => setDraftStretchType('estatico')}
                              className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                                draftStretchType === 'estatico'
                                  ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                  : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                              }`}
                            >
                              Along. Estático
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* RPG Chain & Protocol when draftGroup === 'RPG' */}
                    {draftGroup === 'RPG' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-[#1a0f0e] border border-[#d9ac3c]/40">
                        <div className="space-y-1">
                          <label className="text-[#d9ac3c] font-bold block">
                            Cadeia Postural (RPG)
                          </label>
                          <select
                            value={draftRpgChain}
                            onChange={(e) => setDraftRpgChain(e.target.value as RpgChain)}
                            className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-2 text-xs text-[#f2e8d2] focus:outline-none"
                          >
                            {Object.entries(RPG_CHAIN_LABELS).map(([key, info]) => (
                              <option key={key} value={key}>
                                {info.label}
                              </option>
                            ))}
                          </select>
                          <p className="text-[10px] text-[#ab9a86]">
                            {RPG_CHAIN_LABELS[draftRpgChain]?.desc}
                          </p>
                        </div>
                        <div className="space-y-2">
                          <div>
                            <label className="text-[#d9ac3c] font-bold block mb-1">
                              Região / Alvo Clínico
                            </label>
                            <input
                              type="text"
                              value={draftRpgInjuryTarget}
                              onChange={(e) => setDraftRpgInjuryTarget(e.target.value)}
                              placeholder="Ex: Lombalgia, Cervical, Escápula"
                              className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-xs text-[#f2e8d2] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="text-[#ab9a86] font-semibold block mb-1">
                              Nota / Alerta Clínico RPG
                            </label>
                            <input
                              type="text"
                              value={draftRpgProtocolNote}
                              onChange={(e) => setDraftRpgProtocolNote(e.target.value)}
                              placeholder="Ex: Manter pelve neutra durante expiração"
                              className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-2.5 py-1.5 text-xs text-[#f2e8d2] focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Default Rest Time Selector */}
                    <div className="space-y-1.5 pt-2 border-t border-[#3b1b18]">
                      <label className="text-[#d9ac3c] font-bold flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Tempo de Descanso Padrão deste Exercício</span>
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDraftDefaultRestSec(0)}
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                            draftDefaultRestSec === 0
                              ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                              : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                          }`}
                        >
                          Automático
                        </button>
                        {REST_TIME_PRESETS.map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() => setDraftDefaultRestSec(sec)}
                            className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-semibold tabular-nums whitespace-nowrap cursor-pointer ${
                              draftDefaultRestSec === sec
                                ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                                : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                            }`}
                          >
                            {formatRestDuration(sec)}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Photo & Video */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2 border-t border-[#3b1b18]">
                      <div className="sm:col-span-5 space-y-1.5">
                        <label className="block text-[#ab9a86] font-semibold">Imagem / Foto</label>
                        <div className="flex items-center gap-2">
                          {draftPhoto && (
                            <img
                              src={draftPhoto}
                              alt=""
                              className="w-10 h-10 rounded-lg object-cover border border-[#3b1b18] flex-none"
                            />
                          )}
                          <label className="flex-1 px-3 py-2 rounded-lg bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#d9ac3c] font-semibold cursor-pointer flex items-center justify-center gap-1.5">
                            <Camera className="w-3.5 h-3.5" />
                            <span>{draftPhoto ? 'Trocar' : 'Enviar Foto'}</span>
                            <input
                              type="file"
                              accept={IMAGE_ACCEPT_ATTR}
                              className="sr-only"
                              onChange={(ev) => {
                                if (ev.target.files?.[0]) {
                                  void processImage(ev.target.files[0], (url) => setDraftPhoto(url));
                                }
                                ev.target.value = '';
                              }}
                            />
                          </label>
                          {draftPhoto && (
                            <button
                              type="button"
                              onClick={() => setDraftPhoto(null)}
                              className="p-2 rounded-lg border border-[#3b1b18] text-[#c0261c] hover:bg-[#c0261c]/20 cursor-pointer"
                              title="Remover foto"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="sm:col-span-7 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-[#ab9a86] font-semibold">
                            URL do Vídeo (YouTube / MP4)
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              const name = editingEx.n;
                              setEditingEx(null);
                              onOpenVideoEdit(name);
                            }}
                            className="text-[10px] text-[#d9ac3c] hover:underline font-semibold cursor-pointer"
                          >
                            Ou enviar arquivo MP4
                          </button>
                        </div>
                        <input
                          type="text"
                          value={draftVideoUrl}
                          onChange={(e) => setDraftVideoUrl(e.target.value)}
                          placeholder="https://youtube.com/watch?v=..."
                          className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-3 py-2 text-[#f2e8d2] focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Default Method */}
                    <div className="space-y-1.5 pt-2 border-t border-[#3b1b18]">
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
                                  n: draftName || editingEx.n,
                                  g: draftGroup,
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

                    {/* Standard Technical Description (Postura, Profundidade, Trajetória) */}
                    <div className="space-y-1.5 pt-2 border-t border-[#3b1b18]">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[#d9ac3c] font-bold block">
                          Descrição Técnica Padrão (Postura · Profundidade · Trajetória)
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            const std = getExerciseStandardDescription(
                              draftName || editingEx.n,
                              { n: draftName || editingEx.n, g: draftGroup }
                            );
                            setDraftDesc(
                              `Postura: ${std.postura}\nProfundidade: ${std.profundidade}\nTrajetória: ${std.trajetoria}`
                            );
                          }}
                          className="text-[10px] text-[#ab9a86] hover:text-[#d9ac3c] cursor-pointer"
                        >
                          Restaurar padrão do grupo
                        </button>
                      </div>
                      <textarea
                        rows={3}
                        value={draftDesc}
                        onChange={(e) => setDraftDesc(e.target.value)}
                        placeholder="Critérios padrão de postura, profundidade/amplitude e trajetória da barra para orientar a IA na revisão de vídeos..."
                        className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-3 py-2 text-[#f2e8d2] focus:outline-none leading-relaxed"
                      />
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#3b1b18]">
                      <button
                        type="button"
                        onClick={() => setEditingEx(null)}
                        className="px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-xs font-semibold cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold hover:brightness-110 cursor-pointer"
                      >
                        ✔ Salvar Todas as Funções
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-2.5 text-xs">
                    {(() => {
                      const std = getExerciseStandardDescription(editingEx.n, editingEx);
                      return (
                        <div className="p-3 rounded-xl bg-[#1a0f0e] border border-[#d9ac3c]/40 space-y-1.5">
                          <strong className="text-[#d9ac3c] text-xs block">
                            Critérios Técnicos Padrão (Biblioteca)
                          </strong>
                          {(editingEx.g === 'Mobilidade' ||
                            Boolean(editingEx.defaultRestSec && editingEx.defaultRestSec > 0)) && (
                            <p className="text-[11px] font-semibold text-[#d9ac3c]">
                              {editingEx.g === 'Mobilidade'
                                ? `${
                                    editingEx.mobilityMode === 'isometria'
                                      ? 'Isometria (Tempo)'
                                      : 'Séries / Repetições'
                                  } · ${
                                    editingEx.stretchType === 'estatico'
                                      ? 'Alongamento Estático'
                                      : 'Alongamento Dinâmico'
                                  }`
                                : ''}
                              {editingEx.defaultRestSec
                                ? `${editingEx.g === 'Mobilidade' ? ' · ' : ''}Descanso padrão: ${formatRestDuration(
                                    editingEx.defaultRestSec
                                  )}`
                                : ''}
                            </p>
                          )}
                          {editingEx.desc && (
                            <p className="text-[#f2e8d2] whitespace-pre-wrap leading-relaxed">
                              {editingEx.desc}
                            </p>
                          )}
                          {!editingEx.desc && (
                            <div className="space-y-1 text-[#ab9a86]">
                              <p><strong className="text-[#f2e8d2]">Postura:</strong> {std.postura}</p>
                              <p><strong className="text-[#f2e8d2]">Profundidade:</strong> {std.profundidade}</p>
                              <p><strong className="text-[#f2e8d2]">Trajetória:</strong> {std.trajetoria}</p>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    {getRecommendedMethodologies(editingEx).map((mId) => {
                      const meta = METHODOLOGIES.find((m) => m.id === mId);
                      if (!meta) return null;
                      const isDef = editingEx.defaultMethod === mId;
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
                            {(isDef && editingEx.defaultMethodDetail) ||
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
