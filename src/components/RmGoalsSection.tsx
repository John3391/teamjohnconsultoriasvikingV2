import React, { useEffect, useMemo, useState } from 'react';
import { Student, TeamStore } from '../types';
import { iso, LIFTS } from '../utils/calc';
import { updateStudentInStore } from '../utils/storage';
import { appToast } from './AppDialogHost';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Cell,
  LabelList,
} from 'recharts';
import { Target, Edit3, Check, X, Sparkles } from 'lucide-react';

interface RmGoalsSectionProps {
  student: Student;
  readOnly: boolean;
  currentRms?: Record<string, number>;
  onUpdateStore: (newStore: TeamStore) => void;
}

interface RmGoalChartItem {
  lift: string;
  currentKg: number;
  targetKg: number;
  progressPct: number;
  remainingKg: number;
  reached: boolean;
  hasTarget: boolean;
  barColor: string;
  labelPct: string;
}

const LIFT_COLORS: Record<string, string> = {
  Agachamento: '#d9ac3c',
  Supino: '#e04f44',
  Terra: '#6fa8bf',
};

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: RmGoalChartItem }>;
}

const RmGoalsTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="bg-[#150c0c]/95 border border-[#d9ac3c]/75 rounded-xl p-3 shadow-xl min-w-[210px] text-xs space-y-1.5">
      <div className="border-b border-[#3b1b18] pb-1.5 flex items-center justify-between gap-3">
        <span className="font-cinzel font-bold text-[#f2e8d2]">{item.lift}</span>
        <span
          className={`font-semibold ${
            !item.hasTarget
              ? 'text-[#ab9a86]'
              : item.reached
              ? 'text-[#34d399]'
              : 'text-[#d9ac3c]'
          }`}
        >
          {!item.hasTarget ? 'Sem meta' : item.reached ? 'Meta atingida' : 'Em progresso'}
        </span>
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">1RM Atual</span>
        <span className="font-mono font-bold text-[#f2e8d2]">{item.currentKg} kg</span>
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Meta Alvo</span>
        <span className="font-mono font-bold text-[#d9ac3c]">
          {item.hasTarget ? `${item.targetKg} kg` : 'Não definida'}
        </span>
      </div>

      <div className="flex items-center justify-between gap-3 tabular-nums">
        <span className="text-[#ab9a86]">Progresso</span>
        <span
          className={`font-mono font-bold ${
            item.reached ? 'text-[#34d399]' : 'text-[#f2e8d2]'
          }`}
        >
          {item.hasTarget ? `${item.progressPct.toFixed(1)}%` : '—'}
        </span>
      </div>

      {item.hasTarget && (
        <div className="pt-1 border-t border-[#3b1b18]/70 text-[11px] text-[#ab9a86] tabular-nums">
          {item.remainingKg <= 0
            ? item.remainingKg === 0
              ? 'Alvo exato alcançado!'
              : `Meta superada em +${Math.abs(item.remainingKg)} kg`
            : `Faltam ${item.remainingKg} kg para atingir a meta`}
        </div>
      )}
    </div>
  );
};

export const RmGoalsSection: React.FC<RmGoalsSectionProps> = ({
  student,
  readOnly,
  currentRms,
  onUpdateStore,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [draftTargets, setDraftTargets] = useState<Record<string, string>>({
    Agachamento: '',
    Supino: '',
    Terra: '',
  });

  const getSavedTarget = (lift: string): number => {
    const raw = student.rmTargets?.[lift] ?? student.rmGoals?.[lift]?.target ?? 0;
    return Number.isFinite(Number(raw)) && Number(raw) > 0 ? Math.round(Number(raw) * 10) / 10 : 0;
  };

  const getCurrentRm = (lift: string): number => {
    const baseRm = Number(student.rm?.[lift]) || 0;
    const sessionRm = Number(currentRms?.[lift]) || 0;
    const effective = baseRm > 0 ? baseRm : sessionRm;
    return Math.round(effective * 10) / 10;
  };

  useEffect(() => {
    const nextDraft: Record<string, string> = {};
    LIFTS.forEach((lift) => {
      const target = getSavedTarget(lift);
      nextDraft[lift] = target > 0 ? String(target) : '';
    });
    setDraftTargets(nextDraft);
    setIsEditing(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [student.id, student.rmTargets, student.rmGoals]);

  const model = useMemo(() => {
    const items: RmGoalChartItem[] = LIFTS.map((lift) => {
      const currentKg = getCurrentRm(lift);
      const targetKg = getSavedTarget(lift);
      const hasTarget = targetKg > 0;
      const rawPct = hasTarget ? Math.round((currentKg / targetKg) * 1000) / 10 : 0;
      const reached = hasTarget && currentKg >= targetKg;
      const remainingKg = hasTarget ? Math.round((targetKg - currentKg) * 10) / 10 : 0;

      return {
        lift,
        currentKg,
        targetKg,
        progressPct: rawPct,
        remainingKg,
        reached,
        hasTarget,
        barColor: reached ? '#34d399' : LIFT_COLORS[lift] || '#d9ac3c',
        labelPct: hasTarget ? `${Math.round(rawPct)}%` : '—',
      };
    });

    const configured = items.filter((item) => item.hasTarget);
    const totalCurrent = Math.round(items.reduce((acc, i) => acc + i.currentKg, 0) * 10) / 10;
    const totalTarget = Math.round(items.reduce((acc, i) => acc + i.targetKg, 0) * 10) / 10;
    const avgPct =
      configured.length > 0
        ? Math.round(
            (configured.reduce((acc, i) => acc + i.progressPct, 0) / configured.length) * 10
          ) / 10
        : 0;
    const reachedCount = configured.filter((i) => i.reached).length;
    const maxPct = Math.max(100, ...items.map((i) => i.progressPct));
    const yStep = 25;
    const yAxisMax = maxPct <= 100 ? 100 : Math.ceil(maxPct / yStep) * yStep;
    const yTicks: number[] = [];
    for (let t = 0; t <= yAxisMax; t += yStep) {
      yTicks.push(t);
    }

    return {
      items,
      hasAnyTarget: configured.length > 0,
      configuredCount: configured.length,
      totalCurrent,
      totalTarget,
      avgPct,
      reachedCount,
      yAxisMax,
      yTicks,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [student.rm, student.rmTargets, student.rmGoals, currentRms]);

  const handleOpenEdit = () => {
    const nextDraft: Record<string, string> = {};
    LIFTS.forEach((lift) => {
      const existing = getSavedTarget(lift);
      nextDraft[lift] = existing > 0 ? String(existing) : '';
    });
    setDraftTargets(nextDraft);
    setIsEditing(true);
  };

  const handleSuggestTenPercent = () => {
    const nextDraft: Record<string, string> = {};
    LIFTS.forEach((lift) => {
      const current = getCurrentRm(lift);
      if (current > 0) {
        const suggested = Math.round((current * 1.1) / 2.5) * 2.5;
        nextDraft[lift] = String(suggested);
      } else {
        nextDraft[lift] = draftTargets[lift] || '';
      }
    });
    setDraftTargets(nextDraft);
  };

  const handleSaveTargets = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;

    const sanitized: Record<string, number> = {};
    for (const lift of LIFTS) {
      const raw = (draftTargets[lift] || '').trim().replace(',', '.');
      if (raw === '') {
        sanitized[lift] = 0;
        continue;
      }
      const parsed = Math.round(parseFloat(raw) * 10) / 10;
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1000) {
        appToast(`Informe um valor alvo válido (até 1000 kg) para ${lift}.`, 'error');
        return;
      }
      sanitized[lift] = parsed;
    }

    const nowDate = iso(new Date());
    const committed = updateStudentInStore(
      student.id,
      (s) => {
        const nextTargets: Record<string, number> = { ...(s.rmTargets || {}) };
        const nextGoals: NonNullable<Student['rmGoals']> = { ...(s.rmGoals || {}) };

        LIFTS.forEach((lift) => {
          const val = sanitized[lift] || 0;
          if (val > 0) {
            nextTargets[lift] = val;
            nextGoals[lift] = {
              ...(nextGoals[lift] || {}),
              target: val,
              updatedAt: nowDate,
            };
          } else {
            delete nextTargets[lift];
            delete nextGoals[lift];
          }
        });

        s.rmTargets = nextTargets;
        s.rmGoals = nextGoals;
      },
      { immediate: true }
    );

    onUpdateStore(committed);
    setIsEditing(false);
    appToast('Metas de RM salvas com sucesso!', 'success');
  };

  return (
    <div className="card-viking p-3.5 sm:p-5 space-y-4">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
            <Target className="w-5 h-5 text-[#d9ac3c] shrink-0" />
            <span>Metas de RM</span>
          </h3>
          <p className="text-xs text-[#ab9a86] mt-0.5">
            Progresso atual (%) comparado aos valores alvo de Agachamento, Supino e Terra
          </p>
        </div>

        {!readOnly && (
          <div className="flex items-center gap-2 self-start sm:self-auto">
            {isEditing ? (
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-3 py-2 min-h-[38px] rounded-xl bg-[#150c0c] border border-[#3b1b18] text-xs font-semibold text-[#ab9a86] hover:text-[#f2e8d2] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>Fechar</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleOpenEdit}
                className="px-3.5 py-2 min-h-[38px] rounded-xl bg-[#211312] border border-[#d9ac3c]/60 text-xs font-bold text-[#d9ac3c] hover:bg-[#d9ac3c] hover:text-[#17130a] transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{model.hasAnyTarget ? 'Editar Metas' : 'Definir Metas'}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Coach Target Editor Form */}
      {!readOnly && isEditing && (
        <form
          onSubmit={handleSaveTargets}
          className="p-3.5 sm:p-4 rounded-xl bg-[#150c0c] border border-[#d9ac3c]/40 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#f2e8d2]">
              Valores alvo para {student.name} (kg)
            </span>
            <button
              type="button"
              onClick={handleSuggestTenPercent}
              className="px-2.5 py-1.5 min-h-[32px] rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c]/70 text-[11px] font-semibold text-[#d9ac3c] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3 h-3" />
              <span>Sugerir +10%</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {LIFTS.map((lift) => {
              const current = getCurrentRm(lift);
              const draftVal = parseFloat((draftTargets[lift] || '').replace(',', '.'));
              const previewPct =
                Number.isFinite(draftVal) && draftVal > 0
                  ? Math.round((current / draftVal) * 1000) / 10
                  : null;

              return (
                <div key={lift} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <label
                      htmlFor={`rm-goal-input-${lift}`}
                      className="font-bold text-[#f2e8d2]"
                    >
                      {lift}
                    </label>
                    <span className="text-[11px] text-[#ab9a86] font-mono tabular-nums">
                      Atual: {current > 0 ? `${current} kg` : '—'}
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      id={`rm-goal-input-${lift}`}
                      type="number"
                      step="0.5"
                      min="0"
                      max="1000"
                      placeholder="Meta em kg"
                      value={draftTargets[lift] ?? ''}
                      onChange={(e) =>
                        setDraftTargets((prev) => ({
                          ...prev,
                          [lift]: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 pr-10 rounded-xl bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] outline-none text-sm font-mono tabular-nums text-[#f2e8d2]"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-[#ab9a86] pointer-events-none">
                      kg
                    </span>
                  </div>
                  <div className="text-[11px] text-[#ab9a86] font-mono tabular-nums min-h-[16px]">
                    {previewPct !== null ? `Progresso atual: ${previewPct}%` : 'Sem meta definida'}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="px-4 py-2 min-h-[38px] rounded-xl bg-[#211312] border border-[#3b1b18] text-xs font-semibold text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 min-h-[38px] rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Check className="w-4 h-4" />
              <span>Salvar Metas</span>
            </button>
          </div>
        </form>
      )}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
        <div className="px-3.5 py-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] block">Progresso Médio</span>
          <strong className="font-mono text-base font-bold text-[#d9ac3c]">
            {model.hasAnyTarget ? `${model.avgPct}%` : '—'}
          </strong>
        </div>

        <div className="px-3.5 py-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] block">Total Atual (SBD)</span>
          <strong className="font-mono text-base font-bold text-[#f2e8d2]">
            {model.totalCurrent > 0 ? `${model.totalCurrent} kg` : '—'}
          </strong>
        </div>

        <div className="px-3.5 py-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] block">Meta Total (SBD)</span>
          <strong className="font-mono text-base font-bold text-[#6fa8bf]">
            {model.totalTarget > 0 ? `${model.totalTarget} kg` : '—'}
          </strong>
        </div>

        <div className="px-3.5 py-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] block">Metas Atingidas</span>
          <strong
            className={`font-mono text-base font-bold ${
              model.reachedCount > 0 ? 'text-[#34d399]' : 'text-[#f2e8d2]'
            }`}
          >
            {model.hasAnyTarget ? `${model.reachedCount} / ${model.configuredCount}` : '0 / 3'}
          </strong>
        </div>
      </div>

      {/* Simple Bar Chart comparing Current Progress (%) vs Target (100%) */}
      <div className="pt-1">
        {model.hasAnyTarget ? (
          <ResponsiveContainer width="100%" height={260}>
            <BarChart
              data={model.items}
              margin={{ top: 24, right: 16, left: -4, bottom: 4 }}
              barCategoryGap="28%"
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" vertical={false} />
              <XAxis
                dataKey="lift"
                stroke="#ab9a86"
                fontSize={12}
                tickLine={false}
                axisLine={{ stroke: '#3b1b18' }}
              />
              <YAxis
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
                width={52}
                domain={[0, model.yAxisMax]}
                ticks={model.yTicks}
                allowDecimals={false}
                tickFormatter={(v) => `${v}%`}
              />
              <Tooltip
                content={<RmGoalsTooltip />}
                cursor={{ fill: 'rgba(217, 172, 60, 0.08)' }}
              />
              <ReferenceLine
                y={100}
                stroke="#34d399"
                strokeDasharray="6 4"
                strokeWidth={2}
                label={{
                  value: 'Meta 100%',
                  position: 'insideTopRight',
                  fill: '#34d399',
                  fontSize: 11,
                  fontWeight: 'bold',
                }}
              />
              <Bar
                dataKey="progressPct"
                name="Progresso Atual (%)"
                radius={[6, 6, 0, 0]}
                maxBarSize={72}
                isAnimationActive={false}
              >
                {model.items.map((entry) => (
                  <Cell
                    key={entry.lift}
                    fill={entry.hasTarget ? entry.barColor : '#3b1b18'}
                  />
                ))}
                <LabelList
                  dataKey="labelPct"
                  position="top"
                  fill="#f2e8d2"
                  fontSize={12}
                  fontWeight="bold"
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="p-8 text-center bg-[#150c0c] rounded-xl border border-[#3b1b18] space-y-3">
            <p className="text-sm text-[#ab9a86]">
              {readOnly
                ? 'O treinador ainda não definiu metas de RM para Agachamento, Supino e Terra.'
                : `Nenhuma meta de RM definida para ${student.name}.`}
            </p>
            {!readOnly && !isEditing && (
              <button
                type="button"
                onClick={handleOpenEdit}
                className="px-4 py-2 min-h-[40px] rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Target className="w-4 h-4" />
                <span>Definir metas de RM</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Per-Lift Numeric Breakdown */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs tabular-nums">
        {model.items.map((item) => (
          <div
            key={item.lift}
            className="px-3.5 py-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-cinzel font-bold text-[#f2e8d2]">{item.lift}</span>
              <span
                className={`text-[11px] font-semibold ${
                  !item.hasTarget
                    ? 'text-[#ab9a86]'
                    : item.reached
                    ? 'text-[#34d399]'
                    : 'text-[#d9ac3c]'
                }`}
              >
                {!item.hasTarget
                  ? 'Sem meta'
                  : item.reached
                  ? `Atingida (${item.progressPct}%)`
                  : `${item.progressPct}%`}
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-2 font-mono">
              <span className="text-[#f2e8d2] font-bold">{item.currentKg} kg</span>
              <span className="text-[#ab9a86]">
                Meta: {item.hasTarget ? `${item.targetKg} kg` : '—'}
              </span>
            </div>

            <div className="text-[11px] text-[#ab9a86]">
              {!item.hasTarget
                ? 'Aguardando definição do alvo'
                : item.remainingKg <= 0
                ? item.remainingKg === 0
                  ? 'Alvo exato atingido'
                  : `+${Math.abs(item.remainingKg)} kg acima da meta`
                : `Faltam ${item.remainingKg} kg`}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
