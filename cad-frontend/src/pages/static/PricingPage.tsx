/**
 * Pricing Page with Cashfree checkout integration.
 *
 * - Shows three tiers: Free, Pro, Enterprise
 * - Authenticated users can subscribe directly via Cashfree
 * - Handles ?order_id=xxx&status=success redirect for payment verification
 * - Loads Cashfree JS SDK dynamically
 */
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { motion, useInView, AnimatePresence } from 'framer-motion';
import { useRef, useState, useEffect, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/queryClient';
import { Check, ArrowRight, Zap, Building2, Rocket, Loader2, CheckCircle2, AlertCircle, Shield } from 'lucide-react';
import StaticPageLayout from './StaticPageLayout';
import { useAuth } from '../../contexts/AuthContext';
import { paymentsAPI } from '../../api/payments';

// ---------------------------------------------------------------------------
// Cashfree SDK loader
// ---------------------------------------------------------------------------

let cashfreePromise: Promise<any> | null = null;

function loadCashfreeSDK(): Promise<any> {
  if (cashfreePromise) return cashfreePromise;

  cashfreePromise = new Promise((resolve, reject) => {
    // Already loaded
    if ((window as any).Cashfree) {
      resolve((window as any).Cashfree);
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
    script.async = true;

    script.onload = () => {
      if ((window as any).Cashfree) {
        resolve((window as any).Cashfree);
      } else {
        reject(new Error('Cashfree SDK failed to initialise'));
      }
    };

    script.onerror = () => {
      cashfreePromise = null;
      reject(new Error('Failed to load Cashfree SDK'));
    };

    document.head.appendChild(script);
  });

  return cashfreePromise;
}

// ---------------------------------------------------------------------------
// Tier data (static fallback matching backend config)
// ---------------------------------------------------------------------------

interface TierDef {
  name: string;
  planType: string;
  priceINR: string;
  priceUSD: string;
  period: string;
  description: string;
  icon: typeof Zap;
  credits: string;
  features: string[];
  cta: string;
  highlighted: boolean;
}

const tiers: TierDef[] = [
  {
    name: 'Free',
    planType: 'free',
    priceINR: '\u20B90',
    priceUSD: '$0',
    period: 'forever',
    description: 'Perfect for exploring AI-powered CAD generation.',
    icon: Zap,
    credits: '1 credit',
    features: [
      '1 AI generation credit',
      '1 free refinement',
      'Text-to-3D generation',
      'Drawing-to-model pipeline',
      'STL export',
      '2D drawing export (SVG/DXF) — free on all plans',
      'In-browser 3D preview',
      'Community support',
    ],
    cta: 'Get Started Free',
    highlighted: false,
  },
  {
    name: 'Pro',
    planType: 'pro',
    priceINR: '\u20B93,999',
    priceUSD: '$49',
    period: '/month',
    description: 'For engineers and designers who ship regularly.',
    icon: Rocket,
    credits: '50 credits',
    features: [
      '50 AI generation credits',
      '5 free refinements per session',
      'Everything in Free',
      'STEP export for CNC / 3D printing',
      '2D drawing export (SVG/DXF) — free on all plans',
      'Priority AI processing',
      'Parameter slider editor',
      'Version history',
      'Higher rate limits (30 req/min)',
      'Email support',
    ],
    cta: 'Subscribe to Pro',
    highlighted: true,
  },
  {
    name: 'Enterprise',
    planType: 'enterprise',
    priceINR: '\u20B911,999',
    priceUSD: '$149',
    period: '/month',
    description: 'For teams and organizations with advanced needs.',
    icon: Building2,
    credits: '200 credits',
    features: [
      '200 AI generation credits',
      'Unlimited chat refinements',
      'Everything in Pro',
      '2D drawing export (SVG/DXF) — free on all plans',
      'Organization management',
      'Team collaboration',
      'Custom AI model tuning',
      'SSO / SAML authentication',
      'Dedicated support & SLA',
      'Highest rate limits (100 req/min)',
    ],
    cta: 'Subscribe to Enterprise',
    highlighted: false,
  },
];

// ---------------------------------------------------------------------------
// Cashfree mode: sandbox during development, production otherwise
// ---------------------------------------------------------------------------

const CASHFREE_MODE =
  (import.meta.env.VITE_CASHFREE_MODE as string) ||
  (import.meta.env.DEV ? 'sandbox' : 'production');

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function PricingPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, isAuthenticated } = useAuth();

  // Checkout state
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Verification state (for redirect-back flow)
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState<{ planType: string; message: string } | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  // ---------------------------------------------------------------------------
  // Auto-verify on redirect back from Cashfree (?order_id=xxx)
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const orderId = searchParams.get('order_id');
    if (!orderId) return;

    let cancelled = false;

    const verify = async () => {
      setVerifying(true);
      setVerifyError(null);

      try {
        const result = await paymentsAPI.verifyPayment(orderId);

        if (!cancelled) {
          if (result.status === 'PAID' || result.status === 'paid' || result.status === 'success') {
            setVerified({ planType: result.plan_type, message: result.message });
            // Tier changed: refresh credits + per-user model lock state
            queryClient.invalidateQueries({ queryKey: queryKeys.credits.all });
            queryClient.invalidateQueries({ queryKey: queryKeys.models.all });
          } else {
            setVerifyError(result.message || 'Payment was not completed. Please try again.');
          }
        }
      } catch (err: any) {
        if (!cancelled) {
          setVerifyError(err.message || 'Payment verification failed. Please contact support.');
        }
      } finally {
        if (!cancelled) {
          setVerifying(false);
          // Clean URL params without navigation
          setSearchParams({}, { replace: true });
        }
      }
    };

    verify();

    return () => {
      cancelled = true;
    };
    // Only run once when order_id is present
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------------------------------------------------------------------
  // Handle subscribe click
  // ---------------------------------------------------------------------------
  const handleSubscribe = useCallback(
    async (planType: string) => {
      setError(null);

      // Free tier -> sign up
      if (planType === 'free') {
        navigate('/signup');
        return;
      }

      // Not logged in -> redirect to login with return URL
      if (!isAuthenticated) {
        navigate(`/login?redirect=${encodeURIComponent('/pricing')}`);
        return;
      }

      setLoadingPlan(planType);

      try {
        // 1. Create order on backend
        const order = await paymentsAPI.createOrder(planType);

        // 2. Load Cashfree SDK
        const CashfreeFactory = await loadCashfreeSDK();
        const cashfree = CashfreeFactory({ mode: CASHFREE_MODE });

        // 3. Open checkout — redirects in same tab
        await cashfree.checkout({
          paymentSessionId: order.payment_session_id,
          redirectTarget: '_self',
        });
      } catch (err: any) {
        console.error('Checkout error:', err);
        setError(err.message || 'Something went wrong. Please try again.');
        setLoadingPlan(null);
      }
    },
    [isAuthenticated, navigate],
  );

  // ---------------------------------------------------------------------------
  // Render: verification result banner
  // ---------------------------------------------------------------------------
  const renderVerificationBanner = () => {
    if (verifying) {
      return (
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-8 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/80 p-6 text-center"
        >
          <Loader2 className="w-6 h-6 text-[var(--accent)] animate-spin mx-auto mb-3" />
          <p className="text-sm text-[var(--text-secondary)]">Verifying your payment...</p>
        </motion.div>
      );
    }

    if (verified) {
      return (
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-8 rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.06] p-6 text-center"
        >
          <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-3" />
          <h3
            className="text-lg font-bold text-[var(--text-primary)] mb-1"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            Payment Successful!
          </h3>
          <p className="text-sm text-[var(--text-secondary)] mb-4">
            You are now subscribed to the{' '}
            <strong className="text-[var(--accent)]">{verified.planType}</strong> plan.{' '}
            {verified.message}
          </p>
          <button
            onClick={() => navigate('/app')}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] transition-all shadow-lg shadow-[var(--accent-glow)]"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            Start Building
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </motion.div>
      );
    }

    if (verifyError) {
      return (
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-8 rounded-2xl border border-red-500/30 bg-red-500/[0.06] p-6 text-center"
        >
          <AlertCircle className="w-8 h-8 text-red-400 mx-auto mb-3" />
          <h3
            className="text-lg font-bold text-[var(--text-primary)] mb-1"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            Payment Not Completed
          </h3>
          <p className="text-sm text-[var(--text-secondary)]">{verifyError}</p>
        </motion.div>
      );
    }

    return null;
  };

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  return (
    <StaticPageLayout
      title="Pricing"
      subtitle="Start free. Scale as you grow. No hidden fees."
    >
      {/* Verification banner */}
      {renderVerificationBanner()}

      {/* Error banner */}
      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="mb-6 rounded-xl border border-red-500/30 bg-red-500/[0.06] px-5 py-3 text-sm text-red-300 text-center"
          >
            {error}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Tier grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mt-10">
        {tiers.map((tier, i) => (
          <TierCard
            key={tier.planType}
            tier={tier}
            index={i}
            loading={loadingPlan === tier.planType}
            disabled={!!loadingPlan}
            currentTier={user?.subscription_tier}
            onSubscribe={handleSubscribe}
          />
        ))}
      </div>

      {/* Payment info footer */}
      <div className="mt-14 text-center space-y-3">
        <div className="inline-flex items-center gap-2 text-xs text-[var(--text-subtle)]">
          <Shield className="w-3.5 h-3.5" />
          All prices in INR. Payments processed securely by Cashfree.
        </div>
        <p className="text-sm text-[var(--text-muted)]">
          Have questions about pricing?{' '}
          <Link
            to="/contact"
            className="text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors font-medium"
          >
            Contact us
          </Link>{' '}
          or read our{' '}
          <Link
            to="/refund-policy"
            className="text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors font-medium"
          >
            Refund &amp; Cancellation Policy
          </Link>
          .
        </p>
      </div>
    </StaticPageLayout>
  );
}

// ---------------------------------------------------------------------------
// TierCard — extracted to avoid hook-in-loop issue
// ---------------------------------------------------------------------------

interface TierCardProps {
  tier: TierDef;
  index: number;
  loading: boolean;
  disabled: boolean;
  currentTier?: string;
  onSubscribe: (planType: string) => void;
}

function TierCard({ tier, index, loading, disabled, currentTier, onSubscribe }: TierCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref, { once: true, margin: '-40px' });

  const isCurrentPlan = currentTier === tier.planType;

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 24 }}
      animate={isInView ? { opacity: 1, y: 0 } : {}}
      transition={{ delay: index * 0.1, duration: 0.5 }}
      className={`relative rounded-2xl border p-7 transition-all ${
        tier.highlighted
          ? 'border-[var(--accent)]/30 bg-gradient-to-b from-[var(--accent)]/[0.04] to-transparent'
          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/60'
      }`}
    >
      {/* Popular badge */}
      {tier.highlighted && (
        <div className="absolute -top-3 left-1/2 -translate-x-1/2">
          <span
            className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--bg-root)] bg-[var(--accent)] rounded-full"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            Most Popular
          </span>
        </div>
      )}

      {/* Icon */}
      <div className="w-10 h-10 rounded-lg bg-[var(--accent-subtle)] flex items-center justify-center mb-5">
        <tier.icon className="w-4.5 h-4.5 text-[var(--accent)]" />
      </div>

      {/* Name */}
      <h3
        className="text-lg font-semibold text-[var(--text-primary)] mb-1"
        style={{ fontFamily: 'var(--font-heading)' }}
      >
        {tier.name}
      </h3>

      {/* Price */}
      <div className="flex items-baseline gap-1.5 mb-1">
        <span
          className="text-3xl font-bold text-[var(--text-primary)]"
          style={{ fontFamily: 'var(--font-heading)' }}
        >
          {tier.priceINR}
        </span>
        {tier.period && (
          <span className="text-sm text-[var(--text-muted)]">{tier.period}</span>
        )}
      </div>

      {/* USD equivalent for paid tiers */}
      {tier.planType !== 'free' && (
        <p className="text-xs text-[var(--text-subtle)] mb-2">
          ~{tier.priceUSD}/mo
        </p>
      )}

      <p className="text-sm text-[var(--text-muted)] mb-1">{tier.description}</p>

      {/* Credits highlight */}
      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--accent)]/[0.08] text-[var(--accent)] text-xs font-medium mb-5">
        <Zap className="w-3 h-3" />
        {tier.credits}
      </div>

      {/* Features */}
      <ul className="space-y-2.5 mb-8">
        {tier.features.map((f) => (
          <li key={f} className="flex items-start gap-2.5 text-sm text-[var(--text-secondary)]">
            <Check className="w-4 h-4 text-[var(--accent)] mt-0.5 flex-shrink-0" />
            {f}
          </li>
        ))}
      </ul>

      {/* CTA */}
      <button
        onClick={() => onSubscribe(tier.planType)}
        disabled={disabled || isCurrentPlan}
        className={`w-full flex items-center justify-center gap-2 py-3 text-sm font-semibold rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
          tier.highlighted
            ? 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] shadow-lg shadow-[var(--accent-glow)]'
            : 'border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.02]'
        }`}
        style={{ fontFamily: 'var(--font-heading)' }}
      >
        {loading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            Processing...
          </>
        ) : isCurrentPlan ? (
          'Current Plan'
        ) : (
          <>
            {tier.cta}
            <ArrowRight className="w-3.5 h-3.5" />
          </>
        )}
      </button>
    </motion.div>
  );
}
