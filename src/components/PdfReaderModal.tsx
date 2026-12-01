import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
  PDFPageProxy,
} from 'pdfjs-dist';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  Share2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { StudyTimerControls } from '../hooks/useStudyTimer';
import {
  formatTimerClock,
  getExternalDownloadUrl,
  getExternalPreviewUrl,
  isLowMemoryDevice,
} from '../lib/validation';
import type { BookResource, ReadingProgress, ReadingStatus } from '../types/library';

interface PdfReaderModalProps {
  book: BookResource | null;
  initialProgress?: ReadingProgress | null;
  onSaveProgress?: (
    book: BookResource,
    currentPage: number,
    totalPages: number,
    statusOverride?: ReadingStatus
  ) => void;
  timer?: StudyTimerControls;
  onClose: () => void;
  onDownload: (book: BookResource) => void;
  onShare?: (book: BookResource) => void;
}

export function PdfReaderModal({
  book,
  initialProgress,
  onSaveProgress,
  timer,
  onClose,
  onDownload,
  onShare,
}: PdfReaderModalProps) {
  const modalRootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pdfDocRef = useRef<PDFDocumentProxy | null>(null);

  const [loadingPdf, setLoadingPdf] = useState(true);
  const [renderingPage, setRenderingPage] = useState(false);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [zoomScale, setZoomScale] = useState(1.0);
  const [useFallbackViewer, setUseFallbackViewer] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [notesFontSize, setNotesFontSize] = useState(16);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const isNotesResource = book?.uploadSource === 'notes' || (!book?.pdfUrl && Boolean(book?.textContent));
  const isExternalLink = book?.uploadSource === 'link' || book?.storagePath === 'external_link';
  const initialPageRef = useRef<number>(1);
  const progressDirtyRef = useRef<boolean>(false);

  useEffect(() => {
    initialPageRef.current = initialProgress?.currentPage ?? 1;
  }, [book?.id]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    const el = modalRootRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen denial on browsers/iOS WebViews that block requestFullscreen
    }
  }, []);

  useEffect(() => {
    if (!book) return;
    if (isNotesResource) {
      setLoadingPdf(false);
      setUseFallbackViewer(false);
      setNumPages(1);
      setCurrentPage(1);
      onSaveProgress?.(
        book,
        1,
        1,
        initialProgress?.status === 'completed' ? 'completed' : 'reading'
      );
      return;
    }
    if (isExternalLink) {
      setLoadingPdf(false);
      setUseFallbackViewer(true);
      setErrorMessage('');
      setNumPages(1);
      setCurrentPage(1);
      onSaveProgress?.(
        book,
        1,
        1,
        initialProgress?.status === 'completed' ? 'completed' : 'reading'
      );
      return;
    }

    let cancelled = false;
    let loadingTask: PDFDocumentLoadingTask | null = null;

    setLoadingPdf(true);
    setUseFallbackViewer(false);
    setErrorMessage('');
    setCurrentPage(Math.max(1, initialPageRef.current));
    setNumPages(0);
    setZoomScale(1.0);
    progressDirtyRef.current = false;

    const load = async () => {
      try {
        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/build/pdf.worker.min.mjs',
          import.meta.url
        ).toString();

        loadingTask = pdfjsLib.getDocument({
          url: book.pdfUrl,
          withCredentials: false,
          disableAutoFetch: true,
          disableStream: false,
          rangeChunkSize: 65536,
        });
        const pdfDoc = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }
        pdfDocRef.current = pdfDoc;
        const restored = Math.min(Math.max(1, initialPageRef.current), pdfDoc.numPages);
        setNumPages(pdfDoc.numPages);
        setCurrentPage(restored);
        setLoadingPdf(false);
        onSaveProgress?.(book, restored, pdfDoc.numPages);
      } catch (err) {
        if (cancelled) return;
        console.warn('PDF.js direct load fallback triggered:', err);
        setUseFallbackViewer(true);
        setErrorMessage(
          'Using embedded document viewer. If the document preview does not load inside the frame, tap Retry, Open Tab, or Download.'
        );
        setLoadingPdf(false);
      }
    };

    void load();

    return () => {
      cancelled = true;
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      const docRef = pdfDocRef.current;
      pdfDocRef.current = null;
      if (docRef) {
        void docRef.cleanup().catch(() => {});
      }
      if (loadingTask) {
        void loadingTask.destroy().catch(() => {});
      }
    };
  }, [book, isNotesResource, isExternalLink, reloadNonce]);

  useEffect(() => {
    if (!book || isNotesResource || loadingPdf || useFallbackViewer || !pdfDocRef.current) return;
    let cancelled = false;

    const render = async () => {
      const pdfDoc = pdfDocRef.current;
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!pdfDoc || !canvas || !container) return;

      setRenderingPage(true);
      let renderedPage: PDFPageProxy | null = null;
      try {
        const page = await pdfDoc.getPage(currentPage);
        renderedPage = page;
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const availableWidth = Math.max(280, container.clientWidth - 24);
        const fitScale = Math.min(availableWidth / baseViewport.width, 1.5);
        const targetScale = fitScale * zoomScale;

        const lowMem = isLowMemoryDevice();
        const dpr = lowMem
          ? Math.min(window.devicePixelRatio || 1, 1.15)
          : Math.min(window.devicePixelRatio || 1, 1.75);
        const viewport = page.getViewport({ scale: targetScale * dpr });

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
        canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        await page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        }).promise;
      } catch (err) {
        console.warn('Page render failed:', err);
      } finally {
        try {
          renderedPage?.cleanup();
        } catch {
          // Ignore page cleanup errors
        }
        if (!cancelled) setRenderingPage(false);
      }
    };

    void render();

    return () => {
      cancelled = true;
    };
  }, [book, isNotesResource, loadingPdf, useFallbackViewer, currentPage, zoomScale]);

  // Debounced auto-save when student turns pages in PDF.js
  useEffect(() => {
    if (!book || isNotesResource || isExternalLink || loadingPdf || useFallbackViewer || numPages <= 0) {
      return;
    }
    if (!progressDirtyRef.current) return;
    const handle = window.setTimeout(() => {
      progressDirtyRef.current = false;
      onSaveProgress?.(book, currentPage, numPages);
    }, 700);
    return () => window.clearTimeout(handle);
  }, [book, isNotesResource, isExternalLink, loadingPdf, useFallbackViewer, currentPage, numPages, onSaveProgress]);

  const handleCloseModal = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    if (book && numPages > 0 && !isNotesResource && !isExternalLink && !useFallbackViewer && progressDirtyRef.current) {
      progressDirtyRef.current = false;
      onSaveProgress?.(book, currentPage, numPages);
    }
    onClose();
  };

  useEffect(() => {
    if (!book) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleCloseModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [book, currentPage, numPages]);

  if (!book) return null;

  const isCompleted = initialProgress?.status === 'completed';
  const previewIframeUrl = getExternalPreviewUrl(book.pdfUrl);
  const directDownloadHref = isExternalLink ? getExternalDownloadUrl(book.pdfUrl) : book.pdfUrl;

  const handleToggleCompleted = () => {
    const safeTotal = Math.max(1, numPages || initialProgress?.totalPages || 1);
    const safePage = Math.max(1, Math.min(safeTotal, currentPage || 1));
    const nextStatus: ReadingStatus = isCompleted ? 'reading' : 'completed';
    onSaveProgress?.(
      book,
      nextStatus === 'completed' ? safeTotal : safePage,
      safeTotal,
      nextStatus
    );
  };

  return (
    <div
      ref={modalRootRef}
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/90 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-reader-title"
    >
      {/* Top Reader Toolbar */}
      <div className="bg-emerald-950 text-white border-b border-emerald-800/80 px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2
            id="pdf-reader-title"
            className="font-display text-sm sm:text-base font-bold text-white truncate"
          >
            {book.title}
          </h2>
          <p className="text-xs text-emerald-200/85 truncate">
            {book.category} · {book.subject} · {book.resourceType}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Live Study Timer Mini Control */}
          {timer && (
            <button
              type="button"
              onClick={timer.toggleStartPause}
              title={timer.running ? 'Pause study timer' : 'Start study timer'}
              className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-mono-tabular font-semibold transition-colors ${
                timer.running
                  ? 'border-amber-400/70 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25'
                  : 'border-emerald-700 bg-emerald-900/80 text-emerald-100 hover:bg-emerald-800'
              }`}
            >
              {timer.running ? (
                <Pause className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <Clock className="w-3.5 h-3.5 shrink-0 hidden sm:inline" aria-hidden="true" />
              <span>{formatTimerClock(timer.displaySeconds)}</span>
            </button>
          )}

          {/* Mark Completed / In Progress Toggle */}
          {onSaveProgress && (
            <button
              type="button"
              onClick={handleToggleCompleted}
              className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs sm:text-sm font-semibold transition-colors ${
                isCompleted
                  ? 'border-emerald-400 bg-emerald-600/30 text-emerald-100 hover:bg-emerald-600/45'
                  : 'border-emerald-700 bg-emerald-900/80 text-emerald-100 hover:bg-emerald-800'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden md:inline">
                {isCompleted ? 'Completed' : 'Mark Complete'}
              </span>
            </button>
          )}

          {isNotesResource ? (
            <div className="flex items-center gap-1 bg-emerald-900/80 rounded-xl p-1">
              <button
                type="button"
                onClick={() => setNotesFontSize((s) => Math.max(13, s - 1))}
                aria-label="Decrease text size"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-xs font-bold hover:bg-emerald-800"
              >
                A-
              </button>
              <button
                type="button"
                onClick={() => setNotesFontSize((s) => Math.min(24, s + 1))}
                aria-label="Increase text size"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-xs font-bold hover:bg-emerald-800"
              >
                A+
              </button>
            </div>
          ) : (
            !useFallbackViewer &&
            numPages > 0 && (
              <div className="hidden md:flex items-center gap-1 bg-emerald-900/80 rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => setZoomScale((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
                  aria-label="Zoom out"
                  className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-emerald-800 transition-colors"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="px-2 text-xs font-mono-tabular">
                  {Math.round(zoomScale * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoomScale((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))}
                  aria-label="Zoom in"
                  className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-emerald-800 transition-colors"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
              </div>
            )
          )}

          {onShare && (
            <button
              type="button"
              onClick={() => onShare(book)}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-600 bg-emerald-900/90 px-3 py-2 text-xs sm:text-sm font-semibold text-emerald-50 hover:bg-emerald-800 transition-colors"
            >
              <Share2 className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Share</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onDownload(book)}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-500 transition-colors"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Download</span>
          </button>

          {!isNotesResource && book.pdfUrl && (
            <a
              href={directDownloadHref}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-900 px-3 py-2 text-xs sm:text-sm font-medium text-emerald-50 hover:bg-emerald-800 transition-colors"
              title="Open document in external browser tab"
            >
              <ExternalLink className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Open Tab</span>
            </a>
          )}

          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen reading mode'}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen reading'}
            className="min-h-[40px] min-w-[40px] hidden sm:inline-flex items-center justify-center rounded-xl border border-emerald-700 bg-emerald-900 text-white hover:bg-emerald-800 transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={handleCloseModal}
            aria-label="Close document reader"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-emerald-700 bg-emerald-900 text-white hover:bg-emerald-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Reader Viewport */}
      <div
        ref={containerRef}
        className="flex-1 overflow-auto p-3 sm:p-6 flex flex-col items-center justify-start"
      >
        {isNotesResource ? (
          <article className="w-full max-w-3xl rounded-2xl bg-white text-slate-900 p-6 sm:p-10 shadow-2xl space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 pb-3 border-b border-slate-100">
              <FileText className="w-4 h-4" aria-hidden="true" />
              <span>
                {book.category} · {book.subject} · Study Notes
              </span>
            </div>
            <h3 className="font-display text-2xl font-bold text-slate-900">{book.title}</h3>
            {book.description && (
              <p className="text-sm text-slate-600 leading-relaxed">{book.description}</p>
            )}
            <div
              style={{ fontSize: `${notesFontSize}px` }}
              className="pt-3 border-t border-slate-100 text-slate-800 leading-relaxed whitespace-pre-wrap break-words"
            >
              {book.textContent || 'No study notes text provided.'}
            </div>
          </article>
        ) : loadingPdf ? (
          <div className="my-auto flex flex-col items-center gap-3 text-emerald-100">
            <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />
            <p className="text-sm font-medium">Loading PDF document...</p>
          </div>
        ) : useFallbackViewer ? (
          <div className="w-full max-w-5xl flex-1 flex flex-col gap-3 min-h-[70vh]">
            {errorMessage && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-950/90 border border-emerald-700 px-4 py-2.5 text-xs text-emerald-100">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {!isExternalLink && (
                    <button
                      type="button"
                      onClick={() => setReloadNonce((n) => n + 1)}
                      className="inline-flex items-center gap-1 font-semibold underline hover:text-white"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      Retry PDF Reader
                    </button>
                  )}
                  <a
                    href={book.pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline font-semibold whitespace-nowrap"
                  >
                    Open Directly
                  </a>
                </div>
              </div>
            )}
            <iframe
              title={book.title}
              src={previewIframeUrl}
              className="w-full flex-1 min-h-[72vh] rounded-xl bg-white border border-slate-700"
            />
          </div>
        ) : (
          <div className="relative flex flex-col items-center">
            {renderingPage && (
              <div className="mb-2 inline-flex items-center gap-2 text-xs text-emerald-200">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Rendering page {currentPage}...
              </div>
            )}
            <canvas
              ref={canvasRef}
              className="rounded-lg shadow-2xl bg-white max-w-full"
            />
          </div>
        )}
      </div>

      {/* Bottom Mobile-Friendly Page Controls */}
      {!isNotesResource && !useFallbackViewer && numPages > 0 && (
        <div className="bg-emerald-950 text-white border-t border-emerald-800/80 px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1 md:hidden">
            <button
              type="button"
              onClick={() => setZoomScale((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
              aria-label="Zoom out"
              className="w-10 h-10 rounded-xl bg-emerald-900 flex items-center justify-center"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoomScale((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))}
              aria-label="Zoom in"
              className="w-10 h-10 rounded-xl bg-emerald-900 flex items-center justify-center"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-3 mx-auto">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => {
                progressDirtyRef.current = true;
                setCurrentPage((p) => Math.max(1, p - 1));
              }}
              className="min-h-[42px] inline-flex items-center gap-1 rounded-xl bg-emerald-800 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
              Prev
            </button>

            <div className="flex items-center gap-1.5 text-sm font-mono-tabular">
              <span>Page</span>
              <input
                type="number"
                min={1}
                max={numPages}
                value={currentPage}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (v >= 1 && v <= numPages) {
                    progressDirtyRef.current = true;
                    setCurrentPage(v);
                  }
                }}
                aria-label="Current page number"
                className="w-14 h-9 rounded-lg bg-emerald-900 border border-emerald-700 text-center text-white text-sm"
              />
              <span className="text-emerald-200">of {numPages}</span>
            </div>

            <button
              type="button"
              disabled={currentPage >= numPages}
              onClick={() => {
                progressDirtyRef.current = true;
                setCurrentPage((p) => Math.min(numPages, p + 1));
              }}
              className="min-h-[42px] inline-flex items-center gap-1 rounded-xl bg-emerald-800 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="hidden md:block w-24" aria-hidden="true" />
        </div>
      )}
    </div>
  );
}
