/**
 * User profile page — account details, credit balance, change password
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, User, Coins, Lock, CheckCircle, XCircle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useCreditBalance, useCreditHistory } from '../../hooks/useQueries';
import { authAPI } from '../../api/auth';
import toast from 'react-hot-toast';

export default function ProfilePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: balance } = useCreditBalance();
  const { data: history } = useCreditHistory(10);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }
    if (newPassword.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }
    setChangingPassword(true);
    try {
      await authAPI.changePassword(currentPassword, newPassword);
      toast.success('Password changed successfully');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      toast.error(err.message || 'Failed to change password');
    } finally {
      setChangingPassword(false);
    }
  };

  const inputClass =
    'w-full px-4 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)] focus:ring-1 focus:ring-[var(--accent)]/20 transition-all';

  return (
    <div className="min-h-screen bg-[var(--bg-root)] relative grain-overlay">
      <div className="fixed inset-0 dot-grid pointer-events-none" />

      {/* Header */}
      <header className="sticky top-0 z-50 glass">
        <div className="max-w-3xl mx-auto px-6">
          <div className="flex items-center h-16 gap-4">
            <button
              onClick={() => navigate('/dashboard')}
              className="flex items-center gap-1.5 text-sm text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Dashboard
            </button>
            <h1
              className="text-[15px] font-semibold text-[var(--text-primary)]"
              style={{ fontFamily: 'var(--font-heading)' }}
            >
              Profile
            </h1>
          </div>
        </div>
      </header>

      <main className="relative max-w-3xl mx-auto px-6 py-8 space-y-8">
        {/* Account Details */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60 p-6"
        >
          <div className="flex items-center gap-3 mb-5">
            <User className="w-5 h-5 text-[var(--accent)]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
              Account
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <span className="text-[10px] font-semibold text-[var(--text-subtle)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>Username</span>
              <p className="text-[var(--text-primary)] mt-1">{user?.username}</p>
            </div>
            <div>
              <span className="text-[10px] font-semibold text-[var(--text-subtle)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>Email</span>
              <p className="text-[var(--text-primary)] mt-1">{user?.email}</p>
            </div>
            <div>
              <span className="text-[10px] font-semibold text-[var(--text-subtle)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>Tier</span>
              <p className="text-[var(--text-primary)] mt-1 capitalize">{user?.subscription_tier}</p>
            </div>
            <div>
              <span className="text-[10px] font-semibold text-[var(--text-subtle)] uppercase tracking-wider" style={{ fontFamily: 'var(--font-mono)' }}>Verified</span>
              <p className="flex items-center gap-1.5 mt-1">
                {user?.is_verified
                  ? <><CheckCircle className="w-3.5 h-3.5 text-[var(--success)]" /> <span className="text-[var(--success)] text-sm">Yes</span></>
                  : <><XCircle className="w-3.5 h-3.5 text-[var(--error)]" /> <span className="text-[var(--error)] text-sm">No</span></>
                }
              </p>
            </div>
          </div>
        </motion.div>

        {/* Credits */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
          className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60 p-6"
        >
          <div className="flex items-center gap-3 mb-5">
            <Coins className="w-5 h-5 text-[var(--accent)]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
              Credits
            </h2>
          </div>

          {balance && (
            <>
              <div className="grid grid-cols-3 gap-3 mb-5">
                <div className="rounded-lg bg-[var(--bg-elevated)] p-3 text-center">
                  <p className="text-[10px] text-[var(--text-subtle)] uppercase" style={{ fontFamily: 'var(--font-mono)' }}>Total</p>
                  <p className="text-xl font-bold text-[var(--text-primary)]">{balance.total_credits}</p>
                </div>
                <div className="rounded-lg bg-[var(--bg-elevated)] p-3 text-center">
                  <p className="text-[10px] text-[var(--text-subtle)] uppercase" style={{ fontFamily: 'var(--font-mono)' }}>Used</p>
                  <p className="text-xl font-bold text-[var(--text-primary)]">{balance.used_credits}</p>
                </div>
                <div className="rounded-lg bg-[var(--bg-elevated)] p-3 text-center">
                  <p className="text-[10px] text-[var(--text-subtle)] uppercase" style={{ fontFamily: 'var(--font-mono)' }}>Remaining</p>
                  <p className={`text-xl font-bold ${balance.remaining <= 1 ? 'text-[var(--error)]' : 'text-[var(--accent)]'}`}>{balance.remaining}</p>
                </div>
              </div>

              {/* Progress bar */}
              <div className="w-full h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${balance.remaining <= 1 ? 'bg-[var(--error)]' : 'bg-[var(--accent)]'}`}
                  style={{ width: `${Math.min(100, (balance.used_credits / Math.max(1, balance.total_credits)) * 100)}%` }}
                />
              </div>
              <p className="text-[10px] text-[var(--text-subtle)] mt-1.5 text-right" style={{ fontFamily: 'var(--font-mono)' }}>
                {balance.used_credits}/{balance.total_credits} used
              </p>
            </>
          )}

          {/* Transaction history */}
          {history && history.length > 0 && (
            <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
              <h3 className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-3" style={{ fontFamily: 'var(--font-mono)' }}>
                Recent Transactions
              </h3>
              <div className="space-y-2">
                {history.map((tx) => (
                  <div key={tx.id} className="flex items-center justify-between text-xs">
                    <div>
                      <span className="text-[var(--text-secondary)]">{tx.description || tx.transaction_type}</span>
                      <span className="text-[var(--text-subtle)] ml-2" style={{ fontFamily: 'var(--font-mono)' }}>
                        {new Date(tx.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                      </span>
                    </div>
                    <span className={`font-mono font-semibold ${tx.amount > 0 ? 'text-[var(--success)]' : 'text-[var(--error)]'}`}>
                      {tx.amount > 0 ? '+' : ''}{tx.amount}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <p className="text-xs text-[var(--text-subtle)] mt-4">
            Need more credits? <a href="mailto:forgecad@neocodehub.com" className="text-[var(--accent)] hover:underline">Contact your administrator</a>.
          </p>
        </motion.div>

        {/* Change Password */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60 p-6"
        >
          <div className="flex items-center gap-3 mb-5">
            <Lock className="w-5 h-5 text-[var(--accent)]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
              Change Password
            </h2>
          </div>

          <form onSubmit={handleChangePassword} className="space-y-3 max-w-sm">
            <div>
              <label className="block text-[10px] font-semibold text-[var(--text-subtle)] uppercase tracking-wider mb-1.5" style={{ fontFamily: 'var(--font-mono)' }}>Current Password</label>
              <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className={inputClass} required />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[var(--text-subtle)] uppercase tracking-wider mb-1.5" style={{ fontFamily: 'var(--font-mono)' }}>New Password</label>
              <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={inputClass} required minLength={8} />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[var(--text-subtle)] uppercase tracking-wider mb-1.5" style={{ fontFamily: 'var(--font-mono)' }}>Confirm New Password</label>
              <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className={inputClass} required minLength={8} />
            </div>
            <button
              type="submit"
              disabled={changingPassword}
              className="px-5 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all disabled:opacity-50"
              style={{ fontFamily: 'var(--font-heading)' }}
            >
              {changingPassword ? 'Changing...' : 'Change Password'}
            </button>
          </form>
        </motion.div>
      </main>
    </div>
  );
}
