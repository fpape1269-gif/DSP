import { useState } from 'react';
import { BookOpen, ShieldCheck, Clock, ArrowRight } from 'lucide-react';
import { DEFAULT_SUBJECTS, SUBSCRIPTION_PRICE_FCFA, WAVE_PHONE_DISPLAY } from '../lib/constants';
import { SubjectIcon } from './SubjectIcon';

interface AuthScreenProps {
  onSignIn: () => Promise<void>;
  error: string | null;
}

export function AuthScreen({ onSignIn, error }: AuthScreenProps) {
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    setLoading(true);
    try {
      await onSignIn();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white flex flex-col">
      {/* Minimal Top Brand Bar */}
      <header className="border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            DSP DASP
          </span>
          <button
            type="button"
            onClick={handleLogin}
            disabled={loading}
            className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? 'Connexion…' : 'Se connecter'}
          </button>
        </div>
      </header>

      <main className="flex-1 flex flex-col justify-center">
        <div className="max-w-6xl mx-auto w-full px-5 sm:px-8 py-12 lg:py-16">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            {/* Left Copy Column */}
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-medium text-emerald-700 mb-3">
                Carnet de cours numérique
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.12] text-balance mb-5">
                Toutes vos leçons organisées, claires et prêtes à réviser.
              </h1>
              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl mb-8">
                Consultez vos cours en SVT, GH, EC COM, GO, Maths et Musique dans une
                interface épurée pensée comme une application de Notes. Textes, images et
                documents PDF accessibles sur téléphone, tablette et ordinateur.
              </p>

              {error && (
                <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-4 mb-8">
                <button
                  type="button"
                  onClick={handleLogin}
                  disabled={loading}
                  className="inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {loading ? 'Ouverture…' : 'Continuer avec Google'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500 border-t border-slate-200 pt-5">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-emerald-600" />
                  1 jour d'essai gratuit
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="font-mono tabular-nums">{SUBSCRIPTION_PRICE_FCFA} FCFA</span> / 30 jours via Wave
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  Wave : <span className="font-mono tabular-nums">{WAVE_PHONE_DISPLAY}</span>
                </span>
              </div>
            </div>

            {/* Right Visual Column */}
            <div className="lg:col-span-6 flex">
              <div className="w-full rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 min-h-[260px] lg:min-h-full relative">
                <img
                  src="/src/assets/images/dsp_study_desk_1798748364933.jpg"
                  alt="Bureau d'étude lumineux avec cahier ouvert et stylo vert émeraude"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* 6 Subjects Preview Strip */}
          <section className="mt-16 pt-10 border-t border-slate-200">
            <div className="flex items-baseline justify-between gap-4 mb-6">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Les matières principales
              </h2>
              <span className="text-xs text-slate-500">
                6 disciplines · Textes, images et PDF
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              {DEFAULT_SUBJECTS.map((subject) => (
                <div
                  key={subject.id}
                  className="rounded-xl border border-slate-200/90 bg-white p-4 flex flex-col gap-3"
                >
                  <SubjectIcon icon={subject.icon} color={subject.color} size="md" />
                  <div>
                    <p className="font-display text-sm font-semibold text-slate-900">
                      {subject.name}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5 line-clamp-2 leading-snug">
                      {subject.description.split(':')[0]}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>

      <footer className="border-t border-slate-200/80 py-6">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>DSP DASP — Application d'étude</span>
          <span>Paiement Wave vérifié : {WAVE_PHONE_DISPLAY}</span>
        </div>
      </footer>
    </div>
  );
}
