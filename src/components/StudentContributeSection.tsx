import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Clock,
  FileText,
  Link2,
  Loader2,
  Send,
  Share2,
  Trophy,
  Upload,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  submitStudentContribution,
  subscribeContributors,
  subscribeMyContributions,
} from '../lib/libraryService';
import {
  BADGE_TIERS,
  FIELD_LIMITS,
  formatFileSize,
  formatTimestamp,
  formatUploadSpeed,
  getNextBadgeProgress,
  getNextShareBadgeProgress,
  RESOURCE_TYPES,
  SHARE_BADGE_TIERS,
  titleFromFilename,
  validateExternalPdfUrl,
  validatePdfFile,
  validatePdfSignature,
} from '../lib/validation';
import type {
  CategoryItem,
  ContributionItem,
  ContributorBadge,
  ReferralItem,
  ResourceType,
  ShareStat,
  UploadSource,
} from '../types/library';

interface StudentContributeSectionProps {
  categories: CategoryItem[];
  shareStats: ShareStat[];
  myShareStat?: ShareStat;
  myReferrals: ReferralItem[];
  onOpenShareLibrary: () => void;
}

export const StudentContributeSection = memo(function StudentContributeSection({
  categories,
  shareStats,
  myShareStat,
  myReferrals,
  onOpenShareLibrary,
}: StudentContributeSectionProps) {
  const { firebaseUser, profile } = useAuth();
  const { showToast } = useToast();

  const [myContributions, setMyContributions] = useState<ContributionItem[]>([]);
  const [contributors, setContributors] = useState<ContributorBadge[]>([]);

  const [uploadSource, setUploadSource] = useState<UploadSource>('link');
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('');
  const [resourceType, setResourceType] = useState<ResourceType>('Notes');
  const [description, setDescription] = useState('');
  const [keywords, setKeywords] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [textContent, setTextContent] = useState('');
  const [pdfFile, setPdfFile] = useState<File | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadSpeedBps, setUploadSpeedBps] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const cancelContribUploadRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsubMine = subscribeMyContributions(firebaseUser.uid, setMyContributions);
    const unsubBoard = subscribeContributors(setContributors);
    return () => {
      unsubMine();
      unsubBoard();
    };
  }, [firebaseUser]);

  const myBadgeRecord = useMemo(
    () => contributors.find((c) => c.uid === firebaseUser?.uid),
    [contributors, firebaseUser?.uid]
  );

  const approvedCount = myBadgeRecord?.approvedCount ?? 0;
  const badgeProgress = useMemo(() => getNextBadgeProgress(approvedCount), [approvedCount]);

  const shareCount = myShareStat?.shareCount ?? 0;
  const shareProgress = useMemo(() => getNextShareBadgeProgress(shareCount), [shareCount]);

  const effectiveCategory = category || categories[0]?.name || 'Other Study Materials';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const err = validatePdfFile(file) || (await validatePdfSignature(file));
    if (err) {
      showToast('Invalid PDF file', 'error', err);
      e.target.value = '';
      return;
    }
    setPdfFile(file);
    setUploadError('');
    if (!title.trim()) {
      setTitle(titleFromFilename(file.name));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !firebaseUser) return;
    setUploadError('');

    if (!title.trim()) {
      setUploadError('Please enter a resource title.');
      return;
    }
    if (!subject.trim()) {
      setUploadError('Please enter the academic subject.');
      return;
    }

    if (uploadSource === 'link') {
      const linkErr = validateExternalPdfUrl(externalUrl);
      if (linkErr) {
        setUploadError(linkErr);
        return;
      }
    } else if (uploadSource === 'notes') {
      if (textContent.trim().length < 20) {
        setUploadError('Please write at least 20 characters of study notes.');
        return;
      }
    } else if (uploadSource === 'file') {
      if (!pdfFile) {
        setUploadError('Please select a PDF file, or switch to Cloud Link / Study Notes.');
        return;
      }
    }

    setSubmitting(true);
    setUploadProgress(0);
    setUploadSpeedBps(0);
    cancelContribUploadRef.current = null;

    const studentName =
      profile?.fullName ||
      firebaseUser.displayName ||
      firebaseUser.email?.split('@')[0] ||
      'Student';

    try {
      await submitStudentContribution({
        title: title.trim(),
        subject: subject.trim(),
        category: effectiveCategory,
        resourceType,
        description: description.trim(),
        keywords: keywords.trim(),
        uploadSource,
        pdfFile,
        externalUrl: externalUrl.trim(),
        textContent: textContent.trim(),
        submittedBy: firebaseUser.uid,
        submittedByName: studentName,
        onProgressDetail: (info) => {
          setUploadProgress(info.percent);
          setUploadSpeedBps(info.speedBps);
        },
        onCancelReady: (fn) => {
          cancelContribUploadRef.current = fn;
        },
      });

      showToast(
        'Submitted for review',
        'success',
        'Your contribution is now under review in the Administrator Portal.'
      );
      setTitle('');
      setSubject('');
      setDescription('');
      setKeywords('');
      setExternalUrl('');
      setTextContent('');
      setPdfFile(null);
      setUploadProgress(0);
      setUploadSpeedBps(0);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to submit contribution.';
      setUploadError(message);
      showToast('Submission failed', 'error', message);
    } finally {
      cancelContribUploadRef.current = null;
      setSubmitting(false);
    }
  };

  return (
    <section id="contribute-section" className="space-y-6 scroll-mt-20">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
            Contribute Study Materials &amp; Earn Badges
          </h2>
          <p className="text-sm text-slate-600">
            Share helpful notes, past papers, or cloud PDF links. Approved submissions earn
            recognition badges.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Contribute Submission Form */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 space-y-5 shadow-2xs">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700">
              Choose Upload Method
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setUploadSource('link');
                  setUploadError('');
                }}
                className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                  uploadSource === 'link'
                    ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Link2 className="w-4 h-4 shrink-0" />
                <span>Drive / Cloud Link</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setUploadSource('notes');
                  setUploadError('');
                }}
                className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                  uploadSource === 'notes'
                    ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <FileText className="w-4 h-4 shrink-0" />
                <span>Write Study Notes</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setUploadSource('file');
                  setUploadError('');
                }}
                className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                  uploadSource === 'file'
                    ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>Upload PDF File</span>
              </button>
            </div>
          </div>

          {uploadError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900 space-y-2"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <p className="font-medium leading-relaxed">{uploadError}</p>
              </div>
              {uploadSource === 'file' && (
                <div className="flex flex-wrap gap-2 pl-6">
                  <button
                    type="button"
                    onClick={() => {
                      setUploadSource('link');
                      setUploadError('');
                    }}
                    className="font-semibold underline text-red-800 hover:text-red-950"
                  >
                    Switch to Google Drive / Cloud Link
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUploadSource('notes');
                      setUploadError('');
                    }}
                    className="font-semibold underline text-red-800 hover:text-red-950"
                  >
                    Switch to Study Notes
                  </button>
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Title *
                </label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.book.titleMax}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Nervous Coordination High-Yield Notes"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Subject *
                </label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.book.subjectMax}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g., Biology, Physics, Chemistry"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Category *
                </label>
                <select
                  value={effectiveCategory}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                >
                  {categories.length === 0 ? (
                    <option value="Other Study Materials">Other Study Materials</option>
                  ) : (
                    categories.map((cat) => (
                      <option key={cat.id} value={cat.name}>
                        {cat.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Resource Type *
                </label>
                <select
                  value={resourceType}
                  onChange={(e) => setResourceType(e.target.value as ResourceType)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                >
                  {RESOURCE_TYPES.map((rt) => (
                    <option key={rt} value={rt}>
                      {rt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {uploadSource === 'link' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Google Drive or Direct PDF URL *
                </label>
                <input
                  type="url"
                  required
                  maxLength={FIELD_LIMITS.book.urlMax}
                  value={externalUrl}
                  onChange={(e) => setExternalUrl(e.target.value)}
                  placeholder="https://drive.google.com/file/d/.../view or https://.../notes.pdf"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
                <p className="mt-1 text-xs text-slate-500">
                  Google Drive links work automatically in the in-app reader when shared as
                  &ldquo;Anyone with the link&rdquo;.
                </p>
              </div>
            )}

            {uploadSource === 'notes' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Study Notes / Summary Content *
                </label>
                <textarea
                  rows={6}
                  required
                  maxLength={FIELD_LIMITS.book.textContentMax}
                  value={textContent}
                  onChange={(e) => setTextContent(e.target.value)}
                  placeholder="Paste or write formulas, key definitions, mnemonics, or chapter notes..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
            )}

            {uploadSource === 'file' && (
              <div className="rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40 p-4">
                <label className="block text-xs font-semibold text-emerald-950 mb-2">
                  Select PDF Document (Unlimited size · Resumable upload)
                </label>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={handleFileChange}
                  className="block w-full text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-800 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-emerald-900"
                />
                {pdfFile && (
                  <p className="mt-2 text-xs text-emerald-800 font-medium truncate font-mono-tabular">
                    Selected: {pdfFile.name} ({formatFileSize(pdfFile.size)})
                  </p>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Short Description
              </label>
              <textarea
                rows={2}
                maxLength={FIELD_LIMITS.book.descriptionMax}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Briefly describe what students will learn from this resource..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            {submitting && uploadSource === 'file' && (
              <div className="space-y-1.5">
                <div className="flex flex-wrap justify-between gap-2 text-xs font-semibold text-emerald-900">
                  <span>Uploading PDF for review...</span>
                  <div className="flex items-center gap-3 font-mono-tabular">
                    <span>
                      {uploadProgress}% · {formatUploadSpeed(uploadSpeedBps)}
                    </span>
                    <button
                      type="button"
                      onClick={() => cancelContribUploadRef.current?.()}
                      className="text-red-700 underline hover:text-red-900 font-sans"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
                <div className="h-2 rounded-full bg-emerald-100 overflow-hidden">
                  <div
                    className="h-full bg-emerald-700 transition-all"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 transition-colors"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Submitting for Review...
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  Submit Resource for Admin Review
                </>
              )}
            </button>
          </form>
        </div>

        {/* Right: Student Badges, Milestones & My Contributions */}
        <div className="lg:col-span-5 space-y-6">
          {/* Earned Badge Card */}
          <div className="rounded-2xl border border-emerald-200 bg-white p-6 space-y-4 shadow-2xs">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-emerald-800">Your Contributor Status</p>
                <h3 className="font-display text-xl font-bold text-slate-900 mt-0.5">
                  {badgeProgress.currentBadge}
                </h3>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                <Award className="w-6 h-6" aria-hidden="true" />
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-600 font-mono-tabular">
              <span>{approvedCount} approved contribution{approvedCount === 1 ? '' : 's'}</span>
              {badgeProgress.nextBadge ? (
                <span>
                  {badgeProgress.remaining} more for {badgeProgress.nextBadge}
                </span>
              ) : (
                <span className="text-emerald-700 font-semibold">Highest tier earned</span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
              {[...BADGE_TIERS].reverse().map((tier) => {
                const earned = approvedCount >= tier.minCount;
                return (
                  <div
                    key={tier.name}
                    className={`rounded-xl border p-2.5 text-xs ${
                      earned
                        ? tier.toneClass
                        : 'border-slate-200 bg-slate-50/70 text-slate-500'
                    }`}
                  >
                    <p className="font-bold truncate">{tier.name}</p>
                    <p className="mt-0.5 opacity-85">{tier.subtitle}</p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* My Submissions Tracker */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3 shadow-2xs">
            <h3 className="font-display text-base font-bold text-slate-900">
              My Submissions ({myContributions.length})
            </h3>
            {myContributions.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed">
                You haven&apos;t submitted a resource yet. Share helpful study material on the
                left to start earning contributor badges.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                {myContributions.map((item) => (
                  <li key={item.id} className="py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {item.title}
                      </p>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${
                          item.status === 'approved'
                            ? 'text-emerald-700'
                            : item.status === 'rejected'
                            ? 'text-red-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {item.status === 'approved' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : item.status === 'rejected' ? (
                          <XCircle className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        {item.status === 'approved'
                          ? 'Approved'
                          : item.status === 'rejected'
                          ? 'Declined'
                          : 'Under Review'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 font-mono-tabular">
                      {item.category} · {formatTimestamp(item.createdAt)}
                    </p>
                    {item.adminNote && (
                      <p className="text-xs text-slate-600 bg-slate-50 rounded-lg px-2.5 py-1.5">
                        Admin note: {item.adminNote}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Top Community Contributors */}
          {contributors.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3 shadow-2xs">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-600" aria-hidden="true" />
                <h3 className="font-display text-base font-bold text-slate-900">
                  Top Student Contributors
                </h3>
              </div>
              <ul className="divide-y divide-slate-100">
                {contributors.slice(0, 5).map((c) => (
                  <li key={c.uid} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{c.displayName}</p>
                      <p className="text-emerald-800 font-medium">{c.badge}</p>
                    </div>
                    <span className="font-mono-tabular font-semibold text-slate-600 shrink-0">
                      {c.approvedCount} approved
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Share & Earn Ambassador Badges */}
          <div className="rounded-2xl border border-emerald-200 bg-white p-6 space-y-4 shadow-2xs">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-emerald-800">
                  Share &amp; Earn Ambassador Badges
                </p>
                <h3 className="font-display text-xl font-bold text-slate-900 mt-0.5">
                  {shareProgress.currentBadge}
                </h3>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-emerald-800 text-white flex items-center justify-center shrink-0">
                <Share2 className="w-5 h-5" aria-hidden="true" />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 font-mono-tabular">
              <span>
                {shareCount} verified {shareCount === 1 ? 'share' : 'shares'} ·{' '}
                {myReferrals.length} {myReferrals.length === 1 ? 'friend' : 'friends'} joined
              </span>
              {shareProgress.nextBadge ? (
                <span>
                  {shareProgress.remaining} more for {shareProgress.nextBadge}
                </span>
              ) : (
                <span className="text-emerald-700 font-semibold">Highest tier earned</span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
              {[...SHARE_BADGE_TIERS].reverse().map((tier) => {
                const earned = shareCount >= tier.minCount;
                return (
                  <div
                    key={tier.name}
                    className={`rounded-xl border p-2.5 text-xs ${
                      earned
                        ? tier.toneClass
                        : 'border-slate-200 bg-slate-50/70 text-slate-500'
                    }`}
                  >
                    <p className="font-bold truncate">{tier.name}</p>
                    <p className="mt-0.5 opacity-85">{tier.subtitle}</p>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onOpenShareLibrary}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 transition-colors"
            >
              <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Share Library &amp; Earn Badges</span>
            </button>

            {shareStats.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Users className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Top Library Sharers</span>
                </div>
                <ul className="divide-y divide-slate-100">
                  {shareStats.slice(0, 5).map((s) => (
                    <li key={s.uid} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{s.displayName}</p>
                        <p className="text-emerald-800 font-medium">{s.badge}</p>
                      </div>
                      <span className="font-mono-tabular font-semibold text-slate-600 shrink-0">
                        {s.shareCount} {s.shareCount === 1 ? 'share' : 'shares'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
});
