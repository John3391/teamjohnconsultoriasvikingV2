import React, { useMemo, useState } from 'react';
import { TeamStore } from '../types';
import { formatBRL } from '../utils/calc';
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
import { TrendingUp, DollarSign, Calendar } from 'lucide-react';

interface RevenueChartProps {
  store: TeamStore;
}

interface MonthlyRevenuePoint {
  monthKey: string; // YYYY-MM
  monthLabel: string; // MM/YYYY
  totalRevenue: number;
  paymentsCount: number;
}

export const RevenueChart: React.FC<RevenueChartProps> = ({ store }) => {
  const [rangeMonths, setRangeMonths] = useState<number>(12);

  const chartData = useMemo(() => {
    const map: Record<string, number> = {};
    const countMap: Record<string, number> = {};

    store.students.forEach((s) => {
      const hist = s.pay?.hist || [];
      hist.forEach((h) => {
        if (!h.d || !(h.v > 0)) return;
        const mKey = h.d.slice(0, 7); // YYYY-MM
        map[mKey] = (map[mKey] || 0) + Number(h.v);
        countMap[mKey] = (countMap[mKey] || 0) + 1;
      });
    });

    let keys = Object.keys(map).sort();
    if (keys.length === 0) {
      // Fallback current month if empty
      const cur = new Date().toISOString().slice(0, 7);
      keys = [cur];
      map[cur] = 0;
      countMap[cur] = 0;
    }

    if (rangeMonths > 0) {
      keys = keys.slice(-rangeMonths);
    }

    const points: MonthlyRevenuePoint[] = keys.map((k) => {
      const [year, month] = k.split('-');
      const monthLabel = year && month ? `${month}/${year}` : k;
      return {
        monthKey: k,
        monthLabel,
        totalRevenue: Math.round((map[k] || 0) * 100) / 100,
        paymentsCount: countMap[k] || 0,
      };
    });

    const totalPeriodRevenue = points.reduce((acc, p) => acc + p.totalRevenue, 0);
    const avgMonthlyRevenue =
      points.length > 0 ? Math.round((totalPeriodRevenue / points.length) * 100) / 100 : 0;
    const peakRevenue = points.length > 0 ? Math.max(...points.map((p) => p.totalRevenue)) : 0;

    return {
      points,
      totalPeriodRevenue,
      avgMonthlyRevenue,
      peakRevenue,
    };
  }, [store.students, rangeMonths]);

  return (
    <div className="card-viking p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-emerald-400 shrink-0" />
            <span>Tendência de Receita Mensal</span>
          </h3>
          <p className="text-xs text-[#ab9a86] mt-0.5">
            Histórico consolidado do valor arrecadado com pagamentos dos alunos ao longo do tempo
          </p>
        </div>

        {/* Range filter buttons */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18] self-start sm:self-auto">
          {[
            [6, '6M'],
            [12, '12M'],
            [24, '24M'],
            [0, 'Tudo'],
          ].map(([val, label]) => (
            <button
              key={label}
              type="button"
              onClick={() => setRangeMonths(Number(val))}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                rangeMonths === Number(val)
                  ? 'bg-[#d9ac3c] text-black'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI metrics strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs tabular-nums">
        <div className="px-3.5 py-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] block">Receita Média Mensal</span>
          <strong className="font-mono text-base font-bold text-emerald-400">
            {formatBRL(chartData.avgMonthlyRevenue)}
          </strong>
        </div>

        <div className="px-3.5 py-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] block">Pico de Arrecadação</span>
          <strong className="font-mono text-base font-bold text-[#d9ac3c]">
            {formatBRL(chartData.peakRevenue)}
          </strong>
        </div>

        <div className="px-3.5 py-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] block">Total no Período</span>
          <strong className="font-mono text-base font-bold text-[#f2e8d2]">
            {formatBRL(chartData.totalPeriodRevenue)}
          </strong>
        </div>
      </div>

      {/* Recharts Bar Chart */}
      <div className="pt-2">
        {chartData.points.length > 0 ? (
          <ResponsiveContainer width="100%" height={280}>
            <BarChart
              data={chartData.points}
              margin={{ top: 12, right: 16, left: 10, bottom: 4 }}
              barCategoryGap="28%"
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
                width={68}
                tickFormatter={(val) => `R$ ${val}`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#150c0c',
                  borderColor: '#d9ac3c',
                  borderRadius: '12px',
                  color: '#f2e8d2',
                  fontSize: '12px',
                  fontWeight: 'bold',
                }}
                formatter={(value: any) => [formatBRL(Number(value)), 'Receita Arrecadada']}
              />
              <Legend wrapperStyle={{ paddingTop: '8px', fontSize: '12px', fontWeight: 'bold' }} />
              <Bar
                dataKey="totalRevenue"
                name="Receita Mensal (R$)"
                fill="#d9ac3c"
                radius={[6, 6, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="p-8 text-center text-xs text-[#ab9a86] bg-[#211312] rounded-xl border border-[#3b1b18]">
            Nenhum histórico de pagamento registrado.
          </div>
        )}
      </div>
    </div>
  );
};
