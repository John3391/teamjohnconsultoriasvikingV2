import React, { useState, useRef, useMemo } from 'react';
import { Student, TeamStore } from '../types';
import { LIFTS, formatDateBR, iso } from '../utils/calc';
import {
  extractUnifiedExerciseSessions,
  resolveWeekReferenceDate,
} from '../utils/performance';
import {
  X,
  FileDown,
  Loader2,
  Trophy,
  TrendingUp,
  Activity,
  Flame,
  Calendar,
  Dumbbell,
  Sparkles,
  BarChart2,
  Layers,
} from 'lucide-react';
import { exportHtmlElementToPDF } from '../utils/pdf';
import { appToast } from './AppDialogHost';

interface MonthlyPerformanceReportModalProps {
  isOpen: boolean;
  store: TeamStore;
  onClose: () => void;
}

export interface StudentProgressMetric {
  student: Student;
  rank: number;
  startLoadKg: number;
  currentLoadKg: number;
  gainKg: number;
  gainPct: number;
  bestLift: {
    lift: string;
    start: number;
    current: number;
    gainKg: number;
    gainPct: number;
  } | null;
  totalRpeSets: number;
  avgRpe: number | null;
  avgPrescribedRpe: number | null;
  rpeDiff: number | null;
  rpeZoneCounts: {
    moderate: number;
    optimal: number;
    maximal: number;
  };
  rpeZones: {
    moderate: number; // RPE < 7.5
    optimal: number; // 7.5 <= RPE <= 9
    maximal: number; // RPE > 9
  };
  totalSetsDone: number;
  evaluation: 'excelente' | 'otimo' | 'consistente' | 'fadiga';
  evaluationText: string;
}

export const MonthlyPerformanceReportModal: React.FC<MonthlyPerformanceReportModalProps> = ({
  isOpen,
  store,
  onClose,
}) => {
  const [selectedPeriod, setSelectedPeriod] = useState<'current_month' | 'last_30_days' | 'previous_month'>('current_month');
  const [selectedModality, setSelectedModality] = useState<string>('all');
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const pdfRef = useRef<HTMLDivElement>(null);

  const now = new Date();
  const currentMonthName = now.toLocaleString('pt-BR', { month: 'long' });
  const capitalizedMonth = currentMonthName.charAt(0).toUpperCase() + currentMonthName.slice(1);
  const currentYear = now.getFullYear();

  // Period Label description
  const periodLabel = useMemo(() => {
    if (selectedPeriod === 'current_month') {
      return `${capitalizedMonth} de ${currentYear}`;
    } else if (selectedPeriod === 'last_30_days') {
      return 'Últimos 30 Dias';
    } else {
      const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const prevName = prev.toLocaleString('pt-BR', { month: 'long' });
      return `${prevName.charAt(0).toUpperCase() + prevName.slice(1)} de ${prev.getFullYear()}`;
    }
  }, [selectedPeriod, capitalizedMonth, currentYear]);

  // Period Date Window [startISO, endISO]
  const dateWindow = useMemo(() => {
    const today = new Date();
    const y = today.getFullYear();
    const m = today.getMonth();
    const pad = (n: number) => String(n).padStart(2, '0');

    if (selectedPeriod === 'current_month') {
      return {
        startISO: `${y}-${pad(m + 1)}-01`,
        endISO: iso(today),
      };
    }
    if (selectedPeriod === 'previous_month') {
      const prevStart = new Date(y, m - 1, 1);
      const prevEnd = new Date(y, m, 0);
      return {
        startISO: iso(prevStart),
        endISO: iso(prevEnd),
      };
    }
    // last_30_days
    const start = new Date(today);
    start.setDate(start.getDate() - 30);
    return {
      startISO: iso(start),
      endISO: iso(today),
    };
  }, [selectedPeriod]);

  const availableModalities = useMemo(() => {
    return Array.from(new Set(store.students.map((s) => s.mod).filter(Boolean))).sort();
  }, [store.students]);

  // Compute metrics for each student based on the selected period
  const metrics: StudentProgressMetric[] = useMemo(() => {
    const list: StudentProgressMetric[] = [];
    const { startISO, endISO } = dateWindow;

    store.students.forEach((student) => {
      if (selectedModality !== 'all' && student.mod !== selectedModality) return;

      const unifiedSessions = extractUnifiedExerciseSessions(student, store.lib);

      // 1. Analyze real 1RM & load progression across unified sessions
      let totalStart = 0;
      let totalCurrent = 0;
      let bestLiftRecord: StudentProgressMetric['bestLift'] = null;

      LIFTS.forEach((lift) => {
        const liftSessions = unifiedSessions.filter((s) => s.liftName === lift);
        const inWindow = liftSessions.filter(
          (s) => s.dateISO >= startISO && s.dateISO <= endISO
        );
        const priorSessions = liftSessions.filter((s) => s.dateISO < startISO);

        const registeredRm = student.rm[lift] || 0;
        const latestWindowE1 =
          inWindow.length > 0 ? Math.round(inWindow[inWindow.length - 1].e1rm) : null;
        const latestOverallE1 =
          liftSessions.length > 0
            ? Math.round(liftSessions[liftSessions.length - 1].e1rm)
            : null;

        const curRm =
          latestWindowE1 !== null
            ? Math.max(registeredRm, latestWindowE1)
            : registeredRm || latestOverallE1 || 0;

        let startVal = curRm;
        if (priorSessions.length > 0 && inWindow.length > 0) {
          startVal = Math.round(priorSessions[priorSessions.length - 1].e1rm);
        } else if (inWindow.length >= 2) {
          startVal = Math.round(inWindow[0].e1rm);
        } else if (liftSessions.length >= 2 && selectedPeriod === 'last_30_days') {
          startVal = Math.round(liftSessions[0].e1rm);
        }

        const diffKg = Math.round((curRm - startVal) * 10) / 10;
        const diffPct = startVal > 0 ? Math.round((diffKg / startVal) * 1000) / 10 : 0;

        totalStart += startVal;
        totalCurrent += curRm;

        if (curRm > 0 && (!bestLiftRecord || diffKg > bestLiftRecord.gainKg)) {
          bestLiftRecord = {
            lift,
            start: startVal,
            current: curRm,
            gainKg: diffKg,
            gainPct: diffPct,
          };
        }
      });

      const totalGainKg = Math.round((totalCurrent - totalStart) * 10) / 10;
      const totalGainPct =
        totalStart > 0 ? Math.round((totalGainKg / totalStart) * 1000) / 10 : 0;

      // 2. Analyze real RPE & completed set metrics from student.weeks filtered by period
      let rpeSum = 0;
      let rpeCount = 0;
      let prescribedRpeSum = 0;
      let prescribedCount = 0;
      let setsDoneCount = 0;

      let rpeModCount = 0;
      let rpeOptCount = 0;
      let rpeMaxCount = 0;

      (student.weeks || []).forEach((w, wIdx) => {
        const weekRefDate = resolveWeekReferenceDate(student, w, wIdx);
        const weekInWindow = weekRefDate >= startISO && weekRefDate <= endISO;

        (w.ex || []).forEach((x) => {
          const exDate =
            x.ku && /^\d{4}-\d{2}-\d{2}/.test(String(x.ku))
              ? String(x.ku).slice(0, 10)
              : weekRefDate;
          const inWindow = exDate >= startISO && exDate <= endISO;

          // Include if exercise date falls in window OR week itself falls in window
          if (!inWindow && !weekInWindow) return;

          if (x.dn) {
            Object.values(x.dn).forEach((done) => {
              if (done) setsDoneCount++;
            });
          }
          if (x.rpe) {
            Object.values(x.rpe).forEach((val) => {
              const numVal = Number(val);
              if (Number.isFinite(numVal) && numVal > 0) {
                rpeSum += numVal;
                rpeCount++;
                if (numVal < 7.5) rpeModCount++;
                else if (numVal <= 9.0) rpeOptCount++;
                else rpeMaxCount++;
              }
            });
          }
          if (x.r && x.r > 0) {
            prescribedRpeSum += x.r;
            prescribedCount++;
          }
        });
      });

      // Averages (never fabricate fake defaults when 0 RPE records exist)
      const avgRpe = rpeCount > 0 ? Math.round((rpeSum / rpeCount) * 10) / 10 : null;
      const avgPrescribed =
        prescribedCount > 0 ? Math.round((prescribedRpeSum / prescribedCount) * 10) / 10 : null;
      const rpeDiff =
        avgRpe !== null && avgPrescribed !== null
          ? Math.round((avgRpe - avgPrescribed) * 10) / 10
          : null;

      const totalZones = rpeModCount + rpeOptCount + rpeMaxCount;
      const rpeZones =
        totalZones > 0
          ? {
              moderate: Math.round((rpeModCount / totalZones) * 100),
              optimal: Math.round((rpeOptCount / totalZones) * 100),
              maximal: Math.max(
                0,
                100 -
                  Math.round((rpeModCount / totalZones) * 100) -
                  Math.round((rpeOptCount / totalZones) * 100)
              ),
            }
          : { moderate: 0, optimal: 0, maximal: 0 };

      // Evaluation
      let evaluation: StudentProgressMetric['evaluation'] = 'consistente';
      let evaluationText = 'Evolução constante com esforço equilibrado.';
      if (totalGainPct >= 5 && (rpeDiff === null || Math.abs(rpeDiff) <= 0.5)) {
        evaluation = 'excelente';
        evaluationText =
          'Destaque absoluto: alto ganho de carga com RPE perfeitamente calibrado.';
      } else if (totalGainPct >= 3) {
        evaluation = 'otimo';
        evaluationText = 'Progresso sólido e superação de cargas acima da média.';
      } else if (rpeDiff !== null && rpeDiff > 0.8) {
        evaluation = 'fadiga';
        evaluationText =
          'Atenção: esforço percebido muito acima do prescrito. Avaliar deload.';
      }

      list.push({
        student,
        rank: 0,
        startLoadKg: totalStart,
        currentLoadKg: totalCurrent,
        gainKg: totalGainKg,
        gainPct: totalGainPct,
        bestLift: bestLiftRecord,
        totalRpeSets: rpeCount,
        avgRpe,
        avgPrescribedRpe: avgPrescribed,
        rpeDiff,
        rpeZoneCounts: {
          moderate: rpeModCount,
          optimal: rpeOptCount,
          maximal: rpeMaxCount,
        },
        rpeZones,
        totalSetsDone: setsDoneCount,
        evaluation,
        evaluationText,
      });
    });

    // Sort by gain percentage descending, then by gain Kg, then sets done
    list.sort((a, b) => {
      if (b.gainPct !== a.gainPct) return b.gainPct - a.gainPct;
      if (b.gainKg !== a.gainKg) return b.gainKg - a.gainKg;
      return b.totalSetsDone - a.totalSetsDone;
    });

    list.forEach((item, index) => {
      item.rank = index + 1;
    });

    return list;
  }, [store.students, store.lib, dateWindow, selectedPeriod, selectedModality]);

  // Clan summary KPIs
  const clanKpis = useMemo(() => {
    const totalStudents = metrics.length;
    if (totalStudents === 0) {
      return {
        topStudent: null,
        avgClanRpe: null as number | null,
        avgClanGainKg: 0,
        avgClanGainPct: 0,
        totalRpeSets: 0,
        consistentStudent: null,
        clanRpeZones: { moderate: 0, optimal: 0, maximal: 0, total: 0 },
      };
    }

    const topStudent = metrics[0] || null;
    const withRpe = metrics.filter((m): m is StudentProgressMetric & { avgRpe: number } => m.avgRpe !== null);
    const avgClanRpe =
      withRpe.length > 0
        ? Math.round((withRpe.reduce((acc, m) => acc + m.avgRpe, 0) / withRpe.length) * 10) / 10
        : null;
    const avgClanGainKg =
      Math.round((metrics.reduce((acc, m) => acc + m.gainKg, 0) / totalStudents) * 10) / 10;
    const avgClanGainPct =
      Math.round((metrics.reduce((acc, m) => acc + m.gainPct, 0) / totalStudents) * 10) / 10;
    const totalRpeSets = metrics.reduce((acc, m) => acc + m.totalRpeSets, 0);

    const modSum = metrics.reduce((acc, m) => acc + m.rpeZoneCounts.moderate, 0);
    const optSum = metrics.reduce((acc, m) => acc + m.rpeZoneCounts.optimal, 0);
    const maxSum = metrics.reduce((acc, m) => acc + m.rpeZoneCounts.maximal, 0);
    const zoneTotal = modSum + optSum + maxSum;

    const clanRpeZones =
      zoneTotal > 0
        ? {
            moderate: Math.round((modSum / zoneTotal) * 100),
            optimal: Math.round((optSum / zoneTotal) * 100),
            maximal: Math.max(
              0,
              100 - Math.round((modSum / zoneTotal) * 100) - Math.round((optSum / zoneTotal) * 100)
            ),
            total: zoneTotal,
          }
        : { moderate: 0, optimal: 0, maximal: 0, total: 0 };

    const withDiff = metrics.filter(
      (m): m is StudentProgressMetric & { rpeDiff: number } => m.rpeDiff !== null
    );
    const sortedByRpeAccuracy = [...withDiff].sort(
      (a, b) => Math.abs(a.rpeDiff) - Math.abs(b.rpeDiff)
    );
    const consistentStudent = sortedByRpeAccuracy[0] || null;

    return {
      topStudent,
      avgClanRpe,
      avgClanGainKg,
      avgClanGainPct,
      totalRpeSets,
      consistentStudent,
      clanRpeZones,
    };
  }, [metrics]);

  // Export report to PDF via sanitized multi-page exporter
  const handleGeneratePDF = async () => {
    if (!pdfRef.current) return;
    setIsGeneratingPDF(true);
    try {
      const dateStr = iso(new Date());
      const periodFileStr = selectedPeriod === 'current_month' ? 'mes_atual' : selectedPeriod;
      const result = await exportHtmlElementToPDF({
        element: pdfRef.current,
        filename: `relatorio_mensal_rpe_evolucao_${periodFileStr}_${dateStr}.pdf`,
        backgroundColor: '#0a0606',
        marginMm: 6,
        windowWidth: 900,
        imageType: 'JPEG',
      });
      if (result.method !== 'cancelled') {
        appToast(
          result.method === 'shared'
            ? 'Relatório mensal pronto para salvar ou compartilhar!'
            : 'Relatório mensal exportado em PDF com sucesso!',
          'success'
        );
      }
    } catch (err) {
      console.error('Erro ao gerar relatório em PDF:', err);
      appToast('Ocorreu um erro ao gerar o arquivo PDF.', 'error');
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto animate-fade-in">
      <div className="card-viking p-5 md:p-7 max-w-5xl w-full border-[#d9ac3c] shadow-2xl relative my-4 sm:my-6 max-h-[92dvh] flex flex-col">
        {/* Modal Top Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#3b1b18] flex-none">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40">
              <BarChart2 className="w-6 h-6" />
            </div>
            <div>
              <h2 className="font-cinzel text-lg md:text-xl font-bold text-[#d9ac3c] flex items-center gap-2">
                <span>Relatório Mensal de RPE & Evolução de Carga</span>
              </h2>
              <p className="text-xs text-[#ab9a86]">
                Comparativo automático do esforço percebido (RPE) e ganhos de força com destaque aos maiores progressos.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleGeneratePDF}
              disabled={isGeneratingPDF}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center gap-2 shadow-lg disabled:opacity-50 cursor-pointer transition-all"
            >
              {isGeneratingPDF ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Gerando PDF...</span>
                </>
              ) : (
                <>
                  <FileDown className="w-4 h-4" />
                  <span>Baixar Relatório (PDF)</span>
                </>
              )}
            </button>

            <button
              onClick={onClose}
              className="p-2 rounded-xl border border-[#3b1b18] text-[#ab9a86] hover:text-white hover:border-[#d9ac3c] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filter Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-b border-[#3b1b18] text-xs flex-none">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[#ab9a86] font-semibold flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-[#d9ac3c]" /> Período:
            </span>
            <div className="flex gap-1">
              {[
                { id: 'current_month', label: `Mês Atual (${capitalizedMonth})` },
                { id: 'last_30_days', label: 'Últimos 30 Dias' },
                { id: 'previous_month', label: 'Mês Anterior' },
              ].map((p) => (
                <button
                  key={p.id}
                  onClick={() => setSelectedPeriod(p.id as any)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    selectedPeriod === p.id
                      ? 'bg-[#d9ac3c] text-black shadow'
                      : 'bg-[#211312] text-[#ab9a86] border border-[#3b1b18] hover:text-[#f2e8d2]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[#ab9a86] font-semibold">Modalidade:</span>
            <select
              value={selectedModality}
              onChange={(e) => setSelectedModality(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-xs font-semibold focus:border-[#d9ac3c] outline-none cursor-pointer"
            >
              <option value="all">Todas as Modalidades</option>
              {availableModalities.map((mod) => (
                <option key={mod} value={mod}>
                  {mod}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Scrollable Live Preview Area */}
        <div className="flex-1 overflow-y-auto pr-1 py-4 space-y-6">
          {/* KPI Summary Cards Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-[#1c1010] border border-[#d9ac3c]/50 text-center relative overflow-hidden">
              <div className="absolute top-1 right-2 text-xs">🥇</div>
              <span className="text-[11px] text-[#ab9a86] uppercase font-bold block">Maior Progresso</span>
              <b className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] block mt-1 truncate">
                {clanKpis.topStudent ? clanKpis.topStudent.student.name : 'N/A'}
              </b>
              <span className="text-[11px] text-emerald-400 font-bold">
                {clanKpis.topStudent
                  ? `${clanKpis.topStudent.gainKg >= 0 ? '+' : ''}${clanKpis.topStudent.gainKg}kg (${clanKpis.topStudent.gainPct >= 0 ? '+' : ''}${clanKpis.topStudent.gainPct}%)`
                  : '-'}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-[#1c1010] border border-[#3b1b18] text-center">
              <span className="text-[11px] text-[#ab9a86] uppercase font-bold flex items-center justify-center gap-1">
                <Flame className="w-3.5 h-3.5 text-amber-400" /> RPE Médio Clã
              </span>
              <b className="font-cinzel text-2xl font-bold text-amber-400 block mt-0.5">
                {clanKpis.avgClanRpe !== null ? clanKpis.avgClanRpe : '—'}
              </b>
              <span className="text-[10px] text-[#ab9a86]">
                {clanKpis.avgClanRpe !== null ? 'intensidade percebida' : 'sem registros no período'}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-[#1c1010] border border-[#3b1b18] text-center">
              <span className="text-[11px] text-[#ab9a86] uppercase font-bold flex items-center justify-center gap-1">
                <TrendingUp className="w-3.5 h-3.5 text-emerald-400" /> Ganho Médio
              </span>
              <b className="font-cinzel text-2xl font-bold text-emerald-400 block mt-0.5">
                {clanKpis.avgClanGainKg >= 0 ? '+' : ''}{clanKpis.avgClanGainKg} kg
              </b>
              <span className="text-[10px] text-emerald-400/80 font-semibold">
                {clanKpis.avgClanGainPct >= 0 ? '+' : ''}{clanKpis.avgClanGainPct}% de evolução média
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-[#1c1010] border border-[#3b1b18] text-center">
              <span className="text-[11px] text-[#ab9a86] uppercase font-bold flex items-center justify-center gap-1">
                <Layers className="w-3.5 h-3.5 text-[#6fa8bf]" /> Séries Monitoradas
              </span>
              <b className="font-cinzel text-2xl font-bold text-[#6fa8bf] block mt-0.5">
                {clanKpis.totalRpeSets}
              </b>
              <span className="text-[10px] text-[#ab9a86]">séries com registro de RPE</span>
            </div>
          </div>

          {/* Destaques do Mês (Podium & Top Performers) */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Trophy className="w-5 h-5 text-[#d9ac3c]" />
              <h3 className="font-cinzel text-base font-bold text-[#d9ac3c]">
                Guerreiros com Maior Progresso no Período
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {metrics.slice(0, 3).map((m, idx) => {
                const medalColors = [
                  { border: 'border-[#d9ac3c]', bg: 'bg-[#291e0a]/80', badge: 'bg-[#d9ac3c] text-black', icon: '🥇' },
                  { border: 'border-slate-400', bg: 'bg-[#1b1c21]/80', badge: 'bg-slate-300 text-black', icon: '🥈' },
                  { border: 'border-amber-700', bg: 'bg-[#211612]/80', badge: 'bg-amber-700 text-white', icon: '🥉' },
                ][idx];

                return (
                  <div
                    key={m.student.id}
                    className={`card-viking p-4 border ${medalColors.border} ${medalColors.bg} flex flex-col justify-between`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-black ${medalColors.badge}`}>
                          {medalColors.icon} {idx + 1}º Lugar
                        </span>
                        <span className="text-[11px] text-[#ab9a86] font-semibold">{m.student.mod}</span>
                      </div>

                      <div className="flex items-center gap-3 mb-3">
                        <div className="w-12 h-12 rounded-full border-2 border-[#d9ac3c] bg-[#160d0d] overflow-hidden flex items-center justify-center font-cinzel text-lg font-bold text-[#d9ac3c] flex-none">
                          {m.student.photo ? (
                            <img src={m.student.photo} alt={m.student.name} className="w-full h-full object-cover" />
                          ) : (
                            m.student.name[0] || '?'
                          )}
                        </div>
                        <div>
                          <h4 className="font-cinzel text-sm font-bold text-[#f2e8d2] leading-tight">
                            {m.student.name}
                          </h4>
                          <span className="text-xs text-emerald-400 font-bold block mt-0.5">
                            +{m.gainKg} kg (+{m.gainPct}%)
                          </span>
                        </div>
                      </div>

                      {/* Best Lift Details */}
                      {m.bestLift && (
                        <div className="p-2.5 rounded-lg bg-[#140b0b] border border-[#3b1b18] text-xs space-y-1 mb-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[#ab9a86] flex items-center gap-1 font-semibold">
                              <Dumbbell className="w-3.5 h-3.5 text-[#d9ac3c]" /> Maior Salto:
                            </span>
                            <span className="font-bold text-[#f2e8d2]">{m.bestLift.lift}</span>
                          </div>
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[#ab9a86]">
                              {m.bestLift.start}kg ➔ <strong className="text-[#d9ac3c]">{m.bestLift.current}kg</strong>
                            </span>
                            <span className="text-emerald-400 font-bold">
                              +{m.bestLift.gainKg}kg (+{m.bestLift.gainPct}%)
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-[#3b1b18] flex items-center justify-between text-xs">
                      <div>
                        <span className="text-[#ab9a86] text-[10px] block uppercase font-bold">RPE Médio</span>
                        <strong className="text-amber-400 font-bold">
                          {m.avgRpe !== null ? m.avgRpe : '—'}
                        </strong>
                        {m.rpeDiff !== null && (
                          <span className="text-[10px] text-[#ab9a86] ml-1">
                            ({m.rpeDiff >= 0 ? `+${m.rpeDiff}` : m.rpeDiff})
                          </span>
                        )}
                      </div>
                      <div className="text-right">
                        <span className="text-[#ab9a86] text-[10px] block uppercase font-bold">Séries</span>
                        <strong className="text-[#f2e8d2] font-bold">
                          {m.totalRpeSets > 0 ? `${m.totalRpeSets} RPE` : `${m.totalSetsDone} conc.`}
                        </strong>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Comparative Table of All Warriors */}
          <div>
            <h3 className="font-cinzel text-base font-bold text-[#d9ac3c] mb-3 flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#d9ac3c]" />
              <span>Tabela Comparativa de Métricas de RPE e Carga</span>
            </h3>

            <div className="card-viking overflow-hidden border border-[#3b1b18]">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#3b1b18] bg-[#1a0f0e] text-[#ab9a86] uppercase text-[10px] font-bold tracking-wider">
                      <th className="py-2.5 px-3"># Rank</th>
                      <th className="py-2.5 px-3">Aluno</th>
                      <th className="py-2.5 px-3">Modalidade</th>
                      <th className="py-2.5 px-3">Carga Inicial</th>
                      <th className="py-2.5 px-3">Carga Atual</th>
                      <th className="py-2.5 px-3">Ganho (Kg / %)</th>
                      <th className="py-2.5 px-3">RPE Médio</th>
                      <th className="py-2.5 px-3">Discrepância</th>
                      <th className="py-2.5 px-3">Séries RPE</th>
                      <th className="py-2.5 px-3 text-right">Diagnóstico</th>
                    </tr>
                  </thead>
                  <tbody>
                    {metrics.map((m, idx) => (
                      <tr
                        key={m.student.id}
                        className={`border-b border-[#211312] hover:bg-[#211312]/60 transition-colors ${
                          idx % 2 === 0 ? 'bg-[#150c0c]' : 'bg-[#180e0e]'
                        }`}
                      >
                        <td className="py-2.5 px-3 font-bold text-[#d9ac3c]">
                          {m.rank === 1 ? '🥇 1º' : m.rank === 2 ? '🥈 2º' : m.rank === 3 ? '🥉 3º' : `${m.rank}º`}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-[#f2e8d2] flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full border border-[#d9ac3c]/50 bg-[#140b0b] overflow-hidden flex items-center justify-center font-cinzel text-xs text-[#d9ac3c] flex-none">
                            {m.student.photo ? (
                              <img src={m.student.photo} alt={m.student.name} className="w-full h-full object-cover" />
                            ) : (
                              m.student.name[0] || '?'
                            )}
                          </div>
                          <span>{m.student.name}</span>
                        </td>
                        <td className="py-2.5 px-3 text-[#ab9a86]">{m.student.mod}</td>
                        <td className="py-2.5 px-3 text-[#ab9a86]">{m.startLoadKg} kg</td>
                        <td className="py-2.5 px-3 font-bold text-[#f2e8d2]">{m.currentLoadKg} kg</td>
                        <td className="py-2.5 px-3">
                          <span className={`font-bold ${m.gainKg >= 0 ? 'text-emerald-400' : 'text-[#f87171]'}`}>
                            {m.gainKg >= 0 ? '+' : ''}{m.gainKg} kg
                          </span>
                          <span className={`text-[10px] ml-1 ${m.gainPct >= 0 ? 'text-emerald-400/80' : 'text-[#f87171]/80'}`}>
                            ({m.gainPct >= 0 ? '+' : ''}{m.gainPct}%)
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-bold text-amber-400">
                          {m.avgRpe !== null ? m.avgRpe : '—'}
                        </td>
                        <td className="py-2.5 px-3">
                          {m.rpeDiff !== null ? (
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                Math.abs(m.rpeDiff) <= 0.4
                                  ? 'bg-emerald-950/80 text-emerald-400 border border-emerald-600/40'
                                  : m.rpeDiff > 0.8
                                  ? 'bg-[#401210] text-[#f87171] border border-[#c0261c]'
                                  : 'bg-[#211312] text-[#d9ac3c] border border-[#3b1b18]'
                              }`}
                            >
                              {m.rpeDiff > 0 ? `+${m.rpeDiff}` : m.rpeDiff} RPE
                            </span>
                          ) : (
                            <span className="text-[#ab9a86]">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[#ab9a86] font-semibold">
                          {m.totalRpeSets}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              m.evaluation === 'excelente'
                                ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-600/50'
                                : m.evaluation === 'otimo'
                                ? 'bg-amber-950/80 text-amber-300 border border-amber-600/50'
                                : m.evaluation === 'fadiga'
                                ? 'bg-[#401210] text-[#f87171] border border-[#c0261c]'
                                : 'bg-[#211312] text-[#ab9a86] border border-[#3b1b18]'
                            }`}
                          >
                            {m.evaluation === 'excelente'
                              ? 'Excelente 🚀'
                              : m.evaluation === 'otimo'
                              ? 'Ótimo Progresso'
                              : m.evaluation === 'fadiga'
                              ? 'Alerta Fadiga ⚠️'
                              : 'Consistente'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Clan RPE Distribution & Tactical Insights */}
          <div className="card-viking p-5 border border-[#3b1b18] space-y-3">
            <h4 className="font-cinzel text-sm font-bold text-[#d9ac3c] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#d9ac3c]" />
              <span>Diagnóstico Técnico e Distribuição de Intensidade do Clã</span>
            </h4>
            <p className="text-xs text-[#ab9a86] leading-relaxed">
              {clanKpis.avgClanRpe !== null ? (
                <>
                  O RPE médio do clã no período de <strong className="text-[#f2e8d2]">{periodLabel}</strong> ficou em{' '}
                  <strong className="text-amber-400">{clanKpis.avgClanRpe}</strong>, em {clanKpis.clanRpeZones.total} séries monitoradas.{' '}
                </>
              ) : (
                <>
                  Ainda não há registros de RPE lançados no período de <strong className="text-[#f2e8d2]">{periodLabel}</strong>.{' '}
                </>
              )}
              A variação de carga acumulada média foi de{' '}
              <strong className="text-emerald-400">
                {clanKpis.avgClanGainKg >= 0 ? '+' : ''}{clanKpis.avgClanGainKg} kg ({clanKpis.avgClanGainPct >= 0 ? '+' : ''}{clanKpis.avgClanGainPct}%)
              </strong>.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
              <div className="p-3 rounded-xl bg-[#140b0b] border border-[#3b1b18] text-xs">
                <span className="text-[#ab9a86] block text-[10px] uppercase font-bold">Faixa Moderada (RPE &lt; 7.5)</span>
                <b className="text-sm text-[#6fa8bf] block mt-0.5">
                  {clanKpis.clanRpeZones.total > 0 ? `${clanKpis.clanRpeZones.moderate}% das séries` : 'Sem registros'}
                </b>
                <span className="text-[10px] text-[#ab9a86]">Aquecimentos e séries de ritmo técnico</span>
              </div>
              <div className="p-3 rounded-xl bg-[#140b0b] border border-[#3b1b18] text-xs">
                <span className="text-[#ab9a86] block text-[10px] uppercase font-bold">Zona Ótima (RPE 7.5 a 9.0)</span>
                <b className="text-sm text-[#d9ac3c] block mt-0.5">
                  {clanKpis.clanRpeZones.total > 0 ? `${clanKpis.clanRpeZones.optimal}% das séries` : 'Sem registros'}
                </b>
                <span className="text-[10px] text-[#ab9a86]">Estímulo principal de hipertrofia e força</span>
              </div>
              <div className="p-3 rounded-xl bg-[#140b0b] border border-[#3b1b18] text-xs">
                <span className="text-[#ab9a86] block text-[10px] uppercase font-bold">Zona Limite (RPE &gt; 9.0 / Falha)</span>
                <b className="text-sm text-[#c0261c] block mt-0.5">
                  {clanKpis.clanRpeZones.total > 0 ? `${clanKpis.clanRpeZones.maximal}% das séries` : 'Sem registros'}
                </b>
                <span className="text-[10px] text-[#ab9a86]">Testes de pico e séries de esforço máximo</span>
              </div>
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* HIDDEN PRINT-READY TEMPLATE FOR HIGH RESOLUTION PDF */}
        {/* ======================================================== */}
        <div className="overflow-hidden h-0 w-0 opacity-0 pointer-events-none absolute -left-[9999px] top-0">
          <div
            ref={pdfRef}
            className="p-8 bg-[#0a0606] text-[#f2e8d2] font-sans w-[800px] space-y-6 border-4 border-[#d9ac3c]"
          >
            {/* PDF Header */}
            <div className="flex items-center justify-between border-b-2 border-[#d9ac3c] pb-4">
              <div>
                <h1 className="font-cinzel text-2xl font-bold text-[#d9ac3c] uppercase tracking-wider">
                  {store.name}
                </h1>
                <p className="text-xs text-[#ab9a86] uppercase tracking-widest mt-1">
                  Relatório Mensal de Performance & Evolução de RPE
                </p>
                <div className="text-xs text-[#d9ac3c] font-bold mt-1">
                  Período de Referência: {periodLabel}
                </div>
              </div>
              <div className="text-right text-xs text-[#ab9a86]">
                <div>Data de Emissão: <strong className="text-[#f2e8d2]">{formatDateBR(iso(new Date()))}</strong></div>
                <div>Guerreiros Avaliados: <strong className="text-[#f2e8d2]">{metrics.length}</strong></div>
                <div>RPE Médio Clã: <strong className="text-amber-400">{clanKpis.avgClanRpe !== null ? clanKpis.avgClanRpe : '—'}</strong></div>
              </div>
            </div>

            {/* Clan Summary Stats Grid */}
            <div className="grid grid-cols-4 gap-3 text-center">
              <div className="p-3 rounded-xl bg-[#211312] border border-[#d9ac3c]">
                <span className="text-[10px] text-[#ab9a86] uppercase font-bold block">🥇 Destaque Absoluto</span>
                <b className="text-sm text-[#d9ac3c] font-cinzel block mt-0.5 truncate">
                  {clanKpis.topStudent ? clanKpis.topStudent.student.name : '-'}
                </b>
                <span className="text-[10px] text-emerald-400 font-bold">
                  {clanKpis.topStudent
                    ? `${clanKpis.topStudent.gainKg >= 0 ? '+' : ''}${clanKpis.topStudent.gainKg}kg (${clanKpis.topStudent.gainPct >= 0 ? '+' : ''}${clanKpis.topStudent.gainPct}%)`
                    : '-'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#211312] border border-[#3b1b18]">
                <span className="text-[10px] text-[#ab9a86] uppercase font-bold block">RPE Médio Clã</span>
                <b className="text-base text-amber-400 font-cinzel block mt-0.5">
                  {clanKpis.avgClanRpe !== null ? clanKpis.avgClanRpe : '—'}
                </b>
                <span className="text-[9px] text-[#ab9a86]">Zona Ideal 7.5 - 9.0</span>
              </div>
              <div className="p-3 rounded-xl bg-[#211312] border border-[#3b1b18]">
                <span className="text-[10px] text-[#ab9a86] uppercase font-bold block">Ganho Médio Carga</span>
                <b className="text-base text-emerald-400 font-cinzel block mt-0.5">
                  {clanKpis.avgClanGainKg >= 0 ? '+' : ''}{clanKpis.avgClanGainKg} kg
                </b>
                <span className="text-[9px] text-emerald-400/80">
                  {clanKpis.avgClanGainPct >= 0 ? '+' : ''}{clanKpis.avgClanGainPct}% evolução
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#211312] border border-[#3b1b18]">
                <span className="text-[10px] text-[#ab9a86] uppercase font-bold block">Séries Monitoradas</span>
                <b className="text-base text-[#6fa8bf] font-cinzel block mt-0.5">{clanKpis.totalRpeSets}</b>
                <span className="text-[9px] text-[#ab9a86]">registros de esforço</span>
              </div>
            </div>

            {/* Podium / Top Performers Section */}
            <div className="space-y-2">
              <h3 className="font-cinzel text-sm font-bold text-[#d9ac3c] border-b border-[#3b1b18] pb-1">
                Guerreiros com Maior Progresso no Período
              </h3>
              <div className="grid grid-cols-3 gap-3">
                {metrics.slice(0, 3).map((m, idx) => (
                  <div key={m.student.id} className="p-3 rounded-xl bg-[#211312] border border-[#3b1b18]">
                    <div className="flex items-center justify-between text-xs font-bold mb-1">
                      <span className="text-[#d9ac3c]">{idx + 1}º Lugar {idx === 0 ? '🏆' : ''}</span>
                      <span className="text-[10px] text-[#ab9a86]">{m.student.mod}</span>
                    </div>
                    <strong className="text-sm font-bold text-[#f2e8d2] block">{m.student.name}</strong>
                    <div className="text-xs text-emerald-400 font-bold mt-1">
                      Evolução: {m.gainKg >= 0 ? '+' : ''}{m.gainKg} kg ({m.gainPct >= 0 ? '+' : ''}{m.gainPct}%)
                    </div>
                    <div className="text-[10px] text-[#ab9a86] mt-0.5">
                      RPE Médio: <strong className="text-amber-400">{m.avgRpe !== null ? m.avgRpe : '—'}</strong> · {m.bestLift ? `${m.bestLift.lift} ${m.bestLift.gainKg >= 0 ? '+' : ''}${m.bestLift.gainKg}kg` : ''}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Detailed Table */}
            <div className="space-y-2">
              <h3 className="font-cinzel text-sm font-bold text-[#d9ac3c] border-b border-[#3b1b18] pb-1">
                Detalhamento Geral de RPE e Progressão de Carga
              </h3>
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#3b1b18] text-[#ab9a86] uppercase text-[10px]">
                    <th className="py-2 px-2">Rank</th>
                    <th className="py-2 px-2">Aluno</th>
                    <th className="py-2 px-2">Modalidade</th>
                    <th className="py-2 px-2">Carga Inicial</th>
                    <th className="py-2 px-2">Carga Atual</th>
                    <th className="py-2 px-2">Ganho (Kg / %)</th>
                    <th className="py-2 px-2">RPE Médio</th>
                    <th className="py-2 px-2">Discrepância</th>
                    <th className="py-2 px-2 text-right">Diagnóstico</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.map((m, idx) => (
                    <tr
                      key={m.student.id}
                      className={`border-b border-[#211312] ${idx % 2 === 0 ? 'bg-[#150c0c]' : 'bg-[#1a0f0e]'}`}
                    >
                      <td className="py-2 px-2 font-bold text-[#d9ac3c]">{m.rank}º</td>
                      <td className="py-2 px-2 font-bold text-[#f2e8d2]">{m.student.name}</td>
                      <td className="py-2 px-2 text-[#ab9a86]">{m.student.mod}</td>
                      <td className="py-2 px-2 text-[#ab9a86]">{m.startLoadKg} kg</td>
                      <td className="py-2 px-2 font-bold text-[#f2e8d2]">{m.currentLoadKg} kg</td>
                      <td className="py-2 px-2 font-bold text-emerald-400">
                        {m.gainKg >= 0 ? '+' : ''}{m.gainKg} kg ({m.gainPct >= 0 ? '+' : ''}{m.gainPct}%)
                      </td>
                      <td className="py-2 px-2 font-bold text-amber-400">
                        {m.avgRpe !== null ? m.avgRpe : '—'}
                      </td>
                      <td className="py-2 px-2 text-[#ab9a86]">
                        {m.rpeDiff !== null ? `${m.rpeDiff >= 0 ? `+${m.rpeDiff}` : m.rpeDiff} RPE` : '—'}
                      </td>
                      <td className="py-2 px-2 text-right font-semibold">
                        <span className={m.gainPct >= 5 ? 'text-emerald-400' : 'text-[#d9ac3c]'}>
                          {m.evaluation === 'excelente' ? 'Destaque 🚀' : m.evaluation === 'otimo' ? 'Ótimo' : m.evaluation === 'fadiga' ? 'Fadiga ⚠️' : 'Consistente'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Tactical Notes & Periodization Recommendations */}
            <div className="p-4 rounded-xl bg-[#1c1010] border border-[#3b1b18] text-xs space-y-1">
              <strong className="text-[#d9ac3c] block font-cinzel">
                Recomendações de Periodização do Treinador:
              </strong>
              <p className="text-[#ab9a86] text-[11px] leading-relaxed">
                Atletas com discrepância de RPE positiva (&gt; +0.8) devem ter volume ajustado nas séries de back-off para evitar overreaching prematuro.
                Alunos com evolução acima de 5% demonstraram excelente adaptação e estão aptos para blocos de intensidade na próxima fase da periodização.
              </p>
            </div>

            {/* Footer */}
            <div className="pt-4 border-t border-[#3b1b18] flex items-center justify-between text-[10px] text-[#ab9a86]">
              <span>Plataforma de Consultoria de Força · Team John</span>
              <span>Documento gerado em {formatDateBR(iso(new Date()))} · Confidencial</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
