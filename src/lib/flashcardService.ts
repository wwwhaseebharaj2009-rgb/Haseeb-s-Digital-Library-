import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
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
import type {
  FlashcardCollection,
  FlashcardDifficulty,
  FlashcardItem,
  FlashcardProgress,
  FlashcardStudyStatus,
} from '../types/library';

export function subscribePublishedFlashcards(
  onData: (cards: FlashcardItem[]) => void
): Unsubscribe {
  const path = 'flashcards';
  return onSnapshot(
    query(collection(db, path), where('published', '==', true), limit(500)),
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data() as Partial<FlashcardItem>;
          return {
            id: d.id,
            subject: data.subject || 'Biology',
            chapter: data.chapter || 'General',
            difficulty:
              data.difficulty === 'Easy' || data.difficulty === 'Difficult'
                ? data.difficulty
                : 'Medium',
            front: data.front || '',
            back: data.back || '',
            explanation: data.explanation || '',
            imageUrl: data.imageUrl || undefined,
            diagramCaption: data.diagramCaption || undefined,
            published: true,
            createdBy: data.createdBy || '',
            createdAt: data.createdAt ?? null,
            updatedAt: data.updatedAt ?? null,
          } as FlashcardItem;
        })
        .sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
      onData(list);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeAllFlashcardsForAdmin(
  onData: (cards: FlashcardItem[]) => void
): Unsubscribe {
  const path = 'flashcards';
  return onSnapshot(
    query(collection(db, path), limit(500)),
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data() as Partial<FlashcardItem>;
          return {
            id: d.id,
            subject: data.subject || 'Biology',
            chapter: data.chapter || 'General',
            difficulty:
              data.difficulty === 'Easy' || data.difficulty === 'Difficult'
                ? data.difficulty
                : 'Medium',
            front: data.front || '',
            back: data.back || '',
            explanation: data.explanation || '',
            imageUrl: data.imageUrl || undefined,
            diagramCaption: data.diagramCaption || undefined,
            published: Boolean(data.published),
            createdBy: data.createdBy || '',
            createdAt: data.createdAt ?? null,
            updatedAt: data.updatedAt ?? null,
          } as FlashcardItem;
        })
        .sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
      onData(list);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeMyFlashcardProgress(
  uid: string,
  onData: (progressMap: Record<string, FlashcardProgress>) => void
): Unsubscribe {
  if (!ID_PATTERN.test(uid)) {
    onData({});
    return () => undefined;
  }
  const path = `users/${uid}/flashcard_progress`;
  return onSnapshot(
    query(collection(db, 'users', uid, 'flashcard_progress'), limit(600)),
    (snap) => {
      const map: Record<string, FlashcardProgress> = {};
      for (const d of snap.docs) {
        const data = d.data() as Partial<FlashcardProgress>;
        map[d.id] = {
          cardId: d.id,
          status:
            data.status === 'mastered' || data.status === 'studied' ? data.status : 'pending',
          bookmarked: Boolean(data.bookmarked),
          repetitions: Number(data.repetitions) || 0,
          intervalDays: Number(data.intervalDays) || 0,
          easeFactor: Number(data.easeFactor) || 2.5,
          nextReviewAtMs: Number(data.nextReviewAtMs) || 0,
          lastReviewedAtMs: Number(data.lastReviewedAtMs) || 0,
          updatedAt: data.updatedAt ?? null,
        };
      }
      onData(map);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData({});
    }
  );
}

export function subscribeMyFlashcardCollections(
  uid: string,
  onData: (collections: FlashcardCollection[]) => void
): Unsubscribe {
  if (!ID_PATTERN.test(uid)) {
    onData([]);
    return () => undefined;
  }
  const path = `users/${uid}/flashcard_collections`;
  return onSnapshot(
    query(collection(db, 'users', uid, 'flashcard_collections'), limit(100)),
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data() as Partial<FlashcardCollection>;
          return {
            id: d.id,
            name: data.name || 'My Collection',
            description: data.description || '',
            cardIds: Array.isArray(data.cardIds) ? data.cardIds : [],
            createdAt: data.createdAt ?? null,
            updatedAt: data.updatedAt ?? null,
          } as FlashcardCollection;
        })
        .sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
      onData(list);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export async function upsertFlashcard(input: {
  id?: string;
  subject: string;
  chapter: string;
  difficulty: FlashcardDifficulty;
  front: string;
  back: string;
  explanation: string;
  imageUrl?: string;
  diagramCaption?: string;
  published: boolean;
  createdBy: string;
  existingCreatedAt?: Timestamp | null;
}): Promise<string> {
  if (!ID_PATTERN.test(input.createdBy)) {
    throw new Error('Sign in as an authorized administrator.');
  }
  const cardId = input.id && ID_PATTERN.test(input.id) ? input.id : generateSafeId('fc');
  const payload: Record<string, unknown> = {
    id: cardId,
    subject: sanitizeText(input.subject || 'Biology', 80),
    chapter: sanitizeText(input.chapter || 'General', FIELD_LIMITS.flashcard.chapterMax),
    difficulty: input.difficulty,
    front: sanitizeText(input.front, FIELD_LIMITS.flashcard.frontMax),
    back: sanitizeText(input.back, FIELD_LIMITS.flashcard.backMax),
    explanation: sanitizeText(input.explanation || '', FIELD_LIMITS.flashcard.explanationMax),
    published: Boolean(input.published),
    createdBy: input.createdBy,
    createdAt: input.existingCreatedAt ?? serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.imageUrl && input.imageUrl.trim()) {
    payload.imageUrl = input.imageUrl.trim().slice(0, FIELD_LIMITS.flashcard.imageUrlMax);
  }
  if (input.diagramCaption && input.diagramCaption.trim()) {
    payload.diagramCaption = sanitizeText(input.diagramCaption, FIELD_LIMITS.flashcard.captionMax);
  }

  await awaitFastWrite(
    setDoc(doc(db, 'flashcards', cardId), payload),
    OperationType.WRITE,
    `flashcards/${cardId}`
  );
  return cardId;
}

export async function deleteFlashcard(cardId: string): Promise<void> {
  if (!ID_PATTERN.test(cardId)) return;
  try {
    await deleteDoc(doc(db, 'flashcards', cardId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `flashcards/${cardId}`);
  }
}

export type SpacedRepetitionRating = 'again' | 'hard' | 'good' | 'easy';

export function computeNextSm2State(
  existing: FlashcardProgress | undefined,
  rating: SpacedRepetitionRating,
  nowMs: number = Date.now()
): {
  status: FlashcardStudyStatus;
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
  nextReviewAtMs: number;
  lastReviewedAtMs: number;
} {
  const qualityMap: Record<SpacedRepetitionRating, number> = {
    again: 1,
    hard: 3,
    good: 4,
    easy: 5,
  };
  const q = qualityMap[rating];
  let repetitions = existing?.repetitions ?? 0;
  let intervalDays = existing?.intervalDays ?? 0;
  let easeFactor = existing?.easeFactor ?? 2.5;

  if (q < 3) {
    repetitions = 0;
    intervalDays = 0;
  } else {
    repetitions += 1;
    if (repetitions === 1) intervalDays = 1;
    else if (repetitions === 2) intervalDays = 4;
    else intervalDays = Math.min(365, Math.round(Math.max(1, intervalDays) * easeFactor));
  }

  easeFactor = Math.max(
    1.3,
    Math.min(3.5, Number((easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))).toFixed(2)))
  );

  let status: FlashcardStudyStatus = 'studied';
  if (rating === 'again') {
    status = 'studied';
  } else if (repetitions >= 3 || (rating === 'easy' && repetitions >= 2)) {
    status = 'mastered';
  }

  const dueOffsetMs =
    rating === 'again'
      ? 10 * 60 * 1000 // review again in 10 minutes
      : rating === 'hard'
        ? Math.max(12 * 3600 * 1000, Math.round(intervalDays * 0.6) * 86400000)
        : intervalDays * 86400000;

  return {
    status,
    repetitions,
    intervalDays: rating === 'again' ? 0 : Math.max(1, intervalDays),
    easeFactor,
    nextReviewAtMs: nowMs + dueOffsetMs,
    lastReviewedAtMs: nowMs,
  };
}

export async function recordFlashcardReview(
  uid: string,
  cardId: string,
  existing: FlashcardProgress | undefined,
  rating: SpacedRepetitionRating
): Promise<void> {
  if (!ID_PATTERN.test(uid) || !ID_PATTERN.test(cardId)) return;
  const next = computeNextSm2State(existing, rating);
  const path = `users/${uid}/flashcard_progress/${cardId}`;
  await awaitFastWrite(
    setDoc(doc(db, 'users', uid, 'flashcard_progress', cardId), {
      cardId,
      status: next.status,
      bookmarked: existing?.bookmarked ?? false,
      repetitions: next.repetitions,
      intervalDays: next.intervalDays,
      easeFactor: next.easeFactor,
      nextReviewAtMs: next.nextReviewAtMs,
      lastReviewedAtMs: next.lastReviewedAtMs,
      updatedAt: serverTimestamp(),
    }),
    OperationType.WRITE,
    path
  );
}

export async function setFlashcardStatusExplicit(
  uid: string,
  cardId: string,
  existing: FlashcardProgress | undefined,
  status: FlashcardStudyStatus
): Promise<void> {
  if (!ID_PATTERN.test(uid) || !ID_PATTERN.test(cardId)) return;
  const nowMs = Date.now();
  const path = `users/${uid}/flashcard_progress/${cardId}`;
  await awaitFastWrite(
    setDoc(doc(db, 'users', uid, 'flashcard_progress', cardId), {
      cardId,
      status,
      bookmarked: existing?.bookmarked ?? false,
      repetitions: status === 'mastered' ? Math.max(3, existing?.repetitions ?? 3) : existing?.repetitions ?? 1,
      intervalDays: status === 'mastered' ? Math.max(7, existing?.intervalDays ?? 7) : existing?.intervalDays ?? 1,
      easeFactor: existing?.easeFactor ?? 2.5,
      nextReviewAtMs:
        status === 'mastered'
          ? nowMs + 7 * 86400000
          : status === 'pending'
            ? nowMs
            : existing?.nextReviewAtMs || nowMs + 86400000,
      lastReviewedAtMs: nowMs,
      updatedAt: serverTimestamp(),
    }),
    OperationType.WRITE,
    path
  );
}

export async function toggleFlashcardBookmark(
  uid: string,
  cardId: string,
  existing: FlashcardProgress | undefined
): Promise<void> {
  if (!ID_PATTERN.test(uid) || !ID_PATTERN.test(cardId)) return;
  const path = `users/${uid}/flashcard_progress/${cardId}`;
  await awaitFastWrite(
    setDoc(doc(db, 'users', uid, 'flashcard_progress', cardId), {
      cardId,
      status: existing?.status ?? 'pending',
      bookmarked: !(existing?.bookmarked ?? false),
      repetitions: existing?.repetitions ?? 0,
      intervalDays: existing?.intervalDays ?? 0,
      easeFactor: existing?.easeFactor ?? 2.5,
      nextReviewAtMs: existing?.nextReviewAtMs ?? 0,
      lastReviewedAtMs: existing?.lastReviewedAtMs ?? 0,
      updatedAt: serverTimestamp(),
    }),
    OperationType.WRITE,
    path
  );
}

export async function createFlashcardCollection(
  uid: string,
  name: string,
  description: string,
  initialCardIds: string[] = []
): Promise<string> {
  if (!ID_PATTERN.test(uid)) throw new Error('Sign in required.');
  const colId = generateSafeId('fcol');
  const path = `users/${uid}/flashcard_collections/${colId}`;
  await awaitFastWrite(
    setDoc(doc(db, 'users', uid, 'flashcard_collections', colId), {
      id: colId,
      name: sanitizeText(name, 100),
      description: sanitizeText(description || '', 300),
      cardIds: Array.from(new Set(initialCardIds.filter((id) => ID_PATTERN.test(id)))).slice(0, 250),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path
  );
  return colId;
}

export async function toggleCardInCollection(
  uid: string,
  collectionItem: FlashcardCollection,
  cardId: string
): Promise<void> {
  if (!ID_PATTERN.test(uid) || !ID_PATTERN.test(collectionItem.id) || !ID_PATTERN.test(cardId)) return;
  const exists = collectionItem.cardIds.includes(cardId);
  const nextIds = exists
    ? collectionItem.cardIds.filter((id) => id !== cardId)
    : Array.from(new Set([...collectionItem.cardIds, cardId])).slice(0, 250);
  const path = `users/${uid}/flashcard_collections/${collectionItem.id}`;
  await awaitFastWrite(
    updateDoc(doc(db, 'users', uid, 'flashcard_collections', collectionItem.id), {
      cardIds: nextIds,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path
  );
}

export async function deleteFlashcardCollection(uid: string, colId: string): Promise<void> {
  if (!ID_PATTERN.test(uid) || !ID_PATTERN.test(colId)) return;
  try {
    await deleteDoc(doc(db, 'users', uid, 'flashcard_collections', colId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/flashcard_collections/${colId}`);
  }
}

export async function generateFlashcardsWithAi(input: {
  subject: string;
  chapter: string;
  topicOrNotes: string;
  difficulty: FlashcardDifficulty;
  count: number;
}): Promise<
  Array<{
    front: string;
    back: string;
    explanation: string;
    difficulty: FlashcardDifficulty;
    chapter: string;
  }>
> {
  const response = await fetch('/api/ai/flashcards-generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = (await response.json()) as {
    flashcards?: Array<{
      front: string;
      back: string;
      explanation: string;
      difficulty: FlashcardDifficulty;
      chapter: string;
    }>;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || 'Could not generate flashcards.');
  }
  return Array.isArray(data.flashcards) ? data.flashcards : [];
}
