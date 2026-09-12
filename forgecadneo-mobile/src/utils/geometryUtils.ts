/**
 * Geometry utilities for STL post-processing (mergeVertices + creased normals),
 * modelled on three's BufferGeometryUtils.
 */

import * as THREE from 'three';

/**
 * three's `getAttribute` can return a GL-backed or interleaved attribute, neither of
 * which exposes the CPU-side array API used below. STL geometry is always plain
 * BufferAttribute, so anything else is treated as absent.
 */
function getPlainAttribute(geometry: THREE.BufferGeometry, name: string): THREE.BufferAttribute | null {
  const attribute = geometry.getAttribute(name);
  return attribute instanceof THREE.BufferAttribute ? attribute : null;
}

/**
 * Merge vertices whose positions coincide within `tolerance`.
 * Positions are quantized to a hash key, which is what makes this O(n).
 */
export function mergeVertices(geometry: THREE.BufferGeometry, tolerance = 1e-4): THREE.BufferGeometry {
  const position = getPlainAttribute(geometry, 'position');
  const normal = getPlainAttribute(geometry, 'normal');
  const uv = getPlainAttribute(geometry, 'uv');
  const color = getPlainAttribute(geometry, 'color');
  const index = geometry.getIndex();

  if (!position) return geometry;

  const vertices = new Float32Array(position.count * 3);
  vertices.set(position.array);

  let normals: Float32Array | null = null;
  if (normal) {
    normals = new Float32Array(normal.count * 3);
    normals.set(normal.array);
  }

  let uvs: Float32Array | null = null;
  if (uv) {
    uvs = new Float32Array(uv.count * 2);
    uvs.set(uv.array);
  }

  let colors: Float32Array | null = null;
  if (color) {
    colors = new Float32Array(color.count * 3);
    colors.set(color.array);
  }

  const vertexMap = new Map<string, number>();
  const uniqueVertices: number[] = [];
  const uniqueNormals: number[] = [];
  const uniqueUVs: number[] = [];
  const uniqueColors: number[] = [];
  const remap = new Uint32Array(position.count);

  for (let i = 0; i < position.count; i++) {
    const x = vertices[i * 3];
    const y = vertices[i * 3 + 1];
    const z = vertices[i * 3 + 2];

    const key = `${Math.round(x / tolerance)},${Math.round(y / tolerance)},${Math.round(z / tolerance)}`;

    let existingIndex = vertexMap.get(key);
    if (existingIndex === undefined) {
      existingIndex = uniqueVertices.length / 3;
      uniqueVertices.push(x, y, z);

      if (normals) {
        uniqueNormals.push(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]);
      }
      if (uvs) {
        uniqueUVs.push(uvs[i * 2], uvs[i * 2 + 1]);
      }
      if (colors) {
        uniqueColors.push(colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2]);
      }
      vertexMap.set(key, existingIndex);
    }

    remap[i] = existingIndex;
  }

  const newGeometry = new THREE.BufferGeometry();
  newGeometry.setAttribute('position', new THREE.Float32BufferAttribute(uniqueVertices, 3));

  if (uniqueNormals.length > 0) {
    newGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(uniqueNormals, 3));
  }
  if (uniqueUVs.length > 0) {
    newGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uniqueUVs, 2));
  }
  if (uniqueColors.length > 0) {
    newGeometry.setAttribute('color', new THREE.Float32BufferAttribute(uniqueColors, 3));
  }

  // Remap indices. Non-indexed geometry (STL) becomes indexed: every original
  // vertex maps to its merged vertex.
  const newIndex = new Uint32Array(index ? index.count : position.count);
  for (let i = 0; i < newIndex.length; i++) {
    newIndex[i] = remap[index ? index.getX(i) : i];
  }
  newGeometry.setIndex(new THREE.BufferAttribute(newIndex, 1));

  newGeometry.groups = geometry.groups.map((g) => ({ ...g }));

  return newGeometry;
}

/**
 * Compute creased (sharp) normals: faces within `creaseAngle` of each other
 * are smoothed, sharper edges stay hard.
 */
export function toCreasedNormals(geometry: THREE.BufferGeometry, creaseAngle = Math.PI / 5): THREE.BufferGeometry {
  const position = getPlainAttribute(geometry, 'position');
  const index = geometry.getIndex();

  if (!position) return geometry;

  const vertexCount = position.count;
  const faceCount = index ? index.count / 3 : position.count / 3;

  const faceNormals = new Float32Array(faceCount * 3);
  const faceAreas = new Float32Array(faceCount);
  const vertexFaces: number[][] = Array.from({ length: vertexCount }, () => []);

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const cb = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (let i = 0; i < faceCount; i++) {
    const i3 = i * 3;
    const ia = index ? index.getX(i3) : i3;
    const ib = index ? index.getX(i3 + 1) : i3 + 1;
    const ic = index ? index.getX(i3 + 2) : i3 + 2;

    a.fromBufferAttribute(position, ia);
    b.fromBufferAttribute(position, ib);
    c.fromBufferAttribute(position, ic);

    cb.subVectors(c, b);
    ab.subVectors(a, b);
    normal.crossVectors(cb, ab);

    const area = normal.length() * 0.5;
    if (area > 0) {
      normal.normalize();
    }

    faceNormals[i3] = normal.x;
    faceNormals[i3 + 1] = normal.y;
    faceNormals[i3 + 2] = normal.z;
    faceAreas[i] = area;

    vertexFaces[ia].push(i);
    vertexFaces[ib].push(i);
    vertexFaces[ic].push(i);
  }

  const vertexNormals = new Float32Array(vertexCount * 3);
  const cosCreaseAngle = Math.cos(creaseAngle);
  const refNormal = new THREE.Vector3();
  const faceNormal = new THREE.Vector3();

  for (let i = 0; i < vertexCount; i++) {
    const faces = vertexFaces[i];
    if (faces.length === 0) continue;

    const refIdx = faces[0] * 3;
    refNormal.set(faceNormals[refIdx], faceNormals[refIdx + 1], faceNormals[refIdx + 2]);

    let nx = 0;
    let ny = 0;
    let nz = 0;
    let totalWeight = 0;

    for (const faceIdx of faces) {
      const f3 = faceIdx * 3;
      faceNormal.set(faceNormals[f3], faceNormals[f3 + 1], faceNormals[f3 + 2]);

      if (refNormal.dot(faceNormal) >= cosCreaseAngle) {
        const weight = faceAreas[faceIdx];
        nx += faceNormal.x * weight;
        ny += faceNormal.y * weight;
        nz += faceNormal.z * weight;
        totalWeight += weight;
      }
    }

    if (totalWeight > 0) {
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (len > 0) {
        nx /= len;
        ny /= len;
        nz /= len;
      }
    } else {
      nx = refNormal.x;
      ny = refNormal.y;
      nz = refNormal.z;
    }

    vertexNormals[i * 3] = nx;
    vertexNormals[i * 3 + 1] = ny;
    vertexNormals[i * 3 + 2] = nz;
  }

  const newGeometry = geometry.clone();
  newGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(vertexNormals, 3));
  newGeometry.computeBoundingSphere();

  return newGeometry;
}

/**
 * Process raw STL data: merge vertices, compute creased normals, center the mesh.
 */
export function processSTLGeometry(
  positions: Float32Array,
  normals: Float32Array,
  tolerance = 1e-4,
  creaseAngle = Math.PI / 5,
): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));

  const merged = mergeVertices(geometry, tolerance);
  const creased = toCreasedNormals(merged, creaseAngle);
  creased.center();
  creased.computeBoundingBox();
  creased.computeBoundingSphere();

  return creased;
}
