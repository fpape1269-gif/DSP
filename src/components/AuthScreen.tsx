import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  BookOpen,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import studyDeskImg from '../assets/images/dsp_study_desk_1798748364933.jpg';
import { DEFAULT_SUBJECTS, SUBSCRIPTION_PRICE_FCFA, WAVE_PHONE_DISPLAY } from '../lib/constants';
import type { AuthErrorDetails } from '../lib/firebase';
import { PWAInstallButton } from './PWAInstallButton';
import { SubjectIcon } from './SubjectIcon';

type AuthMode = 'login' | 'signup' | 'reset';

interface AuthScreenProps {
  onSignIn: () => Promise<void>;
  onSignInRedirect: () => Promise<void>;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onEmailSignUp: (displayName: string, email: string, password: string) => Promise<void>;
  onPasswordReset: (email: string) => Promise<boolean>;
  error: AuthErrorDetails | null;
  onClearError: () => void;
}

export function AuthScreen({
  onSignIn,
  onSignInRedirect,
  onEmailSignIn,
  onEmailSignUp,
  onPasswordReset,
  error,
  onClearError,
}: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setLocalError(null);
    setResetSent(false);
    onClearError();
  };

  const handleGoogleLogin = async () => {
    if (loading) return;
    setLocalError(null);
    setResetSent(false);
    setLoading(true);
    try {
      await onSignIn();
    } finally {
      setLoading(false);
    }
  };

  const handleRedirectLogin = async () => {
    if (loading) return;
    setLocalError(null);
    setLoading(true);
    try {
      await onSignInRedirect();
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitForm = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLocalError(null);
    setResetSent(false);
    onClearError();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setLocalError('Veuillez saisir une adresse e-mail valide.');
      return;
    }

    if (mode === 'reset') {
      setLoading(true);
      try {
        const ok = await onPasswordReset(trimmedEmail);
        if (ok) setResetSent(true);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (mode === 'signup') {
      const trimmedName = fullName.trim();
      if (trimmedName.length < 2) {
        setLocalError('Veuillez saisir votre nom complet.');
        return;
      }
      if (password.length < 6) {
        setLocalError('Le mot de passe doit contenir au moins 6 caractères.');
        return;
      }
      setLoading(true);
      try {
        await onEmailSignUp(trimmedName, trimmedEmail, password);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!password) {
      setLocalError('Veuillez saisir votre mot de passe.');
      return;
    }
    setLoading(true);
    try {
      await onEmailSignIn(trimmedEmail, password);
    } finally {
      setLoading(false);
    }
  };

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '';

  return (
    <div className="min-h-screen bg-white dark:bg-black flex flex-col">
      {/* Minimal Top Brand Bar */}
      <header className="border-b border-slate-200/80 dark:border-zinc-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-zinc-100 whitespace-nowrap shrink-0">
            DSP DASP
          </span>
          <a
            href="#auth-card"
            className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
          >
            Connexion
          </a>
        </div>
      </header>

      <main className="flex-1 flex flex-col justify-center">
        <div className="max-w-6xl mx-auto w-full px-4 sm:px-8 py-8 sm:py-12 lg:py-14">
          <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            {/* Left Copy & Visual Column */}
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400 mb-3">
                Carnet de cours numérique
              </p>
              <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-zinc-100 leading-[1.12] text-balance mb-4 sm:mb-5">
                Toutes vos leçons organisées, claires et prêtes à réviser.
              </h1>
              <p className="text-base sm:text-lg text-slate-600 dark:text-zinc-400 leading-relaxed max-w-xl mb-6">
                Créez votre compte gratuitement avec Google ou votre adresse e-mail. Textes, images
                et documents PDF accessibles sur téléphone, tablette et ordinateur.
              </p>

              <div className="mb-6">
                <PWAInstallButton variant="inline" />
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500 dark:text-zinc-400 border-t border-slate-200 dark:border-zinc-800 pt-5 mb-6 lg:mb-8">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  1 jour d'essai gratuit
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="font-mono tabular-nums">{SUBSCRIPTION_PRICE_FCFA} FCFA</span> / 30
                  jours via Wave
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Wave : <span className="font-mono tabular-nums">{WAVE_PHONE_DISPLAY}</span>
                </span>
              </div>

              <div className="hidden lg:block rounded-2xl overflow-hidden border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 aspect-[16/9] relative">
                <img
                  src={studyDeskImg}
                  alt="Bureau d'étude lumineux avec cahier ouvert et stylo vert émeraude"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            {/* Right Auth Card (Google + Email/Password) */}
            <div className="lg:col-span-6 w-full" id="auth-card">
              <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 sm:p-8 shadow-sm max-w-md mx-auto lg:ml-auto lg:mr-0">
                {/* Mode Toggle */}
                {mode !== 'reset' ? (
                  <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-zinc-900 mb-6">
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className={`py-2.5 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                        mode === 'login'
                          ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 shadow-xs'
                          : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                      }`}
                    >
                      Connexion
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className={`py-2.5 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                        mode === 'signup'
                          ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 shadow-xs'
                          : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                      }`}
                    >
                      Créer un compte
                    </button>
                  </div>
                ) : (
                  <div className="mb-6">
                    <h2 className="font-display text-xl font-bold text-slate-900 dark:text-zinc-100">
                      Mot de passe oublié
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                      Entrez votre adresse e-mail pour recevoir un lien de réinitialisation.
                    </p>
                  </div>
                )}

                {/* Error Banner */}
                {(localError || error?.message) && (
                  <div
                    role="alert"
                    className="mb-5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200 space-y-2.5"
                  >
                    <p className="leading-relaxed">{localError || error?.message}</p>
                    {!localError && (error?.suggestRedirect || error?.suggestExternalBrowser) && (
                      <div className="flex flex-wrap gap-2">
                        {error?.suggestRedirect && (
                          <button
                            type="button"
                            onClick={() => void handleRedirectLogin()}
                            disabled={loading}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-zinc-900 border border-red-200 dark:border-red-800 text-xs font-semibold text-red-900 dark:text-red-200 hover:bg-red-100/60 dark:hover:bg-red-950 disabled:opacity-60 transition-colors cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Connexion directe
                          </button>
                        )}
                        {error?.suggestExternalBrowser && currentUrl && (
                          <a
                            href={currentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-zinc-900 border border-red-200 dark:border-red-800 text-xs font-semibold text-red-900 dark:text-red-200 hover:bg-red-100/60 dark:hover:bg-red-950 transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Ouvrir dans un nouvel onglet
                          </a>
                        )}
                      </div>
                    )}
                    {!localError && error?.code && (
                      <p className="text-[11px] font-mono text-red-600/80 dark:text-red-400/80">
                        Code : {error.code}
                      </p>
                    )}
                  </div>
                )}

                {/* Reset Success Banner */}
                {resetSent && (
                  <div
                    role="status"
                    className="mb-5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200 leading-relaxed"
                  >
                    E-mail envoyé ! Ouvrez le lien reçu pour choisir un nouveau mot de passe
                    (pensez à vérifier vos spams).
                  </div>
                )}

                {/* Google Button */}
                {mode !== 'reset' && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleGoogleLogin()}
                      disabled={loading}
                      className="w-full inline-flex items-center justify-center gap-2.5 min-h-[48px] px-5 py-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-800 dark:text-zinc-100 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-zinc-800 active:scale-[0.99] disabled:opacity-60 transition-all cursor-pointer"
                    >
                      <svg
                        className="w-4 h-4 shrink-0"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <path
                          fill="#4285F4"
                          d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                        />
                        <path
                          fill="#34A853"
                          d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                        />
                      </svg>
                      Continuer avec Google
                    </button>

                    <div className="relative my-5 flex items-center">
                      <div className="flex-1 border-t border-slate-200 dark:border-zinc-800" />
                      <span className="px-3 text-xs text-slate-400 dark:text-zinc-500">
                        ou avec un e-mail
                      </span>
                      <div className="flex-1 border-t border-slate-200 dark:border-zinc-800" />
                    </div>
                  </>
                )}

                {/* Email/Password Form */}
                <form onSubmit={(e) => void handleSubmitForm(e)} className="space-y-4">
                  {mode === 'signup' && (
                    <div>
                      <label
                        htmlFor="auth-fullname"
                        className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5"
                      >
                        Nom complet
                      </label>
                      <input
                        id="auth-fullname"
                        type="text"
                        autoComplete="name"
                        required
                        maxLength={120}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Ex. Aminata Diallo"
                        className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-base sm:text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-colors"
                      />
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="auth-email"
                      className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5"
                    >
                      Adresse e-mail
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="exemple@gmail.com"
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-base sm:text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-colors"
                    />
                  </div>

                  {mode !== 'reset' && (
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="auth-password"
                          className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                        >
                          Mot de passe
                        </label>
                        {mode === 'login' && (
                          <button
                            type="button"
                            onClick={() => switchMode('reset')}
                            className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                          >
                            Mot de passe oublié ?
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          id="auth-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                          required
                          minLength={mode === 'signup' ? 6 : 1}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={mode === 'signup' ? 'Au moins 6 caractères' : '••••••••'}
                          className="w-full min-h-[46px] pl-3.5 pr-11 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-base sm:text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-colors"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={
                            showPassword
                              ? 'Masquer le mot de passe'
                              : 'Afficher le mot de passe'
                          }
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-60 transition-all cursor-pointer"
                  >
                    {mode === 'reset' ? (
                      <>
                        <Mail className="w-4 h-4" />
                        {loading ? 'Envoi…' : 'Envoyer le lien'}
                      </>
                    ) : (
                      <>
                        {loading
                          ? 'Patientez…'
                          : mode === 'signup'
                            ? 'Créer mon compte'
                            : 'Se connecter'}
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>

                {mode === 'reset' && (
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="w-full mt-4 py-2 text-xs font-medium text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    Retour à la connexion
                  </button>
                )}

                {mode === 'signup' && (
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed mt-4 text-center">
                    Votre compte est actif immédiatement dès l'inscription. Un e-mail de
                    confirmation facultatif pourra être envoyé pour sécuriser votre adresse.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* 6 Subjects Preview Strip */}
          <section className="mt-14 pt-10 border-t border-slate-200 dark:border-zinc-800">
            <div className="flex items-baseline justify-between gap-4 mb-6">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
                Les matières principales
              </h2>
              <span className="text-xs text-slate-500 dark:text-zinc-400">
                6 disciplines · Textes, images et PDF
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              {DEFAULT_SUBJECTS.map((subject) => (
                <div
                  key={subject.id}
                  className="rounded-xl border border-slate-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 flex flex-col gap-3"
                >
                  <SubjectIcon icon={subject.icon} color={subject.color} size="md" />
                  <div>
                    <p className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100">
                      {subject.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 line-clamp-2 leading-snug">
                      {subject.description.split(':')[0]}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>

      <footer className="border-t border-slate-200/80 dark:border-zinc-800 py-6">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-zinc-400">
          <span>DSP DASP — Application d'étude</span>
          <span>Paiement Wave vérifié : {WAVE_PHONE_DISPLAY}</span>
        </div>
      </footer>
    </div>
  );
}
