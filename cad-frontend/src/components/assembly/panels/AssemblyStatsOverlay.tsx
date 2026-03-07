/**
 * AssemblyStatsOverlay -- Floating HUD showing live assembly metrics.
 *
 * Displays: part count, assembly steps, total triangles, bounding box,
 * center of mass, and assembly completion percentage.
 *
 * Unique differentiator: real-time mesh analytics computed from
 * loaded BufferGeometry data — no competitor does this in-browser.
 */
import { useMemo } from 'react';
import * as THREE from 'three';
import { useAssemblyStore } from '../useAssemblyStore';

/**
 * Compute the volume of a mesh using the signed tetrahedron method.
 * Each triangle forms a tetrahedron with the origin; the signed volume
 * of that tetrahedron is added up, and the absolute value gives the
 * enclosed volume.  Result is in cubic model-units (mm³).
 */
function computeMeshVolume(geometry: THREE.BufferGeometry): number {
  const pos = geometry.getAttribute('position');
  if (!pos) return 0;

  const index = geometry.index;
  let volume = 0;

  const triCount = index ? index.count / 3 : pos.count / 3;

  for (let i = 0; i < triCount; i++) {
    let i0: number, i1: number, i2: number;
    if (index) {
      i0 = index.getX(i * 3);
      i1 = index.getX(i * 3 + 1);
      i2 = index.getX(i * 3 + 2);
    } else {
      i0 = i * 3;
      i1 = i * 3 + 1;
      i2 = i * 3 + 2;
    }

    const v1x = pos.getX(i0), v1y = pos.getY(i0), v1z = pos.getZ(i0);
    const v2x = pos.getX(i1), v2y = pos.getY(i1), v2z = pos.getZ(i1);
    const v3x = pos.getX(i2), v3y = pos.getY(i2), v3z = pos.getZ(i2);

    volume +=
      (v1x * (v2y * v3z - v3y * v2z) -
       v2x * (v1y * v3z - v3y * v1z) +
       v3x * (v1y * v2z - v2y * v1z)) / 6.0;
  }

  return Math.abs(volume);
}

/** Material densities in g/cm³ for common engineering presets. */
const MATERIAL_DENSITIES: Record<string, number> = {
  default: 1.2,     // generic plastic, g/cm³
  steel: 7.85,
  aluminum: 2.7,
  brass: 8.5,
  copper: 8.96,
  titanium: 4.51,
  plastic: 1.2,
  wood: 0.6,
  rubber: 1.1,
  glass: 2.5,
  carbon: 1.6,      // carbon fiber composite
};

export function AssemblyStatsOverlay() {
  const parts = useAssemblyStore((s) => s.parts);
  const geometries = useAssemblyStore((s) => s.geometries);
  const explodeProgress = useAssemblyStore((s) => s.explodeProgress);

  const stats = useMemo(() => {
    let totalTriangles = 0;
    let totalVertices = 0;
    let totalVolumeMm3 = 0;
    let totalWeightG = 0;
    const overallBox = new THREE.Box3();
    const massCenter = new THREE.Vector3();
    let validGeoCount = 0;

    parts.forEach((part) => {
      if (!part.visible) return;
      const geo = geometries[part.id];
      if (!geo) return;

      // Triangle / vertex counts
      const posAttr = geo.getAttribute('position');
      if (posAttr) {
        const vCount = posAttr.count;
        totalVertices += vCount;
        totalTriangles += geo.index ? geo.index.count / 3 : vCount / 3;
      }

      // Volume (mm³) via signed tetrahedron method
      const partVolume = computeMeshVolume(geo);
      totalVolumeMm3 += partVolume;

      // Estimated weight: convert mm³ to cm³ (/1000), then multiply by density (g/cm³)
      const density =
        MATERIAL_DENSITIES[(part as any).materialPreset || 'default'] ??
        MATERIAL_DENSITIES.default;
      totalWeightG += (partVolume / 1000) * density;

      // Bounding box — offset by assembled position
      geo.computeBoundingBox();
      if (geo.boundingBox) {
        const partBox = geo.boundingBox.clone();
        const offset = new THREE.Vector3(...part.assembledPosition);
        partBox.translate(offset);
        overallBox.union(partBox);
      }

      // Center of mass approximation (centroid average)
      const partCenter = new THREE.Vector3(...part.assembledPosition);
      massCenter.add(partCenter);
      validGeoCount++;
    });

    if (validGeoCount > 0) {
      massCenter.divideScalar(validGeoCount);
    }

    const size = new THREE.Vector3();
    if (!overallBox.isEmpty()) {
      overallBox.getSize(size);
    }

    const maxStep = Math.max(...parts.map((p) => p.assemblyStep), 0);
    const uniqueModules = new Set(parts.map((p) => p.name.replace(/ #\d+$/, ''))).size;

    return {
      partCount: parts.length,
      uniqueModules,
      assemblySteps: maxStep + 1,
      totalTriangles: Math.round(totalTriangles),
      totalVertices,
      boundingBox: {
        x: size.x.toFixed(1),
        y: size.y.toFixed(1),
        z: size.z.toFixed(1),
      },
      centerOfMass: {
        x: massCenter.x.toFixed(1),
        y: massCenter.y.toFixed(1),
        z: massCenter.z.toFixed(1),
      },
      assemblyProgress: ((1 - explodeProgress) * 100).toFixed(0),
      totalVolumeCm3: totalVolumeMm3 / 1000,
      estimatedWeightG: totalWeightG,
    };
  }, [parts, geometries, explodeProgress]);

  if (parts.length === 0) return null;

  return (
    <div className="absolute top-14 right-3 z-10 glass rounded-xl border border-[var(--border-subtle)] w-52 select-none">
      {/* Header */}
      <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between">
        <span
          className="text-[10px] text-[var(--text-subtle)] uppercase tracking-wider"
          style={{ fontFamily: 'var(--font-mono)' }}
        >
          Assembly Stats
        </span>
        <span
          className="text-[10px] text-[var(--accent)] font-medium"
          style={{ fontFamily: 'var(--font-mono)' }}
        >
          {stats.assemblyProgress}% built
        </span>
      </div>

      <div className="px-3 py-2 space-y-1.5">
        <StatRow label="Parts" value={`${stats.partCount} (${stats.uniqueModules} unique)`} />
        <StatRow label="Steps" value={String(stats.assemblySteps)} />
        <StatRow
          label="Triangles"
          value={stats.totalTriangles > 1000
            ? `${(stats.totalTriangles / 1000).toFixed(1)}K`
            : String(stats.totalTriangles)
          }
        />
        <StatRow
          label="Vertices"
          value={stats.totalVertices > 1000
            ? `${(stats.totalVertices / 1000).toFixed(1)}K`
            : String(stats.totalVertices)
          }
        />

        <div className="h-px bg-[var(--border-subtle)] my-1" />

        <StatRow
          label="Envelope"
          value={`${stats.boundingBox.x} x ${stats.boundingBox.y} x ${stats.boundingBox.z}`}
        />
        <StatRow
          label="Centroid"
          value={`(${stats.centerOfMass.x}, ${stats.centerOfMass.y}, ${stats.centerOfMass.z})`}
        />

        <div className="h-px bg-[var(--border-subtle)] my-1" />

        <StatRow
          label="Volume"
          value={`${stats.totalVolumeCm3.toFixed(1)} cm³`}
        />
        <StatRow
          label="Est. Weight"
          value={
            stats.estimatedWeightG >= 1000
              ? `${(stats.estimatedWeightG / 1000).toFixed(1)} kg`
              : `${stats.estimatedWeightG.toFixed(1)} g`
          }
        />
      </div>
    </div>
  );
}

function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between items-center">
      <span className="text-[10px] text-[var(--text-muted)]">{label}</span>
      <span
        className="text-[10px] text-[var(--text-secondary)] text-right"
        style={{ fontFamily: 'var(--font-mono)' }}
      >
        {value}
      </span>
    </div>
  );
}
