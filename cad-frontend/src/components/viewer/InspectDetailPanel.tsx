/**
 * InspectDetailPanel — Fixed bottom panel showing inspect info and inline editing.
 *
 * Rendered as regular HTML outside the 3D Canvas, positioned at the bottom
 * center of the viewer. Shows matched parameter details on hover, and a
 * mini-slider for editing when a region is locked (clicked).
 */
import { useState, useRef, useCallback, useEffect } from 'react';
import { Save, Undo2, X, ScanSearch } from 'lucide-react';
import { useViewerState } from './useViewerState';
import { getParamsForRegion } from '../../lib/parameterRegionMapping';
import type { HybridParameter } from '../../api/hybridAPI';

interface InspectDetailPanelProps {
  parameters: HybridParameter[];
  onPreview?: (allValues: Record<string, number | boolean>) => void;
  onCommit?: (params: Record<string, number | boolean>) => void;
  onRevert?: () => void;
}

export function InspectDetailPanel({ parameters, onPreview, onCommit, onRevert }: InspectDetailPanelProps) {
  const hoveredRegionId = useViewerState((s) => s.inspectHoveredRegionId);
  const lockedRegionId = useViewerState((s) => s.inspectLockedRegionId);
  const inspectMappings = useViewerState((s) => s.inspectMappings);
  const lockRegion = useViewerState((s) => s.lockInspectRegion);
  const setHighlightedParamName = useViewerState((s) => s.setHighlightedParamName);

  const activeRegionId = lockedRegionId ?? hoveredRegionId;
  const matchedParams = activeRegionId !== null ? getParamsForRegion(activeRegionId, inspectMappings) : [];
  const isLocked = lockedRegionId !== null;

  // If nothing is hovered/locked, show idle state
  if (matchedParams.length === 0) {
    return (
      <div className="absolute bottom-12 left-1/2 -translate-x-1/2 z-10">
        <div
          className="glass px-4 py-2 rounded-xl border border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] flex items-center gap-2"
          style={{ fontFamily: 'var(--font-mono)' }}
        >
          <ScanSearch className="w-3.5 h-3.5 text-[var(--accent)]" />
          Hover over the model to identify parameters
        </div>
      </div>
    );
  }

  if (isLocked) {
    return (
      <div className="absolute bottom-12 left-1/2 -translate-x-1/2 z-20">
        <InspectEditor
          matchedParams={matchedParams}
          parameters={parameters}
          onPreview={onPreview}
          onCommit={onCommit}
          onRevert={onRevert}
          onDismiss={() => {
            lockRegion(null);
            setHighlightedParamName(null);
          }}
        />
      </div>
    );
  }

  // Hover state — show read-only param info
  return (
    <div className="absolute bottom-12 left-1/2 -translate-x-1/2 z-10">
      <div
        className="glass-strong px-4 py-2.5 rounded-xl border border-[var(--accent)]/30 shadow-xl min-w-[200px] max-w-[400px]"
        style={{ fontFamily: 'var(--font-mono)' }}
      >
        <div className="flex items-center gap-3">
          <div className="flex-shrink-0">
            <ScanSearch className="w-4 h-4 text-[var(--accent)]" />
          </div>
          <div className="flex items-center gap-4 flex-wrap">
            {matchedParams.map((match) => {
              const param = parameters.find(p => p.name === match.paramName);
              if (!param) return null;
              const val = typeof param.value === 'number' ? param.value.toFixed(1) : String(param.value);
              return (
                <div key={match.paramName} className="flex items-center gap-1.5">
                  <span className="text-[11px] text-[var(--text-secondary)]">{param.displayName}:</span>
                  <span className="text-[11px] text-[var(--text-primary)] font-medium">{val}mm</span>
                </div>
              );
            })}
          </div>
          <span className="text-[9px] text-[var(--text-muted)] flex-shrink-0 ml-2">click to edit</span>
        </div>
      </div>
    </div>
  );
}

// --- Locked state: inline editing ---

function InspectEditor({
  matchedParams,
  parameters,
  onPreview,
  onCommit,
  onRevert,
  onDismiss,
}: {
  matchedParams: ReturnType<typeof getParamsForRegion>;
  parameters: HybridParameter[];
  onPreview?: (allValues: Record<string, number | boolean>) => void;
  onCommit?: (params: Record<string, number | boolean>) => void;
  onRevert?: () => void;
  onDismiss: () => void;
}) {
  const [localValues, setLocalValues] = useState<Record<string, number>>(() => {
    const vals: Record<string, number> = {};
    for (const match of matchedParams) {
      const param = parameters.find(p => p.name === match.paramName);
      if (param && param.type === 'number') {
        vals[param.name] = param.value as number;
      }
    }
    return vals;
  });

  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    return () => {
      if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    };
  }, []);

  // Escape to dismiss
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleDismiss();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hasChanges = matchedParams.some(match => {
    const param = parameters.find(p => p.name === match.paramName);
    if (!param) return false;
    return localValues[param.name] !== undefined && localValues[param.name] !== param.value;
  });

  const schedulePreview = useCallback((updatedValues: Record<string, number>) => {
    if (!onPreview) return;
    if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    previewTimerRef.current = setTimeout(() => {
      const allValues: Record<string, number | boolean> = {};
      for (const p of parameters) allValues[p.name] = p.value;
      Object.assign(allValues, updatedValues);
      onPreview(allValues);
    }, 150);
  }, [onPreview, parameters]);

  const handleSliderChange = (name: string, value: number) => {
    const next = { ...localValues, [name]: value };
    setLocalValues(next);
    schedulePreview(next);
  };

  const handleApply = useCallback(async () => {
    if (!onCommit) return;
    if (previewTimerRef.current) clearTimeout(previewTimerRef.current);

    const changed: Record<string, number | boolean> = {};
    for (const match of matchedParams) {
      const param = parameters.find(p => p.name === match.paramName);
      if (!param) continue;
      const local = localValues[param.name];
      if (local !== undefined && local !== param.value) {
        changed[param.name] = local;
      }
    }
    if (Object.keys(changed).length === 0) return;

    setIsSaving(true);
    try {
      await onCommit(changed);
      onDismiss();
    } finally {
      setIsSaving(false);
    }
  }, [matchedParams, parameters, localValues, onCommit, onDismiss]);

  const handleDismiss = useCallback(() => {
    if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    if (hasChanges) onRevert?.();
    onDismiss();
  }, [hasChanges, onRevert, onDismiss]);

  return (
    <div
      className="glass-strong px-4 py-3 rounded-xl border border-[var(--accent)]/40 shadow-2xl min-w-[280px] max-w-[420px]"
      style={{ fontFamily: 'var(--font-mono)' }}
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-2.5">
        <div className="flex items-center gap-2">
          <ScanSearch className="w-3.5 h-3.5 text-[var(--accent)]" />
          <span className="text-[10px] text-[var(--accent)] font-semibold uppercase tracking-wider">
            Inspect — Edit Parameter
          </span>
        </div>
        <button
          onClick={handleDismiss}
          className="text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors p-0.5"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Parameter sliders */}
      <div className="space-y-3">
        {matchedParams.map((match) => {
          const param = parameters.find(p => p.name === match.paramName);
          if (!param || param.type !== 'number') return null;

          const localVal = localValues[param.name] ?? (param.value as number);
          const isModified = localVal !== param.value;

          return (
            <div key={match.paramName} className="space-y-1">
              <div className="flex items-center justify-between">
                <span className={`text-[11px] ${isModified ? 'text-[var(--accent)] font-medium' : 'text-[var(--text-secondary)]'}`}>
                  {param.displayName}
                  {isModified && <span className="ml-0.5 text-[9px]">*</span>}
                </span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    value={localVal}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (!isNaN(v)) handleSliderChange(param.name, v);
                    }}
                    className={`w-16 px-1.5 py-0.5 text-[10px] text-right bg-[var(--bg-elevated)] border rounded text-[var(--text-secondary)] focus:outline-none focus:border-[var(--accent)] ${
                      isModified ? 'border-[var(--accent)]/40' : 'border-[var(--border-default)]'
                    }`}
                    step={param.range?.step || 1}
                    min={param.range?.min}
                    max={param.range?.max}
                  />
                  <span className="text-[9px] text-[var(--text-muted)]">mm</span>
                </div>
              </div>

              {param.range && (
                <input
                  type="range"
                  value={localVal}
                  onChange={(e) => handleSliderChange(param.name, parseFloat(e.target.value))}
                  min={param.range.min}
                  max={param.range.max}
                  step={param.range.step}
                  className={`w-full h-1.5 bg-[var(--bg-card)] rounded-full appearance-none cursor-pointer
                    [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3
                    [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:cursor-pointer
                    [&::-webkit-slider-thumb]:transition-colors ${
                      isModified
                        ? '[&::-webkit-slider-thumb]:bg-[var(--accent)]'
                        : '[&::-webkit-slider-thumb]:bg-blue-500'
                    }`}
                />
              )}

              {param.range && (
                <div className="flex justify-between text-[9px] text-[var(--text-subtle)]">
                  <span>{param.range.min}</span>
                  <span>{param.range.max}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Actions */}
      <div className="flex gap-2 mt-3 pt-2 border-t border-[var(--border-subtle)]">
        <button
          onClick={handleApply}
          disabled={isSaving || !hasChanges}
          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-[10px] font-semibold rounded-lg transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          style={{ fontFamily: 'var(--font-heading)' }}
        >
          <Save className="w-3 h-3" />
          {isSaving ? 'Saving...' : 'Apply'}
        </button>
        {hasChanges && (
          <button
            onClick={handleDismiss}
            className="flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] text-[var(--text-muted)] hover:text-[var(--warning)] bg-[var(--bg-elevated)] hover:bg-[var(--warning)]/10 border border-[var(--border-subtle)] rounded-lg transition-colors"
          >
            <Undo2 className="w-3 h-3" />
            Revert
          </button>
        )}
      </div>
    </div>
  );
}
