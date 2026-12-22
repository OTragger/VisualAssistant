import { useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, LogOut, Mail, Moon, RefreshCw, Sun } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useI18n } from '../../i18n';

type AuthMode = 'signin' | 'register' | 'reset';

function BrandMark() {
  return (
    <svg
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-accent"
    >
      <rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 10.5V8.5H10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16 10.5V8.5H14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 13.5V15.5H10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16 13.5V15.5H14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="2" fill="currentColor" />
    </svg>
  );
}

function mapFirebaseAuthError(err: unknown, tAuthErrors: Record<string, string>): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err && typeof err.code === 'string'
      ? err.code
      : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return tAuthErrors.invalidCredentials;
    case 'auth/email-already-in-use':
      return tAuthErrors.emailInUse;
    case 'auth/weak-password':
      return tAuthErrors.weakPassword;
    case 'auth/invalid-email':
      return tAuthErrors.invalidEmail;
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return tAuthErrors.popupClosed;
    case 'auth/operation-not-allowed':
      return tAuthErrors.providerDisabled;
    case 'auth/too-many-requests':
      return tAuthErrors.tooManyRequests;
    default:
      return tAuthErrors.generic;
  }
}

export function AuthView({
  theme,
  onSetTheme,
}: {
  theme: 'dark' | 'light';
  onSetTheme: (next: 'dark' | 'light') => void;
}) {
  const { t, uiLanguage, setUiLanguage } = useI18n();
  const {
    user,
    isVerified,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    resetPassword,
    resendVerificationEmail,
    refreshVerificationStatus,
    logout,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleGoogle = async () => {
    setError(null);
    setNotice(null);
    setIsBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(mapFirebaseAuthError(err, t.auth.errors));
    } finally {
      setIsBusy(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setIsBusy(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
      } else if (mode === 'register') {
        await registerWithEmail(email, password, displayName);
      } else {
        await resetPassword(email);
        setNotice(t.auth.resetSent);
      }
    } catch (err) {
      setError(mapFirebaseAuthError(err, t.auth.errors));
    } finally {
      setIsBusy(false);
    }
  };

  const handleResend = async () => {
    setError(null);
    setNotice(null);
    setIsBusy(true);
    try {
      await resendVerificationEmail();
      setNotice(t.auth.verifyResent);
    } catch (err) {
      setError(mapFirebaseAuthError(err, t.auth.errors));
    } finally {
      setIsBusy(false);
    }
  };

  const handleRefreshVerification = async () => {
    setError(null);
    setNotice(null);
    setIsBusy(true);
    try {
      const ok = await refreshVerificationStatus();
      if (!ok) {
        setError(t.auth.verifyStillPending);
      }
    } catch (err) {
      setError(mapFirebaseAuthError(err, t.auth.errors));
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Minimal top utility bar */}
      <header className="flex h-16 items-center justify-between px-6 border-b border-line">
        <div className="flex items-center gap-2.5 whitespace-nowrap">
          <BrandMark />
          <span className="font-display text-[15px] font-semibold tracking-tight text-ink">
            {t.appName}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="inline-flex items-center rounded-lg bg-surface-subtle p-0.5 border border-line">
            <button
              type="button"
              onClick={() => setUiLanguage('fr')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                uiLanguage === 'fr' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
              aria-pressed={uiLanguage === 'fr'}
            >
              FR
            </button>
            <button
              type="button"
              onClick={() => setUiLanguage('en')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                uiLanguage === 'en' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
              aria-pressed={uiLanguage === 'en'}
            >
              EN
            </button>
          </div>
          <button
            type="button"
            onClick={() => onSetTheme(theme === 'dark' ? 'light' : 'dark')}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary hover:text-ink transition-colors"
            aria-label={t.nav.theme}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        {/* Email verification gate when signed in via unverified email/password */}
        {user && !isVerified ? (
          <div className="w-full max-w-md rounded-xl border border-line bg-surface p-8 space-y-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <Mail className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="space-y-2">
              <h1 className="text-xl font-semibold tracking-tight text-ink">{t.auth.verifyTitle}</h1>
              <p className="text-sm leading-relaxed text-ink-secondary">{t.auth.verifyDesc}</p>
              {user.email && (
                <p className="font-mono text-xs text-ink-muted pt-1">{user.email}</p>
              )}
            </div>

            {error && (
              <div role="alert" className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-xs text-danger text-left">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
            {notice && (
              <div role="status" className="flex items-start gap-2 rounded-lg border border-line bg-surface-subtle px-3.5 py-2.5 text-xs text-ink text-left">
                <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-success" aria-hidden="true" />
                <span>{notice}</span>
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={handleRefreshVerification}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-50 transition-colors"
              >
                {isBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{t.auth.verifyRefresh}</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={handleResend}
                className="w-full rounded-lg border border-line bg-surface-subtle px-4 py-2.5 text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-50 transition-colors"
              >
                {t.auth.verifyResend}
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center justify-center gap-1.5 pt-2 text-xs text-ink-muted hover:text-ink transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.auth.logout}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="w-full max-w-md rounded-xl border border-line bg-surface p-7 sm:p-8 space-y-6">
            <div className="space-y-2 text-center">
              <div className="mx-auto flex justify-center mb-3">
                <BrandMark />
              </div>
              <h1 className="text-2xl font-semibold tracking-tight text-ink">{t.appName}</h1>
              <p className="text-sm leading-relaxed text-ink-secondary">{t.auth.subtitle}</p>
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={handleGoogle}
              className="w-full inline-flex items-center justify-center gap-2.5 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-50 transition-colors"
            >
              {isBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{t.auth.googleButton}</span>
            </button>

            <div className="flex items-center gap-3 text-xs text-ink-muted">
              <div className="h-px flex-1 bg-line" />
              <span>{t.auth.orDivider}</span>
              <div className="h-px flex-1 bg-line" />
            </div>

            <div className="inline-flex w-full rounded-lg bg-surface-subtle p-1 border border-line">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                  setNotice(null);
                }}
                className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  mode === 'signin' ? 'bg-surface text-ink shadow-xs' : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {t.auth.tabSignIn}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                  setNotice(null);
                }}
                className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  mode === 'register' ? 'bg-surface text-ink shadow-xs' : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {t.auth.tabRegister}
              </button>
            </div>

            {error && (
              <div role="alert" className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-xs text-danger">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
            {notice && (
              <div role="status" className="flex items-start gap-2 rounded-lg border border-line bg-surface-subtle px-3.5 py-2.5 text-xs text-ink">
                <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-success" aria-hidden="true" />
                <span>{notice}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-name" className="block text-xs font-medium text-ink">
                    {t.auth.displayNameLabel}
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    maxLength={120}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={t.auth.displayNamePlaceholder}
                    className="w-full rounded-lg border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="auth-email" className="block text-xs font-medium text-ink">
                  {t.auth.emailLabel}
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t.auth.emailPlaceholder}
                  className="w-full rounded-lg border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                />
              </div>

              {mode !== 'reset' && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-password" className="block text-xs font-medium text-ink">
                    {t.auth.passwordLabel}
                  </label>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={6}
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t.auth.passwordPlaceholder}
                    className="w-full rounded-lg border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={isBusy}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-line bg-surface-subtle px-4 py-2.5 text-sm font-medium text-ink hover:bg-surface-hover disabled:opacity-50 transition-colors"
              >
                {isBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>
                  {mode === 'signin'
                    ? t.auth.signInButton
                    : mode === 'register'
                    ? t.auth.registerButton
                    : t.auth.resetButton}
                </span>
              </button>

              <div className="text-center">
                {mode === 'reset' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signin');
                      setError(null);
                      setNotice(null);
                    }}
                    className="text-xs text-ink-muted hover:text-ink transition-colors"
                  >
                    {t.auth.backToSignIn}
                  </button>
                ) : (
                  mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setError(null);
                        setNotice(null);
                      }}
                      className="text-xs text-ink-muted hover:text-ink transition-colors"
                    >
                      {t.auth.forgotLink}
                    </button>
                  )
                )}
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
