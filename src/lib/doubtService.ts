import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, logFirestoreListenerError, OperationType } from './firestoreErrors';
import { awaitFastWrite } from './libraryService';
import { FIELD_LIMITS, generateSafeId, ID_PATTERN, sanitizeText } from './validation';
import type { DoubtReply, DoubtStatus, StudentDoubt } from '../types/library';

function parseDoubtDoc(id: string, raw: Record<string, unknown>): StudentDoubt {
  return {
    id,
    studentUid: String(raw.studentUid || ''),
    studentName: String(raw.studentName || 'Student'),
    subject: String(raw.subject || 'Biology'),
    chapter: String(raw.chapter || 'General'),
    title: String(raw.title || ''),
    description: String(raw.description || ''),
    imageUrl: typeof raw.imageUrl === 'string' && raw.imageUrl ? raw.imageUrl : undefined,
    status:
      raw.status === 'answered' || raw.status === 'resolved' ? raw.status : 'pending',
    assignedToUid: String(raw.assignedToUid || ''),
    assignedToName: String(raw.assignedToName || ''),
    replyCount: Number(raw.replyCount) || 0,
    lastReplyByRole:
      raw.lastReplyByRole === 'student' || raw.lastReplyByRole === 'teacher'
        ? raw.lastReplyByRole
        : 'none',
    lastReplyPreview: String(raw.lastReplyPreview || ''),
    createdAtMs: Number(raw.createdAtMs) || 0,
    updatedAtMs: Number(raw.updatedAtMs) || 0,
    createdAt: (raw.createdAt as Timestamp | null) ?? null,
    updatedAt: (raw.updatedAt as Timestamp | null) ?? null,
  };
}

export function subscribeMyDoubts(
  uid: string,
  onData: (doubts: StudentDoubt[]) => void
): Unsubscribe {
  if (!ID_PATTERN.test(uid)) {
    onData([]);
    return () => undefined;
  }
  const path = 'student_doubts';
  return onSnapshot(
    query(collection(db, path), where('studentUid', '==', uid), limit(150)),
    (snap) => {
      const list = snap.docs
        .map((d) => parseDoubtDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(list);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeAllDoubtsForAdmin(
  onData: (doubts: StudentDoubt[]) => void
): Unsubscribe {
  const path = 'student_doubts';
  return onSnapshot(
    query(collection(db, path), limit(250)),
    (snap) => {
      const list = snap.docs
        .map((d) => parseDoubtDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(list);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeAssignedDoubtsForAdmin(
  adminUid: string,
  onData: (doubts: StudentDoubt[]) => void
): Unsubscribe {
  if (!ID_PATTERN.test(adminUid)) {
    onData([]);
    return () => undefined;
  }
  const path = 'student_doubts';
  return onSnapshot(
    query(collection(db, path), where('assignedToUid', '==', adminUid), limit(200)),
    (snap) => {
      const list = snap.docs
        .map((d) => parseDoubtDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(list);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeDoubtReplies(
  doubtId: string,
  onData: (replies: DoubtReply[]) => void
): Unsubscribe {
  if (!ID_PATTERN.test(doubtId)) {
    onData([]);
    return () => undefined;
  }
  const path = `student_doubts/${doubtId}/replies`;
  return onSnapshot(
    query(collection(db, 'student_doubts', doubtId, 'replies'), orderBy('createdAt', 'asc'), limit(150)),
    (snap) => {
      const list = snap.docs.map((d) => {
        const raw = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          doubtId: String(raw.doubtId || doubtId),
          authorUid: String(raw.authorUid || ''),
          authorName: String(raw.authorName || 'User'),
          authorRole: raw.authorRole === 'teacher' ? 'teacher' : 'student',
          body: String(raw.body || ''),
          imageUrl: typeof raw.imageUrl === 'string' && raw.imageUrl ? raw.imageUrl : undefined,
          createdAt: (raw.createdAt as Timestamp | null) ?? null,
        } as DoubtReply;
      });
      onData(list);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export async function createStudentDoubt(input: {
  studentUid: string;
  studentName: string;
  subject: string;
  chapter: string;
  title: string;
  description: string;
  imageUrl?: string;
}): Promise<string> {
  if (!ID_PATTERN.test(input.studentUid)) {
    throw new Error('Sign in to submit an academic doubt.');
  }
  const doubtId = generateSafeId('dbt');
  const nowMs = Date.now();
  const payload: Record<string, unknown> = {
    id: doubtId,
    studentUid: input.studentUid,
    studentName: sanitizeText(input.studentName || 'Student', 120),
    subject: sanitizeText(input.subject || 'Biology', 80),
    chapter: sanitizeText(input.chapter || 'General', FIELD_LIMITS.doubt.chapterMax),
    title: sanitizeText(input.title, FIELD_LIMITS.doubt.titleMax),
    description: sanitizeText(input.description, FIELD_LIMITS.doubt.descriptionMax),
    status: 'pending',
    assignedToUid: '',
    assignedToName: '',
    replyCount: 0,
    lastReplyByRole: 'none',
    lastReplyPreview: '',
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.imageUrl && input.imageUrl.trim()) {
    payload.imageUrl = input.imageUrl.trim().slice(0, FIELD_LIMITS.doubt.imageUrlMax);
  }

  await awaitFastWrite(
    setDoc(doc(db, 'student_doubts', doubtId), payload),
    OperationType.CREATE,
    `student_doubts/${doubtId}`
  );
  return doubtId;
}

export async function postDoubtReply(input: {
  doubt: StudentDoubt;
  authorUid: string;
  authorName: string;
  authorRole: 'student' | 'teacher';
  body: string;
  imageUrl?: string;
  nextStatus?: DoubtStatus;
}): Promise<string> {
  if (!ID_PATTERN.test(input.authorUid) || !ID_PATTERN.test(input.doubt.id)) {
    throw new Error('Invalid doubt thread.');
  }
  const replyId = generateSafeId('drp');
  const cleanBody = sanitizeText(input.body, FIELD_LIMITS.doubt.replyMax);
  if (!cleanBody) throw new Error('Reply text cannot be empty.');

  const replyPayload: Record<string, unknown> = {
    id: replyId,
    doubtId: input.doubt.id,
    authorUid: input.authorUid,
    authorName: sanitizeText(input.authorName || 'Educator', 120),
    authorRole: input.authorRole,
    body: cleanBody,
    createdAt: serverTimestamp(),
  };
  if (input.imageUrl && input.imageUrl.trim()) {
    replyPayload.imageUrl = input.imageUrl.trim().slice(0, FIELD_LIMITS.doubt.imageUrlMax);
  }

  await awaitFastWrite(
    setDoc(doc(db, 'student_doubts', input.doubt.id, 'replies', replyId), replyPayload),
    OperationType.CREATE,
    `student_doubts/${input.doubt.id}/replies/${replyId}`
  );

  const computedStatus: DoubtStatus =
    input.nextStatus ||
    (input.authorRole === 'teacher'
      ? 'answered'
      : input.doubt.status === 'resolved'
        ? 'pending'
        : input.doubt.status);

  await awaitFastWrite(
    updateDoc(doc(db, 'student_doubts', input.doubt.id), {
      status: computedStatus,
      replyCount: Math.min(999, (input.doubt.replyCount || 0) + 1),
      lastReplyByRole: input.authorRole,
      lastReplyPreview: sanitizeText(cleanBody, 260),
      updatedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    `student_doubts/${input.doubt.id}`
  );

  return replyId;
}

export async function updateDoubtStatus(
  doubtId: string,
  status: DoubtStatus
): Promise<void> {
  if (!ID_PATTERN.test(doubtId)) return;
  await awaitFastWrite(
    updateDoc(doc(db, 'student_doubts', doubtId), {
      status,
      updatedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    `student_doubts/${doubtId}`
  );
}

export async function assignDoubtToTeacher(
  doubtId: string,
  assignedToUid: string,
  assignedToName: string
): Promise<void> {
  if (!ID_PATTERN.test(doubtId)) return;
  await awaitFastWrite(
    updateDoc(doc(db, 'student_doubts', doubtId), {
      assignedToUid: sanitizeText(assignedToUid, 128),
      assignedToName: sanitizeText(assignedToName, 120),
      updatedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    `student_doubts/${doubtId}`
  );
}

export async function deleteStudentDoubt(doubtId: string): Promise<void> {
  if (!ID_PATTERN.test(doubtId)) return;
  try {
    await deleteDoc(doc(db, 'student_doubts', doubtId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `student_doubts/${doubtId}`);
  }
}

export function subscribeOfficialEducators(
  onData: (teachers: Array<{ uid: string; displayName: string }>) => void
): Unsubscribe {
  const path = 'community_profiles';
  return onSnapshot(
    query(collection(db, path), where('isOfficialAdmin', '==', true), limit(50)),
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data() as { displayName?: string };
          return {
            uid: d.id,
            displayName: data.displayName || 'Educator',
          };
        })
        .sort((a, b) => a.displayName.localeCompare(b.displayName));
      onData(list);
    },
    () => {
      onData([]);
    }
  );
}
