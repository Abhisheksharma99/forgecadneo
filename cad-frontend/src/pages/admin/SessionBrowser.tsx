/**
 * Session browser — admin page for browsing all users' CAD sessions.
 * Desktop: table layout. Mobile: card layout. Expandable detail panel
 * with uploaded drawing preview and live 3D model rendering.
 */
import { useState, useEffect, useCallback } from 'react';
import {
  Code, MessageSquare, Image, RefreshCw, Search,
  ChevronLeft, ChevronRight, Eye, X, Box, Loader2,
} from 'lucide-react';
import { adminAPI, type AdminSessionSummary, type AdminSessionDetail } from '../../api/admin';
import { useOpenSCAD } from '../../hooks/useOpenSCAD';
import { STLViewer } from '../../components/STLViewer';
import { API_BASE } from '../../api/client';

const WORKFLOW_MODES = ['All', 'hybrid', 'correct-flow'] as const;

/** Inner component: compiles scad_code and renders STL viewer */
function ModelPreview({ scadCode }: { scadCode: string }) {
  const { compileScad, output: stlBlob, isCompiling, error } = useOpenSCAD();
  const [stlData, setStlData] = useState<ArrayBuffer | null>(null);

  useEffect(() => {
    if (scadCode) compileScad(scadCode);
  }, [scadCode]);

  useEffect(() => {
    if (stlBlob) {
      stlBlob.arrayBuffer().then(setStlData).catch(() => {});
    } else {
      setStlData(null);
    }
  }, [stlBlob]);

  if (isCompiling) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-[var(--text-muted)]">
        <Loader2 className="w-6 h-6 animate-spin mb-2" />
        <span className="text-xs">Compiling 3D model...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-full px-4 text-center">
        <Box className="w-6 h-6 text-[var(--error)] mb-2" />
        <span className="text-xs text-[var(--error)] font-medium">Compilation Error</span>
        <span className="text-[11px] text-[var(--text-muted)] mt-1 max-w-[300px]">{error.message?.slice(0, 120)}</span>
      </div>
    );
  }

  if (stlData) {
    return <STLViewer stlData={stlData} showGrid showAxes />;
  }

  return (
    <div className="flex flex-col items-center justify-center h-full text-[var(--text-muted)]">
      <Box className="w-6 h-6 mb-2 opacity-40" />
      <span className="text-xs">No model to preview</span>
    </div>
  );
}

export default function SessionBrowser() {
  const [sessions, setSessions] = useState<AdminSessionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [workflowMode, setWorkflowMode] = useState('');
  const [page, setPage] = useState(1);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminSessionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [drawingError, setDrawingError] = useState(false);

  const fetchSessions = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminAPI.getSessions({
        search: search || undefined,
        workflow_mode: workflowMode || undefined,
        page,
      });
      setSessions(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [search, workflowMode, page]);

  useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);

  const openDetail = useCallback(async (id: string) => {
    if (selectedId === id) {
      setSelectedId(null);
      setDetail(null);
      return;
    }
    setSelectedId(id);
    setDetail(null);
    setDetailLoading(true);
    setDrawingError(false);
    try {
      const data = await adminAPI.getSessionDetail(id);
      setDetail(data);
    } catch {
      // ignore
    } finally {
      setDetailLoading(false);
    }
  }, [selectedId]);

  const closeDetail = () => {
    setSelectedId(null);
    setDetail(null);
  };

  const resetPage = () => setPage(1);

  const formatDate = (iso: string | null) => {
    if (!iso) return '\u2014';
    const d = new Date(iso);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) +
      ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const truncate = (s: string | null, len: number) => {
    if (!s) return '\u2014';
    return s.length > len ? s.slice(0, len) + '...' : s;
  };

  /* ---- Detail panel ---- */
  const renderDetail = () => {
    if (!selectedId) return null;
    return (
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-4 md:p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
            Session Detail
          </h2>
          <button onClick={closeDetail} className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-secondary)] rounded-lg transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {detailLoading ? (
          <div className="py-8 text-center text-sm text-[var(--text-muted)]">Loading detail...</div>
        ) : !detail ? (
          <div className="py-8 text-center text-sm text-[var(--text-muted)]">Failed to load detail</div>
        ) : (
          <>
            {/* Metadata row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'User', value: detail.username || detail.user_email || 'Anonymous' },
                { label: 'Workflow Mode', value: detail.workflow_mode || '\u2014' },
                { label: 'Created', value: formatDate(detail.created_at) },
                { label: 'Updated', value: formatDate(detail.updated_at) },
              ].map((m) => (
                <div key={m.label} className="rounded-lg bg-[var(--bg-elevated)] p-2.5">
                  <div className="text-[10px] font-semibold text-[var(--text-subtle)] uppercase tracking-wider mb-0.5" style={{ fontFamily: 'var(--font-mono)' }}>
                    {m.label}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)]" style={{ fontFamily: 'var(--font-mono)' }}>
                    {m.value}
                  </div>
                </div>
              ))}
            </div>

            {/* Drawing + 3D Model Preview — side by side */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Uploaded Drawing */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] overflow-hidden">
                <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex items-center gap-2">
                  <Image className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>
                    Uploaded Drawing
                  </span>
                </div>
                <div className="aspect-[4/3] flex items-center justify-center bg-black/20">
                  {detail.has_drawing && !drawingError ? (
                    <img
                      src={`${API_BASE}/api/admin/sessions/${detail.id}/drawing`}
                      alt="User uploaded drawing"
                      className="max-w-full max-h-full object-contain"
                      onError={() => setDrawingError(true)}
                    />
                  ) : (
                    <div className="text-center text-[var(--text-muted)]">
                      <Image className="w-8 h-8 mx-auto mb-2 opacity-30" />
                      <span className="text-xs">{drawingError ? 'Drawing file unavailable' : 'No drawing uploaded'}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Live 3D Model Preview */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] overflow-hidden">
                <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex items-center gap-2">
                  <Box className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>
                    3D Model Preview
                  </span>
                </div>
                <div className="aspect-[4/3]">
                  {detail.scad_code ? (
                    <ModelPreview scadCode={detail.scad_code} />
                  ) : (
                    <div className="flex flex-col items-center justify-center h-full text-[var(--text-muted)]">
                      <Box className="w-8 h-8 mb-2 opacity-30" />
                      <span className="text-xs">No code generated</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* OpenSCAD Code */}
            {detail.scad_code && (
              <div>
                <h3 className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2" style={{ fontFamily: 'var(--font-mono)' }}>
                  OpenSCAD Code ({detail.scad_code.length.toLocaleString()} chars)
                </h3>
                <pre
                  className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 text-xs text-[var(--text-secondary)] overflow-x-auto max-h-60 overflow-y-auto whitespace-pre-wrap break-words"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {detail.scad_code}
                </pre>
              </div>
            )}

            {/* Parameters */}
            {detail.parameters && detail.parameters.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2" style={{ fontFamily: 'var(--font-mono)' }}>
                  Parameters ({detail.parameters.length})
                </h3>
                <div className="rounded-lg border border-[var(--border-subtle)] overflow-hidden">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-[var(--bg-elevated)] border-b border-[var(--border-subtle)]">
                        <th className="text-left px-3 py-2 text-[10px] font-semibold text-[var(--text-muted)] uppercase" style={{ fontFamily: 'var(--font-mono)' }}>Name</th>
                        <th className="text-left px-3 py-2 text-[10px] font-semibold text-[var(--text-muted)] uppercase" style={{ fontFamily: 'var(--font-mono)' }}>Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {detail.parameters.map((param: any, i: number) => (
                        <tr key={i} className="hover:bg-white/[0.02] transition-colors">
                          <td className="px-3 py-2 text-[var(--text-secondary)]" style={{ fontFamily: 'var(--font-mono)' }}>
                            {param.name || param.key || Object.keys(param)[0] || '\u2014'}
                          </td>
                          <td className="px-3 py-2 text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                            {String(param.value ?? param[Object.keys(param)[0]] ?? '\u2014')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Chat History */}
            {detail.chat_history && detail.chat_history.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2" style={{ fontFamily: 'var(--font-mono)' }}>
                  Chat History ({detail.chat_history.length} messages)
                </h3>
                <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                  {detail.chat_history.map((msg: any, i: number) => {
                    const isUser = msg.role === 'user';
                    // For assistant messages that are raw code, truncate in chat view
                    const content = typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content);
                    const isLikelyCode = !isUser && content.length > 200 && (content.includes('cube(') || content.includes('module ') || content.includes('$fn'));
                    return (
                      <div
                        key={i}
                        className={`rounded-lg p-3 text-xs ${
                          isUser
                            ? 'bg-[var(--accent)]/10 border border-[var(--accent)]/20 ml-0 mr-8'
                            : 'bg-[var(--bg-elevated)] border border-[var(--border-subtle)] ml-8 mr-0'
                        }`}
                      >
                        <div className="text-[10px] font-semibold uppercase tracking-wider mb-1" style={{ fontFamily: 'var(--font-mono)', color: isUser ? 'var(--accent)' : 'var(--text-muted)' }}>
                          {isUser ? 'User' : 'Assistant'}
                        </div>
                        <div className="text-[var(--text-secondary)] whitespace-pre-wrap break-words">
                          {isLikelyCode ? (
                            <span className="text-[var(--text-subtle)] italic">[OpenSCAD code — {content.length.toLocaleString()} chars]</span>
                          ) : (
                            content
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-lg md:text-xl font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
          User Sessions
        </h1>
        <button onClick={fetchSessions} className="p-2 text-[var(--text-muted)] hover:text-[var(--text-secondary)] rounded-lg transition-colors">
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-subtle)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => { setSearch(e.target.value); resetPage(); }}
            placeholder="Search user or description..."
            className="w-full pl-10 pr-4 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)]"
          />
        </div>
        <select
          value={workflowMode}
          onChange={(e) => { setWorkflowMode(e.target.value); resetPage(); }}
          className="px-4 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-focus)] appearance-none cursor-pointer sm:w-48"
        >
          {WORKFLOW_MODES.map((mode) => (
            <option key={mode} value={mode === 'All' ? '' : mode}>
              {mode === 'All' ? 'All modes' : mode}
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
                {['Created', 'User', 'Description', 'Mode', 'Code Length', 'Chats', 'Drawing'].map((col) => (
                  <th key={col} className="text-left px-4 py-3 text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {loading ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-[var(--text-muted)]">Loading...</td></tr>
              ) : sessions.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-[var(--text-muted)]">No sessions found</td></tr>
              ) : (
                sessions.map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => openDetail(s.id)}
                    className={`hover:bg-white/[0.02] transition-colors cursor-pointer ${selectedId === s.id ? 'bg-white/[0.04]' : ''}`}
                  >
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)] whitespace-nowrap" style={{ fontFamily: 'var(--font-mono)' }}>
                      {formatDate(s.created_at)}
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                      {s.username || s.user_email || '\u2014'}
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)] max-w-[200px] truncate">
                      {truncate(s.description || s.name, 50)}
                    </td>
                    <td className="px-4 py-3">
                      {s.workflow_mode ? (
                        <span className="inline-block px-2 py-0.5 text-[10px] font-semibold rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] uppercase" style={{ fontFamily: 'var(--font-mono)' }}>
                          {s.workflow_mode}
                        </span>
                      ) : '\u2014'}
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1">
                        <Code className="w-3 h-3" />
                        {s.code_length.toLocaleString()}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1">
                        <MessageSquare className="w-3 h-3" />
                        {s.chat_message_count}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)]">
                      {s.has_drawing ? (
                        <span className="inline-flex items-center gap-1 text-[var(--accent)]">
                          <Image className="w-3 h-3" />
                          Yes
                        </span>
                      ) : '\u2014'}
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
        ) : sessions.length === 0 ? (
          <div className="py-8 text-center text-sm text-[var(--text-muted)]">No sessions found</div>
        ) : (
          sessions.map((s) => (
            <div
              key={s.id}
              onClick={() => openDetail(s.id)}
              className={`rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-3.5 space-y-2 cursor-pointer transition-colors ${selectedId === s.id ? 'border-[var(--accent)]/40' : ''}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--text-secondary)] font-medium truncate">
                  {s.username || s.user_email || '\u2014'}
                </span>
                <span className="text-[11px] text-[var(--text-subtle)]" style={{ fontFamily: 'var(--font-mono)' }}>
                  {formatDate(s.created_at)}
                </span>
              </div>
              <div className="text-xs text-[var(--text-muted)] truncate">
                {truncate(s.description || s.name, 60)}
              </div>
              <div className="flex items-center gap-3 text-[11px] text-[var(--text-subtle)]">
                {s.workflow_mode && (
                  <span className="inline-block px-2 py-0.5 text-[10px] font-semibold rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] uppercase" style={{ fontFamily: 'var(--font-mono)' }}>
                    {s.workflow_mode}
                  </span>
                )}
                <span className="inline-flex items-center gap-1"><Code className="w-3 h-3" />{s.code_length.toLocaleString()}</span>
                <span className="inline-flex items-center gap-1"><MessageSquare className="w-3 h-3" />{s.chat_message_count}</span>
                {s.has_drawing && (
                  <span className="inline-flex items-center gap-1 text-[var(--accent)]"><Image className="w-3 h-3" /></span>
                )}
                <Eye className="w-3 h-3 ml-auto text-[var(--text-subtle)]" />
              </div>
            </div>
          ))
        )}
      </div>

      {/* Detail panel */}
      {renderDetail()}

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
        <span className="text-xs text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>Page {page}</span>
        <button
          onClick={() => setPage(page + 1)}
          disabled={sessions.length < 20}
          className="flex items-center gap-1 px-3 py-1.5 text-xs text-[var(--text-muted)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg hover:bg-[var(--bg-card)] disabled:opacity-40 transition-colors"
        >
          Next
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
