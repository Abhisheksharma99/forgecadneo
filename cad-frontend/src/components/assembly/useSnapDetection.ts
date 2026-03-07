/**
 * Snap-to-position detection for assembly part dragging.
 *
 * When a user drags a part close to its assembled target, the system
 * provides progressive magnetic pull and visual feedback:
 *
 *  distance > SNAP_THRESHOLD:  No effect -- free movement
 *  SNAP_LOCK < d < SNAP_THRESHOLD:  Magnetic pull toward target (30% bias)
 *  distance < SNAP_LOCK:  Auto-snap to exact assembled position
 */
import { useMemo } from 'react';
import * as THREE from 'three';
import type { AssemblyPart } from '../../types/assembly';

/** Distance at which visual snap indicators appear */
const SNAP_THRESHOLD = 8;

/** Distance at which auto-snap locks the part into position */
const SNAP_LOCK_THRESHOLD = 3;

/** Magnetic pull strength within the threshold zone (0..1) */
const PULL_STRENGTH = 0.3;

export interface SnapResult {
  /** The part being evaluated */
  partId: string;
  /** The target assembled position */
  targetPosition: THREE.Vector3;
  /** Current distance to target */
  distance: number;
  /** Whether the part is within snap visual range */
  isInRange: boolean;
  /** Whether the part has snapped (locked) to target */
  isSnapped: boolean;
  /** The adjusted position (with magnetic pull or snap applied) */
  adjustedPosition: THREE.Vector3;
}

/**
 * Hook: evaluates snap state for a part at a given current position.
 */
export function useSnapDetection(
  currentPosition: THREE.Vector3,
  part: AssemblyPart,
): SnapResult {
  return useMemo(() => {
    return computeSnapResult(currentPosition, part);
  }, [
    currentPosition.x,
    currentPosition.y,
    currentPosition.z,
    part.assembledPosition[0],
    part.assembledPosition[1],
    part.assembledPosition[2],
    part.id,
  ]);
}

/**
 * Pure function: compute snap result without hook dependencies.
 * Useful in useFrame callbacks where hooks cannot be called.
 */
export function computeSnapResult(
  currentPosition: THREE.Vector3,
  part: AssemblyPart,
): SnapResult {
  const target = new THREE.Vector3(...part.assembledPosition);
  const distance = currentPosition.distanceTo(target);
  const isSnapped = distance < SNAP_LOCK_THRESHOLD;
  const isInRange = distance < SNAP_THRESHOLD;

  let adjustedPosition: THREE.Vector3;

  if (isSnapped) {
    // Lock to exact target
    adjustedPosition = target.clone();
  } else if (isInRange) {
    // Magnetic pull: progressively bias toward target
    const pullFactor = (1 - distance / SNAP_THRESHOLD) * PULL_STRENGTH;
    adjustedPosition = currentPosition.clone().lerp(target, pullFactor);
  } else {
    // No adjustment
    adjustedPosition = currentPosition.clone();
  }

  return {
    partId: part.id,
    targetPosition: target,
    distance,
    isInRange,
    isSnapped,
    adjustedPosition,
  };
}
