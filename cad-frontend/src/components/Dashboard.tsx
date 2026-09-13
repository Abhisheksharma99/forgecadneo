/**
 * Dashboard — Obsidian Forge aesthetic
 * Session management with warm amber accents and premium surfaces.
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Clock,
  FileText,
  Settings,
  LogOut,
  Box,
  History,
  ChevronRight,
  Calendar,
  RefreshCw,
  AlertCircle,
  Trash2,
  Wand2,
  Shield,
  Edit3,
  Building2,
  Search,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useRecentSessions, useAPIHealth, useDeleteSession, useUpdateSessionDescription } from '../hooks/useQueries';
import { useWorkflowStore } from '../store/workflowStore';
import { useAppModeStore } from '../store/appModeStore';
import { getSession } from '../api/hybridAPI';
import { queryKeys } from '../lib/queryClient';
import { CreditBadge } from './CreditBadge';
import { Logo } from './Logo';
import { FlipToggle } from './FlipToggle';

interface SessionCardProps {
  session: {
    session_id: string;
    description: string | null;
    created_at: string;
    updated_at: string | null;
  };
  onClick: () => void;
  onDelete: (e: React.MouseEvent) => void;
  isDeleting?: boolean;
  isLoading?: boolean;
  isEditing?: boolean;
  editTitle: string;
  onEditTitleChange: (title: string) => void;
  onEditTitleCommit: () => void;
  onRenameStart: (e: React.MouseEvent) => void;
  onRenameCancel: () => void;
  index: number;
}

function SessionCard({ session, onClick, onDelete, isDeleting, isLoading, isEditing, editTitle, onEditTitleChange, onEditTitleCommit, onRenameStart, onRenameCancel, index }: SessionCardProps) {
  const createdDate = new Date(session.created_at);
  const updatedDate = session.updated_at ? new Date(session.updated_at) : null;
  const displayTitle = session.description?.replace(/^(Created from prompt|Generated from engineering drawing):\s*/i, '') || 'Untitled Model';

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.04, duration: 0.3 }}
      onClick={isEditing ? undefined : onClick}
      className={`group cursor-pointer ${isDeleting || isLoading ? 'opacity-60 pointer-events-none' : ''}`}
    >
      <div className="relative rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 hover:bg-[var(--bg-elevated)] hover:border-[var(--border-default)] transition-all duration-300 overflow-hidden">
        {/* Left accent bar */}
        <div className="absolute left-0 top-0 bottom-0 w-[2px] bg-[var(--accent)]/20 group-hover:bg-[var(--accent)]/60 transition-colors" />

        <div className="flex items-start gap-4 p-5 pl-6">
          <div className="w-10 h-10 rounded-lg bg-[var(--accent-subtle)] flex items-center justify-center flex-shrink-0 group-hover:bg-[var(--accent-muted)] transition-colors">
            <Box className="w-4.5 h-4.5 text-[var(--accent)]/70 group-hover:text-[var(--accent)] transition-colors" />
          </div>
          <div className="flex-1 min-w-0">
            {isEditing ? (
              <input
                autoFocus
                value={editTitle}
                onChange={(e) => onEditTitleChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    onEditTitleCommit();
                  } else if (e.key === 'Escape') {
                    onRenameCancel();
                  }
                }}
                onBlur={() => onEditTitleCommit()}
                onClick={(e) => e.stopPropagation()}
                className="w-full text-sm font-semibold text-[var(--text-primary)] bg-[var(--bg-elevated)] border border-[var(--accent)]/40 rounded-md px-2 py-1 outline-none focus:border-[var(--accent)] transition-colors"
                style={{ fontFamily: 'var(--font-heading)' }}
              />
            ) : (
              <h3
                className="text-sm font-semibold text-[var(--text-primary)] truncate group-hover:text-[var(--accent)] transition-colors"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                {displayTitle}
              </h3>
            )}
            <div className="flex items-center gap-3 mt-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                <Calendar className="w-3 h-3" />
                {createdDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                <Clock className="w-3 h-3" />
                {createdDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
            {updatedDate && (
              <div className="flex items-center gap-1.5 mt-1.5 text-[10px] text-[var(--text-subtle)]" style={{ fontFamily: 'var(--font-mono)' }}>
                <RefreshCw className="w-2.5 h-2.5" />
                modified {updatedDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={onRenameStart}
              className="p-2 text-[var(--text-subtle)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/10 rounded-lg transition-all opacity-0 group-hover:opacity-100"
              title="Rename project"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={onDelete}
              className="p-2 text-[var(--text-subtle)] hover:text-[var(--error)] hover:bg-[var(--error)]/10 rounded-lg transition-all opacity-0 group-hover:opacity-100"
              title="Delete project"
            >
              {isDeleting ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
            </button>
            {isLoading ? (
              <RefreshCw className="w-4 h-4 text-[var(--accent)] animate-spin" />
            ) : (
              <ChevronRight className="w-4 h-4 text-[var(--text-subtle)] group-hover:text-[var(--text-muted)] group-hover:translate-x-0.5 transition-all" />
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

export function Dashboard() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, logout } = useAuth();
  const workflowStore = useWorkflowStore();
  // P5.2: mode-aware session clicks and forge-only quick-actions
  const mode = useAppModeStore((s) => s.mode);
  const { data: sessions, isLoading: sessionsLoading, error: sessionsError, refetch } = useRecentSessions(10);
  const { data: health, isLoading: healthLoading } = useAPIHealth();
  const deleteSession = useDeleteSession();
  const updateDescription = useUpdateSessionDescription();
  const [showAllSessions, setShowAllSessions] = useState(false);
  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);
  const [loadingSessionId, setLoadingSessionId] = useState<string | null>(null);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const handleForceRefresh = async () => {
    queryClient.removeQueries({ queryKey: queryKeys.sessions.all });
    await refetch();
  };

  const handleNewProject = () => {
    workflowStore.clearPersistedSession();
    navigate('/app');
  };

  const handleSessionClick = async (sessionId: string) => {
    // P5.2: In draft mode always route to DraftingWorkspace with session preselected.
    if (mode === 'draft') {
      navigate(`/create?session=${sessionId}`);
      return;
    }
    setLoadingSessionId(sessionId);
    try {
      const session = await getSession(sessionId);
      if (!session.drawing_path) {
        navigate(`/create?session=${sessionId}`);
      } else {
        workflowStore.setHybridSessionId(sessionId);
        workflowStore.setCurrentStep('hybrid_preview');
        navigate(`/app?session=${sessionId}`);
      }
    } catch {
      workflowStore.setHybridSessionId(sessionId);
      workflowStore.setCurrentStep('hybrid_preview');
      navigate(`/app?session=${sessionId}`);
    } finally {
      setLoadingSessionId(null);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const handleDeleteSession = async (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    if (!confirm('Are you sure you want to delete this project? This action cannot be undone.')) {
      return;
    }
    setDeletingSessionId(sessionId);
    try {
      await deleteSession.mutateAsync(sessionId);
    } catch (error) {
      console.error('Failed to delete session:', error);
      alert('Failed to delete project. Please try again.');
    } finally {
      setDeletingSessionId(null);
    }
  };

  const handleRenameStart = (e: React.MouseEvent, session: { session_id: string; description: string | null }) => {
    e.stopPropagation();
    const currentTitle = session.description?.replace(/^(Created from prompt|Generated from engineering drawing):\s*/i, '') || '';
    setEditingSessionId(session.session_id);
    setEditTitle(currentTitle);
  };

  const handleRename = async (sessionId: string, newTitle: string) => {
    const trimmed = newTitle.trim();
    if (!trimmed) {
      setEditingSessionId(null);
      return;
    }
    try {
      await updateDescription.mutateAsync({ sessionId, description: trimmed });
    } catch (error) {
      console.error('Failed to rename session:', error);
    }
    setEditingSessionId(null);
  };

  const filteredSessions = searchQuery.trim()
    ? sessions?.filter((s) =>
        (s.description || '').toLowerCase().includes(searchQuery.toLowerCase()),
      )
    : sessions;
  const displayedSessions = showAllSessions ? filteredSessions : filteredSessions?.slice(0, 6);

  return (
    <div className="min-h-screen bg-[var(--bg-root)] relative grain-overlay">
      {/* Dot grid */}
      <div className="fixed inset-0 dot-grid pointer-events-none" />

      {/* Header */}
      <header className="sticky top-0 z-50 glass">
        <div className="max-w-6xl mx-auto px-3 md:px-6">
          <div className="flex items-center justify-between h-14 md:h-16 gap-2">
            <div className="flex items-center gap-2 md:gap-3 flex-shrink-0">
              <div className="w-8 h-8 md:w-9 md:h-9 rounded-lg bg-[var(--accent-muted)] flex items-center justify-center">
                <Logo size={16} className="text-[var(--accent)] md:hidden" />
                <Logo size={18} className="text-[var(--accent)] hidden md:block" />
              </div>
              <div className="flex items-baseline gap-2">
                <span
                  className="text-sm md:text-[15px] font-semibold text-[var(--text-primary)] tracking-tight"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  ForgeCadNeo
                </span>
                <span
                  className="hidden md:inline text-[10px] font-medium text-[var(--text-subtle)] tracking-wider uppercase"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  v1.0
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 md:gap-2">
              {/* System status — desktop only */}
              <div className="hidden lg:flex items-center gap-2.5 px-3 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                <div className={`w-1.5 h-1.5 rounded-full ${
                  healthLoading ? 'bg-[var(--text-subtle)] animate-pulse' :
                  health?.status === 'healthy' ? 'bg-[var(--success)]' : 'bg-[var(--warning)]'
                }`} />
                <span className="text-[11px] font-medium text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                  {healthLoading ? 'checking' : health?.status === 'healthy' ? 'systems ok' : 'degraded'}
                </span>
              </div>

              {/* Mode toggle */}
              <FlipToggle className="hidden md:inline-flex" />

              {/* Credits badge */}
              <CreditBadge />

              {/* Org badge — desktop only */}
              {user?.org && (
                <div
                  className="hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border bg-purple-500/5 border-purple-500/15 text-[11px] font-semibold text-purple-400"
                  style={{ fontFamily: 'var(--font-mono)' }}
                  title={`Organization: ${user.org.name} (${user.org.role_in_org})`}
                >
                  <Building2 className="w-3 h-3" />
                  {user.org.name}
                </div>
              )}

              <div className="hidden md:block h-5 w-px bg-[var(--border-subtle)] mx-1" />

              {/* User */}
              <div className="flex items-center gap-2 px-1 md:px-2 py-1">
                <div className="w-7 h-7 rounded-lg bg-[var(--accent-muted)] flex items-center justify-center">
                  <span className="text-[11px] font-bold text-[var(--accent)]" style={{ fontFamily: 'var(--font-heading)' }}>
                    {user?.username?.charAt(0).toUpperCase() || user?.email?.charAt(0).toUpperCase() || 'U'}
                  </span>
                </div>
                <span className="hidden md:block text-xs text-[var(--text-secondary)] font-medium max-w-[120px] truncate">
                  {user?.username || user?.email}
                </span>
              </div>

              {(user?.is_admin || user?.role === 'super_admin' || user?.role === 'org_admin') && (
                <button
                  onClick={() => navigate('/admin')}
                  className="p-1.5 md:p-2 text-[var(--text-subtle)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/10 rounded-lg transition-colors"
                  title="Admin Panel"
                >
                  <Shield className="w-4 h-4" />
                </button>
              )}
              <button
                onClick={() => navigate('/cam')}
                className="p-1.5 md:p-2 text-[var(--text-subtle)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/10 rounded-lg transition-colors"
                title="CAM — tool library & G-code"
              >
                <Wrench className="w-4 h-4" />
              </button>
              <button
                onClick={() => navigate('/profile')}
                className="p-1.5 md:p-2 text-[var(--text-subtle)] hover:text-[var(--text-secondary)] hover:bg-white/[0.03] rounded-lg transition-colors"
                title="Profile & Settings"
              >
                <Settings className="w-4 h-4" />
              </button>
              <button
                onClick={handleLogout}
                className="p-1.5 md:p-2 text-[var(--text-subtle)] hover:text-[var(--error)] hover:bg-[var(--error)]/10 rounded-lg transition-colors"
                title="Logout"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative max-w-6xl mx-auto px-3 md:px-6 py-6 md:py-10">
        {/* Welcome */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="mb-10"
        >
          <h2
            className="text-2xl font-bold text-[var(--text-primary)] tracking-tight"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            {user?.full_name || user?.username || 'User'}
          </h2>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            {sessions?.length || 0} project{(sessions?.length || 0) !== 1 ? 's' : ''} in your workspace
          </p>
        </motion.div>

        {/* Primary Actions */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08, duration: 0.5 }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-12"
        >
          {/* Create from Prompt */}
          <motion.button
            whileHover={{ y: -2, transition: { duration: 0.2 } }}
            onClick={() => navigate('/create')}
            className="group relative overflow-hidden rounded-2xl border border-[var(--accent)]/15 bg-gradient-to-br from-[var(--accent)]/[0.06] via-transparent to-transparent p-6 text-left transition-all duration-300 hover:border-[var(--accent)]/30 hover:from-[var(--accent)]/[0.1]"
          >
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-[var(--accent-muted)] flex items-center justify-center flex-shrink-0">
                <Wand2 className="w-5 h-5 text-[var(--accent)]" />
              </div>
              <div className="flex-1">
                <h3
                  className="text-base font-semibold text-[var(--text-primary)] mb-1.5"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  Create from Prompt
                </h3>
                <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                  Describe your model in natural language. AI generates parametric OpenSCAD code.
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--text-subtle)] mt-1 group-hover:text-[var(--accent)] group-hover:translate-x-0.5 transition-all" />
            </div>
            {/* Decorative corner glow */}
            <div className="absolute -top-12 -right-12 w-32 h-32 rounded-full bg-[var(--accent)]/[0.04] pointer-events-none" />
          </motion.button>

          {/* From Drawing — forge-only (/app route); hidden in draft mode (P5.2) */}
          {mode === 'forge' && (
            <motion.button
              whileHover={{ y: -2, transition: { duration: 0.2 } }}
              onClick={handleNewProject}
              className="group relative overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 p-6 text-left transition-all duration-300 hover:border-[var(--border-default)] hover:bg-[var(--bg-elevated)]/50"
            >
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center flex-shrink-0">
                  <Plus className="w-5 h-5 text-[var(--text-secondary)]" />
                </div>
                <div className="flex-1">
                  <h3
                    className="text-base font-semibold text-[var(--text-primary)] mb-1.5"
                    style={{ fontFamily: 'var(--font-heading)' }}
                  >
                    From Drawing
                  </h3>
                  <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                    Upload an engineering drawing. AI extracts geometry and dimensions.
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-[var(--text-subtle)] mt-1 group-hover:text-[var(--text-secondary)] group-hover:translate-x-0.5 transition-all" />
              </div>
            </motion.button>
          )}
        </motion.div>

        {/* Recent Sessions */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15, duration: 0.5 }}
        >
          <div className="flex items-center justify-between mb-5 gap-3">
            <div className="flex items-center gap-2.5">
              <History className="w-4 h-4 text-[var(--text-subtle)]" />
              <h3
                className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                {mode === 'draft' ? 'Your 3D Models' : 'Recent Sessions'}
              </h3>
              {mode === 'draft' && (
                <span
                  className="text-[11px] text-[var(--accent)] bg-[var(--accent-subtle)] border border-[var(--border-focus)] rounded-full px-2.5 py-0.5"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  click a model to generate its 2D drawing
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 flex-1 max-w-xs ml-auto">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--text-subtle)]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search projects..."
                  className="w-full pl-8 pr-3 py-1.5 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg text-xs text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)] transition-all"
                  style={{ fontFamily: 'var(--font-mono)' }}
                />
              </div>
              <button
                onClick={handleForceRefresh}
                className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-secondary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] hover:border-[var(--border-default)] rounded-lg transition-all shrink-0"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                <RefreshCw className="w-3 h-3" />
                refresh
              </button>
            </div>
          </div>

          {sessionsLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 p-5 animate-pulse">
                  <div className="flex items-start gap-4">
                    <div className="w-10 h-10 bg-[var(--bg-elevated)] rounded-lg" />
                    <div className="flex-1">
                      <div className="h-3.5 bg-[var(--bg-elevated)] rounded w-3/4 mb-2.5" />
                      <div className="h-2.5 bg-[var(--bg-elevated)]/60 rounded w-1/2" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : sessionsError ? (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 p-12 text-center">
              <AlertCircle className="w-10 h-10 text-[var(--error)]/40 mx-auto mb-4" />
              <h4
                className="text-sm font-semibold text-[var(--text-secondary)] mb-1.5"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                Failed to load sessions
              </h4>
              <p className="text-xs text-[var(--text-muted)] mb-5">Could not reach the server.</p>
              <button
                onClick={() => refetch()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[var(--accent)] bg-[var(--accent-subtle)] border border-[var(--accent)]/20 rounded-lg hover:bg-[var(--accent-muted)] transition-colors"
              >
                <RefreshCw className="w-3 h-3" />
                Retry
              </button>
            </div>
          ) : !sessions || sessions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)]/20 p-14 text-center">
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] mb-5">
                <FileText className="w-6 h-6 text-[var(--text-subtle)]" />
              </div>
              <h4
                className="text-sm font-semibold text-[var(--text-secondary)] mb-1.5"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                No sessions yet
              </h4>
              <p className="text-xs text-[var(--text-muted)] mb-6">Create your first 3D model to get started.</p>
              <button
                onClick={() => navigate('/create')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[var(--bg-root)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-xl transition-all shadow-lg shadow-[var(--accent-glow)]/50"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                <Wand2 className="w-4 h-4" />
                Create First Model
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {displayedSessions?.map((session, index) => (
                  <SessionCard
                    key={session.session_id}
                    session={session}
                    onClick={() => handleSessionClick(session.session_id)}
                    onDelete={(e) => handleDeleteSession(e, session.session_id)}
                    isDeleting={deletingSessionId === session.session_id}
                    isLoading={loadingSessionId === session.session_id}
                    isEditing={editingSessionId === session.session_id}
                    editTitle={editTitle}
                    onEditTitleChange={setEditTitle}
                    onEditTitleCommit={() => handleRename(session.session_id, editTitle)}
                    onRenameStart={(e) => handleRenameStart(e, session)}
                    onRenameCancel={() => setEditingSessionId(null)}
                    index={index}
                  />
                ))}
              </div>

              {(filteredSessions?.length || 0) > 6 && (
                <div className="mt-5 text-center">
                  <button
                    onClick={() => setShowAllSessions(!showAllSessions)}
                    className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    {showAllSessions ? '- show less' : `+ show all (${filteredSessions?.length})`}
                  </button>
                </div>
              )}
              {searchQuery && filteredSessions?.length === 0 && (
                <div className="text-center py-8">
                  <p className="text-sm text-[var(--text-muted)]">No projects match "{searchQuery}"</p>
                </div>
              )}
            </>
          )}
        </motion.div>

        {/* Capabilities strip */}
        {health && !healthLoading && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.3 }}
            className="mt-12 pt-7 border-t border-[var(--border-subtle)]"
          >
            <div className="flex items-center gap-8 flex-wrap">
              <span
                className="text-[10px] font-semibold text-[var(--text-subtle)] uppercase tracking-[0.2em]"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                Capabilities
              </span>
              {[
                { label: 'AI Generation', ok: health.capabilities?.ai_code_generation },
                { label: 'OpenSCAD', ok: health.capabilities?.openscad_execution },
                { label: 'STEP Export', ok: health.capabilities?.step_export },
              ].map((cap) => (
                <div key={cap.label} className="flex items-center gap-2">
                  <div className={`w-1.5 h-1.5 rounded-full ${cap.ok ? 'bg-[var(--success)]' : 'bg-[var(--error)]'}`} />
                  <span className="text-[11px] font-medium text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                    {cap.label}
                  </span>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </main>
    </div>
  );
}
