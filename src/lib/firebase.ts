import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// Pass explicit firestoreDatabaseId (never rely on default database)
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
auth.languageCode = 'fr';
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export interface AuthErrorDetails {
  message: string | null;
  code: string;
  suggestRedirect: boolean;
  suggestExternalBrowser: boolean;
}

export function isInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isInAppBrowser(): boolean {
  try {
    const ua = navigator.userAgent || '';
    return /FBAN|FBAV|Instagram|WhatsApp|TikTok|BytedanceWebview|Snapchat|Line\/|Twitter|LinkedInApp|; wv\)/i.test(
      ua,
    );
  } catch {
    return false;
  }
}

export function extractAuthErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    if (typeof code === 'string' && code.trim()) return code.trim();
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const match = msg.match(/\b(auth\/[a-z0-9-]+)\b/i);
  return match ? match[1].toLowerCase() : '';
}

export function getAuthErrorDetails(err: unknown): AuthErrorDetails {
  const code = extractAuthErrorCode(err);
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');
  const inFrame = isInIframe();
  const inApp = isInAppBrowser();

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return {
      message: null,
      code,
      suggestRedirect: false,
      suggestExternalBrowser: false,
    };
  }

  console.error('Firebase Auth error:', code || 'unknown', rawMessage);

  if (code === 'auth/popup-blocked') {
    return {
      message: inFrame
        ? "La fenêtre de connexion Google a été bloquée par votre navigateur. Ouvrez l'application dans un nouvel onglet ou autorisez les fenêtres pop-up."
        : 'La fenêtre de connexion Google a été bloquée par votre navigateur. Autorisez les pop-up ou utilisez la connexion directe ci-dessous.',
      code,
      suggestRedirect: !inFrame,
      suggestExternalBrowser: inFrame,
    };
  }

  if (code === 'auth/operation-not-supported-in-this-environment') {
    return {
      message:
        "Ce navigateur ne prend pas en charge la fenêtre de connexion Google. Ouvrez l'application dans Chrome ou Safari.",
      code,
      suggestRedirect: !inFrame,
      suggestExternalBrowser: true,
    };
  }

  if (code === 'auth/web-storage-unsupported') {
    return {
      message:
        "Les cookies ou le stockage du navigateur sont bloqués. Désactivez la restriction ou ouvrez l'application dans Chrome ou Safari.",
      code,
      suggestRedirect: false,
      suggestExternalBrowser: true,
    };
  }

  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    return {
      message: host
        ? `Le domaine « ${host} » n'est pas encore autorisé pour la connexion Google. Ajoutez-le dans Firebase Console → Authentication → Paramètres → Domaines autorisés.`
        : "Ce domaine n'est pas autorisé pour la connexion Google. Ajoutez-le dans Firebase Console → Authentication → Paramètres → Domaines autorisés.",
      code,
      suggestRedirect: false,
      suggestExternalBrowser: false,
    };
  }

  if (code === 'auth/network-request-failed') {
    return {
      message: 'Problème de connexion Internet. Vérifiez votre réseau et réessayez.',
      code,
      suggestRedirect: false,
      suggestExternalBrowser: false,
    };
  }

  if (code === 'auth/too-many-requests') {
    return {
      message: 'Trop de tentatives. Patientez quelques instants avant de réessayer.',
      code,
      suggestRedirect: false,
      suggestExternalBrowser: false,
    };
  }

  if (code === 'auth/user-disabled') {
    return {
      message: 'Ce compte Google a été désactivé pour cette application.',
      code,
      suggestRedirect: false,
      suggestExternalBrowser: false,
    };
  }

  if (code === 'auth/account-exists-with-different-credential') {
    return {
      message: 'Un compte existe déjà avec cette adresse e-mail via un autre mode de connexion.',
      code,
      suggestRedirect: false,
      suggestExternalBrowser: false,
    };
  }

  if (code === 'auth/email-already-in-use') {
    return {
      message:
        'Un compte existe déjà avec cette adresse e-mail. Connectez-vous ou utilisez « Mot de passe oublié ».',
      code,
      suggestRedirect: false,
      suggestExternalBrowser: false,
    };
  }

  if (code === 'auth/invalid-email') {
    return {
      message: 'Adresse e-mail invalide. Vérifiez votre saisie.',
      code,
      suggestRedirect: false,
      suggestExternalBrowser: false,
    };
  }

  if (code === 'auth/weak-password') {
    return {
      message: 'Mot de passe trop faible : utilisez au moins 6 caractères.',
      code,
      suggestRedirect: false,
      suggestExternalBrowser: false,
    };
  }

  if (code === 'auth/missing-password') {
    return {
      message: 'Veuillez saisir votre mot de passe.',
      code,
      suggestRedirect: false,
      suggestExternalBrowser: false,
    };
  }

  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return {
      message: 'Adresse e-mail ou mot de passe incorrect.',
      code,
      suggestRedirect: false,
      suggestExternalBrowser: false,
    };
  }

  if (code === 'auth/operation-not-allowed') {
    return {
      message:
        "La connexion par e-mail et mot de passe n'est pas encore activée dans Firebase Console (Authentication → Méthode de connexion → Adresse e-mail/Mot de passe).",
      code,
      suggestRedirect: false,
      suggestExternalBrowser: false,
    };
  }

  if (inApp) {
    return {
      message:
        "La connexion Google est souvent bloquée dans ce navigateur intégré (WhatsApp, Facebook, Instagram…). Ouvrez le lien dans Chrome ou Safari.",
      code,
      suggestRedirect: false,
      suggestExternalBrowser: true,
    };
  }

  return {
    message: inFrame
      ? "Connexion impossible depuis cette fenêtre intégrée. Ouvrez l'application dans un nouvel onglet (Chrome ou Safari) et réessayez."
      : 'Connexion impossible pour le moment. Vérifiez que votre navigateur autorise les fenêtres pop-up et les cookies, puis réessayez.',
    code,
    suggestRedirect: !inFrame,
    suggestExternalBrowser: true,
  };
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function isPermissionDeniedError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient');
}
