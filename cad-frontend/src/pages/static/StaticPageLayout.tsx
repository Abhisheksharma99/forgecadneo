/**
 * Shared layout for all static/informational pages.
 * Provides consistent nav, footer, and page chrome.
 */
import { useNavigate, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft } from 'lucide-react';
import { Logo } from '../../components/Logo';
import { FlipToggle } from '../../components/FlipToggle';

interface StaticPageLayoutProps {
  children: React.ReactNode;
  title: string;
  subtitle?: string;
}

export default function StaticPageLayout({ children, title, subtitle }: StaticPageLayoutProps) {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-[var(--bg-root)] text-[var(--text-primary)] grain-overlay">
      <div className="fixed inset-0 dot-grid pointer-events-none" />

      {/* Nav */}
      <nav className="sticky top-0 z-50 glass">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link to="/" className="flex items-center gap-3 hover:opacity-80 transition-opacity">
              <div className="w-8 h-8 rounded-lg bg-[var(--accent-muted)] flex items-center justify-center">
                <Logo size={16} className="text-[var(--accent)]" />
              </div>
              <span
                className="text-[15px] font-semibold tracking-tight"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                ForgeCadNeo
              </span>
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <FlipToggle />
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

      {/* Back button + Header */}
      <div className="relative max-w-5xl mx-auto px-6 pt-10 pb-6">
        <motion.button
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 text-sm text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors mb-8"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </motion.button>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
        >
          <h1
            className="text-3xl sm:text-4xl font-bold tracking-tight mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            {title}
          </h1>
          {subtitle && (
            <p className="text-base text-[var(--text-secondary)] max-w-2xl">{subtitle}</p>
          )}
        </motion.div>
      </div>

      {/* Content */}
      <motion.main
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1, duration: 0.5 }}
        className="relative max-w-5xl mx-auto px-6 pb-20"
      >
        {children}
      </motion.main>

      {/* Footer */}
      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/20">
        <div className="max-w-5xl mx-auto px-6 py-8 flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Logo size={14} className="text-[var(--accent)]/40" />
              <span
                className="text-sm text-[var(--text-muted)]"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                ForgeCadNeo
              </span>
            </div>
            <div className="flex items-center gap-4 text-xs text-[var(--text-subtle)]">
              <Link to="/terms" className="hover:text-[var(--text-secondary)] transition-colors">
                Terms
              </Link>
              <Link to="/privacy" className="hover:text-[var(--text-secondary)] transition-colors">
                Privacy
              </Link>
              <Link to="/refund-policy" className="hover:text-[var(--text-secondary)] transition-colors">
                Refund Policy
              </Link>
              <Link to="/contact" className="hover:text-[var(--text-secondary)] transition-colors">
                Contact
              </Link>
              <Link to="/status" className="hover:text-[var(--text-secondary)] transition-colors">
                Status
              </Link>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-subtle)]">
              <span>A product of</span>
              <a href="https://neocodehub.com" target="_blank" rel="noopener noreferrer" className="text-[var(--accent)]/70 hover:text-[var(--accent)] transition-colors">
                NeoCodeHub
              </a>
              <span className="mx-1">·</span>
              <a href="https://abhishek-sharma-portfolio.netlify.app" target="_blank" rel="noopener noreferrer" className="hover:text-[var(--text-secondary)] transition-colors">
                Abhishek Sharma
              </a>
            </div>
            <span className="text-[11px] text-[var(--text-subtle)]" style={{ fontFamily: 'var(--font-mono)' }}>
              &copy; {new Date().getFullYear()} ForgeCadNeo
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
