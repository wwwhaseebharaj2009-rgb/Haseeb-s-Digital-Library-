import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  HelpCircle,
  MessageSquare,
  Send,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { compressCommunityImageToDataUrl } from '../lib/coverUtils';
import {
  createStudentDoubt,
  postDoubtReply,
  subscribeDoubtReplies,
  updateDoubtStatus,
} from '../lib/doubtService';
import { MDCAT_CHAPTERS_BY_SUBJECT, MDCAT_CORE_SUBJECTS, formatRelativeTime } from '../lib/validation';
import type { DoubtReply, DoubtStatus, StudentDoubt } from '../types/library';

interface DoubtSolvingModuleProps {
  doubts: StudentDoubt[];
}

export function DoubtSolvingModule({ doubts }: DoubtSolvingModuleProps) {
  const { firebaseUser, profile } = useAuth();
  const { showToast } = useToast();
  const uid = firebaseUser?.uid || '';
  const studentName = profile?.fullName || firebaseUser?.displayName || 'Student';

  const [subject, setSubject] = useState<string>('Biology');
  const [chapter, setChapter] = useState<string>(MDCAT_CHAPTERS_BY_SUBJECT.Biology[0]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [filterStatus, setFilterStatus] = useState<'all' | DoubtStatus>('all');
  const [filterSubject, setFilterSubject] = useState<string>('All');
  const [selectedDoubtId, setSelectedDoubtId] = useState<string>('');
  const [replies, setReplies] = useState<DoubtReply[]>([]);
  const [replyText, setReplyText] = useState('');
  const [replyImageUrl, setReplyImageUrl] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const replyImgInputRef = useRef<HTMLInputElement | null>(null);

  const chapterSuggestions = useMemo(
    () => MDCAT_CHAPTERS_BY_SUBJECT[subject] || ['General'],
    [subject]
  );

  const filteredDoubts = useMemo(() => {
    return doubts.filter((d) => {
      if (filterStatus !== 'all' && d.status !== filterStatus) return false;
      if (filterSubject !== 'All' && d.subject !== filterSubject) return false;
      return true;
    });
  }, [doubts, filterStatus, filterSubject]);

  const selectedDoubt = useMemo(() => {
    return (
      filteredDoubts.find((d) => d.id === selectedDoubtId) ||
      doubts.find((d) => d.id === selectedDoubtId) ||
      filteredDoubts[0] ||
      null
    );
  }, [filteredDoubts, doubts, selectedDoubtId]);

  useEffect(() => {
    if (!selectedDoubt) {
      setReplies([]);
      return;
    }
    const unsub = subscribeDoubtReplies(selectedDoubt.id, setReplies);
    return () => unsub();
  }, [selectedDoubt?.id]);

  const handlePickImage = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Image files only', 'error', 'Upload PNG, JPEG, or WebP screenshots/photos.');
      return;
    }
    try {
      const compressed = await compressCommunityImageToDataUrl(file, 760, 120000);
      setter(compressed);
    } catch {
      showToast('Could not process image', 'error', 'Try a smaller photo.');
    }
  };

  const handleSubmitDoubt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !title.trim() || !description.trim() || submitting) return;
    setSubmitting(true);
    try {
      const id = await createStudentDoubt({
        studentUid: uid,
        studentName,
        subject,
        chapter: chapter.trim() || 'General',
        title: title.trim(),
        description: description.trim(),
        imageUrl: imageUrl || undefined,
      });
      setTitle('');
      setDescription('');
      setImageUrl('');
      setSelectedDoubtId(id);
      showToast(
        'Doubt submitted to teachers',
        'success',
        'You will receive a notification as soon as an educator answers.'
      );
    } catch (err) {
      showToast('Could not submit doubt', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !selectedDoubt || !replyText.trim() || sendingReply) return;
    setSendingReply(true);
    try {
      await postDoubtReply({
        doubt: selectedDoubt,
        authorUid: uid,
        authorName: studentName,
        authorRole: 'student',
        body: replyText.trim(),
        imageUrl: replyImageUrl || undefined,
      });
      setReplyText('');
      setReplyImageUrl('');
      showToast('Follow-up sent', 'success');
    } catch (err) {
      showToast('Failed to send reply', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSendingReply(false);
    }
  };

  const statusMeta = (status: DoubtStatus) => {
    if (status === 'resolved') return { label: 'Resolved', cls: 'bg-emerald-100 text-emerald-900' };
    if (status === 'answered') return { label: 'Answered', cls: 'bg-amber-100 text-amber-900' };
    return { label: 'Pending', cls: 'bg-slate-100 text-slate-700' };
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Ask a Doubt Form */}
      <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 space-y-4 h-fit">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-900 flex items-center justify-center shrink-0">
            <HelpCircle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">Ask an Academic Doubt</h3>
            <p className="text-xs text-slate-500">
              Send a concept or MCQ photo directly to teachers & authorized admins.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmitDoubt} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Subject</label>
              <select
                value={subject}
                onChange={(e) => {
                  const nextSubj = e.target.value;
                  setSubject(nextSubj);
                  const list = MDCAT_CHAPTERS_BY_SUBJECT[nextSubj];
                  setChapter(list?.[0] || 'General');
                }}
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800"
              >
                {MDCAT_CORE_SUBJECTS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Chapter</label>
              <select
                value={chapter}
                onChange={(e) => setChapter(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800"
              >
                {chapterSuggestions.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Doubt Title</label>
            <input
              type="text"
              required
              maxLength={180}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Why does Bohr effect shift O2 dissociation curve right?"
              className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Question Details & What Confused You
            </label>
            <textarea
              required
              rows={4}
              maxLength={2500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain where you got stuck or write out the MCQ options..."
              className="w-full rounded-xl border border-slate-300 p-3 text-xs resize-y"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              ref={imgInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => void handlePickImage(e, setImageUrl)}
            />
            <button
              type="button"
              onClick={() => imgInputRef.current?.click()}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 text-xs font-bold text-slate-700 hover:bg-emerald-50"
            >
              <Camera className="w-4 h-4 text-emerald-800" />
              {imageUrl ? 'Replace Question Photo' : 'Attach Question Image'}
            </button>

            <button
              type="submit"
              disabled={submitting || !title.trim() || !description.trim()}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-5 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? 'Submitting...' : 'Submit Doubt'}
            </button>
          </div>

          {imageUrl && (
            <div className="relative rounded-xl border border-slate-200 p-2 bg-slate-50">
              <img src={imageUrl} alt="Doubt preview" className="max-h-40 rounded-lg object-contain mx-auto" />
              <button
                type="button"
                onClick={() => setImageUrl('')}
                className="mt-1 text-[11px] font-bold text-rose-700 hover:underline"
              >
                Remove attached image
              </button>
            </div>
          )}
        </form>
      </div>

      {/* My Doubts & Threaded Teacher Conversation */}
      <div className="lg:col-span-7 space-y-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-slate-900">
              My Submitted Doubts ({doubts.length})
            </h3>
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'pending', 'answered', 'resolved'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFilterStatus(st)}
                  className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-bold capitalize ${
                    filterStatus === st
                      ? 'bg-emerald-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-emerald-50'
                  }`}
                >
                  {st}
                </button>
              ))}
              <select
                aria-label="Filter doubts by subject"
                value={filterSubject}
                onChange={(e) => setFilterSubject(e.target.value)}
                className="min-h-[30px] rounded-lg border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-700"
              >
                <option value="All">All Subjects</option>
                {MDCAT_CORE_SUBJECTS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredDoubts.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              No doubts found yet. Submit a question on the left to get teacher explanations.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
              {filteredDoubts.map((d) => {
                const st = statusMeta(d.status);
                const active = selectedDoubt?.id === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setSelectedDoubtId(d.id)}
                    className={`text-left rounded-xl border p-3 transition-colors space-y-1 ${
                      active
                        ? 'border-emerald-700 bg-emerald-50/70'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="font-bold text-emerald-900">{d.subject}</span>
                      <span className={`rounded-md px-1.5 py-0.5 font-bold ${st.cls}`}>{st.label}</span>
                    </div>
                    <p className="text-xs font-bold text-slate-900 line-clamp-1">{d.title}</p>
                    <div className="flex items-center justify-between text-[10px] text-slate-500">
                      <span>{d.chapter}</span>
                      <span>{d.replyCount} replies</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Doubt Thread */}
        {selectedDoubt && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-500">
                  <span className="text-emerald-900 font-bold">{selectedDoubt.subject}</span>
                  <span>·</span>
                  <span>{selectedDoubt.chapter}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {formatRelativeTime(selectedDoubt.createdAt)}
                  </span>
                </div>
                <h4 className="font-display text-base font-bold text-slate-900">
                  {selectedDoubt.title}
                </h4>
                {selectedDoubt.assignedToName && (
                  <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800">
                    <UserCheck className="w-3.5 h-3.5" />
                    Assigned Teacher: {selectedDoubt.assignedToName}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <span
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    statusMeta(selectedDoubt.status).cls
                  }`}
                >
                  {statusMeta(selectedDoubt.status).label}
                </span>
                {selectedDoubt.status !== 'resolved' && (
                  <button
                    type="button"
                    onClick={() => {
                      void updateDoubtStatus(selectedDoubt.id, 'resolved');
                      showToast('Doubt marked as resolved', 'success');
                    }}
                    className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-emerald-800 px-3 text-[11px] font-bold text-white hover:bg-emerald-900"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Mark Resolved
                  </button>
                )}
              </div>
            </div>

            {/* Original Student Question */}
            <div className="rounded-xl bg-[#FCFBF7] border border-slate-200 p-4 space-y-2.5">
              <p className="text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                {selectedDoubt.description}
              </p>
              {selectedDoubt.imageUrl && (
                <img
                  src={selectedDoubt.imageUrl}
                  alt={selectedDoubt.title}
                  className="max-h-60 rounded-xl border border-slate-200 object-contain bg-white p-1"
                />
              )}
            </div>

            {/* Chronological Replies */}
            <div className="space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5" />
                Discussion Thread ({replies.length})
              </p>

              {replies.length === 0 ? (
                <p className="text-xs text-slate-500 rounded-xl border border-dashed border-slate-200 p-4 text-center">
                  Awaiting teacher response. You can also add follow-up clarification below.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {replies.map((r) => (
                    <div
                      key={r.id}
                      className={`rounded-xl border p-3.5 space-y-2 ${
                        r.authorRole === 'teacher'
                          ? 'border-emerald-200 bg-emerald-50/70'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-bold text-slate-900">
                          {r.authorName}{' '}
                          <span className="font-semibold text-emerald-800">
                            · {r.authorRole === 'teacher' ? 'Teacher / Admin' : 'You'}
                          </span>
                        </span>
                        <span className="text-slate-500">{formatRelativeTime(r.createdAt)}</span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                        {r.body}
                      </p>
                      {r.imageUrl && (
                        <img
                          src={r.imageUrl}
                          alt="Explanation diagram"
                          className="max-h-56 rounded-xl border border-slate-200 object-contain bg-white p-1"
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Follow-up Composer */}
            <form onSubmit={handleSendFollowUp} className="pt-2 border-t border-slate-200 space-y-2">
              {replyImageUrl && (
                <div className="flex items-center justify-between text-xs bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5">
                  <span className="font-semibold text-emerald-900">Follow-up image attached</span>
                  <button
                    type="button"
                    onClick={() => setReplyImageUrl('')}
                    className="text-rose-700 font-bold"
                  >
                    Remove
                  </button>
                </div>
              )}
              <div className="flex items-end gap-2">
                <input
                  ref={replyImgInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => void handlePickImage(e, setReplyImageUrl)}
                />
                <button
                  type="button"
                  onClick={() => replyImgInputRef.current?.click()}
                  title="Attach follow-up image"
                  className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-300 text-slate-700 hover:bg-emerald-50"
                >
                  <Camera className="w-4 h-4" />
                </button>
                <input
                  type="text"
                  maxLength={2500}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write a follow-up question..."
                  className="flex-1 min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs"
                />
                <button
                  type="submit"
                  disabled={sendingReply || !replyText.trim()}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
