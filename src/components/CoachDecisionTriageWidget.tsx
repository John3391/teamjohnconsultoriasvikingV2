import React, { useMemo, useState } from 'react';
import { Student } from '../types';
import { getPaymentStatus } from '../utils/calc';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ClipboardCheck,
  DollarSign,
  Flame,
  Loader2,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  Utensils,
} from 'lucide-react';

interface AthleteDecisionResult {
  studentId: string;
  studentName: string;
  needsUrgentAttention: {
    probability: number;
    confidence: number;
    flagged: boolean;
  };
  injuryFatigueRisk: {
    probability: number;
    confidence: number;
    flagged: boolean;
  };
  readyForProgression: {
    probability: number;
    confidence: number;
    flagged: boolean;
  };
  recommendedAction: {
    choice: string;
    label: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  churnRisk: {
    score: number;
    normalizedPct: number;
    topLevelLabel: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  adherenceQuality: {
    score: number;
    normalizedPct: number;
    topLevelLabel: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  priorityIndex: number;
}

interface CoachDecisionTriageWidgetProps {
  students: Student[];
  onSelectStudent: (id: string, view: 'per' | 'evol' | 'perfil') => void;
  onNavigateToFinancial: () => void;
  onOpenStudentDiet?: (studentId: string) => void;
}

const buildAthleteSnapshot = (student: Student) => {
  const now = Date.now();
  const logs = Array.isArray(student.logs) ? student.logs : [];
  const activityTimestamps: number[] = logs
    .map((l) => (l?.d ? new Date(`${l.d}T12:00:00`).getTime() : NaN))
    .filter((t) => Number.isFinite(t));

  if (student.lastWorkoutTime) {
    const t = new Date(student.lastWorkoutTime).getTime();
    if (Number.isFinite(t)) activityTimestamps.push(t);
  }
  if (student.lastWorkoutDate) {
    const t = new Date(`${student.lastWorkoutDate}T12:00:00`).getTime();
    if (Number.isFinite(t)) activityTimestamps.push(t);
  }
  if (Array.isArray(student.activityDates)) {
    student.activityDates.forEach((d) => {
      const t = d ? new Date(`${d}T12:00:00`).getTime() : NaN;
      if (Number.isFinite(t)) activityTimestamps.push(t);
    });
  }

  activityTimestamps.sort((a, b) => b - a);
  const daysSinceLastWorkout =
    activityTimestamps.length > 0
      ? Math.max(0, Math.floor((now - activityTimestamps[0]) / 86400000))
      : null;

  const cutoff14d = now - 14 * 86400000;
  const recentLogs = logs.filter((l) => {
    const t = l?.d ? new Date(`${l.d}T12:00:00`).getTime() : NaN;
    return Number.isFinite(t) && t >= cutoff14d;
  });

  const weeks = Array.isArray(student.weeks) ? student.weeks : [];
  const totalPublishedWeeks = weeks.filter((w) => Boolean(w.pub)).length;
  const completedWeeks = weeks.filter((w) => Boolean(w.fin)).length;
  const recentWeekPhases = weeks
    .slice(-4)
    .map((w) => w.ph)
    .filter(Boolean);

  const rpeValues = weeks
    .slice(-2)
    .flatMap((w) => (Array.isArray(w.ex) ? w.ex : []))
    .flatMap((ex) => {
      const loggedSetRpes =
        ex.rpe && typeof ex.rpe === 'object'
          ? Object.values(ex.rpe)
              .map((v) => Number(v))
              .filter((r) => Number.isFinite(r) && r >= 1 && r <= 10)
          : [];
      if (loggedSetRpes.length > 0) return loggedSetRpes;
      const prescribedRpe = Number(ex.r);
      return Number.isFinite(prescribedRpe) && prescribedRpe >= 1 && prescribedRpe <= 10
        ? [prescribedRpe]
        : [];
    });
  const avgRpe14d =
    rpeValues.length > 0
      ? Math.round((rpeValues.reduce((a, b) => a + b, 0) / rpeValues.length) * 10) / 10
      : null;

  const paymentStatus = getPaymentStatus(student).k as 'ok' | 'ven' | 'atr' | 'sem';

  const cutoff7d = now - 7 * 86400000;
  const mealLogs7d = (Array.isArray(student.mealLogs) ? student.mealLogs : []).filter((m) => {
    const t = m?.date ? new Date(`${m.date}T12:00:00`).getTime() : NaN;
    return Number.isFinite(t) && t >= cutoff7d;
  }).length;

  const upcomingCompDays = (Array.isArray(student.comps) ? student.comps : [])
    .map((c) => {
      const t = c?.d ? new Date(`${c.d}T12:00:00`).getTime() : NaN;
      return Number.isFinite(t) ? Math.round((t - now) / 86400000) : null;
    })
    .filter((d): d is number => d !== null && d >= -3)
    .sort((a, b) => a - b);

  const athleteNotesList = (Array.isArray(student.athleteNotes) ? student.athleteNotes : [])
    .slice(0, 3)
    .map((n) => (n.title ? `${n.title}: ${n.text || ''}` : n.text || '').trim())
    .filter(Boolean);

  const logNotesList = recentLogs
    .slice(-3)
    .map((l) => {
      const parts: string[] = [];
      if (l.notes) parts.push(l.notes);
      if (typeof l.readiness === 'number') parts.push(`disposição ${l.readiness}/5`);
      if (typeof l.stressLevel === 'number') parts.push(`estresse ${l.stressLevel}/5`);
      if (typeof l.sleepQuality === 'number') parts.push(`sono ${l.sleepQuality}/5`);
      return parts.join(' · ').trim();
    })
    .filter(Boolean);

  const recentNotes = [...athleteNotesList, ...logNotesList].slice(0, 5);

  return {
    id: student.id,
    name: student.name,
    modality: student.mod,
    daysSinceLastWorkout,
    recentLogs14d: recentLogs.length,
    avgRpe14d,
    completedWeeks,
    totalPublishedWeeks,
    paymentStatus,
    anamnesisStatus: student.anamnesis?.status || 'pendente',
    dietPublished: Boolean(student.dietPlan?.published),
    mealLogs7d,
    daysToNextComp: upcomingCompDays.length > 0 ? upcomingCompDays[0] : null,
    recentNotes,
    recentWeekPhases,
  };
};

const getActionTone = (choice: string) => {
  switch (choice) {
    case 'schedule_deload':
      return {
        border: 'border-amber-500/45',
        bg: 'bg-amber-500/12',
        text: 'text-amber-200',
      };
    case 'reactivate_checkin':
      return {
        border: 'border-[#c0261c]/55',
        bg: 'bg-[#c0261c]/15',
        text: 'text-red-200',
      };
    case 'progress_load':
      return {
        border: 'border-emerald-500/45',
        bg: 'bg-emerald-500/12',
        text: 'text-emerald-200',
      };
    case 'adjust_nutrition':
      return {
        border: 'border-sky-500/45',
        bg: 'bg-sky-500/12',
        text: 'text-sky-200',
      };
    case 'billing_followup':
      return {
        border: 'border-orange-500/45',
        bg: 'bg-orange-500/12',
        text: 'text-orange-200',
      };
    default:
      return {
        border: 'border-[#d9ac3c]/35',
        bg: 'bg-[#d9ac3c]/10',
        text: 'text-[#f2e8d2]',
      };
  }
};

export const CoachDecisionTriageWidget: React.FC<CoachDecisionTriageWidgetProps> = ({
  students,
  onSelectStudent,
  onNavigateToFinancial,
  onOpenStudentDiet,
}) => {
  const [selectedScope, setSelectedScope] = useState<string>('all');
  const [filterMode, setFilterMode] = useState<'all' | 'urgent' | 'fatigue' | 'progress'>('all');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [evaluatedAt, setEvaluatedAt] = useState<string | null>(null);
  const [results, setResults] = useState<AthleteDecisionResult[]>([]);

  const studentMap = useMemo(() => {
    const map = new Map<string, Student>();
    students.forEach((s) => map.set(s.id, s));
    return map;
  }, [students]);

  const handleRunTriage = async () => {
    if (students.length === 0 || isLoading) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const targetStudents =
        selectedScope === 'all'
          ? students.slice(0, 15)
          : students.filter((s) => s.id === selectedScope);

      if (targetStudents.length === 0) {
        setErrorMsg('Nenhum aluno encontrado para analisar.');
        setIsLoading(false);
        return;
      }

      const payload = {
        mode: 'athlete_triage' as const,
        athletes: targetStudents.map(buildAthleteSnapshot),
      };

      const res = await fetch('/api/ai-decision-triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok || !Array.isArray(data?.results)) {
        throw new Error(data?.error || 'Falha ao executar triagem calibrada.');
      }
      setResults(data.results);
      setEvaluatedAt(data.evaluatedAt || new Date().toISOString());
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível concluir a triagem agora.');
    } finally {
      setIsLoading(false);
    }
  };

  const summary = useMemo(() => {
    if (results.length === 0) {
      return { urgent: 0, fatigue: 0, progress: 0, avgAdherence: 0 };
    }
    const urgent = results.filter((r) => r.needsUrgentAttention.flagged).length;
    const fatigue = results.filter((r) => r.injuryFatigueRisk.flagged).length;
    const progress = results.filter((r) => r.readyForProgression.flagged).length;
    const avgAdherence = Math.round(
      results.reduce((acc, r) => acc + r.adherenceQuality.normalizedPct, 0) / results.length
    );
    return { urgent, fatigue, progress, avgAdherence };
  }, [results]);

  const visibleResults = useMemo(() => {
    return results.filter((r) => {
      if (filterMode === 'urgent') return r.needsUrgentAttention.flagged;
      if (filterMode === 'fatigue') return r.injuryFatigueRisk.flagged;
      if (filterMode === 'progress') return r.readyForProgression.flagged;
      return true;
    });
  }, [results, filterMode]);

  if (students.length === 0) return null;

  return (
    <section className="card-viking p-4 sm:p-5 border-[#d9ac3c]/40 bg-gradient-to-br from-[#1d100f] via-[#150b0b] to-[#110808]">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-[#3b1b18]">
        <div className="min-w-0">
          <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#d9ac3c] flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-[#d9ac3c] shrink-0" />
            <span>Triagem & Pontuação Calibrada de Alunos</span>
          </h3>
          <p className="text-xs text-[#ab9a86] mt-0.5">
            Classifica prioridades da turma por risco de evasão, fadiga/dor, qualidade de adesão e próxima ação recomendada.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedScope}
            onChange={(e) => setSelectedScope(e.target.value)}
            aria-label="Selecionar escopo da triagem"
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#120909] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs text-[#f2e8d2] focus:outline-none cursor-pointer"
          >
            <option value="all">
              Toda a turma ({Math.min(students.length, 15)} aluno{Math.min(students.length, 15) === 1 ? '' : 's'})
            </option>
            {students.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleRunTriage}
            disabled={isLoading}
            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-gradient-to-r from-[#e6be58] to-[#b8861e] text-[#171108] font-bold text-xs flex items-center gap-1.5 hover:brightness-110 disabled:opacity-60 cursor-pointer shadow-md"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Pontuando...</span>
              </>
            ) : (
              <>
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{results.length > 0 ? 'Reavaliar Turma' : 'Analisar & Priorizar'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="mt-3 p-3 rounded-xl bg-[#c0261c]/15 border border-[#c0261c]/50 text-xs text-red-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {results.length === 0 && !isLoading && !errorMsg && (
        <div className="mt-4 py-5 px-4 rounded-xl bg-[#140a0a] border border-[#3b1b18]/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-[#ab9a86] leading-relaxed">
            Clique em <strong className="text-[#f2e8d2]">Analisar & Priorizar</strong> para ordenar seus atletas por
            urgência de acompanhamento, identificar sinais de fadiga/RPE elevado e destacar quem está pronto para progredir carga.
          </div>
        </div>
      )}

      {results.length > 0 && (
        <div className="mt-4 space-y-4">
          {/* Summary Metric Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <button
              type="button"
              onClick={() => setFilterMode(filterMode === 'urgent' ? 'all' : 'urgent')}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                filterMode === 'urgent'
                  ? 'bg-[#c0261c]/20 border-[#c0261c]'
                  : 'bg-[#170c0c] border-[#3b1b18] hover:border-[#c0261c]/60'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] text-[#ab9a86]">
                <span>Atenção Urgente</span>
                <ShieldAlert className="w-3.5 h-3.5 text-red-400" />
              </div>
              <div className="mt-1 text-xl font-black text-red-300 tabular-nums">{summary.urgent}</div>
            </button>

            <button
              type="button"
              onClick={() => setFilterMode(filterMode === 'fatigue' ? 'all' : 'fatigue')}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                filterMode === 'fatigue'
                  ? 'bg-amber-500/20 border-amber-400'
                  : 'bg-[#170c0c] border-[#3b1b18] hover:border-amber-500/60'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] text-[#ab9a86]">
                <span>Fadiga / Dor</span>
                <Flame className="w-3.5 h-3.5 text-amber-400" />
              </div>
              <div className="mt-1 text-xl font-black text-amber-200 tabular-nums">{summary.fatigue}</div>
            </button>

            <button
              type="button"
              onClick={() => setFilterMode(filterMode === 'progress' ? 'all' : 'progress')}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                filterMode === 'progress'
                  ? 'bg-emerald-500/20 border-emerald-400'
                  : 'bg-[#170c0c] border-[#3b1b18] hover:border-emerald-500/60'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] text-[#ab9a86]">
                <span>Prontos p/ Progredir</span>
                <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              <div className="mt-1 text-xl font-black text-emerald-300 tabular-nums">{summary.progress}</div>
            </button>

            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                filterMode === 'all'
                  ? 'bg-[#221512] border-[#d9ac3c]/70'
                  : 'bg-[#170c0c] border-[#3b1b18] hover:border-[#d9ac3c]/50'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] text-[#ab9a86]">
                <span>Adesão Média</span>
                <Activity className="w-3.5 h-3.5 text-[#d9ac3c]" />
              </div>
              <div className="mt-1 text-xl font-black text-[#d9ac3c] tabular-nums">{summary.avgAdherence}%</div>
            </button>
          </div>

          {evaluatedAt && (
            <div className="flex items-center justify-between text-[11px] text-[#ab9a86]">
              <span>
                Mostrando <strong className="text-[#f2e8d2]">{visibleResults.length}</strong> de {results.length}{' '}
                atleta(s) ordenados por prioridade
              </span>
              <span>
                Atualizado às{' '}
                {new Date(evaluatedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          )}

          {/* Ranked Athlete Cards */}
          {visibleResults.length === 0 ? (
            <div className="p-4 rounded-xl bg-[#150b0b] border border-[#3b1b18] text-center text-xs text-[#ab9a86]">
              Nenhum aluno enquadrado neste filtro.{' '}
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className="text-[#d9ac3c] underline ml-1 cursor-pointer"
              >
                Ver todos
              </button>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
              {visibleResults.map((item, idx) => {
                const st = studentMap.get(item.studentId);
                const actionTone = getActionTone(item.recommendedAction.choice);
                const urgentPct = Math.round(item.needsUrgentAttention.probability * 100);
                const fatiguePct = Math.round(item.injuryFatigueRisk.probability * 100);
                const progPct = Math.round(item.readyForProgression.probability * 100);

                return (
                  <div
                    key={item.studentId}
                    className={`p-3.5 rounded-xl border transition-colors ${
                      item.needsUrgentAttention.flagged
                        ? 'bg-[#21100f] border-[#c0261c]/55'
                        : 'bg-[#170d0c] border-[#3b1b18]'
                    }`}
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-[#120909] border border-[#3b1b18] flex items-center justify-center text-xs font-black text-[#d9ac3c] tabular-nums shrink-0">
                          #{idx + 1}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <strong className="text-sm text-[#f2e8d2] truncate">{item.studentName}</strong>
                            {st?.mod && <span className="text-[11px] text-[#ab9a86]">· {st.mod}</span>}
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded border tabular-nums ${
                                item.priorityIndex >= 65
                                  ? 'bg-[#c0261c]/20 border-[#c0261c]/60 text-red-200'
                                  : item.priorityIndex >= 40
                                  ? 'bg-amber-500/15 border-amber-500/45 text-amber-200'
                                  : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                              }`}
                            >
                              Prioridade {item.priorityIndex}/100
                            </span>
                          </div>
                          <div
                            className={`mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${actionTone.bg} ${actionTone.border} ${actionTone.text}`}
                          >
                            <span>{item.recommendedAction.label}</span>
                            <span className="opacity-75 tabular-nums">
                              ({Math.round(item.recommendedAction.confidence * 100)}% conf.)
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Quick Coach Actions */}
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onSelectStudent(item.studentId, 'per')}
                          className="px-2.5 py-1.5 rounded-lg bg-[#241413] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#f2e8d2] flex items-center gap-1 cursor-pointer"
                        >
                          <span>Treinos</span>
                          <ArrowUpRight className="w-3 h-3 text-[#d9ac3c]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectStudent(item.studentId, 'evol')}
                          className="px-2.5 py-1.5 rounded-lg bg-[#241413] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#f2e8d2] cursor-pointer"
                        >
                          Evolução
                        </button>
                        {item.recommendedAction.choice === 'adjust_nutrition' && onOpenStudentDiet && (
                          <button
                            type="button"
                            onClick={() => onOpenStudentDiet(item.studentId)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-[11px] font-semibold text-emerald-200 flex items-center gap-1 cursor-pointer"
                          >
                            <Utensils className="w-3 h-3" />
                            <span>Dieta</span>
                          </button>
                        )}
                        {item.recommendedAction.choice === 'billing_followup' && (
                          <button
                            type="button"
                            onClick={onNavigateToFinancial}
                            className="px-2.5 py-1.5 rounded-lg bg-orange-500/15 border border-orange-500/40 text-[11px] font-semibold text-orange-200 flex items-center gap-1 cursor-pointer"
                          >
                            <DollarSign className="w-3 h-3" />
                            <span>Financeiro</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Calibrated Rubric Scores & Yes/No Checks */}
                    <div className="mt-3 pt-3 border-t border-[#3b1b18]/70 grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[#ab9a86]">Risco de Evasão</span>
                          <span className="font-bold text-[#f2e8d2] tabular-nums">
                            {item.churnRisk.normalizedPct}%
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#100808] overflow-hidden border border-[#3b1b18]/60">
                          <div
                            className={`h-full transition-all ${
                              item.churnRisk.normalizedPct >= 65
                                ? 'bg-[#c0261c]'
                                : item.churnRisk.normalizedPct >= 40
                                ? 'bg-amber-400'
                                : 'bg-emerald-500'
                            }`}
                            style={{ width: `${Math.max(4, item.churnRisk.normalizedPct)}%` }}
                          />
                        </div>
                        <p className="text-[10px] text-[#ab9a86] truncate" title={item.churnRisk.topLevelLabel}>
                          {item.churnRisk.topLevelLabel}
                        </p>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[#ab9a86]">Qualidade de Adesão</span>
                          <span className="font-bold text-[#f2e8d2] tabular-nums">
                            {item.adherenceQuality.normalizedPct}%
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#100808] overflow-hidden border border-[#3b1b18]/60">
                          <div
                            className={`h-full transition-all ${
                              item.adherenceQuality.normalizedPct >= 70
                                ? 'bg-emerald-500'
                                : item.adherenceQuality.normalizedPct >= 45
                                ? 'bg-[#d9ac3c]'
                                : 'bg-[#c0261c]'
                            }`}
                            style={{ width: `${Math.max(4, item.adherenceQuality.normalizedPct)}%` }}
                          />
                        </div>
                        <p className="text-[10px] text-[#ab9a86] truncate" title={item.adherenceQuality.topLevelLabel}>
                          {item.adherenceQuality.topLevelLabel}
                        </p>
                      </div>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#ab9a86] tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <ShieldAlert
                          className={`w-3.5 h-3.5 ${
                            item.needsUrgentAttention.flagged ? 'text-red-400' : 'text-[#ab9a86]/60'
                          }`}
                        />
                        Urgência: <strong className="text-[#f2e8d2]">{urgentPct}%</strong>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Flame
                          className={`w-3.5 h-3.5 ${
                            item.injuryFatigueRisk.flagged ? 'text-amber-400' : 'text-[#ab9a86]/60'
                          }`}
                        />
                        Fadiga/Dor: <strong className="text-[#f2e8d2]">{fatiguePct}%</strong>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2
                          className={`w-3.5 h-3.5 ${
                            item.readyForProgression.flagged ? 'text-emerald-400' : 'text-[#ab9a86]/60'
                          }`}
                        />
                        Progressão: <strong className="text-[#f2e8d2]">{progPct}%</strong>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
