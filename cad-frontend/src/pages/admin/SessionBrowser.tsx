/**
 * Session browser — admin page for browsing all users' CAD sessions.
 * Two modes: list view and full detail view with iteration timeline.
 */
import { useState, useEffect, useCallback, useRef, useMemo, type ReactNode } from 'react';
import {
  Code, MessageSquare, Image, RefreshCw, Search,
  ChevronLeft, ChevronRight, Eye, Box, Loader2,
  ArrowLeft, Play,
} from 'lucide-react';
import { adminAPI, type AdminSessionSummary, type AdminSessionDetail } from '../../api/admin';
import { useOpenSCAD } from '../../hooks/useOpenSCAD';
import { STLViewer } from '../../components/STLViewer';
import { parseAssembly } from '../../lib/assemblyParser';
import { useAssemblyCompiler } from '../../hooks/useAssemblyCompiler';
import { AssemblyViewer } from '../../components/assembly';
import { useAssemblyStore } from '../../components/assembly/useAssemblyStore';
import { API_BASE } from '../../api/client';

const WORKFLOW_MODES = ['All', 'hybrid', 'correct-flow'] as const;

/* ------------------------------------------------------------------ */
/*  sanitizeForPreview — strip LLM artifacts before WASM compile       */
/* ------------------------------------------------------------------ */
function sanitizeForPreview(code: string): string {
  let text = code;
  // Strip markdown wrappers
  const block = text.match(/```(?:openscad|scad)?\s*\n([\s\S]*?)\n```/);
  if (block) text = block[1];
  const full = text.match(/^```(?:openscad|scad)?\s*\n?([\s\S]*?)\n?```\s*$/);
  if (full) text = full[1];
  text = text.replace(/^```\w*\s*$/gm, '');
  text = text.replace(/^(?:Here(?:'s| is) (?:the|your|an?) .*?:)\s*\n/i, '');
  return text.trim();
}

/* ------------------------------------------------------------------ */
/*  SinglePartPreview — compiles one scad model and renders live 3D    */
/* ------------------------------------------------------------------ */
function SinglePartPreview({ scadCode }: { scadCode: string }) {
  const { compileScad, output: stlBlob, isCompiling, error } = useOpenSCAD();
  const [stlData, setStlData] = useState<ArrayBuffer | null>(null);
  const compiledRef = useRef<string>('');

  // Compile when code changes
  useEffect(() => {
    const cleaned = sanitizeForPreview(scadCode);
    if (!cleaned) return;

    // Small delay to let worker initialize after mount
    const timer = setTimeout(() => {
      // Guard: only compile if code actually changed
      if (cleaned !== compiledRef.current) {
        compiledRef.current = cleaned;
        compileScad(cleaned);
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [scadCode, compileScad]);

  useEffect(() => {
    if (stlBlob) stlBlob.arrayBuffer().then(setStlData).catch(() => {});
    else setStlData(null);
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
  if (stlData) return <STLViewer stlData={stlData} showGrid showAxes />;
  return (
    <div className="flex flex-col items-center justify-center h-full text-[var(--text-muted)]">
      <Box className="w-6 h-6 mb-2 opacity-40" />
      <span className="text-xs">No model to preview</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  AssemblyPreview — compiles each part and renders the assembly view */
/* ------------------------------------------------------------------ */
function AssemblyPreview({ parsed }: { parsed: ReturnType<typeof parseAssembly> }) {
  const { compileAssembly } = useAssemblyCompiler();
  const [status, setStatus] = useState<'compiling' | 'ready' | 'failed'>('compiling');

  useEffect(() => {
    let cancelled = false;
    setStatus('compiling');
    useAssemblyStore.getState().reset();
    compileAssembly(parsed)
      .then((result) => {
        if (cancelled || result.superseded) return;
        setStatus(result.parts.length > 0 ? 'ready' : 'failed');
      })
      .catch(() => { if (!cancelled) setStatus('failed'); });
    return () => {
      cancelled = true;
      useAssemblyStore.getState().reset();
    };
  }, [parsed, compileAssembly]);

  if (status === 'compiling') {
    return (
      <div className="flex flex-col items-center justify-center h-full text-[var(--text-muted)]">
        <Loader2 className="w-6 h-6 animate-spin mb-2" />
        <span className="text-xs">Compiling assembly parts...</span>
      </div>
    );
  }
  if (status === 'failed') {
    return (
      <div className="flex flex-col items-center justify-center h-full px-4 text-center">
        <Box className="w-6 h-6 text-[var(--error)] mb-2" />
        <span className="text-xs text-[var(--error)] font-medium">Assembly compile failed</span>
        <span className="text-[11px] text-[var(--text-muted)] mt-1">No parts could be compiled</span>
      </div>
    );
  }
  return <AssemblyViewer />;
}

/* ------------------------------------------------------------------ */
/*  ModelPreview — routes to single-part or assembly viewer            */
/* ------------------------------------------------------------------ */
function ModelPreview({ scadCode }: { scadCode: string }) {
  const parsed = useMemo(() => parseAssembly(sanitizeForPreview(scadCode)), [scadCode]);
  if (parsed.isAssembly && parsed.parts.length >= 2) {
    return <AssemblyPreview parsed={parsed} />;
  }
  return <SinglePartPreview scadCode={scadCode} />;
}

/* ------------------------------------------------------------------ */
/*  PreviewGate — tap-to-interact overlay so the WebGL canvas doesn't  */
/*  trap page scrolling on touch devices                               */
/* ------------------------------------------------------------------ */
function PreviewGate({ children }: { children: ReactNode }) {
  const [interactive, setInteractive] = useState(false);
  return (
    <div className="relative h-full w-full">
      {children}
      {/* Below lg: block canvas touch until the user opts in, so a finger drag
          over the preview scrolls the page instead of orbiting the model. */}
      {!interactive ? (
        <button
          type="button"
          onClick={() => setInteractive(true)}
          className="lg:hidden absolute inset-0 z-20 flex items-end justify-center pb-3"
          aria-label="Enable 3D interaction"
        >
          <span className="px-3 py-1.5 rounded-full bg-black/70 text-white text-[11px] font-medium backdrop-blur-sm border border-white/10">
            Tap to rotate & zoom
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setInteractive(false)}
          className="lg:hidden absolute top-2 right-2 z-20 px-2.5 py-1 rounded-full bg-black/70 text-white text-[11px] font-medium backdrop-blur-sm border border-white/10"
        >
          Done
        </button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */
function isCodeContent(content: string) {
  return content.length > 150 && (
    content.includes('cube(') || content.includes('cylinder(') ||
    content.includes('sphere(') || content.includes('module ') ||
    content.includes('$fn') || content.includes('linear_extrude') ||
    content.includes('difference()') || content.includes('union()')
  );
}

/* ------------------------------------------------------------------ */
/*  Main component                                                     */
/* ------------------------------------------------------------------ */
export default function SessionBrowser() {
  // --- list state ---
  const [sessions, setSessions] = useState<AdminSessionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [workflowMode, setWorkflowMode] = useState('');
  const [page, setPage] = useState(1);

  // --- detail state ---
  const [detail, setDetail] = useState<AdminSessionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [drawingError, setDrawingError] = useState(false);

  // --- iteration viewer: which code version is being previewed ---
  const [previewCode, setPreviewCode] = useState<string | null>(null);
  const [activeIterationIdx, setActiveIterationIdx] = useState<number | null>(null);

  const fetchSessions = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminAPI.getSessions({
        search: search || undefined,
        workflow_mode: workflowMode || undefined,
        page,
      });
      setSessions(data);
    } catch { /* ignore */ } finally { setLoading(false); }
  }, [search, workflowMode, page]);

  useEffect(() => { fetchSessions(); }, [fetchSessions]);

  const openDetail = useCallback(async (id: string) => {
    setDetail(null);
    setDetailLoading(true);
    setDrawingError(false);
    setPreviewCode(null);
    setActiveIterationIdx(null);
    try {
      const data = await adminAPI.getSessionDetail(id);
      setDetail(data);
      // Default preview = latest (final) code
      setPreviewCode(data.scad_code || null);
    } catch { /* ignore */ } finally { setDetailLoading(false); }
  }, []);

  const closeDetail = () => {
    setDetail(null);
    setPreviewCode(null);
    setActiveIterationIdx(null);
  };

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
  // Model ids are often "provider/slug" (or "provider/slug:free") \u2014 show the
  // readable tail so the column stays narrow.
  const shortModel = (m: string | null | undefined) => {
    if (!m) return null;
    const tail = m.includes('/') ? m.slice(m.lastIndexOf('/') + 1) : m;
    return tail.replace(/:free$/, '');
  };

  const ModelBadge = ({ model }: { model: string | null | undefined }) => {
    const label = shortModel(model);
    if (!label) return <span className="text-[var(--text-subtle)]">{'\u2014'}</span>;
    return (
      <span
        title={model || undefined}
        className="inline-block max-w-[160px] truncate px-2 py-0.5 text-[10px] font-semibold rounded bg-[var(--accent)]/10 text-[var(--accent)] align-middle"
        style={{ fontFamily: 'var(--font-mono)' }}
      >
        {label}
      </span>
    );
  };

  /* ================================================================ */
  /*  DETAIL VIEW                                                      */
  /* ================================================================ */
  if (detail || detailLoading) {
    // Extract iterations from chat history
    // Pattern: chat_history alternates user/assistant. Each assistant message that is code = one iteration
    const iterations: { userMsg: string; code: string; index: number }[] = [];
    if (detail?.chat_history) {
      for (let i = 0; i < detail.chat_history.length; i++) {
        const msg = detail.chat_history[i];
        const content = typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content);
        if (msg.role === 'assistant' && isCodeContent(content)) {
          // Find preceding user message
          let userMsg = 'Initial generation';
          for (let j = i - 1; j >= 0; j--) {
            if (detail.chat_history[j].role === 'user') {
              userMsg = typeof detail.chat_history[j].content === 'string'
                ? detail.chat_history[j].content
                : JSON.stringify(detail.chat_history[j].content);
              break;
            }
          }
          iterations.push({ userMsg, code: content, index: i });
        }
      }
    }

    return (
      <div className="space-y-4 md:space-y-5">
        {/* Header with back button */}
        <div className="flex items-center gap-3">
          <button
            onClick={closeDetail}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[var(--text-muted)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg hover:text-[var(--text-secondary)] hover:bg-[var(--bg-card)] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to list
          </button>
          <h1 className="text-lg font-bold text-[var(--text-primary)] truncate" style={{ fontFamily: 'var(--font-heading)' }}>
            {detailLoading ? 'Loading...' : (detail?.description || detail?.name || 'Session Detail')}
          </h1>
        </div>

        {detailLoading ? (
          <div className="py-16 text-center text-sm text-[var(--text-muted)]">
            <Loader2 className="w-6 h-6 animate-spin mx-auto mb-3" />
            Loading session detail...
          </div>
        ) : !detail ? (
          <div className="py-16 text-center text-sm text-[var(--text-muted)]">Failed to load session</div>
        ) : (
          <>
            {/* Metadata bar */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: 'User', value: detail.username || detail.user_email || 'Anonymous' },
                { label: 'Model', value: detail.model_used || '\u2014' },
                { label: 'Mode', value: detail.workflow_mode || '\u2014' },
                { label: 'Iterations', value: String(iterations.length) },
                { label: 'Created', value: formatDate(detail.created_at) },
                { label: 'Updated', value: formatDate(detail.updated_at) },
              ].map((m) => (
                <div key={m.label} className="rounded-lg bg-[var(--bg-elevated)] p-2.5">
                  <div className="text-[10px] font-semibold text-[var(--text-subtle)] uppercase tracking-wider mb-0.5" style={{ fontFamily: 'var(--font-mono)' }}>{m.label}</div>
                  <div className="text-xs text-[var(--text-secondary)]" style={{ fontFamily: 'var(--font-mono)' }}>{m.value}</div>
                </div>
              ))}
            </div>

            {/* Main content: Drawing + 3D viewer side by side */}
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
                <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Box className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                    <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>
                      3D Model Preview
                    </span>
                  </div>
                  {activeIterationIdx !== null && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-[var(--accent)]/15 text-[var(--accent)] font-semibold" style={{ fontFamily: 'var(--font-mono)' }}>
                      Iteration {activeIterationIdx + 1}
                    </span>
                  )}
                  {activeIterationIdx === null && iterations.length > 0 && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-[var(--accent)]/15 text-[var(--accent)] font-semibold" style={{ fontFamily: 'var(--font-mono)' }}>
                      Latest
                    </span>
                  )}
                </div>
                <div className="relative overflow-hidden h-[300px] md:h-[360px]">
                  {previewCode ? (
                    <PreviewGate>
                      <ModelPreview key={previewCode.slice(0, 80)} scadCode={previewCode} />
                    </PreviewGate>
                  ) : (
                    <div className="flex flex-col items-center justify-center h-full text-[var(--text-muted)]">
                      <Box className="w-8 h-8 mb-2 opacity-30" />
                      <span className="text-xs">No code generated</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Iteration Timeline */}
            {iterations.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-3" style={{ fontFamily: 'var(--font-mono)' }}>
                  Iterations ({iterations.length})
                </h3>
                <div className="space-y-2">
                  {iterations.map((iter, idx) => {
                    const isActive = activeIterationIdx === idx || (activeIterationIdx === null && idx === iterations.length - 1);
                    return (
                      <div
                        key={idx}
                        className={`rounded-xl border p-3 transition-colors ${
                          isActive
                            ? 'border-[var(--accent)]/40 bg-[var(--accent)]/5'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 hover:bg-[var(--bg-surface)]/60'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          {/* Iteration number */}
                          <div className={`flex-shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold ${
                            isActive ? 'bg-[var(--accent)] text-[#050506]' : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                          }`} style={{ fontFamily: 'var(--font-mono)' }}>
                            {idx + 1}
                          </div>

                          {/* Content */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="text-[10px] font-semibold text-[var(--accent)] uppercase" style={{ fontFamily: 'var(--font-mono)' }}>
                                {idx === 0 ? 'Initial Generation' : 'Refinement'}
                              </span>
                              <span className="text-[10px] text-[var(--text-subtle)]" style={{ fontFamily: 'var(--font-mono)' }}>
                                {iter.code.length.toLocaleString()} chars
                              </span>
                            </div>
                            <p className="text-xs text-[var(--text-secondary)] truncate">
                              {truncate(iter.userMsg, 120)}
                            </p>
                          </div>

                          {/* Preview button */}
                          <button
                            onClick={() => {
                              setPreviewCode(iter.code);
                              setActiveIterationIdx(idx);
                            }}
                            className={`flex-shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                              isActive
                                ? 'bg-[var(--accent)] text-[#050506]'
                                : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--accent)] border border-[var(--border-subtle)]'
                            }`}
                          >
                            <Play className="w-3 h-3" />
                            {isActive ? 'Viewing' : 'Preview'}
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {/* "View Latest" button if viewing an older iteration */}
                  {activeIterationIdx !== null && detail.scad_code && (
                    <button
                      onClick={() => {
                        setPreviewCode(detail.scad_code);
                        setActiveIterationIdx(null);
                      }}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-dashed border-[var(--border-subtle)] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--accent)] hover:border-[var(--accent)]/40 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      View latest version (final state)
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* OpenSCAD Code (current preview) */}
            {previewCode && (
              <div>
                <h3 className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2" style={{ fontFamily: 'var(--font-mono)' }}>
                  OpenSCAD Code {activeIterationIdx !== null ? `(Iteration ${activeIterationIdx + 1})` : '(Latest)'}
                  <span className="ml-2 text-[var(--text-subtle)]">({previewCode.length.toLocaleString()} chars)</span>
                </h3>
                <pre
                  className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 text-xs text-[var(--text-secondary)] overflow-x-auto max-h-48 overflow-y-auto whitespace-pre-wrap break-words"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {previewCode}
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

            {/* Full Chat History (non-code messages) */}
            {detail.chat_history && detail.chat_history.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2" style={{ fontFamily: 'var(--font-mono)' }}>
                  Full Chat Log ({detail.chat_history.length} messages)
                </h3>
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {detail.chat_history.map((msg: any, i: number) => {
                    const isUser = msg.role === 'user';
                    const content = typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content);
                    const isCode = !isUser && isCodeContent(content);

                    // Find which iteration this code belongs to
                    const iterIdx = isCode ? iterations.findIndex(it => it.index === i) : -1;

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
                          {isCode ? (
                            <button
                              onClick={() => { setPreviewCode(content); setActiveIterationIdx(iterIdx >= 0 ? iterIdx : null); }}
                              className="inline-flex items-center gap-1.5 text-[var(--accent)] hover:underline"
                            >
                              <Play className="w-3 h-3" />
                              [OpenSCAD code — {content.length.toLocaleString()} chars] Click to preview
                            </button>
                          ) : content}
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
  }

  /* ================================================================ */
  /*  LIST VIEW                                                        */
  /* ================================================================ */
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
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search user or description..."
            className="w-full pl-10 pr-4 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)]"
          />
        </div>
        <select
          value={workflowMode}
          onChange={(e) => { setWorkflowMode(e.target.value); setPage(1); }}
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
                {['Created', 'User', 'Description', 'Mode', 'Model', 'Code', 'Chats', 'Drawing', ''].map((col) => (
                  <th key={col || 'action'} className="text-left px-4 py-3 text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {loading ? (
                <tr><td colSpan={9} className="px-4 py-8 text-center text-[var(--text-muted)]">Loading...</td></tr>
              ) : sessions.length === 0 ? (
                <tr><td colSpan={9} className="px-4 py-8 text-center text-[var(--text-muted)]">No sessions found</td></tr>
              ) : (
                sessions.map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => openDetail(s.id)}
                    className="hover:bg-white/[0.02] transition-colors cursor-pointer"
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
                    <td className="px-4 py-3">
                      <ModelBadge model={s.model_used} />
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1"><Code className="w-3 h-3" />{s.code_length.toLocaleString()}</span>
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1"><MessageSquare className="w-3 h-3" />{s.chat_message_count}</span>
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)]">
                      {s.has_drawing ? (
                        <span className="inline-flex items-center gap-1 text-[var(--accent)]"><Image className="w-3 h-3" />Yes</span>
                      ) : '\u2014'}
                    </td>
                    <td className="px-4 py-3">
                      <Eye className="w-3.5 h-3.5 text-[var(--text-subtle)]" />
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
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-3.5 space-y-2 cursor-pointer transition-colors active:bg-white/[0.03]"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--text-secondary)] font-medium truncate">{s.username || s.user_email || '\u2014'}</span>
                <span className="text-[11px] text-[var(--text-subtle)]" style={{ fontFamily: 'var(--font-mono)' }}>{formatDate(s.created_at)}</span>
              </div>
              <div className="text-xs text-[var(--text-muted)] truncate">{truncate(s.description || s.name, 60)}</div>
              <div className="flex items-center gap-2 flex-wrap text-[11px] text-[var(--text-subtle)]">
                {s.workflow_mode && (
                  <span className="inline-block px-2 py-0.5 text-[10px] font-semibold rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] uppercase" style={{ fontFamily: 'var(--font-mono)' }}>{s.workflow_mode}</span>
                )}
                {s.model_used && <ModelBadge model={s.model_used} />}
                <span className="inline-flex items-center gap-1"><Code className="w-3 h-3" />{s.code_length.toLocaleString()}</span>
                <span className="inline-flex items-center gap-1"><MessageSquare className="w-3 h-3" />{s.chat_message_count}</span>
                {s.has_drawing && <span className="inline-flex items-center gap-1 text-[var(--accent)]"><Image className="w-3 h-3" /></span>}
                <Eye className="w-3 h-3 ml-auto text-[var(--text-subtle)]" />
              </div>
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
          <ChevronLeft className="w-3.5 h-3.5" />Previous
        </button>
        <span className="text-xs text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>Page {page}</span>
        <button
          onClick={() => setPage(page + 1)}
          disabled={sessions.length < 20}
          className="flex items-center gap-1 px-3 py-1.5 text-xs text-[var(--text-muted)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg hover:bg-[var(--bg-card)] disabled:opacity-40 transition-colors"
        >
          Next<ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
