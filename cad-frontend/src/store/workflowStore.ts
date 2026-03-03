/**
 * Zustand Store for Workflow State Management
 *
 * Features:
 * - Persists session to localStorage for page refresh recovery
 * - Supports URL-based session recovery
 * - Tracks step history for detailed workflow
 * - Handles hydration state to prevent race conditions
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { ViewIdentification, DimensionData } from '../api/correctFlowAPI';

// Version timeline snapshot
export interface ModelSnapshot {
  id: string;
  timestamp: number;
  scadCode: string;
  parameters: any[];
  stlArrayBuffer?: ArrayBuffer;
  trigger: 'initial' | 'chat' | 'parameter' | 'code_edit' | 'undo';
  label: string;
}

const MAX_SNAPSHOTS = 50;

export type WorkflowStep =
  | 'upload'
  // Hybrid workflow (NeoCad-style) - RECOMMENDED
  | 'hybrid_generating'  // AI generating OpenSCAD code
  | 'hybrid_preview'     // Preview STL, edit code
  | 'hybrid_exporting'   // Export STEP/STL
  // Legacy workflow
  | 'step1_identifying'
  | 'step1_review_views'
  | 'step2_confirm_views'
  | 'step3_extracting'
  | 'step3_review_dimensions'
  | 'step3_5_extracting_sketches'
  | 'step3_5_confirm_sketches'
  | 'step4_building_feature_tree'
  | 'step4_interpreting'
  | 'step5_generating'
  | 'step6_editing'
  | 'step7_exporting'
  | 'completed'
  | 'error';

interface WorkflowState {
  // Hydration state (important for persist middleware)
  _hasHydrated: boolean;
  setHasHydrated: (state: boolean) => void;

  // Current state
  currentStep: WorkflowStep;
  sessionId: string | null;
  error: string | null;

  // File state
  uploadedFile: File | null;
  uploadedImagePreview: string | null;

  // Step 1: View Detection
  detectedViews: ViewIdentification[];
  annotatedImageUrl: string | null;

  // Step 2: Human Confirmation
  croppedViewUrls: Record<string, string>;
  viewConfirmations: Record<string, boolean>;
  userSelectedViewTypes: Record<string, string>;

  // Step 3: Dimension Extraction
  dimensionsByView: Record<string, DimensionData[]>;
  dimensionOverlays: Record<string, string>;

  // Step 3.5: Sketches (THE MISSING LAYER)
  sketchesByView: Record<string, any>;
  sketchConfirmations: Record<string, boolean>;

  // Step 4: Feature Tree & Interpretation
  featureTree: any | null;
  partType: string | null;
  warnings: string[];

  // Workflow mode
  workflowMode: 'quick' | 'detailed' | 'hybrid';

  // HYBRID WORKFLOW STATE (NeoCad-style)
  hybridSessionId: string | null;
  scadCode: string | null;
  scadParameters: Array<{ name: string; value: any; type: string; comment?: string }>;
  hybridStlUrl: string | null;
  hybridStepUrl: string | null;

  // Step 5: Skeleton
  skeletonId: string | null;
  skeletonPreviewUrl: string | null;
  skeletonStlUrl: string | null;

  // Step 7: Export
  exportUrls: { step?: string; iges?: string; stl?: string };

  // Actions
  setCurrentStep: (step: WorkflowStep) => void;
  setSessionId: (id: string | null) => void;
  setError: (error: string | null) => void;
  setUploadedFile: (file: File | null) => void;
  setUploadedImagePreview: (preview: string | null) => void;
  setDetectedViews: (views: ViewIdentification[]) => void;
  setAnnotatedImageUrl: (url: string | null) => void;
  setCroppedViewUrls: (urls: Record<string, string>) => void;
  setViewConfirmations: (confirmations: Record<string, boolean>) => void;
  setUserSelectedViewTypes: (types: Record<string, string>) => void;
  setDimensionsByView: (dimensions: Record<string, DimensionData[]>) => void;
  setDimensionOverlays: (overlays: Record<string, string>) => void;
  setSketchesByView: (sketches: Record<string, any>) => void;
  setSketchConfirmations: (confirmations: Record<string, boolean>) => void;
  setFeatureTree: (tree: any | null) => void;
  setPartType: (type: string | null) => void;
  setWarnings: (warnings: string[]) => void;
  setWorkflowMode: (mode: 'quick' | 'detailed' | 'hybrid') => void;
  setHybridSessionId: (id: string | null) => void;
  setScadCode: (code: string | null) => void;
  setScadParameters: (params: Array<{ name: string; value: any; type: string; comment?: string }>) => void;
  setHybridStlUrl: (url: string | null) => void;
  setHybridStepUrl: (url: string | null) => void;
  setSkeletonId: (id: string | null) => void;
  setSkeletonPreviewUrl: (url: string | null) => void;
  setSkeletonStlUrl: (url: string | null) => void;
  setExportUrls: (urls: { step?: string; iges?: string; stl?: string }) => void;

  // Dimension CRUD
  addDimension: (viewId: string, dim: DimensionData) => void;
  removeDimension: (viewId: string, idx: number) => void;
  updateDimension: (viewId: string, idx: number, updates: Partial<DimensionData>) => void;

  reset: () => void;

  // Chat history for refinement
  chatHistory: Array<{ role: string; content: string }>;
  setChatHistory: (history: Array<{ role: string; content: string }>) => void;

  // Session recovery
  restoreSession: (sessionData: {
    session_id: string;
    scad_code: string;
    parameters: any[];
    chat_history?: Array<{ role: string; content: string }>;
  }) => void;

  // Clear persisted session (for starting fresh)
  clearPersistedSession: () => void;

  // Version timeline snapshots (NOT persisted)
  snapshots: ModelSnapshot[];
  currentSnapshotIndex: number;
  addSnapshot: (snapshot: Omit<ModelSnapshot, 'id' | 'timestamp'>) => void;
  restoreSnapshot: (index: number) => void;
  clearSnapshots: () => void;
}

const initialState = {
  _hasHydrated: false,
  currentStep: 'upload' as WorkflowStep,
  sessionId: null,
  error: null,
  uploadedFile: null,
  uploadedImagePreview: null,
  detectedViews: [],
  annotatedImageUrl: null,
  croppedViewUrls: {},
  viewConfirmations: {},
  userSelectedViewTypes: {},
  dimensionsByView: {},
  dimensionOverlays: {},
  sketchesByView: {},
  sketchConfirmations: {},
  featureTree: null,
  partType: null,
  warnings: [],
  workflowMode: 'hybrid' as 'quick' | 'detailed' | 'hybrid',  // Default to hybrid (NeoCad-style)
  hybridSessionId: null,
  scadCode: null,
  scadParameters: [],
  hybridStlUrl: null,
  hybridStepUrl: null,
  skeletonId: null,
  skeletonPreviewUrl: null,
  skeletonStlUrl: null,
  exportUrls: {},
  chatHistory: [] as Array<{ role: string; content: string }>,
  snapshots: [] as ModelSnapshot[],
  currentSnapshotIndex: -1,
};

export const useWorkflowStore = create<WorkflowState>()(
  persist(
    (set) => ({
      ...initialState,

      // Hydration setter
      setHasHydrated: (state) => set({ _hasHydrated: state }),

      setCurrentStep: (step) => set({ currentStep: step }),
      setSessionId: (id) => set({ sessionId: id }),
      setError: (error) => set({ error }),
      setUploadedFile: (file) => set({ uploadedFile: file }),
      setUploadedImagePreview: (preview) => set({ uploadedImagePreview: preview }),
      setDetectedViews: (views) => set({ detectedViews: views }),
      setAnnotatedImageUrl: (url) => set({ annotatedImageUrl: url }),
      setCroppedViewUrls: (urls) => set({ croppedViewUrls: urls }),
      setViewConfirmations: (confirmations) => set({ viewConfirmations: confirmations }),
      setUserSelectedViewTypes: (types) => set({ userSelectedViewTypes: types }),
      setDimensionsByView: (dimensions) => set({ dimensionsByView: dimensions }),
      setDimensionOverlays: (overlays) => set({ dimensionOverlays: overlays }),
      setSketchesByView: (sketches) => set({ sketchesByView: sketches }),
      setSketchConfirmations: (confirmations) => set({ sketchConfirmations: confirmations }),
      setFeatureTree: (tree) => set({ featureTree: tree }),
      setPartType: (type) => set({ partType: type }),
      setWarnings: (warnings) => set({ warnings }),
      setWorkflowMode: (mode) => set({ workflowMode: mode }),
      setHybridSessionId: (id) => set({ hybridSessionId: id }),
      setScadCode: (code) => set({ scadCode: code }),
      setScadParameters: (params) => set({ scadParameters: params }),
      setHybridStlUrl: (url) => set({ hybridStlUrl: url }),
      setHybridStepUrl: (url) => set({ hybridStepUrl: url }),
      setSkeletonId: (id) => set({ skeletonId: id }),
      setSkeletonPreviewUrl: (url) => set({ skeletonPreviewUrl: url }),
      setSkeletonStlUrl: (url) => set({ skeletonStlUrl: url }),
      setExportUrls: (urls) => set({ exportUrls: urls }),
      setChatHistory: (history) => set({ chatHistory: history }),

      // Dimension CRUD
      addDimension: (viewId, dim) => set((state) => {
        const existing = state.dimensionsByView[viewId] || [];
        return {
          dimensionsByView: {
            ...state.dimensionsByView,
            [viewId]: [...existing, dim],
          },
        };
      }),
      removeDimension: (viewId, idx) => set((state) => {
        const existing = state.dimensionsByView[viewId] || [];
        return {
          dimensionsByView: {
            ...state.dimensionsByView,
            [viewId]: existing.filter((_, i) => i !== idx),
          },
        };
      }),
      updateDimension: (viewId, idx, updates) => set((state) => {
        const existing = state.dimensionsByView[viewId] || [];
        return {
          dimensionsByView: {
            ...state.dimensionsByView,
            [viewId]: existing.map((dim, i) => i === idx ? { ...dim, ...updates } : dim),
          },
        };
      }),

      // Version timeline snapshots
      addSnapshot: (snapshot) => set((state) => {
        const newSnapshot: ModelSnapshot = {
          ...snapshot,
          id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          timestamp: Date.now(),
        };
        // If we restored to a past snapshot, discard future ones
        let base = state.snapshots;
        if (state.currentSnapshotIndex >= 0 && state.currentSnapshotIndex < state.snapshots.length - 1) {
          base = state.snapshots.slice(0, state.currentSnapshotIndex + 1);
        }
        let updated = [...base, newSnapshot];
        // FIFO eviction
        if (updated.length > MAX_SNAPSHOTS) {
          updated = updated.slice(updated.length - MAX_SNAPSHOTS);
        }
        return { snapshots: updated, currentSnapshotIndex: updated.length - 1 };
      }),

      restoreSnapshot: (index) => set((state) => {
        if (index < 0 || index >= state.snapshots.length) return state;
        return { currentSnapshotIndex: index };
      }),

      clearSnapshots: () => set({ snapshots: [], currentSnapshotIndex: -1 }),

      // Restore session from backend data
      restoreSession: (sessionData) => set({
        hybridSessionId: sessionData.session_id,
        scadCode: sessionData.scad_code,
        scadParameters: sessionData.parameters || [],
        chatHistory: sessionData.chat_history || [],
        currentStep: 'hybrid_preview',
        workflowMode: 'hybrid',
      }),

      // Clear persisted session for starting fresh
      clearPersistedSession: () => {
        localStorage.removeItem('forgecad-workflow');
        set(initialState);
      },

      reset: () => set(initialState),
    }),
    {
      name: 'forgecad-workflow',
      storage: createJSONStorage(() => localStorage),
      // Only persist essential session data, not File objects
      partialize: (state) => ({
        currentStep: state.currentStep,
        sessionId: state.sessionId,
        hybridSessionId: state.hybridSessionId,
        scadCode: state.scadCode,
        scadParameters: state.scadParameters,
        chatHistory: state.chatHistory,
        workflowMode: state.workflowMode,
        // For detailed workflow
        detectedViews: state.detectedViews,
        viewConfirmations: state.viewConfirmations,
        userSelectedViewTypes: state.userSelectedViewTypes,
        dimensionsByView: state.dimensionsByView,
        sketchesByView: state.sketchesByView,
        featureTree: state.featureTree,
      }),
      // Called when hydration is finished (state loaded from localStorage)
      onRehydrateStorage: () => (state) => {
        console.log('[WorkflowStore] Hydration complete. Session ID:', state?.hybridSessionId);
        state?.setHasHydrated(true);
      },
    }
  )
);

// Helper hook to wait for hydration
export const useWorkflowHydrated = () => useWorkflowStore((state) => state._hasHydrated);
