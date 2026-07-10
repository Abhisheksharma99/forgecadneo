import { motion, useInView } from 'framer-motion';
import { useRef } from 'react';
import { Target, Cpu, Lightbulb, Wrench, Globe } from 'lucide-react';
import StaticPageLayout from './StaticPageLayout';

const values = [
  {
    icon: Target,
    title: 'Engineering-First',
    description:
      'We build for engineers who actually manufacture parts. Every feature is validated against real-world CAD workflows, not demo scenarios.',
  },
  {
    icon: Lightbulb,
    title: 'AI with Purpose',
    description:
      'We use frontier AI models not as gimmicks, but as precision tools. Six models compete on every generation to ensure the best possible output.',
  },
  {
    icon: Wrench,
    title: 'Manufacturing-Ready',
    description:
      'Our output is parametric OpenSCAD code — not meshes, not point clouds. Real, editable, exportable geometry that goes straight to the shop floor.',
  },
  {
    icon: Globe,
    title: 'Accessible CAD',
    description:
      'CAD expertise should not be a barrier to turning ideas into parts. We are democratizing 3D model creation for anyone who can describe what they need.',
  },
];

export default function AboutPage() {
  return (
    <StaticPageLayout
      title="About ForgeCadNeo"
      subtitle="We are building the future of AI-assisted CAD — turning text and drawings into 3D models, and turning 3D models into dimensioned engineering drawings."
    >
      {/* Mission */}
      <div className="mt-12 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-8 mb-12">
        <h2
          className="text-xl font-semibold text-[var(--text-primary)] mb-4"
          style={{ fontFamily: 'var(--font-heading)' }}
        >
          Our Mission
        </h2>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed mb-4">
          Traditional CAD software requires years of training and hours of manual work to turn an
          engineering drawing into a 3D model — and a separate, equally manual process to produce
          a dimensioned drawing from a model. ForgeCadNeo eliminates both bottlenecks.
        </p>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed mb-4">
          In Forge mode, our platform uses frontier AI models — including GPT-4o, Claude, and
          Gemini — running in parallel to analyze engineering drawings and text prompts, extract
          dimensions, and generate parametric OpenSCAD code. The result is compiled to 3D geometry
          directly in your browser using WebAssembly, with no installation required.
        </p>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed mb-4">
          In Draft mode, upload any STEP or STL file and the platform instantly produces a
          four-view dimensioned engineering drawing — front, top, right, and isometric — using a
          deterministic OpenCASCADE HLR pipeline. No AI inference, no credits: exact dimensions
          from exact geometry, exported as SVG or DXF.
        </p>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          Whether you are a mechanical engineer prototyping a new bracket, a product designer
          iterating on enclosure geometry, or a manufacturer who needs a shop-floor drawing in
          seconds — ForgeCadNeo handles both directions of the CAD workflow.
        </p>
      </div>

      {/* Values */}
      <h2
        className="text-xl font-semibold text-[var(--text-primary)] mb-6"
        style={{ fontFamily: 'var(--font-heading)' }}
      >
        What We Believe
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-12">
        {values.map((v, i) => {
          const ref = useRef(null);
          const isInView = useInView(ref, { once: true, margin: '-40px' });
          return (
            <motion.div
              ref={ref}
              key={v.title}
              initial={{ opacity: 0, y: 16 }}
              animate={isInView ? { opacity: 1, y: 0 } : {}}
              transition={{ delay: i * 0.08, duration: 0.4 }}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 p-6"
            >
              <div className="w-10 h-10 rounded-lg bg-[var(--accent-subtle)] flex items-center justify-center mb-4">
                <v.icon className="w-4.5 h-4.5 text-[var(--accent)]" />
              </div>
              <h3
                className="text-base font-semibold text-[var(--text-primary)] mb-2"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                {v.title}
              </h3>
              <p className="text-sm text-[var(--text-muted)] leading-relaxed">{v.description}</p>
            </motion.div>
          );
        })}
      </div>

      {/* Tech */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-8">
        <div className="flex items-center gap-3 mb-4">
          <Cpu className="w-5 h-5 text-[var(--accent)]" />
          <h2
            className="text-xl font-semibold text-[var(--text-primary)]"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            Technology
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm text-[var(--text-secondary)]">
          <div>
            <h4 className="font-semibold text-[var(--text-primary)] mb-2" style={{ fontFamily: 'var(--font-heading)' }}>
              AI Pipeline
            </h4>
            <ul className="space-y-1.5 text-[var(--text-muted)]">
              <li>GPT-4o with vision capabilities</li>
              <li>Claude 3.5 Sonnet for code generation</li>
              <li>Gemini Pro for multimodal analysis</li>
              <li>Multi-model consensus ranking</li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold text-[var(--text-primary)] mb-2" style={{ fontFamily: 'var(--font-heading)' }}>
              Platform
            </h4>
            <ul className="space-y-1.5 text-[var(--text-muted)]">
              <li>OpenSCAD compiled to WebAssembly</li>
              <li>Three.js for real-time 3D rendering</li>
              <li>STEP, STL, and SCAD export</li>
              <li>Multi-tenant organization support</li>
            </ul>
          </div>
        </div>
      </div>
    </StaticPageLayout>
  );
}
