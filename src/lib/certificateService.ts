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
  type Unsubscribe,
} from 'firebase/firestore';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { db } from './firebase';
import { handleFirestoreError, logFirestoreListenerError, OperationType } from './firestoreErrors';
import { awaitFastWrite } from './libraryService';
import {
  BRAND_LOGO_PATH,
  getPublicAppOrigin,
  ID_PATTERN,
  sanitizeText,
} from './validation';
import type { ExamCertificate, MdcatExamAttempt } from '../types/library';

export function buildCertificateVerificationUrl(certId: string): string {
  return `${getPublicAppOrigin()}/?verifyCert=${encodeURIComponent(certId)}`;
}

export async function renderCertificateQrDataUrl(certId: string): Promise<string> {
  const url = buildCertificateVerificationUrl(certId);
  return QRCode.toDataURL(url, {
    width: 220,
    margin: 1,
    color: {
      dark: '#064E3B',
      light: '#FCFBF7',
    },
  });
}

/**
 * Automatically creates a verified certificate record deterministically tied to a completed exam attempt.
 * Prevents duplicate issuance (deterministic ID: cert_<attemptId>) and never hardcodes scores.
 */
export async function issueVerifiedCertificate(
  attempt: MdcatExamAttempt
): Promise<ExamCertificate> {
  if (!attempt?.id || !ID_PATTERN.test(attempt.id) || !ID_PATTERN.test(attempt.studentUid)) {
    throw new Error('Verified exam attempt is required before issuing a certificate.');
  }
  if (!attempt.totalQuestions || attempt.totalQuestions < 1) {
    throw new Error('Incomplete or unsubmitted test attempts cannot earn a certificate.');
  }

  const certId = `cert_${attempt.id}`.slice(0, 128);
  const certRef = doc(db, 'certificates', certId);
  try {
    const existingSnap = await getDoc(certRef);
    if (existingSnap.exists()) {
      return { ...(existingSnap.data() as Omit<ExamCertificate, 'id'>), id: existingSnap.id };
    }
  } catch {
    // Proceed to write attempt if initial read failed transiently
  }

  const issuedAtMs = attempt.createdAt?.toMillis() ?? Date.now();
  const payload = {
    id: certId,
    attemptId: attempt.id,
    examId: attempt.examId,
    examTitle: sanitizeText(attempt.examTitle || 'MDCAT Mock Examination', 200),
    studentUid: attempt.studentUid,
    studentName: sanitizeText(attempt.studentName || 'Student', 120),
    mode: attempt.mode,
    scoreOutOfTotal: attempt.scoreOutOfTotal,
    totalQuestions: attempt.totalQuestions,
    percentage: attempt.percentage,
    issuedAtMs,
    status: 'valid' as const,
    revokedReason: '',
    createdAt: serverTimestamp(),
  };

  await awaitFastWrite(
    setDoc(certRef, payload),
    OperationType.CREATE,
    `certificates/${certId}`
  );

  return {
    ...payload,
    createdAt: attempt.createdAt ?? null,
  };
}

export async function getCertificateById(certId: string): Promise<ExamCertificate | null> {
  if (!certId || !ID_PATTERN.test(certId)) return null;
  try {
    const snap = await getDoc(doc(db, 'certificates', certId));
    if (!snap.exists()) return null;
    return { ...(snap.data() as Omit<ExamCertificate, 'id'>), id: snap.id };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `certificates/${certId}`);
    return null;
  }
}

export function subscribeMyCertificates(
  studentUid: string,
  onData: (certs: ExamCertificate[]) => void
): Unsubscribe {
  if (!ID_PATTERN.test(studentUid)) {
    onData([]);
    return () => undefined;
  }
  const path = 'certificates';
  return onSnapshot(
    query(collection(db, path), where('studentUid', '==', studentUid), limit(80)),
    (snap) => {
      const items = snap.docs
        .map((d) => ({ ...(d.data() as Omit<ExamCertificate, 'id'>), id: d.id }))
        .sort((a, b) => (b.issuedAtMs || 0) - (a.issuedAtMs || 0));
      onData(items);
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, path);
      onData([]);
    }
  );
}

export function subscribeAllCertificatesForAdmin(
  onData: (certs: ExamCertificate[]) => void
): Unsubscribe {
  const path = 'certificates';
  return onSnapshot(
    query(collection(db, path), orderBy('issuedAtMs', 'desc'), limit(200)),
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as Omit<ExamCertificate, 'id'>), id: d.id })));
    },
    (err) => {
      logFirestoreListenerError(err, OperationType.LIST, path);
      onData([]);
    }
  );
}

export async function updateCertificateStatus(input: {
  certId: string;
  status: 'valid' | 'revoked';
  revokedReason?: string;
}): Promise<void> {
  if (!ID_PATTERN.test(input.certId)) return;
  await awaitFastWrite(
    updateDoc(doc(db, 'certificates', input.certId), {
      status: input.status,
      revokedReason: input.status === 'revoked' ? sanitizeText(input.revokedReason || 'Revoked by administrator', 300) : '',
    }),
    OperationType.UPDATE,
    `certificates/${input.certId}`
  );
}

export async function deleteCertificateRecord(certId: string): Promise<void> {
  if (!ID_PATTERN.test(certId)) return;
  try {
    await deleteDoc(doc(db, 'certificates', certId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `certificates/${certId}`);
  }
}

async function loadWatermarkLogoDataUrl(): Promise<string | null> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Logo load failed'));
      img.src = BRAND_LOGO_PATH;
    });
    const canvas = document.createElement('canvas');
    const size = 400;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, size, size);
    ctx.globalAlpha = 0.085;
    ctx.drawImage(img, 0, 0, size, size);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

export async function downloadCertificatePdf(cert: ExamCertificate): Promise<void> {
  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();

  // Ivory-white parchment backdrop
  pdf.setFillColor(252, 251, 247);
  pdf.rect(0, 0, width, height, 'F');

  // Outer Emerald Green frame
  pdf.setDrawColor(6, 78, 59);
  pdf.setLineWidth(2.6);
  pdf.rect(10, 10, width - 20, height - 20);

  // Inner Gold double frame
  pdf.setDrawColor(197, 155, 39);
  pdf.setLineWidth(1.1);
  pdf.rect(14, 14, width - 28, height - 28);
  pdf.setLineWidth(0.4);
  pdf.rect(16.5, 16.5, width - 33, height - 33);

  // Corner Gold Accent Squares
  const corners: [number, number][] = [
    [12.5, 12.5],
    [width - 17.5, 12.5],
    [12.5, height - 17.5],
    [width - 17.5, height - 17.5],
  ];
  pdf.setFillColor(197, 155, 39);
  corners.forEach(([cx, cy]) => {
    pdf.rect(cx, cy, 5, 5, 'F');
  });

  // Centered Subtle Watermark Logo
  const watermarkDataUrl = await loadWatermarkLogoDataUrl();
  if (watermarkDataUrl) {
    pdf.addImage(watermarkDataUrl, 'PNG', width / 2 - 45, height / 2 - 42, 90, 90);
  }

  // Header Brand
  pdf.setTextColor(6, 78, 59);
  pdf.setFont('times', 'bold');
  pdf.setFontSize(13);
  pdf.text("HASEEB'S DIGITAL LIBRARY  ·  MDCAT BLAZE", width / 2, 30, { align: 'center' });

  pdf.setTextColor(180, 130, 20);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  pdf.text('IGNITE YOUR POTENTIAL  ·  VERIFIED ACADEMIC CREDENTIAL', width / 2, 36.5, {
    align: 'center',
  });

  // Main Title
  pdf.setTextColor(6, 78, 59);
  pdf.setFont('times', 'bold');
  pdf.setFontSize(32);
  pdf.text('Certificate of Achievement', width / 2, 54, { align: 'center' });

  // Gold Divider Rule
  pdf.setDrawColor(197, 155, 39);
  pdf.setLineWidth(0.9);
  pdf.line(width / 2 - 55, 59, width / 2 + 55, 59);

  // Presentation Copy
  pdf.setTextColor(71, 85, 105);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(12);
  pdf.text('This verified certificate is proudly awarded to', width / 2, 70, {
    align: 'center',
  });

  // Student Name
  pdf.setTextColor(6, 78, 59);
  pdf.setFont('times', 'bolditalic');
  pdf.setFontSize(28);
  pdf.text(cert.studentName, width / 2, 84, { align: 'center' });

  // Underline under name
  pdf.setDrawColor(6, 78, 59);
  pdf.setLineWidth(0.4);
  pdf.line(width / 2 - 70, 88, width / 2 + 70, 88);

  // Achievement Description
  pdf.setTextColor(51, 65, 85);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(11.5);
  pdf.text(
    `for successfully completing the verified mock assessment:`,
    width / 2,
    98,
    { align: 'center' }
  );

  pdf.setTextColor(15, 23, 42);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(15);
  const splitTitle = pdf.splitTextToSize(cert.examTitle, 210);
  pdf.text(splitTitle, width / 2, 107, { align: 'center' });

  // Score Summary Pill Strip
  const boxY = 122;
  pdf.setFillColor(240, 250, 245);
  pdf.setDrawColor(6, 78, 59);
  pdf.setLineWidth(0.5);
  pdf.roundedRect(52, boxY, width - 104, 24, 3, 3, 'FD');

  const dateText = new Date(cert.issuedAtMs || Date.now()).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  pdf.setTextColor(6, 78, 59);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.text('MARKS OBTAINED', 84, boxY + 8, { align: 'center' });
  pdf.text('PERCENTAGE SCORE', width / 2, boxY + 8, { align: 'center' });
  pdf.text('COMPLETION DATE', width - 84, boxY + 8, { align: 'center' });

  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(13.5);
  pdf.text(`${cert.scoreOutOfTotal} / ${cert.totalQuestions}`, 84, boxY + 17.5, {
    align: 'center',
  });
  pdf.text(`${cert.percentage}%`, width / 2, boxY + 17.5, { align: 'center' });
  pdf.text(dateText, width - 84, boxY + 17.5, { align: 'center' });

  // Footer Signatures & QR Verification Code
  const qrDataUrl = await renderCertificateQrDataUrl(cert.id);
  pdf.addImage(qrDataUrl, 'PNG', width - 54, height - 54, 30, 30);

  pdf.setTextColor(71, 85, 105);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.text('SCAN TO VERIFY', width - 39, height - 21, { align: 'center' });

  // Founder Signature Line (Left)
  pdf.setDrawColor(100, 116, 139);
  pdf.setLineWidth(0.4);
  pdf.line(26, height - 34, 88, height - 34);
  pdf.setTextColor(6, 78, 59);
  pdf.setFont('times', 'bold');
  pdf.setFontSize(12);
  pdf.text('Muhammad Haseeb', 57, height - 37, { align: 'center' });
  pdf.setTextColor(71, 85, 105);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.text("Founder · Haseeb's Digital Library", 57, height - 28.5, { align: 'center' });

  // Certificate ID & Verification Note (Center-Bottom)
  pdf.setTextColor(71, 85, 105);
  pdf.setFont('courier', 'bold');
  pdf.setFontSize(8.5);
  pdf.text(`Certificate ID: ${cert.id}`, width / 2 - 10, height - 32, { align: 'center' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.text(
    cert.status === 'revoked' ? 'STATUS: REVOKED' : 'Verified Digital Record · MDCAT Blaze Portal',
    width / 2 - 10,
    height - 26,
    { align: 'center' }
  );

  const safeSlug = cert.studentName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'student';
  pdf.save(`MDCAT-Blaze-Certificate-${safeSlug}-${cert.id.slice(-8)}.pdf`);
}
