import { useState } from 'react';
import { Check, LogOut, Moon, Sun, Trash2, User } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useAuth } from '../../contexts/AuthContext';
import { useI18n } from '../../i18n';

export function SettingsView() {
  const { t, uiLanguage, aiLanguage, setUiLanguage, setAiLanguage } = useI18n();
  const { theme, setTheme, privacy, updatePrivacy, sessions, isSyncing, clearAllSessions } = useApp();
  const { user, logout } = useAuth();

  const [confirmClear, setConfirmClear] = useState(false);
  const [clearedNotice, setClearedNotice] = useState(false);

  const handleClearData = () => {
    clearAllSessions();
    setConfirmClear(false);
    setClearedNotice(true);
    setTimeout(() => setClearedNotice(false), 3500);
  };

  return (
    <div className="space-y-8 max-w-3xl">
      <div className="space-y-1.5">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
          {t.settings.title}
        </h1>
        <p className="text-[15px] text-ink-secondary">{t.settings.subtitle}</p>
      </div>

      {/* Appearance */}
      <section className="rounded-xl border border-line bg-surface p-6 space-y-5">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-ink">{t.settings.appearance.title}</h2>
          <p className="text-sm text-ink-secondary">{t.settings.appearance.description}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`flex items-start gap-3 rounded-lg border p-4 text-left transition-colors ${
              theme === 'dark'
                ? 'border-accent bg-accent-soft'
                : 'border-line bg-canvas hover:border-line-strong'
            }`}
            aria-pressed={theme === 'dark'}
          >
            <Moon
              className={`h-4 w-4 mt-0.5 shrink-0 ${theme === 'dark' ? 'text-accent' : 'text-ink-muted'}`}
              aria-hidden="true"
            />
            <div>
              <p className="text-sm font-medium text-ink">{t.common.dark}</p>
              <p className="mt-0.5 text-xs text-ink-muted">{t.settings.appearance.darkDesc}</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`flex items-start gap-3 rounded-lg border p-4 text-left transition-colors ${
              theme === 'light'
                ? 'border-accent bg-accent-soft'
                : 'border-line bg-canvas hover:border-line-strong'
            }`}
            aria-pressed={theme === 'light'}
          >
            <Sun
              className={`h-4 w-4 mt-0.5 shrink-0 ${theme === 'light' ? 'text-accent' : 'text-ink-muted'}`}
              aria-hidden="true"
            />
            <div>
              <p className="text-sm font-medium text-ink">{t.common.light}</p>
              <p className="mt-0.5 text-xs text-ink-muted">{t.settings.appearance.lightDesc}</p>
            </div>
          </button>
        </div>
      </section>

      {/* Languages */}
      <section className="rounded-xl border border-line bg-surface p-6 space-y-5">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-ink">{t.settings.languages.title}</h2>
          <p className="text-sm text-ink-secondary">{t.settings.languages.description}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="space-y-1.5">
            <label htmlFor="settings-ui-lang" className="block text-sm font-medium text-ink">
              {t.settings.languages.uiLabel}
            </label>
            <select
              id="settings-ui-lang"
              value={uiLanguage}
              onChange={(e) => setUiLanguage(e.target.value as 'fr' | 'en')}
              className="w-full rounded-lg border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink focus:border-accent focus:outline-none transition-colors"
            >
              <option value="fr">{t.common.french}</option>
              <option value="en">{t.common.english}</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="settings-ai-lang" className="block text-sm font-medium text-ink">
              {t.settings.languages.aiLabel}
            </label>
            <select
              id="settings-ai-lang"
              value={aiLanguage}
              onChange={(e) => setAiLanguage(e.target.value as 'fr' | 'en')}
              className="w-full rounded-lg border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink focus:border-accent focus:outline-none transition-colors"
            >
              <option value="fr">{t.common.french}</option>
              <option value="en">{t.common.english}</option>
            </select>
            <p className="text-xs text-ink-muted">{t.settings.languages.aiHint}</p>
          </div>
        </div>
      </section>

      {/* Privacy & Retention */}
      <section className="rounded-xl border border-line bg-surface p-6 space-y-5">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-ink">{t.settings.privacy.title}</h2>
          <p className="text-sm text-ink-secondary">{t.settings.privacy.description}</p>
        </div>

        <div className="divide-y divide-line">
          <label className="flex items-start justify-between gap-4 py-3 cursor-pointer">
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-ink">
                {t.settings.privacy.saveScreenshotsLabel}
              </p>
              <p className="text-xs leading-relaxed text-ink-muted">
                {t.settings.privacy.saveScreenshotsDesc}
              </p>
            </div>
            <input
              type="checkbox"
              checked={privacy.saveScreenshotsLocally}
              onChange={(e) => updatePrivacy({ saveScreenshotsLocally: e.target.checked })}
              className="mt-1 h-4 w-4 rounded border-line-strong accent-accent shrink-0"
            />
          </label>

          <label className="flex items-start justify-between gap-4 py-3 cursor-pointer">
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-ink">
                {t.settings.privacy.stripMetadataLabel}
              </p>
              <p className="text-xs leading-relaxed text-ink-muted">
                {t.settings.privacy.stripMetadataDesc}
              </p>
            </div>
            <input
              type="checkbox"
              checked={privacy.stripMetadataOnCapture}
              onChange={(e) => updatePrivacy({ stripMetadataOnCapture: e.target.checked })}
              className="mt-1 h-4 w-4 rounded border-line-strong accent-accent shrink-0"
            />
          </label>
        </div>
      </section>

      {/* Data Management */}
      <section className="rounded-xl border border-line bg-surface p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-ink">{t.settings.data.title}</h2>
            <p className="text-sm text-ink-secondary">{t.settings.data.description}</p>
            <p className="text-xs text-ink-muted tabular-nums">
              {t.settings.data.storageCount} : <span className="font-mono text-ink">{sessions.length}</span>
            </p>
          </div>

          <div className="shrink-0">
            {confirmClear ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClearData}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-danger px-3.5 py-2 text-xs font-medium text-white hover:opacity-90 transition-opacity whitespace-nowrap"
                >
                  {t.settings.data.confirmClear}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded-lg border border-line bg-surface-subtle px-3 py-2 text-xs font-medium text-ink hover:bg-surface-hover transition-colors whitespace-nowrap"
                >
                  {t.common.cancel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={sessions.length === 0}
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface-subtle px-4 py-2 text-sm font-medium text-danger hover:bg-danger-soft disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>{t.settings.data.clearButton}</span>
              </button>
            )}
          </div>
        </div>

        {clearedNotice && (
          <p role="status" className="inline-flex items-center gap-1.5 text-xs font-medium text-success">
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.settings.data.cleared}</span>
          </p>
        )}
      </section>

      {/* Account info */}
      <section className="rounded-xl border border-line bg-surface p-6 space-y-5">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-ink">{t.settings.account.title}</h2>
          <p className="text-sm leading-relaxed text-ink-secondary">
            {t.settings.account.description}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-lg border border-line bg-canvas p-4">
          <div className="flex items-center gap-3 min-w-0">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || user.email || ''}
                referrerPolicy="no-referrer"
                className="h-10 w-10 shrink-0 rounded-full object-cover border border-line"
              />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-subtle border border-line text-ink-secondary">
                <User className="h-5 w-5" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink">
                {user?.displayName || user?.email || t.nav.guestAccount}
              </p>
              {user?.email && (
                <p className="truncate font-mono text-xs text-ink-muted">{user.email}</p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-line bg-surface px-4 py-2 text-xs font-medium text-ink hover:bg-surface-subtle transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.auth.logout}</span>
          </button>
        </div>

        <div className="space-y-1.5 text-xs text-ink-muted">
          <p>
            {t.settings.account.statusLabel} ·{' '}
            <span className="font-medium text-ink">
              {isSyncing ? t.auth.cloudSyncing : t.settings.account.statusValue}
            </span>
          </p>
          <p className="leading-relaxed">{t.settings.account.providerHint}</p>
        </div>
      </section>
    </div>
  );
}
