/**
 * AssemblyTracelines -- NX-style dashed leader lines for exploded views.
 *
 * When the assembly is exploded, each part gets a dashed traceline from its
 * assembled centroid to its current (exploded) centroid, showing where the
 * part belongs -- like tracelines in Siemens NX / SolidWorks exploded views.
 *
 * Line objects are created once per layout; endpoints and visibility update
 * imperatively in the frame loop (no geometry rebuilds while scrubbing the
 * explode slider). Renders inside the model-space (Z-up) group.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useAssemblyStore } from './useAssemblyStore';
import { computeExplodeLayout, type ExplodeEntry } from './explodeLayout';

const TRACELINE_COLOR = '#9a9a9a';

interface Traceline {
  partId: string;
  entry: ExplodeEntry;
  line: THREE.Line;
  anchor: THREE.Mesh;
}

const _end = new THREE.Vector3();

export function AssemblyTracelines() {
  const parts = useAssemblyStore((s) => s.parts);
  const geometries = useAssemblyStore((s) => s.geometries);
  const explodeDistance = useAssemblyStore((s) => s.explodeDistance);

  const lastProgressRef = useRef(-1);

  // Build line objects once per layout change
  const tracelines = useMemo<Traceline[]>(() => {
    const layout = computeExplodeLayout(parts, geometries, explodeDistance);
    const result: Traceline[] = [];

    for (const part of parts) {
      const entry = layout.get(part.id);
      if (!entry || entry.offset.lengthSq() < 0.01) continue;

      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(6), 3),
      );
      const material = new THREE.LineDashedMaterial({
        color: TRACELINE_COLOR,
        dashSize: 3,
        gapSize: 2,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      });
      const line = new THREE.Line(geometry, material);
      line.frustumCulled = false;
      line.visible = false;

      const anchor = new THREE.Mesh(
        new THREE.SphereGeometry(1, 8, 8),
        new THREE.MeshBasicMaterial({
          color: TRACELINE_COLOR,
          transparent: true,
          opacity: 0.7,
        }),
      );
      anchor.position.copy(entry.assembledCentroid);
      anchor.visible = false;

      result.push({ partId: part.id, entry, line, anchor });
    }
    // Force endpoint refresh on next frame
    lastProgressRef.current = -1;
    return result;
  }, [parts, geometries, explodeDistance]);

  // Dispose GPU resources when the layout is rebuilt or unmounted
  useEffect(() => {
    return () => {
      for (const t of tracelines) {
        t.line.geometry.dispose();
        (t.line.material as THREE.Material).dispose();
        t.anchor.geometry.dispose();
        (t.anchor.material as THREE.Material).dispose();
      }
    };
  }, [tracelines]);

  // Imperative endpoint/visibility updates -- no React re-renders
  useFrame(() => {
    const s = useAssemblyStore.getState();
    const progress = s.explodeProgress;
    const progressChanged = progress !== lastProgressRef.current;
    lastProgressRef.current = progress;

    const show = progress > 0.02;

    for (const t of tracelines) {
      const part = s.parts.find((p) => p.id === t.partId);
      const visible =
        show &&
        !!part?.visible &&
        (s.isolatedPartId === null || s.isolatedPartId === t.partId);

      t.line.visible = visible;
      t.anchor.visible = visible;
      if (!visible || !progressChanged) continue;

      const start = t.entry.assembledCentroid;
      // Manual explode override (drag-edited layout) wins over auto layout
      if (part?.explodedPosition) {
        _end.set(
          part.explodedPosition[0] - part.assembledPosition[0],
          part.explodedPosition[1] - part.assembledPosition[1],
          part.explodedPosition[2] - part.assembledPosition[2],
        );
        _end.multiplyScalar(progress).add(start);
      } else {
        _end.copy(start).addScaledVector(t.entry.offset, progress);
      }

      const positions = t.line.geometry.getAttribute('position') as THREE.BufferAttribute;
      positions.setXYZ(0, start.x, start.y, start.z);
      positions.setXYZ(1, _end.x, _end.y, _end.z);
      positions.needsUpdate = true;
      t.line.geometry.computeBoundingSphere();
      t.line.computeLineDistances();
    }
  });

  if (tracelines.length === 0) return null;

  return (
    <group>
      {tracelines.map((t) => (
        <group key={t.partId}>
          <primitive object={t.line} />
          <primitive object={t.anchor} />
        </group>
      ))}
    </group>
  );
}
