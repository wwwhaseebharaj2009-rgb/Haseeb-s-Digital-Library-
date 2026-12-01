import {
  collection,
  deleteDoc,
  doc,
  getDocs,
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
import { auth, db } from './firebase';
import { logFirestoreListenerError, OperationType } from './firestoreErrors';
import { awaitFastWrite } from './libraryService';
import { generateSafeId, ID_PATTERN, sanitizeText } from './validation';
import type {
  AppStudioConfig,
  AppStudioRevision,
  MeritAuditEntry,
  MeritCandidateRecord,
  MeritImportSummary,
  MeritListClassification,
  MeritListRecord,
  MeritListVersionRecord,
  MeritSourceType,
  MeritVerificationStatus,
  MeritVersionDiff,
} from '../types/library';

export const DEFAULT_APP_STUDIO_CONFIG: Omit<
  AppStudioConfig,
  'updatedByUid' | 'updatedByName' | 'updatedAt'
> = {
  id: 'global',
  heroBadge: 'MDCAT BLAZE · STUDENT DASHBOARD',
  heroTitle: "Haseeb's Digital Library",
  heroSubtitle:
    'Track your preparation metrics and open Smart Merit Search, books, video lectures, mock exams, or AI study tools directly from the shortcuts below.',
  noticeBannerEnabled: false,
  noticeBannerText: '',
  noticeBannerActionType: 'none',
  noticeBannerActionLabel: '',
  noticeBannerTargetTab: '',
  noticeBannerTargetUrl: '',
  smartMeritTagline:
    'Search verified medical university merit lists, college allocations, and aggregates in real time.',
  whatsappShareIntro:
    "Join Haseeb's Digital Library (MDCAT BLAZE) — Free MDCAT Books, Past Papers, Mock Exams & Smart Merit Search:",
  enabledShortcuts: [
    'merit-search',
    'library',
    'videos',
    'announcements',
    'exams',
    'practice',
    'flashcards',
    'mistakes',
    'doubts',
    'weakness',
    'ai-tutor',
    'spoken-english',
    'voice-lectures',
    'study-hub',
    'community',
    'shorts',
    'contribute',
    'leaderboard',
    'browser',
    'profile',
    'whatsapp',
    'support',
  ],
  revisions: [],
};

export interface ConversionProgressInfo {
  stage:
    | 'detecting'
    | 'retrieving'
    | 'extracting_ocr'
    | 'ai_mapping'
    | 'validating'
    | 'complete';
  label: string;
  currentPage?: number;
  totalPages?: number;
}

export interface MeritConversionApiResponse {
  blockedByWebsite?: boolean;
  manualUploadRequired?: boolean;
  detectedPdfLinks?: string[];
  message?: string;
  detectedSourceType: MeritSourceType;
  suggestedTitle: string;
  institutionName: string;
  institutionDomain: string;
  officialDomainVerified: boolean;
  verificationStatus: MeritVerificationStatus;
  verificationNote: string;
  academicSession: string;
  classification: MeritListClassification;
  publishedDate: string;
  sourceUrl: string;
  sourceFilename: string;
  availableFields: string[];
  collegesList: string[];
  districtsList: string[];
  categoriesList: string[];
  statusesList: string[];
  candidates: MeritCandidateRecord[];
  importSummary: MeritImportSummary;
}

interface ExtractedPageChunk {
  pageNumber: number;
  text: string;
  imageBase64?: string;
  imageMimeType?: string;
}

/**
 * Extracts multi-page text (and renders scanned pages to JPEG when text is missing)
 * right in the browser using pdfjs-dist so huge multi-page merit PDFs process reliably
 * across desktop & Android with live page-by-page progress.
 */
async function extractPdfChunksInBrowser(
  file: File,
  onProgress?: (info: ConversionProgressInfo) => void
): Promise<{ chunks: ExtractedPageChunk[]; totalPages: number }> {
  const pdfjsLib = await import('pdfjs-dist');
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();

  const arrayBuf = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuf), verbosity: 0 });
  const pdfDoc = await loadingTask.promise;
  const totalPages = pdfDoc.numPages;
  const chunks: ExtractedPageChunk[] = [];

  for (let p = 1; p <= totalPages; p++) {
    onProgress?.({
      stage: 'extracting_ocr',
      label: `Reading PDF page ${p} of ${totalPages}...`,
      currentPage: p,
      totalPages,
    });
    const page = await pdfDoc.getPage(p);
    const content = await page.getTextContent();

    const rowsMap = new Map<number, Array<{ x: number; str: string }>>();
    for (const rawItem of content.items) {
      const item = rawItem as { str?: string; transform?: number[] };
      const str = (item.str || '').trim();
      if (!str) continue;
      const x = Array.isArray(item.transform) ? Number(item.transform[4] || 0) : 0;
      const rawY = Array.isArray(item.transform) ? Number(item.transform[5] || 0) : 0;
      const yBucket = Math.round(rawY / 3) * 3;
      const bucket = rowsMap.get(yBucket) || [];
      bucket.push({ x, str });
      rowsMap.set(yBucket, bucket);
    }

    const sortedYs = Array.from(rowsMap.keys()).sort((a, b) => b - a);
    const pageText = sortedYs
      .map((y) => {
        const items = (rowsMap.get(y) || []).sort((a, b) => a.x - b.x);
        return items.map((i) => i.str).join(' | ');
      })
      .join('\n');

    // If page looks scanned (fewer than 40 chars of selectable text), render canvas image for Gemini OCR
    if (pageText.replace(/\s+/g, '').length < 40 && typeof document !== 'undefined') {
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(1800, Math.round(viewport.width));
      canvas.height = Math.min(2400, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        const base64 = dataUrl.split(',')[1] || '';
        chunks.push({
          pageNumber: p,
          text: pageText,
          imageBase64: base64,
          imageMimeType: 'image/jpeg',
        });
        continue;
      }
    }

    chunks.push({ pageNumber: p, text: pageText });
  }

  return { chunks, totalPages };
}

export async function runMeritListConversion(input: {
  file?: File | null;
  url?: string;
  pastedText?: string;
  titleHint?: string;
  institutionHint?: string;
  sessionHint?: string;
  listId?: string;
  onProgress?: (info: ConversionProgressInfo) => void;
}): Promise<MeritConversionApiResponse> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required.');
  const token = await user.getIdToken();

  input.onProgress?.({
    stage: 'detecting',
    label: 'Detecting source type and preparing extraction pipeline...',
  });

  const file = input.file;
  const isPdfFile =
    file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'));

  // Large or multi-page PDF files: extract pages in browser first so every single page is reliably processed
  if (isPdfFile && file) {
    if (file.size > 25 * 1024 * 1024) {
      throw new Error('File size exceeds the 25 MB limit per upload.');
    }

    const { chunks, totalPages } = await extractPdfChunksInBrowser(file, input.onProgress);

    // Process PDF in batches of 4 pages if huge so API never times out
    const batchSize = chunks.some((c) => c.imageBase64) ? 2 : 6;
    let combinedResult: MeritConversionApiResponse | null = null;
    const allCandidates: MeritCandidateRecord[] = [];
    const warnings: string[] = [];
    let duplicateSum = 0;

    for (let i = 0; i < chunks.length; i += batchSize) {
      const slice = chunks.slice(i, i + batchSize);
      const endPage = Math.min(totalPages, i + batchSize);
      input.onProgress?.({
        stage: 'ai_mapping',
        label: `Converting & validating pages ${i + 1}–${endPage} of ${totalPages}...`,
        currentPage: endPage,
        totalPages,
      });

      const resp = await fetch('/api/merit/convert', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          sourceType: 'pdf',
          filename: file.name,
          mimeType: 'application/pdf',
          pageChunks: slice,
          titleHint: input.titleHint,
          institutionHint: input.institutionHint,
          sessionHint: input.sessionHint,
          listId: input.listId,
        }),
      });

      const data = (await resp.json()) as MeritConversionApiResponse & { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || `Conversion failed on pages ${i + 1}-${endPage}.`);
      }
      if (!combinedResult) combinedResult = data;
      allCandidates.push(...data.candidates);
      duplicateSum += data.importSummary.duplicateCount;
      warnings.push(...data.importSummary.warnings);
    }

    if (!combinedResult) {
      throw new Error('No pages could be read from the PDF document.');
    }

    input.onProgress?.({
      stage: 'validating',
      label: 'Reconciling candidate records, deduplicating, and verifying accuracy...',
      currentPage: totalPages,
      totalPages,
    });

    const dedupMap = new Map<string, MeritCandidateRecord>();
    for (const cand of allCandidates) {
      const key = `${cand.nameLower}|${(cand.rollNumber || '').toLowerCase()}|${(
        cand.applicationId || ''
      ).toLowerCase()}|${cand.overallMeritPosition ?? ''}|${cand.aggregatePercent ?? ''}|${(
        cand.allocatedCollege || ''
      ).toLowerCase()}`;
      if (!dedupMap.has(key)) {
        dedupMap.set(key, cand);
      } else {
        duplicateSum += 1;
      }
    }

    const finalCandidates = Array.from(dedupMap.values());
    const fields = new Set<string>();
    const colleges = new Set<string>();
    const districts = new Set<string>();
    const categories = new Set<string>();
    const statuses = new Set<string>();
    let reviewRequired = 0;
    let incomplete = 0;
    let confTotal = 0;

    for (const c of finalCandidates) {
      confTotal += c.confidenceScore;
      if (c.needsReview) reviewRequired += 1;
      if (!c.rollNumber && !c.applicationId && !c.trackingId && c.aggregatePercent === undefined) {
        incomplete += 1;
      }
      if (c.rollNumber) fields.add('rollNumber');
      if (c.applicationId) fields.add('applicationId');
      if (c.trackingId) fields.add('trackingId');
      if (c.cnicMasked) fields.add('cnicMasked');
      if (c.district) {
        fields.add('district');
        districts.add(c.district);
      }
      if (c.matricMarks !== undefined) fields.add('matricMarks');
      if (c.fscMarks !== undefined) fields.add('fscMarks');
      if (c.mdcatMarks !== undefined) fields.add('mdcatMarks');
      if (c.aggregatePercent !== undefined) fields.add('aggregatePercent');
      if (c.overallMeritPosition !== undefined) fields.add('overallMeritPosition');
      if (c.collegeSerialNumber !== undefined) fields.add('collegeSerialNumber');
      if (c.allocatedCollege) {
        fields.add('allocatedCollege');
        colleges.add(c.allocatedCollege);
      }
      if (c.category) {
        fields.add('category');
        categories.add(c.category);
      }
      if (c.selectionStatus) {
        fields.add('selectionStatus');
        statuses.add(c.selectionStatus);
      }
    }

    input.onProgress?.({
      stage: 'complete',
      label: `Processed ${finalCandidates.length} candidate records across ${totalPages} page(s).`,
      currentPage: totalPages,
      totalPages,
    });

    return {
      ...combinedResult,
      availableFields: Array.from(fields),
      collegesList: Array.from(colleges).sort().slice(0, 450),
      districtsList: Array.from(districts).sort().slice(0, 350),
      categoriesList: Array.from(categories).sort().slice(0, 100),
      statusesList: Array.from(statuses).sort().slice(0, 50),
      candidates: finalCandidates,
      importSummary: {
        totalDetected: allCandidates.length,
        successfullyExtracted: finalCandidates.length,
        duplicateCount: duplicateSum,
        incompleteCount: incomplete,
        reviewRequiredCount: reviewRequired,
        totalPagesProcessed: totalPages,
        averageConfidence:
          finalCandidates.length > 0 ? Math.round(confTotal / finalCandidates.length) : 0,
        warnings: Array.from(new Set(warnings)).slice(0, 20),
      },
    };
  }

  // Multipart upload for XLSX, CSV, DOCX, Images, etc. OR JSON for URL / Google Drive / Pasted Text
  input.onProgress?.({
    stage: 'retrieving',
    label: file ? `Uploading ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)...` : 'Retrieving merit source...',
  });

  let resp: Response;
  if (file) {
    if (file.size > 25 * 1024 * 1024) {
      throw new Error('File exceeds the 25 MB limit.');
    }
    const formData = new FormData();
    formData.append('file', file);
    if (input.titleHint) formData.append('titleHint', input.titleHint);
    if (input.institutionHint) formData.append('institutionHint', input.institutionHint);
    if (input.sessionHint) formData.append('sessionHint', input.sessionHint);
    if (input.listId) formData.append('listId', input.listId);

    input.onProgress?.({
      stage: 'ai_mapping',
      label: 'Parsing structure, identifying merit columns & running validation...',
    });

    resp = await fetch('/api/merit/convert', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
  } else {
    input.onProgress?.({
      stage: 'ai_mapping',
      label: 'Analyzing document structure & identifying candidate fields...',
    });
    resp = await fetch('/api/merit/convert', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        url: input.url,
        pastedText: input.pastedText,
        titleHint: input.titleHint,
        institutionHint: input.institutionHint,
        sessionHint: input.sessionHint,
        listId: input.listId,
      }),
    });
  }

  const data = (await resp.json()) as MeritConversionApiResponse & { error?: string };
  if (!resp.ok) {
    throw new Error(data.error || 'Could not extract merit list.');
  }

  input.onProgress?.({
    stage: 'complete',
    label: data.blockedByWebsite
      ? 'Website blocked automated download — manual upload ready.'
      : `Extracted ${data.candidates.length} candidate record(s).`,
  });

  return data;
}

export function computeVersionDiff(
  previousCandidates: MeritCandidateRecord[],
  nextCandidates: MeritCandidateRecord[],
  previousVersion: number
): MeritVersionDiff {
  const keyOf = (c: MeritCandidateRecord) => {
    const idPart = (c.rollNumber || c.applicationId || c.trackingId || c.cnicHash || '')
      .toLowerCase()
      .trim();
    return idPart ? `${c.nameLower}::${idPart}` : c.nameLower;
  };

  const prevMap = new Map<string, MeritCandidateRecord>();
  previousCandidates.forEach((c) => prevMap.set(keyOf(c), c));

  const nextMap = new Map<string, MeritCandidateRecord>();
  nextCandidates.forEach((c) => nextMap.set(keyOf(c), c));

  let addedCount = 0;
  let removedCount = 0;
  let changedMeritPositionCount = 0;
  let changedAggregateCount = 0;
  let changedCollegeCount = 0;
  const addedSamples: string[] = [];
  const removedSamples: string[] = [];
  const changedSamples: string[] = [];

  for (const [k, nextCand] of nextMap.entries()) {
    const prevCand = prevMap.get(k);
    if (!prevCand) {
      addedCount += 1;
      if (addedSamples.length < 10) addedSamples.push(nextCand.name);
      continue;
    }
    const changes: string[] = [];
    if (
      prevCand.overallMeritPosition !== undefined &&
      nextCand.overallMeritPosition !== undefined &&
      prevCand.overallMeritPosition !== nextCand.overallMeritPosition
    ) {
      changedMeritPositionCount += 1;
      changes.push(`Rank ${prevCand.overallMeritPosition}→${nextCand.overallMeritPosition}`);
    }
    if (
      prevCand.aggregatePercent !== undefined &&
      nextCand.aggregatePercent !== undefined &&
      Math.abs(prevCand.aggregatePercent - nextCand.aggregatePercent) > 0.001
    ) {
      changedAggregateCount += 1;
      changes.push(`Agg ${prevCand.aggregatePercent}%→${nextCand.aggregatePercent}%`);
    }
    if ((prevCand.allocatedCollege || '') !== (nextCand.allocatedCollege || '')) {
      changedCollegeCount += 1;
      changes.push(
        `College ${prevCand.allocatedCollege || 'None'}→${nextCand.allocatedCollege || 'None'}`
      );
    }
    if (changes.length > 0 && changedSamples.length < 12) {
      changedSamples.push(`${nextCand.name}: ${changes.join(', ')}`);
    }
  }

  for (const [k, prevCand] of prevMap.entries()) {
    if (!nextMap.has(k)) {
      removedCount += 1;
      if (removedSamples.length < 10) removedSamples.push(prevCand.name);
    }
  }

  return {
    previousVersion,
    addedCount,
    removedCount,
    changedMeritPositionCount,
    changedAggregateCount,
    changedCollegeCount,
    addedSamples,
    removedSamples,
    changedSamples,
  };
}

export async function recordMeritAuditLog(input: {
  listId: string;
  listTitle: string;
  action: MeritAuditEntry['action'];
  actorUid: string;
  actorName: string;
  actorRole: 'owner' | 'admin';
  details: string;
}): Promise<void> {
  if (!ID_PATTERN.test(input.listId) || !ID_PATTERN.test(input.actorUid)) return;
  const logId = generateSafeId('maud');
  try {
    await setDoc(doc(db, 'merit_audit_logs', logId), {
      id: logId,
      listId: input.listId,
      listTitle: sanitizeText(input.listTitle || 'Merit List', 220),
      action: input.action,
      actorUid: input.actorUid,
      actorName: sanitizeText(input.actorName || 'Administrator', 120),
      actorRole: input.actorRole,
      details: sanitizeText(input.details, 600),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit record
  }
}

export function subscribeMeritAuditLogs(onData: (logs: MeritAuditEntry[]) => void): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'merit_audit_logs'), orderBy('createdAt', 'desc'), limit(100)),
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          ...(d.data() as Omit<MeritAuditEntry, 'id'>),
          id: d.id,
        }))
      );
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, 'merit_audit_logs');
      onData([]);
    }
  );
}

export function subscribePublishedMeritLists(onData: (lists: MeritListRecord[]) => void): Unsubscribe {
  return onSnapshot(
    query(
      collection(db, 'merit_lists'),
      where('published', '==', true),
      where('archived', '==', false),
      limit(120)
    ),
    (snap) => {
      const items = snap.docs
        .map((d) => ({ ...(d.data() as Omit<MeritListRecord, 'id'>), id: d.id }))
        .sort((a, b) => (b.importedAtMs || 0) - (a.importedAtMs || 0));
      onData(items);
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, 'merit_lists');
      onData([]);
    }
  );
}

export function subscribeAllMeritListsForAdmin(onData: (lists: MeritListRecord[]) => void): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'merit_lists'), limit(150)),
    (snap) => {
      const items = snap.docs
        .map((d) => ({ ...(d.data() as Omit<MeritListRecord, 'id'>), id: d.id }))
        .sort((a, b) => (b.importedAtMs || 0) - (a.importedAtMs || 0));
      onData(items);
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, 'merit_lists');
      onData([]);
    }
  );
}

export function subscribeMeritListVersions(
  listId: string,
  onData: (versions: MeritListVersionRecord[]) => void
): Unsubscribe {
  if (!ID_PATTERN.test(listId)) {
    onData([]);
    return () => undefined;
  }
  return onSnapshot(
    query(collection(db, 'merit_lists', listId, 'versions'), orderBy('version', 'desc'), limit(30)),
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          ...(d.data() as Omit<MeritListVersionRecord, 'id'>),
          id: d.id,
        }))
      );
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, `merit_lists/${listId}/versions`);
      onData([]);
    }
  );
}

export async function fetchCandidatesForList(
  listId: string,
  maxRows = 5000
): Promise<MeritCandidateRecord[]> {
  if (!ID_PATTERN.test(listId)) return [];
  const snap = await getDocs(
    query(collection(db, 'merit_lists', listId, 'candidates'), limit(maxRows))
  );
  return snap.docs.map((d) => ({
    ...(d.data() as Omit<MeritCandidateRecord, 'id'>),
    id: d.id,
  }));
}

async function writeCandidatesInBatches(
  listId: string,
  candidates: MeritCandidateRecord[],
  listPublished: boolean
): Promise<void> {
  // Delete existing candidate docs first if updating a list so removed candidates disappear cleanly
  const existingSnap = await getDocs(collection(db, 'merit_lists', listId, 'candidates'));
  const incomingIds = new Set(candidates.map((c) => c.id));
  const staleDocs = existingSnap.docs.filter((d) => !incomingIds.has(d.id));

  for (let i = 0; i < staleDocs.length; i += 350) {
    const batch = writeBatch(db);
    staleDocs.slice(i, i + 350).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }

  for (let i = 0; i < candidates.length; i += 350) {
    const batch = writeBatch(db);
    const slice = candidates.slice(i, i + 350);
    slice.forEach((c) => {
      const cleanRecord: Record<string, unknown> = {
        ...c,
        listId,
        listPublished,
      };
      // Strip undefined properties cleanly before Firestore write
      Object.keys(cleanRecord).forEach((k) => {
        if (cleanRecord[k] === undefined) delete cleanRecord[k];
      });
      batch.set(doc(db, 'merit_lists', listId, 'candidates', c.id), cleanRecord);
    });
    await batch.commit();
  }
}

export async function saveConvertedMeritListDraft(input: {
  existingList?: MeritListRecord | null;
  conversion: MeritConversionApiResponse;
  title: string;
  institutionName: string;
  academicSession: string;
  classification: MeritListClassification;
  verificationStatus: MeritVerificationStatus;
  verificationNote: string;
  publishedDate?: string;
  actorUid: string;
  actorName: string;
  actorRole: 'owner' | 'admin';
}): Promise<{ listId: string; version: number; diff?: MeritVersionDiff }> {
  const listId = input.existingList?.id || generateSafeId('merit');
  const nextVersion = input.existingList ? (input.existingList.currentVersion || 1) + 1 : 1;
  const nowMs = Date.now();

  let diff: MeritVersionDiff | undefined;
  if (input.existingList) {
    const prevCandidates = await fetchCandidatesForList(input.existingList.id, 10000);
    diff = computeVersionDiff(
      prevCandidates,
      input.conversion.candidates,
      input.existingList.currentVersion
    );
  }

  const listDocPayload: Record<string, unknown> = {
    id: listId,
    title: sanitizeText(input.title, 220),
    institutionName: sanitizeText(input.institutionName, 180),
    institutionDomain: sanitizeText(input.conversion.institutionDomain || '', 180),
    officialDomainVerified: Boolean(input.conversion.officialDomainVerified),
    verificationStatus: input.verificationStatus,
    verificationNote: sanitizeText(input.verificationNote || input.conversion.verificationNote || '', 400),
    academicSession: sanitizeText(input.academicSession, 60),
    classification: input.classification,
    processingStatus: 'pending_approval',
    sourceType: input.conversion.detectedSourceType,
    sourceUrl: sanitizeText(input.conversion.sourceUrl || '', 2000),
    sourceFilename: sanitizeText(input.conversion.sourceFilename || '', 260),
    publishedDate: sanitizeText(input.publishedDate || input.conversion.publishedDate || '', 60),
    importedAtMs: nowMs,
    currentVersion: nextVersion,
    published: false,
    archived: false,
    candidateCount: input.conversion.candidates.length,
    availableFields: input.conversion.availableFields.slice(0, 40),
    collegesList: input.conversion.collegesList.slice(0, 450),
    districtsList: input.conversion.districtsList.slice(0, 350),
    categoriesList: input.conversion.categoriesList.slice(0, 100),
    statusesList: input.conversion.statusesList.slice(0, 50),
    importSummary: input.conversion.importSummary,
    ...(diff ? { latestDiff: diff } : {}),
    createdByUid: input.existingList?.createdByUid || input.actorUid,
    createdByName: sanitizeText(
      input.existingList?.createdByName || input.actorName || 'Administrator',
      120
    ),
    ...(input.existingList?.createdAt ? { createdAt: input.existingList.createdAt } : { createdAt: serverTimestamp() }),
    updatedAt: serverTimestamp(),
  };

  await awaitFastWrite(
    setDoc(doc(db, 'merit_lists', listId), listDocPayload),
    OperationType.WRITE,
    `merit_lists/${listId}`
  );

  await writeCandidatesInBatches(listId, input.conversion.candidates, false);

  // Store historical snapshot up to ~700KB (safe under Firestore 1 MB document limit)
  const versionId = `v${nextVersion}_${nowMs.toString(36)}`;
  let snapshotJson = JSON.stringify(input.conversion.candidates);
  if (snapshotJson.length > 720000) {
    snapshotJson = JSON.stringify(input.conversion.candidates.slice(0, 1400));
  }

  await setDoc(doc(db, 'merit_lists', listId, 'versions', versionId), {
    id: versionId,
    listId,
    version: nextVersion,
    title: sanitizeText(input.title, 220),
    classification: input.classification,
    academicSession: sanitizeText(input.academicSession, 60),
    sourceType: input.conversion.detectedSourceType,
    sourceUrl: sanitizeText(input.conversion.sourceUrl || '', 2000),
    sourceFilename: sanitizeText(input.conversion.sourceFilename || '', 260),
    importSummary: input.conversion.importSummary,
    ...(diff ? { diffFromPrevious: diff } : {}),
    candidatesJson: snapshotJson,
    candidateCount: input.conversion.candidates.length,
    createdByUid: input.actorUid,
    createdByName: sanitizeText(input.actorName || 'Administrator', 120),
    createdAtMs: nowMs,
    createdAt: serverTimestamp(),
  });

  await recordMeritAuditLog({
    listId,
    listTitle: input.title,
    action: input.existingList ? 'update_source' : 'import',
    actorUid: input.actorUid,
    actorName: input.actorName,
    actorRole: input.actorRole,
    details: `${input.existingList ? `Updated v${nextVersion}` : 'Imported v1'}: ${
      input.conversion.candidates.length
    } candidates (${input.conversion.importSummary.reviewRequiredCount} flagged).`,
  });

  return { listId, version: nextVersion, diff };
}

export async function approveAndPublishMeritList(input: {
  list: MeritListRecord;
  publishNow: boolean;
  classification?: MeritListClassification;
  verificationStatus?: MeritVerificationStatus;
  verificationNote?: string;
  actorUid: string;
  actorName: string;
  actorRole: 'owner' | 'admin';
}): Promise<void> {
  const candidates = await fetchCandidatesForList(input.list.id, 10000);
  await updateDoc(doc(db, 'merit_lists', input.list.id), {
    ...(input.classification ? { classification: input.classification } : {}),
    ...(input.verificationStatus ? { verificationStatus: input.verificationStatus } : {}),
    ...(input.verificationNote !== undefined
      ? { verificationNote: sanitizeText(input.verificationNote, 400) }
      : {}),
    approvedByUid: input.actorUid,
    approvedByName: sanitizeText(input.actorName, 120),
    approvedAtMs: Date.now(),
    published: input.publishNow,
    archived: false,
    processingStatus: input.publishNow ? 'approved_published' : 'unpublished',
    updatedAt: serverTimestamp(),
  });

  // Sync listPublished on candidate docs in batches
  for (let i = 0; i < candidates.length; i += 350) {
    const batch = writeBatch(db);
    candidates.slice(i, i + 350).forEach((c) => {
      batch.update(doc(db, 'merit_lists', input.list.id, 'candidates', c.id), {
        listPublished: input.publishNow,
      });
    });
    await batch.commit();
  }

  await recordMeritAuditLog({
    listId: input.list.id,
    listTitle: input.list.title,
    action: input.publishNow ? 'publish' : 'approve',
    actorUid: input.actorUid,
    actorName: input.actorName,
    actorRole: input.actorRole,
    details: input.publishNow
      ? `Approved and published v${input.list.currentVersion} (${candidates.length} candidates live).`
      : `Approved draft v${input.list.currentVersion} (kept unpublished).`,
  });
}

export async function toggleMeritListPublish(input: {
  list: MeritListRecord;
  publish: boolean;
  actorUid: string;
  actorName: string;
  actorRole: 'owner' | 'admin';
}): Promise<void> {
  const candidates = await fetchCandidatesForList(input.list.id, 10000);
  await updateDoc(doc(db, 'merit_lists', input.list.id), {
    published: input.publish,
    processingStatus: input.publish ? 'approved_published' : 'unpublished',
    updatedAt: serverTimestamp(),
  });

  for (let i = 0; i < candidates.length; i += 350) {
    const batch = writeBatch(db);
    candidates.slice(i, i + 350).forEach((c) => {
      batch.update(doc(db, 'merit_lists', input.list.id, 'candidates', c.id), {
        listPublished: input.publish,
      });
    });
    await batch.commit();
  }

  await recordMeritAuditLog({
    listId: input.list.id,
    listTitle: input.list.title,
    action: input.publish ? 'publish' : 'unpublish',
    actorUid: input.actorUid,
    actorName: input.actorName,
    actorRole: input.actorRole,
    details: input.publish ? 'Published list to Smart Merit Search.' : 'Unpublished list from public search.',
  });
}

export async function updateMeritCandidateRow(input: {
  list: MeritListRecord;
  candidate: MeritCandidateRecord;
  actorUid: string;
  actorName: string;
  actorRole: 'owner' | 'admin';
}): Promise<void> {
  const clean: Record<string, unknown> = {
    ...input.candidate,
    nameLower: input.candidate.name.toLowerCase().trim(),
    ...(input.candidate.district ? { districtLower: input.candidate.district.toLowerCase().trim() } : {}),
    ...(input.candidate.allocatedCollege
      ? { collegeLower: input.candidate.allocatedCollege.toLowerCase().trim() }
      : {}),
    needsReview: false,
    reviewReason: '',
    confidenceScore: 100,
    listPublished: input.list.published,
  };
  Object.keys(clean).forEach((k) => {
    if (clean[k] === undefined) delete clean[k];
  });

  await setDoc(doc(db, 'merit_lists', input.list.id, 'candidates', input.candidate.id), clean);

  await recordMeritAuditLog({
    listId: input.list.id,
    listTitle: input.list.title,
    action: 'edit_candidate',
    actorUid: input.actorUid,
    actorName: input.actorName,
    actorRole: input.actorRole,
    details: `Manually verified/edited candidate "${input.candidate.name}" (${
      input.candidate.rollNumber || input.candidate.applicationId || 'No ID'
    }).`,
  });
}

export async function restoreMeritListVersion(input: {
  list: MeritListRecord;
  versionRecord: MeritListVersionRecord;
  actorUid: string;
  actorName: string;
  actorRole: 'owner' | 'admin';
}): Promise<void> {
  const restoredCandidates = JSON.parse(
    input.versionRecord.candidatesJson || '[]'
  ) as MeritCandidateRecord[];

  await writeCandidatesInBatches(input.list.id, restoredCandidates, input.list.published);

  await updateDoc(doc(db, 'merit_lists', input.list.id), {
    title: input.versionRecord.title,
    classification: input.versionRecord.classification,
    academicSession: input.versionRecord.academicSession,
    candidateCount: restoredCandidates.length,
    currentVersion: input.versionRecord.version,
    importSummary: input.versionRecord.importSummary,
    updatedAt: serverTimestamp(),
  });

  await recordMeritAuditLog({
    listId: input.list.id,
    listTitle: input.versionRecord.title,
    action: 'restore_version',
    actorUid: input.actorUid,
    actorName: input.actorName,
    actorRole: input.actorRole,
    details: `Restored historical version v${input.versionRecord.version} (${restoredCandidates.length} candidates).`,
  });
}

export async function archiveOrDeleteMeritList(input: {
  list: MeritListRecord;
  mode: 'archive' | 'unarchive' | 'delete';
  actorUid: string;
  actorName: string;
  actorRole: 'owner' | 'admin';
}): Promise<void> {
  if (input.mode === 'archive' || input.mode === 'unarchive') {
    const isArchiving = input.mode === 'archive';
    await updateDoc(doc(db, 'merit_lists', input.list.id), {
      archived: isArchiving,
      ...(isArchiving ? { published: false, processingStatus: 'archived' } : { processingStatus: 'unpublished' }),
      updatedAt: serverTimestamp(),
    });
    await recordMeritAuditLog({
      listId: input.list.id,
      listTitle: input.list.title,
      action: 'archive',
      actorUid: input.actorUid,
      actorName: input.actorName,
      actorRole: input.actorRole,
      details: isArchiving ? 'Archived merit list.' : 'Restored merit list from archive.',
    });
    return;
  }

  // Delete candidates & versions cleanly before removing parent doc
  const candSnap = await getDocs(collection(db, 'merit_lists', input.list.id, 'candidates'));
  for (let i = 0; i < candSnap.docs.length; i += 350) {
    const batch = writeBatch(db);
    candSnap.docs.slice(i, i + 350).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  const verSnap = await getDocs(collection(db, 'merit_lists', input.list.id, 'versions'));
  for (let i = 0; i < verSnap.docs.length; i += 350) {
    const batch = writeBatch(db);
    verSnap.docs.slice(i, i + 350).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }

  await deleteDoc(doc(db, 'merit_lists', input.list.id));

  await recordMeritAuditLog({
    listId: input.list.id,
    listTitle: input.list.title,
    action: 'delete',
    actorUid: input.actorUid,
    actorName: input.actorName,
    actorRole: input.actorRole,
    details: 'Permanently deleted merit list and associated candidate records.',
  });
}

// ============================================================================
// INBUILT OWNER AI STUDIO CONFIG SERVICE
// ============================================================================

export function subscribeAppStudioConfig(
  onData: (config: Omit<AppStudioConfig, 'updatedByUid' | 'updatedByName' | 'updatedAt'> & { updatedAtMs?: number }) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'app_studio_config', 'global'),
    (snap) => {
      if (!snap.exists()) {
        onData(DEFAULT_APP_STUDIO_CONFIG);
        return;
      }
      const data = snap.data() as Partial<AppStudioConfig>;
      onData({
        ...DEFAULT_APP_STUDIO_CONFIG,
        ...data,
        enabledShortcuts:
          Array.isArray(data.enabledShortcuts) && data.enabledShortcuts.length > 0
            ? data.enabledShortcuts
            : DEFAULT_APP_STUDIO_CONFIG.enabledShortcuts,
        revisions: Array.isArray(data.revisions) ? data.revisions : [],
      });
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.GET, 'app_studio_config/global');
      onData(DEFAULT_APP_STUDIO_CONFIG);
    }
  );
}

export async function generateAppStudioPromptPatch(
  prompt: string,
  currentConfig: Omit<AppStudioConfig, 'updatedByUid' | 'updatedByName' | 'updatedAt'>
): Promise<{
  summary: string;
  patch: Partial<AppStudioConfig>;
}> {
  const user = auth.currentUser;
  if (!user) throw new Error('Owner authentication required.');
  const token = await user.getIdToken();

  const resp = await fetch('/api/ai/app-studio-update', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ prompt, currentConfig }),
  });
  const data = (await resp.json()) as {
    summary?: string;
    patch?: Partial<AppStudioConfig>;
    error?: string;
  };
  if (!resp.ok || !data.patch) {
    throw new Error(data.error || 'Could not process App Studio prompt.');
  }
  return {
    summary: data.summary || 'Updated live configuration.',
    patch: data.patch,
  };
}

function buildSanitizedAppStudioSnapshot(
  nextConfig: Omit<AppStudioConfig, 'updatedByUid' | 'updatedByName' | 'updatedAt'>
) {
  const cleanActionType =
    nextConfig.noticeBannerActionType === 'portal' ||
    nextConfig.noticeBannerActionType === 'url'
      ? nextConfig.noticeBannerActionType
      : 'none';
  const rawBannerUrl = (nextConfig.noticeBannerTargetUrl || '').trim().slice(0, 1000);
  const cleanBannerUrl = /^https?:\/\//i.test(rawBannerUrl) ? rawBannerUrl : '';
  const finalActionType =
    cleanActionType === 'url' && !cleanBannerUrl ? 'none' : cleanActionType;

  return {
    heroBadge: sanitizeText(nextConfig.heroBadge || DEFAULT_APP_STUDIO_CONFIG.heroBadge, 120),
    heroTitle: sanitizeText(nextConfig.heroTitle || DEFAULT_APP_STUDIO_CONFIG.heroTitle, 160),
    heroSubtitle: sanitizeText(
      nextConfig.heroSubtitle || DEFAULT_APP_STUDIO_CONFIG.heroSubtitle,
      500
    ),
    noticeBannerEnabled: Boolean(nextConfig.noticeBannerEnabled),
    noticeBannerText: sanitizeText(nextConfig.noticeBannerText || '', 300),
    noticeBannerActionType: finalActionType,
    noticeBannerActionLabel:
      finalActionType === 'none'
        ? ''
        : sanitizeText(nextConfig.noticeBannerActionLabel || '', 60),
    noticeBannerTargetTab:
      finalActionType === 'portal'
        ? sanitizeText(nextConfig.noticeBannerTargetTab || '', 60)
        : '',
    noticeBannerTargetUrl: finalActionType === 'url' ? cleanBannerUrl : '',
    smartMeritTagline: sanitizeText(
      nextConfig.smartMeritTagline || DEFAULT_APP_STUDIO_CONFIG.smartMeritTagline,
      200
    ),
    whatsappShareIntro: sanitizeText(
      nextConfig.whatsappShareIntro || DEFAULT_APP_STUDIO_CONFIG.whatsappShareIntro,
      400
    ),
    enabledShortcuts: Array.isArray(nextConfig.enabledShortcuts)
      ? nextConfig.enabledShortcuts.filter((s): s is string => typeof s === 'string').slice(0, 40)
      : DEFAULT_APP_STUDIO_CONFIG.enabledShortcuts,
  };
}

export async function saveAppStudioConfig(input: {
  nextConfig: Omit<AppStudioConfig, 'updatedByUid' | 'updatedByName' | 'updatedAt'>;
  prompt: string;
  summary: string;
  ownerUid: string;
  ownerName: string;
}): Promise<void> {
  const snapshotObj = buildSanitizedAppStudioSnapshot(input.nextConfig);
  const safeOwnerName = sanitizeText(input.ownerName || 'Muhammad Haseeb', 120) || 'Muhammad Haseeb';

  const newRevision: AppStudioRevision = {
    id: generateSafeId('rev'),
    prompt: sanitizeText(input.prompt || 'App Studio update', 240) || 'App Studio update',
    summary: sanitizeText(input.summary || 'Updated live portal settings', 240) || 'Updated live portal settings',
    appliedAtMs: Date.now(),
    appliedByName: safeOwnerName,
    snapshotJson: JSON.stringify(snapshotObj),
  };

  const existingRevs = Array.isArray(input.nextConfig.revisions) ? input.nextConfig.revisions : [];
  const revisions = [newRevision, ...existingRevs].slice(0, 20);

  await awaitFastWrite(
    setDoc(doc(db, 'app_studio_config', 'global'), {
      ...snapshotObj,
      id: 'global',
      revisions,
      updatedByUid: input.ownerUid,
      updatedByName: safeOwnerName,
      updatedAt: serverTimestamp(),
    }),
    OperationType.WRITE,
    'app_studio_config/global'
  );
}

export async function deleteAppStudioRevision(input: {
  currentConfig: Omit<AppStudioConfig, 'updatedByUid' | 'updatedByName' | 'updatedAt'>;
  revisionId: string;
  ownerUid: string;
  ownerName: string;
}): Promise<void> {
  const snapshotObj = buildSanitizedAppStudioSnapshot(input.currentConfig);
  const safeOwnerName = sanitizeText(input.ownerName || 'Muhammad Haseeb', 120) || 'Muhammad Haseeb';
  const nextRevisions = (Array.isArray(input.currentConfig.revisions)
    ? input.currentConfig.revisions
    : []
  )
    .filter((rev) => rev.id !== input.revisionId)
    .slice(0, 20);

  await awaitFastWrite(
    setDoc(doc(db, 'app_studio_config', 'global'), {
      ...snapshotObj,
      id: 'global',
      revisions: nextRevisions,
      updatedByUid: input.ownerUid,
      updatedByName: safeOwnerName,
      updatedAt: serverTimestamp(),
    }),
    OperationType.WRITE,
    'app_studio_config/global'
  );
}

export async function clearAppStudioRevisions(input: {
  currentConfig: Omit<AppStudioConfig, 'updatedByUid' | 'updatedByName' | 'updatedAt'>;
  ownerUid: string;
  ownerName: string;
}): Promise<void> {
  const snapshotObj = buildSanitizedAppStudioSnapshot(input.currentConfig);
  const safeOwnerName = sanitizeText(input.ownerName || 'Muhammad Haseeb', 120) || 'Muhammad Haseeb';

  await awaitFastWrite(
    setDoc(doc(db, 'app_studio_config', 'global'), {
      ...snapshotObj,
      id: 'global',
      revisions: [],
      updatedByUid: input.ownerUid,
      updatedByName: safeOwnerName,
      updatedAt: serverTimestamp(),
    }),
    OperationType.WRITE,
    'app_studio_config/global'
  );
}

