import { registerSW } from 'virtual:pwa-register';

export interface AppUpdateState {
  updateAvailable: boolean;
  applyingUpdate: boolean;
  offlineReady: boolean;
  checking: boolean;
  lastCheckedAt: string | null;
}

const UPDATE_CHECK_MIN_INTERVAL_MS = 60_000;
const PERIODIC_CHECK_MS = 10 * 60 * 1000;
const PRELOAD_RELOAD_GUARD_KEY = 'tj_preload_reload_at';

let swRegistration: ServiceWorkerRegistration | null = null;
let updateSwFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
let initialized = false;
let lastCheckTimestamp = 0;

let state: AppUpdateState = {
  updateAvailable: false,
  applyingUpdate: false,
  offlineReady: false,
  checking: false,
  lastCheckedAt: null,
};

const listeners = new Set<(s: AppUpdateState) => void>();

const setState = (patch: Partial<AppUpdateState>) => {
  state = { ...state, ...patch };
  listeners.forEach((cb) => {
    try {
      cb(state);
    } catch {}
  });
};

export const getAppUpdateState = (): AppUpdateState => state;

export const subscribeToAppUpdateState = (listener: (s: AppUpdateState) => void) => {
  listeners.add(listener);
  try {
    listener(state);
  } catch {}
  return () => {
    listeners.delete(listener);
  };
};

export const checkForAppUpdate = async (force = false): Promise<boolean> => {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return false;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return state.updateAvailable;
  }
  const now = Date.now();
  if (!force && now - lastCheckTimestamp < UPDATE_CHECK_MIN_INTERVAL_MS) {
    return state.updateAvailable;
  }
  lastCheckTimestamp = now;
  setState({ checking: true });

  try {
    const reg =
      swRegistration || (await navigator.serviceWorker.getRegistration('/')) || null;
    if (reg) {
      swRegistration = reg;
      if (reg.waiting) {
        setState({
          updateAvailable: true,
          checking: false,
          lastCheckedAt: new Date().toISOString(),
        });
        return true;
      }
      await reg.update();
      const hasWaitingOrInstalling = Boolean(reg.waiting || reg.installing);
      setState({
        updateAvailable: state.updateAvailable || Boolean(reg.waiting),
        checking: false,
        lastCheckedAt: new Date().toISOString(),
      });
      return hasWaitingOrInstalling || state.updateAvailable;
    }
  } catch {
    // Ignore transient network errors when checking SW update
  }

  setState({ checking: false, lastCheckedAt: new Date().toISOString() });
  return state.updateAvailable;
};

export const applyAppUpdate = async (beforeReload?: () => Promise<void> | void) => {
  if (state.applyingUpdate) return;
  setState({ applyingUpdate: true });

  try {
    if (beforeReload) {
      await Promise.race([
        Promise.resolve(beforeReload()),
        new Promise((resolve) => window.setTimeout(resolve, 2500)),
      ]);
    }
  } catch {}

  try {
    if (updateSwFn) {
      await updateSwFn(true);
      // Fallback reload if controllerchange doesn't reload within 1.5s
      window.setTimeout(() => {
        window.location.reload();
      }, 1500);
      return;
    }
  } catch {}

  window.location.reload();
};

export const initAppUpdater = () => {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  // Recover smoothly from stale dynamic chunk errors after a fresh deployment
  window.addEventListener('vite:preloadError', (event) => {
    try {
      const lastReloadRaw = sessionStorage.getItem(PRELOAD_RELOAD_GUARD_KEY);
      const lastReload = lastReloadRaw ? Number(lastReloadRaw) : 0;
      if (!Number.isFinite(lastReload) || Date.now() - lastReload > 30_000) {
        event.preventDefault();
        sessionStorage.setItem(PRELOAD_RELOAD_GUARD_KEY, String(Date.now()));
        window.location.reload();
      }
    } catch {
      window.location.reload();
    }
  });

  if (!('serviceWorker' in navigator)) return;

  if (import.meta.env.PROD) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing || !state.applyingUpdate) return;
      refreshing = true;
      window.location.reload();
    });

    updateSwFn = registerSW({
      immediate: true,
      onNeedRefresh() {
        setState({ updateAvailable: true });
      },
      onOfflineReady() {
        setState({ offlineReady: true });
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        swRegistration = registration;
        if (registration.waiting) {
          setState({ updateAvailable: true });
        }
        window.setInterval(() => {
          if (document.visibilityState === 'visible') {
            void checkForAppUpdate(false);
          }
        }, PERIODIC_CHECK_MS);
      },
    });

    const handleResumeCheck = () => {
      if (document.visibilityState === 'visible') {
        void checkForAppUpdate(false);
      }
    };
    document.addEventListener('visibilitychange', handleResumeCheck);
    window.addEventListener('online', () => {
      void checkForAppUpdate(false);
    });
    window.addEventListener('focus', () => {
      void checkForAppUpdate(false);
    });
  } else {
    void (async () => {
      try {
        const hadController = Boolean(navigator.serviceWorker.controller);
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(
            keys
              .filter((k) => k.includes('workbox') || k.includes('vite-pwa'))
              .map((k) => caches.delete(k))
          );
        }
        if (hadController && regs.length > 0 && !sessionStorage.getItem('tj_dev_sw_cleaned')) {
          sessionStorage.setItem('tj_dev_sw_cleaned', '1');
          window.location.reload();
        }
      } catch {
        // Ignore cleanup errors
      }
    })();
  }
};
