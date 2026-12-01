import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import { screenContentSafetyAndAlert } from './aiTutorService';
import {
  compressAvatarImageToDataUrl,
  compressCommunityImageToDataUrl,
  dataUrlToFile,
  readSmallFileAsDataUrl,
} from './coverUtils';
import { handleFirestoreError, logFirestoreListenerError, OperationType } from './firestoreErrors';
import {
  awaitFastWrite,
  safeDeleteStorageObject,
  uploadStorageFile,
  type UploadProgressInfo,
} from './libraryService';
import {
  createDeterministicDmThreadId,
  DEFAULT_STUDY_ROOMS,
  FIELD_LIMITS,
  generateSafeId,
  ID_PATTERN,
  inferMimeTypeFromFile,
  sanitizeText,
} from './validation';
import type {
  AvatarType,
  ChatMessage,
  ChatReadCursor,
  ChatThread,
  CommunityAttachmentType,
  CommunityComment,
  CommunityPollVote,
  CommunityPost,
  CommunityPostKind,
  CommunityProfile,
  CommunityQuizAttempt,
  CommunityReaction,
  CommunityReport,
  EmojiReaction,
  ReactionType,
  ReportReason,
  ReportStatus,
  ReportTargetType,
  ShortVideoPlatform,
} from '../types/library';

// ============================================================================
// CLIENT-SIDE SPAM & DUPLICATE RATE LIMITER
// ============================================================================

const recentActionTimestamps: Record<string, number[]> = {};
const recentSignatures = new Map<string, number>();

function assertRateLimit(bucket: 'post' | 'comment' | 'message', signature?: string): void {
  const now = Date.now();
  const windowMs = 60_000;
  const maxActions = bucket === 'message' ? 18 : bucket === 'comment' ? 12 : 6;
  const minIntervalMs = bucket === 'message' ? 1200 : 3000;

  const list = (recentActionTimestamps[bucket] || []).filter((t) => now - t < windowMs);
  if (list.length > 0 && now - list[list.length - 1] < minIntervalMs) {
    throw new Error('Please wait a moment before sending another item.');
  }
  if (list.length >= maxActions) {
    throw new Error('Rate limit reached. Please pause for a few seconds before continuing.');
  }
  if (signature) {
    const normalized = signature.trim().toLowerCase();
    if (normalized.length > 0) {
      const prevAt = recentSignatures.get(`${bucket}:${normalized}`);
      if (prevAt && now - prevAt < 12_000) {
        throw new Error('Duplicate message detected. Wait a few seconds before resending identical text.');
      }
      recentSignatures.set(`${bucket}:${normalized}`, now);
    }
  }
  list.push(now);
  recentActionTimestamps[bucket] = list;
}

// ============================================================================
// COMMUNITY PROFILES (PUBLIC NON-PII, CUSTOM AVATAR ICONS & PICTURES)
// ============================================================================

export function subscribeCommunityProfiles(
  onData: (profiles: CommunityProfile[]) => void
): Unsubscribe {
  const path = 'community_profiles';
  const q = query(collection(db, path), limit(200));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as CommunityProfile),
        uid: d.id,
      }));
      onData(items);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export async function ensureMyCommunityProfile(params: {
  uid: string;
  displayName: string;
  badge?: string;
}): Promise<void> {
  if (!ID_PATTERN.test(params.uid)) return;
  const docPath = `community_profiles/${params.uid}`;
  try {
    const refDoc = doc(db, 'community_profiles', params.uid);
    const snap = await getDoc(refDoc);
    if (snap.exists()) return;

    const safeName =
      sanitizeText(params.displayName || 'Library Student', FIELD_LIMITS.communityProfile.displayNameMax) ||
      'Library Student';

    await awaitFastWrite(
      setDoc(refDoc, {
        uid: params.uid,
        displayName: safeName,
        studyTrack: 'MDCAT Aspirant',
        bio: '',
        avatarType: 'icon',
        avatarIcon: 'stethoscope',
        avatarColor: 'emerald',
        avatarUrl: '',
        badge: sanitizeText(params.badge || '', FIELD_LIMITS.communityProfile.badgeMax),
        allowDirectMessages: true,
        updatedAt: serverTimestamp(),
      }),
      OperationType.WRITE,
      docPath
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function updateMyCommunityProfile(input: {
  uid: string;
  displayName: string;
  username?: string;
  studyTrack: string;
  educationInfo?: string;
  bio: string;
  avatarType: AvatarType;
  avatarIcon: string;
  avatarColor: string;
  avatarFile?: File | null;
  existingAvatarUrl: string;
  coverImageUrl?: string;
  badge?: string;
  allowDirectMessages: boolean;
}): Promise<void> {
  if (!ID_PATTERN.test(input.uid)) {
    throw new Error('Authentication required to update profile.');
  }
  const docPath = `community_profiles/${input.uid}`;
  let finalAvatarUrl = sanitizeText(input.existingAvatarUrl || '', FIELD_LIMITS.communityProfile.avatarUrlMax);
  let finalAvatarType = input.avatarType;

  if (input.avatarFile) {
    finalAvatarUrl = sanitizeText(
      await compressAvatarImageToDataUrl(input.avatarFile),
      FIELD_LIMITS.communityProfile.avatarUrlMax
    );
    finalAvatarType = 'photo';
  }

  if (finalAvatarType === 'photo' && !finalAvatarUrl) {
    finalAvatarType = 'icon';
  }

  const normalizedUsername = input.username
    ? sanitizeText(input.username.replace(/^@+/, '').replace(/[^a-zA-Z0-9._-]/g, ''), 40).toLowerCase()
    : '';

  try {
    await awaitFastWrite(
      setDoc(
        doc(db, 'community_profiles', input.uid),
        {
          uid: input.uid,
          displayName: sanitizeText(input.displayName || 'Student', FIELD_LIMITS.communityProfile.displayNameMax),
          ...(input.username !== undefined ? { username: normalizedUsername } : {}),
          studyTrack: sanitizeText(input.studyTrack || 'MDCAT Aspirant', FIELD_LIMITS.communityProfile.studyTrackMax),
          ...(input.educationInfo !== undefined
            ? { educationInfo: sanitizeText(input.educationInfo, 160) }
            : {}),
          bio: sanitizeText(input.bio || '', FIELD_LIMITS.communityProfile.bioMax),
          avatarType: finalAvatarType,
          avatarIcon: sanitizeText(input.avatarIcon || 'stethoscope', FIELD_LIMITS.communityProfile.avatarIconMax),
          avatarColor: sanitizeText(input.avatarColor || 'emerald', FIELD_LIMITS.communityProfile.avatarColorMax),
          avatarUrl: finalAvatarType === 'photo' ? finalAvatarUrl : '',
          ...(input.coverImageUrl !== undefined
            ? { coverImageUrl: sanitizeText(input.coverImageUrl, 160000) }
            : {}),
          badge: sanitizeText(input.badge || '', FIELD_LIMITS.communityProfile.badgeMax),
          allowDirectMessages: Boolean(input.allowDirectMessages),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      ),
      OperationType.WRITE,
      docPath
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function toggleBlockCommunityUser(
  myUid: string,
  targetUid: string,
  block: boolean
): Promise<void> {
  if (!ID_PATTERN.test(myUid) || !ID_PATTERN.test(targetUid) || myUid === targetUid) return;
  const docPath = `community_profiles/${myUid}`;
  try {
    await awaitFastWrite(
      updateDoc(doc(db, 'community_profiles', myUid), {
        blockedUids: block ? arrayUnion(targetUid) : arrayRemove(targetUid),
        updatedAt: serverTimestamp(),
      }),
      OperationType.UPDATE,
      docPath
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

// ============================================================================
// MULTIMEDIA UPLOAD HELPER (VOICE, VIDEO, DOCUMENTS, IMAGES)
// ============================================================================

export async function uploadCommunityAttachment(input: {
  file: File;
  kind: 'image' | 'voice' | 'video' | 'document';
  userId: string;
  onProgress?: (percent: number) => void;
  onProgressDetail?: (info: UploadProgressInfo) => void;
  onCancelReady?: (cancelFn: () => void) => void;
}): Promise<{
  attachmentType: CommunityAttachmentType;
  attachmentUrl: string;
  attachmentStoragePath: string;
  attachmentName: string;
  attachmentMimeType: string;
  attachmentSizeBytes: number;
}> {
  if (!ID_PATTERN.test(input.userId)) {
    throw new Error('Sign in to upload files.');
  }

  const safeFileName = sanitizeText(input.file.name || 'attachment', FIELD_LIMITS.communityPost.attachmentNameMax);
  const resolvedMime = inferMimeTypeFromFile(input.file, input.kind);

  if (input.kind === 'image') {
    if (input.onProgress) input.onProgress(20);
    const compressedDataUrl = await compressCommunityImageToDataUrl(input.file, 760, 95000);
    let fileToUpload = input.file;
    try {
      const tinyFileName = safeFileName.replace(/\.[a-z0-9]+$/i, '') + '.webp';
      fileToUpload = await dataUrlToFile(compressedDataUrl, tinyFileName, 'image/webp');
    } catch {
      fileToUpload = input.file;
    }

    try {
      const storageResult = await uploadStorageFile(
        fileToUpload,
        `community/media/${input.userId}`,
        input.onProgress,
        input.onCancelReady,
        input.onProgressDetail,
        { handshakeTimeoutMs: 7500 }
      );
      return {
        attachmentType: 'image',
        attachmentUrl: sanitizeText(storageResult.url, FIELD_LIMITS.communityPost.attachmentUrlMax),
        attachmentStoragePath: storageResult.storagePath,
        attachmentName: safeFileName,
        attachmentMimeType: fileToUpload.type || 'image/webp',
        attachmentSizeBytes: Math.round(fileToUpload.size),
      };
    } catch (storageErr) {
      const msg = storageErr instanceof Error ? storageErr.message.toLowerCase() : '';
      if (msg.includes('canceled')) throw storageErr;
      if (compressedDataUrl && compressedDataUrl.length <= FIELD_LIMITS.communityPost.attachmentUrlMax) {
        if (input.onProgress) input.onProgress(100);
        return {
          attachmentType: 'image',
          attachmentUrl: compressedDataUrl,
          attachmentStoragePath: 'inline_image',
          attachmentName: safeFileName,
          attachmentMimeType: 'image/webp',
          attachmentSizeBytes: compressedDataUrl.length,
        };
      }
      throw storageErr;
    }
  }

  // Voice notes, documents, and videos: upload tiny files with fast Storage handshake
  // and automatic compact inline fallback so voice notes and small documents never stall
  const canInlineFallback = input.file.size <= FIELD_LIMITS.communityMedia.maxInlineBytes;
  try {
    const storageResult = await uploadStorageFile(
      input.file,
      `community/media/${input.userId}`,
      input.onProgress,
      input.onCancelReady,
      input.onProgressDetail,
      { handshakeTimeoutMs: canInlineFallback ? 6500 : 25000 }
    );

    return {
      attachmentType: input.kind,
      attachmentUrl: sanitizeText(storageResult.url, FIELD_LIMITS.communityPost.attachmentUrlMax),
      attachmentStoragePath: storageResult.storagePath,
      attachmentName: safeFileName,
      attachmentMimeType: sanitizeText(resolvedMime, 120),
      attachmentSizeBytes: Math.round(input.file.size),
    };
  } catch (storageErr) {
    const msg = storageErr instanceof Error ? storageErr.message.toLowerCase() : '';
    if (msg.includes('canceled')) throw storageErr;

    if (canInlineFallback) {
      const inlineDataUrl = await readSmallFileAsDataUrl(
        input.file,
        FIELD_LIMITS.communityMedia.maxInlineBytes
      );
      if (inlineDataUrl.length <= FIELD_LIMITS.communityPost.attachmentUrlMax) {
        if (input.onProgress) input.onProgress(100);
        return {
          attachmentType: input.kind,
          attachmentUrl: inlineDataUrl,
          attachmentStoragePath: `inline_${input.kind}`,
          attachmentName: safeFileName,
          attachmentMimeType: sanitizeText(resolvedMime, 120),
          attachmentSizeBytes: Math.round(input.file.size),
        };
      }
    }

    throw new Error(
      input.kind === 'document'
        ? 'Large documents require Firebase Storage rules to be published, or use "Drive Link" to attach unlimited-size files with zero device memory.'
        : input.kind === 'voice'
        ? 'Keep voice notes under ~550 KB for instant inline fallback, or publish storage.rules in Firebase Console for unlimited audio length.'
        : 'Large videos require Firebase Storage rules to be published. You can also share a Google Drive / YouTube video link with zero memory usage.'
    );
  }
}

// ============================================================================
// FEED POSTS, POLLS, QUIZZES, QUESTIONS & COMMENTS
// ============================================================================

export function subscribeCommunityPosts(
  limitCount: number,
  onData: (posts: CommunityPost[]) => void
): Unsubscribe {
  const path = 'community_posts';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(limitCount));

  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      const items = snapshot.docs
        .map((d) => ({
          ...(d.data() as Omit<CommunityPost, 'id'>),
          id: d.id,
        }))
        .sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
          return (b.createdAt?.toMillis() ?? now) - (a.createdAt?.toMillis() ?? now);
        });
      onData(items);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribePostComments(
  postId: string,
  onData: (comments: CommunityComment[]) => void
): Unsubscribe {
  const path = `community_posts/${postId}/comments`;
  const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(120));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<CommunityComment, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeMyReactions(
  userId: string,
  onData: (reactions: CommunityReaction[]) => void
): Unsubscribe {
  const path = 'community_reactions';
  const q = query(collection(db, path), where('uid', '==', userId), limit(250));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<CommunityReaction, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeMyPollVotes(
  userId: string,
  onData: (votes: CommunityPollVote[]) => void
): Unsubscribe {
  const path = 'community_poll_votes';
  const q = query(collection(db, path), where('uid', '==', userId), limit(250));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<CommunityPollVote, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeMyQuizAttempts(
  userId: string,
  onData: (attempts: CommunityQuizAttempt[]) => void
): Unsubscribe {
  const path = 'community_quiz_attempts';
  const q = query(collection(db, path), where('uid', '==', userId), limit(250));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<CommunityQuizAttempt, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export interface CreatePostInput {
  author: CommunityProfile;
  postKind: CommunityPostKind;
  subject: string;
  title: string;
  body: string;
  attachmentType?: CommunityAttachmentType;
  attachmentUrl?: string;
  attachmentStoragePath?: string;
  attachmentName?: string;
  attachmentMimeType?: string;
  attachmentSizeBytes?: number;
  externalVideoUrl?: string;
  externalPlatform?: ShortVideoPlatform | 'link';
  pollQuestion?: string;
  pollOptions?: string[];
  quizQuestion?: string;
  quizOptions?: string[];
  quizCorrectIndex?: number;
  quizExplanation?: string;
  isAnonymous?: boolean;
}

export async function createCommunityPost(input: CreatePostInput): Promise<string> {
  if (!ID_PATTERN.test(input.author.uid)) {
    throw new Error('Authentication required to post in the community.');
  }

  const signature = `${input.postKind}:${input.title}:${input.body}:${input.pollQuestion || ''}:${input.quizQuestion || ''}`;
  assertRateLimit('post', signature);

  const postId = generateSafeId('post');
  const cleanPollOptions =
    input.postKind === 'poll'
      ? (input.pollOptions || [])
          .map((o) => sanitizeText(o, FIELD_LIMITS.communityPost.pollOptionMax))
          .filter(Boolean)
          .slice(0, 6)
      : [];
  const cleanQuizOptions =
    input.postKind === 'quiz'
      ? (input.quizOptions || [])
          .map((o) => sanitizeText(o, FIELD_LIMITS.communityPost.quizOptionMax))
          .filter(Boolean)
          .slice(0, 6)
      : [];

  const isAnonymous = Boolean(input.isAnonymous);
  const publicAuthorName = isAnonymous
    ? 'Anonymous Student'
    : sanitizeText(input.author.displayName || 'Student', FIELD_LIMITS.communityProfile.displayNameMax);

  const docPath = `community_posts/${postId}`;
  try {
    await awaitFastWrite(
      setDoc(doc(db, 'community_posts', postId), {
        id: postId,
        authorUid: input.author.uid,
        authorName: publicAuthorName,
        authorTrack: isAnonymous
          ? 'Verified Student'
          : sanitizeText(input.author.studyTrack || 'MDCAT Aspirant', FIELD_LIMITS.communityProfile.studyTrackMax),
        authorAvatarType: isAnonymous ? 'icon' : input.author.avatarType || 'icon',
        authorAvatarIcon: isAnonymous
          ? 'sparkles'
          : sanitizeText(input.author.avatarIcon || 'stethoscope', FIELD_LIMITS.communityProfile.avatarIconMax),
        authorAvatarColor: isAnonymous
          ? 'slate'
          : sanitizeText(input.author.avatarColor || 'emerald', FIELD_LIMITS.communityProfile.avatarColorMax),
        authorAvatarUrl: isAnonymous
          ? ''
          : sanitizeText(input.author.avatarUrl || '', FIELD_LIMITS.communityProfile.avatarUrlMax),
        authorBadge: isAnonymous
          ? ''
          : sanitizeText(input.author.badge || '', FIELD_LIMITS.communityProfile.badgeMax),
        isAnonymous,
        postKind: input.postKind,
        subject: sanitizeText(input.subject || 'MDCAT Prep', FIELD_LIMITS.communityPost.subjectMax),
        title: sanitizeText(input.title || '', FIELD_LIMITS.communityPost.titleMax),
        body: sanitizeText(input.body || '', FIELD_LIMITS.communityPost.bodyMax),
        attachmentType: input.attachmentType || 'none',
        attachmentUrl: sanitizeText(input.attachmentUrl || '', FIELD_LIMITS.communityPost.attachmentUrlMax),
        attachmentStoragePath: sanitizeText(input.attachmentStoragePath || '', 500),
        attachmentName: sanitizeText(input.attachmentName || '', FIELD_LIMITS.communityPost.attachmentNameMax),
        attachmentMimeType: sanitizeText(input.attachmentMimeType || '', 120),
        attachmentSizeBytes: Math.max(0, Math.round(input.attachmentSizeBytes || 0)),
        ...(input.externalVideoUrl
          ? {
              externalVideoUrl: sanitizeText(input.externalVideoUrl, 2000),
              externalPlatform: input.externalPlatform || 'link',
            }
          : {}),
        pollQuestion: sanitizeText(input.pollQuestion || '', FIELD_LIMITS.communityPost.pollQuestionMax),
        pollOptionLabels: cleanPollOptions,
        pollVoteCounts: cleanPollOptions.map(() => 0),
        pollTotalVotes: 0,
        quizQuestion: sanitizeText(input.quizQuestion || '', FIELD_LIMITS.communityPost.quizQuestionMax),
        quizOptions: cleanQuizOptions,
        quizCorrectIndex:
          input.postKind === 'quiz'
            ? Math.max(0, Math.min(cleanQuizOptions.length - 1, input.quizCorrectIndex ?? 0))
            : -1,
        quizExplanation: sanitizeText(input.quizExplanation || '', FIELD_LIMITS.communityPost.quizExplanationMax),
        quizAttemptCount: 0,
        quizCorrectCount: 0,
        likesCount: 0,
        commentsCount: 0,
        flaggedCount: 0,
        pinned: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      OperationType.CREATE,
      docPath
    );
    const screenText = [input.title, input.body, input.pollQuestion, input.quizQuestion]
      .filter(Boolean)
      .join('\n');
    if (screenText.trim()) {
      void screenContentSafetyAndAlert({
        authorUid: input.author.uid,
        authorName: publicAuthorName,
        contentType: 'post',
        contentId: postId,
        text: screenText,
      });
    }
    return postId;
  } catch (error) {
    if (
      input.attachmentStoragePath &&
      !input.attachmentStoragePath.startsWith('inline_') &&
      input.attachmentStoragePath !== 'external_link'
    ) {
      void safeDeleteStorageObject(input.attachmentStoragePath);
    }
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateCommunityPost(input: {
  postId: string;
  subject: string;
  title: string;
  body: string;
  pollQuestion?: string;
  quizExplanation?: string;
}): Promise<void> {
  const docPath = `community_posts/${input.postId}`;
  try {
    await updateDoc(doc(db, 'community_posts', input.postId), {
      subject: sanitizeText(input.subject || 'MDCAT Prep', FIELD_LIMITS.communityPost.subjectMax),
      title: sanitizeText(input.title || '', FIELD_LIMITS.communityPost.titleMax),
      body: sanitizeText(input.body || '', FIELD_LIMITS.communityPost.bodyMax),
      ...(input.pollQuestion !== undefined
        ? { pollQuestion: sanitizeText(input.pollQuestion, FIELD_LIMITS.communityPost.pollQuestionMax) }
        : {}),
      ...(input.quizExplanation !== undefined
        ? { quizExplanation: sanitizeText(input.quizExplanation, FIELD_LIMITS.communityPost.quizExplanationMax) }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function togglePinCommunityPost(post: CommunityPost): Promise<void> {
  const docPath = `community_posts/${post.id}`;
  try {
    await updateDoc(doc(db, 'community_posts', post.id), {
      pinned: !post.pinned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteCommunityPost(post: CommunityPost): Promise<void> {
  const docPath = `community_posts/${post.id}`;
  try {
    await awaitFastWrite(
      deleteDoc(doc(db, 'community_posts', post.id)),
      OperationType.DELETE,
      docPath
    );
    if (
      post.attachmentStoragePath &&
      !post.attachmentStoragePath.startsWith('inline_') &&
      post.attachmentStoragePath !== 'external_link'
    ) {
      await safeDeleteStorageObject(post.attachmentStoragePath);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

async function getLatestPostSnapshot(post: CommunityPost): Promise<CommunityPost> {
  try {
    const snap = await getDoc(doc(db, 'community_posts', post.id));
    if (snap.exists()) {
      return { ...(snap.data() as Omit<CommunityPost, 'id'>), id: snap.id };
    }
  } catch {
    // Fallback to passed snapshot
  }
  return post;
}

export async function togglePostReaction(input: {
  post: CommunityPost;
  userId: string;
  reactionType: ReactionType;
  existingReaction?: CommunityReaction;
}): Promise<void> {
  const { userId, reactionType, existingReaction } = input;
  const latestPost = await getLatestPostSnapshot(input.post);
  const reactionId = `${latestPost.id}__${userId}`;
  const reactionRef = doc(db, 'community_reactions', reactionId);
  const postRef = doc(db, 'community_posts', latestPost.id);
  const docPath = `community_reactions/${reactionId}`;

  try {
    if (existingReaction) {
      if (existingReaction.reactionType === reactionType) {
        const batch = writeBatch(db);
        batch.delete(reactionRef);
        batch.update(postRef, {
          likesCount: Math.max(0, latestPost.likesCount - 1),
          updatedAt: serverTimestamp(),
        });
        await awaitFastWrite(batch.commit(), OperationType.WRITE, docPath);
      } else {
        await awaitFastWrite(updateDoc(reactionRef, { reactionType }), OperationType.UPDATE, docPath);
      }
    } else {
      const batch = writeBatch(db);
      batch.set(reactionRef, {
        id: reactionId,
        postId: latestPost.id,
        uid: userId,
        reactionType,
        createdAt: serverTimestamp(),
      });
      batch.update(postRef, {
        likesCount: latestPost.likesCount + 1,
        updatedAt: serverTimestamp(),
      });
      await awaitFastWrite(batch.commit(), OperationType.WRITE, docPath);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function castPollVote(input: {
  post: CommunityPost;
  userId: string;
  optionIndex: number;
}): Promise<void> {
  const latestPost = await getLatestPostSnapshot(input.post);
  const { userId, optionIndex } = input;
  if (latestPost.postKind !== 'poll') return;
  if (optionIndex < 0 || optionIndex >= latestPost.pollOptionLabels.length) return;

  const voteId = `${latestPost.id}__${userId}`;
  const voteRef = doc(db, 'community_poll_votes', voteId);
  const postRef = doc(db, 'community_posts', latestPost.id);
  const nextCounts = [...latestPost.pollVoteCounts];
  while (nextCounts.length < latestPost.pollOptionLabels.length) {
    nextCounts.push(0);
  }
  nextCounts[optionIndex] = (nextCounts[optionIndex] || 0) + 1;

  const batch = writeBatch(db);
  batch.set(voteRef, {
    id: voteId,
    postId: latestPost.id,
    uid: userId,
    optionIndex,
    createdAt: serverTimestamp(),
  });
  batch.update(postRef, {
    pollVoteCounts: nextCounts,
    pollTotalVotes: latestPost.pollTotalVotes + 1,
    updatedAt: serverTimestamp(),
  });

  try {
    await awaitFastWrite(batch.commit(), OperationType.WRITE, `community_poll_votes/${voteId}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `community_poll_votes/${voteId}`);
  }
}

export async function submitQuizAnswer(input: {
  post: CommunityPost;
  userId: string;
  selectedIndex: number;
}): Promise<boolean> {
  const latestPost = await getLatestPostSnapshot(input.post);
  const { userId, selectedIndex } = input;
  if (latestPost.postKind !== 'quiz') return false;
  if (selectedIndex < 0 || selectedIndex >= latestPost.quizOptions.length) return false;

  const attemptId = `${latestPost.id}__${userId}`;
  const isCorrect = selectedIndex === latestPost.quizCorrectIndex;
  const attemptRef = doc(db, 'community_quiz_attempts', attemptId);
  const postRef = doc(db, 'community_posts', latestPost.id);

  const batch = writeBatch(db);
  batch.set(attemptRef, {
    id: attemptId,
    postId: latestPost.id,
    uid: userId,
    selectedIndex,
    isCorrect,
    createdAt: serverTimestamp(),
  });
  batch.update(postRef, {
    quizAttemptCount: latestPost.quizAttemptCount + 1,
    quizCorrectCount: latestPost.quizCorrectCount + (isCorrect ? 1 : 0),
    updatedAt: serverTimestamp(),
  });

  try {
    await awaitFastWrite(batch.commit(), OperationType.WRITE, `community_quiz_attempts/${attemptId}`);
    return isCorrect;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `community_quiz_attempts/${attemptId}`);
  }
}

export async function addPostComment(input: {
  post: CommunityPost;
  author: CommunityProfile;
  body: string;
  parentCommentId?: string;
  replyToName?: string;
}): Promise<string> {
  if (!ID_PATTERN.test(input.author.uid)) {
    throw new Error('Sign in to post a comment.');
  }
  const cleanBody = sanitizeText(input.body, FIELD_LIMITS.communityComment.bodyMax);
  if (!cleanBody) throw new Error('Comment cannot be empty.');
  assertRateLimit('comment', cleanBody);

  const postId = input.post.id;
  const commentId = generateSafeId('cmt');
  const postRef = doc(db, 'community_posts', postId);
  const commentRef = doc(db, 'community_posts', postId, 'comments', commentId);
  const safeAuthorName =
    sanitizeText(input.author.displayName || 'Student', FIELD_LIMITS.communityProfile.displayNameMax) ||
    'Student';

  try {
    await awaitFastWrite(
      runTransaction(db, async (tx) => {
        const postSnap = await tx.get(postRef);
        if (!postSnap.exists()) {
          throw new Error('This post was removed and can no longer receive comments.');
        }
        const currentCount = Number((postSnap.data() as CommunityPost).commentsCount || 0);
        tx.set(commentRef, {
          id: commentId,
          postId,
          parentCommentId: sanitizeText(input.parentCommentId || '', 128),
          replyToName: sanitizeText(input.replyToName || '', FIELD_LIMITS.communityProfile.displayNameMax),
          authorUid: input.author.uid,
          authorName: safeAuthorName,
          authorAvatarType: input.author.avatarType || 'icon',
          authorAvatarIcon: sanitizeText(input.author.avatarIcon || 'stethoscope', FIELD_LIMITS.communityProfile.avatarIconMax) || 'stethoscope',
          authorAvatarColor: sanitizeText(input.author.avatarColor || 'emerald', FIELD_LIMITS.communityProfile.avatarColorMax) || 'emerald',
          authorAvatarUrl: sanitizeText(input.author.avatarUrl || '', FIELD_LIMITS.communityProfile.avatarUrlMax),
          body: cleanBody,
          isAcceptedAnswer: false,
          createdAt: serverTimestamp(),
        });
        tx.update(postRef, {
          commentsCount: currentCount + 1,
          lastCommentId: commentId,
          updatedAt: serverTimestamp(),
        });
      }),
      OperationType.CREATE,
      `community_posts/${postId}/comments/${commentId}`
    );
    return commentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `community_posts/${postId}/comments/${commentId}`);
  }
}

export async function deletePostComment(post: CommunityPost, comment: CommunityComment): Promise<void> {
  const postId = post.id;
  const commentRef = doc(db, 'community_posts', postId, 'comments', comment.id);
  const postRef = doc(db, 'community_posts', postId);

  try {
    await awaitFastWrite(
      runTransaction(db, async (tx) => {
        const postSnap = await tx.get(postRef);
        const currentCount = postSnap.exists()
          ? Number((postSnap.data() as CommunityPost).commentsCount || 0)
          : 0;
        tx.delete(commentRef);
        if (postSnap.exists() && currentCount > 0) {
          tx.update(postRef, {
            commentsCount: currentCount - 1,
            lastCommentId: comment.id,
            updatedAt: serverTimestamp(),
          });
        }
      }),
      OperationType.DELETE,
      `community_posts/${postId}/comments/${comment.id}`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `community_posts/${postId}/comments/${comment.id}`);
  }
}

export async function toggleAcceptedAnswer(
  postId: string,
  comment: CommunityComment
): Promise<void> {
  const docPath = `community_posts/${postId}/comments/${comment.id}`;
  try {
    await updateDoc(doc(db, 'community_posts', postId, 'comments', comment.id), {
      isAcceptedAnswer: !comment.isAcceptedAnswer,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function toggleCommentReaction(input: {
  postId: string;
  commentId: string;
  userId: string;
  emoji: EmojiReaction;
}): Promise<void> {
  if (!ID_PATTERN.test(input.userId) || !ID_PATTERN.test(input.postId) || !ID_PATTERN.test(input.commentId)) {
    throw new Error('Sign in to react to comments.');
  }
  const commentRef = doc(db, 'community_posts', input.postId, 'comments', input.commentId);
  const docPath = `community_posts/${input.postId}/comments/${input.commentId}`;

  try {
    await awaitFastWrite(
      runTransaction(db, async (tx) => {
        const snap = await tx.get(commentRef);
        if (!snap.exists()) return;
        const data = snap.data() as CommunityComment;
        const existingReactions = data.reactions || {};
        const currentEmoji = existingReactions[input.userId];
        if (!data.reactions) {
          tx.update(commentRef, { reactions: { [input.userId]: input.emoji } });
        } else if (currentEmoji === input.emoji) {
          tx.update(commentRef, { [`reactions.${input.userId}`]: deleteField() });
        } else {
          tx.update(commentRef, { [`reactions.${input.userId}`]: input.emoji });
        }
      }),
      OperationType.UPDATE,
      docPath
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

// ============================================================================
// CONTENT MODERATION & REPORTING
// ============================================================================

export async function submitContentReport(input: {
  targetType: ReportTargetType;
  targetId: string;
  parentId?: string;
  targetPreview: string;
  targetAuthorUid: string;
  reportedByUid: string;
  reportedByName: string;
  reason: ReportReason;
  details?: string;
  currentPostFlaggedCount?: number;
}): Promise<void> {
  const reportId = `${input.targetId}__${input.reportedByUid}`.slice(0, FIELD_LIMITS.id.max);
  const reportRef = doc(db, 'community_reports', reportId);

  const batch = writeBatch(db);
  batch.set(reportRef, {
    id: reportId,
    targetType: input.targetType,
    targetId: input.targetId,
    parentId: sanitizeText(input.parentId || '', 128),
    targetPreview: sanitizeText(input.targetPreview || '', FIELD_LIMITS.communityReport.previewMax),
    targetAuthorUid: sanitizeText(input.targetAuthorUid || '', 128),
    reportedByUid: input.reportedByUid,
    reportedByName: sanitizeText(input.reportedByName || 'Student', FIELD_LIMITS.communityProfile.displayNameMax),
    reason: input.reason,
    details: sanitizeText(input.details || '', FIELD_LIMITS.communityReport.detailsMax),
    status: 'open',
    createdAt: serverTimestamp(),
  });

  if (input.targetType === 'post') {
    batch.update(doc(db, 'community_posts', input.targetId), {
      flaggedCount: (input.currentPostFlaggedCount ?? 0) + 1,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `community_reports/${reportId}`);
  }
}

export function subscribeReportsForAdmin(
  onData: (reports: CommunityReport[]) => void
): Unsubscribe {
  const path = 'community_reports';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(120));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<CommunityReport, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export async function updateReportStatus(
  reportId: string,
  status: ReportStatus
): Promise<void> {
  const docPath = `community_reports/${reportId}`;
  try {
    await updateDoc(doc(db, 'community_reports', reportId), { status });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteCommunityReport(reportId: string): Promise<void> {
  const docPath = `community_reports/${reportId}`;
  try {
    await deleteDoc(doc(db, 'community_reports', reportId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function adminDeleteReportedContent(report: CommunityReport): Promise<void> {
  try {
    if (report.targetType === 'post') {
      const postRef = doc(db, 'community_posts', report.targetId);
      const snap = await getDoc(postRef);
      if (snap.exists()) {
        const post = snap.data() as CommunityPost;
        await deleteDoc(postRef);
        if (post.attachmentStoragePath && post.attachmentStoragePath !== 'inline_image') {
          void safeDeleteStorageObject(post.attachmentStoragePath);
        }
      }
    } else if (report.targetType === 'comment' && report.parentId) {
      await deleteDoc(doc(db, 'community_posts', report.parentId, 'comments', report.targetId));
    } else if (report.targetType === 'message' && report.parentId) {
      await deleteDoc(doc(db, 'chat_threads', report.parentId, 'messages', report.targetId));
    }
    await updateDoc(doc(db, 'community_reports', report.id), { status: 'resolved' });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `community_reports/${report.id}`);
  }
}

// ============================================================================
// REAL-TIME STUDENT CHAT (STUDY ROOMS & DIRECT MESSAGES)
// ============================================================================

let roomsInitialized = false;

export async function ensureDefaultStudyRooms(): Promise<void> {
  if (roomsInitialized) return;
  try {
    await Promise.all(
      DEFAULT_STUDY_ROOMS.map(async (room) => {
        const refDoc = doc(db, 'chat_threads', room.id);
        const snap = await getDoc(refDoc);
        if (!snap.exists()) {
          await setDoc(refDoc, {
            id: room.id,
            threadType: 'room',
            title: room.title,
            subject: room.subject,
            participantUids: [],
            participantNames: [],
            lastMessageId: '',
            lastMessageText: room.description,
            lastMessageSenderUid: '',
            lastMessageSenderName: '',
            lastMessageAt: serverTimestamp(),
            createdAt: serverTimestamp(),
          });
        }
      })
    );
    roomsInitialized = true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'chat_threads');
  }
}

export function subscribeStudyRooms(
  onData: (threads: ChatThread[]) => void
): Unsubscribe {
  const path = 'chat_threads';
  const q = query(collection(db, path), where('threadType', '==', 'room'), limit(20));

  return onSnapshot(
    q,
    (snapshot) => {
      const orderMap = new Map<string, number>(
        DEFAULT_STUDY_ROOMS.map((r, i) => [r.id, i] as const)
      );
      const items = snapshot.docs
        .map((d) => ({
          ...(d.data() as Omit<ChatThread, 'id'>),
          id: d.id,
        }))
        .sort((a, b) => (orderMap.get(a.id) ?? 99) - (orderMap.get(b.id) ?? 99));
      onData(items);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeMyDmThreads(
  userId: string,
  onData: (threads: ChatThread[]) => void
): Unsubscribe {
  const path = 'chat_threads';
  const q = query(
    collection(db, path),
    where('participantUids', 'array-contains', userId),
    limit(60)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      const items = snapshot.docs
        .map((d) => ({
          ...(d.data() as Omit<ChatThread, 'id'>),
          id: d.id,
        }))
        .sort(
          (a, b) =>
            (b.lastMessageAt?.toMillis() ?? now) - (a.lastMessageAt?.toMillis() ?? now)
        );
      onData(items);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeMyChatReadCursors(
  userId: string,
  onData: (cursors: Record<string, ChatReadCursor>) => void
): Unsubscribe {
  const path = `users/${userId}/chat_reads`;
  const q = query(collection(db, path), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const map: Record<string, ChatReadCursor> = {};
      snapshot.docs.forEach((d) => {
        map[d.id] = {
          ...(d.data() as ChatReadCursor),
          threadId: d.id,
        };
      });
      onData(map);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData({});
    }
  );
}

export function subscribeThreadMessages(
  threadId: string,
  limitCount: number,
  onData: (messages: ChatMessage[]) => void
): Unsubscribe {
  const path = `chat_threads/${threadId}/messages`;
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(limitCount));

  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      const items = snapshot.docs
        .map((d) => ({
          ...(d.data() as Omit<ChatMessage, 'id'>),
          id: d.id,
        }))
        .sort(
          (a, b) =>
            (a.createdAt?.toMillis() ?? now) - (b.createdAt?.toMillis() ?? now)
        );
      onData(items);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export async function openOrCreateDmThread(
  currentUser: CommunityProfile,
  targetUser: CommunityProfile
): Promise<ChatThread> {
  if (!ID_PATTERN.test(currentUser.uid) || !ID_PATTERN.test(targetUser.uid)) {
    throw new Error('Authentication required to message another student.');
  }
  if (currentUser.uid === targetUser.uid) {
    throw new Error('Choose another classmate to start a private message.');
  }
  if (targetUser.allowDirectMessages === false) {
    throw new Error(`${targetUser.displayName || 'This student'} has restricted direct messages to Study Rooms only.`);
  }

  const threadId = createDeterministicDmThreadId(currentUser.uid, targetUser.uid);
  const docPath = `chat_threads/${threadId}`;
  const threadRef = doc(db, 'chat_threads', threadId);

  try {
    const existing = await getDoc(threadRef);
    if (existing.exists()) {
      return { ...(existing.data() as Omit<ChatThread, 'id'>), id: existing.id };
    }

    const myName =
      sanitizeText(currentUser.displayName || 'Student', FIELD_LIMITS.communityProfile.displayNameMax) ||
      'Student';
    const peerName =
      sanitizeText(targetUser.displayName || 'Student', FIELD_LIMITS.communityProfile.displayNameMax) ||
      'Student';

    const sortedPairs = [
      { uid: currentUser.uid, name: myName },
      { uid: targetUser.uid, name: peerName },
    ].sort((a, b) => a.uid.localeCompare(b.uid));

    const combinedTitle = `${sortedPairs[0].name} & ${sortedPairs[1].name}`.slice(0, 120).trim() || 'Direct Message';

    const payload = {
      id: threadId,
      threadType: 'dm' as const,
      title: combinedTitle,
      subject: 'Direct Message',
      participantUids: sortedPairs.map((p) => p.uid),
      participantNames: sortedPairs.map((p) => p.name),
      lastMessageId: '',
      lastMessageText: 'Direct conversation started',
      lastMessageSenderUid: '',
      lastMessageSenderName: '',
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    };

    await awaitFastWrite(
      setDoc(threadRef, payload),
      OperationType.CREATE,
      docPath
    );
    return {
      ...payload,
      lastMessageAt: null,
      createdAt: null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function sendChatMessage(input: {
  thread: ChatThread;
  sender: CommunityProfile;
  body: string;
  attachmentType?: CommunityAttachmentType;
  attachmentUrl?: string;
  attachmentStoragePath?: string;
  attachmentName?: string;
  attachmentMimeType?: string;
  attachmentSizeBytes?: number;
}): Promise<string> {
  const cleanBody = sanitizeText(input.body || '', FIELD_LIMITS.chatMessage.bodyMax);
  const attType = input.attachmentType || 'none';
  if (!cleanBody && attType === 'none') {
    throw new Error('Type a message or attach a voice note, image, video, or document.');
  }

  assertRateLimit('message', cleanBody || undefined);

  const msgId = generateSafeId('msg');
  const threadRef = doc(db, 'chat_threads', input.thread.id);
  const msgRef = doc(db, 'chat_threads', input.thread.id, 'messages', msgId);
  const readCursorRef = doc(db, 'users', input.sender.uid, 'chat_reads', input.thread.id);

  const summaryText = cleanBody
    ? cleanBody.slice(0, 180)
    : attType === 'voice'
    ? 'Sent a voice note'
    : attType === 'image'
    ? 'Shared an image'
    : attType === 'video'
    ? 'Shared a video'
    : 'Shared a study document';

  const batch = writeBatch(db);
  batch.set(msgRef, {
    id: msgId,
    threadId: input.thread.id,
    threadType: input.thread.threadType,
    allowedUids: input.thread.threadType === 'dm' ? input.thread.participantUids : [],
    senderUid: input.sender.uid,
    senderName: sanitizeText(input.sender.displayName || 'Student', FIELD_LIMITS.communityProfile.displayNameMax),
    senderAvatarType: input.sender.avatarType || 'icon',
    senderAvatarIcon: sanitizeText(input.sender.avatarIcon || 'stethoscope', FIELD_LIMITS.communityProfile.avatarIconMax),
    senderAvatarColor: sanitizeText(input.sender.avatarColor || 'emerald', FIELD_LIMITS.communityProfile.avatarColorMax),
    senderAvatarUrl: sanitizeText(input.sender.avatarUrl || '', FIELD_LIMITS.communityProfile.avatarUrlMax),
    body: cleanBody,
    attachmentType: attType,
    attachmentUrl: sanitizeText(input.attachmentUrl || '', FIELD_LIMITS.communityPost.attachmentUrlMax),
    attachmentStoragePath: sanitizeText(input.attachmentStoragePath || '', 500),
    attachmentName: sanitizeText(input.attachmentName || '', FIELD_LIMITS.communityPost.attachmentNameMax),
    attachmentMimeType: sanitizeText(input.attachmentMimeType || '', 120),
    attachmentSizeBytes: Math.max(0, Math.round(input.attachmentSizeBytes || 0)),
    createdAt: serverTimestamp(),
  });
  batch.update(threadRef, {
    lastMessageId: msgId,
    lastMessageText: sanitizeText(summaryText, 300),
    lastMessageSenderUid: input.sender.uid,
    lastMessageSenderName: sanitizeText(input.sender.displayName || 'Student', FIELD_LIMITS.communityProfile.displayNameMax),
    lastMessageAt: serverTimestamp(),
  });
  batch.set(readCursorRef, {
    threadId: input.thread.id,
    lastReadAt: serverTimestamp(),
  });

  try {
    await awaitFastWrite(
      batch.commit(),
      OperationType.WRITE,
      `chat_threads/${input.thread.id}/messages/${msgId}`
    );
    return msgId;
  } catch (error) {
    if (
      input.attachmentStoragePath &&
      !input.attachmentStoragePath.startsWith('inline_') &&
      input.attachmentStoragePath !== 'external_link'
    ) {
      void safeDeleteStorageObject(input.attachmentStoragePath);
    }
    handleFirestoreError(error, OperationType.WRITE, `chat_threads/${input.thread.id}/messages/${msgId}`);
  }
}

export async function deleteChatMessage(message: ChatMessage): Promise<void> {
  const docPath = `chat_threads/${message.threadId}/messages/${message.id}`;
  try {
    await deleteDoc(doc(db, 'chat_threads', message.threadId, 'messages', message.id));
    if (
      message.attachmentStoragePath &&
      !message.attachmentStoragePath.startsWith('inline_') &&
      message.attachmentStoragePath !== 'external_link'
    ) {
      void safeDeleteStorageObject(message.attachmentStoragePath);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function toggleChatMessageReaction(input: {
  threadId: string;
  messageId: string;
  userId: string;
  emoji: EmojiReaction;
}): Promise<void> {
  if (!ID_PATTERN.test(input.userId) || !ID_PATTERN.test(input.threadId) || !ID_PATTERN.test(input.messageId)) {
    throw new Error('Sign in to react to messages.');
  }
  const msgRef = doc(db, 'chat_threads', input.threadId, 'messages', input.messageId);
  const docPath = `chat_threads/${input.threadId}/messages/${input.messageId}`;

  try {
    await awaitFastWrite(
      runTransaction(db, async (tx) => {
        const snap = await tx.get(msgRef);
        if (!snap.exists()) return;
        const data = snap.data() as ChatMessage;
        const existingReactions = data.reactions || {};
        const currentEmoji = existingReactions[input.userId];
        if (!data.reactions) {
          tx.update(msgRef, { reactions: { [input.userId]: input.emoji } });
        } else if (currentEmoji === input.emoji) {
          tx.update(msgRef, { [`reactions.${input.userId}`]: deleteField() });
        } else {
          tx.update(msgRef, { [`reactions.${input.userId}`]: input.emoji });
        }
      }),
      OperationType.UPDATE,
      docPath
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function markThreadRead(userId: string, threadId: string): Promise<void> {
  if (!ID_PATTERN.test(userId) || !ID_PATTERN.test(threadId)) return;
  try {
    await setDoc(doc(db, 'users', userId, 'chat_reads', threadId), {
      threadId,
      lastReadAt: serverTimestamp(),
    });
  } catch {
    // Non-critical read cursor failure should not block chat viewing
  }
}
