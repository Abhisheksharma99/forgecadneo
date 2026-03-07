/**
 * AssemblyToolbarEnhanced -- Extended toolbar with view modes, color modes,
 * section cut controls, BOM, instructions, and isolation features.
 *
 * Replaces the original AssemblyToolbar with a feature-rich toolbar
 * that differentiates from competitors.
 */
import { useState, useCallback } from 'react';
import {
  MousePointer2,
  Move,
  Hand,
  Ruler,
  TreePine,
  Settings2,
  Camera,
  Maximize2,
  Eye,
  Scissors,
  ClipboardList,
  BookOpen,
  Palette,
  BarChart3,
  Focus,
  Box,
  Download,
  RotateCcw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAssemblyStore, type InteractionMode } from '../useAssemblyStore';

type ViewModeType = 'solid' | 'xray' | 'wireframe' | 'ghosted';
type ColorModeType = 'part-color' | 'by-step' | 'by-material' | 'monochrome';

const MODES: {
  mode: InteractionMode;
  icon: typeof MousePointer2;
  label: string;
  shortcut: string;
}[] = [
  { mode: 'orbit', icon: Hand, label: 'Orbit', shortcut: 'O' },
  { mode: 'select', icon: MousePointer2, label: 'Select', shortcut: 'V' },
  { mode: 'drag', icon: Move, label: 'Move Part', shortcut: 'G' },
  { mode: 'measure', icon: Ruler, label: 'Measure', shortcut: 'M' },
];

const VIEW_MODES: { mode: ViewModeType; label: string }[] = [
  { mode: 'solid', label: 'Solid' },
  { mode: 'xray', label: 'X-Ray' },
  { mode: 'wireframe', label: 'Wire' },
  { mode: 'ghosted', label: 'Ghost' },
];

const COLOR_MODES: { mode: ColorModeType; label: string }[] = [
  { mode: 'part-color', label: 'Part Color' },
  { mode: 'by-step', label: 'By Step' },
  { mode: 'by-material', label: 'By Material' },
  { mode: 'monochrome', label: 'Mono' },
];

interface AssemblyToolbarEnhancedProps {
  showTree: boolean;
  onToggleTree: () => void;
  showProperties: boolean;
  onToggleProperties: () => void;
  showStats: boolean;
  onToggleStats: () => void;
  showBOM: boolean;
  onToggleBOM: () => void;
  showInstructions: boolean;
  onToggleInstructions: () => void;
}

export function AssemblyToolbarEnhanced({
  showTree,
  onToggleTree,
  showProperties,
  onToggleProperties,
  showStats,
  onToggleStats,
  showBOM,
  onToggleBOM,
  showInstructions,
  onToggleInstructions,
}: AssemblyToolbarEnhancedProps) {
  const interactionMode = useAssemblyStore((s) => s.interactionMode);
  const setInteractionMode = useAssemblyStore((s) => s.setInteractionMode);
  const viewMode = useAssemblyStore((s) => s.viewMode);
  const setViewMode = useAssemblyStore((s) => s.setViewMode);
  const colorMode = useAssemblyStore((s) => s.colorMode);
  const setColorMode = useAssemblyStore((s) => s.setColorMode);
  const isolatedPartId = useAssemblyStore((s) => s.isolatedPartId);
  const setIsolatedPart = useAssemblyStore((s) => s.setIsolatedPart);
  const selectedPartId = useAssemblyStore((s) => s.selectedPartId);
  const showBoundingBoxes = useAssemblyStore((s) => s.showBoundingBoxes);
  const toggleBoundingBoxes = useAssemblyStore((s) => s.toggleBoundingBoxes);
  const sectionEnabled = useAssemblyStore((s) => s.sectionEnabled);
  const toggleSection = useAssemblyStore((s) => s.toggleSection);

  const [showViewDropdown, setShowViewDropdown] = useState(false);
  const [showColorDropdown, setShowColorDropdown] = useState(false);

  const btnBase =
    'p-2 md:p-1.5 rounded-md transition-all duration-150 relative group';
  const btnActive = 'bg-[var(--accent-muted)] text-[var(--accent)]';
  const btnInactive =
    'text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.05]';

  const handleScreenshot = useCallback(() => {
    const canvas = document.querySelector(
      '.assembly-viewer-container canvas',
    ) as HTMLCanvasElement;
    if (!canvas) {
      toast.error('No 3D viewer found');
      return;
    }

    canvas.toBlob(async (blob) => {
      if (!blob) {
        toast.error('Failed to capture screenshot');
        return;
      }
      try {
        if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
          await navigator.clipboard.write([
            new ClipboardItem({ 'image/png': blob }),
          ]);
          toast.success('Screenshot copied to clipboard');
          return;
        }
      } catch { /* fall through */ }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `assembly-${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success('Screenshot downloaded');
    }, 'image/png');
  }, []);

  const handleFullscreen = useCallback(() => {
    const container = document.querySelector('.assembly-viewer-container');
    if (!container) return;
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      container.requestFullscreen();
    }
  }, []);

  const handleExportAssembly = useCallback(() => {
    const store = useAssemblyStore.getState();
    const exportData = {
      exportedAt: new Date().toISOString(),
      parts: store.parts.map((p) => ({
        id: p.id,
        name: p.name,
        assemblyStep: p.assemblyStep,
        position: p.assembledPosition,
        rotation: p.assembledRotation,
        color: p.color,
        materialPreset: p.materialPreset,
        visible: p.visible,
        locked: p.locked,
      })),
      annotations: store.annotations,
      measurements: store.measurements.map((m) => {
        const a = store.parts.find((p) => p.id === m.partIdA);
        const b = store.parts.find((p) => p.id === m.partIdB);
        return {
          id: m.id,
          partA: a?.name || m.partIdA,
          partB: b?.name || m.partIdB,
        };
      }),
      settings: {
        viewMode: store.viewMode,
        colorMode: store.colorMode,
        explodeDistance: store.explodeDistance,
      },
    };

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `assembly-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success('Assembly data exported');
  }, []);

  const handleResetView = useCallback(() => {
    const store = useAssemblyStore.getState();
    store.setViewMode('solid');
    store.setColorMode('part-color');
    store.setIsolatedPart(null);
    store.showAllParts();
    store.clearMeasurements();
    if (store.sectionEnabled) store.toggleSection();
    if (store.showBoundingBoxes) store.toggleBoundingBoxes();
    store.setExplodeProgress(0);
    toast.success('View reset');
  }, []);

  const handleIsolate = useCallback(() => {
    if (isolatedPartId) {
      setIsolatedPart(null);
      toast.success('Isolation cleared');
    } else if (selectedPartId) {
      setIsolatedPart(selectedPartId);
      toast.success('Part isolated — click again to exit');
    } else {
      toast('Select a part first to isolate', { icon: '🎯' });
    }
  }, [isolatedPartId, selectedPartId, setIsolatedPart]);

  return (
    <div className="absolute top-3 left-3 flex flex-col gap-2 z-10 max-w-[calc(100%-24px)]">
      {/* Primary toolbar row */}
      <div className="flex items-center gap-0.5 px-1.5 py-1 rounded-xl glass border border-[var(--border-subtle)] overflow-x-auto md:overflow-x-visible">
        {/* Interaction modes */}
        {MODES.map(({ mode, icon: Icon, label, shortcut }) => (
          <button
            key={mode}
            onClick={() => setInteractionMode(mode)}
            className={`${btnBase} ${interactionMode === mode ? btnActive : btnInactive}`}
            title={`${label} (${shortcut})`}
          >
            <Icon className="w-5 h-5 md:w-4 md:h-4" />
          </button>
        ))}

        <Divider />

        {/* View mode dropdown */}
        <div className="relative">
          <button
            onClick={() => {
              setShowViewDropdown(!showViewDropdown);
              setShowColorDropdown(false);
            }}
            className={`${btnBase} ${viewMode !== 'solid' ? btnActive : btnInactive} flex items-center gap-1`}
            title="View Mode"
          >
            <Eye className="w-5 h-5 md:w-4 md:h-4" />
            <span className="text-[9px] hidden md:inline" style={{ fontFamily: 'var(--font-mono)' }}>
              {VIEW_MODES.find((v) => v.mode === viewMode)?.label}
            </span>
          </button>
          {showViewDropdown && (
            <div className="absolute top-full left-0 mt-1 glass rounded-lg border border-[var(--border-subtle)] py-1 min-w-[100px] z-20">
              {VIEW_MODES.map((v) => (
                <button
                  key={v.mode}
                  onClick={() => {
                    setViewMode(v.mode);
                    setShowViewDropdown(false);
                  }}
                  className={`w-full px-3 py-1.5 text-left text-[11px] transition-colors ${
                    viewMode === v.mode
                      ? 'text-[var(--accent)] bg-[var(--accent-muted)]'
                      : 'text-[var(--text-secondary)] hover:bg-white/[0.05]'
                  }`}
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {v.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Color mode dropdown */}
        <div className="relative">
          <button
            onClick={() => {
              setShowColorDropdown(!showColorDropdown);
              setShowViewDropdown(false);
            }}
            className={`${btnBase} ${colorMode !== 'part-color' ? btnActive : btnInactive}`}
            title="Color Mode"
          >
            <Palette className="w-5 h-5 md:w-4 md:h-4" />
          </button>
          {showColorDropdown && (
            <div className="absolute top-full left-0 mt-1 glass rounded-lg border border-[var(--border-subtle)] py-1 min-w-[110px] z-20">
              {COLOR_MODES.map((c) => (
                <button
                  key={c.mode}
                  onClick={() => {
                    setColorMode(c.mode);
                    setShowColorDropdown(false);
                  }}
                  className={`w-full px-3 py-1.5 text-left text-[11px] transition-colors ${
                    colorMode === c.mode
                      ? 'text-[var(--accent)] bg-[var(--accent-muted)]'
                      : 'text-[var(--text-secondary)] hover:bg-white/[0.05]'
                  }`}
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {c.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <Divider />

        {/* Section Cut */}
        <button
          onClick={toggleSection}
          className={`${btnBase} ${sectionEnabled ? btnActive : btnInactive}`}
          title="Section Cut (X)"
        >
          <Scissors className="w-5 h-5 md:w-4 md:h-4" />
        </button>

        {/* Bounding Boxes */}
        <button
          onClick={toggleBoundingBoxes}
          className={`${btnBase} ${showBoundingBoxes ? btnActive : btnInactive}`}
          title="Bounding Boxes (B)"
        >
          <Box className="w-5 h-5 md:w-4 md:h-4" />
        </button>

        {/* Isolate Part */}
        <button
          onClick={handleIsolate}
          className={`${btnBase} ${isolatedPartId ? btnActive : btnInactive}`}
          title="Isolate Selected Part (I)"
        >
          <Focus className="w-5 h-5 md:w-4 md:h-4" />
        </button>

        <Divider />

        {/* Panel toggles */}
        <button
          onClick={onToggleTree}
          className={`${btnBase} ${showTree ? btnActive : btnInactive}`}
          title="Assembly Navigator (T)"
        >
          <TreePine className="w-5 h-5 md:w-4 md:h-4" />
        </button>

        <button
          onClick={onToggleProperties}
          className={`${btnBase} ${showProperties ? btnActive : btnInactive}`}
          title="Properties (P)"
        >
          <Settings2 className="w-5 h-5 md:w-4 md:h-4" />
        </button>

        <button
          onClick={onToggleStats}
          className={`${btnBase} ${showStats ? btnActive : btnInactive}`}
          title="Assembly Stats"
        >
          <BarChart3 className="w-5 h-5 md:w-4 md:h-4" />
        </button>

        <button
          onClick={onToggleBOM}
          className={`${btnBase} ${showBOM ? btnActive : btnInactive}`}
          title="Bill of Materials"
        >
          <ClipboardList className="w-5 h-5 md:w-4 md:h-4" />
        </button>

        <button
          onClick={onToggleInstructions}
          className={`${btnBase} ${showInstructions ? btnActive : btnInactive}`}
          title="Assembly Instructions"
        >
          <BookOpen className="w-5 h-5 md:w-4 md:h-4" />
        </button>

        <Divider />

        {/* Utility */}
        <button
          onClick={handleScreenshot}
          className={`${btnBase} ${btnInactive}`}
          title="Screenshot (S)"
        >
          <Camera className="w-5 h-5 md:w-4 md:h-4" />
        </button>

        <button
          onClick={handleFullscreen}
          className={`${btnBase} ${btnInactive}`}
          title="Fullscreen"
        >
          <Maximize2 className="w-5 h-5 md:w-4 md:h-4" />
        </button>

        <button
          onClick={handleExportAssembly}
          className={`${btnBase} ${btnInactive}`}
          title="Export Assembly Data"
        >
          <Download className="w-5 h-5 md:w-4 md:h-4" />
        </button>

        <button
          onClick={handleResetView}
          className={`${btnBase} ${btnInactive}`}
          title="Reset View (R)"
        >
          <RotateCcw className="w-5 h-5 md:w-4 md:h-4" />
        </button>
      </div>

      {/* Section cut controls (shown when section is active) */}
      {sectionEnabled && <SectionCutControls />}
    </div>
  );
}

function SectionCutControls() {
  const sectionAxis = useAssemblyStore((s) => s.sectionAxis);
  const sectionPosition = useAssemblyStore((s) => s.sectionPosition);
  const setSectionAxis = useAssemblyStore((s) => s.setSectionAxis);
  const setSectionPosition = useAssemblyStore((s) => s.setSectionPosition);

  return (
    <div className="flex items-center gap-2 px-3 py-2 rounded-xl glass border border-[var(--border-subtle)]">
      <Scissors className="w-3 h-3 text-[var(--accent)] shrink-0" />
      <span
        className="text-[9px] text-[var(--text-subtle)] uppercase shrink-0"
        style={{ fontFamily: 'var(--font-mono)' }}
      >
        Section
      </span>

      {/* Axis selector */}
      <div className="flex gap-0.5">
        {(['x', 'y', 'z'] as const).map((axis) => (
          <button
            key={axis}
            onClick={() => setSectionAxis(axis)}
            className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors ${
              sectionAxis === axis
                ? 'bg-[var(--accent-muted)] text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
            }`}
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            {axis.toUpperCase()}
          </button>
        ))}
      </div>

      {/* Position slider */}
      <input
        type="range"
        min={-1}
        max={1}
        step={0.01}
        value={sectionPosition}
        onChange={(e) => setSectionPosition(parseFloat(e.target.value))}
        className="flex-1 h-1 rounded-full appearance-none bg-[var(--bg-elevated)] cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[var(--accent)] [&::-webkit-slider-thumb]:shadow-lg"
      />
      <span
        className="text-[10px] text-[var(--text-muted)] min-w-[30px] text-right shrink-0"
        style={{ fontFamily: 'var(--font-mono)' }}
      >
        {(sectionPosition * 100).toFixed(0)}%
      </span>
    </div>
  );
}

function Divider() {
  return <div className="w-px h-5 bg-[var(--border-subtle)] mx-0.5" />;
}
