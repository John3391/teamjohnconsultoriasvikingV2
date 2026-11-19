import React, { useMemo } from 'react';
import { Student, TeamStore } from '../types';
import { LIFTS } from '../utils/calc';
import { extractUnifiedExerciseSessions } from '../utils/performance';
import { Award, Users, TrendingUp, ShieldCheck, Zap } from 'lucide-react';

interface CompetitiveRmComparisonSectionProps {
  student: Student;
  store: TeamStore;
}

export const CompetitiveRmComparisonSection: React.FC<CompetitiveRmComparisonSectionProps> = ({
  student,
  store,
}) => {
  const studentBw = student.bw || 75;
  // Category bracket (e.g. 5kg intervals, or rounded to nearest 5 or 10)
  const categoryLimit = Math.ceil(studentBw / 5) * 5;
  const categoryTitle = `Sua Categoria de ~${categoryLimit}kg`;

  // Compute student's latest 1RM per lift
  const studentRms = useMemo(() => {
    const unifiedSessions = extractUnifiedExerciseSessions(student, store.lib);
    const map: Record<string, number> = { ...(student.rm || {}) };
    unifiedSessions.forEach((sess) => {
      if (sess.e1rm > 0) {
        map[sess.liftName] = Math.max(map[sess.liftName] || 0, Math.round(sess.e1rm));
      }
    });
    return map;
  }, [student, store.lib]);

  // Compute category peers & average 1RM per lift
  const categoryStats = useMemo(() => {
    const peers = store.students.filter((s) => {
      const peerBw = s.bw || 75;
      return Math.abs(peerBw - studentBw) <= 7.5;
    });

    const liftSums: Record<string, { totalRm: number; count: number }> = {};
    LIFTS.forEach((lift) => {
      liftSums[lift] = { totalRm: 0, count: 0 };
    });

    peers.forEach((peer) => {
      const peerSessions = extractUnifiedExerciseSessions(peer, store.lib);
      const peerRms: Record<string, number> = { ...(peer.rm || {}) };
      peerSessions.forEach((sess) => {
        if (sess.e1rm > 0) {
          peerRms[sess.liftName] = Math.max(peerRms[sess.liftName] || 0, Math.round(sess.e1rm));
        }
      });

      LIFTS.forEach((lift) => {
        const val = peerRms[lift] || 0;
        if (val > 0) {
          liftSums[lift].totalRm += val;
          liftSums[lift].count += 1;
        }
      });
    });

    const averages: Record<string, number> = {};
    LIFTS.forEach((lift) => {
      const data = liftSums[lift];
      averages[lift] = data.count > 0 ? Math.round(data.totalRm / data.count) : 0;
    });

    return {
      peersCount: peers.length,
      averages,
    };
  }, [store.students, store.lib, studentBw]);

  // Calculations for total and comparison
  const comparisonData = useMemo(() => {
    let studentTotal = 0;
    let categoryTotalAvg = 0;
    let liftsCompared = 0;

    const items = LIFTS.map((lift) => {
      const studentVal = studentRms[lift] || 0;
      const categoryAvg = categoryStats.averages[lift] || 0;
      const diffKg = studentVal - categoryAvg;
      const diffPct = categoryAvg > 0 ? Math.round((diffKg / categoryAvg) * 100) : 0;

      if (studentVal > 0) studentTotal += studentVal;
      if (categoryAvg > 0) {
        categoryTotalAvg += categoryAvg;
        liftsCompared += 1;
      }

      return {
        lift,
        studentVal,
        categoryAvg,
        diffKg,
        diffPct,
      };
    });

    const totalDiffKg = studentTotal - categoryTotalAvg;
    const totalDiffPct = categoryTotalAvg > 0 ? Math.round((totalDiffKg / categoryTotalAvg) * 100) : 0;

    return {
      items,
      studentTotal,
      categoryTotalAvg,
      totalDiffKg,
      totalDiffPct,
      liftsCompared,
    };
  }, [studentRms, categoryStats]);

  return (
    <div className="card-viking p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
            <Award className="w-5 h-5 text-[#d9ac3c] shrink-0" />
            <span>Posicionamento Competitivo · {categoryTitle}</span>
          </h3>
          <p className="text-xs text-[#ab9a86] mt-0.5">
            Comparativo entre o seu RM atual e a média de {categoryStats.peersCount} atleta(s) da sua faixa de peso corporal ({studentBw} kg)
          </p>
        </div>

        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-xs font-bold text-[#f2e8d2] self-start sm:self-auto">
          <Users className="w-4 h-4 text-[#d9ac3c]" />
          <span>{categoryStats.peersCount} na categoria</span>
        </div>
      </div>

      {/* Summary Banner */}
      <div className="p-4 rounded-xl bg-gradient-to-r from-[#211312] to-[#150c0c] border border-[#3b1b18] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="text-[11px] font-bold text-[#ab9a86] uppercase tracking-wider">
            Soma dos Três Levantamentos (Total)
          </span>
          <div className="flex items-baseline gap-3">
            <span className="text-xl md:text-2xl font-bold font-cinzel text-[#f2e8d2] tabular-nums">
              {comparisonData.studentTotal} kg
            </span>
            <span className="text-xs text-[#ab9a86]">
              Média da categoria: <strong className="text-[#f5d478]">{comparisonData.categoryTotalAvg} kg</strong>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {comparisonData.totalDiffPct >= 0 ? (
            <div className="px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-500/50 text-emerald-400 text-xs font-bold flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4" />
              <span>+{comparisonData.totalDiffPct}% acima da média</span>
            </div>
          ) : (
            <div className="px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-500/50 text-amber-400 text-xs font-bold flex items-center gap-1.5">
              <Zap className="w-4 h-4" />
              <span>{comparisonData.totalDiffPct}% da média</span>
            </div>
          )}
        </div>
      </div>

      {/* Lift-by-Lift Comparison Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {comparisonData.items.map((item) => {
          const hasData = item.studentVal > 0;
          const maxScale = Math.max(item.studentVal, item.categoryAvg, 100);
          const studentBarWidth = Math.min(100, Math.round((item.studentVal / maxScale) * 100));
          const categoryBarWidth = Math.min(100, Math.round((item.categoryAvg / maxScale) * 100));

          return (
            <div
              key={item.lift}
              className="p-4 rounded-xl bg-[#150c0c] border border-[#3b1b18] space-y-3 relative overflow-hidden"
            >
              <div className="flex items-center justify-between">
                <span className="font-cinzel text-xs font-bold text-[#f2e8d2]">{item.lift}</span>
                {hasData && item.categoryAvg > 0 && (
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      item.diffKg >= 0
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                    }`}
                  >
                    {item.diffKg >= 0 ? `+${item.diffKg} kg` : `${item.diffKg} kg`}
                  </span>
                )}
              </div>

              <div className="space-y-2 text-xs">
                {/* Student Bar */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#ab9a86]">Seu 1RM:</span>
                    <span className="font-bold text-[#d9ac3c] tabular-nums">
                      {hasData ? `${item.studentVal} kg` : 'Não registrado'}
                    </span>
                  </div>
                  <div className="w-full bg-[#211312] h-2 rounded-full overflow-hidden border border-[#3b1b18]">
                    <div
                      className="bg-gradient-to-r from-[#e8c056] to-[#b88a22] h-full rounded-full transition-all duration-500"
                      style={{ width: `${studentBarWidth}%` }}
                    />
                  </div>
                </div>

                {/* Category Average Bar */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#ab9a86]">Média da Categoria:</span>
                    <span className="font-bold text-[#f2e8d2] tabular-nums">
                      {item.categoryAvg > 0 ? `${item.categoryAvg} kg` : 'Sem dados'}
                    </span>
                  </div>
                  <div className="w-full bg-[#211312] h-2 rounded-full overflow-hidden border border-[#3b1b18]">
                    <div
                      className="bg-[#52352b] h-full rounded-full transition-all duration-500"
                      style={{ width: `${categoryBarWidth}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-2 pt-1 text-[11px] text-[#ab9a86]">
        <ShieldCheck className="w-4 h-4 text-[#d9ac3c] shrink-0" />
        <span>
          O ranking competitivo utiliza estimativas de 1RM (e1RM) e registros oficiais consolidados na plataforma.
        </span>
      </div>
    </div>
  );
};
