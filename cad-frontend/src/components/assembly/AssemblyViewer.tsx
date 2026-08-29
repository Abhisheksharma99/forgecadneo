/**
 * AssemblyViewer -- Top-level assembly viewer component (enhanced).
 *
 * Drop-in alongside STLViewer for multi-part assembly visualization.
 * Composes: R3F Canvas + AssemblyScene + SectionCut + Measurements +
 *           UI panels (tree, timeline, toolbar, properties, BOM, instructions, stats).
 *
 * Usage:
 *   <AssemblyViewer />
 *
 * Load assembly data via useAssemblyStore.setParts() before rendering,
 * or pass an assemblyDef prop and this component will hydrate the store.
 */
import { useEffect, useState, useCallback, useRef } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import {
  OrbitControls,
  Grid,
  Environment,
  GizmoHelper,
  GizmoViewcube,
} from '@react-three/drei';
import * as THREE from 'three';
import { AssemblyScene } from './AssemblyScene';
import { AssemblySectionCut } from './AssemblySectionCut';
import { partQuaternion } from './explodeLayout';
import { AssemblyTreePanel } from './panels/AssemblyTreePanel';
import { AssemblyTimelinePanel } from './panels/AssemblyTimelinePanel';
import { AssemblyToolbarEnhanced } from './panels/AssemblyToolbarEnhanced';
import { PartPropertiesPanel } from './panels/PartPropertiesPanel';
import { AssemblyBOMPanel } from './panels/AssemblyBOMPanel';
import { AssemblyInstructionsPanel } from './panels/AssemblyInstructionsPanel';
import { AssemblyStatsOverlay } from './panels/AssemblyStatsOverlay';
import { AssemblyContextMenu } from './panels/AssemblyContextMenu';
import { useAssemblyStore } from './useAssemblyStore';
import type { AssemblyDefinition } from '../../types/assembly';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';

interface AssemblyViewerProps {
  /** Optional: hydrate the store with this assembly definition on mount */
  assemblyDef?: AssemblyDefinition;
}

/**
 * Bridges store changes to the demand-mode frameloop: ANY assembly state
 * change (selection, explode slider, view mode, motion play...) requests a
 * frame. Continuous animation frames are self-sustained by AssemblyScene's
 * loop, so an idle viewer renders nothing at all.
 */
function InvalidateOnStoreChange() {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(
    () => useAssemblyStore.subscribe(() => invalidate()),
    [invalidate],
  );
  return null;
}

/**
 * Always-on clash detection: once every part's geometry is loaded, run the
 * BVH interference check automatically (AutoCAD makes you invoke INTERFERE
 * by hand; here every generated assembly is verified the moment it renders).
 * setParts() resets results to null, so each new compile re-checks once.
 */
function useAutoInterferenceCheck() {
  const parts = useAssemblyStore((s) => s.parts);
  const geometries = useAssemblyStore((s) => s.geometries);
  const interferences = useAssemblyStore((s) => s.interferences);

  useEffect(() => {
    if (interferences !== null || parts.length < 2) return;
    const allLoaded = parts.every((p) => geometries[p.id]);
    if (!allLoaded) return;

    // Defer off the render path -- BVH builds can take ~100ms on big parts
    const timer = setTimeout(async () => {
      const { checkInterference } = await import('./interference');
      const store = useAssemblyStore.getState();
      if (store.interferences !== null) return; // user beat us to it
      const pairs = checkInterference(store.parts, store.geometries);
      store.setInterferences(pairs);
      if (pairs.length > 0) {
        console.warn('[Assembly] Interference detected:', pairs);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [parts, geometries, interferences]);
}

export function AssemblyViewer({ assemblyDef }: AssemblyViewerProps) {
  const interactionMode = useAssemblyStore((s) => s.interactionMode);
  const selectedPartId = useAssemblyStore((s) => s.selectedPartId);
  const setParts = useAssemblyStore((s) => s.setParts);
  const setConstraints = useAssemblyStore((s) => s.setConstraints);
  const setSequence = useAssemblyStore((s) => s.setSequence);
  const setSelectedPart = useAssemblyStore((s) => s.setSelectedPart);
  const reset = useAssemblyStore((s) => s.reset);

  const orbitControlsRef = useRef<OrbitControlsImpl>(null);

  // Automatic clash detection on every freshly compiled assembly
  useAutoInterferenceCheck();

  // ---- Auto-fit camera: frame the whole assembly once geometry loads ----
  const allParts = useAssemblyStore((s) => s.parts);
  const geometries = useAssemblyStore((s) => s.geometries);
  const fittedKeyRef = useRef('');
  useEffect(() => {
    const controls = orbitControlsRef.current;
    if (allParts.length === 0 || !controls) return;
    const key = allParts.map((p) => p.id).join('|');
    if (fittedKeyRef.current === key) return;
    if (!allParts.every((p) => geometries[p.id])) return;
    fittedKeyRef.current = key;

    // Assembly bounds in model coords
    const box = new THREE.Box3();
    const tmp = new THREE.Box3();
    const mat = new THREE.Matrix4();
    const unit = new THREE.Vector3(1, 1, 1);
    for (const p of allParts) {
      const geo = geometries[p.id];
      if (!geo.boundingBox) geo.computeBoundingBox();
      if (!geo.boundingBox) continue;
      mat.compose(new THREE.Vector3(...p.assembledPosition), partQuaternion(p), unit);
      tmp.copy(geo.boundingBox).applyMatrix4(mat);
      box.union(tmp);
    }
    if (box.isEmpty()) return;

    const centerModel = box.getCenter(new THREE.Vector3());
    const radius = box.getBoundingSphere(new THREE.Sphere()).radius;
    // Model (Z-up) -> world (Y-up): the scene group rotates -PI/2 about X
    const target = new THREE.Vector3(centerModel.x, centerModel.z, -centerModel.y);

    const camera = controls.object as THREE.PerspectiveCamera;
    const fov = (camera.fov * Math.PI) / 180;
    const dist = Math.max((radius / Math.tan(fov / 2)) * 1.3, 50);
    controls.target.copy(target);
    camera.position
      .copy(target)
      .addScaledVector(new THREE.Vector3(-1, 0.8, 1).normalize(), dist);
    camera.updateProjectionMatrix();
    controls.update();
  }, [allParts, geometries]);

  // Panel visibility state
  const [showTree, setShowTree] = useState(true);
  const [showProperties, setShowProperties] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [showBOM, setShowBOM] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);

  // Show properties automatically when a part is selected
  const showProps = showProperties || selectedPartId !== null;

  // ---- Focus camera on a part's bounding box ----
  const focusOnPart = useCallback(
    (partId: string) => {
      const store = useAssemblyStore.getState();
      const geo = store.geometries[partId];
      const part = store.parts.find((p) => p.id === partId);
      if (!geo || !part || !orbitControlsRef.current) return;

      geo.computeBoundingBox();
      const bb = geo.boundingBox;
      if (!bb) return;

      const size = new THREE.Vector3();
      bb.getSize(size);
      const maxDim = Math.max(size.x, size.y, size.z);

      // Part centroid in model (Z-up) coords, then into world (Y-up) space --
      // the scene group applies rotation [-PI/2, 0, 0].
      const centroid = bb
        .getCenter(new THREE.Vector3())
        .applyQuaternion(partQuaternion(part))
        .add(new THREE.Vector3(...part.assembledPosition));
      const target = new THREE.Vector3(centroid.x, centroid.z, -centroid.y);
      const controls = orbitControlsRef.current;

      // Animate to target
      controls.target.copy(target);
      const camera = controls.object as THREE.PerspectiveCamera;
      const fov = camera.fov * (Math.PI / 180);
      const dist = maxDim / (2 * Math.tan(fov / 2)) * 2.5;
      const direction = camera.position.clone().sub(controls.target).normalize();
      camera.position.copy(target.clone().add(direction.multiplyScalar(dist)));
      controls.update();
    },
    [],
  );

  // Listen for focus-part custom events from double-click
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.partId) focusOnPart(detail.partId);
    };
    window.addEventListener('assembly:focus-part', handler);
    return () => window.removeEventListener('assembly:focus-part', handler);
  }, [focusOnPart]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      // Don't interfere with input fields
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      // Don't fire when instructions overlay is open
      if (showInstructions) return;

      switch (e.key) {
        case 't': case 'T': setShowTree((v) => !v); break;
        case 'p': case 'P': setShowProperties((v) => !v); break;
        case 'b': case 'B': {
          const store = useAssemblyStore.getState();
          store.toggleBoundingBoxes();
          break;
        }
        case 'x': case 'X': {
          const store = useAssemblyStore.getState();
          store.toggleSection();
          break;
        }
        case 'i': case 'I': {
          const store = useAssemblyStore.getState();
          if (store.isolatedPartId) {
            store.setIsolatedPart(null);
          } else if (store.selectedPartId) {
            store.setIsolatedPart(store.selectedPartId);
          }
          break;
        }
        // Tab / Shift+Tab to cycle through parts
        case 'Tab': {
          e.preventDefault();
          const store = useAssemblyStore.getState();
          const visibleParts = store.parts.filter((p) => p.visible);
          if (visibleParts.length === 0) break;

          const currentIdx = visibleParts.findIndex((p) => p.id === store.selectedPartId);
          let nextIdx: number;
          if (e.shiftKey) {
            nextIdx = currentIdx <= 0 ? visibleParts.length - 1 : currentIdx - 1;
          } else {
            nextIdx = currentIdx >= visibleParts.length - 1 ? 0 : currentIdx + 1;
          }
          setSelectedPart(visibleParts[nextIdx].id);
          break;
        }
        // F key to focus on selected part
        case 'f': case 'F': {
          const store = useAssemblyStore.getState();
          if (store.selectedPartId) {
            focusOnPart(store.selectedPartId);
          }
          break;
        }
        // Delete / Backspace to hide selected part
        case 'Delete': case 'Backspace': {
          if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) break;
          const store = useAssemblyStore.getState();
          if (store.selectedPartId) {
            store.togglePartVisibility(store.selectedPartId);
            store.setSelectedPart(null);
          }
          break;
        }
        // H to show all hidden parts
        case 'h': case 'H': {
          useAssemblyStore.getState().showAllParts();
          break;
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [showInstructions, focusOnPart, setSelectedPart]);

  // Hydrate store from prop (only when assemblyDef is provided).
  // When no assemblyDef is passed, the store is driven externally by
  // useAssemblyCompiler — do NOT reset on unmount or StrictMode will wipe it.
  useEffect(() => {
    if (assemblyDef) {
      const partsWithDefaults = assemblyDef.parts.map((p) => ({
        ...p,
        visible: p.visible ?? true,
        locked: p.locked ?? false,
        assemblyStep: p.assemblyStep ?? 0,
      }));
      setParts(partsWithDefaults);
      setConstraints(assemblyDef.constraints);
      setSequence(assemblyDef.sequence);
      return () => {
        reset();
      };
    }
  }, [assemblyDef, setParts, setConstraints, setSequence, reset]);

  const handleCloseInstructions = useCallback(() => {
    setShowInstructions(false);
  }, []);

  return (
    <div
      className="absolute inset-0 bg-[var(--bg-surface)] assembly-viewer-container"
      onContextMenu={(e) => e.preventDefault()}
    >
      <Canvas
        shadows
        frameloop="demand"
        dpr={[1, 2]}
        gl={{
          preserveDrawingBuffer: true,
          localClippingEnabled: true,
          powerPreference: 'high-performance',
        }}
        camera={{
          position: [-150, 150, 150],
          fov: 45,
          near: 0.1,
          far: 10000,
        }}
      >
        <color attach="background" args={['#3B3B3B']} />
        <InvalidateOnStoreChange />

        {/* Lighting -- matches existing STLViewer */}
        <ambientLight intensity={0.8} />
        <directionalLight position={[5, 5, 5]} intensity={1.2} castShadow />
        <directionalLight position={[-5, 5, 5]} intensity={0.2} />
        <directionalLight position={[-5, 5, -5]} intensity={0.2} />
        <directionalLight position={[0, 5, 0]} intensity={0.2} />
        <directionalLight position={[-5, -5, -5]} intensity={0.6} />

        {/* Assembly scene with all parts */}
        <AssemblyScene />

        {/* Section cut clipping plane */}
        <AssemblySectionCut />

        {/* Camera controls -- disabled during drag mode to prevent conflicts */}
        <OrbitControls
          ref={orbitControlsRef}
          makeDefault
          enableDamping
          dampingFactor={0.05}
          minDistance={10}
          maxDistance={1000}
          enabled={interactionMode !== 'drag'}
        />

        {/* Ground grid */}
        <Grid
          args={[400, 400]}
          cellSize={10}
          cellColor="#333333"
          sectionColor="#555555"
          fadeDistance={500}
          fadeStrength={1}
          position={[0, 0, 0]}
        />

        {/* Orientation gizmo */}
        <GizmoHelper alignment="bottom-right" margin={[80, 80]}>
          <GizmoViewcube
            color="#444"
            textColor="white"
            strokeColor="#666"
            hoverColor="#e8a23e"
          />
        </GizmoHelper>

        <Environment preset="studio" />
      </Canvas>

      {/* ---- UI Overlays ---- */}

      <AssemblyToolbarEnhanced
        showTree={showTree}
        onToggleTree={() => setShowTree(!showTree)}
        showProperties={showProps}
        onToggleProperties={() => setShowProperties(!showProperties)}
        showStats={showStats}
        onToggleStats={() => setShowStats(!showStats)}
        showBOM={showBOM}
        onToggleBOM={() => setShowBOM(!showBOM)}
        showInstructions={showInstructions}
        onToggleInstructions={() => setShowInstructions(!showInstructions)}
      />

      {showTree && <AssemblyTreePanel />}
      {showProps && <PartPropertiesPanel />}
      {showStats && <AssemblyStatsOverlay />}
      {showBOM && <AssemblyBOMPanel onClose={() => setShowBOM(false)} />}
      <AssemblyTimelinePanel />

      {/* Assembly Instructions overlay (full-screen modal) */}
      {showInstructions && (
        <AssemblyInstructionsPanel onClose={handleCloseInstructions} />
      )}

      {/* Right-click context menu */}
      <AssemblyContextMenu onFocusPart={focusOnPart} />

      {/* Info badge */}
      <div className="absolute bottom-20 left-3 text-[var(--text-muted)] bg-[var(--bg-surface)]/90 px-3 py-2 rounded-lg text-xs border border-[var(--border-subtle)] z-10">
        <span className="text-[var(--text-subtle)]">Assembly</span> &#183;
        Click to select &#183;
        Double-click to focus &#183;
        Right-click for menu &#183;
        <kbd className="px-1 py-0.5 rounded bg-white/[0.07] border border-white/[0.1] text-[10px]" style={{ fontFamily: 'var(--font-mono)' }}>Tab</kbd> cycle &#183;
        <kbd className="px-1 py-0.5 rounded bg-white/[0.07] border border-white/[0.1] text-[10px]" style={{ fontFamily: 'var(--font-mono)' }}>H</kbd> show all
      </div>
    </div>
  );
}
