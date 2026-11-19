import React, { useMemo, useState, useEffect } from 'react';
import { HealthLogEntry, Student, TeamStore } from '../types';
import { formatDateBR, iso } from '../utils/calc';
import { updateStudentInStore } from '../utils/storage';
import { isDiarioLogEntry } from './DiarioBordo';
import { appConfirm, appToast } from './AppDialogHost';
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
import {
  Activity,
  Moon,
  Flame,
  Scale,
  Check,
  Trash2,
  AlertTriangle,
  TrendingUp,
  SlidersHorizontal,
} from 'lucide-react';

interface HealthDashboardSectionProps {
  store: TeamStore;
  student: Student;
  onUpdateStore: (newStore: TeamStore) => void;
}

type MetricFocus = 'both' | 'sleep' | 'fatigue';
type WeekRange = '4w' | '8w' | '12w' | 'all';

interface WeeklyCorrelationPoint {
  weekKey: string;
  weekLabel: string;
  weekRangeLabel: string;
  avgBw: number | null;
  bwDeltaKg: number | null;
  avgSleep: number | null;
  avgFatigue: number | null;
  bwSamples: number;
  healthSamples: number;
}

const getISOWeekMeta = (dateStr: string): { key: string; mondayISO: string; sundayISO: string } => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  const dayNum = dt.getUTCDay() || 7;
  // ISO week Thursday determines year/week
  const thursday = new Date(dt);
  thursday.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const year = thursday.getUTCFullYear();
  const weekNo = Math.ceil(((thursday.getTime() - Date.UTC(year, 0, 1)) / 864e5 + 1) / 7);

  const monday = new Date(dt);
  monday.setUTCDate(dt.getUTCDate() - (dayNum - 1));
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  return {
    key: `${year}-W${String(weekNo).padStart(2, '0')}`,
    mondayISO: monday.toISOString().slice(0, 10),
    sundayISO: sunday.toISOString().slice(0, 10),
  };
};

const formatShortDayMonth = (dateISO: string): string => {
  const parts = dateISO.split('-');
  if (parts.length !== 3) return dateISO;
  return `${parts[2]}/${parts[1]}`;
};

const computePearson = (xs: number[], ys: number[]): number | null => {
  if (xs.length < 3 || xs.length !== ys.length) return null;
  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const denom = Math.sqrt(denX * denY);
  if (denom === 0) return null;
  return Math.round((num / denom) * 100) / 100;
};

interface CustomTooltipPayloadItem {
  name?: string;
  value?: number | null;
  color?: string;
  payload?: WeeklyCorrelationPoint;
}

const HealthCorrelationTooltip: React.FC<{
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
}> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="bg-[#150c0c]/95 border border-[#d9ac3c]/70 rounded-xl p-3 shadow-xl min-w-[220px] text-xs space-y-1.5">
      <div className="border-b border-[#3b1b18] pb-1.5 flex items-center justify-between gap-2">
        <span className="font-bold text-[#f2e8d2]">{pt.weekLabel}</span>
        <span className="text-[11px] text-[#ab9a86] tabular-nums">{pt.weekRangeLabel}</span>
      </div>

      <div className="space-y-1 tabular-nums">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[#ab9a86]">Peso Médio:</span>
          <span className="font-mono font-bold text-[#34d399]">
            {pt.avgBw !== null ? `${pt.avgBw.toFixed(1)} kg` : '—'}
            {pt.bwDeltaKg !== null && (
              <span
                className={`ml-1.5 text-[11px] ${
                  pt.bwDeltaKg > 0
                    ? 'text-[#34d399]'
                    : pt.bwDeltaKg < 0
                    ? 'text-[#f87171]'
                    : 'text-[#ab9a86]'
                }`}
              >
                ({pt.bwDeltaKg > 0 ? '+' : ''}
                {pt.bwDeltaKg.toFixed(1)} kg)
              </span>
            )}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-[#ab9a86]">Sono Médio:</span>
          <span className="font-mono font-bold text-[#6fa8bf]">
            {pt.avgSleep !== null ? `${pt.avgSleep.toFixed(1)} / 10` : '—'}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-[#ab9a86]">Fadiga Média:</span>
          <span className="font-mono font-bold text-[#f87171]">
            {pt.avgFatigue !== null ? `${pt.avgFatigue.toFixed(1)} / 10` : '—'}
          </span>
        </div>
      </div>

      <div className="pt-1 border-t border-[#3b1b18]/60 text-[10px] text-[#ab9a86] tabular-nums">
        Registros: {pt.bwSamples} pesagem(ns) · {pt.healthSamples} check-in(s)
      </div>
    </div>
  );
};

export const HealthDashboardSection: React.FC<HealthDashboardSectionProps> = ({
  student,
  onUpdateStore,
}) => {
  const todayStr = iso(new Date());
  const [metricFocus, setMetricFocus] = useState<MetricFocus>('both');
  const [weekRange, setWeekRange] = useState<WeekRange>('8w');

  // Check-in form state
  const [checkDate, setCheckDate] = useState<string>(todayStr);
  const [sleepScore, setSleepScore] = useState<number>(7);
  const [fatigueScore, setFatigueScore] = useState<number>(4);
  const [checkBw, setCheckBw] = useState<string>(() => (student.bw ? String(student.bw) : ''));
  const [checkNotes, setCheckNotes] = useState<string>('');
  const [showCheckInForm, setShowCheckInForm] = useState<boolean>(false);

  const sortedHealthLogs = useMemo(() => {
    return [...(student.healthLogs || [])]
      .filter((item) => Boolean(item?.d))
      .sort((a, b) => b.d.localeCompare(a.d));
  }, [student.healthLogs]);

  // Sync check-in form when student or selected date changes
  useEffect(() => {
    const existing = (student.healthLogs || []).find((h) => h.d === checkDate);
    const bwForDate = (student.bwLogs || []).find((b) => b.d === checkDate)?.bw;
    if (existing) {
      setSleepScore(existing.sleep);
      setFatigueScore(existing.fatigue);
      setCheckBw(
        existing.bw !== undefined
          ? String(existing.bw)
          : bwForDate !== undefined
          ? String(bwForDate)
          : student.bw
          ? String(student.bw)
          : ''
      );
      setCheckNotes(existing.notes || '');
    } else {
      setSleepScore(7);
      setFatigueScore(4);
      setCheckBw(bwForDate !== undefined ? String(bwForDate) : student.bw ? String(student.bw) : '');
      setCheckNotes('');
    }
  }, [student.id, checkDate, student.healthLogs, student.bwLogs, student.bw]);

  // Build weekly correlation dataset combining bwLogs + healthLogs + DiarioBordo fallback
  const correlationModel = useMemo(() => {
    // 1. Merge bodyweight logs by date
    const bwByDate = new Map<string, number>();
    (student.healthLogs || []).forEach((h) => {
      if (h?.d && Number.isFinite(Number(h.bw)) && Number(h.bw) > 0) {
        bwByDate.set(h.d.slice(0, 10), Math.round(Number(h.bw) * 10) / 10);
      }
    });
    (student.bwLogs || []).forEach((b) => {
      if (b?.d && Number.isFinite(Number(b.bw)) && Number(b.bw) > 0) {
        bwByDate.set(b.d.slice(0, 10), Math.round(Number(b.bw) * 10) / 10);
      }
    });

    // 2. Merge sleep & fatigue logs (scale 1-10) by date
    const healthByDate = new Map<string, { sleep: number; fatigue: number }>();

    // Fallback from DiarioBordo (1-5 converted to 1-10)
    (student.logs || []).forEach((entry) => {
      if (!isDiarioLogEntry(entry) || !entry.d) return;
      const dateStr = entry.d.slice(0, 10);
      const sleep10 = Math.min(10, Math.max(1, (entry.sleepQuality ?? 3) * 2));
      const stressPart = entry.stressLevel ?? 3; // 1-5
      const fatiguePart = 6 - (entry.readiness ?? 3); // 1-5
      const fatigue10 = Math.min(10, Math.max(1, stressPart + fatiguePart));
      healthByDate.set(dateStr, { sleep: sleep10, fatigue: fatigue10 });
    });

    // Explicit healthLogs (1-10) override DiarioBordo fallback for the same date
    (student.healthLogs || []).forEach((h) => {
      if (!h?.d) return;
      const dateStr = h.d.slice(0, 10);
      const s = Math.min(10, Math.max(1, Math.round(Number(h.sleep) || 5)));
      const f = Math.min(10, Math.max(1, Math.round(Number(h.fatigue) || 5)));
      healthByDate.set(dateStr, { sleep: s, fatigue: f });
    });

    // 3. Bucket into ISO weeks
    const weekMap = new Map<
      string,
      {
        mondayISO: string;
        sundayISO: string;
        bwVals: number[];
        sleepVals: number[];
        fatigueVals: number[];
      }
    >();

    const ensureWeek = (dateISO: string) => {
      const meta = getISOWeekMeta(dateISO);
      let bucket = weekMap.get(meta.key);
      if (!bucket) {
        bucket = {
          mondayISO: meta.mondayISO,
          sundayISO: meta.sundayISO,
          bwVals: [],
          sleepVals: [],
          fatigueVals: [],
        };
        weekMap.set(meta.key, bucket);
      }
      return bucket;
    };

    bwByDate.forEach((bw, dateISO) => {
      ensureWeek(dateISO).bwVals.push(bw);
    });
    healthByDate.forEach((hl, dateISO) => {
      const b = ensureWeek(dateISO);
      b.sleepVals.push(hl.sleep);
      b.fatigueVals.push(hl.fatigue);
    });

    const sortedKeys = Array.from(weekMap.keys()).sort();
    let prevWeekBw: number | null = null;

    const allPoints: WeeklyCorrelationPoint[] = sortedKeys.map((wk) => {
      const b = weekMap.get(wk)!;
      const avgBw =
        b.bwVals.length > 0
          ? Math.round((b.bwVals.reduce((s, v) => s + v, 0) / b.bwVals.length) * 10) / 10
          : null;
      const bwDeltaKg =
        avgBw !== null && prevWeekBw !== null
          ? Math.round((avgBw - prevWeekBw) * 10) / 10
          : null;
      if (avgBw !== null) prevWeekBw = avgBw;

      const avgSleep =
        b.sleepVals.length > 0
          ? Math.round((b.sleepVals.reduce((s, v) => s + v, 0) / b.sleepVals.length) * 10) / 10
          : null;
      const avgFatigue =
        b.fatigueVals.length > 0
          ? Math.round((b.fatigueVals.reduce((s, v) => s + v, 0) / b.fatigueVals.length) * 10) / 10
          : null;

      return {
        weekKey: wk,
        weekLabel: `Sem ${formatShortDayMonth(b.mondayISO)}`,
        weekRangeLabel: `${formatShortDayMonth(b.mondayISO)}–${formatShortDayMonth(b.sundayISO)}`,
        avgBw,
        bwDeltaKg,
        avgSleep,
        avgFatigue,
        bwSamples: b.bwVals.length,
        healthSamples: b.sleepVals.length,
      };
    });

    const maxWeeksMap: Record<WeekRange, number> = {
      '4w': 4,
      '8w': 8,
      '12w': 12,
      all: allPoints.length || 999,
    };
    const visiblePoints =
      weekRange === 'all' ? allPoints : allPoints.slice(-maxWeeksMap[weekRange]);

    // Compute Y-axis bounds for bodyweight
    const bwNumbers = visiblePoints
      .map((p) => p.avgBw)
      .filter((v): v is number => v !== null);
    let bwMin: number | 'auto' = 'auto';
    let bwMax: number | 'auto' = 'auto';
    if (bwNumbers.length > 0) {
      const low = Math.min(...bwNumbers);
      const high = Math.max(...bwNumbers);
      const pad = Math.max(1.5, Math.round(((high - low) * 0.25 + 1) * 10) / 10);
      bwMin = Math.max(20, Math.floor(low - pad));
      bwMax = Math.ceil(high + pad);
    }

    // Latest metrics for KPIs & Coach Volume Adjustment Insight
    const latestWithBw = [...allPoints].reverse().find((p) => p.avgBw !== null) || null;
    const latestWithHealth = [...allPoints].reverse().find((p) => p.avgSleep !== null) || null;

    // Correlations across overlapping weeks
    const overlapBwSleep = allPoints.filter((p) => p.avgBw !== null && p.avgSleep !== null);
    const overlapBwFatigue = allPoints.filter((p) => p.avgBw !== null && p.avgFatigue !== null);
    const rBwSleep = computePearson(
      overlapBwSleep.map((p) => p.avgBw!),
      overlapBwSleep.map((p) => p.avgSleep!)
    );
    const rBwFatigue = computePearson(
      overlapBwFatigue.map((p) => p.avgBw!),
      overlapBwFatigue.map((p) => p.avgFatigue!)
    );

    // Coach Volume Adjustment Recommendation
    let volumeAdvice: {
      badge: string;
      title: string;
      description: string;
      tone: 'danger' | 'warn' | 'good' | 'neutral';
    } = {
      badge: 'Sem dados suficientes',
      title: 'Registre Sono e Fadiga (1–10)',
      description:
        'Adicione check-ins semanais de sono, fadiga e peso corporal para gerar recomendações automáticas de ajuste de volume.',
      tone: 'neutral',
    };

    if (latestWithHealth && latestWithHealth.avgSleep !== null && latestWithHealth.avgFatigue !== null) {
      const sleep = latestWithHealth.avgSleep;
      const fatigue = latestWithHealth.avgFatigue;
      const bwDrop = latestWithBw?.bwDeltaKg ?? 0;

      if (fatigue >= 7.5 || sleep <= 4.5 || (fatigue >= 6.5 && bwDrop <= -0.8)) {
        volumeAdvice = {
          badge: 'Reduzir Volume (-10% a -20%)',
          title: 'Alerta de Fadiga / Recuperação Baixa',
          description: `Na última semana registrada, fadiga média de ${fatigue.toFixed(1)}/10 e sono de ${sleep.toFixed(1)}/10${
            bwDrop <= -0.5 ? ` com queda de ${Math.abs(bwDrop).toFixed(1)} kg no peso` : ''
          }. Recomenda-se reduzir séries acessórias ou aplicar semana de Deload.`,
          tone: 'danger',
        };
      } else if (fatigue >= 6 || sleep < 6.5 || bwDrop <= -0.6) {
        volumeAdvice = {
          badge: 'Manter Volume Atual',
          title: 'Monitorar Sinais de Estresse',
          description: `Recuperação moderada (Sono ${sleep.toFixed(1)}/10 · Fadiga ${fatigue.toFixed(1)}/10). Mantenha o volume prescrito sem acréscimo de séries até estabilizar.`,
          tone: 'warn',
        };
      } else {
        volumeAdvice = {
          badge: 'Apto p/ Progredir Volume',
          title: 'Ótima Prontidão & Recuperação',
          description: `Sono reparador (${sleep.toFixed(1)}/10) e fadiga controlada (${fatigue.toFixed(1)}/10). Cenário favorável para progressão de carga ou acréscimo gradual de volume.`,
          tone: 'good',
        };
      }
    }

    return {
      allPoints,
      visiblePoints,
      bwMin,
      bwMax,
      latestBw: latestWithBw?.avgBw ?? (student.bw || null),
      latestBwDelta: latestWithBw?.bwDeltaKg ?? null,
      latestSleep: latestWithHealth?.avgSleep ?? null,
      latestFatigue: latestWithHealth?.avgFatigue ?? null,
      rBwSleep,
      rBwFatigue,
      volumeAdvice,
    };
  }, [student.bwLogs, student.healthLogs, student.logs, student.bw, weekRange]);

  const handleSaveHealthCheckIn = (e: React.FormEvent) => {
    e.preventDefault();
    const dateStr = checkDate || todayStr;
    const parsedBw = checkBw.trim()
      ? Math.round(parseFloat(checkBw.replace(',', '.')) * 10) / 10
      : undefined;

    if (
      parsedBw !== undefined &&
      (!Number.isFinite(parsedBw) || parsedBw < 25 || parsedBw > 350)
    ) {
      appToast('Informe um peso corporal válido entre 25 kg e 350 kg ou deixe em branco.', 'error');
      return;
    }

    const newEntry: HealthLogEntry = {
      d: dateStr,
      sleep: Math.min(10, Math.max(1, Math.round(sleepScore))),
      fatigue: Math.min(10, Math.max(1, Math.round(fatigueScore))),
      ...(parsedBw !== undefined ? { bw: parsedBw } : {}),
      ...(checkNotes.trim() ? { notes: checkNotes.trim() } : {}),
      updatedAt: new Date().toISOString(),
    };

    const committed = updateStudentInStore(
      student.id,
      (s) => {
        const nextHealth = [...(s.healthLogs || [])];
        const idx = nextHealth.findIndex((item) => item.d === dateStr);
        if (idx >= 0) {
          nextHealth[idx] = newEntry;
        } else {
          nextHealth.push(newEntry);
        }
        nextHealth.sort((a, b) => a.d.localeCompare(b.d));
        s.healthLogs = nextHealth;

        // Also keep bwLogs and current bw synced if weight was supplied
        if (parsedBw !== undefined) {
          const nextBwLogs = [...(s.bwLogs || [])];
          const bwIdx = nextBwLogs.findIndex((b) => b.d === dateStr);
          if (bwIdx >= 0) {
            nextBwLogs[bwIdx] = { d: dateStr, bw: parsedBw };
          } else {
            nextBwLogs.push({ d: dateStr, bw: parsedBw });
          }
          nextBwLogs.sort((a, b) => a.d.localeCompare(b.d));
          s.bwLogs = nextBwLogs;
          s.bw = nextBwLogs[nextBwLogs.length - 1]?.bw ?? parsedBw;
        }
      },
      { immediate: true }
    );

    if (committed) onUpdateStore(committed);
    appToast('Check-in de saúde salvo no painel semanal!', 'success');
    setShowCheckInForm(false);
  };

  const handleDeleteHealthLog = async (dateStr: string) => {
    const ok = await appConfirm(
      `Excluir registro de saúde do dia ${formatDateBR(dateStr)}?`,
      { title: 'Excluir Registro', confirmLabel: 'Excluir', danger: true }
    );
    if (!ok) return;

    const committed = updateStudentInStore(
      student.id,
      (s) => {
        s.healthLogs = (s.healthLogs || []).filter((item) => item.d !== dateStr);
      },
      { immediate: true }
    );
    if (committed) onUpdateStore(committed);
    appToast('Registro de saúde removido.', 'info');
  };

  const adviceStyleMap = {
    danger: {
      box: 'bg-[#c0261c]/12 border-[#c0261c]/60',
      badge: 'bg-[#c0261c] text-white',
      title: 'text-[#f87171]',
    },
    warn: {
      box: 'bg-amber-500/10 border-amber-500/50',
      badge: 'bg-amber-500 text-[#17130a]',
      title: 'text-amber-300',
    },
    good: {
      box: 'bg-emerald-500/10 border-emerald-500/50',
      badge: 'bg-emerald-500 text-[#07140d]',
      title: 'text-emerald-300',
    },
    neutral: {
      box: 'bg-[#150c0c] border-[#3b1b18]',
      badge: 'bg-[#211312] border border-[#3b1b18] text-[#ab9a86]',
      title: 'text-[#d9ac3c]',
    },
  }[correlationModel.volumeAdvice.tone];

  return (
    <section className="card-viking p-4 sm:p-5 space-y-4 border-[#d9ac3c]/50">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#3b1b18]">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40 shrink-0">
            <Activity className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
              Dash de Saúde · Peso, Sono & Fadiga
            </h3>
            <p className="text-xs text-[#ab9a86]">
              Correlação semanal entre peso corporal (kg) e recuperação (escala 1–10) para orientar ajustes de volume.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowCheckInForm((prev) => !prev)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center justify-center gap-1.5 shadow-md cursor-pointer whitespace-nowrap shrink-0"
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>{showCheckInForm ? 'Fechar Check-in' : 'Registrar Sono / Fadiga'}</span>
        </button>
      </div>

      {/* Collapsible 1-10 Check-in Form */}
      {showCheckInForm && (
        <form
          onSubmit={handleSaveHealthCheckIn}
          className="p-4 rounded-xl bg-[#150c0c] border border-[#d9ac3c]/50 space-y-4 animate-fade-in"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor={`health-date-${student.id}`} className="block text-xs font-semibold text-[#ab9a86]">
                Data do Registro
              </label>
              <input
                id={`health-date-${student.id}`}
                type="date"
                value={checkDate}
                max={todayStr}
                onChange={(e) => setCheckDate(e.target.value || todayStr)}
                className="w-full min-h-[44px] bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none tabular-nums"
                required
              />
            </div>

            <div className="space-y-1">
              <label htmlFor={`health-bw-${student.id}`} className="block text-xs font-semibold text-[#ab9a86]">
                Peso Corporal do Dia (kg · opcional)
              </label>
              <input
                id={`health-bw-${student.id}`}
                type="number"
                step="0.1"
                min={25}
                max={350}
                value={checkBw}
                onChange={(e) => setCheckBw(e.target.value)}
                placeholder="Ex: 82.4"
                className="w-full min-h-[44px] bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-sm font-bold text-[#34d399] focus:outline-none tabular-nums"
              />
            </div>
          </div>

          {/* Sleep 1-10 */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#f2e8d2] flex items-center gap-1.5">
                <Moon className="w-4 h-4 text-[#6fa8bf]" />
                <span>Qualidade do Sono (1 = Péssimo · 10 = Reparador)</span>
              </span>
              <strong className="text-[#6fa8bf] font-mono tabular-nums">{sleepScore}/10</strong>
            </div>
            <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
                const active = sleepScore === num;
                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setSleepScore(num)}
                    aria-pressed={active}
                    className={`min-h-[44px] rounded-xl border text-sm font-bold tabular-nums transition-all cursor-pointer ${
                      active
                        ? 'bg-[#6fa8bf] text-[#09151a] border-[#6fa8bf] shadow-md'
                        : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:border-[#6fa8bf]/60 hover:text-[#f2e8d2]'
                    }`}
                  >
                    {num}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fatigue 1-10 */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#f2e8d2] flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-[#f87171]" />
                <span>Nível de Fadiga (1 = Descansado · 10 = Exausto)</span>
              </span>
              <strong className="text-[#f87171] font-mono tabular-nums">{fatigueScore}/10</strong>
            </div>
            <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
                const active = fatigueScore === num;
                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setFatigueScore(num)}
                    aria-pressed={active}
                    className={`min-h-[44px] rounded-xl border text-sm font-bold tabular-nums transition-all cursor-pointer ${
                      active
                        ? num >= 7
                          ? 'bg-[#c0261c] text-white border-[#c0261c] shadow-md'
                          : num >= 5
                          ? 'bg-amber-500 text-[#17130a] border-amber-500 shadow-md'
                          : 'bg-emerald-500 text-[#07140d] border-emerald-500 shadow-md'
                        : 'bg-[#211312] border-[#3b1b18] text-[#ab9a86] hover:border-[#f87171]/60 hover:text-[#f2e8d2]'
                    }`}
                  >
                    {num}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor={`health-notes-${student.id}`} className="block text-xs font-semibold text-[#ab9a86]">
              Observação (opcional)
            </label>
            <input
              id={`health-notes-${student.id}`}
              type="text"
              maxLength={240}
              value={checkNotes}
              onChange={(e) => setCheckNotes(e.target.value)}
              placeholder="Ex: Acordei cansado, dor muscular tardia após agachamento"
              className="w-full min-h-[44px] bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCheckInForm(false)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-xs font-semibold text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center gap-1.5 shadow-md cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>Salvar Check-in</span>
            </button>
          </div>
        </form>
      )}

      {/* Weekly Summary KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
        <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] flex items-center gap-1">
            <Scale className="w-3.5 h-3.5 text-[#34d399]" />
            <span>Peso Médio (Sem.)</span>
          </span>
          <strong className="font-mono text-base sm:text-lg font-bold text-[#34d399] block mt-0.5">
            {correlationModel.latestBw !== null ? `${correlationModel.latestBw.toFixed(1)} kg` : '—'}
          </strong>
          {correlationModel.latestBwDelta !== null && (
            <span
              className={`text-[11px] font-semibold ${
                correlationModel.latestBwDelta > 0
                  ? 'text-[#34d399]'
                  : correlationModel.latestBwDelta < 0
                  ? 'text-[#f87171]'
                  : 'text-[#ab9a86]'
              }`}
            >
              {correlationModel.latestBwDelta > 0 ? '+' : ''}
              {correlationModel.latestBwDelta.toFixed(1)} kg vs sem. ant.
            </span>
          )}
        </div>

        <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] flex items-center gap-1">
            <Moon className="w-3.5 h-3.5 text-[#6fa8bf]" />
            <span>Sono Médio (1–10)</span>
          </span>
          <strong className="font-mono text-base sm:text-lg font-bold text-[#6fa8bf] block mt-0.5">
            {correlationModel.latestSleep !== null ? `${correlationModel.latestSleep.toFixed(1)} / 10` : '—'}
          </strong>
          <span className="text-[11px] text-[#ab9a86]">Última semana</span>
        </div>

        <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-[#f87171]" />
            <span>Fadiga Média (1–10)</span>
          </span>
          <strong className="font-mono text-base sm:text-lg font-bold text-[#f87171] block mt-0.5">
            {correlationModel.latestFatigue !== null ? `${correlationModel.latestFatigue.toFixed(1)} / 10` : '—'}
          </strong>
          <span className="text-[11px] text-[#ab9a86]">Última semana</span>
        </div>

        <div className="p-3 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          <span className="text-[11px] text-[#ab9a86] flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5 text-[#d9ac3c]" />
            <span>Correlação (r)</span>
          </span>
          <strong className="font-mono text-sm sm:text-base font-bold text-[#d9ac3c] block mt-0.5">
            {correlationModel.rBwFatigue !== null
              ? `Peso×Fad: ${correlationModel.rBwFatigue}`
              : correlationModel.rBwSleep !== null
              ? `Peso×Sono: ${correlationModel.rBwSleep}`
              : '—'}
          </strong>
          <span className="text-[11px] text-[#ab9a86]">
            {correlationModel.allPoints.length} sem. analisadas
          </span>
        </div>
      </div>

      {/* Volume Adjustment Insight for Coach */}
      <div className={`p-3.5 rounded-xl border space-y-1.5 ${adviceStyleMap.box}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={`text-xs font-bold flex items-center gap-1.5 ${adviceStyleMap.title}`}>
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{correlationModel.volumeAdvice.title}</span>
          </span>
          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${adviceStyleMap.badge}`}>
            {correlationModel.volumeAdvice.badge}
          </span>
        </div>
        <p className="text-xs text-[#f2e8d2]/90 leading-relaxed">
          {correlationModel.volumeAdvice.description}
        </p>
      </div>

      {/* Filter Controls for Weekly Correlation Chart */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          {(
            [
              ['both', 'Sono + Fadiga'],
              ['sleep', 'Só Sono'],
              ['fatigue', 'Só Fadiga'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setMetricFocus(key)}
              className={`px-2.5 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                metricFocus === key
                  ? 'bg-[#d9ac3c] text-[#17130a]'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
          {(
            [
              ['4w', '4 Sem'],
              ['8w', '8 Sem'],
              ['12w', '12 Sem'],
              ['all', 'Tudo'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setWeekRange(key)}
              className={`px-2.5 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                weekRange === key
                  ? 'bg-[#34d399] text-[#07140d]'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Dual-Axis Weekly Correlation Chart */}
      <div className="pt-1">
        {correlationModel.visiblePoints.length > 0 ? (
          <ResponsiveContainer width="100%" height={280}>
            <LineChart
              data={correlationModel.visiblePoints}
              margin={{ top: 10, right: 8, left: -10, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#3b1b18" />
              <XAxis
                dataKey="weekLabel"
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
                minTickGap={14}
              />
              <YAxis
                yAxisId="bw"
                orientation="left"
                stroke="#34d399"
                fontSize={11}
                tickLine={false}
                width={48}
                domain={[correlationModel.bwMin, correlationModel.bwMax]}
                unit="kg"
              />
              <YAxis
                yAxisId="health"
                orientation="right"
                stroke="#ab9a86"
                fontSize={11}
                tickLine={false}
                width={38}
                domain={[0, 10]}
                ticks={[0, 2, 4, 6, 8, 10]}
              />
              <Tooltip content={<HealthCorrelationTooltip />} />
              <Legend wrapperStyle={{ paddingTop: '8px', fontSize: '12px', fontWeight: 'bold' }} />

              {(metricFocus === 'both' || metricFocus === 'fatigue') && (
                <ReferenceLine
                  yAxisId="health"
                  y={7}
                  stroke="#c0261c"
                  strokeDasharray="4 4"
                  strokeOpacity={0.55}
                />
              )}

              <Line
                yAxisId="bw"
                type="monotone"
                dataKey="avgBw"
                name="Peso Corporal (kg)"
                stroke="#34d399"
                strokeWidth={3}
                dot={{ fill: '#34d399', r: 4 }}
                activeDot={{ r: 6.5 }}
                connectNulls
                isAnimationActive={false}
              />

              {(metricFocus === 'both' || metricFocus === 'sleep') && (
                <Line
                  yAxisId="health"
                  type="monotone"
                  dataKey="avgSleep"
                  name="Sono (1–10)"
                  stroke="#6fa8bf"
                  strokeWidth={2.5}
                  dot={{ fill: '#6fa8bf', r: 3.5 }}
                  activeDot={{ r: 6 }}
                  connectNulls
                  isAnimationActive={false}
                />
              )}

              {(metricFocus === 'both' || metricFocus === 'fatigue') && (
                <Line
                  yAxisId="health"
                  type="monotone"
                  dataKey="avgFatigue"
                  name="Fadiga (1–10)"
                  stroke="#f87171"
                  strokeWidth={2.5}
                  dot={{ fill: '#f87171', r: 3.5 }}
                  activeDot={{ r: 6 }}
                  connectNulls
                  isAnimationActive={false}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="p-6 text-center text-xs text-[#ab9a86] bg-[#150c0c] rounded-xl border border-[#3b1b18]">
            Nenhum dado semanal de peso corporal, sono ou fadiga registrado ainda. Clique em{' '}
            <strong className="text-[#d9ac3c]">Registrar Sono / Fadiga</strong> para iniciar o acompanhamento.
          </div>
        )}
      </div>

      {/* Recent Health Check-ins List */}
      {sortedHealthLogs.length > 0 && (
        <div className="pt-3 border-t border-[#3b1b18]/70 space-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#ab9a86] block">
            Últimos Check-ins de Saúde ({sortedHealthLogs.length})
          </span>
          <div className="divide-y divide-[#3b1b18]/50">
            {sortedHealthLogs.slice(0, 5).map((entry) => (
              <div
                key={entry.d}
                className="py-2 flex items-center justify-between gap-2 text-xs tabular-nums"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <strong className="text-[#f2e8d2]">{formatDateBR(entry.d)}</strong>
                    <span className="text-[#6fa8bf] font-semibold">Sono {entry.sleep}/10</span>
                    <span className="text-[#f87171] font-semibold">Fadiga {entry.fatigue}/10</span>
                    {entry.bw !== undefined && (
                      <span className="text-[#34d399] font-semibold">{entry.bw} kg</span>
                    )}
                  </div>
                  {entry.notes && (
                    <p className="text-[11px] text-[#ab9a86] break-words">{entry.notes}</p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleDeleteHealthLog(entry.d)}
                  className="p-2 rounded-lg text-[#c0261c] hover:bg-[#c0261c]/15 cursor-pointer shrink-0"
                  title="Excluir registro de saúde"
                  aria-label={`Excluir registro de saúde de ${formatDateBR(entry.d)}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
