/**
 * Admin dashboard — stat cards overview with quick links and system health
 */
import { useState, useEffect } from 'react';
import { Users, CheckCircle, Coins, Layers, Building2, FileText, Code, AlertTriangle, CreditCard } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { adminAPI, type AdminStats } from '../../api/admin';

export default function AdminDashboard() {
  const navigate = useNavigate();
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
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4, 5, 6, 7].map((i) => (
            <div key={i} className="h-28 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const cards = [
    { label: 'Total Users', value: stats?.total_users ?? 0, icon: Users, color: 'text-blue-400' },
    { label: 'Verified', value: stats?.verified_users ?? 0, icon: CheckCircle, color: 'text-[var(--success)]' },
    { label: 'Organizations', value: stats?.total_organizations ?? 0, icon: Building2, color: 'text-purple-400' },
    { label: 'Credits Granted', value: stats?.total_credits_granted ?? 0, icon: Coins, color: 'text-[var(--accent)]' },
    { label: 'Credits Used', value: stats?.total_credits_used ?? 0, icon: Layers, color: 'text-[var(--warning)]' },
    { label: 'Sessions', value: stats?.total_sessions ?? 0, icon: Code, color: 'text-cyan-400' },
    { label: 'Unresolved Errors', value: stats?.unresolved_errors ?? 0, icon: AlertTriangle, color: (stats?.unresolved_errors ?? 0) > 0 ? 'text-red-400' : 'text-[var(--success)]' },
  ];

  return (
    <div className="space-y-6 md:space-y-8">
      <h1 className="text-lg md:text-xl font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
        Dashboard
      </h1>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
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

      {/* Quick Links */}
      <div>
        <h2 className="text-sm font-semibold text-[var(--text-secondary)] mb-3" style={{ fontFamily: 'var(--font-heading)' }}>
          Quick Links
        </h2>
        <div className="flex gap-3 overflow-x-auto pb-1 md:grid md:grid-cols-4 md:overflow-visible">
          {([
            { label: 'Manage Users', path: '/admin/users', icon: Users },
            { label: 'Organizations', path: '/admin/organizations', icon: Building2 },
            { label: 'Credit Management', path: '/admin/credits', icon: Coins },
            { label: 'Payments', path: '/admin/payments', icon: CreditCard },
            { label: 'User Sessions', path: '/admin/sessions', icon: Code },
            { label: 'Error Logs', path: '/admin/errors', icon: AlertTriangle },
            { label: 'Activity Logs', path: '/admin/logs', icon: FileText },
          ] as const).map(({ label, path, icon: Icon }) => (
            <button
              key={path}
              onClick={() => navigate(path)}
              className="flex items-center gap-3 min-w-[160px] md:min-w-0 px-4 py-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-left transition-all hover:border-[var(--accent)]/40 hover:bg-[var(--accent)]/5 group"
            >
              <Icon className="w-4.5 h-4.5 text-[var(--text-muted)] group-hover:text-[var(--accent)] transition-colors flex-shrink-0" />
              <span className="text-sm font-medium text-[var(--text-secondary)] group-hover:text-[var(--accent)] transition-colors whitespace-nowrap">
                {label}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* System Health */}
      {stats && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-4 md:p-6">
          <h2 className="text-sm font-semibold text-[var(--text-secondary)] mb-4" style={{ fontFamily: 'var(--font-heading)' }}>
            System Health
          </h2>
          <div className="space-y-4">
            {(() => {
              const creditUtil = stats.total_credits_granted > 0
                ? Math.round((stats.total_credits_used / stats.total_credits_granted) * 100)
                : 0;
              const verificationRate = stats.total_users > 0
                ? Math.round((stats.verified_users / stats.total_users) * 100)
                : 0;
              const activeRate = stats.total_users > 0
                ? Math.round((stats.active_users / stats.total_users) * 100)
                : 0;

              const bars = [
                { label: 'Credit Utilization', value: creditUtil },
                { label: 'Verification Rate', value: verificationRate },
                { label: 'Active Rate', value: activeRate },
              ];

              return bars.map(({ label, value }) => (
                <div key={label}>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-medium text-[var(--text-muted)]">{label}</span>
                    <span className="text-xs font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-mono)' }}>
                      {value}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] transition-all duration-500"
                      style={{ width: `${Math.min(value, 100)}%` }}
                    />
                  </div>
                </div>
              ));
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
