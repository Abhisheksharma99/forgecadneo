import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Loader2, ArrowLeft, Mail, KeyRound, Lock, CheckCircle, Check, X } from 'lucide-react';
import { Logo } from '../../components/Logo';
import { authAPI } from '../../api/auth';
import { PasswordStrengthIndicator, isPasswordValid } from '../../components/PasswordStrengthIndicator';
import toast from 'react-hot-toast';

type Step = 'email' | 'code';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [step, setStep] = useState<Step>('email');

  // Code-based reset fields
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isResetting, setIsResetting] = useState(false);

  const navigate = useNavigate();

  const inputClass =
    'w-full px-4 py-3 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)] focus:ring-1 focus:ring-[var(--accent)]/20 transition-all';

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }

    setIsLoading(true);

    try {
      await authAPI.forgotPassword(trimmedEmail);
      setStep('code');
    } catch (err: any) {
      setError(err.message || 'Failed to send reset email. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetWithCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (code.length !== 6) {
      setError('Please enter the 6-digit code from your email.');
      return;
    }
    if (!isPasswordValid(newPassword)) {
      setError('Password does not meet all strength requirements.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsResetting(true);

    try {
      await authAPI.resetPasswordWithCode(email.trim(), code, newPassword);
      toast.success('Password reset successfully! You can now sign in.');
      navigate('/login');
    } catch (err: any) {
      setError(err.message || 'Password reset failed. Please try again.');
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-root)] flex items-center justify-center relative grain-overlay">
      {/* Dot grid */}
      <div className="fixed inset-0 dot-grid pointer-events-none" />

      {/* Ambient glow */}
      <div
        className="fixed top-[-20%] left-[-10%] w-[500px] h-[500px] rounded-full pointer-events-none"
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
            Reset your password
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            {step === 'email'
              ? "Enter your email and we'll send you a reset code"
              : 'Enter the code from your email and choose a new password'}
          </p>
        </div>

        {/* Form Card */}
        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60 backdrop-blur-sm p-7">
          {step === 'email' && (
            <form onSubmit={handleSendEmail} className="space-y-5">
              <div>
                <label
                  className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  Email
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-subtle)]" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className={`${inputClass} pl-11`}
                    required
                    disabled={isLoading}
                    autoFocus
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
                    Sending...
                  </>
                ) : (
                  'Send Reset Email'
                )}
              </button>
            </form>
          )}

          {step === 'code' && (
            <>
              {/* Success banner */}
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-[var(--success)]/10 border border-[var(--success)]/20 mb-5"
              >
                <CheckCircle className="w-4 h-4 text-[var(--success)] mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs text-[var(--success)] font-medium">
                    Check your email for a reset link
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-relaxed">
                    We sent a code to <span className="text-[var(--accent)] font-medium">{email.trim()}</span>.
                    Check your spam folder if you don't see it.
                  </p>
                </div>
              </motion.div>

              <form onSubmit={handleResetWithCode} className="space-y-4">
                <div>
                  <label
                    className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    6-Digit Code
                  </label>
                  <div className="relative">
                    <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-subtle)]" />
                    <input
                      type="text"
                      value={code}
                      onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      maxLength={6}
                      className={`${inputClass} pl-11 font-mono tracking-[0.3em]`}
                      required
                      disabled={isResetting}
                      autoFocus
                    />
                  </div>
                </div>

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
                      disabled={isResetting}
                      minLength={8}
                    />
                  </div>
                  <PasswordStrengthIndicator password={newPassword} />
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
                      disabled={isResetting}
                      minLength={8}
                    />
                  </div>
                  {confirmPassword && (
                    <div className="flex items-center gap-1.5 mt-1.5">
                      {newPassword === confirmPassword ? (
                        <><Check className="w-3 h-3 text-[var(--success)]" /><span className="text-[10px] text-[var(--success)]" style={{ fontFamily: 'var(--font-mono)' }}>Passwords match</span></>
                      ) : (
                        <><X className="w-3 h-3 text-[var(--error)]" /><span className="text-[10px] text-[var(--error)]" style={{ fontFamily: 'var(--font-mono)' }}>Passwords do not match</span></>
                      )}
                    </div>
                  )}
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
                  disabled={isResetting}
                  className="w-full flex items-center justify-center gap-2 py-3.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-[var(--accent-glow)]/50 hover:shadow-xl hover:shadow-[var(--accent-glow)]"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  {isResetting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Resetting...
                    </>
                  ) : (
                    'Reset Password'
                  )}
                </button>
              </form>
            </>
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
          Remembered your password?{' '}
          <Link to="/login" className="text-[var(--accent)] hover:underline">
            Sign in
          </Link>
        </p>
      </motion.div>
    </div>
  );
}
