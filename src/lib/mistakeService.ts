import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, logFirestoreListenerError, OperationType } from './firestoreErrors';
import { awaitFastWrite } from './libraryService';
import { FIELD_LIMITS, ID_PATTERN, sanitizeText } from './validation';
import type {
  FlashcardDifficulty,
  MistakeNotebookEntry,
  MistakeSourceType,
} from '../types/library';

export function computeQuestionHash(question: string, subject: string): string {
  const normalized = `${subject.trim().toLowerCase()}::${question
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .slice(0, 260)}`;
  let hash1 = 5381;
  let hash2 = 52711;
  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized.charCodeAt(i);
    hash1 = (hash1 * 33) ^ ch;
    hash2 = (hash2 * 33) ^ ch;
  }
  const hex = `${(hash1 >>> 0).toString(36)}_${(hash2 >>> 0).toString(36)}`;
  return `q_${hex}`.slice(0, 64);
}

export function subscribeMyMistakes(
  uid: string,
  onData: (entries: MistakeNotebookEntry[]) => void
): Unsubscribe {
  if (!ID_PATTERN.test(uid)) {
    onData([]);
    return () => undefined;
  }
  const path = `users/${uid}/mistake_notebook`;
  return onSnapshot(
    query(collection(db, 'users', uid, 'mistake_notebook'), limit(400)),
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          let options: string[] = [];
          try {
            const parsed = JSON.parse(String(data.optionsJson || '[]'));
            if (Array.isArray(parsed)) options = parsed.map((o) => String(o));
          } catch {
            options = [];
          }
          return {
            id: d.id,
            questionHash: String(data.questionHash || d.id),
            sourceType: data.sourceType === 'exam' ? 'exam' : 'practice',
            sourceId: String(data.sourceId || ''),
            sourceTitle: String(data.sourceTitle || 'Quiz'),
            subject: String(data.subject || 'Biology'),
            chapter: String(data.chapter || 'General'),
            difficulty:
              data.difficulty === 'Easy' || data.difficulty === 'Difficult'
                ? data.difficulty
                : 'Medium',
            question: String(data.question || ''),
            options,
            selectedIndex: typeof data.selectedIndex === 'number' ? data.selectedIndex : -1,
            correctIndex: typeof data.correctIndex === 'number' ? data.correctIndex : 0,
            explanation: String(data.explanation || ''),
            imageUrl: typeof data.imageUrl === 'string' && data.imageUrl ? data.imageUrl : undefined,
            wrongCount: Number(data.wrongCount) || 1,
            retryCount: Number(data.retryCount) || 0,
            retryCorrectCount: Number(data.retryCorrectCount) || 0,
            bookmarked: Boolean(data.bookmarked),
            revised: Boolean(data.revised),
            lastWrongAtMs: Number(data.lastWrongAtMs) || 0,
            lastRetriedAtMs:
              typeof data.lastRetriedAtMs === 'number' ? data.lastRetriedAtMs : undefined,
            createdAt: (data.createdAt as MistakeNotebookEntry['createdAt']) ?? null,
            updatedAt: (data.updatedAt as MistakeNotebookEntry['updatedAt']) ?? null,
          } as MistakeNotebookEntry;
        })
        .sort((a, b) => b.lastWrongAtMs - a.lastWrongAtMs);
      onData(list);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export interface IncomingMistakeInput {
  sourceType: MistakeSourceType;
  sourceId: string;
  sourceTitle: string;
  subject: string;
  chapter?: string;
  difficulty?: FlashcardDifficulty;
  question: string;
  options: string[];
  selectedIndex: number;
  correctIndex: number;
  explanation?: string;
  imageUrl?: string;
}

export async function recordMistakeEntries(
  uid: string,
  items: IncomingMistakeInput[]
): Promise<number> {
  if (!ID_PATTERN.test(uid) || items.length === 0) return 0;

  // Deduplicate within the incoming batch first
  const batchByHash = new Map<string, IncomingMistakeInput>();
  for (const item of items) {
    if (!item.question || !item.question.trim()) continue;
    const h = computeQuestionHash(item.question, item.subject || 'Biology');
    batchByHash.set(h, item);
  }

  let savedCount = 0;
  const nowMs = Date.now();

  for (const [questionHash, item] of batchByHash.entries()) {
    const entryId = questionHash;
    const ref = doc(db, 'users', uid, 'mistake_notebook', entryId);
    try {
      const snap = await getDoc(ref);
      const safeOptions = (item.options || []).slice(0, 4).map((o) => sanitizeText(o, 320));
      while (safeOptions.length < 4) {
        safeOptions.push(`Option ${String.fromCharCode(65 + safeOptions.length)}`);
      }
      const optionsJson = JSON.stringify(safeOptions).slice(0, 2400);

      if (snap.exists()) {
        const existing = snap.data() as Record<string, unknown>;
        const nextWrongCount = Math.min(999, (Number(existing.wrongCount) || 1) + 1);
        await updateDoc(ref, {
          sourceType: item.sourceType,
          sourceId: sanitizeText(item.sourceId || 'quiz', 120),
          sourceTitle: sanitizeText(item.sourceTitle || 'MDCAT Quiz', 200),
          subject: sanitizeText(item.subject || 'Biology', 80),
          chapter: sanitizeText(item.chapter || String(existing.chapter || 'General'), 120),
          difficulty: item.difficulty || (existing.difficulty as FlashcardDifficulty) || 'Medium',
          selectedIndex: Math.max(-1, Math.min(3, item.selectedIndex)),
          wrongCount: nextWrongCount,
          revised: false, // Recurring mistake needs re-revision
          lastWrongAtMs: nowMs,
          updatedAt: serverTimestamp(),
        });
      } else {
        const payload: Record<string, unknown> = {
          id: entryId,
          questionHash,
          sourceType: item.sourceType,
          sourceId: sanitizeText(item.sourceId || 'quiz', 120),
          sourceTitle: sanitizeText(item.sourceTitle || 'MDCAT Quiz', 200),
          subject: sanitizeText(item.subject || 'Biology', 80),
          chapter: sanitizeText(item.chapter || `${item.subject || 'Biology'} General`, 120),
          difficulty: item.difficulty || 'Medium',
          question: sanitizeText(item.question, FIELD_LIMITS.practiceMcq.questionMax),
          optionsJson,
          selectedIndex: Math.max(-1, Math.min(3, item.selectedIndex)),
          correctIndex: Math.max(0, Math.min(3, item.correctIndex)),
          explanation: sanitizeText(
            item.explanation || 'Review textbook concepts for this question.',
            FIELD_LIMITS.practiceMcq.explanationMax
          ),
          wrongCount: 1,
          retryCount: 0,
          retryCorrectCount: 0,
          bookmarked: false,
          revised: false,
          lastWrongAtMs: nowMs,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (item.imageUrl && item.imageUrl.trim()) {
          payload.imageUrl = item.imageUrl.trim().slice(0, FIELD_LIMITS.practiceMcq.imageUrlMax);
        }
        await setDoc(ref, payload);
      }
      savedCount += 1;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/mistake_notebook/${entryId}`);
    }
  }

  return savedCount;
}

export async function recordMistakeRetryOutcome(
  uid: string,
  entry: MistakeNotebookEntry,
  isCorrect: boolean
): Promise<void> {
  if (!ID_PATTERN.test(uid) || !ID_PATTERN.test(entry.id)) return;
  const path = `users/${uid}/mistake_notebook/${entry.id}`;
  await awaitFastWrite(
    updateDoc(doc(db, 'users', uid, 'mistake_notebook', entry.id), {
      retryCount: Math.min(999, entry.retryCount + 1),
      retryCorrectCount: Math.min(999, entry.retryCorrectCount + (isCorrect ? 1 : 0)),
      revised: isCorrect ? true : entry.revised,
      lastRetriedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
}

export async function toggleMistakeBookmark(
  uid: string,
  entry: MistakeNotebookEntry
): Promise<void> {
  if (!ID_PATTERN.test(uid) || !ID_PATTERN.test(entry.id)) return;
  const path = `users/${uid}/mistake_notebook/${entry.id}`;
  await awaitFastWrite(
    updateDoc(doc(db, 'users', uid, 'mistake_notebook', entry.id), {
      bookmarked: !entry.bookmarked,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
}

export async function toggleMistakeRevised(
  uid: string,
  entry: MistakeNotebookEntry
): Promise<void> {
  if (!ID_PATTERN.test(uid) || !ID_PATTERN.test(entry.id)) return;
  const path = `users/${uid}/mistake_notebook/${entry.id}`;
  await awaitFastWrite(
    updateDoc(doc(db, 'users', uid, 'mistake_notebook', entry.id), {
      revised: !entry.revised,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
}

export async function deleteMistakeEntry(uid: string, entryId: string): Promise<void> {
  if (!ID_PATTERN.test(uid) || !ID_PATTERN.test(entryId)) return;
  try {
    await deleteDoc(doc(db, 'users', uid, 'mistake_notebook', entryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/mistake_notebook/${entryId}`);
  }
}
