/**
 * ViewerMesh — Renders STL geometry with dynamic material/view modes.
 * Reads state from useViewerState for view mode, material preset, and clipping.
 */
import { useRef, useEffect, useState, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
// @ts-ignore
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader';
import { useViewerState, MATERIAL_PRESETS } from './useViewerState';

interface ViewerMeshProps {
  stlData?: ArrayBuffer;
  stlUrl?: string;
  onGeometryLoaded?: (geo: THREE.BufferGeometry) => void;
}

export function ViewerMesh({ stlData, stlUrl, onGeometryLoaded }: ViewerMeshProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const [geometry, setGeometry] = useState<THREE.BufferGeometry | null>(null);
  const prevGeometryRef = useRef<THREE.BufferGeometry | null>(null);

  const viewMode = useViewerState((s) => s.viewMode);
  const materialPreset = useViewerState((s) => s.materialPreset);
  const crossSectionEnabled = useViewerState((s) => s.crossSectionEnabled);
  const { gl } = useThree();

  // Load STL geometry
  useEffect(() => {
    const loader = new STLLoader();
    let cancelled = false;

    const processGeometry = (geo: THREE.BufferGeometry) => {
      if (cancelled) { geo.dispose(); return; }
      geo.computeVertexNormals();
      geo.computeBoundingBox();
      geo.center();

      // Dispose old geometry only AFTER new one is ready (avoids rendering disposed geo)
      if (prevGeometryRef.current) {
        prevGeometryRef.current.dispose();
      }
      prevGeometryRef.current = geo;
      setGeometry(geo);
      onGeometryLoaded?.(geo);
    };

    if (stlData) {
      const geo = loader.parse(stlData);
      processGeometry(geo);
    } else if (stlUrl) {
      // Use fetch + parse for server URLs (more reliable than STLLoader.load with CORS)
      // Blob URLs and http URLs both work with fetch
      fetch(stlUrl)
        .then((res) => {
          if (!res.ok) throw new Error(`STL fetch failed: ${res.status}`);
          return res.arrayBuffer();
        })
        .then((buffer) => {
          if (cancelled) return;
          const geo = loader.parse(buffer);
          processGeometry(geo);
        })
        .catch((err) => {
          if (cancelled) return;
          console.error('[ViewerMesh] Failed to load STL:', err);
        });
    }

    // Don't dispose geometry here — it's still being rendered.
    // processGeometry handles disposal when new geometry arrives.
    return () => { cancelled = true; };
  }, [stlData, stlUrl]);

  // Dispose geometry only on full unmount
  useEffect(() => {
    return () => {
      if (prevGeometryRef.current) {
        prevGeometryRef.current.dispose();
        prevGeometryRef.current = null;
      }
    };
  }, []);

  // Edges geometry for xray/edges modes
  const edgesGeometry = useMemo(() => {
    if (!geometry) return null;
    return new THREE.EdgesGeometry(geometry, 30);
  }, [geometry]);

  // Dispose edgesGeometry when it changes (new geometry) or on unmount
  useEffect(() => {
    return () => {
      edgesGeometry?.dispose();
    };
  }, [edgesGeometry]);

  // Get clipping planes from renderer — only when cross-section is active
  const clippingPlanes = crossSectionEnabled ? (gl.clippingPlanes || []) as THREE.Plane[] : [];

  // Material props from preset
  const preset = MATERIAL_PRESETS[materialPreset] || MATERIAL_PRESETS.default;

  if (!geometry) return null;

  // Edges-only mode
  if (viewMode === 'edges') {
    return edgesGeometry ? (
      <lineSegments rotation={[-Math.PI / 2, 0, 0]}>
        <bufferGeometry attach="geometry" {...edgesGeometry} />
        <lineBasicMaterial color={preset.color} />
      </lineSegments>
    ) : null;
  }

  // X-ray mode
  if (viewMode === 'xray') {
    return (
      <group rotation={[-Math.PI / 2, 0, 0]}>
        <mesh geometry={geometry}>
          <meshPhysicalMaterial
            color={preset.color}
            transparent
            opacity={0.15}
            side={THREE.DoubleSide}
            depthWrite={false}
            clippingPlanes={clippingPlanes}
          />
        </mesh>
        {edgesGeometry && (
          <lineSegments>
            <bufferGeometry attach="geometry" {...edgesGeometry} />
            <lineBasicMaterial color={preset.color} opacity={0.6} transparent />
          </lineSegments>
        )}
      </group>
    );
  }

  // Solid / Wireframe modes
  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      castShadow
      receiveShadow
      rotation={[-Math.PI / 2, 0, 0]}
    >
      <meshStandardMaterial
        color={preset.color}
        metalness={preset.metalness}
        roughness={preset.roughness}
        opacity={preset.opacity}
        transparent={preset.opacity < 1}
        wireframe={viewMode === 'wireframe'}
        side={THREE.DoubleSide}
        envMapIntensity={0.3}
        clippingPlanes={clippingPlanes}
      />
    </mesh>
  );
}
