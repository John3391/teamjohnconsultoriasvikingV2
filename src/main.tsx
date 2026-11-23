import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Capture beforeinstallprompt early in case the browser emits it before React mounts
declare global {
  interface Window {
    __tjDeferredInstallPrompt?: Event | null;
  }
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.__tjDeferredInstallPrompt = e;
});

if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    registerSW({
      immediate: true,
      onOfflineReady() {
        // Offline shell cached cleanly
      },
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
}

createRoot(document.getElementById('root')!).render(<App />);
