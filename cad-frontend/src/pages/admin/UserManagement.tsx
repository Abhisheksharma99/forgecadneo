/**
 * Admin user management — searchable table (desktop) / cards (mobile)
 * with tier/status/credit controls
 */
import { useState, useEffect, useCallback } from 'react';
import { Search, RefreshCw, Shield, ShieldOff, UserCheck, UserX, Coins } from 'lucide-react';
import { adminAPI, type AdminUser } from '../../api/admin';
import toast from 'react-hot-toast';

export default function UserManagement() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState('');
  const [grantModal, setGrantModal] = useState<{ userId: string; username: string } | null>(null);
  const [grantAmount, setGrantAmount] = useState(10);
  const [grantDesc, setGrantDesc] = useState('');

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminAPI.getUsers({ search: search || undefined, tier: tierFilter || undefined });
      setUsers(data);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [search, tierFilter]);

  useEffect(() => {
    const timer = setTimeout(fetchUsers, 300);
    return () => clearTimeout(timer);
  }, [fetchUsers]);

  const handleTierChange = async (userId: string, tier: string) => {
    try {
      await adminAPI.updateTier(userId, tier);
      toast.success(`Tier updated to ${tier}`);
      fetchUsers();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleToggleStatus = async (userId: string, current: boolean) => {
    try {
      await adminAPI.toggleStatus(userId, !current);
      toast.success(`User ${!current ? 'enabled' : 'disabled'}`);
      fetchUsers();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleToggleAdmin = async (userId: string, current: boolean) => {
    try {
      await adminAPI.toggleAdmin(userId, !current);
      toast.success(`Admin ${!current ? 'granted' : 'revoked'}`);
      fetchUsers();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleGrantCredits = async () => {
    if (!grantModal) return;
    try {
      await adminAPI.grantCredits(grantModal.userId, grantAmount, grantDesc || undefined);
      toast.success(`Granted ${grantAmount} credits`);
      setGrantModal(null);
      setGrantAmount(10);
      setGrantDesc('');
      fetchUsers();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-lg md:text-xl font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
          User Management
        </h1>
        <button onClick={fetchUsers} className="p-2 text-[var(--text-muted)] hover:text-[var(--text-secondary)] rounded-lg transition-colors">
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-subtle)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by email or username..."
            className="w-full pl-10 pr-4 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)]"
          />
        </div>
        <select
          value={tierFilter}
          onChange={(e) => setTierFilter(e.target.value)}
          className="px-4 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-focus)]"
        >
          <option value="">All tiers</option>
          <option value="free">Free</option>
          <option value="pro">Pro</option>
          <option value="enterprise">Enterprise</option>
        </select>
      </div>

      {/* Desktop table */}
      <div className="hidden md:block rounded-xl border border-[var(--border-subtle)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[var(--bg-elevated)] border-b border-[var(--border-subtle)]">
                <th className="text-left px-4 py-3 text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>User</th>
                <th className="text-left px-4 py-3 text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>Status</th>
                <th className="text-left px-4 py-3 text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>Tier</th>
                <th className="text-left px-4 py-3 text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>Credits</th>
                <th className="text-right px-4 py-3 text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {loading ? (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-[var(--text-muted)]">Loading...</td></tr>
              ) : users.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-[var(--text-muted)]">No users found</td></tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="px-4 py-3">
                      <div>
                        <span className="font-medium text-[var(--text-primary)]">{u.username}</span>
                        {u.is_admin && <span className="ml-1.5 text-[9px] font-bold text-[var(--accent)] bg-[var(--accent-subtle)] px-1.5 py-0.5 rounded">ADMIN</span>}
                      </div>
                      <span className="text-xs text-[var(--text-muted)]">{u.email}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className={`inline-block w-1.5 h-1.5 rounded-full ${u.is_active ? 'bg-[var(--success)]' : 'bg-[var(--error)]'}`} />
                        <span className="text-xs text-[var(--text-muted)]">
                          {u.is_active ? 'Active' : 'Disabled'}
                          {u.is_verified ? '' : ' · Unverified'}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={u.subscription_tier}
                        onChange={(e) => handleTierChange(u.id, e.target.value)}
                        className="px-2 py-1 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg text-xs text-[var(--text-secondary)] focus:outline-none"
                      >
                        <option value="free">Free</option>
                        <option value="pro">Pro</option>
                        <option value="enterprise">Enterprise</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs font-mono text-[var(--text-secondary)]">
                        {u.remaining_credits} / {u.total_credits}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => setGrantModal({ userId: u.id, username: u.username })}
                          className="p-1.5 text-[var(--text-subtle)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/10 rounded-lg transition-colors"
                          title="Grant credits"
                        >
                          <Coins className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleToggleStatus(u.id, u.is_active)}
                          className="p-1.5 text-[var(--text-subtle)] hover:text-[var(--warning)] hover:bg-[var(--warning)]/10 rounded-lg transition-colors"
                          title={u.is_active ? 'Disable user' : 'Enable user'}
                        >
                          {u.is_active ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          onClick={() => handleToggleAdmin(u.id, u.is_admin)}
                          className="p-1.5 text-[var(--text-subtle)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/10 rounded-lg transition-colors"
                          title={u.is_admin ? 'Revoke admin' : 'Grant admin'}
                        >
                          {u.is_admin ? <ShieldOff className="w-3.5 h-3.5" /> : <Shield className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile card list */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <div className="py-8 text-center text-sm text-[var(--text-muted)]">Loading...</div>
        ) : users.length === 0 ? (
          <div className="py-8 text-center text-sm text-[var(--text-muted)]">No users found</div>
        ) : (
          users.map((u) => (
            <div
              key={u.id}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-4 space-y-3"
            >
              {/* User info row */}
              <div className="flex items-start justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-medium text-sm text-[var(--text-primary)] truncate">{u.username}</span>
                    {u.is_admin && <span className="text-[9px] font-bold text-[var(--accent)] bg-[var(--accent-subtle)] px-1.5 py-0.5 rounded flex-shrink-0">ADMIN</span>}
                  </div>
                  <span className="text-xs text-[var(--text-muted)] block truncate">{u.email}</span>
                </div>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <span className={`inline-block w-1.5 h-1.5 rounded-full ${u.is_active ? 'bg-[var(--success)]' : 'bg-[var(--error)]'}`} />
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {u.is_active ? 'Active' : 'Disabled'}
                  </span>
                </div>
              </div>

              {/* Tier + Credits row */}
              <div className="flex items-center justify-between gap-3">
                <select
                  value={u.subscription_tier}
                  onChange={(e) => handleTierChange(u.id, e.target.value)}
                  className="px-2.5 py-1.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg text-xs text-[var(--text-secondary)] focus:outline-none"
                >
                  <option value="free">Free</option>
                  <option value="pro">Pro</option>
                  <option value="enterprise">Enterprise</option>
                </select>
                <span className="text-xs font-mono text-[var(--text-secondary)]">
                  {u.remaining_credits} / {u.total_credits} credits
                </span>
              </div>

              {/* Actions row */}
              <div className="flex items-center gap-2 pt-1 border-t border-[var(--border-subtle)]">
                <button
                  onClick={() => setGrantModal({ userId: u.id, username: u.username })}
                  className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/10 rounded-lg transition-colors"
                >
                  <Coins className="w-3.5 h-3.5" />
                  Credits
                </button>
                <button
                  onClick={() => handleToggleStatus(u.id, u.is_active)}
                  className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--warning)] hover:bg-[var(--warning)]/10 rounded-lg transition-colors"
                >
                  {u.is_active ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                  {u.is_active ? 'Disable' : 'Enable'}
                </button>
                <button
                  onClick={() => handleToggleAdmin(u.id, u.is_admin)}
                  className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/10 rounded-lg transition-colors"
                >
                  {u.is_admin ? <ShieldOff className="w-3.5 h-3.5" /> : <Shield className="w-3.5 h-3.5" />}
                  {u.is_admin ? 'Revoke' : 'Admin'}
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Grant Credits Modal */}
      {grantModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setGrantModal(null)}>
          <div className="w-full max-w-sm mx-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-[var(--text-primary)] mb-4" style={{ fontFamily: 'var(--font-heading)' }}>
              Grant Credits to {grantModal.username}
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-1.5" style={{ fontFamily: 'var(--font-mono)' }}>Amount</label>
                <input
                  type="number"
                  value={grantAmount}
                  onChange={(e) => setGrantAmount(Number(e.target.value))}
                  min={1}
                  max={10000}
                  className="w-full px-4 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-focus)]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-1.5" style={{ fontFamily: 'var(--font-mono)' }}>Description (optional)</label>
                <input
                  type="text"
                  value={grantDesc}
                  onChange={(e) => setGrantDesc(e.target.value)}
                  placeholder="Reason for credit grant"
                  className="w-full px-4 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)]"
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => setGrantModal(null)}
                  className="flex-1 py-2.5 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-secondary)] font-medium rounded-xl transition-colors hover:bg-[var(--bg-card)]"
                >
                  Cancel
                </button>
                <button
                  onClick={handleGrantCredits}
                  className="flex-1 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  Grant {grantAmount} Credits
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
