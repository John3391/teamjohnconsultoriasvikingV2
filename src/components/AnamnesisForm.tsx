import React, { useState, useEffect } from 'react';
import { Student, StudentAnamnesisData, TeamStore } from '../types';
import { formatDateBR, iso } from '../utils/calc';
import {
  updateStudentInStore,
  flushPendingStoreSync,
} from '../utils/storage';
import { appToast } from './AppDialogHost';
import {
  ClipboardCheck,
  HeartPulse,
  Moon,
  Dumbbell,
  CheckCircle2,
  CalendarClock,
  ArrowLeft,
  ShieldCheck,
  Loader2,
  AlertTriangle,
} from 'lucide-react';

interface AnamnesisFormProps {
  student: Student;
  teamName?: string;
  teamLogoUrl?: string | null;
  standalone?: boolean;
  onUpdateStore?: (newStore: TeamStore) => void;
  onSubmitted?: (updatedStudent?: Student) => void;
  onCancel?: () => void;
  onExitStandalone?: () => void;
}

const DEFAULT_FORM_DATA = (student: Student): StudentAnamnesisData => {
  const existing = student.anamnesis?.data;
  return {
    age: existing?.age,
    heightCm: existing?.heightCm,
    initialWeightKg: existing?.initialWeightKg ?? (student.bw || undefined),
    occupation: existing?.occupation ?? '',
    injuriesOrSurgeries: existing?.injuriesOrSurgeries ?? '',
    medicalConditions: existing?.medicalConditions ?? '',
    medications: existing?.medications ?? '',
    medicalClearance: existing?.medicalClearance ?? 'sim',
    sleepHoursAvg: existing?.sleepHoursAvg,
    sleepQuality: existing?.sleepQuality ?? 'bom',
    stressLevel: existing?.stressLevel ?? 'moderado',
    smokingOrAlcohol: existing?.smokingOrAlcohol ?? '',
    waterIntakeLiters: existing?.waterIntakeLiters,
    trainingExperience: existing?.trainingExperience ?? 'intermediario',
    weeklyAvailabilityDays: existing?.weeklyAvailabilityDays ?? 4,
    sessionDurationMinutes: existing?.sessionDurationMinutes ?? 60,
    primaryObjective: existing?.primaryObjective ?? '',
    foodAllergiesOrRestrictions: existing?.foodAllergiesOrRestrictions ?? '',
    dietRoutineNotes: existing?.dietRoutineNotes ?? '',
    additionalNotes: existing?.additionalNotes ?? '',
  };
};

export const AnamnesisForm: React.FC<AnamnesisFormProps> = ({
  student,
  teamName = 'Team John Consultorias',
  teamLogoUrl,
  standalone = false,
  onUpdateStore,
  onSubmitted,
  onCancel,
  onExitStandalone,
}) => {
  const [formData, setFormData] = useState<StudentAnamnesisData>(() => DEFAULT_FORM_DATA(student));
  const [syncBodyweight, setSyncBodyweight] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [submittedDone, setSubmittedDone] = useState<boolean>(false);

  useEffect(() => {
    setFormData(DEFAULT_FORM_DATA(student));
  }, [student.id, student.anamnesis?.updatedAt]);

  const scheduleInfo = student.anamnesis;

  const setField = <K extends keyof StudentAnamnesisData>(
    key: K,
    value: StudentAnamnesisData[K]
  ) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.primaryObjective?.trim()) {
      appToast('Informe seu objetivo principal com o acompanhamento.', 'error');
      return;
    }

    setIsSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const todayISO = iso(new Date());
      const cleanedWeight =
        typeof formData.initialWeightKg === 'number' &&
        Number.isFinite(formData.initialWeightKg) &&
        formData.initialWeightKg >= 25 &&
        formData.initialWeightKg <= 350
          ? Math.round(formData.initialWeightKg * 10) / 10
          : undefined;

      const cleanedData: StudentAnamnesisData = {
        ...(typeof formData.age === 'number' && Number.isFinite(formData.age) && formData.age > 0
          ? { age: Math.round(formData.age) }
          : {}),
        ...(typeof formData.heightCm === 'number' &&
        Number.isFinite(formData.heightCm) &&
        formData.heightCm > 0
          ? { heightCm: Math.round(formData.heightCm) }
          : {}),
        ...(cleanedWeight !== undefined ? { initialWeightKg: cleanedWeight } : {}),
        ...(formData.occupation?.trim() ? { occupation: formData.occupation.trim() } : {}),
        ...(formData.injuriesOrSurgeries?.trim()
          ? { injuriesOrSurgeries: formData.injuriesOrSurgeries.trim() }
          : {}),
        ...(formData.medicalConditions?.trim()
          ? { medicalConditions: formData.medicalConditions.trim() }
          : {}),
        ...(formData.medications?.trim() ? { medications: formData.medications.trim() } : {}),
        ...(formData.medicalClearance ? { medicalClearance: formData.medicalClearance } : {}),
        ...(typeof formData.sleepHoursAvg === 'number' &&
        Number.isFinite(formData.sleepHoursAvg) &&
        formData.sleepHoursAvg > 0
          ? { sleepHoursAvg: Math.round(formData.sleepHoursAvg * 10) / 10 }
          : {}),
        ...(formData.sleepQuality ? { sleepQuality: formData.sleepQuality } : {}),
        ...(formData.stressLevel ? { stressLevel: formData.stressLevel } : {}),
        ...(formData.smokingOrAlcohol?.trim()
          ? { smokingOrAlcohol: formData.smokingOrAlcohol.trim() }
          : {}),
        ...(typeof formData.waterIntakeLiters === 'number' &&
        Number.isFinite(formData.waterIntakeLiters) &&
        formData.waterIntakeLiters >= 0
          ? { waterIntakeLiters: Math.round(formData.waterIntakeLiters * 10) / 10 }
          : {}),
        ...(formData.trainingExperience
          ? { trainingExperience: formData.trainingExperience }
          : {}),
        ...(typeof formData.weeklyAvailabilityDays === 'number' &&
        Number.isFinite(formData.weeklyAvailabilityDays) &&
        formData.weeklyAvailabilityDays >= 1
          ? { weeklyAvailabilityDays: Math.min(7, Math.max(1, Math.round(formData.weeklyAvailabilityDays))) }
          : {}),
        ...(typeof formData.sessionDurationMinutes === 'number' &&
        Number.isFinite(formData.sessionDurationMinutes) &&
        formData.sessionDurationMinutes >= 15
          ? { sessionDurationMinutes: Math.round(formData.sessionDurationMinutes) }
          : {}),
        ...(formData.primaryObjective?.trim()
          ? { primaryObjective: formData.primaryObjective.trim() }
          : {}),
        ...(formData.foodAllergiesOrRestrictions?.trim()
          ? { foodAllergiesOrRestrictions: formData.foodAllergiesOrRestrictions.trim() }
          : {}),
        ...(formData.dietRoutineNotes?.trim()
          ? { dietRoutineNotes: formData.dietRoutineNotes.trim() }
          : {}),
        ...(formData.additionalNotes?.trim()
          ? { additionalNotes: formData.additionalNotes.trim() }
          : {}),
      };

      const nextStore = updateStudentInStore(
        student.id,
        (draft) => {
          const prevAnam = draft.anamnesis;
          draft.anamnesis = {
            ...(prevAnam || {}),
            status: 'concluida',
            submittedAt: prevAnam?.submittedAt || nowIso,
            ...(standalone ? { reviewedByCoachAt: undefined } : {}),
            updatedAt: nowIso,
            data: cleanedData,
          };

          if (syncBodyweight && cleanedWeight !== undefined) {
            draft.bw = cleanedWeight;
            const nextBwLogs = [...(draft.bwLogs || [])];
            const idx = nextBwLogs.findIndex((b) => b.d === todayISO);
            if (idx >= 0) {
              nextBwLogs[idx] = { d: todayISO, bw: cleanedWeight };
            } else {
              nextBwLogs.push({ d: todayISO, bw: cleanedWeight });
            }
            nextBwLogs.sort((a, b) => a.d.localeCompare(b.d));
            draft.bwLogs = nextBwLogs;
          }
        },
        { immediate: true }
      );

      if (nextStore && onUpdateStore) {
        onUpdateStore(nextStore);
      }

      await flushPendingStoreSync();

      const updatedStudent = nextStore?.students.find((s) => s.id === student.id);
      appToast('Anamnese inicial salva e centralizada no perfil do aluno!', 'success');
      if (standalone) {
        setSubmittedDone(true);
      }
      onSubmitted?.(updatedStudent);
    } finally {
      setIsSaving(false);
    }
  };

  if (standalone && submittedDone) {
    return (
      <div className="min-h-dvh bg-[#080505] text-[#f2e8d2] flex items-center justify-center p-4 sm:p-6">
        <div className="card-viking p-6 sm:p-8 max-w-lg w-full text-center space-y-5 border-[#d9ac3c]/60">
          <div className="w-16 h-16 rounded-full bg-emerald-500/15 border border-emerald-500/50 flex items-center justify-center mx-auto text-emerald-400">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <div className="space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 block">
              Dados de Saúde Registrados
            </span>
            <h1 className="font-cinzel text-2xl font-bold text-[#d9ac3c]">
              Anamnese Enviada com Sucesso!
            </h1>
            <p className="text-xs sm:text-sm text-[#ab9a86] leading-relaxed">
              Obrigado, <strong className="text-[#f2e8d2]">{student.name}</strong>. Suas informações iniciais de saúde, histórico clínico, rotina e objetivos já estão centralizados para o seu treinador montar sua periodização e dieta com segurança.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-xs text-[#ab9a86] flex items-center justify-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#d9ac3c] shrink-0" />
            <span>Você pode atualizar estes dados sempre que desejar pelo seu Perfil.</span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setSubmittedDone(false)}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] cursor-pointer"
            >
              Revisar / Editar Respostas
            </button>
            {onExitStandalone && (
              <button
                type="button"
                onClick={onExitStandalone}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold hover:brightness-110 cursor-pointer"
              >
                Acessar Portal do Atleta
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const formContent = (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Schedule / Coach Instructions Banner */}
      {(scheduleInfo?.scheduledDate || scheduleInfo?.coachInstructions) && (
        <div className="p-4 rounded-xl bg-[#1a100f] border border-[#d9ac3c]/40 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#d9ac3c] flex items-center gap-1.5">
              <CalendarClock className="w-4 h-4 shrink-0" />
              <span>Anamnese Agendada</span>
            </span>
            {scheduleInfo.scheduledDate && (
              <span className="text-xs font-semibold text-[#f2e8d2] tabular-nums">
                {formatDateBR(scheduleInfo.scheduledDate)}
                {scheduleInfo.scheduledTime ? ` às ${scheduleInfo.scheduledTime}` : ''}
              </span>
            )}
          </div>
          {scheduleInfo.coachInstructions && (
            <p className="text-xs text-[#ab9a86] leading-relaxed">
              <strong className="text-[#f2e8d2]">Orientação do treinador: </strong>
              {scheduleInfo.coachInstructions}
            </p>
          )}
        </div>
      )}

      {/* Section 1: Dados Pessoais & Antropometria Inicial */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[#150c0c] border border-[#3b1b18] space-y-4">
        <div className="flex items-center gap-2.5 pb-2.5 border-b border-[#3b1b18]">
          <span className="w-8 h-8 rounded-lg bg-[#d9ac3c]/15 border border-[#d9ac3c]/40 flex items-center justify-center text-[#d9ac3c] shrink-0">
            <ClipboardCheck className="w-4 h-4" />
          </span>
          <div>
            <h3 className="font-cinzel text-sm font-bold text-[#d9ac3c]">
              1. Identificação & Antropometria Inicial
            </h3>
            <p className="text-[11px] text-[#ab9a86]">
              Medidas basais e contexto da rotina profissional do aluno.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#ab9a86] mb-1">
              Idade (anos)
            </label>
            <input
              type="number"
              min={10}
              max={100}
              value={formData.age ?? ''}
              onChange={(e) =>
                setField('age', e.target.value ? Number(e.target.value) : undefined)
              }
              placeholder="Ex: 28"
              className="w-full min-h-[44px] bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2 text-sm text-[#f2e8d2] tabular-nums focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#ab9a86] mb-1">
              Altura (cm)
            </label>
            <input
              type="number"
              min={100}
              max={240}
              value={formData.heightCm ?? ''}
              onChange={(e) =>
                setField('heightCm', e.target.value ? Number(e.target.value) : undefined)
              }
              placeholder="Ex: 175"
              className="w-full min-h-[44px] bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2 text-sm text-[#f2e8d2] tabular-nums focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#ab9a86] mb-1">
              Peso Inicial (kg)
            </label>
            <input
              type="number"
              step="0.1"
              min={25}
              max={350}
              value={formData.initialWeightKg ?? ''}
              onChange={(e) =>
                setField(
                  'initialWeightKg',
                  e.target.value ? parseFloat(e.target.value) : undefined
                )
              }
              placeholder="Ex: 78.5"
              className="w-full min-h-[44px] bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2 text-sm text-[#f2e8d2] tabular-nums focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#ab9a86] mb-1">
            Profissão / Nível de movimento no trabalho
          </label>
          <input
            type="text"
            value={formData.occupation ?? ''}
            onChange={(e) => setField('occupation', e.target.value)}
            placeholder="Ex: Trabalho sentado em escritório 8h/dia, ou em pé/ativo"
            className="w-full min-h-[44px] bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2 text-sm text-[#f2e8d2] focus:outline-none"
          />
        </div>

        <label className="flex items-center gap-2.5 text-xs text-[#ab9a86] cursor-pointer select-none pt-1">
          <input
            type="checkbox"
            checked={syncBodyweight}
            onChange={(e) => setSyncBodyweight(e.target.checked)}
            className="w-4 h-4 accent-[#d9ac3c] rounded cursor-pointer"
          />
          <span>Atualizar automaticamente o peso corporal no perfil com o Peso Inicial</span>
        </label>
      </div>

      {/* Section 2: Histórico Médico, Lesões & Liberação */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[#150c0c] border border-[#3b1b18] space-y-4">
        <div className="flex items-center gap-2.5 pb-2.5 border-b border-[#3b1b18]">
          <span className="w-8 h-8 rounded-lg bg-[#c0261c]/15 border border-[#c0261c]/40 flex items-center justify-center text-[#f87171] shrink-0">
            <HeartPulse className="w-4 h-4" />
          </span>
          <div>
            <h3 className="font-cinzel text-sm font-bold text-[#f2e8d2]">
              2. Histórico Clínico, Lesões & Segurança
            </h3>
            <p className="text-[11px] text-[#ab9a86]">
              Dores articulares, cirurgias prévias, condições médicas e medicações.
            </p>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#ab9a86] mb-1.5">
            Liberação médica para prática de exercícios intensos
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                { id: 'sim', label: 'Apto / Liberado' },
                { id: 'acompanhamento', label: 'Com acompanhamento médico' },
                { id: 'nao', label: 'Ainda não avaliado' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setField('medicalClearance', opt.id)}
                className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  formData.medicalClearance === opt.id
                    ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                    : 'bg-[#211312] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {formData.medicalClearance === 'nao' && (
            <div className="mt-2 p-2.5 rounded-xl bg-amber-950/35 border border-amber-500/40 text-[11px] text-amber-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Recomendamos realizar avaliação médica periódica antes de elevar cargas máximas.</span>
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#ab9a86] mb-1">
            Lesões, dores atuais ou cirurgias prévias
          </label>
          <textarea
            rows={2}
            value={formData.injuriesOrSurgeries ?? ''}
            onChange={(e) => setField('injuriesOrSurgeries', e.target.value)}
            placeholder="Ex: Desconforto no ombro direito ao supinar; cirurgia de LCA em 2022; lombalgia leve..."
            className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2.5 text-sm text-[#f2e8d2] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#ab9a86] mb-1">
              Condições médicas / Patologias
            </label>
            <textarea
              rows={2}
              value={formData.medicalConditions ?? ''}
              onChange={(e) => setField('medicalConditions', e.target.value)}
              placeholder="Ex: Hipertensão, diabetes, hipotireoidismo, asma ou nenhuma"
              className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2.5 text-sm text-[#f2e8d2] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#ab9a86] mb-1">
              Medicações ou suplementação contínua
            </label>
            <textarea
              rows={2}
              value={formData.medications ?? ''}
              onChange={(e) => setField('medications', e.target.value)}
              placeholder="Ex: Losartana, creatina 5g, vitamina D ou nenhuma"
              className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2.5 text-sm text-[#f2e8d2] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Section 3: Sono, Recuperação & Hábitos */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[#150c0c] border border-[#3b1b18] space-y-4">
        <div className="flex items-center gap-2.5 pb-2.5 border-b border-[#3b1b18]">
          <span className="w-8 h-8 rounded-lg bg-[#6fa8bf]/15 border border-[#6fa8bf]/40 flex items-center justify-center text-[#6fa8bf] shrink-0">
            <Moon className="w-4 h-4" />
          </span>
          <div>
            <h3 className="font-cinzel text-sm font-bold text-[#f2e8d2]">
              3. Sono, Estresse & Hábitos Diários
            </h3>
            <p className="text-[11px] text-[#ab9a86]">
              Fatores de recuperação que determinam o volume e intensidade suportáveis.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#ab9a86] mb-1">
              Média de sono por noite (horas)
            </label>
            <input
              type="number"
              step="0.5"
              min={2}
              max={16}
              value={formData.sleepHoursAvg ?? ''}
              onChange={(e) =>
                setField(
                  'sleepHoursAvg',
                  e.target.value ? parseFloat(e.target.value) : undefined
                )
              }
              placeholder="Ex: 7.5"
              className="w-full min-h-[44px] bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2 text-sm text-[#f2e8d2] tabular-nums focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#ab9a86] mb-1">
              Consumo médio de água (litros/dia)
            </label>
            <input
              type="number"
              step="0.2"
              min={0}
              max={12}
              value={formData.waterIntakeLiters ?? ''}
              onChange={(e) =>
                setField(
                  'waterIntakeLiters',
                  e.target.value ? parseFloat(e.target.value) : undefined
                )
              }
              placeholder="Ex: 2.5"
              className="w-full min-h-[44px] bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2 text-sm text-[#f2e8d2] tabular-nums focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#ab9a86] mb-1.5">
              Qualidade percebida do sono
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'otimo', label: 'Ótimo' },
                  { id: 'bom', label: 'Bom' },
                  { id: 'regular', label: 'Regular' },
                  { id: 'ruim', label: 'Ruim' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setField('sleepQuality', opt.id)}
                  className={`min-h-[40px] px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    formData.sleepQuality === opt.id
                      ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                      : 'bg-[#211312] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#ab9a86] mb-1.5">
              Nível de estresse diário
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'baixo', label: 'Baixo' },
                  { id: 'moderado', label: 'Moderado' },
                  { id: 'alto', label: 'Alto' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setField('stressLevel', opt.id)}
                  className={`min-h-[40px] px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    formData.stressLevel === opt.id
                      ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                      : 'bg-[#211312] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#ab9a86] mb-1">
            Tabagismo ou consumo de álcool
          </label>
          <input
            type="text"
            value={formData.smokingOrAlcohol ?? ''}
            onChange={(e) => setField('smokingOrAlcohol', e.target.value)}
            placeholder="Ex: Não fumo, consumo social de álcool aos fins de semana"
            className="w-full min-h-[44px] bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2 text-sm text-[#f2e8d2] focus:outline-none"
          />
        </div>
      </div>

      {/* Section 4: Treino, Objetivos & Nutrição */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[#150c0c] border border-[#3b1b18] space-y-4">
        <div className="flex items-center gap-2.5 pb-2.5 border-b border-[#3b1b18]">
          <span className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
            <Dumbbell className="w-4 h-4" />
          </span>
          <div>
            <h3 className="font-cinzel text-sm font-bold text-[#f2e8d2]">
              4. Histórico de Treino, Objetivo & Alimentação
            </h3>
            <p className="text-[11px] text-[#ab9a86]">
              Experiência prévia, disponibilidade semanal e preferências ou restrições alimentares.
            </p>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#ab9a86] mb-1.5">
            Experiência prévia com treinamento de força
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {(
              [
                { id: 'iniciante', label: 'Iniciante' },
                { id: 'intermediario', label: 'Intermediário' },
                { id: 'avancado', label: 'Avançado' },
                { id: 'competidor', label: 'Competidor' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setField('trainingExperience', opt.id)}
                className={`min-h-[40px] px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  formData.trainingExperience === opt.id
                    ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                    : 'bg-[#211312] text-[#ab9a86] border-[#3b1b18] hover:text-[#f2e8d2]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#ab9a86] mb-1">
              Dias disponíveis por semana (1 a 7)
            </label>
            <input
              type="number"
              min={1}
              max={7}
              value={formData.weeklyAvailabilityDays ?? ''}
              onChange={(e) =>
                setField(
                  'weeklyAvailabilityDays',
                  e.target.value ? Number(e.target.value) : undefined
                )
              }
              placeholder="Ex: 4"
              className="w-full min-h-[44px] bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2 text-sm text-[#f2e8d2] tabular-nums focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#ab9a86] mb-1">
              Tempo disponível por sessão (min)
            </label>
            <input
              type="number"
              min={15}
              max={240}
              step={5}
              value={formData.sessionDurationMinutes ?? ''}
              onChange={(e) =>
                setField(
                  'sessionDurationMinutes',
                  e.target.value ? Number(e.target.value) : undefined
                )
              }
              placeholder="Ex: 60"
              className="w-full min-h-[44px] bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2 text-sm text-[#f2e8d2] tabular-nums focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#d9ac3c] mb-1">
            Objetivo principal e prazo desejado *
          </label>
          <textarea
            rows={2}
            required
            value={formData.primaryObjective ?? ''}
            onChange={(e) => setField('primaryObjective', e.target.value)}
            placeholder="Ex: Reduzir 6 kg de gordura em 12 semanas mantendo força nos levantamentos básicos..."
            className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2.5 text-sm text-[#f2e8d2] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#ab9a86] mb-1">
              Alergias, intolerâncias ou restrições alimentares
            </label>
            <textarea
              rows={2}
              value={formData.foodAllergiesOrRestrictions ?? ''}
              onChange={(e) => setField('foodAllergiesOrRestrictions', e.target.value)}
              placeholder="Ex: Intolerância à lactose, alergia a amendoim, vegetariano ou nenhuma"
              className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2.5 text-sm text-[#f2e8d2] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#ab9a86] mb-1">
              Rotina alimentar atual & horários das refeições
            </label>
            <textarea
              rows={2}
              value={formData.dietRoutineNotes ?? ''}
              onChange={(e) => setField('dietRoutineNotes', e.target.value)}
              placeholder="Ex: 4 refeições ao dia, treino às 18h30, prefere café rápido pela manhã"
              className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2.5 text-sm text-[#f2e8d2] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#ab9a86] mb-1">
            Observações adicionais para o treinador
          </label>
          <textarea
            rows={2}
            value={formData.additionalNotes ?? ''}
            onChange={(e) => setField('additionalNotes', e.target.value)}
            placeholder="Equipamentos disponíveis na academia, horários críticos ou qualquer outro detalhe relevante..."
            className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2.5 text-sm text-[#f2e8d2] focus:outline-none"
          />
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#211312] border border-[#3b1b18] text-xs font-semibold text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
          >
            Cancelar
          </button>
        )}
        <button
          type="submit"
          disabled={isSaving}
          className="min-h-[44px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs sm:text-sm font-bold hover:brightness-110 flex items-center gap-2 shadow-md cursor-pointer disabled:opacity-60"
        >
          {isSaving ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Salvando Anamnese...</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-4 h-4" />
              <span>Salvar & Enviar Anamnese</span>
            </>
          )}
        </button>
      </div>
    </form>
  );

  if (!standalone) {
    return formContent;
  }

  return (
    <div className="min-h-dvh bg-[#080505] text-[#f2e8d2] py-6 px-3 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Top Brand & Athlete Header */}
        <div className="card-viking p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-full border-2 border-[#d9ac3c] bg-[#211312] overflow-hidden flex items-center justify-center font-cinzel text-lg font-bold text-[#d9ac3c] shrink-0">
              {teamLogoUrl ? (
                <img src={teamLogoUrl} alt={teamName} className="w-full h-full object-cover" />
              ) : (
                (student.name[0] || 'A')
              )}
            </div>
            <div className="min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#d9ac3c] block truncate">
                {teamName} · Anamnese Inicial
              </span>
              <h1 className="font-cinzel text-lg sm:text-xl font-bold text-[#f2e8d2] truncate">
                Formulário de Saúde de {student.name}
              </h1>
              <span className="text-xs text-[#ab9a86] block truncate">
                {student.mod} · @{student.user}
              </span>
            </div>
          </div>

          {onExitStandalone && (
            <button
              type="button"
              onClick={onExitStandalone}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#d9ac3c]" />
              <span>Ir para Login</span>
            </button>
          )}
        </div>

        {formContent}
      </div>
    </div>
  );
};
