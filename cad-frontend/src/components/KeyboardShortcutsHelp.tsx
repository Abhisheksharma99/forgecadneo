/**
 * KeyboardShortcutsHelp — Modal overlay showing available keyboard shortcuts.
 */
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';

interface KeyboardShortcutsHelpProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ShortcutEntry {
  key: string;
  description: string;
}

const SHORTCUT_GROUPS: Record<string, ShortcutEntry[]> = {
  Navigation: [
    { key: '⌘K', description: 'Command palette' },
    { key: 'Esc', description: 'Close modals' },
    { key: '?', description: 'Show shortcuts' },
  ],
  View: [
    { key: 'W', description: 'Toggle wireframe' },
    { key: '1', description: 'Front view' },
    { key: '2', description: 'Back view' },
    { key: '3', description: 'Left view' },
    { key: '4', description: 'Right view' },
    { key: '5', description: 'Top view' },
    { key: '6', description: 'Bottom view' },
    { key: '0', description: 'Isometric view' },
  ],
  Tools: [
    { key: 'X', description: 'Cross-section' },
    { key: 'M', description: 'Measure' },
    { key: 'S', description: 'Screenshot' },
    { key: 'R', description: 'Auto-rotate' },
    { key: 'F', description: 'Fullscreen' },
  ],
};

export function KeyboardShortcutsHelp({ isOpen, onClose }: KeyboardShortcutsHelpProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[100] flex items-center justify-center"
          onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />

          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.15 }}
            className="relative w-[600px] rounded-2xl glass-strong border border-[var(--border-default)] shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)]">
              <h2
                className="text-base font-semibold text-[var(--text-primary)]"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                Keyboard Shortcuts
              </h2>
              <button
                onClick={onClose}
                className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.05] rounded-lg transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Shortcuts grid */}
            <div className="p-6 grid grid-cols-3 gap-6">
              {Object.entries(SHORTCUT_GROUPS).map(([group, shortcuts]) => (
                <div key={group}>
                  <h3
                    className="text-[10px] text-[var(--text-subtle)] uppercase tracking-wider font-semibold mb-3"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    {group}
                  </h3>
                  <div className="space-y-2">
                    {shortcuts.map((s) => (
                      <div key={s.key} className="flex items-center justify-between gap-3">
                        <kbd
                          className="inline-flex items-center justify-center min-w-[28px] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] bg-[var(--bg-elevated)] rounded border border-[var(--border-subtle)]"
                          style={{ fontFamily: 'var(--font-mono)' }}
                        >
                          {s.key}
                        </kbd>
                        <span className="text-xs text-[var(--text-muted)] flex-1 text-right">
                          {s.description}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Footer hint */}
            <div className="px-6 py-3 border-t border-[var(--border-subtle)] text-center">
              <span className="text-[10px] text-[var(--text-subtle)]" style={{ fontFamily: 'var(--font-mono)' }}>
                Shortcuts work when not focused on text inputs
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
