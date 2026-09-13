/**
 * PromptWorkspace - Direct text-to-3D creation with chat refinement
 *
 * A streamlined interface for creating 3D models from text descriptions
 * and iteratively refining them via natural language chat.
 *
 * Flow:
 * 1. User types a description (e.g., "A bracket with 4 mounting holes")
 * 2. AI generates OpenSCAD code → compiled to STL via WASM
 * 3. User refines via chat ("Make the holes larger") or parameter sliders
 * 4. Export to STEP/STL/SCAD
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  Sparkles,
  Loader2,
  Code2,
  Download,
  Send,
  Bot,
  User,
  Undo2,
  Sliders,
  MessageSquare,
  Box,
  Wand2,
  PanelRightClose,
  PanelRightOpen,
  ImagePlus,
  Image,
  X,
  BarChart3,
  Edit3,
  History,
  RotateCcw,
  Check,
  FileImage,
  ChevronDown,
  AlertTriangle,
} from 'lucide-react';
import type * as THREE from 'three';
import { useOpenSCAD } from '../../hooks/useOpenSCAD';
import { useIsMobile } from '../../hooks/useIsMobile';
import { Logo } from '../Logo';
import { STLViewer } from '../STLViewer';
import { GenerationLoader } from '../GenerationLoader';
import { ModelAnalysis } from '../ModelAnalysis';
import { CodeEditor } from '../CodeEditor';
import { VersionTimeline } from '../VersionTimeline';
import { useWorkflowStore, type ModelSnapshot } from '../../store/workflowStore';
import { useAppModeStore } from '../../store/appModeStore';
import { FlipToggle } from '../FlipToggle';
import ParameterSliders from './ParameterSliders';
import { parseAssembly } from '../../lib/assemblyParser';
import { useAssemblyCompiler } from '../../hooks/useAssemblyCompiler';
import { AssemblyViewer } from '../assembly';
import { useAssemblyStore } from '../assembly/useAssemblyStore';
import { DrawingViewer } from '../drawing/DrawingViewer';
import {
  generateDrawing,
  downloadDrawingDxf,
  type DrawingData,
  type DrawingOptions,
} from '../../api/drawingsAPI';
import { EXAMPLE_PROMPTS, REFINEMENT_CHIPS } from '../../content/examples';
import {
  createFromPrompt,
  refineModel,
  applyParameters,
  undoChange,
  getSession,
  getRecentSessions,
  getScadUrl,
  getDrawingUrl,
  exportStepWithFallback,
  exportMeshFromStl,
  getExportCapabilities,
  updateSessionDescription,
  modelOptionLabel,
  acceptModel,
  type HybridParameter,
  type ChatMessage,
  type AIModel,
} from '../../api/hybridAPI';
import toast from 'react-hot-toast';
import { API_BASE } from '../../api/client';
import { useCreditGuard } from '../../hooks/useCreditGuard';
import { useAvailableModels } from '../../hooks/useQueries';
import EditorWalkthrough, { useWalkthrough, WalkthroughTrigger } from './EditorWalkthrough';
import { FloatingEditPanel } from '../editor/FloatingEditPanel';
import { useViewerState } from '../viewer/useViewerState';

type WorkspacePhase = 'prompt' | 'generating' | 'recovering' | 'workspace';
type SidePanel = 'chat' | 'params' | 'code' | 'reference' | 'analysis' | 'history';

const HISTORY_TRIGGER_LABEL: Record<ModelSnapshot['trigger'], string> = {
  initial: 'Created',
  chat: 'Refined',
  parameter: 'Parameters',
  code_edit: 'Code edit',
  undo: 'Reverted',
};

function snapshotRelativeTime(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}

function HistoryPanel({
  snapshots,
  currentIndex,
  onRestore,
}: {
  snapshots: ModelSnapshot[];
  currentIndex: number;
  onRestore: (index: number) => void;
}) {
  if (snapshots.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-14">
        <History className="w-8 h-8 mb-3 text-[var(--text-subtle)]" />
        <p className="text-sm text-[var(--text-muted)]">
          Version history appears here as you refine your model.
        </p>
      </div>
    );
  }
  // Newest first
  const ordered = snapshots.map((s, i) => ({ s, i })).reverse();
  return (
    <div className="flex-1 overflow-y-auto p-3 space-y-2 min-h-0">
      {ordered.map(({ s, i }) => {
        const isCurrent = i === currentIndex;
        return (
          <div
            key={s.id}
            className={`group flex items-center justify-between gap-3 p-3 rounded-lg border transition-colors ${
              isCurrent
                ? 'border-[var(--accent)] bg-[var(--accent-subtle)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)]'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className="text-[10px] px-1.5 py-0.5 rounded-md bg-[var(--bg-elevated)] text-[var(--text-muted)]"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  v{i + 1}
                </span>
                <span className="text-sm text-[var(--text-primary)] truncate">{s.label}</span>
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                {HISTORY_TRIGGER_LABEL[s.trigger]} · {snapshotRelativeTime(s.timestamp)}
              </div>
            </div>
            {isCurrent ? (
              <span className="text-[11px] font-medium text-[var(--accent)] shrink-0">Current</span>
            ) : (
              <button
                onClick={() => onRestore(i)}
                title="Restore this version"
                className="flex items-center gap-1.5 px-2 py-1.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-md transition-colors opacity-0 group-hover:opacity-100 shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                Restore
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

// Fallback model list if API is unavailable (ids match AVAILABLE_MODELS keys in multi_model_client.py)
const DEFAULT_MODELS: AIModel[] = [
  { id: 'claude-opus-4.7', name: 'Claude Opus 4.7', provider: 'openrouter', available: true, supports_vision: true, supports_thinking: true, cost_tier: 'premium' },
  { id: 'claude-sonnet-4.6', name: 'Claude Sonnet 4.6', provider: 'openrouter', available: true, supports_vision: true, supports_thinking: true, cost_tier: 'premium' },
  { id: 'gpt-5.5', name: 'GPT-5.5', provider: 'openrouter', available: true, supports_vision: true, supports_thinking: true, cost_tier: 'premium' },
  { id: 'gemini-3.1-pro', name: 'Gemini 3.1 Pro', provider: 'openrouter', available: true, supports_vision: true, supports_thinking: true, cost_tier: 'premium' },
  { id: 'gpt-5.4-mini', name: 'GPT-5.4 Mini', provider: 'openrouter', available: true, supports_vision: true, cost_tier: 'premium' },
  { id: 'gemini-3-flash', name: 'Gemini 3 Flash', provider: 'openrouter', available: true, supports_vision: true, supports_thinking: true, cost_tier: 'premium' },
  { id: 'glm-5.2-free', name: 'GLM 5.2 (Free)', provider: 'openrouter', available: true, supports_vision: false, cost_tier: 'free' },
  { id: 'gemma-4-31b-free', name: 'Gemma 4 31B (Free)', provider: 'openrouter', available: true, supports_vision: true, cost_tier: 'free' },
];


export function PromptWorkspace() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isMobile = useIsMobile();
  const { assertCreditsAvailable } = useCreditGuard();
  const incrementBusy = useAppModeStore((s) => s.incrementBusy);
  const decrementBusy = useAppModeStore((s) => s.decrementBusy);

  // Phase management
  const [phase, setPhase] = useState<WorkspacePhase>('prompt');
  const [prompt, setPrompt] = useState('');
  const [isRefining, setIsRefining] = useState(false);

  // Session state
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [scadCode, setScadCode] = useState('');
  const [parameters, setParameters] = useState<HybridParameter[]>([]);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [canUndo, setCanUndo] = useState(false);

  // Model selection
  const [selectedModel, setSelectedModel] = useState<string>(DEFAULT_MODELS[0].id);
  const [availableModels, setAvailableModels] = useState<AIModel[]>(DEFAULT_MODELS);

  // UI state
  const [sidePanel, setSidePanel] = useState<SidePanel>('chat');
  const [sidePanelOpen, setSidePanelOpen] = useState(true);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [chatMessage, setChatMessage] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [gcodeAvailable, setGcodeAvailable] = useState(false);
  // 2D Drawing state (P3.3/P3.4)
  const [drawingCapable, setDrawingCapable] = useState(false);
  const [isGeneratingDrawing, setIsGeneratingDrawing] = useState(false);
  const [currentDrawing, setCurrentDrawing] = useState<DrawingData | null>(null);
  const [drawingBlob, setDrawingBlob] = useState<Blob | null>(null);
  const [drawingFilename, setDrawingFilename] = useState('model.stl');
  const [drawingOptions, setDrawingOptions] = useState<DrawingOptions>({
    views: ['front', 'top', 'right', 'iso'],
    sheet: 'A4',
    include_hidden: true,
    include_dimensions: true,
  });
  const [showDrawingOptions, setShowDrawingOptions] = useState(false);
  // AI-suggestion gate: a freshly AI-generated/refined model is shown as a
  // proposal the user can Accept, refine further, or manually tweak.
  const [pendingSuggestion, setPendingSuggestion] = useState(false);
  const [refineInputOpen, setRefineInputOpen] = useState(false);
  const [refineInputValue, setRefineInputValue] = useState('');
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  // Every rendered sheet of an attached PDF, and the page count of the source
  // file (which can exceed the rendered set for very long PDFs).
  const [pdfSheets, setPdfSheets] = useState<string[]>([]);
  const [pdfTotalPages, setPdfTotalPages] = useState(0);
  const [referenceImageUrl, setReferenceImageUrl] = useState<string | null>(null);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editTitleValue, setEditTitleValue] = useState('');

  // Geometry state (for analysis)
  const [currentGeometry, setCurrentGeometry] = useState<THREE.BufferGeometry | null>(null);

  // Track whether generation includes an image (for loader variant)
  const [generatingWithImage, setGeneratingWithImage] = useState(false);

  // Version timeline
  const addSnapshot = useWorkflowStore((s) => s.addSnapshot);
  const snapshots = useWorkflowStore((s) => s.snapshots);
  const currentSnapshotIndex = useWorkflowStore((s) => s.currentSnapshotIndex);
  const restoreSnapshotStore = useWorkflowStore((s) => s.restoreSnapshot);
  const clearSnapshots = useWorkflowStore((s) => s.clearSnapshots);

  // OpenSCAD WASM
  const { compileScad, output: stlBlob, isCompiling, error: compileError } = useOpenSCAD();
  const [stlData, setStlData] = useState<ArrayBuffer | null>(null);

  // Assembly mode
  const [isAssemblyMode, setIsAssemblyMode] = useState(false);
  // Why the assembly view is degraded or absent, shown to the user rather than
  // left in the console — a silently dropped assembly looks like a broken canvas.
  const [assemblyIssue, setAssemblyIssue] = useState<string | null>(null);
  const [isCompilingAssembly, setIsCompilingAssembly] = useState(false);
  const { compileAssembly } = useAssemblyCompiler();

  // Walkthrough — auto-shows once workspace is loaded with a model
  const walkthroughReady = phase === 'workspace' && !!stlData;
  const walkthrough = useWalkthrough(walkthroughReady);

  // Refs
  const chatEndRef = useRef<HTMLDivElement>(null);
  const promptInputRef = useRef<HTMLTextAreaElement>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Available models via shared react-query cache (deduped with ModernWorkflow)
  const { data: modelsData } = useAvailableModels();
  const modelDefaultApplied = useRef(false);
  const previousSuggestedModelRef = useRef<string | null>(null);
  useEffect(() => {
    if (modelsData?.success && modelsData.models.length > 0) {
      setAvailableModels(modelsData.models);
      const suggested = modelsData.default;
      if (suggested) {
        setSelectedModel((current) => {
          const currentModel = modelsData.models.find((m) => m.id === current);
          const shouldAdoptSuggested =
            !modelDefaultApplied.current ||
            current === previousSuggestedModelRef.current ||
            !currentModel ||
            !!currentModel.locked;
          return shouldAdoptSuggested ? suggested : current;
        });
        modelDefaultApplied.current = true;
        previousSuggestedModelRef.current = suggested;
      }
    }
  }, [modelsData]);

  useEffect(() => {
    getExportCapabilities()
      .then((caps) => {
        setGcodeAvailable(!!caps.gcode);
        setDrawingCapable(!!caps.drawing);
      })
      .catch(() => {
        setGcodeAvailable(false);
        setDrawingCapable(false);
      });
  }, []);

  // Check for session recovery from URL
  useEffect(() => {
    const sessionParam = searchParams.get('session');
    if (sessionParam) {
      recoverSession(sessionParam);
    }
  }, [searchParams]);

  // Compile SCAD code when it changes (with syntax sanity check)
  // If the code is a multi-part assembly, parse and compile parts individually.
  useEffect(() => {
    if (scadCode && phase === 'workspace') {
      let codeToCompile = scadCode;
      const openBraces = (scadCode.match(/\{/g) || []).length;
      const closeBraces = (scadCode.match(/\}/g) || []).length;
      if (openBraces > closeBraces) {
        console.warn(`[PromptWorkspace] Code may be truncated: ${openBraces} open braces, ${closeBraces} close braces`);
        codeToCompile = scadCode + '\n// [auto-closed]\n' + '}\n'.repeat(openBraces - closeBraces);
      }

      // Check for assembly
      const parsed = parseAssembly(codeToCompile);
      if (parsed.isAssembly && parsed.parts.length >= 2) {
        setIsAssemblyMode(true);
        setIsCompilingAssembly(true);
        setAssemblyIssue(null);
        compileAssembly(parsed)
          .then((result) => {
            if (result.superseded) return;
            // Wire kinematics from // [Motion] annotations into the viewer
            useAssemblyStore.getState().setMotions(parsed.motions, parsed.paramScope);

            if (result.parts.length === 0) {
              // Nothing built. Falling back silently would show a single mangled
              // solid with no hint why the assembly controls vanished.
              setIsAssemblyMode(false);
              setAssemblyIssue(
                `None of the ${parsed.parts.length} parts in this assembly would compile. ` +
                'Showing the raw model instead — the generated code is probably wrong.'
              );
              toast.error('Assembly failed to compile — showing the raw model');
              compileScad(codeToCompile);
            } else if (result.failed.length > 0) {
              setAssemblyIssue(
                `${result.failed.length} of ${parsed.parts.length} parts failed to compile ` +
                `(${result.failed.join(', ')}). The view is incomplete.`
              );
              toast.error(`${result.failed.length} assembly part(s) failed to compile`);
            }
          })
          .catch((err) => {
            const detail = err instanceof Error ? err.message : String(err);
            console.warn('[PromptWorkspace] Assembly compilation failed:', err);
            setIsAssemblyMode(false);
            useAssemblyStore.getState().reset();
            setAssemblyIssue(`Assembly compilation failed (${detail}). Showing the raw model.`);
            toast.error('Assembly compilation failed — showing the raw model');
            compileScad(codeToCompile);
          })
          .finally(() => setIsCompilingAssembly(false));
      } else {
        setIsAssemblyMode(false);
        setAssemblyIssue(null);
        useAssemblyStore.getState().reset();
        compileScad(codeToCompile);
      }
    }
  }, [scadCode, phase]);

  // Convert STL blob to ArrayBuffer for viewer
  useEffect(() => {
    if (stlBlob) {
      stlBlob.arrayBuffer().then(setStlData).catch((err) => {
        console.error('[PromptWorkspace] Failed to read STL blob:', err);
      });
    }
  }, [stlBlob]);

  // Keep busyCount in sync with WASM compile state (blocks mode flip while compiling)
  useEffect(() => {
    if (isCompiling || isCompilingAssembly) {
      incrementBusy();
      return () => { decrementBusy(); };
    }
  }, [isCompiling, isCompilingAssembly]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatHistory]);

  // Focus prompt input on mount
  useEffect(() => {
    if (phase === 'prompt') {
      promptInputRef.current?.focus();
    }
  }, [phase]);

  // Image/PDF input needs a vision model. Prefer the server's vision default —
  // picking merely the first vision-capable entry can land on a paid model and
  // silently spend credits the user did not intend to.
  useEffect(() => {
    if (!attachedFile) return;
    const current = availableModels.find((m) => m.id === selectedModel);
    if (current && !current.supports_vision) {
      const suggested = modelsData?.default_vision
        ? availableModels.find(
            (m) => m.id === modelsData.default_vision && m.supports_vision && !m.locked,
          )
        : undefined;
      const fallback =
        suggested ?? availableModels.find((m) => m.supports_vision && !m.locked);
      if (fallback) {
        setSelectedModel(fallback.id);
        toast(`${current.name} can't read drawings — switched to ${fallback.name}`);
      }
    }
  }, [attachedFile, availableModels, selectedModel, modelsData]);

  // Handle file selection for image/PDF upload
  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAttachedFile(file);
    setPdfSheets([]);
    setPdfTotalPages(0);
    if (file.type === 'application/pdf') {
      // Render every sheet client-side — the backend sends them all to the model,
      // so the preview shows the same set.
      import('../../lib/pdfPreview')
        .then(({ renderPdfPages }) => renderPdfPages(file))
        .then(({ pages, totalPages }) => {
          setFilePreview(pages[0] ?? null);
          setPdfSheets(pages);
          setPdfTotalPages(totalPages);
        })
        .catch((err) => {
          console.warn('PDF preview failed:', err);
          setFilePreview(null);
        });
    } else if (file.type.startsWith('image/')) {
      setFilePreview(URL.createObjectURL(file));
    } else {
      setFilePreview(null);
    }
  }, []);

  const clearAttachedFile = useCallback(() => {
    setAttachedFile(null);
    if (filePreview) URL.revokeObjectURL(filePreview);
    setFilePreview(null);
    setPdfSheets([]);
    setPdfTotalPages(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [filePreview]);

  const recoverSession = async (sid: string) => {
    setPhase('recovering');
    try {
      const session = await getSession(sid);
      setSessionId(sid);
      setScadCode(session.scad_code);
      setParameters(session.parameters);
      setChatHistory(session.chat_history || []);
      // Restore the uploaded drawing as reference (served by backend; PDFs as PNG)
      if (session.has_drawing) {
        setReferenceImageUrl(getDrawingUrl(sid));
      }
      // Restore prompt/title from description (e.g. "Created from prompt: A bracket...")
      if (session.description) {
        const cleaned = session.description.replace(/^Created from prompt:\s*/i, '');
        setPrompt(cleaned);
      }
      setPhase('workspace');
    } catch {
      toast.error('Failed to recover session');
      setPhase('prompt');
    }
  };

  // === CREATION ===
  const handleCreate = async () => {
    if (!prompt.trim()) return;

    // Pre-flight credit check
    if (!(await assertCreditsAvailable())) return;

    setGeneratingWithImage(!!attachedFile);
    setPhase('generating');
    incrementBusy();

    try {
      const result = await createFromPrompt(prompt.trim(), selectedModel, attachedFile || undefined);

      setSessionId(result.session_id);
      setScadCode(result.scad_code);
      setParameters(result.parameters);
      setChatHistory(result.chat_history || []);
      setPhase('workspace');
      clearSnapshots();
      addSnapshot({
        scadCode: result.scad_code,
        parameters: result.parameters,
        trigger: 'initial',
        label: prompt.trim().slice(0, 40),
      });
      setPendingSuggestion(true);
      toast.success('AI draft ready — review and accept, or refine it');
      // Preserve reference image for comparison before clearing the file
      if (filePreview) {
        setReferenceImageUrl(filePreview);
        setFilePreview(null); // Detach from clearAttachedFile's cleanup
      } else if (attachedFile) {
        // No client-side preview (e.g. unreadable PDF) — use the backend-served drawing
        setReferenceImageUrl(getDrawingUrl(result.session_id));
      }
      setAttachedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err: any) {
      // On timeout/network error, the backend may have already saved the session.
      // Attempt to recover it before showing error.
      const isTimeout = err.message?.toLowerCase().includes('timed out')
        || err.message?.toLowerCase().includes('timeout')
        || err.message?.toLowerCase().includes('network error')
        || err.message?.includes('504');

      if (isTimeout) {
        try {
          toast.loading('Connection interrupted — checking if your model was generated...', { id: 'timeout-recovery' });
          // Small delay to let the backend finish saving if it's still in progress
          await new Promise(r => setTimeout(r, 3000));
          const recent = await getRecentSessions(1);
          if (recent.sessions?.length > 0) {
            const latest = recent.sessions[0];
            // Check if this session was created very recently (within last 5 minutes)
            const createdAt = new Date(latest.created_at).getTime();
            const now = Date.now();
            if (now - createdAt < 5 * 60 * 1000) {
              toast.dismiss('timeout-recovery');
              toast.success('Model was generated successfully! Recovering...');
              await recoverSession(latest.session_id);
              return;
            }
          }
        } catch {
          // Recovery failed, fall through to error
        }
        toast.dismiss('timeout-recovery');
        toast.error('The AI model took too long. Your model may still be processing — try refreshing the page in a moment.');
      } else {
        toast.error(err.message || 'Failed to create model');
      }
      setPhase('prompt');
    } finally {
      decrementBusy();
    }
  };

  // === REFINEMENT ===
  const submitRefinement = async (msg: string) => {
    if (!msg.trim() || !sessionId || isRefining) return;

    // Pre-flight credit check (chat_refine action, tier-aware)
    if (!(await assertCreditsAvailable('chat_refine', sessionId))) return;

    setIsRefining(true);
    incrementBusy();

    // Get selected region from viewer state (for targeted refinement)
    const viewerState = useViewerState.getState();
    const region = viewerState.selectedRegion;
    const targetRegion = region ? {
      description: region.description,
      dimensions: { x: region.dimensions.x, y: region.dimensions.y, z: region.dimensions.z },
      centroid: { x: region.centroid.x, y: region.centroid.y, z: region.centroid.z },
      faceCount: region.faceCount,
      surfaceArea: region.surfaceArea,
    } : null;

    // Prefix the user message with selection context indicator
    const displayMsg = targetRegion
      ? `[Selected: ${region!.dimensions.x.toFixed(0)}x${region!.dimensions.y.toFixed(0)}x${region!.dimensions.z.toFixed(0)}mm region] ${msg}`
      : msg;

    setChatHistory(prev => [...prev, { role: 'user', content: displayMsg }]);

    try {
      const result = await refineModel(sessionId, msg, selectedModel, targetRegion);

      setScadCode(result.scad_code);
      setParameters(result.parameters);
      setChatHistory(result.chat_history);
      setCanUndo(result.can_undo);
      createSnapshot('chat', msg.slice(0, 40), result.scad_code, result.parameters);
      // Each AI revision is a fresh suggestion to accept or keep refining.
      setPendingSuggestion(true);
    } catch (err: any) {
      // On timeout, the backend may have already saved the refined model
      const isTimeout = err.message?.toLowerCase().includes('timed out')
        || err.message?.toLowerCase().includes('timeout')
        || err.message?.toLowerCase().includes('network error')
        || err.message?.includes('504');

      if (isTimeout && sessionId) {
        try {
          toast.loading('Connection interrupted — checking for updates...', { id: 'refine-recovery' });
          await new Promise(r => setTimeout(r, 3000));
          const session = await getSession(sessionId);
          // If the code changed, the refinement succeeded on the backend
          if (session.scad_code && session.scad_code !== scadCode) {
            toast.dismiss('refine-recovery');
            toast.success('Refinement completed! Recovering result...');
            setScadCode(session.scad_code);
            setParameters(session.parameters);
            setChatHistory(session.chat_history || []);
            createSnapshot('chat', msg.slice(0, 40), session.scad_code, session.parameters);
            setIsRefining(false);
            return;
          }
        } catch {
          // Recovery failed
        }
        toast.dismiss('refine-recovery');
        toast.error('The AI model took too long — try a simpler request or try again.');
      } else {
        toast.error(err.message || 'Refinement failed');
      }
      setChatHistory(prev => [
        ...prev,
        { role: 'assistant', content: isTimeout ? 'The request timed out. The model may still be processing — try refreshing.' : `Error: ${err.message}` },
      ]);
    } finally {
      setIsRefining(false);
      decrementBusy();
    }
  };

  const handleSendMessage = async () => {
    if (!chatMessage.trim() || !sessionId || isRefining) return;
    const msg = chatMessage.trim();
    setChatMessage('');
    await submitRefinement(msg);
  };

  // One-click interference repair: the assembly viewer's clash-detection
  // banner dispatches a precise overlap report; feed it through the normal
  // refine flow so the AI fixes the flagged parts.
  useEffect(() => {
    const handler = (e: Event) => {
      const report = (e as CustomEvent).detail?.report;
      if (typeof report === 'string' && report && !isRefining) {
        toast.loading('Asking AI to fix the interference...', { id: 'fix-interference', duration: 3000 });
        submitRefinement(report);
      }
    };
    window.addEventListener('assembly:fix-interference', handler);
    return () => window.removeEventListener('assembly:fix-interference', handler);
  });

  // Helper: extract error line from OpenSCAD error messages
  const extractErrorLine = (err: Error) => {
    const match = err.message?.match(/line\s+(\d+)/i);
    return match ? parseInt(match[1], 10) : undefined;
  };

  // Helper: create a snapshot
  const createSnapshot = useCallback((trigger: ModelSnapshot['trigger'], label: string, code: string, params: any[]) => {
    addSnapshot({
      scadCode: code,
      parameters: params,
      stlArrayBuffer: stlData || undefined,
      trigger,
      label,
    });
  }, [addSnapshot, stlData]);

  // Handle version restore
  const handleVersionRestore = useCallback((index: number) => {
    const snapshot = snapshots[index];
    if (!snapshot) return;
    restoreSnapshotStore(index);
    setScadCode(snapshot.scadCode);
    setParameters(snapshot.parameters);
    if (snapshot.stlArrayBuffer) {
      setStlData(snapshot.stlArrayBuffer);
    }
  }, [snapshots, restoreSnapshotStore]);

  // Accept the current AI suggestion as the working model.
  const handleAcceptSuggestion = useCallback(() => {
    setPendingSuggestion(false);
    toast.success('Model accepted — make manual tweaks anytime');
    if (sessionId) acceptModel(sessionId, selectedModel).catch(() => {});
  }, [sessionId, selectedModel]);

  // Submit a refinement from the tooltip's inline input.
  const handleTooltipRefine = async () => {
    const msg = refineInputValue.trim();
    if (!msg || isRefining) return;
    setRefineInputOpen(false);
    setRefineInputValue('');
    setPendingSuggestion(false);
    await submitRefinement(msg);
  };

  // === PARAMETERS ===
  // Pre-edit state for revert support
  const [preEditScadCode, setPreEditScadCode] = useState<string | null>(null);
  const [preEditParameters, setPreEditParameters] = useState<HybridParameter[] | null>(null);
  const [isParamPreviewing, setIsParamPreviewing] = useState(false);

  const handleParamChange = useCallback((_name: string, _value: number | boolean) => {
    // Local update handled by ParameterSliders
  }, []);

  // Live preview — called on debounced slider changes
  const handleParamPreview = useCallback(async (allValues: Record<string, number | boolean>) => {
    if (!sessionId) return;
    // Save pre-edit state on first preview
    if (preEditScadCode === null) {
      setPreEditScadCode(scadCode);
      setPreEditParameters(parameters);
    }
    setIsParamPreviewing(true);
    try {
      const result = await applyParameters(sessionId, allValues);
      setScadCode(result.scad_code);
      // Don't update parameters state (keeps committed values for diff tracking)
      // Don't create snapshot — this is just a preview
    } catch (err: any) {
      toast.error('Preview failed');
    } finally {
      setIsParamPreviewing(false);
    }
  }, [sessionId, scadCode, parameters, preEditScadCode]);

  // Commit — persist changes and create snapshot
  const handleParamCommit = useCallback(async (params: Record<string, number | boolean>) => {
    if (!sessionId) return;
    try {
      const result = await applyParameters(sessionId, params);
      setScadCode(result.scad_code);
      setParameters(result.parameters);
      createSnapshot('parameter', 'Parameter update', result.scad_code, result.parameters);
      // Clear pre-edit state
      setPreEditScadCode(null);
      setPreEditParameters(null);
    } catch (err: any) {
      toast.error('Parameter update failed');
    }
  }, [sessionId, createSnapshot]);

  // Revert — restore model to pre-edit state
  const handleParamRevert = useCallback(() => {
    if (preEditScadCode !== null && preEditParameters !== null && sessionId) {
      setScadCode(preEditScadCode);
      setParameters(preEditParameters);
      // Re-apply original values to backend
      const origValues: Record<string, number | boolean> = {};
      preEditParameters.forEach(p => { origValues[p.name] = p.value; });
      applyParameters(sessionId, origValues).catch(() => {});
    }
    setPreEditScadCode(null);
    setPreEditParameters(null);
  }, [preEditScadCode, preEditParameters, sessionId]);

  const handleParamReset = useCallback(() => {
    const defaults: Record<string, number | boolean> = {};
    parameters.forEach(p => { defaults[p.name] = p.defaultValue; });
    handleParamCommit(defaults);
  }, [parameters, handleParamCommit]);

  // === UNDO ===
  const handleUndo = async () => {
    if (!sessionId) return;
    try {
      const result = await undoChange(sessionId);
      setScadCode(result.scad_code);
      setParameters(result.parameters);
      setCanUndo(result.can_undo);
      createSnapshot('undo', 'Undo', result.scad_code, result.parameters);
      toast.success('Change undone');
    } catch (err: any) {
      toast.error('Undo failed');
    }
  };

  // === EXPORT ===
  const handleExportSTEP = async () => {
    if (!sessionId && !scadCode) return;
    setIsExporting(true);
    try {
      const result = await exportStepWithFallback(sessionId, scadCode, stlBlob);
      if (result.step_url) {
        const stepFullUrl = result.step_url.startsWith('http')
          ? result.step_url
          : `${API_BASE}${result.step_url}`;
        const a = document.createElement('a');
        a.href = stepFullUrl;
        a.download = 'model.step';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        toast.success('STEP file downloading');
      }
    } catch (err: any) {
      toast.error(err.message || 'Export failed');
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadSCAD = () => {
    if (!sessionId) return;
    window.open(getScadUrl(sessionId), '_blank');
  };

  // P3.3 — Generate 2D drawing from current STL blob (free, no credit guard)
  const handleGenerateDrawing = async (opts?: DrawingOptions) => {
    if (!stlBlob) return;
    const filename = `${prompt || 'model'}.stl`;
    const options = opts ?? drawingOptions;
    setDrawingBlob(stlBlob);
    setDrawingFilename(filename);
    setShowDrawingOptions(false);
    setIsGeneratingDrawing(true);
    try {
      const drawing = await generateDrawing(stlBlob, filename, {
        ...options,
        part_name: prompt || undefined,
        session_id: sessionId || undefined,
      });
      setCurrentDrawing(drawing);
    } catch (err: any) {
      toast.error(err.message || 'Failed to generate drawing');
    } finally {
      setIsGeneratingDrawing(false);
    }
  };

  // P3.3 — DXF re-post using the retained blob + options
  const handleDownloadDrawingDxf = async () => {
    if (!drawingBlob) return;
    try {
      const blob = await downloadDrawingDxf(drawingBlob, drawingFilename, drawingOptions);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${prompt || 'model'}.dxf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      toast.error(err.message || 'DXF export failed');
    }
  };

  const handleExportMesh = async (format: '3mf' | 'dxf' | 'gcode') => {
    if (!stlBlob || stlBlob.size <= 84) {
      toast.error('Model not ready yet — wait for the preview to finish.');
      return;
    }
    setIsExporting(true);
    if (format === 'gcode') toast.loading('Slicing model…', { id: 'gcode-slice' });
    try {
      const blob = await exportMeshFromStl(sessionId || 'model', stlBlob, format);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `model.${format}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`${format.toUpperCase()} file downloading`);
    } catch (err: any) {
      toast.error(err.message || `${format.toUpperCase()} export failed`);
    } finally {
      toast.dismiss('gcode-slice');
      setIsExporting(false);
    }
  };

  // === GENERATING PHASE (Cinematic Loader) ===
  // === RECOVERING PHASE (loading session from API) ===
  if (phase === 'recovering') {
    return (
      <div className="min-h-screen bg-[var(--bg-root)] flex flex-col grain-overlay">
        <div className="fixed inset-0 dot-grid pointer-events-none" />
        <header className="relative z-10 flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)]">
          <button
            onClick={() => navigate('/dashboard')}
            className="flex items-center gap-2 text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="text-sm">Dashboard</span>
          </button>
          <div className="flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-[var(--accent)]" />
            <span className="text-sm font-medium text-[var(--text-secondary)]" style={{ fontFamily: 'var(--font-heading)' }}>
              Loading Session
            </span>
          </div>
          <div className="w-20" />
        </header>
        <div className="flex-1 flex items-center justify-center">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center"
          >
            <Loader2 className="w-10 h-10 text-[var(--accent)] animate-spin mx-auto mb-4" />
            <p className="text-sm text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-heading)' }}>
              Recovering session...
            </p>
          </motion.div>
        </div>
      </div>
    );
  }

  if (phase === 'generating') {
    return (
      <div className="min-h-screen bg-[var(--bg-root)] flex flex-col grain-overlay">
        <div className="fixed inset-0 dot-grid pointer-events-none" />
        <header className="relative z-10 flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)]">
          <button
            onClick={() => navigate('/dashboard')}
            className="flex items-center gap-2 text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="text-sm">Dashboard</span>
          </button>
          <div className="flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-[var(--accent)]" />
            <span className="text-sm font-medium text-[var(--text-secondary)]" style={{ fontFamily: 'var(--font-heading)' }}>
              Create from Prompt
            </span>
          </div>
          <div className="w-20" />
        </header>
        <div className="flex-1 flex items-center justify-center px-6 py-12 relative">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full"
          >
            <GenerationLoader variant={generatingWithImage ? 'hybrid' : 'prompt-to-3d'} />
          </motion.div>
        </div>
      </div>
    );
  }

  // === PROMPT PHASE ===
  if (phase === 'prompt') {
    return (
      <div className="min-h-screen bg-[var(--bg-root)] flex flex-col grain-overlay">
        {/* Dot grid */}
        <div className="fixed inset-0 dot-grid pointer-events-none" />

        {/* Ambient glow */}
        <div
          className="fixed top-[20%] left-[50%] -translate-x-1/2 w-[600px] h-[400px] rounded-full pointer-events-none"
          style={{
            background: 'radial-gradient(ellipse, var(--accent-subtle) 0%, transparent 70%)',
          }}
        />

        {/* Top bar */}
        <header className="relative z-10 flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)]">
          <button
            onClick={() => navigate('/dashboard')}
            className="flex items-center gap-2 text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="text-sm">Dashboard</span>
          </button>
          <div className="flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-[var(--accent)]" />
            <span className="text-sm font-medium text-[var(--text-secondary)]" style={{ fontFamily: 'var(--font-heading)' }}>
              Create from Prompt
            </span>
          </div>
          <div className="flex items-center justify-end w-20">
            <FlipToggle />
          </div>
        </header>

        {/* Main content */}
        <div className="flex-1 flex flex-col items-center justify-center px-6 py-12 relative">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-2xl"
          >
            {/* Title */}
            <div className="text-center mb-12">
              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.1, type: 'spring', stiffness: 200 }}
                className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-[var(--accent-muted)] mb-6"
              >
                <Sparkles className="w-8 h-8 text-[var(--accent)]" />
              </motion.div>
              <h1
                className="text-3xl font-bold text-[var(--text-primary)] mb-3 tracking-tight"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                Describe your 3D model
              </h1>
              <p className="text-[var(--text-muted)] text-base max-w-md mx-auto leading-relaxed">
                Tell us what you want to build. Be specific about dimensions, features, and geometry.
              </p>
            </div>

            {/* Prompt input */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="relative"
            >
              <div className="relative rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/80 backdrop-blur-sm overflow-hidden focus-within:border-[var(--border-focus)] focus-within:ring-1 focus-within:ring-[var(--accent)]/20 transition-all">
                <textarea
                  ref={promptInputRef}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleCreate();
                    }
                  }}
                  placeholder="e.g., A rectangular mounting bracket 100x50x5mm with 4 corner holes..."
                  disabled={false}
                  rows={4}
                  className="w-full px-6 py-5 bg-transparent text-[var(--text-primary)] placeholder-[var(--text-subtle)] text-base resize-none focus:outline-none disabled:opacity-50"
                />
                {/* Hidden file input */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.pdf"
                  onChange={handleFileSelect}
                  className="hidden"
                />
                <div className="flex items-center justify-between px-5 py-3.5 border-t border-[var(--border-subtle)]">
                  <div className="flex items-center gap-3">
                    <select
                      value={selectedModel}
                      aria-label="AI model"
                      onChange={(e) => {
                        const chosen = availableModels.find((m) => m.id === e.target.value);
                        if (chosen?.locked) {
                          navigate('/pricing');
                          return; // keep current selection
                        }
                        setSelectedModel(e.target.value);
                      }}
                      disabled={false}
                      className="px-3 py-2 text-xs bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-secondary)] focus:outline-none focus:border-[var(--border-focus)] disabled:opacity-40 cursor-pointer"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      {availableModels.map((m) => (
                        <option
                          key={m.id}
                          value={m.id}
                          disabled={!!attachedFile && !m.supports_vision}
                          style={m.locked ? { color: 'var(--text-subtle)' } : undefined}
                        >
                          {modelOptionLabel(m, { attachedFile: !!attachedFile })}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={false}
                      className="flex items-center gap-1.5 px-3 py-2 text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-lg transition-colors disabled:opacity-40"
                      title="Attach image or PDF"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      {attachedFile ? '1 file' : 'Image'}
                    </button>
                    <p className="text-xs text-[var(--text-subtle)] hidden sm:block" style={{ fontFamily: 'var(--font-mono)' }}>
                      Enter to create
                    </p>
                  </div>
                  <button
                    onClick={handleCreate}
                    disabled={!prompt.trim()}
                    className="flex items-center gap-2 px-5 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-lg shadow-[var(--accent-glow)]/50"
                    style={{ fontFamily: 'var(--font-heading)' }}
                  >
                    <Sparkles className="w-4 h-4" />
                    Create Model
                  </button>
                </div>
              </div>

              {/* Attached file preview */}
              {attachedFile && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mt-3 px-5 py-3.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl"
                >
                  <div className="flex items-center gap-3">
                    {filePreview ? (
                      <img src={filePreview} alt="Preview" className="w-12 h-12 object-cover rounded-lg border border-[var(--border-subtle)]" />
                    ) : (
                      <div className="w-12 h-12 bg-[var(--bg-elevated)] rounded-lg flex items-center justify-center border border-[var(--border-subtle)]">
                        <span className="text-xs text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>PDF</span>
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-[var(--text-secondary)] truncate">{attachedFile.name}</p>
                      <p className="text-xs text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                        {(attachedFile.size / 1024).toFixed(0)} KB
                        {pdfTotalPages > 1 && ` · ${pdfSheets.length} of ${pdfTotalPages} sheets`}
                      </p>
                    </div>
                    <button
                      onClick={clearAttachedFile}
                      className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.03] rounded-lg transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Sheet strip — a drawing set's later sheets carry features the
                      first sheet does not, so show that they are all included. */}
                  {pdfSheets.length > 1 && (
                    <div className="mt-3 pt-3 border-t border-[var(--border-subtle)]">
                      <div className="flex gap-2 overflow-x-auto pb-1">
                        {pdfSheets.map((sheet, i) => (
                          <div key={i} className="shrink-0 text-center">
                            <img
                              src={sheet}
                              alt={`Sheet ${i + 1}`}
                              className="w-20 h-14 object-contain rounded border border-[var(--border-subtle)] bg-white"
                            />
                            <span
                              className="block mt-1 text-[10px] text-[var(--text-muted)]"
                              style={{ fontFamily: 'var(--font-mono)' }}
                            >
                              SHEET {i + 1}
                            </span>
                          </div>
                        ))}
                      </div>
                      {pdfTotalPages > pdfSheets.length && (
                        <p className="mt-2 text-xs text-[var(--text-muted)]">
                          Only the first {pdfSheets.length} sheets are used.
                        </p>
                      )}
                    </div>
                  )}
                </motion.div>
              )}
            </motion.div>

            {/* Example prompts */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.4 }}
              className="mt-10"
            >
              <p
                className="text-xs text-[var(--text-subtle)] uppercase tracking-wider mb-4 text-center font-semibold"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                Try an example
              </p>
              <div className="flex flex-wrap gap-2 justify-center">
                {EXAMPLE_PROMPTS.forge.map((example, i) => (
                  <motion.button
                    key={i}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.5 + i * 0.05 }}
                    onClick={() => setPrompt(example)}
                    disabled={false}
                    className="px-3.5 py-2 text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-default)] rounded-xl transition-all disabled:opacity-40"
                  >
                    {example.length > 50 ? example.slice(0, 50) + '...' : example}
                  </motion.button>
                ))}
              </div>
            </motion.div>
          </motion.div>
        </div>
      </div>
    );
  }

  // === WORKSPACE PHASE ===
  return (
    <div className="h-screen flex flex-col bg-[var(--bg-root)] overflow-hidden">
      {/* Top Bar */}
      <header className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--border-subtle)] glass z-20">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/dashboard')}
            className="p-2 text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.03] rounded-lg transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <Logo size={16} className="text-[var(--accent)]" />
          <div className="hidden md:block h-5 w-px bg-[var(--border-subtle)]" />
          <div className="hidden md:flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-[var(--accent)]" />
            {isEditingTitle ? (
              <input
                autoFocus
                value={editTitleValue}
                onChange={(e) => setEditTitleValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const trimmed = editTitleValue.trim();
                    if (trimmed && sessionId) {
                      updateSessionDescription(sessionId, trimmed).then(() => setPrompt(trimmed)).catch(() => {});
                    }
                    setIsEditingTitle(false);
                  } else if (e.key === 'Escape') {
                    setIsEditingTitle(false);
                  }
                }}
                onBlur={() => {
                  const trimmed = editTitleValue.trim();
                  if (trimmed && sessionId) {
                    updateSessionDescription(sessionId, trimmed).then(() => setPrompt(trimmed)).catch(() => {});
                  }
                  setIsEditingTitle(false);
                }}
                className="text-sm font-medium text-[var(--text-primary)] bg-[var(--bg-elevated)] border border-[var(--accent)]/40 rounded-md px-2 py-0.5 max-w-[300px] outline-none focus:border-[var(--accent)] transition-colors"
                style={{ fontFamily: 'var(--font-heading)' }}
              />
            ) : (
              <span
                className={`text-sm font-medium text-[var(--text-secondary)] max-w-[300px] truncate ${sessionId ? 'cursor-pointer hover:text-[var(--accent)] transition-colors' : ''}`}
                style={{ fontFamily: 'var(--font-heading)' }}
                onClick={() => {
                  if (sessionId) {
                    setEditTitleValue(prompt || '');
                    setIsEditingTitle(true);
                  }
                }}
                title={sessionId ? 'Click to rename' : undefined}
              >
                {prompt || 'Untitled Model'}
              </span>
            )}
            {sessionId && !isEditingTitle && (
              <button
                onClick={() => {
                  setEditTitleValue(prompt || '');
                  setIsEditingTitle(true);
                }}
                className="p-1.5 pointer-coarse:p-3 -my-1 text-[var(--text-subtle)] hover:text-[var(--accent)] rounded transition-colors"
                title="Rename"
                aria-label="Rename model"
              >
                <Edit3 className="w-3 h-3" />
              </button>
            )}
          </div>
          {/* Tour button — always visible on mobile too */}
          <WalkthroughTrigger onClick={walkthrough.open} />
          {(isCompiling || isCompilingAssembly) && (
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-[var(--accent-subtle)] border border-[var(--accent)]/20 rounded-lg">
              <Loader2 className="w-3 h-3 text-[var(--accent)] animate-spin" />
              <span className="text-xs text-[var(--accent)]" style={{ fontFamily: 'var(--font-mono)' }}>
                {isCompilingAssembly ? 'Compiling assembly...' : 'Compiling...'}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2" data-tour="export">
          {canUndo && (
            <button
              aria-label="Undo last change"
              onClick={handleUndo}
              className="flex items-center justify-center gap-1.5 px-2 md:px-3 py-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-lg transition-colors"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Undo</span>
            </button>
          )}

          <button
              aria-label="Export STEP file"
            onClick={handleExportSTEP}
            disabled={isExporting || !scadCode}
            className="flex items-center justify-center gap-1.5 px-2 md:px-3 py-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-lg transition-colors disabled:opacity-40"
          >
            {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            <span className="hidden md:inline">STEP</span>
          </button>

          {stlBlob && (
            <a
              aria-label="Download STL file"
              href={URL.createObjectURL(stlBlob)}
              download="model.stl"
              className="flex items-center justify-center gap-1.5 px-2 md:px-3 py-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-lg transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden md:inline">STL</span>
            </a>
          )}

          {stlBlob && (
            <button
              aria-label="Export 3MF file"
              onClick={() => handleExportMesh('3mf')}
              disabled={isExporting}
              title="Export 3MF (modern 3D-print format)"
              className="flex items-center justify-center gap-1.5 px-2 md:px-3 py-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-lg transition-colors disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden md:inline">3MF</span>
            </button>
          )}

          {stlBlob && (
            <button
              aria-label="Export flat outline DXF"
              onClick={() => handleExportMesh('dxf')}
              disabled={isExporting}
              title="Flat outline (DXF) — 2D top-view silhouette for laser cutting or CNC"
              className="flex items-center justify-center gap-1.5 px-2 md:px-3 py-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-lg transition-colors disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Flat outline (DXF)</span>
            </button>
          )}

          {/* P3.3/P3.4 — 2D Drawing button with options popover */}
          {stlBlob && drawingCapable && (
            <div className="relative flex items-stretch">
              <button
              aria-label="Generate 2D drawing"
                onClick={() => handleGenerateDrawing()}
                disabled={isGeneratingDrawing || isExporting}
                title="Generate dimensioned 2D engineering drawing (free)"
                className="flex items-center justify-center gap-1.5 px-2 md:px-3 py-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-l-lg transition-colors disabled:opacity-40"
              >
                {isGeneratingDrawing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileImage className="w-3.5 h-3.5" />
                )}
                <span className="hidden md:inline">2D Drawing</span>
              </button>
              <button
                onClick={() => setShowDrawingOptions((v) => !v)}
                title="Drawing options"
                aria-label="Drawing options"
                className="flex items-center justify-center px-1.5 py-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-l-0 border-[var(--border-subtle)] rounded-r-lg transition-colors"
              >
                <ChevronDown className="w-3 h-3" />
              </button>
              {showDrawingOptions && (
                <div className="absolute top-full right-0 mt-1 z-50 w-64 p-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-xl shadow-black/20 space-y-3">
                  <p className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>
                    Drawing options
                  </p>
                  {/* Views */}
                  <div>
                    <p className="text-xs text-[var(--text-secondary)] mb-1.5">Views</p>
                    <div className="grid grid-cols-2 gap-1">
                      {(['front', 'top', 'right', 'iso', 'bottom', 'left', 'back'] as const).map((v) => (
                        <label key={v} className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={(drawingOptions.views ?? ['front', 'top', 'right', 'iso']).includes(v)}
                            onChange={(e) => {
                              const cur = drawingOptions.views ?? ['front', 'top', 'right', 'iso'];
                              setDrawingOptions((o) => ({
                                ...o,
                                views: e.target.checked ? [...cur, v] : cur.filter((x) => x !== v),
                              }));
                            }}
                            className="accent-[var(--accent)] w-3 h-3"
                          />
                          <span className="text-xs text-[var(--text-secondary)] capitalize">{v}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  {/* Sheet */}
                  <div>
                    <p className="text-xs text-[var(--text-secondary)] mb-1.5">Sheet</p>
                    <div className="flex gap-2">
                      {(['A4', 'A3'] as const).map((s) => (
                        <button
                          key={s}
                          onClick={() => setDrawingOptions((o) => ({ ...o, sheet: s }))}
                          className={`flex-1 py-1 text-xs rounded-lg border transition-colors ${drawingOptions.sheet === s ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent-subtle)]' : 'border-[var(--border-subtle)] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]'}`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                  {/* Toggles */}
                  <div className="space-y-1.5">
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-xs text-[var(--text-secondary)]">Hidden lines</span>
                      <input
                        type="checkbox"
                        checked={drawingOptions.include_hidden ?? true}
                        onChange={(e) => setDrawingOptions((o) => ({ ...o, include_hidden: e.target.checked }))}
                        className="accent-[var(--accent)] w-3 h-3"
                      />
                    </label>
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-xs text-[var(--text-secondary)]">Dimensions</span>
                      <input
                        type="checkbox"
                        checked={drawingOptions.include_dimensions ?? true}
                        onChange={(e) => setDrawingOptions((o) => ({ ...o, include_dimensions: e.target.checked }))}
                        className="accent-[var(--accent)] w-3 h-3"
                      />
                    </label>
                  </div>
                  <button
                    onClick={() => handleGenerateDrawing(drawingOptions)}
                    className="w-full py-1.5 text-xs font-medium text-[var(--bg-root)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-lg transition-colors"
                  >
                    Regenerate
                  </button>
                </div>
              )}
            </div>
          )}

          {stlBlob && gcodeAvailable && (
            <button
              aria-label="Export G-code"
              onClick={() => handleExportMesh('gcode')}
              disabled={isExporting}
              title="Export G-code (sliced for 3D printing, generic FDM profile)"
              className="flex items-center justify-center gap-1.5 px-2 md:px-3 py-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-lg transition-colors disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden md:inline">G-code</span>
            </button>
          )}

          <button
              aria-label="Download OpenSCAD source"
            onClick={handleDownloadSCAD}
            disabled={!sessionId}
            className="flex items-center justify-center gap-1.5 px-2 md:px-3 py-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-lg transition-colors disabled:opacity-40"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span className="hidden md:inline">SCAD</span>
          </button>

          <button
              aria-label="New model"
            onClick={() => {
              setPhase('prompt');
              setPrompt('');
              setSessionId(null);
              setScadCode('');
              setParameters([]);
              setChatHistory([]);
              setStlData(null);
              setCurrentGeometry(null);
              setIsAssemblyMode(false);
              clearSnapshots();
              if (referenceImageUrl) {
                URL.revokeObjectURL(referenceImageUrl);
                setReferenceImageUrl(null);
              }
            }}
            className="flex items-center justify-center gap-1.5 px-2 md:px-3 py-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-xs font-medium text-[var(--bg-root)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-lg transition-all shadow-sm shadow-[var(--accent-glow)]/30"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden md:inline">New</span>
          </button>

          <button
            onClick={() => setSidePanelOpen(!sidePanelOpen)}
            className="hidden md:block p-2 text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.03] rounded-lg transition-colors"
          >
            {sidePanelOpen ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main workspace */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* 3D Viewer — takes full space */}
        <div className="flex-1 relative bg-[var(--bg-surface)]" data-tour="viewer">
          {/* P3.3 — Drawing generation loader (takes priority over all 3D views) */}
          {isGeneratingDrawing ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center overflow-auto">
              <GenerationLoader variant="3d-to-2d" />
            </div>
          ) : currentDrawing ? (
            /* P3.3 — DrawingViewer branch */
            <DrawingViewer
              drawing={currentDrawing}
              onClose={() => setCurrentDrawing(null)}
              onDownloadDxf={handleDownloadDrawingDxf}
            />
          ) : isAssemblyMode ? (
            /* Assembly mode: multi-part viewer with animation controls */
            isCompilingAssembly ? (
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="text-center">
                  <Loader2 className="w-10 h-10 text-[var(--accent)] animate-spin mx-auto mb-4" />
                  <p className="text-[var(--text-muted)] text-sm">Compiling assembly parts...</p>
                </div>
              </div>
            ) : (
              <AssemblyViewer />
            )
          ) : stlData ? (
            <STLViewer
              stlData={stlData}
              onGeometryLoaded={setCurrentGeometry}
              parameters={parameters}
              onInspectPreview={handleParamPreview}
              onInspectCommit={handleParamCommit}
              onInspectRevert={handleParamRevert}
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="text-center">
                {isCompiling ? (
                  <>
                    <Loader2 className="w-10 h-10 text-[var(--accent)] animate-spin mx-auto mb-4" />
                    <p className="text-[var(--text-muted)] text-sm">Compiling OpenSCAD...</p>
                  </>
                ) : compileError ? (
                  <>
                    <div className="w-12 h-12 rounded-xl bg-[var(--error)]/10 flex items-center justify-center mx-auto mb-4">
                      <Code2 className="w-5 h-5 text-[var(--error)]" />
                    </div>
                    <p className="text-[var(--error)] text-sm font-medium mb-2" style={{ fontFamily: 'var(--font-heading)' }}>
                      Compilation Error
                    </p>
                    <p className="text-[var(--text-subtle)] text-xs max-w-sm">
                      {compileError.message?.slice(0, 120)}
                    </p>
                    <p className="text-[var(--text-subtle)] text-xs mt-2">
                      Try: "Fix the OpenSCAD error"
                    </p>
                  </>
                ) : (
                  <>
                    <Box className="w-10 h-10 text-[var(--text-subtle)] mx-auto mb-4" />
                    <p className="text-[var(--text-muted)] text-sm">Waiting for model...</p>
                  </>
                )}
              </div>
            </div>
          )}
          {/* Floating Edit Tools (left side) */}
          {/* Assembly problems are surfaced here: a dropped or partial assembly
              otherwise just looks like a mangled canvas with no explanation. */}
          {assemblyIssue && !currentDrawing && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 max-w-[90%] flex items-start gap-2 px-3 py-2 rounded-xl border border-amber-500/30 bg-[var(--bg-surface)]/95 backdrop-blur-sm shadow-lg">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{assemblyIssue}</p>
              <button
                onClick={() => setAssemblyIssue(null)}
                aria-label="Dismiss"
                className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text-secondary)] shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {stlData && !isAssemblyMode && !currentDrawing && !isGeneratingDrawing && (
            <FloatingEditPanel
              stlBlob={stlBlob}
              onModelUpdated={(url) => {
                // When model is edited via CAD operations, update the STL viewer
                fetch(url).then(r => r.arrayBuffer()).then(setStlData).catch(() => {});
              }}
            />
          )}

          {/* AI Suggestion banner — proposal to accept or keep refining */}
          <AnimatePresence>
            {pendingSuggestion && (stlData || isAssemblyMode) && (
              <motion.div
                initial={{ opacity: 0, y: -12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                className="absolute top-4 left-1/2 -translate-x-1/2 z-30 w-[min(92%,560px)]"
              >
                <div className="glass-strong rounded-2xl border border-[var(--accent)]/30 px-4 py-3 flex flex-col gap-2 shadow-lg shadow-[var(--accent-glow)]">
                  {/* Header row */}
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-[var(--accent-muted)] flex items-center justify-center shrink-0">
                      <Sparkles className="w-4 h-4 text-[var(--accent)]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div
                        className="text-sm font-semibold text-[var(--text-primary)]"
                        style={{ fontFamily: 'var(--font-heading)' }}
                      >
                        AI draft ready
                      </div>
                      <div className="text-xs text-[var(--text-muted)] truncate">
                        {refineInputOpen
                          ? 'Describe what should change'
                          : 'Accept it, describe changes to refine, or tweak parameters directly.'}
                      </div>
                    </div>
                    {!refineInputOpen && (
                      <>
                        <button
                          onClick={handleAcceptSuggestion}
                          className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[var(--bg-root)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-lg transition-all duration-200 hover:shadow-lg hover:shadow-[var(--accent-glow)] shrink-0"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Accept
                        </button>
                        <button
                          onClick={() => { setRefineInputOpen(true); setRefineInputValue(''); }}
                          title="Refine with a prompt"
                          className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[var(--text-secondary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-lg transition-colors shrink-0"
                        >
                          <Wand2 className="w-3.5 h-3.5" />
                          Refine
                        </button>
                      </>
                    )}
                  </div>
                  {/* Refine input row */}
                  {refineInputOpen && (
                    <div className="flex items-center gap-2">
                      <input
                        autoFocus
                        type="text"
                        value={refineInputValue}
                        onChange={(e) => setRefineInputValue(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') handleTooltipRefine(); }}
                        placeholder="What should change? e.g. make the holes 6mm"
                        className="flex-1 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-focus)]"
                      />
                      <button
                        onClick={handleTooltipRefine}
                        disabled={!refineInputValue.trim() || isRefining}
                        className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[var(--bg-root)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-lg transition-all duration-200 hover:shadow-lg hover:shadow-[var(--accent-glow)] shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Send
                      </button>
                      <button
                        onClick={() => setRefineInputOpen(false)}
                        title="Cancel"
                        className="text-[var(--text-subtle)] hover:text-[var(--text-secondary)] transition-colors shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Version Timeline */}
          {snapshots.length > 1 && (
            <VersionTimeline
              snapshots={snapshots}
              currentIndex={currentSnapshotIndex}
              onRestore={handleVersionRestore}
            />
          )}
        </div>

        {/* Desktop side panel — unchanged */}
        <AnimatePresence>
          {sidePanelOpen && !isMobile && (
            <motion.div
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 380, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ duration: 0.2, ease: 'easeInOut' }}
              className="border-l border-[var(--border-subtle)] bg-[var(--bg-root)] flex flex-col overflow-hidden"
            >
              {/* Panel tabs */}
              <div className="flex border-b border-[var(--border-subtle)]">
                {[
                  { id: 'chat' as SidePanel, label: 'Chat', icon: MessageSquare, tour: 'chat-tab' },
                  { id: 'params' as SidePanel, label: 'Params', icon: Sliders, tour: 'params-tab' },
                  { id: 'code' as SidePanel, label: 'Code', icon: Code2, tour: 'code-tab' },
                  { id: 'analysis' as SidePanel, label: 'Analysis', icon: BarChart3, tour: undefined },
                  { id: 'history' as SidePanel, label: 'History', icon: History, tour: undefined },
                  ...(referenceImageUrl ? [{ id: 'reference' as SidePanel, label: 'Ref', icon: Image, tour: undefined }] : []),
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setSidePanel(tab.id)}
                    data-tour={tab.tour}
                    className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-3 text-xs font-medium transition-all ${
                      sidePanel === tab.id
                        ? 'text-[var(--accent)] border-b-2 border-[var(--accent)] bg-[var(--accent-subtle)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                    }`}
                    style={{ fontFamily: 'var(--font-heading)' }}
                  >
                    <tab.icon className="w-3.5 h-3.5" />
                    {tab.label}
                    {tab.id === 'history' && snapshots.length > 0 && (
                      <span
                        className="text-[10px] px-1.5 py-0.5 rounded-md bg-[var(--bg-elevated)] text-[var(--text-muted)]"
                        style={{ fontFamily: 'var(--font-mono)' }}
                      >
                        {snapshots.length}
                      </span>
                    )}
                    {tab.id === 'params' && parameters.length > 0 && (
                      <span
                        className="text-[10px] px-1.5 py-0.5 rounded-md bg-[var(--bg-elevated)] text-[var(--text-muted)]"
                        style={{ fontFamily: 'var(--font-mono)' }}
                      >
                        {parameters.length}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {/* Panel content */}
              <div className="flex-1 overflow-hidden flex flex-col min-h-0">
                {/* Chat Panel */}
                {sidePanel === 'chat' && (
                  <div className="flex-1 flex flex-col min-h-0">
                    {/* Messages */}
                    <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-0">
                      {chatHistory.length === 0 ? (
                        <div className="text-center py-14">
                          <Bot className="w-8 h-8 mx-auto mb-3 text-[var(--text-subtle)]" />
                          <p className="text-sm text-[var(--text-muted)] mb-5">
                            Describe changes to refine your model
                          </p>
                          <div className="flex flex-wrap gap-2 justify-center">
                            {REFINEMENT_CHIPS.map((s) => (
                              <button
                                key={s}
                                onClick={() => setChatMessage(s)}
                                className="px-3 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-full transition-colors"
                              >
                                {s}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        chatHistory.map((msg, i) => (
                          <div
                            key={i}
                            className={`flex gap-2.5 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}
                          >
                            <div
                              className={`flex-shrink-0 w-7 h-7 rounded-lg flex items-center justify-center ${
                                msg.role === 'user' ? 'bg-[var(--accent-muted)]' : 'bg-[var(--bg-elevated)]'
                              }`}
                            >
                              {msg.role === 'user' ? (
                                <User className="w-3.5 h-3.5 text-[var(--accent)]" />
                              ) : (
                                <Bot className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                              )}
                            </div>
                            <div
                              className={`max-w-[85%] px-4 py-2.5 rounded-xl text-sm leading-relaxed ${
                                msg.role === 'user'
                                  ? 'bg-[var(--accent-muted)] text-[var(--text-primary)] border border-[var(--accent)]/15'
                                  : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-subtle)]'
                              }`}
                            >
                              {msg.role === 'assistant' && msg.content.includes('module ') ? (
                                <span className="text-xs text-[var(--success)]">Model updated successfully</span>
                              ) : (
                                msg.content
                              )}
                            </div>
                          </div>
                        ))
                      )}
                      {isRefining && (
                        <div className="flex gap-2.5">
                          <div className="w-7 h-7 rounded-lg bg-[var(--bg-elevated)] flex items-center justify-center">
                            <Bot className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                          </div>
                          <div className="px-4 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                            <div className="flex gap-1">
                              <div className="w-1.5 h-1.5 bg-[var(--accent)] rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                              <div className="w-1.5 h-1.5 bg-[var(--accent)] rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                              <div className="w-1.5 h-1.5 bg-[var(--accent)] rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                            </div>
                          </div>
                        </div>
                      )}
                      <div ref={chatEndRef} />
                    </div>

                    {/* Compile error hint */}
                    {compileError && (
                      <div className="flex-shrink-0 mx-4 mb-2 px-4 py-3 rounded-xl bg-[var(--error)]/10 border border-[var(--error)]/20">
                        <p className="text-xs text-[var(--error)] font-medium">Compilation error detected</p>
                        <button
                          onClick={() => setChatMessage('Fix the OpenSCAD compilation error')}
                          className="text-xs text-[var(--error)]/80 hover:text-[var(--error)] underline mt-1"
                        >
                          Ask AI to fix it
                        </button>
                      </div>
                    )}

                    {/* Selection context indicator */}
                    <SelectionContextBanner />

                    {/* Chat input */}
                    <div className="flex-shrink-0 p-4 border-t border-[var(--border-subtle)]">
                      <div className="flex gap-2">
                        <textarea
                          ref={chatInputRef}
                          value={chatMessage}
                          onChange={(e) => setChatMessage(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              handleSendMessage();
                            }
                          }}
                          placeholder="Describe changes..."
                          disabled={isRefining}
                          rows={1}
                          className="flex-1 px-4 py-2.5 text-sm bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] placeholder-[var(--text-subtle)] resize-none focus:outline-none focus:border-[var(--border-focus)] disabled:opacity-50"
                        />
                        <button
                          onClick={handleSendMessage}
                          disabled={!chatMessage.trim() || isRefining}
                          className="px-3.5 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] rounded-xl transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {isRefining ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Send className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                      <p className="mt-2 text-[10px] text-[var(--text-subtle)]" style={{ fontFamily: 'var(--font-mono)' }}>
                        Enter to send &middot; Shift+Enter for new line
                      </p>
                    </div>
                  </div>
                )}

                {/* Parameters Panel */}
                {sidePanel === 'params' && (
                  <ParameterSliders
                    parameters={parameters}
                    onChange={handleParamChange}
                    onPreview={handleParamPreview}
                    onCommit={handleParamCommit}
                    onRevert={handleParamRevert}
                    onReset={handleParamReset}
                    disabled={isRefining}
                    isPreviewing={isParamPreviewing}
                  />
                )}

                {/* Code Panel — Live Editor */}
                {sidePanel === 'code' && (
                  <CodeEditor
                    code={scadCode || '// No code generated yet'}
                    onCodeChange={setScadCode}
                    onCompile={(code) => {
                      compileScad(code);
                      createSnapshot('code_edit', 'Code edit', code, parameters);
                    }}
                    error={compileError ? { message: compileError.message, line: extractErrorLine(compileError) } : undefined}
                  />
                )}

                {/* Analysis Panel */}
                {sidePanel === 'analysis' && (
                  <ModelAnalysis geometry={currentGeometry} />
                )}

                {sidePanel === 'history' && (
                  <HistoryPanel
                    snapshots={snapshots}
                    currentIndex={currentSnapshotIndex}
                    onRestore={handleVersionRestore}
                  />
                )}

                {/* Reference Image Panel */}
                {sidePanel === 'reference' && (
                  <div className="flex-1 flex flex-col min-h-0">
                    <div className="flex items-center gap-2 p-4 border-b border-[var(--border-subtle)]">
                      <Image className="w-4 h-4 text-[var(--accent)]" />
                      <span
                        className="text-sm font-medium text-[var(--text-primary)]"
                        style={{ fontFamily: 'var(--font-heading)' }}
                      >
                        Reference Image
                      </span>
                    </div>
                    <div className="flex-1 overflow-auto p-4">
                      {referenceImageUrl ? (
                        <div className="space-y-3">
                          <p className="text-xs text-[var(--text-muted)]">
                            Compare your 3D model against the original uploaded image.
                          </p>
                          <img
                            src={referenceImageUrl}
                            alt="Reference drawing"
                            className="w-full rounded-xl border border-[var(--border-subtle)] bg-white"
                          />
                        </div>
                      ) : (
                        <div className="text-center py-14">
                          <Image className="w-8 h-8 mx-auto mb-3 text-[var(--text-subtle)]" />
                          <p className="text-sm text-[var(--text-muted)]">No reference image</p>
                          <p className="text-xs text-[var(--text-subtle)] mt-1">
                            Upload an image when creating a model to use as reference.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

      </div>

      {/* ═══ Mobile FAB + Chatbot Dialog — portaled to document.body to bypass all CSS containment ═══ */}
      {createPortal(
        <>
          {/* Floating Action Button */}
          {!mobileChatOpen && (
            <button
              onClick={() => setMobileChatOpen(true)}
              className="md:hidden flex w-14 h-14 rounded-full bg-[var(--accent)] shadow-xl shadow-[var(--accent-glow)] items-center justify-center active:scale-90 transition-transform"
              style={{ position: 'fixed', bottom: 20, right: 16, zIndex: 99999 }}
            >
              <Logo size={24} className="text-[var(--bg-root)]" />
              {isRefining && (
                <span className="absolute top-0 right-0 w-3.5 h-3.5 bg-[var(--success)] rounded-full border-2 border-[var(--bg-root)] animate-pulse" />
              )}
            </button>
          )}

          {/* Chatbot Dialog */}
          {mobileChatOpen && (
            <div
              className="md:hidden flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-root)] shadow-2xl overflow-hidden"
              style={{ position: 'fixed', bottom: 16, right: 12, left: 12, zIndex: 99999, height: '65vh', maxHeight: 'calc(100vh - 120px)' }}
            >
              {/* Chatbot header */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex-shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[var(--accent-muted)] flex items-center justify-center">
                    <Logo size={16} className="text-[var(--accent)]" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
                      ForgeCadNeo
                    </p>
                    <p className="text-[10px] text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                      {isRefining ? 'Refining model...' : 'Model assistant'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setMobileChatOpen(false)}
                  className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.05] rounded-lg transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Panel tabs */}
              <div className="flex border-b border-[var(--border-subtle)] flex-shrink-0">
                {[
                  { id: 'chat' as SidePanel, label: 'Chat', icon: MessageSquare },
                  { id: 'params' as SidePanel, label: 'Params', icon: Sliders },
                  { id: 'code' as SidePanel, label: 'Code', icon: Code2 },
                  { id: 'analysis' as SidePanel, label: 'Analysis', icon: BarChart3 },
                  { id: 'history' as SidePanel, label: 'History', icon: History },
                  ...(referenceImageUrl ? [{ id: 'reference' as SidePanel, label: 'Ref', icon: Image }] : []),
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setSidePanel(tab.id)}
                    className={`flex-1 flex items-center justify-center gap-1 px-2 py-2.5 text-[11px] font-medium transition-all ${
                      sidePanel === tab.id
                        ? 'text-[var(--accent)] border-b-2 border-[var(--accent)] bg-[var(--accent-subtle)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                    }`}
                    style={{ fontFamily: 'var(--font-heading)' }}
                  >
                    <tab.icon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Panel content */}
              <div className="flex-1 overflow-hidden flex flex-col min-h-0">
                {sidePanel === 'chat' && (
                  <div className="flex-1 flex flex-col min-h-0">
                    <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
                      {chatHistory.length === 0 ? (
                        <div className="text-center py-8">
                          <Bot className="w-7 h-7 mx-auto mb-2 text-[var(--text-subtle)]" />
                          <p className="text-xs text-[var(--text-muted)] mb-4">
                            Describe changes to refine your model
                          </p>
                          <div className="flex flex-wrap gap-1.5 justify-center">
                            {REFINEMENT_CHIPS.map((s) => (
                              <button
                                key={s}
                                onClick={() => setChatMessage(s)}
                                className="px-2.5 py-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-secondary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-full transition-colors"
                              >
                                {s}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        chatHistory.map((msg, i) => (
                          <div
                            key={i}
                            className={`flex gap-2 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}
                          >
                            <div
                              className={`flex-shrink-0 w-6 h-6 rounded-md flex items-center justify-center ${
                                msg.role === 'user' ? 'bg-[var(--accent-muted)]' : 'bg-[var(--bg-elevated)]'
                              }`}
                            >
                              {msg.role === 'user' ? (
                                <User className="w-3 h-3 text-[var(--accent)]" />
                              ) : (
                                <Bot className="w-3 h-3 text-[var(--text-secondary)]" />
                              )}
                            </div>
                            <div
                              className={`max-w-[80%] px-3 py-2 rounded-xl text-xs leading-relaxed ${
                                msg.role === 'user'
                                  ? 'bg-[var(--accent-muted)] text-[var(--text-primary)] border border-[var(--accent)]/15'
                                  : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-subtle)]'
                              }`}
                            >
                              {msg.role === 'assistant' && msg.content.includes('module ') ? (
                                <span className="text-[11px] text-[var(--success)]">Model updated successfully</span>
                              ) : (
                                msg.content
                              )}
                            </div>
                          </div>
                        ))
                      )}
                      {isRefining && (
                        <div className="flex gap-2">
                          <div className="w-6 h-6 rounded-md bg-[var(--bg-elevated)] flex items-center justify-center">
                            <Bot className="w-3 h-3 text-[var(--text-secondary)]" />
                          </div>
                          <div className="px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                            <div className="flex gap-1">
                              <div className="w-1.5 h-1.5 bg-[var(--accent)] rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                              <div className="w-1.5 h-1.5 bg-[var(--accent)] rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                              <div className="w-1.5 h-1.5 bg-[var(--accent)] rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                            </div>
                          </div>
                        </div>
                      )}
                      <div ref={chatEndRef} />
                    </div>

                    {compileError && (
                      <div className="flex-shrink-0 mx-3 mb-2 px-3 py-2 rounded-lg bg-[var(--error)]/10 border border-[var(--error)]/20">
                        <button
                          onClick={() => setChatMessage('Fix the OpenSCAD compilation error')}
                          className="text-[11px] text-[var(--error)] hover:underline"
                        >
                          Compilation error — tap to fix
                        </button>
                      </div>
                    )}

                    <div className="flex-shrink-0 p-3 border-t border-[var(--border-subtle)]">
                      <div className="flex gap-2">
                        <textarea
                          value={chatMessage}
                          onChange={(e) => setChatMessage(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              handleSendMessage();
                            }
                          }}
                          placeholder="Describe changes..."
                          disabled={isRefining}
                          rows={1}
                          className="flex-1 px-3 py-2 text-sm bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] placeholder-[var(--text-subtle)] resize-none focus:outline-none focus:border-[var(--border-focus)] disabled:opacity-50"
                        />
                        <button
                          onClick={handleSendMessage}
                          disabled={!chatMessage.trim() || isRefining}
                          className="px-3 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] rounded-xl transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {isRefining ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Send className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {sidePanel === 'params' && (
                  <ParameterSliders
                    parameters={parameters}
                    onChange={handleParamChange}
                    onPreview={handleParamPreview}
                    onCommit={handleParamCommit}
                    onRevert={handleParamRevert}
                    onReset={handleParamReset}
                    disabled={isRefining}
                    isPreviewing={isParamPreviewing}
                  />
                )}

                {sidePanel === 'code' && (
                  <CodeEditor
                    code={scadCode || '// No code generated yet'}
                    onCodeChange={setScadCode}
                    onCompile={(code) => {
                      compileScad(code);
                      createSnapshot('code_edit', 'Code edit', code, parameters);
                    }}
                    error={compileError ? { message: compileError.message, line: extractErrorLine(compileError) } : undefined}
                  />
                )}

                {sidePanel === 'analysis' && (
                  <ModelAnalysis geometry={currentGeometry} />
                )}

                {sidePanel === 'history' && (
                  <HistoryPanel
                    snapshots={snapshots}
                    currentIndex={currentSnapshotIndex}
                    onRestore={handleVersionRestore}
                  />
                )}

                {sidePanel === 'reference' && referenceImageUrl && (
                  <div className="flex-1 overflow-auto p-3">
                    <img
                      src={referenceImageUrl}
                      alt="Reference drawing"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-white"
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </>,
        document.body
      )}

      {/* Editor Walkthrough Overlay */}
      <EditorWalkthrough isOpen={walkthrough.isOpen} onClose={walkthrough.close} />
    </div>
  );
}

/** Reactive banner shown above the chat input when a region is selected. */
function SelectionContextBanner() {
  const selectedRegion = useViewerState((s) => s.selectedRegion);
  const clearSelection = useViewerState((s) => s.clearSelection);

  if (!selectedRegion) return null;

  return (
    <div className="flex-shrink-0 mx-4 mb-2 px-4 py-3 rounded-xl bg-[var(--accent)]/10 border border-[var(--accent)]/20">
      <div className="flex items-center justify-between">
        <p className="text-xs text-[var(--accent)] font-medium">
          Region selected — refinement will target this area only
        </p>
        <button
          onClick={clearSelection}
          className="text-[10px] text-[var(--text-muted)] hover:text-[var(--text-secondary)] underline ml-2"
        >
          Clear
        </button>
      </div>
      <p className="text-[10px] text-[var(--accent)] opacity-70 mt-0.5" style={{ fontFamily: 'var(--font-mono)' }}>
        {selectedRegion.dimensions.x.toFixed(1)} x {selectedRegion.dimensions.y.toFixed(1)} x {selectedRegion.dimensions.z.toFixed(1)} mm
      </p>
    </div>
  );
}
