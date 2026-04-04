/**
 * ViewerToolbar — Floating glass toolbar for 3D viewer controls.
 * Groups: View Mode | Material | Tools (Section, Measure, Screenshot, Rotate, Fullscreen) | Projection
 */
import { useState, useRef, useEffect } from 'react';
import {
  Box,
  Grid3X3,
  Scan,
  Waypoints,
  Palette,
  Scissors,
  Ruler,
  Scaling,
  Camera,
  RotateCw,
  Maximize2,
  Eye,
  Trash2,
  MousePointerClick,
  ScanSearch,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useViewerState, MATERIAL_PRESETS, type ViewMode } from './useViewerState';

const VIEW_MODES: { mode: ViewMode; icon: typeof Box; label: string }[] = [
  { mode: 'solid', icon: Box, label: 'Solid' },
  { mode: 'wireframe', icon: Grid3X3, label: 'Wireframe' },
  { mode: 'xray', icon: Scan, label: 'X-Ray' },
  { mode: 'edges', icon: Waypoints, label: 'Edges' },
];

export function ViewerToolbar() {
  const [showMaterials, setShowMaterials] = useState(false);
  const materialDropdownRef = useRef<HTMLDivElement>(null);

  const viewMode = useViewerState((s) => s.viewMode);
  const setViewMode = useViewerState((s) => s.setViewMode);
  const materialPreset = useViewerState((s) => s.materialPreset);
  const setMaterialPreset = useViewerState((s) => s.setMaterialPreset);
  const crossSectionEnabled = useViewerState((s) => s.crossSectionEnabled);
  const toggleCrossSection = useViewerState((s) => s.toggleCrossSection);
  const measurementEnabled = useViewerState((s) => s.measurementEnabled);
  const toggleMeasurement = useViewerState((s) => s.toggleMeasurement);
  const clearMeasurements = useViewerState((s) => s.clearMeasurements);
  const dimensionsEnabled = useViewerState((s) => s.dimensionsEnabled);
  const toggleDimensions = useViewerState((s) => s.toggleDimensions);
  const selectionEnabled = useViewerState((s) => s.selectionEnabled);
  const toggleSelection = useViewerState((s) => s.toggleSelection);
  const selectedRegion = useViewerState((s) => s.selectedRegion);
  const clearSelection = useViewerState((s) => s.clearSelection);
  const inspectEnabled = useViewerState((s) => s.inspectEnabled);
  const toggleInspect = useViewerState((s) => s.toggleInspect);
  const autoRotate = useViewerState((s) => s.autoRotate);
  const toggleAutoRotate = useViewerState((s) => s.toggleAutoRotate);
  const isOrthographic = useViewerState((s) => s.isOrthographic);
  const toggleProjection = useViewerState((s) => s.toggleProjection);

  // Close material dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (materialDropdownRef.current && !materialDropdownRef.current.contains(e.target as Node)) {
        setShowMaterials(false);
      }
    };
    if (showMaterials) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showMaterials]);

  const handleScreenshot = () => {
    const canvas = document.querySelector('.stl-viewer-container canvas') as HTMLCanvasElement;
    if (!canvas) {
      toast.error('No 3D viewer found');
      return;
    }

    canvas.toBlob(async (blob) => {
      if (!blob) {
        toast.error('Failed to capture screenshot');
        return;
      }

      // Try clipboard first (requires HTTPS + focus + permissions)
      try {
        if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          toast.success('Screenshot copied to clipboard');
          return;
        }
      } catch {
        // Clipboard unavailable or denied — fall through to download
      }

      // Fallback: download the file
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `forgecad-screenshot-${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success('Screenshot downloaded');
    }, 'image/png');
  };

  const handleFullscreen = () => {
    const container = document.querySelector('.stl-viewer-container');
    if (!container) return;
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      container.requestFullscreen();
    }
  };

  const btnBase = 'p-2 md:p-1.5 rounded-md transition-all duration-150 relative group';
  const btnActive = 'bg-[var(--accent-muted)] text-[var(--accent)]';
  const btnInactive = 'text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.05]';

  return (
    <div className="absolute top-3 left-3 flex items-center gap-0.5 px-1.5 py-1 rounded-xl glass border border-[var(--border-subtle)] z-10 overflow-x-auto md:overflow-x-visible max-w-[calc(100%-24px)]" data-tour="toolbar">
      {/* View modes */}
      {VIEW_MODES.map(({ mode, icon: Icon, label }) => (
        <button
          key={mode}
          onClick={() => setViewMode(mode)}
          className={`${btnBase} ${viewMode === mode ? btnActive : btnInactive}`}
          title={label}
        >
          <Icon className="w-5 h-5 md:w-4 md:h-4" />
        </button>
      ))}

      <Divider />

      {/* Material picker */}
      <div className="relative" ref={materialDropdownRef}>
        <button
          onClick={() => setShowMaterials(!showMaterials)}
          className={`${btnBase} ${showMaterials ? btnActive : btnInactive}`}
          title="Material"
        >
          <Palette className="w-5 h-5 md:w-4 md:h-4" />
        </button>
        {showMaterials && (
          <div className="absolute top-full left-0 mt-2 p-2 rounded-xl glass-strong border border-[var(--border-subtle)] w-56 md:w-48 z-50">
            <p className="text-[10px] text-[var(--text-subtle)] uppercase tracking-wider mb-2 px-1" style={{ fontFamily: 'var(--font-mono)' }}>
              Material
            </p>
            <div className="grid grid-cols-4 gap-1.5">
              {Object.entries(MATERIAL_PRESETS).map(([key, preset]) => (
                <button
                  key={key}
                  onClick={() => { setMaterialPreset(key); setShowMaterials(false); }}
                  className={`w-11 h-11 md:w-9 md:h-9 rounded-lg border-2 transition-all ${
                    materialPreset === key
                      ? 'border-[var(--accent)] scale-110 shadow-lg'
                      : 'border-transparent hover:border-[var(--border-strong)]'
                  }`}
                  style={{
                    backgroundColor: preset.color,
                    opacity: preset.opacity < 1 ? 0.5 : 1,
                  }}
                  title={preset.label}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      <Divider />

      {/* Cross-section */}
      <button
        onClick={toggleCrossSection}
        className={`${btnBase} ${crossSectionEnabled ? btnActive : btnInactive}`}
        title="Cross-Section (X)"
      >
        <Scissors className="w-5 h-5 md:w-4 md:h-4" />
      </button>

      {/* Measurement */}
      <button
        onClick={toggleMeasurement}
        className={`${btnBase} ${measurementEnabled ? btnActive : btnInactive}`}
        title="Measure (M)"
      >
        <Ruler className="w-5 h-5 md:w-4 md:h-4" />
      </button>

      {measurementEnabled && (
        <button
          onClick={clearMeasurements}
          className={`${btnBase} text-[var(--error)] hover:bg-[var(--error)]/10`}
          title="Clear measurements"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}

      {/* Part Selection */}
      <button
        onClick={toggleSelection}
        className={`${btnBase} ${selectionEnabled ? btnActive : btnInactive}`}
        title="Select Region (P)"
        aria-label="Select Region"
        aria-pressed={selectionEnabled}
      >
        <MousePointerClick className="w-5 h-5 md:w-4 md:h-4" />
      </button>

      {selectionEnabled && selectedRegion && (
        <button
          onClick={clearSelection}
          className={`${btnBase} text-[var(--error)] hover:bg-[var(--error)]/10`}
          title="Clear selection"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}

      {/* Inspect Parameters */}
      <button
        onClick={toggleInspect}
        className={`${btnBase} ${inspectEnabled ? btnActive : btnInactive}`}
        title="Inspect Parameters (I)"
        aria-label="Inspect Parameters"
        aria-pressed={inspectEnabled}
      >
        <ScanSearch className="w-5 h-5 md:w-4 md:h-4" />
      </button>

      {/* Dimensions */}
      <button
        onClick={toggleDimensions}
        className={`${btnBase} ${dimensionsEnabled ? btnActive : btnInactive}`}
        title="Dimensions (D)"
      >
        <Scaling className="w-5 h-5 md:w-4 md:h-4" />
      </button>

      <Divider />

      {/* Screenshot */}
      <button
        onClick={handleScreenshot}
        className={`${btnBase} ${btnInactive}`}
        title="Screenshot (S)"
      >
        <Camera className="w-5 h-5 md:w-4 md:h-4" />
      </button>

      {/* Auto-rotate */}
      <button
        onClick={toggleAutoRotate}
        className={`${btnBase} ${autoRotate ? btnActive : btnInactive}`}
        title="Auto-Rotate (R)"
      >
        <RotateCw className="w-5 h-5 md:w-4 md:h-4" />
      </button>

      {/* Fullscreen */}
      <button
        onClick={handleFullscreen}
        className={`${btnBase} ${btnInactive}`}
        title="Fullscreen (F)"
      >
        <Maximize2 className="w-5 h-5 md:w-4 md:h-4" />
      </button>

      <Divider />

      {/* Ortho/Persp toggle */}
      <button
        onClick={toggleProjection}
        className={`${btnBase} flex items-center gap-1 px-2 ${btnInactive}`}
        title={isOrthographic ? 'Switch to Perspective' : 'Switch to Orthographic'}
      >
        {isOrthographic ? <Box className="w-5 h-5 md:w-4 md:h-4" /> : <Eye className="w-5 h-5 md:w-4 md:h-4" />}
        <span className="text-[10px] font-medium" style={{ fontFamily: 'var(--font-mono)' }}>
          {isOrthographic ? 'Ortho' : 'Persp'}
        </span>
      </button>
    </div>
  );
}

function Divider() {
  return <div className="w-px h-5 bg-[var(--border-subtle)] mx-0.5" />;
}
