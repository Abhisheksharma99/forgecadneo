import StaticPageLayout from './StaticPageLayout';

export default function PrivacyPage() {
  const lastUpdated = 'March 1, 2026';

  return (
    <StaticPageLayout
      title="Privacy Policy"
      subtitle={`Last updated: ${lastUpdated}`}
    >
      <div className="mt-8 space-y-8 text-sm text-[var(--text-secondary)] leading-relaxed max-w-3xl">
        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            1. Introduction
          </h2>
          <p>
            ForgeCadNeo ("we," "our," or "us") is committed to protecting your privacy. This
            Privacy Policy explains how we collect, use, disclose, and safeguard your information
            when you use our AI-powered CAD generation platform ("the Service"). Please read this
            policy carefully. By using the Service, you consent to the practices described herein.
          </p>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            2. Information We Collect
          </h2>

          <h3 className="font-semibold text-[var(--text-primary)] mt-4 mb-2">
            2.1 Information You Provide
          </h3>
          <ul className="list-disc list-inside space-y-1.5 text-[var(--text-muted)]">
            <li>Account information: email address, username, full name, phone number, company name, and job title</li>
            <li>Authentication credentials: encrypted passwords</li>
            <li>User content: engineering drawings, text prompts, and generated 3D models</li>
            <li>Communications: support requests, feedback, and correspondence</li>
          </ul>

          <h3 className="font-semibold text-[var(--text-primary)] mt-4 mb-2">
            2.2 Information Collected Automatically
          </h3>
          <ul className="list-disc list-inside space-y-1.5 text-[var(--text-muted)]">
            <li>Device information: browser type, operating system, and device identifiers</li>
            <li>Usage data: features used, session duration, generation history, and credit usage</li>
            <li>Log data: IP addresses, access times, and referring URLs</li>
            <li>Performance data: error reports and application diagnostics</li>
          </ul>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            3. How We Use Your Information
          </h2>
          <ul className="list-disc list-inside space-y-1.5 text-[var(--text-muted)]">
            <li>To provide and maintain the Service, including AI model generation</li>
            <li>To process your engineering drawings and text prompts for 3D model generation</li>
            <li>To manage your account, credits, and subscription</li>
            <li>To communicate with you about the Service, updates, and support</li>
            <li>To improve our AI models and generation accuracy</li>
            <li>To monitor and analyze usage trends and optimize performance</li>
            <li>To detect, prevent, and address technical issues and security threats</li>
            <li>To comply with legal obligations</li>
          </ul>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            4. AI Processing and Your Content
          </h2>
          <p className="mb-3">
            When you submit engineering drawings or text prompts for 3D model generation (Forge mode),
            they are processed by third-party AI model providers (including OpenAI, Anthropic, and
            Google via OpenRouter) solely to generate the requested output. Please note:
          </p>
          <ul className="list-disc list-inside space-y-1.5 text-[var(--text-muted)]">
            <li>Your drawings and prompts are sent to AI providers solely for generation purposes</li>
            <li>We do not use your content to train our own AI models without explicit consent</li>
            <li>Third-party AI providers process data according to their own privacy policies and data processing agreements</li>
            <li>Generated outputs (OpenSCAD code, 3D models) are stored in your account and remain your property</li>
          </ul>
          <h3 className="font-semibold text-[var(--text-primary)] mt-4 mb-2">
            4.1 Free-Model Routing
          </h3>
          <p className="mb-2">
            When the optional free-model routing feature is enabled, text prompts may be routed to
            AI providers whose free tiers may retain input data or use it to improve their models,
            in accordance with those providers' terms. User-uploaded files — including engineering
            drawings, PDF documents, and 3D model files (STEP/STL) — are only ever sent to
            providers whose terms include explicit no-training commitments. If you have concerns
            about free-model routing and your data, disable this feature in your account settings
            or contact us.
          </p>
          <h3 className="font-semibold text-[var(--text-primary)] mt-4 mb-2">
            4.2 2D Drawing Generation (Draft Mode)
          </h3>
          <p>
            Generating dimensioned 2D engineering drawings from 3D models (Draft mode) is a fully
            deterministic geometric operation performed by the OpenCASCADE engine on our servers.
            No AI inference is involved, and no data is transmitted to any third-party AI provider
            for this feature.
          </p>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            5. Data Sharing and Disclosure
          </h2>
          <p className="mb-3">We do not sell your personal information. We may share your information with:</p>
          <ul className="list-disc list-inside space-y-1.5 text-[var(--text-muted)]">
            <li><strong className="text-[var(--text-secondary)]">AI Service Providers:</strong> To process generation requests (OpenAI, Anthropic, Google)</li>
            <li><strong className="text-[var(--text-secondary)]">Infrastructure Providers:</strong> For hosting, storage, and delivery of the Service</li>
            <li><strong className="text-[var(--text-secondary)]">Organization Administrators:</strong> If you are part of an organization, your admin may access usage data</li>
            <li><strong className="text-[var(--text-secondary)]">Legal Requirements:</strong> When required by law, subpoena, or government request</li>
            <li><strong className="text-[var(--text-secondary)]">Business Transfers:</strong> In connection with a merger, acquisition, or sale of assets</li>
          </ul>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            6. Data Security
          </h2>
          <p>
            We implement appropriate technical and organizational measures to protect your
            information, including encryption of data in transit (TLS) and at rest, secure
            authentication with hashed passwords, access controls, and regular security audits.
            However, no method of transmission over the Internet is 100% secure, and we cannot
            guarantee absolute security.
          </p>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            7. Data Retention
          </h2>
          <p>
            We retain your account information for as long as your account is active. Session data
            (drawings, generated models, code) is retained in your account until you delete it or
            your account is terminated. Usage logs and analytics data are retained for up to 24
            months. You may request deletion of your data at any time by contacting us.
          </p>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            8. Your Rights
          </h2>
          <p className="mb-3">Depending on your location, you may have the right to:</p>
          <ul className="list-disc list-inside space-y-1.5 text-[var(--text-muted)]">
            <li>Access the personal information we hold about you</li>
            <li>Request correction of inaccurate information</li>
            <li>Request deletion of your information</li>
            <li>Object to or restrict processing of your information</li>
            <li>Request portability of your data</li>
            <li>Withdraw consent where processing is based on consent</li>
          </ul>
          <p className="mt-3">
            To exercise any of these rights, please contact us at{' '}
            <a href="mailto:privacy@forgecadneo.com" className="text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors">
              privacy@forgecadneo.com
            </a>
            .
          </p>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            9. Cookies and Tracking
          </h2>
          <p>
            We use essential cookies to maintain your session and authentication state. We do not
            use third-party advertising cookies. Analytics cookies may be used to understand how
            the Service is used and to improve the user experience. You can control cookie
            preferences through your browser settings.
          </p>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            10. Children's Privacy
          </h2>
          <p>
            The Service is not directed to individuals under 16 years of age. We do not knowingly
            collect personal information from children under 16. If we learn that we have collected
            information from a child under 16, we will take steps to delete that information
            promptly.
          </p>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            11. Changes to This Policy
          </h2>
          <p>
            We may update this Privacy Policy from time to time. We will notify you of any changes
            by posting the new policy on this page and updating the "Last updated" date. Continued
            use of the Service after changes constitutes acceptance of the updated policy.
          </p>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            12. Contact Us
          </h2>
          <p>
            For questions about this Privacy Policy, contact us at{' '}
            <a href="mailto:privacy@forgecadneo.com" className="text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors">
              privacy@forgecadneo.com
            </a>
            .
          </p>
        </section>
      </div>
    </StaticPageLayout>
  );
}
