/**
 * Modal shown when a user runs out of credits (402 response)
 * Tier-aware: Free-tier users see an upgrade CTA to pricing page.
 * Pro/Enterprise users see a contact-admin mailto link.
 */
import { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, X, Mail, Sparkles, ArrowRight } from 'lucide-react';
import { useCreditBalance } from '../hooks/useQueries';

interface Props {
  open: boolean;
  onClose: () => void;
}

export function CreditsExhaustedModal({ open, onClose }: Props) {
  const navigate = useNavigate();
  const { data: balance } = useCreditBalance();
  const isFree = !balance || balance.subscription_tier === 'free';
  const ctaRef = useRef<HTMLButtonElement>(null);
  const linkRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (!open) return;
    (ctaRef.current ?? linkRef.current)?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="credits-exhausted-title"
            className="relative w-full max-w-md mx-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-8"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={onClose}
              aria-label="Close"
              className="absolute top-4 right-4 p-1.5 text-[var(--text-subtle)] hover:text-[var(--text-secondary)] rounded-lg transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="text-center">
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[var(--warning)]/15 mb-5">
                <AlertTriangle className="w-7 h-7 text-[var(--warning)]" />
              </div>

              <h2
                id="credits-exhausted-title"
                className="text-xl font-bold text-[var(--text-primary)] mb-2"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                Credits Exhausted
              </h2>

              {isFree ? (
                <>
                  <p className="text-sm text-[var(--text-muted)] leading-relaxed mb-4">
                    You've used all your free credits. Upgrade to <strong className="text-[var(--accent)]">Pro</strong> for 50 credits and 5 free chat refinements per session.
                  </p>
                  <div className="rounded-xl border border-[var(--accent)]/20 bg-[var(--accent)]/5 p-4 mb-5">
                    <div className="flex items-center justify-center gap-2 mb-2">
                      <Sparkles className="w-4 h-4 text-[var(--accent)]" />
                      <span className="text-sm font-semibold text-[var(--accent)]" style={{ fontFamily: 'var(--font-heading)' }}>
                        Pro Plan Benefits
                      </span>
                    </div>
                    <ul className="text-xs text-[var(--text-secondary)] space-y-1">
                      <li>50 AI generation credits</li>
                      <li>5 free chat refinements per session</li>
                      <li>Higher rate limits (30 req/min)</li>
                    </ul>
                  </div>
                </>
              ) : (
                <p className="text-sm text-[var(--text-muted)] leading-relaxed mb-6">
                  You've used all your AI generation credits. Contact your administrator to get more credits and continue creating 3D models.
                </p>
              )}

              {isFree ? (
                <button
                  ref={ctaRef}
                  onClick={() => {
                    onClose();
                    navigate('/pricing');
                  }}
                  className="inline-flex items-center gap-2 px-6 py-3 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all shadow-lg shadow-[var(--accent-glow)]/50"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  Upgrade to Pro — ₹3,999/mo
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <a
                  ref={linkRef}
                  href="mailto:forgecad@neocodehub.com?subject=Request%20More%20Credits&body=Hi%2C%20I%20need%20more%20ForgeCad%20Neo%20credits.%20My%20username%20is%20..."
                  className="inline-flex items-center gap-2 px-6 py-3 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all shadow-lg shadow-[var(--accent-glow)]/50"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  <Mail className="w-4 h-4" />
                  Contact Admin
                </a>
              )}

              <button
                onClick={onClose}
                className="block mx-auto mt-4 text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors"
              >
                Dismiss
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
