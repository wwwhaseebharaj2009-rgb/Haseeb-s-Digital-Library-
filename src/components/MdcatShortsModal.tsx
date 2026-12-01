import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Clock,
  CornerDownRight,
  Edit3,
  ExternalLink,
  Flag,
  Image as ImageIcon,
  Link2,
  MessageSquare,
  Mic,
  Plus,
  Send,
  Share2,
  ShieldCheck,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { submitContentReport } from '../lib/communityService';
import {
  addMediaComment,
  deleteMdcatShort,
  deleteMediaComment,
  submitMdcatShort,
  subscribeApprovedShorts,
  subscribeMediaComments,
  subscribeMyShorts,
  toggleShortReaction,
  updateMediaComment,
} from '../lib/ecosystemService';
import {
  COMMUNITY_SUBJECTS,
  detectShortMediaPlatform,
  FIELD_LIMITS,
  formatFileSize,
  REPORT_REASONS,
  validateCommunityMediaFile,
} from '../lib/validation';
import type {
  CommunityProfile,
  EmojiReaction,
  MdcatShortItem,
  MdcatShortMediaType,
  MediaComment,
  ReportReason,
} from '../types/library';
import { EmojiReactionBar } from './EmojiReactionBar';
import { extractYouTubeId } from './VideoUpdatesSection';
import { VoiceNoteRecorder } from './VoiceNoteRecorder';

interface MdcatShortsModalProps {
  open: boolean;
  onClose: () => void;
  currentUserProfile?: CommunityProfile;
}

type ShortComposerType = 'external' | 'image' | 'voice';

export function MdcatShortsModal({
  open,
  onClose,
  currentUserProfile,
}: MdcatShortsModalProps) {
  const { firebaseUser, profile, isOwner, hasPermission } = useAuth();
  const { showToast } = useToast();

  const [shorts, setShorts] = useState<MdcatShortItem[]>([]);
  const [myShorts, setMyShorts] = useState<MdcatShortItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [composerOpen, setComposerOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState<string>(COMMUNITY_SUBJECTS[0]);
  const [mediaType, setMediaType] = useState<ShortComposerType>('external');
  const [videoUrl, setVideoUrl] = useState('');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [uploadPct, setUploadPct] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  // Comments & Report Drawer State
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<MediaComment[]>([]);
  const [commentBody, setCommentBody] = useState('');
  const [replyTarget, setReplyTarget] = useState<{ id: string; name: string } | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editCommentBody, setEditCommentBody] = useState('');
  const [sendingComment, setSendingComment] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ReportReason>(REPORT_REASONS[0]);
  const [reportDetails, setReportDetails] = useState('');
  const [reporting, setReporting] = useState(false);

  const canManageShorts = isOwner || hasPermission('manageShortVideos');
  const canManageComments =
    isOwner || hasPermission('manageShortVideos') || hasPermission('manageStatusComments');

  const effectiveAuthorProfile: CommunityProfile = useMemo(() => {
    if (currentUserProfile && currentUserProfile.uid) return currentUserProfile;
    return {
      uid: firebaseUser?.uid || '',
      displayName: profile?.fullName || firebaseUser?.displayName || 'Student',
      studyTrack: 'MDCAT Aspirant',
      bio: '',
      avatarType: 'icon',
      avatarIcon: 'stethoscope',
      avatarColor: 'emerald',
      avatarUrl: '',
      badge: '',
      allowDirectMessages: true,
      updatedAt: null,
    };
  }, [currentUserProfile, firebaseUser, profile]);

  useEffect(() => {
    if (!open || !firebaseUser) return;
    const unsubApproved = subscribeApprovedShorts(setShorts);
    const unsubMine = subscribeMyShorts(firebaseUser.uid, setMyShorts);
    return () => {
      unsubApproved();
      unsubMine();
    };
  }, [open, firebaseUser]);

  useEffect(() => {
    if (!mediaFile) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(mediaFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [mediaFile]);

  const activeShort = shorts[activeIndex] || null;

  useEffect(() => {
    setCommentsOpen(false);
    setReportOpen(false);
    setReplyTarget(null);
    setEditingCommentId(null);
  }, [activeShort?.id]);

  useEffect(() => {
    if (!open || !commentsOpen || !activeShort) {
      setComments([]);
      return;
    }
    return subscribeMediaComments('short', activeShort.id, setComments);
  }, [open, commentsOpen, activeShort]);

  if (!open) return null;

  const detectedDraft =
    mediaType === 'external' && videoUrl.trim()
      ? detectShortMediaPlatform(videoUrl.trim())
      : null;

  const resolveShortType = (item: MdcatShortItem): MdcatShortMediaType => {
    if (item.mediaType) return item.mediaType;
    if (item.videoUrl.startsWith('data:image/')) return 'image';
    if (item.videoUrl.startsWith('data:audio/')) return 'voice';
    const detected = detectShortMediaPlatform(item.videoUrl);
    if (detected) return detected.platform;
    if (extractYouTubeId(item.videoUrl)) return 'youtube';
    return 'video';
  };

  const handleSelectImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const { validKind, error } = validateCommunityMediaFile(file, 'image');
    if (!validKind || error) {
      showToast('Invalid picture', 'error', error || undefined);
      return;
    }
    setMediaFile(file);
  };

  const handleAttachVoice = (file: File) => {
    const { validKind, error } = validateCommunityMediaFile(file, 'voice');
    if (!validKind || error) {
      showToast('Invalid voice note', 'error', error || undefined);
      return;
    }
    if (file.size > FIELD_LIMITS.communityMedia.maxInlineBytes) {
      showToast(
        'Voice note too large',
        'error',
        'Keep voice Shorts under 550 KB (about 2 minutes).'
      );
      return;
    }
    setMediaFile(file);
  };

  const handleSubmitShort = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || submitting) return;
    if (!title.trim()) {
      showToast('Enter a Short title', 'error');
      return;
    }
    if (mediaType === 'external' && !detectedDraft) {
      showToast(
        'Unsupported Short link',
        'error',
        'Paste a valid YouTube Shorts, TikTok, Instagram Reels, or Facebook Reels link.'
      );
      return;
    }
    if ((mediaType === 'image' || mediaType === 'voice') && !mediaFile) {
      showToast(
        mediaType === 'image' ? 'Select a picture first' : 'Record or pick a voice note first',
        'error'
      );
      return;
    }

    setSubmitting(true);
    setUploadPct(0);
    try {
      await submitMdcatShort({
        authorUid: firebaseUser.uid,
        authorName: profile?.fullName || firebaseUser.displayName || 'Student',
        title: title.trim(),
        subject,
        mediaType,
        videoUrl: mediaType === 'external' ? videoUrl.trim() : '',
        mediaFile: mediaType === 'external' ? null : mediaFile,
        onProgress: setUploadPct,
      });
      showToast(
        'Short submitted for Admin approval',
        'success',
        'All Shorts are reviewed before appearing publicly.'
      );
      setComposerOpen(false);
      setTitle('');
      setVideoUrl('');
      setMediaFile(null);
      setMediaType('external');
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

  const handleAddShortComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShort || !commentBody.trim() || sendingComment || !effectiveAuthorProfile.uid) {
      return;
    }
    setSendingComment(true);
    try {
      await addMediaComment({
        parentType: 'short',
        parentId: activeShort.id,
        author: effectiveAuthorProfile,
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

  const handleShareShort = async (item: MdcatShortItem) => {
    const shareText = `${item.title} (${item.subject}) on Haseeb's Digital Library — MDCAT Blaze`;
    const shareUrl = item.videoUrl.startsWith('http') ? item.videoUrl : window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: item.title, text: shareText, url: shareUrl });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(`${shareText}: ${shareUrl}`);
      showToast('Short link copied to clipboard', 'success');
    } catch {
      showToast('Copy failed', 'error');
    }
  };

  const handleReportShort = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShort || !firebaseUser || reporting) return;
    setReporting(true);
    try {
      await submitContentReport({
        targetType: 'post',
        targetId: activeShort.id,
        targetPreview: `[MDCAT Short] ${activeShort.title} by ${activeShort.authorName}`,
        targetAuthorUid: activeShort.authorUid,
        reportedByUid: firebaseUser.uid,
        reportedByName: effectiveAuthorProfile.displayName,
        reason: reportReason,
        details: reportDetails.trim(),
      });
      showToast('Short reported to moderators', 'success');
      setReportOpen(false);
      setReportDetails('');
    } catch (err) {
      showToast(
        'Report failed',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setReporting(false);
    }
  };

  const activeType = activeShort ? resolveShortType(activeShort) : null;
  const activeDetected = activeShort ? detectShortMediaPlatform(activeShort.videoUrl) : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/95 flex items-center justify-center p-2 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="MDCAT Blaze Shorts"
    >
      <div className="w-full max-w-md h-[92dvh] max-h-[850px] rounded-3xl bg-slate-900 border border-white/15 overflow-hidden flex flex-col shadow-2xl">
        {/* Top Bar */}
        <div className="px-4 py-3 bg-emerald-950 text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Clapperboard className="w-5 h-5 text-amber-300 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="font-display text-sm font-extrabold truncate">
                MDCAT Blaze Shorts
              </h2>
              <p className="text-[11px] text-emerald-200/80 truncate">
                YouTube, TikTok, Instagram, Facebook, pictures &amp; voice tips
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setComposerOpen((v) => !v)}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-emerald-950 hover:bg-amber-300"
            >
              <Plus className="w-3.5 h-3.5" />
              {composerOpen ? 'Feed' : 'Submit'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Shorts"
              className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body: Composer or Vertical Player */}
        {composerOpen ? (
          <div className="flex-1 overflow-y-auto bg-white p-5 space-y-5 text-slate-900">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                Share an external <strong>YouTube / TikTok / Instagram / Facebook Short</strong> link,
                study <strong>Picture</strong>, or <strong>Voice Note</strong>. Direct video file uploads are disabled to protect device storage.
              </span>
            </div>

            <form onSubmit={handleSubmitShort} className="space-y-4">
              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Short Format
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'external', label: 'Video Link', icon: Link2 },
                      { id: 'image', label: 'Picture', icon: ImageIcon },
                      { id: 'voice', label: 'Voice Note', icon: Mic },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = mediaType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setMediaType(opt.id);
                          setMediaFile(null);
                          setVideoUrl('');
                        }}
                        className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition-colors ${
                          active
                            ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Title *
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Krebs Cycle Mnemonic in 45 Seconds"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Subject
                </label>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {COMMUNITY_SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              {mediaType === 'external' && (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    External Short Video Link (YouTube, TikTok, Instagram, Facebook) *
                  </label>
                  <input
                    type="url"
                    required
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="https://youtube.com/shorts/... or TikTok/IG/FB Reel URL"
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  {videoUrl.trim() && (
                    <p
                      className={`text-xs font-bold ${
                        detectedDraft ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {detectedDraft
                        ? `Platform verified: ${detectedDraft.platformLabel}`
                        : 'Link must belong to YouTube, TikTok, Instagram Reels, or Facebook Reels.'}
                    </p>
                  )}
                  {detectedDraft?.thumbnailUrl && (
                    <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-950 aspect-video">
                      <img
                        src={detectedDraft.thumbnailUrl}
                        alt="Short video thumbnail preview"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                </div>
              )}

              {mediaType === 'image' && (
                <div className="space-y-2.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Select Study Diagram / Picture *
                  </label>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={handleSelectImage}
                    className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:bg-emerald-50 file:font-bold file:text-emerald-900"
                  />
                  {previewUrl && mediaFile && (
                    <div className="space-y-1.5">
                      <img
                        src={previewUrl}
                        alt="Short picture preview"
                        className="w-full max-h-56 object-contain rounded-2xl border border-slate-200 bg-slate-50"
                      />
                      <p className="text-[11px] text-slate-500 font-mono-tabular">
                        {mediaFile.name} ({formatFileSize(mediaFile.size)}) · Compressed automatically
                      </p>
                    </div>
                  )}
                </div>
              )}

              {mediaType === 'voice' && (
                <div className="space-y-2.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Record or Pick Voice Note *
                  </label>
                  <VoiceNoteRecorder compact onAttachVoice={handleAttachVoice} />
                  {previewUrl && mediaFile && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-emerald-950">
                        <span className="truncate">{mediaFile.name}</span>
                        <button
                          type="button"
                          onClick={() => setMediaFile(null)}
                          className="text-rose-700 hover:underline shrink-0"
                        >
                          Remove
                        </button>
                      </div>
                      <audio controls src={previewUrl} className="w-full h-10" />
                    </div>
                  )}
                </div>
              )}

              {submitting && uploadPct > 0 && uploadPct < 100 && (
                <p className="text-xs font-bold text-emerald-800 font-mono-tabular">
                  Preparing Short: {uploadPct}%
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[44px] rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
              >
                {submitting ? 'Submitting...' : 'Submit Short for Approval'}
              </button>
            </form>

            {myShorts.length > 0 && (
              <div className="pt-4 border-t border-slate-100 space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  My Submitted Shorts
                </h3>
                <ul className="space-y-2">
                  {myShorts.map((item) => (
                    <li
                      key={item.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 truncate">{item.title}</span>
                        <span
                          className={`font-bold capitalize inline-flex items-center gap-1 ${
                            item.status === 'approved'
                              ? 'text-emerald-700'
                              : item.status === 'rejected'
                              ? 'text-rose-700'
                              : 'text-amber-700'
                          }`}
                        >
                          <Clock className="w-3 h-3" />
                          {item.status === 'pending' ? 'Pending Approval' : item.status}
                        </span>
                      </div>
                      {item.rejectionReason && (
                        <p className="text-rose-700">Reason: {item.rejectionReason}</p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : !activeShort ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-white space-y-4">
            <Clapperboard className="w-12 h-12 text-amber-300/80" />
            <div className="space-y-1">
              <p className="font-display text-lg font-bold">No Approved Shorts Yet</p>
              <p className="text-xs text-slate-300">
                Share a YouTube Short, TikTok, Instagram/Facebook Reel link, diagram picture, or 60-second voice tip!
              </p>
            </div>
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="min-h-[42px] rounded-xl bg-amber-400 px-5 py-2 text-xs font-bold text-emerald-950 hover:bg-amber-300"
            >
              Submit a Short
            </button>
          </div>
        ) : (
          <div className="flex-1 relative flex flex-col bg-black overflow-hidden">
            {/* Stage */}
            <div className="flex-1 flex flex-col overflow-hidden relative">
              {activeDetected ? (
                <div className="flex-1 flex flex-col bg-slate-950">
                  <div className="px-3 py-1.5 bg-slate-900 border-b border-white/10 flex items-center justify-between text-[11px] text-white">
                    <span className="font-bold text-amber-300">{activeDetected.platformLabel}</span>
                    <a
                      href={activeDetected.canonicalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-emerald-300 hover:underline"
                    >
                      Open Original Link
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  {activeDetected.embedUrl ? (
                    <iframe
                      key={activeShort.id}
                      title={activeShort.title}
                      src={activeDetected.embedUrl}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="flex-1 w-full border-0"
                    />
                  ) : (
                    <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-white space-y-3">
                      <Clapperboard className="w-10 h-10 text-amber-300" />
                      <p className="font-display text-base font-bold">{activeShort.title}</p>
                      <a
                        href={activeDetected.canonicalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-emerald-950"
                      >
                        Open on {activeDetected.platformLabel}
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  )}
                </div>
              ) : activeType === 'image' ? (
                <img
                  key={activeShort.id}
                  src={activeShort.videoUrl}
                  alt={activeShort.title}
                  className="w-full h-full object-contain bg-slate-950"
                />
              ) : activeType === 'voice' ? (
                <div className="w-full h-full bg-gradient-to-br from-emerald-950 via-emerald-900 to-slate-950 flex flex-col items-center justify-center p-6 text-center text-white space-y-5">
                  <div className="w-20 h-20 rounded-full bg-amber-400/20 border-2 border-amber-300/70 flex items-center justify-center text-amber-300 shadow-lg">
                    <Volume2 className="w-10 h-10" aria-hidden="true" />
                  </div>
                  <div className="space-y-1.5 max-w-xs">
                    <p className="text-xs font-bold uppercase tracking-wider text-amber-300">
                      Voice Note Short · {activeShort.subject}
                    </p>
                    <h3 className="font-display text-lg font-extrabold leading-snug">
                      {activeShort.title}
                    </h3>
                    <p className="text-xs text-emerald-100/80">
                      Recorded by {activeShort.authorName}
                    </p>
                  </div>
                  <div className="w-full max-w-xs rounded-2xl bg-white/10 backdrop-blur-xs border border-white/15 p-3">
                    <audio
                      key={activeShort.id}
                      src={activeShort.videoUrl}
                      controls
                      autoPlay
                      className="w-full h-11"
                    />
                  </div>
                </div>
              ) : (
                <video
                  key={activeShort.id}
                  src={activeShort.videoUrl}
                  controls
                  autoPlay
                  loop
                  playsInline
                  className="w-full h-full object-contain"
                />
              )}

              {/* Vertical Prev / Next controls */}
              {shorts.length > 1 && (
                <div className="absolute right-3 top-1/2 -translate-y-1/2 flex flex-col gap-2 z-20">
                  <button
                    type="button"
                    disabled={activeIndex === 0}
                    onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                    aria-label="Previous short"
                    className="w-10 h-10 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center disabled:opacity-35"
                  >
                    <ChevronUp className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    disabled={activeIndex >= shorts.length - 1}
                    onClick={() => setActiveIndex((i) => Math.min(shorts.length - 1, i + 1))}
                    aria-label="Next short"
                    className="w-10 h-10 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center disabled:opacity-35"
                  >
                    <ChevronDown className="w-5 h-5" />
                  </button>
                </div>
              )}
            </div>

            {/* Bottom Info, Actions, Comments & Report */}
            <div className="p-3.5 bg-gradient-to-t from-black via-black/95 to-black/80 text-white space-y-2.5 max-h-[48%] overflow-y-auto">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-amber-300 truncate">
                  {activeShort.subject} · by {activeShort.authorName}
                </span>
                <span className="font-mono-tabular text-white/70 shrink-0">
                  {activeIndex + 1} / {shorts.length}
                </span>
              </div>
              <p className="font-display text-sm font-bold">{activeShort.title}</p>

              <div className="flex flex-wrap items-center justify-between gap-2">
                {firebaseUser && (
                  <div className="bg-white/95 rounded-xl px-2 py-0.5 text-slate-900">
                    <EmojiReactionBar
                      reactions={activeShort.reactions}
                      currentUserId={firebaseUser.uid}
                      onToggleEmoji={(emoji: EmojiReaction) =>
                        toggleShortReaction({
                          shortId: activeShort.id,
                          userId: firebaseUser.uid,
                          emoji,
                        })
                      }
                    />
                  </div>
                )}

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCommentsOpen((c) => !c);
                      setReportOpen(false);
                    }}
                    className={`min-h-[34px] inline-flex items-center gap-1 rounded-xl px-2.5 text-xs font-bold ${
                      commentsOpen ? 'bg-amber-400 text-emerald-950' : 'bg-white/15 hover:bg-white/25'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span className="font-mono-tabular">
                      {commentsOpen ? comments.length : activeShort.commentsCount || 0}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShareShort(activeShort)}
                    aria-label="Share Short"
                    className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-xl bg-white/15 hover:bg-white/25"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                  </button>
                  {firebaseUser && activeShort.authorUid !== firebaseUser.uid && (
                    <button
                      type="button"
                      onClick={() => {
                        setReportOpen((r) => !r);
                        setCommentsOpen(false);
                      }}
                      aria-label="Report Short"
                      className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-xl bg-white/15 hover:bg-amber-500/80"
                    >
                      <Flag className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {(canManageShorts || activeShort.authorUid === firebaseUser?.uid) && (
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteMdcatShort(activeShort.id);
                        setActiveIndex(0);
                        showToast('Short removed', 'success');
                      }}
                      aria-label="Delete Short"
                      className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-xl bg-rose-700/85 hover:bg-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {reportOpen && (
                <form
                  onSubmit={handleReportShort}
                  className="rounded-xl bg-white text-slate-900 p-3 space-y-2"
                >
                  <p className="text-xs font-bold text-slate-900">Report this Short</p>
                  <select
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value as ReportReason)}
                    className="w-full min-h-[36px] rounded-lg border border-slate-300 bg-white px-2 text-xs"
                  >
                    {REPORT_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    maxLength={300}
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value)}
                    placeholder="Optional details for moderators..."
                    className="w-full min-h-[34px] rounded-lg border border-slate-300 px-2.5 text-xs"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setReportOpen(false)}
                      className="text-xs font-semibold text-slate-600"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={reporting}
                      className="rounded-lg bg-rose-700 px-3 py-1 text-xs font-bold text-white"
                    >
                      {reporting ? 'Sending...' : 'Submit Report'}
                    </button>
                  </div>
                </form>
              )}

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

                  <div className="max-h-40 overflow-y-auto space-y-2 pr-1">
                    {comments.length === 0 ? (
                      <p className="text-[11px] text-slate-500">No comments yet. Start the discussion!</p>
                    ) : (
                      comments.map((c) => {
                        const isMine = c.authorUid === firebaseUser?.uid;
                        const canDelete = isMine || canManageComments;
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
                                        parentType: 'short',
                                        parentId: activeShort.id,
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
                                      parentType: 'short',
                                      parentId: activeShort.id,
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

                  <form onSubmit={handleAddShortComment} className="flex gap-1.5">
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
        )}
      </div>
    </div>
  );
}
