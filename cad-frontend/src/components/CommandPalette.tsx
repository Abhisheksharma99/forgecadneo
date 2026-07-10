/**
 * CommandPalette — Cmd+K command palette with fuzzy search.
 * Portal-rendered with backdrop blur and keyboard navigation.
 */
import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  Home,
  PlusCircle,
  User,
  Shield,
  Box,
  Grid3X3,
  Scan,
  Waypoints,
  RotateCcw,
  Scissors,
  Ruler,
  Camera,
  RotateCw,
  Maximize2,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Crosshair,
  ToggleLeft,
  type LucideIcon,
} from 'lucide-react';
import { useCommandPaletteStore } from '../store/commandPaletteStore';
import { useViewerState } from './viewer/useViewerState';
import { useAppModeStore } from '../store/appModeStore';
import { triggerFlip } from './FlipCurtain';

interface CommandAction {
  id: string;
  label: string;
  group: string;
  icon: LucideIcon;
  shortcut?: string;
  action: () => void;
  available?: () => boolean;
}

// Fuzzy match: score characters in order, bonus for consecutive + word-start
function fuzzyScore(query: string, target: string): number {
  const q = query.toLowerCase();
  const t = target.toLowerCase();
  let score = 0;
  let qi = 0;
  let prevMatch = -2;

  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      score += 1;
      if (ti === prevMatch + 1) score += 2; // consecutive bonus
      if (ti === 0 || t[ti - 1] === ' ' || t[ti - 1] === '-') score += 3; // word-start bonus
      prevMatch = ti;
      qi++;
    }
  }

  return qi === q.length ? score : 0;
}

export function CommandPalette() {
  const isOpen = useCommandPaletteStore((s) => s.isOpen);
  const close = useCommandPaletteStore((s) => s.close);
  const navigate = useNavigate();
  const location = useLocation();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const viewerState = useViewerState;
  const isOnCreate = location.pathname === '/create';
  const currentMode = useAppModeStore((s) => s.mode);
  const isBusy = useAppModeStore((s) => s.busyCount > 0);

  // Build action list
  const allActions: CommandAction[] = useMemo(() => {
    const flipLabel = currentMode === 'forge' ? 'Flip to Draft mode (2D)' : 'Flip to Forge mode (3D)';
    const flipTarget = currentMode === 'forge' ? 'draft' : 'forge';
    const actions: CommandAction[] = [
      // Mode
      {
        id: 'mode-flip',
        label: flipLabel,
        group: 'Mode',
        icon: ToggleLeft,
        shortcut: '⌘⇧M',
        action: () => { if (!isBusy) triggerFlip(flipTarget); },
        available: () => !isBusy,
      },

      // Navigation
      { id: 'nav-dashboard', label: 'Go to Dashboard', group: 'Navigation', icon: Home, action: () => navigate('/dashboard') },
      { id: 'nav-create', label: 'Create New Model', group: 'Navigation', icon: PlusCircle, action: () => navigate('/create') },
      { id: 'nav-profile', label: 'Profile', group: 'Navigation', icon: User, action: () => navigate('/profile') },
      { id: 'nav-admin', label: 'Admin Panel', group: 'Navigation', icon: Shield, action: () => navigate('/admin') },

      // View (only on /create)
      { id: 'view-solid', label: 'Solid View', group: 'View', icon: Box, shortcut: 'W', action: () => viewerState.getState().setViewMode('solid'), available: () => isOnCreate },
      { id: 'view-wireframe', label: 'Wireframe View', group: 'View', icon: Grid3X3, shortcut: 'W', action: () => viewerState.getState().setViewMode('wireframe'), available: () => isOnCreate },
      { id: 'view-xray', label: 'X-Ray View', group: 'View', icon: Scan, action: () => viewerState.getState().setViewMode('xray'), available: () => isOnCreate },
      { id: 'view-edges', label: 'Edges View', group: 'View', icon: Waypoints, action: () => viewerState.getState().setViewMode('edges'), available: () => isOnCreate },
      { id: 'view-reset', label: 'Reset Camera', group: 'View', icon: RotateCcw, action: () => viewerState.getState().setCameraPreset('isometric'), available: () => isOnCreate },
      { id: 'view-front', label: 'Front View', group: 'View', icon: Box, shortcut: '1', action: () => viewerState.getState().setCameraPreset('front'), available: () => isOnCreate },
      { id: 'view-back', label: 'Back View', group: 'View', icon: Box, shortcut: '2', action: () => viewerState.getState().setCameraPreset('back'), available: () => isOnCreate },
      { id: 'view-left', label: 'Left View', group: 'View', icon: ArrowLeft, shortcut: '3', action: () => viewerState.getState().setCameraPreset('left'), available: () => isOnCreate },
      { id: 'view-right', label: 'Right View', group: 'View', icon: ArrowRight, shortcut: '4', action: () => viewerState.getState().setCameraPreset('right'), available: () => isOnCreate },
      { id: 'view-top', label: 'Top View', group: 'View', icon: ArrowUp, shortcut: '5', action: () => viewerState.getState().setCameraPreset('top'), available: () => isOnCreate },
      { id: 'view-bottom', label: 'Bottom View', group: 'View', icon: ArrowDown, shortcut: '6', action: () => viewerState.getState().setCameraPreset('bottom'), available: () => isOnCreate },
      { id: 'view-iso', label: 'Isometric View', group: 'View', icon: Crosshair, shortcut: '0', action: () => viewerState.getState().setCameraPreset('isometric'), available: () => isOnCreate },

      // Tools (only on /create)
      { id: 'tool-section', label: 'Toggle Cross-Section', group: 'Tools', icon: Scissors, shortcut: 'X', action: () => viewerState.getState().toggleCrossSection(), available: () => isOnCreate },
      { id: 'tool-measure', label: 'Toggle Measurement', group: 'Tools', icon: Ruler, shortcut: 'M', action: () => viewerState.getState().toggleMeasurement(), available: () => isOnCreate },
      { id: 'tool-screenshot', label: 'Screenshot to Clipboard', group: 'Tools', icon: Camera, shortcut: 'S', action: () => {
        const canvas = document.querySelector('.stl-viewer-container canvas') as HTMLCanvasElement;
        if (!canvas) return;
        canvas.toBlob((blob) => {
          if (!blob) return;
          try { navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); } catch {}
        }, 'image/png');
      }, available: () => isOnCreate },
      { id: 'tool-rotate', label: 'Toggle Auto-Rotate', group: 'Tools', icon: RotateCw, shortcut: 'R', action: () => viewerState.getState().toggleAutoRotate(), available: () => isOnCreate },
      { id: 'tool-fullscreen', label: 'Toggle Fullscreen', group: 'Tools', icon: Maximize2, shortcut: 'F', action: () => {
        const container = document.querySelector('.stl-viewer-container');
        if (!container) return;
        if (document.fullscreenElement) document.exitFullscreen();
        else container.requestFullscreen();
      }, available: () => isOnCreate },
    ];

    return actions.filter((a) => !a.available || a.available());
  }, [navigate, isOnCreate, currentMode, isBusy]);

  // Filter by query
  const filtered = useMemo(() => {
    if (!query.trim()) return allActions;
    return allActions
      .map((a) => ({ ...a, score: fuzzyScore(query, a.label) + fuzzyScore(query, a.group) * 0.5 }))
      .filter((a) => a.score > 0)
      .sort((a, b) => b.score - a.score);
  }, [query, allActions]);

  // Group filtered results
  const grouped = useMemo(() => {
    const groups: Record<string, typeof filtered> = {};
    for (const item of filtered) {
      if (!groups[item.group]) groups[item.group] = [];
      groups[item.group].push(item);
    }
    return groups;
  }, [filtered]);

  // Reset on open/close
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  // Clamp selected index
  useEffect(() => {
    if (selectedIndex >= filtered.length) setSelectedIndex(Math.max(0, filtered.length - 1));
  }, [filtered.length, selectedIndex]);

  // Scroll selected into view
  useEffect(() => {
    const item = listRef.current?.querySelector(`[data-index="${selectedIndex}"]`);
    item?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  const executeAction = useCallback((action: CommandAction) => {
    close();
    action.action();
  }, [close]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && filtered[selectedIndex]) {
      e.preventDefault();
      executeAction(filtered[selectedIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  }, [filtered, selectedIndex, executeAction, close]);

  if (!isOpen) return null;

  let flatIndex = 0;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[100] flex items-start justify-center pt-[15vh]"
          onClick={(e) => { if (e.target === e.currentTarget) close(); }}
        >
          {/* Backdrop */}
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />

          {/* Panel */}
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="relative w-[560px] max-h-[420px] rounded-2xl glass-strong border border-[var(--border-default)] shadow-2xl overflow-hidden flex flex-col"
            onKeyDown={handleKeyDown}
          >
            {/* Search row */}
            <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--border-subtle)]">
              <Search className="w-4 h-4 text-[var(--text-muted)] flex-shrink-0" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => { setQuery(e.target.value); setSelectedIndex(0); }}
                placeholder="Search commands..."
                className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none"
                style={{ fontFamily: 'var(--font-body)' }}
              />
              <kbd className="px-1.5 py-0.5 text-[10px] text-[var(--text-subtle)] bg-[var(--bg-elevated)] rounded border border-[var(--border-subtle)]" style={{ fontFamily: 'var(--font-mono)' }}>
                Esc
              </kbd>
            </div>

            {/* Results */}
            <div ref={listRef} className="flex-1 overflow-y-auto py-2 max-h-[340px]">
              {filtered.length === 0 ? (
                <div className="px-4 py-8 text-center text-sm text-[var(--text-muted)]">
                  No commands found
                </div>
              ) : (
                Object.entries(grouped).map(([group, items]) => (
                  <div key={group}>
                    <div className="px-4 pt-2 pb-1">
                      <span className="text-[10px] text-[var(--text-subtle)] uppercase tracking-wider font-semibold" style={{ fontFamily: 'var(--font-mono)' }}>
                        {group}
                      </span>
                    </div>
                    {items.map((item) => {
                      const idx = flatIndex++;
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          data-index={idx}
                          onClick={() => executeAction(item)}
                          onMouseEnter={() => setSelectedIndex(idx)}
                          className={`w-full flex items-center gap-3 px-4 py-2 text-left transition-colors ${
                            idx === selectedIndex
                              ? 'bg-[var(--accent-muted)] text-[var(--text-primary)]'
                              : 'text-[var(--text-secondary)] hover:bg-white/[0.03]'
                          }`}
                        >
                          <Icon className="w-4 h-4 flex-shrink-0 text-[var(--text-muted)]" />
                          <span className="flex-1 text-sm">{item.label}</span>
                          {item.shortcut && (
                            <kbd className="px-1.5 py-0.5 text-[10px] text-[var(--text-subtle)] bg-[var(--bg-elevated)] rounded border border-[var(--border-subtle)]" style={{ fontFamily: 'var(--font-mono)' }}>
                              {item.shortcut}
                            </kbd>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
