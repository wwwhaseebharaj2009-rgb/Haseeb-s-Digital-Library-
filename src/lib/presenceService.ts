import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import { awaitFastWrite } from './libraryService';
import { formatRelativeTime, ID_PATTERN, sanitizeText } from './validation';
import type { CommunityFollow, PresenceState, UserPresence } from '../types/library';

export const PRESENCE_HEARTBEAT_MS = 45_000;
export const PRESENCE_ONLINE_THRESHOLD_MS = 115_000;

export function isPresenceOnline(
  presence: UserPresence | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!presence || presence.state !== 'online') return false;
  if (!presence.lastActiveAt) return false;
  try {
    const activeAt = presence.lastActiveAt.toMillis();
    return nowMs - activeAt <= PRESENCE_ONLINE_THRESHOLD_MS;
  } catch {
    return false;
  }
}

export function formatPresenceLabel(
  presence: UserPresence | null | undefined,
  nowMs: number = Date.now()
): string {
  if (isPresenceOnline(presence, nowMs)) {
    return 'Online';
  }
  if (presence?.lastActiveAt) {
    return `Last seen ${formatRelativeTime(presence.lastActiveAt)}`;
  }
  return 'Offline';
}

export async function setMyPresence(
  uid: string,
  state: PresenceState,
  currentArea: string = 'Library'
): Promise<void> {
  if (!ID_PATTERN.test(uid)) return;
  try {
    await setDoc(doc(db, 'user_presence', uid), {
      uid,
      state,
      currentArea: sanitizeText(currentArea || 'Library', 40),
      lastActiveAt: serverTimestamp(),
    });
  } catch {
    // Presence updates are non-blocking background heartbeats
  }
}

export async function followStudent(params: {
  followerUid: string;
  followerName: string;
  targetUid: string;
  targetName: string;
}): Promise<void> {
  if (!ID_PATTERN.test(params.followerUid) || !ID_PATTERN.test(params.targetUid)) {
    throw new Error('Invalid student profile.');
  }
  if (params.followerUid === params.targetUid) {
    throw new Error('You cannot follow yourself.');
  }

  const followId = `${params.followerUid}__${params.targetUid}`;
  const docPath = `community_follows/${followId}`;
  try {
    await awaitFastWrite(
      setDoc(doc(db, 'community_follows', followId), {
        id: followId,
        followerUid: params.followerUid,
        targetUid: params.targetUid,
        followerName: sanitizeText(params.followerName || 'Student', 120) || 'Student',
        targetName: sanitizeText(params.targetName || 'Student', 120) || 'Student',
        createdAt: serverTimestamp(),
      }),
      OperationType.CREATE,
      docPath
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function unfollowStudent(
  followerUid: string,
  targetUid: string
): Promise<void> {
  if (!ID_PATTERN.test(followerUid) || !ID_PATTERN.test(targetUid)) return;
  const followId = `${followerUid}__${targetUid}`;
  const docPath = `community_follows/${followId}`;
  try {
    await awaitFastWrite(
      deleteDoc(doc(db, 'community_follows', followId)),
      OperationType.DELETE,
      docPath
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export function subscribeMyFollowing(
  uid: string,
  onData: (items: CommunityFollow[]) => void
): Unsubscribe {
  const path = 'community_follows';
  const q = query(collection(db, path), where('followerUid', '==', uid), limit(200));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<CommunityFollow, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeMyFollowers(
  uid: string,
  onData: (items: CommunityFollow[]) => void
): Unsubscribe {
  const path = 'community_follows';
  const q = query(collection(db, path), where('targetUid', '==', uid), limit(200));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<CommunityFollow, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeAllPresenceForAdmin(
  onData: (map: Record<string, UserPresence>) => void
): Unsubscribe {
  const path = 'user_presence';
  const q = query(collection(db, path), limit(300));

  return onSnapshot(
    q,
    (snapshot) => {
      const map: Record<string, UserPresence> = {};
      snapshot.docs.forEach((d) => {
        map[d.id] = {
          ...(d.data() as Omit<UserPresence, 'uid'>),
          uid: d.id,
        };
      });
      onData(map);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribePresenceForMutualUids(
  uids: string[],
  onData: (map: Record<string, UserPresence>) => void
): Unsubscribe {
  const uniqueUids = Array.from(new Set(uids.filter((id) => ID_PATTERN.test(id)))).slice(0, 60);
  if (uniqueUids.length === 0) {
    onData({});
    return () => {};
  }

  let currentMap: Record<string, UserPresence> = {};
  const emit = () => onData({ ...currentMap });

  const unsubs = uniqueUids.map((targetUid) =>
    onSnapshot(
      doc(db, 'user_presence', targetUid),
      (snap) => {
        if (snap.exists()) {
          currentMap = {
            ...currentMap,
            [targetUid]: {
              ...(snap.data() as Omit<UserPresence, 'uid'>),
              uid: targetUid,
            },
          };
        } else if (targetUid in currentMap) {
          const next = { ...currentMap };
          delete next[targetUid];
          currentMap = next;
        }
        emit();
      },
      () => {
        // Mutual follow revoked or offline doc absent — remove safely without throwing
        if (targetUid in currentMap) {
          const next = { ...currentMap };
          delete next[targetUid];
          currentMap = next;
          emit();
        }
      }
    )
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}
