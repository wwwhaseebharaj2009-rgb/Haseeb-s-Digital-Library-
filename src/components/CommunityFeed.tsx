import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BarChart2,
  BookmarkCheck,
  CheckCircle2,
  CornerDownRight,
  Edit3,
  ExternalLink,
  EyeOff,
  FileText,
  Flag,
  HelpCircle,
  Heart,
  Image as ImageIcon,
  Lightbulb,
  Link2,
  MessageSquare,
  Mic,
  Paperclip,
  Pin,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { usePresence } from '../contexts/PresenceContext';
import { useToast } from '../contexts/ToastContext';
import {
  addPostComment,
  castPollVote,
  createCommunityPost,
  deleteCommunityPost,
  deletePostComment,
  subscribePostComments,
  submitQuizAnswer,
  toggleAcceptedAnswer,
  toggleCommentReaction,
  togglePinCommunityPost,
  togglePostReaction,
  updateCommunityPost,
  uploadCommunityAttachment,
} from '../lib/communityService';
import {
  COMMUNITY_SUBJECTS,
  detectShortMediaPlatform,
  FIELD_LIMITS,
  formatFileSize,
  formatRelativeTime,
  isLowMemoryDevice,
  validateCommunityMediaFile,
  validateExternalPdfUrl,
} from '../lib/validation';
import { canViewStudentProfile } from '../lib/callAndLectureService';
import type {
  CommunityAttachmentType,
  CommunityComment,
  CommunityPollVote,
  CommunityPost,
  CommunityPostKind,
  CommunityProfile,
  CommunityQuizAttempt,
  CommunityReaction,
  EcosystemSettings,
  ReactionType,
  ShortVideoPlatform,
  StudentStatusItem,
} from '../types/library';
import { AttachmentPreview } from './AttachmentPreview';
import { CommunityAvatar } from './CommunityAvatar';
import { CommunityProfileInspectorModal } from './CommunityProfileInspectorModal';
import { EmojiReactionBar } from './EmojiReactionBar';
import type { ReportTargetPayload } from './ReportModal';
import { VoiceNoteRecorder } from './VoiceNoteRecorder';

export interface CommunityFeedProps {
  currentUserProfile: CommunityProfile;
  isAdmin: boolean;
  canModeratePosts?: boolean;
  canModerateStatuses?: boolean;
  ecosystemSettings?: EcosystemSettings | null;
  statuses?: StudentStatusItem[];
  posts: CommunityPost[];
  profilesMap: Map<string, CommunityProfile>;
  myReactionsMap: Map<string, CommunityReaction>;
  myPollVotesMap: Map<string, CommunityPollVote>;
  myQuizAttemptsMap: Map<string, CommunityQuizAttempt>;
  hasMorePosts: boolean;
  onLoadMorePosts: () => void;
  onOpenDmWithUser: (target: CommunityProfile) => void;
  onReportContent: (target: ReportTargetPayload) => void;
}

const POST_KIND_LABELS: Record<CommunityPostKind, string> = {
  post: 'Discussion',
  question: 'Question',
  poll: 'Poll',
  quiz: 'MCQ Quiz',
  resource: 'Study Resource',
};

const REACTION_OPTIONS: { type: ReactionType; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { type: 'like', label: 'Like', icon: Heart },
  { type: 'helpful', label: 'Helpful', icon: Award },
  { type: 'insightful', label: 'Insightful', icon: Lightbulb },
  { type: 'celebrate', label: 'Celebrate', icon: Sparkles },
];

interface PostCommentsDrawerProps {
  post: CommunityPost;
  currentUserProfile: CommunityProfile;
  isAdmin: boolean;
  profilesMap: Map<string, CommunityProfile>;
  onReportContent: (target: ReportTargetPayload) => void;
}

function PostCommentsDrawer({
  post,
  currentUserProfile,
  isAdmin,
  profilesMap,
  onReportContent,
}: PostCommentsDrawerProps) {
  const { showToast } = useToast();
  const [comments, setComments] = useState<CommunityComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [commentText, setCommentText] = useState('');
  const [replyTarget, setReplyTarget] = useState<{ id: string; name: string } | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    setLoading(true);
    const unsub = subscribePostComments(post.id, (items) => {
      setComments(items);
      setLoading(false);
    });
    return () => unsub();
  }, [post.id]);

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = commentText.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await addPostComment({
        post,
        author: currentUserProfile,
        body: text,
        parentCommentId: replyTarget?.id || '',
        replyToName: replyTarget?.name || '',
      });
      setCommentText('');
      setReplyTarget(null);
      showToast('Comment posted', 'success');
    } catch (error) {
      showToast(
        'Could not post reply',
        'error',
        error instanceof Error ? error.message : undefined
      );
    } finally {
      setSending(false);
    }
  };

  const handleDeleteComment = async (comment: CommunityComment) => {
    try {
      await deletePostComment(post, comment);
      showToast('Reply removed', 'success');
    } catch (error) {
      showToast(
        'Could not remove reply',
        'error',
        error instanceof Error ? error.message : undefined
      );
    }
  };

  const handleToggleAccepted = async (comment: CommunityComment) => {
    try {
      await toggleAcceptedAnswer(post.id, comment);
    } catch (error) {
      showToast(
        'Update failed',
        'error',
        error instanceof Error ? error.message : undefined
      );
    }
  };

  const canMarkBestAnswer =
    post.postKind === 'question' &&
    (post.authorUid === currentUserProfile.uid || isAdmin);

  return (
    <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
      {loading ? (
        <p className="text-xs text-slate-500">Loading discussion...</p>
      ) : comments.length === 0 ? (
        <p className="text-xs text-slate-500">No comments yet. Start the discussion below.</p>
      ) : (
        <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
          {comments.map((c) => {
            const liveProfile = profilesMap.get(c.authorUid);
            const authorName = liveProfile?.displayName || c.authorName;
            const isReply = Boolean(c.parentCommentId);
            const canDelete = c.authorUid === currentUserProfile.uid || isAdmin;

            return (
              <div
                key={c.id}
                className={`rounded-2xl border p-3 text-sm ${
                  c.isAcceptedAnswer
                    ? 'border-emerald-300 bg-emerald-50/70'
                    : 'border-slate-100 bg-slate-50/70'
                } ${isReply ? 'ml-5 sm:ml-7' : ''}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <CommunityAvatar
                      name={authorName}
                      avatarType={liveProfile?.avatarType ?? c.authorAvatarType}
                      avatarIcon={liveProfile?.avatarIcon ?? c.authorAvatarIcon}
                      avatarColor={liveProfile?.avatarColor ?? c.authorAvatarColor}
                      avatarUrl={liveProfile?.avatarUrl ?? c.authorAvatarUrl}
                      size="xs"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="font-semibold text-slate-900 truncate">
                          {authorName}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500">
                          {formatRelativeTime(c.createdAt)}
                        </span>
                        {c.isAcceptedAnswer && (
                          <>
                            <span className="text-slate-400">·</span>
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                              <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                              Best Answer
                            </span>
                          </>
                        )}
                      </div>
                      {c.replyToName && (
                        <p className="text-[11px] text-emerald-700 inline-flex items-center gap-1">
                          <CornerDownRight className="w-3 h-3" aria-hidden="true" />
                          Replying to {c.replyToName}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setReplyTarget({ id: c.id, name: authorName })}
                      className="px-2 py-1 text-[11px] font-semibold text-slate-600 hover:text-emerald-800 rounded-lg hover:bg-white"
                    >
                      Reply
                    </button>
                    {canMarkBestAnswer && (
                      <button
                        type="button"
                        onClick={() => handleToggleAccepted(c)}
                        className="px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 rounded-lg"
                      >
                        {c.isAcceptedAnswer ? 'Unmark' : 'Mark Best'}
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeleteComment(c)}
                        aria-label="Delete comment"
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {c.authorUid !== currentUserProfile.uid && (
                      <button
                        type="button"
                        onClick={() =>
                          onReportContent({
                            targetType: 'comment',
                            targetId: c.id,
                            parentId: post.id,
                            targetPreview: `${authorName}: ${c.body}`,
                            targetAuthorUid: c.authorUid,
                          })
                        }
                        aria-label="Report comment"
                        className="p-1.5 text-slate-400 hover:text-amber-700 rounded-lg"
                      >
                        <Flag className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <p className="mt-1.5 text-sm text-slate-700 whitespace-pre-wrap break-words leading-relaxed">
                  {c.body}
                </p>

                <EmojiReactionBar
                  reactions={c.reactions}
                  currentUserId={currentUserProfile.uid}
                  onToggleEmoji={async (emoji) => {
                    try {
                      await toggleCommentReaction({
                        postId: post.id,
                        commentId: c.id,
                        userId: currentUserProfile.uid,
                        emoji,
                      });
                    } catch (err) {
                      showToast(
                        'Could not react',
                        'error',
                        err instanceof Error ? err.message : undefined
                      );
                    }
                  }}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Reply / Comment Form */}
      <form onSubmit={handleSubmitComment} className="space-y-2">
        {replyTarget && (
          <div className="flex items-center justify-between text-xs text-emerald-900 bg-emerald-50 rounded-xl px-3 py-1.5">
            <span>Replying to {replyTarget.name}</span>
            <button
              type="button"
              onClick={() => setReplyTarget(null)}
              className="font-semibold hover:underline"
            >
              Cancel
            </button>
          </div>
        )}
        <div className="flex items-center gap-2">
          <input
            type="text"
            maxLength={FIELD_LIMITS.communityComment.bodyMax}
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder={
              post.postKind === 'question'
                ? 'Write your answer or explanation...'
                : 'Add a supportive comment or reply...'
            }
            className="flex-1 min-h-[42px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !commentText.trim()}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            {sending ? 'Sending...' : 'Send'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function CommunityFeed({
  currentUserProfile,
  isAdmin,
  canModeratePosts,
  canModerateStatuses,
  ecosystemSettings = null,
  statuses,
  posts,
  profilesMap,
  myReactionsMap,
  myPollVotesMap,
  myQuizAttemptsMap,
  hasMorePosts,
  onLoadMorePosts,
  onOpenDmWithUser,
  onReportContent,
}: CommunityFeedProps) {
  const { showToast } = useToast();
  const effectiveModeratePosts = canModeratePosts ?? isAdmin;
  const effectiveModerateStatuses = canModerateStatuses ?? effectiveModeratePosts;
  const {
    isFollowing,
    isFollower,
    isMutualFollow,
    togglingFollowUid,
    toggleFollow,
    getPresenceInfo,
  } = usePresence();

  // Composer State
  const [composerKind, setComposerKind] = useState<CommunityPostKind>('post');
  const [postAsAnonymous, setPostAsAnonymous] = useState(false);
  const [subject, setSubject] = useState<string>(COMMUNITY_SUBJECTS[0]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [quizQuestion, setQuizQuestion] = useState('');
  const [quizOptions, setQuizOptions] = useState<string[]>(['', '', '', '']);
  const [quizCorrectIndex, setQuizCorrectIndex] = useState(0);
  const [quizExplanation, setQuizExplanation] = useState('');

  // Media Attachment State
  const [attachedFile, setAttachedFile] = useState<{
    file: File;
    kind: 'image' | 'voice' | 'video' | 'document';
  } | null>(null);
  const [attachedLink, setAttachedLink] = useState<{ url: string; name: string } | null>(null);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrlDraft, setLinkUrlDraft] = useState('');
  const [linkNameDraft, setLinkNameDraft] = useState('');
  const [showVoiceStudio, setShowVoiceStudio] = useState(false);
  const [uploadPercent, setUploadPercent] = useState<number>(0);
  const [posting, setPosting] = useState(false);
  const [busyActionPostId, setBusyActionPostId] = useState<string | null>(null);
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [inspectedAuthor, setInspectedAuthor] = useState<CommunityProfile | null>(null);
  const cancelUploadRef = useRef<(() => void) | null>(null);
  const lowMemDevice = isLowMemoryDevice();

  const blockedSet = useMemo(
    () => new Set(currentUserProfile.blockedUids || []),
    [currentUserProfile.blockedUids]
  );

  // Filter & Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [filterKind, setFilterKind] = useState<'ALL' | CommunityPostKind>('ALL');
  const [filterSubject, setFilterSubject] = useState<string>('ALL');

  // Expanded Comments & Editing State
  const [expandedCommentPostIds, setExpandedCommentPostIds] = useState<Set<string>>(
    () => new Set()
  );
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editSubject, setEditSubject] = useState('MDCAT Prep');
  const [savingEdit, setSavingEdit] = useState(false);

  const handleSelectAttachment = (
    e: React.ChangeEvent<HTMLInputElement>,
    expectedKind?: 'image' | 'voice' | 'video' | 'document'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const { validKind, error } = validateCommunityMediaFile(file, expectedKind);
    if (!validKind || error) {
      showToast('Unsupported attachment', 'error', error || undefined);
      return;
    }
    setAttachedFile({ file, kind: validKind });
    setAttachedLink(null);
    setShowLinkInput(false);
    setShowVoiceStudio(false);
  };

  const handleAttachDriveLink = () => {
    const cleanUrl = linkUrlDraft.trim();
    const err = validateExternalPdfUrl(cleanUrl);
    if (err) {
      showToast('Invalid document link', 'error', err);
      return;
    }
    const label = linkNameDraft.trim() || 'Shared Cloud Document';
    setAttachedLink({
      url: cleanUrl,
      name: label.slice(0, FIELD_LIMITS.communityPost.attachmentNameMax),
    });
    setAttachedFile(null);
    setShowVoiceStudio(false);
    setShowLinkInput(false);
    setLinkUrlDraft('');
    setLinkNameDraft('');
  };

  const resetComposer = () => {
    setTitle('');
    setBody('');
    setPostAsAnonymous(false);
    setPollQuestion('');
    setPollOptions(['', '']);
    setQuizQuestion('');
    setQuizOptions(['', '', '', '']);
    setQuizCorrectIndex(0);
    setQuizExplanation('');
    setAttachedFile(null);
    setAttachedLink(null);
    setShowLinkInput(false);
    setLinkUrlDraft('');
    setLinkNameDraft('');
    setShowVoiceStudio(false);
    setUploadPercent(0);
    cancelUploadRef.current = null;
  };

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (posting) return;

    const cleanBody = body.trim();
    const cleanTitle = title.trim();

    if (composerKind === 'poll') {
      const cleanPollQ = pollQuestion.trim();
      const validPollOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
      if (!cleanPollQ || validPollOpts.length < 2) {
        showToast(
          'Incomplete poll',
          'error',
          'Enter a poll question and at least 2 options.'
        );
        return;
      }
    } else if (composerKind === 'quiz') {
      const cleanQuizQ = quizQuestion.trim();
      const validQuizOpts = quizOptions.map((o) => o.trim()).filter(Boolean);
      if (!cleanQuizQ || validQuizOpts.length < 2) {
        showToast(
          'Incomplete MCQ quiz',
          'error',
          'Enter the question stem and at least 2 answer choices.'
        );
        return;
      }
      if (quizCorrectIndex >= validQuizOpts.length) {
        showToast('Select valid answer', 'error', 'Pick one of the non-empty MCQ options as correct.');
        return;
      }
    } else if (!cleanBody && !cleanTitle && !attachedFile && !attachedLink) {
      showToast(
        'Empty post',
        'error',
        'Write a message, ask a question, or attach a voice note, photo, document, or Drive/YouTube link.'
      );
      return;
    }

    setPosting(true);
    setUploadPercent(0);
    try {
      let attachmentMeta:
        | {
            attachmentType: CommunityAttachmentType;
            attachmentUrl: string;
            attachmentStoragePath: string;
            attachmentName: string;
            attachmentMimeType: string;
            attachmentSizeBytes: number;
          }
        | undefined;
      let externalVideoMeta:
        | {
            externalVideoUrl: string;
            externalPlatform: ShortVideoPlatform;
          }
        | undefined;

      if (attachedLink) {
        const detectedVideo = detectShortMediaPlatform(attachedLink.url);
        if (detectedVideo) {
          externalVideoMeta = {
            externalVideoUrl: detectedVideo.canonicalUrl,
            externalPlatform: detectedVideo.platform,
          };
        } else {
          attachmentMeta = {
            attachmentType: 'document',
            attachmentUrl: attachedLink.url,
            attachmentStoragePath: 'external_link',
            attachmentName: attachedLink.name,
            attachmentMimeType: 'application/pdf',
            attachmentSizeBytes: 0,
          };
        }
      } else if (attachedFile) {
        attachmentMeta = await uploadCommunityAttachment({
          file: attachedFile.file,
          kind: attachedFile.kind,
          userId: currentUserProfile.uid,
          onProgress: (pct) => setUploadPercent(pct),
          onCancelReady: (cancelFn) => {
            cancelUploadRef.current = cancelFn;
          },
        });
      }

      const resolvedTitle =
        cleanTitle ||
        (externalVideoMeta &&
        attachedLink?.name &&
        attachedLink.name !== 'Shared Cloud Document'
          ? attachedLink.name
          : '');

      await createCommunityPost({
        author: currentUserProfile,
        postKind: composerKind,
        subject,
        title: resolvedTitle,
        body: cleanBody,
        isAnonymous: postAsAnonymous,
        ...(attachmentMeta || {}),
        ...(externalVideoMeta || {}),
        pollQuestion: composerKind === 'poll' ? pollQuestion : '',
        pollOptions: composerKind === 'poll' ? pollOptions : [],
        quizQuestion: composerKind === 'quiz' ? quizQuestion : '',
        quizOptions: composerKind === 'quiz' ? quizOptions : [],
        quizCorrectIndex: composerKind === 'quiz' ? quizCorrectIndex : -1,
        quizExplanation: composerKind === 'quiz' ? quizExplanation : '',
      });

      showToast('Published to community', 'success');
      resetComposer();
    } catch (error) {
      showToast(
        'Could not publish post',
        'error',
        error instanceof Error ? error.message : undefined
      );
    } finally {
      setPosting(false);
      setUploadPercent(0);
      cancelUploadRef.current = null;
    }
  };

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((post) => {
      if (blockedSet.has(post.authorUid) && post.authorUid !== currentUserProfile.uid) {
        return false;
      }
      if (filterKind !== 'ALL' && post.postKind !== filterKind) return false;
      if (filterSubject !== 'ALL' && post.subject !== filterSubject) return false;
      if (!q) return true;
      const hay = [
        post.title,
        post.body,
        post.subject,
        post.authorName,
        post.pollQuestion,
        post.quizQuestion,
        post.attachmentName,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [posts, blockedSet, currentUserProfile.uid, searchQuery, filterKind, filterSubject]);

  const toggleCommentsExpanded = (postId: string) => {
    setExpandedCommentPostIds((prev) => {
      const next = new Set(prev);
      if (next.has(postId)) next.delete(postId);
      else next.add(postId);
      return next;
    });
  };

  const startEditing = (post: CommunityPost) => {
    setEditingPostId(post.id);
    setEditTitle(post.title);
    setEditBody(post.body);
    setEditSubject(post.subject);
  };

  const handleSaveEdit = async (postId: string) => {
    if (savingEdit) return;
    setSavingEdit(true);
    try {
      await updateCommunityPost({
        postId,
        subject: editSubject,
        title: editTitle,
        body: editBody,
      });
      setEditingPostId(null);
      showToast('Post updated', 'success');
    } catch (error) {
      showToast(
        'Update failed',
        'error',
        error instanceof Error ? error.message : undefined
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeletePost = async (post: CommunityPost) => {
    if (deletingPostId) return;
    setDeletingPostId(post.id);
    try {
      await deleteCommunityPost(post);
      showToast(
        effectiveModeratePosts && post.authorUid !== currentUserProfile.uid
          ? 'Post deleted by Moderator'
          : 'Post deleted',
        'success'
      );
    } catch (error) {
      showToast(
        'Delete failed',
        'error',
        error instanceof Error ? error.message : undefined
      );
    } finally {
      setDeletingPostId((cur) => (cur === post.id ? null : cur));
    }
  };

  const handleTogglePin = async (post: CommunityPost) => {
    try {
      await togglePinCommunityPost(post);
      showToast(post.pinned ? 'Unpinned post' : 'Pinned post to top', 'success');
    } catch (error) {
      showToast(
        'Pin action failed',
        'error',
        error instanceof Error ? error.message : undefined
      );
    }
  };

  return (
    <div className="space-y-6">
      {effectiveModeratePosts && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50/90 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950">
          <div className="flex items-center gap-2 font-semibold">
            <ShieldCheck className="w-4 h-4 text-emerald-800 shrink-0" aria-hidden="true" />
            <span>
              Moderation Mode Active: You can pin, edit, or delete any student&apos;s post, poll, quiz, or comment.
            </span>
          </div>
        </div>
      )}

      {/* Post / Poll / Quiz / Media Composer */}
      <section
        aria-label="Create community post"
        className="rounded-3xl border border-emerald-950/10 bg-white p-5 sm:p-6 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <CommunityAvatar
              name={postAsAnonymous ? 'Anonymous Student' : currentUserProfile.displayName}
              avatarType={postAsAnonymous ? 'icon' : currentUserProfile.avatarType}
              avatarIcon={postAsAnonymous ? 'stethoscope' : currentUserProfile.avatarIcon}
              avatarColor={postAsAnonymous ? 'emerald' : currentUserProfile.avatarColor}
              avatarUrl={postAsAnonymous ? '' : currentUserProfile.avatarUrl}
              size="md"
            />
            <div>
              <p className="text-sm font-bold text-slate-900">
                Share with fellow students
              </p>
              <p className="text-xs text-slate-500">
                Post notes, voice explanations, photos, YouTube/Drive links, polls, or MCQs
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Posting identity"
              className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5"
            >
              <button
                type="button"
                onClick={() => setPostAsAnonymous(false)}
                className={`min-h-[34px] inline-flex items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                  !postAsAnonymous
                    ? 'bg-white text-emerald-950 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                Original Name
              </button>
              <button
                type="button"
                onClick={() => setPostAsAnonymous(true)}
                className={`min-h-[34px] inline-flex items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                  postAsAnonymous
                    ? 'bg-emerald-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                Anonymous
              </button>
            </div>

            <select
              aria-label="Select study subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 focus:border-emerald-700 focus:outline-none"
            >
              {COMMUNITY_SUBJECTS.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Composer Kind Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              { id: 'post', label: 'Post / Media', icon: MessageSquare },
              { id: 'question', label: 'Ask Question', icon: HelpCircle },
              { id: 'poll', label: 'Create Poll', icon: BarChart2 },
              { id: 'quiz', label: 'MCQ Quiz', icon: CheckCircle2 },
              { id: 'resource', label: 'Study Resource', icon: FileText },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = composerKind === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setComposerKind(tab.id)}
                className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-emerald-800 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <form onSubmit={handlePublishPost} className="space-y-3.5">
          {(composerKind === 'question' || composerKind === 'resource' || composerKind === 'post') && (
            <input
              type="text"
              maxLength={FIELD_LIMITS.communityPost.titleMax}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                composerKind === 'question'
                  ? 'Question headline (e.g., Confused about Action Potential repolarization phase)'
                  : composerKind === 'resource'
                  ? 'Resource title (e.g., Ch. 14 Circulation High-Yield Mnemonics PDF)'
                  : 'Optional headline...'
              }
              className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-medium focus:border-emerald-700 focus:outline-none"
            />
          )}

          {/* Poll Builder */}
          {composerKind === 'poll' && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-emerald-950 mb-1">
                  Poll Question *
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.communityPost.pollQuestionMax}
                  value={pollQuestion}
                  onChange={(e) => setPollQuestion(e.target.value)}
                  placeholder="e.g., Which Biology unit needs the most revision this week?"
                  className="w-full min-h-[42px] rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">
                  Options (2 to 6 choices)
                </p>
                {pollOptions.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.communityPost.pollOptionMax}
                      value={opt}
                      onChange={(e) => {
                        const copy = [...pollOptions];
                        copy[idx] = e.target.value;
                        setPollOptions(copy);
                      }}
                      placeholder={`Option ${idx + 1}`}
                      className="flex-1 min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-emerald-700 focus:outline-none"
                    />
                    {pollOptions.length > 2 && (
                      <button
                        type="button"
                        onClick={() =>
                          setPollOptions(pollOptions.filter((_, i) => i !== idx))
                        }
                        aria-label={`Remove option ${idx + 1}`}
                        className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-rose-600"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
                {pollOptions.length < 6 && (
                  <button
                    type="button"
                    onClick={() => setPollOptions([...pollOptions, ''])}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:text-emerald-950"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Add Poll Option
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Quiz Builder */}
          {composerKind === 'quiz' && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  MCQ Question Stem *
                </label>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.communityPost.quizQuestionMax}
                  value={quizQuestion}
                  onChange={(e) => setQuizQuestion(e.target.value)}
                  placeholder="Enter the MDCAT / MBBS multiple-choice question..."
                  className="w-full rounded-xl border border-amber-200 bg-white px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">
                  Answer Choices (select the radio button next to the correct answer)
                </p>
                {quizOptions.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="quiz-correct"
                      checked={quizCorrectIndex === idx}
                      onChange={() => setQuizCorrectIndex(idx)}
                      aria-label={`Mark option ${idx + 1} as correct`}
                      className="w-4 h-4 text-emerald-700 shrink-0"
                    />
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.communityPost.quizOptionMax}
                      value={opt}
                      onChange={(e) => {
                        const copy = [...quizOptions];
                        copy[idx] = e.target.value;
                        setQuizOptions(copy);
                      }}
                      placeholder={`Choice ${String.fromCharCode(65 + idx)}`}
                      className="flex-1 min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-emerald-700 focus:outline-none"
                    />
                    {quizOptions.length > 2 && (
                      <button
                        type="button"
                        onClick={() => {
                          const filtered = quizOptions.filter((_, i) => i !== idx);
                          setQuizOptions(filtered);
                          if (quizCorrectIndex >= filtered.length) {
                            setQuizCorrectIndex(0);
                          }
                        }}
                        aria-label={`Remove choice ${idx + 1}`}
                        className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-rose-600"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
                {quizOptions.length < 6 && (
                  <button
                    type="button"
                    onClick={() => setQuizOptions([...quizOptions, ''])}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:text-emerald-950"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Add Choice
                  </button>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Explanation (shown after students submit an answer)
                </label>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.communityPost.quizExplanationMax}
                  value={quizExplanation}
                  onChange={(e) => setQuizExplanation(e.target.value)}
                  placeholder="Why is this option correct? Share textbook page or concept tip..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
            </div>
          )}

          <textarea
            rows={composerKind === 'poll' || composerKind === 'quiz' ? 2 : 3}
            maxLength={FIELD_LIMITS.communityPost.bodyMax}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={
              composerKind === 'poll' || composerKind === 'quiz'
                ? 'Optional context or study note...'
                : 'Share an insight, formula, diagram explanation, or study update...'
            }
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
          />

          {/* Voice Note Recorder Panel */}
          {showVoiceStudio && (
            <VoiceNoteRecorder
              onAttachVoice={(file) => {
                const { validKind, error } = validateCommunityMediaFile(file, 'voice');
                if (!validKind || error) {
                  showToast('Audio too large or unsupported', 'error', error || undefined);
                  return;
                }
                setAttachedFile({ file, kind: 'voice' });
                setAttachedLink(null);
                setShowVoiceStudio(false);
              }}
              onCancel={() => setShowVoiceStudio(false)}
            />
          )}

          {/* Zero-RAM Cloud / Google Drive Document Link Panel */}
          {showLinkInput && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-emerald-950 inline-flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  Share Google Drive or YouTube Link (0 MB Phone Memory)
                </p>
                <button
                  type="button"
                  onClick={() => setShowLinkInput(false)}
                  className="text-xs font-semibold text-slate-600 hover:underline"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="url"
                  value={linkUrlDraft}
                  onChange={(e) => setLinkUrlDraft(e.target.value)}
                  placeholder="https://drive.google.com/... or https://youtube.com/..."
                  className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-emerald-700 focus:outline-none"
                />
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.communityPost.attachmentNameMax}
                  value={linkNameDraft}
                  onChange={(e) => setLinkNameDraft(e.target.value)}
                  placeholder="Title (e.g. Biology Ch 4 Notes or Lecture)"
                  className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleAttachDriveLink}
                  className="min-h-[38px] rounded-xl bg-emerald-800 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900"
                >
                  Attach Link
                </button>
              </div>
            </div>
          )}

          {/* Selected Attachment Preview Bar */}
          {attachedFile && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Paperclip className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-emerald-950 truncate">
                    {attachedFile.file.name}
                  </p>
                  <p className="text-[11px] text-emerald-800 font-mono-tabular">
                    {attachedFile.kind.toUpperCase()} · {formatFileSize(attachedFile.file.size)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAttachedFile(null)}
                disabled={posting}
                className="min-h-[36px] rounded-xl px-2.5 text-xs font-semibold text-rose-700 hover:bg-white disabled:opacity-50"
              >
                Remove
              </button>
            </div>
          )}

          {attachedLink && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Link2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-emerald-950 truncate">
                    {attachedLink.name}
                  </p>
                  <p className="text-[11px] text-emerald-800 truncate">
                    Cloud Document Link · {attachedLink.url}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAttachedLink(null)}
                disabled={posting}
                className="min-h-[36px] rounded-xl px-2.5 text-xs font-semibold text-rose-700 hover:bg-white disabled:opacity-50"
              >
                Remove
              </button>
            </div>
          )}

          {/* Upload Progress */}
          {posting && attachedFile && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span className="inline-flex items-center gap-1.5">
                  <UploadCloud className="w-4 h-4 text-emerald-700 animate-bounce" aria-hidden="true" />
                  Saving {attachedFile.kind}...
                </span>
                <span className="font-mono-tabular">{uploadPercent}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className="h-full bg-emerald-700 transition-all duration-200"
                  style={{ width: `${uploadPercent}%` }}
                />
              </div>
              {cancelUploadRef.current && (
                <button
                  type="button"
                  onClick={() => cancelUploadRef.current?.()}
                  className="text-xs font-semibold text-rose-700 hover:underline"
                >
                  Cancel Upload
                </button>
              )}
            </div>
          )}

          {lowMemDevice && (
            <p className="text-[11px] text-slate-500">
              Mobile memory tip: Voice notes &amp; photos compress automatically for instant sharing. For big PDFs on low-RAM phones, tap <strong className="text-emerald-900">Drive Link</strong> (uses 0 KB RAM).
            </p>
          )}

          {/* Bottom Attachment & Submit Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-1.5">
              <label className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                <ImageIcon className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                Image
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(e) => handleSelectAttachment(e, 'image')}
                  className="sr-only"
                  disabled={posting}
                />
              </label>

              <button
                type="button"
                onClick={() => {
                  setShowVoiceStudio((prev) => !prev);
                  setShowLinkInput(false);
                }}
                disabled={posting}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Mic className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                Voice Note
              </button>

              <label className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                <FileText className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                Document
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.md,.csv,.rtf,application/pdf,text/plain"
                  onChange={(e) => handleSelectAttachment(e, 'document')}
                  className="sr-only"
                  disabled={posting}
                />
              </label>

              <button
                type="button"
                onClick={() => {
                  setShowLinkInput((prev) => !prev);
                  setShowVoiceStudio(false);
                }}
                disabled={posting}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
              >
                <Link2 className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                Drive / YouTube Link
              </button>
            </div>

            <button
              type="submit"
              disabled={posting}
              className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              {posting ? 'Publishing...' : 'Publish'}
            </button>
          </div>
        </form>
      </section>

      {/* Search & Subject/Kind Filter Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search community posts, quizzes, polls, notes, or students..."
              className="w-full min-h-[42px] rounded-xl border border-slate-300 pl-10 pr-4 py-2 text-sm focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by subject"
            value={filterSubject}
            onChange={(e) => setFilterSubject(e.target.value)}
            className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
          >
            <option value="ALL">All Subjects</option>
            {COMMUNITY_SUBJECTS.map((subj) => (
              <option key={subj} value={subj}>
                {subj}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'ALL', label: 'All Feed' },
              { id: 'poll', label: 'Polls' },
              { id: 'quiz', label: 'MCQ Quizzes' },
              { id: 'question', label: 'Q&A' },
              { id: 'resource', label: 'Study Resources' },
              { id: 'post', label: 'Discussions' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterKind(f.id)}
              className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                filterKind === f.id
                  ? 'bg-emerald-950 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </section>

      {/* Feed List */}
      {filteredPosts.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <p className="font-display text-lg font-bold text-slate-900">
            No matching community posts yet
          </p>
          <p className="text-sm text-slate-500">
            Be the first to start a study discussion, share notes, launch a poll, or post an MDCAT quiz!
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredPosts.map((post) => {
            const isAnonPost = Boolean(post.isAnonymous);
            const rawLiveProfile = profilesMap.get(post.authorUid);
            const liveProfile = isAnonPost ? undefined : rawLiveProfile;
            const authorName = isAnonPost
              ? 'Anonymous Student'
              : liveProfile?.displayName || post.authorName;
            const authorTrack = isAnonPost
              ? 'Anonymous Contributor'
              : liveProfile?.studyTrack || post.authorTrack || 'Student';
            const authorBadge = isAnonPost ? '' : liveProfile?.badge || post.authorBadge || '';
            const isAuthor = post.authorUid === currentUserProfile.uid;
            const canInspectAuthor =
              !isAnonPost &&
              canViewStudentProfile({
                viewerUid: currentUserProfile.uid,
                targetUid: post.authorUid,
                viewerIsAdmin: effectiveModeratePosts,
                targetIsOfficialAdmin: Boolean(
                  rawLiveProfile?.isOfficialAdmin || rawLiveProfile?.badge === 'Official Admin'
                ),
                settings: ecosystemSettings,
              });
            const canMessageAuthor =
              !isAnonPost &&
              canInspectAuthor &&
              post.authorUid !== currentUserProfile.uid &&
              (liveProfile ? liveProfile.allowDirectMessages !== false : true);
            const canDelete = isAuthor || effectiveModeratePosts;
            const myReaction = myReactionsMap.get(post.id);
            const myVote = myPollVotesMap.get(post.id);
            const myQuizAttempt = myQuizAttemptsMap.get(post.id);
            const commentsExpanded = expandedCommentPostIds.has(post.id);
            const isEditing = editingPostId === post.id;
            const authorPresence = getPresenceInfo(post.authorUid);
            const followingAuthor = isFollowing(post.authorUid);
            const authorFollowsMe = isFollower(post.authorUid);
            const mutualAuthor = isMutualFollow(post.authorUid);
            const resolvedAuthorProfile: CommunityProfile = liveProfile || {
              uid: post.authorUid,
              displayName: authorName,
              studyTrack: authorTrack,
              bio: '',
              avatarType: isAnonPost ? 'icon' : post.authorAvatarType || 'icon',
              avatarIcon: isAnonPost ? 'stethoscope' : post.authorAvatarIcon || 'stethoscope',
              avatarColor: isAnonPost ? 'emerald' : post.authorAvatarColor || 'emerald',
              avatarUrl: isAnonPost ? '' : post.authorAvatarUrl || '',
              badge: authorBadge,
              allowDirectMessages: true,
              updatedAt: null,
            };

            return (
              <article
                key={post.id}
                className={`rounded-3xl border bg-white p-5 sm:p-6 shadow-xs transition-colors ${
                  post.pinned ? 'border-emerald-400 ring-1 ring-emerald-200' : 'border-slate-200'
                }`}
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    {canInspectAuthor ? (
                      <button
                        type="button"
                        onClick={() => setInspectedAuthor(resolvedAuthorProfile)}
                        aria-label={`Inspect ${authorName} profile`}
                        className="shrink-0 rounded-full hover:opacity-90 transition-opacity"
                      >
                        <CommunityAvatar
                          name={authorName}
                          avatarType={liveProfile?.avatarType ?? post.authorAvatarType}
                          avatarIcon={liveProfile?.avatarIcon ?? post.authorAvatarIcon}
                          avatarColor={liveProfile?.avatarColor ?? post.authorAvatarColor}
                          avatarUrl={liveProfile?.avatarUrl ?? post.authorAvatarUrl}
                          size="md"
                          presenceState={
                            authorPresence.canView
                              ? authorPresence.online
                                ? 'online'
                                : 'offline'
                              : null
                          }
                        />
                      </button>
                    ) : (
                      <div className="shrink-0 rounded-full">
                        <CommunityAvatar
                          name={authorName}
                          avatarType={isAnonPost ? 'icon' : post.authorAvatarType}
                          avatarIcon={isAnonPost ? 'stethoscope' : post.authorAvatarIcon}
                          avatarColor={isAnonPost ? 'emerald' : post.authorAvatarColor}
                          avatarUrl={isAnonPost ? '' : post.authorAvatarUrl}
                          size="md"
                        />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {canInspectAuthor ? (
                          <button
                            type="button"
                            onClick={() => setInspectedAuthor(resolvedAuthorProfile)}
                            className="font-display text-sm sm:text-base font-bold text-slate-900 hover:text-emerald-800 hover:underline truncate text-left"
                          >
                            {authorName}
                          </button>
                        ) : (
                          <span className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
                            {authorName}
                          </span>
                        )}
                        {isAnonPost && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                            <EyeOff className="w-3 h-3" aria-hidden="true" />
                            Anonymous
                            {effectiveModeratePosts && rawLiveProfile?.displayName
                              ? ` · Admin View: ${rawLiveProfile.displayName}`
                              : ''}
                          </span>
                        )}
                        {canInspectAuthor && authorPresence.canView && !isAuthor && (
                          <span
                            className={`text-[11px] font-semibold ${
                              authorPresence.online ? 'text-emerald-700' : 'text-slate-400'
                            }`}
                          >
                            · {authorPresence.online ? 'Online' : 'Offline'}
                          </span>
                        )}
                        {!isAuthor && canInspectAuthor && (
                          <button
                            type="button"
                            disabled={togglingFollowUid === post.authorUid}
                            onClick={async () => {
                              try {
                                const nowFollowing = await toggleFollow(post.authorUid, authorName);
                                showToast(
                                  nowFollowing
                                    ? authorFollowsMe
                                      ? `Mutual follow with ${authorName}`
                                      : `Following ${authorName}`
                                    : `Unfollowed ${authorName}`,
                                  nowFollowing ? 'success' : 'info'
                                );
                              } catch (err) {
                                showToast(
                                  'Follow failed',
                                  'error',
                                  err instanceof Error ? err.message : undefined
                                );
                              }
                            }}
                            className={`inline-flex items-center rounded-lg px-2 py-0.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                              followingAuthor
                                ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            }`}
                          >
                            {followingAuthor
                              ? mutualAuthor
                                ? 'Mutual'
                                : 'Following'
                              : authorFollowsMe
                              ? 'Follow Back'
                              : 'Follow'}
                          </button>
                        )}
                        {canMessageAuthor && (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenDmWithUser(
                                liveProfile || {
                                  uid: post.authorUid,
                                  displayName: authorName,
                                  studyTrack: authorTrack,
                                  bio: '',
                                  avatarType: post.authorAvatarType || 'icon',
                                  avatarIcon: post.authorAvatarIcon || 'stethoscope',
                                  avatarColor: post.authorAvatarColor || 'emerald',
                                  avatarUrl: post.authorAvatarUrl || '',
                                  badge: authorBadge,
                                  allowDirectMessages: true,
                                  updatedAt: null,
                                }
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors"
                          >
                            Message
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                        <span>{authorTrack}</span>
                        {authorBadge && (
                          <>
                            <span>·</span>
                            <span className="font-semibold text-amber-800">{authorBadge}</span>
                          </>
                        )}
                        <span>·</span>
                        <span className="font-semibold text-emerald-800">{post.subject}</span>
                        <span>·</span>
                        <span>{POST_KIND_LABELS[post.postKind]}</span>
                        <span>·</span>
                        <span>{formatRelativeTime(post.createdAt)}</span>
                        {post.pinned && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                              <Pin className="w-3 h-3" aria-hidden="true" />
                              Pinned
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1 shrink-0">
                    {effectiveModeratePosts && (
                      <button
                        type="button"
                        onClick={() => handleTogglePin(post)}
                        title={post.pinned ? 'Unpin post' : 'Pin post'}
                        aria-label={post.pinned ? 'Unpin post' : 'Pin post'}
                        className={`min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl transition-colors ${
                          post.pinned
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'text-slate-400 hover:bg-slate-100 hover:text-emerald-800'
                        }`}
                      >
                        <Pin className="w-4 h-4" />
                      </button>
                    )}
                    {isAuthor && !isEditing && (
                      <button
                        type="button"
                        onClick={() => startEditing(post)}
                        title="Edit post"
                        aria-label="Edit post"
                        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        disabled={deletingPostId === post.id}
                        onClick={() => handleDeletePost(post)}
                        title={
                          effectiveModeratePosts && !isAuthor
                            ? 'Moderator: Delete this student post'
                            : 'Delete post'
                        }
                        aria-label={
                          effectiveModeratePosts && !isAuthor
                            ? 'Moderator: Delete student post'
                            : 'Delete post'
                        }
                        className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                          effectiveModeratePosts && !isAuthor
                            ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                            : 'text-slate-500 hover:bg-rose-50 hover:text-rose-700'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{deletingPostId === post.id ? 'Deleting...' : 'Delete'}</span>
                      </button>
                    )}
                    {!isAuthor && (
                      <button
                        type="button"
                        onClick={() =>
                          onReportContent({
                            targetType: 'post',
                            targetId: post.id,
                            targetPreview: `${authorName}: ${post.title || post.pollQuestion || post.quizQuestion || post.body}`,
                            targetAuthorUid: post.authorUid,
                            currentPostFlaggedCount: post.flaggedCount,
                          })
                        }
                        title="Report post"
                        aria-label="Report post"
                        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:bg-amber-50 hover:text-amber-700"
                      >
                        <Flag className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Body / Edit Form */}
                {isEditing ? (
                  <div className="mt-4 space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        maxLength={FIELD_LIMITS.communityPost.titleMax}
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        placeholder="Title..."
                        className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm"
                      />
                      <select
                        value={editSubject}
                        onChange={(e) => setEditSubject(e.target.value)}
                        className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm"
                      >
                        {COMMUNITY_SUBJECTS.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <textarea
                      rows={3}
                      maxLength={FIELD_LIMITS.communityPost.bodyMax}
                      value={editBody}
                      onChange={(e) => setEditBody(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingPostId(null)}
                        className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => handleSaveEdit(post.id)}
                        className="min-h-[38px] rounded-xl bg-emerald-800 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900"
                      >
                        {savingEdit ? 'Saving...' : 'Save Changes'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3.5 space-y-3">
                    {post.title && (
                      <h3 className="font-display text-base sm:text-lg font-bold text-slate-900">
                        {post.title}
                      </h3>
                    )}

                    {post.body && (
                      <p className="text-sm text-slate-700 whitespace-pre-wrap break-words leading-relaxed">
                        {post.body}
                      </p>
                    )}

                    {/* Poll Interactive Widget */}
                    {post.postKind === 'poll' && post.pollQuestion && (
                      <div className="rounded-2xl border border-emerald-200/80 bg-[#F6FAF8] p-4 space-y-3">
                        <p className="font-display text-sm sm:text-base font-bold text-emerald-950">
                          {post.pollQuestion}
                        </p>
                        <div className="space-y-2">
                          {post.pollOptionLabels.map((label, idx) => {
                            const count = post.pollVoteCounts[idx] || 0;
                            const total = Math.max(0, post.pollTotalVotes);
                            const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                            const isChosen = myVote?.optionIndex === idx;
                            const hasVoted = myVote !== undefined;

                            return (
                              <button
                                key={idx}
                                type="button"
                                disabled={hasVoted || busyActionPostId === post.id}
                                onClick={async () => {
                                  if (busyActionPostId === post.id) return;
                                  setBusyActionPostId(post.id);
                                  try {
                                    await castPollVote({
                                      post,
                                      userId: currentUserProfile.uid,
                                      optionIndex: idx,
                                    });
                                    showToast('Vote recorded', 'success');
                                  } catch (error) {
                                    showToast(
                                      'Vote could not be saved',
                                      'error',
                                      error instanceof Error ? error.message : undefined
                                    );
                                  } finally {
                                    setBusyActionPostId((cur) => (cur === post.id ? null : cur));
                                  }
                                }}
                                className={`relative w-full min-h-[44px] rounded-xl border text-left overflow-hidden transition-colors ${
                                  isChosen
                                    ? 'border-emerald-700 bg-white ring-1 ring-emerald-700'
                                    : hasVoted
                                    ? 'border-slate-200 bg-white'
                                    : 'border-slate-200 bg-white hover:border-emerald-500'
                                }`}
                              >
                                {hasVoted && (
                                  <div
                                    className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                                      isChosen ? 'bg-emerald-200/60' : 'bg-slate-100'
                                    }`}
                                    style={{ width: `${pct}%` }}
                                  />
                                )}
                                <div className="relative z-10 px-3.5 py-2.5 flex items-center justify-between gap-3 text-sm">
                                  <span
                                    className={`font-medium ${
                                      isChosen ? 'text-emerald-950 font-bold' : 'text-slate-800'
                                    }`}
                                  >
                                    {label}
                                  </span>
                                  {hasVoted && (
                                    <span className="font-mono-tabular text-xs font-bold text-slate-700 shrink-0">
                                      {pct}% ({count})
                                    </span>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                        <p className="text-xs text-slate-500 font-mono-tabular">
                          {post.pollTotalVotes} total vote{post.pollTotalVotes === 1 ? '' : 's'}
                          {myVote !== undefined ? ' · You voted' : ' · Tap an option to vote'}
                        </p>
                      </div>
                    )}

                    {/* MCQ Quiz Interactive Widget */}
                    {post.postKind === 'quiz' && post.quizQuestion && (
                      <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 space-y-3">
                        <p className="font-display text-sm sm:text-base font-bold text-slate-900">
                          {post.quizQuestion}
                        </p>
                        <div className="space-y-2">
                          {post.quizOptions.map((opt, idx) => {
                            const hasAttempted = myQuizAttempt !== undefined;
                            const isCorrectOption = idx === post.quizCorrectIndex;
                            const isSelected = myQuizAttempt?.selectedIndex === idx;

                            let optionStyle =
                              'border-slate-200 bg-white hover:border-emerald-600 text-slate-800';
                            if (hasAttempted) {
                              if (isCorrectOption) {
                                optionStyle =
                                  'border-emerald-600 bg-emerald-50 text-emerald-950 font-semibold';
                              } else if (isSelected && !isCorrectOption) {
                                optionStyle =
                                  'border-rose-500 bg-rose-50 text-rose-900 font-semibold';
                              } else {
                                optionStyle = 'border-slate-200 bg-white/70 text-slate-500';
                              }
                            }

                            return (
                              <button
                                key={idx}
                                type="button"
                                disabled={hasAttempted || busyActionPostId === post.id}
                                onClick={async () => {
                                  if (busyActionPostId === post.id) return;
                                  setBusyActionPostId(post.id);
                                  try {
                                    const correct = await submitQuizAnswer({
                                      post,
                                      userId: currentUserProfile.uid,
                                      selectedIndex: idx,
                                    });
                                    showToast(
                                      correct ? 'Correct answer!' : 'Review the explanation below',
                                      correct ? 'success' : 'info'
                                    );
                                  } catch (error) {
                                    showToast(
                                      'Could not submit answer',
                                      'error',
                                      error instanceof Error ? error.message : undefined
                                    );
                                  } finally {
                                    setBusyActionPostId((cur) => (cur === post.id ? null : cur));
                                  }
                                }}
                                className={`w-full min-h-[44px] rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 text-left text-sm transition-colors ${optionStyle}`}
                              >
                                <span>
                                  <strong className="font-mono-tabular mr-2">
                                    {String.fromCharCode(65 + idx)}.
                                  </strong>
                                  {opt}
                                </span>
                                {hasAttempted && isCorrectOption && (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                                )}
                                {hasAttempted && isSelected && !isCorrectOption && (
                                  <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {myQuizAttempt !== undefined && post.quizExplanation && (
                          <div className="rounded-xl border border-emerald-200 bg-white p-3 text-xs text-slate-700 leading-relaxed">
                            <span className="font-bold text-emerald-900">Explanation: </span>
                            {post.quizExplanation}
                          </div>
                        )}

                        <p className="text-xs text-slate-500 font-mono-tabular">
                          {post.quizAttemptCount} attempt{post.quizAttemptCount === 1 ? '' : 's'}
                          {post.quizAttemptCount > 0
                            ? ` · ${Math.round((post.quizCorrectCount / post.quizAttemptCount) * 100)}% accuracy`
                            : ' · Select an answer to check immediately'}
                        </p>
                      </div>
                    )}

                    {/* External Short / Video Link Embed Card */}
                    {post.externalVideoUrl && (() => {
                      const vid = detectShortMediaPlatform(post.externalVideoUrl);
                      if (!vid) return null;
                      return (
                        <div className="rounded-2xl border border-emerald-950/15 bg-slate-950 overflow-hidden">
                          <div className="px-3.5 py-2 bg-emerald-950 text-white flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-amber-300">{vid.platformLabel}</span>
                            <a
                              href={vid.canonicalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-emerald-200 hover:text-white"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              Open Original Link
                            </a>
                          </div>
                          {vid.embedUrl && (
                            <div className="aspect-video w-full bg-black">
                              <iframe
                                src={vid.embedUrl}
                                title={post.title || vid.platformLabel}
                                className="w-full h-full border-0"
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                allowFullScreen
                              />
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Media Attachment */}
                    {post.attachmentType !== 'none' && post.attachmentUrl && (
                      <AttachmentPreview
                        attachmentType={post.attachmentType}
                        attachmentUrl={post.attachmentUrl}
                        attachmentName={post.attachmentName}
                        attachmentMimeType={post.attachmentMimeType}
                        attachmentSizeBytes={post.attachmentSizeBytes}
                        attachmentStoragePath={post.attachmentStoragePath}
                      />
                    )}
                  </div>
                )}

                {/* Reaction & Comments Footer */}
                <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {REACTION_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      const active = myReaction?.reactionType === opt.type;
                      return (
                        <button
                          key={opt.type}
                          type="button"
                          onClick={async () => {
                            try {
                              await togglePostReaction({
                                post,
                                userId: currentUserProfile.uid,
                                reactionType: opt.type,
                                existingReaction: myReaction,
                              });
                            } catch (error) {
                              showToast(
                                'Reaction failed',
                                'error',
                                error instanceof Error ? error.message : undefined
                              );
                            }
                          }}
                          className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                            active
                              ? 'bg-emerald-800 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-emerald-50 hover:text-emerald-900'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{opt.label}</span>
                          {opt.type === 'like' && post.likesCount > 0 && (
                            <span className="font-mono-tabular">({post.likesCount})</span>
                          )}
                        </button>
                      );
                    })}
                    {post.likesCount > 0 && myReaction?.reactionType !== 'like' && (
                      <span className="text-xs font-mono-tabular font-semibold text-slate-500 px-1.5">
                        {post.likesCount} reaction{post.likesCount === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleCommentsExpanded(post.id)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    <span className="font-mono-tabular">
                      {post.commentsCount} {post.postKind === 'question' ? 'Answers' : 'Comments'}
                    </span>
                  </button>
                </div>

                {commentsExpanded && (
                  <PostCommentsDrawer
                    post={post}
                    currentUserProfile={currentUserProfile}
                    isAdmin={effectiveModeratePosts}
                    profilesMap={profilesMap}
                    onReportContent={onReportContent}
                  />
                )}
              </article>
            );
          })}

          {hasMorePosts && (
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={onLoadMorePosts}
                className="min-h-[44px] rounded-xl border border-emerald-300 bg-white px-6 py-2.5 text-sm font-semibold text-emerald-900 hover:bg-emerald-50"
              >
                Load Older Posts
              </button>
            </div>
          )}
        </div>
      )}

      <CommunityProfileInspectorModal
        target={inspectedAuthor}
        currentUserProfile={currentUserProfile}
        posts={posts}
        statuses={statuses || []}
        isAdmin={effectiveModeratePosts}
        ecosystemSettings={ecosystemSettings}
        canModeratePosts={effectiveModeratePosts}
        canModerateStatuses={effectiveModerateStatuses}
        onClose={() => setInspectedAuthor(null)}
        onMessageStudent={onOpenDmWithUser}
        onReportContent={onReportContent}
      />
    </div>
  );
}
