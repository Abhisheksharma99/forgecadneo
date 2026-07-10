import StaticPageLayout from './StaticPageLayout';

export default function RefundPolicyPage() {
  const lastUpdated = 'March 29, 2026';

  return (
    <StaticPageLayout
      title="Refund & Cancellation Policy"
      subtitle={`Last updated: ${lastUpdated}`}
    >
      <div className="mt-8 space-y-6 text-sm text-[var(--text-secondary)] leading-relaxed max-w-3xl">
        {/* 1. Overview */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            1. Overview
          </h2>
          <p>
            ForgeCadNeo is an AI-powered CAD platform operated by Abhishek Sharma (individual
            proprietor) that converts text prompts and engineering drawings into 3D models, and
            converts 3D models into dimensioned 2D engineering drawings. The Service operates on
            a subscription-based model with a credit system. Subscribers receive a monthly
            allocation of credits that are consumed when generating 3D CAD models through the AI
            pipeline. 2D engineering drawing generation does not consume credits. This policy
            outlines the terms governing cancellations, refunds, and billing-related matters for
            all paid subscriptions.
          </p>
        </section>

        {/* 2. Subscription Plans & Billing */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            2. Subscription Plans & Billing
          </h2>
          <p className="mb-3">
            ForgeCadNeo offers the following paid subscription plans, billed monthly:
          </p>
          <div className="grid gap-3 sm:grid-cols-2 mb-4">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <p className="font-semibold text-[var(--text-primary)] mb-1">Pro Plan</p>
              <p
                className="text-lg font-bold text-[var(--accent)]"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                &#8377;3,999/month
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1">50 credits per billing cycle</p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <p className="font-semibold text-[var(--text-primary)] mb-1">Enterprise Plan</p>
              <p
                className="text-lg font-bold text-[var(--accent)]"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                &#8377;11,999/month
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1">200 credits per billing cycle</p>
            </div>
          </div>
          <ul className="list-disc list-inside space-y-1.5 text-[var(--text-muted)]">
            <li>Subscriptions are billed at the start of each monthly billing cycle</li>
            <li>Credits are provisioned to your account immediately upon successful payment</li>
            <li>All payments are processed securely through Cashfree payment gateway</li>
            <li>
              You will receive a payment confirmation via email for every successful transaction
            </li>
          </ul>
        </section>

        {/* 3. Cancellation Policy */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            3. Cancellation Policy
          </h2>
          <p className="mb-3">
            You may cancel your subscription at any time from your account settings. Please note
            the following:
          </p>
          <ul className="list-disc list-inside space-y-1.5 text-[var(--text-muted)]">
            <li>
              Cancellation takes effect at the end of your current billing period — you will not
              be charged for the next cycle
            </li>
            <li>
              You will retain full access to the Service, including any remaining credits, until
              the end of the current billing period
            </li>
            <li>
              No partial refunds are issued for cancellations made mid-cycle; you continue to
              have access for the remainder of the period you have already paid for
            </li>
            <li>
              After the billing period ends, your account will revert to the Free tier with its
              default credit allocation
            </li>
            <li>
              Any unused credits from the paid plan will not carry over to the Free tier
            </li>
          </ul>
        </section>

        {/* 4. Refund Policy */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            4. Refund Policy
          </h2>

          <h3 className="font-semibold text-[var(--text-primary)] mt-4 mb-2">
            4.1 Eligibility for Refund
          </h3>
          <p className="mb-2">
            Refunds are available only under the following conditions:
          </p>
          <ul className="list-disc list-inside space-y-1.5 text-[var(--text-muted)]">
            <li>
              The refund request is made within{' '}
              <strong className="text-[var(--text-secondary)]">7 days</strong> of the initial
              subscription purchase
            </li>
            <li>
              Fewer than{' '}
              <strong className="text-[var(--text-secondary)]">5 credits</strong> have been
              consumed since the purchase
            </li>
            <li>
              This applies to first-time purchases only — renewal payments are{' '}
              <strong className="text-[var(--text-secondary)]">non-refundable</strong>
            </li>
          </ul>

          <h3 className="font-semibold text-[var(--text-primary)] mt-4 mb-2">
            4.2 How to Request a Refund
          </h3>
          <p className="mb-2">
            To request a refund, send an email to{' '}
            <a
              href="mailto:forgecad@neocodehub.com"
              className="text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors"
            >
              forgecad@neocodehub.com
            </a>{' '}
            with the following information:
          </p>
          <ul className="list-disc list-inside space-y-1.5 text-[var(--text-muted)]">
            <li>Your registered email address</li>
            <li>Order ID or transaction reference from the payment confirmation email</li>
            <li>Reason for the refund request</li>
          </ul>

          <h3 className="font-semibold text-[var(--text-primary)] mt-4 mb-2">
            4.3 Refund Processing
          </h3>
          <ul className="list-disc list-inside space-y-1.5 text-[var(--text-muted)]">
            <li>
              Approved refunds will be processed within{' '}
              <strong className="text-[var(--text-secondary)]">5-7 business days</strong>
            </li>
            <li>
              The refund will be credited back to the original payment method used at the time
              of purchase
            </li>
            <li>
              Upon refund, your account will be immediately reverted to the Free tier and all
              remaining paid credits will be forfeited
            </li>
          </ul>

          <h3 className="font-semibold text-[var(--text-primary)] mt-4 mb-2">
            4.4 Non-Refundable Scenarios
          </h3>
          <ul className="list-disc list-inside space-y-1.5 text-[var(--text-muted)]">
            <li>Refund requests made after 7 days from the initial purchase date</li>
            <li>Accounts where 5 or more credits have been consumed</li>
            <li>Recurring subscription renewal charges</li>
            <li>Downgrades from a higher plan to a lower plan mid-cycle</li>
          </ul>
        </section>

        {/* 5. Failed Payments */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            5. Failed Payments
          </h2>
          <p className="mb-3">
            If a scheduled payment fails during a renewal cycle, the following process applies:
          </p>
          <ul className="list-disc list-inside space-y-1.5 text-[var(--text-muted)]">
            <li>
              You will be notified via email about the failed payment immediately
            </li>
            <li>
              A grace period of{' '}
              <strong className="text-[var(--text-secondary)]">3 calendar days</strong> will be
              provided to update your payment method or retry the payment
            </li>
            <li>
              During the grace period, your subscription and credits remain active
            </li>
            <li>
              If payment is not resolved within the grace period, your subscription will be
              suspended and your account will revert to the Free tier
            </li>
            <li>
              You can reactivate your subscription at any time by completing a new payment
            </li>
          </ul>
        </section>

        {/* 6. Credits */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            6. Credits
          </h2>
          <p className="mb-3">
            Credits are the unit of consumption within ForgeCadNeo. Each AI-powered 3D model
            generation consumes one or more credits depending on the complexity of the request.
            2D engineering drawing generation (Draft mode) does not consume credits and is
            available at no cost on all plans.
          </p>
          <ul className="list-disc list-inside space-y-1.5 text-[var(--text-muted)]">
            <li>
              Unused credits{' '}
              <strong className="text-[var(--text-secondary)]">do not roll over</strong> to the
              next billing cycle — they expire at the end of each period
            </li>
            <li>
              Credits are{' '}
              <strong className="text-[var(--text-secondary)]">non-transferable</strong> between
              user accounts
            </li>
            <li>
              Credits cannot be exchanged for monetary value or transferred to other services
            </li>
            <li>
              Your current credit balance is always visible in your account dashboard
            </li>
          </ul>
        </section>

        {/* 7. Plan Changes */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            7. Plan Changes
          </h2>

          <h3 className="font-semibold text-[var(--text-primary)] mt-4 mb-2">
            7.1 Upgrading Your Plan
          </h3>
          <ul className="list-disc list-inside space-y-1.5 text-[var(--text-muted)]">
            <li>
              When you upgrade mid-cycle (e.g., from Pro to Enterprise), the prorated difference
              is charged immediately
            </li>
            <li>
              Your credit allocation is adjusted to reflect the new plan immediately upon
              successful payment
            </li>
            <li>The billing cycle date remains unchanged</li>
          </ul>

          <h3 className="font-semibold text-[var(--text-primary)] mt-4 mb-2">
            7.2 Downgrading Your Plan
          </h3>
          <ul className="list-disc list-inside space-y-1.5 text-[var(--text-muted)]">
            <li>
              Downgrades take effect at the start of the next billing cycle — you continue to
              enjoy your current plan until then
            </li>
            <li>No refunds or credits are issued for the difference in plan pricing</li>
            <li>
              Credits will be adjusted to the lower plan's allocation at the start of the new
              cycle
            </li>
          </ul>
        </section>

        {/* 8. Exceptions & Special Circumstances */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            8. Exceptions & Special Circumstances
          </h2>
          <p className="mb-3">
            We understand that technical issues may occasionally affect your experience. The
            following exceptions may apply:
          </p>
          <ul className="list-disc list-inside space-y-1.5 text-[var(--text-muted)]">
            <li>
              If a verified technical issue on our end prevented you from using your credits
              (e.g., prolonged service outage, generation failures not caused by user input),
              you may be eligible for a{' '}
              <strong className="text-[var(--text-secondary)]">credit extension</strong> —
              additional credits added to your account to compensate for the disruption
            </li>
            <li>
              Credit extensions are provided at our discretion on a case-by-case basis and do
              not constitute a monetary refund
            </li>
            <li>
              To report a technical issue, contact us at{' '}
              <a
                href="mailto:forgecad@neocodehub.com"
                className="text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors"
              >
                forgecad@neocodehub.com
              </a>{' '}
              with a description of the issue, timestamps, and any relevant screenshots or
              error messages
            </li>
          </ul>
        </section>

        {/* 9. Contact Information */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            9. Contact Information
          </h2>
          <p className="mb-3">
            For any questions, concerns, or requests related to refunds and cancellations, please
            reach out to us:
          </p>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-2">
            <p>
              <strong className="text-[var(--text-primary)]">Email:</strong>{' '}
              <a
                href="mailto:forgecad@neocodehub.com"
                className="text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors"
              >
                forgecad@neocodehub.com
              </a>
            </p>
            <p>
              <strong className="text-[var(--text-primary)]">Response Time:</strong>{' '}
              Within 48 hours on business days (Monday to Friday, excluding public holidays)
            </p>
            <p>
              <strong className="text-[var(--text-primary)]">Operated By:</strong>{' '}
              Abhishek Sharma (Individual Proprietor)
            </p>
          </div>
        </section>

        {/* 10. Policy Updates */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            10. Policy Updates
          </h2>
          <p>
            We reserve the right to modify this Refund & Cancellation Policy at any time. Any
            changes will be posted on this page with an updated "Last updated" date. We encourage
            you to review this page periodically. Your continued use of ForgeCadNeo after changes
            are posted constitutes your acceptance of the revised policy. For material changes, we
            will make reasonable efforts to notify active subscribers via email.
          </p>
        </section>
      </div>
    </StaticPageLayout>
  );
}
