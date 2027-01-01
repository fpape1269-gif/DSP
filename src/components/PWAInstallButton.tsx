import { useState } from 'react';
import { Download, MoreVertical, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'inline';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isIOSSafari,
    isAndroid,
    isInAppBrowser,
    install,
  } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Never show install controls once running as an installed standalone app
  if (isInstalled) {
    return null;
  }

  // Show on Android/Chromium (native prompt or menu fallback) and on iOS (Safari guided flow)
  const shouldShow = isInstallable || isIOS || isAndroid;
  if (!shouldShow) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      {variant === 'header' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          title="Installer l'application sur votre téléphone"
          aria-label="Installer l'application"
          className="inline-flex items-center justify-center gap-1.5 min-h-[40px] min-w-[40px] px-2.5 sm:px-3 sm:py-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-950 active:scale-[0.97] transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
          <span className="hidden sm:inline">Installer</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 sm:py-3 rounded-xl sm:rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 text-sm font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-950 active:scale-[0.99] transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          Installer sur téléphone
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 dark:bg-black/75 backdrop-blur-[2px] p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white dark:bg-zinc-950 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xl px-5 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Mobile drag handle */}
            <div className="w-10 h-1 rounded-full bg-slate-200 dark:bg-zinc-700 mx-auto mb-4 sm:hidden" />

            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h2
                  id="pwa-install-title"
                  className="font-display text-lg font-bold text-slate-900 dark:text-zinc-100 tracking-tight"
                >
                  {isIOS ? 'Installer sur iPhone / iPad' : 'Installer sur Android'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Ajoutez DSP DASP à votre écran d’accueil pour un accès rapide.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Fermer"
                className="p-2 -mr-2 -mt-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-3.5 text-sm text-slate-700 dark:text-zinc-300">
                {(!isIOSSafari || isInAppBrowser) && (
                  <p className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                    Pour installer l’application sur iPhone ou iPad, ouvrez d’abord cette page dans{' '}
                    <strong>Safari</strong>.
                  </p>
                )}
                <div className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 font-semibold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <p className="leading-relaxed">
                    Appuyez sur le bouton <strong>Partager</strong>{' '}
                    <Share className="inline w-4 h-4 text-emerald-700 dark:text-emerald-400 align-text-bottom mx-0.5" /> en
                    bas de Safari.
                  </p>
                </div>
                <div className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 font-semibold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <p className="leading-relaxed">
                    Faites défiler et choisissez <strong>Sur l’écran d’accueil</strong>{' '}
                    <PlusSquare className="inline w-4 h-4 text-emerald-700 dark:text-emerald-400 align-text-bottom mx-0.5" />
                    .
                  </p>
                </div>
                <div className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 font-semibold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <p className="leading-relaxed">
                    Appuyez sur <strong>Ajouter</strong> en haut à droite. L’icône DSP DASP
                    apparaîtra avec vos applications.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-3.5 text-sm text-slate-700 dark:text-zinc-300">
                {isInAppBrowser && (
                  <p className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                    Ce navigateur intégré (WhatsApp, Facebook, Instagram…) ne permet pas
                    d’installer l’application. Ouvrez d’abord le lien dans <strong>Chrome</strong>{' '}
                    ou <strong>Samsung Internet</strong>.
                  </p>
                )}
                <div className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 font-semibold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <p className="leading-relaxed">
                    Ouvrez le menu du navigateur{' '}
                    <MoreVertical className="inline w-4 h-4 text-emerald-700 dark:text-emerald-400 align-text-bottom" />{' '}
                    en haut à droite (Chrome, Edge ou Samsung Internet).
                  </p>
                </div>
                <div className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 font-semibold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <p className="leading-relaxed">
                    Sélectionnez <strong>Installer l’application</strong> ou{' '}
                    <strong>Ajouter à l’écran d’accueil</strong>.
                  </p>
                </div>
                <div className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 font-semibold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <p className="leading-relaxed">
                    Confirmez pour lancer DSP DASP en plein écran comme une application native.
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full py-3 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 active:scale-[0.99] transition-all cursor-pointer"
            >
              Compris
            </button>
          </div>
        </div>
      )}
    </>
  );
}
