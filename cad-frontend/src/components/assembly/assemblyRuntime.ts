/**
 * assemblyRuntime -- Imperative animation runtime for the assembly viewer.
 *
 * Per-frame pose animation (explode lerp + kinematic motion) runs OUTSIDE
 * React: part meshes register their scene-graph group here, and
 * AssemblyScene's useFrame loop computes poses and writes transforms
 * directly to the registered objects. Zero React re-renders per frame --
 * critical for smooth 60fps mechanism playback in the browser.
 *
 * All math is done in MODEL (OpenSCAD Z-up) coordinates with reusable
 * scratch objects to avoid per-frame allocations/GC pressure.
 */
import * as THREE from 'three';
import type { AssemblyPart, PartMotion } from '../../types/assembly';
import { compileExpr, type CompiledExpr, type Scope } from '../../lib/scadExpr';
import { partQuaternion, type ExplodeEntry } from './explodeLayout';

// ---- Registry of runtime-animated part groups ----

const partObjects = new Map<string, THREE.Object3D>();

export function registerPartObject(partId: string, object: THREE.Object3D): void {
  partObjects.set(partId, object);
}

export function unregisterPartObject(partId: string): void {
  partObjects.delete(partId);
}

export function getPartObject(partId: string): THREE.Object3D | undefined {
  return partObjects.get(partId);
}

// While the user drags a part with the explode-edit gizmo, the frame loop
// must not overwrite its transform.
let draggingPartId: string | null = null;

export function setDraggingPart(partId: string | null): void {
  draggingPartId = partId;
}

export function getDraggingPart(): string | null {
  return draggingPartId;
}

// ---- Compiled motions ----

export interface CompiledMotion {
  kind: 'rotate' | 'translate';
  axis: THREE.Vector3;
  origin: THREE.Vector3;
  fn: CompiledExpr;
}

export function compileMotions(motions: PartMotion[]): Map<string, CompiledMotion[]> {
  const byPart = new Map<string, CompiledMotion[]>();
  for (const motion of motions) {
    const fn = compileExpr(motion.expr);
    if (!fn) continue;
    const list = byPart.get(motion.partId) ?? [];
    list.push({
      kind: motion.kind,
      axis: new THREE.Vector3(...motion.axis).normalize(),
      origin: new THREE.Vector3(...motion.origin),
      fn,
    });
    byPart.set(motion.partId, list);
  }
  return byPart;
}

// ---- Pose computation (allocation-free) ----

const DEG2RAD = Math.PI / 180;

/** Fraction of overlap between consecutive step windows during playback */
export const STEP_OVERLAP = 0.15;

const _rot = new THREE.Quaternion();
const _vec = new THREE.Vector3();
const _vec2 = new THREE.Vector3();

export interface PartPose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
}

/**
 * Compute a part's current pose into `out`.
 *
 * Composition order (matches the // [Motion] contract):
 *   assembled transform -> kinematic motions (in listed order) ->
 *   explode offset scaled by (1 - assembleProgress).
 */
export function computePartPose(
  part: AssemblyPart,
  layoutEntry: ExplodeEntry | undefined,
  motions: CompiledMotion[] | undefined,
  scope: Scope,
  assembleProgress: number,
  out: PartPose,
): void {
  out.position.set(...part.assembledPosition);
  out.quaternion.copy(partQuaternion(part));

  if (motions) {
    for (const cm of motions) {
      const value = cm.fn(scope);
      if (!isFinite(value)) continue;
      if (cm.kind === 'rotate') {
        _rot.setFromAxisAngle(cm.axis, value * DEG2RAD);
        out.position.sub(cm.origin).applyQuaternion(_rot).add(cm.origin);
        out.quaternion.premultiply(_rot);
      } else {
        out.position.addScaledVector(cm.axis, value);
      }
    }
  }

  const explodeFraction = 1 - assembleProgress;
  if (explodeFraction > 0) {
    // Manual per-part override wins over the auto layout
    if (part.explodedPosition) {
      _vec.set(...part.explodedPosition).sub(_vec2.set(...part.assembledPosition));
      out.position.addScaledVector(_vec, explodeFraction);
    } else if (layoutEntry) {
      out.position.addScaledVector(layoutEntry.offset, explodeFraction);
    }
  }
}

/**
 * Per-part assemble progress during staggered timeline playback.
 * globalT in [0,1]; parts assemble step by step with overlapping windows.
 */
export function stepAssembleProgress(
  assemblyStep: number,
  maxStep: number,
  globalT: number,
  easingFn: (t: number) => number,
): number {
  const stepCount = maxStep + 1;
  const windowSize = 1 / stepCount + STEP_OVERLAP;
  const stepStart = (assemblyStep / stepCount) * (1 - STEP_OVERLAP);
  const stepEnd = Math.min(stepStart + windowSize, 1);

  let localT: number;
  if (globalT <= stepStart) {
    localT = 0;
  } else if (globalT >= stepEnd) {
    localT = 1;
  } else {
    localT = (globalT - stepStart) / (stepEnd - stepStart);
  }
  return easingFn(Math.max(0, Math.min(1, localT)));
}
