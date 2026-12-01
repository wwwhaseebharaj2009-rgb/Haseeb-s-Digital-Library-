import crypto from 'node:crypto';
import type { Request } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import * as mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import type {
  MeritCandidateRecord,
  MeritImportSummary,
  MeritListClassification,
  MeritSourceType,
  MeritVerificationStatus,
} from './src/types/library.ts';

const FIREBASE_PROJECT_ID = 'prefab-cortex-891ww';
const FIRESTORE_DATABASE_ID = 'ai-studio-74ecbb71-0bbc-4ccd-bdbb-b03935ca3241';
const SUPER_OWNER_EMAIL = 'www.haseebharaj2009@gmail.com';
const GEMINI_MODEL = 'gemini-4-hydrogen';
const GEMINI_FALLBACK_MODEL = 'gemini-3.1-flash-lite';

export interface VerifiedCaller {
  uid: string;
  email: string;
  isOwner: boolean;
  isAuthorizedAdmin: boolean;
  displayName: string;
}

export interface PageChunkInput {
  pageNumber: number;
  text: string;
  imageBase64?: string;
  imageMimeType?: string;
}

export interface MeritConversionRequestInput {
  sourceType?: MeritSourceType;
  url?: string;
  pastedText?: string;
  filename?: string;
  mimeType?: string;
  fileBuffer?: Buffer;
  pageChunks?: PageChunkInput[];
  titleHint?: string;
  institutionHint?: string;
  sessionHint?: string;
  listId?: string;
  userId: string;
}

export interface MeritConversionResult {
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

export function maskAndHashCnic(raw: string): {
  cnicMasked: string;
  cnicLast4: string;
  cnicHash: string;
} {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length < 7) {
    return { cnicMasked: '', cnicLast4: '', cnicHash: '' };
  }
  const cnicLast4 = digits.slice(-4);
  const cnicMasked =
    digits.length === 13
      ? `${digits.slice(0, 5)}-*******-${digits.slice(12)}`
      : `****-****-${cnicLast4}`;
  const cnicHash = crypto
    .createHash('sha256')
    .update(`mdcat_blaze_cnic_salt_v1:${digits}`)
    .digest('hex')
    .slice(0, 32);
  return { cnicMasked, cnicLast4, cnicHash };
}

export function verifyDomainAuthority(rawUrl: string): {
  domain: string;
  officialDomainVerified: boolean;
  verificationStatus: MeritVerificationStatus;
  verificationNote: string;
  institutionGuess: string;
} {
  if (!rawUrl || !rawUrl.trim()) {
    return {
      domain: '',
      officialDomainVerified: false,
      verificationStatus: 'manual_upload',
      verificationNote:
        'Uploaded manually by administrator. Verify against official university portal before marking Verified.',
      institutionGuess: '',
    };
  }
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
      {
        pattern: /(^|\.)nums\.edu\.pk$|(^|\.)numspak\.edu\.pk$/,
        name: 'National University of Medical Sciences (NUMS)',
      },
      { pattern: /(^|\.)etea\.edu\.pk$/, name: 'ETEA Khyber Pakhtunkhwa' },
      { pattern: /(^|\.)hec\.gov\.pk$/, name: 'Higher Education Commission (HEC)' },
      { pattern: /(^|\.)edu\.pk$/, name: 'Official Pakistani Academic Institution (.edu.pk)' },
      { pattern: /(^|\.)gov\.pk$/, name: 'Official Government Portal (.gov.pk)' },
    ];
    for (const item of officialPatterns) {
      if (item.pattern.test(host)) {
        return {
          domain: host,
          officialDomainVerified: true,
          verificationStatus: 'official_domain_unconfirmed',
          verificationNote: `Fetched from recognized official domain (${host}). Confirm list authenticity before publishing.`,
          institutionGuess: item.name,
        };
      }
    }
    return {
      domain: host,
      officialDomainVerified: false,
      verificationStatus: 'unofficial_source',
      verificationNote: `External non-.edu/.gov domain (${host}). Do not label as officially verified without manual confirmation.`,
      institutionGuess: host,
    };
  } catch {
    return {
      domain: '',
      officialDomainVerified: false,
      verificationStatus: 'manual_upload',
      verificationNote: 'Manual or unparsed source.',
      institutionGuess: '',
    };
  }
}

export function detectClassification(textSample: string, filenameOrTitle = ''): MeritListClassification {
  // Prioritize document title and first ~600 chars of header block before scanning deeper rows
  const headerSlice = `${filenameOrTitle}\n${textSample.slice(0, 600)}`.toLowerCase();
  if (/\bwaiting\s*list\b|\bwaitlist\b/.test(headerSlice)) return 'waiting';
  if (/\bprovisional\b/.test(headerSlice)) return 'provisional';
  if (/\bfinal\s*(merit|selection)?\s*list\b/.test(headerSlice)) return 'final';
  if (/\breserved\b|\bquota\b/.test(headerSlice)) return 'reserved_seat';
  if (/\bcollege[\s-]*wise\b|\bselection\s*list\b/.test(headerSlice)) return 'college_wise';
  if (/\bopen\s*merit\b/.test(headerSlice)) return 'open_merit';

  const combined = `${filenameOrTitle}\n${textSample.slice(0, 3000)}`.toLowerCase();
  if (/\bwaiting\s*list\b|\bwaitlist\b/.test(combined)) return 'waiting';
  if (/\breserved\b|\bquota\b|\bdisabled\b|\boverseas\b|\breciprocal\b|\bminorities\b|\bunderdeveloped\b/.test(combined)) {
    return 'reserved_seat';
  }
  if (/\bcollege[\s-]*wise\b|\bselection\s*list\b|\ballocated\s*college\b/.test(combined)) {
    return 'college_wise';
  }
  if (/\bprovisional\b/.test(combined)) return 'provisional';
  if (/\bfinal\s*(merit|selection)?\s*list\b/.test(combined)) return 'final';
  if (/\bopen\s*merit\b/.test(combined)) return 'open_merit';
  if (/\bscholarship\b|\bmerit\s*award\b|\bpeef\b|\behsaas\b|\bhonhaar\b/.test(combined)) {
    return 'scholarship';
  }
  if (/\buniversity\s*admission\b|\bentry\s*test\b|\badmission\s*list\b/.test(combined)) {
    return 'university_admission';
  }
  if (/\boverall\b|\bconsolidated\b|\bcombined\s*merit\b/.test(combined)) return 'overall';
  return 'institution_specific';
}

export function inferAcademicSession(textSample: string, fallback = ''): string {
  if (fallback.trim()) return fallback.trim().slice(0, 60);
  const rangeMatch = textSample.match(/\b(20\d{2}\s*[-–/]\s*(?:20)?\d{2})\b/);
  if (rangeMatch) return rangeMatch[1].replace(/\s+/g, '').replace('–', '-');
  const singleMatch = textSample.match(/\b(20\d{2})\b/);
  if (singleMatch) return singleMatch[1];
  return String(new Date().getFullYear());
}

export function inferInstitutionName(textSample: string, domainGuess: string, fallback = ''): string {
  if (fallback.trim()) return fallback.trim().slice(0, 180);
  if (/\buniversity of health sciences\b|\buhs\b/i.test(textSample)) {
    return 'University of Health Sciences (UHS Lahore)';
  }
  if (/\bkhyber medical university\b|\bkmu\b/i.test(textSample)) {
    return 'Khyber Medical University (KMU)';
  }
  if (/\bdow university\b|\bduhs\b/i.test(textSample)) {
    return 'Dow University of Health Sciences (DUHS)';
  }
  if (/\bnums\b|\bnational university of medical sciences\b/i.test(textSample)) {
    return 'National University of Medical Sciences (NUMS)';
  }
  if (/\bszabmu\b|\bshaheed zulfiqar ali bhutto medical university\b/i.test(textSample)) {
    return 'SZABMU Islamabad';
  }
  if (/\bpmdc\b|\bpakistan medical\b/i.test(textSample)) {
    return 'Pakistan Medical & Dental Council (PMDC)';
  }
  if (domainGuess) return domainGuess;
  return 'Medical Admissions Authority';
}

export function resolveGoogleDriveDownloadUrl(rawUrl: string): { isDrive: boolean; directUrl: string; sheetExportUrl?: string } {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();
    if (host.includes('drive.google.com')) {
      const m = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      const id = m?.[1] || parsed.searchParams.get('id') || '';
      if (id) {
        return {
          isDrive: true,
          directUrl: `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`,
        };
      }
    }
    if (host.includes('docs.google.com')) {
      const sheetMatch = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
      if (sheetMatch?.[1]) {
        return {
          isDrive: true,
          directUrl: `https://docs.google.com/spreadsheets/d/${sheetMatch[1]}/export?format=xlsx`,
          sheetExportUrl: `https://docs.google.com/spreadsheets/d/${sheetMatch[1]}/export?format=csv`,
        };
      }
      const docMatch = parsed.pathname.match(/\/document\/d\/([a-zA-Z0-9_-]+)/);
      if (docMatch?.[1]) {
        return {
          isDrive: true,
          directUrl: `https://docs.google.com/document/d/${docMatch[1]}/export?format=txt`,
        };
      }
    }
  } catch {
    // ignore
  }
  return { isDrive: false, directUrl: rawUrl };
}

export function detectSourceTypeFromInput(input: {
  sourceType?: MeritSourceType;
  url?: string;
  filename?: string;
  mimeType?: string;
  pastedText?: string;
}): MeritSourceType {
  if (input.sourceType) return input.sourceType;
  const filename = (input.filename || '').toLowerCase();
  const mime = (input.mimeType || '').toLowerCase();
  if (filename.endsWith('.pdf') || mime === 'application/pdf') return 'pdf';
  if (filename.endsWith('.xlsx') || filename.endsWith('.xls') || mime.includes('spreadsheet') || mime.includes('ms-excel')) {
    return 'xlsx';
  }
  if (filename.endsWith('.csv') || mime === 'text/csv') return 'csv';
  if (filename.endsWith('.docx') || mime.includes('wordprocessingml')) return 'docx';
  if (/\.(png|jpe?g|webp|gif|bmp|tiff?)$/.test(filename) || mime.startsWith('image/')) return 'image';
  if (input.url && input.url.trim()) {
    const cleanUrl = input.url.trim().toLowerCase();
    if (cleanUrl.includes('drive.google.com') || cleanUrl.includes('docs.google.com')) {
      return 'gdrive';
    }
    if (cleanUrl.split('?')[0].endsWith('.pdf')) return 'direct_pdf_url';
    if (cleanUrl.split('?')[0].endsWith('.xlsx') || cleanUrl.split('?')[0].endsWith('.xls')) return 'xlsx';
    if (cleanUrl.split('?')[0].endsWith('.csv')) return 'csv';
    if (cleanUrl.split('?')[0].endsWith('.docx')) return 'docx';
    return 'url';
  }
  return 'text';
}

export async function extractTextPagesFromPdfBuffer(pdfBuffer: Buffer): Promise<{
  pages: PageChunkInput[];
  totalPages: number;
}> {
  const data = new Uint8Array(pdfBuffer);
  const loadingTask = pdfjsLib.getDocument({
    data,
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });
  const pdfDoc = await loadingTask.promise;
  const totalPages = pdfDoc.numPages;
  const pages: PageChunkInput[] = [];

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const content = await page.getTextContent();
    // Group text items by vertical coordinate (Y) so multi-column merit rows stay aligned on one line!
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
    const lines = sortedYs.map((y) => {
      const items = (rowsMap.get(y) || []).sort((a, b) => a.x - b.x);
      return items.map((i) => i.str).join(' | ');
    });
    pages.push({
      pageNumber: pageNum,
      text: lines.join('\n'),
    });
  }

  return { pages, totalPages };
}

function normalizeHeaderKey(rawHeader: string): string {
  const h = rawHeader.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!h) return '';
  if (/(^|\s)(overall\s*merit(\s*(no|number|pos|position|rank|sr))?|merit\s*(no|number|pos|position|rank)|overall\s*rank|general\s*merit)($|\s)/.test(h)) {
    return 'overallMeritPosition';
  }
  if (/(college\s*(sr|serial|s\s*no|no)|quota\s*sr|list\s*sr|sr\s*no|s\s*no|serial)/.test(h)) {
    return 'collegeSerialNumber';
  }
  if (/(candidate|student|applicant)?\s*(full\s*)?name$/.test(h) && !/father|college|institute|university/.test(h)) {
    return 'name';
  }
  if (/father\s*name/.test(h)) return 'fatherName';
  if (/roll\s*(no|number)?/.test(h)) return 'rollNumber';
  if (/app(lication)?\s*(id|no|number)|form\s*no/.test(h)) return 'applicationId';
  if (/track(ing)?\s*(id|no)/.test(h)) return 'trackingId';
  if (/cnic|nic|b\s*form/.test(h)) return 'cnic';
  if (/domicile|district|city/.test(h)) return 'district';
  if (/matric|ssc/.test(h)) return 'matricMarks';
  if (/fsc|hssc|inter/.test(h)) return 'fscMarks';
  if (/mdcat|entry\s*test|test\s*marks/.test(h)) return 'mdcatMarks';
  if (/aggregate|merit\s*score|percentage|total\s*%/.test(h)) return 'aggregatePercent';
  if (/college|institute|campus|allocated|allotted/.test(h)) return 'allocatedCollege';
  if (/category|quota|seat\s*type/.test(h)) return 'category';
  if (/status|remark|selection/.test(h)) return 'selectionStatus';
  return '';
}

function parseMarksPair(raw: unknown): { marks?: number; total?: number } {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return { marks: raw };
  }
  const str = String(raw ?? '').trim();
  if (!str) return {};
  const slashMatch = str.match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
  if (slashMatch) {
    return { marks: Number(slashMatch[1]), total: Number(slashMatch[2]) };
  }
  const num = Number(str.replace(/[%,]/g, ''));
  if (Number.isFinite(num)) return { marks: num };
  return {};
}

function buildSearchTokens(c: Partial<MeritCandidateRecord>): string[] {
  const tokens = new Set<string>();
  const addStr = (val?: string) => {
    if (!val) return;
    const clean = val.toLowerCase().trim();
    if (!clean) return;
    tokens.add(clean.slice(0, 60));
    clean
      .split(/[\s,./\-_|]+/)
      .filter((p) => p.length >= 2)
      .slice(0, 6)
      .forEach((p) => tokens.add(p));
  };
  addStr(c.name);
  addStr(c.rollNumber);
  addStr(c.applicationId);
  addStr(c.trackingId);
  addStr(c.district);
  addStr(c.allocatedCollege);
  addStr(c.category);
  if (c.cnicLast4) tokens.add(c.cnicLast4);
  if (typeof c.overallMeritPosition === 'number') tokens.add(String(c.overallMeritPosition));
  return Array.from(tokens).slice(0, 22);
}

export function normalizeAndValidateCandidate(
  raw: Record<string, unknown>,
  listId: string,
  index: number,
  sourcePage?: number
): MeritCandidateRecord | null {
  const cleanName = String(raw.name || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (!cleanName || cleanName.length < 2) return null;

  const rollNumber = raw.rollNumber ? String(raw.rollNumber).trim().slice(0, 80) : undefined;
  const applicationId = raw.applicationId ? String(raw.applicationId).trim().slice(0, 80) : undefined;
  const trackingId = raw.trackingId ? String(raw.trackingId).trim().slice(0, 80) : undefined;
  const district = raw.district ? String(raw.district).trim().slice(0, 100) : undefined;
  const allocatedCollege = raw.allocatedCollege
    ? String(raw.allocatedCollege).trim().slice(0, 200)
    : undefined;
  const category = raw.category ? String(raw.category).trim().slice(0, 100) : undefined;
  const selectionStatus = raw.selectionStatus
    ? String(raw.selectionStatus).trim().slice(0, 100)
    : undefined;

  const rawCnic = raw.cnic ? String(raw.cnic) : raw.cnicMasked ? String(raw.cnicMasked) : '';
  const cnicData = maskAndHashCnic(rawCnic);

  const matricParsed = parseMarksPair(raw.matricMarks);
  const fscParsed = parseMarksPair(raw.fscMarks);
  const mdcatParsed = parseMarksPair(raw.mdcatMarks);

  const matricTotal =
    typeof raw.matricTotal === 'number' && Number.isFinite(raw.matricTotal)
      ? raw.matricTotal
      : matricParsed.total;
  const fscTotal =
    typeof raw.fscTotal === 'number' && Number.isFinite(raw.fscTotal)
      ? raw.fscTotal
      : fscParsed.total;
  const mdcatTotal =
    typeof raw.mdcatTotal === 'number' && Number.isFinite(raw.mdcatTotal)
      ? raw.mdcatTotal
      : mdcatParsed.total;

  const aggRaw =
    typeof raw.aggregatePercent === 'number'
      ? raw.aggregatePercent
      : Number(String(raw.aggregatePercent ?? '').replace(/[%,]/g, ''));
  const aggregatePercent =
    Number.isFinite(aggRaw) && aggRaw > 0 && aggRaw <= 100 ? Number(aggRaw.toFixed(4)) : undefined;

  const meritPosRaw = Number(String(raw.overallMeritPosition ?? '').replace(/[^\d]/g, ''));
  const overallMeritPosition =
    Number.isInteger(meritPosRaw) && meritPosRaw > 0 ? meritPosRaw : undefined;

  const colSerialRaw = Number(String(raw.collegeSerialNumber ?? '').replace(/[^\d]/g, ''));
  const collegeSerialNumber =
    Number.isInteger(colSerialRaw) && colSerialRaw > 0 ? colSerialRaw : undefined;

  const extraFields: Record<string, string | number> = {};
  if (raw.fatherName && String(raw.fatherName).trim()) {
    extraFields['Father Name'] = String(raw.fatherName).trim().slice(0, 120);
  }
  if (raw.extraFields && typeof raw.extraFields === 'object' && !Array.isArray(raw.extraFields)) {
    for (const [k, v] of Object.entries(raw.extraFields as Record<string, unknown>)) {
      if (v !== null && v !== undefined && String(v).trim() !== '') {
        extraFields[String(k).slice(0, 60)] =
          typeof v === 'number' ? v : String(v).trim().slice(0, 140);
      }
    }
  }

  // Validation & Confidence scoring
  const issues: string[] = [];
  let confidence = typeof raw.confidenceScore === 'number' ? Math.round(raw.confidenceScore) : 94;

  if (matricParsed.marks !== undefined && matricParsed.marks < 0) {
    issues.push('Negative Matric marks');
    confidence -= 25;
  }
  if (fscParsed.marks !== undefined && fscParsed.marks < 0) {
    issues.push('Negative FSc marks');
    confidence -= 25;
  }
  if (mdcatParsed.marks !== undefined && mdcatParsed.marks < 0) {
    issues.push('Negative MDCAT marks');
    confidence -= 25;
  }
  if (raw.aggregatePercent !== undefined && String(raw.aggregatePercent).trim() !== '' && aggregatePercent === undefined) {
    issues.push('Aggregate outside valid 0-100 range');
    confidence -= 20;
  }

  // Missing essential identifier/score check
  if (!rollNumber && !applicationId && !trackingId && overallMeritPosition === undefined) {
    issues.push('Missing roll number, application ID, or merit rank');
    confidence -= 15;
  }

  // Aggregate consistency check (standard 50% MDCAT + 40% FSc + 10% Matric across 200 or 180 MDCAT scales)
  if (
    aggregatePercent !== undefined &&
    matricParsed.marks !== undefined &&
    fscParsed.marks !== undefined &&
    mdcatParsed.marks !== undefined
  ) {
    const mTot = matricTotal || (matricParsed.marks <= 1100 ? 1100 : 1200);
    const fTot = fscTotal || (fscParsed.marks <= 1100 ? 1100 : 1200);
    if (mTot > 0 && fTot > 0) {
      const baseAcademic = (matricParsed.marks / mTot) * 10 + (fscParsed.marks / fTot) * 40;
      if (mdcatTotal && mdcatTotal > 0) {
        const expected = baseAcademic + (mdcatParsed.marks / mdcatTotal) * 50;
        if (Math.abs(expected - aggregatePercent) > 3.0) {
          issues.push(
            `Aggregate mismatch (reported ${aggregatePercent.toFixed(2)}% vs formula ~${expected.toFixed(2)}%)`
          );
          confidence -= 18;
        }
      } else {
        const expected200 = baseAcademic + (mdcatParsed.marks / 200) * 50;
        const expected180 = mdcatParsed.marks <= 180 ? baseAcademic + (mdcatParsed.marks / 180) * 50 : expected200;
        if (Math.abs(expected200 - aggregatePercent) > 3.0 && Math.abs(expected180 - aggregatePercent) > 3.0) {
          issues.push(
            `Aggregate mismatch (reported ${aggregatePercent.toFixed(2)}% vs formula ~${expected200.toFixed(2)}%)`
          );
          confidence -= 18;
        }
      }
    }
  }

  confidence = Math.max(20, Math.min(100, confidence));
  const needsReview = issues.length > 0 || confidence < 75;

  const candidateId = `cand_${index + 1}_${crypto
    .createHash('md5')
    .update(`${cleanName}|${rollNumber || ''}|${applicationId || ''}|${overallMeritPosition || index}`)
    .digest('hex')
    .slice(0, 8)}`;

  const record: MeritCandidateRecord = {
    id: candidateId,
    listId,
    listPublished: false,
    name: cleanName,
    nameLower: cleanName.toLowerCase(),
    ...(rollNumber ? { rollNumber } : {}),
    ...(applicationId ? { applicationId } : {}),
    ...(trackingId ? { trackingId } : {}),
    ...(cnicData.cnicMasked ? { cnicMasked: cnicData.cnicMasked } : {}),
    ...(cnicData.cnicLast4 ? { cnicLast4: cnicData.cnicLast4 } : {}),
    ...(cnicData.cnicHash ? { cnicHash: cnicData.cnicHash } : {}),
    ...(district ? { district, districtLower: district.toLowerCase() } : {}),
    ...(matricParsed.marks !== undefined ? { matricMarks: matricParsed.marks } : {}),
    ...(matricTotal !== undefined ? { matricTotal } : {}),
    ...(fscParsed.marks !== undefined ? { fscMarks: fscParsed.marks } : {}),
    ...(fscTotal !== undefined ? { fscTotal } : {}),
    ...(mdcatParsed.marks !== undefined ? { mdcatMarks: mdcatParsed.marks } : {}),
    ...(mdcatTotal !== undefined ? { mdcatTotal } : {}),
    ...(aggregatePercent !== undefined ? { aggregatePercent } : {}),
    ...(overallMeritPosition !== undefined ? { overallMeritPosition } : {}),
    ...(collegeSerialNumber !== undefined ? { collegeSerialNumber } : {}),
    ...(allocatedCollege
      ? { allocatedCollege, collegeLower: allocatedCollege.toLowerCase() }
      : {}),
    ...(category ? { category } : {}),
    ...(selectionStatus ? { selectionStatus } : {}),
    ...(typeof sourcePage === 'number' ? { sourcePage } : {}),
    confidenceScore: confidence,
    needsReview,
    ...(issues.length > 0 ? { reviewReason: issues.join('; ').slice(0, 300) } : {}),
    searchTokens: [],
    ...(Object.keys(extraFields).length > 0
      ? { extraFieldsJson: JSON.stringify(extraFields).slice(0, 3900) }
      : {}),
  };

  record.searchTokens = buildSearchTokens(record);
  return record;
}

export function deduplicateCandidatesExact(candidates: MeritCandidateRecord[]): {
  unique: MeritCandidateRecord[];
  duplicateCount: number;
} {
  const seen = new Set<string>();
  const unique: MeritCandidateRecord[] = [];
  let duplicateCount = 0;

  for (const c of candidates) {
    // Only consider exact duplicates when ALL distinguishing keys match!
    // Different candidates with the exact same name are PRESERVED because their roll/app/tracking/cnic/merit/aggregate differ!
    const compositeKey = [
      c.nameLower,
      (c.rollNumber || '').toLowerCase(),
      (c.applicationId || '').toLowerCase(),
      (c.trackingId || '').toLowerCase(),
      c.cnicHash || '',
      c.overallMeritPosition !== undefined ? String(c.overallMeritPosition) : '',
      c.collegeSerialNumber !== undefined ? String(c.collegeSerialNumber) : '',
      c.aggregatePercent !== undefined ? String(c.aggregatePercent) : '',
      (c.allocatedCollege || '').toLowerCase(),
      (c.category || '').toLowerCase(),
    ].join('|');

    if (seen.has(compositeKey)) {
      duplicateCount += 1;
    } else {
      seen.add(compositeKey);
      unique.push(c);
    }
  }

  return { unique, duplicateCount };
}

type TableColumnMapping = Array<{ idx: number; key: string; rawHeader: string }>;

function tryDeterministicTableParseWithMap(
  rows: string[][],
  listId: string,
  sourcePage?: number,
  fallbackColMap?: TableColumnMapping | null
): { candidates: MeritCandidateRecord[]; colMap: TableColumnMapping | null } {
  // Find header row in first 12 rows
  let headerIdx = -1;
  let colMap: TableColumnMapping | null = null;

  for (let r = 0; r < Math.min(12, rows.length); r++) {
    const row = rows[r].map((cell) => String(cell ?? '').trim());
    if (row.filter(Boolean).length < 3) continue;
    const mapped = row
      .map((cell, idx) => ({ idx, key: normalizeHeaderKey(cell), rawHeader: cell }))
      .filter((m) => m.key !== '' || m.rawHeader.length > 0);
    const hasNameCol = mapped.some((m) => m.key === 'name');
    const recognizedCount = mapped.filter((m) => m.key !== '').length;
    if (hasNameCol && recognizedCount >= 2) {
      headerIdx = r;
      colMap = mapped;
      break;
    }
  }

  // Continuation page: reuse previous page's column mapping when table columns continue without a repeated header
  if (headerIdx === -1 && fallbackColMap && fallbackColMap.length >= 2) {
    colMap = fallbackColMap;
  }

  if (!colMap) return { candidates: [], colMap: null };

  const results: MeritCandidateRecord[] = [];
  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every((cell) => !String(cell ?? '').trim())) continue;
    if (row.filter((cell) => String(cell ?? '').trim()).length < Math.min(3, colMap.length)) {
      continue;
    }
    const rawObj: Record<string, unknown> = {};
    const extra: Record<string, string> = {};

    for (const col of colMap) {
      const val = String(row[col.idx] ?? '').trim();
      if (!val) continue;
      if (col.key) {
        rawObj[col.key] = val;
      } else if (col.rawHeader && val) {
        extra[col.rawHeader] = val;
      }
    }
    if (Object.keys(extra).length > 0) {
      rawObj.extraFields = extra;
    }
    const candidate = normalizeAndValidateCandidate(rawObj, listId, results.length, sourcePage);
    if (candidate) {
      results.push(candidate);
    }
  }

  return { candidates: results, colMap };
}

function tryDeterministicTableParse(
  rows: string[][],
  listId: string,
  sourcePage?: number
): MeritCandidateRecord[] | null {
  const { candidates } = tryDeterministicTableParseWithMap(rows, listId, sourcePage, null);
  return candidates.length > 0 ? candidates : null;
}

function extractTabularRowsFromHtml(html: string): {
  tables: string[][][];
  textContent: string;
  pdfLinks: string[];
  pageTitle: string;
} {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const pageTitle = titleMatch ? titleMatch[1].replace(/<[^>]+>/g, '').trim() : '';

  const pdfLinks: string[] = [];
  const hrefRegex = /href=["']([^"']+\.(?:pdf|xlsx?|csv|docx)(?:\?[^"']*)?)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = hrefRegex.exec(html)) !== null) {
    if (m[1]) pdfLinks.push(m[1]);
  }

  const tables: string[][][] = [];
  const tableRegex = /<table[^>]*>([\s\S]*?)<\/table>/gi;
  let tm: RegExpExecArray | null;
  while ((tm = tableRegex.exec(html)) !== null) {
    const rows: string[][] = [];
    const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let rm: RegExpExecArray | null;
    while ((rm = trRegex.exec(tm[1])) !== null) {
      const cells: string[] = [];
      const tdRegex = /<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi;
      let cm: RegExpExecArray | null;
      while ((cm = tdRegex.exec(rm[1])) !== null) {
        cells.push(
          cm[1]
            .replace(/<[^>]+>/g, ' ')
            .replace(/&nbsp;/gi, ' ')
            .replace(/&amp;/gi, '&')
            .replace(/\s+/g, ' ')
            .trim()
        );
      }
      if (cells.some(Boolean)) rows.push(cells);
    }
    if (rows.length >= 2) tables.push(rows);
  }

  const strippedText = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\/(?:tr|p|div|li|h[1-6]|br)>/gi, '\n')
    .replace(/<\/(?:td|th)>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { tables, textContent: strippedText, pdfLinks, pageTitle };
}

async function aiExtractCandidatesFromChunk(
  ai: GoogleGenAI,
  input: {
    text?: string;
    imageBase64?: string;
    imageMimeType?: string;
    sourcePage?: number;
    contextHint?: string;
  }
): Promise<{
  candidates: Record<string, unknown>[];
  detectedTitle?: string;
  detectedInstitution?: string;
  detectedClassification?: string;
  detectedPublishedDate?: string;
  detectedTotalCount?: number;
}> {
  const promptText = [
    'You are an ultra-accurate Academic Merit List Parser & OCR Extraction Engine.',
    'Extract EVERY single candidate row visible in the provided document page or table without skipping anyone.',
    'STRICT ACCURACY RULES:',
    '- NEVER invent, guess, or fabricate fields that do not appear in the source.',
    '- Separate "overallMeritPosition" (Overall/General Merit Rank) from "collegeSerialNumber" (College-wise Serial # / Sr. No within a college). Do not confuse them.',
    '- Preserve exact Candidate Name, Roll Number, Application ID, Tracking ID, District/Domicile, Matric Marks (and total if stated), FSc Marks (and total if stated), MDCAT Marks (and total if stated), Aggregate %, Allocated College, Category (e.g., Open Merit, Reserved, Overseas, Disabled, Quaid-e-Azam, etc.), and Selection Status.',
    '- If CNIC / B-Form number appears, include it in "cnic" so the backend masks and hashes it safely.',
    '- Provide confidenceScore (0-100) per candidate reflecting clarity of the text/OCR.',
    input.contextHint ? `Context: ${input.contextHint}` : '',
    input.text ? `SOURCE TEXT / TABLE (Page ${input.sourcePage || 1}):\n${input.text.slice(0, 42000)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  if (input.imageBase64 && input.imageMimeType) {
    parts.push({
      inlineData: {
        mimeType: input.imageMimeType,
        data: input.imageBase64,
      },
    });
  }
  parts.push({ text: promptText });

  let resp;
  let lastErr: unknown = null;
  for (const modelName of [GEMINI_MODEL, GEMINI_FALLBACK_MODEL]) {
    try {
      resp = await ai.models.generateContent({
        model: modelName,
        contents: [{ role: 'user', parts }],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedTitle: { type: Type.STRING },
              detectedInstitution: { type: Type.STRING },
              detectedClassification: { type: Type.STRING },
              detectedPublishedDate: { type: Type.STRING },
              detectedTotalCount: { type: Type.INTEGER },
              candidates: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    fatherName: { type: Type.STRING },
                    rollNumber: { type: Type.STRING },
                    applicationId: { type: Type.STRING },
                    trackingId: { type: Type.STRING },
                    cnic: { type: Type.STRING },
                    district: { type: Type.STRING },
                    matricMarks: { type: Type.NUMBER },
                    matricTotal: { type: Type.NUMBER },
                    fscMarks: { type: Type.NUMBER },
                    fscTotal: { type: Type.NUMBER },
                    mdcatMarks: { type: Type.NUMBER },
                    mdcatTotal: { type: Type.NUMBER },
                    aggregatePercent: { type: Type.NUMBER },
                    overallMeritPosition: { type: Type.INTEGER },
                    collegeSerialNumber: { type: Type.INTEGER },
                    allocatedCollege: { type: Type.STRING },
                    category: { type: Type.STRING },
                    selectionStatus: { type: Type.STRING },
                    confidenceScore: { type: Type.INTEGER },
                  },
                  required: ['name'],
                },
              },
            },
            required: ['candidates'],
          },
        },
      });
      lastErr = null;
      break;
    } catch (err) {
      lastErr = err;
    }
  }

  if (!resp) {
    throw lastErr instanceof Error ? lastErr : new Error('AI extraction failed for merit page.');
  }

  const cleaned = (resp.text || '{}')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const parsed = JSON.parse(cleaned || '{}') as {
    detectedTitle?: string;
    detectedInstitution?: string;
    detectedClassification?: string;
    detectedPublishedDate?: string;
    detectedTotalCount?: number;
    candidates?: Record<string, unknown>[];
  };

  return {
    candidates: Array.isArray(parsed.candidates) ? parsed.candidates : [],
    detectedTitle: parsed.detectedTitle,
    detectedInstitution: parsed.detectedInstitution,
    detectedClassification: parsed.detectedClassification,
    detectedPublishedDate: parsed.detectedPublishedDate,
    detectedTotalCount: parsed.detectedTotalCount,
  };
}

export async function verifyMeritAdminCaller(
  req: Request,
  decodeBase64UrlJson: <T>(s: string) => T,
  getGooglePublicCerts: () => Promise<Record<string, string>>
): Promise<VerifiedCaller> {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    throw Object.assign(new Error('Authorization token is required.'), { statusCode: 401 });
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw Object.assign(new Error('Malformed authentication token.'), { statusCode: 401 });
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  }>(payloadB64);

  if (header.alg !== 'RS256' || !header.kid) {
    throw Object.assign(new Error('Unsupported token signature.'), { statusCode: 401 });
  }

  const certs = await getGooglePublicCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw Object.assign(new Error('Authentication key mismatch. Please sign in again.'), { statusCode: 401 });
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const sigBuf = Buffer.from(signatureB64.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  if (!verifier.verify(cert, sigBuf)) {
    throw Object.assign(new Error('Invalid authentication signature.'), { statusCode: 401 });
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (
    payload.aud !== FIREBASE_PROJECT_ID ||
    payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}` ||
    !payload.sub ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec
  ) {
    throw Object.assign(new Error('Authentication session expired. Please sign in again.'), {
      statusCode: 401,
    });
  }

  const email = (payload.email || '').toLowerCase();
  const isOwner = email === SUPER_OWNER_EMAIL && payload.email_verified === true;
  if (isOwner) {
    return {
      uid: payload.sub,
      email: payload.email || SUPER_OWNER_EMAIL,
      isOwner: true,
      isAuthorizedAdmin: true,
      displayName: payload.name || 'Muhammad Haseeb',
    };
  }

  // Verify appointed admin with `manageMeritLists` permission via Firestore REST API using caller's own Bearer token
  const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/${FIRESTORE_DATABASE_ID}/documents/admins/${encodeURIComponent(
    payload.sub
  )}`;
  const adminDocResp = await fetch(firestoreUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!adminDocResp.ok) {
    throw Object.assign(new Error('Only the Owner or authorized Merit List Admins may import merit lists.'), {
      statusCode: 403,
    });
  }
  const adminDoc = (await adminDocResp.json()) as {
    fields?: {
      status?: { stringValue?: string };
      displayName?: { stringValue?: string };
      permissions?: {
        mapValue?: {
          fields?: Record<string, { booleanValue?: boolean }>;
        };
      };
    };
  };
  const statusVal = adminDoc.fields?.status?.stringValue;
  const canMerit = adminDoc.fields?.permissions?.mapValue?.fields?.manageMeritLists?.booleanValue === true;
  if (statusVal !== 'active' || !canMerit) {
    throw Object.assign(
      new Error('Your admin account does not currently have the Manage Merit Lists permission.'),
      { statusCode: 403 }
    );
  }

  return {
    uid: payload.sub,
    email: payload.email || '',
    isOwner: false,
    isAuthorizedAdmin: true,
    displayName: adminDoc.fields?.displayName?.stringValue || payload.name || 'Authorized Admin',
  };
}

export async function runMeritConversionPipeline(
  input: MeritConversionRequestInput,
  ai: GoogleGenAI | null,
  assertSafeExternalUrl: (rawUrl: string) => Promise<URL>
): Promise<MeritConversionResult> {
  const listId = input.listId && /^[a-zA-Z0-9_-]{1,128}$/.test(input.listId)
    ? input.listId
    : `merit_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;

  let detectedType = detectSourceTypeFromInput(input);
  let activeBuffer = input.fileBuffer;
  let activeMime = (input.mimeType || '').toLowerCase();
  let activeFilename = (input.filename || '').trim();
  const sourceUrl = (input.url || '').trim();
  let fetchedText = (input.pastedText || '').trim();
  let detectedPdfLinks: string[] = [];
  let pageTitle = '';

  const authority = verifyDomainAuthority(sourceUrl);

  // Step 1: Retrieve remote URL / Google Drive if URL-based without inline buffer/pageChunks
  if (sourceUrl && !activeBuffer && (!input.pageChunks || input.pageChunks.length === 0)) {
    const driveInfo = resolveGoogleDriveDownloadUrl(sourceUrl);
    const targetUrlStr = driveInfo.isDrive ? driveInfo.directUrl : sourceUrl;
    const safeUrl = await assertSafeExternalUrl(targetUrlStr);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 18000);
    try {
      const resp = await fetch(safeUrl.toString(), {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,*/*',
        },
      });

      if (resp.status === 401 || resp.status === 403 || resp.status === 429 || resp.status === 503) {
        return {
          blockedByWebsite: true,
          manualUploadRequired: true,
          message: `The remote portal (${authority.domain || safeUrl.hostname}) returned HTTP ${resp.status} and blocked automated download. Please download the merit list PDF/Excel manually and upload it directly here.`,
          detectedSourceType: detectedType,
          suggestedTitle: input.titleHint || 'Manual Upload Required',
          institutionName: authority.institutionGuess || 'Medical Admissions Authority',
          institutionDomain: authority.domain,
          officialDomainVerified: authority.officialDomainVerified,
          verificationStatus: authority.verificationStatus,
          verificationNote: authority.verificationNote,
          academicSession: inferAcademicSession('', input.sessionHint),
          classification: 'overall',
          publishedDate: '',
          sourceUrl,
          sourceFilename: activeFilename,
          availableFields: [],
          collegesList: [],
          districtsList: [],
          categoriesList: [],
          statusesList: [],
          candidates: [],
          importSummary: {
            totalDetected: 0,
            successfullyExtracted: 0,
            duplicateCount: 0,
            incompleteCount: 0,
            reviewRequiredCount: 0,
            totalPagesProcessed: 0,
            averageConfidence: 0,
            warnings: [`Remote host blocked automated retrieval (HTTP ${resp.status}).`],
          },
        };
      }

      if (!resp.ok) {
        throw new Error(`Unable to fetch source URL (HTTP ${resp.status}).`);
      }

      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      const rawBuf = Buffer.from(await resp.arrayBuffer());
      if (rawBuf.length > 25 * 1024 * 1024) {
        throw new Error('Remote document exceeds the 25 MB processing limit.');
      }

      if (contentType.includes('application/pdf') || rawBuf.slice(0, 5).toString('utf8') === '%PDF-') {
        detectedType = driveInfo.isDrive ? 'gdrive' : 'direct_pdf_url';
        activeBuffer = rawBuf;
        activeMime = 'application/pdf';
        if (!activeFilename) activeFilename = `${authority.domain || 'merit_list'}.pdf`;
      } else if (
        contentType.includes('spreadsheet') ||
        contentType.includes('ms-excel') ||
        targetUrlStr.includes('format=xlsx') ||
        activeFilename.endsWith('.xlsx')
      ) {
        detectedType = 'xlsx';
        activeBuffer = rawBuf;
      } else if (contentType.includes('text/csv') || targetUrlStr.includes('format=csv') || activeFilename.endsWith('.csv')) {
        detectedType = 'csv';
        activeBuffer = rawBuf;
      } else if (contentType.includes('wordprocessingml') || activeFilename.endsWith('.docx')) {
        detectedType = 'docx';
        activeBuffer = rawBuf;
      } else if (contentType.startsWith('image/')) {
        detectedType = 'image';
        activeBuffer = rawBuf;
        activeMime = contentType.split(';')[0];
      } else {
        const htmlStr = rawBuf.toString('utf8');
        if (
          /cf-browser-verification|cloudflare|attention required|turnstile|captcha/i.test(htmlStr) &&
          !/<table/i.test(htmlStr)
        ) {
          return {
            blockedByWebsite: true,
            manualUploadRequired: true,
            message:
              'The target website presented a bot-protection / CAPTCHA screen. Please download the merit list file manually from that website and upload it directly.',
            detectedSourceType: detectedType,
            suggestedTitle: input.titleHint || 'Manual Upload Required',
            institutionName: authority.institutionGuess || 'Medical Admissions Authority',
            institutionDomain: authority.domain,
            officialDomainVerified: authority.officialDomainVerified,
            verificationStatus: authority.verificationStatus,
            verificationNote: authority.verificationNote,
            academicSession: inferAcademicSession('', input.sessionHint),
            classification: 'overall',
            publishedDate: '',
            sourceUrl,
            sourceFilename: activeFilename,
            availableFields: [],
            collegesList: [],
            districtsList: [],
            categoriesList: [],
            statusesList: [],
            candidates: [],
            importSummary: {
              totalDetected: 0,
              successfullyExtracted: 0,
              duplicateCount: 0,
              incompleteCount: 0,
              reviewRequiredCount: 0,
              totalPagesProcessed: 0,
              averageConfidence: 0,
              warnings: ['Bot-protection / CAPTCHA page detected on remote website.'],
            },
          };
        }

        const extractedHtml = extractTabularRowsFromHtml(htmlStr);
        pageTitle = extractedHtml.pageTitle;
        detectedPdfLinks = extractedHtml.pdfLinks
          .map((href) => {
            try {
              return new URL(href, safeUrl.origin).toString();
            } catch {
              return href;
            }
          })
          .slice(0, 12);

        if (extractedHtml.tables.length > 0) {
          const allTableCandidates: MeritCandidateRecord[] = [];
          for (const tbl of extractedHtml.tables) {
            const parsed = tryDeterministicTableParse(tbl, listId, 1);
            if (parsed) allTableCandidates.push(...parsed);
          }
          if (allTableCandidates.length > 0) {
            return finalizeConversionResult({
              listId,
              detectedType,
              candidates: allTableCandidates,
              totalPagesProcessed: 1,
              sampleText: `${pageTitle}\n${extractedHtml.textContent.slice(0, 4000)}`,
              sourceUrl,
              sourceFilename: activeFilename,
              authority,
              input,
              pageTitle,
              warnings: [],
            });
          }
        }
        fetchedText = extractedHtml.textContent;
      }
    } finally {
      clearTimeout(timeout);
    }
  }

  // Step 2: Process Structured Spreadsheets (.xlsx, .xls, .csv)
  if ((detectedType === 'xlsx' || detectedType === 'csv') && (activeBuffer || fetchedText)) {
    const workbook = activeBuffer
      ? XLSX.read(activeBuffer, { type: 'buffer' })
      : XLSX.read(fetchedText, { type: 'string' });
    const allCandidates: MeritCandidateRecord[] = [];
    let sheetSampleText = '';

    workbook.SheetNames.forEach((sheetName, sheetIdx) => {
      const sheet = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, defval: '' }) as string[][];
      sheetSampleText += `\n${sheetName}\n` + rows.slice(0, 8).map((r) => r.join(' | ')).join('\n');
      const det = tryDeterministicTableParse(rows, listId, sheetIdx + 1);
      if (det) {
        allCandidates.push(...det);
      }
    });

    if (allCandidates.length > 0) {
      return finalizeConversionResult({
        listId,
        detectedType,
        candidates: allCandidates,
        totalPagesProcessed: workbook.SheetNames.length,
        sampleText: sheetSampleText,
        sourceUrl,
        sourceFilename: activeFilename,
        authority,
        input,
        pageTitle: activeFilename,
        warnings: [],
      });
    }
    // Fall through to AI extraction using CSV dump if headers were unusual
    fetchedText = workbook.SheetNames.map((n) => XLSX.utils.sheet_to_csv(workbook.Sheets[n])).join('\n\n');
  }

  // Step 3: Process Word Document (.docx)
  if (detectedType === 'docx' && activeBuffer) {
    const htmlRes = await mammoth.convertToHtml({ buffer: activeBuffer });
    const extracted = extractTabularRowsFromHtml(htmlRes.value);
    const docCandidates: MeritCandidateRecord[] = [];
    for (const tbl of extracted.tables) {
      const parsed = tryDeterministicTableParse(tbl, listId, 1);
      if (parsed) docCandidates.push(...parsed);
    }
    if (docCandidates.length > 0) {
      return finalizeConversionResult({
        listId,
        detectedType,
        candidates: docCandidates,
        totalPagesProcessed: 1,
        sampleText: extracted.textContent.slice(0, 4000),
        sourceUrl,
        sourceFilename: activeFilename,
        authority,
        input,
        pageTitle: activeFilename,
        warnings: [],
      });
    }
    const rawRes = await mammoth.extractRawText({ buffer: activeBuffer });
    fetchedText = rawRes.value;
  }

  // Step 4: Collect PDF / Image / Text page chunks
  let pageChunks: PageChunkInput[] = Array.isArray(input.pageChunks) ? [...input.pageChunks] : [];

  if (detectedType === 'image' && activeBuffer) {
    pageChunks = [
      {
        pageNumber: 1,
        text: '',
        imageBase64: activeBuffer.toString('base64'),
        imageMimeType: activeMime || 'image/jpeg',
      },
    ];
  } else if ((detectedType === 'pdf' || detectedType === 'direct_pdf_url' || detectedType === 'gdrive') && activeBuffer && pageChunks.length === 0) {
    const pdfRes = await extractTextPagesFromPdfBuffer(activeBuffer);
    pageChunks = pdfRes.pages;
  } else if (fetchedText && pageChunks.length === 0) {
    // Check if pasted text is delimited CSV/TSV first!
    const textLines = fetchedText.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (textLines.length >= 2) {
      const delim = fetchedText.includes('\t') ? '\t' : fetchedText.includes('|') ? '|' : ',';
      const rows = textLines.map((l) => l.split(delim).map((c) => c.trim()));
      const det = tryDeterministicTableParse(rows, listId, 1);
      if (det && det.length > 0) {
        return finalizeConversionResult({
          listId,
          detectedType,
          candidates: det,
          totalPagesProcessed: 1,
          sampleText: fetchedText.slice(0, 4000),
          sourceUrl,
          sourceFilename: activeFilename,
          authority,
          input,
          pageTitle,
          warnings: [],
        });
      }
    }
    // Split large text into clean ~12,000-character chunks
    const chunkSize = 12000;
    for (let i = 0; i < fetchedText.length; i += chunkSize) {
      pageChunks.push({
        pageNumber: Math.floor(i / chunkSize) + 1,
        text: fetchedText.slice(i, i + chunkSize),
      });
    }
  }

  if (pageChunks.length === 0) {
    if (detectedPdfLinks.length > 0) {
      return {
        blockedByWebsite: false,
        manualUploadRequired: false,
        detectedPdfLinks,
        message: `Found ${detectedPdfLinks.length} downloadable merit list link(s) on the webpage. Select or paste one of those direct document URLs to convert it.`,
        detectedSourceType: detectedType,
        suggestedTitle: pageTitle || input.titleHint || 'Webpage With Merit Links',
        institutionName: authority.institutionGuess || 'Medical Admissions Authority',
        institutionDomain: authority.domain,
        officialDomainVerified: authority.officialDomainVerified,
        verificationStatus: authority.verificationStatus,
        verificationNote: authority.verificationNote,
        academicSession: inferAcademicSession(fetchedText, input.sessionHint),
        classification: detectClassification(fetchedText, pageTitle),
        publishedDate: '',
        sourceUrl,
        sourceFilename: activeFilename,
        availableFields: [],
        collegesList: [],
        districtsList: [],
        categoriesList: [],
        statusesList: [],
        candidates: [],
        importSummary: {
          totalDetected: 0,
          successfullyExtracted: 0,
          duplicateCount: 0,
          incompleteCount: 0,
          reviewRequiredCount: 0,
          totalPagesProcessed: 0,
          averageConfidence: 0,
          warnings: ['Webpage contained links to merit list documents rather than inline candidate rows.'],
        },
      };
    }
    throw new Error('No readable text, table, or image content was found in the provided merit source.');
  }

  // First try deterministic pipe-delimited PDF page row parsing if pages have clear tabular pipes!
  const deterministicCandidates: MeritCandidateRecord[] = [];
  const pagesNeedingAi: PageChunkInput[] = [];
  const sampleTextAll = pageChunks.slice(0, 3).map((p) => p.text).join('\n').slice(0, 6000);
  let activeColMap: TableColumnMapping | null = null;

  for (const chunk of pageChunks) {
    if (chunk.imageBase64) {
      pagesNeedingAi.push(chunk);
      continue;
    }
    const lines = chunk.text.split('\n').filter((l) => l.trim().length > 0);
    const rows = lines.map((l) => l.split(/\s*\|\s*/).map((cell) => cell.trim()));
    const parsedPage = tryDeterministicTableParseWithMap(
      rows,
      listId,
      chunk.pageNumber,
      activeColMap
    );
    if (parsedPage.colMap) {
      activeColMap = parsedPage.colMap;
    }
    if (parsedPage.candidates.length > 0) {
      deterministicCandidates.push(...parsedPage.candidates);
    } else {
      pagesNeedingAi.push(chunk);
    }
  }

  const warnings: string[] = [];
  let aiMetaTitle = '';
  let aiMetaInstitution = '';
  let aiMetaPublishedDate = '';
  let expectedCountSum = 0;

  if (pagesNeedingAi.length > 0) {
    if (!ai) {
      if (deterministicCandidates.length === 0) {
        throw new Error(
          'GEMINI_API_KEY is required on the server for AI merit OCR & unstructured extraction.'
        );
      }
      warnings.push(`${pagesNeedingAi.length} page(s) could not be OCR-parsed without GEMINI_API_KEY.`);
    } else {
      for (const chunk of pagesNeedingAi) {
        if (!chunk.text.trim() && !chunk.imageBase64) {
          warnings.push(`Page ${chunk.pageNumber} had no selectable text or image payload.`);
          continue;
        }
        try {
          const extracted = await aiExtractCandidatesFromChunk(ai, {
            text: chunk.text,
            imageBase64: chunk.imageBase64,
            imageMimeType: chunk.imageMimeType,
            sourcePage: chunk.pageNumber,
            contextHint: `${input.titleHint || activeFilename || ''} ${input.institutionHint || ''}`.trim(),
          });
          if (!aiMetaTitle && extracted.detectedTitle) aiMetaTitle = extracted.detectedTitle;
          if (!aiMetaInstitution && extracted.detectedInstitution) {
            aiMetaInstitution = extracted.detectedInstitution;
          }
          if (!aiMetaPublishedDate && extracted.detectedPublishedDate) {
            aiMetaPublishedDate = extracted.detectedPublishedDate;
          }
          if (typeof extracted.detectedTotalCount === 'number' && extracted.detectedTotalCount > 0) {
            expectedCountSum = Math.max(expectedCountSum, extracted.detectedTotalCount);
          }

          let pageCountAdded = 0;
          for (const rawRow of extracted.candidates) {
            const norm = normalizeAndValidateCandidate(
              rawRow,
              listId,
              deterministicCandidates.length,
              chunk.pageNumber
            );
            if (norm) {
              deterministicCandidates.push(norm);
              pageCountAdded += 1;
            }
          }
          if (pageCountAdded === 0 && chunk.text.trim().length > 150) {
            warnings.push(`Page ${chunk.pageNumber} yielded 0 structured candidate rows; manual verification advised.`);
          }
        } catch (err) {
          warnings.push(
            `Page ${chunk.pageNumber} extraction warning: ${
              err instanceof Error ? err.message.slice(0, 120) : 'Partial read error'
            }`
          );
        }
      }
    }
  }

  return finalizeConversionResult({
    listId,
    detectedType,
    candidates: deterministicCandidates,
    totalPagesProcessed: pageChunks.length,
    sampleText: sampleTextAll,
    sourceUrl,
    sourceFilename: activeFilename,
    authority,
    input,
    pageTitle: aiMetaTitle || pageTitle || activeFilename,
    aiMetaInstitution,
    aiMetaPublishedDate,
    expectedCandidateCount: expectedCountSum > 0 ? expectedCountSum : undefined,
    warnings,
  });
}

function finalizeConversionResult(params: {
  listId: string;
  detectedType: MeritSourceType;
  candidates: MeritCandidateRecord[];
  totalPagesProcessed: number;
  sampleText: string;
  sourceUrl: string;
  sourceFilename: string;
  authority: ReturnType<typeof verifyDomainAuthority>;
  input: MeritConversionRequestInput;
  pageTitle?: string;
  aiMetaInstitution?: string;
  aiMetaPublishedDate?: string;
  expectedCandidateCount?: number;
  warnings: string[];
}): MeritConversionResult {
  const { unique, duplicateCount } = deduplicateCandidatesExact(params.candidates);

  const availableFieldSet = new Set<string>();
  const colleges = new Set<string>();
  const districts = new Set<string>();
  const categories = new Set<string>();
  const statuses = new Set<string>();
  let incompleteCount = 0;
  let reviewRequiredCount = 0;
  let confidenceSum = 0;

  for (const c of unique) {
    confidenceSum += c.confidenceScore;
    if (c.needsReview) reviewRequiredCount += 1;
    if (!c.rollNumber && !c.applicationId && !c.trackingId && c.aggregatePercent === undefined) {
      incompleteCount += 1;
    }
    if (c.rollNumber) availableFieldSet.add('rollNumber');
    if (c.applicationId) availableFieldSet.add('applicationId');
    if (c.trackingId) availableFieldSet.add('trackingId');
    if (c.cnicMasked) availableFieldSet.add('cnicMasked');
    if (c.district) {
      availableFieldSet.add('district');
      districts.add(c.district);
    }
    if (c.matricMarks !== undefined) availableFieldSet.add('matricMarks');
    if (c.fscMarks !== undefined) availableFieldSet.add('fscMarks');
    if (c.mdcatMarks !== undefined) availableFieldSet.add('mdcatMarks');
    if (c.aggregatePercent !== undefined) availableFieldSet.add('aggregatePercent');
    if (c.overallMeritPosition !== undefined) availableFieldSet.add('overallMeritPosition');
    if (c.collegeSerialNumber !== undefined) availableFieldSet.add('collegeSerialNumber');
    if (c.allocatedCollege) {
      availableFieldSet.add('allocatedCollege');
      colleges.add(c.allocatedCollege);
    }
    if (c.category) {
      availableFieldSet.add('category');
      categories.add(c.category);
    }
    if (c.selectionStatus) {
      availableFieldSet.add('selectionStatus');
      statuses.add(c.selectionStatus);
    }
  }

  const warnings = [...params.warnings];
  if (
    params.expectedCandidateCount &&
    Math.abs(params.expectedCandidateCount - unique.length) > Math.max(2, params.expectedCandidateCount * 0.05)
  ) {
    warnings.push(
      `Candidate count reconciliation mismatch: document states ~${params.expectedCandidateCount} entries, extracted ${unique.length}.`
    );
  }

  const institutionName = inferInstitutionName(
    `${params.aiMetaInstitution || ''}\n${params.sampleText}`,
    params.authority.institutionGuess,
    params.input.institutionHint
  );
  const academicSession = inferAcademicSession(params.sampleText, params.input.sessionHint);
  const classification = detectClassification(params.sampleText, params.input.titleHint || params.pageTitle || params.sourceFilename);
  const suggestedTitle = (
    params.input.titleHint ||
    params.pageTitle ||
    params.sourceFilename.replace(/\.[^.]+$/, '') ||
    `${institutionName} Merit List ${academicSession}`
  )
    .replace(/[_-]+/g, ' ')
    .trim()
    .slice(0, 220);

  return {
    detectedSourceType: params.detectedType,
    suggestedTitle,
    institutionName,
    institutionDomain: params.authority.domain,
    officialDomainVerified: params.authority.officialDomainVerified,
    verificationStatus: params.authority.verificationStatus,
    verificationNote: params.authority.verificationNote,
    academicSession,
    classification,
    publishedDate: (params.aiMetaPublishedDate || '').slice(0, 60),
    sourceUrl: params.sourceUrl,
    sourceFilename: params.sourceFilename,
    availableFields: Array.from(availableFieldSet),
    collegesList: Array.from(colleges).sort().slice(0, 450),
    districtsList: Array.from(districts).sort().slice(0, 350),
    categoriesList: Array.from(categories).sort().slice(0, 100),
    statusesList: Array.from(statuses).sort().slice(0, 50),
    candidates: unique,
    importSummary: {
      totalDetected: params.candidates.length,
      successfullyExtracted: unique.length,
      duplicateCount,
      incompleteCount,
      reviewRequiredCount,
      totalPagesProcessed: params.totalPagesProcessed,
      averageConfidence: unique.length > 0 ? Math.round(confidenceSum / unique.length) : 0,
      ...(params.expectedCandidateCount ? { expectedCandidateCount: params.expectedCandidateCount } : {}),
      warnings: warnings.slice(0, 20),
    },
  };
}
