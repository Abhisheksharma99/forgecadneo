/**
 * Activity log viewer — filterable, paginated, with CSV export.
 * Desktop: table layout. Mobile: card layout.
 */
import { useState, useEffect, useCallback } from 'react';
import { RefreshCw, Filter, Download, Calendar, User, Tag } from 'lucide-react';
import { adminAPI, type ActivityLog as ActivityLogType } from '../../api/admin';

const RESOURCE_TYPES = ['All', 'user', 'organization', 'api_key', 'credit'] as const;

export default function ActivityLogs() {
  const [logs, setLogs] = useState<ActivityLogType[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState('');
  const [userIdFilter, setUserIdFilter] = useState('');
  const [resourceTypeFilter, setResourceTypeFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminAPI.getActivityLogs({
        action: actionFilter || undefined,
        user_id: userIdFilter || undefined,
        resource_type: resourceTypeFilter || undefined,
        start_date: startDate || undefined,
        end_date: endDate || undefined,
        page,
      });
      setLogs(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [actionFilter, userIdFilter, resourceTypeFilter, startDate, endDate, page]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const formatDate = (iso: string | null) => {
    if (!iso) return '\u2014';
    const d = new Date(iso);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) +
      ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const handleExportCSV = () => {
    if (logs.length === 0) return;

    const headers = ['Time', 'User', 'Action', 'Resource Type', 'Resource ID', 'Details', 'IP Address'];
    const rows = logs.map((log) => [
      log.created_at || '',
      log.username || '',
      log.action,
      log.resource_type || '',
      log.resource_id || '',
      log.details ? JSON.stringify(log.details) : '',
      log.ip_address || '',
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map((row) =>
        row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')
      ),
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `activity-logs-${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const resetPage = () => setPage(1);

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-lg md:text-xl font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
          Activity Logs
        </h1>
        <div className="flex items-center gap-2">
          <button
            onClick={handleExportCSV}
            disabled={logs.length === 0}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[var(--text-muted)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg hover:bg-[var(--bg-card)] hover:text-[var(--text-secondary)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            title="Export visible logs as CSV"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Export CSV</span>
          </button>
          <button onClick={fetchLogs} className="p-2 text-[var(--text-muted)] hover:text-[var(--text-secondary)] rounded-lg transition-colors">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {/* Action filter */}
        <div className="relative">
          <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-subtle)]" />
          <input
            type="text"
            value={actionFilter}
            onChange={(e) => { setActionFilter(e.target.value); resetPage(); }}
            placeholder="Filter by action..."
            className="w-full pl-10 pr-4 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)]"
          />
        </div>

        {/* User ID filter */}
        <div className="relative">
          <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-subtle)]" />
          <input
            type="text"
            value={userIdFilter}
            onChange={(e) => { setUserIdFilter(e.target.value); resetPage(); }}
            placeholder="User ID..."
            className="w-full pl-10 pr-4 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)]"
          />
        </div>

        {/* Resource type dropdown */}
        <div className="relative">
          <Tag className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-subtle)]" />
          <select
            value={resourceTypeFilter}
            onChange={(e) => { setResourceTypeFilter(e.target.value); resetPage(); }}
            className="w-full pl-10 pr-4 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-focus)] appearance-none cursor-pointer"
          >
            {RESOURCE_TYPES.map((type) => (
              <option key={type} value={type === 'All' ? '' : type}>
                {type === 'All' ? 'All resource types' : type}
              </option>
            ))}
          </select>
        </div>

        {/* Start date */}
        <div className="relative">
          <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-subtle)]" />
          <input
            type="date"
            value={startDate}
            onChange={(e) => { setStartDate(e.target.value); resetPage(); }}
            className="w-full pl-10 pr-4 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-focus)]"
            title="Start date"
          />
        </div>

        {/* End date */}
        <div className="relative">
          <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-subtle)]" />
          <input
            type="date"
            value={endDate}
            onChange={(e) => { setEndDate(e.target.value); resetPage(); }}
            className="w-full pl-10 pr-4 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-focus)]"
            title="End date"
          />
        </div>
      </div>

      {/* Active filters indicator */}
      {(userIdFilter || resourceTypeFilter || startDate || endDate) && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[10px] font-semibold text-[var(--text-subtle)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>
            Active filters:
          </span>
          {userIdFilter && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-subtle)]">
              User: {userIdFilter.slice(0, 8)}...
              <button onClick={() => { setUserIdFilter(''); resetPage(); }} className="hover:text-[var(--text-primary)] ml-0.5">&times;</button>
            </span>
          )}
          {resourceTypeFilter && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-subtle)]">
              Resource: {resourceTypeFilter}
              <button onClick={() => { setResourceTypeFilter(''); resetPage(); }} className="hover:text-[var(--text-primary)] ml-0.5">&times;</button>
            </span>
          )}
          {startDate && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-subtle)]">
              From: {startDate}
              <button onClick={() => { setStartDate(''); resetPage(); }} className="hover:text-[var(--text-primary)] ml-0.5">&times;</button>
            </span>
          )}
          {endDate && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-subtle)]">
              To: {endDate}
              <button onClick={() => { setEndDate(''); resetPage(); }} className="hover:text-[var(--text-primary)] ml-0.5">&times;</button>
            </span>
          )}
        </div>
      )}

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
                      {log.username || '\u2014'}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-block px-2 py-0.5 text-[10px] font-semibold rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] uppercase" style={{ fontFamily: 'var(--font-mono)' }}>
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)]">
                      {log.resource_type || '\u2014'}
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-subtle)] max-w-[200px] truncate">
                      {log.details ? JSON.stringify(log.details) : '\u2014'}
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
                  {log.username || '\u2014'}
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
