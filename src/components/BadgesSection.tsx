import React, { useMemo, useState } from 'react';
import { Student, ExerciseLibraryItem } from '../types';
import { calculateStudentVolumeSummary } from '../utils/performance';
import { LIFTS, formatDateBR } from '../utils/calc';
import {
  Trophy,
  Flame,
  Crown,
  Zap,
  Target,
  Medal,
  Check,
  Lock,
  Award,
} from 'lucide-react';


interface BadgesSectionProps {
  student: Student;
  lib: ExerciseLibraryItem[];
}

export interface EvaluatedBadge {
  id: string;
  title: string;
  description: string;
  category: 'pr' | 'sequencia' | 'volume';
  tier: 'bronze' | 'prata' | 'ouro' | 'lendario';
  iconKey: 'trophy' | 'flame' | 'crown' | 'zap' | 'target' | 'medal';
  unlocked: boolean;
  unlockedAt?: string;
  progressCurrent: number;
  progressTarget: number;
  progressLabel: string;
}

export const BadgesSection: React.FC<BadgesSectionProps> = ({ student, lib }) => {
  const [badgeFilter, setBadgeFilter] = useState<'all' | 'pr' | 'sequencia' | 'volume' | 'unlocked'>('all');

  const achievementSummary = useMemo(() => {
    const existingBadgesMap = new Map<string, string>();
    (student.badges || []).forEach((b) => {
      existingBadgesMap.set(b.id, b.unlockedAt || '');
    });

    // 1. Calculate stats
    const logs = student.logs || [];
    const validLogs = logs.filter((l) => l.k > 0);
    const prCount = validLogs.length;

    // Sequence calculation (consecutive active training days)
    const activitySet = new Set<string>();
    (student.activityDates || []).forEach((d) => activitySet.add(d));
    validLogs.forEach((l) => {
      if (l.d) activitySet.add(l.d.slice(0, 10));
    });
    (student.weeks || []).forEach((w) => {
      (w.ex || []).forEach((x) => {
        if (x.ku) activitySet.add(String(x.ku).slice(0, 10));
      });
    });

    const sortedDates = Array.from(activitySet).sort();
    let currentStreak = 0;
    let longestStreak = 0;
    let tempStreak = 0;
    let prevDate: Date | null = null;

    sortedDates.forEach((dateStr) => {
      const dt = new Date(dateStr + 'T12:00:00');
      if (!prevDate) {
        tempStreak = 1;
      } else {
        const diffDays = Math.round((dt.getTime() - prevDate.getTime()) / 864e5);
        if (diffDays === 1) {
          tempStreak += 1;
        } else if (diffDays > 1) {
          tempStreak = 1;
        }
      }
      prevDate = dt;
      longestStreak = Math.max(longestStreak, tempStreak);
    });

    // Current streak check against today / yesterday
    if (sortedDates.length > 0) {
      const todayStr = new Date().toISOString().slice(0, 10);
      const yesterdayStr = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
      const lastActive = sortedDates[sortedDates.length - 1];
      if (lastActive === todayStr || lastActive === yesterdayStr) {
        currentStreak = tempStreak;
      } else {
        currentStreak = 0;
      }
    }

    // Volume calculation (total executed tonnage in tons)
    const volSummary = calculateStudentVolumeSummary(student, lib);
    const totalTons = volSummary.totalExecutedTons;

    // Max RM across main lifts
    let maxRm = 0;
    LIFTS.forEach((lift) => {
      const r = student.rm?.[lift] || 0;
      if (r > maxRm) maxRm = r;
    });

    const definedBadges: EvaluatedBadge[] = [
      // Volume badges
      {
        id: 'vol_bronze',
        title: 'Trabalhador de Ferro',
        description: 'Acumular 5 toneladas de volume total de treino.',
        category: 'volume',
        tier: 'bronze',
        iconKey: 'medal',
        unlocked: totalTons >= 5 || existingBadgesMap.has('vol_bronze'),
        unlockedAt: existingBadgesMap.get('vol_bronze') || (totalTons >= 5 ? new Date().toISOString().slice(0, 10) : undefined),
        progressCurrent: totalTons,
        progressTarget: 5,
        progressLabel: `${totalTons.toFixed(1)} / 5.0 t`,
      },
      {
        id: 'vol_prata',
        title: 'Titanium Tonnage',
        description: 'Acumular 25 toneladas de volume total de treino.',
        category: 'volume',
        tier: 'prata',
        iconKey: 'trophy',
        unlocked: totalTons >= 25 || existingBadgesMap.has('vol_prata'),
        unlockedAt: existingBadgesMap.get('vol_prata') || (totalTons >= 25 ? new Date().toISOString().slice(0, 10) : undefined),
        progressCurrent: totalTons,
        progressTarget: 25,
        progressLabel: `${totalTons.toFixed(1)} / 25.0 t`,
      },
      {
        id: 'vol_ouro',
        title: 'Colosso de Aço',
        description: 'Acumular 100 toneladas de volume total de treino.',
        category: 'volume',
        tier: 'ouro',
        iconKey: 'crown',
        unlocked: totalTons >= 100 || existingBadgesMap.has('vol_ouro'),
        unlockedAt: existingBadgesMap.get('vol_ouro') || (totalTons >= 100 ? new Date().toISOString().slice(0, 10) : undefined),
        progressCurrent: totalTons,
        progressTarget: 100,
        progressLabel: `${totalTons.toFixed(1)} / 100.0 t`,
      },

      // PR / RM badges
      {
        id: 'pr_bronze',
        title: 'Caçador de PRs',
        description: 'Registrar ao menos 3 recordes de carga (PRs).',
        category: 'pr',
        tier: 'bronze',
        iconKey: 'target',
        unlocked: prCount >= 3 || maxRm >= 120 || existingBadgesMap.has('pr_bronze'),
        unlockedAt: existingBadgesMap.get('pr_bronze') || (prCount >= 3 || maxRm >= 120 ? new Date().toISOString().slice(0, 10) : undefined),
        progressCurrent: prCount,
        progressTarget: 3,
        progressLabel: `${prCount} / 3 PRs`,
      },
      {
        id: 'pr_prata',
        title: 'Força Bruta',
        description: 'Alcançar 150 kg ou mais em qualquer levantamento principal.',
        category: 'pr',
        tier: 'prata',
        iconKey: 'zap',
        unlocked: maxRm >= 150 || existingBadgesMap.has('pr_prata'),
        unlockedAt: existingBadgesMap.get('pr_prata') || (maxRm >= 150 ? new Date().toISOString().slice(0, 10) : undefined),
        progressCurrent: maxRm,
        progressTarget: 150,
        progressLabel: `${maxRm} / 150 kg`,
      },
      {
        id: 'pr_ouro',
        title: 'Mestre do Powerlifting',
        description: 'Alcançar 200 kg ou mais em qualquer levantamento principal.',
        category: 'pr',
        tier: 'ouro',
        iconKey: 'trophy',
        unlocked: maxRm >= 200 || existingBadgesMap.has('pr_ouro'),
        unlockedAt: existingBadgesMap.get('pr_ouro') || (maxRm >= 200 ? new Date().toISOString().slice(0, 10) : undefined),
        progressCurrent: maxRm,
        progressTarget: 200,
        progressLabel: `${maxRm} / 200 kg`,
      },

      // Streak badges
      {
        id: 'streak_7',
        title: 'Constância Viking',
        description: 'Manter uma sequência de 7 dias consecutivos de treino.',
        category: 'sequencia',
        tier: 'bronze',
        iconKey: 'flame',
        unlocked: longestStreak >= 7 || existingBadgesMap.has('streak_7'),
        unlockedAt: existingBadgesMap.get('streak_7') || (longestStreak >= 7 ? new Date().toISOString().slice(0, 10) : undefined),
        progressCurrent: longestStreak,
        progressTarget: 7,
        progressLabel: `${longestStreak} / 7 dias`,
      },
      {
        id: 'streak_30',
        title: 'Guerreiro Implacável',
        description: 'Manter uma sequência de 30 dias consecutivos de dedicação.',
        category: 'sequencia',
        tier: 'lendario',
        iconKey: 'crown',
        unlocked: longestStreak >= 30 || existingBadgesMap.has('streak_30'),
        unlockedAt: existingBadgesMap.get('streak_30') || (longestStreak >= 30 ? new Date().toISOString().slice(0, 10) : undefined),
        progressCurrent: longestStreak,
        progressTarget: 30,
        progressLabel: `${longestStreak} / 30 dias`,
      },
    ];

    const totalUnlocked = definedBadges.filter((b) => b.unlocked).length;

    return {
      badges: definedBadges,
      stats: {
        totalCount: definedBadges.length,
        totalUnlocked,
        prCount,
        currentStreak,
        longestStreak,
        totalTons,
      },
    };
  }, [student, lib]);

  const filteredBadges = achievementSummary.badges.filter((b) => {
    if (badgeFilter === 'pr') return b.category === 'pr';
    if (badgeFilter === 'sequencia') return b.category === 'sequencia';
    if (badgeFilter === 'volume') return b.category === 'volume';
    if (badgeFilter === 'unlocked') return b.unlocked;
    return true;
  });

  const tierStyles: Record<
    EvaluatedBadge['tier'],
    { label: string; border: string; badgeBg: string; text: string; iconBg: string }
  > = {
    bronze: {
      label: 'Bronze',
      border: 'border-[#b87333]/60',
      badgeBg: 'bg-[#b87333]/15 border-[#b87333]/50 text-[#e09c5c]',
      text: 'text-[#e09c5c]',
      iconBg: 'bg-[#b87333]/20 text-[#e09c5c] border-[#b87333]/50',
    },
    prata: {
      label: 'Prata',
      border: 'border-slate-300/50',
      badgeBg: 'bg-slate-400/15 border-slate-300/40 text-slate-200',
      text: 'text-slate-200',
      iconBg: 'bg-slate-400/20 text-slate-200 border-slate-300/50',
    },
    ouro: {
      label: 'Ouro',
      border: 'border-[#d9ac3c]/75',
      badgeBg: 'bg-[#d9ac3c]/20 border-[#d9ac3c]/60 text-[#d9ac3c]',
      text: 'text-[#d9ac3c]',
      iconBg: 'bg-[#d9ac3c]/20 text-[#d9ac3c] border-[#d9ac3c]/60',
    },
    lendario: {
      label: 'Lendário',
      border: 'border-[#c0261c]/80',
      badgeBg: 'bg-[#c0261c]/20 border-[#c0261c]/60 text-[#f87171]',
      text: 'text-[#f87171]',
      iconBg: 'bg-gradient-to-br from-[#c0261c]/30 to-[#d9ac3c]/25 text-[#d9ac3c] border-[#d9ac3c]/70',
    },
  };

  const renderBadgeIcon = (iconKey: EvaluatedBadge['iconKey'], unlocked: boolean) => {
    const cls = unlocked ? 'w-5 h-5' : 'w-5 h-5 opacity-45';
    switch (iconKey) {
      case 'trophy':
        return <Trophy className={cls} />;
      case 'flame':
        return <Flame className={cls} />;
      case 'crown':
        return <Crown className={cls} />;
      case 'zap':
        return <Zap className={cls} />;
      case 'target':
        return <Target className={cls} />;
      default:
        return <Medal className={cls} />;
    }
  };

  const { stats } = achievementSummary;

  return (
    <div className="card-viking p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#3b1b18]">
        <div className="flex items-center gap-2.5">
          <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40">
            <Award className="w-5 h-5" />
          </span>
          <div>
            <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c]">
              Salão de Conquistas & Medalhas
            </h3>
            <p className="text-xs text-[#ab9a86]">
              Emblemas desbloqueados por marcos de volume de treino, recordes (PRs) e consistência.
            </p>
          </div>
        </div>
        <div className="px-3 py-1.5 rounded-xl bg-[#160d0d] border border-[#d9ac3c]/40 text-xs font-bold text-[#d9ac3c] tabular-nums">
          {stats.totalUnlocked} / {stats.totalCount} Conquistadas
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="p-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
          <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] block">
            Volume Total
          </span>
          <strong className="font-cinzel text-lg text-[#d9ac3c] tabular-nums">
            {stats.totalTons.toFixed(1)} t
          </strong>
        </div>
        <div className="p-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
          <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] block">
            Sequência Atual
          </span>
          <strong className="font-cinzel text-lg text-[#f2e8d2] tabular-nums">
            {stats.currentStreak}d
          </strong>
        </div>
        <div className="p-2.5 rounded-xl bg-[#160d0d] border border-[#3b1b18]">
          <span className="text-[10px] uppercase tracking-wider text-[#ab9a86] block">
            Melhor Sequência
          </span>
          <strong
            className={`font-cinzel text-lg tabular-nums ${
              stats.longestStreak >= 7 ? 'text-[#d9ac3c]' : 'text-[#f2e8d2]'
            }`}
          >
            {stats.longestStreak}d
          </strong>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { id: 'all', label: `Todas (${achievementSummary.badges.length})` },
            { id: 'volume', label: 'Volume de Treino' },
            { id: 'pr', label: 'Marcos de Carga (PRs)' },
            { id: 'sequencia', label: 'Consistência' },
            { id: 'unlocked', label: `Conquistadas (${stats.totalUnlocked})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setBadgeFilter(tab.id)}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
              badgeFilter === tab.id
                ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                : 'bg-[#160d0d] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Medals Grid */}
      {filteredBadges.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {filteredBadges.map((badge) => {
            const style = tierStyles[badge.tier];
            const pct =
              badge.progressTarget > 0
                ? Math.min(100, Math.round((badge.progressCurrent / badge.progressTarget) * 100))
                : 0;
            return (
              <div
                key={badge.id}
                className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-2.5 ${
                  badge.unlocked
                    ? `bg-gradient-to-br from-[#211512] to-[#130a09] ${style.border} shadow-md`
                    : 'bg-[#120b0a] border-[#3b1b18]/80 opacity-80'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center flex-none ${
                      badge.unlocked
                        ? style.iconBg
                        : 'bg-[#1b1110] border-[#3b1b18] text-[#ab9a86]'
                    }`}
                  >
                    {renderBadgeIcon(badge.iconKey, badge.unlocked)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <strong
                        className={`text-xs font-bold leading-snug ${
                          badge.unlocked ? 'text-[#f2e8d2]' : 'text-[#ab9a86]'
                        }`}
                      >
                        {badge.title}
                      </strong>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border ${
                          badge.unlocked
                            ? style.badgeBg
                            : 'bg-[#1a1110] border-[#3b1b18] text-[#ab9a86]'
                        }`}
                      >
                        {style.label}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#ab9a86] mt-0.5 leading-relaxed">
                      {badge.description}
                    </p>
                  </div>
                </div>

                {badge.unlocked ? (
                  <div className="flex items-center justify-between pt-2 border-t border-[#3b1b18]/60 text-[10px]">
                    <span className={`font-bold flex items-center gap-1 ${style.text}`}>
                      <Check className="w-3 h-3" />
                      <span>Conquistada</span>
                    </span>
                    <span className="text-[#ab9a86] tabular-nums">
                      {badge.unlockedAt ? `Em ${formatDateBR(badge.unlockedAt)}` : 'Ativa'}
                    </span>
                  </div>
                ) : (
                  <div className="space-y-1 pt-1">
                    <div className="flex items-center justify-between text-[10px] text-[#ab9a86]">
                      <span className="flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5" />
                        <span>Bloqueada</span>
                      </span>
                      <span className="tabular-nums font-semibold text-[#d9ac3c]/80">
                        {badge.progressLabel}
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[#241312] overflow-hidden border border-[#3b1b18]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#c0261c] to-[#d9ac3c] transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="p-6 rounded-xl bg-[#160d0d] border border-[#3b1b18] text-center text-xs text-[#ab9a86]">
          Nenhuma medalha conquistada nesta categoria. Continue registrando seus treinos e PRs!
        </div>
      )}
    </div>
  );
};
