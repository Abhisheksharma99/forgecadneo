/**
 * TypeScript types matching backend Pydantic schemas.
 * Keep in sync with app/schemas/feature_schema.py
 */

export type Units = 'mm';

export interface Material {
  name: string;
  density?: number;
  properties?: Record<string, any>;
}

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export interface Vector3D {
  x: number;
  y: number;
  z: number;
}

export interface Axis {
  origin: Point3D;
  direction: Vector3D;
}

// Feature types
export type FeatureType =
  | 'revolve'
  | 'extrude'
  | 'hole'
  | 'slot'
  | 'keyway'
  | 'taper'
  | 'fillet'
  | 'chamfer';

export interface RevolveProfile {
  points: Point3D[];
  closed: boolean;
}

export interface RevolveFeature {
  type: 'revolve';
  profile: RevolveProfile;
  axis?: Axis;
  angle: number;
  suppressed?: boolean;
}

export interface ExtrudeSketch {
  points: Point3D[];
  plane_normal?: Vector3D;
}

export interface ExtrudeFeature {
  type: 'extrude';
  sketch: ExtrudeSketch;
  depth: number;
  direction?: Vector3D;
  suppressed?: boolean;
}

export type HoleType = 'through' | 'blind' | 'countersink' | 'counterbore';

export interface HoleFeature {
  type: 'hole';
  center: Point3D;
  diameter: number;
  depth?: number;
  hole_type: HoleType;
  direction?: Vector3D;
  suppressed?: boolean;
}

export interface SlotFeature {
  type: 'slot';
  start: Point3D;
  end: Point3D;
  width: number;
  depth: number;
  rounded_ends?: boolean;
  suppressed?: boolean;
}

export interface FilletFeature {
  type: 'fillet';
  radius: number;
  edge_indices?: number[];
  suppressed?: boolean;
}

export interface ChamferFeature {
  type: 'chamfer';
  distance: number;
  angle?: number;
  edge_indices?: number[];
  suppressed?: boolean;
}

export type Feature =
  | RevolveFeature
  | ExtrudeFeature
  | HoleFeature
  | SlotFeature
  | FilletFeature
  | ChamferFeature;

export interface PartDefinition {
  name: string;
  units: Units;
  material?: Material;
  features: Feature[];
  version?: string;
  author?: string;
  timestamp?: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  part_definition?: PartDefinition;
}

export interface GeometryGenerationRequest {
  part_definition: PartDefinition;
  export_formats: ('step' | 'iges' | 'stl')[];
  tessellation_quality?: number;
}

export interface GeometryGenerationResponse {
  success: boolean;
  part_name: string;
  files: Record<string, string>;
  validation: ValidationResult;
  metadata?: Record<string, any>;
  errors?: string[];
}
