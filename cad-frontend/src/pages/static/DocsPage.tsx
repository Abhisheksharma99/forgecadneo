import { useNavigate } from 'react-router-dom';
import { motion, useInView } from 'framer-motion';
import { useRef } from 'react';
import {
  BookOpen,
  Wand2,
  Upload,
  Code2,
  Box,
  Download,
  ArrowRight,
  Ruler,
} from 'lucide-react';
import StaticPageLayout from './StaticPageLayout';

const sections = [
  {
    id: 'getting-started',
    icon: BookOpen,
    title: 'Getting Started',
    content: [
      {
        heading: 'Create an Account',
        text: 'Sign up for a free ForgeCadNeo account. You will receive credits to start generating 3D models immediately. No credit card required.',
      },
      {
        heading: 'Choose Your Workflow',
        text: 'ForgeCadNeo offers two paths: "Prompt to Part" for text-based generation, and "Drawing to Model" for uploading engineering drawings. Both produce parametric, export-ready 3D models.',
      },
    ],
  },
  {
    id: 'prompt-to-part',
    icon: Wand2,
    title: 'Prompt to Part',
    content: [
      {
        heading: 'Writing Effective Prompts',
        text: 'Describe your part with specific dimensions, features, and materials. For example: "A flanged bearing bracket, 80mm wide, 50mm tall, 3mm thick, with 4 M6 bolt holes on a 60mm bolt circle and a central bore of 25mm diameter." The more precise your description, the better the output.',
      },
      {
        heading: 'Image and PDF Input',
        text: 'You can also upload an image of a sketch, a photo of an existing part, or a PDF drawing. The AI vision models will analyze the visual input and generate geometry accordingly.',
      },
      {
        heading: 'Chat Refinement',
        text: 'After initial generation, use the chat panel to refine your model. Say things like "make it 10mm wider," "add fillets to all edges," or "change the bolt holes to M8." The AI will update the OpenSCAD code incrementally.',
      },
    ],
  },
  {
    id: 'drawing-to-model',
    icon: Upload,
    title: 'Drawing to Model',
    content: [
      {
        heading: 'Supported Drawing Formats',
        text: 'Upload engineering drawings in PNG, JPG, PDF, or SVG format. The system works best with clear, well-annotated multi-view orthographic projections (front, top, side views).',
      },
      {
        heading: 'The 7-Step Pipeline',
        text: 'The drawing pipeline automatically: (1) detects individual views, (2) classifies view orientations, (3) extracts dimension annotations, (4) identifies geometric features, (5) builds 2D sketches, (6) constructs a feature tree, and (7) generates parametric OpenSCAD code.',
      },
      {
        heading: 'Reference Comparison',
        text: 'After generation, the system overlays the generated model views against your original drawing for visual comparison, helping you verify accuracy before export.',
      },
    ],
  },
  {
    id: 'code-editor',
    icon: Code2,
    title: 'Code Editor',
    content: [
      {
        heading: 'OpenSCAD Code',
        text: 'Every generated model comes with full parametric OpenSCAD source code. You can view and edit this code directly in the built-in editor with syntax highlighting.',
      },
      {
        heading: 'Parameter Sliders',
        text: 'Detected parameters (dimensions, angles, counts) are automatically surfaced as adjustable sliders. Change a dimension and see the 3D model update in real time.',
      },
      {
        heading: 'Manual Editing',
        text: 'For advanced users, the code editor supports full manual editing. Make changes to the OpenSCAD code and recompile to see the result instantly via the in-browser WebAssembly engine.',
      },
    ],
  },
  {
    id: '3d-viewer',
    icon: Box,
    title: '3D Viewer',
    content: [
      {
        heading: 'Navigation',
        text: 'Rotate the model by clicking and dragging. Zoom with the scroll wheel. Pan by right-clicking and dragging. Use the toolbar for preset views (front, top, side, isometric).',
      },
      {
        heading: 'Measurement Tool',
        text: 'Use the built-in measurement tool to verify dimensions directly on the 3D model. Click two points to measure the distance between them.',
      },
      {
        heading: 'Cross-Section View',
        text: 'Enable the cross-section plane to slice through the model and inspect internal geometry. Adjust the plane position and orientation with the controls.',
      },
    ],
  },
  {
    id: 'drawing-generation',
    icon: Ruler,
    title: 'Drawing Generation (Draft mode)',
    content: [
      {
        heading: 'Switching to Draft Mode',
        text: 'Toggle between Forge (text/drawing → 3D) and Draft (3D → 2D drawings) using the mode toggle in the navigation bar, or press Cmd/Ctrl+Shift+M from anywhere in the app.',
      },
      {
        heading: 'Accepted Inputs',
        text: 'Upload a STEP (.step, .stp) or STL (.stl) file up to 50 MB, or select any past generation directly from your session history. The engine processes the geometry directly — no AI inference is involved.',
      },
      {
        heading: 'What Gets Generated',
        text: 'The engine uses OpenCASCADE HLR (Hidden Line Removal) to produce four standard engineering views: front, top, right, and isometric. Hidden lines are rendered as dashed. Dimensions are extracted automatically from the geometry, including diameter callouts (Ø) for circular features, and a title block is populated with the part name, date, and sheet size.',
      },
      {
        heading: 'Exports',
        text: 'Download as SVG (vector, suitable for further editing in Inkscape or Illustrator) or DXF (CAD-native, compatible with AutoCAD and FreeCAD). To export as PDF, use your browser\'s File → Print → Save as PDF — SVG view renders at full vector fidelity.',
      },
      {
        heading: 'Accuracy & Determinism',
        text: 'Drawing generation is fully deterministic: the same input model always produces the same views and the same dimension values. Dimensions are derived directly from geometry, not from AI estimation, so they are exact.',
      },
      {
        heading: 'Rate Limits & Credits',
        text: 'Drawing generation does not consume credits and is free on all plans. The endpoint is rate-limited to 10 requests per minute per account.',
      },
      {
        heading: 'API Access',
        text: 'Send a multipart POST to /api/drawings/generate. Form fields: file (the STEP or STL binary), views (comma-separated list, e.g. "front,top,right,isometric"), sheet (e.g. "A4" or "A3"), format ("svg" or "dxf"), include_hidden ("true" or "false"), include_dimensions ("true" or "false"), part_name (string).',
      },
    ],
  },
  {
    id: 'export',
    icon: Download,
    title: 'Exporting',
    content: [
      {
        heading: 'STL Export',
        text: 'Export as STL for 3D printing. The file is generated directly from the compiled OpenSCAD geometry, ensuring watertight meshes suitable for slicing software.',
      },
      {
        heading: 'STEP Export',
        text: 'Export as STEP for CNC machining and professional CAD software (SolidWorks, Fusion 360, FreeCAD). STEP files preserve geometric precision and are the industry standard for manufacturing.',
      },
      {
        heading: 'SCAD Export',
        text: 'Download the raw OpenSCAD source file (.scad) for further editing in your local OpenSCAD installation or for integration into larger parametric assemblies.',
      },
    ],
  },
];

export default function DocsPage() {
  const navigate = useNavigate();

  return (
    <StaticPageLayout
      title="Documentation"
      subtitle="Everything you need to know to get the most out of ForgeCadNeo."
    >
      {/* Quick nav */}
      <div className="flex flex-wrap gap-2 mt-8 mb-10">
        {sections.map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            onClick={(e) => {
              e.preventDefault();
              document.getElementById(s.id)?.scrollIntoView({ behavior: 'smooth' });
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--accent)] bg-[var(--bg-elevated)] hover:bg-[var(--accent-subtle)] border border-[var(--border-subtle)] hover:border-[var(--accent)]/20 rounded-lg transition-all"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            <s.icon className="w-3 h-3" />
            {s.title}
          </a>
        ))}
      </div>

      {/* Sections */}
      <div className="space-y-12">
        {sections.map((section) => {
          const ref = useRef(null);
          const isInView = useInView(ref, { once: true, margin: '-60px' });
          return (
            <motion.section
              ref={ref}
              key={section.id}
              id={section.id}
              initial={{ opacity: 0, y: 20 }}
              animate={isInView ? { opacity: 1, y: 0 } : {}}
              transition={{ duration: 0.5 }}
              className="scroll-mt-24"
            >
              <div className="flex items-center gap-3 mb-6">
                <div className="w-10 h-10 rounded-lg bg-[var(--accent-subtle)] flex items-center justify-center">
                  <section.icon className="w-4.5 h-4.5 text-[var(--accent)]" />
                </div>
                <h2
                  className="text-xl font-semibold text-[var(--text-primary)]"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  {section.title}
                </h2>
              </div>

              <div className="space-y-5 pl-[52px]">
                {section.content.map((item, j) => (
                  <div key={j}>
                    <h3
                      className="text-base font-semibold text-[var(--text-primary)] mb-2"
                      style={{ fontFamily: 'var(--font-heading)' }}
                    >
                      {item.heading}
                    </h3>
                    <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                      {item.text}
                    </p>
                  </div>
                ))}
              </div>
            </motion.section>
          );
        })}
      </div>

      {/* CTA */}
      <div className="mt-16 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-8 text-center">
        <h3
          className="text-lg font-semibold text-[var(--text-primary)] mb-2"
          style={{ fontFamily: 'var(--font-heading)' }}
        >
          Ready to start building?
        </h3>
        <p className="text-sm text-[var(--text-muted)] mb-5">
          Create a free account and generate your first 3D model in under a minute.
        </p>
        <button
          onClick={() => navigate('/signup')}
          className="inline-flex items-center gap-2 px-6 py-3 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all shadow-lg shadow-[var(--accent-glow)]/50"
          style={{ fontFamily: 'var(--font-heading)' }}
        >
          Get Started Free
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </StaticPageLayout>
  );
}
