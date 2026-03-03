/**
 * DimensionAnnotations — CAD-style dimension lines overlaid on the 3D model.
 * Shows width (X), height (Y), and depth (Z) from the bounding box.
 * Also renders feature-level annotations (diameters, radii, slots) from parameters.
 */
import { useMemo } from 'react';
import { Html, Line } from '@react-three/drei';
import * as THREE from 'three';
import type { HybridParameter } from '../../api/hybridAPI';

interface DimensionAnnotationsProps {
  boundingBox: THREE.Box3;
  parameters?: HybridParameter[];
}

const ANNOTATION_COLOR = '#e8a23e';

// --- Parameter classification ---

type FeatureType = 'diameter' | 'radius' | 'slot';

interface FeatureParam {
  param: HybridParameter;
  featureType: FeatureType;
}

const BOUNDING_PATTERN = /^(width|length|height|depth|thickness)$/i;
const DIAMETER_PATTERN = /diameter|bore|hole.*d|_d$/i;
const RADIUS_PATTERN = /radius|_r$|fillet|chamfer/i;
const SLOT_PATTERN = /slot/i;

function classifyParameters(
  parameters: HybridParameter[] | undefined,
): FeatureParam[] {
  if (!parameters) return [];

  return parameters
    .filter((p) => p.type === 'number' && !BOUNDING_PATTERN.test(p.name))
    .reduce<FeatureParam[]>((acc, param) => {
      if (DIAMETER_PATTERN.test(param.name)) {
        acc.push({ param, featureType: 'diameter' });
      } else if (RADIUS_PATTERN.test(param.name)) {
        acc.push({ param, featureType: 'radius' });
      } else if (SLOT_PATTERN.test(param.name)) {
        acc.push({ param, featureType: 'slot' });
      }
      return acc;
    }, []);
}

// --- Glass label used by all annotations ---

function GlassLabel({ position, text }: { position: THREE.Vector3; text: string }) {
  return (
    <Html position={position} center style={{ pointerEvents: 'none' }}>
      <div
        className="glass px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] text-[11px] text-[var(--text-primary)] whitespace-nowrap shadow-lg"
        style={{ fontFamily: 'var(--font-mono)' }}
      >
        {text}
      </div>
    </Html>
  );
}

// --- Match a parameter to an axis based on its name ---

function matchParameterToAxis(
  parameters: HybridParameter[] | undefined,
  axis: 'x' | 'y' | 'z',
): HybridParameter | undefined {
  if (!parameters) return undefined;

  const patterns: Record<string, RegExp> = {
    x: /width|length/i,
    y: /height/i,
    z: /depth|thickness/i,
  };

  return parameters.find(
    (p) => p.type === 'number' && patterns[axis].test(p.name),
  );
}

// --- Single dimension annotation: two extension lines + dimension line + label ---

function DimensionLine({
  start,
  end,
  label,
  extensionDir,
  extensionLength,
}: {
  start: THREE.Vector3;
  end: THREE.Vector3;
  label: string;
  extensionDir: THREE.Vector3;
  extensionLength: number;
}) {
  const midpoint = useMemo(
    () => new THREE.Vector3().lerpVectors(start, end, 0.5),
    [start, end],
  );

  const ext1Start = useMemo(
    () => start.clone().sub(extensionDir.clone().multiplyScalar(extensionLength * 0.3)),
    [start, extensionDir, extensionLength],
  );
  const ext1End = useMemo(
    () => start.clone().add(extensionDir.clone().multiplyScalar(extensionLength * 0.3)),
    [start, extensionDir, extensionLength],
  );
  const ext2Start = useMemo(
    () => end.clone().sub(extensionDir.clone().multiplyScalar(extensionLength * 0.3)),
    [end, extensionDir, extensionLength],
  );
  const ext2End = useMemo(
    () => end.clone().add(extensionDir.clone().multiplyScalar(extensionLength * 0.3)),
    [end, extensionDir, extensionLength],
  );

  return (
    <group>
      {/* Extension lines (perpendicular ticks) */}
      <Line points={[ext1Start, ext1End]} color={ANNOTATION_COLOR} lineWidth={1.5} />
      <Line points={[ext2Start, ext2End]} color={ANNOTATION_COLOR} lineWidth={1.5} />

      {/* Dimension line (connecting) */}
      <Line points={[start, end]} color={ANNOTATION_COLOR} lineWidth={1.5} dashed dashSize={2} gapSize={1} />

      {/* Dot markers at each end */}
      <mesh position={start}>
        <sphereGeometry args={[0.8, 8, 8]} />
        <meshBasicMaterial color={ANNOTATION_COLOR} />
      </mesh>
      <mesh position={end}>
        <sphereGeometry args={[0.8, 8, 8]} />
        <meshBasicMaterial color={ANNOTATION_COLOR} />
      </mesh>

      {/* Label */}
      <GlassLabel position={midpoint} text={label} />
    </group>
  );
}

// --- Diameter annotation: horizontal dashed line with ⌀ prefix ---

function DiameterAnnotation({
  center,
  value,
  label,
  extLen,
}: {
  center: THREE.Vector3;
  value: number;
  label: string;
  extLen: number;
}) {
  const halfVal = value / 2;
  const left = useMemo(() => new THREE.Vector3(center.x - halfVal, center.y, center.z), [center, halfVal]);
  const right = useMemo(() => new THREE.Vector3(center.x + halfVal, center.y, center.z), [center, halfVal]);
  const mid = useMemo(() => center.clone(), [center]);

  // Vertical ticks at each end
  const tickDir = useMemo(() => new THREE.Vector3(0, 0, 1), []);

  return (
    <group>
      {/* Tick marks */}
      <Line
        points={[
          left.clone().sub(tickDir.clone().multiplyScalar(extLen * 0.25)),
          left.clone().add(tickDir.clone().multiplyScalar(extLen * 0.25)),
        ]}
        color={ANNOTATION_COLOR}
        lineWidth={1.5}
      />
      <Line
        points={[
          right.clone().sub(tickDir.clone().multiplyScalar(extLen * 0.25)),
          right.clone().add(tickDir.clone().multiplyScalar(extLen * 0.25)),
        ]}
        color={ANNOTATION_COLOR}
        lineWidth={1.5}
      />

      {/* Dashed diameter line */}
      <Line points={[left, right]} color={ANNOTATION_COLOR} lineWidth={1.5} dashed dashSize={1.5} gapSize={1} />

      {/* Dot markers */}
      <mesh position={left}>
        <sphereGeometry args={[0.6, 8, 8]} />
        <meshBasicMaterial color={ANNOTATION_COLOR} />
      </mesh>
      <mesh position={right}>
        <sphereGeometry args={[0.6, 8, 8]} />
        <meshBasicMaterial color={ANNOTATION_COLOR} />
      </mesh>

      {/* Label with ⌀ prefix */}
      <GlassLabel position={mid} text={`⌀ ${label}: ${value.toFixed(1)}mm`} />
    </group>
  );
}

// --- Radius annotation: short line with R prefix ---

function RadiusAnnotation({
  position,
  value,
  label,
}: {
  position: THREE.Vector3;
  value: number;
  label: string;
}) {
  const endPoint = useMemo(
    () => new THREE.Vector3(position.x + value, position.y, position.z),
    [position, value],
  );
  const mid = useMemo(
    () => new THREE.Vector3().lerpVectors(position, endPoint, 0.5),
    [position, endPoint],
  );

  return (
    <group>
      {/* Radius line */}
      <Line points={[position, endPoint]} color={ANNOTATION_COLOR} lineWidth={1.5} />

      {/* Dot at origin */}
      <mesh position={position}>
        <sphereGeometry args={[0.6, 8, 8]} />
        <meshBasicMaterial color={ANNOTATION_COLOR} />
      </mesh>

      {/* Arrow dot at end */}
      <mesh position={endPoint}>
        <sphereGeometry args={[0.5, 8, 8]} />
        <meshBasicMaterial color={ANNOTATION_COLOR} />
      </mesh>

      {/* Label with R prefix */}
      <GlassLabel position={mid} text={`R ${label}: ${value.toFixed(1)}mm`} />
    </group>
  );
}

// --- Slot / generic feature annotation: linear dimension ---

function SlotAnnotation({
  center,
  value,
  label,
  extLen,
}: {
  center: THREE.Vector3;
  value: number;
  label: string;
  extLen: number;
}) {
  const halfVal = value / 2;
  const start = useMemo(() => new THREE.Vector3(center.x - halfVal, center.y, center.z), [center, halfVal]);
  const end = useMemo(() => new THREE.Vector3(center.x + halfVal, center.y, center.z), [center, halfVal]);
  const extensionDir = useMemo(() => new THREE.Vector3(0, 0, 1), []);

  return (
    <DimensionLine
      start={start}
      end={end}
      label={`${label}: ${value.toFixed(1)}mm`}
      extensionDir={extensionDir}
      extensionLength={extLen}
    />
  );
}

// --- Main component ---

export function DimensionAnnotations({ boundingBox, parameters }: DimensionAnnotationsProps) {
  const dimensions = useMemo(() => {
    const min = boundingBox.min;
    const max = boundingBox.max;
    const size = new THREE.Vector3();
    boundingBox.getSize(size);

    const offset = Math.max(size.x, size.y, size.z) * 0.15;

    // Width (X): line below the model, offset in -Y
    const widthStart = new THREE.Vector3(min.x, min.y - offset, max.z);
    const widthEnd = new THREE.Vector3(max.x, min.y - offset, max.z);
    const widthExtDir = new THREE.Vector3(0, 0, 1);

    // Height (Y): line to the right, offset in +X
    const heightStart = new THREE.Vector3(max.x + offset, min.y, max.z);
    const heightEnd = new THREE.Vector3(max.x + offset, max.y, max.z);
    const heightExtDir = new THREE.Vector3(1, 0, 0);

    // Depth (Z): line behind, offset in +X
    const depthStart = new THREE.Vector3(max.x + offset, min.y - offset, min.z);
    const depthEnd = new THREE.Vector3(max.x + offset, min.y - offset, max.z);
    const depthExtDir = new THREE.Vector3(0, 1, 0);

    const extLen = offset * 0.6;

    const xParam = matchParameterToAxis(parameters, 'x');
    const yParam = matchParameterToAxis(parameters, 'y');
    const zParam = matchParameterToAxis(parameters, 'z');

    const formatLabel = (
      value: number,
      param?: HybridParameter,
    ) => {
      const mm = `${value.toFixed(1)}mm`;
      if (param) return `${param.displayName || param.name}: ${mm}`;
      return mm;
    };

    return {
      boundingDims: [
        {
          key: 'width',
          start: widthStart,
          end: widthEnd,
          label: formatLabel(size.x, xParam),
          extensionDir: widthExtDir,
          extensionLength: extLen,
        },
        {
          key: 'height',
          start: heightStart,
          end: heightEnd,
          label: formatLabel(size.y, yParam),
          extensionDir: heightExtDir,
          extensionLength: extLen,
        },
        {
          key: 'depth',
          start: depthStart,
          end: depthEnd,
          label: formatLabel(size.z, zParam),
          extensionDir: depthExtDir,
          extensionLength: extLen,
        },
      ],
      min,
      max,
      size,
      offset,
      extLen,
    };
  }, [boundingBox, parameters]);

  const featureParams = useMemo(
    () => classifyParameters(parameters),
    [parameters],
  );

  const { boundingDims, min, max, offset, extLen } = dimensions;

  // Feature annotations are placed below the width dimension line on the front face (max.z)
  const centerX = (min.x + max.x) / 2;
  const baseY = min.y - offset * 2; // below the width dimension
  const spacing = offset * 0.8;
  const frontZ = max.z;

  return (
    <group>
      {/* Bounding-box dimensions */}
      {boundingDims.map((d) => (
        <DimensionLine
          key={d.key}
          start={d.start}
          end={d.end}
          label={d.label}
          extensionDir={d.extensionDir}
          extensionLength={d.extensionLength}
        />
      ))}

      {/* Feature annotations */}
      {featureParams.map((fp, i) => {
        const y = baseY - i * spacing;
        const value = fp.param.value as number;
        const label = fp.param.displayName || fp.param.name;

        if (fp.featureType === 'diameter') {
          return (
            <DiameterAnnotation
              key={`feat-${fp.param.name}`}
              center={new THREE.Vector3(centerX, y, frontZ)}
              value={value}
              label={label}
              extLen={extLen}
            />
          );
        }

        if (fp.featureType === 'radius') {
          return (
            <RadiusAnnotation
              key={`feat-${fp.param.name}`}
              position={new THREE.Vector3(centerX, y, frontZ)}
              value={value}
              label={label}
            />
          );
        }

        // slot
        return (
          <SlotAnnotation
            key={`feat-${fp.param.name}`}
            center={new THREE.Vector3(centerX, y, frontZ)}
            value={value}
            label={label}
            extLen={extLen}
          />
        );
      })}
    </group>
  );
}
