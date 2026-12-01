import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
  type UploadTaskSnapshot,
} from 'firebase/storage';
import { db, storage } from './firebase';
import { compressCoverImageToDataUrl } from './coverUtils';
import { handleFirestoreError, logFirestoreListenerError, OperationType } from './firestoreErrors';
import {
  computeBadgeForCount,
  computeShareBadgeForCount,
  DEFAULT_CATEGORIES,
  FIELD_LIMITS,
  generateSafeId,
  getLocalDateKey,
  getYesterdayDateKey,
  ID_PATTERN,
  inferMimeTypeFromFile,
  sanitizeText,
} from './validation';
import type {
  ActivityAction,
  ActivityLog,
  AnnouncementItem,
  AnnouncementPriority,
  BookResource,
  CategoryItem,
  ContributionItem,
  ContributorBadge,
  ReadingProgress,
  ReadingStatus,
  ReferralItem,
  ResourceType,
  ShareChannel,
  ShareStat,
  ShareTargetType,
  StudySummary,
  UploadSource,
  UserProfile,
} from '../types/library';

export function subscribeBooks(
  isAdmin: boolean,
  onData: (books: BookResource[]) => void
): Unsubscribe {
  const path = 'books';
  const q = isAdmin
    ? query(collection(db, path), orderBy('uploadedAt', 'desc'), limit(250))
    : query(collection(db, path), where('published', '==', true), limit(250));

  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      const items = snapshot.docs
        .map((d) => ({
          ...(d.data() as Omit<BookResource, 'id'>),
          id: d.id,
        }))
        .sort((a, b) => (b.uploadedAt?.toMillis() ?? now) - (a.uploadedAt?.toMillis() ?? now));
      onData(items);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeCategories(
  onData: (categories: CategoryItem[]) => void
): Unsubscribe {
  const path = 'categories';
  const q = query(collection(db, path), orderBy('name', 'asc'));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<CategoryItem, 'id'>),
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

export function subscribeAnnouncements(
  isAdmin: boolean,
  onData: (announcements: AnnouncementItem[]) => void
): Unsubscribe {
  const path = 'announcements';
  const q = isAdmin
    ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(50))
    : query(collection(db, path), where('published', '==', true), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      const items = snapshot.docs
        .map((d) => ({
          ...(d.data() as Omit<AnnouncementItem, 'id'>),
          id: d.id,
        }))
        .sort((a, b) => (b.createdAt?.toMillis() ?? now) - (a.createdAt?.toMillis() ?? now));
      onData(items);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeMyContributions(
  userId: string,
  onData: (items: ContributionItem[]) => void
): Unsubscribe {
  const path = 'contributions';
  const q = query(collection(db, path), where('submittedBy', '==', userId), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      const items = snapshot.docs
        .map((d) => ({
          ...(d.data() as Omit<ContributionItem, 'id'>),
          id: d.id,
        }))
        .sort((a, b) => (b.createdAt?.toMillis() ?? now) - (a.createdAt?.toMillis() ?? now));
      onData(items);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeAllContributionsForAdmin(
  onData: (items: ContributionItem[]) => void
): Unsubscribe {
  const path = 'contributions';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(150));

  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      const items = snapshot.docs
        .map((d) => ({
          ...(d.data() as Omit<ContributionItem, 'id'>),
          id: d.id,
        }))
        .sort((a, b) => (b.createdAt?.toMillis() ?? now) - (a.createdAt?.toMillis() ?? now));
      onData(items);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeContributors(
  onData: (items: ContributorBadge[]) => void
): Unsubscribe {
  const path = 'contributors';
  const q = query(collection(db, path), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => ({
          ...(d.data() as ContributorBadge),
          uid: d.id,
        }))
        .sort((a, b) => b.approvedCount - a.approvedCount);
      onData(items);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeShareStats(
  onData: (items: ShareStat[]) => void
): Unsubscribe {
  const path = 'share_stats';
  const q = query(collection(db, path), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => ({
          ...(d.data() as ShareStat),
          uid: d.id,
        }))
        .sort((a, b) => b.shareCount - a.shareCount);
      onData(items);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeMyReferrals(
  userId: string,
  onData: (items: ReferralItem[]) => void
): Unsubscribe {
  const path = 'referrals';
  const q = query(collection(db, path), where('referrerUid', '==', userId));

  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      const items = snapshot.docs
        .map((d) => ({
          ...(d.data() as Omit<ReferralItem, 'id'>),
          id: d.id,
        }))
        .sort((a, b) => (b.createdAt?.toMillis() ?? now) - (a.createdAt?.toMillis() ?? now));
      onData(items);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeMyReadingProgress(
  userId: string,
  onData: (items: ReadingProgress[]) => void
): Unsubscribe {
  const path = `users/${userId}/reading_progress`;
  const q = query(collection(db, path));

  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      const items = snapshot.docs
        .map((d) => ({
          ...(d.data() as ReadingProgress),
          bookId: d.id,
        }))
        .sort((a, b) => (b.lastReadAt?.toMillis() ?? now) - (a.lastReadAt?.toMillis() ?? now));
      onData(items);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeMyStudySummary(
  userId: string,
  onData: (summary: StudySummary | null) => void
): Unsubscribe {
  const path = `users/${userId}/study_stats/summary`;

  return onSnapshot(
    doc(db, 'users', userId, 'study_stats', 'summary'),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      onData(snapshot.data() as StudySummary);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.GET, path);
      onData(null);
    }
  );
}

export function subscribeUsersForAdmin(
  onData: (users: UserProfile[]) => void
): Unsubscribe {
  const path = 'users';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as UserProfile),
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

export function subscribeActivityForAdmin(
  onData: (logs: ActivityLog[]) => void
): Unsubscribe {
  const path = 'activity';
  const q = query(collection(db, path), orderBy('timestamp', 'desc'), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<ActivityLog, 'id'>),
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

function mapStorageError(error: unknown): Error {
  const code = (error as { code?: string })?.code || '';
  if (code === 'storage/unauthorized') {
    return new Error(
      'Unable to upload to Firebase Storage (permission denied). Deploy storage.rules in Firebase Console, or switch to the Google Drive / Cloud Link or Study Notes option.'
    );
  }
  if (code === 'storage/bucket-not-found' || code === 'storage/project-not-found') {
    return new Error(
      'Unable to reach Firebase Storage bucket. Ensure Storage is enabled in Firebase Console, or switch to the Google Drive / Cloud Link or Study Notes option.'
    );
  }
  if (code === 'storage/retry-limit-exceeded' || code === 'storage/canceled') {
    return new Error(
      'Unable to complete file upload due to network/timeout. Try again or use the Google Drive / Cloud Link option.'
    );
  }
  return new Error(
    error instanceof Error
      ? `Unable to upload file (${error.message}). You can use the Google Drive / Cloud Link or Study Notes option instead.`
      : 'Unable to upload file to Firebase Storage. Try the Google Drive / Cloud Link or Study Notes option.'
  );
}

export async function awaitFastWrite(
  writePromise: Promise<unknown>,
  operationType: OperationType,
  path: string,
  timeoutMs = 4500
): Promise<void> {
  let timerId: number | undefined;
  let settled = false;

  const timed = new Promise<'timeout'>((resolve) => {
    timerId = window.setTimeout(() => {
      if (!settled) resolve('timeout');
    }, timeoutMs);
  });

  const wrappedWrite = writePromise.then(
    () => {
      settled = true;
      if (timerId !== undefined) window.clearTimeout(timerId);
      return 'done' as const;
    },
    (err) => {
      settled = true;
      if (timerId !== undefined) window.clearTimeout(timerId);
      handleFirestoreError(err, operationType, path);
    }
  );

  const outcome = await Promise.race([wrappedWrite, timed]);
  if (outcome === 'timeout') {
    // Firestore local cache already committed and fired onSnapshot; log late server rejections cleanly
    void writePromise.catch((lateErr) => {
      console.error(`Delayed Firestore ${operationType} failure on ${path}:`, lateErr);
    });
  }
}

export interface UploadProgressInfo {
  percent: number;
  bytesTransferred: number;
  totalBytes: number;
  speedBps: number;
}

export async function uploadStorageFile(
  file: File,
  folder: string,
  onProgress?: (percent: number) => void,
  onCancelReady?: (cancelFn: () => void) => void,
  onProgressDetail?: (info: UploadProgressInfo) => void,
  options?: { handshakeTimeoutMs?: number }
): Promise<{ url: string; storagePath: string }> {
  const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const storagePath = `${folder}/${Date.now()}_${generateSafeId('f')}_${cleanName}`;
  const storageRef = ref(storage, storagePath);
  const resolvedContentType = inferMimeTypeFromFile(file, folder);
  const handshakeMs = options?.handshakeTimeoutMs ?? 30000;

  return new Promise((resolve, reject) => {
    const uploadTask = uploadBytesResumable(storageRef, file, {
      contentType: resolvedContentType,
    });

    let settled = false;
    let lastBytes = 0;
    let lastProgressAt = Date.now();
    let sampleBytes = 0;
    let sampleTime = Date.now();
    let smoothedBps = 0;
    let userCanceled = false;

    if (onCancelReady) {
      onCancelReady(() => {
        userCanceled = true;
        uploadTask.cancel();
      });
    }

    // Watchdog prevents infinite hangs on slow or blocked mobile connections
    const watchdog = window.setInterval(() => {
      if (settled) return;
      const idleMs = Date.now() - lastProgressAt;
      if ((lastBytes === 0 && idleMs >= handshakeMs) || (lastBytes > 0 && idleMs >= 25000)) {
        settled = true;
        window.clearInterval(watchdog);
        uploadTask.cancel();
        void safeDeleteStorageObject(storagePath);
        reject(
          new Error(
            'Upload timed out on network. Check your internet connection and tap Retry, or use Google Drive / Cloud Link for instant publishing.'
          )
        );
      }
    }, 1000);

    uploadTask.on(
      'state_changed',
      (snapshot: UploadTaskSnapshot) => {
        const now = Date.now();
        if (snapshot.bytesTransferred > lastBytes) {
          lastBytes = snapshot.bytesTransferred;
          lastProgressAt = now;
        }

        const dtMs = now - sampleTime;
        if (dtMs >= 450 && snapshot.bytesTransferred > sampleBytes) {
          const instantBps = ((snapshot.bytesTransferred - sampleBytes) * 1000) / dtMs;
          smoothedBps = smoothedBps > 0 ? smoothedBps * 0.65 + instantBps * 0.35 : instantBps;
          sampleBytes = snapshot.bytesTransferred;
          sampleTime = now;
        }

        const totalBytes = snapshot.totalBytes || file.size;
        const pct = totalBytes > 0 ? Math.min(100, Math.round((snapshot.bytesTransferred / totalBytes) * 100)) : 0;

        if (onProgress) {
          onProgress(pct);
        }
        if (onProgressDetail) {
          onProgressDetail({
            percent: pct,
            bytesTransferred: snapshot.bytesTransferred,
            totalBytes,
            speedBps: Math.round(smoothedBps),
          });
        }
      },
      (error) => {
        if (settled) return;
        settled = true;
        window.clearInterval(watchdog);
        void safeDeleteStorageObject(storagePath);
        if (userCanceled) {
          reject(new Error('Upload was canceled.'));
        } else {
          reject(mapStorageError(error));
        }
      },
      async () => {
        if (settled) return;
        settled = true;
        window.clearInterval(watchdog);
        try {
          const url = await getDownloadURL(uploadTask.snapshot.ref);
          resolve({ url, storagePath });
        } catch (err) {
          void safeDeleteStorageObject(storagePath);
          reject(mapStorageError(err));
        }
      }
    );
  });
}

export async function safeDeleteStorageObject(storagePath?: string): Promise<void> {
  if (
    !storagePath ||
    !storagePath.trim() ||
    storagePath === 'external_link' ||
    storagePath === 'inline_notes'
  ) {
    return;
  }
  try {
    await deleteObject(ref(storage, storagePath));
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code && code !== 'storage/object-not-found') {
      console.warn('Could not delete storage object:', storagePath, error);
    }
  }
}

export interface CreateBookInput {
  bookId?: string;
  title: string;
  subject: string;
  category: string;
  resourceType: ResourceType;
  description: string;
  keywords: string;
  uploadSource: UploadSource;
  pdfFile?: File | null;
  externalUrl?: string;
  textContent?: string;
  coverFile?: File | null;
  coverImageUrl?: string;
  featured: boolean;
  published: boolean;
  uploadedBy: string;
  onProgress?: (percent: number) => void;
  onProgressDetail?: (info: UploadProgressInfo) => void;
  onCancelReady?: (cancelFn: () => void) => void;
}

export async function createBookResource(input: CreateBookInput): Promise<string> {
  if (!input.uploadedBy || !ID_PATTERN.test(input.uploadedBy)) {
    throw new Error('Authentication required before creating library resources.');
  }
  const bookId =
    input.bookId && ID_PATTERN.test(input.bookId)
      ? input.bookId.slice(0, FIELD_LIMITS.id.max)
      : generateSafeId('book');

  let coverUrl = sanitizeText(input.coverImageUrl || '', FIELD_LIMITS.book.coverUrlMax);
  const coverPath = '';
  let pdfUrl = '';
  let storagePath = '';
  let fileSizeBytes = 0;
  let textContent = '';

  if (input.coverFile) {
    coverUrl = sanitizeText(
      await compressCoverImageToDataUrl(input.coverFile),
      FIELD_LIMITS.book.coverUrlMax
    );
  }

  if (input.uploadSource === 'file') {
    if (!input.pdfFile) throw new Error('Please select a PDF file.');
    const pdfResult = await uploadStorageFile(
      input.pdfFile,
      'books/pdfs',
      (pct) => {
        if (input.onProgress) {
          input.onProgress(pct);
        }
      },
      input.onCancelReady,
      input.onProgressDetail
    );
    pdfUrl = pdfResult.url;
    storagePath = pdfResult.storagePath;
    fileSizeBytes = Math.round(input.pdfFile.size);
  } else if (input.uploadSource === 'link') {
    pdfUrl = sanitizeText(input.externalUrl || '', FIELD_LIMITS.book.urlMax);
    storagePath = 'external_link';
    fileSizeBytes = 0;
  } else {
    textContent = sanitizeText(input.textContent || '', FIELD_LIMITS.book.textContentMax);
    pdfUrl = '';
    storagePath = 'inline_notes';
    fileSizeBytes = new Blob([textContent]).size;
  }

  const docPath = `books/${bookId}`;
  try {
    await awaitFastWrite(
      setDoc(doc(db, 'books', bookId), {
        id: bookId,
        title: sanitizeText(input.title, FIELD_LIMITS.book.titleMax),
        subject: sanitizeText(input.subject, FIELD_LIMITS.book.subjectMax),
        category: sanitizeText(input.category, FIELD_LIMITS.book.categoryMax),
        resourceType: input.resourceType,
        description: sanitizeText(input.description, FIELD_LIMITS.book.descriptionMax),
        keywords: sanitizeText(input.keywords, FIELD_LIMITS.book.keywordsMax),
        uploadSource: input.uploadSource,
        textContent,
        coverImageUrl: coverUrl,
        coverStoragePath: coverPath,
        pdfUrl,
        storagePath,
        fileSizeBytes,
        featured: Boolean(input.featured),
        published: Boolean(input.published),
        uploadedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        uploadedBy: input.uploadedBy,
      }),
      OperationType.CREATE,
      docPath
    );
    return bookId;
  } catch (error) {
    if (input.uploadSource === 'file') {
      await safeDeleteStorageObject(storagePath);
    }
    throw error;
  }
}

export interface UpdateBookInput {
  book: BookResource;
  title: string;
  subject: string;
  category: string;
  resourceType: ResourceType;
  description: string;
  keywords: string;
  uploadSource: UploadSource;
  externalUrl?: string;
  textContent?: string;
  featured: boolean;
  published: boolean;
  newPdfFile?: File | null;
  newCoverFile?: File | null;
  coverImageUrl?: string;
  removeCover?: boolean;
  onProgress?: (percent: number) => void;
}

export async function updateBookResource(input: UpdateBookInput): Promise<void> {
  const { book } = input;
  let pdfUrl = book.pdfUrl;
  let storagePath = book.storagePath;
  let fileSizeBytes = book.fileSizeBytes ?? 0;
  let textContent = book.textContent ?? '';
  let coverImageUrl = book.coverImageUrl ?? '';
  let coverStoragePath = book.coverStoragePath ?? '';

  const oldPdfPath = book.storagePath;
  const oldCoverPath = book.coverStoragePath;

  if (input.uploadSource === 'file') {
    if (input.newPdfFile) {
      const res = await uploadStorageFile(input.newPdfFile, 'books/pdfs', (pct) => {
        if (input.onProgress) {
          input.onProgress(pct);
        }
      });
      pdfUrl = res.url;
      storagePath = res.storagePath;
      fileSizeBytes = Math.round(input.newPdfFile.size);
    }
  } else if (input.uploadSource === 'link') {
    pdfUrl = sanitizeText(input.externalUrl || book.pdfUrl, FIELD_LIMITS.book.urlMax);
    storagePath = 'external_link';
    textContent = '';
  } else {
    textContent = sanitizeText(input.textContent || '', FIELD_LIMITS.book.textContentMax);
    pdfUrl = '';
    storagePath = 'inline_notes';
    fileSizeBytes = new Blob([textContent]).size;
  }

  let coverChanged = false;
  if (input.removeCover) {
    coverImageUrl = '';
    coverStoragePath = '';
    coverChanged = true;
  } else if (input.newCoverFile) {
    coverImageUrl = sanitizeText(
      await compressCoverImageToDataUrl(input.newCoverFile),
      FIELD_LIMITS.book.coverUrlMax
    );
    coverStoragePath = '';
    coverChanged = true;
  } else if (input.coverImageUrl !== undefined) {
    const cleanNext = sanitizeText(input.coverImageUrl, FIELD_LIMITS.book.coverUrlMax);
    if (cleanNext !== coverImageUrl) {
      coverImageUrl = cleanNext;
      coverStoragePath = '';
      coverChanged = true;
    }
  }

  const docPath = `books/${book.id}`;
  await awaitFastWrite(
    updateDoc(doc(db, 'books', book.id), {
      title: sanitizeText(input.title, FIELD_LIMITS.book.titleMax),
      subject: sanitizeText(input.subject, FIELD_LIMITS.book.subjectMax),
      category: sanitizeText(input.category, FIELD_LIMITS.book.categoryMax),
      resourceType: input.resourceType,
      description: sanitizeText(input.description, FIELD_LIMITS.book.descriptionMax),
      keywords: sanitizeText(input.keywords, FIELD_LIMITS.book.keywordsMax),
      uploadSource: input.uploadSource,
      textContent,
      coverImageUrl: sanitizeText(coverImageUrl, FIELD_LIMITS.book.coverUrlMax),
      coverStoragePath: sanitizeText(coverStoragePath, FIELD_LIMITS.book.storagePathMax),
      pdfUrl,
      storagePath,
      fileSizeBytes,
      featured: Boolean(input.featured),
      published: Boolean(input.published),
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    docPath
  );

  if (input.newPdfFile && oldPdfPath && oldPdfPath !== storagePath) {
    void safeDeleteStorageObject(oldPdfPath);
  }
  if (coverChanged && oldCoverPath) {
    void safeDeleteStorageObject(oldCoverPath);
  }
}

export async function updateBookCover(
  book: BookResource,
  options: { coverImageUrl?: string; coverFile?: File | null; removeCover?: boolean }
): Promise<string> {
  let nextCoverUrl = book.coverImageUrl ?? '';
  if (options.removeCover) {
    nextCoverUrl = '';
  } else if (options.coverFile) {
    nextCoverUrl = sanitizeText(
      await compressCoverImageToDataUrl(options.coverFile),
      FIELD_LIMITS.book.coverUrlMax
    );
  } else if (options.coverImageUrl !== undefined) {
    nextCoverUrl = sanitizeText(options.coverImageUrl, FIELD_LIMITS.book.coverUrlMax);
  }

  const oldCoverPath = book.coverStoragePath;
  await awaitFastWrite(
    updateDoc(doc(db, 'books', book.id), {
      coverImageUrl: nextCoverUrl,
      coverStoragePath: '',
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    `books/${book.id}`
  );

  if (oldCoverPath) {
    void safeDeleteStorageObject(oldCoverPath);
  }
  return nextCoverUrl;
}

export async function deleteBookResource(book: BookResource): Promise<void> {
  const docPath = `books/${book.id}`;
  try {
    await deleteDoc(doc(db, 'books', book.id));
    await Promise.all([
      safeDeleteStorageObject(book.storagePath),
      safeDeleteStorageObject(book.coverStoragePath),
    ]);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export interface SubmitContributionInput {
  title: string;
  subject: string;
  category: string;
  resourceType: ResourceType;
  description: string;
  keywords: string;
  uploadSource: UploadSource;
  pdfFile?: File | null;
  externalUrl?: string;
  textContent?: string;
  submittedBy: string;
  submittedByName: string;
  onProgress?: (percent: number) => void;
  onProgressDetail?: (info: UploadProgressInfo) => void;
  onCancelReady?: (cancelFn: () => void) => void;
}

export async function submitStudentContribution(
  input: SubmitContributionInput
): Promise<string> {
  const contributionId = generateSafeId('contrib');
  let pdfUrl = '';
  let storagePath = '';
  let fileSizeBytes = 0;
  let textContent = '';

  if (input.uploadSource === 'file') {
    if (!input.pdfFile) throw new Error('Please choose a PDF file to upload.');
    const res = await uploadStorageFile(
      input.pdfFile,
      `contributions/pdfs/${input.submittedBy}`,
      input.onProgress,
      input.onCancelReady,
      input.onProgressDetail
    );
    pdfUrl = res.url;
    storagePath = res.storagePath;
    fileSizeBytes = Math.round(input.pdfFile.size);
  } else if (input.uploadSource === 'link') {
    pdfUrl = sanitizeText(input.externalUrl || '', FIELD_LIMITS.book.urlMax);
    storagePath = 'external_link';
  } else {
    textContent = sanitizeText(input.textContent || '', FIELD_LIMITS.book.textContentMax);
    pdfUrl = '';
    storagePath = 'inline_notes';
    fileSizeBytes = new Blob([textContent]).size;
  }

  const docPath = `contributions/${contributionId}`;
  try {
    await awaitFastWrite(
      setDoc(doc(db, 'contributions', contributionId), {
        id: contributionId,
        title: sanitizeText(input.title, FIELD_LIMITS.book.titleMax),
        subject: sanitizeText(input.subject, FIELD_LIMITS.book.subjectMax),
        category: sanitizeText(input.category, FIELD_LIMITS.book.categoryMax),
        resourceType: input.resourceType,
        description: sanitizeText(input.description, FIELD_LIMITS.book.descriptionMax),
        keywords: sanitizeText(input.keywords, FIELD_LIMITS.book.keywordsMax),
        uploadSource: input.uploadSource,
        pdfUrl,
        storagePath,
        textContent,
        fileSizeBytes,
        submittedBy: input.submittedBy,
        submittedByName: sanitizeText(input.submittedByName || 'Student', FIELD_LIMITS.user.fullNameMax),
        status: 'pending',
        adminNote: '',
        publishedBookId: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      OperationType.CREATE,
      docPath
    );
    return contributionId;
  } catch (error) {
    if (input.uploadSource === 'file') {
      await safeDeleteStorageObject(storagePath);
    }
    throw error;
  }
}

export async function approveContribution(input: {
  contribution: ContributionItem;
  editedTitle: string;
  editedSubject: string;
  editedCategory: string;
  editedType: ResourceType;
  editedDescription: string;
  editedKeywords: string;
  editedPdfUrl: string;
  editedTextContent: string;
  coverImageUrl?: string;
  coverFile?: File | null;
  featured: boolean;
  adminNote: string;
  adminUid: string;
  knownApprovedCount?: number;
}): Promise<{ bookId: string; newBadge: string; newCount: number }> {
  const { contribution } = input;
  const bookId = generateSafeId('book');

  let finalCoverUrl = sanitizeText(input.coverImageUrl || '', FIELD_LIMITS.book.coverUrlMax);
  if (input.coverFile) {
    finalCoverUrl = sanitizeText(
      await compressCoverImageToDataUrl(input.coverFile),
      FIELD_LIMITS.book.coverUrlMax
    );
  }

  let currentCount = input.knownApprovedCount ?? 0;
  if (input.knownApprovedCount === undefined) {
    const contributorRef = doc(db, 'contributors', contribution.submittedBy);
    try {
      const snap = await Promise.race([
        getDoc(contributorRef),
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 2000)),
      ]);
      if (snap && snap.exists()) {
        currentCount = Number((snap.data() as ContributorBadge).approvedCount || 0);
      }
    } catch {
      currentCount = 0;
    }
  }

  const contributorRef = doc(db, 'contributors', contribution.submittedBy);
  const newCount = currentCount + 1;
  const newBadge = computeBadgeForCount(newCount);

  const batch = writeBatch(db);

  batch.set(doc(db, 'books', bookId), {
    id: bookId,
    title: sanitizeText(input.editedTitle, FIELD_LIMITS.book.titleMax),
    subject: sanitizeText(input.editedSubject, FIELD_LIMITS.book.subjectMax),
    category: sanitizeText(input.editedCategory, FIELD_LIMITS.book.categoryMax),
    resourceType: input.editedType,
    description: sanitizeText(input.editedDescription, FIELD_LIMITS.book.descriptionMax),
    keywords: sanitizeText(input.editedKeywords, FIELD_LIMITS.book.keywordsMax),
    uploadSource: contribution.uploadSource,
    textContent: sanitizeText(input.editedTextContent, FIELD_LIMITS.book.textContentMax),
    coverImageUrl: finalCoverUrl,
    coverStoragePath: '',
    pdfUrl: sanitizeText(input.editedPdfUrl, FIELD_LIMITS.book.urlMax),
    storagePath: contribution.storagePath,
    fileSizeBytes: contribution.fileSizeBytes ?? 0,
    featured: Boolean(input.featured),
    published: true,
    contributedByUid: contribution.submittedBy,
    contributedByName: contribution.submittedByName,
    contributedByBadge: newBadge,
    uploadedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    uploadedBy: input.adminUid,
  });

  batch.update(doc(db, 'contributions', contribution.id), {
    title: sanitizeText(input.editedTitle, FIELD_LIMITS.book.titleMax),
    subject: sanitizeText(input.editedSubject, FIELD_LIMITS.book.subjectMax),
    category: sanitizeText(input.editedCategory, FIELD_LIMITS.book.categoryMax),
    resourceType: input.editedType,
    description: sanitizeText(input.editedDescription, FIELD_LIMITS.book.descriptionMax),
    keywords: sanitizeText(input.editedKeywords, FIELD_LIMITS.book.keywordsMax),
    pdfUrl: sanitizeText(input.editedPdfUrl, FIELD_LIMITS.book.urlMax),
    textContent: sanitizeText(input.editedTextContent, FIELD_LIMITS.book.textContentMax),
    status: 'approved',
    adminNote: sanitizeText(input.adminNote, FIELD_LIMITS.contribution.adminNoteMax),
    publishedBookId: bookId,
    updatedAt: serverTimestamp(),
  });

  batch.set(contributorRef, {
    uid: contribution.submittedBy,
    displayName: sanitizeText(contribution.submittedByName, FIELD_LIMITS.user.fullNameMax),
    approvedCount: newCount,
    badge: newBadge,
    updatedAt: serverTimestamp(),
  });

  await awaitFastWrite(batch.commit(), OperationType.WRITE, `contributions/${contribution.id}`);
  return { bookId, newBadge, newCount };
}

export async function rejectContribution(
  contribution: ContributionItem,
  adminNote: string
): Promise<void> {
  const docPath = `contributions/${contribution.id}`;
  await awaitFastWrite(
    updateDoc(doc(db, 'contributions', contribution.id), {
      status: 'rejected',
      adminNote: sanitizeText(
        adminNote || 'Submission declined by administrator.',
        FIELD_LIMITS.contribution.adminNoteMax
      ),
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    docPath
  );
}

export async function deleteContribution(contribution: ContributionItem): Promise<void> {
  const docPath = `contributions/${contribution.id}`;
  try {
    await deleteDoc(doc(db, 'contributions', contribution.id));
    if (
      contribution.status !== 'approved' &&
      !contribution.publishedBookId &&
      contribution.storagePath
    ) {
      await safeDeleteStorageObject(contribution.storagePath);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function createCategory(name: string, description = ''): Promise<string> {
  const categoryId = generateSafeId('cat');
  const docPath = `categories/${categoryId}`;
  try {
    await setDoc(doc(db, 'categories', categoryId), {
      id: categoryId,
      name: sanitizeText(name, FIELD_LIMITS.category.nameMax),
      description: sanitizeText(description, FIELD_LIMITS.category.descriptionMax),
      createdAt: serverTimestamp(),
    });
    return categoryId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateCategory(
  category: CategoryItem,
  newName: string,
  newDescription: string,
  booksInCategory: BookResource[]
): Promise<void> {
  const docPath = `categories/${category.id}`;
  const cleanName = sanitizeText(newName, FIELD_LIMITS.category.nameMax);
  const cleanDesc = sanitizeText(newDescription, FIELD_LIMITS.category.descriptionMax);
  try {
    await updateDoc(doc(db, 'categories', category.id), {
      name: cleanName,
      description: cleanDesc,
    });

    if (category.name !== cleanName && booksInCategory.length > 0) {
      const batch = writeBatch(db);
      booksInCategory.forEach((b) => {
        batch.update(doc(db, 'books', b.id), {
          category: cleanName,
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteCategory(categoryId: string): Promise<void> {
  const docPath = `categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'categories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function seedDefaultCategories(existingNames: string[]): Promise<number> {
  const normalized = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  const toCreate = DEFAULT_CATEGORIES.filter(
    (c) => !normalized.has(c.name.toLowerCase())
  );
  if (toCreate.length === 0) return 0;

  try {
    const batch = writeBatch(db);
    for (const cat of toCreate) {
      const id = generateSafeId('cat');
      batch.set(doc(db, 'categories', id), {
        id,
        name: sanitizeText(cat.name, FIELD_LIMITS.category.nameMax),
        description: sanitizeText(cat.description, FIELD_LIMITS.category.descriptionMax),
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return toCreate.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'categories');
  }
}

export async function createAnnouncement(input: {
  title: string;
  description: string;
  priority: AnnouncementPriority;
  published: boolean;
  isPopup?: boolean;
  popupMode?: 'once' | 'until_expiry';
  popupMaxDisplays?: number;
  linkedTargetType?: 'none' | 'book' | 'exam';
  linkedTargetId?: string;
  linkedTargetTitle?: string;
  linkUrl?: string;
  linkPreview?: import('../types/library').LinkPreviewData | null;
  mediaUrl?: string;
  mediaType?: 'none' | 'image' | 'video';
  expiresAt?: string;
  targetAudience?: 'all' | 'mdcat' | 'fsc' | 'mbbs';
  createdBy: string;
}): Promise<string> {
  const id = generateSafeId('ann');
  const docPath = `announcements/${id}`;
  const popupMode = input.popupMode === 'until_expiry' ? 'until_expiry' : 'once';
  const rawMax =
    typeof input.popupMaxDisplays === 'number' && Number.isFinite(input.popupMaxDisplays)
      ? Math.round(input.popupMaxDisplays)
      : popupMode === 'once'
      ? 1
      : 0;
  const popupMaxDisplays = Math.max(0, Math.min(100, rawMax));
  const linkedTargetType =
    input.linkedTargetType === 'book' || input.linkedTargetType === 'exam'
      ? input.linkedTargetType
      : 'none';

  await awaitFastWrite(
    setDoc(doc(db, 'announcements', id), {
      id,
      title: sanitizeText(input.title, FIELD_LIMITS.announcement.titleMax),
      description: sanitizeText(input.description, FIELD_LIMITS.announcement.descriptionMax),
      priority: input.priority,
      published: Boolean(input.published),
      isPopup: Boolean(input.isPopup),
      popupMode,
      popupMaxDisplays,
      linkedTargetType,
      linkedTargetId: sanitizeText(input.linkedTargetId || '', 128),
      linkedTargetTitle: sanitizeText(input.linkedTargetTitle || '', 200),
      linkUrl: sanitizeText(input.linkUrl || '', 1000),
      linkPreview: input.linkPreview ?? null,
      mediaUrl: sanitizeText(input.mediaUrl || '', 2000),
      mediaType: input.mediaType || 'none',
      expiresAt: sanitizeText(input.expiresAt || '', 60),
      targetAudience: input.targetAudience || 'all',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: input.createdBy,
    }),
    OperationType.CREATE,
    docPath
  );
  return id;
}

export async function updateAnnouncement(
  id: string,
  input: {
    title: string;
    description: string;
    priority: AnnouncementPriority;
    published: boolean;
    isPopup?: boolean;
    popupMode?: 'once' | 'until_expiry';
    popupMaxDisplays?: number;
    linkedTargetType?: 'none' | 'book' | 'exam';
    linkedTargetId?: string;
    linkedTargetTitle?: string;
    linkUrl?: string;
    linkPreview?: import('../types/library').LinkPreviewData | null;
    mediaUrl?: string;
    mediaType?: 'none' | 'image' | 'video';
    expiresAt?: string;
    targetAudience?: 'all' | 'mdcat' | 'fsc' | 'mbbs';
  }
): Promise<void> {
  const docPath = `announcements/${id}`;
  const popupMode = input.popupMode === 'until_expiry' ? 'until_expiry' : 'once';
  const rawMax =
    typeof input.popupMaxDisplays === 'number' && Number.isFinite(input.popupMaxDisplays)
      ? Math.round(input.popupMaxDisplays)
      : popupMode === 'once'
      ? 1
      : 0;
  const popupMaxDisplays = Math.max(0, Math.min(100, rawMax));
  const linkedTargetType =
    input.linkedTargetType === 'book' || input.linkedTargetType === 'exam'
      ? input.linkedTargetType
      : 'none';

  await awaitFastWrite(
    updateDoc(doc(db, 'announcements', id), {
      title: sanitizeText(input.title, FIELD_LIMITS.announcement.titleMax),
      description: sanitizeText(input.description, FIELD_LIMITS.announcement.descriptionMax),
      priority: input.priority,
      published: Boolean(input.published),
      isPopup: Boolean(input.isPopup),
      popupMode,
      popupMaxDisplays,
      linkedTargetType,
      linkedTargetId: sanitizeText(input.linkedTargetId || '', 128),
      linkedTargetTitle: sanitizeText(input.linkedTargetTitle || '', 200),
      linkUrl: sanitizeText(input.linkUrl || '', 1000),
      linkPreview: input.linkPreview ?? null,
      mediaUrl: sanitizeText(input.mediaUrl || '', 2000),
      mediaType: input.mediaType || 'none',
      expiresAt: sanitizeText(input.expiresAt || '', 60),
      targetAudience: input.targetAudience || 'all',
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    docPath
  );
}

export async function deleteAnnouncement(id: string): Promise<void> {
  const docPath = `announcements/${id}`;
  try {
    await deleteDoc(doc(db, 'announcements', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function logStudentActivity(input: {
  userId: string;
  userName: string;
  resourceId: string;
  resourceTitle: string;
  action: ActivityAction;
}): Promise<void> {
  const id = generateSafeId('act');
  const docPath = `activity/${id}`;
  try {
    await setDoc(doc(db, 'activity', id), {
      id,
      userId: input.userId,
      userName: sanitizeText(input.userName || 'Student', FIELD_LIMITS.activity.userNameMax),
      resourceId: input.resourceId,
      resourceTitle: sanitizeText(input.resourceTitle || 'Resource', FIELD_LIMITS.activity.resourceTitleMax),
      action: input.action,
      timestamp: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Activity logging skipped:', error, docPath);
  }
}

export interface RecordShareInput {
  userId: string;
  userName: string;
  channel: ShareChannel;
  targetType: ShareTargetType;
  targetId: string;
  targetTitle: string;
}

export interface RecordShareResult {
  shareCount: number;
  badge: string;
  previousBadge: string;
  unlockedNewBadge: boolean;
  deduplicated: boolean;
}

const sessionRecordedShares = new Set<string>();

export async function recordShareAction(
  input: RecordShareInput
): Promise<RecordShareResult> {
  const safeTargetId = ID_PATTERN.test(input.targetId)
    ? input.targetId.slice(0, FIELD_LIMITS.id.max)
    : 'library_portal';
  const sessionKey = `${input.userId}:${input.targetType}:${safeTargetId}:${input.channel}`;

  const statRef = doc(db, 'share_stats', input.userId);
  let existingCount = 0;
  let statExists = false;

  try {
    const snap = await Promise.race([
      getDoc(statRef),
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 2000)),
    ]);
    if (snap && snap.exists()) {
      statExists = true;
      existingCount = Number((snap.data() as ShareStat).shareCount || 0);
    }
  } catch {
    statExists = false;
    existingCount = 0;
  }

  const previousBadge = computeShareBadgeForCount(existingCount);

  if (sessionRecordedShares.has(sessionKey)) {
    return {
      shareCount: existingCount,
      badge: previousBadge,
      previousBadge,
      unlockedNewBadge: false,
      deduplicated: true,
    };
  }

  const shareId = generateSafeId('shr');
  const nextCount = existingCount + 1;
  const nextBadge = computeShareBadgeForCount(nextCount);
  const cleanName = sanitizeText(input.userName || 'Student', FIELD_LIMITS.user.fullNameMax);
  const cleanTitle = sanitizeText(
    input.targetTitle || "Haseeb's Digital Library",
    FIELD_LIMITS.share.targetTitleMax
  );

  const batch = writeBatch(db);

  batch.set(doc(db, 'shares', shareId), {
    id: shareId,
    userId: input.userId,
    userName: cleanName,
    channel: input.channel,
    targetType: input.targetType,
    targetId: safeTargetId,
    targetTitle: cleanTitle,
    createdAt: serverTimestamp(),
  });

  if (statExists) {
    batch.update(statRef, {
      displayName: cleanName,
      shareCount: nextCount,
      badge: nextBadge,
      lastShareId: shareId,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(statRef, {
      uid: input.userId,
      displayName: cleanName,
      shareCount: 1,
      badge: nextBadge,
      lastShareId: shareId,
      updatedAt: serverTimestamp(),
    });
  }

  await awaitFastWrite(batch.commit(), OperationType.WRITE, `share_stats/${input.userId}`);
  sessionRecordedShares.add(sessionKey);

  return {
    shareCount: nextCount,
    badge: nextBadge,
    previousBadge,
    unlockedNewBadge: nextBadge !== previousBadge,
    deduplicated: false,
  };
}

export async function recordReferralSignup(input: {
  referrerUid: string;
  referredUid: string;
  referredName: string;
}): Promise<void> {
  if (
    !input.referrerUid ||
    !ID_PATTERN.test(input.referrerUid) ||
    !ID_PATTERN.test(input.referredUid) ||
    input.referrerUid === input.referredUid
  ) {
    return;
  }

  const docPath = `referrals/${input.referredUid}`;
  try {
    await setDoc(doc(db, 'referrals', input.referredUid), {
      id: input.referredUid,
      referrerUid: input.referrerUid.slice(0, FIELD_LIMITS.id.max),
      referredUid: input.referredUid.slice(0, FIELD_LIMITS.id.max),
      referredName: sanitizeText(
        input.referredName || 'New Student',
        FIELD_LIMITS.user.fullNameMax
      ),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Referral attribution skipped:', error, docPath);
  }
}

export async function saveReadingProgress(input: {
  userId: string;
  book: BookResource;
  currentPage: number;
  totalPages: number;
  statusOverride?: ReadingStatus;
  existingStudyMinutes?: number;
}): Promise<void> {
  const { userId, book } = input;
  if (!ID_PATTERN.test(userId) || !ID_PATTERN.test(book.id)) return;

  const safeTotal = Math.max(1, Math.min(50000, Math.round(input.totalPages || 1)));
  const safePage = Math.max(1, Math.min(safeTotal, Math.round(input.currentPage || 1)));
  const rawPercent = Math.round((safePage / safeTotal) * 100);
  const status: ReadingStatus =
    input.statusOverride ?? (safePage >= safeTotal ? 'completed' : 'reading');
  const percentComplete = status === 'completed' ? 100 : Math.max(1, Math.min(99, rawPercent));
  const safeMinutes = Math.max(0, Math.min(1000000, Math.round(input.existingStudyMinutes ?? 0)));

  const docPath = `users/${userId}/reading_progress/${book.id}`;
  await awaitFastWrite(
    setDoc(doc(db, 'users', userId, 'reading_progress', book.id), {
      bookId: book.id,
      bookTitle: sanitizeText(book.title || 'Resource', FIELD_LIMITS.book.titleMax),
      subject: sanitizeText(book.subject || 'MDCAT', FIELD_LIMITS.book.subjectMax),
      currentPage: safePage,
      totalPages: safeTotal,
      percentComplete,
      status,
      studyMinutes: safeMinutes,
      lastReadAt: serverTimestamp(),
    }),
    OperationType.WRITE,
    docPath
  );
}

export async function recordStudyMinutes(input: {
  userId: string;
  minutesToAdd: number;
  incrementSessionCount: boolean;
  currentSummary: StudySummary | null;
  activeBook?: BookResource | null;
  existingBookProgress?: ReadingProgress | null;
}): Promise<StudySummary> {
  const { userId, currentSummary, activeBook, existingBookProgress } = input;
  const safeAdd = Math.max(1, Math.min(360, Math.round(input.minutesToAdd)));
  const today = getLocalDateKey();
  const yesterday = getYesterdayDateKey();

  const prevTotal = currentSummary?.totalMinutes ?? 0;
  const prevToday =
    currentSummary?.todayDate === today ? currentSummary.todayMinutes : 0;
  const prevSessions = currentSummary?.completedSessions ?? 0;
  const dailyGoal = Math.max(
    10,
    Math.min(600, Math.round(currentSummary?.dailyGoalMinutes ?? 60))
  );

  let nextStreak = currentSummary?.streakDays ?? 0;
  const prevLastDate = currentSummary?.lastStudyDate ?? '';
  if (prevLastDate === today) {
    nextStreak = Math.max(1, nextStreak);
  } else if (prevLastDate === yesterday) {
    nextStreak = nextStreak + 1;
  } else {
    nextStreak = 1;
  }

  const nextTotal = Math.min(10000000, prevTotal + safeAdd);
  const nextToday = Math.min(1440, prevToday + safeAdd);
  const nextSessions = Math.min(
    1000000,
    prevSessions + (input.incrementSessionCount ? 1 : 0)
  );

  const batch = writeBatch(db);
  const summaryRef = doc(db, 'users', userId, 'study_stats', 'summary');
  batch.set(summaryRef, {
    uid: userId,
    totalMinutes: nextTotal,
    todayMinutes: nextToday,
    todayDate: today,
    completedSessions: nextSessions,
    dailyGoalMinutes: dailyGoal,
    streakDays: Math.min(3650, nextStreak),
    lastStudyDate: today,
    updatedAt: serverTimestamp(),
  });

  if (activeBook && ID_PATTERN.test(activeBook.id)) {
    const prevBookMinutes = existingBookProgress?.studyMinutes ?? 0;
    const nextBookMinutes = Math.min(1000000, prevBookMinutes + safeAdd);
    const totalPages = Math.max(1, existingBookProgress?.totalPages ?? 1);
    const currentPage = Math.max(1, Math.min(totalPages, existingBookProgress?.currentPage ?? 1));
    const status: ReadingStatus = existingBookProgress?.status ?? 'reading';
    const percentComplete =
      existingBookProgress?.percentComplete ?? (status === 'completed' ? 100 : 10);

    batch.set(doc(db, 'users', userId, 'reading_progress', activeBook.id), {
      bookId: activeBook.id,
      bookTitle: sanitizeText(activeBook.title || 'Resource', FIELD_LIMITS.book.titleMax),
      subject: sanitizeText(activeBook.subject || 'MDCAT', FIELD_LIMITS.book.subjectMax),
      currentPage,
      totalPages,
      percentComplete,
      status,
      studyMinutes: nextBookMinutes,
      lastReadAt: serverTimestamp(),
    });
  }

  await awaitFastWrite(
    batch.commit(),
    OperationType.WRITE,
    `users/${userId}/study_stats/summary`
  );

  return {
    uid: userId,
    totalMinutes: nextTotal,
    todayMinutes: nextToday,
    todayDate: today,
    completedSessions: nextSessions,
    dailyGoalMinutes: dailyGoal,
    streakDays: Math.min(3650, nextStreak),
    lastStudyDate: today,
    updatedAt: null,
  };
}

export async function updateDailyStudyGoal(
  userId: string,
  goalMinutes: number,
  currentSummary: StudySummary | null
): Promise<void> {
  if (!ID_PATTERN.test(userId)) return;
  const today = getLocalDateKey();
  const safeGoal = Math.max(10, Math.min(600, Math.round(goalMinutes)));
  const prevToday =
    currentSummary?.todayDate === today ? currentSummary.todayMinutes : 0;

  await awaitFastWrite(
    setDoc(doc(db, 'users', userId, 'study_stats', 'summary'), {
      uid: userId,
      totalMinutes: currentSummary?.totalMinutes ?? 0,
      todayMinutes: prevToday,
      todayDate: today,
      completedSessions: currentSummary?.completedSessions ?? 0,
      dailyGoalMinutes: safeGoal,
      streakDays: currentSummary?.streakDays ?? 0,
      lastStudyDate: currentSummary?.lastStudyDate ?? '',
      updatedAt: serverTimestamp(),
    }),
    OperationType.WRITE,
    `users/${userId}/study_stats/summary`
  );
}
