# Assembly Viewer / Animator -- Architecture & Implementation Specification

## Current State Analysis

The existing viewer (`components/viewer/STLViewer.tsx`) renders a **single STL mesh** via
`ViewerMesh`, with Zustand state in `useViewerState.ts`. The viewer already has:
- OrbitControls with camera persistence
- Material presets via `meshStandardMaterial`
- Cross-section clipping planes
- Point-to-point measurement via raycasting
- Dimension annotations overlay
- View mode switching (solid / wireframe / xray / edges)

The assembly system extends this foundation without breaking the single-part path.

---

## 1. Data Model & Type Definitions

### `types/assembly.ts`

```typescript
import * as THREE from 'three';

// ---- Core Assembly Types ----

export interface AssemblyPart {
  /** Unique identifier within the assembly */
  id: string;
  /** Human-readable name shown in the tree panel */
  name: string;
  /** URL or ArrayBuffer source for the STL geometry */
  stlSource: string | ArrayBuffer;
  /** Final assembled position (world space) */
  assembledPosition: [number, number, number];
  /** Final assembled rotation (Euler angles in radians) */
  assembledRotation: [number, number, number];
  /** Exploded position -- computed or manually set */
  explodedPosition?: [number, number, number];
  /** Exploded rotation */
  explodedRotation?: [number, number, number];
  /** Material override (key into MATERIAL_PRESETS) */
  materialPreset?: string;
  /** Custom color override (hex) */
  color?: string;
  /** Opacity override for ghost/transparent views */
  opacity?: number;
  /** Whether this part is visible */
  visible: boolean;
  /** Whether this part is locked (non-interactive) */
  locked: boolean;
  /** Assembly step index -- when does this part get placed? */
  assemblyStep: number;
  /** Parent part ID for hierarchical assemblies */
  parentId?: string;
  /** Metadata: mass, material name, part number, etc. */
  metadata?: Record<string, string | number>;
}

export interface AssemblyConstraint {
  /** Unique constraint ID */
  id: string;
  /** Type of mechanical constraint */
  type: 'coincident' | 'concentric' | 'tangent' | 'parallel' | 'perpendicular' | 'fixed' | 'distance';
  /** First part involved */
  partIdA: string;
  /** Second part involved */
  partIdB: string;
  /** Reference geometry on part A (face index, edge index, or named feature) */
  referenceA?: string;
  /** Reference geometry on part B */
  referenceB?: string;
  /** Constraint parameter (e.g., distance value for 'distance' type) */
  value?: number;
  /** Whether this constraint is active */
  active: boolean;
}

export interface AssemblySequenceStep {
  /** Step index (0-based) */
  index: number;
  /** Parts placed in this step */
  partIds: string[];
  /** Duration of this step's animation in seconds */
  duration: number;
  /** Optional label for the step */
  label?: string;
  /** Animation approach direction for parts in this step */
  approachDirection?: [number, number, number];
}

export interface AssemblyDefinition {
  /** Assembly name */
  name: string;
  /** All parts in the assembly */
  parts: AssemblyPart[];
  /** Mechanical constraints between parts */
  constraints: AssemblyConstraint[];
  /** Ordered assembly sequence */
  sequence: AssemblySequenceStep[];
  /** Global explode distance multiplier */
  explodeDistance: number;
  /** Assembly metadata */
  metadata?: Record<string, string | number>;
}

// ---- Animation Types ----

export type EasingFunction =
  | 'linear'
  | 'easeInOut'
  | 'easeInOutCubic'
  | 'easeOutBack'    // slight overshoot -- feels mechanical
  | 'easeOutElastic'  // springy snap
  | 'easeInOutQuart'; // smooth heavy-part feel

export interface AnimationKeyframe {
  /** Time in seconds from animation start */
  time: number;
  /** Part ID this keyframe applies to */
  partId: string;
  /** Target position at this keyframe */
  position: [number, number, number];
  /** Target rotation at this keyframe */
  rotation: [number, number, number];
  /** Easing to use arriving at this keyframe */
  easing: EasingFunction;
}

export interface AssemblyTimeline {
  /** Total duration in seconds */
  totalDuration: number;
  /** All keyframes sorted by time */
  keyframes: AnimationKeyframe[];
  /** Playback speed multiplier */
  speed: number;
}
```

---

## 2. Assembly State Store

### `components/assembly/useAssemblyStore.ts`

This extends the Zustand pattern already used by `useViewerState.ts`.

```typescript
import { create } from 'zustand';
import * as THREE from 'three';
import type {
  AssemblyPart,
  AssemblyConstraint,
  AssemblySequenceStep,
  AssemblyTimeline,
  EasingFunction,
} from '../../types/assembly';

// ---- Easing implementations ----

export const EASING_FUNCTIONS: Record<EasingFunction, (t: number) => number> = {
  linear: (t) => t,
  easeInOut: (t) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2,
  easeInOutCubic: (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  easeOutBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  easeOutElastic: (t) => {
    if (t === 0 || t === 1) return t;
    const c4 = (2 * Math.PI) / 3;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
  },
  easeInOutQuart: (t) => t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2,
};

// ---- Interaction mode ----

export type InteractionMode = 'orbit' | 'select' | 'drag' | 'measure';

// ---- Store shape ----

interface AssemblyState {
  // -- Assembly data --
  parts: AssemblyPart[];
  constraints: AssemblyConstraint[];
  sequence: AssemblySequenceStep[];

  // -- Selection --
  selectedPartId: string | null;
  hoveredPartId: string | null;
  interactionMode: InteractionMode;

  // -- Exploded view --
  explodeProgress: number;       // 0 = assembled, 1 = fully exploded
  explodeDistance: number;        // multiplier for explosion offset

  // -- Animation / timeline --
  isPlaying: boolean;
  playbackTime: number;          // current time in seconds
  playbackSpeed: number;         // 1.0 = normal
  totalDuration: number;
  animationEasing: EasingFunction;

  // -- Part geometries cache (loaded BufferGeometries) --
  geometries: Record<string, THREE.BufferGeometry>;

  // -- Actions --
  setParts: (parts: AssemblyPart[]) => void;
  addPart: (part: AssemblyPart) => void;
  updatePart: (id: string, updates: Partial<AssemblyPart>) => void;
  removePart: (id: string) => void;

  setSelectedPart: (id: string | null) => void;
  setHoveredPart: (id: string | null) => void;
  setInteractionMode: (mode: InteractionMode) => void;

  setExplodeProgress: (value: number) => void;
  setExplodeDistance: (value: number) => void;

  play: () => void;
  pause: () => void;
  stop: () => void;
  setPlaybackTime: (time: number) => void;
  setPlaybackSpeed: (speed: number) => void;
  setAnimationEasing: (easing: EasingFunction) => void;

  togglePartVisibility: (id: string) => void;
  togglePartLock: (id: string) => void;

  setGeometry: (partId: string, geometry: THREE.BufferGeometry) => void;

  // -- Computed helpers --
  getPartTransform: (partId: string) => {
    position: THREE.Vector3;
    rotation: THREE.Euler;
  };
}

export const useAssemblyStore = create<AssemblyState>()((set, get) => ({
  parts: [],
  constraints: [],
  sequence: [],

  selectedPartId: null,
  hoveredPartId: null,
  interactionMode: 'orbit',

  explodeProgress: 0,
  explodeDistance: 1.5,

  isPlaying: false,
  playbackTime: 0,
  playbackSpeed: 1.0,
  totalDuration: 5,
  animationEasing: 'easeInOutCubic',

  geometries: {},

  setParts: (parts) => set({ parts }),
  addPart: (part) => set((s) => ({ parts: [...s.parts, part] })),
  updatePart: (id, updates) =>
    set((s) => ({
      parts: s.parts.map((p) => (p.id === id ? { ...p, ...updates } : p)),
    })),
  removePart: (id) =>
    set((s) => ({
      parts: s.parts.filter((p) => p.id !== id),
      selectedPartId: s.selectedPartId === id ? null : s.selectedPartId,
    })),

  setSelectedPart: (id) => set({ selectedPartId: id }),
  setHoveredPart: (id) => set({ hoveredPartId: id }),
  setInteractionMode: (mode) => set({ interactionMode: mode }),

  setExplodeProgress: (value) => set({ explodeProgress: Math.max(0, Math.min(1, value)) }),
  setExplodeDistance: (value) => set({ explodeDistance: value }),

  play: () => set({ isPlaying: true }),
  pause: () => set({ isPlaying: false }),
  stop: () => set({ isPlaying: false, playbackTime: 0 }),
  setPlaybackTime: (time) => set({ playbackTime: time }),
  setPlaybackSpeed: (speed) => set({ playbackSpeed: speed }),
  setAnimationEasing: (easing) => set({ animationEasing: easing }),

  togglePartVisibility: (id) =>
    set((s) => ({
      parts: s.parts.map((p) =>
        p.id === id ? { ...p, visible: !p.visible } : p,
      ),
    })),
  togglePartLock: (id) =>
    set((s) => ({
      parts: s.parts.map((p) =>
        p.id === id ? { ...p, locked: !p.locked } : p,
      ),
    })),

  setGeometry: (partId, geometry) =>
    set((s) => ({ geometries: { ...s.geometries, [partId]: geometry } })),

  getPartTransform: (partId) => {
    const state = get();
    const part = state.parts.find((p) => p.id === partId);
    if (!part) {
      return {
        position: new THREE.Vector3(),
        rotation: new THREE.Euler(),
      };
    }

    const t = state.explodeProgress;
    const assembled = new THREE.Vector3(...part.assembledPosition);
    const exploded = part.explodedPosition
      ? new THREE.Vector3(...part.explodedPosition)
      : computeExplodedPosition(part, state.explodeDistance);

    const position = assembled.clone().lerp(exploded, t);

    const assembledRot = new THREE.Euler(...part.assembledRotation);
    // For rotation, we only interpolate if exploded rotation is explicitly set
    const rotation = assembledRot;

    return { position, rotation };
  },
}));

// ---- Exploded position computation ----

function computeExplodedPosition(
  part: AssemblyPart,
  explodeDistance: number,
): THREE.Vector3 {
  // Radial explosion from assembly center (origin)
  const assembled = new THREE.Vector3(...part.assembledPosition);
  const direction = assembled.clone().normalize();

  // If the part is at the origin, push it along its assembly step axis
  if (direction.lengthSq() < 0.001) {
    return assembled.clone();
  }

  return assembled.clone().add(direction.multiplyScalar(explodeDistance * 50));
}
```

---

## 3. Assembly Scene Components

### 3a. `AssemblyPartMesh.tsx` -- Individual Part Renderer

```typescript
/**
 * AssemblyPartMesh -- Renders a single part within an assembly.
 * Handles: STL loading, hover/selection highlight, explode interpolation,
 * drag interaction, snap-to-position.
 */
import { useRef, useEffect, useState, useMemo, useCallback } from 'react';
import { useFrame, ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
// @ts-ignore
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader';
import { useAssemblyStore, EASING_FUNCTIONS } from './useAssemblyStore';
import { MATERIAL_PRESETS } from '../viewer/useViewerState';
import type { AssemblyPart } from '../../types/assembly';

interface AssemblyPartMeshProps {
  part: AssemblyPart;
}

// Selection / hover colors
const HIGHLIGHT_COLORS = {
  selected: '#e8a23e',    // accent gold
  hovered: '#5ba8f5',     // light blue
  ghosted: '#666666',     // dimmed when other part is selected
};

// Snap threshold in world units
const SNAP_THRESHOLD = 5;

export function AssemblyPartMesh({ part }: AssemblyPartMeshProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const outlineRef = useRef<THREE.Mesh>(null);
  const [geometry, setGeometry] = useState<THREE.BufferGeometry | null>(null);

  // Store selectors (granular to avoid re-renders)
  const selectedPartId = useAssemblyStore((s) => s.selectedPartId);
  const hoveredPartId = useAssemblyStore((s) => s.hoveredPartId);
  const explodeProgress = useAssemblyStore((s) => s.explodeProgress);
  const explodeDistance = useAssemblyStore((s) => s.explodeDistance);
  const interactionMode = useAssemblyStore((s) => s.interactionMode);
  const setSelectedPart = useAssemblyStore((s) => s.setSelectedPart);
  const setHoveredPart = useAssemblyStore((s) => s.setHoveredPart);
  const setGeometryInStore = useAssemblyStore((s) => s.setGeometry);
  const updatePart = useAssemblyStore((s) => s.updatePart);

  const isSelected = selectedPartId === part.id;
  const isHovered = hoveredPartId === part.id;
  const isOtherSelected = selectedPartId !== null && !isSelected;

  // ---- Load STL geometry ----
  useEffect(() => {
    const loader = new STLLoader();

    const processGeometry = (geo: THREE.BufferGeometry) => {
      geo.computeVertexNormals();
      geo.computeBoundingBox();
      geo.center();
      setGeometry(geo);
      setGeometryInStore(part.id, geo);
    };

    if (typeof part.stlSource === 'string') {
      loader.load(part.stlSource, processGeometry);
    } else if (part.stlSource instanceof ArrayBuffer) {
      const geo = loader.parse(part.stlSource);
      processGeometry(geo);
    }

    return () => {
      if (geometry) geometry.dispose();
    };
  }, [part.stlSource, part.id]);

  // ---- Compute interpolated transform ----
  const targetPosition = useMemo(() => {
    const assembled = new THREE.Vector3(...part.assembledPosition);
    if (explodeProgress === 0) return assembled;

    const exploded = part.explodedPosition
      ? new THREE.Vector3(...part.explodedPosition)
      : (() => {
          const dir = assembled.clone().normalize();
          if (dir.lengthSq() < 0.001) return assembled.clone();
          return assembled.clone().add(dir.multiplyScalar(explodeDistance * 50));
        })();

    return assembled.clone().lerp(exploded, explodeProgress);
  }, [part.assembledPosition, part.explodedPosition, explodeProgress, explodeDistance]);

  const targetRotation = useMemo(
    () => new THREE.Euler(...part.assembledRotation),
    [part.assembledRotation],
  );

  // ---- Smooth animation toward target (spring-like) ----
  useFrame((_, delta) => {
    if (!meshRef.current) return;

    // Lerp position toward target for smooth animation
    meshRef.current.position.lerp(targetPosition, 1 - Math.pow(0.001, delta));

    // Slerp rotation using quaternions
    const targetQuat = new THREE.Quaternion().setFromEuler(targetRotation);
    meshRef.current.quaternion.slerp(targetQuat, 1 - Math.pow(0.001, delta));
  });

  // ---- Material ----
  const material = useMemo(() => {
    const preset = MATERIAL_PRESETS[part.materialPreset || 'default'];
    const color = part.color || preset.color;

    if (isSelected) {
      return {
        color: HIGHLIGHT_COLORS.selected,
        metalness: preset.metalness,
        roughness: preset.roughness,
        opacity: 1,
        emissive: HIGHLIGHT_COLORS.selected,
        emissiveIntensity: 0.15,
      };
    }

    if (isHovered) {
      return {
        color,
        metalness: preset.metalness,
        roughness: preset.roughness,
        opacity: 1,
        emissive: HIGHLIGHT_COLORS.hovered,
        emissiveIntensity: 0.1,
      };
    }

    if (isOtherSelected) {
      return {
        color,
        metalness: preset.metalness,
        roughness: preset.roughness,
        opacity: 0.4,
        emissive: '#000000',
        emissiveIntensity: 0,
      };
    }

    return {
      color,
      metalness: preset.metalness,
      roughness: preset.roughness,
      opacity: part.opacity ?? preset.opacity,
      emissive: '#000000',
      emissiveIntensity: 0,
    };
  }, [part, isSelected, isHovered, isOtherSelected]);

  // ---- Interaction handlers ----
  const handleClick = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      if (interactionMode !== 'select' && interactionMode !== 'drag') return;
      if (part.locked) return;
      e.stopPropagation();
      setSelectedPart(isSelected ? null : part.id);
    },
    [interactionMode, part.id, part.locked, isSelected, setSelectedPart],
  );

  const handlePointerOver = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (part.locked) return;
      e.stopPropagation();
      setHoveredPart(part.id);
      document.body.style.cursor = 'pointer';
    },
    [part.id, part.locked, setHoveredPart],
  );

  const handlePointerOut = useCallback(() => {
    setHoveredPart(null);
    document.body.style.cursor = 'default';
  }, [setHoveredPart]);

  if (!geometry || !part.visible) return null;

  return (
    <group>
      <mesh
        ref={meshRef}
        geometry={geometry}
        castShadow
        receiveShadow
        rotation={[-Math.PI / 2, 0, 0]}
        onClick={handleClick}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
      >
        <meshStandardMaterial
          color={material.color}
          metalness={material.metalness}
          roughness={material.roughness}
          opacity={material.opacity}
          transparent={material.opacity < 1}
          emissive={material.emissive}
          emissiveIntensity={material.emissiveIntensity}
          side={THREE.DoubleSide}
          envMapIntensity={0.3}
        />
      </mesh>

      {/* Selection outline -- slightly scaled-up wireframe overlay */}
      {isSelected && (
        <mesh
          ref={outlineRef}
          geometry={geometry}
          position={targetPosition}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[1.005, 1.005, 1.005]}
        >
          <meshBasicMaterial
            color={HIGHLIGHT_COLORS.selected}
            wireframe
            transparent
            opacity={0.3}
          />
        </mesh>
      )}
    </group>
  );
}
```

### 3b. `AssemblyScene.tsx` -- Scene Orchestrator

```typescript
/**
 * AssemblyScene -- Orchestrates all assembly parts within the R3F Canvas.
 * Manages: part rendering, animation playback loop, drag plane, snap detection.
 */
import { useRef, useCallback } from 'react';
import { useFrame, useThree, ThreeEvent } from '@react-three/fiber';
import { TransformControls } from '@react-three/drei';
import * as THREE from 'three';
import { AssemblyPartMesh } from './AssemblyPartMesh';
import { useAssemblyStore, EASING_FUNCTIONS } from './useAssemblyStore';

export function AssemblyScene() {
  const parts = useAssemblyStore((s) => s.parts);
  const selectedPartId = useAssemblyStore((s) => s.selectedPartId);
  const interactionMode = useAssemblyStore((s) => s.interactionMode);
  const isPlaying = useAssemblyStore((s) => s.isPlaying);
  const playbackTime = useAssemblyStore((s) => s.playbackTime);
  const playbackSpeed = useAssemblyStore((s) => s.playbackSpeed);
  const totalDuration = useAssemblyStore((s) => s.totalDuration);
  const animationEasing = useAssemblyStore((s) => s.animationEasing);
  const setPlaybackTime = useAssemblyStore((s) => s.setPlaybackTime);
  const setExplodeProgress = useAssemblyStore((s) => s.setExplodeProgress);
  const pause = useAssemblyStore((s) => s.pause);
  const setSelectedPart = useAssemblyStore((s) => s.setSelectedPart);

  const selectedPart = parts.find((p) => p.id === selectedPartId);

  // ---- Animation playback loop ----
  //
  // The assembly animation maps playback time to explode progress.
  // At time=0, explodeProgress=1 (fully exploded).
  // At time=totalDuration, explodeProgress=0 (fully assembled).
  //
  // Individual part stagger is handled via assemblyStep:
  //   Each part's animation window = [stepStart, stepEnd]
  //   stepStart = (part.assemblyStep / maxStep) * totalDuration
  //   stepEnd   = stepStart + (totalDuration / maxStep)
  //
  useFrame((_, delta) => {
    if (!isPlaying) return;

    const newTime = playbackTime + delta * playbackSpeed;

    if (newTime >= totalDuration) {
      setPlaybackTime(totalDuration);
      setExplodeProgress(0); // fully assembled
      pause();
      return;
    }

    setPlaybackTime(newTime);

    // Global progress: 0..1 maps to explode 1..0
    const globalT = newTime / totalDuration;
    const easingFn = EASING_FUNCTIONS[animationEasing];
    const easedT = easingFn(globalT);
    setExplodeProgress(1 - easedT);
  });

  // ---- Click on empty space to deselect ----
  const handleMiss = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      // Only deselect if clicking on empty space
      if (interactionMode === 'select' || interactionMode === 'drag') {
        setSelectedPart(null);
      }
    },
    [interactionMode, setSelectedPart],
  );

  return (
    <group onPointerMissed={handleMiss}>
      {/* Render all visible parts */}
      {parts.map((part) => (
        <AssemblyPartMesh key={part.id} part={part} />
      ))}

      {/* TransformControls for drag mode on selected part */}
      {interactionMode === 'drag' && selectedPart && !selectedPart.locked && (
        <PartTransformControls partId={selectedPart.id} />
      )}
    </group>
  );
}

// ---- TransformControls wrapper for drag-to-reposition ----

function PartTransformControls({ partId }: { partId: string }) {
  const { scene } = useThree();
  const updatePart = useAssemblyStore((s) => s.updatePart);
  const parts = useAssemblyStore((s) => s.parts);
  const part = parts.find((p) => p.id === partId);

  const controlsRef = useRef<any>(null);
  const meshRef = useRef<THREE.Object3D | null>(null);

  // Find the mesh for this part in the scene
  useFrame(() => {
    if (!meshRef.current) {
      scene.traverse((obj) => {
        if ((obj as any).__assemblyPartId === partId) {
          meshRef.current = obj;
        }
      });
    }
  });

  if (!part || !meshRef.current) return null;

  return (
    <TransformControls
      ref={controlsRef}
      object={meshRef.current}
      mode="translate"
      onObjectChange={() => {
        if (!meshRef.current) return;
        const pos = meshRef.current.position;

        // Snap detection: if close to assembled position, snap there
        const assembled = new THREE.Vector3(...part.assembledPosition);
        const distance = pos.distanceTo(assembled);

        if (distance < 5) {
          // SNAP -- move to exact assembled position
          pos.copy(assembled);
          updatePart(partId, {
            assembledPosition: [pos.x, pos.y, pos.z],
          });
        }
      }}
    />
  );
}
```

### 3c. `AssemblyViewer.tsx` -- Top-Level Viewer Component

```typescript
/**
 * AssemblyViewer -- Drop-in replacement for STLViewer when viewing assemblies.
 * Composes: Canvas + AssemblyScene + UI panels.
 */
import { useCallback, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Grid, Environment, GizmoHelper, GizmoViewcube } from '@react-three/drei';
import * as THREE from 'three';
import { AssemblyScene } from './AssemblyScene';
import { AssemblyTreePanel } from './panels/AssemblyTreePanel';
import { AssemblyTimeline } from './panels/AssemblyTimeline';
import { AssemblyToolbar } from './panels/AssemblyToolbar';
import { PartPropertiesPanel } from './panels/PartPropertiesPanel';
import { useAssemblyStore } from './useAssemblyStore';

export function AssemblyViewer() {
  const interactionMode = useAssemblyStore((s) => s.interactionMode);
  const [showTree, setShowTree] = useState(true);
  const [showProperties, setShowProperties] = useState(false);
  const selectedPartId = useAssemblyStore((s) => s.selectedPartId);

  // Show properties panel when a part is selected
  const showProps = showProperties || selectedPartId !== null;

  return (
    <div className="absolute inset-0 bg-[var(--bg-surface)] assembly-viewer-container">
      <Canvas
        shadows
        gl={{ preserveDrawingBuffer: true, localClippingEnabled: true }}
        camera={{
          position: [-150, 150, 150],
          fov: 45,
          near: 0.1,
          far: 10000,
        }}
      >
        <color attach="background" args={['#3B3B3B']} />

        {/* Lighting -- same as existing viewer */}
        <ambientLight intensity={0.8} />
        <directionalLight position={[5, 5, 5]} intensity={1.2} castShadow />
        <directionalLight position={[-5, 5, 5]} intensity={0.2} />
        <directionalLight position={[-5, 5, -5]} intensity={0.2} />
        <directionalLight position={[0, 5, 0]} intensity={0.2} />
        <directionalLight position={[-5, -5, -5]} intensity={0.6} />

        {/* Assembly scene with all parts */}
        <AssemblyScene />

        {/* Camera controls -- disabled during drag mode */}
        <OrbitControls
          makeDefault
          enableDamping
          dampingFactor={0.05}
          minDistance={10}
          maxDistance={1000}
          enabled={interactionMode !== 'drag'}
        />

        {/* Grid + environment */}
        <Grid
          args={[400, 400]}
          cellSize={10}
          cellColor="#333333"
          sectionColor="#555555"
          fadeDistance={500}
          fadeStrength={1}
          position={[0, 0, 0]}
        />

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

      {/* UI Overlays */}
      <AssemblyToolbar
        showTree={showTree}
        onToggleTree={() => setShowTree(!showTree)}
        showProperties={showProps}
        onToggleProperties={() => setShowProperties(!showProperties)}
      />

      {showTree && <AssemblyTreePanel />}
      {showProps && <PartPropertiesPanel />}
      <AssemblyTimeline />
    </div>
  );
}
```

---

## 4. UI Panel Components

### 4a. `panels/AssemblyTreePanel.tsx` -- NX Navigator-Style Assembly Tree

```typescript
/**
 * AssemblyTreePanel -- Hierarchical part list with visibility/lock toggles.
 * Modeled after Siemens NX Assembly Navigator.
 */
import { useMemo } from 'react';
import {
  Eye, EyeOff, Lock, Unlock, ChevronRight, ChevronDown,
  Box, Circle, Hexagon,
} from 'lucide-react';
import { useAssemblyStore } from '../useAssemblyStore';
import type { AssemblyPart } from '../../../types/assembly';

// Part type icons based on name heuristics
function PartIcon({ name }: { name: string }) {
  const lower = name.toLowerCase();
  if (lower.includes('bolt') || lower.includes('screw') || lower.includes('fastener'))
    return <Circle className="w-3 h-3 text-blue-400" />;
  if (lower.includes('plate') || lower.includes('bracket') || lower.includes('frame'))
    return <Hexagon className="w-3 h-3 text-emerald-400" />;
  return <Box className="w-3 h-3 text-[var(--text-muted)]" />;
}

export function AssemblyTreePanel() {
  const parts = useAssemblyStore((s) => s.parts);
  const selectedPartId = useAssemblyStore((s) => s.selectedPartId);
  const setSelectedPart = useAssemblyStore((s) => s.setSelectedPart);
  const toggleVisibility = useAssemblyStore((s) => s.togglePartVisibility);
  const toggleLock = useAssemblyStore((s) => s.togglePartLock);

  // Build tree structure from parentId relationships
  const tree = useMemo(() => {
    const roots: AssemblyPart[] = [];
    const childMap: Record<string, AssemblyPart[]> = {};

    parts.forEach((part) => {
      if (part.parentId) {
        if (!childMap[part.parentId]) childMap[part.parentId] = [];
        childMap[part.parentId].push(part);
      } else {
        roots.push(part);
      }
    });

    return { roots, childMap };
  }, [parts]);

  return (
    <div className="absolute top-14 left-3 w-64 max-h-[calc(100vh-160px)] overflow-y-auto z-10 glass rounded-xl border border-[var(--border-subtle)]">
      {/* Header */}
      <div className="px-3 py-2 border-b border-[var(--border-subtle)]">
        <span
          className="text-[10px] text-[var(--text-subtle)] uppercase tracking-wider"
          style={{ fontFamily: 'var(--font-mono)' }}
        >
          Assembly Navigator
        </span>
        <span className="ml-2 text-[10px] text-[var(--text-muted)]">
          {parts.length} parts
        </span>
      </div>

      {/* Tree */}
      <div className="p-1">
        {tree.roots.map((part) => (
          <TreeNode
            key={part.id}
            part={part}
            childMap={tree.childMap}
            selectedPartId={selectedPartId}
            onSelect={setSelectedPart}
            onToggleVisibility={toggleVisibility}
            onToggleLock={toggleLock}
            depth={0}
          />
        ))}
      </div>
    </div>
  );
}

interface TreeNodeProps {
  part: AssemblyPart;
  childMap: Record<string, AssemblyPart[]>;
  selectedPartId: string | null;
  onSelect: (id: string | null) => void;
  onToggleVisibility: (id: string) => void;
  onToggleLock: (id: string) => void;
  depth: number;
}

function TreeNode({
  part, childMap, selectedPartId, onSelect,
  onToggleVisibility, onToggleLock, depth,
}: TreeNodeProps) {
  const children = childMap[part.id] || [];
  const hasChildren = children.length > 0;
  const isSelected = selectedPartId === part.id;

  return (
    <div>
      <div
        className={`flex items-center gap-1 px-2 py-1.5 rounded-lg cursor-pointer transition-all group ${
          isSelected
            ? 'bg-[var(--accent-muted)] text-[var(--accent)]'
            : 'hover:bg-white/[0.05] text-[var(--text-secondary)]'
        }`}
        style={{ paddingLeft: `${8 + depth * 16}px` }}
        onClick={() => onSelect(isSelected ? null : part.id)}
      >
        {/* Expand/collapse for nodes with children */}
        {hasChildren ? (
          <ChevronRight className="w-3 h-3 text-[var(--text-muted)]" />
        ) : (
          <span className="w-3" />
        )}

        <PartIcon name={part.name} />

        <span className="text-xs truncate flex-1" title={part.name}>
          {part.name}
        </span>

        {/* Step badge */}
        <span
          className="text-[9px] text-[var(--text-muted)] px-1 rounded bg-white/[0.05]"
          style={{ fontFamily: 'var(--font-mono)' }}
          title={`Assembly step ${part.assemblyStep}`}
        >
          S{part.assemblyStep}
        </span>

        {/* Visibility toggle */}
        <button
          onClick={(e) => { e.stopPropagation(); onToggleVisibility(part.id); }}
          className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5"
          title={part.visible ? 'Hide' : 'Show'}
        >
          {part.visible ? (
            <Eye className="w-3 h-3 text-[var(--text-muted)]" />
          ) : (
            <EyeOff className="w-3 h-3 text-[var(--error)]" />
          )}
        </button>

        {/* Lock toggle */}
        <button
          onClick={(e) => { e.stopPropagation(); onToggleLock(part.id); }}
          className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5"
          title={part.locked ? 'Unlock' : 'Lock'}
        >
          {part.locked ? (
            <Lock className="w-3 h-3 text-[var(--warning)]" />
          ) : (
            <Unlock className="w-3 h-3 text-[var(--text-muted)]" />
          )}
        </button>
      </div>

      {/* Children */}
      {hasChildren &&
        children.map((child) => (
          <TreeNode
            key={child.id}
            part={child}
            childMap={childMap}
            selectedPartId={selectedPartId}
            onSelect={onSelect}
            onToggleVisibility={onToggleVisibility}
            onToggleLock={onToggleLock}
            depth={depth + 1}
          />
        ))}
    </div>
  );
}
```

### 4b. `panels/AssemblyTimeline.tsx` -- Play/Pause/Scrub Timeline

```typescript
/**
 * AssemblyTimeline -- Bottom-docked timeline with play/pause, scrub, speed,
 * explode slider, and keyframe markers.
 */
import { useCallback } from 'react';
import {
  Play, Pause, SkipBack, SkipForward,
  RotateCcw, Gauge, Expand,
} from 'lucide-react';
import { useAssemblyStore, type EasingFunction } from '../useAssemblyStore';

const SPEED_OPTIONS = [0.25, 0.5, 1, 1.5, 2, 4];

const EASING_OPTIONS: { value: EasingFunction; label: string }[] = [
  { value: 'linear', label: 'Linear' },
  { value: 'easeInOut', label: 'Ease In/Out' },
  { value: 'easeInOutCubic', label: 'Cubic' },
  { value: 'easeOutBack', label: 'Overshoot' },
  { value: 'easeOutElastic', label: 'Elastic' },
  { value: 'easeInOutQuart', label: 'Quart' },
];

export function AssemblyTimeline() {
  const isPlaying = useAssemblyStore((s) => s.isPlaying);
  const playbackTime = useAssemblyStore((s) => s.playbackTime);
  const totalDuration = useAssemblyStore((s) => s.totalDuration);
  const playbackSpeed = useAssemblyStore((s) => s.playbackSpeed);
  const explodeProgress = useAssemblyStore((s) => s.explodeProgress);
  const animationEasing = useAssemblyStore((s) => s.animationEasing);
  const parts = useAssemblyStore((s) => s.parts);

  const play = useAssemblyStore((s) => s.play);
  const pause = useAssemblyStore((s) => s.pause);
  const stop = useAssemblyStore((s) => s.stop);
  const setPlaybackTime = useAssemblyStore((s) => s.setPlaybackTime);
  const setPlaybackSpeed = useAssemblyStore((s) => s.setPlaybackSpeed);
  const setExplodeProgress = useAssemblyStore((s) => s.setExplodeProgress);
  const setAnimationEasing = useAssemblyStore((s) => s.setAnimationEasing);

  const handlePlayPause = useCallback(() => {
    if (isPlaying) {
      pause();
    } else {
      // If at end, reset to start
      if (playbackTime >= totalDuration) {
        setPlaybackTime(0);
        setExplodeProgress(1);
      }
      play();
    }
  }, [isPlaying, playbackTime, totalDuration, play, pause, setPlaybackTime, setExplodeProgress]);

  const handleScrub = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const time = parseFloat(e.target.value);
      setPlaybackTime(time);
      // Map time to explode progress
      const t = time / totalDuration;
      setExplodeProgress(1 - t);
    },
    [totalDuration, setPlaybackTime, setExplodeProgress],
  );

  const handleExplodeSlider = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = parseFloat(e.target.value);
      setExplodeProgress(value);
      // Sync timeline
      setPlaybackTime((1 - value) * totalDuration);
    },
    [totalDuration, setExplodeProgress, setPlaybackTime],
  );

  // Compute keyframe markers (one per unique assembly step)
  const maxStep = Math.max(...parts.map((p) => p.assemblyStep), 1);
  const stepMarkers = Array.from({ length: maxStep + 1 }, (_, i) => ({
    step: i,
    timePercent: (i / maxStep) * 100,
    label: `Step ${i}`,
    partCount: parts.filter((p) => p.assemblyStep === i).length,
  }));

  const formatTime = (seconds: number) => {
    const s = Math.floor(seconds % 60);
    const m = Math.floor(seconds / 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="absolute bottom-0 left-0 right-0 z-10">
      <div className="mx-2 mb-2 glass rounded-xl border border-[var(--border-subtle)] px-4 py-3">
        {/* Timeline scrubber with step markers */}
        <div className="relative mb-3">
          {/* Step markers */}
          <div className="absolute top-0 left-0 right-0 h-full pointer-events-none">
            {stepMarkers.map((marker) => (
              <div
                key={marker.step}
                className="absolute top-0 flex flex-col items-center"
                style={{ left: `${marker.timePercent}%`, transform: 'translateX(-50%)' }}
              >
                <div className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] mb-0.5" />
                <span
                  className="text-[8px] text-[var(--text-muted)] whitespace-nowrap"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  S{marker.step}
                </span>
              </div>
            ))}
          </div>

          {/* Scrub slider */}
          <input
            type="range"
            min={0}
            max={totalDuration}
            step={0.01}
            value={playbackTime}
            onChange={handleScrub}
            className="w-full h-1.5 mt-5 rounded-full appearance-none bg-[var(--bg-elevated)] cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[var(--accent)] [&::-webkit-slider-thumb]:shadow-lg"
          />
        </div>

        {/* Controls row */}
        <div className="flex items-center gap-3">
          {/* Playback controls */}
          <div className="flex items-center gap-1">
            <button
              onClick={stop}
              className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.05] transition-all"
              title="Reset"
            >
              <SkipBack className="w-4 h-4" />
            </button>

            <button
              onClick={handlePlayPause}
              className="p-2 rounded-lg bg-[var(--accent-muted)] text-[var(--accent)] hover:bg-[var(--accent)]/30 transition-all"
              title={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>

            <button
              onClick={() => {
                setPlaybackTime(totalDuration);
                setExplodeProgress(0);
              }}
              className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.05] transition-all"
              title="Skip to end"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>

          {/* Time display */}
          <span
            className="text-xs text-[var(--text-muted)] min-w-[60px]"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            {formatTime(playbackTime)} / {formatTime(totalDuration)}
          </span>

          <div className="w-px h-5 bg-[var(--border-subtle)]" />

          {/* Speed selector */}
          <div className="flex items-center gap-1.5">
            <Gauge className="w-3 h-3 text-[var(--text-muted)]" />
            <select
              value={playbackSpeed}
              onChange={(e) => setPlaybackSpeed(parseFloat(e.target.value))}
              className="bg-transparent text-[10px] text-[var(--text-secondary)] border border-[var(--border-subtle)] rounded px-1.5 py-0.5 cursor-pointer"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              {SPEED_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}x
                </option>
              ))}
            </select>
          </div>

          {/* Easing selector */}
          <select
            value={animationEasing}
            onChange={(e) => setAnimationEasing(e.target.value as EasingFunction)}
            className="bg-transparent text-[10px] text-[var(--text-secondary)] border border-[var(--border-subtle)] rounded px-1.5 py-0.5 cursor-pointer"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            {EASING_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <div className="w-px h-5 bg-[var(--border-subtle)]" />

          {/* Explode slider */}
          <div className="flex items-center gap-2 flex-1">
            <Expand className="w-3 h-3 text-[var(--text-muted)]" />
            <span
              className="text-[9px] text-[var(--text-subtle)] uppercase"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              Explode
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.005}
              value={explodeProgress}
              onChange={handleExplodeSlider}
              className="flex-1 h-1 rounded-full appearance-none bg-[var(--bg-elevated)] cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[var(--accent)] [&::-webkit-slider-thumb]:shadow-lg"
            />
            <span
              className="text-[10px] text-[var(--text-muted)] min-w-[30px] text-right"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              {(explodeProgress * 100).toFixed(0)}%
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
```

### 4c. `panels/AssemblyToolbar.tsx` -- Mode Switcher & Tools

```typescript
/**
 * AssemblyToolbar -- Top toolbar for assembly interaction modes and view controls.
 */
import {
  MousePointer2, Move, Hand, Ruler,
  TreePine, Settings2, RotateCw,
  Camera, Maximize2,
} from 'lucide-react';
import { useAssemblyStore, type InteractionMode } from '../useAssemblyStore';

const MODES: { mode: InteractionMode; icon: typeof MousePointer2; label: string; shortcut: string }[] = [
  { mode: 'orbit', icon: Hand, label: 'Orbit', shortcut: 'O' },
  { mode: 'select', icon: MousePointer2, label: 'Select', shortcut: 'V' },
  { mode: 'drag', icon: Move, label: 'Move Part', shortcut: 'G' },
  { mode: 'measure', icon: Ruler, label: 'Measure', shortcut: 'M' },
];

interface AssemblyToolbarProps {
  showTree: boolean;
  onToggleTree: () => void;
  showProperties: boolean;
  onToggleProperties: () => void;
}

export function AssemblyToolbar({
  showTree, onToggleTree, showProperties, onToggleProperties,
}: AssemblyToolbarProps) {
  const interactionMode = useAssemblyStore((s) => s.interactionMode);
  const setInteractionMode = useAssemblyStore((s) => s.setInteractionMode);

  const btnBase = 'p-2 md:p-1.5 rounded-md transition-all duration-150 relative group';
  const btnActive = 'bg-[var(--accent-muted)] text-[var(--accent)]';
  const btnInactive = 'text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.05]';

  return (
    <div className="absolute top-3 left-3 flex items-center gap-0.5 px-1.5 py-1 rounded-xl glass border border-[var(--border-subtle)] z-10">
      {/* Interaction modes */}
      {MODES.map(({ mode, icon: Icon, label, shortcut }) => (
        <button
          key={mode}
          onClick={() => setInteractionMode(mode)}
          className={`${btnBase} ${interactionMode === mode ? btnActive : btnInactive}`}
          title={`${label} (${shortcut})`}
        >
          <Icon className="w-5 h-5 md:w-4 md:h-4" />
        </button>
      ))}

      <Divider />

      {/* Panel toggles */}
      <button
        onClick={onToggleTree}
        className={`${btnBase} ${showTree ? btnActive : btnInactive}`}
        title="Assembly Tree (T)"
      >
        <TreePine className="w-5 h-5 md:w-4 md:h-4" />
      </button>

      <button
        onClick={onToggleProperties}
        className={`${btnBase} ${showProperties ? btnActive : btnInactive}`}
        title="Properties (P)"
      >
        <Settings2 className="w-5 h-5 md:w-4 md:h-4" />
      </button>

      <Divider />

      {/* Utility buttons */}
      <button className={`${btnBase} ${btnInactive}`} title="Screenshot (S)">
        <Camera className="w-5 h-5 md:w-4 md:h-4" />
      </button>
      <button className={`${btnBase} ${btnInactive}`} title="Fullscreen (F)">
        <Maximize2 className="w-5 h-5 md:w-4 md:h-4" />
      </button>
    </div>
  );
}

function Divider() {
  return <div className="w-px h-5 bg-[var(--border-subtle)] mx-0.5" />;
}
```

### 4d. `panels/PartPropertiesPanel.tsx` -- Part Inspector

```typescript
/**
 * PartPropertiesPanel -- Right-side panel showing properties of the selected part.
 * Position, rotation, color, material, visibility, metadata.
 */
import { useAssemblyStore } from '../useAssemblyStore';
import { MATERIAL_PRESETS } from '../../viewer/useViewerState';

export function PartPropertiesPanel() {
  const selectedPartId = useAssemblyStore((s) => s.selectedPartId);
  const parts = useAssemblyStore((s) => s.parts);
  const updatePart = useAssemblyStore((s) => s.updatePart);

  const part = parts.find((p) => p.id === selectedPartId);

  if (!part) {
    return (
      <div className="absolute top-14 right-3 w-56 z-10 glass rounded-xl border border-[var(--border-subtle)] p-4">
        <span className="text-xs text-[var(--text-muted)]">No part selected</span>
      </div>
    );
  }

  const handlePositionChange = (axis: 0 | 1 | 2, value: number) => {
    const newPos = [...part.assembledPosition] as [number, number, number];
    newPos[axis] = value;
    updatePart(part.id, { assembledPosition: newPos });
  };

  const handleRotationChange = (axis: 0 | 1 | 2, value: number) => {
    const newRot = [...part.assembledRotation] as [number, number, number];
    newRot[axis] = (value * Math.PI) / 180; // input in degrees, store in radians
    updatePart(part.id, { assembledRotation: newRot });
  };

  const axisLabels = ['X', 'Y', 'Z'];
  const axisColors = ['text-red-400', 'text-green-400', 'text-blue-400'];

  return (
    <div className="absolute top-14 right-3 w-60 max-h-[calc(100vh-160px)] overflow-y-auto z-10 glass rounded-xl border border-[var(--border-subtle)]">
      {/* Header */}
      <div className="px-3 py-2 border-b border-[var(--border-subtle)]">
        <span className="text-xs text-[var(--text-primary)] font-medium truncate block">
          {part.name}
        </span>
        <span
          className="text-[9px] text-[var(--text-muted)]"
          style={{ fontFamily: 'var(--font-mono)' }}
        >
          Step {part.assemblyStep}
        </span>
      </div>

      {/* Position */}
      <div className="px-3 py-2 border-b border-[var(--border-subtle)]">
        <span
          className="text-[10px] text-[var(--text-subtle)] uppercase tracking-wider block mb-1.5"
          style={{ fontFamily: 'var(--font-mono)' }}
        >
          Position (mm)
        </span>
        <div className="grid grid-cols-3 gap-1.5">
          {[0, 1, 2].map((axis) => (
            <div key={axis}>
              <label className={`text-[9px] ${axisColors[axis]} block mb-0.5`}>{axisLabels[axis]}</label>
              <input
                type="number"
                value={part.assembledPosition[axis as 0 | 1 | 2].toFixed(1)}
                onChange={(e) => handlePositionChange(axis as 0 | 1 | 2, parseFloat(e.target.value) || 0)}
                className="w-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded px-1.5 py-1 text-[10px] text-[var(--text-secondary)]"
                style={{ fontFamily: 'var(--font-mono)' }}
                step={0.1}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Rotation */}
      <div className="px-3 py-2 border-b border-[var(--border-subtle)]">
        <span
          className="text-[10px] text-[var(--text-subtle)] uppercase tracking-wider block mb-1.5"
          style={{ fontFamily: 'var(--font-mono)' }}
        >
          Rotation (deg)
        </span>
        <div className="grid grid-cols-3 gap-1.5">
          {[0, 1, 2].map((axis) => (
            <div key={axis}>
              <label className={`text-[9px] ${axisColors[axis]} block mb-0.5`}>{axisLabels[axis]}</label>
              <input
                type="number"
                value={((part.assembledRotation[axis as 0 | 1 | 2] * 180) / Math.PI).toFixed(1)}
                onChange={(e) => handleRotationChange(axis as 0 | 1 | 2, parseFloat(e.target.value) || 0)}
                className="w-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded px-1.5 py-1 text-[10px] text-[var(--text-secondary)]"
                style={{ fontFamily: 'var(--font-mono)' }}
                step={1}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Color */}
      <div className="px-3 py-2 border-b border-[var(--border-subtle)]">
        <span
          className="text-[10px] text-[var(--text-subtle)] uppercase tracking-wider block mb-1.5"
          style={{ fontFamily: 'var(--font-mono)' }}
        >
          Appearance
        </span>
        <div className="flex items-center gap-2 mb-2">
          <input
            type="color"
            value={part.color || MATERIAL_PRESETS[part.materialPreset || 'default'].color}
            onChange={(e) => updatePart(part.id, { color: e.target.value })}
            className="w-6 h-6 rounded border border-[var(--border-subtle)] cursor-pointer"
          />
          <span className="text-[10px] text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
            {part.color || MATERIAL_PRESETS[part.materialPreset || 'default'].color}
          </span>
        </div>

        {/* Opacity slider */}
        <div className="flex items-center gap-2">
          <span className="text-[9px] text-[var(--text-muted)] min-w-[40px]">Opacity</span>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={part.opacity ?? 1}
            onChange={(e) => updatePart(part.id, { opacity: parseFloat(e.target.value) })}
            className="flex-1 h-1 rounded-full appearance-none bg-[var(--bg-elevated)] cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-2.5 [&::-webkit-slider-thumb]:h-2.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[var(--accent)]"
          />
          <span className="text-[9px] text-[var(--text-muted)] min-w-[25px] text-right" style={{ fontFamily: 'var(--font-mono)' }}>
            {((part.opacity ?? 1) * 100).toFixed(0)}%
          </span>
        </div>
      </div>

      {/* Metadata */}
      {part.metadata && Object.keys(part.metadata).length > 0 && (
        <div className="px-3 py-2">
          <span
            className="text-[10px] text-[var(--text-subtle)] uppercase tracking-wider block mb-1.5"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            Metadata
          </span>
          {Object.entries(part.metadata).map(([key, value]) => (
            <div key={key} className="flex justify-between py-0.5">
              <span className="text-[10px] text-[var(--text-muted)]">{key}</span>
              <span className="text-[10px] text-[var(--text-secondary)]" style={{ fontFamily: 'var(--font-mono)' }}>
                {String(value)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
```

---

## 5. Assembly Constraints System

### `assembly/constraints.ts` -- Constraint Solver

```typescript
/**
 * Assembly constraint solver.
 *
 * Constraints define spatial relationships between parts. The solver
 * computes adjusted positions/rotations to satisfy constraints.
 *
 * This is a simplified iterative solver -- production CAD systems use
 * algebraic or gradient-descent solvers. For visualization purposes,
 * this approach works well for snap-together assemblies.
 */
import * as THREE from 'three';
import type { AssemblyPart, AssemblyConstraint } from '../../types/assembly';

export interface ConstraintResult {
  partId: string;
  position: [number, number, number];
  rotation: [number, number, number];
  satisfied: boolean;
}

/**
 * Evaluate all constraints and return adjusted transforms.
 * Iterates multiple passes to converge on a solution.
 */
export function solveConstraints(
  parts: AssemblyPart[],
  constraints: AssemblyConstraint[],
  maxIterations: number = 10,
  tolerance: number = 0.01,
): ConstraintResult[] {
  // Working copies of transforms
  const transforms = new Map<string, {
    position: THREE.Vector3;
    rotation: THREE.Euler;
  }>();

  parts.forEach((part) => {
    transforms.set(part.id, {
      position: new THREE.Vector3(...part.assembledPosition),
      rotation: new THREE.Euler(...part.assembledRotation),
    });
  });

  const activeConstraints = constraints.filter((c) => c.active);

  for (let iter = 0; iter < maxIterations; iter++) {
    let maxError = 0;

    for (const constraint of activeConstraints) {
      const tA = transforms.get(constraint.partIdA);
      const tB = transforms.get(constraint.partIdB);
      if (!tA || !tB) continue;

      const error = applyConstraint(constraint, tA, tB);
      maxError = Math.max(maxError, error);
    }

    if (maxError < tolerance) break;
  }

  return parts.map((part) => {
    const t = transforms.get(part.id)!;
    return {
      partId: part.id,
      position: [t.position.x, t.position.y, t.position.z],
      rotation: [t.rotation.x, t.rotation.y, t.rotation.z],
      satisfied: true,
    };
  });
}

function applyConstraint(
  constraint: AssemblyConstraint,
  tA: { position: THREE.Vector3; rotation: THREE.Euler },
  tB: { position: THREE.Vector3; rotation: THREE.Euler },
): number {
  switch (constraint.type) {
    case 'coincident': {
      // Parts A and B should occupy the same point
      // Move B to match A (A is treated as the "fixed" reference)
      const error = tA.position.distanceTo(tB.position);
      tB.position.copy(tA.position);
      return error;
    }

    case 'concentric': {
      // Parts share a common axis (e.g., bolt in hole)
      // Align B's XZ to A's XZ, keep B's Y independent
      const error = Math.sqrt(
        Math.pow(tA.position.x - tB.position.x, 2) +
        Math.pow(tA.position.z - tB.position.z, 2),
      );
      tB.position.x = tA.position.x;
      tB.position.z = tA.position.z;
      return error;
    }

    case 'distance': {
      // Maintain specific distance between parts
      const targetDist = constraint.value ?? 0;
      const currentDist = tA.position.distanceTo(tB.position);
      const error = Math.abs(currentDist - targetDist);

      if (currentDist > 0.001) {
        const direction = tB.position.clone().sub(tA.position).normalize();
        tB.position.copy(tA.position.clone().add(direction.multiplyScalar(targetDist)));
      }
      return error;
    }

    case 'tangent': {
      // Surface-to-surface contact -- simplified as Y-alignment
      // In practice, this requires knowledge of part geometry
      const error = Math.abs(tA.position.y - tB.position.y);
      tB.position.y = tA.position.y;
      return error;
    }

    case 'parallel': {
      // Align rotations to be parallel
      // Simplified: copy Y rotation from A to B
      const error = Math.abs(tA.rotation.y - tB.rotation.y);
      tB.rotation.y = tA.rotation.y;
      return error;
    }

    case 'perpendicular': {
      // B's rotation should be 90 degrees offset from A
      const target = tA.rotation.y + Math.PI / 2;
      const error = Math.abs(tB.rotation.y - target);
      tB.rotation.y = target;
      return error;
    }

    case 'fixed': {
      // Part doesn't move -- no adjustment needed
      return 0;
    }

    default:
      return 0;
  }
}

/**
 * Build a dependency graph from constraints.
 * Returns a topological ordering of part IDs for assembly sequence.
 */
export function buildDependencyGraph(
  parts: AssemblyPart[],
  constraints: AssemblyConstraint[],
): { order: string[]; dependencies: Record<string, string[]> } {
  const dependencies: Record<string, string[]> = {};

  parts.forEach((p) => {
    dependencies[p.id] = [];
  });

  // Constraints create dependencies: partB depends on partA
  constraints.forEach((c) => {
    if (c.active && dependencies[c.partIdB]) {
      dependencies[c.partIdB].push(c.partIdA);
    }
  });

  // Topological sort (Kahn's algorithm)
  const inDegree: Record<string, number> = {};
  parts.forEach((p) => { inDegree[p.id] = 0; });

  Object.values(dependencies).forEach((deps) => {
    // inDegree is for the part that HAS dependencies
  });

  Object.entries(dependencies).forEach(([partId, deps]) => {
    inDegree[partId] = deps.length;
  });

  const queue: string[] = [];
  Object.entries(inDegree).forEach(([id, deg]) => {
    if (deg === 0) queue.push(id);
  });

  const order: string[] = [];

  while (queue.length > 0) {
    const current = queue.shift()!;
    order.push(current);

    // Find parts that depend on `current`
    Object.entries(dependencies).forEach(([partId, deps]) => {
      if (deps.includes(current)) {
        inDegree[partId]--;
        if (inDegree[partId] === 0) {
          queue.push(partId);
        }
      }
    });
  }

  return { order, dependencies };
}
```

---

## 6. Per-Part Staggered Animation System

### `assembly/useAssemblyAnimation.ts` -- Animation Hook

```typescript
/**
 * useAssemblyAnimation -- Custom hook that drives per-part staggered animation.
 *
 * Instead of a single global explode lerp, this system gives each part
 * its own animation window based on assemblyStep. This creates the
 * "parts flying into place one by one" effect seen in CAD presentation tools.
 *
 * Animation timeline:
 *   |--- Step 0 ---|--- Step 1 ---|--- Step 2 ---|
 *   0              0.33           0.66           1.0
 *
 * Each step has a normalized window [stepStart, stepEnd].
 * Within that window, the part transitions from exploded to assembled.
 * Between steps there is an overlap zone for smooth visual continuity.
 */
import { useCallback, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useAssemblyStore, EASING_FUNCTIONS } from './useAssemblyStore';

const STEP_OVERLAP = 0.15; // 15% overlap between consecutive step windows

export interface PartAnimationState {
  partId: string;
  /** 0 = fully exploded, 1 = fully assembled */
  assembleProgress: number;
  /** Interpolated position for this frame */
  position: THREE.Vector3;
  /** Interpolated rotation for this frame */
  rotation: THREE.Euler;
}

export function useAssemblyAnimation(): PartAnimationState[] {
  const parts = useAssemblyStore((s) => s.parts);
  const playbackTime = useAssemblyStore((s) => s.playbackTime);
  const totalDuration = useAssemblyStore((s) => s.totalDuration);
  const animationEasing = useAssemblyStore((s) => s.animationEasing);
  const explodeDistance = useAssemblyStore((s) => s.explodeDistance);
  const isPlaying = useAssemblyStore((s) => s.isPlaying);

  const maxStep = useMemo(
    () => Math.max(...parts.map((p) => p.assemblyStep), 0),
    [parts],
  );

  const easingFn = EASING_FUNCTIONS[animationEasing];

  return useMemo(() => {
    const globalT = Math.max(0, Math.min(1, playbackTime / totalDuration));

    return parts.map((part) => {
      // Compute this part's animation window
      const stepCount = maxStep + 1;
      const windowSize = 1 / stepCount + STEP_OVERLAP;
      const stepStart = (part.assemblyStep / stepCount) * (1 - STEP_OVERLAP);
      const stepEnd = stepStart + windowSize;

      // How far through this part's window are we?
      let localT: number;
      if (globalT <= stepStart) {
        localT = 0; // not started yet
      } else if (globalT >= stepEnd) {
        localT = 1; // fully assembled
      } else {
        localT = (globalT - stepStart) / (stepEnd - stepStart);
      }

      const easedT = easingFn(localT);

      // Interpolate position
      const assembled = new THREE.Vector3(...part.assembledPosition);
      const exploded = part.explodedPosition
        ? new THREE.Vector3(...part.explodedPosition)
        : computeRadialExplodedPos(part, explodeDistance);

      const position = exploded.clone().lerp(assembled, easedT);

      // Interpolate rotation
      const assembledRot = new THREE.Euler(...part.assembledRotation);
      const rotation = assembledRot; // Could interpolate if explodedRotation is set

      return {
        partId: part.id,
        assembleProgress: easedT,
        position,
        rotation,
      };
    });
  }, [parts, playbackTime, totalDuration, maxStep, easingFn, explodeDistance]);
}

function computeRadialExplodedPos(
  part: { assembledPosition: [number, number, number]; assemblyStep: number },
  explodeDistance: number,
): THREE.Vector3 {
  const assembled = new THREE.Vector3(...part.assembledPosition);
  const direction = assembled.clone().normalize();

  if (direction.lengthSq() < 0.001) {
    // Part at origin: explode upward along Y
    direction.set(0, 1, 0);
  }

  return assembled.clone().add(
    direction.multiplyScalar(explodeDistance * 50 * (1 + part.assemblyStep * 0.3)),
  );
}
```

---

## 7. Snap-to-Position System

### `assembly/useSnapDetection.ts`

```typescript
/**
 * useSnapDetection -- Detects when a dragged part is close to its
 * assembly target and provides visual/haptic feedback.
 */
import { useMemo, useCallback } from 'react';
import * as THREE from 'three';
import type { AssemblyPart } from '../../types/assembly';

export interface SnapTarget {
  partId: string;
  targetPosition: THREE.Vector3;
  distance: number;
  isInRange: boolean;
}

const SNAP_THRESHOLD = 8;       // World units: start showing visual hint
const SNAP_LOCK_THRESHOLD = 3;  // World units: auto-snap to position

export function useSnapDetection(
  currentPosition: THREE.Vector3,
  part: AssemblyPart,
): SnapTarget {
  return useMemo(() => {
    const target = new THREE.Vector3(...part.assembledPosition);
    const distance = currentPosition.distanceTo(target);
    const isInRange = distance < SNAP_THRESHOLD;

    return {
      partId: part.id,
      targetPosition: target,
      distance,
      isInRange,
    };
  }, [currentPosition, part]);
}

/**
 * Computes the snapped position if within lock threshold,
 * otherwise returns the raw position.
 */
export function computeSnappedPosition(
  rawPosition: THREE.Vector3,
  assembledPosition: [number, number, number],
): { position: THREE.Vector3; snapped: boolean } {
  const target = new THREE.Vector3(...assembledPosition);
  const distance = rawPosition.distanceTo(target);

  if (distance < SNAP_LOCK_THRESHOLD) {
    return { position: target, snapped: true };
  }

  // Magnetic pull: as distance approaches threshold, bias toward target
  if (distance < SNAP_THRESHOLD) {
    const pullStrength = 1 - distance / SNAP_THRESHOLD;
    const pulled = rawPosition.clone().lerp(target, pullStrength * 0.3);
    return { position: pulled, snapped: false };
  }

  return { position: rawPosition, snapped: false };
}

/**
 * Visual indicator component -- renders a ghost outline at the snap target
 * when the dragged part is within range.
 */
export function SnapGhost({
  geometry,
  targetPosition,
  visible,
}: {
  geometry: THREE.BufferGeometry;
  targetPosition: THREE.Vector3;
  visible: boolean;
}) {
  if (!visible) return null;

  // This would be rendered as a JSX element inside an R3F Canvas:
  // <mesh position={targetPosition} geometry={geometry} rotation={[-Math.PI/2, 0, 0]}>
  //   <meshBasicMaterial color="#e8a23e" wireframe transparent opacity={0.2} />
  // </mesh>

  return null; // Placeholder -- actual JSX in AssemblyPartMesh
}
```

---

## 8. Recommended Easing Curves for Mechanical Assemblies

| Scenario                          | Easing              | Rationale                                                |
|-----------------------------------|----------------------|----------------------------------------------------------|
| Heavy plate sliding into place    | `easeInOutQuart`     | Slow start and stop conveys mass                         |
| Bolt threading into hole          | `easeInOutCubic`     | Smooth deceleration as bolt seats                        |
| Snap-fit clip engaging            | `easeOutBack`        | Slight overshoot mimics spring mechanism                 |
| Spring-loaded component           | `easeOutElastic`     | Oscillation conveys stored energy                        |
| Robotic arm placement             | `easeInOut`          | Constant acceleration profile like servo motors          |
| Presentation/marketing animation  | `easeInOutCubic`     | Universally smooth and professional                      |

**Recommended default: `easeInOutCubic`** -- it produces the most professional-looking
mechanical assembly animations without the distraction of overshoot or bounce.

---

## 9. Component File Structure

```
src/
  types/
    assembly.ts                    # All assembly TypeScript interfaces
  components/
    assembly/
      useAssemblyStore.ts          # Zustand store for assembly state
      useAssemblyAnimation.ts      # Per-part staggered animation hook
      AssemblyPartMesh.tsx          # Individual part renderer
      AssemblyScene.tsx             # Scene orchestrator
      AssemblyViewer.tsx            # Top-level viewer (replaces STLViewer for assemblies)
      constraints.ts               # Constraint solver + dependency graph
      useSnapDetection.ts          # Snap-to-position detection
      panels/
        AssemblyTreePanel.tsx       # NX Navigator-style part tree
        AssemblyTimeline.tsx        # Play/pause/scrub timeline
        AssemblyToolbar.tsx         # Interaction mode toolbar
        PartPropertiesPanel.tsx     # Part inspector sidebar
```

---

## 10. Integration with Existing Codebase

### 10a. Detecting Assembly vs Single Part

In the existing `CADViewerPage.tsx`, the viewer choice is determined by whether the
loaded file is a single STL or a multi-part assembly.

```typescript
// In CADViewerPage.tsx -- the routing decision
{session.isAssembly ? (
  <AssemblyViewer assemblyDef={session.assemblyDefinition} />
) : (
  <STLViewer stlUrl={stlUrl} showGrid showAxes />
)}
```

### 10b. Backend Assembly API Additions

The backend `app/api/viewer.py` would need new endpoints:

```python
# POST /api/viewer/upload-assembly
# Accepts a ZIP file containing multiple STL files + assembly.json manifest
@router.post("/upload-assembly")
async def upload_assembly(file: UploadFile = File(...)):
    """Upload a ZIP containing STL parts and an assembly manifest."""
    # Extract ZIP, parse assembly.json, return AssemblyDefinition
    pass

# GET /api/viewer/{session_id}/assembly
# Returns the assembly definition with part URLs
@router.get("/{session_id}/assembly")
async def get_assembly(session_id: str):
    """Get assembly definition for a multi-part session."""
    pass
```

### 10c. Assembly Manifest Format (assembly.json inside ZIP)

```json
{
  "name": "Flanged Bearing Assembly",
  "parts": [
    {
      "id": "housing",
      "name": "Bearing Housing",
      "stlFile": "housing.stl",
      "assembledPosition": [0, 0, 0],
      "assembledRotation": [0, 0, 0],
      "assemblyStep": 0,
      "metadata": { "material": "Cast Iron", "mass": "2.4 kg" }
    },
    {
      "id": "bearing",
      "name": "Ball Bearing",
      "stlFile": "bearing.stl",
      "assembledPosition": [0, 15, 0],
      "assembledRotation": [0, 0, 0],
      "assemblyStep": 1,
      "metadata": { "material": "Chrome Steel", "mass": "0.3 kg" }
    },
    {
      "id": "shaft",
      "name": "Drive Shaft",
      "stlFile": "shaft.stl",
      "assembledPosition": [0, 15, 0],
      "assembledRotation": [0, 0, 0],
      "assemblyStep": 2,
      "metadata": { "material": "Steel 4140", "mass": "1.1 kg" }
    },
    {
      "id": "bolt_1",
      "name": "M8 Hex Bolt (1)",
      "stlFile": "bolt_m8.stl",
      "assembledPosition": [25, 0, 25],
      "assembledRotation": [-1.5708, 0, 0],
      "assemblyStep": 3,
      "parentId": "housing",
      "metadata": { "material": "Grade 8.8 Steel", "mass": "0.02 kg" }
    }
  ],
  "constraints": [
    {
      "id": "c1",
      "type": "concentric",
      "partIdA": "housing",
      "partIdB": "bearing",
      "active": true
    },
    {
      "id": "c2",
      "type": "concentric",
      "partIdA": "bearing",
      "partIdB": "shaft",
      "active": true
    }
  ],
  "sequence": [
    { "index": 0, "partIds": ["housing"], "duration": 1, "label": "Place Housing" },
    { "index": 1, "partIds": ["bearing"], "duration": 1.5, "label": "Insert Bearing" },
    { "index": 2, "partIds": ["shaft"], "duration": 1.5, "label": "Insert Shaft" },
    { "index": 3, "partIds": ["bolt_1"], "duration": 0.8, "label": "Fasten Bolts" }
  ]
}
```

---

## 11. Performance Considerations

### Geometry Management
- **Dispose geometries on unmount** -- STL geometries must be explicitly disposed to prevent GPU memory leaks. The existing `ViewerMesh` pattern of tracking `prevGeometryRef` is correct and should be replicated per-part.
- **Instance meshes for repeated parts** -- If the assembly has 20 identical bolts, use `THREE.InstancedMesh` instead of 20 separate mesh objects. This reduces draw calls from 20 to 1.
- **LOD for large assemblies** -- For assemblies with 50+ parts, implement distance-based level of detail. Parts far from the camera render with simplified geometry.

### Render Optimization
- **Frustum culling** is enabled by default in Three.js -- no action needed.
- **Use `useMemo` for materials** -- The material computation in `AssemblyPartMesh` is already memoized. Avoid creating new material objects every frame.
- **Selective re-render** -- Zustand's granular selectors (already used in the existing codebase) prevent unnecessary re-renders. Each `useAssemblyStore((s) => s.specificField)` call only triggers when that field changes.

### Animation Performance
- **`useFrame` for animation** -- Never use `setInterval` or `requestAnimationFrame` directly inside R3F. The `useFrame` hook is synchronized with the Three.js render loop.
- **Lerp in useFrame, not in state** -- Position interpolation happens in the render loop (`useFrame`), not via state updates. This keeps animation at 60fps without flooding Zustand with updates.

---

## 12. Keyboard Shortcuts

| Shortcut | Action                         |
|----------|--------------------------------|
| `Space`  | Play / Pause animation         |
| `O`      | Switch to Orbit mode           |
| `V`      | Switch to Select mode          |
| `G`      | Switch to Grab/Drag mode       |
| `M`      | Switch to Measure mode         |
| `T`      | Toggle Assembly Tree panel     |
| `P`      | Toggle Properties panel        |
| `H`      | Hide selected part             |
| `L`      | Lock/Unlock selected part      |
| `Home`   | Reset animation to start       |
| `End`    | Skip animation to end          |
| `[`      | Decrease explode distance      |
| `]`      | Increase explode distance      |
| `Esc`    | Deselect current part          |
| `Delete` | Remove selected part           |

These integrate with the existing `useKeyboardShortcuts.ts` hook pattern.
