'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  LayoutDashboard, Globe, MapPin, Building2, KeyRound, Swords, Braces,
  Wrench, PenLine, FolderKanban, FileText, BookMarked, UserRound, Settings, ShieldCheck,
  Menu, X, ChevronDown, LogOut,
} from 'lucide-react';
import { logoutUser, getSettings, loadPlatformSettings } from '@/lib/store';
import { ModeBadge } from './ui';

// ILMA.PK design language: white grouped sidebar, gray-50 page,
// brand blue #2563eb, Lucide icons, Account dropdown header.
const GROUPS = [
  { heading: null, items: [
    ['/dashboard', LayoutDashboard, 'Dashboard'],
  ] },
  { heading: 'Audits', items: [
    ['/dashboard/audit', Globe, 'Website SEO Audit'],
    ['/dashboard/local-audit', MapPin, 'Local SEO Audit'],
    ['/dashboard/gbp-audit', Building2, 'GBP Audit'],
  ] },
  { heading: 'Research', items: [
    ['/dashboard/keywords', KeyRound, 'Keyword Research'],
    ['/dashboard/competitors', Swords, 'Competitors'],
    ['/dashboard/schema', Braces, 'Schema Tools'],
  ] },
  { heading: 'Tools', items: [
    ['/dashboard/tools', Wrench, 'SEO Tools'],
    ['/dashboard/content-tools', PenLine, 'Content Tools'],
  ] },
  { heading: 'Manage', items: [
    ['/dashboard/projects', FolderKanban, 'Clients & Projects'],
    ['/dashboard/citations', BookMarked, 'Citations & Off-Page'],
    ['/dashboard/reports', FileText, 'PDF Reports'],
  ] },
  { heading: 'System', items: [
    ['/dashboard/profile', UserRound, 'Profile'],
    ['/dashboard/settings', Settings, 'Settings'],
  ] },
];
const ADMIN_ITEM = ['/dashboard/admin', ShieldCheck, 'Admin Panel'];

function roleLabel(user) {
  if (!user) return '';
  return user.role === 'admin' ? 'Admin' : user.role === 'seo' ? 'SEO Specialist' : 'Business Owner';
}

export default function Shell({ user, children, title }) {
  const path = usePathname(); const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [platform, setPlatform] = useState('Local SEO Toolkit');
  useEffect(() => { setPlatform(getSettings().platformName || 'Local SEO Toolkit'); loadPlatformSettings().then(s => setPlatform(s.platformName || 'Local SEO Toolkit')); }, []);

  const groups = GROUPS.map((g) => g.heading === 'System' && user && user.role === 'admin'
    ? { ...g, items: [...g.items, ADMIN_ITEM] } : g);

  const brand = (
    <div className="shrink-0 border-b border-gray-100 p-5 dark:border-gray-700">
      <p className="text-lg font-bold text-brand">{platform}</p>
      <p className="text-xs text-gray-400">Rank locally. Grow faster.</p>
    </div>
  );

  const sidebarFooter = (
    <div className="shrink-0 border-t border-gray-100 p-4 dark:border-gray-700">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand/10 text-sm font-bold text-brand">
          {user ? user.name.charAt(0).toUpperCase() : '?'}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-gray-800 dark:text-gray-100">{user ? user.name : 'Account'}</p>
          <p className="truncate text-xs text-gray-400">{user ? roleLabel(user) : ''}</p>
        </div>
      </div>
      <div className="mt-3"><ModeBadge /></div>
    </div>
  );

  const navLinks = (onNavigate) => (
    <>
      {groups.map((g, gi) => (
        <div key={gi} className={gi > 0 ? 'mt-5' : ''}>
          {g.heading && <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-gray-400">{g.heading}</p>}
          <div className="space-y-1">
            {g.items.map(([href, Icon, label]) => {
              const active = href === '/dashboard' ? path === href : path.startsWith(href);
              return (
                <Link key={href} href={href} onClick={onNavigate} title={label}
                  className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${active ? 'bg-brand/10 font-semibold text-brand' : 'text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800'}`}>
                  <Icon size={18} /><span className="flex-1">{label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </>
  );

  return (
    <div className="flex min-h-screen">
      {/* Desktop sidebar: sticky, exactly viewport height — never stretches
          with page content. Nav scrolls internally, footer pinned. */}
      <aside className="sticky top-0 hidden h-[100dvh] w-64 shrink-0 flex-col border-e border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900 md:flex">
        {brand}
        <nav className="sidebar-scroll min-h-0 flex-1 overflow-y-auto p-3">{navLinks()}</nav>
        {sidebarFooter}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 start-0 flex h-[100dvh] w-72 max-w-[85vw] flex-col bg-white shadow-xl dark:bg-gray-900">
            <div className="flex shrink-0 items-start justify-between">
              <div className="min-w-0 flex-1">{brand}</div>
              <button aria-label="Close menu" onClick={() => setMobileOpen(false)} className="m-3 shrink-0 rounded-lg border border-gray-200 p-2 text-gray-600 dark:border-gray-600 dark:text-gray-300"><X size={18} /></button>
            </div>
            <nav className="sidebar-scroll min-h-0 flex-1 overflow-y-auto p-3">{navLinks(() => setMobileOpen(false))}</nav>
            {sidebarFooter}
          </aside>
        </div>
      )}

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-gray-200 bg-white px-4 py-3 dark:border-gray-700 dark:bg-gray-900 md:px-6">
          <div className="flex items-center gap-3">
            <button aria-label="Open menu" onClick={() => setMobileOpen(true)} className="rounded-lg border border-gray-200 p-2 text-gray-600 dark:border-gray-600 dark:text-gray-300 md:hidden"><Menu size={18} /></button>
            <div>
              <p className="text-sm font-medium text-gray-800 dark:text-gray-100">{user ? user.name : title}</p>
              {user && <p className="text-xs text-gray-400">{roleLabel(user)}{title ? ` · ${title}` : ''}</p>}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex"><ModeBadge /></span>
            <div className="relative">
              <button onClick={() => setProfileOpen((v) => !v)} className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand/10 text-xs font-bold text-brand">{user ? user.name.charAt(0).toUpperCase() : '?'}</span>
                <span className="hidden sm:inline">Account</span>
                <ChevronDown size={14} />
              </button>
              {profileOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setProfileOpen(false)} />
                  <div className="absolute end-0 z-20 mt-2 w-60 rounded-xl border border-gray-200 bg-white p-2 shadow-lg dark:border-gray-700 dark:bg-gray-900">
                    <div className="px-3 py-2">
                      <p className="text-sm font-medium text-gray-800 dark:text-gray-100">{user && user.name}</p>
                      {user && <p className="text-xs text-gray-400">{user.email}</p>}
                      {user && <span className="mt-1 inline-block rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">{roleLabel(user)}</span>}
                    </div>
                    <div className="px-3 pb-1 sm:hidden"><ModeBadge /></div>
                    <Link href="/dashboard/profile" onClick={() => setProfileOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800">
                      <KeyRound size={16} /> Change password
                    </Link>
                    <button onClick={async () => { await logoutUser(); router.replace('/login'); }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800">
                      <LogOut size={16} /> Sign out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-[1280px] p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
