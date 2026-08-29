/**
 * AssemblyMotionTraces -- NX-style motion tracing.
 *
 * For every part with `// [Motion]` kinematics, samples the part's centroid
 * trajectory over one full cycle (t in [0,1)) and draws it as a closed
 * polyline in the part's color -- the crank pin traces its circle, the piston
 * a straight stroke, a rod big-end its orbit. Static geometry, built once per
 * motion set; zero per-frame cost.
 *
 * Renders inside the model-space (Z-up) group in AssemblyScene.
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useAssemblyStore } from './useAssemblyStore';
import { compileMotions, computePartPose, type PartPose } from './assemblyRuntime';

const SAMPLES = 96;

export function AssemblyMotionTraces() {
  const parts = useAssemblyStore((s) => s.parts);
  const geometries = useAssemblyStore((s) => s.geometries);
  const motions = useAssemblyStore((s) => s.motions);
  const motionScope = useAssemblyStore((s) => s.motionScope);
  const showMotionTraces = useAssemblyStore((s) => s.showMotionTraces);

  const traces = useMemo(() => {
    if (!showMotionTraces || motions.length === 0) return [];

    const compiled = compileMotions(motions);
    const pose: PartPose = {
      position: new THREE.Vector3(),
      quaternion: new THREE.Quaternion(),
    };
    const result: { partId: string; line: THREE.Line }[] = [];

    for (const part of parts) {
      const partMotions = compiled.get(part.id);
      if (!partMotions || !part.visible) continue;

      // Trace the part's bbox centroid so the curve sits on the part body
      const geo = geometries[part.id];
      const localCenter = new THREE.Vector3();
      if (geo) {
        if (!geo.boundingBox) geo.computeBoundingBox();
        geo.boundingBox?.getCenter(localCenter);
      }

      const points: THREE.Vector3[] = [];
      for (let i = 0; i <= SAMPLES; i++) {
        const t = (i % SAMPLES) / SAMPLES; // closes the loop
        computePartPose(part, undefined, partMotions, { ...motionScope, t }, 1, pose);
        points.push(
          localCenter.clone().applyQuaternion(pose.quaternion).add(pose.position),
        );
      }

      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const material = new THREE.LineBasicMaterial({
        color: part.color || '#4a9eff',
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      });
      result.push({ partId: part.id, line: new THREE.Line(geometry, material) });
    }
    return result;
  }, [showMotionTraces, motions, motionScope, parts, geometries]);

  useEffect(() => {
    return () => {
      for (const t of traces) {
        t.line.geometry.dispose();
        (t.line.material as THREE.Material).dispose();
      }
    };
  }, [traces]);

  if (traces.length === 0) return null;

  return (
    <group>
      {traces.map((t) => (
        <primitive key={t.partId} object={t.line} />
      ))}
    </group>
  );
}
