import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type ViewMode = 'solid' | 'xray' | 'wireframe' | 'ghosted';
export type CameraPreset = 'iso' | 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right';
export type SectionPlane = 'none' | 'xy' | 'yz' | 'zx';
export type MaterialPreset = 'default' | 'plastic' | 'metal' | 'glass' | 'rubber' | 'wood' | 'ceramic' | 'carbon';
export type Point3 = [number, number, number];

export interface MaterialConfig {
  name: string;
  color: number;
  metalness: number;
  roughness: number;
  transmission?: number;
  transparent?: boolean;
  opacity?: number;
}

export const MATERIAL_PRESETS: Record<MaterialPreset, MaterialConfig> = {
  default: { name: 'Default', color: 0x3b82f6, metalness: 0.1, roughness: 0.7 },
  plastic: { name: 'Plastic', color: 0x60a5fa, metalness: 0.0, roughness: 0.6 },
  metal: { name: 'Metal', color: 0x9ca3af, metalness: 0.9, roughness: 0.2 },
  glass: { name: 'Glass', color: 0x93c5fd, metalness: 0.0, roughness: 0.0, transmission: 0.9, transparent: true, opacity: 0.3 },
  rubber: { name: 'Rubber', color: 0x374151, metalness: 0.0, roughness: 0.9 },
  wood: { name: 'Wood', color: 0xd97706, metalness: 0.0, roughness: 0.8 },
  ceramic: { name: 'Ceramic', color: 0xf3f4f6, metalness: 0.0, roughness: 0.3 },
  carbon: { name: 'Carbon Fiber', color: 0x111827, metalness: 0.3, roughness: 0.5 },
};

export interface ViewerState {
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;

  materialPreset: MaterialPreset;
  setMaterialPreset: (preset: MaterialPreset) => void;

  sectionPlane: SectionPlane;
  /** -1 to 1, relative to the model's half extent along the plane normal */
  sectionOffset: number;
  setSectionPlane: (plane: SectionPlane) => void;
  setSectionOffset: (offset: number) => void;

  measureMode: boolean;
  /** At most two points; the distance between them is the measurement */
  measurePoints: Point3[];
  setMeasureMode: (enabled: boolean) => void;
  addMeasurePoint: (point: Point3) => void;
  clearMeasurement: () => void;

  showGrid: boolean;
  showAxes: boolean;
  toggleGrid: () => void;
  toggleAxes: () => void;

  autoRotate: boolean;
  setAutoRotate: (enabled: boolean) => void;
}

export const useViewerStore = create<ViewerState>()(
  persist(
    (set) => ({
      viewMode: 'solid',
      setViewMode: (mode) => set({ viewMode: mode }),

      materialPreset: 'default',
      setMaterialPreset: (preset) => set({ materialPreset: preset }),

      sectionPlane: 'none',
      sectionOffset: 0,
      setSectionPlane: (plane) => set({ sectionPlane: plane, sectionOffset: 0 }),
      setSectionOffset: (offset) => set({ sectionOffset: Math.max(-1, Math.min(1, offset)) }),

      measureMode: false,
      measurePoints: [],
      setMeasureMode: (enabled) => set({ measureMode: enabled, measurePoints: [] }),
      addMeasurePoint: (point) =>
        set((state) => ({ measurePoints: [...state.measurePoints, point].slice(-2) })),
      clearMeasurement: () => set({ measurePoints: [] }),

      showGrid: true,
      showAxes: true,
      toggleGrid: () => set((state) => ({ showGrid: !state.showGrid })),
      toggleAxes: () => set((state) => ({ showAxes: !state.showAxes })),

      autoRotate: false,
      setAutoRotate: (enabled) => set({ autoRotate: enabled }),
    }),
    {
      name: 'forgecad-viewer-settings',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        viewMode: state.viewMode,
        materialPreset: state.materialPreset,
        showGrid: state.showGrid,
        showAxes: state.showAxes,
        autoRotate: state.autoRotate,
      }),
    },
  ),
);
