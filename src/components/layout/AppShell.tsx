import { useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  ScanLine,
  Settings,
  Sun,
  User,
  X,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useAuth } from '../../contexts/AuthContext';
import { useI18n } from '../../i18n';
import { PWAInstallButton } from '../common/PWAInstallButton';

function BrandMark() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-accent"
    >
      <rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 10.5V8.5H10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16 10.5V8.5H14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 13.5V15.5H10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16 13.5V15.5H14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="2" fill="currentColor" />
    </svg>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { t, uiLanguage, setUiLanguage } = useI18n();
  const { theme, setTheme, isSyncing, syncError, clearSyncError } = useApp();
  const { user, logout } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { to: '/', label: t.nav.dashboard, icon: LayoutDashboard, end: true },
    { to: '/new', label: t.nav.newAnalysis, icon: ScanLine, end: false },
    { to: '/history', label: t.nav.history, icon: History, end: false },
    { to: '/settings', label: t.nav.settings, icon: Settings, end: false },
  ];

  const currentCrumb = (() => {
    const p = location.pathname;
    if (p.startsWith('/new')) return t.breadcrumbs.newAnalysis;
    if (p.startsWith('/history')) return t.breadcrumbs.history;
    if (p.startsWith('/settings')) return t.breadcrumbs.settings;
    if (p.startsWith('/captures/')) return t.breadcrumbs.capturePreview;
    return t.breadcrumbs.dashboard;
  })();

  const isOnNewPage = location.pathname === '/new';

  const sidebarContent = (
    <div className="flex h-full flex-col bg-sidebar text-ink border-r border-line">
      <div className="flex h-16 items-center justify-between px-5 border-b border-line shrink-0">
        <Link
          to="/"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:rounded-md"
        >
          <BrandMark />
          <span className="font-display text-[15px] font-semibold tracking-tight text-ink">
            {t.appName}
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden flex h-9 w-9 items-center justify-center rounded-md text-ink-secondary hover:bg-surface-hover hover:text-ink transition-colors"
          aria-label={t.nav.closeMenu}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5" aria-label={t.breadcrumbs.workspace}>
        <ul className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    [
                      'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap',
                      isActive
                        ? 'bg-accent-soft text-accent'
                        : 'text-ink-secondary hover:bg-surface-hover hover:text-ink',
                    ].join(' ')
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="shrink-0 border-t border-line px-4 py-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-ink-muted whitespace-nowrap">{t.nav.uiLanguage}</span>
          <div
            className="inline-flex items-center rounded-lg bg-surface-subtle p-0.5 border border-line"
            role="group"
            aria-label={t.nav.uiLanguage}
          >
            <button
              type="button"
              onClick={() => setUiLanguage('fr')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                uiLanguage === 'fr'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
              aria-pressed={uiLanguage === 'fr'}
            >
              FR
            </button>
            <button
              type="button"
              onClick={() => setUiLanguage('en')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                uiLanguage === 'en'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
              aria-pressed={uiLanguage === 'en'}
            >
              EN
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-ink-muted whitespace-nowrap">{t.nav.theme}</span>
          <div
            className="inline-flex items-center rounded-lg bg-surface-subtle p-0.5 border border-line"
            role="group"
            aria-label={t.nav.theme}
          >
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`inline-flex items-center justify-center rounded-md px-2.5 py-1 text-xs font-medium transition-colors shrink-0 ${
                theme === 'dark'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
              aria-label={t.common.dark}
              aria-pressed={theme === 'dark'}
            >
              <Moon className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`inline-flex items-center justify-center rounded-md px-2.5 py-1 text-xs font-medium transition-colors shrink-0 ${
                theme === 'light'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
              aria-label={t.common.light}
              aria-pressed={theme === 'light'}
            >
              <Sun className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="pt-2 border-t border-line space-y-2.5">
          <div className="flex items-center gap-3">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || user.email || ''}
                referrerPolicy="no-referrer"
                className="h-8 w-8 shrink-0 rounded-full object-cover border border-line"
              />
            ) : (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-subtle border border-line text-ink-secondary">
                <User className="h-4 w-4" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-ink">
                {user?.displayName || user?.email || t.nav.guestAccount}
              </p>
              <p className="truncate text-[11px] text-ink-muted">
                {isSyncing ? t.auth.cloudSyncing : t.auth.cloudActive}
              </p>
            </div>
          </div>
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-line bg-surface-subtle px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.auth.logout}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-canvas text-ink flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-accent-ink"
      >
        {t.common.skipToContent}
      </a>

      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-[248px]">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 transition-opacity"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[268px] max-w-[85vw] h-full shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main workspace column */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-[248px]">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-line bg-canvas/90 backdrop-blur-md px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary hover:text-ink transition-colors"
              aria-label={t.nav.menu}
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-ink-muted whitespace-nowrap">
                {t.breadcrumbs.workspace}
              </span>
              <span className="hidden sm:inline text-ink-muted/60" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-ink truncate">{currentCrumb}</span>
            </div>
          </div>

          {!isOnNewPage && (
            <Link
              to="/new"
              className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.common.newAnalysis}</span>
            </Link>
          )}
        </header>

        <main id="main-content" className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {syncError && (
            <div
              role="alert"
              className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t.auth.syncError}</span>
              </div>
              <button
                type="button"
                onClick={clearSyncError}
                className="font-medium underline underline-offset-2 whitespace-nowrap hover:opacity-80"
              >
                {t.auth.dismiss}
              </button>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
