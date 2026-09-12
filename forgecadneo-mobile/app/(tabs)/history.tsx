import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getApiErrorMessage } from '@/src/api/client';
import { deleteSession, getRecentSessions, updateSessionDescription } from '@/src/api/generation';
import type { SessionListItem } from '@/src/types/api';

const PAGE_SIZE = 20;

export default function HistoryScreen() {
  const router = useRouter();
  const [sessions, setSessions] = useState<SessionListItem[]>([]);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [renaming, setRenaming] = useState<SessionListItem | null>(null);
  const [renameValue, setRenameValue] = useState('');

  // The backend only supports `limit` (no offset), so "load more" re-requests
  // a larger window and replaces the list.
  const loadSessions = useCallback(async (nextLimit: number) => {
    try {
      const response = await getRecentSessions(nextLimit);
      setSessions(response.sessions);
      setLimit(nextLimit);
      setError('');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load sessions'));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
      setIsLoadingMore(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadSessions(limit);
    }, [loadSessions, limit]),
  );

  const handleRefresh = () => {
    setIsRefreshing(true);
    loadSessions(PAGE_SIZE);
  };

  const hasMore = sessions.length >= limit;

  const handleLoadMore = () => {
    if (isLoading || isLoadingMore || !hasMore) return;
    setIsLoadingMore(true);
    loadSessions(limit + PAGE_SIZE);
  };

  const handleDelete = (session: SessionListItem) => {
    Alert.alert('Delete Session', 'Are you sure you want to delete this session? This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteSession(session.session_id);
            setSessions((prev) => prev.filter((s) => s.session_id !== session.session_id));
          } catch (err) {
            Alert.alert('Error', getApiErrorMessage(err, 'Failed to delete session'));
          }
        },
      },
    ]);
  };

  const submitRename = async () => {
    if (!renaming) return;
    const description = renameValue.trim();
    const target = renaming;
    setRenaming(null);
    if (!description || description === target.description) return;
    try {
      await updateSessionDescription(target.session_id, description);
      setSessions((prev) => prev.map((s) => (s.session_id === target.session_id ? { ...s, description } : s)));
    } catch (err) {
      Alert.alert('Error', getApiErrorMessage(err, 'Failed to rename session'));
    }
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    const diffDays = Math.floor((Date.now() - date.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays === 0) return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return date.toLocaleDateString([], { weekday: 'short' });
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  const renderItem = ({ item }: { item: SessionListItem }) => (
    <TouchableOpacity
      style={styles.sessionCard}
      onPress={() => router.push({ pathname: '/viewer/[sessionId]', params: { sessionId: item.session_id } })}
      activeOpacity={0.8}
    >
      <View style={styles.sessionIcon}>
        <Ionicons name="cube" size={24} color="#3b82f6" />
      </View>
      <View style={styles.sessionInfo}>
        <Text style={styles.sessionName} numberOfLines={2}>{item.description || 'Untitled session'}</Text>
        <Text style={styles.sessionDate}>{formatDate(item.created_at)}</Text>
      </View>
      <View style={styles.sessionActions}>
        <TouchableOpacity
          onPress={() => {
            setRenameValue(item.description ?? '');
            setRenaming(item);
          }}
          style={styles.actionButton}
          hitSlop={8}
        >
          <Ionicons name="create-outline" size={20} color="#6b7280" />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => handleDelete(item)} style={styles.actionButton} hitSlop={8}>
          <Ionicons name="trash-outline" size={20} color="#ef4444" />
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>History</Text>
      </View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#3b82f6" />
        </View>
      ) : (
        <FlatList
          data={sessions}
          keyExtractor={(item) => item.session_id}
          renderItem={renderItem}
          contentContainerStyle={[styles.listContent, sessions.length === 0 && styles.listContentEmpty]}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor="#3b82f6" colors={['#3b82f6']} />}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.5}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Ionicons name="construct-outline" size={64} color="#374151" />
              <Text style={styles.emptyTitle}>{error ? 'Could not load history' : 'No generations yet'}</Text>
              <Text style={styles.emptySubtitle}>{error || 'Create your first CAD model using the Generate tab'}</Text>
              <TouchableOpacity
                style={styles.emptyAction}
                onPress={() => (error ? loadSessions(limit) : router.push('/(tabs)/generate'))}
              >
                <Text style={styles.emptyActionText}>{error ? 'Retry' : 'Start Generating'}</Text>
              </TouchableOpacity>
            </View>
          }
          ListFooterComponent={
            isLoadingMore ? (
              <View style={styles.loadMore}>
                <ActivityIndicator size="small" color="#6b7280" />
              </View>
            ) : null
          }
        />
      )}

      <Modal visible={renaming !== null} animationType="fade" transparent onRequestClose={() => setRenaming(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Rename Session</Text>
            <TextInput
              style={styles.modalInput}
              value={renameValue}
              onChangeText={setRenameValue}
              placeholder="Session name"
              placeholderTextColor="#6b7280"
              autoFocus
              onSubmitEditing={submitRename}
            />
            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.modalButtonCancel} onPress={() => setRenaming(null)}>
                <Text style={styles.modalButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalButtonPrimary} onPress={submitRename}>
                <Text style={styles.modalButtonText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0f',
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: '#fff',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    paddingBottom: 100,
  },
  listContentEmpty: {
    flexGrow: 1,
  },
  separator: {
    height: 12,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
    minHeight: 400,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#fff',
    marginTop: 16,
  },
  emptySubtitle: {
    fontSize: 15,
    color: '#6b7280',
    marginTop: 8,
    textAlign: 'center',
  },
  emptyAction: {
    marginTop: 24,
    backgroundColor: '#3b82f6',
    borderRadius: 12,
    paddingHorizontal: 24,
    paddingVertical: 14,
  },
  emptyActionText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#fff',
  },
  sessionCard: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1f2937',
    borderRadius: 14,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  sessionIcon: {
    width: 48,
    height: 48,
    borderRadius: 10,
    backgroundColor: '#0a0a0f',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#1f2937',
  },
  sessionInfo: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  sessionName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#fff',
    lineHeight: 20,
  },
  sessionDate: {
    fontSize: 12,
    color: '#6b7280',
    fontWeight: '500',
  },
  sessionActions: {
    flexDirection: 'row',
    gap: 8,
  },
  actionButton: {
    width: 36,
    height: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0a0a0f',
  },
  loadMore: {
    paddingVertical: 20,
    alignItems: 'center',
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
    padding: 20,
    gap: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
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
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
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
  modalButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#fff',
  },
});
