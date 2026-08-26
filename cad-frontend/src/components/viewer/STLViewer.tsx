/**
 * STLViewer — Refactored orchestrator for the 3D viewer.
 * Professional toolbar, view modes, materials, cross-section, measurement.
 * PRESERVES CAMERA ORIENTATION during parameter updates (like NeoCad).
 */
import { memo, useRef, useEffect, useState, useCallback } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, Grid, Environment, GizmoHelper, GizmoViewcube, PerspectiveCamera, OrthographicCamera } from '@react-three/drei';
import * as THREE from 'three';
import { ViewerMesh } from './ViewerMesh';
import { ViewerToolbar } from './ViewerToolbar';
import { CrossSectionPlane, CrossSectionSlider } from './CrossSectionPlane';
import { MeasurementTool } from './MeasurementTool';
import { DimensionAnnotations } from './DimensionAnnotations';
import { PartSelector } from './PartSelector';
import { InspectMode } from './InspectMode';
import { InspectDetailPanel } from './InspectDetailPanel';
import { useViewerState } from './useViewerState';
import type { HybridParameter } from '../../api/hybridAPI';

interface STLViewerProps {
  stlData?: ArrayBuffer;
  stlUrl?: string;
  showGrid?: boolean;
  showAxes?: boolean;
  onGeometryLoaded?: (geo: THREE.BufferGeometry) => void;
  parameters?: HybridParameter[];
  onInspectPreview?: (allValues: Record<string, number | boolean>) => void;
  onInspectCommit?: (params: Record<string, number | boolean>) => void;
  onInspectRevert?: () => void;
}

// Global camera state that persists across re-renders
const cameraState = {
  initialized: false,
  position: new THREE.Vector3(-100, 100, 100),
  target: new THREE.Vector3(0, 0, 0),
};

// Swap perspective ↔ orthographic at runtime without remounting Canvas.
// Reads cameraState at toggle time so position/target carry across.
function DynamicCamera({ isOrthographic }: { isOrthographic: boolean }) {
  const { size, invalidate } = useThree();

  const pos = cameraState.position;
  const tgt = cameraState.target;

  // zoom that matches the apparent framing of a 45° perspective camera
  // formula: zoom = height_px / (2 * distance * tan(fov/2))
  const distance = Math.max(pos.distanceTo(tgt), 0.001);
  const fovRad = (45 * Math.PI) / 180;
  const zoom = size.height / (2 * distance * Math.tan(fovRad / 2));

  useEffect(() => {
    invalidate();
  }, [isOrthographic, invalidate]);

  if (isOrthographic) {
    return (
      <OrthographicCamera
        makeDefault
        position={[pos.x, pos.y, pos.z]}
        zoom={zoom}
        near={0.01}
        far={100000}
      />
    );
  }

  return (
    <PerspectiveCamera
      makeDefault
      position={[pos.x, pos.y, pos.z]}
      fov={45}
      near={0.01}
      far={100000}
    />
  );
}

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

function CameraController({ isOrthographic, boundingBox }: { isOrthographic: boolean; boundingBox: THREE.Box3 | null }) {
  const { camera, gl } = useThree();
  const controlsRef = useRef<any>(null);
  const initializedRef = useRef(false);
  const fittedRef = useRef(false);
  const autoRotate = useViewerState((s) => s.autoRotate);
  const cameraPreset = useViewerState((s) => s.cameraPreset);
  const setCameraPreset = useViewerState((s) => s.setCameraPreset);

  // Compute dynamic limits based on model size
  const modelSize = boundingBox ? boundingBox.getSize(new THREE.Vector3()).length() : 200;
  const dynamicMaxDist = Math.max(1000, modelSize * 5);
  const dynamicMinDist = Math.max(0.5, modelSize * 0.01);

  // Set initial camera position only once
  useEffect(() => {
    if (!initializedRef.current) {
      camera.position.copy(cameraState.position);
      camera.lookAt(cameraState.target);
      initializedRef.current = true;
      cameraState.initialized = true;
    }
  }, [camera]);

  // Auto-fit camera to model bounds when geometry loads or changes significantly
  useEffect(() => {
    if (!boundingBox) return;

    // Compute a signature to detect when a new/different model loads
    const newSize = boundingBox.getSize(new THREE.Vector3()).length();
    if (fittedRef.current && Math.abs(newSize - modelSize) < modelSize * 0.1) return; // Same model, skip re-fit
    fittedRef.current = true;

    const size = boundingBox.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);

    if (maxDim < 0.01) return; // empty geometry

    // Position camera to see the whole model (isometric view)
    const dist = maxDim * 1.8;
    const newPos = new THREE.Vector3(-dist * 0.6, dist * 0.6, dist * 0.6);
    camera.position.copy(newPos);

    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }

    // Adjust clipping planes for very large/small models
    camera.near = Math.max(0.01, maxDim * 0.001);
    camera.far = Math.max(10000, maxDim * 20);
    camera.updateProjectionMatrix();

    if (isOrthographic && (camera as THREE.OrthographicCamera).isOrthographicCamera) {
      (camera as THREE.OrthographicCamera).zoom = 200 / Math.max(maxDim, 1);
      camera.updateProjectionMatrix();
    }

    cameraState.position.copy(newPos);
    cameraState.target.set(0, 0, 0);
  }, [boundingBox, camera, isOrthographic]);

  // Handle camera preset changes
  useEffect(() => {
    if (cameraPreset && CAMERA_PRESETS[cameraPreset]) {
      const preset = CAMERA_PRESETS[cameraPreset];
      // Scale preset positions to model size
      const scale = Math.max(1, modelSize / 200);
      const scaledPos = preset.position.clone().multiplyScalar(scale);
      camera.position.copy(scaledPos);
      if (controlsRef.current) {
        controlsRef.current.target.set(0, 0, 0);
        controlsRef.current.update();
      }
      cameraState.position.copy(scaledPos);
      cameraState.target.set(0, 0, 0);
      setCameraPreset(null);
    }
  }, [cameraPreset, camera, setCameraPreset, modelSize]);

  // Save camera state when controls change (replaces per-frame polling)
  const saveCameraState = useCallback(() => {
    if (controlsRef.current && cameraState.initialized) {
      cameraState.position.copy(camera.position);
      cameraState.target.copy(controlsRef.current.target);
    }
  }, [camera]);

  return (
    <OrbitControls
      ref={controlsRef}
      args={[camera, gl.domElement]}
      makeDefault
      enableDamping
      dampingFactor={0.05}
      minDistance={dynamicMinDist}
      maxDistance={dynamicMaxDist}
      target={cameraState.target}
      autoRotate={autoRotate}
      autoRotateSpeed={2}
      onChange={saveCameraState}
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
  rawGeometry,
  onRawGeometry,
}: {
  stlData?: ArrayBuffer;
  stlUrl?: string;
  showGrid: boolean;
  showAxes: boolean;
  isOrthographic: boolean;
  onGeometryLoaded?: (geo: THREE.BufferGeometry) => void;
  boundingBox: THREE.Box3 | null;
  parameters?: HybridParameter[];
  rawGeometry: THREE.BufferGeometry | null;
  onRawGeometry: (geo: THREE.BufferGeometry) => void;
}) {
  const crossSectionEnabled = useViewerState((s) => s.crossSectionEnabled);
  const measurementEnabled = useViewerState((s) => s.measurementEnabled);
  const dimensionsEnabled = useViewerState((s) => s.dimensionsEnabled);
  const selectionEnabled = useViewerState((s) => s.selectionEnabled);
  const inspectEnabled = useViewerState((s) => s.inspectEnabled);

  const handleGeometryLoaded = useCallback((geo: THREE.BufferGeometry) => {
    onRawGeometry(geo);
    onGeometryLoaded?.(geo);
  }, [onRawGeometry, onGeometryLoaded]);

  return (
    <>
      <DynamicCamera isOrthographic={isOrthographic} />

      <Lights />

      {(stlData || stlUrl) && (
        <ViewerMesh stlData={stlData} stlUrl={stlUrl} onGeometryLoaded={handleGeometryLoaded} />
      )}

      {crossSectionEnabled && <CrossSectionPlane boundingBox={boundingBox} />}
      {measurementEnabled && <MeasurementTool />}
      {selectionEnabled && <PartSelector geometry={rawGeometry} />}
      {inspectEnabled && rawGeometry && parameters && parameters.length > 0 && (
        <InspectMode geometry={rawGeometry} parameters={parameters} />
      )}
      {dimensionsEnabled && boundingBox && (
        <DimensionAnnotations boundingBox={boundingBox} parameters={parameters} />
      )}

      <CameraController isOrthographic={isOrthographic} boundingBox={boundingBox} />

      {showAxes && (
        <>
          <arrowHelper args={[new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 0), 50, 0xff4444, 5, 3]} />
          <arrowHelper args={[new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 0), 50, 0x44ff44, 5, 3]} />
          <arrowHelper args={[new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 0), 50, 0x4444ff, 5, 3]} />
        </>
      )}

      {showGrid && (() => {
        const sz = boundingBox ? boundingBox.getSize(new THREE.Vector3()) : null;
        const gridSize = sz ? Math.max(200, Math.ceil(Math.max(sz.x, sz.y, sz.z) * 3 / 100) * 100) : 200;
        const cellSize = gridSize <= 200 ? 10 : Math.max(10, Math.round(gridSize / 20));
        // Place grid at the bottom of the model so it doesn't cut through the center
        const gridY = boundingBox ? boundingBox.min.y : 0;
        return (
          <Grid
            args={[gridSize, gridSize]}
            cellSize={cellSize}
            cellColor="#333333"
            sectionColor="#555555"
            fadeDistance={gridSize * 1.5}
            fadeStrength={1}
            position={[0, gridY, 0]}
          />
        );
      })()}

      <GizmoHelper alignment="bottom-right" margin={[80, 80]}>
        <GizmoViewcube
          color="#444"
          textColor="white"
          strokeColor="#666"
          hoverColor={getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#e8a23e'}
        />
      </GizmoHelper>

      <Environment preset="studio" />
    </>
  );
}

function STLViewerImpl({ stlData, stlUrl, showGrid = true, showAxes = true, onGeometryLoaded, parameters, onInspectPreview, onInspectCommit, onInspectRevert }: STLViewerProps) {
  const isOrthographic = useViewerState((s) => s.isOrthographic);
  const crossSectionEnabled = useViewerState((s) => s.crossSectionEnabled);
  const selectionEnabled = useViewerState((s) => s.selectionEnabled);
  const inspectEnabled = useViewerState((s) => s.inspectEnabled);
  const selectedRegion = useViewerState((s) => s.selectedRegion);
  const clearSelection = useViewerState((s) => s.clearSelection);
  const clearInspect = useViewerState((s) => s.clearInspect);
  const [boundingBox, setBoundingBox] = useState<THREE.Box3 | null>(null);
  const [rawGeometry, setRawGeometry] = useState<THREE.BufferGeometry | null>(null);

  const handleGeometryLoaded = useCallback((geo: THREE.BufferGeometry) => {
    geo.computeBoundingBox();
    if (geo.boundingBox) {
      const box = geo.boundingBox.clone();
      const rotMatrix = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
      box.applyMatrix4(rotMatrix);
      setBoundingBox(box);
    }
    onGeometryLoaded?.(geo);
  }, [onGeometryLoaded]);

  // Clear selection and inspect when geometry changes
  useEffect(() => {
    clearSelection();
    clearInspect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only trigger on data change
  }, [stlData, stlUrl]);

  return (
    <div className="absolute inset-0 bg-[var(--bg-surface)] stl-viewer-container">
      <Canvas
        shadows
        frameloop="demand"
        gl={{ preserveDrawingBuffer: true, localClippingEnabled: true }}
        camera={{
          fov: 45,
          near: 0.01,
          far: 100000,
          position: [cameraState.position.x, cameraState.position.y, cameraState.position.z],
        }}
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
          rawGeometry={rawGeometry}
          onRawGeometry={setRawGeometry}
        />
      </Canvas>

      <ViewerToolbar />

      {crossSectionEnabled && <CrossSectionSlider />}

      {/* Info badge */}
      <div className="absolute bottom-3 left-3 text-[var(--text-muted)] bg-[var(--bg-surface)]/90 px-3 py-2 rounded-lg text-xs border border-[var(--border-subtle)] z-10">
        {inspectEnabled ? (
          <>
            <span className="text-[var(--accent)]">Inspect Mode</span> • Hover to identify parameters
          </>
        ) : selectionEnabled ? (
          <>
            <span className="text-[var(--accent)]">Select Mode</span> • Click on model to select a region
          </>
        ) : (
          <>
            <span className="text-[var(--text-subtle)]">Preview</span> • Click cube to orient view
          </>
        )}
      </div>

      {/* Screen reader announcement for selection (WebGL content is not accessible) */}
      <div className="sr-only" aria-live="polite" role="status">
        {selectedRegion
          ? `Selected region: ${selectedRegion.dimensions.x.toFixed(1)} by ${selectedRegion.dimensions.y.toFixed(1)} by ${selectedRegion.dimensions.z.toFixed(1)} millimeters, ${selectedRegion.faceCount} faces, surface area ${selectedRegion.surfaceArea.toFixed(1)} square millimeters`
          : ''}
      </div>

      {/* Selection context indicator */}
      {selectedRegion && (
        <div className="absolute bottom-3 right-3 glass px-3 py-2 rounded-lg text-xs border border-[var(--border-subtle)] border-l-2 border-l-[var(--accent)] z-10 max-w-[220px]">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-[10px] text-[var(--accent)] font-semibold uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>
              Region Selected
            </span>
            <button
              onClick={clearSelection}
              className="text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-all duration-150 text-[10px] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)] rounded"
            >
              Clear
            </button>
          </div>
          <p className="text-[var(--text-muted)] text-[10px] leading-relaxed" style={{ fontFamily: 'var(--font-mono)' }}>
            {selectedRegion.dimensions.x.toFixed(1)} x {selectedRegion.dimensions.y.toFixed(1)} x {selectedRegion.dimensions.z.toFixed(1)} mm
            <span className="mx-1">&middot;</span>
            {selectedRegion.faceCount} faces
          </p>
          <p className="text-[var(--text-subtle)] text-[10px] mt-1">
            Use chat to refine this section
          </p>
        </div>
      )}

      {/* Inspect detail panel — fixed at bottom center */}
      {inspectEnabled && parameters && (
        <InspectDetailPanel
          parameters={parameters}
          onPreview={onInspectPreview}
          onCommit={onInspectCommit}
          onRevert={onInspectRevert}
        />
      )}
    </div>
  );
}

// Memoized: parents (PromptWorkspace/ModernWorkflow) re-render on every chat
// keystroke — all props are stable (setState refs, useCallback handlers), so
// memo() skips re-rendering the whole Three.js tree.
export const STLViewer = memo(STLViewerImpl);
