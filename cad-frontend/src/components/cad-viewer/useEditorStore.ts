/**
 * Zustand store for the CAD Viewer/Editor page state.
 */
import { create } from 'zustand';
import type { UploadResult, OperationResult } from '../../api/viewerAPI';

export type EditorTool =
  | 'none'
  | 'boolean'
  | 'hole'
  | 'fillet'
  | 'chamfer'
  | 'shell'
  | 'mirror'
  | 'scale';

interface EditorState {
  // Session
  session: UploadResult | null;
  setSession: (s: UploadResult | null) => void;

  // STL data for the viewer
  stlUrl: string | null;
  setStlUrl: (url: string | null) => void;

  // Active tool
  activeTool: EditorTool;
  setActiveTool: (tool: EditorTool) => void;

  // Loading
  loading: boolean;
  setLoading: (v: boolean) => void;
  loadingMessage: string;
  setLoadingMessage: (msg: string) => void;

  // Operation history count
  historyLength: number;
  setHistoryLength: (n: number) => void;

  // Lead capture
  leadCaptured: boolean;
  setLeadCaptured: (v: boolean) => void;
  showLeadModal: boolean;
  setShowLeadModal: (v: boolean) => void;

  // Update from operation result
  applyResult: (result: OperationResult) => void;

  // Reset
  reset: () => void;
}

export const useEditorStore = create<EditorState>()((set) => ({
  session: null,
  setSession: (s) => set({ session: s }),

  stlUrl: null,
  setStlUrl: (url) => set({ stlUrl: url }),

  activeTool: 'none',
  setActiveTool: (tool) => set({ activeTool: tool }),

  loading: false,
  setLoading: (v) => set({ loading: v }),
  loadingMessage: '',
  setLoadingMessage: (msg) => set({ loadingMessage: msg }),

  historyLength: 0,
  setHistoryLength: (n) => set({ historyLength: n }),

  leadCaptured: false,
  setLeadCaptured: (v) => set({ leadCaptured: v }),
  showLeadModal: false,
  setShowLeadModal: (v) => set({ showLeadModal: v }),

  applyResult: (result) =>
    set((s) => ({
      stlUrl: result.stl_url ? result.stl_url + '?t=' + Date.now() : s.stlUrl,
      historyLength: result.history_length,
      session: s.session
        ? {
            ...s.session,
            bounding_box: result.bounding_box ?? s.session.bounding_box,
            faces: result.faces ?? s.session.faces,
            edges: result.edges ?? s.session.edges,
          }
        : null,
    })),

  reset: () =>
    set({
      session: null,
      stlUrl: null,
      activeTool: 'none',
      loading: false,
      loadingMessage: '',
      historyLength: 0,
    }),
}));
