/**
 * Mesh Segmentation — Splits STL geometry into selectable regions.
 *
 * Two strategies:
 * 1. Connected components: finds disconnected mesh bodies
 * 2. Normal-based flood fill: groups adjacent faces with similar normals
 *    (identifies flat surfaces, curved sections, features)
 *
 * Used by the Part Selector tool in the 3D viewer to let users
 * click on model regions for inspection and targeted refinement.
 */
import * as THREE from 'three';

export interface SelectedRegion {
  faceIndices: number[];
  boundingBox: THREE.Box3;
  centroid: THREE.Vector3;
  dimensions: { x: number; y: number; z: number };
  faceCount: number;
  averageNormal: THREE.Vector3;
  surfaceArea: number;
  description: string;
}

/** Round a vertex position to a hash key for adjacency lookup. */
function vertexKey(x: number, y: number, z: number, epsilon = 0.001): string {
  const rx = Math.round(x / epsilon);
  const ry = Math.round(y / epsilon);
  const rz = Math.round(z / epsilon);
  return `${rx},${ry},${rz}`;
}

/**
 * Build face adjacency from non-indexed geometry.
 * Two faces are adjacent if they share at least one vertex (within epsilon).
 *
 * For performance on large meshes (>50k faces), we limit neighbor search.
 */
export function buildFaceAdjacency(positions: Float32Array): Map<number, number[]> {
  const faceCount = positions.length / 9;
  const vertexToFaces = new Map<string, number[]>();

  for (let f = 0; f < faceCount; f++) {
    for (let v = 0; v < 3; v++) {
      const idx = f * 9 + v * 3;
      const key = vertexKey(positions[idx], positions[idx + 1], positions[idx + 2]);
      let faces = vertexToFaces.get(key);
      if (!faces) {
        faces = [];
        vertexToFaces.set(key, faces);
      }
      faces.push(f);
    }
  }

  const adjacency = new Map<number, number[]>();
  for (let f = 0; f < faceCount; f++) {
    const neighbors = new Set<number>();
    for (let v = 0; v < 3; v++) {
      const idx = f * 9 + v * 3;
      const key = vertexKey(positions[idx], positions[idx + 1], positions[idx + 2]);
      const shared = vertexToFaces.get(key);
      if (shared) {
        for (const neighbor of shared) {
          if (neighbor !== f) neighbors.add(neighbor);
        }
      }
    }
    adjacency.set(f, Array.from(neighbors));
  }

  return adjacency;
}

/**
 * Find connected components in the mesh.
 * Returns an array of face-index arrays, one per component.
 */
export function findConnectedComponents(
  faceCount: number,
  adjacency: Map<number, number[]>
): number[][] {
  const visited = new Set<number>();
  const components: number[][] = [];

  for (let f = 0; f < faceCount; f++) {
    if (visited.has(f)) continue;

    const component: number[] = [];
    const stack = [f];
    visited.add(f);

    while (stack.length > 0) {
      const current = stack.pop()!;
      component.push(current);
      const neighbors = adjacency.get(current);
      if (neighbors) {
        for (const n of neighbors) {
          if (!visited.has(n)) {
            visited.add(n);
            stack.push(n);
          }
        }
      }
    }

    components.push(component);
  }

  return components;
}

/**
 * Flood fill from a starting face, grouping adjacent faces with similar normals.
 * normalThreshold: cosine of max angle between normals (0.7 ~ 45 degrees).
 *
 * Optimized: avoids THREE.Vector3 allocation — uses inline dot product on raw buffer.
 */
export function floodFillByNormal(
  startFace: number,
  normals: Float32Array,
  adjacency: Map<number, number[]>,
  normalThreshold = 0.7
): number[] {
  // Read start normal once (first vertex of start face)
  const si = startFace * 9;
  let sx = normals[si], sy = normals[si + 1], sz = normals[si + 2];
  const sLen = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
  sx /= sLen; sy /= sLen; sz /= sLen;

  const selected = new Set<number>([startFace]);
  const stack = [startFace];

  while (stack.length > 0) {
    const current = stack.pop()!;
    const neighbors = adjacency.get(current);
    if (!neighbors) continue;

    for (const n of neighbors) {
      if (selected.has(n)) continue;

      // Inline dot product — no Vector3 allocation
      const ni = n * 9;
      const nx = normals[ni], ny = normals[ni + 1], nz = normals[ni + 2];
      const nLen = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      const dot = (sx * nx + sy * ny + sz * nz) / nLen;

      if (dot >= normalThreshold) {
        selected.add(n);
        stack.push(n);
      }
    }
  }

  return Array.from(selected);
}

/** Compute the surface area of a set of faces. */
function computeArea(positions: Float32Array, faceIndices: number[]): number {
  let area = 0;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();

  for (const f of faceIndices) {
    const i = f * 9;
    a.set(positions[i], positions[i + 1], positions[i + 2]);
    b.set(positions[i + 3], positions[i + 4], positions[i + 5]);
    c.set(positions[i + 6], positions[i + 7], positions[i + 8]);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    area += ab.cross(ac).length() * 0.5;
  }

  return area;
}

/** Describe a normal direction in human-readable terms. */
function describeNormal(n: THREE.Vector3): string {
  const abs = new THREE.Vector3(Math.abs(n.x), Math.abs(n.y), Math.abs(n.z));
  const maxAxis = abs.x > abs.y ? (abs.x > abs.z ? 'x' : 'z') : (abs.y > abs.z ? 'y' : 'z');

  if (maxAxis === 'y') return n.y > 0 ? 'top surface' : 'bottom surface';
  if (maxAxis === 'x') return n.x > 0 ? 'right side' : 'left side';
  return n.z > 0 ? 'front face' : 'back face';
}

/**
 * Build a SelectedRegion from a set of face indices.
 * Applies the -PI/2 X rotation that ViewerMesh uses.
 */
export function buildRegionInfo(
  faceIndices: number[],
  positions: Float32Array,
  normals: Float32Array
): SelectedRegion {
  // Guard against empty input
  if (faceIndices.length === 0) {
    return {
      faceIndices: [],
      boundingBox: new THREE.Box3(),
      centroid: new THREE.Vector3(),
      dimensions: { x: 0, y: 0, z: 0 },
      faceCount: 0,
      averageNormal: new THREE.Vector3(0, 1, 0),
      surfaceArea: 0,
      description: 'empty selection',
    };
  }

  const box = new THREE.Box3();
  const centroid = new THREE.Vector3();
  const v = new THREE.Vector3();
  // Accumulate normal components without allocating per-face Vector3
  let anx = 0, any = 0, anz = 0;

  // Apply the same rotation as ViewerMesh (-PI/2 on X)
  // Inline rotation: rotX(-PI/2) transforms (x, y, z) -> (x, z, -y)
  const maxFaceIdx = positions.length / 9;

  let vertexCount = 0;
  for (const f of faceIndices) {
    if (f < 0 || f >= maxFaceIdx) continue;

    for (let vi = 0; vi < 3; vi++) {
      const i = f * 9 + vi * 3;
      // Inline -PI/2 X rotation instead of matrix multiply
      v.set(positions[i], positions[i + 2], -positions[i + 1]);
      box.expandByPoint(v);
      centroid.add(v);
      vertexCount++;
    }
    const ni = f * 9;
    anx += normals[ni];
    any += normals[ni + 1];
    anz += normals[ni + 2];
  }

  if (vertexCount === 0) {
    return {
      faceIndices,
      boundingBox: new THREE.Box3(),
      centroid: new THREE.Vector3(),
      dimensions: { x: 0, y: 0, z: 0 },
      faceCount: faceIndices.length,
      averageNormal: new THREE.Vector3(0, 1, 0),
      surfaceArea: 0,
      description: 'invalid selection',
    };
  }

  centroid.divideScalar(vertexCount);

  // Rotate the average normal (inline -PI/2 X rotation: (x,y,z) -> (x,z,-y))
  const rotatedNormal = new THREE.Vector3(anx, anz, -any).normalize();

  const size = box.getSize(new THREE.Vector3());
  const area = computeArea(positions, faceIndices);

  const normalDesc = describeNormal(rotatedNormal);
  const maxDim = Math.max(size.x, size.y, size.z);
  const sizeDesc = `~${maxDim.toFixed(1)}mm`;

  const description = `${normalDesc} region (${sizeDesc}, ${faceIndices.length} faces, ${area.toFixed(1)}mm\u00B2 area) centered at (${centroid.x.toFixed(1)}, ${centroid.y.toFixed(1)}, ${centroid.z.toFixed(1)})`;

  return {
    faceIndices,
    boundingBox: box,
    centroid,
    dimensions: { x: size.x, y: size.y, z: size.z },
    faceCount: faceIndices.length,
    averageNormal: rotatedNormal,
    surfaceArea: area,
    description,
  };
}

/**
 * Create a BufferGeometry containing only the selected faces.
 * Used for the selection highlight overlay mesh.
 */
export function createSelectionGeometry(
  faceIndices: number[],
  positions: Float32Array,
  normals: Float32Array
): THREE.BufferGeometry {
  const maxFaceIdx = positions.length / 9;
  // Filter out-of-bounds indices before allocating
  const validIndices = faceIndices.filter(f => f >= 0 && f < maxFaceIdx);

  const selPositions = new Float32Array(validIndices.length * 9);
  const selNormals = new Float32Array(validIndices.length * 9);

  for (let i = 0; i < validIndices.length; i++) {
    const srcOffset = validIndices[i] * 9;
    const dstOffset = i * 9;
    for (let j = 0; j < 9; j++) {
      selPositions[dstOffset + j] = positions[srcOffset + j];
      selNormals[dstOffset + j] = normals[srcOffset + j];
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(selPositions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(selNormals, 3));
  return geo;
}
