import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ScanLine,
  Ruler,
  Boxes,
  CircleDot,
  Code2,
  Cpu,
  CheckCircle,
  Lightbulb,
  Layers,
  GitBranch,
  Brain,
  Box,
} from 'lucide-react';

// ─── Phase definitions ───────────────────────────────────────────────
interface Phase {
  id: string;
  title: string;
  subtitle: string;
  icon: React.ElementType;
  duration: number;
  color: string;
  logMessages: string[];
}

export type LoaderVariant =
  | 'hybrid'
  | 'prompt-to-3d'
  | 'extracting-dimensions'
  | 'extracting-sketches'
  | 'building-feature-tree'
  | 'interpreting'
  | 'generating-3d'
  | '3d-to-2d';

// ─── Phase Presets per Variant ───────────────────────────────────────

const HYBRID_PHASES: Phase[] = [
  {
    id: 'scanning',
    title: 'Scanning Drawing',
    subtitle: 'AI Vision analyzing your engineering drawing...',
    icon: ScanLine,
    duration: 25,
    color: '#e8a23e',
    logMessages: [
      'Loading image into AI vision pipeline...',
      'Detecting drawing boundary and orientation...',
      'Identifying title block and scale notation...',
      'Classifying drawing type: orthographic projection',
      'Detecting view regions: front, top, right...',
      'Extracting line weight hierarchy...',
      'Separating visible edges from hidden lines...',
      'Identifying centerlines and symmetry axes...',
      'Parsing GD&T callouts and annotations...',
      'View segmentation complete — 3 views detected',
    ],
  },
  {
    id: 'dimensions',
    title: 'Extracting Dimensions',
    subtitle: 'Reading measurements, tolerances & annotations...',
    icon: Ruler,
    duration: 35,
    color: '#34d399',
    logMessages: [
      'Running OCR on dimension text regions...',
      'Parsing linear dimensions: 120.00 mm detected',
      'Parsing linear dimensions: 80.00 mm detected',
      'Found diameter dimension: ⌀36 mm',
      'Reading tolerance: ±0.05 mm on length',
      'Detecting angular dimension: 90° confirmed',
      'Parsing radius notation: R5 on corner',
      'Cross-referencing dimensions between views...',
      'Validating dimensional consistency...',
      'Extracted 14 dimensions across 3 views',
    ],
  },
  {
    id: 'geometry',
    title: 'Building Geometry',
    subtitle: 'Constructing base shape from extracted profiles...',
    icon: Boxes,
    duration: 50,
    color: '#60a5fa',
    logMessages: [
      'Creating base sketch on XY plane...',
      'Defining outer profile: 120 x 80 mm rectangle',
      'Adding construction lines for symmetry...',
      'Constraining sketch — fully defined',
      'Applying extrusion: 40 mm along Z-axis',
      'Computing B-Rep solid from sketch profile...',
      'Generating mesh vertices and normals...',
      'Calculating bounding box: 120 x 80 x 40 mm',
      'Base geometry volume: 384,000 mm³',
      'Base solid created successfully',
    ],
  },
  {
    id: 'features',
    title: 'Adding Features',
    subtitle: 'Cutting holes, fillets, chamfers & boolean ops...',
    icon: CircleDot,
    duration: 60,
    color: '#c084fc',
    logMessages: [
      'Planning feature tree: 5 operations queued...',
      'Creating through-hole sketch at (35, 40)...',
      'Cutting cylinder: ⌀28 mm, depth=through-all',
      'Creating through-hole sketch at (75, 40)...',
      'Cutting cylinder: ⌀20 mm, depth=through-all',
      'Applying fillet: R3 on top edges...',
      'Applying chamfer: 2x45° on bottom edges...',
      'Boolean difference: removing material...',
      'Recomputing mesh after feature operations...',
      'Feature tree complete — 5 features applied',
    ],
  },
  {
    id: 'codegen',
    title: 'Generating Code',
    subtitle: 'Writing parametric OpenSCAD source code...',
    icon: Code2,
    duration: 70,
    color: '#f472b6',
    logMessages: [
      'Initializing OpenSCAD code generation...',
      'Defining parametric variables with ranges...',
      'Writing module: base_body()',
      'Writing module: hole_pattern()',
      'Writing module: edge_features()',
      'Composing difference() tree structure...',
      'Adding parameter annotations: [min:max:step]',
      'Generating preview render directives...',
      'Validating code syntax and structure...',
      'OpenSCAD source: 47 lines, 6 parameters',
    ],
  },
  {
    id: 'compiling',
    title: 'Compiling Model',
    subtitle: 'Compiling OpenSCAD to 3D mesh via WASM...',
    icon: Cpu,
    duration: 80,
    color: '#e8a23e',
    logMessages: [
      'Initializing OpenSCAD WASM runtime...',
      'Parsing CSG tree from source code...',
      'Evaluating parametric expressions...',
      'Computing CSG union operations...',
      'Computing CSG difference operations...',
      'Tessellating curved surfaces: 32 segments',
      'Generating triangle mesh: ~2,400 faces',
      'Computing vertex normals for smooth shading...',
      'Encoding STL binary output...',
      'Compilation complete — mesh ready for preview',
    ],
  },
];

const PROMPT_TO_3D_PHASES: Phase[] = [
  {
    id: 'understanding',
    title: 'Understanding Prompt',
    subtitle: 'AI analyzing your description...',
    icon: Brain,
    duration: 25,
    color: '#34d399',
    logMessages: [
      'Parsing natural language description...',
      'Identifying geometric primitives from prompt...',
      'Detecting dimensional constraints...',
      'Analyzing spatial relationships...',
      'Resolving feature hierarchy...',
      'Mapping functional requirements...',
      'Classifying model complexity...',
      'Prompt analysis complete — building plan',
    ],
  },
  {
    id: 'codegen',
    title: 'Generating Code',
    subtitle: 'Writing parametric OpenSCAD source code...',
    icon: Code2,
    duration: 45,
    color: '#f472b6',
    logMessages: [
      'Initializing code generation from prompt...',
      'Defining parametric variables with ranges...',
      'Writing base geometry module...',
      'Adding boolean operations for features...',
      'Composing difference() tree structure...',
      'Adding parameter annotations: [min:max:step]',
      'Validating code syntax and structure...',
      'Generating preview render directives...',
      'OpenSCAD source generated successfully',
    ],
  },
  {
    id: 'compiling',
    title: 'Compiling Model',
    subtitle: 'Building solid 3D mesh via WASM...',
    icon: Cpu,
    duration: 30,
    color: '#e8a23e',
    logMessages: [
      'Initializing OpenSCAD WASM runtime...',
      'Parsing CSG tree from generated code...',
      'Evaluating parametric expressions...',
      'Computing CSG boolean operations...',
      'Tessellating curved surfaces: 64 segments',
      'Generating triangle mesh...',
      'Computing vertex normals for smooth shading...',
      'Encoding STL binary output...',
      'Compilation complete — mesh ready for preview',
    ],
  },
];

const EXTRACTING_DIMENSIONS_PHASES: Phase[] = [
  {
    id: 'scanning',
    title: 'Scanning Views',
    subtitle: 'Feeding cropped views into AI Vision model...',
    icon: ScanLine,
    duration: 30,
    color: '#34d399',
    logMessages: [
      'Loading confirmed views into pipeline...',
      'Pre-processing front view: contrast enhancement...',
      'Pre-processing top view: noise reduction...',
      'Pre-processing right view: edge sharpening...',
      'Feeding views into GPT-4 Vision model...',
      'AI analyzing dimension text regions...',
      'Detecting line types: visible, hidden, center...',
      'Identifying datum references and baselines...',
    ],
  },
  {
    id: 'dimensions',
    title: 'Reading Dimensions',
    subtitle: 'OCR extracting measurements and symbols...',
    icon: Ruler,
    duration: 45,
    color: '#60a5fa',
    logMessages: [
      'Running OCR on dimension text regions...',
      'Parsing linear dimension: 120.00 mm detected',
      'Parsing linear dimension: 80.00 mm detected',
      'Found diameter dimension: ⌀36 mm',
      'Reading tolerance: ±0.05 mm on length',
      'Detecting angular dimension: 90° confirmed',
      'Parsing radius notation: R5 on corner',
      'Detecting surface finish symbols...',
      'Reading GD&T frames and datums...',
      'Parsing thread callout: M8x1.25...',
    ],
  },
  {
    id: 'geometry',
    title: 'Validating & Cross-referencing',
    subtitle: 'Checking dimensional consistency across views...',
    icon: Boxes,
    duration: 40,
    color: '#c084fc',
    logMessages: [
      'Cross-referencing front ↔ top view dimensions...',
      'Cross-referencing front ↔ right view dimensions...',
      'Checking over-constrained dimensions...',
      'Verifying tolerance stack-up consistency...',
      'Matching hole positions across projections...',
      'Confirming symmetry from centerline data...',
      'Resolving ambiguous dimension: using front view...',
      'Building dimension dependency graph...',
      'Validation complete: 14 dimensions, 0 conflicts',
      'Dimension extraction finished successfully',
    ],
  },
];

const EXTRACTING_SKETCHES_PHASES: Phase[] = [
  {
    id: 'dimensions',
    title: 'Analyzing Geometry',
    subtitle: 'Converting dimensions to geometric constraints...',
    icon: Ruler,
    duration: 30,
    color: '#c084fc',
    logMessages: [
      'Loading extracted dimensions for each view...',
      'Parsing dimension types: linear, radial, angular...',
      'Identifying constrained geometry from dims...',
      'Building constraint graph for front view...',
      'Resolving under-constrained regions...',
      'Mapping dimensions to sketch entities...',
    ],
  },
  {
    id: 'geometry',
    title: 'Building Sketch Profiles',
    subtitle: 'Constructing 2D profiles from dimension data...',
    icon: Layers,
    duration: 50,
    color: '#60a5fa',
    logMessages: [
      'Creating base profile for front view...',
      'Defining outer contour: closed polyline',
      'Adding internal loop: hole at (35, 40)...',
      'Adding internal loop: hole at (75, 40)...',
      'Computing signed area for winding order...',
      'Building sketch for top view...',
      'Merging coincident vertices (tolerance: 0.01mm)',
      'Sketch profiles generated: 3 profiles, 5 loops',
    ],
  },
  {
    id: 'features',
    title: 'Identifying Features',
    subtitle: 'Detecting holes, slots, pockets and patterns...',
    icon: CircleDot,
    duration: 40,
    color: '#f472b6',
    logMessages: [
      'Scanning profiles for circular features...',
      'Detected through-hole: ⌀28mm at (35, 40)',
      'Detected through-hole: ⌀20mm at (75, 40)',
      'Checking for bolt-hole patterns...',
      'Scanning for rectangular pockets...',
      'Detecting slot features from elongated loops...',
      'Checking for countersink/counterbore features...',
      'Classifying features: 2 holes, 0 slots, 0 pockets',
      'Generating sketch overlay visualization...',
      'Sketch extraction complete — ready for review',
    ],
  },
];

const BUILDING_FEATURE_TREE_PHASES: Phase[] = [
  {
    id: 'geometry',
    title: 'Planning Operations',
    subtitle: 'Analyzing sketches for optimal feature ordering...',
    icon: Brain,
    duration: 25,
    color: '#e8a23e',
    logMessages: [
      'Loading confirmed sketches and features...',
      'Analyzing profile hierarchy: outer → inner...',
      'Determining base feature from largest profile...',
      'Computing feature dependencies...',
      'Planning boolean operation sequence...',
      'Optimal order: base extrude → cuts → fillets',
    ],
  },
  {
    id: 'features',
    title: 'Building Feature Tree',
    subtitle: 'Creating ordered CAD operations from sketches...',
    icon: GitBranch,
    duration: 50,
    color: '#60a5fa',
    logMessages: [
      'Creating feature #1: Base Extrude',
      '  Profile: outer contour, Depth: 40mm',
      'Creating feature #2: Through-Hole Cut',
      '  Sketch: circle ⌀28mm at (35, 40)',
      'Creating feature #3: Through-Hole Cut',
      '  Sketch: circle ⌀20mm at (75, 40)',
      'Creating feature #4: Edge Fillet',
      '  Edges: top face, Radius: R3',
      'Creating feature #5: Edge Chamfer',
      '  Edges: bottom face, 2mm × 45°',
      'Feature tree: 5 operations assembled',
    ],
  },
  {
    id: 'codegen',
    title: 'Validating Tree',
    subtitle: 'Checking feature tree for CAD kernel compatibility...',
    icon: CheckCircle,
    duration: 30,
    color: '#34d399',
    logMessages: [
      'Validating feature order for kernel...',
      'Checking: no cuts before base extrude ✓',
      'Checking: fillet edges exist after cuts ✓',
      'Checking: no cyclic dependencies ✓',
      'Checking: all sketches fully constrained ✓',
      'Computing estimated mesh complexity...',
      'Feature tree validated — ready for generation',
    ],
  },
];

const INTERPRETING_PHASES: Phase[] = [
  {
    id: 'dimensions',
    title: 'Analyzing Part Geometry',
    subtitle: 'Applying rules to understand part structure...',
    icon: Brain,
    duration: 30,
    color: '#60a5fa',
    logMessages: [
      'Loading dimensions from all views...',
      'Computing bounding box: 120 × 80 × 40 mm',
      'Analyzing aspect ratio: plate-like geometry',
      'Checking for rotational symmetry...',
      'Detecting feature patterns...',
      'Identifying primary machining faces...',
    ],
  },
  {
    id: 'features',
    title: 'Classifying Part Type',
    subtitle: 'Matching geometry to known part templates...',
    icon: Box,
    duration: 35,
    color: '#c084fc',
    logMessages: [
      'Comparing against part type templates...',
      'Testing: prismatic_block — partial match',
      'Testing: bracket_with_holes — strong match',
      'Testing: cylindrical_shaft — no match',
      'Confidence: bracket_with_holes (87%)',
      'Applying part-specific interpretation rules...',
      'Determining manufacturing orientation...',
      'Part classification complete',
    ],
  },
];

const GENERATING_3D_PHASES: Phase[] = [
  {
    id: 'codegen',
    title: 'Generating OpenSCAD',
    subtitle: 'Writing parametric code from feature tree...',
    icon: Code2,
    duration: 45,
    color: '#f472b6',
    logMessages: [
      'Initializing code generation from feature tree...',
      'Translating base extrude to cube() primitive...',
      'Converting hole cuts to cylinder() operations...',
      'Writing difference() tree from boolean ops...',
      'Adding parametric variables with ranges...',
      'Writing module: base_body()',
      'Writing module: hole_pattern()',
      'Composing final assembly...',
      'Adding $fn=64 for smooth curves...',
      'OpenSCAD source generated: 52 lines',
    ],
  },
  {
    id: 'compiling',
    title: 'Compiling to 3D Mesh',
    subtitle: 'Building solid model via OpenSCAD WASM...',
    icon: Cpu,
    duration: 50,
    color: '#e8a23e',
    logMessages: [
      'Initializing OpenSCAD WASM runtime...',
      'Parsing CSG tree from generated code...',
      'Evaluating parametric expressions...',
      'Computing CSG difference operations...',
      'Tessellating curved surfaces: 64 segments',
      'Generating triangle mesh: ~3,200 faces',
      'Computing vertex normals for smooth shading...',
      'Encoding STL binary output...',
      'Compilation complete — mesh ready for preview',
    ],
  },
];

const THREE_D_TO_2D_PHASES: Phase[] = [
  {
    id: 'projecting',
    title: 'Projecting Views',
    subtitle: 'Casting 3D geometry onto 2D planes...',
    icon: Layers,
    duration: 20,
    color: '#60a5fa',
    logMessages: [
      'Loading 3D mesh into projection engine...',
      'Setting up front view camera (−Y axis)...',
      'Setting up top view camera (−Z axis)...',
      'Setting up right view camera (−X axis)...',
      'Setting up isometric view (corner diagonal)...',
      'Silhouette extraction complete',
    ],
  },
  {
    id: 'hidden-lines',
    title: 'Removing Hidden Lines',
    subtitle: 'Computing visible vs. occluded geometry...',
    icon: ScanLine,
    duration: 25,
    color: '#e8a23e',
    logMessages: [
      'Building occlusion tree from mesh faces...',
      'Testing edge visibility: front view...',
      'Marking dashed lines for hidden edges...',
      'Testing edge visibility: top view...',
      'Testing edge visibility: right view...',
      'Hidden-line removal complete',
    ],
  },
  {
    id: 'dimensions',
    title: 'Placing Dimensions',
    subtitle: 'Annotating key dimensions on drawing views...',
    icon: Ruler,
    duration: 20,
    color: '#34d399',
    logMessages: [
      'Computing bounding box per view...',
      'Placing linear dimension: width (front view)...',
      'Placing linear dimension: height (front view)...',
      'Placing diameter callout: ⌀ hole...',
      'Placing depth dimension (side view)...',
      'ISO 8015 tolerance style applied',
    ],
  },
  {
    id: 'sheet',
    title: 'Composing Sheet',
    subtitle: 'Laying out views on drawing sheet with title block...',
    icon: Box,
    duration: 15,
    color: '#c084fc',
    logMessages: [
      'Selecting sheet size...',
      'Auto-scaling views to fit sheet...',
      'Placing first-angle projection symbol...',
      'Rendering title block...',
      'Generating SVG output...',
      'Drawing sheet ready',
    ],
  },
];

const PHASE_PRESETS: Record<LoaderVariant, Phase[]> = {
  'hybrid': HYBRID_PHASES,
  'prompt-to-3d': PROMPT_TO_3D_PHASES,
  'extracting-dimensions': EXTRACTING_DIMENSIONS_PHASES,
  'extracting-sketches': EXTRACTING_SKETCHES_PHASES,
  'building-feature-tree': BUILDING_FEATURE_TREE_PHASES,
  'interpreting': INTERPRETING_PHASES,
  'generating-3d': GENERATING_3D_PHASES,
  '3d-to-2d': THREE_D_TO_2D_PHASES,
};

const TIPS = [
  'You can adjust parameters like hole diameter and thickness after generation using the sliders panel.',
  'Try the chat refinement to make changes like "Add 4 mounting holes in the corners" after your model is ready.',
  'You can export your final model as STEP for professional CAD software compatibility.',
  'The AI understands engineering notation — dimensions like ⌀, R, and GD&T symbols are all recognized.',
  'After generation, you can directly edit the OpenSCAD code for fine-grained control.',
  'Reference crops let you highlight specific areas of your drawing for the AI to focus on.',
  'Models are parametric — changing one dimension automatically updates dependent features.',
  'The WASM compiler runs entirely in your browser — no server round-trip needed for mesh generation.',
];

// ─── Floating Particles ──────────────────────────────────────────────
function Particles({ color }: { color: string }) {
  const particles = useMemo(
    () =>
      Array.from({ length: 24 }, (_, i) => ({
        id: i,
        x: Math.random() * 100,
        y: Math.random() * 100,
        size: 1 + Math.random() * 2.5,
        duration: 4 + Math.random() * 6,
        delay: Math.random() * 4,
        dx: (Math.random() - 0.5) * 30,
        dy: -(10 + Math.random() * 25),
      })),
    []
  );

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none">
      {particles.map((p) => (
        <motion.div
          key={p.id}
          className="absolute rounded-full"
          style={{
            left: `${p.x}%`,
            top: `${p.y}%`,
            width: p.size,
            height: p.size,
            background: color,
          }}
          animate={{
            opacity: [0, 0.7, 0],
            x: [0, p.dx],
            y: [0, p.dy],
          }}
          transition={{
            duration: p.duration,
            repeat: Infinity,
            delay: p.delay,
            ease: 'easeOut',
          }}
        />
      ))}
    </div>
  );
}

// ─── Live Activity Log ───────────────────────────────────────────────
function ActivityLog({ messages, color }: { messages: string[]; color: string }) {
  const [visibleMessages, setVisibleMessages] = useState<string[]>([]);

  useEffect(() => {
    setVisibleMessages([]);
    let timeoutIds: ReturnType<typeof setTimeout>[] = [];

    messages.forEach((msg, i) => {
      const id = setTimeout(() => {
        setVisibleMessages((prev) => [...prev.slice(-4), msg]);
      }, i * 2800);
      timeoutIds.push(id);
    });

    return () => timeoutIds.forEach(clearTimeout);
  }, [messages]);

  return (
    <div
      className="h-[88px] overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-root)]/80 px-3 py-2"
      style={{ fontFamily: 'var(--font-mono)', fontSize: '10px' }}
    >
      <AnimatePresence initial={false}>
        {visibleMessages.map((msg, i) => (
          <motion.div
            key={`${msg}-${i}`}
            initial={{ opacity: 0, y: 8, height: 0 }}
            animate={{ opacity: 1, y: 0, height: 18 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="flex items-center gap-1.5"
          >
            <span style={{ color }} className="opacity-70">{'>'}</span>
            <span className={i === visibleMessages.length - 1 ? 'text-[var(--text-secondary)]' : 'text-[var(--text-subtle)]'}>
              {msg}
            </span>
            {i === visibleMessages.length - 1 && (
              <motion.span
                className="inline-block w-1.5 h-3 ml-0.5"
                style={{ background: color }}
                animate={{ opacity: [1, 0] }}
                transition={{ duration: 0.6, repeat: Infinity }}
              />
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

// ─── SVG Scene Animations ────────────────────────────────────────────

function ScanningScene() {
  return (
    <svg viewBox="0 0 200 160" className="w-full h-full">
      {/* Blueprint paper with fold */}
      <motion.rect
        x="25" y="15" width="150" height="130" rx="3"
        fill="rgba(232, 162, 62, 0.02)"
        stroke="var(--border-strong)"
        strokeWidth="1.5"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1, ease: 'easeOut' }}
      />
      {/* Blueprint internal structure — L-shaped part */}
      <motion.path
        d="M 45 35 L 105 35 L 105 65 L 75 65 L 75 125 L 45 125 Z"
        fill="none"
        stroke="var(--text-subtle)"
        strokeWidth="1.2"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 0.6 }}
        transition={{ duration: 1.5, delay: 0.5 }}
      />
      {/* Hidden lines */}
      {[[55, 50, 95, 50], [55, 85, 75, 85], [65, 35, 65, 125]].map(([x1, y1, x2, y2], i) => (
        <motion.line
          key={`hl-${i}`}
          x1={x1} y1={y1} x2={x2} y2={y2}
          stroke="var(--text-subtle)"
          strokeWidth="0.6"
          strokeDasharray="4,3"
          initial={{ pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 0.3 }}
          transition={{ delay: 1.2 + i * 0.3, duration: 0.8 }}
        />
      ))}
      {/* Dimension lines on right */}
      <motion.g initial={{ opacity: 0 }} animate={{ opacity: 0.5 }} transition={{ delay: 1.8 }}>
        <line x1="115" y1="35" x2="155" y2="35" stroke="var(--text-subtle)" strokeWidth="0.5" />
        <line x1="115" y1="65" x2="155" y2="65" stroke="var(--text-subtle)" strokeWidth="0.5" />
        <line x1="115" y1="125" x2="155" y2="125" stroke="var(--text-subtle)" strokeWidth="0.5" />
      </motion.g>
      {/* Circle / hole */}
      <motion.circle
        cx="60" cy="100" r="8"
        fill="none" stroke="var(--text-subtle)" strokeWidth="0.8"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 0.5 }}
        transition={{ delay: 1.5, duration: 0.6 }}
      />
      {/* Scanning beam */}
      <motion.rect
        x="25" y="15" width="150" height="3" rx="1.5"
        fill="#e8a23e"
        opacity={0.8}
        animate={{ y: [15, 142, 15] }}
        transition={{ duration: 3.5, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.rect
        x="25" y="15" width="150" height="20" rx="2"
        fill="url(#scanGlow)"
        animate={{ y: [15, 125, 15] }}
        transition={{ duration: 3.5, repeat: Infinity, ease: 'easeInOut' }}
      />
      <defs>
        <linearGradient id="scanGlow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e8a23e" stopOpacity="0.15" />
          <stop offset="100%" stopColor="#e8a23e" stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* Data extraction nodes — lit up by scanner */}
      {[
        [45, 35], [105, 35], [105, 65], [75, 65], [75, 125], [45, 125], [60, 100],
      ].map(([cx, cy], i) => (
        <motion.circle
          key={`node-${i}`}
          cx={cx} cy={cy} r="2.5"
          fill="#e8a23e"
          initial={{ opacity: 0, scale: 0 }}
          animate={{ opacity: [0, 1, 0.5], scale: [0, 1.8, 1] }}
          transition={{ delay: 2 + i * 0.35, duration: 0.6 }}
        />
      ))}
      {/* Data streams rising from nodes */}
      {[45, 60, 75, 90, 105].map((x, i) => (
        <motion.line
          key={`stream-${i}`}
          x1={x} y1={80} x2={x} y2={60}
          stroke="#e8a23e"
          strokeWidth="0.5"
          strokeDasharray="2,3"
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 0.4, 0], pathLength: [0, 1] }}
          transition={{ duration: 2, repeat: Infinity, delay: 2.5 + i * 0.4 }}
        />
      ))}
    </svg>
  );
}

function DimensionsScene() {
  return (
    <svg viewBox="0 0 200 160" className="w-full h-full">
      {/* Part outline — L-shape */}
      <motion.path
        d="M 35 30 L 115 30 L 115 70 L 80 70 L 80 130 L 35 130 Z"
        fill="rgba(52, 211, 153, 0.03)"
        stroke="var(--text-secondary)"
        strokeWidth="1.5"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1 }}
      />
      {/* Width dimension — top */}
      <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.8, duration: 0.5 }}>
        <line x1="35" y1="22" x2="115" y2="22" stroke="#34d399" strokeWidth="1" markerEnd="url(#arrowG)" markerStart="url(#arrowGr)" />
        <line x1="35" y1="26" x2="35" y2="32" stroke="#34d399" strokeWidth="0.6" opacity="0.5" />
        <line x1="115" y1="26" x2="115" y2="32" stroke="#34d399" strokeWidth="0.6" opacity="0.5" />
        <rect x="58" y="14" width="32" height="12" rx="2" fill="var(--bg-root)" />
        <motion.text
          x="74" y="23" textAnchor="middle"
          fill="#34d399" fontSize="9" fontWeight="600" fontFamily="var(--font-mono)"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          transition={{ delay: 1.2 }}
        >
          120
        </motion.text>
      </motion.g>
      {/* Height dim — right full */}
      <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.5, duration: 0.5 }}>
        <line x1="125" y1="30" x2="125" y2="130" stroke="#34d399" strokeWidth="1" />
        <line x1="113" y1="30" x2="128" y2="30" stroke="#34d399" strokeWidth="0.6" opacity="0.5" />
        <line x1="78" y1="130" x2="128" y2="130" stroke="#34d399" strokeWidth="0.6" opacity="0.5" />
        <rect x="119" y="73" width="12" height="16" rx="2" fill="var(--bg-root)" />
        <motion.text
          x="125" y="84" textAnchor="middle"
          fill="#34d399" fontSize="9" fontWeight="600" fontFamily="var(--font-mono)"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          transition={{ delay: 1.9 }}
        >
          80
        </motion.text>
      </motion.g>
      {/* Step height — inner */}
      <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.2, duration: 0.5 }}>
        <line x1="135" y1="70" x2="135" y2="130" stroke="#fbbf24" strokeWidth="1" />
        <line x1="113" y1="70" x2="138" y2="70" stroke="#fbbf24" strokeWidth="0.6" opacity="0.5" />
        <rect x="130" y="93" width="12" height="16" rx="2" fill="var(--bg-root)" />
        <motion.text
          x="136" y="104" textAnchor="middle"
          fill="#fbbf24" fontSize="9" fontWeight="600" fontFamily="var(--font-mono)"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          transition={{ delay: 2.6 }}
        >
          50
        </motion.text>
      </motion.g>
      {/* Hole with diameter */}
      <motion.circle
        cx="57" cy="100" r="12"
        fill="none" stroke="var(--text-secondary)" strokeWidth="1"
        strokeDasharray="3,2"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ delay: 3, duration: 0.6 }}
      />
      <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 3.4 }}>
        <line x1="45" y1="100" x2="69" y2="100" stroke="#c084fc" strokeWidth="1" />
        <rect x="140" y="93" width="28" height="14" rx="2" fill="var(--bg-root)" stroke="#c084fc" strokeWidth="0.5" />
        <line x1="69" y1="100" x2="140" y2="100" stroke="#c084fc" strokeWidth="0.5" strokeDasharray="2,2" opacity="0.4" />
        <motion.text
          x="154" y="103" textAnchor="middle"
          fill="#c084fc" fontSize="8" fontWeight="600" fontFamily="var(--font-mono)"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          transition={{ delay: 3.8 }}
        >
          ⌀ 24
        </motion.text>
      </motion.g>
      {/* Arrow markers */}
      <defs>
        <marker id="arrowG" markerWidth="6" markerHeight="4" refX="5" refY="2" orient="auto">
          <path d="M 0 0 L 6 2 L 0 4" fill="none" stroke="#34d399" strokeWidth="0.8" />
        </marker>
        <marker id="arrowGr" markerWidth="6" markerHeight="4" refX="1" refY="2" orient="auto-start-reverse">
          <path d="M 6 0 L 0 2 L 6 4" fill="none" stroke="#34d399" strokeWidth="0.8" />
        </marker>
      </defs>
      {/* Measuring pulse */}
      <motion.circle
        cx="57" cy="100" r="12"
        fill="none" stroke="#c084fc" strokeWidth="2"
        animate={{ opacity: [0, 0.5, 0], scale: [1, 1.6, 2] }}
        transition={{ duration: 2.5, repeat: Infinity, delay: 4 }}
      />
    </svg>
  );
}

function GeometryScene() {
  return (
    <svg viewBox="0 0 200 160" className="w-full h-full">
      {/* Ground plane grid */}
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <motion.line
          key={`gx-${i}`}
          x1={30 + i * 22} y1="140" x2={50 + i * 22} y2="122"
          stroke="var(--text-subtle)" strokeWidth="0.3"
          initial={{ opacity: 0 }}
          animate={{ opacity: 0.2 }}
          transition={{ delay: i * 0.05 }}
        />
      ))}
      {[0, 1, 2, 3].map((i) => (
        <motion.line
          key={`gy-${i}`}
          x1="30" y1={140 - i * 6} x2="165" y2={122 - i * 6}
          stroke="var(--text-subtle)" strokeWidth="0.3"
          initial={{ opacity: 0 }}
          animate={{ opacity: 0.15 }}
          transition={{ delay: i * 0.05 }}
        />
      ))}
      {/* 3D L-shaped solid — isometric */}
      {/* Front face */}
      <motion.path
        d="M 40 120 L 120 120 L 120 65 L 85 65 L 85 40 L 40 40 Z"
        fill="rgba(96, 165, 250, 0.06)"
        stroke="#60a5fa"
        strokeWidth="1.5"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 1.2, ease: 'easeOut' }}
      />
      {/* Top face */}
      <motion.path
        d="M 40 40 L 60 25 L 105 25 L 105 50 L 140 50 L 120 65 L 85 65 L 85 40 Z"
        fill="rgba(96, 165, 250, 0.1)"
        stroke="#60a5fa"
        strokeWidth="1.5"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 1, delay: 1, ease: 'easeOut' }}
      />
      {/* Right face */}
      <motion.path
        d="M 120 65 L 140 50 L 140 105 L 120 120 Z"
        fill="rgba(96, 165, 250, 0.04)"
        stroke="#60a5fa"
        strokeWidth="1.5"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.8, delay: 1.8, ease: 'easeOut' }}
      />
      {/* Edge highlight sweep */}
      <motion.path
        d="M 40 120 L 120 120 L 140 105"
        fill="none"
        stroke="white"
        strokeWidth="2"
        strokeLinecap="round"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: [0, 1], opacity: [0, 0.5, 0] }}
        transition={{ duration: 2, delay: 2.5, repeat: Infinity, repeatDelay: 3 }}
      />
      {/* Vertices */}
      {[
        [40, 120], [120, 120], [120, 65], [85, 65], [85, 40], [40, 40],
        [60, 25], [105, 25], [105, 50], [140, 50], [140, 105],
      ].map(([cx, cy], i) => (
        <motion.circle
          key={`v-${i}`}
          cx={cx} cy={cy} r="2.5"
          fill="#60a5fa"
          initial={{ opacity: 0, scale: 0 }}
          animate={{ opacity: [0, 1, 0.7], scale: [0, 1.5, 1] }}
          transition={{ delay: 0.3 + i * 0.18, duration: 0.4 }}
        />
      ))}
      {/* Extrude direction arrow */}
      <motion.g initial={{ opacity: 0 }} animate={{ opacity: 0.6 }} transition={{ delay: 2.5 }}>
        <line x1="60" y1="80" x2="60" y2="55" stroke="#60a5fa" strokeWidth="1" strokeDasharray="3,2" />
        <motion.polygon
          points="55,58 60,48 65,58"
          fill="#60a5fa"
          animate={{ y: [0, -3, 0] }}
          transition={{ duration: 1.5, repeat: Infinity }}
        />
        <text x="66" y="68" fill="#60a5fa" fontSize="7" fontFamily="var(--font-mono)" opacity="0.7">
          extrude
        </text>
      </motion.g>
    </svg>
  );
}

function FeaturesScene() {
  return (
    <svg viewBox="0 0 200 160" className="w-full h-full">
      {/* Base solid */}
      <motion.path
        d="M 35 115 L 135 115 L 135 50 L 35 50 Z"
        fill="rgba(192, 132, 252, 0.07)"
        stroke="#c084fc"
        strokeWidth="1.5"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        transition={{ duration: 0.4 }}
      />
      <motion.path
        d="M 35 50 L 55 35 L 155 35 L 135 50"
        fill="rgba(192, 132, 252, 0.04)"
        stroke="#c084fc"
        strokeWidth="1.5"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        transition={{ delay: 0.15, duration: 0.4 }}
      />
      <motion.path
        d="M 135 50 L 155 35 L 155 100 L 135 115"
        fill="rgba(192, 132, 252, 0.02)"
        stroke="#c084fc"
        strokeWidth="1.5"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        transition={{ delay: 0.3, duration: 0.4 }}
      />

      {/* Hole 1 — animated cut with ripple */}
      <motion.circle
        cx="70" cy="82" r="15"
        fill="var(--bg-root)"
        stroke="#f87171"
        strokeWidth="1.5"
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.8, duration: 0.5, type: 'spring', stiffness: 300, damping: 15 }}
      />
      {/* Ripple */}
      {[0, 1, 2].map((r) => (
        <motion.circle
          key={`r1-${r}`}
          cx="70" cy="82" r="15"
          fill="none" stroke="#f87171" strokeWidth="1"
          initial={{ opacity: 0, scale: 1 }}
          animate={{ opacity: [0, 0.4, 0], scale: [1, 1.5 + r * 0.5, 2 + r * 0.5] }}
          transition={{ delay: 0.8 + r * 0.2, duration: 0.8 }}
        />
      ))}
      {/* CUT label */}
      <motion.text
        x="70" y="86" textAnchor="middle"
        fill="#f87171" fontSize="6" fontFamily="var(--font-mono)" fontWeight="700"
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 1, 0.8] }}
        transition={{ delay: 1.2, duration: 0.5 }}
      >
        THRU-CUT
      </motion.text>

      {/* Hole 2 — smaller, delayed */}
      <motion.circle
        cx="110" cy="82" r="10"
        fill="var(--bg-root)"
        stroke="#f87171"
        strokeWidth="1.5"
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 1.8, duration: 0.5, type: 'spring', stiffness: 300, damping: 15 }}
      />
      {[0, 1].map((r) => (
        <motion.circle
          key={`r2-${r}`}
          cx="110" cy="82" r="10"
          fill="none" stroke="#f87171" strokeWidth="1"
          initial={{ opacity: 0, scale: 1 }}
          animate={{ opacity: [0, 0.4, 0], scale: [1, 1.8 + r * 0.5, 2.5 + r * 0.5] }}
          transition={{ delay: 1.8 + r * 0.2, duration: 0.8 }}
        />
      ))}

      {/* Fillets — smooth arcs on corners */}
      {[
        { d: 'M 135 58 Q 130 50 122 50', delay: 2.8 },
        { d: 'M 35 58 Q 40 50 48 50', delay: 3.0 },
        { d: 'M 135 107 Q 130 115 122 115', delay: 3.2 },
        { d: 'M 35 107 Q 40 115 48 115', delay: 3.4 },
      ].map((fillet, i) => (
        <motion.path
          key={`f-${i}`}
          d={fillet.d}
          fill="none" stroke="#fbbf24" strokeWidth="2.5" strokeLinecap="round"
          initial={{ pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ delay: fillet.delay, duration: 0.4 }}
        />
      ))}
      {/* Fillet label */}
      <motion.text
        x="150" y="57" fill="#fbbf24" fontSize="7" fontFamily="var(--font-mono)"
        initial={{ opacity: 0 }} animate={{ opacity: 0.7 }}
        transition={{ delay: 3.5 }}
      >
        R3
      </motion.text>

      {/* Feature tree sidebar */}
      <motion.g initial={{ opacity: 0 }} animate={{ opacity: 0.5 }} transition={{ delay: 4 }}>
        {['Base', 'Hole ⌀30', 'Hole ⌀20', 'Fillet R3'].map((label, i) => (
          <motion.g key={label} initial={{ opacity: 0, x: -5 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 4 + i * 0.3 }}>
            <rect x="155" y={40 + i * 16} width="3" height="3" rx="1" fill={i === 0 ? '#c084fc' : i < 3 ? '#f87171' : '#fbbf24'} />
            <text x="162" y={44 + i * 16} fill="var(--text-muted)" fontSize="5.5" fontFamily="var(--font-mono)">{label}</text>
          </motion.g>
        ))}
      </motion.g>
    </svg>
  );
}

function CodegenScene() {
  const codeLines = [
    { text: '// Parametric Bracket', cls: 'comment' },
    { text: 'width  = 120; // [60:200:1]', cls: 'param' },
    { text: 'height = 80;  // [40:150:1]', cls: 'param' },
    { text: 'depth  = 40;  // [10:80:1]', cls: 'param' },
    { text: 'hole_d = 24;  // [5:40:0.5]', cls: 'param' },
    { text: '', cls: 'blank' },
    { text: 'module part() {', cls: 'keyword' },
    { text: '  difference() {', cls: 'keyword' },
    { text: '    cube([width, height, depth]);', cls: 'fn' },
    { text: '    // Through holes', cls: 'comment' },
    { text: '    translate([35, 40, -1])', cls: 'fn' },
    { text: '      cylinder(h=depth+2, d=hole_d);', cls: 'fn' },
    { text: '    translate([75, 40, -1])', cls: 'fn' },
    { text: '      cylinder(h=depth+2, d=20);', cls: 'fn' },
    { text: '  }', cls: 'keyword' },
    { text: '}', cls: 'keyword' },
    { text: 'part();', cls: 'call' },
  ];

  const colorMap: Record<string, string> = {
    comment: 'var(--text-muted)',
    param: '#34d399',
    keyword: '#c084fc',
    fn: '#60a5fa',
    call: '#e8a23e',
    blank: 'transparent',
  };

  return (
    <div className="w-full h-full flex items-center justify-center p-3">
      <div
        className="w-full max-w-[320px] rounded-lg border border-[var(--border-default)] bg-[var(--bg-root)] overflow-hidden shadow-lg"
        style={{ fontFamily: 'var(--font-mono)' }}
      >
        {/* Tab bar */}
        <div className="flex items-center gap-2 px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
          <div className="flex gap-1.5">
            <div className="w-2.5 h-2.5 rounded-full bg-[#f87171]" />
            <div className="w-2.5 h-2.5 rounded-full bg-[#fbbf24]" />
            <div className="w-2.5 h-2.5 rounded-full bg-[#34d399]" />
          </div>
          <span className="text-[9px] text-[var(--text-muted)] ml-1">model.scad</span>
          <div className="flex-1" />
          <motion.span
            className="text-[8px] px-1.5 py-0.5 rounded bg-[var(--accent-muted)] text-[var(--accent)]"
            animate={{ opacity: [0.5, 1, 0.5] }}
            transition={{ duration: 1.5, repeat: Infinity }}
          >
            writing...
          </motion.span>
        </div>
        {/* Code body */}
        <div className="px-2 py-1.5 space-y-0">
          {codeLines.map((line, i) => (
            <motion.div
              key={i}
              className="flex items-center"
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.3, duration: 0.25 }}
            >
              <span className="w-5 text-right text-[var(--text-subtle)] select-none pr-2" style={{ fontSize: '8px' }}>
                {i + 1}
              </span>
              <span style={{ fontSize: '9.5px', lineHeight: '16px', whiteSpace: 'pre', color: colorMap[line.cls] }}>
                {line.text}
              </span>
              {i === codeLines.length - 1 && (
                <motion.span
                  className="inline-block w-[4px] h-[11px] ml-[1px]"
                  style={{ background: '#e8a23e', verticalAlign: 'text-bottom' }}
                  animate={{ opacity: [1, 0] }}
                  transition={{ duration: 0.7, repeat: Infinity }}
                />
              )}
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
}

function CompilingScene() {
  return (
    <svg viewBox="0 0 200 160" className="w-full h-full">
      {/* Wireframe model */}
      <motion.path
        d="M 55 110 L 135 110 L 135 50 L 55 50 Z"
        fill="none" stroke="var(--accent)" strokeWidth="1"
        initial={{ opacity: 0 }} animate={{ opacity: 0.8 }}
        transition={{ duration: 0.3 }}
      />
      <motion.path
        d="M 55 50 L 75 35 L 155 35 L 135 50"
        fill="none" stroke="var(--accent)" strokeWidth="1"
        initial={{ opacity: 0 }} animate={{ opacity: 0.6 }}
        transition={{ delay: 0.1 }}
      />
      <motion.path
        d="M 135 50 L 155 35 L 155 95 L 135 110"
        fill="none" stroke="var(--accent)" strokeWidth="1"
        initial={{ opacity: 0 }} animate={{ opacity: 0.4 }}
        transition={{ delay: 0.2 }}
      />

      {/* Solid fill — sweeps in from left */}
      <defs>
        <clipPath id="solidFill">
          <motion.rect
            x="55" y="35" width="0" height="80"
            animate={{ width: [0, 100, 100, 0] }}
            transition={{ duration: 4, repeat: Infinity, times: [0, 0.4, 0.8, 1], ease: 'easeInOut' }}
          />
        </clipPath>
      </defs>
      <path d="M 55 110 L 135 110 L 135 50 L 55 50 Z" fill="rgba(232, 162, 62, 0.12)" clipPath="url(#solidFill)" />
      <path d="M 55 50 L 75 35 L 155 35 L 135 50 Z" fill="rgba(232, 162, 62, 0.08)" clipPath="url(#solidFill)" />
      <path d="M 135 50 L 155 35 L 155 95 L 135 110 Z" fill="rgba(232, 162, 62, 0.05)" clipPath="url(#solidFill)" />

      {/* Processing orbit rings */}
      <motion.circle
        cx="100" cy="78" r="35"
        fill="none" stroke="var(--accent)" strokeWidth="1.5"
        strokeDasharray="12 6"
        animate={{ rotate: 360 }}
        transition={{ duration: 4, repeat: Infinity, ease: 'linear' }}
        style={{ transformOrigin: '100px 78px' }}
      />
      <motion.circle
        cx="100" cy="78" r="25"
        fill="none" stroke="var(--accent)" strokeWidth="1"
        strokeDasharray="8 5"
        animate={{ rotate: -360 }}
        transition={{ duration: 3, repeat: Infinity, ease: 'linear' }}
        style={{ transformOrigin: '100px 78px' }}
        opacity={0.5}
      />

      {/* Center WASM chip */}
      <motion.rect
        x="88" y="68" width="24" height="20" rx="3"
        fill="var(--bg-root)" stroke="var(--accent)" strokeWidth="1"
        animate={{ opacity: [0.8, 1, 0.8] }}
        transition={{ duration: 2, repeat: Infinity }}
      />
      {/* Chip pins */}
      {[-1, 0, 1].map((i) => (
        <motion.g key={`pin-${i}`}>
          <line x1="85" y1={74 + i * 5} x2="88" y2={74 + i * 5} stroke="var(--accent)" strokeWidth="1" opacity="0.5" />
          <line x1="112" y1={74 + i * 5} x2="115" y2={74 + i * 5} stroke="var(--accent)" strokeWidth="1" opacity="0.5" />
        </motion.g>
      ))}
      <motion.text
        x="100" y="81" textAnchor="middle"
        fill="var(--accent)" fontSize="7" fontWeight="700" fontFamily="var(--font-mono)"
        animate={{ opacity: [0.6, 1, 0.6] }}
        transition={{ duration: 1.5, repeat: Infinity }}
      >
        WASM
      </motion.text>

      {/* Binary streams flowing into chip */}
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
        const angle = (i / 8) * Math.PI * 2;
        const startX = 100 + Math.cos(angle) * 55;
        const startY = 78 + Math.sin(angle) * 40;
        return (
          <motion.circle
            key={`data-${i}`}
            cx={startX} cy={startY} r="1.5"
            fill="var(--accent)"
            animate={{
              cx: [startX, 100],
              cy: [startY, 78],
              opacity: [0, 0.7, 0],
            }}
            transition={{ duration: 2, repeat: Infinity, delay: i * 0.3, ease: 'easeIn' }}
          />
        );
      })}

      {/* Triangle count */}
      <motion.text
        x="100" y="145" textAnchor="middle"
        fill="var(--text-subtle)" fontSize="7" fontFamily="var(--font-mono)"
        animate={{ opacity: [0.3, 0.6, 0.3] }}
        transition={{ duration: 2, repeat: Infinity }}
      >
        tessellating ~2,400 triangles
      </motion.text>
    </svg>
  );
}

function UnderstandingScene() {
  return (
    <svg viewBox="0 0 200 160" className="w-full h-full">
      {/* Central brain node */}
      <motion.circle
        cx="100" cy="80" r="22"
        fill="rgba(52, 211, 153, 0.04)"
        stroke="#34d399"
        strokeWidth="1.5"
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ duration: 0.6 }}
      />
      <motion.circle
        cx="100" cy="80" r="12"
        fill="rgba(52, 211, 153, 0.08)"
        stroke="#34d399"
        strokeWidth="1"
        animate={{ scale: [1, 1.15, 1] }}
        transition={{ duration: 2, repeat: Infinity }}
      />
      {/* Text lines flowing in from the left */}
      {[30, 50, 70, 90, 110].map((y, i) => (
        <motion.rect
          key={`line-${i}`}
          x="10" y={y} width={20 + Math.random() * 25} height="3" rx="1.5"
          fill="var(--text-subtle)"
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: [0, 0.5, 0], x: [-20, 55] }}
          transition={{ duration: 2.5, repeat: Infinity, delay: i * 0.5 }}
        />
      ))}
      {/* Concept nodes appearing around brain */}
      {[
        { cx: 155, cy: 40, label: 'shape', delay: 1.0 },
        { cx: 160, cy: 80, label: 'dims', delay: 1.5 },
        { cx: 155, cy: 120, label: 'features', delay: 2.0 },
      ].map((node, i) => (
        <motion.g key={`concept-${i}`}>
          <motion.line
            x1="122" y1="80" x2={node.cx - 10} y2={node.cy}
            stroke="#34d399" strokeWidth="0.6" strokeDasharray="3,3"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 0.4 }}
            transition={{ delay: node.delay, duration: 0.6 }}
          />
          <motion.circle
            cx={node.cx} cy={node.cy} r="5"
            fill="#34d399"
            initial={{ opacity: 0, scale: 0 }}
            animate={{ opacity: 0.7, scale: 1 }}
            transition={{ delay: node.delay + 0.3, duration: 0.4 }}
          />
          <motion.text
            x={node.cx} y={node.cy + 14} textAnchor="middle"
            fill="var(--text-subtle)" fontSize="7" fontFamily="var(--font-mono)"
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.5 }}
            transition={{ delay: node.delay + 0.5 }}
          >
            {node.label}
          </motion.text>
        </motion.g>
      ))}
      {/* Pulse rings */}
      {[0, 1, 2].map((i) => (
        <motion.circle
          key={`pulse-${i}`}
          cx="100" cy="80" r="22"
          fill="none" stroke="#34d399" strokeWidth="0.5"
          style={{ transformOrigin: '100px 80px' }}
          animate={{ scale: [1, 2], opacity: [0.4, 0] }}
          transition={{ duration: 2.5, repeat: Infinity, delay: i * 0.8 }}
        />
      ))}
    </svg>
  );
}

// ─── Scene map ───────────────────────────────────────────────────────
const SCENE_MAP: Record<string, React.FC> = {
  scanning: ScanningScene,
  dimensions: DimensionsScene,
  geometry: GeometryScene,
  features: FeaturesScene,
  codegen: CodegenScene,
  compiling: CompilingScene,
  understanding: UnderstandingScene,
};

// ─── Elapsed time formatter ──────────────────────────────────────────
function formatElapsed(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// ─── Main Component ──────────────────────────────────────────────────
export function GenerationLoader({ variant = 'hybrid' }: { variant?: LoaderVariant }) {
  const phases = PHASE_PRESETS[variant];
  const [currentPhase, setCurrentPhase] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [tipIndex, setTipIndex] = useState(0);

  // Reset phase when variant changes
  useEffect(() => {
    setCurrentPhase(0);
    setElapsed(0);
  }, [variant]);

  // Elapsed timer
  useEffect(() => {
    const interval = setInterval(() => setElapsed((p) => p + 1), 1000);
    return () => clearInterval(interval);
  }, []);

  // Phase auto-advance
  useEffect(() => {
    const p = phases[currentPhase];
    if (!p) return;
    const timer = setTimeout(() => {
      setCurrentPhase((prev) => (prev < phases.length - 1 ? prev + 1 : 1));
    }, p.duration * 1000);
    return () => clearTimeout(timer);
  }, [currentPhase, phases]);

  // Tip rotation
  useEffect(() => {
    const interval = setInterval(() => setTipIndex((p) => (p + 1) % TIPS.length), 12000);
    return () => clearInterval(interval);
  }, []);

  const phase = phases[currentPhase];
  const SceneComponent = SCENE_MAP[phase.id] || ScanningScene;

  // Progress
  const totalDuration = useMemo(() => phases.reduce((s, p) => s + p.duration, 0), [phases]);
  const elapsedInPhases = useMemo(
    () => phases.slice(0, currentPhase).reduce((s, p) => s + p.duration, 0),
    [currentPhase, phases]
  );
  const overallProgress = Math.min(0.95, (elapsedInPhases + Math.min(elapsed - elapsedInPhases, phase.duration)) / totalDuration);

  return (
    <div className="w-full max-w-2xl mx-auto">
      <div
        className="relative rounded-2xl border border-[var(--border-default)] overflow-hidden"
        style={{ background: 'var(--bg-surface)' }}
      >
        {/* Ambient glow — dual */}
        <div
          className="absolute -top-24 left-1/2 -translate-x-1/2 w-96 h-48 rounded-full blur-3xl transition-colors duration-1000"
          style={{ background: phase.color, opacity: 0.08 }}
        />
        <div
          className="absolute -bottom-16 left-1/2 -translate-x-1/2 w-64 h-32 rounded-full blur-3xl transition-colors duration-1000"
          style={{ background: phase.color, opacity: 0.05 }}
        />

        <div className="relative z-10 p-6 sm:p-8">
          {/* Phase stepper */}
          <div className="flex items-center justify-center gap-1.5 sm:gap-2 mb-6">
            {phases.map((p, i) => (
              <div key={p.id} className="flex items-center gap-1.5 sm:gap-2">
                <motion.div
                  className="relative flex items-center justify-center"
                  animate={i === currentPhase ? { scale: [1, 1.12, 1] } : {}}
                  transition={{ duration: 1.5, repeat: Infinity }}
                >
                  <div
                    className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center border-2 transition-all duration-500 ${
                      i < currentPhase
                        ? 'border-[var(--success)] bg-[var(--success)]/15'
                        : i === currentPhase
                        ? ''
                        : 'border-[var(--border-default)] bg-[var(--bg-elevated)]'
                    }`}
                    style={i === currentPhase ? { borderColor: phase.color, background: `${phase.color}10` } : {}}
                  >
                    {i < currentPhase ? (
                      <CheckCircle className="w-3.5 h-3.5 text-[var(--success)]" />
                    ) : (
                      <p.icon
                        className="w-3 h-3 sm:w-3.5 sm:h-3.5"
                        style={{ color: i === currentPhase ? phase.color : 'var(--text-subtle)' }}
                      />
                    )}
                  </div>
                  {i === currentPhase && (
                    <motion.div
                      className="absolute inset-0 rounded-full border-2"
                      style={{ borderColor: phase.color }}
                      animate={{ scale: [1, 1.7, 1.7], opacity: [0.5, 0, 0] }}
                      transition={{ duration: 2, repeat: Infinity }}
                    />
                  )}
                </motion.div>
                {i < phases.length - 1 && (
                  <div
                    className={`w-3 sm:w-5 h-0.5 rounded-full transition-colors duration-500 ${
                      i < currentPhase ? 'bg-[var(--success)]' : 'bg-[var(--border-default)]'
                    }`}
                  />
                )}
              </div>
            ))}
          </div>

          {/* Phase title & subtitle */}
          <div className="text-center mb-5">
            <AnimatePresence mode="wait">
              <motion.div
                key={phase.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.4 }}
              >
                <div className="flex items-center justify-center gap-2.5 mb-1.5">
                  <phase.icon className="w-5 h-5" style={{ color: phase.color }} />
                  <h3
                    className="text-xl font-bold text-[var(--text-primary)]"
                    style={{ fontFamily: 'var(--font-heading)' }}
                  >
                    {phase.title}
                  </h3>
                </div>
                <p className="text-sm text-[var(--text-muted)]">{phase.subtitle}</p>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Animated scene + particles */}
          <div
            className="relative w-full aspect-[5/3] mb-5 rounded-xl overflow-hidden transition-all duration-700"
            style={{
              background: 'var(--bg-root)',
              boxShadow: `0 0 40px -10px ${phase.color}15, inset 0 0 30px -10px ${phase.color}08`,
              border: `1px solid ${phase.color}20`,
            }}
          >
            {/* Dot grid */}
            <div
              className="absolute inset-0 opacity-[0.025]"
              style={{
                backgroundImage: 'radial-gradient(circle, white 1px, transparent 1px)',
                backgroundSize: '14px 14px',
              }}
            />
            <Particles color={phase.color} />
            <AnimatePresence mode="wait">
              <motion.div
                key={phase.id}
                className="absolute inset-0"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.06 }}
                transition={{ duration: 0.6 }}
              >
                <SceneComponent />
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Live activity log */}
          <div className="mb-5">
            <AnimatePresence mode="wait">
              <motion.div
                key={phase.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3 }}
              >
                <ActivityLog messages={phase.logMessages} color={phase.color} />
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Progress bar */}
          <div className="mb-3">
            <div className="h-1.5 bg-[var(--bg-elevated)] rounded-full overflow-hidden">
              <motion.div
                className="h-full rounded-full relative"
                style={{ background: phase.color }}
                animate={{ width: `${Math.max(2, overallProgress * 100)}%` }}
                transition={{ duration: 0.8, ease: 'easeOut' }}
              >
                {/* Shimmer on progress bar */}
                <motion.div
                  className="absolute inset-0 rounded-full"
                  style={{
                    background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.3), transparent)',
                  }}
                  animate={{ x: ['-100%', '200%'] }}
                  transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
                />
              </motion.div>
            </div>
          </div>

          {/* Footer stats */}
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] mb-5">
            <div className="flex items-center gap-1.5" style={{ fontFamily: 'var(--font-mono)' }}>
              <motion.div
                className="w-1.5 h-1.5 rounded-full"
                style={{ background: phase.color }}
                animate={{ opacity: [1, 0.3, 1] }}
                transition={{ duration: 1, repeat: Infinity }}
              />
              Phase {currentPhase + 1}/{phases.length}
            </div>
            <div style={{ fontFamily: 'var(--font-mono)' }}>
              {formatElapsed(elapsed)}
            </div>
            <div className="text-[var(--text-subtle)] hidden sm:block" style={{ fontFamily: 'var(--font-mono)' }}>
              AI &rarr; OpenSCAD &rarr; STL
            </div>
          </div>

          {/* Rotating tips */}
          <div className="border-t border-[var(--border-subtle)] pt-4">
            <AnimatePresence mode="wait">
              <motion.div
                key={tipIndex}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.4 }}
                className="flex items-start gap-2.5"
              >
                <Lightbulb className="w-3.5 h-3.5 text-[var(--accent)] mt-0.5 flex-shrink-0" />
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  <span className="text-[var(--text-secondary)] font-medium">Tip: </span>
                  {TIPS[tipIndex]}
                </p>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
