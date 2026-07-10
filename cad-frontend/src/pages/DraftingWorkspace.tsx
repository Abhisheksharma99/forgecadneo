/**
 * DraftingWorkspace — Draft mode page (3D → 2D drawing generation).
 * Blueprint-themed via [data-mode="draft"] CSS vars (set globally by appModeStore).
 *
 * P5.1 + P5.3: upload flow + session→WASM→drawing flow.
 * No credit guard — drawing generation is free (deterministic OCCT pipeline).
 *
 * NOTE: GenerationLoader does not have a '3d-to-2d' variant yet (checked
 * GenerationLoader.tsx — variants are hybrid/prompt-to-3d/extracting-dimensions/
 * extracting-sketches/building-feature-tree/interpreting/generating-3d).
 * Using a simple themed BlueprintSpinner + phase text instead.
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Upload,
  X,
  ChevronRight,
  FileCode2,
  Clock,
  Layers,
  FileStack,
  CheckSquare,
  Square,
} from 'lucide-react';
import { useAppModeStore } from '../store/appModeStore';
import { useOpenSCAD } from '../hooks/useOpenSCAD';
import { useRecentSessions } from '../hooks/useQueries';
import { getSession } from '../api/hybridAPI';
import { generateDrawing, downloadDrawingDxf } from '../api/drawingsAPI';
import type { DrawingData, DrawingOptions } from '../api/drawingsAPI';
import { parseAssembly } from '../lib/assemblyParser';
import { FlipToggle } from '../components/FlipToggle';
import { Logo } from '../components/Logo';
import { DrawingViewer } from '../components/drawing/DrawingViewer';
import { DRAFT_EXAMPLES } from '../content/examples';

// ── Constants ─────────────────────────────────────────────────────────
const ACCEPTED_EXTS = ['.step', '.stp', '.stl'] as const;
const MAX_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
const VIEW_OPTIONS = ['front', 'top', 'right', 'iso', 'bottom', 'left', 'back'] as const;
type ViewOption = (typeof VIEW_OPTIONS)[number];

// ── Helpers ───────────────────────────────────────────────────────────
function validateFile(file: File): string | null {
  const lower = file.name.toLowerCase();
  const ext = lower.slice(lower.lastIndexOf('.'));
  if (!(ACCEPTED_EXTS as readonly string[]).includes(ext)) {
    return `Unsupported file type "${ext}". Please upload a .step, .stp, or .stl file.`;
  }
  if (file.size > MAX_SIZE_BYTES) {
    return `File too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Maximum is 50 MB.`;
  }
  return null;
}

// ── Simple themed spinner (3d-to-2d GenerationLoader variant pending) ─
function BlueprintSpinner({ phase }: { phase: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-6 py-24">
      <div className="relative w-16 h-16">
        <div className="absolute inset-0 rounded-full border-4 border-[var(--accent)]/20 border-t-[var(--accent)] animate-spin" />
        <div
          className="absolute inset-2 rounded-full border-2 border-[var(--accent)]/10 border-b-[var(--accent)]/50 animate-spin"
          style={{ animationDirection: 'reverse', animationDuration: '0.85s' }}
        />
        <div className="absolute inset-[7px] rounded-full border border-[var(--accent)]/15" />
      </div>
      <div className="text-center space-y-1">
        <p
          className="text-base font-semibold text-[var(--text-primary)]"
          style={{ fontFamily: 'var(--font-heading)' }}
        >
          {phase}
        </p>
        <p
          className="text-xs text-[var(--text-muted)]"
          style={{ fontFamily: 'var(--font-mono)' }}
        >
          OCCT deterministic rendering · free · no credits used
        </p>
      </div>
    </div>
  );
}

// ── Toggle pill (hidden-lines / dimensions) ───────────────────────────
function OptionToggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      onClick={() => onChange(!value)}
      className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-default)] transition-all"
    >
      <span
        className="text-xs text-[var(--text-muted)]"
        style={{ fontFamily: 'var(--font-mono)' }}
      >
        {label}
      </span>
      <div
        className={`relative inline-flex w-8 h-4 rounded-full border transition-all ${
          value
            ? 'border-[var(--accent)] bg-[var(--accent)]/20'
            : 'border-[var(--border-default)] bg-[var(--bg-root)]'
        }`}
      >
        <span
          className="absolute top-0.5 w-3 h-3 rounded-full transition-all duration-200"
          style={{
            background: value ? 'var(--accent)' : 'var(--text-subtle)',
            left: value ? 'calc(100% - 14px)' : '2px',
          }}
        />
      </div>
    </button>
  );
}

// ── Main Component ────────────────────────────────────────────────────
export function DraftingWorkspace() {
  const [searchParams] = useSearchParams();
  const incrementBusy = useAppModeStore((s) => s.incrementBusy);
  const decrementBusy = useAppModeStore((s) => s.decrementBusy);

  // Page state machine
  const [workState, setWorkState] = useState<'input' | 'compiling' | 'generating' | 'result'>(
    'input',
  );
  const [phaseText, setPhaseText] = useState('');
  const [drawing, setDrawing] = useState<DrawingData | null>(null);

  // Retained source blob + filename for DXF re-download
  const [sourceFile, setSourceFile] = useState<File | Blob | null>(null);
  const [sourceFilename, setSourceFilename] = useState('');
  // Retain options used for the current drawing (for DXF re-download)
  const [usedOptions, setUsedOptions] = useState<DrawingOptions>({});

  // Drawing options (defaults from drawingsAPI)
  const [views, setViews] = useState<ViewOption[]>(['front', 'top', 'right', 'iso']);
  const [sheet, setSheet] = useState<'A4' | 'A3'>('A4');
  const [includeHidden, setIncludeHidden] = useState(true);
  const [includeDimensions, setIncludeDimensions] = useState(true);

  // Upload state
  const [dragOver, setDragOver] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // WASM hook
  const { compileScad, output: wasmOutput, isCompiling, isError, error: wasmError } = useOpenSCAD();

  // Ref holding pending session info while WASM compiles (cleared on completion/error)
  type PendingSession = { id: string; description: string; opts: DrawingOptions };
  const pendingSessionRef = useRef<PendingSession | null>(null);
  const prevWasmOutputRef = useRef<typeof wasmOutput>(undefined);
  const prevIsCompilingRef = useRef(false);

  // Recent sessions for "From Your Generations" panel
  const { data: sessions, isLoading: sessionsLoading } = useRecentSessions(20);

  // Stable options accessor
  const buildOptions = useCallback(
    (): DrawingOptions => ({
      views,
      sheet,
      include_hidden: includeHidden,
      include_dimensions: includeDimensions,
    }),
    [views, sheet, includeHidden, includeDimensions],
  );

  // ── WASM output watcher → proceed to drawing generation ──────────
  useEffect(() => {
    if (!wasmOutput || wasmOutput === prevWasmOutputRef.current) return;
    prevWasmOutputRef.current = wasmOutput;
    if (!pendingSessionRef.current) return;

    const { id, description, opts } = pendingSessionRef.current;
    pendingSessionRef.current = null;

    void (async () => {
      try {
        setPhaseText('Generating drawing sheet...');
        setWorkState('generating');
        const arr = await wasmOutput.arrayBuffer();
        const stlBlob = new Blob([arr], { type: 'model/stl' });
        const filename = `${description}.stl`;
        const callOpts: DrawingOptions = { ...opts, session_id: id, part_name: description };
        const result = await generateDrawing(stlBlob, filename, callOpts);
        setSourceFile(stlBlob);
        setSourceFilename(filename);
        setUsedOptions(callOpts);
        setDrawing(result);
        setWorkState('result');
      } catch (err) {
        toast.error((err as Error).message || 'Drawing generation failed');
        setWorkState('input');
      } finally {
        decrementBusy();
      }
    })();
  }, [wasmOutput, decrementBusy]);

  // ── WASM error watcher ────────────────────────────────────────────
  useEffect(() => {
    const wasCompiling = prevIsCompilingRef.current;
    prevIsCompilingRef.current = isCompiling;
    if (wasCompiling && !isCompiling && isError && pendingSessionRef.current) {
      pendingSessionRef.current = null;
      toast.error(
        'Compilation failed: ' + (wasmError?.message || 'OpenSCAD returned no output'),
      );
      decrementBusy();
      setWorkState('input');
    }
  }, [isCompiling, isError, wasmError, decrementBusy]);

  // ── Session pick: getSession → assembly guard → WASM compile ─────
  const handleSessionPick = useCallback(
    async (sessionId: string) => {
      incrementBusy();
      setPhaseText('Loading session...');
      setWorkState('compiling');
      try {
        const session = await getSession(sessionId);
        const description =
          session.description?.replace(
            /^(Created from prompt|Generated from engineering drawing):\s*/i,
            '',
          ) || 'model';

        if (!session.scad_code?.trim()) {
          toast.error('This session has no OpenSCAD code to compile.');
          setWorkState('input');
          decrementBusy();
          return;
        }

        // Assembly guard (P5.3 spec requirement)
        const parsed = parseAssembly(session.scad_code);
        if (parsed.isAssembly) {
          toast.error('Assemblies not yet supported in Draft mode. Export a single-part model first.');
          setWorkState('input');
          decrementBusy();
          return;
        }

        const opts = buildOptions();
        pendingSessionRef.current = { id: sessionId, description, opts };
        setPhaseText('Compiling model in browser (WASM)...');
        compileScad(session.scad_code);
      } catch (err) {
        toast.error((err as Error).message || 'Failed to load session');
        setWorkState('input');
        decrementBusy();
      }
    },
    [incrementBusy, decrementBusy, compileScad, buildOptions],
  );

  // ── URL ?session= param — trigger session flow on mount ──────────
  useEffect(() => {
    const sessionId = searchParams.get('session');
    if (sessionId) {
      handleSessionPick(sessionId);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── File upload handlers ──────────────────────────────────────────
  const handleFileAccepted = (file: File) => {
    const err = validateFile(file);
    if (err) {
      toast.error(err);
      return;
    }
    setUploadedFile(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFileAccepted(file);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFileAccepted(file);
    e.target.value = '';
  };

  // ── Generate from uploaded file ───────────────────────────────────
  const handleGenerateFromFile = async () => {
    if (!uploadedFile) return;
    incrementBusy();
    setWorkState('generating');
    setPhaseText('Generating drawing sheet...');
    try {
      const opts = buildOptions();
      const callOpts: DrawingOptions = {
        ...opts,
        part_name: uploadedFile.name.replace(/\.(step|stp|stl)$/i, ''),
      };
      const result = await generateDrawing(uploadedFile, uploadedFile.name, callOpts);
      setSourceFile(uploadedFile);
      setSourceFilename(uploadedFile.name);
      setUsedOptions(callOpts);
      setDrawing(result);
      setWorkState('result');
    } catch (err) {
      toast.error((err as Error).message || 'Drawing generation failed');
      setWorkState('input');
    } finally {
      decrementBusy();
    }
  };

  // ── DXF download (re-posts retained source blob) ──────────────────
  const handleDownloadDxf = async () => {
    if (!sourceFile) return;
    try {
      const blob = await downloadDrawingDxf(sourceFile, sourceFilename, usedOptions);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = sourceFilename.replace(/\.(step|stp|stl)$/i, '') + '.dxf';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error((err as Error).message || 'DXF export failed');
    }
  };

  // ── View checkbox toggle (min 1 must remain) ──────────────────────
  const toggleView = (v: ViewOption) => {
    setViews((prev) =>
      prev.includes(v)
        ? prev.length > 1
          ? prev.filter((x) => x !== v)
          : prev
        : [...prev, v],
    );
  };

  // ── Apply DRAFT_EXAMPLE preset ────────────────────────────────────
  const applyExample = (ex: (typeof DRAFT_EXAMPLES)[number]) => {
    if (ex.options.views) setViews(ex.options.views as ViewOption[]);
    if (ex.options.sheet) setSheet(ex.options.sheet);
    if (ex.options.include_hidden !== undefined) setIncludeHidden(ex.options.include_hidden);
    if (ex.options.include_dimensions !== undefined)
      setIncludeDimensions(ex.options.include_dimensions);
    toast.success('Options preset applied');
  };

  // ── Result state: DrawingViewer fills the workspace ───────────────
  if (workState === 'result' && drawing) {
    return (
      <div className="fixed inset-0 bg-[var(--bg-root)] z-10 flex flex-col">
        <DrawingViewer
          drawing={drawing}
          onDownloadDxf={handleDownloadDxf}
          onClose={() => {
            setDrawing(null);
            setWorkState('input');
          }}
        />
      </div>
    );
  }

  const isLoading = workState === 'compiling' || workState === 'generating';
  const hasSessions = (sessions?.length ?? 0) > 0;
  const displayedSessions = sessions?.slice(0, 8) ?? [];

  return (
    <div className="min-h-screen bg-[var(--bg-root)] relative">
      {/* Blueprint grid overlay */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          backgroundImage:
            'linear-gradient(var(--accent) 1px, transparent 1px), ' +
            'linear-gradient(90deg, var(--accent) 1px, transparent 1px)',
          backgroundSize: '40px 40px',
          opacity: 0.025,
        }}
      />

      {/* Header */}
      <header className="sticky top-0 z-50 glass">
        <div className="max-w-5xl mx-auto px-4 md:px-6">
          <div className="flex items-center justify-between h-14 gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[var(--accent-muted)] flex items-center justify-center">
                <Logo size={16} className="text-[var(--accent)]" />
              </div>
              <div className="flex items-baseline gap-2">
                <span
                  className="text-sm font-semibold text-[var(--text-primary)] tracking-tight"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  ForgeCadNeo
                </span>
                <span
                  className="text-[10px] font-semibold text-[var(--accent)] tracking-[0.18em] uppercase"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  Draft
                </span>
              </div>
            </div>
            <FlipToggle />
          </div>
        </div>
      </header>

      {/* Main */}
      <main className="relative max-w-5xl mx-auto px-4 md:px-6 py-8">
        {/* Page heading */}
        <div className="mb-8 text-center">
          <h1
            className="text-2xl md:text-3xl font-bold text-[var(--text-primary)] mb-2 tracking-tight"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            3D → 2D Drawing
          </h1>
          <p className="text-sm text-[var(--text-muted)] max-w-sm mx-auto leading-relaxed">
            Exact OCCT geometry projection — not AI-estimated. Free, no credits used.
          </p>
        </div>

        {isLoading ? (
          <BlueprintSpinner phase={phaseText} />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_268px] gap-5">
            {/* ── Left: Upload + sessions ── */}
            <div className="space-y-4">
              {/* Upload zone */}
              <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/50 overflow-hidden">
                <div className="px-5 py-3 border-b border-[var(--border-subtle)] flex items-center gap-2">
                  <Upload className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span
                    className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    Upload Model
                  </span>
                </div>
                <div className="p-5">
                  <div
                    onDragEnter={() => setDragOver(true)}
                    onDragLeave={() => setDragOver(false)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className={`relative cursor-pointer rounded-xl border-2 border-dashed transition-all duration-200 p-8 text-center select-none ${
                      dragOver
                        ? 'border-[var(--accent)] bg-[var(--accent)]/6'
                        : uploadedFile
                          ? 'border-[var(--accent)]/40 bg-[var(--accent)]/4'
                          : 'border-[var(--border-strong)] hover:border-[var(--accent)]/40 hover:bg-[var(--accent)]/3'
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".step,.stp,.stl"
                      className="sr-only"
                      onChange={handleInputChange}
                    />
                    {uploadedFile ? (
                      <div className="flex items-center justify-center gap-3">
                        <FileStack className="w-6 h-6 text-[var(--accent)] flex-shrink-0" />
                        <div className="text-left min-w-0">
                          <p
                            className="text-sm font-semibold text-[var(--text-primary)] truncate"
                            style={{ fontFamily: 'var(--font-heading)' }}
                          >
                            {uploadedFile.name}
                          </p>
                          <p
                            className="text-xs text-[var(--text-muted)]"
                            style={{ fontFamily: 'var(--font-mono)' }}
                          >
                            {(uploadedFile.size / 1024 / 1024).toFixed(2)} MB
                          </p>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setUploadedFile(null);
                          }}
                          className="ml-auto p-1.5 rounded-lg text-[var(--text-subtle)] hover:text-[var(--error)] hover:bg-[var(--error)]/10 transition-colors flex-shrink-0"
                          title="Remove file"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <Upload className="w-8 h-8 text-[var(--text-subtle)] mx-auto mb-3" />
                        <p className="text-sm font-medium text-[var(--text-secondary)] mb-1">
                          Drop your model here or click to browse
                        </p>
                        <p
                          className="text-xs text-[var(--text-subtle)]"
                          style={{ fontFamily: 'var(--font-mono)' }}
                        >
                          .STEP · .STP · .STL — max 50 MB
                        </p>
                      </>
                    )}
                  </div>

                  {uploadedFile && (
                    <button
                      onClick={handleGenerateFromFile}
                      className="mt-4 w-full py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold transition-all shadow-lg shadow-[var(--accent-glow)]/30"
                      style={{ fontFamily: 'var(--font-heading)' }}
                    >
                      Generate Drawing
                    </button>
                  )}
                </div>
              </section>

              {/* From Your Generations — session list */}
              {(hasSessions || sessionsLoading) && (
                <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 overflow-hidden">
                  <div className="px-5 py-3 border-b border-[var(--border-subtle)] flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5 text-[var(--text-subtle)]" />
                    <span
                      className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      From Your Generations
                    </span>
                  </div>
                  <div className="p-2">
                    {sessionsLoading ? (
                      <div className="space-y-1.5 p-2">
                        {[1, 2, 3].map((i) => (
                          <div
                            key={i}
                            className="h-10 rounded-lg bg-[var(--bg-elevated)] animate-pulse"
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-0.5">
                        {displayedSessions.map((s) => {
                          const title =
                            s.description?.replace(
                              /^(Created from prompt|Generated from engineering drawing):\s*/i,
                              '',
                            ) || 'Untitled Model';
                          const date = new Date(s.created_at).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                          });
                          return (
                            <button
                              key={s.session_id}
                              onClick={() => handleSessionPick(s.session_id)}
                              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--accent)]/8 border border-transparent hover:border-[var(--accent)]/15 text-left transition-all group"
                            >
                              <FileCode2 className="w-4 h-4 text-[var(--accent)]/40 group-hover:text-[var(--accent)] flex-shrink-0 transition-colors" />
                              <span className="text-sm text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] truncate flex-1 transition-colors">
                                {title}
                              </span>
                              <span
                                className="text-[10px] text-[var(--text-subtle)] flex-shrink-0"
                                style={{ fontFamily: 'var(--font-mono)' }}
                              >
                                {date}
                              </span>
                              <ChevronRight className="w-3.5 h-3.5 text-[var(--text-subtle)] opacity-0 group-hover:opacity-100 transition-all" />
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* Empty state — DRAFT_EXAMPLES preset cards */}
              {!uploadedFile && !sessionsLoading && !hasSessions && (
                <div className="space-y-3">
                  <p
                    className="text-[10px] font-semibold text-[var(--text-subtle)] uppercase tracking-[0.18em] px-1"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    Quick presets — click to configure options
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    {DRAFT_EXAMPLES.map((ex) => (
                      <button
                        key={ex.label}
                        onClick={() => applyExample(ex)}
                        className="text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 hover:border-[var(--accent)]/25 hover:bg-[var(--accent)]/5 p-4 transition-all group"
                      >
                        <Layers className="w-4 h-4 text-[var(--accent)]/50 group-hover:text-[var(--accent)] mb-2 transition-colors" />
                        <p
                          className="text-xs font-medium text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] leading-snug transition-colors"
                          style={{ fontFamily: 'var(--font-heading)' }}
                        >
                          {ex.label}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* ── Right: Options panel ── */}
            <aside>
              <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 overflow-hidden sticky top-20">
                <div className="px-4 py-3 border-b border-[var(--border-subtle)]">
                  <span
                    className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    Drawing Options
                  </span>
                </div>
                <div className="p-4 space-y-5">
                  {/* Views */}
                  <div>
                    <p
                      className="text-xs font-medium text-[var(--text-muted)] mb-2"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      Views
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {VIEW_OPTIONS.map((v) => {
                        const active = views.includes(v);
                        return (
                          <button
                            key={v}
                            onClick={() => toggleView(v)}
                            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-all ${
                              active
                                ? 'bg-[var(--accent)]/15 border border-[var(--accent)]/30 text-[var(--accent)]'
                                : 'bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:border-[var(--border-default)]'
                            }`}
                            style={{ fontFamily: 'var(--font-mono)' }}
                          >
                            {active ? (
                              <CheckSquare className="w-3 h-3 flex-shrink-0" />
                            ) : (
                              <Square className="w-3 h-3 flex-shrink-0" />
                            )}
                            {v}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Sheet size */}
                  <div>
                    <p
                      className="text-xs font-medium text-[var(--text-muted)] mb-2"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      Sheet Size
                    </p>
                    <div className="flex gap-2">
                      {(['A4', 'A3'] as const).map((s) => (
                        <button
                          key={s}
                          onClick={() => setSheet(s)}
                          className={`flex-1 py-1.5 rounded-lg text-xs font-medium transition-all ${
                            sheet === s
                              ? 'bg-[var(--accent)]/15 border border-[var(--accent)]/30 text-[var(--accent)]'
                              : 'bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:border-[var(--border-default)]'
                          }`}
                          style={{ fontFamily: 'var(--font-mono)' }}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Toggle options */}
                  <div className="space-y-2">
                    <OptionToggle
                      label="Hidden lines"
                      value={includeHidden}
                      onChange={setIncludeHidden}
                    />
                    <OptionToggle
                      label="Dimensions"
                      value={includeDimensions}
                      onChange={setIncludeDimensions}
                    />
                  </div>

                  {/* Source quality note */}
                  <p
                    className="text-[10px] text-[var(--text-subtle)] leading-relaxed"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    STEP/STP → exact BREP edges + Ø callouts.
                    STL → mesh silhouettes + overall dims only.
                  </p>
                </div>
              </section>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}

export default DraftingWorkspace;
