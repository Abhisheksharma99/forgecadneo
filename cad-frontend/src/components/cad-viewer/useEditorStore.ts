/**
 * Zustand store for the CAD Viewer/Editor page state.
 *
 * Persists session data to sessionStorage so refreshing the page
 * doesn't lose work. Clears automatically when the tab is closed.
 * Lead-capture flag persists in localStorage across sessions.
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

  // Whether the current session was restored from storage
  restoredFromStorage: boolean;
  clearRestoredFlag: () => void;
}

// ── Persistence helpers ──────────────────────────────────────

const SESSION_STORAGE_KEY = 'fcn-viewer-session';
const LEAD_STORAGE_KEY = 'fcn-lead-captured';

function loadStoredSession(): {
  session: UploadResult | null;
  stlUrl: string | null;
  historyLength: number;
} {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return { session: null, stlUrl: null, historyLength: 0 };
    const data = JSON.parse(raw);
    if (data.session?.session_id) {
      const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000';
      return {
        session: data.session,
        stlUrl: `${API_BASE}/api/viewer/${data.session.session_id}/stl?t=${Date.now()}`,
        historyLength: data.historyLength || 0,
      };
    }
    return { session: null, stlUrl: null, historyLength: 0 };
  } catch {
    return { session: null, stlUrl: null, historyLength: 0 };
  }
}

function loadLeadCaptured(): boolean {
  try {
    return localStorage.getItem(LEAD_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

const stored = loadStoredSession();

export const useEditorStore = create<EditorState>()((set) => ({
  session: stored.session,
  setSession: (s) => set({ session: s }),

  stlUrl: stored.stlUrl,
  setStlUrl: (url) => set({ stlUrl: url }),

  activeTool: 'none',
  setActiveTool: (tool) => set({ activeTool: tool }),

  loading: false,
  setLoading: (v) => set({ loading: v }),
  loadingMessage: '',
  setLoadingMessage: (msg) => set({ loadingMessage: msg }),

  historyLength: stored.historyLength,
  setHistoryLength: (n) => set({ historyLength: n }),

  leadCaptured: loadLeadCaptured(),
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

  reset: () => {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
    set({
      session: null,
      stlUrl: null,
      activeTool: 'none',
      loading: false,
      loadingMessage: '',
      historyLength: 0,
      restoredFromStorage: false,
    });
  },

  restoredFromStorage: stored.session !== null,
  clearRestoredFlag: () => set({ restoredFromStorage: false }),
}));

// Auto-save session state to sessionStorage on every change
useEditorStore.subscribe((state) => {
  try {
    if (state.session) {
      sessionStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify({
          session: state.session,
          historyLength: state.historyLength,
        }),
      );
    } else {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {}

  try {
    localStorage.setItem(LEAD_STORAGE_KEY, String(state.leadCaptured));
  } catch {}
});
