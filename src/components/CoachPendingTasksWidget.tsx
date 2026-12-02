import React, { useMemo, useState } from 'react';
import {
  AnamnesisStatus,
  ChatMessage,
  Student,
  TeamStore,
  WorkoutCompletionNotification,
} from '../types';
import {
  PLAN_MONTHS,
  addMonthsToISO,
  formatBRL,
  formatDateBR,
  formatWhatsAppPhoneDigits,
  getPaymentStatus,
  iso,
  uid,
} from '../utils/calc';
import {
  buildStudentAnamnesisUrl,
  generateStudentAccessToken,
  sendChatMessage,
  updateStudentInStore,
} from '../utils/storage';
import { appConfirm, appToast } from './AppDialogHost';
import {
  AlertTriangle,
  ArrowUpRight,
  BellRing,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  DollarSign,
  Dumbbell,
  ExternalLink,
  Loader2,
  MessageSquare,
  Send,
  X,
} from 'lucide-react';

export type PendingTaskCategory = 'all' | 'anamnese' | 'financeiro' | 'treinos';

interface CoachPendingTasksWidgetProps {
  store: TeamStore;
  students: Student[];
  onUpdateStore?: (newStore: TeamStore) => void;
  onSelectStudent: (id: string, view: 'per' | 'evol' | 'perfil') => void;
  onOpenWorkoutSheet?: (studentId: string, weekIndex: number, tab: string) => void;
  onNavigateToFinancial: () => void;
}

type TaskItem =
  | {
      id: string;
      category: 'anamnese';
      priority: number;
      sortDate: string;
      student: Student;
      subtype: 'approve_review' | 'waiting_reply';
      badgeLabel: string;
      subtitle: string;
      alertNote?: string;
    }
  | {
      id: string;
      category: 'financeiro';
      priority: number;
      sortDate: string;
      student: Student;
      statusKey: 'atr' | 'ven';
      badgeLabel: string;
      amount: number;
      dueDate?: string;
      subtitle: string;
    }
  | {
      id: string;
      category: 'treinos';
      priority: number;
      sortDate: string;
      student: Student;
      notification: WorkoutCompletionNotification;
      badgeLabel: string;
      subtitle: string;
    };

const formatDateTimeShort = (isoStr?: string): string => {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return formatDateBR(isoStr.slice(0, 10));
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const CoachPendingTasksWidget: React.FC<CoachPendingTasksWidgetProps> = ({
  store,
  students,
  onUpdateStore,
  onSelectStudent,
  onOpenWorkoutSheet,
  onNavigateToFinancial,
}) => {
  const [activeCategory, setActiveCategory] = useState<PendingTaskCategory>('all');
  const [collapsed, setCollapsed] = useState(false);
  const [showAllTasks, setShowAllTasks] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [quickAnamnesisStudentId, setQuickAnamnesisStudentId] = useState<string>('');

  // Quick Charge Modal state
  const [chargeTarget, setChargeTarget] = useState<{
    student: Student;
    amount: number;
    dueDate?: string;
    isOverdue: boolean;
  } | null>(null);
  const [chargeMessage, setChargeMessage] = useState('');
  const [pinOverdueBanner, setPinOverdueBanner] = useState(true);
  const [isSendingCharge, setIsSendingCharge] = useState(false);

  const { allTasks, counts, eligibleForNewAnamnesis } = useMemo(() => {
    const anamnesisTasks: TaskItem[] = [];
    const financialTasks: TaskItem[] = [];
    const workoutTasks: TaskItem[] = [];
    const withoutAnamnesis: Student[] = [];

    students.forEach((s) => {
      // 1. Anamnesis tasks
      const anam = s.anamnesis;
      const status: AnamnesisStatus = anam?.status || 'nao_enviada';
      if (status === 'concluida' && !anam?.reviewedByCoachAt) {
        const clearance = anam?.data?.medicalClearance;
        const injury = anam?.data?.injuriesOrSurgeries?.trim();
        const alertParts: string[] = [];
        if (clearance === 'acompanhamento') alertParts.push('Com acompanhamento médico');
        else if (clearance === 'nao') alertParts.push('Sem liberação médica');
        if (injury) alertParts.push(`Lesão/Cirurgia: ${injury.slice(0, 50)}${injury.length > 50 ? '…' : ''}`);

        anamnesisTasks.push({
          id: `anam_review_${s.id}`,
          category: 'anamnese',
          priority: 1,
          sortDate: anam?.submittedAt || anam?.updatedAt || '',
          student: s,
          subtype: 'approve_review',
          badgeLabel: 'Anamnese Respondida · Aprovar',
          subtitle: anam?.submittedAt
            ? `Respondida em ${formatDateTimeShort(anam.submittedAt)}`
            : 'Respostas enviadas pelo aluno para validação',
          alertNote: alertParts.length > 0 ? alertParts.join(' · ') : undefined,
        });
      } else if (status === 'enviada' || status === 'agendada') {
        const schedInfo = anam?.scheduledDate
          ? `${formatDateBR(anam.scheduledDate)}${anam.scheduledTime ? ` às ${anam.scheduledTime}` : ''}`
          : '';
        anamnesisTasks.push({
          id: `anam_wait_${s.id}`,
          category: 'anamnese',
          priority: status === 'agendada' ? 3 : 2,
          sortDate: anam?.sentViaChatAt || anam?.linkGeneratedAt || anam?.updatedAt || '',
          student: s,
          subtype: 'waiting_reply',
          badgeLabel: status === 'agendada' ? 'Anamnese Agendada' : 'Anamnese Enviada',
          subtitle:
            status === 'agendada' && schedInfo
              ? `Agendada para ${schedInfo} · aguardando preenchimento`
              : anam?.sentViaChatAt
              ? `Link enviado em ${formatDateTimeShort(anam.sentViaChatAt)} · aguardando aluno`
              : 'Link gerado · aguardando preenchimento do aluno',
        });
      } else if (status === 'nao_enviada') {
        withoutAnamnesis.push(s);
      }

      // 2. Financial pendencies
      const payStat = getPaymentStatus(s);
      if (payStat.k === 'atr' || payStat.k === 'ven') {
        const amount = s.pay?.val || 0;
        const dueDate = s.pay?.due;
        financialTasks.push({
          id: `fin_${s.id}`,
          category: 'financeiro',
          priority: payStat.k === 'atr' ? 1 : 3,
          sortDate: dueDate || '',
          student: s,
          statusKey: payStat.k,
          badgeLabel: payStat.k === 'atr' ? 'Pagamento em Atraso' : payStat.t,
          amount,
          dueDate,
          subtitle: `${s.pay?.plan || 'Mensal'} · ${formatBRL(amount)}${
            dueDate ? ` · Venc. ${formatDateBR(dueDate)}` : ''
          }${s.overdueMessage ? ' · Aviso ativo' : ''}${s.blocked ? ' · Acesso bloqueado' : ''}`,
        });
      }

      // 3. New workouts submitted by students (unread workoutNotifications)
      (s.workoutNotifications || []).forEach((n) => {
        if (!n.readByCoach) {
          workoutTasks.push({
            id: `wrk_${s.id}_${n.id}`,
            category: 'treinos',
            priority: 2,
            sortDate: n.completedAt || '',
            student: s,
            notification: n,
            badgeLabel: `Treino ${n.tab} Enviado`,
            subtitle: `Semana ${n.weekIndex + 1}${n.summary ? ` · ${n.summary}` : ''}${
              n.completedAt ? ` · ${formatDateTimeShort(n.completedAt)}` : ''
            }`,
          });
        }
      });
    });

    const combined = [...anamnesisTasks, ...financialTasks, ...workoutTasks].sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.sortDate < b.sortDate ? 1 : a.sortDate > b.sortDate ? -1 : 0;
    });

    return {
      allTasks: combined,
      counts: {
        all: combined.length,
        anamnese: anamnesisTasks.length,
        financeiro: financialTasks.length,
        treinos: workoutTasks.length,
      },
      eligibleForNewAnamnesis: withoutAnamnesis,
    };
  }, [students]);

  const filteredTasks = useMemo(() => {
    if (activeCategory === 'all') return allTasks;
    return allTasks.filter((t) => t.category === activeCategory);
  }, [allTasks, activeCategory]);

  const visibleTasks = showAllTasks ? filteredTasks : filteredTasks.slice(0, 6);

  // Actions
  const handleApproveAnamnesis = (student: Student) => {
    const nowIso = new Date().toISOString();
    const committed = updateStudentInStore(
      student.id,
      (draft) => {
        const prev = draft.anamnesis || { status: 'concluida' as AnamnesisStatus };
        draft.anamnesis = {
          ...prev,
          status: 'concluida',
          reviewedByCoachAt: nowIso,
          updatedAt: nowIso,
        };
      },
      { immediate: true }
    );
    onUpdateStore?.(committed);
    appToast(`Anamnese de ${student.name} aprovada e marcada como validada!`, 'success');
  };

  const handleSendAnamnesisReminderChat = async (student: Student, taskId: string) => {
    setBusyTaskId(taskId);
    try {
      const nowIso = new Date().toISOString();
      const token = student.anamnesis?.token || generateStudentAccessToken();
      const url = buildStudentAnamnesisUrl(student.id, token);
      const committed = updateStudentInStore(
        student.id,
        (draft) => {
          const prev = draft.anamnesis || { status: 'enviada' as AnamnesisStatus };
          draft.anamnesis = {
            ...prev,
            token,
            status: prev.status === 'concluida' ? 'concluida' : 'enviada',
            linkGeneratedAt: prev.linkGeneratedAt || nowIso,
            sentViaChatAt: nowIso,
            updatedAt: nowIso,
          };
        },
        { immediate: true }
      );
      onUpdateStore?.(committed);

      const firstName = (student.name || 'Atleta').trim().split(/\s+/)[0];
      const msg: ChatMessage = {
        id: 'msg_' + uid(),
        studentId: student.id,
        senderRole: 'c',
        senderName: store.name || 'Treinador',
        text: `Olá ${firstName}! Lembrete rápido para preencher seu Formulário de Anamnese Inicial para seguirmos com seu planejamento:`,
        mediaType: 'link',
        mediaUrl: url.slice(0, 1000),
        mediaName: 'Formulário de Anamnese Inicial',
        exerciseRef: 'Anamnese Inicial',
        createdAt: nowIso,
        readByCoach: true,
        readByStudent: false,
      };
      await sendChatMessage(msg);
      appToast(`Solicitação de anamnese enviada no chat de ${student.name}!`, 'success');
    } catch (err: any) {
      appToast(err?.message || 'Não foi possível enviar o lembrete agora.', 'error');
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleOpenQuickCharge = (student: Student, amount: number, dueDate?: string, isOverdue = true) => {
    const firstName = (student.name || 'Atleta').trim().split(/\s+/)[0];
    const valueTxt = amount > 0 ? ` no valor de ${formatBRL(amount)}` : '';
    const dueTxt = dueDate ? ` com vencimento em ${formatDateBR(dueDate)}` : '';
    const defaultMsg = isOverdue
      ? `Olá ${firstName}! Tudo bem? Identificamos que sua mensalidade${valueTxt}${dueTxt} está pendente. Por favor, realize o acerto e me envie o comprovante para mantermos seus treinos e dieta ativos.`
      : `Olá ${firstName}! Lembrete amigável: sua mensalidade${valueTxt}${dueTxt} vence em breve. Qualquer dúvida, estou à disposição!`;
    setChargeTarget({ student, amount, dueDate, isOverdue });
    setChargeMessage(defaultMsg);
    setPinOverdueBanner(true);
  };

  const handleConfirmSendChargeChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chargeTarget || isSendingCharge) return;
    const cleanMsg = chargeMessage.trim();
    if (!cleanMsg) {
      appToast('Digite uma mensagem de cobrança para enviar ao aluno.', 'error');
      return;
    }
    setIsSendingCharge(true);
    try {
      const nowIso = new Date().toISOString();
      const targetStudent = chargeTarget.student;
      if (pinOverdueBanner) {
        const committed = updateStudentInStore(
          targetStudent.id,
          (draft) => {
            draft.overdueMessage = cleanMsg;
          },
          { immediate: true }
        );
        onUpdateStore?.(committed);
      }

      const chatMsg: ChatMessage = {
        id: 'msg_' + uid(),
        studentId: targetStudent.id,
        senderRole: 'c',
        senderName: store.name || 'Treinador',
        text: cleanMsg,
        exerciseRef: 'Cobrança / Mensalidade',
        createdAt: nowIso,
        readByCoach: true,
        readByStudent: false,
      };
      await sendChatMessage(chatMsg);
      appToast(`Cobrança enviada no chat de ${targetStudent.name}!`, 'success');
      setChargeTarget(null);
    } catch (err: any) {
      appToast(err?.message || 'Erro ao enviar cobrança no chat.', 'error');
    } finally {
      setIsSendingCharge(false);
    }
  };

  const handleQuickApprovePayment = async (student: Student) => {
    const val = student.pay?.val || 0;
    const plan = student.pay?.plan || 'Mensal';
    const confirmed = await appConfirm(
      `Confirmar o recebimento de ${formatBRL(val)} (${plan}) para ${student.name} e avançar o próximo vencimento?`,
      { title: 'Aprovar & Registrar Pagamento', confirmLabel: 'Confirmar Pagamento' }
    );
    if (!confirmed) return;

    const todayStr = iso(new Date());
    const committed = updateStudentInStore(
      student.id,
      (draft) => {
        const pay = draft.pay || {
          plan: 'Mensal',
          val,
          due: todayStr,
          start: todayStr,
          hist: [],
        };
        pay.hist = [...(pay.hist || [])];
        pay.hist.push({
          id: uid(),
          d: todayStr,
          v: val > 0 ? val : pay.val || 0,
          m: 'Pix',
        });
        pay.hist.sort((a, b) => (a.d < b.d ? -1 : 1));
        const monthsToAdd = PLAN_MONTHS[pay.plan] || 1;
        pay.due = addMonthsToISO(pay.due && pay.due >= todayStr ? pay.due : todayStr, monthsToAdd);
        draft.pay = pay;
        draft.overdueMessage = undefined;
        draft.blocked = false;
      },
      { immediate: true }
    );
    onUpdateStore?.(committed);
    appToast(`Pagamento de ${student.name} aprovado e vencimento atualizado!`, 'success');
  };

  const handleApproveWorkoutNotification = (studentId: string, notifId: string, studentName: string) => {
    const committed = updateStudentInStore(
      studentId,
      (draft) => {
        draft.workoutNotifications = (draft.workoutNotifications || []).map((n) =>
          n.id === notifId ? { ...n, readByCoach: true } : n
        );
      },
      { immediate: true }
    );
    onUpdateStore?.(committed);
    appToast(`Treino enviado por ${studentName} aprovado!`, 'success');
  };

  const handleApproveAllWorkouts = () => {
    const targets = allTasks.filter((t): t is Extract<TaskItem, { category: 'treinos' }> => t.category === 'treinos');
    if (targets.length === 0) return;
    let latestStore: TeamStore | undefined;
    const studentIds = Array.from(new Set(targets.map((t) => t.student.id)));
    studentIds.forEach((sid) => {
      latestStore = updateStudentInStore(
        sid,
        (draft) => {
          draft.workoutNotifications = (draft.workoutNotifications || []).map((n) => ({
            ...n,
            readByCoach: true,
          }));
        },
        { immediate: true }
      );
    });
    if (latestStore) onUpdateStore?.(latestStore);
    appToast(`${targets.length} treino(s) aprovado(s) e marcados como conferidos!`, 'success');
  };

  const chargeWhatsAppUrl = useMemo(() => {
    if (!chargeTarget) return '#';
    const phoneDigits = formatWhatsAppPhoneDigits(chargeTarget.student.phone);
    const query = phoneDigits
      ? `phone=${encodeURIComponent(phoneDigits)}&text=${encodeURIComponent(chargeMessage)}`
      : `text=${encodeURIComponent(chargeMessage)}`;
    return `https://api.whatsapp.com/send?${query}`;
  }, [chargeTarget, chargeMessage]);

  const effectiveQuickAnamnesisStudentId =
    quickAnamnesisStudentId && eligibleForNewAnamnesis.some((s) => s.id === quickAnamnesisStudentId)
      ? quickAnamnesisStudentId
      : eligibleForNewAnamnesis[0]?.id || '';

  return (
    <section
      aria-label="Tarefas Pendentes do Treinador"
      className={`card-viking p-4 sm:p-5 space-y-3.5 ${
        counts.all > 0
          ? 'border-[#d9ac3c]/70 bg-gradient-to-br from-[#1f1210] to-[#130a0a]'
          : 'border-[#3b1b18]'
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
              counts.all > 0
                ? 'bg-[#d9ac3c]/15 border-[#d9ac3c]/50 text-[#d9ac3c]'
                : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
            }`}
          >
            <BellRing className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c]">
                Tarefas Pendentes
              </h3>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold border tabular-nums ${
                  counts.all > 0
                    ? 'bg-[#c0261c]/20 border-[#c0261c]/60 text-[#f87171]'
                    : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                }`}
              >
                {counts.all > 0 ? `${counts.all} pendente${counts.all > 1 ? 's' : ''}` : 'Tudo em dia'}
              </span>
            </div>
            <p className="text-[11px] text-[#ab9a86]">
              Solicitações de anamnese, pendências financeiras e novos treinos enviados pelos alunos
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeCategory === 'treinos' && counts.treinos > 1 && (
            <button
              type="button"
              onClick={handleApproveAllWorkouts}
              className="min-h-[34px] px-3 py-1 rounded-xl bg-emerald-500/15 border border-emerald-500/45 text-emerald-300 hover:bg-emerald-500/25 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Aprovar Todos ({counts.treinos})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            className="min-h-[34px] px-2.5 py-1 rounded-xl bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c]/60 text-[11px] font-semibold text-[#ab9a86] hover:text-[#f2e8d2] flex items-center gap-1 cursor-pointer transition-colors"
            aria-expanded={!collapsed}
          >
            <span>{collapsed ? 'Expandir' : 'Recolher'}</span>
            {collapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Category Filter Tabs */}
      {!collapsed && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl bg-[#110808] border border-[#3b1b18]">
            {(
              [
                {
                  id: 'all',
                  label: 'Todas',
                  count: counts.all,
                  icon: BellRing,
                  accent: 'text-[#d9ac3c]',
                },
                {
                  id: 'anamnese',
                  label: 'Anamnese',
                  count: counts.anamnese,
                  icon: ClipboardCheck,
                  accent: 'text-sky-300',
                },
                {
                  id: 'financeiro',
                  label: 'Financeiro',
                  count: counts.financeiro,
                  icon: DollarSign,
                  accent: 'text-[#f87171]',
                },
                {
                  id: 'treinos',
                  label: 'Treinos Enviados',
                  count: counts.treinos,
                  icon: Dumbbell,
                  accent: 'text-emerald-300',
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveCategory(tab.id);
                    setShowAllTasks(false);
                  }}
                  className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer tabular-nums ${
                    isActive
                      ? 'bg-[#251614] text-[#f2e8d2] border border-[#d9ac3c]/60 shadow-xs'
                      : 'text-[#ab9a86] hover:text-[#f2e8d2] border border-transparent'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? tab.accent : ''}`} />
                  <span className="truncate">{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-md text-[10px] font-bold ${
                      tab.count > 0
                        ? isActive
                          ? 'bg-[#d9ac3c] text-[#17130a]'
                          : 'bg-[#211312] text-[#f2e8d2]'
                        : 'bg-[#180f0f] text-[#ab9a86]/70'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Tasks List */}
          {visibleTasks.length === 0 ? (
            <div className="p-4 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-center space-y-2.5">
              <p className="text-xs text-[#ab9a86]">
                {activeCategory === 'all'
                  ? 'Nenhuma pendência em aberto para anamnese, financeiro ou treinos enviados.'
                  : activeCategory === 'anamnese'
                  ? 'Nenhuma solicitação de anamnese pendente ou aguardando aprovação.'
                  : activeCategory === 'financeiro'
                  ? 'Nenhuma pendência financeira em atraso ou vencendo nos próximos dias.'
                  : 'Nenhum novo treino enviado aguardando conferência.'}
              </p>

              {(activeCategory === 'anamnese' || activeCategory === 'all') &&
                eligibleForNewAnamnesis.length > 0 && (
                  <div className="pt-2 border-t border-[#3b1b18]/70 flex flex-wrap items-center justify-center gap-2">
                    <span className="text-[11px] text-[#ab9a86]">Solicitar anamnese rápida:</span>
                    <select
                      value={effectiveQuickAnamnesisStudentId}
                      onChange={(e) => setQuickAnamnesisStudentId(e.target.value)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] text-xs text-[#f2e8d2] focus:outline-none focus:border-[#d9ac3c]"
                      aria-label="Selecionar aluno para enviar anamnese"
                    >
                      {eligibleForNewAnamnesis.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!effectiveQuickAnamnesisStudentId || busyTaskId === 'quick_anam'}
                      onClick={() => {
                        const target = eligibleForNewAnamnesis.find(
                          (st) => st.id === effectiveQuickAnamnesisStudentId
                        );
                        if (target) void handleSendAnamnesisReminderChat(target, 'quick_anam');
                      }}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-[#d9ac3c] text-[#17130a] font-bold text-xs flex items-center gap-1.5 hover:brightness-110 cursor-pointer disabled:opacity-60"
                    >
                      {busyTaskId === 'quick_anam' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      <span>Enviar Link no Chat</span>
                    </button>
                  </div>
                )}
            </div>
          ) : (
            <div className="space-y-2">
              {visibleTasks.map((task) => {
                const isBusy = busyTaskId === task.id;
                const badgeCls =
                  task.category === 'anamnese'
                    ? task.subtype === 'approve_review'
                      ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                      : 'bg-sky-500/15 border-sky-400/45 text-sky-300'
                    : task.category === 'financeiro'
                    ? task.statusKey === 'atr'
                      ? 'bg-[#c0261c]/20 border-[#c0261c]/60 text-[#f87171]'
                      : 'bg-[#d9ac3c]/15 border-[#d9ac3c]/50 text-[#d9ac3c]'
                    : 'bg-[#d9ac3c]/15 border-[#d9ac3c]/50 text-[#d9ac3c]';

                return (
                  <div
                    key={task.id}
                    className="p-3 rounded-xl bg-[#180f0e] border border-[#3b1b18] hover:border-[#d9ac3c]/45 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-2.5"
                  >
                    <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                      <div className="w-10 h-10 rounded-full border border-[#d9ac3c]/70 bg-[#211312] overflow-hidden flex items-center justify-center font-cinzel text-sm font-bold text-[#d9ac3c] shrink-0">
                        {task.student.photo ? (
                          <img
                            src={task.student.photo}
                            alt={task.student.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          task.student.name[0] || '?'
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <strong className="text-xs sm:text-sm font-bold text-[#f2e8d2] truncate">
                            {task.student.name}
                          </strong>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap ${badgeCls}`}
                          >
                            {task.badgeLabel}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#ab9a86] tabular-nums">{task.subtitle}</p>
                        {task.category === 'anamnese' && task.alertNote && (
                          <p className="text-[11px] text-amber-300 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span className="truncate">{task.alertNote}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Quick Actions */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {task.category === 'anamnese' && task.subtype === 'approve_review' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleApproveAnamnesis(task.student)}
                            className="min-h-[34px] px-3 py-1 rounded-lg bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs flex items-center gap-1 hover:brightness-110 cursor-pointer whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Aprovar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelectStudent(task.student.id, 'perfil')}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <span>Ver Ficha</span>
                            <ArrowUpRight className="w-3.5 h-3.5 text-[#d9ac3c]" />
                          </button>
                        </>
                      )}

                      {task.category === 'anamnese' && task.subtype === 'waiting_reply' && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSendAnamnesisReminderChat(task.student, task.id)}
                            className="min-h-[34px] px-3 py-1 rounded-lg bg-[#211312] border border-sky-400/50 text-sky-300 hover:bg-sky-500/15 font-bold text-xs flex items-center gap-1 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <MessageSquare className="w-3.5 h-3.5" />
                            )}
                            <span>Cobrar no Chat</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelectStudent(task.student.id, 'perfil')}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#ab9a86] hover:text-[#f2e8d2] text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <span>Perfil</span>
                          </button>
                        </>
                      )}

                      {task.category === 'financeiro' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenQuickCharge(
                                task.student,
                                task.amount,
                                task.dueDate,
                                task.statusKey === 'atr'
                              )
                            }
                            className="min-h-[34px] px-3 py-1 rounded-lg bg-[#c0261c] hover:bg-[#a01f17] text-white font-bold text-xs flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Cobrar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleQuickApprovePayment(task.student)}
                            className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/45 text-emerald-300 hover:bg-emerald-500/25 font-bold text-xs flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            title="Confirmar pagamento recebido e avançar próximo vencimento"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Aprovar Pgto</span>
                          </button>
                          <button
                            type="button"
                            onClick={onNavigateToFinancial}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#ab9a86] hover:text-[#f2e8d2] text-xs font-semibold cursor-pointer whitespace-nowrap"
                            title="Abrir tela Financeiro"
                          >
                            Detalhes
                          </button>
                        </>
                      )}

                      {task.category === 'treinos' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleApproveWorkoutNotification(
                                task.student.id,
                                task.notification.id,
                                task.student.name
                              )
                            }
                            className="min-h-[34px] px-3 py-1 rounded-lg bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs flex items-center gap-1 hover:brightness-110 cursor-pointer whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Aprovar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              handleApproveWorkoutNotification(
                                task.student.id,
                                task.notification.id,
                                task.student.name
                              );
                              if (onOpenWorkoutSheet) {
                                onOpenWorkoutSheet(
                                  task.student.id,
                                  task.notification.weekIndex,
                                  task.notification.tab === 'Semana completa'
                                    ? 'A'
                                    : task.notification.tab
                                );
                              } else {
                                onSelectStudent(task.student.id, 'per');
                              }
                            }}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <span>Abrir Treino</span>
                            <ArrowUpRight className="w-3.5 h-3.5 text-[#d9ac3c]" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}

              {filteredTasks.length > 6 && (
                <div className="pt-1 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setShowAllTasks((prev) => !prev)}
                    className="min-h-[34px] px-4 py-1 rounded-xl bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c]/60 text-xs font-semibold text-[#d9ac3c] cursor-pointer transition-colors"
                  >
                    {showAllTasks
                      ? 'Mostrar menos'
                      : `Ver todas (${filteredTasks.length})`}
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Quick Charge Modal */}
      {chargeTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#3b1b18]">
              <div>
                <h4 className="font-cinzel text-base font-bold text-[#d9ac3c]">
                  Cobrança Rápida · {chargeTarget.student.name}
                </h4>
                <p className="text-[11px] text-[#ab9a86] tabular-nums">
                  {formatBRL(chargeTarget.amount)}
                  {chargeTarget.dueDate ? ` · Vencimento ${formatDateBR(chargeTarget.dueDate)}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setChargeTarget(null)}
                className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#211312] cursor-pointer"
                aria-label="Fechar cobrança"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmSendChargeChat} className="space-y-3">
              <div>
                <label
                  htmlFor="quick-charge-message"
                  className="block text-xs font-semibold text-[#ab9a86] mb-1"
                >
                  Mensagem de cobrança
                </label>
                <textarea
                  id="quick-charge-message"
                  rows={4}
                  value={chargeMessage}
                  onChange={(e) => setChargeMessage(e.target.value)}
                  className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none leading-relaxed"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-[#f2e8d2] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={pinOverdueBanner}
                  onChange={(e) => setPinOverdueBanner(e.target.checked)}
                  className="accent-[#d9ac3c] w-4 h-4"
                />
                <span>Fixar aviso de pendência financeira no perfil do aluno</span>
              </label>

              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <button
                  type="submit"
                  disabled={isSendingCharge}
                  className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs flex items-center justify-center gap-1.5 hover:brightness-110 cursor-pointer disabled:opacity-60"
                >
                  {isSendingCharge ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>Enviar no Chat</span>
                </button>

                <a
                  href={chargeWhatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    if (pinOverdueBanner && chargeMessage.trim()) {
                      const committed = updateStudentInStore(
                        chargeTarget.student.id,
                        (draft) => {
                          draft.overdueMessage = chargeMessage.trim();
                        },
                        { immediate: true }
                      );
                      onUpdateStore?.(committed);
                    }
                  }}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/25 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>WhatsApp</span>
                </a>

                <button
                  type="button"
                  onClick={() => setChargeTarget(null)}
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] font-semibold text-xs cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
