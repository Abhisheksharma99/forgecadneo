/**
 * EditorWalkthrough — Step-by-step guided tour of the Model Editor.
 * Highlights key UI areas with a spotlight overlay and descriptive tooltips.
 * Auto-shows on first visit (localStorage), can be restarted from the header.
 */
import { useState, useEffect, useCallback, useMemo } from 'react';
import { X, ChevronLeft, ChevronRight, HelpCircle } from 'lucide-react';

const STORAGE_KEY = 'forgecad-walkthrough-seen';

export interface WalkthroughStep {
  /** CSS selector to highlight (or null for a centered welcome/finish card) */
  target: string | null;
  title: string;
  description: string;
  /** Which side of the target to place the tooltip */
  placement: 'top' | 'bottom' | 'left' | 'right' | 'center';
}

const DEFAULT_STEPS: WalkthroughStep[] = [
  {
    target: null,
    title: 'Welcome to the Model Editor',
    description:
      'This quick tour will walk you through the key features. You can restart it anytime from the help button in the header.',
    placement: 'center',
  },
  {
    target: '[data-tour="viewer"]',
    title: '3D Model Viewer',
    description:
      'Your generated 3D model appears here. Drag to rotate, scroll to zoom, and right-click to pan. Double-click to reset the view.',
    placement: 'right',
  },
  {
    target: '[data-tour="toolbar"]',
    title: 'Viewer Toolbar',
    description:
      'Switch between Solid, Wireframe, and X-Ray views. Toggle cross-sections, take measurements, show dimensions, capture screenshots, and more.',
    placement: 'bottom',
  },
  {
    target: '[data-tour="chat-tab"]',
    title: 'Chat Refinement',
    description:
      'Describe changes in plain language — "make the holes larger", "add fillets to all edges", "change height to 30mm". The AI will update your model instantly.',
    placement: 'left',
  },
  {
    target: '[data-tour="params-tab"]',
    title: 'Parameter Sliders',
    description:
      'Adjust numeric dimensions like width, height, bore diameter, and fillet radius with sliders. Click "Apply" to recompile the model with your changes.',
    placement: 'left',
  },
  {
    target: '[data-tour="code-tab"]',
    title: 'Code Editor',
    description:
      'View and edit the generated OpenSCAD code directly. Changes are compiled in real-time via WebAssembly — no server needed.',
    placement: 'left',
  },
  {
    target: '[data-tour="timeline"]',
    title: 'Version Timeline',
    description:
      'Every change creates a snapshot. Click any point on the timeline to instantly restore a previous version of your model.',
    placement: 'top',
  },
  {
    target: '[data-tour="export"]',
    title: 'Export Your Model',
    description:
      'Download your model as STL for 3D printing, STEP for CAD software, or SCAD source code. All formats are generated on-demand.',
    placement: 'bottom',
  },
  {
    target: null,
    title: 'You\'re all set!',
    description:
      'Start by chatting with the AI to refine your model, or adjust parameters with the sliders. You can restart this tour anytime from the help button.',
    placement: 'center',
  },
];

interface EditorWalkthroughProps {
  /** External control: if true, walkthrough is shown */
  isOpen: boolean;
  onClose: () => void;
  steps?: WalkthroughStep[];
}

function getTargetRect(selector: string | null): DOMRect | null {
  if (!selector) return null;
  const el = document.querySelector(selector);
  if (!el) return null;
  return el.getBoundingClientRect();
}

export default function EditorWalkthrough({
  isOpen,
  onClose,
  steps = DEFAULT_STEPS,
}: EditorWalkthroughProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);

  const step = steps[currentStep];

  // Measure target element position
  const measureTarget = useCallback(() => {
    if (!step) return;
    setTargetRect(getTargetRect(step.target));
  }, [step]);

  useEffect(() => {
    if (!isOpen) return;
    measureTarget();
    window.addEventListener('resize', measureTarget);
    window.addEventListener('scroll', measureTarget, true);
    return () => {
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('scroll', measureTarget, true);
    };
  }, [isOpen, measureTarget]);

  // Reset step when opening
  useEffect(() => {
    if (isOpen) setCurrentStep(0);
  }, [isOpen]);

  const handleNext = useCallback(() => {
    if (currentStep < steps.length - 1) {
      setCurrentStep((s) => s + 1);
    } else {
      onClose();
    }
  }, [currentStep, steps.length, onClose]);

  const handlePrev = useCallback(() => {
    if (currentStep > 0) setCurrentStep((s) => s - 1);
  }, [currentStep]);

  const handleSkip = useCallback(() => {
    onClose();
  }, [onClose]);

  // Tooltip position calculation
  const tooltipStyle = useMemo(() => {
    if (!step || step.placement === 'center' || !targetRect) {
      return {
        position: 'fixed' as const,
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
      };
    }

    const pad = 16;
    const style: React.CSSProperties = { position: 'fixed' };

    switch (step.placement) {
      case 'right':
        style.top = targetRect.top + targetRect.height / 2;
        style.left = targetRect.right + pad;
        style.transform = 'translateY(-50%)';
        break;
      case 'left':
        style.top = targetRect.top + targetRect.height / 2;
        style.right = window.innerWidth - targetRect.left + pad;
        style.transform = 'translateY(-50%)';
        break;
      case 'bottom':
        style.top = targetRect.bottom + pad;
        style.left = targetRect.left + targetRect.width / 2;
        style.transform = 'translateX(-50%)';
        break;
      case 'top':
        style.bottom = window.innerHeight - targetRect.top + pad;
        style.left = targetRect.left + targetRect.width / 2;
        style.transform = 'translateX(-50%)';
        break;
    }

    return style;
  }, [step, targetRect]);

  // Spotlight clip path
  const spotlightPath = useMemo(() => {
    if (!targetRect || step?.placement === 'center') return undefined;
    const pad = 8;
    const r = 12;
    const x = targetRect.left - pad;
    const y = targetRect.top - pad;
    const w = targetRect.width + pad * 2;
    const h = targetRect.height + pad * 2;
    // Full-screen rect with a rounded-rect hole cut out
    return `
      M 0 0
      H ${window.innerWidth}
      V ${window.innerHeight}
      H 0
      Z
      M ${x + r} ${y}
      H ${x + w - r}
      Q ${x + w} ${y} ${x + w} ${y + r}
      V ${y + h - r}
      Q ${x + w} ${y + h} ${x + w - r} ${y + h}
      H ${x + r}
      Q ${x} ${y + h} ${x} ${y + h - r}
      V ${y + r}
      Q ${x} ${y} ${x + r} ${y}
      Z
    `;
  }, [targetRect, step]);

  if (!isOpen || !step) return null;

  const isFirst = currentStep === 0;
  const isLast = currentStep === steps.length - 1;

  return (
    <div className="fixed inset-0 z-[200]" style={{ pointerEvents: 'auto' }}>
      {/* Dark overlay with spotlight cutout */}
      <svg
        className="absolute inset-0 w-full h-full"
        style={{ pointerEvents: 'none' }}
      >
        <path
          d={spotlightPath || `M 0 0 H ${window.innerWidth} V ${window.innerHeight} H 0 Z`}
          fill="rgba(0,0,0,0.65)"
          fillRule="evenodd"
        />
      </svg>

      {/* Click-away dismisses (but not on the tooltip) */}
      <div className="absolute inset-0" onClick={handleSkip} />

      {/* Tooltip card */}
      <div
        style={tooltipStyle}
        className="z-[201] w-[340px] max-w-[calc(100vw-32px)] rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5">
          {/* Step indicator */}
          <div className="flex items-center justify-between mb-3">
            <span
              className="text-[10px] font-semibold text-[var(--accent)] uppercase tracking-wider"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              Step {currentStep + 1} of {steps.length}
            </span>
            <button
              onClick={handleSkip}
              className="p-1 text-[var(--text-subtle)] hover:text-[var(--text-secondary)] rounded transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <h3
            className="text-base font-bold text-[var(--text-primary)] mb-2"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            {step.title}
          </h3>
          <p className="text-sm text-[var(--text-muted)] leading-relaxed">
            {step.description}
          </p>
        </div>

        {/* Navigation */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-[var(--border-subtle)]">
          <button
            onClick={handleSkip}
            className="text-xs text-[var(--text-subtle)] hover:text-[var(--text-secondary)] transition-colors"
          >
            Skip tour
          </button>
          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                onClick={handlePrev}
                className="flex items-center gap-1 px-3 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-lg transition-colors"
              >
                <ChevronLeft className="w-3 h-3" />
                Back
              </button>
            )}
            <button
              onClick={handleNext}
              className="flex items-center gap-1 px-4 py-1.5 text-xs font-semibold text-[var(--bg-root)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-lg transition-colors shadow-sm"
              style={{ fontFamily: 'var(--font-heading)' }}
            >
              {isLast ? 'Finish' : 'Next'}
              {!isLast && <ChevronRight className="w-3 h-3" />}
            </button>
          </div>
        </div>

        {/* Progress dots */}
        <div className="flex justify-center gap-1.5 pb-4">
          {steps.map((_, i) => (
            <div
              key={i}
              className={`w-1.5 h-1.5 rounded-full transition-colors ${
                i === currentStep
                  ? 'bg-[var(--accent)]'
                  : i < currentStep
                    ? 'bg-[var(--accent)]/40'
                    : 'bg-[var(--border-subtle)]'
              }`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Hook to manage walkthrough visibility with localStorage persistence */
export function useWalkthrough() {
  const [isOpen, setIsOpen] = useState(false);

  // Auto-show on first visit
  useEffect(() => {
    const seen = localStorage.getItem(STORAGE_KEY);
    if (!seen) {
      // Small delay so the editor has time to mount its elements
      const timer = setTimeout(() => setIsOpen(true), 1500);
      return () => clearTimeout(timer);
    }
  }, []);

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => {
    setIsOpen(false);
    localStorage.setItem(STORAGE_KEY, 'true');
  }, []);

  return { isOpen, open, close };
}

/** Small help button to restart the tour */
export function WalkthroughTrigger({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="p-2 text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/10 rounded-lg transition-colors"
      title="Restart editor tour"
    >
      <HelpCircle className="w-4 h-4" />
    </button>
  );
}
