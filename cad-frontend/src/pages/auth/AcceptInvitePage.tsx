/**
 * Accept organization invite page
 */
import { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { CheckCircle, XCircle } from 'lucide-react';
import { orgAPI } from '../../api/organizations';
import { useAuth } from '../../contexts/AuthContext';

export default function AcceptInvitePage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { isAuthenticated, refreshAuth } = useAuth();
  const token = searchParams.get('token');

  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setMessage('Invalid invite link — no token provided.');
      return;
    }

    if (!isAuthenticated) {
      // Redirect to login with return URL
      navigate(`/login?redirect=${encodeURIComponent(`/accept-invite?token=${token}`)}`);
      return;
    }

    const accept = async () => {
      try {
        const result = await orgAPI.acceptInvite(token);
        setStatus('success');
        setMessage(result.message || 'Successfully joined the organization!');
        // Refresh auth to update org info
        try { await refreshAuth(); } catch {}
      } catch (err: any) {
        setStatus('error');
        setMessage(err.message || 'Failed to accept invite.');
      }
    };

    accept();
  }, [token, isAuthenticated, navigate, refreshAuth]);

  return (
    <div className="min-h-screen bg-[var(--bg-root)] flex items-center justify-center grain-overlay">
      <div className="max-w-sm mx-4 text-center">
        {status === 'loading' && (
          <div className="inline-block w-10 h-10 border-4 border-[var(--accent)] border-t-transparent rounded-full animate-spin" />
        )}
        {status === 'success' && (
          <>
            <CheckCircle className="w-12 h-12 text-[var(--success)] mx-auto mb-4" />
            <h1 className="text-xl font-bold text-[var(--text-primary)] mb-2" style={{ fontFamily: 'var(--font-heading)' }}>
              Welcome!
            </h1>
            <p className="text-sm text-[var(--text-muted)] mb-6">{message}</p>
            <button
              onClick={() => navigate('/dashboard')}
              className="px-6 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all"
              style={{ fontFamily: 'var(--font-heading)' }}
            >
              Go to Dashboard
            </button>
          </>
        )}
        {status === 'error' && (
          <>
            <XCircle className="w-12 h-12 text-[var(--error)] mx-auto mb-4" />
            <h1 className="text-xl font-bold text-[var(--text-primary)] mb-2" style={{ fontFamily: 'var(--font-heading)' }}>
              Invite Error
            </h1>
            <p className="text-sm text-[var(--text-muted)] mb-6">{message}</p>
            <button
              onClick={() => navigate('/dashboard')}
              className="px-6 py-2.5 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-secondary)] font-medium rounded-xl transition-colors hover:bg-[var(--bg-card)]"
            >
              Go to Dashboard
            </button>
          </>
        )}
      </div>
    </div>
  );
}
