import React, { useState, useRef, useEffect } from 'react';
import {
  Menu,
  ChevronLeft,
  ChevronRight,
  Eye,
  Sword,
  LogOut,
  Bell,
  Check,
  X,
  UserPlus,
  Calculator,
  RefreshCw,
  Utensils,
  SlidersHorizontal,
  Send,
  CloudCheck,
  Clock,
  BellRing,
  Sparkles,
} from 'lucide-react';
import {
  UserSession,
  PendingStudent,
  WorkoutCompletionNotification,
  WorkoutDeliveryNotice,
} from '../types';
import { SyncStatusPhase } from '../utils/storage';
import { StoreSyncFootprint } from '../utils/firebaseQuota';
import { appConfirm } from './AppDialogHost';
import { PWAInstallButton } from './PWAInstallButton';
import { FirebaseQuotaWidget } from './FirebaseQuotaWidget';

interface HeaderProps {
  title: string;
  session: UserSession | null;
  readOnlyMode: boolean;
  canNavigateBack: boolean;
  canNavigateForward: boolean;
  pendingStudents: PendingStudent[];
  workoutNotifications?: WorkoutCompletionNotification[];
  deliveryNotifications?: WorkoutDeliveryNotice[];
  studentDeliveryNotifications?: WorkoutDeliveryNotice[];
  studentOverdueMessage?: string;
  isSyncing?: boolean;
  hasPendingSync?: boolean;
  pendingSyncCount?: number;
  lastSyncedAt?: string | null;
  syncPhase?: SyncStatusPhase;
  syncConnectionSource?: 'firestore' | 'server-fallback' | 'local';
  syncPrimaryBackend?: string;
  quotaFootprint?: StoreSyncFootprint;
  updateAvailable?: boolean;
  applyingUpdate?: boolean;
  onToggleSidebar: () => void;
  onNavigateBack: () => void;
  onNavigateForward: () => void;
  onToggleReadOnly: () => void;
  onLogout: () => void;
  onOpen1RMCalculator: () => void;
  onOpenMacroDiet?: () => void;
  onOpenCoachDiet?: () => void;
  onRefreshSync?: () => void;
  onOpenSyncDiagnostics?: () => void;
  onApplyAppUpdate?: () => void;
  onAcceptPending: (id: string) => void;
  onRejectPending: (id: string) => void;
  onMarkWorkoutNotificationRead?: (studentId: string, notifId: string) => void;
  onMarkDeliveryNotificationRead?: (studentId: string, noticeId: string) => void;
  onMarkAllNotificationsRead?: () => void;
  onOpenStudentWorkout?: (studentId: string, weekIndex: number, tab: string) => void;
  onGoToPanel: () => void;
}

const formatShortDateTime = (iso?: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const Header: React.FC<HeaderProps> = ({
  title,
  session,
  readOnlyMode,
  canNavigateBack,
  canNavigateForward,
  pendingStudents,
  workoutNotifications = [],
  deliveryNotifications = [],
  studentDeliveryNotifications = [],
  studentOverdueMessage,
  isSyncing = false,
  hasPendingSync = false,
  pendingSyncCount = 0,
  lastSyncedAt = null,
  syncPhase = 'synced',
  syncConnectionSource = 'firestore',
  syncPrimaryBackend,
  quotaFootprint,
  updateAvailable = false,
  applyingUpdate = false,
  onToggleSidebar,
  onNavigateBack,
  onNavigateForward,
  onToggleReadOnly,
  onLogout,
  onOpen1RMCalculator,
  onOpenMacroDiet,
  onOpenCoachDiet,
  onRefreshSync,
  onOpenSyncDiagnostics,
  onApplyAppUpdate,
  onAcceptPending,
  onRejectPending,
  onMarkWorkoutNotificationRead,
  onMarkDeliveryNotificationRead,
  onMarkAllNotificationsRead,
  onOpenStudentWorkout,
  onGoToPanel,
}) => {
  const isStudent = session?.r === 'a';
  const [showNotifications, setShowNotifications] = useState(false);
  const [showToolsMenu, setShowToolsMenu] = useState(false);
  const [showQuotaPopover, setShowQuotaPopover] = useState(false);
  const [browserNotifPerm, setBrowserNotifPerm] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof Notification === 'undefined') return 'unsupported';
    return Notification.permission;
  });
  const popoverRef = useRef<HTMLDivElement>(null);
  const toolsPopoverRef = useRef<HTMLDivElement>(null);

  const handleRequestCoachBrowserNotifs = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const result = await Notification.requestPermission();
      setBrowserNotifPerm(result);
    } catch {
      // Ignore permission errors in restricted environments
    }
  };

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
      }
      if (toolsPopoverRef.current && !toolsPopoverRef.current.contains(e.target as Node)) {
        setShowToolsMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const pendingCount = pendingStudents.length;
  const unreadWorkoutCount = workoutNotifications.length;
  const unreadDeliveryCount = deliveryNotifications.filter((n) => !n.readByCoach).length;
  const unreadStudentDeliveryCount = studentDeliveryNotifications.filter((n) => !n.readByStudent).length;
  const totalBellCount = isStudent
    ? unreadStudentDeliveryCount + (studentOverdueMessage ? 1 : 0)
    : pendingCount + unreadWorkoutCount + unreadDeliveryCount;

  const hasClearableNotifications = isStudent
    ? unreadStudentDeliveryCount > 0
    : unreadWorkoutCount + unreadDeliveryCount > 0;

  // Auto-clear unread notifications after viewing so the badge zeroes out without extra reads
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (showNotifications) {
      wasOpenRef.current = true;
      if (!hasClearableNotifications || !onMarkAllNotificationsRead) return;
      const timer = window.setTimeout(() => {
        onMarkAllNotificationsRead();
      }, 800);
      return () => window.clearTimeout(timer);
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      if (hasClearableNotifications && onMarkAllNotificationsRead) {
        onMarkAllNotificationsRead();
      }
    }
  }, [showNotifications, hasClearableNotifications, onMarkAllNotificationsRead]);

  const handleConfirmLogout = async () => {
    setShowToolsMenu(false);
    if (
      await appConfirm('Deseja sair do aplicativo?', {
        title: 'Sair da Conta',
        confirmLabel: 'Sair',
        danger: true,
      })
    ) {
      onLogout();
    }
  };

  return (
    <header className="sticky top-0 z-20 flex items-center gap-2 md:gap-2.5 px-3 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] md:px-6 md:py-3 bg-[#0a0505]/95 backdrop-blur-md border-b border-[#3b1b18]">
      <button
        type="button"
        onClick={onToggleSidebar}
        className="flex items-center justify-center w-10 h-10 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] transition-colors shrink-0 cursor-pointer"
        title="Abrir / Fechar menu"
        aria-label="Abrir ou fechar menu"
      >
        <Menu className="w-5 h-5 text-[#d9ac3c]" />
      </button>

      <div className="hidden sm:flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onNavigateBack}
          disabled={!canNavigateBack}
          className="flex items-center justify-center w-10 h-10 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] disabled:opacity-30 disabled:cursor-not-allowed hover:enabled:border-[#d9ac3c] transition-colors cursor-pointer"
          title="Voltar"
          aria-label="Voltar página"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onNavigateForward}
          disabled={!canNavigateForward}
          className="flex items-center justify-center w-10 h-10 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] disabled:opacity-30 disabled:cursor-not-allowed hover:enabled:border-[#d9ac3c] transition-colors cursor-pointer"
          title="Avançar"
          aria-label="Avançar página"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      <h1 className="flex-1 min-w-[72px] font-cinzel text-sm sm:text-base md:text-xl font-bold text-[#d9ac3c] truncate ml-0.5">
        {title}
      </h1>

      {/* Firebase Daily Quota Status & Smart Alerts (Coach only) */}
      {!isStudent && quotaFootprint && (
        <FirebaseQuotaWidget
          open={showQuotaPopover}
          onOpenChange={(nextOpen) => {
            if (nextOpen) {
              setShowNotifications(false);
              setShowToolsMenu(false);
            }
            setShowQuotaPopover(nextOpen);
          }}
          footprint={quotaFootprint}
          connectionSource={syncConnectionSource}
          primaryBackend={syncPrimaryBackend}
          isSyncing={isSyncing}
          pendingSyncCount={pendingSyncCount}
          lastSyncedAt={lastSyncedAt}
          onRefreshSync={onRefreshSync}
          onOpenDiagnostics={onOpenSyncDiagnostics}
        />
      )}

      {/* Notification Bell Dropdown (For both Coach & Student) */}
      <div className="sm:relative shrink-0" ref={popoverRef}>
        <button
          type="button"
          onClick={() => {
            setShowToolsMenu(false);
            setShowQuotaPopover(false);
            setShowNotifications(!showNotifications);
          }}
          className={`relative flex items-center justify-center w-10 h-10 rounded-xl bg-[#211312] border transition-all cursor-pointer ${
            totalBellCount > 0
              ? 'border-[#c0261c] text-[#d9ac3c]'
              : 'border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#d9ac3c]'
          }`}
          title="Notificações"
          aria-label="Notificações"
        >
          <Bell className={`w-5 h-5 ${totalBellCount > 0 ? 'text-[#d9ac3c]' : ''}`} />
          {totalBellCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#c0261c] text-white font-bold text-[10px] flex items-center justify-center border border-[#d9ac3c] shadow-md">
              {totalBellCount > 99 ? '99+' : totalBellCount}
            </span>
          )}
        </button>

        {/* Dropdown Popover */}
        {showNotifications && (
          <div className="absolute left-3 right-3 mx-auto top-full mt-2 max-w-sm sm:left-auto sm:right-0 sm:w-88 max-h-[calc(100dvh-5.25rem)] overflow-y-auto no-scrollbar bg-[#150c0c] border border-[#d9ac3c] rounded-2xl shadow-2xl p-4 z-50 space-y-3 animate-fade-in">
            <div className="flex items-center justify-between pb-2 border-b border-[#3b1b18]">
              <h3 className="font-cinzel text-sm font-bold text-[#d9ac3c] flex items-center gap-2">
                {isStudent ? (
                  <Bell className="w-4 h-4 text-[#d9ac3c]" />
                ) : (
                  <UserPlus className="w-4 h-4 text-[#d9ac3c]" />
                )}
                <span>Notificações</span>
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-[#c0261c] text-white font-bold text-xs">
                {totalBellCount}
              </span>
            </div>

            {isStudent ? (
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1 no-scrollbar">
                {studentOverdueMessage && (
                  <div className="p-2.5 rounded-xl bg-[#2a1210] border border-[#c0261c] space-y-1">
                    <span className="text-[11px] font-bold text-[#f87171] block">
                      Aviso Financeiro
                    </span>
                    <p className="text-xs text-[#f2e8d2]">{studentOverdueMessage}</p>
                  </div>
                )}

                {studentDeliveryNotifications.length > 0 ? (
                  <div className="space-y-2">
                    <span className="text-[11px] uppercase tracking-wider font-bold text-[#d9ac3c] block">
                      Treinos Entregues ({studentDeliveryNotifications.length})
                    </span>
                    {studentDeliveryNotifications.slice(0, 6).map((dn) => (
                      <div
                        key={dn.id}
                        className={`p-2.5 rounded-xl border space-y-1.5 ${
                          dn.readByStudent
                            ? 'bg-[#19100f] border-[#3b1b18]/80 opacity-80'
                            : 'bg-[#211312] border-[#d9ac3c]/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <strong className="text-xs text-[#f2e8d2] font-bold block">
                              {dn.readByStudent ? 'Treino Entregue' : 'Novo Treino Entregue!'}
                            </strong>
                            <span className="text-[11px] text-[#d9ac3c] block">
                              {dn.summary}
                            </span>
                            <span className="text-[10px] text-[#ab9a86] block">
                              Enviado em {formatShortDateTime(dn.deliveredAt)}
                            </span>
                          </div>
                          {!dn.readByStudent && (
                            <span className="px-1.5 py-0.5 rounded bg-[#d9ac3c] text-black text-[9px] font-black uppercase shrink-0">
                              Novo
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setShowNotifications(false);
                              onMarkDeliveryNotificationRead?.(dn.studentId, dn.id);
                              onOpenStudentWorkout?.(
                                dn.studentId,
                                dn.weekIndices?.[0] ?? 0,
                                'A'
                              );
                            }}
                            className="flex-1 min-h-[36px] py-1 rounded-lg bg-[#d9ac3c] text-black font-bold text-xs cursor-pointer"
                          >
                            Abrir Treino
                          </button>
                          {!dn.readByStudent && (
                            <button
                              type="button"
                              onClick={() =>
                                onMarkDeliveryNotificationRead?.(dn.studentId, dn.id)
                              }
                              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] text-xs cursor-pointer"
                              title="Marcar como lida"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : !studentOverdueMessage ? (
                  <div className="py-5 text-center text-xs text-[#ab9a86] italic">
                    Nenhuma notificação nova no momento.
                  </div>
                ) : null}

                {onRefreshSync && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowNotifications(false);
                      onRefreshSync();
                    }}
                    disabled={isSyncing}
                    className="w-full min-h-[40px] py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#d9ac3c] hover:border-[#d9ac3c] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                    <span>{isSyncing ? 'Atualizando...' : 'Atualizar Treinos Agora'}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3 max-h-[68vh] overflow-y-auto pr-1 no-scrollbar">
                {browserNotifPerm === 'default' && (
                  <button
                    type="button"
                    onClick={() => void handleRequestCoachBrowserNotifs()}
                    className="w-full min-h-[38px] px-3 py-2 rounded-xl bg-[#211510] border border-[#d9ac3c]/60 hover:border-[#d9ac3c] text-[#d9ac3c] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <BellRing className="w-3.5 h-3.5 shrink-0" />
                    <span>Ativar alertas de aluno novo no navegador</span>
                  </button>
                )}

                {pendingCount > 0 && (
                  <div className="space-y-2">
                    <span className="text-[11px] uppercase tracking-wider font-bold text-[#d9ac3c] flex items-center gap-1.5">
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Novos Alunos · Cadastro ({pendingCount})</span>
                    </span>
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1 no-scrollbar">
                      {pendingStudents.map((p) => (
                        <div
                          key={p.id}
                          className="p-3 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 space-y-2"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full border border-[#d9ac3c] bg-[#150c0c] overflow-hidden flex items-center justify-center font-cinzel text-sm font-bold text-[#d9ac3c] flex-none">
                              {p.photo ? (
                                <img src={p.photo} alt={p.name} className="w-full h-full object-cover" />
                              ) : (
                                p.name[0] || '?'
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <strong className="text-xs text-[#f2e8d2] font-bold block truncate">
                                {p.name}
                              </strong>
                              <span className="text-[10px] text-[#ab9a86] block truncate">
                                {p.mod} · @{p.user}
                              </span>
                              {p.createdAt && (
                                <span className="text-[10px] text-[#d9ac3c]/80 block">
                                  Solicitado em {formatShortDateTime(p.createdAt)}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex gap-2 pt-1.5 border-t border-[#3b1b18]/60">
                            <button
                              type="button"
                              onClick={() => onRejectPending(p.id)}
                              className="px-3 min-h-[38px] py-1.5 rounded-lg bg-[#211312] border border-[#c0261c]/70 text-[#f87171] font-bold text-xs flex items-center justify-center gap-1 hover:bg-[#c0261c] hover:text-white cursor-pointer transition-colors"
                            >
                              <X className="w-3.5 h-3.5" /> Recusar
                            </button>
                            <button
                              type="button"
                              onClick={() => onAcceptPending(p.id)}
                              className="flex-1 min-h-[38px] py-1.5 rounded-lg bg-[#d9ac3c] text-black font-bold text-xs flex items-center justify-center gap-1 hover:brightness-110 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" /> Aceitar
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {unreadWorkoutCount > 0 && (
                  <div className="space-y-2 max-h-44 overflow-y-auto pr-1 no-scrollbar">
                    <span className="text-[11px] uppercase tracking-wider font-bold text-[#d9ac3c] block">
                      Treinos Finalizados ({unreadWorkoutCount})
                    </span>
                    {workoutNotifications.slice(0, 5).map((wn) => (
                      <div
                        key={wn.id}
                        className="p-2.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/40 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <strong className="text-xs text-[#f2e8d2] font-bold block truncate">
                              {wn.studentName} · Treino {wn.tab}
                            </strong>
                            <span className="text-[11px] text-[#ab9a86] block">
                              Semana {wn.weekIndex + 1} concluída
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setShowNotifications(false);
                              onMarkWorkoutNotificationRead?.(wn.studentId, wn.id);
                              onOpenStudentWorkout?.(wn.studentId, wn.weekIndex, wn.tab);
                            }}
                            className="flex-1 min-h-[36px] py-1 rounded-lg bg-[#d9ac3c] text-black font-bold text-xs cursor-pointer"
                          >
                            Abrir Treino
                          </button>
                          <button
                            type="button"
                            onClick={() => onMarkWorkoutNotificationRead?.(wn.studentId, wn.id)}
                            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] text-xs cursor-pointer"
                            title="Marcar como lida"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {deliveryNotifications.length > 0 && (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1 no-scrollbar">
                    <span className="text-[11px] uppercase tracking-wider font-bold text-emerald-400 flex items-center gap-1.5">
                      <Send className="w-3 h-3" />
                      <span>Avisos de Entrega de Treino ({unreadDeliveryCount})</span>
                    </span>
                    {deliveryNotifications.slice(0, 6).map((dn) => {
                      const statusLabel = dn.studentSeenAt
                        ? `Visualizado ${formatShortDateTime(dn.studentSeenAt)}`
                        : dn.studentReceivedAt
                        ? `Recebido pelo aluno ${formatShortDateTime(dn.studentReceivedAt)}`
                        : dn.cloudConfirmedAt
                        ? 'Salvo e entregue na nuvem'
                        : 'Aguardando envio para a nuvem';
                      const statusTone = dn.studentSeenAt
                        ? 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10'
                        : dn.studentReceivedAt
                        ? 'text-sky-300 border-sky-500/40 bg-sky-500/10'
                        : dn.cloudConfirmedAt
                        ? 'text-[#d9ac3c] border-[#d9ac3c]/40 bg-[#d9ac3c]/10'
                        : 'text-amber-300 border-amber-500/40 bg-amber-500/10';
                      return (
                        <div
                          key={dn.id}
                          className={`p-2.5 rounded-xl border space-y-1.5 ${
                            dn.readByCoach
                              ? 'bg-[#1a100f] border-[#3b1b18]/70 opacity-80'
                              : 'bg-[#211312] border-emerald-500/45'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <strong className="text-xs text-[#f2e8d2] font-bold block truncate">
                                {dn.studentName}
                              </strong>
                              <span className="text-[11px] text-[#ab9a86] block truncate">
                                {dn.summary}
                              </span>
                            </div>
                            <span className="text-[10px] text-[#ab9a86] shrink-0">
                              {formatShortDateTime(dn.deliveredAt)}
                            </span>
                          </div>
                          <div
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${statusTone}`}
                          >
                            {dn.cloudConfirmedAt ? (
                              <CloudCheck className="w-3 h-3 shrink-0" />
                            ) : (
                              <Clock className="w-3 h-3 shrink-0" />
                            )}
                            <span>{statusLabel}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setShowNotifications(false);
                                onMarkDeliveryNotificationRead?.(dn.studentId, dn.id);
                                onOpenStudentWorkout?.(
                                  dn.studentId,
                                  dn.weekIndices?.[0] ?? 0,
                                  'A'
                                );
                              }}
                              className="flex-1 min-h-[34px] py-1 rounded-lg bg-[#d9ac3c] text-black font-bold text-xs cursor-pointer"
                            >
                              Abrir Treino
                            </button>
                            {!dn.readByCoach && (
                              <button
                                type="button"
                                onClick={() =>
                                  onMarkDeliveryNotificationRead?.(dn.studentId, dn.id)
                                }
                                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#150c0c] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] text-xs cursor-pointer"
                                title="Marcar aviso como lido"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {pendingCount === 0 && unreadWorkoutCount === 0 && deliveryNotifications.length === 0 && (
                  <div className="py-6 text-center text-xs text-[#ab9a86] italic">
                    Nenhuma notificação pendente no momento.
                  </div>
                )}

                {totalBellCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowNotifications(false);
                      onGoToPanel();
                    }}
                    className="w-full min-h-[40px] py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#d9ac3c] hover:border-[#d9ac3c] text-xs font-bold transition-colors cursor-pointer"
                  >
                    Ver no Painel do Treinador →
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Mobile / Tablet 1-Tap Cloud Sync Quick Button (< xl) */}
      {onRefreshSync && (
        <button
          type="button"
          onClick={onRefreshSync}
          disabled={isSyncing}
          className={`xl:hidden relative flex items-center justify-center gap-1.5 px-2.5 min-h-[40px] rounded-xl bg-[#211312] border transition-colors text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-60 ${
            syncPhase === 'offline' || syncPhase === 'quota'
              ? 'border-amber-500/80 text-amber-200'
              : hasPendingSync
              ? 'border-amber-400/70 text-[#f2e8d2]'
              : 'border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c]'
          }`}
          title={
            syncPhase === 'offline'
              ? `Conexão instável — toque para reconectar e salvar/sincronizar${lastSyncedAt ? ` (Última sinc.: ${formatShortDateTime(lastSyncedAt)})` : ''}`
              : hasPendingSync
              ? `${pendingSyncCount || 1} alteração(ões) aguardando envio — toque para sincronizar`
              : `Sincronizar dados com a nuvem${lastSyncedAt ? ` · Última sinc.: ${formatShortDateTime(lastSyncedAt)}` : ''}`
          }
          aria-label="Sincronizar dados com a nuvem"
        >
          <RefreshCw className={`w-4 h-4 text-[#d9ac3c] ${isSyncing ? 'animate-spin' : ''}`} />
          {(hasPendingSync || syncPhase === 'offline') && !isSyncing ? (
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
          ) : syncPhase === 'synced' && !isSyncing ? (
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
          ) : null}
        </button>
      )}

      {/* Desktop Inline Toolbar */}
      <div className="hidden xl:flex items-center gap-1.5 2xl:gap-2 shrink-0">
        <PWAInstallButton variant="compact" />

        {updateAvailable && onApplyAppUpdate && (
          <button
            type="button"
            onClick={onApplyAppUpdate}
            disabled={applyingUpdate}
            className="flex items-center gap-1.5 px-2.5 2xl:px-3 min-h-[40px] rounded-xl bg-[#d9ac3c] text-black hover:brightness-110 disabled:opacity-60 transition-all text-xs font-bold cursor-pointer whitespace-nowrap shadow-md"
            title="Aplicar nova versão disponível do aplicativo"
          >
            <Sparkles className={`w-4 h-4 ${applyingUpdate ? 'animate-spin' : ''}`} />
            <span>
              {applyingUpdate ? (
                'Atualizando...'
              ) : (
                <>
                  Atualizar<span className="hidden 2xl:inline"> App</span>
                </>
              )}
            </span>
          </button>
        )}

        {onRefreshSync && (
          <button
            type="button"
            onClick={onRefreshSync}
            disabled={isSyncing}
            className={`relative flex items-center gap-1.5 px-2.5 2xl:px-3 min-h-[40px] rounded-xl bg-[#211312] border text-[#f2e8d2] hover:border-[#d9ac3c] hover:text-[#d9ac3c] disabled:opacity-60 transition-colors text-xs font-semibold cursor-pointer whitespace-nowrap ${
              syncPhase === 'offline' || syncPhase === 'quota'
                ? 'border-amber-500/80 text-amber-200'
                : hasPendingSync
                ? 'border-amber-400/70'
                : 'border-[#3b1b18]'
            }`}
            title={
              syncPhase === 'offline'
                ? `Conexão instável — clique para reconectar e salvar/sincronizar${lastSyncedAt ? ` (Última sinc.: ${formatShortDateTime(lastSyncedAt)})` : ''}`
                : hasPendingSync
                ? `${pendingSyncCount || 1} alteração(ões) aguardando envio — clique para sincronizar`
                : `Sincronizar todos os alunos e treinos com o servidor${lastSyncedAt ? ` · Última sinc.: ${formatShortDateTime(lastSyncedAt)}` : ''}`
            }
          >
            <RefreshCw className={`w-4 h-4 text-[#d9ac3c] ${isSyncing ? 'animate-spin' : ''}`} />
            <span>
              {isSyncing
                ? 'Sincronizando...'
                : syncPhase === 'offline'
                ? 'Reconectar'
                : hasPendingSync
                ? `Sincronizar (${pendingSyncCount || 1})`
                : 'Sincronizar'}
            </span>
            {(hasPendingSync || syncPhase === 'offline') && !isSyncing ? (
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
            ) : syncPhase === 'synced' && !isSyncing ? (
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
            ) : null}
          </button>
        )}

        {!isStudent && !readOnlyMode && onOpenCoachDiet ? (
          <button
            type="button"
            onClick={onOpenCoachDiet}
            className="flex items-center gap-1.5 px-2.5 2xl:px-3 min-h-[40px] rounded-xl bg-[#211510] border border-[#d9ac3c]/70 text-[#d9ac3c] hover:border-[#d9ac3c] hover:bg-[#d9ac3c]/15 transition-all text-xs font-bold cursor-pointer whitespace-nowrap"
            title="Abrir aba de Prescrição de Dieta para os alunos (Visão do Treinador)"
          >
            <Utensils className="w-4 h-4 text-[#d9ac3c]" />
            <span>
              <span className="hidden 2xl:inline">Prescrever </span>Dieta
            </span>
          </button>
        ) : onOpenMacroDiet ? (
          <button
            type="button"
            onClick={onOpenMacroDiet}
            className="flex items-center gap-1.5 px-2.5 2xl:px-3 min-h-[40px] rounded-xl bg-[#211312] border border-[#34d399]/60 text-[#34d399] hover:border-[#34d399] hover:bg-[#34d399]/10 transition-all text-xs font-semibold cursor-pointer whitespace-nowrap"
            title="Minha Dieta & Monitor de Refeições (Visão do Aluno)"
          >
            <Utensils className="w-4 h-4 text-[#34d399]" />
            <span>
              <span className="hidden 2xl:inline">Minha </span>Dieta
            </span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={onOpen1RMCalculator}
          className="flex items-center gap-1.5 px-2.5 2xl:px-3 min-h-[40px] rounded-xl bg-[#211312] border border-[#d9ac3c] text-[#d9ac3c] hover:border-[#e8c056] hover:bg-[#d9ac3c]/15 transition-all text-xs font-semibold cursor-pointer whitespace-nowrap"
          title="Calculadoras de 1RM, RPE & Anilhas"
        >
          <Calculator className="w-4 h-4 text-[#d9ac3c]" />
          <span>Calc 1RM</span>
        </button>

        {!isStudent && (
          <button
            type="button"
            onClick={onToggleReadOnly}
            className="flex items-center gap-1.5 px-2.5 2xl:px-3 min-h-[40px] rounded-xl border border-[#3b1b18] bg-[#211312] text-[#f2e8d2] hover:border-[#d9ac3c] transition-colors text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            {readOnlyMode ? (
              <>
                <Eye className="w-4 h-4 text-[#efe6d2]" />
                <span>
                  <span className="hidden 2xl:inline">Modo </span>Aluno
                </span>
              </>
            ) : (
              <>
                <Sword className="w-4 h-4 text-[#d9ac3c]" />
                <span>
                  <span className="hidden 2xl:inline">Modo </span>Treinador
                </span>
              </>
            )}
          </button>
        )}

        <span className="h-6 w-px bg-[#3b1b18] mx-0.5" aria-hidden="true" />
        <button
          type="button"
          onClick={handleConfirmLogout}
          className="flex items-center justify-center w-10 h-10 rounded-xl bg-[#211312] border border-[#c0261c] text-[#c0261c] hover:bg-[#c0261c] hover:text-white transition-colors cursor-pointer"
          title="Sair do app"
          aria-label="Sair do app"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>

      {/* Mobile / Tablet / Compact Desktop Tools Popover (< xl) */}
      <div className="relative xl:hidden shrink-0" ref={toolsPopoverRef}>
        <button
          type="button"
          onClick={() => {
            setShowNotifications(false);
            setShowQuotaPopover(false);
            setShowToolsMenu((prev) => !prev);
          }}
          className={`relative flex items-center justify-center gap-1.5 px-2.5 h-10 rounded-xl border transition-colors text-xs font-semibold cursor-pointer ${
            showToolsMenu
              ? 'bg-[#d9ac3c] text-black border-[#d9ac3c]'
              : updateAvailable
              ? 'bg-[#211312] border-[#d9ac3c] text-[#d9ac3c]'
              : 'bg-[#211312] border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c]'
          }`}
          title="Ferramentas e opções rápidas"
          aria-label="Abrir ferramentas e opções rápidas"
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span className="hidden sm:inline">Menu</span>
          {(updateAvailable || hasPendingSync || syncPhase === 'offline') && !showToolsMenu && (
            <span
              className={`absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full border border-[#0a0505] ${
                updateAvailable ? 'bg-[#d9ac3c]' : 'bg-amber-400 animate-pulse'
              }`}
            />
          )}
        </button>

        {showToolsMenu && (
          <div className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-5.25rem)] overflow-y-auto no-scrollbar bg-[#150c0c] border border-[#d9ac3c] rounded-2xl shadow-2xl p-3 z-50 space-y-2 animate-fade-in">
            <div className="px-1 pb-1.5 border-b border-[#3b1b18] flex items-center justify-between">
              <span className="font-cinzel text-xs font-bold text-[#d9ac3c] uppercase tracking-wider">
                Ferramentas Rápidas
              </span>
              <button
                type="button"
                onClick={() => setShowToolsMenu(false)}
                className="text-[#ab9a86] hover:text-[#f2e8d2] p-1 cursor-pointer"
                aria-label="Fechar menu rápido"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {updateAvailable && onApplyAppUpdate && (
              <button
                type="button"
                onClick={() => {
                  setShowToolsMenu(false);
                  onApplyAppUpdate();
                }}
                disabled={applyingUpdate}
                className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 min-h-[44px] rounded-xl bg-[#d9ac3c] text-black font-bold text-xs cursor-pointer text-left hover:brightness-110 disabled:opacity-60"
              >
                <span className="flex items-center gap-2.5">
                  <Sparkles className={`w-4 h-4 shrink-0 ${applyingUpdate ? 'animate-spin' : ''}`} />
                  <span>{applyingUpdate ? 'Atualizando Aplicativo...' : 'Nova Versão · Atualizar App'}</span>
                </span>
              </button>
            )}


            {onRefreshSync && (
              <button
                type="button"
                onClick={() => {
                  setShowToolsMenu(false);
                  onRefreshSync();
                }}
                disabled={isSyncing}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 min-h-[44px] rounded-xl bg-[#211312] border text-[#f2e8d2] hover:border-[#d9ac3c] disabled:opacity-60 text-xs font-semibold cursor-pointer text-left ${
                  syncPhase === 'offline' || syncPhase === 'quota'
                    ? 'border-amber-500/70 text-amber-200'
                    : hasPendingSync
                    ? 'border-amber-400/70'
                    : 'border-[#3b1b18]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <RefreshCw
                    className={`w-4 h-4 text-[#d9ac3c] shrink-0 ${isSyncing ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {isSyncing
                      ? 'Sincronizando...'
                      : syncPhase === 'offline'
                      ? 'Reconectar e Sincronizar'
                      : hasPendingSync
                      ? `Sincronizar (${pendingSyncCount || 1} pendente${(pendingSyncCount || 1) > 1 ? 's' : ''})`
                      : 'Sincronizar Dados'}
                  </span>
                </span>
                {(hasPendingSync || syncPhase === 'offline') && !isSyncing ? (
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
                ) : syncPhase === 'synced' && !isSyncing ? (
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                ) : null}
              </button>
            )}

            {!isStudent && !readOnlyMode && onOpenCoachDiet ? (
              <button
                type="button"
                onClick={() => {
                  setShowToolsMenu(false);
                  onOpenCoachDiet();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 min-h-[44px] rounded-xl bg-[#211510] border border-[#d9ac3c]/60 text-[#d9ac3c] hover:border-[#d9ac3c] text-xs font-bold cursor-pointer text-left"
              >
                <Utensils className="w-4 h-4 shrink-0" />
                <span>Prescrever Dieta (Treinador)</span>
              </button>
            ) : onOpenMacroDiet ? (
              <button
                type="button"
                onClick={() => {
                  setShowToolsMenu(false);
                  onOpenMacroDiet();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 min-h-[44px] rounded-xl bg-[#211312] border border-[#34d399]/50 text-[#34d399] hover:border-[#34d399] text-xs font-semibold cursor-pointer text-left"
              >
                <Utensils className="w-4 h-4 shrink-0" />
                <span>Minha Dieta (Visão do Aluno)</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => {
                setShowToolsMenu(false);
                onOpen1RMCalculator();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 min-h-[44px] rounded-xl bg-[#211312] border border-[#d9ac3c]/50 text-[#d9ac3c] hover:border-[#d9ac3c] text-xs font-semibold cursor-pointer text-left"
            >
              <Calculator className="w-4 h-4 shrink-0" />
              <span>Calc 1RM, RPE & Anilhas</span>
            </button>

            {!isStudent && (
              <button
                type="button"
                onClick={() => {
                  setShowToolsMenu(false);
                  onToggleReadOnly();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 min-h-[44px] rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] hover:border-[#d9ac3c] text-xs font-semibold cursor-pointer text-left"
              >
                {readOnlyMode ? (
                  <>
                    <Eye className="w-4 h-4 text-[#efe6d2] shrink-0" />
                    <span>Alternar para Treinador</span>
                  </>
                ) : (
                  <>
                    <Sword className="w-4 h-4 text-[#d9ac3c] shrink-0" />
                    <span>Visualizar como Aluno</span>
                  </>
                )}
              </button>
            )}

            <PWAInstallButton
              variant="menu-item"
              onActionComplete={() => setShowToolsMenu(false)}
            />

            <div className="pt-2 border-t border-[#3b1b18]">
              <button
                type="button"
                onClick={handleConfirmLogout}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 min-h-[44px] rounded-xl bg-[#211312] border border-[#c0261c]/70 text-[#f87171] hover:bg-[#c0261c] hover:text-white text-xs font-bold cursor-pointer text-left transition-colors"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Sair do Aplicativo</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </header>
  );
};
