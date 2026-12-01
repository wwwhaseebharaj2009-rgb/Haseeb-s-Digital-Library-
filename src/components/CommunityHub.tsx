import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BellRing,
  Camera,
  Clapperboard,
  MessageCircle,
  Newspaper,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationContext';
import { useToast } from '../contexts/ToastContext';
import {
  ensureMyCommunityProfile,
  openOrCreateDmThread,
  subscribeCommunityPosts,
  subscribeCommunityProfiles,
  subscribeMyChatReadCursors,
  subscribeMyDmThreads,
  subscribeMyPollVotes,
  subscribeMyQuizAttempts,
  subscribeMyReactions,
  subscribeStudyRooms,
} from '../lib/communityService';
import {
  subscribeAccessibleStatuses,
  subscribeFollowGraph,
} from '../lib/ecosystemService';
import type {
  AppView,
  ChatReadCursor,
  ChatThread,
  CommunityPollVote,
  CommunityPost,
  CommunityProfile,
  CommunityQuizAttempt,
  CommunityReaction,
  StudentStatusItem,
} from '../types/library';
import { BrandLogo } from './BrandMark';
import { CommunityAvatar } from './CommunityAvatar';
import { CommunityChat, isThreadUnread } from './CommunityChat';
import { CommunityDirectory } from './CommunityDirectory';
import { CommunityFeed } from './CommunityFeed';
import { useLiveCalls } from './LiveCallManager';
import { canViewStudentProfile } from '../lib/callAndLectureService';
import { MdcatShortsModal } from './MdcatShortsModal';
import { ProfileCustomizerModal } from './ProfileCustomizerModal';
import { ReportModal, type ReportTargetPayload } from './ReportModal';
import { StudentStatusBar } from './StudentStatusBar';

interface CommunityHubProps {
  onNavigate: (view: AppView, sectionId?: string) => void;
  onChatFullScreenChange?: (active: boolean) => void;
  tabRequest?: { tab: 'feed' | 'chat' | 'members'; nonce: number } | null;
  onConsumeTabRequest?: () => void;
}

type CommunityTab = 'feed' | 'chat' | 'members';

const FEED_PAGE_INCREMENT = 10;

export function CommunityHub({
  onNavigate,
  onChatFullScreenChange,
  tabRequest,
  onConsumeTabRequest,
}: CommunityHubProps) {
  const { firebaseUser, profile: accountProfile, isOwner, isAdmin, hasPermission } = useAuth();
  const { ecosystemSettings } = useLiveCalls();
  const canPublishGlobalStatus = isOwner || hasPermission('publishGlobalStatuses');
  const canModerateStatuses = isOwner || hasPermission('moderateStatuses');
  const canViewStatusAnalytics = isOwner || hasPermission('viewStatusAnalytics');
  const canManageStatusComments = isOwner || hasPermission('manageStatusComments');
  const canModeratePosts = isOwner || hasPermission('manageStudentPosts');
  const {
    permission,
    bannerDismissed,
    pendingCommunityTarget,
    consumePendingCommunityTarget,
    setActiveChatContext,
    requestPhoneAlerts,
    dismissPromptBanner,
  } = useNotifications();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<CommunityTab>('feed');
  const [postLimit, setPostLimit] = useState<number>(FEED_PAGE_INCREMENT);
  const [profiles, setProfiles] = useState<CommunityProfile[]>([]);
  const [profilesLoaded, setProfilesLoaded] = useState(false);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [myReactions, setMyReactions] = useState<CommunityReaction[]>([]);
  const [myPollVotes, setMyPollVotes] = useState<CommunityPollVote[]>([]);
  const [myQuizAttempts, setMyQuizAttempts] = useState<CommunityQuizAttempt[]>([]);
  const [studyRooms, setStudyRooms] = useState<ChatThread[]>([]);
  const [dmThreads, setDmThreads] = useState<ChatThread[]>([]);
  const [readCursors, setReadCursors] = useState<Record<string, ChatReadCursor>>({});

  const [profileEditorOpen, setProfileEditorOpen] = useState(false);
  const [shortsOpen, setShortsOpen] = useState(false);
  const [mutualUids, setMutualUids] = useState<string[]>([]);
  const [statuses, setStatuses] = useState<StudentStatusItem[]>([]);
  const [requestedThread, setRequestedThread] = useState<ChatThread | null>(null);
  const [requestedThreadId, setRequestedThreadId] = useState<string | null>(null);
  const [pendingDmAuthorUid, setPendingDmAuthorUid] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTargetPayload | null>(null);

  const fallbackDisplayName =
    accountProfile?.fullName || firebaseUser?.displayName || 'Library Student';

  // Ensure signed-in user has a public non-PII CommunityProfile document
  useEffect(() => {
    if (!firebaseUser) return;
    void ensureMyCommunityProfile({
      uid: firebaseUser.uid,
      displayName: fallbackDisplayName,
    });
  }, [firebaseUser, fallbackDisplayName]);

  // Bounded real-time listeners active only while Community Hub is mounted
  useEffect(() => {
    if (!firebaseUser) {
      setProfiles([]);
      setProfilesLoaded(false);
      setPosts([]);
      setMyReactions([]);
      setMyPollVotes([]);
      setMyQuizAttempts([]);
      setStudyRooms([]);
      setDmThreads([]);
      setReadCursors({});
      return;
    }

    const unsubProfiles = subscribeCommunityProfiles((items) => {
      setProfiles(items);
      setProfilesLoaded(true);
    });
    const unsubPosts = subscribeCommunityPosts(postLimit, setPosts);
    const unsubReactions = subscribeMyReactions(firebaseUser.uid, setMyReactions);
    const unsubVotes = subscribeMyPollVotes(firebaseUser.uid, setMyPollVotes);
    const unsubQuizzes = subscribeMyQuizAttempts(firebaseUser.uid, setMyQuizAttempts);
    const unsubRooms = subscribeStudyRooms(setStudyRooms);
    const unsubDms = subscribeMyDmThreads(firebaseUser.uid, setDmThreads);
    const unsubReads = subscribeMyChatReadCursors(firebaseUser.uid, setReadCursors);
    const unsubFollows = subscribeFollowGraph(firebaseUser.uid, (g) => {
      setMutualUids(g.mutualUids);
    });

    return () => {
      unsubProfiles();
      unsubPosts();
      unsubReactions();
      unsubVotes();
      unsubQuizzes();
      unsubRooms();
      unsubDms();
      unsubReads();
      unsubFollows();
    };
  }, [firebaseUser, postLimit]);

  const mutualKey = mutualUids.join(',');
  useEffect(() => {
    if (!firebaseUser) {
      setStatuses([]);
      return;
    }
    const list = mutualKey ? mutualKey.split(',') : [];
    return subscribeAccessibleStatuses(
      firebaseUser.uid,
      list,
      canModerateStatuses || canViewStatusAnalytics,
      setStatuses
    );
  }, [firebaseUser, mutualKey, canModerateStatuses, canViewStatusAnalytics]);

  const profilesMap = useMemo(() => {
    const map = new Map<string, CommunityProfile>();
    profiles.forEach((p) => map.set(p.uid, p));
    return map;
  }, [profiles]);

  const currentUserProfile: CommunityProfile = useMemo(() => {
    if (!firebaseUser) {
      return {
        uid: '',
        displayName: 'Student',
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
    }
    const existing = profilesMap.get(firebaseUser.uid);
    if (existing) return existing;
    return {
      uid: firebaseUser.uid,
      displayName: fallbackDisplayName,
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
  }, [firebaseUser, profilesMap, fallbackDisplayName]);

  const myReactionsMap = useMemo(() => {
    const map = new Map<string, CommunityReaction>();
    myReactions.forEach((r) => map.set(r.postId, r));
    return map;
  }, [myReactions]);

  const myPollVotesMap = useMemo(() => {
    const map = new Map<string, CommunityPollVote>();
    myPollVotes.forEach((v) => map.set(v.postId, v));
    return map;
  }, [myPollVotes]);

  const myQuizAttemptsMap = useMemo(() => {
    const map = new Map<string, CommunityQuizAttempt>();
    myQuizAttempts.forEach((q) => map.set(q.postId, q));
    return map;
  }, [myQuizAttempts]);

  const unreadChatCount = useMemo(() => {
    if (!firebaseUser) return 0;
    return [...studyRooms, ...dmThreads].filter((t) =>
      isThreadUnread(t, readCursors, firebaseUser.uid)
    ).length;
  }, [firebaseUser, studyRooms, dmThreads, readCursors]);

  const visibleProfilesCount = useMemo(() => {
    if (!firebaseUser) return 0;
    return profiles.filter((p) =>
      canViewStudentProfile({
        viewerUid: firebaseUser.uid,
        targetUid: p.uid,
        viewerIsAdmin: isAdmin,
        targetIsOfficialAdmin: Boolean(p.isOfficialAdmin || p.badge === 'Official Admin'),
        settings: ecosystemSettings,
      })
    ).length;
  }, [firebaseUser, profiles, isAdmin, ecosystemSettings]);

  // Sync active tab context with NotificationContext
  useEffect(() => {
    if (activeTab !== 'chat') {
      setActiveChatContext(activeTab, '');
    }
  }, [activeTab, setActiveChatContext]);

  // Handle pending navigation from phone, bell notifications, or status replies
  useEffect(() => {
    if (!pendingCommunityTarget) return;
    setActiveTab(pendingCommunityTarget.tab);
    if (pendingCommunityTarget.threadId) {
      setRequestedThreadId(pendingCommunityTarget.threadId);
    }
    if (pendingCommunityTarget.targetAuthorUid) {
      setPendingDmAuthorUid(pendingCommunityTarget.targetAuthorUid);
    }
    consumePendingCommunityTarget();
  }, [pendingCommunityTarget, consumePendingCommunityTarget]);

  // Handle direct navigation requests (e.g., bottom nav "Chat" tab)
  useEffect(() => {
    if (!tabRequest) return;
    setActiveTab(tabRequest.tab);
    onConsumeTabRequest?.();
  }, [tabRequest, onConsumeTabRequest]);

  const handleOpenDmWithUser = async (target: CommunityProfile) => {
    try {
      const thread = await openOrCreateDmThread(currentUserProfile, target);
      setRequestedThread(thread);
      setActiveTab('chat');
    } catch (error) {
      showToast(
        'Cannot message student',
        'error',
        error instanceof Error ? error.message : undefined
      );
    }
  };

  useEffect(() => {
    if (!pendingDmAuthorUid || !firebaseUser || !profilesLoaded) return;
    const targetUid = pendingDmAuthorUid;
    setPendingDmAuthorUid(null);
    if (targetUid === currentUserProfile.uid) return;
    const matchedStatus = statuses.find((s) => s.authorUid === targetUid);
    const targetProfile: CommunityProfile = profilesMap.get(targetUid) || {
      uid: targetUid,
      displayName: matchedStatus?.authorName || 'Student',
      studyTrack: 'MDCAT Aspirant',
      bio: '',
      avatarType: matchedStatus?.authorAvatarType || 'icon',
      avatarIcon: matchedStatus?.authorAvatarIcon || 'stethoscope',
      avatarColor: matchedStatus?.authorAvatarColor || 'emerald',
      avatarUrl: matchedStatus?.authorAvatarUrl || '',
      badge: '',
      allowDirectMessages: true,
      updatedAt: null,
    };
    void handleOpenDmWithUser(targetProfile);
  });

  if (!firebaseUser) {
    return (
      <section className="max-w-2xl mx-auto px-4 py-14">
        <div className="rounded-3xl border border-emerald-950/10 bg-white p-8 sm:p-10 text-center space-y-5 shadow-xs">
          <div className="flex justify-center">
            <BrandLogo size="lg" />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              MDCAT BLAZE · STUDENT COMMUNITY
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
              Join the Student Study Community
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed max-w-lg mx-auto">
              Sign in or create your free library account to share voice notes, study videos,
              documents, live polls, MCQ quizzes, and real-time study chat with classmates.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('auth')}
              className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-6 py-2.5 text-sm font-bold text-white hover:bg-emerald-900"
            >
              <UserPlus className="w-4 h-4" aria-hidden="true" />
              Sign In or Register
            </button>
            <button
              type="button"
              onClick={() => onNavigate('student')}
              className="min-h-[46px] inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Back to Library
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-9 space-y-6">
      {/* Community Profile & Header Strip */}
      <section className="rounded-3xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 text-white p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            <CommunityAvatar
              name={currentUserProfile.displayName}
              avatarType={currentUserProfile.avatarType}
              avatarIcon={currentUserProfile.avatarIcon}
              avatarColor={currentUserProfile.avatarColor}
              avatarUrl={currentUserProfile.avatarUrl}
              size="lg"
            />
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-semibold tracking-wider text-emerald-300">
                MDCAT BLAZE · STUDENT COMMUNITY
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white truncate flex items-center gap-2">
                <span className="truncate">{currentUserProfile.displayName}</span>
                {(currentUserProfile.isOfficialAdmin || isAdmin) && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-amber-300 text-emerald-950 px-2 py-0.5 text-[11px] font-bold shrink-0">
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    Official Admin
                  </span>
                )}
              </h1>
              <p className="text-xs sm:text-sm text-emerald-100/90">
                {currentUserProfile.studyTrack || 'MDCAT Aspirant'}
                {currentUserProfile.bio ? ` · ${currentUserProfile.bio}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setShortsOpen(true)}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-amber-300 px-4 py-2 text-xs sm:text-sm font-bold text-emerald-950 hover:bg-amber-200 transition-colors"
            >
              <Clapperboard className="w-4 h-4" aria-hidden="true" />
              MDCAT Shorts
            </button>
            <button
              type="button"
              onClick={() => setProfileEditorOpen(true)}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs sm:text-sm font-bold text-emerald-950 hover:bg-emerald-50 transition-colors"
            >
              <Camera className="w-4 h-4" aria-hidden="true" />
              Change Icon / Picture
            </button>
            <button
              type="button"
              onClick={() => onNavigate('student')}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-white/20 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Back to Home
            </button>
          </div>
        </div>
      </section>

      {/* Dismissible Phone Notifications Opt-In Prompt */}
      {permission === 'default' && !bannerDismissed && (
        <div className="rounded-2xl border border-emerald-200 bg-white px-4 py-3.5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900">
                Get phone alerts for new messages &amp; posts
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Receive instant notifications on your phone whenever classmates message you or share announcements and study posts.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            <button
              type="button"
              onClick={() => void requestPhoneAlerts()}
              className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-900 transition-colors"
            >
              <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
              Enable Alerts
            </button>
            <button
              type="button"
              onClick={dismissPromptBanner}
              aria-label="Dismiss notification prompt"
              className="w-10 h-10 rounded-xl border border-slate-200 flex items-center justify-center text-slate-500 hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Primary Community Navigation Tabs */}
      <nav
        aria-label="Community sections"
        className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-slate-200"
      >
        <button
          type="button"
          onClick={() => setActiveTab('feed')}
          className={`min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors ${
            activeTab === 'feed'
              ? 'border-emerald-800 text-emerald-950 bg-white rounded-t-xl'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Newspaper className="w-4 h-4" aria-hidden="true" />
          <span>Feed, Polls &amp; Quizzes</span>
          <span className="font-mono-tabular text-xs text-slate-500">({posts.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('chat')}
          className={`min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors ${
            activeTab === 'chat'
              ? 'border-emerald-800 text-emerald-950 bg-white rounded-t-xl'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <MessageCircle className="w-4 h-4" aria-hidden="true" />
          <span>Real-Time Study Chat</span>
          {unreadChatCount > 0 && (
            <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-700 text-white text-[11px] font-bold font-mono-tabular">
              {unreadChatCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('members')}
          className={`min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors ${
            activeTab === 'members'
              ? 'border-emerald-800 text-emerald-950 bg-white rounded-t-xl'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="w-4 h-4" aria-hidden="true" />
          <span>Students</span>
          <span className="font-mono-tabular text-xs text-slate-500">
            ({visibleProfilesCount})
          </span>
        </button>
      </nav>

      {/* Tab Content */}
      {activeTab === 'feed' && (
        <div className="space-y-6">
          <StudentStatusBar
            currentUserProfile={currentUserProfile}
            statuses={statuses}
            isAdmin={isAdmin}
            canPublishGlobalStatus={canPublishGlobalStatus}
            canModerateStatuses={canModerateStatuses}
            canViewStatusAnalytics={canViewStatusAnalytics}
            canManageStatusComments={canManageStatusComments}
            onReplyToAuthor={(authorUid) => {
              const matchedStatus = statuses.find((s) => s.authorUid === authorUid);
              const target: CommunityProfile = profilesMap.get(authorUid) || {
                uid: authorUid,
                displayName: matchedStatus?.authorName || 'Student',
                studyTrack: 'MDCAT Aspirant',
                bio: '',
                avatarType: matchedStatus?.authorAvatarType || 'icon',
                avatarIcon: matchedStatus?.authorAvatarIcon || 'stethoscope',
                avatarColor: matchedStatus?.authorAvatarColor || 'emerald',
                avatarUrl: matchedStatus?.authorAvatarUrl || '',
                badge: '',
                allowDirectMessages: true,
                updatedAt: null,
              };
              void handleOpenDmWithUser(target);
            }}
          />
          <CommunityFeed
            currentUserProfile={currentUserProfile}
            isAdmin={isAdmin}
            canModeratePosts={canModeratePosts}
            canModerateStatuses={canModerateStatuses}
            ecosystemSettings={ecosystemSettings}
            statuses={statuses}
            posts={posts}
            profilesMap={profilesMap}
            myReactionsMap={myReactionsMap}
            myPollVotesMap={myPollVotesMap}
            myQuizAttemptsMap={myQuizAttemptsMap}
            hasMorePosts={posts.length >= postLimit}
            onLoadMorePosts={() => setPostLimit((prev) => prev + FEED_PAGE_INCREMENT)}
            onOpenDmWithUser={handleOpenDmWithUser}
            onReportContent={setReportTarget}
          />
        </div>
      )}

      {activeTab === 'chat' && (
        <CommunityChat
          currentUserProfile={currentUserProfile}
          isAdmin={isAdmin}
          ecosystemSettings={ecosystemSettings}
          studyRooms={studyRooms}
          dmThreads={dmThreads}
          readCursors={readCursors}
          profiles={profiles}
          profilesMap={profilesMap}
          requestedThread={requestedThread}
          requestedThreadId={requestedThreadId}
          onConsumeRequestedThread={() => setRequestedThread(null)}
          onConsumeRequestedThreadId={() => setRequestedThreadId(null)}
          onReportContent={setReportTarget}
          onFullScreenChange={onChatFullScreenChange}
        />
      )}

      {activeTab === 'members' && (
        <CommunityDirectory
          currentUserId={currentUserProfile.uid}
          currentUserProfile={currentUserProfile}
          profiles={profiles}
          posts={posts}
          statuses={statuses}
          isAdmin={isAdmin}
          ecosystemSettings={ecosystemSettings}
          canModeratePosts={canModeratePosts}
          canModerateStatuses={canModerateStatuses}
          onMessageStudent={handleOpenDmWithUser}
          onReportContent={setReportTarget}
        />
      )}

      {/* Profile Customizer Modal */}
      <ProfileCustomizerModal
        open={profileEditorOpen}
        profile={currentUserProfile}
        onClose={() => setProfileEditorOpen(false)}
      />

      {/* MDCAT Shorts Modal */}
      <MdcatShortsModal
        open={shortsOpen}
        onClose={() => setShortsOpen(false)}
        currentUserProfile={currentUserProfile}
      />

      {/* Content Report Modal */}
      <ReportModal
        target={reportTarget}
        reporterUid={currentUserProfile.uid}
        reporterName={currentUserProfile.displayName}
        onClose={() => setReportTarget(null)}
      />
    </div>
  );
}
