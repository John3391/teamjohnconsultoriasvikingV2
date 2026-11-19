import React, { useState, useMemo } from 'react';
import { Student, TeamStore } from '../types';
import { formatDateBR, iso } from '../utils/calc';
import { extractUnifiedExerciseSessions, calculateStudentVolumeSummary } from '../utils/performance';
import { exportHtmlElementToPDF } from '../utils/pdf';
import { appToast } from './AppDialogHost';
import {
  X,
  FileDown,
  Loader2,
  Medal,
  TrendingUp,
  Award,
  Target,
  CheckCircle2,
  Share2,
} from 'lucide-react';

interface WeeklyReportModalProps {
  isOpen: boolean;
  student: Student;
  store: TeamStore;
  onClose: () => void;
}

export const WeeklyReportModal: React.FC<WeeklyReportModalProps> = ({
  isOpen,
  student,
  store,
  onClose,
}) => {
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const reportRef = React.useRef<HTMLDivElement>(null);

  // Unified sessions & volume summary
  const unifiedSessions = useMemo(
    () => extractUnifiedExerciseSessions(student, store.lib),
    [student, store.lib]
  );

  const volumeSummary = useMemo(
    () => calculateStudentVolumeSummary(student, store.lib),
    [student, store.lib]
  );

  // PR / Load progression analysis
  const weeklyPrAnalysis = useMemo(() => {
    const grouped: Record<string, typeof unifiedSessions> = {};
    unifiedSessions.forEach((s) => {
      if (!s.liftName || s.weight <= 0) return;
      if (!grouped[s.liftName]) grouped[s.liftName] = [];
      grouped[s.liftName].push(s);
    });

    const prList: {
      liftName: string;
      latestWeight: number;
      latestReps: number;
      latestDate: string;
      deltaKg: number | null;
      isAllTimePR: boolean;
    }[] = [];

    Object.entries(grouped).forEach(([liftName, rawList]) => {
      const timeline = [...rawList].sort((a, b) => (a.dateISO < b.dateISO ? -1 : 1));
      if (timeline.length < 2) return;
      const latest = timeline[timeline.length - 1];
      const priors = timeline.slice(0, -1);
      const prev = priors[priors.length - 1];
      const maxPrior = Math.max(...priors.map((p) => p.weight));

      if (latest.weight > prev.weight) {
        prList.push({
          liftName,
          latestWeight: latest.weight,
          latestReps: latest.reps,
          latestDate: latest.dateISO,
          deltaKg: Math.round((latest.weight - prev.weight) * 10) / 10,
          isAllTimePR: latest.weight > maxPrior,
        });
      }
    });

    return prList.sort((a, b) => (b.deltaKg ?? 0) - (a.deltaKg ?? 0));
  }, [unifiedSessions]);

  const latestWeek = volumeSummary.weeks[volumeSummary.weeks.length - 1];

  const handleExportPDF = async () => {
    if (!reportRef.current || isExporting) return;
    setIsExporting(true);

    try {
      const dateStr = iso(new Date());
      const fileName = `relatorio_semanal_${student.name.toLowerCase().replace(/\s+/g, '_')}_${dateStr}.pdf`;
      const result = await exportHtmlElementToPDF({
        element: reportRef.current,
        filename: fileName,
        backgroundColor: '#080505',
        marginMm: 8,
        windowWidth: 960,
        imageType: 'JPEG',
      });
      if (result.method !== 'cancelled') {
        appToast(
          result.method === 'shared'
            ? 'Relatório semanal pronto para salvar ou compartilhar!'
            : 'Relatório semanal exportado com sucesso!',
          'success'
        );
      }
    } catch (err) {
      console.error('Erro ao gerar relatório semanal em PDF:', err);
      appToast('Erro ao gerar relatório semanal.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#0e0808] border border-[#d9ac3c]/60 shadow-2xl p-6 space-y-6 text-[#f2e8d2]">
        {/* Top Header */}
        <div className="flex items-center justify-between border-b border-[#3b1b18] pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#e8c056] to-[#b88a22] flex items-center justify-center text-[#17130a]">
              <Award className="w-5 h-5 font-bold" />
            </div>
            <div>
              <h2 className="font-cinzel text-lg sm:text-xl font-bold text-[#d9ac3c]">
                Relatório Semanal de Desempenho
              </h2>
              <p className="text-xs text-[#ab9a86]">
                Atleta: <strong className="text-[#f2e8d2]">{student.name}</strong> ({student.mod}) · Emitido em {formatDateBR(iso(new Date()))}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] transition-colors cursor-pointer"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Printable Report Wrapper */}
        <div ref={reportRef} className="space-y-6 p-4 sm:p-6 rounded-2xl bg-[#080505] border border-[#3b1b18]">
          {/* Summary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="card-viking p-4 space-y-1">
              <span className="text-[10px] text-[#ab9a86] uppercase tracking-wider font-bold">
                PRs Conquistados
              </span>
              <div className="flex items-center gap-2">
                <Medal className="w-5 h-5 text-[#e8c056]" />
                <strong className="font-cinzel text-2xl font-bold text-[#e8c056] tabular-nums">
                  {weeklyPrAnalysis.length}
                </strong>
              </div>
              <span className="text-[11px] text-[#ab9a86] block">
                Exercícios com carga superada
              </span>
            </div>

            <div className="card-viking p-4 space-y-1">
              <span className="text-[10px] text-[#ab9a86] uppercase tracking-wider font-bold">
                Volume Executado (Semana)
              </span>
              <div className="flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-emerald-400" />
                <strong className="font-cinzel text-2xl font-bold text-emerald-400 tabular-nums">
                  {latestWeek ? `${latestWeek.executedTons} t` : '0 t'}
                </strong>
              </div>
              <span className="text-[11px] text-[#ab9a86] block tabular-nums">
                Prescrito: {latestWeek ? `${latestWeek.prescribedTons} t` : '0 t'}
              </span>
            </div>

            <div className="card-viking p-4 space-y-1">
              <span className="text-[10px] text-[#ab9a86] uppercase tracking-wider font-bold">
                Adesão ao Treino
              </span>
              <div className="flex items-center gap-2">
                <Target className="w-5 h-5 text-[#6fa8bf]" />
                <strong className="font-cinzel text-2xl font-bold text-[#6fa8bf] tabular-nums">
                  {volumeSummary.adherencePct}%
                </strong>
              </div>
              <span className="text-[11px] text-[#ab9a86] block">
                Execução geral do ciclo
              </span>
            </div>
          </div>

          {/* Personal Records & Load Variations Section */}
          <div className="card-viking p-5 space-y-3">
            <h3 className="font-cinzel text-base font-bold text-[#d9ac3c] flex items-center gap-2">
              <Medal className="w-4 h-4 text-[#e8c056]" />
              <span>Recordes Pessoais & Variações de Carga</span>
            </h3>

            {weeklyPrAnalysis.length > 0 ? (
              <div className="space-y-2">
                {weeklyPrAnalysis.map((pr, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-[#150c0c] border border-[#d9ac3c]/40 flex items-center justify-between gap-3 text-xs tabular-nums"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-[#d9ac3c]/20 border border-[#d9ac3c]/60 flex items-center justify-center flex-none text-[#e8c056]">
                        <Medal className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="font-bold text-[#f2e8d2] block truncate">{pr.liftName}</span>
                        <span className="text-[10px] text-[#ab9a86]">
                          {formatDateBR(pr.latestDate)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-[#f2e8d2] font-semibold">
                        {pr.latestWeight} kg × {pr.latestReps}
                      </span>
                      {pr.deltaKg !== null && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-400 font-bold text-[11px]">
                          +{pr.deltaKg} kg {pr.isAllTimePR ? '· PR Absoluto!' : ''}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-6 text-center text-xs text-[#ab9a86] bg-[#150c0c] rounded-xl border border-[#3b1b18]">
                Nenhum recorde pessoal registrado no período recente. Continue treinando forte!
              </div>
            )}
          </div>

          {/* Weekly Volume Breakdown */}
          <div className="card-viking p-5 space-y-3">
            <h3 className="font-cinzel text-base font-bold text-[#d9ac3c] flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#34d399]" />
              <span>Evolução do Volume Semanal (Últimas Semanas)</span>
            </h3>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="text-[#ab9a86] border-b border-[#3b1b18] uppercase tracking-wider text-[10px]">
                    <th className="py-2 px-2">Semana</th>
                    <th className="py-2 px-2">Fase</th>
                    <th className="py-2 px-2">Prescrito (t)</th>
                    <th className="py-2 px-2">Executado (t)</th>
                    <th className="py-2 px-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {volumeSummary.weeks.slice(-6).map((w) => (
                    <tr key={w.weekIndex} className="border-b border-[#3b1b18]/50 tabular-nums">
                      <td className="py-2 px-2 font-bold text-[#f2e8d2]">{w.weekLabel}</td>
                      <td className="py-2 px-2 text-[#ab9a86]">{w.phase}</td>
                      <td className="py-2 px-2 text-[#d9ac3c]">{w.prescribedTons} t</td>
                      <td className="py-2 px-2 text-emerald-400 font-semibold">{w.executedTons} t</td>
                      <td className="py-2 px-2 text-right">
                        {w.isFinished ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-bold text-[10px]">
                            <CheckCircle2 className="w-3 h-3" /> Concluída
                          </span>
                        ) : (
                          <span className="text-[#ab9a86] text-[10px]">Em andamento</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Bottom Actions */}
        <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#3b1b18]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] text-xs font-bold cursor-pointer transition-colors"
          >
            Fechar
          </button>
          <button
            type="button"
            onClick={handleExportPDF}
            disabled={isExporting}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center gap-2 shadow-lg disabled:opacity-50 transition-all cursor-pointer"
          >
            {isExporting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Gerando PDF...</span>
              </>
            ) : (
              <>
                <FileDown className="w-4 h-4" />
                <span>Exportar Relatório Semanal (PDF)</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
