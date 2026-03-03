/**
 * Parameter Sliders - Explicit save/reset parameter adjustment
 *
 * Displays sliders for all numeric parameters extracted from OpenSCAD code.
 * Users adjust values locally and must explicitly click "Apply" to commit,
 * or "Reset" to restore LLM-generated defaults.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { Sliders, RotateCcw, Save, Loader2 } from 'lucide-react';
import type { HybridParameter } from '@/api/hybridAPI';

interface ParameterSlidersProps {
  parameters: HybridParameter[];
  onChange: (name: string, value: number | boolean) => void;
  onCommit: (parameters: Record<string, number | boolean>) => void;
  onReset: () => void;
  disabled?: boolean;
}

export default function ParameterSliders({
  parameters,
  onChange,
  onCommit,
  onReset,
  disabled = false,
}: ParameterSlidersProps) {
  // Local draft values — only sent to backend on explicit "Apply"
  const [localValues, setLocalValues] = useState<Record<string, number | boolean>>({});
  const [isSaving, setIsSaving] = useState(false);
  const prevParamKeyRef = useRef('');

  // Derive a stable key from parameter names to detect when a new model is loaded
  const paramKey = parameters.map((p) => p.name).join(',');

  // Initialize local values when a new model / parameter set arrives
  useEffect(() => {
    if (paramKey !== prevParamKeyRef.current) {
      const values: Record<string, number | boolean> = {};
      parameters.forEach((p) => {
        values[p.name] = p.value;
      });
      setLocalValues(values);
      prevParamKeyRef.current = paramKey;
    }
  }, [paramKey, parameters]);

  // Check which values differ from the current (committed) values
  const hasChanges = parameters.some((p) => {
    const local = localValues[p.name];
    return local !== undefined && local !== p.value;
  });

  const handleSliderChange = (name: string, value: number) => {
    setLocalValues((prev) => ({ ...prev, [name]: value }));
    onChange(name, value); // notify parent for potential preview (no commit)
  };

  const handleInputChange = (name: string, raw: string) => {
    const numValue = parseFloat(raw);
    if (!isNaN(numValue)) {
      setLocalValues((prev) => ({ ...prev, [name]: numValue }));
      onChange(name, numValue);
    }
  };

  const handleToggleChange = (name: string, checked: boolean) => {
    setLocalValues((prev) => ({ ...prev, [name]: checked }));
    onChange(name, checked);
  };

  // Explicit apply — collects all changed values and sends to backend
  const handleApply = useCallback(async () => {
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

  // Reset — restore LLM-generated defaults
  const handleReset = useCallback(() => {
    const defaults: Record<string, number | boolean> = {};
    parameters.forEach((p) => {
      defaults[p.name] = p.defaultValue;
    });
    setLocalValues(defaults);
    // Also immediately apply the reset to the backend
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
      </div>

      {/* Parameter list */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4 min-h-0">
        {parameters.map((param) => {
          const localVal = localValues[param.name] ?? param.value;
          const isModified = localVal !== param.value;

          return (
            <div key={param.name} className="space-y-1.5">
              {/* Label and value */}
              <div className="flex items-center justify-between">
                <label
                  className={`text-sm ${isModified ? 'text-[var(--accent)] font-medium' : 'text-[var(--text-secondary)]'}`}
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
                  default: {String(param.value)}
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
              Applying...
            </>
          ) : (
            <>
              <Save className="w-3.5 h-3.5" />
              Apply Changes
            </>
          )}
        </button>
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
            Unsaved changes
          </p>
        )}
      </div>
    </div>
  );
}
