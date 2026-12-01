import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  followStudent,
  formatPresenceLabel,
  isPresenceOnline,
  PRESENCE_HEARTBEAT_MS,
  setMyPresence,
  subscribeAllPresenceForAdmin,
  subscribeMyFollowers,
  subscribeMyFollowing,
  subscribePresenceForMutualUids,
  unfollowStudent,
} from '../lib/presenceService';
import type { AppView, CommunityFollow, UserPresence } from '../types/library';
import { useAuth } from './AuthContext';

export interface PresenceDisplayInfo {
  canView: boolean;
  online: boolean;
  label: string;
  area?: string;
}

interface PresenceContextValue {
  following: CommunityFollow[];
  followers: CommunityFollow[];
  followingUids: Set<string>;
  followerUids: Set<string>;
  mutualUids: string[];
  mutualSet: Set<string>;
  presenceMap: Record<string, UserPresence>;
  nowMs: number;
  togglingFollowUid: string | null;
  toggleFollow: (targetUid: string, targetName: string) => Promise<boolean>;
  isFollowing: (targetUid: string) => boolean;
  isFollower: (targetUid: string) => boolean;
  isMutualFollow: (targetUid: string) => boolean;
  getPresenceInfo: (targetUid: string) => PresenceDisplayInfo;
}

const PresenceContext = createContext<PresenceContextValue | undefined>(undefined);

function viewToAreaLabel(view: AppView): string {
  if (view === 'community') return 'Community';
  if (view === 'admin') return 'Admin Console';
  if (view === 'ai-tutor') return 'AI Tutor';
  if (view === 'browser') return 'Study Browser';
  if (view === 'profile') return 'Profile';
  return 'Library';
}

export function PresenceProvider({
  activeView,
  children,
}: {
  activeView: AppView;
  children: React.ReactNode;
}) {
  const { firebaseUser, profile, isAdmin } = useAuth();
  const uid = firebaseUser?.uid || '';
  const displayName =
    profile?.fullName || firebaseUser?.displayName || 'Library Student';
  const currentArea = viewToAreaLabel(activeView);

  const [following, setFollowing] = useState<CommunityFollow[]>([]);
  const [followers, setFollowers] = useState<CommunityFollow[]>([]);
  const [presenceMap, setPresenceMap] = useState<Record<string, UserPresence>>({});
  const [togglingFollowUid, setTogglingFollowUid] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // 30-second UI clock ticker so stale online sessions transition cleanly to Offline
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Own Online / Offline presence heartbeat while signed in
  useEffect(() => {
    if (!uid) return;

    const reportOnline = () => {
      if (document.visibilityState === 'visible') {
        void setMyPresence(uid, 'online', currentArea);
      }
    };

    const reportOffline = () => {
      void setMyPresence(uid, 'offline', currentArea);
    };

    void setMyPresence(uid, 'online', currentArea);

    const heartbeatId = window.setInterval(reportOnline, PRESENCE_HEARTBEAT_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void setMyPresence(uid, 'online', currentArea);
      } else {
        void setMyPresence(uid, 'offline', currentArea);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', reportOffline);
    window.addEventListener('beforeunload', reportOffline);

    return () => {
      window.clearInterval(heartbeatId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', reportOffline);
      window.removeEventListener('beforeunload', reportOffline);
    };
  }, [uid, currentArea]);

  // Subscribe to who I follow & who follows me
  useEffect(() => {
    if (!uid) {
      setFollowing([]);
      setFollowers([]);
      return;
    }

    const unsubFollowing = subscribeMyFollowing(uid, setFollowing);
    const unsubFollowers = subscribeMyFollowers(uid, setFollowers);
    return () => {
      unsubFollowing();
      unsubFollowers();
    };
  }, [uid]);

  const followingUids = useMemo(
    () => new Set(following.map((f) => f.targetUid)),
    [following]
  );

  const followerUids = useMemo(
    () => new Set(followers.map((f) => f.followerUid)),
    [followers]
  );

  const mutualUids = useMemo(
    () =>
      following
        .map((f) => f.targetUid)
        .filter((targetUid) => followerUids.has(targetUid))
        .sort(),
    [following, followerUids]
  );

  const mutualSet = useMemo(() => new Set(mutualUids), [mutualUids]);
  const mutualKey = mutualUids.join(',');

  // Subscribe to presence: ALL users for Admin, or mutual followers + self for Students
  useEffect(() => {
    if (!uid) {
      setPresenceMap({});
      return;
    }

    if (isAdmin) {
      return subscribeAllPresenceForAdmin(setPresenceMap);
    }

    const watchIds = mutualKey ? mutualKey.split(',') : [];
    return subscribePresenceForMutualUids(watchIds, setPresenceMap);
  }, [uid, isAdmin, mutualKey]);

  const toggleFollow = useCallback(
    async (targetUid: string, targetName: string): Promise<boolean> => {
      if (!uid) {
        throw new Error('Sign in to follow students.');
      }
      setTogglingFollowUid(targetUid);
      try {
        if (followingUids.has(targetUid)) {
          await unfollowStudent(uid, targetUid);
          return false;
        }
        await followStudent({
          followerUid: uid,
          followerName: displayName,
          targetUid,
          targetName,
        });
        return true;
      } finally {
        setTogglingFollowUid(null);
      }
    },
    [uid, displayName, followingUids]
  );

  const isFollowing = useCallback(
    (targetUid: string) => followingUids.has(targetUid),
    [followingUids]
  );

  const isFollower = useCallback(
    (targetUid: string) => followerUids.has(targetUid),
    [followerUids]
  );

  const isMutualFollow = useCallback(
    (targetUid: string) => mutualSet.has(targetUid),
    [mutualSet]
  );

  const getPresenceInfo = useCallback(
    (targetUid: string): PresenceDisplayInfo => {
      if (!uid || !targetUid) {
        return { canView: false, online: false, label: '' };
      }
      if (targetUid === uid) {
        return {
          canView: true,
          online: true,
          label: 'Online',
          area: currentArea,
        };
      }
      const canView = isAdmin || mutualSet.has(targetUid);
      if (!canView) {
        return { canView: false, online: false, label: '' };
      }
      const rec = presenceMap[targetUid];
      const online = isPresenceOnline(rec, nowMs);
      return {
        canView: true,
        online,
        label: formatPresenceLabel(rec, nowMs),
        area: online ? rec?.currentArea : undefined,
      };
    },
    [uid, isAdmin, mutualSet, presenceMap, nowMs, currentArea]
  );

  const value = useMemo<PresenceContextValue>(
    () => ({
      following,
      followers,
      followingUids,
      followerUids,
      mutualUids,
      mutualSet,
      presenceMap,
      nowMs,
      togglingFollowUid,
      toggleFollow,
      isFollowing,
      isFollower,
      isMutualFollow,
      getPresenceInfo,
    }),
    [
      following,
      followers,
      followingUids,
      followerUids,
      mutualUids,
      mutualSet,
      presenceMap,
      nowMs,
      togglingFollowUid,
      toggleFollow,
      isFollowing,
      isFollower,
      isMutualFollow,
      getPresenceInfo,
    ]
  );

  return <PresenceContext.Provider value={value}>{children}</PresenceContext.Provider>;
}

export function usePresence(): PresenceContextValue {
  const ctx = useContext(PresenceContext);
  if (!ctx) {
    throw new Error('usePresence must be used within PresenceProvider');
  }
  return ctx;
}
