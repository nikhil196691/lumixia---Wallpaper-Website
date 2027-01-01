import { useEffect, useState } from 'react';
import { Check, Shield, Trash2, UserPlus, X } from 'lucide-react';
import { adminJson, formatDateShort } from '../../lib/api.ts';
import type { AccessRequestItem, TeamMember } from '../../types/index.ts';

interface AdminTeamPanelProps {
  sessionToken: string | null;
}

interface TeamResponse {
  members: TeamMember[];
  requests: AccessRequestItem[];
  envConfig: {
    hasOwnerEmailEnv: boolean;
    envAllowedCount: number;
    hasEnvPassword: boolean;
  };
}

export function AdminTeamPanel({ sessionToken }: AdminTeamPanelProps) {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [requests, setRequests] = useState<AccessRequestItem[]>([]);
  const [envConfig, setEnvConfig] = useState<TeamResponse['envConfig'] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<'admin' | 'moderator'>('admin');
  const [submitting, setSubmitting] = useState(false);

  const [requestRoles, setRequestRoles] = useState<Record<number, 'admin' | 'moderator'>>({});

  const loadTeam = () => {
    setLoading(true);
    setError('');
    adminJson<TeamResponse>('/api/admin/team', sessionToken)
      .then((res) => {
        setMembers(res.members);
        setRequests(res.requests);
        setEnvConfig(res.envConfig);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Unable to load access list.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadTeam();
  }, []);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const res = await adminJson<{ member: TeamMember; reactivated?: boolean }>(
        '/api/admin/team/invite',
        sessionToken,
        {
          method: 'POST',
          body: JSON.stringify({
            email: inviteEmail.trim(),
            displayName: inviteName.trim(),
            role: inviteRole,
          }),
        },
      );
      setNotice(
        res.reactivated
          ? `${res.member.email} has been re-approved as ${res.member.role}.`
          : `${res.member.email} added to the approved list. They can now sign in with Google.`,
      );
      setInviteEmail('');
      setInviteName('');
      setInviteRole('admin');
      loadTeam();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to add approved email.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (member: TeamMember, nextRole: 'admin' | 'moderator') => {
    setError('');
    setNotice('');
    try {
      await adminJson(`/api/admin/team/${member.id}`, sessionToken, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });
      setNotice(`Updated ${member.email} to ${nextRole}.`);
      loadTeam();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update role.');
    }
  };

  const handleToggleActive = async (member: TeamMember) => {
    setError('');
    setNotice('');
    try {
      await adminJson(`/api/admin/team/${member.id}`, sessionToken, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !member.isActive }),
      });
      setNotice(
        !member.isActive
          ? `Restored access for ${member.email}.`
          : `Revoked access and ended active sessions for ${member.email}.`,
      );
      loadTeam();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const handleRemove = async (member: TeamMember) => {
    setError('');
    setNotice('');
    try {
      await adminJson(`/api/admin/team/${member.id}`, sessionToken, {
        method: 'DELETE',
      });
      setNotice(`Removed ${member.email} from the approved list.`);
      loadTeam();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to remove member.');
    }
  };

  const handleApproveRequest = async (reqItem: AccessRequestItem) => {
    setError('');
    setNotice('');
    const role = requestRoles[reqItem.id] ?? 'moderator';
    try {
      await adminJson(`/api/admin/team/requests/${reqItem.id}/approve`, sessionToken, {
        method: 'POST',
        body: JSON.stringify({ role }),
      });
      setNotice(`Approved ${reqItem.email} as ${role}.`);
      loadTeam();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to approve request.');
    }
  };

  const handleDenyRequest = async (reqItem: AccessRequestItem) => {
    setError('');
    setNotice('');
    try {
      await adminJson(`/api/admin/team/requests/${reqItem.id}/deny`, sessionToken, {
        method: 'POST',
      });
      setNotice(`Denied request from ${reqItem.email}.`);
      loadTeam();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to deny request.');
    }
  };

  const pendingRequests = requests.filter((r) => r.status === 'pending');

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-5 flex items-start gap-3">
        <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600/10 text-blue-600 dark:text-blue-400">
          <Shield className="h-4 w-4" />
        </div>
        <div className="space-y-1 text-xs">
          <p className="font-semibold text-slate-900 dark:text-white">Owner-Controlled Admin Access</p>
          <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
            Only the owner and verified email addresses listed below can sign in to the admin console.
            Disabling or removing an account immediately revokes its active sessions.
            {envConfig && (envConfig.hasOwnerEmailEnv || envConfig.envAllowedCount > 0) && (
              <span>
                {' '}
                Environment rules are active
                {envConfig.hasOwnerEmailEnv ? ' (owner email configured)' : ''}
                {envConfig.envAllowedCount > 0 ? ` (${envConfig.envAllowedCount} extra allowlisted)` : ''}.
              </span>
            )}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* Pre-approve / Invite form */}
      <form
        onSubmit={handleInvite}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Pre-Approve an Admin or Moderator</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
          <div className="md:col-span-5">
            <label htmlFor="invite-email" className="block font-medium mb-1">Google Email Address *</label>
            <input
              id="invite-email"
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="teammate@gmail.com"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="md:col-span-3">
            <label htmlFor="invite-name" className="block font-medium mb-1">Display Name</label>
            <input
              id="invite-name"
              type="text"
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="Optional"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="invite-role" className="block font-medium mb-1">Role</label>
            <select
              id="invite-role"
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value === 'moderator' ? 'moderator' : 'admin')}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-slate-900 dark:text-slate-100"
            >
              <option value="admin">Admin</option>
              <option value="moderator">Moderator</option>
            </select>
          </div>
          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {submitting ? 'Adding...' : 'Approve Email'}
            </button>
          </div>
        </div>
      </form>

      {/* Pending Access Requests */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] overflow-hidden">
        <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Pending Access Requests ({pendingRequests.length})
          </h2>
        </div>

        {pendingRequests.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-500">
            No pending access requests right now.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {pendingRequests.map((reqItem) => (
              <div
                key={reqItem.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <p className="font-semibold text-slate-900 dark:text-white truncate">
                    {reqItem.displayName || reqItem.email}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400 truncate">
                    {reqItem.email} · Requested {formatDateShort(reqItem.createdAt)}
                  </p>
                  {reqItem.note && (
                    <p className="text-slate-600 dark:text-slate-300">{reqItem.note}</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    value={requestRoles[reqItem.id] ?? 'moderator'}
                    onChange={(e) =>
                      setRequestRoles((prev) => ({
                        ...prev,
                        [reqItem.id]: e.target.value === 'admin' ? 'admin' : 'moderator',
                      }))
                    }
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5"
                    aria-label={`Role for ${reqItem.email}`}
                  >
                    <option value="moderator">Moderator</option>
                    <option value="admin">Admin</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleApproveRequest(reqItem)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDenyRequest(reqItem)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 px-3 py-1.5 font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Deny</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Authorized Members Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520]">
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <th className="p-3.5 font-medium">Account</th>
              <th className="p-3.5 font-medium">Role</th>
              <th className="p-3.5 font-medium">Sign-In Methods</th>
              <th className="p-3.5 font-medium">Status</th>
              <th className="p-3.5 font-medium">Last Login</th>
              <th className="p-3.5 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {loading ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-slate-400">
                  Loading authorized accounts...
                </td>
              </tr>
            ) : (
              members.map((member) => {
                const isOwner = member.role === 'super_admin';
                return (
                  <tr key={member.id}>
                    <td className="p-3.5">
                      <p className="font-semibold text-slate-900 dark:text-white">{member.displayName}</p>
                      <p className="text-[11px] text-slate-400">{member.email}</p>
                    </td>
                    <td className="p-3.5">
                      {isOwner ? (
                        <span className="font-semibold text-blue-600 dark:text-blue-400">Owner</span>
                      ) : (
                        <select
                          value={member.role}
                          onChange={(e) =>
                            handleRoleChange(member, e.target.value === 'moderator' ? 'moderator' : 'admin')
                          }
                          className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1"
                        >
                          <option value="admin">Admin</option>
                          <option value="moderator">Moderator</option>
                        </select>
                      )}
                    </td>
                    <td className="p-3.5 text-slate-600 dark:text-slate-300">
                      {[
                        member.hasGoogleLinked ? 'Google (linked)' : 'Google (on first sign-in)',
                        member.hasPassword ? 'Password' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </td>
                    <td className="p-3.5">
                      <span
                        className={`font-medium ${
                          member.isActive
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {member.isActive ? 'Approved' : 'Disabled'}
                      </span>
                    </td>
                    <td className="p-3.5 text-slate-500 font-mono">
                      {member.lastLoginAt ? formatDateShort(member.lastLoginAt) : 'Never'}
                    </td>
                    <td className="p-3.5 text-right">
                      {isOwner ? (
                        <span className="text-[11px] text-slate-400">Protected</span>
                      ) : (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleActive(member)}
                            className="rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            {member.isActive ? 'Disable' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemove(member)}
                            className="rounded-md p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                            aria-label={`Remove ${member.email}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
