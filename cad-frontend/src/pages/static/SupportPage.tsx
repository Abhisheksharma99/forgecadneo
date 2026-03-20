import { useNavigate } from 'react-router-dom';
import { motion, useInView } from 'framer-motion';
import { useRef } from 'react';
import {
  HelpCircle,
  BookOpen,
  MessageSquare,
  Mail,
  FileText,
  ArrowRight,
  Bug,
  Lightbulb,
  Clock,
} from 'lucide-react';
import StaticPageLayout from './StaticPageLayout';

const resources = [
  {
    icon: BookOpen,
    title: 'Documentation',
    description: 'Comprehensive guides on every feature — from prompt writing to STEP export.',
    action: 'Read Docs',
    href: '/docs',
  },
  {
    icon: HelpCircle,
    title: 'FAQ',
    description: 'Answers to the most common questions about the platform.',
    action: 'View FAQ',
    href: '/#faq',
  },
  {
    icon: MessageSquare,
    title: 'Contact Us',
    description: 'Reach out directly for sales, partnerships, or technical assistance.',
    action: 'Get in Touch',
    href: '/contact',
  },
];

const commonIssues = [
  {
    icon: Bug,
    question: 'My generated model does not match my drawing',
    answer:
      'Try uploading a higher-resolution image with clearly annotated dimensions. Ensure all views (front, top, side) are present and properly labeled. You can also use chat refinement to fix specific areas — for example, "make the center hole 25mm instead of 20mm."',
  },
  {
    icon: Clock,
    question: 'Generation is taking longer than expected',
    answer:
      'Generation typically completes in under 30 seconds. Complex models with many features may take up to 60 seconds. If a generation appears stuck, try refreshing the page and re-submitting. Check the system status on your dashboard.',
  },
  {
    icon: Lightbulb,
    question: 'How do I get better results from text prompts?',
    answer:
      'Be specific about dimensions, features, and geometry. Include material thickness, hole sizes, overall dimensions, and feature relationships. For example, instead of "a bracket," say "an L-shaped mounting bracket, 80mm x 50mm x 3mm thick, with two M6 bolt holes spaced 40mm apart."',
  },
  {
    icon: FileText,
    question: 'STEP export is not available',
    answer:
      'STEP export requires server-side processing and is available on Pro and Enterprise plans. Check your dashboard for the system capability status. If the STEP service shows as degraded, it may be temporarily unavailable.',
  },
];

export default function SupportPage() {
  const navigate = useNavigate();

  return (
    <StaticPageLayout
      title="Support Center"
      subtitle="Find help, report issues, and learn how to get the most out of ForgeCadNeo."
      seoDescription="ForgeCadNeo support center - get help, report issues, and access troubleshooting guides for AI-powered CAD."
      seoKeywords="ForgeCadNeo support, CAD help, 3D modeling support, troubleshooting"
    >
      {/* Resources grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-10 mb-12">
        {resources.map((r, i) => {
          const ref = useRef(null);
          const isInView = useInView(ref, { once: true, margin: '-40px' });
          return (
            <motion.div
              ref={ref}
              key={r.title}
              initial={{ opacity: 0, y: 16 }}
              animate={isInView ? { opacity: 1, y: 0 } : {}}
              transition={{ delay: i * 0.08, duration: 0.4 }}
              onClick={() => {
                if (r.href.startsWith('/#')) {
                  navigate('/');
                  setTimeout(() => {
                    document.querySelector(r.href.replace('/', ''))?.scrollIntoView({ behavior: 'smooth' });
                  }, 300);
                } else {
                  navigate(r.href);
                }
              }}
              className="group cursor-pointer rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 p-6 hover:border-[var(--border-default)] hover:bg-[var(--bg-elevated)]/60 transition-all"
            >
              <div className="flex items-start gap-4">
                <div className="w-10 h-10 rounded-lg bg-[var(--accent-subtle)] flex items-center justify-center flex-shrink-0">
                  <r.icon className="w-4.5 h-4.5 text-[var(--accent)]" />
                </div>
                <div className="flex-1">
                  <h3
                    className="text-sm font-semibold text-[var(--text-primary)] mb-1"
                    style={{ fontFamily: 'var(--font-heading)' }}
                  >
                    {r.title}
                  </h3>
                  <p className="text-sm text-[var(--text-muted)] leading-relaxed mb-3">
                    {r.description}
                  </p>
                  <span className="text-xs font-medium text-[var(--accent)] flex items-center gap-1 group-hover:gap-2 transition-all">
                    {r.action}
                    <ArrowRight className="w-3 h-3" />
                  </span>
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Common issues */}
      <h2
        className="text-xl font-semibold text-[var(--text-primary)] mb-5"
        style={{ fontFamily: 'var(--font-heading)' }}
      >
        Common Issues
      </h2>
      <div className="space-y-4 mb-12">
        {commonIssues.map((issue, i) => {
          const ref = useRef(null);
          const isInView = useInView(ref, { once: true, margin: '-30px' });
          return (
            <motion.div
              ref={ref}
              key={i}
              initial={{ opacity: 0, y: 12 }}
              animate={isInView ? { opacity: 1, y: 0 } : {}}
              transition={{ delay: i * 0.06, duration: 0.4 }}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 p-6"
            >
              <div className="flex items-start gap-3 mb-3">
                <issue.icon className="w-4 h-4 text-[var(--accent)] mt-0.5 flex-shrink-0" />
                <h3
                  className="text-sm font-semibold text-[var(--text-primary)]"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  {issue.question}
                </h3>
              </div>
              <p className="text-sm text-[var(--text-muted)] leading-relaxed pl-7">
                {issue.answer}
              </p>
            </motion.div>
          );
        })}
      </div>

      {/* Contact CTA */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-8 text-center">
        <Mail className="w-8 h-8 text-[var(--accent)]/30 mx-auto mb-4" />
        <h3
          className="text-lg font-semibold text-[var(--text-primary)] mb-2"
          style={{ fontFamily: 'var(--font-heading)' }}
        >
          Still need help?
        </h3>
        <p className="text-sm text-[var(--text-muted)] mb-5 max-w-md mx-auto">
          Our support team typically responds within 24 hours. For urgent issues, email us
          directly.
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            onClick={() => navigate('/contact')}
            className="inline-flex items-center gap-2 px-6 py-3 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all shadow-lg shadow-[var(--accent-glow)]/50"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            Contact Support
            <ArrowRight className="w-4 h-4" />
          </button>
          <a
            href="mailto:support@forgecadneo.com"
            className="text-sm text-[var(--text-muted)] hover:text-[var(--accent)] transition-colors"
          >
            support@forgecadneo.com
          </a>
        </div>
      </div>
    </StaticPageLayout>
  );
}
