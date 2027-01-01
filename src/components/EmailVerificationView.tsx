import { useEffect, useState } from 'react';
import { CheckCircle2, LogOut, Mail, RefreshCw } from 'lucide-react';

interface EmailVerificationViewProps {
  email: string;
  onCheckVerified: () => Promise<boolean>;
  onResendEmail: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function EmailVerificationView({
  email,
  onCheckVerified,
  onResendEmail,
  onSignOut,
}: EmailVerificationViewProps) {
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [feedback, setFeedback] = useState<{ text: string; tone: 'info' | 'error' | 'success' } | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const id = window.setInterval(() => {
      setCooldown((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldown]);

  const handleCheck = async () => {
    setFeedback(null);
    setChecking(true);
    try {
      const verified = await onCheckVerified();
      if (!verified) {
        setFeedback({
          text: "Votre adresse e-mail n'est pas encore confirmée. Cliquez sur le lien reçu (pensez à vérifier les spams) puis réessayez.",
          tone: 'info',
        });
      }
    } catch {
      setFeedback({
        text: 'Impossible de vérifier votre compte pour le moment. Réessayez.',
        tone: 'error',
      });
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || resending) return;
    setFeedback(null);
    setResending(true);
    try {
      await onResendEmail();
      setCooldown(45);
      setFeedback({
        text: 'Nouvel e-mail de vérification envoyé. Pensez à vérifier votre dossier Spam ou Courrier indésirable.',
        tone: 'success',
      });
    } catch {
      setFeedback({
        text: "Impossible d'envoyer l'e-mail pour le moment. Patientez quelques instants et réessayez.",
        tone: 'error',
      });
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-white flex flex-col">
      <header className="border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-14 sm:h-16 flex items-center justify-between gap-4">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900">
            DSP DASP
          </span>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Déconnexion
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm text-center">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto mb-5">
            <Mail className="w-6 h-6" />
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Vérifiez votre e-mail
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed mt-2.5">
            Nous avons envoyé un lien de confirmation à{' '}
            <strong className="text-slate-900 break-all">{email}</strong>. Ouvrez-le pour activer
            votre compte et accéder à vos leçons.
          </p>

          {feedback && (
            <div
              role="status"
              className={`mt-5 rounded-xl border px-4 py-3 text-xs leading-relaxed text-left ${
                feedback.tone === 'error'
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : feedback.tone === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="mt-6 space-y-2.5">
            <button
              type="button"
              onClick={() => void handleCheck()}
              disabled={checking}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-3 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {checking ? 'Vérification…' : "J'ai confirmé mon e-mail"}
            </button>

            <button
              type="button"
              onClick={() => void handleResend()}
              disabled={resending || cooldown > 0}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 disabled:opacity-55 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${resending ? 'animate-spin' : ''}`} />
              {cooldown > 0
                ? `Renvoyer l'e-mail (${cooldown}s)`
                : resending
                  ? 'Envoi…'
                  : "Renvoyer l'e-mail de vérification"}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
