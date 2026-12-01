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
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, logFirestoreListenerError, OperationType } from './firestoreErrors';
import { awaitFastWrite } from './libraryService';
import { generateSafeId, ID_PATTERN, sanitizeText } from './validation';
import type {
  CallPermissionPair,
  EcosystemSettings,
  LiveCallCandidate,
  LiveCallSession,
  LiveCallStatus,
  LiveVoiceLecture,
  OwnerCommandAction,
  SpokenEnglishTurnResult,
  StudentProfileVisibilityMode,
  VoiceLectureQuestion,
} from '../types/library';

export const GLOBAL_ECOSYSTEM_SETTINGS_ID = 'global';

export function createSortedPairId(uidA: string, uidB: string): string {
  const sorted = [uidA.trim(), uidB.trim()].sort();
  return `${sorted[0]}__${sorted[1]}`;
}

export function subscribeEcosystemSettings(
  onData: (settings: EcosystemSettings) => void
): Unsubscribe {
  const docPath = `ecosystem_settings/${GLOBAL_ECOSYSTEM_SETTINGS_ID}`;
  return onSnapshot(
    doc(db, 'ecosystem_settings', GLOBAL_ECOSYSTEM_SETTINGS_ID),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData({
          id: GLOBAL_ECOSYSTEM_SETTINGS_ID,
          studentProfileVisibility: 'hidden',
          approvedProfileViewPairs: [],
          updatedByUid: '',
          updatedAt: null,
        });
        return;
      }
      const data = snapshot.data() as Partial<EcosystemSettings>;
      onData({
        id: snapshot.id,
        studentProfileVisibility:
          data.studentProfileVisibility === 'public' || data.studentProfileVisibility === 'approved_only'
            ? data.studentProfileVisibility
            : 'hidden',
        approvedProfileViewPairs: Array.isArray(data.approvedProfileViewPairs)
          ? data.approvedProfileViewPairs
          : [],
        updatedByUid: data.updatedByUid || '',
        updatedByName: data.updatedByName || '',
        updatedAt: data.updatedAt || null,
      });
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.GET, docPath);
    }
  );
}

export async function updateStudentProfileVisibility(input: {
  mode: StudentProfileVisibilityMode;
  approvedProfileViewPairs?: string[];
  updatedByUid: string;
  updatedByName?: string;
}): Promise<void> {
  if (!ID_PATTERN.test(input.updatedByUid)) {
    throw new Error('Authentication required to update student profile visibility.');
  }
  const docPath = `ecosystem_settings/${GLOBAL_ECOSYSTEM_SETTINGS_ID}`;
  await awaitFastWrite(
    setDoc(doc(db, 'ecosystem_settings', GLOBAL_ECOSYSTEM_SETTINGS_ID), {
      id: GLOBAL_ECOSYSTEM_SETTINGS_ID,
      studentProfileVisibility: input.mode,
      approvedProfileViewPairs: (input.approvedProfileViewPairs || []).slice(0, 500),
      updatedByUid: input.updatedByUid,
      updatedByName: sanitizeText(input.updatedByName || 'Administrator', 120),
      updatedAt: serverTimestamp(),
    }),
    OperationType.WRITE,
    docPath
  );
}

export function canViewStudentProfile(input: {
  viewerUid: string;
  targetUid: string;
  viewerIsAdmin: boolean;
  targetIsOfficialAdmin?: boolean;
  settings?: EcosystemSettings | null;
}): boolean {
  const { viewerUid, targetUid, viewerIsAdmin, targetIsOfficialAdmin, settings } = input;
  if (!viewerUid || !targetUid) return false;
  if (viewerIsAdmin || viewerUid === targetUid || targetIsOfficialAdmin) return true;
  const mode = settings?.studentProfileVisibility || 'hidden';
  if (mode === 'public') return true;
  if (mode === 'approved_only') {
    const pairKey = createSortedPairId(viewerUid, targetUid);
    return Boolean(settings?.approvedProfileViewPairs?.includes(pairKey));
  }
  return false;
}

// ============================================================================
// CALL PERMISSIONS (PAIR CONTROLLED BY OWNER / ADMIN; OWNER CALLS ANYONE)
// ============================================================================

export function subscribeCallPermissions(
  userId: string,
  isManager: boolean,
  onData: (pairs: CallPermissionPair[]) => void
): Unsubscribe {
  const path = 'call_permissions';
  if (isManager) {
    return onSnapshot(
      query(collection(db, path), orderBy('updatedAt', 'desc'), limit(250)),
      (snapshot) => {
        onData(
          snapshot.docs.map((d) => ({
            ...(d.data() as Omit<CallPermissionPair, 'id'>),
            id: d.id,
          }))
        );
      },
      (error) => {
        logFirestoreListenerError(error, OperationType.LIST, path);
        onData([]);
      }
    );
  }

  let asUserA: CallPermissionPair[] = [];
  let asUserB: CallPermissionPair[] = [];

  const emitMerged = () => {
    const map = new Map<string, CallPermissionPair>();
    [...asUserA, ...asUserB].forEach((p) => map.set(p.id, p));
    onData(Array.from(map.values()));
  };

  const unsubA = onSnapshot(
    query(collection(db, path), where('uidA', '==', userId), limit(100)),
    (snap) => {
      asUserA = snap.docs.map((d) => ({
        ...(d.data() as Omit<CallPermissionPair, 'id'>),
        id: d.id,
      }));
      emitMerged();
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      asUserA = [];
      emitMerged();
    }
  );

  const unsubB = onSnapshot(
    query(collection(db, path), where('uidB', '==', userId), limit(100)),
    (snap) => {
      asUserB = snap.docs.map((d) => ({
        ...(d.data() as Omit<CallPermissionPair, 'id'>),
        id: d.id,
      }));
      emitMerged();
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      asUserB = [];
      emitMerged();
    }
  );

  return () => {
    unsubA();
    unsubB();
  };
}

export async function setCallPairPermission(input: {
  uidA: string;
  uidB: string;
  nameA: string;
  nameB: string;
  enabled: boolean;
  grantedByUid: string;
  grantedByName?: string;
}): Promise<string> {
  if (!ID_PATTERN.test(input.uidA) || !ID_PATTERN.test(input.uidB) || input.uidA === input.uidB) {
    throw new Error('Select two different registered users.');
  }
  const [firstUid, secondUid] = [input.uidA, input.uidB].sort();
  const firstIsA = firstUid === input.uidA;
  const pairId = `${firstUid}__${secondUid}`;
  const docPath = `call_permissions/${pairId}`;

  await awaitFastWrite(
    setDoc(doc(db, 'call_permissions', pairId), {
      id: pairId,
      uidA: firstUid,
      uidB: secondUid,
      nameA: sanitizeText(firstIsA ? input.nameA : input.nameB, 120) || 'Student',
      nameB: sanitizeText(firstIsA ? input.nameB : input.nameA, 120) || 'Student',
      enabled: Boolean(input.enabled),
      grantedByUid: input.grantedByUid,
      grantedByName: sanitizeText(input.grantedByName || 'Admin', 120),
      updatedAt: serverTimestamp(),
    }),
    OperationType.WRITE,
    docPath
  );
  return pairId;
}

export async function deleteCallPairPermission(pairId: string): Promise<void> {
  if (!ID_PATTERN.test(pairId)) return;
  try {
    await deleteDoc(doc(db, 'call_permissions', pairId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `call_permissions/${pairId}`);
  }
}

export function canInitiateAudioCall(input: {
  callerUid: string;
  calleeUid: string;
  callerIsSuperOwner: boolean;
  permissions: CallPermissionPair[];
}): boolean {
  const { callerUid, calleeUid, callerIsSuperOwner, permissions } = input;
  if (!callerUid || !calleeUid || callerUid === calleeUid) return false;
  if (callerIsSuperOwner) return true;
  const targetPairId = createSortedPairId(callerUid, calleeUid);
  return permissions.some((p) => p.id === targetPairId && p.enabled === true);
}

// ============================================================================
// REAL-TIME 1-ON-1 WEBRTC LIVE AUDIO CALLS
// ============================================================================

export function subscribeIncomingCalls(
  calleeUid: string,
  onData: (calls: LiveCallSession[]) => void
): Unsubscribe {
  const path = 'live_calls';
  const q = query(
    collection(db, path),
    where('calleeUid', '==', calleeUid),
    limit(20)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ ...(d.data() as Omit<LiveCallSession, 'id'>), id: d.id }))
        .sort((a, b) => (b.startedAtMs || 0) - (a.startedAtMs || 0));
      onData(items);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeCallSession(
  callId: string,
  onData: (call: LiveCallSession | null) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'live_calls', callId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData({ ...(snap.data() as Omit<LiveCallSession, 'id'>), id: snap.id });
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.GET, `live_calls/${callId}`);
    }
  );
}

export async function initiateLiveAudioCall(input: {
  callerUid: string;
  callerName: string;
  callerIsOwner: boolean;
  calleeUid: string;
  calleeName: string;
  offerSdp: string;
}): Promise<string> {
  if (!ID_PATTERN.test(input.callerUid) || !ID_PATTERN.test(input.calleeUid) || input.callerUid === input.calleeUid) {
    throw new Error('Choose another registered user to call.');
  }
  const callId = generateSafeId('call');
  const pairId = createSortedPairId(input.callerUid, input.calleeUid);
  const docPath = `live_calls/${callId}`;

  try {
    await setDoc(doc(db, 'live_calls', callId), {
      id: callId,
      pairId,
      callerUid: input.callerUid,
      callerName: sanitizeText(input.callerName || 'User', 120) || 'User',
      callerIsOwner: Boolean(input.callerIsOwner),
      calleeUid: input.calleeUid,
      calleeName: sanitizeText(input.calleeName || 'User', 120) || 'User',
      status: 'ringing' as LiveCallStatus,
      offerSdp: input.offerSdp.slice(0, 20000),
      answerSdp: '',
      startedAtMs: Date.now(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
  return callId;
}

export async function answerLiveAudioCall(callId: string, answerSdp: string): Promise<void> {
  const docPath = `live_calls/${callId}`;
  try {
    await updateDoc(doc(db, 'live_calls', callId), {
      status: 'accepted' as LiveCallStatus,
      answerSdp: answerSdp.slice(0, 20000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function updateLiveCallStatus(
  callId: string,
  status: LiveCallStatus,
  endedByUid: string
): Promise<void> {
  await awaitFastWrite(
    updateDoc(doc(db, 'live_calls', callId), {
      status,
      endedByUid,
      endedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    `live_calls/${callId}`
  );
}

export async function addLiveCallCandidate(input: {
  callId: string;
  senderUid: string;
  callerUid: string;
  calleeUid: string;
  candidateJson: string;
}): Promise<void> {
  const candidateId = generateSafeId('ice');
  const docPath = `live_calls/${input.callId}/candidates/${candidateId}`;
  try {
    await setDoc(doc(db, 'live_calls', input.callId, 'candidates', candidateId), {
      id: candidateId,
      callId: input.callId,
      senderUid: input.senderUid,
      callerUid: input.callerUid,
      calleeUid: input.calleeUid,
      candidateJson: input.candidateJson.slice(0, 4000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export function subscribeLiveCallCandidates(
  callId: string,
  onData: (candidates: LiveCallCandidate[]) => void
): Unsubscribe {
  const path = `live_calls/${callId}/candidates`;
  return onSnapshot(
    query(collection(db, path), orderBy('createdAt', 'asc'), limit(120)),
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          ...(d.data() as Omit<LiveCallCandidate, 'id'>),
          id: d.id,
        }))
      );
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

// ============================================================================
// LIVE VOICE LECTURES
// ============================================================================

export function subscribeLiveVoiceLectures(
  onData: (lectures: LiveVoiceLecture[]) => void
): Unsubscribe {
  const path = 'live_voice_lectures';
  return onSnapshot(
    query(collection(db, path), orderBy('startedAtMs', 'desc'), limit(40)),
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          ...(d.data() as Omit<LiveVoiceLecture, 'id'>),
          id: d.id,
        }))
      );
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export async function createOrStartVoiceLecture(input: {
  title: string;
  subject: string;
  description: string;
  hostUid: string;
  hostName: string;
}): Promise<string> {
  const lectureId = generateSafeId('lec');
  const docPath = `live_voice_lectures/${lectureId}`;
  await awaitFastWrite(
    setDoc(doc(db, 'live_voice_lectures', lectureId), {
      id: lectureId,
      title: sanitizeText(input.title, 180) || 'Live MDCAT Voice Session',
      subject: sanitizeText(input.subject || 'MDCAT Prep', 80) || 'MDCAT Prep',
      description: sanitizeText(input.description || '', 1000),
      hostUid: input.hostUid,
      hostName: sanitizeText(input.hostName || 'Instructor', 120) || 'Instructor',
      status: 'live',
      listenerCount: 0,
      startedAtMs: Date.now(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    docPath
  );
  return lectureId;
}

export async function updateVoiceLectureStatus(
  lectureId: string,
  status: 'live' | 'ended',
  listenerCount?: number
): Promise<void> {
  const docPath = `live_voice_lectures/${lectureId}`;
  await awaitFastWrite(
    updateDoc(doc(db, 'live_voice_lectures', lectureId), {
      status,
      ...(typeof listenerCount === 'number' ? { listenerCount: Math.max(0, Math.round(listenerCount)) } : {}),
      ...(status === 'ended' ? { endedAtMs: Date.now() } : {}),
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    docPath
  );
}

export async function deleteVoiceLecture(lectureId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'live_voice_lectures', lectureId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `live_voice_lectures/${lectureId}`);
  }
}

export function subscribeVoiceLectureQuestions(
  lectureId: string,
  onData: (questions: VoiceLectureQuestion[]) => void
): Unsubscribe {
  const path = `live_voice_lectures/${lectureId}/questions`;
  return onSnapshot(
    query(collection(db, path), orderBy('createdAt', 'asc'), limit(150)),
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          ...(d.data() as Omit<VoiceLectureQuestion, 'id'>),
          id: d.id,
        }))
      );
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export async function postVoiceLectureQuestion(input: {
  lectureId: string;
  authorUid: string;
  authorName: string;
  body: string;
}): Promise<string> {
  const cleanBody = sanitizeText(input.body, 1200);
  if (!cleanBody) throw new Error('Question cannot be empty.');
  const questionId = generateSafeId('qst');
  const docPath = `live_voice_lectures/${input.lectureId}/questions/${questionId}`;
  await awaitFastWrite(
    setDoc(doc(db, 'live_voice_lectures', input.lectureId, 'questions', questionId), {
      id: questionId,
      lectureId: input.lectureId,
      authorUid: input.authorUid,
      authorName: sanitizeText(input.authorName || 'Student', 120) || 'Student',
      body: cleanBody,
      createdAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    docPath
  );
  return questionId;
}

// ============================================================================
// SERVER AI INTEGRATIONS: OWNER VOICE COMMANDS & SPOKEN ENGLISH COACH
// ============================================================================

export async function sendOwnerAiCommand(input: {
  idToken: string;
  commandText: string;
  contextSnapshot: Record<string, unknown>;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
}): Promise<{ replyText: string; actions: OwnerCommandAction[] }> {
  const resp = await fetch('/api/ai/owner-command', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${input.idToken}`,
    },
    body: JSON.stringify({
      commandText: input.commandText,
      contextSnapshot: input.contextSnapshot,
      history: input.history || [],
    }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    error?: string;
    replyText?: string;
    actions?: OwnerCommandAction[];
  };
  if (!resp.ok) {
    throw new Error(data.error || 'Owner command request failed.');
  }
  return {
    replyText: data.replyText || 'Command processed.',
    actions: Array.isArray(data.actions) ? data.actions : [],
  };
}

export async function requestSpokenEnglishTurn(input: {
  message: string;
  scenario: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  studentName: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
}): Promise<SpokenEnglishTurnResult> {
  const resp = await fetch('/api/ai/spoken-english', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = (await resp.json().catch(() => ({}))) as Partial<SpokenEnglishTurnResult> & {
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || 'Spoken English AI Coach failed to respond.');
  }
  return {
    replyText: data.replyText || 'Good effort! Keep speaking.',
    correctedUserSentence: data.correctedUserSentence || input.message,
    grammarTip: data.grammarTip || '',
    vocabularyUpgrade: data.vocabularyUpgrade || '',
    fluencyScore: typeof data.fluencyScore === 'number' ? data.fluencyScore : 78,
    encouragement: data.encouragement || 'Nice progress!',
    followUpQuestion: data.followUpQuestion || 'What else would you like to discuss?',
  };
}
