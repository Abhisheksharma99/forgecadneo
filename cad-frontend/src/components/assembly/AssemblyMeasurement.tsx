/**
 * AssemblyMeasurement -- Distance measurement tool between assembly parts.
 *
 * When in 'measure' interaction mode, clicking two parts draws a line
 * between their centroids and displays the distance. Multiple measurements
 * can be active simultaneously.
 *
 * Renders inside R3F Canvas.
 */
import { useMemo } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import { useAssemblyStore } from './useAssemblyStore';

export function AssemblyMeasurement() {
  const measurements = useAssemblyStore((s) => s.measurements);
  const parts = useAssemblyStore((s) => s.parts);

  const measurementLines = useMemo(() => {
    return measurements.map((m) => {
      const partA = parts.find((p) => p.id === m.partIdA);
      const partB = parts.find((p) => p.id === m.partIdB);
      if (!partA || !partB) return null;

      const pointA = new THREE.Vector3(...partA.assembledPosition);
      const pointB = new THREE.Vector3(...partB.assembledPosition);
      const midpoint = pointA.clone().add(pointB).multiplyScalar(0.5);
      const distance = pointA.distanceTo(pointB);

      return { id: m.id, pointA, pointB, midpoint, distance };
    }).filter(Boolean) as {
      id: string;
      pointA: THREE.Vector3;
      pointB: THREE.Vector3;
      midpoint: THREE.Vector3;
      distance: number;
    }[];
  }, [measurements, parts]);

  // Filter out zero-distance measurements (parts at same position)
  const visibleLines = measurementLines.filter((m) => m.distance > 0.1);
  if (visibleLines.length === 0) return null;

  return (
    <group>
      {visibleLines.map((m) => {
        const points = [m.pointA, m.pointB];
        const lineGeo = new THREE.BufferGeometry().setFromPoints(points);

        return (
          <group key={m.id}>
            {/* Measurement line */}
            <line>
              <bufferGeometry attach="geometry" {...lineGeo} />
              <lineBasicMaterial
                color="#e8a23e"
                linewidth={2}
                transparent
                opacity={0.8}
              />
            </line>

            {/* Endpoint markers */}
            <mesh position={m.pointA}>
              <sphereGeometry args={[1.5, 8, 8]} />
              <meshBasicMaterial color="#e8a23e" />
            </mesh>
            <mesh position={m.pointB}>
              <sphereGeometry args={[1.5, 8, 8]} />
              <meshBasicMaterial color="#e8a23e" />
            </mesh>

            {/* Distance label */}
            <Html
              position={[m.midpoint.x, m.midpoint.y + 5, m.midpoint.z]}
              center
              style={{ pointerEvents: 'none' }}
            >
              <div
                className="px-2 py-1 rounded-md text-[10px] font-medium whitespace-nowrap"
                style={{
                  background: 'rgba(0,0,0,0.85)',
                  color: '#e8a23e',
                  fontFamily: 'var(--font-mono)',
                  border: '1px solid rgba(232,162,62,0.3)',
                  backdropFilter: 'blur(4px)',
                }}
              >
                {m.distance.toFixed(1)} mm
              </div>
            </Html>
          </group>
        );
      })}
    </group>
  );
}
