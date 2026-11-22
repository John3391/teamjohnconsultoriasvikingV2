import React, { useEffect, useMemo, useState } from 'react';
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
  getLocalDateISO,
  getStudentSupplementReminderSettings,
  getStudentWaterReminderSettings,
  isValidHHmm,
  sendBrowserPushNotification,
} from '../utils/nutrition';
import { appToast } from './AppDialogHost';
import {
  BellRing,
  Clock,
  Droplets,
  Pill,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';

interface ReminderPreferencesPanelProps {
  student: Student;
  onUpdateStore: (newStore: TeamStore) => void;
  readOnly?: boolean;
}

const WATER_DOSE_PRESETS = [250, 350, 500];

const SUPPLEMENT_QUICK_PRESETS: Array<{ name: string; dosage: string; time: string }> = [
  { name: 'Creatina Monohidratada', dosage: '5g', time: '12:45' },
  { name: 'Whey Protein', dosage: '30g', time: '16:30' },
  { name: 'Ômega-3', dosage: '2 cápsulas', time: '12:30' },
  { name: 'Multivitamínico', dosage: '1 cápsula', time: '08:00' },
  { name: 'Pré-treino', dosage: '1 scoop', time: '17:30' },
  { name: 'Magnésio / ZMA', dosage: '1 dose', time: '22:00' },
];

export const ReminderPreferencesPanel: React.FC<ReminderPreferencesPanelProps> = ({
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
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      return 'unsupported';
    }
    return Notification.permission;
  });

  // Add water slot form
  const [showAddWater, setShowAddWater] = useState(false);
  const [newWaterTime, setNewWaterTime] = useState('10:30');
  const [newWaterMl, setNewWaterMl] = useState<string>(() =>
    String(getStudentWaterReminderSettings(student).defaultDoseMl || 350)
  );

  // Add supplement slot form
  const [showAddSupp, setShowAddSupp] = useState(false);
  const [newSuppName, setNewSuppName] = useState('');
  const [newSuppDosage, setNewSuppDosage] = useState('');
  const [newSuppTime, setNewSuppTime] = useState('08:30');

  const [testingType, setTestingType] = useState<'water' | 'supp' | null>(null);

  useEffect(() => {
    const nextWater = getStudentWaterReminderSettings(student);
    setWaterSettings(nextWater);
    setSuppSettings(getStudentSupplementReminderSettings(student));
    setNewWaterMl(String(nextWater.defaultDoseMl || 350));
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

  const persistWater = (next: StudentHydrationReminderSettings, toastMsg?: string) => {
    if (readOnly) return;
    const normalized: StudentHydrationReminderSettings = {
      enabled: next.enabled,
      defaultDoseMl: Math.max(100, Math.min(1000, Math.round(Number(next.defaultDoseMl) || 350))),
      reminders: [...next.reminders]
        .map((r) => ({
          id: r.id || `water_${uid()}`,
          time: isValidHHmm(r.time) ? r.time.trim() : '10:00',
          amountMl: Math.max(100, Math.min(1000, Math.round(Number(r.amountMl) || 350))),
          enabled: r.enabled !== false,
        }))
        .sort((a, b) => a.time.localeCompare(b.time)),
      updatedAt: new Date().toISOString(),
    };

    setWaterSettings(normalized);
    const updated = updateStudentInStore(
      student.id,
      (s) => {
        const basePrefs = getStudentNotificationPreferences(s);
        s.notificationPreferences = {
          ...basePrefs,
          waterReminders: normalized,
          updatedAt: new Date().toISOString(),
        };
      },
      { immediate: true }
    );
    if (updated) onUpdateStore(updated);
    if (toastMsg) appToast(toastMsg, 'success');
  };

  const persistSupp = (next: StudentSupplementReminderSettings, toastMsg?: string) => {
    if (readOnly) return;
    const normalized: StudentSupplementReminderSettings = {
      enabled: next.enabled,
      reminders: [...next.reminders]
        .map((r) => ({
          id: r.id || `supp_${uid()}`,
          name: (r.name || 'Suplemento').trim(),
          dosage: r.dosage?.trim() || '',
          time: isValidHHmm(r.time) ? r.time.trim() : '12:00',
          enabled: r.enabled !== false,
        }))
        .sort((a, b) => a.time.localeCompare(b.time)),
      updatedAt: new Date().toISOString(),
    };

    setSuppSettings(normalized);
    const updated = updateStudentInStore(
      student.id,
      (s) => {
        const basePrefs = getStudentNotificationPreferences(s);
        s.notificationPreferences = {
          ...basePrefs,
          supplementReminders: normalized,
          updatedAt: new Date().toISOString(),
        };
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

  // Water actions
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
        : 'Lembretes de água pausados.'
    );
  };

  const handleApplyEveryTwoHoursWater = async () => {
    if (readOnly) return;
    if (pushPermission === 'default') {
      await requestPushPermission();
    }
    const dose = waterSettings.defaultDoseMl || 350;
    const times = ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00'];
    const slots: WaterReminderSlot[] = times.map((time) => ({
      id: `water_${time.replace(':', '')}`,
      time,
      amountMl: dose,
      enabled: true,
    }));
    persistWater(
      { ...waterSettings, enabled: true, reminders: slots },
      'Grade a cada 2 horas (08h–20h) configurada!'
    );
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
      100,
      Math.min(1000, Math.round(Number(newWaterMl) || waterSettings.defaultDoseMl || 350))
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

  // Supplement actions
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
    setShowAddSupp(false);
  };

  const handleQuickAddSupplement = async (preset: {
    name: string;
    dosage: string;
    time: string;
  }) => {
    if (readOnly) return;
    if (!suppSettings.enabled && pushPermission === 'default') {
      await requestPushPermission();
    }
    const slot: SupplementReminderSlot = {
      id: `supp_${uid()}`,
      name: preset.name,
      dosage: preset.dosage,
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
      const todayISO = getLocalDateISO();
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

  const waterTargetMl = Number(student.waterTargetMl || 3000);

  return (
    <div className="card-viking p-5 space-y-5">
      {/* Section Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#3b1b18]">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40 flex-none mt-0.5">
            <BellRing className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h3 className="font-cinzel text-sm md:text-base font-bold text-[#d9ac3c]">
              Preferências de Lembrete · Água &amp; Suplementação
            </h3>
            <p className="text-xs text-[#ab9a86] mt-0.5">
              Defina horários específicos para receber alertas push automáticos de hidratação e suplementos integrados às notificações do dispositivo.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {pushPermission === 'default' && !readOnly && (
            <button
              type="button"
              onClick={() => void requestPushPermission()}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#d9ac3c] text-[#17130a] text-xs font-bold hover:brightness-110 cursor-pointer whitespace-nowrap"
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

      {/* Sub-section 1: Consumo de Água */}
      <div className="p-4 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-[#3b1b18]/80">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <span className="p-2 rounded-lg bg-[#6fa8bf]/15 text-[#6fa8bf] border border-[#6fa8bf]/35 flex-none">
              <Droplets className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-sm font-bold text-[#f2e8d2]">
                  Consumo de Água
                </strong>
                <span className="text-xs text-[#ab9a86] tabular-nums">
                  {waterSettings.enabled
                    ? `${activeWaterCount} horário${activeWaterCount === 1 ? '' : 's'} · ${scheduledWaterTotalMl}ml programados (meta ${waterTargetMl}ml)`
                    : 'Pausado'}
                </span>
              </div>
              <p className="text-[11px] text-[#ab9a86]">
                Configure a dose padrão por aviso e os horários diários para manter sua meta de hidratação.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={testingType === 'water'}
              onClick={() => void handleTestPush('water')}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#6fa8bf] text-xs font-semibold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5 text-[#6fa8bf]" />
              <span>{testingType === 'water' ? 'Enviando...' : 'Testar Push'}</span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={waterSettings.enabled}
              aria-label="Ativar lembretes de consumo de água"
              disabled={readOnly}
              onClick={() => void handleToggleWaterMaster()}
              className={`min-h-[40px] flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap ${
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
                      `Dose padrão de lembrete ajustada para ${ml}ml.`
                    )
                  }
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-bold tabular-nums cursor-pointer transition-colors ${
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
                className="min-h-[36px] px-3 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#6fa8bf] text-[11px] font-bold text-[#6fa8bf] cursor-pointer whitespace-nowrap"
              >
                Grade a cada 2h (08h–20h)
              </button>
              <button
                type="button"
                onClick={() => setShowAddWater((prev) => !prev)}
                className="min-h-[36px] px-3 py-1 rounded-lg bg-[#211312] border border-[#6fa8bf]/50 hover:bg-[#6fa8bf] hover:text-[#0c1418] text-xs font-bold text-[#6fa8bf] flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Novo Horário</span>
              </button>
            </div>
          </div>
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
                className="min-h-[40px] px-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] focus:border-[#6fa8bf] text-xs font-bold text-[#6fa8bf] tabular-nums focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-[#ab9a86] block mb-1">
                Quantidade (ml)
              </label>
              <input
                type="number"
                min={100}
                max={1000}
                step={50}
                value={newWaterMl}
                onChange={(e) => setNewWaterMl(e.target.value)}
                required
                className="w-28 min-h-[40px] px-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] focus:border-[#6fa8bf] text-xs font-bold text-[#f2e8d2] tabular-nums focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#6fa8bf] text-[#0c1418] text-xs font-bold hover:brightness-110 cursor-pointer"
            >
              Adicionar
            </button>
            <button
              type="button"
              onClick={() => setShowAddWater(false)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] text-xs text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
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
                    if (isValidHHmm(e.target.value)) {
                      persistWater({
                        ...waterSettings,
                        reminders: waterSettings.reminders.map((r) =>
                          r.id === slot.id ? { ...r, time: e.target.value } : r
                        ),
                      });
                    }
                  }}
                  className="min-h-[38px] px-2.5 py-1 rounded-lg bg-[#160d0d] border border-[#3b1b18] focus:border-[#6fa8bf] text-xs font-bold text-[#6fa8bf] tabular-nums focus:outline-none"
                />
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={100}
                    max={1000}
                    step={50}
                    aria-label={`Volume em ml para ${slot.time}`}
                    disabled={readOnly}
                    value={slot.amountMl}
                    onChange={(e) => {
                      const val = Math.max(100, Math.min(1000, Number(e.target.value) || 250));
                      persistWater({
                        ...waterSettings,
                        reminders: waterSettings.reminders.map((r) =>
                          r.id === slot.id ? { ...r, amountMl: val } : r
                        ),
                      });
                    }}
                    className="w-20 min-h-[38px] px-2 py-1 rounded-lg bg-[#160d0d] border border-[#3b1b18] focus:border-[#6fa8bf] text-xs font-semibold text-[#f2e8d2] tabular-nums focus:outline-none"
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
                  className={`min-h-[38px] px-2 rounded-lg border flex items-center cursor-pointer transition-colors disabled:opacity-50 ${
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
                    className="min-w-[38px] min-h-[38px] rounded-lg bg-[#150c0c] border border-[#3b1b18] hover:border-[#c0261c] text-[#ab9a86] hover:text-[#f87171] flex items-center justify-center cursor-pointer"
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
      <div className="p-4 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-[#3b1b18]/80">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <span className="p-2 rounded-lg bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/35 flex-none">
              <Pill className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-sm font-bold text-[#f2e8d2]">
                  Suplementação Diária
                </strong>
                <span className="text-xs text-[#ab9a86] tabular-nums">
                  {suppSettings.enabled
                    ? `${activeSuppCount} lembrete${activeSuppCount === 1 ? '' : 's'} ativo${activeSuppCount === 1 ? '' : 's'}`
                    : 'Pausado'}
                </span>
              </div>
              <p className="text-[11px] text-[#ab9a86]">
                Programe horários para Creatina, Whey, Ômega-3, vitaminas ou qualquer suplemento prescrito.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={testingType === 'supp'}
              onClick={() => void handleTestPush('supp')}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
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
              className={`min-h-[40px] flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap ${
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
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#150c0c] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#f2e8d2] cursor-pointer whitespace-nowrap transition-colors"
                >
                  + {preset.name.split(' ')[0]} ({preset.dosage})
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowAddSupp((prev) => !prev)}
              className="min-h-[36px] px-3 py-1 rounded-lg bg-[#211312] border border-[#d9ac3c]/50 hover:bg-[#d9ac3c] hover:text-[#17130a] text-xs font-bold text-[#d9ac3c] flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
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
            className="p-3 rounded-xl bg-[#120a0a] border border-[#d9ac3c]/40 grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end animate-fade-in"
          >
            <div className="sm:col-span-2">
              <label className="text-[11px] font-semibold text-[#ab9a86] block mb-1">
                Suplemento
              </label>
              <input
                type="text"
                maxLength={45}
                value={newSuppName}
                onChange={(e) => setNewSuppName(e.target.value)}
                placeholder="Ex: Creatina, Vitamina D3, Whey..."
                required
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs text-[#f2e8d2] focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-[#ab9a86] block mb-1">
                Dose (opcional)
              </label>
              <input
                type="text"
                maxLength={25}
                value={newSuppDosage}
                onChange={(e) => setNewSuppDosage(e.target.value)}
                placeholder="Ex: 5g, 1 scoop"
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs text-[#f2e8d2] focus:outline-none"
              />
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="text-[11px] font-semibold text-[#ab9a86] block mb-1">
                  Horário
                </label>
                <input
                  type="time"
                  value={newSuppTime}
                  onChange={(e) => setNewSuppTime(e.target.value)}
                  required
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#150c0c] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] tabular-nums focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold hover:brightness-110 cursor-pointer shrink-0"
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
              className={`p-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
                slot.enabled && suppSettings.enabled
                  ? 'bg-[#120a0a] border-[#3b1b18]'
                  : 'bg-[#0e0808] border-[#3b1b18]/60 opacity-75'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                <input
                  type="text"
                  aria-label={`Nome do suplemento ${slot.name}`}
                  disabled={readOnly}
                  maxLength={45}
                  value={slot.name}
                  onChange={(e) =>
                    persistSupp({
                      ...suppSettings,
                      reminders: suppSettings.reminders.map((r) =>
                        r.id === slot.id ? { ...r, name: e.target.value } : r
                      ),
                    })
                  }
                  className="flex-1 min-w-[140px] min-h-[38px] px-2.5 py-1 rounded-lg bg-[#160d0d] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs font-bold text-[#f2e8d2] focus:outline-none"
                />
                <input
                  type="text"
                  aria-label={`Dosagem de ${slot.name}`}
                  disabled={readOnly}
                  maxLength={25}
                  value={slot.dosage}
                  placeholder="Dose"
                  onChange={(e) =>
                    persistSupp({
                      ...suppSettings,
                      reminders: suppSettings.reminders.map((r) =>
                        r.id === slot.id ? { ...r, dosage: e.target.value } : r
                      ),
                    })
                  }
                  className="w-28 min-h-[38px] px-2.5 py-1 rounded-lg bg-[#160d0d] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs text-[#ab9a86] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                <input
                  type="time"
                  aria-label={`Horário para ${slot.name}`}
                  disabled={readOnly}
                  value={slot.time}
                  onChange={(e) => {
                    if (isValidHHmm(e.target.value)) {
                      persistSupp({
                        ...suppSettings,
                        reminders: suppSettings.reminders.map((r) =>
                          r.id === slot.id ? { ...r, time: e.target.value } : r
                        ),
                      });
                    }
                  }}
                  className="min-h-[38px] px-2.5 py-1 rounded-lg bg-[#160d0d] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] tabular-nums focus:outline-none"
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
                  className={`min-h-[38px] px-2 rounded-lg border flex items-center cursor-pointer transition-colors disabled:opacity-50 ${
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
                    className="min-w-[38px] min-h-[38px] rounded-lg bg-[#150c0c] border border-[#3b1b18] hover:border-[#c0261c] text-[#ab9a86] hover:text-[#f87171] flex items-center justify-center cursor-pointer"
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
      {!readOnly && (
        <div className="pt-2 border-t border-[#3b1b18]/70 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-[#ab9a86]">
            Disparos automáticos via Push respeitam a permissão deste navegador e os horários programados acima.
          </span>
          <button
            type="button"
            onClick={() => {
              persistWater({
                enabled: waterSettings.enabled,
                defaultDoseMl: 350,
                reminders: createDefaultWaterReminders(),
              });
              persistSupp(
                {
                  enabled: suppSettings.enabled,
                  reminders: createDefaultSupplementReminders(),
                },
                'Horários padrão de água e suplementação restaurados.'
              );
            }}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#ab9a86] hover:text-[#f2e8d2] flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Restaurar padrão</span>
          </button>
        </div>
      )}
    </div>
  );
};
