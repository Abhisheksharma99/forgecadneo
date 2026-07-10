import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export type AppMode = 'forge' | 'draft';

interface AppModeState {
  mode: AppMode;
  _hasHydrated: boolean;
  busyCount: number;
  setHasHydrated: (v: boolean) => void;
  setMode: (m: AppMode) => void;
  flip: () => void;
  incrementBusy: () => void;
  decrementBusy: () => void;
}

function applyModeToDOM(mode: AppMode) {
  document.documentElement.dataset.mode = mode;
}

export const useAppModeStore = create<AppModeState>()(
  persist(
    (set, get) => ({
      mode: 'forge',
      _hasHydrated: false,
      busyCount: 0,
      setHasHydrated: (v) => set({ _hasHydrated: v }),
      setMode: (m) => {
        set({ mode: m });
        applyModeToDOM(m);
      },
      flip: () => {
        const next: AppMode = get().mode === 'forge' ? 'draft' : 'forge';
        set({ mode: next });
        applyModeToDOM(next);
      },
      incrementBusy: () => set((s) => ({ busyCount: s.busyCount + 1 })),
      decrementBusy: () => set((s) => ({ busyCount: Math.max(0, s.busyCount - 1) })),
    }),
    {
      name: 'forgecad-app-mode',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ mode: state.mode }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          applyModeToDOM(state.mode);
          state.setHasHydrated(true);
        }
      },
    }
  )
);
