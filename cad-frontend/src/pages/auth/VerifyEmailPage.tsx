import { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckCircle, XCircle, Loader2, KeyRound } from 'lucide-react';
import { authAPI } from '../../api/auth';

export default function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const [status, setStatus] = useState<'loading' | 'success' | 'error' | 'code-entry'>('loading');
  const [message, setMessage] = useState('');

  // Code verification
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [codeError, setCodeError] = useState('');

  useEffect(() => {
    if (!token) {
      setStatus('code-entry');
      return;
    }

    authAPI.verifyEmail(token)
      .then((res) => {
        setStatus('success');
        setMessage(res.message);
      })
      .catch((err) => {
        setStatus('error');
        setMessage(err.message || 'Verification failed. The link may have expired.');
      });
  }, [token]);

  const handleCodeVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodeError('');
    if (!email || !code.trim() || code.trim().length !== 6) {
      setCodeError('Please enter your email and the 6-digit code.');
      return;
    }
    setVerifying(true);
    try {
      const res = await authAPI.verifyCode(email, code.trim());
      setStatus('success');
      setMessage(res.message);
    } catch (err: any) {
      setCodeError(err.message || 'Verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  const inputClass =
    'w-full px-4 py-3 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)] focus:ring-1 focus:ring-[var(--accent)]/20 transition-all';

  return (
    <div className="min-h-screen bg-[var(--bg-root)] flex items-center justify-center relative grain-overlay">
      <div className="fixed inset-0 dot-grid pointer-events-none" />

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="relative w-full max-w-[420px] mx-4 text-center"
      >
        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60 backdrop-blur-sm p-10">
          {status === 'loading' && (
            <>
              <Loader2 className="w-12 h-12 text-[var(--accent)] animate-spin mx-auto mb-4" />
              <p className="text-sm text-[var(--text-muted)]">Verifying your email...</p>
            </>
          )}

          {status === 'success' && (
            <>
              <motion.div initial={{ scale: 0.5 }} animate={{ scale: 1 }} transition={{ type: 'spring' }}>
                <CheckCircle className="w-14 h-14 text-[var(--success)] mx-auto mb-4" />
              </motion.div>
              <h1
                className="text-xl font-bold text-[var(--text-primary)] mb-2"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                Email Verified!
              </h1>
              <p className="text-sm text-[var(--text-muted)] mb-6">{message}</p>
              <Link
                to="/login"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all shadow-lg shadow-[var(--accent-glow)]/50"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                Go to Login
              </Link>
            </>
          )}

          {status === 'error' && (
            <>
              <motion.div initial={{ scale: 0.5 }} animate={{ scale: 1 }} transition={{ type: 'spring' }}>
                <XCircle className="w-14 h-14 text-[var(--error)] mx-auto mb-4" />
              </motion.div>
              <h1
                className="text-xl font-bold text-[var(--text-primary)] mb-2"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                Verification Failed
              </h1>
              <p className="text-sm text-[var(--text-muted)] mb-6">{message}</p>
              <p className="text-xs text-[var(--text-subtle)] mb-4">
                You can try verifying with your code instead.
              </p>
              <button
                onClick={() => setStatus('code-entry')}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] text-sm text-[var(--text-secondary)] font-medium rounded-xl transition-all mb-3"
              >
                <KeyRound className="w-4 h-4" />
                Enter code instead
              </button>
              <br />
              <Link
                to="/login"
                className="text-sm text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors font-medium"
              >
                Back to Login
              </Link>
            </>
          )}

          {status === 'code-entry' && (
            <>
              <KeyRound className="w-12 h-12 text-[var(--accent)] mx-auto mb-4" />
              <h1
                className="text-xl font-bold text-[var(--text-primary)] mb-2"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                Enter Verification Code
              </h1>
              <p className="text-sm text-[var(--text-muted)] mb-6">
                Enter the 6-digit code from your verification email.
              </p>
              <form onSubmit={handleCodeVerify} className="space-y-4 text-left">
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-1.5" style={{ fontFamily: 'var(--font-mono)' }}>
                    Email
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className={inputClass}
                    required
                    disabled={verifying}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-1.5" style={{ fontFamily: 'var(--font-mono)' }}>
                    Verification Code
                  </label>
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    maxLength={6}
                    className={`${inputClass} text-center tracking-[0.3em] font-mono text-lg`}
                    required
                    disabled={verifying}
                  />
                </div>

                {codeError && (
                  <motion.p
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="text-xs text-[var(--error)] bg-[var(--error)]/10 border border-[var(--error)]/20 rounded-xl px-4 py-3"
                  >
                    {codeError}
                  </motion.p>
                )}

                <button
                  type="submit"
                  disabled={verifying || code.trim().length !== 6}
                  className="w-full flex items-center justify-center gap-2 py-3 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-lg shadow-[var(--accent-glow)]/50"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  {verifying ? 'Verifying...' : 'Verify Email'}
                </button>
              </form>
              <div className="mt-5">
                <Link
                  to="/login"
                  className="text-sm text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors font-medium"
                >
                  Back to Login
                </Link>
              </div>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}
