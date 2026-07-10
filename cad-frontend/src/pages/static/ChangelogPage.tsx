import { motion, useInView } from 'framer-motion';
import { useRef } from 'react';
import { Sparkles, Wrench, Zap, Shield, Box } from 'lucide-react';
import StaticPageLayout from './StaticPageLayout';

const releases = [
  {
    version: '1.7.0',
    date: 'July 2026',
    title: 'Free-Model Routing (staged rollout — flag-gated)',
    type: 'improvement',
    items: [
      'Config-driven fallback chains route text-generation to free OpenRouter endpoints (qwen3-coder:free, gpt-oss-120b:free, nemotron-3-super-120b:free) with a paid terminal fallback — users never see a hard failure',
      'Privacy hard rule: customer-uploaded drawings and PDFs always go to paid, no-training endpoints regardless of flag state',
      'Free badge added to model dropdown for cost_tier:"free" models; server-driven via GET /api/hybrid/models',
      'Disabled by default (ENABLE_FREE_MODELS / FREE_MODEL_ROUTING env flags); byte-identical behavior until opted in',
      'PDF processing migrated from PyMuPDF (AGPL) to pypdfium2 (BSD/Apache) — licensing exposure removed',
    ],
  },
  {
    version: '1.6.0',
    date: 'July 2026',
    title: 'Flip Mode — Draft Blueprint Workspace',
    type: 'feature',
    items: [
      'App-wide forge ↔ draft mode toggle (FlipToggle) in all four nav surfaces: landing, static pages, Dashboard, workspace headers',
      'Cmd/Ctrl+Shift+M keyboard shortcut and command palette entry for mode flip',
      'FlipCurtain framer-motion transition (~0.5 s drop/lift); instantly skipped when prefers-reduced-motion is set',
      'Toggle disabled with tooltip while a generation or WASM compile is in flight — no mid-generation state races',
      'Draft blueprint theme: drafting-blue accent palette replacing amber, applied via CSS [data-mode="draft"] override block',
      'DraftingWorkspace at /create in draft mode: upload STEP/STL or pick a recent session, compile via WASM, POST to drawing endpoint',
      'Mode-aware Dashboard: "Generate drawing" action per session card; forge-only quick actions hidden in draft mode',
      'Draft landing page: distinct hero ("3D models to dimensioned 2D drawings in seconds"), CTA, and static composed SVG mockup',
      '?mode=draft URL param deep-links into draft mode; shareable for marketing and direct handoffs',
    ],
  },
  {
    version: '1.5.0',
    date: 'July 2026',
    title: '3D→2D Drawing Engine + 16 Performance Fixes',
    type: 'feature',
    items: [
      'Deterministic OCCT HLR drawing engine: exact hidden-line-removal projection (no AI estimation) producing dimensionally accurate engineering sheets',
      'Third-angle view grid (front / top / right / isometric), ISO 5455 auto-scale, ISO 7200 title block',
      'Bbox dimension lines, circular-edge Ø callouts with center marks on BREP sources; PolyAlgo path for STL/mesh sources',
      'SVG (canonical, layered) and DXF (VISIBLE/HIDDEN/DIM/TITLE layers, ezdxf 1.4.4) outputs; PDF via browser print',
      'Stateless POST /api/drawings/generate endpoint — free (0 credits), 10 req/min rate limit, geofenced, activity-logged',
      '"2D Drawing" split-button with options popover in PromptWorkspace; pan/zoom DrawingViewer with layer toggles and downloads',
      'Docker image reduced from 6.2 GB to 1.27 GB (-80%) via two-stage build stripping build toolchain',
      'WASM bundle reduced from 300 KB to 83 KB gzip via brotli pre-compression; served with content-encoding: br',
      'WASM instance reused across refinements (cold-start eliminated after first compile; kill-switch REUSE_WASM_INSTANCE available)',
      'AI and OCCT/G-code calls moved to run_in_executor — event loop no longer blocked during long-running CPU work',
      'Two uvicorn workers + Redis for rate-limit sharing; SIGTERM now correctly reaches uvicorn (no more conda PID 1 trap)',
      'Three.js demand frameloop: renders only on interaction (auto-rotate, gizmo hover, cross-section drag); idle GPU usage near zero',
      'PostHog consent-deferred: no analytics network calls before user accepts the cookie banner',
      'DB indexes added on hot query paths (session lookup, credit balance reads)',
    ],
  },
  {
    version: '1.4.0',
    date: 'March 2026',
    title: 'Enhanced Landing Page & SEO',
    type: 'feature',
    items: [
      'Completely redesigned landing page with cinematic scroll animations',
      'Added SEO meta tags, Open Graph, and structured data',
      'New marquee ticker showing technology capabilities',
      'Testimonials and social proof section',
      'Interactive FAQ accordion',
      'Full static pages: Pricing, About, Docs, Contact, Terms, Privacy',
    ],
  },
  {
    version: '1.3.0',
    date: 'February 2026',
    title: 'Mobile Responsiveness & Automation Dashboard',
    type: 'feature',
    items: [
      'Full mobile responsiveness across all routes',
      'Automation dashboard for content and social management',
      'Reddit monitoring integration',
      'N8N workflow runner integration',
      'Admin panel mobile optimization',
    ],
  },
  {
    version: '1.2.0',
    date: 'January 2026',
    title: 'Performance Optimization',
    type: 'improvement',
    items: [
      'Non-blocking font loading for faster FCP',
      'Lazy-loaded OpenCV module (8.5MB deferred)',
      'Code-split vendor chunks for better caching',
      'Gzip static asset support',
      '3D model generation loading states improved',
    ],
  },
  {
    version: '1.1.0',
    date: 'December 2025',
    title: 'Organization Management & Credits',
    type: 'feature',
    items: [
      'Multi-tenant organization support',
      'Credit-based usage system with admin controls',
      'Organization invitations and role management',
      'Activity logging and audit trail',
      'Credit allocation and tracking per user',
    ],
  },
  {
    version: '1.0.0',
    date: 'November 2025',
    title: 'Initial Release',
    type: 'release',
    items: [
      'Text-to-3D prompt-based generation',
      'Drawing-to-model 7-step pipeline',
      'In-browser OpenSCAD compilation via WebAssembly',
      'STL, STEP, and SCAD export',
      'Chat-based model refinement',
      'Parameter slider editor',
      'Multi-model AI pipeline (GPT-4, Claude, Gemini)',
      'User authentication and session management',
      '3D viewer with measurement and cross-section tools',
    ],
  },
];

const typeIcons: Record<string, typeof Sparkles> = {
  feature: Sparkles,
  improvement: Zap,
  fix: Wrench,
  security: Shield,
  release: Box,
};

const typeLabels: Record<string, string> = {
  feature: 'New Features',
  improvement: 'Improvements',
  fix: 'Bug Fixes',
  security: 'Security',
  release: 'Major Release',
};

const typeColors: Record<string, string> = {
  feature: 'text-[var(--accent)] bg-[var(--accent)]/10',
  improvement: 'text-[var(--info)] bg-[var(--info)]/10',
  fix: 'text-[var(--warning)] bg-[var(--warning)]/10',
  security: 'text-[var(--success)] bg-[var(--success)]/10',
  release: 'text-[var(--secondary)] bg-[var(--secondary)]/10',
};

export default function ChangelogPage() {
  return (
    <StaticPageLayout
      title="Changelog"
      subtitle="A history of what we have shipped. Every update, improvement, and new feature."
    >
      <div className="mt-10 space-y-8 max-w-3xl">
        {releases.map((release, i) => {
          const ref = useRef(null);
          const isInView = useInView(ref, { once: true, margin: '-40px' });
          const Icon = typeIcons[release.type] || Sparkles;
          return (
            <motion.div
              ref={ref}
              key={release.version}
              initial={{ opacity: 0, y: 20 }}
              animate={isInView ? { opacity: 1, y: 0 } : {}}
              transition={{ delay: i * 0.06, duration: 0.5 }}
              className="relative pl-8 border-l-2 border-[var(--border-subtle)]"
            >
              {/* Timeline dot */}
              <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-[var(--bg-root)] border-2 border-[var(--accent)]/40 flex items-center justify-center">
                <div className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
              </div>

              <div className="flex items-center gap-3 mb-3">
                <span
                  className="text-lg font-bold text-[var(--text-primary)]"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  v{release.version}
                </span>
                <span
                  className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded-full ${typeColors[release.type] || ''}`}
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  <Icon className="w-2.5 h-2.5 inline mr-1" />
                  {typeLabels[release.type]}
                </span>
                <span
                  className="text-xs text-[var(--text-subtle)]"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {release.date}
                </span>
              </div>

              <h3
                className="text-base font-semibold text-[var(--text-primary)] mb-3"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                {release.title}
              </h3>

              <ul className="space-y-1.5">
                {release.items.map((item, j) => (
                  <li key={j} className="flex items-start gap-2 text-sm text-[var(--text-muted)]">
                    <span className="w-1 h-1 rounded-full bg-[var(--text-subtle)] mt-2 flex-shrink-0" />
                    {item}
                  </li>
                ))}
              </ul>
            </motion.div>
          );
        })}
      </div>
    </StaticPageLayout>
  );
}
