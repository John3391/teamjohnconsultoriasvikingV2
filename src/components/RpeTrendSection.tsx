import React, { useMemo, useState } from 'react';
import { Student, ExerciseLibraryItem } from '../types';
import { LIFTS } from '../utils/calc';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';
import { Flame, AlertTriangle, TrendingUp, Activity } from 'lucide-react';

interface RpeTrendSectionProps {
  student: Student;
  lib: ExerciseLibraryItem[];
}

interface WeekRpePoint {
  weekLabel: string;
  weekIndex: number;
  Agachamento: number | null;
  Supino: number | null;
  Terra: number | null;
  Geral: number | null;
  peakLift: string | null;
}

export const RpeTrendSection: React.FC<RpeTrendSectionProps> = ({ student, lib }) => {
  const [selectedLiftFilter, setSelectedLiftFilter] = useState<string>('all');

  const chartData = useMemo(() => {
    const weeks = student.weeks || [];
    // Take the last 8 weeks (or all if fewer than 8)
    const recentWeeks = weeks.slice(-8);

    const points: WeekRpePoint[] = recentWeeks.map((w, idx) => {
      const actualIdx = weeks.length - recentWeeks.length + idx;
      const weekLabel = `Sem ${actualIdx + 1} (${w.ph || 'Base'})`;

      const liftRpeSums: Record<string, { sum: number; count: number }> = {};
      LIFTS.forEach((lift) => {
        liftRpeSums[lift] = { sum: 0, count: 0 };
      });
      let totalRpeSum = 0;
      let totalRpeCount = 0;

      (w.ex || []).forEach((x) => {
        const liftName = LIFTS.find((l) => x.n.toLowerCase().includes(l.toLowerCase())) || 'Outros';
        const rpeMap = x.rpe || {};
        Object.values(rpeMap).forEach((val) => {
          const num = Number(val);
          if (Number.isFinite(num) && num > 0) {
            totalRpeSum += num;
            totalRpeCount += 1;
            if (LIFTS.includes(liftName as any)) {
              liftRpeSums[liftName].sum += num;
              liftRpeSums[liftName].count += 1;
            }
          }
        });
      });

      const avgs: Record<string, number | null> = {};
      let maxAvg = 0;
      let peakLiftName: string | null = null;

      LIFTS.forEach((lift) => {
        const data = liftRpeSums[lift];
        if (data.count > 0) {
          const avg = Math.round((data.sum / data.count) * 10) / 10;
          avgs[lift] = avg;
          if (avg > maxAvg) {
            maxAvg = avg;
            peakLiftName = lift;
          }
        } else {
          avgs[lift] = null;
        }
      });

      const geral = totalRpeCount > 0 ? Math.round((totalRpeSum / totalRpeCount) * 10) / 10 : null;

      return {
        weekLabel,
        weekIndex: actualIdx,
        Agachamento: avgs['Agachamento'] ?? null,
        Supino: avgs['Supino'] ?? null,
        Terra: avgs['Terra'] ?? null,
        Geral: geral,
        peakLift: peakLiftName,
      };
    });

    return points;
  }, [student]);

  // Fatigue peak analysis
  const fatigueInsights = useMemo(() => {
    const fatigueWeeks = chartData.filter((d) => (d.Geral ?? 0) >= 8.5 || (d.Agachamento ?? 0) >= 9 || (d.Supino ?? 0) >= 9 || (d.Terra ?? 0) >= 9);
    return {
      hasFatiguePeak: fatigueWeeks.length > 0,
      fatigueCount: fatigueWeeks.length,
      latestPeak: fatigueWeeks.length > 0 ? fatigueWeeks[fatigueWeeks.length - 1] : null,
    };
  }, [chartData]);

  return (
    <div className="card-viking p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
            <Flame className="w-5 h-5 text-[#d9ac3c] shrink-0" />
            <span>Tendência de Esforço Percebido (RPE) · Últimas 8 Semanas</span>
          </h3>
          <p className="text-xs text-[#ab9a86] mt-0.5">
            Monitoramento da intensidade e identificação de picos de fadiga por levantamento no ciclo de treinamento
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-[#211312] border border-[#3b1b18] p-1 rounded-xl self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSelectedLiftFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              selectedLiftFilter === 'all'
                ? 'bg-[#d9ac3c] text-[#17130a] shadow-md'
                : 'text-[#ab9a86] hover:text-[#f2e8d2]'
            }`}
          >
            Todos
          </button>
          {LIFTS.map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setSelectedLiftFilter(l)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                selectedLiftFilter === l
                  ? 'bg-[#d9ac3c] text-[#17130a] shadow-md'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      {/* Fatigue Warning Banner if RPE is high */}
      {fatigueInsights.hasFatiguePeak && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-amber-500/20 border border-amber-500/50 flex items-center justify-center text-amber-400 shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="text-xs space-y-0.5">
            <strong className="text-amber-300 font-bold block">
              Alerta de Pico de Fadiga Detectado ({fatigueInsights.fatigueCount} semana(s) com RPE 9.0+)
            </strong>
            <span className="text-[#ab9a86]">
              {fatigueInsights.latestPeak
                ? `Último pico registrado em ${fatigueInsights.latestPeak.weekLabel} com alta exigência de esforço.`
                : 'Considere programar uma semana de deload ou ajuste de volume.'}
            </span>
          </div>
        </div>
      )}

      {/* Recharts Line Chart */}
      <div className="pt-2">
        {chartData.length > 0 ? (
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={chartData} margin={{ top: 10, right: 16, left: -15, bottom: 10 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" />
              <XAxis dataKey="weekLabel" stroke="#ab9a86" fontSize={11} tickLine={false} />
              <YAxis
                domain={[6, 10]}
                ticks={[6, 7, 8, 9, 10]}
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#150c0c',
                  borderColor: '#3b1b18',
                  borderRadius: '12px',
                  color: '#f2e8d2',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
              <ReferenceLine y={9} stroke="#ef4444" strokeDasharray="4 4" label={{ value: 'Zona de Fadiga (RPE 9)', fill: '#ef4444', fontSize: 10 }} />

              {(selectedLiftFilter === 'all' || selectedLiftFilter === 'Agachamento') && (
                <Line
                  type="monotone"
                  dataKey="Agachamento"
                  name="Agachamento"
                  stroke="#d9ac3c"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#d9ac3c' }}
                  activeDot={{ r: 6 }}
                  connectNulls
                />
              )}
              {(selectedLiftFilter === 'all' || selectedLiftFilter === 'Supino') && (
                <Line
                  type="monotone"
                  dataKey="Supino"
                  name="Supino"
                  stroke="#34d399"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#34d399' }}
                  activeDot={{ r: 6 }}
                  connectNulls
                />
              )}
              {(selectedLiftFilter === 'all' || selectedLiftFilter === 'Terra') && (
                <Line
                  type="monotone"
                  dataKey="Terra"
                  name="Terra"
                  stroke="#6fa8bf"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#6fa8bf' }}
                  activeDot={{ r: 6 }}
                  connectNulls
                />
              )}
              {selectedLiftFilter === 'all' && (
                <Line
                  type="monotone"
                  dataKey="Geral"
                  name="Média Geral RPE"
                  stroke="#f43f5e"
                  strokeWidth={2}
                  strokeDasharray="3 3"
                  dot={{ r: 3, fill: '#f43f5e' }}
                  activeDot={{ r: 5 }}
                  connectNulls
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="p-8 text-center text-xs text-[#ab9a86] bg-[#211312] rounded-xl border border-[#3b1b18]">
            Nenhum dado de RPE registrado nas últimas semanas.
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 pt-1 text-[11px] text-[#ab9a86]">
        <Activity className="w-4 h-4 text-[#d9ac3c] shrink-0" />
        <span>
          RPE 6-7: Moderado · RPE 8: Forte · RPE 9: Muito Difícil · RPE 10: Esforço Máximo (Pico de Fadiga).
        </span>
      </div>
    </div>
  );
};
