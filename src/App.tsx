/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Loader2 } from 'lucide-react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { CaptureWorkspaceView } from './components/analysis/CaptureWorkspaceView';
import { AuthView } from './components/auth/AuthView';
import { ScreenshotCaptureView } from './components/capture/ScreenshotCaptureView';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { OfflineIndicator } from './components/common/OfflineIndicator';
import { DashboardView } from './components/dashboard/DashboardView';
import { HistoryView } from './components/history/HistoryView';
import { AppShell } from './components/layout/AppShell';
import { SettingsView } from './components/settings/SettingsView';
import { AppProvider, useApp } from './contexts/AppContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { I18nProvider, useI18n } from './i18n';

function AuthGate() {
  const { user, authReady, isVerified } = useAuth();
  const { theme, setTheme } = useApp();
  const { t } = useI18n();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-canvas text-ink flex flex-col items-center justify-center gap-3 px-4">
        <Loader2 className="h-6 w-6 animate-spin text-accent" aria-hidden="true" />
        <p className="text-sm text-ink-secondary">{t.auth.loadingWorkspace}</p>
      </div>
    );
  }

  if (!user || !isVerified) {
    return <AuthView theme={theme} onSetTheme={setTheme} />;
  }

  return (
    <HashRouter>
      <AppShell>
        <Routes>
          <Route path="/" element={<DashboardView />} />
          <Route path="/new" element={<ScreenshotCaptureView />} />
          <Route path="/history" element={<HistoryView />} />
          <Route path="/settings" element={<SettingsView />} />
          <Route path="/captures/:id" element={<CaptureWorkspaceView />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
    </HashRouter>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <I18nProvider>
        <AuthProvider>
          <AppProvider>
            <AuthGate />
            <OfflineIndicator />
          </AppProvider>
        </AuthProvider>
      </I18nProvider>
    </ErrorBoundary>
  );
}
