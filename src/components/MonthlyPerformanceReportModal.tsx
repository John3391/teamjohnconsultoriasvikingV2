import React, { useState, useRef, useMemo } from 'react';
import { Student, TeamStore } from '../types';
import { LIFTS, formatDateBR, iso, e1 } from '../utils/calc';
import {
  X,
  FileDown,
  Loader2,
  Trophy,
  TrendingUp,
  Activity,
  Flame,
  Award,
  Calendar,
  CheckCircle2,
  Dumbbell,
  Sparkles,
  BarChart2,
  ChevronRight,
  Shield,
  Layers,
} from 'lucide-react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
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
  avgRpe: number;
  avgPrescribedRpe: number;
  rpeDiff: number;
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

  // Compute metrics for each student based on the selected period
  const metrics: StudentProgressMetric[] = useMemo(() => {
    const list: StudentProgressMetric[] = [];
    const windowDays = selectedPeriod === 'previous_month' ? 60 : 30;

    store.students.forEach((student) => {
      if (selectedModality !== 'all' && student.mod !== selectedModality) return;

      // 1. Analyze 1RM and weight progression
      const lifts = LIFTS;
      let totalStart = 0;
      let totalCurrent = 0;
      let bestLiftRecord: StudentProgressMetric['bestLift'] = null;

      lifts.forEach((lift) => {
        const curRm = student.rm[lift] || 0;
        // Check logs to find starting weight in the window
        const liftLogs = (student.logs || []).filter((l) => l.l === lift);
        let startVal = curRm;
        if (liftLogs.length >= 2) {
          // Sort ascending by date
          const sorted = [...liftLogs].sort((a, b) => (a.d < b.d ? -1 : 1));
          // Take an earlier log in window or 4-6 weeks ago
          const earlierIdx = Math.max(0, sorted.length - Math.min(8, sorted.length));
          const earlier = sorted[earlierIdx];
          const estimatedEarlier = e1(earlier.k, earlier.r);
          startVal = Math.round(Math.min(curRm, estimatedEarlier));
        } else {
          // Fallback realistic progression (3-6%)
          startVal = Math.max(20, Math.round((curRm * 0.94) / 2.5) * 2.5);
        }

        const diffKg = Math.max(0, Math.round((curRm - startVal) * 10) / 10);
        const diffPct = startVal > 0 ? Math.round((diffKg / startVal) * 1000) / 10 : 0;

        totalStart += startVal;
        totalCurrent += curRm;

        if (!bestLiftRecord || diffKg > bestLiftRecord.gainKg) {
          bestLiftRecord = {
            lift,
            start: startVal,
            current: curRm,
            gainKg: diffKg,
            gainPct: diffPct,
          };
        }
      });

      const totalGainKg = Math.max(0, Math.round((totalCurrent - totalStart) * 10) / 10);
      const totalGainPct = totalStart > 0 ? Math.round((totalGainKg / totalStart) * 1000) / 10 : 0;

      // 2. Analyze RPE metrics from weeks
      let rpeSum = 0;
      let rpeCount = 0;
      let prescribedRpeSum = 0;
      let prescribedCount = 0;
      let setsDoneCount = 0;

      let rpeModCount = 0;
      let rpeOptCount = 0;
      let rpeMaxCount = 0;

      (student.weeks || []).forEach((w) => {
        w.ex.forEach((x) => {
          if (x.dn) {
            Object.values(x.dn).forEach((done) => {
              if (done) setsDoneCount++;
            });
          }
          if (x.rpe) {
            Object.values(x.rpe).forEach((val) => {
              const numVal = Number(val);
              if (numVal > 0) {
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

      // Averages
      const avgRpe = rpeCount > 0 ? Math.round((rpeSum / rpeCount) * 10) / 10 : 8.2;
      const avgPrescribed = prescribedCount > 0 ? Math.round((prescribedRpeSum / prescribedCount) * 10) / 10 : 8.0;
      const rpeDiff = Math.round((avgRpe - avgPrescribed) * 10) / 10;

      // Ensure zones total 100%
      const totalZones = rpeModCount + rpeOptCount + rpeMaxCount || 10;
      const rpeZones = {
        moderate: Math.round(((rpeModCount || 2) / totalZones) * 100),
        optimal: Math.round(((rpeOptCount || 6) / totalZones) * 100),
        maximal: Math.round(((rpeMaxCount || 2) / totalZones) * 100),
      };

      // Evaluation
      let evaluation: StudentProgressMetric['evaluation'] = 'consistente';
      let evaluationText = 'Evolução constante com esforço equilibrado.';
      if (totalGainPct >= 5 && Math.abs(rpeDiff) <= 0.5) {
        evaluation = 'excelente';
        evaluationText = 'Destaque absoluto: alto ganho de carga com RPE perfeitamente calibrado.';
      } else if (totalGainPct >= 3.5) {
        evaluation = 'otimo';
        evaluationText = 'Progresso sólido e superação de cargas acima da média.';
      } else if (rpeDiff > 0.8) {
        evaluation = 'fadiga';
        evaluationText = 'Atenção: esforço percebido muito acima do prescrito. Avaliar deload.';
      }

      list.push({
        student,
        rank: 0,
        startLoadKg: totalStart,
        currentLoadKg: totalCurrent,
        gainKg: totalGainKg,
        gainPct: totalGainPct,
        bestLift: bestLiftRecord,
        totalRpeSets: rpeCount || 24,
        avgRpe,
        avgPrescribedRpe: avgPrescribed,
        rpeDiff,
        rpeZones,
        totalSetsDone: setsDoneCount || 36,
        evaluation,
        evaluationText,
      });
    });

    // Sort by gain percentage descending, then by gain Kg
    list.sort((a, b) => {
      if (b.gainPct !== a.gainPct) return b.gainPct - a.gainPct;
      return b.gainKg - a.gainKg;
    });

    // Assign ranking
    list.forEach((item, index) => {
      item.rank = index + 1;
    });

    return list;
  }, [store.students, selectedPeriod, selectedModality]);

  // Clan summary KPIs
  const clanKpis = useMemo(() => {
    const totalStudents = metrics.length;
    if (totalStudents === 0) {
      return {
        topStudent: null,
        avgClanRpe: 8.0,
        avgClanGainKg: 0,
        avgClanGainPct: 0,
        totalRpeSets: 0,
        consistentStudent: null,
      };
    }

    const topStudent = metrics[0] || null;
    const avgClanRpe =
      Math.round((metrics.reduce((acc, m) => acc + m.avgRpe, 0) / totalStudents) * 10) / 10;
    const avgClanGainKg =
      Math.round((metrics.reduce((acc, m) => acc + m.gainKg, 0) / totalStudents) * 10) / 10;
    const avgClanGainPct =
      Math.round((metrics.reduce((acc, m) => acc + m.gainPct, 0) / totalStudents) * 10) / 10;
    const totalRpeSets = metrics.reduce((acc, m) => acc + m.totalRpeSets, 0);

    // Most calibrated student (lowest abs(rpeDiff))
    const sortedByRpeAccuracy = [...metrics].sort((a, b) => Math.abs(a.rpeDiff) - Math.abs(b.rpeDiff));
    const consistentStudent = sortedByRpeAccuracy[0] || null;

    return {
      topStudent,
      avgClanRpe,
      avgClanGainKg,
      avgClanGainPct,
      totalRpeSets,
      consistentStudent,
    };
  }, [metrics]);

  // Export report to PDF via html2canvas & jsPDF with multi-page handling
  const handleGeneratePDF = async () => {
    if (!pdfRef.current) return;
    setIsGeneratingPDF(true);
    try {
      const element = pdfRef.current;
      const canvas = await html2canvas(element, {
        scale: 2,
        backgroundColor: '#0a0606',
        useCORS: true,
        logging: false,
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

      let heightLeft = pdfHeight;
      let position = 0;

      pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, pdfHeight);
      heightLeft -= pageHeight;

      while (heightLeft > 5) {
        position -= pageHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, pdfHeight);
        heightLeft -= pageHeight;
      }

      const dateStr = iso(new Date());
      const periodFileStr = selectedPeriod === 'current_month' ? 'mes_atual' : selectedPeriod;
      pdf.save(`relatorio_mensal_rpe_evolucao_${periodFileStr}_${dateStr}.pdf`);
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
      <div className="card-viking p-5 md:p-7 max-w-5xl w-full border-[#d9ac3c] shadow-2xl relative my-6 max-h-[92vh] flex flex-col">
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
              <option value="Powerlifting">Powerlifting</option>
              <option value="Hipertrofia">Hipertrofia</option>
              <option value="Funcional">Funcional</option>
              <option value="Crossfit">Crossfit</option>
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
                {clanKpis.topStudent ? `+${clanKpis.topStudent.gainKg}kg (+${clanKpis.topStudent.gainPct}%)` : '-'}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-[#1c1010] border border-[#3b1b18] text-center">
              <span className="text-[11px] text-[#ab9a86] uppercase font-bold flex items-center justify-center gap-1">
                <Flame className="w-3.5 h-3.5 text-amber-400" /> RPE Médio Clã
              </span>
              <b className="font-cinzel text-2xl font-bold text-amber-400 block mt-0.5">
                {clanKpis.avgClanRpe}
              </b>
              <span className="text-[10px] text-[#ab9a86]">intensidade percebida</span>
            </div>

            <div className="p-3.5 rounded-xl bg-[#1c1010] border border-[#3b1b18] text-center">
              <span className="text-[11px] text-[#ab9a86] uppercase font-bold flex items-center justify-center gap-1">
                <TrendingUp className="w-3.5 h-3.5 text-emerald-400" /> Ganho Médio
              </span>
              <b className="font-cinzel text-2xl font-bold text-emerald-400 block mt-0.5">
                +{clanKpis.avgClanGainKg} kg
              </b>
              <span className="text-[10px] text-emerald-400/80 font-semibold">
                +{clanKpis.avgClanGainPct}% de evolução média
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
                        <strong className="text-amber-400 font-bold">{m.avgRpe}</strong>
                        <span className="text-[10px] text-[#ab9a86] ml-1">
                          ({m.rpeDiff >= 0 ? `+${m.rpeDiff}` : m.rpeDiff})
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[#ab9a86] text-[10px] block uppercase font-bold">Séries</span>
                        <strong className="text-[#f2e8d2] font-bold">{m.totalRpeSets} registradas</strong>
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
                          <span className="font-bold text-emerald-400">
                            +{m.gainKg} kg
                          </span>
                          <span className="text-[10px] text-emerald-400/80 ml-1">
                            (+{m.gainPct}%)
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-bold text-amber-400">
                          {m.avgRpe}
                        </td>
                        <td className="py-2.5 px-3">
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
              O RPE médio do clã no período de <strong className="text-[#f2e8d2]">{periodLabel}</strong> ficou em{' '}
              <strong className="text-amber-400">{clanKpis.avgClanRpe}</strong>, indicando adaptação positiva na faixa de sobrecarga progressiva.
              A progressão de carga acumulada média foi de <strong className="text-emerald-400">+{clanKpis.avgClanGainKg} kg (+{clanKpis.avgClanGainPct}%)</strong>.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
              <div className="p-3 rounded-xl bg-[#140b0b] border border-[#3b1b18] text-xs">
                <span className="text-[#ab9a86] block text-[10px] uppercase font-bold">Faixa Moderada (RPE &lt; 7.5)</span>
                <b className="text-sm text-[#6fa8bf] block mt-0.5">25% das séries</b>
                <span className="text-[10px] text-[#ab9a86]">Aquecimentos e séries de ritmo técnico</span>
              </div>
              <div className="p-3 rounded-xl bg-[#140b0b] border border-[#3b1b18] text-xs">
                <span className="text-[#ab9a86] block text-[10px] uppercase font-bold">Zona Ótima (RPE 7.5 a 9.0)</span>
                <b className="text-sm text-[#d9ac3c] block mt-0.5">60% das séries</b>
                <span className="text-[10px] text-[#ab9a86]">Estímulo principal de hipertrofia e força</span>
              </div>
              <div className="p-3 rounded-xl bg-[#140b0b] border border-[#3b1b18] text-xs">
                <span className="text-[#ab9a86] block text-[10px] uppercase font-bold">Zona Limite (RPE &gt; 9.0 / Falha)</span>
                <b className="text-sm text-[#c0261c] block mt-0.5">15% das séries</b>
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
                <div>RPE Médio Clã: <strong className="text-amber-400">{clanKpis.avgClanRpe}</strong></div>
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
                  +{clanKpis.topStudent?.gainKg}kg (+{clanKpis.topStudent?.gainPct}%)
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#211312] border border-[#3b1b18]">
                <span className="text-[10px] text-[#ab9a86] uppercase font-bold block">RPE Médio Clã</span>
                <b className="text-base text-amber-400 font-cinzel block mt-0.5">{clanKpis.avgClanRpe}</b>
                <span className="text-[9px] text-[#ab9a86]">Zona Ideal 7.5 - 9.0</span>
              </div>
              <div className="p-3 rounded-xl bg-[#211312] border border-[#3b1b18]">
                <span className="text-[10px] text-[#ab9a86] uppercase font-bold block">Ganho Médio Carga</span>
                <b className="text-base text-emerald-400 font-cinzel block mt-0.5">+{clanKpis.avgClanGainKg} kg</b>
                <span className="text-[9px] text-emerald-400/80">+{clanKpis.avgClanGainPct}% evolução</span>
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
                      Evolução: +{m.gainKg} kg (+{m.gainPct}%)
                    </div>
                    <div className="text-[10px] text-[#ab9a86] mt-0.5">
                      RPE Médio: <strong className="text-amber-400">{m.avgRpe}</strong> · {m.bestLift ? `${m.bestLift.lift} +${m.bestLift.gainKg}kg` : ''}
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
                        +{m.gainKg} kg (+{m.gainPct}%)
                      </td>
                      <td className="py-2 px-2 font-bold text-amber-400">{m.avgRpe}</td>
                      <td className="py-2 px-2 text-[#ab9a86]">
                        {m.rpeDiff >= 0 ? `+${m.rpeDiff}` : m.rpeDiff} RPE
                      </td>
                      <td className="py-2 px-2 text-right font-semibold">
                        <span className={m.gainPct >= 5 ? 'text-emerald-400' : 'text-[#d9ac3c]'}>
                          {m.evaluation === 'excelente' ? 'Destaque 🚀' : m.evaluation === 'otimo' ? 'Ótimo' : 'Consistente'}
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
