/**
 * AssemblyToolbar -- Top toolbar for interaction mode switching and panel toggles.
 *
 * Follows the same visual pattern as ViewerToolbar.tsx: glass panel with
 * icon buttons, dividers, and active state highlighting.
 */
import {
  MousePointer2,
  Move,
  Hand,
  Ruler,
  TreePine,
  Settings2,
  Camera,
  Maximize2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAssemblyStore, type InteractionMode } from '../useAssemblyStore';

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

interface AssemblyToolbarProps {
  showTree: boolean;
  onToggleTree: () => void;
  showProperties: boolean;
  onToggleProperties: () => void;
}

export function AssemblyToolbar({
  showTree,
  onToggleTree,
  showProperties,
  onToggleProperties,
}: AssemblyToolbarProps) {
  const interactionMode = useAssemblyStore((s) => s.interactionMode);
  const setInteractionMode = useAssemblyStore((s) => s.setInteractionMode);

  const btnBase =
    'p-2 md:p-1.5 rounded-md transition-all duration-150 relative group';
  const btnActive = 'bg-[var(--accent-muted)] text-[var(--accent)]';
  const btnInactive =
    'text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.05]';

  const handleScreenshot = () => {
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
      } catch {
        // Fall through to download
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `assembly-screenshot-${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success('Screenshot downloaded');
    }, 'image/png');
  };

  const handleFullscreen = () => {
    const container = document.querySelector('.assembly-viewer-container');
    if (!container) return;
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      container.requestFullscreen();
    }
  };

  return (
    <div
      className="absolute top-3 left-3 flex items-center gap-0.5 px-1.5 py-1 rounded-xl glass border border-[var(--border-subtle)] z-10 overflow-x-auto md:overflow-x-visible max-w-[calc(100%-24px)]"
      data-tour="assembly-toolbar"
    >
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

      {/* Panel toggles */}
      <button
        onClick={onToggleTree}
        className={`${btnBase} ${showTree ? btnActive : btnInactive}`}
        title="Assembly Tree (T)"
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

      <Divider />

      {/* Utility buttons */}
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
        title="Fullscreen (F)"
      >
        <Maximize2 className="w-5 h-5 md:w-4 md:h-4" />
      </button>
    </div>
  );
}

function Divider() {
  return <div className="w-px h-5 bg-[var(--border-subtle)] mx-0.5" />;
}
