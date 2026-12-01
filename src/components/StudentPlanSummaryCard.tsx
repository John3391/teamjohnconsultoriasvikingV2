import React, { useState } from 'react';
import { Student } from '../types';
import { formatBRL, formatDateBR, getPaymentStatus, iso } from '../utils/calc';
import {
  AlertTriangle,
  Calendar,
  ChevronDown,
  ChevronUp,
  CreditCard,
  History,
  Lock,
  Receipt,
  ShieldCheck,
} from 'lucide-react';

interface StudentPlanSummaryCardProps {
  student: Student;
  compact?: boolean;
}

export const StudentPlanSummaryCard: React.FC<StudentPlanSummaryCardProps> = ({
  student,
  compact = false,
}) => {
  const [showHistory, setShowHistory] = useState(!compact);
  const pay = student.pay;
  const stat = getPaymentStatus(student);
  const history = [...(pay?.hist || [])].sort((a, b) => b.d.localeCompare(a.d));
  const lastPayment = history[0] || null;
  const planStart = pay?.start || student.ps || '';

  const dueCountdownLabel = (() => {
    if (!pay?.due) return 'Data não definida';
    const today = new Date(`${iso(new Date())}T12:00:00`);
    const dueDate = new Date(`${pay.due}T12:00:00`);
    const diffDays = Math.round((dueDate.getTime() - today.getTime()) / 864e5);
    if (diffDays < 0) return `Vencido há ${-diffDays} dia${-diffDays === 1 ? '' : 's'}`;
    if (diffDays === 0) return 'Vence hoje';
    return `Faltam ${diffDays} dia${diffDays === 1 ? '' : 's'}`;
  })();

  const statusBadgeColor = student.blocked ? '#c0261c' : stat.c;
  const statusBadgeText = student.blocked ? 'Acesso Bloqueado' : stat.t;

  return (
    <section className="card-viking p-4 sm:p-5 space-y-3.5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-[#3b1b18]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40 flex-none">
            <CreditCard className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h3 className="font-cinzel text-sm md:text-base font-bold text-[#d9ac3c]">
              Meu Plano &amp; Vencimentos
            </h3>
            <p className="text-[11px] sm:text-xs text-[#ab9a86]">
              Consulte seu plano contratado, data de vencimento e histórico de mensalidades.
            </p>
          </div>
        </div>

        <span
          className="px-3 py-1 rounded-full text-[11px] sm:text-xs font-bold border inline-flex items-center gap-1.5 whitespace-nowrap"
          style={{ color: statusBadgeColor, borderColor: statusBadgeColor }}
        >
          {student.blocked ? (
            <Lock className="w-3 h-3" />
          ) : stat.k === 'ok' ? (
            <ShieldCheck className="w-3 h-3" />
          ) : (
            <Calendar className="w-3 h-3" />
          )}
          <span>{statusBadgeText}</span>
        </span>
      </div>

      {/* Coach overdue / financial warning */}
      {student.overdueMessage && (
        <div className="p-3 rounded-xl bg-[#2a1010] border border-[#c0261c]/60 flex items-start gap-2 text-xs text-[#f2e8d2]">
          <AlertTriangle className="w-4 h-4 text-[#f87171] shrink-0 mt-0.5" />
          <div>
            <strong className="text-[#f87171] block text-[11px] uppercase tracking-wider">
              Aviso do Treinador
            </strong>
            <p className="leading-relaxed mt-0.5">{student.overdueMessage}</p>
          </div>
        </div>
      )}

      {/* Plan Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-0.5">
          <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] block">
            Plano Atual
          </span>
          <strong className="font-cinzel text-sm sm:text-base text-[#f2e8d2] block truncate">
            {pay?.plan || 'Mensal'}
          </strong>
          <span className="text-xs font-bold text-[#d9ac3c] tabular-nums block">
            {formatBRL(pay?.val || 0)}
          </span>
        </div>

        <div className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-0.5">
          <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] block">
            Próximo Vencimento
          </span>
          <strong className="font-cinzel text-sm sm:text-base text-[#d9ac3c] tabular-nums block">
            {pay?.due ? formatDateBR(pay.due) : '—'}
          </strong>
          <span className="text-[11px] text-[#ab9a86] block">{dueCountdownLabel}</span>
        </div>

        <div className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-0.5">
          <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] block">
            Início do Plano
          </span>
          <strong className="font-cinzel text-sm sm:text-base text-[#f2e8d2] tabular-nums block">
            {planStart ? formatDateBR(planStart) : '—'}
          </strong>
          <span className="text-[11px] text-[#ab9a86] block">Data de vigência</span>
        </div>

        <div className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-0.5">
          <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] block">
            Último Pagamento
          </span>
          {lastPayment ? (
            <>
              <strong className="font-cinzel text-sm sm:text-base text-emerald-300 tabular-nums block">
                {formatBRL(lastPayment.v)}
              </strong>
              <span className="text-[11px] text-[#ab9a86] block truncate">
                {formatDateBR(lastPayment.d)} · {lastPayment.m}
              </span>
            </>
          ) : (
            <>
              <strong className="font-cinzel text-sm text-[#ab9a86] block">—</strong>
              <span className="text-[11px] text-[#ab9a86] block">Nenhum registro</span>
            </>
          )}
        </div>
      </div>

      {/* Payment History Toggle & List */}
      <div className="pt-1 border-t border-[#3b1b18]/70">
        <button
          type="button"
          onClick={() => setShowHistory((prev) => !prev)}
          className="w-full py-1.5 flex items-center justify-between text-xs font-semibold text-[#d9ac3c] hover:brightness-110 cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            <History className="w-3.5 h-3.5" />
            <span>Histórico de Pagamentos ({history.length})</span>
          </span>
          {showHistory ? (
            <ChevronUp className="w-4 h-4 text-[#ab9a86]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#ab9a86]" />
          )}
        </button>

        {showHistory && (
          <div className="mt-2 space-y-1.5 max-h-56 overflow-y-auto pr-1">
            {history.length === 0 ? (
              <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-center text-xs text-[#ab9a86] italic">
                Nenhum pagamento registrado no histórico até o momento.
              </div>
            ) : (
              history.map((item) => (
                <div
                  key={item.id}
                  className="px-3 py-2 rounded-xl bg-[#150c0c] border border-[#3b1b18] flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Receipt className="w-3.5 h-3.5 text-[#d9ac3c] shrink-0" />
                    <span className="text-[#f2e8d2] font-semibold tabular-nums">
                      {formatDateBR(item.d)}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#211312] border border-[#3b1b18] text-[10px] text-[#ab9a86]">
                      {item.m}
                    </span>
                  </div>
                  <strong className="text-emerald-300 font-mono tabular-nums">
                    {formatBRL(item.v)}
                  </strong>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </section>
  );
};
