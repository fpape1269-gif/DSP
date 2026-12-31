import { useState, type FormEvent } from 'react';
import {
  Check,
  Clock,
  Copy,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import {
  formatCountdown,
  formatDateFr,
  formatDateTimeFr,
  formatRelativeDays,
  type AccessSummary,
} from '../lib/access';
import {
  PLAN_DURATION_DAYS,
  SUBSCRIPTION_PRICE_FCFA,
  WAVE_PHONE_DISPLAY,
  WAVE_PHONE_RAW,
} from '../lib/constants';
import { submitWavePayment } from '../lib/db';
import type { PaymentRecord, UserProfile } from '../lib/types';
import waveBannerImg from '../assets/images/dsp_wave_banner_1798748365156.jpg';
import { LIMITS, validatePhoneInput } from '../lib/validation';

interface SubscriptionViewProps {
  profile: UserProfile;
  access: AccessSummary;
  payments: PaymentRecord[];
  onPaymentSubmitted: (payment: PaymentRecord) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function SubscriptionView({
  profile,
  access,
  payments,
  onPaymentSubmitted,
  onNotify,
}: SubscriptionViewProps) {
  const [copied, setCopied] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [senderPhone, setSenderPhone] = useState('');
  const [waveReference, setWaveReference] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const hasPendingPayment = payments.some((p) => p.status === 'pending');

  const handleCopyNumber = async () => {
    try {
      await navigator.clipboard.writeText(WAVE_PHONE_RAW);
      setCopied(true);
      onNotify('Numéro Wave copié : ' + WAVE_PHONE_DISPLAY, 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('Numéro Wave : ' + WAVE_PHONE_DISPLAY, 'success');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const phoneErr = validatePhoneInput(senderPhone);
    if (phoneErr) {
      setFormError(phoneErr);
      return;
    }

    setSubmitting(true);
    try {
      const created = await submitWavePayment({
        profile,
        senderPhone,
        waveReference,
        note,
      });
      onPaymentSubmitted(created);
      setSenderPhone('');
      setWaveReference('');
      setNote('');
      setModalOpen(false);
      onNotify(
        'Demande envoyée ! Votre accès sera activé dès validation manuelle par l’administrateur.',
        'success',
      );
    } catch {
      setFormError("Impossible d'enregistrer votre demande pour le moment. Veuillez réessayer.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-10 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-16">
      <div className="mb-6 sm:mb-8">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
          Abonnement et paiement Wave
        </h1>
        <p className="text-sm sm:text-base text-slate-600 mt-1">
          Suivez votre période d'essai, réglez votre abonnement via Wave et consultez la
          validation de vos paiements.
        </p>
      </div>

      {/* Main Split Status & Wave Card */}
      <div className="grid lg:grid-cols-12 gap-6 items-stretch mb-10">
        {/* Status Summary */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-emerald-700 mb-2">
              Statut de votre compte
            </p>

            {access.state === 'trial' && (
              <div className="mt-5 rounded-xl bg-emerald-50/70 border border-emerald-100 p-5">
                <div className="flex items-center gap-2 text-xs text-emerald-800 font-medium mb-1">
                  <Clock className="w-4 h-4" />
                  Temps restant sur votre essai gratuit
                </div>
                <p className="font-mono tabular-nums text-3xl sm:text-4xl font-semibold text-slate-900 tracking-tight">
                  {formatCountdown(access.remainingMs)}
                </p>
                <p className="text-xs text-slate-600 mt-2">
                  Après ces 24 heures gratuites, les leçons seront verrouillées jusqu'à la
                  validation de votre paiement Wave.
                </p>
              </div>
            )}

            {access.state === 'active' && (
              <div className="mt-5 rounded-xl bg-emerald-50/70 border border-emerald-100 p-5">
                <p className="text-xs text-emerald-800 font-medium mb-1">
                  Date d'expiration
                </p>
                <p className="font-display text-2xl font-bold text-slate-900">
                  {formatDateFr(access.subscriptionExpiresAtMs)}
                </p>
                <p className="text-xs text-slate-600 mt-1 tabular-nums">
                  {formatRelativeDays(access.remainingMs)} · Renouvelable à tout moment
                </p>
              </div>
            )}

            {access.state === 'expired' && (
              <div className="mt-5 rounded-xl bg-amber-50/80 border border-amber-200 p-5">
                <p className="text-sm font-medium text-slate-900 mb-1">
                  Votre essai gratuit de 1 jour est terminé.
                </p>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Envoyez <strong>{SUBSCRIPTION_PRICE_FCFA} FCFA</strong> par Wave au{' '}
                  <strong className="font-mono tabular-nums">{WAVE_PHONE_DISPLAY}</strong>, puis
                  cliquez sur « Payer avec Wave » ci-dessous pour déclarer votre transfert.
                </p>
              </div>
            )}

            {hasPendingPayment && (
              <div className="mt-4 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-sm text-slate-700">
                Vous avez un paiement en attente de vérification par l'administrateur. Votre accès
                s'ouvrira automatiquement dès sa validation.
              </div>
            )}
          </div>

          <div className="mt-6 pt-6 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-500">Tarif mensuel ({PLAN_DURATION_DAYS} jours)</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900">
                {SUBSCRIPTION_PRICE_FCFA} FCFA
              </p>
            </div>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl sm:rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 active:scale-[0.99] transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Smartphone className="w-4 h-4" />
              Payer avec Wave
            </button>
          </div>
        </div>

        {/* Wave Instructions & Generated Visual */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 overflow-hidden bg-slate-50/60 flex flex-col">
          <div className="h-44 overflow-hidden bg-white border-b border-slate-200">
            <img
              src={waveBannerImg}
              alt="Pass abonnement DSP DASP"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="p-6 flex-1 flex flex-col justify-between">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 mb-3">
                Numéro de paiement Wave
              </h3>
              <div className="flex items-center justify-between gap-3 rounded-xl bg-white border border-slate-200 px-4 py-3">
                <span className="font-mono tabular-nums text-xl font-semibold text-slate-900">
                  {WAVE_PHONE_DISPLAY}
                </span>
                <button
                  type="button"
                  onClick={handleCopyNumber}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 active:scale-[0.97] text-xs font-medium text-slate-700 transition-all cursor-pointer whitespace-nowrap shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copié' : 'Copier'}
                </button>
              </div>
              <ol className="mt-4 space-y-2 text-xs text-slate-600 list-decimal pl-4 leading-relaxed">
                <li>Ouvrez votre application Wave.</li>
                <li>
                  Envoyez <strong className="text-slate-900">{SUBSCRIPTION_PRICE_FCFA} FCFA</strong>{' '}
                  au <strong className="font-mono text-slate-900">{WAVE_PHONE_DISPLAY}</strong>.
                </li>
                <li>Cliquez sur « Payer avec Wave » et renseignez votre numéro d'envoi.</li>
                <li>L'administrateur vérifie la réception et active votre abonnement.</li>
              </ol>
            </div>
            <p className="mt-5 pt-4 border-t border-slate-200 flex items-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              Validation manuelle sécurisée — aucune activation automatique.
            </p>
          </div>
        </div>
      </div>

      {/* Payment History Table */}
      <section>
        <div className="flex items-baseline justify-between gap-4 mb-4">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Historique des paiements
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {payments.length} {payments.length > 1 ? 'demandes' : 'demande'}
          </span>
        </div>

        {payments.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-8 text-center text-sm text-slate-500">
            Aucun paiement déclaré pour le moment.
          </div>
        ) : (
          <>
            {/* Mobile payment cards */}
            <div className="md:hidden divide-y divide-slate-200 border border-slate-200 rounded-2xl bg-white overflow-hidden">
              {payments.map((p) => (
                <div key={p.id} className="p-4 flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                      {p.senderPhone}
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {formatDateTimeFr(p.createdAt?.toMillis() ?? null)}
                    </p>
                    {p.waveReference && (
                      <p className="text-xs text-slate-500 font-mono truncate">
                        Réf. {p.waveReference}
                      </p>
                    )}
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <p className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                      {p.amount} {p.currency}
                    </p>
                    <p className="text-xs font-medium">
                      {p.status === 'approved' ? (
                        <span className="text-emerald-700">Validé</span>
                      ) : p.status === 'rejected' ? (
                        <span className="text-red-600">Refusé</span>
                      ) : (
                        <span className="text-amber-700">En attente</span>
                      )}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block border border-slate-200 rounded-xl overflow-x-auto bg-white">
              <table className="w-full text-sm text-left min-w-[600px]">
                <thead className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3">Numéro Wave</th>
                    <th className="px-5 py-3">Référence</th>
                    <th className="px-5 py-3">Montant</th>
                    <th className="px-5 py-3">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-5 py-3.5 text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDateTimeFr(p.createdAt?.toMillis() ?? null)}
                      </td>
                      <td className="px-5 py-3.5 font-mono tabular-nums text-slate-800">
                        {p.senderPhone}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600 font-mono text-xs">
                        {p.waveReference || '—'}
                      </td>
                      <td className="px-5 py-3.5 font-mono tabular-nums text-slate-900 font-medium whitespace-nowrap">
                        {p.amount} {p.currency}
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        {p.status === 'approved' ? (
                          <span className="text-emerald-700 font-medium">Validé</span>
                        ) : p.status === 'rejected' ? (
                          <span className="text-red-600 font-medium">Refusé</span>
                        ) : (
                          <span className="text-amber-700 font-medium">En attente</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Wave Payment Declaration Bottom Sheet (Mobile) / Modal (Desktop) */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] p-0 sm:p-4 flex items-end sm:items-center justify-center"
          onClick={() => setModalOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white border-t sm:border border-slate-200 p-5 sm:p-7 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:pb-7 max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              aria-hidden="true"
              className="sm:hidden w-10 h-1 rounded-full bg-slate-300 mx-auto mb-4"
            />
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  Confirmer un paiement Wave
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Montant :{' '}
                  <span className="font-mono font-medium text-slate-800">
                    {SUBSCRIPTION_PRICE_FCFA} FCFA
                  </span>{' '}
                  vers{' '}
                  <span className="font-mono font-medium text-slate-800">
                    {WAVE_PHONE_DISPLAY}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fermer"
                className="min-h-[40px] min-w-[40px] -mr-2 -mt-1 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Votre numéro Wave utilisé pour l'envoi *
                </label>
                <input
                  type="tel"
                  required
                  value={senderPhone}
                  onChange={(e) => setSenderPhone(e.target.value)}
                  maxLength={LIMITS.senderPhoneMax}
                  placeholder="Ex. 77 123 45 67"
                  className="w-full h-11 sm:h-10 px-3 rounded-xl sm:rounded-lg border border-slate-300 text-base sm:text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Référence de transaction Wave (optionnel)
                </label>
                <input
                  type="text"
                  value={waveReference}
                  onChange={(e) => setWaveReference(e.target.value)}
                  maxLength={LIMITS.waveRefMax}
                  placeholder="Ex. T_ABC123456"
                  className="w-full h-11 sm:h-10 px-3 rounded-xl sm:rounded-lg border border-slate-300 text-base sm:text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Note pour l'administrateur (optionnel)
                </label>
                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={LIMITS.paymentNoteMax}
                  placeholder="Nom affiché sur votre compte Wave, heure d'envoi…"
                  className="w-full px-3 py-2.5 rounded-xl sm:rounded-lg border border-slate-300 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 resize-none"
                />
              </div>

              <div className="rounded-xl sm:rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-600 leading-relaxed">
                L'abonnement ne sera <strong>pas</strong> activé immédiatement : votre paiement sera
                vérifié manuellement par l'administrateur DSP DASP avant activation de 30 jours.
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 rounded-xl sm:rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full sm:w-auto min-h-[48px] sm:min-h-0 px-5 py-2.5 sm:py-2 rounded-xl sm:rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-60 transition-all cursor-pointer"
                >
                  {submitting ? 'Envoi…' : 'Envoyer la confirmation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
