import React, { useMemo, useState } from 'react';
import { PowerliftingDivision, Student, TeamStore } from '../types';
import {
  LIFTS,
  getPaymentStatus,
  formatDateBR,
  formatBRL,
  getExerciseSetsCount,
  iso,
  getDivisionMeta,
  POWERLIFTING_DIVISIONS,
} from '../utils/calc';
import {
  exportBackupJSON,
  importBackupJSON,
  updateStudentInStore,
  deliverBatchStudentWorkoutsToServer,
  setAllowSelfRegistration,
  getLatestSignificantAutoBackupMetadata,
  getLatestSignificantAutoBackup,
  restoreFromSignificantAutoBackup,
  syncAllStudentsForTransfer,
  refreshStoreFromServer,
} from '../utils/storage';
import { IMAGE_ACCEPT_ATTR } from '../utils/imageUpload';
import { exportFinancialReportPDF } from '../utils/pdf';
import { saveServerBackup } from '../utils/serverBackup';
import { appConfirm, appToast } from '../components/AppDialogHost';
import {
  Check,
  X,
  Camera,
  Edit,
  Trash2,
  Calendar,
  TrendingUp,
  AlertTriangle,
  Trophy,
  Download,
  FileDown,
  Loader2,
  Target,
  Clock,
  ArrowUpRight,
  BarChart2,
  MessageSquare,
  Users,
  CheckCircle2,
  DollarSign,
  Send,
  Filter,
  RotateCcw,
  LayoutDashboard,
  Utensils,
  UserPlus,
  Lock,
  Unlock,
  Upload,
  ShieldCheck,
  KeyRound,
  Smartphone,
  Search,
  CloudCheck,
  Sparkles,
  ShieldAlert,
} from 'lucide-react';
import {
  analyzeStudentBlockFatigue,
  collectCloudLoadChanges,
  generateProgressionIdeasForStudent,
} from '../utils/fatigueAndProgression';

interface ModalityMeta {
  key: string;
  label: string;
  shortLabel: string;
  badgeCls: string;
  badgeBorder: string;
  dotCls: string;
  iconName: string;
}

export const MODALITY_CONFIG: Record<string, ModalityMeta> = {
  Powerlifting: {
    key: 'Powerlifting',
    label: 'Powerlifting',
    shortLabel: 'Powerlifting',
    badgeCls: 'bg-[#d9ac3c]/15 text-[#d9ac3c] border-[#d9ac3c]/50',
    badgeBorder: 'border-[#d9ac3c]',
    dotCls: 'bg-[#d9ac3c]',
    iconName: '⚡',
  },
  Fisiculturismo: {
    key: 'Fisiculturismo',
    label: 'Fisiculturismo',
    shortLabel: 'Fisiculturismo',
    badgeCls: 'bg-purple-500/15 text-purple-300 border-purple-500/40',
    badgeBorder: 'border-purple-500',
    dotCls: 'bg-purple-400',
    iconName: '🏆',
  },
  LPO: {
    key: 'LPO',
    label: 'LPO (Levantamento Olímpico)',
    shortLabel: 'LPO',
    badgeCls: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
    badgeBorder: 'border-cyan-500',
    dotCls: 'bg-cyan-400',
    iconName: '🏋️',
  },
  Hipertrofia: {
    key: 'Hipertrofia',
    label: 'Hipertrofia',
    shortLabel: 'Hipertrofia',
    badgeCls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    badgeBorder: 'border-emerald-500',
    dotCls: 'bg-emerald-400',
    iconName: '💪',
  },
  Funcional: {
    key: 'Funcional',
    label: 'Treino Funcional',
    shortLabel: 'Funcional',
    badgeCls: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    badgeBorder: 'border-amber-500',
    dotCls: 'bg-amber-400',
    iconName: '🎯',
  },
  Emagrecimento: {
    key: 'Emagrecimento',
    label: 'Emagrecimento',
    shortLabel: 'Emagrecimento',
    badgeCls: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
    badgeBorder: 'border-sky-500',
    dotCls: 'bg-sky-400',
    iconName: '🔥',
  },
  Crossfit: {
    key: 'Crossfit',
    label: 'Crossfit',
    shortLabel: 'Crossfit',
    badgeCls: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
    badgeBorder: 'border-rose-500',
    dotCls: 'bg-rose-400',
    iconName: '⏱️',
  },
};

import { MonthlyPerformanceReportModal } from '../components/MonthlyPerformanceReportModal';
import { TrainingCalendar } from '../components/TrainingCalendar';
import { GoalsSection } from '../components/GoalsSection';
import { ResumoPerformance } from '../components/ResumoPerformance';
import { MonthlyFinancialSummary } from '../components/MonthlyFinancialSummary';
import { ProgressionTrackerSection } from '../components/ProgressionTrackerSection';
import { CoachNutritionSection } from '../components/CoachNutritionSection';
import { WeeklyPerformanceSummaryCard } from '../components/WeeklyPerformanceSummaryCard';
import { CoachGrowthEngagementDashboard } from '../components/CoachGrowthEngagementDashboard';
import { CoachMacroGoalsSection } from '../components/CoachMacroGoalsSection';
import { BackupHistorySection } from '../components/BackupHistorySection';
import { StudentPasswordsDirectoryModal } from '../components/StudentPasswordsDirectoryModal';
import { StudentInviteTableSection } from '../components/StudentInviteTableSection';
import { MobileTransferModal } from '../components/MobileTransferModal';
import { FiveDayInactivityAlertSection } from '../components/FiveDayInactivityAlertSection';
import { SyncDiagnosticsModal } from '../components/SyncDiagnosticsModal';
import { CoachPendingTasksWidget } from '../components/CoachPendingTasksWidget';
import { StudentWeeklyVolumeBarChart } from '../components/StudentWeeklyVolumeBarChart';
import { CoachDecisionTriageWidget } from '../components/CoachDecisionTriageWidget';

export type PainelTab = 'geral' | 'dieta';

interface PainelViewProps {
  store: TeamStore;
  activeTab?: PainelTab;
  onChangeTab?: (tab: PainelTab) => void;
  onSelectStudent: (id: string, view: 'per' | 'evol' | 'perfil') => void;
  onOpenWorkoutSheet?: (studentId: string, weekIndex: number, tab: string) => void;
  onAcceptPending: (id: string) => void;
  onRejectPending: (id: string) => void;
  onEditStudent: (student: Student) => void;
  onDeleteStudent: (id: string) => void;
  onUpdatePhoto: (id: string, file: File) => void;
  onNavigateToFinancial: () => void;
  onUpdateStore?: (newStore: TeamStore) => void;
}

export const PainelView: React.FC<PainelViewProps> = ({
  store,
  activeTab: controlledTab,
  onChangeTab,
  onSelectStudent,
  onOpenWorkoutSheet,
  onAcceptPending,
  onRejectPending,
  onEditStudent,
  onDeleteStudent,
  onUpdatePhoto,
  onNavigateToFinancial,
  onUpdateStore,
}) => {
  const { students: allStudents, pending } = store;
  const [internalTab, setInternalTab] = useState<PainelTab>('geral');
  const currentPainelTab = controlledTab ?? internalTab;
  const setPainelTab = (tab: PainelTab) => {
    if (onChangeTab) {
      onChangeTab(tab);
    } else {
      setInternalTab(tab);
    }
  };
  const [painelSubTab, setPainelSubTab] = useState<'alunos' | 'agenda' | 'gestao'>('alunos');
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [isReleasingBatch, setIsReleasingBatch] = useState(false);
  const [isMonthlyReportModalOpen, setIsMonthlyReportModalOpen] = useState(false);
  const [showPasswordsDirectory, setShowPasswordsDirectory] = useState(false);
  const [showMobileTransfer, setShowMobileTransfer] = useState(false);
  const [showSyncDiagnostics, setShowSyncDiagnostics] = useState(false);
  const [backupRefreshKey, setBackupRefreshKey] = useState(0);
  const [dietFocusStudentId, setDietFocusStudentId] = useState<string | null>(null);
  const [goalStudentFilter, setGoalStudentFilter] = useState<string>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'ok' | 'atr' | 'ven' | 'sem'>('all');
  const [modalityFilter, setModalityFilter] = useState<string>('all');
  const [divisionFilter, setDivisionFilter] = useState<'all' | PowerliftingDivision>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const modalityOptions = useMemo(() => {
    const baseList: string[] = [
      'Powerlifting',
      'Fisiculturismo',
      'LPO',
      'Hipertrofia',
      'Funcional',
      'Emagrecimento',
      'Crossfit',
    ];
    const extras = allStudents
      .map((s) => (s.mod ? String(s.mod) : ''))
      .filter((m) => Boolean(m) && !baseList.includes(m));
    return [...baseList, ...Array.from(new Set(extras))];
  }, [allStudents]);

  const modalityCounts = useMemo(() => {
    const counts: Record<string, number> = { all: allStudents.length };
    modalityOptions.forEach((mod) => {
      counts[mod] = 0;
    });
    allStudents.forEach((s) => {
      if (s.mod) {
        counts[s.mod] = (counts[s.mod] || 0) + 1;
      }
    });
    return counts;
  }, [allStudents, modalityOptions]);

  const powerliftingDivisionCounts = useMemo(() => {
    const counts = { all: 0, raw_joelheira: 0, raw_faixa: 0, equipado: 0 };
    allStudents
      .filter((s) => s.mod === 'Powerlifting')
      .forEach((s) => {
        counts.all += 1;
        const div = s.division || 'raw_joelheira';
        if (div in counts) counts[div] += 1;
      });
    return counts;
  }, [allStudents]);

  const paymentCounts = useMemo(() => {
    const counts = { all: allStudents.length, ok: 0, atr: 0, ven: 0, sem: 0 };
    allStudents.forEach((s) => {
      const k = getPaymentStatus(s).k as 'ok' | 'atr' | 'ven' | 'sem';
      if (k in counts) counts[k] += 1;
    });
    return counts;
  }, [allStudents]);

  const students = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allStudents.filter((s) => {
      if (paymentFilter !== 'all' && getPaymentStatus(s).k !== paymentFilter) {
        return false;
      }
      if (modalityFilter !== 'all' && s.mod !== modalityFilter) {
        return false;
      }
      if (modalityFilter === 'Powerlifting' && divisionFilter !== 'all') {
        const div = s.division || 'raw_joelheira';
        if (div !== divisionFilter) return false;
      }
      if (q) {
        const name = (s.name || '').toLowerCase();
        const user = (s.user || '').toLowerCase();
        const mod = (s.mod || '').toLowerCase();
        const tags = (s.tags || []).join(' ').toLowerCase();
        if (!name.includes(q) && !user.includes(q) && !mod.includes(q) && !tags.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [allStudents, paymentFilter, modalityFilter, divisionFilter, searchQuery]);

  const hasActiveFilters =
    paymentFilter !== 'all' ||
    modalityFilter !== 'all' ||
    divisionFilter !== 'all' ||
    searchQuery.trim().length > 0;

  const handleClearAllFilters = () => {
    setPaymentFilter('all');
    setModalityFilter('all');
    setDivisionFilter('all');
    setSearchQuery('');
  };

  const filteredStore = useMemo<TeamStore>(
    () => (hasActiveFilters ? { ...store, students } : store),
    [store, students, hasActiveFilters]
  );

  const effectiveGoalStudentFilter =
    goalStudentFilter === 'all' || students.some((s) => s.id === goalStudentFilter)
      ? goalStudentFilter
      : 'all';

  const handleImportBackup = async (file: File) => {
    if (!file) return;
    if (
      await appConfirm(
        'Deseja restaurar o backup estruturado completo da consultoria? Todos os dados atuais da store serão substituídos.',
        { title: 'Restaurar Backup Geral', confirmLabel: 'Restaurar', danger: true }
      )
    ) {
      try {
        const imported = await importBackupJSON(file);
        if (onUpdateStore) {
          onUpdateStore(imported);
        }
        await syncAllStudentsForTransfer(imported);
        setBackupRefreshKey((k) => k + 1);
        appToast('Backup geral da consultoria restaurado e sincronizado com sucesso!', 'success');
      } catch (err: any) {
        appToast(err?.message || 'Falha ao importar arquivo JSON de backup.', 'error');
      }
    }
  };

  const handleRestoreAutoBackup = async () => {
    const meta = getLatestSignificantAutoBackupMetadata();
    const autoRec = getLatestSignificantAutoBackup();
    if (!autoRec || !autoRec.store) {
      appToast('Nenhum backup automático encontrado no armazenamento deste navegador.', 'info');
      return;
    }
    const dateFormatted = meta?.timestamp
      ? `${formatDateBR(meta.timestamp.slice(0, 10))} às ${new Date(meta.timestamp).toLocaleTimeString('pt-BR', {
          hour: '2-digit',
          minute: '2-digit',
        })}`
      : 'recente';
    const reasonText = meta?.reason || 'Alterações consolidadas';
    const summaryText = meta?.summary || `${autoRec.store.students.length} aluno(s)`;

    if (
      await appConfirm(
        `Deseja restaurar o backup automático gravado em ${dateFormatted}?\n\nMotivo: ${reasonText}\nConteúdo: ${summaryText}\n\nOs dados da plataforma serão sincronizados com esse ponto seguro.`,
        { title: 'Restaurar Backup Automático', confirmLabel: 'Restaurar', danger: true }
      )
    ) {
      try {
        const restored = restoreFromSignificantAutoBackup(autoRec);
        if (restored) {
          if (onUpdateStore) {
            onUpdateStore(restored);
          }
          appToast('Backup automático restaurado com sucesso!', 'success');
        } else {
          appToast('Não foi possível restaurar os dados do backup automático.', 'error');
        }
      } catch (err: any) {
        appToast(err?.message || 'Erro ao restaurar backup automático.', 'error');
      }
    }
  };

  const totalWeeks = students.reduce((acc, s) => acc + s.weeks.length, 0);
  const totalLogs = students.reduce(
    (acc, s) => acc + (s.logs || []).filter((l) => l.kind !== 'diario' && l.l !== 'Diário de Bordo' && l.k > 0).length,
    0
  );

  // Active students (trained in last 7 days)
  const sevenDaysAgoIso = iso(new Date(Date.now() - 7 * 864e5));
  const activeStudentsList = students.filter((s) => {
    if (s.lastWorkoutTime && Date.now() - new Date(s.lastWorkoutTime).getTime() <= 7 * 864e5) {
      return true;
    }
    if (s.lastWorkoutDate && s.lastWorkoutDate >= sevenDaysAgoIso) {
      return true;
    }
    if ((s.activityDates || []).some((d) => d >= sevenDaysAgoIso)) {
      return true;
    }
    return (s.logs || []).some((l) => l.d >= sevenDaysAgoIso);
  });
  const activeRate =
    students.length > 0 ? Math.round((activeStudentsList.length / students.length) * 100) : 0;

  // Completed training weeks across all students
  const completedWeeks = students.reduce((acc, s) => {
    return (
      acc +
      s.weeks.filter((w) => {
        if (w.fin) return true;
        if (w.tr && w.tr.length > 0 && w.tr.every((t) => w.completedTabs?.includes(t))) {
          return true;
        }
        if (!w.ex || w.ex.length === 0) return false;
        return w.ex.every((x) => {
          if (x.fin) return true;
          const totalSets = getExerciseSetsCount(x, store.lib);
          if (totalSets <= 0) return false;
          const doneSets = Object.keys(x.dn || {}).filter((k) => k.startsWith('s') && x.dn?.[k])
            .length;
          return doneSets >= totalSets;
        });
      }).length
    );
  }, 0);
  const publishedWeeks = students.reduce(
    (acc, s) => acc + s.weeks.filter((w) => Boolean(w.pub)).length,
    0
  );
  const unpublishedWeeks = allStudents.reduce(
    (acc, s) => acc + s.weeks.filter((w) => !w.pub).length,
    0
  );
  const weekCompletionRate = totalWeeks > 0 ? Math.round((completedWeeks / totalWeeks) * 100) : 0;

  const handleReleaseAllStudentsWeeks = async () => {
    if (isReleasingBatch) return;
    setIsReleasingBatch(true);
    try {
      const targetIds = allStudents
        .filter((s) => (s.weeks || []).some((w) => !w.pub))
        .map((s) => s.id);
      if (targetIds.length === 0) {
        appToast('Todos os alunos já estão com suas semanas liberadas.', 'info');
        return;
      }
      const res = await deliverBatchStudentWorkoutsToServer(targetIds);
      onUpdateStore?.(res.store);
      if (res.releasedCount === 0) {
        appToast('Todos os alunos já estão com suas semanas liberadas.', 'info');
      } else if (res.ok) {
        appToast(
          `${res.releasedCount} semana(s) salva(s) na nuvem e entregue(s) para ${res.studentCount} aluno(s)! Avisos criados em Notificações.`,
          'success'
        );
      } else {
        appToast(
          `${res.releasedCount} semana(s) liberada(s) e salva(s) localmente! A sincronização com a nuvem ocorrerá ao reconectar.`,
          'info'
        );
      }
    } catch (err: any) {
      appToast(err?.message || 'Erro ao entregar treinos. Tente novamente.', 'error');
    } finally {
      setIsReleasingBatch(false);
    }
  };

  // Financial status & pendings
  const overdueStudents = students.filter((s) => getPaymentStatus(s).k === 'atr');
  const dueSoonStudents = students.filter((s) => getPaymentStatus(s).k === 'ven');
  const okStudents = students.filter((s) => getPaymentStatus(s).k === 'ok');
  const totalExpectedRev = students.reduce((acc, s) => acc + (s.pay?.val || 0), 0);
  let totalOkRev = 0;
  let totalOverdueRev = 0;
  let totalDueSoonRev = 0;
  students.forEach((s) => {
    const status = getPaymentStatus(s);
    const val = s.pay?.val || 0;
    if (status.k === 'ok') totalOkRev += val;
    else if (status.k === 'atr') totalOverdueRev += val;
    else if (status.k === 'ven') totalDueSoonRev += val;
  });
  const pendingFinancialCount = overdueStudents.length + dueSoonStudents.length;
  const pendingFinancialAmount = totalOverdueRev + totalDueSoonRev;
  const onTimeRate =
    students.length > 0 ? Math.round((okStudents.length / students.length) * 100) : 0;

  // Goals summary
  const activeGoalsCount = students.reduce(
    (acc, s) => acc + (s.goals || []).filter((g) => g.status === 'em_andamento').length,
    0
  );
  const completedGoalsCount = students.reduce(
    (acc, s) => acc + (s.goals || []).filter((g) => g.status === 'concluida').length,
    0
  );

  // Unread Student Exercise Feedbacks (synced with HTML prototype fbAll / fbOpen / fbRead)
  const unreadFeedbacks: {
    date: string;
    student: Student;
    weekIndex: number;
    exIndex: number;
    exName: string;
    tab: string;
    text: string;
  }[] = [];
  students.forEach((s) => {
    s.weeks.forEach((w, wi) => {
      w.ex.forEach((x, ei) => {
        if (x.fb?.t && x.fbn) {
          unreadFeedbacks.push({
            date: x.fb.d || '',
            student: s,
            weekIndex: wi,
            exIndex: ei,
            exName: x.n,
            tab: x.d,
            text: x.fb.t,
          });
        }
      });
    });
  });
  unreadFeedbacks.sort((a, b) => (a.date < b.date ? 1 : -1));

  const handleMarkFeedbackRead = (studentId: string, weekIdx: number, exIdx: number) => {
    const committed = updateStudentInStore(
      studentId,
      (st) => {
        if (st.weeks[weekIdx]?.ex[exIdx]) {
          st.weeks[weekIdx].ex[exIdx].fbn = 0;
        }
      },
      { immediate: true }
    );
    onUpdateStore?.(committed);
  };

  const handleExportFinancialPDF = async () => {
    if (isGeneratingPDF) return;
    setIsGeneratingPDF(true);
    try {
      const result = await exportFinancialReportPDF(store);
      if (result.method !== 'cancelled') {
        appToast(
          result.method === 'shared'
            ? 'Relatório financeiro pronto para salvar ou compartilhar!'
            : 'Relatório financeiro exportado em PDF com sucesso!',
          'success'
        );
      }
    } catch (err) {
      console.error('Erro ao gerar PDF financeiro:', err);
      appToast('Ocorreu um erro ao gerar o relatório em PDF.', 'error');
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  const formatRelativeActivity = (lastWorkoutTime?: string, lastWorkoutDate?: string) => {
    if (!lastWorkoutTime && !lastWorkoutDate) {
      return {
        text: 'Sem atividade registrada',
        category: 'inactive' as const,
        toneClass: 'text-[#ab9a86]',
        dotClass: 'bg-[#ab9a86]',
      };
    }

    const timestamp = lastWorkoutTime
      ? new Date(lastWorkoutTime).getTime()
      : new Date((lastWorkoutDate || '') + 'T12:00:00').getTime();
    if (!Number.isFinite(timestamp)) {
      return {
        text: 'Sem atividade registrada',
        category: 'inactive' as const,
        toneClass: 'text-[#ab9a86]',
        dotClass: 'bg-[#ab9a86]',
      };
    }
    const diffMs = Date.now() - timestamp;
    const diffMinutes = Math.floor(diffMs / (60 * 1000));
    const diffHours = Math.floor(diffMs / (3600 * 1000));
    const diffDays = Math.floor(diffMs / 864e5);

    if (diffMinutes < 60) {
      const mins = Math.max(1, diffMinutes);
      return {
        text: `Último treino há ${mins} min`,
        category: 'today' as const,
        toneClass: 'text-emerald-400',
        dotClass: 'bg-emerald-400',
      };
    }

    if (diffHours < 24) {
      return {
        text: `Último treino há ${diffHours}h`,
        category: 'today' as const,
        toneClass: 'text-emerald-400',
        dotClass: 'bg-emerald-400',
      };
    }

    if (diffDays === 1) {
      return {
        text: 'Último treino ontem',
        category: 'recent' as const,
        toneClass: 'text-amber-300',
        dotClass: 'bg-amber-400',
      };
    }

    if (diffDays <= 3) {
      return {
        text: `Último treino há ${diffDays}d`,
        category: 'recent' as const,
        toneClass: 'text-amber-300',
        dotClass: 'bg-amber-400',
      };
    }

    return {
      text: `Sem atividade há ${diffDays}d`,
      category: 'inactive' as const,
      toneClass: 'text-[#f87171]',
      dotClass: 'bg-[#c0261c]',
    };
  };

  const recentActivityCounts = students.reduce(
    (acc, s) => {
      const act = formatRelativeActivity(s.lastWorkoutTime, s.lastWorkoutDate);
      if (act.category === 'today') acc.activeToday++;
      if (act.category === 'inactive') acc.inactiveOver3Days++;
      return acc;
    },
    { activeToday: 0, inactiveOver3Days: 0 }
  );

  // Inactive students (>= 3 days)
  const todayIso = iso(new Date());
  const inactiveStudents = students.filter((s) => {
    let lastDate: Date;
    if (s.lastWorkoutDate) {
      lastDate = new Date(s.lastWorkoutDate + 'T12:00:00');
    } else if (s.logs && s.logs.some((l) => l.kind !== 'diario' && l.l !== 'Diário de Bordo' && l.k > 0)) {
      const sorted = s.logs
        .filter((l) => l.kind !== 'diario' && l.l !== 'Diário de Bordo' && l.k > 0)
        .sort((a, b) => (a.d > b.d ? -1 : 1));
      lastDate = new Date(sorted[0].d + 'T12:00:00');
    } else {
      lastDate = new Date((s.ps || todayIso) + 'T12:00:00');
    }
    const days = Math.max(0, Math.floor((Date.now() - lastDate.getTime()) / 864e5));
    return days >= 3;
  });

  // Cloud-synced load updates logged by students (supports both accessories & %1RM actual loads)
  const loadUpdates = useMemo(() => collectCloudLoadChanges(students), [students]);

  // Quick team monitoring counters (progression ideas + block fatigue alerts + unread cloud load saves)
  const coachMonitoringHighlights = useMemo(() => {
    const unreadCloudLoads = loadUpdates.filter((u) => !u.seenByCoach).length;
    let totalIdeas = 0;
    let loadIdeas = 0;
    let repIdeas = 0;
    let deloadIdeas = 0;
    let fatigueBlocksCount = 0;
    let criticalBlocksCount = 0;

    students.forEach((s) => {
      const fatigue = analyzeStudentBlockFatigue(s, store.lib || []);
      fatigueBlocksCount += fatigue.alertBlocksCount;
      criticalBlocksCount += fatigue.criticalBlocksCount;

      const ideas = generateProgressionIdeasForStudent(s, store.lib || []);
      totalIdeas += ideas.length;
      ideas.forEach((idea) => {
        if (idea.category === 'increase_load') loadIdeas += 1;
        else if (idea.category === 'increase_reps') repIdeas += 1;
        else if (idea.category === 'deload_reduce') deloadIdeas += 1;
      });
    });

    return {
      unreadCloudLoads,
      totalIdeas,
      loadIdeas,
      repIdeas,
      deloadIdeas,
      fatigueBlocksCount,
      criticalBlocksCount,
    };
  }, [students, store.lib, loadUpdates]);

  // Upcoming competitions
  const upcomingComps: { date: string; studentName: string; compName: string }[] = [];
  students.forEach((s) => {
    (s.comps || []).forEach((c) => {
      if (!c.isMaxTest && c.d >= todayIso) {
        upcomingComps.push({ date: c.d, studentName: s.name, compName: c.n });
      }
    });
  });
  upcomingComps.sort((a, b) => (a.date > b.date ? 1 : -1));

  const publishedDietCount = allStudents.filter((s) => Boolean(s.dietPlan?.published)).length;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Coach Panel Top Tab Switcher (Treinos [Gold] vs Dieta [Emerald]) */}
      <div className="p-1.5 rounded-2xl bg-[#110909] border border-[#3b1b18] grid grid-cols-2 gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={() => setPainelTab('geral')}
          className={`min-h-[46px] px-2.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer ${
            currentPainelTab === 'geral'
              ? 'bg-[#241b0f] text-[#d9ac3c] border border-[#d9ac3c]/70 shadow-sm'
              : 'text-[#ab9a86] hover:text-[#f2e8d2]'
          }`}
        >
          <LayoutDashboard className="w-4 h-4 shrink-0" />
          <span className="truncate">
            <span className="sm:hidden">Treinos</span>
            <span className="hidden sm:inline">Visão Geral & Treinos</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => setPainelTab('dieta')}
          className={`min-h-[46px] px-2.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer ${
            currentPainelTab === 'dieta'
              ? 'bg-[#0e2118] text-[#34d399] border border-[#34d399]/70 shadow-sm'
              : 'text-[#ab9a86] hover:text-[#f2e8d2]'
          }`}
        >
          <Utensils className="w-4 h-4 text-[#34d399] shrink-0" />
          <span className="truncate">
            <span className="sm:hidden">Dieta</span>
            <span className="hidden sm:inline">Prescrição de Dieta</span>
          </span>
          <span
            className={`px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 tabular-nums ${
              publishedDietCount > 0
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                : 'bg-[#1a1010] text-[#ab9a86] border-[#3b1b18]'
            }`}
          >
            {publishedDietCount}/{allStudents.length}
          </span>
        </button>
      </div>

      {currentPainelTab === 'dieta' ? (
        <div className="space-y-4 animate-fade-in">
          <CoachNutritionSection
            store={store}
            onUpdateStore={(nextStore) => onUpdateStore?.(nextStore)}
            initialStudentId={dietFocusStudentId}
          />
        </div>
      ) : (
        <>
      {/* 0a. Pending Registrations & Self-Registration Permission */}
      {pending.length > 0 && (
        <div className="card-viking p-5 border-[#d9ac3c] bg-gradient-to-br from-[#231311] to-[#130a0a]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2 tabular-nums">
              <UserPlus className="w-5 h-5 text-[#d9ac3c]" />
              <span>Novos Alunos · Solicitações de Cadastro ({pending.length})</span>
            </h3>
          </div>
          <div className="space-y-3">
            {pending.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[#211312] border border-[#d9ac3c]/40"
              >
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full border-2 border-[#d9ac3c] bg-[#150c0c] overflow-hidden flex items-center justify-center font-cinzel text-lg font-bold text-[#d9ac3c] flex-none">
                    {p.photo ? (
                      <img src={p.photo} alt={p.name} className="w-full h-full object-cover" />
                    ) : (
                      p.name[0] || '?'
                    )}
                  </div>
                  <div>
                    <strong className="text-[#f2e8d2] text-sm block">{p.name}</strong>
                    <span className="text-xs text-[#ab9a86] block">
                      {p.mod} · @{p.user}
                    </span>
                    {p.createdAt && (
                      <span className="text-[11px] text-[#d9ac3c]/80 block">
                        Solicitado em{' '}
                        {new Date(p.createdAt).toLocaleString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onAcceptPending(p.id)}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#d9ac3c] text-black font-semibold text-xs flex items-center gap-1 hover:brightness-110 cursor-pointer"
                  >
                    <Check className="w-4 h-4" /> Aceitar
                  </button>
                  <button
                    type="button"
                    onClick={() => onRejectPending(p.id)}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#c0261c] text-white font-semibold text-xs flex items-center gap-1 hover:bg-[#a01f17] cursor-pointer"
                  >
                    <X className="w-4 h-4" /> Recusar
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 0. Executive Performance & Business Summary Widgets */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-cinzel text-xl font-bold text-[#d9ac3c]">
              Resumo de Performance & Negócio
            </h2>
            <p className="text-xs text-[#ab9a86]">
              Navegue pelas abas abaixo para acompanhar alunos, agenda de treinos ou relatórios e backups
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {onUpdateStore && (
              <button
                type="button"
                onClick={() => {
                  const nextAllowed = store.allowSelfRegistration === false;
                  const committed = setAllowSelfRegistration(nextAllowed);
                  onUpdateStore(committed);
                  appToast(
                    nextAllowed
                      ? 'Auto-cadastro de novos alunos liberado na tela de login.'
                      : 'Auto-cadastro de novos alunos pausado na tela de login.',
                    'info'
                  );
                }}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl border font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                  store.allowSelfRegistration === false
                    ? 'bg-[#c0261c]/15 border-[#c0261c] text-[#f87171] hover:bg-[#c0261c]/25'
                    : 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/25'
                }`}
                title="Controla se novos alunos podem se cadastrar pela tela de login"
              >
                {store.allowSelfRegistration === false ? (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span>Cadastro: Bloqueado</span>
                  </>
                ) : (
                  <>
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Cadastro: Liberado</span>
                  </>
                )}
              </button>
            )}

            {unpublishedWeeks > 0 && onUpdateStore && (
              <button
                type="button"
                disabled={isReleasingBatch}
                onClick={() => void handleReleaseAllStudentsWeeks()}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/60 text-emerald-300 hover:bg-emerald-500/30 font-bold text-xs flex items-center gap-1.5 shadow-md transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {isReleasingBatch
                    ? 'Entregando...'
                    : `Salvar e Entregar (${unpublishedWeeks})`}
                </span>
              </button>
            )}

            <button
              onClick={() => setIsMonthlyReportModalOpen(true)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#d9ac3c] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center gap-1.5 shadow-md transition-all cursor-pointer whitespace-nowrap"
            >
              <BarChart2 className="w-3.5 h-3.5" />
              <span>Relatório RPE & Cargas</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {/* Widget 1: Alunos Ativos */}
          <div className="card-viking p-4 flex flex-col justify-between gap-3 border-[#d9ac3c]/50">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#ab9a86] block">
                  Alunos Ativos (7d)
                </span>
                <div className="flex items-baseline gap-2 mt-1 tabular-nums">
                  <strong className="font-cinzel text-2xl sm:text-3xl font-bold text-[#f2e8d2]">
                    {activeStudentsList.length}
                  </strong>
                  <span className="text-xs text-[#ab9a86]">/ {students.length} total</span>
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center flex-none">
                <Users className="w-5 h-5 text-emerald-400" />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="w-full h-1.5 rounded-full bg-[#211312] overflow-hidden">
                <div
                  className="h-full bg-emerald-400 rounded-full transition-all duration-500"
                  style={{ width: `${activeRate}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] tabular-nums">
                <span className="text-emerald-400 font-semibold">
                  {recentActivityCounts.activeToday} hoje · {activeRate}% ativos
                </span>
                {inactiveStudents.length > 0 && (
                  <span className="text-[#f87171] font-semibold">
                    {inactiveStudents.length} inativo(s)
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Widget 2: Semanas de Treino Concluídas */}
          <div className="card-viking p-4 flex flex-col justify-between gap-3 border-[#d9ac3c]/50">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#ab9a86] block">
                  Semanas Concluídas
                </span>
                <div className="flex items-baseline gap-2 mt-1 tabular-nums">
                  <strong className="font-cinzel text-2xl sm:text-3xl font-bold text-[#d9ac3c]">
                    {completedWeeks}
                  </strong>
                  <span className="text-xs text-[#ab9a86]">/ {totalWeeks} prescritas</span>
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#d9ac3c]/15 border border-[#d9ac3c]/35 flex items-center justify-center flex-none">
                <CheckCircle2 className="w-5 h-5 text-[#d9ac3c]" />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="w-full h-1.5 rounded-full bg-[#211312] overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#e8c056] to-[#b88a22] rounded-full transition-all duration-500"
                  style={{ width: `${weekCompletionRate}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#ab9a86] tabular-nums">
                <span className="text-[#d9ac3c] font-semibold">
                  {weekCompletionRate}% concluído
                </span>
                <span>
                  {publishedWeeks} liberadas · {totalLogs} logs
                </span>
              </div>
            </div>
          </div>

          {/* Widget 3: Pendências Financeiras */}
          <div
            className={`card-viking p-4 flex flex-col justify-between gap-3 ${
              overdueStudents.length > 0
                ? 'border-[#c0261c]'
                : dueSoonStudents.length > 0
                ? 'border-[#d9ac3c]'
                : 'border-[#3b1b18]'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#ab9a86] block">
                  Pendências Financeiras
                </span>
                <div className="flex items-baseline gap-2 mt-1 tabular-nums">
                  <strong
                    className={`font-cinzel text-2xl sm:text-3xl font-bold ${
                      overdueStudents.length > 0
                        ? 'text-[#f87171]'
                        : dueSoonStudents.length > 0
                        ? 'text-[#d9ac3c]'
                        : 'text-emerald-400'
                    }`}
                  >
                    {pendingFinancialCount}
                  </strong>
                  <span className="text-xs text-[#ab9a86]">
                    {pendingFinancialCount === 1 ? 'pendência' : 'pendências'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={onNavigateToFinancial}
                className={`w-10 h-10 rounded-xl border flex items-center justify-center flex-none cursor-pointer transition-colors ${
                  overdueStudents.length > 0
                    ? 'bg-[#c0261c]/20 border-[#c0261c] text-[#f87171] hover:bg-[#c0261c] hover:text-white'
                    : 'bg-[#211312] border-[#3b1b18] text-[#d9ac3c] hover:border-[#d9ac3c]'
                }`}
                title="Abrir painel Financeiro"
              >
                <AlertTriangle className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] tabular-nums">
                <span
                  className={`font-semibold ${
                    overdueStudents.length > 0 ? 'text-[#f87171]' : 'text-[#ab9a86]'
                  }`}
                >
                  {overdueStudents.length} atraso(s) · {dueSoonStudents.length} vence(m) logo
                </span>
                <strong className="text-[#f2e8d2]">{formatBRL(pendingFinancialAmount)}</strong>
              </div>
              <button
                type="button"
                onClick={onNavigateToFinancial}
                className="w-full py-1 px-2 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#d9ac3c] flex items-center justify-center gap-1 cursor-pointer transition-colors"
              >
                <span>Gerenciar Financeiro</span>
                <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Widget 4: Receita Mensal & Metas */}
          <div className="card-viking p-4 flex flex-col justify-between gap-3 border-[#d9ac3c]/50">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#ab9a86] block">
                  Receita em Dia & Metas
                </span>
                <strong className="font-cinzel text-xl sm:text-2xl font-bold text-[#6fa8bf] block mt-1 truncate tabular-nums">
                  {formatBRL(totalOkRev)}
                </strong>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#6fa8bf]/15 border border-[#6fa8bf]/35 flex items-center justify-center flex-none">
                <DollarSign className="w-5 h-5 text-[#6fa8bf]" />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="w-full h-1.5 rounded-full bg-[#211312] overflow-hidden">
                <div
                  className="h-full bg-[#6fa8bf] rounded-full transition-all duration-500"
                  style={{ width: `${onTimeRate}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#ab9a86] tabular-nums">
                <span className="text-[#6fa8bf] font-semibold">
                  {onTimeRate}% adimplência ({formatBRL(totalExpectedRev)})
                </span>
                <span>
                  {activeGoalsCount} metas · {completedGoalsCount} ✓
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 0b. Consolidated Pending Tasks Widget (Anamnese, Financeiro & Novos Treinos Enviados) */}
      <CoachPendingTasksWidget
        store={store}
        students={students}
        onUpdateStore={onUpdateStore}
        onSelectStudent={onSelectStudent}
        onOpenWorkoutSheet={onOpenWorkoutSheet}
        onNavigateToFinancial={onNavigateToFinancial}
      />

      {/* 0c. Recharts Bar Chart: Evolução Semanal de Volume por Aluno */}
      <StudentWeeklyVolumeBarChart
        store={filteredStore}
        students={students}
        onSelectStudent={onSelectStudent}
      />

      {/* 0d. Calibrated Athlete Triage & Scoring (Gemini Decision 1) */}
      <CoachDecisionTriageWidget
        students={students}
        onSelectStudent={onSelectStudent}
        onNavigateToFinancial={onNavigateToFinancial}
        onOpenStudentDiet={(studentId) => {
          setDietFocusStudentId(studentId);
          setPainelTab('dieta');
        }}
      />

      {/* 0e. Quick Coach Monitoring Highlight: Cloud Loads, Progression Ideas & Block Fatigue Alerts */}
      {(coachMonitoringHighlights.unreadCloudLoads > 0 ||
        coachMonitoringHighlights.totalIdeas > 0 ||
        coachMonitoringHighlights.fatigueBlocksCount > 0) && (
        <section className="card-viking p-3.5 sm:p-4 border-[#d9ac3c]/50 bg-gradient-to-r from-[#21130d] via-[#170c0c] to-[#130a0a] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#d9ac3c] shrink-0" />
              <strong className="font-cinzel text-sm sm:text-base font-bold text-[#d9ac3c]">
                Radar de Progressão, Cargas na Nuvem &amp; Fadiga nos Blocos
              </strong>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
              {coachMonitoringHighlights.unreadCloudLoads > 0 && (
                <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/45 text-emerald-300 font-bold inline-flex items-center gap-1">
                  <CloudCheck className="w-3.5 h-3.5" />
                  <span>
                    {coachMonitoringHighlights.unreadCloudLoads} carga(s) salva(s) na nuvem
                  </span>
                </span>
              )}
              {coachMonitoringHighlights.totalIdeas > 0 && (
                <span className="px-2 py-0.5 rounded-lg bg-[#d9ac3c]/15 border border-[#d9ac3c]/45 text-[#e8c056] font-bold">
                  {coachMonitoringHighlights.totalIdeas} ideia(s) de progressão (
                  {coachMonitoringHighlights.loadIdeas} carga · {coachMonitoringHighlights.repIdeas}{' '}
                  reps · {coachMonitoringHighlights.deloadIdeas} deload)
                </span>
              )}
              {coachMonitoringHighlights.fatigueBlocksCount > 0 && (
                <span
                  className={`px-2 py-0.5 rounded-lg border font-bold inline-flex items-center gap-1 ${
                    coachMonitoringHighlights.criticalBlocksCount > 0
                      ? 'bg-[#c0261c]/20 border-[#c0261c]/70 text-red-200'
                      : 'bg-amber-500/15 border-amber-500/50 text-amber-200'
                  }`}
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>
                    {coachMonitoringHighlights.fatigueBlocksCount} bloco(s) em alerta de fadiga
                  </span>
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setPainelSubTab('agenda');
              window.setTimeout(() => {
                document
                  .getElementById('coach-progression-monitor-anchor')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }, 80);
            }}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs flex items-center justify-center gap-1.5 hover:brightness-110 cursor-pointer shrink-0 shadow-md"
          >
            <TrendingUp className="w-4 h-4" />
            <span>Abrir Monitor de Progressão</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </section>
      )}

      {/* Sub-Tabs Navigation Bar (Alunos [Gold] | Agenda [Sky] | Análises [Purple]) */}
      <div className="p-1.5 rounded-2xl bg-[#110909] border border-[#3b1b18] grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => setPainelSubTab('alunos')}
          className={`min-h-[48px] px-1.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition-all cursor-pointer ${
            painelSubTab === 'alunos'
              ? 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] shadow-md'
              : 'bg-[#170c0b] text-[#ab9a86] border border-[#3b1b18]/80 hover:text-[#f2e8d2]'
          }`}
        >
          <Users className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            <span className="sm:hidden">Alunos ({students.length})</span>
            <span className="hidden sm:inline">Clã & Alunos</span>
          </span>
          <span
            className={`hidden sm:inline-block px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums shrink-0 ${
              painelSubTab === 'alunos'
                ? 'bg-black/20 text-black'
                : 'bg-[#211312] text-[#d9ac3c]'
            }`}
          >
            {students.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setPainelSubTab('agenda')}
          className={`min-h-[48px] px-1.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition-all cursor-pointer ${
            painelSubTab === 'agenda'
              ? 'bg-[#0e1e2b] text-[#38bdf8] border border-[#38bdf8]/70 shadow-md'
              : 'bg-[#170c0b] text-[#ab9a86] border border-[#3b1b18]/80 hover:text-[#f2e8d2]'
          }`}
        >
          <Calendar className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            <span className="sm:hidden">Agenda</span>
            <span className="hidden sm:inline">Agenda & Metas</span>
          </span>
          {(coachMonitoringHighlights.unreadCloudLoads > 0 ||
            coachMonitoringHighlights.criticalBlocksCount > 0) && (
            <span
              className={`hidden sm:inline-block px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums shrink-0 ${
                painelSubTab === 'agenda'
                  ? 'bg-[#38bdf8]/25 text-[#38bdf8]'
                  : 'bg-emerald-500/20 text-emerald-300'
              }`}
            >
              {coachMonitoringHighlights.unreadCloudLoads +
                coachMonitoringHighlights.criticalBlocksCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setPainelSubTab('gestao')}
          className={`min-h-[48px] px-1.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition-all cursor-pointer ${
            painelSubTab === 'gestao'
              ? 'bg-[#1d1329] text-[#c084fc] border border-[#a855f7]/70 shadow-md'
              : 'bg-[#170c0b] text-[#ab9a86] border border-[#3b1b18]/80 hover:text-[#f2e8d2]'
          }`}
        >
          <BarChart2 className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            <span className="sm:hidden">Análises</span>
            <span className="hidden sm:inline">Análises & Backups</span>
          </span>
          {(overdueStudents.length > 0 || inactiveStudents.length > 0) && (
            <span
              className={`hidden sm:inline-block px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums shrink-0 ${
                painelSubTab === 'gestao'
                  ? 'bg-[#a855f7]/30 text-[#f3e8ff]'
                  : 'bg-[#c0261c]/30 text-[#f87171]'
              }`}
            >
              {overdueStudents.length + inactiveStudents.length}
            </span>
          )}
        </button>
      </div>

      {/* Sub-Tab 1 Window: Clã, Filtros, Feedbacks & Atividade */}
      {painelSubTab === 'alunos' && (
        <div className="space-y-5 animate-fade-in">
          {/* Seletor de Filtros do Painel (Modalidade da Equipe, Divisão, Busca & Pagamento) */}
          <div className="card-viking p-4 sm:p-5 border-[#3b1b18] space-y-4">
            {/* Top Bar: Title, Count & Reset */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-[#3b1b18]/70">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-[#d9ac3c]/15 border border-[#d9ac3c]/40 flex items-center justify-center text-[#d9ac3c] shrink-0">
                  <Filter className="w-4 h-4" />
                </span>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-cinzel text-sm sm:text-base font-bold text-[#d9ac3c]">
                      Filtros da Equipe
                    </h3>
                    <span className="px-2 py-0.5 rounded-md bg-[#211312] border border-[#3b1b18] text-[11px] font-bold text-[#f2e8d2] tabular-nums">
                      {students.length} de {allStudents.length} atleta(s)
                    </span>
                  </div>
                  <p className="text-[11px] text-[#ab9a86]">
                    Organize o clã por modalidade (Powerlifting, Fisiculturismo, LPO, etc.), divisão de treino ou pagamento
                  </p>
                </div>
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleClearAllFilters}
                  className="min-h-[34px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#d9ac3c] flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Limpar todos os filtros</span>
                </button>
              )}
            </div>

            {/* Row 1: Modality Filter (Interactive Chips + Mobile Select) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#f2e8d2] flex items-center gap-1.5">
                  <span>Modalidade de Treino:</span>
                  {modalityFilter !== 'all' && (
                    <span className="text-[11px] font-semibold text-[#d9ac3c]">
                      ({MODALITY_CONFIG[modalityFilter]?.label || modalityFilter})
                    </span>
                  )}
                </span>
                {/* Mobile Dropdown fallback for quick switching on small screens */}
                <div className="sm:hidden">
                  <select
                    value={modalityFilter}
                    onChange={(e) => {
                      setModalityFilter(e.target.value);
                      if (e.target.value !== 'Powerlifting') setDivisionFilter('all');
                    }}
                    className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#160d0d] border border-[#3b1b18] text-xs text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                  >
                    <option value="all">Todas ({allStudents.length})</option>
                    {modalityOptions.map((mod) => (
                      <option key={mod} value={mod}>
                        {MODALITY_CONFIG[mod]?.label || mod} ({modalityCounts[mod] || 0})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Scrollable / Wrap Chip Bar (desktop/tablet — mobile uses dropdown above) */}
              <div className="hidden sm:flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setModalityFilter('all');
                    setDivisionFilter('all');
                  }}
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                    modalityFilter === 'all'
                      ? 'bg-[#d9ac3c] border-[#d9ac3c] text-black shadow-md'
                      : 'bg-[#180e0e] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#d9ac3c]/50'
                  }`}
                >
                  <span>Todas</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums ${
                      modalityFilter === 'all'
                        ? 'bg-black/20 text-black'
                        : 'bg-[#241312] text-[#d9ac3c]'
                    }`}
                  >
                    {allStudents.length}
                  </span>
                </button>

                {modalityOptions.map((mod) => {
                  const cfg = MODALITY_CONFIG[mod];
                  const count = modalityCounts[mod] || 0;
                  const isSelected = modalityFilter === mod;
                  return (
                    <button
                      key={mod}
                      type="button"
                      onClick={() => {
                        setModalityFilter(mod);
                        if (mod !== 'Powerlifting') setDivisionFilter('all');
                      }}
                      className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                        isSelected
                          ? 'bg-[#d9ac3c] border-[#d9ac3c] text-black shadow-md'
                          : 'bg-[#180e0e] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#d9ac3c]/50'
                      }`}
                    >
                      {cfg?.iconName && <span className="text-xs">{cfg.iconName}</span>}
                      <span>{cfg?.label || mod}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums ${
                          isSelected
                            ? 'bg-black/20 text-black'
                            : count > 0
                            ? 'bg-[#241312] text-[#d9ac3c]'
                            : 'bg-[#211312] text-[#6b584c]'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional Sub-Row: Powerlifting Equipment Division Filter */}
            {modalityFilter === 'Powerlifting' && (
              <div className="p-3 rounded-xl bg-[#1b100f] border border-[#d9ac3c]/35 space-y-1.5 animate-fade-in">
                <span className="text-[11px] font-bold text-[#d9ac3c] block">
                  ⚡ Divisão / Equipamento Powerlifting:
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDivisionFilter('all')}
                    className={`min-h-[30px] px-2.5 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer tabular-nums ${
                      divisionFilter === 'all'
                        ? 'bg-[#d9ac3c] border-[#d9ac3c] text-black'
                        : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                    }`}
                  >
                    Todas ({powerliftingDivisionCounts.all})
                  </button>
                  {POWERLIFTING_DIVISIONS.map((div) => {
                    const count = powerliftingDivisionCounts[div.id as keyof typeof powerliftingDivisionCounts] || 0;
                    return (
                      <button
                        key={div.id}
                        type="button"
                        onClick={() => setDivisionFilter(div.id as PowerliftingDivision)}
                        className={`min-h-[30px] px-2.5 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer tabular-nums ${
                          divisionFilter === div.id
                            ? 'bg-[#d9ac3c] border-[#d9ac3c] text-black'
                            : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                        }`}
                      >
                        {div.shortLabel} ({count})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Row 2: Search Input + Payment Status Filter */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center pt-1 border-t border-[#3b1b18]/60">
              {/* Search warrior input */}
              <div className="lg:col-span-5 relative">
                <Search className="w-4 h-4 text-[#ab9a86] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar guerreiro por nome ou usuário..."
                  className="w-full min-h-[38px] pl-9 pr-8 py-1.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs text-[#f2e8d2] placeholder:text-[#ab9a86]/60 focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
                    aria-label="Limpar busca"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Payment Status Buttons */}
              <div className="lg:col-span-7 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-[#ab9a86] mr-1">
                  Mensalidade:
                </span>
                {(
                  [
                    { id: 'all', label: `Todos (${paymentCounts.all})` },
                    { id: 'ok', label: `Em dia (${paymentCounts.ok})` },
                    { id: 'atr', label: `Atrasado (${paymentCounts.atr})` },
                    { id: 'ven', label: `Vence logo (${paymentCounts.ven})` },
                    ...(paymentCounts.sem > 0
                      ? [{ id: 'sem' as const, label: `Sem venc. (${paymentCounts.sem})` }]
                      : []),
                  ] satisfies { id: 'all' | 'ok' | 'atr' | 'ven' | 'sem'; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPaymentFilter(opt.id)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-xl text-xs font-bold border transition-all cursor-pointer tabular-nums ${
                      paymentFilter === opt.id
                        ? opt.id === 'atr'
                          ? 'bg-[#c0261c] border-[#c0261c] text-white shadow'
                          : opt.id === 'ok'
                          ? 'bg-emerald-500 border-emerald-400 text-[#071810] shadow'
                          : 'bg-[#d9ac3c] border-[#d9ac3c] text-[#17130a] shadow'
                        : 'bg-[#160d0d] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#d9ac3c]/50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Active Filters Tag Badges */}
            {hasActiveFilters && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
                <span className="text-[11px] text-[#ab9a86] font-medium mr-1">Filtros ativos:</span>
                {modalityFilter !== 'all' && (
                  <span className="px-2.5 py-0.5 rounded-lg bg-[#d9ac3c]/15 border border-[#d9ac3c]/50 text-[#d9ac3c] font-semibold flex items-center gap-1">
                    Modalidade: {MODALITY_CONFIG[modalityFilter]?.label || modalityFilter}
                    <button
                      type="button"
                      onClick={() => {
                        setModalityFilter('all');
                        setDivisionFilter('all');
                      }}
                      className="hover:text-white cursor-pointer ml-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
                {divisionFilter !== 'all' && (
                  <span className="px-2.5 py-0.5 rounded-lg bg-[#d9ac3c]/15 border border-[#d9ac3c]/50 text-[#d9ac3c] font-semibold flex items-center gap-1">
                    Divisão: {getDivisionMeta(divisionFilter).shortLabel}
                    <button
                      type="button"
                      onClick={() => setDivisionFilter('all')}
                      className="hover:text-white cursor-pointer ml-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
                {paymentFilter !== 'all' && (
                  <span className="px-2.5 py-0.5 rounded-lg bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold flex items-center gap-1">
                    Pagamento:{' '}
                    {paymentFilter === 'ok'
                      ? 'Em dia'
                      : paymentFilter === 'atr'
                      ? 'Atrasado'
                      : paymentFilter === 'ven'
                      ? 'Vence logo'
                      : 'Sem vencimento'}
                    <button
                      type="button"
                      onClick={() => setPaymentFilter('all')}
                      className="hover:text-white cursor-pointer ml-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
                {searchQuery && (
                  <span className="px-2.5 py-0.5 rounded-lg bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold flex items-center gap-1">
                    Busca: "{searchQuery}"
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="hover:text-white cursor-pointer ml-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
              </div>
            )}
          </div>

          <FiveDayInactivityAlertSection
            students={students}
            teamName={store.name}
            onOpenWorkout={(studentId) => onSelectStudent(studentId, 'per')}
            onOpenDiet={(studentId) => {
              setDietFocusStudentId(studentId);
              setPainelTab('dieta');
            }}
          />

          {/* Clan Warriors Directory */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-cinzel text-lg sm:text-xl font-bold text-[#d9ac3c]">
                {modalityFilter === 'all'
                  ? 'Seu Clã'
                  : `Seu Clã · ${MODALITY_CONFIG[modalityFilter]?.label || modalityFilter}`}
              </h2>
              <span className="text-xs text-[#ab9a86] tabular-nums">
                {students.length} Guerreiros Cadastrados
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {students.length === 0 ? (
                <div className="sm:col-span-2 lg:col-span-3 card-viking p-6 text-center space-y-2.5">
                  <p className="text-sm font-semibold text-[#f2e8d2]">
                    Nenhum aluno encontrado para os filtros selecionados
                    {modalityFilter !== 'all'
                      ? ` na modalidade "${MODALITY_CONFIG[modalityFilter]?.label || modalityFilter}"`
                      : ''}
                    {searchQuery ? ` com a busca "${searchQuery}"` : ''}.
                  </p>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={handleClearAllFilters}
                      className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#d9ac3c] text-black text-xs font-bold cursor-pointer hover:brightness-110 shadow"
                    >
                      Limpar filtros e ver todos os {allStudents.length} guerreiros
                    </button>
                  )}
                </div>
              ) : (
              students.map((s) => {
                const totalRm = LIFTS.reduce((acc, L) => acc + (s.rm[L] || 0), 0);
                const activeCount = (s.goals || []).filter((g) => g.status === 'em_andamento').length;
                const paySt = getPaymentStatus(s);
                const modCfg = MODALITY_CONFIG[s.mod];

                return (
                  <div key={s.id} className="card-viking p-4 sm:p-5 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-3.5">
                        <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full border-2 border-[#d9ac3c] bg-[#211312] overflow-hidden flex items-center justify-center font-cinzel text-lg sm:text-xl font-bold text-[#d9ac3c] flex-none">
                          {s.photo ? (
                            <img src={s.photo} alt={s.name} className="w-full h-full object-cover" />
                          ) : (
                            s.name[0] || '?'
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="font-cinzel text-base font-bold text-[#f2e8d2] leading-tight truncate">
                            {s.name}
                          </h3>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-bold border flex items-center gap-1 ${
                                modCfg?.badgeCls || 'bg-[#211312] text-[#d9ac3c] border-[#3b1b18]'
                              }`}
                            >
                              {modCfg?.iconName && <span>{modCfg.iconName}</span>}
                              <span>{modCfg?.shortLabel || s.mod}</span>
                              {s.mod === 'Powerlifting' && s.division && (
                                <span className="opacity-80 font-normal">
                                  · {getDivisionMeta(s.division).shortLabel}
                                </span>
                              )}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                paySt.k === 'atr'
                                  ? 'bg-[#c0261c]/15 border-[#c0261c]/50 text-[#f87171]'
                                  : paySt.k === 'ven'
                                  ? 'bg-[#d9ac3c]/15 border-[#d9ac3c]/50 text-[#d9ac3c]'
                                  : paySt.k === 'ok'
                                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                  : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86]'
                              }`}
                            >
                              {paySt.t}
                            </span>
                          </div>
                          <div className="text-xs text-[#d9ac3c] font-semibold mt-1 tabular-nums">
                            Total 1RM: {totalRm} kg
                          </div>
                        </div>
                      </div>

                      <button
                        onClick={() => {
                          setGoalStudentFilter(s.id);
                          setPainelSubTab('agenda');
                          setTimeout(() => {
                            document
                              .getElementById('clan-goals-section')
                              ?.scrollIntoView({ behavior: 'smooth' });
                          }, 80);
                        }}
                        className="mt-3 w-full p-2.5 rounded-lg bg-[#190e0e] border border-[#3b1b18] hover:border-[#d9ac3c] text-left transition-all group cursor-pointer"
                      >
                        <div className="flex items-center justify-between text-xs tabular-nums">
                          <span className="text-[#f2e8d2] flex items-center gap-1.5 font-semibold group-hover:text-[#d9ac3c]">
                            <Target className="w-3.5 h-3.5 text-[#d9ac3c]" />
                            <span>
                              {activeCount} {activeCount === 1 ? 'Meta Ativa' : 'Metas Ativas'}
                            </span>
                          </span>
                          <span className="text-[10px] text-[#ab9a86] group-hover:text-[#f2e8d2] flex items-center gap-1">
                            Ver metas <ArrowUpRight className="w-3 h-3" />
                          </span>
                        </div>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 mt-3.5 pt-3.5 border-t border-[#3b1b18]">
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
                            if (e.target.files?.[0]) onUpdatePhoto(s.id, e.target.files[0]);
                            e.target.value = '';
                          }}
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() => onEditStudent(s)}
                        className="min-w-[36px] min-h-[36px] p-1.5 rounded-lg border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] cursor-pointer flex items-center justify-center"
                        title="Editar aluno"
                        aria-label={`Editar aluno ${s.name}`}
                      >
                        <Edit className="w-4 h-4 text-[#d9ac3c]" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteStudent(s.id)}
                        className="ml-auto min-w-[36px] min-h-[36px] p-1.5 rounded-lg border border-[#c0261c]/40 text-[#c0261c] hover:bg-[#c0261c] hover:text-white cursor-pointer flex items-center justify-center transition-colors"
                        title="Excluir aluno"
                        aria-label={`Excluir aluno ${s.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
              )}
            </div>
          </div>

          <StudentInviteTableSection
            store={store}
            onUpdateStore={onUpdateStore}
          />

          {/* Unread Student Feedbacks Inbox */}
          {unreadFeedbacks.length > 0 && (
            <div className="card-viking p-5 border-[#d9ac3c]/80 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2 tabular-nums">
                  <MessageSquare className="w-5 h-5" />
                  <span>Feedbacks dos Alunos ({unreadFeedbacks.length})</span>
                </h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {unreadFeedbacks.slice(0, 8).map((fb, idx) => (
                  <div
                    key={`${fb.student.id}-${fb.weekIndex}-${fb.exIndex}-${idx}`}
                    className="p-3.5 rounded-xl bg-[#211312] border border-[#3b1b18] space-y-2 flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <strong className="text-sm text-[#f2e8d2]">{fb.student.name}</strong>
                        <span className="text-[#ab9a86] tabular-nums">
                          S{fb.weekIndex + 1} · Treino {fb.tab} · {fb.exName} ·{' '}
                          {formatDateBR(fb.date)}
                        </span>
                      </div>
                      <p className="text-xs text-[#efe6d2] leading-relaxed bg-[#150c0c] p-2.5 rounded-lg border border-[#3b1b18]/80">
                        "{fb.text}"
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenWorkoutSheet) {
                            onOpenWorkoutSheet(fb.student.id, fb.weekIndex, fb.tab);
                          } else {
                            onSelectStudent(fb.student.id, 'per');
                          }
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-[#d9ac3c] text-black font-bold text-xs hover:brightness-110 cursor-pointer whitespace-nowrap"
                      >
                        Abrir e responder
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleMarkFeedbackRead(fb.student.id, fb.weekIndex, fb.exIndex)
                        }
                        className="px-3.5 py-1.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#d9ac3c] font-semibold text-xs cursor-pointer whitespace-nowrap"
                      >
                        Marcar lido
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recent Activity & Engagement */}
          <div className="card-viking p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c]">
                  <Clock className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="font-cinzel text-base md:text-lg font-bold text-[#f2e8d2]">
                    Atividade Recente & Engajamento
                  </h3>
                  <p className="text-xs text-[#ab9a86] tabular-nums">
                    {students.length} atletas · {recentActivityCounts.activeToday} ativo(s) hoje ·{' '}
                    {recentActivityCounts.inactiveOver3Days} inativo(s)
                  </p>
                </div>
              </div>
            </div>

            {students.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#170e0e] border border-[#3b1b18] text-center text-xs text-[#ab9a86]">
                Nenhum atleta corresponde aos filtros selecionados.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {students.map((s) => {
                  const act = formatRelativeActivity(s.lastWorkoutTime, s.lastWorkoutDate);
                  const lastDel = s.lastWorkoutDelivery;
                  const hasDrafts = (s.weeks || []).some((w) => !w.pub);
                  const deliveryBadge = lastDel?.studentSeenAt
                    ? { text: 'Visualizado ✓', cls: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10' }
                    : lastDel?.studentReceivedAt
                    ? { text: 'Recebido ✓', cls: 'text-sky-300 border-sky-500/40 bg-sky-500/10' }
                    : lastDel?.cloudConfirmedAt
                    ? { text: 'Entregue ✓', cls: 'text-[#d9ac3c] border-[#d9ac3c]/40 bg-[#d9ac3c]/10' }
                    : hasDrafts
                    ? { text: 'Rascunho', cls: 'text-amber-300 border-amber-500/40 bg-amber-500/10' }
                    : null;
                  return (
                    <div
                      key={s.id}
                      className="p-3 rounded-xl bg-[#170e0e] border border-[#3b1b18] flex items-center justify-between gap-3 hover:border-[#d9ac3c]/50 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative flex-none">
                          <div className="w-10 h-10 rounded-full border border-[#d9ac3c] bg-[#140b0b] overflow-hidden flex items-center justify-center font-cinzel text-sm font-bold text-[#d9ac3c]">
                            {s.photo ? (
                              <img src={s.photo} alt={s.name} className="w-full h-full object-cover" />
                            ) : (
                              s.name[0] || '?'
                            )}
                          </div>
                          <span
                            className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-[#170e0e] ${act.dotClass}`}
                          />
                        </div>
                        <div className="min-w-0">
                          <strong className="text-xs font-bold text-[#f2e8d2] block truncate">
                            {s.name}
                          </strong>
                          <span className={`text-[11px] font-semibold block truncate ${act.toneClass}`}>
                            {act.text}
                          </span>
                          {deliveryBadge && (
                            <span
                              className={`inline-block mt-0.5 px-1.5 py-0.2 rounded border text-[9px] font-bold ${deliveryBadge.cls}`}
                            >
                              {deliveryBadge.text}
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        onClick={() => onSelectStudent(s.id, 'per')}
                        className="px-2.5 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#f2e8d2] hover:text-[#d9ac3c] transition-colors cursor-pointer flex-none"
                      >
                        Treino
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sub-Tab 2 Window: Agenda, Metas & Progressões */}
      {painelSubTab === 'agenda' && (
        <div className="space-y-5 animate-fade-in">
          <TrainingCalendar
            students={students}
            store={filteredStore}
            onUpdateStore={onUpdateStore}
            onOpenWorkout={(studentId, weekIndex, tab) => {
              if (onOpenWorkoutSheet) {
                onOpenWorkoutSheet(studentId, weekIndex, tab);
              } else {
                onSelectStudent(studentId, 'per');
              }
            }}
            onOpenStudentView={(studentId, view) => onSelectStudent(studentId, view)}
          />

          <GoalsSection
            store={filteredStore}
            studentFilter={effectiveGoalStudentFilter}
            onChangeStudentFilter={setGoalStudentFilter}
            onUpdateStore={onUpdateStore}
            onOpenMonthlyReport={() => setIsMonthlyReportModalOpen(true)}
          />

          <div id="coach-progression-monitor-anchor">
            <ProgressionTrackerSection
              store={filteredStore}
              onUpdateStore={(nextStore) => onUpdateStore?.(nextStore)}
              onOpenStudentWorkout={(studentId, weekIndex, tab) => {
                if (onOpenWorkoutSheet && weekIndex !== undefined && tab) {
                  onOpenWorkoutSheet(studentId, weekIndex, tab);
                } else {
                  onSelectStudent(studentId, 'per');
                }
              }}
            />
          </div>

          <CoachMacroGoalsSection
            store={filteredStore}
            onUpdateStore={onUpdateStore}
            onOpenDietPrescription={() => setPainelTab('dieta')}
          />

          {(loadUpdates.length > 0 || upcomingComps.length > 0) && (
            <div
              className={`grid grid-cols-1 ${
                loadUpdates.length > 0 && upcomingComps.length > 0 ? 'lg:grid-cols-2' : ''
              } gap-4`}
            >
              {loadUpdates.length > 0 && (
                <div className="card-viking p-5">
                  <h3 className="font-cinzel text-base font-bold text-[#d9ac3c] mb-3 flex items-center gap-2">
                    <CloudCheck className="w-4 h-4 text-emerald-400" />
                    <span>Cargas Salvas na Nuvem pelos Alunos</span>
                  </h3>
                  <div className="space-y-2">
                    {loadUpdates.slice(0, 6).map((u) => (
                      <button
                        type="button"
                        key={u.id}
                        onClick={() => {
                          if (onOpenWorkoutSheet) {
                            onOpenWorkoutSheet(u.studentId, u.weekIndex, u.tab);
                          } else {
                            onSelectStudent(u.studentId, 'per');
                          }
                        }}
                        className="w-full text-left p-2.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c]/60 text-xs flex items-center justify-between gap-2 tabular-nums transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <strong className="text-[#f2e8d2] block truncate">{u.studentName}</strong>
                          <span className="text-[#ab9a86] block truncate">{u.exerciseName}</span>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[#d9ac3c] font-bold block">
                            {u.previousLoadKg > 0 && u.previousLoadKg !== u.newLoadKg
                              ? `${u.previousLoadKg} → ${u.newLoadKg} kg`
                              : `${u.newLoadKg} kg`}
                          </span>
                          <span className="text-[10px] text-[#ab9a86]">
                            S{u.weekIndex + 1} · {formatDateBR(u.updatedAt.slice(0, 10))}
                            {u.deltaKg !== 0 ? (
                              <strong
                                className={`ml-1 ${
                                  u.deltaKg > 0 ? 'text-emerald-400' : 'text-red-400'
                                }`}
                              >
                                ({u.deltaKg > 0 ? `+${u.deltaKg}` : u.deltaKg} kg)
                              </strong>
                            ) : null}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {upcomingComps.length > 0 && (
                <div className="card-viking p-5">
                  <h3 className="font-cinzel text-base font-bold text-[#d9ac3c] mb-3 flex items-center gap-2">
                    <Trophy className="w-5 h-5 text-[#d9ac3c]" />
                    <span>Próximas Competições do Clã</span>
                  </h3>
                  <div className="space-y-2">
                    {upcomingComps.slice(0, 6).map((c, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between p-2.5 rounded-lg bg-[#211312] border border-[#3b1b18] text-xs tabular-nums"
                      >
                        <div>
                          <strong className="text-[#f2e8d2] block">{c.studentName}</strong>
                          <span className="text-[#ab9a86]">{c.compName}</span>
                        </div>
                        <span className="text-[#d9ac3c] font-semibold">{formatDateBR(c.date)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="card-viking p-4 border-[#d9ac3c]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="p-2.5 rounded-xl bg-[#34d399]/15 text-[#34d399] border border-[#34d399]/40 shrink-0">
                <Utensils className="w-5 h-5" />
              </span>
              <div>
                <strong className="font-cinzel text-sm sm:text-base font-bold text-[#d9ac3c] block">
                  Prescrição de Dieta dos Alunos ({publishedDietCount}/{allStudents.length} postadas)
                </strong>
                <span className="text-xs text-[#ab9a86]">
                  Monte o cardápio semanal e acompanhe os registros na aba exclusiva de Dieta.
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPainelTab('dieta')}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              <Utensils className="w-4 h-4" />
              <span>Abrir Prescrição de Dieta</span>
            </button>
          </div>
        </div>
      )}

      {/* Sub-Tab 3 Window: Análises, Alertas, Financeiro & Backups */}
      {painelSubTab === 'gestao' && (
        <div className="space-y-5 animate-fade-in">
          {/* Quick Export & Backup Box */}
          <div className="card-viking p-4 sm:p-5 border-[#3b1b18] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-cinzel text-base font-bold text-[#d9ac3c]">
                  Central de Relatórios & Backups
                </h3>
                <p className="text-xs text-[#ab9a86]">
                  Exportação financeira em PDF e cópias de segurança dos dados da consultoria
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <button
                onClick={handleExportFinancialPDF}
                disabled={isGeneratingPDF}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-50 transition-all cursor-pointer"
              >
                {isGeneratingPDF ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Gerando PDF...</span>
                  </>
                ) : (
                  <>
                    <FileDown className="w-4 h-4 text-[#d9ac3c]" />
                    <span>Financeiro (PDF)</span>
                  </>
                )}
              </button>

              <button
                onClick={() => {
                  exportBackupJSON(store);
                  void saveServerBackup(store, 'manual').then((result) => {
                    if (result.ok) {
                      setBackupRefreshKey((k) => k + 1);
                    } else {
                      appToast(
                        result.error || 'Não foi possível salvar o backup no servidor.',
                        'error'
                      );
                    }
                  });
                  appToast('Backup estruturado .json exportado com sucesso!', 'success');
                }}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#d9ac3c]" />
                <span>Backup JSON</span>
              </button>

              <label className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#211312] border border-emerald-500/50 hover:bg-emerald-500/20 text-emerald-300 font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer">
                <Upload className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Restaurar Backup</span>
                <input
                  type="file"
                  accept=".json,application/json,text/plain,*/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImportBackup(f);
                    e.target.value = '';
                  }}
                />
              </label>

              <button
                onClick={() => void handleRestoreAutoBackup()}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#211312] border border-blue-500/50 hover:bg-blue-500/20 text-blue-300 font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0" />
                <span>Auto-Backup Seguro</span>
              </button>
            </div>

            <div className="pt-2 border-t border-[#3b1b18]/70 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[#ab9a86]">
                Salve todos os alunos para transferir ao navegador do celular ou organize usuários e senhas.
              </span>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowMobileTransfer(true)}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#121c15] border border-emerald-500/60 text-emerald-200 hover:bg-emerald-500/25 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Smartphone className="w-4 h-4" />
                  <span>Salvar p/ Navegador Celular</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPasswordsDirectory(true)}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>Organizar Senhas dos Alunos</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowSyncDiagnostics(true)}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-black font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
                  title="Logs detalhados de sincronização e diagnóstico de rede"
                >
                  <Clock className="w-4 h-4" />
                  <span>Logs &amp; Diagnóstico de Sync</span>
                </button>
              </div>
            </div>
          </div>

          <BackupHistorySection store={store} refreshKey={backupRefreshKey} />

          {/* Priority Alerts Grid (Overdue + Inactivity) */}
          {(overdueStudents.length > 0 || inactiveStudents.length > 0) && (
            <div
              className={`grid grid-cols-1 ${
                overdueStudents.length > 0 && inactiveStudents.length > 0 ? 'lg:grid-cols-2' : ''
              } gap-4`}
            >
              {overdueStudents.length > 0 && (
                <div className="card-viking p-4 sm:p-5 border-[#c0261c]">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h3 className="font-cinzel text-base font-bold text-[#c0261c] flex items-center gap-2 tabular-nums">
                      <AlertTriangle className="w-5 h-5 shrink-0" />
                      <span>Pagamentos em Atraso ({overdueStudents.length})</span>
                    </h3>
                    <button
                      onClick={onNavigateToFinancial}
                      className="px-3 py-1 rounded-lg bg-[#c0261c] text-white text-xs font-semibold hover:bg-[#a01f17] cursor-pointer whitespace-nowrap"
                    >
                      Ver Financeiro
                    </button>
                  </div>
                  <div className="space-y-2">
                    {overdueStudents.map((s) => (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-[#211312] border border-[#3b1b18] text-xs tabular-nums"
                      >
                        <span className="font-bold text-[#f2e8d2] min-w-0 truncate">{s.name}</span>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="text-[#ab9a86]">{formatBRL(s.pay?.val || 0)}</span>
                          <span className="text-[#c0261c] font-semibold">{getPaymentStatus(s).t}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {inactiveStudents.length > 0 && (
                <div className="card-viking p-4 sm:p-5 border-[#d9ac3c]/60">
                  <h3 className="font-cinzel text-base font-bold text-[#d9ac3c] mb-3 tabular-nums">
                    Alertas de Inatividade · +3 dias ({inactiveStudents.length})
                  </h3>
                  <div className="space-y-2">
                    {inactiveStudents.map((s) => (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <strong className="text-sm font-bold text-[#f2e8d2] block truncate">{s.name}</strong>
                          <span className="text-[#ab9a86] block truncate">{s.mod}</span>
                        </div>
                        <button
                          onClick={() => onSelectStudent(s.id, 'per')}
                          className="px-3 py-1.5 rounded-lg bg-[#d9ac3c] text-black font-bold text-xs hover:brightness-110 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Abrir Treinos
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Clan Overview Quick Stats */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="card-viking p-3.5 text-center">
              <b className="font-cinzel text-xl sm:text-2xl font-bold text-[#d9ac3c] block tabular-nums">
                {students.length}
              </b>
              <span className="text-[11px] text-[#ab9a86] uppercase tracking-wider">Guerreiros</span>
            </div>
            <div className="card-viking p-3.5 text-center">
              <b className="font-cinzel text-xl sm:text-2xl font-bold text-[#d9ac3c] block tabular-nums">
                {totalWeeks}
              </b>
              <span className="text-[11px] text-[#ab9a86] uppercase tracking-wider">
                Semanas Prescritas
              </span>
            </div>
            <div className="card-viking p-3.5 text-center">
              <b className="font-cinzel text-xl sm:text-2xl font-bold text-[#d9ac3c] block tabular-nums">
                {totalLogs}
              </b>
              <span className="text-[11px] text-[#ab9a86] uppercase tracking-wider">
                Registros de Carga
              </span>
            </div>
            <div className="card-viking p-3.5 text-center">
              <b className="font-cinzel text-xl sm:text-2xl font-bold text-[#d9ac3c] block tabular-nums">
                {(store.templates || []).length}
              </b>
              <span className="text-[11px] text-[#ab9a86] uppercase tracking-wider">
                Templates Salvos
              </span>
            </div>
          </div>

          <WeeklyPerformanceSummaryCard
            store={filteredStore}
            onSelectStudent={onSelectStudent}
          />

          <CoachGrowthEngagementDashboard store={filteredStore} />

          <MonthlyFinancialSummary
            store={filteredStore}
            onNavigateToFinancial={onNavigateToFinancial}
          />

          <ResumoPerformance
            store={filteredStore}
            onSelectStudent={onSelectStudent}
          />
        </div>
      )}

        </>
      )}

      {/* Monthly Performance & RPE Evolution Report Modal */}
      <MonthlyPerformanceReportModal
        isOpen={isMonthlyReportModalOpen}
        store={store}
        onClose={() => setIsMonthlyReportModalOpen(false)}
      />

      {/* Organized Student Passwords & Credentials Directory */}
      <StudentPasswordsDirectoryModal
        isOpen={showPasswordsDirectory}
        store={store}
        onClose={() => setShowPasswordsDirectory(false)}
        onUpdateStore={(updated) => {
          if (onUpdateStore) onUpdateStore(updated);
        }}
      />

      {/* Save & Transfer Students to Mobile Browser */}
      <MobileTransferModal
        isOpen={showMobileTransfer}
        store={store}
        onClose={() => setShowMobileTransfer(false)}
        onUpdateStore={(updated) => {
          if (onUpdateStore) onUpdateStore(updated);
        }}
        onBackupCreated={() => setBackupRefreshKey((k) => k + 1)}
      />

      {/* Sync Diagnostics & Network Logs Modal */}
      <SyncDiagnosticsModal
        isOpen={showSyncDiagnostics}
        onClose={() => setShowSyncDiagnostics(false)}
        onRefreshStore={() => {
          if (onUpdateStore) void refreshStoreFromServer(onUpdateStore, { force: true });
        }}
      />
    </div>
  );
};
