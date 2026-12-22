import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ClipboardPaste,
  Code2,
  Compass,
  Globe,
  HelpCircle,
  Laptop,
  MonitorUp,
  Plus,
  Server,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useAuth } from '../../contexts/AuthContext';
import { useI18n } from '../../i18n';
import { PROBLEM_CATEGORIES, type ProblemCategory } from '../../types';

const CATEGORY_ICONS: Record<ProblemCategory, typeof Laptop> = {
  computer_os: Laptop,
  software_config: SlidersHorizontal,
  web_dev: Code2,
  smartphone: Smartphone,
  websites: Globe,
  network_server: Server,
  pro_software: Wrench,
  interface_nav: Compass,
  other: HelpCircle,
};

export function DashboardView() {
  const { t, formatDate } = useI18n();
  const { sessions, deleteSession } = useApp();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const firstName = user?.displayName?.trim().split(/\s+/)[0] || '';
  const totalAnalyses = sessions.length;
  const resolvedCount = sessions.filter((s) => s.status === 'resolved').length;
  const activeCount = sessions.filter((s) => s.status === 'active').length;
  const draftCount = sessions.filter((s) => s.status === 'draft').length;
  const resolutionRate = totalAnalyses > 0 ? Math.round((resolvedCount / totalAnalyses) * 100) : null;

  const recentSessions = sessions.slice(0, 5);

  const stats = [
    { label: t.dashboard.stats.totalAnalyses, value: totalAnalyses, sub: null },
    {
      label: t.dashboard.stats.resolved,
      value: resolvedCount,
      sub: resolutionRate !== null ? `${resolutionRate}% ${t.dashboard.stats.resolutionRate}` : null,
    },
    { label: t.dashboard.stats.activeSessions, value: activeCount, sub: null },
    { label: t.dashboard.stats.savedCaptures, value: draftCount, sub: null },
  ];

  const captureMethods = [
    {
      to: '/new?method=upload',
      icon: Upload,
      title: t.dashboard.quickStart.uploadTitle,
      desc: t.dashboard.quickStart.uploadDesc,
    },
    {
      to: '/new?method=screen',
      icon: MonitorUp,
      title: t.dashboard.quickStart.screenTitle,
      desc: t.dashboard.quickStart.screenDesc,
    },
    {
      to: '/new?method=clipboard',
      icon: ClipboardPaste,
      title: t.dashboard.quickStart.clipboardTitle,
      desc: t.dashboard.quickStart.clipboardDesc,
    },
  ];

  return (
    <div className="space-y-10">
      {/* Welcome header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
            {firstName ? `${t.dashboard.welcomeNamed}, ${firstName}` : t.dashboard.welcome}
          </h1>
          <p className="text-[15px] leading-relaxed text-ink-secondary">
            {t.dashboard.subtitle}
          </p>
        </div>
        <Link
          to="/new"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-accent-ink hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.common.newAnalysis}</span>
        </Link>
      </section>

      {/* 4-column metric strip separated by hairline borders (single elevation) */}
      <section
        className="grid grid-cols-2 lg:grid-cols-4 border border-line rounded-xl bg-surface divide-y lg:divide-y-0 lg:divide-x divide-line overflow-hidden"
        aria-label={t.dashboard.stats.totalAnalyses}
      >
        {stats.map((stat, idx) => (
          <div
            key={stat.label}
            className={`px-5 py-5 ${idx % 2 === 1 ? 'border-l border-line lg:border-l-0' : ''}`}
          >
            <p className="text-xs font-medium text-ink-muted">{stat.label}</p>
            <div className="mt-2 flex items-baseline gap-2">
              <p className="font-mono text-3xl font-semibold tracking-tight text-ink tabular-nums">
                {stat.value}
              </p>
              {stat.sub && (
                <span className="font-mono text-xs text-ink-muted tabular-nums">{stat.sub}</span>
              )}
            </div>
          </div>
        ))}
      </section>

      {/* Capture entry points */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-ink">{t.dashboard.quickStart.title}</h2>
          <p className="text-sm text-ink-secondary">{t.dashboard.quickStart.description}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {captureMethods.map((method) => {
            const Icon = method.icon;
            return (
              <Link
                key={method.to}
                to={method.to}
                className="group flex flex-col justify-between rounded-xl border border-line bg-surface p-5 hover:border-line-strong hover:bg-surface-subtle transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent-soft text-accent">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-ink">{method.title}</h3>
                    <p className="text-sm text-ink-secondary">{method.desc}</p>
                  </div>
                </div>
                <div className="mt-5 flex items-center gap-1.5 text-xs font-medium text-accent">
                  <span>{t.common.open}</span>
                  <ArrowRight
                    className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Recent captures / empty state */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-ink">{t.dashboard.recentTitle}</h2>
          {sessions.length > 0 && (
            <Link
              to="/history"
              className="text-sm font-medium text-accent hover:text-accent-hover transition-colors whitespace-nowrap shrink-0"
            >
              {t.dashboard.viewAll}
            </Link>
          )}
        </div>

        {recentSessions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
            <h3 className="text-sm font-semibold text-ink">{t.dashboard.recentEmptyTitle}</h3>
            <p className="mt-1.5 text-sm text-ink-secondary max-w-md mx-auto">
              {t.dashboard.recentEmptyDesc}
            </p>
            <Link
              to="/new"
              className="mt-5 inline-flex items-center gap-2 rounded-lg border border-line bg-surface-subtle px-4 py-2 text-sm font-medium text-ink hover:bg-surface-hover transition-colors whitespace-nowrap"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t.dashboard.recentEmptyCta}</span>
            </Link>
          </div>
        ) : (
          <div className="rounded-xl border border-line bg-surface overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[640px]">
              <thead>
                <tr className="border-b border-line text-xs font-medium text-ink-muted">
                  <th className="py-3 px-4">{t.dashboard.table.title}</th>
                  <th className="py-3 px-4">{t.dashboard.table.category}</th>
                  <th className="py-3 px-4">{t.dashboard.table.source}</th>
                  <th className="py-3 px-4">{t.dashboard.table.status}</th>
                  <th className="py-3 px-4">{t.history.progressColumn}</th>
                  <th className="py-3 px-4">{t.dashboard.table.date}</th>
                  <th className="py-3 px-4 text-right">{t.dashboard.table.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {recentSessions.map((session) => {
                  const totalSteps = session.steps?.length ?? session.analysis?.steps.length ?? 0;
                  const doneSteps = session.steps
                    ? session.steps.filter((st) => st.status === 'completed' || st.status === 'verified').length
                    : 0;
                  return (
                  <tr
                    key={session.id}
                    className="hover:bg-surface-subtle/60 transition-colors"
                  >
                    <td className="py-3 px-4 font-medium text-ink max-w-[260px]">
                      <button
                        type="button"
                        onClick={() => navigate(`/captures/${session.id}`)}
                        className="truncate block w-full text-left hover:text-accent transition-colors"
                      >
                        {session.title}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-ink-secondary whitespace-nowrap">
                      {t.categories[session.category]}
                    </td>
                    <td className="py-3 px-4 text-ink-secondary whitespace-nowrap">
                      {t.sources[session.source]}
                    </td>
                    <td className="py-3 px-4 text-ink-secondary whitespace-nowrap">
                      {t.statuses[session.status]}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-ink-muted whitespace-nowrap tabular-nums">
                      {totalSteps > 0 ? `${doneSteps}/${totalSteps}` : '—'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-ink-muted whitespace-nowrap tabular-nums">
                      {formatDate(session.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {pendingDeleteId === session.id ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              deleteSession(session.id);
                              setPendingDeleteId(null);
                            }}
                            className="text-xs font-medium text-danger hover:underline"
                          >
                            {t.common.confirm}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteId(null)}
                            className="text-xs font-medium text-ink-muted hover:text-ink"
                          >
                            {t.common.cancel}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPendingDeleteId(session.id)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-muted hover:text-danger hover:bg-danger-soft transition-colors"
                          aria-label={`${t.common.delete} ${session.title}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Supported troubleshooting situations */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-ink">{t.dashboard.categoriesTitle}</h2>
          <p className="text-sm text-ink-secondary">{t.dashboard.categoriesSubtitle}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 border-t border-l border-line rounded-xl overflow-hidden bg-surface">
          {PROBLEM_CATEGORIES.map((category) => {
            const Icon = CATEGORY_ICONS[category];
            return (
              <Link
                key={category}
                to={`/new?category=${category}`}
                className="flex items-start gap-3.5 p-4 border-r border-b border-line hover:bg-surface-subtle transition-colors"
              >
                <Icon className="h-4 w-4 mt-0.5 shrink-0 text-ink-muted" aria-hidden="true" />
                <div className="min-w-0 space-y-0.5">
                  <h3 className="text-sm font-medium text-ink truncate">
                    {t.categories[category]}
                  </h3>
                  <p className="text-xs leading-relaxed text-ink-muted">
                    {t.categoryDescriptions[category]}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
