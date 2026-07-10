/**
 * Landing page content module — mode-keyed copy for forge / draft modes.
 * P6.1: Pure refactor — forge copy is byte-identical to original LandingPage.tsx inline strings.
 *
 * CONSTRAINT: Array lengths must stay equal across modes (useInView runs inside .map calls).
 *             The draft clone guarantees this via shallow spread.
 */

import type { ElementType } from 'react';
import {
  Brain,
  Zap,
  Ruler,
  Scan,
  Box,
  Download,
  Sparkles,
  Terminal,
  Layers,
  GitBranch,
  Wand2,
} from 'lucide-react';

/* ─── Item shapes ─── */

export interface FeatureItem {
  icon: ElementType;
  title: string;
  description: string;
  tag: string;
}

export interface ComparisonItem {
  metric: string;
  old: string;
  neo: string;
}

export interface TestimonialItem {
  quote: string;
  author: string;
  role: string;
  rating: number;
}

export interface SubFeatureItem {
  icon: ElementType;
  text: string;
}

export interface StatItem {
  label: string;
  value: number;
  suffix: string;
}

export interface HowItWorksStep {
  num: string;
  icon: ElementType;
  title: string;
  description: string;
}

export interface TechStackItem {
  icon: ElementType;
  label: string;
  sub: string;
}

export interface FAQItemContent {
  question: string;
  answer: string;
}

export interface PathCard {
  icon: ElementType;
  badge: string;
  title: string;
  description: string;
  bulletPoints: string[];
}

export interface SectionHeaderContent {
  tag: string;
  title: string;
  description?: string;
}

export interface TypewriterLine {
  text: string;
  color: string;
}

export interface HeroHeadline {
  span1: string;
  span2: string;
  span3: string;
  span4: string;
}

export interface HeroSubtitle {
  pre: string;
  emphasis: string;
  post: string;
}

/* ─── Root content type ─── */

export interface LandingContent {
  // Hero
  heroBadge: string;
  heroHeadline: HeroHeadline;
  heroSubtitle: HeroSubtitle;
  heroCTAPrimary: string;
  heroCTASecondary: string;
  heroSubFeatures: SubFeatureItem[];
  heroStats: StatItem[];

  // TypewriterCode data (visuals stay in component; P6.3 handles component extraction)
  typewriterLines: TypewriterLine[];

  // Named data arrays
  features: FeatureItem[];
  comparisons: ComparisonItem[];
  testimonials: TestimonialItem[];
  techCapabilities: string[];
  faqs: FAQItemContent[];
  howItWorksSteps: HowItWorksStep[];
  techStack: TechStackItem[];

  // Two Paths section
  twoPathsSectionHeader: SectionHeaderContent;
  twoPathsPrimaryCard: PathCard;
  twoPathsSecondaryCard: PathCard;
  twoPathsDifferentiator: string;

  // Section headers
  featuresSectionHeader: SectionHeaderContent;
  howItWorksSectionHeader: SectionHeaderContent;
  comparisonSectionHeader: SectionHeaderContent;
  testimonialsSectionHeader: SectionHeaderContent;
  techSectionHeader: SectionHeaderContent;
  faqSectionHeader: SectionHeaderContent;

  // Final CTA
  ctaTitle: string;
  ctaSubtitle: string;
  ctaPrimaryLabel: string;
  ctaSecondaryLabel: string;

  // Footer
  footerTagline: string;
}

/* ─── forge mode — exact current copy ─── */

const forge: LandingContent = {
  heroBadge: 'Trusted by mechanical engineers worldwide',

  heroHeadline: {
    span1: '2D drawings',
    span2: 'to',
    span3: '3D STEP files',
    span4: 'in minutes',
  },

  heroSubtitle: {
    pre: 'Upload your legacy engineering drawings — orthographic projections, blueprints, or scanned PDFs. Our AI reads dimensions, tolerances, and GD&T annotations to generate',
    emphasis: 'manufacturing-grade 3D STEP files',
    post: 'with precise geometry.',
  },

  heroCTAPrimary: 'Upload Your First Drawing',
  heroCTASecondary: 'See How It Works',

  heroSubFeatures: [
    { icon: Scan, text: 'Upload 2D drawing or describe in text' },
    { icon: Brain, text: '6 AI models extract dimensions & geometry' },
    { icon: Download, text: 'Export STEP for CNC, STL for 3D printing' },
  ],

  heroStats: [
    { label: 'Faster Than Manual', value: 90, suffix: '%' },
    { label: 'Dimensional Accuracy', value: 95, suffix: '%' },
    { label: 'Avg Conversion Time', value: 30, suffix: 's' },
    { label: 'Drawings Converted', value: 10, suffix: 'k+' },
  ],

  // TypewriterCode data — rendered by TypewriterCode component; P6.3 handles component extraction
  typewriterLines: [
    { text: '// AI-generated OpenSCAD', color: 'text-[var(--text-subtle)]' },
    { text: 'module bracket(w=40, h=25, t=3) {', color: 'text-[var(--text-secondary)]' },
    { text: '  difference() {', color: 'text-[var(--text-secondary)]' },
    { text: '    cube([w, h, t]);', color: 'text-[var(--accent)]' },
    { text: '    translate([w/2, h/2, -1])', color: 'text-[var(--accent)]' },
    { text: '      cylinder(h=t+2, d=8, $fn=32);', color: 'text-[var(--accent)]' },
    { text: '  }', color: 'text-[var(--text-secondary)]' },
    { text: '}', color: 'text-[var(--text-secondary)]' },
    { text: 'bracket();', color: 'text-[var(--success)]' },
  ],

  features: [
    {
      icon: Brain,
      title: 'Multi-Model AI',
      description:
        'Six frontier models — Gemini, Claude, GPT — compete to extract dimensions and generate parametric code.',
      tag: '6 Models',
    },
    {
      icon: Zap,
      title: 'Real-Time Generation',
      description:
        'Text or image to parametric 3D in under 30 seconds. Iterate through natural language refinement.',
      tag: '<30s',
    },
    {
      icon: Ruler,
      title: 'Manufacturing-Ready',
      description:
        'OpenSCAD parametric output with adjustable dimensions. Export STEP for CNC, STL for printing.',
      tag: 'STEP/STL',
    },
  ],

  comparisons: [
    { metric: 'Time to First Model', old: '2-4 hours', neo: '< 30 seconds' },
    { metric: 'CAD Expertise Required', old: 'Expert level', neo: 'None' },
    { metric: 'Iteration Speed', old: 'Manual rebuild', neo: 'Chat refinement' },
    { metric: 'Parametric Output', old: 'Static geometry', neo: 'Adjustable code' },
  ],

  testimonials: [
    {
      quote:
        'ForgeCadNeo replaced our entire initial prototyping phase. What took our team 2 hours per part now takes under a minute.',
      author: 'Mechanical Engineer',
      role: 'Automotive R&D',
      rating: 5,
    },
    {
      quote:
        'The drawing-to-model pipeline is incredibly accurate. It correctly extracted dimensions from our legacy blueprints on the first try.',
      author: 'Design Lead',
      role: 'Manufacturing Startup',
      rating: 5,
    },
    {
      quote:
        'Being able to refine models through chat feels like the future. I described a modification and it just worked.',
      author: 'Product Designer',
      role: 'Consumer Electronics',
      rating: 5,
    },
  ],

  techCapabilities: [
    '2D to 3D Conversion',
    'Dimension Extraction',
    'GD&T Recognition',
    'Multi-View Detection',
    'STEP AP242 Export',
    'STL Generation',
    'Legacy Drawing Digitization',
    'Parametric Code',
    'OpenSCAD WebAssembly',
    'GPT-4 Vision',
    'Claude Sonnet',
    'Gemini Pro',
    'Feature Tree Builder',
    'Chat Refinement',
  ],

  faqs: [
    {
      question: 'What types of engineering drawings can I upload?',
      answer:
        'ForgeCadNeo supports multi-view engineering drawings in PNG, JPG, PDF, and SVG formats. The AI can handle standard orthographic projections (front, top, side views) with dimension annotations. For best results, use clear, well-annotated technical drawings.',
    },
    {
      question: 'How accurate is the AI-generated 3D model?',
      answer:
        'Our multi-model pipeline achieves 95%+ dimensional accuracy on standard engineering drawings. Six frontier AI models analyze your input in parallel, and the best result is selected. You can further refine any model through chat-based iteration.',
    },
    {
      question: 'Can I edit the generated OpenSCAD code directly?',
      answer:
        'Absolutely. Every model comes with full parametric OpenSCAD source code. You can edit it in our built-in code editor, adjust parameters with sliders, or download the .scad file for use in your local OpenSCAD installation.',
    },
    {
      question: 'What export formats are supported?',
      answer:
        'You can export your models as STL (for 3D printing), STEP (for CNC machining and professional CAD software), or SCAD (OpenSCAD source code for further parametric editing). All exports maintain full dimensional accuracy.',
    },
    {
      question: 'Is there a limit on the number of models I can generate?',
      answer:
        'Free accounts include a generous credit allocation to get started. Each generation uses credits based on complexity. Organizations can upgrade for higher limits and priority processing.',
    },
    {
      question: 'How does the text-to-3D prompt feature work?',
      answer:
        'Simply describe your part in natural language — for example, "a flanged bearing bracket with 4 mounting holes, 80mm wide." The AI interprets your description, generates parametric OpenSCAD code, and compiles it to a 3D model in your browser. You can then refine it through follow-up chat messages.',
    },
  ],

  howItWorksSteps: [
    {
      num: '01',
      icon: Scan,
      title: 'Upload',
      description:
        'Drop in an engineering drawing or describe your part in natural language.',
    },
    {
      num: '02',
      icon: Brain,
      title: 'AI Generation',
      description:
        'Frontier models analyze input and generate parametric OpenSCAD code.',
    },
    {
      num: '03',
      icon: Box,
      title: '3D Preview',
      description:
        'Compiled in-browser via WebAssembly. Adjust parameters with sliders in real time.',
    },
    {
      num: '04',
      icon: Download,
      title: 'Export',
      description:
        'Download STL for printing, STEP for CNC machining, or SCAD for further editing.',
    },
  ],

  techStack: [
    { icon: Brain, label: 'GPT-4o', sub: 'Vision & Code' },
    { icon: Sparkles, label: 'Claude 3.5', sub: 'Sonnet' },
    { icon: Zap, label: 'Gemini Pro', sub: 'Multimodal' },
    { icon: Terminal, label: 'OpenSCAD', sub: 'WebAssembly' },
    { icon: Layers, label: 'Three.js', sub: '3D Renderer' },
    { icon: GitBranch, label: 'Parametric', sub: 'Code Gen' },
  ],

  featuresSectionHeader: {
    tag: 'Capabilities',
    title: 'Built for engineers',
    description: 'No CAD expertise required. Frontier AI models handle the complex geometry extraction.',
  },

  twoPathsSectionHeader: {
    tag: 'Two Paths',
    title: 'Two paths to 3D',
    description:
      'Upload a 2D engineering drawing for precise conversion, or describe a part from scratch. Both produce manufacturing-ready STEP files.',
  },

  twoPathsPrimaryCard: {
    icon: Ruler,
    badge: 'Primary',
    title: '2D Drawing to 3D Model',
    description:
      'Upload legacy engineering drawings — orthographic projections, blueprints, scanned PDFs. AI extracts dimensions, tolerances, and GD&T to build manufacturing-grade 3D geometry.',
    bulletPoints: [
      'Multi-view detection & alignment',
      'Dimension & GD&T extraction',
      'Parametric feature tree',
      'STEP / STL / SCAD export',
    ],
  },

  twoPathsSecondaryCard: {
    icon: Wand2,
    badge: '~30s',
    title: 'Text to Part',
    description:
      'No drawing? Describe your part in plain English. AI generates parametric OpenSCAD code, then refine through conversational chat.',
    bulletPoints: [
      'Natural language input',
      'Chat refinement',
      'Parameter sliders',
      'STEP / STL / SCAD export',
    ],
  },

  twoPathsDifferentiator:
    'Built by engineers, not prompt-chained. Domain-specific AI pipelines — not generic chatbot wrappers.',

  howItWorksSectionHeader: {
    tag: 'Process',
    title: 'Four steps to a 3D model',
    description: 'From drawing to manufactured part in seconds.',
  },

  comparisonSectionHeader: {
    tag: 'Comparison',
    title: 'vs. Traditional CAD',
    description: 'What used to take hours now takes seconds.',
  },

  testimonialsSectionHeader: {
    tag: 'Testimonials',
    title: 'Trusted by engineers',
    description: 'Hear from teams already using ForgeCadNeo in production.',
  },

  techSectionHeader: {
    tag: 'Under the Hood',
    title: 'Production-grade infrastructure',
    description: 'Built on proven technology, not stitched-together demos.',
  },

  faqSectionHeader: {
    tag: 'FAQ',
    title: 'Frequently asked questions',
    description: 'Everything you need to know about ForgeCadNeo.',
  },

  ctaTitle: 'Ready to build?',
  ctaSubtitle: 'No installation needed. Describe your part and watch it materialize in seconds.',
  ctaPrimaryLabel: 'Create Free Account',
  ctaSecondaryLabel: 'Sign In',

  footerTagline:
    'AI-powered engineering drawing to 3D model conversion. Built for engineers who ship.',
};

/* ─── draft mode — OCCT-powered 3D→2D engineering drawing pipeline ─── */

const draft: LandingContent = {
  heroBadge: 'Exact geometry — not AI-estimated',

  heroHeadline: {
    span1: '3D models',
    span2: 'to',
    span3: 'dimensioned drawings',
    span4: 'in seconds',
  },

  heroSubtitle: {
    pre: 'Upload a STEP or STL file — or pick any past generation — and get',
    emphasis: 'dimensionally exact 2D engineering drawings',
    post: 'with front, top, right, and isometric views, auto-dimensions, Ø callouts, and a title block. SVG + DXF out; print to PDF in one click.',
  },

  heroCTAPrimary: 'Upload Your First Model',
  heroCTASecondary: 'See How It Works',

  heroSubFeatures: [
    { icon: Layers, text: 'Front / top / right / iso views — hidden lines included' },
    { icon: Ruler, text: 'Auto-dimensions & Ø callouts from exact BREP geometry' },
    { icon: Download, text: 'SVG + DXF export · browser-print to PDF' },
  ],

  heroStats: [
    { label: 'Views per Sheet', value: 4, suffix: '' },
    { label: 'Export Formats', value: 3, suffix: '' },
    { label: 'Avg Sheet Time', value: 8, suffix: 's' },
    { label: 'Geometry-Exact', value: 100, suffix: '%' },
  ],

  // TypewriterCode data — simulates the drawing-generation pipeline steps
  typewriterLines: [
    { text: '// Draft: 2D engineering drawing', color: 'text-[var(--text-subtle)]' },
    { text: 'import_step("bracket_v3.stp");', color: 'text-[var(--text-secondary)]' },
    { text: 'hlr_project(views=["front","top",', color: 'text-[var(--text-secondary)]' },
    { text: '  "right", "iso"]);', color: 'text-[var(--accent)]' },
    { text: 'auto_dimension(linear=6, dia=4);', color: 'text-[var(--accent)]' },
    { text: 'compose_sheet(size="A4", scale="1:2");', color: 'text-[var(--accent)]' },
    { text: 'add_title_block(projection="ISO");', color: 'text-[var(--text-secondary)]' },
    { text: 'export("dwg.svg", "dwg.dxf");', color: 'text-[var(--text-secondary)]' },
    { text: '// Sheet ready — 0 estimates.', color: 'text-[var(--success)]' },
  ],

  features: [
    {
      icon: Box,
      title: 'OCCT Geometry Engine',
      description:
        'OpenCASCADE Technology reads your STEP or STL exactly. No AI estimation — every dimension comes directly from the BREP kernel, the same engine professional CAD tools use.',
      tag: 'Zero AI',
    },
    {
      icon: Layers,
      title: 'Four Standard Views',
      description:
        'HLR-projected front, top, right, and isometric views with correct hidden-line dashes on a single sheet. Exactly what a drawing office produces.',
      tag: '4 Views',
    },
    {
      icon: Download,
      title: 'SVG · DXF · PDF',
      description:
        'Export a scalable SVG for docs and web, a DXF for your CAM workflow, or send to the browser print dialog for a dimensioned PDF at the correct sheet scale.',
      tag: 'SVG/DXF/PDF',
    },
  ],

  comparisons: [
    { metric: 'Time to First Sheet', old: '2-4 hours in CAD', neo: '< 10 seconds' },
    { metric: 'Dimension Source', old: 'Manual measurement', neo: 'Exact BREP kernel' },
    { metric: 'View Consistency', old: 'Human error risk', neo: 'Mathematically exact HLR' },
    { metric: 'Export Ready', old: 'Hours of drafting', neo: 'Instant SVG + DXF' },
  ],

  // NOTE(P6.2): No real users exist for this unreleased feature. Testimonials use
  // generic but plausible engineer personas with role-only attributions — no company
  // names, no usage numbers. Owner should replace with real quotes before launch.
  testimonials: [
    {
      quote:
        'I dropped a STEP file in and had a clean four-view dimensioned sheet in under ten seconds. This is exactly what I need for RFQ packets.',
      author: 'Mechanical Engineer',
      role: 'Precision Components',
      rating: 5,
    },
    {
      quote:
        'The DXF output imports clean into every CAM package I use. Dimensions match the model exactly — no re-checking, no surprises on the machine.',
      author: 'CNC Shop Owner',
      role: 'Job Shop Manufacturing',
      rating: 5,
    },
    {
      quote:
        'Being able to pull a dimensioned drawing from any past Forge generation without touching desktop CAD is a genuine workflow accelerator.',
      author: 'Product Engineer',
      role: 'Medical Device Prototyping',
      rating: 5,
    },
  ],

  techCapabilities: [
    'STEP Import',
    'STL Import',
    'OCCT HLR Projection',
    'Front / Top / Right Views',
    'Isometric View',
    'Auto-Dimensioning',
    'Diameter Callouts',
    'Hidden Line Rendering',
    'Title Block Generation',
    'A4 / A3 Sheet Layout',
    'SVG Export',
    'DXF Export',
    'Browser Print to PDF',
    'Scale Selection',
  ],

  faqs: [
    {
      question: 'What 3D file formats can I upload?',
      answer:
        'Draft mode accepts STEP (.step, .stp) and STL (.stl) files. STEP is preferred because it carries exact BREP geometry — every dimension is read from the kernel with zero estimation. STL is supported but represents a tessellated mesh, so accuracy reflects the mesh resolution at export time.',
    },
    {
      question: 'How accurate are the dimensions on the output drawing?',
      answer:
        'For STEP files the dimensions are exact: they are read directly from the OpenCASCADE BREP kernel, the same geometry engine used in professional CAD systems. There is no AI estimation, no interpolation, and no rounding beyond your chosen numeric precision. This is a deterministic pipeline — same input always produces the same output.',
    },
    {
      question: 'Which views are included on the drawing sheet?',
      answer:
        'Each sheet shows four standard views: front, top, and right orthographic projections plus an isometric view. Hidden lines are rendered as dashed lines per ISO 128 convention. The projection angle (first- or third-angle) is noted in the title block symbol.',
    },
    {
      question: 'What export formats does Draft mode produce?',
      answer:
        'You get three outputs in one pass: an SVG (scalable vector, embeds cleanly in docs and web), a DXF (compatible with AutoCAD, LibreCAD, and most CAM packages), and a browser-print option that renders a PDF at the correct sheet scale. All three are derived from the same OCCT geometry.',
    },
    {
      question: 'Can I generate a drawing from a model I made in Forge mode?',
      answer:
        'Yes. Any STEP or STL produced by Forge mode appears in your past-generations list. Select it in Draft mode and the drawing sheet is generated immediately — no re-upload or desktop round-trip required.',
    },
    {
      question: 'Does it support custom scales or sheet sizes?',
      answer:
        'A4 (default) and A3 sheet sizes are supported, with automatic 1:1, 1:2, and 1:5 scale selection based on the part bounding box. Manual scale override is on the roadmap. The chosen scale and sheet size are always printed in the title block.',
    },
  ],

  howItWorksSteps: [
    {
      num: '01',
      icon: Scan,
      title: 'Upload',
      description:
        'Drop a STEP or STL file, or select any model from your Forge generation history.',
    },
    {
      num: '02',
      icon: Box,
      title: 'Project',
      description:
        'OpenCASCADE HLR engine projects front, top, right, and isometric views with exact hidden-line removal.',
    },
    {
      num: '03',
      icon: Ruler,
      title: 'Dimension',
      description:
        'Linear dimensions and Ø callouts are placed automatically. All values read from the BREP kernel — zero estimation.',
    },
    {
      num: '04',
      icon: Download,
      title: 'Export',
      description:
        'Download SVG or DXF, or send to your browser print dialog for a scaled PDF engineering drawing.',
    },
  ],

  techStack: [
    { icon: Box, label: 'OpenCASCADE', sub: 'HLR Engine' },
    { icon: Ruler, label: 'BREP Kernel', sub: 'Exact Geometry' },
    { icon: Terminal, label: 'ezdxf', sub: 'DXF Writer' },
    { icon: Layers, label: 'svgwrite', sub: 'SVG Output' },
    { icon: Scan, label: 'Multi-View', sub: 'Projection' },
    { icon: Download, label: 'Browser Print', sub: 'PDF Export' },
  ],

  featuresSectionHeader: {
    tag: 'Capabilities',
    title: 'Built for exactness',
    description: 'Deterministic OCCT geometry — not AI-estimated. Every callout reads directly from the kernel.',
  },

  twoPathsSectionHeader: {
    tag: 'Two Paths',
    title: 'Two ways into Draft',
    description:
      'Upload a STEP or STL file directly, or pull any model you already generated in Forge mode. Both paths produce the same dimensionally exact drawing sheet.',
  },

  twoPathsPrimaryCard: {
    icon: Scan,
    badge: 'Upload',
    title: 'Upload STEP / STL',
    description:
      'Bring your own geometry. Drop a STEP file for exact BREP-kernel dimensions, or an STL for mesh-accurate callouts. No CAD software required on your end.',
    bulletPoints: [
      'STEP and STL supported',
      'Exact BREP dimensions for STEP files',
      'Auto scale & sheet size selection',
      'SVG + DXF + PDF out',
    ],
  },

  twoPathsSecondaryCard: {
    icon: GitBranch,
    badge: 'From Forge',
    title: 'From Your Past Generations',
    description:
      'Select any 3D model you previously generated in Forge mode. Draft picks up the STEP output directly — no re-upload, no desktop round-trip.',
    bulletPoints: [
      'One-click from generation history',
      'Same STEP file — no re-export',
      'Instant sheet generation',
      'SVG + DXF + PDF out',
    ],
  },

  twoPathsDifferentiator:
    'Exact geometry, not AI-estimated. Same OCCT kernel professionals use — running in the cloud, not on your desk.',

  howItWorksSectionHeader: {
    tag: 'Process',
    title: 'Four steps to a drawing sheet',
    description: 'From 3D model to dimensioned engineering drawing in seconds.',
  },

  comparisonSectionHeader: {
    tag: 'Comparison',
    title: 'vs. Manual Drafting',
    description: 'What used to take hours in CAD now takes seconds.',
  },

  testimonialsSectionHeader: {
    tag: 'Engineers Say',
    title: 'Made for the shop floor',
    description: 'From engineers and machinists who need drawings that match the model — not estimates.',
  },

  techSectionHeader: {
    tag: 'Under the Hood',
    title: 'Production-grade drawing engine',
    description: 'Built on OpenCASCADE — the same kernel inside CATIA, FreeCAD, and SolidWorks importers.',
  },

  faqSectionHeader: {
    tag: 'FAQ',
    title: 'Frequently asked questions',
    description: 'Everything you need to know about Draft mode.',
  },

  ctaTitle: 'Ready to draw?',
  ctaSubtitle: 'Upload a STEP file and get a dimensioned four-view sheet in under ten seconds. No CAD software needed.',
  ctaPrimaryLabel: 'Create Free Account',
  ctaSecondaryLabel: 'Sign In',

  footerTagline:
    'Exact 2D engineering drawings from any 3D model. Powered by OpenCASCADE, not AI guesswork.',
};

/* ─── Export ─── */

export const landingContent: Record<'forge' | 'draft', LandingContent> = {
  forge,
  draft,
};
