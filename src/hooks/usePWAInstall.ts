import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isIOSSafari, setIsIOSSafari] = useState(false);

  useEffect(() => {
    const checkStandalone = () => {
      const standaloneMedia = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
      const iosStandalone =
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      return standaloneMedia || iosStandalone;
    };

    setIsInstalled(checkStandalone());

    const ua = window.navigator.userAgent || '';
    const lowerUa = ua.toLowerCase();
    const iosDevice =
      /iphone|ipad|ipod/.test(lowerUa) ||
      (lowerUa.includes('macintosh') && navigator.maxTouchPoints > 1);
    const androidDevice = /android/.test(lowerUa);
    const isSafari =
      iosDevice && /safari/.test(lowerUa) && !/crios|fxios|edgios|opios|fban|fbav|instagram|whatsapp/.test(lowerUa);

    setIsIOS(iosDevice);
    setIsAndroid(androidDevice);
    setIsIOSSafari(isSafari);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    const mql = window.matchMedia?.('(display-mode: standalone)');
    const handleDisplayChange = () => {
      if (checkStandalone()) {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    mql?.addEventListener?.('change', handleDisplayChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      mql?.removeEventListener?.('change', handleDisplayChange);
    };
  }, []);

  const install = useCallback(async () => {
    if (!deferredPrompt) return false;
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [deferredPrompt]);

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isIOSSafari,
    isAndroid,
    install,
  };
}
