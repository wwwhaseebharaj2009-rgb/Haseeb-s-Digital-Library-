import { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  BookOpen,
  Eye,
  Flag,
  GraduationCap,
  Lock,
  MessageCircle,
  Phone,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { usePresence } from '../contexts/PresenceContext';
import { useToast } from '../contexts/ToastContext';
import { useLiveCalls } from './LiveCallManager';
import { canViewStudentProfile } from '../lib/callAndLectureService';
import {
  deleteCommunityPost,
  toggleBlockCommunityUser,
} from '../lib/communityService';
import {
  deleteStudentStatus,
  subscribeFollowGraph,
} from '../lib/ecosystemService';
import { formatRelativeTime } from '../lib/validation';
import type {
  CommunityPost,
  CommunityProfile,
  EcosystemSettings,
  StudentStatusItem,
} from '../types/library';
import { CommunityAvatar } from './CommunityAvatar';
import type { ReportTargetPayload } from './ReportModal';

interface CommunityProfileInspectorModalProps {
  target: CommunityProfile | null;
  currentUserProfile: CommunityProfile;
  posts: CommunityPost[];
  statuses: StudentStatusItem[];
  isAdmin?: boolean;
  ecosystemSettings?: EcosystemSettings | null;
  canModeratePosts?: boolean;
  canModerateStatuses?: boolean;
  onClose: () => void;
  onMessageStudent: (target: CommunityProfile) => Promise<void> | void;
  onReportContent?: (target: ReportTargetPayload) => void;
}

export function CommunityProfileInspectorModal({
  target,
  currentUserProfile,
  posts,
  statuses,
  isAdmin = false,
  ecosystemSettings = null,
  canModeratePosts = false,
  canModerateStatuses = false,
  onClose,
  onMessageStudent,
  onReportContent,
}: CommunityProfileInspectorModalProps) {
  const { showToast } = useToast();
  const { canCallUser, startCall, activeCall } = useLiveCalls();
  const {
    isFollowing,
    isFollower,
    isMutualFollow,
    togglingFollowUid,
    toggleFollow,
    getPresenceInfo,
  } = usePresence();

  const [activeTab, setActiveTab] = useState<'posts' | 'statuses'>('posts');
  const [followCounts, setFollowCounts] = useState({ followers: 0, following: 0, mutual: 0 });
  const [messaging, setMessaging] = useState(false);
  const [blocking, setBlocking] = useState(false);

  useEffect(() => {
    if (!target?.uid) return;
    setActiveTab('posts');
    return subscribeFollowGraph(target.uid, (g) => {
      setFollowCounts({
        followers: g.followerUids.length,
        following: g.followingUids.length,
        mutual: g.mutualUids.length,
      });
    });
  }, [target?.uid]);

  const targetPosts = useMemo(
    () => (target ? posts.filter((p) => p.authorUid === target.uid) : []),
    [posts, target]
  );

  const targetStatuses = useMemo(
    () => (target ? statuses.filter((s) => s.authorUid === target.uid) : []),
    [statuses, target]
  );

  if (!target) return null;

  const canInspectTarget = canViewStudentProfile({
    viewerUid: currentUserProfile.uid,
    targetUid: target.uid,
    viewerIsAdmin: isAdmin,
    targetIsOfficialAdmin: Boolean(target.isOfficialAdmin || target.badge === 'Official Admin'),
    settings: ecosystemSettings,
  });

  if (!canInspectTarget) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Profile visibility restricted"
      >
        <div className="bg-white rounded-3xl border border-slate-200 max-w-md w-full p-6 text-center space-y-4 shadow-2xl">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Student Profile Restricted
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Student profile visibility is restricted by the Administrator so peers remain private unless explicitly allowed.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-xl bg-emerald-800 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-900"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  const isSelf = target.uid === currentUserProfile.uid;
  const iFollow = isFollowing(target.uid);
  const followsMe = isFollower(target.uid);
  const mutual = isMutualFollow(target.uid);
  const presence = getPresenceInfo(target.uid);
  const isBlocked = (currentUserProfile.blockedUids || []).includes(target.uid);

  const handleToggleBlock = async () => {
    if (blocking || isSelf) return;
    setBlocking(true);
    try {
      await toggleBlockCommunityUser(currentUserProfile.uid, target.uid, !isBlocked);
      showToast(
        !isBlocked ? `Blocked ${target.displayName}` : `Unblocked ${target.displayName}`,
        !isBlocked ? 'info' : 'success'
      );
    } catch (err) {
      showToast(
        'Action failed',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setBlocking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={`${target.displayName} Profile`}
    >
      <div className="bg-white rounded-3xl border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
        {/* Cover Banner */}
        <div className="relative h-36 sm:h-44 bg-gradient-to-br from-emerald-950 via-emerald-800 to-amber-700 overflow-hidden">
          {target.coverImageUrl && (
            <img
              src={target.coverImageUrl}
              alt={`${target.displayName} cover`}
              className="w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-transparent" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close student profile"
            className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/55 text-white hover:bg-black/75 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 sm:px-7 pb-6">
          {/* Avatar + Quick Actions */}
          <div className="-mt-11 flex flex-wrap items-end justify-between gap-3 relative z-10">
            <div className="rounded-3xl bg-white p-1.5 shadow-md">
              <CommunityAvatar
                name={target.displayName}
                avatarType={target.avatarType}
                avatarIcon={target.avatarIcon}
                avatarColor={target.avatarColor}
                avatarUrl={target.avatarUrl}
                size="xl"
                presenceState={
                  presence.canView ? (presence.online ? 'online' : 'offline') : null
                }
              />
            </div>

            {!isSelf && (
              <div className="flex flex-wrap items-center gap-2 pt-3">
                <button
                  type="button"
                  disabled={togglingFollowUid === target.uid}
                  onClick={async () => {
                    try {
                      const nowFollowing = await toggleFollow(target.uid, target.displayName);
                      showToast(
                        nowFollowing
                          ? followsMe
                            ? `Mutual follow with ${target.displayName}`
                            : `Following ${target.displayName}`
                          : `Unfollowed ${target.displayName}`,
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
                  className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    iFollow
                      ? 'border border-emerald-300 bg-emerald-50 text-emerald-950'
                      : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  {iFollow ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                  {iFollow ? (mutual ? 'Mutual' : 'Following') : followsMe ? 'Follow Back' : 'Follow'}
                </button>

                {target.allowDirectMessages !== false ? (
                  <button
                    type="button"
                    disabled={messaging || isBlocked}
                    onClick={async () => {
                      setMessaging(true);
                      try {
                        await onMessageStudent(target);
                        onClose();
                      } finally {
                        setMessaging(false);
                      }
                    }}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    {messaging ? 'Opening...' : 'Message'}
                  </button>
                ) : (
                  <span className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-500">
                    <Lock className="w-3.5 h-3.5" />
                    Rooms Only
                  </span>
                )}

                {canCallUser(target.uid) && (
                  <button
                    type="button"
                    disabled={Boolean(activeCall) || isBlocked}
                    onClick={() => void startCall(target.uid, target.displayName)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-emerald-950 hover:bg-amber-300 disabled:opacity-50"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    Call
                  </button>
                )}

                <button
                  type="button"
                  disabled={blocking}
                  onClick={() => void handleToggleBlock()}
                  className={`min-h-[38px] inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold border ${
                    isBlocked
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-rose-50 hover:text-rose-700'
                  }`}
                >
                  <Ban className="w-3.5 h-3.5" />
                  {isBlocked ? 'Unblock' : 'Block'}
                </button>

                {onReportContent && (
                  <button
                    type="button"
                    onClick={() =>
                      onReportContent({
                        targetType: 'post',
                        targetId: target.uid,
                        targetPreview: `Student Profile: ${target.displayName} (@${target.username || 'student'})`,
                        targetAuthorUid: target.uid,
                      })
                    }
                    aria-label="Report student"
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:text-amber-700"
                  >
                    <Flag className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Identity & Stats */}
          <div className="mt-4 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-xl font-extrabold text-slate-900">
                {target.displayName}
                {isSelf ? ' (You)' : ''}
              </h2>
              {target.username && (
                <span className="text-xs font-mono-tabular font-semibold text-emerald-700">
                  @{target.username}
                </span>
              )}
              {(target.isOfficialAdmin || target.badge === 'Official Admin') && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-amber-100 border border-amber-300 px-2 py-0.5 text-[11px] font-bold text-amber-950">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-800" />
                  Official Admin
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
              <span className="font-semibold text-emerald-800">{target.studyTrack || 'MDCAT Aspirant'}</span>
              {target.educationInfo && (
                <span className="inline-flex items-center gap-1">
                  <GraduationCap className="w-3.5 h-3.5 text-amber-600" />
                  {target.educationInfo}
                </span>
              )}
              {presence.canView && (
                <span className={presence.online ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
                  {presence.online ? 'Online now' : presence.label}
                </span>
              )}
            </div>

            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
              {target.bio || 'Preparing alongside classmates on MDCAT Blaze Digital Library.'}
            </p>

            {/* Instagram-style Counters */}
            <div className="grid grid-cols-4 gap-2 pt-2">
              <div className="rounded-2xl bg-[#F6FAF8] border border-emerald-950/10 px-3 py-2 text-center">
                <p className="font-display text-base font-extrabold text-emerald-950 font-mono-tabular">
                  {targetPosts.length}
                </p>
                <p className="text-[11px] text-slate-600">Posts</p>
              </div>
              <div className="rounded-2xl bg-[#F6FAF8] border border-emerald-950/10 px-3 py-2 text-center">
                <p className="font-display text-base font-extrabold text-emerald-950 font-mono-tabular">
                  {followCounts.followers}
                </p>
                <p className="text-[11px] text-slate-600">Followers</p>
              </div>
              <div className="rounded-2xl bg-[#F6FAF8] border border-emerald-950/10 px-3 py-2 text-center">
                <p className="font-display text-base font-extrabold text-emerald-950 font-mono-tabular">
                  {followCounts.following}
                </p>
                <p className="text-[11px] text-slate-600">Following</p>
              </div>
              <div className="rounded-2xl bg-[#F6FAF8] border border-emerald-950/10 px-3 py-2 text-center">
                <p className="font-display text-base font-extrabold text-emerald-950 font-mono-tabular">
                  {targetStatuses.length}
                </p>
                <p className="text-[11px] text-slate-600">24h Status</p>
              </div>
            </div>
          </div>

          {/* Recent Posts & 24h Status Tabs */}
          <div className="mt-5 pt-4 border-t border-slate-100 space-y-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('posts')}
                className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold ${
                  activeTab === 'posts'
                    ? 'bg-emerald-800 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                Posts ({targetPosts.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('statuses')}
                className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold ${
                  activeTab === 'statuses'
                    ? 'bg-emerald-800 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                24h Statuses ({targetStatuses.length})
              </button>
            </div>

            {activeTab === 'posts' ? (
              targetPosts.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  No recent community posts visible from {target.displayName}.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {targetPosts.map((post) => (
                    <div
                      key={post.id}
                      className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold text-emerald-800">
                            {post.subject} · {formatRelativeTime(post.createdAt)}
                          </p>
                          <p className="text-xs sm:text-sm font-bold text-slate-900">
                            {post.title || post.pollQuestion || post.quizQuestion || 'Study Update'}
                          </p>
                        </div>
                        {(canModeratePosts || isSelf) && (
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteCommunityPost(post);
                              showToast('Post removed', 'success');
                            }}
                            aria-label="Delete post"
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      {post.body && (
                        <p className="text-xs text-slate-600 line-clamp-3">{post.body}</p>
                      )}
                    </div>
                  ))}
                </div>
              )
            ) : targetStatuses.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No active 24h statuses visible from {target.displayName}.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-72 overflow-y-auto pr-1">
                {targetStatuses.map((st) => (
                  <div
                    key={st.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-emerald-800 uppercase">
                        {st.isGlobal ? 'Global Broadcast' : st.mediaType}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-500">{formatRelativeTime(st.createdAt)}</span>
                        {(canModerateStatuses || isSelf) && (
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteStudentStatus(st.id);
                              showToast('Status removed', 'success');
                            }}
                            aria-label="Delete status"
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    {st.mediaType === 'image' && st.mediaUrl && (
                      <img
                        src={st.mediaUrl}
                        alt={st.caption || target.displayName}
                        className="w-full h-28 object-cover rounded-xl"
                      />
                    )}
                    {st.caption && (
                      <p className="text-xs text-slate-700 line-clamp-3">{st.caption}</p>
                    )}
                    {st.externalVideoUrl && (
                      <a
                        href={st.externalVideoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-semibold text-emerald-700 hover:underline break-all"
                      >
                        {st.externalVideoUrl}
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
