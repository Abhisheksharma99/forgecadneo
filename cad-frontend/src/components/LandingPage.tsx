/**
 * Landing Page — Obsidian Forge aesthetic
 * Neo-industrial precision with warm amber accents.
 */
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, useScroll, useTransform } from 'framer-motion';
import {
  Zap,
  Brain,
  Ruler,
  Scan,
  Box,
  Download,
  ArrowRight,
  Shield,
  Cpu,
  Award,
  Play,
  Wand2,
} from 'lucide-react';
import { Logo } from './Logo';

// Animated Counter
const AnimatedCounter: React.FC<{ end: number; suffix?: string; duration?: number }> = ({
  end,
  suffix = '',
  duration = 2,
}) => {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let startTime: number;
    let animationFrame: number;

    const animate = (timestamp: number) => {
      if (!startTime) startTime = timestamp;
      const progress = (timestamp - startTime) / (duration * 1000);

      if (progress < 1) {
        setCount(Math.floor(end * progress));
        animationFrame = requestAnimationFrame(animate);
      } else {
        setCount(end);
      }
    };

    animationFrame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animationFrame);
  }, [end, duration]);

  return (
    <span>
      {count}
      {suffix}
    </span>
  );
};

// Ambient orbs — warm, atmospheric
const AmbientOrbs: React.FC = () => (
  <div className="absolute inset-0 overflow-hidden pointer-events-none">
    <motion.div
      className="absolute -top-32 right-[10%] w-[500px] h-[500px] rounded-full"
      style={{
        background: 'radial-gradient(circle, rgba(232,162,62,0.08) 0%, transparent 70%)',
      }}
      animate={{
        scale: [1, 1.2, 1],
        opacity: [0.6, 1, 0.6],
      }}
      transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
    />
    <motion.div
      className="absolute top-[60%] -left-32 w-[400px] h-[400px] rounded-full"
      style={{
        background: 'radial-gradient(circle, rgba(129,140,248,0.06) 0%, transparent 70%)',
      }}
      animate={{
        scale: [1.1, 1, 1.1],
        opacity: [0.4, 0.8, 0.4],
      }}
      transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
    />
    <motion.div
      className="absolute top-[30%] left-[50%] w-[350px] h-[350px] rounded-full"
      style={{
        background: 'radial-gradient(circle, rgba(232,162,62,0.04) 0%, transparent 70%)',
      }}
      animate={{
        scale: [1, 1.3, 1],
        x: [-20, 20, -20],
      }}
      transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
    />
  </div>
);

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const [isVisible, setIsVisible] = useState(false);
  const { scrollYProgress } = useScroll();
  const heroOpacity = useTransform(scrollYProgress, [0, 0.15], [1, 0]);
  const heroScale = useTransform(scrollYProgress, [0, 0.15], [1, 0.97]);

  useEffect(() => {
    setIsVisible(true);
  }, []);

  const features = [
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
  ];

  const steps = [
    { icon: Scan, label: 'Upload', detail: 'Drawing or text prompt', num: '01' },
    { icon: Brain, label: 'Analyze', detail: 'AI generates OpenSCAD', num: '02' },
    { icon: Box, label: 'Preview', detail: '3D model in browser', num: '03' },
    { icon: Download, label: 'Export', detail: 'STL, STEP, SCAD', num: '04' },
  ];

  const comparisons = [
    { metric: 'Time to First Model', old: '2–4 hours', neo: '< 30 seconds' },
    { metric: 'CAD Expertise Required', old: 'Expert level', neo: 'None' },
    { metric: 'Iteration Speed', old: 'Manual rebuild', neo: 'Chat refinement' },
    { metric: 'Parametric Output', old: 'Static geometry', neo: 'Adjustable code' },
  ];

  const fadeUp = {
    initial: { opacity: 0, y: 24 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, margin: '-60px' },
  };

  return (
    <div className="min-h-screen bg-[var(--bg-root)] text-[var(--text-primary)] overflow-hidden grain-overlay">
      {/* Dot grid background */}
      <div className="fixed inset-0 dot-grid pointer-events-none" />

      <AmbientOrbs />

      {/* ═══ NAV ═══ */}
      <nav className="fixed top-0 left-0 right-0 z-50 glass">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-muted)] flex items-center justify-center">
              <Logo size={16} className="text-[var(--accent)]" />
            </div>
            <span className="text-[15px] font-semibold tracking-tight" style={{ fontFamily: 'var(--font-heading)' }}>
              ForgeCadNeo
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate('/login')}
              className="px-4 py-2 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors rounded-lg hover:bg-white/[0.03]"
            >
              Sign In
            </button>
            <button
              onClick={() => navigate('/signup')}
              className="px-4 py-2 text-sm font-medium text-[var(--bg-root)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-lg transition-all duration-200 hover:shadow-lg hover:shadow-[var(--accent-glow)]"
            >
              Get Started
            </button>
          </div>
        </div>
      </nav>

      {/* ═══ HERO ═══ */}
      <motion.section className="relative pt-32 pb-20" style={{ opacity: heroOpacity, scale: heroScale }}>
        <div className="relative max-w-7xl mx-auto px-6">
          <motion.div
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            className="text-center"
          >
            {/* Badge */}
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.2 }}
              className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] mb-10"
            >
              <div className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--success)] opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[var(--success)]" />
              </div>
              <span className="text-xs font-medium text-[var(--text-secondary)]" style={{ fontFamily: 'var(--font-mono)' }}>
                Powered by 6 frontier AI models
              </span>
            </motion.div>

            {/* Headline */}
            <h1
              className="text-3xl sm:text-5xl md:text-6xl lg:text-[80px] font-bold leading-[1.05] tracking-[-0.03em] mb-8"
              style={{ fontFamily: 'var(--font-heading)' }}
            >
              <motion.span
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3, duration: 0.7 }}
              >
                Engineering drawings
              </motion.span>
              <br />
              <motion.span
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.45, duration: 0.7 }}
                className="text-gradient-amber"
              >
                to 3D models
              </motion.span>{' '}
              <motion.span
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.55, duration: 0.7 }}
                className="text-[var(--text-muted)]"
              >
                in seconds
              </motion.span>
            </h1>

            {/* Subtitle */}
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.65 }}
              className="text-lg sm:text-xl text-[var(--text-secondary)] leading-relaxed max-w-2xl mx-auto mb-12"
            >
              Upload a technical drawing or describe your part. AI generates parametric
              OpenSCAD code, compiled to 3D in your browser.{' '}
              <span className="text-[var(--text-primary)] font-medium">
                Refine with chat. Export to STEP or STL.
              </span>
            </motion.p>

            {/* CTA */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.8 }}
              className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-20"
            >
              <motion.button
                whileHover={{ scale: 1.03, y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => navigate('/signup')}
                className="group flex items-center gap-2.5 px-8 py-4 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-[15px] font-semibold rounded-xl transition-all shadow-lg shadow-[var(--accent-glow)] hover:shadow-xl hover:shadow-[var(--accent-glow)]"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                Start Building Free
                <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </motion.button>
              <motion.button
                whileHover={{ scale: 1.03, y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' })}
                className="group flex items-center gap-2.5 px-8 py-4 text-[15px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-default)] hover:border-[var(--border-strong)] rounded-xl transition-all hover:bg-white/[0.02]"
              >
                <Play className="w-4 h-4" />
                See How It Works
              </motion.button>
            </motion.div>

            {/* Stats row */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 1.0 }}
              className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-3xl mx-auto"
            >
              {[
                { label: 'Time Saved', value: 90, suffix: '%' },
                { label: 'Accuracy', value: 95, suffix: '%' },
                { label: 'Generation', value: 30, suffix: 's' },
                { label: 'Satisfaction', value: 98, suffix: '%' },
              ].map((stat, i) => (
                <motion.div
                  key={stat.label}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 1.1 + i * 0.08 }}
                  className="relative rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 backdrop-blur-sm p-5 group hover:border-[var(--border-default)] transition-all"
                >
                  <div
                    className="text-3xl font-bold text-gradient-amber mb-1"
                    style={{ fontFamily: 'var(--font-heading)' }}
                  >
                    {isVisible && <AnimatedCounter end={stat.value} suffix={stat.suffix} />}
                  </div>
                  <div className="text-xs text-[var(--text-muted)] font-medium uppercase tracking-wider">
                    {stat.label}
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </motion.div>

          {/* Workflow pipeline strip */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1.3, duration: 0.5 }}
            className="mt-20 flex flex-col md:flex-row items-center md:justify-center gap-3"
          >
            {steps.map((step, i) => (
              <div key={step.label} className="flex flex-col md:flex-row items-center gap-3 w-full md:w-auto">
                <motion.div
                  whileHover={{ y: -3, borderColor: 'var(--accent-muted)' }}
                  className="flex items-center gap-4 px-5 py-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 backdrop-blur-sm w-full md:w-auto min-w-[180px] transition-all hover:bg-[var(--bg-elevated)]/60"
                >
                  <div className="w-10 h-10 rounded-lg bg-[var(--accent-subtle)] flex items-center justify-center">
                    <step.icon className="w-4.5 h-4.5 text-[var(--accent)]" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
                      {step.label}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                      {step.detail}
                    </p>
                  </div>
                </motion.div>
                {i < steps.length - 1 && (
                  <div className="hidden md:block w-8 h-px bg-gradient-to-r from-[var(--border-default)] to-transparent flex-shrink-0" />
                )}
              </div>
            ))}
          </motion.div>
        </div>
      </motion.section>

      {/* ═══ FEATURES ═══ */}
      <section className="relative py-16 md:py-32">
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[var(--accent-subtle)]/30 to-transparent pointer-events-none" />
        <div className="max-w-7xl mx-auto px-6 relative">
          <motion.div {...fadeUp} transition={{ duration: 0.6 }} className="text-center mb-16">
            <motion.span
              className="inline-block text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)] mb-4"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              Capabilities
            </motion.span>
            <h2 className="text-4xl sm:text-5xl font-bold tracking-tight mb-4" style={{ fontFamily: 'var(--font-heading)' }}>
              Built for engineers
            </h2>
            <p className="text-base text-[var(--text-secondary)] max-w-lg mx-auto">
              No CAD expertise required. Frontier AI models handle the complex geometry extraction.
            </p>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {features.map((feature, i) => (
              <motion.div
                key={feature.title}
                {...fadeUp}
                transition={{ delay: i * 0.12, duration: 0.5 }}
                whileHover={{ y: -6, transition: { duration: 0.25 } }}
                className="group relative rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 backdrop-blur-sm p-8 hover:border-[var(--accent)]/20 transition-all duration-300"
              >
                {/* Ambient glow on hover */}
                <div className="absolute inset-0 rounded-2xl bg-gradient-to-br from-[var(--accent)]/[0.03] to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />

                <div className="relative">
                  <div className="w-12 h-12 rounded-xl bg-[var(--accent-muted)] flex items-center justify-center mb-6 group-hover:bg-[var(--accent-subtle)] transition-colors">
                    <feature.icon className="w-5.5 h-5.5 text-[var(--accent)]" />
                  </div>
                  <h3 className="text-xl font-semibold text-[var(--text-primary)] mb-3" style={{ fontFamily: 'var(--font-heading)' }}>
                    {feature.title}
                  </h3>
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed mb-6">
                    {feature.description}
                  </p>
                  <div className="flex items-center gap-3 pt-5 border-t border-[var(--border-subtle)]">
                    <span
                      className="text-sm font-bold text-[var(--accent)]"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      {feature.tag}
                    </span>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══ TWO PATHS TO 3D ═══ */}
      <section className="relative py-16 md:py-32">
        <div className="max-w-7xl mx-auto px-6">
          <motion.div {...fadeUp} transition={{ duration: 0.6 }} className="text-center mb-16">
            <span
              className="inline-block text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)] mb-4"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              Two Paths
            </span>
            <h2 className="text-4xl sm:text-5xl font-bold tracking-tight mb-4" style={{ fontFamily: 'var(--font-heading)' }}>
              Two paths to 3D
            </h2>
            <p className="text-base text-[var(--text-secondary)] max-w-lg mx-auto">
              Choose the workflow that fits your input — both produce parametric, export-ready models.
            </p>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 max-w-5xl mx-auto">
            {/* Card 1 — Prompt to Part */}
            <motion.div
              {...fadeUp}
              transition={{ delay: 0.1, duration: 0.5 }}
              whileHover={{ y: -6, transition: { duration: 0.25 } }}
              className="group relative rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 backdrop-blur-sm p-8 hover:border-[var(--accent)]/20 transition-all duration-300"
            >
              <div className="absolute inset-0 rounded-2xl bg-gradient-to-br from-[var(--accent)]/[0.03] to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
              <div className="relative">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-12 h-12 rounded-xl bg-[var(--accent-muted)] flex items-center justify-center group-hover:bg-[var(--accent-subtle)] transition-colors">
                    <Wand2 className="w-5.5 h-5.5 text-[var(--accent)]" />
                  </div>
                  <span className="text-xs font-bold text-[var(--accent)] px-2.5 py-1 rounded-full bg-[var(--accent-subtle)]" style={{ fontFamily: 'var(--font-mono)' }}>
                    ~30s
                  </span>
                </div>
                <h3 className="text-xl font-semibold text-[var(--text-primary)] mb-3" style={{ fontFamily: 'var(--font-heading)' }}>
                  Prompt to Part
                </h3>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed mb-6">
                  Describe your part in text, upload an image, or drop a PDF. AI generates OpenSCAD code, then refine through chat.
                </p>
                <ul className="space-y-2 text-sm text-[var(--text-muted)]">
                  {['Text / image / PDF input', 'Chat refinement', 'Parameter sliders', 'STEP / STL / SCAD export'].map((item) => (
                    <li key={item} className="flex items-center gap-2">
                      <div className="w-1 h-1 rounded-full bg-[var(--accent)]" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </motion.div>

            {/* Card 2 — Drawing to Model */}
            <motion.div
              {...fadeUp}
              transition={{ delay: 0.2, duration: 0.5 }}
              whileHover={{ y: -6, transition: { duration: 0.25 } }}
              className="group relative rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 backdrop-blur-sm p-8 hover:border-[var(--accent)]/20 transition-all duration-300"
            >
              <div className="absolute inset-0 rounded-2xl bg-gradient-to-br from-[var(--accent)]/[0.03] to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
              <div className="relative">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-12 h-12 rounded-xl bg-[var(--accent-muted)] flex items-center justify-center group-hover:bg-[var(--accent-subtle)] transition-colors">
                    <Ruler className="w-5.5 h-5.5 text-[var(--accent)]" />
                  </div>
                  <span className="text-xs font-bold text-[var(--accent)] px-2.5 py-1 rounded-full bg-[var(--accent-subtle)]" style={{ fontFamily: 'var(--font-mono)' }}>
                    7 Steps
                  </span>
                </div>
                <h3 className="text-xl font-semibold text-[var(--text-primary)] mb-3" style={{ fontFamily: 'var(--font-heading)' }}>
                  Drawing to Model
                </h3>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed mb-6">
                  Upload a multi-view engineering drawing. AI identifies views, extracts dimensions, builds sketches, and constructs a feature tree.
                </p>
                <ul className="space-y-2 text-sm text-[var(--text-muted)]">
                  {['Multi-view detection', 'Dimension extraction', 'Feature tree', 'Reference comparison'].map((item) => (
                    <li key={item} className="flex items-center gap-2">
                      <div className="w-1 h-1 rounded-full bg-[var(--accent)]" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </motion.div>
          </div>

          {/* Differentiator line */}
          <motion.p
            {...fadeUp}
            transition={{ delay: 0.3, duration: 0.5 }}
            className="text-center text-sm text-[var(--text-muted)] mt-10 max-w-2xl mx-auto italic"
          >
            Built by engineers, not prompt-chained. Domain-specific AI pipelines — not generic chatbot wrappers.
          </motion.p>
        </div>
      </section>

      {/* ═══ HOW IT WORKS ═══ */}
      <section id="how-it-works" className="relative py-16 md:py-32">
        <div className="max-w-7xl mx-auto px-6">
          <motion.div {...fadeUp} transition={{ duration: 0.6 }} className="text-center mb-16">
            <span
              className="inline-block text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)] mb-4"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              Process
            </span>
            <h2 className="text-4xl sm:text-5xl font-bold tracking-tight mb-4" style={{ fontFamily: 'var(--font-heading)' }}>
              Four steps to a 3D model
            </h2>
            <p className="text-base text-[var(--text-secondary)]">From drawing to manufactured part in seconds.</p>
          </motion.div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {[
              {
                num: '01',
                icon: Scan,
                title: 'Upload',
                description: 'Drop in an engineering drawing or describe your part in natural language.',
              },
              {
                num: '02',
                icon: Brain,
                title: 'AI Generation',
                description: 'Frontier models analyze input and generate parametric OpenSCAD code.',
              },
              {
                num: '03',
                icon: Box,
                title: '3D Preview',
                description: 'Compiled in-browser via WebAssembly. Adjust parameters with sliders in real time.',
              },
              {
                num: '04',
                icon: Download,
                title: 'Export',
                description: 'Download STL for printing, STEP for CNC machining, or SCAD for further editing.',
              },
            ].map((step, i) => (
              <motion.div
                key={step.num}
                {...fadeUp}
                transition={{ delay: i * 0.12, duration: 0.5 }}
                whileHover={{ y: -4, transition: { duration: 0.2 } }}
                className="group relative"
              >
                <div className="mb-4 flex items-center gap-3">
                  <span
                    className="text-3xl font-bold text-[var(--accent)]/20 group-hover:text-[var(--accent)]/40 transition-colors"
                    style={{ fontFamily: 'var(--font-heading)' }}
                  >
                    {step.num}
                  </span>
                  <div className="flex-1 h-px bg-[var(--border-subtle)] group-hover:bg-[var(--accent)]/10 transition-colors" />
                </div>
                <div className="w-10 h-10 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center mb-4 group-hover:border-[var(--accent)]/20 group-hover:bg-[var(--accent-subtle)] transition-all">
                  <step.icon className="w-4.5 h-4.5 text-[var(--text-muted)] group-hover:text-[var(--accent)] transition-colors" />
                </div>
                <h3 className="text-base font-semibold text-[var(--text-primary)] mb-2" style={{ fontFamily: 'var(--font-heading)' }}>
                  {step.title}
                </h3>
                <p className="text-sm text-[var(--text-muted)] leading-relaxed">{step.description}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══ COMPARISON ═══ */}
      <section className="relative py-16 md:py-32">
        <div className="max-w-7xl mx-auto px-6">
          <motion.div {...fadeUp} transition={{ duration: 0.6 }} className="text-center mb-14">
            <span
              className="inline-block text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)] mb-4"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              Comparison
            </span>
            <h2 className="text-4xl sm:text-5xl font-bold tracking-tight mb-4" style={{ fontFamily: 'var(--font-heading)' }}>
              vs. Traditional CAD
            </h2>
            <p className="text-base text-[var(--text-secondary)]">What used to take hours now takes seconds.</p>
          </motion.div>

          {/* Desktop table */}
          <motion.div
            {...fadeUp}
            transition={{ delay: 0.1, duration: 0.5 }}
            className="hidden md:block rounded-2xl border border-[var(--border-subtle)] overflow-hidden max-w-4xl mx-auto bg-[var(--bg-surface)]/40 backdrop-blur-sm"
          >
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)]">
                  <th className="px-8 py-5 text-left text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                    Metric
                  </th>
                  <th className="px-8 py-5 text-left text-xs font-semibold uppercase tracking-wider text-[var(--text-subtle)]" style={{ fontFamily: 'var(--font-mono)' }}>
                    Traditional
                  </th>
                  <th className="px-8 py-5 text-left text-xs font-semibold uppercase tracking-wider text-[var(--accent)]" style={{ fontFamily: 'var(--font-mono)' }}>
                    ForgeCadNeo
                  </th>
                </tr>
              </thead>
              <tbody>
                {comparisons.map((row, i) => (
                  <motion.tr
                    key={row.metric}
                    initial={{ opacity: 0, x: -10 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: i * 0.08 }}
                    className="border-b border-[var(--border-subtle)] last:border-0 group hover:bg-white/[0.01] transition-colors"
                  >
                    <td className="px-8 py-5 text-[var(--text-secondary)] font-medium">{row.metric}</td>
                    <td className="px-8 py-5 text-[var(--text-subtle)] line-through decoration-[var(--text-subtle)]/30">{row.old}</td>
                    <td className="px-8 py-5 text-[var(--accent)] font-semibold">{row.neo}</td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </motion.div>

          {/* Mobile stacked cards */}
          <div className="block md:hidden space-y-3 max-w-md mx-auto">
            {comparisons.map((row, i) => (
              <motion.div
                key={row.metric}
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.08 }}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 backdrop-blur-sm p-4"
              >
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2" style={{ fontFamily: 'var(--font-mono)' }}>
                  {row.metric}
                </p>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-[var(--text-subtle)] line-through decoration-[var(--text-subtle)]/30">{row.old}</span>
                  <span className="text-sm text-[var(--accent)] font-semibold px-2.5 py-1 rounded-lg bg-[var(--accent-subtle)]">{row.neo}</span>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══ CTA ═══ */}
      <section className="relative py-16 md:py-32">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div
            className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[800px] h-[400px] rounded-full"
            style={{
              background: 'radial-gradient(ellipse, rgba(232,162,62,0.06) 0%, transparent 70%)',
            }}
          />
        </div>
        <div className="relative max-w-7xl mx-auto px-6 text-center">
          <motion.div {...fadeUp} transition={{ duration: 0.6 }}>
            <h2
              className="text-4xl sm:text-5xl font-bold tracking-tight mb-5"
              style={{ fontFamily: 'var(--font-heading)' }}
            >
              Ready to build?
            </h2>
            <p className="text-base text-[var(--text-secondary)] mb-12 max-w-md mx-auto">
              No installation needed. Describe your part and watch it materialize in seconds.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <motion.button
                whileHover={{ scale: 1.03, y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => navigate('/signup')}
                className="group flex items-center gap-2.5 px-8 py-4 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-[15px] font-semibold rounded-xl transition-all shadow-lg shadow-[var(--accent-glow)] hover:shadow-xl"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                Create Free Account
                <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </motion.button>
              <motion.button
                whileHover={{ scale: 1.03, y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => navigate('/login')}
                className="px-8 py-4 text-[15px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-default)] hover:border-[var(--border-strong)] rounded-xl transition-all hover:bg-white/[0.02]"
              >
                Sign In
              </motion.button>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ═══ FOOTER ═══ */}
      <footer className="border-t border-[var(--border-subtle)] py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row items-center md:justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Logo size={16} className="text-[var(--accent)]/40" />
            <span className="text-sm text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-heading)' }}>
              ForgeCadNeo
            </span>
          </div>
          <div className="flex items-center gap-6">
            {[
              { icon: Shield, label: 'GPT-4, Claude, Gemini' },
              { icon: Cpu, label: 'OpenSCAD + WASM' },
              { icon: Award, label: 'Production-Grade' },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-1.5 text-xs text-[var(--text-subtle)]">
                <item.icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </div>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
};
