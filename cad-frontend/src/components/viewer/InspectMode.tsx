/**
 * InspectMode — Interactive parameter-on-model inspection.
 *
 * When enabled, users can hover over model sections to see which parameter
 * controls that section, and click to lock selection for editing.
 *
 * Only handles 3D scene rendering (highlight overlay + raycasting).
 * The detail/editing panel is rendered as fixed HTML in STLViewer.
 */
import { useRef, useEffect, useMemo } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useViewerState } from './useViewerState';
import {
  buildFaceAdjacency,
  findConnectedComponents,
  segmentAllRegions,
  createSelectionGeometry,
} from '../../lib/meshSegmentation';
import {
  classifyRegion,
  computeParameterRegionMappings,
  getParamsForRegion,
  getRegionForParam,
  type ClassifiedRegion,
} from '../../lib/parameterRegionMapping';
import type { HybridParameter } from '../../api/hybridAPI';

const HIGHLIGHT_TAG = '__inspect_highlight__';
const MAX_INSPECT_FACES = 200000;

interface InspectModeProps {
  geometry: THREE.BufferGeometry;
  parameters: HybridParameter[];
}

// --- Segmentation cache for inspect mode ---
interface InspectSegCache {
  geometryId: number;
  regions: ClassifiedRegion[];
  faceToRegion: Int32Array;
}

let inspectCache: InspectSegCache | null = null;

export function InspectMode({ geometry, parameters }: InspectModeProps) {
  const enabled = useViewerState((s) => s.inspectEnabled);
  const hoveredRegionId = useViewerState((s) => s.inspectHoveredRegionId);
  const lockedRegionId = useViewerState((s) => s.inspectLockedRegionId);
  const highlightedParamName = useViewerState((s) => s.highlightedParamName);
  const inspectMappings = useViewerState((s) => s.inspectMappings);
  const setInspectMappings = useViewerState((s) => s.setInspectMappings);

  // Clear cache when geometry changes
  useEffect(() => {
    if (geometry && inspectCache && inspectCache.geometryId !== geometry.id) {
      inspectCache = null;
    }
  }, [geometry]);

  // Compute segmentation and mappings when enabled
  useEffect(() => {
    if (!enabled || !geometry || parameters.length === 0) return;

    const positions = geometry.getAttribute('position')?.array as Float32Array;
    const normals = geometry.getAttribute('normal')?.array as Float32Array;
    if (!positions || !normals) return;

    const faceCount = positions.length / 9;
    if (faceCount > MAX_INSPECT_FACES || faceCount === 0) return;

    const geoId = geometry.id;
    if (inspectCache?.geometryId === geoId && inspectMappings.length > 0) return;

    // Build segmentation
    const adjacency = buildFaceAdjacency(positions);
    const components = findConnectedComponents(faceCount, adjacency);
    const rawRegions = segmentAllRegions(positions, normals, adjacency, components);

    // Classify regions
    const classified = rawRegions.map(r =>
      classifyRegion(r.regionId, r.faceIndices, r.centroid, r.dimensions, r.averageNormal, r.surfaceArea)
    );

    // Build reverse lookup: faceIndex → regionId
    const faceToRegion = new Int32Array(faceCount).fill(-1);
    for (const region of classified) {
      for (const f of region.faceIndices) {
        if (f >= 0 && f < faceCount) faceToRegion[f] = region.regionId;
      }
    }

    inspectCache = { geometryId: geoId, regions: classified, faceToRegion };

    // Compute parameter-region mappings
    const mappings = computeParameterRegionMappings(parameters, classified);
    setInspectMappings(mappings);

    if (import.meta.env.DEV) {
      console.log(`[InspectMode] ${classified.length} regions, ${mappings.length} param mappings`);
    }
  }, [enabled, geometry, parameters, inspectMappings.length, setInspectMappings]);

  if (!enabled || !geometry || !inspectCache) return null;

  // Determine which region to highlight (locked > hovered > sidebar-highlighted)
  const sidebarRegionId = highlightedParamName
    ? getRegionForParam(highlightedParamName, inspectMappings)?.regionId ?? null
    : null;

  const activeRegionId = lockedRegionId ?? hoveredRegionId ?? sidebarRegionId;
  const activeRegion = activeRegionId !== null
    ? inspectCache.regions.find(r => r.regionId === activeRegionId) ?? null
    : null;

  const isLocked = lockedRegionId !== null;

  return (
    <group>
      <InspectHoverHandler geometry={geometry} />

      {activeRegion && (
        <InspectRegionHighlight
          geometry={geometry}
          region={activeRegion}
          isLocked={isLocked}
        />
      )}
    </group>
  );
}

// --- Hover handler: continuous raycasting ---

function InspectHoverHandler(_props: { geometry: THREE.BufferGeometry }) {
  const { raycaster, camera, scene, gl } = useThree();
  const enabled = useViewerState((s) => s.inspectEnabled);
  const lockedRegionId = useViewerState((s) => s.inspectLockedRegionId);
  const setHovered = useViewerState((s) => s.setInspectHoveredRegion);
  const lockRegion = useViewerState((s) => s.lockInspectRegion);
  const setHighlightedParamName = useViewerState((s) => s.setHighlightedParamName);
  const inspectMappings = useViewerState((s) => s.inspectMappings);

  const mouseRef = useRef(new THREE.Vector2(-999, -999));
  const hasMoved = useRef(false);
  const frameCount = useRef(0);

  // Track mouse position
  useEffect(() => {
    if (!enabled) return;

    const onMove = (e: PointerEvent) => {
      const rect = gl.domElement.getBoundingClientRect();
      mouseRef.current.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      hasMoved.current = true;
    };

    gl.domElement.addEventListener('pointermove', onMove);
    gl.domElement.style.cursor = 'crosshair';
    return () => {
      gl.domElement.removeEventListener('pointermove', onMove);
      gl.domElement.style.cursor = '';
    };
  }, [enabled, gl]);

  // Click handler for locking/unlocking regions
  useEffect(() => {
    if (!enabled) return;

    const onClick = (e: PointerEvent) => {
      if (!inspectCache) return;

      const rect = gl.domElement.getBoundingClientRect();
      const mouse = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );

      raycaster.setFromCamera(mouse, camera);
      const allMeshes: THREE.Mesh[] = [];
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh && obj.userData?.tag !== HIGHLIGHT_TAG) {
          allMeshes.push(obj as THREE.Mesh);
        }
      });

      const intersects = raycaster.intersectObjects(allMeshes, false);

      if (intersects.length === 0) {
        // Click on empty space: unlock
        lockRegion(null);
        return;
      }

      const faceIndex = intersects[0].faceIndex;
      if (faceIndex === undefined || faceIndex === null) {
        lockRegion(null);
        return;
      }

      const regionId = inspectCache.faceToRegion[faceIndex];
      if (regionId < 0) {
        lockRegion(null);
        return;
      }

      // Check if this region has any mapped parameters
      const params = getParamsForRegion(regionId, inspectMappings);
      if (params.length === 0) {
        lockRegion(null);
        return;
      }

      // Toggle lock — and set highlightedParamName for bidirectional linking
      if (lockedRegionId === regionId) {
        lockRegion(null);
        setHighlightedParamName(null);
      } else {
        lockRegion(regionId);
        setHighlightedParamName(params[0].paramName);
      }
    };

    gl.domElement.addEventListener('pointerdown', onClick);
    return () => {
      gl.domElement.removeEventListener('pointerdown', onClick);
    };
  }, [enabled, gl, raycaster, camera, scene, lockRegion, lockedRegionId, inspectMappings]);

  // Continuous raycasting via useFrame (every 2nd frame for performance)
  useFrame(() => {
    if (!enabled || !inspectCache || !hasMoved.current) return;
    if (lockedRegionId !== null) return; // Don't update hover while locked

    frameCount.current++;
    if (frameCount.current % 2 !== 0) return; // Skip every other frame

    hasMoved.current = false;

    raycaster.setFromCamera(mouseRef.current, camera);

    const allMeshes: THREE.Mesh[] = [];
    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj.userData?.tag !== HIGHLIGHT_TAG) {
        allMeshes.push(obj as THREE.Mesh);
      }
    });

    const intersects = raycaster.intersectObjects(allMeshes, false);

    if (intersects.length === 0) {
      setHovered(null);
      setHighlightedParamName(null);
      return;
    }

    const faceIndex = intersects[0].faceIndex;
    if (faceIndex === undefined || faceIndex === null) {
      setHovered(null);
      setHighlightedParamName(null);
      return;
    }

    const regionId = inspectCache.faceToRegion[faceIndex];
    if (regionId < 0) {
      setHovered(null);
      setHighlightedParamName(null);
      return;
    }

    // Only highlight regions that have parameter mappings
    const mappings = useViewerState.getState().inspectMappings;
    const params = getParamsForRegion(regionId, mappings);
    if (params.length === 0) {
      setHovered(null);
      setHighlightedParamName(null);
      return;
    }

    setHovered(regionId);
    // Set the first matched param name for bidirectional linking
    setHighlightedParamName(params[0].paramName);
  });

  return null;
}

// --- Region highlight overlay ---

function InspectRegionHighlight({
  geometry,
  region,
  isLocked,
}: {
  geometry: THREE.BufferGeometry;
  region: ClassifiedRegion;
  isLocked: boolean;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  const prevGeoRef = useRef<THREE.BufferGeometry | null>(null);

  const highlightGeo = useMemo(() => {
    const positions = geometry.getAttribute('position').array as Float32Array;
    const normals = geometry.getAttribute('normal')?.array as Float32Array;
    if (!normals || region.faceIndices.length === 0) return null;

    if (prevGeoRef.current) {
      prevGeoRef.current.dispose();
    }

    const geo = createSelectionGeometry(region.faceIndices, positions, normals);
    prevGeoRef.current = geo;
    return geo;
  }, [geometry, region]);

  useEffect(() => {
    return () => {
      if (prevGeoRef.current) {
        prevGeoRef.current.dispose();
        prevGeoRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (meshRef.current) {
      meshRef.current.userData = { tag: HIGHLIGHT_TAG };
    }
  });

  if (!highlightGeo) return null;

  return (
    <mesh ref={meshRef} geometry={highlightGeo} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
      <meshStandardMaterial
        color={isLocked ? '#e8a23e' : '#5ba8f5'}
        emissive={isLocked ? '#e8a23e' : '#5ba8f5'}
        emissiveIntensity={isLocked ? 0.5 : 0.4}
        transparent
        opacity={isLocked ? 0.55 : 0.4}
        side={THREE.DoubleSide}
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-2}
        polygonOffsetUnits={-2}
      />
    </mesh>
  );
}

