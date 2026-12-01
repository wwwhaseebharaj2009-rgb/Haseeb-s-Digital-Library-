import { Timestamp } from 'firebase/firestore';

export const CONTACT_ADMIN_EMAIL = 'www.haseebharaj2009@gmail.com';
export const WHATSAPP_CHANNEL_URL =
  'https://whatsapp.com/channel/0029Vb9VKXhKLaHfD9yBDG3K';
export const BRAND_LOGO_PATH = '/assets/aistudio/mdcat-blaze-logo_1cd83f46.png';

// Synchronized verbatim with firebase-blueprint.json and firestore.rules
export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export const FIELD_LIMITS = {
  id: { min: 1, max: 128 },
  user: {
    fullNameMin: 2,
    fullNameMax: 120,
    emailMin: 3,
    emailMax: 254,
  },
  book: {
    titleMin: 1,
    titleMax: 200,
    subjectMin: 1,
    subjectMax: 100,
    categoryMin: 1,
    categoryMax: 100,
    descriptionMax: 2000,
    keywordsMax: 300,
    textContentMax: 250000,
    urlMax: 2000,
    coverUrlMax: 150000,
    storagePathMax: 500,
    maxPdfBytes: Number.MAX_SAFE_INTEGER, // Unlimited via resumable Firebase Storage upload
    maxCoverBytes: 10 * 1024 * 1024, // 10 MB before client-side instant compression
  },
  contribution: {
    adminNoteMax: 500,
  },
  category: {
    nameMin: 1,
    nameMax: 80,
    descriptionMax: 300,
  },
  announcement: {
    titleMin: 1,
    titleMax: 160,
    descriptionMin: 1,
    descriptionMax: 2000,
  },
  activity: {
    userNameMax: 120,
    resourceTitleMax: 200,
  },
  share: {
    targetTitleMax: 200,
    badgeMax: 60,
  },
  communityProfile: {
    displayNameMax: 120,
    studyTrackMax: 60,
    bioMax: 240,
    avatarIconMax: 40,
    avatarColorMax: 30,
    avatarUrlMax: 150000,
    badgeMax: 60,
  },
  communityPost: {
    subjectMax: 80,
    titleMax: 200,
    bodyMax: 25000,
    attachmentUrlMax: 760000,
    attachmentNameMax: 200,
    pollQuestionMax: 300,
    pollOptionMax: 160,
    quizQuestionMax: 500,
    quizOptionMax: 200,
    quizExplanationMax: 2000,
  },
  communityComment: {
    bodyMax: 5000,
  },
  communityReport: {
    previewMax: 300,
    detailsMax: 500,
  },
  chatMessage: {
    bodyMax: 2000,
  },
  communityMedia: {
    maxImageBytes: Number.MAX_SAFE_INTEGER, // Unlimited (images are compressed client-side)
    maxVoiceBytes: Number.MAX_SAFE_INTEGER, // Unlimited via Firebase Storage resumable upload
    maxVideoBytes: Number.MAX_SAFE_INTEGER, // Unlimited via Firebase Storage resumable upload
    maxDocumentBytes: Number.MAX_SAFE_INTEGER, // Unlimited via Firebase Storage resumable upload
    maxInlineBytes: 550 * 1024, // 550 KB binary (~733 KB base64) fits directly under Firestore limits
  },
  flashcard: {
    chapterMax: 120,
    frontMax: 600,
    backMax: 1200,
    explanationMax: 1600,
    imageUrlMax: 150000,
    captionMax: 240,
  },
  practiceMcq: {
    chapterMax: 120,
    questionMax: 1000,
    optionMax: 320,
    explanationMax: 1600,
    imageUrlMax: 150000,
  },
  doubt: {
    chapterMax: 120,
    titleMax: 180,
    descriptionMax: 2500,
    replyMax: 2500,
    imageUrlMax: 150000,
  },
} as const;

export const MDCAT_CORE_SUBJECTS = [
  'Biology',
  'Chemistry',
  'Physics',
  'English',
  'Logical Reasoning',
] as const;

export const MDCAT_CHAPTERS_BY_SUBJECT: Record<string, string[]> = {
  Biology: [
    'Biodiversity & Acellular Life',
    'Bioenergetics',
    'Biological Molecules',
    'Cell Structure & Function',
    'Coordination & Control',
    'Diversity Among Animals',
    'Enzymes',
    'Evolution',
    'Gaseous Exchange & Respiration',
    'Immunity & Defense',
    'Nutrition & Digestion',
    'Reproduction',
    'Support & Movement',
    'Transport in Humans & Plants',
    'Variation & Genetics',
    'Biotechnology',
  ],
  Chemistry: [
    'Fundamental Concepts',
    'Atomic Structure',
    'Gases, Liquids & Solids',
    'Chemical Equilibrium',
    'Reaction Kinetics',
    'Thermochemistry',
    'Electrochemistry',
    'Chemical Bonding',
    's & p Block Elements',
    'Transition Elements',
    'Organic Chemistry Basics',
    'Hydrocarbons',
    'Alkyl Halides',
    'Alcohols & Phenols',
    'Aldehydes & Ketones',
    'Carboxylic Acids',
    'Macromolecules',
  ],
  Physics: [
    'Force & Motion',
    'Work & Energy',
    'Rotational & Circular Motion',
    'Waves & Sound',
    'Thermodynamics',
    'Electrostatics',
    'Current Electricity',
    'Electromagnetism',
    'Electromagnetic Induction',
    'Electronics',
    'Dawn of Modern Physics',
    'Atomic Spectra',
    'Nuclear Physics',
  ],
  English: [
    'Vocabulary & Synonyms',
    'Grammar & Tenses',
    'Sentence Correction',
    'Subject-Verb Agreement',
    'Prepositions & Articles',
    'Reading Comprehension',
    'Punctuation & Mechanics',
  ],
  'Logical Reasoning': [
    'Critical Thinking',
    'Letter & Symbol Series',
    'Logical Deduction',
    'Logical Problems',
    'Course of Action',
    'Cause & Effect',
  ],
};

export const RESOURCE_TYPES = [
  'Book',
  'Past Paper',
  'Notes',
  'Practice Set',
  'Study Guide',
] as const;

export const DEFAULT_CATEGORIES = [
  { name: 'Biology', description: 'MDCAT and FSc Biology textbooks, diagrams, and high-yield notes' },
  { name: 'Chemistry', description: 'Organic, inorganic, and physical chemistry preparation books' },
  { name: 'Physics', description: 'Conceptual physics guides, formula sheets, and numericals' },
  { name: 'English', description: 'Grammar, vocabulary, and comprehension practice materials' },
  { name: 'Logical Reasoning', description: 'Critical thinking and analytical reasoning drills' },
  { name: 'MDCAT Preparation', description: 'Full syllabus prep modules and mock test compendiums' },
  { name: 'Past Papers', description: 'Solved provincial and national MDCAT past papers' },
  { name: 'Practice Books', description: 'Topic-wise MCQ banks and timed practice workbooks' },
  { name: 'Other Study Materials', description: 'Schedules, syllabi, and general academic references' },
];

export interface BadgeTierInfo {
  name: string;
  minCount: number;
  subtitle: string;
  toneClass: string;
}

export const BADGE_TIERS: BadgeTierInfo[] = [
  {
    name: 'Emerald Laureate',
    minCount: 10,
    subtitle: '10+ approved contributions',
    toneClass: 'text-emerald-900 bg-emerald-100 border-emerald-300',
  },
  {
    name: 'Gold Mentor',
    minCount: 5,
    subtitle: '5+ approved contributions',
    toneClass: 'text-amber-900 bg-amber-100 border-amber-300',
  },
  {
    name: 'Silver Scholar',
    minCount: 3,
    subtitle: '3+ approved contributions',
    toneClass: 'text-slate-800 bg-slate-200 border-slate-300',
  },
  {
    name: 'Bronze Contributor',
    minCount: 1,
    subtitle: '1+ approved contribution',
    toneClass: 'text-orange-900 bg-orange-100 border-orange-300',
  },
];

export function computeBadgeForCount(approvedCount: number): string {
  for (const tier of BADGE_TIERS) {
    if (approvedCount >= tier.minCount) {
      return tier.name;
    }
  }
  return 'New Member';
}

export function getNextBadgeProgress(approvedCount: number): {
  currentBadge: string;
  nextBadge: string | null;
  remaining: number;
} {
  const currentBadge = computeBadgeForCount(approvedCount);
  const ascending = [...BADGE_TIERS].reverse();
  const next = ascending.find((t) => t.minCount > approvedCount);
  return {
    currentBadge,
    nextBadge: next ? next.name : null,
    remaining: next ? next.minCount - approvedCount : 0,
  };
}

export const SHARE_BADGE_TIERS: BadgeTierInfo[] = [
  {
    name: 'Blaze Champion',
    minCount: 10,
    subtitle: '10+ verified shares',
    toneClass: 'text-emerald-950 bg-emerald-100 border-emerald-400',
  },
  {
    name: 'MDCAT Ambassador',
    minCount: 5,
    subtitle: '5+ verified shares',
    toneClass: 'text-amber-900 bg-amber-100 border-amber-300',
  },
  {
    name: 'Library Promoter',
    minCount: 3,
    subtitle: '3+ verified shares',
    toneClass: 'text-slate-800 bg-slate-200 border-slate-300',
  },
  {
    name: 'Community Sharer',
    minCount: 1,
    subtitle: '1+ verified share',
    toneClass: 'text-orange-900 bg-orange-100 border-orange-300',
  },
];

export function computeShareBadgeForCount(shareCount: number): string {
  for (const tier of SHARE_BADGE_TIERS) {
    if (shareCount >= tier.minCount) {
      return tier.name;
    }
  }
  return 'New Sharer';
}

export function getNextShareBadgeProgress(shareCount: number): {
  currentBadge: string;
  nextBadge: string | null;
  remaining: number;
} {
  const currentBadge = computeShareBadgeForCount(shareCount);
  const ascending = [...SHARE_BADGE_TIERS].reverse();
  const next = ascending.find((t) => t.minCount > shareCount);
  return {
    currentBadge,
    nextBadge: next ? next.name : null,
    remaining: next ? next.minCount - shareCount : 0,
  };
}

export const PUBLIC_APP_URL =
  'https://ais-pre-5s3mwcjeyh5b43rreynmmt-790018863396.asia-southeast1.run.app';

export function getPublicAppOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    const { protocol, host, origin } = window.location;
    if (host.startsWith('ais-dev-')) {
      return `${protocol}//${host.replace(/^ais-dev-/, 'ais-pre-')}`;
    }
    return origin;
  }
  return PUBLIC_APP_URL;
}

export function buildShareUrl(uid: string, bookId?: string): string {
  const origin = getPublicAppOrigin();
  const pathname =
    typeof window !== 'undefined' && window.location?.pathname
      ? window.location.pathname
      : '/';
  const url = new URL(pathname, origin);
  if (uid && ID_PATTERN.test(uid)) {
    url.searchParams.set('ref', uid);
  }
  if (bookId && ID_PATTERN.test(bookId)) {
    url.searchParams.set('book', bookId);
  }
  return url.toString();
}

export function buildBookPortalUrl(bookId: string): string {
  const origin = getPublicAppOrigin();
  const pathname =
    typeof window !== 'undefined' && window.location?.pathname
      ? window.location.pathname
      : '/';
  const url = new URL(pathname, origin);
  if (bookId && ID_PATTERN.test(bookId)) {
    url.searchParams.set('book', bookId);
  }
  return url.toString();
}

export function buildExamPortalUrl(examId: string): string {
  const origin = getPublicAppOrigin();
  const pathname =
    typeof window !== 'undefined' && window.location?.pathname
      ? window.location.pathname
      : '/';
  const url = new URL(pathname, origin);
  if (examId && ID_PATTERN.test(examId)) {
    url.searchParams.set('exam', examId);
  }
  url.hash = 'exams';
  return url.toString();
}

export function buildMeritPortalUrl(listId?: string, uid?: string): string {
  const origin = getPublicAppOrigin();
  const pathname =
    typeof window !== 'undefined' && window.location?.pathname
      ? window.location.pathname
      : '/';
  const url = new URL(pathname, origin);
  if (listId && ID_PATTERN.test(listId)) {
    url.searchParams.set('meritList', listId);
  }
  if (uid && ID_PATTERN.test(uid)) {
    url.searchParams.set('ref', uid);
  }
  url.hash = 'merit-search';
  return url.toString();
}

export function buildWhatsAppShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message.trim())}`;
}

export function parsePortalDeepLink(
  rawUrl?: string
): { type: 'book' | 'exam' | 'merit'; id: string } | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  try {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : PUBLIC_APP_URL;
    const parsed = new URL(rawUrl.trim(), origin);
    const bookId = parsed.searchParams.get('book');
    if (bookId && ID_PATTERN.test(bookId)) {
      return { type: 'book', id: bookId };
    }
    const examId = parsed.searchParams.get('exam');
    if (examId && ID_PATTERN.test(examId)) {
      return { type: 'exam', id: examId };
    }
    const meritId = parsed.searchParams.get('meritList');
    if (meritId && ID_PATTERN.test(meritId)) {
      return { type: 'merit', id: meritId };
    }
    return null;
  } catch {
    return null;
  }
}

export function buildShareMessage(
  shareUrl: string,
  title?: string,
  subject?: string,
  introOverride?: string
): string {
  if (title) {
    const subjLabel = subject ? ` (${subject})` : '';
    return `${title}${subjLabel}\nHaseeb's Digital Library — MDCAT BLAZE\n${shareUrl}`;
  }
  if (introOverride?.trim()) {
    return `${introOverride.trim()}\n${shareUrl}`;
  }
  return `Join me on Haseeb's Digital Library (MDCAT BLAZE) — Free MDCAT books, past papers, mock exams & Smart Merit Search:\n${shareUrl}`;
}

export function sanitizeText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function generateSafeId(prefix = 'res'): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 12);
  const timestampPart = Date.now().toString(36);
  const raw = `${prefix}_${timestampPart}_${randomPart}`.replace(/[^a-zA-Z0-9_-]/g, '');
  return raw.slice(0, FIELD_LIMITS.id.max);
}

export function extractGoogleDriveFileId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (!parsed.hostname.includes('drive.google.com')) return null;
    const matchPath = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (matchPath && matchPath[1]) return matchPath[1];
    const idParam = parsed.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]+$/.test(idParam)) return idParam;
    return null;
  } catch {
    return null;
  }
}

export function validateExternalPdfUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return 'Please enter a valid PDF or Google Drive URL.';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return 'URL must start with https:// or http://';
    }
    if (trimmed.length > FIELD_LIMITS.book.urlMax) {
      return 'URL is too long (maximum 2000 characters).';
    }
    return null;
  } catch {
    return 'Please enter a valid web link (for example, https://drive.google.com/...).';
  }
}

export function getExternalPreviewUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const driveId = extractGoogleDriveFileId(trimmed);
  if (driveId) {
    return `https://drive.google.com/file/d/${driveId}/preview`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname === 'docs.google.com') {
      const docMatch = parsed.pathname.match(/\/(document|spreadsheets|presentation)\/d\/([a-zA-Z0-9_-]+)/);
      if (docMatch) {
        return `https://docs.google.com/${docMatch[1]}/d/${docMatch[2]}/preview`;
      }
    }
    if (parsed.hostname.includes('drive.google.com') && /\/folders\/([a-zA-Z0-9_-]+)/.test(parsed.pathname)) {
      const folderMatch = parsed.pathname.match(/\/folders\/([a-zA-Z0-9_-]+)/);
      if (folderMatch) {
        return `https://drive.google.com/embeddedfolderview?id=${folderMatch[1]}#list`;
      }
    }
  } catch {
    // ignore malformed URL and fallback to Google viewer
  }
  return `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(trimmed)}`;
}

export function getExternalDownloadUrl(rawUrl: string): string {
  const driveId = extractGoogleDriveFileId(rawUrl);
  if (driveId) {
    return `https://drive.google.com/uc?export=download&id=${driveId}`;
  }
  return rawUrl;
}

export const MAX_BULK_PDF_FILES = 5;

export function validatePdfFile(file: File): string | null {
  const isPdfMime = file.type === 'application/pdf';
  const isPdfExt = file.name.toLowerCase().endsWith('.pdf');
  if (!isPdfMime && !isPdfExt) {
    return `"${file.name}" is not a valid PDF file. Only .pdf documents are allowed.`;
  }
  if (file.size <= 0) {
    return `"${file.name}" is empty.`;
  }
  return null;
}

/**
 * Inspects only the first 16 bytes of the file using Blob.slice() (near-zero RAM)
 * to confirm a genuine %PDF- signature and reject corrupted or renamed files.
 */
export async function validatePdfSignature(file: File): Promise<string | null> {
  try {
    const headerSlice = file.slice(0, 16);
    const buffer = await headerSlice.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    // Allow optional UTF-8 BOM or leading whitespace before %PDF-
    let offset = 0;
    if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      offset = 3;
    }
    while (
      offset < bytes.length &&
      (bytes[offset] === 0x20 || bytes[offset] === 0x09 || bytes[offset] === 0x0d || bytes[offset] === 0x0a)
    ) {
      offset += 1;
    }
    // Check %PDF- (0x25 0x50 0x44 0x46 0x2D)
    const isPdfHeader =
      offset + 5 <= bytes.length &&
      bytes[offset] === 0x25 &&
      bytes[offset + 1] === 0x50 &&
      bytes[offset + 2] === 0x44 &&
      bytes[offset + 3] === 0x46 &&
      bytes[offset + 4] === 0x2d;

    if (!isPdfHeader) {
      return `"${file.name}" does not have a valid PDF file header (%PDF-) and may be corrupted or misnamed.`;
    }
    return null;
  } catch {
    return `Could not read "${file.name}" from device storage. Please re-select the file.`;
  }
}

export function validateCoverImageFile(file: File): string | null {
  const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  const lower = file.name.toLowerCase();
  const hasAllowedExt =
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.png') ||
    lower.endsWith('.webp');
  if (!allowedTypes.includes(file.type) && !hasAllowedExt) {
    return `"${file.name}" must be a JPG, PNG, or WebP cover image.`;
  }
  if (file.size > FIELD_LIMITS.book.maxCoverBytes) {
    return `"${file.name}" exceeds the 10 MB cover image limit.`;
  }
  return null;
}

export function validateCoverImageUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:image/')) {
    if (trimmed.length > FIELD_LIMITS.book.coverUrlMax) {
      return 'Compressed cover image is too large. Please choose a smaller image.';
    }
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return 'Cover image URL must start with https:// or http://';
    }
    if (trimmed.length > FIELD_LIMITS.book.urlMax) {
      return 'Cover image URL is too long (maximum 2000 characters).';
    }
    return null;
  } catch {
    return 'Please enter a valid cover image URL (e.g., https://.../cover.jpg).';
  }
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return 'Document';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatUploadSpeed(bytesPerSecond?: number): string {
  if (!bytesPerSecond || bytesPerSecond <= 0) return 'Connecting...';
  if (bytesPerSecond < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytesPerSecond / 1024))} KB/s`;
  }
  return `${(bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s`;
}

export function formatTimestamp(ts: Timestamp | null | undefined): string {
  if (!ts) return 'Just now';
  try {
    const date = ts.toDate();
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return 'Recent';
  }
}

export function formatTimestampWithTime(ts: Timestamp | null | undefined): string {
  if (!ts) return 'Just now';
  try {
    const date = ts.toDate();
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Recent';
  }
}

export function titleFromFilename(filename: string): string {
  return filename
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, FIELD_LIMITS.book.titleMax);
}

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYesterdayDateKey(date = new Date()): string {
  const prev = new Date(date);
  prev.setDate(prev.getDate() - 1);
  return getLocalDateKey(prev);
}

export function formatTimerClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatStudyDuration(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  if (safe < 60) return `${safe} min`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function playStudyChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.38);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.4);
    });
  } catch {
    // Ignore audio context restrictions when browser blocks autoplay
  }
}

export const COMMUNITY_SUBJECTS = [
  'MDCAT Prep',
  'Biology',
  'Chemistry',
  'Physics',
  'English',
  'Logical Reasoning',
  'MBBS',
  'General',
] as const;

export const STUDY_TRACKS = [
  'MDCAT Aspirant',
  'MBBS Student',
  'FSc Pre-Medical',
  'Academic Mentor',
] as const;

export const COMMUNITY_AVATAR_ICONS = [
  { id: 'stethoscope', label: 'Stethoscope' },
  { id: 'microscope', label: 'Microscope' },
  { id: 'dna', label: 'Genetics / DNA' },
  { id: 'brain', label: 'Neuroscience' },
  { id: 'heart', label: 'Cardiology' },
  { id: 'flask', label: 'Chemistry' },
  { id: 'book', label: 'Scholar' },
  { id: 'atom', label: 'Physics' },
  { id: 'graduation', label: 'Graduate' },
  { id: 'award', label: 'Achiever' },
  { id: 'sparkles', label: 'Blaze Star' },
  { id: 'compass', label: 'Explorer' },
] as const;

export const COMMUNITY_AVATAR_COLORS = [
  { id: 'emerald', label: 'Emerald', bgClass: 'bg-emerald-800 text-white' },
  { id: 'teal', label: 'Teal', bgClass: 'bg-teal-700 text-white' },
  { id: 'amber', label: 'Gold', bgClass: 'bg-amber-600 text-white' },
  { id: 'sky', label: 'Medical Blue', bgClass: 'bg-sky-700 text-white' },
  { id: 'indigo', label: 'Indigo', bgClass: 'bg-indigo-700 text-white' },
  { id: 'rose', label: 'Crimson', bgClass: 'bg-rose-700 text-white' },
  { id: 'violet', label: 'Violet', bgClass: 'bg-violet-700 text-white' },
  { id: 'slate', label: 'Obsidian', bgClass: 'bg-slate-800 text-white' },
] as const;

export const DEFAULT_STUDY_ROOMS = [
  {
    id: 'room_general',
    title: 'MDCAT General Lounge',
    subject: 'MDCAT Prep',
    description: 'Daily prep check-ins, study strategy, and peer support',
  },
  {
    id: 'room_biology',
    title: 'Biology Discussion',
    subject: 'Biology',
    description: 'Botany, zoology, human physiology, and diagrams',
  },
  {
    id: 'room_chemistry',
    title: 'Chemistry Study Room',
    subject: 'Chemistry',
    description: 'Organic mechanisms, stoichiometry, and equations',
  },
  {
    id: 'room_physics',
    title: 'Physics & Numericals',
    subject: 'Physics',
    description: 'Formulas, conceptual MCQs, and problem solving',
  },
  {
    id: 'room_english_lr',
    title: 'English & Logical Reasoning',
    subject: 'English',
    description: 'Vocabulary, grammar drills, and critical reasoning',
  },
  {
    id: 'room_mbbs',
    title: 'MBBS & Clinical Corner',
    subject: 'MBBS',
    description: 'Anatomy, clinical years, and senior guidance',
  },
] as const;

export const REPORT_REASONS = [
  'Spam / Promotion',
  'Inappropriate Content',
  'Misleading Information',
  'Harassment',
] as const;

export function isLowMemoryDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  return isMobile || (typeof mem === 'number' && mem <= 4);
}

export function inferMimeTypeFromFile(file: File, fallbackFolder = ''): string {
  if (file.type && file.type !== 'application/octet-stream') {
    return file.type;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.m4a')) return 'audio/mp4';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.ogg') || lower.endsWith('.opus')) return 'audio/ogg';
  if (lower.endsWith('.aac')) return 'audio/aac';
  if (lower.endsWith('.3gp')) return 'audio/3gpp';
  if (lower.endsWith('.amr')) return 'audio/amr';
  if (lower.endsWith('.flac')) return 'audio/flac';
  if (lower.endsWith('.mp4') || lower.endsWith('.m4v')) return 'video/mp4';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.webm')) {
    return fallbackFolder.includes('voice') || lower.includes('voice') ? 'audio/webm' : 'video/webm';
  }
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.txt') || lower.endsWith('.md')) return 'text/plain';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.doc')) return 'application/msword';
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (lower.endsWith('.ppt')) return 'application/vnd.ms-powerpoint';
  if (lower.endsWith('.pptx')) {
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  }
  if (lower.endsWith('.xls')) return 'application/vnd.ms-excel';
  if (lower.endsWith('.xlsx')) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (lower.endsWith('.rtf')) return 'application/rtf';
  if (fallbackFolder.includes('covers') || fallbackFolder.includes('avatars')) return 'image/jpeg';
  return 'application/pdf';
}

export function detectCommunityMediaKind(
  file: File
): 'image' | 'voice' | 'video' | 'document' | null {
  const type = (file.type || '').toLowerCase();
  const name = file.name.toLowerCase();
  if (
    type.startsWith('image/') ||
    /\.(jpe?g|png|webp|gif)$/i.test(name)
  ) {
    return 'image';
  }
  if (
    type.startsWith('audio/') ||
    /\.(webm|mp3|wav|m4a|ogg|aac|3gp|amr|opus|flac)$/i.test(name)
  ) {
    return 'voice';
  }
  if (
    type.startsWith('video/') ||
    /\.(mp4|webm|mov|m4v)$/i.test(name)
  ) {
    return 'video';
  }
  if (
    type === 'application/pdf' ||
    type.startsWith('text/') ||
    type.includes('word') ||
    type.includes('document') ||
    type.includes('presentation') ||
    type.includes('spreadsheet') ||
    type.includes('rtf') ||
    /\.(pdf|docx?|pptx?|xlsx?|txt|md|csv|rtf)$/i.test(name)
  ) {
    return 'document';
  }
  return null;
}

export function validateCommunityMediaFile(
  file: File,
  expectedKind?: 'image' | 'voice' | 'video' | 'document'
): { validKind: 'image' | 'voice' | 'video' | 'document' | null; error: string | null } {
  const detected = detectCommunityMediaKind(file);
  if (!detected) {
    return {
      validKind: null,
      error: `"${file.name}" is not a supported photo, voice audio, or study document format.`,
    };
  }
  if (detected === 'video') {
    return {
      validKind: null,
      error:
        'Direct video file uploads are disabled. Please share a YouTube or Google Drive link instead.',
    };
  }
  if (expectedKind && detected !== expectedKind) {
    return {
      validKind: null,
      error: `Please select a valid ${expectedKind === 'voice' ? 'audio/voice' : expectedKind} file.`,
    };
  }
  if (file.size <= 0) {
    return { validKind: null, error: `"${file.name}" appears to be empty.` };
  }
  return { validKind: detected, error: null };
}

export function createDeterministicDmThreadId(uidA: string, uidB: string): string {
  const sorted = [uidA, uidB].sort((a, b) => a.localeCompare(b));
  return `dm_${sorted[0]}_${sorted[1]}`.slice(0, FIELD_LIMITS.id.max);
}

export function formatRelativeTime(ts: Timestamp | null | undefined): string {
  if (!ts) return 'Just now';
  try {
    const ms = ts.toMillis();
    const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (diffSec < 45) return 'Just now';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
    return ts.toDate().toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return 'Recent';
  }
}

// ============================================================================
// RBAC 19 PERMISSIONS & EXTERNAL SHORT VIDEO PLATFORM DETECTION
// ============================================================================

export interface AdminPermissionDefinition {
  key: import('../types/library').AdminPermissionKey;
  label: string;
  description: string;
  group: 'Students & Profiles' | 'Statuses & Community' | 'Academics & Exams' | 'Analytics & Safety';
}

export const ADMIN_PERMISSION_DEFINITIONS: AdminPermissionDefinition[] = [
  {
    key: 'manageStudents',
    label: 'Student Management',
    description: 'View registered student directory and moderate student account listings.',
    group: 'Students & Profiles',
  },
  {
    key: 'viewStudentProfiles',
    label: 'View Student Profiles',
    description: 'Inspect student profiles, bios, followers, and education metadata.',
    group: 'Students & Profiles',
  },
  {
    key: 'manageProfileVisibility',
    label: 'Control Student Profile Visibility',
    description: 'Allow or hide classmate profiles across the community so students stay private or visible.',
    group: 'Students & Profiles',
  },
  {
    key: 'manageCallPermissions',
    label: 'Authorize Live Calling Pairs',
    description: 'Select which pairs of users are permitted to initiate live audio calls with each other.',
    group: 'Students & Profiles',
  },
  {
    key: 'hostVoiceLectures',
    label: 'Host Live Voice Lectures',
    description: 'Start, broadcast, and end real-time live audio lectures for students.',
    group: 'Academics & Exams',
  },
  {
    key: 'publishGlobalStatuses',
    label: 'Publish Global Statuses',
    description: 'Broadcast official 24-hour global statuses notifying every registered student.',
    group: 'Statuses & Community',
  },
  {
    key: 'moderateStatuses',
    label: 'Delete & Moderate Statuses',
    description: 'Delete or moderate any student 24-hour status across the community.',
    group: 'Statuses & Community',
  },
  {
    key: 'viewStatusAnalytics',
    label: 'View Status Viewers & Analytics',
    description: 'See exact viewer names and view timestamps for student statuses.',
    group: 'Statuses & Community',
  },
  {
    key: 'manageStatusComments',
    label: 'Manage Status & Short Comments',
    description: 'Moderate or remove comments and replies under statuses and short videos.',
    group: 'Statuses & Community',
  },
  {
    key: 'manageStudentPosts',
    label: 'Manage Student Posts',
    description: 'Pin, edit, or delete student posts, polls, quizzes, and replies.',
    group: 'Statuses & Community',
  },
  {
    key: 'moderateExternalLinks',
    label: 'Moderate External Links',
    description: 'Inspect and moderate external YouTube, Drive, TikTok, Instagram, and Facebook links.',
    group: 'Statuses & Community',
  },
  {
    key: 'manageShortVideos',
    label: 'Manage MDCAT Short Videos',
    description: 'Approve, reject, or remove MDCAT Shorts and external short video links.',
    group: 'Statuses & Community',
  },
  {
    key: 'manageMockTests',
    label: 'Manage Mock Tests & Practice MCQs',
    description: 'Create, generate via AI/Drive, edit, publish, and delete Mock Tests & Practice MCQs.',
    group: 'Academics & Exams',
  },
  {
    key: 'manageFlashcards',
    label: 'Manage Smart Flashcards',
    description: 'Create, edit, bulk-upload, and delete chapter-wise spaced-repetition flashcards.',
    group: 'Academics & Exams',
  },
  {
    key: 'manageDoubts',
    label: 'Manage Doubt-Solving Queue',
    description: 'Review student academic doubts, post teacher replies with images, assign, and resolve.',
    group: 'Academics & Exams',
  },
  {
    key: 'manageLibrary',
    label: 'Manage Books, Categories & Contributions',
    description: 'Upload books, edit categories, and approve/reject student library contributions.',
    group: 'Academics & Exams',
  },
  {
    key: 'manageCertificates',
    label: 'Manage & Verify Certificates',
    description: 'Inspect issued achievement certificates and revoke or restore authenticity.',
    group: 'Academics & Exams',
  },
  {
    key: 'viewTestResults',
    label: 'View Student Test Results',
    description: 'Inspect student mock test attempts, subject breakdowns, and score history.',
    group: 'Academics & Exams',
  },
  {
    key: 'manageLeaderboards',
    label: 'Manage Leaderboards',
    description: 'Edit display names or hide/restore student names on leaderboards without altering marks.',
    group: 'Academics & Exams',
  },
  {
    key: 'viewAnalytics',
    label: 'View Platform Analytics',
    description: 'Access platform activity logs, contributor counts, weakness insights, and share statistics.',
    group: 'Analytics & Safety',
  },
  {
    key: 'manageAnnouncements',
    label: 'Manage Announcements & Videos',
    description: 'Create, edit, publish, and delete official academic announcements and video updates.',
    group: 'Analytics & Safety',
  },
  {
    key: 'moderateReports',
    label: 'Moderate Reports, Tickets & Safety',
    description: 'Resolve community reports, answer support tickets, and review AI safety alerts.',
    group: 'Analytics & Safety',
  },
  {
    key: 'manageMeritLists',
    label: 'Manage Merit Lists & Converter',
    description: 'Import, convert via AI, validate, edit, version, and publish official merit lists.',
    group: 'Academics & Exams',
  },
];

export function createEmptyPermissionsMap(): import('../types/library').AdminPermissionsMap {
  return {
    manageStudents: false,
    viewStudentProfiles: false,
    manageProfileVisibility: false,
    manageCallPermissions: false,
    hostVoiceLectures: false,
    publishGlobalStatuses: false,
    moderateStatuses: false,
    viewStatusAnalytics: false,
    manageStatusComments: false,
    manageStudentPosts: false,
    moderateExternalLinks: false,
    manageShortVideos: false,
    manageMockTests: false,
    manageFlashcards: false,
    manageDoubts: false,
    manageLibrary: false,
    manageCertificates: false,
    viewTestResults: false,
    manageLeaderboards: false,
    viewAnalytics: false,
    manageAnnouncements: false,
    moderateReports: false,
    manageMeritLists: false,
  };
}

export function createFullPermissionsMap(): import('../types/library').AdminPermissionsMap {
  return {
    manageStudents: true,
    viewStudentProfiles: true,
    manageProfileVisibility: true,
    manageCallPermissions: true,
    hostVoiceLectures: true,
    publishGlobalStatuses: true,
    moderateStatuses: true,
    viewStatusAnalytics: true,
    manageStatusComments: true,
    manageStudentPosts: true,
    moderateExternalLinks: true,
    manageShortVideos: true,
    manageMockTests: true,
    manageFlashcards: true,
    manageDoubts: true,
    manageLibrary: true,
    manageCertificates: true,
    viewTestResults: true,
    manageLeaderboards: true,
    viewAnalytics: true,
    manageAnnouncements: true,
    moderateReports: true,
    manageMeritLists: true,
  };
}

export const MERIT_CLASSIFICATION_LABELS: Record<
  import('../types/library').MeritListClassification,
  string
> = {
  overall: 'Overall Merit List',
  provisional: 'Provisional Merit List',
  final: 'Final Merit List',
  college_wise: 'College-Wise Selection List',
  open_merit: 'Open Merit List',
  reserved_seat: 'Reserved-Seat Merit List',
  waiting: 'Waiting List',
  university_admission: 'University Admission List',
  scholarship: 'Scholarship Merit List',
  institution_specific: 'Institution-Specific Selection List',
};

export function maskCnicDisplay(raw: string): { masked: string; last4: string } {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 7) return { masked: '', last4: '' };
  const last4 = digits.slice(-4);
  if (digits.length === 13) {
    return {
      masked: `${digits.slice(0, 5)}-*******-${digits.slice(12)}`,
      last4,
    };
  }
  return {
    masked: `****-****-${last4}`,
    last4,
  };
}

export function isLikelyOfficialMeritDomain(rawUrl: string): {
  domain: string;
  officialDomain: boolean;
  institutionGuess: string;
} {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const officialPatterns: Array<{ pattern: RegExp; name: string }> = [
      { pattern: /(^|\.)uhs\.edu\.pk$/, name: 'University of Health Sciences (UHS Lahore)' },
      { pattern: /(^|\.)pmdc\.pk$/, name: 'Pakistan Medical & Dental Council (PMDC)' },
      { pattern: /(^|\.)kmu\.edu\.pk$/, name: 'Khyber Medical University (KMU)' },
      { pattern: /(^|\.)duhs\.edu\.pk$/, name: 'Dow University of Health Sciences (DUHS)' },
      { pattern: /(^|\.)jsmu\.edu\.pk$/, name: 'Jinnah Sindh Medical University (JSMU)' },
      { pattern: /(^|\.)lumhs\.edu\.pk$/, name: 'LUMHS Jamshoro' },
      { pattern: /(^|\.)szabmu\.edu\.pk$/, name: 'SZABMU Islamabad' },
      { pattern: /(^|\.)nums\.edu\.pk$|(^|\.)numspak\.edu\.pk$/, name: 'National University of Medical Sciences (NUMS)' },
      { pattern: /(^|\.)etea\.edu\.pk$/, name: 'ETEA Khyber Pakhtunkhwa' },
      { pattern: /(^|\.)hec\.gov\.pk$/, name: 'Higher Education Commission (HEC)' },
      { pattern: /(^|\.)edu\.pk$/, name: 'Official .edu.pk Academic Institution' },
      { pattern: /(^|\.)gov\.pk$/, name: 'Official .gov.pk Portal' },
    ];
    for (const item of officialPatterns) {
      if (item.pattern.test(host)) {
        return { domain: host, officialDomain: true, institutionGuess: item.name };
      }
    }
    return { domain: host, officialDomain: false, institutionGuess: host };
  } catch {
    return { domain: '', officialDomain: false, institutionGuess: '' };
  }
}

export interface DetectedShortVideoInfo {
  platform: import('../types/library').ShortVideoPlatform;
  platformLabel: string;
  embedUrl: string | null;
  canonicalUrl: string;
  thumbnailUrl: string | null;
}

export function detectShortMediaPlatform(rawUrl: string): DetectedShortVideoInfo | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();

    // YouTube / YouTube Shorts
    if (
      host === 'youtu.be' ||
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      let videoId = '';
      if (host === 'youtu.be') {
        videoId = parsed.pathname.slice(1).split('/')[0] || '';
      } else if (parsed.searchParams.get('v')) {
        videoId = parsed.searchParams.get('v') || '';
      } else {
        const m = parsed.pathname.match(/\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{6,})/);
        if (m) videoId = m[1];
      }
      if (!/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) return null;
      return {
        platform: 'youtube',
        platformLabel: 'YouTube Shorts',
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
        canonicalUrl: trimmed,
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      };
    }

    // TikTok
    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
      const m = parsed.pathname.match(/\/video\/(\d+)/);
      const vidId = m?.[1] || '';
      return {
        platform: 'tiktok',
        platformLabel: 'TikTok',
        embedUrl: vidId ? `https://www.tiktok.com/embed/v2/${vidId}` : null,
        canonicalUrl: trimmed,
        thumbnailUrl: null,
      };
    }

    // Instagram Reels / Posts
    if (host === 'instagram.com' || host === 'instagr.am' || host.endsWith('.instagram.com')) {
      const m = parsed.pathname.match(/\/(reel|reels|p|tv)\/([a-zA-Z0-9_-]+)/);
      if (!m) return null;
      const kind = m[1] === 'reels' ? 'reel' : m[1];
      const code = m[2];
      return {
        platform: 'instagram',
        platformLabel: 'Instagram Reels',
        embedUrl: `https://www.instagram.com/${kind}/${code}/embed`,
        canonicalUrl: trimmed,
        thumbnailUrl: null,
      };
    }

    // Facebook Reels / Watch / Videos
    if (
      host === 'facebook.com' ||
      host === 'm.facebook.com' ||
      host === 'fb.watch' ||
      host.endsWith('.facebook.com')
    ) {
      return {
        platform: 'facebook',
        platformLabel: 'Facebook Reels',
        embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(trimmed)}&show_text=false`,
        canonicalUrl: trimmed,
        thumbnailUrl: null,
      };
    }

    return null;
  } catch {
    return null;
  }
}

