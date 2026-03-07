/**
 * PartPropertiesPanel -- Right-side inspector for the selected part.
 *
 * Shows and allows editing of:
 * - Position (X, Y, Z in mm)
 * - Rotation (X, Y, Z in degrees)
 * - Color / material appearance
 * - Opacity slider
 * - Assembly step
 * - Metadata (read-only key/value pairs)
 *
 * Follows the same glass panel styling as AssemblyTreePanel.
 */
import { useAssemblyStore } from '../useAssemblyStore';
import { MATERIAL_PRESETS } from '../../viewer/useViewerState';

const AXIS_LABELS = ['X', 'Y', 'Z'] as const;
const AXIS_COLORS = ['text-red-400', 'text-green-400', 'text-blue-400'];

export function PartPropertiesPanel() {
  const selectedPartId = useAssemblyStore((s) => s.selectedPartId);
  const parts = useAssemblyStore((s) => s.parts);
  const updatePart = useAssemblyStore((s) => s.updatePart);

  const part = parts.find((p) => p.id === selectedPartId);

  if (!part) {
    return (
      <div className="absolute top-14 right-3 w-56 z-10 glass rounded-xl border border-[var(--border-subtle)] p-4">
        <span className="text-xs text-[var(--text-muted)]">
          No part selected
        </span>
      </div>
    );
  }

  const handlePositionChange = (axis: 0 | 1 | 2, value: number) => {
    const newPos = [...part.assembledPosition] as [number, number, number];
    newPos[axis] = value;
    updatePart(part.id, { assembledPosition: newPos });
  };

  const handleRotationChange = (axis: 0 | 1 | 2, valueDeg: number) => {
    const newRot = [...part.assembledRotation] as [number, number, number];
    newRot[axis] = (valueDeg * Math.PI) / 180;
    updatePart(part.id, { assembledRotation: newRot });
  };

  const preset = MATERIAL_PRESETS[part.materialPreset || 'default'];
  const currentColor = part.color || preset.color;

  return (
    <div className="absolute top-14 right-3 w-60 max-h-[calc(100vh-180px)] overflow-y-auto z-10 glass rounded-xl border border-[var(--border-subtle)]">
      {/* Header */}
      <div className="px-3 py-2 border-b border-[var(--border-subtle)]">
        <span className="text-xs text-[var(--text-primary)] font-medium truncate block">
          {part.name}
        </span>
        <div className="flex items-center gap-2 mt-0.5">
          <span
            className="text-[9px] text-[var(--text-muted)]"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            ID: {part.id}
          </span>
          <span
            className="text-[9px] text-[var(--text-muted)] px-1 rounded bg-white/[0.05]"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            Step {part.assemblyStep}
          </span>
        </div>
      </div>

      {/* Position */}
      <Section label="Position (mm)">
        <div className="grid grid-cols-3 gap-1.5">
          {([0, 1, 2] as const).map((axis) => (
            <div key={axis}>
              <label
                className={`text-[9px] ${AXIS_COLORS[axis]} block mb-0.5`}
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                {AXIS_LABELS[axis]}
              </label>
              <input
                type="number"
                value={parseFloat(part.assembledPosition[axis].toFixed(1))}
                onChange={(e) =>
                  handlePositionChange(axis, parseFloat(e.target.value) || 0)
                }
                className="w-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded px-1.5 py-1 text-[10px] text-[var(--text-secondary)]"
                style={{ fontFamily: 'var(--font-mono)' }}
                step={0.1}
              />
            </div>
          ))}
        </div>
      </Section>

      {/* Rotation */}
      <Section label="Rotation (deg)">
        <div className="grid grid-cols-3 gap-1.5">
          {([0, 1, 2] as const).map((axis) => (
            <div key={axis}>
              <label
                className={`text-[9px] ${AXIS_COLORS[axis]} block mb-0.5`}
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                {AXIS_LABELS[axis]}
              </label>
              <input
                type="number"
                value={parseFloat(
                  ((part.assembledRotation[axis] * 180) / Math.PI).toFixed(1),
                )}
                onChange={(e) =>
                  handleRotationChange(
                    axis,
                    parseFloat(e.target.value) || 0,
                  )
                }
                className="w-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded px-1.5 py-1 text-[10px] text-[var(--text-secondary)]"
                style={{ fontFamily: 'var(--font-mono)' }}
                step={1}
              />
            </div>
          ))}
        </div>
      </Section>

      {/* Appearance */}
      <Section label="Appearance">
        {/* Color picker */}
        <div className="flex items-center gap-2 mb-2">
          <input
            type="color"
            value={currentColor}
            onChange={(e) => updatePart(part.id, { color: e.target.value })}
            className="w-6 h-6 rounded border border-[var(--border-subtle)] cursor-pointer"
          />
          <span
            className="text-[10px] text-[var(--text-muted)]"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            {currentColor}
          </span>
        </div>

        {/* Material preset grid */}
        <div className="grid grid-cols-6 gap-1 mb-2">
          {Object.entries(MATERIAL_PRESETS).map(([key, mat]) => (
            <button
              key={key}
              onClick={() =>
                updatePart(part.id, { materialPreset: key, color: undefined })
              }
              className={`w-7 h-7 rounded border-2 transition-all ${
                part.materialPreset === key && !part.color
                  ? 'border-[var(--accent)] scale-110'
                  : 'border-transparent hover:border-[var(--border-strong)]'
              }`}
              style={{
                backgroundColor: mat.color,
                opacity: mat.opacity < 1 ? 0.5 : 1,
              }}
              title={mat.label}
            />
          ))}
        </div>

        {/* Opacity slider */}
        <div className="flex items-center gap-2">
          <span
            className="text-[9px] text-[var(--text-muted)] min-w-[40px]"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            Opacity
          </span>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={part.opacity ?? 1}
            onChange={(e) =>
              updatePart(part.id, { opacity: parseFloat(e.target.value) })
            }
            className="flex-1 h-1 rounded-full appearance-none bg-[var(--bg-elevated)] cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-2.5 [&::-webkit-slider-thumb]:h-2.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[var(--accent)]"
          />
          <span
            className="text-[9px] text-[var(--text-muted)] min-w-[25px] text-right"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            {((part.opacity ?? 1) * 100).toFixed(0)}%
          </span>
        </div>
      </Section>

      {/* Assembly Step */}
      <Section label="Assembly Step">
        <input
          type="number"
          min={0}
          value={part.assemblyStep}
          onChange={(e) =>
            updatePart(part.id, {
              assemblyStep: Math.max(0, parseInt(e.target.value) || 0),
            })
          }
          className="w-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded px-2 py-1 text-[11px] text-[var(--text-secondary)]"
          style={{ fontFamily: 'var(--font-mono)' }}
        />
      </Section>

      {/* Annotations / Notes */}
      <AnnotationsSection partId={part.id} />

      {/* Metadata (read-only) */}
      {part.metadata && Object.keys(part.metadata).length > 0 && (
        <Section label="Metadata">
          {Object.entries(part.metadata).map(([key, value]) => (
            <div key={key} className="flex justify-between py-0.5">
              <span className="text-[10px] text-[var(--text-muted)]">
                {key}
              </span>
              <span
                className="text-[10px] text-[var(--text-secondary)]"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                {String(value)}
              </span>
            </div>
          ))}
        </Section>
      )}
    </div>
  );
}

// ---- Reusable section wrapper ----

function AnnotationsSection({ partId }: { partId: string }) {
  const annotations = useAssemblyStore((s) => s.annotations);
  const addAnnotation = useAssemblyStore((s) => s.addAnnotation);
  const removeAnnotation = useAssemblyStore((s) => s.removeAnnotation);

  const partAnnotations = annotations.filter((a) => a.partId === partId);

  const handleAdd = () => {
    const text = window.prompt('Add note:');
    if (text && text.trim()) {
      addAnnotation(partId, text.trim());
    }
  };

  return (
    <Section label="Notes">
      {partAnnotations.length === 0 ? (
        <span className="text-[10px] text-[var(--text-muted)]">No notes</span>
      ) : (
        <div className="space-y-1 mb-1.5">
          {partAnnotations.map((ann) => (
            <div
              key={ann.id}
              className="flex items-start gap-1 group"
            >
              <span
                className="text-[10px] text-[var(--text-secondary)] flex-1 break-words"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                {ann.text}
              </span>
              <button
                onClick={() => removeAnnotation(ann.id)}
                className="text-[var(--text-muted)] hover:text-[var(--error)] opacity-0 group-hover:opacity-100 transition-opacity text-[10px] shrink-0 px-0.5"
                title="Remove note"
              >
                x
              </button>
            </div>
          ))}
        </div>
      )}
      <button
        onClick={handleAdd}
        className="text-[10px] text-[var(--accent)] hover:text-[var(--accent)] hover:underline"
        style={{ fontFamily: 'var(--font-mono)' }}
      >
        + Add note
      </button>
    </Section>
  );
}

function Section({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="px-3 py-2 border-b border-[var(--border-subtle)]">
      <span
        className="text-[10px] text-[var(--text-subtle)] uppercase tracking-wider block mb-1.5"
        style={{ fontFamily: 'var(--font-mono)' }}
      >
        {label}
      </span>
      {children}
    </div>
  );
}
