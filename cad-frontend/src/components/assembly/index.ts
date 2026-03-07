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

// Animation
export { useAssemblyAnimation } from './useAssemblyAnimation';
export type { PartAnimationState } from './useAssemblyAnimation';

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
