import React, { useState } from 'react';
import {
  BookOpen,
  FileText,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import {
  compressCoverImageToDataUrl,
  extractPdfFirstPageCover,
  generateAcademicCoverDataUrl,
} from '../lib/coverUtils';
import { validateCoverImageFile } from '../lib/validation';

interface CoverImagePickerProps {
  coverUrl: string;
  onChangeCoverUrl: (url: string) => void;
  title: string;
  subject: string;
  category: string;
  resourceType: string;
  pdfFile?: File | null;
  label?: string;
}

export function CoverImagePicker({
  coverUrl,
  onChangeCoverUrl,
  title,
  subject,
  category,
  resourceType,
  pdfFile,
  label = 'Book Cover Image (instant save)',
}: CoverImagePickerProps) {
  const { showToast } = useToast();
  const [processing, setProcessing] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);

  const isDataUrl = coverUrl.startsWith('data:image/');
  const externalUrlInputValue = isDataUrl ? '' : coverUrl;

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const err = validateCoverImageFile(file);
    if (err) {
      showToast('Invalid cover image', 'error', err);
      return;
    }

    setProcessing(true);
    try {
      const compressed = await compressCoverImageToDataUrl(file);
      setPreviewFailed(false);
      onChangeCoverUrl(compressed);
      showToast('Cover ready', 'success', 'Image compressed for immediate publishing.');
    } catch (error) {
      showToast(
        'Could not process image',
        'error',
        error instanceof Error ? error.message : 'Try another JPG, PNG, or WebP image.'
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleExtractPdfPage = async () => {
    if (!pdfFile || processing) return;
    setProcessing(true);
    try {
      const extracted = await extractPdfFirstPageCover(pdfFile);
      if (extracted) {
        setPreviewFailed(false);
        onChangeCoverUrl(extracted);
        showToast('Page 1 captured', 'success', 'First page of the PDF set as the cover.');
      } else {
        showToast('Preview unavailable', 'info', 'Could not render page 1 from this PDF.');
      }
    } finally {
      setProcessing(false);
    }
  };

  const handleGenerateCover = () => {
    const generated = generateAcademicCoverDataUrl({
      title: title.trim() || 'MDCAT Study Resource',
      subject: subject.trim() || 'Medical Entry Test',
      category: category.trim() || 'MDCAT BLAZE',
      resourceType: resourceType || 'Book',
    });
    if (generated) {
      setPreviewFailed(false);
      onChangeCoverUrl(generated);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
          <ImageIcon className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
          {label}
        </span>
        {coverUrl && (
          <button
            type="button"
            onClick={() => {
              setPreviewFailed(false);
              onChangeCoverUrl('');
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:text-red-900"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Remove Cover
          </button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-4 items-start">
        {/* Live 4:3 Cover Preview */}
        <div className="w-full sm:w-44 aspect-[4/3] rounded-xl border border-slate-200 bg-emerald-950 overflow-hidden shrink-0 relative flex items-center justify-center">
          {coverUrl && !previewFailed ? (
            <img
              key={coverUrl}
              src={coverUrl}
              alt="Book cover preview"
              referrerPolicy="no-referrer"
              onError={() => setPreviewFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 p-3.5 flex flex-col justify-between text-white">
              <div className="flex items-center justify-between text-[11px] text-emerald-200/90">
                <span className="truncate font-medium">
                  {subject.trim() || 'Default Cover'}
                </span>
                <BookOpen className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
              </div>
              <div>
                <p className="font-display text-xs font-bold leading-snug line-clamp-2 text-white">
                  {title.trim() || 'No custom image set'}
                </p>
                <p className="mt-1 text-[10px] text-emerald-200/80 truncate">
                  {category || resourceType}
                </p>
              </div>
            </div>
          )}

          {processing && (
            <div className="absolute inset-0 bg-slate-950/60 flex items-center justify-center text-white text-xs font-semibold gap-1.5">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              Processing...
            </div>
          )}
        </div>

        {/* Action Controls */}
        <div className="flex-1 w-full space-y-2.5">
          <div className="flex flex-wrap gap-2">
            <label className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900 cursor-pointer transition-colors">
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{coverUrl ? 'Change Image' : 'Upload Cover Image'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={processing}
                onChange={handleFilePick}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              disabled={processing}
              onClick={handleGenerateCover}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Generate Auto Cover</span>
            </button>

            {pdfFile && (
              <button
                type="button"
                disabled={processing}
                onClick={handleExtractPdfPage}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors"
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Use PDF Page 1</span>
              </button>
            )}
          </div>

          <div>
            <input
              type="url"
              value={externalUrlInputValue}
              onChange={(e) => {
                setPreviewFailed(false);
                onChangeCoverUrl(e.target.value);
              }}
              placeholder={
                isDataUrl
                  ? 'Custom cover image attached (or paste an https:// URL to replace)'
                  : 'Or paste cover image URL (https://...)'
              }
              className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            Uploaded or generated covers compress automatically in your browser and publish
            immediately with zero wait time.
          </p>
        </div>
      </div>
    </div>
  );
}
