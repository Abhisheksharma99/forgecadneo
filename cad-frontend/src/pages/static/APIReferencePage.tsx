import { motion, useInView } from 'framer-motion';
import { useRef } from 'react';
import { Lock, Zap, FileJson, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import StaticPageLayout from './StaticPageLayout';

const endpoints = [
  {
    method: 'POST',
    path: '/api/sessions',
    description: 'Create a new generation session. Returns a session ID for subsequent operations.',
    auth: true,
  },
  {
    method: 'POST',
    path: '/api/sessions/:id/generate',
    description: 'Submit a text prompt or drawing for AI-powered 3D model generation. Consumes credits based on complexity.',
    auth: true,
  },
  {
    method: 'GET',
    path: '/api/sessions/:id',
    description: 'Retrieve session details including generated OpenSCAD code, model status, and metadata.',
    auth: true,
  },
  {
    method: 'GET',
    path: '/api/sessions',
    description: 'List all sessions for the authenticated user. Supports pagination and filtering.',
    auth: true,
  },
  {
    method: 'POST',
    path: '/api/sessions/:id/refine',
    description: 'Submit a chat refinement message to modify the existing model. Returns updated OpenSCAD code.',
    auth: true,
  },
  {
    method: 'GET',
    path: '/api/sessions/:id/export/:format',
    description: 'Export the generated model in the specified format (stl, step, or scad).',
    auth: true,
  },
  {
    method: 'DELETE',
    path: '/api/sessions/:id',
    description: 'Delete a session and all associated data (drawings, generated models, code).',
    auth: true,
  },
  {
    method: 'GET',
    path: '/api/health',
    description: 'Check API health status and available capabilities (AI generation, OpenSCAD, STEP export).',
    auth: false,
  },
  {
    method: 'GET',
    path: '/api/credits/balance',
    description: 'Retrieve the current credit balance and usage statistics for the authenticated user.',
    auth: true,
  },
];

const methodColors: Record<string, string> = {
  GET: 'text-[var(--success)] bg-[var(--success)]/10',
  POST: 'text-[var(--accent)] bg-[var(--accent)]/10',
  DELETE: 'text-[var(--error)] bg-[var(--error)]/10',
  PUT: 'text-[var(--info)] bg-[var(--info)]/10',
};

export default function APIReferencePage() {
  const navigate = useNavigate();

  return (
    <StaticPageLayout
      title="API Reference"
      subtitle="Integrate ForgeCadNeo's AI-powered CAD generation into your own applications."
    >
      {/* Auth info */}
      <div className="mt-8 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-6 mb-8">
        <div className="flex items-center gap-2.5 mb-3">
          <Lock className="w-4 h-4 text-[var(--accent)]" />
          <h3
            className="text-sm font-semibold text-[var(--text-primary)]"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            Authentication
          </h3>
        </div>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed mb-4">
          All authenticated endpoints require a Bearer token in the Authorization header. Obtain a
          token by logging in via the <code className="px-1.5 py-0.5 bg-[var(--bg-elevated)] rounded text-[var(--accent)] text-xs" style={{ fontFamily: 'var(--font-mono)' }}>POST /api/auth/login</code> endpoint.
        </p>
        <div className="rounded-lg bg-[var(--bg-root)] border border-[var(--border-subtle)] p-4">
          <pre className="text-xs text-[var(--text-muted)] overflow-x-auto" style={{ fontFamily: 'var(--font-mono)' }}>
{`curl -X POST https://api.forgecadneo.com/api/sessions \\
  -H "Authorization: Bearer YOUR_API_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"prompt": "A mounting bracket with 4 bolt holes"}'`}
          </pre>
        </div>
      </div>

      {/* Rate limits */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-6 mb-10">
        <div className="flex items-center gap-2.5 mb-3">
          <Zap className="w-4 h-4 text-[var(--accent)]" />
          <h3
            className="text-sm font-semibold text-[var(--text-primary)]"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            Rate Limits
          </h3>
        </div>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          API requests are rate-limited based on your plan. Free accounts: 10 requests/minute.
          Pro accounts: 60 requests/minute. Enterprise: custom limits. Generation endpoints
          consume credits based on model complexity. Rate limit headers (<code className="px-1.5 py-0.5 bg-[var(--bg-elevated)] rounded text-[var(--accent)] text-xs" style={{ fontFamily: 'var(--font-mono)' }}>X-RateLimit-Remaining</code>) are included in all responses.
        </p>
      </div>

      {/* Endpoints */}
      <h2
        className="text-lg font-semibold text-[var(--text-primary)] mb-5"
        style={{ fontFamily: 'var(--font-heading)' }}
      >
        Endpoints
      </h2>
      <div className="space-y-3">
        {endpoints.map((ep, i) => {
          const ref = useRef(null);
          const isInView = useInView(ref, { once: true, margin: '-30px' });
          return (
            <motion.div
              ref={ref}
              key={`${ep.method}-${ep.path}`}
              initial={{ opacity: 0, y: 12 }}
              animate={isInView ? { opacity: 1, y: 0 } : {}}
              transition={{ delay: i * 0.04, duration: 0.3 }}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 p-5 hover:border-[var(--border-default)] transition-colors"
            >
              <div className="flex items-start gap-3">
                <span
                  className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded ${methodColors[ep.method] || ''}`}
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {ep.method}
                </span>
                <div className="flex-1 min-w-0">
                  <code
                    className="text-sm text-[var(--text-primary)] font-medium"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    {ep.path}
                  </code>
                  <p className="text-sm text-[var(--text-muted)] mt-1.5">{ep.description}</p>
                </div>
                {ep.auth && (
                  <span title="Requires authentication"><Lock className="w-3.5 h-3.5 text-[var(--text-subtle)] flex-shrink-0 mt-1" /></span>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Response format */}
      <div className="mt-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-6">
        <div className="flex items-center gap-2.5 mb-3">
          <FileJson className="w-4 h-4 text-[var(--accent)]" />
          <h3
            className="text-sm font-semibold text-[var(--text-primary)]"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            Response Format
          </h3>
        </div>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed mb-4">
          All responses are returned as JSON. Successful responses include a <code className="px-1.5 py-0.5 bg-[var(--bg-elevated)] rounded text-[var(--accent)] text-xs" style={{ fontFamily: 'var(--font-mono)' }}>data</code> field.
          Errors include <code className="px-1.5 py-0.5 bg-[var(--bg-elevated)] rounded text-[var(--accent)] text-xs" style={{ fontFamily: 'var(--font-mono)' }}>error</code> and <code className="px-1.5 py-0.5 bg-[var(--bg-elevated)] rounded text-[var(--accent)] text-xs" style={{ fontFamily: 'var(--font-mono)' }}>message</code> fields with appropriate HTTP status codes.
        </p>
        <div className="rounded-lg bg-[var(--bg-root)] border border-[var(--border-subtle)] p-4">
          <pre className="text-xs text-[var(--text-muted)] overflow-x-auto" style={{ fontFamily: 'var(--font-mono)' }}>
{`{
  "data": {
    "session_id": "ses_abc123",
    "status": "completed",
    "openscad_code": "module bracket(w=40) { ... }",
    "parameters": [
      { "name": "w", "value": 40, "min": 10, "max": 200 }
    ]
  }
}`}
          </pre>
        </div>
      </div>

      {/* CTA */}
      <div className="mt-10 text-center">
        <p className="text-sm text-[var(--text-muted)] mb-4">
          Need help integrating? Our team is ready to assist.
        </p>
        <button
          onClick={() => navigate('/contact')}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-[var(--accent)] border border-[var(--accent)]/20 bg-[var(--accent-subtle)] rounded-xl hover:bg-[var(--accent-muted)] transition-colors"
          style={{ fontFamily: 'var(--font-heading)' }}
        >
          Contact Engineering Support
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </StaticPageLayout>
  );
}
