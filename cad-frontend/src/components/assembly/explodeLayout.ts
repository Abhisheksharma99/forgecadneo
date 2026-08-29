/**
 * explodeLayout -- NX/SolidWorks-style automatic exploded-view layout.
 *
 * Instead of the old "grenade" radial explosion from the origin, each part
 * explodes along the dominant axis of its offset from the assembly centroid
 * (axis-snapped, like Siemens NX Auto-Explode). Distances are derived from
 * the part's bounding box so parts clear their neighbours, scaled by the
 * user's explode distance multiplier.
 *
 * All vectors are in MODEL coordinates (OpenSCAD Z-up). The scene group
 * handles the Z-up -> Y-up conversion.
 */
import * as THREE from 'three';
import type { AssemblyPart } from '../../types/assembly';

export interface ExplodeEntry {
  partId: string;
  /** Part bbox centroid in model coords when assembled */
  assembledCentroid: THREE.Vector3;
  /** Offset from assembled to fully-exploded position (model coords) */
  offset: THREE.Vector3;
}

/** Extra clearance (mm) added beyond the part's own half-extent */
const CLEARANCE = 8;

/** Euler order matching OpenSCAD rotate([x,y,z]) semantics (X, then Y, then Z) */
export const SCAD_EULER_ORDER = 'ZYX' as const;

export function partQuaternion(part: AssemblyPart): THREE.Quaternion {
  return new THREE.Quaternion().setFromEuler(
    new THREE.Euler(...part.assembledRotation, SCAD_EULER_ORDER),
  );
}

/**
 * Compute the assembled-state centroid of a part in model coordinates:
 * module-local bbox center transformed by the part's assembly transform.
 */
function partCentroid(
  part: AssemblyPart,
  geometry: THREE.BufferGeometry | undefined,
): { centroid: THREE.Vector3; halfExtents: THREE.Vector3 } {
  const position = new THREE.Vector3(...part.assembledPosition);
  if (!geometry) {
    return { centroid: position, halfExtents: new THREE.Vector3() };
  }
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const bb = geometry.boundingBox;
  if (!bb) {
    return { centroid: position, halfExtents: new THREE.Vector3() };
  }
  const localCenter = bb.getCenter(new THREE.Vector3());
  const halfExtents = bb.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const centroid = localCenter.applyQuaternion(partQuaternion(part)).add(position);
  return { centroid, halfExtents };
}

/** Snap a direction to its dominant axis, preserving sign. */
function snapToDominantAxis(v: THREE.Vector3): THREE.Vector3 {
  const ax = Math.abs(v.x);
  const ay = Math.abs(v.y);
  const az = Math.abs(v.z);
  if (ax >= ay && ax >= az) return new THREE.Vector3(Math.sign(v.x) || 1, 0, 0);
  if (ay >= ax && ay >= az) return new THREE.Vector3(0, Math.sign(v.y) || 1, 0);
  return new THREE.Vector3(0, 0, Math.sign(v.z) || 1);
}

export function computeExplodeLayout(
  parts: AssemblyPart[],
  geometries: Record<string, THREE.BufferGeometry>,
  explodeDistance: number,
): Map<string, ExplodeEntry> {
  const layout = new Map<string, ExplodeEntry>();
  if (parts.length === 0) return layout;

  const infos = parts.map((part) => ({
    part,
    ...partCentroid(part, geometries[part.id]),
  }));

  const assemblyCentroid = infos
    .reduce((acc, info) => acc.add(info.centroid), new THREE.Vector3())
    .divideScalar(infos.length);

  for (const info of infos) {
    const delta = info.centroid.clone().sub(assemblyCentroid);

    // Central part (e.g. an engine block everything mounts into) barely
    // offsets from the centroid -- push it up so it separates cleanly.
    const dir = delta.length() < 0.5
      ? new THREE.Vector3(0, 0, 1)
      : snapToDominantAxis(delta);

    const halfExtentAlongDir =
      Math.abs(dir.x) * info.halfExtents.x +
      Math.abs(dir.y) * info.halfExtents.y +
      Math.abs(dir.z) * info.halfExtents.z;

    const distance =
      (Math.abs(delta.dot(dir)) * 0.6 + halfExtentAlongDir + CLEARANCE) *
      explodeDistance *
      (1 + info.part.assemblyStep * 0.15);

    layout.set(info.part.id, {
      partId: info.part.id,
      assembledCentroid: info.centroid,
      offset: dir.multiplyScalar(distance),
    });
  }

  return layout;
}
