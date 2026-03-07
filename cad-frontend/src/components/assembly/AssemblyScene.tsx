/**
 * AssemblyScene -- Orchestrates all assembly parts within the R3F Canvas.
 *
 * Responsibilities:
 * - Render all visible AssemblyPartMesh components
 * - Drive the animation playback loop via useFrame
 * - Provide per-part animation states via useAssemblyAnimation
 * - Attach TransformControls to selected part in drag mode
 * - Handle click-on-empty-space to deselect
 */
import { useCallback } from 'react';
import { useFrame } from '@react-three/fiber';
import { AssemblyPartMesh } from './AssemblyPartMesh';
import { useAssemblyStore, EASING_FUNCTIONS } from './useAssemblyStore';
import { useAssemblyAnimation } from './useAssemblyAnimation';

export function AssemblyScene() {
  const parts = useAssemblyStore((s) => s.parts);
  const interactionMode = useAssemblyStore((s) => s.interactionMode);
  const isPlaying = useAssemblyStore((s) => s.isPlaying);
  const playbackTime = useAssemblyStore((s) => s.playbackTime);
  const playbackSpeed = useAssemblyStore((s) => s.playbackSpeed);
  const totalDuration = useAssemblyStore((s) => s.totalDuration);
  const animationEasing = useAssemblyStore((s) => s.animationEasing);
  const setPlaybackTime = useAssemblyStore((s) => s.setPlaybackTime);
  const setExplodeProgress = useAssemblyStore((s) => s.setExplodeProgress);
  const pause = useAssemblyStore((s) => s.pause);
  const setSelectedPart = useAssemblyStore((s) => s.setSelectedPart);
  const setMeasurementPending = useAssemblyStore((s) => s.setMeasurementPending);

  // Per-part animation states
  const animStates = useAssemblyAnimation();
  const animStateMap = new Map(animStates.map((s) => [s.partId, s]));

  // ---- Animation playback loop ----
  //
  // Maps playback time to explode progress. The useAssemblyAnimation hook
  // handles per-part staggering; this loop just advances the global clock.
  //
  useFrame((_, delta) => {
    if (!isPlaying) return;

    const newTime = playbackTime + delta * playbackSpeed;

    if (newTime >= totalDuration) {
      setPlaybackTime(totalDuration);
      setExplodeProgress(0); // fully assembled
      pause();
      return;
    }

    setPlaybackTime(newTime);

    // Sync explode progress for the explode slider UI
    const globalT = newTime / totalDuration;
    const easingFn = EASING_FUNCTIONS[animationEasing];
    setExplodeProgress(1 - easingFn(globalT));
  });

  // ---- Click on empty space to deselect / cancel measurement ----
  const handleMiss = useCallback(() => {
    if (interactionMode === 'measure') {
      setMeasurementPending(null);
    } else if (interactionMode === 'select' || interactionMode === 'drag') {
      setSelectedPart(null);
    }
  }, [interactionMode, setSelectedPart, setMeasurementPending]);

  return (
    <group onPointerMissed={handleMiss}>
      {parts.map((part) => (
        <AssemblyPartMesh
          key={part.id}
          part={part}
          animState={animStateMap.get(part.id)}
        />
      ))}
    </group>
  );
}
