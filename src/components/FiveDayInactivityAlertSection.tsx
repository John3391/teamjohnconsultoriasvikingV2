import React, { useMemo, useState } from 'react';
import { Student } from '../types';
import { formatDateBR, formatWhatsAppPhoneDigits } from '../utils/calc';
import { getLocalDateISO } from '../utils/nutrition';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  Utensils,
} from 'lucide-react';

interface FiveDayInactivityAlertSectionProps {
  students: Student[];
  teamName?: string;
  onOpenWorkout: (studentId: string) => void;
  onOpenDiet: (studentId: string) => void;
}

type InactivityFilter = 'all' | 'both' | 'workout' | 'diet';

interface StudentInactivityRecord {
  student: Student;
  lastWorkoutDate: string | null;
  lastDietDate: string | null;
  workoutDays: number | null;
  dietDays: number | null;
  workoutMissing: boolean;
  dietMissing: boolean;
  missingBoth: boolean;
  severityScore: number;
}

const isValidISODate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value);

const diffDaysFromToday = (dateISO: string | null, todayISO: string): number | null => {
  if (!dateISO || !isValidISODate(dateISO)) return null;
  const [y, m, d] = dateISO.slice(0, 10).split('-').map(Number);
  const [ty, tm, td] = todayISO.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d || !ty || !tm || !td) return null;
  const lastMs = new Date(y, m - 1, d, 12, 0, 0).getTime();
  const todayMs = new Date(ty, tm - 1, td, 12, 0, 0).getTime();
  return Math.max(0, Math.round((todayMs - lastMs) / 864e5));
};

const getLatestWorkoutCheckInDate = (s: Student): string | null => {
  const dates: string[] = [];
  if (isValidISODate(s.lastWorkoutDate)) dates.push(s.lastWorkoutDate.slice(0, 10));
  if (isValidISODate(s.lastWorkoutTime)) dates.push(s.lastWorkoutTime.slice(0, 10));
  (s.activityDates || []).forEach((d) => {
    if (isValidISODate(d)) dates.push(d.slice(0, 10));
  });
  (s.logs || []).forEach((l) => {
    if (isValidISODate(l.d)) dates.push(l.d.slice(0, 10));
  });
  (s.healthLogs || []).forEach((h) => {
    if (isValidISODate(h.d)) dates.push(h.d.slice(0, 10));
  });
  (s.weeks || []).forEach((w) => {
    (w.ex || []).forEach((x) => {
      if (isValidISODate(x.ku)) dates.push(x.ku.slice(0, 10));
      if (isValidISODate(x.fb?.d)) dates.push(x.fb!.d.slice(0, 10));
    });
  });
  if (dates.length === 0) return null;
  dates.sort();
  return dates[dates.length - 1];
};

const getLatestDietLogDate = (s: Student): string | null => {
  const dates: string[] = [];
  (s.mealLogs || []).forEach((m) => {
    if ((m.items || []).length > 0 && isValidISODate(m.date)) {
      dates.push(m.date.slice(0, 10));
    }
  });
  if (s.mealNotes) {
    Object.entries(s.mealNotes).forEach(([dateKey, noteObj]) => {
      if (
        isValidISODate(dateKey) &&
        noteObj &&
        ((noteObj.note && noteObj.note.trim().length > 0) || Boolean(noteObj.adherenceMood))
      ) {
        dates.push(dateKey.slice(0, 10));
      }
    });
  }
  if (dates.length === 0) return null;
  dates.sort();
  return dates[dates.length - 1];
};

const buildReminderWhatsAppUrl = (
  rec: StudentInactivityRecord,
  teamName?: string
): string => {
  const firstName = (rec.student.name || 'Atleta').trim().split(/\s+/)[0];
  const label = teamName?.trim() || 'Team John Consultorias';
  const missingPart = rec.missingBoth
    ? 'check-in de treino e registro de dieta'
    : rec.workoutMissing
    ? 'check-in de treino'
    : 'registro de dieta';

  const text = [
    `Olá ${firstName}! Tudo bem?`,
    `Notei aqui no app *${label}* que você está há 5 dias ou mais sem ${missingPart}.`,
    'Como está a rotina esta semana? Se precisar ajustar algum horário, carga ou refeição, me avise para mantermos sua evolução em dia!',
  ].join('\n\n');

  const phoneDigits = formatWhatsAppPhoneDigits(rec.student.phone);
  const query = phoneDigits
    ? `phone=${encodeURIComponent(phoneDigits)}&text=${encodeURIComponent(text)}`
    : `text=${encodeURIComponent(text)}`;
  return `https://api.whatsapp.com/send?${query}`;
};

export const FiveDayInactivityAlertSection: React.FC<FiveDayInactivityAlertSectionProps> = ({
  students,
  teamName,
  onOpenWorkout,
  onOpenDiet,
}) => {
  const [filter, setFilter] = useState<InactivityFilter>('all');
  const [collapsed, setCollapsed] = useState(false);

  const todayISO = getLocalDateISO();

  const records = useMemo<StudentInactivityRecord[]>(() => {
    const flagged: StudentInactivityRecord[] = [];
    students.forEach((student) => {
      const lastWorkoutDate = getLatestWorkoutCheckInDate(student);
      const lastDietDate = getLatestDietLogDate(student);
      const workoutDays = diffDaysFromToday(lastWorkoutDate, todayISO);
      const dietDays = diffDaysFromToday(lastDietDate, todayISO);

      const workoutMissing = workoutDays === null || workoutDays >= 5;
      const dietMissing = dietDays === null || dietDays >= 5;

      if (!workoutMissing && !dietMissing) return;

      const missingBoth = workoutMissing && dietMissing;
      const wWeight = workoutMissing ? (workoutDays ?? 999) : 0;
      const dWeight = dietMissing ? (dietDays ?? 999) : 0;
      const severityScore = (missingBoth ? 10000 : 0) + Math.max(wWeight, dWeight);

      flagged.push({
        student,
        lastWorkoutDate,
        lastDietDate,
        workoutDays,
        dietDays,
        workoutMissing,
        dietMissing,
        missingBoth,
        severityScore,
      });
    });

    flagged.sort((a, b) => {
      if (b.severityScore !== a.severityScore) return b.severityScore - a.severityScore;
      return a.student.name.localeCompare(b.student.name, 'pt-BR');
    });
    return flagged;
  }, [students, todayISO]);

  const counts = useMemo(() => {
    let both = 0;
    let workout = 0;
    let diet = 0;
    records.forEach((r) => {
      if (r.missingBoth) both += 1;
      if (r.workoutMissing) workout += 1;
      if (r.dietMissing) diet += 1;
    });
    return { all: records.length, both, workout, diet };
  }, [records]);

  const visibleRecords = useMemo(() => {
    if (filter === 'both') return records.filter((r) => r.missingBoth);
    if (filter === 'workout') return records.filter((r) => r.workoutMissing);
    if (filter === 'diet') return records.filter((r) => r.dietMissing);
    return records;
  }, [records, filter]);

  const formatMetricStatus = (
    label: string,
    days: number | null,
    lastDate: string | null,
    isMissing: boolean
  ) => {
    if (!isMissing) {
      const when = days === 0 ? 'hoje' : days === 1 ? 'há 1d' : `há ${days}d`;
      return `${label}: em dia (${when})`;
    }
    if (days === null || !lastDate) {
      return `${label}: sem registros`;
    }
    return `${label}: há ${days}d (${formatDateBR(lastDate)})`;
  };

  if (records.length === 0) {
    return (
      <section className="card-viking p-4 border-emerald-500/40 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="p-2 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </span>
          <div>
            <h3 className="font-cinzel text-sm sm:text-base font-bold text-emerald-300">
              Acompanhamento de 5 Dias · Tudo em Dia
            </h3>
            <p className="text-xs text-[#ab9a86]">
              Todos os {students.length} aluno(s) exibiram check-in de treino e registro de dieta nos últimos 5 dias.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="card-viking p-4 sm:p-5 border-[#c0261c]/80 bg-gradient-to-br from-[#230e0d] to-[#120909] space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="p-2 rounded-xl bg-[#c0261c]/20 text-[#f87171] border border-[#c0261c]/60 shrink-0 mt-0.5">
            <AlertTriangle className="w-5 h-5" />
          </span>
          <div>
            <h3 className="font-cinzel text-base md:text-lg font-bold text-[#f87171] tabular-nums">
              Alerta de Inatividade · 5+ Dias sem Treino ou Dieta ({records.length})
            </h3>
            <p className="text-xs text-[#ab9a86]">
              Alunos sem check-in de treino ou registro de alimentação nos últimos 5 dias para contato rápido.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#1a0d0c] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors"
        >
          <span>{collapsed ? 'Mostrar Lista' : 'Recolher'}</span>
          {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
        </button>
      </div>

      {!collapsed && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all' as const, label: `Todos (${counts.all})` },
              { id: 'both' as const, label: `Sem Treino e Dieta (${counts.both})` },
              { id: 'workout' as const, label: `Sem Treino 5d+ (${counts.workout})` },
              { id: 'diet' as const, label: `Sem Dieta 5d+ (${counts.diet})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer tabular-nums ${
                  filter === tab.id
                    ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                    : 'bg-[#170c0b] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {visibleRecords.length === 0 ? (
            <div className="p-4 rounded-xl bg-[#140a0a] border border-[#3b1b18] text-center text-xs text-[#ab9a86]">
              Nenhum aluno nesta categoria nos últimos 5 dias.
            </div>
          ) : (
            <div className="rounded-xl border border-[#3b1b18] bg-[#120909] divide-y divide-[#3b1b18]/80 max-h-[420px] overflow-y-auto">
              {visibleRecords.map((rec) => {
                const waUrl = buildReminderWhatsAppUrl(rec, teamName);
                const workoutStatusText = formatMetricStatus(
                  'Treino',
                  rec.workoutDays,
                  rec.lastWorkoutDate,
                  rec.workoutMissing
                );
                const dietStatusText = formatMetricStatus(
                  'Dieta',
                  rec.dietDays,
                  rec.lastDietDate,
                  rec.dietMissing
                );

                return (
                  <div
                    key={rec.student.id}
                    className="p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-[#1a0d0c]/80 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full border border-[#d9ac3c]/70 bg-[#211312] overflow-hidden flex items-center justify-center font-cinzel text-sm font-bold text-[#d9ac3c] shrink-0">
                        {rec.student.photo ? (
                          <img
                            src={rec.student.photo}
                            alt={rec.student.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          rec.student.name[0] || '?'
                        )}
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <strong className="text-sm font-bold text-[#f2e8d2] truncate">
                            {rec.student.name}
                          </strong>
                          <span className="text-[11px] text-[#ab9a86]">
                            {rec.student.mod}
                          </span>
                          {rec.missingBoth && (
                            <span className="text-[11px] font-semibold text-[#f87171]">
                              · Prioridade (ambos ausentes)
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums">
                          <span
                            className={
                              rec.workoutMissing
                                ? 'text-[#f87171] font-semibold'
                                : 'text-emerald-300'
                            }
                          >
                            {workoutStatusText}
                          </span>
                          <span aria-hidden="true" className="text-[#5c3631]">
                            ·
                          </span>
                          <span
                            className={
                              rec.dietMissing
                                ? 'text-amber-300 font-semibold'
                                : 'text-emerald-300'
                            }
                          >
                            {dietStatusText}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenWorkout(rec.student.id)}
                        className="min-h-[40px] px-3 py-2 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Calendar className="w-3.5 h-3.5 text-[#d9ac3c]" />
                        <span>Treino</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenDiet(rec.student.id)}
                        className="min-h-[40px] px-3 py-2 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-emerald-400 text-xs font-semibold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Utensils className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Dieta</span>
                      </button>

                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#132c1d] border border-emerald-500/70 hover:bg-emerald-600/25 text-emerald-200 font-bold text-xs flex items-center gap-1.5 transition-colors"
                      >
                        <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                        <span>Cobrar WhatsApp</span>
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
};
