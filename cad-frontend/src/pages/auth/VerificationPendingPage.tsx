import { useState, useEffect } from 'react';
import { useLocation, Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Mail, RefreshCw, ArrowLeft, KeyRound } from 'lucide-react';
import { authAPI } from '../../api/auth';

export default function VerificationPendingPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const email = (location.state as any)?.email || '';
  const [cooldown, setCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState<'success' | 'error'>('success');

  // Code verification
  const [code, setCode] = useState('');
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    if (cooldown > 0) {
      const timer = setTimeout(() => setCooldown(cooldown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [cooldown]);

  const handleResend = async () => {
    if (!email || cooldown > 0) return;
    setResending(true);
    setMessage('');
    try {
      await authAPI.resendVerification(email);
      setMessage('Verification email sent! Check your inbox.');
      setMessageType('success');
      setCooldown(60);
    } catch {
      setMessage('Failed to resend. Please try again later.');
      setMessageType('error');
    } finally {
      setResending(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !code.trim() || code.trim().length !== 6) {
      setMessage('Please enter the 6-digit code from your email.');
      setMessageType('error');
      return;
    }
    setVerifying(true);
    setMessage('');
    try {
      await authAPI.verifyCode(email, code.trim());
      setMessage('Email verified successfully!');
      setMessageType('success');
      setTimeout(() => navigate('/login'), 1500);
    } catch (err: any) {
      setMessage(err.message || 'Invalid code. Please try again.');
      setMessageType('error');
    } finally {
      setVerifying(false);
    }
  };

  const inputClass =
    'w-full px-4 py-3 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)] focus:ring-1 focus:ring-[var(--accent)]/20 transition-all text-center tracking-[0.3em] font-mono text-lg';

  return (
    <div className="min-h-screen bg-[var(--bg-root)] flex items-center justify-center relative grain-overlay">
      <div className="fixed inset-0 dot-grid pointer-events-none" />

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="relative w-full max-w-[440px] mx-4"
      >
        <div className="text-center mb-8">
          <motion.div
            initial={{ scale: 0.8 }}
            animate={{ scale: 1 }}
            transition={{ delay: 0.15, type: 'spring', stiffness: 200 }}
            className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-[var(--accent-muted)] mb-5"
          >
            <Mail className="w-8 h-8 text-[var(--accent)]" />
          </motion.div>
          <h1
            className="text-2xl font-bold text-[var(--text-primary)] tracking-tight mb-2"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            Check your email
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            We sent a verification link and code to
          </p>
          {email && (
            <p className="text-sm font-semibold text-[var(--accent)] mt-1">{email}</p>
          )}
        </div>

        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60 backdrop-blur-sm p-7">
          <div className="space-y-4">
            {/* Code verification form */}
            <form onSubmit={handleVerifyCode} className="space-y-3">
              <div className="flex items-center gap-2 mb-1">
                <KeyRound className="w-4 h-4 text-[var(--accent)]" />
                <label
                  className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  Enter verification code
                </label>
              </div>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                maxLength={6}
                className={inputClass}
                disabled={verifying}
              />
              <button
                type="submit"
                disabled={verifying || code.trim().length !== 6}
                className="w-full flex items-center justify-center gap-2 py-3 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-lg shadow-[var(--accent-glow)]/50"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                {verifying ? 'Verifying...' : 'Verify Email'}
              </button>
            </form>

            {/* Divider */}
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-[var(--border-subtle)]" />
              </div>
              <div className="relative flex justify-center">
                <span
                  className="px-3 bg-[var(--bg-surface)] text-[10px] font-medium text-[var(--text-subtle)] uppercase tracking-wider"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  or click the link in your email
                </span>
              </div>
            </div>

            {/* Help tips */}
            <div className="rounded-xl bg-[var(--bg-elevated)]/60 border border-[var(--border-subtle)] p-4">
              <p className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2" style={{ fontFamily: 'var(--font-mono)' }}>
                Didn't receive it?
              </p>
              <ul className="text-xs text-[var(--text-subtle)] space-y-1.5 leading-relaxed">
                <li>Check your <strong className="text-[var(--text-muted)]">spam</strong> or <strong className="text-[var(--text-muted)]">junk</strong> folder</li>
                <li>Make sure <strong className="text-[var(--text-muted)]">noreply@neocodehub.com</strong> isn't blocked</li>
                <li>Wait a minute and try resending below</li>
              </ul>
            </div>

            {/* Feedback */}
            {message && (
              <motion.p
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className={`text-xs rounded-xl px-4 py-3 ${
                  messageType === 'success'
                    ? 'text-[var(--success)] bg-[var(--success)]/10 border border-[var(--success)]/20'
                    : 'text-[var(--error)] bg-[var(--error)]/10 border border-[var(--error)]/20'
                }`}
              >
                {message}
              </motion.p>
            )}

            {/* Resend */}
            <button
              onClick={handleResend}
              disabled={cooldown > 0 || resending || !email}
              className="w-full flex items-center justify-center gap-2 py-3 bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] hover:border-[var(--border-default)] text-sm text-[var(--text-secondary)] font-medium rounded-xl transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <RefreshCw className={`w-4 h-4 ${resending ? 'animate-spin' : ''}`} />
              {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend verification email'}
            </button>

            <div className="pt-1 text-center">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 text-sm text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors font-medium"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to login
              </Link>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
