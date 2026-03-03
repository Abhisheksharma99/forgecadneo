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

    const processGeometry = (geo: THREE.BufferGeometry) => {
      geo.computeVertexNormals();
      geo.computeBoundingBox();
      geo.center();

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
      loader.load(stlUrl, (geo: THREE.BufferGeometry) => {
        processGeometry(geo);
      });
    }

    return () => {
      if (prevGeometryRef.current) {
        prevGeometryRef.current.dispose();
        prevGeometryRef.current = null;
      }
    };
  }, [stlData, stlUrl]);

  // Edges geometry for xray/edges modes
  const edgesGeometry = useMemo(() => {
    if (!geometry) return null;
    return new THREE.EdgesGeometry(geometry, 30);
  }, [geometry]);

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
