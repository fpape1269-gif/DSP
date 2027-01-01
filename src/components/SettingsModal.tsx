import React, { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  LogOut,
  Moon,
  Sun,
  User,
  Volume2,
  X,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import type { NotificationPermissionState } from '../hooks/useNotifications';
import type { AccessState, ThemeMode, UserProfile } from '../lib/types';
import { LIMITS } from '../lib/validation';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  ttsRate: number;
  onTtsRateChange: (rate: number) => void;
  notificationsPermission: NotificationPermissionState;
  notificationsEnabled: boolean;
  notificationsBusy: boolean;
  onToggleNotifications: (next: boolean) => Promise<void>;
  onTestNotification: () => Promise<void>;
  profile: UserProfile;
  accessState: AccessState;
  daysRemaining: number;
  onSaveDisplayName: (newName: string) => Promise<void>;
  onSignOut: () => void;
}

const SPEED_OPTIONS = [0.85, 1, 1.25, 1.5];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  theme,
  onThemeChange,
  ttsRate,
  onTtsRateChange,
  notificationsPermission,
  notificationsEnabled,
  notificationsBusy,
  onToggleNotifications,
  onTestNotification,
  profile,
  accessState,
  daysRemaining,
  onSaveDisplayName,
  onSignOut,
}) => {
  const [nameInput, setNameInput] = useState(profile.displayName || '');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setNameInput(profile.displayName || '');
      setSavedNotice(false);
      setError(null);
    }
  }, [open, profile.displayName]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setError('Veuillez entrer un nom affiché.');
      return;
    }
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      await onSaveDisplayName(trimmed);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de modifier le nom pour le moment.',
      );
    } finally {
      setSaving(false);
    }
  };

  const accessSummary =
    accessState === 'admin'
      ? 'Compte administrateur'
      : accessState === 'active'
        ? `Abonnement actif (${daysRemaining} j restants)`
        : accessState === 'trial'
          ? `Essai gratuit (${daysRemaining} j restants)`
          : 'Accès expiré';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#111113] border border-[#e2e7e4] dark:border-zinc-800 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#e8ecea] dark:border-zinc-800 flex items-center justify-between">
          <div>
            <h2
              id="settings-modal-title"
              className="font-display text-lg font-bold text-[#111815] dark:text-zinc-50 leading-tight"
            >
              Paramètres
            </h2>
            <p className="text-xs text-[#64706b] dark:text-zinc-400 mt-0.5">
              Apparence, lecture audio et profil
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer les paramètres"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#525f5a] dark:text-zinc-300 hover:bg-[#f2f5f3] dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-6 overflow-y-auto pb-safe">
          {/* Theme selector */}
          <section className="space-y-2.5">
            <label className="text-xs font-semibold uppercase tracking-wide text-[#5a6661] dark:text-zinc-400">
              Thème d&apos;affichage
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onThemeChange('light')}
                className={`flex items-center gap-2.5 px-3.5 py-3 rounded-xl border text-sm font-semibold transition-all cursor-pointer ${
                  theme === 'light'
                    ? 'border-[#047857] bg-[#ecfdf5] text-[#065f46] dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-500'
                    : 'border-[#dce2df] dark:border-zinc-800 bg-white dark:bg-zinc-900 text-[#33403a] dark:text-zinc-300 hover:bg-[#f5f7f6] dark:hover:bg-zinc-800'
                }`}
              >
                <Sun className="w-4 h-4 shrink-0" />
                <span>Clair</span>
              </button>
              <button
                type="button"
                onClick={() => onThemeChange('dark')}
                className={`flex items-center gap-2.5 px-3.5 py-3 rounded-xl border text-sm font-semibold transition-all cursor-pointer ${
                  theme === 'dark'
                    ? 'border-[#047857] bg-[#ecfdf5] text-[#065f46] dark:bg-zinc-950 dark:text-emerald-300 dark:border-emerald-500'
                    : 'border-[#dce2df] dark:border-zinc-800 bg-white dark:bg-zinc-900 text-[#33403a] dark:text-zinc-300 hover:bg-[#f5f7f6] dark:hover:bg-zinc-800'
                }`}
              >
                <Moon className="w-4 h-4 shrink-0" />
                <span>Sombre (Noir)</span>
              </button>
            </div>
            <p className="text-xs text-[#6b7772] dark:text-zinc-500">
              Le thème noir s&apos;applique à l&apos;application et à toutes les leçons.
            </p>
          </section>

          {/* Audio read-aloud speed */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#5a6661] dark:text-zinc-400">
              <Volume2 className="w-3.5 h-3.5" />
              <span>Vitesse de lecture audio</span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {SPEED_OPTIONS.map((rate) => {
                const active = Math.abs(ttsRate - rate) < 0.01;
                return (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => onTtsRateChange(rate)}
                    className={`h-10 rounded-lg border text-sm font-semibold tabular-nums transition-colors cursor-pointer ${
                      active
                        ? 'border-[#047857] bg-[#047857] text-white dark:bg-emerald-600 dark:border-emerald-500'
                        : 'border-[#dce2df] dark:border-zinc-800 bg-white dark:bg-zinc-900 text-[#33403a] dark:text-zinc-300 hover:bg-[#f5f7f6] dark:hover:bg-zinc-800'
                    }`}
                  >
                    {rate}×
                  </button>
                );
              })}
            </div>
          </section>

          {/* Notifications */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#5a6661] dark:text-zinc-400">
              <Bell className="w-3.5 h-3.5" />
              <span>Notifications</span>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#dce2df] dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3.5 py-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#111815] dark:text-zinc-100">
                  Autoriser les notifications
                </p>
                <p className="text-xs text-[#64706b] dark:text-zinc-400 mt-0.5 leading-snug">
                  {notificationsPermission === 'unsupported'
                    ? 'Non prises en charge par ce navigateur. Sur iPhone, ajoutez d’abord l’application à l’écran d’accueil.'
                    : notificationsPermission === 'denied'
                      ? 'Bloquées dans les réglages du navigateur. Autorisez-les pour ce site puis revenez ici.'
                      : notificationsEnabled
                        ? 'Activées sur cet appareil.'
                        : 'Alertes de validation d’abonnement et rappels d’étude.'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={notificationsEnabled}
                aria-label="Autoriser les notifications"
                disabled={
                  notificationsBusy ||
                  notificationsPermission === 'unsupported' ||
                  notificationsPermission === 'denied'
                }
                onClick={() => void onToggleNotifications(!notificationsEnabled)}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  notificationsEnabled
                    ? 'bg-[#047857] dark:bg-emerald-600'
                    : 'bg-[#cbd5d1] dark:bg-zinc-700'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                    notificationsEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
            {notificationsEnabled && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void onTestNotification()}
                  className="text-xs font-semibold text-[#047857] dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  Envoyer une notification de test
                </button>
              </div>
            )}
          </section>

          {/* Editable Display Name */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#5a6661] dark:text-zinc-400">
              <User className="w-3.5 h-3.5" />
              <span>Modifier mon profil</span>
            </div>
            <form onSubmit={handleSaveName} className="space-y-2.5">
              <div>
                <label
                  htmlFor="settings-display-name"
                  className="block text-xs font-medium text-[#4b5752] dark:text-zinc-300 mb-1"
                >
                  Nom affiché
                </label>
                <div className="flex gap-2">
                  <input
                    id="settings-display-name"
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    maxLength={LIMITS.displayNameMax}
                    placeholder="Votre nom"
                    className="flex-1 min-w-0 h-11 px-3 rounded-lg border border-[#d6ddd9] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-[#111815] dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#047857]/30 focus:border-[#047857]"
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="h-11 px-4 rounded-lg bg-[#047857] hover:bg-[#065f46] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                  >
                    {saving ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : savedNotice ? (
                      <Check className="w-4 h-4" />
                    ) : null}
                    <span>{savedNotice ? 'Enregistré' : 'Enregistrer'}</span>
                  </button>
                </div>
              </div>
              {error && (
                <p className="text-xs text-[#b91c1c] dark:text-red-400">{error}</p>
              )}
            </form>
          </section>

          {/* Account info & Logout */}
          <section className="pt-4 border-t border-[#e8ecea] dark:border-zinc-800 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#111815] dark:text-zinc-100 truncate">
                  {profile.email}
                </p>
                <p className="text-xs text-[#5d6964] dark:text-zinc-400 flex items-center gap-1.5 mt-0.5 tabular-nums">
                  {accessState === 'admin' && (
                    <ShieldCheck className="w-3.5 h-3.5 text-[#047857] dark:text-emerald-400 shrink-0" />
                  )}
                  <span>{accessSummary}</span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onSignOut();
              }}
              className="w-full h-11 rounded-lg border border-[#e3d2d2] dark:border-red-900/60 bg-[#fdf7f7] dark:bg-red-950/30 hover:bg-[#fbecec] dark:hover:bg-red-950/50 text-[#991b1b] dark:text-red-300 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Se déconnecter</span>
            </button>
          </section>
        </div>
      </div>
    </div>
  );
};
