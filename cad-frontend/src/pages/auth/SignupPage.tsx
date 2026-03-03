import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Loader2, ArrowLeft } from 'lucide-react';
import { Logo } from '../../components/Logo';
import { useAuth } from '../../contexts/AuthContext';

export default function SignupPage() {
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const { register } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }

    setIsLoading(true);

    try {
      await register(email, username, password, fullName || undefined);
      navigate('/verification-pending', { state: { email } });
    } catch (err: any) {
      setError(err.message || 'Registration failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const inputClass =
    'w-full px-4 py-3 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)] focus:ring-1 focus:ring-[var(--accent)]/20 transition-all';

  return (
    <div className="min-h-screen bg-[var(--bg-root)] flex items-center justify-center relative py-12 grain-overlay">
      {/* Dot grid */}
      <div className="fixed inset-0 dot-grid pointer-events-none" />

      {/* Ambient glow */}
      <div
        className="fixed bottom-[-20%] left-[-10%] w-[500px] h-[500px] rounded-full pointer-events-none"
        style={{
          background: 'radial-gradient(circle, rgba(129,140,248,0.05) 0%, transparent 70%)',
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
            Create your account
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            Get started with ForgeCadNeo for free
          </p>
        </div>

        {/* Form Card */}
        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60 backdrop-blur-sm p-7">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                Email *
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className={inputClass}
                required
                disabled={isLoading}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  Username *
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="johndoe"
                  className={inputClass}
                  required
                  disabled={isLoading}
                  minLength={3}
                />
              </div>
              <div>
                <label
                  className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  Full Name
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="John Doe"
                  className={inputClass}
                  disabled={isLoading}
                />
              </div>
            </div>

            <div>
              <label
                className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                Password *
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a strong password"
                className={inputClass}
                required
                disabled={isLoading}
                minLength={8}
              />
              <p className="text-[10px] text-[var(--text-subtle)] mt-1.5" style={{ fontFamily: 'var(--font-mono)' }}>
                min 8 characters
              </p>
            </div>

            <div>
              <label
                className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                Confirm Password *
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat your password"
                className={inputClass}
                required
                disabled={isLoading}
                minLength={8}
              />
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
                  Creating Account...
                </>
              ) : (
                'Create Account'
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
              to="/login"
              className="text-sm text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors font-medium"
            >
              Sign in to existing account
            </Link>
          </div>
        </div>

        <p className="text-center text-[10px] text-[var(--text-subtle)] mt-6">
          By creating an account, you agree to our Terms of Service
        </p>
      </motion.div>
    </div>
  );
}
