import { ExternalLink, Globe } from 'lucide-react';
import type { LinkPreviewData } from '../types/library';

interface LinkPreviewCardProps {
  linkUrl?: string;
  linkPreview?: LinkPreviewData | null;
}

export function LinkPreviewCard({ linkUrl, linkPreview }: LinkPreviewCardProps) {
  const finalUrl = linkPreview?.url || linkUrl?.trim();
  if (!finalUrl) return null;

  let domain = linkPreview?.domain || '';
  if (!domain) {
    try {
      domain = new URL(finalUrl).hostname.replace(/^www\./, '');
    } catch {
      domain = finalUrl;
    }
  }

  const title = linkPreview?.title || domain;
  const description = linkPreview?.description || '';
  const faviconUrl =
    linkPreview?.faviconUrl ||
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;

  return (
    <a
      href={finalUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="mt-3 block rounded-xl border border-emerald-900/15 bg-emerald-50/40 hover:bg-emerald-50/80 transition-colors overflow-hidden group"
    >
      <div className="flex items-stretch gap-3 p-3">
        {linkPreview?.imageUrl ? (
          <img
            src={linkPreview.imageUrl}
            alt={title}
            loading="lazy"
            className="w-20 h-20 rounded-lg object-cover border border-slate-200 shrink-0 bg-white"
          />
        ) : (
          <div className="w-12 h-12 rounded-lg border border-emerald-200 bg-white flex items-center justify-center shrink-0 self-center">
            {faviconUrl ? (
              <img src={faviconUrl} alt="" className="w-6 h-6 rounded-sm" />
            ) : (
              <Globe className="w-5 h-5 text-emerald-700" aria-hidden="true" />
            )}
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800">
            {linkPreview?.imageUrl && faviconUrl && (
              <img src={faviconUrl} alt="" className="w-3.5 h-3.5 rounded-xs shrink-0" />
            )}
            <span className="truncate">{domain}</span>
            <ExternalLink className="w-3 h-3 shrink-0 opacity-75 group-hover:translate-x-0.5 transition-transform" />
          </div>
          <p className="text-xs sm:text-sm font-bold text-slate-900 line-clamp-2 group-hover:text-emerald-950">
            {title}
          </p>
          {description && (
            <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">{description}</p>
          )}
        </div>
      </div>
    </a>
  );
}
