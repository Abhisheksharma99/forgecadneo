/**
 * Small shared presentation pieces for the CAM screens.
 */
import { Check, X } from 'lucide-react';

export const headingStyle = { fontFamily: 'var(--font-heading)' };
export const monoStyle = { fontFamily: 'var(--font-mono)' };

export const labelCls =
  'block text-[10px] font-semibold text-[var(--text-subtle)] uppercase tracking-wider mb-1.5';
export const inputCls =
  'w-full px-3 py-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)] transition-colors';
export const primaryBtnCls =
  'flex items-center gap-1.5 px-4 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 disabled:cursor-not-allowed text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-colors';

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className={labelCls} style={monoStyle}>{label}</label>
      {children}
      {hint && <p className="mt-1 text-[10px] text-[var(--text-subtle)]">{hint}</p>}
    </div>
  );
}

export function Modal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className={`w-full ${wide ? 'max-w-2xl' : 'max-w-md'} my-8 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-base font-bold text-[var(--text-primary)]" style={headingStyle}>
            {title}
          </h3>
          <button
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-secondary)] rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ModalActions({
  onClose,
  onSubmit,
  saving,
  disabled,
}: {
  onClose: () => void;
  onSubmit: () => void;
  saving: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="flex justify-end gap-2 mt-6">
      <button
        onClick={onClose}
        className="px-4 py-2 text-sm text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors"
      >
        Cancel
      </button>
      <button onClick={onSubmit} disabled={saving || disabled} className={primaryBtnCls} style={headingStyle}>
        <Check className="w-4 h-4" />
        {saving ? 'Saving…' : 'Save'}
      </button>
    </div>
  );
}

/** Round for display without dragging float noise into an input box. */
export function round(v: number, places = 4): number {
  const f = 10 ** places;
  return Math.round(v * f) / f;
}

export function numOrNull(v: string): number | null {
  return v === '' ? null : Number(v);
}
