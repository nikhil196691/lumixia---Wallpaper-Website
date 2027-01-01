import { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Mail, UserPlus } from 'lucide-react';
import { apiJson } from '../lib/api.ts';
import { updateDocumentSeo } from '../lib/seo.ts';
import type { AppUser, UserStats } from '../types/index.ts';

interface AuthSuccessPayload {
  token: string;
  user: AppUser;
  stats: UserStats;
  verificationEmailSent?: boolean;
  devVerificationPath?: string;
}

interface AuthPageProps {
  mode: 'login' | 'register' | 'forgot-password' | 'reset-password' | 'verify-email';
  queryParams: URLSearchParams;
  onAuthenticated: (token: string, user: AppUser, stats: UserStats) => void;
  onNavigate: (path: string) => void;
}

export function AuthPages({ mode, queryParams, onAuthenticated, onNavigate }: AuthPageProps) {
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [devVerifyLink, setDevVerifyLink] = useState('');

  const tokenParam = queryParams.get('token') ?? '';

  useEffect(() => {
    setError('');
    setMessage('');
    setDevVerifyLink('');
    const titles: Record<AuthPageProps['mode'], string> = {
      login: 'Sign In — Lumixia',
      register: 'Create Account — Lumixia',
      'forgot-password': 'Forgot Password — Lumixia',
      'reset-password': 'Reset Password — Lumixia',
      'verify-email': 'Verify Email — Lumixia',
    };
    updateDocumentSeo({
      title: titles[mode],
      description: 'Manage your Lumixia account, profile, and wallpaper submissions.',
      canonicalPath: `/${mode}`,
    });
  }, [mode]);

  // Auto-verify email when visiting /verify-email?token=...
  useEffect(() => {
    if (mode !== 'verify-email') return;
    if (!tokenParam) {
      setError('Missing verification token. Please use the link sent to your email address.');
      return;
    }
    setSubmitting(true);
    apiJson<{ ok: boolean; message: string }>('/api/users/auth/verify-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: tokenParam }),
    })
      .then((res) => setMessage(res.message))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Verification failed.'))
      .finally(() => setSubmitting(false));
  }, [mode, tokenParam]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiJson<AuthSuccessPayload>('/api/users/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      onAuthenticated(res.token, res.user, res.stats);
      onNavigate('/dashboard');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiJson<AuthSuccessPayload>('/api/users/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim().toLowerCase(),
          displayName: displayName.trim(),
          email: email.trim(),
          password,
        }),
      });
      onAuthenticated(res.token, res.user, res.stats);
      if (res.devVerificationPath) {
        setDevVerifyLink(res.devVerificationPath);
        setMessage(
          'Account created! SMTP is not configured in this preview environment, so you can verify your email using the direct link below.',
        );
      } else {
        onNavigate('/dashboard');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setSubmitting(true);
    try {
      const res = await apiJson<{ ok: boolean; message: string }>('/api/users/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      setMessage(res.message);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to process request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiJson<{ ok: boolean; message: string }>('/api/users/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: tokenParam, password }),
      });
      setMessage(res.message);
      setPassword('');
      setConfirmPassword('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-10 sm:py-20">
      <div className="liquid-glass rounded-2xl p-5 sm:p-8 space-y-6">
        {mode === 'login' && (
          <>
            <div className="space-y-1.5">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Sign in to Lumixia
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                Access your dashboard, manage your uploads, and track approval status.
              </p>
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="login-identifier" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Email or Username
                </label>
                <input
                  id="login-identifier"
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="you@example.com or username"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => onNavigate('/forgot-password')}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl liquid-glass-primary py-2.5 text-sm font-semibold text-white disabled:opacity-60"
              >
                {submitting ? 'Signing in...' : 'Sign In'}
              </button>
            </form>

            <p className="text-center text-xs text-slate-600 dark:text-slate-400">
              Don&apos;t have an account?{' '}
              <button
                type="button"
                onClick={() => onNavigate('/register')}
                className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                Create an account
              </button>
            </p>
          </>
        )}

        {mode === 'register' && (
          <>
            <div className="space-y-1.5">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600/15 text-blue-500 mb-1">
                <UserPlus className="h-5 w-5" />
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Create your account
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                Upload static or live wallpapers, track reviews, and manage your creator profile.
              </p>
            </div>

            {message && devVerifyLink ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                  {message}
                </div>
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate(devVerifyLink)}
                    className="w-full rounded-xl liquid-glass-primary py-2.5 text-sm font-semibold text-white"
                  >
                    Verify Email Now
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/dashboard')}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Go to Dashboard
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleRegister} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="reg-username" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Username
                    </label>
                    <input
                      id="reg-username"
                      type="text"
                      required
                      minLength={3}
                      maxLength={30}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="alex_art"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-display" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Display Name
                    </label>
                    <input
                      id="reg-display"
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Email Address
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="reg-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Password
                    </label>
                    <input
                      id="reg-password"
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="8+ characters"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-confirm" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Confirm Password
                    </label>
                    <input
                      id="reg-confirm"
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repeat password"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>

                {error && (
                  <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl liquid-glass-primary py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {submitting ? 'Creating account...' : 'Create Account'}
                </button>
              </form>
            )}

            <p className="text-center text-xs text-slate-600 dark:text-slate-400">
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                Sign in
              </button>
            </p>
          </>
        )}

        {mode === 'forgot-password' && (
          <>
            <div className="space-y-1.5">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600/15 text-blue-500 mb-1">
                <Mail className="h-5 w-5" />
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Recover your password
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                Enter your registered email address and we&apos;ll send a secure reset link if an account exists.
              </p>
            </div>

            <form onSubmit={handleForgot} className="space-y-4">
              <div>
                <label htmlFor="forgot-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Email Address
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}
              {message && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                  {message}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl liquid-glass-primary py-2.5 text-sm font-semibold text-white disabled:opacity-60"
              >
                {submitting ? 'Sending link...' : 'Send Reset Link'}
              </button>
            </form>

            <p className="text-center text-xs">
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                Back to Sign In
              </button>
            </p>
          </>
        )}

        {mode === 'reset-password' && (
          <>
            <div className="space-y-1.5">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600/15 text-blue-500 mb-1">
                <KeyRound className="h-5 w-5" />
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Set a new password
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                Choose a strong password with at least 8 characters.
              </p>
            </div>

            <form onSubmit={handleReset} className="space-y-4">
              <div>
                <label htmlFor="reset-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  New Password
                </label>
                <input
                  id="reset-password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="reset-confirm" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Confirm New Password
                </label>
                <input
                  id="reset-confirm"
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}
              {message && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                  {message}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !tokenParam}
                className="w-full rounded-xl liquid-glass-primary py-2.5 text-sm font-semibold text-white disabled:opacity-60"
              >
                {submitting ? 'Updating...' : 'Reset Password'}
              </button>
            </form>

            <p className="text-center text-xs">
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                Go to Sign In
              </button>
            </p>
          </>
        )}

        {mode === 'verify-email' && (
          <div className="text-center space-y-4 py-4">
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-blue-600/15 text-blue-500">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Email Verification
            </h1>
            {submitting && <p className="text-sm text-slate-500 dark:text-slate-400">Verifying your link...</p>}
            {message && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                {message}
              </div>
            )}
            {error && (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}
            <div className="pt-2 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('/dashboard')}
                className="rounded-lg liquid-glass-primary px-4 py-2 text-xs font-semibold text-white"
              >
                Open Dashboard
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Sign In
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
