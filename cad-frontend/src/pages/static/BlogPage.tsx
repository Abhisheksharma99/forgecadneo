import { motion, useInView } from 'framer-motion';
import { useRef } from 'react';
import { Calendar, Clock, ArrowRight, Brain, Zap, Layers, Cpu, Code2, Wrench } from 'lucide-react';
import StaticPageLayout from './StaticPageLayout';

const posts = [
  {
    title: 'How Six AI Models Compete to Generate Your 3D Model',
    excerpt:
      'A deep dive into our multi-model pipeline — how GPT-4, Claude, and Gemini work in parallel to produce the best possible OpenSCAD code from your input.',
    date: 'Feb 28, 2026',
    readTime: '8 min read',
    category: 'Engineering',
    icon: Brain,
  },
  {
    title: 'From Drawing to STEP File: The Complete Pipeline Explained',
    excerpt:
      'Walk through the 7-step process that transforms a 2D engineering drawing into a manufacturing-ready 3D model — view detection, dimension extraction, and beyond.',
    date: 'Feb 15, 2026',
    readTime: '12 min read',
    category: 'Technical',
    icon: Layers,
  },
  {
    title: 'Why We Chose OpenSCAD Over Direct Mesh Generation',
    excerpt:
      'Parametric code is the key to useful AI-generated CAD. Learn why we generate OpenSCAD instead of STL meshes, and how this enables real engineering workflows.',
    date: 'Feb 1, 2026',
    readTime: '6 min read',
    category: 'Architecture',
    icon: Code2,
  },
  {
    title: 'Compiling OpenSCAD in the Browser with WebAssembly',
    excerpt:
      'How we ported the OpenSCAD compiler to WebAssembly, enabling zero-install 3D model compilation directly in your browser with near-native performance.',
    date: 'Jan 18, 2026',
    readTime: '10 min read',
    category: 'Engineering',
    icon: Cpu,
  },
  {
    title: 'Optimizing Frontend Performance: Lazy Loading an 8.5MB Library',
    excerpt:
      'How we reduced our initial bundle size by 75% through code-splitting, lazy loading OpenCV, and non-blocking font strategies.',
    date: 'Jan 5, 2026',
    readTime: '5 min read',
    category: 'Performance',
    icon: Zap,
  },
  {
    title: 'Building a Credit System for AI-Powered CAD Generation',
    excerpt:
      'Designing a fair, transparent usage system for AI generation — balancing accessibility with sustainable infrastructure costs.',
    date: 'Dec 20, 2025',
    readTime: '7 min read',
    category: 'Product',
    icon: Wrench,
  },
];

export default function BlogPage() {
  return (
    <StaticPageLayout
      title="Blog"
      subtitle="Engineering insights, product updates, and technical deep-dives from the ForgeCadNeo team."
      seoDescription="ForgeCadNeo blog - engineering insights, AI CAD updates, technical deep-dives, and product announcements."
      seoKeywords="CAD blog, AI engineering, 3D modeling blog, ForgeCadNeo updates"
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mt-10">
        {posts.map((post, i) => {
          const ref = useRef(null);
          const isInView = useInView(ref, { once: true, margin: '-40px' });
          return (
            <motion.article
              ref={ref}
              key={post.title}
              initial={{ opacity: 0, y: 20 }}
              animate={isInView ? { opacity: 1, y: 0 } : {}}
              transition={{ delay: i * 0.08, duration: 0.4 }}
              className="group rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 p-7 hover:border-[var(--border-default)] hover:bg-[var(--bg-elevated)]/40 transition-all cursor-pointer"
            >
              <div className="flex items-center gap-2.5 mb-4">
                <div className="w-8 h-8 rounded-lg bg-[var(--accent-subtle)] flex items-center justify-center">
                  <post.icon className="w-3.5 h-3.5 text-[var(--accent)]" />
                </div>
                <span
                  className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {post.category}
                </span>
              </div>

              <h3
                className="text-base font-semibold text-[var(--text-primary)] mb-2 group-hover:text-[var(--accent)] transition-colors leading-snug"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                {post.title}
              </h3>

              <p className="text-sm text-[var(--text-muted)] leading-relaxed mb-5">
                {post.excerpt}
              </p>

              <div className="flex items-center justify-between pt-4 border-t border-[var(--border-subtle)]">
                <div className="flex items-center gap-3 text-[11px] text-[var(--text-subtle)]" style={{ fontFamily: 'var(--font-mono)' }}>
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    {post.date}
                  </span>
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {post.readTime}
                  </span>
                </div>
                <ArrowRight className="w-4 h-4 text-[var(--text-subtle)] group-hover:text-[var(--accent)] group-hover:translate-x-0.5 transition-all" />
              </div>
            </motion.article>
          );
        })}
      </div>
    </StaticPageLayout>
  );
}
