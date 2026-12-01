import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Clock,
  ExternalLink,
  Globe,
  Home,
  Plus,
  RotateCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';

interface SavedStudyLink {
  id: string;
  title: string;
  url: string;
  addedAt: number;
}

const EDUCATIONAL_PORTALS = [
  {
    title: 'UHS Lahore (University of Health Sciences)',
    url: 'https://www.uhs.edu.pk',
    category: 'Medical Admissions',
  },
  {
    title: 'PMDC (Pakistan Medical & Dental Council)',
    url: 'https://www.pmdc.pk',
    category: 'Syllabus & Policy',
  },
  {
    title: 'NUMS (National University of Medical Sciences)',
    url: 'https://numspak.edu.pk',
    category: 'Medical Admissions',
  },
  {
    title: 'KMU (Khyber Medical University)',
    url: 'https://www.kmu.edu.pk',
    category: 'Medical Admissions',
  },
  {
    title: 'Wikipedia — Human Physiology & Medical Reference',
    url: 'https://en.wikipedia.org/wiki/Portal:Medicine',
    category: 'Open Medical Encyclopedia',
  },
  {
    title: 'PubMed / NCBI Medical Literature',
    url: 'https://pubmed.ncbi.nlm.nih.gov',
    category: 'Medical Research',
  },
] as const;

interface StudyBrowserViewProps {
  onBackHome?: () => void;
}

export function StudyBrowserView({ onBackHome }: StudyBrowserViewProps = {}) {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();

  const uid = firebaseUser?.uid || 'guest';
  const bookmarksKey = `mdcat_blaze_browser_bookmarks_${uid}`;
  const historyKey = `mdcat_blaze_browser_history_${uid}`;

  const [queryText, setQueryText] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [bookmarks, setBookmarks] = useState<SavedStudyLink[]>([]);
  const [history, setHistory] = useState<SavedStudyLink[]>([]);

  // In-App Browser Workspace State
  const [navStack, setNavStack] = useState<Array<{ title: string; url: string; isGoogleSearch?: boolean }>>([]);
  const [navIndex, setNavIndex] = useState<number>(-1);
  const [iframeRefreshKey, setIframeRefreshKey] = useState(0);

  const activePage = navIndex >= 0 ? navStack[navIndex] || null : null;

  useEffect(() => {
    try {
      const bRaw = localStorage.getItem(bookmarksKey);
      const hRaw = localStorage.getItem(historyKey);
      setBookmarks(bRaw ? (JSON.parse(bRaw) as SavedStudyLink[]) : []);
      setHistory(hRaw ? (JSON.parse(hRaw) as SavedStudyLink[]) : []);
    } catch {
      setBookmarks([]);
      setHistory([]);
    }
  }, [bookmarksKey, historyKey]);

  const recordHistory = (title: string, rawUrl: string) => {
    const entry: SavedStudyLink = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: title.slice(0, 120),
      url: rawUrl,
      addedAt: Date.now(),
    };
    const nextHistory = [entry, ...history.filter((h) => h.url !== rawUrl)].slice(0, 20);
    setHistory(nextHistory);
    try {
      localStorage.setItem(historyKey, JSON.stringify(nextHistory));
    } catch {
      // ignore quota errors
    }
  };

  const openExternalTab = (rawUrl: string) => {
    const a = document.createElement('a');
    a.href = rawUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const navigateInApp = (title: string, rawUrl: string, isGoogleSearch = false) => {
    recordHistory(title, rawUrl);
    const nextStack = [...navStack.slice(0, navIndex + 1), { title, url: rawUrl, isGoogleSearch }];
    setNavStack(nextStack);
    setNavIndex(nextStack.length - 1);
    setIframeRefreshKey((k) => k + 1);
  };

  const handleOmniboxSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = queryText.trim();
    if (!raw) return;

    const looksLikeUrl =
      /^https?:\/\//i.test(raw) ||
      (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(raw) && !raw.includes(' '));

    if (looksLikeUrl) {
      try {
        const normalized = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).toString();
        navigateInApp(normalized, normalized, false);
        return;
      } catch {
        // Fallback to Google Search
      }
    }

    const googleSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(raw)}`;
    navigateInApp(`Google: ${raw}`, googleSearchUrl, true);
    openExternalTab(googleSearchUrl);
  };

  const handleSaveBookmark = (e: React.FormEvent) => {
    e.preventDefault();
    const title = customTitle.trim();
    const raw = customUrl.trim();
    if (!title || !raw) {
      showToast('Enter both title and URL', 'error');
      return;
    }
    try {
      const parsed = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new Error('Invalid protocol');
      }
      const next: SavedStudyLink[] = [
        {
          id: `${Date.now()}`,
          title: title.slice(0, 120),
          url: parsed.toString(),
          addedAt: Date.now(),
        },
        ...bookmarks.filter((b) => b.url !== parsed.toString()),
      ].slice(0, 30);
      setBookmarks(next);
      localStorage.setItem(bookmarksKey, JSON.stringify(next));
      setCustomTitle('');
      setCustomUrl('');
      showToast('Bookmark saved', 'success', title);
    } catch {
      showToast('Invalid URL', 'error', 'Please enter a valid https:// website link.');
    }
  };

  const togglePortalBookmark = (portal: { title: string; url: string }) => {
    const exists = bookmarks.some((b) => b.url === portal.url);
    const next = exists
      ? bookmarks.filter((b) => b.url !== portal.url)
      : [{ id: `${Date.now()}`, title: portal.title, url: portal.url, addedAt: Date.now() }, ...bookmarks];
    setBookmarks(next);
    try {
      localStorage.setItem(bookmarksKey, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const clearHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem(historyKey);
    } catch {
      // ignore
    }
    showToast('Browsing history cleared', 'info');
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-9 pb-24 lg:pb-10 space-y-6">
      {/* Browser Omnibox Header */}
      <section className="rounded-3xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 text-white p-5 sm:p-7 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center">
              <Globe className="w-6 h-6 text-amber-300" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-bold tracking-wider text-amber-300">
                IN-APP RESEARCH BROWSER &amp; GOOGLE SEARCH
              </p>
              <h1 className="font-display text-xl sm:text-2xl font-extrabold">
                Educational Study Browser
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {onBackHome && (
              <button
                type="button"
                onClick={onBackHome}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 px-3 text-xs font-semibold text-white mr-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Home
              </button>
            )}
            <button
              type="button"
              disabled={navIndex <= 0}
              onClick={() => setNavIndex((i) => Math.max(0, i - 1))}
              aria-label="Back"
              className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-40 flex items-center justify-center"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={navIndex >= navStack.length - 1}
              onClick={() => setNavIndex((i) => Math.min(navStack.length - 1, i + 1))}
              aria-label="Forward"
              className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-40 flex items-center justify-center"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!activePage}
              onClick={() => setIframeRefreshKey((k) => k + 1)}
              aria-label="Refresh page"
              className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-40 flex items-center justify-center"
            >
              <RotateCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setNavIndex(-1)}
              aria-label="Browser Home"
              className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center"
            >
              <Home className="w-4 h-4" />
            </button>
          </div>
        </div>

        <form onSubmit={handleOmniboxSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search Google OR enter any study URL (e.g., https://en.wikipedia.org/wiki/Nephron)..."
              className="w-full min-h-[46px] rounded-xl bg-white text-slate-900 pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300"
            />
          </div>
          <button
            type="submit"
            className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-6 py-2.5 text-sm font-bold text-emerald-950 hover:bg-amber-300 transition-colors shrink-0"
          >
            Go / Search
            <ExternalLink className="w-4 h-4" />
          </button>
        </form>
      </section>

      {/* Active Embedded In-App Browser Viewport */}
      {activePage && (
        <section className="rounded-3xl border border-emerald-950/15 bg-white overflow-hidden shadow-xs">
          <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="min-w-0 flex-1">
              <p className="font-bold text-slate-900 truncate">{activePage.title}</p>
              <p className="text-[11px] text-slate-500 truncate">{activePage.url}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openExternalTab(activePage.url)}
                className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-900"
              >
                Open in Tab
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setNavIndex(-1)}
                className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Close Frame
              </button>
            </div>
          </div>

          {activePage.isGoogleSearch ? (
            <div className="p-8 text-center space-y-4 bg-[#FCFBF7]">
              <p className="text-sm font-bold text-slate-900">
                Google Search opened securely for &ldquo;{activePage.title.replace(/^Google:\s*/, '')}&rdquo;
              </p>
              <p className="text-xs text-slate-600 max-w-lg mx-auto leading-relaxed">
                Google Search blocks inline iframe embedding for security. Use the button below to launch or re-open your Google search tab, or try Wikipedia / PubMed directly inside the frame.
              </p>
              <div className="flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => openExternalTab(activePage.url)}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-900"
                >
                  Open Google Results in Tab
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const topic = activePage.title.replace(/^Google:\s*/, '');
                    navigateInApp(
                      `Wikipedia: ${topic}`,
                      `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(topic)}`,
                      false
                    );
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-950 hover:bg-emerald-100"
                >
                  Preview on Wikipedia In-App
                </button>
              </div>
            </div>
          ) : (
            <div>
              <div className="px-4 py-1.5 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-950 flex flex-wrap items-center justify-between gap-2">
                <span>
                  If a site prevents in-app frame display (`X-Frame-Options`), tap <strong>Open in Tab</strong> on the right.
                </span>
              </div>
              <iframe
                key={`${activePage.url}-${iframeRefreshKey}`}
                title={activePage.title}
                src={activePage.url}
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                className="w-full h-[540px] bg-white border-0"
              />
            </div>
          )}
        </section>
      )}

      {/* Curated Educational Portals */}
      <section className="space-y-3">
        <h2 className="font-display text-lg font-bold text-slate-900">
          Official Pakistani Medical &amp; Study Portals
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {EDUCATIONAL_PORTALS.map((portal) => {
            const isSaved = bookmarks.some((b) => b.url === portal.url);
            return (
              <div
                key={portal.url}
                className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <p className="text-[11px] font-bold text-emerald-800">{portal.category}</p>
                  <h3 className="font-display text-sm font-bold text-slate-900 mt-0.5">
                    {portal.title}
                  </h3>
                  <p className="text-xs text-slate-500 truncate mt-1">{portal.url}</p>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => navigateInApp(portal.title, portal.url, false)}
                      className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-emerald-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-900"
                    >
                      Open In-App
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        recordHistory(portal.title, portal.url);
                        openExternalTab(portal.url);
                      }}
                      className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      title="Open in new tab"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => togglePortalBookmark(portal)}
                    aria-label={isSaved ? 'Remove bookmark' : 'Save bookmark'}
                    className="w-9 h-9 rounded-xl border border-slate-200 flex items-center justify-center text-emerald-800 hover:bg-emerald-50"
                  >
                    {isSaved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Saved Study Bookmarks */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center gap-2">
            <BookmarkCheck className="w-5 h-5 text-emerald-700" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Saved Study Links ({bookmarks.length})
            </h2>
          </div>

          <form onSubmit={handleSaveBookmark} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="text"
              placeholder="Link title"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              className="sm:col-span-4 min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs"
            />
            <input
              type="text"
              placeholder="https://..."
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              className="sm:col-span-6 min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs"
            />
            <button
              type="submit"
              className="sm:col-span-2 min-h-[40px] inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-800 px-3 text-xs font-bold text-white hover:bg-emerald-900"
            >
              <Plus className="w-3.5 h-3.5" />
              Save
            </button>
          </form>

          {bookmarks.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              Bookmark your favorite medical study pages for quick one-tap access.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {bookmarks.map((b) => (
                <li key={b.id} className="py-2.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => navigateInApp(b.title, b.url, false)}
                    className="text-left min-w-0 flex-1 hover:text-emerald-800"
                  >
                    <p className="text-xs font-bold text-slate-900 truncate">{b.title}</p>
                    <p className="text-[11px] text-slate-500 truncate">{b.url}</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => openExternalTab(b.url)}
                    aria-label="Open in new tab"
                    className="p-1.5 text-slate-400 hover:text-emerald-800"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = bookmarks.filter((x) => x.id !== b.id);
                      setBookmarks(next);
                      localStorage.setItem(bookmarksKey, JSON.stringify(next));
                    }}
                    aria-label="Remove saved link"
                    className="p-1.5 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Recent Study Browsing History */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-5 h-5 text-emerald-700" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Recent Study History ({history.length})
              </h2>
            </div>
            {history.length > 0 && (
              <button
                type="button"
                onClick={clearHistory}
                className="text-xs font-semibold text-rose-700 hover:underline"
              >
                Clear History
              </button>
            )}
          </div>

          {history.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              Searches and educational sites opened from this browser appear here locally.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {history.map((h) => (
                <li key={h.id} className="py-2.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      navigateInApp(h.title, h.url, h.url.includes('google.com/search'))
                    }
                    className="text-left min-w-0 flex-1 hover:text-emerald-800"
                  >
                    <p className="text-xs font-semibold text-slate-900 truncate">{h.title}</p>
                    <p className="text-[11px] text-slate-500 truncate">{h.url}</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => openExternalTab(h.url)}
                    aria-label="Open in new tab"
                    className="p-1 text-slate-400 hover:text-emerald-800 shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
