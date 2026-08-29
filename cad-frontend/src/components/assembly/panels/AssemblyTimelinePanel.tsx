/**
 * AssemblyTimelinePanel -- Bottom-docked timeline with playback controls.
 *
 * Features:
 * - Play/Pause/Stop/SkipToEnd buttons
 * - Scrub slider with assembly step markers
 * - Playback speed selector
 * - Easing curve selector
 * - Explode distance slider + one-click Assembled/Exploded toggle
 * - Motion simulation controls (Run/Pause, speed, cycle scrub) when the
 *   model declares `// [Motion]` kinematics
 * - Time display
 */
import { useCallback } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Gauge,
  Expand,
  Minimize2,
  Cog,
  Route,
} from 'lucide-react';
import { useAssemblyStore } from '../useAssemblyStore';
import type { EasingFunction } from '../../../types/assembly';

const SPEED_OPTIONS = [0.25, 0.5, 1, 1.5, 2, 4];

/** Motion speeds in mechanism cycles per second */
const MOTION_SPEED_OPTIONS = [
  { value: 0.1, label: '0.1 cyc/s' },
  { value: 0.25, label: '0.25 cyc/s' },
  { value: 0.5, label: '0.5 cyc/s' },
  { value: 1, label: '1 cyc/s' },
  { value: 2, label: '2 cyc/s' },
];

const EASING_OPTIONS: { value: EasingFunction; label: string }[] = [
  { value: 'linear', label: 'Linear' },
  { value: 'easeInOut', label: 'Ease In/Out' },
  { value: 'easeInOutCubic', label: 'Cubic' },
  { value: 'easeOutBack', label: 'Overshoot' },
  { value: 'easeOutElastic', label: 'Elastic' },
  { value: 'easeInOutQuart', label: 'Quart' },
];

export function AssemblyTimelinePanel() {
  const isPlaying = useAssemblyStore((s) => s.isPlaying);
  const playbackTime = useAssemblyStore((s) => s.playbackTime);
  const totalDuration = useAssemblyStore((s) => s.totalDuration);
  const playbackSpeed = useAssemblyStore((s) => s.playbackSpeed);
  const explodeProgress = useAssemblyStore((s) => s.explodeProgress);
  const animationEasing = useAssemblyStore((s) => s.animationEasing);
  const parts = useAssemblyStore((s) => s.parts);

  const play = useAssemblyStore((s) => s.play);
  const pause = useAssemblyStore((s) => s.pause);
  const stop = useAssemblyStore((s) => s.stop);
  const setPlaybackTime = useAssemblyStore((s) => s.setPlaybackTime);
  const setPlaybackSpeed = useAssemblyStore((s) => s.setPlaybackSpeed);
  const setExplodeProgress = useAssemblyStore((s) => s.setExplodeProgress);
  const setAnimationEasing = useAssemblyStore((s) => s.setAnimationEasing);

  const motions = useAssemblyStore((s) => s.motions);
  const isMotionPlaying = useAssemblyStore((s) => s.isMotionPlaying);
  const motionTime = useAssemblyStore((s) => s.motionTime);
  const motionSpeed = useAssemblyStore((s) => s.motionSpeed);
  const playMotion = useAssemblyStore((s) => s.playMotion);
  const pauseMotion = useAssemblyStore((s) => s.pauseMotion);
  const setMotionTime = useAssemblyStore((s) => s.setMotionTime);
  const setMotionSpeed = useAssemblyStore((s) => s.setMotionSpeed);
  const showMotionTraces = useAssemblyStore((s) => s.showMotionTraces);
  const toggleMotionTraces = useAssemblyStore((s) => s.toggleMotionTraces);

  // ---- Handlers ----

  const handlePlayPause = useCallback(() => {
    if (isPlaying) {
      pause();
    } else {
      // Reset to start if at end
      if (playbackTime >= totalDuration) {
        setPlaybackTime(0);
        setExplodeProgress(1);
      }
      play();
    }
  }, [isPlaying, playbackTime, totalDuration, play, pause, setPlaybackTime, setExplodeProgress]);

  const handleScrub = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const time = parseFloat(e.target.value);
      setPlaybackTime(time);
      // Sync explode progress
      const t = time / totalDuration;
      setExplodeProgress(1 - t);
    },
    [totalDuration, setPlaybackTime, setExplodeProgress],
  );

  const handleExplodeSlider = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = parseFloat(e.target.value);
      setExplodeProgress(value);
      // Sync timeline position
      setPlaybackTime((1 - value) * totalDuration);
    },
    [totalDuration, setExplodeProgress, setPlaybackTime],
  );

  const handleSkipToEnd = useCallback(() => {
    setPlaybackTime(totalDuration);
    setExplodeProgress(0);
    pause();
  }, [totalDuration, setPlaybackTime, setExplodeProgress, pause]);

  // One-click Assembled <-> Exploded toggle (spring lerp animates the move)
  const handleExplodeToggle = useCallback(() => {
    const target = explodeProgress > 0.5 ? 0 : 1;
    setExplodeProgress(target);
    setPlaybackTime((1 - target) * totalDuration);
    pause();
  }, [explodeProgress, totalDuration, setExplodeProgress, setPlaybackTime, pause]);

  const handleMotionToggle = useCallback(() => {
    if (isMotionPlaying) {
      pauseMotion();
    } else {
      playMotion();
    }
  }, [isMotionPlaying, playMotion, pauseMotion]);

  const handleMotionScrub = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setMotionTime(parseFloat(e.target.value));
    },
    [setMotionTime],
  );

  // ---- Step markers for the timeline ----
  const maxStep = Math.max(...parts.map((p) => p.assemblyStep), 0);
  const stepMarkers = Array.from({ length: maxStep + 1 }, (_, i) => ({
    step: i,
    timePercent: maxStep > 0 ? (i / maxStep) * 100 : 0,
    partCount: parts.filter((p) => p.assemblyStep === i).length,
  }));

  const formatTime = (seconds: number) => {
    const s = Math.floor(seconds % 60);
    const m = Math.floor(seconds / 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="absolute bottom-0 left-0 right-0 z-10">
      <div className="mx-2 mb-2 glass rounded-xl border border-[var(--border-subtle)] px-4 py-3">
        {/* Timeline scrubber with step markers */}
        <div className="relative mb-3">
          {/* Step markers positioned above the slider */}
          <div className="absolute top-0 left-0 right-0 h-4 pointer-events-none">
            {stepMarkers.map((marker) => (
              <div
                key={marker.step}
                className="absolute top-0 flex flex-col items-center"
                style={{
                  left: `${marker.timePercent}%`,
                  transform: 'translateX(-50%)',
                }}
              >
                <div className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                <span
                  className="text-[8px] text-[var(--text-muted)] whitespace-nowrap mt-0.5"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  S{marker.step}
                </span>
              </div>
            ))}
          </div>

          {/* Scrub slider */}
          <input
            type="range"
            min={0}
            max={totalDuration}
            step={0.01}
            value={playbackTime}
            onChange={handleScrub}
            className="w-full h-1.5 mt-5 rounded-full appearance-none bg-[var(--bg-elevated)] cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[var(--accent)] [&::-webkit-slider-thumb]:shadow-lg"
          />
        </div>

        {/* Controls row */}
        <div className="flex items-center gap-3 flex-wrap">
          {/* Playback controls */}
          <div className="flex items-center gap-1">
            <button
              onClick={() => stop()}
              className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.05] transition-all"
              title="Reset (Home)"
            >
              <SkipBack className="w-4 h-4" />
            </button>

            <button
              onClick={handlePlayPause}
              className="p-2 rounded-lg bg-[var(--accent-muted)] text-[var(--accent)] hover:bg-[var(--accent)]/30 transition-all"
              title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4" />
              )}
            </button>

            <button
              onClick={handleSkipToEnd}
              className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.05] transition-all"
              title="Skip to end (End)"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>

          {/* Time display */}
          <span
            className="text-xs text-[var(--text-muted)] min-w-[60px]"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            {formatTime(playbackTime)} / {formatTime(totalDuration)}
          </span>

          <div className="w-px h-5 bg-[var(--border-subtle)]" />

          {/* Speed selector */}
          <div className="flex items-center gap-1.5">
            <Gauge className="w-3 h-3 text-[var(--text-muted)]" />
            <select
              value={playbackSpeed}
              onChange={(e) => setPlaybackSpeed(parseFloat(e.target.value))}
              className="bg-transparent text-[10px] text-[var(--text-secondary)] border border-[var(--border-subtle)] rounded px-1.5 py-0.5 cursor-pointer"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              {SPEED_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}x
                </option>
              ))}
            </select>
          </div>

          {/* Easing selector */}
          <select
            value={animationEasing}
            onChange={(e) =>
              setAnimationEasing(e.target.value as EasingFunction)
            }
            className="bg-transparent text-[10px] text-[var(--text-secondary)] border border-[var(--border-subtle)] rounded px-1.5 py-0.5 cursor-pointer"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            {EASING_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <div className="w-px h-5 bg-[var(--border-subtle)]" />

          {/* Assembled/Exploded one-click toggle */}
          <button
            onClick={handleExplodeToggle}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[10px] font-medium transition-all border ${
              explodeProgress > 0.5
                ? 'bg-[var(--accent-muted)] text-[var(--accent)] border-[var(--accent)]/40'
                : 'text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-secondary)] hover:bg-white/[0.05]'
            }`}
            title={explodeProgress > 0.5 ? 'Collapse to assembled view' : 'Exploded view'}
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            {explodeProgress > 0.5 ? (
              <Minimize2 className="w-3 h-3" />
            ) : (
              <Expand className="w-3 h-3" />
            )}
            {explodeProgress > 0.5 ? 'Assemble' : 'Explode'}
          </button>

          {/* Explode slider */}
          <div className="flex items-center gap-2 flex-1 min-w-[150px]">
            <Expand className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
            <span
              className="text-[9px] text-[var(--text-subtle)] uppercase shrink-0"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              Explode
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.005}
              value={explodeProgress}
              onChange={handleExplodeSlider}
              className="flex-1 h-1 rounded-full appearance-none bg-[var(--bg-elevated)] cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[var(--accent)] [&::-webkit-slider-thumb]:shadow-lg"
            />
            <span
              className="text-[10px] text-[var(--text-muted)] min-w-[30px] text-right shrink-0"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              {(explodeProgress * 100).toFixed(0)}%
            </span>
          </div>
        </div>

        {/* Motion simulation row -- only when the model declares kinematics */}
        {motions.length > 0 && (
          <div className="flex items-center gap-3 flex-wrap mt-3 pt-3 border-t border-[var(--border-subtle)]">
            <button
              onClick={handleMotionToggle}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-all ${
                isMotionPlaying
                  ? 'bg-[var(--accent)]/25 text-[var(--accent)]'
                  : 'bg-[var(--accent-muted)] text-[var(--accent)] hover:bg-[var(--accent)]/30'
              }`}
              title={isMotionPlaying ? 'Pause motion simulation' : 'Run motion simulation'}
            >
              <Cog className={`w-4 h-4 ${isMotionPlaying ? 'animate-spin' : ''}`} style={{ animationDuration: '2s' }} />
              {isMotionPlaying ? 'Pause' : 'Run'}
            </button>

            <span
              className="text-[9px] text-[var(--text-subtle)] uppercase shrink-0"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              Motion
            </span>

            {/* Cycle scrubber */}
            <input
              type="range"
              min={0}
              max={0.999}
              step={0.001}
              value={motionTime}
              onChange={handleMotionScrub}
              className="flex-1 min-w-[120px] h-1 rounded-full appearance-none bg-[var(--bg-elevated)] cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[var(--accent)] [&::-webkit-slider-thumb]:shadow-lg"
            />
            <span
              className="text-[10px] text-[var(--text-muted)] min-w-[36px] text-right shrink-0"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              {(motionTime * 360).toFixed(0)}&deg;
            </span>

            {/* Motion speed selector */}
            <div className="flex items-center gap-1.5">
              <Gauge className="w-3 h-3 text-[var(--text-muted)]" />
              <select
                value={motionSpeed}
                onChange={(e) => setMotionSpeed(parseFloat(e.target.value))}
                className="bg-transparent text-[10px] text-[var(--text-secondary)] border border-[var(--border-subtle)] rounded px-1.5 py-0.5 cursor-pointer"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                {MOTION_SPEED_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Motion trace toggle -- NX motion tracing */}
            <button
              onClick={toggleMotionTraces}
              className={`p-1.5 rounded-md transition-all ${
                showMotionTraces
                  ? 'bg-[var(--accent-muted)] text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.05]'
              }`}
              title="Show motion path traces"
            >
              <Route className="w-3.5 h-3.5" />
            </button>

            <span
              className="text-[9px] text-[var(--text-subtle)] shrink-0"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              {motions.length} moving part{motions.length !== 1 ? 's' : ''}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
