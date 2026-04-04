/**
 * Parameter Sliders - Live preview with explicit save/revert
 *
 * Displays sliders for all numeric parameters extracted from OpenSCAD code.
 * Slider changes trigger a debounced live preview on the 3D model.
 * Users must explicitly click "Apply" to commit or "Revert" to discard.
 */

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Sliders, RotateCcw, Save, Loader2, Undo2 } from 'lucide-react';
import type { HybridParameter } from '@/api/hybridAPI';
import { useViewerState } from '../viewer/useViewerState';

interface ParameterSlidersProps {
  parameters: HybridParameter[];
  onChange?: (name: string, value: number | boolean) => void;
  onPreview?: (allValues: Record<string, number | boolean>) => void;
  onCommit: (parameters: Record<string, number | boolean>) => void;
  onRevert?: () => void;
  onReset: () => void;
  disabled?: boolean;
  isPreviewing?: boolean;
}

export default function ParameterSliders({
  parameters,
  onChange: _onChange,
  onPreview,
  onCommit,
  onRevert,
  onReset,
  disabled = false,
  isPreviewing = false,
}: ParameterSlidersProps) {
  // Inspect mode bidirectional linking
  const inspectEnabled = useViewerState((s) => s.inspectEnabled);
  const highlightedParamName = useViewerState((s) => s.highlightedParamName);
  const setHighlightedParamName = useViewerState((s) => s.setHighlightedParamName);

  // Ref for auto-scrolling highlighted param into view
  const paramRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Auto-scroll highlighted parameter into view
  useEffect(() => {
    if (highlightedParamName && inspectEnabled && paramRefs.current[highlightedParamName]) {
      paramRefs.current[highlightedParamName]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [highlightedParamName, inspectEnabled]);

  // Local draft values — only committed on explicit "Apply"
  const [localValues, setLocalValues] = useState<Record<string, number | boolean>>({});
  const [isSaving, setIsSaving] = useState(false);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Stable key derived from parameter names AND their committed values.
  // This ensures localValues syncs whenever committed state changes
  // (new model loaded, post-commit update, chat refinement, session restore).
  const paramIdentity = useMemo(
    () => parameters.map((p) => `${p.name}:${p.value}`).join(','),
    [parameters],
  );

  // Sync local values whenever committed parameter values change
  useEffect(() => {
    const values: Record<string, number | boolean> = {};
    parameters.forEach((p) => {
      values[p.name] = p.value;
    });
    setLocalValues(values);
  }, [paramIdentity]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cleanup debounce timer on unmount
  useEffect(() => {
    return () => {
      if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    };
  }, []);

  // Check which values differ from the committed values
  const hasChanges = parameters.some((p) => {
    const local = localValues[p.name];
    return local !== undefined && local !== p.value;
  });

  // Debounced preview trigger
  const schedulePreview = useCallback((updatedValues: Record<string, number | boolean>) => {
    if (!onPreview) return;
    if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    previewTimerRef.current = setTimeout(() => {
      onPreview(updatedValues);
    }, 150);
  }, [onPreview]);

  const handleSliderChange = (name: string, value: number) => {
    const next = { ...localValues, [name]: value };
    setLocalValues(next);
    schedulePreview(next);
  };

  const handleInputChange = (name: string, raw: string) => {
    const numValue = parseFloat(raw);
    if (!isNaN(numValue)) {
      const next = { ...localValues, [name]: numValue };
      setLocalValues(next);
      schedulePreview(next);
    }
  };

  const handleToggleChange = (name: string, checked: boolean) => {
    const next = { ...localValues, [name]: checked };
    setLocalValues(next);
    schedulePreview(next);
  };

  // Explicit apply — collects all changed values and commits
  const handleApply = useCallback(async () => {
    if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    const changed: Record<string, number | boolean> = {};
    parameters.forEach((p) => {
      const local = localValues[p.name];
      if (local !== undefined && local !== p.value) {
        changed[p.name] = local;
      }
    });
    if (Object.keys(changed).length === 0) return;

    setIsSaving(true);
    try {
      await onCommit(changed);
    } finally {
      setIsSaving(false);
    }
  }, [parameters, localValues, onCommit]);

  // Revert — discard slider changes and restore committed values
  const handleRevert = useCallback(() => {
    if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    const values: Record<string, number | boolean> = {};
    parameters.forEach((p) => {
      values[p.name] = p.value;
    });
    setLocalValues(values);
    onRevert?.();
  }, [parameters, onRevert]);

  // Reset — restore LLM-generated defaults
  const handleReset = useCallback(() => {
    if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    const defaults: Record<string, number | boolean> = {};
    parameters.forEach((p) => {
      defaults[p.name] = p.defaultValue;
    });
    setLocalValues(defaults);
    onReset();
  }, [parameters, onReset]);

  if (parameters.length === 0) {
    return (
      <div className="p-4 text-center text-[var(--text-muted)]">
        <Sliders className="w-8 h-8 mx-auto mb-2 opacity-50" />
        <p className="text-sm">No adjustable parameters</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between p-3 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-[var(--accent)]" />
          <span className="text-sm font-medium text-[var(--text-secondary)]">Parameters</span>
          <span className="text-xs text-[var(--text-muted)]">({parameters.length})</span>
        </div>
        {isPreviewing && (
          <div className="flex items-center gap-1.5">
            <Loader2 className="w-3 h-3 text-[var(--accent)] animate-spin" />
            <span className="text-[10px] text-[var(--accent)]" style={{ fontFamily: 'var(--font-mono)' }}>previewing</span>
          </div>
        )}
      </div>

      {/* Parameter list */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4 min-h-0">
        {parameters.map((param) => {
          const localVal = localValues[param.name] ?? param.value;
          const isModified = localVal !== param.value;
          const isHighlighted = inspectEnabled && highlightedParamName === param.name;

          return (
            <div
              key={param.name}
              ref={(el) => { paramRefs.current[param.name] = el; }}
              className={`space-y-1.5 rounded-lg px-1.5 py-1 -mx-1.5 transition-all duration-200 ${
                isHighlighted
                  ? 'bg-[var(--accent)]/8 border-l-2 border-l-[var(--accent)]'
                  : 'border-l-2 border-l-transparent'
              }`}
              onMouseEnter={() => { if (inspectEnabled) setHighlightedParamName(param.name); }}
              onMouseLeave={() => { if (inspectEnabled) setHighlightedParamName(null); }}
            >
              {/* Label and value */}
              <div className="flex items-center justify-between">
                <label
                  className={`text-sm ${isHighlighted ? 'text-[var(--accent)] font-medium' : isModified ? 'text-[var(--accent)] font-medium' : 'text-[var(--text-secondary)]'}`}
                  title={param.description}
                >
                  {param.displayName}
                  {isModified && <span className="ml-1 text-[10px]">*</span>}
                </label>
                {param.type === 'number' && (
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      value={Number(localVal)}
                      onChange={(e) => handleInputChange(param.name, e.target.value)}
                      disabled={disabled || isSaving}
                      className={`w-16 px-2 py-0.5 text-xs text-right bg-[var(--bg-elevated)] border rounded text-[var(--text-secondary)] focus:outline-none focus:border-[var(--accent)] disabled:opacity-50 ${
                        isModified ? 'border-[var(--accent)]/40' : 'border-[var(--border-default)]'
                      }`}
                      step={param.range?.step || 1}
                      min={param.range?.min}
                      max={param.range?.max}
                    />
                    <span className="text-xs text-[var(--text-muted)]">mm</span>
                  </div>
                )}
              </div>

              {/* Default value hint */}
              {param.type === 'number' && isModified && (
                <p className="text-[10px] text-[var(--text-subtle)]" style={{ fontFamily: 'var(--font-mono)' }}>
                  default: {String(param.defaultValue)}
                </p>
              )}

              {/* Slider */}
              {param.type === 'number' && param.range && (
                <input
                  type="range"
                  value={Number(localVal)}
                  onChange={(e) => handleSliderChange(param.name, parseFloat(e.target.value))}
                  disabled={disabled || isSaving}
                  min={param.range.min}
                  max={param.range.max}
                  step={param.range.step}
                  className={`w-full h-1.5 bg-[var(--bg-card)] rounded-full appearance-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed
                    [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5
                    [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:cursor-pointer
                    [&::-webkit-slider-thumb]:transition-colors ${
                      isModified
                        ? '[&::-webkit-slider-thumb]:bg-[var(--accent)] [&::-webkit-slider-thumb]:hover:bg-[var(--accent-hover)]'
                        : '[&::-webkit-slider-thumb]:bg-blue-500 [&::-webkit-slider-thumb]:hover:bg-blue-400'
                    }`}
                />
              )}

              {/* Toggle */}
              {param.type === 'boolean' && (
                <button
                  onClick={() => handleToggleChange(param.name, !localVal)}
                  disabled={disabled || isSaving}
                  className={`relative w-10 h-5 rounded-full transition-colors ${
                    localVal ? 'bg-[var(--accent)]' : 'bg-[var(--bg-card)]'
                  } disabled:opacity-50`}
                >
                  <span
                    className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-transform ${
                      localVal ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              )}

              {/* Range info */}
              {param.type === 'number' && param.range && (
                <div className="flex justify-between text-xs text-[var(--text-subtle)]">
                  <span>{param.range.min}</span>
                  <span>{param.range.max}</span>
                </div>
              )}

              {/* Description */}
              {param.description && (
                <p className="text-xs text-[var(--text-muted)] truncate" title={param.description}>
                  {param.description}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Action buttons — sticky at bottom */}
      <div className="flex-shrink-0 p-3 border-t border-[var(--border-subtle)] space-y-2">
        <button
          onClick={handleApply}
          disabled={disabled || isSaving || !hasChanges}
          className="w-full flex items-center justify-center gap-2 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-xs font-semibold rounded-xl transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-sm shadow-[var(--accent-glow)]/30"
          style={{ fontFamily: 'var(--font-heading)' }}
        >
          {isSaving ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Saving...
            </>
          ) : (
            <>
              <Save className="w-3.5 h-3.5" />
              Apply Changes
            </>
          )}
        </button>
        {hasChanges && onRevert && (
          <button
            onClick={handleRevert}
            disabled={disabled || isSaving}
            className="w-full flex items-center justify-center gap-2 py-2 text-xs text-[var(--text-muted)] hover:text-[var(--warning)] bg-[var(--bg-elevated)] hover:bg-[var(--warning)]/10 border border-[var(--border-subtle)] hover:border-[var(--warning)]/30 rounded-xl transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Undo2 className="w-3.5 h-3.5" />
            Revert Changes
          </button>
        )}
        <button
          onClick={handleReset}
          disabled={disabled || isSaving}
          className="w-full flex items-center justify-center gap-2 py-2 text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-xl transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset to Defaults
        </button>
        {hasChanges && (
          <p className="text-[10px] text-[var(--accent)] text-center" style={{ fontFamily: 'var(--font-mono)' }}>
            Unsaved changes — preview active
          </p>
        )}
      </div>
    </div>
  );
}
