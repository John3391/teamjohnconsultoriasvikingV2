import React, { useState, useEffect } from 'react';
import {
  Student,
  TeamStore,
  StudentNotificationPreferences,
} from '../types';
import { getStudentNotificationPreferences } from '../utils/calc';
import { updateStudentInStore } from '../utils/storage';
import { appToast } from './AppDialogHost';
import {
  Bell,
  BellOff,
  Mail,
  Smartphone,
  Dumbbell,
  Utensils,
  MessageSquare,
  Wallet,
  Check,
  ShieldCheck,
} from 'lucide-react';

interface NotificationPreferencesPanelProps {
  student: Student;
  onUpdateStore: (newStore: TeamStore) => void;
}

type CategoryKey = 'workout' | 'diet' | 'chat' | 'financial';

interface CategoryConfig {
  key: CategoryKey;
  title: string;
  description: string;
  Icon: React.FC<{ className?: string }>;
}

const NOTIFICATION_CATEGORIES: CategoryConfig[] = [
  {
    key: 'workout',
    title: 'Novos Treinos Publicados',
    description: 'Novos treinos publicados, entregas do treinador, ajustes de carga e lembretes de sessão.',
    Icon: Dumbbell,
  },
  {
    key: 'diet',
    title: 'Dieta e Prazos Alimentares',
    description: 'Novos planos alimentares publicados, prazos de vigência da dieta e avisos de revisão.',
    Icon: Utensils,
  },
  {
    key: 'chat',
    title: 'Chat e Feedback Técnico',
    description: 'Mensagens do treinador, respostas de dúvidas e análises de vídeo.',
    Icon: MessageSquare,
  },
  {
    key: 'financial',
    title: 'Financeiro e Mensalidade',
    description: 'Avisos de vencimento, recibos de pagamento e pendências em aberto.',
    Icon: Wallet,
  },
];

export const NotificationPreferencesPanel: React.FC<NotificationPreferencesPanelProps> = ({
  student,
  onUpdateStore,
}) => {
  const resolved = getStudentNotificationPreferences(student);
  const [prefs, setPrefs] = useState<StudentNotificationPreferences>(resolved);
  const [emailDraft, setEmailDraft] = useState<string>(resolved.emailAddress || '');
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      return 'unsupported';
    }
    return Notification.permission;
  });

  useEffect(() => {
    const next = getStudentNotificationPreferences(student);
    setPrefs(next);
    setEmailDraft(next.emailAddress || '');
  }, [student]);

  const dietPrefs = prefs.diet ?? { push: true, email: true };

  const activeChannelsCount =
    (prefs.workout.push ? 1 : 0) +
    (prefs.workout.email ? 1 : 0) +
    (dietPrefs.push ? 1 : 0) +
    (dietPrefs.email ? 1 : 0) +
    (prefs.chat.push ? 1 : 0) +
    (prefs.chat.email ? 1 : 0) +
    (prefs.financial.push ? 1 : 0) +
    (prefs.financial.email ? 1 : 0);

  const anyEmailEnabled =
    prefs.workout.email || dietPrefs.email || prefs.chat.email || prefs.financial.email;
  const anyPushEnabled =
    prefs.workout.push || dietPrefs.push || prefs.chat.push || prefs.financial.push;

  const persistPrefs = (
    nextPrefs: StudentNotificationPreferences,
    toastMessage?: string
  ) => {
    const cleanEmail = (nextPrefs.emailAddress ?? emailDraft).trim();
    const resolvedDiet = nextPrefs.diet ?? { push: true, email: true };
    const payload: StudentNotificationPreferences = {
      ...(student.notificationPreferences || {}),
      emailAddress: cleanEmail || undefined,
      workout: { ...nextPrefs.workout },
      diet: { ...resolvedDiet },
      chat: { ...nextPrefs.chat },
      financial: { ...nextPrefs.financial },
      updatedAt: new Date().toISOString(),
    };

    setPrefs(payload);
    const updatedStore = updateStudentInStore(
      student.id,
      (s) => {
        s.notificationPreferences = {
          ...(s.notificationPreferences || {}),
          ...payload,
          waterReminders: s.notificationPreferences?.waterReminders ?? payload.waterReminders,
          supplementReminders:
            s.notificationPreferences?.supplementReminders ?? payload.supplementReminders,
          workoutReminder: s.notificationPreferences?.workoutReminder ?? payload.workoutReminder,
        };
        if (cleanEmail) {
          s.email = cleanEmail;
        } else {
          delete s.email;
        }
      },
      { immediate: true }
    );
    if (updatedStore) onUpdateStore(updatedStore);
    if (toastMessage) {
      appToast(toastMessage, 'success');
    }
  };

  const requestPushPermissionIfNeeded = async (): Promise<boolean> => {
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
        'As notificações Push estão bloqueadas nas configurações do navegador.',
        'info'
      );
      return false;
    }
    try {
      const result = await Notification.requestPermission();
      setPushPermission(result);
      if (result === 'granted') {
        appToast('Notificações Push ativadas neste dispositivo!', 'success');
        return true;
      }
      if (result === 'denied') {
        appToast('Permissão de Push negada no navegador.', 'info');
      }
    } catch (e) {
      // Ignore permission request errors in restricted iframes
    }
    return false;
  };

  const handleToggleChannel = async (
    category: CategoryKey,
    channel: 'push' | 'email'
  ) => {
    const currentCat = prefs[category] ?? { push: true, email: true };
    const nextValue = !currentCat[channel];
    if (channel === 'push' && nextValue && pushPermission === 'default') {
      await requestPushPermissionIfNeeded();
    }
    const nextPrefs: StudentNotificationPreferences = {
      ...prefs,
      [category]: {
        ...currentCat,
        [channel]: nextValue,
      },
    };
    persistPrefs(nextPrefs);
  };

  const handleApplyPreset = async (mode: 'all' | 'push_only' | 'mute') => {
    if ((mode === 'all' || mode === 'push_only') && pushPermission === 'default') {
      await requestPushPermissionIfNeeded();
    }
    const nextPrefs: StudentNotificationPreferences = {
      ...prefs,
      workout: {
        push: mode !== 'mute',
        email: mode === 'all',
      },
      diet: {
        push: mode !== 'mute',
        email: mode === 'all',
      },
      chat: {
        push: mode !== 'mute',
        email: mode === 'all',
      },
      financial: {
        push: mode !== 'mute',
        email: mode === 'all',
      },
    };
    persistPrefs(
      nextPrefs,
      mode === 'all'
        ? 'Todas as notificações (Push e E-mail) foram ativadas.'
        : mode === 'push_only'
        ? 'Preferências atualizadas para receber apenas via Push.'
        : 'Todas as notificações foram silenciadas.'
    );
  };

  const handleSaveEmail = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = emailDraft.trim();
    if (trimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      appToast('Informe um endereço de e-mail válido.', 'error');
      return;
    }
    persistPrefs(
      {
        ...prefs,
        emailAddress: trimmed,
      },
      trimmed
        ? `E-mail de notificações salvo: ${trimmed}`
        : 'E-mail de notificações removido.'
    );
  };

  return (
    <div className="card-viking p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-[#3b1b18]">
        <div className="flex items-center gap-2.5">
          <span className="p-2 rounded-xl bg-[#d9ac3c]/15 text-[#d9ac3c] border border-[#d9ac3c]/40">
            <Bell className="w-4 h-4" />
          </span>
          <div>
            <h3 className="font-cinzel text-sm md:text-base font-bold text-[#d9ac3c]">
              Preferências de Notificação
            </h3>
            <p className="text-xs text-[#ab9a86]">
              Escolha quais avisos receber via Push ou E-mail, como novos treinos publicados, prazos de dieta, chat e financeiro.
            </p>
          </div>
        </div>
        <span
          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold tabular-nums ${
            activeChannelsCount > 0
              ? 'bg-[#d9ac3c]/15 border-[#d9ac3c]/45 text-[#d9ac3c]'
              : 'bg-[#150c0c] border-[#3b1b18] text-[#ab9a86]'
          }`}
        >
          {activeChannelsCount}/8 canais ativos
        </span>
      </div>

      {/* Browser Push Permission & Email Address Configuration */}
      <div className="grid grid-cols-1 gap-3">
        {anyPushEnabled && (
          <div className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <Smartphone className="w-4 h-4 text-[#d9ac3c] flex-none" />
              <div className="min-w-0">
                <strong className="text-[#f2e8d2] block">
                  Notificações Push no Dispositivo
                </strong>
                <span className="text-[11px] text-[#ab9a86]">
                  {pushPermission === 'granted'
                    ? 'Permissão ativa neste navegador para receber alertas instantâneos.'
                    : pushPermission === 'denied'
                    ? 'Permissão bloqueada no navegador. Libere nas configurações do site para receber Push.'
                    : pushPermission === 'unsupported'
                    ? 'Este navegador não suporta notificações Push nativas.'
                    : 'Autorize o navegador para receber alertas instantâneos de treino, chat e vencimentos.'}
                </span>
              </div>
            </div>
            {pushPermission === 'default' && (
              <button
                type="button"
                onClick={requestPushPermissionIfNeeded}
                className="px-3 py-1.5 rounded-lg bg-[#d9ac3c] text-[#17130a] font-bold text-[11px] hover:brightness-110 cursor-pointer whitespace-nowrap"
              >
                Ativar no Navegador
              </button>
            )}
            {pushPermission === 'granted' && (
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-bold text-[11px] flex items-center gap-1 whitespace-nowrap">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Ativo</span>
              </span>
            )}
          </div>
        )}

        <form
          onSubmit={handleSaveEmail}
          className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18] space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="notif-email-input"
              className="text-xs font-bold text-[#f2e8d2] flex items-center gap-1.5"
            >
              <Mail className="w-3.5 h-3.5 text-[#d9ac3c]" />
              <span>E-mail para Notificações</span>
            </label>
            {anyEmailEnabled && !emailDraft.trim() && (
              <span className="text-[10px] font-semibold text-[#e67e22]">
                Informe um e-mail para receber os alertas ativados
              </span>
            )}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="notif-email-input"
              type="email"
              value={emailDraft}
              onChange={(e) => setEmailDraft(e.target.value)}
              placeholder="seuemail@exemplo.com"
              className="flex-1 bg-[#0f0808] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-xs text-[#f2e8d2] placeholder:text-[#ab9a86]/50 focus:outline-none"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/50 hover:bg-[#d9ac3c] hover:text-[#17130a] text-[#d9ac3c] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Salvar E-mail</span>
            </button>
          </div>
        </form>
      </div>

      {/* Category Matrix: Workout, Chat, Financial x Push, Email */}
      <div className="space-y-2.5">
        <div className="hidden sm:grid grid-cols-12 px-3 text-[10px] uppercase tracking-wider font-bold text-[#ab9a86]">
          <div className="col-span-7">Categoria de Alerta</div>
          <div className="col-span-2 text-center">Push</div>
          <div className="col-span-3 text-center">E-mail</div>
        </div>

        {NOTIFICATION_CATEGORIES.map(({ key, title, description, Icon }) => {
          const catPrefs = prefs[key] ?? { push: true, email: true };
          return (
            <div
              key={key}
              className="p-3.5 rounded-xl bg-[#160d0d] border border-[#3b1b18] grid grid-cols-1 sm:grid-cols-12 gap-3 items-center"
            >
              <div className="sm:col-span-7 flex items-start gap-2.5">
                <span className="p-2 rounded-lg bg-[#211312] border border-[#3b1b18] text-[#d9ac3c] flex-none mt-0.5">
                  <Icon className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <strong className="text-xs font-bold text-[#f2e8d2] block">
                    {title}
                  </strong>
                  <p className="text-[11px] text-[#ab9a86] leading-relaxed">
                    {description}
                  </p>
                </div>
              </div>

              <div className="sm:col-span-5 grid grid-cols-2 gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#3b1b18]/60">
                {/* Push Switch */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={catPrefs.push}
                  aria-label={`${title}: notificações Push`}
                  onClick={() => handleToggleChannel(key, 'push')}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                    catPrefs.push
                      ? 'bg-[#2a2008] border-[#d9ac3c]/60 text-[#f2e8d2]'
                      : 'bg-[#110909] border-[#3b1b18] text-[#ab9a86]'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-[#d9ac3c]" />
                    <span>Push</span>
                  </span>
                  <span
                    className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center ${
                      catPrefs.push ? 'bg-[#d9ac3c] justify-end' : 'bg-[#3b1b18] justify-start'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full bg-[#150c0c] block shadow-sm" />
                  </span>
                </button>

                {/* Email Switch */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={catPrefs.email}
                  aria-label={`${title}: notificações por E-mail`}
                  onClick={() => handleToggleChannel(key, 'email')}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                    catPrefs.email
                      ? 'bg-[#2a2008] border-[#d9ac3c]/60 text-[#f2e8d2]'
                      : 'bg-[#110909] border-[#3b1b18] text-[#ab9a86]'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-[#d9ac3c]" />
                    <span>E-mail</span>
                  </span>
                  <span
                    className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center ${
                      catPrefs.email ? 'bg-[#d9ac3c] justify-end' : 'bg-[#3b1b18] justify-start'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full bg-[#150c0c] block shadow-sm" />
                  </span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Quick Presets Footer */}
      <div className="pt-2 border-t border-[#3b1b18]/70 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-[#ab9a86]">
          Alterações salvas automaticamente no seu perfil.
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleApplyPreset('all')}
            className="px-2.5 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#f2e8d2] cursor-pointer transition-colors"
          >
            Ativar tudo
          </button>
          <button
            type="button"
            onClick={() => handleApplyPreset('push_only')}
            className="px-2.5 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#d9ac3c] cursor-pointer transition-colors"
          >
            Apenas Push
          </button>
          <button
            type="button"
            onClick={() => handleApplyPreset('mute')}
            className="px-2.5 py-1.5 rounded-lg bg-[#150c0c] border border-[#3b1b18] hover:border-[#c0261c] text-[11px] font-semibold text-[#ab9a86] hover:text-[#f87171] flex items-center gap-1 cursor-pointer transition-colors"
          >
            <BellOff className="w-3 h-3" />
            <span>Silenciar tudo</span>
          </button>
        </div>
      </div>
    </div>
  );
};
