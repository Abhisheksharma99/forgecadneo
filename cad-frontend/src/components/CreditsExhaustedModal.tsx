/**
 * Modal shown when a user runs out of credits (402 response)
 */
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, X, Mail } from 'lucide-react';

interface Props {
  open: boolean;
  onClose: () => void;
}

export function CreditsExhaustedModal({ open, onClose }: Props) {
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
            className="relative w-full max-w-md mx-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-8"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={onClose}
              className="absolute top-4 right-4 p-1.5 text-[var(--text-subtle)] hover:text-[var(--text-secondary)] rounded-lg transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="text-center">
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[var(--warning)]/15 mb-5">
                <AlertTriangle className="w-7 h-7 text-[var(--warning)]" />
              </div>

              <h2
                className="text-xl font-bold text-[var(--text-primary)] mb-2"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                Credits Exhausted
              </h2>
              <p className="text-sm text-[var(--text-muted)] leading-relaxed mb-6">
                You've used all your AI generation credits. Contact your administrator to get more credits and continue creating 3D models.
              </p>

              <a
                href="mailto:forgecad@neocodehub.com?subject=Request%20More%20Credits&body=Hi%2C%20I%20need%20more%20ForgeCad%20Neo%20credits.%20My%20username%20is%20..."
                className="inline-flex items-center gap-2 px-6 py-3 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all shadow-lg shadow-[var(--accent-glow)]/50"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                <Mail className="w-4 h-4" />
                Contact Admin
              </a>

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
