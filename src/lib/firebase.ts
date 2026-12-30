import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  updateProfile,
  type Auth,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth: Auth = (() => {
  try {
    return initializeAuth(app, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
      ],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
})();
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function isEmbeddedAndroidWebView(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isAndroid = /android/i.test(ua);
  if (!isAndroid) return false;
  const hasWvFlag = /;\s*wv\)/i.test(ua) || /\bwv\b/i.test(ua);
  const isWebViewVersion = /version\/\d+/i.test(ua) && !/chrome\/\d+/i.test(ua);
  return hasWvFlag || isWebViewVersion;
}

function isStorageAccessible(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const key = '__chanakya_auth_probe__';
    window.sessionStorage.setItem(key, '1');
    const ok = window.sessionStorage.getItem(key) === '1';
    window.sessionStorage.removeItem(key);
    return ok;
  } catch {
    return false;
  }
}

const PENDING_SIGNUP_KEY = 'chanakya_pending_signup';

export interface PendingSignupDetails {
  fullName?: string;
  country?: string;
  phone?: string;
}

export function savePendingSignupDetails(details: PendingSignupDetails): void {
  try {
    sessionStorage.setItem(PENDING_SIGNUP_KEY, JSON.stringify(details));
  } catch {
    // ignore sessionStorage failures
  }
}

export function peekPendingSignupDetails(): PendingSignupDetails | null {
  try {
    const raw = sessionStorage.getItem(PENDING_SIGNUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingSignupDetails;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function consumePendingSignupDetails(): PendingSignupDetails | null {
  const details = peekPendingSignupDetails();
  try {
    sessionStorage.removeItem(PENDING_SIGNUP_KEY);
  } catch {
    // ignore
  }
  return details;
}

const PENDING_REFERRAL_KEY = 'chanakya_pending_referral_code';

export function savePendingReferralCode(rawCode: string): void {
  const clean = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
  if (!clean) return;
  try {
    localStorage.setItem(PENDING_REFERRAL_KEY, clean);
  } catch {
    // ignore
  }
}

export function peekPendingReferralCode(): string {
  try {
    return (localStorage.getItem(PENDING_REFERRAL_KEY) || '').trim().toUpperCase();
  } catch {
    return '';
  }
}

export function clearPendingReferralCode(): void {
  try {
    localStorage.removeItem(PENDING_REFERRAL_KEY);
  } catch {
    // ignore
  }
}

export function formatFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  const rawMessage = err instanceof Error ? err.message : String(err || '');
  if (
    code === 'auth/missing-initial-state' ||
    /missing initial state|sessionstorage is inaccessible|storage-partitioned/i.test(rawMessage)
  ) {
    return 'Google login could not complete inside this app browser because session storage was blocked. Sign in with Email & Password below, or open in Chrome to use Google Sign-In.';
  }
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return '';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by this app browser. Please sign in with Email below or open in Google Chrome.';
    case 'auth/operation-not-supported-in-this-environment':
    case 'auth/web-storage-unsupported':
      return 'Google popup sign-in is blocked inside this Android WebView/APK. Please sign in with Email & Password below, or open in Chrome.';
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      return host
        ? `Domain "${host}" is not yet authorized in Firebase Console → Authentication → Settings → Authorized domains. You can also sign in with Email below.`
        : 'This domain is not yet authorized in Firebase Authentication Settings. Please ask the owner to add it.';
    }
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled yet in Firebase Console. Please use Google Sign-In or enable Email/Password under Authentication.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Please check and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Network error while connecting to Firebase. Please check your internet connection.';
    default:
      return rawMessage || 'Authentication failed. Please try again.';
  }
}

export async function signInWithGoogleSmart(): Promise<{
  user?: User;
  redirected?: boolean;
}> {
  if (isEmbeddedAndroidWebView()) {
    throw new Error(
      'Google Sign-In is blocked inside Android WebView APKs. Tap "Open in Chrome" below for Google login, or sign in directly with Email & Password.'
    );
  }

  try {
    const result = await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
    return { user: result.user };
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    const inIframe =
      typeof window !== 'undefined' &&
      (() => {
        try {
          return window.self !== window.top;
        } catch {
          return true;
        }
      })();
    const sameAuthOrigin =
      typeof window !== 'undefined' &&
      Boolean(firebaseConfig.authDomain) &&
      window.location.hostname === firebaseConfig.authDomain;

    // Only attempt signInWithRedirect when on the same authDomain with accessible sessionStorage;
    // cross-origin redirects on partitioned browsers/APKs fail with "missing initial state".
    if (
      !inIframe &&
      sameAuthOrigin &&
      isStorageAccessible() &&
      (code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment')
    ) {
      await signInWithRedirect(auth, googleProvider);
      return { redirected: true };
    }

    if (inIframe && code === 'auth/popup-blocked') {
      throw new Error(
        'Sign-in popup was blocked inside the preview frame. Please allow popups, open the app in Chrome, or sign in with Email below.'
      );
    }

    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      code === 'auth/web-storage-unsupported'
    ) {
      throw new Error(
        'Google popup sign-in was blocked in this app environment. Use Email & Password below (works in every APK) or tap "Open in Chrome" to use Google Sign-In.'
      );
    }

    throw err;
  }
}

export async function checkGoogleRedirectResult(): Promise<{
  user: User | null;
  error: string | null;
}> {
  try {
    const result = await getRedirectResult(auth, browserPopupRedirectResolver);
    return { user: result?.user ?? null, error: null };
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    const rawMsg = err instanceof Error ? err.message : String(err || '');
    if (
      code === 'auth/missing-initial-state' ||
      /missing initial state|sessionstorage is inaccessible/i.test(rawMsg)
    ) {
      // Suppress the noisy stale redirect error on boot inside partitioned APK/WebView environments
      return { user: null, error: null };
    }
    const msg = formatFirebaseAuthError(err);
    return { user: null, error: msg || null };
  }
}

export async function createEmailAccount(params: {
  fullName: string;
  email: string;
  password: string;
  country: string;
  phone?: string;
}): Promise<User> {
  const cleanName = params.fullName.trim().slice(0, 100);
  const cleanCountry = params.country.trim().slice(0, 64);
  const cleanPhone = (params.phone || '').trim().slice(0, 24);
  savePendingSignupDetails({
    fullName: cleanName,
    ...(cleanCountry ? { country: cleanCountry } : {}),
    ...(cleanPhone ? { phone: cleanPhone } : {}),
  });

  const cred = await createUserWithEmailAndPassword(auth, params.email.trim(), params.password);
  if (cleanName) {
    await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
  }
  await sendEmailVerification(cred.user).catch(() => {});
  return cred.user;
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('No signed-in account found.');
  }
  await sendEmailVerification(auth.currentUser);
}

export async function refreshCurrentUser(): Promise<User | null> {
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  await auth.currentUser.getIdToken(true);
  return auth.currentUser;
}

export async function resetEmailPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/drive.readonly',
] as const;

const workspaceProvider = new GoogleAuthProvider();
workspaceProvider.setCustomParameters({ prompt: 'select_account' });
for (const scope of WORKSPACE_SCOPES) {
  workspaceProvider.addScope(scope);
}

// Keep Google Workspace OAuth access token strictly in memory (never localStorage/sessionStorage).
let cachedWorkspaceAccessToken: string | null = null;
let isConnectingWorkspace = false;

onAuthStateChanged(auth, (user) => {
  if (!user && !isConnectingWorkspace) {
    cachedWorkspaceAccessToken = null;
  }
});

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export function clearWorkspaceAccessToken(): void {
  cachedWorkspaceAccessToken = null;
}

export async function connectGoogleWorkspace(): Promise<{
  user: User;
  accessToken: string;
}> {
  isConnectingWorkspace = true;
  try {
    const result = await signInWithPopup(auth, workspaceProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Workspace access token.');
    }
    cachedWorkspaceAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedWorkspaceAccessToken };
  } finally {
    isConnectingWorkspace = false;
  }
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
  path: string | null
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

void testConnection();
