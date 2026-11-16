import { useState, useEffect, useCallback } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const detectMobileEnvironment = () => {
  if (typeof navigator === 'undefined') {
    return {
      isIOS: false,
      isAndroid: false,
      isIOSNonSafari: false,
      isInAppBrowser: false,
    };
  }
  const ua = navigator.userAgent || '';
  const isIPadOS =
    navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1;
  const isIOS =
    (/iPad|iPhone|iPod/.test(ua) || isIPadOS) &&
    !(window as unknown as { MSStream?: unknown }).MSStream;
  const isAndroid = /Android/i.test(ua);
  const isIOSNonSafari = isIOS && /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);
  const isInAppBrowser =
    /FBAN|FBAV|Instagram|WhatsApp|Line|MicroMessenger|wv\)/i.test(ua);

  return {
    isIOS,
    isAndroid,
    isIOSNonSafari,
    isInAppBrowser,
  };
};

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => (window.__tjDeferredInstallPrompt as BeforeInstallPromptEvent | undefined) || null
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      (window.navigator as { standalone?: boolean }).standalone === true
    );
  });
  const [env, setEnv] = useState(detectMobileEnvironment);

  useEffect(() => {
    const checkStandalone = () =>
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      (window.navigator as { standalone?: boolean }).standalone === true;

    setIsInstalled(checkStandalone());
    setEnv(detectMobileEnvironment());

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsInstalled(true);
        setDeferredPrompt(null);
        window.__tjDeferredInstallPrompt = null;
      }
    };

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      window.__tjDeferredInstallPrompt = e;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      window.__tjDeferredInstallPrompt = null;
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    mediaQuery.addEventListener?.('change', handleDisplayChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
      mediaQuery.removeEventListener?.('change', handleDisplayChange);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    const promptEvt =
      deferredPrompt ||
      (window.__tjDeferredInstallPrompt as BeforeInstallPromptEvent | undefined) ||
      null;
    if (!promptEvt) return false;

    await promptEvt.prompt();
    const { outcome } = await promptEvt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      window.__tjDeferredInstallPrompt = null;
      return true;
    }
    return false;
  }, [deferredPrompt]);

  return {
    canInstall: Boolean(deferredPrompt),
    isInstalled,
    isIOS: env.isIOS,
    isAndroid: env.isAndroid,
    isIOSNonSafari: env.isIOSNonSafari,
    isInAppBrowser: env.isInAppBrowser,
    promptInstall,
  };
}
