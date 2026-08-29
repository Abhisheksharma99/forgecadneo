/**
 * interference -- Triangle-accurate part-vs-part interference detection.
 *
 * The in-browser equivalent of AutoCAD's INTERFERE / NX's Assembly Clearance
 * Analysis: checks every part pair in the ASSEMBLED state and reports pairs
 * whose surfaces actually intersect (true geometric interference, not just
 * bounding-box overlap -- a shaft sitting inside a bore with clearance does
 * NOT get flagged).
 *
 * Uses three-mesh-bvh: each part geometry gets a lazily-built BVH; pairs are
 * pre-filtered by transformed AABB overlap, then tested with a precise
 * BVH-vs-geometry triangle intersection in the pair's relative frame.
 */
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { AssemblyPart } from '../../types/assembly';
import { partQuaternion } from './explodeLayout';

const _scale = new THREE.Vector3(1, 1, 1);
const _matA = new THREE.Matrix4();
const _matB = new THREE.Matrix4();
const _rel = new THREE.Matrix4();
const _boxA = new THREE.Box3();
const _boxB = new THREE.Box3();

// BVHs are cached per geometry (WeakMap: dropped automatically with the geometry)
const bvhCache = new WeakMap<THREE.BufferGeometry, MeshBVH>();

function getBVH(geometry: THREE.BufferGeometry): MeshBVH {
  let bvh = bvhCache.get(geometry);
  if (!bvh) {
    bvh = new MeshBVH(geometry);
    bvhCache.set(geometry, bvh);
  }
  return bvh;
}

function assembledMatrix(part: AssemblyPart, out: THREE.Matrix4): THREE.Matrix4 {
  return out.compose(
    new THREE.Vector3(...part.assembledPosition),
    partQuaternion(part),
    _scale,
  );
}

/**
 * Check all visible part pairs for surface interference in the assembled state.
 * Returns colliding [partIdA, partIdB] pairs.
 */
export function checkInterference(
  parts: AssemblyPart[],
  geometries: Record<string, THREE.BufferGeometry>,
): [string, string][] {
  const candidates = parts.filter((p) => p.visible && geometries[p.id]);
  const collisions: [string, string][] = [];

  for (let i = 0; i < candidates.length; i++) {
    const a = candidates[i];
    const geoA = geometries[a.id];
    if (!geoA.boundingBox) geoA.computeBoundingBox();
    assembledMatrix(a, _matA);
    _boxA.copy(geoA.boundingBox!).applyMatrix4(_matA);

    for (let j = i + 1; j < candidates.length; j++) {
      const b = candidates[j];
      const geoB = geometries[b.id];
      if (!geoB.boundingBox) geoB.computeBoundingBox();
      assembledMatrix(b, _matB);
      _boxB.copy(geoB.boundingBox!).applyMatrix4(_matB);

      // Broad phase: world-space AABB overlap
      if (!_boxA.intersectsBox(_boxB)) continue;

      // Narrow phase: BVH triangle intersection in A's local frame.
      // relative = inverse(matA) * matB maps B's local coords into A's.
      _rel.copy(_matA).invert().multiply(_matB);
      const bvhA = getBVH(geoA);
      try {
        if (bvhA.intersectsGeometry(geoB, _rel)) {
          collisions.push([a.id, b.id]);
        }
      } catch {
        // Degenerate geometry -- skip the pair rather than fail the check
      }
    }
  }

  return collisions;
}
