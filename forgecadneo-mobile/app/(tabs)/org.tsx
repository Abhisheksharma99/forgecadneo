import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/src/auth/AuthContext';
import { getApiErrorMessage } from '@/src/api/client';
import {
  changeMemberRole,
  createInvite,
  getMyOrganization,
  listInvites,
  listMembers,
  removeMember,
  revokeInvite,
} from '@/src/api/orgs';
import type { OrgInvite, OrgMember, Organization } from '@/src/types/api';

type OrgRole = 'org_admin' | 'member';

/**
 * Organization tab. Organizations are created by super admins in the web
 * admin panel; here a member sees their org, and an org admin can manage
 * members and invites (the only self-service org endpoints on the backend).
 */
export default function OrgScreen() {
  const { user } = useAuth();
  const [org, setOrg] = useState<Organization | null>(null);
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [invites, setInvites] = useState<OrgInvite[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<OrgRole>('member');
  const [isInviting, setIsInviting] = useState(false);

  const isAdmin = user?.role === 'super_admin' || user?.org?.role_in_org === 'org_admin';

  const load = useCallback(async () => {
    try {
      const myOrg = await getMyOrganization();
      setOrg(myOrg);
      if (myOrg && isAdmin) {
        const [orgMembers, orgInvites] = await Promise.all([listMembers(myOrg.id), listInvites(myOrg.id)]);
        setMembers(orgMembers);
        setInvites(orgInvites.filter((invite) => !invite.accepted));
      } else {
        setMembers([]);
        setInvites([]);
      }
      setError('');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load organization'));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [isAdmin]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const handleRefresh = () => {
    setIsRefreshing(true);
    load();
  };

  const handleInvite = async () => {
    const email = inviteEmail.trim();
    if (!email || !org) return;
    setIsInviting(true);
    try {
      await createInvite(org.id, email, inviteRole);
      setShowInviteModal(false);
      setInviteEmail('');
      setInviteRole('member');
      await load();
    } catch (err) {
      Alert.alert('Error', getApiErrorMessage(err, 'Failed to send invite'));
    } finally {
      setIsInviting(false);
    }
  };

  const handleRemoveMember = (member: OrgMember) => {
    if (!org) return;
    Alert.alert('Remove Member', `Remove ${member.full_name || member.username} from ${org.name}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await removeMember(org.id, member.user_id);
            await load();
          } catch (err) {
            Alert.alert('Error', getApiErrorMessage(err, 'Failed to remove member'));
          }
        },
      },
    ]);
  };

  const handleChangeRole = async (member: OrgMember) => {
    if (!org) return;
    const nextRole: OrgRole = member.role === 'org_admin' ? 'member' : 'org_admin';
    try {
      await changeMemberRole(org.id, member.user_id, nextRole);
      await load();
    } catch (err) {
      Alert.alert('Error', getApiErrorMessage(err, 'Failed to update role'));
    }
  };

  const handleRevokeInvite = async (invite: OrgInvite) => {
    if (!org) return;
    try {
      await revokeInvite(org.id, invite.id);
      await load();
    } catch (err) {
      Alert.alert('Error', getApiErrorMessage(err, 'Failed to revoke invite'));
    }
  };

  const formatDate = (dateString: string) =>
    new Date(dateString).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });

  const roleColor = (role: OrgRole) => (role === 'org_admin' ? '#f59e0b' : '#3b82f6');

  const renderRoleBadge = (role: OrgRole) => (
    <View style={[styles.roleBadge, { backgroundColor: `${roleColor(role)}20` }]}>
      <Text style={[styles.roleBadgeText, { color: roleColor(role) }]}>{role.replace('_', ' ')}</Text>
    </View>
  );

  const renderContent = () => {
    if (isLoading) {
      return (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#3b82f6" />
        </View>
      );
    }

    if (!org) {
      return (
        <View style={styles.emptyOrg}>
          <Ionicons name="business-outline" size={48} color="#374151" />
          <Text style={styles.emptyTitle}>{error ? 'Could not load organization' : 'No organization'}</Text>
          <Text style={styles.emptySubtitle}>
            {error || "You're not a member of an organization yet. Ask your organization admin for an invite."}
          </Text>
        </View>
      );
    }

    const memberCount = isAdmin ? members.length : org.member_count;

    return (
      <>
        <View style={styles.currentOrgCard}>
          <View style={styles.currentOrgInfo}>
            <View style={styles.currentOrgAvatar}>
              <Text style={styles.currentOrgAvatarText}>{org.name.charAt(0).toUpperCase()}</Text>
            </View>
            <View style={styles.currentOrgText}>
              <Text style={styles.currentOrgName} numberOfLines={1}>{org.name}</Text>
              <Text style={styles.currentOrgSlug}>@{org.slug}</Text>
            </View>
          </View>
          <View style={styles.currentOrgStats}>
            <View style={styles.stat}>
              <Text style={styles.statValue}>{memberCount} / {org.max_seats}</Text>
              <Text style={styles.statLabel}>Seats</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.statValue}>{org.remaining_credits} / {org.total_credits}</Text>
              <Text style={styles.statLabel}>Credits</Text>
            </View>
          </View>
        </View>

        {user?.org && (
          <View style={styles.roleRow}>
            <Text style={styles.roleRowLabel}>Your role</Text>
            {renderRoleBadge(user.org.role_in_org)}
          </View>
        )}

        {isAdmin ? (
          <>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Members</Text>
              <TouchableOpacity style={styles.inviteButton} onPress={() => setShowInviteModal(true)}>
                <Ionicons name="person-add" size={16} color="#fff" />
                <Text style={styles.inviteButtonText}>Invite</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.card}>
              {members.length === 0 ? (
                <Text style={styles.emptySectionText}>No members yet</Text>
              ) : (
                members.map((member, index) => (
                  <View key={member.user_id} style={[styles.row, index > 0 && styles.rowBorder]}>
                    <View style={styles.memberAvatar}>
                      <Text style={styles.memberAvatarText}>
                        {(member.full_name || member.username).charAt(0).toUpperCase()}
                      </Text>
                    </View>
                    <View style={styles.rowText}>
                      <Text style={styles.rowTitle} numberOfLines={1}>{member.full_name || member.username}</Text>
                      <Text style={styles.rowSubtitle} numberOfLines={1}>{member.email}</Text>
                    </View>
                    {renderRoleBadge(member.role)}
                    {member.user_id !== user?.id && (
                      <>
                        <TouchableOpacity style={styles.actionIcon} onPress={() => handleChangeRole(member)} hitSlop={6}>
                          <Ionicons name={member.role === 'org_admin' ? 'arrow-down-circle-outline' : 'arrow-up-circle-outline'} size={20} color="#9ca3af" />
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.actionIconDanger} onPress={() => handleRemoveMember(member)} hitSlop={6}>
                          <Ionicons name="trash-outline" size={18} color="#ef4444" />
                        </TouchableOpacity>
                      </>
                    )}
                  </View>
                ))
              )}
            </View>

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Pending Invites</Text>
            </View>
            <View style={styles.card}>
              {invites.length === 0 ? (
                <Text style={styles.emptySectionText}>No pending invites</Text>
              ) : (
                invites.map((invite, index) => (
                  <View key={invite.id} style={[styles.row, index > 0 && styles.rowBorder]}>
                    <View style={styles.rowText}>
                      <Text style={styles.rowTitle} numberOfLines={1}>{invite.email}</Text>
                      <Text style={styles.rowSubtitle}>Expires {formatDate(invite.expires_at)}</Text>
                    </View>
                    {renderRoleBadge(invite.role)}
                    <TouchableOpacity style={styles.actionIconDanger} onPress={() => handleRevokeInvite(invite)} hitSlop={6}>
                      <Ionicons name="close" size={18} color="#ef4444" />
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </View>
          </>
        ) : (
          <View style={styles.infoCard}>
            <Ionicons name="information-circle-outline" size={20} color="#6b7280" />
            <Text style={styles.infoText}>Members and invites are managed by your organization admins.</Text>
          </View>
        )}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Details</Text>
        </View>
        <View style={styles.card}>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Allowed countries</Text>
            <Text style={styles.detailValue}>{org.allowed_countries?.length ? org.allowed_countries.join(', ') : 'All'}</Text>
          </View>
          <View style={[styles.detailRow, styles.rowBorder]}>
            <Text style={styles.detailLabel}>Credits used</Text>
            <Text style={styles.detailValue}>{org.used_credits}</Text>
          </View>
          <View style={[styles.detailRow, styles.rowBorder]}>
            <Text style={styles.detailLabel}>Created</Text>
            <Text style={styles.detailValue}>{formatDate(org.created_at)}</Text>
          </View>
        </View>
      </>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor="#3b82f6" colors={['#3b82f6']} />}
      >
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Organization</Text>
        </View>
        {renderContent()}
      </ScrollView>

      <Modal visible={showInviteModal} animationType="slide" transparent onRequestClose={() => setShowInviteModal(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBackdrop}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Invite Member</Text>
              <TouchableOpacity onPress={() => setShowInviteModal(false)}>
                <Ionicons name="close" size={28} color="#6b7280" />
              </TouchableOpacity>
            </View>
            <View style={styles.modalBody}>
              <TextInput
                style={styles.modalInput}
                value={inviteEmail}
                onChangeText={setInviteEmail}
                placeholder="Email address"
                placeholderTextColor="#6b7280"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
              />
              <Text style={styles.roleSelectorLabel}>Role</Text>
              <View style={styles.roleButtons}>
                {(['member', 'org_admin'] as const).map((role) => (
                  <TouchableOpacity
                    key={role}
                    style={[styles.roleButton, inviteRole === role && styles.roleButtonActive]}
                    onPress={() => setInviteRole(role)}
                  >
                    <Text style={[styles.roleButtonText, inviteRole === role && styles.roleButtonTextActive]}>
                      {role.replace('_', ' ')}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.modalButtonCancel} onPress={() => setShowInviteModal(false)}>
                <Text style={styles.modalButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButtonPrimary, isInviting && styles.modalButtonDisabled]}
                onPress={handleInvite}
                disabled={isInviting}
              >
                <Text style={styles.modalButtonText}>{isInviting ? 'Sending...' : 'Send Invite'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0f',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingVertical: 16,
    paddingBottom: 40,
  },
  loadingContainer: {
    paddingVertical: 80,
    alignItems: 'center',
  },
  header: {
    marginBottom: 20,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: '#fff',
  },
  currentOrgCard: {
    backgroundColor: '#111827',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1f2937',
    padding: 20,
    marginBottom: 12,
    gap: 16,
  },
  currentOrgInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  currentOrgAvatar: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#3b82f6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  currentOrgAvatarText: {
    fontSize: 20,
    fontWeight: '700',
    color: '#fff',
  },
  currentOrgText: {
    flex: 1,
  },
  currentOrgName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
  },
  currentOrgSlug: {
    fontSize: 13,
    color: '#6b7280',
  },
  currentOrgStats: {
    flexDirection: 'row',
    gap: 24,
  },
  stat: {
    flex: 1,
  },
  statValue: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
  },
  statLabel: {
    fontSize: 11,
    color: '#6b7280',
    textTransform: 'uppercase',
  },
  roleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginBottom: 20,
  },
  roleRowLabel: {
    fontSize: 13,
    color: '#9ca3af',
  },
  emptyOrg: {
    backgroundColor: '#111827',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1f2937',
    padding: 40,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
    marginTop: 16,
  },
  emptySubtitle: {
    fontSize: 14,
    color: '#6b7280',
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 20,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    marginTop: 8,
    paddingHorizontal: 4,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#6b7280',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  inviteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#3b82f6',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  inviteButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#fff',
  },
  card: {
    backgroundColor: '#111827',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1f2937',
    marginBottom: 16,
    overflow: 'hidden',
  },
  emptySectionText: {
    fontSize: 14,
    color: '#6b7280',
    padding: 20,
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
  },
  rowBorder: {
    borderTopWidth: 1,
    borderTopColor: '#1f2937',
  },
  rowText: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#fff',
  },
  rowSubtitle: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 2,
  },
  memberAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#3b82f6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberAvatarText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#fff',
  },
  roleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 20,
  },
  roleBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  actionIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0a0a0f',
  },
  actionIconDanger: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
  },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#111827',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1f2937',
    padding: 14,
    marginBottom: 16,
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    color: '#9ca3af',
    lineHeight: 18,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    padding: 14,
  },
  detailLabel: {
    fontSize: 13,
    color: '#6b7280',
  },
  detailValue: {
    fontSize: 14,
    fontWeight: '500',
    color: '#fff',
    flexShrink: 1,
    textAlign: 'right',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  modalContent: {
    backgroundColor: '#111827',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#374151',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#374151',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#fff',
  },
  modalBody: {
    padding: 20,
    gap: 12,
  },
  modalInput: {
    backgroundColor: '#0a0a0f',
    borderWidth: 1,
    borderColor: '#374151',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: '#fff',
  },
  roleSelectorLabel: {
    fontSize: 13,
    color: '#6b7280',
  },
  roleButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  roleButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#374151',
    backgroundColor: '#0a0a0f',
    alignItems: 'center',
  },
  roleButtonActive: {
    borderColor: '#3b82f6',
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
  },
  roleButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#d1d5db',
    textTransform: 'capitalize',
  },
  roleButtonTextActive: {
    color: '#3b82f6',
  },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: '#374151',
  },
  modalButtonCancel: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: '#1f2937',
    borderWidth: 1,
    borderColor: '#374151',
  },
  modalButtonPrimary: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: '#3b82f6',
  },
  modalButtonDisabled: {
    opacity: 0.5,
  },
  modalButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#fff',
  },
});
