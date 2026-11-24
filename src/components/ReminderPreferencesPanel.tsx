import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Student,
  StudentHydrationReminderSettings,
  StudentSupplementReminderSettings,
  SupplementReminderSlot,
  TeamStore,
  WaterReminderSlot,
} from '../types';
import { getStudentNotificationPreferences, uid } from '../utils/calc';
import { updateStudentInStore } from '../utils/storage';
import {
  buildSupplementReminderNotificationPayload,
  buildWaterReminderNotificationPayload,
  createDefaultSupplementReminders,
  createDefaultWaterReminders,
  generateHydrationIntervalSlots,
  getLocalDateISO,
  getStudentSupplementReminderSettings,
  getStudentWaterReminderSettings,
  isValidHHmm,
  registerPushNotificationServiceWorker,
  sendBrowserPushNotification,
} from '../utils/nutrition';
import { appToast } from './AppDialogHost';
import {
  CalendarClock,
  Check,
  Clock,
  Droplets,
  HeartPulse,
  Pill,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';

interface ReminderPreferencesPanelProps {
  id?: string;
  student: Student;
  onUpdateStore: (newStore: TeamStore) => void;
  readOnly?: boolean;
}

const WATER_DOSE_PRESETS = [250, 350, 500];
const WATER_TARGET_PRESETS = [2000, 2500, 3000, 3500, 4000];
const INTERVAL_OPTIONS: Array<{ label: string; minutes: number }> = [
  { label: 'A cada 1h', minutes: 60 },
  { label: 'A cada 1h30', minutes: 90 },
  { label: 'A cada 2h', minutes: 120 },
  { label: 'A cada 3h', minutes: 180 },
];

const SUPPLEMENT_QUICK_PRESETS: Array<{
  name: string;
  dosage: string;
  time: string;
  notes?: string;
}> = [
  { name: 'Creatina Monohidratada', dosage: '5g', time: '12:45', notes: 'Após o almoço' },
  { name: 'Whey Protein', dosage: '30g', time: '16:30', notes: 'Lanche / Pós-treino' },
  { name: 'Ômega-3', dosage: '2 cápsulas', time: '12:30', notes: 'Com refeição' },
  { name: 'Multivitamínico', dosage: '1 cápsula', time: '08:00', notes: 'No café da manhã' },
  { name: 'Pré-treino', dosage: '1 scoop', time: '17:30', notes: '30min antes do treino' },
  { name: 'Magnésio / ZMA', dosage: '1 dose', time: '22:00', notes: 'Antes de dormir' },
];

const formatCountdown = (mins: number): string => {
  if (mins <= 0) return 'agora';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h > 0 && m > 0) return `em ${h}h ${m}min`;
  if (h > 0) return `em ${h}h`;
  return `em ${m}min`;
};

export const ReminderPreferencesPanel: React.FC<ReminderPreferencesPanelProps> = ({
  id = 'health-reminders-section',
  student,
  onUpdateStore,
  readOnly = false,
}) => {
  const [waterSettings, setWaterSettings] = useState<StudentHydrationReminderSettings>(() =>
    getStudentWaterReminderSettings(student)
  );
  const [suppSettings, setSuppSettings] = useState<StudentSupplementReminderSettings>(() =>
    getStudentSupplementReminderSettings(student)
  );
  const [waterTargetDraft, setWaterTargetDraft] = useState<string>(() =>
    String(student.waterTargetMl && student.waterTargetMl > 0 ? student.waterTargetMl : 3000)
  );

  // Track last synced external signatures so local typing is never clobbered mid-edit
  const lastWaterSyncSigRef = useRef<string>('');
  const lastSuppSyncSigRef = useRef<string>('');

  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      return 'unsupported';
    }
    return Notification.permission;
  });

  // Custom interval hydration generator state
  const [showIntervalBuilder, setShowIntervalBuilder] = useState(false);
  const [intervalStart, setIntervalStart] = useState('08:00');
  const [intervalEnd, setIntervalEnd] = useState('21:00');
  const [intervalMinutes, setIntervalMinutes] = useState<number>(120);
  const [intervalDoseMl, setIntervalDoseMl] = useState<string>(() =>
    String(getStudentWaterReminderSettings(student).defaultDoseMl || 350)
  );

  // Add single water slot form
  const [showAddWater, setShowAddWater] = useState(false);
  const [newWaterTime, setNewWaterTime] = useState('10:30');
  const [newWaterMl, setNewWaterMl] = useState<string>(() =>
    String(getStudentWaterReminderSettings(student).defaultDoseMl || 350)
  );

  // Add supplement slot form
  const [showAddSupp, setShowAddSupp] = useState(false);
  const [newSuppName, setNewSuppName] = useState('');
  const [newSuppDosage, setNewSuppDosage] = useState('');
  const [newSuppNotes, setNewSuppNotes] = useState('');
  const [newSuppTime, setNewSuppTime] = useState('08:30');

  const [testingType, setTestingType] = useState<'water' | 'supp' | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  useEffect(() => {
    const nextWater = getStudentWaterReminderSettings(student);
    const waterSig = `${student.id}:${nextWater.updatedAt || ''}:${nextWater.enabled}:${nextWater.reminders.length}`;
    if (lastWaterSyncSigRef.current !== waterSig) {
      lastWaterSyncSigRef.current = waterSig;
      setWaterSettings(nextWater);
      setNewWaterMl(String(nextWater.defaultDoseMl || 350));
      setIntervalDoseMl(String(nextWater.defaultDoseMl || 350));
    }

    const nextSupp = getStudentSupplementReminderSettings(student);
    const suppSig = `${student.id}:${nextSupp.updatedAt || ''}:${nextSupp.enabled}:${nextSupp.reminders.length}`;
    if (lastSuppSyncSigRef.current !== suppSig) {
      lastSuppSyncSigRef.current = suppSig;
      setSuppSettings(nextSupp);
    }

    const resolvedTarget =
      student.waterTargetMl && student.waterTargetMl > 0 ? student.waterTargetMl : 3000;
    setWaterTargetDraft(String(resolvedTarget));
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
    if (!waterSettings.enabled && !suppSettings.enabled) return;
    setNowTick(Date.now());
    const idTimer = window.setInterval(() => setNowTick(Date.now()), 15000);
    return () => window.clearInterval(idTimer);
  }, [waterSettings.enabled, suppSettings.enabled]);

  const requestPushPermission = async (): Promise<boolean> => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      setPushPermission('unsupported');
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
        'As notificações Push estão bloqueadas no navegador. Libere nas configurações do site.',
        'info'
      );
      return false;
    }
    try {
      const swGranted = await registerPushNotificationServiceWorker();
      const currentPerm = Notification.permission as NotificationPermission;
      setPushPermission(currentPerm);
      if (swGranted || currentPerm === 'granted') {
        appToast('Notificações Push ativadas neste dispositivo!', 'success');
        return true;
      }
      if (currentPerm === 'denied') {
        appToast('Permissão de Push negada no navegador.', 'info');
      }
    } catch {
      // Ignore permission errors in restricted iframes
    }
    return false;
  };

  const persistWater = (next: StudentHydrationReminderSettings, toastMsg?: string) => {
    if (readOnly) return;
    const nowIso = new Date().toISOString();
    const normalized: StudentHydrationReminderSettings = {
      enabled: next.enabled,
      defaultDoseMl: Math.max(50, Math.min(1500, Math.round(Number(next.defaultDoseMl) || 350))),
      onlyIfBelowTarget: Boolean(next.onlyIfBelowTarget),
      reminders: [...next.reminders]
        .map((r) => ({
          id: r.id || `water_${uid()}`,
          time: isValidHHmm(r.time) ? r.time.trim() : '10:00',
          amountMl: Math.max(50, Math.min(1500, Math.round(Number(r.amountMl) || 350))),
          enabled: r.enabled !== false,
        }))
        .sort((a, b) => a.time.localeCompare(b.time)),
      updatedAt: nowIso,
    };

    lastWaterSyncSigRef.current = `${student.id}:${normalized.updatedAt}:${normalized.enabled}:${normalized.reminders.length}`;
    setWaterSettings(normalized);
    const updated = updateStudentInStore(
      student.id,
      (s) => {
        const basePrefs = getStudentNotificationPreferences(s);
        s.notificationPreferences = {
          ...basePrefs,
          waterReminders: normalized,
          updatedAt: nowIso,
        };
      },
      { immediate: true }
    );
    if (updated) onUpdateStore(updated);
    if (toastMsg) appToast(toastMsg, 'success');
  };

  const persistSupp = (next: StudentSupplementReminderSettings, toastMsg?: string) => {
    if (readOnly) return;
    const nowIso = new Date().toISOString();
    const normalized: StudentSupplementReminderSettings = {
      enabled: next.enabled,
      reminders: [...next.reminders]
        .map((r) => ({
          id: r.id || `supp_${uid()}`,
          name: r.name.trim() || 'Suplemento',
          dosage: r.dosage?.trim() || '',
          notes: r.notes?.trim() || '',
          time: isValidHHmm(r.time) ? r.time.trim() : '12:00',
          enabled: r.enabled !== false,
        }))
        .sort((a, b) => a.time.localeCompare(b.time)),
      updatedAt: nowIso,
    };

    lastSuppSyncSigRef.current = `${student.id}:${normalized.updatedAt}:${normalized.enabled}:${normalized.reminders.length}`;
    setSuppSettings(normalized);
    const updated = updateStudentInStore(
      student.id,
      (s) => {
        const basePrefs = getStudentNotificationPreferences(s);
        s.notificationPreferences = {
          ...basePrefs,
          supplementReminders: normalized,
          updatedAt: nowIso,
        };
      },
      { immediate: true }
    );
    if (updated) onUpdateStore(updated);
    if (toastMsg) appToast(toastMsg, 'success');
  };

  const saveWaterTargetMl = (targetVal: number, toastMsg?: string) => {
    if (readOnly) return;
    const clamped = Math.max(500, Math.min(10000, Math.round(targetVal)));
    setWaterTargetDraft(String(clamped));
    const updated = updateStudentInStore(
      student.id,
      (s) => {
        s.waterTargetMl = clamped;
      },
      { immediate: true }
    );
    if (updated) onUpdateStore(updated);
    if (toastMsg) appToast(toastMsg, 'success');
  };

  const activeWaterCount = useMemo(
    () => waterSettings.reminders.filter((r) => r.enabled).length,
    [waterSettings.reminders]
  );
  const scheduledWaterTotalMl = useMemo(
    () =>
      waterSettings.reminders
        .filter((r) => r.enabled)
        .reduce((acc, r) => acc + (Number(r.amountMl) || 0), 0),
    [waterSettings.reminders]
  );
  const activeSuppCount = useMemo(
    () => suppSettings.reminders.filter((r) => r.enabled).length,
    [suppSettings.reminders]
  );

  const todayISO = useMemo(() => getLocalDateISO(), []);
  const waterTargetMl = Number(student.waterTargetMl || 3000);
  const consumedWaterTodayMl = Number(student.waterLogs?.[todayISO] || 0);
  const waterGoalReached = waterTargetMl > 0 && consumedWaterTodayMl >= waterTargetMl;

  // Next scheduled health reminder across hydration & supplementation
  const nextHealthReminder = useMemo(() => {
    const candidates: Array<{
      kind: 'water' | 'supp';
      label: string;
      time: string;
      slotMin: number;
    }> = [];

    if (waterSettings.enabled && !(waterSettings.onlyIfBelowTarget && waterGoalReached)) {
      waterSettings.reminders.forEach((slot) => {
        if (!slot.enabled || !isValidHHmm(slot.time)) return;
        const [hh, mm] = slot.time.split(':').map(Number);
        candidates.push({
          kind: 'water',
          label: `Água (${slot.amountMl || 350}ml)`,
          time: slot.time,
          slotMin: hh * 60 + mm,
        });
      });
    }

    if (suppSettings.enabled) {
      suppSettings.reminders.forEach((slot) => {
        if (!slot.enabled || !isValidHHmm(slot.time)) return;
        const [hh, mm] = slot.time.split(':').map(Number);
        const dose = slot.dosage?.trim() ? ` (${slot.dosage.trim()})` : '';
        candidates.push({
          kind: 'supp',
          label: `${slot.name}${dose}`,
          time: slot.time,
          slotMin: hh * 60 + mm,
        });
      });
    }

    if (candidates.length === 0) return null;

    const now = new Date(nowTick);
    const nowMinutes = now.getHours() * 60 + now.getMinutes();

    let bestToday: { label: string; time: string; diffMin: number; kind: 'water' | 'supp' } | null = null;
    let earliest: { label: string; time: string; slotMin: number; kind: 'water' | 'supp' } | null = null;

    for (const c of candidates) {
      if (!earliest || c.slotMin < earliest.slotMin) {
        earliest = c;
      }
      if (c.slotMin >= nowMinutes) {
        const diffMin = c.slotMin - nowMinutes;
        if (!bestToday || diffMin < bestToday.diffMin) {
          bestToday = { label: c.label, time: c.time, diffMin, kind: c.kind };
        }
      }
    }

    if (bestToday) {
      return { ...bestToday, tomorrow: false };
    }
    if (earliest) {
      return {
        label: earliest.label,
        time: earliest.time,
        kind: earliest.kind,
        diffMin: 24 * 60 - nowMinutes + earliest.slotMin,
        tomorrow: true,
      };
    }
    return null;
  }, [waterSettings, suppSettings, waterGoalReached, nowTick]);

  // Water handlers
  const handleToggleWaterMaster = async () => {
    if (readOnly) return;
    const nextEnabled = !waterSettings.enabled;
    if (nextEnabled && pushPermission === 'default') {
      await requestPushPermission();
    }
    persistWater(
      { ...waterSettings, enabled: nextEnabled },
      nextEnabled
        ? 'Lembretes push de hidratação ativados!'
        : 'Lembretes de hidratação pausados.'
    );
  };

  const handleApplyEveryTwoHoursWater = async () => {
    if (readOnly) return;
    if (pushPermission === 'default') {
      await requestPushPermission();
    }
    const dose = waterSettings.defaultDoseMl || 350;
    const slots = generateHydrationIntervalSlots('08:00', '20:00', 120, dose);
    persistWater(
      { ...waterSettings, enabled: true, reminders: slots },
      'Grade a cada 2 horas (08h–20h) configurada!'
    );
  };

  const handleApplyCustomIntervalWater = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    if (!isValidHHmm(intervalStart) || !isValidHHmm(intervalEnd)) {
      appToast('Informe horários válidos de início e fim (HH:MM).', 'error');
      return;
    }
    const [sh, sm] = intervalStart.split(':').map(Number);
    const [eh, em] = intervalEnd.split(':').map(Number);
    if (eh * 60 + em <= sh * 60 + sm) {
      appToast('O horário final deve ser posterior ao horário inicial.', 'error');
      return;
    }
    if (pushPermission === 'default') {
      await requestPushPermission();
    }
    const dose = Math.max(50, Math.min(1500, Math.round(Number(intervalDoseMl) || waterSettings.defaultDoseMl || 350)));
    const slots = generateHydrationIntervalSlots(intervalStart, intervalEnd, intervalMinutes, dose);
    persistWater(
      { ...waterSettings, enabled: true, defaultDoseMl: dose, reminders: slots },
      `Grade personalizada aplicada: ${slots.length} lembretes de ${intervalStart} às ${intervalEnd}!`
    );
    setShowIntervalBuilder(false);
  };

  const handleAddWaterSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    if (!isValidHHmm(newWaterTime)) {
      appToast('Informe um horário válido no formato HH:MM.', 'error');
      return;
    }
    if (!waterSettings.enabled && pushPermission === 'default') {
      await requestPushPermission();
    }
    const amountMl = Math.max(
      50,
      Math.min(1500, Math.round(Number(newWaterMl) || waterSettings.defaultDoseMl || 350))
    );
    const slot: WaterReminderSlot = {
      id: `water_${uid()}`,
      time: newWaterTime,
      amountMl,
      enabled: true,
    };
    persistWater(
      {
        ...waterSettings,
        enabled: true,
        reminders: [...waterSettings.reminders, slot],
      },
      `Lembrete de água às ${newWaterTime} (${amountMl}ml) salvo!`
    );
    setShowAddWater(false);
  };

  // Supplement handlers
  const handleToggleSuppMaster = async () => {
    if (readOnly) return;
    const nextEnabled = !suppSettings.enabled;
    if (nextEnabled && pushPermission === 'default') {
      await requestPushPermission();
    }
    persistSupp(
      { ...suppSettings, enabled: nextEnabled },
      nextEnabled
        ? 'Lembretes push de suplementação ativados!'
        : 'Lembretes de suplementação pausados.'
    );
  };

  const handleAddSupplementSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    const cleanName = newSuppName.trim();
    if (!cleanName) {
      appToast('Informe o nome do suplemento.', 'error');
      return;
    }
    if (!isValidHHmm(newSuppTime)) {
      appToast('Informe um horário válido no formato HH:MM.', 'error');
      return;
    }
    if (!suppSettings.enabled && pushPermission === 'default') {
      await requestPushPermission();
    }
    const slot: SupplementReminderSlot = {
      id: `supp_${uid()}`,
      name: cleanName,
      dosage: newSuppDosage.trim(),
      notes: newSuppNotes.trim(),
      time: newSuppTime,
      enabled: true,
    };
    persistSupp(
      {
        ...suppSettings,
        enabled: true,
        reminders: [...suppSettings.reminders, slot],
      },
      `Lembrete "${cleanName}" às ${newSuppTime} adicionado!`
    );
    setNewSuppName('');
    setNewSuppDosage('');
    setNewSuppNotes('');
    setShowAddSupp(false);
  };

  const handleQuickAddSupplement = async (preset: {
    name: string;
    dosage: string;
    time: string;
    notes?: string;
  }) => {
    if (readOnly) return;
    if (!suppSettings.enabled && pushPermission === 'default') {
      await requestPushPermission();
    }
    const slot: SupplementReminderSlot = {
      id: `supp_${uid()}`,
      name: preset.name,
      dosage: preset.dosage,
      notes: preset.notes || '',
      time: preset.time,
      enabled: true,
    };
    persistSupp(
      {
        ...suppSettings,
        enabled: true,
        reminders: [...suppSettings.reminders, slot],
      },
      `"${preset.name}" adicionado às ${preset.time}!`
    );
  };

  const handleTestPush = async (type: 'water' | 'supp') => {
    setTestingType(type);
    try {
      let granted = pushPermission === 'granted';
      if (!granted && pushPermission === 'default') {
        granted = await requestPushPermission();
      }
      const payload =
        type === 'water'
          ? buildWaterReminderNotificationPayload(
              student,
              waterSettings.reminders.find((r) => r.enabled) ||
                waterSettings.reminders[0] ||
                createDefaultWaterReminders()[0],
              todayISO
            )
          : buildSupplementReminderNotificationPayload(
              student,
              suppSettings.reminders.find((r) => r.enabled) ||
                suppSettings.reminders[0] ||
                createDefaultSupplementReminders()[0],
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
      setTestingType(null);
    }
  };

  const totalActiveAlerts =
    (waterSettings.enabled ? activeWaterCount : 0) +
    (suppSettings.enabled ? activeSuppCount : 0);

  return (
    <section id={id} className="card-viking p-5 space-y-5">
      {/* Section Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#3b1b18]">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40 flex-none mt-0.5">
            <HeartPulse className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-cinzel text-sm md:text-base font-bold text-[#d9ac3c]">
                Lembretes de Saúde · Hidratação &amp; Suplementação
              </h3>
            </div>
            <p className="text-xs text-[#ab9a86] mt-0.5">
              Personalize horários diários de notificações push para consumo de água e suplementos prescritos.
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#ab9a86] tabular-nums">
              <span className={totalActiveAlerts > 0 ? 'text-[#34d399] font-semibold' : ''}>
                {totalActiveAlerts > 0
                  ? `${totalActiveAlerts} alerta${totalActiveAlerts === 1 ? '' : 's'} ativo${totalActiveAlerts === 1 ? '' : 's'}`
                  : 'Alertas pausados'}
              </span>
              {nextHealthReminder && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-[#d9ac3c]">
                    <Clock className="w-3 h-3 shrink-0" />
                    <span>
                      Próximo: <strong>{nextHealthReminder.label}</strong> às{' '}
                      <strong>{nextHealthReminder.time}</strong> (
                      {nextHealthReminder.tomorrow
                        ? `amanhã, ${formatCountdown(nextHealthReminder.diffMin)}`
                        : formatCountdown(nextHealthReminder.diffMin)}
                      )
                    </span>
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {pushPermission === 'default' && !readOnly && (
            <button
              type="button"
              onClick={() => void requestPushPermission()}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#d9ac3c] text-[#17130a] text-xs font-bold hover:brightness-110 cursor-pointer whitespace-nowrap"
            >
              Ativar Push no Dispositivo
            </button>
          )}
          {pushPermission === 'granted' && (
            <span className="text-[11px] font-bold text-emerald-300 flex items-center gap-1 whitespace-nowrap">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Push liberado</span>
            </span>
          )}
          {pushPermission === 'denied' && (
            <span className="text-[11px] font-semibold text-amber-300 flex items-center gap-1 whitespace-nowrap">
              <Smartphone className="w-3.5 h-3.5" />
              <span>Push bloqueado no navegador</span>
            </span>
          )}
        </div>
      </div>

      {readOnly && (
        <div className="p-3 rounded-xl bg-[#160d0d] border border-[#d9ac3c]/30 text-xs text-[#ab9a86]">
          Modo visualização de aluno ativo — os ajustes de horários de saúde são editáveis quando o aluno acessa o próprio perfil.
        </div>
      )}

      {/* Sub-section 1: Hidratação (Consumo de Água) */}
      <div className="p-4 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-[#3b1b18]/80">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <span className="p-2 rounded-lg bg-[#6fa8bf]/15 text-[#6fa8bf] border border-[#6fa8bf]/35 flex-none">
              <Droplets className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <strong className="text-sm font-bold text-[#f2e8d2] block">
                Hidratação Diária (Água)
              </strong>
              <p className="text-[11px] text-[#ab9a86] tabular-nums">
                {waterSettings.enabled
                  ? `${activeWaterCount} horário${activeWaterCount === 1 ? '' : 's'} ativo${activeWaterCount === 1 ? '' : 's'} · ${scheduledWaterTotalMl} ml programados`
                  : 'Alertas de hidratação pausados'}{' '}
                · Hoje: <strong className="text-[#6fa8bf]">{consumedWaterTodayMl} ml</strong> /{' '}
                {waterTargetMl} ml
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={testingType === 'water'}
              onClick={() => void handleTestPush('water')}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#6fa8bf] text-xs font-semibold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5 text-[#6fa8bf]" />
              <span>{testingType === 'water' ? 'Enviando...' : 'Testar Push'}</span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={waterSettings.enabled}
              aria-label="Ativar lembretes de hidratação"
              disabled={readOnly}
              onClick={() => void handleToggleWaterMaster()}
              className={`min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                waterSettings.enabled
                  ? 'bg-[#102129] border-[#6fa8bf]/60 text-[#6fa8bf]'
                  : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:border-[#6fa8bf]/50'
              }`}
            >
              <span>{waterSettings.enabled ? 'Ativado' : 'Ativar Água'}</span>
              <span
                className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center ${
                  waterSettings.enabled ? 'bg-[#6fa8bf] justify-end' : 'bg-[#3b1b18] justify-start'
                }`}
              >
                <span className="w-3.5 h-3.5 rounded-full bg-[#150c0c] block shadow-sm" />
              </span>
            </button>
          </div>
        </div>

        {/* Daily hydration target & smart pause */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <div className="p-3 rounded-xl bg-[#120a0a] border border-[#3b1b18] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#ab9a86]">
                Meta diária de água
              </span>
              <span className="text-xs font-bold text-[#6fa8bf] tabular-nums">
                {waterTargetMl} ml ({(waterTargetMl / 1000).toFixed(1)} L)
              </span>
            </div>
            {!readOnly && (
              <div className="flex flex-wrap items-center gap-1.5">
                {WATER_TARGET_PRESETS.map((ml) => (
                  <button
                    key={ml}
                    type="button"
                    onClick={() =>
                      saveWaterTargetMl(ml, `Meta diária de hidratação ajustada para ${ml}ml.`)
                    }
                    className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-[11px] font-bold tabular-nums cursor-pointer transition-colors ${
                      waterTargetMl === ml
                        ? 'bg-[#6fa8bf] text-[#0c1418] border-[#6fa8bf]'
                        : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                    }`}
                  >
                    {(ml / 1000).toFixed(1)}L
                  </button>
                ))}
                <div className="flex items-center gap-1 ml-auto">
                  <input
                    type="number"
                    min={500}
                    max={10000}
                    step={100}
                    aria-label="Meta diária personalizada de água em ml"
                    value={waterTargetDraft}
                    onChange={(e) => setWaterTargetDraft(e.target.value)}
                    onBlur={() => {
                      const val = parseInt(waterTargetDraft, 10);
                      if (Number.isFinite(val) && val >= 500 && val <= 10000 && val !== waterTargetMl) {
                        saveWaterTargetMl(val, `Meta diária ajustada para ${val}ml.`);
                      } else {
                        setWaterTargetDraft(String(waterTargetMl));
                      }
                    }}
                    className="w-20 min-h-[36px] px-2 py-1 rounded-lg bg-[#150c0c] border border-[#3b1b18] focus:border-[#6fa8bf] text-base sm:text-xs font-bold text-[#f2e8d2] tabular-nums focus:outline-none"
                  />
                  <span className="text-[11px] text-[#ab9a86]">ml</span>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={Boolean(waterSettings.onlyIfBelowTarget)}
            disabled={readOnly}
            onClick={() =>
              persistWater(
                { ...waterSettings, onlyIfBelowTarget: !waterSettings.onlyIfBelowTarget },
                !waterSettings.onlyIfBelowTarget
                  ? 'Alertas de água serão pausados automaticamente após atingir sua meta do dia.'
                  : 'Alertas de água continuarão ativos mesmo após atingir a meta.'
              )
            }
            className="p-3 rounded-xl bg-[#120a0a] border border-[#3b1b18] hover:border-[#6fa8bf]/40 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <div className="flex items-start gap-2 min-w-0">
              <Sparkles className="w-4 h-4 text-[#6fa8bf] flex-none mt-0.5" />
              <div className="min-w-0">
                <strong className="text-xs font-bold text-[#f2e8d2] block">
                  Pausar ao atingir a meta do dia
                </strong>
                <span className="text-[11px] text-[#ab9a86] block">
                  Evita novos pushs de água quando você já completou {waterTargetMl} ml hoje.
                </span>
              </div>
            </div>
            <span
              className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center flex-none ${
                waterSettings.onlyIfBelowTarget
                  ? 'bg-[#6fa8bf] justify-end'
                  : 'bg-[#3b1b18] justify-start'
              }`}
            >
              <span className="w-4 h-4 rounded-full bg-[#150c0c] block shadow-sm" />
            </span>
          </button>
        </div>

        {/* Dose padrão & Quick Presets */}
        {!readOnly && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[#ab9a86]">Dose padrão:</span>
              {WATER_DOSE_PRESETS.map((ml) => (
                <button
                  key={ml}
                  type="button"
                  onClick={() =>
                    persistWater(
                      { ...waterSettings, defaultDoseMl: ml },
                      `Dose padrão ajustada para ${ml}ml.`
                    )
                  }
                  className={`min-h-[38px] px-3 py-1 rounded-lg border text-xs font-bold tabular-nums cursor-pointer transition-colors ${
                    waterSettings.defaultDoseMl === ml
                      ? 'bg-[#6fa8bf] text-[#0c1418] border-[#6fa8bf]'
                      : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2]'
                  }`}
                >
                  {ml}ml
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleApplyEveryTwoHoursWater()}
                className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#6fa8bf] text-[11px] font-bold text-[#6fa8bf] cursor-pointer whitespace-nowrap"
              >
                Grade 2h (08h–20h)
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowIntervalBuilder((prev) => !prev);
                  setShowAddWater(false);
                }}
                className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#6fa8bf] text-[11px] font-bold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#6fa8bf]" />
                <span>Gerar por Intervalo</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddWater((prev) => !prev);
                  setShowIntervalBuilder(false);
                }}
                className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#211312] border border-[#6fa8bf]/50 hover:bg-[#6fa8bf] hover:text-[#0c1418] text-xs font-bold text-[#6fa8bf] flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Novo Horário</span>
              </button>
            </div>
          </div>
        )}

        {/* Custom Interval Hydration Builder */}
        {showIntervalBuilder && !readOnly && (
          <form
            onSubmit={handleApplyCustomIntervalWater}
            className="p-3.5 rounded-xl bg-[#120a0a] border border-[#6fa8bf]/45 space-y-3 animate-fade-in"
          >
            <div className="flex items-center justify-between gap-2">
              <strong className="text-xs font-bold text-[#6fa8bf] flex items-center gap-1.5">
                <CalendarClock className="w-3.5 h-3.5" />
                <span>Personalizar Grade por Intervalo</span>
              </strong>
              <button
                type="button"
                onClick={() => setShowIntervalBuilder(false)}
                className="text-xs text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
              >
                Fechar
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="text-[11px] font-semibold text-[#ab9a86] block mb-1">
                  Início
                </label>
                <input
                  type="time"
                  value={intervalStart}
                  onChange={(e) => setIntervalStart(e.target.value)}
                  required
                  className="w-full min-h-[44px] px-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] focus:border-[#6fa8bf] text-base sm:text-xs font-bold text-[#6fa8bf] tabular-nums focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#ab9a86] block mb-1">
                  Fim
                </label>
                <input
                  type="time"
                  value={intervalEnd}
                  onChange={(e) => setIntervalEnd(e.target.value)}
                  required
                  className="w-full min-h-[44px] px-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] focus:border-[#6fa8bf] text-base sm:text-xs font-bold text-[#6fa8bf] tabular-nums focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#ab9a86] block mb-1">
                  Repetir
                </label>
                <select
                  value={intervalMinutes}
                  onChange={(e) => setIntervalMinutes(Number(e.target.value) || 120)}
                  className="w-full min-h-[44px] px-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] focus:border-[#6fa8bf] text-base sm:text-xs text-[#f2e8d2] focus:outline-none"
                >
                  {INTERVAL_OPTIONS.map((opt) => (
                    <option key={opt.minutes} value={opt.minutes}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#ab9a86] block mb-1">
                  Dose (ml)
                </label>
                <input
                  type="number"
                  min={50}
                  max={1500}
                  step={50}
                  value={intervalDoseMl}
                  onChange={(e) => setIntervalDoseMl(e.target.value)}
                  required
                  className="w-full min-h-[44px] px-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] focus:border-[#6fa8bf] text-base sm:text-xs font-bold text-[#f2e8d2] tabular-nums focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#6fa8bf] text-[#0c1418] text-xs font-bold hover:brightness-110 cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
              >
                <Check className="w-4 h-4" />
                <span>Aplicar Grade de Hidratação</span>
              </button>
            </div>
          </form>
        )}

        {/* Add Water Reminder Form */}
        {showAddWater && !readOnly && (
          <form
            onSubmit={handleAddWaterSlot}
            className="p-3 rounded-xl bg-[#120a0a] border border-[#6fa8bf]/40 flex flex-wrap items-end gap-2.5 animate-fade-in"
          >
            <div>
              <label className="text-[11px] font-semibold text-[#ab9a86] block mb-1">
                Horário
              </label>
              <input
                type="time"
                value={newWaterTime}
                onChange={(e) => setNewWaterTime(e.target.value)}
                required
                className="min-h-[44px] px-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] focus:border-[#6fa8bf] text-base sm:text-xs font-bold text-[#6fa8bf] tabular-nums focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-[#ab9a86] block mb-1">
                Quantidade (ml)
              </label>
              <input
                type="number"
                min={50}
                max={1500}
                step={50}
                value={newWaterMl}
                onChange={(e) => setNewWaterMl(e.target.value)}
                required
                className="w-28 min-h-[44px] px-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] focus:border-[#6fa8bf] text-base sm:text-xs font-bold text-[#f2e8d2] tabular-nums focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#6fa8bf] text-[#0c1418] text-xs font-bold hover:brightness-110 cursor-pointer whitespace-nowrap"
            >
              Adicionar
            </button>
            <button
              type="button"
              onClick={() => setShowAddWater(false)}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-xs text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer whitespace-nowrap"
            >
              Cancelar
            </button>
          </form>
        )}

        {/* Water Slots List */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {waterSettings.reminders.map((slot) => (
            <div
              key={slot.id}
              className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                slot.enabled && waterSettings.enabled
                  ? 'bg-[#120a0a] border-[#3b1b18]'
                  : 'bg-[#0e0808] border-[#3b1b18]/60 opacity-75'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Clock className="w-3.5 h-3.5 text-[#6fa8bf] shrink-0" />
                <input
                  type="time"
                  aria-label={`Horário do lembrete de água ${slot.time}`}
                  disabled={readOnly}
                  value={slot.time}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setWaterSettings((prev) => ({
                      ...prev,
                      reminders: prev.reminders.map((r) =>
                        r.id === slot.id ? { ...r, time: nextVal } : r
                      ),
                    }));
                  }}
                  onBlur={() => {
                    if (isValidHHmm(slot.time)) {
                      persistWater(waterSettings);
                    } else {
                      setWaterSettings(getStudentWaterReminderSettings(student));
                    }
                  }}
                  className="min-h-[44px] px-2.5 py-1 rounded-lg bg-[#160d0d] border border-[#3b1b18] focus:border-[#6fa8bf] text-base sm:text-xs font-bold text-[#6fa8bf] tabular-nums focus:outline-none"
                />
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={50}
                    max={1500}
                    step={50}
                    aria-label={`Volume em ml para ${slot.time}`}
                    disabled={readOnly}
                    value={slot.amountMl ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setWaterSettings((prev) => ({
                        ...prev,
                        reminders: prev.reminders.map((r) =>
                          r.id === slot.id
                            ? { ...r, amountMl: raw === '' ? (0 as number) : Number(raw) }
                            : r
                        ),
                      }));
                    }}
                    onBlur={() => {
                      const clamped = Math.max(
                        50,
                        Math.min(1500, Math.round(Number(slot.amountMl) || 350))
                      );
                      persistWater({
                        ...waterSettings,
                        reminders: waterSettings.reminders.map((r) =>
                          r.id === slot.id ? { ...r, amountMl: clamped } : r
                        ),
                      });
                    }}
                    className="w-20 min-h-[44px] px-2 py-1 rounded-lg bg-[#160d0d] border border-[#3b1b18] focus:border-[#6fa8bf] text-base sm:text-xs font-semibold text-[#f2e8d2] tabular-nums focus:outline-none"
                  />
                  <span className="text-[11px] text-[#ab9a86]">ml</span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  role="switch"
                  aria-checked={slot.enabled}
                  aria-label={`Ativar lembrete de água às ${slot.time}`}
                  disabled={readOnly}
                  onClick={() =>
                    persistWater({
                      ...waterSettings,
                      enabled: !slot.enabled ? true : waterSettings.enabled,
                      reminders: waterSettings.reminders.map((r) =>
                        r.id === slot.id ? { ...r, enabled: !r.enabled } : r
                      ),
                    })
                  }
                  className={`min-h-[44px] min-w-[44px] px-2 rounded-lg border flex items-center justify-center cursor-pointer transition-colors disabled:opacity-50 ${
                    slot.enabled
                      ? 'bg-[#102129] border-[#6fa8bf]/60 text-[#6fa8bf]'
                      : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                  }`}
                >
                  <span
                    className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                      slot.enabled ? 'bg-[#6fa8bf] justify-end' : 'bg-[#3b1b18] justify-start'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full bg-[#150c0c] block" />
                  </span>
                </button>

                {!readOnly && waterSettings.reminders.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      persistWater(
                        {
                          ...waterSettings,
                          reminders: waterSettings.reminders.filter((r) => r.id !== slot.id),
                        },
                        'Horário de água removido.'
                      )
                    }
                    aria-label={`Remover horário de água ${slot.time}`}
                    className="min-w-[44px] min-h-[44px] rounded-lg bg-[#150c0c] border border-[#3b1b18] hover:border-[#c0261c] text-[#ab9a86] hover:text-[#f87171] flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Sub-section 2: Suplementação */}
      <div className="p-4 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-[#3b1b18]/80">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <span className="p-2 rounded-lg bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/35 flex-none">
              <Pill className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <strong className="text-sm font-bold text-[#f2e8d2] block">
                Suplementação Diária
              </strong>
              <p className="text-[11px] text-[#ab9a86] tabular-nums">
                {suppSettings.enabled
                  ? `${activeSuppCount} lembrete${activeSuppCount === 1 ? '' : 's'} ativo${activeSuppCount === 1 ? '' : 's'}`
                  : 'Alertas de suplementação pausados'}{' '}
                · Creatina, Whey, Ômega-3, vitaminas ou manipulados.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={testingType === 'supp'}
              onClick={() => void handleTestPush('supp')}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5 text-[#d9ac3c]" />
              <span>{testingType === 'supp' ? 'Enviando...' : 'Testar Push'}</span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={suppSettings.enabled}
              aria-label="Ativar lembretes de suplementação"
              disabled={readOnly}
              onClick={() => void handleToggleSuppMaster()}
              className={`min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                suppSettings.enabled
                  ? 'bg-[#2a2008] border-[#d9ac3c]/60 text-[#d9ac3c]'
                  : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86] hover:border-[#d9ac3c]/50'
              }`}
            >
              <span>{suppSettings.enabled ? 'Ativado' : 'Ativar Suplementos'}</span>
              <span
                className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center ${
                  suppSettings.enabled ? 'bg-[#d9ac3c] justify-end' : 'bg-[#3b1b18] justify-start'
                }`}
              >
                <span className="w-3.5 h-3.5 rounded-full bg-[#150c0c] block shadow-sm" />
              </span>
            </button>
          </div>
        </div>

        {/* Quick add supplement presets */}
        {!readOnly && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[#ab9a86]">Adicionar rápido:</span>
              {SUPPLEMENT_QUICK_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => void handleQuickAddSupplement(preset)}
                  className="min-h-[38px] px-2.5 py-1 rounded-lg bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#f2e8d2] cursor-pointer whitespace-nowrap transition-colors"
                >
                  + {preset.name.split(' ')[0]} ({preset.dosage})
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowAddSupp((prev) => !prev)}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#211312] border border-[#d9ac3c]/50 hover:bg-[#d9ac3c] hover:text-[#17130a] text-xs font-bold text-[#d9ac3c] flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Personalizar Suplemento</span>
            </button>
          </div>
        )}

        {/* Add Custom Supplement Form */}
        {showAddSupp && !readOnly && (
          <form
            onSubmit={handleAddSupplementSlot}
            className="p-3.5 rounded-xl bg-[#120a0a] border border-[#d9ac3c]/40 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end animate-fade-in"
          >
            <div className="sm:col-span-4">
              <label className="text-[11px] font-semibold text-[#ab9a86] block mb-1">
                Suplemento
              </label>
              <input
                type="text"
                maxLength={45}
                value={newSuppName}
                onChange={(e) => setNewSuppName(e.target.value)}
                placeholder="Ex: Creatina, Vitamina D3..."
                required
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-base sm:text-xs text-[#f2e8d2] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-[11px] font-semibold text-[#ab9a86] block mb-1">
                Dose (opcional)
              </label>
              <input
                type="text"
                maxLength={25}
                value={newSuppDosage}
                onChange={(e) => setNewSuppDosage(e.target.value)}
                placeholder="Ex: 5g"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-base sm:text-xs text-[#f2e8d2] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="text-[11px] font-semibold text-[#ab9a86] block mb-1">
                Orientação (opcional)
              </label>
              <input
                type="text"
                maxLength={50}
                value={newSuppNotes}
                onChange={(e) => setNewSuppNotes(e.target.value)}
                placeholder="Ex: Após o almoço"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-base sm:text-xs text-[#f2e8d2] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3 flex items-end gap-2">
              <div className="flex-1">
                <label className="text-[11px] font-semibold text-[#ab9a86] block mb-1">
                  Horário
                </label>
                <input
                  type="time"
                  value={newSuppTime}
                  onChange={(e) => setNewSuppTime(e.target.value)}
                  required
                  className="w-full min-h-[44px] px-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-base sm:text-xs font-bold text-[#d9ac3c] tabular-nums focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold hover:brightness-110 cursor-pointer shrink-0 whitespace-nowrap"
              >
                Salvar
              </button>
            </div>
          </form>
        )}

        {/* Supplement Slots List */}
        <div className="space-y-2">
          {suppSettings.reminders.map((slot) => (
            <div
              key={slot.id}
              className={`p-2.5 rounded-xl border flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 transition-colors ${
                slot.enabled && suppSettings.enabled
                  ? 'bg-[#120a0a] border-[#3b1b18]'
                  : 'bg-[#0e0808] border-[#3b1b18]/60 opacity-75'
              }`}
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 flex-1 min-w-0">
                <input
                  type="text"
                  aria-label={`Nome do suplemento ${slot.name}`}
                  disabled={readOnly}
                  maxLength={45}
                  value={slot.name}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSuppSettings((prev) => ({
                      ...prev,
                      reminders: prev.reminders.map((r) =>
                        r.id === slot.id ? { ...r, name: val } : r
                      ),
                    }));
                  }}
                  onBlur={() => persistSupp(suppSettings)}
                  className="sm:col-span-5 min-h-[44px] px-2.5 py-1 rounded-lg bg-[#160d0d] border border-[#3b1b18] focus:border-[#d9ac3c] text-base sm:text-xs font-bold text-[#f2e8d2] focus:outline-none"
                />
                <input
                  type="text"
                  aria-label={`Dosagem de ${slot.name}`}
                  disabled={readOnly}
                  maxLength={25}
                  value={slot.dosage || ''}
                  placeholder="Dose"
                  onChange={(e) => {
                    const val = e.target.value;
                    setSuppSettings((prev) => ({
                      ...prev,
                      reminders: prev.reminders.map((r) =>
                        r.id === slot.id ? { ...r, dosage: val } : r
                      ),
                    }));
                  }}
                  onBlur={() => persistSupp(suppSettings)}
                  className="sm:col-span-3 min-h-[44px] px-2.5 py-1 rounded-lg bg-[#160d0d] border border-[#3b1b18] focus:border-[#d9ac3c] text-base sm:text-xs text-[#f2e8d2] placeholder:text-[#ab9a86]/60 focus:outline-none"
                />
                <input
                  type="text"
                  aria-label={`Observação para ${slot.name}`}
                  disabled={readOnly}
                  maxLength={50}
                  value={slot.notes || ''}
                  placeholder="Obs (ex: pós-almoço)"
                  onChange={(e) => {
                    const val = e.target.value;
                    setSuppSettings((prev) => ({
                      ...prev,
                      reminders: prev.reminders.map((r) =>
                        r.id === slot.id ? { ...r, notes: val } : r
                      ),
                    }));
                  }}
                  onBlur={() => persistSupp(suppSettings)}
                  className="sm:col-span-4 min-h-[44px] px-2.5 py-1 rounded-lg bg-[#160d0d] border border-[#3b1b18] focus:border-[#d9ac3c] text-base sm:text-xs text-[#ab9a86] placeholder:text-[#ab9a86]/50 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between lg:justify-end gap-2 shrink-0">
                <input
                  type="time"
                  aria-label={`Horário para ${slot.name}`}
                  disabled={readOnly}
                  value={slot.time}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setSuppSettings((prev) => ({
                      ...prev,
                      reminders: prev.reminders.map((r) =>
                        r.id === slot.id ? { ...r, time: nextVal } : r
                      ),
                    }));
                  }}
                  onBlur={() => {
                    if (isValidHHmm(slot.time)) {
                      persistSupp(suppSettings);
                    } else {
                      setSuppSettings(getStudentSupplementReminderSettings(student));
                    }
                  }}
                  className="min-h-[44px] px-2.5 py-1 rounded-lg bg-[#160d0d] border border-[#3b1b18] focus:border-[#d9ac3c] text-base sm:text-xs font-bold text-[#d9ac3c] tabular-nums focus:outline-none"
                />

                <button
                  type="button"
                  role="switch"
                  aria-checked={slot.enabled}
                  aria-label={`Ativar lembrete de ${slot.name}`}
                  disabled={readOnly}
                  onClick={() =>
                    persistSupp({
                      ...suppSettings,
                      enabled: !slot.enabled ? true : suppSettings.enabled,
                      reminders: suppSettings.reminders.map((r) =>
                        r.id === slot.id ? { ...r, enabled: !r.enabled } : r
                      ),
                    })
                  }
                  className={`min-h-[44px] min-w-[44px] px-2 rounded-lg border flex items-center justify-center cursor-pointer transition-colors disabled:opacity-50 ${
                    slot.enabled
                      ? 'bg-[#2a2008] border-[#d9ac3c]/60 text-[#d9ac3c]'
                      : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
                  }`}
                >
                  <span
                    className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                      slot.enabled ? 'bg-[#d9ac3c] justify-end' : 'bg-[#3b1b18] justify-start'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full bg-[#150c0c] block" />
                  </span>
                </button>

                {!readOnly && suppSettings.reminders.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      persistSupp(
                        {
                          ...suppSettings,
                          reminders: suppSettings.reminders.filter((r) => r.id !== slot.id),
                        },
                        `Lembrete "${slot.name}" removido.`
                      )
                    }
                    aria-label={`Remover ${slot.name}`}
                    className="min-w-[44px] min-h-[44px] rounded-lg bg-[#150c0c] border border-[#3b1b18] hover:border-[#c0261c] text-[#ab9a86] hover:text-[#f87171] flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Footer reset */}
      <div className="pt-2 border-t border-[#3b1b18]/70 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-[#ab9a86]">
          Horários salvos automaticamente no seu perfil e sincronizados na nuvem.
        </span>
        {!readOnly && (
          <button
            type="button"
            onClick={() => {
              persistWater({
                enabled: waterSettings.enabled,
                defaultDoseMl: 350,
                onlyIfBelowTarget: waterSettings.onlyIfBelowTarget,
                reminders: createDefaultWaterReminders(),
              });
              persistSupp(
                {
                  enabled: suppSettings.enabled,
                  reminders: createDefaultSupplementReminders(),
                },
                'Horários padrão de hidratação e suplementação restaurados.'
              );
            }}
            className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#ab9a86] hover:text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Restaurar padrão</span>
          </button>
        )}
      </div>
    </section>
  );
};
