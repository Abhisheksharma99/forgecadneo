/**
 * Landing Page — Obsidian Forge aesthetic
 * Neo-industrial precision with warm amber accents.
 * Enhanced with cinematic scroll choreography, social proof, and depth.
 */
import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, useScroll, useTransform, useInView, AnimatePresence } from 'framer-motion';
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
  ChevronDown,
  Quote,
  Star,
  Layers,
  GitBranch,
  Terminal,
  Code2,
  FileCode,
  Sparkles,
  Check,
} from 'lucide-react';
import { Logo } from './Logo';

/* ═══════════════════════════════════════
   UTILITY COMPONENTS
   ═══════════════════════════════════════ */

// Animated Counter with intersection observer trigger
const AnimatedCounter: React.FC<{
  end: number;
  suffix?: string;
  duration?: number;
  trigger?: boolean;
}> = ({ end, suffix = '', duration = 2, trigger = true }) => {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!trigger) return;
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
  }, [end, duration, trigger]);

  return (
    <span>
      {count}
      {suffix}
    </span>
  );
};

// Typewriter code effect for hero
const TypewriterCode: React.FC = () => {
  const lines = [
    { text: '// AI-generated OpenSCAD', color: 'text-[var(--text-subtle)]' },
    { text: 'module bracket(w=40, h=25, t=3) {', color: 'text-[var(--text-secondary)]' },
    { text: '  difference() {', color: 'text-[var(--text-secondary)]' },
    { text: '    cube([w, h, t]);', color: 'text-[var(--accent)]' },
    { text: '    translate([w/2, h/2, -1])', color: 'text-[var(--accent)]' },
    { text: '      cylinder(h=t+2, d=8, $fn=32);', color: 'text-[var(--accent)]' },
    { text: '  }', color: 'text-[var(--text-secondary)]' },
    { text: '}', color: 'text-[var(--text-secondary)]' },
    { text: 'bracket();', color: 'text-[var(--success)]' },
  ];

  const [visibleLines, setVisibleLines] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setVisibleLines((prev) => (prev < lines.length ? prev + 1 : prev));
    }, 300);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="font-mono text-[11px] sm:text-xs leading-relaxed">
      {lines.map((line, i) => (
        <motion.div
          key={i}
          initial={{ opacity: 0, x: -8 }}
          animate={i < visibleLines ? { opacity: 1, x: 0 } : {}}
          transition={{ duration: 0.3, ease: 'easeOut' }}
          className={`${line.color} ${i >= visibleLines ? 'opacity-0' : ''}`}
        >
          {line.text}
        </motion.div>
      ))}
      {visibleLines < lines.length && (
        <span className="inline-block w-[6px] h-[14px] bg-[var(--accent)] animate-blink ml-0.5" />
      )}
    </div>
  );
};

// Infinite marquee
const Marquee: React.FC<{ items: string[]; speed?: number }> = ({ items, speed = 30 }) => {
  const doubled = [...items, ...items];
  return (
    <div className="overflow-hidden whitespace-nowrap">
      <motion.div
        className="inline-flex gap-8 items-center"
        animate={{ x: ['0%', '-50%'] }}
        transition={{ duration: speed, repeat: Infinity, ease: 'linear' }}
      >
        {doubled.map((item, i) => (
          <span
            key={i}
            className="text-sm font-medium text-[var(--text-subtle)] flex items-center gap-2.5 px-3"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            <span className="w-1 h-1 rounded-full bg-[var(--accent)]/40" />
            {item}
          </span>
        ))}
      </motion.div>
    </div>
  );
};

// Section header component
const SectionHeader: React.FC<{
  tag: string;
  title: string;
  description?: string;
}> = ({ tag, title, description }) => {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: '-80px' });

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 24 }}
      animate={isInView ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.6 }}
      className="text-center mb-16"
    >
      <span
        className="inline-block text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)] mb-4"
        style={{ fontFamily: 'var(--font-mono)' }}
      >
        {tag}
      </span>
      <h2
        className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight mb-4"
        style={{ fontFamily: 'var(--font-heading)' }}
      >
        {title}
      </h2>
      {description && (
        <p className="text-base text-[var(--text-secondary)] max-w-lg mx-auto">
          {description}
        </p>
      )}
    </motion.div>
  );
};

// Ambient orbs
const AmbientOrbs: React.FC = () => (
  <div className="absolute inset-0 overflow-hidden pointer-events-none">
    <motion.div
      className="absolute -top-32 right-[10%] w-[500px] h-[500px] rounded-full"
      style={{
        background: 'radial-gradient(circle, rgba(232,162,62,0.08) 0%, transparent 70%)',
      }}
      animate={{ scale: [1, 1.2, 1], opacity: [0.6, 1, 0.6] }}
      transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
    />
    <motion.div
      className="absolute top-[60%] -left-32 w-[400px] h-[400px] rounded-full"
      style={{
        background: 'radial-gradient(circle, rgba(129,140,248,0.06) 0%, transparent 70%)',
      }}
      animate={{ scale: [1.1, 1, 1.1], opacity: [0.4, 0.8, 0.4] }}
      transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
    />
    <motion.div
      className="absolute top-[30%] left-[50%] w-[350px] h-[350px] rounded-full"
      style={{
        background: 'radial-gradient(circle, rgba(232,162,62,0.04) 0%, transparent 70%)',
      }}
      animate={{ scale: [1, 1.3, 1], x: [-20, 20, -20] }}
      transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
    />
  </div>
);

// FAQ Accordion Item
const FAQItem: React.FC<{
  question: string;
  answer: string;
  isOpen: boolean;
  onClick: () => void;
  index: number;
}> = ({ question, answer, isOpen, onClick, index }) => {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: '-40px' });

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 16 }}
      animate={isInView ? { opacity: 1, y: 0 } : {}}
      transition={{ delay: index * 0.08, duration: 0.4 }}
      className="border border-[var(--border-subtle)] rounded-xl overflow-hidden hover:border-[var(--border-default)] transition-colors"
    >
      <button
        onClick={onClick}
        className="w-full flex items-center justify-between p-5 text-left hover:bg-white/[0.01] transition-colors"
      >
        <span
          className="text-sm font-semibold text-[var(--text-primary)] pr-4"
          style={{ fontFamily: 'var(--font-heading)' }}
        >
          {question}
        </span>
        <motion.div animate={{ rotate: isOpen ? 180 : 0 }} transition={{ duration: 0.2 }}>
          <ChevronDown className="w-4 h-4 text-[var(--text-muted)] flex-shrink-0" />
        </motion.div>
      </button>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: 'easeInOut' }}
          >
            <div className="px-5 pb-5 text-sm text-[var(--text-secondary)] leading-relaxed">
              {answer}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

/* ═══════════════════════════════════════
   MAIN LANDING PAGE
   ═══════════════════════════════════════ */

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const [openFAQ, setOpenFAQ] = useState<number | null>(null);
  const [navScrolled, setNavScrolled] = useState(false);
  const { scrollYProgress } = useScroll();
  const heroOpacity = useTransform(scrollYProgress, [0, 0.12], [1, 0]);
  const heroScale = useTransform(scrollYProgress, [0, 0.12], [1, 0.97]);
  const heroY = useTransform(scrollYProgress, [0, 0.12], [0, 40]);

  const statsRef = useRef(null);
  const statsInView = useInView(statsRef, { once: true, margin: '-100px' });

  useEffect(() => {
    const handleScroll = () => setNavScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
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

  const comparisons = [
    { metric: 'Time to First Model', old: '2-4 hours', neo: '< 30 seconds' },
    { metric: 'CAD Expertise Required', old: 'Expert level', neo: 'None' },
    { metric: 'Iteration Speed', old: 'Manual rebuild', neo: 'Chat refinement' },
    { metric: 'Parametric Output', old: 'Static geometry', neo: 'Adjustable code' },
  ];

  const testimonials = [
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
  ];

  const techCapabilities = [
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
  ];

  const faqs = [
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
      <nav
        className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
          navScrolled ? 'glass shadow-lg shadow-black/20' : 'bg-transparent'
        }`}
      >
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-muted)] flex items-center justify-center">
              <Logo size={16} className="text-[var(--accent)]" />
            </div>
            <span
              className="text-[15px] font-semibold tracking-tight"
              style={{ fontFamily: 'var(--font-heading)' }}
            >
              ForgeCadNeo
            </span>
          </div>
          <div className="hidden md:flex items-center gap-8">
            {[
              { label: 'Features', href: '#features' },
              { label: 'How It Works', href: '#how-it-works' },
              { label: 'FAQ', href: '#faq' },
              { label: 'CAD Viewer', href: '/viewer', isRoute: true },
            ].map((link) => (
              <a
                key={link.label}
                href={link.href}
                onClick={(e) => {
                  e.preventDefault();
                  if ((link as any).isRoute) {
                    navigate(link.href);
                  } else {
                    document.querySelector(link.href)?.scrollIntoView({ behavior: 'smooth' });
                  }
                }}
                className="text-sm text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
              >
                {link.label}
              </a>
            ))}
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
      <motion.section
        className="relative pt-28 sm:pt-32 pb-12 sm:pb-20"
        style={{ opacity: heroOpacity, scale: heroScale, y: heroY }}
      >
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
              className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] mb-6"
            >
              <div className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--success)] opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[var(--success)]" />
              </div>
              <span
                className="text-xs font-medium text-[var(--text-secondary)]"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                Trusted by mechanical engineers worldwide
              </span>
            </motion.div>

            {/* Headline */}
            <h1
              className="text-3xl sm:text-5xl md:text-6xl lg:text-[80px] font-bold leading-[1.05] tracking-[-0.03em] mb-6"
              style={{ fontFamily: 'var(--font-heading)' }}
            >
              <motion.span
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3, duration: 0.7 }}
              >
                2D drawings
              </motion.span>{' '}
              <motion.span
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.4, duration: 0.7 }}
                className="text-[var(--text-muted)]"
              >
                to
              </motion.span>
              <br />
              <motion.span
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.5, duration: 0.7 }}
                className="text-gradient-amber"
              >
                3D STEP files
              </motion.span>{' '}
              <motion.span
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.6, duration: 0.7 }}
                className="text-[var(--text-muted)]"
              >
                in minutes
              </motion.span>
            </h1>

            {/* Subtitle */}
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.7 }}
              className="text-lg sm:text-xl text-[var(--text-secondary)] leading-relaxed max-w-2xl mx-auto mb-6"
            >
              Upload your legacy engineering drawings — orthographic projections, blueprints,
              or scanned PDFs. Our AI reads dimensions, tolerances, and GD&T annotations to
              generate{' '}
              <span className="text-[var(--text-primary)] font-medium">
                manufacturing-grade 3D STEP files
              </span>{' '}
              with precise geometry.
            </motion.p>

            {/* Sub-features row */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.8 }}
              className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 mb-10"
            >
              {[
                { icon: Scan, text: 'Upload 2D drawing or describe in text' },
                { icon: Brain, text: '6 AI models extract dimensions & geometry' },
                { icon: Download, text: 'Export STEP for CNC, STL for 3D printing' },
              ].map((item, i) => (
                <motion.div
                  key={item.text}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.85 + i * 0.1 }}
                  className="flex items-center gap-2 text-sm text-[var(--text-muted)]"
                >
                  <item.icon className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>{item.text}</span>
                </motion.div>
              ))}
            </motion.div>

            {/* CTA */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 1.0 }}
              className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-16"
            >
              <motion.button
                whileHover={{ scale: 1.03, y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => navigate('/signup')}
                className="group flex items-center gap-2.5 px-8 py-4 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-[15px] font-semibold rounded-xl transition-all shadow-lg shadow-[var(--accent-glow)] hover:shadow-xl hover:shadow-[var(--accent-glow)]"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                Upload Your First Drawing
                <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </motion.button>
              <motion.button
                whileHover={{ scale: 1.03, y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={() =>
                  document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' })
                }
                className="group flex items-center gap-2.5 px-8 py-4 text-[15px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-default)] hover:border-[var(--border-strong)] rounded-xl transition-all hover:bg-white/[0.02]"
              >
                <Play className="w-4 h-4" />
                See How It Works
              </motion.button>
            </motion.div>

            {/* Hero Visual: Code generation mockup */}
            <motion.div
              initial={{ opacity: 0, y: 40, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ delay: 1.0, duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
              className="relative max-w-4xl mx-auto mb-16"
            >
              <div className="relative rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/80 backdrop-blur-xl overflow-hidden shadow-2xl shadow-black/40">
                {/* Window chrome */}
                <div className="flex items-center gap-2 px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60">
                  <div className="flex items-center gap-1.5">
                    <div className="w-2.5 h-2.5 rounded-full bg-[#ff5f57]" />
                    <div className="w-2.5 h-2.5 rounded-full bg-[#febc2e]" />
                    <div className="w-2.5 h-2.5 rounded-full bg-[#28c840]" />
                  </div>
                  <div className="flex-1 flex justify-center">
                    <div className="flex items-center gap-2 px-4 py-1 rounded-md bg-[var(--bg-root)]/60 border border-[var(--border-subtle)]">
                      <FileCode className="w-3 h-3 text-[var(--text-subtle)]" />
                      <span
                        className="text-[10px] text-[var(--text-muted)]"
                        style={{ fontFamily: 'var(--font-mono)' }}
                      >
                        ForgeCadNeo — AI Generation
                      </span>
                    </div>
                  </div>
                  <div className="w-14" />
                </div>

                {/* Content: split view — 2D Input → 3D Output */}
                <div className="grid grid-cols-1 md:grid-cols-2 divide-x divide-[var(--border-subtle)]">
                  {/* Left: 2D Drawing Upload */}
                  <div className="p-6">
                    <div className="flex items-center gap-2 mb-4">
                      <Scan className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span
                        className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                        style={{ fontFamily: 'var(--font-mono)' }}
                      >
                        2D Drawing Input
                      </span>
                    </div>
                    {/* Simulated engineering drawing */}
                    <div className="rounded-xl bg-[var(--bg-root)] border border-[var(--border-subtle)] p-4 mb-4">
                      <div className="border border-dashed border-[var(--text-subtle)]/30 rounded-lg p-3 relative">
                        {/* Simplified orthographic projection lines */}
                        <svg viewBox="0 0 200 120" className="w-full h-auto" style={{ maxHeight: '100px' }}>
                          {/* Front view - rectangle with center hole */}
                          <rect x="10" y="10" width="80" height="50" fill="none" stroke="var(--text-subtle)" strokeWidth="1.5" />
                          <circle cx="50" cy="35" r="12" fill="none" stroke="var(--text-subtle)" strokeWidth="1.5" />
                          {/* Dimension lines */}
                          <line x1="10" y1="70" x2="90" y2="70" stroke="var(--accent)" strokeWidth="0.8" />
                          <text x="50" y="78" textAnchor="middle" fill="var(--accent)" fontSize="8" fontFamily="var(--font-mono)">80mm</text>
                          {/* Side view */}
                          <rect x="110" y="10" width="15" height="50" fill="none" stroke="var(--text-subtle)" strokeWidth="1.5" />
                          <line x1="110" y1="70" x2="125" y2="70" stroke="var(--accent)" strokeWidth="0.8" />
                          <text x="117" y="78" textAnchor="middle" fill="var(--accent)" fontSize="7" fontFamily="var(--font-mono)">3mm</text>
                          {/* GD&T callout */}
                          <rect x="140" y="15" width="55" height="18" rx="3" fill="var(--accent)" fillOpacity="0.1" stroke="var(--accent)" strokeWidth="0.5" />
                          <text x="167" y="27" textAnchor="middle" fill="var(--accent)" fontSize="7" fontFamily="var(--font-mono)">R10 &#xB1;0.1</text>
                          {/* Diameter callout */}
                          <text x="50" y="100" textAnchor="middle" fill="var(--text-subtle)" fontSize="7" fontFamily="var(--font-mono)">&#x2300;25 THRU</text>
                        </svg>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 flex-wrap">
                      <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--success)]/10 border border-[var(--success)]/20">
                        <Check className="w-3 h-3 text-[var(--success)]" />
                        <span
                          className="text-[10px] font-medium text-[var(--success)]"
                          style={{ fontFamily: 'var(--font-mono)' }}
                        >
                          Dimensions extracted
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--accent)]/10 border border-[var(--accent)]/20">
                        <Ruler className="w-3 h-3 text-[var(--accent)]" />
                        <span
                          className="text-[10px] font-medium text-[var(--accent)]"
                          style={{ fontFamily: 'var(--font-mono)' }}
                        >
                          GD&T detected
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right: Generated code */}
                  <div className="p-6 bg-[var(--bg-root)]/40">
                    <div className="flex items-center gap-2 mb-4">
                      <Code2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span
                        className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                        style={{ fontFamily: 'var(--font-mono)' }}
                      >
                        Generated OpenSCAD
                      </span>
                    </div>
                    <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4">
                      <TypewriterCode />
                    </div>
                  </div>
                </div>
              </div>

              {/* Decorative glow beneath */}
              <div
                className="absolute -bottom-16 left-1/2 -translate-x-1/2 w-[600px] h-[200px] rounded-full pointer-events-none"
                style={{
                  background:
                    'radial-gradient(ellipse, rgba(232,162,62,0.08) 0%, transparent 70%)',
                }}
              />
            </motion.div>

            {/* Stats row */}
            <motion.div
              ref={statsRef}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 1.2 }}
              className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-3xl mx-auto"
            >
              {[
                { label: 'Faster Than Manual', value: 90, suffix: '%' },
                { label: 'Dimensional Accuracy', value: 95, suffix: '%' },
                { label: 'Avg Conversion Time', value: 30, suffix: 's' },
                { label: 'Drawings Converted', value: 10, suffix: 'k+' },
              ].map((stat, i) => (
                <motion.div
                  key={stat.label}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 1.3 + i * 0.08 }}
                  className="relative rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 backdrop-blur-sm p-5 group hover:border-[var(--border-default)] transition-all"
                >
                  <div
                    className="text-3xl font-bold text-gradient-amber mb-1"
                    style={{ fontFamily: 'var(--font-heading)' }}
                  >
                    {statsInView && <AnimatedCounter end={stat.value} suffix={stat.suffix} trigger={statsInView} />}
                  </div>
                  <div className="text-xs text-[var(--text-muted)] font-medium uppercase tracking-wider">
                    {stat.label}
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </motion.div>
        </div>
      </motion.section>

      {/* ═══ MARQUEE ═══ */}
      <section className="relative py-8 border-y border-[var(--border-subtle)] bg-[var(--bg-surface)]/30 overflow-hidden">
        <Marquee items={techCapabilities} speed={35} />
      </section>

      {/* ═══ FEATURES ═══ */}
      <section id="features" className="relative py-16 md:py-32">
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[var(--accent-subtle)]/30 to-transparent pointer-events-none" />
        <div className="max-w-7xl mx-auto px-6 relative">
          <SectionHeader
            tag="Capabilities"
            title="Built for engineers"
            description="No CAD expertise required. Frontier AI models handle the complex geometry extraction."
          />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {features.map((feature, i) => {
              const ref = useRef(null);
              const isInView = useInView(ref, { once: true, margin: '-60px' });
              return (
                <motion.div
                  ref={ref}
                  key={feature.title}
                  initial={{ opacity: 0, y: 24 }}
                  animate={isInView ? { opacity: 1, y: 0 } : {}}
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
                    <h3
                      className="text-xl font-semibold text-[var(--text-primary)] mb-3"
                      style={{ fontFamily: 'var(--font-heading)' }}
                    >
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
              );
            })}
          </div>
        </div>
      </section>

      {/* ═══ TWO PATHS TO 3D ═══ */}
      <section className="relative py-16 md:py-32">
        <div className="max-w-7xl mx-auto px-6">
          <SectionHeader
            tag="Two Paths"
            title="Two paths to 3D"
            description="Upload a 2D engineering drawing for precise conversion, or describe a part from scratch. Both produce manufacturing-ready STEP files."
          />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 max-w-5xl mx-auto">
            {/* Card 1 — Drawing to Model (PRIMARY) */}
            <motion.div
              {...fadeUp}
              transition={{ delay: 0.1, duration: 0.5 }}
              whileHover={{ y: -6, transition: { duration: 0.25 } }}
              className="group relative rounded-2xl border border-[var(--accent)]/15 bg-[var(--bg-surface)]/60 backdrop-blur-sm p-8 hover:border-[var(--accent)]/30 transition-all duration-300"
            >
              <div className="absolute inset-0 rounded-2xl bg-gradient-to-br from-[var(--accent)]/[0.05] to-transparent opacity-60 group-hover:opacity-100 transition-opacity duration-500" />
              <div className="relative">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-12 h-12 rounded-xl bg-[var(--accent-muted)] flex items-center justify-center group-hover:bg-[var(--accent-subtle)] transition-colors">
                    <Ruler className="w-5.5 h-5.5 text-[var(--accent)]" />
                  </div>
                  <span
                    className="text-xs font-bold text-[var(--bg-root)] px-2.5 py-1 rounded-full bg-[var(--accent)]"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    Primary
                  </span>
                </div>
                <h3
                  className="text-xl font-semibold text-[var(--text-primary)] mb-3"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  2D Drawing to 3D Model
                </h3>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed mb-6">
                  Upload legacy engineering drawings — orthographic projections, blueprints,
                  scanned PDFs. AI extracts dimensions, tolerances, and GD&T to build
                  manufacturing-grade 3D geometry.
                </p>
                <ul className="space-y-2 text-sm text-[var(--text-muted)]">
                  {[
                    'Multi-view detection & alignment',
                    'Dimension & GD&T extraction',
                    'Parametric feature tree',
                    'STEP / STL / SCAD export',
                  ].map((item) => (
                    <li key={item} className="flex items-center gap-2">
                      <div className="w-1 h-1 rounded-full bg-[var(--accent)]" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </motion.div>

            {/* Card 2 — Prompt to Part */}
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
                    <Wand2 className="w-5.5 h-5.5 text-[var(--accent)]" />
                  </div>
                  <span
                    className="text-xs font-bold text-[var(--accent)] px-2.5 py-1 rounded-full bg-[var(--accent-subtle)]"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    ~30s
                  </span>
                </div>
                <h3
                  className="text-xl font-semibold text-[var(--text-primary)] mb-3"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  Text to Part
                </h3>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed mb-6">
                  No drawing? Describe your part in plain English. AI generates
                  parametric OpenSCAD code, then refine through conversational chat.
                </p>
                <ul className="space-y-2 text-sm text-[var(--text-muted)]">
                  {[
                    'Natural language input',
                    'Chat refinement',
                    'Parameter sliders',
                    'STEP / STL / SCAD export',
                  ].map((item) => (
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
            Built by engineers, not prompt-chained. Domain-specific AI pipelines — not generic
            chatbot wrappers.
          </motion.p>
        </div>
      </section>

      {/* ═══ HOW IT WORKS ═══ */}
      <section id="how-it-works" className="relative py-16 md:py-32">
        <div className="max-w-7xl mx-auto px-6">
          <SectionHeader
            tag="Process"
            title="Four steps to a 3D model"
            description="From drawing to manufactured part in seconds."
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {[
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
            ].map((step, i) => {
              const ref = useRef(null);
              const isInView = useInView(ref, { once: true, margin: '-40px' });
              return (
                <motion.div
                  ref={ref}
                  key={step.num}
                  initial={{ opacity: 0, y: 24 }}
                  animate={isInView ? { opacity: 1, y: 0 } : {}}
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
                  <h3
                    className="text-base font-semibold text-[var(--text-primary)] mb-2"
                    style={{ fontFamily: 'var(--font-heading)' }}
                  >
                    {step.title}
                  </h3>
                  <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                    {step.description}
                  </p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ═══ COMPARISON ═══ */}
      <section className="relative py-16 md:py-32">
        <div className="max-w-7xl mx-auto px-6">
          <SectionHeader
            tag="Comparison"
            title="vs. Traditional CAD"
            description="What used to take hours now takes seconds."
          />

          {/* Desktop table */}
          <motion.div
            {...fadeUp}
            transition={{ delay: 0.1, duration: 0.5 }}
            className="hidden md:block rounded-2xl border border-[var(--border-subtle)] overflow-hidden max-w-4xl mx-auto bg-[var(--bg-surface)]/40 backdrop-blur-sm"
          >
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)]">
                  <th
                    className="px-8 py-5 text-left text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    Metric
                  </th>
                  <th
                    className="px-8 py-5 text-left text-xs font-semibold uppercase tracking-wider text-[var(--text-subtle)]"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    Traditional
                  </th>
                  <th
                    className="px-8 py-5 text-left text-xs font-semibold uppercase tracking-wider text-[var(--accent)]"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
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
                    <td className="px-8 py-5 text-[var(--text-secondary)] font-medium">
                      {row.metric}
                    </td>
                    <td className="px-8 py-5 text-[var(--text-subtle)] line-through decoration-[var(--text-subtle)]/30">
                      {row.old}
                    </td>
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
                <p
                  className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {row.metric}
                </p>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-[var(--text-subtle)] line-through decoration-[var(--text-subtle)]/30">
                    {row.old}
                  </span>
                  <span className="text-sm text-[var(--accent)] font-semibold px-2.5 py-1 rounded-lg bg-[var(--accent-subtle)]">
                    {row.neo}
                  </span>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══ TESTIMONIALS ═══ */}
      <section className="relative py-16 md:py-32">
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[var(--accent-subtle)]/20 to-transparent pointer-events-none" />
        <div className="max-w-7xl mx-auto px-6 relative">
          <SectionHeader
            tag="Testimonials"
            title="Trusted by engineers"
            description="Hear from teams already using ForgeCadNeo in production."
          />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 max-w-5xl mx-auto">
            {testimonials.map((t, i) => {
              const ref = useRef(null);
              const isInView = useInView(ref, { once: true, margin: '-40px' });
              return (
                <motion.div
                  ref={ref}
                  key={i}
                  initial={{ opacity: 0, y: 24 }}
                  animate={isInView ? { opacity: 1, y: 0 } : {}}
                  transition={{ delay: i * 0.12, duration: 0.5 }}
                  whileHover={{ y: -4, transition: { duration: 0.25 } }}
                  className="group relative rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 backdrop-blur-sm p-7 hover:border-[var(--border-default)] transition-all"
                >
                  {/* Quote icon */}
                  <Quote className="w-8 h-8 text-[var(--accent)]/15 mb-4" />

                  {/* Stars */}
                  <div className="flex items-center gap-0.5 mb-4">
                    {Array.from({ length: t.rating }).map((_, j) => (
                      <Star
                        key={j}
                        className="w-3.5 h-3.5 text-[var(--accent)] fill-[var(--accent)]"
                      />
                    ))}
                  </div>

                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed mb-6 italic">
                    "{t.quote}"
                  </p>

                  <div className="pt-4 border-t border-[var(--border-subtle)]">
                    <p
                      className="text-sm font-semibold text-[var(--text-primary)]"
                      style={{ fontFamily: 'var(--font-heading)' }}
                    >
                      {t.author}
                    </p>
                    <p
                      className="text-xs text-[var(--text-muted)] mt-0.5"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      {t.role}
                    </p>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ═══ TECH STACK ═══ */}
      <section className="relative py-16 md:py-32">
        <div className="max-w-7xl mx-auto px-6">
          <SectionHeader
            tag="Under the Hood"
            title="Production-grade infrastructure"
            description="Built on proven technology, not stitched-together demos."
          />

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 max-w-5xl mx-auto">
            {[
              { icon: Brain, label: 'GPT-4o', sub: 'Vision & Code' },
              { icon: Sparkles, label: 'Claude 3.5', sub: 'Sonnet' },
              { icon: Zap, label: 'Gemini Pro', sub: 'Multimodal' },
              { icon: Terminal, label: 'OpenSCAD', sub: 'WebAssembly' },
              { icon: Layers, label: 'Three.js', sub: '3D Renderer' },
              { icon: GitBranch, label: 'Parametric', sub: 'Code Gen' },
            ].map((tech, i) => {
              const ref = useRef(null);
              const isInView = useInView(ref, { once: true, margin: '-30px' });
              return (
                <motion.div
                  ref={ref}
                  key={tech.label}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={isInView ? { opacity: 1, scale: 1 } : {}}
                  transition={{ delay: i * 0.06, duration: 0.4 }}
                  whileHover={{ y: -3, transition: { duration: 0.2 } }}
                  className="group flex flex-col items-center gap-3 p-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 hover:border-[var(--accent)]/15 hover:bg-[var(--bg-elevated)]/60 transition-all"
                >
                  <div className="w-10 h-10 rounded-lg bg-[var(--accent-subtle)] flex items-center justify-center group-hover:bg-[var(--accent-muted)] transition-colors">
                    <tech.icon className="w-4.5 h-4.5 text-[var(--accent)]/70 group-hover:text-[var(--accent)] transition-colors" />
                  </div>
                  <div className="text-center">
                    <p
                      className="text-xs font-semibold text-[var(--text-primary)]"
                      style={{ fontFamily: 'var(--font-heading)' }}
                    >
                      {tech.label}
                    </p>
                    <p
                      className="text-[10px] text-[var(--text-muted)] mt-0.5"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      {tech.sub}
                    </p>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ═══ FAQ ═══ */}
      <section id="faq" className="relative py-16 md:py-32">
        <div className="max-w-7xl mx-auto px-6">
          <SectionHeader
            tag="FAQ"
            title="Frequently asked questions"
            description="Everything you need to know about ForgeCadNeo."
          />

          <div className="max-w-3xl mx-auto space-y-3">
            {faqs.map((faq, i) => (
              <FAQItem
                key={i}
                question={faq.question}
                answer={faq.answer}
                isOpen={openFAQ === i}
                onClick={() => setOpenFAQ(openFAQ === i ? null : i)}
                index={i}
              />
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
      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/20">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-10 mb-10">
            {/* Brand */}
            <div className="md:col-span-1">
              <div className="flex items-center gap-2.5 mb-4">
                <div className="w-8 h-8 rounded-lg bg-[var(--accent-muted)] flex items-center justify-center">
                  <Logo size={16} className="text-[var(--accent)]" />
                </div>
                <span
                  className="text-[15px] font-semibold tracking-tight"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  ForgeCadNeo
                </span>
              </div>
              <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                AI-powered engineering drawing to 3D model conversion. Built for engineers who
                ship.
              </p>
            </div>

            {/* Product */}
            <div>
              <h4
                className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-4"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                Product
              </h4>
              <ul className="space-y-2.5">
                {[
                  { label: 'Features', anchor: '#features' },
                  { label: 'How It Works', anchor: '#how-it-works' },
                  { label: 'CAD Viewer', route: '/viewer' },
                  { label: 'Pricing', route: '/pricing' },
                  { label: 'Changelog', route: '/changelog' },
                ].map((link) => (
                  <li key={link.label}>
                    <button
                      onClick={() => {
                        if (link.anchor) {
                          document.querySelector(link.anchor)?.scrollIntoView({ behavior: 'smooth' });
                        } else if (link.route) {
                          navigate(link.route);
                        }
                      }}
                      className="text-sm text-[var(--text-subtle)] hover:text-[var(--text-secondary)] transition-colors"
                    >
                      {link.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {/* Resources */}
            <div>
              <h4
                className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-4"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                Resources
              </h4>
              <ul className="space-y-2.5">
                {[
                  { label: 'Documentation', route: '/docs' },
                  { label: 'FAQ', anchor: '#faq' },
                  { label: 'Support', route: '/support' },
                ].map((link) => (
                  <li key={link.label}>
                    <button
                      onClick={() => {
                        if (link.anchor) {
                          document.querySelector(link.anchor)?.scrollIntoView({ behavior: 'smooth' });
                        } else if (link.route) {
                          navigate(link.route);
                        }
                      }}
                      className="text-sm text-[var(--text-subtle)] hover:text-[var(--text-secondary)] transition-colors"
                    >
                      {link.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {/* Company */}
            <div>
              <h4
                className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-4"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                Company
              </h4>
              <ul className="space-y-2.5">
                {[
                  { label: 'About', route: '/about' },
                  { label: 'Blog', route: '/blog' },
                  { label: 'Careers', route: '/careers' },
                  { label: 'Contact', route: '/contact' },
                  { label: 'Refund Policy', route: '/refund-policy' },
                ].map((link) => (
                  <li key={link.label}>
                    <button
                      onClick={() => navigate(link.route)}
                      className="text-sm text-[var(--text-subtle)] hover:text-[var(--text-secondary)] transition-colors"
                    >
                      {link.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Bottom bar */}
          <div className="pt-8 border-t border-[var(--border-subtle)]">
            <div className="flex flex-col md:flex-row items-center md:justify-between gap-4 mb-4">
              <div className="flex items-center gap-6">
                {[
                  { icon: Shield, label: 'GPT-4, Claude, Gemini' },
                  { icon: Cpu, label: 'OpenSCAD + WASM' },
                  { icon: Award, label: 'Production-Grade' },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center gap-1.5 text-xs text-[var(--text-subtle)]"
                  >
                    <item.icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-4">
                <button
                  onClick={() => navigate('/terms')}
                  className="text-xs text-[var(--text-subtle)] hover:text-[var(--text-secondary)] transition-colors"
                >
                  Terms
                </button>
                <button
                  onClick={() => navigate('/privacy')}
                  className="text-xs text-[var(--text-subtle)] hover:text-[var(--text-secondary)] transition-colors"
                >
                  Privacy
                </button>
                <button
                  onClick={() => navigate('/refund-policy')}
                  className="text-xs text-[var(--text-subtle)] hover:text-[var(--text-secondary)] transition-colors"
                >
                  Refund Policy
                </button>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-4 border-t border-[var(--border-subtle)]/50">
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-subtle)]">
                <span>A product of</span>
                <a href="https://neocodehub.com" target="_blank" rel="noopener noreferrer" className="text-[var(--accent)]/70 hover:text-[var(--accent)] transition-colors">
                  NeoCodeHub
                </a>
                <span className="mx-1">&middot;</span>
                <a href="https://abhishek-sharma-portfolio.netlify.app" target="_blank" rel="noopener noreferrer" className="hover:text-[var(--text-secondary)] transition-colors">
                  Abhishek Sharma
                </a>
              </div>
              <span
                className="text-[11px] text-[var(--text-subtle)]"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                &copy; {new Date().getFullYear()} ForgeCadNeo
              </span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
