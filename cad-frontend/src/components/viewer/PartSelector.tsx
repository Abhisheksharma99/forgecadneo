/**
 * PartSelector — Click-to-select regions on a single STL mesh.
 *
 * Uses raycasting to find the clicked face, then flood-fills to adjacent
 * faces with similar normals to build a selectable "region" (flat surface,
 * curved section, feature, etc.).
 *
 * Renders:
 * - Highlight overlay mesh for the selected region
 * - Wireframe bounding box around selection
 * - Info panel with measurements (dimensions, area, face count)
 */
import { useRef, useEffect, useMemo, useCallback } from 'react';
import { useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { useViewerState } from './useViewerState';
import {
  buildFaceAdjacency,
  floodFillByNormal,
  findConnectedComponents,
  buildRegionInfo,
  createSelectionGeometry,
  type SelectedRegion,
} from '../../lib/meshSegmentation';

/** Max faces in a single selection to prevent memory issues. */
const MAX_SELECTION_FACES = 50000;

/** Max faces for segmentation computation. */
const MAX_SEGMENTATION_FACES = 200000;

interface PartSelectorProps {
  /** The raw (un-rotated) geometry from STL loading. */
  geometry: THREE.BufferGeometry | null;
}

/** Cached segmentation data to avoid recomputation on every click. */
interface SegmentationCache {
  geometryId: number;
  adjacency: Map<number, number[]>;
  components: number[][];
  /** Reverse lookup: faceIndex → component index for O(1) access. */
  faceToComponent: Int32Array;
}

let segCache: SegmentationCache | null = null;

/** Tag for the highlight mesh so raycaster can skip it. */
const HIGHLIGHT_TAG = '__selection_highlight__';

export function PartSelector({ geometry }: PartSelectorProps) {
  const enabled = useViewerState((s) => s.selectionEnabled);
  const selectedRegion = useViewerState((s) => s.selectedRegion);

  if (!enabled || !geometry) return null;

  return (
    <group>
      <SelectionClickHandler geometry={geometry} />
      {selectedRegion && <SelectionHighlight geometry={geometry} region={selectedRegion} />}
      {selectedRegion && <SelectionBoundingBox region={selectedRegion} />}
      {selectedRegion && <SelectionInfoOverlay region={selectedRegion} />}
    </group>
  );
}

/**
 * Invisible component handling click -> raycast -> flood fill -> select region.
 */
function SelectionClickHandler({ geometry }: { geometry: THREE.BufferGeometry }) {
  const { raycaster, camera, scene, gl } = useThree();
  const setSelectedRegion = useViewerState((s) => s.setSelectedRegion);
  const enabled = useViewerState((s) => s.selectionEnabled);
  const listenerRef = useRef<((e: PointerEvent) => void) | null>(null);

  // Precompute adjacency when geometry changes
  useEffect(() => {
    if (!geometry) return;
    const positions = geometry.getAttribute('position');
    if (!positions) return;

    const id = geometry.id;
    if (segCache?.geometryId === id) return;

    const posArray = positions.array as Float32Array;
    const faceCount = posArray.length / 9;

    if (faceCount > MAX_SEGMENTATION_FACES) {
      console.warn(`[PartSelector] Mesh has ${faceCount} faces — segmentation disabled for performance`);
      segCache = { geometryId: id, adjacency: new Map(), components: [], faceToComponent: new Int32Array(0) };
      return;
    }

    const t0 = performance.now();
    const adjacency = buildFaceAdjacency(posArray);
    const components = findConnectedComponents(faceCount, adjacency);

    // Build reverse lookup: faceIndex -> componentIndex (O(1) access)
    const faceToComponent = new Int32Array(faceCount).fill(-1);
    for (let ci = 0; ci < components.length; ci++) {
      for (const f of components[ci]) {
        faceToComponent[f] = ci;
      }
    }

    segCache = { geometryId: id, adjacency, components, faceToComponent };
    if (import.meta.env.DEV) {
      console.log(`[PartSelector] Segmentation: ${faceCount} faces, ${components.length} components in ${(performance.now() - t0).toFixed(0)}ms`);
    }
  }, [geometry]);

  // Set cursor when selection mode is active
  useEffect(() => {
    if (enabled) {
      gl.domElement.style.cursor = 'crosshair';
      return () => { gl.domElement.style.cursor = ''; };
    }
  }, [enabled, gl]);

  const onPointerDown = useCallback(
    (e: PointerEvent) => {
      if (!enabled || !geometry || !segCache || segCache.adjacency.size === 0) return;

      const rect = gl.domElement.getBoundingClientRect();
      const mouse = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );

      raycaster.setFromCamera(mouse, camera);

      // Find all meshes EXCEPT selection highlight overlays
      const allMeshes: THREE.Mesh[] = [];
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh && obj.userData?.tag !== HIGHLIGHT_TAG) {
          allMeshes.push(obj as THREE.Mesh);
        }
      });

      const intersects = raycaster.intersectObjects(allMeshes, false);
      if (intersects.length === 0) {
        setSelectedRegion(null);
        return;
      }

      const hit = intersects[0];
      const faceIndex = hit.faceIndex;
      if (faceIndex === undefined || faceIndex === null) {
        setSelectedRegion(null);
        return;
      }

      const positions = geometry.getAttribute('position').array as Float32Array;
      const normals = geometry.getAttribute('normal')?.array as Float32Array;
      if (!normals) return;

      const totalFaces = positions.length / 9;
      if (faceIndex < 0 || faceIndex >= totalFaces) return;

      const { adjacency, components, faceToComponent } = segCache;

      let selectedFaces: number[];

      if (components.length > 1) {
        // Multi-component mesh: select the whole connected component (O(1) lookup)
        const ci = faceToComponent[faceIndex];
        selectedFaces = ci >= 0 ? components[ci] : [faceIndex];
      } else {
        // Single component: flood fill by normal similarity
        selectedFaces = floodFillByNormal(faceIndex, normals, adjacency, 0.7);
      }

      // Cap selection size to prevent memory issues
      if (selectedFaces.length > MAX_SELECTION_FACES) {
        selectedFaces = selectedFaces.slice(0, MAX_SELECTION_FACES);
      }

      if (selectedFaces.length === 0) return;

      const region = buildRegionInfo(selectedFaces, positions, normals);
      setSelectedRegion(region);
    },
    [enabled, geometry, gl, raycaster, camera, scene, setSelectedRegion]
  );

  // Attach/detach listener
  useEffect(() => {
    if (listenerRef.current) {
      gl.domElement.removeEventListener('pointerdown', listenerRef.current);
    }
    if (enabled) {
      gl.domElement.addEventListener('pointerdown', onPointerDown);
      listenerRef.current = onPointerDown;
    } else {
      listenerRef.current = null;
    }
    return () => {
      if (listenerRef.current) {
        gl.domElement.removeEventListener('pointerdown', listenerRef.current);
        listenerRef.current = null;
      }
    };
  }, [enabled, onPointerDown, gl]);

  return null;
}

/**
 * Semi-transparent gold overlay on the selected faces.
 * Tagged so the raycaster skips it.
 */
function SelectionHighlight({
  geometry,
  region,
}: {
  geometry: THREE.BufferGeometry;
  region: SelectedRegion;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  const prevGeoRef = useRef<THREE.BufferGeometry | null>(null);

  const highlightGeo = useMemo(() => {
    const positions = geometry.getAttribute('position').array as Float32Array;
    const normals = geometry.getAttribute('normal')?.array as Float32Array;
    if (!normals || region.faceIndices.length === 0) return null;

    // Dispose previous geometry to prevent memory leak
    if (prevGeoRef.current) {
      prevGeoRef.current.dispose();
    }

    const geo = createSelectionGeometry(region.faceIndices, positions, normals);
    prevGeoRef.current = geo;
    return geo;
  }, [geometry, region]);

  // Dispose on unmount
  useEffect(() => {
    return () => {
      if (prevGeoRef.current) {
        prevGeoRef.current.dispose();
        prevGeoRef.current = null;
      }
    };
  }, []);

  // Tag the mesh so raycaster skips it
  useEffect(() => {
    if (meshRef.current) {
      meshRef.current.userData = { tag: HIGHLIGHT_TAG };
    }
  });

  if (!highlightGeo) return null;

  return (
    <mesh ref={meshRef} geometry={highlightGeo} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
      <meshStandardMaterial
        color="#e8a23e"
        emissive="#e8a23e"
        emissiveIntensity={0.3}
        transparent
        opacity={0.45}
        side={THREE.DoubleSide}
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-1}
      />
    </mesh>
  );
}

/**
 * Wireframe box around the selected region's bounding box.
 */
function SelectionBoundingBox({ region }: { region: SelectedRegion }) {
  const { boundingBox, dimensions } = region;

  // Guard against degenerate bounding boxes
  if (dimensions.x < 0.01 && dimensions.y < 0.01 && dimensions.z < 0.01) return null;

  const center = useMemo(() => boundingBox.getCenter(new THREE.Vector3()), [boundingBox]);

  // Memoize box + edges geometry to avoid re-creation every render
  const edgesGeo = useMemo(() => {
    const boxGeo = new THREE.BoxGeometry(dimensions.x, dimensions.y, dimensions.z);
    const edges = new THREE.EdgesGeometry(boxGeo);
    boxGeo.dispose();
    return edges;
  }, [dimensions.x, dimensions.y, dimensions.z]);

  // Dispose on unmount
  useEffect(() => {
    return () => { edgesGeo.dispose(); };
  }, [edgesGeo]);

  return (
    <group position={center}>
      <lineSegments geometry={edgesGeo}>
        <lineBasicMaterial color="#e8a23e" linewidth={1} transparent opacity={0.6} />
      </lineSegments>
    </group>
  );
}

/**
 * Floating info panel showing selected region measurements.
 */
function SelectionInfoOverlay({ region }: { region: SelectedRegion }) {
  const { centroid, dimensions, faceCount, surfaceArea } = region;

  // Guard against NaN/Infinity from degenerate regions
  const safeFixed = (n: number) => (Number.isFinite(n) ? n.toFixed(1) : '0.0');

  return (
    <Html
      position={[centroid.x, centroid.y + Math.max(dimensions.y, 10) * 0.6 + 8, centroid.z]}
      center
      style={{ pointerEvents: 'none' }}
    >
      <div
        className="glass-strong px-3 py-2.5 rounded-xl border border-[var(--accent)]/30 shadow-xl min-w-[160px]"
        style={{ fontFamily: 'var(--font-mono)' }}
      >
        <p className="text-[10px] text-[var(--accent)] font-semibold uppercase tracking-wider mb-1.5">
          Selected Region
        </p>
        <div className="space-y-1 text-[11px] text-[var(--text-secondary)]">
          <div className="flex justify-between gap-4">
            <span className="text-[var(--text-muted)]">Size</span>
            <span>{safeFixed(dimensions.x)} x {safeFixed(dimensions.y)} x {safeFixed(dimensions.z)}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-[var(--text-muted)]">Area</span>
            <span>{safeFixed(surfaceArea)} mm{'\u00B2'}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-[var(--text-muted)]">Faces</span>
            <span>{faceCount.toLocaleString()}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-[var(--text-muted)]">Center</span>
            <span>({safeFixed(centroid.x)}, {safeFixed(centroid.y)}, {safeFixed(centroid.z)})</span>
          </div>
        </div>
      </div>
    </Html>
  );
}
