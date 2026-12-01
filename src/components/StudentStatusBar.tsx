import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CornerDownRight,
  Edit3,
  ExternalLink,
  Eye,
  Globe,
  Image as ImageIcon,
  Link2,
  MessageCircle,
  MessageSquare,
  Pause,
  Play,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import {
  addMediaComment,
  createStudentStatus,
  deleteMediaComment,
  deleteStudentStatus,
  markStatusViewed,
  subscribeMediaComments,
  subscribeStatusViewers,
  toggleStatusReaction,
  updateMediaComment,
} from '../lib/ecosystemService';
import {
  detectShortMediaPlatform,
  formatRelativeTime,
  formatTimestampWithTime,
} from '../lib/validation';
import type {
  CommunityProfile,
  EmojiReaction,
  MediaComment,
  StatusViewRecord,
  StudentStatusItem,
} from '../types/library';
import { CommunityAvatar } from './CommunityAvatar';
import { EmojiReactionBar } from './EmojiReactionBar';
import { useToast } from '../contexts/ToastContext';

interface StudentStatusBarProps {
  currentUserProfile: CommunityProfile;
  statuses: StudentStatusItem[];
  isAdmin: boolean;
  canPublishGlobalStatus?: boolean;
  canModerateStatuses?: boolean;
  canViewStatusAnalytics?: boolean;
  canManageStatusComments?: boolean;
  onReplyToAuthor?: (authorUid: string) => void;
}

const STATUS_BG_PRESETS = [
  { id: 'from-emerald-950 via-emerald-800 to-teal-700', label: 'Blaze Emerald' },
  { id: 'from-amber-700 via-amber-600 to-yellow-600', label: 'Royal Gold' },
  { id: 'from-sky-900 via-blue-800 to-indigo-800', label: 'Medical Blue' },
  { id: 'from-rose-900 via-rose-700 to-amber-700', label: 'Exam Focus' },
  { id: 'from-slate-900 via-slate-800 to-emerald-900', label: 'Midnight Study' },
] as const;

const STATUS_DURATION_MS = 6500;

export function StudentStatusBar({
  currentUserProfile,
  statuses,
  isAdmin,
  canPublishGlobalStatus,
  canModerateStatuses,
  canViewStatusAnalytics,
  canManageStatusComments,
  onReplyToAuthor,
}: StudentStatusBarProps) {
  const { showToast } = useToast();

  const allowGlobal = canPublishGlobalStatus ?? isAdmin;
  const allowModerateStatuses = canModerateStatuses ?? isAdmin;
  const allowViewAnalytics = canViewStatusAnalytics ?? isAdmin;
  const allowManageComments = canManageStatusComments ?? isAdmin;

  const [composerOpen, setComposerOpen] = useState(false);
  const [mediaType, setMediaType] = useState<'text' | 'image'>('text');
  const [caption, setCaption] = useState('');
  const [externalVideoUrl, setExternalVideoUrl] = useState('');
  const [isGlobalDraft, setIsGlobalDraft] = useState(false);
  const [bgColor, setBgColor] = useState<string>(STATUS_BG_PRESETS[0].id);
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [uploadPct, setUploadPct] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  // Fullscreen viewer state: grouped by author
  const groupedAuthors = useMemo(() => {
    const map = new Map<
      string,
      {
        authorUid: string;
        authorName: string;
        authorAvatarType?: CommunityProfile['avatarType'];
        authorAvatarIcon?: string;
        authorAvatarColor?: string;
        authorAvatarUrl?: string;
        hasGlobal: boolean;
        items: StudentStatusItem[];
        hasUnseen: boolean;
      }
    >();

    statuses.forEach((item) => {
      const existing = map.get(item.authorUid);
      const isUnseen =
        !item.viewerUids.includes(currentUserProfile.uid) &&
        item.authorUid !== currentUserProfile.uid;
      if (!existing) {
        map.set(item.authorUid, {
          authorUid: item.authorUid,
          authorName: item.authorName,
          authorAvatarType: item.authorAvatarType,
          authorAvatarIcon: item.authorAvatarIcon,
          authorAvatarColor: item.authorAvatarColor,
          authorAvatarUrl: item.authorAvatarUrl,
          hasGlobal: Boolean(item.isGlobal),
          items: [item],
          hasUnseen: isUnseen,
        });
      } else {
        existing.items.push(item);
        if (item.isGlobal) existing.hasGlobal = true;
        if (isUnseen) existing.hasUnseen = true;
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      if (a.hasGlobal !== b.hasGlobal) return a.hasGlobal ? -1 : 1;
      if (a.authorUid === currentUserProfile.uid) return -1;
      if (b.authorUid === currentUserProfile.uid) return 1;
      if (a.hasUnseen !== b.hasUnseen) return a.hasUnseen ? -1 : 1;
      return 0;
    });
  }, [statuses, currentUserProfile.uid]);

  const [viewerState, setViewerState] = useState<{
    authorIndex: number;
    itemIndex: number;
  } | null>(null);
  const [paused, setPaused] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [showViewersList, setShowViewersList] = useState(false);
  const [exactViewers, setExactViewers] = useState<StatusViewRecord[]>([]);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<MediaComment[]>([]);
  const [commentBody, setCommentBody] = useState('');
  const [replyTarget, setReplyTarget] = useState<{ id: string; name: string } | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editCommentBody, setEditCommentBody] = useState('');
  const [sendingComment, setSendingComment] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const activeGroup = viewerState ? groupedAuthors[viewerState.authorIndex] : null;
  const activeItem = activeGroup && viewerState ? activeGroup.items[viewerState.itemIndex] : null;

  const detectedDraftVideo = useMemo(
    () => (externalVideoUrl.trim() ? detectShortMediaPlatform(externalVideoUrl.trim()) : null),
    [externalVideoUrl]
  );

  useEffect(() => {
    if (!mediaFile) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(mediaFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [mediaFile]);

  // Mark status as viewed (with exact viewer name + timestamp)
  useEffect(() => {
    if (!activeItem || !currentUserProfile.uid) return;
    if (activeItem.authorUid !== currentUserProfile.uid) {
      void markStatusViewed(
        activeItem.id,
        currentUserProfile.uid,
        currentUserProfile.displayName
      );
    }
  }, [activeItem, currentUserProfile.uid, currentUserProfile.displayName]);

  // Subscribe exact viewers when viewers list is opened by author or authorized admin
  useEffect(() => {
    if (!activeItem || !showViewersList) {
      setExactViewers([]);
      return;
    }
    if (activeItem.authorUid !== currentUserProfile.uid && !allowViewAnalytics) {
      return;
    }
    return subscribeStatusViewers(activeItem.id, setExactViewers);
  }, [activeItem, showViewersList, currentUserProfile.uid, allowViewAnalytics]);

  // Subscribe threaded status comments when comments drawer is opened
  useEffect(() => {
    if (!activeItem || !commentsOpen) {
      setComments([]);
      return;
    }
    return subscribeMediaComments('status', activeItem.id, setComments);
  }, [activeItem, commentsOpen]);

  const handleStepNext = () => {
    setShowViewersList(false);
    setCommentsOpen(false);
    setReplyTarget(null);
    setEditingCommentId(null);
    setViewerState((prev) => {
      if (!prev) return null;
      const group = groupedAuthors[prev.authorIndex];
      if (!group) return null;
      if (prev.itemIndex + 1 < group.items.length) {
        return { authorIndex: prev.authorIndex, itemIndex: prev.itemIndex + 1 };
      }
      if (prev.authorIndex + 1 < groupedAuthors.length) {
        return { authorIndex: prev.authorIndex + 1, itemIndex: 0 };
      }
      return null;
    });
  };

  const handleStepPrev = () => {
    setShowViewersList(false);
    setCommentsOpen(false);
    setReplyTarget(null);
    setEditingCommentId(null);
    setViewerState((prev) => {
      if (!prev) return null;
      if (prev.itemIndex > 0) {
        return { authorIndex: prev.authorIndex, itemIndex: prev.itemIndex - 1 };
      }
      if (prev.authorIndex > 0) {
        const prevGroup = groupedAuthors[prev.authorIndex - 1];
        return {
          authorIndex: prev.authorIndex - 1,
          itemIndex: Math.max(0, (prevGroup?.items.length || 1) - 1),
        };
      }
      return prev;
    });
  };

  // Auto-progression timer for active status (pauses when reading comments, viewers, or watching video)
  useEffect(() => {
    if (!activeItem || paused || showViewersList || commentsOpen) return;
    if (activeItem.mediaType === 'video' || Boolean(activeItem.externalVideoUrl)) {
      setProgressPct(100);
      return;
    }

    const start = Date.now();
    setProgressPct(0);
    const interval = window.setInterval(() => {
      const elapsed = Date.now() - start;
      const pct = Math.min(100, (elapsed / STATUS_DURATION_MS) * 100);
      setProgressPct(pct);
      if (pct >= 100) {
        window.clearInterval(interval);
        handleStepNext();
      }
    }, 60);

    return () => window.clearInterval(interval);
  });

  const handleCreateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (mediaType === 'text' && !caption.trim() && !externalVideoUrl.trim()) {
      showToast('Write a status update or attach a short video link first', 'error');
      return;
    }
    if (mediaType === 'image' && !mediaFile) {
      showToast('Please select a photo first', 'error');
      return;
    }
    if (externalVideoUrl.trim() && !detectedDraftVideo) {
      showToast(
        'Unsupported video link',
        'error',
        'Paste a valid YouTube, TikTok, Instagram Reel, or Facebook Reel URL.'
      );
      return;
    }

    setSubmitting(true);
    setUploadPct(0);
    try {
      await createStudentStatus({
        author: currentUserProfile,
        mediaType,
        caption: caption.trim(),
        bgColor,
        file: mediaFile,
        isGlobal: allowGlobal && isGlobalDraft,
        externalVideoUrl: externalVideoUrl.trim() || undefined,
        onProgress: setUploadPct,
      });
      showToast(
        allowGlobal && isGlobalDraft
          ? 'Global Broadcast Status published to all students'
          : 'Status posted for 24 hours',
        'success',
        allowGlobal && isGlobalDraft
          ? 'All students can view and receive notifications.'
          : 'Visible to mutual followers.'
      );
      setComposerOpen(false);
      setCaption('');
      setExternalVideoUrl('');
      setIsGlobalDraft(false);
      setMediaFile(null);
      setMediaType('text');
    } catch (err) {
      showToast(
        'Could not publish status',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteActiveStatus = async () => {
    if (!activeItem) return;
    try {
      await deleteStudentStatus(activeItem.id);
      showToast('Status deleted', 'success');
      setViewerState(null);
    } catch (err) {
      showToast(
        'Delete failed',
        'error',
        err instanceof Error ? err.message : undefined
      );
    }
  };

  const handleAddStatusComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeItem || !commentBody.trim() || sendingComment) return;
    setSendingComment(true);
    try {
      await addMediaComment({
        parentType: 'status',
        parentId: activeItem.id,
        author: currentUserProfile,
        body: commentBody.trim(),
        parentCommentId: replyTarget?.id,
        replyToName: replyTarget?.name,
      });
      setCommentBody('');
      setReplyTarget(null);
    } catch (err) {
      showToast(
        'Comment failed',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSendingComment(false);
    }
  };

  const activeExternalVideo = activeItem?.externalVideoUrl
    ? detectShortMediaPlatform(activeItem.externalVideoUrl)
    : null;

  return (
    <section
      aria-label="24-Hour Student Statuses"
      className="rounded-2xl border border-emerald-950/10 bg-white p-4 shadow-2xs space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
            24h Study Statuses
          </h2>
          <p className="text-xs text-slate-500">
            Official global broadcasts &amp; mutual follower updates · Expires automatically in 24 hours
          </p>
        </div>
        <button
          type="button"
          onClick={() => setComposerOpen(true)}
          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-900 transition-colors shrink-0"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          Add Status
        </button>
      </div>

      {/* Horizontal Carousel */}
      <div className="flex items-center gap-3.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setComposerOpen(true)}
          className="flex flex-col items-center gap-1.5 shrink-0 w-16 group"
        >
          <span className="w-14 h-14 rounded-full border-2 border-dashed border-emerald-600 bg-emerald-50 flex items-center justify-center text-emerald-800 group-hover:bg-emerald-100 transition-colors">
            <Plus className="w-6 h-6" aria-hidden="true" />
          </span>
          <span className="text-[11px] font-semibold text-slate-700 truncate w-full text-center">
            Your Status
          </span>
        </button>

        {groupedAuthors.map((group, idx) => (
          <button
            key={group.authorUid}
            type="button"
            onClick={() => {
              setPaused(false);
              setShowViewersList(false);
              setCommentsOpen(false);
              setViewerState({ authorIndex: idx, itemIndex: 0 });
            }}
            className="flex flex-col items-center gap-1.5 shrink-0 w-16 group relative"
          >
            <span
              className={`p-0.5 rounded-full ${
                group.hasGlobal
                  ? 'bg-gradient-to-tr from-amber-500 via-yellow-400 to-emerald-700'
                  : group.hasUnseen
                  ? 'bg-gradient-to-tr from-emerald-600 via-emerald-500 to-amber-400'
                  : 'bg-slate-300'
              }`}
            >
              <span className="block rounded-full bg-white p-0.5">
                <CommunityAvatar
                  name={group.authorName}
                  avatarType={group.authorAvatarType}
                  avatarIcon={group.authorAvatarIcon}
                  avatarColor={group.authorAvatarColor}
                  avatarUrl={group.authorAvatarUrl}
                  size="md"
                />
              </span>
            </span>
            {group.hasGlobal && (
              <span className="absolute -top-1 right-0.5 rounded-full bg-amber-400 text-emerald-950 p-0.5 shadow-xs">
                <Globe className="w-2.5 h-2.5" />
              </span>
            )}
            <span className="text-[11px] font-semibold text-slate-800 truncate w-full text-center">
              {group.authorUid === currentUserProfile.uid ? 'Me' : group.authorName.split(' ')[0]}
            </span>
          </button>
        ))}

        {groupedAuthors.length === 0 && (
          <p className="text-xs text-slate-500 py-2">
            No active statuses yet. Follow classmates mutually or watch for official Global broadcasts.
          </p>
        )}
      </div>

      {/* Create Status Modal */}
      {composerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Create 24-hour status"
        >
          <div className="bg-white rounded-3xl border border-slate-200 max-w-md w-full max-h-[92vh] overflow-y-auto p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Share 24-Hour Study Status
              </h3>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                aria-label="Close status composer"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'text', label: 'Text Card', icon: Type },
                  { id: 'image', label: 'Photo', icon: ImageIcon },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setMediaType(opt.id);
                      setMediaFile(null);
                    }}
                    className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition-colors ${
                      mediaType === opt.id
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleCreateStatus} className="space-y-4">
              {mediaType === 'text' ? (
                <div className="space-y-3">
                  <div
                    className={`rounded-2xl bg-gradient-to-br ${bgColor} p-6 min-h-[150px] flex items-center justify-center text-center text-white`}
                  >
                    <textarea
                      rows={3}
                      maxLength={500}
                      value={caption}
                      onChange={(e) => setCaption(e.target.value)}
                      placeholder="Share a study milestone, formula, or motivational quote..."
                      className="w-full bg-transparent text-center text-base font-bold placeholder:text-white/65 focus:outline-none resize-none"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    {STATUS_BG_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        aria-label={preset.label}
                        onClick={() => setBgColor(preset.id)}
                        className={`w-8 h-8 rounded-full bg-gradient-to-br ${preset.id} border-2 ${
                          bgColor === preset.id ? 'border-slate-900 scale-110' : 'border-white'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={(e) => setMediaFile(e.target.files?.[0] || null)}
                    className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-emerald-50 file:text-emerald-900 hover:file:bg-emerald-100"
                  />
                  {previewUrl && (
                    <img
                      src={previewUrl}
                      alt="Status preview"
                      className="w-full max-h-52 object-cover rounded-2xl border border-slate-200"
                    />
                  )}
                  <input
                    type="text"
                    maxLength={500}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder="Add a caption or emoji (optional)"
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
              )}

              {/* Optional External Short Video Link (zero direct video upload) */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-emerald-700" />
                  Attach Short Video Link (YouTube, TikTok, Instagram, Facebook — optional)
                </label>
                <input
                  type="url"
                  value={externalVideoUrl}
                  onChange={(e) => setExternalVideoUrl(e.target.value)}
                  placeholder="https://youtube.com/shorts/... or TikTok/IG/FB link"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs focus:border-emerald-700 focus:outline-none"
                />
                {externalVideoUrl.trim() && (
                  <p
                    className={`text-[11px] font-semibold ${
                      detectedDraftVideo ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {detectedDraftVideo
                      ? `Detected: ${detectedDraftVideo.platformLabel}`
                      : 'Enter a valid YouTube, TikTok, Instagram Reel, or Facebook Reel URL.'}
                  </p>
                )}
              </div>

              {allowGlobal && (
                <label className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50/70 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isGlobalDraft}
                    onChange={(e) => setIsGlobalDraft(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded text-emerald-800"
                  />
                  <div className="text-xs">
                    <p className="font-bold text-emerald-950 inline-flex items-center gap-1">
                      <Globe className="w-3.5 h-3.5 text-amber-700" />
                      Global Status Broadcast
                    </p>
                    <p className="text-slate-600">
                      Publish to every student across the library and trigger global notification alerts.
                    </p>
                  </div>
                </label>
              )}

              {submitting && uploadPct > 0 && uploadPct < 100 && (
                <p className="text-xs font-semibold text-emerald-800 font-mono-tabular">
                  Uploading media: {uploadPct}%
                </p>
              )}

              <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                  {allowGlobal && isGlobalDraft ? 'All Students' : 'Mutual followers only'}
                </span>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] rounded-xl bg-emerald-800 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
                >
                  {submitting ? 'Sharing...' : 'Post Status'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Fullscreen Status Viewer */}
      {viewerState && activeGroup && activeItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/95 flex items-center justify-center p-2 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`Viewing status by ${activeGroup.authorName}`}
          onTouchStart={(e) => {
            touchStartX.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null) return;
            const delta = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
            touchStartX.current = null;
            if (delta < -50) handleStepNext();
            else if (delta > 50) handleStepPrev();
          }}
        >
          <div className="relative w-full max-w-md h-[90vh] max-h-[820px] rounded-3xl overflow-hidden bg-slate-900 border border-white/10 flex flex-col shadow-2xl">
            {/* Progress segments & Header */}
            <div className="z-20 p-3 space-y-2.5 bg-gradient-to-b from-black/85 to-black/35">
              <div className="flex items-center gap-1">
                {activeGroup.items.map((it, idx) => (
                  <div key={it.id} className="h-1 flex-1 rounded-full bg-white/25 overflow-hidden">
                    <div
                      className="h-full bg-amber-300 transition-all duration-75"
                      style={{
                        width:
                          idx < viewerState.itemIndex
                            ? '100%'
                            : idx === viewerState.itemIndex
                            ? activeItem.mediaType === 'video' || Boolean(activeItem.externalVideoUrl)
                              ? '100%'
                              : `${progressPct}%`
                            : '0%',
                      }}
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2 text-white">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CommunityAvatar
                    name={activeGroup.authorName}
                    avatarType={activeGroup.authorAvatarType}
                    avatarIcon={activeGroup.authorAvatarIcon}
                    avatarColor={activeGroup.authorAvatarColor}
                    avatarUrl={activeGroup.authorAvatarUrl}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-bold truncate">{activeGroup.authorName}</p>
                      {activeItem.isGlobal && (
                        <span className="rounded-md bg-amber-400 text-emerald-950 px-1.5 py-0.5 text-[10px] font-extrabold shrink-0">
                          Global
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-white/75">{formatRelativeTime(activeItem.createdAt)}</p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPaused((p) => !p)}
                    aria-label={paused ? 'Resume status' : 'Pause status'}
                    className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
                  >
                    {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                  </button>
                  {(activeItem.authorUid === currentUserProfile.uid || allowModerateStatuses) && (
                    <button
                      type="button"
                      onClick={handleDeleteActiveStatus}
                      aria-label="Delete status"
                      className="w-9 h-9 rounded-full bg-rose-600/80 hover:bg-rose-600 flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setViewerState(null)}
                    aria-label="Close status viewer"
                    className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Content stage */}
            <div className="flex-1 flex items-center justify-center relative overflow-hidden">
              {activeExternalVideo && activeItem.mediaType !== 'image' ? (
                <div className="w-full h-full flex flex-col bg-black">
                  <div className="px-3 py-1.5 bg-emerald-950/90 text-white flex items-center justify-between text-[11px]">
                    <span className="font-bold text-amber-300">
                      {activeExternalVideo.platformLabel}
                    </span>
                    <a
                      href={activeExternalVideo.canonicalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-white hover:underline"
                    >
                      Open Original Link
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  {activeExternalVideo.embedUrl ? (
                    <iframe
                      title={activeItem.caption || 'External Status Video'}
                      src={activeExternalVideo.embedUrl}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="flex-1 w-full border-0"
                    />
                  ) : (
                    <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-white space-y-3">
                      <p className="text-sm font-bold">{activeItem.caption || activeExternalVideo.platformLabel}</p>
                      <a
                        href={activeExternalVideo.canonicalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-emerald-950"
                      >
                        Watch on {activeExternalVideo.platformLabel}
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  )}
                </div>
              ) : activeItem.mediaType === 'text' ? (
                <div
                  className={`w-full h-full bg-gradient-to-br ${
                    activeItem.bgColor || STATUS_BG_PRESETS[0].id
                  } flex items-center justify-center p-8 text-center text-white`}
                >
                  <p className="font-display text-xl sm:text-2xl font-extrabold leading-relaxed break-words">
                    {activeItem.caption}
                  </p>
                </div>
              ) : activeItem.mediaType === 'image' ? (
                <img
                  src={activeItem.mediaUrl}
                  alt={activeItem.caption || activeGroup.authorName}
                  className="w-full h-full object-contain bg-black"
                />
              ) : (
                <video
                  src={activeItem.mediaUrl}
                  controls
                  autoPlay
                  playsInline
                  onEnded={handleStepNext}
                  className="w-full h-full object-contain bg-black"
                />
              )}

              {/* Prev / Next Navigation Buttons */}
              <button
                type="button"
                onClick={handleStepPrev}
                aria-label="Previous status"
                className="absolute left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/45 hover:bg-black/70 text-white flex items-center justify-center"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={handleStepNext}
                aria-label="Next status"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/45 hover:bg-black/70 text-white flex items-center justify-center"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            {/* Footer: Caption + External link + Reactions + Viewers + Comments + Reply */}
            <div className="p-3.5 bg-gradient-to-t from-black via-black/90 to-black/75 text-white space-y-2.5 max-h-[48%] overflow-y-auto">
              {activeItem.mediaType !== 'text' && activeItem.caption && (
                <p className="text-xs sm:text-sm text-center font-medium text-white/95">
                  {activeItem.caption}
                </p>
              )}

              {activeExternalVideo && activeItem.mediaType === 'image' && (
                <div className="flex justify-center">
                  <a
                    href={activeExternalVideo.canonicalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-emerald-950"
                  >
                    Watch {activeExternalVideo.platformLabel}
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="bg-white/95 rounded-xl px-2 py-0.5 text-slate-900">
                  <EmojiReactionBar
                    reactions={activeItem.reactions}
                    currentUserId={currentUserProfile.uid}
                    onToggleEmoji={(emoji: EmojiReaction) =>
                      toggleStatusReaction({
                        statusId: activeItem.id,
                        userId: currentUserProfile.uid,
                        emoji,
                      })
                    }
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCommentsOpen((c) => !c);
                      setShowViewersList(false);
                    }}
                    className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold ${
                      commentsOpen ? 'bg-amber-400 text-emerald-950' : 'bg-white/15 hover:bg-white/25'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span className="font-mono-tabular">
                      {commentsOpen ? comments.length : activeItem.commentsCount || 0}
                    </span>
                  </button>

                  {(activeItem.authorUid === currentUserProfile.uid || allowViewAnalytics) && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowViewersList((v) => !v);
                        setCommentsOpen(false);
                      }}
                      className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold ${
                        showViewersList ? 'bg-amber-400 text-emerald-950' : 'bg-white/15 hover:bg-white/25'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span className="font-mono-tabular">{activeItem.viewerUids.length}</span>
                    </button>
                  )}

                  {activeItem.authorUid !== currentUserProfile.uid && onReplyToAuthor && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetUid = activeItem.authorUid;
                        setViewerState(null);
                        onReplyToAuthor(targetUid);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      DM
                    </button>
                  )}
                </div>
              </div>

              {/* Exact Status Viewers List */}
              {showViewersList && (
                <div className="rounded-xl bg-white/10 p-2.5 text-xs text-white/95 space-y-1.5">
                  <p className="font-bold text-amber-300">
                    Seen by {Math.max(exactViewers.length, activeItem.viewerUids.length)} student
                    {Math.max(exactViewers.length, activeItem.viewerUids.length) === 1 ? '' : 's'}
                  </p>
                  {exactViewers.length > 0 && (
                    <div className="max-h-28 overflow-y-auto space-y-1">
                      {exactViewers.map((v) => (
                        <div key={v.viewerUid} className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold truncate">{v.viewerName}</span>
                          <span className="font-mono-tabular text-white/70 shrink-0">
                            {v.viewedAt
                              ? formatTimestampWithTime(v.viewedAt)
                              : new Date(v.viewedAtMs).toLocaleTimeString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Status Comments & Replies */}
              {commentsOpen && (
                <div className="rounded-xl bg-white text-slate-900 p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                    <span>Comments &amp; Replies ({comments.length})</span>
                    <button
                      type="button"
                      onClick={() => setCommentsOpen(false)}
                      className="text-slate-500 hover:text-slate-900"
                    >
                      Close
                    </button>
                  </div>

                  <div className="max-h-36 overflow-y-auto space-y-2 pr-1">
                    {comments.length === 0 ? (
                      <p className="text-[11px] text-slate-500">No comments yet. Be the first to reply.</p>
                    ) : (
                      comments.map((c) => {
                        const isMine = c.authorUid === currentUserProfile.uid;
                        const canDelete = isMine || allowManageComments;
                        const isEditing = editingCommentId === c.id;
                        return (
                          <div
                            key={c.id}
                            className={`rounded-xl border border-slate-100 bg-slate-50 p-2 text-xs ${
                              c.parentCommentId ? 'ml-4' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-900 truncate">{c.authorName}</span>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setReplyTarget({ id: c.id, name: c.authorName })}
                                  className="text-[10px] font-semibold text-emerald-800 hover:underline"
                                >
                                  Reply
                                </button>
                                {isMine && !isEditing && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingCommentId(c.id);
                                      setEditCommentBody(c.body);
                                    }}
                                    aria-label="Edit comment"
                                    className="p-0.5 text-slate-500 hover:text-slate-800"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                  </button>
                                )}
                                {canDelete && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void deleteMediaComment({
                                        parentType: 'status',
                                        parentId: activeItem.id,
                                        commentId: c.id,
                                      })
                                    }
                                    aria-label="Delete comment"
                                    className="p-0.5 text-rose-600 hover:text-rose-700"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                            {c.replyToName && (
                              <p className="text-[10px] text-emerald-700 inline-flex items-center gap-0.5">
                                <CornerDownRight className="w-2.5 h-2.5" />
                                Replying to {c.replyToName}
                              </p>
                            )}
                            {isEditing ? (
                              <div className="flex gap-1.5 mt-1">
                                <input
                                  type="text"
                                  value={editCommentBody}
                                  onChange={(e) => setEditCommentBody(e.target.value)}
                                  className="flex-1 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!editCommentBody.trim()) return;
                                    await updateMediaComment({
                                      parentType: 'status',
                                      parentId: activeItem.id,
                                      commentId: c.id,
                                      body: editCommentBody.trim(),
                                    });
                                    setEditingCommentId(null);
                                  }}
                                  className="rounded-lg bg-emerald-800 px-2 text-[11px] font-bold text-white"
                                >
                                  Save
                                </button>
                              </div>
                            ) : (
                              <p className="text-slate-700 mt-0.5 break-words">{c.body}</p>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {replyTarget && (
                    <div className="flex items-center justify-between text-[11px] bg-emerald-50 text-emerald-900 rounded-lg px-2 py-1">
                      <span>Replying to {replyTarget.name}</span>
                      <button type="button" onClick={() => setReplyTarget(null)} className="font-bold">
                        Cancel
                      </button>
                    </div>
                  )}

                  <form onSubmit={handleAddStatusComment} className="flex gap-1.5">
                    <input
                      type="text"
                      maxLength={1200}
                      value={commentBody}
                      onChange={(e) => setCommentBody(e.target.value)}
                      placeholder="Write a comment or reply..."
                      className="flex-1 min-h-[36px] rounded-xl border border-slate-300 px-2.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={sendingComment || !commentBody.trim()}
                      className="min-h-[36px] rounded-xl bg-emerald-800 px-3 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
