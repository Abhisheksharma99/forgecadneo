/**
 * VersionTimeline — Horizontal bar showing model version snapshots.
 * Sits at the bottom of the 3D viewer. Click dots to restore versions.
 */
import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Sparkles,
  MessageSquare,
  Sliders,
  Code2,
  Undo2,
} from 'lucide-react';
import { type ModelSnapshot } from '../store/workflowStore';

interface VersionTimelineProps {
  snapshots: ModelSnapshot[];
  currentIndex: number;
  onRestore: (index: number) => void;
}

const TRIGGER_ICONS: Record<ModelSnapshot['trigger'], typeof Sparkles> = {
  initial: Sparkles,
  chat: MessageSquare,
  parameter: Sliders,
  code_edit: Code2,
  undo: Undo2,
};

function relativeTime(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}

export function VersionTimeline({ snapshots, currentIndex, onRestore }: VersionTimelineProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const total = snapshots.length;
  const progress = total > 1 ? currentIndex / (total - 1) : 0;

  return (
    <div className="absolute bottom-0 left-0 right-0 h-12 z-10 glass border-t border-[var(--border-subtle)] flex items-center px-4 gap-3">
      {/* Timeline track */}
      <div className="flex-1 relative h-1.5">
        {/* Background track */}
        <div className="absolute inset-0 rounded-full bg-[var(--bg-elevated)]" />

        {/* Progress fill */}
        <div
          className="absolute top-0 left-0 h-full rounded-full bg-[var(--accent)]/30 transition-all duration-200"
          style={{ width: `${progress * 100}%` }}
        />

        {/* Dots */}
        {snapshots.map((snapshot, i) => {
          const left = total > 1 ? (i / (total - 1)) * 100 : 50;
          const isCurrent = i === currentIndex;
          const isPast = i < currentIndex;
          const Icon = TRIGGER_ICONS[snapshot.trigger];

          return (
            <div
              key={snapshot.id}
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2"
              style={{ left: `${left}%` }}
            >
              {/* Tooltip */}
              {hoveredIndex === i && (
                <motion.div
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="absolute bottom-full mb-3 left-1/2 -translate-x-1/2 pointer-events-none"
                >
                  <div className="glass px-3 py-2 rounded-lg border border-[var(--border-subtle)] shadow-lg whitespace-nowrap text-center">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <Icon className="w-3 h-3 text-[var(--accent)]" />
                      <span className="text-[11px] text-[var(--text-primary)]">
                        {snapshot.label.length > 30 ? snapshot.label.slice(0, 30) + '...' : snapshot.label}
                      </span>
                    </div>
                    <span className="text-[10px] text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                      {relativeTime(snapshot.timestamp)}
                    </span>
                  </div>
                </motion.div>
              )}

              {/* Dot — wrapped in 32x32 touch target */}
              <button
                onClick={() => onRestore(i)}
                onMouseEnter={() => setHoveredIndex(i)}
                onMouseLeave={() => setHoveredIndex(null)}
                className="w-8 h-8 flex items-center justify-center"
              >
                <span className={`block rounded-full transition-all duration-150 ${
                  isCurrent
                    ? 'w-3.5 h-3.5 bg-[var(--accent)] shadow-lg shadow-[var(--accent-glow)]'
                    : isPast
                      ? 'w-2.5 h-2.5 bg-[var(--text-muted)] hover:bg-[var(--text-secondary)]'
                      : 'w-2.5 h-2.5 border-2 border-[var(--text-subtle)] bg-transparent hover:border-[var(--text-muted)]'
                }`} />
              </button>
            </div>
          );
        })}
      </div>

      {/* Counter */}
      <span className="text-[11px] text-[var(--text-muted)] tabular-nums flex-shrink-0" style={{ fontFamily: 'var(--font-mono)' }}>
        {currentIndex + 1} / {total}
      </span>
    </div>
  );
}
