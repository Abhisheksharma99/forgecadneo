/**
 * useKeyboardShortcuts — Global keyboard shortcuts hook.
 * Called in App.tsx. Checks e.target.tagName to skip in inputs/textareas.
 */
import { useEffect, useState, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { useCommandPaletteStore } from '../store/commandPaletteStore';
import { useViewerState } from '../components/viewer/useViewerState';
import { useAppModeStore } from '../store/appModeStore';
import { triggerFlip } from '../components/FlipCurtain';

function isInputElement(target: EventTarget | null): boolean {
  if (!target) return false;
  const el = target as HTMLElement;
  const tag = el.tagName?.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

export function useKeyboardShortcuts() {
  const [showShortcutsHelp, setShowShortcutsHelp] = useState(false);
  const location = useLocation();
  const isOnWorkspace = location.pathname === '/create' || location.pathname === '/app';

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    // Cmd/Ctrl+K — always opens command palette, even in inputs
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
      e.preventDefault();
      useCommandPaletteStore.getState().toggle();
      return;
    }

    // Cmd/Ctrl+Shift+M — flip mode (works outside inputs)
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === 'M') {
      e.preventDefault();
      const { mode, busyCount } = useAppModeStore.getState();
      if (busyCount === 0) {
        triggerFlip(mode === 'forge' ? 'draft' : 'forge');
      }
      return;
    }

    // Escape — close modals
    if (e.key === 'Escape') {
      if (useCommandPaletteStore.getState().isOpen) {
        useCommandPaletteStore.getState().close();
        return;
      }
      if (showShortcutsHelp) {
        setShowShortcutsHelp(false);
        return;
      }
    }

    // Skip rest if in input elements
    if (isInputElement(e.target)) return;

    // Only process viewer shortcuts on workspace routes
    if (!isOnWorkspace) return;

    const state = useViewerState.getState();

    switch (e.key) {
      case 'w':
      case 'W':
        state.setViewMode(state.viewMode === 'wireframe' ? 'solid' : 'wireframe');
        break;
      case 'x':
      case 'X':
        state.toggleCrossSection();
        break;
      case 'm':
      case 'M':
        state.toggleMeasurement();
        break;
      case 'r':
      case 'R':
        state.toggleAutoRotate();
        break;
      case 'f':
      case 'F': {
        const container = document.querySelector('.stl-viewer-container');
        if (!container) break;
        if (document.fullscreenElement) document.exitFullscreen();
        else container.requestFullscreen();
        break;
      }
      case 's':
      case 'S': {
        e.preventDefault();
        const canvas = document.querySelector('.stl-viewer-container canvas') as HTMLCanvasElement;
        if (!canvas) break;
        canvas.toBlob((blob) => {
          if (!blob) return;
          try { navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); } catch {}
        }, 'image/png');
        break;
      }
      case '?':
        setShowShortcutsHelp(true);
        break;
      case '1':
        state.setCameraPreset('front');
        break;
      case '2':
        state.setCameraPreset('back');
        break;
      case '3':
        state.setCameraPreset('left');
        break;
      case '4':
        state.setCameraPreset('right');
        break;
      case '5':
        state.setCameraPreset('top');
        break;
      case '6':
        state.setCameraPreset('bottom');
        break;
      case '0':
        state.setCameraPreset('isometric');
        break;
    }
  }, [isOnWorkspace, showShortcutsHelp]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  return { showShortcutsHelp, setShowShortcutsHelp };
}
