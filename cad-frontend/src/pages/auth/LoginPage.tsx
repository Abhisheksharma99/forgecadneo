import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Loader2, ArrowLeft, Mail, RefreshCw, KeyRound } from 'lucide-react';
import { Logo } from '../../components/Logo';
import { useAuth } from '../../contexts/AuthContext';
import { authAPI } from '../../api/auth';
import toast from 'react-hot-toast';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [unverifiedEmail, setUnverifiedEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyingCode, setVerifyingCode] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setUnverifiedEmail('');
    setResendMessage('');

    // Client-side validation
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setIsLoading(true);

    try {
      await login(trimmedEmail, password);
      navigate('/dashboard');
    } catch (err: any) {
      if (err.code === 'MUST_CHANGE_PASSWORD') {
        navigate('/force-change-password');
        return;
      }
      if (err.code === 'EMAIL_NOT_VERIFIED') {
        setUnverifiedEmail(err.email || trimmedEmail);
      } else {
        setError(err.message || 'Login failed. Please check your credentials.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!unverifiedEmail || resendCooldown > 0) return;
    setResending(true);
    setResendMessage('');
    try {
      await authAPI.resendVerification(unverifiedEmail);
      setResendMessage('Verification email sent! Check your inbox (and spam/junk folder).');
      setResendCooldown(60);
      const tick = () => {
        setResendCooldown((prev) => {
          if (prev <= 1) return 0;
          setTimeout(tick, 1000);
          return prev - 1;
        });
      };
      setTimeout(tick, 1000);
    } catch {
      setResendMessage('Failed to resend. Please try again later.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-root)] flex items-center justify-center relative grain-overlay">
      {/* Dot grid */}
      <div className="fixed inset-0 dot-grid pointer-events-none" />

      {/* Ambient glow */}
      <div
        className="fixed top-[-20%] right-[-10%] w-[500px] h-[500px] rounded-full pointer-events-none"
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
            Welcome back
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            Sign in to your ForgeCadNeo account
          </p>
        </div>

        {/* Form Card */}
        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60 backdrop-blur-sm p-7">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label
                className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-4 py-3 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)] focus:ring-1 focus:ring-[var(--accent)]/20 transition-all"
                required
                disabled={isLoading}
              />
            </div>

            <div>
              <label
                className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full px-4 py-3 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)] focus:ring-1 focus:ring-[var(--accent)]/20 transition-all"
                required
                disabled={isLoading}
              />
            </div>

            <div className="flex justify-end">
              <Link to="/forgot-password" className="text-xs text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors">
                Forgot password?
              </Link>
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

            {unverifiedEmail && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/5 p-4 space-y-3"
              >
                <div className="flex items-start gap-2.5">
                  <Mail className="w-4 h-4 text-[var(--accent)] mt-0.5 shrink-0" />
                  <div className="space-y-1.5">
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      Email not verified
                    </p>
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                      We sent a verification link and code to <span className="text-[var(--accent)] font-medium">{unverifiedEmail}</span>.
                    </p>
                    <p className="text-[11px] text-[var(--text-subtle)] leading-relaxed">
                      Can't find it? Check your <strong>spam</strong> or <strong>junk</strong> folder.
                    </p>
                  </div>
                </div>

                {/* Inline code verification */}
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--text-subtle)]" />
                    <input
                      type="text"
                      value={verifyCode}
                      onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="6-digit code"
                      maxLength={6}
                      className="w-full pl-9 pr-3 py-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)] font-mono tracking-widest"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={verifyingCode || verifyCode.length !== 6}
                    onClick={async () => {
                      setVerifyingCode(true);
                      setResendMessage('');
                      try {
                        await authAPI.verifyCode(unverifiedEmail, verifyCode);
                        toast.success('Email verified! You can now log in.');
                        setUnverifiedEmail('');
                        setVerifyCode('');
                      } catch (err: any) {
                        setResendMessage(err.message || 'Invalid code.');
                      } finally {
                        setVerifyingCode(false);
                      }
                    }}
                    className="px-4 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-xs font-semibold rounded-xl transition-all disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                    style={{ fontFamily: 'var(--font-heading)' }}
                  >
                    {verifyingCode ? '...' : 'Verify'}
                  </button>
                </div>

                {resendMessage && (
                  <p className={`text-xs px-3 py-2 rounded-lg ${resendMessage.includes('Failed') || resendMessage.includes('Invalid') || resendMessage.includes('expired') ? 'text-[var(--error)] bg-[var(--error)]/10' : 'text-[var(--success)] bg-[var(--success)]/10'}`}>
                    {resendMessage}
                  </p>
                )}

                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={resending || resendCooldown > 0}
                  className="w-full flex items-center justify-center gap-2 py-2.5 bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] hover:border-[var(--border-default)] text-xs text-[var(--text-secondary)] font-medium rounded-xl transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
                  {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend verification email'}
                </button>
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
                  Signing in...
                </>
              ) : (
                'Sign In'
              )}
            </button>
          </form>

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
              to="/signup"
              className="text-sm text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors font-medium"
            >
              Create a new account
            </Link>
          </div>
        </div>

        <p className="text-center text-[10px] text-[var(--text-subtle)] mt-6">
          By signing in, you agree to our{' '}
          <Link to="/terms" className="text-[var(--accent)]/70 hover:text-[var(--accent)] transition-colors">
            Terms of Service
          </Link>{' '}
          and{' '}
          <Link to="/privacy" className="text-[var(--accent)]/70 hover:text-[var(--accent)] transition-colors">
            Privacy Policy
          </Link>
        </p>
      </motion.div>
    </div>
  );
}
