/**
 * assemblyParser -- Extract assembly definitions from multi-module OpenSCAD code.
 *
 * Detects modules, their code, and assembly-section instantiations with transforms.
 * If the code has 2+ modules AND assembly instantiations, it's treated as an assembly.
 *
 * Outputs ParsedAssembly which can be fed into the assembly compiler and viewer.
 */
import type { AssemblyPart as ViewerAssemblyPart, PartMotion } from '../types/assembly';
import { buildScope, evaluateExpr, compileExpr, type Scope } from './scadExpr';

export interface ParsedPart {
  id: string;
  name: string;
  moduleName: string;
  /** Standalone OpenSCAD code to compile this part (params + module defs + call) */
  compileCode: string;
  /** Position in assembly [x, y, z] */
  position: [number, number, number];
  /** Rotation in assembly [rx, ry, rz] (degrees) */
  rotation: [number, number, number];
  color: string;
  assemblyStep: number;
  instanceIndex: number;
}

export interface ParsedAssembly {
  isAssembly: boolean;
  parts: ParsedPart[];
  parameterBlock: string;
  originalCode: string;
  /** Kinematic motions parsed from `// [Motion]` annotations */
  motions: PartMotion[];
  /** Evaluated top-level parameters -- scope for motion expressions */
  paramScope: Scope;
}

const PART_COLORS = [
  '#4a9eff', '#e8a23e', '#34d399', '#f87171', '#a78bfa',
  '#fbbf24', '#38bdf8', '#fb7185', '#22d3ee', '#c084fc',
  '#f472b6', '#a3e635', '#f59e0b', '#6366f1', '#fb923c',
];

/**
 * Parse OpenSCAD code into an assembly definition.
 * Returns { isAssembly: false } for single-part models.
 */
export function parseAssembly(code: string): ParsedAssembly {
  const result: ParsedAssembly = {
    isAssembly: false,
    parts: [],
    parameterBlock: '',
    originalCode: code,
    motions: [],
    paramScope: {},
  };

  if (!code || !code.trim()) return result;

  const parameterBlock = extractParameterBlock(code);
  result.parameterBlock = parameterBlock;
  const scope = buildScope(parameterBlock);
  result.paramScope = scope;

  const modules = extractModules(code);
  if (modules.length < 2) return result;

  const assemblyCalls = extractAssemblyCalls(code, modules, scope);
  if (assemblyCalls.length < 2) return result;

  result.isAssembly = true;
  let stepCounter = 0;
  const moduleInstanceCounts: Record<string, number> = {};

  for (const call of assemblyCalls) {
    const mod = modules.find((m) => m.name === call.moduleName);
    if (!mod) continue;

    const instanceIndex = moduleInstanceCounts[call.moduleName] || 0;
    moduleInstanceCounts[call.moduleName] = instanceIndex + 1;

    const partId = instanceIndex > 0
      ? `${call.moduleName}_${instanceIndex + 1}`
      : call.moduleName;

    const displayName = moduleNameToDisplay(call.moduleName) +
      (instanceIndex > 0 ? ` #${instanceIndex + 1}` : '');

    // Include ONLY this module's definition (and any it depends on) to avoid
    // duplicate geometry when modules internally call other modules.
    // We include the target module plus any modules it references.
    const dependentModules = getDependentModules(mod.name, modules);
    const moduleCode = dependentModules.map((m) => m.code).join('\n\n');

    const compileCode = [
      parameterBlock,
      '',
      moduleCode,
      '',
      call.callStatement,
    ].join('\n');

    result.parts.push({
      id: partId,
      name: displayName,
      moduleName: call.moduleName,
      compileCode,
      position: call.position,
      rotation: call.rotation,
      color: PART_COLORS[stepCounter % PART_COLORS.length],
      assemblyStep: stepCounter,
      instanceIndex,
    });

    stepCounter++;
  }

  result.motions = extractMotions(code, result.parts, scope);

  return result;
}

/**
 * Convert a ParsedPart + compiled STL into a ViewerAssemblyPart
 * compatible with the assembly viewer components.
 */
export function toViewerPart(parsed: ParsedPart, stlData: ArrayBuffer): ViewerAssemblyPart {
  const DEG2RAD = Math.PI / 180;
  return {
    id: parsed.id,
    name: parsed.name,
    stlSource: stlData,
    assembledPosition: parsed.position,
    assembledRotation: [
      parsed.rotation[0] * DEG2RAD,
      parsed.rotation[1] * DEG2RAD,
      parsed.rotation[2] * DEG2RAD,
    ],
    color: parsed.color,
    visible: true,
    locked: false,
    assemblyStep: parsed.assemblyStep,
  };
}

// ── Internals ────────────────────────────────────────

interface ModuleDefinition {
  name: string;
  code: string;
  startIndex: number;
  endIndex: number;
}

interface AssemblyCall {
  moduleName: string;
  /** The original call statement from the code (e.g. "module_name();" or "module_name(10, 20);") */
  callStatement: string;
  position: [number, number, number];
  rotation: [number, number, number];
}

function extractParameterBlock(code: string): string {
  const lines = code.split('\n');
  const paramLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('module ')) break;
    // Also stop at `function` keyword (OpenSCAD functions before modules)
    if (trimmed.startsWith('function ')) break;
    if (/^[\w$][\w$]*\s*=\s*[^;]+;/.test(trimmed) || trimmed === '' || trimmed.startsWith('//')) {
      paramLines.push(line);
    }
  }

  return paramLines.join('\n').trim();
}

function extractModules(code: string): ModuleDefinition[] {
  const modules: ModuleDefinition[] = [];
  const modulePattern = /module\s+([\w]+)\s*\([^)]*\)\s*\{/g;
  let match;

  while ((match = modulePattern.exec(code)) !== null) {
    const name = match[1];
    const startIndex = match.index;
    const braceStart = code.indexOf('{', startIndex + match[0].length - 1);
    if (braceStart === -1) continue;

    let depth = 1;
    let i = braceStart + 1;
    while (i < code.length && depth > 0) {
      if (code[i] === '{') depth++;
      else if (code[i] === '}') depth--;
      i++;
    }

    modules.push({ name, code: code.substring(startIndex, i), startIndex, endIndex: i });
  }

  return modules;
}

function extractAssemblyCalls(code: string, modules: ModuleDefinition[], scope: Scope): AssemblyCall[] {
  if (modules.length === 0) return [];

  const lastModule = modules[modules.length - 1];
  const markerIndex = code.indexOf('// [Assembly]');
  const section = markerIndex >= 0
    ? code.substring(markerIndex)
    : code.substring(lastModule.endIndex);

  const moduleNames = new Set(modules.map((m) => m.name));
  const calls: AssemblyCall[] = [];
  const lines = section.split('\n');

  let pending: { position: [number, number, number]; rotation: [number, number, number] } = {
    position: [0, 0, 0], rotation: [0, 0, 0],
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('/*')) continue;

    const transforms = parseTransforms(trimmed, scope);

    // Match module calls with or without parentheses.
    // Captures: module_name(), module_name(arg), module_name(a, b, c) OR module_name;
    const callMatch = trimmed.match(/([\w]+)\s*(?:\(([^)]*)\))?\s*;/);

    if (callMatch && moduleNames.has(callMatch[1])) {
      const moduleName = callMatch[1];
      // Ensure parentheses are present in the call statement
      const args = callMatch[2] ?? '';
      const fullCall = `${moduleName}(${args});`;

      calls.push({
        moduleName,
        callStatement: fullCall,
        position: addVec3(pending.position, transforms.position),
        rotation: addVec3(pending.rotation, transforms.rotation),
      });
      pending = { position: [0, 0, 0], rotation: [0, 0, 0] };
    } else if (transforms.position.some((v) => v !== 0) || transforms.rotation.some((v) => v !== 0)) {
      pending.position = addVec3(pending.position, transforms.position);
      pending.rotation = addVec3(pending.rotation, transforms.rotation);
    }
  }

  return calls;
}

function parseTransforms(line: string, scope: Scope): { position: [number, number, number]; rotation: [number, number, number] } {
  const position: [number, number, number] = [0, 0, 0];
  const rotation: [number, number, number] = [0, 0, 0];

  for (const m of line.matchAll(/translate\s*\(\s*\[\s*([^,\]]+)\s*,\s*([^,\]]+)\s*,\s*([^,\]]+)\s*\]\s*\)/g)) {
    position[0] += evaluateExpr(m[1], scope);
    position[1] += evaluateExpr(m[2], scope);
    position[2] += evaluateExpr(m[3], scope);
  }

  for (const m of line.matchAll(/rotate\s*\(\s*\[\s*([^,\]]+)\s*,\s*([^,\]]+)\s*,\s*([^,\]]+)\s*\]\s*\)/g)) {
    rotation[0] += evaluateExpr(m[1], scope);
    rotation[1] += evaluateExpr(m[2], scope);
    rotation[2] += evaluateExpr(m[3], scope);
  }

  return { position, rotation };
}

/**
 * Extract `// [Motion]` annotations. Syntax (one per line):
 *
 *   // [Motion] crankshaft: rotate axis=[1,0,0] origin=[0,0,crank_z] angle=360*t
 *   // [Motion] piston: translate axis=[0,0,1] dist=crank_r*cos(360*t)
 *   // [Motion] hinge_knuckle#2: rotate axis=[0,1,0] origin=[0,0,0] angle=45*sin(360*t)
 *
 * A bare module name applies to every instance of that module; `name#N`
 * targets the Nth instance (matching the `moduleName_N` part id scheme).
 */
function extractMotions(code: string, parts: ParsedPart[], scope: Scope): PartMotion[] {
  const motions: PartMotion[] = [];
  const linePattern = /\/\/\s*\[Motion\]\s*([\w]+)(?:#(\d+))?\s*:\s*(rotate|translate)\s+(.*)/g;

  for (const m of code.matchAll(linePattern)) {
    const [, moduleName, instanceStr, kind, rest] = m;

    const axis = parseVectorAttr(rest, 'axis', scope);
    if (!axis || (axis[0] === 0 && axis[1] === 0 && axis[2] === 0)) continue;

    const origin = parseVectorAttr(rest, 'origin', scope) ?? [0, 0, 0];

    const exprMatch = rest.match(kind === 'rotate' ? /angle\s*=\s*(.+?)\s*$/ : /dist\s*=\s*(.+?)\s*$/);
    if (!exprMatch) continue;
    const expr = exprMatch[1].trim();
    // Validate the expression compiles (with t available)
    if (!compileExpr(expr)) continue;

    const targets = parts.filter((p) => {
      if (p.moduleName !== moduleName) return false;
      if (instanceStr) return p.instanceIndex === parseInt(instanceStr, 10) - 1;
      return true;
    });

    for (const target of targets) {
      motions.push({
        partId: target.id,
        kind: kind as 'rotate' | 'translate',
        axis,
        origin,
        expr,
      });
    }
  }

  return motions;
}

function parseVectorAttr(text: string, name: string, scope: Scope): [number, number, number] | null {
  const m = text.match(new RegExp(`${name}\\s*=\\s*\\[\\s*([^,\\]]+)\\s*,\\s*([^,\\]]+)\\s*,\\s*([^,\\]]+)\\s*\\]`));
  if (!m) return null;
  return [
    evaluateExpr(m[1], scope),
    evaluateExpr(m[2], scope),
    evaluateExpr(m[3], scope),
  ];
}

function addVec3(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function moduleNameToDisplay(name: string): string {
  return name
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(' ')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * Find modules that the target module depends on (calls internally).
 * Returns the target module plus any modules it calls, recursively.
 */
function getDependentModules(targetName: string, modules: ModuleDefinition[]): ModuleDefinition[] {
  const target = modules.find((m) => m.name === targetName);
  if (!target) return [];

  const moduleNames = new Set(modules.map((m) => m.name));
  const dependencies = new Set<string>();
  const visited = new Set<string>();

  function collectDeps(moduleName: string) {
    if (visited.has(moduleName)) return;
    visited.add(moduleName);

    const mod = modules.find((m) => m.name === moduleName);
    if (!mod) return;

    dependencies.add(moduleName);

    // Find module calls inside this module's code
    const callPattern = new RegExp(`\\b([\\w]+)\\s*\\([^)]*\\)\\s*;`, 'g');
    let match;
    while ((match = callPattern.exec(mod.code)) !== null) {
      const calledName = match[1];
      if (moduleNames.has(calledName) && calledName !== moduleName) {
        collectDeps(calledName);
      }
    }
  }

  collectDeps(targetName);

  // Return in order of definition (earlier modules first)
  return modules.filter((m) => dependencies.has(m.name));
}
