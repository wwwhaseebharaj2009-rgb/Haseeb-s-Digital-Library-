import { memo, useEffect, useRef, useState } from 'react';
import {
  Award,
  Bookmark,
  BookOpen,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileText,
  Link2,
  MoreVertical,
  Share2,
  Star,
} from 'lucide-react';
import { formatFileSize, formatTimestamp } from '../lib/validation';
import type { BookResource, ReadingProgress } from '../types/library';

interface BookCardProps {
  book: BookResource;
  progress?: ReadingProgress;
  isBookmarked?: boolean;
  compact?: boolean;
  onRead: (book: BookResource) => void;
  onDownload: (book: BookResource) => void;
  onShare: (book: BookResource) => void;
  onToggleBookmark?: (book: BookResource) => void;
  onCopyLink?: (book: BookResource) => void;
  onMarkCompleted?: (book: BookResource) => void;
}

export const BookCard = memo(function BookCard({
  book,
  progress,
  isBookmarked = false,
  compact = false,
  onRead,
  onDownload,
  onShare,
  onToggleBookmark,
  onCopyLink,
  onMarkCompleted,
}: BookCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setImgFailed(false);
  }, [book.coverImageUrl]);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const hasValidCover = Boolean(book.coverImageUrl && !imgFailed);
  const isLink = book.uploadSource === 'link' || book.storagePath === 'external_link';
  const isNotes = book.uploadSource === 'notes' || book.storagePath === 'inline_notes';

  const readLabel =
    progress?.status === 'completed'
      ? 'Review'
      : progress
      ? 'Continue'
      : 'Read';

  const renderThreeDotsMenu = (compactButton = false) => (
    <div ref={menuContainerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setMenuOpen((prev) => !prev)}
        aria-label={`More options for ${book.title}`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        title="More options"
        className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border transition-colors ${
          menuOpen
            ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
            : compactButton
            ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-emerald-400'
            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:border-emerald-400'
        }`}
      >
        <MoreVertical className="w-4 h-4" aria-hidden="true" />
      </button>

      {menuOpen && (
        <div
          role="menu"
          aria-label={`Options for ${book.title}`}
          className="absolute right-0 bottom-full mb-2 w-56 rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl z-40"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              onRead(book);
            }}
            className="w-full min-h-[42px] px-3.5 py-2 text-left text-sm font-medium text-slate-800 hover:bg-emerald-50 hover:text-emerald-950 flex items-center gap-2.5 transition-colors"
          >
            <Eye className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>{progress ? `${readLabel} Resource` : 'Read / Open Reader'}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              onDownload(book);
            }}
            className="w-full min-h-[42px] px-3.5 py-2 text-left text-sm font-medium text-slate-800 hover:bg-emerald-50 hover:text-emerald-950 flex items-center gap-2.5 transition-colors"
          >
            <Download className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>{isNotes ? 'Save Study Notes' : isLink ? 'Open External File' : 'Download PDF'}</span>
          </button>

          {onToggleBookmark && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onToggleBookmark(book);
              }}
              className="w-full min-h-[42px] px-3.5 py-2 text-left text-sm font-medium text-slate-800 hover:bg-emerald-50 hover:text-emerald-950 flex items-center gap-2.5 transition-colors"
            >
              <Bookmark
                className={`w-4 h-4 shrink-0 ${
                  isBookmarked ? 'fill-emerald-700 text-emerald-700' : 'text-emerald-700'
                }`}
                aria-hidden="true"
              />
              <span>{isBookmarked ? 'Remove from Shortcuts' : 'Save to Shortcuts'}</span>
            </button>
          )}

          {onCopyLink && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onCopyLink(book);
              }}
              className="w-full min-h-[42px] px-3.5 py-2 text-left text-sm font-medium text-slate-800 hover:bg-emerald-50 hover:text-emerald-950 flex items-center gap-2.5 transition-colors"
            >
              <Copy className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>Copy Direct Link</span>
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              onShare(book);
            }}
            className="w-full min-h-[42px] px-3.5 py-2 text-left text-sm font-medium text-slate-800 hover:bg-emerald-50 hover:text-emerald-950 flex items-center gap-2.5 transition-colors"
          >
            <Share2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>Share &amp; Earn Badges</span>
          </button>

          {onMarkCompleted && progress?.status !== 'completed' && (
            <>
              <div className="my-1 border-t border-slate-100" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onMarkCompleted(book);
                }}
                className="w-full min-h-[42px] px-3.5 py-2 text-left text-sm font-medium text-emerald-900 hover:bg-emerald-50 flex items-center gap-2.5 transition-colors"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>Mark as Completed</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );

  if (compact) {
    return (
      <article className="group flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs hover:shadow-sm hover:border-emerald-300 transition-all duration-200">
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <div className="w-12 h-14 rounded-xl bg-emerald-950 overflow-hidden shrink-0 flex items-center justify-center text-emerald-200">
            {hasValidCover ? (
              <img
                key={book.coverImageUrl}
                src={book.coverImageUrl}
                alt={`${book.title} cover`}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : isLink ? (
              <Link2 className="w-5 h-5" aria-hidden="true" />
            ) : isNotes ? (
              <FileText className="w-5 h-5" aria-hidden="true" />
            ) : (
              <BookOpen className="w-5 h-5" aria-hidden="true" />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
              <span className="font-semibold text-emerald-800">{book.category}</span>
              <span aria-hidden="true">·</span>
              <span>{book.subject}</span>
              <span aria-hidden="true">·</span>
              <span>{book.resourceType}</span>
              {book.featured && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                    <Star className="w-3 h-3 fill-amber-400 text-amber-500" aria-hidden="true" />
                    Featured
                  </span>
                </>
              )}
              {isBookmarked && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                    <Bookmark className="w-3 h-3 fill-emerald-700 text-emerald-700" aria-hidden="true" />
                    Saved
                  </span>
                </>
              )}
            </div>

            <h3 className="font-display text-base font-bold text-slate-900 leading-snug truncate">
              {book.title}
            </h3>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 font-mono-tabular">
              <span>{formatTimestamp(book.uploadedAt)}</span>
              <span>
                {isLink ? 'Cloud Link' : isNotes ? 'Study Notes' : formatFileSize(book.fileSizeBytes)}
              </span>
              {progress && (
                <span className="font-semibold text-emerald-800">
                  {progress.status === 'completed'
                    ? 'Completed'
                    : `${progress.percentComplete}% read`}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
          <button
            type="button"
            onClick={() => onRead(book)}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 transition-colors"
          >
            <Eye className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{readLabel}</span>
          </button>
          <button
            type="button"
            onClick={() => onDownload(book)}
            aria-label={`Download ${book.title}`}
            title="Download"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 hover:border-emerald-400 transition-colors"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
          </button>
          {renderThreeDotsMenu(true)}
        </div>
      </article>
    );
  }

  return (
    <article className="group flex flex-col rounded-2xl border border-slate-200/90 bg-white shadow-xs hover:shadow-md hover:border-emerald-300 transition-all duration-200">
      {/* Book Cover / Typographic Fallback */}
      <div className="relative aspect-[4/3] w-full rounded-t-2xl bg-emerald-950 overflow-hidden">
        {hasValidCover ? (
          <img
            key={book.coverImageUrl}
            src={book.coverImageUrl}
            alt={`${book.title} cover`}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 p-5 flex flex-col justify-between text-white">
            <div className="flex items-center justify-between text-xs text-emerald-200/90">
              <span className="font-medium truncate max-w-[70%]">{book.subject}</span>
              {isLink ? (
                <Link2 className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
              ) : isNotes ? (
                <FileText className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
              ) : (
                <BookOpen className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
              )}
            </div>
            <div>
              <p className="font-display text-base font-bold leading-snug line-clamp-3 text-white">
                {book.title}
              </p>
              <p className="mt-1.5 text-xs text-emerald-200/80 truncate">{book.category}</p>
            </div>
          </div>
        )}

        {book.featured && (
          <div className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-lg bg-emerald-950/85 backdrop-blur-xs px-2.5 py-1 text-xs font-semibold text-amber-300">
            <Star className="w-3.5 h-3.5 fill-amber-300 text-amber-300" aria-hidden="true" />
            Featured
          </div>
        )}

        {onToggleBookmark && (
          <button
            type="button"
            onClick={() => onToggleBookmark(book)}
            aria-label={
              isBookmarked
                ? `Remove ${book.title} from shortcuts`
                : `Save ${book.title} to shortcuts`
            }
            title={isBookmarked ? 'Saved to shortcuts' : 'Save to shortcuts'}
            className={`absolute top-2.5 right-2.5 min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg backdrop-blur-xs transition-colors ${
              isBookmarked
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-emerald-950/65 text-white/90 hover:bg-emerald-950/90'
            }`}
          >
            <Bookmark
              className={`w-4 h-4 ${isBookmarked ? 'fill-white' : ''}`}
              aria-hidden="true"
            />
          </button>
        )}
      </div>

      {/* Card Content */}
      <div className="flex-1 p-5 flex flex-col">
        {/* Zero-pill quiet inline metadata */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 mb-2">
          <span className="font-semibold text-emerald-800">{book.category}</span>
          <span aria-hidden="true">·</span>
          <span>{book.subject}</span>
          <span aria-hidden="true">·</span>
          <span>{book.resourceType}</span>
        </div>

        <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 leading-snug line-clamp-2">
          {book.title}
        </h3>

        <p className="mt-2 text-sm text-slate-600 leading-relaxed line-clamp-3 flex-1">
          {book.description ||
            'Verified educational study material available for reading and download.'}
        </p>

        {book.contributedByName && (
          <div className="mt-3 flex items-center gap-1.5 text-xs text-emerald-800 font-medium">
            <Award className="w-3.5 h-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
            <span className="truncate">
              Contributed by {book.contributedByName}
              {book.contributedByBadge ? ` · ${book.contributedByBadge}` : ''}
            </span>
          </div>
        )}

        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 font-mono-tabular">
          <span>Uploaded {formatTimestamp(book.uploadedAt)}</span>
          <span>
            {isLink ? 'Cloud Link' : isNotes ? 'Study Notes' : formatFileSize(book.fileSizeBytes)}
          </span>
        </div>

        {progress && (
          <div className="mt-3 space-y-1">
            <div className="flex items-center justify-between text-xs font-mono-tabular">
              <span className="font-semibold text-emerald-800">
                {progress.status === 'completed'
                  ? 'Completed'
                  : progress.totalPages > 1
                  ? `Page ${progress.currentPage} of ${progress.totalPages}`
                  : 'In progress'}
              </span>
              <span className="text-slate-600">{progress.percentComplete}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  progress.status === 'completed' ? 'bg-emerald-600' : 'bg-emerald-800'
                }`}
                style={{ width: `${progress.percentComplete}%` }}
              />
            </div>
          </div>
        )}

        {/* Action Buttons (>= 44px touch targets for Android mobile) */}
        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={() => onRead(book)}
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-800 px-3 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 transition-colors"
          >
            <Eye className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{readLabel}</span>
          </button>
          <button
            type="button"
            onClick={() => onDownload(book)}
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 hover:border-emerald-400 transition-colors"
          >
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Download</span>
          </button>
          {renderThreeDotsMenu(false)}
        </div>
      </div>
    </article>
  );
});
