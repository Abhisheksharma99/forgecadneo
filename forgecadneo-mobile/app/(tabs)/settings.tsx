import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/src/auth/AuthContext';
import { getApiErrorMessage } from '@/src/api/client';

export default function SettingsScreen() {
  const router = useRouter();
  const { user, logout, logoutAll, updateProfile, changePassword, deleteAccount, byok, setByokKey, removeByokKey } = useAuth();
  const [busy, setBusy] = useState<'profile' | 'password' | 'byok' | null>(null);

  const [fullName, setFullName] = useState(user?.full_name ?? '');
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [byokInput, setByokInput] = useState('');

  const handleSaveProfile = async () => {
    setBusy('profile');
    try {
      await updateProfile({ full_name: fullName.trim() });
      Alert.alert('Saved', 'Profile updated');
    } catch (err) {
      Alert.alert('Error', getApiErrorMessage(err, 'Failed to update profile'));
    } finally {
      setBusy(null);
    }
  };

  const handleChangePassword = async () => {
    if (newPassword !== confirmPassword) {
      Alert.alert('Error', 'Passwords do not match');
      return;
    }
    if (newPassword.length < 8) {
      Alert.alert('Error', 'Password must be at least 8 characters');
      return;
    }
    setBusy('password');
    try {
      await changePassword(currentPassword, newPassword);
      Alert.alert('Saved', 'Password changed');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowPasswordForm(false);
    } catch (err) {
      Alert.alert('Error', getApiErrorMessage(err, 'Failed to change password'));
    } finally {
      setBusy(null);
    }
  };

  const handleSetByokKey = async () => {
    const key = byokInput.trim();
    if (!key) {
      Alert.alert('Error', 'Please enter your OpenRouter API key');
      return;
    }
    setBusy('byok');
    try {
      await setByokKey(key);
      setByokInput('');
      Alert.alert('Saved', 'OpenRouter key saved. All models are now unlocked and billed to your OpenRouter account.');
    } catch (err) {
      Alert.alert('Error', getApiErrorMessage(err, 'Failed to save key'));
    } finally {
      setBusy(null);
    }
  };

  const handleRemoveByokKey = () => {
    Alert.alert('Remove OpenRouter Key', 'Generations will use your ForgeCad credits and plan again.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          setBusy('byok');
          try {
            await removeByokKey();
          } catch (err) {
            Alert.alert('Error', getApiErrorMessage(err, 'Failed to remove key'));
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  };

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure you want to logout?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Logout', style: 'destructive', onPress: () => logout() },
    ]);
  };

  const handleLogoutAll = () => {
    Alert.alert('Logout All Devices', 'This will sign you out everywhere, including this device.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Logout All', style: 'destructive', onPress: () => logoutAll() },
    ]);
  };

  const handleDeleteAccount = () => {
    Alert.alert('Delete Account', 'This deactivates your account and signs you out everywhere. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteAccount();
          } catch (err) {
            Alert.alert('Error', getApiErrorMessage(err, 'Failed to delete account'));
          }
        },
      },
    ]);
  };

  const renderSection = (title: string, children: React.ReactNode) => (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionContent}>{children}</View>
    </View>
  );

  const renderRow = (label: string, children: React.ReactNode, description?: string) => (
    <View style={styles.settingRow}>
      {label ? (
        <View style={styles.settingLeft}>
          <Text style={styles.settingLabel}>{label}</Text>
          {description ? <Text style={styles.settingDescription}>{description}</Text> : null}
        </View>
      ) : null}
      <View style={styles.settingRight}>{children}</View>
    </View>
  );

  const divider = <View style={styles.divider} />;
  const initial = (user?.full_name || user?.username || 'U').charAt(0).toUpperCase();

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.container}>
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <Text style={styles.headerTitle}>Settings</Text>

          <View style={styles.card}>
            <View style={styles.profileHeader}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{initial}</Text>
              </View>
              <View style={styles.profileInfo}>
                <Text style={styles.profileName}>{user?.full_name || user?.username}</Text>
                <Text style={styles.profileEmail}>{user?.email}</Text>
                <View style={styles.tierBadge}>
                  <Text style={[styles.tierText, { color: getTierColor(user?.subscription_tier) }]}>
                    {(user?.subscription_tier ?? 'free').toUpperCase()}
                  </Text>
                </View>
              </View>
            </View>
            <View style={styles.profileActions}>
              <TouchableOpacity style={styles.actionButton} onPress={() => router.push('/pricing')}>
                <Text style={styles.actionButtonText}>Manage Subscription</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.actionButtonOutline} onPress={() => router.push('/(tabs)/org')}>
                <Text style={styles.actionButtonOutlineText}>Organization</Text>
              </TouchableOpacity>
            </View>
          </View>

          {renderSection(
            'Profile',
            <>
              {renderRow(
                'Full Name',
                <TextInput style={styles.input} value={fullName} onChangeText={setFullName} placeholder="Full name" placeholderTextColor="#6b7280" />,
              )}
              {divider}
              {renderRow('Username', <Text style={styles.inputReadOnly}>@{user?.username}</Text>, 'Cannot be changed')}
              {divider}
              {renderRow('Email', <Text style={styles.inputReadOnly}>{user?.email}</Text>, user?.is_verified ? 'Verified' : 'Not verified')}
              {divider}
              {renderRow(
                '',
                <TouchableOpacity style={styles.saveButton} onPress={handleSaveProfile} disabled={busy !== null}>
                  <Text style={styles.saveButtonText}>{busy === 'profile' ? 'Saving...' : 'Save Changes'}</Text>
                </TouchableOpacity>,
              )}
            </>,
          )}

          {renderSection(
            'Security',
            <>
              {renderRow(
                'Password',
                <TouchableOpacity style={styles.linkButton} onPress={() => setShowPasswordForm((v) => !v)}>
                  <Text style={styles.linkText}>{showPasswordForm ? 'Cancel' : 'Change Password'}</Text>
                  <Ionicons name={showPasswordForm ? 'chevron-up' : 'chevron-down'} size={20} color="#6b7280" />
                </TouchableOpacity>,
              )}
              {showPasswordForm && (
                <>
                  {divider}
                  {renderRow(
                    'Current',
                    <TextInput style={styles.input} value={currentPassword} onChangeText={setCurrentPassword} placeholder="Current password" placeholderTextColor="#6b7280" secureTextEntry />,
                  )}
                  {divider}
                  {renderRow(
                    'New',
                    <TextInput style={styles.input} value={newPassword} onChangeText={setNewPassword} placeholder="New password (min 8 chars)" placeholderTextColor="#6b7280" secureTextEntry />,
                  )}
                  {divider}
                  {renderRow(
                    'Confirm',
                    <TextInput style={styles.input} value={confirmPassword} onChangeText={setConfirmPassword} placeholder="Confirm new password" placeholderTextColor="#6b7280" secureTextEntry />,
                  )}
                  {divider}
                  {renderRow(
                    '',
                    <TouchableOpacity style={[styles.saveButton, styles.saveButtonSecondary]} onPress={handleChangePassword} disabled={busy !== null}>
                      <Text style={styles.saveButtonText}>{busy === 'password' ? 'Changing...' : 'Update Password'}</Text>
                    </TouchableOpacity>,
                  )}
                </>
              )}
              {divider}
              {renderRow(
                'Sessions',
                <TouchableOpacity style={styles.linkButton} onPress={handleLogoutAll}>
                  <Text style={[styles.linkText, styles.linkTextDanger]}>Logout All Devices</Text>
                  <Ionicons name="chevron-forward" size={20} color="#6b7280" />
                </TouchableOpacity>,
              )}
            </>,
          )}

          {renderSection(
            'Bring Your Own Key (OpenRouter)',
            <>
              {renderRow(
                'Status',
                <View style={styles.byokStatus}>
                  <View style={[styles.statusDot, { backgroundColor: byok?.active ? '#22c55e' : '#6b7280' }]} />
                  <Text style={styles.statusText}>{byok?.active ? 'Active' : 'Not configured'}</Text>
                  {byok?.last4 ? <Text style={styles.statusDetail}>••••{byok.last4}</Text> : null}
                </View>,
                'Use your own OpenRouter key to unlock every model without spending credits',
              )}
              {divider}
              {byok?.active ? (
                renderRow(
                  '',
                  <TouchableOpacity style={[styles.saveButton, styles.saveButtonDanger]} onPress={handleRemoveByokKey} disabled={busy !== null}>
                    <Text style={styles.saveButtonText}>{busy === 'byok' ? 'Removing...' : 'Remove Key'}</Text>
                  </TouchableOpacity>,
                )
              ) : (
                <>
                  {renderRow(
                    'API Key',
                    <TextInput
                      style={styles.input}
                      value={byokInput}
                      onChangeText={setByokInput}
                      placeholder="sk-or-v1-..."
                      placeholderTextColor="#6b7280"
                      autoCapitalize="none"
                      autoCorrect={false}
                      secureTextEntry
                    />,
                    'From openrouter.ai/keys',
                  )}
                  {divider}
                  {renderRow(
                    '',
                    <TouchableOpacity style={styles.saveButton} onPress={handleSetByokKey} disabled={busy !== null}>
                      <Text style={styles.saveButtonText}>{busy === 'byok' ? 'Saving...' : 'Save Key'}</Text>
                    </TouchableOpacity>,
                  )}
                </>
              )}
            </>,
          )}

          {renderSection(
            'Account',
            <>
              {renderRow(
                '',
                <TouchableOpacity style={styles.dangerButton} onPress={handleLogout}>
                  <Ionicons name="log-out-outline" size={20} color="#ef4444" />
                  <Text style={styles.dangerButtonText}>Logout</Text>
                </TouchableOpacity>,
              )}
              {divider}
              {renderRow(
                '',
                <TouchableOpacity style={styles.dangerButton} onPress={handleDeleteAccount}>
                  <Ionicons name="trash-outline" size={20} color="#ef4444" />
                  <Text style={styles.dangerButtonText}>Delete Account</Text>
                </TouchableOpacity>,
              )}
            </>,
          )}

          <View style={styles.versionInfo}>
            <Text style={styles.versionText}>ForgeCad Neo Mobile v1.0.0</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function getTierColor(tier: string | undefined) {
  switch (tier) {
    case 'pro':
      return '#3b82f6';
    case 'enterprise':
      return '#f59e0b';
    default:
      return '#22c55e';
  }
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
  headerTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: '#fff',
    marginBottom: 20,
  },
  card: {
    backgroundColor: '#111827',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1f2937',
    padding: 20,
    marginBottom: 20,
  },
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginBottom: 16,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#3b82f6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 24,
    fontWeight: '700',
    color: '#fff',
  },
  profileInfo: {
    flex: 1,
  },
  profileName: {
    fontSize: 20,
    fontWeight: '700',
    color: '#fff',
  },
  profileEmail: {
    fontSize: 14,
    color: '#9ca3af',
    marginTop: 2,
  },
  tierBadge: {
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.3)',
  },
  tierText: {
    fontSize: 11,
    fontWeight: '700',
  },
  profileActions: {
    flexDirection: 'row',
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: '#1f2937',
    paddingTop: 16,
  },
  actionButton: {
    flex: 1,
    paddingVertical: 12,
    backgroundColor: '#3b82f6',
    borderRadius: 10,
    alignItems: 'center',
  },
  actionButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
  },
  actionButtonOutline: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#374151',
    alignItems: 'center',
  },
  actionButtonOutlineText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#d1d5db',
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#6b7280',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
    marginLeft: 4,
  },
  sectionContent: {
    backgroundColor: '#111827',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1f2937',
    overflow: 'hidden',
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  settingLeft: {
    flex: 1,
    gap: 4,
  },
  settingRight: {
    flex: 1.4,
    alignItems: 'flex-end',
  },
  settingLabel: {
    fontSize: 15,
    fontWeight: '500',
    color: '#fff',
  },
  settingDescription: {
    fontSize: 12,
    color: '#6b7280',
  },
  divider: {
    height: 1,
    backgroundColor: '#1f2937',
    marginHorizontal: 16,
  },
  input: {
    backgroundColor: '#0a0a0f',
    borderWidth: 1,
    borderColor: '#374151',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#fff',
    alignSelf: 'stretch',
  },
  inputReadOnly: {
    fontSize: 15,
    color: '#6b7280',
  },
  linkButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  linkText: {
    fontSize: 15,
    fontWeight: '500',
    color: '#3b82f6',
  },
  linkTextDanger: {
    color: '#ef4444',
  },
  saveButton: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    backgroundColor: '#3b82f6',
    borderRadius: 8,
  },
  saveButtonSecondary: {
    backgroundColor: '#1f2937',
    borderWidth: 1,
    borderColor: '#374151',
  },
  saveButtonDanger: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
  },
  saveButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
  },
  byokStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#d1d5db',
  },
  statusDetail: {
    fontSize: 13,
    color: '#6b7280',
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace' }),
  },
  dangerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    alignSelf: 'stretch',
  },
  dangerButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#ef4444',
  },
  versionInfo: {
    alignItems: 'center',
    paddingVertical: 24,
    opacity: 0.5,
  },
  versionText: {
    fontSize: 13,
    color: '#6b7280',
  },
});
