/**
 * DrawingViewer — pan/zoom 2D engineering drawing sheet viewer.
 *
 * Contract (two parallel agents build against this exact interface):
 *   export interface DrawingViewerProps { ... }
 *   export function DrawingViewer(props: DrawingViewerProps): JSX.Element
 *
 * Interaction:
 *   - Wheel → cursor-anchored zoom
 *   - Drag (pointer) → pan
 *   - Pinch (2-pointer) → zoom toward midpoint
 *   - Double-click → fit to view
 *
 * Layers toggled via CSS display on SVG groups #hidden / #dimensions.
 * Print opens a popup with @page set to A4/A3 landscape.
 */

import { useRef, useEffect, useState, useCallback } from 'react';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  Download,
  FileDown,
  Printer,
  Eye,
  EyeOff,
  Ruler,
  ChevronLeft,
  Loader2,
  X,
} from 'lucide-react';
import type { DrawingData } from '../../api/drawingsAPI';
import { useDrawingStore } from './useDrawingStore';

// ─── Public contract ──────────────────────────────────────────────────────────

export interface DrawingViewerProps {
  drawing: DrawingData;
  /** Caller re-posts the source file with format=dxf. */
  onDownloadDxf?: () => void | Promise<void>;
  /** When provided, a back button is rendered in the toolbar. */
  onClose?: () => void;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ZOOM_MIN = 0.05;
const ZOOM_MAX = 20;
const ZOOM_STEP = 1.25;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function clampZoom(z: number): number {
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
}

/** Strip <script> elements from SVG string before injection. */
function sanitizeSvg(svg: string): string {
  return svg.replace(/<script[\s\S]*?<\/script>/gi, '');
}

/** Derive A4/A3 print page size from the sheet label. */
function printPageSize(sheet: string): string {
  return sheet.toUpperCase().includes('A3') ? 'A3 landscape' : 'A4 landscape';
}

// ─── Component ────────────────────────────────────────────────────────────────

export function DrawingViewer({ drawing, onDownloadDxf, onClose }: DrawingViewerProps): JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgWrapRef = useRef<HTMLDivElement>(null);

  // Store selectors
  const zoom = useDrawingStore((s) => s.zoom);
  const pan = useDrawingStore((s) => s.pan);
  const hiddenVisible = useDrawingStore((s) => s.hiddenVisible);
  const dimensionsVisible = useDrawingStore((s) => s.dimensionsVisible);
  const setZoom = useDrawingStore((s) => s.setZoom);
  const setPan = useDrawingStore((s) => s.setPan);
  const setLayerVisible = useDrawingStore((s) => s.setLayerVisible);
  const reset = useDrawingStore((s) => s.reset);

  // Refs so event handlers always read current values without stale closures
  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);
  zoomRef.current = zoom;
  panRef.current = pan;

  const [dxfPending, setDxfPending] = useState(false);
  const [warningDismissed, setWarningDismissed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Pointer tracking for drag + pinch
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());

  // ── Fit to viewport ────────────────────────────────────────────────────────

  const fitToView = useCallback(() => {
    const container = containerRef.current;
    const wrap = svgWrapRef.current;
    if (!container || !wrap) return;

    const svgEl = wrap.querySelector('svg');
    if (!svgEl) return;

    const { width: cw, height: ch } = container.getBoundingClientRect();

    let sw = 0;
    let sh = 0;
    const vb = svgEl.getAttribute('viewBox');
    if (vb) {
      const parts = vb.trim().split(/[\s,]+/);
      sw = parseFloat(parts[2]) || 0;
      sh = parseFloat(parts[3]) || 0;
    }
    if (!sw || !sh) {
      sw = parseFloat(svgEl.getAttribute('width') ?? '0') || 800;
      sh = parseFloat(svgEl.getAttribute('height') ?? '0') || 600;
    }

    const margin = 48;
    const fitZ = clampZoom(Math.min((cw - margin * 2) / sw, (ch - margin * 2) / sh));
    setZoom(fitZ);
    setPan({ x: (cw - sw * fitZ) / 2, y: (ch - sh * fitZ) / 2 });
  }, [setZoom, setPan]);

  // ── Reset + fit on drawing change ──────────────────────────────────────────

  useEffect(() => {
    reset();
    setWarningDismissed(false);
    const raf = requestAnimationFrame(fitToView);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawing.svg]);

  // ── Layer visibility: re-apply after any render ────────────────────────────

  const applyLayers = useCallback(() => {
    const wrap = svgWrapRef.current;
    if (!wrap) return;
    const hidden = wrap.querySelector<SVGElement>('#hidden');
    const dims = wrap.querySelector<SVGElement>('#dimensions');
    if (hidden) hidden.style.display = hiddenVisible ? '' : 'none';
    if (dims) dims.style.display = dimensionsVisible ? '' : 'none';
  }, [hiddenVisible, dimensionsVisible]);

  useEffect(() => {
    applyLayers();
  }, [drawing, applyLayers]);

  // ── Wheel zoom (cursor-anchored, non-passive) ──────────────────────────────

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handler = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;

      const currentZoom = zoomRef.current;
      const currentPan = panRef.current;

      const factor = e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
      const newZoom = clampZoom(currentZoom * factor);
      const scale = newZoom / currentZoom;

      setZoom(newZoom);
      setPan({
        x: cx - (cx - currentPan.x) * scale,
        y: cy - (cy - currentPan.y) * scale,
      });
    };

    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, [setZoom, setPan]);

  // ── Pointer: drag pan + pinch zoom ────────────────────────────────────────

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const prev = pointersRef.current.get(e.pointerId);
    if (!prev) return;

    const current = { x: e.clientX, y: e.clientY };
    const ptrs = Array.from(pointersRef.current.entries());

    if (ptrs.length === 1) {
      // Drag pan
      setPan({
        x: panRef.current.x + current.x - prev.x,
        y: panRef.current.y + current.y - prev.y,
      });
    } else if (ptrs.length === 2) {
      // Pinch zoom toward midpoint
      const otherId = ptrs.find(([id]) => id !== e.pointerId)?.[0];
      if (otherId === undefined) return;
      const other = pointersRef.current.get(otherId)!;

      const prevDist = Math.hypot(prev.x - other.x, prev.y - other.y);
      const currDist = Math.hypot(current.x - other.x, current.y - other.y);

      if (prevDist > 0) {
        const rect = containerRef.current!.getBoundingClientRect();
        const cx = (current.x + other.x) / 2 - rect.left;
        const cy = (current.y + other.y) / 2 - rect.top;

        const currentZoom = zoomRef.current;
        const currentPan = panRef.current;
        const newZoom = clampZoom(currentZoom * (currDist / prevDist));
        const scale = newZoom / currentZoom;

        setZoom(newZoom);
        setPan({
          x: cx - (cx - currentPan.x) * scale,
          y: cy - (cy - currentPan.y) * scale,
        });
      }
    }

    pointersRef.current.set(e.pointerId, current);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 0) setIsDragging(false);
  };

  // ── Zoom buttons (centered) ────────────────────────────────────────────────

  const zoomByFactor = useCallback(
    (factor: number) => {
      const container = containerRef.current;
      if (!container) return;
      const { width, height } = container.getBoundingClientRect();
      const cx = width / 2;
      const cy = height / 2;
      const currentZoom = zoomRef.current;
      const currentPan = panRef.current;
      const newZoom = clampZoom(currentZoom * factor);
      const scale = newZoom / currentZoom;
      setZoom(newZoom);
      setPan({
        x: cx - (cx - currentPan.x) * scale,
        y: cy - (cy - currentPan.y) * scale,
      });
    },
    [setZoom, setPan],
  );

  // ── SVG download ───────────────────────────────────────────────────────────

  const handleDownloadSvg = () => {
    const blob = new Blob([drawing.svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `drawing_${drawing.sheet}_${drawing.scale_label.replace(/[^a-zA-Z0-9]/g, '-')}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // ── DXF download ───────────────────────────────────────────────────────────

  const handleDownloadDxf = async () => {
    if (!onDownloadDxf || dxfPending) return;
    setDxfPending(true);
    try {
      await onDownloadDxf();
    } finally {
      setDxfPending(false);
    }
  };

  // ── Print ──────────────────────────────────────────────────────────────────

  const handlePrint = () => {
    const pageSize = printPageSize(drawing.sheet);
    const win = window.open('', '_blank', 'width=900,height=650');
    if (!win) return;
    win.document.write(
      `<!DOCTYPE html><html><head><meta charset="utf-8"><style>` +
        `@page{size:${pageSize};margin:0}` +
        `*{margin:0;padding:0;box-sizing:border-box}` +
        `body,html{width:100%;height:100%}` +
        `svg{width:100%;height:100%;display:block}` +
        `</style></head><body>${sanitizeSvg(drawing.svg)}</body></html>`,
    );
    win.document.close();
    win.focus();
    win.print();
    win.close();
  };

  // ── Styles ─────────────────────────────────────────────────────────────────

  const btnBase = 'p-1.5 rounded-md transition-all duration-150 flex items-center gap-1';
  const btnActive = 'bg-[var(--accent-muted)] text-[var(--accent)]';
  const btnInactive =
    'text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/[0.05]';

  const sanitizedSvg = sanitizeSvg(drawing.svg);

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-full bg-[var(--bg-surface)]">
      {/* ── Toolbar ── */}
      <div className="flex items-center gap-0.5 px-2 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] flex-wrap">
        {onClose && (
          <>
            <button
              onClick={onClose}
              className={`${btnBase} ${btnInactive}`}
              title="Back"
            >
              <ChevronLeft className="w-4 h-4" />
              <span className="text-xs">Back</span>
            </button>
            <div className="w-px h-5 bg-[var(--border-subtle)] mx-1" />
          </>
        )}

        {/* Zoom controls */}
        <button
          onClick={() => zoomByFactor(ZOOM_STEP)}
          className={`${btnBase} ${btnInactive}`}
          title="Zoom in"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          onClick={() => zoomByFactor(1 / ZOOM_STEP)}
          className={`${btnBase} ${btnInactive}`}
          title="Zoom out"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          onClick={fitToView}
          className={`${btnBase} ${btnInactive}`}
          title="Fit to view (double-click canvas)"
        >
          <Maximize2 className="w-4 h-4" />
        </button>

        <div className="w-px h-5 bg-[var(--border-subtle)] mx-1" />

        {/* Layer toggles */}
        <button
          onClick={() => setLayerVisible('hidden', !hiddenVisible)}
          className={`${btnBase} text-xs ${hiddenVisible ? btnActive : btnInactive}`}
          title="Toggle hidden lines"
          aria-pressed={hiddenVisible}
        >
          {hiddenVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          <span>Hidden</span>
        </button>
        <button
          onClick={() => setLayerVisible('dimensions', !dimensionsVisible)}
          className={`${btnBase} text-xs ${dimensionsVisible ? btnActive : btnInactive}`}
          title="Toggle dimensions"
          aria-pressed={dimensionsVisible}
        >
          <Ruler className="w-3.5 h-3.5" />
          <span>Dims</span>
        </button>

        <div className="flex-1" />

        {/* Downloads */}
        <button
          onClick={handleDownloadSvg}
          className={`${btnBase} text-xs ${btnInactive}`}
          title="Download SVG"
        >
          <Download className="w-3.5 h-3.5" />
          <span>SVG</span>
        </button>

        {onDownloadDxf && (
          <button
            onClick={handleDownloadDxf}
            disabled={dxfPending}
            className={`${btnBase} text-xs ${btnInactive} disabled:opacity-40`}
            title="Download DXF"
          >
            {dxfPending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileDown className="w-3.5 h-3.5" />
            )}
            <span>DXF</span>
          </button>
        )}

        <button
          onClick={handlePrint}
          className={`${btnBase} text-xs ${btnInactive}`}
          title="Print / export PDF"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>Print</span>
        </button>
      </div>

      {/* ── Warning banner ── */}
      {drawing.warnings.length > 0 && !warningDismissed && (
        <div className="flex items-start gap-2 px-3 py-2 bg-[var(--warning)]/10 border-b border-[var(--warning)]/20 text-[var(--warning)]">
          <span className="flex-1 text-xs leading-relaxed">
            {drawing.warnings.join(' · ')}
          </span>
          <button
            onClick={() => setWarningDismissed(true)}
            className="shrink-0 hover:opacity-70 transition-opacity mt-0.5"
            title="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ── Pan / zoom canvas ── */}
      <div
        ref={containerRef}
        className="flex-1 overflow-hidden relative select-none"
        style={{
          cursor: isDragging ? 'grabbing' : 'grab',
          touchAction: 'none',
          background: 'var(--bg-root)',
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={fitToView}
      >
        {/* Transform layer */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
            willChange: 'transform',
          }}
        >
          {/* White paper surface — SVG uses black strokes on white assumed background */}
          <div
            className="rounded shadow-[0_8px_32px_rgba(0,0,0,0.6)]"
            style={{ background: '#ffffff', display: 'inline-block', overflow: 'hidden' }}
          >
            <div
              ref={svgWrapRef}
              // SVG originates from our own backend; <script> stripped above
              // eslint-disable-next-line react/no-danger
              dangerouslySetInnerHTML={{ __html: sanitizedSvg }}
            />
          </div>
        </div>
      </div>

      {/* ── Metadata strip ── */}
      <div
        className="flex items-center gap-4 px-3 py-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs overflow-x-auto"
        style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}
      >
        <span>
          Scale:{' '}
          <span style={{ color: 'var(--text-secondary)' }}>{drawing.scale_label}</span>
        </span>
        <span>
          Sheet:{' '}
          <span style={{ color: 'var(--text-secondary)' }}>{drawing.sheet}</span>
        </span>
        <span>
          Views:{' '}
          <span style={{ color: 'var(--text-secondary)' }}>{drawing.views.join(', ')}</span>
        </span>
        <span>
          Source:{' '}
          <span className="capitalize" style={{ color: 'var(--text-secondary)' }}>
            {drawing.source_kind}
          </span>
        </span>
        <span className="ml-auto" style={{ color: 'var(--text-subtle)' }}>
          {Math.round(zoom * 100)}%
        </span>
      </div>
    </div>
  );
}
