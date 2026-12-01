import { Student, StudentWorkoutReminderSettings } from '../types';
import { getLocalDateISO } from './nutrition';

export interface WeekdayOption {
  id: number;
  short: string;
  label: string;
}

export const WORKOUT_WEEKDAY_OPTIONS: WeekdayOption[] = [
  { id: 0, short: 'Dom', label: 'Domingo' },
  { id: 1, short: 'Seg', label: 'Segunda-feira' },
  { id: 2, short: 'Ter', label: 'Terça-feira' },
  { id: 3, short: 'Qua', label: 'Quarta-feira' },
  { id: 4, short: 'Qui', label: 'Quinta-feira' },
  { id: 5, short: 'Sex', label: 'Sexta-feira' },
  { id: 6, short: 'Sáb', label: 'Sábado' },
];

export const ALL_WORKOUT_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];
export const WORKOUT_TIME_PRESETS = ['06:00', '07:30', '12:00', '17:30', '18:30', '20:00'];

export const isValidReminderHHmm = (value: string): boolean => {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test((value || '').trim());
};

export const normalizeWorkoutReminderDays = (days?: number[]): number[] => {
  if (!Array.isArray(days)) return [...ALL_WORKOUT_WEEKDAYS];
  const unique = Array.from(
    new Set(
      days
        .map((d) => Number(d))
        .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    )
  ).sort((a, b) => a - b);
  return unique.length > 0 ? unique : [...ALL_WORKOUT_WEEKDAYS];
};

export const getStudentWorkoutReminderSettings = (
  student: Student
): StudentWorkoutReminderSettings => {
  const saved = student.notificationPreferences?.workoutReminder;
  const rawTime = (saved?.time || '').trim();
  return {
    enabled: Boolean(saved?.enabled),
    time: isValidReminderHHmm(rawTime) ? rawTime : '18:00',
    daysOfWeek: normalizeWorkoutReminderDays(saved?.daysOfWeek),
    onlyIfNotTrainedToday: saved?.onlyIfNotTrainedToday !== false,
    customMessage: typeof saved?.customMessage === 'string' ? saved.customMessage : '',
    updatedAt: saved?.updatedAt,
  };
};

export const hasStudentTrainedOnDate = (
  student: Student,
  dateISO: string = getLocalDateISO()
): boolean => {
  if (student.lastWorkoutDate === dateISO) return true;
  if (Array.isArray(student.activityDates) && student.activityDates.includes(dateISO)) {
    return true;
  }
  return (student.logs || []).some(
    (entry) =>
      entry.d === dateISO &&
      entry.kind !== 'diario' &&
      entry.l !== 'Diário de Bordo' &&
      Number(entry.k) > 0
  );
};

export interface NextWorkoutReminderInfo {
  dayOffset: number;
  dayLabel: string;
  time: string;
  diffMin: number;
}

export const getNextWorkoutReminderInfo = (
  settings: StudentWorkoutReminderSettings,
  alreadyTrainedToday: boolean,
  now: Date = new Date()
): NextWorkoutReminderInfo | null => {
  if (!settings.enabled || !isValidReminderHHmm(settings.time)) return null;
  const activeDays = normalizeWorkoutReminderDays(settings.daysOfWeek);
  const [hh, mm] = settings.time.split(':').map(Number);
  const targetMinutes = hh * 60 + mm;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  for (let offset = 0; offset <= 7; offset++) {
    const candidateDate = new Date(now);
    candidateDate.setDate(now.getDate() + offset);
    const weekday = candidateDate.getDay();
    if (!activeDays.includes(weekday)) continue;

    if (offset === 0) {
      if (settings.onlyIfNotTrainedToday !== false && alreadyTrainedToday) {
        continue;
      }
      if (targetMinutes < nowMinutes) {
        continue;
      }
      return {
        dayOffset: 0,
        dayLabel: 'hoje',
        time: settings.time,
        diffMin: targetMinutes - nowMinutes,
      };
    }

    const diffMin = offset * 24 * 60 - nowMinutes + targetMinutes;
    const dayMeta = WORKOUT_WEEKDAY_OPTIONS.find((d) => d.id === weekday);
    return {
      dayOffset: offset,
      dayLabel: offset === 1 ? 'amanhã' : dayMeta?.label || 'próximo dia',
      time: settings.time,
      diffMin,
    };
  }

  return null;
};

export const formatReminderCountdown = (mins: number): string => {
  if (mins <= 0) return 'agora';
  const days = Math.floor(mins / (24 * 60));
  const remAfterDays = mins % (24 * 60);
  const h = Math.floor(remAfterDays / 60);
  const m = remAfterDays % 60;
  if (days > 0) {
    return h > 0 ? `em ${days}d ${h}h` : `em ${days}d`;
  }
  if (h > 0 && m > 0) return `em ${h}h ${m}min`;
  if (h > 0) return `em ${h}h`;
  return `em ${m}min`;
};

export const buildWorkoutReminderNotificationPayload = (
  student: Student,
  settings: StudentWorkoutReminderSettings,
  dateISO: string = getLocalDateISO()
): { title: string; body: string; tag: string } => {
  const firstName = (student.name || 'Atleta').trim().split(/\s+/)[0];
  const publishedWeeks = (student.weeks || []).filter((w) => w.pub);
  const latestWeek = publishedWeeks[publishedWeeks.length - 1];
  const weekContext = latestWeek
    ? ` (${latestWeek.cy ? `${latestWeek.cy} · ` : ''}${latestWeek.ph})`
    : '';
  const customMsg = settings.customMessage?.trim();

  const title = `Hora de Treinar! (${settings.time})`;
  const body = customMsg
    ? `${firstName}: ${customMsg}${weekContext}`
    : `${firstName}, seu lembrete diário das ${settings.time} disparou! Prepare-se para iniciar o treino de hoje${weekContext}.`;

  return {
    title,
    body,
    tag: `workout-daily-reminder-${student.id}-${dateISO}-${settings.time}`,
  };
};
