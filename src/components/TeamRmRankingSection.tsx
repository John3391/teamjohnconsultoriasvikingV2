import React, { useMemo } from 'react';
import { Student, ExerciseLibraryItem } from '../types';
import { LIFTS } from '../utils/calc';
import { extractUnifiedExerciseSessions } from '../utils/performance';
import { Trophy, Share2 } from 'lucide-react';
import { appToast } from './AppDialogHost';

interface TeamRmRankingSectionProps {
  students: Student[];
  lib: ExerciseLibraryItem[];
}

interface StudentRmRankingStats {
  id: string;
  name: string;
  mod: string;
  photo: string | null;
  avgGoalPct: number;
  configuredLiftsCount: number;
  bestLiftName: string;
  bestLiftPct: number;
}

export const TeamRmRankingSection: React.FC<TeamRmRankingSectionProps> = ({
  students,
  lib,
}) => {
  const rankingData = useMemo(() => {
    const stats: StudentRmRankingStats[] = students.map((s) => {
      const unifiedSessions = extractUnifiedExerciseSessions(s, lib);
      const latestRms: Record<string, number> = { ...(s.rm || {}) };
      unifiedSessions.forEach((sess) => {
        if (sess.e1rm > 0) {
          latestRms[sess.liftName] = Math.max(
            latestRms[sess.liftName] || 0,
            Math.round(sess.e1rm)
          );
        }
      });

      const targets = s.rmTargets || {};
      let totalPct = 0;
      let count = 0;
      let bestLiftName = '—';
      let bestLiftPct = 0;

      LIFTS.forEach((lift: string) => {
        const cur = latestRms[lift] || 0;
        const tgt = targets[lift] || 0;
        if (tgt > 0 && cur > 0) {
          const pct = Math.round((cur / tgt) * 100);
          totalPct += pct;
          count += 1;
          if (pct > bestLiftPct) {
            bestLiftPct = pct;
            bestLiftName = `${lift} (${pct}%)`;
          }
        }
      });

      const avgGoalPct = count > 0 ? Math.round(totalPct / count) : 0;

      return {
        id: s.id,
        name: s.name,
        mod: s.mod,
        photo: s.photo || null,
        avgGoalPct,
        configuredLiftsCount: count,
        bestLiftName,
        bestLiftPct,
      };
    });

    stats.sort((a, b) => b.avgGoalPct - a.avgGoalPct);
    return stats;
  }, [students, lib]);

  const handleExportWhatsAppReport = async () => {
    if (rankingData.length === 0) {
      appToast('Nenhum dado de RM disponível para exportar.', 'info');
      return;
    }

    let reportText = `🏆 *RANKING DO TIME · METAS DE 1RM — TEAM JOHN* 🏆\n\n`;
    rankingData.forEach((item, idx) => {
      const emoji = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `•`;
      reportText += `${emoji} *#${idx + 1} ${item.name}* (${item.mod})\n`;
      reportText += `   🎯 Progresso Médio: *${item.avgGoalPct}%* das metas | Destaque: ${item.bestLiftName}\n\n`;
    });
    reportText += `_Evolução implacável de força e potência! Força e honra! 💪🔥_`;

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(reportText);
        appToast('Ranking de 1RM copiado para a área de transferência!', 'success');
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = reportText;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        appToast('Ranking de 1RM copiado!', 'success');
      }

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
            <Trophy className="w-5 h-5 text-[#d9ac3c] shrink-0" />
            <span>Ranking do Time · Metas de 1RM & Cargas</span>
          </h3>
          <p className="text-xs text-[#ab9a86] mt-0.5">
            Competição saudável entre os atletas com base no percentual de alcance das metas de força máxima (Agachamento, Supino e Terra)
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportWhatsAppReport}
          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-md self-start sm:self-auto shrink-0"
          title="Exportar Ranking via WhatsApp"
        >
          <Share2 className="w-4 h-4" />
          <span>Exportar Ranking 1RM</span>
        </button>
      </div>

      <div className="space-y-2.5">
        {rankingData.map((item, idx) => {
          const rankEmoji = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;

          return (
            <div
              key={item.id}
              className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all ${
                idx === 0
                  ? 'bg-gradient-to-r from-[#2a2008] to-[#1c1204] border-[#d9ac3c] shadow-md'
                  : 'bg-[#150c0c] border-[#3b1b18] hover:border-[#d9ac3c]/50'
              }`}
            >
              <div className="flex items-center gap-3">
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center font-cinzel text-sm font-bold shrink-0 ${
                    idx === 0
                      ? 'bg-[#d9ac3c] text-black shadow-lg'
                      : idx === 1
                      ? 'bg-slate-300 text-black'
                      : idx === 2
                      ? 'bg-amber-700 text-white'
                      : 'bg-[#211312] border border-[#3b1b18] text-[#ab9a86]'
                  }`}
                >
                  {rankEmoji}
                </div>

                <div className="w-10 h-10 rounded-full border border-[#d9ac3c]/60 bg-[#211312] overflow-hidden flex items-center justify-center font-cinzel text-sm font-bold text-[#d9ac3c] shrink-0">
                  {item.photo ? (
                    <img src={item.photo} alt={item.name} className="w-full h-full object-cover" />
                  ) : (
                    item.name[0] || '?'
                  )}
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <strong className="text-sm font-bold text-[#f2e8d2] truncate">
                      {item.name}
                    </strong>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#211312] border border-[#3b1b18] text-[#ab9a86] shrink-0">
                      {item.mod}
                    </span>
                  </div>
                  <span className="text-xs text-[#ab9a86] block truncate">
                    {item.configuredLiftsCount > 0
                      ? `Destaque: ${item.bestLiftName}`
                      : 'Nenhuma meta de RM configurada'}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 border-t sm:border-t-0 pt-2 sm:pt-0 border-[#3b1b18]">
                <div className="text-right">
                  <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] block">
                    Progresso Médio
                  </span>
                  <strong
                    className={`text-base font-mono font-bold tabular-nums ${
                      item.avgGoalPct >= 100 ? 'text-emerald-400' : 'text-[#d9ac3c]'
                    }`}
                  >
                    {item.avgGoalPct}%
                  </strong>
                </div>

                {item.avgGoalPct > 0 && (
                  <div className="w-24 sm:w-32 bg-[#211312] h-2.5 rounded-full overflow-hidden border border-[#3b1b18]">
                    <div
                      className={`h-full rounded-full ${
                        item.avgGoalPct >= 100
                          ? 'bg-emerald-400'
                          : 'bg-gradient-to-r from-[#c0261c] to-[#d9ac3c]'
                      }`}
                      style={{ width: `${Math.min(100, item.avgGoalPct)}%` }}
                    />
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {rankingData.length === 0 && (
          <div className="p-8 text-center text-[#ab9a86] bg-[#211312] rounded-xl border border-[#3b1b18]">
            Nenhum aluno cadastrado no time.
          </div>
        )}
      </div>
    </div>
  );
};
