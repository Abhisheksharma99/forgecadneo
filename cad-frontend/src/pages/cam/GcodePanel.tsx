/**
 * Drawing → G-code.
 *
 * Upload a CAD-exported PDF, confirm the features recovered from its vector
 * geometry, supply the depths (they live in section views and callouts, not in
 * the plan, so they are asked for rather than guessed), and post the result for
 * a specific control.
 *
 * The preview matters: this drives a spindle, and a machinist should see what
 * was recognised before the tool touches the part.
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Upload, FileText, Loader2, Play, Download, AlertTriangle, CircleDot,
  Layers, Info,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  camAPI, MM_PER_INCH,
  type CamCapabilities, type CamJob, type ExtractedSheet, type PostProcessor,
  type ToolLibrary,
} from '../../api/cam';
import { Field, headingStyle, inputCls, monoStyle, primaryBtnCls, round } from './ui';

interface Props {
  library: ToolLibrary | null;
  capabilities: CamCapabilities | null;
}

/** Depths and thread the drawing cannot tell us, in the sheet's own units. */
interface DepthSettings {
  pocketDepth: string;
  holeDepth: string;
  threadPitch: string;
  threaded: boolean;
}

const THREAD_PRESETS: { label: string; pitchMm: number }[] = [
  { label: '10-32 UNF', pitchMm: MM_PER_INCH / 32 },
  { label: '1/4-20 UNC', pitchMm: MM_PER_INCH / 20 },
  { label: '8-32 UNC', pitchMm: MM_PER_INCH / 32 },
  { label: 'M4 × 0.7', pitchMm: 0.7 },
  { label: 'M5 × 0.8', pitchMm: 0.8 },
  { label: 'M6 × 1.0', pitchMm: 1.0 },
  { label: 'M8 × 1.25', pitchMm: 1.25 },
];

export default function GcodePanel({ library, capabilities }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [sheets, setSheets] = useState<ExtractedSheet[]>([]);
  const [extractWarnings, setExtractWarnings] = useState<string[]>([]);
  const [activeSheet, setActiveSheet] = useState(0);
  const [extracting, setExtracting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [job, setJob] = useState<CamJob | null>(null);

  const [depths, setDepths] = useState<DepthSettings>({
    pocketDepth: '',
    holeDepth: '',
    threadPitch: String(round(MM_PER_INCH / 32, 4)),
    threaded: true,
  });
  const [material, setMaterial] = useState('aluminium');
  const [post, setPost] = useState('linuxcnc');
  const [outputUnits, setOutputUnits] = useState<'mm' | 'inch'>('mm');
  const [spotDrill, setSpotDrill] = useState(true);

  const sheet = sheets[activeSheet] ?? null;
  const sheetUnits = sheet?.units === 'inch' ? 'inch' : 'mm';
  const unitScale = sheetUnits === 'inch' ? MM_PER_INCH : 1;
  const suffix = sheetUnits === 'inch' ? '"' : 'mm';

  const handleFile = useCallback(async (chosen: File) => {
    setFile(chosen);
    setJob(null);
    setSheets([]);
    setExtracting(true);
    try {
      const result = await camAPI.extractFeatures(chosen);
      setSheets(result.sheets);
      setExtractWarnings(result.warnings);
      // Land on the sheet with the most features — usually the finished part.
      const richest = result.sheets.reduce(
        (best, s, i) =>
          s.holes.length + s.profiles.length >
          result.sheets[best].holes.length + result.sheets[best].profiles.length
            ? i
            : best,
        0
      );
      setActiveSheet(richest);
      const found = result.sheets.reduce(
        (n, s) => n + s.holes.length + s.profiles.length,
        0
      );
      toast.success(`Read ${result.sheets.length} sheet(s), ${found} features`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not read that drawing');
      setFile(null);
    } finally {
      setExtracting(false);
    }
  }, []);

  const canGenerate = useMemo(() => {
    if (!library || !sheet?.resolved) return false;
    const hasHoles = sheet.holes.length > 0 && Number(depths.holeDepth) > 0;
    const hasPockets = sheet.profiles.length > 0 && Number(depths.pocketDepth) > 0;
    return hasHoles || hasPockets;
  }, [library, sheet, depths]);

  const handleGenerate = async () => {
    if (!library || !sheet) return;
    setGenerating(true);
    setJob(null);
    try {
      const holeDepthMm = Number(depths.holeDepth) * unitScale;
      const pocketDepthMm = Number(depths.pocketDepth) * unitScale;

      const result = await camAPI.createJob({
        name: file?.name.replace(/\.pdf$/i, '') || 'part',
        library_id: library.id,
        material,
        // The list comes from /capabilities, so it is always a real post name.
        post_processor: post as PostProcessor,
        output_units: outputUnits,
        stock_length_mm: sheet.outline_width_mm ?? undefined,
        stock_width_mm: sheet.outline_height_mm ?? undefined,
        spot_drill: spotDrill,
        holes:
          holeDepthMm > 0
            ? sheet.holes.map((h) => ({
                x: h.x,
                y: h.y,
                diameter_mm: h.diameter_mm,
                depth_mm: holeDepthMm,
                threaded: depths.threaded,
                thread_pitch_mm: depths.threaded ? Number(depths.threadPitch) : null,
              }))
            : [],
        pockets:
          pocketDepthMm > 0
            ? sheet.profiles.map((p) => ({
                points: p.points,
                depth_mm: pocketDepthMm,
                label: p.label,
              }))
            : [],
      });
      setJob(result);
      toast.success(`${result.operations.length} operations, ${result.gcode_lines} lines`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not generate G-code');
    } finally {
      setGenerating(false);
    }
  };

  const handleDownload = async () => {
    if (!job) return;
    try {
      const text = await camAPI.fetchGcode(job.id);
      const blob = new Blob([text], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${job.name || 'part'}.nc`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Download failed');
    }
  };

  return (
    <div className="space-y-5">
      {!library && (
        <Notice tone="warn">
          Pick or create a tool library first — G-code is generated against the
          cutters in it.
        </Notice>
      )}

      {capabilities && !capabilities.toolpaths_available && (
        <Notice tone="warn">{capabilities.reason}</Notice>
      )}

      {/* Upload */}
      <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60 p-5">
        <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-1" style={headingStyle}>
          <FileText className="w-4 h-4 inline mr-1.5 text-[var(--accent)]" />
          Drawing
        </h2>
        <p className="text-[11px] text-[var(--text-muted)] mb-4">
          A PDF exported from CAD. Geometry is read from its vector data, so a
          scan or a photo will not work.
        </p>

        <input
          ref={fileInput}
          type="file"
          accept="application/pdf"
          className="hidden"
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            if (chosen) handleFile(chosen);
          }}
        />

        <button
          onClick={() => fileInput.current?.click()}
          disabled={extracting}
          className="w-full flex items-center justify-center gap-2 px-4 py-6 border border-dashed border-[var(--border-subtle)] hover:border-[var(--accent)] rounded-xl text-sm text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors disabled:opacity-50"
        >
          {extracting ? (
            <><Loader2 className="w-4 h-4 animate-spin" /> Reading the drawing…</>
          ) : file ? (
            <><FileText className="w-4 h-4" /> {file.name} — choose another</>
          ) : (
            <><Upload className="w-4 h-4" /> Choose a PDF drawing</>
          )}
        </button>
      </div>

      {extractWarnings.map((w, i) => (
        <Notice key={i} tone="warn">{w}</Notice>
      ))}

      {/* Sheets */}
      {sheets.length > 0 && (
        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60">
          <div className="flex items-center gap-2 p-5 pb-0">
            <Layers className="w-4 h-4 text-[var(--accent)]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]" style={headingStyle}>
              Recovered features
            </h2>
          </div>

          {sheets.length > 1 && (
            <div className="flex flex-wrap gap-2 px-5 pt-4">
              {sheets.map((s, i) => (
                <button
                  key={i}
                  onClick={() => setActiveSheet(i)}
                  className={`px-3 py-1.5 rounded-lg border text-xs transition-colors ${
                    i === activeSheet
                      ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                  }`}
                  style={monoStyle}
                >
                  Sheet {i + 1}
                  <span className="ml-1.5 opacity-60">
                    {s.holes.length}○ {s.profiles.length}▢
                  </span>
                </button>
              ))}
            </div>
          )}

          {sheet && (
            <div className="p-5 space-y-4">
              {!sheet.resolved ? (
                <Notice tone="warn">
                  The drawing scale could not be established on this sheet, so its
                  geometry is not usable. Sheets need the overall width and height
                  dimensioned.
                </Notice>
              ) : (
                <>
                  <FeaturePreview sheet={sheet} />
                  <div
                    className="flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-[var(--text-muted)]"
                    style={monoStyle}
                  >
                    <span>
                      Outline {fmt(sheet.outline_width_mm, sheetUnits)} ×{' '}
                      {fmt(sheet.outline_height_mm, sheetUnits)}{suffix}
                    </span>
                    <span>{sheet.holes.length} holes</span>
                    <span>{sheet.profiles.length} closed profiles</span>
                    <span>units: {sheet.units ?? 'unknown'}</span>
                  </div>
                  {sheet.profiles.map((p) => (
                    <div key={p.label} className="text-[11px] text-[var(--text-muted)]" style={monoStyle}>
                      {p.label}: {fmt(p.width_mm, sheetUnits)} × {fmt(p.height_mm, sheetUnits)}{suffix}
                      {p.min_corner_radius_mm != null && (
                        <> · tightest inside radius {fmt(p.min_corner_radius_mm, sheetUnits)}{suffix}</>
                      )}
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Depths & settings */}
      {sheet?.resolved && (
        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60 p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]" style={headingStyle}>
              <Info className="w-4 h-4 inline mr-1.5 text-[var(--accent)]" />
              Depths and setup
            </h2>
            <p className="text-[11px] text-[var(--text-muted)] mt-1">
              Depth is not in the plan view — read it off the section view or the
              callout and enter it here. Z0 is the top face; cuts run down from there.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {sheet.holes.length > 0 && (
              <Field label={`Hole depth (${suffix})`} hint="From the top face, to full diameter">
                <input
                  type="number"
                  step="any"
                  className={inputCls}
                  placeholder={sheetUnits === 'inch' ? '0.380' : '9.65'}
                  value={depths.holeDepth}
                  onChange={(e) => setDepths((d) => ({ ...d, holeDepth: e.target.value }))}
                />
              </Field>
            )}

            {sheet.profiles.length > 0 && (
              <Field label={`Pocket depth (${suffix})`}>
                <input
                  type="number"
                  step="any"
                  className={inputCls}
                  placeholder={sheetUnits === 'inch' ? '0.500' : '12.7'}
                  value={depths.pocketDepth}
                  onChange={(e) => setDepths((d) => ({ ...d, pocketDepth: e.target.value }))}
                />
              </Field>
            )}

            <Field label="Material">
              <select
                className={inputCls}
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
              >
                {(capabilities?.materials ?? ['aluminium']).map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </Field>

            <Field label="Control / post">
              <select className={inputCls} value={post} onChange={(e) => setPost(e.target.value)}>
                {(capabilities?.posts ?? ['linuxcnc']).map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </Field>

            <Field label="Output units" hint="What the G-code itself is written in">
              <select
                className={inputCls}
                value={outputUnits}
                onChange={(e) => setOutputUnits(e.target.value as 'mm' | 'inch')}
              >
                <option value="mm">Millimetres (G21)</option>
                <option value="inch">Inches (G20)</option>
              </select>
            </Field>
          </div>

          {sheet.holes.length > 0 && (
            <div className="pt-4 border-t border-[var(--border-subtle)] space-y-3">
              <label className="flex items-center gap-2 text-sm text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={depths.threaded}
                  onChange={(e) => setDepths((d) => ({ ...d, threaded: e.target.checked }))}
                  className="accent-[var(--accent)]"
                />
                Holes are tapped
              </label>

              {depths.threaded && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Thread">
                    <select
                      className={inputCls}
                      value={depths.threadPitch}
                      onChange={(e) =>
                        setDepths((d) => ({ ...d, threadPitch: e.target.value }))
                      }
                    >
                      {THREAD_PRESETS.map((t) => (
                        <option key={t.label} value={String(round(t.pitchMm, 4))}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Pitch (mm)" hint="Tap feed is locked to one pitch per rev">
                    <input
                      type="number"
                      step="any"
                      className={inputCls}
                      value={depths.threadPitch}
                      onChange={(e) =>
                        setDepths((d) => ({ ...d, threadPitch: e.target.value }))
                      }
                    />
                  </Field>
                </div>
              )}

              <label className="flex items-center gap-2 text-sm text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={spotDrill}
                  onChange={(e) => setSpotDrill(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                Spot drill first
              </label>
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              onClick={handleGenerate}
              disabled={!canGenerate || generating}
              className={primaryBtnCls}
              style={headingStyle}
            >
              {generating ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> Generating…</>
              ) : (
                <><Play className="w-4 h-4" /> Generate G-code</>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Result */}
      {job && (
        <div className="rounded-2xl border border-[var(--accent)]/30 bg-[var(--bg-surface)]/60 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]" style={headingStyle}>
                {job.name}
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5" style={monoStyle}>
                {job.post_processor} · {job.output_units} · {job.gcode_lines} lines
              </p>
            </div>
            <button onClick={handleDownload} className={primaryBtnCls} style={headingStyle}>
              <Download className="w-4 h-4" />
              Download .nc
            </button>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
            {job.operations.map((op, i) => (
              <div key={i} className="flex items-center gap-3 p-3">
                <span
                  className="shrink-0 w-11 text-center px-2 py-1 rounded-lg bg-[var(--bg-elevated)] text-xs font-semibold text-[var(--accent)]"
                  style={monoStyle}
                >
                  T{op.tool_number}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-[var(--text-primary)] truncate">{op.name}</p>
                  <p className="text-[11px] text-[var(--text-muted)]" style={monoStyle}>
                    {op.tool_name} · Ø{op.tool_diameter_mm.toFixed(3)}mm · {op.rpm} rpm ·{' '}
                    {op.move_count} moves
                  </p>
                </div>
              </div>
            ))}
          </div>

          {job.warnings.map((w, i) => (
            <Notice key={i} tone="warn">{w}</Notice>
          ))}

          <Notice tone="info">
            Dry-run this program above the part before you cut. Verify the work
            offset, tool numbers and offsets against your own setup sheet.
          </Notice>
        </div>
      )}
    </div>
  );
}

/* ─── Feature preview ────────────────────────────────────────────── */

/**
 * Plan view of what was recognised, in machine orientation (Y up). Drawn from
 * the same coordinates the toolpaths are generated from, so a mis-read shows up
 * here rather than at the machine.
 */
function FeaturePreview({ sheet }: { sheet: ExtractedSheet }) {
  const w = sheet.outline_width_mm ?? 0;
  const h = sheet.outline_height_mm ?? 0;
  if (w <= 0 || h <= 0) return null;

  const pad = Math.max(w, h) * 0.06;
  const vb = `${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}`;
  const stroke = Math.max(w, h) * 0.004;

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
      <svg
        viewBox={vb}
        className="w-full"
        style={{ maxHeight: 320, aspectRatio: `${w + 2 * pad} / ${h + 2 * pad}` }}
        role="img"
        aria-label="Recovered features, plan view"
      >
        {/* SVG y runs down; flip so the preview matches machine orientation. */}
        <g transform={`translate(0, ${h}) scale(1, -1)`}>
          <rect
            x={0}
            y={0}
            width={w}
            height={h}
            fill="none"
            stroke="var(--text-subtle)"
            strokeWidth={stroke}
          />
          {sheet.profiles.map((p) => (
            <polygon
              key={p.label}
              points={p.points.map(([x, y]) => `${x},${y}`).join(' ')}
              fill="var(--accent)"
              fillOpacity={0.12}
              stroke="var(--accent)"
              strokeWidth={stroke * 1.4}
            />
          ))}
          {sheet.holes.map((hole, i) => (
            <circle
              key={i}
              cx={hole.x}
              cy={hole.y}
              r={hole.diameter_mm / 2}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={stroke * 1.4}
            />
          ))}
        </g>
      </svg>
    </div>
  );
}

/* ─── Small pieces ───────────────────────────────────────────────── */

function fmt(mm: number | null | undefined, units: string): string {
  if (mm == null) return '—';
  const v = units === 'inch' ? mm / MM_PER_INCH : mm;
  return v.toFixed(units === 'inch' ? 3 : 2);
}

function Notice({
  tone,
  children,
}: {
  tone: 'warn' | 'info';
  children: React.ReactNode;
}) {
  const warn = tone === 'warn';
  const Icon = warn ? AlertTriangle : CircleDot;
  return (
    <div
      className={`rounded-xl border p-4 flex items-start gap-3 ${
        warn
          ? 'border-amber-500/20 bg-amber-500/5'
          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
      }`}
    >
      <Icon
        className={`w-4 h-4 shrink-0 mt-0.5 ${warn ? 'text-amber-400' : 'text-[var(--accent)]'}`}
      />
      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{children}</p>
    </div>
  );
}
