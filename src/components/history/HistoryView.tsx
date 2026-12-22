import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useI18n } from '../../i18n';
import { PROBLEM_CATEGORIES, type ProblemCategory, type SessionStatus } from '../../types';

type FilterStatus = 'all' | SessionStatus;
type FilterCategory = 'all' | ProblemCategory;

export function HistoryView() {
  const { t, formatDate } = useI18n();
  const { sessions, deleteSession } = useApp();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<FilterCategory>('all');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sessions.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && s.category !== categoryFilter) return false;
      if (!q) return true;
      const catLabel = t.categories[s.category].toLowerCase();
      return (
        s.title.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        catLabel.includes(q)
      );
    });
  }, [sessions, query, statusFilter, categoryFilter, t]);

  const filters: { id: FilterStatus; label: string }[] = [
    { id: 'all', label: t.common.all },
    { id: 'draft', label: t.statuses.draft },
    { id: 'active', label: t.statuses.active },
    { id: 'resolved', label: t.statuses.resolved },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
            {t.history.title}
          </h1>
          <p className="text-[15px] text-ink-secondary">{t.history.subtitle}</p>
        </div>
        <span className="font-mono text-xs text-ink-muted tabular-nums whitespace-nowrap">
          {filtered.length} {t.history.countLabel}
        </span>
      </div>

      {/* Controls bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.history.searchPlaceholder}
              aria-label={t.common.search}
              className="w-full rounded-lg border border-line bg-surface pl-9 pr-3.5 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none transition-colors"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as FilterCategory)}
            aria-label={t.dashboard.table.category}
            className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none transition-colors sm:w-56"
          >
            <option value="all">{t.history.allCategories}</option>
            {PROBLEM_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {t.categories[cat]}
              </option>
            ))}
          </select>
        </div>

        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-surface-subtle p-1 border border-line self-start lg:self-auto"
          role="group"
          aria-label={t.dashboard.table.status}
        >
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === f.id
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-secondary hover:text-ink'
              }`}
              aria-pressed={statusFilter === f.id}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Empty / Filtered / Table states */}
      {sessions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface px-6 py-16 text-center">
          <h2 className="text-sm font-semibold text-ink">{t.history.emptyTitle}</h2>
          <p className="mt-1.5 text-sm text-ink-secondary max-w-md mx-auto">
            {t.history.emptyDesc}
          </p>
          <Link
            to="/new"
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink hover:bg-accent-hover transition-colors whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t.history.emptyCta}</span>
          </Link>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface px-6 py-12 text-center">
          <p className="text-sm text-ink-secondary">{t.history.filterNoMatch}</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setStatusFilter('all');
              setCategoryFilter('all');
            }}
            className="mt-4 inline-flex items-center rounded-lg border border-line bg-surface-subtle px-4 py-2 text-xs font-medium text-ink hover:bg-surface-hover transition-colors"
          >
            {t.history.resetFilters}
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-line bg-surface overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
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
              {filtered.map((session) => {
                const totalSteps = session.steps?.length ?? session.analysis?.steps.length ?? 0;
                const doneSteps = session.steps
                  ? session.steps.filter((st) => st.status === 'completed' || st.status === 'verified').length
                  : 0;
                return (
                <tr key={session.id} className="hover:bg-surface-subtle/60 transition-colors">
                  <td className="py-3.5 px-4 max-w-[280px]">
                    <button
                      type="button"
                      onClick={() => navigate(`/captures/${session.id}`)}
                      className="text-left block w-full group"
                    >
                      <span className="font-medium text-ink group-hover:text-accent transition-colors truncate block">
                        {session.title}
                      </span>
                      {session.description && (
                        <span className="text-xs text-ink-muted truncate block mt-0.5">
                          {session.description}
                        </span>
                      )}
                    </button>
                  </td>
                  <td className="py-3.5 px-4 text-ink-secondary whitespace-nowrap">
                    {t.categories[session.category]}
                  </td>
                  <td className="py-3.5 px-4 text-ink-secondary whitespace-nowrap">
                    {t.sources[session.source]}
                  </td>
                  <td className="py-3.5 px-4 text-ink-secondary whitespace-nowrap">
                    {t.statuses[session.status]}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-ink-muted whitespace-nowrap tabular-nums">
                    {totalSteps > 0 ? `${doneSteps}/${totalSteps}` : '—'}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-ink-muted whitespace-nowrap tabular-nums">
                    {formatDate(session.createdAt)}
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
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
    </div>
  );
}
