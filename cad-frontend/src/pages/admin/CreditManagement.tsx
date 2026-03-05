/**
 * Credit management — grant credits form + per-user transaction history
 */
import { useState, useEffect } from 'react';
import { Search, Coins, History } from 'lucide-react';
import { adminAPI, type AdminUser, type CreditTransaction } from '../../api/admin';
import toast from 'react-hot-toast';

export default function CreditManagement() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [search, setSearch] = useState('');
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [grantAmount, setGrantAmount] = useState(10);
  const [grantDesc, setGrantDesc] = useState('');
  const [loading, setLoading] = useState(true);

  // Transaction history state
  const [txHistory, setTxHistory] = useState<CreditTransaction[]>([]);
  const [txLoading, setTxLoading] = useState(false);

  useEffect(() => {
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const data = await adminAPI.getUsers({ search: search || undefined });
        setUsers(data);
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Fetch transaction history when a user is selected
  useEffect(() => {
    if (!selectedUser) {
      setTxHistory([]);
      return;
    }
    let cancelled = false;
    const fetchHistory = async () => {
      setTxLoading(true);
      try {
        const data = await adminAPI.getUserCreditHistory(selectedUser.id);
        if (!cancelled) setTxHistory(data);
      } catch {
        if (!cancelled) setTxHistory([]);
      } finally {
        if (!cancelled) setTxLoading(false);
      }
    };
    fetchHistory();
    return () => { cancelled = true; };
  }, [selectedUser]);

  const handleGrant = async () => {
    if (!selectedUser) return;
    try {
      await adminAPI.grantCredits(selectedUser.id, grantAmount, grantDesc || undefined);
      toast.success(`Granted ${grantAmount} credits to ${selectedUser.username}`);
      setGrantAmount(10);
      setGrantDesc('');
      // Refresh user list
      const data = await adminAPI.getUsers({ search: search || undefined });
      setUsers(data);
      const updated = data.find((u) => u.id === selectedUser.id);
      if (updated) setSelectedUser(updated);
      // Refresh transaction history
      try {
        const history = await adminAPI.getUserCreditHistory(selectedUser.id);
        setTxHistory(history);
      } catch {
        // ignore
      }
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const formatTxDate = (iso: string | null) => {
    if (!iso) return '\u2014';
    const d = new Date(iso);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) +
      ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="space-y-4 md:space-y-6">
      <h1 className="text-lg md:text-xl font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
        Credit Management
      </h1>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6">
        {/* User list */}
        <div className="space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-subtle)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search users..."
              className="w-full pl-10 pr-4 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)]"
            />
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] max-h-[60vh] md:max-h-[500px] overflow-y-auto">
            {loading ? (
              <div className="p-6 text-center text-sm text-[var(--text-muted)]">Loading...</div>
            ) : users.length === 0 ? (
              <div className="p-6 text-center text-sm text-[var(--text-muted)]">No users found</div>
            ) : (
              users.map((u) => (
                <button
                  key={u.id}
                  onClick={() => setSelectedUser(u)}
                  className={`w-full text-left px-4 py-3 hover:bg-white/[0.02] transition-colors ${selectedUser?.id === u.id ? 'bg-[var(--accent-subtle)]' : ''}`}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-sm font-medium text-[var(--text-primary)]">{u.username}</span>
                      <span className="text-xs text-[var(--text-muted)] ml-2">{u.email}</span>
                    </div>
                    <span className="text-xs font-mono text-[var(--text-secondary)]">
                      {u.remaining_credits}/{u.total_credits}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Grant form + Transaction History */}
        <div className="space-y-4">
          {selectedUser ? (
            <>
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60 p-6 space-y-5">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
                    {selectedUser.username}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">{selectedUser.email}</p>
                </div>

                {/* Balance overview */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-lg bg-[var(--bg-elevated)] p-3 text-center">
                    <p className="text-[10px] text-[var(--text-subtle)] uppercase" style={{ fontFamily: 'var(--font-mono)' }}>Total</p>
                    <p className="text-lg font-bold text-[var(--text-primary)]">{selectedUser.total_credits}</p>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-elevated)] p-3 text-center">
                    <p className="text-[10px] text-[var(--text-subtle)] uppercase" style={{ fontFamily: 'var(--font-mono)' }}>Used</p>
                    <p className="text-lg font-bold text-[var(--text-primary)]">{selectedUser.used_credits}</p>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-elevated)] p-3 text-center">
                    <p className="text-[10px] text-[var(--text-subtle)] uppercase" style={{ fontFamily: 'var(--font-mono)' }}>Left</p>
                    <p className="text-lg font-bold text-[var(--accent)]">{selectedUser.remaining_credits}</p>
                  </div>
                </div>

                {/* Grant form */}
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-1.5" style={{ fontFamily: 'var(--font-mono)' }}>Credits to grant</label>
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
                    <label className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-1.5" style={{ fontFamily: 'var(--font-mono)' }}>Reason (optional)</label>
                    <input
                      type="text"
                      value={grantDesc}
                      onChange={(e) => setGrantDesc(e.target.value)}
                      placeholder="e.g. Monthly allocation"
                      className="w-full px-4 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)]"
                    />
                  </div>
                  <button
                    onClick={handleGrant}
                    className="w-full flex items-center justify-center gap-2 py-3 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all"
                    style={{ fontFamily: 'var(--font-heading)' }}
                  >
                    <Coins className="w-4 h-4" />
                    Grant {grantAmount} Credits
                  </button>
                </div>
              </div>

              {/* Transaction History */}
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60 p-6">
                <div className="flex items-center gap-2 mb-4">
                  <History className="w-4 h-4 text-[var(--accent)]" />
                  <h3 className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>
                    Transaction History
                  </h3>
                </div>

                {txLoading ? (
                  <p className="text-sm text-[var(--text-muted)] text-center py-4">Loading transactions...</p>
                ) : txHistory.length === 0 ? (
                  <p className="text-sm text-[var(--text-muted)] text-center py-4">No transactions</p>
                ) : (
                  <>
                    {/* Desktop table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-[var(--border-subtle)]">
                            <th className="text-left pb-2 text-[10px] font-semibold text-[var(--text-subtle)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>Date</th>
                            <th className="text-left pb-2 text-[10px] font-semibold text-[var(--text-subtle)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>Type</th>
                            <th className="text-right pb-2 text-[10px] font-semibold text-[var(--text-subtle)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>Amount</th>
                            <th className="text-left pb-2 text-[10px] font-semibold text-[var(--text-subtle)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>Description</th>
                            <th className="text-left pb-2 text-[10px] font-semibold text-[var(--text-subtle)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>Session</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)]">
                          {txHistory.map((tx) => (
                            <tr key={tx.id} className="hover:bg-white/[0.02] transition-colors">
                              <td className="py-2.5 pr-3 text-xs text-[var(--text-muted)] whitespace-nowrap" style={{ fontFamily: 'var(--font-mono)' }}>
                                {formatTxDate(tx.created_at)}
                              </td>
                              <td className="py-2.5 pr-3">
                                <span className="inline-block px-2 py-0.5 text-[10px] font-semibold rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] uppercase" style={{ fontFamily: 'var(--font-mono)' }}>
                                  {tx.transaction_type}
                                </span>
                              </td>
                              <td className="py-2.5 pr-3 text-right">
                                <span
                                  className={`text-xs font-semibold ${tx.amount > 0 ? 'text-[var(--success)]' : 'text-[var(--error)]'}`}
                                  style={{ fontFamily: 'var(--font-mono)' }}
                                >
                                  {tx.amount > 0 ? '+' : ''}{tx.amount}
                                </span>
                              </td>
                              <td className="py-2.5 pr-3 text-xs text-[var(--text-muted)] max-w-[150px] truncate">
                                {tx.description || '\u2014'}
                              </td>
                              <td className="py-2.5 text-xs text-[var(--text-subtle)] max-w-[100px] truncate" style={{ fontFamily: 'var(--font-mono)' }}>
                                {tx.session_id ? tx.session_id.slice(0, 8) + '...' : '\u2014'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile card list */}
                    <div className="md:hidden space-y-2">
                      {txHistory.map((tx) => (
                        <div key={tx.id} className="rounded-lg bg-[var(--bg-elevated)] p-3 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="inline-block px-2 py-0.5 text-[10px] font-semibold rounded bg-[var(--bg-card)] text-[var(--text-muted)] uppercase" style={{ fontFamily: 'var(--font-mono)' }}>
                              {tx.transaction_type}
                            </span>
                            <span
                              className={`text-xs font-semibold ${tx.amount > 0 ? 'text-[var(--success)]' : 'text-[var(--error)]'}`}
                              style={{ fontFamily: 'var(--font-mono)' }}
                            >
                              {tx.amount > 0 ? '+' : ''}{tx.amount}
                            </span>
                          </div>
                          {tx.description && (
                            <p className="text-xs text-[var(--text-muted)] truncate">{tx.description}</p>
                          )}
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] text-[var(--text-subtle)]" style={{ fontFamily: 'var(--font-mono)' }}>
                              {formatTxDate(tx.created_at)}
                            </span>
                            {tx.session_id && (
                              <span className="text-[10px] text-[var(--text-subtle)]" style={{ fontFamily: 'var(--font-mono)' }}>
                                {tx.session_id.slice(0, 8)}...
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)]/20 p-12 text-center">
              <Coins className="w-8 h-8 text-[var(--text-subtle)] mx-auto mb-3" />
              <p className="text-sm text-[var(--text-muted)]">Select a user to manage credits</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
