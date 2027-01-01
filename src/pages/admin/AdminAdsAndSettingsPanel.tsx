import { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { adminFetch, adminJson } from '../../lib/api.ts';
import type { Advertisement } from '../../types/index.ts';

interface AdminAdsPanelProps {
  sessionToken: string | null;
}

export function AdminAdsPanel({ sessionToken }: AdminAdsPanelProps) {
  const [ads, setAds] = useState<Advertisement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Advertisement | null>(null);
  const [title, setTitle] = useState('');
  const [sponsorName, setSponsorName] = useState('');
  const [description, setDescription] = useState('');
  const [ctaLabel, setCtaLabel] = useState('Learn More');
  const [placement, setPlacement] = useState('homepage_mid');
  const [targetUrl, setTargetUrl] = useState('https://');
  const [imageUrl, setImageUrl] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadAds = () => {
    setLoading(true);
    adminJson<{ ads: Advertisement[] }>('/api/admin/ads', sessionToken)
      .then((res) => setAds(res.ads))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Unable to load ads.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAds();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setSponsorName('');
    setDescription('');
    setCtaLabel('Learn More');
    setPlacement('homepage_mid');
    setTargetUrl('https://');
    setImageUrl('');
    setImageFile(null);
    setStartsAt('');
    setEndsAt('');
    setIsActive(true);
    setModalOpen(true);
  };

  const openEdit = (ad: Advertisement) => {
    setEditing(ad);
    setTitle(ad.title);
    setSponsorName(ad.sponsorName);
    setDescription(ad.description);
    setCtaLabel(ad.ctaLabel);
    setPlacement(ad.placement);
    setTargetUrl(ad.targetUrl);
    setImageUrl(ad.imageUrl);
    setImageFile(null);
    setStartsAt(ad.startsAt ? ad.startsAt.slice(0, 10) : '');
    setEndsAt(ad.endsAt ? ad.endsAt.slice(0, 10) : '');
    setIsActive(ad.isActive);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('title', title);
      fd.append('sponsorName', sponsorName);
      fd.append('description', description);
      fd.append('ctaLabel', ctaLabel);
      fd.append('placement', placement);
      fd.append('targetUrl', targetUrl);
      fd.append('imageUrl', imageUrl);
      fd.append('startsAt', startsAt);
      fd.append('endsAt', endsAt);
      fd.append('isActive', String(isActive));
      if (imageFile) fd.append('image', imageFile);

      const url = editing ? `/api/admin/ads/${editing.id}` : '/api/admin/ads';
      const method = editing ? 'PATCH' : 'POST';
      const res = await adminFetch(url, sessionToken, { method, body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save advertisement.');
      setModalOpen(false);
      loadAds();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save advertisement.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (ad: Advertisement) => {
    await adminJson(`/api/admin/ads/${ad.id}`, sessionToken, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !ad.isActive }),
    });
    loadAds();
  };

  const handleDelete = async (ad: Advertisement) => {
    await adminJson(`/api/admin/ads/${ad.id}`, sessionToken, { method: 'DELETE' });
    loadAds();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Configure clearly labeled sponsor placements across Lumixia pages with campaign scheduling and click telemetry.
        </p>
        <button
          type="button"
          onClick={openCreate}
          className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Add Advertisement</span>
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520]">
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <th className="p-3 font-medium">Campaign</th>
              <th className="p-3 font-medium">Placement</th>
              <th className="p-3 font-medium text-right">Impressions</th>
              <th className="p-3 font-medium text-right">Clicks</th>
              <th className="p-3 font-medium text-right">CTR</th>
              <th className="p-3 font-medium">Status</th>
              <th className="p-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {loading ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-slate-400">Loading campaigns...</td>
              </tr>
            ) : (
              ads.map((ad) => {
                const ctr = ad.impressions > 0 ? ((ad.clicks / ad.impressions) * 100).toFixed(2) : '0.00';
                return (
                  <tr key={ad.id}>
                    <td className="p-3">
                      <p className="font-semibold text-slate-900 dark:text-white">{ad.title}</p>
                      <p className="text-[11px] text-slate-400">{ad.sponsorName}</p>
                    </td>
                    <td className="p-3 font-mono text-slate-600 dark:text-slate-300">{ad.placement}</td>
                    <td className="p-3 text-right font-mono tabular-nums">{ad.impressions.toLocaleString()}</td>
                    <td className="p-3 text-right font-mono tabular-nums">{ad.clicks.toLocaleString()}</td>
                    <td className="p-3 text-right font-mono tabular-nums">{ctr}%</td>
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => toggleActive(ad)}
                        className={`font-medium ${ad.isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}
                      >
                        {ad.isActive ? 'Active' : 'Paused'}
                      </button>
                    </td>
                    <td className="p-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => openEdit(ad)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" onClick={() => handleDelete(ad)} className="rounded p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-3 sm:p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {editing ? 'Edit Advertisement' : 'New Advertisement'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Ad Title *</label>
                  <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Sponsor Name *</label>
                  <input type="text" required value={sponsorName} onChange={(e) => setSponsorName(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2" />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Description</label>
                <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Placement</label>
                  <select value={placement} onChange={(e) => setPlacement(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2">
                    <option value="homepage_mid">Homepage Mid Banner</option>
                    <option value="explore_top">Explore Page Banner</option>
                    <option value="category_banner">Category Page Banner</option>
                    <option value="detail_sidebar">Wallpaper Detail Sidebar</option>
                    <option value="footer_strip">Footer Strip</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Button Label</label>
                  <input type="text" value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2" />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Destination URL *</label>
                <input type="url" required value={targetUrl} onChange={(e) => setTargetUrl(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Start Date</label>
                  <input type="date" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2" />
                </div>
                <div>
                  <label className="block font-medium mb-1">End Date</label>
                  <input type="date" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2" />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Banner Image (optional upload)</label>
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setImageFile(e.target.files?.[0] ?? null)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-2" />
              </div>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                <span>Campaign active</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 font-semibold">Cancel</button>
                <button type="submit" disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white">
                  {saving ? 'Saving...' : 'Save Campaign'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminSettingsPanel({ sessionToken }: { sessionToken: string | null }) {
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    adminJson<{ settings: Record<string, string> }>('/api/admin/settings', sessionToken)
      .then((res) => setSettings(res.settings))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatus('');
    try {
      const res = await adminJson<{ settings: Record<string, string> }>('/api/admin/settings', sessionToken, {
        method: 'PUT',
        body: JSON.stringify({ settings }),
      });
      setSettings(res.settings);
      setStatus('Website settings updated.');
    } catch (err: unknown) {
      setStatus(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="h-64 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800/70" />;
  }

  return (
    <form onSubmit={handleSave} className="max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-6 space-y-5 text-xs">
      <div>
        <label className="block font-semibold mb-1.5">Site Name</label>
        <input
          type="text"
          value={settings['siteName'] ?? 'Lumixia'}
          onChange={(e) => setSettings((s) => ({ ...s, siteName: e.target.value }))}
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm"
        />
      </div>

      <div>
        <label className="block font-semibold mb-1.5">Tagline</label>
        <input
          type="text"
          value={settings['tagline'] ?? 'Wallpapers for Every Mood.'}
          onChange={(e) => setSettings((s) => ({ ...s, tagline: e.target.value }))}
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm"
        />
      </div>

      <div>
        <label className="block font-semibold mb-1.5">Hero Headline</label>
        <input
          type="text"
          value={settings['heroHeadline'] ?? ''}
          onChange={(e) => setSettings((s) => ({ ...s, heroHeadline: e.target.value }))}
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm"
        />
      </div>

      <div>
        <label className="block font-semibold mb-1.5">Hero Supporting Text</label>
        <textarea
          rows={3}
          value={settings['heroSubtext'] ?? ''}
          onChange={(e) => setSettings((s) => ({ ...s, heroSubtext: e.target.value }))}
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block font-semibold mb-1.5">Contact Email</label>
          <input
            type="email"
            value={settings['contactEmail'] ?? ''}
            onChange={(e) => setSettings((s) => ({ ...s, contactEmail: e.target.value }))}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block font-semibold mb-1.5">Copyright / DMCA Email</label>
          <input
            type="email"
            value={settings['dmcaEmail'] ?? ''}
            onChange={(e) => setSettings((s) => ({ ...s, dmcaEmail: e.target.value }))}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-6 pt-1">
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={settings['submissionsEnabled'] !== 'false'}
            onChange={(e) => setSettings((s) => ({ ...s, submissionsEnabled: String(e.target.checked) }))}
          />
          <span>Accept public wallpaper submissions</span>
        </label>

        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={settings['adsEnabled'] !== 'false'}
            onChange={(e) => setSettings((s) => ({ ...s, adsEnabled: String(e.target.checked) }))}
          />
          <span>Display active advertisements</span>
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">{status}</span>
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>
    </form>
  );
}
