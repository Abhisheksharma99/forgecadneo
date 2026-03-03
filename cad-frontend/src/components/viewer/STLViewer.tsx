/**
 * STLViewer — Refactored orchestrator for the 3D viewer.
 * Professional toolbar, view modes, materials, cross-section, measurement.
 * PRESERVES CAMERA ORIENTATION during parameter updates (like NeoCad).
 */
import { useRef, useEffect, useState, useCallback } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, Grid, Environment, GizmoHelper, GizmoViewcube } from '@react-three/drei';
import * as THREE from 'three';
import { ViewerMesh } from './ViewerMesh';
import { ViewerToolbar } from './ViewerToolbar';
import { CrossSectionPlane, CrossSectionSlider } from './CrossSectionPlane';
import { MeasurementTool } from './MeasurementTool';
import { DimensionAnnotations } from './DimensionAnnotations';
import { useViewerState } from './useViewerState';
import type { HybridParameter } from '../../api/hybridAPI';

interface STLViewerProps {
  stlData?: ArrayBuffer;
  stlUrl?: string;
  showGrid?: boolean;
  showAxes?: boolean;
  onGeometryLoaded?: (geo: THREE.BufferGeometry) => void;
  parameters?: HybridParameter[];
}

// Global camera state that persists across re-renders
const cameraState = {
  initialized: false,
  position: new THREE.Vector3(-100, 100, 100),
  target: new THREE.Vector3(0, 0, 0),
};

// Camera presets: name -> { position, target }
const CAMERA_PRESETS: Record<string, { position: THREE.Vector3 }> = {
  front:     { position: new THREE.Vector3(0, 0, 200) },
  back:      { position: new THREE.Vector3(0, 0, -200) },
  left:      { position: new THREE.Vector3(-200, 0, 0) },
  right:     { position: new THREE.Vector3(200, 0, 0) },
  top:       { position: new THREE.Vector3(0, 200, 0.01) },
  bottom:    { position: new THREE.Vector3(0, -200, 0.01) },
  isometric: { position: new THREE.Vector3(-100, 100, 100) },
};

function CameraController({ isOrthographic }: { isOrthographic: boolean }) {
  const { camera, gl } = useThree();
  const controlsRef = useRef<any>(null);
  const initializedRef = useRef(false);
  const autoRotate = useViewerState((s) => s.autoRotate);
  const cameraPreset = useViewerState((s) => s.cameraPreset);
  const setCameraPreset = useViewerState((s) => s.setCameraPreset);

  // Set initial camera position only once
  useEffect(() => {
    if (!initializedRef.current) {
      camera.position.copy(cameraState.position);
      camera.lookAt(cameraState.target);
      initializedRef.current = true;
      cameraState.initialized = true;
    }
  }, [camera]);

  // Handle camera preset changes
  useEffect(() => {
    if (cameraPreset && CAMERA_PRESETS[cameraPreset]) {
      const preset = CAMERA_PRESETS[cameraPreset];
      camera.position.copy(preset.position);
      if (controlsRef.current) {
        controlsRef.current.target.set(0, 0, 0);
        controlsRef.current.update();
      }
      cameraState.position.copy(preset.position);
      cameraState.target.set(0, 0, 0);
      setCameraPreset(null);
    }
  }, [cameraPreset, camera, setCameraPreset]);

  // Save camera state on each frame
  useFrame(() => {
    if (controlsRef.current && cameraState.initialized) {
      cameraState.position.copy(camera.position);
      cameraState.target.copy(controlsRef.current.target);
    }
  });

  // Handle orthographic zoom
  useEffect(() => {
    if (isOrthographic && (camera as THREE.OrthographicCamera).isOrthographicCamera) {
      (camera as THREE.OrthographicCamera).zoom = 2;
      camera.updateProjectionMatrix();
    }
  }, [isOrthographic, camera]);

  return (
    <OrbitControls
      ref={controlsRef}
      args={[camera, gl.domElement]}
      makeDefault
      enableDamping
      dampingFactor={0.05}
      minDistance={10}
      maxDistance={1000}
      target={cameraState.target}
      autoRotate={autoRotate}
      autoRotateSpeed={2}
    />
  );
}

function Lights() {
  return (
    <>
      <ambientLight intensity={0.8} />
      <directionalLight position={[5, 5, 5]} intensity={1.2} castShadow />
      <directionalLight position={[-5, 5, 5]} intensity={0.2} />
      <directionalLight position={[-5, 5, -5]} intensity={0.2} />
      <directionalLight position={[0, 5, 0]} intensity={0.2} />
      <directionalLight position={[-5, -5, -5]} intensity={0.6} />
    </>
  );
}

function SceneContent({
  stlData,
  stlUrl,
  showGrid,
  showAxes,
  isOrthographic,
  onGeometryLoaded,
  boundingBox,
  parameters,
}: {
  stlData?: ArrayBuffer;
  stlUrl?: string;
  showGrid: boolean;
  showAxes: boolean;
  isOrthographic: boolean;
  onGeometryLoaded?: (geo: THREE.BufferGeometry) => void;
  boundingBox: THREE.Box3 | null;
  parameters?: HybridParameter[];
}) {
  const crossSectionEnabled = useViewerState((s) => s.crossSectionEnabled);
  const measurementEnabled = useViewerState((s) => s.measurementEnabled);
  const dimensionsEnabled = useViewerState((s) => s.dimensionsEnabled);

  return (
    <>
      <Lights />

      {(stlData || stlUrl) && (
        <ViewerMesh stlData={stlData} stlUrl={stlUrl} onGeometryLoaded={onGeometryLoaded} />
      )}

      {crossSectionEnabled && <CrossSectionPlane boundingBox={boundingBox} />}
      {measurementEnabled && <MeasurementTool />}
      {dimensionsEnabled && boundingBox && (
        <DimensionAnnotations boundingBox={boundingBox} parameters={parameters} />
      )}

      <CameraController isOrthographic={isOrthographic} />

      {showAxes && (
        <>
          <arrowHelper args={[new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 0), 50, 0xff4444, 5, 3]} />
          <arrowHelper args={[new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 0), 50, 0x44ff44, 5, 3]} />
          <arrowHelper args={[new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 0), 50, 0x4444ff, 5, 3]} />
        </>
      )}

      {showGrid && (
        <Grid
          args={[200, 200]}
          cellSize={10}
          cellColor="#333333"
          sectionColor="#555555"
          fadeDistance={300}
          fadeStrength={1}
          position={[0, 0, 0]}
        />
      )}

      <GizmoHelper alignment="bottom-right" margin={[80, 80]}>
        <GizmoViewcube
          color="#444"
          textColor="white"
          strokeColor="#666"
          hoverColor="#e8a23e"
        />
      </GizmoHelper>

      <Environment preset="studio" />
    </>
  );
}

export function STLViewer({ stlData, stlUrl, showGrid = true, showAxes = true, onGeometryLoaded, parameters }: STLViewerProps) {
  const isOrthographic = useViewerState((s) => s.isOrthographic);
  const crossSectionEnabled = useViewerState((s) => s.crossSectionEnabled);
  const [boundingBox, setBoundingBox] = useState<THREE.Box3 | null>(null);

  const handleGeometryLoaded = useCallback((geo: THREE.BufferGeometry) => {
    geo.computeBoundingBox();
    if (geo.boundingBox) {
      // The geometry is rotated by -PI/2 in ViewerMesh, so transform the bounding box
      const box = geo.boundingBox.clone();
      const rotMatrix = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
      box.applyMatrix4(rotMatrix);
      setBoundingBox(box);
    }
    onGeometryLoaded?.(geo);
  }, [onGeometryLoaded]);

  return (
    <div className="absolute inset-0 bg-[var(--bg-surface)] stl-viewer-container">
      <Canvas
        key={isOrthographic ? 'ortho' : 'persp'}
        shadows
        gl={{ preserveDrawingBuffer: true, localClippingEnabled: true }}
        camera={
          isOrthographic
            ? {
                type: 'orthographic',
                position: [cameraState.position.x, cameraState.position.y, cameraState.position.z],
                zoom: 2,
                near: 0.1,
                far: 10000,
              }
            : {
                type: 'perspective',
                position: [cameraState.position.x, cameraState.position.y, cameraState.position.z],
                fov: 45,
                near: 0.1,
                far: 10000,
              }
        }
      >
        <color attach="background" args={['#3B3B3B']} />
        <SceneContent
          stlData={stlData}
          stlUrl={stlUrl}
          showGrid={showGrid}
          showAxes={showAxes}
          isOrthographic={isOrthographic}
          onGeometryLoaded={handleGeometryLoaded}
          boundingBox={boundingBox}
          parameters={parameters}
        />
      </Canvas>

      <ViewerToolbar />

      {crossSectionEnabled && <CrossSectionSlider />}

      {/* Info badge */}
      <div className="absolute bottom-3 left-3 text-[var(--text-muted)] bg-[var(--bg-surface)]/90 px-3 py-2 rounded-lg text-xs border border-[var(--border-subtle)] z-10">
        <span className="text-[var(--text-subtle)]">Preview</span> • Click cube to orient view
      </div>
    </div>
  );
}
