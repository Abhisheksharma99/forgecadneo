/**
 * MeasurementTool — Point-to-point distance measurement in the 3D viewer.
 * Click on mesh surfaces to place points, displays distance labels.
 */
import { useRef, useMemo, useCallback } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import * as THREE from 'three';
import { useViewerState } from './useViewerState';

export function MeasurementTool() {
  const points = useViewerState((s) => s.measurementPoints);

  // Pair points into measurements
  const measurements = useMemo(() => {
    const pairs: Array<{ start: THREE.Vector3; end: THREE.Vector3; distance: number }> = [];
    for (let i = 0; i + 1 < points.length; i += 2) {
      const start = new THREE.Vector3(points[i].x, points[i].y, points[i].z);
      const end = new THREE.Vector3(points[i + 1].x, points[i + 1].y, points[i + 1].z);
      pairs.push({ start, end, distance: start.distanceTo(end) });
    }
    return pairs;
  }, [points]);

  // Pending point (odd number of clicks)
  const pendingPoint = points.length % 2 === 1
    ? new THREE.Vector3(points[points.length - 1].x, points[points.length - 1].y, points[points.length - 1].z)
    : null;

  return (
    <group>
      {/* Clickable invisible plane to capture raycasts on mesh */}
      <MeasurementClickHandler />

      {/* Completed measurement pairs */}
      {measurements.map((m, i) => (
        <group key={i}>
          <PointMarker position={m.start} />
          <PointMarker position={m.end} />
          <Line
            points={[m.start, m.end]}
            color="var(--accent)"
            lineWidth={2}
            dashed={false}
          />
          <Html
            position={[
              (m.start.x + m.end.x) / 2,
              (m.start.y + m.end.y) / 2 + 3,
              (m.start.z + m.end.z) / 2,
            ]}
            center
            style={{ pointerEvents: 'none' }}
          >
            <div className="glass px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] text-[11px] text-[var(--text-primary)] whitespace-nowrap shadow-lg"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              {m.distance.toFixed(2)} mm
            </div>
          </Html>
        </group>
      ))}

      {/* Pending single point */}
      {pendingPoint && <PointMarker position={pendingPoint} />}
    </group>
  );
}

function PointMarker({ position }: { position: THREE.Vector3 }) {
  return (
    <mesh position={position}>
      <sphereGeometry args={[1.5, 16, 16]} />
      <meshBasicMaterial color="#e8a23e" />
    </mesh>
  );
}

/**
 * Invisible component that handles clicks on mesh surfaces for measurement.
 */
function MeasurementClickHandler() {
  const { raycaster, camera, scene, gl } = useThree();
  const addPoint = useViewerState((s) => s.addMeasurementPoint);
  const enabled = useViewerState((s) => s.measurementEnabled);

  // Set cursor style
  useFrame(() => {
    if (enabled) {
      gl.domElement.style.cursor = 'crosshair';
    }
  });

  // Listen for clicks
  const onPointerDown = useCallback((e: PointerEvent) => {
    if (!enabled) return;

    const rect = gl.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );

    raycaster.setFromCamera(mouse, camera);

    // Recursively find all meshes
    const allMeshes: THREE.Mesh[] = [];
    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) allMeshes.push(obj as THREE.Mesh);
    });

    const intersects = raycaster.intersectObjects(allMeshes, false);
    if (intersects.length > 0) {
      const pt = intersects[0].point;
      addPoint({ x: pt.x, y: pt.y, z: pt.z });
    }
  }, [enabled, gl, raycaster, camera, scene, addPoint]);

  // Attach/detach listener
  useFrame(() => {}, 0); // Ensure component is in render loop

  // Use effect-like pattern in R3F
  const listenerRef = useRef<((e: PointerEvent) => void) | null>(null);
  if (listenerRef.current !== onPointerDown) {
    if (listenerRef.current) {
      gl.domElement.removeEventListener('pointerdown', listenerRef.current);
    }
    gl.domElement.addEventListener('pointerdown', onPointerDown);
    listenerRef.current = onPointerDown;
  }

  return null;
}
