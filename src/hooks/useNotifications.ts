import { useCallback, useEffect, useState } from 'react';

export type NotificationPermissionState = 'default' | 'granted' | 'denied' | 'unsupported';

const STORAGE_KEY = 'dsp_dasp_notifications_enabled';

function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

function readPermission(): NotificationPermissionState {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

function readStoredEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeStoredEnabled(value: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, value ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

function getIconUrl(): string {
  const base = import.meta.env.BASE_URL || '/';
  return `${base.endsWith('/') ? base : `${base}/`}pwa-192x192.png`;
}

export async function showAppNotification(
  title: string,
  body: string,
  tag = 'dsp-dasp',
): Promise<boolean> {
  if (
    !isNotificationSupported() ||
    Notification.permission !== 'granted' ||
    !readStoredEnabled()
  ) {
    return false;
  }

  const icon = getIconUrl();
  const options: NotificationOptions = {
    body,
    icon,
    badge: icon,
    tag,
  };

  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration && typeof registration.showNotification === 'function') {
        await registration.showNotification(title, options);
        return true;
      }
    }
  } catch {
    // Fallback to window Notification constructor below
  }

  try {
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}

export function useNotifications() {
  const [permission, setPermission] = useState<NotificationPermissionState>(() => readPermission());
  const [storedEnabled, setStoredEnabled] = useState<boolean>(() => readStoredEnabled());
  const [requesting, setRequesting] = useState(false);

  const supported = permission !== 'unsupported';
  const enabled = supported && permission === 'granted' && storedEnabled;

  // Keep permission state in sync if the user changes it in browser settings
  useEffect(() => {
    if (!isNotificationSupported()) return;

    const syncPermission = () => {
      const next = Notification.permission;
      setPermission(next);
      if (next !== 'granted' && readStoredEnabled()) {
        writeStoredEnabled(false);
        setStoredEnabled(false);
      }
    };

    window.addEventListener('focus', syncPermission);
    document.addEventListener('visibilitychange', syncPermission);
    return () => {
      window.removeEventListener('focus', syncPermission);
      document.removeEventListener('visibilitychange', syncPermission);
    };
  }, []);

  const requestAndEnable = useCallback(async (): Promise<NotificationPermissionState> => {
    if (!isNotificationSupported()) {
      setPermission('unsupported');
      return 'unsupported';
    }

    setRequesting(true);
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === 'granted') {
        writeStoredEnabled(true);
        setStoredEnabled(true);
        await showAppNotification(
          'DSP DASP',
          'Les notifications sont maintenant autorisées sur cet appareil.',
          'dsp-dasp-enabled',
        );
      } else {
        writeStoredEnabled(false);
        setStoredEnabled(false);
      }
      return result;
    } catch {
      const current = readPermission();
      setPermission(current);
      return current;
    } finally {
      setRequesting(false);
    }
  }, []);

  const setEnabled = useCallback(
    async (next: boolean): Promise<NotificationPermissionState> => {
      if (!isNotificationSupported()) {
        setPermission('unsupported');
        return 'unsupported';
      }

      if (!next) {
        writeStoredEnabled(false);
        setStoredEnabled(false);
        return Notification.permission;
      }

      const current = Notification.permission;
      setPermission(current);

      if (current === 'granted') {
        writeStoredEnabled(true);
        setStoredEnabled(true);
        return 'granted';
      }

      if (current === 'denied') {
        writeStoredEnabled(false);
        setStoredEnabled(false);
        return 'denied';
      }

      return requestAndEnable();
    },
    [requestAndEnable],
  );

  const sendTestNotification = useCallback(async (): Promise<boolean> => {
    if (!enabled) return false;
    return showAppNotification(
      'DSP DASP — Notification de test',
      'Tout fonctionne ! Vous recevrez ici vos alertes de cours et d’abonnement.',
      'dsp-dasp-test',
    );
  }, [enabled]);

  return {
    supported,
    permission,
    enabled,
    requesting,
    setEnabled,
    sendTestNotification,
  };
}
