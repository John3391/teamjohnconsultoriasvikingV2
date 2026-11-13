import React, { useState } from 'react';
import { Student, TeamStore, StudentGoal, GoalTerm, GoalType, GoalStatus } from '../types';
import { formatDateBR, iso, uid } from '../utils/calc';
import { appConfirm } from './AppDialogHost';
import {
  X,
  Edit,
  Trash2,
  Trophy,
  Target,
  Plus,
  Zap,
  Mountain,
  CheckCircle2,
  Dumbbell,
  Scale,
  Sparkles,
  ArrowUpRight,
  Activity,
  RotateCcw,
  BarChart2,
} from 'lucide-react';

interface GoalsSectionProps {
  store: TeamStore;
  studentFilter: string;
  onChangeStudentFilter: (id: string) => void;
  onUpdateStore?: (newStore: TeamStore) => void;
  onOpenMonthlyReport: () => void;
}

export const GoalsSection: React.FC<GoalsSectionProps> = ({
  store,
  studentFilter,
  onChangeStudentFilter,
  onUpdateStore,
  onOpenMonthlyReport,
}) => {
  const { students } = store;

  const [goalTermFilter, setGoalTermFilter] = useState<
    'all' | 'curto' | 'longo' | 'em_andamento' | 'concluida'
  >('all');
  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<{ studentId: string; goal?: StudentGoal } | null>(
    null
  );

  // Goal Form Fields
  const [formStudentId, setFormStudentId] = useState<string>(students[0]?.id || '');
  const [formTitle, setFormTitle] = useState('');
  const [formTerm, setFormTerm] = useState<GoalTerm>('curto');
  const [formType, setFormType] = useState<GoalType>('1rm');
  const [formTargetLift, setFormTargetLift] = useState('Supino');
  const [formStartVal, setFormStartVal] = useState<number>(80);
  const [formCurrentVal, setFormCurrentVal] = useState<number>(80);
  const [formTargetVal, setFormTargetVal] = useState<number>(90);
  const [formUnit, setFormUnit] = useState('kg');
  const [formDeadline, setFormDeadline] = useState('');
  const [formNotes, setFormNotes] = useState('');

  // Quick Progress Update Modal
  const [progressModalData, setProgressModalData] = useState<{
    student: Student;
    goal: StudentGoal;
    newVal: number;
  } | null>(null);

  interface GoalEntry {
    goal: StudentGoal;
    student: Student;
  }

  const allGoals: GoalEntry[] = [];
  students.forEach((s) => {
    (s.goals || []).forEach((g) => {
      allGoals.push({ goal: g, student: s });
    });
  });

  const filteredGoals = allGoals.filter(({ goal, student }) => {
    if (studentFilter !== 'all' && student.id !== studentFilter) return false;
    if (goalTermFilter === 'curto') return goal.term === 'curto';
    if (goalTermFilter === 'longo') return goal.term === 'longo';
    if (goalTermFilter === 'em_andamento') return goal.status === 'em_andamento';
    if (goalTermFilter === 'concluida') return goal.status === 'concluida';
    return true;
  });

  const activeGoalsCount = allGoals.filter((x) => x.goal.status === 'em_andamento').length;
  const shortTermActiveCount = allGoals.filter(
    (x) => x.goal.term === 'curto' && x.goal.status === 'em_andamento'
  ).length;
  const longTermActiveCount = allGoals.filter(
    (x) => x.goal.term === 'longo' && x.goal.status === 'em_andamento'
  ).length;
  const completedGoalsCount = allGoals.filter((x) => x.goal.status === 'concluida').length;

  const getEndOfCurrentMonthISO = () => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
  };

  const getGoalDeadlineInfo = (deadline: string, status: GoalStatus) => {
    if (status === 'concluida') {
      return {
        text: 'Concluída',
        badgeClass: 'bg-emerald-950/80 text-emerald-400 border border-emerald-600/40',
      };
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(deadline + 'T00:00:00');
    const diffDays = Math.ceil((target.getTime() - today.getTime()) / 864e5);
    const isEndOfMonth = deadline === getEndOfCurrentMonthISO();

    if (diffDays < 0) {
      return {
        text: `Atrasada (${Math.abs(diffDays)}d)`,
        badgeClass: 'bg-[#401210] text-[#f87171] border border-[#c0261c]',
      };
    }
    if (diffDays === 0) {
      return {
        text: 'Vence Hoje',
        badgeClass: 'bg-amber-950/90 text-amber-300 border border-amber-500',
      };
    }
    if (isEndOfMonth) {
      return {
        text: `Fim do Mês (${diffDays}d)`,
        badgeClass: 'bg-[#291710] text-[#d9ac3c] border border-[#d9ac3c]/60 font-bold',
      };
    }
    if (diffDays <= 7) {
      return {
        text: `Faltam ${diffDays}d`,
        badgeClass: 'bg-amber-950/60 text-amber-300 border border-amber-600/50',
      };
    }
    return {
      text: `Faltam ${diffDays}d`,
      badgeClass: 'bg-[#1e1313] text-[#ab9a86] border border-[#3b1b18]',
    };
  };

  const handleOpenNewGoalModal = (studentId?: string) => {
    const targetStudent =
      students.find((s) => s.id === (studentId || studentFilter)) || students[0];
    const sId = targetStudent ? targetStudent.id : '';
    setFormStudentId(sId);
    setFormTerm('curto');
    setFormType('1rm');
    setFormTargetLift('Supino');

    const defaultRm = (targetStudent?.rm && targetStudent.rm['Supino']) || 80;
    setFormStartVal(defaultRm);
    setFormCurrentVal(defaultRm);
    setFormTargetVal(defaultRm + 5);
    setFormUnit('kg');
    setFormDeadline(getEndOfCurrentMonthISO());
    setFormTitle('Bater recorde de 1RM no supino até o fim do mês');
    setFormNotes('Foco em pausa no peito de 2s e overshooting controlado na semana final.');
    setEditingGoal(null);
    setIsGoalModalOpen(true);
  };

  const handleOpenEditGoalModal = (studentId: string, goal: StudentGoal) => {
    setFormStudentId(studentId);
    setFormTitle(goal.title);
    setFormTerm(goal.term);
    setFormType(goal.type);
    setFormTargetLift(goal.targetLift || 'Supino');
    setFormStartVal(goal.startVal !== undefined ? goal.startVal : goal.currentVal);
    setFormCurrentVal(goal.currentVal);
    setFormTargetVal(goal.targetVal);
    setFormUnit(goal.unit || 'kg');
    setFormDeadline(goal.deadline);
    setFormNotes(goal.notes || '');
    setEditingGoal({ studentId, goal });
    setIsGoalModalOpen(true);
  };

  const handleFormStudentChange = (newStudentId: string) => {
    setFormStudentId(newStudentId);
    const targetStudent = students.find((s) => s.id === newStudentId);
    if (!targetStudent) return;
    if (formType === '1rm') {
      const rm = targetStudent.rm[formTargetLift] || 80;
      setFormStartVal(rm);
      setFormCurrentVal(rm);
      setFormTargetVal(rm + 5);
    } else if (formType === 'peso_corporal') {
      const bw = targetStudent.bw || 80;
      setFormStartVal(bw);
      setFormCurrentVal(bw);
      setFormTargetVal(bw + 2);
    }
  };

  const handleFormLiftChange = (lift: string) => {
    setFormTargetLift(lift);
    const targetStudent = students.find((s) => s.id === formStudentId);
    const rm = (targetStudent?.rm && targetStudent.rm[lift]) || 80;
    setFormStartVal(rm);
    setFormCurrentVal(rm);
    setFormTargetVal(rm + 5);
    if (formTerm === 'curto') {
      setFormTitle(`Bater recorde de 1RM no ${lift.toLowerCase()} até o fim do mês`);
    } else {
      setFormTitle(`Alcançar marca histórica de 1RM no ${lift.toLowerCase()}`);
    }
  };

  const handleFormTypeChange = (type: GoalType) => {
    setFormType(type);
    const targetStudent = students.find((s) => s.id === formStudentId);
    if (type === '1rm') {
      const rm = (targetStudent?.rm && targetStudent.rm[formTargetLift]) || 80;
      setFormUnit('kg');
      setFormStartVal(rm);
      setFormCurrentVal(rm);
      setFormTargetVal(rm + 5);
      setFormTitle(`Bater recorde de 1RM no ${formTargetLift.toLowerCase()} até o fim do mês`);
    } else if (type === 'peso_corporal') {
      const bw = targetStudent?.bw || 80;
      setFormUnit('kg');
      setFormStartVal(bw);
      setFormCurrentVal(bw);
      setFormTargetVal(bw + 2);
      setFormTitle(`Atingir ${bw + 2}kg de peso corporal com consistência`);
    } else if (type === 'consistencia') {
      setFormUnit('treinos');
      setFormStartVal(0);
      setFormCurrentVal(0);
      setFormTargetVal(16);
      setFormTitle('Completar 16 sessões de treino no mês sem faltas');
    } else {
      setFormUnit('kg');
      setFormTitle('Superar objetivo de força na periodização');
    }
  };

  const handleSaveGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formStudentId || !formTitle.trim()) return;

    const updatedStudents = store.students.map((s) => {
      if (s.id !== formStudentId) return s;
      const goals = [...(s.goals || [])];

      if (editingGoal && editingGoal.goal) {
        const updatedGoals = goals.map((g) => {
          if (g.id === editingGoal.goal?.id) {
            return {
              ...g,
              title: formTitle.trim(),
              term: formTerm,
              type: formType,
              ...(formType === '1rm' ? { targetLift: formTargetLift } : {}),
              startVal: Number(formStartVal),
              currentVal: Number(formCurrentVal),
              targetVal: Number(formTargetVal),
              unit: formUnit.trim() || 'kg',
              deadline: formDeadline || getEndOfCurrentMonthISO(),
              notes: formNotes.trim(),
            };
          }
          return g;
        });
        return { ...s, goals: updatedGoals };
      } else {
        const newGoal: StudentGoal = {
          id: uid(),
          title: formTitle.trim(),
          term: formTerm,
          type: formType,
          ...(formType === '1rm' ? { targetLift: formTargetLift } : {}),
          startVal: Number(formStartVal),
          currentVal: Number(formCurrentVal),
          targetVal: Number(formTargetVal),
          unit: formUnit.trim() || 'kg',
          deadline: formDeadline || getEndOfCurrentMonthISO(),
          createdAt: iso(new Date()),
          status: 'em_andamento',
          notes: formNotes.trim(),
        };
        return { ...s, goals: [...goals, newGoal] };
      }
    });

    onUpdateStore?.({ ...store, students: updatedStudents });
    setIsGoalModalOpen(false);
    setEditingGoal(null);
  };

  const handleToggleGoalStatus = (studentId: string, goalId: string) => {
    const updatedStudents = store.students.map((s) => {
      if (s.id !== studentId) return s;
      const updatedGoals = (s.goals || []).map((g) => {
        if (g.id === goalId) {
          const nextStatus: GoalStatus = g.status === 'concluida' ? 'em_andamento' : 'concluida';
          return {
            ...g,
            status: nextStatus,
            ...(nextStatus === 'concluida' ? { achievedAt: iso(new Date()) } : {}),
          };
        }
        return g;
      });
      return { ...s, goals: updatedGoals };
    });
    onUpdateStore?.({ ...store, students: updatedStudents });
  };

  const handleDeleteGoal = async (studentId: string, goalId: string) => {
    if (!(await appConfirm('Deseja realmente excluir esta meta?', { title: 'Excluir Meta', confirmLabel: 'Excluir', danger: true }))) return;
    const updatedStudents = store.students.map((s) => {
      if (s.id !== studentId) return s;
      return { ...s, goals: (s.goals || []).filter((g) => g.id !== goalId) };
    });
    onUpdateStore?.({ ...store, students: updatedStudents });
  };

  const handleSaveProgressUpdate = () => {
    if (!progressModalData) return;
    const { student, goal, newVal } = progressModalData;
    const isNowCompleted = newVal >= goal.targetVal;

    const updatedStudents = store.students.map((s) => {
      if (s.id !== student.id) return s;
      const updatedGoals = (s.goals || []).map((g) => {
        if (g.id === goal.id) {
          return {
            ...g,
            currentVal: newVal,
            status: isNowCompleted ? ('concluida' as GoalStatus) : g.status,
            ...(isNowCompleted
              ? { achievedAt: iso(new Date()) }
              : g.achievedAt
              ? { achievedAt: g.achievedAt }
              : {}),
          };
        }
        return g;
      });
      return { ...s, goals: updatedGoals };
    });

    onUpdateStore?.({ ...store, students: updatedStudents });
    setProgressModalData(null);
  };

  const handleSyncWithStudentRM = () => {
    if (!progressModalData) return;
    const { student, goal } = progressModalData;
    if (goal.type === '1rm' && goal.targetLift) {
      const studentRm = student.rm[goal.targetLift] || goal.currentVal;
      setProgressModalData({ ...progressModalData, newVal: studentRm });
    } else if (goal.type === 'peso_corporal') {
      const studentBw = student.bw || goal.currentVal;
      setProgressModalData({ ...progressModalData, newVal: studentBw });
    }
  };

  return (
    <div id="clan-goals-section" className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 card-viking p-5">
        <div className="flex items-center gap-3">
          <span className="p-2 rounded-lg bg-[#d9ac3c]/15 text-[#d9ac3c]">
            <Target className="w-6 h-6" />
          </span>
          <div>
            <h2 className="font-cinzel text-lg md:text-xl font-bold text-[#d9ac3c]">
              Metas de Curto & Longo Prazo
            </h2>
            <p className="text-xs text-[#ab9a86] tabular-nums">
              {allGoals.length} metas cadastradas · Acompanhe objetivos específicos dos guerreiros.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onOpenMonthlyReport}
            className="px-3.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] font-bold text-xs flex items-center gap-1.5 hover:text-[#d9ac3c] cursor-pointer transition-all whitespace-nowrap"
          >
            <BarChart2 className="w-4 h-4 text-[#d9ac3c]" />
            <span>Relatório RPE (PDF)</span>
          </button>

          <button
            onClick={() => handleOpenNewGoalModal()}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs flex items-center gap-1.5 shadow-md hover:brightness-110 cursor-pointer transition-all whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Definir Nova Meta</span>
          </button>
        </div>
      </div>

      {/* Metrics Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-center">
          <span className="text-[11px] text-[#ab9a86] uppercase font-bold flex items-center justify-center gap-1">
            <Activity className="w-3.5 h-3.5 text-[#d9ac3c]" /> Metas Ativas
          </span>
          <b className="font-cinzel text-2xl font-bold text-[#d9ac3c] block mt-1 tabular-nums">
            {activeGoalsCount}
          </b>
          <span className="text-[10px] text-[#ab9a86]">em andamento</span>
        </div>

        <div className="p-3.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-center">
          <span className="text-[11px] text-[#ab9a86] uppercase font-bold flex items-center justify-center gap-1">
            <Zap className="w-3.5 h-3.5 text-amber-400" /> Curto Prazo
          </span>
          <b className="font-cinzel text-2xl font-bold text-amber-400 block mt-1 tabular-nums">
            {shortTermActiveCount}
          </b>
          <span className="text-[10px] text-[#ab9a86]">semanas / fim do mês</span>
        </div>

        <div className="p-3.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-center">
          <span className="text-[11px] text-[#ab9a86] uppercase font-bold flex items-center justify-center gap-1">
            <Mountain className="w-3.5 h-3.5 text-[#6fa8bf]" /> Longo Prazo
          </span>
          <b className="font-cinzel text-2xl font-bold text-[#6fa8bf] block mt-1 tabular-nums">
            {longTermActiveCount}
          </b>
          <span className="text-[10px] text-[#ab9a86]">temporada / ano</span>
        </div>

        <div className="p-3.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-center">
          <span className="text-[11px] text-[#ab9a86] uppercase font-bold flex items-center justify-center gap-1">
            <Trophy className="w-3.5 h-3.5 text-emerald-400" /> Concluídas
          </span>
          <b className="font-cinzel text-2xl font-bold text-emerald-400 block mt-1 tabular-nums">
            {completedGoalsCount}
          </b>
          <span className="text-[10px] text-emerald-400/80 font-semibold tabular-nums">
            {allGoals.length > 0
              ? `${Math.round((completedGoalsCount / allGoals.length) * 100)}% de sucesso`
              : '0%'}
          </span>
        </div>
      </div>

      {/* Filters */}
      <div className="card-viking p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={studentFilter}
            onChange={(e) => onChangeStudentFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-xs font-semibold focus:border-[#d9ac3c] outline-none cursor-pointer"
          >
            <option value="all">Todos os Alunos ({students.length})</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.goals?.length || 0} metas)
              </option>
            ))}
          </select>

          <div className="flex flex-wrap gap-1">
            {(
              [
                { id: 'all', label: 'Todas' },
                { id: 'curto', label: 'Curto Prazo' },
                { id: 'longo', label: 'Longo Prazo' },
                { id: 'em_andamento', label: 'Em Andamento' },
                { id: 'concluida', label: 'Concluídas' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setGoalTermFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  goalTermFilter === tab.id
                    ? 'bg-[#d9ac3c] text-black shadow'
                    : 'bg-[#211312] text-[#ab9a86] border border-[#3b1b18] hover:text-[#f2e8d2]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {studentFilter !== 'all' && (
          <button
            onClick={() => handleOpenNewGoalModal(studentFilter)}
            className="text-xs text-[#d9ac3c] hover:underline font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Adicionar meta para este aluno
          </button>
        )}
      </div>

      {/* Cards Grid */}
      {filteredGoals.length === 0 ? (
        <div className="card-viking p-8 text-center border-dashed">
          <Target className="w-9 h-9 text-[#d9ac3c]/40 mx-auto mb-2" />
          <h4 className="font-cinzel text-base font-bold text-[#d9ac3c]">
            Nenhuma meta encontrada
          </h4>
          <p className="text-xs text-[#ab9a86] mt-1">
            Crie objetivos claros de curto ou longo prazo para os alunos do clã.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredGoals.map(({ goal, student }) => {
            const deadlineInfo = getGoalDeadlineInfo(goal.deadline, goal.status);
            const isCompleted = goal.status === 'concluida';

            let pct = 0;
            if (goal.targetVal > 0) {
              if (goal.startVal !== undefined && goal.targetVal > goal.startVal) {
                pct = Math.round(
                  ((goal.currentVal - goal.startVal) / (goal.targetVal - goal.startVal)) * 100
                );
              } else {
                pct = Math.round((goal.currentVal / goal.targetVal) * 100);
              }
            }
            const displayPct = Math.max(0, Math.min(100, pct));

            return (
              <div
                key={goal.id}
                className={`card-viking p-5 flex flex-col justify-between transition-all ${
                  isCompleted ? 'border-emerald-600/50' : ''
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-full border border-[#d9ac3c] bg-[#160d0d] overflow-hidden flex items-center justify-center font-cinzel text-sm font-bold text-[#d9ac3c] flex-none">
                        {student.photo ? (
                          <img
                            src={student.photo}
                            alt={student.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          student.name[0] || '?'
                        )}
                      </div>
                      <div className="min-w-0">
                        <strong className="text-sm text-[#f2e8d2] block leading-tight truncate">
                          {student.name}
                        </strong>
                        <span className="text-[11px] text-[#ab9a86]">
                          {student.mod} · {goal.term === 'curto' ? 'Curto Prazo' : 'Longo Prazo'}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold whitespace-nowrap ${deadlineInfo.badgeClass}`}
                    >
                      {deadlineInfo.text}
                    </span>
                  </div>

                  <h4 className="font-cinzel text-sm sm:text-base font-bold text-[#f2e8d2] flex items-start gap-2">
                    {goal.type === '1rm' ? (
                      <Dumbbell className="w-4 h-4 text-[#d9ac3c] flex-none mt-0.5" />
                    ) : goal.type === 'peso_corporal' ? (
                      <Scale className="w-4 h-4 text-[#6fa8bf] flex-none mt-0.5" />
                    ) : (
                      <Target className="w-4 h-4 text-amber-400 flex-none mt-0.5" />
                    )}
                    <span>{goal.title}</span>
                  </h4>

                  {goal.notes && (
                    <p className="text-xs text-[#ab9a86] bg-[#1a0f0e] p-2.5 rounded-lg border border-[#3b1b18] mt-2 italic">
                      "{goal.notes}"
                    </p>
                  )}

                  <div className="mt-3.5 space-y-1.5 bg-[#140b0b] p-3 rounded-xl border border-[#2b1412]">
                    <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                      <span className="text-[#ab9a86]">
                        Atual:{' '}
                        <strong className="text-[#f2e8d2] text-sm">
                          {goal.currentVal} {goal.unit}
                        </strong>
                      </span>
                      <span className="text-[#ab9a86]">
                        <strong className="text-[#d9ac3c] mr-1.5">{displayPct}%</strong>· Alvo:{' '}
                        <strong className="text-[#d9ac3c]">
                          {goal.targetVal} {goal.unit}
                        </strong>
                      </span>
                    </div>

                    <div className="w-full h-2.5 rounded-full bg-[#241312] overflow-hidden border border-[#3b1b18]">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isCompleted
                            ? 'bg-gradient-to-r from-emerald-500 to-green-400'
                            : 'bg-gradient-to-r from-[#d9ac3c] to-[#e8c056]'
                        }`}
                        style={{ width: `${displayPct}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-[#ab9a86] pt-0.5 tabular-nums">
                      <span>
                        {goal.startVal !== undefined
                          ? `Início: ${goal.startVal} ${goal.unit}`
                          : `Criada em ${formatDateBR(goal.createdAt)}`}
                      </span>
                      <span>
                        Prazo: <strong className="text-[#f2e8d2]">{formatDateBR(goal.deadline)}</strong>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 mt-4 pt-3 border-t border-[#3b1b18]">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() =>
                        setProgressModalData({
                          student,
                          goal,
                          newVal: goal.currentVal,
                        })
                      }
                      className="px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] text-xs font-semibold flex items-center gap-1.5 hover:text-[#d9ac3c] cursor-pointer transition-colors"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5 text-[#d9ac3c]" />
                      <span>Progresso</span>
                    </button>

                    <button
                      onClick={() => handleToggleGoalStatus(student.id, goal.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                        isCompleted
                          ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-600/60'
                          : 'bg-[#211312] text-[#ab9a86] border border-[#3b1b18] hover:text-emerald-400 hover:border-emerald-500'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{isCompleted ? 'Concluída' : 'Concluir'}</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleOpenEditGoalModal(student.id, goal)}
                      className="p-1.5 rounded-lg border border-[#3b1b18] text-[#ab9a86] hover:text-[#d9ac3c] hover:border-[#d9ac3c] cursor-pointer"
                      title="Editar meta"
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteGoal(student.id, goal.id)}
                      className="p-1.5 rounded-lg border border-[#3b1b18] text-[#ab9a86] hover:text-[#c0261c] hover:border-[#c0261c] cursor-pointer"
                      title="Excluir meta"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Goal Create / Edit Modal */}
      {isGoalModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="card-viking p-6 max-w-lg w-full border-[#d9ac3c] shadow-2xl relative my-8">
            <button
              onClick={() => {
                setIsGoalModalOpen(false);
                setEditingGoal(null);
              }}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-[#ab9a86] hover:text-white hover:bg-[#211312] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 mb-4">
              <span className="p-2 rounded-lg bg-[#d9ac3c]/15 text-[#d9ac3c]">
                <Target className="w-5 h-5" />
              </span>
              <div>
                <h3 className="font-cinzel text-lg font-bold text-[#d9ac3c]">
                  {editingGoal ? 'Editar Meta de Desempenho' : 'Definir Nova Meta'}
                </h3>
                <p className="text-xs text-[#ab9a86]">
                  Trace objetivos de curto ou longo prazo para o atleta.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveGoal} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-[#ab9a86] block mb-1">
                  Guerreiro (Aluno)
                </label>
                <select
                  value={formStudentId}
                  onChange={(e) => handleFormStudentChange(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-sm focus:border-[#d9ac3c] outline-none"
                  required
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.mod})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFormTerm('curto');
                    setFormDeadline(getEndOfCurrentMonthISO());
                    if (formType === '1rm') {
                      setFormTitle(
                        `Bater recorde de 1RM no ${formTargetLift.toLowerCase()} até o fim do mês`
                      );
                    }
                  }}
                  className={`p-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border cursor-pointer ${
                    formTerm === 'curto'
                      ? 'bg-amber-950/80 text-amber-300 border-amber-500'
                      : 'bg-[#1a0f0e] text-[#ab9a86] border-[#3b1b18]'
                  }`}
                >
                  <Zap className="w-4 h-4 text-amber-400" />
                  <span>Curto Prazo</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFormTerm('longo');
                    const inSixMonths = new Date(Date.now() + 180 * 864e5)
                      .toISOString()
                      .slice(0, 10);
                    setFormDeadline(inSixMonths);
                    if (formType === '1rm') {
                      setFormTitle(`Alcançar marca histórica no ${formTargetLift.toLowerCase()}`);
                    }
                  }}
                  className={`p-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border cursor-pointer ${
                    formTerm === 'longo'
                      ? 'bg-[#152530] text-[#6fa8bf] border-[#6fa8bf]'
                      : 'bg-[#1a0f0e] text-[#ab9a86] border-[#3b1b18]'
                  }`}
                >
                  <Mountain className="w-4 h-4 text-[#6fa8bf]" />
                  <span>Longo Prazo</span>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: '1rm', label: 'Recorde 1RM', icon: Dumbbell },
                  { id: 'peso_corporal', label: 'Peso Corporal', icon: Scale },
                  { id: 'consistencia', label: 'Consistência', icon: Activity },
                ].map((t) => {
                  const IconComp = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleFormTypeChange(t.id as GoalType)}
                      className={`p-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 border cursor-pointer ${
                        formType === t.id
                          ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
                          : 'bg-[#1a0f0e] text-[#ab9a86] border-[#3b1b18]'
                      }`}
                    >
                      <IconComp className="w-3.5 h-3.5" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              {formType === '1rm' && (
                <div className="flex gap-2">
                  {['Supino', 'Agachamento', 'Terra'].map((lift) => (
                    <button
                      key={lift}
                      type="button"
                      onClick={() => handleFormLiftChange(lift)}
                      className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold border cursor-pointer ${
                        formTargetLift === lift
                          ? 'bg-[#d9ac3c]/20 text-[#d9ac3c] border-[#d9ac3c]'
                          : 'bg-[#211312] text-[#ab9a86] border-[#3b1b18]'
                      }`}
                    >
                      {lift}
                    </button>
                  ))}
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-[#ab9a86] block mb-1">
                  Título da Meta
                </label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-sm focus:border-[#d9ac3c] outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-[#ab9a86] block mb-1">
                    Início
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={formStartVal}
                    onChange={(e) => setFormStartVal(parseFloat(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-xs font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-[#ab9a86] block mb-1">
                    Atual
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={formCurrentVal}
                    onChange={(e) => setFormCurrentVal(parseFloat(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-xs font-bold tabular-nums"
                    required
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-[#d9ac3c] block mb-1">
                    Alvo
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={formTargetVal}
                    onChange={(e) => setFormTargetVal(parseFloat(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#211312] border border-[#d9ac3c] text-[#d9ac3c] text-xs font-bold tabular-nums"
                    required
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-[#ab9a86] block mb-1">
                    Unidade
                  </label>
                  <input
                    type="text"
                    value={formUnit}
                    onChange={(e) => setFormUnit(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-xs font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-[#ab9a86] block mb-1">Prazo</label>
                <input
                  type="date"
                  value={formDeadline}
                  onChange={(e) => setFormDeadline(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-xs focus:border-[#d9ac3c] outline-none"
                  required
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[#ab9a86] block mb-1">
                  Observações (Opcional)
                </label>
                <textarea
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  rows={2}
                  className="w-full px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] text-xs focus:border-[#d9ac3c] outline-none resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#3b1b18]">
                <button
                  type="button"
                  onClick={() => {
                    setIsGoalModalOpen(false);
                    setEditingGoal(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] font-semibold text-xs hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 cursor-pointer shadow-md"
                >
                  {editingGoal ? 'Salvar Alterações' : 'Criar Meta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Progress Update Modal */}
      {progressModalData && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="card-viking p-6 max-w-sm w-full border-[#d9ac3c] shadow-2xl relative">
            <button
              onClick={() => setProgressModalData(null)}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-[#ab9a86] hover:text-white hover:bg-[#211312] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="font-cinzel text-base font-bold text-[#d9ac3c] flex items-center gap-2 mb-1">
              <ArrowUpRight className="w-5 h-5" />
              <span>Atualizar Progresso</span>
            </h3>
            <p className="text-xs text-[#ab9a86] mb-4">
              {progressModalData.student.name} ·{' '}
              <strong className="text-[#f2e8d2]">{progressModalData.goal.title}</strong>
            </p>

            <div className="space-y-4">
              <div className="p-3 rounded-xl bg-[#170e0e] border border-[#3b1b18] flex items-center justify-between text-xs tabular-nums">
                <div>
                  <span className="text-[#ab9a86] block text-[10px] uppercase">Alvo</span>
                  <b className="text-sm text-[#d9ac3c]">
                    {progressModalData.goal.targetVal} {progressModalData.goal.unit}
                  </b>
                </div>
                <div className="text-right">
                  <span className="text-[#ab9a86] block text-[10px] uppercase">Prazo</span>
                  <span className="font-semibold text-[#f2e8d2]">
                    {formatDateBR(progressModalData.goal.deadline)}
                  </span>
                </div>
              </div>

              <input
                type="number"
                step="0.5"
                value={progressModalData.newVal}
                onChange={(e) =>
                  setProgressModalData({
                    ...progressModalData,
                    newVal: parseFloat(e.target.value) || 0,
                  })
                }
                className="w-full px-3 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c] text-[#f2e8d2] text-lg font-bold text-center tabular-nums focus:outline-none"
                autoFocus
              />

              {progressModalData.goal.type === '1rm' && progressModalData.goal.targetLift && (
                <button
                  type="button"
                  onClick={handleSyncWithStudentRM}
                  className="w-full py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#d9ac3c] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>
                    Sincronizar 1RM Atual (
                    {progressModalData.student.rm[progressModalData.goal.targetLift] || 0} kg)
                  </span>
                </button>
              )}

              {progressModalData.newVal >= progressModalData.goal.targetVal && (
                <div className="p-3 rounded-xl bg-emerald-950/80 border border-emerald-600/60 text-emerald-300 text-xs flex items-center gap-2">
                  <Sparkles className="w-4 h-4 flex-none text-emerald-400" />
                  <span>Meta atingida! Será marcada como concluída.</span>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setProgressModalData(null)}
                  className="flex-1 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-xs text-[#ab9a86] font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveProgressUpdate}
                  className="flex-1 py-2 rounded-xl bg-[#d9ac3c] text-black font-bold text-xs hover:brightness-110 cursor-pointer"
                >
                  Confirmar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
