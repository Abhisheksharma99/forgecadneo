/**
 * Credit balance pill shown in the dashboard header
 */
import { Coins } from 'lucide-react';
import { useCreditBalance } from '../hooks/useQueries';

export function CreditBadge() {
  const { data: balance, isLoading } = useCreditBalance();

  if (isLoading || !balance) return null;

  const isEnterprise = balance.subscription_tier === 'enterprise';
  // Never display negative credits — clamp to 0
  const remaining = isEnterprise ? null : Math.max(0, balance.remaining);
  const isLow = !isEnterprise && remaining !== null && remaining <= 1;

  const tierLabel = balance.subscription_tier !== 'free' ? balance.tier_label : null;

  return (
    <div
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
        isLow
          ? 'bg-[var(--error)]/10 border-[var(--error)]/20 text-[var(--error)]'
          : 'bg-[var(--accent-subtle)] border-[var(--accent)]/15 text-[var(--accent)]'
      }`}
      style={{ fontFamily: 'var(--font-mono)' }}
      title={
        isEnterprise
          ? 'Enterprise — unlimited credits'
          : `${remaining} credits remaining out of ${balance.total_credits}`
      }
    >
      <Coins className="w-3 h-3" />
      {tierLabel && <span>{tierLabel}</span>}
      {tierLabel && <span className="opacity-40">·</span>}
      {isEnterprise ? '∞' : remaining}
    </div>
  );
}
