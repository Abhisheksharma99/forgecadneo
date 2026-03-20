import { useNavigate } from 'react-router-dom';
import { motion, useInView } from 'framer-motion';
import { useRef } from 'react';
import { MapPin, Briefcase, ArrowRight, Heart, Zap, Globe, Lightbulb } from 'lucide-react';
import StaticPageLayout from './StaticPageLayout';

const perks = [
  { icon: Globe, title: 'Remote-First', description: 'Work from anywhere. We are a distributed team across multiple time zones.' },
  { icon: Zap, title: 'Cutting-Edge Tech', description: 'Work with frontier AI models, WebAssembly, and 3D rendering on real engineering problems.' },
  { icon: Heart, title: 'Impact', description: 'Your work directly helps engineers and manufacturers ship faster, worldwide.' },
  { icon: Lightbulb, title: 'Ownership', description: 'Small team, big autonomy. You own your projects from ideation to production.' },
];

const openings = [
  {
    title: 'Senior Full-Stack Engineer',
    department: 'Engineering',
    location: 'Remote',
    type: 'Full-time',
    description:
      'Build and scale our React/TypeScript frontend and Python/FastAPI backend. You will work on AI pipelines, WebAssembly integration, and real-time 3D rendering.',
  },
  {
    title: 'AI/ML Engineer',
    department: 'AI',
    location: 'Remote',
    type: 'Full-time',
    description:
      'Improve our multi-model AI pipeline for CAD generation. Fine-tune prompts, build evaluation frameworks, and push the boundaries of AI-generated parametric code.',
  },
  {
    title: 'DevOps / Infrastructure Engineer',
    department: 'Infrastructure',
    location: 'Remote',
    type: 'Full-time',
    description:
      'Manage our cloud infrastructure, CI/CD pipelines, and OpenSCAD compilation cluster. Optimize for reliability, cost, and performance at scale.',
  },
  {
    title: 'Product Designer',
    department: 'Design',
    location: 'Remote',
    type: 'Full-time',
    description:
      'Design intuitive interfaces for complex engineering workflows. You will own the UX from prompt input to 3D export, making CAD accessible to non-experts.',
  },
];

export default function CareersPage() {
  const navigate = useNavigate();

  return (
    <StaticPageLayout
      title="Careers"
      subtitle="Join us in building the future of AI-powered engineering. We are looking for people who ship."
      seoDescription="Join ForgeCadNeo - careers in AI, engineering, and 3D CAD technology. Remote-first team building the future of AI-powered manufacturing."
      seoKeywords="ForgeCadNeo careers, AI jobs, CAD engineering jobs, remote engineering"
    >
      {/* Perks */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-10 mb-14">
        {perks.map((perk, i) => {
          const ref = useRef(null);
          const isInView = useInView(ref, { once: true, margin: '-30px' });
          return (
            <motion.div
              ref={ref}
              key={perk.title}
              initial={{ opacity: 0, y: 16 }}
              animate={isInView ? { opacity: 1, y: 0 } : {}}
              transition={{ delay: i * 0.06, duration: 0.4 }}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 p-5 text-center"
            >
              <div className="w-10 h-10 rounded-lg bg-[var(--accent-subtle)] flex items-center justify-center mx-auto mb-3">
                <perk.icon className="w-4.5 h-4.5 text-[var(--accent)]" />
              </div>
              <h3
                className="text-sm font-semibold text-[var(--text-primary)] mb-1"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                {perk.title}
              </h3>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">{perk.description}</p>
            </motion.div>
          );
        })}
      </div>

      {/* Open positions */}
      <h2
        className="text-xl font-semibold text-[var(--text-primary)] mb-5"
        style={{ fontFamily: 'var(--font-heading)' }}
      >
        Open Positions
      </h2>
      <div className="space-y-4 mb-12">
        {openings.map((job, i) => {
          const ref = useRef(null);
          const isInView = useInView(ref, { once: true, margin: '-30px' });
          return (
            <motion.div
              ref={ref}
              key={job.title}
              initial={{ opacity: 0, y: 16 }}
              animate={isInView ? { opacity: 1, y: 0 } : {}}
              transition={{ delay: i * 0.06, duration: 0.4 }}
              onClick={() => navigate('/contact')}
              className="group cursor-pointer rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 p-6 hover:border-[var(--border-default)] hover:bg-[var(--bg-elevated)]/40 transition-all"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <h3
                    className="text-base font-semibold text-[var(--text-primary)] mb-1 group-hover:text-[var(--accent)] transition-colors"
                    style={{ fontFamily: 'var(--font-heading)' }}
                  >
                    {job.title}
                  </h3>
                  <div className="flex items-center gap-3 mb-3 flex-wrap">
                    <span className="flex items-center gap-1 text-xs text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                      <Briefcase className="w-3 h-3" />
                      {job.department}
                    </span>
                    <span className="flex items-center gap-1 text-xs text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                      <MapPin className="w-3 h-3" />
                      {job.location}
                    </span>
                    <span
                      className="text-[10px] font-bold uppercase text-[var(--accent)] px-2 py-0.5 rounded bg-[var(--accent-subtle)]"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      {job.type}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                    {job.description}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-[var(--text-subtle)] mt-1 flex-shrink-0 group-hover:text-[var(--accent)] group-hover:translate-x-0.5 transition-all" />
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* CTA */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-8 text-center">
        <h3
          className="text-lg font-semibold text-[var(--text-primary)] mb-2"
          style={{ fontFamily: 'var(--font-heading)' }}
        >
          Do not see the right role?
        </h3>
        <p className="text-sm text-[var(--text-muted)] mb-5 max-w-md mx-auto">
          We are always looking for exceptional people. Send us your resume and tell us how you
          would contribute.
        </p>
        <button
          onClick={() => navigate('/contact')}
          className="inline-flex items-center gap-2 px-6 py-3 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all shadow-lg shadow-[var(--accent-glow)]/50"
          style={{ fontFamily: 'var(--font-heading)' }}
        >
          Get in Touch
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </StaticPageLayout>
  );
}
