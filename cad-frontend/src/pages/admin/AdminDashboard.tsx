/**
 * Admin dashboard — stat cards overview
 */
import { useState, useEffect } from 'react';
import { Users, CheckCircle, Coins, Layers } from 'lucide-react';
import { adminAPI, type AdminStats } from '../../api/admin';

export default function AdminDashboard() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    adminAPI.getStats().then(setStats).finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-xl font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
          Dashboard
        </h1>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const cards = [
    { label: 'Total Users', value: stats?.total_users ?? 0, icon: Users, color: 'text-blue-400' },
    { label: 'Verified', value: stats?.verified_users ?? 0, icon: CheckCircle, color: 'text-[var(--success)]' },
    { label: 'Credits Granted', value: stats?.total_credits_granted ?? 0, icon: Coins, color: 'text-[var(--accent)]' },
    { label: 'Credits Used', value: stats?.total_credits_used ?? 0, icon: Layers, color: 'text-[var(--warning)]' },
  ];

  return (
    <div className="space-y-6 md:space-y-8">
      <h1 className="text-lg md:text-xl font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
        Dashboard
      </h1>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map(({ label, value, icon: Icon, color }) => (
          <div
            key={label}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-5"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>
                {label}
              </span>
              <Icon className={`w-4 h-4 ${color}`} />
            </div>
            <p className="text-2xl font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
              {value.toLocaleString()}
            </p>
          </div>
        ))}
      </div>

      {/* Tier breakdown */}
      {stats?.tier_breakdown && Object.keys(stats.tier_breakdown).length > 0 && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-4 md:p-6">
          <h2 className="text-sm font-semibold text-[var(--text-secondary)] mb-3 md:mb-4" style={{ fontFamily: 'var(--font-heading)' }}>
            Users by Tier
          </h2>
          <div className="flex flex-wrap gap-3 md:gap-6">
            {Object.entries(stats.tier_breakdown).map(([tier, count]) => (
              <div key={tier} className="flex items-center gap-2">
                <span className="inline-block px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[var(--bg-elevated)] text-[var(--text-muted)] uppercase" style={{ fontFamily: 'var(--font-mono)' }}>
                  {tier}
                </span>
                <span className="text-sm font-bold text-[var(--text-primary)]">{count}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
