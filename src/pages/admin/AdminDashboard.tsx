import { useState } from 'react';
import {
  BarChart3,
  FolderTree,
  Image as ImageIcon,
  Inbox,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Settings,
  UserCog,
  Users,
} from 'lucide-react';
import { adminFetch } from '../../lib/api.ts';
import { auth, logOutFirebase } from '../../lib/firebase.ts';
import type { AdminUser } from '../../types/index.ts';
import { AdminAdsPanel, AdminSettingsPanel } from './AdminAdsAndSettingsPanel.tsx';
import { AdminAnalyticsPanel } from './AdminAnalyticsPanel.tsx';
import { AdminCategoriesPanel } from './AdminCategoriesPanel.tsx';
import { AdminSubmissionsPanel } from './AdminSubmissionsPanel.tsx';
import { AdminTeamPanel } from './AdminTeamPanel.tsx';
import { AdminUsersPanel } from './AdminUsersPanel.tsx';
import { AdminWallpapersPanel } from './AdminWallpapersPanel.tsx';

type AdminSection =
  | 'dashboard'
  | 'wallpapers'
  | 'categories'
  | 'submissions'
  | 'users'
  | 'ads'
  | 'analytics'
  | 'team'
  | 'settings';

interface AdminDashboardProps {
  admin: AdminUser;
  sessionToken: string | null;
  onLogout: () => void;
  onNavigate: (path: string) => void;
}

export function AdminDashboard({
  admin,
  sessionToken,
  onLogout,
  onNavigate,
}: AdminDashboardProps) {
  const [section, setSection] = useState<AdminSection>('dashboard');
  const isOwner = admin.role === 'super_admin';
  const isContentAdmin = isOwner || admin.role === 'admin';

  const navItems: Array<{
    id: AdminSection;
    label: string;
    icon: typeof LayoutDashboard;
    visible: boolean;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, visible: true },
    { id: 'wallpapers', label: 'Wallpapers', icon: ImageIcon, visible: isContentAdmin },
    { id: 'categories', label: 'Categories', icon: FolderTree, visible: isContentAdmin },
    { id: 'submissions', label: 'Submissions', icon: Inbox, visible: true },
    { id: 'users', label: 'Users', icon: UserCog, visible: isContentAdmin },
    { id: 'ads', label: 'Advertisements', icon: Megaphone, visible: isContentAdmin },
    { id: 'analytics', label: 'Analytics', icon: BarChart3, visible: true },
    { id: 'team', label: 'Team & Access', icon: Users, visible: isOwner },
    { id: 'settings', label: 'Settings', icon: Settings, visible: isOwner },
  ];

  const visibleNavItems = navItems.filter((item) => item.visible);

  const handleLogout = async () => {
    try {
      await adminFetch('/api/admin/auth/logout', sessionToken, { method: 'POST' });
    } catch {
      // Ignore logout RPC failure
    }
    if (auth.currentUser) {
      await logOutFirebase().catch(() => {});
    }
    onLogout();
  };

  const roleLabel =
    admin.role === 'super_admin' ? 'Owner' : admin.role === 'admin' ? 'Admin' : 'Moderator';
  const sectionTitle = visibleNavItems.find((n) => n.id === section)?.label ?? 'Dashboard';

  return (
    <div className="mx-auto max-w-7xl 2xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <div className="flex flex-col lg:flex-row gap-6 lg:gap-8">
        {/* Sidebar */}
        <aside className="w-full lg:w-60 shrink-0 space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-4 space-y-1">
            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {admin.displayName}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{admin.email}</p>
            <p className="text-[11px] font-medium text-blue-600 dark:text-blue-400 pt-0.5">
              {roleLabel}
            </p>
          </div>

          <nav aria-label="Admin sections" className="flex lg:flex-col gap-1 max-w-full overflow-x-auto pb-2 lg:pb-0">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap lg:flex-col gap-2">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-left"
            >
              View Public Site
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex-1 min-w-0 space-y-6">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Lumixia Admin / {sectionTitle}
              </p>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
                {sectionTitle}
              </h1>
            </div>
          </div>

          {section === 'dashboard' && (
            <AdminAnalyticsPanel
              sessionToken={sessionToken}
              mode="overview"
              onSwitchSection={(target) => setSection(target)}
            />
          )}
          {section === 'wallpapers' && isContentAdmin && <AdminWallpapersPanel sessionToken={sessionToken} />}
          {section === 'categories' && isContentAdmin && <AdminCategoriesPanel sessionToken={sessionToken} />}
          {section === 'submissions' && <AdminSubmissionsPanel sessionToken={sessionToken} />}
          {section === 'users' && isContentAdmin && <AdminUsersPanel sessionToken={sessionToken} />}
          {section === 'ads' && isContentAdmin && <AdminAdsPanel sessionToken={sessionToken} />}
          {section === 'analytics' && <AdminAnalyticsPanel sessionToken={sessionToken} mode="analytics" />}
          {section === 'team' && isOwner && <AdminTeamPanel sessionToken={sessionToken} />}
          {section === 'settings' && isOwner && <AdminSettingsPanel sessionToken={sessionToken} />}
        </div>
      </div>
    </div>
  );
}
