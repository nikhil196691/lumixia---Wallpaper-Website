import { useEffect, useState } from 'react';
import { Eye, EyeOff, Image as ImageIcon, Pencil, Plus, RefreshCw, Star, Trash2, X } from 'lucide-react';
import { adminFetch, adminJson, formatBytes } from '../../lib/api.ts';
import type { Category, Wallpaper } from '../../types/index.ts';

function AdminWallpaperThumb({
  wallpaper,
  sessionToken,
}: {
  wallpaper: Wallpaper;
  sessionToken: string | null;
}) {
  const isProtected =
    !wallpaper.isPublished &&
    (wallpaper.thumbnailUrl?.startsWith('/api/media/submissions/') ||
      wallpaper.imageUrl?.startsWith('/api/media/submissions/') ||
      wallpaper.thumbnailUrl?.startsWith('/uploads/submissions/') ||
      wallpaper.imageUrl?.startsWith('/uploads/submissions/'));
  const [srcIndex, setSrcIndex] = useState(0);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [blobFailed, setBlobFailed] = useState(false);

  const directCandidates = [wallpaper.thumbnailUrl, wallpaper.imageUrl].filter(
    (u, idx, arr): u is string => Boolean(u?.trim()) && arr.indexOf(u) === idx,
  );

  useEffect(() => {
    setSrcIndex(0);
    setBlobFailed(false);
    setBlobUrl(null);
  }, [wallpaper.id, wallpaper.thumbnailUrl, wallpaper.imageUrl, isProtected]);

  useEffect(() => {
    if (!isProtected && srcIndex < directCandidates.length) return;
    let active = true;
    let objectUrl: string | null = null;

    const loadAuthMedia = async () => {
      for (const variant of ['thumbnail', 'original'] as const) {
        try {
          const res = await adminFetch(`/api/admin/wallpapers/${wallpaper.id}/media?variant=${variant}`, sessionToken);
          if (!res.ok) continue;
          const blob = await res.blob();
          if (!active) return;
          objectUrl = URL.createObjectURL(blob);
          setBlobUrl(objectUrl);
          return;
        } catch {
          // Try next variant
        }
      }
      if (active) setBlobFailed(true);
    };

    void loadAuthMedia();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [isProtected, srcIndex, directCandidates.length, wallpaper.id, sessionToken]);

  if (!isProtected && srcIndex < directCandidates.length) {
    return (
      <img
        src={directCandidates[srcIndex]}
        alt={wallpaper.title}
        onError={() => setSrcIndex((prev) => prev + 1)}
        className="h-10 w-16 rounded object-cover shrink-0 bg-slate-800"
      />
    );
  }

  if (blobUrl) {
    return (
      <img
        src={blobUrl}
        alt={wallpaper.title}
        className="h-10 w-16 rounded object-cover shrink-0 bg-slate-800"
      />
    );
  }

  return (
    <div
      className="flex h-10 w-16 items-center justify-center rounded bg-slate-800/80 text-slate-400 shrink-0"
      title={blobFailed ? 'Image file unavailable on storage' : 'Loading preview...'}
      aria-label={wallpaper.title}
    >
      <ImageIcon className="h-4 w-4 opacity-60" />
    </div>
  );
}

interface AdminWallpapersPanelProps {
  sessionToken: string | null;
}

export function AdminWallpapersPanel({ sessionToken }: AdminWallpapersPanelProps) {
  const [wallpapers, setWallpapers] = useState<Wallpaper[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Upload New Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCatId, setNewCatId] = useState('');
  const [newTags, setNewTags] = useState('');
  const [newSource, setNewSource] = useState('Lumixia Curated');
  const [newLicense, setNewLicense] = useState('Lumixia Free Personal & Desktop License');
  const [newFeatured, setNewFeatured] = useState(false);
  const [newFile, setNewFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  // Edit Metadata Modal
  const [editing, setEditing] = useState<Wallpaper | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editCatId, setEditCatId] = useState('');
  const [editTags, setEditTags] = useState('');
  const [editSource, setEditSource] = useState('');
  const [editLicense, setEditLicense] = useState('');
  const [editFeatured, setEditFeatured] = useState(false);
  const [editPublished, setEditPublished] = useState(true);

  const loadData = () => {
    setLoading(true);
    Promise.all([
      adminJson<{ wallpapers: Wallpaper[] }>('/api/admin/wallpapers', sessionToken),
      adminJson<{ categories: Category[] }>('/api/admin/categories', sessionToken),
    ])
      .then(([wpRes, catRes]) => {
        setWallpapers(wpRes.wallpapers);
        setCategories(catRes.categories);
        if (!newCatId && catRes.categories[0]) {
          setNewCatId(String(catRes.categories[0].id));
        }
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Unable to load wallpapers.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const filtered = wallpapers.filter((w) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      w.title.toLowerCase().includes(q) ||
      (w.categoryName || '').toLowerCase().includes(q) ||
      w.resolution.toLowerCase().includes(q)
    );
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFile) {
      setError('Select an image file.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('image', newFile);
      fd.append('title', newTitle);
      fd.append('description', newDesc);
      fd.append('categoryId', newCatId);
      fd.append('tags', newTags);
      fd.append('sourceName', newSource);
      fd.append('licenseType', newLicense);
      fd.append('isFeatured', String(newFeatured));
      fd.append('isPublished', 'true');

      const res = await adminFetch('/api/admin/wallpapers', sessionToken, {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed.');
      setCreateOpen(false);
      setNewTitle('');
      setNewDesc('');
      setNewTags('');
      setNewFile(null);
      setNewFeatured(false);
      loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (wp: Wallpaper) => {
    setEditing(wp);
    setEditTitle(wp.title);
    setEditDesc(wp.description);
    setEditCatId(wp.categoryId ? String(wp.categoryId) : '');
    setEditTags(wp.tags.join(', '));
    setEditSource(wp.sourceName);
    setEditLicense(wp.licenseType);
    setEditFeatured(wp.isFeatured);
    setEditPublished(wp.isPublished);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await adminJson(`/api/admin/wallpapers/${editing.id}`, sessionToken, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editTitle,
          description: editDesc,
          categoryId: editCatId ? Number(editCatId) : null,
          tags: editTags,
          sourceName: editSource,
          licenseType: editLicense,
          isFeatured: editFeatured,
          isPublished: editPublished,
        }),
      });
      setEditing(null);
      loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update wallpaper.');
    } finally {
      setSaving(false);
    }
  };

  const handleReplaceFile = async (id: number, file: File | null) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('image', file);
    try {
      const res = await adminFetch(`/api/admin/wallpapers/${id}/replace`, sessionToken, {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Replacement failed.');
      loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'File replacement failed.');
    }
  };

  const handleToggle = async (wp: Wallpaper, field: 'isFeatured' | 'isPublished') => {
    await adminJson(`/api/admin/wallpapers/${wp.id}`, sessionToken, {
      method: 'PATCH',
      body: JSON.stringify({ [field]: !wp[field] }),
    });
    loadData();
  };

  const handleDelete = async (wp: Wallpaper) => {
    await adminJson(`/api/admin/wallpapers/${wp.id}`, sessionToken, { method: 'DELETE' });
    loadData();
  };

  const handleBulk = async (action: 'publish' | 'hide' | 'feature' | 'unfeature' | 'delete') => {
    if (selectedIds.length === 0) return;
    await adminJson('/api/admin/wallpapers/bulk', sessionToken, {
      method: 'POST',
      body: JSON.stringify({ ids: selectedIds, action }),
    });
    setSelectedIds([]);
    loadData();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 flex-1">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search wallpapers by title, category, or resolution..."
            className="w-full max-w-md rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Upload Wallpaper</span>
        </button>
      </div>

      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50 dark:bg-blue-950/30 px-4 py-2.5 text-xs">
          <span className="font-semibold text-blue-900 dark:text-blue-200 tabular-nums">
            {selectedIds.length} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => handleBulk('publish')} className="rounded-md bg-white dark:bg-slate-900 px-2.5 py-1 font-medium border border-slate-200 dark:border-slate-700">
              Publish
            </button>
            <button type="button" onClick={() => handleBulk('hide')} className="rounded-md bg-white dark:bg-slate-900 px-2.5 py-1 font-medium border border-slate-200 dark:border-slate-700">
              Hide
            </button>
            <button type="button" onClick={() => handleBulk('feature')} className="rounded-md bg-white dark:bg-slate-900 px-2.5 py-1 font-medium border border-slate-200 dark:border-slate-700">
              Feature
            </button>
            <button type="button" onClick={() => handleBulk('unfeature')} className="rounded-md bg-white dark:bg-slate-900 px-2.5 py-1 font-medium border border-slate-200 dark:border-slate-700">
              Unfeature
            </button>
            <button type="button" onClick={() => handleBulk('delete')} className="rounded-md bg-red-600 px-2.5 py-1 font-medium text-white">
              Delete
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520]">
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <th className="p-3 w-8">
                <input
                  type="checkbox"
                  aria-label="Select all wallpapers"
                  checked={filtered.length > 0 && selectedIds.length === filtered.length}
                  onChange={(e) => setSelectedIds(e.target.checked ? filtered.map((w) => w.id) : [])}
                />
              </th>
              <th className="p-3 font-medium">Wallpaper</th>
              <th className="p-3 font-medium">Category</th>
              <th className="p-3 font-medium">Specs</th>
              <th className="p-3 font-medium text-right">Downloads</th>
              <th className="p-3 font-medium">Status</th>
              <th className="p-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {loading ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-slate-400">Loading wallpapers...</td>
              </tr>
            ) : (
              filtered.map((wp) => (
                <tr key={wp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                  <td className="p-3">
                    <input
                      type="checkbox"
                      aria-label={`Select ${wp.title}`}
                      checked={selectedIds.includes(wp.id)}
                      onChange={(e) =>
                        setSelectedIds((prev) =>
                          e.target.checked ? [...prev, wp.id] : prev.filter((x) => x !== wp.id),
                        )
                      }
                    />
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-3">
                      <AdminWallpaperThumb wallpaper={wp} sessionToken={sessionToken} />
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[200px]">
                          {wp.title}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate max-w-[200px]">
                          {wp.tags.join(', ') || 'No tags'}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="p-3 text-slate-700 dark:text-slate-300">{wp.categoryName}</td>
                  <td className="p-3">
                    <p className="font-mono text-slate-900 dark:text-slate-100">{wp.resolution}</p>
                    <p className="text-[11px] text-slate-400 capitalize">
                      {wp.deviceType} · {formatBytes(wp.fileSize)}
                    </p>
                  </td>
                  <td className="p-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {wp.downloadCount.toLocaleString()}
                  </td>
                  <td className="p-3">
                    <div className="text-[11px] space-y-0.5">
                      <p className={wp.isPublished ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-amber-600 dark:text-amber-400 font-medium'}>
                        {wp.isPublished ? 'Published' : 'Hidden'}
                      </p>
                      {wp.isFeatured && (
                        <p className="text-blue-600 dark:text-blue-400 font-medium">Featured</p>
                      )}
                    </div>
                  </td>
                  <td className="p-3 text-right">
                    <div className="inline-flex items-center gap-0.5 sm:gap-1">
                      <button
                        type="button"
                        onClick={() => handleToggle(wp, 'isFeatured')}
                        title={wp.isFeatured ? 'Unfeature' : 'Feature'}
                        className={`rounded p-2 sm:p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 ${
                          wp.isFeatured ? 'text-blue-600' : 'text-slate-400'
                        }`}
                      >
                        <Star className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggle(wp, 'isPublished')}
                        title={wp.isPublished ? 'Hide' : 'Publish'}
                        className="rounded p-2 sm:p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {wp.isPublished ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      </button>
                      <label
                        title="Replace image file"
                        className="cursor-pointer rounded p-2 sm:p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="sr-only"
                          onChange={(e) => handleReplaceFile(wp.id, e.target.files?.[0] ?? null)}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => openEdit(wp)}
                        title="Edit details"
                        className="rounded p-2 sm:p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(wp)}
                        title="Delete wallpaper"
                        className="rounded p-2 sm:p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Create Wallpaper Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-3 sm:p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">Upload New Wallpaper</h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-medium mb-1">Image File *</label>
                <input
                  type="file"
                  required
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setNewFile(e.target.files?.[0] ?? null)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Title *</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Category</label>
                  <select
                    value={newCatId}
                    onChange={(e) => setNewCatId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Tags</label>
                  <input
                    type="text"
                    value={newTags}
                    onChange={(e) => setNewTags(e.target.value)}
                    placeholder="4k, dark, minimal"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Description</label>
                <textarea
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Source</label>
                  <input
                    type="text"
                    value={newSource}
                    onChange={(e) => setNewSource(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">License</label>
                  <input
                    type="text"
                    value={newLicense}
                    onChange={(e) => setNewLicense(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={newFeatured} onChange={(e) => setNewFeatured(e.target.checked)} />
                <span>Feature on homepage</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 font-semibold">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white">
                  {saving ? 'Uploading...' : 'Publish Wallpaper'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Metadata Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-3 sm:p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">Edit Wallpaper Details</h2>
              <button type="button" onClick={() => setEditing(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-medium mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Category</label>
                  <select
                    value={editCatId}
                    onChange={(e) => setEditCatId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
                  >
                    <option value="">Uncategorized</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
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
              </div>
              <div>
                <label className="block font-medium mb-1">Description</label>
                <textarea
                  rows={2}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Source</label>
                  <input
                    type="text"
                    value={editSource}
                    onChange={(e) => setEditSource(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">License</label>
                  <input
                    type="text"
                    value={editLicense}
                    onChange={(e) => setEditLicense(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
                  />
                </div>
              </div>
              <div className="flex items-center gap-6">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={editPublished} onChange={(e) => setEditPublished(e.target.checked)} />
                  <span>Published</span>
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={editFeatured} onChange={(e) => setEditFeatured(e.target.checked)} />
                  <span>Featured</span>
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 font-semibold">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white">
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
