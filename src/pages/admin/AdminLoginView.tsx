import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { apiJson } from '../../lib/api.ts';
import { auth, signInWithGoogle } from '../../lib/firebase.ts';
import type { AdminUser } from '../../types/index.ts';

interface AdminLoginViewProps {
  onAuthenticated: (admin: AdminUser, sessionToken: string | null) => void;
  onNavigate: (path: string) => void;
}

export function AdminLoginView({ onAuthenticated, onNavigate }: AdminLoginViewProps) {
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [checking, setChecking] = useState(true);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // Bootstrap fields (shown only once if no password admin exists yet)
  const [bootUsername, setBootUsername] = useState('admin');
  const [bootEmail, setBootEmail] = useState('');
  const [bootDisplayName, setBootDisplayName] = useState('Lumixia Admin');
  const [bootPassword, setBootPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [requestCandidate, setRequestCandidate] = useState<{
    email: string;
    idToken: string;
  } | null>(null);
  const [requestNote, setRequestNote] = useState('');

  useEffect(() => {
    apiJson<{ needsBootstrap: boolean }>('/api/admin/auth/status')
      .then((res) => setNeedsBootstrap(res.needsBootstrap))
      .catch(() => {})
      .finally(() => setChecking(false));
  }, []);

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setRequestCandidate(null);
    setLoading(true);
    try {
      const res = await apiJson<{ token: string; admin: AdminUser }>('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      onAuthenticated(res.admin, res.token);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const res = await apiJson<{ token: string; admin: AdminUser }>('/api/admin/auth/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: bootUsername.trim(),
          email: bootEmail.trim(),
          displayName: bootDisplayName.trim(),
          password: bootPassword,
        }),
      });
      onAuthenticated(res.admin, res.token);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to claim administrator account.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setNotice('');
    setRequestCandidate(null);
    setLoading(true);
    try {
      const cred = await signInWithGoogle();
      const idToken = await cred.user.getIdToken();
      const response = await fetch('/api/admin/auth/google', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 403 && data?.canRequestAccess && cred.user.email) {
          setRequestCandidate({ email: cred.user.email, idToken });
        }
        if (auth.currentUser) {
          await auth.signOut().catch(() => {});
        }
        setError(data?.error || 'This Google account is not approved to administer Lumixia.');
        return;
      }
      onAuthenticated(data.admin, null);
    } catch (err: unknown) {
      if (auth.currentUser) {
        await auth.signOut().catch(() => {});
      }
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitAccessRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestCandidate) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiJson<{ message: string }>('/api/admin/auth/request-access', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${requestCandidate.idToken}`,
        },
        body: JSON.stringify({ note: requestNote.trim() }),
      });
      setNotice(res.message);
      setRequestCandidate(null);
      setRequestNote('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to submit access request.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[72vh] sm:min-h-[78vh] max-w-md items-center px-4 py-8 sm:py-12">
      <div className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-5 sm:p-7 space-y-6">
        <div className="space-y-2">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            {needsBootstrap ? 'Claim Lumixia Admin Account' : 'Lumixia Administration'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {needsBootstrap
              ? 'First-run setup: set the initial administrator credentials below, or sign in with your authorized Google account.'
              : 'Restricted access for authorized Lumixia administrators only.'}
          </p>
        </div>

        {checking ? (
          <div className="h-32 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/60" />
        ) : needsBootstrap ? (
          <form onSubmit={handleBootstrap} className="space-y-3.5">
            <div>
              <label htmlFor="boot-user" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Username
              </label>
              <input
                id="boot-user"
                type="text"
                required
                value={bootUsername}
                onChange={(e) => setBootUsername(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="boot-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Admin Email
              </label>
              <input
                id="boot-email"
                type="email"
                required
                value={bootEmail}
                onChange={(e) => setBootEmail(e.target.value)}
                placeholder="admin@lumixia.app"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="boot-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Display Name
              </label>
              <input
                id="boot-name"
                type="text"
                required
                value={bootDisplayName}
                onChange={(e) => setBootDisplayName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="boot-pass" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Password (min 10 characters)
              </label>
              <input
                id="boot-pass"
                type="password"
                required
                minLength={10}
                value={bootPassword}
                onChange={(e) => setBootPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
              />
            </div>

            {error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {loading ? 'Creating...' : 'Claim Admin Access'}
            </button>
          </form>
        ) : (
          <form onSubmit={handlePasswordLogin} className="space-y-4">
            <div>
              <label htmlFor="admin-id" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Username or Email
              </label>
              <input
                id="admin-id"
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="admin or admin@lumixia.app"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="admin-pw" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Password
              </label>
              <input
                id="admin-pw"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
              />
            </div>

            {error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        )}

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
          <span className="mx-3 shrink text-[11px] text-slate-400">or</span>
          <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
        </div>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          <span>Sign in with Google</span>
        </button>

        {notice && (
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-xs text-emerald-700 dark:text-emerald-300">
            {notice}
          </div>
        )}

        {requestCandidate && (
          <form
            onSubmit={handleSubmitAccessRequest}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-4 space-y-3 text-xs"
          >
            <p className="font-medium text-slate-800 dark:text-slate-200">
              Request access for <span className="font-semibold">{requestCandidate.email}</span>?
            </p>
            <textarea
              rows={2}
              value={requestNote}
              onChange={(e) => setRequestNote(e.target.value)}
              placeholder="Optional note for the site owner (e.g., your role)"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setRequestCandidate(null);
                  setRequestNote('');
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {loading ? 'Sending...' : 'Request Access'}
              </button>
            </div>
          </form>
        )}

        <div className="text-center">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
          >
            Return to Lumixia
          </button>
        </div>
      </div>
    </div>
  );
}
