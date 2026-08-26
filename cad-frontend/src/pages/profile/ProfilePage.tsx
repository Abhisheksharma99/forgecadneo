/**
 * User profile page — account details, editable profile, credit balance,
 * change password, sessions & security, danger zone
 */
import { useState, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft, User, Coins, Lock, CheckCircle, XCircle,
  Building2, Phone, Briefcase, Pencil, X, Save,
  Shield, LogOut, Trash2, AlertTriangle, Sparkles, KeyRound,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useCreditBalance, useCreditHistory } from '../../hooks/useQueries';
import { queryKeys } from '../../lib/queryClient';
import { authAPI } from '../../api/auth';
import { PasswordStrengthIndicator, isPasswordValid } from '../../components/PasswordStrengthIndicator';
import toast from 'react-hot-toast';

/* ─── Shared Styles ──────────────────────────────────────────────── */

const labelClass =
  'block text-[10px] font-semibold text-[var(--text-subtle)] uppercase tracking-wider mb-1.5';
const labelStyle = { fontFamily: 'var(--font-mono)' };
const inputClass =
  'w-full px-4 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)] focus:ring-1 focus:ring-[var(--accent)]/20 transition-all';
const headingStyle = { fontFamily: 'var(--font-heading)' };
const monoStyle = { fontFamily: 'var(--font-mono)' };

/* ─── Delete Confirmation Modal ──────────────────────────────────── */

function DeleteAccountModal({
  open,
  onClose,
  onConfirm,
  deleting,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  deleting: boolean;
}) {
  const [typed, setTyped] = useState('');

  if (!open) return null;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="delete-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm px-4"
          onClick={onClose}
        >
          <motion.div
            key="delete-modal"
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', damping: 25, stiffness: 350 }}
            className="w-full max-w-md rounded-2xl border border-[var(--error)]/30 bg-[var(--bg-surface)] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 mb-4">
              <div className="flex items-center justify-center w-10 h-10 rounded-full bg-[var(--error)]/10">
                <AlertTriangle className="w-5 h-5 text-[var(--error)]" />
              </div>
              <div>
                <h3
                  className="text-base font-semibold text-[var(--text-primary)]"
                  style={headingStyle}
                >
                  Delete Account
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  This action is irreversible
                </p>
              </div>
            </div>

            <p className="text-sm text-[var(--text-secondary)] mb-4 leading-relaxed">
              Are you sure you want to permanently delete your account? All your data,
              projects, and credits will be permanently removed. This cannot be undone.
            </p>

            <div className="mb-5">
              <label className={labelClass} style={labelStyle}>
                Type <span className="text-[var(--error)]">DELETE</span> to confirm
              </label>
              <input
                type="text"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder="DELETE"
                className={inputClass}
                autoFocus
                autoComplete="off"
              />
            </div>

            <div className="flex items-center gap-3 justify-end">
              <button
                type="button"
                onClick={onClose}
                disabled={deleting}
                className="px-4 py-2 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-xl border border-[var(--border-subtle)] hover:border-[var(--border-default)] transition-all disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={typed !== 'DELETE' || deleting}
                className="px-4 py-2 text-sm font-semibold text-white bg-[var(--error)] hover:bg-red-600 rounded-xl transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2"
                style={headingStyle}
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deleting ? 'Deleting...' : 'Delete My Account'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ─── Profile Page ───────────────────────────────────────────────── */

export default function ProfilePage() {
  const navigate = useNavigate();
  const { user, logout, refreshAuth } = useAuth();
  const { data: balance } = useCreditBalance();
  const { data: history } = useCreditHistory(10);

  /* Change password state */
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  /* BYOK (own OpenRouter key) state */
  const queryClient = useQueryClient();
  const [byokStatus, setByokStatus] = useState<{ active: boolean; last4: string | null } | null>(null);
  const [byokInput, setByokInput] = useState('');
  const [byokBusy, setByokBusy] = useState(false);

  useEffect(() => {
    authAPI.getByokStatus().then(setByokStatus).catch(() => {});
  }, []);

  const invalidateModelState = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.models.all });
    queryClient.invalidateQueries({ queryKey: queryKeys.credits.all });
  };

  const handleSaveByok = async (e: React.FormEvent) => {
    e.preventDefault();
    const key = byokInput.trim();
    if (!key) return;
    setByokBusy(true);
    try {
      const res = await authAPI.setByokKey(key);
      setByokStatus(res);
      setByokInput('');
      invalidateModelState();
      toast.success('OpenRouter key saved — all models unlocked; generations now bill your account');
    } catch (err: any) {
      toast.error(err.message || 'Failed to save API key');
    } finally {
      setByokBusy(false);
    }
  };

  const handleRemoveByok = async () => {
    setByokBusy(true);
    try {
      await authAPI.removeByokKey();
      setByokStatus({ active: false, last4: null });
      invalidateModelState();
      toast.success('OpenRouter key removed — back to plan credits');
    } catch (err: any) {
      toast.error(err.message || 'Failed to remove API key');
    } finally {
      setByokBusy(false);
    }
  };

  /* Edit profile state */
  const [editing, setEditing] = useState(false);
  const [profileForm, setProfileForm] = useState({
    full_name: user?.full_name || '',
    phone: user?.phone || '',
    company: user?.company || '',
    job_title: user?.job_title || '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  /* Sessions state */
  const [loggingOutAll, setLoggingOutAll] = useState(false);

  /* Delete account state */
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  /* ── Handlers ───────────────────────────────────────────────────── */

  const handleEditToggle = useCallback(() => {
    if (!editing) {
      setProfileForm({
        full_name: user?.full_name || '',
        phone: user?.phone || '',
        company: user?.company || '',
        job_title: user?.job_title || '',
      });
    }
    setEditing((prev) => !prev);
  }, [editing, user]);

  const handleCancelEdit = useCallback(() => {
    setEditing(false);
    setProfileForm({
      full_name: user?.full_name || '',
      phone: user?.phone || '',
      company: user?.company || '',
      job_title: user?.job_title || '',
    });
  }, [user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await authAPI.updateProfile({
        full_name: profileForm.full_name || undefined,
        phone: profileForm.phone || undefined,
        company: profileForm.company || undefined,
        job_title: profileForm.job_title || undefined,
      });
      await refreshAuth();
      toast.success('Profile updated successfully');
      setEditing(false);
    } catch (err: any) {
      toast.error(err.message || 'Failed to update profile');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword) {
      toast.error('Please enter your current password');
      return;
    }
    if (!newPassword) {
      toast.error('Please enter a new password');
      return;
    }
    if (!isPasswordValid(newPassword)) {
      toast.error('Password does not meet all strength requirements');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Passwords do not match');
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

  const handleLogoutAll = async () => {
    setLoggingOutAll(true);
    try {
      await authAPI.logoutAll();
      toast.success('Logged out from all devices');
      await logout();
      navigate('/login');
    } catch (err: any) {
      toast.error(err.message || 'Failed to logout from all devices');
      setLoggingOutAll(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      await authAPI.deleteAccount();
      toast.success('Account deleted successfully');
      await logout();
      navigate('/');
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete account');
      setDeletingAccount(false);
      setShowDeleteModal(false);
    }
  };

  /* ── Profile field helper ───────────────────────────────────────── */

  const updateField = (field: keyof typeof profileForm) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setProfileForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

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
              style={headingStyle}
            >
              Profile
            </h1>
          </div>
        </div>
      </header>

      <main className="relative max-w-3xl mx-auto px-6 py-8 space-y-8">

        {/* ── 1. Account Details (read-only) ────────────────────────── */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60 p-6"
        >
          <div className="flex items-center gap-3 mb-5">
            <User className="w-5 h-5 text-[var(--accent)]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]" style={headingStyle}>
              Account
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <span className={labelClass} style={monoStyle}>Username</span>
              <p className="text-[var(--text-primary)] mt-1">{user?.username}</p>
            </div>
            <div>
              <span className={labelClass} style={monoStyle}>Email</span>
              <p className="text-[var(--text-primary)] mt-1">{user?.email}</p>
            </div>
            <div>
              <span className={labelClass} style={monoStyle}>Tier</span>
              <p className="text-[var(--text-primary)] mt-1 capitalize">{user?.subscription_tier}</p>
            </div>
            <div>
              <span className={labelClass} style={monoStyle}>Verified</span>
              <p className="flex items-center gap-1.5 mt-1">
                {user?.is_verified
                  ? <><CheckCircle className="w-3.5 h-3.5 text-[var(--success)]" /> <span className="text-[var(--success)] text-sm">Yes</span></>
                  : <><XCircle className="w-3.5 h-3.5 text-[var(--error)]" /> <span className="text-[var(--error)] text-sm">No</span></>
                }
              </p>
            </div>
            <div>
              <span className={labelClass} style={monoStyle}>Role</span>
              <p className="text-[var(--text-primary)] mt-1 capitalize">{user?.role?.replace('_', ' ') || 'member'}</p>
            </div>
            {user?.org && (
              <div>
                <span className={labelClass} style={monoStyle}>Organization</span>
                <p className="flex items-center gap-1.5 mt-1">
                  <Building2 className="w-3.5 h-3.5 text-purple-400" />
                  <span className="text-[var(--text-primary)] text-sm">{user.org.name}</span>
                  <span className="text-[10px] text-[var(--text-muted)] uppercase">{user.org.role_in_org}</span>
                </p>
              </div>
            )}
          </div>
        </motion.div>

        {/* ── 2. Editable Profile ───────────────────────────────────── */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60 p-6"
        >
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-3">
              <Pencil className="w-5 h-5 text-[var(--accent)]" />
              <h2 className="text-sm font-semibold text-[var(--text-primary)]" style={headingStyle}>
                Profile Details
              </h2>
            </div>
            {!editing && (
              <button
                onClick={handleEditToggle}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--accent)] hover:bg-[var(--accent)]/10 rounded-lg border border-[var(--accent)]/20 transition-all"
              >
                <Pencil className="w-3 h-3" />
                Edit Profile
              </button>
            )}
          </div>

          <AnimatePresence mode="wait">
            {editing ? (
              <motion.form
                key="edit-form"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.15 }}
                onSubmit={handleSaveProfile}
                className="space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelClass} style={labelStyle}>
                      Full Name
                    </label>
                    <input
                      type="text"
                      value={profileForm.full_name}
                      onChange={updateField('full_name')}
                      placeholder="John Doe"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass} style={labelStyle}>
                      Phone
                    </label>
                    <input
                      type="tel"
                      value={profileForm.phone}
                      onChange={updateField('phone')}
                      placeholder="+1 (555) 000-0000"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass} style={labelStyle}>
                      Company
                    </label>
                    <input
                      type="text"
                      value={profileForm.company}
                      onChange={updateField('company')}
                      placeholder="Acme Inc."
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass} style={labelStyle}>
                      Job Title
                    </label>
                    <input
                      type="text"
                      value={profileForm.job_title}
                      onChange={updateField('job_title')}
                      placeholder="Senior Engineer"
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="flex items-center gap-2 px-5 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all disabled:opacity-50"
                    style={headingStyle}
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingProfile ? 'Saving...' : 'Save Changes'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    disabled={savingProfile}
                    className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-xl border border-[var(--border-subtle)] hover:border-[var(--border-default)] transition-all disabled:opacity-50"
                  >
                    <X className="w-3.5 h-3.5" />
                    Cancel
                  </button>
                </div>
              </motion.form>
            ) : (
              <motion.div
                key="display-fields"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.15 }}
                className="grid grid-cols-2 sm:grid-cols-2 gap-4 text-sm"
              >
                <div>
                  <span className={labelClass} style={monoStyle}>Full Name</span>
                  <p className="flex items-center gap-1.5 mt-1 text-[var(--text-primary)]">
                    <User className="w-3.5 h-3.5 text-[var(--text-subtle)]" />
                    {user?.full_name || <span className="text-[var(--text-subtle)] italic">Not set</span>}
                  </p>
                </div>
                <div>
                  <span className={labelClass} style={monoStyle}>Phone</span>
                  <p className="flex items-center gap-1.5 mt-1 text-[var(--text-primary)]">
                    <Phone className="w-3.5 h-3.5 text-[var(--text-subtle)]" />
                    {user?.phone || <span className="text-[var(--text-subtle)] italic">Not set</span>}
                  </p>
                </div>
                <div>
                  <span className={labelClass} style={monoStyle}>Company</span>
                  <p className="flex items-center gap-1.5 mt-1 text-[var(--text-primary)]">
                    <Building2 className="w-3.5 h-3.5 text-[var(--text-subtle)]" />
                    {user?.company || <span className="text-[var(--text-subtle)] italic">Not set</span>}
                  </p>
                </div>
                <div>
                  <span className={labelClass} style={monoStyle}>Job Title</span>
                  <p className="flex items-center gap-1.5 mt-1 text-[var(--text-primary)]">
                    <Briefcase className="w-3.5 h-3.5 text-[var(--text-subtle)]" />
                    {user?.job_title || <span className="text-[var(--text-subtle)] italic">Not set</span>}
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

        {/* ── 3. Credits ────────────────────────────────────────────── */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60 p-6"
        >
          <div className="flex items-center gap-3 mb-5">
            <Coins className="w-5 h-5 text-[var(--accent)]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]" style={headingStyle}>
              Credits
            </h2>
          </div>

          {balance && (() => {
            const isEnterprise = balance.subscription_tier === 'enterprise';
            const remaining = isEnterprise ? null : Math.max(0, balance.remaining);
            return <>
              {/* Tier badge */}
              {balance.subscription_tier !== 'free' && (
                <div className="flex items-center gap-2 mb-4 px-3 py-2 rounded-lg bg-[var(--accent)]/10 border border-[var(--accent)]/20">
                  <Sparkles className="w-4 h-4 text-[var(--accent)]" />
                  <span className="text-sm font-semibold text-[var(--accent)]" style={headingStyle}>
                    {balance.tier_label} Plan
                  </span>
                  <span className="text-xs text-[var(--text-muted)] ml-auto">
                    {isEnterprise ? 'Unlimited refinements' : `${balance.free_refinements_per_session} free refinements/session`}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-3 gap-3 mb-5">
                <div className="rounded-lg bg-[var(--bg-elevated)] p-3 text-center">
                  <p className="text-[10px] text-[var(--text-subtle)] uppercase" style={monoStyle}>Total</p>
                  <p className="text-xl font-bold text-[var(--text-primary)]">{balance.total_credits}</p>
                </div>
                <div className="rounded-lg bg-[var(--bg-elevated)] p-3 text-center">
                  <p className="text-[10px] text-[var(--text-subtle)] uppercase" style={monoStyle}>Used</p>
                  <p className="text-xl font-bold text-[var(--text-primary)]">{balance.used_credits}</p>
                </div>
                <div className="rounded-lg bg-[var(--bg-elevated)] p-3 text-center">
                  <p className="text-[10px] text-[var(--text-subtle)] uppercase" style={monoStyle}>Remaining</p>
                  <p className={`text-xl font-bold ${!isEnterprise && remaining !== null && remaining <= 1 ? 'text-[var(--error)]' : 'text-[var(--accent)]'}`}>
                    {isEnterprise ? '∞' : remaining}
                  </p>
                </div>
              </div>

              {/* Progress bar */}
              {!isEnterprise && (
                <>
                  <div className="w-full h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${remaining !== null && remaining <= 1 ? 'bg-[var(--error)]' : 'bg-[var(--accent)]'}`}
                      style={{ width: `${Math.min(100, (balance.used_credits / Math.max(1, balance.total_credits)) * 100)}%` }}
                    />
                  </div>
                  <p className="text-[10px] text-[var(--text-subtle)] mt-1.5 text-right" style={monoStyle}>
                    {balance.used_credits}/{balance.total_credits} used
                  </p>
                </>
              )}
            </>;
          })()}

          {/* Transaction history */}
          {history && history.length > 0 && (
            <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
              <h3 className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-3" style={monoStyle}>
                Recent Transactions
              </h3>
              <div className="space-y-2">
                {history.map((tx) => (
                  <div key={tx.id} className="flex items-center justify-between text-xs">
                    <div>
                      <span className="text-[var(--text-secondary)]">{tx.description || tx.transaction_type}</span>
                      <span className="text-[var(--text-subtle)] ml-2" style={monoStyle}>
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
            Need more credits?{' '}
            <button onClick={() => navigate('/pricing')} className="text-[var(--accent)] hover:underline">
              Upgrade your plan
            </button>{' '}
            or{' '}
            <a href="mailto:forgecad@neocodehub.com" className="text-[var(--accent)] hover:underline">contact support</a>.
          </p>
        </motion.div>

        {/* ── 4. Change Password ────────────────────────────────────── */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60 p-6"
        >
          <div className="flex items-center gap-3 mb-5">
            <Lock className="w-5 h-5 text-[var(--accent)]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]" style={headingStyle}>
              Change Password
            </h2>
          </div>

          <form onSubmit={handleChangePassword} className="space-y-3 max-w-sm">
            <div>
              <label className={labelClass} style={labelStyle}>Current Password</label>
              <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className={inputClass} required />
            </div>
            <div>
              <label className={labelClass} style={labelStyle}>New Password</label>
              <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={inputClass} required minLength={8} />
              <PasswordStrengthIndicator password={newPassword} />
            </div>
            <div>
              <label className={labelClass} style={labelStyle}>Confirm New Password</label>
              <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className={inputClass} required minLength={8} />
            </div>
            <button
              type="submit"
              disabled={changingPassword}
              className="px-5 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all disabled:opacity-50"
              style={headingStyle}
            >
              {changingPassword ? 'Changing...' : 'Change Password'}
            </button>
          </form>
        </motion.div>

        {/* ── 4b. Your OpenRouter Key (BYOK) ─────────────────────────── */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.17 }}
          className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60 p-6"
        >
          <div className="flex items-center gap-3 mb-3">
            <KeyRound className="w-5 h-5 text-[var(--accent)]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]" style={headingStyle}>
              Your OpenRouter Key
            </h2>
            {byokStatus?.active && (
              <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-[var(--success)]/15 text-[var(--success)]" style={labelStyle}>
                ACTIVE ····{byokStatus.last4}
              </span>
            )}
          </div>

          <p className="text-sm text-[var(--text-muted)] mb-5 leading-relaxed max-w-xl">
            Bring your own <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer" className="text-[var(--accent)] hover:underline">OpenRouter API key</a> and
            generations are billed to your OpenRouter account instead of plan credits —
            every model unlocks and your credits stay untouched. The key is stored encrypted
            and never shown again.
          </p>

          {byokStatus?.active ? (
            <button
              onClick={handleRemoveByok}
              disabled={byokBusy}
              className="px-5 py-2.5 text-sm font-semibold text-[var(--error)] border border-[var(--error)]/30 hover:bg-[var(--error)]/10 rounded-xl transition-all disabled:opacity-50"
              style={headingStyle}
            >
              {byokBusy ? 'Removing...' : 'Remove key'}
            </button>
          ) : (
            <form onSubmit={handleSaveByok} className="flex flex-col sm:flex-row gap-3 max-w-xl">
              <label className="sr-only" htmlFor="byok-key-input">OpenRouter API key</label>
              <input
                id="byok-key-input"
                type="password"
                value={byokInput}
                onChange={(e) => setByokInput(e.target.value)}
                placeholder="sk-or-v1-..."
                className={inputClass + ' flex-1'}
                autoComplete="off"
              />
              <button
                type="submit"
                disabled={byokBusy || !byokInput.trim()}
                className="px-5 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all disabled:opacity-50 whitespace-nowrap"
                style={headingStyle}
              >
                {byokBusy ? 'Verifying...' : 'Save key'}
              </button>
            </form>
          )}
        </motion.div>

        {/* ── 5. Sessions & Security ────────────────────────────────── */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="rounded-2xl border border-amber-500/20 bg-[var(--bg-surface)]/60 p-6"
        >
          <div className="flex items-center gap-3 mb-4">
            <Shield className="w-5 h-5 text-amber-500" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]" style={headingStyle}>
              Sessions & Security
            </h2>
          </div>

          <p className="text-sm text-[var(--text-muted)] mb-5 leading-relaxed">
            If you suspect unauthorized access, you can sign out of all active sessions
            across every device. You will need to log in again after this action.
          </p>

          <button
            onClick={handleLogoutAll}
            disabled={loggingOutAll}
            className="flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-amber-500 border border-amber-500/30 hover:bg-amber-500/10 rounded-xl transition-all disabled:opacity-50"
            style={headingStyle}
          >
            <LogOut className="w-4 h-4" />
            {loggingOutAll ? 'Signing out...' : 'Logout from all devices'}
          </button>
        </motion.div>

        {/* ── 6. Danger Zone ────────────────────────────────────────── */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
          className="rounded-2xl border border-[var(--error)]/30 bg-[var(--bg-surface)]/60 p-6"
        >
          <div className="flex items-center gap-3 mb-4">
            <AlertTriangle className="w-5 h-5 text-[var(--error)]" />
            <h2 className="text-sm font-semibold text-[var(--error)]" style={headingStyle}>
              Danger Zone
            </h2>
          </div>

          <p className="text-sm text-[var(--text-muted)] mb-5 leading-relaxed">
            Permanently delete your account and all associated data. This action cannot
            be undone and you will lose access to all your projects, generations, and credits.
          </p>

          <button
            onClick={() => setShowDeleteModal(true)}
            className="flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[var(--error)] hover:bg-red-600 rounded-xl transition-all"
            style={headingStyle}
          >
            <Trash2 className="w-4 h-4" />
            Delete Account
          </button>
        </motion.div>
      </main>

      {/* Delete confirmation modal */}
      <DeleteAccountModal
        open={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={handleDeleteAccount}
        deleting={deletingAccount}
      />
    </div>
  );
}
