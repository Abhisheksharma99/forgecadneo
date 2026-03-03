/**
 * Step Progress — Obsidian Forge design system
 * Responsive: on mobile shows compact circles with title only for current step,
 * on desktop shows full labels beneath each step.
 */
import { motion } from 'framer-motion';
import { Check } from 'lucide-react';
import clsx from 'clsx';

interface Step {
  number: number;
  title: string;
  description: string;
}

interface StepProgressProps {
  steps: Step[];
  currentStep: number;
}

export const StepProgress: React.FC<StepProgressProps> = ({ steps, currentStep }) => {
  return (
    <div className="w-full py-4 md:py-8">
      <div className="relative flex justify-between items-center">
        {/* Progress Line */}
        <div className="absolute top-3.5 md:top-5 left-0 right-0 h-[2px] bg-[var(--border-subtle)]">
          <motion.div
            className="h-full bg-gradient-to-r from-[var(--accent)] to-[var(--accent-hover)]"
            initial={{ width: 0 }}
            animate={{ width: `${((currentStep - 1) / (steps.length - 1)) * 100}%` }}
            transition={{ duration: 0.5, ease: 'easeInOut' }}
          />
        </div>

        {/* Steps */}
        {steps.map((step, index) => {
          const isCompleted = step.number < currentStep;
          const isCurrent = step.number === currentStep;
          const isPending = step.number > currentStep;

          return (
            <motion.div
              key={step.number}
              className="relative flex flex-col items-center z-10"
              initial={{ opacity: 0, y: -16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.08 }}
            >
              {/* Circle — smaller on mobile */}
              <motion.div
                className={clsx(
                  'w-7 h-7 md:w-10 md:h-10 rounded-lg md:rounded-xl flex items-center justify-center font-semibold transition-all duration-300',
                  {
                    'bg-[var(--accent)] text-[var(--bg-root)] shadow-lg shadow-[var(--accent-glow)]':
                      isCurrent,
                    'bg-[var(--success)] text-[var(--bg-root)]':
                      isCompleted,
                    'bg-[var(--bg-elevated)] text-[var(--text-subtle)] border border-[var(--border-subtle)]': isPending,
                  }
                )}
                whileHover={{ scale: 1.08 }}
                whileTap={{ scale: 0.95 }}
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                {isCompleted ? (
                  <motion.div
                    initial={{ scale: 0, rotate: -180 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: 'spring', stiffness: 200 }}
                  >
                    <Check className="w-3 h-3 md:w-4.5 md:h-4.5" />
                  </motion.div>
                ) : (
                  <span className="text-[10px] md:text-xs">{step.number}</span>
                )}
              </motion.div>

              {/* Step Info — hidden on mobile, shown on md+ */}
              <div className="hidden md:flex absolute top-14 flex-col items-center w-28">
                <p
                  className={clsx(
                    'text-xs font-semibold text-center transition-colors duration-300',
                    {
                      'text-[var(--accent)]': isCurrent,
                      'text-[var(--success)]': isCompleted,
                      'text-[var(--text-subtle)]': isPending,
                    }
                  )}
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  {step.title}
                </p>
                <p
                  className="text-[10px] text-[var(--text-subtle)] text-center mt-1"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {step.description}
                </p>
              </div>

              {/* Mobile: show short title only for current step */}
              {isCurrent && (
                <div className="md:hidden absolute top-9 flex flex-col items-center w-16">
                  <p
                    className="text-[10px] font-semibold text-center text-[var(--accent)] truncate w-full"
                    style={{ fontFamily: 'var(--font-heading)' }}
                  >
                    {step.title}
                  </p>
                </div>
              )}
            </motion.div>
          );
        })}
      </div>
    </div>
  );
};
