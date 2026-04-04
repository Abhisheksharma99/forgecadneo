/**
 * Zustand store for 3D viewer state.
 * NOT persisted — resets on page reload.
 */
import { create } from 'zustand';
import type { SelectedRegion } from '../../lib/meshSegmentation';
import type { ParameterRegionMatch } from '../../lib/parameterRegionMapping';

export type ViewMode = 'solid' | 'wireframe' | 'xray' | 'edges';

export interface MaterialPreset {
  color: string;
  metalness: number;
  roughness: number;
  opacity: number;
  label: string;
}

export const MATERIAL_PRESETS: Record<string, MaterialPreset> = {
  default:        { color: '#00a6ff', metalness: 0.6,  roughness: 0.3, opacity: 1,   label: 'Default Blue' },
  'brushed-steel':{ color: '#8C8C8C', metalness: 0.9,  roughness: 0.4, opacity: 1,   label: 'Brushed Steel' },
  aluminum:       { color: '#C0C0C0', metalness: 0.8,  roughness: 0.35,opacity: 1,   label: 'Aluminum' },
  brass:          { color: '#B5A642', metalness: 0.85, roughness: 0.3, opacity: 1,   label: 'Brass' },
  copper:         { color: '#B87333', metalness: 0.85, roughness: 0.3, opacity: 1,   label: 'Copper' },
  'matte-white':  { color: '#E8E8E8', metalness: 0.0,  roughness: 0.9, opacity: 1,   label: 'Matte White' },
  'matte-black':  { color: '#2A2A2A', metalness: 0.0,  roughness: 0.9, opacity: 1,   label: 'Matte Black' },
  'matte-red':    { color: '#CC3333', metalness: 0.0,  roughness: 0.85,opacity: 1,   label: 'Matte Red' },
  'matte-blue':   { color: '#3366CC', metalness: 0.0,  roughness: 0.85,opacity: 1,   label: 'Matte Blue' },
  'matte-green':  { color: '#339933', metalness: 0.0,  roughness: 0.85,opacity: 1,   label: 'Matte Green' },
  wood:           { color: '#8B6914', metalness: 0.0,  roughness: 0.8, opacity: 1,   label: 'Wood' },
  glass:          { color: '#CCDDEE', metalness: 0.1,  roughness: 0.05,opacity: 0.3, label: 'Glass' },
};

export type CrossSectionAxis = 'x' | 'y' | 'z';

interface ViewerState {
  // View mode
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;

  // Material
  materialPreset: string;
  setMaterialPreset: (key: string) => void;

  // Cross-section
  crossSectionEnabled: boolean;
  crossSectionPosition: number;  // 0-1 normalized
  crossSectionAxis: CrossSectionAxis;
  crossSectionFlipped: boolean;
  toggleCrossSection: () => void;
  setCrossSectionPosition: (pos: number) => void;
  setCrossSectionAxis: (axis: CrossSectionAxis) => void;
  toggleCrossSectionFlip: () => void;

  // Measurement
  measurementEnabled: boolean;
  measurementPoints: Array<{ x: number; y: number; z: number }>;
  toggleMeasurement: () => void;
  addMeasurementPoint: (pt: { x: number; y: number; z: number }) => void;
  clearMeasurements: () => void;

  // Dimensions
  dimensionsEnabled: boolean;
  toggleDimensions: () => void;

  // Auto-rotate
  autoRotate: boolean;
  toggleAutoRotate: () => void;

  // Camera
  isOrthographic: boolean;
  toggleProjection: () => void;
  cameraPreset: string | null;
  setCameraPreset: (preset: string | null) => void;

  // Part Selection
  selectionEnabled: boolean;
  selectedRegion: SelectedRegion | null;
  toggleSelection: () => void;
  setSelectedRegion: (region: SelectedRegion | null) => void;
  clearSelection: () => void;

  // Inspect Mode
  inspectEnabled: boolean;
  inspectHoveredRegionId: number | null;
  inspectLockedRegionId: number | null;
  highlightedParamName: string | null;
  inspectMappings: ParameterRegionMatch[];
  toggleInspect: () => void;
  setInspectHoveredRegion: (id: number | null) => void;
  lockInspectRegion: (id: number | null) => void;
  setHighlightedParamName: (name: string | null) => void;
  setInspectMappings: (mappings: ParameterRegionMatch[]) => void;
  clearInspect: () => void;
}

export const useViewerState = create<ViewerState>()((set) => ({
  viewMode: 'solid',
  setViewMode: (mode) => set({ viewMode: mode }),

  materialPreset: 'default',
  setMaterialPreset: (key) => set({ materialPreset: key }),

  crossSectionEnabled: false,
  crossSectionPosition: 0.5,
  crossSectionAxis: 'x',
  crossSectionFlipped: false,
  toggleCrossSection: () => set((s) => ({ crossSectionEnabled: !s.crossSectionEnabled })),
  setCrossSectionPosition: (pos) => set({ crossSectionPosition: pos }),
  setCrossSectionAxis: (axis) => set({ crossSectionAxis: axis }),
  toggleCrossSectionFlip: () => set((s) => ({ crossSectionFlipped: !s.crossSectionFlipped })),

  measurementEnabled: false,
  measurementPoints: [],
  toggleMeasurement: () => set((s) => ({
    measurementEnabled: !s.measurementEnabled,
    // Disable selection and inspect when enabling measurement (they conflict)
    selectionEnabled: s.measurementEnabled ? s.selectionEnabled : false,
    selectedRegion: s.measurementEnabled ? s.selectedRegion : null,
    inspectEnabled: s.measurementEnabled ? s.inspectEnabled : false,
    inspectHoveredRegionId: s.measurementEnabled ? s.inspectHoveredRegionId : null,
    inspectLockedRegionId: s.measurementEnabled ? s.inspectLockedRegionId : null,
  })),
  addMeasurementPoint: (pt) => set((s) => ({ measurementPoints: [...s.measurementPoints, pt] })),
  clearMeasurements: () => set({ measurementPoints: [] }),

  dimensionsEnabled: false,
  toggleDimensions: () => set((s) => ({ dimensionsEnabled: !s.dimensionsEnabled })),

  autoRotate: false,
  toggleAutoRotate: () => set((s) => ({ autoRotate: !s.autoRotate })),

  isOrthographic: true,
  toggleProjection: () => set((s) => ({ isOrthographic: !s.isOrthographic })),
  cameraPreset: null,
  setCameraPreset: (preset) => set({ cameraPreset: preset }),

  selectionEnabled: false,
  selectedRegion: null,
  toggleSelection: () => set((s) => ({
    selectionEnabled: !s.selectionEnabled,
    selectedRegion: s.selectionEnabled ? null : s.selectedRegion,
    // Disable measurement and inspect when enabling selection (they conflict)
    measurementEnabled: s.selectionEnabled ? s.measurementEnabled : false,
    inspectEnabled: s.selectionEnabled ? s.inspectEnabled : false,
    inspectHoveredRegionId: s.selectionEnabled ? s.inspectHoveredRegionId : null,
    inspectLockedRegionId: s.selectionEnabled ? s.inspectLockedRegionId : null,
  })),
  setSelectedRegion: (region) => set({ selectedRegion: region }),
  clearSelection: () => set({ selectedRegion: null }),

  // Inspect Mode
  inspectEnabled: false,
  inspectHoveredRegionId: null,
  inspectLockedRegionId: null,
  highlightedParamName: null,
  inspectMappings: [],
  toggleInspect: () => set((s) => ({
    inspectEnabled: !s.inspectEnabled,
    inspectHoveredRegionId: null,
    inspectLockedRegionId: null,
    highlightedParamName: s.inspectEnabled ? s.highlightedParamName : null,
    // Disable measurement and selection when enabling inspect
    measurementEnabled: s.inspectEnabled ? s.measurementEnabled : false,
    selectionEnabled: s.inspectEnabled ? s.selectionEnabled : false,
    selectedRegion: s.inspectEnabled ? s.selectedRegion : null,
  })),
  setInspectHoveredRegion: (id) => set({ inspectHoveredRegionId: id }),
  lockInspectRegion: (id) => set({ inspectLockedRegionId: id, inspectHoveredRegionId: null }),
  setHighlightedParamName: (name) => set({ highlightedParamName: name }),
  setInspectMappings: (mappings) => set({ inspectMappings: mappings }),
  clearInspect: () => set({
    inspectEnabled: false,
    inspectHoveredRegionId: null,
    inspectLockedRegionId: null,
    highlightedParamName: null,
    inspectMappings: [],
  }),
}));
