import React, { useEffect, useMemo, useState } from 'react';
import {
  MealPeriod,
  MealReminderSlot,
  Student,
  StudentMealNotificationSettings,
  TeamStore,
} from '../types';
import { uid } from '../utils/calc';
import { updateStudentInStore } from '../utils/storage';
import {
  MEAL_PERIOD_META,
  MEAL_PERIOD_ORDER,
  buildMealReminderNotificationPayload,
  createDefaultMealReminders,
  getCoachPlannedMealTimes,
  getLocalDateISO,
  getStudentMealNotificationSettings,
  isMealSlotLoggedOnDate,
  isValidHHmm,
  sendBrowserPushNotification,
} from '../utils/nutrition';
import { appToast } from './AppDialogHost';
import {
  Bell,
  BellRing,
  CheckCircle2,
  Clock,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Utensils,
} from 'lucide-react';

interface MealNotificationsPanelProps {
  student: Student;
  onUpdateStore: (newStore: TeamStore) => void;
  readOnly?: boolean;
  onOpenMeals?: () => void;
}

const PERIOD_OPTIONS: MealPeriod[] = [...MEAL_PERIOD_ORDER, 'extra'];

export const MealNotificationsPanel: React.FC<MealNotificationsPanelProps> = ({
  student,
  onUpdateStore,
  readOnly = false,
  onOpenMeals,
}) => {
  const [settings, setSettings] = useState<StudentMealNotificationSettings>(() =>
    getStudentMealNotificationSettings(student)
  );
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      return 'unsupported';
    }
    return Notification.permission;
  });

  // Add new reminder slot form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newPeriod, setNewPeriod] = useState<MealPeriod>('extra');
  const [newLabel, setNewLabel] = useState('Pré-treino');
  const [newTime, setNewTime] = useState('18:00');
  const [testingPush, setTestingPush] = useState(false);

  useEffect(() => {
    setSettings(getStudentMealNotificationSettings(student));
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

  const todayISO = useMemo(() => getLocalDateISO(), []);
  const coachPlannedTimes = useMemo(() => getCoachPlannedMealTimes(student), [student]);
  const hasExplicitCoachSchedule = Boolean(student.macroGoal?.plannedMealTimes?.length);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!settings.enabled) return;
    setNowTick(Date.now());
    const id = window.setInterval(() => setNowTick(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, [settings.enabled]);

  const activeSlotsCount = useMemo(
    () => settings.reminders.filter((r) => r.enabled).length,
    [settings.reminders]
  );

  const nextReminderInfo = useMemo(() => {
    if (!settings.enabled) return null;
    const enabledSlots = settings.reminders.filter((r) => r.enabled && isValidHHmm(r.time));
    if (enabledSlots.length === 0) return null;

    const now = new Date(nowTick);
    const nowDateISO = getLocalDateISO(now);
    const nowMinutes = now.getHours() * 60 + now.getMinutes();

    let bestToday: { slot: MealReminderSlot; diffMin: number } | null = null;
    let earliestAny: { slot: MealReminderSlot; slotMin: number } | null = null;

    for (const slot of enabledSlots) {
      const [hh, mm] = slot.time.split(':').map(Number);
      const slotMin = hh * 60 + mm;
      if (!earliestAny || slotMin < earliestAny.slotMin) {
        earliestAny = { slot, slotMin };
      }
      if (
        settings.onlyIfUnlogged !== false &&
        isMealSlotLoggedOnDate(student.mealLogs, nowDateISO, slot)
      ) {
        continue;
      }
      if (slotMin >= nowMinutes) {
        const diffMin = slotMin - nowMinutes;
        if (!bestToday || diffMin < bestToday.diffMin) {
          bestToday = { slot, diffMin };
        }
      }
    }

    if (bestToday) {
      return {
        slot: bestToday.slot,
        diffMin: bestToday.diffMin,
        tomorrow: false,
      };
    }

    if (earliestAny) {
      return {
        slot: earliestAny.slot,
        diffMin: 24 * 60 - nowMinutes + earliestAny.slotMin,
        tomorrow: true,
      };
    }

    return null;
  }, [settings.enabled, settings.reminders, settings.onlyIfUnlogged, student.mealLogs, nowTick]);

  const formatCountdown = (mins: number): string => {
    if (mins <= 0) return 'agora';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h > 0 && m > 0) return `em ${h}h ${m}min`;
    if (h > 0) return `em ${h}h`;
    return `em ${m}min`;
  };

  const persistSettings = (
    next: StudentMealNotificationSettings,
    toastMsg?: string
  ) => {
    if (readOnly) return;
    const normalized: StudentMealNotificationSettings = {
      enabled: next.enabled,
      onlyIfUnlogged: next.onlyIfUnlogged !== false,
      reminders: [...next.reminders]
        .map((r) => ({
          ...r,
          label: r.label.trim() || MEAL_PERIOD_META[r.period]?.label || 'Refeição',
          time: isValidHHmm(r.time) ? r.time : '12:00',
        }))
        .sort((a, b) => a.time.localeCompare(b.time)),
      updatedAt: new Date().toISOString(),
    };

    setSettings(normalized);
    const updatedStore = updateStudentInStore(
      student.id,
      (s) => {
        s.mealReminders = normalized;
      },
      { immediate: true }
    );
    if (updatedStore) onUpdateStore(updatedStore);
    if (toastMsg) {
      appToast(toastMsg, 'success');
    }
  };

  const requestPushPermission = async (): Promise<boolean> => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      setPushPermission('unsupported');
      return false;
    }
    if (Notification.permission === 'granted') {
      setPushPermission('granted');
      return true;
    }
    if (Notification.permission === 'denied') {
      setPushPermission('denied');
      appToast(
        'As notificações Push estão bloqueadas no navegador. Libere nas configurações do site.',
        'info'
      );
      return false;
    }
    try {
      const res = await Notification.requestPermission();
      setPushPermission(res);
      if (res === 'granted') {
        appToast('Notificações Push ativadas neste dispositivo!', 'success');
        return true;
      }
      if (res === 'denied') {
        appToast('Permissão de Push negada no navegador.', 'info');
      }
    } catch {
      // Ignore permission errors in restricted iframes
    }
    return false;
  };

  const handleToggleMaster = async () => {
    if (readOnly) return;
    const nextEnabled = !settings.enabled;
    if (nextEnabled && pushPermission === 'default') {
      await requestPushPermission();
    }
    persistSettings(
      { ...settings, enabled: nextEnabled },
      nextEnabled
        ? 'Lembretes diários de refeições ativados!'
        : 'Lembretes diários de refeições pausados.'
    );
  };

  const handleToggleOnlyIfUnlogged = () => {
    if (readOnly) return;
    const nextVal = !(settings.onlyIfUnlogged !== false);
    persistSettings(
      { ...settings, onlyIfUnlogged: nextVal },
      nextVal
        ? 'Você só receberá o lembrete se ainda não tiver registrado a refeição.'
        : 'Você receberá o lembrete mesmo que já tenha registrado itens na refeição.'
    );
  };

  const handleToggleSlot = async (slotId: string) => {
    if (readOnly) return;
    const target = settings.reminders.find((r) => r.id === slotId);
    if (!target) return;
    const nextSlotEnabled = !target.enabled;
    if (nextSlotEnabled && !settings.enabled && pushPermission === 'default') {
      await requestPushPermission();
    }
    persistSettings({
      ...settings,
      enabled: nextSlotEnabled ? true : settings.enabled,
      reminders: settings.reminders.map((r) =>
        r.id === slotId ? { ...r, enabled: nextSlotEnabled } : r
      ),
    });
  };

  const handleUpdateSlotField = (
    slotId: string,
    patch: Partial<MealReminderSlot>
  ) => {
    if (readOnly) return;
    persistSettings({
      ...settings,
      reminders: settings.reminders.map((r) =>
        r.id === slotId ? { ...r, ...patch } : r
      ),
    });
  };

  const handleDeleteSlot = (slotId: string) => {
    if (readOnly) return;
    if (settings.reminders.length <= 1) {
      appToast('Mantenha pelo menos um horário de refeição configurado.', 'info');
      return;
    }
    persistSettings(
      {
        ...settings,
        reminders: settings.reminders.filter((r) => r.id !== slotId),
      },
      'Horário removido dos lembretes.'
    );
  };

  const handleAddSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    const cleanLabel = newLabel.trim() || MEAL_PERIOD_META[newPeriod].label;
    if (!isValidHHmm(newTime)) {
      appToast('Informe um horário válido no formato HH:MM.', 'error');
      return;
    }

    if (!settings.enabled && pushPermission === 'default') {
      await requestPushPermission();
    }

    const slot: MealReminderSlot = {
      id: `meal_${uid()}`,
      period: newPeriod,
      label: cleanLabel,
      time: newTime,
      enabled: true,
    };

    persistSettings(
      {
        ...settings,
        enabled: true,
        reminders: [...settings.reminders, slot],
      },
      `Lembrete "${cleanLabel}" às ${newTime} adicionado!`
    );
    setShowAddForm(false);
    setNewLabel('');
  };

  const handleResetDefaults = () => {
    if (readOnly) return;
    persistSettings(
      {
        ...settings,
        reminders: coachPlannedTimes.map((slot) => ({ ...slot })),
      },
      hasExplicitCoachSchedule
        ? 'Horários sincronizados com o plano definido pelo treinador!'
        : 'Horários padrão restaurados (07:30, 12:30, 16:00 e 20:00).'
    );
  };

  const handleSyncCoachSchedule = async () => {
    if (readOnly) return;
    if (pushPermission === 'default') {
      await requestPushPermission();
    }
    persistSettings(
      {
        ...settings,
        enabled: true,
        reminders: coachPlannedTimes.map((slot) => ({ ...slot, enabled: true })),
      },
      'Lembretes ativados nos horários planejados pelo treinador!'
    );
  };

  const handleTestPush = async () => {
    setTestingPush(true);
    try {
      let granted = pushPermission === 'granted';
      if (!granted && pushPermission === 'default') {
        granted = await requestPushPermission();
      }
      const sampleSlot =
        settings.reminders.find((r) => r.enabled) ||
        settings.reminders[0] ||
        createDefaultMealReminders()[0];

      const payload = buildMealReminderNotificationPayload(
        student,
        sampleSlot,
        todayISO
      );

      if (granted) {
        const sent = await sendBrowserPushNotification(
          payload.title,
          payload.body,
          `test-${payload.tag}`
        );
        if (sent) {
          appToast(`Push enviado: "${payload.title}"`, 'success');
          return;
        }
      }

      appToast(`${payload.title} — ${payload.body}`, 'info');
    } finally {
      setTestingPush(false);
    }
  };

  const macroGoal = student.macroGoal;

  return (
    <div className="card-viking p-5 space-y-4">
      {/* Header + Master Toggle */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#3b1b18]">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <span className="p-2 rounded-xl bg-[#34d399]/15 text-[#34d399] border border-[#34d399]/40 flex-none mt-0.5">
            <BellRing className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-cinzel text-sm md:text-base font-bold text-[#d9ac3c]">
                Notificações Push · Lembretes de Refeições
              </h3>
              <span
                className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold tabular-nums ${
                  settings.enabled && activeSlotsCount > 0
                    ? 'bg-[#34d399]/15 border-[#34d399]/45 text-[#34d399]'
                    : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                }`}
              >
                {settings.enabled
                  ? `${activeSlotsCount} horário${activeSlotsCount === 1 ? '' : 's'} ativo${activeSlotsCount === 1 ? '' : 's'}`
                  : 'Pausado'}
              </span>
            </div>
            <p className="text-xs text-[#ab9a86] mt-0.5">
              Ative lembretes diários via navegador para cada refeição e dispare alertas automáticos nos horários planejados pelo treinador.
            </p>
            {settings.enabled && nextReminderInfo && (
              <div className="mt-2 inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#13261d]/70 border border-[#34d399]/35 text-[11px] text-[#34d399] tabular-nums">
                <Clock className="w-3 h-3 shrink-0" />
                <span>
                  Próximo alerta: <strong>{nextReminderInfo.slot.label}</strong> às{' '}
                  <strong>{nextReminderInfo.slot.time}</strong>{' '}
                  ({nextReminderInfo.tomorrow ? `amanhã, ${formatCountdown(nextReminderInfo.diffMin)}` : formatCountdown(nextReminderInfo.diffMin)})
                </span>
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={settings.enabled}
          aria-label="Ativar notificações diárias de refeições"
          disabled={readOnly}
          onClick={handleToggleMaster}
          className={`min-h-[44px] flex items-center gap-2.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
            settings.enabled
              ? 'bg-[#13261d] border-[#34d399]/60 text-[#34d399]'
              : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:border-[#d9ac3c]/50'
          }`}
        >
          <span>{settings.enabled ? 'Ativado' : 'Ativar Lembretes'}</span>
          <span
            className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
              settings.enabled ? 'bg-[#34d399] justify-end' : 'bg-[#3b1b18] justify-start'
            }`}
          >
            <span className="w-4 h-4 rounded-full bg-[#150c0c] block shadow-sm" />
          </span>
        </button>
      </div>

      {/* Coach Nutrition Plan Alignment Box */}
      <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <span className="p-2 rounded-lg bg-[#211312] border border-[#3b1b18] text-[#d9ac3c] flex-none">
              <Utensils className="w-4 h-4" />
            </span>
            <div className="min-w-0 space-y-0.5">
              {macroGoal ? (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <strong className="text-xs font-bold text-[#f2e8d2]">
                      {macroGoal.updatedBy === 'coach'
                        ? 'Plano Alimentar Definido pelo Treinador'
                        : 'Sua Meta Nutricional Diária'}
                    </strong>
                    {macroGoal.updatedBy === 'coach' && (
                      <span className="px-1.5 py-0.5 rounded bg-[#d9ac3c]/15 border border-[#d9ac3c]/40 text-[10px] font-bold text-[#d9ac3c]">
                        Treinador
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#ab9a86] tabular-nums">
                    <strong className="text-[#f2e8d2]">{macroGoal.calories} kcal</strong> ·{' '}
                    <strong className="text-[#d9ac3c]">{macroGoal.proteinG}g P</strong> ·{' '}
                    <strong className="text-[#6fa8bf]">{macroGoal.carbsG}g C</strong> ·{' '}
                    <strong className="text-[#e67e22]">{macroGoal.fatG}g G</strong>
                    {macroGoal.fiberG ? ` · ${macroGoal.fiberG}g Fibras` : ''}
                  </p>
                  {macroGoal.coachNote && (
                    <p className="text-[11px] text-[#d9ac3c]/90 italic pt-0.5">
                      “{macroGoal.coachNote}”
                    </p>
                  )}
                </>
              ) : (
                <>
                  <strong className="text-xs font-bold text-[#f2e8d2] block">
                    Horários Planejados para Refeições
                  </strong>
                  <p className="text-[11px] text-[#ab9a86]">
                    Os lembretes push mantêm sua rotina de registro em dia conforme os horários definidos.
                  </p>
                </>
              )}
            </div>
          </div>

          {onOpenMeals && (
            <button
              type="button"
              onClick={onOpenMeals}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#d9ac3c] cursor-pointer whitespace-nowrap transition-colors"
            >
              Abrir Refeições →
            </button>
          )}
        </div>

        {/* Planned meal slots overview & quick sync */}
        <div className="pt-2.5 border-t border-[#3b1b18]/70 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[#ab9a86]">
              {hasExplicitCoachSchedule ? 'Horários do treinador:' : 'Grade sugerida:'}
            </span>
            {coachPlannedTimes.map((slot) => (
              <span
                key={`coach-${slot.id}-${slot.time}`}
                className="px-2 py-0.5 rounded-md bg-[#211312] border border-[#3b1b18] text-[11px] text-[#f2e8d2] tabular-nums"
              >
                {slot.label} <strong className="text-[#d9ac3c]">{slot.time}</strong>
              </span>
            ))}
          </div>

          {!readOnly && (
            <button
              type="button"
              onClick={() => void handleSyncCoachSchedule()}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#d9ac3c]/15 border border-[#d9ac3c]/50 hover:bg-[#d9ac3c] hover:text-[#17130a] text-[11px] font-bold text-[#d9ac3c] cursor-pointer whitespace-nowrap transition-colors"
            >
              {hasExplicitCoachSchedule ? 'Sincronizar com Treinador' : 'Usar Grade Sugerida'}
            </button>
          )}
        </div>
      </div>

      {/* Browser Push Permission + Test Push Action */}
      <div className="p-3.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <Smartphone className="w-4 h-4 text-[#d9ac3c] flex-none" />
          <div className="min-w-0">
            <strong className="text-xs font-bold text-[#f2e8d2] block">
              Push no Dispositivo
            </strong>
            <span className="text-[11px] text-[#ab9a86] block">
              {pushPermission === 'granted'
                ? 'Permissão liberada neste dispositivo para disparar os lembretes nos horários escolhidos.'
                : pushPermission === 'denied'
                ? 'Permissão bloqueada no navegador. Libere notificações nas configurações do site.'
                : pushPermission === 'unsupported'
                ? 'Push nativo indisponível neste navegador; alertas serão exibidos dentro do app.'
                : 'Autorize o navegador para receber os alertas push na hora certa.'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pushPermission === 'default' && !readOnly && (
            <button
              type="button"
              onClick={requestPushPermission}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#d9ac3c] text-[#17130a] text-xs font-bold hover:brightness-110 cursor-pointer whitespace-nowrap"
            >
              Ativar Push
            </button>
          )}
          {pushPermission === 'granted' && (
            <span className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-bold text-[11px] flex items-center gap-1 whitespace-nowrap">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Ativo</span>
            </span>
          )}
          <button
            type="button"
            disabled={testingPush}
            onClick={handleTestPush}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] hover:text-[#d9ac3c] flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5 text-[#d9ac3c]" />
            <span>{testingPush ? 'Enviando...' : 'Testar Push'}</span>
          </button>
        </div>
      </div>

      {/* Smart Condition Switch */}
      <button
        type="button"
        role="switch"
        aria-checked={settings.onlyIfUnlogged !== false}
        disabled={readOnly}
        onClick={handleToggleOnlyIfUnlogged}
        className="w-full p-3.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] hover:border-[#d9ac3c]/40 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <Sparkles className="w-4 h-4 text-[#d9ac3c] flex-none mt-0.5" />
          <div className="min-w-0">
            <strong className="text-xs font-bold text-[#f2e8d2] block">
              Alertar apenas se a refeição ainda não foi registrada
            </strong>
            <span className="text-[11px] text-[#ab9a86] block">
              Evita notificações repetidas quando você já lançou os alimentos daquela refeição no dia.
            </span>
          </div>
        </div>
        <span
          className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center flex-none ${
            settings.onlyIfUnlogged !== false
              ? 'bg-[#d9ac3c] justify-end'
              : 'bg-[#3b1b18] justify-start'
          }`}
        >
          <span className="w-4 h-4 rounded-full bg-[#150c0c] block shadow-sm" />
        </span>
      </button>

      {/* Meal Schedule Slots List */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[#ab9a86] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#d9ac3c]" />
            <span>Horários Diários ({settings.reminders.length})</span>
          </span>
          {!readOnly && (
            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 hover:bg-[#d9ac3c] hover:text-[#17130a] text-[#d9ac3c] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Adicionar Horário</span>
            </button>
          )}
        </div>

        {/* Add Custom Meal Reminder Form */}
        {showAddForm && !readOnly && (
          <form
            onSubmit={handleAddSlot}
            className="p-4 rounded-xl bg-[#1b100f] border border-[#d9ac3c]/45 space-y-3 animate-fade-in"
          >
            <div className="flex items-center justify-between">
              <strong className="text-xs font-bold text-[#d9ac3c]">
                Novo Lembrete Diário de Refeição
              </strong>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="text-xs text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
              >
                Cancelar
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label htmlFor="new-meal-period" className="text-[11px] font-semibold text-[#ab9a86] block">
                  Categoria
                </label>
                <select
                  id="new-meal-period"
                  value={newPeriod}
                  onChange={(e) => {
                    const p = e.target.value as MealPeriod;
                    setNewPeriod(p);
                    if (!newLabel.trim() || PERIOD_OPTIONS.some((opt) => MEAL_PERIOD_META[opt].label === newLabel.trim())) {
                      setNewLabel(p === 'extra' ? 'Pré-treino' : MEAL_PERIOD_META[p].label);
                    }
                    setNewTime(MEAL_PERIOD_META[p].defaultTime);
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#0f0808] border border-[#3b1b18] focus:border-[#d9ac3c] text-base sm:text-xs text-[#f2e8d2] focus:outline-none"
                >
                  {PERIOD_OPTIONS.map((p) => (
                    <option key={p} value={p}>
                      {MEAL_PERIOD_META[p].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="new-meal-label" className="text-[11px] font-semibold text-[#ab9a86] block">
                  Nome do Lembrete
                </label>
                <input
                  id="new-meal-label"
                  type="text"
                  maxLength={40}
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="Ex: Pré-treino, Ceia..."
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#0f0808] border border-[#3b1b18] focus:border-[#d9ac3c] text-base sm:text-xs text-[#f2e8d2] placeholder:text-[#ab9a86]/50 focus:outline-none"
                  required
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="new-meal-time" className="text-[11px] font-semibold text-[#ab9a86] block">
                  Horário (diário)
                </label>
                <input
                  id="new-meal-time"
                  type="time"
                  value={newTime}
                  onChange={(e) => setNewTime(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#0f0808] border border-[#3b1b18] focus:border-[#d9ac3c] text-base sm:text-xs font-bold text-[#d9ac3c] tabular-nums focus:outline-none"
                  required
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold hover:brightness-110 cursor-pointer flex items-center gap-1.5"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>Salvar Horário</span>
              </button>
            </div>
          </form>
        )}

        <div className="space-y-2">
          {settings.reminders.map((slot) => {
            const meta = MEAL_PERIOD_META[slot.period] || MEAL_PERIOD_META.lanches;
            const loggedToday = isMealSlotLoggedOnDate(student.mealLogs, todayISO, slot);

            return (
              <div
                key={slot.id}
                className={`p-3 rounded-xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  slot.enabled && settings.enabled
                    ? 'bg-[#160d0d] border-[#3b1b18]'
                    : 'bg-[#110909] border-[#3b1b18]/60 opacity-80'
                }`}
              >
                <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                  <span
                    className="w-2.5 h-2.5 rounded-full flex-none mt-1.5 sm:mt-0"
                    style={{ backgroundColor: meta.color }}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        aria-label={`Nome da refeição ${slot.label}`}
                        disabled={readOnly}
                        value={slot.label}
                        maxLength={40}
                        onChange={(e) =>
                          handleUpdateSlotField(slot.id, { label: e.target.value })
                        }
                        className="bg-transparent border-b border-transparent focus:border-[#d9ac3c] text-base sm:text-xs font-bold text-[#f2e8d2] focus:outline-none min-w-0 max-w-full"
                      />
                      {loggedToday && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-bold text-emerald-300 whitespace-nowrap">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Registrada hoje</span>
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Período para ${slot.label}`}
                        disabled={readOnly}
                        value={slot.period}
                        onChange={(e) =>
                          handleUpdateSlotField(slot.id, {
                            period: e.target.value as MealPeriod,
                          })
                        }
                        className="bg-[#211312] border border-[#3b1b18] rounded-lg px-2 py-1 text-[11px] text-[#ab9a86] focus:border-[#d9ac3c] focus:outline-none"
                      >
                        {PERIOD_OPTIONS.map((p) => (
                          <option key={p} value={p}>
                            {MEAL_PERIOD_META[p].label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#3b1b18]/60">
                  <input
                    type="time"
                    aria-label={`Horário do lembrete ${slot.label}`}
                    disabled={readOnly}
                    value={slot.time}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (isValidHHmm(val)) {
                        handleUpdateSlotField(slot.id, { time: val });
                      }
                    }}
                    className="min-h-[44px] px-3 py-1.5 rounded-xl bg-[#0f0808] border border-[#3b1b18] focus:border-[#d9ac3c] text-base sm:text-xs font-bold text-[#d9ac3c] tabular-nums focus:outline-none"
                  />

                  <button
                    type="button"
                    role="switch"
                    aria-checked={slot.enabled}
                    aria-label={`Ativar lembrete para ${slot.label}`}
                    disabled={readOnly}
                    onClick={() => handleToggleSlot(slot.id)}
                    className={`min-h-[44px] px-2.5 rounded-xl border flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                      slot.enabled
                        ? 'bg-[#2a2008] border-[#d9ac3c]/60 text-[#d9ac3c]'
                        : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                    }`}
                  >
                    <span
                      className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center ${
                        slot.enabled ? 'bg-[#d9ac3c] justify-end' : 'bg-[#3b1b18] justify-start'
                      }`}
                    >
                      <span className="w-3.5 h-3.5 rounded-full bg-[#150c0c] block shadow-sm" />
                    </span>
                  </button>

                  {!readOnly && settings.reminders.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDeleteSlot(slot.id)}
                      aria-label={`Remover horário ${slot.label}`}
                      title="Remover horário"
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#150c0c] border border-[#3b1b18] hover:border-[#c0261c] text-[#ab9a86] hover:text-[#f87171] cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer */}
      <div className="pt-2 border-t border-[#3b1b18]/70 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-[#ab9a86]">
          Horários salvos automaticamente e sincronizados na nuvem.
        </span>
        {!readOnly && (
          <button
            type="button"
            onClick={handleResetDefaults}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#ab9a86] hover:text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{hasExplicitCoachSchedule ? 'Restaurar do plano' : 'Restaurar padrão'}</span>
          </button>
        )}
      </div>
    </div>
  );
};
