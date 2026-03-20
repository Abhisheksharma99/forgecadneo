import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Mail, MessageSquare, Clock, Send, Loader2, CheckCircle, AlertCircle, ShieldCheck } from 'lucide-react';
import { API_BASE } from '../../api/client';
import StaticPageLayout from './StaticPageLayout';

const STORAGE_KEY = 'forgecadneo_contact_submitted';

function getSubmissionRecord(): { submitted: boolean; timestamp: number; name: string; email: string } | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function saveSubmissionRecord(name: string, email: string) {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ submitted: true, timestamp: Date.now(), name, email }),
  );
}

export default function ContactPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [alreadySent, setAlreadySent] = useState(false);
  const [previousRecord, setPreviousRecord] = useState<{ name: string; email: string; timestamp: number } | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const record = getSubmissionRecord();
    if (record?.submitted) {
      setAlreadySent(true);
      setPreviousRecord({ name: record.name, email: record.email, timestamp: record.timestamp });
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (name.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (message.trim().length < 10) {
      setError('Please write a more detailed message (at least 10 characters).');
      return;
    }
    if (!subject) {
      setError('Please select a topic.');
      return;
    }

    setSending(true);

    try {
      const resp = await fetch(`${API_BASE}/api/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          subject,
          message: message.trim(),
        }),
      });

      if (resp.ok) {
        saveSubmissionRecord(name.trim(), email.trim());
        setSubmitted(true);
      } else {
        const data = await resp.json().catch(() => null);
        setError(data?.detail || 'Failed to send message. Please try again.');
      }
    } catch {
      setError('Network error. Please check your connection and try again.');
    } finally {
      setSending(false);
    }
  };

  const inputClass =
    'w-full px-4 py-3 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:outline-none focus:border-[var(--border-focus)] focus:ring-1 focus:ring-[var(--accent)]/20 transition-all';

  return (
    <StaticPageLayout
      title="Contact Us"
      subtitle="Have a question, feedback, or partnership inquiry? We would love to hear from you."
      seoDescription="Contact ForgeCadNeo for support, partnerships, or inquiries about our AI-powered CAD platform."
      seoKeywords="contact ForgeCadNeo, CAD support, engineering software support"
    >
      <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mt-10">
        {/* Contact info cards */}
        <div className="space-y-4">
          {[
            {
              icon: Mail,
              title: 'Email',
              detail: 'support@forgecadneo.com',
              sub: 'We respond within 24 hours',
            },
            {
              icon: MessageSquare,
              title: 'Sales',
              detail: 'sales@forgecadneo.com',
              sub: 'Enterprise and custom plans',
            },
            {
              icon: Clock,
              title: 'Hours',
              detail: 'Mon - Fri, 9am - 6pm',
              sub: 'IST (UTC+5:30)',
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 p-5"
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-[var(--accent-subtle)] flex items-center justify-center flex-shrink-0">
                  <item.icon className="w-4 h-4 text-[var(--accent)]" />
                </div>
                <div>
                  <p
                    className="text-sm font-semibold text-[var(--text-primary)]"
                    style={{ fontFamily: 'var(--font-heading)' }}
                  >
                    {item.title}
                  </p>
                  <p className="text-sm text-[var(--accent)] mt-0.5">{item.detail}</p>
                  <p className="text-xs text-[var(--text-muted)] mt-1">{item.sub}</p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Contact form */}
        <div className="md:col-span-2">
          <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]/60 backdrop-blur-sm p-7">
            {/* Already submitted (from localStorage) */}
            {alreadySent && !submitted ? (
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="text-center py-12"
              >
                <ShieldCheck className="w-12 h-12 text-[var(--accent)]/60 mx-auto mb-4" />
                <h3
                  className="text-lg font-semibold text-[var(--text-primary)] mb-2"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  Message Already Sent
                </h3>
                <p className="text-sm text-[var(--text-muted)] mb-3 max-w-sm mx-auto">
                  You already submitted a contact form
                  {previousRecord
                    ? ` on ${new Date(previousRecord.timestamp).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`
                    : ''}
                  . We have your details and will get back to you.
                </p>
                {previousRecord && (
                  <div className="inline-flex flex-col items-center gap-1 mt-2 px-4 py-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                    <span className="text-xs text-[var(--text-muted)]" style={{ fontFamily: 'var(--font-mono)' }}>Submitted as</span>
                    <span className="text-sm font-medium text-[var(--text-primary)]">{previousRecord.name}</span>
                    <span className="text-xs text-[var(--accent)]">{previousRecord.email}</span>
                  </div>
                )}
                <p className="text-xs text-[var(--text-subtle)] mt-6">
                  For urgent matters, email us directly at{' '}
                  <a href="mailto:support@forgecadneo.com" className="text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors">
                    support@forgecadneo.com
                  </a>
                </p>
              </motion.div>
            ) : submitted ? (
              /* Just submitted successfully */
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="text-center py-12"
              >
                <CheckCircle className="w-12 h-12 text-[var(--success)] mx-auto mb-4" />
                <h3
                  className="text-lg font-semibold text-[var(--text-primary)] mb-2"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  Message Sent Successfully
                </h3>
                <p className="text-sm text-[var(--text-muted)] max-w-sm mx-auto">
                  Thank you for reaching out, {name}. We have received your message and will get back to you at <span className="text-[var(--accent)]">{email}</span> within 24 hours.
                </p>
              </motion.div>
            ) : (
              /* Form */
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      Name *
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your name"
                      className={inputClass}
                      required
                      disabled={sending}
                      minLength={2}
                    />
                  </div>
                  <div>
                    <label
                      className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      Email *
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className={inputClass}
                      required
                      disabled={sending}
                    />
                  </div>
                </div>

                <div>
                  <label
                    className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    Subject *
                  </label>
                  <select
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className={inputClass}
                    required
                    disabled={sending}
                  >
                    <option value="">Select a topic</option>
                    <option value="general">General Inquiry</option>
                    <option value="support">Technical Support</option>
                    <option value="sales">Sales / Enterprise</option>
                    <option value="partnership">Partnership</option>
                    <option value="feedback">Feedback</option>
                    <option value="bug">Bug Report</option>
                  </select>
                </div>

                <div>
                  <label
                    className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    Message *
                  </label>
                  <textarea
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Tell us how we can help..."
                    rows={5}
                    className={`${inputClass} resize-none`}
                    required
                    disabled={sending}
                    minLength={10}
                  />
                </div>

                {error && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-[var(--error)]/10 border border-[var(--error)]/20"
                  >
                    <AlertCircle className="w-4 h-4 text-[var(--error)] mt-0.5 flex-shrink-0" />
                    <span className="text-xs text-[var(--error)]">{error}</span>
                  </motion.div>
                )}

                <button
                  type="submit"
                  disabled={sending}
                  className="w-full flex items-center justify-center gap-2 py-3.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] text-sm font-semibold rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-[var(--accent-glow)]/50 hover:shadow-xl"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  {sending ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Sending...
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      Send Message
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </StaticPageLayout>
  );
}
