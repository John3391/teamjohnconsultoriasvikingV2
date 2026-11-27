import React, { useMemo } from 'react';
import { Student, ExerciseLibraryItem } from '../types';
import { isCardioExercise, parseExercisePrescription } from '../utils/calc';
import { Activity, Trophy, Flame, CheckCircle2, Award, Share2, Copy } from 'lucide-react';
import { appToast } from './AppDialogHost';

interface CardioRankingSectionProps {
  students: Student[];
  lib: ExerciseLibraryItem[];
}

interface StudentCardioStats {
  id: string;
  name: string;
  mod: string;
  photo: string | null;
  totalCardioMins: number;
  sessionsCount: number;
  level: number;
  levelTitle: string;
  levelTarget: number;
  pct: number;
  reached: boolean;
}

export const CardioRankingSection: React.FC<CardioRankingSectionProps> = ({
  students,
  lib,
}) => {
  const rankingData = useMemo(() => {
    const stats: StudentCardioStats[] = students.map((s) => {
      let totalMins = 0;
      let sessionsCount = 0;

      // Scan all weeks and exercises where isCardioExercise is true and parsed as duration
      (s.weeks || []).forEach((w) => {
        (w.ex || []).forEach((x) => {
          const isCardio = isCardioExercise(x.n, lib);
          if (!isCardio) return;
          const parsed = parseExercisePrescription(x.sr, true, false);
          if (parsed.isDuration && parsed.repsOrMinutes > 0) {
            const count = parsed.setsCount || 1;
            const duration = parsed.repsOrMinutes;
            const executedSets = Object.keys(x.dn || {}).filter(
              (k) => (k.startsWith('s') || k.startsWith('w')) && x.dn?.[k]
            ).length;

            const mult = executedSets > 0 ? executedSets : w.fin ? count : Math.max(1, Math.round(count * 0.5));
            totalMins += count * duration * (executedSets > 0 ? 1 : 0.8);
            sessionsCount += count;
          }
        });
      });

      // Also check manual logs
      (s.logs || []).forEach((l) => {
        if (l.l && isCardioExercise(l.l, lib) && l.r > 0) {
          totalMins += l.r;
          sessionsCount += 1;
        }
      });

      const roundedMins = Math.round(totalMins);

      let level = 1;
      let levelTitle = 'Nível 1 (150 min)';
      let levelTarget = 150;

      if (roundedMins >= 400) {
        level = 4;
        levelTitle = 'Nível 4 · Atleta (400 min)';
        levelTarget = 400;
      } else if (roundedMins >= 300) {
        level = 3;
        levelTitle = 'Nível 3 · Avançado (300 min)';
        levelTarget = 300;
      } else if (roundedMins >= 200) {
        level = 2;
        levelTitle = 'Nível 2 · Intermediário (200 min)';
        levelTarget = 200;
      } else {
        level = 1;
        levelTitle = 'Nível 1 · Iniciante (150 min)';
        levelTarget = 150;
      }

      const pct = Math.min(100, Math.round((roundedMins / levelTarget) * 100));
      const reached = roundedMins >= levelTarget;

      return {
        id: s.id,
        name: s.name,
        mod: s.mod,
        photo: s.photo || null,
        totalCardioMins: roundedMins,
        sessionsCount,
        level,
        levelTitle,
        levelTarget,
        pct,
        reached,
      };
    });

    stats.sort((a, b) => b.totalCardioMins - a.totalCardioMins);
    return stats;
  }, [students, lib]);

  const handleExportWhatsAppReport = async () => {
    if (rankingData.length === 0) {
      appToast('Nenhum dado de cardio disponível para exportar.', 'info');
      return;
    }

    let reportText = `🏆 *RANKING DE CARDIO SEMANAL — TEAM JOHN* 🏆\n\n`;
    rankingData.forEach((item, idx) => {
      const emoji = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `•`;
      const statusIcon = item.reached ? '✅ Meta Atingida' : `⏳ ${item.pct}% da meta`;
      reportText += `${emoji} *#${idx + 1} ${item.name}* (${item.mod})\n`;
      reportText += `   ⏱️ ${item.totalCardioMins} min | 🎯 ${item.levelTitle} | ${statusIcon}\n\n`;
    });
    reportText += `_Continue firme nos treinos cardiovasculares! Força e honra! 💪🔥_`;

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(reportText);
        appToast('Relatório de cardio copiado para a área de transferência!', 'success');
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = reportText;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        appToast('Relatório de cardio copiado!', 'success');
      }

      // Open WhatsApp share safely without window.open popup blocking
      const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(reportText)}`;
      const link = document.createElement('a');
      link.href = whatsappUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error('Failed copying WhatsApp report:', err);
      appToast('Erro ao exportar relatório.', 'error');
    }
  };

  return (
    <div className="card-viking p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
            <Activity className="w-5 h-5 text-emerald-400 shrink-0" />
            <span>Ranking de Cardio da Equipe</span>
          </h3>
          <p className="text-xs text-[#ab9a86] mt-0.5">
            Soma total de minutos semanais em atividades cardiovasculares por aluno e progresso por níveis
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-xs text-[#ab9a86] tabular-nums">
            <Flame className="w-4 h-4 text-emerald-400" />
            <span>Meta Base: <strong className="text-[#f2e8d2]">150 min/sem</strong></span>
          </div>

          <button
            type="button"
            onClick={handleExportWhatsAppReport}
            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-bold text-xs hover:brightness-110 flex items-center gap-1.5 shadow-md cursor-pointer whitespace-nowrap transition-all"
            title="Copiar relatório formatado para WhatsApp"
          >
            <Share2 className="w-4 h-4" />
            <span>Exportar Relatório (WhatsApp)</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto pt-1">
        {rankingData.length > 0 ? (
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="text-[#ab9a86] border-b border-[#3b1b18] uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3 w-12 text-center">Pos</th>
                <th className="py-2.5 px-3">Atleta</th>
                <th className="py-2.5 px-3">Modalidade</th>
                <th className="py-2.5 px-3 text-center">Nível Atual</th>
                <th className="py-2.5 px-3 text-right">Tempo Total</th>
                <th className="py-2.5 px-3 text-center">Progresso da Meta</th>
              </tr>
            </thead>
            <tbody>
              {rankingData.map((item, idx) => {
                const isPodium = idx < 3;
                return (
                  <tr
                    key={item.id}
                    className={`border-b border-[#3b1b18]/60 transition-colors hover:bg-[#211312] ${
                      isPodium ? 'bg-[#16120c]/60' : ''
                    }`}
                  >
                    <td className="py-3 px-3 text-center font-bold tabular-nums">
                      {idx === 0 ? (
                        <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-[#d9ac3c] text-black font-cinzel text-xs shadow-md">
                          1
                        </span>
                      ) : idx === 1 ? (
                        <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-300 text-slate-900 font-cinzel text-xs shadow-md">
                          2
                        </span>
                      ) : idx === 2 ? (
                        <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-amber-700 text-white font-cinzel text-xs shadow-md">
                          3
                        </span>
                      ) : (
                        <span className="text-[#ab9a86]">#{idx + 1}</span>
                      )}
                    </td>

                    <td className="py-3 px-3 font-semibold text-[#f2e8d2] flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-[#241312] border border-[#3b1b18] overflow-hidden flex items-center justify-center flex-none">
                        {item.photo ? (
                          <img src={item.photo} alt={item.name} className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-[11px] font-bold text-[#d9ac3c]">
                            {item.name.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                      </div>
                      <span className="truncate max-w-[180px] sm:max-w-xs">{item.name}</span>
                    </td>

                    <td className="py-3 px-3 text-[#ab9a86]">{item.mod}</td>

                    <td className="py-3 px-3 text-center">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                          item.level >= 3
                            ? 'bg-purple-950/60 border-purple-500/50 text-purple-300'
                            : item.level === 2
                            ? 'bg-blue-950/60 border-blue-500/50 text-blue-300'
                            : 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
                        }`}
                      >
                        <Award className="w-3 h-3 shrink-0" />
                        <span>{item.levelTitle}</span>
                      </span>
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-400 font-bold text-sm">
                      {item.totalCardioMins} <span className="text-xs text-[#ab9a86] font-normal">min</span>
                    </td>

                    <td className="py-3 px-3 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <div className="w-24 h-2.5 rounded-full bg-[#241312] overflow-hidden border border-[#3b1b18]">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              item.reached
                                ? 'bg-gradient-to-r from-emerald-500 to-green-400'
                                : 'bg-gradient-to-r from-[#d9ac3c] to-[#e8c056]'
                            }`}
                            style={{ width: `${item.pct}%` }}
                          />
                        </div>
                        <span className="font-mono text-[11px] font-bold text-[#f2e8d2] tabular-nums w-10 text-right">
                          {item.pct}%
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div className="p-8 text-center text-xs text-[#ab9a86] bg-[#211312] rounded-xl border border-[#3b1b18]">
            Nenhum aluno cadastrado para exibir no ranking de cardio.
          </div>
        )}
      </div>
    </div>
  );
};
