import React, { useMemo, useState } from 'react';
import { Student, ExerciseLibraryItem } from '../types';
import { LIFTS, LIFT_COLORS } from '../utils/calc';
import { extractUnifiedExerciseSessions } from '../utils/performance';
import { Trophy, Dumbbell, Medal, Scale } from 'lucide-react';

interface TopLiftsRankingSectionProps {
  students: Student[];
  currentStudentId: string;
  lib: ExerciseLibraryItem[];
  readOnly?: boolean;
  onSelectStudentId?: (id: string) => void;
}

type LiftName = (typeof LIFTS)[number];

interface LiftRankEntry {
  id: string;
  name: string;
  mod: string;
  bw: number;
  photo: string | null;
  rmKg: number;
  relBw: number;
}

export const TopLiftsRankingSection: React.FC<TopLiftsRankingSectionProps> = ({
  students,
  currentStudentId,
  lib,
  readOnly = true,
  onSelectStudentId,
}) => {
  const [sortMode, setSortMode] = useState<'kg' | 'rel'>('kg');
  const [mobileLiftTab, setMobileLiftTab] = useState<'all' | LiftName>('all');

  const rankingsByLift = useMemo(() => {
    const perStudentRms = students.map((s) => {
      const unifiedSessions = extractUnifiedExerciseSessions(s, lib);
      const bestByLift: Record<string, number> = { ...(s.rm || {}) };

      unifiedSessions.forEach((sess) => {
        if (sess.e1rm > 0) {
          const rounded = Math.round(sess.e1rm);
          bestByLift[sess.liftName] = Math.max(bestByLift[sess.liftName] || 0, rounded);
        }
      });

      return {
        student: s,
        bestByLift,
      };
    });

    const result: Record<
      LiftName,
      {
        top5: LiftRankEntry[];
        allSorted: LiftRankEntry[];
        currentRank: number | null;
        currentEntry: LiftRankEntry | null;
        leaderValue: number;
      }
    > = {
      Agachamento: { top5: [], allSorted: [], currentRank: null, currentEntry: null, leaderValue: 0 },
      Supino: { top5: [], allSorted: [], currentRank: null, currentEntry: null, leaderValue: 0 },
      Terra: { top5: [], allSorted: [], currentRank: null, currentEntry: null, leaderValue: 0 },
    };

    LIFTS.forEach((lift) => {
      const entries: LiftRankEntry[] = perStudentRms
        .map(({ student, bestByLift }) => {
          const rmKg = Math.round((bestByLift[lift] || 0) * 10) / 10;
          const bw = student.bw && student.bw > 0 ? student.bw : 0;
          const relBw = bw > 0 && rmKg > 0 ? Math.round((rmKg / bw) * 100) / 100 : 0;
          return {
            id: student.id,
            name: student.name,
            mod: student.mod,
            bw,
            photo: student.photo || null,
            rmKg,
            relBw,
          };
        })
        .filter((entry) => entry.rmKg > 0);

      entries.sort((a, b) => {
        if (sortMode === 'rel') {
          if (b.relBw !== a.relBw) return b.relBw - a.relBw;
        }
        if (b.rmKg !== a.rmKg) return b.rmKg - a.rmKg;
        return a.name.localeCompare(b.name);
      });

      const currentIdx = entries.findIndex((e) => e.id === currentStudentId);
      const leader = entries[0];
      const leaderValue = leader ? (sortMode === 'rel' ? leader.relBw : leader.rmKg) : 0;

      result[lift] = {
        top5: entries.slice(0, 5),
        allSorted: entries,
        currentRank: currentIdx !== -1 ? currentIdx + 1 : null,
        currentEntry: currentIdx !== -1 ? entries[currentIdx] : null,
        leaderValue,
      };
    });

    return result;
  }, [students, lib, currentStudentId, sortMode]);

  const displayedLifts = mobileLiftTab === 'all' ? LIFTS : [mobileLiftTab];

  return (
    <div className="card-viking p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="font-cinzel text-base md:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
            <Trophy className="w-5 h-5 text-[#d9ac3c] shrink-0" />
            <span>Top 5 da Equipe por Levantamento</span>
          </h3>
          <p className="text-xs text-[#ab9a86] mt-0.5">
            Maiores marcas de 1RM em Agachamento, Supino e Terra para estimular a superação entre os atletas do time
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          {/* Metric Toggle: Absolute kg vs Relative BW */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#150c0c] border border-[#3b1b18]">
            <button
              type="button"
              onClick={() => setSortMode('kg')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                sortMode === 'kg'
                  ? 'bg-[#d9ac3c] text-[#17130a]'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              <Dumbbell className="w-3.5 h-3.5" />
              <span>Carga (kg)</span>
            </button>
            <button
              type="button"
              onClick={() => setSortMode('rel')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                sortMode === 'rel'
                  ? 'bg-[#d9ac3c] text-[#17130a]'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
              title="Classificar pela razão entre 1RM e peso corporal"
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Força Relativa (×PC)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Quick Filter Pills for Lift Focus */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setMobileLiftTab('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer border ${
            mobileLiftTab === 'all'
              ? 'bg-[#d9ac3c]/20 border-[#d9ac3c] text-[#d9ac3c]'
              : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
          }`}
        >
          Todos os Levantamentos
        </button>
        {LIFTS.map((lift, idx) => (
          <button
            key={lift}
            type="button"
            onClick={() => setMobileLiftTab(lift)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer border flex items-center gap-1.5 ${
              mobileLiftTab === lift
                ? 'bg-[#d9ac3c]/20 border-[#d9ac3c] text-[#f2e8d2]'
                : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
            }`}
          >
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: LIFT_COLORS[idx] }}
            />
            <span>{lift}</span>
          </button>
        ))}
      </div>

      {/* 3-Column Leaderboard Grid */}
      <div
        className={`grid gap-4 ${
          displayedLifts.length === 1 ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-3'
        }`}
      >
        {displayedLifts.map((lift) => {
          const liftIdx = LIFTS.indexOf(lift);
          const accentColor = LIFT_COLORS[liftIdx] || '#d9ac3c';
          const data = rankingsByLift[lift];
          const isCurrentOutsideTop5 =
            data.currentRank !== null && data.currentRank > 5 && data.currentEntry !== null;

          return (
            <div
              key={lift}
              className="rounded-xl bg-[#150c0c] border border-[#3b1b18] p-4 flex flex-col justify-between space-y-3"
              style={{ borderTopColor: accentColor, borderTopWidth: '3px' }}
            >
              {/* Lift Card Header */}
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#3b1b18]">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: accentColor }}
                  />
                  <h4 className="font-cinzel text-sm font-bold text-[#f2e8d2]">{lift}</h4>
                </div>
                <span className="text-[11px] font-semibold text-[#ab9a86] tabular-nums">
                  {data.allSorted.length} {data.allSorted.length === 1 ? 'atleta' : 'atletas'}
                </span>
              </div>

              {/* Top 5 List */}
              {data.top5.length > 0 ? (
                <div className="space-y-2 flex-1">
                  {data.top5.map((entry, rankIdx) => {
                    const isCurrent = entry.id === currentStudentId;
                    const value = sortMode === 'rel' ? entry.relBw : entry.rmKg;
                    const barPct =
                      data.leaderValue > 0
                        ? Math.min(100, Math.round((value / data.leaderValue) * 100))
                        : 0;

                    const rankBadgeClass =
                      rankIdx === 0
                        ? 'bg-[#d9ac3c] text-[#17130a] shadow-md'
                        : rankIdx === 1
                        ? 'bg-slate-300 text-slate-900'
                        : rankIdx === 2
                        ? 'bg-amber-700 text-white'
                        : 'bg-[#211312] border border-[#3b1b18] text-[#ab9a86]';

                    const canSelect = !readOnly && Boolean(onSelectStudentId);

                    return (
                      <div
                        key={entry.id}
                        onClick={() => canSelect && onSelectStudentId?.(entry.id)}
                        className={`p-2.5 rounded-xl border transition-all space-y-1.5 ${
                          isCurrent
                            ? 'bg-gradient-to-r from-[#2a2008] to-[#1c1204] border-[#d9ac3c]'
                            : 'bg-[#1c1010] border-[#3b1b18]/80 hover:border-[#d9ac3c]/40'
                        } ${canSelect ? 'cursor-pointer' : ''}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-6 h-6 rounded-full flex items-center justify-center font-cinzel text-[11px] font-bold shrink-0 ${rankBadgeClass}`}
                            >
                              {rankIdx + 1}º
                            </span>

                            <div className="w-7 h-7 rounded-full border border-[#d9ac3c]/40 bg-[#211312] overflow-hidden flex items-center justify-center text-[10px] font-bold text-[#d9ac3c] shrink-0">
                              {entry.photo ? (
                                <img
                                  src={entry.photo}
                                  alt={entry.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                entry.name.slice(0, 2).toUpperCase()
                              )}
                            </div>

                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-bold text-[#f2e8d2] truncate">
                                  {entry.name}
                                </span>
                                {isCurrent && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#d9ac3c]/20 border border-[#d9ac3c]/50 text-[#f5d478] text-[9px] font-bold uppercase shrink-0">
                                    Você
                                  </span>
                                )}
                              </div>
                              <span className="text-[10px] text-[#ab9a86] block truncate tabular-nums">
                                {entry.bw > 0 ? `${entry.bw} kg PC` : entry.mod}
                                {entry.relBw > 0 && sortMode === 'kg'
                                  ? ` · ${entry.relBw}× PC`
                                  : sortMode === 'rel'
                                  ? ` · ${entry.rmKg} kg`
                                  : ''}
                              </span>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <span
                              className="text-sm font-mono font-bold tabular-nums block"
                              style={{ color: rankIdx === 0 ? accentColor : '#f2e8d2' }}
                            >
                              {sortMode === 'rel' ? `${entry.relBw}×` : `${entry.rmKg} kg`}
                            </span>
                          </div>
                        </div>

                        {/* Proportional bar vs #1 */}
                        <div className="w-full bg-[#150c0c] h-1.5 rounded-full overflow-hidden border border-[#3b1b18]/60">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${barPct}%`,
                              backgroundColor: accentColor,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-6 text-center text-xs text-[#ab9a86] bg-[#1c1010] rounded-xl border border-[#3b1b18]/70">
                  Nenhum registro de 1RM em {lift} até o momento.
                </div>
              )}

              {/* Current athlete rank footer if outside Top 5 */}
              {isCurrentOutsideTop5 && data.currentEntry && (
                <div className="pt-2 border-t border-[#3b1b18] flex items-center justify-between text-[11px] bg-[#211312]/70 px-3 py-2 rounded-lg">
                  <span className="text-[#ab9a86] flex items-center gap-1.5">
                    <Medal className="w-3.5 h-3.5 text-[#d9ac3c]" />
                    <span>
                      Sua posição: <strong className="text-[#d9ac3c]">#{data.currentRank}</strong>
                    </span>
                  </span>
                  <span className="font-mono font-bold text-[#f2e8d2] tabular-nums">
                    {sortMode === 'rel'
                      ? `${data.currentEntry.relBw}× PC`
                      : `${data.currentEntry.rmKg} kg`}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
