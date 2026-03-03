/**
 * Credit balance pill shown in the dashboard header
 */
import { Coins } from 'lucide-react';
import { useCreditBalance } from '../hooks/useQueries';

export function CreditBadge() {
  const { data: balance, isLoading } = useCreditBalance();

  if (isLoading || !balance) return null;

  const isLow = balance.remaining <= 1;

  return (
    <div
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
        isLow
          ? 'bg-[var(--error)]/10 border-[var(--error)]/20 text-[var(--error)]'
          : 'bg-[var(--accent-subtle)] border-[var(--accent)]/15 text-[var(--accent)]'
      }`}
      style={{ fontFamily: 'var(--font-mono)' }}
      title={`${balance.remaining} credits remaining out of ${balance.total_credits}`}
    >
      <Coins className="w-3 h-3" />
      {balance.remaining}
    </div>
  );
}
