/**
 * Zustand store for 2D drawing viewer state.
 * NOT persisted — resets on page reload.
 *
 * Sibling components (options popovers etc.) can read and drive the
 * viewer by importing this store directly.
 */
import { create } from 'zustand';

interface DrawingStoreState {
  zoom: number;
  pan: { x: number; y: number };
  hiddenVisible: boolean;
  dimensionsVisible: boolean;

  setZoom: (zoom: number) => void;
  setPan: (pan: { x: number; y: number }) => void;
  setLayerVisible: (layer: 'hidden' | 'dimensions', visible: boolean) => void;
  /** Resets zoom/pan and layer visibility to defaults. */
  reset: () => void;
}

const INITIAL = {
  zoom: 1,
  pan: { x: 0, y: 0 },
  hiddenVisible: true,
  dimensionsVisible: true,
} as const;

export const useDrawingStore = create<DrawingStoreState>()((set) => ({
  ...INITIAL,
  setZoom: (zoom) => set({ zoom }),
  setPan: (pan) => set({ pan }),
  setLayerVisible: (layer, visible) =>
    set(layer === 'hidden' ? { hiddenVisible: visible } : { dimensionsVisible: visible }),
  reset: () => set({ ...INITIAL }),
}));
