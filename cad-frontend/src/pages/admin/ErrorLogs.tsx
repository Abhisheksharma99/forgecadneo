/**
 * Error log viewer -- filterable, paginated, with expandable details and status actions.
 * Desktop: table layout. Mobile: card layout.
 */
import { useState, useEffect, useCallback } from 'react';
import {
  AlertTriangle, RefreshCw, ChevronLeft, ChevronRight,
  Check, XCircle,
} from 'lucide-react';
import { adminAPI, type AdminErrorLog, type AdminErrorStats } from '../../api/admin';
import toast from 'react-hot-toast';

const SEVERITIES = ['All', 'critical', 'error', 'warning'] as const;
const ERROR_TYPES = ['All', 'llm_timeout', 'llm_api_error', 'generation_failed', 'code_truncated', 'internal_error'] as const;
const STATUS_OPTIONS = ['All', 'Open', 'Resolved', 'Ignored'] as const;

const severityColor: Record<string, string> = {
  critical: 'text-red-400 bg-red-400/10 border-red-400/20',
  error: 'text-orange-400 bg-orange-400/10 border-orange-400/20',
  warning: 'text-yellow-400 bg-yellow-400/10 border-yellow-400/20',
};

const selectCls =
  'w-full px-3 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-focus)] appearance-none cursor-pointer';

function formatDate(iso: string | null) {
  if (!iso) return '\u2014';
  const d = new Date(iso);
  return (
    d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) +
    ' ' +
    d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );
}

function resolvedLabel(resolved: number): string {
  if (resolved === 1) return 'Resolved';
  if (resolved === 2) return 'Ignored';
  return 'Open';
}

function truncate(text: string, max: number) {
  return text.length > max ? text.slice(0, max) + '...' : text;
}

export default function ErrorLogs() {
  const [logs, setLogs] = useState<AdminErrorLog[]>([]);
  const [stats, setStats] = useState<AdminErrorStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [statsLoading, setStatsLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // Filters
  const [severity, setSeverity] = useState('');
  const [errorType, setErrorType] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  const resolvedParam = (): number | undefined => {
    if (status === 'Open') return 0;
    if (status === 'Resolved') return 1;
    if (status === 'Ignored') return 2;
    return undefined;
  };

  const fetchStats = useCallback(async () => {
    setStatsLoading(true);
    try {
      setStats(await adminAPI.getErrorStats());
    } catch {
      // silent
    } finally {
      setStatsLoading(false);
    }
  }, []);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminAPI.getErrorLogs({
        severity: severity || undefined,
        error_type: errorType || undefined,
        resolved: resolvedParam(),
        page,
      });
      setLogs(data);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [severity, errorType, status, page]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const handleResolve = async (id: string, newStatus: number) => {
    setActionLoading(id);
    try {
      await adminAPI.resolveErrorLog(id, newStatus);
      toast.success(newStatus === 1 ? 'Marked resolved' : newStatus === 2 ? 'Marked ignored' : 'Reopened');
      setLogs((prev) =>
        prev.map((l) =>
          l.id === id ? { ...l, resolved: newStatus, resolved_at: newStatus ? new Date().toISOString() : null } : l,
        ),
      );
      fetchStats();
    } catch {
      toast.error('Failed to update status');
    } finally {
      setActionLoading(null);
    }
  };

  const resetPage = () => setPage(1);

  const statCards = [
    { label: 'Errors (24h)', value: stats?.total_errors_24h ?? 0, color: 'text-red-400' },
    { label: 'Errors (7 days)', value: stats?.total_errors_7d ?? 0, color: 'text-orange-400' },
    { label: 'Unresolved', value: stats?.unresolved_count ?? 0, color: 'text-yellow-400' },
    { label: 'Total All Time', value: stats?.total_errors_all ?? 0, color: 'text-[var(--text-muted)]' },
  ];

  /* ---- Expanded detail panel ---- */
  const renderDetail = (log: AdminErrorLog) => (
    <div className="px-4 py-4 bg-[var(--bg-elevated)]/50 border-t border-[var(--border-subtle)] space-y-3">
      {/* Full message */}
      <div>
        <span className="text-[10px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>
          Message
        </span>
        <p className="mt-1 text-xs text-[var(--text-secondary)] whitespace-pre-wrap break-words">{log.message}</p>
      </div>

      {/* Traceback */}
      {log.traceback && (
        <div>
          <span className="text-[10px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>
            Traceback
          </span>
          <pre
            className="mt-1 p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] overflow-x-auto whitespace-pre-wrap break-words max-h-64"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            {log.traceback}
          </pre>
        </div>
      )}

      {/* Metadata grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Model', value: log.model_used },
          { label: 'Path', value: log.request_path },
          { label: 'Method', value: log.request_method },
          { label: 'Session', value: log.session_id ? log.session_id.slice(0, 8) + '...' : null },
        ].map(({ label, value }) => (
          <div key={label}>
            <span className="text-[10px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>
              {label}
            </span>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)] truncate">{value || '\u2014'}</p>
          </div>
        ))}
      </div>

      {/* Details JSON */}
      {log.details && Object.keys(log.details).length > 0 && (
        <div>
          <span className="text-[10px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>
            Details
          </span>
          <pre
            className="mt-1 p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] overflow-x-auto whitespace-pre-wrap break-words max-h-48"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            {JSON.stringify(log.details, null, 2)}
          </pre>
        </div>
      )}

      {/* Action buttons */}
      <div className="flex items-center gap-2 pt-1">
        {log.resolved === 0 ? (
          <>
            <button
              onClick={() => handleResolve(log.id, 1)}
              disabled={actionLoading === log.id}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-green-400 bg-green-400/10 border border-green-400/20 rounded-lg hover:bg-green-400/20 disabled:opacity-40 transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              Mark Resolved
            </button>
            <button
              onClick={() => handleResolve(log.id, 2)}
              disabled={actionLoading === log.id}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--text-muted)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg hover:bg-[var(--bg-card)] disabled:opacity-40 transition-colors"
            >
              <XCircle className="w-3.5 h-3.5" />
              Mark Ignored
            </button>
          </>
        ) : (
          <button
            onClick={() => handleResolve(log.id, 0)}
            disabled={actionLoading === log.id}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--accent)] bg-[var(--accent)]/10 border border-[var(--accent)]/20 rounded-lg hover:bg-[var(--accent)]/20 disabled:opacity-40 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reopen
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1
          className="text-lg md:text-xl font-bold text-[var(--text-primary)]"
          style={{ fontFamily: 'var(--font-heading)' }}
        >
          Error Logs
        </h1>
        <button
          onClick={() => { fetchLogs(); fetchStats(); }}
          className="p-2 text-[var(--text-muted)] hover:text-[var(--text-secondary)] rounded-lg transition-colors"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Stats bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {statsLoading
          ? [1, 2, 3, 4].map((i) => (
              <div key={i} className="h-20 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 animate-pulse" />
            ))
          : statCards.map(({ label, value, color }) => (
              <div
                key={label}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-4"
              >
                <div className="flex items-center justify-between mb-2">
                  <span
                    className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    {label}
                  </span>
                  <AlertTriangle className={`w-4 h-4 ${color}`} />
                </div>
                <p className="text-2xl font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
                  {value.toLocaleString()}
                </p>
              </div>
            ))}
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <select
          value={severity}
          onChange={(e) => { setSeverity(e.target.value); resetPage(); }}
          className={selectCls}
        >
          {SEVERITIES.map((s) => (
            <option key={s} value={s === 'All' ? '' : s}>
              {s === 'All' ? 'All severities' : s}
            </option>
          ))}
        </select>

        <select
          value={errorType}
          onChange={(e) => { setErrorType(e.target.value); resetPage(); }}
          className={selectCls}
        >
          {ERROR_TYPES.map((t) => (
            <option key={t} value={t === 'All' ? '' : t}>
              {t === 'All' ? 'All error types' : t}
            </option>
          ))}
        </select>

        <select
          value={status}
          onChange={(e) => { setStatus(e.target.value); resetPage(); }}
          className={selectCls}
        >
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s === 'All' ? '' : s}>
              {s === 'All' ? 'All statuses' : s}
            </option>
          ))}
        </select>
      </div>

      {/* Desktop table */}
      <div className="hidden md:block rounded-xl border border-[var(--border-subtle)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[var(--bg-elevated)] border-b border-[var(--border-subtle)]">
                {['Time', 'Severity', 'Type', 'Source', 'Message', 'User', 'Status'].map((h) => (
                  <th
                    key={h}
                    className="text-left px-4 py-3 text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[var(--text-muted)]">Loading...</td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center">
                    <AlertTriangle className="w-8 h-8 text-[var(--text-subtle)] mx-auto mb-2" />
                    <p className="text-sm text-[var(--text-muted)]">No error logs found</p>
                    <p className="text-xs text-[var(--text-subtle)] mt-1">Try adjusting your filters</p>
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="group">
                    <td colSpan={7} className="p-0">
                      <div
                        onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}
                        className="flex items-center cursor-pointer hover:bg-white/[0.02] transition-colors"
                      >
                        <div className="px-4 py-3 text-xs text-[var(--text-muted)] whitespace-nowrap w-[130px] flex-shrink-0" style={{ fontFamily: 'var(--font-mono)' }}>
                          {formatDate(log.created_at)}
                        </div>
                        <div className="px-4 py-3 w-[90px] flex-shrink-0">
                          <span className={`inline-block px-2 py-0.5 text-[10px] font-semibold rounded border ${severityColor[log.severity] || 'text-[var(--text-muted)] bg-[var(--bg-elevated)] border-[var(--border-subtle)]'}`} style={{ fontFamily: 'var(--font-mono)' }}>
                            {log.severity}
                          </span>
                        </div>
                        <div className="px-4 py-3 text-xs text-[var(--text-muted)] w-[140px] flex-shrink-0 truncate" style={{ fontFamily: 'var(--font-mono)' }}>
                          {log.error_type}
                        </div>
                        <div className="px-4 py-3 text-xs text-[var(--text-muted)] w-[100px] flex-shrink-0 truncate">
                          {log.source}
                        </div>
                        <div className="px-4 py-3 text-xs text-[var(--text-secondary)] flex-1 min-w-0 truncate">
                          {truncate(log.message, 100)}
                        </div>
                        <div className="px-4 py-3 text-xs text-[var(--text-muted)] w-[90px] flex-shrink-0 truncate">
                          {log.username || '\u2014'}
                        </div>
                        <div className="px-4 py-3 w-[80px] flex-shrink-0">
                          <span
                            className={`inline-block px-2 py-0.5 text-[10px] font-semibold rounded ${
                              log.resolved === 1
                                ? 'text-green-400 bg-green-400/10'
                                : log.resolved === 2
                                ? 'text-[var(--text-subtle)] bg-[var(--bg-elevated)]'
                                : 'text-yellow-400 bg-yellow-400/10'
                            }`}
                            style={{ fontFamily: 'var(--font-mono)' }}
                          >
                            {resolvedLabel(log.resolved)}
                          </span>
                        </div>
                      </div>
                      {expandedId === log.id && renderDetail(log)}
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
          <div className="py-12 text-center">
            <AlertTriangle className="w-8 h-8 text-[var(--text-subtle)] mx-auto mb-2" />
            <p className="text-sm text-[var(--text-muted)]">No error logs found</p>
            <p className="text-xs text-[var(--text-subtle)] mt-1">Try adjusting your filters</p>
          </div>
        ) : (
          logs.map((log) => (
            <div key={log.id} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 overflow-hidden">
              <div
                onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}
                className="p-3.5 space-y-2 cursor-pointer"
              >
                {/* Top row: severity badge + time */}
                <div className="flex items-center justify-between">
                  <span className={`inline-block px-2 py-0.5 text-[10px] font-semibold rounded border ${severityColor[log.severity] || 'text-[var(--text-muted)] bg-[var(--bg-elevated)] border-[var(--border-subtle)]'}`} style={{ fontFamily: 'var(--font-mono)' }}>
                    {log.severity}
                  </span>
                  <span className="text-[11px] text-[var(--text-subtle)]" style={{ fontFamily: 'var(--font-mono)' }}>
                    {formatDate(log.created_at)}
                  </span>
                </div>

                {/* Type + status */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                    {log.error_type}
                  </span>
                  <span
                    className={`inline-block px-2 py-0.5 text-[10px] font-semibold rounded ${
                      log.resolved === 1
                        ? 'text-green-400 bg-green-400/10'
                        : log.resolved === 2
                        ? 'text-[var(--text-subtle)] bg-[var(--bg-elevated)]'
                        : 'text-yellow-400 bg-yellow-400/10'
                    }`}
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    {resolvedLabel(log.resolved)}
                  </span>
                </div>

                {/* Message */}
                <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                  {log.message}
                </p>

                {/* User + source */}
                <div className="flex items-center justify-between text-[11px] text-[var(--text-subtle)]">
                  <span>{log.username || '\u2014'}</span>
                  <span>{log.source}</span>
                </div>
              </div>

              {expandedId === log.id && renderDetail(log)}
            </div>
          ))
        )}
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-center gap-3">
        <button
          onClick={() => setPage(Math.max(1, page - 1))}
          disabled={page <= 1}
          className="flex items-center gap-1 px-3 py-1.5 text-xs text-[var(--text-muted)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg hover:bg-[var(--bg-card)] disabled:opacity-40 transition-colors"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          Previous
        </button>
        <span className="text-xs text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
          Page {page}
        </span>
        <button
          onClick={() => setPage(page + 1)}
          disabled={logs.length < 50}
          className="flex items-center gap-1 px-3 py-1.5 text-xs text-[var(--text-muted)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg hover:bg-[var(--bg-card)] disabled:opacity-40 transition-colors"
        >
          Next
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
