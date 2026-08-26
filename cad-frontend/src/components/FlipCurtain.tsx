/**
 * FlipCurtain — Full-viewport curtain transition for mode flipping.
 * Drops to cover the screen, triggers mode change at full cover, then lifts.
 * Respects prefers-reduced-motion (instant swap, no animation).
 * Blocked while busyCount > 0 (guarded in FlipToggle).
 */
import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAppModeStore, type AppMode } from '../store/appModeStore';
import { captureEvent } from '../lib/analytics';

// Preload the destination lazy chunk as the curtain starts dropping so the
// component is ready before the curtain lifts. Called inside the useEffect below.

interface FlipCurtainProps {
  targetMode: AppMode | null;
  onAnimationDone: () => void;
}

const HALF_DURATION = 0.45;

export function FlipCurtain({ targetMode, onAnimationDone }: FlipCurtainProps) {
  const setMode = useAppModeStore((s) => s.setMode);
  const currentMode = useAppModeStore((s) => s.mode);
  const [visible, setVisible] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'dropping' | 'lifting'>('idle');
  const hasSwappedRef = useRef(false);

  const prefersReduced =
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;

  useEffect(() => {
    if (!targetMode || targetMode === currentMode) return;

    if (prefersReduced) {
      setMode(targetMode);
      captureEvent('mode_flipped', { to: targetMode });
      onAnimationDone();
      return;
    }

    // Preload the destination chunk while curtain is dropping so it's ready when it lifts.
    if (targetMode === 'draft') {
      void import('../pages/DraftingWorkspace');
    } else {
      void import('../components/modern/PromptWorkspace');
    }

    hasSwappedRef.current = false;
    setVisible(true);
    setPhase('dropping');
  }, [targetMode]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDropComplete = () => {
    if (phase !== 'dropping' || !targetMode) return;
    if (!hasSwappedRef.current) {
      hasSwappedRef.current = true;
      setMode(targetMode);
      captureEvent('mode_flipped', { to: targetMode });
    }
    setPhase('lifting');
  };

  const handleLiftComplete = () => {
    if (phase !== 'lifting') return;
    setVisible(false);
    setPhase('idle');
    onAnimationDone();
  };

  // Shows the TARGET mode's accent before [data-mode] flips — uses the
  // mode-accent constants so palette changes propagate from index.css.
  const targetAccent = targetMode === 'draft' ? 'var(--accent-draft)' : 'var(--accent-forge)';
  const curtainColor = `color-mix(in srgb, ${targetAccent} 12%, transparent)`;
  const curtainBorder = targetAccent;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="flip-curtain"
          className="fixed inset-0 z-[9999] pointer-events-none"
          style={{ background: curtainColor, borderBottom: `2px solid ${curtainBorder}` }}
          initial={{ scaleY: 0, originY: 0 }}
          animate={phase === 'dropping' ? { scaleY: 1 } : { scaleY: 0, originY: 1 }}
          transition={{ duration: HALF_DURATION, ease: [0.4, 0, 0.2, 1] }}
          onAnimationComplete={phase === 'dropping' ? handleDropComplete : handleLiftComplete}
        />
      )}
    </AnimatePresence>
  );
}

// Singleton flip trigger — used by FlipToggle, CommandPalette, shortcut
type FlipCallback = (targetMode: AppMode) => void;
let _flipCallback: FlipCallback | null = null;

export function registerFlipCallback(cb: FlipCallback) {
  _flipCallback = cb;
}

export function triggerFlip(targetMode: AppMode) {
  _flipCallback?.(targetMode);
}
