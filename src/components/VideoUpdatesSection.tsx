import { useMemo, useState } from 'react';
import { Film, Play, X } from 'lucide-react';
import { formatTimestamp } from '../lib/validation';
import type { VideoUpdateItem } from '../types/library';

interface VideoUpdatesSectionProps {
  videos: VideoUpdateItem[];
}

export function extractYouTubeId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      return parsed.pathname.slice(1).split('/')[0] || null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      const v = parsed.searchParams.get('v');
      if (v) return v;
      const shortsMatch = parsed.pathname.match(/\/(?:shorts|embed)\/([a-zA-Z0-9_-]{6,})/);
      if (shortsMatch?.[1]) return shortsMatch[1];
    }
    return null;
  } catch {
    return null;
  }
}

export function VideoUpdatesSection({ videos }: VideoUpdatesSectionProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [activeVideo, setActiveVideo] = useState<VideoUpdateItem | null>(null);

  const publishedVideos = useMemo(() => videos.filter((v) => v.published), [videos]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    publishedVideos.forEach((v) => {
      if (v.category) set.add(v.category);
    });
    return Array.from(set);
  }, [publishedVideos]);

  const visibleVideos = useMemo(() => {
    if (selectedCategory === 'ALL') return publishedVideos;
    return publishedVideos.filter((v) => v.category === selectedCategory);
  }, [publishedVideos, selectedCategory]);

  if (publishedVideos.length === 0) {
    return (
      <section id="video-updates-section" className="space-y-4 scroll-mt-20">
        <div className="flex items-center gap-2">
          <Film className="w-5 h-5 text-emerald-700" aria-hidden="true" />
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Video Lectures &amp; Exam Updates
            </h2>
            <p className="text-sm text-slate-600">
              Verified academic briefings, revision sessions, and announcements.
            </p>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-2">
          <Film className="w-8 h-8 text-emerald-700/70 mx-auto" aria-hidden="true" />
          <p className="font-display text-base font-bold text-slate-900">
            No video lectures published yet
          </p>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            New MDCAT revision videos and official exam briefings added by the admin will appear here.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section id="video-updates-section" className="space-y-4 scroll-mt-20">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Film className="w-5 h-5 text-emerald-700" aria-hidden="true" />
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Video Lectures &amp; Exam Updates
            </h2>
            <p className="text-sm text-slate-600">
              Verified academic briefings, revision sessions, and announcements.
            </p>
          </div>
        </div>

        {categories.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('ALL')}
              className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold whitespace-nowrap ${
                selectedCategory === 'ALL'
                  ? 'bg-emerald-800 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              All
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold whitespace-nowrap ${
                  selectedCategory === cat
                    ? 'bg-emerald-800 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {visibleVideos.map((vid) => {
          const ytId = vid.sourceType === 'youtube' ? extractYouTubeId(vid.videoUrl) : null;
          const thumb =
            vid.thumbnailUrl ||
            (ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : '');

          return (
            <article
              key={vid.id}
              className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-2xs flex flex-col justify-between"
            >
              <div>
                <button
                  type="button"
                  onClick={() => setActiveVideo(vid)}
                  className="relative w-full aspect-video bg-emerald-950 flex items-center justify-center overflow-hidden group"
                >
                  {thumb ? (
                    <img
                      src={thumb}
                      alt={vid.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <Film className="w-10 h-10 text-emerald-400/70" aria-hidden="true" />
                  )}
                  <span className="absolute inset-0 bg-black/25 group-hover:bg-black/40 transition-colors flex items-center justify-center">
                    <span className="w-12 h-12 rounded-full bg-amber-400 text-emerald-950 flex items-center justify-center shadow-lg">
                      <Play className="w-5 h-5 fill-current ml-0.5" aria-hidden="true" />
                    </span>
                  </span>
                </button>

                <div className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-bold text-emerald-800">{vid.category}</span>
                    <span className="font-mono-tabular">{formatTimestamp(vid.createdAt)}</span>
                  </div>
                  <h3 className="font-display text-base font-bold text-slate-900 line-clamp-2">
                    {vid.title}
                  </h3>
                  {vid.description && (
                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {vid.description}
                    </p>
                  )}
                </div>
              </div>

              <div className="px-4 pb-4">
                <button
                  type="button"
                  onClick={() => setActiveVideo(vid)}
                  className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 text-xs font-bold text-emerald-900 hover:bg-emerald-100 transition-colors"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  Watch Video
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Responsive Fullscreen Video Player Modal */}
      {activeVideo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-xs p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={activeVideo.title}
        >
          <div className="bg-white rounded-3xl max-w-4xl w-full overflow-hidden shadow-2xl">
            <div className="bg-emerald-950 text-white px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-amber-300">{activeVideo.category}</p>
                <h3 className="font-display text-sm sm:text-base font-bold truncate">
                  {activeVideo.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveVideo(null)}
                aria-label="Close video player"
                className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-black aspect-video w-full">
              {activeVideo.sourceType === 'youtube' && extractYouTubeId(activeVideo.videoUrl) ? (
                <iframe
                  title={activeVideo.title}
                  src={`https://www.youtube-nocookie.com/embed/${extractYouTubeId(activeVideo.videoUrl)}?autoplay=1`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              ) : (
                <video
                  src={activeVideo.videoUrl}
                  controls
                  autoPlay
                  playsInline
                  className="w-full h-full"
                />
              )}
            </div>

            {activeVideo.description && (
              <div className="p-4 sm:p-5 text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                {activeVideo.description}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
