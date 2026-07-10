/**
 * DraftHeroMockup — hero visual for Draft mode.
 * Direction: 3D isometric part → dimensioned drawing sheet + pipeline code.
 *
 * LEFT  : Isometric line-art of a bracket with draw-in stroke animation and
 *         staggered dimension-callout fade-in (respects prefers-reduced-motion).
 * RIGHT : Mini dimensioned-drawing sheet (front view + title block) stacked
 *         above the TypewriterCode pipeline panel.
 *
 * Aesthetic: stroke-based, CSS-var colours only (no hardcoded hex).
 */

import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { FileCode, Layers, Code2 } from 'lucide-react';
import type { TypewriterLine } from '../../content/landingContent';

/* ── CSS animations injected as a style tag ── */
const DRAFT_KEYFRAMES = `
@keyframes fcnDrawIn {
  from { stroke-dashoffset: 700; }
  to   { stroke-dashoffset: 0; }
}
@keyframes fcnDimFade {
  from { opacity: 0; transform: translateY(3px); }
  to   { opacity: 1; transform: translateY(0); }
}
@media (prefers-reduced-motion: reduce) {
  .fcn-iso-stroke { animation: none !important; stroke-dashoffset: 0 !important; }
  .fcn-dim        { animation: none !important; opacity: 1 !important; }
}
`;

/* Helper: animated stroke path/polygon */
const strokeStyle = (delayS: number): React.CSSProperties => ({
  strokeDasharray: 700,
  strokeDashoffset: 700,
  animation: `fcnDrawIn 1.1s ease-out ${delayS}s forwards`,
});

/* Helper: dimension callout fade-in style */
const dimStyle = (delayS: number): React.CSSProperties => ({
  opacity: 0,
  animation: `fcnDimFade 0.45s ease-out ${delayS}s forwards`,
});

/* ─────────────────────────────────────────────────────────────
   LEFT PANEL — Isometric 3D part (bracket)
   viewBox 0 0 210 148
   Isometric vectors (scale = 2 px/unit):
     right:  (1.732, 1)
     back:  (-1.732, 1)
     up:    (0, -2)
   Box: W=26, D=10, H=15 units
   Origin FBL = (52, 98)
   FBR=(97,124), FTL=(52,68), FTR=(97,94)
   BBL=(34,108), BTL=(34,78), BTR=(80,104), BBR=(80,134)
   Hole centre: (75, 96), ellipse rx=8.5 ry=5 rotate(-45)
   ───────────────────────────────────────────────────────────── */
const IsoPartSVG: React.FC = () => (
  <svg
    viewBox="0 0 210 148"
    className="w-full h-auto"
    style={{ maxHeight: '118px' }}
    aria-label="Isometric view of bracket part"
  >
    {/* ── Filled faces (very subtle, uses surface vars for depth) ── */}

    {/* Right face fill */}
    <polygon
      points="97,124 97,94 80,104 80,134"
      fill="var(--bg-elevated)"
      stroke="none"
    />
    {/* Top face fill */}
    <polygon
      points="52,68 97,94 80,104 34,78"
      fill="var(--bg-surface)"
      stroke="none"
    />
    {/* Front face fill */}
    <polygon
      points="52,98 97,124 97,94 52,68"
      fill="var(--bg-root)"
      stroke="none"
    />

    {/* ── Animated outline strokes ── */}

    {/* Front face */}
    <polygon
      className="fcn-iso-stroke"
      points="52,98 97,124 97,94 52,68"
      fill="none"
      stroke="var(--text-subtle)"
      strokeWidth="1.4"
      style={strokeStyle(0.05)}
    />

    {/* Top face */}
    <polygon
      className="fcn-iso-stroke"
      points="52,68 97,94 80,104 34,78"
      fill="none"
      stroke="var(--text-subtle)"
      strokeWidth="1.4"
      style={strokeStyle(0.2)}
    />

    {/* Right face */}
    <polygon
      className="fcn-iso-stroke"
      points="97,124 97,94 80,104 80,134"
      fill="none"
      stroke="var(--text-subtle)"
      strokeWidth="1.4"
      style={strokeStyle(0.35)}
    />

    {/* Hidden silhouette back edges (dashed) */}
    <line
      className="fcn-iso-stroke"
      x1="34" y1="108" x2="34" y2="78"
      stroke="var(--text-subtle)"
      strokeWidth="0.9"
      strokeDasharray="4 3"
      style={{ ...strokeStyle(0.45), strokeDashoffset: undefined }}
      opacity="0.45"
    />
    <line
      className="fcn-iso-stroke"
      x1="34" y1="108" x2="52" y2="98"
      stroke="var(--text-subtle)"
      strokeWidth="0.9"
      strokeDasharray="4 3"
      style={{ ...strokeStyle(0.48), strokeDashoffset: undefined }}
      opacity="0.45"
    />
    <line
      className="fcn-iso-stroke"
      x1="34" y1="108" x2="80" y2="134"
      stroke="var(--text-subtle)"
      strokeWidth="0.9"
      strokeDasharray="4 3"
      style={{ ...strokeStyle(0.51), strokeDashoffset: undefined }}
      opacity="0.45"
    />

    {/* Accent highlight edges — top-face perimeter */}
    <polyline
      className="fcn-iso-stroke"
      points="52,68 97,94 80,104 34,78"
      fill="none"
      stroke="var(--accent)"
      strokeWidth="1.2"
      opacity="0.6"
      style={strokeStyle(0.55)}
    />

    {/* Hole on front face — isometric ellipse, rotated 45° */}
    <ellipse
      className="fcn-iso-stroke"
      cx="75" cy="97"
      rx="8.5" ry="5"
      transform="rotate(-45 75 97)"
      fill="none"
      stroke="var(--accent)"
      strokeWidth="1.3"
      style={strokeStyle(0.65)}
    />

    {/* Inner cylinder depth-line hint */}
    <ellipse
      className="fcn-iso-stroke"
      cx="75" cy="97"
      rx="8.5" ry="5"
      transform="translate(0, 9) rotate(-45 75 97)"
      fill="none"
      stroke="var(--accent)"
      strokeWidth="0.8"
      opacity="0.35"
      style={strokeStyle(0.7)}
    />

    {/* ── Dimension callouts (staggered fade-in after strokes complete) ── */}

    {/* Width dimension — below front bottom edge */}
    <g className="fcn-dim" style={dimStyle(0.85)}>
      {/* Witness lines */}
      <line x1="52" y1="127" x2="52" y2="138" stroke="var(--text-subtle)" strokeWidth="0.8" opacity="0.6" />
      <line x1="97" y1="127" x2="97" y2="138" stroke="var(--text-subtle)" strokeWidth="0.8" opacity="0.6" />
      {/* Arrow line with arrowheads */}
      <line x1="54" y1="135" x2="95" y2="135" stroke="var(--accent)" strokeWidth="0.9" />
      <polygon points="52,135 56,133 56,137" fill="var(--accent)" />
      <polygon points="97,135 93,133 93,137" fill="var(--accent)" />
      <text x="74.5" y="145" textAnchor="middle" fill="var(--accent)" fontSize="7.5" fontFamily="var(--font-mono)" fontWeight="500">80 mm</text>
    </g>

    {/* Height dimension — right of front face */}
    <g className="fcn-dim" style={dimStyle(1.0)}>
      <line x1="100" y1="68" x2="112" y2="68" stroke="var(--text-subtle)" strokeWidth="0.8" opacity="0.6" />
      <line x1="100" y1="98" x2="112" y2="98" stroke="var(--text-subtle)" strokeWidth="0.8" opacity="0.6" />
      <line x1="109" y1="70" x2="109" y2="96" stroke="var(--accent)" strokeWidth="0.9" />
      <polygon points="109,68 107,72 111,72" fill="var(--accent)" />
      <polygon points="109,98 107,94 111,94" fill="var(--accent)" />
      <text x="116" y="86" textAnchor="start" fill="var(--accent)" fontSize="7.5" fontFamily="var(--font-mono)" fontWeight="500">45 mm</text>
    </g>

    {/* Diameter callout — leader from hole */}
    <g className="fcn-dim" style={dimStyle(1.15)}>
      <line x1="80" y1="91" x2="138" y2="60" stroke="var(--text-subtle)" strokeWidth="0.8" opacity="0.7" />
      <circle cx="80" cy="91" r="1.5" fill="var(--accent)" />
      <text x="141" y="57" textAnchor="start" fill="var(--accent)" fontSize="7.5" fontFamily="var(--font-mono)" fontWeight="600">&#x2300; 25</text>
    </g>

    {/* Corner badge */}
    <g className="fcn-dim" style={dimStyle(1.25)}>
      <rect x="145" y="108" width="58" height="18" rx="3" fill="var(--accent)" fillOpacity="0.08" stroke="var(--accent)" strokeWidth="0.5" strokeOpacity="0.4" />
      <text x="174" y="120" textAnchor="middle" fill="var(--text-subtle)" fontSize="6.5" fontFamily="var(--font-mono)">STEP AP242</text>
    </g>
  </svg>
);

/* ─────────────────────────────────────────────────────────────
   RIGHT PANEL TOP — Mini drawing sheet motif
   Shows a front-view of the part with dims + title block strip.
   ───────────────────────────────────────────────────────────── */
const DrawingSheetMotif: React.FC = () => (
  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-root)]/70 overflow-hidden mb-3">
    <svg
      viewBox="0 0 200 96"
      className="w-full h-auto"
      style={{ maxHeight: '72px' }}
      aria-label="Engineering drawing sheet"
    >
      {/* Sheet outer border */}
      <rect x="2" y="2" width="196" height="92" fill="none" stroke="var(--border-default)" strokeWidth="1.2" />

      {/* Drawing area border (inner margin) */}
      <rect x="6" y="6" width="188" height="72" fill="none" stroke="var(--border-subtle)" strokeWidth="0.6" opacity="0.5" />

      {/* ── Front view ── */}
      {/* Part outline: rectangle */}
      <rect x="38" y="14" width="84" height="52" fill="none" stroke="var(--text-subtle)" strokeWidth="1.3" />

      {/* Hole: circle (dashed for through-hole) */}
      <circle cx="80" cy="40" r="13" fill="none" stroke="var(--text-subtle)" strokeWidth="1.1" strokeDasharray="5 2.5" />

      {/* Centreline cross (fine, accent) */}
      <line x1="67" y1="40" x2="93" y2="40" stroke="var(--accent)" strokeWidth="0.6" strokeDasharray="4 2" opacity="0.6" />
      <line x1="80" y1="27" x2="80" y2="53" stroke="var(--accent)" strokeWidth="0.6" strokeDasharray="4 2" opacity="0.6" />

      {/* Width dimension */}
      <line x1="38" y1="72" x2="38" y2="79" stroke="var(--text-subtle)" strokeWidth="0.7" opacity="0.6" />
      <line x1="122" y1="72" x2="122" y2="79" stroke="var(--text-subtle)" strokeWidth="0.7" opacity="0.6" />
      <line x1="40" y1="76" x2="120" y2="76" stroke="var(--accent)" strokeWidth="0.8" />
      <polygon points="38,76 42,74.5 42,77.5" fill="var(--accent)" />
      <polygon points="122,76 118,74.5 118,77.5" fill="var(--accent)" />
      <text x="80" y="74" textAnchor="middle" fill="var(--accent)" fontSize="6" fontFamily="var(--font-mono)">80</text>

      {/* Height dimension */}
      <line x1="122" y1="14" x2="130" y2="14" stroke="var(--text-subtle)" strokeWidth="0.7" opacity="0.6" />
      <line x1="122" y1="66" x2="130" y2="66" stroke="var(--text-subtle)" strokeWidth="0.7" opacity="0.6" />
      <line x1="127" y1="16" x2="127" y2="64" stroke="var(--accent)" strokeWidth="0.8" />
      <polygon points="127,14 125,18 129,18" fill="var(--accent)" />
      <polygon points="127,66 125,62 129,62" fill="var(--accent)" />
      <text x="127" y="43" textAnchor="middle" fill="var(--accent)" fontSize="6" fontFamily="var(--font-mono)" transform="rotate(-90 127 43)">45</text>

      {/* Ø callout */}
      <line x1="89" y1="30" x2="148" y2="12" stroke="var(--text-subtle)" strokeWidth="0.7" opacity="0.7" />
      <circle cx="89" cy="30" r="1.2" fill="var(--accent)" />
      <text x="150" y="12" textAnchor="start" fill="var(--accent)" fontSize="6.5" fontFamily="var(--font-mono)" fontWeight="600">&#x2300; 25</text>

      {/* Third-angle projection symbol (small, top-right of drawing area) */}
      <text x="9" y="14" fill="var(--text-subtle)" fontSize="5.5" fontFamily="var(--font-mono)" opacity="0.6">⊕ 3rd ANGLE</text>

      {/* ── Title block strip ── */}
      <line x1="2" y1="79" x2="198" y2="79" stroke="var(--border-default)" strokeWidth="1" />
      {/* Dividers */}
      <line x1="80" y1="79" x2="80" y2="94" stroke="var(--border-subtle)" strokeWidth="0.7" />
      <line x1="140" y1="79" x2="140" y2="94" stroke="var(--border-subtle)" strokeWidth="0.7" />
      {/* Title block text */}
      <text x="41" y="89" textAnchor="middle" fill="var(--text-muted)" fontSize="6" fontFamily="var(--font-mono)">BRACKET_V3</text>
      <text x="110" y="89" textAnchor="middle" fill="var(--text-muted)" fontSize="6" fontFamily="var(--font-mono)">SCALE 1:2</text>
      <text x="169" y="89" textAnchor="middle" fill="var(--text-muted)" fontSize="6" fontFamily="var(--font-mono)">A4 · ISO</text>
    </svg>
  </div>
);

/* ─────────────────────────────────────────────────────────────
   Inline TypewriterCode — same effect as LandingPage version.
   Duplicated here to avoid coupling with LandingPage internals.
   ───────────────────────────────────────────────────────────── */
const TypewriterCode: React.FC<{ lines: TypewriterLine[] }> = ({ lines }) => {
  const [visibleLines, setVisibleLines] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setVisibleLines((prev) => (prev < lines.length ? prev + 1 : prev));
    }, 300);
    return () => clearInterval(timer);
  }, [lines]);

  return (
    <div className="font-mono text-[10px] sm:text-[11px] leading-relaxed">
      {lines.map((line, i) => (
        <motion.div
          key={i}
          initial={{ opacity: 0, x: -8 }}
          animate={i < visibleLines ? { opacity: 1, x: 0 } : {}}
          transition={{ duration: 0.3, ease: 'easeOut' }}
          className={`${line.color} ${i >= visibleLines ? 'opacity-0' : ''}`}
        >
          {line.text}
        </motion.div>
      ))}
      {visibleLines < lines.length && (
        <span className="inline-block w-[6px] h-[12px] bg-[var(--accent)] animate-blink ml-0.5" />
      )}
    </div>
  );
};

/* ─────────────────────────────────────────────────────────────
   MAIN EXPORT
   ───────────────────────────────────────────────────────────── */
export const DraftHeroMockup: React.FC<{ typewriterLines: TypewriterLine[] }> = ({
  typewriterLines,
}) => (
  <div className="relative rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/80 backdrop-blur-xl overflow-hidden shadow-2xl shadow-black/40">
    {/* Inject animation keyframes once */}
    <style>{DRAFT_KEYFRAMES}</style>

    {/* Window chrome */}
    <div className="flex items-center gap-2 px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60">
      <div className="flex items-center gap-1.5">
        <div className="w-2.5 h-2.5 rounded-full bg-[#ff5f57]" />
        <div className="w-2.5 h-2.5 rounded-full bg-[#febc2e]" />
        <div className="w-2.5 h-2.5 rounded-full bg-[#28c840]" />
      </div>
      <div className="flex-1 flex justify-center">
        <div className="flex items-center gap-2 px-4 py-1 rounded-md bg-[var(--bg-root)]/60 border border-[var(--border-subtle)]">
          <FileCode className="w-3 h-3 text-[var(--text-subtle)]" />
          <span
            className="text-[10px] text-[var(--text-muted)]"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            ForgeCadNeo — Draft Mode
          </span>
        </div>
      </div>
      <div className="w-14" />
    </div>

    {/* Content: 3D Iso → Drawing Sheet + Pipeline */}
    <div className="grid grid-cols-1 md:grid-cols-2 divide-x divide-[var(--border-subtle)]">

      {/* ── LEFT: Isometric 3D part ── */}
      <div className="p-6">
        <div className="flex items-center gap-2 mb-4">
          <Layers className="w-3.5 h-3.5 text-[var(--accent)]" />
          <span
            className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            3D Model Input
          </span>
        </div>

        <div className="rounded-xl bg-[var(--bg-root)] border border-[var(--border-subtle)] p-4 mb-4">
          <div className="border border-dashed border-[var(--text-subtle)]/25 rounded-lg p-3 relative">
            <IsoPartSVG />
          </div>
        </div>

        {/* Status badges */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--success)]/10 border border-[var(--success)]/20">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)]" />
            <span
              className="text-[10px] font-medium text-[var(--success)]"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              STEP parsed
            </span>
          </div>
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--accent)]/10 border border-[var(--accent)]/20">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
            <span
              className="text-[10px] font-medium text-[var(--accent)]"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              BREP exact
            </span>
          </div>
        </div>
      </div>

      {/* ── RIGHT: Drawing sheet motif + pipeline code ── */}
      <div className="p-6 bg-[var(--bg-root)]/40">
        <div className="flex items-center gap-2 mb-4">
          <Code2 className="w-3.5 h-3.5 text-[var(--accent)]" />
          <span
            className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            Generated Drawing
          </span>
        </div>

        {/* Drawing sheet — sits above the code panel */}
        <DrawingSheetMotif />

        {/* Pipeline code */}
        <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3.5">
          <TypewriterCode lines={typewriterLines} />
        </div>
      </div>
    </div>
  </div>
);
