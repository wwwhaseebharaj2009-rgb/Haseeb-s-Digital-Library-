import {
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  compressCommunityImageToDataUrl,
  readSmallFileAsDataUrl,
} from './coverUtils';
import { handleFirestoreError, logFirestoreListenerError, OperationType } from './firestoreErrors';
import { awaitFastWrite, safeDeleteStorageObject } from './libraryService';
import {
  detectShortMediaPlatform,
  FIELD_LIMITS,
  generateSafeId,
  ID_PATTERN,
  sanitizeText,
} from './validation';
import type {
  CommunityFollow,
  CommunityProfile,
  EmojiReaction,
  MdcatShortItem,
  MdcatShortMediaType,
  MediaComment,
  SafetyAlertItem,
  ShortVideoPlatform,
  StatusViewRecord,
  StudentStatusItem,
  SupportInternalNote,
  SupportTicket,
  SupportTicketStatus,
  VideoUpdateItem,
} from '../types/library';

export const STATUS_LIFETIME_MS = 24 * 60 * 60 * 1000;

// ============================================================================
// MODULE 12 & 13: FOLLOW GRAPH & OFFICIAL ADMIN PROFILE
// ============================================================================

export interface FollowGraphState {
  followingUids: string[];
  followerUids: string[];
  mutualUids: string[];
}

export function subscribeFollowGraph(
  uid: string,
  onData: (state: FollowGraphState) => void
): Unsubscribe {
  let following: string[] = [];
  let followers: string[] = [];

  const emit = () => {
    const followerSet = new Set(followers);
    const mutual = following.filter((targetUid) => followerSet.has(targetUid));
    onData({
      followingUids: following,
      followerUids: followers,
      mutualUids: mutual,
    });
  };

  const unsubFollowing = onSnapshot(
    query(collection(db, 'community_follows'), where('followerUid', '==', uid)),
    (snap) => {
      following = snap.docs.map((d) => (d.data() as CommunityFollow).targetUid);
      emit();
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, 'community_follows');
      following = [];
      emit();
    }
  );

  const unsubFollowers = onSnapshot(
    query(collection(db, 'community_follows'), where('targetUid', '==', uid)),
    (snap) => {
      followers = snap.docs.map((d) => (d.data() as CommunityFollow).followerUid);
      emit();
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, 'community_follows');
      followers = [];
      emit();
    }
  );

  return () => {
    unsubFollowing();
    unsubFollowers();
  };
}

export async function ensureOfficialAdminCommunityBadge(input: {
  uid: string;
  displayName: string;
}): Promise<void> {
  if (!ID_PATTERN.test(input.uid)) return;
  try {
    await updateDoc(doc(db, 'community_profiles', input.uid), {
      isOfficialAdmin: true,
      badge: 'Official Admin',
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore if profile not created yet; ensureMyCommunityProfile creates it first
  }
}

export async function updateLeaderboardOptOut(uid: string, optOut: boolean): Promise<void> {
  if (!ID_PATTERN.test(uid)) return;
  await awaitFastWrite(
    updateDoc(doc(db, 'community_profiles', uid), {
      leaderboardOptOut: Boolean(optOut),
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    `community_profiles/${uid}`
  );
}

// ============================================================================
// MODULE 1: 24-HOUR STUDENT STATUSES (GLOBAL ADMIN + MUTUAL FOLLOW + VIEWERS + COMMENTS)
// ============================================================================

export function subscribeAccessibleStatuses(
  myUid: string,
  mutualUids: string[],
  canModerateAll: boolean,
  onData: (statuses: StudentStatusItem[]) => void
): Unsubscribe {
  const path = 'student_statuses';

  if (canModerateAll) {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
    return onSnapshot(
      q,
      (snap) => {
        const now = Date.now();
        const items = snap.docs
          .map((d) => ({ ...(d.data() as Omit<StudentStatusItem, 'id'>), id: d.id }))
          .filter((s) => s.expiresAtMs > now);
        onData(items);
      },
      (err) => {
        logFirestoreListenerError(err, OperationType.LIST, path);
        onData([]);
      }
    );
  }

  // Scoped per-author queries + Global Admin statuses so every student sees Global statuses
  const targetAuthors = Array.from(new Set([myUid, ...mutualUids])).slice(0, 20);
  const byBucket = new Map<string, StudentStatusItem[]>();

  const emitAll = () => {
    const now = Date.now();
    const dedup = new Map<string, StudentStatusItem>();
    byBucket.forEach((list) => {
      list.forEach((item) => {
        if (item.expiresAtMs > now) {
          dedup.set(item.id, item);
        }
      });
    });
    const merged = Array.from(dedup.values());
    merged.sort((a, b) => (b.createdAt?.toMillis() ?? now) - (a.createdAt?.toMillis() ?? now));
    onData(merged);
  };

  const unsubs = targetAuthors.map((authorUid) =>
    onSnapshot(
      query(collection(db, path), where('authorUid', '==', authorUid), limit(10)),
      (snap) => {
        const items = snap.docs.map((d) => ({
          ...(d.data() as Omit<StudentStatusItem, 'id'>),
          id: d.id,
        }));
        byBucket.set(`author_${authorUid}`, items);
        emitAll();
      },
      () => {
        // Ignore transient unfollow transition rejections cleanly
      }
    )
  );

  // Global admin status broadcast channel visible to all students
  const unsubGlobal = onSnapshot(
    query(collection(db, path), where('isGlobal', '==', true), limit(25)),
    (snap) => {
      const items = snap.docs.map((d) => ({
        ...(d.data() as Omit<StudentStatusItem, 'id'>),
        id: d.id,
      }));
      byBucket.set('__global__', items);
      emitAll();
    },
    () => {
      // Non-critical if rules are refreshing
    }
  );

  return () => {
    unsubs.forEach((u) => u());
    unsubGlobal();
  };
}

export function subscribeGlobalAdminStatuses(
  onData: (statuses: StudentStatusItem[]) => void
): Unsubscribe {
  const path = 'student_statuses';
  return onSnapshot(
    query(collection(db, path), where('isGlobal', '==', true), limit(20)),
    (snap) => {
      const now = Date.now();
      const items = snap.docs
        .map((d) => ({ ...(d.data() as Omit<StudentStatusItem, 'id'>), id: d.id }))
        .filter((s) => s.expiresAtMs > now)
        .sort((a, b) => (b.createdAt?.toMillis() ?? now) - (a.createdAt?.toMillis() ?? now));
      onData(items);
    },
    () => {
      // Avoid crashing global listener on offline/transient permission errors
    }
  );
}

export async function createStudentStatus(input: {
  author: CommunityProfile;
  mediaType: 'text' | 'image';
  caption: string;
  bgColor: string;
  file?: File | null;
  isGlobal?: boolean;
  externalVideoUrl?: string;
  onProgress?: (pct: number) => void;
}): Promise<string> {
  if (!ID_PATTERN.test(input.author.uid)) {
    throw new Error('Sign in to share a 24-hour status.');
  }
  const statusId = generateSafeId('sts');
  let mediaUrl = '';

  if (input.mediaType === 'image') {
    if (!input.file) {
      throw new Error('Please choose a photo for your status.');
    }
    input.onProgress?.(35);
    mediaUrl = await compressCommunityImageToDataUrl(input.file, 900, 145000);
    input.onProgress?.(100);
  }

  let cleanExternalUrl = '';
  let externalPlatform: ShortVideoPlatform | '' = '';
  if (input.externalVideoUrl && input.externalVideoUrl.trim()) {
    const detected = detectShortMediaPlatform(input.externalVideoUrl.trim());
    if (!detected) {
      throw new Error(
        'External video link must be a valid YouTube, TikTok, Instagram Reel, or Facebook Reel URL.'
      );
    }
    cleanExternalUrl = detected.canonicalUrl;
    externalPlatform = detected.platform;
  }

  const cleanCaption = sanitizeText(input.caption, 500);
  if (input.mediaType === 'text' && !cleanCaption && !cleanExternalUrl) {
    throw new Error('Please write something or attach an external video link for your status.');
  }

  await awaitFastWrite(
    setDoc(doc(db, 'student_statuses', statusId), {
      id: statusId,
      authorUid: input.author.uid,
      authorName: sanitizeText(input.author.displayName || 'Student', 120),
      authorAvatarType: input.author.avatarType || 'icon',
      authorAvatarIcon: sanitizeText(input.author.avatarIcon || 'stethoscope', 40),
      authorAvatarColor: sanitizeText(input.author.avatarColor || 'emerald', 30),
      authorAvatarUrl: sanitizeText(input.author.avatarUrl || '', 150000),
      mediaType: input.mediaType,
      mediaUrl: sanitizeText(mediaUrl, 760000),
      caption: cleanCaption,
      bgColor: sanitizeText(input.bgColor || 'from-emerald-950 via-emerald-800 to-teal-700', 40),
      isGlobal: Boolean(input.isGlobal),
      ...(cleanExternalUrl
        ? {
            externalVideoUrl: sanitizeText(cleanExternalUrl, 2000),
            externalPlatform,
          }
        : {}),
      commentsCount: 0,
      viewerUids: [],
      expiresAtMs: Date.now() + STATUS_LIFETIME_MS,
      createdAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    `student_statuses/${statusId}`
  );

  return statusId;
}

export async function markStatusViewed(
  statusId: string,
  viewerUid: string,
  viewerName?: string
): Promise<void> {
  if (!ID_PATTERN.test(statusId) || !ID_PATTERN.test(viewerUid)) return;
  try {
    await updateDoc(doc(db, 'student_statuses', statusId), {
      viewerUids: arrayUnion(viewerUid),
    });
  } catch {
    // Non-critical if expired or unfollowed mid-view
  }
  try {
    await setDoc(
      doc(db, 'student_statuses', statusId, 'viewers', viewerUid),
      {
        viewerUid,
        viewerName: sanitizeText(viewerName || 'Student', 120) || 'Student',
        viewedAtMs: Date.now(),
        viewedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch {
    // Non-critical if rules restrict or status was removed
  }
}

export function subscribeStatusViewers(
  statusId: string,
  onData: (viewers: StatusViewRecord[]) => void
): Unsubscribe {
  if (!ID_PATTERN.test(statusId)) {
    onData([]);
    return () => {};
  }
  const path = `student_statuses/${statusId}/viewers`;
  return onSnapshot(
    query(collection(db, path), orderBy('viewedAtMs', 'desc'), limit(200)),
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          ...(d.data() as StatusViewRecord),
          viewerUid: d.id,
        }))
      );
    },
    () => {
      onData([]);
    }
  );
}

export async function toggleStatusReaction(input: {
  statusId: string;
  userId: string;
  emoji: EmojiReaction;
}): Promise<void> {
  if (!ID_PATTERN.test(input.statusId) || !ID_PATTERN.test(input.userId)) return;
  const statusRef = doc(db, 'student_statuses', input.statusId);
  await awaitFastWrite(
    runTransaction(db, async (tx) => {
      const snap = await tx.get(statusRef);
      if (!snap.exists()) return;
      const data = snap.data() as StudentStatusItem;
      const existing = data.reactions || {};
      if (!data.reactions) {
        tx.update(statusRef, { reactions: { [input.userId]: input.emoji } });
      } else if (existing[input.userId] === input.emoji) {
        tx.update(statusRef, { [`reactions.${input.userId}`]: deleteField() });
      } else {
        tx.update(statusRef, { [`reactions.${input.userId}`]: input.emoji });
      }
    }),
    OperationType.UPDATE,
    `student_statuses/${input.statusId}`
  );
}

export async function deleteStudentStatus(statusId: string): Promise<void> {
  if (!ID_PATTERN.test(statusId)) return;
  try {
    await deleteDoc(doc(db, 'student_statuses', statusId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `student_statuses/${statusId}`);
  }
}

// ============================================================================
// STATUS & SHORT VIDEO COMMENTS / REPLIES SUBCOLLECTIONS
// ============================================================================

export function subscribeMediaComments(
  parentType: 'status' | 'short',
  parentId: string,
  onData: (comments: MediaComment[]) => void
): Unsubscribe {
  if (!ID_PATTERN.test(parentId)) {
    onData([]);
    return () => {};
  }
  const rootCol = parentType === 'status' ? 'student_statuses' : 'mdcat_shorts';
  const path = `${rootCol}/${parentId}/comments`;
  return onSnapshot(
    query(collection(db, path), orderBy('createdAt', 'asc'), limit(120)),
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          ...(d.data() as Omit<MediaComment, 'id'>),
          id: d.id,
        }))
      );
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, path);
      onData([]);
    }
  );
}

export async function addMediaComment(input: {
  parentType: 'status' | 'short';
  parentId: string;
  author: CommunityProfile;
  body: string;
  parentCommentId?: string;
  replyToName?: string;
}): Promise<string> {
  if (!ID_PATTERN.test(input.parentId) || !ID_PATTERN.test(input.author.uid)) {
    throw new Error('Sign in to post a comment.');
  }
  const cleanBody = sanitizeText(input.body, 1200);
  if (!cleanBody) throw new Error('Comment cannot be empty.');

  const rootCol = input.parentType === 'status' ? 'student_statuses' : 'mdcat_shorts';
  const commentId = generateSafeId('mcmt');
  const parentRef = doc(db, rootCol, input.parentId);
  const commentRef = doc(db, rootCol, input.parentId, 'comments', commentId);

  await awaitFastWrite(
    runTransaction(db, async (tx) => {
      const parentSnap = await tx.get(parentRef);
      if (!parentSnap.exists()) {
        throw new Error('This item is no longer available.');
      }
      const prevCount = Number((parentSnap.data() as { commentsCount?: number }).commentsCount || 0);
      tx.set(commentRef, {
        id: commentId,
        parentId: input.parentId,
        parentType: input.parentType,
        parentCommentId: sanitizeText(input.parentCommentId || '', 128),
        replyToName: sanitizeText(input.replyToName || '', 120),
        authorUid: input.author.uid,
        authorName: sanitizeText(input.author.displayName || 'Student', 120) || 'Student',
        authorAvatarType: input.author.avatarType || 'icon',
        authorAvatarIcon: sanitizeText(input.author.avatarIcon || 'stethoscope', 40) || 'stethoscope',
        authorAvatarColor: sanitizeText(input.author.avatarColor || 'emerald', 30) || 'emerald',
        authorAvatarUrl: sanitizeText(input.author.avatarUrl || '', 150000),
        body: cleanBody,
        createdAt: serverTimestamp(),
      });
      tx.update(parentRef, {
        commentsCount: prevCount + 1,
      });
    }),
    OperationType.CREATE,
    `${rootCol}/${input.parentId}/comments/${commentId}`
  );
  return commentId;
}

export async function updateMediaComment(input: {
  parentType: 'status' | 'short';
  parentId: string;
  commentId: string;
  body: string;
}): Promise<void> {
  if (!ID_PATTERN.test(input.parentId) || !ID_PATTERN.test(input.commentId)) return;
  const cleanBody = sanitizeText(input.body, 1200);
  if (!cleanBody) throw new Error('Comment cannot be empty.');
  const rootCol = input.parentType === 'status' ? 'student_statuses' : 'mdcat_shorts';
  await awaitFastWrite(
    updateDoc(doc(db, rootCol, input.parentId, 'comments', input.commentId), {
      body: cleanBody,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    `${rootCol}/${input.parentId}/comments/${input.commentId}`
  );
}

export async function deleteMediaComment(input: {
  parentType: 'status' | 'short';
  parentId: string;
  commentId: string;
}): Promise<void> {
  if (!ID_PATTERN.test(input.parentId) || !ID_PATTERN.test(input.commentId)) return;
  const rootCol = input.parentType === 'status' ? 'student_statuses' : 'mdcat_shorts';
  const parentRef = doc(db, rootCol, input.parentId);
  const commentRef = doc(db, rootCol, input.parentId, 'comments', input.commentId);

  await awaitFastWrite(
    runTransaction(db, async (tx) => {
      const parentSnap = await tx.get(parentRef);
      const prevCount = parentSnap.exists()
        ? Number((parentSnap.data() as { commentsCount?: number }).commentsCount || 0)
        : 0;
      tx.delete(commentRef);
      if (parentSnap.exists() && prevCount > 0) {
        tx.update(parentRef, { commentsCount: prevCount - 1 });
      }
    }),
    OperationType.DELETE,
    `${rootCol}/${input.parentId}/comments/${input.commentId}`
  );
}

// ============================================================================
// MODULE 11: HELP & SUPPORT TICKETS + ADMIN INTERNAL NOTES
// ============================================================================

export async function createSupportTicket(input: {
  studentUid: string;
  studentName: string;
  subject: string;
  category: SupportTicket['category'];
  message: string;
}): Promise<string> {
  if (!ID_PATTERN.test(input.studentUid)) {
    throw new Error('Sign in to submit a support ticket.');
  }
  const ticketId = generateSafeId('tkt');
  await awaitFastWrite(
    setDoc(doc(db, 'support_tickets', ticketId), {
      id: ticketId,
      studentUid: input.studentUid,
      studentName: sanitizeText(input.studentName || 'Student', 120),
      subject: sanitizeText(input.subject, 160),
      category: input.category,
      message: sanitizeText(input.message, 3000),
      status: 'New',
      adminPublicReply: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    `support_tickets/${ticketId}`
  );
  return ticketId;
}

export function subscribeMySupportTickets(
  uid: string,
  onData: (tickets: SupportTicket[]) => void
): Unsubscribe {
  const path = 'support_tickets';
  return onSnapshot(
    query(collection(db, path), where('studentUid', '==', uid), limit(50)),
    (snap) => {
      const now = Date.now();
      const items = snap.docs
        .map((d) => ({ ...(d.data() as Omit<SupportTicket, 'id'>), id: d.id }))
        .sort((a, b) => (b.updatedAt?.toMillis() ?? now) - (a.updatedAt?.toMillis() ?? now));
      onData(items);
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeAllSupportTicketsForAdmin(
  onData: (tickets: SupportTicket[]) => void
): Unsubscribe {
  const path = 'support_tickets';
  return onSnapshot(
    query(collection(db, path), orderBy('updatedAt', 'desc'), limit(150)),
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as Omit<SupportTicket, 'id'>), id: d.id })));
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, path);
      onData([]);
    }
  );
}

export async function updateSupportTicketByAdmin(input: {
  ticketId: string;
  status: SupportTicketStatus;
  adminPublicReply: string;
}): Promise<void> {
  await awaitFastWrite(
    updateDoc(doc(db, 'support_tickets', input.ticketId), {
      status: input.status,
      adminPublicReply: sanitizeText(input.adminPublicReply, 3000),
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    `support_tickets/${input.ticketId}`
  );
}

export async function deleteSupportTicket(ticketId: string): Promise<void> {
  const docPath = `support_tickets/${ticketId}`;
  try {
    await deleteDoc(doc(db, 'support_tickets', ticketId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function addSupportInternalNote(
  ticketId: string,
  adminUid: string,
  note: string
): Promise<void> {
  const noteId = generateSafeId('note');
  await awaitFastWrite(
    setDoc(doc(db, 'support_tickets', ticketId, 'internal_notes', noteId), {
      id: noteId,
      ticketId,
      adminUid,
      note: sanitizeText(note, 2000),
      createdAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    `support_tickets/${ticketId}/internal_notes/${noteId}`
  );
}

export function subscribeSupportInternalNotes(
  ticketId: string,
  onData: (notes: SupportInternalNote[]) => void
): Unsubscribe {
  const path = `support_tickets/${ticketId}/internal_notes`;
  return onSnapshot(
    query(collection(db, path), orderBy('createdAt', 'asc'), limit(50)),
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as Omit<SupportInternalNote, 'id'>), id: d.id })));
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, path);
      onData([]);
    }
  );
}

// ============================================================================
// MODULE 6: ADMIN VIDEO UPDATES & LECTURES
// ============================================================================

export function subscribeVideoUpdates(
  isAdmin: boolean,
  onData: (videos: VideoUpdateItem[]) => void
): Unsubscribe {
  const path = 'video_updates';
  const q = isAdmin
    ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(60))
    : query(collection(db, path), where('published', '==', true), limit(40));

  return onSnapshot(
    q,
    (snap) => {
      const now = Date.now();
      const items = snap.docs
        .map((d) => ({ ...(d.data() as Omit<VideoUpdateItem, 'id'>), id: d.id }))
        .sort((a, b) => (b.createdAt?.toMillis() ?? now) - (a.createdAt?.toMillis() ?? now));
      onData(items);
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, path);
      onData([]);
    }
  );
}

export async function createVideoUpdate(input: {
  title: string;
  description: string;
  category: string;
  sourceType: 'youtube' | 'upload';
  videoUrl: string;
  thumbnailUrl?: string;
  published: boolean;
  createdBy: string;
}): Promise<string> {
  if (input.sourceType === 'upload') {
    throw new Error('Direct video file uploads are disabled. Please publish via a YouTube link.');
  }
  const videoId = generateSafeId('vid');
  const finalVideoUrl = sanitizeText(input.videoUrl, 2000);

  if (!finalVideoUrl || !/^https?:\/\//i.test(finalVideoUrl)) {
    throw new Error('Please provide a valid YouTube video URL.');
  }

  await awaitFastWrite(
    setDoc(doc(db, 'video_updates', videoId), {
      id: videoId,
      title: sanitizeText(input.title, 180),
      description: sanitizeText(input.description, 2000),
      category: sanitizeText(input.category || 'MDCAT Lecture', 80),
      sourceType: input.sourceType,
      videoUrl: finalVideoUrl,
      thumbnailUrl: sanitizeText(input.thumbnailUrl || '', 2000),
      published: Boolean(input.published),
      createdBy: input.createdBy,
      createdAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    `video_updates/${videoId}`
  );
  return videoId;
}

export async function deleteVideoUpdate(videoId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'video_updates', videoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `video_updates/${videoId}`);
  }
}

export async function toggleVideoPublished(video: VideoUpdateItem): Promise<void> {
  await awaitFastWrite(
    updateDoc(doc(db, 'video_updates', video.id), {
      published: !video.published,
    }),
    OperationType.UPDATE,
    `video_updates/${video.id}`
  );
}

// ============================================================================
// MODULE 17: MDCAT BLAZE SHORTS (MANDATORY ADMIN APPROVAL)
// ============================================================================

export function subscribeApprovedShorts(onData: (shorts: MdcatShortItem[]) => void): Unsubscribe {
  const path = 'mdcat_shorts';
  return onSnapshot(
    query(collection(db, path), where('status', '==', 'approved'), limit(60)),
    (snap) => {
      const now = Date.now();
      const items = snap.docs
        .map((d) => ({ ...(d.data() as Omit<MdcatShortItem, 'id'>), id: d.id }))
        .sort((a, b) => (b.createdAt?.toMillis() ?? now) - (a.createdAt?.toMillis() ?? now));
      onData(items);
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeMyShorts(
  uid: string,
  onData: (shorts: MdcatShortItem[]) => void
): Unsubscribe {
  const path = 'mdcat_shorts';
  return onSnapshot(
    query(collection(db, path), where('authorUid', '==', uid), limit(30)),
    (snap) => {
      const now = Date.now();
      const items = snap.docs
        .map((d) => ({ ...(d.data() as Omit<MdcatShortItem, 'id'>), id: d.id }))
        .sort((a, b) => (b.createdAt?.toMillis() ?? now) - (a.createdAt?.toMillis() ?? now));
      onData(items);
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeAllShortsForAdmin(onData: (shorts: MdcatShortItem[]) => void): Unsubscribe {
  const path = 'mdcat_shorts';
  return onSnapshot(
    query(collection(db, path), orderBy('createdAt', 'desc'), limit(100)),
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as Omit<MdcatShortItem, 'id'>), id: d.id })));
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, path);
      onData([]);
    }
  );
}

export async function submitMdcatShort(input: {
  authorUid: string;
  authorName: string;
  title: string;
  subject: string;
  mediaType?: MdcatShortMediaType | 'external';
  videoUrl: string;
  mediaFile?: File | null;
  onProgress?: (pct: number) => void;
}): Promise<string> {
  if (!ID_PATTERN.test(input.authorUid)) {
    throw new Error('Sign in to submit an MDCAT Short.');
  }
  const requestedType = input.mediaType || 'external';
  if (requestedType === 'video') {
    throw new Error('Direct video uploads are disabled. Submit a YouTube/TikTok/Instagram/Facebook Short link, picture, or voice note instead.');
  }

  const shortId = generateSafeId('shrt');
  let finalUrl = sanitizeText(input.videoUrl, 2000);
  let resolvedMediaType: MdcatShortMediaType = 'youtube';
  let resolvedPlatform: ShortVideoPlatform | undefined;

  if (requestedType === 'image') {
    if (!input.mediaFile) {
      throw new Error('Please choose a picture to submit.');
    }
    input.onProgress?.(40);
    finalUrl = await compressCommunityImageToDataUrl(input.mediaFile, 900, 145000);
    resolvedMediaType = 'image';
    input.onProgress?.(100);
  } else if (requestedType === 'voice') {
    if (!input.mediaFile) {
      throw new Error('Please record or choose a voice note to submit.');
    }
    if (input.mediaFile.size > FIELD_LIMITS.communityMedia.maxInlineBytes) {
      throw new Error('Voice note is too large. Please keep voice Shorts under 550 KB (~2 minutes).');
    }
    input.onProgress?.(40);
    finalUrl = await readSmallFileAsDataUrl(
      input.mediaFile,
      FIELD_LIMITS.communityMedia.maxInlineBytes
    );
    if (finalUrl.length > 760000) {
      throw new Error('Voice note encoding exceeded maximum document limit. Please record a shorter clip.');
    }
    resolvedMediaType = 'voice';
    input.onProgress?.(100);
  } else {
    const detected = detectShortMediaPlatform(finalUrl);
    if (!detected) {
      throw new Error(
        'Please enter a valid YouTube Shorts, TikTok, Instagram Reels, or Facebook Reels link.'
      );
    }
    finalUrl = detected.canonicalUrl;
    resolvedMediaType = detected.platform;
    resolvedPlatform = detected.platform;
  }

  await awaitFastWrite(
    setDoc(doc(db, 'mdcat_shorts', shortId), {
      id: shortId,
      authorUid: input.authorUid,
      authorName: sanitizeText(input.authorName || 'Student', 120),
      title: sanitizeText(input.title, 160),
      subject: sanitizeText(input.subject || 'MDCAT Prep', 80),
      mediaType: resolvedMediaType,
      ...(resolvedPlatform ? { platform: resolvedPlatform } : {}),
      videoUrl: finalUrl,
      status: 'pending',
      rejectionReason: '',
      likesCount: 0,
      commentsCount: 0,
      createdAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    `mdcat_shorts/${shortId}`
  );
  return shortId;
}

export async function moderateMdcatShort(input: {
  shortId: string;
  status: 'approved' | 'rejected';
  rejectionReason?: string;
}): Promise<void> {
  await awaitFastWrite(
    updateDoc(doc(db, 'mdcat_shorts', input.shortId), {
      status: input.status,
      rejectionReason: sanitizeText(input.rejectionReason || '', 500),
    }),
    OperationType.UPDATE,
    `mdcat_shorts/${input.shortId}`
  );
}

export async function toggleShortReaction(input: {
  shortId: string;
  userId: string;
  emoji: EmojiReaction;
}): Promise<void> {
  if (!ID_PATTERN.test(input.shortId) || !ID_PATTERN.test(input.userId)) return;
  const shortRef = doc(db, 'mdcat_shorts', input.shortId);
  await awaitFastWrite(
    runTransaction(db, async (tx) => {
      const snap = await tx.get(shortRef);
      if (!snap.exists()) return;
      const data = snap.data() as MdcatShortItem;
      const existing = data.reactions || {};
      if (!data.reactions) {
        tx.update(shortRef, { reactions: { [input.userId]: input.emoji } });
      } else if (existing[input.userId] === input.emoji) {
        tx.update(shortRef, { [`reactions.${input.userId}`]: deleteField() });
      } else {
        tx.update(shortRef, { [`reactions.${input.userId}`]: input.emoji });
      }
    }),
    OperationType.UPDATE,
    `mdcat_shorts/${input.shortId}`
  );
}

export async function deleteMdcatShort(shortId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'mdcat_shorts', shortId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `mdcat_shorts/${shortId}`);
  }
}

// ============================================================================
// MODULE 20: AI SAFETY ALERTS QUEUE FOR ADMINS
// ============================================================================

export function subscribeSafetyAlertsForAdmin(
  onData: (alerts: SafetyAlertItem[]) => void
): Unsubscribe {
  const path = 'safety_alerts';
  return onSnapshot(
    query(collection(db, path), orderBy('createdAt', 'desc'), limit(80)),
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as Omit<SafetyAlertItem, 'id'>), id: d.id })));
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, path);
      onData([]);
    }
  );
}

export async function updateSafetyAlertStatus(
  alertId: string,
  status: 'reviewed' | 'dismissed'
): Promise<void> {
  await awaitFastWrite(
    updateDoc(doc(db, 'safety_alerts', alertId), { status }),
    OperationType.UPDATE,
    `safety_alerts/${alertId}`
  );
}

export async function deleteSafetyAlert(alertId: string): Promise<void> {
  const docPath = `safety_alerts/${alertId}`;
  try {
    await deleteDoc(doc(db, 'safety_alerts', alertId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

// Unused helper export guard
export { safeDeleteStorageObject };
