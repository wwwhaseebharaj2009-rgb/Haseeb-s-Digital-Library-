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
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, logFirestoreListenerError, OperationType } from './firestoreErrors';
import { awaitFastWrite } from './libraryService';
import {
  CONTACT_ADMIN_EMAIL,
  createEmptyPermissionsMap,
  generateSafeId,
  ID_PATTERN,
  sanitizeText,
} from './validation';
import type {
  AdminAuditLog,
  AdminPermissionsMap,
  AdminRecord,
  ExamLeaderboardOverride,
  OwnerAppReview,
} from '../types/library';

// ============================================================================
// APPOINTED ADMINISTRATORS & 17-PERMISSION RBAC MANAGEMENT (OWNER-CONTROLLED)
// ============================================================================

export function subscribeMyAdminRecord(
  uid: string,
  onData: (record: AdminRecord | null) => void
): Unsubscribe {
  if (!ID_PATTERN.test(uid)) {
    onData(null);
    return () => undefined;
  }
  const path = `admins/${uid}`;
  return onSnapshot(
    doc(db, 'admins', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data() as Partial<AdminRecord>;
      onData({
        uid: snap.id,
        email: data.email || '',
        displayName: data.displayName || 'Administrator',
        status: data.status === 'suspended' ? 'suspended' : 'active',
        roleLabel: data.roleLabel || 'Appointed Admin',
        permissions: { ...createEmptyPermissionsMap(), ...(data.permissions || {}) },
        assignedByUid: data.assignedByUid || '',
        assignedByEmail: data.assignedByEmail || '',
        createdAt: data.createdAt ?? null,
        updatedAt: data.updatedAt ?? null,
      });
    },
    () => {
      // Non-admin accounts cleanly receive null
      onData(null);
    }
  );
}

export function subscribeAllAdminsForOwner(
  onData: (admins: AdminRecord[]) => void
): Unsubscribe {
  const path = 'admins';
  return onSnapshot(
    query(collection(db, path), limit(100)),
    (snap) => {
      const items = snap.docs
        .map((d) => {
          const data = d.data() as Partial<AdminRecord>;
          return {
            uid: d.id,
            email: data.email || '',
            displayName: data.displayName || 'Administrator',
            status: data.status === 'suspended' ? ('suspended' as const) : ('active' as const),
            roleLabel: data.roleLabel || 'Appointed Admin',
            permissions: { ...createEmptyPermissionsMap(), ...(data.permissions || {}) },
            assignedByUid: data.assignedByUid || '',
            assignedByEmail: data.assignedByEmail || '',
            createdAt: data.createdAt ?? null,
            updatedAt: data.updatedAt ?? null,
          };
        })
        .sort((a, b) => a.displayName.localeCompare(b.displayName));
      onData(items);
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, path);
      onData([]);
    }
  );
}

export async function upsertAppointedAdmin(input: {
  targetUid: string;
  targetEmail: string;
  targetDisplayName: string;
  roleLabel: string;
  status: 'active' | 'suspended';
  permissions: AdminPermissionsMap;
  ownerUid: string;
  ownerEmail: string;
  isNew?: boolean;
}): Promise<void> {
  if (!ID_PATTERN.test(input.targetUid) || !ID_PATTERN.test(input.ownerUid)) {
    throw new Error('Valid user UID is required.');
  }
  if (input.targetEmail.trim().toLowerCase() === CONTACT_ADMIN_EMAIL.toLowerCase()) {
    throw new Error('The Original Super Owner account cannot be altered or demoted.');
  }

  const normalizedPermissions: AdminPermissionsMap = {
    ...createEmptyPermissionsMap(),
    ...input.permissions,
  };

  const docPath = `admins/${input.targetUid}`;
  await awaitFastWrite(
    setDoc(
      doc(db, 'admins', input.targetUid),
      {
        uid: input.targetUid,
        email: sanitizeText(input.targetEmail, 254),
        displayName: sanitizeText(input.targetDisplayName || 'Appointed Admin', 120),
        status: input.status,
        roleLabel: sanitizeText(input.roleLabel || 'Appointed Admin', 80),
        permissions: normalizedPermissions,
        assignedByUid: input.ownerUid,
        assignedByEmail: sanitizeText(input.ownerEmail || CONTACT_ADMIN_EMAIL, 254),
        ...(input.isNew ? { createdAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    ),
    OperationType.WRITE,
    docPath
  );
}

export async function removeAppointedAdmin(targetUid: string, targetEmail?: string): Promise<void> {
  if (!ID_PATTERN.test(targetUid)) return;
  if ((targetEmail || '').trim().toLowerCase() === CONTACT_ADMIN_EMAIL.toLowerCase()) {
    throw new Error('The Original Super Owner cannot be removed.');
  }
  try {
    await deleteDoc(doc(db, 'admins', targetUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `admins/${targetUid}`);
  }
}

// ============================================================================
// ADMINISTRATIVE AUDIT LOGS
// ============================================================================

export async function logAdminAuditAction(input: {
  actorUid: string;
  actorName: string;
  actorEmail: string;
  actorRole: 'owner' | 'admin';
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
}): Promise<void> {
  if (!ID_PATTERN.test(input.actorUid)) return;
  const logId = generateSafeId('aud');
  try {
    await setDoc(doc(db, 'admin_audit_logs', logId), {
      id: logId,
      actorUid: input.actorUid,
      actorName: sanitizeText(input.actorName || 'Administrator', 120),
      actorEmail: sanitizeText(input.actorEmail || '', 254),
      actorRole: input.actorRole,
      action: sanitizeText(input.action, 80),
      targetType: sanitizeText(input.targetType, 60),
      targetId: sanitizeText(input.targetId || 'system', 128),
      summary: sanitizeText(input.summary, 400),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit log recording
  }
}

export function subscribeAdminAuditLogs(
  onData: (logs: AdminAuditLog[]) => void
): Unsubscribe {
  const path = 'admin_audit_logs';
  return onSnapshot(
    query(collection(db, path), orderBy('createdAt', 'desc'), limit(120)),
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as Omit<AdminAuditLog, 'id'>), id: d.id })));
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, path);
      onData([]);
    }
  );
}

// ============================================================================
// LEADERBOARD DISPLAY OVERRIDES (HIDE FROM TEST OR EDIT DISPLAY WITHOUT CHANGING MARKS)
// ============================================================================

export function buildLeaderboardOverrideId(examId: string, studentUid: string): string {
  const safeExam = examId === '__global__' ? 'global' : examId;
  return `${safeExam}__${studentUid}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

export function subscribeLeaderboardOverrides(
  onData: (overrides: ExamLeaderboardOverride[]) => void
): Unsubscribe {
  const path = 'exam_leaderboard_overrides';
  return onSnapshot(
    query(collection(db, path), limit(250)),
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          ...(d.data() as Omit<ExamLeaderboardOverride, 'id'>),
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

export async function saveExamLeaderboardOverride(input: {
  examId: string;
  studentUid: string;
  hiddenFromLeaderboard: boolean;
  customDisplayName?: string;
  note?: string;
  updatedByUid: string;
}): Promise<string> {
  if (!ID_PATTERN.test(input.studentUid) || !ID_PATTERN.test(input.updatedByUid)) {
    throw new Error('Valid student and administrator IDs are required.');
  }
  const overrideId = buildLeaderboardOverrideId(input.examId, input.studentUid);
  await awaitFastWrite(
    setDoc(doc(db, 'exam_leaderboard_overrides', overrideId), {
      id: overrideId,
      examId: sanitizeText(input.examId || '__global__', 128),
      studentUid: input.studentUid,
      hiddenFromLeaderboard: Boolean(input.hiddenFromLeaderboard),
      customDisplayName: sanitizeText(input.customDisplayName || '', 120),
      note: sanitizeText(input.note || '', 300),
      updatedByUid: input.updatedByUid,
      updatedAt: serverTimestamp(),
    }),
    OperationType.WRITE,
    `exam_leaderboard_overrides/${overrideId}`
  );
  return overrideId;
}

export async function deleteExamLeaderboardOverride(overrideId: string): Promise<void> {
  if (!ID_PATTERN.test(overrideId)) return;
  try {
    await deleteDoc(doc(db, 'exam_leaderboard_overrides', overrideId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `exam_leaderboard_overrides/${overrideId}`);
  }
}

// ============================================================================
// OWNER & ADMIN IN-APP APP REVIEW / IMPROVEMENT BOX
// ============================================================================

export function subscribeOwnerAppReviews(
  onData: (reviews: OwnerAppReview[]) => void
): Unsubscribe {
  const path = 'owner_app_reviews';
  return onSnapshot(
    query(collection(db, path), orderBy('updatedAt', 'desc'), limit(80)),
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as Omit<OwnerAppReview, 'id'>), id: d.id })));
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, path);
      onData([]);
    }
  );
}

export async function submitOwnerAppReview(input: {
  authorUid: string;
  authorName: string;
  authorRole: 'owner' | 'admin';
  category: OwnerAppReview['category'];
  priority: OwnerAppReview['priority'];
  title: string;
  details: string;
}): Promise<string> {
  if (!ID_PATTERN.test(input.authorUid)) {
    throw new Error('Authentication required.');
  }
  const reviewId = generateSafeId('rev');
  await awaitFastWrite(
    setDoc(doc(db, 'owner_app_reviews', reviewId), {
      id: reviewId,
      authorUid: input.authorUid,
      authorName: sanitizeText(input.authorName || 'Administrator', 120),
      authorRole: input.authorRole,
      category: input.category,
      priority: input.priority,
      title: sanitizeText(input.title, 160),
      details: sanitizeText(input.details, 2500),
      status: 'open',
      ownerNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    `owner_app_reviews/${reviewId}`
  );
  return reviewId;
}

export async function updateOwnerAppReview(input: {
  reviewId: string;
  status: OwnerAppReview['status'];
  ownerNote?: string;
}): Promise<void> {
  await awaitFastWrite(
    updateDoc(doc(db, 'owner_app_reviews', input.reviewId), {
      status: input.status,
      ownerNote: sanitizeText(input.ownerNote || '', 1000),
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    `owner_app_reviews/${input.reviewId}`
  );
}

export async function deleteOwnerAppReview(reviewId: string): Promise<void> {
  if (!ID_PATTERN.test(reviewId)) return;
  try {
    await deleteDoc(doc(db, 'owner_app_reviews', reviewId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `owner_app_reviews/${reviewId}`);
  }
}
