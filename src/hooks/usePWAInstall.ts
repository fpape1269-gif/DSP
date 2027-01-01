import { useCallback, useEffect, useState } from 'react';
import { isInAppBrowser } from '../lib/firebase';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

// Module-level store so `beforeinstallprompt` is captured even if it fires
// before React mounts Header or AuthScreen (e.g., during initial Firebase loading).
let initialized = false;
let storedPrompt: BeforeInstallPromptEvent | null = null;
let storedInstalled = false;
const listeners = new Set<() => void>();

function checkStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const matchesStandalone = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  const matchesMinimal = window.matchMedia?.('(display-mode: minimal-ui)').matches ?? false;
  const iosStandalone =
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return matchesStandalone || matchesMinimal || iosStandalone;
}

function notifyListeners(): void {
  listeners.forEach((listener) => listener());
}

export function initPWAInstallListener(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  storedInstalled = checkStandaloneMode();

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    storedPrompt = e as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    storedInstalled = true;
    storedPrompt = null;
    notifyListeners();
  });

  const mql = window.matchMedia?.('(display-mode: standalone)');
  mql?.addEventListener?.('change', () => {
    if (checkStandaloneMode()) {
      storedInstalled = true;
      storedPrompt = null;
      notifyListeners();
    }
  });
}

export function usePWAInstall() {
  const [, setTick] = useState(0);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isIOSSafari, setIsIOSSafari] = useState(false);
  const [inApp, setInApp] = useState(false);

  useEffect(() => {
    initPWAInstallListener();

    const ua = window.navigator.userAgent || '';
    const lowerUa = ua.toLowerCase();
    const iosDevice =
      /iphone|ipad|ipod/.test(lowerUa) ||
      (lowerUa.includes('macintosh') && navigator.maxTouchPoints > 1);
    const androidDevice = /android/.test(lowerUa);
    const isSafari =
      iosDevice &&
      /safari/.test(lowerUa) &&
      !/crios|fxios|edgios|opios|fban|fbav|instagram|whatsapp/.test(lowerUa);

    setIsIOS(iosDevice);
    setIsAndroid(androidDevice);
    setIsIOSSafari(isSafari);
    setInApp(isInAppBrowser());

    const rerender = () => setTick((t) => t + 1);
    listeners.add(rerender);
    return () => {
      listeners.delete(rerender);
    };
  }, []);

  const install = useCallback(async () => {
    const promptEvent = storedPrompt;
    if (!promptEvent) return false;
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      storedPrompt = null;
      if (outcome === 'accepted') {
        storedInstalled = true;
      }
      notifyListeners();
      return outcome === 'accepted';
    } catch {
      return false;
    }
  }, []);

  return {
    isInstallable: Boolean(storedPrompt),
    isInstalled: storedInstalled,
    isIOS,
    isIOSSafari,
    isAndroid,
    isInAppBrowser: inApp,
    install,
  };
}
