import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initAppUpdater } from './utils/appUpdater';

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

initAppUpdater();

createRoot(document.getElementById('root')!).render(<App />);
