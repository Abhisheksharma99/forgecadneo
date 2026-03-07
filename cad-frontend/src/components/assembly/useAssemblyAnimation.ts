/**
 * useAssemblyAnimation -- Per-part staggered animation hook.
 *
 * Instead of a single global explode lerp, each part gets its own animation
 * window based on assemblyStep. This creates the "parts flying into place
 * one by one" effect seen in CAD presentation software.
 *
 * Timeline layout for an assembly with 4 steps:
 *
 *   |--- Step 0 ---|--- Step 1 ---|--- Step 2 ---|--- Step 3 ---|
 *   0             0.25           0.50           0.75           1.0
 *   ^                                                          ^
 *   fully exploded                                   fully assembled
 *
 * Each step window has a configurable overlap with adjacent steps so
 * that parts begin moving before the previous step fully finishes,
 * producing smooth visual continuity.
 */
import { useMemo } from 'react';
import * as THREE from 'three';
import { useAssemblyStore, EASING_FUNCTIONS, computeExplodedPosition } from './useAssemblyStore';

/** Fraction of overlap between consecutive step windows */
const STEP_OVERLAP = 0.15;

export interface PartAnimationState {
  partId: string;
  /** 0 = fully exploded, 1 = fully assembled */
  assembleProgress: number;
  /** Interpolated world position for this frame */
  position: THREE.Vector3;
  /** Interpolated rotation for this frame */
  rotation: THREE.Euler;
}

/**
 * Returns the current interpolated transform for every part, based on
 * playback time and each part's assembly step.
 */
export function useAssemblyAnimation(): PartAnimationState[] {
  const parts = useAssemblyStore((s) => s.parts);
  const playbackTime = useAssemblyStore((s) => s.playbackTime);
  const totalDuration = useAssemblyStore((s) => s.totalDuration);
  const animationEasing = useAssemblyStore((s) => s.animationEasing);
  const explodeDistance = useAssemblyStore((s) => s.explodeDistance);
  const explodeProgress = useAssemblyStore((s) => s.explodeProgress);
  const isPlaying = useAssemblyStore((s) => s.isPlaying);

  const maxStep = useMemo(
    () => Math.max(...parts.map((p) => p.assemblyStep), 0),
    [parts],
  );

  const easingFn = EASING_FUNCTIONS[animationEasing];

  return useMemo(() => {
    // When animation is not playing, use explodeProgress directly
    // (from the explode slider or after animation completes)
    if (!isPlaying && playbackTime === 0) {
      return parts.map((part) => {
        const assembled = new THREE.Vector3(...part.assembledPosition);
        const exploded = part.explodedPosition
          ? new THREE.Vector3(...part.explodedPosition)
          : computeExplodedPosition(part.assembledPosition, part.assemblyStep, explodeDistance);

        const t = 1 - explodeProgress; // explodeProgress 0=assembled, we want 0=exploded
        const position = exploded.clone().lerp(assembled, t);
        const rotation = new THREE.Euler(...part.assembledRotation);

        return {
          partId: part.id,
          assembleProgress: t,
          position,
          rotation,
        };
      });
    }

    // During playback: staggered per-step animation
    const globalT = Math.max(0, Math.min(1, playbackTime / totalDuration));

    return parts.map((part) => {
      const stepCount = maxStep + 1;
      const windowSize = 1 / stepCount + STEP_OVERLAP;
      const stepStart = (part.assemblyStep / stepCount) * (1 - STEP_OVERLAP);
      const stepEnd = Math.min(stepStart + windowSize, 1);

      // How far through this part's window are we?
      let localT: number;
      if (globalT <= stepStart) {
        localT = 0; // not started yet -- still fully exploded
      } else if (globalT >= stepEnd) {
        localT = 1; // fully assembled
      } else {
        localT = (globalT - stepStart) / (stepEnd - stepStart);
      }

      const easedT = easingFn(Math.max(0, Math.min(1, localT)));

      // Interpolate position: exploded -> assembled
      const assembled = new THREE.Vector3(...part.assembledPosition);
      const exploded = part.explodedPosition
        ? new THREE.Vector3(...part.explodedPosition)
        : computeExplodedPosition(part.assembledPosition, part.assemblyStep, explodeDistance);

      const position = exploded.clone().lerp(assembled, easedT);

      // Rotation interpolation via quaternion slerp if explodedRotation is set
      let rotation: THREE.Euler;
      if (part.explodedRotation) {
        const explodedQuat = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(...part.explodedRotation),
        );
        const assembledQuat = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(...part.assembledRotation),
        );
        const slerpedQuat = explodedQuat.clone().slerp(assembledQuat, easedT);
        rotation = new THREE.Euler().setFromQuaternion(slerpedQuat);
      } else {
        rotation = new THREE.Euler(...part.assembledRotation);
      }

      return {
        partId: part.id,
        assembleProgress: easedT,
        position,
        rotation,
      };
    });
  }, [parts, playbackTime, totalDuration, maxStep, easingFn, explodeDistance, explodeProgress, isPlaying]);
}
