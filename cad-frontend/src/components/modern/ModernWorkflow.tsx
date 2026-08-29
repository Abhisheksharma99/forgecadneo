/**
 * Modern 7-Step Workflow with Beautiful UI
 */
import { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Scan,
  Ruler,
  Brain,
  Box,
  Edit3,
  Download,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  Plus,
  Layers,
  GitBranch,
  Zap,
  Settings,
  CheckCircle,
  Circle,
  AlertCircle,
  LogOut,
  User,
  ImagePlus,
  X,
  Crop,
  MessageSquare,
  Sliders,
  Undo2,
  Code2,
  BarChart3,
  PanelRightClose,
  PanelRightOpen,
  Image,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import toast from 'react-hot-toast';
import type * as THREE from 'three';
import { useShallow } from 'zustand/react/shallow';
import { useWorkflowStore, useWorkflowHydrated } from '../../store/workflowStore';
import { useAppModeStore } from '../../store/appModeStore';
import { correctFlowAPI, ViewIdentification } from '../../api/correctFlowAPI';
import * as hybridAPI from '../../api/hybridAPI';
import type { ChatMessage, HybridParameter, AIModel, ReferenceCrop } from '../../api/hybridAPI';
import { modelOptionLabel } from '../../api/hybridAPI';
import { API_BASE } from '../../api/client';
import { useOpenSCAD } from '../../hooks/useOpenSCAD';
import { Logo } from '../Logo';
import { StepProgress } from '../ui/StepProgress';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ManualViewCropper, CroppedView } from '../ManualViewCropper';
import { STLViewer } from '../STLViewer';
import { GenerationLoader } from '../GenerationLoader';
import ParameterSliders from './ParameterSliders';
import ChatRefinement from './ChatRefinement';
import ImageMagnifier from '../ImageMagnifier';
import { CodeEditor } from '../CodeEditor';
import { ModelAnalysis } from '../ModelAnalysis';
import { VersionTimeline } from '../VersionTimeline';
import { useIsMobile } from '../../hooks/useIsMobile';
import EditorWalkthrough, { useWalkthrough, WalkthroughTrigger } from './EditorWalkthrough';
import { useCreditGuard } from '../../hooks/useCreditGuard';
import { useAvailableModels } from '../../hooks/useQueries';
import { FloatingEditPanel } from '../editor/FloatingEditPanel';

// Lazy-load DrawingUploader to defer opencv-ts (~8MB) until upload step
const ModernDrawingUploader = lazy(() =>
  import('./ModernDrawingUploader').then(m => ({ default: m.ModernDrawingUploader }))
);

const workflowSteps = [
  { number: 1, title: 'Upload', description: 'Scan drawing' },
  { number: 2, title: 'Crop Views', description: 'Confirm views' },
  { number: 3, title: 'Extract', description: 'Find dimensions' },
  { number: 4, title: 'Sketches', description: 'Build geometry' },
  { number: 5, title: 'Features', description: 'Feature tree' },
  { number: 6, title: 'Generate', description: 'Create 3D' },
  { number: 7, title: 'Export', description: 'Download files' },
];

export const ModernWorkflow: React.FC = () => {
  // Reactive state — component re-renders only when these specific fields change
  const {
    currentStep, uploadedFile, uploadedImagePreview, annotatedImageUrl, error,
    hybridSessionId, scadCode, scadParameters, warnings, dimensionsByView,
    dimensionOverlays, sketchesByView, sketchConfirmations, partType,
    skeletonPreviewUrl, skeletonStlUrl, exportUrls,
  } = useWorkflowStore(useShallow((s) => ({
    currentStep: s.currentStep,
    uploadedFile: s.uploadedFile,
    uploadedImagePreview: s.uploadedImagePreview,
    annotatedImageUrl: s.annotatedImageUrl,
    error: s.error,
    hybridSessionId: s.hybridSessionId,
    scadCode: s.scadCode,
    scadParameters: s.scadParameters,
    warnings: s.warnings,
    dimensionsByView: s.dimensionsByView,
    dimensionOverlays: s.dimensionOverlays,
    sketchesByView: s.sketchesByView,
    sketchConfirmations: s.sketchConfirmations,
    partType: s.partType,
    skeletonPreviewUrl: s.skeletonPreviewUrl,
    skeletonStlUrl: s.skeletonStlUrl,
    exportUrls: s.exportUrls,
  })));

  // Actions — stable Zustand references, never trigger re-renders
  const {
    setCurrentStep, setError, setUploadedFile, setUploadedImagePreview,
    setAnnotatedImageUrl, setSessionId, setDimensionsByView, setDimensionOverlays,
    setSketchesByView, setSketchConfirmations, setFeatureTree, setPartType,
    setWarnings, setWorkflowMode, setHybridSessionId, setScadCode, setScadParameters,
    setHybridStlUrl, setHybridStepUrl, setSkeletonId, setSkeletonPreviewUrl,
    setSkeletonStlUrl, setExportUrls, addDimension, removeDimension,
    updateDimension, reset, clearPersistedSession, restoreSession,
  } = useWorkflowStore(useShallow((s) => ({
    setCurrentStep: s.setCurrentStep,
    setError: s.setError,
    setUploadedFile: s.setUploadedFile,
    setUploadedImagePreview: s.setUploadedImagePreview,
    setAnnotatedImageUrl: s.setAnnotatedImageUrl,
    setSessionId: s.setSessionId,
    setDimensionsByView: s.setDimensionsByView,
    setDimensionOverlays: s.setDimensionOverlays,
    setSketchesByView: s.setSketchesByView,
    setSketchConfirmations: s.setSketchConfirmations,
    setFeatureTree: s.setFeatureTree,
    setPartType: s.setPartType,
    setWarnings: s.setWarnings,
    setWorkflowMode: s.setWorkflowMode,
    setHybridSessionId: s.setHybridSessionId,
    setScadCode: s.setScadCode,
    setScadParameters: s.setScadParameters,
    setHybridStlUrl: s.setHybridStlUrl,
    setHybridStepUrl: s.setHybridStepUrl,
    setSkeletonId: s.setSkeletonId,
    setSkeletonPreviewUrl: s.setSkeletonPreviewUrl,
    setSkeletonStlUrl: s.setSkeletonStlUrl,
    setExportUrls: s.setExportUrls,
    addDimension: s.addDimension,
    removeDimension: s.removeDimension,
    updateDimension: s.updateDimension,
    reset: s.reset,
    clearPersistedSession: s.clearPersistedSession,
    restoreSession: s.restoreSession,
  })));

  const hasHydrated = useWorkflowHydrated();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobilePanel, setMobilePanel] = useState<'chat' | 'params' | 'code' | 'analysis'>('chat');
  const [mobileChatOpen, setMobileChatOpen] = useState(false);

  // Tabbed side panel state (for hybrid_preview)
  const [sidePanel, setSidePanel] = useState<'chat' | 'params' | 'code' | 'analysis' | 'reference'>('chat');
  const [sidePanelOpen, setSidePanelOpen] = useState(true);
  const [currentGeometry, setCurrentGeometry] = useState<THREE.BufferGeometry | null>(null);
  const isMobile = useIsMobile();
  const { assertCreditsAvailable } = useCreditGuard();
  const incrementBusy = useAppModeStore((s) => s.incrementBusy);
  const decrementBusy = useAppModeStore((s) => s.decrementBusy);

  // Version timeline snapshots from store
  const snapshots = useWorkflowStore((s) => s.snapshots);
  const currentSnapshotIndex = useWorkflowStore((s) => s.currentSnapshotIndex);
  const restoreSnapshot = useWorkflowStore((s) => s.restoreSnapshot);

  // OpenSCAD WASM hook for compiling code to STL
  const { compileScad: rawCompileScad, isCompiling, output: scadOutput, error: scadError } = useOpenSCAD();

  // Wrapper that auto-closes truncated code before compiling
  const compileScad = async (code: string) => {
    const openBraces = (code.match(/\{/g) || []).length;
    const closeBraces = (code.match(/\}/g) || []).length;
    const openParens = (code.match(/\(/g) || []).length;
    const closeParens = (code.match(/\)/g) || []).length;
    let fixedCode = code;
    if (openParens > closeParens) {
      fixedCode += ')'.repeat(openParens - closeParens) + ';\n';
    }
    if (openBraces > closeBraces) {
      console.warn(`[ModernWorkflow] Auto-closing ${openBraces - closeBraces} truncated braces`);
      fixedCode += '}\n'.repeat(openBraces - closeBraces);
    }
    return rawCompileScad(fixedCode);
  };

  // State for STL blob URL
  const [stlBlobUrl, setStlBlobUrl] = useState<string | null>(null);
  const prevBlobUrlRef = useRef<string | null>(null);

  // Effect: When OpenSCAD WASM produces output, create blob URL
  useEffect(() => {
    if (scadOutput) {
      const url = URL.createObjectURL(scadOutput);

      // Revoke the PREVIOUS blob URL after a delay so Three.js
      // finishes loading the new geometry before the old one is freed
      const oldUrl = prevBlobUrlRef.current;
      if (oldUrl) {
        setTimeout(() => URL.revokeObjectURL(oldUrl), 3000);
      }

      prevBlobUrlRef.current = url;
      setStlBlobUrl(url);
      setHybridStlUrl(url);
    }
    // No cleanup here — handled by unmount effect below
  }, [scadOutput]);

  // Revoke blob URL only on full component unmount
  useEffect(() => {
    return () => {
      if (prevBlobUrlRef.current) {
        URL.revokeObjectURL(prevBlobUrlRef.current);
        prevBlobUrlRef.current = null;
      }
    };
  }, []);

  // Effect: Handle OpenSCAD errors
  useEffect(() => {
    if (scadError) {
      console.error('OpenSCAD compilation error:', scadError);
      const stdErr = (scadError as any)?.stdErr;
      if (stdErr && Array.isArray(stdErr)) {
        console.error('OpenSCAD stderr details:', stdErr.join('\n'));
        // Show the most relevant error line to the user
        const meaningful = stdErr.filter((l: string) => l && !l.startsWith('DEPRECATED') && !l.startsWith('WARNING'));
        if (meaningful.length > 0) {
          toast.error(`Compilation error: ${meaningful[meaningful.length - 1]}`, { duration: 6000 });
        } else {
          toast.error('Failed to compile 3D model. Check the OpenSCAD code.');
        }
      } else {
        toast.error('Failed to compile 3D model. Check the OpenSCAD code.');
      }
    }
  }, [scadError]);

  // Step 2 states for manual view cropping
  const [isManualCropMode, setIsManualCropMode] = useState(false);
  const [detectedViews, setDetectedViews] = useState<ViewIdentification[]>([]);
  const [croppedViewUrls, setCroppedViewUrls] = useState<Record<string, string>>({});
  const [viewConfirmations, setViewConfirmations] = useState<Record<string, boolean>>({});

  // Chat refinement state
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [localParameters, setLocalParameters] = useState<HybridParameter[]>([]);
  const [selectedViewForModal, setSelectedViewForModal] = useState<string | null>(null);

  // Direct code editing state
  const [isCodeEditing, setIsCodeEditing] = useState(false);
  const [editableCode, setEditableCode] = useState('');

  // Session recovery state
  const [isRecoveringSession, setIsRecoveringSession] = useState(false);
  const [hasAttemptedRecovery, setHasAttemptedRecovery] = useState(false);

  // Walkthrough auto-shows only once the editor is fully loaded (not recovering)
  const walkthroughReady = currentStep === 'hybrid_preview' && !isRecoveringSession && !!stlBlobUrl;
  const walkthrough = useWalkthrough(walkthroughReady);

  // Multi-model support state
  const [availableModels, setAvailableModels] = useState<AIModel[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>('claude-sonnet-4.6');

  // Reference crops for chat context
  const [referenceCrops, setReferenceCrops] = useState<ReferenceCrop[]>([]);

  // Dimension editing state
  const [editingDimension, setEditingDimension] = useState<{ viewId: string; idx: number } | null>(null);
  const [editDimValue, setEditDimValue] = useState<number>(0);
  const [editDimType, setEditDimType] = useState<string>('linear');
  const [showAddDimension, setShowAddDimension] = useState<string | null>(null); // viewId or null
  const [newDimValue, setNewDimValue] = useState<number>(0);
  const [newDimType, setNewDimType] = useState<string>('linear');
  const [newDimSymbol, setNewDimSymbol] = useState<string>('');

  // Sketch operation/depth state
  const [sketchOperations, setSketchOperations] = useState<Record<string, string>>({});
  const [sketchDepths, setSketchDepths] = useState<Record<string, number>>({});

  // Available models via shared react-query cache (deduped with PromptWorkspace)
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

  // This workflow always sends an image — never leave a text-only model selected.
  useEffect(() => {
    const current = availableModels.find((m) => m.id === selectedModel);
    if (current && !current.supports_vision) {
      const fallback = availableModels.find((m) => m.supports_vision && m.available && !m.locked);
      if (fallback) setSelectedModel(fallback.id);
    }
  }, [availableModels, selectedModel]);

  // Locked (paid) models route free-tier users to the pricing page instead of selecting.
  const handleModelChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const chosen = availableModels.find((m) => m.id === e.target.value);
    if (chosen?.locked) {
      navigate('/pricing');
      return; // keep current selection
    }
    setSelectedModel(e.target.value);
  };

  // Effect: Recover session from localStorage or URL on mount
  // IMPORTANT: Wait for Zustand hydration before attempting recovery
  useEffect(() => {
    const recoverSession = async () => {
      // Wait for Zustand to hydrate from localStorage
      if (!hasHydrated) {
        console.log('[Session Recovery] Waiting for store hydration...');
        return;
      }

      // Only attempt recovery once after hydration
      if (hasAttemptedRecovery) return;
      setHasAttemptedRecovery(true);

      // Check URL for session ID first (highest priority)
      const urlParams = new URLSearchParams(window.location.search);
      const urlSessionId = urlParams.get('session');

      // Check store session (now safe to read after hydration)
      const storeSessionId = hybridSessionId;

      // Determine which session to load
      const sessionIdToLoad = urlSessionId || storeSessionId;

      console.log('[Session Recovery] Starting (hydrated)...', {
        urlSessionId,
        storeSessionId,
        sessionIdToLoad,
        hasScadCode: !!scadCode,
        hasStlBlobUrl: !!stlBlobUrl,
        currentStep: currentStep,
      });

      // Need to recover if:
      // 1. We have a session ID (from URL or store)
      // 2. Either we don't have code OR we don't have a compiled STL
      const needsRecovery = sessionIdToLoad && (!scadCode || !stlBlobUrl);

      if (needsRecovery) {
        console.log('[Session Recovery] Attempting to recover session:', sessionIdToLoad);
        setIsRecoveringSession(true);

        try {
          const session = await hybridAPI.getSession(sessionIdToLoad);

          if (session) {
            console.log('[Session Recovery] Session found on backend, restoring...');

            // Restore full session state
            restoreSession({
              session_id: session.session_id,
              scad_code: session.scad_code,
              parameters: session.parameters,
              chat_history: session.chat_history,
            });

            setLocalParameters(session.parameters || []);
            setChatHistory(session.chat_history || []);
            setReferenceCrops(session.reference_crops || []);

            // Restore drawing preview from backend (blob/data URLs don't survive reloads)
            if (session.has_drawing) {
              setUploadedImagePreview(hybridAPI.getDrawingUrl(session.session_id));
            }

            // Compile the OpenSCAD code to get STL
            if (session.scad_code) {
              console.log('[Session Recovery] Compiling OpenSCAD code...');
              await compileScad(session.scad_code);
              toast.success('Session restored successfully!');
            }
          }
        } catch (error) {
          console.warn('[Session Recovery] Failed to recover session:', error);
          toast.error('Session not found. Please start fresh.');
          clearPersistedSession();
          // Remove invalid session from URL
          if (urlSessionId) {
            window.history.replaceState({}, '', window.location.pathname);
          }
        } finally {
          setIsRecoveringSession(false);
        }
      }
      // If we have code but no STL, just recompile
      else if (storeSessionId && scadCode && !stlBlobUrl) {
        console.log('[Session Recovery] Have code, just need to recompile...');
        setIsRecoveringSession(true);
        try {
          await compileScad(scadCode);
          toast.success('Model recompiled!');
        } catch (error) {
          console.warn('[Session Recovery] Failed to recompile:', error);
        } finally {
          setIsRecoveringSession(false);
        }
      }
    };

    recoverSession();
  }, [hasHydrated, hasAttemptedRecovery]); // Run after hydration, then only once

  // Calculate current step number from workflow step
  const getCurrentStepNumber = (): number => {
    const stepMap: Record<string, number> = {
      upload: 1,
      // Hybrid workflow (NeoCad-style) - 3 steps only
      hybrid_generating: 2,
      hybrid_preview: 3,
      hybrid_exporting: 4,
      // Legacy workflow - 7 steps
      step1_identifying: 1,
      step1_review_views: 1,
      step2_confirm_views: 2,
      step3_extracting: 3,
      step3_review_dimensions: 3,
      step3_5_extracting_sketches: 4,
      step3_5_confirm_sketches: 4,
      step4_building_feature_tree: 5,
      step4_interpreting: 5,
      step5_generating: 6,
      step6_editing: 6,
      step7_exporting: 7,
      completed: 7,
    };
    return stepMap[currentStep] || 1;
  };

  // ===== HYBRID WORKFLOW (NeoCad-Style) - RECOMMENDED =====
  const handleHybridGenerate = async () => {
    if (!uploadedFile) {
      toast.error('No file uploaded');
      return;
    }

    // Pre-flight credit check
    if (!(await assertCreditsAvailable())) return;

    // Clear chat history when starting a new generation
    setChatHistory([]);
    setLocalParameters([]);

    setShowWorkflowSelection(false);
    setWorkflowMode('hybrid');
    setCurrentStep('hybrid_generating');
    incrementBusy();

    try {
      const modelName = availableModels.find(m => m.id === selectedModel)?.name || selectedModel;
      toast.loading(`${modelName} is generating OpenSCAD code...`, { id: 'hybrid-gen' });

      const result = await hybridAPI.generateFromDrawing(uploadedFile, selectedModel);

      toast.dismiss('hybrid-gen');

      if (!result.success) {
        throw new Error(result.error || 'Generation failed');
      }

      // Store hybrid session data
      console.log('[Generation] Storing session ID:', result.session_id);
      setHybridSessionId(result.session_id);
      setScadCode(result.scad_code);
      setScadParameters(result.parameters);
      // Verify by getting fresh state (Zustand updates are synchronous)
      const verifyState = useWorkflowStore.getState();
      console.log('[Generation] Session stored. Fresh state verification:', verifyState.hybridSessionId);
      console.log('[Generation] Full state:', { sessionId: verifyState.hybridSessionId, hasCode: !!verifyState.scadCode });

      // Auto-upload cropped views as reference crops (NEW)
      if (Object.keys(croppedViewUrls).length > 0) {
        console.log('[Generation] Auto-uploading cropped views as reference crops...');
        try {
          // Convert blob URLs to File objects
          const cropFiles: File[] = [];
          for (const [viewId, blobUrl] of Object.entries(croppedViewUrls)) {
            try {
              const response = await fetch(blobUrl);
              const blob = await response.blob();
              const file = new File([blob], `${viewId}.png`, { type: 'image/png' });
              cropFiles.push(file);
            } catch (e) {
              console.warn(`[Generation] Failed to convert crop ${viewId}:`, e);
            }
          }

          if (cropFiles.length > 0) {
            const cropsResult = await hybridAPI.uploadCrops(result.session_id, cropFiles);
            if (cropsResult.success) {
              setReferenceCrops(cropsResult.crops);
              console.log(`[Generation] Uploaded ${cropsResult.crops.length} reference crops`);
            }
          }
        } catch (e) {
          console.warn('[Generation] Failed to upload reference crops:', e);
          // Non-fatal - continue with generation
        }
      }

      // Compile OpenSCAD code to STL using WASM (like NeoCad)
      toast.loading('Compiling 3D model...', { id: 'hybrid-compile' });
      await compileScad(result.scad_code);
      toast.dismiss('hybrid-compile');

      // Initialize local parameters for sliders
      setLocalParameters(result.parameters || []);

      // Update URL with session ID for recovery
      const url = new URL(window.location.href);
      url.searchParams.set('session', result.session_id);
      window.history.replaceState({}, '', url.toString());

      setCurrentStep('hybrid_preview');
      toast.success('3D model generated! Review and export.');
    } catch (err: any) {
      toast.dismiss('hybrid-gen');
      toast.dismiss('hybrid-compile');

      // On timeout/network error, the backend may have already saved the session
      const isTimeout = err.message?.toLowerCase().includes('timed out')
        || err.message?.toLowerCase().includes('timeout')
        || err.message?.toLowerCase().includes('network error')
        || err.message?.includes('504');

      if (isTimeout) {
        try {
          toast.loading('Connection interrupted — checking if your model was generated...', { id: 'timeout-recovery' });
          await new Promise(r => setTimeout(r, 3000));
          const recent = await hybridAPI.getRecentSessions(1);
          if (recent.sessions?.length > 0) {
            const latest = recent.sessions[0];
            const createdAt = new Date(latest.created_at).getTime();
            if (Date.now() - createdAt < 5 * 60 * 1000) {
              toast.dismiss('timeout-recovery');
              toast.success('Model was generated! Recovering session...');
              const session = await hybridAPI.getSession(latest.session_id);
              setHybridSessionId(latest.session_id);
              setScadCode(session.scad_code);
              setScadParameters(session.parameters);
              setLocalParameters(session.parameters || []);
              setChatHistory(session.chat_history || []);
              toast.loading('Compiling 3D model...', { id: 'recovery-compile' });
              await compileScad(session.scad_code);
              toast.dismiss('recovery-compile');
              const url = new URL(window.location.href);
              url.searchParams.set('session', latest.session_id);
              window.history.replaceState({}, '', url.toString());
              setCurrentStep('hybrid_preview');
              toast.success('3D model recovered successfully!');
              return;
            }
          }
        } catch {
          // Recovery failed
        }
        toast.dismiss('timeout-recovery');
        toast.error('The AI model took too long. Your model may still be processing — try refreshing in a moment.');
      } else {
        setError(err.message || 'Hybrid generation failed');
        toast.error('Generation failed. Try again or use legacy workflow.');
      }
      setCurrentStep('upload');
    } finally {
      decrementBusy();
    }
  };

  const handleHybridExportStep = async () => {
    // CRITICAL: Always get fresh state
    const currentState = useWorkflowStore.getState();
    const currentSessionId = currentState.hybridSessionId;
    const currentScadCode = currentState.scadCode;

    // Allow export even without session if we have code (uses fallback)
    if (!currentSessionId && !currentScadCode) {
      toast.error('No model to export. Generate a model first.');
      return;
    }

    try {
      toast.loading('Exporting to STEP...', { id: 'hybrid-step' });

      // Pass the compiled STL blob for reliable conversion
      const result = await hybridAPI.exportStepWithFallback(
        currentSessionId,
        currentScadCode || '',
        scadOutput  // STL blob from WASM compilation
      );

      toast.dismiss('hybrid-step');

      if (result.success) {
        const stepFullUrl = `${API_BASE}${result.step_url}`;
        setHybridStepUrl(stepFullUrl);
        // Trigger actual download
        const a = document.createElement('a');
        a.href = stepFullUrl;
        a.download = 'model.step';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        toast.success('STEP file downloading');
      }
    } catch (err: any) {
      toast.dismiss('hybrid-step');
      if (err.message?.includes('pythonOCC')) {
        toast.error('STEP export requires pythonOCC to be installed on the server.');
      } else {
        toast.error(err.message || 'STEP export failed');
      }
    }
  };

  // ===== CHAT REFINEMENT HANDLERS =====

  // Handle chat message for AI refinement (with image support)
  const handleChatMessage = async (
    message: string,
    options?: {
      imageData?: string;
      referenceCrops?: string[];  // Crop IDs to reference
      errorMessage?: string;
    }
  ) => {
    // CRITICAL: Always get fresh state to avoid stale closures
    const currentSessionId = useWorkflowStore.getState().hybridSessionId;
    console.log('[handleChatMessage] Called with session:', currentSessionId);
    console.log('[handleChatMessage] Store reactive value:', hybridSessionId);

    if (!currentSessionId) {
      console.error('[handleChatMessage] No session ID! Cannot send message.');
      console.error('[handleChatMessage] Store state:', useWorkflowStore.getState());
      toast.error('No active session. Please generate a model first.');
      return;
    }

    // Pre-flight credit check (chat_refine action, tier-aware)
    if (!(await assertCreditsAvailable('chat_refine', currentSessionId))) return;

    setIsChatLoading(true);
    try {
      console.log('[handleChatMessage] Sending to backend:', {
        sessionId: currentSessionId,
        message,
        hasImage: !!options?.imageData,
        referenceCropIds: options?.referenceCrops,
      });

      const result = await hybridAPI.chatRefine(
        currentSessionId,
        message,
        {
          errorMessage: options?.errorMessage || scadError?.message,
          imageData: options?.imageData,
          referenceCropIds: options?.referenceCrops,  // Use correct key for API
        }
      );

      if (result.success) {
        // Update chat history
        setChatHistory(result.chat_history);
        useWorkflowStore.getState().setChatHistory(result.chat_history); // persist to store
        setCanUndo(result.can_undo);

        // Update code and parameters
        setScadCode(result.scad_code);
        setScadParameters(result.parameters);
        setLocalParameters(result.parameters);

        // Recompile with new code
        toast.loading('Recompiling model...', { id: 'recompile' });
        await compileScad(result.scad_code);
        toast.dismiss('recompile');
        toast.success('Model updated!');
      }
    } catch (err: any) {
      const isTimeout = err.message?.toLowerCase().includes('timed out')
        || err.message?.toLowerCase().includes('timeout')
        || err.message?.toLowerCase().includes('network error')
        || err.message?.includes('504');

      if (isTimeout && currentSessionId) {
        try {
          toast.loading('Checking for updates...', { id: 'refine-recovery' });
          await new Promise(r => setTimeout(r, 3000));
          const session = await hybridAPI.getSession(currentSessionId);
          const currentCode = useWorkflowStore.getState().scadCode;
          if (session.scad_code && session.scad_code !== currentCode) {
            toast.dismiss('refine-recovery');
            toast.success('Refinement completed! Recovering...');
            setScadCode(session.scad_code);
            setScadParameters(session.parameters);
            setLocalParameters(session.parameters || []);
            setChatHistory(session.chat_history || []);
            await compileScad(session.scad_code);
            setIsChatLoading(false);
            return;
          }
        } catch { /* recovery failed */ }
        toast.dismiss('refine-recovery');
        toast.error('The AI model took too long — try a simpler request.');
      } else {
        toast.error(err.message || 'Refinement failed');
      }
    } finally {
      setIsChatLoading(false);
    }
  };

  // Handle undo
  const handleUndo = async () => {
    // CRITICAL: Always get fresh state
    const currentSessionId = useWorkflowStore.getState().hybridSessionId;
    if (!currentSessionId) return;

    try {
      const result = await hybridAPI.undoChange(currentSessionId);

      if (result.success) {
        setScadCode(result.scad_code);
        setScadParameters(result.parameters);
        setLocalParameters(result.parameters);
        setCanUndo(result.can_undo);

        // Recompile
        await compileScad(result.scad_code);
        toast.success('Undone!');
      }
    } catch (err: any) {
      toast.error(err.message || 'Undo failed');
    }
  };

  // Handle reference crop upload
  const handleCropUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const currentSessionId = useWorkflowStore.getState().hybridSessionId;
    if (!currentSessionId) {
      toast.error('No active session. Please generate a model first.');
      return;
    }

    try {
      toast.loading('Uploading reference images...', { id: 'crop-upload' });
      const fileArray = Array.from(files);
      const result = await hybridAPI.uploadCrops(currentSessionId, fileArray);

      if (result.success) {
        setReferenceCrops(prev => [...prev, ...result.crops]);
        toast.success(`${result.crops.length} reference image(s) uploaded!`, { id: 'crop-upload' });
      }
    } catch (err: any) {
      toast.error(err.message || 'Upload failed', { id: 'crop-upload' });
    }
  };

  // Handle reference crop deletion
  const handleCropDelete = async (cropId: string) => {
    const currentSessionId = useWorkflowStore.getState().hybridSessionId;
    if (!currentSessionId) return;

    try {
      await hybridAPI.deleteCrop(currentSessionId, cropId);
      setReferenceCrops(prev => prev.filter(c => c.id !== cropId));
      toast.success('Reference image removed');
    } catch (err: any) {
      toast.error(err.message || 'Delete failed');
    }
  };

  // Handle parameter change (immediate visual feedback)
  const handleParameterChange = (name: string, value: number | boolean) => {
    setLocalParameters((prev) =>
      prev.map((p) => (p.name === name ? { ...p, value } : p))
    );
  };

  // Live preview: substitute values directly in SCAD code and recompile via WASM
  const handleParameterPreview = useCallback((allValues: Record<string, number | boolean>) => {
    const currentCode = useWorkflowStore.getState().scadCode;
    if (!currentCode) return;

    let code = currentCode;
    for (const [name, value] of Object.entries(allValues)) {
      // Replace parameter assignments like: param_name = 50; or param_name = 50; // [range]
      const regex = new RegExp(`(${name}\\s*=\\s*)[^;]+(;)`, 'g');
      code = code.replace(regex, `$1${value}$2`);
    }
    compileScad(code);
  }, [compileScad]);

  // Handle parameter commit (apply to code and recompile)
  const handleParameterCommit = async (changes: Record<string, number | boolean>) => {
    // CRITICAL: Always get fresh state to avoid stale closures
    const currentSessionId = useWorkflowStore.getState().hybridSessionId;

    if (!currentSessionId || Object.keys(changes).length === 0) {
      console.log('[handleParameterCommit] Skipped: No session or no changes');
      console.log('[handleParameterCommit] currentSessionId:', currentSessionId);
      return;
    }

    console.log('[handleParameterCommit] Applying parameter changes:', changes);
    console.log('[handleParameterCommit] Session ID (fresh):', currentSessionId);

    try {
      toast.loading('Updating parameters...', { id: 'param-update' });

      const result = await hybridAPI.applyParameters(currentSessionId, changes);
      console.log('[handleParameterCommit] Backend response:', result);
      console.log('[handleParameterCommit] New code length:', result.scad_code?.length);
      console.log('[handleParameterCommit] New code preview:', result.scad_code?.substring(0, 300));

      if (result.success) {
        setScadCode(result.scad_code);
        setScadParameters(result.parameters);
        setLocalParameters(result.parameters);

        // Recompile with updated parameters
        console.log('[handleParameterCommit] Starting OpenSCAD compilation...');
        await compileScad(result.scad_code);
        console.log('[handleParameterCommit] Compilation completed!');
        toast.dismiss('param-update');
        toast.success('Model updated!', { duration: 1500 });
      } else {
        console.error('[handleParameterCommit] Backend returned success=false');
        toast.dismiss('param-update');
        toast.error('Parameter update failed');
      }
    } catch (err: any) {
      toast.dismiss('param-update');
      console.error('[handleParameterCommit] Error:', err);
      toast.error(err.message || 'Failed to apply parameters');
    }
  };

  // Reset parameters to defaults
  const handleResetParameters = async () => {
    const defaults: Record<string, number | boolean> = {};
    scadParameters.forEach((p: any) => {
      defaults[p.name] = p.defaultValue ?? p.value;
    });

    await handleParameterCommit(defaults);
    toast.success('Parameters reset to defaults');
  };

  // Handle direct code editing
  const handleCompileEditedCode = async () => {
    if (!editableCode.trim()) {
      toast.error('Code cannot be empty');
      return;
    }

    try {
      toast.loading('Compiling edited code...', { id: 'compile-edit' });

      // Update store with new code
      setScadCode(editableCode);

      // Recompile using WASM
      await compileScad(editableCode);

      // Re-extract parameters from the new code
      // This is a simple extraction - backend would do a better job
      const paramRegex = /^(\w+)\s*=\s*([^;]+);\s*\/\/\s*\[([^\]]+)\]/gm;
      const newParams: HybridParameter[] = [];
      let match;
      while ((match = paramRegex.exec(editableCode)) !== null) {
        const name = match[1];
        const value = parseFloat(match[2]);
        const rangeStr = match[3];
        const rangeParts = rangeStr.split(':').map(s => parseFloat(s.trim()));

        if (!isNaN(value) && rangeParts.length >= 2) {
          newParams.push({
            name,
            displayName: name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
            value,
            defaultValue: value,
            type: 'number',
            range: {
              min: rangeParts[0],
              max: rangeParts[1],
              step: rangeParts[2] || 1,
            },
          });
        }
      }

      if (newParams.length > 0) {
        setScadParameters(newParams);
        setLocalParameters(newParams);
      }

      toast.dismiss('compile-edit');
      toast.success('Code compiled successfully!');
      setIsCodeEditing(false);
    } catch (err: any) {
      toast.dismiss('compile-edit');
      toast.error(err.message || 'Compilation failed');
    }
  };

  // Sync local parameters when store parameters change
  useEffect(() => {
    setLocalParameters(scadParameters as HybridParameter[]);
  }, [scadParameters]);

  // State for workflow selection visibility
  const [showWorkflowSelection, setShowWorkflowSelection] = useState(false);

  const handleDrawingProcessed = async (
    processedImageData: string,
    originalFile: File
  ) => {
    if (originalFile.type === 'application/pdf') {
      // Upload the original PDF (backend converts it and extracts vector context);
      // processedImageData is the client-rendered PNG of page 1 for preview
      setUploadedFile(originalFile);
      setUploadedImagePreview(processedImageData);
      setAnnotatedImageUrl(processedImageData);
      setError(null);
      setShowWorkflowSelection(true);
      toast.success('Drawing scanned! Choose your workflow.');
      return;
    }

    // Convert base64 to File
    const arr = processedImageData.split(',');
    const mime = arr[0].match(/:(.*?);/)?.[1] || 'image/png';
    const bstr = atob(arr[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    const processedFile = new File([u8arr], `processed_${originalFile.name}`, {
      type: mime,
    });

    setUploadedFile(processedFile);
    setUploadedImagePreview(processedImageData);
    setAnnotatedImageUrl(processedImageData);
    setError(null);

    // Show workflow selection instead of immediately creating session
    setShowWorkflowSelection(true);
    toast.success('Drawing scanned! Choose your workflow.');
  };

  // Start legacy workflow (7-step)
  const handleStartLegacyWorkflow = async () => {
    if (!uploadedFile) return;

    // Clear chat history when starting a new workflow
    setChatHistory([]);
    setLocalParameters([]);

    setShowWorkflowSelection(false);

    try {
      const result = await correctFlowAPI.createManualSession(uploadedFile);
      setSessionId(result.session_id);
      setCurrentStep('step2_confirm_views');
      toast.success('Starting 7-step workflow. Now crop and label views.');
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred');
      toast.error('Failed to create session');
    }
  };

  const handleAddNewView = () => {
    setIsManualCropMode(true);
  };

  const handleBatchCropComplete = async (views: CroppedView[]) => {
    const sessionId = useWorkflowStore.getState().sessionId;
    if (!sessionId || !annotatedImageUrl) {
      toast.error('Session or image not found');
      return;
    }

    try {
      const newViews: ViewIdentification[] = [];
      const newCroppedUrls: Record<string, string> = {};
      const newConfirmations: Record<string, boolean> = {};

      for (const view of views) {
        const viewId = `manual_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

        const newView: ViewIdentification = {
          id: viewId,
          type: view.viewType,
          bbox: [view.bbox.x, view.bbox.y, view.bbox.width, view.bbox.height],
          confidence: 1.0,
        };

        newViews.push(newView);
        if (view.preview) {
          newCroppedUrls[viewId] = view.preview;
        }
        newConfirmations[viewId] = true; // Auto-confirm manual views
      }

      setDetectedViews((prev) => [...prev, ...newViews]);
      setCroppedViewUrls((prev) => ({ ...prev, ...newCroppedUrls }));
      setViewConfirmations((prev) => ({ ...prev, ...newConfirmations }));

      toast.success(`Successfully added ${views.length} view${views.length !== 1 ? 's' : ''}!`);
    } catch (error) {
      console.error('Error in batch crop:', error);
      toast.error('Failed to process batch crop');
    } finally {
      setIsManualCropMode(false);
    }
  };

  const toggleViewConfirmation = (viewId: string) => {
    setViewConfirmations((prev) => ({
      ...prev,
      [viewId]: !prev[viewId],
    }));
  };

  const handleConfirmAndContinue = async () => {
    const sessionId = useWorkflowStore.getState().sessionId;
    if (!sessionId) return;

    const confirmedViews = detectedViews.filter((v) => viewConfirmations[v.id]);
    if (confirmedViews.length === 0) {
      toast.error('Please confirm at least one view');
      return;
    }

    handleViewsConfirmed(confirmedViews);
  };

  const handleViewsConfirmed = async (views: any[]) => {
    const sessionId = useWorkflowStore.getState().sessionId;
    if (!sessionId) return;

    try {
      setCurrentStep('step3_extracting');

      // Normalize bbox format - convert {x, y, width, height} to [x, y, width, height]
      const normalizedViews = views.map((v) => {
        const bbox = v.bbox;
        const normalizedBbox: [number, number, number, number] = Array.isArray(bbox)
          ? [bbox[0] || 0, bbox[1] || 0, bbox[2] || 0, bbox[3] || 0]
          : [bbox.x || 0, bbox.y || 0, bbox.width || 0, bbox.height || 0];

        return {
          id: v.id || v.viewType || `view_${Date.now()}`,
          type: v.viewType || v.type || 'orthographic',
          bbox: normalizedBbox,
          confirmed: true
        };
      });

      await correctFlowAPI.step2ConfirmViews({
        session_id: sessionId,
        views: normalizedViews,
      });

      const result = await correctFlowAPI.step3ExtractDimensions(sessionId);
      setDimensionsByView(result.dimensions_by_view);

      // Fetch dimension overlays for visualization
      const overlays: Record<string, string> = {};
      for (const viewId of Object.keys(result.dimensions_by_view)) {
        try {
          const vizData = await correctFlowAPI.getDimensionOverlay(sessionId, viewId);
          overlays[viewId] = vizData.annotated;
        } catch (err) {
          console.warn(`Failed to load overlay for ${viewId}:`, err);
        }
      }
      setDimensionOverlays(overlays);

      setCurrentStep('step3_review_dimensions');
      toast.success(`Extracted ${result.total_dimensions} dimensions!`);
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred');
      toast.error('Failed to extract dimensions');
    }
  };

  const handleStep4Interpret = async () => {
    const sessionId = useWorkflowStore.getState().sessionId;
    if (!sessionId) return;

    try {
      setCurrentStep('step4_interpreting');
      const result = await correctFlowAPI.step4InterpretDimensions(sessionId);
      setPartType(result.part_type);
      setWarnings([...warnings, ...(result.warnings || [])]);
      setCurrentStep('step5_generating');
      toast.success(`Part identified as: ${result.part_type}`);
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred');
      toast.error('Failed to interpret dimensions');
    }
  };

  // ===== QUICK GENERATE (Legacy Path) =====
  const handleQuickGenerate = async () => {
    // Pre-flight credit check
    if (!(await assertCreditsAvailable())) return;

    setWorkflowMode('quick');
    await handleStep4Interpret();

    const sessionId = useWorkflowStore.getState().sessionId;
    if (!sessionId) return;

    try {
      setCurrentStep('step5_generating');
      const result = await correctFlowAPI.step5GenerateSkeleton(sessionId);
      setSkeletonId(result.skeleton_id);
      setSkeletonPreviewUrl(`${API_BASE}${result.preview_url}`);
      if (result.stl_preview_url) {
        setSkeletonStlUrl(`${API_BASE}${result.stl_preview_url}`);
      }
      setCurrentStep('step6_editing');
      toast.success('3D skeleton generated!');
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred');
      setCurrentStep('error');
      toast.error('Failed to generate 3D model');
    }
  };

  // ===== DETAILED WORKFLOW (New Sketch-Based Path) =====
  const handleDetailedWorkflow = async () => {
    // Clear chat history when starting a new workflow
    setChatHistory([]);
    setLocalParameters([]);

    setWorkflowMode('detailed');
    await handleExtractSketches();
  };

  const handleExtractSketches = async () => {
    const sessionId = useWorkflowStore.getState().sessionId;
    if (!sessionId) return;

    try {
      setCurrentStep('step3_5_extracting_sketches');
      toast.loading('Extracting sketches from dimensions...', { id: 'sketch-extract' });

      const result = await correctFlowAPI.step3_5ExtractSketches(sessionId);

      // DEBUG: Log the raw response
      console.log('[Debug] Extract sketches response:', JSON.stringify(result, null, 2));

      // Store the raw response - the structure is:
      // { view_id: { sketches: [...], overlay_image, analyses, success, warnings } }
      setSketchesByView(result.sketches_by_view || {});
      setPartType(result.part_type || 'unknown');

      // Auto-confirm all sketches by default - use sketch_id as key
      const confirmations: Record<string, boolean> = {};
      Object.entries(result.sketches_by_view || {}).forEach(([viewId, viewData]: [string, any]) => {
        const sketches = viewData?.sketches || [];
        sketches.forEach((sketch: any) => {
          const sketchId = sketch.sketch_id || `sketch_${viewId}`;
          confirmations[sketchId] = true;
        });
      });
      setSketchConfirmations(confirmations);

      toast.dismiss('sketch-extract');
      setCurrentStep('step3_5_confirm_sketches');

      const totalSketches = Object.values(result.sketches_by_view || {}).reduce(
        (sum: number, v: any) => sum + (v?.sketches?.length || 0), 0
      );
      toast.success(`Extracted ${totalSketches} sketches from ${Object.keys(result.sketches_by_view || {}).length} views!`);
    } catch (err: any) {
      toast.dismiss('sketch-extract');
      setError(err.message || 'An unexpected error occurred');
      toast.error('Failed to extract sketches');
      // Fallback to quick generate
      toast('Falling back to quick generate...', { icon: 'ℹ️' });
      await handleQuickGenerate();
    }
  };

  const handleConfirmSketches = async () => {
    const sessionId = useWorkflowStore.getState().sessionId;
    if (!sessionId) return;

    try {
      // Build confirmations array from store - use actual sketch_ids
      // The format required by backend:
      // { sketch_id, operation, is_add_material, depth }
      const confirmations: any[] = [];

      // Iterate through sketches and build proper confirmations
      Object.entries(sketchesByView).forEach(([viewId, viewData]: [string, any]) => {
        const sketches = viewData?.sketches || [];
        sketches.forEach((sketch: any, idx: number) => {
          const sketchId = sketch.sketch_id || `sketch_${viewId}_${idx}`;

          // Only include confirmed sketches
          if (sketchConfirmations[sketchId]) {
            const operation = sketchOperations[sketchId] || 'extrude';
            const depth = sketchDepths[sketchId] ?? (dimensionsByView[viewId]?.[0]?.value || 50.0);

            confirmations.push({
              sketch_id: sketchId,
              operation: operation,
              is_add_material: operation !== 'cut',
              depth: depth
            });
          }
        });
      });

      if (confirmations.length === 0) {
        toast.error('Please confirm at least one sketch');
        return;
      }

      // DEBUG: Log confirmations being sent
      console.log('[Debug] Sending confirmations:', JSON.stringify(confirmations, null, 2));

      await correctFlowAPI.step3_5ConfirmSketches(sessionId, confirmations);
      toast.success('Sketches confirmed!');

      // Proceed to build feature tree
      await handleBuildFeatureTree();
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred');
      toast.error('Failed to confirm sketches');
    }
  };

  const handleBuildFeatureTree = async () => {
    const sessionId = useWorkflowStore.getState().sessionId;
    if (!sessionId) return;

    try {
      setCurrentStep('step4_building_feature_tree');
      toast.loading('Building feature tree...', { id: 'feature-tree' });

      const result = await correctFlowAPI.step4BuildFeatureTree(sessionId);

      setFeatureTree(result.feature_tree || result);
      setWarnings([...warnings, ...(result.warnings || [])]);

      toast.dismiss('feature-tree');
      toast.success(`Feature tree built with ${result.feature_tree?.features?.length || 0} features!`);

      // Proceed to generate
      await handleGenerateFromFeatureTree();
    } catch (err: any) {
      toast.dismiss('feature-tree');
      setError(err.message || 'An unexpected error occurred');
      toast.error('Failed to build feature tree');
      // Fallback to quick generate
      toast('Falling back to quick generate...', { icon: 'ℹ️' });
      await handleQuickGenerate();
    }
  };

  // Use OpenSCAD for detailed workflow (recommended approach)
  const handleGenerateWithOpenSCAD = async () => {
    const sessionId = useWorkflowStore.getState().sessionId;
    if (!sessionId) return;

    // Pre-flight credit check
    if (!(await assertCreditsAvailable())) return;

    try {
      setCurrentStep('step5_generating');
      const modelName = availableModels.find(m => m.id === selectedModel)?.name || selectedModel;
      toast.loading(`${modelName} generating 3D model...`, { id: 'generate-3d' });

      // Use OpenSCAD generation which produces better results - pass selected model
      const result = await correctFlowAPI.step5GenerateOpenSCAD(sessionId, selectedModel);

      if (result.success && result.scad_code) {
        // Store the OpenSCAD code
        setScadCode(result.scad_code);
        setScadParameters(result.parameters || []);
        setLocalParameters(result.parameters || []);

        // Switch to hybrid preview mode to show the model
        setHybridSessionId(sessionId);
        setWorkflowMode('hybrid');

        // Compile with OpenSCAD WASM
        toast.dismiss('generate-3d');
        toast.loading('Compiling 3D preview...', { id: 'compile-stl' });

        await compileScad(result.scad_code);

        toast.dismiss('compile-stl');

        // Validate the generated model against sketches and dimensions
        try {
          toast.loading('Validating model...', { id: 'validate' });
          const validation = await correctFlowAPI.step5Validate(sessionId);
          toast.dismiss('validate');

          if (validation.validation_passed) {
            toast.success(`Model validation passed! Score: ${validation.score}/100`);
          } else {
            // Show validation issues - just a short toast, don't pollute chat
            toast(
              `Model needs refinement (Score: ${validation.score}/100). Use chat to fix issues.`,
              { icon: '⚠️', duration: 4000 }
            );
            // Log issues for debugging (don't show in UI - too long)
            console.log('[Validation] Issues:', validation.issues.slice(0, 10)); // Only first 10
            console.log('[Validation] Suggestions:', validation.suggestions);
          }
        } catch (validationErr) {
          console.warn('[Validation] Validation failed (non-blocking):', validationErr);
          // Don't block the flow if validation fails
        }

        setCurrentStep('hybrid_preview');
        toast.success('3D model generated with AI!');

        // Fetch reference crops from the session (they were stored during generation)
        try {
          const session = await hybridAPI.getSession(sessionId);
          if (session.reference_crops && session.reference_crops.length > 0) {
            setReferenceCrops(session.reference_crops);
            console.log(`[Detailed Workflow] Loaded ${session.reference_crops.length} reference crops`);
          }
        } catch (e) {
          console.warn('[Detailed Workflow] Failed to load reference crops:', e);
        }

        // Update URL with session ID for recovery
        const url = new URL(window.location.href);
        url.searchParams.set('session', sessionId);
        window.history.replaceState({}, '', url.toString());
      } else {
        throw new Error(result.message || 'OpenSCAD generation failed');
      }
    } catch (err: any) {
      toast.dismiss('generate-3d');
      toast.dismiss('compile-stl');

      // Fallback to legacy pythonOCC method
      console.warn('OpenSCAD generation failed, falling back to pythonOCC...', err);
      toast('Trying alternative generation method...', { icon: 'ℹ️' });

      try {
        const result = await correctFlowAPI.step5GenerateFromFeatureTree(sessionId);

        setSkeletonId(result.skeleton_id || result.model_id);
        if (result.preview_url) {
          setSkeletonPreviewUrl(`${API_BASE}${result.preview_url}`);
        }
        if (result.stl_preview_url) {
          setSkeletonStlUrl(`${API_BASE}${result.stl_preview_url}`);
        }

        setCurrentStep('step6_editing');
        toast.success('3D model generated (fallback method)');
      } catch (fallbackErr: any) {
        setError(fallbackErr.message || 'An unexpected error occurred');
        setCurrentStep('error');
        toast.error('Failed to generate 3D model');
      }
    }
  };

  // Build structured context summary from 7-step data
  const buildContextSummary = (): string => {
    const lines: string[] = [];
    lines.push('Use these exact confirmed dimensions and context to generate a precise 3D model:\n');

    // Confirmed views
    const confirmedViews = Object.entries(useWorkflowStore.getState().viewConfirmations || {})
      .filter(([, confirmed]) => confirmed)
      .map(([id]) => id);
    if (confirmedViews.length > 0) {
      lines.push(`Confirmed views: ${confirmedViews.join(', ')}`);
    }

    // All extracted dimensions per view
    Object.entries(dimensionsByView).forEach(([viewId, dims]) => {
      const dimArray = Array.isArray(dims) ? dims : (dims as any)?.dimensions || [];
      if (dimArray.length > 0) {
        lines.push(`\nDimensions for view "${viewId}":`);
        dimArray.forEach((dim: any) => {
          const symbol = dim.symbol ? ` (${dim.symbol})` : '';
          const tol = dim.tolerance
            ? ` [+${dim.tolerance.upper}/-${dim.tolerance.lower}]`
            : '';
          lines.push(`  - ${dim.type}: ${dim.value}${symbol}${tol}`);
        });
      }
    });

    // Part type
    if (partType) {
      lines.push(`\nDetected part type: ${partType.replace(/_/g, ' ')}`);
    }

    // Feature tree
    if (useWorkflowStore.getState().featureTree) {
      const features = useWorkflowStore.getState().featureTree.features || [];
      if (features.length > 0) {
        lines.push(`\nFeature tree (${features.length} features):`);
        features.forEach((f: any, i: number) => {
          lines.push(`  ${i + 1}. ${f.type || f.operation || 'unknown'}: ${JSON.stringify(f.parameters || {})}`);
        });
      }
    }

    // Sketch confirmations
    const confirmedSketches = Object.entries(sketchConfirmations)
      .filter(([, confirmed]) => confirmed)
      .map(([id]) => {
        const op = sketchOperations[id] || 'extrude';
        const depth = sketchDepths[id] ?? 50;
        return `${id} (${op}, depth: ${depth}mm)`;
      });
    if (confirmedSketches.length > 0) {
      lines.push(`\nConfirmed sketches: ${confirmedSketches.join('; ')}`);
    }

    lines.push('\nMake sure all dimensions are accurately represented in the 3D model. The model should match the engineering drawing exactly.');

    return lines.join('\n');
  };

  // Generate with enriched context: use hybrid API + structured context from 7 steps
  const handleGenerateWithEnrichedContext = async () => {
    if (!uploadedFile) {
      // No file in memory — fall back to session-based generation
      console.warn('[EnrichedContext] No uploadedFile, falling back to correctFlow OpenSCAD');
      await handleGenerateWithOpenSCAD();
      return;
    }

    try {
      setCurrentStep('step5_generating');
      const modelName = availableModels.find(m => m.id === selectedModel)?.name || selectedModel;
      toast.loading(`${modelName} generating 3D model...`, { id: 'enriched-gen' });

      // Step 1: Use proven hybrid API endpoint
      const result = await hybridAPI.generateFromDrawing(uploadedFile, selectedModel);

      if (!result.success) {
        throw new Error(result.error || 'Generation failed');
      }

      // Store session data
      setHybridSessionId(result.session_id);
      setScadCode(result.scad_code);
      setScadParameters(result.parameters);
      setLocalParameters(result.parameters || []);

      toast.dismiss('enriched-gen');

      // Step 2: Compile initial code to STL and show preview IMMEDIATELY
      toast.loading('Compiling 3D preview...', { id: 'compile-stl' });
      await compileScad(result.scad_code);
      toast.dismiss('compile-stl');

      // Switch to hybrid preview right away so user sees the model
      setWorkflowMode('hybrid');
      setCurrentStep('hybrid_preview');

      // Update URL with session ID
      const url = new URL(window.location.href);
      url.searchParams.set('session', result.session_id);
      window.history.replaceState({}, '', url.toString());

      toast.success('3D model generated! Refining with your dimensions...');

      // Step 3: Refine in the BACKGROUND with structured context from 7-step data
      // This runs after the user already sees the initial model
      const contextSummary = buildContextSummary();
      console.log('[EnrichedContext] Background refining with context:', contextSummary.substring(0, 200));

      hybridAPI.chatRefine(result.session_id, contextSummary).then((refinedResult) => {
        if (refinedResult.success) {
          setScadCode(refinedResult.scad_code);
          setScadParameters(refinedResult.parameters);
          setLocalParameters(refinedResult.parameters || []);
          setChatHistory(refinedResult.chat_history || []);

          // Recompile with refined code
          toast.loading('Applying dimension refinements...', { id: 'refine-compile' });
          compileScad(refinedResult.scad_code);
          toast.dismiss('refine-compile');
          toast.success('Model refined with your exact dimensions!');
        }
      }).catch((refineErr) => {
        console.warn('[EnrichedContext] Background refinement failed (non-blocking):', refineErr);
        // Not a problem — user already has the initial model
      });
    } catch (err: any) {
      toast.dismiss('enriched-gen');
      toast.dismiss('compile-stl');
      console.warn('[EnrichedContext] Hybrid generation failed, falling back to correctFlow...', err);

      // Fallback to correctFlowAPI.step5GenerateOpenSCAD
      toast('Trying alternative generation method...', { icon: 'i' });
      await handleGenerateWithOpenSCAD();
    }
  };

  // Legacy method - use enriched context by default
  const handleGenerateFromFeatureTree = async () => {
    return handleGenerateWithEnrichedContext();
  };

  const handleStep7Export = async () => {
    const sessionId = useWorkflowStore.getState().sessionId;
    if (!sessionId) return;

    try {
      setCurrentStep('step7_exporting');
      const result = await correctFlowAPI.step7Export({
        session_id: sessionId,
        formats: ['step', 'iges', 'stl'],
      });
      setExportUrls(result.downloads);
      setCurrentStep('completed');
      toast.success('Export complete!');
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred');
      toast.error('Failed to export files');
    }
  };

  const handleReset = () => {
    reset();
    setShowWorkflowSelection(false);
    setDetectedViews([]);
    setCroppedViewUrls({});
    setViewConfirmations({});
    setChatHistory([]);  // Clear chat history for new project
    setLocalParameters([]);  // Clear parameters
    toast.success('Workflow reset');
  };

  const handleLogout = async () => {
    try {
      await logout();
      toast.success('Logged out successfully');
      navigate('/login');
    } catch (error) {
      toast.error('Logout failed');
      console.error('Logout error:', error);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-root)]">
      {/* Header */}
      <div className="glass sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-3 md:px-6 py-3 md:py-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center space-x-2 md:space-x-3 min-w-0">
              <button
                onClick={() => navigate('/dashboard')}
                className="p-2 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors text-[var(--text-muted)] hover:text-[var(--text-primary)] flex-shrink-0"
                title="Back to Dashboard"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="hidden md:flex w-10 h-10 bg-[var(--accent-muted)] rounded-xl items-center justify-center flex-shrink-0">
                <Sparkles className="w-5 h-5 text-[var(--accent)]" />
              </div>
              <div className="min-w-0">
                <h1 className="text-base md:text-xl font-bold text-gradient-amber truncate" style={{ fontFamily: 'var(--font-heading)' }}>
                  ForgeCadNeo
                </h1>
                <p className="hidden md:block text-xs text-[var(--text-muted)]">
                  AI-Assisted CAD Reconstruction
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 md:gap-3 flex-shrink-0">
              {/* Tour button — always visible when in editor */}
              {currentStep === 'hybrid_preview' && (
                <WalkthroughTrigger onClick={walkthrough.open} />
              )}
              {currentStep !== 'upload' && (
                <button
                  onClick={handleReset}
                  className="p-2 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors text-[var(--text-muted)] hover:text-[var(--text-primary)] md:hidden"
                  title="Reset Workflow"
                >
                  <Undo2 className="w-4 h-4" />
                </button>
              )}
              {currentStep !== 'upload' && (
                <Button variant="ghost" size="sm" onClick={handleReset} className="hidden md:flex">
                  Reset Workflow
                </Button>
              )}
              <button
                onClick={() => navigate('/profile')}
                className="p-2 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                title="Settings"
              >
                <Settings className="w-4 h-4 md:w-5 md:h-5" />
              </button>
              <div className="hidden md:flex items-center gap-3 pl-3 border-l border-[var(--border-subtle)]">
                <div className="flex items-center gap-2 text-sm">
                  <User className="w-4 h-4 text-[var(--text-muted)]" />
                  <span className="text-[var(--text-secondary)] font-medium">{user?.username || user?.email}</span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleLogout}
                  className="text-[var(--error)] hover:text-[var(--error)] hover:bg-[var(--error)]/10"
                >
                  <LogOut className="w-4 h-4 mr-1" />
                  Logout
                </Button>
              </div>
              {/* Mobile logout — icon only */}
              <button
                onClick={handleLogout}
                className="md:hidden p-2 rounded-lg hover:bg-[var(--error)]/10 transition-colors text-[var(--text-muted)] hover:text-[var(--error)]"
                title="Logout"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-3 md:px-6 py-4 md:py-8">
        {/* Step Progress */}
        {currentStep !== 'upload' && (
          <StepProgress steps={workflowSteps} currentStep={getCurrentStepNumber()} />
        )}

        {/* Main Content */}
        <AnimatePresence mode="wait">
          {/* STEP 1: Upload */}
          {currentStep === 'upload' && (
            <motion.div
              key="upload"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-8"
            >
              <div className="text-center space-y-4 mb-12">
                <motion.div
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ delay: 0.2 }}
                >
                  <h2 className="text-4xl font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
                    Transform Drawings into 3D Models
                  </h2>
                  <p className="text-lg text-[var(--text-muted)] mt-2">
                    Upload your engineering drawing to get started
                  </p>
                </motion.div>
              </div>
              <Suspense fallback={<div className="flex items-center justify-center p-12"><div className="w-8 h-8 border-4 border-[var(--accent)] border-t-transparent rounded-full animate-spin" /></div>}>
                <ModernDrawingUploader onDrawingProcessed={handleDrawingProcessed} />
              </Suspense>

              {/* Workflow Mode Selection - Shows after perspective correction */}
              {showWorkflowSelection && uploadedFile && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mt-8"
                >
                  <Card>
                    <div className="p-6">
                      <h3 className="text-xl font-bold text-[var(--text-primary)] mb-4 flex items-center gap-2" style={{ fontFamily: 'var(--font-heading)' }}>
                        <Sparkles className="w-5 h-5 text-[var(--accent)]" />
                        Choose Your Workflow
                      </h3>

                      {/* Preview of processed image */}
                      {uploadedImagePreview && (
                        <div className="mb-6 bg-[var(--bg-elevated)] rounded-xl p-4">
                          <p className="text-sm text-[var(--text-muted)] mb-2 font-medium">Your processed drawing:</p>
                          <img
                            src={uploadedImagePreview}
                            alt="Processed drawing"
                            className="max-h-48 mx-auto rounded-lg border-2 border-[var(--border-default)]"
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* HYBRID - RECOMMENDED */}
                        <div
                          className="p-5 bg-[var(--bg-surface)] rounded-xl border-2 border-[var(--accent)]/30 hover:border-[var(--accent)]/60 cursor-pointer transition-all hover:shadow-lg hover:shadow-[var(--accent-glow)]/20 group relative"
                          onClick={handleHybridGenerate}
                        >
                          <div className="absolute -top-3 -right-3 bg-[var(--success)] text-[var(--bg-root)] text-xs font-bold px-3 py-1 rounded-full" style={{ fontFamily: 'var(--font-heading)' }}>
                            RECOMMENDED
                          </div>
                          <div className="flex items-center gap-3 mb-3">
                            <div className="w-12 h-12 bg-[var(--accent-muted)] rounded-xl flex items-center justify-center group-hover:bg-[var(--accent-subtle)] transition">
                              <Sparkles className="w-6 h-6 text-[var(--accent)]" />
                            </div>
                            <div>
                              <h5 className="font-bold text-lg text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>AI Direct (NeoCad-Style)</h5>
                              <span className="text-xs text-[var(--accent)] font-medium">Fastest & Most Reliable</span>
                            </div>
                          </div>
                          <p className="text-sm text-[var(--text-muted)] mb-3">
                            AI analyzes your drawing and generates OpenSCAD code directly.
                            No intermediate steps - just upload and get your 3D model.
                          </p>

                          {/* Model Selector */}
                          <div
                            className="mb-3 p-2 bg-[var(--bg-elevated)] rounded-lg border border-[var(--border-subtle)]"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <label htmlFor="workflow-model-select" className="text-xs font-medium text-[var(--text-muted)] block mb-1" style={{ fontFamily: 'var(--font-mono)' }}>AI Model:</label>
                            <select
                              id="workflow-model-select"
                              value={selectedModel}
                              onChange={handleModelChange}
                              className="w-full text-sm px-2 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg focus:ring-2 focus:ring-[var(--accent)]/30 text-[var(--text-secondary)] focus:border-[var(--border-focus)]"
                            >
                              {availableModels.length > 0 ? (
                                availableModels.map((model) => (
                                  <option
                                    key={model.id}
                                    value={model.id}
                                    disabled={!model.available || !model.supports_vision}
                                    style={model.locked ? { color: 'var(--text-subtle)' } : undefined}
                                  >
                                    {modelOptionLabel(model)}{!model.available ? ' (API key not set)' : ''}
                                  </option>
                                ))
                              ) : (
                                <option value="claude-sonnet-4.6">Claude Sonnet 4.6 (default)</option>
                              )}
                            </select>
                          </div>

                          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                            <CheckCircle className="w-4 h-4 text-[var(--success)]" />
                            <span>1-click generation</span>
                            <CheckCircle className="w-4 h-4 text-[var(--success)] ml-2" />
                            <span>Editable code</span>
                          </div>
                        </div>

                        {/* LEGACY - For complex cases */}
                        <div
                          className="p-5 bg-[var(--bg-surface)] rounded-xl border-2 border-[var(--border-default)] hover:border-[var(--border-strong)] cursor-pointer transition-all hover:shadow-lg group"
                          onClick={handleStartLegacyWorkflow}
                        >
                          <div className="flex items-center gap-3 mb-3">
                            <div className="w-12 h-12 bg-[var(--bg-elevated)] rounded-xl flex items-center justify-center group-hover:bg-[var(--bg-card)] transition">
                              <Layers className="w-6 h-6 text-[var(--text-muted)]" />
                            </div>
                            <div>
                              <h5 className="font-bold text-lg text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>7-Step Workflow</h5>
                              <span className="text-xs text-[var(--text-muted)] font-medium">Manual review at each step</span>
                            </div>
                          </div>
                          <p className="text-sm text-[var(--text-muted)] mb-3">
                            Traditional CAD workflow: crop views, extract dimensions,
                            build sketches, confirm feature tree, generate model.
                          </p>
                          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                            <Settings className="w-4 h-4 text-[var(--text-subtle)]" />
                            <span>Full control</span>
                            <GitBranch className="w-4 h-4 text-[var(--text-subtle)] ml-2" />
                            <span>Step-by-step</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </Card>
                </motion.div>
              )}
            </motion.div>
          )}

          {/* HYBRID: Generating (Cinematic Loader) */}
          {currentStep === 'hybrid_generating' && (
            <motion.div
              key="hybrid-generating"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-center justify-center py-8"
            >
              <GenerationLoader />
            </motion.div>
          )}

          {/* HYBRID: Preview & Edit - Tabbed Side Panel Layout */}
          {currentStep === 'hybrid_preview' && (
            <motion.div
              key="hybrid-preview"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="h-[calc(100vh-140px)] md:min-h-[600px] flex flex-col relative"
            >
              {/* Header */}
              <div className="flex items-center justify-between mb-2 md:mb-3 px-1 gap-2 flex-shrink-0 md:mt-6">
                <div className="flex items-center space-x-2 md:space-x-3 min-w-0">
                  <div className="hidden md:flex w-10 h-10 bg-[var(--accent-muted)] rounded-xl items-center justify-center flex-shrink-0">
                    <Sparkles className="w-5 h-5 text-[var(--accent)]" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base md:text-xl font-bold text-[var(--text-primary)] truncate" style={{ fontFamily: 'var(--font-heading)' }}>
                      Model Editor
                    </h3>
                    <p className="text-sm text-[var(--text-muted)] hidden md:block">
                      Refine, analyze & export your 3D model
                    </p>
                  </div>
                </div>
                <div className="flex gap-1.5 md:gap-2 flex-shrink-0 items-center" data-tour="export">

                  {/* Panel toggle (desktop only) */}
                  <button
                    onClick={() => setSidePanelOpen(!sidePanelOpen)}
                    className="hidden md:flex p-2 text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.05] rounded-lg transition-colors"
                    title={sidePanelOpen ? 'Hide panel' : 'Show panel'}
                  >
                    {sidePanelOpen ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
                  </button>

                  <Button variant="ghost" size="sm" onClick={handleReset}>
                    <span className="hidden md:inline">New Project</span>
                    <span className="md:hidden text-xs">New</span>
                  </Button>

                  {/* SCAD download */}
                  {hybridSessionId && (
                    <a
                      href={hybridAPI.getScadUrl(hybridSessionId)}
                      download
                      className="hidden md:flex px-3 py-2 bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-secondary)] items-center gap-2 transition-colors"
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      .scad
                    </a>
                  )}

                  {/* STEP export */}
                  <button
                    onClick={handleHybridExportStep}
                    className="hidden md:flex px-3 py-2 bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-secondary)] items-center gap-2 transition-colors"
                  >
                    Export STEP
                  </button>
                  <button
                    onClick={handleHybridExportStep}
                    className="md:hidden p-2 bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-secondary)] transition-colors"
                    title="Export STEP"
                  >
                    <Download className="w-4 h-4" />
                  </button>

                  {/* STL download */}
                  {stlBlobUrl && (
                    <a
                      href={stlBlobUrl}
                      download="model.stl"
                      className="p-2 md:px-4 md:py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] rounded-lg md:rounded-xl text-sm font-semibold hover:shadow-lg shadow-[var(--accent-glow)]/40 transition-all flex items-center gap-2"
                      style={{ fontFamily: 'var(--font-heading)' }}
                    >
                      <Download className="w-4 h-4" />
                      <span className="hidden md:inline">Download STL</span>
                    </a>
                  )}
                </div>
              </div>

              {/* Main layout: Viewer + Side Panel */}
              <div className="flex-1 flex overflow-hidden relative min-h-0 rounded-xl border border-[var(--border-subtle)]">
                {/* 3D Viewer — takes remaining space */}
                <div className="flex-1 relative bg-gradient-to-br from-gray-900 to-gray-800" data-tour="viewer">
                  {/* Keep STLViewer mounted to preserve WebGL context */}
                  {stlBlobUrl && (
                    <STLViewer
                      stlUrl={stlBlobUrl}
                      showGrid={true}
                      showAxes={true}
                      onGeometryLoaded={setCurrentGeometry}
                      parameters={localParameters}
                    />
                  )}
                  {isCompiling && (
                    <div className="absolute inset-0 flex items-center justify-center text-gray-400 z-10 bg-black/40 backdrop-blur-sm">
                      <div className="text-center">
                        <div className="animate-spin w-10 h-10 border-4 border-green-500 border-t-transparent rounded-full mx-auto mb-3"></div>
                        <p>Compiling 3D model...</p>
                      </div>
                    </div>
                  )}
                  {!stlBlobUrl && !isCompiling && scadError && (
                    <div className="absolute inset-0 flex items-center justify-center text-gray-400 p-6">
                      <div className="text-center max-w-md">
                        <AlertCircle className="w-12 h-12 mx-auto mb-3 text-[var(--error)]" />
                        <h4 className="text-lg font-medium text-[var(--error)] mb-2">OpenSCAD Error</h4>
                        <div className="bg-black/50 text-red-300 p-3 rounded-lg text-xs font-mono text-left mb-4 max-h-32 overflow-auto">
                          {scadError.message || 'Unknown compilation error'}
                        </div>
                        <button
                          onClick={() => {
                            handleChatMessage('Fix this error and regenerate the model', {
                              errorMessage: scadError.message
                            });
                          }}
                          disabled={isChatLoading}
                          className="px-4 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] rounded-lg text-sm font-medium hover:shadow-lg transition-all flex items-center gap-2 mx-auto disabled:opacity-50"
                        >
                          {isChatLoading ? (
                            <>
                              <div className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
                              Fixing...
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-4 h-4" />
                              Fix with AI
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                  {!stlBlobUrl && !isCompiling && !scadError && (
                    <div className="absolute inset-0 flex items-center justify-center text-gray-400">
                      <div className="text-center">
                        <AlertCircle className="w-10 h-10 mx-auto mb-2 opacity-50" />
                        <p>No preview available</p>
                        <p className="text-xs text-[var(--text-muted)] mt-1">Generate a model first</p>
                      </div>
                    </div>
                  )}

                  {/* Floating Edit Tools (left side) */}
                  {stlBlobUrl && (
                    <FloatingEditPanel
                      stlBlob={scadOutput}
                      onModelUpdated={(url) => {
                        // When model is edited via CAD operations, update the STL viewer
                        setStlBlobUrl(url);
                        setHybridStlUrl(url);
                      }}
                    />
                  )}

                  {/* VersionTimeline overlay at bottom of viewer */}
                  {snapshots.length > 0 && (
                    <div className="absolute bottom-0 left-0 right-0 z-10" data-tour="timeline">
                      <VersionTimeline snapshots={snapshots} currentIndex={currentSnapshotIndex} onRestore={restoreSnapshot} />
                    </div>
                  )}
                </div>

                {/* Side panel (desktop only) — 380px, toggleable */}
                {sidePanelOpen && !isMobile && (
                  <div className="w-[380px] border-l border-[var(--border-subtle)] flex flex-col overflow-hidden bg-[var(--bg-root)]">
                    {/* Tab bar */}
                    <div className="flex border-b border-[var(--border-subtle)] flex-shrink-0">
                      {[
                        { id: 'chat' as const, label: 'Chat', icon: MessageSquare, tour: 'chat-tab' },
                        { id: 'params' as const, label: 'Params', icon: Sliders, tour: 'params-tab' },
                        { id: 'code' as const, label: 'Code', icon: Code2, tour: 'code-tab' },
                        { id: 'analysis' as const, label: 'Analysis', icon: BarChart3, tour: undefined },
                        ...(uploadedImagePreview ? [{ id: 'reference' as const, label: 'Ref', icon: Image, tour: undefined }] : []),
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          onClick={() => setSidePanel(tab.id)}
                          data-tour={tab.tour}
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

                    {/* Tab content */}
                    <div className="flex-1 overflow-hidden flex flex-col min-h-0">
                      {sidePanel === 'chat' && (
                        <div className="flex-1 flex flex-col min-h-0">
                          {/* Reference Crops Section (collapsible) */}
                          {referenceCrops.length > 0 && (
                            <details className="border-b border-[var(--border-subtle)] flex-shrink-0">
                              <summary className="p-2.5 cursor-pointer flex items-center gap-2 hover:bg-[var(--bg-elevated)] transition-colors text-xs text-[var(--text-muted)]">
                                <Crop className="w-3.5 h-3.5" />
                                Reference Crops ({referenceCrops.length})
                              </summary>
                              <div className="p-2 pt-0 grid grid-cols-4 gap-1.5">
                                {referenceCrops.map((crop) => (
                                  <div
                                    key={crop.id}
                                    className="relative group aspect-square bg-[var(--bg-elevated)] rounded-lg border border-[var(--border-default)] overflow-hidden"
                                  >
                                    <img
                                      src={hybridAPI.getCropUrl(hybridSessionId || '', crop.id)}
                                      alt={crop.name}
                                      className="w-full h-full object-cover"
                                    />
                                    <button
                                      onClick={() => handleCropDelete(crop.id)}
                                      className="absolute top-0.5 right-0.5 p-0.5 bg-red-500 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                                      title="Remove crop"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                    <div className="absolute bottom-0 left-0 right-0 bg-black/60 px-1 py-0.5 text-[10px] text-white truncate">
                                      {crop.name}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </details>
                          )}

                          {/* Upload Crops Button */}
                          <div className="flex-shrink-0 px-2.5 py-2 border-b border-[var(--border-subtle)]">
                            <label className="flex items-center justify-center gap-1.5 px-2 py-1.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-xs font-medium rounded-lg cursor-pointer transition-colors">
                              <ImagePlus className="w-3.5 h-3.5" />
                              Add Reference Images
                              <input
                                type="file"
                                accept="image/*"
                                multiple
                                className="hidden"
                                onChange={(e) => handleCropUpload(e.target.files)}
                              />
                            </label>
                          </div>

                          {/* Chat */}
                          <div className="flex-1 min-h-0">
                            <ChatRefinement
                              chatHistory={chatHistory}
                              onSendMessage={handleChatMessage}
                              onUndo={handleUndo}
                              canUndo={canUndo}
                              isLoading={isChatLoading}
                              disabled={isCompiling}
                              availableCrops={referenceCrops.map(crop => ({
                                id: crop.id,
                                type: crop.name,
                                url: hybridAPI.getCropUrl(hybridSessionId || '', crop.id),
                              }))}
                              errorMessage={scadError?.message}
                              sessionId={hybridSessionId || undefined}
                            />
                          </div>
                        </div>
                      )}

                      {sidePanel === 'params' && (
                        <ParameterSliders
                          parameters={localParameters}
                          onChange={handleParameterChange}
                          onPreview={handleParameterPreview}
                          onCommit={handleParameterCommit}
                          onReset={handleResetParameters}
                          disabled={false}
                          isPreviewing={isCompiling}
                        />
                      )}

                      {sidePanel === 'code' && (
                        <div className="flex-1 overflow-hidden flex flex-col min-h-0">
                          <CodeEditor
                            code={isCodeEditing ? editableCode : (scadCode || '')}
                            onCodeChange={(code) => {
                              setEditableCode(code);
                              setIsCodeEditing(true);
                            }}
                            onCompile={async (code) => {
                              setEditableCode(code);
                              setIsCodeEditing(true);
                              await compileScad(code);
                              setScadCode(code);
                              setIsCodeEditing(false);
                            }}
                            error={scadError ? { message: scadError.message } : undefined}
                          />
                        </div>
                      )}

                      {sidePanel === 'analysis' && (
                        <div className="flex-1 overflow-auto">
                          <ModelAnalysis geometry={currentGeometry} />
                        </div>
                      )}

                      {sidePanel === 'reference' && uploadedImagePreview && (
                        <div className="flex-1 overflow-auto p-3">
                          <div className="bg-[var(--bg-elevated)] rounded-lg p-2 border border-[var(--border-subtle)]">
                            <ImageMagnifier
                              src={uploadedImagePreview}
                              alt="Reference drawing"
                              magnifierHeight={250}
                              magnifierWidth={250}
                              zoomLevel={3}
                              className="w-full"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* mobile FAB moved outside this motion.div — see below */}
            </motion.div>
          )}

          {/* STEP 2: Crop Views */}
          {currentStep === 'step2_confirm_views' && (
            <motion.div
              key="crop"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
            >
              <Card>
                <div className="p-6">
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center space-x-3">
                      <div className="w-12 h-12 bg-[var(--bg-elevated)] rounded-lg flex items-center justify-center">
                        <Scan className="w-6 h-6 text-[var(--accent)]" />
                      </div>
                      <div>
                        <h3 className="text-2xl font-bold text-[var(--text-primary)]">
                          Manually Crop & Label Views
                        </h3>
                        <p className="text-[var(--text-muted)]">
                          Draw bounding boxes around each view
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="primary"
                      size="lg"
                      icon={Plus}
                      onClick={handleAddNewView}
                    >
                      Add View
                    </Button>
                  </div>

                  <div className="bg-[var(--bg-elevated)]/50 border-l-4 border-[var(--accent)] p-4 rounded-lg mb-6">
                    <p className="text-[var(--text-secondary)] font-semibold">
                      📐 Instructions: Click "Add View" to manually crop each view
                      (front, top, side, etc.) from your scanned drawing.
                    </p>
                    <p className="text-[var(--text-muted)] text-sm mt-2">
                      For each view: Draw a bounding box around it → Select the view
                      type from dropdown → Confirm
                    </p>
                  </div>

                  {/* Show the scanned/processed image */}
                  {annotatedImageUrl && detectedViews.length === 0 && (
                    <div className="bg-[var(--bg-elevated)]/50 rounded-xl p-6 border-2 border-[var(--border-default)] mb-6">
                      <h4 className="font-bold text-lg text-[var(--text-secondary)] mb-4">
                        Your Scanned Drawing:
                      </h4>
                      <img
                        src={annotatedImageUrl}
                        alt="Scanned drawing"
                        className="w-full rounded-lg shadow-lg border-2 border-[var(--border-strong)]"
                      />
                      <p className="text-sm text-[var(--text-muted)] mt-4 text-center">
                        👆 Click "Add View" above to start cropping views from this
                        image
                      </p>
                    </div>
                  )}

                  {/* Scanned image (when views exist) */}
                  {detectedViews.length > 0 && annotatedImageUrl && (
                    <div className="bg-[var(--bg-elevated)]/50 rounded-xl p-6 border-2 border-[var(--border-default)] mb-6">
                      <h4 className="font-bold text-lg text-[var(--text-secondary)] mb-4">
                        Your Scanned Drawing:
                      </h4>
                      <img
                        src={annotatedImageUrl}
                        alt="Scanned drawing"
                        className="w-full rounded-lg shadow-lg border-2 border-[var(--border-strong)]"
                      />
                    </div>
                  )}

                  {/* Views Gallery */}
                  {detectedViews.length > 0 && (
                    <div className="space-y-6">
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {detectedViews.map((view) => (
                          <div
                            key={view.id}
                            className={`p-4 rounded-xl border-2 transition-all ${
                              viewConfirmations[view.id]
                                ? 'border-[var(--accent)] bg-[var(--accent-muted)]'
                                : 'border-[var(--border-default)] bg-[var(--bg-surface)]'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-3">
                              <div className="flex-1">
                                <div className="flex items-center gap-2 mb-1">
                                  <h5 className="font-bold text-lg capitalize">
                                    {view.type}
                                  </h5>
                                  <span className="text-xs bg-[var(--accent-muted)] text-[var(--accent)] px-2 py-1 rounded-full font-medium">
                                    Manual
                                  </span>
                                </div>
                                <p className="text-sm text-[var(--text-muted)]">
                                  Manually cropped view
                                </p>
                              </div>
                              <input
                                type="checkbox"
                                checked={viewConfirmations[view.id] || false}
                                onChange={() => toggleViewConfirmation(view.id)}
                                className="w-6 h-6 text-green-600 rounded focus:ring-2 focus:ring-green-500"
                              />
                            </div>

                            {croppedViewUrls[view.id] && (
                              <div className="relative group cursor-pointer" onClick={() => setSelectedViewForModal(view.id)}>
                                <img
                                  src={croppedViewUrls[view.id]}
                                  alt={`${view.type} view`}
                                  className="w-full rounded-lg shadow-md border border-[var(--border-default)] group-hover:opacity-90 transition"
                                />
                                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition flex items-center justify-center opacity-0 group-hover:opacity-100 rounded-lg">
                                  <span className="text-white text-sm font-bold bg-black/60 px-3 py-1 rounded">
                                    🔍 Click to enlarge
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>

                      <Button
                        variant="success"
                        size="lg"
                        onClick={handleConfirmAndContinue}
                        disabled={
                          Object.values(viewConfirmations).filter(Boolean).length === 0
                        }
                        className="w-full"
                      >
                        Confirm & Continue →
                      </Button>
                    </div>
                  )}
                </div>
              </Card>

              {/* Manual Crop Modal */}
              {isManualCropMode && annotatedImageUrl && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                  <div className="bg-[var(--bg-surface)] rounded-2xl shadow-2xl max-w-6xl w-full max-h-[90vh] overflow-auto">
                    <div className="p-6">
                      <h3 className="text-2xl font-bold text-[var(--text-primary)] mb-4">
                        Crop Views
                      </h3>
                      <ManualViewCropper
                        imageUrl={annotatedImageUrl}
                        onBatchCropComplete={handleBatchCropComplete}
                        onCropComplete={() => {}}
                        onCancel={() => setIsManualCropMode(false)}
                        batchMode={true}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* View Enlargement Modal */}
              {selectedViewForModal && croppedViewUrls[selectedViewForModal] && (
                <div
                  className="fixed inset-0 bg-black/90 backdrop-blur-sm flex items-center justify-center z-50 p-8"
                  onClick={() => setSelectedViewForModal(null)}
                >
                  <div
                    className="bg-[var(--bg-surface)] rounded-2xl max-w-5xl max-h-[90vh] overflow-hidden flex flex-col shadow-2xl"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex justify-between items-center p-6 border-b border-[var(--border-default)] bg-[var(--bg-elevated)]">
                      <div>
                        <h3 className="text-2xl font-bold capitalize text-[var(--text-primary)]">
                          {detectedViews.find((v) => v.id === selectedViewForModal)?.type} View
                        </h3>
                        <p className="text-sm text-[var(--text-muted)] mt-1">
                          View ID: {selectedViewForModal}
                        </p>
                      </div>
                      <button
                        onClick={() => setSelectedViewForModal(null)}
                        className="text-4xl text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition"
                      >
                        ×
                      </button>
                    </div>
                    <div className="overflow-auto p-6 bg-[var(--bg-surface)] flex items-center justify-center">
                      <img
                        src={croppedViewUrls[selectedViewForModal]}
                        alt="Enlarged view"
                        className="max-w-full max-h-[70vh] rounded-lg shadow-xl border-2 border-[var(--border-strong)]"
                      />
                    </div>
                    <div className="p-6 border-t border-[var(--border-default)] bg-[var(--bg-surface)] flex items-center justify-between">
                      <div className="text-sm text-[var(--text-muted)]">
                        💡 This is the cropped view that will be analyzed for dimensions
                      </div>
                      <Button
                        variant="primary"
                        onClick={() => setSelectedViewForModal(null)}
                      >
                        Close
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* STEP 3: Extracting (Loading) */}
          {currentStep === 'step3_extracting' && (
            <motion.div
              key="extracting"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-center justify-center py-8"
            >
              <GenerationLoader variant="extracting-dimensions" />
            </motion.div>
          )}

          {/* STEP 3: Review Dimensions */}
          {currentStep === 'step3_review_dimensions' && (
            <motion.div
              key="dimensions"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
            >
              <Card>
                <div className="p-6">
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center space-x-3">
                      <div className="w-12 h-12 bg-[var(--bg-elevated)] rounded-lg flex items-center justify-center">
                        <Ruler className="w-6 h-6 text-[var(--accent)]" />
                      </div>
                      <div>
                        <h3 className="text-2xl font-bold text-[var(--text-primary)]">
                          Dimensions Extracted
                        </h3>
                        <p className="text-[var(--text-muted)]">
                          {Object.values(dimensionsByView).reduce(
                            (sum, dims) => sum + dims.length,
                            0
                          )}{' '}
                          dimensions found
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Dual Path Selection */}
                  <div className="bg-[var(--bg-elevated)]/50 rounded-xl p-6 mb-6 border-2 border-[var(--border-default)]">
                    <h4 className="text-lg font-bold text-[var(--text-primary)] mb-4 flex items-center gap-2">
                      <GitBranch className="w-5 h-5 text-[var(--accent)]" />
                      Choose Your Workflow Path
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Quick Generate Option */}
                      <div
                        className="p-5 bg-[var(--bg-surface)] rounded-xl border-2 border-[var(--border-default)] hover:border-[var(--border-strong)] cursor-pointer transition-all hover:shadow-lg group"
                        onClick={handleQuickGenerate}
                      >
                        <div className="flex items-center gap-3 mb-3">
                          <div className="w-10 h-10 bg-[var(--bg-elevated)] rounded-lg flex items-center justify-center group-hover:bg-[var(--bg-card)] transition">
                            <Zap className="w-5 h-5 text-[var(--accent)]" />
                          </div>
                          <div>
                            <h5 className="font-bold text-[var(--text-primary)]">Quick Generate</h5>
                            <span className="text-xs text-[var(--accent)] font-medium">Recommended for simple parts</span>
                          </div>
                        </div>
                        <p className="text-sm text-[var(--text-muted)] mb-3">
                          Automatically detect geometry and generate 3D model directly from dimensions. Best for straightforward rectangular or cylindrical parts.
                        </p>
                        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                          <CheckCircle className="w-4 h-4 text-[var(--success)]" />
                          <span>Fast processing</span>
                          <Circle className="w-4 h-4 text-[var(--text-subtle)] ml-2" />
                          <span>Auto-detection</span>
                        </div>
                      </div>

                      {/* Detailed Workflow Option */}
                      <div
                        className="p-5 bg-[var(--bg-surface)] rounded-xl border-2 border-[var(--border-default)] hover:border-[var(--border-strong)] cursor-pointer transition-all hover:shadow-lg group"
                        onClick={handleDetailedWorkflow}
                      >
                        <div className="flex items-center gap-3 mb-3">
                          <div className="w-10 h-10 bg-[var(--bg-elevated)] rounded-lg flex items-center justify-center group-hover:bg-[var(--bg-card)] transition">
                            <Settings className="w-5 h-5 text-[var(--accent)]" />
                          </div>
                          <div>
                            <h5 className="font-bold text-[var(--text-primary)]">Detailed Workflow</h5>
                            <span className="text-xs text-[var(--accent)] font-medium">For complex parts with holes/features</span>
                          </div>
                        </div>
                        <p className="text-sm text-[var(--text-muted)] mb-3">
                          Review and confirm sketches, build feature tree with proper CAD ordering (base → cuts → fillets). Essential for parts with holes or complex geometry.
                        </p>
                        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                          <Layers className="w-4 h-4 text-[var(--accent)]" />
                          <span>Sketch review</span>
                          <GitBranch className="w-4 h-4 text-[var(--accent)] ml-2" />
                          <span>Feature tree</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-6">
                    {Object.entries(dimensionsByView).map(([viewId, viewData]) => {
                      // Handle both formats: array or object with dimensions property
                      const dimensionArray = Array.isArray(viewData)
                        ? viewData
                        : (viewData as any)?.dimensions || [];

                      return (
                        <div
                          key={viewId}
                          className="p-6 bg-[var(--bg-surface)] rounded-xl border-2 border-[var(--border-default)] shadow-lg"
                        >
                          <div className="flex items-center justify-between mb-4">
                            <h4 className="font-bold text-2xl text-[var(--text-primary)] capitalize">
                              View: {viewId}
                            </h4>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={async () => {
                                  const sessionId = useWorkflowStore.getState().sessionId;
    if (!sessionId) return;
                                  try {
                                    toast.loading('Re-extracting dimensions...', { id: 're-extract' });
                                    const result = await correctFlowAPI.step3ExtractDimensions(sessionId);
                                    if (result.dimensions_by_view[viewId]) {
                                      setDimensionsByView({
                                        ...dimensionsByView,
                                        [viewId]: result.dimensions_by_view[viewId],
                                      });
                                    }
                                    toast.dismiss('re-extract');
                                    toast.success('Dimensions re-extracted!');
                                  } catch (err: any) {
                                    toast.dismiss('re-extract');
                                    toast.error(err.message || 'Re-extraction failed');
                                  }
                                }}
                                className="px-3 py-1.5 bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-default)] rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--accent)] transition-all flex items-center gap-1.5"
                                title="Re-extract dimensions with AI"
                              >
                                <Brain className="w-3.5 h-3.5" />
                                Re-extract
                              </button>
                              <button
                                onClick={() => {
                                  setShowAddDimension(showAddDimension === viewId ? null : viewId);
                                  setNewDimValue(0);
                                  setNewDimType('linear');
                                  setNewDimSymbol('');
                                }}
                                className="px-3 py-1.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] rounded-lg text-xs font-bold transition-all flex items-center gap-1.5"
                                title="Add dimension manually"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                Add
                              </button>
                            </div>
                          </div>

                          {/* Add dimension form */}
                          {showAddDimension === viewId && (
                            <div className="mb-4 p-4 bg-[var(--bg-elevated)] rounded-lg border border-[var(--accent)]/30">
                              <h5 className="text-sm font-semibold text-[var(--text-primary)] mb-3">Add Dimension Manually</h5>
                              <div className="flex items-end gap-3 flex-wrap">
                                <div>
                                  <label className="text-xs text-[var(--text-muted)] block mb-1">Type</label>
                                  <select
                                    value={newDimType}
                                    onChange={(e) => setNewDimType(e.target.value)}
                                    className="px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-lg text-sm text-[var(--text-secondary)] focus:ring-2 focus:ring-[var(--accent)]/30 focus:outline-none"
                                  >
                                    <option value="linear">Linear</option>
                                    <option value="diameter">Diameter</option>
                                    <option value="radius">Radius</option>
                                    <option value="chamfer">Chamfer</option>
                                    <option value="angle">Angle</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="text-xs text-[var(--text-muted)] block mb-1">Value</label>
                                  <input
                                    type="number"
                                    value={newDimValue}
                                    onChange={(e) => setNewDimValue(parseFloat(e.target.value) || 0)}
                                    className="px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-lg text-sm text-[var(--text-secondary)] w-28 focus:ring-2 focus:ring-[var(--accent)]/30 focus:outline-none"
                                    placeholder="e.g. 25.0"
                                  />
                                </div>
                                <div>
                                  <label className="text-xs text-[var(--text-muted)] block mb-1">Symbol</label>
                                  <input
                                    type="text"
                                    value={newDimSymbol}
                                    onChange={(e) => setNewDimSymbol(e.target.value)}
                                    className="px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-lg text-sm text-[var(--text-secondary)] w-20 focus:ring-2 focus:ring-[var(--accent)]/30 focus:outline-none"
                                    placeholder="e.g. D"
                                  />
                                </div>
                                <button
                                  onClick={() => {
                                    if (newDimValue === 0) { toast.error('Value required'); return; }
                                    addDimension(viewId, {
                                      value: newDimValue,
                                      type: newDimType,
                                      symbol: newDimSymbol || undefined,
                                    });
                                    setShowAddDimension(null);
                                    toast.success('Dimension added');
                                  }}
                                  className="px-4 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] rounded-lg text-sm font-bold transition-all"
                                >
                                  Add
                                </button>
                                <button
                                  onClick={() => setShowAddDimension(null)}
                                  className="px-4 py-2 bg-[var(--bg-surface)] hover:bg-[var(--bg-card)] border border-[var(--border-default)] rounded-lg text-sm text-[var(--text-muted)] transition-all"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Dimension overlay image */}
                          {dimensionOverlays[viewId] && (
                            <div className="mb-6">
                              <img
                                src={dimensionOverlays[viewId]}
                                alt={`Dimensions for ${viewId}`}
                                className="w-full rounded-lg shadow-xl border-2 border-[var(--border-strong)]"
                              />
                            </div>
                          )}

                          {/* Dimension cards */}
                          {dimensionArray.length > 0 ? (
                            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 mt-4">
                              {dimensionArray.map((dim: any, idx: number) => {
                                const isEditing = editingDimension?.viewId === viewId && editingDimension?.idx === idx;

                                return (
                                  <div
                                    key={idx}
                                    className="p-4 bg-[var(--bg-surface)] rounded-lg shadow-md border-2 border-[var(--border-default)] hover:border-[var(--border-strong)] transition-all relative group"
                                  >
                                    {/* Delete button */}
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        removeDimension(viewId, idx);
                                        toast.success('Dimension removed');
                                      }}
                                      className="absolute top-1.5 right-1.5 p-1 bg-[var(--error)]/10 hover:bg-[var(--error)]/20 text-[var(--error)] rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                                      title="Remove dimension"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>

                                    {isEditing ? (
                                      <div className="space-y-2">
                                        <select
                                          value={editDimType}
                                          onChange={(e) => setEditDimType(e.target.value)}
                                          className="w-full px-2 py-1 bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded text-xs text-[var(--text-secondary)]"
                                        >
                                          <option value="linear">Linear</option>
                                          <option value="diameter">Diameter</option>
                                          <option value="radius">Radius</option>
                                          <option value="chamfer">Chamfer</option>
                                          <option value="angle">Angle</option>
                                        </select>
                                        <input
                                          type="number"
                                          value={editDimValue}
                                          onChange={(e) => setEditDimValue(parseFloat(e.target.value) || 0)}
                                          className="w-full px-2 py-1 bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded text-sm text-[var(--text-secondary)]"
                                          autoFocus
                                        />
                                        <div className="flex gap-1">
                                          <button
                                            onClick={() => {
                                              updateDimension(viewId, idx, { value: editDimValue, type: editDimType });
                                              setEditingDimension(null);
                                              toast.success('Dimension updated');
                                            }}
                                            className="flex-1 px-2 py-1 bg-[var(--accent)] text-[var(--bg-root)] rounded text-xs font-bold"
                                          >
                                            Save
                                          </button>
                                          <button
                                            onClick={() => setEditingDimension(null)}
                                            className="flex-1 px-2 py-1 bg-[var(--bg-elevated)] text-[var(--text-muted)] rounded text-xs"
                                          >
                                            Cancel
                                          </button>
                                        </div>
                                      </div>
                                    ) : (
                                      <div
                                        onClick={() => {
                                          setEditingDimension({ viewId, idx });
                                          setEditDimValue(dim.value);
                                          setEditDimType(dim.type || 'linear');
                                        }}
                                        className="cursor-pointer"
                                        title="Click to edit"
                                      >
                                        <div className="text-xs font-semibold text-[var(--text-muted)] uppercase mb-1">
                                          {dim.type}
                                        </div>
                                        <div className="text-2xl font-bold text-[var(--accent)]">
                                          {dim.symbol || ''}{dim.value}
                                        </div>
                                        {(dim.tolerance || (dim.tolerance_upper && dim.tolerance_lower)) && (
                                          <div className="text-xs text-[var(--text-muted)] mt-1">
                                            +{dim.tolerance?.upper || dim.tolerance_upper || 0} / -
                                            {dim.tolerance?.lower || dim.tolerance_lower || 0}
                                          </div>
                                        )}
                                        {dim.location_hint && (
                                          <div className="text-xs text-[var(--text-muted)] mt-1 italic">
                                            {dim.location_hint}
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <p className="text-[var(--text-muted)] italic text-center py-4">
                              No dimensions detected for this view
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </Card>
            </motion.div>
          )}

          {/* STEP 3.5: Extracting Sketches (Loading) */}
          {currentStep === 'step3_5_extracting_sketches' && (
            <motion.div
              key="extracting-sketches"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-center justify-center py-8"
            >
              <GenerationLoader variant="extracting-sketches" />
            </motion.div>
          )}

          {/* STEP 3.5b: Confirm Sketches */}
          {currentStep === 'step3_5_confirm_sketches' && (
            <motion.div
              key="confirm-sketches"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
            >
              <Card>
                <div className="p-6">
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center space-x-3">
                      <div className="w-12 h-12 bg-[var(--bg-elevated)] rounded-lg flex items-center justify-center">
                        <Layers className="w-6 h-6 text-[var(--accent)]" />
                      </div>
                      <div>
                        <h3 className="text-2xl font-bold text-[var(--text-primary)]">
                          Confirm Sketches
                        </h3>
                        <p className="text-[var(--text-muted)]">
                          {Object.keys(sketchesByView).length} sketch(es) extracted from dimensions
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="success"
                      size="lg"
                      icon={ArrowRight}
                      iconPosition="right"
                      onClick={handleConfirmSketches}
                    >
                      Confirm & Build Feature Tree
                    </Button>
                  </div>

                  {/* Select All / Deselect All */}
                  <div className="mb-4 flex items-center gap-3">
                    <button
                      onClick={() => {
                        const allConfirmed: Record<string, boolean> = {};
                        Object.entries(sketchesByView).forEach(([viewId, viewData]: [string, any]) => {
                          (viewData?.sketches || []).forEach((sketch: any, idx: number) => {
                            const sketchId = sketch.sketch_id || `sketch_${viewId}_${idx}`;
                            allConfirmed[sketchId] = true;
                          });
                        });
                        setSketchConfirmations(allConfirmed);
                      }}
                      className="px-4 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] rounded-lg text-sm font-bold transition-all"
                    >
                      Select All
                    </button>
                    <button
                      onClick={() => {
                        const noneConfirmed: Record<string, boolean> = {};
                        Object.entries(sketchesByView).forEach(([viewId, viewData]: [string, any]) => {
                          (viewData?.sketches || []).forEach((sketch: any, idx: number) => {
                            const sketchId = sketch.sketch_id || `sketch_${viewId}_${idx}`;
                            noneConfirmed[sketchId] = false;
                          });
                        });
                        setSketchConfirmations(noneConfirmed);
                      }}
                      className="px-4 py-2 bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-default)] rounded-lg text-sm font-medium text-[var(--text-secondary)] transition-all"
                    >
                      Deselect All
                    </button>
                  </div>

                  {/* Model Selector for Detailed Workflow */}
                  <div className="mb-6 bg-[var(--bg-elevated)]/50 rounded-xl p-4 border-2 border-[var(--border-default)]">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-[var(--bg-elevated)] rounded-lg flex items-center justify-center">
                        <Brain className="w-5 h-5 text-[var(--accent)]" />
                      </div>
                      <div className="flex-1">
                        <label htmlFor="generation-model-select" className="block text-sm text-[var(--text-muted)] mb-1">AI Model for Generation</label>
                        <select
                          id="generation-model-select"
                          value={selectedModel}
                          onChange={handleModelChange}
                          className="w-full max-w-xs text-sm px-3 py-2 bg-[var(--bg-elevated)] border border-[var(--border-strong)] rounded-lg focus:ring-2 focus:ring-[var(--accent)] focus:border-transparent font-medium text-[var(--text-secondary)]"
                        >
                          {availableModels.length > 0 ? (
                            availableModels.map((model) => (
                              <option
                                key={model.id}
                                value={model.id}
                                disabled={!model.available || !model.supports_vision}
                                style={model.locked ? { color: 'var(--text-subtle)' } : undefined}
                              >
                                {modelOptionLabel(model)}{!model.available ? ' (API key not set)' : ''}
                              </option>
                            ))
                          ) : (
                            <option value="claude-sonnet-4.6">Claude Sonnet 4.6 (default)</option>
                          )}
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Part Type — Editable */}
                  <div className="mb-6 bg-[var(--bg-elevated)]/50 rounded-xl p-4 border-2 border-[var(--border-default)]">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-[var(--bg-elevated)] rounded-lg flex items-center justify-center">
                        <Box className="w-5 h-5 text-[var(--accent)]" />
                      </div>
                      <div className="flex-1">
                        <p className="text-sm text-[var(--text-muted)] mb-1">Part Type (used as context for AI generation)</p>
                        <input
                          type="text"
                          value={partType || ''}
                          onChange={(e) => setPartType(e.target.value)}
                          placeholder="e.g. flanged bearing housing, shaft coupling, bracket..."
                          className="w-full max-w-md px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-lg text-base font-bold text-[var(--accent)] placeholder:text-[var(--text-subtle)] placeholder:font-normal focus:ring-2 focus:ring-[var(--accent)]/30 focus:border-[var(--accent)] focus:outline-none"
                        />
                        {(!partType || partType === 'unknown') && (
                          <p className="text-xs text-[var(--text-muted)] mt-1.5">
                            Describe your part so the AI generates a more accurate model
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Sketches Grid */}
                  <div className="space-y-6">
                    {Object.entries(sketchesByView).map(([viewId, viewData]: [string, any]) => {
                      // Extract sketches from the nested structure
                      const sketchArray = viewData?.sketches || [];
                      const overlayImage = viewData?.overlay_image;
                      const viewWarnings = viewData?.warnings || [];

                      // Check if any sketch in this view is confirmed
                      const hasConfirmedSketch = sketchArray.some((s: any) =>
                        sketchConfirmations[s.sketch_id || `sketch_${viewId}`]
                      );

                      return (
                        <div
                          key={viewId}
                          className={`p-6 rounded-xl border-2 transition-all ${
                            hasConfirmedSketch
                              ? 'border-[var(--accent)] bg-[var(--accent-muted)]'
                              : 'border-[var(--border-default)] bg-[var(--bg-surface)]'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-4">
                            <div className="flex items-center gap-3">
                              <h4 className="font-bold text-xl text-[var(--text-primary)] capitalize">
                                View: {viewId}
                              </h4>
                              <span className="px-3 py-1 bg-[var(--accent-muted)] text-[var(--accent)] text-sm font-medium rounded-full">
                                {sketchArray.length} sketch{sketchArray.length !== 1 ? 'es' : ''}
                              </span>
                            </div>
                          </div>

                          {/* Overlay Image Preview */}
                          {overlayImage && (
                            <div className="mb-4">
                              <img
                                src={overlayImage.startsWith('data:') ? overlayImage : `data:image/png;base64,${overlayImage}`}
                                alt={`Sketch overlay for ${viewId}`}
                                className="w-full max-h-64 object-contain rounded-lg border-2 border-[var(--border-default)]"
                              />
                            </div>
                          )}

                          {/* View-level Warnings */}
                          {viewWarnings.length > 0 && (
                            <div className="mb-4 bg-yellow-50 border border-yellow-200 rounded-lg p-3">
                              <div className="flex items-center gap-2 text-yellow-700">
                                <AlertCircle className="w-4 h-4" />
                                <span className="text-sm font-medium">View Warnings</span>
                              </div>
                              <ul className="mt-2 text-sm text-yellow-600 list-disc list-inside">
                                {viewWarnings.map((w: string, wIdx: number) => (
                                  <li key={wIdx}>{w}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* Sketch Details */}
                          {sketchArray.map((sketch: any, idx: number) => {
                            const sketchId = sketch.sketch_id || `sketch_${viewId}_${idx}`;
                            const entities = sketch.entities || [];

                            // Count entities by type
                            const lineCount = entities.filter((e: any) => e.type === 'line' || e.entity_type === 'LINE').length;
                            const circleCount = entities.filter((e: any) => e.type === 'circle' || e.entity_type === 'CIRCLE').length;
                            const arcCount = entities.filter((e: any) => e.type === 'arc' || e.entity_type === 'ARC').length;
                            const profileCount = sketch.closed_profiles?.length || 0;

                            return (
                              <div key={idx} className="bg-[var(--bg-surface)] rounded-lg p-4 border border-[var(--border-default)] mb-3">
                                <div className="flex items-center justify-between mb-3">
                                  <div className="flex items-center gap-2">
                                    <div className="w-8 h-8 bg-[var(--bg-elevated)] rounded flex items-center justify-center">
                                      <Layers className="w-4 h-4 text-[var(--accent)]" />
                                    </div>
                                    <span className="font-medium text-[var(--text-secondary)]">
                                      {sketchId}
                                    </span>
                                    <span className="text-xs text-[var(--text-muted)]">
                                      Plane: {sketch.plane || 'XY'}
                                    </span>
                                  </div>
                                  <label className="flex items-center gap-2 cursor-pointer">
                                    <span className="text-sm text-[var(--text-muted)]">Include</span>
                                    <input
                                      type="checkbox"
                                      checked={sketchConfirmations[sketchId] || false}
                                      onChange={() => {
                                        setSketchConfirmations({
                                          ...sketchConfirmations,
                                          [sketchId]: !sketchConfirmations[sketchId]
                                        });
                                      }}
                                      className="w-5 h-5 text-green-600 rounded focus:ring-2 focus:ring-green-500"
                                    />
                                  </label>
                                </div>

                                {/* Per-sketch operation & depth controls */}
                                <div className="flex items-center gap-3 mb-3 p-3 bg-[var(--bg-elevated)] rounded-lg">
                                  <div>
                                    <label className="text-xs text-[var(--text-muted)] block mb-1">Operation</label>
                                    <select
                                      value={sketchOperations[sketchId] || 'extrude'}
                                      onChange={(e) => setSketchOperations(prev => ({ ...prev, [sketchId]: e.target.value }))}
                                      className="px-3 py-1.5 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-lg text-sm text-[var(--text-secondary)] focus:ring-2 focus:ring-[var(--accent)]/30 focus:outline-none"
                                    >
                                      <option value="extrude">Extrude (Add)</option>
                                      <option value="cut">Cut (Remove)</option>
                                      <option value="revolve">Revolve</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="text-xs text-[var(--text-muted)] block mb-1">Depth (mm)</label>
                                    <input
                                      type="number"
                                      value={sketchDepths[sketchId] ?? (dimensionsByView[viewId]?.[0]?.value || 50)}
                                      onChange={(e) => setSketchDepths(prev => ({ ...prev, [sketchId]: parseFloat(e.target.value) || 0 }))}
                                      className="px-3 py-1.5 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-lg text-sm text-[var(--text-secondary)] w-24 focus:ring-2 focus:ring-[var(--accent)]/30 focus:outline-none"
                                      min={0}
                                      step={0.5}
                                    />
                                  </div>
                                </div>

                                {/* Entity Summary */}
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                  <div className="p-3 bg-[var(--bg-elevated)] rounded-lg">
                                    <p className="text-xs text-[var(--text-muted)]">Lines</p>
                                    <p className="text-lg font-bold text-blue-400">{lineCount}</p>
                                  </div>
                                  <div className="p-3 bg-[var(--bg-elevated)] rounded-lg">
                                    <p className="text-xs text-[var(--text-muted)]">Circles</p>
                                    <p className="text-lg font-bold text-pink-400">{circleCount}</p>
                                  </div>
                                  <div className="p-3 bg-[var(--bg-elevated)] rounded-lg">
                                    <p className="text-xs text-[var(--text-muted)]">Arcs</p>
                                    <p className="text-lg font-bold text-purple-400">{arcCount}</p>
                                  </div>
                                  <div className="p-3 bg-[var(--bg-elevated)] rounded-lg">
                                    <p className="text-xs text-[var(--text-muted)]">Profiles</p>
                                    <p className="text-lg font-bold text-green-400">{profileCount}</p>
                                  </div>
                                </div>

                                {/* Show entity details if available */}
                                {entities.length > 0 && (
                                  <div className="mt-3 text-xs text-[var(--text-muted)]">
                                    Total entities: {entities.length}
                                  </div>
                                )}

                                {/* Sketch-level Warnings */}
                                {sketch.warnings && sketch.warnings.length > 0 && (
                                  <div className="mt-3 bg-yellow-50 border border-yellow-200 rounded-lg p-3">
                                    <div className="flex items-center gap-2 text-yellow-700">
                                      <AlertCircle className="w-4 h-4" />
                                      <span className="text-sm font-medium">Warnings</span>
                                    </div>
                                    <ul className="mt-2 text-sm text-yellow-600 list-disc list-inside">
                                      {sketch.warnings.map((w: string, wIdx: number) => (
                                        <li key={wIdx}>{w}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                              </div>
                            );
                          })}

                          {sketchArray.length === 0 && (
                            <div className="text-center py-6 bg-[var(--bg-elevated)] rounded-lg">
                              <p className="text-[var(--text-muted)]">No sketches extracted for this view</p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {Object.keys(sketchesByView).length === 0 && (
                    <div className="text-center py-12 bg-[var(--bg-elevated)] rounded-xl">
                      <AlertCircle className="w-12 h-12 text-[var(--text-subtle)] mx-auto mb-4" />
                      <p className="text-[var(--text-muted)]">No sketches were extracted.</p>
                      <Button
                        variant="primary"
                        className="mt-4"
                        onClick={handleQuickGenerate}
                      >
                        Try Quick Generate Instead
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            </motion.div>
          )}

          {/* STEP 4: Building Feature Tree (Loading) */}
          {currentStep === 'step4_building_feature_tree' && (
            <motion.div
              key="building-feature-tree"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-center justify-center py-8"
            >
              <GenerationLoader variant="building-feature-tree" />
            </motion.div>
          )}

          {/* STEP 4: Interpreting (Legacy) */}
          {currentStep === 'step4_interpreting' && (
            <motion.div
              key="interpreting"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-center justify-center py-8"
            >
              <GenerationLoader variant="interpreting" />
            </motion.div>
          )}

          {/* STEP 5: Generating */}
          {currentStep === 'step5_generating' && (
            <motion.div
              key="generating"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-center justify-center py-8"
            >
              <GenerationLoader variant="generating-3d" />
            </motion.div>
          )}

          {/* STEP 6: Edit/Preview */}
          {currentStep === 'step6_editing' && (
            <motion.div
              key="editing"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <Card>
                <div className="p-6">
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center space-x-3">
                      <div className="w-12 h-12 bg-[var(--bg-elevated)] rounded-lg flex items-center justify-center">
                        <Edit3 className="w-6 h-6 text-[var(--accent)]" />
                      </div>
                      <div>
                        <h3 className="text-2xl font-bold text-[var(--text-primary)]">
                          3D Model Generated!
                        </h3>
                        <p className="text-[var(--text-muted)]">
                          Basic skeleton created. You can now export.
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="success"
                      size="lg"
                      icon={Download}
                      iconPosition="right"
                      onClick={handleStep7Export}
                    >
                      Export CAD Files
                    </Button>
                  </div>

                  {/* Warnings */}
                  {warnings.length > 0 && (
                    <div className="mb-6 bg-yellow-50 border-2 border-yellow-300 rounded-xl p-4">
                      <h4 className="font-bold text-yellow-800 mb-2 flex items-center gap-2">
                        <span>⚠️</span> Warnings:
                      </h4>
                      <ul className="list-disc list-inside text-yellow-700 text-sm space-y-1">
                        {warnings.map((w, idx) => (
                          <li key={idx}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Side-by-side: Original Drawing + 3D Preview */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Original Drawing */}
                    <div className="bg-[var(--bg-elevated)]/50 rounded-xl p-6 border-2 border-[var(--border-default)]">
                      <h4 className="font-bold text-lg text-[var(--text-secondary)] mb-4">
                        Original Drawing
                      </h4>
                      {uploadedImagePreview && (
                        <img
                          src={uploadedImagePreview}
                          alt="Original drawing"
                          className="w-full rounded-lg shadow-lg border-2 border-[var(--border-strong)]"
                        />
                      )}
                    </div>

                    {/* 3D Model Preview */}
                    <div className="bg-[var(--bg-elevated)]/50 rounded-xl p-6 border-2 border-[var(--border-default)]">
                      <div className="flex items-center justify-between mb-4">
                        <h4 className="font-bold text-lg text-[var(--text-secondary)]">
                          Generated 3D Model
                        </h4>
                        {skeletonPreviewUrl && (
                          <a
                            href={skeletonPreviewUrl}
                            download
                            className="px-4 py-2 bg-blue-600 text-white text-sm font-bold rounded-lg hover:bg-blue-700 transition shadow-md"
                          >
                            📥 Download STEP
                          </a>
                        )}
                      </div>

                      {skeletonStlUrl ? (
                        <div className="space-y-3">
                          <div className="rounded-lg overflow-hidden border-2 border-[var(--border-default)] bg-gray-900">
                            <STLViewer
                              stlUrl={skeletonStlUrl}
                              showGrid={true}
                              showAxes={true}
                            />
                          </div>
                          <div className="bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-lg p-3">
                            <p className="text-xs text-[var(--text-muted)]">
                              <strong>⚠️ Preview Only:</strong> This is a
                              tessellated mesh. Download the STEP file for
                              manufacturing-grade precision.
                            </p>
                          </div>
                        </div>
                      ) : skeletonPreviewUrl ? (
                        <div className="space-y-4">
                          <div className="flex items-center justify-center h-64 bg-[var(--bg-elevated)] rounded-lg border-2 border-[var(--border-default)]">
                            <div className="text-center">
                              <div className="text-6xl mb-4">🎯</div>
                              <p className="text-[var(--text-secondary)] font-semibold mb-2">
                                3D Model Generated Successfully!
                              </p>
                              <p className="text-sm text-[var(--text-muted)]">
                                STEP file created with your dimensions
                              </p>
                            </div>
                          </div>
                          <div className="bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-lg p-3">
                            <p className="text-xs text-[var(--text-muted)]">
                              💡 <strong>Note:</strong> STL preview not available.
                              Download STEP file to view in CAD software.
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-center h-64 bg-[var(--bg-elevated)] rounded-lg">
                          <p className="text-[var(--text-muted)]">Generating 3D model...</p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </Card>
            </motion.div>
          )}

          {/* STEP 7: Export/Completed */}
          {(currentStep === 'step7_exporting' ||
            currentStep === 'completed') && (
            <motion.div
              key="export"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <Card gradient>
                <div className="p-8 text-center">
                  <motion.div
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 200 }}
                    className="w-20 h-20 bg-gradient-to-br from-green-500 to-emerald-600 rounded-full flex items-center justify-center mx-auto mb-6"
                  >
                    <Download className="w-10 h-10 text-white" />
                  </motion.div>
                  <h3 className="text-3xl font-bold text-[var(--text-primary)] mb-4">
                    Export Complete! 🎉
                  </h3>
                  <p className="text-[var(--text-muted)] mb-8">
                    Your CAD model is ready for download
                  </p>

                  <div className="flex gap-4 justify-center flex-wrap">
                    {exportUrls.step && Object.entries(exportUrls).map(([format, url]) => (
                      <a
                        key={format}
                        href={`${API_BASE}${url}`}
                        download
                        className="px-6 py-3 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] rounded-lg font-semibold hover:shadow-lg transition-all"
                      >
                        Download {format.toUpperCase()}
                      </a>
                    ))}
                    {stlBlobUrl && (
                      <a
                        href={stlBlobUrl}
                        download="model.stl"
                        className="px-6 py-3 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] rounded-lg font-semibold hover:shadow-lg transition-all"
                      >
                        Download STL
                      </a>
                    )}
                  </div>

                  <Button
                    variant="secondary"
                    size="lg"
                    onClick={handleReset}
                    className="mt-6"
                  >
                    Start New Project
                  </Button>
                </div>
              </Card>
            </motion.div>
          )}

          {/* Error State */}
          {error && (
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              className="bg-red-900/30 border border-red-700 rounded-lg p-4 mb-6"
            >
              <p className="text-red-300 font-medium">Error: {error}</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ═══ Mobile FAB + Chatbot Dialog — portaled to document.body to bypass CSS containment ═══ */}
      {currentStep === 'hybrid_preview' && createPortal(
        <>
          {/* Floating Action Button */}
          {!mobileChatOpen && (
            <button
              onClick={() => setMobileChatOpen(true)}
              className="md:hidden flex w-14 h-14 rounded-full bg-[var(--accent)] shadow-xl shadow-[var(--accent-glow)] items-center justify-center active:scale-90 transition-transform"
              style={{ position: 'fixed', bottom: 20, right: 16, zIndex: 99999 }}
            >
              <Logo size={24} className="text-[var(--bg-root)]" />
              {isChatLoading && (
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
              {/* Header */}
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
                      {isChatLoading ? 'Refining model...' : 'Model assistant'}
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

              {/* Tab bar */}
              <div className="flex border-b border-[var(--border-subtle)] flex-shrink-0">
                {[
                  { id: 'chat' as const, label: 'Chat', icon: MessageSquare },
                  { id: 'params' as const, label: 'Params', icon: Sliders },
                  { id: 'code' as const, label: 'Code', icon: Code2 },
                  { id: 'analysis' as const, label: 'Analysis', icon: BarChart3 },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setMobilePanel(tab.id)}
                    className={`flex-1 flex items-center justify-center gap-1 px-2 py-2.5 text-[11px] font-medium transition-all ${
                      mobilePanel === tab.id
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
                {mobilePanel === 'chat' && (
                  <div className="flex-1 flex flex-col min-h-0 overflow-y-auto">
                    {/* Reference Drawing (collapsible) */}
                    {uploadedImagePreview && (
                      <details className="border-b border-[var(--border-subtle)] flex-shrink-0">
                        <summary className="p-2.5 cursor-pointer flex items-center gap-2 hover:bg-[var(--bg-elevated)] transition-colors text-xs text-[var(--text-muted)]">
                          <Scan className="w-3.5 h-3.5" />
                          Reference Drawing
                        </summary>
                        <div className="p-2 pt-0">
                          <img src={uploadedImagePreview} alt="Reference" className="max-h-32 w-full object-contain rounded-lg border border-[var(--border-subtle)]" />
                        </div>
                      </details>
                    )}

                    {/* Reference Crops (collapsible) */}
                    {referenceCrops.length > 0 && (
                      <details className="border-b border-[var(--border-subtle)] flex-shrink-0">
                        <summary className="p-2.5 cursor-pointer flex items-center gap-2 hover:bg-[var(--bg-elevated)] transition-colors text-xs text-[var(--text-muted)]">
                          <Crop className="w-3.5 h-3.5" />
                          Crops ({referenceCrops.length})
                        </summary>
                        <div className="p-2 pt-0 grid grid-cols-4 gap-1">
                          {referenceCrops.map((crop) => (
                            <div key={crop.id} className="aspect-square rounded-md overflow-hidden border border-[var(--border-subtle)]">
                              <img
                                src={hybridAPI.getCropUrl(hybridSessionId || '', crop.id)}
                                alt={crop.name}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          ))}
                        </div>
                      </details>
                    )}

                    {/* Chat */}
                    <div className="flex-1">
                      <ChatRefinement
                        chatHistory={chatHistory}
                        onSendMessage={handleChatMessage}
                        onUndo={handleUndo}
                        canUndo={canUndo}
                        isLoading={isChatLoading}
                        disabled={isCompiling}
                        availableCrops={referenceCrops.map(crop => ({
                          id: crop.id,
                          type: crop.name,
                          url: hybridAPI.getCropUrl(hybridSessionId || '', crop.id),
                        }))}
                        errorMessage={scadError?.message}
                        sessionId={hybridSessionId || undefined}
                      />
                    </div>
                  </div>
                )}

                {mobilePanel === 'params' && (
                  <ParameterSliders
                    parameters={localParameters}
                    onChange={handleParameterChange}
                    onPreview={handleParameterPreview}
                    onCommit={handleParameterCommit}
                    onReset={handleResetParameters}
                    disabled={false}
                    isPreviewing={isCompiling}
                  />
                )}

                {mobilePanel === 'code' && (
                  <div className="flex-1 overflow-hidden flex flex-col min-h-0">
                    <CodeEditor
                      code={isCodeEditing ? editableCode : (scadCode || '')}
                      onCodeChange={(code) => {
                        setEditableCode(code);
                        setIsCodeEditing(true);
                      }}
                      onCompile={(code) => {
                        setEditableCode(code);
                        setIsCodeEditing(true);
                        handleCompileEditedCode();
                      }}
                      error={scadError ? { message: scadError.message } : undefined}
                    />
                  </div>
                )}

                {mobilePanel === 'analysis' && (
                  <div className="flex-1 overflow-auto">
                    <ModelAnalysis geometry={currentGeometry} />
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
};
