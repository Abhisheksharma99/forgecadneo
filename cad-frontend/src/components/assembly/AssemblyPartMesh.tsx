/**
 * AssemblyPartMesh -- Renders a single part within an assembly.
 *
 * Responsibilities:
 * - Load STL geometry from URL or ArrayBuffer (vertex-merged + crease-aware
 *   normals for clean shading and cheap raycasting/BVH)
 * - Register its group with the assemblyRuntime -- per-frame pose animation
 *   is applied imperatively by AssemblyScene, NOT via React re-renders
 * - Apply hover/selection/interference highlighting with emissive glow
 * - Render wireframe selection outline and optional bounding box
 * - Handle click/hover events respecting interaction mode and lock state
 * - Support view modes (solid/xray/wireframe/ghosted) and color modes
 * - Support part isolation (only isolated part renders)
 *
 * All children (outline, bbox, tooltip, annotations) live INSIDE the animated
 * group at local coordinates, so they ride along with zero React involvement.
 */
import { useRef, useEffect, useState, useMemo, useCallback } from 'react';
import { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
// @ts-ignore
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader';
// @ts-ignore
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils';
import { useAssemblyStore } from './useAssemblyStore';
import { partQuaternion } from './explodeLayout';
import { registerPartObject, unregisterPartObject } from './assemblyRuntime';
import { MATERIAL_PRESETS } from '../viewer/useViewerState';
import type { AssemblyPart } from '../../types/assembly';

interface AssemblyPartMeshProps {
  part: AssemblyPart;
}

// Highlight colors
const HIGHLIGHT = {
  selected: '#e8a23e',
  hovered: '#5ba8f5',
  interference: '#ef4444',
} as const;

// Step-based color palette for by-step color mode
const STEP_COLORS = [
  '#4a9eff', '#e8a23e', '#34d399', '#f87171', '#a78bfa',
  '#fbbf24', '#38bdf8', '#fb7185', '#22d3ee', '#c084fc',
];

// Monochrome neutral gray
const MONOCHROME_COLOR = '#8C8C8C';

/** Crease angle for normal generation: sharp edges stay sharp, cylinders shade smooth */
const CREASE_ANGLE = Math.PI / 5;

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

export function AssemblyPartMesh({ part }: AssemblyPartMeshProps) {
  const groupRef = useRef<THREE.Group>(null);
  const [geometry, setGeometry] = useState<THREE.BufferGeometry | null>(null);
  const prevGeometryRef = useRef<THREE.BufferGeometry | null>(null);

  // Granular selectors to minimize re-renders (none of these change per-frame)
  const selectedPartId = useAssemblyStore((s) => s.selectedPartId);
  const hoveredPartId = useAssemblyStore((s) => s.hoveredPartId);
  const interactionMode = useAssemblyStore((s) => s.interactionMode);
  const setSelectedPart = useAssemblyStore((s) => s.setSelectedPart);
  const setHoveredPart = useAssemblyStore((s) => s.setHoveredPart);
  const setGeometryInStore = useAssemblyStore((s) => s.setGeometry);

  const viewMode = useAssemblyStore((s) => s.viewMode);
  const isolatedPartId = useAssemblyStore((s) => s.isolatedPartId);
  const showBoundingBoxes = useAssemblyStore((s) => s.showBoundingBoxes);
  const colorMode = useAssemblyStore((s) => s.colorMode);
  const interferences = useAssemblyStore((s) => s.interferences);

  const isSelected = selectedPartId === part.id;
  const isHovered = hoveredPartId === part.id;
  const isOtherSelected = selectedPartId !== null && !isSelected;
  const isInterfering = useMemo(
    () => (interferences ?? []).some(([a, b]) => a === part.id || b === part.id),
    [interferences, part.id],
  );

  // ---- Load STL geometry ----
  useEffect(() => {
    const loader = new STLLoader();

    const processGeometry = (raw: THREE.BufferGeometry) => {
      // NOTE: do NOT center() -- parts are compiled in module-local coordinates
      // and positioned by their assembly transform; re-centering each part on
      // its own centroid destroys part-to-part alignment.
      //
      // STL triangles duplicate every vertex; merge them (huge win for memory,
      // raycasting and BVH queries), then rebuild crease-aware normals so
      // cylinders shade smooth while box edges stay sharp.
      let geo: THREE.BufferGeometry;
      try {
        const merged = mergeVertices(raw, 1e-4);
        const creased = toCreasedNormals(merged, CREASE_ANGLE);
        if (creased !== merged) merged.dispose();
        raw.dispose();
        geo = creased;
      } catch {
        raw.computeVertexNormals();
        geo = raw;
      }
      geo.computeBoundingBox();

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
      processGeometry(loader.parse(part.stlSource));
    } else if (ArrayBuffer.isView(part.stlSource)) {
      // Handle Uint8Array / typed array views from worker postMessage
      processGeometry(loader.parse(part.stlSource.buffer));
    }

    return () => {
      if (prevGeometryRef.current) {
        prevGeometryRef.current.dispose();
        prevGeometryRef.current = null;
      }
    };
  }, [part.stlSource, part.id, setGeometryInStore]);

  // ---- Register the animated group with the runtime ----
  useEffect(() => {
    const group = groupRef.current;
    if (!group || !geometry) return;

    // Start at the assembled pose so parts don't fly in from the origin
    group.position.set(...part.assembledPosition);
    group.quaternion.copy(partQuaternion(part));

    registerPartObject(part.id, group);
    return () => unregisterPartObject(part.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [part.id, geometry]);

  // ---- Material computation ----
  const materialProps = useMemo(() => {
    const preset = MATERIAL_PRESETS[part.materialPreset || 'default'];
    const baseColor = isInterfering
      ? HIGHLIGHT.interference
      : resolveBaseColor(part, colorMode);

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

    // ---- View mode: solid (default) ----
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

    if (isInterfering) {
      return {
        type: 'standard' as const,
        color: baseColor,
        metalness: preset.metalness,
        roughness: preset.roughness,
        opacity: 1,
        emissive: HIGHLIGHT.interference,
        emissiveIntensity: 0.25,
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
  }, [part.materialPreset, part.color, part.opacity, part.assemblyStep, isSelected, isHovered, isOtherSelected, isInterfering, viewMode, colorMode]);

  // ---- Bounding box geometry (local coords -- rides the animated group) ----
  const boundingBoxLines = useMemo(() => {
    if (!showBoundingBoxes || !geometry) return null;

    if (!geometry.boundingBox) geometry.computeBoundingBox();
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

  // ---- Local anchor points derived from the geometry bbox ----
  const anchors = useMemo(() => {
    if (!geometry) return null;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const bb = geometry.boundingBox;
    if (!bb) return null;
    const size = new THREE.Vector3();
    bb.getSize(size);
    const center = new THREE.Vector3();
    bb.getCenter(center);
    return {
      dimensions: { x: size.x.toFixed(1), y: size.y.toFixed(1), z: size.z.toFixed(1) },
      // Tooltip floats above the part top (model +Z = world up)
      tooltip: [center.x, center.y, bb.max.z + 8] as [number, number, number],
      annotation: [bb.max.x + 8, center.y, bb.max.z] as [number, number, number],
    };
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
    // The runtime animates this group's position/quaternion directly.
    <group ref={groupRef}>
      {/* Main mesh */}
      <mesh
        geometry={geometry}
        castShadow
        receiveShadow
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
        <lineSegments geometry={boundingBoxLines}>
          <lineBasicMaterial
            color={isSelected ? HIGHLIGHT.selected : '#666666'}
            transparent
            opacity={0.5}
          />
        </lineSegments>
      )}

      {/* Hover tooltip -- floating card on hover */}
      {isHovered && !isSelected && anchors && (
        <Html
          position={anchors.tooltip}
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
              <span>{anchors.dimensions.x} x {anchors.dimensions.y} x {anchors.dimensions.z} mm</span>
              {part.materialPreset && part.materialPreset !== 'default' && (
                <span className="capitalize">{part.materialPreset}</span>
              )}
            </div>
          </div>
        </Html>
      )}

      {/* Part annotations -- floating notes pinned to the part */}
      {partAnnotations.map((ann, idx) => anchors && (
        <Html
          key={ann.id}
          position={[
            anchors.annotation[0],
            anchors.annotation[1],
            anchors.annotation[2] + idx * 18,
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
