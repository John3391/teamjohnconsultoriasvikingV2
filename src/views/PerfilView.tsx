import React, { useState, useEffect, useMemo } from 'react';
import { Student, TeamStore, ActivityLevel, MacroObjective } from '../types';
import {
  LIFTS,
  formatDateBR,
  iso,
  evaluateStudentBadges,
  EvaluatedBadge,
  ACTIVITY_LEVELS,
  MACRO_OBJECTIVES,
  calculateDailyMacros,
} from '../utils/calc';
import { saveStore } from '../utils/storage';
import { appConfirm, appToast } from '../components/AppDialogHost';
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
  Activity,
  Droplets,
  Utensils,
  Trash2,
} from 'lucide-react';

interface PerfilViewProps {
  store: TeamStore;
  student: Student;
  readOnly?: boolean;
  onUpdateStore: (newStore: TeamStore) => void;
  onLogout: () => void;
}

export const PerfilView: React.FC<PerfilViewProps> = ({
  store,
  student,
  readOnly = true,
  onUpdateStore,
  onLogout,
}) => {
  const [activeProfileTab, setActiveProfileTab] = useState<'geral' | 'macros'>('geral');
  const [editingRmGoals, setEditingRmGoals] = useState(false);
  const [draftTargets, setDraftTargets] = useState<Record<string, number>>({});
  const [draftDeadlines, setDraftDeadlines] = useState<Record<string, string>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [badgeFilter, setBadgeFilter] = useState<'all' | 'pr' | 'sequencia' | 'unlocked'>('all');

  // Macro calculator states
  const [macroBw, setMacroBw] = useState<number>(() => student.macroGoal?.bw || student.bw || 75);
  const [macroActivity, setMacroActivity] = useState<ActivityLevel>(
    () => student.macroGoal?.activityLevel || 'moderado'
  );
  const [macroObjective, setMacroObjective] = useState<MacroObjective>(
    () => student.macroGoal?.objective || 'manutencao'
  );
  const [mealsPerDay, setMealsPerDay] = useState<number>(4);
  const [syncProfileBw, setSyncProfileBw] = useState<boolean>(true);
  const [macroSavedFeedback, setMacroSavedFeedback] = useState<boolean>(false);

  // Bodyweight settings states
  const [profileBwInput, setProfileBwInput] = useState<string>(() => String(student.bw || ''));
  const [profileBwDate, setProfileBwDate] = useState<string>(() => iso(new Date()));

  const macroResult = useMemo(
    () => calculateDailyMacros(macroBw, macroActivity, macroObjective),
    [macroBw, macroActivity, macroObjective]
  );

  const achievementSummary = useMemo(() => evaluateStudentBadges(student), [student]);

  useEffect(() => {
    setMacroBw(student.macroGoal?.bw || student.bw || 75);
    setMacroActivity(student.macroGoal?.activityLevel || 'moderado');
    setMacroObjective(student.macroGoal?.objective || 'manutencao');
    setMacroSavedFeedback(false);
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

  // Persist newly unlocked automatic badges onto the student profile
  useEffect(() => {
    const existingIds = new Set((student.badges || []).map((b) => b.id));
    const newlyUnlocked = achievementSummary.badges.filter((b) => b.unlocked && !existingIds.has(b.id));
    if (newlyUnlocked.length === 0) return;

    const updatedStudents = store.students.map((s) => {
      if (s.id !== student.id) return s;
      const merged = [...(s.badges || [])];
      newlyUnlocked.forEach((b) => {
        if (!merged.some((m) => m.id === b.id)) {
          merged.push({ id: b.id, unlockedAt: b.unlockedAt || iso(new Date()) });
        }
      });
      return { ...s, badges: merged };
    });
    const updatedStore = { ...store, students: updatedStudents };
    saveStore(updatedStore);
    onUpdateStore(updatedStore);
  }, [achievementSummary, student.id, student.badges, store, onUpdateStore]);

  const processImage = (file: File, callback: (url: string) => void) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 320;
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

  const handleUpdatePhoto = (file: File) => {
    processImage(file, (url) => {
      const updatedStudents = store.students.map((s) => (s.id === student.id ? { ...s, photo: url } : s));
      const updatedStore = { ...store, students: updatedStudents };
      saveStore(updatedStore);
      onUpdateStore(updatedStore);
    });
  };

  const handleSaveRmGoals = (e: React.FormEvent) => {
    e.preventDefault();
    const updatedStudents = store.students.map((s) => {
      if (s.id !== student.id) return s;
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
      return { ...s, rmTargets: newTargets, rmGoals: newGoals };
    });

    const updatedStore = { ...store, students: updatedStudents };
    saveStore(updatedStore);
    onUpdateStore(updatedStore);
    setEditingRmGoals(false);
  };

  const handleSaveMacroGoal = () => {
    const todayStr = iso(new Date());
    const updatedStudents = store.students.map((s) => {
      if (s.id !== student.id) return s;
      const nextBw = syncProfileBw && macroResult.bw !== s.bw ? macroResult.bw : s.bw;
      const nextBwLogs = [...(s.bwLogs || [])];
      if (syncProfileBw && macroResult.bw !== s.bw) {
        const existingIdx = nextBwLogs.findIndex((b) => b.d === todayStr);
        if (existingIdx >= 0) {
          nextBwLogs[existingIdx] = { d: todayStr, bw: macroResult.bw };
        } else {
          nextBwLogs.push({ d: todayStr, bw: macroResult.bw });
        }
      }
      return {
        ...s,
        bw: nextBw,
        bwLogs: nextBwLogs,
        macroGoal: {
          bw: macroResult.bw,
          activityLevel: macroResult.activityLevel,
          objective: macroResult.objective,
          calories: macroResult.calories,
          proteinG: macroResult.proteinG,
          carbsG: macroResult.carbsG,
          fatG: macroResult.fatG,
          updatedAt: todayStr,
        },
      };
    });

    const updatedStore = { ...store, students: updatedStudents };
    saveStore(updatedStore);
    onUpdateStore(updatedStore);
    setMacroSavedFeedback(true);
    setTimeout(() => setMacroSavedFeedback(false), 3500);
  };

  const handleSaveProfileBodyweight = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedBw = Math.round(parseFloat(profileBwInput.replace(',', '.')) * 10) / 10;
    if (!Number.isFinite(parsedBw) || parsedBw < 25 || parsedBw > 350) {
      appToast('Informe um peso corporal válido entre 25 kg e 350 kg.', 'error');
      return;
    }

    const entryDate = profileBwDate || iso(new Date());
    const updatedStudents = store.students.map((s) => {
      if (s.id !== student.id) return s;
      const nextBwLogs = [...(s.bwLogs || [])];
      const existingIdx = nextBwLogs.findIndex((b) => b.d === entryDate);
      if (existingIdx >= 0) {
        nextBwLogs[existingIdx] = { d: entryDate, bw: parsedBw };
      } else {
        nextBwLogs.push({ d: entryDate, bw: parsedBw });
      }
      nextBwLogs.sort((a, b) => a.d.localeCompare(b.d));
      const latestEntry = nextBwLogs[nextBwLogs.length - 1];
      return {
        ...s,
        bw: latestEntry ? latestEntry.bw : parsedBw,
        bwLogs: nextBwLogs,
      };
    });

    const updatedStore = { ...store, students: updatedStudents };
    saveStore(updatedStore);
    onUpdateStore(updatedStore);
    setMacroBw(parsedBw);
    appToast(`Peso corporal atualizado para ${parsedBw} kg!`, 'success');
  };

  const handleDeleteProfileBwLog = async (entryDate: string) => {
    const ok = await appConfirm(
      `Remover registro de peso do dia ${formatDateBR(entryDate)}?`,
      { title: 'Excluir Pesagem', confirmLabel: 'Excluir', danger: true }
    );
    if (!ok) return;

    const updatedStudents = store.students.map((s) => {
      if (s.id !== student.id) return s;
      const nextBwLogs = (s.bwLogs || [])
        .filter((b) => b.d !== entryDate)
        .sort((a, b) => a.d.localeCompare(b.d));
      const latestBw = nextBwLogs.length > 0 ? nextBwLogs[nextBwLogs.length - 1].bw : s.bw;
      return {
        ...s,
        bw: latestBw,
        bwLogs: nextBwLogs,
      };
    });

    const updatedStore = { ...store, students: updatedStudents };
    saveStore(updatedStore);
    onUpdateStore(updatedStore);
    appToast('Registro de peso removido.', 'info');
  };

  const totalCurrentRm = LIFTS.reduce((acc, L) => acc + (student.rm[L] || 0), 0);
  const totalTargetRm = LIFTS.reduce(
    (acc, L) => acc + (student.rmTargets?.[L] ?? student.rmGoals?.[L]?.target ?? student.rm[L] ?? 0),
    0
  );
  const totalPct = totalTargetRm > 0 ? Math.min(100, Math.round((totalCurrentRm / totalTargetRm) * 100)) : 0;

  return (
    <div className="space-y-6 max-w-2xl animate-fade-in">
      {/* Profile Header */}
      <div className="card-viking p-6 flex flex-col items-center text-center space-y-3">
        <div className="w-24 h-24 rounded-full border-2 border-[#d9ac3c] bg-[#211312] overflow-hidden flex items-center justify-center font-cinzel text-3xl font-bold text-[#d9ac3c] shadow-md">
          {student.photo ? (
            <img src={student.photo} alt={student.name} className="w-full h-full object-cover" />
          ) : (
            student.name[0] || '?'
          )}
        </div>
        <div>
          <h2 className="font-cinzel text-2xl font-bold text-[#f2e8d2]">{student.name}</h2>
          <span className="text-xs text-[#ab9a86]">
            {student.mod} · @{student.user} · {student.bw || 0} kg
          </span>
        </div>

        <label className="px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] text-xs font-semibold cursor-pointer flex items-center gap-1.5 transition-colors">
          <Camera className="w-4 h-4 text-[#d9ac3c]" />
          <span>Trocar Minha Foto</span>
          <input
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              if (e.target.files?.[0]) handleUpdatePhoto(e.target.files[0]);
            }}
          />
        </label>
      </div>

      {/* Profile Navigation Tabs */}
      <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-[#150c0c] border border-[#3b1b18]">
        <button
          type="button"
          onClick={() => setActiveProfileTab('geral')}
          className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
            activeProfileTab === 'geral'
              ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] shadow-md'
              : 'text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#211312]'
          }`}
        >
          <User className="w-4 h-4 flex-none" />
          <span className="truncate">Perfil & Conquistas</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveProfileTab('macros')}
          className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
            activeProfileTab === 'macros'
              ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] shadow-md'
              : 'text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#211312]'
          }`}
        >
          <Calculator className="w-4 h-4 flex-none" />
          <span className="truncate">Calculadora de Macros</span>
          {student.macroGoal && (
            <span
              className={`hidden sm:inline-block px-1.5 py-0.5 rounded text-[10px] tabular-nums ${
                activeProfileTab === 'macros'
                  ? 'bg-[#17130a]/15 text-[#17130a]'
                  : 'bg-[#211312] border border-[#3b1b18] text-[#d9ac3c]'
              }`}
            >
              {student.macroGoal.calories} kcal
            </span>
          )}
        </button>
      </div>

      {activeProfileTab === 'geral' ? (
        <>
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
          </div>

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

          {/* Quick Macro Goal Summary Strip if saved */}
          {student.macroGoal && (
            <div className="card-viking p-4 flex flex-wrap items-center justify-between gap-3 border-[#d9ac3c]/40">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40">
                  <Utensils className="w-4 h-4" />
                </span>
                <div>
                  <strong className="text-xs font-bold text-[#f2e8d2] block">
                    Meta Diária de Macros ({student.macroGoal.calories} kcal)
                  </strong>
                  <span className="text-[11px] text-[#ab9a86] tabular-nums">
                    P: <strong className="text-[#d9ac3c]">{student.macroGoal.proteinG}g</strong> · C:{' '}
                    <strong className="text-[#6fa8bf]">{student.macroGoal.carbsG}g</strong> · G:{' '}
                    <strong className="text-[#e67e22]">{student.macroGoal.fatG}g</strong>
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveProfileTab('macros')}
                className="px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#d9ac3c] cursor-pointer"
              >
                Recalcular →
              </button>
            </div>
          )}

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
        </>
      ) : (
        /* Macro Calculator Tab */
        <div className="space-y-5 animate-fade-in">
          {/* Saved Goal Status Banner */}
          {student.macroGoal && (
            <div className="p-3.5 rounded-xl bg-gradient-to-r from-[#211510] to-[#150c0c] border border-[#d9ac3c]/50 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-[#d9ac3c] flex-none" />
                <span className="text-[#f2e8d2]">
                  Meta salva em <strong>{formatDateBR(student.macroGoal.updatedAt)}</strong>:{' '}
                  <strong className="text-[#d9ac3c] tabular-nums">{student.macroGoal.calories} kcal/dia</strong>{' '}
                  <span className="text-[#ab9a86] tabular-nums">
                    ({student.macroGoal.proteinG}g P · {student.macroGoal.carbsG}g C · {student.macroGoal.fatG}g G)
                  </span>
                </span>
              </div>
              <span className="text-[10px] text-[#ab9a86] uppercase tracking-wider">
                Peso base: {student.macroGoal.bw} kg
              </span>
            </div>
          )}

          {/* Input Configuration Card */}
          <div className="card-viking p-5 space-y-5">
            <div className="flex items-center gap-2.5 pb-3 border-b border-[#3b1b18]">
              <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40">
                <Calculator className="w-5 h-5" />
              </span>
              <div>
                <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
                  Calculadora Básica de Macronutrientes
                </h3>
                <p className="text-xs text-[#ab9a86]">
                  Calcule sua meta diária de proteínas, carboidratos e gorduras com base no peso e nível de atividade.
                </p>
              </div>
            </div>

            {/* Bodyweight Input */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#f2e8d2] flex items-center gap-1.5">
                  <Scale className="w-4 h-4 text-[#d9ac3c]" />
                  <span>Peso Corporal (kg)</span>
                </label>
                {student.bw > 0 && Math.abs(macroBw - student.bw) > 0.05 && (
                  <button
                    type="button"
                    onClick={() => setMacroBw(student.bw)}
                    className="text-[11px] text-[#d9ac3c] hover:underline cursor-pointer"
                  >
                    Restaurar peso do perfil ({student.bw} kg)
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMacroBw((prev) => Math.max(30, Math.round((prev - 1) * 10) / 10))}
                  className="px-3 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] cursor-pointer select-none"
                >
                  −1 kg
                </button>
                <div className="relative flex-1">
                  <input
                    type="number"
                    step="0.5"
                    min={30}
                    max={250}
                    value={macroBw || ''}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setMacroBw(isNaN(val) ? 0 : val);
                    }}
                    className="w-full px-4 py-2.5 pr-10 rounded-xl bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-base font-bold text-[#d9ac3c] text-center tabular-nums focus:outline-none"
                  />
                  <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-[#ab9a86] pointer-events-none">
                    kg
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMacroBw((prev) => Math.min(250, Math.round((prev + 1) * 10) / 10))}
                  className="px-3 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] cursor-pointer select-none"
                >
                  +1 kg
                </button>
              </div>

              {student.bw > 0 && Math.abs(macroResult.bw - student.bw) > 0.05 && (
                <label className="flex items-center gap-2 text-[11px] text-[#ab9a86] pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncProfileBw}
                    onChange={(e) => setSyncProfileBw(e.target.checked)}
                    className="rounded bg-[#150c0c] border-[#3b1b18]"
                  />
                  <span>
                    Atualizar peso corporal do perfil ao salvar ({student.bw} kg → {macroResult.bw} kg)
                  </span>
                </label>
              )}
            </div>

            {/* Activity Level Selector */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-[#f2e8d2] flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-[#d9ac3c]" />
                <span>Nível de Atividade Física</span>
              </label>
              <div className="grid grid-cols-1 gap-2">
                {ACTIVITY_LEVELS.map((level) => {
                  const selected = macroActivity === level.id;
                  return (
                    <button
                      key={level.id}
                      type="button"
                      onClick={() => setMacroActivity(level.id)}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                        selected
                          ? 'bg-[#211510] border-[#d9ac3c] shadow-sm ring-1 ring-[#d9ac3c]/40'
                          : 'bg-[#160d0d] border-[#3b1b18] hover:border-[#d9ac3c]/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <strong
                          className={`text-xs font-bold block ${
                            selected ? 'text-[#d9ac3c]' : 'text-[#f2e8d2]'
                          }`}
                        >
                          {level.label}
                        </strong>
                        <span className="text-[11px] text-[#ab9a86] block">{level.subtitle}</span>
                      </div>
                      <span
                        className={`px-2 py-1 rounded-lg text-[11px] font-mono font-bold tabular-nums flex-none ${
                          selected
                            ? 'bg-[#d9ac3c] text-black'
                            : 'bg-[#211312] border border-[#3b1b18] text-[#ab9a86]'
                        }`}
                      >
                        {level.multiplier}×
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Objective Selector */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-[#f2e8d2] flex items-center gap-1.5">
                <Target className="w-4 h-4 text-[#d9ac3c]" />
                <span>Objetivo da Meta Diária</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {MACRO_OBJECTIVES.map((obj) => {
                  const selected = macroObjective === obj.id;
                  return (
                    <button
                      key={obj.id}
                      type="button"
                      onClick={() => setMacroObjective(obj.id)}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer space-y-1 ${
                        selected
                          ? 'bg-[#211510] border-[#d9ac3c] ring-1 ring-[#d9ac3c]/40'
                          : 'bg-[#160d0d] border-[#3b1b18] hover:border-[#d9ac3c]/50'
                      }`}
                    >
                      <strong
                        className={`text-xs font-bold block ${
                          selected ? 'text-[#d9ac3c]' : 'text-[#f2e8d2]'
                        }`}
                      >
                        {obj.shortLabel}
                      </strong>
                      <span className="text-[10px] text-[#ab9a86] leading-snug block">
                        {obj.subtitle}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Suggested Daily Target Output Card */}
          <div className="card-viking p-5 space-y-5 border-[#d9ac3c]/60">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#3b1b18]">
              <div>
                <span className="text-[10px] uppercase tracking-widest font-bold text-[#d9ac3c] block">
                  Meta Diária Sugerida · {macroResult.objectiveLabel}
                </span>
                <div className="flex items-baseline gap-2 mt-0.5">
                  <strong className="font-cinzel text-3xl font-bold text-[#f2e8d2] tabular-nums">
                    {macroResult.calories}
                  </strong>
                  <span className="text-xs font-bold text-[#d9ac3c]">kcal / dia</span>
                </div>
              </div>

              <div className="text-right text-xs space-y-0.5">
                <span className="text-[#ab9a86] block tabular-nums">
                  Manutenção est. (TDEE): <strong className="text-[#f2e8d2]">{macroResult.tdee} kcal</strong>
                </span>
                <span className="text-[#6fa8bf] font-semibold inline-flex items-center gap-1 tabular-nums">
                  <Droplets className="w-3.5 h-3.5" />
                  Hidratação sugerida: {macroResult.waterLiters} L/dia
                </span>
              </div>
            </div>

            {/* Calorie Split Stacked Bar */}
            <div className="space-y-1.5">
              <div className="h-3 w-full rounded-full overflow-hidden flex border border-[#3b1b18] bg-[#150c0c]">
                <div
                  style={{ width: `${macroResult.proteinPct}%` }}
                  className="bg-[#d9ac3c] h-full transition-all duration-300"
                  title={`Proteínas: ${macroResult.proteinPct}%`}
                />
                <div
                  style={{ width: `${macroResult.carbsPct}%` }}
                  className="bg-[#6fa8bf] h-full transition-all duration-300"
                  title={`Carboidratos: ${macroResult.carbsPct}%`}
                />
                <div
                  style={{ width: `${macroResult.fatPct}%` }}
                  className="bg-[#e67e22] h-full transition-all duration-300"
                  title={`Gorduras: ${macroResult.fatPct}%`}
                />
              </div>
              <div className="flex justify-between text-[10px] text-[#ab9a86] tabular-nums">
                <span className="text-[#d9ac3c] font-semibold">Proteína {macroResult.proteinPct}%</span>
                <span className="text-[#6fa8bf] font-semibold">Carboidrato {macroResult.carbsPct}%</span>
                <span className="text-[#e67e22] font-semibold">Gordura {macroResult.fatPct}%</span>
              </div>
            </div>

            {/* 3 Macro Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-4 rounded-xl bg-[#160d0d] border border-[#d9ac3c]/50 text-center space-y-1">
                <span className="text-[11px] uppercase tracking-wider font-bold text-[#d9ac3c] block">
                  Proteínas
                </span>
                <strong className="font-cinzel text-2xl font-bold text-[#f2e8d2] block tabular-nums">
                  {macroResult.proteinG}g
                </strong>
                <span className="text-[11px] text-[#ab9a86] block tabular-nums">
                  {macroResult.proteinPerKg} g/kg · {macroResult.proteinKcal} kcal
                </span>
              </div>

              <div className="p-4 rounded-xl bg-[#160d0d] border border-[#6fa8bf]/50 text-center space-y-1">
                <span className="text-[11px] uppercase tracking-wider font-bold text-[#6fa8bf] block">
                  Carboidratos
                </span>
                <strong className="font-cinzel text-2xl font-bold text-[#f2e8d2] block tabular-nums">
                  {macroResult.carbsG}g
                </strong>
                <span className="text-[11px] text-[#ab9a86] block tabular-nums">
                  {macroResult.carbsPerKg} g/kg · {macroResult.carbsKcal} kcal
                </span>
              </div>

              <div className="p-4 rounded-xl bg-[#160d0d] border border-[#e67e22]/50 text-center space-y-1">
                <span className="text-[11px] uppercase tracking-wider font-bold text-[#e67e22] block">
                  Gorduras
                </span>
                <strong className="font-cinzel text-2xl font-bold text-[#f2e8d2] block tabular-nums">
                  {macroResult.fatG}g
                </strong>
                <span className="text-[11px] text-[#ab9a86] block tabular-nums">
                  {macroResult.fatPerKg} g/kg · {macroResult.fatKcal} kcal
                </span>
              </div>
            </div>

            {/* Per-Meal Breakdown Helper */}
            <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#f2e8d2] flex items-center gap-1.5">
                  <Utensils className="w-3.5 h-3.5 text-[#d9ac3c]" />
                  <span>Média por Refeição</span>
                </span>
                <div className="flex items-center gap-1">
                  {[3, 4, 5, 6].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setMealsPerDay(n)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
                        mealsPerDay === n
                          ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                          : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                      }`}
                    >
                      {n} ref.
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2 text-center text-xs tabular-nums">
                <div className="p-2 rounded-lg bg-[#211312] border border-[#3b1b18]">
                  <span className="text-[10px] text-[#ab9a86] block">Calorias</span>
                  <strong className="text-[#f2e8d2]">{Math.round(macroResult.calories / mealsPerDay)}</strong>
                </div>
                <div className="p-2 rounded-lg bg-[#211312] border border-[#3b1b18]">
                  <span className="text-[10px] text-[#d9ac3c] block">Prot.</span>
                  <strong className="text-[#f2e8d2]">{Math.round(macroResult.proteinG / mealsPerDay)}g</strong>
                </div>
                <div className="p-2 rounded-lg bg-[#211312] border border-[#3b1b18]">
                  <span className="text-[10px] text-[#6fa8bf] block">Carb.</span>
                  <strong className="text-[#f2e8d2]">{Math.round(macroResult.carbsG / mealsPerDay)}g</strong>
                </div>
                <div className="p-2 rounded-lg bg-[#211312] border border-[#3b1b18]">
                  <span className="text-[10px] text-[#e67e22] block">Gord.</span>
                  <strong className="text-[#f2e8d2]">{Math.round(macroResult.fatG / mealsPerDay)}g</strong>
                </div>
              </div>
            </div>

            {/* Save Daily Goal Button */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleSaveMacroGoal}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 flex items-center justify-center gap-2 shadow-md cursor-pointer transition-all"
              >
                <Check className="w-4 h-4" />
                <span>Salvar Meta Diária no Perfil</span>
              </button>

              {macroSavedFeedback && (
                <div className="p-2.5 rounded-xl bg-emerald-950/50 border border-emerald-500/50 text-emerald-300 text-xs font-semibold text-center animate-fade-in">
                  ✓ Meta diária de {macroResult.calories} kcal salva com sucesso!
                </div>
              )}

              <p className="text-[10px] text-[#ab9a86] text-center leading-relaxed">
                Estimativa orientativa para treinos de força e hipertrofia. Para ajustes clínicos individuais, consulte seu treinador ou nutricionista.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Logout Button */}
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
    </div>
  );
};
