/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, lazy, Suspense, startTransition, useMemo } from 'react';
import { TeamStore, UserSession, Student, ExerciseLibraryItem, ChatMessage } from './types';
import {
  genWeeks,
  getStudentNotificationPreferences,
  findExerciseLibraryItem,
  findExerciseVideoItem,
} from './utils/calc';
import {
  buildMealReminderNotificationPayload,
  buildSupplementReminderNotificationPayload,
  buildWaterReminderNotificationPayload,
  getLocalDateISO,
  getStudentMealNotificationSettings,
  getStudentSupplementReminderSettings,
  getStudentWaterReminderSettings,
  isMealSlotLoggedOnDate,
  sendBrowserPushNotification,
} from './utils/nutrition';
import {
  buildWorkoutReminderNotificationPayload,
  getStudentWorkoutReminderSettings,
  hasStudentTrainedOnDate,
  isValidReminderHHmm,
} from './utils/workoutReminder';
import { compressImageToDataUrl } from './utils/imageUpload';
import {
  loadStore,
  saveStore,
  getLatestStore,
  updateStudentInStore,
  deleteStudentFromStore,
  loadSession,
  saveSession,
  saveLastLoginTab,
  saveStudentAccountLogin,
  loadSidebarCollapsed,
  saveSidebarCollapsed,
  subscribeToFirebaseStore,
  loadCachedChatMessages,
  subscribeToChatMessages,
  refreshChatMessagesFromServer,
  refreshStoreFromServer,
  reconnectAndSyncNow,
  flushPendingStoreSync,
  flushPendingChatOutbox,
  getPendingSyncCount,
  restoreIndexedDBBackupIfNeeded,
  subscribeToSyncStatus,
  getSyncStatus,
  SyncStatus,
  acknowledgeStudentWorkoutDelivery,
  markStudentWorkoutDeliverySeen,
  markCoachDeliveryNotificationRead,
  fetchStudentDocFromServer,
  acceptPendingStudentInStore,
  rejectPendingStudentInStore,
} from './utils/storage';
import {
  subscribeToAppUpdateState,
  checkForAppUpdate,
  applyAppUpdate,
  getAppUpdateState,
  AppUpdateState,
} from './utils/appUpdater';
import { runDailyIndexedDbBackupIfDue } from './utils/firebaseStorageBackup';
import { estimateStoreSyncFootprint } from './utils/firebaseQuota';

import { Header } from './components/Header';
import { Sidebar, type ViewType } from './components/Sidebar';
import { MobileNav } from './components/MobileNav';
import { RestTimer, primeRestTimerAudio } from './components/RestTimer';
import { MediaModal } from './components/MediaModal';
import { AppDialogHost, appConfirm, appToast } from './components/AppDialogHost';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ForceChangePasswordModal } from './components/ForceChangePasswordModal';
import { SyncDiagnosticsModal } from './components/SyncDiagnosticsModal';
import { Utensils, Calculator, Disc, Mic } from 'lucide-react';
import { LoginView } from './views/LoginView';

import type { CalculatorTab } from './components/Powerlifting1RMCalculatorModal';
import type { PainelTab } from './views/PainelView';

const CHUNK_RELOAD_GUARD_KEY = 'tj_chunk_reload_at';

const retryDynamicImport = async <T,>(
  loader: () => Promise<T>,
  retries = 2
): Promise<T> => {
  try {
    return await loader();
  } catch (err) {
    if (retries > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, retries === 2 ? 250 : 600));
      return retryDynamicImport(loader, retries - 1);
    }
    try {
      const lastReloadRaw = sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY);
      const lastReload = lastReloadRaw ? Number(lastReloadRaw) : 0;
      if (!Number.isFinite(lastReload) || Date.now() - lastReload > 30_000) {
        sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(Date.now()));
        window.location.reload();
        return new Promise<T>(() => {});
      }
    } catch {}
    throw err;
  }
};

class ViewErrorBoundary extends React.Component<
  { viewKey: string; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { viewKey: string; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidUpdate(prevProps: { viewKey: string }) {
    if (prevProps.viewKey !== this.props.viewKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="card-viking p-8 text-center space-y-3 border-[#d9ac3c]/60 my-6">
          <p className="font-cinzel text-base font-bold text-[#d9ac3c]">
            Não foi possível carregar esta tela agora
          </p>
          <p className="text-xs text-[#ab9a86]">
            Uma atualização recente pode ter alterado os módulos do aplicativo.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs cursor-pointer"
          >
            Atualizar Aplicativo
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const Powerlifting1RMCalculatorModal = lazy(() =>
  retryDynamicImport(() =>
    import('./components/Powerlifting1RMCalculatorModal').then((m) => ({
      default: m.Powerlifting1RMCalculatorModal,
    }))
  )
);
const MacroDietModal = lazy(() =>
  retryDynamicImport(() =>
    import('./components/MacroDietModal').then((m) => ({ default: m.MacroDietModal }))
  )
);
const loadCoachNutritionSection = () =>
  retryDynamicImport(() =>
    import('./components/CoachNutritionSection').then((m) => ({ default: m.CoachNutritionSection }))
  );
const loadMealMonitor = () =>
  retryDynamicImport(() =>
    import('./components/MealMonitor').then((m) => ({ default: m.MealMonitor }))
  );

const CoachNutritionSection = lazy(loadCoachNutritionSection);
const MealMonitor = lazy(loadMealMonitor);
const AnamnesisForm = lazy(() =>
  retryDynamicImport(() =>
    import('./components/AnamnesisForm').then((m) => ({ default: m.AnamnesisForm }))
  )
);

const loadPainelView = () =>
  retryDynamicImport(() =>
    import('./views/PainelView').then((m) => ({ default: m.PainelView }))
  );
const loadAlunosView = () =>
  retryDynamicImport(() =>
    import('./views/AlunosView').then((m) => ({ default: m.AlunosView }))
  );
const loadPeriodizacaoView = () =>
  retryDynamicImport(() =>
    import('./views/PeriodizacaoView').then((m) => ({ default: m.PeriodizacaoView }))
  );
const loadEvolucaoView = () =>
  retryDynamicImport(() =>
    import('./views/EvolucaoView').then((m) => ({ default: m.EvolucaoView }))
  );
const loadBibliotecaView = () =>
  retryDynamicImport(() =>
    import('./views/BibliotecaView').then((m) => ({ default: m.BibliotecaView }))
  );
const loadFinanceiroView = () =>
  retryDynamicImport(() =>
    import('./views/FinanceiroView').then((m) => ({ default: m.FinanceiroView }))
  );
const loadMarcaView = () =>
  retryDynamicImport(() =>
    import('./views/MarcaView').then((m) => ({ default: m.MarcaView }))
  );
const loadInicioView = () =>
  retryDynamicImport(() =>
    import('./views/InicioView').then((m) => ({ default: m.InicioView }))
  );
const loadPerfilView = () =>
  retryDynamicImport(() =>
    import('./views/PerfilView').then((m) => ({ default: m.PerfilView }))
  );
const loadChatView = () =>
  retryDynamicImport(() =>
    import('./views/ChatView').then((m) => ({ default: m.ChatView }))
  );
const VIEW_LOADERS: Record<ViewType, () => Promise<unknown>> = {
  inicio: loadInicioView,
  painel: loadPainelView,
  alunos: loadAlunosView,
  per: loadPeriodizacaoView,
  dieta: loadMealMonitor,
  evol: loadEvolucaoView,
  lib: loadBibliotecaView,
  chat: loadChatView,
  fin: loadFinanceiroView,
  marca: loadMarcaView,
  perfil: loadPerfilView,
};

const preloadedViews = new Set<ViewType>();
const preloadView = (view: ViewType) => {
  if (preloadedViews.has(view)) return;
  preloadedViews.add(view);
  void VIEW_LOADERS[view]?.().catch(() => {
    preloadedViews.delete(view);
  });
};

const PainelView = lazy(loadPainelView);
const AlunosView = lazy(loadAlunosView);
const PeriodizacaoView = lazy(loadPeriodizacaoView);
const EvolucaoView = lazy(loadEvolucaoView);
const BibliotecaView = lazy(loadBibliotecaView);
const FinanceiroView = lazy(loadFinanceiroView);
const MarcaView = lazy(loadMarcaView);
const InicioView = lazy(loadInicioView);
const PerfilView = lazy(loadPerfilView);
const ChatView = lazy(loadChatView);

const ViewLoadingFallback = () => (
  <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
    <div className="w-9 h-9 rounded-full border-2 border-[#d9ac3c] border-t-transparent animate-spin" />
    <p className="text-xs text-[#ab9a86]">Carregando módulo...</p>
  </div>
);

export default function App() {
  const [store, setStore] = useState<TeamStore>(loadStore);
  const [session, setSession] = useState<UserSession | null>(loadSession);
  const [readOnlyMode, setReadOnlyMode] = useState<boolean>(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(loadSidebarCollapsed);
  const [mobileOpen, setMobileOpen] = useState<boolean>(false);

  // Selected Student state
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [pendingEditStudentId, setPendingEditStudentId] = useState<string | null>(null);

  // Navigation state history
  const [currentView, setCurrentView] = useState<ViewType>('painel');
  const [historyStack, setHistoryStack] = useState<{ v: ViewType; s: string | null }[]>([
    { v: 'painel', s: null },
  ]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  // Modals & Painel tab state
  const [painelTab, setPainelTab] = useState<PainelTab>('geral');
  const [restTargetTime, setRestTargetTime] = useState<number | null>(null);
  const [show1RMCalculator, setShow1RMCalculator] = useState<boolean>(false);
  const [calculatorTab, setCalculatorTab] = useState<CalculatorTab>('1rm');
  const [showMacroDietModal, setShowMacroDietModal] = useState<boolean>(false);
  const [macroDietInitialTab, setMacroDietInitialTab] = useState<'dia' | 'dieta' | 'historico'>('dia');
  const [macroDietAutoFocusAi, setMacroDietAutoFocusAi] = useState<boolean>(false);

  // Media Modal state
  const [mediaType, setMediaType] = useState<'zoom' | 'video_player' | 'video_edit' | null>(null);
  const [selectedMediaExercise, setSelectedMediaExercise] = useState<ExerciseLibraryItem | null>(
    null
  );

  // Quick workout launcher config (e.g. from InicioView)
  const [workoutSheetConfig, setWorkoutSheetConfig] = useState<{
    weekIndex: number;
    tab: string;
    singleExerciseMode?: boolean;
    initialExerciseIndex?: number;
    simplifiedPresentation?: boolean;
    viewMode?: 'semanas' | 'mapa' | 'cargas' | 'calendario';
  } | null>(null);

  // Real-time chat messages & pre-selected exercise tag
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(loadCachedChatMessages);
  const [chatExerciseRef, setChatExerciseRef] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(getSyncStatus);
  const [appUpdate, setAppUpdate] = useState<AppUpdateState>(getAppUpdateState);
  const [showSyncDiagnostics, setShowSyncDiagnostics] = useState<boolean>(false);

  const quotaFootprint = useMemo(
    () => (session?.r === 'a' ? undefined : estimateStoreSyncFootprint(store)),
    [session?.r, store]
  );

  const [pendingDirectAccess, setPendingDirectAccess] = useState<{
    studentId: string;
    token: string;
  } | null>(() => {
    if (typeof window === 'undefined' || !window.location.search) return null;
    const raw = new URLSearchParams(window.location.search).get('acesso');
    if (!raw) return null;
    const dotIdx = raw.indexOf('.');
    if (dotIdx <= 0) return null;
    const studentId = raw.slice(0, dotIdx).trim();
    const token = raw.slice(dotIdx + 1).trim();
    if (!studentId || !token) return null;
    return { studentId, token };
  });
  const [pendingAnamnesisAccess, setPendingAnamnesisAccess] = useState<{
    studentId: string;
    token: string;
  } | null>(() => {
    if (typeof window === 'undefined' || !window.location.search) return null;
    const raw = new URLSearchParams(window.location.search).get('anamnese');
    if (!raw) return null;
    const dotIdx = raw.indexOf('.');
    if (dotIdx <= 0) return null;
    const studentId = raw.slice(0, dotIdx).trim();
    const token = raw.slice(dotIdx + 1).trim();
    if (!studentId || !token) return null;
    return { studentId, token };
  });
  const [directAnamnesisStudent, setDirectAnamnesisStudent] = useState<Student | null>(null);
  const [anamnesisLookupDone, setAnamnesisLookupDone] = useState<boolean>(false);
  const [loginMessage, setLoginMessage] = useState<string | null>(null);
  const [hasSyncedServer, setHasSyncedServer] = useState<boolean>(false);

  const storeFilterStudentId = useMemo(
    () => (session?.r === 'a' ? session.id : null),
    [session?.r, session?.id]
  );

  const isAuthenticatedSession = Boolean(session?.r);

  // Subscribe to real-time Firebase Firestore database updates (only after login), PC IndexedDB recovery, sync & app update status
  useEffect(() => {
    const unsubscribeStatus = subscribeToSyncStatus(setSyncStatus);
    const unsubscribeAppUpdate = subscribeToAppUpdateState(setAppUpdate);
    void restoreIndexedDBBackupIfNeeded()
      .then((recovered) => {
        if (recovered) {
          setStore(recovered);
        }
      })
      .catch(() => {});

    const filterStudentId = storeFilterStudentId;

    const unsubscribe = isAuthenticatedSession
      ? subscribeToFirebaseStore((remoteStore) => {
          setStore(remoteStore);
        }, filterStudentId)
      : () => {};

    void refreshStoreFromServer(
      (remoteStore) => {
        setStore(remoteStore);
      },
      { force: false, filterStudentId }
    )
      .catch(() => {})
      .finally(() => {
        setHasSyncedServer(true);
      });

    let lastResumeSyncAt = Date.now();
    const triggerResumeSync = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const now = Date.now();
      if (now - lastResumeSyncAt < 900_000) return;
      lastResumeSyncAt = now;
      if (getPendingSyncCount() > 0) {
        void flushPendingStoreSync();
        void flushPendingChatOutbox();
      }
      void refreshStoreFromServer(
        (remoteStore) => {
          setStore(remoteStore);
        },
        { filterStudentId }
      );
      void refreshChatMessagesFromServer(
        (msgs) => {
          setChatMessages(msgs);
        },
        filterStudentId
      );
      void checkForAppUpdate(false);
    };

    const triggerOnlineReconnect = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const now = Date.now();
      if (now - lastResumeSyncAt < 60_000) return;
      lastResumeSyncAt = now;
      if (getPendingSyncCount() > 0) {
        void flushPendingStoreSync();
        void flushPendingChatOutbox();
      }
      void refreshStoreFromServer(
        (remoteStore) => {
          setStore(remoteStore);
        },
        { filterStudentId }
      );
      void refreshChatMessagesFromServer(
        (msgs) => {
          setChatMessages(msgs);
        },
        filterStudentId
      );
      void checkForAppUpdate(false);
    };

    const heartbeatTimer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (getPendingSyncCount() > 0) {
        void flushPendingStoreSync();
        void flushPendingChatOutbox();
      }
      void refreshStoreFromServer(
        (remoteStore) => {
          setStore(remoteStore);
        },
        { filterStudentId }
      );
      void refreshChatMessagesFromServer(
        (msgs) => {
          setChatMessages(msgs);
        },
        filterStudentId
      );
    }, 1_800_000);

    document.addEventListener('visibilitychange', triggerResumeSync);
    window.addEventListener('online', triggerOnlineReconnect);

    return () => {
      window.clearInterval(heartbeatTimer);
      unsubscribeStatus();
      unsubscribeAppUpdate();
      unsubscribe();
      document.removeEventListener('visibilitychange', triggerResumeSync);
      window.removeEventListener('online', triggerOnlineReconnect);
    };
  }, [storeFilterStudentId, isAuthenticatedSession]);

  // Safety timeout if a direct access or anamnesis link is opened completely offline before server sync responds
  useEffect(() => {
    if ((!pendingDirectAccess && !pendingAnamnesisAccess) || hasSyncedServer) return;
    const timer = window.setTimeout(() => setHasSyncedServer(true), 5000);
    return () => window.clearTimeout(timer);
  }, [pendingDirectAccess, pendingAnamnesisAccess, hasSyncedServer]);

  // Direct fetch for standalone ?anamnese= link so it resolves immediately even on a fresh browser
  useEffect(() => {
    if (!pendingAnamnesisAccess) return;
    let active = true;
    void fetchStudentDocFromServer(pendingAnamnesisAccess.studentId)
      .then((fetched) => {
        if (!active) return;
        if (fetched) {
          setDirectAnamnesisStudent(fetched);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setAnamnesisLookupDone(true);
      });
    return () => {
      active = false;
    };
  }, [pendingAnamnesisAccess]);

  // Resolve coach-shared direct access link (?acesso=studentId.token)
  useEffect(() => {
    if (!pendingDirectAccess) return;
    const targetId = pendingDirectAccess.studentId;
    const targetToken = pendingDirectAccess.token.trim();
    let active = true;
    const finishDirectLogin = (student: Student) => {
      const newSess: UserSession = { r: 'a', id: student.id };
      setSession(newSess);
      saveSession(newSess, true);
      saveLastLoginTab('a');
      if (!student.mustChangePassword) {
        saveStudentAccountLogin(student);
      }
      setPendingDirectAccess(null);
      setLoginMessage(null);
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('acesso');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      } catch {}
      appToast(`Login salvo! Bem-vindo(a), ${student.name}.`, 'success');
    };

    void fetchStudentDocFromServer(targetId).then((fetched) => {
      if (!active) return;
      const student =
        fetched ||
        getLatestStore().students.find((s) => s.id === targetId) ||
        store.students.find((s) => s.id === targetId);

      if (student?.accessToken?.trim() === targetToken) {
        if (fetched) {
          setStore((current) => {
            let found = false;
            const students = current.students.map((currentStudent) => {
              if (currentStudent.id !== fetched.id) return currentStudent;
              found = true;
              const merged = {
                ...currentStudent,
                ph: fetched.ph,
                mustChangePassword: fetched.mustChangePassword,
              };
              if (fetched.passwordUpdatedAt) {
                merged.passwordUpdatedAt = fetched.passwordUpdatedAt;
              } else {
                delete merged.passwordUpdatedAt;
              }
              if (fetched.mustChangePassword && fetched.tempPasswordUpdatedAt) {
                merged.tempPasswordUpdatedAt = fetched.tempPasswordUpdatedAt;
              } else {
                delete merged.tempPasswordUpdatedAt;
              }
              if (fetched.mustChangePassword && fetched.tempPasswordPreview) {
                merged.tempPasswordPreview = fetched.tempPasswordPreview;
              } else {
                delete merged.tempPasswordPreview;
              }
              return merged;
            });
            if (!found) students.push(fetched);
            return { ...current, students };
          });
        }
        finishDirectLogin(student);
        return;
      }

      if (hasSyncedServer) {
        setPendingDirectAccess(null);
        setLoginMessage('Link de acesso direto inválido ou expirado. Entre com seu usuário e senha.');
        try {
          const url = new URL(window.location.href);
          url.searchParams.delete('acesso');
          window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
        } catch {}
      }
    });

    return () => {
      active = false;
    };
  }, [pendingDirectAccess, store.students, hasSyncedServer]);

  // Clear stale saved student session only after server data confirms student no longer exists
  useEffect(() => {
    if (!hasSyncedServer || pendingDirectAccess) return;
    if (session?.r === 'a' && store.students.length > 0) {
      const exists = store.students.some((s) => s.id === session.id);
      if (!exists) {
        saveSession(null);
        setSession(null);
        setLoginMessage('Perfil não encontrado. Faça login novamente.');
      }
    }
  }, [hasSyncedServer, pendingDirectAccess, session?.r, session?.id, store.students]);

  // Subscribe to real-time Chat messages only after login (scoped to athlete when logged in as student)
  useEffect(() => {
    if (!session?.r) return;
    const filterStudentId = session.r === 'a' ? session.id : null;
    const unsubscribeChat = subscribeToChatMessages((msgs) => {
      setChatMessages(msgs);
    }, filterStudentId);
    return () => unsubscribeChat();
  }, [session?.r, storeFilterStudentId]);

  // Automatic daily backup of IndexedDB state to Firebase Storage for coach sessions
  useEffect(() => {
    if (session?.r !== 'c' || !hasSyncedServer) return;

    const triggerDailyCheck = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void runDailyIndexedDbBackupIfDue(getLatestStore());
    };

    const initialTimer = window.setTimeout(triggerDailyCheck, 4000);
    const intervalTimer = window.setInterval(triggerDailyCheck, 30 * 60 * 1000);
    document.addEventListener('visibilitychange', triggerDailyCheck);
    window.addEventListener('online', triggerDailyCheck);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalTimer);
      document.removeEventListener('visibilitychange', triggerDailyCheck);
      window.removeEventListener('online', triggerDailyCheck);
    };
  }, [session?.r, hasSyncedServer]);

  // Sync initial views upon login/session changes & honor PWA ?view= shortcut param
  useEffect(() => {
    if (session) {
      let requestedView: ViewType | null = null;
      if (typeof window !== 'undefined' && window.location.search) {
        const rawView = new URLSearchParams(window.location.search).get('view') as ViewType | null;
        if (rawView) {
          requestedView = rawView;
          try {
            const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
            window.history.replaceState({}, '', cleanUrl);
          } catch {}
        }
      }

      if (session.r === 'a') {
        setReadOnlyMode(true);
        const athleteAllowed = new Set<ViewType>(['inicio', 'dieta', 'per', 'evol', 'chat', 'perfil']);
        const initView: ViewType =
          requestedView && athleteAllowed.has(requestedView) ? requestedView : 'inicio';
        setCurrentView(initView);
        setHistoryStack([{ v: initView, s: session.id || null }]);
        setHistoryIndex(0);
      } else {
        setReadOnlyMode(false);
        const coachAllowed = new Set<ViewType>([
          'painel',
          'alunos',
          'per',
          'dieta',
          'evol',
          'perfil',
          'lib',
          'chat',
          'fin',
          'marca',
        ]);
        const initView: ViewType =
          requestedView && coachAllowed.has(requestedView) ? requestedView : 'painel';
        setCurrentView(initView);
        setHistoryStack([{ v: initView, s: null }]);
        setHistoryIndex(0);
      }
    }
  }, [session?.r, session?.id]);

  // Idle-preload primary view chunks after login for instantaneous environment switching
  useEffect(() => {
    if (!session?.r) return;
    const viewsToPreload: ViewType[] =
      session.r === 'a'
        ? ['inicio', 'per', 'chat', 'evol', 'perfil']
        : ['painel', 'alunos', 'per', 'chat', 'fin'];

    const runPreload = () => {
      viewsToPreload.forEach(preloadView);
      if (session.r === 'c') void loadCoachNutritionSection().catch(() => {});
    };

    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(runPreload, { timeout: 1200 });
      return () => {
        if (typeof window.cancelIdleCallback === 'function') {
          window.cancelIdleCallback(idleId);
        }
      };
    }
    const timer = globalThis.setTimeout(runPreload, 450);
    return () => globalThis.clearTimeout(timer);
  }, [session?.r]);

  // Handle browser popstate history buttons
  useEffect(() => {
    const handlePopState = () => {
      if (historyIndex > 0) {
        const prevIdx = historyIndex - 1;
        setHistoryIndex(prevIdx);
        const target = historyStack[prevIdx];
        if (target) {
          setCurrentView(target.v);
          if (target.s) setSelectedStudentId(target.s);
        }
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [historyIndex, historyStack]);

  const applyStoreCommit = (nextStore: TeamStore) => {
    // Ensure React state always reflects the merged authoritative store (never reverts untouched students)
    const latest = getLatestStore();
    if (nextStore === latest) {
      setStore(latest);
    } else {
      const committed = saveStore(nextStore);
      setStore(committed);
    }
  };

  const getCurrentStudent = (): Student => {
    if (session && session.r === 'a') {
      const student = store.students.find((s) => s.id === session.id);
      if (student) return student;
      // Never fall back to another student's data while signed in as an athlete
      return {
        id: session.id || 'aluno',
        name: 'Atleta',
        user: 'atleta',
        ph: '',
        photo: null,
        mod: 'Powerlifting',
        bw: 80,
        rm: { Agachamento: 100, Supino: 70, Terra: 120 },
        weeks: genWeeks(4, { Agachamento: 100, Supino: 70, Terra: 120 }, 0, 'raw_joelheira', true),
        logs: [],
      };
    }
    if (selectedStudentId) {
      const student = store.students.find((s) => s.id === selectedStudentId);
      if (student) return student;
    }
    return store.students[0] || {
      id: 'default',
      name: 'Guerreiro',
      user: 'guerreiro',
      ph: '',
      photo: null,
      mod: 'Powerlifting',
      bw: 80,
      rm: { Agachamento: 100, Supino: 70, Terra: 120 },
      weeks: genWeeks(4, { Agachamento: 100, Supino: 70, Terra: 120 }, 0, 'raw_joelheira', true),
      logs: [],
    };
  };

  const currentStudent = getCurrentStudent();

  // View navigation helper
  const navigateTo = (view: ViewType, studentId?: string) => {
    preloadView(view);
    setMobileOpen(false);
    const newStudentId = studentId || selectedStudentId;

    startTransition(() => {
      if (studentId) {
        setSelectedStudentId(studentId);
      }

      const currentEntry = historyStack[historyIndex];
      if (!currentEntry || currentEntry.v !== view || currentEntry.s !== newStudentId) {
        const newStack = historyStack.slice(0, historyIndex + 1);
        newStack.push({ v: view, s: newStudentId });
        setHistoryStack(newStack);
        setHistoryIndex(newStack.length - 1);
        try {
          window.history.pushState({}, '');
        } catch (e) {}
      }

      setCurrentView(view);
    });

    if (view === 'chat') {
      void refreshChatMessagesFromServer(
        (msgs) => {
          setChatMessages(msgs);
        },
        session?.r === 'a' ? session.id : null
      );
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleStepHistory = (delta: number) => {
    const nextIdx = historyIndex + delta;
    if (nextIdx >= 0 && nextIdx < historyStack.length) {
      const target = historyStack[nextIdx];
      preloadView(target.v);
      startTransition(() => {
        setHistoryIndex(nextIdx);
        setCurrentView(target.v);
        if (target.s) setSelectedStudentId(target.s);
      });
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const handleLoginSuccess = (newSession: UserSession, persist = true) => {
    setSession(newSession);
    saveSession(newSession, persist);
    saveLastLoginTab(newSession.r);
    setLoginMessage(null);
    if (newSession.r === 'a' && persist && newSession.id) {
      const latest = getLatestStore();
      const student =
        latest.students.find((s) => s.id === newSession.id) ||
        store.students.find((s) => s.id === newSession.id);
      if (student && !student.mustChangePassword) {
        saveStudentAccountLogin(student);
      }
    }
  };

  const handleLogout = () => {
    setSession(null);
    saveSession(null);
  };

  const handleToggleSidebar = () => {
    if (window.innerWidth < 768) {
      setMobileOpen((prev) => !prev);
    } else {
      const nextCollapsed = !sidebarCollapsed;
      setSidebarCollapsed(nextCollapsed);
      saveSidebarCollapsed(nextCollapsed);
    }
  };

  const handleRefreshSync = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      const filterStudentId = session?.r === 'a' ? session.id : null;
      const [result, , , hasAppUpdate] = await Promise.all([
        reconnectAndSyncNow(
          (remoteStore) => {
            setStore(remoteStore);
          },
          { manual: true }
        ),
        flushPendingChatOutbox(),
        refreshChatMessagesFromServer((msgs) => {
          setChatMessages(msgs);
        }, filterStudentId),
        checkForAppUpdate(true),
      ]);
      if (hasAppUpdate) {
        appToast(
          'Nova atualização do aplicativo encontrada! Toque em "Atualizar App" para aplicar.',
          'info'
        );
      }
      if (result.ok) {
        const finalStore = result.store || store;
        const totalStudents = (finalStore.students || []).length;
        const totalWeeks = (finalStore.students || []).reduce(
          (acc, s) => acc + (s.weeks || []).length,
          0
        );
        if (result.flushedLocal && result.updated) {
          appToast(
            `Todos os ${totalStudents} alunos e ${totalWeeks} semanas de treinos salvos e sincronizados com o servidor!`,
            'success'
          );
        } else if (result.flushedLocal) {
          appToast(
            `Todos os ${totalStudents} alunos e alterações de treinos salvos com sucesso!`,
            'success'
          );
        } else if (result.updated) {
          appToast(
            `Dados sincronizados: ${totalStudents} alunos e ${totalWeeks} semanas de treinos atualizados!`,
            'success'
          );
        } else {
          appToast(
            `Tudo sincronizado: todos os ${totalStudents} alunos e ${totalWeeks} semanas de treinos estão 100% salvos!`,
            'success'
          );
        }
      } else if (result.reason === 'offline') {
        appToast('Sem conexão com o servidor no momento. Seus dados continuam salvos no computador/dispositivo.', 'error');
      } else if (result.reason === 'quota') {
        appToast('Limite diário do Firebase atingido no momento. O salvamento em nuvem pelo servidor continua ativo.', 'info');
      } else {
        appToast('Não foi possível conectar agora. Tente novamente em instantes.', 'error');
      }
    } catch {
      appToast('Erro ao sincronizar com o servidor. Tente novamente em instantes.', 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  // Media Modal triggers
  const openMediaModal = (
    name: string,
    type: 'zoom' | 'video_player' | 'video_edit',
    fallbackVideoUrl?: string
  ) => {
    const cleanName = name.trim();
    const exactOrCi =
      store.lib.find((e) => e.n === cleanName) ||
      store.lib.find((e) => e.n.trim().toLowerCase() === cleanName.toLowerCase());
    const resolved =
      type === 'video_player'
        ? findExerciseVideoItem(cleanName, store.lib)
        : exactOrCi || findExerciseLibraryItem(cleanName, store.lib);
    const baseItem =
      type === 'video_edit'
        ? exactOrCi || {
            n: cleanName,
            g: resolved?.g || 'Pernas',
          }
        : resolved || {
            n: cleanName,
            g: 'Pernas',
          };
    const cleanedFallback = fallbackVideoUrl?.trim();
    const item =
      type === 'video_player' && !baseItem.v && !baseItem.vf && cleanedFallback
        ? { ...baseItem, v: cleanedFallback }
        : baseItem;
    setSelectedMediaExercise(item);
    setMediaType(type);
  };

  const handleUpdateExerciseLibraryItem = (updatedItem: ExerciseLibraryItem) => {
    const latest = getLatestStore();
    const exists = latest.lib.some((e) => e.n === updatedItem.n);
    const updatedLib = exists
      ? latest.lib.map((e) => (e.n === updatedItem.n ? updatedItem : e))
      : [...latest.lib, updatedItem];
    const committed = saveStore({ ...latest, lib: updatedLib }, { immediate: true });
    setStore(committed);
  };

  const handleAcceptPendingStudent = (id: string) => {
    void acceptPendingStudentInStore(id)
      .then((res) => {
        setStore(res.store);
        if (res.ok && res.student) {
          appToast(
            res.alreadyExists
              ? `Aluno "${res.student.name}" já estava cadastrado (solicitação removida sem duplicar).`
              : `Aluno "${res.student.name}" aprovado e adicionado ao time!`,
            'success'
          );
        }
      })
      .catch(() => {
        appToast('Erro ao aprovar solicitação de cadastro.', 'error');
      });
  };

  const handleRejectPendingStudent = (id: string) => {
    void rejectPendingStudentInStore(id)
      .then((res) => {
        setStore(res.store);
        if (res.ok) {
          appToast('Solicitação de cadastro recusada.', 'info');
        }
      })
      .catch(() => {
        appToast('Erro ao recusar solicitação de cadastro.', 'error');
      });
  };

  // Unread chat count & workout completion notifications for current viewer
  const isStudentViewer = session?.r === 'a' || readOnlyMode;
  const unreadChatCount = isStudentViewer
    ? chatMessages.filter(
        (m) => m.studentId === currentStudent.id && m.senderRole === 'c' && !m.readByStudent
      ).length
    : chatMessages.filter((m) => m.senderRole === 'a' && !m.readByCoach).length;

  const unreadWorkoutNotifications = !isStudentViewer
    ? (store.students || [])
        .flatMap((s) =>
          (s.workoutNotifications || [])
            .filter((n) => !n.readByCoach)
            .map((n) => ({ ...n, studentId: s.id, studentName: s.name }))
        )
        .sort((a, b) => (a.completedAt < b.completedAt ? 1 : -1))
    : [];

  const coachDeliveryNotifications = !isStudentViewer
    ? (store.students || [])
        .flatMap((s) => s.workoutDeliveryNotifications || [])
        .sort((a, b) => (a.deliveredAt < b.deliveredAt ? 1 : -1))
    : [];

  const studentDeliveryNotifications = isStudentViewer
    ? [...(currentStudent.workoutDeliveryNotifications || [])].sort((a, b) =>
        a.deliveredAt < b.deliveredAt ? 1 : -1
      )
    : [];

  // Automatic receipt acknowledgement when student device receives a newly delivered workout
  const ackedDeliveryIdsRef = useRef<Set<string>>(
    (() => {
      try {
        const raw = sessionStorage.getItem('tj_acked_delivery_ids_v1');
        if (raw) {
          const arr = JSON.parse(raw);
          if (Array.isArray(arr)) return new Set<string>(arr.filter((x) => typeof x === 'string'));
        }
      } catch {}
      return new Set<string>();
    })()
  );
  useEffect(() => {
    if (session?.r !== 'a' || !currentStudent?.id) return;
    const latestDelivery = currentStudent.lastWorkoutDelivery;
    if (!latestDelivery?.id || latestDelivery.studentReceivedAt) return;
    if (ackedDeliveryIdsRef.current.has(latestDelivery.id)) return;
    void acknowledgeStudentWorkoutDelivery(currentStudent.id, latestDelivery.id)
      .then((committed) => {
        setStore((prev) => (prev === committed ? prev : committed));
        ackedDeliveryIdsRef.current.add(latestDelivery.id);
        try {
          sessionStorage.setItem(
            'tj_acked_delivery_ids_v1',
            JSON.stringify(Array.from(ackedDeliveryIdsRef.current).slice(-50))
          );
        } catch {}
      })
      .catch((error) => {
        console.error('Falha ao confirmar o recebimento do treino pelo aluno:', error);
      });
  }, [session?.r, currentStudent?.id, currentStudent?.lastWorkoutDelivery?.id, currentStudent?.lastWorkoutDelivery?.studentReceivedAt]);

  // Browser Push & In-App notifications honoring student preferences (workout delivery, chat, financial)
  const notifiedKeysRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (session?.r !== 'a' || typeof window === 'undefined') {
      return;
    }

    const prefs = getStudentNotificationPreferences(currentStudent);
    const hasPermission =
      typeof Notification !== 'undefined' && Notification.permission === 'granted';

    if (prefs.workout.push) {
      const unreadDeliveries = (currentStudent.workoutDeliveryNotifications || []).filter(
        (dn) => !dn.readByStudent
      );
      if (unreadDeliveries.length > 0) {
        const newestDelivery = unreadDeliveries[0];
        const key = `delivery:${currentStudent.id}:${newestDelivery.id}`;
        if (!notifiedKeysRef.current.has(key)) {
          notifiedKeysRef.current.add(key);
          appToast(`Novo treino entregue: ${newestDelivery.summary}`, 'info');
          if (hasPermission) {
            void sendBrowserPushNotification(
              'Novo Treino Entregue!',
              `Seu treinador entregou: ${newestDelivery.summary}.`,
              key
            );
          }
        }
      } else {
        const unseenPubs = (currentStudent.weeks || []).filter(
          (w) => w.pub && w.pub > (currentStudent.seen || '')
        );
        if (unseenPubs.length > 0) {
          const latestPub = unseenPubs[unseenPubs.length - 1].pub || '';
          const key = `workout:${currentStudent.id}:${latestPub}`;
          if (!notifiedKeysRef.current.has(key)) {
            notifiedKeysRef.current.add(key);
            if (hasPermission) {
              void sendBrowserPushNotification(
                'Novo Treino Publicado!',
                `Seu treinador publicou ${unseenPubs.length} nova(s) semana(s) no seu mapa.`,
                key
              );
            }
          }
        }
      }
    }

    const dietPlan = currentStudent.dietPlan;
    const dietPushEnabled = prefs.diet?.push ?? true;
    if (dietPushEnabled && dietPlan?.published) {
      const todayIso = getLocalDateISO();
      const dailyDietEntryKey = `jc_diet_entry_notified:${currentStudent.id}:${todayIso}`;
      const legacyDailyDietKey = `jc_diet_daily_reminder:${currentStudent.id}:${todayIso}`;
      const legacyDeadlineKey = dietPlan.endDate
        ? `jc_diet_deadline:${currentStudent.id}:${dietPlan.endDate}:${todayIso}`
        : '';

      let alreadyNotifiedDietToday =
        notifiedKeysRef.current.has(dailyDietEntryKey) ||
        notifiedKeysRef.current.has(legacyDailyDietKey) ||
        (Boolean(legacyDeadlineKey) && notifiedKeysRef.current.has(legacyDeadlineKey));

      if (!alreadyNotifiedDietToday) {
        try {
          alreadyNotifiedDietToday = Boolean(
            window.localStorage.getItem(dailyDietEntryKey) ||
              window.localStorage.getItem(legacyDailyDietKey) ||
              (legacyDeadlineKey && window.localStorage.getItem(legacyDeadlineKey))
          );
        } catch {}
      }

      if (alreadyNotifiedDietToday) {
        notifiedKeysRef.current.add(dailyDietEntryKey);
      } else {
        notifiedKeysRef.current.add(dailyDietEntryKey);
        try {
          window.localStorage.setItem(dailyDietEntryKey, new Date().toISOString());
        } catch {}

        const hasUnseenPublishedDiet = Boolean(
          dietPlan.publishedAt && dietPlan.publishedAt !== currentStudent.dietPlanSeenAt
        );

        let daysRemaining: number | null = null;
        if (dietPlan.endDate) {
          const endMs = Date.parse(`${dietPlan.endDate}T12:00:00`);
          const todayMs = Date.parse(`${todayIso}T12:00:00`);
          if (Number.isFinite(endMs) && Number.isFinite(todayMs)) {
            const diff = Math.round((endMs - todayMs) / 86400000);
            if (diff >= 0 && diff <= 3) {
              daysRemaining = diff;
            }
          }
        }

        if (hasUnseenPublishedDiet) {
          const pushTag = `diet:${currentStudent.id}:${dietPlan.publishedAt}:${todayIso}`;
          appToast(`Nova dieta publicada: ${dietPlan.title || 'Plano Alimentar'}!`, 'success');
          if (hasPermission) {
            void sendBrowserPushNotification(
              'Nova Dieta Publicada!',
              `Seu treinador publicou um novo plano alimentar: ${dietPlan.title || 'Dieta'}. Toque para conferir.`,
              pushTag
            );
          }
        } else if (daysRemaining !== null) {
          const deadlineMsg =
            daysRemaining === 0
              ? `O prazo do seu plano alimentar "${dietPlan.title || 'Dieta'}" encerra hoje.`
              : `Faltam ${daysRemaining} dia(s) para o prazo do seu plano alimentar "${dietPlan.title || 'Dieta'}".`;
          appToast(deadlineMsg, 'info');
          if (hasPermission) {
            void sendBrowserPushNotification(
              daysRemaining === 0 ? 'Prazo da Dieta Vence Hoje' : 'Prazo da Dieta se Aproximando',
              deadlineMsg,
              dailyDietEntryKey
            );
          }
        } else {
          appToast(
            `Lembrete de Dieta: Seu plano alimentar "${dietPlan.title || 'Dieta'}" está disponível para acesso hoje!`,
            'info'
          );
        }
      }
    }

    if (hasPermission && prefs.chat.push) {
      const unreadCoachMsgs = chatMessages.filter(
        (m) => m.studentId === currentStudent.id && m.senderRole === 'c' && !m.readByStudent
      );
      if (unreadCoachMsgs.length > 0) {
        const newest = unreadCoachMsgs[unreadCoachMsgs.length - 1];
        const key = `chat:${newest.id}`;
        if (!notifiedKeysRef.current.has(key)) {
          notifiedKeysRef.current.add(key);
          void sendBrowserPushNotification(
            `Mensagem de ${newest.senderName}`,
            newest.text || 'Você recebeu uma nova mensagem no chat.',
            key
          );
        }
      }
    }

    if (hasPermission && prefs.financial.push && currentStudent.overdueMessage) {
      const key = `fin:${currentStudent.id}:${currentStudent.overdueMessage}`;
      if (!notifiedKeysRef.current.has(key)) {
        notifiedKeysRef.current.add(key);
        void sendBrowserPushNotification('Aviso Financeiro', currentStudent.overdueMessage, key);
      }
    }
  }, [session?.r, currentStudent, chatMessages]);

  // Real-time Coach notifications for new student registration requests & finished workouts
  useEffect(() => {
    if (session?.r !== 'c' || typeof window === 'undefined') {
      return;
    }

    const pendingList = store.pending || [];
    const newlyArrivedPending = pendingList.filter(
      (p) => p?.id && !notifiedKeysRef.current.has(`coach_pending:${p.id}`)
    );

    if (newlyArrivedPending.length > 0) {
      newlyArrivedPending.forEach((p) => {
        notifiedKeysRef.current.add(`coach_pending:${p.id}`);
      });

      if (newlyArrivedPending.length === 1) {
        const p = newlyArrivedPending[0];
        appToast(
          `Novo aluno solicitou cadastro: ${p.name} (${p.mod}). Aprove no sino de Notificações ou no Painel!`,
          'info'
        );
      } else {
        appToast(
          `${newlyArrivedPending.length} novas solicitações de cadastro de alunos aguardando aprovação!`,
          'info'
        );
      }

      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        newlyArrivedPending.forEach((p) => {
          void sendBrowserPushNotification(
            'Novo Cadastro de Aluno!',
            `${p.name} (@${p.user}) solicitou cadastro em ${p.mod}. Toque para aprovar.`,
            `pending:${p.id}`
          );
        });
      }
    }
  }, [session?.r, store.pending]);

  // Scheduled daily workout, meal, water & supplement push notifications
  useEffect(() => {
    if (session?.r !== 'a' || !currentStudent?.id || typeof window === 'undefined') {
      return;
    }

    const settings = getStudentMealNotificationSettings(currentStudent);
    const waterSettings = getStudentWaterReminderSettings(currentStudent);
    const suppSettings = getStudentSupplementReminderSettings(currentStudent);
    const workoutReminderSettings = getStudentWorkoutReminderSettings(currentStudent);

    const hasAnyMeal = settings.enabled && settings.reminders.length > 0;
    const hasAnyWater = waterSettings.enabled && waterSettings.reminders.length > 0;
    const hasAnySupp = suppSettings.enabled && suppSettings.reminders.length > 0;
    const hasWorkoutReminder =
      workoutReminderSettings.enabled && isValidReminderHHmm(workoutReminderSettings.time);

    if (!hasAnyMeal && !hasAnyWater && !hasAnySupp && !hasWorkoutReminder) {
      return;
    }

    const dispatchDueNotification = (
      storageKey: string,
      nowIso: string,
      payload: { title: string; body: string; tag: string }
    ) => {
      if (notifiedKeysRef.current.has(storageKey)) return;
      try {
        if (window.localStorage.getItem(storageKey)) {
          notifiedKeysRef.current.add(storageKey);
          return;
        }
      } catch {
        // Ignore storage access errors
      }

      notifiedKeysRef.current.add(storageKey);
      try {
        window.localStorage.setItem(storageKey, nowIso);
      } catch {
        // Ignore storage quota errors
      }

      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        void sendBrowserPushNotification(payload.title, payload.body, payload.tag).then(
          (sent) => {
            if (!sent) {
              appToast(`${payload.title} — ${payload.body}`, 'info');
            }
          }
        );
      } else {
        appToast(`${payload.title} — ${payload.body}`, 'info');
      }
    };

    const isTimeDueNow = (hhmm: string, nowMinutes: number): boolean => {
      const [hhStr, mmStr] = hhmm.split(':');
      const hh = Number(hhStr);
      const mm = Number(mmStr);
      if (!Number.isFinite(hh) || !Number.isFinite(mm)) return false;
      const slotMinutes = hh * 60 + mm;
      return nowMinutes >= slotMinutes && nowMinutes <= slotMinutes + 3;
    };

    const checkAndDispatchAllReminders = () => {
      const now = new Date();
      const nowIso = now.toISOString();
      const todayISO = getLocalDateISO(now);
      const nowMinutes = now.getHours() * 60 + now.getMinutes();

      if (hasAnyMeal) {
        settings.reminders.forEach((slot) => {
          if (!slot.enabled || !isTimeDueNow(slot.time, nowMinutes)) return;
          if (
            settings.onlyIfUnlogged !== false &&
            isMealSlotLoggedOnDate(currentStudent.mealLogs, todayISO, slot)
          ) {
            return;
          }
          const storageKey = `jc_meal_push_${currentStudent.id}_${todayISO}_${slot.id}_${slot.time}`;
          const payload = buildMealReminderNotificationPayload(currentStudent, slot, todayISO);
          dispatchDueNotification(storageKey, nowIso, payload);
        });
      }

      if (hasAnyWater) {
        const waterTargetMl = Number(currentStudent.waterTargetMl || 3000);
        const consumedWaterMl = Number(currentStudent.waterLogs?.[todayISO] || 0);
        const goalReached = waterTargetMl > 0 && consumedWaterMl >= waterTargetMl;
        waterSettings.reminders.forEach((slot) => {
          if (!slot.enabled || !isTimeDueNow(slot.time, nowMinutes)) return;
          if (waterSettings.onlyIfBelowTarget && goalReached) return;
          const storageKey = `jc_water_push_${currentStudent.id}_${todayISO}_${slot.id}_${slot.time}`;
          const payload = buildWaterReminderNotificationPayload(currentStudent, slot, todayISO);
          dispatchDueNotification(storageKey, nowIso, payload);
        });
      }

      if (hasAnySupp) {
        suppSettings.reminders.forEach((slot) => {
          if (!slot.enabled || !isTimeDueNow(slot.time, nowMinutes)) return;
          const storageKey = `jc_supp_push_${currentStudent.id}_${todayISO}_${slot.id}_${slot.time}`;
          const payload = buildSupplementReminderNotificationPayload(currentStudent, slot, todayISO);
          dispatchDueNotification(storageKey, nowIso, payload);
        });
      }

      if (hasWorkoutReminder) {
        const weekday = now.getDay();
        const isAllowedDay = workoutReminderSettings.daysOfWeek.includes(weekday);
        const alreadyTrained =
          workoutReminderSettings.onlyIfNotTrainedToday !== false &&
          hasStudentTrainedOnDate(currentStudent, todayISO);

        if (
          isAllowedDay &&
          !alreadyTrained &&
          isTimeDueNow(workoutReminderSettings.time, nowMinutes)
        ) {
          const storageKey = `jc_workout_daily_push_${currentStudent.id}_${todayISO}_${workoutReminderSettings.time}`;
          const payload = buildWorkoutReminderNotificationPayload(
            currentStudent,
            workoutReminderSettings,
            todayISO
          );
          dispatchDueNotification(storageKey, nowIso, payload);
        }
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        checkAndDispatchAllReminders();
      }
    };

    checkAndDispatchAllReminders();
    const timerId = window.setInterval(checkAndDispatchAllReminders, 20000);
    window.addEventListener('focus', checkAndDispatchAllReminders);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      window.clearInterval(timerId);
      window.removeEventListener('focus', checkAndDispatchAllReminders);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [session?.r, currentStudent]);

  // Page titles map
  const TITLES: Record<ViewType, string> = {
    inicio: 'Início',
    painel: 'Painel do Treinador',
    alunos: 'Alunos',
    per: session?.r === 'a' ? 'Meus Treinos' : 'Periodização',
    dieta: isStudentViewer ? 'Minha Dieta (Visão do Aluno)' : 'Prescrição de Dieta',
    evol: 'Evolução de Força',
    lib: 'Biblioteca de Exercícios',
    fin: 'Financeiro',
    marca: 'Marca e Logo',
    perfil: session?.r === 'c' ? 'Perfil do Aluno & Anamnese' : 'Meu Perfil',
    chat: isStudentViewer ? 'Chat com Treinador' : 'Chat com Alunos',
  };

  if (pendingAnamnesisAccess) {
    const storeMatch = store.students.find(
      (s) =>
        s.id === pendingAnamnesisAccess.studentId &&
        Boolean(s.anamnesis?.token) &&
        s.anamnesis?.token === pendingAnamnesisAccess.token
    );
    const directMatch =
      directAnamnesisStudent &&
      directAnamnesisStudent.id === pendingAnamnesisAccess.studentId &&
      Boolean(directAnamnesisStudent.anamnesis?.token) &&
      directAnamnesisStudent.anamnesis?.token === pendingAnamnesisAccess.token
        ? directAnamnesisStudent
        : null;
    const matchedAnamnesisStudent = storeMatch || directMatch;

    const clearAnamnesisParam = () => {
      setPendingAnamnesisAccess(null);
      setDirectAnamnesisStudent(null);
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('anamnese');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      } catch {}
    };

    if (matchedAnamnesisStudent) {
      return (
        <>
          <Suspense fallback={<ViewLoadingFallback />}>
            <AnamnesisForm
              standalone
              student={matchedAnamnesisStudent}
              teamName={store.name}
              teamLogoUrl={store.logo}
              onUpdateStore={applyStoreCommit}
              onSubmitted={(updated) => {
                if (updated) setDirectAnamnesisStudent(updated);
              }}
              onExitStandalone={clearAnamnesisParam}
            />
          </Suspense>
          <OfflineIndicator />
          <AppDialogHost />
        </>
      );
    }

    if (!hasSyncedServer && !anamnesisLookupDone) {
      return (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#080505] text-[#f2e8d2] p-6 text-center space-y-3">
          <div className="w-12 h-12 rounded-full border-2 border-[#d9ac3c] border-t-transparent animate-spin" />
          <p className="font-cinzel text-base font-bold text-[#d9ac3c]">
            Carregando formulário de anamnese...
          </p>
          <p className="text-xs text-[#ab9a86]">
            Buscando seus dados iniciais de acompanhamento
          </p>
        </div>
      );
    }

    return (
      <>
        <div className="min-h-dvh bg-[#080505] text-[#f2e8d2] flex items-center justify-center p-4">
          <div className="card-viking p-6 max-w-md w-full text-center space-y-4">
            <h2 className="font-cinzel text-lg font-bold text-[#d9ac3c]">
              Link de Anamnese Inválido ou Expirado
            </h2>
            <p className="text-xs text-[#ab9a86] leading-relaxed">
              Solicite ao seu treinador o envio de um novo link de anamnese ou acesse pelo seu perfil no aplicativo.
            </p>
            <button
              type="button"
              onClick={clearAnamnesisParam}
              className="min-h-[44px] w-full px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold cursor-pointer"
            >
              Voltar para o Aplicativo
            </button>
          </div>
        </div>
        <OfflineIndicator />
        <AppDialogHost />
      </>
    );
  }

  if (!session) {
    if (pendingDirectAccess) {
      return (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#080505] text-[#f2e8d2] p-6 text-center space-y-3">
          <div className="w-12 h-12 rounded-full border-2 border-[#d9ac3c] border-t-transparent animate-spin" />
          <p className="font-cinzel text-base font-bold text-[#d9ac3c]">
            Validando acesso direto...
          </p>
          <p className="text-xs text-[#ab9a86]">
            Salvando login no seu dispositivo
          </p>
        </div>
      );
    }
    return (
      <>
        <LoginView
          store={store}
          onUpdateStore={setStore}
          onLoginSuccess={handleLoginSuccess}
          teamLogoUrl={store.logo}
          teamName={store.name}
          initialMessage={loginMessage}
          hasSyncedServer={hasSyncedServer}
          syncStatus={syncStatus}
          onRefreshSync={handleRefreshSync}
        />
        <OfflineIndicator />
        <AppDialogHost />
      </>
    );
  }

  return (
    <div className="flex min-h-dvh bg-[#080505] text-[#f2e8d2]">
      {/* Sidebar */}
      <Sidebar
        currentView={currentView}
        session={session}
        teamName={store.name}
        logoUrl={store.logo}
        pendingCount={store.pending.length}
        unreadChatCount={unreadChatCount}
        collapsed={sidebarCollapsed}
        isOpenMobile={mobileOpen}
        onNavigate={navigateTo}
        onPreloadView={preloadView}
        onCloseMobile={() => setMobileOpen(false)}
        onLogout={handleLogout}
      />

      {/* Main Content Area */}
      <div
        className={`flex-1 min-w-0 transition-all duration-300 ${
          sidebarCollapsed ? 'md:ml-20' : 'md:ml-68'
        }`}
      >
        {/* Top Header */}
        <Header
          title={TITLES[currentView] || 'Team John Consultorias'}
          session={session}
          readOnlyMode={readOnlyMode}
          canNavigateBack={historyIndex > 0}
          canNavigateForward={historyIndex < historyStack.length - 1}
          pendingStudents={store.pending}
          workoutNotifications={unreadWorkoutNotifications}
          deliveryNotifications={coachDeliveryNotifications}
          studentDeliveryNotifications={studentDeliveryNotifications}
          studentOverdueMessage={isStudentViewer ? currentStudent.overdueMessage : undefined}
          unreadChatCount={unreadChatCount}
          isSyncing={isSyncing}
          hasPendingSync={syncStatus.hasPending}
          pendingSyncCount={syncStatus.pendingCount}
          lastSyncedAt={syncStatus.lastSyncedAt}
          syncPhase={syncStatus.phase}
          syncConnectionSource={syncStatus.connectionSource}
          quotaFootprint={quotaFootprint}
          updateAvailable={appUpdate.updateAvailable}
          applyingUpdate={appUpdate.applyingUpdate}
          onToggleSidebar={handleToggleSidebar}
          onNavigateBack={() => handleStepHistory(-1)}
          onNavigateForward={() => handleStepHistory(1)}
          onToggleReadOnly={() => {
            const nextReadOnly = !readOnlyMode;
            setReadOnlyMode(nextReadOnly);
            if (nextReadOnly) {
              navigateTo('inicio');
            } else if (currentView === 'inicio') {
              navigateTo('per');
            }
          }}
          onLogout={handleLogout}
          onOpenChat={() => navigateTo('chat')}
          onOpen1RMCalculator={() => {
            setCalculatorTab('1rm');
            setShow1RMCalculator(true);
          }}
          onOpenMacroDiet={() => {
            setMacroDietAutoFocusAi(false);
            setMacroDietInitialTab(currentStudent.dietPlan?.published ? 'dieta' : 'dia');
            setShowMacroDietModal(true);
          }}
          onOpenCoachDiet={() => {
            setPainelTab('dieta');
            navigateTo('dieta');
          }}
          onRefreshSync={handleRefreshSync}
          onOpenSyncDiagnostics={() => setShowSyncDiagnostics(true)}
          onApplyAppUpdate={() =>
            void applyAppUpdate(async () => {
              await Promise.all([flushPendingStoreSync(), flushPendingChatOutbox()]);
            })
          }
          onAcceptPending={handleAcceptPendingStudent}
          onRejectPending={handleRejectPendingStudent}
          onMarkWorkoutNotificationRead={(studentId, notifId) => {
            const committed = updateStudentInStore(
              studentId,
              (draft) => {
                draft.workoutNotifications = (draft.workoutNotifications || []).map((n) =>
                  n.id === notifId ? { ...n, readByCoach: true } : n
                );
              },
              { immediate: true }
            );
            setStore(committed);
          }}
          onMarkDeliveryNotificationRead={(studentId, noticeId) => {
            const committed = isStudentViewer
              ? markStudentWorkoutDeliverySeen(studentId, noticeId)
              : markCoachDeliveryNotificationRead(studentId, noticeId);
            setStore(committed);
          }}
          onOpenStudentWorkout={(studentId, weekIdx, tab) => {
            if (isStudentViewer) {
              const committed = markStudentWorkoutDeliverySeen(studentId);
              setStore(committed);
            }
            setWorkoutSheetConfig({ weekIndex: weekIdx, tab });
            navigateTo('per', studentId);
          }}
          onGoToPanel={() => {
            setPainelTab('geral');
            navigateTo('painel');
          }}
        />

        {/* View Main Wrapper */}
        <main
          className={`w-full px-3 py-3 sm:p-5 md:p-8 max-w-6xl mx-auto ${
            currentView === 'chat'
              ? 'pb-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:pb-4'
              : 'pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] md:pb-12'
          } space-y-3 sm:space-y-4 overflow-x-clip`}
        >
          {isStudentViewer && currentView === 'inicio' && (
            <section
              aria-label="Atalhos de IA, Dieta e Calculadoras"
              className="rounded-xl sm:rounded-2xl bg-[#150c0c] border border-[#3b1b18] p-1.5 sm:p-3"
            >
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setMacroDietInitialTab('dia');
                    setMacroDietAutoFocusAi(true);
                    setShowMacroDietModal(true);
                  }}
                  className="flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1 sm:gap-2.5 px-2 py-2 sm:px-3 sm:py-2.5 min-h-[52px] sm:min-h-[48px] rounded-lg sm:rounded-xl bg-gradient-to-br from-[#12261c] to-[#17110f] border border-[#34d399]/70 hover:border-[#34d399] text-center sm:text-left transition-colors cursor-pointer min-w-0 shadow-sm"
                >
                  <span className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg bg-[#34d399]/20 border border-[#34d399]/50 flex items-center justify-center shrink-0">
                    <Mic className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#34d399]" />
                  </span>
                  <div className="min-w-0 w-full sm:flex-1">
                    <strong className="text-[11px] sm:text-xs font-bold text-[#34d399] block truncate">
                      Falar o que Comi (IA)
                    </strong>
                    <span className="hidden sm:block text-[11px] text-[#ab9a86] truncate">
                      Fale ou digite p/ somar no dia
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMacroDietAutoFocusAi(false);
                    setMacroDietInitialTab(currentStudent.dietPlan?.published ? 'dieta' : 'dia');
                    setShowMacroDietModal(true);
                  }}
                  className="flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1 sm:gap-2.5 px-2 py-2 sm:px-3 sm:py-2.5 min-h-[52px] sm:min-h-[48px] rounded-lg sm:rounded-xl bg-[#1c1110] border border-[#34d399]/40 hover:border-[#34d399] hover:bg-[#211513] text-center sm:text-left transition-colors cursor-pointer min-w-0"
                >
                  <span className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg bg-[#34d399]/15 border border-[#34d399]/40 flex items-center justify-center shrink-0">
                    <Utensils className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#34d399]" />
                  </span>
                  <div className="min-w-0 w-full sm:flex-1">
                    <div className="flex items-center justify-center sm:justify-start gap-1.5">
                      <strong className="text-[11px] sm:text-xs font-bold text-[#f2e8d2] block truncate">
                        <span className="sm:hidden">Dieta & Macros</span>
                        <span className="hidden sm:inline">Minha Dieta & Consumo</span>
                      </strong>
                      {currentStudent.dietPlan?.published && (
                        <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/50 text-[9px] font-bold text-emerald-300 shrink-0">
                          {currentStudent.dietPlan.publishedAt &&
                          currentStudent.dietPlan.publishedAt !== currentStudent.dietPlanSeenAt
                            ? 'Nova'
                            : 'Prescrita'}
                        </span>
                      )}
                    </div>
                    <span className="hidden sm:block text-[11px] text-[#ab9a86] truncate tabular-nums">
                      {(() => {
                        const todayStr = new Date().toLocaleDateString('en-CA');
                        const todayKcal = (currentStudent.mealLogs || [])
                          .filter((m) => m.date === todayStr)
                          .flatMap((m) => m.items || [])
                          .reduce((acc, it) => acc + (Number(it.kcal) || 0), 0);
                        if (currentStudent.macroGoal) {
                          return `Hoje: ${todayKcal} / ${currentStudent.macroGoal.calories} kcal`;
                        }
                        if (todayKcal > 0) {
                          return `Hoje: ${todayKcal} kcal registradas`;
                        }
                        return 'Ver cardápio e consumo diário';
                      })()}
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCalculatorTab('1rm');
                    setShow1RMCalculator(true);
                  }}
                  className="flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1 sm:gap-3 px-2 py-2 sm:px-3.5 sm:py-2.5 min-h-[50px] sm:min-h-[46px] rounded-lg sm:rounded-xl bg-[#1c1110] border border-[#d9ac3c]/50 hover:border-[#d9ac3c] hover:bg-[#211513] text-center sm:text-left transition-colors cursor-pointer min-w-0"
                >
                  <span className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg bg-[#d9ac3c]/15 border border-[#d9ac3c]/40 flex items-center justify-center shrink-0">
                    <Calculator className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#d9ac3c]" />
                  </span>
                  <div className="min-w-0 w-full sm:flex-1">
                    <strong className="text-[11px] sm:text-xs font-bold text-[#f2e8d2] block truncate">
                      <span className="sm:hidden">1RM & RPE</span>
                      <span className="hidden sm:inline">Calculadora 1RM & RPE</span>
                    </strong>
                    <span className="hidden sm:block text-[11px] text-[#ab9a86] truncate">
                      Estimar 1RM e consultar matriz Reps × RPE
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCalculatorTab('plates');
                    setShow1RMCalculator(true);
                  }}
                  className="flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1 sm:gap-3 px-2 py-2 sm:px-3.5 sm:py-2.5 min-h-[50px] sm:min-h-[46px] rounded-lg sm:rounded-xl bg-[#1c1110] border border-[#6fa8bf]/50 hover:border-[#6fa8bf] hover:bg-[#211513] text-center sm:text-left transition-colors cursor-pointer min-w-0"
                >
                  <span className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg bg-[#6fa8bf]/15 border border-[#6fa8bf]/40 flex items-center justify-center shrink-0">
                    <Disc className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#6fa8bf]" />
                  </span>
                  <div className="min-w-0 w-full sm:flex-1">
                    <strong className="text-[11px] sm:text-xs font-bold text-[#f2e8d2] block truncate">
                      <span className="sm:hidden">% & Anilhas</span>
                      <span className="hidden sm:inline">Calculadora %1RM & Anilhas</span>
                    </strong>
                    <span className="hidden sm:block text-[11px] text-[#ab9a86] truncate">
                      Calcular carga por % e anilhas na barra
                    </span>
                  </div>
                </button>
              </div>
            </section>
          )}

          <ViewErrorBoundary viewKey={currentView}>
            <Suspense fallback={<ViewLoadingFallback />}>
              <div key={currentView} className="animate-view-enter">
            {currentView === 'painel' && (
              <PainelView
                store={store}
                activeTab={painelTab}
                onChangeTab={setPainelTab}
                onSelectStudent={(id, view) => navigateTo(view, id)}
                onOpenWorkoutSheet={(studentId, weekIdx, tab) => {
                  setWorkoutSheetConfig({
                    weekIndex: weekIdx,
                    tab,
                  });
                  navigateTo('per', studentId);
                }}
                onAcceptPending={handleAcceptPendingStudent}
                onRejectPending={handleRejectPendingStudent}
                onEditStudent={(s) => {
                  setPendingEditStudentId(s.id);
                  navigateTo('alunos', s.id);
                }}
                onDeleteStudent={async (id) => {
                  const confirmed = await appConfirm(
                    'Deseja realmente remover este aluno? Todos os treinos serão apagados.',
                    { title: 'Remover Aluno', confirmLabel: 'Remover', danger: true }
                  );
                  if (confirmed) {
                    const committed = deleteStudentFromStore(id);
                    setStore(committed);
                    if (selectedStudentId === id) {
                      setSelectedStudentId(committed.students[0]?.id || null);
                    }
                  }
                }}
                onUpdatePhoto={(id, file) => {
                  void compressImageToDataUrl(file, {
                    maxDimension: 320,
                    quality: 0.85,
                    preferredFormat: 'auto',
                  })
                    .then((compressed) => {
                      const committed = updateStudentInStore(id, (st) => {
                        st.photo = compressed;
                      });
                      setStore(committed);
                    })
                    .catch((err: any) => {
                      appToast(err?.message || 'Não foi possível processar esta imagem.', 'error');
                    });
                }}
                onNavigateToFinancial={() => navigateTo('fin')}
                onUpdateStore={applyStoreCommit}
              />
            )}

            {currentView === 'dieta' && (
              isStudentViewer ? (
                <div className="space-y-4 animate-fade-in">
                  <div className="p-4 rounded-2xl bg-gradient-to-r from-[#0e2117] to-[#150c0c] border border-[#34d399]/60 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 block">
                        Modo Aluno · Visualização da Dieta
                      </span>
                      <strong className="text-sm font-bold text-[#f2e8d2] block">
                        Visualizando como {currentStudent.name}
                      </strong>
                    </div>
                    {session?.r === 'c' && (
                      <button
                        type="button"
                        onClick={() => setReadOnlyMode(false)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 text-xs font-bold text-[#d9ac3c] cursor-pointer hover:border-[#d9ac3c]"
                      >
                        Voltar para Prescrição do Treinador
                      </button>
                    )}
                  </div>
                  <MealMonitor
                    store={store}
                    student={currentStudent}
                    onUpdateStore={applyStoreCommit}
                    onOpenCalculator={() => {
                      setMacroDietInitialTab('dia');
                      setShowMacroDietModal(true);
                    }}
                    readOnly={session?.r === 'c' && readOnlyMode}
                    previewMode={session?.r === 'c' && readOnlyMode}
                    initialMonitorTab="dieta"
                  />
                </div>
              ) : (
                <div className="space-y-4 animate-fade-in">
                  <CoachNutritionSection
                    store={store}
                    onUpdateStore={applyStoreCommit}
                  />
                </div>
              )
            )}

            {currentView === 'alunos' && (
              <AlunosView
                store={store}
                readOnly={readOnlyMode}
                initialEditStudentId={pendingEditStudentId}
                onClearInitialEditStudentId={() => setPendingEditStudentId(null)}
                onUpdateStore={applyStoreCommit}
                onSelectStudent={(id, view) => navigateTo(view, id)}
              />
            )}

            {currentView === 'per' && (
              <PeriodizacaoView
                store={store}
                student={currentStudent}
                readOnly={readOnlyMode}
                viewerRole={session?.r === 'a' ? 'a' : 'c'}
                onUpdateStore={applyStoreCommit}
                onSelectStudentId={(id) => setSelectedStudentId(id)}
                onTriggerRestTimer={(seconds) => {
                  primeRestTimerAudio();
                  setRestTargetTime(Date.now() + seconds * 1000);
                }}
                onOpenVideoPlayer={(name, fallbackUrl) =>
                  openMediaModal(name, 'video_player', fallbackUrl)
                }
                onOpenVideoEdit={(name) => openMediaModal(name, 'video_edit')}
                onOpenImageZoom={(name) => openMediaModal(name, 'zoom')}
                initialWorkoutConfig={workoutSheetConfig}
                onClearWorkoutConfig={() => setWorkoutSheetConfig(null)}
                onOpenChatWithExercise={(ref) => {
                  setChatExerciseRef(ref);
                  navigateTo('chat');
                }}
              />
            )}

            {currentView === 'evol' && (
              <EvolucaoView
                store={store}
                student={currentStudent}
                readOnly={readOnlyMode}
                onUpdateStore={applyStoreCommit}
                onSelectStudentId={(id) => setSelectedStudentId(id)}
              />
            )}

            {currentView === 'lib' && (
              <BibliotecaView
                store={store}
                readOnly={readOnlyMode}
                onUpdateStore={applyStoreCommit}
                onOpenVideoPlayer={(name) => openMediaModal(name, 'video_player')}
                onOpenVideoEdit={(name) => openMediaModal(name, 'video_edit')}
                onOpenImageZoom={(name) => openMediaModal(name, 'zoom')}
              />
            )}

            {currentView === 'fin' && (
              <FinanceiroView store={store} onUpdateStore={applyStoreCommit} />
            )}

            {currentView === 'marca' && (
              <MarcaView store={store} onUpdateStore={applyStoreCommit} />
            )}

            {currentView === 'inicio' && (
              <InicioView
                store={store}
                student={currentStudent}
                onUpdateStore={applyStoreCommit}
                onOpenWorkoutSheet={(weekIdx, tab, singleExercise, exIdx, simplifiedPresentation) => {
                  setWorkoutSheetConfig({
                    weekIndex: weekIdx,
                    tab,
                    singleExerciseMode: simplifiedPresentation ? true : singleExercise,
                    initialExerciseIndex: exIdx,
                    simplifiedPresentation,
                  });
                  navigateTo('per');
                }}
                onOpenVideoPlayer={(name, fallbackUrl) =>
                  openMediaModal(name, 'video_player', fallbackUrl)
                }
                onOpenImageZoom={(name) => openMediaModal(name, 'zoom')}
                onTriggerRestTimer={(seconds) => {
                  primeRestTimerAudio();
                  setRestTargetTime(Date.now() + seconds * 1000);
                }}
                onOpenChatWithExercise={(ref) => {
                  setChatExerciseRef(ref);
                  navigateTo('chat');
                }}
                onNavigateToPeriodizacao={() => {
                  setWorkoutSheetConfig({ weekIndex: -1, tab: '', viewMode: 'mapa' });
                  navigateTo('per');
                }}
                onOpenDiet={() => {
                  setMacroDietInitialTab(currentStudent.dietPlan?.published ? 'dieta' : 'dia');
                  setShowMacroDietModal(true);
                }}
              />
            )}

            {currentView === 'perfil' && (
              <PerfilView
                store={store}
                student={currentStudent}
                readOnly={readOnlyMode}
                isCoachPreview={session?.r === 'c' && readOnlyMode}
                viewerRole={isStudentViewer ? 'a' : 'c'}
                onSelectStudentId={(id) => setSelectedStudentId(id)}
                onUpdateStore={applyStoreCommit}
                onLogout={handleLogout}
              />
            )}

            {currentView === 'chat' && (
              <ChatView
                store={store}
                student={currentStudent}
                messages={chatMessages}
                viewerRole={isStudentViewer ? 'a' : 'c'}
                onSelectStudentId={(id) => setSelectedStudentId(id)}
                initialExerciseRef={chatExerciseRef}
                onClearInitialExerciseRef={() => setChatExerciseRef(null)}
                hasTopQuickBar={false}
              />
            )}
              </div>
            </Suspense>
          </ViewErrorBoundary>
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <MobileNav
        currentView={currentView}
        session={session}
        unreadChatCount={unreadChatCount}
        onNavigate={navigateTo}
        onPreloadView={preloadView}
      />

      {/* Floating Rest Timer Bar */}
      <RestTimer
        targetEndTime={restTargetTime}
        onClear={() => setRestTargetTime(null)}
        onAdjustSeconds={(delta) =>
          setRestTargetTime((prev) =>
            prev ? Math.max(Date.now() + 5000, prev + delta * 1000) : null
          )
        }
      />


      {/* Powerlifting 1RM, RPE & Plates Calculator Modal */}
      {show1RMCalculator && (
        <Suspense fallback={null}>
          <Powerlifting1RMCalculatorModal
            isOpen={show1RMCalculator}
            student={currentStudent}
            initialTab={calculatorTab}
            onClose={() => setShow1RMCalculator(false)}
            onApplyRM={(liftName, calculatedRm) => {
              const committed = updateStudentInStore(currentStudent.id, (st) => {
                st.rm = st.rm || {};
                st.rm[liftName] = calculatedRm;
              });
              setStore(committed);
            }}
          />
        </Suspense>
      )}

      {/* Diet & Macro Calculator Modal */}
      {showMacroDietModal && (
        <Suspense fallback={null}>
          <MacroDietModal
            isOpen={showMacroDietModal}
            store={store}
            student={currentStudent}
            onUpdateStore={applyStoreCommit}
            onClose={() => {
              setShowMacroDietModal(false);
              setMacroDietAutoFocusAi(false);
            }}
            readOnly={session?.r === 'c' && readOnlyMode}
            initialMonitorTab={macroDietInitialTab}
            autoFocusAiLogger={macroDietAutoFocusAi}
          />
        </Suspense>
      )}

      {/* Exercise Media Modal */}
      <MediaModal
        type={mediaType}
        exercise={selectedMediaExercise}
        student={currentStudent}
        onClose={() => {
          setMediaType(null);
          setSelectedMediaExercise(null);
        }}
        onUpdateExercise={handleUpdateExerciseLibraryItem}
      />

      {/* Blocked Student Overlay (mounted at App root so view errors never bypass the lock) */}
      {session && session.r === 'a' && currentStudent.blocked && (
        <div className="fixed inset-0 z-[70] bg-black/95 backdrop-blur-md flex items-center justify-center p-4">
          <div className="card-viking p-6 sm:p-8 max-w-md w-full max-h-[90dvh] overflow-y-auto text-center space-y-4 border-[#c0261c] bg-[#1a0808] shadow-2xl animate-fade-in">
            <div className="w-16 h-16 rounded-full bg-[#c0261c]/20 border border-[#c0261c] flex items-center justify-center mx-auto text-2xl font-bold">
              🔒
            </div>
            <h2 className="font-cinzel text-xl font-bold text-[#f2e8d2]">
              Acesso Temporariamente Bloqueado
            </h2>
            <p className="text-xs text-[#ab9a86] leading-relaxed">
              Seu acesso aos treinos foi temporariamente suspenso devido a uma pendência financeira em aberto. Entre em contato com seu treinador para regularizar o pagamento e desbloquear seu perfil.
            </p>
            {currentStudent.overdueMessage && (
              <div className="p-3 rounded-xl bg-[#211312] border border-[#c0261c]/50 text-xs text-[#f87171] italic">
                "{currentStudent.overdueMessage}"
              </div>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="w-full py-3 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#f2e8d2] font-bold text-xs hover:border-[#d9ac3c] cursor-pointer"
            >
              Sair / Trocar Conta
            </button>
          </div>
        </div>
      )}

      {session?.r === 'a' &&
        currentStudent.id === session.id &&
        currentStudent.mustChangePassword && (
          <ForceChangePasswordModal
            student={currentStudent}
            teamName={store.name}
            onCompleted={(updatedStore) => applyStoreCommit(updatedStore)}
            onLogout={handleLogout}
          />
        )}

      {session?.r !== 'a' && (
        <SyncDiagnosticsModal
          isOpen={showSyncDiagnostics}
          onClose={() => setShowSyncDiagnostics(false)}
          onRefreshStore={() => {
            void refreshStoreFromServer(setStore, { force: true });
          }}
        />
      )}

      <OfflineIndicator restTargetTime={restTargetTime} />
      <AppDialogHost />
    </div>
  );
}
