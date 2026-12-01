import React, { useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Share2,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  buildCertificateVerificationUrl,
  downloadCertificatePdf,
  renderCertificateQrDataUrl,
} from '../lib/certificateService';
import { BRAND_LOGO_PATH } from '../lib/validation';
import { useToast } from '../contexts/ToastContext';
import type { ExamCertificate } from '../types/library';

interface CertificateModalProps {
  certificate: ExamCertificate | null;
  onClose: () => void;
}

export function CertificateModal({ certificate, onClose }: CertificateModalProps) {
  const { showToast } = useToast();
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let active = true;
    if (!certificate) {
      setQrDataUrl('');
      return;
    }
    void renderCertificateQrDataUrl(certificate.id)
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [certificate]);

  if (!certificate) return null;

  const verifyUrl = buildCertificateVerificationUrl(certificate.id);
  const isRevoked = certificate.status === 'revoked';
  const issuedDate = new Date(certificate.issuedAtMs || Date.now()).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      await downloadCertificatePdf(certificate);
      showToast('Verified Certificate PDF downloaded.', 'success');
    } catch {
      showToast('Could not generate PDF. Please try again.', 'error');
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyVerifyLink = async () => {
    try {
      await navigator.clipboard.writeText(verifyUrl);
      showToast('Verification link copied to clipboard.', 'success');
    } catch {
      showToast('Unable to copy link automatically.', 'info');
    }
  };

  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(
    `I earned a Verified Academic Certificate on Haseeb's Digital Library — MDCAT Blaze!\n` +
      `Student: ${certificate.studentName}\n` +
      `Assessment: ${certificate.examTitle}\n` +
      `Score: ${certificate.scoreOutOfTotal}/${certificate.totalQuestions} (${certificate.percentage}%)\n` +
      `Verify Credential: ${verifyUrl}`
  )}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Verified Academic Certificate"
    >
      <div className="relative w-full max-w-4xl rounded-2xl bg-white shadow-2xl border border-amber-200 overflow-hidden my-auto">
        {/* Top Control Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 bg-emerald-950 text-white border-b border-amber-500/30">
          <div className="flex items-center gap-2.5">
            <Award className="w-5 h-5 text-amber-300" />
            <div>
              <h2 className="font-display text-sm sm:text-base font-bold">
                Verified Academic Certificate
              </h2>
              <p className="text-[11px] text-emerald-200/90 font-mono-tabular">
                ID: {certificate.id}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownloadPdf()}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              {downloading ? 'Preparing PDF...' : 'Download A4 PDF'}
            </button>
            <a
              href={whatsappShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 border border-emerald-600"
            >
              <Share2 className="w-3.5 h-3.5" />
              WhatsApp
            </a>
            <button
              type="button"
              onClick={() => void handleCopyVerifyLink()}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy Link
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close certificate preview"
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Revoked Notice */}
        {isRevoked && (
          <div className="bg-rose-50 border-b border-rose-200 px-6 py-3 flex items-center gap-2.5 text-xs sm:text-sm text-rose-900">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
            <span>
              <strong>Revoked Credential:</strong>{' '}
              {certificate.revokedReason || 'This certificate has been revoked by platform administration.'}
            </span>
          </div>
        )}

        {/* Landscape Ivory / Emerald / Gold Certificate Preview Canvas */}
        <div className="p-3 sm:p-6 bg-slate-100">
          <div className="relative rounded-xl bg-[#FCFBF7] border-4 border-[#064E3B] p-2 sm:p-3 shadow-lg">
            <div className="relative rounded-lg border-2 border-[#C59B27] p-5 sm:p-8 overflow-hidden">
              {/* Subtle Centered Logo Watermark */}
              <img
                src={BRAND_LOGO_PATH}
                alt=""
                aria-hidden="true"
                className="pointer-events-none select-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-56 h-56 sm:w-72 sm:h-72 object-contain opacity-[0.07]"
              />

              {/* Corner Accents */}
              <span className="absolute top-2 left-2 w-3 h-3 bg-[#C59B27]" />
              <span className="absolute top-2 right-2 w-3 h-3 bg-[#C59B27]" />
              <span className="absolute bottom-2 left-2 w-3 h-3 bg-[#C59B27]" />
              <span className="absolute bottom-2 right-2 w-3 h-3 bg-[#C59B27]" />

              <div className="relative z-10 text-center space-y-4">
                <div>
                  <p className="font-display text-xs sm:text-sm font-bold tracking-[0.2em] text-emerald-950 uppercase">
                    Haseeb&apos;s Digital Library · MDCAT Blaze
                  </p>
                  <p className="text-[11px] font-bold tracking-widest text-amber-700 uppercase mt-1">
                    Ignite Your Potential · Verified Academic Credential
                  </p>
                </div>

                <div className="pt-1">
                  <h3 className="font-display text-2xl sm:text-4xl font-bold text-emerald-950">
                    Certificate of Achievement
                  </h3>
                  <div className="mx-auto mt-2.5 h-0.5 w-36 bg-[#C59B27]" />
                </div>

                <p className="text-xs sm:text-sm text-slate-600 pt-1">
                  This verified certificate is proudly awarded to
                </p>

                <div className="mx-auto max-w-lg border-b border-emerald-900/40 pb-2">
                  <p className="font-display text-2xl sm:text-3xl font-bold italic text-emerald-900">
                    {certificate.studentName}
                  </p>
                </div>

                <div className="space-y-1">
                  <p className="text-xs sm:text-sm text-slate-600">
                    for successfully completing the verified mock assessment:
                  </p>
                  <p className="font-display text-base sm:text-xl font-bold text-slate-900">
                    {certificate.examTitle}
                  </p>
                </div>

                {/* Metrics Strip */}
                <div className="mx-auto max-w-2xl grid grid-cols-3 gap-2 sm:gap-4 rounded-xl bg-emerald-50/90 border border-emerald-900/25 px-3 py-3 sm:px-6">
                  <div>
                    <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-emerald-900">
                      Marks Obtained
                    </p>
                    <p className="font-mono-tabular text-sm sm:text-lg font-extrabold text-slate-900 mt-0.5">
                      {certificate.scoreOutOfTotal} / {certificate.totalQuestions}
                    </p>
                  </div>
                  <div className="border-x border-emerald-900/15 px-2">
                    <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-emerald-900">
                      Percentage Score
                    </p>
                    <p className="font-mono-tabular text-sm sm:text-lg font-extrabold text-emerald-900 mt-0.5">
                      {certificate.percentage}%
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-emerald-900">
                      Completion Date
                    </p>
                    <p className="text-xs sm:text-base font-bold text-slate-900 mt-0.5">
                      {issuedDate}
                    </p>
                  </div>
                </div>

                {/* Footer Signatures + QR */}
                <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-5 text-left">
                  <div className="text-center sm:text-left">
                    <p className="font-display text-base font-bold text-emerald-950 border-b border-slate-400 pb-1 px-4 sm:px-0">
                      Muhammad Haseeb
                    </p>
                    <p className="text-[11px] text-slate-600 mt-1">
                      Founder · Haseeb&apos;s Digital Library
                    </p>
                  </div>

                  <div className="text-center space-y-1">
                    <div
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold border ${
                        isRevoked
                          ? 'bg-rose-50 text-rose-800 border-rose-200'
                          : 'bg-emerald-50 text-emerald-900 border-emerald-200'
                      }`}
                    >
                      {isRevoked ? (
                        <ShieldAlert className="w-3.5 h-3.5" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                      )}
                      {isRevoked ? 'Revoked Credential' : 'Authenticity Verified'}
                    </div>
                    <p className="font-mono-tabular text-[11px] text-slate-600">
                      {certificate.id}
                    </p>
                    <a
                      href={verifyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 hover:underline"
                    >
                      Public Verification Page
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  <div className="flex flex-col items-center">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt={`QR code verifying certificate ${certificate.id}`}
                        className="w-20 h-20 rounded-lg border border-emerald-900/20 bg-white p-1"
                      />
                    ) : (
                      <div className="w-20 h-20 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-[10px] text-slate-400">
                        QR Ready
                      </div>
                    )}
                    <span className="text-[9px] font-bold tracking-wider uppercase text-slate-600 mt-1">
                      Scan to Verify
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
