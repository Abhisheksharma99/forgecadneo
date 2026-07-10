/**
 * FlipToggle — Shared 2D⇄3D mode toggle slider.
 * CSS-var styled, aria-labelled, shows tooltip when busy.
 * Used in: LandingPage nav, StaticPageLayout nav, Dashboard header, PromptWorkspace header.
 */
import { useAppModeStore, type AppMode } from '../store/appModeStore';
import { triggerFlip } from './FlipCurtain';

interface FlipToggleProps {
  className?: string;
}

export function FlipToggle({ className = '' }: FlipToggleProps) {
  const mode = useAppModeStore((s) => s.mode);
  const busyCount = useAppModeStore((s) => s.busyCount);
  const busy = busyCount > 0;
  const targetMode: AppMode = mode === 'forge' ? 'draft' : 'forge';

  const handleClick = () => {
    if (busy) return;
    triggerFlip(targetMode);
  };

  const label = mode === 'forge' ? 'Switch to 2D Draft mode' : 'Switch to 3D Forge mode';
  const tooltip = busy
    ? 'Wait for the current generation to finish'
    : mode === 'forge'
    ? 'Go to 2D Draft mode'
    : 'Go to 3D Forge mode';

  return (
    <button
      onClick={handleClick}
      disabled={busy}
      aria-label={label}
      title={tooltip}
      className={`group relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all duration-200 ${
        busy
          ? 'opacity-40 cursor-not-allowed border-[var(--border-subtle)] text-[var(--text-subtle)]'
          : 'border-[var(--border-default)] text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)] hover:bg-[var(--accent-subtle)] cursor-pointer'
      } ${className}`}
      style={{ fontFamily: 'var(--font-mono)' }}
    >
      {/* Slider track */}
      <span className="relative inline-flex w-8 h-4 rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] flex-shrink-0 overflow-hidden">
        <span
          className="absolute top-0.5 w-3 h-3 rounded-full transition-all duration-300"
          style={{
            background: 'var(--accent)',
            left: mode === 'forge' ? '2px' : 'calc(100% - 14px)',
          }}
        />
      </span>
      <span>{mode === 'forge' ? '3D' : '2D'}</span>
      <span className="text-[var(--border-strong)]">⇄</span>
      <span>{mode === 'forge' ? '2D' : '3D'}</span>
    </button>
  );
}
