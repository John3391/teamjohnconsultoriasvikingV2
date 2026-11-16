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
  registerSW({
    immediate: true,
    onOfflineReady() {
      // Offline shell cached cleanly
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
