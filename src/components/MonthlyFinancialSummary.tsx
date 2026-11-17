import React, { useMemo, useState } from 'react';
import { TeamStore } from '../types';
import { PLAN_MONTHS, formatBRL, iso } from '../utils/calc';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { DollarSign, ArrowUpRight, TrendingUp } from 'lucide-react';

interface MonthlyFinancialSummaryProps {
  store: TeamStore;
  onNavigateToFinancial?: () => void;
}

type FinancialRangeMode = '6m' | '12m' | 'forecast';

interface FinancialMonthPoint {
  monthKey: string; // YYYY-MM
  monthLabel: string; // MM/YYYY
  isCurrent: boolean;
  isFuture: boolean;
  projected: number;
  received: number;
  paymentsCount: number;
  realizationPct: number;
}

const MONTH_ABBR_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

const formatMonthShortLabel = (monthKey: string): string => {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return monthKey;
  return `${MONTH_ABBR_PT[m - 1]}/${String(y).slice(-2)}`;
};

const toMonthIndex = (monthKey: string): number => {
  const [y, m] = monthKey.split('-').map(Number);
  return (y || 0) * 12 + ((m || 1) - 1);
};

const fromMonthIndex = (idx: number): string => {
  const y = Math.floor(idx / 12);
  const m = (idx % 12) + 1;
  return `${y}-${String(m).padStart(2, '0')}`;
};

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: FinancialMonthPoint }>;
}

const FinancialTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const diff = Math.round((point.received - point.projected) * 100) / 100;

  return (
    <div className="bg-[#150c0c]/95 border border-[#d9ac3c]/80 rounded-xl p-3 shadow-xl min-w-[220px] text-xs space-y-1.5">
      <div className="border-b border-[#3b1b18] pb-1.5 flex items-center justify-between gap-3">
        <span className="font-cinzel font-bold text-[#f2e8d2]">{point.monthLabel}</span>
        {point.isCurrent ? (
          <span className="px-1.5 py-0.5 rounded bg-[#d9ac3c]/20 border border-[#d9ac3c]/50 text-[10px] font-bold text-[#d9ac3c]">
            Mês Atual
          </span>
        ) : point.isFuture ? (
          <span className="px-1.5 py-0.5 rounded bg-[#6fa8bf]/20 border border-[#6fa8bf]/50 text-[10px] font-bold text-[#6fa8bf]">
            Projeção
          </span>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Projetado</span>
        <span className="font-mono font-bold text-[#d9ac3c]">{formatBRL(point.projected)}</span>
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Recebido</span>
        <span className="font-mono font-bold text-emerald-400">{formatBRL(point.received)}</span>
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Pagamentos</span>
        <span className="font-mono text-[#f2e8d2]">{point.paymentsCount}</span>
      </div>

      <div className="pt-1 border-t border-[#3b1b18]/80 flex items-center justify-between gap-3 tabular-nums text-[11px]">
        <span className="text-[#ab9a86]">Realização</span>
        <span
          className={`font-bold ${
            point.projected > 0 && point.received >= point.projected
              ? 'text-emerald-400'
              : diff < 0
              ? 'text-[#f87171]'
              : 'text-[#d9ac3c]'
          }`}
        >
          {point.projected > 0 ? `${point.realizationPct}%` : '—'}
          {point.projected > 0 && diff !== 0
            ? ` (${diff > 0 ? '+' : '-'}${formatBRL(Math.abs(diff))})`
            : ''}
        </span>
      </div>
    </div>
  );
};

export const MonthlyFinancialSummary: React.FC<MonthlyFinancialSummaryProps> = ({
  store,
  onNavigateToFinancial,
}) => {
  const [rangeMode, setRangeMode] = useState<FinancialRangeMode>('6m');

  const model = useMemo(() => {
    const currentMonthKey = iso(new Date()).slice(0, 7);
    const currentIdx = toMonthIndex(currentMonthKey);

    let monthKeys: string[] = [];
    if (rangeMode === '6m') {
      monthKeys = Array.from({ length: 6 }, (_, i) => fromMonthIndex(currentIdx - (5 - i)));
    } else if (rangeMode === '12m') {
      monthKeys = Array.from({ length: 12 }, (_, i) => fromMonthIndex(currentIdx - (11 - i)));
    } else {
      monthKeys = Array.from({ length: 6 }, (_, i) => fromMonthIndex(currentIdx - 2 + i));
    }

    const points: FinancialMonthPoint[] = monthKeys.map((mKey) => {
      const mIdx = toMonthIndex(mKey);
      const isCurrent = mKey === currentMonthKey;
      const isFuture = mIdx > currentIdx;

      let received = 0;
      let paymentsCount = 0;
      let projected = 0;

      store.students.forEach((s) => {
        const pay = s.pay;
        if (!pay) return;

        // Actual received payments in this month
        let studentMonthPaid = 0;
        (pay.hist || []).forEach((h) => {
          if (h.d && h.d.slice(0, 7) === mKey && Number(h.v) > 0) {
            studentMonthPaid += Number(h.v);
            paymentsCount += 1;
          }
        });
        received += studentMonthPaid;

        // Projected revenue for this month
        const planVal = Number(pay.val) || 0;
        if (planVal <= 0) {
          projected += studentMonthPaid;
          return;
        }

        const cycleMonths = PLAN_MONTHS[pay.plan] || 1;
        const histMonths = (pay.hist || [])
          .filter((h) => h.d && Number(h.v) > 0)
          .map((h) => h.d.slice(0, 7))
          .sort();
        const startKey = (pay.start || currentMonthKey).slice(0, 7);
        const earliestActiveKey =
          histMonths.length > 0 && histMonths[0] < startKey ? histMonths[0] : startKey;
        const earliestIdx = toMonthIndex(earliestActiveKey);
        const dueKey = (pay.due || currentMonthKey).slice(0, 7);
        const dueIdx = toMonthIndex(dueKey);

        if (isCurrent) {
          // For the current month, all active students with a configured plan value contribute to projected billing
          projected += Math.max(planVal, studentMonthPaid);
        } else if (isFuture) {
          // Future months: monthly plans recur every month; multi-month plans recur on billing cycle intervals from due date
          const isCycleHit =
            cycleMonths === 1 || Math.abs(mIdx - dueIdx) % cycleMonths === 0;
          if (isCycleHit) {
            projected += Math.max(planVal, studentMonthPaid);
          } else if (studentMonthPaid > 0) {
            projected += studentMonthPaid;
          }
        } else {
          // Historical months: count expected plan value if student was already active (or had a payment)
          if (mIdx >= earliestIdx) {
            const isCycleHit =
              cycleMonths === 1 ||
              Math.abs(mIdx - dueIdx) % cycleMonths === 0 ||
              studentMonthPaid > 0;
            projected += isCycleHit ? Math.max(planVal, studentMonthPaid) : 0;
          } else if (studentMonthPaid > 0) {
            projected += studentMonthPaid;
          }
        }
      });

      const roundedProj = Math.round(projected * 100) / 100;
      const roundedRec = Math.round(received * 100) / 100;
      const realizationPct =
        roundedProj > 0 ? Math.round((roundedRec / roundedProj) * 100) : 0;

      return {
        monthKey: mKey,
        monthLabel: formatMonthShortLabel(mKey),
        isCurrent,
        isFuture,
        projected: roundedProj,
        received: roundedRec,
        paymentsCount,
        realizationPct,
      };
    });

    const currentPoint =
      points.find((p) => p.isCurrent) ||
      points[points.length - 1] || {
        projected: 0,
        received: 0,
        realizationPct: 0,
      };

    const periodProjected = points.reduce((acc, p) => acc + p.projected, 0);
    const periodReceived = points.reduce((acc, p) => acc + p.received, 0);
    const currentPending = Math.max(
      0,
      Math.round((currentPoint.projected - currentPoint.received) * 100) / 100
    );

    return {
      points,
      currentProjected: currentPoint.projected,
      currentReceived: currentPoint.received,
      currentPending,
      currentRealizationPct: currentPoint.realizationPct,
      periodProjected,
      periodReceived,
    };
  }, [store.students, rangeMode]);

  return (
    <div className="card-viking p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] shrink-0 mt-0.5">
            <DollarSign className="w-5 h-5" />
          </span>
          <div>
            <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
              <span>Resumo Financeiro Mensal</span>
            </h3>
            <p className="text-xs text-[#ab9a86] mt-0.5">
              Comparativo entre faturamento mensal projetado pelos planos e valores efetivamente recebidos
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
            {(
              [
                ['6m', '6 Meses'],
                ['12m', '12 Meses'],
                ['forecast', 'Projeção'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setRangeMode(mode)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  rangeMode === mode
                    ? 'bg-[#d9ac3c] text-black'
                    : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {onNavigateToFinancial && (
            <button
              type="button"
              onClick={onNavigateToFinancial}
              className="px-3 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#d9ac3c] inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
            >
              <span>Financeiro</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Executive Monthly KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs tabular-nums">
        <div className="px-3.5 py-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] block">Projetado (Mês Atual)</span>
          <strong className="font-mono text-base font-bold text-[#d9ac3c]">
            {formatBRL(model.currentProjected)}
          </strong>
        </div>

        <div className="px-3.5 py-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] block">Recebido (Mês Atual)</span>
          <strong className="font-mono text-base font-bold text-emerald-400">
            {formatBRL(model.currentReceived)}
          </strong>
        </div>

        <div className="px-3.5 py-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] block">A Receber no Mês</span>
          <strong
            className={`font-mono text-base font-bold ${
              model.currentPending > 0 ? 'text-[#f87171]' : 'text-emerald-400'
            }`}
          >
            {formatBRL(model.currentPending)}
          </strong>
        </div>

        <div className="px-3.5 py-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] block flex items-center gap-1">
            <TrendingUp className="w-3 h-3 text-[#6fa8bf]" /> Realização do Mês
          </span>
          <strong className="font-mono text-base font-bold text-[#f2e8d2]">
            {model.currentRealizationPct}%
          </strong>
        </div>
      </div>

      {/* Projected vs Received Grouped Bar Chart */}
      <div className="pt-1">
        {store.students.length > 0 ? (
          <ResponsiveContainer width="100%" height={270}>
            <BarChart
              data={model.points}
              margin={{ top: 10, right: 12, left: 6, bottom: 4 }}
              barGap={6}
              barCategoryGap="24%"
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" vertical={false} />
              <XAxis
                dataKey="monthLabel"
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
                axisLine={{ stroke: '#3b1b18' }}
              />
              <YAxis
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
                width={74}
                tickFormatter={(val) =>
                  val >= 1000
                    ? `R$ ${(Number(val) / 1000).toFixed(1).replace('.0', '')}k`
                    : `R$ ${val}`
                }
              />
              <Tooltip content={<FinancialTooltip />} cursor={{ fill: 'rgba(217, 172, 60, 0.06)' }} />
              <Legend wrapperStyle={{ paddingTop: '8px', fontSize: '12px', fontWeight: 'bold' }} />
              <Bar
                dataKey="projected"
                name="Faturamento Projetado (R$)"
                fill="#d9ac3c"
                radius={[5, 5, 0, 0]}
                isAnimationActive={false}
              />
              <Bar
                dataKey="received"
                name="Efetivamente Recebido (R$)"
                fill="#34d399"
                radius={[5, 5, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="p-8 text-center text-xs text-[#ab9a86] bg-[#211312] rounded-xl border border-[#3b1b18]">
            Cadastre alunos e planos financeiros para visualizar o comparativo mensal.
          </div>
        )}
      </div>
    </div>
  );
};
