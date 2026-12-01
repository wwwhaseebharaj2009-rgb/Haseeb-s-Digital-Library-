import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  Check,
  Copy,
  FileCheck2,
  Link2,
  Megaphone,
  Repeat,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import { fetchWebsiteLinkPreview } from '../lib/aiTutorService';
import {
  createAnnouncement,
  deleteAnnouncement,
  updateAnnouncement,
} from '../lib/libraryService';
import {
  buildBookPortalUrl,
  buildExamPortalUrl,
  FIELD_LIMITS,
  formatTimestamp,
} from '../lib/validation';
import type {
  AnnouncementItem,
  AnnouncementPriority,
  BookResource,
  LinkPreviewData,
  MdcatExam,
} from '../types/library';
import { LinkPreviewCard } from './LinkPreviewCard';

interface AnnouncementStudioPanelProps {
  books: BookResource[];
  exams: MdcatExam[];
  announcements: AnnouncementItem[];
  actorUid: string;
  canDelete?: boolean;
  onAudit?: (action: string, targetId: string, summary: string) => void;
}

function toLocalDateTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export function AnnouncementStudioPanel({
  books,
  exams,
  announcements,
  actorUid,
  canDelete = true,
  onAudit,
}: AnnouncementStudioPanelProps) {
  const { showToast } = useToast();

  const [editingAnn, setEditingAnn] = useState<AnnouncementItem | null>(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annDesc, setAnnDesc] = useState('');
  const [annPriority, setAnnPriority] = useState<AnnouncementPriority>('normal');
  const [annPublished, setAnnPublished] = useState(true);
  const [annIsPopup, setAnnIsPopup] = useState(false);
  const [annPopupMode, setAnnPopupMode] = useState<'once' | 'until_expiry'>('once');
  const [annPopupMaxDisplays, setAnnPopupMaxDisplays] = useState<number>(1);
  const [annLinkedType, setAnnLinkedType] = useState<'none' | 'book' | 'exam'>('none');
  const [annLinkedId, setAnnLinkedId] = useState('');
  const [annLinkedTitle, setAnnLinkedTitle] = useState('');
  const [annLinkUrl, setAnnLinkUrl] = useState('');
  const [annLinkPreview, setAnnLinkPreview] = useState<LinkPreviewData | null>(null);
  const [fetchingPreview, setFetchingPreview] = useState(false);
  const [annMediaType, setAnnMediaType] = useState<'none' | 'image' | 'video'>('none');
  const [annMediaUrl, setAnnMediaUrl] = useState('');
  const [annExpiresAt, setAnnExpiresAt] = useState('');
  const [annTargetAudience, setAnnTargetAudience] = useState<'all' | 'mdcat' | 'fsc' | 'mbbs'>(
    'all'
  );
  const [savingAnn, setSavingAnn] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const sortedBooks = useMemo(
    () => [...books].sort((a, b) => a.title.localeCompare(b.title)),
    [books]
  );
  const sortedExams = useMemo(
    () => [...exams].sort((a, b) => a.title.localeCompare(b.title)),
    [exams]
  );

  const resetAnnForm = () => {
    setEditingAnn(null);
    setAnnTitle('');
    setAnnDesc('');
    setAnnPriority('normal');
    setAnnPublished(true);
    setAnnIsPopup(false);
    setAnnPopupMode('once');
    setAnnPopupMaxDisplays(1);
    setAnnLinkedType('none');
    setAnnLinkedId('');
    setAnnLinkedTitle('');
    setAnnLinkUrl('');
    setAnnLinkPreview(null);
    setAnnMediaType('none');
    setAnnMediaUrl('');
    setAnnExpiresAt('');
    setAnnTargetAudience('all');
  };

  const handleSelectLinkedType = (nextType: 'none' | 'book' | 'exam') => {
    setAnnLinkedType(nextType);
    setAnnLinkedId('');
    setAnnLinkedTitle('');
    if (nextType === 'none') {
      return;
    }
    if (nextType === 'book' && sortedBooks.length > 0) {
      const first = sortedBooks[0];
      setAnnLinkedId(first.id);
      setAnnLinkedTitle(first.title);
      setAnnLinkUrl(buildBookPortalUrl(first.id));
      setAnnLinkPreview(null);
    } else if (nextType === 'exam' && sortedExams.length > 0) {
      const first = sortedExams[0];
      setAnnLinkedId(first.id);
      setAnnLinkedTitle(first.title);
      setAnnLinkUrl(buildExamPortalUrl(first.id));
      setAnnLinkPreview(null);
    }
  };

  const handleSelectLinkedResourceId = (id: string) => {
    setAnnLinkedId(id);
    if (!id) {
      setAnnLinkedTitle('');
      return;
    }
    if (annLinkedType === 'book') {
      const book = sortedBooks.find((b) => b.id === id);
      if (book) {
        setAnnLinkedTitle(book.title);
        setAnnLinkUrl(buildBookPortalUrl(book.id));
        setAnnLinkPreview(null);
      }
    } else if (annLinkedType === 'exam') {
      const exam = sortedExams.find((ex) => ex.id === id);
      if (exam) {
        setAnnLinkedTitle(exam.title);
        setAnnLinkUrl(buildExamPortalUrl(exam.id));
        setAnnLinkPreview(null);
      }
    }
  };

  const handleApplyQuickExpiry = (hoursFromNow: number) => {
    const dt = new Date(Date.now() + hoursFromNow * 60 * 60 * 1000);
    setAnnExpiresAt(toLocalDateTimeInputValue(dt));
  };

  const handleCopyPortalLink = async () => {
    if (!annLinkUrl.trim()) return;
    try {
      await navigator.clipboard.writeText(annLinkUrl.trim());
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
      showToast('Portal link copied', 'success');
    } catch {
      showToast('Copy failed', 'error');
    }
  };

  const handleFetchAnnPreview = async () => {
    const clean = annLinkUrl.trim();
    if (!clean) {
      showToast('Enter a website URL first', 'error');
      return;
    }
    setFetchingPreview(true);
    try {
      const preview = await fetchWebsiteLinkPreview(clean);
      setAnnLinkPreview(preview);
      showToast('Link preview loaded', 'success', preview.title || preview.domain);
    } catch (err) {
      showToast('Could not fetch link preview', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setFetchingPreview(false);
    }
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingAnn || !annTitle.trim() || !annDesc.trim()) {
      showToast('Incomplete notice', 'error', 'Please enter both title and description.');
      return;
    }
    if (annIsPopup && annPopupMode === 'until_expiry' && !annExpiresAt.trim() && annPopupMaxDisplays === 0) {
      showToast(
        'Set an end date & time',
        'error',
        'Choose when the repeated popup should stop appearing, or set a maximum popup count.'
      );
      return;
    }
    setSavingAnn(true);
    try {
      let resolvedPreview = annLinkPreview;
      if (
        annLinkedType === 'none' &&
        annLinkUrl.trim() &&
        (!resolvedPreview || resolvedPreview.url !== annLinkUrl.trim())
      ) {
        try {
          resolvedPreview = await fetchWebsiteLinkPreview(annLinkUrl.trim());
        } catch {
          resolvedPreview = annLinkPreview;
        }
      }

      const payload = {
        title: annTitle.trim(),
        description: annDesc.trim(),
        priority: annPriority,
        published: annPublished,
        isPopup: annIsPopup,
        popupMode: annPopupMode,
        popupMaxDisplays: annPopupMaxDisplays,
        linkedTargetType: annLinkedId ? annLinkedType : 'none',
        linkedTargetId: annLinkedId.trim(),
        linkedTargetTitle: annLinkedTitle.trim(),
        linkUrl: annLinkUrl.trim(),
        linkPreview: annLinkedType === 'none' ? resolvedPreview : null,
        mediaType: annMediaType,
        mediaUrl: annMediaType === 'none' ? '' : annMediaUrl.trim(),
        expiresAt: annExpiresAt.trim(),
        targetAudience: annTargetAudience,
      };

      if (editingAnn) {
        await updateAnnouncement(editingAnn.id, payload);
        onAudit?.('update_announcement', editingAnn.id, `Updated announcement "${payload.title}"`);
        showToast('Announcement updated', 'success');
      } else {
        const createdId = await createAnnouncement({
          ...payload,
          createdBy: actorUid,
        });
        onAudit?.('create_announcement', createdId, `Published announcement "${payload.title}"`);
        showToast('Announcement published', 'success');
      }
      resetAnnForm();
    } catch (err) {
      showToast('Save failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingAnn(false);
    }
  };

  const handleEditAnnouncement = (ann: AnnouncementItem) => {
    setEditingAnn(ann);
    setAnnTitle(ann.title);
    setAnnDesc(ann.description);
    setAnnPriority(ann.priority);
    setAnnPublished(ann.published);
    setAnnIsPopup(Boolean(ann.isPopup));
    setAnnPopupMode(ann.popupMode === 'until_expiry' ? 'until_expiry' : 'once');
    setAnnPopupMaxDisplays(
      typeof ann.popupMaxDisplays === 'number'
        ? ann.popupMaxDisplays
        : ann.popupMode === 'until_expiry'
        ? 0
        : 1
    );
    setAnnLinkedType(ann.linkedTargetType || 'none');
    setAnnLinkedId(ann.linkedTargetId || '');
    setAnnLinkedTitle(ann.linkedTargetTitle || '');
    setAnnLinkUrl(ann.linkUrl || '');
    setAnnLinkPreview(ann.linkPreview ?? null);
    setAnnMediaType(ann.mediaType || 'none');
    setAnnMediaUrl(ann.mediaUrl || '');
    setAnnExpiresAt(ann.expiresAt || '');
    setAnnTargetAudience(ann.targetAudience || 'all');
  };

  const handleDeleteAnnouncement = async (ann: AnnouncementItem) => {
    try {
      await deleteAnnouncement(ann.id);
      onAudit?.('delete_announcement', ann.id, `Deleted announcement "${ann.title}"`);
      showToast('Announcement deleted', 'success', ann.title);
    } catch (err) {
      showToast('Delete failed', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-6 space-y-4 self-start">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-emerald-800" />
            {editingAnn ? 'Edit Announcement' : 'Publish Announcement'}
          </h2>
          {editingAnn && (
            <button
              type="button"
              onClick={resetAnnForm}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              Cancel Edit
            </button>
          )}
        </div>

        <form onSubmit={handleSaveAnnouncement} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Title *</label>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.announcement.titleMax}
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="e.g., PMC 2026 Full-Length Mock Paper Live Now"
              className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Description *
            </label>
            <textarea
              rows={3}
              required
              maxLength={FIELD_LIMITS.announcement.descriptionMax}
              value={annDesc}
              onChange={(e) => setAnnDesc(e.target.value)}
              placeholder="Provide clear academic instructions or update details for students..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Priority Level
              </label>
              <select
                value={annPriority}
                onChange={(e) => setAnnPriority(e.target.value as AnnouncementPriority)}
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="normal">Normal Notice</option>
                <option value="important">Important Update</option>
                <option value="urgent">Urgent Alert</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Target Audience
              </label>
              <select
                value={annTargetAudience}
                onChange={(e) =>
                  setAnnTargetAudience(e.target.value as 'all' | 'mdcat' | 'fsc' | 'mbbs')
                }
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="all">All Students</option>
                <option value="mdcat">MDCAT Aspirants</option>
                <option value="fsc">FSc Students</option>
                <option value="mbbs">MBBS Students</option>
              </select>
            </div>
          </div>

          {/* Direct Portal Book / Mock Test Attachment */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-3">
            <div>
              <label className="block text-xs font-bold text-emerald-950 mb-1.5">
                Link Uploaded Portal Book or Mock Test (Direct One-Tap Open)
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSelectLinkedType('none')}
                  className={`min-h-[34px] rounded-lg px-2 text-[11px] font-bold border transition-colors ${
                    annLinkedType === 'none'
                      ? 'bg-emerald-900 text-white border-emerald-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Custom URL
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectLinkedType('book')}
                  className={`min-h-[34px] inline-flex items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-bold border transition-colors ${
                    annLinkedType === 'book'
                      ? 'bg-emerald-900 text-white border-emerald-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  Portal Book
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectLinkedType('exam')}
                  className={`min-h-[34px] inline-flex items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-bold border transition-colors ${
                    annLinkedType === 'exam'
                      ? 'bg-emerald-900 text-white border-emerald-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  Mock Test
                </button>
              </div>
            </div>

            {annLinkedType === 'book' && (
              <div className="space-y-1.5">
                <select
                  value={annLinkedId}
                  onChange={(e) => handleSelectLinkedResourceId(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-emerald-300 bg-white px-3 text-xs font-semibold text-slate-800"
                >
                  <option value="">Select an uploaded book or notes...</option>
                  {sortedBooks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title} ({b.subject} · {b.category})
                    </option>
                  ))}
                </select>
                {sortedBooks.length === 0 && (
                  <p className="text-[11px] text-amber-800">
                    No books uploaded on the portal yet.
                  </p>
                )}
              </div>
            )}

            {annLinkedType === 'exam' && (
              <div className="space-y-1.5">
                <select
                  value={annLinkedId}
                  onChange={(e) => handleSelectLinkedResourceId(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-emerald-300 bg-white px-3 text-xs font-semibold text-slate-800"
                >
                  <option value="">Select an uploaded mock test...</option>
                  {sortedExams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.title} ({ex.questionCount} MCQs · {ex.timerMinutes} min)
                    </option>
                  ))}
                </select>
                {sortedExams.length === 0 && (
                  <p className="text-[11px] text-amber-800">
                    No mock tests uploaded on the portal yet.
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-slate-700">
                {annLinkedType === 'none'
                  ? 'Website / Portal URL (Optional)'
                  : 'Direct Portal Link (Auto-filled — opens straight inside portal)'}
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  maxLength={1000}
                  value={annLinkUrl}
                  onChange={(e) => setAnnLinkUrl(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
                {annLinkUrl.trim() && (
                  <button
                    type="button"
                    onClick={() => void handleCopyPortalLink()}
                    className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0"
                    title="Copy direct link"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                )}
                {annLinkedType === 'none' && (
                  <button
                    type="button"
                    disabled={fetchingPreview || !annLinkUrl.trim()}
                    onClick={() => void handleFetchAnnPreview()}
                    className="min-h-[38px] rounded-xl border border-emerald-300 bg-white px-3 text-xs font-bold text-emerald-900 hover:bg-emerald-50 disabled:opacity-50 shrink-0"
                  >
                    {fetchingPreview ? 'Loading...' : 'Preview'}
                  </button>
                )}
              </div>
              {annLinkPreview && annLinkedType === 'none' && (
                <LinkPreviewCard linkUrl={annLinkUrl} linkPreview={annLinkPreview} />
              )}
            </div>
          </div>

          {/* Optional Media Attachment & General Expiry */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Attachment Media
              </label>
              <select
                value={annMediaType}
                onChange={(e) => setAnnMediaType(e.target.value as 'none' | 'image' | 'video')}
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
              >
                <option value="none">No Media Attachment</option>
                <option value="image">Image URL</option>
                <option value="video">Video MP4 URL</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Active Until Date &amp; Time
              </label>
              <input
                type="datetime-local"
                value={annExpiresAt}
                onChange={(e) => setAnnExpiresAt(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
              />
            </div>
          </div>

          {annMediaType !== 'none' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {annMediaType === 'image' ? 'Image URL *' : 'Video URL *'}
              </label>
              <input
                type="url"
                required
                maxLength={2000}
                value={annMediaUrl}
                onChange={(e) => setAnnMediaUrl(e.target.value)}
                placeholder="https://..."
                className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          )}

          {/* Visibility & Smart Pop-Up Scheduler */}
          <div className="space-y-3 pt-1">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={annPublished}
                onChange={(e) => setAnnPublished(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-emerald-700"
              />
              Visible on Student Homepage
            </label>

            <label className="flex items-center gap-2 text-sm font-semibold text-amber-900">
              <input
                type="checkbox"
                checked={annIsPopup}
                onChange={(e) => setAnnIsPopup(e.target.checked)}
                className="w-4 h-4 rounded border-amber-400 text-amber-600"
              />
              Publish as Pop-up Alert for Students
            </label>

            {annIsPopup && (
              <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 space-y-3">
                <p className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-600" />
                  Pop-up Appearance Schedule &amp; Frequency
                </p>

                <div className="space-y-1.5">
                  <label className="flex items-start gap-2 cursor-pointer text-xs text-slate-800">
                    <input
                      type="radio"
                      name="popup-mode"
                      checked={annPopupMode === 'once'}
                      onChange={() => {
                        setAnnPopupMode('once');
                        setAnnPopupMaxDisplays(1);
                      }}
                      className="mt-0.5 text-emerald-700"
                    />
                    <span>
                      <strong>Once Immediately After Announcement</strong> — Shows immediately once
                      per student when published, then closes permanently for that viewer.
                    </span>
                  </label>
                  <label className="flex items-start gap-2 cursor-pointer text-xs text-slate-800">
                    <input
                      type="radio"
                      name="popup-mode"
                      checked={annPopupMode === 'until_expiry'}
                      onChange={() => {
                        setAnnPopupMode('until_expiry');
                        if (annPopupMaxDisplays === 1) setAnnPopupMaxDisplays(0);
                      }}
                      className="mt-0.5 text-emerald-700"
                    />
                    <span>
                      <strong>Appear Whenever Viewer Opens App Until Specific Time</strong> — Pops up
                      each time a student opens the app until the end date/time (or max popups).
                    </span>
                  </label>
                </div>

                {/* Number of Popups Control */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-slate-700">
                    How Many Times Should It Pop Up Per Viewer?
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { val: 1, label: '1 Time' },
                      { val: 2, label: '2 Times' },
                      { val: 3, label: '3 Times' },
                      { val: 5, label: '5 Times' },
                      ...(annPopupMode === 'until_expiry'
                        ? [{ val: 0, label: 'Every Open Until End Time' }]
                        : []),
                    ].map((opt) => (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => setAnnPopupMaxDisplays(opt.val)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold border ${
                          annPopupMaxDisplays === opt.val
                            ? 'bg-emerald-900 text-white border-emerald-900'
                            : 'bg-white text-slate-700 border-amber-200 hover:bg-amber-100/50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={annPopupMode === 'until_expiry' ? 0 : 1}
                      max={100}
                      value={annPopupMaxDisplays}
                      onChange={(e) =>
                        setAnnPopupMaxDisplays(
                          Math.max(
                            annPopupMode === 'until_expiry' ? 0 : 1,
                            Math.min(100, Number(e.target.value) || 0)
                          )
                        )
                      }
                      aria-label="Custom popup count"
                      className="w-16 min-h-[28px] rounded-lg border border-amber-300 bg-white px-2 text-xs font-mono-tabular text-center"
                    />
                  </div>
                </div>

                {/* Quick End Time Presets */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-slate-700 flex items-center gap-1">
                    <CalendarClock className="w-3.5 h-3.5 text-amber-700" />
                    Pop-up Stop Date &amp; Time{' '}
                    {annExpiresAt ? `(${annExpiresAt.replace('T', ' ')})` : '(Optional)'}
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: '+6 Hours', hours: 6 },
                      { label: '+24 Hours', hours: 24 },
                      { label: '+3 Days', hours: 72 },
                      { label: '+7 Days', hours: 168 },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => handleApplyQuickExpiry(preset.hours)}
                        className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100/60"
                      >
                        {preset.label}
                      </button>
                    ))}
                    {annExpiresAt && (
                      <button
                        type="button"
                        onClick={() => setAnnExpiresAt('')}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={savingAnn}
            className="w-full min-h-[44px] rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
          >
            {savingAnn
              ? 'Saving...'
              : editingAnn
              ? 'Update Announcement'
              : 'Publish Announcement'}
          </button>
        </form>
      </div>

      {/* Existing Announcements List */}
      <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-slate-900">
          All Announcements ({announcements.length})
        </h2>
        {announcements.length === 0 ? (
          <p className="text-sm text-slate-500 py-6">No announcements published yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {announcements.map((ann) => (
              <li key={ann.id} className="py-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-emerald-800 capitalize">
                      {ann.priority}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={ann.published ? 'text-emerald-700' : 'text-amber-700'}>
                      {ann.published ? 'Published' : 'Draft'}
                    </span>
                    {ann.isPopup && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                          <Repeat className="w-3 h-3" />
                          {ann.popupMode === 'until_expiry'
                            ? ann.popupMaxDisplays && ann.popupMaxDisplays > 0
                              ? `Pop-up (On open · max ${ann.popupMaxDisplays}x)`
                              : 'Pop-up (On every open until end)'
                            : `Pop-up (${ann.popupMaxDisplays || 1}x immediate)`}
                        </span>
                      </>
                    )}
                    {ann.linkedTargetType && ann.linkedTargetType !== 'none' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                          <Link2 className="w-3 h-3" />
                          {ann.linkedTargetType === 'book' ? 'Book: ' : 'Test: '}
                          {ann.linkedTargetTitle || ann.linkedTargetId}
                        </span>
                      </>
                    )}
                    {ann.expiresAt && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[11px] font-mono-tabular text-slate-500">
                          Until {ann.expiresAt.replace('T', ' ')}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular text-slate-500">
                      {formatTimestamp(ann.createdAt)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleEditAnnouncement(ann)}
                      className="text-xs font-semibold text-slate-700 hover:text-emerald-800"
                    >
                      Edit
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeleteAnnouncement(ann)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:text-red-800"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>
                <h3 className="text-sm font-bold text-slate-900">{ann.title}</h3>
                <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                  {ann.description}
                </p>
                {(ann.linkUrl || ann.linkPreview) && ann.linkedTargetType !== 'book' && ann.linkedTargetType !== 'exam' && (
                  <LinkPreviewCard linkUrl={ann.linkUrl} linkPreview={ann.linkPreview} />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
