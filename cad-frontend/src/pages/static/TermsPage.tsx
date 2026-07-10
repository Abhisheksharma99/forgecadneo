import StaticPageLayout from './StaticPageLayout';

export default function TermsPage() {
  const lastUpdated = 'March 1, 2026';

  return (
    <StaticPageLayout
      title="Terms of Service"
      subtitle={`Last updated: ${lastUpdated}`}
    >
      <div className="mt-8 space-y-8 text-sm text-[var(--text-secondary)] leading-relaxed max-w-3xl">
        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            1. Acceptance of Terms
          </h2>
          <p>
            By accessing or using ForgeCadNeo ("the Service"), you agree to be bound by these
            Terms of Service ("Terms"). If you do not agree to these Terms, you may not access or
            use the Service. These Terms apply to all visitors, users, and others who access or use
            the Service.
          </p>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            2. Description of Service
          </h2>
          <p>
            ForgeCadNeo is an AI-powered platform that converts engineering drawings and text
            prompts into 3D models, and converts 3D models into dimensioned 2D engineering drawings.
            The forward direction ("Forge mode") uses multiple AI models to generate parametric
            OpenSCAD code, which is compiled to 3D geometry in the user's browser. The reverse
            direction ("Draft mode") uses a deterministic OpenCASCADE HLR pipeline to produce
            four-view dimensioned drawings from STEP or STL files — no AI inference is involved.
            The Service includes features for model refinement, parameter adjustment, and export
            in various formats (STL, STEP, SCAD, SVG, DXF).
          </p>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            3. User Accounts
          </h2>
          <p className="mb-3">
            To access certain features of the Service, you must register for an account. When you
            register, you agree to:
          </p>
          <ul className="list-disc list-inside space-y-1.5 text-[var(--text-muted)]">
            <li>Provide accurate, current, and complete information during registration</li>
            <li>Maintain the security of your password and account</li>
            <li>Accept responsibility for all activities that occur under your account</li>
            <li>Notify us immediately of any unauthorized use of your account</li>
          </ul>
          <p className="mt-3">
            We reserve the right to suspend or terminate your account if any information provided
            proves to be inaccurate, not current, or incomplete.
          </p>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            4. Credits and Usage
          </h2>
          <p className="mb-3">
            The Service operates on a credit-based system. Credits are consumed when generating
            3D models via the AI pipeline. 2D engineering drawing generation (Draft mode) does
            not consume credits and is available on all plans. Credit allocation varies by plan:
          </p>
          <ul className="list-disc list-inside space-y-1.5 text-[var(--text-muted)]">
            <li>Free accounts receive a limited number of credits per month</li>
            <li>Paid plans provide higher credit allocations as described on our Pricing page</li>
            <li>Unused credits do not roll over to the next billing period</li>
            <li>Credits are non-transferable and non-refundable</li>
          </ul>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            5. Intellectual Property
          </h2>
          <p className="mb-3">
            <strong className="text-[var(--text-primary)]">Your Content:</strong> You retain full
            ownership of all engineering drawings, prompts, and other content you upload to the
            Service. You also retain ownership of the generated 3D models, OpenSCAD code, and
            exported files produced by the Service from your input.
          </p>
          <p>
            <strong className="text-[var(--text-primary)]">Our Service:</strong> The Service
            itself, including its algorithms, AI pipelines, user interface, and underlying
            technology, remains the intellectual property of ForgeCadNeo. You may not copy,
            modify, distribute, or reverse-engineer any part of the Service.
          </p>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            6. Acceptable Use
          </h2>
          <p className="mb-3">You agree not to:</p>
          <ul className="list-disc list-inside space-y-1.5 text-[var(--text-muted)]">
            <li>Use the Service for any unlawful purpose</li>
            <li>Upload content that infringes on the intellectual property rights of others</li>
            <li>Attempt to gain unauthorized access to the Service or its related systems</li>
            <li>Use automated scripts or bots to access the Service without prior consent</li>
            <li>Interfere with or disrupt the integrity or performance of the Service</li>
            <li>Resell or redistribute generated outputs as a competing service</li>
          </ul>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            7. AI-Generated Output Disclaimer
          </h2>
          <p>
            3D models and OpenSCAD code generated by the AI pipeline may contain errors,
            inaccuracies, or imperfections and should be reviewed and validated before use in
            manufacturing, safety-critical applications, or production environments. ForgeCadNeo
            is not liable for any damages arising from the use of AI-generated outputs without
            proper validation. 2D engineering drawings produced by the deterministic Draft mode
            pipeline are derived directly from geometry and do not involve AI inference; however,
            users remain responsible for verifying dimensional accuracy before use.
          </p>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            8. Limitation of Liability
          </h2>
          <p>
            To the maximum extent permitted by applicable law, ForgeCadNeo shall not be liable for
            any indirect, incidental, special, consequential, or punitive damages, including but
            not limited to loss of profits, data, use, or goodwill, arising out of or in connection
            with your use of the Service. Our total liability for any claim arising under these
            Terms shall not exceed the amount you paid to us in the twelve (12) months preceding
            the claim.
          </p>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            9. Termination
          </h2>
          <p>
            We may terminate or suspend your account and access to the Service immediately, without
            prior notice or liability, for any reason, including breach of these Terms. Upon
            termination, your right to use the Service will immediately cease. You may export your
            data before termination. All provisions of these Terms which by their nature should
            survive termination shall survive, including ownership provisions, warranty disclaimers,
            and limitations of liability.
          </p>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            10. Changes to Terms
          </h2>
          <p>
            We reserve the right to modify these Terms at any time. We will provide notice of
            significant changes by posting the new Terms on this page and updating the "Last
            updated" date. Your continued use of the Service after any changes constitutes
            acceptance of the new Terms.
          </p>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            11. Governing Law
          </h2>
          <p>
            These Terms shall be governed by and construed in accordance with the laws of the
            jurisdiction in which ForgeCadNeo operates, without regard to its conflict of law
            provisions. Any disputes arising under these Terms shall be resolved through binding
            arbitration in accordance with applicable arbitration rules.
          </p>
        </section>

        <section>
          <h2
            className="text-lg font-semibold text-[var(--text-primary)] mb-3"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            12. Contact
          </h2>
          <p>
            If you have questions about these Terms, please contact us at{' '}
            <a href="mailto:legal@forgecadneo.com" className="text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors">
              legal@forgecadneo.com
            </a>
            .
          </p>
        </section>
      </div>
    </StaticPageLayout>
  );
}
