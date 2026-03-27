/**
 * AssemblyPartMesh -- Renders a single part within an assembly.
 *
 * Responsibilities:
 * - Load STL geometry from URL or ArrayBuffer
 * - Apply hover/selection highlighting with emissive glow
 * - Interpolate position smoothly toward animation target (spring-like lerp)
 * - Render wireframe selection outline
 * - Render snap ghost indicator when dragging near assembled position
 * - Handle click/hover events respecting interaction mode and lock state
 * - Support multiple view modes: solid, xray, wireframe, ghosted
 * - Support color modes: part-color, by-step, by-material, monochrome
 * - Render optional bounding boxes
 * - Support part isolation (only isolated part renders)
 */
import { useRef, useEffect, useState, useMemo, useCallback } from 'react';
import { useFrame, ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
// @ts-ignore
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader';
import { useAssemblyStore } from './useAssemblyStore';
import { MATERIAL_PRESETS } from '../viewer/useViewerState';
import type { AssemblyPart } from '../../types/assembly';
import type { PartAnimationState } from './useAssemblyAnimation';

interface AssemblyPartMeshProps {
  part: AssemblyPart;
  /** Pre-computed animation state for this frame (from useAssemblyAnimation) */
  animState?: PartAnimationState;
}

// Highlight colors
const HIGHLIGHT = {
  selected: '#e8a23e',
  hovered: '#5ba8f5',
} as const;

// Step-based color palette for by-step color mode
const STEP_COLORS = [
  '#4a9eff', '#e8a23e', '#34d399', '#f87171', '#a78bfa',
  '#fbbf24', '#38bdf8', '#fb7185', '#22d3ee', '#c084fc',
];

// Monochrome neutral gray
const MONOCHROME_COLOR = '#8C8C8C';

// Spring lerp factor -- higher = snappier transitions
// Using 1 - pow(0.001, delta) produces ~60fps-smooth exponential decay
const SPRING_FACTOR = 0.001;

/**
 * Resolve the base color for a part given the active color mode.
 */
function resolveBaseColor(
  part: AssemblyPart,
  colorMode: 'part-color' | 'by-step' | 'by-material' | 'monochrome',
): string {
  switch (colorMode) {
    case 'by-step':
      return STEP_COLORS[part.assemblyStep % STEP_COLORS.length];
    case 'by-material': {
      const preset = MATERIAL_PRESETS[part.materialPreset || 'default'];
      return preset.color;
    }
    case 'monochrome':
      return MONOCHROME_COLOR;
    case 'part-color':
    default: {
      const preset = MATERIAL_PRESETS[part.materialPreset || 'default'];
      return part.color || preset.color;
    }
  }
}

export function AssemblyPartMesh({ part, animState }: AssemblyPartMeshProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const [geometry, setGeometry] = useState<THREE.BufferGeometry | null>(null);
  const prevGeometryRef = useRef<THREE.BufferGeometry | null>(null);

  // Granular selectors to minimize re-renders
  const selectedPartId = useAssemblyStore((s) => s.selectedPartId);
  const hoveredPartId = useAssemblyStore((s) => s.hoveredPartId);
  const interactionMode = useAssemblyStore((s) => s.interactionMode);
  const setSelectedPart = useAssemblyStore((s) => s.setSelectedPart);
  const setHoveredPart = useAssemblyStore((s) => s.setHoveredPart);
  const setGeometryInStore = useAssemblyStore((s) => s.setGeometry);

  // New view mode selectors
  const viewMode = useAssemblyStore((s) => s.viewMode);
  const isolatedPartId = useAssemblyStore((s) => s.isolatedPartId);
  const showBoundingBoxes = useAssemblyStore((s) => s.showBoundingBoxes);
  const colorMode = useAssemblyStore((s) => s.colorMode);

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

      // Dispose previous geometry
      if (prevGeometryRef.current) {
        prevGeometryRef.current.dispose();
      }
      prevGeometryRef.current = geo;
      setGeometry(geo);
      setGeometryInStore(part.id, geo);
    };

    if (typeof part.stlSource === 'string') {
      loader.load(part.stlSource, processGeometry);
    } else if (part.stlSource instanceof ArrayBuffer) {
      const geo = loader.parse(part.stlSource);
      processGeometry(geo);
    } else if (ArrayBuffer.isView(part.stlSource)) {
      // Handle Uint8Array / typed array views from worker postMessage
      const geo = loader.parse(part.stlSource.buffer);
      processGeometry(geo);
    }

    return () => {
      if (prevGeometryRef.current) {
        prevGeometryRef.current.dispose();
        prevGeometryRef.current = null;
      }
    };
  }, [part.stlSource, part.id, setGeometryInStore]);

  // ---- Compute target position from animation state or part definition ----
  const targetPosition = useMemo(() => {
    if (animState) return animState.position;
    return new THREE.Vector3(...part.assembledPosition);
  }, [animState, part.assembledPosition]);

  const targetRotation = useMemo(() => {
    if (animState) return animState.rotation;
    return new THREE.Euler(...part.assembledRotation);
  }, [animState, part.assembledRotation]);

  // ---- Smooth spring animation toward target ----
  useFrame((_, delta) => {
    if (!meshRef.current) return;

    // Exponential decay lerp for smooth, frame-rate-independent motion
    const lerpFactor = 1 - Math.pow(SPRING_FACTOR, delta);
    meshRef.current.position.lerp(targetPosition, lerpFactor);

    const targetQuat = new THREE.Quaternion().setFromEuler(targetRotation);
    meshRef.current.quaternion.slerp(targetQuat, lerpFactor);
  });

  // ---- Material computation ----
  const materialProps = useMemo(() => {
    const preset = MATERIAL_PRESETS[part.materialPreset || 'default'];
    const baseColor = resolveBaseColor(part, colorMode);

    // ---- View mode: wireframe ----
    if (viewMode === 'wireframe') {
      return {
        type: 'wireframe' as const,
        color: isSelected ? HIGHLIGHT.selected : isHovered ? HIGHLIGHT.hovered : baseColor,
      };
    }

    // ---- View mode: xray ----
    if (viewMode === 'xray') {
      const isInteracted = isSelected || isHovered;
      return {
        type: 'standard' as const,
        color: isSelected ? HIGHLIGHT.selected : baseColor,
        metalness: preset.metalness,
        roughness: preset.roughness,
        opacity: isInteracted ? 0.6 : 0.15,
        emissive: isSelected ? HIGHLIGHT.selected : isHovered ? HIGHLIGHT.hovered : '#000000',
        emissiveIntensity: isSelected ? 0.15 : isHovered ? 0.1 : 0,
        depthWrite: false,
      };
    }

    // ---- View mode: ghosted ----
    if (viewMode === 'ghosted') {
      if (isSelected) {
        return {
          type: 'standard' as const,
          color: HIGHLIGHT.selected,
          metalness: preset.metalness,
          roughness: preset.roughness,
          opacity: 1,
          emissive: HIGHLIGHT.selected,
          emissiveIntensity: 0.15,
          depthWrite: true,
        };
      }
      if (isHovered) {
        return {
          type: 'standard' as const,
          color: baseColor,
          metalness: preset.metalness,
          roughness: preset.roughness,
          opacity: 0.4,
          emissive: HIGHLIGHT.hovered,
          emissiveIntensity: 0.1,
          depthWrite: false,
        };
      }
      return {
        type: 'standard' as const,
        color: baseColor,
        metalness: preset.metalness,
        roughness: preset.roughness,
        opacity: 0.08,
        emissive: '#000000',
        emissiveIntensity: 0,
        depthWrite: false,
      };
    }

    // ---- View mode: solid (default / existing behavior) ----
    if (isSelected) {
      return {
        type: 'standard' as const,
        color: HIGHLIGHT.selected,
        metalness: preset.metalness,
        roughness: preset.roughness,
        opacity: 1,
        emissive: HIGHLIGHT.selected,
        emissiveIntensity: 0.15,
        depthWrite: true,
      };
    }

    if (isHovered) {
      return {
        type: 'standard' as const,
        color: baseColor,
        metalness: preset.metalness,
        roughness: preset.roughness,
        opacity: 1,
        emissive: HIGHLIGHT.hovered,
        emissiveIntensity: 0.1,
        depthWrite: true,
      };
    }

    if (isOtherSelected) {
      return {
        type: 'standard' as const,
        color: baseColor,
        metalness: preset.metalness,
        roughness: preset.roughness,
        opacity: 0.4,
        emissive: '#000000',
        emissiveIntensity: 0,
        depthWrite: true,
      };
    }

    return {
      type: 'standard' as const,
      color: baseColor,
      metalness: preset.metalness,
      roughness: preset.roughness,
      opacity: part.opacity ?? preset.opacity,
      emissive: '#000000',
      emissiveIntensity: 0,
      depthWrite: true,
    };
  }, [part.materialPreset, part.color, part.opacity, part.assemblyStep, isSelected, isHovered, isOtherSelected, viewMode, colorMode]);

  // ---- Bounding box geometry (computed from part geometry) ----
  const boundingBoxLines = useMemo(() => {
    if (!showBoundingBoxes || !geometry) return null;

    geometry.computeBoundingBox();
    const bb = geometry.boundingBox;
    if (!bb) return null;

    const size = new THREE.Vector3();
    bb.getSize(size);

    const center = new THREE.Vector3();
    bb.getCenter(center);

    const boxGeo = new THREE.BoxGeometry(size.x, size.y, size.z);
    boxGeo.translate(center.x, center.y, center.z);
    const edgesGeo = new THREE.EdgesGeometry(boxGeo);
    boxGeo.dispose();

    return edgesGeo;
  }, [showBoundingBoxes, geometry]);

  // Dispose bounding box edges geometry on cleanup or change
  useEffect(() => {
    return () => {
      if (boundingBoxLines) {
        boundingBoxLines.dispose();
      }
    };
  }, [boundingBoxLines]);

  // Measurement mode selectors
  const measurementPending = useAssemblyStore((s) => s.measurementPending);
  const setMeasurementPending = useAssemblyStore((s) => s.setMeasurementPending);
  const addMeasurement = useAssemblyStore((s) => s.addMeasurement);

  // Context menu
  const setContextMenu = useAssemblyStore((s) => s.setContextMenu);

  // Annotations for this part
  const annotations = useAssemblyStore((s) => s.annotations);
  const partAnnotations = useMemo(
    () => annotations.filter((a) => a.partId === part.id),
    [annotations, part.id],
  );

  // ---- Bounding box dimensions for tooltip ----
  const dimensions = useMemo(() => {
    if (!geometry) return null;
    geometry.computeBoundingBox();
    const bb = geometry.boundingBox;
    if (!bb) return null;
    const size = new THREE.Vector3();
    bb.getSize(size);
    return { x: size.x.toFixed(1), y: size.y.toFixed(1), z: size.z.toFixed(1) };
  }, [geometry]);

  // ---- Interaction handlers ----
  const handleClick = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      if (part.locked) return;
      e.stopPropagation();

      // Measurement mode: two-click to measure between parts
      if (interactionMode === 'measure') {
        if (measurementPending && measurementPending !== part.id) {
          addMeasurement(measurementPending, part.id);
        } else {
          setMeasurementPending(part.id);
        }
        return;
      }

      if (interactionMode !== 'select' && interactionMode !== 'drag') return;
      setSelectedPart(isSelected ? null : part.id);
    },
    [interactionMode, part.id, part.locked, isSelected, setSelectedPart, measurementPending, setMeasurementPending, addMeasurement],
  );

  // Right-click context menu
  const handleContextMenu = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      const domEvent = e.nativeEvent;
      setContextMenu({
        partId: part.id,
        x: domEvent.clientX,
        y: domEvent.clientY,
      });
    },
    [part.id, setContextMenu],
  );

  // Double-click to focus camera on part
  const handleDoubleClick = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      if (part.locked) return;
      e.stopPropagation();
      setSelectedPart(part.id);
      // Dispatch custom event for AssemblyViewer to handle camera focus
      window.dispatchEvent(
        new CustomEvent('assembly:focus-part', { detail: { partId: part.id } }),
      );
    },
    [part.id, part.locked, setSelectedPart],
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

  // ---- Render ----
  if (!geometry || !part.visible) return null;

  // Isolation mode: when a part is isolated, hide all other parts
  if (isolatedPartId !== null && part.id !== isolatedPartId) return null;

  const isTransparent = materialProps.type === 'standard' && materialProps.opacity < 1;

  return (
    <group>
      {/* Main mesh */}
      <mesh
        ref={meshRef}
        geometry={geometry}
        castShadow
        receiveShadow
        rotation={[-Math.PI / 2, 0, 0]}
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
        onContextMenu={handleContextMenu}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
      >
        {materialProps.type === 'wireframe' ? (
          <meshBasicMaterial
            color={materialProps.color}
            wireframe
          />
        ) : (
          <meshStandardMaterial
            color={materialProps.color}
            metalness={materialProps.metalness}
            roughness={materialProps.roughness}
            opacity={materialProps.opacity}
            transparent={isTransparent}
            depthWrite={materialProps.depthWrite}
            emissive={materialProps.emissive}
            emissiveIntensity={materialProps.emissiveIntensity}
            side={THREE.DoubleSide}
            envMapIntensity={0.3}
          />
        )}
      </mesh>

      {/* Selection wireframe outline -- slightly scaled up */}
      {isSelected && viewMode !== 'wireframe' && (
        <mesh
          geometry={geometry}
          position={targetPosition}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[1.005, 1.005, 1.005]}
        >
          <meshBasicMaterial
            color={HIGHLIGHT.selected}
            wireframe
            transparent
            opacity={0.25}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Bounding box wireframe */}
      {boundingBoxLines && (
        <lineSegments
          geometry={boundingBoxLines}
          position={targetPosition}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <lineBasicMaterial
            color={isSelected ? HIGHLIGHT.selected : '#666666'}
            transparent
            opacity={0.5}
          />
        </lineSegments>
      )}

      {/* Hover tooltip -- floating card on hover */}
      {isHovered && !isSelected && dimensions && (
        <Html
          position={[targetPosition.x, targetPosition.y + 20, targetPosition.z]}
          center
          style={{ pointerEvents: 'none', zIndex: 50 }}
        >
          <div
            className="px-2.5 py-1.5 rounded-lg whitespace-nowrap select-none"
            style={{
              background: 'rgba(0,0,0,0.88)',
              border: '1px solid rgba(255,255,255,0.1)',
              backdropFilter: 'blur(8px)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            <div className="text-[11px] font-medium text-white/90 mb-0.5">{part.name}</div>
            <div className="flex items-center gap-3 text-[9px] text-white/50">
              <span>Step {part.assemblyStep}</span>
              <span>{dimensions.x} x {dimensions.y} x {dimensions.z} mm</span>
              {part.materialPreset && part.materialPreset !== 'default' && (
                <span className="capitalize">{part.materialPreset}</span>
              )}
            </div>
          </div>
        </Html>
      )}

      {/* Part annotations -- floating notes pinned to the part */}
      {partAnnotations.map((ann, idx) => (
        <Html
          key={ann.id}
          position={[
            targetPosition.x + 15,
            targetPosition.y + 10 + idx * 18,
            targetPosition.z,
          ]}
          style={{ pointerEvents: 'none', zIndex: 40 }}
        >
          <div
            className="px-2 py-1 rounded text-[9px] whitespace-nowrap select-none"
            style={{
              background: 'rgba(232,162,62,0.15)',
              border: '1px solid rgba(232,162,62,0.3)',
              color: '#e8a23e',
              fontFamily: 'var(--font-mono)',
              backdropFilter: 'blur(4px)',
            }}
          >
            {ann.text}
          </div>
        </Html>
      ))}
    </group>
  );
}
