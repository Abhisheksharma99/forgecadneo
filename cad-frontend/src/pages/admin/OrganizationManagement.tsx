/**
 * Organization management — create, list, manage orgs with members and credits
 * Role-aware: super_admin sees all orgs, org_admin sees only their own org.
 */
import { useState, useEffect, useCallback } from 'react';
import {
  Building2, Plus, Users, Coins, ChevronRight, X, Send, Trash2, RefreshCw,
  UserPlus, Copy, Shield, ShieldCheck, Globe, Settings, BarChart3, Zap,
} from 'lucide-react';
import {
  orgAPI,
  type Organization,
  type OrgMember,
  type OrgInvite,
  type OrgCreateUserRequest,
  type OrgCreateUserResponse,
} from '../../api/organizations';
import { useAuth } from '../../contexts/AuthContext';
import toast from 'react-hot-toast';

/* ------------------------------------------------------------------ */
/*  Shared input / label class strings                                */
/* ------------------------------------------------------------------ */
const labelCls = 'block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-1.5';
const inputCls =
  'w-full px-4 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)]';
const cancelBtnCls =
  'flex-1 py-2.5 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-secondary)] font-medium rounded-xl transition-colors hover:bg-[var(--bg-card)]';
const accentBtnCls =
  'flex-1 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all';

const COMMON_COUNTRIES = [
  { code: 'US', name: 'United States' }, { code: 'IN', name: 'India' },
  { code: 'GB', name: 'United Kingdom' }, { code: 'CA', name: 'Canada' },
  { code: 'AU', name: 'Australia' }, { code: 'DE', name: 'Germany' },
  { code: 'FR', name: 'France' }, { code: 'JP', name: 'Japan' },
  { code: 'SG', name: 'Singapore' }, { code: 'AE', name: 'UAE' },
  { code: 'BR', name: 'Brazil' }, { code: 'NL', name: 'Netherlands' },
  { code: 'SE', name: 'Sweden' }, { code: 'KR', name: 'South Korea' },
  { code: 'IL', name: 'Israel' }, { code: 'CH', name: 'Switzerland' },
  { code: 'IT', name: 'Italy' }, { code: 'ES', name: 'Spain' },
  { code: 'MX', name: 'Mexico' }, { code: 'ZA', name: 'South Africa' },
];

const AVAILABLE_FEATURES = [
  { key: 'hybrid_generation', label: 'Hybrid Generation' },
  { key: 'correct_flow', label: 'Correct Flow' },
  { key: 'chat_refinement', label: 'Chat Refinement' },
  { key: 'image_upload', label: 'Image Upload' },
  { key: 'stl_export', label: 'STL Export' },
  { key: 'step_export', label: 'STEP Export' },
];

export default function OrganizationManagement() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedOrg, setSelectedOrg] = useState<Organization | null>(null);
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [invites, setInvites] = useState<OrgInvite[]>([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showCreditModal, setShowCreditModal] = useState(false);
  const [showCreateUserModal, setShowCreateUserModal] = useState(false);
  const [showEditOrgModal, setShowEditOrgModal] = useState(false);
  const [showUsagePanel, setShowUsagePanel] = useState(false);
  const [orgUsage, setOrgUsage] = useState<import('../../api/organizations').OrgCreditUsage[]>([]);

  // Create org form
  const [newName, setNewName] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [newSeats, setNewSeats] = useState(5);
  const [newCanAdminCreateUsers, setNewCanAdminCreateUsers] = useState(false);
  const [newCanAdminMakeAdmins, setNewCanAdminMakeAdmins] = useState(false);
  const [newInitialCredits, setNewInitialCredits] = useState(3);
  const [newAllowedCountries, setNewAllowedCountries] = useState<string[]>([]);
  const [newAllowedFeatures, setNewAllowedFeatures] = useState<string[]>([]);

  // Edit org form
  const [editName, setEditName] = useState('');
  const [editSeats, setEditSeats] = useState(5);
  const [editCanAdminCreateUsers, setEditCanAdminCreateUsers] = useState(false);
  const [editCanAdminMakeAdmins, setEditCanAdminMakeAdmins] = useState(false);
  const [editInitialCredits, setEditInitialCredits] = useState(3);
  const [editAllowedCountries, setEditAllowedCountries] = useState<string[]>([]);
  const [editAllowedFeatures, setEditAllowedFeatures] = useState<string[]>([]);

  // Invite form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('member');

  // Credit grant
  const [creditAmount, setCreditAmount] = useState(100);
  const [creditDesc, setCreditDesc] = useState('');

  // Create user in org form
  const [createUserEmail, setCreateUserEmail] = useState('');
  const [createUserUsername, setCreateUserUsername] = useState('');
  const [createUserFullName, setCreateUserFullName] = useState('');
  const [createUserPhone, setCreateUserPhone] = useState('');
  const [createUserRole, setCreateUserRole] = useState('member');
  const [createUserSendEmail, setCreateUserSendEmail] = useState(true);
  const [createUserResult, setCreateUserResult] = useState<OrgCreateUserResponse | null>(null);
  const [createUserLoading, setCreateUserLoading] = useState(false);

  /* ---------------------------------------------------------------- */
  /*  Data fetching                                                   */
  /* ---------------------------------------------------------------- */
  const fetchOrgs = useCallback(async () => {
    setLoading(true);
    try {
      if (isSuperAdmin) {
        const data = await orgAPI.listOrgs();
        setOrgs(data);
      } else {
        // Org admin: fetch only their own org
        try {
          const myOrg = await orgAPI.getMyOrg();
          setOrgs([myOrg]);
          setSelectedOrg(myOrg);
        } catch {
          setOrgs([]);
        }
      }
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => { fetchOrgs(); }, [fetchOrgs]);

  const selectOrg = async (org: Organization) => {
    setSelectedOrg(org);
    try {
      const [m, i] = await Promise.all([
        orgAPI.listMembers(org.id),
        orgAPI.listInvites(org.id),
      ]);
      setMembers(m);
      setInvites(i);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  /* ---------------------------------------------------------------- */
  /*  Handlers                                                        */
  /* ---------------------------------------------------------------- */
  const handleCreateOrg = async () => {
    if (!newName || !newSlug) return;
    try {
      await orgAPI.createOrg({
        name: newName,
        slug: newSlug,
        max_seats: newSeats,
        can_admin_create_users: newCanAdminCreateUsers,
        can_admin_make_admins: newCanAdminMakeAdmins,
        initial_credits: newInitialCredits,
        allowed_countries: newAllowedCountries.length > 0 ? newAllowedCountries : undefined,
        allowed_features: newAllowedFeatures.length > 0 ? newAllowedFeatures : undefined,
      });
      toast.success('Organization created');
      setShowCreateModal(false);
      setNewName(''); setNewSlug(''); setNewSeats(5);
      setNewCanAdminCreateUsers(false); setNewCanAdminMakeAdmins(false); setNewInitialCredits(3);
      setNewAllowedCountries([]); setNewAllowedFeatures([]);
      fetchOrgs();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const openEditOrg = () => {
    if (!selectedOrg) return;
    setEditName(selectedOrg.name);
    setEditSeats(selectedOrg.max_seats);
    setEditCanAdminCreateUsers(selectedOrg.can_admin_create_users);
    setEditCanAdminMakeAdmins(selectedOrg.can_admin_make_admins);
    setEditInitialCredits(selectedOrg.initial_credits);
    setEditAllowedCountries(selectedOrg.allowed_countries || []);
    setEditAllowedFeatures(selectedOrg.allowed_features || []);
    setShowEditOrgModal(true);
  };

  const handleEditOrg = async () => {
    if (!selectedOrg) return;
    try {
      const updated = await orgAPI.updateOrg(selectedOrg.id, {
        name: editName,
        max_seats: editSeats,
        can_admin_create_users: editCanAdminCreateUsers,
        can_admin_make_admins: editCanAdminMakeAdmins,
        initial_credits: editInitialCredits,
        allowed_countries: editAllowedCountries,
        allowed_features: editAllowedFeatures,
      });
      toast.success('Organization updated');
      setShowEditOrgModal(false);
      setSelectedOrg(updated);
      fetchOrgs();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const fetchOrgUsage = async () => {
    if (!selectedOrg) return;
    try {
      const usage = await orgAPI.getOrgUsage(selectedOrg.id);
      setOrgUsage(usage);
      setShowUsagePanel(true);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleInvite = async () => {
    if (!selectedOrg || !inviteEmail) return;
    try {
      await orgAPI.createInvite(selectedOrg.id, inviteEmail, inviteRole);
      toast.success(`Invite sent to ${inviteEmail}`);
      setShowInviteModal(false);
      setInviteEmail(''); setInviteRole('member');
      const i = await orgAPI.listInvites(selectedOrg.id);
      setInvites(i);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleGrantCredits = async () => {
    if (!selectedOrg) return;
    try {
      await orgAPI.grantOrgCredits(selectedOrg.id, creditAmount, creditDesc || undefined);
      toast.success(`Granted ${creditAmount} credits`);
      setShowCreditModal(false);
      setCreditAmount(100); setCreditDesc('');
      fetchOrgs();
      if (selectedOrg) selectOrg(selectedOrg);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleRemoveMember = async (userId: string) => {
    if (!selectedOrg) return;
    try {
      await orgAPI.removeMember(selectedOrg.id, userId);
      toast.success('Member removed');
      const m = await orgAPI.listMembers(selectedOrg.id);
      setMembers(m);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    if (!selectedOrg) return;
    try {
      await orgAPI.revokeInvite(selectedOrg.id, inviteId);
      toast.success('Invite revoked');
      const i = await orgAPI.listInvites(selectedOrg.id);
      setInvites(i);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleChangeRole = async (userId: string, newRole: string) => {
    if (!selectedOrg) return;
    try {
      await orgAPI.changeMemberRole(selectedOrg.id, userId, newRole);
      toast.success('Role updated');
      const m = await orgAPI.listMembers(selectedOrg.id);
      setMembers(m);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleCreateUser = async () => {
    if (!selectedOrg || !createUserEmail || !createUserUsername) return;
    setCreateUserLoading(true);
    try {
      const payload: OrgCreateUserRequest = {
        email: createUserEmail,
        username: createUserUsername,
        role: createUserRole,
        send_email: createUserSendEmail,
      };
      if (createUserFullName.trim()) payload.full_name = createUserFullName.trim();
      if (createUserPhone.trim()) payload.phone = createUserPhone.trim();

      const result = await orgAPI.createUserInOrg(selectedOrg.id, payload);
      setCreateUserResult(result);
      toast.success(result.message || 'User created successfully');
      // Refresh members list
      const m = await orgAPI.listMembers(selectedOrg.id);
      setMembers(m);
      fetchOrgs();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setCreateUserLoading(false);
    }
  };

  const resetCreateUserModal = () => {
    setShowCreateUserModal(false);
    setCreateUserEmail('');
    setCreateUserUsername('');
    setCreateUserFullName('');
    setCreateUserPhone('');
    setCreateUserRole('member');
    setCreateUserSendEmail(true);
    setCreateUserResult(null);
    setCreateUserLoading(false);
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      toast.success('Copied to clipboard');
    }).catch(() => {
      toast.error('Failed to copy');
    });
  };

  /* ---------------------------------------------------------------- */
  /*  Render helpers                                                  */
  /* ---------------------------------------------------------------- */
  const PermissionBadges = ({ org }: { org: Organization }) => (
    <div className="flex flex-wrap items-center gap-1.5 mt-2">
      {org.can_admin_create_users && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 text-[10px] font-semibold tracking-wide">
          <UserPlus className="w-2.5 h-2.5" />
          Can Create Users
        </span>
      )}
      {org.can_admin_make_admins && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-400 text-[10px] font-semibold tracking-wide">
          <ShieldCheck className="w-2.5 h-2.5" />
          Can Make Admins
        </span>
      )}
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-400 text-[10px] font-semibold tracking-wide">
        <Coins className="w-2.5 h-2.5" />
        {org.initial_credits} initial cr.
      </span>
      {org.allowed_countries && org.allowed_countries.length > 0 && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-400 text-[10px] font-semibold tracking-wide">
          <Globe className="w-2.5 h-2.5" />
          {org.allowed_countries.length} countries
        </span>
      )}
      {org.allowed_features && org.allowed_features.length > 0 && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-500/15 text-purple-400 text-[10px] font-semibold tracking-wide">
          <Zap className="w-2.5 h-2.5" />
          {org.allowed_features.length} features
        </span>
      )}
    </div>
  );

  /* ---------------------------------------------------------------- */
  /*  Render                                                          */
  /* ---------------------------------------------------------------- */
  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-lg md:text-xl font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
          Organizations
        </h1>
        <div className="flex items-center gap-2">
          <button onClick={fetchOrgs} className="p-2 text-[var(--text-muted)] hover:text-[var(--text-secondary)] rounded-lg transition-colors">
            <RefreshCw className="w-4 h-4" />
          </button>
          {isSuperAdmin && (
            <button
              onClick={() => setShowCreateModal(true)}
              className="flex items-center gap-1.5 px-3 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-xs font-semibold rounded-xl transition-all"
              style={{ fontFamily: 'var(--font-heading)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              Create Org
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* ── Org List ────────────────────────────────────────── */}
        <div className="lg:col-span-1 space-y-2">
          {loading ? (
            <div className="py-8 text-center text-sm text-[var(--text-muted)]">Loading...</div>
          ) : orgs.length === 0 ? (
            <div className="py-8 text-center text-sm text-[var(--text-muted)]">No organizations yet</div>
          ) : (
            orgs.map((org) => (
              <button
                key={org.id}
                onClick={() => selectOrg(org)}
                className={`w-full text-left rounded-xl border p-4 transition-colors ${
                  selectedOrg?.id === org.id
                    ? 'border-[var(--accent)]/30 bg-[var(--accent-subtle)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 hover:bg-white/[0.03]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-purple-400" />
                    <span className="font-medium text-sm text-[var(--text-primary)]">{org.name}</span>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-[var(--text-subtle)]" />
                </div>
                <div className="flex items-center gap-3 mt-2 text-[11px] text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                  <span>{org.member_count}/{org.max_seats} seats</span>
                  <span>{org.remaining_credits} credits</span>
                  {!org.is_active && <span className="text-[var(--error)]">inactive</span>}
                </div>
                <PermissionBadges org={org} />
              </button>
            ))
          )}
        </div>

        {/* ── Org Detail ──────────────────────────────────────── */}
        <div className="lg:col-span-2">
          {selectedOrg ? (
            <div className="space-y-4">
              {/* Header */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-5">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-lg font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
                    {selectedOrg.name}
                  </h2>
                  <span className="text-[11px] font-mono text-[var(--text-muted)]">{selectedOrg.slug}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div>
                    <span className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider block" style={{ fontFamily: 'var(--font-mono)' }}>Members</span>
                    <span className="text-lg font-bold text-[var(--text-primary)]">{selectedOrg.member_count} / {selectedOrg.max_seats}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider block" style={{ fontFamily: 'var(--font-mono)' }}>Credits Left</span>
                    <span className="text-lg font-bold text-[var(--text-primary)]">{selectedOrg.remaining_credits}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider block" style={{ fontFamily: 'var(--font-mono)' }}>Initial Credits</span>
                    <span className="text-lg font-bold text-[var(--text-primary)]">{selectedOrg.initial_credits}</span>
                  </div>
                  <div className="flex items-end justify-end gap-2">
                    {isSuperAdmin && (
                      <button onClick={openEditOrg} className="p-2 text-[var(--text-muted)] hover:text-cyan-400 hover:bg-cyan-400/10 rounded-lg transition-colors" title="Edit org settings">
                        <Settings className="w-4 h-4" />
                      </button>
                    )}
                    <button onClick={fetchOrgUsage} className="p-2 text-[var(--text-muted)] hover:text-amber-400 hover:bg-amber-400/10 rounded-lg transition-colors" title="Credit usage breakdown">
                      <BarChart3 className="w-4 h-4" />
                    </button>
                    <button onClick={() => setShowInviteModal(true)} className="p-2 text-[var(--text-muted)] hover:text-purple-400 hover:bg-purple-400/10 rounded-lg transition-colors" title="Invite member">
                      <Send className="w-4 h-4" />
                    </button>
                    {selectedOrg.can_admin_create_users && (
                      <button onClick={() => setShowCreateUserModal(true)} className="p-2 text-[var(--text-muted)] hover:text-emerald-400 hover:bg-emerald-400/10 rounded-lg transition-colors" title="Create user in org">
                        <UserPlus className="w-4 h-4" />
                      </button>
                    )}
                    {isSuperAdmin && (
                      <button onClick={() => setShowCreditModal(true)} className="p-2 text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/10 rounded-lg transition-colors" title="Grant credits">
                        <Coins className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Permission badges in detail header */}
                <PermissionBadges org={selectedOrg} />
              </div>

              {/* Geofencing & Features Info */}
              {((selectedOrg.allowed_countries && selectedOrg.allowed_countries.length > 0) || (selectedOrg.allowed_features && selectedOrg.allowed_features.length > 0)) && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-4">
                  {selectedOrg.allowed_countries && selectedOrg.allowed_countries.length > 0 && (
                    <div className="mb-3">
                      <h3 className="text-sm font-semibold text-[var(--text-secondary)] mb-2" style={{ fontFamily: 'var(--font-heading)' }}>
                        <Globe className="w-4 h-4 inline mr-1.5 text-cyan-400" />Geofencing
                      </h3>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedOrg.allowed_countries.map(code => {
                          const country = COMMON_COUNTRIES.find(c => c.code === code);
                          return (
                            <span key={code} className="px-2 py-0.5 rounded-md bg-cyan-500/10 text-cyan-400 text-[11px] font-medium" style={{ fontFamily: 'var(--font-mono)' }}>
                              {country ? country.name : code}
                            </span>
                          );
                        })}
                      </div>
                      <p className="text-[10px] text-[var(--text-muted)] mt-1.5">Users outside these countries will be blocked from using the platform.</p>
                    </div>
                  )}
                  {selectedOrg.allowed_features && selectedOrg.allowed_features.length > 0 && (
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--text-secondary)] mb-2" style={{ fontFamily: 'var(--font-heading)' }}>
                        <Zap className="w-4 h-4 inline mr-1.5 text-purple-400" />Allowed Features
                      </h3>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedOrg.allowed_features.map(feat => {
                          const feature = AVAILABLE_FEATURES.find(f => f.key === feat);
                          return (
                            <span key={feat} className="px-2 py-0.5 rounded-md bg-purple-500/10 text-purple-400 text-[11px] font-medium">
                              {feature ? feature.label : feat}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Credit Usage Breakdown */}
              {showUsagePanel && orgUsage.length > 0 && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-4">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-semibold text-[var(--text-secondary)]" style={{ fontFamily: 'var(--font-heading)' }}>
                      <BarChart3 className="w-4 h-4 inline mr-1.5 text-amber-400" />Credit Usage by Member
                    </h3>
                    <button onClick={() => setShowUsagePanel(false)} className="p-1 text-[var(--text-subtle)] hover:text-[var(--text-secondary)] rounded transition-colors">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="space-y-2">
                    {orgUsage.map((u) => (
                      <div key={u.user_id} className="flex items-center justify-between py-1.5 px-3 rounded-lg hover:bg-white/[0.02]">
                        <div>
                          <span className="text-sm font-medium text-[var(--text-primary)]">{u.username}</span>
                          <span className="text-xs text-[var(--text-muted)] ml-2">{u.email}</span>
                        </div>
                        <span className="text-sm font-bold text-amber-400" style={{ fontFamily: 'var(--font-mono)' }}>{u.credits_used}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Members */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-4">
                <h3 className="text-sm font-semibold text-[var(--text-secondary)] mb-3" style={{ fontFamily: 'var(--font-heading)' }}>
                  <Users className="w-4 h-4 inline mr-1.5" />Members
                </h3>
                {members.length === 0 ? (
                  <p className="text-sm text-[var(--text-muted)]">No members yet</p>
                ) : (
                  <div className="space-y-2">
                    {members.map((m) => (
                      <div key={m.user_id} className="flex items-center justify-between py-2 px-3 rounded-lg hover:bg-white/[0.02]">
                        <div>
                          <span className="text-sm font-medium text-[var(--text-primary)]">{m.username}</span>
                          <span className="text-xs text-[var(--text-muted)] ml-2">{m.email}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <select
                            value={m.role}
                            onChange={(e) => handleChangeRole(m.user_id, e.target.value)}
                            className="px-2 py-1 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg text-xs text-[var(--text-secondary)] focus:outline-none"
                          >
                            <option value="member">Member</option>
                            <option value="org_admin">Org Admin</option>
                          </select>
                          <button onClick={() => handleRemoveMember(m.user_id)} className="p-1 text-[var(--text-subtle)] hover:text-[var(--error)] rounded transition-colors">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Pending Invites */}
              {invites.length > 0 && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-4">
                  <h3 className="text-sm font-semibold text-[var(--text-secondary)] mb-3" style={{ fontFamily: 'var(--font-heading)' }}>
                    Pending Invites
                  </h3>
                  <div className="space-y-2">
                    {invites.map((inv) => (
                      <div key={inv.id} className="flex items-center justify-between py-2 px-3 rounded-lg hover:bg-white/[0.02]">
                        <div>
                          <span className="text-sm text-[var(--text-primary)]">{inv.email}</span>
                          <span className="text-[10px] text-[var(--text-muted)] ml-2 uppercase">{inv.role}</span>
                        </div>
                        <button onClick={() => handleRevokeInvite(inv.id)} className="p-1 text-[var(--text-subtle)] hover:text-[var(--error)] rounded transition-colors">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-12 text-center">
              <Building2 className="w-8 h-8 text-[var(--text-subtle)] mx-auto mb-3" />
              <p className="text-sm text-[var(--text-muted)]">Select an organization to manage</p>
            </div>
          )}
        </div>
      </div>

      {/* ────────────────────────────────────────────────────────── */}
      {/*  Create Org Modal                                         */}
      {/* ────────────────────────────────────────────────────────── */}
      {showCreateModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setShowCreateModal(false)}>
          <div className="w-full max-w-md mx-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-[var(--text-primary)] mb-4" style={{ fontFamily: 'var(--font-heading)' }}>Create Organization</h3>
            <div className="space-y-3">
              <div>
                <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>Name</label>
                <input type="text" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Acme Corp" className={inputCls} />
              </div>
              <div>
                <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>Slug</label>
                <input type="text" value={newSlug} onChange={(e) => setNewSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))} placeholder="acme-corp" className={inputCls} />
              </div>
              <div>
                <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>Max Seats</label>
                <input type="number" value={newSeats} onChange={(e) => setNewSeats(Number(e.target.value))} min={1} max={1000} className={inputCls} />
              </div>
              <div>
                <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>Default credits for new users</label>
                <input type="number" value={newInitialCredits} onChange={(e) => setNewInitialCredits(Number(e.target.value))} min={0} max={100000} className={inputCls} />
              </div>

              {/* Geofencing */}
              <div>
                <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>
                  <Globe className="w-3 h-3 inline mr-1" />Geofencing (allowed countries)
                </label>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl">
                  {COMMON_COUNTRIES.map(c => (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => setNewAllowedCountries(prev => prev.includes(c.code) ? prev.filter(x => x !== c.code) : [...prev, c.code])}
                      className={`px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors ${
                        newAllowedCountries.includes(c.code) ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30' : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-secondary)] border border-transparent'
                      }`}
                    >
                      {c.code} — {c.name}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-[var(--text-subtle)] mt-1">Leave empty to allow all countries.</p>
              </div>

              {/* Allowed Features */}
              <div>
                <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>
                  <Zap className="w-3 h-3 inline mr-1" />Allowed Features
                </label>
                <div className="flex flex-wrap gap-1.5 p-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl">
                  {AVAILABLE_FEATURES.map(f => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setNewAllowedFeatures(prev => prev.includes(f.key) ? prev.filter(x => x !== f.key) : [...prev, f.key])}
                      className={`px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors ${
                        newAllowedFeatures.includes(f.key) ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30' : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-secondary)] border border-transparent'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-[var(--text-subtle)] mt-1">Leave empty to allow all features.</p>
              </div>

              {/* Permission checkboxes */}
              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2.5 cursor-pointer group">
                  <input
                    type="checkbox"
                    checked={newCanAdminCreateUsers}
                    onChange={(e) => setNewCanAdminCreateUsers(e.target.checked)}
                    className="w-4 h-4 rounded border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--accent)] focus:ring-[var(--accent)] focus:ring-offset-0"
                  />
                  <span className="text-sm text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-colors">
                    Allow org admins to create users
                  </span>
                </label>
                <label className="flex items-center gap-2.5 cursor-pointer group">
                  <input
                    type="checkbox"
                    checked={newCanAdminMakeAdmins}
                    onChange={(e) => setNewCanAdminMakeAdmins(e.target.checked)}
                    className="w-4 h-4 rounded border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--accent)] focus:ring-[var(--accent)] focus:ring-offset-0"
                  />
                  <span className="text-sm text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-colors">
                    Allow org admins to promote admins
                  </span>
                </label>
              </div>

              <div className="flex gap-3 pt-2">
                <button onClick={() => setShowCreateModal(false)} className={cancelBtnCls}>Cancel</button>
                <button onClick={handleCreateOrg} className={accentBtnCls} style={{ fontFamily: 'var(--font-heading)' }}>Create</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────── */}
      {/*  Invite Modal                                             */}
      {/* ────────────────────────────────────────────────────────── */}
      {showInviteModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setShowInviteModal(false)}>
          <div className="w-full max-w-sm mx-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-[var(--text-primary)] mb-4" style={{ fontFamily: 'var(--font-heading)' }}>Invite Member</h3>
            <div className="space-y-3">
              <div>
                <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>Email</label>
                <input type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="user@company.com" className={inputCls} />
              </div>
              <div>
                <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>Role</label>
                <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)} className={inputCls}>
                  <option value="member">Member</option>
                  <option value="org_admin">Org Admin</option>
                </select>
              </div>
              <div className="flex gap-3 pt-2">
                <button onClick={() => setShowInviteModal(false)} className={cancelBtnCls}>Cancel</button>
                <button onClick={handleInvite} className="flex-1 py-2.5 bg-purple-500 hover:bg-purple-600 text-white text-sm font-semibold rounded-xl transition-all" style={{ fontFamily: 'var(--font-heading)' }}>Send Invite</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────── */}
      {/*  Grant Credits Modal                                      */}
      {/* ────────────────────────────────────────────────────────── */}
      {showCreditModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setShowCreditModal(false)}>
          <div className="w-full max-w-sm mx-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-[var(--text-primary)] mb-4" style={{ fontFamily: 'var(--font-heading)' }}>Grant Credits to {selectedOrg?.name}</h3>
            <div className="space-y-3">
              <div>
                <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>Amount</label>
                <input type="number" value={creditAmount} onChange={(e) => setCreditAmount(Number(e.target.value))} min={1} max={100000} className={inputCls} />
              </div>
              <div>
                <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>Description</label>
                <input type="text" value={creditDesc} onChange={(e) => setCreditDesc(e.target.value)} placeholder="Monthly allocation" className={inputCls} />
              </div>
              <div className="flex gap-3 pt-2">
                <button onClick={() => setShowCreditModal(false)} className={cancelBtnCls}>Cancel</button>
                <button onClick={handleGrantCredits} className={accentBtnCls} style={{ fontFamily: 'var(--font-heading)' }}>Grant {creditAmount} Credits</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────── */}
      {/*  Create User in Org Modal                                 */}
      {/* ────────────────────────────────────────────────────────── */}
      {/* ────────────────────────────────────────────────────────── */}
      {/*  Edit Org Modal                                          */}
      {/* ────────────────────────────────────────────────────────── */}
      {showEditOrgModal && selectedOrg && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setShowEditOrgModal(false)}>
          <div className="w-full max-w-lg mx-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
                <Settings className="w-4 h-4 inline mr-1.5" />Edit {selectedOrg.name}
              </h3>
              <button onClick={() => setShowEditOrgModal(false)} className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>Name</label>
                <input type="text" value={editName} onChange={(e) => setEditName(e.target.value)} className={inputCls} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>Max Seats</label>
                  <input type="number" value={editSeats} onChange={(e) => setEditSeats(Number(e.target.value))} min={1} max={1000} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>Initial Credits</label>
                  <input type="number" value={editInitialCredits} onChange={(e) => setEditInitialCredits(Number(e.target.value))} min={0} max={100000} className={inputCls} />
                </div>
              </div>

              {/* Geofencing */}
              <div>
                <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>
                  <Globe className="w-3 h-3 inline mr-1 text-cyan-400" />Geofencing (allowed countries)
                </label>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl">
                  {COMMON_COUNTRIES.map(c => (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => setEditAllowedCountries(prev => prev.includes(c.code) ? prev.filter(x => x !== c.code) : [...prev, c.code])}
                      className={`px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors ${
                        editAllowedCountries.includes(c.code) ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30' : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-secondary)] border border-transparent'
                      }`}
                    >
                      {c.code} — {c.name}
                    </button>
                  ))}
                </div>
                {editAllowedCountries.length > 0 && (
                  <div className="flex items-center gap-2 mt-1.5">
                    <span className="text-[10px] text-cyan-400" style={{ fontFamily: 'var(--font-mono)' }}>{editAllowedCountries.length} selected</span>
                    <button type="button" onClick={() => setEditAllowedCountries([])} className="text-[10px] text-[var(--text-muted)] hover:text-[var(--error)] transition-colors">Clear all</button>
                  </div>
                )}
                <p className="text-[10px] text-[var(--text-subtle)] mt-1">Empty = allow all countries.</p>
              </div>

              {/* Allowed Features */}
              <div>
                <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>
                  <Zap className="w-3 h-3 inline mr-1 text-purple-400" />Allowed Features
                </label>
                <div className="flex flex-wrap gap-1.5 p-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl">
                  {AVAILABLE_FEATURES.map(f => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setEditAllowedFeatures(prev => prev.includes(f.key) ? prev.filter(x => x !== f.key) : [...prev, f.key])}
                      className={`px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors ${
                        editAllowedFeatures.includes(f.key) ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30' : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-secondary)] border border-transparent'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-[var(--text-subtle)] mt-1">Empty = allow all features.</p>
              </div>

              {/* Permission checkboxes */}
              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2.5 cursor-pointer group">
                  <input type="checkbox" checked={editCanAdminCreateUsers} onChange={(e) => setEditCanAdminCreateUsers(e.target.checked)} className="w-4 h-4 rounded border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--accent)] focus:ring-[var(--accent)] focus:ring-offset-0" />
                  <span className="text-sm text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-colors">Allow org admins to create users</span>
                </label>
                <label className="flex items-center gap-2.5 cursor-pointer group">
                  <input type="checkbox" checked={editCanAdminMakeAdmins} onChange={(e) => setEditCanAdminMakeAdmins(e.target.checked)} className="w-4 h-4 rounded border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--accent)] focus:ring-[var(--accent)] focus:ring-offset-0" />
                  <span className="text-sm text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-colors">Allow org admins to promote admins</span>
                </label>
              </div>

              <div className="flex gap-3 pt-2">
                <button onClick={() => setShowEditOrgModal(false)} className={cancelBtnCls}>Cancel</button>
                <button onClick={handleEditOrg} className="flex-1 py-2.5 bg-cyan-500 hover:bg-cyan-600 text-white text-sm font-semibold rounded-xl transition-all" style={{ fontFamily: 'var(--font-heading)' }}>Save Changes</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showCreateUserModal && selectedOrg && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={resetCreateUserModal}>
          <div className="w-full max-w-md mx-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
                Create User in {selectedOrg.name}
              </h3>
              <button onClick={resetCreateUserModal} className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>

            {createUserResult ? (
              /* ── Success view with temp password ── */
              <div className="space-y-4">
                <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <Shield className="w-4 h-4 text-emerald-400" />
                    <span className="text-sm font-semibold text-emerald-400">User Created Successfully</span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] mb-3">{createUserResult.message}</p>

                  <div className="space-y-2">
                    <div>
                      <span className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider block" style={{ fontFamily: 'var(--font-mono)' }}>Email</span>
                      <span className="text-sm text-[var(--text-primary)]">{createUserResult.email}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider block" style={{ fontFamily: 'var(--font-mono)' }}>Username</span>
                      <span className="text-sm text-[var(--text-primary)]">{createUserResult.username}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider block mb-1" style={{ fontFamily: 'var(--font-mono)' }}>Temporary Password</span>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 px-3 py-2 bg-[var(--bg-root)] border border-[var(--border-subtle)] rounded-lg text-sm text-[var(--accent)] select-all" style={{ fontFamily: 'var(--font-mono)' }}>
                          {createUserResult.temp_password}
                        </code>
                        <button
                          onClick={() => copyToClipboard(createUserResult.temp_password)}
                          className="p-2 text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/10 rounded-lg transition-colors"
                          title="Copy password"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    {createUserResult.must_change_password && (
                      <p className="text-[11px] text-amber-400 mt-1">User must change password on first login.</p>
                    )}
                  </div>
                </div>
                <button onClick={resetCreateUserModal} className="w-full py-2.5 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-secondary)] font-medium rounded-xl transition-colors hover:bg-[var(--bg-card)]">
                  Done
                </button>
              </div>
            ) : (
              /* ── Create user form ── */
              <div className="space-y-3">
                <div>
                  <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>Email *</label>
                  <input type="email" value={createUserEmail} onChange={(e) => setCreateUserEmail(e.target.value)} placeholder="user@company.com" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>Username *</label>
                  <input type="text" value={createUserUsername} onChange={(e) => setCreateUserUsername(e.target.value)} placeholder="jdoe" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>Full Name</label>
                  <input type="text" value={createUserFullName} onChange={(e) => setCreateUserFullName(e.target.value)} placeholder="Jane Doe" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>Phone</label>
                  <input type="tel" value={createUserPhone} onChange={(e) => setCreateUserPhone(e.target.value)} placeholder="+1 555-0100" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>Role</label>
                  <select value={createUserRole} onChange={(e) => setCreateUserRole(e.target.value)} className={inputCls}>
                    <option value="member">Member</option>
                    <option value="org_admin">Org Admin</option>
                  </select>
                </div>

                <label className="flex items-center gap-2.5 cursor-pointer group pt-1">
                  <input
                    type="checkbox"
                    checked={createUserSendEmail}
                    onChange={(e) => setCreateUserSendEmail(e.target.checked)}
                    className="w-4 h-4 rounded border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--accent)] focus:ring-[var(--accent)] focus:ring-offset-0"
                  />
                  <span className="text-sm text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-colors">
                    Send welcome email with credentials
                  </span>
                </label>

                <div className="flex gap-3 pt-2">
                  <button onClick={resetCreateUserModal} className={cancelBtnCls}>Cancel</button>
                  <button
                    onClick={handleCreateUser}
                    disabled={createUserLoading || !createUserEmail || !createUserUsername}
                    className={`flex-1 py-2.5 text-sm font-semibold rounded-xl transition-all ${
                      createUserLoading || !createUserEmail || !createUserUsername
                        ? 'bg-emerald-500/40 text-emerald-200/60 cursor-not-allowed'
                        : 'bg-emerald-500 hover:bg-emerald-600 text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-heading)' }}
                  >
                    {createUserLoading ? 'Creating...' : 'Create User'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
