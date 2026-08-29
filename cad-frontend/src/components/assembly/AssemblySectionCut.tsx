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

  // Update clipping plane normal and constant based on axis and position.
  // The axis labels refer to MODEL (OpenSCAD Z-up) axes; the assembly group
  // rotates model space into three.js Y-up world, so: model X -> world X,
  // model Y -> world -Z, model Z -> world Y.
  useFrame(() => {
    if (!sectionEnabled) return;

    // Cut coordinate along the model axis (-200..200 model units)
    const v = sectionPosition * 200;

    if (sectionAxis === 'x') {
      // keep model x < v  (world x < v)
      clipPlane.set(new THREE.Vector3(-1, 0, 0), v);
      planeRef.current?.position.set(v, 0, 0);
      planeRef.current?.rotation.set(0, Math.PI / 2, 0);
    } else if (sectionAxis === 'y') {
      // model y = -world z; keep model y < v  =>  world z > -v
      clipPlane.set(new THREE.Vector3(0, 0, 1), v);
      planeRef.current?.position.set(0, 0, -v);
      planeRef.current?.rotation.set(0, 0, 0);
    } else {
      // model z = world y; keep model z < v  =>  world y < v
      clipPlane.set(new THREE.Vector3(0, -1, 0), v);
      planeRef.current?.position.set(0, v, 0);
      planeRef.current?.rotation.set(Math.PI / 2, 0, 0);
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
