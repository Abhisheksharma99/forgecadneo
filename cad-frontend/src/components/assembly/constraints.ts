/**
 * Assembly constraint solver and dependency graph builder.
 *
 * Constraints define spatial relationships between parts. The solver
 * computes adjusted positions/rotations to satisfy constraints via
 * iterative relaxation.
 *
 * For visualization/presentation assemblies, this lightweight solver
 * is sufficient. Production parametric CAD would use algebraic or
 * gradient-descent solvers (e.g., SolveSpace's approach).
 */
import * as THREE from 'three';
import type { AssemblyPart, AssemblyConstraint } from '../../types/assembly';

// ---- Constraint solving ----

export interface ConstraintResult {
  partId: string;
  position: [number, number, number];
  rotation: [number, number, number];
  satisfied: boolean;
}

/**
 * Evaluate all active constraints and return adjusted transforms.
 * Iterates multiple passes to converge on a solution.
 *
 * @param parts        Current part definitions
 * @param constraints  All constraints (only active ones are evaluated)
 * @param maxIterations Maximum solver passes
 * @param tolerance    Positional tolerance in world units
 */
export function solveConstraints(
  parts: AssemblyPart[],
  constraints: AssemblyConstraint[],
  maxIterations: number = 10,
  tolerance: number = 0.01,
): ConstraintResult[] {
  // Working copies of transforms
  const transforms = new Map<
    string,
    { position: THREE.Vector3; rotation: THREE.Euler }
  >();

  parts.forEach((part) => {
    transforms.set(part.id, {
      position: new THREE.Vector3(...part.assembledPosition),
      rotation: new THREE.Euler(...part.assembledRotation),
    });
  });

  const activeConstraints = constraints.filter((c) => c.active);

  for (let iter = 0; iter < maxIterations; iter++) {
    let maxError = 0;

    for (const constraint of activeConstraints) {
      const tA = transforms.get(constraint.partIdA);
      const tB = transforms.get(constraint.partIdB);
      if (!tA || !tB) continue;

      const error = applyConstraint(constraint, tA, tB);
      maxError = Math.max(maxError, error);
    }

    if (maxError < tolerance) break;
  }

  return parts.map((part) => {
    const t = transforms.get(part.id)!;
    return {
      partId: part.id,
      position: [t.position.x, t.position.y, t.position.z],
      rotation: [t.rotation.x, t.rotation.y, t.rotation.z],
      satisfied: true,
    };
  });
}

/**
 * Apply a single constraint, mutating tB to satisfy the relationship with tA.
 * Returns the positional error before adjustment.
 */
function applyConstraint(
  constraint: AssemblyConstraint,
  tA: { position: THREE.Vector3; rotation: THREE.Euler },
  tB: { position: THREE.Vector3; rotation: THREE.Euler },
): number {
  switch (constraint.type) {
    case 'coincident': {
      // Parts A and B share the same reference point
      const error = tA.position.distanceTo(tB.position);
      tB.position.copy(tA.position);
      return error;
    }

    case 'concentric': {
      // Parts share a common axis -- align XZ to A, keep B's Y independent
      // Typical use: bolt in hole, bearing in housing
      const error = Math.sqrt(
        Math.pow(tA.position.x - tB.position.x, 2) +
          Math.pow(tA.position.z - tB.position.z, 2),
      );
      tB.position.x = tA.position.x;
      tB.position.z = tA.position.z;
      return error;
    }

    case 'distance': {
      // Maintain specific distance between parts
      const targetDist = constraint.value ?? 0;
      const currentDist = tA.position.distanceTo(tB.position);
      const error = Math.abs(currentDist - targetDist);

      if (currentDist > 0.001) {
        const direction = tB.position.clone().sub(tA.position).normalize();
        tB.position.copy(
          tA.position.clone().add(direction.multiplyScalar(targetDist)),
        );
      }
      return error;
    }

    case 'tangent': {
      // Surface contact -- simplified as Y-axis alignment
      // Full implementation requires geometry analysis
      const error = Math.abs(tA.position.y - tB.position.y);
      tB.position.y = tA.position.y;
      return error;
    }

    case 'parallel': {
      // Align rotations to be parallel
      const error = Math.abs(tA.rotation.y - tB.rotation.y);
      tB.rotation.y = tA.rotation.y;
      return error;
    }

    case 'perpendicular': {
      // B's Y rotation is 90 degrees offset from A
      const target = tA.rotation.y + Math.PI / 2;
      const error = Math.abs(tB.rotation.y - target);
      tB.rotation.y = target;
      return error;
    }

    case 'fixed': {
      // Part does not move -- no adjustment
      return 0;
    }

    default:
      return 0;
  }
}

// ---- Dependency graph ----

export interface DependencyGraph {
  /** Topologically sorted part IDs (assembly order) */
  order: string[];
  /** Map of partId -> list of part IDs it depends on */
  dependencies: Record<string, string[]>;
  /** True if the graph contains cycles (invalid assembly) */
  hasCycle: boolean;
}

/**
 * Build a dependency graph from constraints.
 * Constraints create dependencies: partB depends on partA.
 * Returns a topological ordering for assembly sequence generation.
 */
export function buildDependencyGraph(
  parts: AssemblyPart[],
  constraints: AssemblyConstraint[],
): DependencyGraph {
  const dependencies: Record<string, string[]> = {};
  parts.forEach((p) => {
    dependencies[p.id] = [];
  });

  // Each active constraint creates a dependency: B depends on A
  constraints.forEach((c) => {
    if (c.active && dependencies[c.partIdB]) {
      if (!dependencies[c.partIdB].includes(c.partIdA)) {
        dependencies[c.partIdB].push(c.partIdA);
      }
    }
  });

  // Topological sort (Kahn's algorithm)
  const inDegree: Record<string, number> = {};
  parts.forEach((p) => {
    inDegree[p.id] = dependencies[p.id].length;
  });

  const queue: string[] = [];
  Object.entries(inDegree).forEach(([id, deg]) => {
    if (deg === 0) queue.push(id);
  });

  const order: string[] = [];
  const visited = new Set<string>();

  while (queue.length > 0) {
    const current = queue.shift()!;
    order.push(current);
    visited.add(current);

    // Find parts that depend on `current` and decrement their in-degree
    Object.entries(dependencies).forEach(([partId, deps]) => {
      if (deps.includes(current) && !visited.has(partId)) {
        inDegree[partId]--;
        if (inDegree[partId] === 0) {
          queue.push(partId);
        }
      }
    });
  }

  const hasCycle = order.length < parts.length;

  return { order, dependencies, hasCycle };
}

/**
 * Auto-generate assembly steps from a dependency graph.
 * Parts with no dependencies go in step 0, their dependents in step 1, etc.
 */
export function generateAssemblySteps(
  graph: DependencyGraph,
): Record<string, number> {
  const stepMap: Record<string, number> = {};

  graph.order.forEach((partId) => {
    const deps = graph.dependencies[partId];
    if (deps.length === 0) {
      stepMap[partId] = 0;
    } else {
      // This part's step is max(dependency steps) + 1
      const maxDepStep = Math.max(
        ...deps.map((depId) => stepMap[depId] ?? 0),
      );
      stepMap[partId] = maxDepStep + 1;
    }
  });

  return stepMap;
}
