/**
 * Assembly data model types.
 *
 * Defines the shape of an assembly: parts, constraints, animation sequences.
 * These types are used by the assembly viewer, store, and animation system.
 */

// ---- Core Assembly Types ----

export interface AssemblyPart {
  /** Unique identifier within the assembly */
  id: string;
  /** Human-readable name shown in the tree panel */
  name: string;
  /** URL, ArrayBuffer, or Uint8Array source for the STL geometry */
  stlSource: string | ArrayBuffer | Uint8Array;
  /** Final assembled position (world space) */
  assembledPosition: [number, number, number];
  /** Final assembled rotation (Euler angles in radians) */
  assembledRotation: [number, number, number];
  /** Exploded position -- computed automatically if not set */
  explodedPosition?: [number, number, number];
  /** Exploded rotation */
  explodedRotation?: [number, number, number];
  /** Material preset key (from MATERIAL_PRESETS in useViewerState) */
  materialPreset?: string;
  /** Custom color override (hex string) */
  color?: string;
  /** Opacity override for ghost/transparent views (0..1) */
  opacity?: number;
  /** Whether this part is visible in the scene */
  visible: boolean;
  /** Whether this part is locked (non-interactive) */
  locked: boolean;
  /** Assembly step index -- determines animation order */
  assemblyStep: number;
  /** Parent part ID for hierarchical assemblies */
  parentId?: string;
  /** Metadata: mass, material name, part number, etc. */
  metadata?: Record<string, string | number>;
}

/**
 * A kinematic motion applied to a part, driven by a normalized time
 * parameter `t` in [0, 1) -- one full mechanism cycle per t cycle
 * (mirrors OpenSCAD's $t animation convention).
 *
 * Parsed from `// [Motion]` annotations in AI-generated OpenSCAD:
 *   // [Motion] crankshaft: rotate axis=[1,0,0] origin=[0,0,30] angle=360*t
 *   // [Motion] piston: translate axis=[0,0,1] dist=crank_r*cos(360*t)
 */
export interface PartMotion {
  /** Part this motion applies to (AssemblyPart.id) */
  partId: string;
  kind: 'rotate' | 'translate';
  /** Motion axis in model (OpenSCAD, Z-up) coordinates */
  axis: [number, number, number];
  /** Pivot point for rotations, in model coordinates */
  origin: [number, number, number];
  /** Expression of t: degrees for rotate, mm for translate */
  expr: string;
}

export interface AssemblyConstraint {
  /** Unique constraint ID */
  id: string;
  /** Type of mechanical constraint */
  type:
    | 'coincident'
    | 'concentric'
    | 'tangent'
    | 'parallel'
    | 'perpendicular'
    | 'fixed'
    | 'distance';
  /** First part involved (treated as reference/fixed) */
  partIdA: string;
  /** Second part involved (adjusted to satisfy constraint) */
  partIdB: string;
  /** Reference geometry on part A (face index, edge index, or named feature) */
  referenceA?: string;
  /** Reference geometry on part B */
  referenceB?: string;
  /** Constraint parameter (e.g., distance value for 'distance' type) */
  value?: number;
  /** Whether this constraint is active */
  active: boolean;
}

export interface AssemblySequenceStep {
  /** Step index (0-based) */
  index: number;
  /** Part IDs placed in this step */
  partIds: string[];
  /** Duration of this step's animation in seconds */
  duration: number;
  /** Optional label for the step */
  label?: string;
  /** Animation approach direction for parts in this step */
  approachDirection?: [number, number, number];
}

export interface AssemblyDefinition {
  /** Assembly name */
  name: string;
  /** All parts in the assembly */
  parts: AssemblyPart[];
  /** Mechanical constraints between parts */
  constraints: AssemblyConstraint[];
  /** Ordered assembly sequence */
  sequence: AssemblySequenceStep[];
  /** Global explode distance multiplier */
  explodeDistance: number;
  /** Assembly metadata */
  metadata?: Record<string, string | number>;
}

// ---- Animation Types ----

export type EasingFunction =
  | 'linear'
  | 'easeInOut'
  | 'easeInOutCubic'
  | 'easeOutBack'
  | 'easeOutElastic'
  | 'easeInOutQuart';

export interface AnimationKeyframe {
  /** Time in seconds from animation start */
  time: number;
  /** Part ID this keyframe applies to */
  partId: string;
  /** Target position at this keyframe */
  position: [number, number, number];
  /** Target rotation at this keyframe */
  rotation: [number, number, number];
  /** Easing to use arriving at this keyframe */
  easing: EasingFunction;
}

export interface AssemblyTimeline {
  /** Total duration in seconds */
  totalDuration: number;
  /** All keyframes sorted by time */
  keyframes: AnimationKeyframe[];
  /** Playback speed multiplier */
  speed: number;
}
