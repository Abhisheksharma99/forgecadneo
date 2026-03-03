/**
 * useSTLAnalysis — Client-side geometry analysis from STL mesh data.
 * Computes volume, surface area, bounding box, triangle count, manifold check,
 * center of mass, and weight estimate.
 * Runs via requestIdleCallback to avoid blocking UI.
 */
import { useState, useEffect, useRef } from 'react';
import * as THREE from 'three';

export const MATERIAL_DENSITIES: Record<string, { density: number; label: string }> = {
  PLA:        { density: 1.24,  label: 'PLA' },
  ABS:        { density: 1.04,  label: 'ABS' },
  PETG:       { density: 1.27,  label: 'PETG' },
  Nylon:      { density: 1.14,  label: 'Nylon' },
  Aluminum:   { density: 2.70,  label: 'Aluminum' },
  Steel:      { density: 7.85,  label: 'Steel' },
  Stainless:  { density: 8.00,  label: 'Stainless Steel' },
  Brass:      { density: 8.73,  label: 'Brass' },
  Copper:     { density: 8.96,  label: 'Copper' },
  Titanium:   { density: 4.50,  label: 'Titanium' },
};

export interface STLAnalysis {
  volume: number;         // mm³
  surfaceArea: number;    // mm²
  boundingBox: { x: number; y: number; z: number };  // mm
  triangleCount: number;
  isManifold: boolean;
  centerOfMass: { x: number; y: number; z: number };
  weight: number;         // grams
}

function computeAnalysis(geometry: THREE.BufferGeometry, densityKey: string): STLAnalysis {
  const positions = geometry.attributes.position.array as Float32Array;
  const triangleCount = positions.length / 9;

  let volume = 0;
  let surfaceArea = 0;
  let comX = 0, comY = 0, comZ = 0;

  // Edge map for manifold check: "minIdx-maxIdx" -> face count
  const edgeMap = new Map<string, number>();

  const addEdge = (aIdx: number, bIdx: number) => {
    const minI = Math.min(aIdx, bIdx);
    const maxI = Math.max(aIdx, bIdx);
    // Use vertex positions as keys (quantized to avoid floating-point issues)
    const ax = Math.round(positions[minI * 3] * 1000);
    const ay = Math.round(positions[minI * 3 + 1] * 1000);
    const az = Math.round(positions[minI * 3 + 2] * 1000);
    const bx = Math.round(positions[maxI * 3] * 1000);
    const by = Math.round(positions[maxI * 3 + 1] * 1000);
    const bz = Math.round(positions[maxI * 3 + 2] * 1000);
    const key = `${ax},${ay},${az}-${bx},${by},${bz}`;
    edgeMap.set(key, (edgeMap.get(key) || 0) + 1);
  };

  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const v3 = new THREE.Vector3();
  const cross = new THREE.Vector3();

  for (let i = 0; i < triangleCount; i++) {
    const offset = i * 9;
    v1.set(positions[offset], positions[offset + 1], positions[offset + 2]);
    v2.set(positions[offset + 3], positions[offset + 4], positions[offset + 5]);
    v3.set(positions[offset + 6], positions[offset + 7], positions[offset + 8]);

    // Volume: signed tetrahedron method
    const tetVolume = v1.dot(cross.crossVectors(v2, v3)) / 6;
    volume += tetVolume;

    // Surface area: half cross product magnitude
    const edge1 = v2.clone().sub(v1);
    const edge2 = v3.clone().sub(v1);
    const triArea = edge1.cross(edge2).length() / 2;
    surfaceArea += triArea;

    // Center of mass: volume-weighted centroid
    const cx = (v1.x + v2.x + v3.x) / 4;
    const cy = (v1.y + v2.y + v3.y) / 4;
    const cz = (v1.z + v2.z + v3.z) / 4;
    comX += tetVolume * cx;
    comY += tetVolume * cy;
    comZ += tetVolume * cz;

    // Edge map for manifold check
    const vi = i * 3;
    addEdge(vi, vi + 1);
    addEdge(vi + 1, vi + 2);
    addEdge(vi + 2, vi);
  }

  volume = Math.abs(volume);

  // Center of mass
  if (volume > 0) {
    comX /= volume;
    comY /= volume;
    comZ /= volume;
  }

  // Manifold check: every edge should have exactly 2 faces
  let isManifold = true;
  for (const count of edgeMap.values()) {
    if (count !== 2) {
      isManifold = false;
      break;
    }
  }

  // Bounding box
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox!;
  const size = new THREE.Vector3();
  bb.getSize(size);

  // Weight: volume in cm³ × density
  const density = MATERIAL_DENSITIES[densityKey]?.density || 1.24;
  const volumeCm3 = volume / 1000; // mm³ to cm³
  const weight = volumeCm3 * density;

  return {
    volume,
    surfaceArea,
    boundingBox: { x: size.x, y: size.y, z: size.z },
    triangleCount,
    isManifold,
    centerOfMass: { x: comX, y: comY, z: comZ },
    weight,
  };
}

export function useSTLAnalysis(
  geometry: THREE.BufferGeometry | null,
  material: string = 'PLA'
): { analysis: STLAnalysis | null; isAnalyzing: boolean } {
  const [analysis, setAnalysis] = useState<STLAnalysis | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const callbackRef = useRef<number | ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!geometry) {
      setAnalysis(null);
      return;
    }

    setIsAnalyzing(true);

    const run = () => {
      const result = computeAnalysis(geometry, material);
      setAnalysis(result);
      setIsAnalyzing(false);
    };

    if ('requestIdleCallback' in window) {
      callbackRef.current = (window as any).requestIdleCallback(run);
    } else {
      callbackRef.current = setTimeout(run, 0);
    }

    return () => {
      if (callbackRef.current !== null) {
        if ('cancelIdleCallback' in window) {
          (window as any).cancelIdleCallback(callbackRef.current);
        } else {
          clearTimeout(callbackRef.current as ReturnType<typeof setTimeout>);
        }
      }
    };
  }, [geometry, material]);

  return { analysis, isAnalyzing };
}
