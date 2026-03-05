/**
 * Admin user management — searchable table (desktop) / cards (mobile)
 * with tier/status/credit controls, create/edit/delete/reset/unlock/credit-history
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Search, RefreshCw, Shield, ShieldOff, UserCheck, UserX, Coins,
  UserPlus, Pencil, KeyRound, Unlock, Trash2, Clock, Copy, Check, X,
  Building2, Phone, ChevronLeft, ChevronRight,
} from 'lucide-react';
import {
  adminAPI,
  type AdminUser,
  type CreateUserRequest,
  type CreditTransaction,
} from '../../api/admin';
import toast from 'react-hot-toast';

/* ------------------------------------------------------------------ */
/*  Helpers                                                           */
/* ------------------------------------------------------------------ */

/** True when the locked_until timestamp is still in the future */
function isLocked(lockedUntil: string | null | undefined): boolean {
  if (!lockedUntil) return false;
  return new Date(lockedUntil) > new Date();
}

/** Format ISO date to a readable short string */
function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '--';
  return new Date(iso).toLocaleString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

/* ------------------------------------------------------------------ */
/*  Shared tiny components                                            */
/* ------------------------------------------------------------------ */

const modalOverlayCls =
  'fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm';
const modalCardCls =
  'w-full max-w-md mx-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 max-h-[90vh] overflow-y-auto';
const inputCls =
  'w-full px-4 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)]';
const labelCls =
  'block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-1.5';
const labelStyle = { fontFamily: 'var(--font-mono)' } as const;
const btnSecondaryCls =
  'flex-1 py-2.5 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-secondary)] font-medium rounded-xl transition-colors hover:bg-[var(--bg-card)]';
const btnPrimaryCls =
  'flex-1 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all';
const btnDangerCls =
  'flex-1 py-2.5 bg-[var(--error)] hover:brightness-110 text-white text-sm font-semibold rounded-xl transition-all';

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Failed to copy');
    }
  };
  return (
    <button
      onClick={copy}
      className="p-1.5 text-[var(--text-muted)] hover:text-[var(--accent)] rounded-lg transition-colors"
      title="Copy"
    >
      {copied ? <Check className="w-4 h-4 text-[var(--success)]" /> : <Copy className="w-4 h-4" />}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/*  Component                                                         */
/* ------------------------------------------------------------------ */

export default function UserManagement() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState('');

  /* pagination */
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const prevSearchRef = useRef(search);
  const prevTierRef = useRef(tierFilter);

  /* grant credits modal (existing) */
  const [grantModal, setGrantModal] = useState<{ userId: string; username: string } | null>(null);
  const [grantAmount, setGrantAmount] = useState(10);
  const [grantDesc, setGrantDesc] = useState('');

  /* create user modal */
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState<CreateUserRequest>({
    email: '', username: '', full_name: '', phone: '', company: '', job_title: '',
    role: 'member', subscription_tier: 'free', initial_credits: 3, send_email: true,
  });
  const [createLoading, setCreateLoading] = useState(false);
  const [createdTempPassword, setCreatedTempPassword] = useState<string | null>(null);

  /* edit user modal */
  const [editModal, setEditModal] = useState<AdminUser | null>(null);
  const [editForm, setEditForm] = useState({
    full_name: '', email: '', username: '', phone: '', company: '', job_title: '',
    subscription_tier: 'free', role: 'member',
  });
  const [editLoading, setEditLoading] = useState(false);

  /* reset password */
  const [resetModal, setResetModal] = useState<AdminUser | null>(null);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetTempPassword, setResetTempPassword] = useState<string | null>(null);

  /* delete confirm */
  const [deleteModal, setDeleteModal] = useState<AdminUser | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  /* credit history */
  const [creditHistoryModal, setCreditHistoryModal] = useState<AdminUser | null>(null);
  const [creditHistory, setCreditHistory] = useState<CreditTransaction[]>([]);
  const [creditHistoryLoading, setCreditHistoryLoading] = useState(false);

  /* -------------------------------------------------------------- */
  /*  Fetch users                                                    */
  /* -------------------------------------------------------------- */

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminAPI.getUsers({ search: search || undefined, tier: tierFilter || undefined, page });
      setUsers(data);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [search, tierFilter, page]);

  /* Reset to page 1 when search or tier filter changes */
  useEffect(() => {
    if (prevSearchRef.current !== search || prevTierRef.current !== tierFilter) {
      prevSearchRef.current = search;
      prevTierRef.current = tierFilter;
      setPage(1);
    }
  }, [search, tierFilter]);

  useEffect(() => {
    const timer = setTimeout(fetchUsers, 300);
    return () => clearTimeout(timer);
  }, [fetchUsers]);

  /* -------------------------------------------------------------- */
  /*  Existing handlers                                              */
  /* -------------------------------------------------------------- */

  const handleTierChange = async (userId: string, tier: string) => {
    try {
      const result = await adminAPI.updateTier(userId, tier);
      if (result.credits_provisioned) {
        toast.success(`Tier updated to ${tier} — ${result.credits_provisioned.credits_granted} credits auto-provisioned`);
      } else {
        toast.success(`Tier updated to ${tier}`);
      }
      fetchUsers();
    } catch (err: any) { toast.error(err.message); }
  };

  const handleToggleStatus = async (userId: string, current: boolean) => {
    try {
      await adminAPI.toggleStatus(userId, !current);
      toast.success(`User ${!current ? 'enabled' : 'disabled'}`);
      fetchUsers();
    } catch (err: any) { toast.error(err.message); }
  };

  const handleToggleAdmin = async (userId: string, current: boolean) => {
    try {
      await adminAPI.toggleAdmin(userId, !current);
      toast.success(`Admin ${!current ? 'granted' : 'revoked'}`);
      fetchUsers();
    } catch (err: any) { toast.error(err.message); }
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
    } catch (err: any) { toast.error(err.message); }
  };

  /* -------------------------------------------------------------- */
  /*  Create user handler                                            */
  /* -------------------------------------------------------------- */

  const handleCreateUser = async () => {
    if (!createForm.email || !createForm.username) {
      toast.error('Email and username are required');
      return;
    }
    setCreateLoading(true);
    try {
      const res = await adminAPI.createUser(createForm);
      toast.success(res.message || 'User created');
      setCreatedTempPassword(res.temp_password);
      fetchUsers();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setCreateLoading(false);
    }
  };

  const closeCreateModal = () => {
    setShowCreateModal(false);
    setCreatedTempPassword(null);
    setCreateForm({
      email: '', username: '', full_name: '', phone: '', company: '', job_title: '',
      role: 'member', subscription_tier: 'free', initial_credits: 3, send_email: true,
    });
  };

  /* -------------------------------------------------------------- */
  /*  Edit user handler                                              */
  /* -------------------------------------------------------------- */

  const openEditModal = (u: AdminUser) => {
    setEditModal(u);
    setEditForm({
      full_name: u.full_name || '',
      email: u.email,
      username: u.username,
      phone: u.phone || '',
      company: u.company || '',
      job_title: u.job_title || '',
      subscription_tier: u.subscription_tier,
      role: u.role,
    });
  };

  const handleEditUser = async () => {
    if (!editModal) return;
    setEditLoading(true);
    try {
      await adminAPI.editUser(editModal.id, editForm);
      toast.success('User updated');
      setEditModal(null);
      fetchUsers();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setEditLoading(false);
    }
  };

  /* -------------------------------------------------------------- */
  /*  Reset password handler                                         */
  /* -------------------------------------------------------------- */

  const handleResetPassword = async () => {
    if (!resetModal) return;
    setResetLoading(true);
    try {
      const res = await adminAPI.resetUserPassword(resetModal.id, true);
      toast.success(res.message || 'Password reset');
      setResetTempPassword(res.temp_password);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setResetLoading(false);
    }
  };

  const closeResetModal = () => {
    setResetModal(null);
    setResetTempPassword(null);
  };

  /* -------------------------------------------------------------- */
  /*  Unlock handler                                                 */
  /* -------------------------------------------------------------- */

  const handleUnlock = async (u: AdminUser) => {
    try {
      await adminAPI.unlockUser(u.id);
      toast.success(`${u.username} unlocked`);
      fetchUsers();
    } catch (err: any) { toast.error(err.message); }
  };

  /* -------------------------------------------------------------- */
  /*  Delete handler                                                 */
  /* -------------------------------------------------------------- */

  const handleDeleteUser = async () => {
    if (!deleteModal) return;
    setDeleteLoading(true);
    try {
      await adminAPI.deleteUser(deleteModal.id);
      toast.success('User deleted');
      setDeleteModal(null);
      fetchUsers();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setDeleteLoading(false);
    }
  };

  /* -------------------------------------------------------------- */
  /*  Credit history handler                                         */
  /* -------------------------------------------------------------- */

  const openCreditHistory = async (u: AdminUser) => {
    setCreditHistoryModal(u);
    setCreditHistoryLoading(true);
    try {
      const txns = await adminAPI.getUserCreditHistory(u.id);
      setCreditHistory(txns);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setCreditHistoryLoading(false);
    }
  };

  /* -------------------------------------------------------------- */
  /*  Inline sub-components for row badges / actions                 */
  /* -------------------------------------------------------------- */

  /** Badges shown alongside user info */
  const UserBadges = ({ u }: { u: AdminUser }) => (
    <>
      {u.must_change_password && (
        <span className="text-[9px] font-bold text-amber-400 bg-amber-400/10 px-1.5 py-0.5 rounded whitespace-nowrap">
          MUST CHANGE PW
        </span>
      )}
      {isLocked(u.locked_until) && (
        <span className="text-[9px] font-bold text-red-400 bg-red-400/10 px-1.5 py-0.5 rounded whitespace-nowrap">
          LOCKED
        </span>
      )}
    </>
  );

  /** Subtle phone / company line */
  const UserMeta = ({ u }: { u: AdminUser }) => {
    const parts: string[] = [];
    if (u.company) parts.push(u.company);
    if (u.phone) parts.push(u.phone);
    if (parts.length === 0) return null;
    return (
      <span className="text-[10px] text-[var(--text-muted)]/60 flex items-center gap-1.5 mt-0.5">
        {u.company && <><Building2 className="w-2.5 h-2.5 inline" /> {u.company}</>}
        {u.company && u.phone && <span className="opacity-40">|</span>}
        {u.phone && <><Phone className="w-2.5 h-2.5 inline" /> {u.phone}</>}
      </span>
    );
  };

  /** Action buttons for each user row (desktop) */
  const RowActions = ({ u }: { u: AdminUser }) => (
    <>
      {/* Edit */}
      <button
        onClick={() => openEditModal(u)}
        className="p-1.5 text-[var(--text-subtle)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/10 rounded-lg transition-colors"
        title="Edit user"
      >
        <Pencil className="w-3.5 h-3.5" />
      </button>
      {/* Reset Password */}
      <button
        onClick={() => setResetModal(u)}
        className="p-1.5 text-[var(--text-subtle)] hover:text-amber-400 hover:bg-amber-400/10 rounded-lg transition-colors"
        title="Reset password"
      >
        <KeyRound className="w-3.5 h-3.5" />
      </button>
      {/* Unlock (only if locked) */}
      {isLocked(u.locked_until) && (
        <button
          onClick={() => handleUnlock(u)}
          className="p-1.5 text-[var(--text-subtle)] hover:text-[var(--success)] hover:bg-[var(--success)]/10 rounded-lg transition-colors"
          title="Unlock user"
        >
          <Unlock className="w-3.5 h-3.5" />
        </button>
      )}
      {/* Credit History */}
      <button
        onClick={() => openCreditHistory(u)}
        className="p-1.5 text-[var(--text-subtle)] hover:text-blue-400 hover:bg-blue-400/10 rounded-lg transition-colors"
        title="Credit history"
      >
        <Clock className="w-3.5 h-3.5" />
      </button>
      {/* Grant Credits (existing) */}
      <button
        onClick={() => setGrantModal({ userId: u.id, username: u.username })}
        className="p-1.5 text-[var(--text-subtle)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/10 rounded-lg transition-colors"
        title="Grant credits"
      >
        <Coins className="w-3.5 h-3.5" />
      </button>
      {/* Toggle Status (existing) */}
      <button
        onClick={() => handleToggleStatus(u.id, u.is_active)}
        className="p-1.5 text-[var(--text-subtle)] hover:text-[var(--warning)] hover:bg-[var(--warning)]/10 rounded-lg transition-colors"
        title={u.is_active ? 'Disable user' : 'Enable user'}
      >
        {u.is_active ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
      </button>
      {/* Toggle Admin (existing) */}
      <button
        onClick={() => handleToggleAdmin(u.id, u.is_admin)}
        className="p-1.5 text-[var(--text-subtle)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/10 rounded-lg transition-colors"
        title={u.is_admin ? 'Revoke admin' : 'Grant admin'}
      >
        {u.is_admin ? <ShieldOff className="w-3.5 h-3.5" /> : <Shield className="w-3.5 h-3.5" />}
      </button>
      {/* Delete */}
      <button
        onClick={() => setDeleteModal(u)}
        className="p-1.5 text-[var(--text-subtle)] hover:text-[var(--error)] hover:bg-[var(--error)]/10 rounded-lg transition-colors"
        title="Delete user"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </>
  );

  /* -------------------------------------------------------------- */
  /*  Render                                                         */
  /* -------------------------------------------------------------- */

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-lg md:text-xl font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
          User Management
        </h1>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-xs font-semibold rounded-xl transition-all"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Create User</span>
          </button>
          <button onClick={fetchUsers} className="p-2 text-[var(--text-muted)] hover:text-[var(--text-secondary)] rounded-lg transition-colors">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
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
            className={inputCls + ' pl-10'}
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
                <th className="text-left px-4 py-3 text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={labelStyle}>User</th>
                <th className="text-left px-4 py-3 text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={labelStyle}>Status</th>
                <th className="text-left px-4 py-3 text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={labelStyle}>Tier</th>
                <th className="text-left px-4 py-3 text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={labelStyle}>Credits</th>
                <th className="text-right px-4 py-3 text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider" style={labelStyle}>Actions</th>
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
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-medium text-[var(--text-primary)]">{u.username}</span>
                        {u.role === 'super_admin' && <span className="text-[9px] font-bold text-red-400 bg-red-400/10 px-1.5 py-0.5 rounded">SUPER</span>}
                        {u.role === 'org_admin' && <span className="text-[9px] font-bold text-purple-400 bg-purple-400/10 px-1.5 py-0.5 rounded">ORG ADMIN</span>}
                        {u.is_admin && u.role !== 'super_admin' && <span className="text-[9px] font-bold text-[var(--accent)] bg-[var(--accent-subtle)] px-1.5 py-0.5 rounded">ADMIN</span>}
                        <UserBadges u={u} />
                      </div>
                      <span className="text-xs text-[var(--text-muted)]">{u.email}</span>
                      {u.org_name && <span className="text-[10px] text-purple-400/70 block">{u.org_name}</span>}
                      <UserMeta u={u} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className={`inline-block w-1.5 h-1.5 rounded-full ${u.is_active ? 'bg-[var(--success)]' : 'bg-[var(--error)]'}`} />
                        <span className="text-xs text-[var(--text-muted)]">
                          {u.is_active ? 'Active' : 'Disabled'}
                          {u.is_verified ? '' : ' \u00b7 Unverified'}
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
                      <div className="flex items-center justify-end gap-1 flex-wrap">
                        <RowActions u={u} />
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
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-medium text-sm text-[var(--text-primary)] truncate">{u.username}</span>
                    {u.is_admin && <span className="text-[9px] font-bold text-[var(--accent)] bg-[var(--accent-subtle)] px-1.5 py-0.5 rounded flex-shrink-0">ADMIN</span>}
                    <UserBadges u={u} />
                  </div>
                  <span className="text-xs text-[var(--text-muted)] block truncate">{u.email}</span>
                  <UserMeta u={u} />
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
              <div className="flex items-center gap-1 pt-1 border-t border-[var(--border-subtle)] flex-wrap">
                <button
                  onClick={() => openEditModal(u)}
                  className="flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/10 rounded-lg transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </button>
                <button
                  onClick={() => setResetModal(u)}
                  className="flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] text-[var(--text-muted)] hover:text-amber-400 hover:bg-amber-400/10 rounded-lg transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Reset
                </button>
                {isLocked(u.locked_until) && (
                  <button
                    onClick={() => handleUnlock(u)}
                    className="flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] text-[var(--text-muted)] hover:text-[var(--success)] hover:bg-[var(--success)]/10 rounded-lg transition-colors"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    Unlock
                  </button>
                )}
                <button
                  onClick={() => openCreditHistory(u)}
                  className="flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] text-[var(--text-muted)] hover:text-blue-400 hover:bg-blue-400/10 rounded-lg transition-colors"
                >
                  <Clock className="w-3.5 h-3.5" />
                  History
                </button>
                <button
                  onClick={() => setGrantModal({ userId: u.id, username: u.username })}
                  className="flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/10 rounded-lg transition-colors"
                >
                  <Coins className="w-3.5 h-3.5" />
                  Credits
                </button>
                <button
                  onClick={() => handleToggleStatus(u.id, u.is_active)}
                  className="flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] text-[var(--text-muted)] hover:text-[var(--warning)] hover:bg-[var(--warning)]/10 rounded-lg transition-colors"
                >
                  {u.is_active ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                  {u.is_active ? 'Disable' : 'Enable'}
                </button>
                <button
                  onClick={() => handleToggleAdmin(u.id, u.is_admin)}
                  className="flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/10 rounded-lg transition-colors"
                >
                  {u.is_admin ? <ShieldOff className="w-3.5 h-3.5" /> : <Shield className="w-3.5 h-3.5" />}
                  {u.is_admin ? 'Revoke' : 'Admin'}
                </button>
                <button
                  onClick={() => setDeleteModal(u)}
                  className="flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] text-[var(--text-muted)] hover:text-[var(--error)] hover:bg-[var(--error)]/10 rounded-lg transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Pagination bar */}
      {!loading && users.length > 0 && (
        <div className="flex items-center justify-center gap-3">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)] transition-colors hover:text-[var(--accent)] hover:border-[var(--accent)]/40 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:text-[var(--text-muted)] disabled:hover:border-[var(--border-subtle)]"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Previous
          </button>
          <span className="text-xs font-semibold text-[var(--text-secondary)]" style={{ fontFamily: 'var(--font-mono)' }}>
            Page {page}
          </span>
          <button
            onClick={() => setPage((p) => p + 1)}
            disabled={users.length < pageSize}
            className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)] transition-colors hover:text-[var(--accent)] hover:border-[var(--accent)]/40 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:text-[var(--text-muted)] disabled:hover:border-[var(--border-subtle)]"
          >
            Next
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ============================================================ */}
      {/*  MODALS                                                       */}
      {/* ============================================================ */}

      {/* ---------- Grant Credits Modal (existing) ---------- */}
      {grantModal && (
        <div className={modalOverlayCls} onClick={() => setGrantModal(null)}>
          <div className={modalCardCls} onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-[var(--text-primary)] mb-4" style={{ fontFamily: 'var(--font-heading)' }}>
              Grant Credits to {grantModal.username}
            </h3>
            <div className="space-y-3">
              <div>
                <label className={labelCls} style={labelStyle}>Amount</label>
                <input
                  type="number"
                  value={grantAmount}
                  onChange={(e) => setGrantAmount(Number(e.target.value))}
                  min={1}
                  max={10000}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls} style={labelStyle}>Description (optional)</label>
                <input
                  type="text"
                  value={grantDesc}
                  onChange={(e) => setGrantDesc(e.target.value)}
                  placeholder="Reason for credit grant"
                  className={inputCls}
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button onClick={() => setGrantModal(null)} className={btnSecondaryCls}>Cancel</button>
                <button onClick={handleGrantCredits} className={btnPrimaryCls} style={{ fontFamily: 'var(--font-heading)' }}>
                  Grant {grantAmount} Credits
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---------- Create User Modal ---------- */}
      {showCreateModal && (
        <div className={modalOverlayCls} onClick={closeCreateModal}>
          <div className={modalCardCls} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
                Create User
              </h3>
              <button onClick={closeCreateModal} className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>

            {createdTempPassword ? (
              /* Success state: show temp password */
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-[var(--success)]/10 border border-[var(--success)]/20">
                  <p className="text-sm text-[var(--success)] font-semibold mb-1">User created successfully</p>
                  <p className="text-xs text-[var(--text-muted)]">Share the temporary password below with the user. They will be required to change it on first login.</p>
                </div>
                <div>
                  <label className={labelCls} style={labelStyle}>Temporary Password</label>
                  <div className="flex items-center gap-2 p-3 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-xl">
                    <code className="flex-1 text-sm text-[var(--text-primary)] select-all" style={{ fontFamily: 'var(--font-mono)' }}>
                      {createdTempPassword}
                    </code>
                    <CopyButton text={createdTempPassword} />
                  </div>
                </div>
                <button onClick={closeCreateModal} className={btnPrimaryCls + ' w-full'} style={{ fontFamily: 'var(--font-heading)' }}>
                  Done
                </button>
              </div>
            ) : (
              /* Form state */
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls} style={labelStyle}>Email *</label>
                    <input
                      type="email"
                      value={createForm.email}
                      onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                      placeholder="user@example.com"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls} style={labelStyle}>Username *</label>
                    <input
                      type="text"
                      value={createForm.username}
                      onChange={(e) => setCreateForm({ ...createForm, username: e.target.value })}
                      placeholder="johndoe"
                      className={inputCls}
                    />
                  </div>
                </div>
                <div>
                  <label className={labelCls} style={labelStyle}>Full Name</label>
                  <input
                    type="text"
                    value={createForm.full_name || ''}
                    onChange={(e) => setCreateForm({ ...createForm, full_name: e.target.value })}
                    placeholder="John Doe"
                    className={inputCls}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls} style={labelStyle}>Phone</label>
                    <input
                      type="tel"
                      value={createForm.phone || ''}
                      onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                      placeholder="+1 555-0123"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls} style={labelStyle}>Company</label>
                    <input
                      type="text"
                      value={createForm.company || ''}
                      onChange={(e) => setCreateForm({ ...createForm, company: e.target.value })}
                      placeholder="Acme Corp"
                      className={inputCls}
                    />
                  </div>
                </div>
                <div>
                  <label className={labelCls} style={labelStyle}>Job Title</label>
                  <input
                    type="text"
                    value={createForm.job_title || ''}
                    onChange={(e) => setCreateForm({ ...createForm, job_title: e.target.value })}
                    placeholder="Engineer"
                    className={inputCls}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls} style={labelStyle}>Role</label>
                    <select
                      value={createForm.role}
                      onChange={(e) => setCreateForm({ ...createForm, role: e.target.value })}
                      className={inputCls}
                    >
                      <option value="member">Member</option>
                      <option value="org_admin">Org Admin</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelCls} style={labelStyle}>Tier</label>
                    <select
                      value={createForm.subscription_tier}
                      onChange={(e) => setCreateForm({ ...createForm, subscription_tier: e.target.value })}
                      className={inputCls}
                    >
                      <option value="free">Free</option>
                      <option value="pro">Pro</option>
                      <option value="enterprise">Enterprise</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className={labelCls} style={labelStyle}>Initial Credits</label>
                  <input
                    type="number"
                    value={createForm.initial_credits}
                    onChange={(e) => setCreateForm({ ...createForm, initial_credits: Number(e.target.value) })}
                    min={0}
                    max={10000}
                    className={inputCls}
                  />
                </div>
                <label className="flex items-center gap-2 cursor-pointer py-1">
                  <input
                    type="checkbox"
                    checked={createForm.send_email ?? true}
                    onChange={(e) => setCreateForm({ ...createForm, send_email: e.target.checked })}
                    className="w-4 h-4 rounded border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--accent)] focus:ring-[var(--accent)] accent-[var(--accent)]"
                  />
                  <span className="text-sm text-[var(--text-secondary)]">Send welcome email with credentials</span>
                </label>
                <div className="flex gap-3 pt-2">
                  <button onClick={closeCreateModal} className={btnSecondaryCls}>Cancel</button>
                  <button
                    onClick={handleCreateUser}
                    disabled={createLoading}
                    className={btnPrimaryCls + (createLoading ? ' opacity-60 cursor-not-allowed' : '')}
                    style={{ fontFamily: 'var(--font-heading)' }}
                  >
                    {createLoading ? 'Creating...' : 'Create User'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------- Edit User Modal ---------- */}
      {editModal && (
        <div className={modalOverlayCls} onClick={() => setEditModal(null)}>
          <div className={modalCardCls} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
                Edit User &mdash; {editModal.username}
              </h3>
              <button onClick={() => setEditModal(null)} className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls} style={labelStyle}>Email</label>
                  <input
                    type="email"
                    value={editForm.email}
                    onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls} style={labelStyle}>Username</label>
                  <input
                    type="text"
                    value={editForm.username}
                    onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>
              <div>
                <label className={labelCls} style={labelStyle}>Full Name</label>
                <input
                  type="text"
                  value={editForm.full_name}
                  onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls} style={labelStyle}>Phone</label>
                  <input
                    type="tel"
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls} style={labelStyle}>Company</label>
                  <input
                    type="text"
                    value={editForm.company}
                    onChange={(e) => setEditForm({ ...editForm, company: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>
              <div>
                <label className={labelCls} style={labelStyle}>Job Title</label>
                <input
                  type="text"
                  value={editForm.job_title}
                  onChange={(e) => setEditForm({ ...editForm, job_title: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls} style={labelStyle}>Role</label>
                  <select
                    value={editForm.role}
                    onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                    className={inputCls}
                  >
                    <option value="member">Member</option>
                    <option value="org_admin">Org Admin</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls} style={labelStyle}>Tier</label>
                  <select
                    value={editForm.subscription_tier}
                    onChange={(e) => setEditForm({ ...editForm, subscription_tier: e.target.value })}
                    className={inputCls}
                  >
                    <option value="free">Free</option>
                    <option value="pro">Pro</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <button onClick={() => setEditModal(null)} className={btnSecondaryCls}>Cancel</button>
                <button
                  onClick={handleEditUser}
                  disabled={editLoading}
                  className={btnPrimaryCls + (editLoading ? ' opacity-60 cursor-not-allowed' : '')}
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  {editLoading ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---------- Reset Password Modal ---------- */}
      {resetModal && (
        <div className={modalOverlayCls} onClick={closeResetModal}>
          <div className={modalCardCls} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
                Reset Password
              </h3>
              <button onClick={closeResetModal} className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>

            {resetTempPassword ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-[var(--success)]/10 border border-[var(--success)]/20">
                  <p className="text-sm text-[var(--success)] font-semibold mb-1">Password reset successfully</p>
                  <p className="text-xs text-[var(--text-muted)]">Share the new temporary password with {resetModal.username}.</p>
                </div>
                <div>
                  <label className={labelCls} style={labelStyle}>New Temporary Password</label>
                  <div className="flex items-center gap-2 p-3 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-xl">
                    <code className="flex-1 text-sm text-[var(--text-primary)] select-all" style={{ fontFamily: 'var(--font-mono)' }}>
                      {resetTempPassword}
                    </code>
                    <CopyButton text={resetTempPassword} />
                  </div>
                </div>
                <button onClick={closeResetModal} className={btnPrimaryCls + ' w-full'} style={{ fontFamily: 'var(--font-heading)' }}>
                  Done
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-amber-400/10 border border-amber-400/20">
                  <p className="text-sm text-amber-400 font-semibold mb-1">Confirm password reset</p>
                  <p className="text-xs text-[var(--text-muted)]">
                    This will generate a new temporary password for <strong className="text-[var(--text-primary)]">{resetModal.username}</strong> and
                    send an email notification. The user will be required to change it on next login.
                  </p>
                </div>
                <div className="flex gap-3">
                  <button onClick={closeResetModal} className={btnSecondaryCls}>Cancel</button>
                  <button
                    onClick={handleResetPassword}
                    disabled={resetLoading}
                    className={btnPrimaryCls + (resetLoading ? ' opacity-60 cursor-not-allowed' : '')}
                    style={{ fontFamily: 'var(--font-heading)' }}
                  >
                    {resetLoading ? 'Resetting...' : 'Reset Password'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------- Delete Confirmation Modal ---------- */}
      {deleteModal && (
        <div className={modalOverlayCls} onClick={() => setDeleteModal(null)}>
          <div className={modalCardCls} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
                Delete User
              </h3>
              <button onClick={() => setDeleteModal(null)} className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[var(--error)]/10 border border-[var(--error)]/20">
                <p className="text-sm text-[var(--error)] font-semibold mb-1">This action cannot be undone</p>
                <p className="text-xs text-[var(--text-muted)]">
                  Are you sure you want to permanently delete the user <strong className="text-[var(--text-primary)]">{deleteModal.username}</strong> ({deleteModal.email})?
                  All their data, credits, and history will be removed.
                </p>
              </div>
              <div className="flex gap-3">
                <button onClick={() => setDeleteModal(null)} className={btnSecondaryCls}>Cancel</button>
                <button
                  onClick={handleDeleteUser}
                  disabled={deleteLoading}
                  className={btnDangerCls + (deleteLoading ? ' opacity-60 cursor-not-allowed' : '')}
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  {deleteLoading ? 'Deleting...' : 'Delete User'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---------- Credit History Modal ---------- */}
      {creditHistoryModal && (
        <div className={modalOverlayCls} onClick={() => setCreditHistoryModal(null)}>
          <div
            className="w-full max-w-lg mx-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4 flex-shrink-0">
              <h3 className="text-lg font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
                Credit History &mdash; {creditHistoryModal.username}
              </h3>
              <button onClick={() => setCreditHistoryModal(null)} className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto min-h-0">
              {creditHistoryLoading ? (
                <div className="py-8 text-center text-sm text-[var(--text-muted)]">Loading transactions...</div>
              ) : creditHistory.length === 0 ? (
                <div className="py-8 text-center text-sm text-[var(--text-muted)]">No credit transactions found</div>
              ) : (
                <div className="space-y-2">
                  {creditHistory.map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-start justify-between gap-3 p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 mb-0.5">
                          <span className={`text-xs font-semibold px-1.5 py-0.5 rounded ${
                            tx.transaction_type === 'grant' || tx.transaction_type === 'credit'
                              ? 'text-[var(--success)] bg-[var(--success)]/10'
                              : tx.transaction_type === 'usage' || tx.transaction_type === 'debit'
                              ? 'text-[var(--error)] bg-[var(--error)]/10'
                              : 'text-[var(--text-muted)] bg-[var(--bg-card)]'
                          }`}>
                            {tx.transaction_type.toUpperCase()}
                          </span>
                          {tx.session_id && (
                            <span className="text-[10px] text-[var(--text-muted)] truncate" style={{ fontFamily: 'var(--font-mono)' }}>
                              {tx.session_id.slice(0, 8)}
                            </span>
                          )}
                        </div>
                        {tx.description && (
                          <p className="text-xs text-[var(--text-secondary)] mt-0.5 truncate">{tx.description}</p>
                        )}
                        <p className="text-[10px] text-[var(--text-muted)] mt-0.5">{fmtDate(tx.created_at)}</p>
                      </div>
                      <span className={`text-sm font-bold whitespace-nowrap ${
                        tx.amount > 0 ? 'text-[var(--success)]' : 'text-[var(--error)]'
                      }`} style={{ fontFamily: 'var(--font-mono)' }}>
                        {tx.amount > 0 ? '+' : ''}{tx.amount}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
