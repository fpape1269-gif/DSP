import { TRIAL_DURATION_HOURS } from './constants';
import type { AccessState, UserProfile } from './types';

export interface AccessSummary {
  state: AccessState;
  hasAccess: boolean;
  trialEndsAtMs: number | null;
  subscriptionExpiresAtMs: number | null;
  remainingMs: number;
}

const TRIAL_DURATION_MS = TRIAL_DURATION_HOURS * 60 * 60 * 1000;

export function computeAccessSummary(
  profile: UserProfile | null,
  isAdmin: boolean,
  nowMs: number = Date.now(),
): AccessSummary {
  if (isAdmin) {
    return {
      state: 'admin',
      hasAccess: true,
      trialEndsAtMs: null,
      subscriptionExpiresAtMs: null,
      remainingMs: 0,
    };
  }

  if (!profile) {
    return {
      state: 'expired',
      hasAccess: false,
      trialEndsAtMs: null,
      subscriptionExpiresAtMs: null,
      remainingMs: 0,
    };
  }

  const subExpMs = profile.subscriptionExpiresAt ? profile.subscriptionExpiresAt.toMillis() : null;
  if (profile.subscriptionStatus === 'active' && subExpMs !== null && subExpMs > nowMs) {
    return {
      state: 'active',
      hasAccess: true,
      trialEndsAtMs: null,
      subscriptionExpiresAtMs: subExpMs,
      remainingMs: subExpMs - nowMs,
    };
  }

  const trialStartMs = profile.trialStartedAt ? profile.trialStartedAt.toMillis() : null;
  if (trialStartMs !== null) {
    const trialEndMs = trialStartMs + TRIAL_DURATION_MS;
    if (nowMs < trialEndMs) {
      return {
        state: 'trial',
        hasAccess: true,
        trialEndsAtMs: trialEndMs,
        subscriptionExpiresAtMs: subExpMs,
        remainingMs: trialEndMs - nowMs,
      };
    }
    return {
      state: 'expired',
      hasAccess: false,
      trialEndsAtMs: trialEndMs,
      subscriptionExpiresAtMs: subExpMs,
      remainingMs: 0,
    };
  }

  return {
    state: 'expired',
    hasAccess: false,
    trialEndsAtMs: null,
    subscriptionExpiresAtMs: subExpMs,
    remainingMs: 0,
  };
}

export function formatCountdown(remainingMs: number): string {
  const safe = Math.max(0, Math.floor(remainingMs / 1000));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function formatDateFr(ms: number | null | undefined): string {
  if (!ms) return '—';
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date(ms));
  } catch {
    return '—';
  }
}

export function formatDateTimeFr(ms: number | null | undefined): string {
  if (!ms) return '—';
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return '—';
  }
}

export function formatRelativeDays(ms: number): string {
  const days = Math.max(0, Math.ceil(ms / (24 * 60 * 60 * 1000)));
  if (days <= 1) return '1 jour restant';
  return `${days} jours restants`;
}
