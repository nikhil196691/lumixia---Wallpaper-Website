import { useEffect, useState } from 'react';
import { Check, Pencil, Trash2, X } from 'lucide-react';
import { adminFetch, adminJson, formatBytes, formatDateShort } from '../../lib/api.ts';
import type { Category, ModerationLogItem, ReportItem, Submission } from '../../types/index.ts';

function ProtectedSubmissionImage({
  submissionId,
  variant,
  alt,
  sessionToken,
  className,
}: {
  submissionId: number;
  variant: 'thumbnail' | 'original';
  alt: string;
  sessionToken: string | null;
  className?: string;
}) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [blobMime, setBlobMime] = useState('');

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    adminFetch(`/api/admin/submissions/${submissionId}/media?variant=${variant}`, sessionToken)
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!active || !blob) return;
        createdUrl = URL.createObjectURL(blob);
        setBlobMime(blob.type);
        setObjectUrl(createdUrl);
      })
      .catch(() => {});

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [submissionId, variant, sessionToken]);

  if (!objectUrl) {
    return <div className={`animate-pulse bg-slate-800/70 ${className ?? 'h-full w-full'}`} aria-label={alt} />;
  }

  if (blobMime.startsWith('video/')) {
    return <video src={objectUrl} muted loop autoPlay playsInline className={className} aria-label={alt} />;
  }

  return <img src={objectUrl} alt={alt} className={className} />;
}

interface AdminSubmissionsPanelProps {
  sessionToken: string | null;
}

export function AdminSubmissionsPanel({ sessionToken }: AdminSubmissionsPanelProps) {
  const [subTab, setSubTab] = useState<'queue' | 'reports' | 'logs'>('queue');
  const [statusFilter, setStatusFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [logs, setLogs] = useState<ModerationLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Preview & Edit modal
  const [reviewing, setReviewing] = useState<Submission | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editCatId, setEditCatId] = useState('');
  const [editTags, setEditTags] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [busy, setBusy] = useState(false);

  const loadAll = () => {
    setLoading(true);
    setError('');
    Promise.all([
      adminJson<{ submissions: Submission[] }>(
        `/api/admin/submissions?status=${statusFilter}`,
        sessionToken,
      ),
      adminJson<{ categories: Category[] }>('/api/admin/categories', sessionToken),
      adminJson<{ reports: ReportItem[] }>('/api/admin/reports', sessionToken),
      adminJson<{ logs: ModerationLogItem[] }>('/api/admin/moderation-logs', sessionToken),
    ])
      .then(([subRes, catRes, repRes, logRes]) => {
        setSubmissions(subRes.submissions);
        setCategories(catRes.categories);
        setReports(repRes.reports);
        setLogs(logRes.logs);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Unable to load moderation data.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAll();
  }, [statusFilter]);

  const openReview = (sub: Submission) => {
    setReviewing(sub);
    setEditTitle(sub.title);
    setEditDesc(sub.description);
    setEditCatId(sub.categoryId ? String(sub.categoryId) : '');
    setEditTags(sub.tagsText);
    setRejectReason('');
  };

  const handleSaveMeta = async () => {
    if (!reviewing) return;
    setBusy(true);
    try {
      await adminJson(`/api/admin/submissions/${reviewing.id}`, sessionToken, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editTitle,
          description: editDesc,
          categoryId: editCatId ? Number(editCatId) : null,
          tagsText: editTags,
        }),
      });
      setReviewing(null);
      loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save edits.');
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async (sub: Submission, overrideFromModal = false) => {
    setBusy(true);
    try {
      await adminJson(`/api/admin/submissions/${sub.id}/approve`, sessionToken, {
        method: 'POST',
        body: JSON.stringify(
          overrideFromModal
            ? {
                title: editTitle,
                description: editDesc,
                categoryId: editCatId ? Number(editCatId) : null,
              }
            : {},
        ),
      });
      setReviewing(null);
      loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Approval failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async (sub: Submission, reasonText: string) => {
    setBusy(true);
    try {
      await adminJson(`/api/admin/submissions/${sub.id}/reject`, sessionToken, {
        method: 'POST',
        body: JSON.stringify({ reason: reasonText }),
      });
      setReviewing(null);
      loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Rejection failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (sub: Submission) => {
    await adminJson(`/api/admin/submissions/${sub.id}`, sessionToken, { method: 'DELETE' });
    loadAll();
  };

  const handleResolveReport = async (rep: ReportItem, unpublishWallpaper: boolean) => {
    await adminJson(`/api/admin/reports/${rep.id}`, sessionToken, {
      method: 'PATCH',
      body: JSON.stringify({
        status: 'resolved',
        unpublishWallpaper,
        adminNote: unpublishWallpaper ? 'Unpublished by moderator' : 'Reviewed and resolved',
      }),
    });
    loadAll();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900 p-1 w-full sm:w-auto">
          {[
            { id: 'queue', label: 'Submissions Queue' },
            { id: 'reports', label: `Reports (${reports.filter((r) => r.status === 'open').length})` },
            { id: 'logs', label: 'Moderation Logs' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as typeof subTab)}
              className={`flex-1 sm:flex-initial rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                subTab === tab.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {subTab === 'queue' && (
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900 p-1 w-full sm:w-auto">
            {(['pending', 'approved', 'rejected', 'all'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`flex-1 sm:flex-initial rounded-md px-2.5 py-1.5 sm:py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                  statusFilter === s
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {subTab === 'queue' && (
        <div className="grid grid-cols-1 gap-4">
          {loading ? (
            <div className="h-40 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800/70" />
          ) : submissions.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-10 text-center text-xs text-slate-500">
              No submissions in the {statusFilter} queue.
            </div>
          ) : (
            submissions.map((sub) => (
              <div
                key={sub.id}
                className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-4 min-w-0">
                  <button
                    type="button"
                    onClick={() => openReview(sub)}
                    className="h-40 w-full sm:h-20 sm:w-32 shrink-0 overflow-hidden rounded-lg bg-slate-900"
                  >
                    <ProtectedSubmissionImage
                      submissionId={sub.id}
                      variant="thumbnail"
                      alt={sub.title}
                      sessionToken={sessionToken}
                      className="h-full w-full object-cover"
                    />
                  </button>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {sub.title}
                      </h3>
                      {sub.mediaType === 'live' && (
                        <span className="rounded bg-blue-600/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-blue-400">
                          Live
                        </span>
                      )}
                      <span className="text-[11px] font-medium capitalize text-slate-500">
                        · {sub.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {sub.categoryName} · <span className="font-mono">{sub.resolution}</span> ·{' '}
                      {formatBytes(sub.fileSize)} · {formatDateShort(sub.createdAt)}
                      {sub.ownerUsername ? ` · @${sub.ownerUsername}` : ''}
                    </p>
                    {sub.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                        {sub.description}
                      </p>
                    )}
                    {sub.rejectionReason && (
                      <p className="text-xs text-red-600 dark:text-red-400">
                        Rejection note: {sub.rejectionReason}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openReview(sub)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Review / Edit</span>
                  </button>
                  {sub.status !== 'approved' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleApprove(sub)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Approve</span>
                    </button>
                  )}
                  {sub.status === 'pending' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleReject(sub, '')}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Reject</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(sub)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                    aria-label="Delete submission"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'reports' && (
        <div className="space-y-4">
          {reports.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-10 text-center text-xs text-slate-500">
              No copyright or content reports filed.
            </div>
          ) : (
            reports.map((rep) => (
              <div
                key={rep.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-4"
              >
                <div className="space-y-1 text-xs">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {rep.wallpaperTitle || `Wallpaper #${rep.wallpaperId}`} ·{' '}
                    <span className="capitalize">{rep.reason}</span> ·{' '}
                    <span className="capitalize text-slate-500">{rep.status}</span>
                  </p>
                  <p className="text-slate-600 dark:text-slate-400">{rep.details}</p>
                  {rep.reporterEmail && (
                    <p className="text-slate-400">Reporter: {rep.reporterEmail}</p>
                  )}
                </div>
                {rep.status === 'open' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleResolveReport(rep, false)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium"
                    >
                      Dismiss / Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResolveReport(rep, true)}
                      className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                    >
                      Unpublish Wallpaper
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'logs' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520]">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="p-3 font-medium">Action</th>
                <th className="p-3 font-medium">Details</th>
                <th className="p-3 font-medium">Moderator</th>
                <th className="p-3 font-medium text-right">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="p-3 font-semibold capitalize text-slate-900 dark:text-white">{log.action}</td>
                  <td className="p-3 text-slate-600 dark:text-slate-400">{log.note}</td>
                  <td className="p-3 text-slate-700 dark:text-slate-300">{log.adminName || 'Admin'}</td>
                  <td className="p-3 text-right font-mono text-slate-400">{formatDateShort(log.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Detailed Review & Edit Modal */}
      {reviewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Review Submission
              </h2>
              <button type="button" onClick={() => setReviewing(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-hidden rounded-xl bg-slate-950 max-h-72 flex items-center justify-center">
              <ProtectedSubmissionImage
                submissionId={reviewing.id}
                variant="original"
                alt={reviewing.title}
                sessionToken={sessionToken}
                className="max-h-72 object-contain"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Title</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Category</label>
                <select
                  value={editCatId}
                  onChange={(e) => setEditCatId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="text-xs space-y-3">
              <div>
                <label className="block font-medium mb-1">Description</label>
                <textarea
                  rows={2}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Tags</label>
                <input
                  type="text"
                  value={editTags}
                  onChange={(e) => setEditTags(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
                />
              </div>
              {reviewing.status === 'pending' && (
                <div>
                  <label className="block font-medium mb-1">Optional Rejection Reason</label>
                  <input
                    type="text"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="e.g., Low clarity or watermark detected"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
                  />
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveMeta}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold"
              >
                Save Edits
              </button>
              {reviewing.status !== 'approved' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleApprove(reviewing, true)}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Approve &amp; Publish
                </button>
              )}
              {reviewing.status === 'pending' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleReject(reviewing, rejectReason)}
                  className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  Reject Submission
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
