/**
 * Zustand store for assembly viewer state.
 *
 * Manages: parts list, selection, explode progress, animation playback,
 * interaction mode, and cached geometries.
 *
 * Pattern matches useViewerState.ts -- NOT persisted, resets on page reload.
 */
import { create } from 'zustand';
import * as THREE from 'three';
import type { AssemblyPart, AssemblyConstraint, AssemblySequenceStep, EasingFunction, PartMotion } from '../../types/assembly';
import type { Scope } from '../../lib/scadExpr';

// ---- Easing implementations ----

export const EASING_FUNCTIONS: Record<EasingFunction, (t: number) => number> = {
  linear: (t) => t,
  easeInOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  easeInOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  easeOutBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  easeOutElastic: (t) => {
    if (t === 0 || t === 1) return t;
    const c4 = (2 * Math.PI) / 3;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
  },
  easeInOutQuart: (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2),
};

// ---- Interaction mode ----

export type InteractionMode = 'orbit' | 'select' | 'drag' | 'measure';

// ---- Store shape ----

interface AssemblyState {
  // -- Assembly data --
  parts: AssemblyPart[];
  constraints: AssemblyConstraint[];
  sequence: AssemblySequenceStep[];

  // -- Selection --
  selectedPartId: string | null;
  hoveredPartId: string | null;
  interactionMode: InteractionMode;

  // -- Exploded view --
  explodeProgress: number; // 0 = assembled, 1 = fully exploded
  explodeDistance: number; // multiplier for explosion offset

  // -- Motion simulation (kinematics from // [Motion] annotations) --
  motions: PartMotion[];
  motionScope: Scope; // evaluated OpenSCAD parameters, available in motion expressions
  isMotionPlaying: boolean;
  motionTime: number; // normalized cycle position t in [0, 1)
  motionSpeed: number; // cycles per second
  showMotionTraces: boolean; // draw part trajectory curves (NX motion tracing)

  // -- Animation / timeline --
  isPlaying: boolean;
  playbackTime: number; // current time in seconds
  playbackSpeed: number; // 1.0 = normal
  totalDuration: number;
  animationEasing: EasingFunction;

  // -- View / visualization modes --
  viewMode: 'solid' | 'xray' | 'wireframe' | 'ghosted';
  isolatedPartId: string | null;
  showBoundingBoxes: boolean;
  colorMode: 'part-color' | 'by-step' | 'by-material' | 'monochrome';

  // -- Section cut --
  sectionEnabled: boolean;
  sectionAxis: 'x' | 'y' | 'z';
  sectionPosition: number; // -1 to 1

  // -- Measurements --
  measurements: { id: string; partIdA: string; partIdB: string }[];
  measurementPending: string | null; // first part clicked in measure mode

  // -- Context menu --
  contextMenu: { partId: string; x: number; y: number } | null;

  // -- Annotations --
  annotations: { id: string; partId: string; text: string }[];

  // -- Part geometries cache (loaded BufferGeometries) --
  geometries: Record<string, THREE.BufferGeometry>;

  // -- Interference check results (pairs of colliding part ids), null = not run --
  interferences: [string, string][] | null;

  // -- Actions --
  setParts: (parts: AssemblyPart[]) => void;
  addPart: (part: AssemblyPart) => void;
  updatePart: (id: string, updates: Partial<AssemblyPart>) => void;
  removePart: (id: string) => void;

  setConstraints: (constraints: AssemblyConstraint[]) => void;
  setSequence: (sequence: AssemblySequenceStep[]) => void;

  setSelectedPart: (id: string | null) => void;
  setHoveredPart: (id: string | null) => void;
  setInteractionMode: (mode: InteractionMode) => void;

  setExplodeProgress: (value: number) => void;
  setExplodeDistance: (value: number) => void;

  setMotions: (motions: PartMotion[], scope: Scope) => void;
  playMotion: () => void;
  pauseMotion: () => void;
  setMotionTime: (t: number) => void;
  setMotionSpeed: (speed: number) => void;
  toggleMotionTraces: () => void;
  /** Clear all manual exploded-position overrides (NX "reset explosion") */
  resetExplodeOverrides: () => void;

  play: () => void;
  pause: () => void;
  stop: () => void;
  setPlaybackTime: (time: number) => void;
  setPlaybackSpeed: (speed: number) => void;
  setTotalDuration: (duration: number) => void;
  setAnimationEasing: (easing: EasingFunction) => void;

  setViewMode: (mode: AssemblyState['viewMode']) => void;
  setIsolatedPart: (id: string | null) => void;
  toggleBoundingBoxes: () => void;
  setColorMode: (mode: AssemblyState['colorMode']) => void;

  toggleSection: () => void;
  setSectionAxis: (axis: 'x' | 'y' | 'z') => void;
  setSectionPosition: (pos: number) => void;

  addMeasurement: (partIdA: string, partIdB: string) => void;
  removeMeasurement: (id: string) => void;
  clearMeasurements: () => void;
  setMeasurementPending: (id: string | null) => void;

  setContextMenu: (menu: { partId: string; x: number; y: number } | null) => void;

  addAnnotation: (partId: string, text: string) => void;
  removeAnnotation: (id: string) => void;
  updateAnnotation: (id: string, text: string) => void;

  showAllParts: () => void;
  hideAllExcept: (id: string) => void;

  togglePartVisibility: (id: string) => void;
  togglePartLock: (id: string) => void;

  setGeometry: (partId: string, geometry: THREE.BufferGeometry) => void;
  disposeAllGeometries: () => void;

  setInterferences: (pairs: [string, string][] | null) => void;

  reset: () => void;
}

export const useAssemblyStore = create<AssemblyState>()((set, get) => ({
  parts: [],
  constraints: [],
  sequence: [],

  selectedPartId: null,
  hoveredPartId: null,
  interactionMode: 'select',

  explodeProgress: 0,
  explodeDistance: 1.5,

  motions: [],
  motionScope: {},
  isMotionPlaying: false,
  motionTime: 0,
  motionSpeed: 0.25,
  showMotionTraces: false,

  isPlaying: false,
  playbackTime: 0,
  playbackSpeed: 1.0,
  totalDuration: 5,
  animationEasing: 'easeInOutCubic',

  viewMode: 'solid',
  isolatedPartId: null,
  showBoundingBoxes: false,
  colorMode: 'part-color',

  sectionEnabled: false,
  sectionAxis: 'x',
  sectionPosition: 0,

  measurements: [],
  measurementPending: null,

  contextMenu: null,

  annotations: [],

  geometries: {},

  interferences: null,

  setParts: (parts) =>
    set((s) => {
      Object.values(s.geometries).forEach((geo) => geo.dispose());
      return {
        parts,
        selectedPartId: null,
        hoveredPartId: null,
        interactionMode: 'select',
        explodeProgress: 0,
        isMotionPlaying: false,
        motionTime: 0,
        isPlaying: false,
        playbackTime: 0,
        isolatedPartId: null,
        measurements: [],
        measurementPending: null,
        contextMenu: null,
        annotations: [],
        geometries: {},
        interferences: null,
      };
    }),
  addPart: (part) => set((s) => ({ parts: [...s.parts, part] })),
  updatePart: (id, updates) =>
    set((s) => ({
      parts: s.parts.map((p) => (p.id === id ? { ...p, ...updates } : p)),
    })),
  removePart: (id) =>
    set((s) => {
      // Dispose geometry when removing part
      const geo = s.geometries[id];
      if (geo) geo.dispose();
      const { [id]: _, ...remainingGeos } = s.geometries;
      return {
        parts: s.parts.filter((p) => p.id !== id),
        geometries: remainingGeos,
        selectedPartId: s.selectedPartId === id ? null : s.selectedPartId,
        hoveredPartId: s.hoveredPartId === id ? null : s.hoveredPartId,
      };
    }),

  setConstraints: (constraints) => set({ constraints }),
  setSequence: (sequence) => set({ sequence }),

  setSelectedPart: (id) => set({ selectedPartId: id }),
  setHoveredPart: (id) => set({ hoveredPartId: id }),
  setInteractionMode: (mode) => set({ interactionMode: mode }),

  setExplodeProgress: (value) => set({ explodeProgress: Math.max(0, Math.min(1, value)) }),
  setExplodeDistance: (value) => set({ explodeDistance: value }),

  setMotions: (motions, scope) =>
    set({ motions, motionScope: scope, motionTime: 0, isMotionPlaying: false }),
  playMotion: () => set({ isMotionPlaying: true }),
  pauseMotion: () => set({ isMotionPlaying: false }),
  setMotionTime: (t) => set({ motionTime: ((t % 1) + 1) % 1 }),
  setMotionSpeed: (speed) => set({ motionSpeed: speed }),
  toggleMotionTraces: () => set((s) => ({ showMotionTraces: !s.showMotionTraces })),
  resetExplodeOverrides: () =>
    set((s) => ({
      parts: s.parts.map((p) =>
        p.explodedPosition || p.explodedRotation
          ? { ...p, explodedPosition: undefined, explodedRotation: undefined }
          : p,
      ),
    })),

  play: () => set({ isPlaying: true }),
  pause: () => set({ isPlaying: false }),
  stop: () => set({ isPlaying: false, playbackTime: 0, explodeProgress: 1 }),
  setPlaybackTime: (time) => set({ playbackTime: time }),
  setPlaybackSpeed: (speed) => set({ playbackSpeed: speed }),
  setTotalDuration: (duration) => set({ totalDuration: duration }),
  setAnimationEasing: (easing) => set({ animationEasing: easing }),

  setViewMode: (mode) => set({ viewMode: mode }),
  setIsolatedPart: (id) => set({ isolatedPartId: id }),
  toggleBoundingBoxes: () => set((s) => ({ showBoundingBoxes: !s.showBoundingBoxes })),
  setColorMode: (mode) => set({ colorMode: mode }),

  toggleSection: () => set((s) => ({ sectionEnabled: !s.sectionEnabled })),
  setSectionAxis: (axis) => set({ sectionAxis: axis }),
  setSectionPosition: (pos) => set({ sectionPosition: Math.max(-1, Math.min(1, pos)) }),

  addMeasurement: (partIdA, partIdB) =>
    set((s) => ({
      measurements: [
        ...s.measurements,
        { id: `m_${Date.now()}`, partIdA, partIdB },
      ],
      measurementPending: null,
    })),
  removeMeasurement: (id) =>
    set((s) => ({
      measurements: s.measurements.filter((m) => m.id !== id),
    })),
  clearMeasurements: () => set({ measurements: [], measurementPending: null }),
  setMeasurementPending: (id) => set({ measurementPending: id }),

  setContextMenu: (menu) => set({ contextMenu: menu }),

  addAnnotation: (partId, text) =>
    set((s) => ({
      annotations: [
        ...s.annotations,
        { id: `ann_${Date.now()}`, partId, text },
      ],
    })),
  removeAnnotation: (id) =>
    set((s) => ({
      annotations: s.annotations.filter((a) => a.id !== id),
    })),
  updateAnnotation: (id, text) =>
    set((s) => ({
      annotations: s.annotations.map((a) =>
        a.id === id ? { ...a, text } : a,
      ),
    })),

  showAllParts: () =>
    set((s) => ({
      parts: s.parts.map((p) => ({ ...p, visible: true })),
    })),
  hideAllExcept: (id) =>
    set((s) => ({
      parts: s.parts.map((p) => ({ ...p, visible: p.id === id })),
    })),

  togglePartVisibility: (id) =>
    set((s) => ({
      parts: s.parts.map((p) => (p.id === id ? { ...p, visible: !p.visible } : p)),
    })),
  togglePartLock: (id) =>
    set((s) => ({
      parts: s.parts.map((p) => (p.id === id ? { ...p, locked: !p.locked } : p)),
    })),

  setGeometry: (partId, geometry) =>
    set((s) => ({ geometries: { ...s.geometries, [partId]: geometry } })),

  setInterferences: (pairs) => set({ interferences: pairs }),

  disposeAllGeometries: () => {
    const { geometries } = get();
    Object.values(geometries).forEach((geo) => geo.dispose());
    set({ geometries: {} });
  },

  reset: () => {
    get().disposeAllGeometries();
    set({
      parts: [],
      constraints: [],
      sequence: [],
      selectedPartId: null,
      hoveredPartId: null,
      interactionMode: 'select',
      explodeProgress: 0,
      motions: [],
      motionScope: {},
      isMotionPlaying: false,
      motionTime: 0,
      showMotionTraces: false,
      isPlaying: false,
      playbackTime: 0,
      viewMode: 'solid',
      isolatedPartId: null,
      showBoundingBoxes: false,
      colorMode: 'part-color',
      sectionEnabled: false,
      sectionAxis: 'x',
      sectionPosition: 0,
      measurements: [],
      measurementPending: null,
      contextMenu: null,
      annotations: [],
      geometries: {},
      interferences: null,
    });
  },
}));

// ---- Utility: compute radial exploded position ----

export function computeExplodedPosition(
  assembledPosition: [number, number, number],
  assemblyStep: number,
  explodeDistance: number,
): THREE.Vector3 {
  const assembled = new THREE.Vector3(...assembledPosition);
  const direction = assembled.clone().normalize();

  // Part at origin: push along Y axis
  if (direction.lengthSq() < 0.001) {
    direction.set(0, 1, 0);
  }

  // Parts in later assembly steps explode further out
  const stepMultiplier = 1 + assemblyStep * 0.3;

  return assembled.clone().add(direction.multiplyScalar(explodeDistance * 50 * stepMultiplier));
}
