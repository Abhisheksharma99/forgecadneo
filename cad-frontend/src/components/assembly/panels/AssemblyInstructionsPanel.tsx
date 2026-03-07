/**
 * AssemblyInstructionsPanel -- LEGO/IKEA-style step-by-step assembly instructions.
 *
 * Major differentiator: no competitor offers guided, visual assembly instructions
 * auto-generated from AI code.
 *
 * Features:
 * - Full-screen overlay mode (glassmorphic dark backdrop)
 * - Step-by-step cards: step number, parts added, color swatches, description
 * - Previous/Next navigation buttons
 * - Current step indicator ("Step 2 of 5")
 * - Progress bar across the top
 * - "View in 3D" button per step (sets playback time + explode progress)
 * - Keyboard navigation: Left/Right arrows, Escape to close
 * - Syncs 3D view: sets explode progress so only parts up to current step are assembled
 */
import { useMemo, useState, useCallback, useEffect, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  X,
  Box,
  Eye,
  Layers,
} from 'lucide-react';
import { useAssemblyStore } from '../useAssemblyStore';
import type { AssemblyPart } from '../../../types/assembly';

// ---- Types ----

interface InstructionStep {
  /** Step number (1-based for display) */
  stepNumber: number;
  /** Assembly step index (0-based, from part data) */
  assemblyStep: number;
  /** Parts added in this step */
  parts: AssemblyPart[];
  /** Auto-generated description */
  description: string;
  /** All parts that should be visible (accumulated up to this step) */
  accumulatedPartIds: string[];
}

// ---- Helpers ----

/** Generate a human-readable description for an assembly step. */
function generateStepDescription(
  stepParts: AssemblyPart[],
  previousParts: AssemblyPart[],
): string {
  const partNames = stepParts.map((p) => p.name);

  if (previousParts.length === 0) {
    if (partNames.length === 1) {
      return `Start with ${partNames[0]} as the base component`;
    }
    return `Begin assembly with ${partNames.join(' and ')}`;
  }

  if (partNames.length === 1) {
    const lastPartName = previousParts[previousParts.length - 1]?.name || 'the assembly';
    return `Attach ${partNames[0]} to ${lastPartName}`;
  }

  return `Add ${partNames.join(', ')} to the assembly`;
}

// ---- Component ----

interface AssemblyInstructionsPanelProps {
  onClose: () => void;
}

export function AssemblyInstructionsPanel({ onClose }: AssemblyInstructionsPanelProps) {
  const parts = useAssemblyStore((s) => s.parts);
  const setPlaybackTime = useAssemblyStore((s) => s.setPlaybackTime);
  const setExplodeProgress = useAssemblyStore((s) => s.setExplodeProgress);
  const totalDuration = useAssemblyStore((s) => s.totalDuration);
  const setSelectedPart = useAssemblyStore((s) => s.setSelectedPart);
  const pause = useAssemblyStore((s) => s.pause);

  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);

  // ---- Build instruction steps from parts grouped by assemblyStep ----
  const steps: InstructionStep[] = useMemo(() => {
    if (parts.length === 0) return [];

    // Group parts by assembly step
    const stepMap = new Map<number, AssemblyPart[]>();
    for (const part of parts) {
      const existing = stepMap.get(part.assemblyStep);
      if (existing) {
        existing.push(part);
      } else {
        stepMap.set(part.assemblyStep, [part]);
      }
    }

    // Sort step keys
    const sortedSteps = Array.from(stepMap.keys()).sort((a, b) => a - b);

    // Build accumulated instruction steps
    const accumulatedIds: string[] = [];
    const previousParts: AssemblyPart[] = [];

    return sortedSteps.map((assemblyStep, idx) => {
      const stepParts = stepMap.get(assemblyStep) || [];
      const description = generateStepDescription(stepParts, [...previousParts]);

      // Accumulate part IDs up to this step
      for (const p of stepParts) {
        accumulatedIds.push(p.id);
      }

      const step: InstructionStep = {
        stepNumber: idx + 1,
        assemblyStep,
        parts: stepParts,
        description,
        accumulatedPartIds: [...accumulatedIds],
      };

      previousParts.push(...stepParts);
      return step;
    });
  }, [parts]);

  const totalSteps = steps.length;
  const currentStep = steps[currentStepIndex] ?? null;

  // ---- Navigation ----
  const goToStep = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(index, totalSteps - 1));
      setCurrentStepIndex(clamped);
    },
    [totalSteps],
  );

  const goNext = useCallback(() => {
    goToStep(currentStepIndex + 1);
  }, [currentStepIndex, goToStep]);

  const goPrevious = useCallback(() => {
    goToStep(currentStepIndex - 1);
  }, [currentStepIndex, goToStep]);

  // ---- Sync 3D view when step changes ----
  useEffect(() => {
    if (!currentStep || totalSteps === 0) return;

    // Pause playback so the user views the static step
    pause();

    // Calculate explode progress so that parts up to the current step are assembled
    // and later parts are still exploded out.
    // explodeProgress: 0 = fully assembled, 1 = fully exploded
    // At step 1 (first), most of the assembly is still exploded.
    // At the last step, everything is assembled.
    const assemblyProgress = totalSteps > 1 ? currentStepIndex / (totalSteps - 1) : 1;
    const explode = 1 - assemblyProgress;
    setExplodeProgress(explode);

    // Sync playback time proportionally
    const time = assemblyProgress * totalDuration;
    setPlaybackTime(time);

    // Select the first part of the current step for highlighting
    if (currentStep.parts.length > 0) {
      setSelectedPart(currentStep.parts[0].id);
    }
  }, [currentStepIndex, currentStep, totalSteps, totalDuration, pause, setExplodeProgress, setPlaybackTime, setSelectedPart]);

  // ---- Keyboard navigation ----
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      switch (e.key) {
        case 'ArrowRight':
        case 'ArrowDown':
          e.preventDefault();
          goNext();
          break;
        case 'ArrowLeft':
        case 'ArrowUp':
          e.preventDefault();
          goPrevious();
          break;
        case 'Escape':
          e.preventDefault();
          onClose();
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [goNext, goPrevious, onClose]);

  // ---- Focus panel on mount for keyboard events ----
  useEffect(() => {
    panelRef.current?.focus();
  }, []);

  // ---- View in 3D: jump to this step's time window ----
  const handleViewIn3D = useCallback(
    (step: InstructionStep) => {
      pause();
      const assemblyProgress = totalSteps > 1 ? (step.stepNumber - 1) / (totalSteps - 1) : 1;
      setExplodeProgress(1 - assemblyProgress);
      setPlaybackTime(assemblyProgress * totalDuration);
      if (step.parts.length > 0) {
        setSelectedPart(step.parts[0].id);
      }
    },
    [totalSteps, totalDuration, pause, setExplodeProgress, setPlaybackTime, setSelectedPart],
  );

  // ---- Progress percentage ----
  const progressPercent = totalSteps > 1 ? ((currentStepIndex) / (totalSteps - 1)) * 100 : 100;

  if (totalSteps === 0) {
    return (
      <div
        ref={panelRef}
        tabIndex={-1}
        className="fixed inset-0 z-[50] flex items-center justify-center outline-none"
        style={{ background: 'rgba(0, 0, 0, 0.75)', backdropFilter: 'blur(8px)' }}
      >
        <div className="glass-strong rounded-2xl border border-[var(--border-default)] shadow-2xl p-8 max-w-md text-center">
          <Layers className="w-10 h-10 text-[var(--text-muted)] mx-auto mb-3" />
          <p className="text-sm text-[var(--text-secondary)] mb-4">
            No assembly steps found. Add parts with different assembly step values to generate instructions.
          </p>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-[var(--accent-muted)] text-[var(--accent)] hover:bg-[var(--accent)]/30 transition-all text-sm"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      className="fixed inset-0 z-[50] flex flex-col items-center justify-center outline-none"
      style={{ background: 'rgba(0, 0, 0, 0.75)', backdropFilter: 'blur(8px)' }}
    >
      {/* Progress bar across the top */}
      <div className="absolute top-0 left-0 right-0 h-1 bg-white/[0.05]">
        <div
          className="h-full bg-[var(--accent)] transition-all duration-500 ease-out"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Close button */}
      <button
        onClick={onClose}
        className="absolute top-4 right-4 p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/[0.05] transition-all z-10"
        title="Close (Esc)"
      >
        <X className="w-5 h-5" />
      </button>

      {/* Step counter in top-left */}
      <div className="absolute top-4 left-4 flex items-center gap-2">
        <Layers className="w-4 h-4 text-[var(--accent)]" />
        <span
          className="text-sm text-[var(--text-secondary)]"
          style={{ fontFamily: 'var(--font-heading)' }}
        >
          Assembly Instructions
        </span>
      </div>

      {/* Main step card */}
      <div className="glass-strong rounded-2xl border border-[var(--border-default)] shadow-2xl w-[90vw] max-w-2xl max-h-[70vh] overflow-hidden flex flex-col">
        {/* Step header */}
        <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div className="flex items-center gap-4">
            {/* Large step number */}
            <div className="w-12 h-12 rounded-xl bg-[var(--accent-muted)] flex items-center justify-center shrink-0">
              <span
                className="text-xl font-bold text-[var(--accent)]"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                {currentStep?.stepNumber}
              </span>
            </div>
            <div>
              <span
                className="text-xs text-[var(--text-muted)] uppercase tracking-wider block"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                Step {currentStep?.stepNumber} of {totalSteps}
              </span>
              <p
                className="text-sm text-[var(--text-primary)] mt-0.5"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                {currentStep?.description}
              </p>
            </div>
          </div>

          {/* View in 3D button */}
          {currentStep && (
            <button
              onClick={() => handleViewIn3D(currentStep)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] text-[var(--accent)] bg-[var(--accent-muted)] hover:bg-[var(--accent)]/30 transition-all shrink-0"
              style={{ fontFamily: 'var(--font-mono)' }}
              title="Sync 3D view to this step"
            >
              <Eye className="w-3.5 h-3.5" />
              View in 3D
            </button>
          )}
        </div>

        {/* Parts list for this step */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          <span
            className="text-[10px] text-[var(--text-subtle)] uppercase tracking-wider block mb-3"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            Parts in this step ({currentStep?.parts.length})
          </span>

          <div className="grid gap-2">
            {currentStep?.parts.map((part) => (
              <div
                key={part.id}
                onClick={() => setSelectedPart(part.id)}
                className="flex items-center gap-3 px-3 py-2.5 rounded-lg bg-white/[0.03] border border-[var(--border-subtle)]/50 hover:border-[var(--accent)]/30 cursor-pointer transition-all group"
              >
                {/* Color swatch */}
                <div
                  className="w-8 h-8 rounded-lg border border-white/10 shrink-0 flex items-center justify-center"
                  style={{ backgroundColor: part.color || '#888888' }}
                >
                  <Box className="w-4 h-4 text-white/60" />
                </div>

                {/* Part info */}
                <div className="flex-1 min-w-0">
                  <span className="text-[12px] text-[var(--text-primary)] block truncate">
                    {part.name}
                  </span>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span
                      className="text-[9px] text-[var(--text-muted)]"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      ID: {part.id}
                    </span>
                    <span
                      className="text-[9px] text-[var(--text-muted)]"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      {part.color || '#888888'}
                    </span>
                  </div>
                </div>

                {/* Position info */}
                <div className="text-right shrink-0">
                  <span
                    className="text-[9px] text-[var(--text-muted)] block"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    [{part.assembledPosition.map((v) => v.toFixed(1)).join(', ')}]
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Accumulated parts summary */}
          {currentStep && currentStep.stepNumber > 1 && (
            <div className="mt-4 pt-3 border-t border-[var(--border-subtle)]/50">
              <span
                className="text-[10px] text-[var(--text-subtle)] uppercase tracking-wider block mb-1"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                Assembly progress
              </span>
              <span
                className="text-[11px] text-[var(--text-muted)]"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                {currentStep.accumulatedPartIds.length} of {parts.length} parts placed
              </span>
            </div>
          )}
        </div>

        {/* Step dots / mini progress */}
        <div className="px-6 py-2 border-t border-[var(--border-subtle)]/50 flex items-center justify-center gap-1.5">
          {steps.map((step, idx) => (
            <button
              key={step.assemblyStep}
              onClick={() => goToStep(idx)}
              className={`w-2 h-2 rounded-full transition-all duration-300 ${
                idx === currentStepIndex
                  ? 'bg-[var(--accent)] w-6'
                  : idx < currentStepIndex
                    ? 'bg-[var(--accent)]/40 hover:bg-[var(--accent)]/60'
                    : 'bg-white/[0.1] hover:bg-white/[0.2]'
              }`}
              title={`Step ${step.stepNumber}`}
            />
          ))}
        </div>

        {/* Navigation footer */}
        <div className="px-6 py-3 border-t border-[var(--border-subtle)] flex items-center justify-between">
          <button
            onClick={goPrevious}
            disabled={currentStepIndex === 0}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm transition-all ${
              currentStepIndex === 0
                ? 'text-[var(--text-muted)]/40 cursor-not-allowed'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.05]'
            }`}
          >
            <ChevronLeft className="w-4 h-4" />
            <span style={{ fontFamily: 'var(--font-heading)' }}>Previous</span>
          </button>

          <span
            className="text-[11px] text-[var(--text-muted)]"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            {currentStepIndex + 1} / {totalSteps}
          </span>

          <button
            onClick={goNext}
            disabled={currentStepIndex === totalSteps - 1}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm transition-all ${
              currentStepIndex === totalSteps - 1
                ? 'text-[var(--text-muted)]/40 cursor-not-allowed'
                : 'text-[var(--accent)] bg-[var(--accent-muted)] hover:bg-[var(--accent)]/30'
            }`}
          >
            <span style={{ fontFamily: 'var(--font-heading)' }}>
              {currentStepIndex === totalSteps - 1 ? 'Done' : 'Next'}
            </span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Keyboard hint */}
      <div className="mt-4 flex items-center gap-3">
        <KbdHint keys={['Left arrow']} label="Previous" />
        <KbdHint keys={['Right arrow']} label="Next" />
        <KbdHint keys={['Esc']} label="Close" />
      </div>
    </div>
  );
}

// ---- Keyboard shortcut hint ----

function KbdHint({ keys, label }: { keys: string[]; label: string }) {
  return (
    <div className="flex items-center gap-1.5">
      {keys.map((key) => (
        <kbd
          key={key}
          className="px-1.5 py-0.5 rounded bg-white/[0.07] border border-white/[0.1] text-[10px] text-[var(--text-muted)]"
          style={{ fontFamily: 'var(--font-mono)' }}
        >
          {key}
        </kbd>
      ))}
      <span className="text-[10px] text-[var(--text-muted)]">{label}</span>
    </div>
  );
}
