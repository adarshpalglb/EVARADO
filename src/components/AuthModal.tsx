import React, { useEffect, useState } from 'react';
import { signOut, type User } from 'firebase/auth';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Gift,
  Globe,
  Loader2,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  auth,
  createEmailAccount,
  formatFirebaseAuthError,
  isEmbeddedAndroidWebView,
  peekPendingReferralCode,
  refreshCurrentUser,
  resendVerificationEmail,
  resetEmailPassword,
  savePendingReferralCode,
  signInWithEmail,
  signInWithGoogleSmart,
} from '../lib/firebase';

export type AuthModalMode = 'sign_in' | 'create_account' | 'verify_email' | 'reset_password';

interface AuthModalProps {
  open: boolean;
  initialMode?: AuthModalMode;
  user: User | null;
  onClose: () => void;
  onShowToast: (msg: string) => void;
  onAuthenticated?: (user: User) => void;
}

function detectDefaultRegion(): 'IN' | 'INTL' {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (tz === 'Asia/Kolkata' || tz === 'Asia/Calcutta') return 'IN';
  } catch {
    // ignore timezone errors
  }
  return 'INTL';
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  initialMode = 'sign_in',
  user,
  onClose,
  onShowToast,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [fullName, setFullName] = useState('');
  const [region, setRegion] = useState<'IN' | 'INTL'>(() => detectDefaultRegion());
  const [country, setCountry] = useState(() =>
    detectDefaultRegion() === 'IN' ? 'India' : 'United States'
  );
  const [phone, setPhone] = useState('');
  const [referralCode, setReferralCode] = useState(() => peekPendingReferralCode());
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setInfo(null);
    if (user && !user.emailVerified) {
      setMode('verify_email');
    } else {
      setMode(initialMode);
    }
  }, [open, initialMode, user]);

  useEffect(() => {
    if (region === 'IN') {
      setCountry('India');
    } else if (country === 'India') {
      setCountry('');
    }
  }, [region]);

  if (!open) return null;

  const handleGoogle = async () => {
    setError(null);
    setInfo(null);
    setGoogleBusy(true);
    try {
      const res = await signInWithGoogleSmart();
      if (res.redirected) {
        setInfo('Redirecting to Google Sign-In...');
        return;
      }
      if (res.user) {
        onShowToast(`Welcome, ${res.user.displayName || 'back'}!`);
        onAuthenticated?.(res.user);
        onClose();
      }
    } catch (err) {
      const msg = formatFirebaseAuthError(err);
      if (msg) setError(msg);
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!email.trim() || !password) {
      setError('Please enter your email address and password.');
      return;
    }
    setBusy(true);
    try {
      const signedIn = await signInWithEmail(email, password);
      if (!signedIn.emailVerified) {
        setMode('verify_email');
        setInfo('Please check your inbox and verify your email address before chatting.');
        return;
      }
      onShowToast(`Welcome, ${signedIn.displayName || 'back'}!`);
      onAuthenticated?.(signedIn);
      onClose();
    } catch (err) {
      const msg = formatFirebaseAuthError(err);
      if (msg) setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!fullName.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (!country.trim()) {
      setError('Please enter your country.');
      return;
    }
    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setBusy(true);
    try {
      if (referralCode.trim()) {
        savePendingReferralCode(referralCode);
      }
      const created = await createEmailAccount({
        fullName,
        email,
        password,
        country,
        phone,
      });
      setMode('verify_email');
      setInfo(
        `Verification link sent to ${created.email}. Open your inbox, click the link, then tap Continue below.`
      );
    } catch (err) {
      const msg = formatFirebaseAuthError(err);
      if (msg) setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleCheckVerification = async () => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const reloaded = await refreshCurrentUser();
      if (reloaded && reloaded.emailVerified) {
        onShowToast(`Email verified! Welcome, ${reloaded.displayName || 'to EVARADO'}`);
        onAuthenticated?.(reloaded);
        onClose();
      } else {
        setError(
          'Your email is not verified yet. Please click the verification link sent to your inbox (check Spam folder too).'
        );
      }
    } catch (err) {
      const msg = formatFirebaseAuthError(err);
      if (msg) setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      await resendVerificationEmail();
      setInfo(`Verification email re-sent to ${user?.email || email}.`);
    } catch (err) {
      const msg = formatFirebaseAuthError(err);
      if (msg) setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!email.trim()) {
      setError('Enter your registered email address.');
      return;
    }
    setBusy(true);
    try {
      await resetEmailPassword(email);
      setInfo(`Password reset instructions sent to ${email.trim()}.`);
    } catch (err) {
      const msg = formatFirebaseAuthError(err);
      if (msg) setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchAccount = async () => {
    setError(null);
    setInfo(null);
    await signOut(auth).catch(() => {});
    setMode('sign_in');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sign in or create EVARADO account"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-black/10 dark:bg-[#0f0f11] dark:ring-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/[0.08] px-6 py-4 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            {mode !== 'sign_in' && mode !== 'verify_email' && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setInfo(null);
                  setMode('sign_in');
                }}
                aria-label="Back to sign in"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#27272a]"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <img
              src="/assets/aistudio/file_000000005e309210b1584c5311a2b4be_a58cf2cf.png"
              alt=""
              className="h-7 w-7 rounded-lg object-cover"
            />
            <h2 className="font-display text-base font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
              {mode === 'sign_in'
                ? 'Sign in to EVARADO'
                : mode === 'create_account'
                  ? 'Create your account'
                  : mode === 'verify_email'
                    ? 'Verify your email'
                    : 'Reset password'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign-in modal"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#27272a]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="custom-scrollbar flex-1 space-y-4 overflow-y-auto p-6">
          {error && (
            <div className="space-y-2 rounded-2xl bg-[#fce8e6] px-4 py-3 text-xs leading-relaxed text-[#8c1d18] dark:bg-[#2a1414] dark:text-[#f2b8b5]">
              <p>{error}</p>
              {typeof window !== 'undefined' &&
                /android/i.test(navigator.userAgent || '') &&
                /chrome|webview|storage|popup|blocked/i.test(error) && (
                  <a
                    href={`intent://${window.location.host}${window.location.pathname}${window.location.search}#Intent;scheme=https;package=com.android.chrome;end`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#8c1d18] px-3 py-1.5 text-[11px] font-semibold text-white dark:bg-[#f2b8b5] dark:text-black"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span>Open in Chrome for Google Sign-In</span>
                  </a>
                )}
            </div>
          )}

          {info && (
            <div className="rounded-2xl bg-[#e8f0fe] px-4 py-3 text-xs leading-relaxed text-[#041e49] dark:bg-[#1c1c1f] dark:text-[#f4f4f5]">
              {info}
            </div>
          )}

          {mode !== 'verify_email' &&
            mode !== 'reset_password' &&
            isEmbeddedAndroidWebView() && (
              <div className="rounded-2xl bg-[#eaf2ff] px-4 py-3 text-xs leading-relaxed text-[#041e49] dark:bg-[#161618] dark:text-[#e4e4e7]">
                <p className="font-semibold">Android App WebView detected</p>
                <p className="mt-0.5 text-[11.5px] opacity-90">
                  Google blocks OAuth redirects inside WebView APKs. Use{' '}
                  <strong>Email &amp; Password</strong> below (works directly inside the APK), or
                  tap below to open in Chrome for Google login:
                </p>
                {typeof window !== 'undefined' && (
                  <a
                    href={`intent://${window.location.host}${window.location.pathname}${window.location.search}#Intent;scheme=https;package=com.android.chrome;end`}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#1a73e8] px-3.5 py-1.5 text-[11px] font-semibold text-white dark:bg-[#f4f4f5] dark:text-black"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span>Open in Chrome</span>
                  </a>
                )}
              </div>
            )}

          {mode === 'verify_email' ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-2xl bg-[#f8fafd] p-4 ring-1 ring-black/[0.06] dark:bg-[#1c1c1f] dark:ring-white/10">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#1a73e8] dark:text-[#f4f4f5]" />
                <div className="text-xs leading-relaxed text-[#444746] dark:text-[#d4d4d8]">
                  Signed in as{' '}
                  <strong className="font-semibold text-[#1f1f1f] dark:text-white">
                    {user?.email || email}
                  </strong>
                  . Please verify your email address via the link in your inbox to unlock chatting and cloud sync.
                </div>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCheckVerification()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#1a73e8] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1557b0] disabled:opacity-60 dark:bg-[#f4f4f5] dark:text-black dark:hover:bg-white"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                <span>I&apos;ve verified my email — Continue</span>
              </button>

              <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleResend()}
                  className="font-medium text-[#1a73e8] hover:underline disabled:opacity-60 dark:text-[#f4f4f5]"
                >
                  Resend verification link
                </button>
                <button
                  type="button"
                  onClick={() => void handleSwitchAccount()}
                  className="text-[#5f6368] hover:underline dark:text-[#a1a1aa]"
                >
                  Use another account
                </button>
              </div>
            </div>
          ) : mode === 'reset_password' ? (
            <form onSubmit={(e) => void handleResetPassword(e)} className="space-y-4">
              <p className="text-xs leading-relaxed text-[#5f6368] dark:text-[#a1a1aa]">
                Enter the email address linked to your account and we&apos;ll send you a reset link.
              </p>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                  Email address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5f6368]" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="min-h-[42px] w-full rounded-xl border border-black/10 bg-[#f8fafd] pl-10 pr-3.5 text-sm text-[#1f1f1f] outline-none focus:bg-white focus:ring-2 focus:ring-[#1a73e8]/40 dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:focus:bg-black"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#1a73e8] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1557b0] disabled:opacity-60 dark:bg-[#f4f4f5] dark:text-black"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Send reset email</span>
              </button>
            </form>
          ) : (
            <>
              {/* Google OAuth Button */}
              <button
                type="button"
                disabled={googleBusy || busy}
                onClick={() => void handleGoogle()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-full border border-black/15 bg-white px-4 text-sm font-medium text-[#1f1f1f] shadow-sm transition-colors hover:bg-[#f8fafd] disabled:opacity-60 dark:border-white/15 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:hover:bg-[#323538]"
              >
                {googleBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                )}
                <span>Continue with Google</span>
              </button>

              <div className="flex items-center gap-3 text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                <span className="h-px flex-1 bg-black/10 dark:bg-white/10" />
                <span>or use any email address</span>
                <span className="h-px flex-1 bg-black/10 dark:bg-white/10" />
              </div>

              {mode === 'sign_in' ? (
                <form onSubmit={(e) => void handleEmailSignIn(e)} className="space-y-3.5">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                      Email address
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5f6368]" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@domain.com"
                        className="min-h-[42px] w-full rounded-xl border border-black/10 bg-[#f8fafd] pl-10 pr-3.5 text-sm text-[#1f1f1f] outline-none focus:bg-white focus:ring-2 focus:ring-[#1a73e8]/40 dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:focus:bg-black"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setInfo(null);
                          setMode('reset_password');
                        }}
                        className="text-[11px] font-medium text-[#1a73e8] hover:underline dark:text-[#f4f4f5]"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5f6368]" />
                      <input
                        type="password"
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter password"
                        className="min-h-[42px] w-full rounded-xl border border-black/10 bg-[#f8fafd] pl-10 pr-3.5 text-sm text-[#1f1f1f] outline-none focus:bg-white focus:ring-2 focus:ring-[#1a73e8]/40 dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:focus:bg-black"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy || googleBusy}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#1a73e8] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1557b0] disabled:opacity-60 dark:bg-[#f4f4f5] dark:text-black dark:hover:bg-white"
                  >
                    {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>Sign in with Email</span>
                  </button>

                  <p className="pt-1 text-center text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                    Don&apos;t have a Gmail or want a fresh account?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setInfo(null);
                        setMode('create_account');
                      }}
                      className="font-semibold text-[#1a73e8] hover:underline dark:text-[#f4f4f5]"
                    >
                      Create account
                    </button>
                  </p>
                </form>
              ) : (
                <form onSubmit={(e) => void handleCreateAccount(e)} className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                      Full name <span className="text-[#b3261e]">*</span>
                    </label>
                    <div className="relative">
                      <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5f6368]" />
                      <input
                        type="text"
                        required
                        maxLength={80}
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Aarav Sharma"
                        className="min-h-[40px] w-full rounded-xl border border-black/10 bg-[#f8fafd] pl-10 pr-3.5 text-sm text-[#1f1f1f] outline-none focus:bg-white focus:ring-2 focus:ring-[#1a73e8]/40 dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:focus:bg-black"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                        Region <span className="text-[#b3261e]">*</span>
                      </label>
                      <select
                        value={region}
                        onChange={(e) => setRegion(e.target.value === 'IN' ? 'IN' : 'INTL')}
                        aria-label="Account region"
                        className="min-h-[40px] w-full rounded-xl border border-black/10 bg-[#f8fafd] px-3 text-sm text-[#1f1f1f] outline-none focus:bg-white focus:ring-2 focus:ring-[#1a73e8]/40 dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:focus:bg-black"
                      >
                        <option value="IN">India (INR ₹)</option>
                        <option value="INTL">International (USD $)</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                        Country <span className="text-[#b3261e]">*</span>
                      </label>
                      <div className="relative">
                        <Globe className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5f6368]" />
                        <input
                          type="text"
                          required
                          maxLength={64}
                          value={country}
                          onChange={(e) => setCountry(e.target.value)}
                          placeholder="e.g. USA, UK, UAE"
                          className="min-h-[40px] w-full rounded-xl border border-black/10 bg-[#f8fafd] pl-8 pr-3 text-sm text-[#1f1f1f] outline-none focus:bg-white focus:ring-2 focus:ring-[#1a73e8]/40 dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:focus:bg-black"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                      Phone number <span className="text-[#5f6368] dark:text-[#a1a1aa]">(optional)</span>
                    </label>
                    <div className="relative">
                      <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5f6368]" />
                      <input
                        type="tel"
                        maxLength={24}
                        autoComplete="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98... or +1 555..."
                        className="min-h-[40px] w-full rounded-xl border border-black/10 bg-[#f8fafd] pl-10 pr-3.5 text-sm text-[#1f1f1f] outline-none focus:bg-white focus:ring-2 focus:ring-[#1a73e8]/40 dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:focus:bg-black"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                      Email address <span className="text-[#b3261e]">*</span>
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5f6368]" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@outlook.com, @yahoo.com, or any email"
                        className="min-h-[40px] w-full rounded-xl border border-black/10 bg-[#f8fafd] pl-10 pr-3.5 text-sm text-[#1f1f1f] outline-none focus:bg-white focus:ring-2 focus:ring-[#1a73e8]/40 dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:focus:bg-black"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                      Password <span className="text-[#b3261e]">*</span>
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5f6368]" />
                      <input
                        type="password"
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="At least 6 characters"
                        className="min-h-[40px] w-full rounded-xl border border-black/10 bg-[#f8fafd] pl-10 pr-3.5 text-sm text-[#1f1f1f] outline-none focus:bg-white focus:ring-2 focus:ring-[#1a73e8]/40 dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:focus:bg-black"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                      Referral code <span className="text-[#5f6368] dark:text-[#a1a1aa]">(optional)</span>
                    </label>
                    <div className="relative">
                      <Gift className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5f6368]" />
                      <input
                        type="text"
                        maxLength={16}
                        value={referralCode}
                        onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                        placeholder="e.g. CHK8A4F19"
                        className="min-h-[40px] w-full rounded-xl border border-black/10 bg-[#f8fafd] pl-10 pr-3.5 font-mono text-sm uppercase text-[#1f1f1f] outline-none focus:bg-white focus:ring-2 focus:ring-[#1a73e8]/40 dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:focus:bg-black"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy || googleBusy}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#1a73e8] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1557b0] disabled:opacity-60 dark:bg-[#f4f4f5] dark:text-black dark:hover:bg-white"
                  >
                    {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>Create Account & Send Verification</span>
                  </button>

                  <p className="pt-1 text-center text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setInfo(null);
                        setMode('sign_in');
                      }}
                      className="font-semibold text-[#1a73e8] hover:underline dark:text-[#f4f4f5]"
                    >
                      Sign in
                    </button>
                  </p>
                </form>
              )}

              <div className="flex items-center justify-center gap-1.5 pt-1 text-center text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#188038] dark:text-[#81c995]" />
                <span>All accounts start on the Free tier. Pro unlocks via Google Play.</span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
