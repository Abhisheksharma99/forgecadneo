/**
 * FloatingEditPanel — CAD editing tools panel with NX-style features.
 *
 * Features:
 * - Detachable/draggable panel (dock to left or float anywhere)
 * - NX-style feature tree showing operation history
 * - Icon toolbar for quick tool access
 * - Full CAD operations: Boolean, Hole, Fillet, Chamfer, Shell, Mirror, Scale
 *
 * Desktop: floating icon at bottom-left, expanding glass panel.
 * Mobile: FAB at bottom-left, opening a bottom sheet via portal.
 */
import { useState, useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Wrench,
  X,
  ChevronDown,
  ChevronRight,
  Loader2,
  Undo2,
  RefreshCw,
  GripVertical,
  Pin,
  PinOff,
  MinusCircle,
  PlusCircle,
  CircleDot,
  Target,
  Spline,
  Hexagon,
  Box,
  FlipHorizontal,
  Maximize2,
  Scissors,
  History,
  Layers,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useIsMobile } from '../../hooks/useIsMobile';
import {
  uploadFile,
  convertToStep,
  applyBoolean,
  applyHole,
  applyFillet,
  applyChamfer,
  applyShell,
  applyMirror,
  applyScale,
  applyUndo,
  getStlUrl,
  type UploadResult,
  type OperationResult,
} from '../../api/viewerAPI';

interface FloatingEditPanelProps {
  stlBlob?: Blob | null;
  onModelUpdated?: (stlUrl: string) => void;
}

type ToolId = 'boolean' | 'hole' | 'fillet' | 'chamfer' | 'shell' | 'mirror' | 'scale' | null;

interface FeatureEntry {
  name: string;
  tool: string;
  icon: typeof Scissors;
}

// Icon/label map for feature tree
const TOOL_META: Record<string, { icon: typeof Scissors; label: string }> = {
  boolean_subtract: { icon: MinusCircle, label: 'Boolean Cut' },
  boolean_union: { icon: PlusCircle, label: 'Boolean Add' },
  boolean_intersect: { icon: CircleDot, label: 'Boolean Intersect' },
  hole: { icon: Target, label: 'Hole' },
  fillet: { icon: Spline, label: 'Fillet' },
  chamfer: { icon: Hexagon, label: 'Chamfer' },
  shell: { icon: Box, label: 'Shell' },
  mirror: { icon: FlipHorizontal, label: 'Mirror' },
  scale: { icon: Maximize2, label: 'Scale' },
};

function getFeatureMeta(opName: string): { icon: typeof Scissors; label: string } {
  for (const [key, meta] of Object.entries(TOOL_META)) {
    if (opName.startsWith(key)) return meta;
  }
  return { icon: Layers, label: opName };
}

// ── Tiny UI primitives ──────────────────────────────────────────

function NumberInput({ label, value, onChange, min, max, step = 1 }: {
  label: string; value: number; onChange: (v: number) => void;
  min?: number; max?: number; step?: number;
}) {
  return (
    <label className="flex items-center gap-2">
      <span className="text-[11px] text-[var(--text-muted)] w-14 shrink-0" style={{ fontFamily: 'var(--font-mono)' }}>{label}</span>
      <input
        type="number"
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
        min={min} max={max} step={step}
        className="flex-1 px-2 py-1.5 rounded-lg bg-white/[0.05] border border-white/[0.08] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#e8a23e]/40"
        style={{ fontFamily: 'var(--font-mono)' }}
      />
    </label>
  );
}

function AxisSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[11px] text-[var(--text-muted)] w-14 shrink-0" style={{ fontFamily: 'var(--font-mono)' }}>Axis</span>
      <div className="flex gap-1">
        {['x', 'y', 'z'].map((a) => (
          <button
            key={a}
            onClick={() => onChange(a)}
            className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition-all ${
              value === a ? 'bg-[var(--accent-muted)] text-[var(--accent)]' : 'text-[var(--text-muted)] bg-white/[0.03]'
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
      className="w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg bg-[#e8a23e]/10 text-[#e8a23e] text-xs font-semibold hover:bg-[#e8a23e]/20 disabled:opacity-50 disabled:cursor-not-allowed transition-all border border-[#e8a23e]/20"
    >
      {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
      {label}
    </button>
  );
}

// ── Toolbar icon button ─────────────────────────────────────────

function ToolButton({ icon: Icon, label, active, onClick, disabled }: {
  icon: typeof Scissors; label: string; active: boolean; onClick: () => void; disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      className={`group relative flex flex-col items-center gap-0.5 p-1.5 rounded-lg transition-all ${
        active
          ? 'bg-[#e8a23e]/15 text-[#e8a23e] ring-1 ring-[#e8a23e]/30'
          : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.05]'
      } ${disabled ? 'opacity-30 cursor-not-allowed' : ''}`}
    >
      <Icon className="w-4 h-4" />
      <span className="text-[8px] font-medium leading-none" style={{ fontFamily: 'var(--font-mono)' }}>{label}</span>
    </button>
  );
}

// ── Feature Tree ────────────────────────────────────────────────

function FeatureTree({ features, onUndo, loading }: {
  features: FeatureEntry[];
  onUndo: () => void;
  loading: boolean;
}) {
  const [expanded, setExpanded] = useState(true);

  if (features.length === 0) return null;

  return (
    <div className="border-b border-white/[0.06]">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center gap-2 px-3 py-2 text-[10px] font-semibold uppercase tracking-widest text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors"
        style={{ fontFamily: 'var(--font-mono)' }}
      >
        {expanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        <History className="w-3 h-3" />
        Feature Tree ({features.length})
      </button>
      {expanded && (
        <div className="px-2 pb-2 space-y-0.5">
          {features.map((f, i) => {
            const Icon = f.icon;
            return (
              <div
                key={i}
                className="flex items-center gap-2 px-2 py-1 rounded-md text-[11px] bg-white/[0.02] hover:bg-white/[0.05] transition-colors group"
              >
                <span className="text-[var(--text-muted)] text-[9px] w-4 text-right" style={{ fontFamily: 'var(--font-mono)' }}>
                  {i + 1}
                </span>
                <Icon className="w-3 h-3 text-[var(--accent)] shrink-0" />
                <span className="text-[var(--text-secondary)] truncate flex-1">{f.name}</span>
              </div>
            );
          })}
          <button
            onClick={onUndo}
            disabled={loading}
            className="w-full flex items-center justify-center gap-1.5 mt-1 px-2 py-1 rounded-md bg-white/[0.03] text-[10px] text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.06] disabled:opacity-40 transition-all"
          >
            <Undo2 className="w-3 h-3" />
            Undo Last
          </button>
        </div>
      )}
    </div>
  );
}

// ── Main component ──────────────────────────────────────────────

export function FloatingEditPanel({ stlBlob, onModelUpdated }: FloatingEditPanelProps) {
  const isMobile = useIsMobile();
  const [isOpen, setIsOpen] = useState(false);
  const [session, setSession] = useState<UploadResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [historyLength, setHistoryLength] = useState(0);
  const [sessionCreating, setSessionCreating] = useState(false);
  const [converting, setConverting] = useState(false);
  const prevBlobRef = useRef<Blob | null>(null);
  const wasStepRef = useRef(false);
  const autoRebuildingRef = useRef(false);

  // Feature tree
  const [features, setFeatures] = useState<FeatureEntry[]>([]);

  // Active tool
  const [activeTool, setActiveTool] = useState<ToolId>(null);

  // Detach/drag
  const [isDocked, setIsDocked] = useState(true);
  const [dragPos, setDragPos] = useState({ x: 80, y: 80 });
  const draggingRef = useRef(false);
  const dragOffsetRef = useRef({ x: 0, y: 0 });
  const panelRef = useRef<HTMLDivElement>(null);

  // Operation params
  const [boolPrimitive, setBoolPrimitive] = useState('cylinder');
  const [boolOp, setBoolOp] = useState('subtract');
  const [boolParams, setBoolParams] = useState({ x: 0, y: 0, z: 0, radius: 5, height: 20, width: 10, depth: 10, axis: 'z' });
  const [holeParams, setHoleParams] = useState({ x: 0, y: 0, z: 0, diameter: 5, depth: 50, axis: 'z' });
  const [filletRadius, setFilletRadius] = useState(1);
  const [chamferDist, setChamferDist] = useState(1);
  const [shellThickness, setShellThickness] = useState(2);
  const [mirrorPlane, setMirrorPlane] = useState('yz');
  const [scaleFactor, setScaleFactor] = useState(2);

  // Track STEP status for auto-rebuild
  useEffect(() => {
    if (session?.is_step) wasStepRef.current = true;
  }, [session?.is_step]);

  // When stlBlob changes, reset session and auto-rebuild if it was STEP
  useEffect(() => {
    if (stlBlob && stlBlob !== prevBlobRef.current) {
      const hadStep = wasStepRef.current;
      const panelOpen = isOpen;
      setSession(null);
      setHistoryLength(0);
      setFeatures([]);
      prevBlobRef.current = stlBlob;

      if (hadStep && panelOpen && !autoRebuildingRef.current) {
        autoRebuildingRef.current = true;
        (async () => {
          try {
            setSessionCreating(true);
            const file = new File([stlBlob], 'model.stl', { type: 'model/stl' });
            const uploadResult = await uploadFile(file);
            setSession(uploadResult);
            setSessionCreating(false);

            setConverting(true);
            const stepResult = await convertToStep(uploadResult.session_id);
            if (stepResult.success) {
              setSession((prev) => prev ? {
                ...prev,
                is_step: true,
                step_available: true,
                bounding_box: stepResult.bounding_box ?? prev.bounding_box,
                faces: stepResult.faces ?? prev.faces,
                edges: stepResult.edges ?? prev.edges,
              } : null);
              wasStepRef.current = true;
              if (onModelUpdated) {
                onModelUpdated(getStlUrl(uploadResult.session_id) + '?t=' + Date.now());
              }
            }
          } catch (e: any) {
            console.warn('[FloatingEditPanel] Auto-rebuild failed:', e.message);
            wasStepRef.current = false;
          } finally {
            setSessionCreating(false);
            setConverting(false);
            autoRebuildingRef.current = false;
          }
        })();
      }
    }
  }, [stlBlob, isOpen, onModelUpdated]);

  // Drag handlers
  useEffect(() => {
    if (isDocked) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!draggingRef.current) return;
      setDragPos({
        x: e.clientX - dragOffsetRef.current.x,
        y: e.clientY - dragOffsetRef.current.y,
      });
    };

    const handleMouseUp = () => {
      draggingRef.current = false;
      document.body.style.userSelect = '';
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDocked]);

  const startDrag = (e: React.MouseEvent) => {
    if (isDocked) return;
    draggingRef.current = true;
    dragOffsetRef.current = {
      x: e.clientX - dragPos.x,
      y: e.clientY - dragPos.y,
    };
    document.body.style.userSelect = 'none';
  };

  const isStep = session?.is_step ?? false;
  const sessionId = session?.session_id;

  const ensureSession = useCallback(async () => {
    if (session || !stlBlob || sessionCreating) return session;
    setSessionCreating(true);
    try {
      const file = new File([stlBlob], 'model.stl', { type: 'model/stl' });
      const result = await uploadFile(file);
      setSession(result);
      return result;
    } catch (e: any) {
      toast.error('Failed to create editing session: ' + (e.message || 'Unknown error'));
      return null;
    } finally {
      setSessionCreating(false);
    }
  }, [session, stlBlob, sessionCreating]);

  const handleOpen = useCallback(async () => {
    setIsOpen(true);
    if (!session && stlBlob) {
      await ensureSession();
    }
  }, [session, stlBlob, ensureSession]);

  const runOp = useCallback(async (fn: (sid: string) => Promise<OperationResult>, name: string, toolType: string) => {
    let sid = sessionId;
    if (!sid) {
      const s = await ensureSession();
      if (!s) return;
      sid = s.session_id;
    }
    setLoading(true);
    try {
      const result = await fn(sid);
      setSession((prev) => prev ? {
        ...prev,
        bounding_box: result.bounding_box ?? prev.bounding_box,
        faces: result.faces ?? prev.faces,
        edges: result.edges ?? prev.edges,
      } : null);
      setHistoryLength(result.history_length);
      // Add to feature tree
      const meta = getFeatureMeta(toolType);
      setFeatures((prev) => [...prev, { name, tool: toolType, icon: meta.icon }]);
      // Notify parent
      if (result.stl_url && onModelUpdated) {
        const fullUrl = result.stl_url.startsWith('http') ? result.stl_url : getStlUrl(sid);
        onModelUpdated(fullUrl + '?t=' + Date.now());
      }
      toast.success(`${name} applied`);
    } catch (e: any) {
      toast.error(e.message || `${name} failed`);
    } finally {
      setLoading(false);
    }
  }, [sessionId, ensureSession, onModelUpdated]);

  const handleUndo = () => {
    if (!sessionId) return;
    setLoading(true);
    applyUndo(sessionId).then((result) => {
      setHistoryLength(result.history_length);
      setFeatures((prev) => prev.slice(0, -1));
      if (result.stl_url && onModelUpdated) {
        const fullUrl = result.stl_url.startsWith('http') ? result.stl_url : getStlUrl(sessionId);
        onModelUpdated(fullUrl + '?t=' + Date.now());
      }
      toast.success('Undo applied');
    }).catch((e: any) => {
      toast.error(e.message || 'Undo failed');
    }).finally(() => {
      setLoading(false);
    });
  };

  const handleConvertToStep = useCallback(async () => {
    let sid = sessionId;
    if (!sid) {
      const s = await ensureSession();
      if (!s) return;
      sid = s.session_id;
    }
    setConverting(true);
    try {
      const result = await convertToStep(sid);
      if (result.success) {
        setSession((prev) => prev ? {
          ...prev,
          is_step: true,
          step_available: true,
          bounding_box: result.bounding_box ?? prev.bounding_box,
          faces: result.faces ?? prev.faces,
          edges: result.edges ?? prev.edges,
        } : null);
        setHistoryLength(0);
        setFeatures([]);
        if (onModelUpdated) {
          onModelUpdated(getStlUrl(sid) + '?t=' + Date.now());
        }
        toast.success(result.already_step ? 'Already a STEP model' : 'Converted to STEP -- full editing enabled');
      }
    } catch (e: any) {
      toast.error('STEP conversion failed: ' + (e.message || 'Unknown error'));
    } finally {
      setConverting(false);
    }
  }, [sessionId, ensureSession, onModelUpdated]);

  const toggleTool = (tool: ToolId) => {
    setActiveTool((prev) => prev === tool ? null : tool);
  };

  // ── CAD Toolbar ─────────────────────────────────────────────────

  const toolbar = (
    <div className="px-2 py-2 border-b border-white/[0.06]">
      {/* Transform tools — always available */}
      <div className="flex items-center gap-0.5 mb-1">
        <span className="text-[8px] text-[var(--text-muted)] uppercase tracking-wider w-12 shrink-0 pl-1" style={{ fontFamily: 'var(--font-mono)' }}>
          Xform
        </span>
        <ToolButton icon={FlipHorizontal} label="Mirror" active={activeTool === 'mirror'} onClick={() => toggleTool('mirror')} />
        <ToolButton icon={Maximize2} label="Scale" active={activeTool === 'scale'} onClick={() => toggleTool('scale')} />
      </div>
      {/* Feature tools — STEP only */}
      <div className="flex items-center gap-0.5">
        <span className="text-[8px] text-[var(--text-muted)] uppercase tracking-wider w-12 shrink-0 pl-1" style={{ fontFamily: 'var(--font-mono)' }}>
          CAD
        </span>
        <ToolButton icon={Scissors} label="Bool" active={activeTool === 'boolean'} onClick={() => toggleTool('boolean')} disabled={!isStep} />
        <ToolButton icon={Target} label="Hole" active={activeTool === 'hole'} onClick={() => toggleTool('hole')} disabled={!isStep} />
        <ToolButton icon={Spline} label="Fillet" active={activeTool === 'fillet'} onClick={() => toggleTool('fillet')} disabled={!isStep} />
        <ToolButton icon={Hexagon} label="Chamfr" active={activeTool === 'chamfer'} onClick={() => toggleTool('chamfer')} disabled={!isStep} />
        <ToolButton icon={Box} label="Shell" active={activeTool === 'shell'} onClick={() => toggleTool('shell')} disabled={!isStep} />
      </div>
    </div>
  );

  // ── Active tool parameters ──────────────────────────────────────

  const toolParams = activeTool && (
    <div className="px-3 py-2.5 border-b border-white/[0.06] space-y-2">
      {activeTool === 'boolean' && (
        <>
          <div className="flex gap-1">
            {['subtract', 'union', 'intersect'].map((op) => (
              <button key={op} onClick={() => setBoolOp(op)}
                className={`flex-1 py-1 text-[10px] font-semibold rounded-lg transition-all ${
                  boolOp === op ? 'bg-[var(--accent-muted)] text-[var(--accent)]' : 'text-[var(--text-muted)] bg-white/[0.03]'
                }`}
              >
                {op === 'subtract' ? 'Cut' : op === 'union' ? 'Add' : 'Intersect'}
              </button>
            ))}
          </div>
          <div className="flex gap-1">
            {['box', 'cylinder', 'sphere', 'cone'].map((p) => (
              <button key={p} onClick={() => setBoolPrimitive(p)}
                className={`flex-1 py-1 text-[10px] font-semibold rounded-lg capitalize transition-all ${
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
          {boolPrimitive === 'box' && (
            <>
              <NumberInput label="Width" value={boolParams.width} onChange={(v) => setBoolParams({ ...boolParams, width: v })} min={0.1} />
              <NumberInput label="Depth" value={boolParams.depth} onChange={(v) => setBoolParams({ ...boolParams, depth: v })} min={0.1} />
            </>
          )}
          {boolPrimitive !== 'sphere' && (
            <NumberInput label="Height" value={boolParams.height} onChange={(v) => setBoolParams({ ...boolParams, height: v })} min={0.1} />
          )}
          {boolPrimitive !== 'sphere' && boolPrimitive !== 'box' && (
            <AxisSelect value={boolParams.axis} onChange={(v) => setBoolParams({ ...boolParams, axis: v })} />
          )}
          <OpButton
            label={`Apply ${boolOp === 'subtract' ? 'Cut' : boolOp === 'union' ? 'Add' : 'Intersect'}`}
            loading={loading}
            onClick={() => runOp(
              (sid) => applyBoolean(sid, boolPrimitive, boolOp, boolParams),
              `Boolean ${boolOp} (${boolPrimitive})`,
              `boolean_${boolOp}`,
            )}
          />
        </>
      )}

      {activeTool === 'hole' && (
        <>
          <NumberInput label="X" value={holeParams.x} onChange={(v) => setHoleParams({ ...holeParams, x: v })} />
          <NumberInput label="Y" value={holeParams.y} onChange={(v) => setHoleParams({ ...holeParams, y: v })} />
          <NumberInput label="Z" value={holeParams.z} onChange={(v) => setHoleParams({ ...holeParams, z: v })} />
          <NumberInput label="Dia" value={holeParams.diameter} onChange={(v) => setHoleParams({ ...holeParams, diameter: v })} min={0.1} step={0.5} />
          <NumberInput label="Depth" value={holeParams.depth} onChange={(v) => setHoleParams({ ...holeParams, depth: v })} min={0.1} />
          <AxisSelect value={holeParams.axis} onChange={(v) => setHoleParams({ ...holeParams, axis: v })} />
          <OpButton label="Drill Hole" loading={loading}
            onClick={() => runOp((sid) => applyHole(sid, holeParams), `Hole D${holeParams.diameter}`, 'hole')}
          />
        </>
      )}

      {activeTool === 'fillet' && (
        <>
          <NumberInput label="Radius" value={filletRadius} onChange={setFilletRadius} min={0.1} step={0.5} />
          <p className="text-[10px] text-[var(--text-muted)]">Rounds all edges with given radius</p>
          <OpButton label="Apply Fillet" loading={loading}
            onClick={() => runOp((sid) => applyFillet(sid, filletRadius), `Fillet R${filletRadius}`, 'fillet')}
          />
        </>
      )}

      {activeTool === 'chamfer' && (
        <>
          <NumberInput label="Dist" value={chamferDist} onChange={setChamferDist} min={0.1} step={0.5} />
          <p className="text-[10px] text-[var(--text-muted)]">Bevels all edges with given distance</p>
          <OpButton label="Apply Chamfer" loading={loading}
            onClick={() => runOp((sid) => applyChamfer(sid, chamferDist), `Chamfer D${chamferDist}`, 'chamfer')}
          />
        </>
      )}

      {activeTool === 'shell' && (
        <>
          <NumberInput label="Wall" value={shellThickness} onChange={setShellThickness} min={0.1} step={0.5} />
          <p className="text-[10px] text-[var(--text-muted)]">Hollows out with given wall thickness</p>
          <OpButton label="Apply Shell" loading={loading}
            onClick={() => runOp((sid) => applyShell(sid, shellThickness), `Shell T${shellThickness}`, 'shell')}
          />
        </>
      )}

      {activeTool === 'mirror' && (
        <>
          <div className="flex gap-1">
            {['yz', 'xz', 'xy'].map((p) => (
              <button key={p} onClick={() => setMirrorPlane(p)}
                className={`flex-1 py-1 text-[10px] font-semibold rounded-lg uppercase transition-all ${
                  mirrorPlane === p ? 'bg-[var(--accent-muted)] text-[var(--accent)]' : 'text-[var(--text-muted)] bg-white/[0.03]'
                }`}
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                {p}
              </button>
            ))}
          </div>
          <OpButton label="Mirror" loading={loading}
            onClick={() => runOp((sid) => applyMirror(sid, mirrorPlane), `Mirror ${mirrorPlane.toUpperCase()}`, `mirror_${mirrorPlane}`)}
          />
        </>
      )}

      {activeTool === 'scale' && (
        <>
          <NumberInput label="Factor" value={scaleFactor} onChange={setScaleFactor} min={0.01} step={0.1} />
          <OpButton label="Scale" loading={loading}
            onClick={() => runOp((sid) => applyScale(sid, scaleFactor), `Scale ${scaleFactor}x`, `scale`)}
          />
        </>
      )}
    </div>
  );

  // ── Panel content ───────────────────────────────────────────────

  const panelContent = (
    <div className="space-y-0">
      {/* Status bar */}
      {(sessionCreating || converting) && (
        <div className="px-3 py-2 flex items-center gap-2 text-xs text-[var(--text-muted)] border-b border-white/[0.06]">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          {converting ? 'Converting to STEP...' : 'Creating editing session...'}
        </div>
      )}

      {/* Convert to STEP banner */}
      {session && !isStep && (
        <div className="px-3 py-2 border-b border-white/[0.06]">
          <div className="p-2 rounded-lg bg-blue-500/5 border border-blue-500/10 space-y-1.5">
            <p className="text-[10px] text-blue-300/80 leading-relaxed">
              STL mesh loaded. Convert to STEP for full CAD editing.
            </p>
            <button
              onClick={handleConvertToStep}
              disabled={converting}
              className="w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-400 text-[11px] font-semibold hover:bg-emerald-500/25 disabled:opacity-50 disabled:cursor-not-allowed transition-all border border-emerald-500/20"
            >
              {converting ? (
                <><Loader2 className="w-3 h-3 animate-spin" /> Converting...</>
              ) : (
                <><RefreshCw className="w-3 h-3" /> Convert to STEP</>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Toolbar */}
      {toolbar}

      {/* Active tool parameters */}
      {toolParams}

      {/* Feature Tree */}
      <FeatureTree features={features} onUndo={handleUndo} loading={loading} />
    </div>
  );

  // ── Mobile bottom-sheet (portaled) ────────────────────────────

  if (isMobile) {
    return createPortal(
      <>
        {!isOpen && (
          <button
            onClick={handleOpen}
            className="md:hidden flex w-12 h-12 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-xl items-center justify-center active:scale-90 transition-transform"
            style={{ position: 'fixed', bottom: 20, left: 16, zIndex: 99998 }}
            title="Edit Tools"
          >
            <Wrench className="w-5 h-5 text-[var(--accent)]" />
          </button>
        )}

        {isOpen && (
          <div
            className="md:hidden flex flex-col rounded-t-2xl border border-[var(--border-subtle)] bg-[var(--bg-root)] shadow-2xl overflow-hidden"
            style={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 99998, height: '60vh', maxHeight: 'calc(100vh - 80px)' }}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex-shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#e8a23e]/10 flex items-center justify-center">
                  <Wrench className="w-4 h-4 text-[#e8a23e]" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
                    CAD Tools
                  </p>
                  <p className="text-[10px] text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                    {session ? (isStep ? 'STEP -- Full editing' : 'STL -- Mirror & Scale') : 'Initializing...'}
                  </p>
                </div>
              </div>
              <button onClick={() => setIsOpen(false)} className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.05] rounded-lg transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {panelContent}
            </div>
          </div>
        )}
      </>,
      document.body
    );
  }

  // ── Desktop panel ─────────────────────────────────────────────

  const panelStyle: React.CSSProperties = isDocked
    ? { position: 'absolute', top: 0, left: 0, bottom: 0, zIndex: 20 }
    : { position: 'fixed', left: dragPos.x, top: dragPos.y, zIndex: 99999 };

  return (
    <>
      {/* Floating trigger button */}
      {!isOpen && (
        <button
          onClick={handleOpen}
          className="absolute bottom-4 left-4 z-20 flex items-center gap-2 px-3 py-2 rounded-xl glass border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--accent)] hover:border-[var(--accent)]/30 transition-all group"
          title="CAD Tools"
        >
          <Wrench className="w-4 h-4" />
          <span className="text-xs font-medium" style={{ fontFamily: 'var(--font-heading)' }}>Edit</span>
        </button>
      )}

      {/* Panel */}
      {isOpen && (
        <div
          ref={panelRef}
          className={`flex flex-col overflow-hidden animate-in slide-in-from-left duration-200 ${
            isDocked
              ? 'w-[280px] glass-strong border-r border-[var(--border-subtle)]'
              : 'w-[300px] max-h-[80vh] rounded-xl glass-strong border border-[var(--border-subtle)] shadow-2xl'
          }`}
          style={panelStyle}
        >
          {/* Header — draggable when detached */}
          <div
            className={`flex items-center justify-between px-2.5 py-2 border-b border-white/[0.06] flex-shrink-0 ${
              !isDocked ? 'cursor-grab active:cursor-grabbing' : ''
            }`}
            onMouseDown={startDrag}
          >
            <div className="flex items-center gap-2">
              {!isDocked && <GripVertical className="w-3.5 h-3.5 text-[var(--text-muted)]" />}
              <div className="w-6 h-6 rounded-md bg-[#e8a23e]/10 flex items-center justify-center">
                <Wrench className="w-3 h-3 text-[#e8a23e]" />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
                  CAD Tools
                </p>
                <p className="text-[8px] text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>
                  {session ? (isStep ? 'STEP' : 'STL') : 'init'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-0.5">
              <button
                onClick={() => setIsDocked(!isDocked)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.05] rounded-md transition-colors"
                title={isDocked ? 'Detach panel' : 'Dock panel'}
              >
                {isDocked ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
              </button>
              <button
                onClick={() => setIsOpen(false)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.05] rounded-md transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Scrollable content */}
          <div className="flex-1 overflow-y-auto">
            {panelContent}
          </div>
        </div>
      )}
    </>
  );
}
