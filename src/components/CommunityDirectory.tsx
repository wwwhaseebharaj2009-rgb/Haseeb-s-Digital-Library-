import { useMemo, useState } from 'react';
import {
  Ban,
  Eye,
  GraduationCap,
  Lock,
  MessageCircle,
  Phone,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { usePresence } from '../contexts/PresenceContext';
import { useToast } from '../contexts/ToastContext';
import { useLiveCalls } from './LiveCallManager';
import { canViewStudentProfile } from '../lib/callAndLectureService';
import { STUDY_TRACKS } from '../lib/validation';
import type {
  CommunityPost,
  CommunityProfile,
  EcosystemSettings,
  StudentStatusItem,
} from '../types/library';
import { CommunityAvatar } from './CommunityAvatar';
import { CommunityProfileInspectorModal } from './CommunityProfileInspectorModal';
import type { ReportTargetPayload } from './ReportModal';

interface CommunityDirectoryProps {
  currentUserId: string;
  currentUserProfile?: CommunityProfile;
  profiles: CommunityProfile[];
  posts?: CommunityPost[];
  statuses?: StudentStatusItem[];
  isAdmin?: boolean;
  ecosystemSettings?: EcosystemSettings | null;
  canModeratePosts?: boolean;
  canModerateStatuses?: boolean;
  onMessageStudent: (target: CommunityProfile) => Promise<void> | void;
  onReportContent?: (target: ReportTargetPayload) => void;
}

type DirectoryFilter = 'all' | 'mutual' | 'following' | 'followers';

export function CommunityDirectory({
  currentUserId,
  currentUserProfile,
  profiles,
  posts = [],
  statuses = [],
  isAdmin = false,
  ecosystemSettings = null,
  canModeratePosts = false,
  canModerateStatuses = false,
  onMessageStudent,
  onReportContent,
}: CommunityDirectoryProps) {
  const { showToast } = useToast();
  const { canCallUser, startCall, activeCall } = useLiveCalls();
  const {
    followingUids,
    followerUids,
    mutualUids,
    togglingFollowUid,
    toggleFollow,
    isFollowing,
    isFollower,
    isMutualFollow,
    getPresenceInfo,
  } = usePresence();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTrack, setSelectedTrack] = useState<string>('ALL');
  const [relationFilter, setRelationFilter] = useState<DirectoryFilter>('all');
  const [openingUid, setOpeningUid] = useState<string | null>(null);
  const [inspectedMember, setInspectedMember] = useState<CommunityProfile | null>(null);

  const blockedSet = useMemo(
    () => new Set(currentUserProfile?.blockedUids || []),
    [currentUserProfile?.blockedUids]
  );

  const effectiveSelfProfile: CommunityProfile = useMemo(() => {
    if (currentUserProfile) return currentUserProfile;
    const matched = profiles.find((p) => p.uid === currentUserId);
    if (matched) return matched;
    return {
      uid: currentUserId,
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
  }, [currentUserProfile, profiles, currentUserId]);

  const visibleProfiles = useMemo(() => {
    return profiles.filter((p) =>
      canViewStudentProfile({
        viewerUid: currentUserId,
        targetUid: p.uid,
        viewerIsAdmin: isAdmin,
        targetIsOfficialAdmin: Boolean(p.isOfficialAdmin || p.badge === 'Official Admin'),
        settings: ecosystemSettings,
      })
    );
  }, [profiles, currentUserId, isAdmin, ecosystemSettings]);

  const onlineMutualCount = useMemo(() => {
    return visibleProfiles.filter(
      (p) => p.uid !== currentUserId && getPresenceInfo(p.uid).online
    ).length;
  }, [visibleProfiles, currentUserId, getPresenceInfo]);

  const filteredProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleProfiles
      .filter((p) => {
        if (relationFilter === 'mutual' && !isMutualFollow(p.uid)) return false;
        if (relationFilter === 'following' && !followingUids.has(p.uid)) return false;
        if (relationFilter === 'followers' && !followerUids.has(p.uid)) return false;
        if (selectedTrack !== 'ALL' && p.studyTrack !== selectedTrack) return false;
        if (!q) return true;
        return `${p.displayName} ${p.username || ''} ${p.educationInfo || ''} ${p.studyTrack} ${p.bio} ${p.badge}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        if (a.uid === currentUserId) return -1;
        if (b.uid === currentUserId) return 1;
        const aOnline = getPresenceInfo(a.uid).online ? 1 : 0;
        const bOnline = getPresenceInfo(b.uid).online ? 1 : 0;
        if (aOnline !== bOnline) return bOnline - aOnline;
        return a.displayName.localeCompare(b.displayName);
      });
  }, [
    visibleProfiles,
    searchQuery,
    selectedTrack,
    relationFilter,
    currentUserId,
    followingUids,
    followerUids,
    isMutualFollow,
    getPresenceInfo,
  ]);

  const handleToggleFollow = async (member: CommunityProfile) => {
    try {
      const nowFollowing = await toggleFollow(member.uid, member.displayName);
      if (nowFollowing) {
        const mutualNow = followerUids.has(member.uid);
        showToast(
          mutualNow ? `You and ${member.displayName} follow each other` : `Following ${member.displayName}`,
          'success',
          mutualNow
            ? 'Live online/offline status is now visible between both of you.'
            : 'Once they follow back, you will both see live online/offline status.'
        );
      } else {
        showToast(`Unfollowed ${member.displayName}`, 'info');
      }
    } catch (err) {
      showToast(
        'Follow update failed',
        'error',
        err instanceof Error ? err.message : undefined
      );
    }
  };

  return (
    <div className="space-y-5">
      {!isAdmin && ecosystemSettings?.studentProfileVisibility !== 'public' && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-950">
          <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong>Student Privacy Active:</strong> Peer profile browsing is managed by the
            Administrator. Only your own profile, Official Admins, and administrator-approved
            connections appear here.
          </p>
        </div>
      )}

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
              placeholder="Search classmates by name, @username, college, or bio..."
              className="w-full min-h-[42px] rounded-xl border border-slate-300 pl-10 pr-4 py-2 text-sm focus:border-emerald-700 focus:outline-none"
            />
          </div>
          <select
            aria-label="Filter by academic track"
            value={selectedTrack}
            onChange={(e) => setSelectedTrack(e.target.value)}
            className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
          >
            <option value="ALL">All Study Tracks</option>
            {STUDY_TRACKS.map((track) => (
              <option key={track} value={track}>
                {track}
              </option>
            ))}
          </select>
        </div>

        {/* Relationship & Live Status Filters */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All (${visibleProfiles.length})` },
                { id: 'mutual', label: `Mutual (${mutualUids.length})` },
                { id: 'following', label: `Following (${followingUids.size})` },
                { id: 'followers', label: `Followers (${followerUids.size})` },
              ] as const
            ).map((tab) => {
              const active = relationFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRelationFilter(tab.id)}
                  className={`min-h-[36px] rounded-xl px-3 py-1.5 text-xs font-semibold font-mono-tabular transition-colors ${
                    active
                      ? 'bg-emerald-800 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <p className="text-xs text-slate-500 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
            <span>
              <strong className="font-mono-tabular text-slate-800">{onlineMutualCount}</strong>{' '}
              visible online · Tap any student to view full profile
            </span>
          </p>
        </div>
      </section>

      {filteredProfiles.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <Users className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="font-display text-base font-bold text-slate-900">
            No matching students found
          </p>
          <p className="text-xs text-slate-500">
            Try switching filters or clearing your search query.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProfiles.map((member) => {
            const isSelf = member.uid === currentUserId;
            const iFollow = isFollowing(member.uid);
            const followsMe = isFollower(member.uid);
            const mutual = isMutualFollow(member.uid);
            const presence = getPresenceInfo(member.uid);
            const isToggling = togglingFollowUid === member.uid;
            const isBlocked = blockedSet.has(member.uid);

            return (
              <div
                key={member.uid}
                className="rounded-3xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4 shadow-2xs hover:border-emerald-300 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => setInspectedMember(member)}
                  className="flex items-start gap-3.5 min-w-0 text-left group"
                >
                  <CommunityAvatar
                    name={member.displayName}
                    avatarType={member.avatarType}
                    avatarIcon={member.avatarIcon}
                    avatarColor={member.avatarColor}
                    avatarUrl={member.avatarUrl}
                    size="lg"
                    presenceState={
                      presence.canView ? (presence.online ? 'online' : 'offline') : null
                    }
                  />
                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-base font-bold text-slate-900 group-hover:text-emerald-800 truncate flex items-center gap-1.5">
                        <span className="truncate">
                          {member.displayName}
                          {isSelf ? ' (You)' : ''}
                        </span>
                        {(member.isOfficialAdmin || member.badge === 'Official Admin') && (
                          <span
                            title="MDCAT Blaze Official Admin"
                            className="inline-flex items-center gap-1 rounded-md bg-amber-100 border border-amber-300 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 shrink-0"
                          >
                            <ShieldCheck className="w-3 h-3 text-emerald-800" aria-hidden="true" />
                            Admin
                          </span>
                        )}
                        {isBlocked && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 shrink-0">
                            <Ban className="w-2.5 h-2.5" />
                            Blocked
                          </span>
                        )}
                      </h3>
                    </div>

                    {member.username && (
                      <p className="text-[11px] font-mono-tabular font-semibold text-emerald-700 truncate">
                        @{member.username}
                      </p>
                    )}

                    <p className="text-xs text-slate-500">
                      <span className="font-semibold text-emerald-800">
                        {member.studyTrack || 'MDCAT Aspirant'}
                      </span>
                      {member.badge ? ` · ${member.badge}` : ''}
                    </p>

                    {member.educationInfo && (
                      <p className="text-[11px] text-slate-500 inline-flex items-center gap-1 truncate max-w-full">
                        <GraduationCap className="w-3 h-3 text-amber-600 shrink-0" />
                        <span className="truncate">{member.educationInfo}</span>
                      </p>
                    )}

                    {/* Presence / Follow Status Line */}
                    {presence.canView ? (
                      <p className="text-xs flex items-center gap-1.5 font-medium">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            presence.online ? 'bg-emerald-500' : 'bg-slate-300'
                          }`}
                        />
                        <span className={presence.online ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                          {presence.online
                            ? `Online${presence.area ? ` · ${presence.area}` : ''}`
                            : presence.label}
                        </span>
                        {mutual && !isSelf && (
                          <span className="text-slate-400">· Mutual</span>
                        )}
                      </p>
                    ) : (
                      <p className="text-[11px] font-medium text-slate-500">
                        {followsMe
                          ? 'Follows you · Follow back for live status'
                          : iFollow
                          ? 'Following · Waiting for follow back'
                          : 'Tap card to inspect full profile'}
                      </p>
                    )}

                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed pt-0.5">
                      {member.bio || 'Preparing alongside the MDCAT Blaze community.'}
                    </p>
                  </div>
                </button>

                <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setInspectedMember(member)}
                    className="min-h-[40px] inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    title="View full student profile"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Profile
                  </button>

                  {!isSelf && (
                    <>
                      <button
                        type="button"
                        disabled={isToggling}
                        onClick={() => void handleToggleFollow(member)}
                        className={`min-h-[40px] inline-flex items-center justify-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
                          iFollow
                            ? 'border border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                            : 'border border-slate-300 bg-white text-slate-800 hover:border-emerald-400 hover:bg-emerald-50/60'
                        }`}
                      >
                        {iFollow ? (
                          <>
                            <UserCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{mutual ? 'Mutual' : 'Following'}</span>
                          </>
                        ) : (
                          <>
                            <UserPlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{followsMe ? 'Back' : 'Follow'}</span>
                          </>
                        )}
                      </button>

                      {member.allowDirectMessages !== false ? (
                        <button
                          type="button"
                          disabled={openingUid !== null || isBlocked}
                          onClick={async () => {
                            if (openingUid) return;
                            setOpeningUid(member.uid);
                            try {
                              await onMessageStudent(member);
                            } finally {
                              setOpeningUid(null);
                            }
                          }}
                          className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 transition-colors"
                        >
                          <MessageCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{openingUid === member.uid ? '...' : 'Message'}</span>
                        </button>
                      ) : (
                        <div className="flex-1 min-h-[40px] flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-500">
                          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Rooms Only</span>
                        </div>
                      )}
                      {!isSelf && canCallUser(member.uid) && (
                        <button
                          type="button"
                          disabled={Boolean(activeCall) || isBlocked}
                          onClick={() => void startCall(member.uid, member.displayName)}
                          title={`Call ${member.displayName}`}
                          className="min-h-[40px] inline-flex items-center justify-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 transition-colors"
                        >
                          <Phone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Call</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <CommunityProfileInspectorModal
        target={inspectedMember}
        currentUserProfile={effectiveSelfProfile}
        posts={posts}
        statuses={statuses}
        isAdmin={isAdmin}
        ecosystemSettings={ecosystemSettings}
        canModeratePosts={canModeratePosts}
        canModerateStatuses={canModerateStatuses}
        onClose={() => setInspectedMember(null)}
        onMessageStudent={onMessageStudent}
        onReportContent={onReportContent}
      />
    </div>
  );
}
