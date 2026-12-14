import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Student, TeamStore } from '../types';
import {
  LIFTS,
  formatDateBR,
  iso,
  evaluateStudentBadges,
  EvaluatedBadge,
  REST_TIME_PRESETS,
  formatRestDuration,
  hashPassword,
  buildPasswordCandidates,
} from '../utils/calc';
import {
  updateStudentInStore,
  exportBackupJSON,
  exportStudentBackupJSON,
  importStudentBackupJSON,
  saveStudentAccountLogin,
  loadSession,
  flushPendingStoreSync,
} from '../utils/storage';
import { IMAGE_ACCEPT_ATTR, compressImageToDataUrl } from '../utils/imageUpload';
import { appConfirm, appToast } from '../components/AppDialogHost';
import { DietMacroCalculator } from '../components/DietMacroCalculator';
import { MealMonitor } from '../components/MealMonitor';
import { StudentMacroProgressCard } from '../components/StudentMacroProgressCard';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { NotificationPreferencesPanel } from '../components/NotificationPreferencesPanel';
import { MealNotificationsPanel } from '../components/MealNotificationsPanel';
import { ReminderPreferencesPanel } from '../components/ReminderPreferencesPanel';
import { WorkoutReminderPanel } from '../components/WorkoutReminderPanel';
import { AthleteNotesSection } from '../components/AthleteNotesSection';
import { StudentPlanSummaryCard } from '../components/StudentPlanSummaryCard';
import { HealthDashboardSection } from '../components/HealthDashboardSection';
import { AnamnesisScheduleSection } from '../components/AnamnesisScheduleSection';
import { StudentPasswordResetModal } from '../components/StudentPasswordResetModal';
import { FirebaseStorageBackupView } from '../components/FirebaseStorageBackupView';
import { getStudentWorkoutReminderSettings } from '../utils/workoutReminder';
import {
  Camera,
  LogOut,
  Target,
  Edit3,
  Check,
  X,
  Trophy,
  TrendingUp,
  Award,
  Flame,
  Crown,
  Zap,
  Medal,
  Lock,
  User,
  Calculator,
  Scale,
  Utensils,
  Trash2,
  Timer,
  Download,
  FileJson,
  Upload,
  KeyRound,
  ShieldCheck,
  Cloud,
  SlidersHorizontal,
  BellRing,
  Clock,
} from 'lucide-react';

interface PerfilViewProps {
  store: TeamStore;
  student: Student;
  readOnly?: boolean;
  isCoachPreview?: boolean;
  viewerRole?: 'c' | 'a';
  onSelectStudentId?: (id: string) => void;
  onUpdateStore: (newStore: TeamStore) => void;
  onLogout: () => void;
}

export const PerfilView: React.FC<PerfilViewProps> = ({
  store,
  student,
  readOnly = true,
  isCoachPreview = false,
  viewerRole,
  onSelectStudentId,
  onUpdateStore,
  onLogout,
}) => {
  const effectiveViewerRole: 'c' | 'a' = viewerRole ?? (readOnly ? 'a' : 'c');
  const [activeProfileTab, setActiveProfileTab] = useState<
    'geral' | 'preferencias' | 'refeicoes' | 'macros' | 'backups'
  >('geral');
  const workoutReminderSettings = useMemo(
    () => getStudentWorkoutReminderSettings(student),
    [student]
  );
  const [editingRmGoals, setEditingRmGoals] = useState(false);
  const [draftTargets, setDraftTargets] = useState<Record<string, number>>({});
  const [draftDeadlines, setDraftDeadlines] = useState<Record<string, string>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [badgeFilter, setBadgeFilter] = useState<'all' | 'pr' | 'sequencia' | 'unlocked'>('all');
  const [showCoachPasswordModal, setShowCoachPasswordModal] = useState(false);
  const [currentPassInput, setCurrentPassInput] = useState('');
  const [newPassInput, setNewPassInput] = useState('');
  const [confirmPassInput, setConfirmPassInput] = useState('');

  // Bodyweight settings states
  const [profileBwInput, setProfileBwInput] = useState<string>(() => String(student.bw || ''));
  const [profileBwDate, setProfileBwDate] = useState<string>(() => iso(new Date()));
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => {
    try {
      return localStorage.getItem(`tj_last_manual_backup_${student.id}`) || null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      setLastBackupAt(localStorage.getItem(`tj_last_manual_backup_${student.id}`) || null);
    } catch {
      setLastBackupAt(null);
    }
  }, [student.id]);

  const recordLastBackupTimestamp = () => {
    const nowIso = new Date().toISOString();
    setLastBackupAt(nowIso);
    try {
      localStorage.setItem(`tj_last_manual_backup_${student.id}`, nowIso);
    } catch {}
  };

  const handleExportStudentBackup = () => {
    try {
      exportStudentBackupJSON(student, {
        onlyPublishedWeeks: effectiveViewerRole === 'a',
      });
      recordLastBackupTimestamp();
      appToast(
        effectiveViewerRole === 'c'
          ? `Backup em JSON de ${student.name} baixado com sucesso!`
          : 'Cópia local de todo o seu progresso e treinos (.json) baixada!',
        'success'
      );
    } catch {
      appToast('Não foi possível gerar o arquivo de backup no momento.', 'error');
    }
  };

  const handleExportFullTeamBackup = () => {
    try {
      exportBackupJSON(store);
      recordLastBackupTimestamp();
      appToast('Backup completo da consultoria (.json) baixado com sucesso!', 'success');
    } catch {
      appToast('Não foi possível gerar o backup completo no momento.', 'error');
    }
  };

  const handleImportStudentBackup = async (file: File) => {
    if (!file) return;
    if (
      await appConfirm(
        `Deseja restaurar o backup de ${student.name}? Os dados atuais serão substituídos pelo arquivo.`,
        { title: 'Restaurar Backup', confirmLabel: 'Restaurar', danger: true }
      )
    ) {
      try {
        const nextStore = await importStudentBackupJSON(file, student.id);
        onUpdateStore(nextStore);
        appToast('Backup do aluno restaurado com sucesso!', 'success');
      } catch (err: any) {
        appToast(err?.message || 'Falha ao importar backup.', 'error');
      }
    }
  };

  const achievementSummary = useMemo(() => evaluateStudentBadges(student), [student]);

  useEffect(() => {
    setProfileBwInput(student.bw ? String(student.bw) : '');
    setProfileBwDate(iso(new Date()));
  }, [student.id]);

  useEffect(() => {
    setProfileBwInput(student.bw ? String(student.bw) : '');
  }, [student.bw]);

  useEffect(() => {
    const t: Record<string, number> = {};
    const d: Record<string, string> = {};
    const n: Record<string, string> = {};
    LIFTS.forEach((L) => {
      const cur = student.rm[L] || 0;
      t[L] = student.rmTargets?.[L] ?? student.rmGoals?.[L]?.target ?? Math.round((cur * 1.1) / 2.5) * 2.5;
      d[L] = student.rmGoals?.[L]?.deadline || '';
      n[L] = student.rmGoals?.[L]?.notes || '';
    });
    setDraftTargets(t);
    setDraftDeadlines(d);
    setDraftNotes(n);
  }, [student]);

  // Persist newly unlocked automatic badges onto the student profile (idempotent per student/badge set)
  const lastPersistedBadgeKeyRef = useRef<string>('');
  const onUpdateStoreRef = useRef(onUpdateStore);
  onUpdateStoreRef.current = onUpdateStore;

  useEffect(() => {
    const existingIds = new Set((student.badges || []).map((b) => b.id));
    const newlyUnlocked = achievementSummary.badges.filter((b) => b.unlocked && !existingIds.has(b.id));
    if (newlyUnlocked.length === 0) return;

    const badgeBatchKey = `${student.id}:${newlyUnlocked.map((b) => b.id).sort().join(',')}`;
    if (lastPersistedBadgeKeyRef.current === badgeBatchKey) return;
    if (!store.students.some((s) => s.id === student.id)) return;
    lastPersistedBadgeKeyRef.current = badgeBatchKey;

    const updatedStore = updateStudentInStore(student.id, (s) => {
      const merged = [...(s.badges || [])];
      newlyUnlocked.forEach((b) => {
        if (!merged.some((m) => m.id === b.id)) {
          merged.push({ id: b.id, unlockedAt: b.unlockedAt || iso(new Date()) });
        }
      });
      s.badges = merged;
    });
    if (updatedStore) onUpdateStoreRef.current(updatedStore);
  }, [achievementSummary, student.id, student.badges, store.students]);

  const processImage = async (file: File, callback: (url: string) => void) => {
    try {
      const compressed = await compressImageToDataUrl(file, {
        maxDimension: 320,
        quality: 0.85,
        preferredFormat: 'auto',
        maxDataUrlChars: 45_000,
      });
      callback(compressed);
    } catch (err: any) {
      appToast(err?.message || 'Não foi possível processar esta imagem.', 'error');
    }
  };

  const handleUpdatePhoto = (file: File) => {
    processImage(file, (url) => {
      const updatedStore = updateStudentInStore(
        student.id,
        (s) => {
          s.photo = url;
        },
        { immediate: true }
      );
      if (updatedStore) onUpdateStore(updatedStore);
    });
  };

  const handleSaveRmGoals = (e: React.FormEvent) => {
    e.preventDefault();
    const updatedStore = updateStudentInStore(
      student.id,
      (s) => {
        const newTargets: Record<string, number> = { ...(s.rmTargets || {}) };
        const newGoals: NonNullable<Student['rmGoals']> = { ...(s.rmGoals || {}) };
        LIFTS.forEach((L) => {
          const val = Number(draftTargets[L]) || 0;
          newTargets[L] = val;
          newGoals[L] = {
            target: val,
            deadline: draftDeadlines[L] || undefined,
            notes: draftNotes[L]?.trim() || undefined,
            updatedAt: iso(new Date()),
          };
        });
        s.rmTargets = newTargets;
        s.rmGoals = newGoals;
      },
      { immediate: true }
    );
    if (updatedStore) onUpdateStore(updatedStore);
    setEditingRmGoals(false);
  };

  const handleSaveProfileBodyweight = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedBw = Math.round(parseFloat(profileBwInput.replace(',', '.')) * 10) / 10;
    if (!Number.isFinite(parsedBw) || parsedBw < 25 || parsedBw > 350) {
      appToast('Informe um peso corporal válido entre 25 kg e 350 kg.', 'error');
      return;
    }

    const entryDate = profileBwDate || iso(new Date());
    const updatedStore = updateStudentInStore(
      student.id,
      (s) => {
        const nextBwLogs = [...(s.bwLogs || [])];
        const existingIdx = nextBwLogs.findIndex((b) => b.d === entryDate);
        if (existingIdx >= 0) {
          nextBwLogs[existingIdx] = { d: entryDate, bw: parsedBw };
        } else {
          nextBwLogs.push({ d: entryDate, bw: parsedBw });
        }
        nextBwLogs.sort((a, b) => a.d.localeCompare(b.d));
        const latestEntry = nextBwLogs[nextBwLogs.length - 1];
        s.bw = latestEntry ? latestEntry.bw : parsedBw;
        s.bwLogs = nextBwLogs;
      },
      { immediate: true }
    );
    if (updatedStore) onUpdateStore(updatedStore);
    appToast(`Peso corporal atualizado para ${parsedBw} kg!`, 'success');
  };

  const handleDeleteProfileBwLog = async (entryDate: string) => {
    const ok = await appConfirm(
      `Remover registro de peso do dia ${formatDateBR(entryDate)}?`,
      { title: 'Excluir Pesagem', confirmLabel: 'Excluir', danger: true }
    );
    if (!ok) return;

    const updatedStore = updateStudentInStore(
      student.id,
      (s) => {
        const nextBwLogs = (s.bwLogs || [])
          .filter((b) => b.d !== entryDate)
          .sort((a, b) => a.d.localeCompare(b.d));
        const latestBw = nextBwLogs.length > 0 ? nextBwLogs[nextBwLogs.length - 1].bw : s.bw;
        s.bw = latestBw;
        s.bwLogs = nextBwLogs;
      },
      { immediate: true }
    );
    if (updatedStore) onUpdateStore(updatedStore);
    appToast('Registro de peso removido.', 'info');
  };

  const handleSaveDefaultRest = (seconds: number) => {
    const updatedStore = updateStudentInStore(
      student.id,
      (s) => {
        if (seconds > 0) {
          s.defaultRestSec = seconds;
        } else {
          delete s.defaultRestSec;
        }
      },
      { immediate: true }
    );
    if (updatedStore) onUpdateStore(updatedStore);
    appToast(
      seconds > 0
        ? `Descanso padrão atualizado para ${formatRestDuration(seconds)}.`
        : 'Descanso padrão restaurado para o modo automático por exercício.',
      'success'
    );
  };

  const totalCurrentRm = LIFTS.reduce((acc, L) => acc + (student.rm[L] || 0), 0);
  const totalTargetRm = LIFTS.reduce(
    (acc, L) => acc + (student.rmTargets?.[L] ?? student.rmGoals?.[L]?.target ?? student.rm[L] ?? 0),
    0
  );
  const totalPct = totalTargetRm > 0 ? Math.min(100, Math.round((totalCurrentRm / totalTargetRm) * 100)) : 0;

  return (
    <div className="space-y-3.5 sm:space-y-6 max-w-4xl mx-auto animate-fade-in">
      {/* Coach Student Switcher */}
      {effectiveViewerRole === 'c' && onSelectStudentId && store.students.length > 0 && (
        <div className="card-viking p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#d9ac3c] block">
              Perfil do Aluno Selecionado
            </span>
            <p className="text-xs text-[#ab9a86]">
              Escolha o atleta para agendar a anamnese, enviar o link e consultar dados de saúde.
            </p>
          </div>
          <select
            aria-label="Selecionar aluno"
            value={student.id}
            onChange={(e) => onSelectStudentId(e.target.value)}
            className="min-h-[42px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2 text-xs font-semibold text-[#f2e8d2] focus:outline-none"
          >
            {store.students.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name} ({st.mod})
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Profile Header */}
      <div className="card-viking p-4 sm:p-6 flex flex-col items-center text-center space-y-2.5 sm:space-y-3">
        <div className="w-18 h-18 sm:w-24 sm:h-24 rounded-full border-2 border-[#d9ac3c] bg-[#211312] overflow-hidden flex items-center justify-center font-cinzel text-2xl sm:text-3xl font-bold text-[#d9ac3c] shadow-md">
          {student.photo ? (
            <img src={student.photo} alt={student.name} className="w-full h-full object-cover" />
          ) : (
            student.name[0] || '?'
          )}
        </div>
        <div>
          <h2 className="font-cinzel text-xl sm:text-2xl font-bold text-[#f2e8d2]">{student.name}</h2>
          <span className="text-xs text-[#ab9a86]">
            {student.mod} · @{student.user} · {student.bw || 0} kg
          </span>
        </div>

        <label className="px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] text-xs font-semibold cursor-pointer flex items-center gap-1.5 transition-colors">
          <Camera className="w-4 h-4 text-[#d9ac3c]" />
          <span>{effectiveViewerRole === 'c' ? 'Trocar Foto do Aluno' : 'Trocar Minha Foto'}</span>
          <input
            type="file"
            accept={IMAGE_ACCEPT_ATTR}
            className="sr-only"
            onChange={(e) => {
              if (e.target.files?.[0]) void handleUpdatePhoto(e.target.files[0]);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      {effectiveViewerRole === 'a' && <PWAInstallButton variant="banner" />}

      {/* Profile Navigation Tabs (diferenciadas por função) */}
      <div
        className={`grid ${
          effectiveViewerRole === 'c' ? 'grid-cols-2 sm:grid-cols-5' : 'grid-cols-2 sm:grid-cols-4'
        } gap-1.5 sm:gap-2 p-1.5 rounded-2xl bg-[#150c0c] border border-[#3b1b18]`}
      >
        <button
          type="button"
          onClick={() => setActiveProfileTab('geral')}
          className={`min-h-[44px] py-2.5 px-2 sm:px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeProfileTab === 'geral'
              ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] shadow-md'
              : 'text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#211312]'
          }`}
        >
          <User className="w-4 h-4 flex-none" />
          <span className="truncate">Perfil</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveProfileTab('preferencias')}
          className={`min-h-[44px] py-2.5 px-2 sm:px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeProfileTab === 'preferencias'
              ? 'bg-[#0e1e2b] text-[#38bdf8] border border-[#38bdf8]/70 shadow-md'
              : 'text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#211312]'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4 flex-none" />
          <span className="truncate">Lembretes</span>
          {workoutReminderSettings.enabled && (
            <span
              className={`hidden sm:inline-block px-1.5 py-0.5 rounded text-[10px] tabular-nums ${
                activeProfileTab === 'preferencias'
                  ? 'bg-[#38bdf8]/20 text-[#bae6fd]'
                  : 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300'
              }`}
            >
              {workoutReminderSettings.time}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveProfileTab('refeicoes')}
          className={`min-h-[44px] py-2.5 px-2 sm:px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeProfileTab === 'refeicoes'
              ? 'bg-[#0e2118] text-[#34d399] border border-[#34d399]/70 shadow-md'
              : 'text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#211312]'
          }`}
        >
          <Utensils className="w-4 h-4 flex-none" />
          <span className="truncate">Refeições & IA</span>
          {student.dietPlan?.published &&
            student.dietPlan.publishedAt &&
            student.dietPlan.publishedAt !== student.dietPlanSeenAt && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                  activeProfileTab === 'refeicoes'
                    ? 'bg-[#34d399]/25 text-[#a7f3d0]'
                    : 'bg-emerald-500 text-[#0c1a10]'
                }`}
              >
                Dieta
              </span>
            )}
        </button>
        <button
          type="button"
          onClick={() => setActiveProfileTab('macros')}
          className={`min-h-[44px] py-2.5 px-2 sm:px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeProfileTab === 'macros'
              ? 'bg-[#281b0c] text-[#fbbf24] border border-[#f59e0b]/70 shadow-md'
              : 'text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#211312]'
          }`}
        >
          <Calculator className="w-4 h-4 flex-none" />
          <span className="truncate">Calculadora</span>
          {student.macroGoal && (
            <span
              className={`hidden sm:inline-block px-1.5 py-0.5 rounded text-[10px] tabular-nums ${
                activeProfileTab === 'macros'
                  ? 'bg-[#f59e0b]/25 text-[#fde68a]'
                  : 'bg-[#211312] border border-[#3b1b18] text-[#fbbf24]'
              }`}
            >
              {student.macroGoal.calories}
            </span>
          )}
        </button>
        {effectiveViewerRole === 'c' && (
          <button
            type="button"
            onClick={() => setActiveProfileTab('backups')}
            className={`col-span-2 sm:col-span-1 min-h-[44px] py-2.5 px-2 sm:px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeProfileTab === 'backups'
                ? 'bg-[#1d1329] text-[#c084fc] border border-[#a855f7]/70 shadow-md'
                : 'text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#211312]'
            }`}
          >
            <Cloud className="w-4 h-4 flex-none" />
            <span className="truncate">Backups Storage</span>
          </button>
        )}
      </div>

      {activeProfileTab === 'geral' ? (
        <>
          {/* Agendamento de Anamnese Inicial */}
          <AnamnesisScheduleSection
            store={store}
            student={student}
            viewerRole={effectiveViewerRole}
            readOnly={readOnly}
            onUpdateStore={onUpdateStore}
          />

          {/* Peso Corporal & Configurações do Aluno */}
          <div className="card-viking p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#3b1b18]">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40">
                  <Scale className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="font-cinzel text-sm md:text-base font-bold text-[#d9ac3c]">
                    Configurações · Peso Corporal
                  </h3>
                  <p className="text-xs text-[#ab9a86]">
                    Atualize seu peso corporal atual para acompanhar evolução e cálculo de macros.
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-[#f2e8d2] tabular-nums">
                Atual: <strong className="text-[#d9ac3c]">{student.bw || 0} kg</strong>
              </span>
            </div>

            <form onSubmit={handleSaveProfileBodyweight} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                <div className="sm:col-span-2 space-y-1.5">
                  <label htmlFor="perfil-bw-input" className="block text-xs font-semibold text-[#ab9a86]">
                    Peso Corporal (kg)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const cur = parseFloat(profileBwInput.replace(',', '.')) || student.bw || 70;
                        setProfileBwInput(String(Math.max(25, Math.round((cur - 0.5) * 10) / 10)));
                      }}
                      className="px-3 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] cursor-pointer flex-none"
                    >
                      −0.5
                    </button>
                    <input
                      id="perfil-bw-input"
                      type="number"
                      step="0.1"
                      min={25}
                      max={350}
                      value={profileBwInput}
                      onChange={(e) => setProfileBwInput(e.target.value)}
                      placeholder="Ex: 82.5"
                      className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2.5 text-sm font-bold text-[#d9ac3c] text-center tabular-nums focus:outline-none"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const cur = parseFloat(profileBwInput.replace(',', '.')) || student.bw || 70;
                        setProfileBwInput(String(Math.min(350, Math.round((cur + 0.5) * 10) / 10)));
                      }}
                      className="px-3 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] cursor-pointer flex-none"
                    >
                      +0.5
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="perfil-bw-date" className="block text-xs font-semibold text-[#ab9a86]">
                    Data
                  </label>
                  <input
                    id="perfil-bw-date"
                    type="date"
                    value={profileBwDate}
                    max={iso(new Date())}
                    onChange={(e) => setProfileBwDate(e.target.value || iso(new Date()))}
                    className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2.5 text-xs text-[#f2e8d2] focus:outline-none tabular-nums"
                    required
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center gap-1.5 shadow-md cursor-pointer transition-all"
                >
                  <Check className="w-4 h-4" />
                  <span>Atualizar Peso</span>
                </button>
              </div>
            </form>

            {student.bwLogs && student.bwLogs.length > 0 && (
              <div className="pt-2 border-t border-[#3b1b18]/70 space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#ab9a86] block">
                  Últimas Pesagens
                </span>
                <div className="divide-y divide-[#3b1b18]/50">
                  {[...student.bwLogs]
                    .sort((a, b) => b.d.localeCompare(a.d))
                    .slice(0, 4)
                    .map((entry) => (
                      <div
                        key={entry.d}
                        className="py-1.5 flex items-center justify-between text-xs tabular-nums"
                      >
                        <span className="text-[#ab9a86]">
                          {formatDateBR(entry.d)} ·{' '}
                          <strong className="text-[#f2e8d2]">{entry.bw} kg</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteProfileBwLog(entry.d)}
                          className="p-1.5 rounded-lg text-[#c0261c] hover:bg-[#c0261c]/15 cursor-pointer"
                          title="Excluir pesagem"
                          aria-label={`Excluir pesagem de ${formatDateBR(entry.d)}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* Tempo de Descanso Padrão do Aluno */}
            <div className="pt-3 border-t border-[#3b1b18]/70 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Timer className="w-4 h-4 text-[#d9ac3c]" />
                  <div>
                    <h4 className="text-xs font-bold text-[#f2e8d2]">
                      Tempo de Descanso Padrão entre Séries
                    </h4>
                    <p className="text-[11px] text-[#ab9a86]">
                      Usado quando o exercício não tiver um tempo específico definido. Você também pode ajustar por exercício durante o treino.
                    </p>
                  </div>
                </div>
                <span className="text-xs font-bold text-[#d9ac3c] tabular-nums">
                  {student.defaultRestSec ? formatRestDuration(student.defaultRestSec) : 'Automático'}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSaveDefaultRest(0)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                    !student.defaultRestSec
                      ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                      : 'bg-[#150c0c] text-[#ab9a86] border-[#3b1b18] hover:border-[#d9ac3c]/60'
                  }`}
                >
                  Automático
                </button>
                {REST_TIME_PRESETS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => handleSaveDefaultRest(sec)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer tabular-nums transition-colors ${
                      student.defaultRestSec === sec
                        ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                        : 'bg-[#150c0c] text-[#f2e8d2] border-[#3b1b18] hover:border-[#d9ac3c]/60'
                    }`}
                  >
                    {formatRestDuration(sec)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Dash de Saúde · Peso Corporal, Sono & Fadiga (Correlação Semanal) */}
          <HealthDashboardSection
            store={store}
            student={student}
            onUpdateStore={onUpdateStore}
          />

          {/* Quick Access Card to Preferences & Daily Workout Reminder */}
          <div className="card-viking p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40 flex-none">
                <BellRing className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h3 className="font-cinzel text-sm md:text-base font-bold text-[#d9ac3c]">
                  Preferências &amp; Lembrete Diário de Treino
                </h3>
                <p className="text-xs text-[#ab9a86] mt-0.5 flex flex-wrap items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#d9ac3c] shrink-0" />
                  {workoutReminderSettings.enabled ? (
                    <span>
                      Notificação push do treino programada diariamente às{' '}
                      <strong className="text-emerald-300 tabular-nums">
                        {workoutReminderSettings.time}
                      </strong>
                      .
                    </span>
                  ) : (
                    <span>
                      Configure o horário do lembrete diário para o início do treino, hidratação, refeições e push no navegador.
                    </span>
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveProfileTab('preferencias');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Abrir Preferências</span>
            </button>
          </div>

          {/* Anotações em Cores do Atleta (Treinador edita; Atleta visualiza as compartilhadas) */}
          <AthleteNotesSection
            student={student}
            viewerRole={effectiveViewerRole}
            readOnly={readOnly}
            onUpdateStore={onUpdateStore}
          />

          {/* Plano, Datas de Vencimento & Histórico de Pagamentos */}
          <StudentPlanSummaryCard student={student} />

          {/* 1RM Lift Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {LIFTS.map((L) => (
              <div key={L} className="card-viking p-4 text-center">
                <b className="font-cinzel text-2xl font-bold text-[#d9ac3c] block tabular-nums">
                  {student.rm[L] || 0} kg
                </b>
                <span className="text-xs text-[#ab9a86] uppercase tracking-wider">{L} · 1RM Atual</span>
              </div>
            ))}
          </div>

          {/* Macro Progress Bars Summary Card */}
          <StudentMacroProgressCard
            student={student}
            onOpenMeals={() => setActiveProfileTab('refeicoes')}
            onOpenCalculator={() => setActiveProfileTab('macros')}
            compact={true}
          />

      {/* Automatic Medals & Badges Showcase */}
      {(() => {
        const { badges, stats } = achievementSummary;
        const filteredBadges = badges.filter((b) => {
          if (badgeFilter === 'pr') return b.category === 'pr';
          if (badgeFilter === 'sequencia') return b.category === 'sequencia';
          if (badgeFilter === 'unlocked') return b.unlocked;
          return true;
        });

        const tierStyles: Record<
          EvaluatedBadge['tier'],
          { label: string; border: string; badgeBg: string; text: string; iconBg: string }
        > = {
          bronze: {
            label: 'Bronze',
            border: 'border-[#b87333]/60',
            badgeBg: 'bg-[#b87333]/15 border-[#b87333]/50 text-[#e09c5c]',
            text: 'text-[#e09c5c]',
            iconBg: 'bg-[#b87333]/20 text-[#e09c5c] border-[#b87333]/50',
          },
          prata: {
            label: 'Prata',
            border: 'border-slate-300/50',
            badgeBg: 'bg-slate-400/15 border-slate-300/40 text-slate-200',
            text: 'text-slate-200',
            iconBg: 'bg-slate-400/20 text-slate-200 border-slate-300/50',
          },
          ouro: {
            label: 'Ouro',
            border: 'border-[#d9ac3c]/75',
            badgeBg: 'bg-[#d9ac3c]/20 border-[#d9ac3c]/60 text-[#d9ac3c]',
            text: 'text-[#d9ac3c]',
            iconBg: 'bg-[#d9ac3c]/20 text-[#d9ac3c] border-[#d9ac3c]/60',
          },
          lendario: {
            label: 'Lendário',
            border: 'border-[#c0261c]/80',
            badgeBg: 'bg-[#c0261c]/20 border-[#c0261c]/60 text-[#f87171]',
            text: 'text-[#f87171]',
            iconBg: 'bg-gradient-to-br from-[#c0261c]/30 to-[#d9ac3c]/25 text-[#d9ac3c] border-[#d9ac3c]/70',
          },
        };

        const renderBadgeIcon = (iconKey: EvaluatedBadge['iconKey'], unlocked: boolean) => {
          const cls = unlocked ? 'w-5 h-5' : 'w-5 h-5 opacity-45';
          switch (iconKey) {
            case 'trophy':
              return <Trophy className={cls} />;
            case 'flame':
              return <Flame className={cls} />;
            case 'crown':
              return <Crown className={cls} />;
            case 'zap':
              return <Zap className={cls} />;
            case 'target':
              return <Target className={cls} />;
            default:
              return <Medal className={cls} />;
          }
        };

        return (
          <div className="card-viking p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#3b1b18]">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40">
                  <Award className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
                    Medalhas & Conquistas Automáticas
                  </h3>
                  <p className="text-xs text-[#ab9a86]">
                    Concedidas ao bater novos PRs de carga ou completar sequências de 7+ dias seguidos.
                  </p>
                </div>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-[#160d0d] border border-[#d9ac3c]/40 text-xs font-bold text-[#d9ac3c] tabular-nums">
                {stats.totalUnlocked} / {stats.totalCount} Conquistadas
              </div>
            </div>

            {/* Summary KPI Strip */}
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
                <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] block">
                  PRs Batidos
                </span>
                <strong className="font-cinzel text-lg text-[#d9ac3c] tabular-nums">
                  {stats.prCount}
                </strong>
              </div>
              <div className="p-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
                <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] block">
                  Sequência Atual
                </span>
                <strong className="font-cinzel text-lg text-[#f2e8d2] tabular-nums">
                  {stats.currentStreak}d
                </strong>
              </div>
              <div className="p-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
                <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] block">
                  Melhor Sequência
                </span>
                <strong
                  className={`font-cinzel text-lg tabular-nums ${
                    stats.longestStreak >= 7 ? 'text-[#d9ac3c]' : 'text-[#f2e8d2]'
                  }`}
                >
                  {stats.longestStreak}d
                </strong>
              </div>
            </div>

            {/* Category Filter Tabs */}
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: `Todas (${badges.length})` },
                  { id: 'pr', label: 'Marcos de Carga (PRs)' },
                  { id: 'sequencia', label: 'Sequências (7d+)' },
                  { id: 'unlocked', label: `Conquistadas (${stats.totalUnlocked})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setBadgeFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                    badgeFilter === tab.id
                      ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                      : 'bg-[#160d0d] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Medals Grid */}
            {filteredBadges.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredBadges.map((badge) => {
                  const style = tierStyles[badge.tier];
                  const pct =
                    badge.progressTarget > 0
                      ? Math.min(100, Math.round((badge.progressCurrent / badge.progressTarget) * 100))
                      : 0;
                  return (
                    <div
                      key={badge.id}
                      className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-2.5 ${
                        badge.unlocked
                          ? `bg-gradient-to-br from-[#211512] to-[#130a09] ${style.border} shadow-md`
                          : 'bg-[#120b0a] border-[#3b1b18]/80 opacity-80'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`w-10 h-10 rounded-xl border flex items-center justify-center flex-none ${
                            badge.unlocked
                              ? style.iconBg
                              : 'bg-[#1b1110] border-[#3b1b18] text-[#ab9a86]'
                          }`}
                        >
                          {renderBadgeIcon(badge.iconKey, badge.unlocked)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <strong
                              className={`text-xs font-bold leading-snug ${
                                badge.unlocked ? 'text-[#f2e8d2]' : 'text-[#ab9a86]'
                              }`}
                            >
                              {badge.title}
                            </strong>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border ${
                                badge.unlocked
                                  ? style.badgeBg
                                  : 'bg-[#1a1110] border-[#3b1b18] text-[#ab9a86]'
                              }`}
                            >
                              {style.label}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#ab9a86] mt-0.5 leading-relaxed">
                            {badge.description}
                          </p>
                        </div>
                      </div>

                      {badge.unlocked ? (
                        <div className="flex items-center justify-between pt-2 border-t border-[#3b1b18]/60 text-[10px]">
                          <span className={`font-bold flex items-center gap-1 ${style.text}`}>
                            <Check className="w-3 h-3" />
                            <span>Conquistada</span>
                          </span>
                          <span className="text-[#ab9a86] tabular-nums">
                            {badge.unlockedAt ? `Em ${formatDateBR(badge.unlockedAt)}` : 'Ativa'}
                          </span>
                        </div>
                      ) : (
                        <div className="space-y-1 pt-1">
                          <div className="flex items-center justify-between text-[10px] text-[#ab9a86]">
                            <span className="flex items-center gap-1">
                              <Lock className="w-2.5 h-2.5" />
                              <span>Bloqueada</span>
                            </span>
                            <span className="tabular-nums font-semibold text-[#d9ac3c]/80">
                              {badge.progressLabel}
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-[#241312] overflow-hidden border border-[#3b1b18]">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#c0261c] to-[#d9ac3c] transition-all duration-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-6 rounded-xl bg-[#160d0d] border border-[#3b1b18] text-center text-xs text-[#ab9a86]">
                Nenhuma medalha conquistada ainda nesta categoria. Continue registrando seus treinos e PRs!
              </div>
            )}
          </div>
        );
      })()}

      {/* RM Targets Comparison Section */}
      <div className="card-viking p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#3b1b18]">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40">
              <Target className="w-5 h-5" />
            </span>
            <div>
              <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
                Metas de Repetição Máxima (1RM)
              </h3>
              <p className="text-xs text-[#ab9a86]">
                Comparativo entre a carga atual registrada e o alvo definido pelo treinador.
              </p>
            </div>
          </div>

          {!readOnly && (
            <button
              type="button"
              onClick={() => setEditingRmGoals(!editingRmGoals)}
              className="px-3.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] hover:text-[#d9ac3c] flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              {editingRmGoals ? (
                <>
                  <X className="w-3.5 h-3.5" />
                  <span>Cancelar</span>
                </>
              ) : (
                <>
                  <Edit3 className="w-3.5 h-3.5 text-[#d9ac3c]" />
                  <span>Definir Alvos de RM</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Total SBD Summary Strip */}
        <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs">
            <TrendingUp className="w-4 h-4 text-[#d9ac3c]" />
            <span className="text-[#ab9a86]">Total Atual vs Meta:</span>
            <strong className="text-[#f2e8d2] font-mono tabular-nums">
              {totalCurrentRm} kg / {totalTargetRm} kg
            </strong>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#ab9a86]">Progresso Global:</span>
            <strong className="text-[#d9ac3c] font-mono tabular-nums">{totalPct}%</strong>
          </div>
        </div>

        {editingRmGoals && !readOnly ? (
          <form onSubmit={handleSaveRmGoals} className="space-y-4">
            <div className="space-y-3">
              {LIFTS.map((lift) => {
                const cur = student.rm[lift] || 0;
                return (
                  <div
                    key={lift}
                    className="p-3.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <strong className="font-cinzel text-sm text-[#f2e8d2]">{lift}</strong>
                      <span className="text-xs text-[#ab9a86] tabular-nums">
                        RM Atual: <strong className="text-[#d9ac3c]">{cur} kg</strong>
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[11px] text-[#ab9a86] block mb-1">Meta de 1RM (kg)</label>
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          value={draftTargets[lift] ?? 0}
                          onChange={(e) =>
                            setDraftTargets({ ...draftTargets, [lift]: parseFloat(e.target.value) || 0 })
                          }
                          className="w-full px-3 py-2 rounded-lg bg-[#211312] border border-[#3b1b18] text-sm font-bold text-[#d9ac3c] focus:border-[#d9ac3c] outline-none tabular-nums"
                          required
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-[#ab9a86] block mb-1">Prazo (Opcional)</label>
                        <input
                          type="date"
                          value={draftDeadlines[lift] || ''}
                          onChange={(e) =>
                            setDraftDeadlines({ ...draftDeadlines, [lift]: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-lg bg-[#211312] border border-[#3b1b18] text-xs text-[#f2e8d2] focus:border-[#d9ac3c] outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[11px] text-[#ab9a86] block mb-1">Nota técnica do treinador</label>
                      <input
                        type="text"
                        value={draftNotes[lift] || ''}
                        onChange={(e) => setDraftNotes({ ...draftNotes, [lift]: e.target.value })}
                        placeholder="Ex: Manter controle na excêntrica e pausa firme"
                        className="w-full px-3 py-2 rounded-lg bg-[#211312] border border-[#3b1b18] text-xs text-[#f2e8d2] focus:border-[#d9ac3c] outline-none"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingRmGoals(false)}
                className="px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-xs text-[#ab9a86] hover:text-white font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Salvar Metas de RM</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            {LIFTS.map((lift) => {
              const currentRm = student.rm[lift] || 0;
              const targetRm = student.rmTargets?.[lift] ?? student.rmGoals?.[lift]?.target ?? 0;
              const metaInfo = student.rmGoals?.[lift];
              const pct = targetRm > 0 ? Math.min(100, Math.round((currentRm / targetRm) * 100)) : 0;
              const gap = Math.round((targetRm - currentRm) * 10) / 10;
              const reached = targetRm > 0 && currentRm >= targetRm;

              return (
                <div
                  key={lift}
                  className={`p-4 rounded-xl border transition-colors ${
                    reached
                      ? 'bg-[#121c15]/70 border-emerald-600/50'
                      : 'bg-[#160d0d] border-[#3b1b18]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <strong className="font-cinzel text-sm font-bold text-[#f2e8d2]">{lift}</strong>
                      {metaInfo?.deadline && (
                        <span className="text-[11px] text-[#ab9a86]">
                          · Prazo {formatDateBR(metaInfo.deadline)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
                      <span className="text-[#f2e8d2] font-bold">{currentRm} kg</span>
                      <span className="text-[#ab9a86]">/</span>
                      <span className="text-[#d9ac3c] font-bold">{targetRm > 0 ? `${targetRm} kg` : 'Sem alvo'}</span>
                    </div>
                  </div>

                  {/* Progress bar */}
                  <div className="w-full h-2.5 rounded-full bg-[#241312] overflow-hidden border border-[#3b1b18]">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        reached
                          ? 'bg-gradient-to-r from-emerald-500 to-green-400'
                          : 'bg-gradient-to-r from-[#d9ac3c] to-[#e8c056]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 mt-2 text-xs">
                    <span className={reached ? 'text-emerald-400 font-semibold flex items-center gap-1' : 'text-[#ab9a86]'}>
                      {reached ? (
                        <>
                          <Trophy className="w-3.5 h-3.5" />
                          <span>Meta de RM atingida!</span>
                        </>
                      ) : targetRm > 0 ? (
                        `Faltam ${gap} kg para atingir a meta`
                      ) : (
                        'Aguardando definição do treinador'
                      )}
                    </span>

                    <span className="font-mono tabular-nums font-bold text-[#d9ac3c]">
                      {pct}%
                    </span>
                  </div>

                  {metaInfo?.notes && (
                    <p className="text-xs text-[#ab9a86] mt-2 pt-2 border-t border-[#3b1b18]/60 italic">
                      {metaInfo.notes}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Backup Manual e Exportação de Dados (JSON) */}
      <div className="card-viking p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#3b1b18]">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40">
              <FileJson className="w-5 h-5" />
            </span>
            <div>
              <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
                Exportação de Dados & Backup Manual (JSON)
              </h3>
              <p className="text-xs text-[#ab9a86]">
                {effectiveViewerRole === 'c'
                  ? 'Baixe uma cópia local em arquivo .json com os treinos e histórico do aluno selecionado ou o backup completo da consultoria.'
                  : 'Baixe uma cópia local em arquivo .json com todo o seu progresso, treinos, cargas, pesagens, medalhas e dieta.'}
              </p>
            </div>
          </div>

          {lastBackupAt && (
            <span className="text-[11px] text-emerald-300 font-semibold tabular-nums">
              Último backup:{' '}
              {new Date(lastBackupAt).toLocaleString('pt-BR', {
                day: '2-digit',
                month: '2-digit',
                year: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
          <div className="p-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
            <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] block">
              Semanas
            </span>
            <strong className="font-cinzel text-base text-[#f2e8d2] tabular-nums">
              {effectiveViewerRole === 'a'
                ? (student.weeks || []).filter((w) => Boolean(w.pub)).length
                : (student.weeks || []).length}
            </strong>
          </div>
          <div className="p-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
            <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] block">
              Registros
            </span>
            <strong className="font-cinzel text-base text-[#d9ac3c] tabular-nums">
              {(student.logs || []).length}
            </strong>
          </div>
          <div className="p-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
            <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] block">
              Pesagens
            </span>
            <strong className="font-cinzel text-base text-[#f2e8d2] tabular-nums">
              {(student.bwLogs || []).length}
            </strong>
          </div>
          <div className="p-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
            <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] block">
              Refeições
            </span>
            <strong className="font-cinzel text-base text-[#34d399] tabular-nums">
              {(student.mealLogs || []).length}
            </strong>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={handleExportStudentBackup}
            className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>
              {effectiveViewerRole === 'c'
                ? `Baixar Backup de ${student.name.split(' ')[0]} (.json)`
                : 'Baixar Meu Backup Completo (.json)'}
            </span>
          </button>

          {effectiveViewerRole === 'c' && (
            <button
              type="button"
              onClick={handleExportFullTeamBackup}
              className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-[#17130a] font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Baixar Backup Total da Equipe ({store.students.length} alunos)</span>
            </button>
          )}

          <label
            className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-[#211312] border border-emerald-500/60 text-emerald-300 hover:bg-emerald-500/20 font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
            title="Restaurar backup do aluno a partir de arquivo .json"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>Restaurar Backup (.json)</span>
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleImportStudentBackup(f);
                e.target.value = '';
              }}
            />
          </label>
        </div>

        {effectiveViewerRole === 'c' && (
          <div className="pt-2 border-t border-[#3b1b18]/70 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[#ab9a86]">
              Backup automático diário do IndexedDB ativado para o Firebase Storage.
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveProfileTab('backups');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="text-xs font-bold text-[#d9ac3c] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>Abrir Histórico Firebase Storage</span>
            </button>
          </div>
        )}
      </div>
        </>
      ) : activeProfileTab === 'preferencias' ? (
        /* Dedicated Student Preferences Screen (Workout Start Reminder + Push + Health + Meal Reminders) */
        <div className="animate-fade-in space-y-4">
          <WorkoutReminderPanel
            id="workout-reminder-section"
            student={student}
            onUpdateStore={onUpdateStore}
            readOnly={isCoachPreview}
          />

          <NotificationPreferencesPanel
            student={student}
            onUpdateStore={onUpdateStore}
          />

          <ReminderPreferencesPanel
            id="health-reminders-section"
            student={student}
            onUpdateStore={onUpdateStore}
            readOnly={isCoachPreview}
          />

          <MealNotificationsPanel
            student={student}
            onUpdateStore={onUpdateStore}
            onOpenMeals={() => setActiveProfileTab('refeicoes')}
          />
        </div>
      ) : activeProfileTab === 'refeicoes' ? (
        /* Meal Monitor Tab */
        <div className="animate-fade-in space-y-4">
          <MealMonitor
            store={store}
            student={student}
            onUpdateStore={onUpdateStore}
            onOpenCalculator={() => setActiveProfileTab('macros')}
            readOnly={isCoachPreview}
            previewMode={isCoachPreview}
          />
          <MealNotificationsPanel
            student={student}
            onUpdateStore={onUpdateStore}
          />
        </div>
      ) : activeProfileTab === 'backups' && effectiveViewerRole === 'c' ? (
        /* Firebase Storage Backups Tab (Coach Only) */
        <FirebaseStorageBackupView
          store={store}
          onUpdateStore={onUpdateStore}
        />
      ) : (
        /* Macro Calculator Tab */
        <div className="animate-fade-in">
          <DietMacroCalculator
            store={store}
            student={student}
            onUpdateStore={onUpdateStore}
            onUseGoalAndMonitor={() => setActiveProfileTab('refeicoes')}
          />
        </div>
      )}

      {/* Segurança de Acesso (Redefinição de Senha pelo Treinador ou Alteração pelo Aluno) */}
      {activeProfileTab !== 'backups' && (
      <div className="card-viking p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#3b1b18]">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40">
              <KeyRound className="w-5 h-5" />
            </span>
            <div>
              <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
                Segurança &amp; Senha de Acesso
              </h3>
              <p className="text-xs text-[#ab9a86]">
                {effectiveViewerRole === 'c'
                  ? `Usuário: @${student.user} · Crie uma senha temporária para enviar via WhatsApp caso o aluno esqueça.`
                  : `Usuário: @${student.user} · Altere sua senha pessoal sempre que desejar.`}
              </p>
            </div>
          </div>
          {effectiveViewerRole === 'c' && !readOnly && (
            <button
              type="button"
              onClick={() => setShowCoachPasswordModal(true)}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center gap-1.5 shadow cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              <span>Redefinir &amp; Enviar no WhatsApp</span>
            </button>
          )}
        </div>

        {effectiveViewerRole === 'c' ? (
          <div className="text-xs text-[#ab9a86] flex flex-wrap items-center justify-between gap-2">
            <span>
              {student.mustChangePassword
                ? 'Senha temporária ativa: o aluno será direcionado para criar uma nova senha ao entrar.'
                : 'O aluno entra com sua senha pessoal normalmente.'}
            </span>
            {student.phone && (
              <span className="text-[#f2e8d2] font-semibold">WhatsApp: {student.phone}</span>
            )}
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const candidates = buildPasswordCandidates(currentPassInput);
              if (!candidates.includes(student.ph)) {
                appToast('A senha atual digitada está incorreta.', 'error');
                return;
              }
              const nextClean = newPassInput.trim();
              if (nextClean.length < 4) {
                appToast('A nova senha deve ter pelo menos 4 caracteres.', 'error');
                return;
              }
              if (nextClean !== confirmPassInput.trim()) {
                appToast('A confirmação da nova senha não confere.', 'error');
                return;
              }
              const nextHash = hashPassword(nextClean);
              const updatedStore = updateStudentInStore(
                student.id,
                (s) => {
                  s.ph = nextHash;
                  s.mustChangePassword = false;
                  s.passwordUpdatedAt = new Date().toISOString();
                  delete s.tempPasswordUpdatedAt;
                  delete s.tempPasswordPreview;
                },
                { immediate: true, force: true }
              );
              const updatedStudent = updatedStore.students.find((s) => s.id === student.id);
              if (updatedStudent) {
                saveStudentAccountLogin(updatedStudent);
              }
              onUpdateStore(updatedStore);
              void flushPendingStoreSync();
              setCurrentPassInput('');
              setNewPassInput('');
              setConfirmPassInput('');
              appToast('Sua senha foi alterada com sucesso!', 'success');
            }}
            className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end"
          >
            <div>
              <label className="block text-[11px] text-[#ab9a86] mb-1 font-medium">
                Senha atual
              </label>
              <input
                type="password"
                value={currentPassInput}
                onChange={(e) => setCurrentPassInput(e.target.value)}
                placeholder="Sua senha atual"
                autoComplete="current-password"
                className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#ab9a86] mb-1 font-medium">
                Nova senha (mín. 4)
              </label>
              <input
                type="password"
                value={newPassInput}
                onChange={(e) => setNewPassInput(e.target.value)}
                placeholder="Nova senha"
                autoComplete="new-password"
                className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#ab9a86] mb-1 font-medium">
                Confirmar nova
              </label>
              <input
                type="password"
                value={confirmPassInput}
                onChange={(e) => setConfirmPassInput(e.target.value)}
                placeholder="Repita a nova senha"
                autoComplete="new-password"
                className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none"
                required
              />
            </div>
            <div className="sm:col-span-3 flex justify-end pt-1">
              <button
                type="submit"
                className="w-full sm:w-auto min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Salvar Nova Senha</span>
              </button>
            </div>
          </form>
        )}
      </div>
      )}

      {/* Logout Button */}
      {effectiveViewerRole === 'a' && (
        <button
          onClick={async () => {
            if (await appConfirm('Deseja realmente sair do aplicativo?', { title: 'Sair da Conta', confirmLabel: 'Sair', danger: true })) {
              onLogout();
            }
          }}
          className="w-full py-3 rounded-xl bg-[#c0261c] text-white font-bold text-sm hover:bg-[#a01f17] flex items-center justify-center gap-2 shadow-md transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Sair do Aplicativo</span>
        </button>
      )}

      {showCoachPasswordModal && (
        <StudentPasswordResetModal
          student={student}
          teamName={store.name}
          onClose={() => setShowCoachPasswordModal(false)}
          onUpdateStore={onUpdateStore}
        />
      )}
    </div>
  );
};
