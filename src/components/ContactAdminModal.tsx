import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  HelpCircle,
  LifeBuoy,
  Mail,
  Send,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { createSupportTicket, subscribeMySupportTickets } from '../lib/ecosystemService';
import { CONTACT_ADMIN_EMAIL, formatTimestampWithTime } from '../lib/validation';
import type { SupportTicket } from '../types/library';
import { BrandLogo } from './BrandMark';

interface ContactAdminModalProps {
  open: boolean;
  onClose: () => void;
}

const TICKET_CATEGORIES: SupportTicket['category'][] = [
  'Technical Issue',
  'Content Request',
  'Account & Privacy',
  'Community Report',
  'Other',
];

export function ContactAdminModal({ open, onClose }: ContactAdminModalProps) {
  const { firebaseUser, profile } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<'ticket' | 'reports' | 'email'>('ticket');
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<SupportTicket['category']>('Technical Issue');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [myTickets, setMyTickets] = useState<SupportTicket[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !firebaseUser) return;
    return subscribeMySupportTickets(firebaseUser.uid, setMyTickets);
  }, [open, firebaseUser]);

  if (!open) return null;

  const emailSubject = encodeURIComponent("Haseeb's Digital Library — Student Inquiry");
  const emailBody = encodeURIComponent(
    "Hello Muhammad Haseeb,\n\nI am writing regarding Haseeb's Digital Library (MDCAT BLAZE):\n\n"
  );
  const mailtoHref = `mailto:${CONTACT_ADMIN_EMAIL}?subject=${emailSubject}&body=${emailBody}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_ADMIN_EMAIL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) {
      showToast('Sign in required', 'error', 'Please sign in first or use Direct Email.');
      return;
    }
    if (!subject.trim() || !message.trim() || submitting) return;

    setSubmitting(true);
    try {
      await createSupportTicket({
        studentUid: firebaseUser.uid,
        studentName: profile?.fullName || firebaseUser.displayName || 'Student',
        subject: subject.trim(),
        category,
        message: message.trim(),
      });
      showToast('Support ticket submitted', 'success', 'Track admin responses in My Reports.');
      setSubject('');
      setMessage('');
      setTab('reports');
    } catch (err) {
      showToast(
        'Submission failed',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-admin-title"
    >
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden">
        <div className="bg-emerald-950 text-white px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BrandLogo size="sm" />
            <div>
              <h2 id="contact-admin-title" className="font-display text-base font-bold">
                Help, Support &amp; Contact Admin
              </h2>
              <p className="text-xs text-emerald-200/85">
                Haseeb&apos;s Digital Library · MDCAT BLAZE
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close contact dialog"
            className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Section Switcher */}
        <div className="px-5 pt-3 border-b border-slate-100 flex items-center gap-2 bg-slate-50/70">
          <button
            type="button"
            onClick={() => setTab('ticket')}
            className={`min-h-[40px] px-3.5 py-2 text-xs font-bold border-b-2 transition-colors inline-flex items-center gap-1.5 ${
              tab === 'ticket'
                ? 'border-emerald-800 text-emerald-950'
                : 'border-transparent text-slate-600'
            }`}
          >
            <LifeBuoy className="w-3.5 h-3.5" />
            Submit Ticket
          </button>
          {firebaseUser && (
            <button
              type="button"
              onClick={() => setTab('reports')}
              className={`min-h-[40px] px-3.5 py-2 text-xs font-bold border-b-2 transition-colors inline-flex items-center gap-1.5 ${
                tab === 'reports'
                  ? 'border-emerald-800 text-emerald-950'
                  : 'border-transparent text-slate-600'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              My Reports ({myTickets.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('email')}
            className={`min-h-[40px] px-3.5 py-2 text-xs font-bold border-b-2 transition-colors inline-flex items-center gap-1.5 ${
              tab === 'email'
                ? 'border-emerald-800 text-emerald-950'
                : 'border-transparent text-slate-600'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            Direct Email
          </button>
        </div>

        <div className="p-6 max-h-[75vh] overflow-y-auto">
          {tab === 'ticket' && (
            firebaseUser ? (
              <form onSubmit={handleSubmitTicket} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as SupportTicket['category'])}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {TICKET_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Subject *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Brief summary of your issue or book request..."
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Message *
                  </label>
                  <textarea
                    rows={4}
                    required
                    maxLength={3000}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Explain how Muhammad Haseeb or our admin team can help..."
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
                >
                  <Send className="w-4 h-4" />
                  {submitting ? 'Submitting Ticket...' : 'Submit Support Ticket'}
                </button>
              </form>
            ) : (
              <div className="text-center py-6 space-y-3">
                <p className="text-sm text-slate-600">
                  Please sign in to submit an in-app support ticket, or use the Direct Email tab.
                </p>
                <button
                  type="button"
                  onClick={() => setTab('email')}
                  className="min-h-[40px] rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white"
                >
                  Switch to Direct Email
                </button>
              </div>
            )
          )}

          {tab === 'reports' && (
            <div className="space-y-3">
              {myTickets.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-6">
                  You haven&apos;t submitted any support tickets yet.
                </p>
              ) : (
                myTickets.map((t) => (
                  <div
                    key={t.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-emerald-800">{t.category}</span>
                      <span className="font-bold text-slate-900">{t.status}</span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900">{t.subject}</h3>
                    <p className="text-xs text-slate-600 whitespace-pre-line">{t.message}</p>
                    <p className="text-[11px] text-slate-400 font-mono-tabular">
                      Updated {formatTimestampWithTime(t.updatedAt)}
                    </p>
                    {t.adminPublicReply && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950 flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-bold">Official Admin Reply</p>
                          <p className="mt-0.5 whitespace-pre-line">{t.adminPublicReply}</p>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'email' && (
            <div className="space-y-5">
              <p className="text-sm text-slate-600 leading-relaxed">
                For direct academic inquiries or urgent requests, email the library administrator directly.
              </p>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
                <p className="text-xs font-medium text-emerald-900 mb-1">Administrator Email</p>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 break-all">
                    {CONTACT_ADMIN_EMAIL}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              </div>

              <a
                href={mailtoHref}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"
              >
                <Mail className="w-4 h-4" />
                Open Email App
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
