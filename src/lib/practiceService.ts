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
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, logFirestoreListenerError, OperationType } from './firestoreErrors';
import { awaitFastWrite } from './libraryService';
import { recordMistakeEntries, type IncomingMistakeInput } from './mistakeService';
import { FIELD_LIMITS, generateSafeId, ID_PATTERN, sanitizeText } from './validation';
import type {
  FlashcardDifficulty,
  PracticeChapterBreakdown,
  PracticeMcqItem,
  PracticeSessionRecord,
} from '../types/library';

function parseMcqDoc(id: string, raw: Record<string, unknown>): PracticeMcqItem {
  let options: string[] = [];
  try {
    const parsed = JSON.parse(String(raw.optionsJson || '[]'));
    if (Array.isArray(parsed)) options = parsed.map((o) => String(o));
  } catch {
    options = [];
  }
  while (options.length < 4) {
    options.push(`Option ${String.fromCharCode(65 + options.length)}`);
  }
  return {
    id,
    subject: String(raw.subject || 'Biology'),
    chapter: String(raw.chapter || 'General'),
    difficulty:
      raw.difficulty === 'Easy' || raw.difficulty === 'Difficult'
        ? raw.difficulty
        : 'Medium',
    question: String(raw.question || ''),
    options: options.slice(0, 4),
    correctIndex: typeof raw.correctIndex === 'number' ? raw.correctIndex : 0,
    explanation: String(raw.explanation || ''),
    imageUrl: typeof raw.imageUrl === 'string' && raw.imageUrl ? raw.imageUrl : undefined,
    published: Boolean(raw.published),
    createdBy: String(raw.createdBy || ''),
    createdAt: (raw.createdAt as Timestamp | null) ?? null,
    updatedAt: (raw.updatedAt as Timestamp | null) ?? null,
  };
}

export function subscribePublishedPracticeMcqs(
  onData: (mcqs: PracticeMcqItem[]) => void
): Unsubscribe {
  const path = 'practice_mcqs';
  return onSnapshot(
    query(collection(db, path), where('published', '==', true), limit(500)),
    (snap) => {
      const list = snap.docs
        .map((d) => parseMcqDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
      onData(list);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeAllPracticeMcqsForAdmin(
  onData: (mcqs: PracticeMcqItem[]) => void
): Unsubscribe {
  const path = 'practice_mcqs';
  return onSnapshot(
    query(collection(db, path), limit(500)),
    (snap) => {
      const list = snap.docs
        .map((d) => parseMcqDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
      onData(list);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeMyPracticeSessions(
  uid: string,
  onData: (sessions: PracticeSessionRecord[]) => void
): Unsubscribe {
  if (!ID_PATTERN.test(uid)) {
    onData([]);
    return () => undefined;
  }
  const path = `users/${uid}/practice_sessions`;
  return onSnapshot(
    query(collection(db, 'users', uid, 'practice_sessions'), limit(150)),
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          let chapterBreakdown: PracticeChapterBreakdown[] = [];
          try {
            const parsed = JSON.parse(String(data.chapterBreakdownJson || '[]'));
            if (Array.isArray(parsed)) chapterBreakdown = parsed;
          } catch {
            chapterBreakdown = [];
          }
          return {
            id: d.id,
            studentUid: String(data.studentUid || uid),
            studentName: String(data.studentName || 'Student'),
            subjectFilter: String(data.subjectFilter || 'All'),
            chapterFilter: String(data.chapterFilter || 'All'),
            difficultyFilter: String(data.difficultyFilter || 'All'),
            totalQuestions: Number(data.totalQuestions) || 0,
            correctCount: Number(data.correctCount) || 0,
            wrongCount: Number(data.wrongCount) || 0,
            accuracy: Number(data.accuracy) || 0,
            durationSeconds: Number(data.durationSeconds) || 0,
            chapterBreakdown,
            createdAt: (data.createdAt as Timestamp | null) ?? null,
          } as PracticeSessionRecord;
        })
        .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
      onData(list);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export async function upsertPracticeMcq(input: {
  id?: string;
  subject: string;
  chapter: string;
  difficulty: FlashcardDifficulty;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  imageUrl?: string;
  published: boolean;
  createdBy: string;
  existingCreatedAt?: Timestamp | null;
}): Promise<string> {
  if (!ID_PATTERN.test(input.createdBy)) {
    throw new Error('Sign in as an authorized administrator.');
  }
  const mcqId = input.id && ID_PATTERN.test(input.id) ? input.id : generateSafeId('pmcq');
  const safeOptions = (input.options || []).slice(0, 4).map((o) => sanitizeText(o, 320));
  while (safeOptions.length < 4) {
    safeOptions.push(`Option ${String.fromCharCode(65 + safeOptions.length)}`);
  }

  const payload: Record<string, unknown> = {
    id: mcqId,
    subject: sanitizeText(input.subject || 'Biology', 80),
    chapter: sanitizeText(input.chapter || 'General', FIELD_LIMITS.practiceMcq.chapterMax),
    difficulty: input.difficulty,
    question: sanitizeText(input.question, FIELD_LIMITS.practiceMcq.questionMax),
    optionsJson: JSON.stringify(safeOptions).slice(0, 2400),
    correctIndex: Math.max(0, Math.min(3, input.correctIndex)),
    explanation: sanitizeText(input.explanation || '', FIELD_LIMITS.practiceMcq.explanationMax),
    published: Boolean(input.published),
    createdBy: input.createdBy,
    createdAt: input.existingCreatedAt ?? serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.imageUrl && input.imageUrl.trim()) {
    payload.imageUrl = input.imageUrl.trim().slice(0, FIELD_LIMITS.practiceMcq.imageUrlMax);
  }

  await awaitFastWrite(
    setDoc(doc(db, 'practice_mcqs', mcqId), payload),
    OperationType.WRITE,
    `practice_mcqs/${mcqId}`
  );
  return mcqId;
}

export async function deletePracticeMcq(mcqId: string): Promise<void> {
  if (!ID_PATTERN.test(mcqId)) return;
  try {
    await deleteDoc(doc(db, 'practice_mcqs', mcqId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `practice_mcqs/${mcqId}`);
  }
}

export async function submitPracticeSession(input: {
  studentUid: string;
  studentName: string;
  subjectFilter: string;
  chapterFilter: string;
  difficultyFilter: string;
  questions: PracticeMcqItem[];
  answers: Record<string, number>;
  durationSeconds: number;
}): Promise<{
  sessionId: string;
  correctCount: number;
  wrongCount: number;
  accuracy: number;
  mistakesSaved: number;
}> {
  if (!ID_PATTERN.test(input.studentUid)) {
    throw new Error('Sign in to record practice performance.');
  }

  const totalQuestions = Math.max(1, input.questions.length);
  let correctCount = 0;
  let wrongCount = 0;

  const byChapter = new Map<
    string,
    { subject: string; chapter: string; total: number; correct: number; wrong: number }
  >();
  const mistakesToSave: IncomingMistakeInput[] = [];

  for (const q of input.questions) {
    const selected = input.answers[q.id];
    const hasAnswered = typeof selected === 'number' && selected >= 0;
    const isCorrect = hasAnswered && selected === q.correctIndex;
    if (isCorrect) correctCount += 1;
    else if (hasAnswered) wrongCount += 1;

    const key = `${q.subject}__${q.chapter}`;
    const existing = byChapter.get(key) || {
      subject: q.subject,
      chapter: q.chapter,
      total: 0,
      correct: 0,
      wrong: 0,
    };
    existing.total += 1;
    if (isCorrect) existing.correct += 1;
    else existing.wrong += 1;
    byChapter.set(key, existing);

    if (!isCorrect && hasAnswered) {
      mistakesToSave.push({
        sourceType: 'practice',
        sourceId: q.id,
        sourceTitle: `${q.subject} · ${q.chapter}`,
        subject: q.subject,
        chapter: q.chapter,
        difficulty: q.difficulty,
        question: q.question,
        options: q.options,
        selectedIndex: selected,
        correctIndex: q.correctIndex,
        explanation: q.explanation,
        imageUrl: q.imageUrl,
      });
    }
  }

  const chapterBreakdown: PracticeChapterBreakdown[] = Array.from(byChapter.values()).map((c) => ({
    ...c,
    accuracy: c.total > 0 ? Math.round((c.correct / c.total) * 100) : 0,
  }));

  const accuracy = Math.round((correctCount / totalQuestions) * 100);
  const sessionId = generateSafeId('psess');
  const path = `users/${input.studentUid}/practice_sessions/${sessionId}`;

  await awaitFastWrite(
    setDoc(doc(db, 'users', input.studentUid, 'practice_sessions', sessionId), {
      id: sessionId,
      studentUid: input.studentUid,
      studentName: sanitizeText(input.studentName || 'Student', 120),
      subjectFilter: sanitizeText(input.subjectFilter || 'All', 80),
      chapterFilter: sanitizeText(input.chapterFilter || 'All', 120),
      difficultyFilter: sanitizeText(input.difficultyFilter || 'All', 40),
      totalQuestions,
      correctCount,
      wrongCount,
      accuracy,
      durationSeconds: Math.max(0, Math.min(36000, Math.round(input.durationSeconds))),
      chapterBreakdownJson: JSON.stringify(chapterBreakdown).slice(0, 7900),
      createdAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path
  );

  const mistakesSaved = await recordMistakeEntries(input.studentUid, mistakesToSave);
  return { sessionId, correctCount, wrongCount, accuracy, mistakesSaved };
}
