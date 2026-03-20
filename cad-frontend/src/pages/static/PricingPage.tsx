import { useNavigate } from 'react-router-dom';
import { motion, useInView } from 'framer-motion';
import { useRef } from 'react';
import { Check, ArrowRight, Zap, Building2, Rocket } from 'lucide-react';
import StaticPageLayout from './StaticPageLayout';

const tiers = [
  {
    name: 'Free',
    price: '$0',
    period: 'forever',
    description: 'Perfect for exploring AI-powered CAD generation.',
    icon: Zap,
    features: [
      '10 credits per month',
      'Text-to-3D generation',
      'Drawing-to-model pipeline',
      'STL export',
      'In-browser 3D preview',
      'Chat-based refinement',
      'Community support',
    ],
    cta: 'Get Started Free',
    highlighted: false,
  },
  {
    name: 'Pro',
    price: '$29',
    period: '/month',
    description: 'For engineers and designers who ship regularly.',
    icon: Rocket,
    features: [
      '200 credits per month',
      'Everything in Free',
      'STEP export for CNC',
      'Priority AI processing',
      'Parameter slider editor',
      'Version history',
      'Email support',
      'Batch processing',
    ],
    cta: 'Start Pro Trial',
    highlighted: true,
  },
  {
    name: 'Enterprise',
    price: 'Custom',
    period: '',
    description: 'For teams and organizations with advanced needs.',
    icon: Building2,
    features: [
      'Unlimited credits',
      'Everything in Pro',
      'Organization management',
      'Team collaboration',
      'Custom AI model tuning',
      'SSO / SAML authentication',
      'Dedicated support',
      'SLA guarantee',
      'On-premise deployment option',
    ],
    cta: 'Contact Sales',
    highlighted: false,
  },
];

export default function PricingPage() {
  const navigate = useNavigate();

  return (
    <StaticPageLayout
      title="Pricing"
      subtitle="Start free. Scale as you grow. No hidden fees."
      seoDescription="ForgeCadNeo pricing plans - Free, Pro ($29/mo), and Enterprise. AI-powered CAD generation with text-to-3D, drawing-to-model, and multi-format export."
      seoKeywords="CAD pricing, 3D modeling plans, AI CAD cost, engineering software pricing"
    >
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mt-10">
        {tiers.map((tier, i) => {
          const ref = useRef(null);
          const isInView = useInView(ref, { once: true, margin: '-40px' });
          return (
            <motion.div
              ref={ref}
              key={tier.name}
              initial={{ opacity: 0, y: 24 }}
              animate={isInView ? { opacity: 1, y: 0 } : {}}
              transition={{ delay: i * 0.1, duration: 0.5 }}
              className={`relative rounded-2xl border p-7 transition-all ${
                tier.highlighted
                  ? 'border-[var(--accent)]/30 bg-gradient-to-b from-[var(--accent)]/[0.04] to-transparent'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/60'
              }`}
            >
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

              <div className="w-10 h-10 rounded-lg bg-[var(--accent-subtle)] flex items-center justify-center mb-5">
                <tier.icon className="w-4.5 h-4.5 text-[var(--accent)]" />
              </div>

              <h3
                className="text-lg font-semibold text-[var(--text-primary)] mb-1"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                {tier.name}
              </h3>

              <div className="flex items-baseline gap-1 mb-2">
                <span
                  className="text-3xl font-bold text-[var(--text-primary)]"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  {tier.price}
                </span>
                {tier.period && (
                  <span className="text-sm text-[var(--text-muted)]">{tier.period}</span>
                )}
              </div>

              <p className="text-sm text-[var(--text-muted)] mb-6">{tier.description}</p>

              <ul className="space-y-2.5 mb-8">
                {tier.features.map((f) => (
                  <li key={f} className="flex items-start gap-2.5 text-sm text-[var(--text-secondary)]">
                    <Check className="w-4 h-4 text-[var(--accent)] mt-0.5 flex-shrink-0" />
                    {f}
                  </li>
                ))}
              </ul>

              <button
                onClick={() => navigate(tier.name === 'Enterprise' ? '/contact' : '/signup')}
                className={`w-full flex items-center justify-center gap-2 py-3 text-sm font-semibold rounded-xl transition-all ${
                  tier.highlighted
                    ? 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] shadow-lg shadow-[var(--accent-glow)]'
                    : 'border border-[var(--border-default)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.02]'
                }`}
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                {tier.cta}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          );
        })}
      </div>

      {/* FAQ note */}
      <div className="mt-12 text-center">
        <p className="text-sm text-[var(--text-muted)]">
          Have questions about pricing?{' '}
          <button
            onClick={() => navigate('/contact')}
            className="text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors font-medium"
          >
            Contact us
          </button>{' '}
          or check our{' '}
          <button
            onClick={() => navigate('/')}
            className="text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors font-medium"
          >
            FAQ
          </button>
          .
        </p>
      </div>
    </StaticPageLayout>
  );
}
