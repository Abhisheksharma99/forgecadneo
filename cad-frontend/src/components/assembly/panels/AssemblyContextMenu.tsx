/**
 * AssemblyContextMenu -- Right-click context menu for assembly parts.
 *
 * DOM overlay positioned at mouse coordinates. Reads context from
 * useAssemblyStore.contextMenu and renders action items with lucide icons.
 *
 * Closes on: click outside, Escape key, or any menu item action.
 * Automatically repositions to stay within viewport bounds.
 */
import { useEffect, useRef, useCallback } from 'react';
import {
  Crosshair,
  Focus,
  EyeOff,
  Eye,
  Ruler,
  MessageSquare,
  MousePointer2,
} from 'lucide-react';
import { useAssemblyStore } from '../useAssemblyStore';

interface AssemblyContextMenuProps {
  onFocusPart: (partId: string) => void;
}

export function AssemblyContextMenu({ onFocusPart }: AssemblyContextMenuProps) {
  const contextMenu = useAssemblyStore((s) => s.contextMenu);
  const parts = useAssemblyStore((s) => s.parts);
  const isolatedPartId = useAssemblyStore((s) => s.isolatedPartId);
  const setContextMenu = useAssemblyStore((s) => s.setContextMenu);
  const setSelectedPart = useAssemblyStore((s) => s.setSelectedPart);
  const setIsolatedPart = useAssemblyStore((s) => s.setIsolatedPart);
  const togglePartVisibility = useAssemblyStore((s) => s.togglePartVisibility);
  const showAllParts = useAssemblyStore((s) => s.showAllParts);
  const hideAllExcept = useAssemblyStore((s) => s.hideAllExcept);
  const setMeasurementPending = useAssemblyStore((s) => s.setMeasurementPending);
  const setInteractionMode = useAssemblyStore((s) => s.setInteractionMode);
  const addAnnotation = useAssemblyStore((s) => s.addAnnotation);

  const menuRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    setContextMenu(null);
  }, [setContextMenu]);

  // Close on click outside
  useEffect(() => {
    if (!contextMenu) return;

    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        close();
      }
    };

    window.addEventListener('mousedown', handleMouseDown);
    return () => window.removeEventListener('mousedown', handleMouseDown);
  }, [contextMenu, close]);

  // Close on Escape
  useEffect(() => {
    if (!contextMenu) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [contextMenu, close]);

  // Adjust position to stay within viewport
  useEffect(() => {
    if (!contextMenu || !menuRef.current) return;

    const el = menuRef.current;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let adjustedX = contextMenu.x;
    let adjustedY = contextMenu.y;

    if (adjustedX + rect.width > vw - 8) {
      adjustedX = vw - rect.width - 8;
    }
    if (adjustedY + rect.height > vh - 8) {
      adjustedY = vh - rect.height - 8;
    }

    if (adjustedX !== contextMenu.x || adjustedY !== contextMenu.y) {
      el.style.left = `${Math.max(8, adjustedX)}px`;
      el.style.top = `${Math.max(8, adjustedY)}px`;
    }
  }, [contextMenu]);

  if (!contextMenu) return null;

  const { partId, x, y } = contextMenu;
  const part = parts.find((p) => p.id === partId);
  const partName = part?.name ?? 'Unknown Part';
  const isIsolated = isolatedPartId === partId;

  const handleFocusCamera = () => {
    onFocusPart(partId);
    close();
  };

  const handleIsolate = () => {
    if (isIsolated) {
      setIsolatedPart(null);
    } else {
      setIsolatedPart(partId);
    }
    close();
  };

  const handleHidePart = () => {
    togglePartVisibility(partId);
    close();
  };

  const handleShowAll = () => {
    showAllParts();
    close();
  };

  const handleHideOthers = () => {
    hideAllExcept(partId);
    close();
  };

  const handleMeasureFrom = () => {
    setInteractionMode('measure');
    setMeasurementPending(partId);
    close();
  };

  const handleAddNote = () => {
    const text = window.prompt('Add note for this part:');
    if (text && text.trim()) {
      addAnnotation(partId, text.trim());
    }
    close();
  };

  const handleSelect = () => {
    setSelectedPart(partId);
    close();
  };

  return (
    <div
      ref={menuRef}
      className="fixed z-[100] min-w-[180px] rounded-lg border border-[var(--border-subtle)] shadow-lg backdrop-blur-sm overflow-hidden"
      style={{
        left: `${x}px`,
        top: `${y}px`,
        fontFamily: 'var(--font-mono)',
        backgroundColor: 'color-mix(in srgb, var(--bg-surface) 95%, transparent)',
      }}
    >
      {/* Part name header */}
      <div className="px-3 py-2 border-b border-[var(--border-subtle)]">
        <span
          className="text-[11px] font-bold text-[var(--text-primary)] truncate block"
          title={partName}
        >
          {partName}
        </span>
      </div>

      {/* Menu items */}
      <div className="py-1">
        <MenuItem
          icon={Crosshair}
          label="Focus Camera"
          onClick={handleFocusCamera}
        />
        <MenuItem
          icon={Focus}
          label={isIsolated ? 'Exit Isolation' : 'Isolate Part'}
          onClick={handleIsolate}
        />
        <MenuItem
          icon={EyeOff}
          label="Hide Part"
          onClick={handleHidePart}
        />
        <MenuItem
          icon={Eye}
          label="Show All Parts"
          onClick={handleShowAll}
        />
        <MenuItem
          icon={EyeOff}
          label="Hide Others"
          onClick={handleHideOthers}
        />

        <Separator />

        <MenuItem
          icon={Ruler}
          label="Measure From"
          onClick={handleMeasureFrom}
        />
        <MenuItem
          icon={MessageSquare}
          label="Add Note"
          onClick={handleAddNote}
        />

        <Separator />

        <MenuItem
          icon={MousePointer2}
          label="Select"
          onClick={handleSelect}
        />
      </div>
    </div>
  );
}

// ---- Internal components ----

interface MenuItemProps {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  onClick: () => void;
}

function MenuItem({ icon: Icon, label, onClick }: MenuItemProps) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-[11px] text-[var(--text-secondary)] hover:bg-[var(--accent-muted)] hover:text-[var(--accent)] transition-colors duration-100 cursor-pointer"
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </button>
  );
}

function Separator() {
  return <div className="my-1 h-px bg-[var(--border-subtle)]" />;
}
