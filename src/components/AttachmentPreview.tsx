import { useState } from 'react';
import {
  Download,
  ExternalLink,
  Eye,
  FileText,
  Link2,
  Maximize2,
  Mic,
  Video,
  X,
} from 'lucide-react';
import {
  formatFileSize,
  getExternalDownloadUrl,
  getExternalPreviewUrl,
} from '../lib/validation';
import type { CommunityAttachmentType } from '../types/library';

interface AttachmentPreviewProps {
  attachmentType: CommunityAttachmentType;
  attachmentUrl: string;
  attachmentName: string;
  attachmentMimeType?: string;
  attachmentSizeBytes?: number;
  attachmentStoragePath?: string;
  compact?: boolean;
}

function decodeInlineText(dataUrl: string): string | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const payload = dataUrl.slice(commaIdx + 1);
    if (header.includes(';base64')) {
      const binary = atob(payload);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    }
    return decodeURIComponent(payload);
  } catch {
    return null;
  }
}

async function openDataUrlViaBlob(
  dataUrl: string,
  fileName: string,
  mode: 'open' | 'download'
): Promise<void> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = objectUrl;
  if (mode === 'download') {
    link.download = fileName || 'document';
  } else {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 60_000);
}

export function AttachmentPreview({
  attachmentType,
  attachmentUrl,
  attachmentName,
  attachmentMimeType,
  attachmentSizeBytes,
  attachmentStoragePath,
  compact = false,
}: AttachmentPreviewProps) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [showTextPreview, setShowTextPreview] = useState(false);

  if (!attachmentUrl || attachmentType === 'none') return null;

  const isDataUrl = attachmentUrl.startsWith('data:');
  const isExternalLink = attachmentStoragePath === 'external_link';

  if (attachmentType === 'image') {
    return (
      <>
        <div className="relative group rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 max-w-lg">
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            aria-label={`Expand ${attachmentName || 'shared image'}`}
          >
            <img
              src={attachmentUrl}
              alt={attachmentName || 'Shared community study image'}
              loading="lazy"
              className={`w-full object-cover ${compact ? 'max-h-52' : 'max-h-80'}`}
            />
            <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-slate-950/70 px-2.5 py-1 text-[11px] font-semibold text-white">
              <Maximize2 className="w-3 h-3" aria-hidden="true" />
              View
            </span>
          </button>
        </div>

        {lightboxOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4"
            role="dialog"
            aria-modal="true"
            onClick={() => setLightboxOpen(false)}
          >
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="Close image preview"
              className="fixed top-4 right-4 min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25"
            >
              <X className="w-6 h-6" />
            </button>
            <img
              src={attachmentUrl}
              alt={attachmentName || 'Shared study image'}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[88vh] max-w-[94vw] rounded-2xl object-contain shadow-2xl"
            />
          </div>
        )}
      </>
    );
  }

  if (attachmentType === 'voice') {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3 space-y-2 max-w-md">
        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-emerald-950">
          <span className="inline-flex items-center gap-1.5 truncate">
            <Mic className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
            <span className="truncate">{attachmentName || 'Voice Note'}</span>
          </span>
          {attachmentSizeBytes ? (
            <span className="text-[11px] text-slate-500 font-mono-tabular shrink-0">
              {formatFileSize(attachmentSizeBytes)}
            </span>
          ) : null}
        </div>
        <audio controls preload="metadata" src={attachmentUrl} className="w-full h-10" />
      </div>
    );
  }

  if (attachmentType === 'video') {
    return (
      <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-950 max-w-lg">
        <video
          controls
          preload="metadata"
          playsInline
          src={attachmentUrl}
          className={`w-full ${compact ? 'max-h-56' : 'max-h-80'}`}
        />
        <div className="bg-white px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-slate-600 border-t border-slate-100">
          <span className="inline-flex items-center gap-1.5 font-medium truncate">
            <Video className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
            <span className="truncate">{attachmentName || 'Study Video'}</span>
          </span>
          {isDataUrl ? (
            <button
              type="button"
              onClick={() =>
                void openDataUrlViaBlob(
                  attachmentUrl,
                  attachmentName || 'video.webm',
                  'download'
                )
              }
              className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:text-emerald-950 shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Save
            </button>
          ) : (
            <a
              href={attachmentUrl}
              target="_blank"
              rel="noopener noreferrer"
              download={attachmentName || 'video'}
              className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:text-emerald-950 shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Save
            </a>
          )}
        </div>
      </div>
    );
  }

  // Document attachment (PDF, DOCX, PPTX, TXT, or Cloud/Drive/YouTube Link)
  const isTextInline =
    isDataUrl &&
    ((attachmentMimeType || '').startsWith('text/') ||
      /\.(txt|md|csv)$/i.test(attachmentName || ''));
  const decodedText = isTextInline && showTextPreview ? decodeInlineText(attachmentUrl) : null;

  let youtubeId: string | null = null;
  if (isExternalLink) {
    try {
      const parsed = new URL(attachmentUrl.trim());
      const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
      if (host === 'youtu.be') {
        youtubeId = parsed.pathname.slice(1).split('/')[0] || null;
      } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
        youtubeId =
          parsed.searchParams.get('v') ||
          parsed.pathname.match(/\/(?:shorts|embed)\/([a-zA-Z0-9_-]{6,})/)?.[1] ||
          null;
      }
    } catch {
      youtubeId = null;
    }
  }

  if (isExternalLink && youtubeId) {
    return (
      <div className="rounded-2xl overflow-hidden border border-slate-200 bg-white max-w-lg shadow-2xs">
        <div className="aspect-video bg-black w-full">
          <iframe
            title={attachmentName || 'YouTube Study Video'}
            src={`https://www.youtube-nocookie.com/embed/${youtubeId}`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="w-full h-full border-0"
          />
        </div>
        <div className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-slate-700 border-t border-slate-100">
          <span className="inline-flex items-center gap-1.5 font-semibold truncate">
            <Video className="w-3.5 h-3.5 text-rose-600 shrink-0" aria-hidden="true" />
            <span className="truncate">{attachmentName || 'YouTube Video'}</span>
          </span>
          <a
            href={attachmentUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:text-emerald-950 shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            Open
          </a>
        </div>
      </div>
    );
  }

  const openHref = isExternalLink ? getExternalPreviewUrl(attachmentUrl) : attachmentUrl;
  const downloadHref = isExternalLink ? getExternalDownloadUrl(attachmentUrl) : attachmentUrl;

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-3.5 space-y-2.5 max-w-lg">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
            {isExternalLink ? (
              <Link2 className="w-5 h-5" aria-hidden="true" />
            ) : (
              <FileText className="w-5 h-5" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 truncate">
              {attachmentName || 'Study Document'}
            </p>
            <p className="text-xs text-slate-500 font-mono-tabular">
              {isExternalLink
                ? 'Cloud / Drive Link · 0 KB device RAM'
                : attachmentSizeBytes
                ? formatFileSize(attachmentSizeBytes)
                : 'Document'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isTextInline && (
            <button
              type="button"
              onClick={() => setShowTextPreview((prev) => !prev)}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
            >
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              {showTextPreview ? 'Hide' : 'Read'}
            </button>
          )}

          {isDataUrl ? (
            <>
              <button
                type="button"
                onClick={() =>
                  void openDataUrlViaBlob(
                    attachmentUrl,
                    attachmentName || 'document',
                    'open'
                  )
                }
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                Open
              </button>
              <button
                type="button"
                onClick={() =>
                  void openDataUrlViaBlob(
                    attachmentUrl,
                    attachmentName || 'document',
                    'download'
                  )
                }
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download
              </button>
            </>
          ) : (
            <>
              <a
                href={openHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                Open
              </a>
              <a
                href={downloadHref}
                download={isExternalLink ? undefined : attachmentName || 'document'}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download
              </a>
            </>
          )}
        </div>
      </div>

      {showTextPreview && decodedText !== null && (
        <pre className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-800 whitespace-pre-wrap break-words max-h-56 overflow-y-auto font-sans leading-relaxed">
          {decodedText}
        </pre>
      )}
    </div>
  );
}
