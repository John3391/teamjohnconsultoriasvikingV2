import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Student,
  StudentWorkoutReminderSettings,
  TeamStore,
} from '../types';
import { getStudentNotificationPreferences } from '../utils/calc';
import { updateStudentInStore } from '../utils/storage';
import {
  getLocalDateISO,
  registerPushNotificationServiceWorker,
  sendBrowserPushNotification,
} from '../utils/nutrition';
import {
  ALL_WORKOUT_WEEKDAYS,
  WORKOUT_TIME_PRESETS,
  WORKOUT_WEEKDAY_OPTIONS,
  buildWorkoutReminderNotificationPayload,
  formatReminderCountdown,
  getNextWorkoutReminderInfo,
  getStudentWorkoutReminderSettings,
  hasStudentTrainedOnDate,
  isValidReminderHHmm,
  normalizeWorkoutReminderDays,
} from '../utils/workoutReminder';
import { appToast } from './AppDialogHost';
import {
  BellRing,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Dumbbell,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';

interface WorkoutReminderPanelProps {
  id?: string;
  student: Student;
  onUpdateStore: (newStore: TeamStore) => void;
  readOnly?: boolean;
}

export const WorkoutReminderPanel: React.FC<WorkoutReminderPanelProps> = ({
  id = 'workout-reminder-section',
  student,
  onUpdateStore,
  readOnly = false,
}) => {
  const [settings, setSettings] = useState<StudentWorkoutReminderSettings>(() =>
    getStudentWorkoutReminderSettings(student)
  );
  const [timeDraft, setTimeDraft] = useState<string>(() =>
    getStudentWorkoutReminderSettings(student).time
  );
  const [messageDraft, setMessageDraft] = useState<string>(() =>
    getStudentWorkoutReminderSettings(student).customMessage || ''
  );
  const [testingPush, setTestingPush] = useState(false);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(
    () => {
      if (typeof window === 'undefined' || typeof Notification === 'undefined') {
        return 'unsupported';
      }
      return Notification.permission;
    }
  );

  const lastSyncSigRef = useRef<string>('');

  useEffect(() => {
    const next = getStudentWorkoutReminderSettings(student);
    const sig = `${student.id}:${next.updatedAt || ''}:${next.enabled}:${next.time}:${next.daysOfWeek.join(',')}:${Boolean(next.onlyIfNotTrainedToday)}`;
    if (lastSyncSigRef.current !== sig) {
      lastSyncSigRef.current = sig;
      setSettings(next);
      setTimeDraft(next.time);
      setMessageDraft(next.customMessage || '');
    }
  }, [student]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      setPushPermission('unsupported');
      return;
    }
    setPushPermission(Notification.permission);

    let active = true;
    let statusRef: PermissionStatus | null = null;
    const handlePermChange = () => {
      if (!active || typeof Notification === 'undefined') return;
      setPushPermission(Notification.permission);
    };

    if (navigator.permissions && typeof navigator.permissions.query === 'function') {
      navigator.permissions
        .query({ name: 'notifications' })
        .then((status) => {
          if (!active) return;
          statusRef = status;
          status.onchange = handlePermChange;
        })
        .catch(() => {
          // Ignore unsupported Permissions API queries
        });
    }

    return () => {
      active = false;
      if (statusRef) {
        statusRef.onchange = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!settings.enabled) return;
    setNowTick(Date.now());
    const idTimer = window.setInterval(() => setNowTick(Date.now()), 15000);
    return () => window.clearInterval(idTimer);
  }, [settings.enabled, settings.time, settings.daysOfWeek]);

  const requestPushPermission = async (): Promise<boolean> => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      setPushPermission('unsupported');
      appToast('Este navegador não suporta notificações Push nativas.', 'info');
      return false;
    }
    if (Notification.permission === 'granted') {
      setPushPermission('granted');
      void registerPushNotificationServiceWorker();
      return true;
    }
    if (Notification.permission === 'denied') {
      setPushPermission('denied');
      appToast(
        'As notificações Push estão bloqueadas no navegador. Libere nas configurações do site para receber os alertas.',
        'info'
      );
      return false;
    }
    try {
      const swGranted = await registerPushNotificationServiceWorker();
      const currentPerm = Notification.permission as NotificationPermission;
      setPushPermission(currentPerm);
      if (swGranted || currentPerm === 'granted') {
        appToast('Notificações Push ativadas neste navegador!', 'success');
        return true;
      }
      if (currentPerm === 'denied') {
        appToast('Permissão de Push negada no navegador.', 'info');
      }
    } catch {
      // Ignore permission request errors in restricted iframes
    }
    return false;
  };

  const persistSettings = (
    next: StudentWorkoutReminderSettings,
    toastMsg?: string
  ) => {
    if (readOnly) return;
    const nowIso = new Date().toISOString();
    const normalized: StudentWorkoutReminderSettings = {
      enabled: Boolean(next.enabled),
      time: isValidReminderHHmm(next.time) ? next.time.trim() : settings.time || '18:00',
      daysOfWeek: normalizeWorkoutReminderDays(next.daysOfWeek),
      onlyIfNotTrainedToday: next.onlyIfNotTrainedToday !== false,
      customMessage: (next.customMessage ?? messageDraft).trim(),
      updatedAt: nowIso,
    };

    lastSyncSigRef.current = `${student.id}:${nowIso}:${normalized.enabled}:${normalized.time}:${normalized.daysOfWeek.join(',')}:${Boolean(normalized.onlyIfNotTrainedToday)}`;
    setSettings(normalized);
    setTimeDraft(normalized.time);

    const updated = updateStudentInStore(
      student.id,
      (s) => {
        const basePrefs = getStudentNotificationPreferences(s);
        s.notificationPreferences = {
          ...basePrefs,
          workoutReminder: normalized,
          updatedAt: nowIso,
        };
      },
      { immediate: true }
    );
    if (updated) onUpdateStore(updated);
    if (toastMsg) appToast(toastMsg, 'success');
  };

  const todayISO = useMemo(() => getLocalDateISO(new Date(nowTick)), [nowTick]);
  const trainedToday = useMemo(
    () => hasStudentTrainedOnDate(student, todayISO),
    [student, todayISO]
  );

  const nextOccurrence = useMemo(
    () => getNextWorkoutReminderInfo(settings, trainedToday, new Date(nowTick)),
    [settings, trainedToday, nowTick]
  );

  const previewPayload = useMemo(
    () =>
      buildWorkoutReminderNotificationPayload(
        student,
        {
          ...settings,
          time: isValidReminderHHmm(timeDraft) ? timeDraft : settings.time,
          customMessage: messageDraft,
        },
        todayISO
      ),
    [student, settings, timeDraft, messageDraft, todayISO]
  );

  const handleToggleMaster = async () => {
    if (readOnly) return;
    const nextEnabled = !settings.enabled;
    if (nextEnabled && pushPermission === 'default') {
      await requestPushPermission();
    }
    const targetTime = isValidReminderHHmm(timeDraft) ? timeDraft : settings.time;
    persistSettings(
      { ...settings, enabled: nextEnabled, time: targetTime },
      nextEnabled
        ? `Lembrete diário de treino ativado para às ${targetTime}!`
        : 'Lembrete diário de treino pausado.'
    );
  };

  const handleSaveTime = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    if (!isValidReminderHHmm(timeDraft)) {
      appToast('Informe um horário válido no formato HH:MM.', 'error');
      return;
    }
    if (!settings.enabled && pushPermission === 'default') {
      await requestPushPermission();
    }
    persistSettings(
      {
        ...settings,
        enabled: true,
        time: timeDraft,
        customMessage: messageDraft,
      },
      `Horário do lembrete diário de treino salvo para ${timeDraft}!`
    );
  };

  const handlePresetTime = async (presetTime: string) => {
    if (readOnly) return;
    setTimeDraft(presetTime);
    if (!settings.enabled && pushPermission === 'default') {
      await requestPushPermission();
    }
    persistSettings(
      {
        ...settings,
        enabled: true,
        time: presetTime,
      },
      `Lembrete diário ajustado para ${presetTime}!`
    );
  };

  const handleToggleDay = (dayId: number) => {
    if (readOnly) return;
    const current = normalizeWorkoutReminderDays(settings.daysOfWeek);
    const exists = current.includes(dayId);
    if (exists && current.length <= 1) {
      appToast('Selecione pelo menos um dia da semana.', 'info');
      return;
    }
    const nextDays = exists
      ? current.filter((d) => d !== dayId)
      : [...current, dayId].sort((a, b) => a - b);
    persistSettings({ ...settings, daysOfWeek: nextDays });
  };

  const handleApplyDaysPreset = (days: number[], label: string) => {
    if (readOnly) return;
    persistSettings({ ...settings, daysOfWeek: days }, `Frequência atualizada: ${label}.`);
  };

  const handleTestPush = async () => {
    setTestingPush(true);
    try {
      let granted = pushPermission === 'granted';
      if (!granted && pushPermission === 'default') {
        granted = await requestPushPermission();
      }
      if (granted) {
        const sent = await sendBrowserPushNotification(
          previewPayload.title,
          previewPayload.body,
          `test-${previewPayload.tag}`
        );
        if (sent) {
          appToast(`Push de treino enviado: "${previewPayload.title}"`, 'success');
          return;
        }
      }
      appToast(`${previewPayload.title} — ${previewPayload.body}`, 'info');
    } finally {
      setTestingPush(false);
    }
  };

  const isEveryDay = settings.daysOfWeek.length === 7;
  const isWeekdaysOnly =
    settings.daysOfWeek.length === 5 &&
    [1, 2, 3, 4, 5].every((d) => settings.daysOfWeek.includes(d));

  return (
    <section id={id} className="card-viking p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#3b1b18]">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40 flex-none mt-0.5">
            <Dumbbell className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-cinzel text-sm md:text-base font-bold text-[#d9ac3c]">
                Lembrete Diário para Início do Treino
              </h3>
              <span
                className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold tabular-nums ${
                  settings.enabled
                    ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                    : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                }`}
              >
                {settings.enabled ? `Ativo · ${settings.time}` : 'Pausado'}
              </span>
            </div>
            <p className="text-xs text-[#ab9a86] mt-0.5">
              Defina o horário diário para receber uma notificação push no navegador lembrando de iniciar seu treino.
            </p>
            {settings.enabled && nextOccurrence && (
              <div className="mt-2 inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#13261d]/70 border border-emerald-500/35 text-[11px] text-emerald-300 tabular-nums">
                <Clock className="w-3 h-3 shrink-0" />
                <span>
                  Próximo lembrete: <strong>{nextOccurrence.dayLabel}</strong> às{' '}
                  <strong>{nextOccurrence.time}</strong> (
                  {formatReminderCountdown(nextOccurrence.diffMin)})
                </span>
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={settings.enabled}
          aria-label="Ativar lembrete diário de início do treino"
          disabled={readOnly}
          onClick={() => void handleToggleMaster()}
          className={`min-h-[44px] flex items-center gap-2.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
            settings.enabled
              ? 'bg-[#13261d] border-emerald-500/60 text-emerald-300'
              : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:border-[#d9ac3c]/50'
          }`}
        >
          <span>{settings.enabled ? 'Ativado' : 'Ativar Lembrete'}</span>
          <span
            className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
              settings.enabled ? 'bg-emerald-400 justify-end' : 'bg-[#3b1b18] justify-start'
            }`}
          >
            <span className="w-4 h-4 rounded-full bg-[#150c0c] block shadow-sm" />
          </span>
        </button>
      </div>

      {readOnly && (
        <div className="p-3 rounded-xl bg-[#160d0d] border border-[#d9ac3c]/30 text-xs text-[#ab9a86]">
          Modo visualização de aluno ativo — essas preferências são editáveis quando o aluno acessa o próprio perfil.
        </div>
      )}

      {/* Browser Push Status & Test */}
      <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <Smartphone className="w-4 h-4 text-[#d9ac3c] flex-none" />
          <div className="min-w-0">
            <strong className="text-xs font-bold text-[#f2e8d2] block">
              Notificação Push via Navegador
            </strong>
            <span className="text-[11px] text-[#ab9a86] block">
              {pushPermission === 'granted'
                ? 'Permissão concedida neste navegador para disparar seu alerta diário de treino.'
                : pushPermission === 'denied'
                ? 'Permissão bloqueada no navegador. Libere as notificações nas configurações do site.'
                : pushPermission === 'unsupported'
                ? 'Este navegador não suporta Push nativo; o lembrete será exibido dentro do app.'
                : 'Autorize o navegador para receber o aviso na tela mesmo em outra aba.'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pushPermission === 'default' && !readOnly && (
            <button
              type="button"
              onClick={() => void requestPushPermission()}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#d9ac3c] text-[#17130a] text-xs font-bold hover:brightness-110 cursor-pointer whitespace-nowrap"
            >
              Autorizar Push
            </button>
          )}
          {pushPermission === 'granted' && (
            <span className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-bold text-[11px] flex items-center gap-1 whitespace-nowrap">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Push Liberado</span>
            </span>
          )}
          <button
            type="button"
            disabled={testingPush}
            onClick={() => void handleTestPush()}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] hover:text-[#d9ac3c] flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5 text-[#d9ac3c]" />
            <span>{testingPush ? 'Enviando...' : 'Testar Push'}</span>
          </button>
        </div>
      </div>

      {/* Time Picker & Quick Presets */}
      <form
        onSubmit={handleSaveTime}
        className="p-4 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-3.5"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1.5 flex-1">
            <label
              htmlFor="workout-reminder-time-input"
              className="text-xs font-bold text-[#f2e8d2] flex items-center gap-1.5"
            >
              <Clock className="w-3.5 h-3.5 text-[#d9ac3c]" />
              <span>Horário Diário do Lembrete de Treino</span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="workout-reminder-time-input"
                type="time"
                disabled={readOnly}
                value={timeDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setTimeDraft(val);
                  if (!readOnly && isValidReminderHHmm(val) && settings.enabled) {
                    persistSettings({ ...settings, time: val });
                  }
                }}
                className="min-h-[46px] px-4 py-2 rounded-xl bg-[#0f0808] border border-[#3b1b18] focus:border-[#d9ac3c] text-base font-bold text-[#d9ac3c] tabular-nums focus:outline-none"
                required
              />
              {!readOnly && (
                <button
                  type="submit"
                  className="min-h-[46px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold hover:brightness-110 flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <Check className="w-4 h-4" />
                  <span>Salvar Horário</span>
                </button>
              )}
            </div>
          </div>

          {!readOnly && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-[#ab9a86] block">
                Atalhos rápidos:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {WORKOUT_TIME_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => void handlePresetTime(preset)}
                    className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-bold tabular-nums cursor-pointer transition-colors ${
                      timeDraft === preset && settings.enabled
                        ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c]'
                        : 'bg-[#120a0a] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#d9ac3c]/50'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Days of Week Selector */}
        <div className="pt-3 border-t border-[#3b1b18]/70 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#f2e8d2] flex items-center gap-1.5">
              <CalendarDays className="w-3.5 h-3.5 text-[#d9ac3c]" />
              <span>Dias da Semana</span>
            </span>
            {!readOnly && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    handleApplyDaysPreset([...ALL_WORKOUT_WEEKDAYS], 'Todos os dias')
                  }
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                    isEveryDay
                      ? 'bg-[#d9ac3c]/20 border-[#d9ac3c]/60 text-[#d9ac3c]'
                      : 'bg-[#120a0a] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                  }`}
                >
                  Todos os dias
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyDaysPreset([1, 2, 3, 4, 5], 'Seg a Sex')}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                    isWeekdaysOnly
                      ? 'bg-[#d9ac3c]/20 border-[#d9ac3c]/60 text-[#d9ac3c]'
                      : 'bg-[#120a0a] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                  }`}
                >
                  Seg a Sex
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {WORKOUT_WEEKDAY_OPTIONS.map((day) => {
              const active = settings.daysOfWeek.includes(day.id);
              return (
                <button
                  key={day.id}
                  type="button"
                  disabled={readOnly}
                  aria-pressed={active}
                  aria-label={`${day.label}: ${active ? 'ativo' : 'inativo'}`}
                  onClick={() => handleToggleDay(day.id)}
                  className={`min-h-[40px] py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                    active
                      ? 'bg-[#d9ac3c] text-[#17130a] border-[#d9ac3c] shadow-sm'
                      : 'bg-[#120a0a] text-[#ab9a86] border-[#3b1b18] hover:border-[#d9ac3c]/50 hover:text-[#f2e8d2]'
                  }`}
                >
                  {day.short}
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Reminder Text */}
        <div className="pt-3 border-t border-[#3b1b18]/70 space-y-1.5">
          <label
            htmlFor="workout-reminder-message"
            className="text-xs font-semibold text-[#ab9a86] block"
          >
            Mensagem personalizada do push (opcional)
          </label>
          <input
            id="workout-reminder-message"
            type="text"
            maxLength={120}
            disabled={readOnly}
            value={messageDraft}
            onChange={(e) => setMessageDraft(e.target.value)}
            onBlur={() => {
              if (!readOnly && messageDraft.trim() !== (settings.customMessage || '').trim()) {
                persistSettings({ ...settings, customMessage: messageDraft });
              }
            }}
            placeholder="Ex: Hora de aquecer e bater as séries principais!"
            className="w-full bg-[#0f0808] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] placeholder:text-[#ab9a86]/50 focus:outline-none"
          />
        </div>
      </form>

      {/* Smart Condition Switch */}
      <button
        type="button"
        role="switch"
        aria-checked={settings.onlyIfNotTrainedToday !== false}
        disabled={readOnly}
        onClick={() =>
          persistSettings(
            {
              ...settings,
              onlyIfNotTrainedToday: !(settings.onlyIfNotTrainedToday !== false),
            },
            settings.onlyIfNotTrainedToday === false
              ? 'Lembrete será dispensado automaticamente nos dias em que você já treinou.'
              : 'Lembrete disparará no horário escolhido mesmo após você já ter treinado no dia.'
          )
        }
        className="w-full p-3.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] hover:border-[#d9ac3c]/40 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <Sparkles className="w-4 h-4 text-[#d9ac3c] flex-none mt-0.5" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="text-xs font-bold text-[#f2e8d2]">
                Disparar apenas se eu ainda não tiver treinado hoje
              </strong>
              {trainedToday && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-bold text-emerald-300">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Treino de hoje registrado</span>
                </span>
              )}
            </div>
            <span className="text-[11px] text-[#ab9a86] block mt-0.5">
              Evita notificação desnecessária quando você já completou ou registrou séries na data de hoje.
            </span>
          </div>
        </div>
        <span
          className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center flex-none ${
            settings.onlyIfNotTrainedToday !== false
              ? 'bg-[#d9ac3c] justify-end'
              : 'bg-[#3b1b18] justify-start'
          }`}
        >
          <span className="w-4 h-4 rounded-full bg-[#150c0c] block shadow-sm" />
        </span>
      </button>

      {/* Live Notification Preview */}
      <div className="p-3 rounded-xl bg-[#120a0a] border border-[#3b1b18]/80 flex items-start gap-2.5">
        <BellRing className="w-4 h-4 text-[#d9ac3c] flex-none mt-0.5" />
        <div className="min-w-0">
          <span className="text-[10px] uppercase tracking-wider font-bold text-[#ab9a86] block">
            Prévia da Notificação Push
          </span>
          <strong className="text-xs font-bold text-[#f2e8d2] block mt-0.5">
            {previewPayload.title}
          </strong>
          <p className="text-[11px] text-[#ab9a86] leading-relaxed">{previewPayload.body}</p>
        </div>
      </div>
    </section>
  );
};
