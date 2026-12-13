import React, { useState } from 'react';
import { Student, PaymentPlan, PaymentMethod, TeamStore, StudentPayment } from '../types';
import { formatBRL, formatDateBR, getPaymentStatus, addMonthsToISO, PLAN_MONTHS, iso, uid } from '../utils/calc';
import { updateStudentInStore } from '../utils/storage';
import { DollarSign, Check, Edit, History, X, Trash2 } from 'lucide-react';
import { appConfirm, appPrompt, appToast } from '../components/AppDialogHost';
import { RevenueChart } from '../components/RevenueChart';

interface FinanceiroViewProps {
  store: TeamStore;
  onUpdateStore: (newStore: TeamStore) => void;
}

export const FinanceiroView: React.FC<FinanceiroViewProps> = ({ store, onUpdateStore }) => {
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

  // Modals state
  const [showPayModal, setShowPayModal] = useState<boolean>(false);
  const [showPlanModal, setShowPlanModal] = useState<boolean>(false);
  const [showHistModal, setShowHistModal] = useState<boolean>(false);

  // Register Payment State
  const [payValue, setPayValue] = useState<number>(0);
  const [payDate, setPayDate] = useState<string>(iso(new Date()));
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Pix');

  // Plan Settings State
  const [planType, setPlanType] = useState<PaymentPlan>('Mensal');
  const [planVal, setPlanVal] = useState<number>(0);
  const [planStart, setPlanStart] = useState<string>(iso(new Date()));
  const [planDue, setPlanDue] = useState<string>(iso(new Date()));

  const currentMonthYear = iso(new Date()).slice(0, 7);

  // Summary Metrics
  let monthReceived = 0;
  let overdueSum = 0;
  let overdueCount = 0;
  let dueSoonCount = 0;

  store.students.forEach((s) => {
    const pay = s.pay;
    if (pay) {
      (pay.hist || []).forEach((h) => {
        if (h.d?.startsWith(currentMonthYear)) {
          monthReceived += Number(h.v) || 0;
        }
      });

      const stat = getPaymentStatus(s);
      if (stat.k === 'atr') {
        overdueSum += Number(pay.val) || 0;
        overdueCount++;
      }
      if (stat.k === 'ven') {
        dueSoonCount++;
      }
    }
  });

  const updateStudentPay = (studentId: string, mutator: (pay: StudentPayment) => void) => {
    const committed = updateStudentInStore(
      studentId,
      (draft) => {
        const pay = draft.pay || {
          plan: 'Mensal',
          val: 0,
          due: iso(new Date()),
          start: iso(new Date()),
          hist: [],
        };
        const clonePay: StudentPayment = JSON.parse(JSON.stringify(pay));
        clonePay.hist = Array.isArray(clonePay.hist) ? clonePay.hist : [];
        mutator(clonePay);
        draft.pay = clonePay;
      },
      { immediate: true }
    );
    onUpdateStore(committed);
  };

  const handleToggleBlockStudent = (student: Student) => {
    const nextBlocked = !student.blocked;
    const committed = updateStudentInStore(
      student.id,
      (draft) => {
        draft.blocked = nextBlocked;
      },
      { immediate: true }
    );
    onUpdateStore(committed);
    appToast(
      nextBlocked ? `Aluno ${student.name} bloqueado por inadimplência.` : `Aluno ${student.name} desbloqueado.`
    );
  };

  const handleSendOverdueAlert = async (student: Student) => {
    const defaultMsg =
      student.overdueMessage ||
      'Sua mensalidade está vencida ou pendente. Por favor, regularize o pagamento para evitar o bloqueio do acesso aos treinos.';
    const res = await appPrompt({
      title: 'Aviso de Pendência Financeira',
      subtitle: `Aluno: ${student.name}`,
      confirmLabel: 'Enviar Aviso',
      fields: [
        {
          key: 'msg',
          label: 'Mensagem de Alerta para o Perfil',
          defaultValue: defaultMsg,
          type: 'text',
        },
      ],
    });
    if (!res || !res.msg) return;

    const committed = updateStudentInStore(
      student.id,
      (draft) => {
        draft.overdueMessage = res.msg.trim() || undefined;
      },
      { immediate: true }
    );
    onUpdateStore(committed);
    appToast('Mensagem de alerta enviada e fixada no perfil do aluno!');
  };

  const openPayModal = (student: Student) => {
    setSelectedStudentId(student.id);
    setPayValue(student.pay?.val || 0);
    setPayDate(iso(new Date()));
    setPayMethod('Pix');
    setShowPayModal(true);
  };

  const handleAddPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudentId) return;
    if (!Number.isFinite(payValue) || payValue <= 0) {
      appToast('Informe um valor maior que zero para registrar o pagamento.', 'error');
      return;
    }

    updateStudentPay(selectedStudentId, (pay) => {
      pay.hist.push({
        id: uid(),
        d: payDate,
        v: payValue,
        m: payMethod,
      });
      pay.hist.sort((a, b) => (a.d < b.d ? -1 : 1));

      // Advance due date by plan months
      const monthsToAdd = PLAN_MONTHS[pay.plan] || 1;
      pay.due = addMonthsToISO(pay.due || payDate, monthsToAdd);
      if (!pay.val) pay.val = payValue;
    });

    setShowPayModal(false);
  };

  const openPlanModal = (student: Student) => {
    setSelectedStudentId(student.id);
    const p = student.pay;
    setPlanType(p?.plan || 'Mensal');
    setPlanVal(p?.val || 0);
    setPlanStart(p?.start || iso(new Date()));
    setPlanDue(p?.due || iso(new Date()));
    setShowPlanModal(true);
  };

  const handleSavePlan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudentId) return;

    updateStudentPay(selectedStudentId, (pay) => {
      pay.plan = planType;
      pay.val = planVal;
      pay.start = planStart;
      pay.due = planDue;
    });

    setShowPlanModal(false);
  };

  const openHistModal = (student: Student) => {
    setSelectedStudentId(student.id);
    setShowHistModal(true);
  };

  const handleDeleteHistoryItem = async (paymentId: string) => {
    if (!selectedStudentId) return;
    if (
      await appConfirm('Excluir este registro de pagamento do histórico?', {
        title: 'Excluir Registro',
        confirmLabel: 'Excluir',
        danger: true,
      })
    ) {
      updateStudentPay(selectedStudentId, (pay) => {
        pay.hist = pay.hist.filter((h) => h.id !== paymentId);
      });
    }
  };

  const currentSelectedStudent = store.students.find((s) => s.id === selectedStudentId);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Financial Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card-viking p-4 text-center">
          <b className="font-cinzel text-2xl md:text-3xl font-bold text-[#d9ac3c] block">
            {formatBRL(monthReceived)}
          </b>
          <span className="text-xs text-[#ab9a86] uppercase tracking-wider">Recebido no Mês</span>
        </div>
        <div className="card-viking p-4 text-center border-[#c0261c]">
          <b className="font-cinzel text-2xl md:text-3xl font-bold text-[#c0261c] block">
            {overdueCount} ({formatBRL(overdueSum)})
          </b>
          <span className="text-xs text-[#ab9a86] uppercase tracking-wider">Alunos em Atraso</span>
        </div>
        <div className="card-viking p-4 text-center">
          <b className="font-cinzel text-2xl md:text-3xl font-bold text-[#efe6d2] block">
            {dueSoonCount}
          </b>
          <span className="text-xs text-[#ab9a86] uppercase tracking-wider">
            Vencem nos Próximos 5 dias
          </span>
        </div>
      </div>

      {/* Monthly Revenue History Bar Chart */}
      <RevenueChart store={store} />

      {/* Students Financial Table */}

      {/* Student Payment Cards */}
      <div className="space-y-3">
        <h3 className="font-cinzel text-lg font-bold text-[#d9ac3c]">Planos e Mensalidades</h3>

        {store.students.map((s) => {
          const pay = s.pay;
          const stat = getPaymentStatus(s);
          const payHist = pay?.hist || [];
          const lastPayment = payHist.length ? payHist[payHist.length - 1] : null;

          return (
            <div key={s.id} className="card-viking p-5 flex flex-col space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-full border-2 border-[#d9ac3c] bg-[#211312] overflow-hidden flex items-center justify-center font-cinzel text-xl font-bold text-[#d9ac3c] flex-none">
                    {s.photo ? (
                      <img src={s.photo} alt={s.name} className="w-full h-full object-cover" />
                    ) : (
                      s.name[0] || '?'
                    )}
                  </div>
                  <div>
                    <h4 className="font-cinzel text-base font-bold text-[#f2e8d2]">{s.name}</h4>
                    <span className="text-xs text-[#ab9a86]">
                      {pay?.plan || 'Mensal'} · {formatBRL(pay?.val || 0)}
                    </span>
                    <div className="text-xs text-[#ab9a86] mt-0.5">
                      Início {formatDateBR(pay?.start || '')} ·{' '}
                      {pay?.due ? `Vence ${formatDateBR(pay.due)}` : 'Sem vencimento'}
                    </div>
                    {lastPayment && (
                      <div className="text-[11px] text-[#d9ac3c] mt-1 font-semibold">
                        Último pagamento: {formatDateBR(lastPayment.d)} ·{' '}
                        {formatBRL(lastPayment.v)} ({lastPayment.m})
                      </div>
                    )}
                  </div>
                </div>

                <span
                  className="px-3 py-1 rounded-full text-xs font-bold border"
                  style={{ color: stat.c, borderColor: stat.c }}
                >
                  {stat.t}
                </span>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap gap-2 pt-3 border-t border-[#3b1b18] items-center justify-between">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => openPayModal(s)}
                    className="px-3.5 py-1.5 rounded-lg bg-[#d9ac3c] text-black font-bold text-xs flex items-center gap-1.5 hover:brightness-110 cursor-pointer"
                  >
                    <Check className="w-4 h-4" /> Registrar Pagamento
                  </button>
                  <button
                    type="button"
                    onClick={() => openPlanModal(s)}
                    className="px-3.5 py-1.5 rounded-lg border border-[#3b1b18] text-[#f2e8d2] font-semibold text-xs flex items-center gap-1.5 hover:border-[#d9ac3c] cursor-pointer"
                  >
                    <Edit className="w-4 h-4 text-[#d9ac3c]" /> Plano
                  </button>
                  <button
                    type="button"
                    onClick={() => openHistModal(s)}
                    className="px-3.5 py-1.5 rounded-lg border border-[#3b1b18] text-[#f2e8d2] font-semibold text-xs flex items-center gap-1.5 hover:border-[#d9ac3c] cursor-pointer"
                  >
                    <History className="w-4 h-4 text-[#d9ac3c]" /> Histórico
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleSendOverdueAlert(s)}
                    className="px-3 py-1.5 rounded-lg border border-[#3b1b18] text-[#e8c056] font-semibold text-xs flex items-center gap-1.5 hover:border-[#e8c056] cursor-pointer"
                    title="Enviar aviso de cobrança com mensagem no perfil do aluno"
                  >
                    📢 Enviar Aviso
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleBlockStudent(s)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                      s.blocked
                        ? 'bg-[#c0261c] text-white border-[#c0261c] hover:bg-[#a01f17]'
                        : 'border-[#3b1b18] text-[#f87171] hover:border-[#c0261c]'
                    }`}
                    title={
                      s.blocked ? 'Desbloquear acesso do aluno' : 'Bloquear acesso do aluno por vencimento'
                    }
                  >
                    {s.blocked ? '🔓 Desbloquear' : '🔒 Bloquear'}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Register Payment Modal */}
      {showPayModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-[#3b1b18]">
              <h2 className="font-cinzel text-lg font-bold text-[#d9ac3c]">Registrar Pagamento</h2>
              <button type="button" onClick={() => setShowPayModal(false)} className="text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddPayment} className="space-y-4">
              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Valor (R$)</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={payValue}
                  onChange={(e) => setPayValue(+e.target.value || 0)}
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Data do Pagamento</label>
                <input
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Forma de Pagamento</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2]"
                >
                  <option value="Pix">Pix</option>
                  <option value="Cartão">Cartão</option>
                  <option value="Dinheiro">Dinheiro</option>
                  <option value="Transferência">Transferência</option>
                </select>
              </div>

              <p className="text-xs text-[#d9ac3c]">
                ℹ Ao registrar, o próximo vencimento avançará automaticamente conforme a duração do plano.
              </p>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPayModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold text-sm cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 cursor-pointer"
                >
                  Salvar Pagamento
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Plan Settings Modal */}
      {showPlanModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-[#3b1b18]">
              <h2 className="font-cinzel text-lg font-bold text-[#d9ac3c]">Plano do Aluno</h2>
              <button type="button" onClick={() => setShowPlanModal(false)} className="text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePlan} className="space-y-4">
              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Tipo de Plano</label>
                <select
                  value={planType}
                  onChange={(e) => setPlanType(e.target.value as PaymentPlan)}
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2]"
                >
                  <option value="Mensal">Mensal</option>
                  <option value="Trimestral">Trimestral</option>
                  <option value="Semestral">Semestral</option>
                  <option value="Anual">Anual</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Valor (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  value={planVal}
                  onChange={(e) => setPlanVal(+e.target.value || 0)}
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Data de Início</label>
                <input
                  type="date"
                  value={planStart}
                  onChange={(e) => setPlanStart(e.target.value)}
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2]"
                />
              </div>

              <div>
                <label className="block text-xs text-[#ab9a86] mb-1 font-medium">Próximo Vencimento</label>
                <input
                  type="date"
                  value={planDue}
                  onChange={(e) => setPlanDue(e.target.value)}
                  className="w-full bg-[#211312] border border-[#3b1b18] rounded-xl px-4 py-2.5 text-sm text-[#f2e8d2]"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPlanModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold text-sm cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 cursor-pointer"
                >
                  Salvar Plano
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* History Modal */}
      {showHistModal && currentSelectedStudent && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-[#3b1b18]">
              <h2 className="font-cinzel text-lg font-bold text-[#d9ac3c]">
                Histórico · {currentSelectedStudent.name}
              </h2>
              <button type="button" onClick={() => setShowHistModal(false)} className="text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
              {[...(currentSelectedStudent.pay?.hist || [])].reverse().map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between p-3 rounded-xl bg-[#211312] border border-[#3b1b18] text-xs"
                >
                  <div>
                    <span className="text-[#ab9a86] block">{formatDateBR(h.d)}</span>
                    <strong className="text-[#d9ac3c] text-sm">{formatBRL(h.v)}</strong>
                    <span className="text-xs text-[#ab9a86] ml-2">({h.m})</span>
                  </div>

                  <button
                    onClick={() => handleDeleteHistoryItem(h.id)}
                    className="p-1.5 text-[#c0261c] hover:bg-[#c0261c]/20 rounded"
                    title="Excluir"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}

              {(!currentSelectedStudent.pay?.hist ||
                currentSelectedStudent.pay.hist.length === 0) && (
                <p className="text-xs text-[#ab9a86] py-4 text-center italic">
                  Nenhum pagamento registrado no histórico.
                </p>
              )}
            </div>

            <div className="pt-2">
              <button
                onClick={() => setShowHistModal(false)}
                className="w-full py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-semibold text-sm hover:border-[#d9ac3c]"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
