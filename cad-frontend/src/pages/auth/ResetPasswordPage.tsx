import { useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Loader2, ArrowLeft, Lock, AlertTriangle } from 'lucide-react';
import { Logo } from '../../components/Logo';
import { authAPI } from '../../api/auth';
import toast from 'react-hot-toast';

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const navigate = useNavigate();

  const inputClass =
    'w-full px-4 py-3 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)] focus:ring-1 focus:ring-[var(--accent)]/20 transition-all';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsLoading(true);

    try {
      await authAPI.resetPassword(token!, newPassword);
      toast.success('Password reset successfully! You can now sign in.');
      navigate('/login');
    } catch (err: any) {
      setError(err.message || 'Password reset failed. The link may have expired.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-root)] flex items-center justify-center relative grain-overlay">
      {/* Dot grid */}
      <div className="fixed inset-0 dot-grid pointer-events-none" />

      {/* Ambient glow */}
      <div
        className="fixed bottom-[-20%] right-[-10%] w-[500px] h-[500px] rounded-full pointer-events-none"
        style={{
          background: 'radial-gradient(circle, rgba(232,162,62,0.05) 0%, transparent 70%)',
        }}
      />

      {/* Back to home */}
      <motion.button
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.3 }}
        onClick={() => navigate('/')}
        className="fixed top-6 left-6 flex items-center gap-2 text-sm text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors z-10"
      >
        <ArrowLeft className="w-4 h-4" />
        Home
      </motion.button>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="relative w-full max-w-[400px] mx-4"
      >
        {/* Logo + Title */}
        <div className="text-center mb-10">
          <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.15, type: 'spring', stiffness: 200 }}
            className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[var(--accent-muted)] mb-5"
          >
            <Logo size={28} className="text-[var(--accent)]" />
          </motion.div>
          <h1
            className="text-2xl font-bold text-[var(--text-primary)] tracking-tight mb-2"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            Set a new password
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            Choose a strong password for your account
          </p>
        </div>

        {/* Form Card */}
        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60 backdrop-blur-sm p-7">
          {!token ? (
            /* No token error state */
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-4"
            >
              <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-[var(--error)]/10 border border-[var(--error)]/20">
                <AlertTriangle className="w-4 h-4 text-[var(--error)] mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs text-[var(--error)] font-medium">
                    Invalid or missing reset token
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-relaxed">
                    This password reset link is invalid or has expired. Please request a new one.
                  </p>
                </div>
              </div>

              <Link
                to="/forgot-password"
                className="w-full flex items-center justify-center gap-2 py-3.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all shadow-lg shadow-[var(--accent-glow)]/50 hover:shadow-xl hover:shadow-[var(--accent-glow)]"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                Request New Reset Link
              </Link>
            </motion.div>
          ) : (
            /* Password reset form */
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label
                  className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  New Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-subtle)]" />
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Create a strong password"
                    className={`${inputClass} pl-11`}
                    required
                    disabled={isLoading}
                    minLength={8}
                    autoFocus
                  />
                </div>
                <p
                  className="text-[10px] text-[var(--text-subtle)] mt-1.5"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  min 8 characters
                </p>
              </div>

              <div>
                <label
                  className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-subtle)]" />
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat your password"
                    className={`${inputClass} pl-11`}
                    required
                    disabled={isLoading}
                    minLength={8}
                  />
                </div>
              </div>

              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="px-4 py-3 rounded-xl bg-[var(--error)]/10 border border-[var(--error)]/20 text-xs text-[var(--error)]"
                >
                  {error}
                </motion.div>
              )}

              <button
                type="submit"
                disabled={isLoading}
                className="w-full flex items-center justify-center gap-2 py-3.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-[var(--accent-glow)]/50 hover:shadow-xl hover:shadow-[var(--accent-glow)]"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Resetting...
                  </>
                ) : (
                  'Reset Password'
                )}
              </button>
            </form>
          )}

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[var(--border-subtle)]" />
            </div>
            <div className="relative flex justify-center">
              <span
                className="px-4 bg-[var(--bg-surface)] text-[10px] font-medium text-[var(--text-subtle)] uppercase tracking-wider"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                or
              </span>
            </div>
          </div>

          <div className="text-center">
            <Link
              to="/login"
              className="text-sm text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors font-medium"
            >
              Back to login
            </Link>
          </div>
        </div>

        <p className="text-center text-[10px] text-[var(--text-subtle)] mt-6">
          Need a new link?{' '}
          <Link to="/forgot-password" className="text-[var(--accent)] hover:underline">
            Request password reset
          </Link>
        </p>
      </motion.div>
    </div>
  );
}
