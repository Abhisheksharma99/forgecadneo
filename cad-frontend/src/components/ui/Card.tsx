/**
 * Card — Obsidian Forge design system
 */
import { motion } from 'framer-motion';
import clsx from 'clsx';

interface CardProps {
  children: React.ReactNode;
  className?: string;
  hover?: boolean;
  gradient?: boolean;
  onClick?: () => void;
}

export const Card: React.FC<CardProps> = ({
  children,
  className,
  hover = false,
  gradient = false,
  onClick,
}) => {
  return (
    <motion.div
      className={clsx(
        'rounded-2xl transition-all duration-300',
        {
          'bg-[var(--bg-surface)]/60 border border-[var(--border-subtle)] backdrop-blur-sm': !gradient,
          'bg-gradient-to-br from-[var(--accent-subtle)] via-[var(--bg-surface)] to-[var(--bg-surface)] border border-[var(--accent)]/10':
            gradient,
          'hover:shadow-xl hover:shadow-black/20 hover:scale-[1.01] hover:border-[var(--border-default)]': hover,
          'cursor-pointer': !!onClick,
        },
        className
      )}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      onClick={onClick}
    >
      {children}
    </motion.div>
  );
};
