/**
 * EditorSidebar -- Left panel with model info, CAD operations, and export.
 */
import { useState, useCallback } from 'react';
import {
  Download,
  Sparkles,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Loader2,
  Undo2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import { useEditorStore } from './useEditorStore';
import {
  applyBoolean,
  applyHole,
  applyFillet,
  applyChamfer,
  applyShell,
  applyMirror,
  applyScale,
  applyUndo,
  getStlUrl,
  getStepUrl,
} from '../../api/viewerAPI';

function Section({ title, children, defaultOpen = true }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-[var(--border-subtle)]">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-2 px-4 py-2.5 text-[10px] font-semibold uppercase tracking-widest text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors"
        style={{ fontFamily: 'var(--font-mono)' }}
      >
        {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        {title}
      </button>
      {open && <div className="px-4 pb-3">{children}</div>}
    </div>
  );
}

function NumberInput({ label, value, onChange, min, max, step = 1 }: {
  label: string; value: number; onChange: (v: number) => void;
  min?: number; max?: number; step?: number;
}) {
  return (
    <label className="flex items-center gap-2">
      <span className="text-[11px] text-[var(--text-muted)] w-16 shrink-0" style={{ fontFamily: 'var(--font-mono)' }}>{label}</span>
      <input
        type="number"
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
        min={min}
        max={max}
        step={step}
        className="flex-1 px-2.5 py-1.5 rounded-lg bg-white/[0.05] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#e8a23e]/40"
        style={{ fontFamily: 'var(--font-mono)' }}
      />
    </label>
  );
}

function AxisSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[11px] text-[var(--text-muted)] w-16 shrink-0" style={{ fontFamily: 'var(--font-mono)' }}>Axis</span>
      <div className="flex gap-1">
        {['x', 'y', 'z'].map((a) => (
          <button
            key={a}
            onClick={() => onChange(a)}
            className={`px-3 py-1.5 text-[11px] font-bold rounded-lg transition-all ${
              value === a
                ? 'bg-[var(--accent-muted)] text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)] bg-white/[0.03]'
            }`}
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            {a.toUpperCase()}
          </button>
        ))}
      </div>
    </div>
  );
}

function OpButton({ label, onClick, loading, disabled }: {
  label: string; onClick: () => void; loading?: boolean; disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled || loading}
      className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#e8a23e]/10 text-[#e8a23e] text-xs font-semibold hover:bg-[#e8a23e]/20 disabled:opacity-50 disabled:cursor-not-allowed transition-all border border-[#e8a23e]/20"
    >
      {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
      {label}
    </button>
  );
}

export function EditorSidebar() {
  const session = useEditorStore((s) => s.session);
  const loading = useEditorStore((s) => s.loading);
  const setLoading = useEditorStore((s) => s.setLoading);
  const applyResult = useEditorStore((s) => s.applyResult);
  const historyLength = useEditorStore((s) => s.historyLength);
  const navigate = useNavigate();

  // Operation params
  const [boolPrimitive, setBoolPrimitive] = useState<string>('cylinder');
  const [boolOp, setBoolOp] = useState<string>('subtract');
  const [boolParams, setBoolParams] = useState({ x: 0, y: 0, z: 0, radius: 5, height: 20, width: 10, depth: 10, axis: 'z' });

  const [holeParams, setHoleParams] = useState({ x: 0, y: 0, z: 0, diameter: 5, depth: 50, axis: 'z' });
  const [filletRadius, setFilletRadius] = useState(1);
  const [chamferDist, setChamferDist] = useState(1);
  const [shellThickness, setShellThickness] = useState(2);
  const [mirrorPlane, setMirrorPlane] = useState('yz');
  const [scaleFactor, setScaleFactor] = useState(2);

  const sessionId = session?.session_id;
  const isStep = session?.is_step ?? false;

  const runOp = useCallback(async (fn: () => Promise<any>, name: string) => {
    if (!sessionId) return;
    setLoading(true);
    try {
      const result = await fn();
      applyResult(result);
      toast.success(`${name} applied`);
    } catch (e: any) {
      toast.error(e.message || `${name} failed`);
    } finally {
      setLoading(false);
    }
  }, [sessionId, setLoading, applyResult]);

  const handleUndo = () => runOp(() => applyUndo(sessionId!), 'Undo');

  const handleDownloadSTL = () => {
    if (!sessionId) return;
    const a = document.createElement('a');
    a.href = getStlUrl(sessionId);
    a.download = session?.filename?.replace(/\.(step|stp)$/i, '.stl') || 'model.stl';
    a.click();
  };

  const handleDownloadSTEP = () => {
    if (!sessionId) return;
    const a = document.createElement('a');
    a.href = getStepUrl(sessionId);
    a.download = session?.filename || 'model.step';
    a.click();
  };

  if (!session) return null;

  const bb = session.bounding_box;

  return (
    <div className="w-full md:w-72 shrink-0 bg-[var(--bg-surface)] md:border-r border-[var(--border-subtle)] overflow-y-auto md:h-full">
      {/* Model Info */}
      <Section title="Model Info">
        <div className="space-y-1.5 text-[11px]" style={{ fontFamily: 'var(--font-mono)' }}>
          <div className="flex justify-between">
            <span className="text-[var(--text-muted)]">File</span>
            <span className="text-[var(--text-secondary)] truncate max-w-[140px]" title={session.filename}>{session.filename}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--text-muted)]">Type</span>
            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${isStep ? 'bg-emerald-500/10 text-emerald-400' : 'bg-blue-500/10 text-blue-400'}`}>
              {isStep ? 'STEP (B-Rep)' : 'STL (Mesh)'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--text-muted)]">Size</span>
            <span className="text-[var(--text-secondary)]">{(session.file_size / 1024).toFixed(1)} KB</span>
          </div>
          {bb && (
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">Bbox</span>
              <span className="text-[var(--text-secondary)]">
                {bb.size[0].toFixed(1)} x {bb.size[1].toFixed(1)} x {bb.size[2].toFixed(1)}
              </span>
            </div>
          )}
          {session.faces != null && (
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">Faces</span>
              <span className="text-[var(--text-secondary)]">{session.faces}</span>
            </div>
          )}
          {session.edges != null && (
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">Edges</span>
              <span className="text-[var(--text-secondary)]">{session.edges}</span>
            </div>
          )}
        </div>
      </Section>

      {/* CAD Operations -- STEP only */}
      {isStep ? (
        <>
          {/* Boolean */}
          <Section title="Boolean" defaultOpen={false}>
            <div className="space-y-2">
              <div className="flex gap-1">
                {['subtract', 'union', 'intersect'].map((op) => (
                  <button
                    key={op}
                    onClick={() => setBoolOp(op)}
                    className={`flex-1 py-1.5 text-[10px] font-semibold rounded-lg transition-all ${
                      boolOp === op ? 'bg-[var(--accent-muted)] text-[var(--accent)]' : 'text-[var(--text-muted)] bg-white/[0.03]'
                    }`}
                  >
                    {op === 'subtract' ? 'Cut' : op === 'union' ? 'Add' : 'Intersect'}
                  </button>
                ))}
              </div>
              <div className="flex gap-1">
                {['box', 'cylinder', 'sphere', 'cone'].map((p) => (
                  <button
                    key={p}
                    onClick={() => setBoolPrimitive(p)}
                    className={`flex-1 py-1.5 text-[10px] font-semibold rounded-lg capitalize transition-all ${
                      boolPrimitive === p ? 'bg-white/[0.08] text-[var(--text-primary)]' : 'text-[var(--text-muted)] bg-white/[0.03]'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <NumberInput label="X" value={boolParams.x} onChange={(v) => setBoolParams({ ...boolParams, x: v })} />
              <NumberInput label="Y" value={boolParams.y} onChange={(v) => setBoolParams({ ...boolParams, y: v })} />
              <NumberInput label="Z" value={boolParams.z} onChange={(v) => setBoolParams({ ...boolParams, z: v })} />
              {(boolPrimitive === 'cylinder' || boolPrimitive === 'sphere' || boolPrimitive === 'cone') && (
                <NumberInput label="Radius" value={boolParams.radius} onChange={(v) => setBoolParams({ ...boolParams, radius: v })} min={0.1} step={0.5} />
              )}
              {(boolPrimitive === 'box') && (
                <>
                  <NumberInput label="Width" value={boolParams.width} onChange={(v) => setBoolParams({ ...boolParams, width: v })} min={0.1} />
                  <NumberInput label="Depth" value={boolParams.depth} onChange={(v) => setBoolParams({ ...boolParams, depth: v })} min={0.1} />
                </>
              )}
              {(boolPrimitive !== 'sphere') && (
                <NumberInput label="Height" value={boolParams.height} onChange={(v) => setBoolParams({ ...boolParams, height: v })} min={0.1} />
              )}
              {(boolPrimitive !== 'sphere' && boolPrimitive !== 'box') && (
                <AxisSelect value={boolParams.axis} onChange={(v) => setBoolParams({ ...boolParams, axis: v })} />
              )}
              <OpButton
                label={`Apply ${boolOp === 'subtract' ? 'Cut' : boolOp === 'union' ? 'Add' : 'Intersect'}`}
                loading={loading}
                onClick={() => runOp(
                  () => applyBoolean(sessionId!, boolPrimitive, boolOp, boolParams),
                  `Boolean ${boolOp}`,
                )}
              />
            </div>
          </Section>

          {/* Add Hole */}
          <Section title="Add Hole" defaultOpen={false}>
            <div className="space-y-2">
              <NumberInput label="X" value={holeParams.x} onChange={(v) => setHoleParams({ ...holeParams, x: v })} />
              <NumberInput label="Y" value={holeParams.y} onChange={(v) => setHoleParams({ ...holeParams, y: v })} />
              <NumberInput label="Z" value={holeParams.z} onChange={(v) => setHoleParams({ ...holeParams, z: v })} />
              <NumberInput label="Dia" value={holeParams.diameter} onChange={(v) => setHoleParams({ ...holeParams, diameter: v })} min={0.1} step={0.5} />
              <NumberInput label="Depth" value={holeParams.depth} onChange={(v) => setHoleParams({ ...holeParams, depth: v })} min={0.1} />
              <AxisSelect value={holeParams.axis} onChange={(v) => setHoleParams({ ...holeParams, axis: v })} />
              <OpButton
                label="Drill Hole"
                loading={loading}
                onClick={() => runOp(
                  () => applyHole(sessionId!, holeParams),
                  'Hole',
                )}
              />
            </div>
          </Section>

          {/* Fillet */}
          <Section title="Fillet (Round Edges)" defaultOpen={false}>
            <div className="space-y-2">
              <NumberInput label="Radius" value={filletRadius} onChange={setFilletRadius} min={0.1} step={0.5} />
              <p className="text-[10px] text-[var(--text-muted)]">Applies fillet to all edges</p>
              <OpButton label="Apply Fillet" loading={loading} onClick={() => runOp(() => applyFillet(sessionId!, filletRadius), 'Fillet')} />
            </div>
          </Section>

          {/* Chamfer */}
          <Section title="Chamfer (Bevel Edges)" defaultOpen={false}>
            <div className="space-y-2">
              <NumberInput label="Dist" value={chamferDist} onChange={setChamferDist} min={0.1} step={0.5} />
              <p className="text-[10px] text-[var(--text-muted)]">Applies chamfer to all edges</p>
              <OpButton label="Apply Chamfer" loading={loading} onClick={() => runOp(() => applyChamfer(sessionId!, chamferDist), 'Chamfer')} />
            </div>
          </Section>

          {/* Shell */}
          <Section title="Shell (Hollow)" defaultOpen={false}>
            <div className="space-y-2">
              <NumberInput label="Wall" value={shellThickness} onChange={setShellThickness} min={0.1} step={0.5} />
              <p className="text-[10px] text-[var(--text-muted)]">Hollows the model with given wall thickness</p>
              <OpButton label="Apply Shell" loading={loading} onClick={() => runOp(() => applyShell(sessionId!, shellThickness), 'Shell')} />
            </div>
          </Section>

          {/* Mirror */}
          <Section title="Mirror" defaultOpen={false}>
            <div className="space-y-2">
              <div className="flex gap-1">
                {['yz', 'xz', 'xy'].map((p) => (
                  <button
                    key={p}
                    onClick={() => setMirrorPlane(p)}
                    className={`flex-1 py-1.5 text-[10px] font-semibold rounded-lg uppercase transition-all ${
                      mirrorPlane === p ? 'bg-[var(--accent-muted)] text-[var(--accent)]' : 'text-[var(--text-muted)] bg-white/[0.03]'
                    }`}
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-[var(--text-muted)]">Mirrors and fuses across the selected plane</p>
              <OpButton label="Mirror" loading={loading} onClick={() => runOp(() => applyMirror(sessionId!, mirrorPlane), 'Mirror')} />
            </div>
          </Section>

          {/* Scale */}
          <Section title="Scale" defaultOpen={false}>
            <div className="space-y-2">
              <NumberInput label="Factor" value={scaleFactor} onChange={setScaleFactor} min={0.01} step={0.1} />
              <OpButton label="Scale" loading={loading} onClick={() => runOp(() => applyScale(sessionId!, scaleFactor), 'Scale')} />
            </div>
          </Section>
        </>
      ) : (
        <Section title="Operations">
          <div className="p-3 rounded-xl bg-white/[0.03] border border-[var(--border-subtle)]">
            <p className="text-xs text-[var(--text-muted)] mb-2">
              STL files are mesh-only. CAD operations (boolean, fillet, chamfer, hole, shell)
              require a <strong className="text-[var(--text-secondary)]">STEP file</strong> which preserves
              exact geometry.
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              Upload a .step or .stp file to unlock editing tools.
            </p>
          </div>
        </Section>
      )}

      {/* Undo */}
      {isStep && historyLength > 0 && (
        <div className="px-4 py-3 border-b border-[var(--border-subtle)]">
          <button
            onClick={handleUndo}
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white/[0.05] text-xs font-medium text-[var(--text-secondary)] hover:bg-white/[0.08] disabled:opacity-50 transition-all border border-[var(--border-subtle)]"
          >
            <Undo2 className="w-3.5 h-3.5" />
            Undo ({historyLength})
          </button>
        </div>
      )}

      {/* Export */}
      <Section title="Export">
        <div className="space-y-2">
          <button
            onClick={handleDownloadSTL}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-white/[0.05] text-xs font-medium text-[var(--text-secondary)] hover:bg-white/[0.08] transition-all border border-[var(--border-subtle)]"
          >
            <Download className="w-3.5 h-3.5" />
            Download STL
          </button>
          {isStep && (
            <button
              onClick={handleDownloadSTEP}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-white/[0.05] text-xs font-medium text-[var(--text-secondary)] hover:bg-white/[0.08] transition-all border border-[var(--border-subtle)]"
            >
              <Download className="w-3.5 h-3.5" />
              Download STEP
            </button>
          )}
        </div>
      </Section>

      {/* CTA */}
      <div className="p-4">
        <div className="p-4 rounded-xl bg-gradient-to-br from-[#e8a23e]/10 to-transparent border border-[#e8a23e]/15">
          <div className="flex items-center gap-2 mb-2">
            <Sparkles className="w-4 h-4 text-[#e8a23e]" />
            <span className="text-xs font-semibold text-[#e8a23e]">ForgeCad Neo AI</span>
          </div>
          <p className="text-[11px] text-[var(--text-muted)] mb-3 leading-relaxed">
            Generate 3D models from text or sketches. AI-powered engineering design.
          </p>
          <button
            onClick={() => navigate('/signup')}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#e8a23e] text-xs font-semibold text-black hover:brightness-110 transition-all"
          >
            Try Free <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
}
