import React, { useMemo } from 'react';
import { Student, ExerciseLibraryItem } from '../types';
import { getExerciseLoad, formatDateBR } from '../utils/calc';
import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import { Activity } from 'lucide-react';

interface WeightRpeScatterChartProps {
  student: Student;
  lib: ExerciseLibraryItem[];
}

interface ScatterPoint {
  x: number; // weight in kg
  y: number; // rpe
  name: string;
  dateStr: string;
  setKey: string;
}

const getLiftColor = (name: string): string => {
  const lower = name.toLowerCase();
  if (lower.includes('agachamento') || lower.includes('squat')) return '#d9ac3c';
  if (lower.includes('supino') || lower.includes('bench')) return '#e04f44';
  if (lower.includes('terra') || lower.includes('deadlift')) return '#6fa8bf';
  return '#34d399';
};

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ScatterPoint }>;
}

const ScatterTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const p = payload[0]?.payload;
  if (!p) return null;

  return (
    <div className="bg-[#150c0c]/95 border border-[#d9ac3c]/75 rounded-xl p-3 shadow-xl min-w-[200px] text-xs space-y-1.5">
      <div className="border-b border-[#3b1b18] pb-1.5 flex items-center justify-between gap-3">
        <span className="font-cinzel font-bold text-[#f2e8d2] truncate">{p.name}</span>
        <span className="text-[11px] text-[#ab9a86] tabular-nums">{formatDateBR(p.dateStr)}</span>
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Carga Utilizada</span>
        <span className="font-mono font-bold text-[#d9ac3c]">{p.x} kg</span>
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">RPE Percebido</span>
        <span
          className={`font-mono font-bold ${
            p.y >= 9.5 ? 'text-[#c0261c]' : p.y >= 8.5 ? 'text-[#e8c056]' : 'text-[#34d399]'
          }`}
        >
          {p.y} ({p.y >= 9.5 ? 'Esforço Máximo' : p.y >= 8.5 ? 'Esforço Alto' : 'Esforço Moderado'})
        </span>
      </div>
    </div>
  );
};

export const WeightRpeScatterChart: React.FC<WeightRpeScatterChartProps> = ({ student, lib }) => {
  const scatterData = useMemo(() => {
    const points: ScatterPoint[] = [];

    (student.weeks || []).forEach((w, wIdx) => {
      const dateStr = w.fin || w.pub || `Semana ${wIdx + 1}`;
      (w.ex || []).forEach((x) => {
        const load = getExerciseLoad(student, x);
        if (load <= 0) return;

        const rpeMap = x.rpe || {};
        Object.entries(rpeMap).forEach(([setKey, rpeVal]) => {
          const numRpe = Number(rpeVal);
          if (Number.isFinite(numRpe) && numRpe > 0) {
            points.push({
              x: Math.round(load * 10) / 10,
              y: numRpe,
              name: x.n,
              dateStr: dateStr.slice(0, 10),
              setKey,
            });
          }
        });
      });
    });

    (student.logs || []).forEach((log) => {
      if (log.k && log.k > 0 && log.d) {
        const logRpe = (log as any).rpe;
        if (typeof logRpe === 'number' && logRpe > 0 && logRpe <= 10) {
          points.push({
            x: Math.round(log.k * 10) / 10,
            y: logRpe,
            name: log.l || 'Exercício',
            dateStr: String(log.d).slice(0, 10),
            setKey: 'log',
          });
        }
      }
    });

    return points;
  }, [student, lib]);

  return (
    <div className="card-viking p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
            <Activity className="w-5 h-5 text-[#d9ac3c] shrink-0" />
            <span>Dispersão: Carga Utilizada vs. RPE Percebido</span>
          </h3>
          <p className="text-xs text-[#ab9a86] mt-0.5">
            Correlação entre a carga aplicada nos treinos e o esforço percebido (RPE 6 a 10) nas últimas semanas
          </p>
        </div>
      </div>

      <div className="pt-2">
        {scatterData.length > 0 ? (
          <ResponsiveContainer width="100%" height={280}>
            <ScatterChart margin={{ top: 10, right: 16, left: -4, bottom: 10 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" />
              <XAxis
                type="number"
                dataKey="x"
                name="Carga"
                unit=" kg"
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
                domain={['auto', 'auto']}
              />
              <YAxis
                type="number"
                dataKey="y"
                name="RPE"
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
                domain={[6, 10]}
                ticks={[6, 7, 8, 9, 10]}
                width={32}
              />
              <Tooltip content={<ScatterTooltip />} />
              <Scatter name="Séries Executadas" data={scatterData} fill="#d9ac3c">
                {scatterData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={getLiftColor(entry.name)} />
                ))}
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
        ) : (
          <div className="p-8 text-center text-[#ab9a86] bg-[#211312] rounded-xl border border-[#3b1b18] text-xs">
            Nenhum registro de RPE por série encontrado nas últimas semanas. Conclua séries e registre o RPE para visualizar a dispersão de esforço.
          </div>
        )}
      </div>
    </div>
  );
};
