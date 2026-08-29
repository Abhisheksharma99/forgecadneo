/**
 * Assembly viewer module -- public exports.
 */

// Main viewer component
export { AssemblyViewer } from './AssemblyViewer';

// Scene components
export { AssemblyScene } from './AssemblyScene';
export { AssemblyPartMesh } from './AssemblyPartMesh';
export { AssemblySectionCut } from './AssemblySectionCut';
export { AssemblyMeasurement } from './AssemblyMeasurement';

// State management
export { useAssemblyStore, EASING_FUNCTIONS, computeExplodedPosition } from './useAssemblyStore';
export type { InteractionMode } from './useAssemblyStore';

// Animation runtime (imperative, no per-frame React)
export {
  compileMotions,
  computePartPose,
  registerPartObject,
  unregisterPartObject,
  getPartObject,
} from './assemblyRuntime';
export type { PartPose, CompiledMotion } from './assemblyRuntime';
export { computeExplodeLayout } from './explodeLayout';
export type { ExplodeEntry } from './explodeLayout';

// Constraints
export { solveConstraints, buildDependencyGraph, generateAssemblySteps } from './constraints';
export type { ConstraintResult, DependencyGraph } from './constraints';

// Snap detection
export { useSnapDetection, computeSnapResult } from './useSnapDetection';
export type { SnapResult } from './useSnapDetection';

// UI Panels
export { AssemblyToolbarEnhanced } from './panels/AssemblyToolbarEnhanced';
export { AssemblyTreePanel } from './panels/AssemblyTreePanel';
export { AssemblyTimelinePanel } from './panels/AssemblyTimelinePanel';
export { PartPropertiesPanel } from './panels/PartPropertiesPanel';
export { AssemblyBOMPanel } from './panels/AssemblyBOMPanel';
export { AssemblyInstructionsPanel } from './panels/AssemblyInstructionsPanel';
export { AssemblyStatsOverlay } from './panels/AssemblyStatsOverlay';
export { AssemblyContextMenu } from './panels/AssemblyContextMenu';
