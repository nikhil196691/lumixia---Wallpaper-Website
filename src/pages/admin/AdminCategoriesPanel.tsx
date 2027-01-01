import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil, Plus, Trash2, X } from 'lucide-react';
import { adminFetch, adminJson } from '../../lib/api.ts';
import type { Category } from '../../types/index.ts';

interface AdminCategoriesPanelProps {
  sessionToken: string | null;
}

export function AdminCategoriesPanel({ sessionToken }: AdminCategoriesPanelProps) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [accentHex, setAccentHex] = useState('#2563EB');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [isVisible, setIsVisible] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadCategories = () => {
    setLoading(true);
    adminJson<{ categories: Category[] }>('/api/admin/categories', sessionToken)
      .then((res) => setCategories(res.categories))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Unable to load categories.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadCategories();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setAccentHex('#2563EB');
    setCoverImageUrl('');
    setCoverFile(null);
    setIsVisible(true);
    setModalOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setName(cat.name);
    setDescription(cat.description);
    setAccentHex(cat.accentHex || '#2563EB');
    setCoverImageUrl(cat.coverImageUrl);
    setCoverFile(null);
    setIsVisible(cat.isVisible);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('name', name);
      fd.append('description', description);
      fd.append('accentHex', accentHex);
      fd.append('coverImageUrl', coverImageUrl);
      fd.append('isVisible', String(isVisible));
      if (coverFile) fd.append('cover', coverFile);

      const url = editing ? `/api/admin/categories/${editing.id}` : '/api/admin/categories';
      const method = editing ? 'PATCH' : 'POST';

      const res = await adminFetch(url, sessionToken, { method, body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save category.');
      setModalOpen(false);
      loadCategories();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save category.');
    } finally {
      setSaving(false);
    }
  };

  const toggleVisibility = async (cat: Category) => {
    await adminJson(`/api/admin/categories/${cat.id}`, sessionToken, {
      method: 'PATCH',
      body: JSON.stringify({ isVisible: !cat.isVisible }),
    });
    loadCategories();
  };

  const moveCategory = async (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= categories.length) return;
    const copy = [...categories];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    setCategories(copy);
    await adminJson('/api/admin/categories/reorder', sessionToken, {
      method: 'POST',
      body: JSON.stringify({ orderedIds: copy.map((c) => c.id) }),
    });
  };

  const handleDelete = async (cat: Category) => {
    await adminJson(`/api/admin/categories/${cat.id}`, sessionToken, { method: 'DELETE' });
    loadCategories();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Manage, hide, reorder, and customize cover artwork for all public wallpaper categories.
        </p>
        <button
          type="button"
          onClick={openCreate}
          className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>New Category</span>
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520]">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <th className="p-3 font-medium">Order</th>
              <th className="p-3 font-medium">Category</th>
              <th className="p-3 font-medium">Description</th>
              <th className="p-3 font-medium text-right">Wallpapers</th>
              <th className="p-3 font-medium">Visibility</th>
              <th className="p-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {loading ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-slate-400">Loading categories...</td>
              </tr>
            ) : (
              categories.map((cat, idx) => (
                <tr key={cat.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                  <td className="p-3">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveCategory(idx, -1)}
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                        aria-label={`Move ${cat.name} up`}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === categories.length - 1}
                        onClick={() => moveCategory(idx, 1)}
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                        aria-label={`Move ${cat.name} down`}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-3">
                      {cat.coverImageUrl ? (
                        <img src={cat.coverImageUrl} alt={cat.name} className="h-9 w-14 rounded object-cover shrink-0 bg-slate-800" />
                      ) : (
                        <div className="h-9 w-14 rounded shrink-0" style={{ backgroundColor: cat.accentHex }} />
                      )}
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{cat.name}</p>
                        <p className="text-[11px] font-mono text-slate-400">/{cat.slug}</p>
                      </div>
                    </div>
                  </td>
                  <td className="p-3 text-slate-600 dark:text-slate-400 max-w-xs truncate">
                    {cat.description || '—'}
                  </td>
                  <td className="p-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {cat.wallpaperCount ?? 0}
                  </td>
                  <td className="p-3">
                    <span className={cat.isVisible ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-400'}>
                      {cat.isVisible ? 'Visible' : 'Hidden'}
                    </span>
                  </td>
                  <td className="p-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleVisibility(cat)}
                        className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title={cat.isVisible ? 'Hide category' : 'Show category'}
                      >
                        {cat.isVisible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(cat)}
                        className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Edit category"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(cat)}
                        className="rounded p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                        title="Delete category"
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

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-3 sm:p-4">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {editing ? `Edit ${editing.name}` : 'Create Category'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-medium mb-1">Category Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Upload Cover Image (optional)</label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setCoverFile(e.target.files?.[0] ?? null)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-2"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Or Cover URL</label>
                  <input
                    type="text"
                    value={coverImageUrl}
                    onChange={(e) => setCoverImageUrl(e.target.value)}
                    placeholder="/uploads/..."
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Accent Color</label>
                  <input
                    type="color"
                    value={accentHex}
                    onChange={(e) => setAccentHex(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-1"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={isVisible} onChange={(e) => setIsVisible(e.target.checked)} />
                <span>Visible on public site</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 font-semibold">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white">
                  {saving ? 'Saving...' : 'Save Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
