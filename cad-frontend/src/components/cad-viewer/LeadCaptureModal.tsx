/**
 * LeadCaptureModal -- Marketing modal for the free CAD viewer.
 * Captures name + email and promotes ForgeCad Neo AI generation.
 */
import { useState } from 'react';
import { X, Sparkles, Zap, Cpu, ArrowRight } from 'lucide-react';
import toast from 'react-hot-toast';
import { captureLead } from '../../api/viewerAPI';
import { useEditorStore } from './useEditorStore';

export function LeadCaptureModal() {
  const showLeadModal = useEditorStore((s) => s.showLeadModal);
  const setShowLeadModal = useEditorStore((s) => s.setShowLeadModal);
  const setLeadCaptured = useEditorStore((s) => s.setLeadCaptured);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!showLeadModal) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;

    setSubmitting(true);
    try {
      await captureLead({ name: name.trim(), email: email.trim(), company: company.trim() || undefined });
      setLeadCaptured(true);
      setShowLeadModal(false);
      toast.success('Welcome! Enjoy the full viewer experience.');
    } catch {
      toast.error('Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSkip = () => {
    setShowLeadModal(false);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={handleSkip}
      />

      {/* Modal */}
      <div className="relative w-full max-w-lg bg-[#1a1a1d] rounded-2xl border border-[rgba(255,255,255,0.08)] shadow-2xl overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-300">
        {/* Decorative gradient top */}
        <div className="h-1.5 bg-gradient-to-r from-[var(--accent)] via-[#f0c060] to-[var(--accent)]" />

        {/* Close button */}
        <button
          onClick={handleSkip}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/5 transition-colors z-10"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="p-6 md:p-8">
          {/* Header */}
          <div className="mb-6">
            <div className="flex items-center gap-2 mb-3">
              <div className="p-2 rounded-xl bg-[var(--accent)]/10 border border-[var(--accent)]/20">
                <Sparkles className="w-5 h-5 text-[var(--accent)]" />
              </div>
              <span
                className="text-xs font-semibold uppercase tracking-widest text-[var(--accent)]"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                ForgeCad Neo
              </span>
            </div>
            <h2
              className="text-xl md:text-2xl font-bold text-[var(--text-primary)] mb-2"
              style={{ fontFamily: 'var(--font-heading)' }}
            >
              Enjoying the free CAD viewer?
            </h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              You're using our free STL & STEP viewer. With <strong>ForgeCad Neo</strong>, you can
              go further -- generate 3D models from text descriptions, sketches, or engineering
              drawings using AI. No CAD experience needed.
            </p>
          </div>

          {/* Features */}
          <div className="grid grid-cols-3 gap-3 mb-6">
            {[
              { icon: Zap, label: 'Text to 3D', desc: 'Describe it, we build it' },
              { icon: Cpu, label: 'AI-Powered', desc: 'GPT-4 Vision + OpenSCAD' },
              { icon: Sparkles, label: 'Export Ready', desc: 'STEP, STL, IGES' },
            ].map(({ icon: Icon, label, desc }) => (
              <div
                key={label}
                className="p-3 rounded-xl bg-white/[0.03] border border-[rgba(255,255,255,0.05)] text-center"
              >
                <Icon className="w-4 h-4 text-[var(--accent)] mx-auto mb-1.5" />
                <div className="text-xs font-semibold text-[var(--text-primary)]">{label}</div>
                <div className="text-[10px] text-[var(--text-muted)] mt-0.5">{desc}</div>
              </div>
            ))}
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="Your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-[rgba(255,255,255,0.08)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]/40 focus:ring-1 focus:ring-[var(--accent)]/20 transition-colors"
              />
              <input
                type="text"
                placeholder="Company (optional)"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-[rgba(255,255,255,0.08)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]/40 focus:ring-1 focus:ring-[var(--accent)]/20 transition-colors"
              />
            </div>
            <input
              type="email"
              placeholder="Work email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-[rgba(255,255,255,0.08)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]/40 focus:ring-1 focus:ring-[var(--accent)]/20 transition-colors"
            />

            <div className="flex items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={submitting || !name.trim() || !email.trim()}
                className="flex-1 flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[var(--accent)] to-[var(--accent-deep)] text-sm font-semibold text-black hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              >
                {submitting ? (
                  <div className="w-4 h-4 border-2 border-black/30 border-t-black rounded-full animate-spin" />
                ) : (
                  <>
                    Get Early Access <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleSkip}
                className="px-4 py-2.5 rounded-xl text-sm text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/5 transition-colors"
              >
                Skip
              </button>
            </div>
          </form>

          <p className="text-[10px] text-[var(--text-muted)] mt-4 text-center">
            Free forever. No credit card required. We respect your privacy.
          </p>
        </div>
      </div>
    </div>
  );
}
