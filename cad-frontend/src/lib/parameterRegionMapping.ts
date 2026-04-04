/**
 * Parameter-Region Mapping — Heuristic engine that maps HybridParameters
 * to mesh regions based on name patterns and value-dimension matching.
 *
 * Pure logic module: no React, no Three.js rendering.
 */
import type { HybridParameter } from '../api/hybridAPI';

// --- Types ---

export type GeometricType = 'cylindrical' | 'planar' | 'prismatic' | 'complex';

export interface ClassifiedRegion {
  regionId: number;
  faceIndices: number[];
  centroid: { x: number; y: number; z: number };
  dimensions: { x: number; y: number; z: number };
  averageNormal: { x: number; y: number; z: number };
  surfaceArea: number;
  geometricType: GeometricType;
  estimatedDiameter?: number;
  dominantAxis: 'x' | 'y' | 'z';
  axialExtent: number;
}

export interface ParameterRegionMatch {
  paramName: string;
  regionId: number;
  score: number;
  matchReasons: string[];
}

// --- Parameter name patterns (reused from DimensionAnnotations) ---

const DIAMETER_PATTERN = /diameter|bore|hole.*d|_d$|_dia$|boss.*d/i;
const RADIUS_PATTERN = /radius|_r$|fillet|chamfer|round/i;
const HEIGHT_PATTERN = /height|_h$|tall/i;
const WIDTH_PATTERN = /width|_w$|length|_l$/i;
const DEPTH_PATTERN = /depth|thickness|_t$/i;
const SLOT_PATTERN = /slot|groove|channel/i;
const ANGLE_PATTERN = /angle|deg|rotation/i;

type ParamCategory = 'diameter' | 'radius' | 'height' | 'width' | 'depth' | 'slot' | 'angle' | 'generic';

function categorizeParameter(name: string): ParamCategory {
  if (DIAMETER_PATTERN.test(name)) return 'diameter';
  if (RADIUS_PATTERN.test(name)) return 'radius';
  if (HEIGHT_PATTERN.test(name)) return 'height';
  if (WIDTH_PATTERN.test(name)) return 'width';
  if (DEPTH_PATTERN.test(name)) return 'depth';
  if (SLOT_PATTERN.test(name)) return 'slot';
  if (ANGLE_PATTERN.test(name)) return 'angle';
  return 'generic';
}

// --- Region classification ---

export function classifyRegion(
  regionId: number,
  faceIndices: number[],
  centroid: { x: number; y: number; z: number },
  dimensions: { x: number; y: number; z: number },
  averageNormal: { x: number; y: number; z: number },
  surfaceArea: number,
): ClassifiedRegion {
  const { x: dx, y: dy, z: dz } = dimensions;
  const dims = [
    { axis: 'x' as const, val: dx },
    { axis: 'y' as const, val: dy },
    { axis: 'z' as const, val: dz },
  ].sort((a, b) => b.val - a.val);

  const largest = dims[0].val;
  const mid = dims[1].val;

  // Dominant axis is the one with the largest extent
  const dominantAxis = dims[0].axis;
  const axialExtent = largest;

  let geometricType: GeometricType = 'complex';
  let estimatedDiameter: number | undefined;

  // Cylindrical: two roughly equal dimensions perpendicular to dominant axis
  // and the normal is roughly perpendicular to dominant axis (radial)
  const crossDims = dims.filter(d => d.axis !== dominantAxis);
  if (crossDims.length === 2) {
    const ratio = Math.min(crossDims[0].val, crossDims[1].val) /
                  Math.max(crossDims[0].val, crossDims[1].val + 0.001);
    if (ratio > 0.6 && crossDims[0].val > 0.5) {
      // Check if the normal is roughly perpendicular to dominant axis (radial outward)
      const normalComponent = Math.abs(
        dominantAxis === 'x' ? averageNormal.x :
        dominantAxis === 'y' ? averageNormal.y :
        averageNormal.z
      );
      // For cylindrical surfaces, the average normal should NOT be aligned with the axis
      // (it points radially, averaging to near-zero axial component)
      if (normalComponent < 0.5) {
        geometricType = 'cylindrical';
        estimatedDiameter = (crossDims[0].val + crossDims[1].val) / 2;
      }
    }
  }

  // Planar: normal strongly aligned with one axis
  if (geometricType === 'complex') {
    const absNormal = {
      x: Math.abs(averageNormal.x),
      y: Math.abs(averageNormal.y),
      z: Math.abs(averageNormal.z),
    };
    const maxNormal = Math.max(absNormal.x, absNormal.y, absNormal.z);
    if (maxNormal > 0.85) {
      geometricType = 'planar';
    }
  }

  // Prismatic: elongated aspect ratio > 2.5:1
  if (geometricType === 'complex' && largest > 0.5) {
    if (mid > 0.01 && largest / (mid + 0.001) > 2.5) {
      geometricType = 'prismatic';
    }
  }

  return {
    regionId,
    faceIndices,
    centroid,
    dimensions,
    averageNormal,
    surfaceArea,
    geometricType,
    estimatedDiameter,
    dominantAxis,
    axialExtent,
  };
}

// --- Scoring ---

function nameTypeScore(category: ParamCategory, region: ClassifiedRegion): { score: number; reason: string } {
  switch (category) {
    case 'diameter':
      if (region.geometricType === 'cylindrical') return { score: 1.0, reason: 'name suggests diameter, region is cylindrical' };
      return { score: 0.2, reason: 'name suggests diameter' };
    case 'radius':
      if (region.geometricType === 'cylindrical') return { score: 0.8, reason: 'name suggests radius, region is cylindrical' };
      return { score: 0.15, reason: 'name suggests radius' };
    case 'height':
      if (region.dominantAxis === 'y') return { score: 0.9, reason: 'name suggests height, region extends along Y' };
      if (region.geometricType === 'planar') return { score: 0.6, reason: 'name suggests height, region is planar' };
      return { score: 0.2, reason: 'name suggests height' };
    case 'width':
      if (region.dominantAxis === 'x' || region.dominantAxis === 'z') return { score: 0.8, reason: 'name suggests width, region extends laterally' };
      return { score: 0.2, reason: 'name suggests width' };
    case 'depth':
      if (region.dominantAxis === 'z') return { score: 0.8, reason: 'name suggests depth, region extends along Z' };
      if (region.geometricType === 'planar') return { score: 0.6, reason: 'name suggests depth, region is planar' };
      return { score: 0.2, reason: 'name suggests depth' };
    case 'slot':
      if (region.geometricType === 'prismatic') return { score: 0.9, reason: 'name suggests slot, region is prismatic' };
      return { score: 0.15, reason: 'name suggests slot' };
    case 'angle':
      return { score: 0.1, reason: 'angle parameter — no direct geometric match' };
    case 'generic':
      return { score: 0.1, reason: 'generic parameter' };
  }
}

function valueMeasurementScore(
  paramValue: number,
  category: ParamCategory,
  region: ClassifiedRegion,
): { score: number; reason: string } {
  if (paramValue <= 0) return { score: 0, reason: 'non-positive value' };

  const tolerance = 0.20; // 20% tolerance for STL tessellation
  const { x: dx, y: dy, z: dz } = region.dimensions;

  let bestMatch = 0;
  let reason = '';

  const matchDim = (measured: number, label: string): void => {
    if (measured < 0.01) return;
    const ratio = Math.abs(paramValue - measured) / paramValue;
    const s = ratio <= tolerance ? 1 - (ratio / tolerance) : 0;
    if (s > bestMatch) {
      bestMatch = s;
      reason = `value ${paramValue.toFixed(1)} matches ${label} ${measured.toFixed(1)}mm`;
    }
  };

  if (category === 'diameter' && region.estimatedDiameter !== undefined) {
    matchDim(region.estimatedDiameter, 'diameter');
  } else if (category === 'radius' && region.estimatedDiameter !== undefined) {
    matchDim(region.estimatedDiameter / 2, 'radius');
  } else if (category === 'height') {
    matchDim(dy, 'height (Y)');
  } else if (category === 'width') {
    matchDim(dx, 'width (X)');
    matchDim(dz, 'width (Z)');
  } else if (category === 'depth') {
    matchDim(dz, 'depth (Z)');
    matchDim(dx, 'depth (X)');
  } else {
    // Generic: try all dimensions + diameter
    matchDim(dx, 'X extent');
    matchDim(dy, 'Y extent');
    matchDim(dz, 'Z extent');
    if (region.estimatedDiameter !== undefined) {
      matchDim(region.estimatedDiameter, 'diameter');
    }
  }

  return { score: bestMatch, reason: reason || 'no dimension match' };
}

// --- Main mapping function ---

const NAME_TYPE_WEIGHT = 0.4;
const VALUE_MATCH_WEIGHT = 0.4;
const UNIQUENESS_WEIGHT = 0.2;
const MIN_SCORE_THRESHOLD = 0.25;

export function computeParameterRegionMappings(
  parameters: HybridParameter[],
  regions: ClassifiedRegion[],
): ParameterRegionMatch[] {
  if (parameters.length === 0 || regions.length === 0) return [];

  const numericParams = parameters.filter(p => p.type === 'number');
  if (numericParams.length === 0) return [];

  // Score all (param, region) pairs
  const allScores: Array<{
    paramName: string;
    regionId: number;
    nameScore: number;
    valueScore: number;
    reasons: string[];
  }> = [];

  for (const param of numericParams) {
    const category = categorizeParameter(param.name);
    const paramVal = param.value as number;

    for (const region of regions) {
      const nt = nameTypeScore(category, region);
      const vm = valueMeasurementScore(paramVal, category, region);

      const reasons: string[] = [];
      if (nt.score > 0.3) reasons.push(nt.reason);
      if (vm.score > 0.3) reasons.push(vm.reason);

      allScores.push({
        paramName: param.name,
        regionId: region.regionId,
        nameScore: nt.score,
        valueScore: vm.score,
        reasons,
      });
    }
  }

  // Compute uniqueness: how many regions does each param have strong signal for?
  const paramRegionCounts = new Map<string, number>();
  for (const s of allScores) {
    const composite = s.nameScore * NAME_TYPE_WEIGHT + s.valueScore * VALUE_MATCH_WEIGHT;
    if (composite > 0.2) {
      paramRegionCounts.set(s.paramName, (paramRegionCounts.get(s.paramName) ?? 0) + 1);
    }
  }

  // Final scoring with uniqueness bonus
  const results: ParameterRegionMatch[] = [];
  for (const s of allScores) {
    const count = paramRegionCounts.get(s.paramName) ?? 1;
    const uniquenessBonus = count === 1 ? 1.0 : count <= 3 ? 0.5 : 0.1;

    const score =
      s.nameScore * NAME_TYPE_WEIGHT +
      s.valueScore * VALUE_MATCH_WEIGHT +
      uniquenessBonus * UNIQUENESS_WEIGHT;

    if (score >= MIN_SCORE_THRESHOLD && s.reasons.length > 0) {
      results.push({
        paramName: s.paramName,
        regionId: s.regionId,
        score,
        matchReasons: s.reasons,
      });
    }
  }

  // Greedy assignment: for each parameter, keep only the best region match
  const bestByParam = new Map<string, ParameterRegionMatch>();
  for (const r of results) {
    const existing = bestByParam.get(r.paramName);
    if (!existing || r.score > existing.score) {
      bestByParam.set(r.paramName, r);
    }
  }

  return Array.from(bestByParam.values()).sort((a, b) => b.score - a.score);
}

/**
 * Look up which parameters map to a given region.
 */
export function getParamsForRegion(
  regionId: number,
  mappings: ParameterRegionMatch[],
): ParameterRegionMatch[] {
  return mappings.filter(m => m.regionId === regionId);
}

/**
 * Look up which region a parameter maps to.
 */
export function getRegionForParam(
  paramName: string,
  mappings: ParameterRegionMatch[],
): ParameterRegionMatch | undefined {
  return mappings.find(m => m.paramName === paramName);
}
