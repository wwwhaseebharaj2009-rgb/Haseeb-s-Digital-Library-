import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Download,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  downloadCertificatePdf,
  getCertificateById,
  renderCertificateQrDataUrl,
} from '../lib/certificateService';
import { BRAND_LOGO_PATH } from '../lib/validation';
import type { ExamCertificate } from '../types/library';

interface CertificateVerifyPageProps {
  initialCertId?: string | null;
  onBackToLibrary: () => void;
}

export function CertificateVerifyPage({
  initialCertId,
  onBackToLibrary,
}: CertificateVerifyPageProps) {
  const [lookupInput, setLookupInput] = useState(initialCertId || '');
  const [loading, setLoading] = useState(Boolean(initialCertId));
  const [cert, setCert] = useState<ExamCertificate | null>(null);
  const [searchedId, setSearchedId] = useState(initialCertId || '');
  const [qrUrl, setQrUrl] = useState('');
  const [downloading, setDownloading] = useState(false);

  const runLookup = async (idToFetch: string) => {
    const clean = idToFetch.trim();
    setSearchedId(clean);
    if (!clean) {
      setCert(null);
      setQrUrl('');
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const found = await getCertificateById(clean);
      setCert(found);
      if (found) {
        const qr = await renderCertificateQrDataUrl(found.id).catch(() => '');
        setQrUrl(qr);
      } else {
        setQrUrl('');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCertId) {
      setLookupInput(initialCertId);
      void runLookup(initialCertId);
    }
  }, [initialCertId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runLookup(lookupInput);
  };

  const handleDownload = async () => {
    if (!cert || cert.status === 'revoked') return;
    setDownloading(true);
    try {
      await downloadCertificatePdf(cert);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToLibrary}
          className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Library
        </button>

        <div className="inline-flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs font-bold text-emerald-900">
          <ShieldCheck className="w-4 h-4 text-emerald-700" />
          MDCAT Blaze Credential Registry
        </div>
      </div>

      {/* Certificate ID Lookup Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-3">
          <img
            src={BRAND_LOGO_PATH}
            alt="Haseeb's Digital Library"
            className="w-10 h-10 rounded-xl object-contain border border-amber-200 bg-[#FCFBF7] p-1"
          />
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Verify Academic Certificate
            </h1>
            <p className="text-xs sm:text-sm text-slate-600">
              Enter a Certificate ID or scan the credential QR code to confirm authenticity.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="Paste Certificate ID (e.g. cert_att_...)"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 pl-10 pr-4 text-sm font-mono-tabular focus:border-emerald-700 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="min-h-[44px] rounded-xl bg-emerald-900 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-950 disabled:opacity-60"
          >
            {loading ? 'Verifying...' : 'Verify Credential'}
          </button>
        </form>
      </section>

      {/* Verification Result Card */}
      {!loading && searchedId && !cert && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 sm:p-8 text-center space-y-2">
          <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto" />
          <h2 className="font-display text-lg font-bold text-rose-950">
            Certificate Record Not Found
          </h2>
          <p className="text-sm text-rose-800 max-w-md mx-auto">
            No verified academic credential exists for ID{' '}
            <span className="font-mono-tabular font-bold">{searchedId}</span>. Please double-check the
            ID or QR link.
          </p>
        </div>
      )}

      {!loading && cert && (
        <section
          className={`rounded-2xl border-2 p-6 sm:p-8 shadow-sm space-y-6 ${
            cert.status === 'revoked'
              ? 'border-rose-300 bg-rose-50/70'
              : 'border-emerald-800 bg-[#FCFBF7]'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
            <div className="flex items-start gap-3">
              {cert.status === 'revoked' ? (
                <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-6 h-6" />
                </div>
              ) : (
                <div className="w-12 h-12 rounded-2xl bg-emerald-900 text-amber-300 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
              )}
              <div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-xs font-bold uppercase tracking-wider ${
                    cert.status === 'revoked'
                      ? 'bg-rose-200 text-rose-900'
                      : 'bg-emerald-100 text-emerald-900'
                  }`}
                >
                  {cert.status === 'revoked' ? 'Revoked Credential' : 'Officially Verified'}
                </span>
                <h2 className="font-display text-2xl font-bold text-slate-900 mt-1.5">
                  {cert.studentName}
                </h2>
                <p className="text-sm font-medium text-slate-700 mt-0.5">{cert.examTitle}</p>
              </div>
            </div>

            {cert.status !== 'revoked' && (
              <button
                type="button"
                disabled={downloading}
                onClick={() => void handleDownload()}
                className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs sm:text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                {downloading ? 'Generating PDF...' : 'Download Verified PDF'}
              </button>
            )}
          </div>

          {cert.status === 'revoked' && (
            <div className="rounded-xl border border-rose-300 bg-white p-4 text-sm text-rose-900">
              <strong>Revocation Reason:</strong>{' '}
              {cert.revokedReason || 'This credential was revoked by platform administration.'}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Marks Obtained
              </p>
              <p className="font-mono-tabular text-xl font-extrabold text-emerald-950 mt-1">
                {cert.scoreOutOfTotal} / {cert.totalQuestions}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Accuracy Percentage
              </p>
              <p className="font-mono-tabular text-xl font-extrabold text-emerald-950 mt-1">
                {cert.percentage}%
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Issue Date
              </p>
              <p className="text-base font-bold text-slate-900 mt-1">
                {new Date(cert.issuedAtMs || Date.now()).toLocaleDateString('en-US', {
                  month: 'long',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
            <div className="flex items-center gap-3">
              <Award className="w-5 h-5 text-amber-700 shrink-0" />
              <div className="text-xs text-slate-700 space-y-0.5">
                <p className="font-bold text-slate-900">
                  Issued by Haseeb&apos;s Digital Library — MDCAT Blaze
                </p>
                <p className="font-mono-tabular">Certificate ID: {cert.id}</p>
                <p className="font-mono-tabular text-slate-500">Attempt Ref: {cert.attemptId}</p>
              </div>
            </div>

            {qrUrl && (
              <img
                src={qrUrl}
                alt="Certificate QR"
                className="w-20 h-20 rounded-lg border border-amber-300 bg-white p-1 shrink-0"
              />
            )}
          </div>
        </section>
      )}
    </div>
  );
}
