import { useEffect, useState } from 'react';
import { Ban, CheckCircle2, Eye, Search, Trash2, X } from 'lucide-react';
import { adminJson, formatCompactNumber, formatDateShort } from '../../lib/api.ts';
import type { AdminManagedUser, AdminUserDetailUpload } from '../../types/index.ts';

interface AdminUsersPanelProps {
  sessionToken: string | null;
}

export function AdminUsersPanel({ sessionToken }: AdminUsersPanelProps) {
  const [users, setUsers] = useState<AdminManagedUser[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended' | 'deletion_requested'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedUser, setSelectedUser] = useState<AdminManagedUser | null>(null);
  const [userUploads, setUserUploads] = useState<AdminUserDetailUpload[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [suspendTarget, setSuspendTarget] = useState<AdminManagedUser | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [busy, setBusy] = useState(false);

  const loadUsers = () => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    if (search.trim()) params.set('q', search.trim());
    if (statusFilter !== 'all') params.set('status', statusFilter);
    adminJson<{ users: AdminManagedUser[] }>(`/api/admin/users?${params.toString()}`, sessionToken)
      .then((res) => setUsers(res.users))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Unable to load users.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadUsers();
  }, [statusFilter]);

  const openProfile = async (user: AdminManagedUser) => {
    setSelectedUser(user);
    setLoadingDetail(true);
    try {
      const res = await adminJson<{ user: AdminManagedUser; uploads: AdminUserDetailUpload[] }>(
        `/api/admin/users/${user.id}`,
        sessionToken,
      );
      setSelectedUser((prev) => ({ ...(prev ?? user), ...res.user }));
      setUserUploads(res.uploads);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load user profile.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleToggleStatus = async (user: AdminManagedUser, nextStatus: 'active' | 'suspended', reason?: string) => {
    setBusy(true);
    setError('');
    try {
      await adminJson(`/api/admin/users/${user.id}/status`, sessionToken, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, reason }),
      });
      setSuspendTarget(null);
      setSuspendReason('');
      loadUsers();
      if (selectedUser?.id === user.id) {
        setSelectedUser({ ...selectedUser, status: nextStatus, suspendedReason: reason ?? null });
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update account status.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveUpload = async (userId: number, submissionId: number) => {
    setBusy(true);
    setError('');
    try {
      await adminJson(`/api/admin/users/${userId}/uploads/${submissionId}`, sessionToken, {
        method: 'DELETE',
      });
      setUserUploads((prev) => prev.filter((u) => u.id !== submissionId));
      loadUsers();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to remove upload.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadUsers();
          }}
          className="relative flex-1 max-w-md"
        >
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by username, name, or email..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111520] pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
          />
        </form>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'active', label: 'Active' },
              { id: 'suspended', label: 'Suspended' },
              { id: 'deletion_requested', label: 'Deletion Requests' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                statusFilter === f.id
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520]">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <th className="p-3 font-medium">User</th>
              <th className="p-3 font-medium">Email</th>
              <th className="p-3 font-medium text-right">Uploads</th>
              <th className="p-3 font-medium text-right">Downloads</th>
              <th className="p-3 font-medium">Status</th>
              <th className="p-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {loading ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-slate-400">
                  Loading registered users...
                </td>
              </tr>
            ) : users.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-slate-400">
                  No registered users match this filter.
                </td>
              </tr>
            ) : (
              users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                  <td className="p-3">
                    <div className="flex items-center gap-2.5">
                      {u.avatarUrl ? (
                        <img
                          src={u.avatarUrl}
                          alt={u.displayName}
                          className="h-8 w-8 rounded-full object-cover bg-slate-800 shrink-0"
                        />
                      ) : (
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600/20 text-[11px] font-bold text-blue-500 shrink-0">
                          {u.displayName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-white truncate">{u.displayName}</p>
                        <p className="text-[11px] text-slate-400 truncate">@{u.username}</p>
                      </div>
                    </div>
                  </td>
                  <td className="p-3">
                    <p className="text-slate-700 dark:text-slate-300">{u.email}</p>
                    <p className="text-[11px] text-slate-400">
                      {u.emailVerified ? 'Verified' : 'Unverified'}
                    </p>
                  </td>
                  <td className="p-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {u.totalUploads}
                    {u.pendingCount > 0 && (
                      <span className="block text-[11px] text-amber-500 font-sans">{u.pendingCount} pending</span>
                    )}
                  </td>
                  <td className="p-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {formatCompactNumber(u.totalDownloads)}
                  </td>
                  <td className="p-3">
                    <div className="space-y-0.5 text-[11px]">
                      <p
                        className={
                          u.status === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                            : 'text-red-600 dark:text-red-400 font-medium'
                        }
                      >
                        {u.status === 'active' ? 'Active' : 'Suspended'}
                      </p>
                      {u.deletionRequestedAt && (
                        <p className="text-amber-500 font-medium">Deletion requested</p>
                      )}
                    </div>
                  </td>
                  <td className="p-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openProfile(u)}
                        title="View profile and uploads"
                        className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      {u.status === 'active' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSuspendTarget(u);
                            setSuspendReason('');
                          }}
                          title="Suspend account"
                          className="rounded p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Ban className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(u, 'active')}
                          disabled={busy}
                          title="Reactivate account"
                          className="rounded p-1.5 text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* User Detail Modal */}
      {selectedUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="User profile details"
        >
          <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1220] p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white break-words">
                  {selectedUser.displayName} (@{selectedUser.username})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 break-all sm:break-words">
                  {selectedUser.email} · Joined {formatDateShort(selectedUser.createdAt)}
                </p>
                {selectedUser.bio && (
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{selectedUser.bio}</p>
                )}
                {selectedUser.suspendedReason && (
                  <p className="mt-2 text-xs text-red-500">Suspended: {selectedUser.suspendedReason}</p>
                )}
                {selectedUser.deletionRequestedAt && (
                  <p className="mt-2 text-xs text-amber-500">
                    Deletion requested on {formatDateShort(selectedUser.deletionRequestedAt)}
                    {selectedUser.deletionReason ? ` — "${selectedUser.deletionReason}"` : ''}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                User Uploads ({userUploads.length})
              </h3>
              {loadingDetail ? (
                <p className="text-xs text-slate-400 py-4">Loading uploads...</p>
              ) : userUploads.length === 0 ? (
                <p className="text-xs text-slate-400 py-4">This user has not uploaded any wallpapers yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-800">
                  {userUploads.map((up) => (
                    <div key={up.id} className="flex items-center justify-between gap-3 p-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-white truncate">{up.title}</p>
                        <p className="text-[11px] text-slate-400">
                          {up.resolution} · {up.mediaType === 'live' ? 'Live' : 'Static'} ·{' '}
                          <span className="capitalize">{up.status}</span> · {up.downloadCount} downloads
                        </p>
                        {up.rejectionReason && (
                          <p className="text-[11px] text-red-400 mt-0.5">Reason: {up.rejectionReason}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRemoveUpload(selectedUser.id, up.id)}
                        title="Remove upload"
                        className="rounded p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Suspend Confirmation Modal */}
      {suspendTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Suspend user account"
        >
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1220] p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Suspend @{suspendTarget.username}?
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              All active sessions for this user will be revoked immediately. You can reactivate the account later.
            </p>
            <textarea
              rows={3}
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              placeholder="Optional reason shown to the user..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-red-500 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSuspendTarget(null)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleToggleStatus(suspendTarget, 'suspended', suspendReason.trim())}
                className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {busy ? 'Suspending...' : 'Suspend Account'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
