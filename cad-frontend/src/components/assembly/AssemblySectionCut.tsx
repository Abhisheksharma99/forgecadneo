/**
 * AssemblySectionCut -- Cross-section clipping plane for the entire assembly.
 *
 * Uses THREE.js clipping planes to cut through all parts simultaneously,
 * revealing internal structure. Unique to browser-based assembly viewers.
 *
 * Renders:
 * - A visible translucent plane at the cut position
 * - Clip plane applied to the R3F gl renderer
 *
 * Usage: Mount inside the R3F <Canvas> as a sibling to <AssemblyScene>.
 */
import { useRef, useEffect, useMemo } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useAssemblyStore } from './useAssemblyStore';

export function AssemblySectionCut() {
  const sectionEnabled = useAssemblyStore((s) => s.sectionEnabled);
  const sectionAxis = useAssemblyStore((s) => s.sectionAxis);
  const sectionPosition = useAssemblyStore((s) => s.sectionPosition);

  const { gl } = useThree();
  const planeRef = useRef<THREE.Mesh>(null);

  // Create clipping plane
  const clipPlane = useMemo(() => new THREE.Plane(), []);

  // Update clipping plane normal and constant based on axis and position
  useFrame(() => {
    if (!sectionEnabled) return;

    const normal = new THREE.Vector3();
    if (sectionAxis === 'x') normal.set(-1, 0, 0);
    else if (sectionAxis === 'y') normal.set(0, -1, 0);
    else normal.set(0, 0, -1);

    // Position ranges from -200 to 200 (world units)
    const constant = sectionPosition * 200;
    clipPlane.set(normal, constant);

    // Position the visible plane
    if (planeRef.current) {
      if (sectionAxis === 'x') {
        planeRef.current.position.set(-constant, 0, 0);
        planeRef.current.rotation.set(0, Math.PI / 2, 0);
      } else if (sectionAxis === 'y') {
        planeRef.current.position.set(0, -constant, 0);
        planeRef.current.rotation.set(Math.PI / 2, 0, 0);
      } else {
        planeRef.current.position.set(0, 0, -constant);
        planeRef.current.rotation.set(0, 0, 0);
      }
    }
  });

  // Enable/disable clipping on the renderer
  useEffect(() => {
    if (sectionEnabled) {
      gl.clippingPlanes = [clipPlane];
    } else {
      gl.clippingPlanes = [];
    }
    return () => {
      gl.clippingPlanes = [];
    };
  }, [sectionEnabled, gl, clipPlane]);

  if (!sectionEnabled) return null;

  return (
    <mesh ref={planeRef}>
      <planeGeometry args={[500, 500]} />
      <meshBasicMaterial
        color="#e8a23e"
        transparent
        opacity={0.06}
        side={THREE.DoubleSide}
        depthWrite={false}
      />
    </mesh>
  );
}
