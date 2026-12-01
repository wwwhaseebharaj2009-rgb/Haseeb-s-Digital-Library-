import {
  AlertTriangle,
  Bell,
  BookOpen,
  CalendarClock,
  ExternalLink,
  FileCheck2,
  Info,
  Sparkles,
  X,
} from 'lucide-react';
import { formatTimestampWithTime, parsePortalDeepLink } from '../lib/validation';
import type { AnnouncementItem } from '../types/library';
import { BrandLogo } from './BrandMark';
import { LinkPreviewCard } from './LinkPreviewCard';

interface PopupAnnouncementModalProps {
  announcement: AnnouncementItem | null;
  onClose: () => void;
  onReadAll: () => void;
  onOpenBook?: (bookId: string) => void;
  onOpenExam?: (examId: string) => void;
}

export function isAnnouncementActive(ann: AnnouncementItem): boolean {
  if (!ann.published) return false;
  if (ann.expiresAt) {
    const expMs = Date.parse(ann.expiresAt);
    if (!Number.isNaN(expMs) && expMs < Date.now()) {
      return false;
    }
  }
  return true;
}

export function PopupAnnouncementModal({
  announcement,
  onClose,
  onReadAll,
  onOpenBook,
  onOpenExam,
}: PopupAnnouncementModalProps) {
  if (!announcement) return null;

  const isUrgent = announcement.priority === 'urgent';
  const isImportant = announcement.priority === 'important';

  const portalLink =
    announcement.linkedTargetType === 'book' && announcement.linkedTargetId
      ? { type: 'book' as const, id: announcement.linkedTargetId }
      : announcement.linkedTargetType === 'exam' && announcement.linkedTargetId
      ? { type: 'exam' as const, id: announcement.linkedTargetId }
      : announcement.linkUrl
      ? parsePortalDeepLink(announcement.linkUrl)
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="popup-announcement-title"
    >
      <div className="bg-white rounded-3xl border border-amber-300/70 max-w-lg w-full overflow-hidden shadow-2xl">
        <div
          className={`px-6 py-4 flex items-center justify-between gap-3 text-white ${
            isUrgent
              ? 'bg-gradient-to-r from-rose-900 via-rose-800 to-amber-700'
              : isImportant
              ? 'bg-gradient-to-r from-emerald-950 via-emerald-900 to-amber-700'
              : 'bg-gradient-to-r from-emerald-950 via-emerald-900 to-emerald-800'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo size="sm" />
            <div className="min-w-0">
              <p className="text-[11px] font-bold tracking-wider text-amber-200 inline-flex items-center gap-1">
                {isUrgent ? (
                  <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                ) : isImportant ? (
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                {isUrgent
                  ? 'URGENT ACADEMIC ALERT'
                  : isImportant
                  ? 'IMPORTANT UPDATE'
                  : 'MDCAT BLAZE ANNOUNCEMENT'}
              </p>
              <p className="text-xs text-emerald-100/90 font-mono-tabular">
                {formatTimestampWithTime(announcement.createdAt)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close announcement popup"
            className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center text-white transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
              Audience:{' '}
              <strong className="text-slate-700 uppercase">
                {announcement.targetAudience || 'all'}
              </strong>
            </span>
            {announcement.expiresAt && (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-0.5">
                <CalendarClock className="w-3 h-3" />
                Active until {announcement.expiresAt.replace('T', ' ')}
              </span>
            )}
          </div>

          <h2
            id="popup-announcement-title"
            className="font-display text-xl font-extrabold text-slate-900 text-balance"
          >
            {announcement.title}
          </h2>

          <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
            {announcement.description}
          </p>

          {announcement.mediaType === 'image' && announcement.mediaUrl && (
            <img
              src={announcement.mediaUrl}
              alt={announcement.title}
              className="w-full max-h-60 object-cover rounded-2xl border border-slate-200"
            />
          )}

          {announcement.mediaType === 'video' && announcement.mediaUrl && (
            <video
              src={announcement.mediaUrl}
              controls
              preload="metadata"
              className="w-full max-h-60 rounded-2xl bg-slate-950"
            />
          )}

          {portalLink ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-800 text-white flex items-center justify-center shrink-0">
                  {portalLink.type === 'book' ? (
                    <BookOpen className="w-4 h-4" />
                  ) : (
                    <FileCheck2 className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-emerald-900 uppercase">
                    {portalLink.type === 'book' ? 'Attached Library Book' : 'Attached Portal Mock Test'}
                  </p>
                  <p className="text-xs font-semibold text-slate-800 truncate">
                    {announcement.linkedTargetTitle ||
                      (portalLink.type === 'book' ? 'Open Study Resource' : 'Attempt Mock Exam')}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            (announcement.linkUrl || announcement.linkPreview) && (
              <LinkPreviewCard
                linkUrl={announcement.linkUrl}
                linkPreview={announcement.linkPreview}
              />
            )
          )}

          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2.5">
            {portalLink?.type === 'book' && onOpenBook && (
              <button
                type="button"
                onClick={() => onOpenBook(portalLink.id)}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-emerald-950 hover:bg-amber-300 transition-colors"
              >
                <BookOpen className="w-3.5 h-3.5" />
                Open Book Now
              </button>
            )}
            {portalLink?.type === 'exam' && onOpenExam && (
              <button
                type="button"
                onClick={() => onOpenExam(portalLink.id)}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-emerald-950 hover:bg-amber-300 transition-colors"
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                Start Mock Test
              </button>
            )}
            {!portalLink && announcement.linkUrl && (
              <a
                href={announcement.linkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-emerald-950 hover:bg-amber-300 transition-colors"
              >
                Open Link
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            )}
            <button
              type="button"
              onClick={onReadAll}
              className="min-h-[42px] inline-flex items-center rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 transition-colors"
            >
              View All Announcements
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] inline-flex items-center rounded-xl bg-emerald-800 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-900 transition-colors"
            >
              Got It
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
