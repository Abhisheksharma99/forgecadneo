/**
 * CrossSectionPlane — Interactive clipping plane for the 3D viewer.
 * Computes a THREE.Plane from geometry bounding box + axis + normalized position.
 * Renders a translucent helper plane and provides a slider UI.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useViewerState, type CrossSectionAxis } from './useViewerState';

interface CrossSectionPlaneProps {
  boundingBox: THREE.Box3 | null;
}

export function CrossSectionPlane({ boundingBox }: CrossSectionPlaneProps) {
  const { gl } = useThree();
  const planeRef = useRef<THREE.Mesh>(null);

  const position = useViewerState((s) => s.crossSectionPosition);
  const axis = useViewerState((s) => s.crossSectionAxis);
  const flipped = useViewerState((s) => s.crossSectionFlipped);

  // Compute clipping plane
  const clippingPlane = useMemo(() => {
    if (!boundingBox) return new THREE.Plane(new THREE.Vector3(1, 0, 0), 0);

    const normal = new THREE.Vector3();
    if (axis === 'x') normal.set(1, 0, 0);
    else if (axis === 'y') normal.set(0, 1, 0);
    else normal.set(0, 0, 1);

    if (flipped) normal.negate();

    const min = boundingBox.min.getComponent(axis === 'x' ? 0 : axis === 'y' ? 1 : 2);
    const max = boundingBox.max.getComponent(axis === 'x' ? 0 : axis === 'y' ? 1 : 2);
    const d = min + (max - min) * position;

    return new THREE.Plane(normal, flipped ? d : -d);
  }, [boundingBox, axis, position, flipped]);

  // Set clipping plane on renderer
  useEffect(() => {
    gl.clippingPlanes = [clippingPlane];
    gl.localClippingEnabled = true;
    return () => {
      gl.clippingPlanes = [];
      gl.localClippingEnabled = false;
    };
  }, [clippingPlane, gl]);

  // Helper plane visualization
  const helperPosition = useMemo(() => {
    if (!boundingBox) return new THREE.Vector3();
    const center = new THREE.Vector3();
    boundingBox.getCenter(center);
    const size = new THREE.Vector3();
    boundingBox.getSize(size);

    const min = boundingBox.min.getComponent(axis === 'x' ? 0 : axis === 'y' ? 1 : 2);
    const max = boundingBox.max.getComponent(axis === 'x' ? 0 : axis === 'y' ? 1 : 2);
    const d = min + (max - min) * position;

    const pos = center.clone();
    if (axis === 'x') pos.x = d;
    else if (axis === 'y') pos.y = d;
    else pos.z = d;

    return pos;
  }, [boundingBox, axis, position]);

  const helperRotation = useMemo(() => {
    if (axis === 'x') return new THREE.Euler(0, Math.PI / 2, 0);
    if (axis === 'y') return new THREE.Euler(Math.PI / 2, 0, 0);
    return new THREE.Euler(0, 0, 0);
  }, [axis]);

  const planeSize = useMemo(() => {
    if (!boundingBox) return 100;
    const size = new THREE.Vector3();
    boundingBox.getSize(size);
    return Math.max(size.x, size.y, size.z) * 1.5;
  }, [boundingBox]);

  if (!boundingBox) return null;

  return (
    <mesh
      ref={planeRef}
      position={helperPosition}
      rotation={helperRotation}
    >
      <planeGeometry args={[planeSize, planeSize]} />
      <meshBasicMaterial
        color="#e8a23e"
        transparent
        opacity={0.08}
        side={THREE.DoubleSide}
        depthWrite={false}
      />
    </mesh>
  );
}

/**
 * CrossSectionSlider — UI overlay for controlling the cross-section plane.
 */
export function CrossSectionSlider() {
  const position = useViewerState((s) => s.crossSectionPosition);
  const setCrossSectionPosition = useViewerState((s) => s.setCrossSectionPosition);
  const axis = useViewerState((s) => s.crossSectionAxis);
  const setCrossSectionAxis = useViewerState((s) => s.setCrossSectionAxis);
  const flipped = useViewerState((s) => s.crossSectionFlipped);
  const toggleFlip = useViewerState((s) => s.toggleCrossSectionFlip);

  const axes: CrossSectionAxis[] = ['x', 'y', 'z'];

  return (
    <div className="absolute bottom-16 md:bottom-14 left-2 right-2 md:left-4 md:right-4 z-10">
      <div className="glass rounded-xl border border-[var(--border-subtle)] px-3 py-2.5 md:px-4 md:py-3">
        <div className="flex items-center gap-3 mb-2">
          <span className="text-[10px] text-[var(--text-subtle)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>
            Cross-Section
          </span>
          <div className="flex gap-1">
            {axes.map((a) => (
              <button
                key={a}
                onClick={() => setCrossSectionAxis(a)}
                className={`px-3 py-1 md:px-2 md:py-0.5 text-[10px] font-bold rounded transition-all ${
                  axis === a
                    ? 'bg-[var(--accent-muted)] text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                {a.toUpperCase()}
              </button>
            ))}
          </div>
          <button
            onClick={toggleFlip}
            className={`px-3 py-1 md:px-2 md:py-0.5 text-[10px] rounded transition-all ${
              flipped
                ? 'bg-[var(--accent-muted)] text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
            }`}
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            Flip
          </button>
          <span className="ml-auto text-[10px] text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
            {(position * 100).toFixed(0)}%
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.005}
          value={position}
          onChange={(e) => setCrossSectionPosition(parseFloat(e.target.value))}
          className="w-full h-1.5 rounded-full appearance-none bg-[var(--bg-elevated)] cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[var(--accent)] [&::-webkit-slider-thumb]:shadow-lg"
        />
      </div>
    </div>
  );
}
