/**
 * API Key management — create, list, revoke API keys
 */
import { useState, useEffect, useCallback } from 'react';
import { Key, Plus, Trash2, Copy, RefreshCw, X, AlertTriangle, Clock, Shield } from 'lucide-react';
import { apiKeysAPI, type ApiKey, type ApiKeyCreated } from '../../api/apiKeys';
import toast from 'react-hot-toast';

const labelCls = 'block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-1.5';
const inputCls =
  'w-full px-4 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)]';

export default function APIKeysPage() {
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyExpiry, setNewKeyExpiry] = useState<number | undefined>(undefined);
  const [createdKey, setCreatedKey] = useState<ApiKeyCreated | null>(null);
  const [creating, setCreating] = useState(false);

  const fetchKeys = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiKeysAPI.list();
      setKeys(data);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchKeys(); }, [fetchKeys]);

  const handleCreate = async () => {
    if (!newKeyName.trim()) return;
    setCreating(true);
    try {
      const result = await apiKeysAPI.create(newKeyName.trim(), undefined, newKeyExpiry);
      setCreatedKey(result);
      fetchKeys();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (keyId: string) => {
    try {
      await apiKeysAPI.revoke(keyId);
      toast.success('API key revoked');
      fetchKeys();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text).then(() => toast.success('Copied!')).catch(() => toast.error('Copy failed'));
  };

  const closeCreateModal = () => {
    setShowCreateModal(false);
    setNewKeyName('');
    setNewKeyExpiry(undefined);
    setCreatedKey(null);
    setCreating(false);
  };

  const activeKeys = keys.filter(k => k.is_active);
  const revokedKeys = keys.filter(k => !k.is_active);

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-lg md:text-xl font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
          API Keys
        </h1>
        <div className="flex items-center gap-2">
          <button onClick={fetchKeys} className="p-2 text-[var(--text-muted)] hover:text-[var(--text-secondary)] rounded-lg transition-colors">
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-xs font-semibold rounded-xl transition-all"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            Create Key
          </button>
        </div>
      </div>

      {/* Security notice */}
      <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 flex items-start gap-3">
        <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-sm text-[var(--text-secondary)] font-medium">API keys grant programmatic access to your account.</p>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">Keep keys secure. Revoke any key you suspect has been compromised.</p>
        </div>
      </div>

      {/* Active Keys */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60">
        <div className="p-4 border-b border-[var(--border-subtle)]">
          <h2 className="text-sm font-semibold text-[var(--text-secondary)]" style={{ fontFamily: 'var(--font-heading)' }}>
            <Key className="w-4 h-4 inline mr-1.5 text-[var(--accent)]" />Active Keys ({activeKeys.length})
          </h2>
        </div>
        {loading ? (
          <div className="p-8 text-center text-sm text-[var(--text-muted)]">Loading...</div>
        ) : activeKeys.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--text-muted)]">No active API keys</div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {activeKeys.map(k => (
              <div key={k.id} className="flex items-center justify-between p-4 hover:bg-white/[0.02]">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-[var(--text-primary)]">{k.name}</span>
                    <code className="px-1.5 py-0.5 text-[10px] bg-[var(--bg-elevated)] text-[var(--text-muted)] rounded" style={{ fontFamily: 'var(--font-mono)' }}>
                      {k.key_prefix}...
                    </code>
                  </div>
                  <div className="flex items-center gap-3 mt-1 text-[11px] text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                    <span>Created {new Date(k.created_at).toLocaleDateString()}</span>
                    {k.last_used && <span>Last used {new Date(k.last_used).toLocaleDateString()}</span>}
                    {k.expires_at && (
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Expires {new Date(k.expires_at).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  onClick={() => handleRevoke(k.id)}
                  className="p-2 text-[var(--text-subtle)] hover:text-[var(--error)] hover:bg-[var(--error)]/10 rounded-lg transition-colors"
                  title="Revoke key"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Revoked Keys */}
      {revokedKeys.length > 0 && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40">
          <div className="p-4 border-b border-[var(--border-subtle)]">
            <h2 className="text-sm font-semibold text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-heading)' }}>
              Revoked ({revokedKeys.length})
            </h2>
          </div>
          <div className="divide-y divide-[var(--border-subtle)]">
            {revokedKeys.map(k => (
              <div key={k.id} className="flex items-center p-4 opacity-50">
                <div>
                  <span className="text-sm text-[var(--text-muted)] line-through">{k.name}</span>
                  <code className="ml-2 px-1.5 py-0.5 text-[10px] bg-[var(--bg-elevated)] text-[var(--text-subtle)] rounded" style={{ fontFamily: 'var(--font-mono)' }}>
                    {k.key_prefix}...
                  </code>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Create Key Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={closeCreateModal}>
          <div className="w-full max-w-md mx-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
                {createdKey ? 'Key Created' : 'Create API Key'}
              </h3>
              <button onClick={closeCreateModal} className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>

            {createdKey ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <Shield className="w-4 h-4 text-emerald-400" />
                    <span className="text-sm font-semibold text-emerald-400">Copy your API key now</span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] mb-3">
                    This is the only time you'll see the full key. Store it securely.
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 px-3 py-2 bg-[var(--bg-root)] border border-[var(--border-subtle)] rounded-lg text-xs text-[var(--accent)] select-all break-all" style={{ fontFamily: 'var(--font-mono)' }}>
                      {createdKey.raw_key}
                    </code>
                    <button
                      onClick={() => copyToClipboard(createdKey.raw_key)}
                      className="p-2 text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/10 rounded-lg transition-colors flex-shrink-0"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <button onClick={closeCreateModal} className="w-full py-2.5 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-secondary)] font-medium rounded-xl transition-colors hover:bg-[var(--bg-card)]">
                  Done
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>Key Name</label>
                  <input type="text" value={newKeyName} onChange={(e) => setNewKeyName(e.target.value)} placeholder="My integration key" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls} style={{ fontFamily: 'var(--font-mono)' }}>Expiry (days, optional)</label>
                  <input
                    type="number"
                    value={newKeyExpiry ?? ''}
                    onChange={(e) => setNewKeyExpiry(e.target.value ? Number(e.target.value) : undefined)}
                    placeholder="No expiry"
                    min={1}
                    max={365}
                    className={inputCls}
                  />
                  <p className="text-[10px] text-[var(--text-subtle)] mt-1">Leave empty for a key that never expires.</p>
                </div>
                <div className="flex gap-3 pt-2">
                  <button onClick={closeCreateModal} className="flex-1 py-2.5 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-secondary)] font-medium rounded-xl transition-colors hover:bg-[var(--bg-card)]">
                    Cancel
                  </button>
                  <button
                    onClick={handleCreate}
                    disabled={creating || !newKeyName.trim()}
                    className="flex-1 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all disabled:opacity-50"
                    style={{ fontFamily: 'var(--font-heading)' }}
                  >
                    {creating ? 'Creating...' : 'Create Key'}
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
