import { useEffect, useState } from 'react';
import { adminJson, formatCompactNumber } from '../../lib/api.ts';
import type { AnalyticsData } from '../../types/index.ts';

interface AdminAnalyticsPanelProps {
  sessionToken: string | null;
  mode: 'overview' | 'analytics';
  onSwitchSection?: (section: 'wallpapers' | 'submissions' | 'ads') => void;
}

export function AdminAnalyticsPanel({
  sessionToken,
  mode,
  onSwitchSection,
}: AdminAnalyticsPanelProps) {
  const [range, setRange] = useState<'today' | '7d' | '30d' | 'custom'>('30d');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAnalytics = () => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ range });
    if (range === 'custom' && fromDate) params.set('from', fromDate);
    if (range === 'custom' && toDate) params.set('to', toDate);

    adminJson<AnalyticsData>(`/api/admin/analytics?${params.toString()}`, sessionToken)
      .then((res) => setData(res))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Unable to load analytics.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (range !== 'custom' || (fromDate && toDate)) {
      loadAnalytics();
    }
  }, [range, fromDate, toDate]);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800/70" />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800/70" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-4 text-sm text-red-700 dark:text-red-300">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const { overview, timeline, topDownloaded, topViewed, popularCategories } = data;
  const maxBar = Math.max(1, ...timeline.map((t) => Math.max(t.downloads, t.views)));

  return (
    <div className="space-y-8">
      {/* KPI Overview Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Wallpapers', value: overview.totalWallpapers, sub: `${overview.totalCategories} categories` },
          { label: 'Total Downloads', value: formatCompactNumber(overview.totalDownloads), sub: `${formatCompactNumber(overview.totalViews)} views` },
          {
            label: 'Pending Submissions',
            value: overview.pendingSubmissions,
            sub: `${overview.approvedSubmissions} approved · ${overview.rejectedSubmissions} rejected`,
          },
          {
            label: 'Active Advertisements',
            value: overview.activeAds,
            sub: `${formatCompactNumber(overview.totalAdImpressions)} impr · ${overview.totalAdClicks} clicks`,
          },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-4 space-y-1"
          >
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{card.label}</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">{card.value}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">{card.sub}</p>
          </div>
        ))}
      </div>

      {mode === 'overview' && overview.pendingSubmissions > 0 && onSwitchSection && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-4">
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              {overview.pendingSubmissions} community {overview.pendingSubmissions === 1 ? 'submission awaits' : 'submissions await'} moderation
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Review pending uploads and copyright reports before publishing.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSwitchSection('submissions')}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            Open Moderation Queue
          </button>
        </div>
      )}

      {/* Date Range Controls */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Downloads &amp; Views Activity
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Daily event distribution across the selected timeframe.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900 p-1 w-full sm:w-auto">
              {[
                { id: 'today', label: 'Today' },
                { id: '7d', label: 'Last 7 Days' },
                { id: '30d', label: 'Last 30 Days' },
                { id: 'custom', label: 'Custom' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRange(opt.id as typeof range)}
                  className={`flex-1 sm:flex-initial rounded-md px-2.5 py-1.5 sm:py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    range === opt.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {range === 'custom' && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-slate-900 dark:text-slate-100"
                />
                <span className="text-slate-400">to</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-slate-900 dark:text-slate-100"
                />
              </div>
            )}
          </div>
        </div>

        {timeline.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No download or view events recorded in this timeframe yet.
          </p>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" />
                Downloads
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-slate-400 dark:bg-slate-600" />
                Views
              </span>
            </div>
            <div className="flex items-end gap-2 h-44 pt-4 overflow-x-auto pb-2">
              {timeline.map((item) => (
                <div key={item.day} className="flex flex-1 min-w-[28px] flex-col items-center gap-1.5 h-full justify-end">
                  <div className="flex items-end gap-1 h-32 w-full justify-center">
                    <div
                      title={`${item.day}: ${item.downloads} downloads`}
                      className="w-2.5 rounded-t bg-blue-600 transition-all"
                      style={{ height: `${Math.max(4, Math.round((item.downloads / maxBar) * 100))}%` }}
                    />
                    <div
                      title={`${item.day}: ${item.views} views`}
                      className="w-2.5 rounded-t bg-slate-300 dark:bg-slate-700 transition-all"
                      style={{ height: `${Math.max(4, Math.round((item.views / maxBar) * 100))}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 whitespace-nowrap">
                    {item.day.slice(5)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Tables: Top Downloaded & Popular Categories */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Most Downloaded Wallpapers
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[320px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 font-medium">Wallpaper</th>
                  <th className="py-2 font-medium text-right">Downloads</th>
                  <th className="py-2 font-medium text-right">Views</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {topDownloaded.map((wp) => (
                  <tr key={wp.id}>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={wp.thumbnailUrl}
                          alt={wp.title}
                          className="h-8 w-12 rounded object-cover shrink-0 bg-slate-800"
                        />
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[180px]">
                            {wp.title}
                          </p>
                          <p className="text-[11px] font-mono text-slate-400">{wp.resolution}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 text-right font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                      {wp.downloadCount.toLocaleString()}
                    </td>
                    <td className="py-2.5 text-right font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {wp.viewCount.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Popular Categories
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[320px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 font-medium">Category</th>
                  <th className="py-2 font-medium text-right">Wallpapers</th>
                  <th className="py-2 font-medium text-right">Downloads</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {popularCategories.map((cat) => (
                  <tr key={cat.id}>
                    <td className="py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      {cat.name}
                    </td>
                    <td className="py-2.5 text-right font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {cat.wallpaperCount}
                    </td>
                    <td className="py-2.5 text-right font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                      {cat.downloads.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {mode === 'analytics' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Most Viewed Wallpapers
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[400px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 font-medium">Title</th>
                  <th className="py-2 font-medium">Resolution</th>
                  <th className="py-2 font-medium text-right">Views</th>
                  <th className="py-2 font-medium text-right">Downloads</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {topViewed.map((wp) => (
                  <tr key={wp.id}>
                    <td className="py-2.5 font-medium text-slate-900 dark:text-slate-100">{wp.title}</td>
                    <td className="py-2.5 font-mono text-slate-500 dark:text-slate-400">{wp.resolution}</td>
                    <td className="py-2.5 text-right font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                      {wp.viewCount.toLocaleString()}
                    </td>
                    <td className="py-2.5 text-right font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {wp.downloadCount.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
