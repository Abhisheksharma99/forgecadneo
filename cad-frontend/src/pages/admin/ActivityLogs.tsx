/**
 * Activity log viewer — filterable, paginated.
 * Desktop: table layout. Mobile: card layout.
 */
import { useState, useEffect } from 'react';
import { RefreshCw, Filter } from 'lucide-react';
import { adminAPI, type ActivityLog as ActivityLogType } from '../../api/admin';

export default function ActivityLogs() {
  const [logs, setLogs] = useState<ActivityLogType[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState('');
  const [page, setPage] = useState(1);

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const data = await adminAPI.getActivityLogs({
        action: actionFilter || undefined,
        page,
      });
      setLogs(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, [actionFilter, page]);

  const formatDate = (iso: string | null) => {
    if (!iso) return '—';
    const d = new Date(iso);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) +
      ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-lg md:text-xl font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
          Activity Logs
        </h1>
        <button onClick={fetchLogs} className="p-2 text-[var(--text-muted)] hover:text-[var(--text-secondary)] rounded-lg transition-colors">
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Filters */}
      <div className="flex gap-3">
        <div className="relative flex-1 sm:flex-initial">
          <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-subtle)]" />
          <input
            type="text"
            value={actionFilter}
            onChange={(e) => { setActionFilter(e.target.value); setPage(1); }}
            placeholder="Filter by action..."
            className="w-full pl-10 pr-4 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)]"
          />
        </div>
      </div>

      {/* Desktop table */}
      <div className="hidden md:block rounded-xl border border-[var(--border-subtle)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[var(--bg-elevated)] border-b border-[var(--border-subtle)]">
                <th className="text-left px-4 py-3 text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>Time</th>
                <th className="text-left px-4 py-3 text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>User</th>
                <th className="text-left px-4 py-3 text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>Action</th>
                <th className="text-left px-4 py-3 text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>Resource</th>
                <th className="text-left px-4 py-3 text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {loading ? (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-[var(--text-muted)]">Loading...</td></tr>
              ) : logs.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-[var(--text-muted)]">No activity logs found</td></tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)] whitespace-nowrap" style={{ fontFamily: 'var(--font-mono)' }}>
                      {formatDate(log.created_at)}
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                      {log.username || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-block px-2 py-0.5 text-[10px] font-semibold rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] uppercase" style={{ fontFamily: 'var(--font-mono)' }}>
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)]">
                      {log.resource_type || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-subtle)] max-w-[200px] truncate">
                      {log.details ? JSON.stringify(log.details) : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile card list */}
      <div className="md:hidden space-y-2.5">
        {loading ? (
          <div className="py-8 text-center text-sm text-[var(--text-muted)]">Loading...</div>
        ) : logs.length === 0 ? (
          <div className="py-8 text-center text-sm text-[var(--text-muted)]">No activity logs found</div>
        ) : (
          logs.map((log) => (
            <div
              key={log.id}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-3.5 space-y-2"
            >
              {/* Top row: action badge + time */}
              <div className="flex items-center justify-between">
                <span className="inline-block px-2 py-0.5 text-[10px] font-semibold rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] uppercase" style={{ fontFamily: 'var(--font-mono)' }}>
                  {log.action}
                </span>
                <span className="text-[11px] text-[var(--text-subtle)]" style={{ fontFamily: 'var(--font-mono)' }}>
                  {formatDate(log.created_at)}
                </span>
              </div>

              {/* User + resource */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-secondary)] truncate">
                  {log.username || '—'}
                </span>
                {log.resource_type && (
                  <span className="text-[11px] text-[var(--text-muted)] flex-shrink-0">
                    {log.resource_type}
                  </span>
                )}
              </div>

              {/* Details */}
              {log.details && (
                <p className="text-[11px] text-[var(--text-subtle)] truncate" style={{ fontFamily: 'var(--font-mono)' }}>
                  {JSON.stringify(log.details)}
                </p>
              )}
            </div>
          ))
        )}
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-center gap-3">
        <button
          onClick={() => setPage(Math.max(1, page - 1))}
          disabled={page <= 1}
          className="px-3 py-1.5 text-xs text-[var(--text-muted)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg hover:bg-[var(--bg-card)] disabled:opacity-40 transition-colors"
        >
          Previous
        </button>
        <span className="text-xs text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>Page {page}</span>
        <button
          onClick={() => setPage(page + 1)}
          disabled={logs.length < 50}
          className="px-3 py-1.5 text-xs text-[var(--text-muted)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg hover:bg-[var(--bg-card)] disabled:opacity-40 transition-colors"
        >
          Next
        </button>
      </div>
    </div>
  );
}
