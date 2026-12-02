import React, { useState, useEffect, useMemo } from 'react';
import {
  AnamnesisStatus,
  ChatMessage,
  Student,
  StudentAnamnesis,
  TeamStore,
} from '../types';
import { formatDateBR, uid } from '../utils/calc';
import {
  buildStudentAnamnesisUrl,
  generateStudentAccessToken,
  sendChatMessage,
  updateStudentInStore,
} from '../utils/storage';
import { appConfirm, appToast } from './AppDialogHost';
import { AnamnesisForm } from './AnamnesisForm';
import {
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Edit3,
  HeartPulse,
  Link2,
  MessageSquare,
  RefreshCw,
  Share2,
  ShieldAlert,
  X,
} from 'lucide-react';

interface AnamnesisScheduleSectionProps {
  store: TeamStore;
  student: Student;
  viewerRole: 'c' | 'a';
  readOnly?: boolean;
  onUpdateStore: (newStore: TeamStore) => void;
}

const STATUS_META: Record<
  AnamnesisStatus,
  { label: string; className: string }
> = {
  nao_enviada: {
    label: 'Não enviada',
    className: 'bg-[#211312] border-[#3b1b18] text-[#ab9a86]',
  },
  agendada: {
    label: 'Agendada',
    className: 'bg-[#d9ac3c]/15 border-[#d9ac3c]/50 text-[#d9ac3c]',
  },
  enviada: {
    label: 'Link enviado · Aguardando resposta',
    className: 'bg-sky-500/15 border-sky-400/50 text-sky-300',
  },
  concluida: {
    label: 'Concluída',
    className: 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300',
  },
};

const CLEARANCE_LABELS: Record<'sim' | 'acompanhamento' | 'nao', string> = {
  sim: 'Apto / Liberado',
  acompanhamento: 'Com acompanhamento médico',
  nao: 'Ainda não avaliado',
};

const SLEEP_QUALITY_LABELS: Record<'otimo' | 'bom' | 'regular' | 'ruim', string> = {
  otimo: 'Ótimo',
  bom: 'Bom',
  regular: 'Regular',
  ruim: 'Ruim',
};

const STRESS_LABELS: Record<'baixo' | 'moderado' | 'alto', string> = {
  baixo: 'Baixo',
  moderado: 'Moderado',
  alto: 'Alto',
};

const EXPERIENCE_LABELS: Record<
  'iniciante' | 'intermediario' | 'avancado' | 'competidor',
  string
> = {
  iniciante: 'Iniciante',
  intermediario: 'Intermediário',
  avancado: 'Avançado',
  competidor: 'Competidor',
};

export const AnamnesisScheduleSection: React.FC<AnamnesisScheduleSectionProps> = ({
  store,
  student,
  viewerRole,
  readOnly = false,
  onUpdateStore,
}) => {
  const isCoach = viewerRole === 'c' && !readOnly;
  const anamnesis: StudentAnamnesis = student.anamnesis || { status: 'nao_enviada' };

  const [scheduledDate, setScheduledDate] = useState<string>(
    anamnesis.scheduledDate || ''
  );
  const [scheduledTime, setScheduledTime] = useState<string>(
    anamnesis.scheduledTime || ''
  );
  const [coachInstructions, setCoachInstructions] = useState<string>(
    anamnesis.coachInstructions || ''
  );
  const [showFormModal, setShowFormModal] = useState<boolean>(false);
  const [isSendingChat, setIsSendingChat] = useState<boolean>(false);

  useEffect(() => {
    setScheduledDate(student.anamnesis?.scheduledDate || '');
    setScheduledTime(student.anamnesis?.scheduledTime || '');
    setCoachInstructions(student.anamnesis?.coachInstructions || '');
  }, [
    student.id,
    student.anamnesis?.scheduledDate,
    student.anamnesis?.scheduledTime,
    student.anamnesis?.coachInstructions,
  ]);

  const anamnesisUrl = useMemo(() => {
    if (!anamnesis.token) return '';
    return buildStudentAnamnesisUrl(student.id, anamnesis.token);
  }, [student.id, anamnesis.token]);

  const statusMeta = STATUS_META[anamnesis.status || 'nao_enviada'];
  const data = anamnesis.data;
  const hasAnyData = Boolean(
    data &&
      Object.values(data).some((v) =>
        typeof v === 'string' ? v.trim().length > 0 : v !== undefined && v !== null
      )
  );

  const ensureScheduleAndToken = (options?: {
    regenerateToken?: boolean;
    markAsSent?: boolean;
    sentViaChat?: boolean;
  }): { token: string; url: string } => {
    const nowIso = new Date().toISOString();
    const token =
      !options?.regenerateToken && anamnesis.token
        ? anamnesis.token
        : generateStudentAccessToken();

    const updatedStore = updateStudentInStore(
      student.id,
      (draft) => {
        const prev = draft.anamnesis || { status: 'nao_enviada' as AnamnesisStatus };
        let nextStatus: AnamnesisStatus = prev.status || 'nao_enviada';
        if (prev.status !== 'concluida') {
          if (options?.markAsSent) {
            nextStatus = 'enviada';
          } else if (scheduledDate || prev.status === 'nao_enviada') {
            nextStatus = scheduledDate ? 'agendada' : 'enviada';
          }
        }
        draft.anamnesis = {
          ...prev,
          token,
          status: nextStatus,
          scheduledDate: scheduledDate || undefined,
          scheduledTime: scheduledTime || undefined,
          coachInstructions: coachInstructions.trim() || undefined,
          linkGeneratedAt:
            options?.regenerateToken || !prev.linkGeneratedAt
              ? nowIso
              : prev.linkGeneratedAt,
          ...(options?.sentViaChat ? { sentViaChatAt: nowIso } : {}),
          updatedAt: nowIso,
        };
      },
      { immediate: true }
    );

    if (updatedStore) onUpdateStore(updatedStore);
    return {
      token,
      url: buildStudentAnamnesisUrl(student.id, token),
    };
  };

  const handleSaveScheduleAndGenerateLink = (e: React.FormEvent) => {
    e.preventDefault();
    ensureScheduleAndToken({ markAsSent: !scheduledDate && anamnesis.status !== 'concluida' });
    appToast('Agendamento e link de anamnese salvos!', 'success');
  };

  const copyTextToClipboard = async (url: string): Promise<boolean> => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        return true;
      }
    } catch {}
    return false;
  };

  const handleCopyAnamnesisLink = async () => {
    const { url } = ensureScheduleAndToken({ markAsSent: true });
    const copied = await copyTextToClipboard(url);
    if (copied) {
      appToast(`Link da anamnese de ${student.name} copiado!`, 'success');
    } else {
      appToast(`Link gerado: ${url}`, 'info');
    }
  };

  const handleShareAnamnesisLink = async () => {
    const { url } = ensureScheduleAndToken({ markAsSent: true });
    const scheduleLabel = scheduledDate
      ? ` (agendada para ${formatDateBR(scheduledDate)}${scheduledTime ? ` às ${scheduledTime}` : ''})`
      : '';
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Anamnese Inicial · ${student.name}`,
          text: `Olá ${student.name}, preencha seu formulário de anamnese inicial de saúde${scheduleLabel}:`,
          url,
        });
        return;
      } catch {}
    }
    const copied = await copyTextToClipboard(url);
    if (copied) {
      appToast('Link copiado para compartilhamento!', 'success');
    } else {
      appToast(`Link da anamnese: ${url}`, 'info');
    }
  };

  const handleSendInChat = async () => {
    setIsSendingChat(true);
    try {
      const { url } = ensureScheduleAndToken({ markAsSent: true, sentViaChat: true });
      const scheduleLine = scheduledDate
        ? ` Data agendada: ${formatDateBR(scheduledDate)}${scheduledTime ? ` às ${scheduledTime}` : ''}.`
        : '';
      const instructionsLine = coachInstructions.trim()
        ? `\nOrientações: ${coachInstructions.trim()}`
        : '';

      const chatMsg: ChatMessage = {
        id: 'msg_' + uid(),
        studentId: student.id,
        senderRole: 'c',
        senderName: store.name || 'Treinador',
        text: `Olá ${student.name}! Segue o link do seu Formulário de Anamnese Inicial para centralizarmos seus dados de saúde.${scheduleLine}${instructionsLine}`,
        mediaType: 'link',
        mediaUrl: url.slice(0, 1000),
        mediaName: 'Formulário de Anamnese Inicial',
        exerciseRef: 'Anamnese Inicial',
        createdAt: new Date().toISOString(),
        readByCoach: true,
        readByStudent: false,
      };
      await sendChatMessage(chatMsg);
      appToast(`Link da anamnese enviado no chat de ${student.name}!`, 'success');
    } catch (err: any) {
      appToast(err?.message || 'Não foi possível enviar no chat agora.', 'error');
    } finally {
      setIsSendingChat(false);
    }
  };

  const handleRegenerateLink = async () => {
    const confirmed = await appConfirm(
      'Gerar um novo link invalidará o link anterior enviado para este aluno. Deseja continuar?',
      { title: 'Renovar Link da Anamnese', confirmLabel: 'Gerar Novo Link' }
    );
    if (!confirmed) return;
    const { url } = ensureScheduleAndToken({ regenerateToken: true });
    await copyTextToClipboard(url);
    appToast('Novo link de anamnese gerado e copiado!', 'success');
  };

  return (
    <section
      aria-label="Agendamento de Anamnese"
      className="card-viking p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#3b1b18]">
        <div className="flex items-center gap-2.5">
          <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40">
            <ClipboardCheck className="w-5 h-5" />
          </span>
          <div>
            <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
              Agendamento de Anamnese
            </h3>
            <p className="text-xs text-[#ab9a86]">
              Agende e envie o formulário inicial para centralizar os dados clínicos, rotina e objetivos de saúde.
            </p>
          </div>
        </div>

        <span
          className={`px-3 py-1 rounded-lg border text-[11px] font-bold ${statusMeta.className}`}
        >
          {statusMeta.label}
        </span>
      </div>

      {/* Coach Scheduling & Link Dispatch Controls */}
      {isCoach ? (
        <div className="space-y-4">
          <form onSubmit={handleSaveScheduleAndGenerateLink} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="anam-date"
                  className="block text-xs font-semibold text-[#ab9a86] mb-1"
                >
                  Data da Anamnese / Avaliação Inicial
                </label>
                <input
                  id="anam-date"
                  type="date"
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                  className="w-full min-h-[42px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2 text-xs text-[#f2e8d2] tabular-nums focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="anam-time"
                  className="block text-xs font-semibold text-[#ab9a86] mb-1"
                >
                  Horário Previsto
                </label>
                <input
                  id="anam-time"
                  type="time"
                  value={scheduledTime}
                  onChange={(e) => setScheduledTime(e.target.value)}
                  className="w-full min-h-[42px] bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2 text-xs text-[#f2e8d2] tabular-nums focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="anam-instructions"
                className="block text-xs font-semibold text-[#ab9a86] mb-1"
              >
                Orientações para o aluno antes do preenchimento
              </label>
              <textarea
                id="anam-instructions"
                rows={2}
                value={coachInstructions}
                onChange={(e) => setCoachInstructions(e.target.value)}
                placeholder="Ex: Preencher antes da conversa inicial. Tenha em mãos exames recentes ou histórico de cirurgias."
                className="w-full bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2.5 text-xs text-[#f2e8d2] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] text-[#ab9a86] tabular-nums">
                {anamnesis.sentViaChatAt && (
                  <span>
                    Último envio no chat:{' '}
                    <strong className="text-[#f2e8d2]">
                      {formatDateBR(anamnesis.sentViaChatAt.slice(0, 10))}
                    </strong>
                  </span>
                )}
              </div>

              <button
                type="submit"
                className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold hover:brightness-110 flex items-center gap-1.5 cursor-pointer"
              >
                <CalendarClock className="w-4 h-4" />
                <span>{anamnesisUrl ? 'Salvar Agendamento' : 'Agendar & Gerar Link'}</span>
              </button>
            </div>
          </form>

          {/* Direct Link Box & Dispatch Actions */}
          <div className="p-4 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#f2e8d2] flex items-center gap-1.5">
                <Link2 className="w-4 h-4 text-[#d9ac3c]" />
                <span>Link Direto do Formulário de Anamnese</span>
              </span>
              {anamnesisUrl && (
                <button
                  type="button"
                  onClick={() => void handleRegenerateLink()}
                  className="text-[11px] font-semibold text-[#ab9a86] hover:text-[#d9ac3c] flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Renovar Link</span>
                </button>
              )}
            </div>

            {anamnesisUrl ? (
              <div className="px-3 py-2 rounded-lg bg-[#211312] border border-[#3b1b18] text-[11px] text-[#d9ac3c] font-mono break-all select-all">
                {anamnesisUrl}
              </div>
            ) : (
              <p className="text-xs text-[#ab9a86]">
                Clique em qualquer ação abaixo para gerar automaticamente o link exclusivo de {student.name}.
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleCopyAnamnesisLink()}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5 text-[#d9ac3c]" />
                <span>Copiar Link da Anamnese</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSendInChat()}
                disabled={isSendingChat}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#211312] border border-sky-400/50 hover:border-sky-400 text-xs font-bold text-sky-200 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <MessageSquare className="w-3.5 h-3.5 text-sky-400" />
                <span>{isSendingChat ? 'Enviando...' : 'Enviar Link no Chat'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleShareAnamnesisLink()}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5 text-[#d9ac3c]" />
                <span>Compartilhar (WhatsApp / E-mail)</span>
              </button>

              <button
                type="button"
                onClick={() => setShowFormModal(true)}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5 text-[#d9ac3c]" />
                <span>{hasAnyData ? 'Editar Respostas' : 'Preencher / Visualizar Formulário'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Student View Block */
        <div className="p-4 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-3">
          {anamnesis.scheduledDate && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#ab9a86] flex items-center gap-1.5">
                <CalendarClock className="w-4 h-4 text-[#d9ac3c]" />
                <span>Avaliação / Anamnese agendada:</span>
              </span>
              <strong className="text-[#d9ac3c] tabular-nums">
                {formatDateBR(anamnesis.scheduledDate)}
                {anamnesis.scheduledTime ? ` às ${anamnesis.scheduledTime}` : ''}
              </strong>
            </div>
          )}

          {anamnesis.coachInstructions && (
            <p className="text-xs text-[#ab9a86] leading-relaxed bg-[#211312] p-3 rounded-lg border border-[#3b1b18]">
              <strong className="text-[#f2e8d2]">Orientações do treinador: </strong>
              {anamnesis.coachInstructions}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[#ab9a86]">
              {anamnesis.status === 'concluida' && anamnesis.submittedAt
                ? `Respondida em ${formatDateBR(anamnesis.submittedAt.slice(0, 10))}.`
                : 'Centralize seu histórico clínico, lesões, sono e objetivos para personalizar seu protocolo.'}
            </span>

            <button
              type="button"
              onClick={() => setShowFormModal(true)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold hover:brightness-110 flex items-center gap-1.5 cursor-pointer"
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>
                {anamnesis.status === 'concluida'
                  ? 'Atualizar Dados de Saúde'
                  : 'Responder Anamnese Inicial'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Centralized Initial Health Summary */}
      {hasAnyData && data && (
        <div className="pt-2 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-cinzel text-xs sm:text-sm font-bold text-[#f2e8d2] flex items-center gap-1.5">
              <HeartPulse className="w-4 h-4 text-[#d9ac3c]" />
              <span>Resumo Centralizado de Saúde Inicial</span>
            </h4>
            <div className="flex flex-wrap items-center gap-2">
              {anamnesis.submittedAt && (
                <span className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1 tabular-nums">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Enviada em {formatDateBR(anamnesis.submittedAt.slice(0, 10))}</span>
                </span>
              )}
              {anamnesis.reviewedByCoachAt && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/45 text-[10px] font-bold text-emerald-300 tabular-nums">
                  Aprovada em {formatDateBR(anamnesis.reviewedByCoachAt.slice(0, 10))}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
              <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] block">
                Idade / Altura
              </span>
              <strong className="text-[#f2e8d2] tabular-nums">
                {data.age ? `${data.age} anos` : '—'} · {data.heightCm ? `${data.heightCm} cm` : '—'}
              </strong>
            </div>

            <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
              <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] block">
                Peso Inicial
              </span>
              <strong className="text-[#d9ac3c] tabular-nums">
                {data.initialWeightKg ? `${data.initialWeightKg} kg` : `${student.bw || 0} kg`}
              </strong>
            </div>

            <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
              <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] block">
                Sono & Estresse
              </span>
              <strong className="text-[#f2e8d2] tabular-nums">
                {data.sleepHoursAvg ? `${data.sleepHoursAvg}h` : '—'}
                {data.sleepQuality ? ` (${SLEEP_QUALITY_LABELS[data.sleepQuality]})` : ''}
                {data.stressLevel ? ` · Estresse ${STRESS_LABELS[data.stressLevel]}` : ''}
              </strong>
            </div>

            <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
              <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] block">
                Treino & Freq.
              </span>
              <strong className="text-[#f2e8d2] tabular-nums">
                {data.trainingExperience ? EXPERIENCE_LABELS[data.trainingExperience] : '—'} ·{' '}
                {data.weeklyAvailabilityDays ? `${data.weeklyAvailabilityDays}x/sem` : '—'}
              </strong>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="p-3.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[#d9ac3c] uppercase tracking-wider">
                  Clínico & Ortopédico
                </span>
                {data.medicalClearance && (
                  <span
                    className={`text-[10px] font-bold flex items-center gap-1 ${
                      data.medicalClearance === 'nao' ? 'text-amber-300' : 'text-emerald-400'
                    }`}
                  >
                    {data.medicalClearance === 'nao' && <ShieldAlert className="w-3 h-3" />}
                    <span>{CLEARANCE_LABELS[data.medicalClearance]}</span>
                  </span>
                )}
              </div>
              <p className="text-[#ab9a86] leading-relaxed">
                <strong className="text-[#f2e8d2]">Lesões / Cirurgias: </strong>
                {data.injuriesOrSurgeries || 'Nenhuma informada'}
              </p>
              <p className="text-[#ab9a86] leading-relaxed">
                <strong className="text-[#f2e8d2]">Condições médicas: </strong>
                {data.medicalConditions || 'Nenhuma informada'}
              </p>
              <p className="text-[#ab9a86] leading-relaxed">
                <strong className="text-[#f2e8d2]">Medicações: </strong>
                {data.medications || 'Nenhuma informada'}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-2">
              <span className="text-[11px] font-bold text-[#d9ac3c] uppercase tracking-wider block">
                Objetivos, Rotina & Nutrição
              </span>
              <p className="text-[#ab9a86] leading-relaxed">
                <strong className="text-[#f2e8d2]">Objetivo Principal: </strong>
                {data.primaryObjective || 'Não informado'}
              </p>
              <p className="text-[#ab9a86] leading-relaxed">
                <strong className="text-[#f2e8d2]">Restrições / Alergias: </strong>
                {data.foodAllergiesOrRestrictions || 'Nenhuma informada'}
              </p>
              <p className="text-[#ab9a86] leading-relaxed">
                <strong className="text-[#f2e8d2]">Rotina & Hidratação: </strong>
                {data.dietRoutineNotes || 'Não informada'}
                {data.waterIntakeLiters ? ` · ${data.waterIntakeLiters} L/dia` : ''}
              </p>
              {(data.occupation || data.additionalNotes) && (
                <p className="text-[#ab9a86] leading-relaxed">
                  <strong className="text-[#f2e8d2]">Contexto / Notas: </strong>
                  {[data.occupation, data.additionalNotes].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Form */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-[#0e0707] border border-[#d9ac3c] rounded-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#3b1b18] bg-[#150c0c]">
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#d9ac3c] block">
                  Coleta Centralizada de Saúde Inicial
                </span>
                <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#f2e8d2] truncate">
                  Anamnese · {student.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="w-10 h-10 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] flex items-center justify-center cursor-pointer shrink-0"
                aria-label="Fechar formulário de anamnese"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto">
              <AnamnesisForm
                student={student}
                teamName={store.name}
                teamLogoUrl={store.logo}
                onUpdateStore={onUpdateStore}
                onSubmitted={() => setShowFormModal(false)}
                onCancel={() => setShowFormModal(false)}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
