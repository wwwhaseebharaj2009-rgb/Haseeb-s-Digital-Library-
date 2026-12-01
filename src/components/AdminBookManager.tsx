import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  FileText,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  Link2,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  createBookResource,
  deleteBookResource,
  seedDefaultCategories,
  updateBookCover,
  updateBookResource,
} from '../lib/libraryService';
import { extractPdfFirstPageCover, generateAcademicCoverDataUrl } from '../lib/coverUtils';
import {
  FIELD_LIMITS,
  formatFileSize,
  formatTimestamp,
  formatUploadSpeed,
  generateSafeId,
  isLowMemoryDevice,
  MAX_BULK_PDF_FILES,
  RESOURCE_TYPES,
  titleFromFilename,
  validateCoverImageUrl,
  validateExternalPdfUrl,
  validatePdfFile,
  validatePdfSignature,
} from '../lib/validation';
import type {
  BookResource,
  CategoryItem,
  ResourceType,
  UploadSource,
} from '../types/library';
import { CoverImagePicker } from './CoverImagePicker';
import { GoogleDrivePickerModal } from './GoogleDrivePickerModal';

interface AdminBookManagerProps {
  books: BookResource[];
  categories: CategoryItem[];
  prefilledDriveBook?: { title: string; url: string } | null;
  onConsumePrefilledDriveBook?: () => void;
}

interface BulkQueueItem {
  localId: string;
  bookId: string;
  file: File;
  title: string;
  subject: string;
  category: string;
  resourceType: ResourceType;
  progress: number;
  bytesTransferred: number;
  speedBps: number;
  status: 'queued' | 'uploading' | 'done' | 'error' | 'canceled';
  error?: string;
}

const ADMIN_TABLE_PAGE_SIZE = 15;

function getPreferredBulkConcurrency(): number {
  if (typeof navigator === 'undefined') return 1;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (isMobile || (typeof mem === 'number' && mem <= 4)) {
    return 1;
  }
  return 2;
}

function getSourceLabel(book: BookResource): string {
  if (book.uploadSource === 'notes' || book.storagePath === 'inline_notes') {
    return 'Study Notes';
  }
  if (book.uploadSource === 'link' || book.storagePath === 'external_link') {
    return 'Cloud Link';
  }
  return formatFileSize(book.fileSizeBytes);
}

export function AdminBookManager({
  books,
  categories,
  prefilledDriveBook,
  onConsumePrefilledDriveBook,
}: AdminBookManagerProps) {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();

  const [uploadMode, setUploadMode] = useState<'single' | 'bulk'>('single');
  const [drivePickerOpen, setDrivePickerOpen] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [visibleCatalogRows, setVisibleCatalogRows] = useState(ADMIN_TABLE_PAGE_SIZE);

  // Single upload state
  const [uploadSource, setUploadSource] = useState<UploadSource>('link');
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('');
  const [resourceType, setResourceType] = useState<ResourceType>('Book');
  const [description, setDescription] = useState('');
  const [keywords, setKeywords] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [textContent, setTextContent] = useState('');
  const [featured, setFeatured] = useState(false);
  const [published, setPublished] = useState(true);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [uploadingSingle, setUploadingSingle] = useState(false);
  const [singleProgress, setSingleProgress] = useState(0);
  const [singleSpeedBps, setSingleSpeedBps] = useState(0);
  const [singleError, setSingleError] = useState('');
  const cancelUploadRef = useRef<(() => void) | null>(null);

  // Bulk upload state (max 5 PDFs per batch)
  const [bulkQueue, setBulkQueue] = useState<BulkQueueItem[]>([]);
  const [bulkDefaultSubject, setBulkDefaultSubject] = useState('MDCAT');
  const [bulkDefaultCategory, setBulkDefaultCategory] = useState('');
  const [bulkDefaultType, setBulkDefaultType] = useState<ResourceType>('Book');
  const [bulkDescription, setBulkDescription] = useState('');
  const [bulkPublished, setBulkPublished] = useState(true);
  const [bulkAutoCover, setBulkAutoCover] = useState(true);
  const [uploadingBulk, setUploadingBulk] = useState(false);
  const bulkCancelMapRef = useRef<Map<string, () => void>>(new Map());

  // Edit modal state
  const [editingBook, setEditingBook] = useState<BookResource | null>(null);
  const [editSource, setEditSource] = useState<UploadSource>('file');
  const [editTitle, setEditTitle] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editType, setEditType] = useState<ResourceType>('Book');
  const [editDescription, setEditDescription] = useState('');
  const [editKeywords, setEditKeywords] = useState('');
  const [editExternalUrl, setEditExternalUrl] = useState('');
  const [editTextContent, setEditTextContent] = useState('');
  const [editCoverImageUrl, setEditCoverImageUrl] = useState('');
  const [editFeatured, setEditFeatured] = useState(false);
  const [editPublished, setEditPublished] = useState(true);
  const [editPdfFile, setEditPdfFile] = useState<File | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editProgress, setEditProgress] = useState(0);

  // Quick Change Cover modal state
  const [coverEditingBook, setCoverEditingBook] = useState<BookResource | null>(null);
  const [quickCoverUrl, setQuickCoverUrl] = useState('');
  const [savingQuickCover, setSavingQuickCover] = useState(false);

  // Delete modal state
  const [deletingBook, setDeletingBook] = useState<BookResource | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const effectiveCategory = category || categories[0]?.name || 'MDCAT Preparation';
  const effectiveBulkCategory = bulkDefaultCategory || categories[0]?.name || 'MDCAT Preparation';

  useEffect(() => {
    if (!prefilledDriveBook) return;
    setUploadMode('single');
    setUploadSource('link');
    if (prefilledDriveBook.title) setTitle(prefilledDriveBook.title);
    if (prefilledDriveBook.url) setExternalUrl(prefilledDriveBook.url);
    onConsumePrefilledDriveBook?.();
  }, [prefilledDriveBook, onConsumePrefilledDriveBook]);

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return books;
    return books.filter((b) =>
      [b.title, b.subject, b.category, b.resourceType, b.contributedByName || '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [books, catalogSearch]);

  useEffect(() => {
    setVisibleCatalogRows(ADMIN_TABLE_PAGE_SIZE);
  }, [catalogSearch]);

  const paginatedCatalog = useMemo(
    () => filteredCatalog.slice(0, visibleCatalogRows),
    [filteredCatalog, visibleCatalogRows]
  );

  const bulkSummary = useMemo(() => {
    const totalFiles = bulkQueue.length;
    const totalBytes = bulkQueue.reduce((sum, item) => sum + item.file.size, 0);
    const doneItems = bulkQueue.filter((item) => item.status === 'done');
    const failedItems = bulkQueue.filter(
      (item) => item.status === 'error' || item.status === 'canceled'
    );
    const uploadedBytes = bulkQueue.reduce(
      (sum, item) => sum + (item.status === 'done' ? item.file.size : item.bytesTransferred),
      0
    );
    const overallPercent =
      totalBytes > 0 ? Math.min(100, Math.round((uploadedBytes / totalBytes) * 100)) : 0;
    return {
      totalFiles,
      totalBytes,
      doneCount: doneItems.length,
      failedCount: failedItems.length,
      overallPercent,
    };
  }, [bulkQueue]);

  const handleSeedQuickCategories = async () => {
    try {
      const created = await seedDefaultCategories(categories.map((c) => c.name));
      showToast(
        created > 0 ? `Added ${created} MDCAT categories` : 'Default categories already exist',
        'success'
      );
    } catch (err) {
      showToast(
        'Could not create categories',
        'error',
        err instanceof Error ? err.message : undefined
      );
    }
  };

  const handleSinglePdfChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const err = validatePdfFile(file) || (await validatePdfSignature(file));
    if (err) {
      showToast('Invalid PDF file', 'error', err);
      e.target.value = '';
      return;
    }
    setPdfFile(file);
    setSingleError('');
    if (!title.trim()) {
      setTitle(titleFromFilename(file.name));
    }
    if (!coverImageUrl.trim() && !isLowMemoryDevice()) {
      const page1Cover = await extractPdfFirstPageCover(file);
      if (page1Cover) {
        setCoverImageUrl((prev) => prev || page1Cover);
      }
    }
  };

  const handleSingleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingSingle || !firebaseUser) return;
    setSingleError('');

    if (!title.trim()) {
      setSingleError('Please enter a resource title.');
      return;
    }
    if (!subject.trim()) {
      setSingleError('Please enter the academic subject.');
      return;
    }
    if (!effectiveCategory) {
      setSingleError('Please create or seed categories before adding resources.');
      return;
    }

    const coverErr = validateCoverImageUrl(coverImageUrl);
    if (coverErr) {
      setSingleError(coverErr);
      return;
    }

    if (uploadSource === 'link') {
      const linkErr = validateExternalPdfUrl(externalUrl);
      if (linkErr) {
        setSingleError(linkErr);
        return;
      }
    } else if (uploadSource === 'notes') {
      if (textContent.trim().length < 20) {
        setSingleError('Please enter at least 20 characters of study notes.');
        return;
      }
    } else if (!pdfFile) {
      setSingleError('Please choose a PDF file to upload, or switch to Cloud Link / Study Notes.');
      return;
    }

    setUploadingSingle(true);
    setSingleProgress(0);
    setSingleSpeedBps(0);
    cancelUploadRef.current = null;

    try {
      await createBookResource({
        title: title.trim(),
        subject: subject.trim(),
        category: effectiveCategory,
        resourceType,
        description: description.trim(),
        keywords: keywords.trim(),
        uploadSource,
        pdfFile: uploadSource === 'file' ? pdfFile : null,
        externalUrl: uploadSource === 'link' ? externalUrl.trim() : '',
        textContent: uploadSource === 'notes' ? textContent.trim() : '',
        coverImageUrl: coverImageUrl.trim(),
        featured,
        published,
        uploadedBy: firebaseUser.uid,
        onProgressDetail: (info) => {
          setSingleProgress(info.percent);
          setSingleSpeedBps(info.speedBps);
        },
        onCancelReady: (fn) => {
          cancelUploadRef.current = fn;
        },
      });
      showToast(
        published ? 'Published immediately' : 'Saved as draft',
        'success',
        `"${title.trim()}" is now live in the library.`
      );
      setTitle('');
      setSubject('');
      setDescription('');
      setKeywords('');
      setExternalUrl('');
      setTextContent('');
      setCoverImageUrl('');
      setFeatured(false);
      setPublished(true);
      setPdfFile(null);
      setSingleProgress(0);
      setSingleSpeedBps(0);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to upload file. Try switching to Drive / Cloud Link or Write Study Notes.';
      setSingleError(message);
      showToast('Upload failed', 'error', message);
    } finally {
      cancelUploadRef.current = null;
      setUploadingSingle(false);
    }
  };

  const handleBulkFilesSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const slotsRemaining = Math.max(0, MAX_BULK_PDF_FILES - bulkQueue.length);
    if (slotsRemaining === 0) {
      showToast(
        `Maximum ${MAX_BULK_PDF_FILES} PDFs per batch`,
        'info',
        'Remove an existing file or upload the current batch before adding more.'
      );
      return;
    }

    const filesToValidate = files.slice(0, slotsRemaining);
    if (files.length > slotsRemaining) {
      showToast(
        `Selected first ${slotsRemaining} PDFs`,
        'info',
        `Up to ${MAX_BULK_PDF_FILES} PDFs can be uploaded together to protect device memory.`
      );
    }

    const validItems: BulkQueueItem[] = [];
    for (const file of filesToValidate) {
      const basicErr = validatePdfFile(file);
      if (basicErr) {
        showToast('Skipped invalid file', 'error', basicErr);
        continue;
      }
      const sigErr = await validatePdfSignature(file);
      if (sigErr) {
        showToast('Corrupted or invalid PDF', 'error', sigErr);
        continue;
      }
      validItems.push({
        localId: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        bookId: generateSafeId('book'),
        file,
        title: titleFromFilename(file.name),
        subject: bulkDefaultSubject.trim() || 'MDCAT',
        category: effectiveBulkCategory || 'MDCAT Preparation',
        resourceType: bulkDefaultType,
        progress: 0,
        bytesTransferred: 0,
        speedBps: 0,
        status: 'queued',
      });
    }

    if (validItems.length > 0) {
      setBulkQueue((prev) => [...prev, ...validItems].slice(0, MAX_BULK_PDF_FILES));
    }
  };

  const uploadSingleBulkItem = async (item: BulkQueueItem): Promise<boolean> => {
    if (!firebaseUser) return false;
    setBulkQueue((prev) =>
      prev.map((q) =>
        q.localId === item.localId
          ? { ...q, status: 'uploading', progress: 0, bytesTransferred: 0, speedBps: 0, error: undefined }
          : q
      )
    );

    try {
      const finalTitle = item.title.trim() || titleFromFilename(item.file.name);
      const finalSubject = item.subject.trim() || bulkDefaultSubject.trim() || 'MDCAT';
      const finalCategory = item.category || effectiveBulkCategory;
      const finalType = item.resourceType || bulkDefaultType;

      const lightweightCover = bulkAutoCover
        ? generateAcademicCoverDataUrl({
            title: finalTitle,
            subject: finalSubject,
            category: finalCategory,
            resourceType: finalType,
          })
        : '';

      await createBookResource({
        bookId: item.bookId,
        title: finalTitle,
        subject: finalSubject,
        category: finalCategory,
        resourceType: finalType,
        description: bulkDescription.trim(),
        keywords: '',
        uploadSource: 'file',
        pdfFile: item.file,
        coverImageUrl: lightweightCover,
        featured: false,
        published: bulkPublished,
        uploadedBy: firebaseUser.uid,
        onProgressDetail: (info) => {
          setBulkQueue((prev) =>
            prev.map((q) =>
              q.localId === item.localId
                ? {
                    ...q,
                    progress: info.percent,
                    bytesTransferred: info.bytesTransferred,
                    speedBps: info.speedBps,
                  }
                : q
            )
          );
        },
        onCancelReady: (cancelFn) => {
          bulkCancelMapRef.current.set(item.localId, cancelFn);
        },
      });

      setBulkQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? { ...q, status: 'done', progress: 100, bytesTransferred: item.file.size, speedBps: 0 }
            : q
        )
      );
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed';
      const wasCanceled = msg.toLowerCase().includes('canceled');
      setBulkQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? {
                ...q,
                status: wasCanceled ? 'canceled' : 'error',
                speedBps: 0,
                error: msg,
              }
            : q
        )
      );
      return false;
    } finally {
      bulkCancelMapRef.current.delete(item.localId);
    }
  };

  const handleBulkUploadAll = async (retryOnly = false) => {
    if (uploadingBulk || !firebaseUser) return;
    if (!effectiveBulkCategory) {
      showToast('Category required', 'error', 'Create or seed categories first.');
      return;
    }
    const pending = bulkQueue.filter((item) =>
      retryOnly
        ? item.status === 'error' || item.status === 'canceled'
        : item.status === 'queued' || item.status === 'error' || item.status === 'canceled'
    );
    if (pending.length === 0) return;

    setUploadingBulk(true);
    let successCount = 0;
    let failCount = 0;

    const concurrency = getPreferredBulkConcurrency();
    let cursor = 0;

    const worker = async () => {
      while (cursor < pending.length) {
        const current = pending[cursor];
        cursor += 1;
        if (!current) break;
        const ok = await uploadSingleBulkItem(current);
        if (ok) successCount += 1;
        else failCount += 1;
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(concurrency, pending.length) }, () => worker())
    );

    setUploadingBulk(false);
    if (successCount > 0 && failCount === 0) {
      showToast(
        'Batch upload completed',
        'success',
        `${successCount} PDF resource${successCount === 1 ? '' : 's'} published to the library.`
      );
    } else if (successCount > 0 && failCount > 0) {
      showToast(
        'Batch finished with errors',
        'info',
        `${successCount} uploaded, ${failCount} failed. Tap Retry on failed files.`
      );
    } else if (failCount > 0) {
      showToast('Batch upload paused or failed', 'error', 'Check file error details and tap Retry.');
    }
  };

  const handleCancelBulkItem = (localId: string) => {
    const cancelFn = bulkCancelMapRef.current.get(localId);
    if (cancelFn) {
      cancelFn();
    }
  };

  const handleRetryBulkItem = async (item: BulkQueueItem) => {
    if (uploadingBulk) return;
    setUploadingBulk(true);
    const ok = await uploadSingleBulkItem(item);
    setUploadingBulk(false);
    if (ok) {
      showToast('Retry succeeded', 'success', `"${item.title || item.file.name}" is now live.`);
    }
  };

  const openEditModal = (book: BookResource) => {
    const inferredSource: UploadSource =
      book.uploadSource ||
      (book.storagePath === 'inline_notes'
        ? 'notes'
        : book.storagePath === 'external_link'
        ? 'link'
        : 'file');

    setEditingBook(book);
    setEditSource(inferredSource);
    setEditTitle(book.title);
    setEditSubject(book.subject);
    setEditCategory(book.category);
    setEditType(book.resourceType);
    setEditDescription(book.description);
    setEditKeywords(book.keywords || '');
    setEditExternalUrl(inferredSource === 'link' ? book.pdfUrl || '' : '');
    setEditTextContent(book.textContent || '');
    setEditCoverImageUrl(book.coverImageUrl || '');
    setEditFeatured(book.featured);
    setEditPublished(book.published);
    setEditPdfFile(null);
    setEditProgress(0);
  };

  const openQuickCoverModal = (book: BookResource) => {
    setCoverEditingBook(book);
    setQuickCoverUrl(book.coverImageUrl || '');
  };

  const handleSaveQuickCover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!coverEditingBook || savingQuickCover) return;
    const coverErr = validateCoverImageUrl(quickCoverUrl);
    if (coverErr) {
      showToast('Invalid cover', 'error', coverErr);
      return;
    }

    setSavingQuickCover(true);
    try {
      const cleanUrl = quickCoverUrl.trim();
      await updateBookCover(coverEditingBook, {
        coverImageUrl: cleanUrl,
        removeCover: !cleanUrl,
      });
      showToast(
        cleanUrl ? 'Cover updated' : 'Cover removed',
        'success',
        `"${coverEditingBook.title}" cover saved immediately.`
      );
      setCoverEditingBook(null);
    } catch (err) {
      showToast(
        'Cover update failed',
        'error',
        err instanceof Error ? err.message : 'Unable to save cover image.'
      );
    } finally {
      setSavingQuickCover(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBook || savingEdit) return;
    if (!editTitle.trim() || !editSubject.trim() || !editCategory.trim()) {
      showToast('Incomplete fields', 'error', 'Title, subject, and category are required.');
      return;
    }

    const coverErr = validateCoverImageUrl(editCoverImageUrl);
    if (coverErr) {
      showToast('Invalid cover', 'error', coverErr);
      return;
    }

    if (editSource === 'link') {
      const linkErr = validateExternalPdfUrl(editExternalUrl);
      if (linkErr) {
        showToast('Invalid URL', 'error', linkErr);
        return;
      }
    } else if (editSource === 'notes') {
      if (editTextContent.trim().length < 20) {
        showToast('Notes too short', 'error', 'Please enter at least 20 characters of study notes.');
        return;
      }
    } else if (editSource === 'file' && !editingBook.pdfUrl && !editPdfFile) {
      showToast('PDF required', 'error', 'Select a PDF file when switching to PDF File mode.');
      return;
    }

    setSavingEdit(true);
    setEditProgress(0);
    try {
      const cleanCover = editCoverImageUrl.trim();
      await updateBookResource({
        book: editingBook,
        title: editTitle.trim(),
        subject: editSubject.trim(),
        category: editCategory.trim(),
        resourceType: editType,
        description: editDescription.trim(),
        keywords: editKeywords.trim(),
        uploadSource: editSource,
        externalUrl: editSource === 'link' ? editExternalUrl.trim() : undefined,
        textContent: editSource === 'notes' ? editTextContent.trim() : undefined,
        featured: editFeatured,
        published: editPublished,
        newPdfFile: editSource === 'file' ? editPdfFile : null,
        coverImageUrl: cleanCover,
        removeCover: !cleanCover && Boolean(editingBook.coverImageUrl),
        onProgress: setEditProgress,
      });
      showToast('Resource updated', 'success', `"${editTitle.trim()}" changes saved immediately.`);
      setEditingBook(null);
    } catch (err) {
      showToast(
        'Update failed',
        'error',
        err instanceof Error ? err.message : 'Could not update resource.'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingBook || deletingBusy) return;
    setDeletingBusy(true);
    try {
      await deleteBookResource(deletingBook);
      showToast('Resource deleted', 'success', `"${deletingBook.title}" was removed.`);
      setDeletingBook(null);
    } catch (err) {
      showToast(
        'Deletion failed',
        'error',
        err instanceof Error ? err.message : 'Unable to delete resource.'
      );
    } finally {
      setDeletingBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Category Setup Prompt if empty */}
      {categories.length === 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-amber-950">No categories configured yet</p>
            <p className="text-xs text-amber-900 mt-0.5">
              Seed the default MDCAT subject categories (Biology, Chemistry, Physics, English,
              Past Papers, etc.) with one click so you can organize uploads immediately.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSeedQuickCategories}
            className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 shrink-0"
          >
            <FolderPlus className="w-4 h-4" />
            Seed MDCAT Categories
          </button>
        </div>
      )}

      {/* Upload Section */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              Add Educational Resources
            </h2>
            <p className="text-sm text-slate-600">
              Publish via Google Drive / Cloud PDF Link, write Study Notes directly, or upload
              unlimited-size PDF files via resumable streaming.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start">
            <button
              type="button"
              onClick={() => setUploadMode('single')}
              className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                uploadMode === 'single'
                  ? 'bg-white text-emerald-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Single Resource
            </button>
            <button
              type="button"
              onClick={() => setUploadMode('bulk')}
              className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                uploadMode === 'bulk'
                  ? 'bg-white text-emerald-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Bulk PDF Upload
            </button>
          </div>
        </div>

        {uploadMode === 'single' ? (
          <form onSubmit={handleSingleSubmit} className="space-y-5">
            {/* Multi-source upload selector */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700">
                Document Source Method
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setUploadSource('link');
                    setSingleError('');
                  }}
                  className={`min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                    uploadSource === 'link'
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Link2 className="w-4 h-4 shrink-0" />
                  <span>Google Drive / Cloud Link</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUploadSource('notes');
                    setSingleError('');
                  }}
                  className={`min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors ${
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
                    setSingleError('');
                  }}
                  className={`min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                    uploadSource === 'file'
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>Upload PDF File (Unlimited)</span>
                </button>
              </div>
            </div>

            {singleError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900 space-y-2"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <p className="font-medium leading-relaxed">{singleError}</p>
                </div>
                {uploadSource === 'file' && (
                  <div className="flex flex-wrap gap-3 pl-6">
                    <button
                      type="button"
                      onClick={() => {
                        setUploadSource('link');
                        setSingleError('');
                      }}
                      className="font-semibold underline text-red-800 hover:text-red-950"
                    >
                      Use Google Drive / Cloud Link instead
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUploadSource('notes');
                        setSingleError('');
                      }}
                      className="font-semibold underline text-red-800 hover:text-red-950"
                    >
                      Write Study Notes instead
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Book / Resource Title *
                </label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.book.titleMax}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Federal Biology Class 12 — Full Textbook"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Subject *
                </label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.book.subjectMax}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g., Biology, Organic Chemistry, Physics"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Category *
                </label>
                <select
                  required
                  value={effectiveCategory}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                >
                  {categories.length === 0 ? (
                    <option value="MDCAT Preparation">MDCAT Preparation</option>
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
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Resource Type *
                </label>
                <select
                  value={resourceType}
                  onChange={(e) => setResourceType(e.target.value as ResourceType)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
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
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-emerald-950">
                    Google Drive Share Link or Direct PDF URL *
                  </label>
                  <button
                    type="button"
                    onClick={() => setDrivePickerOpen(true)}
                    className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"
                  >
                    <HardDrive className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    Import from Google Drive
                  </button>
                </div>
                <input
                  type="url"
                  required
                  maxLength={FIELD_LIMITS.book.urlMax}
                  value={externalUrl}
                  onChange={(e) => setExternalUrl(e.target.value)}
                  placeholder="https://drive.google.com/file/d/.../view or https://.../book.pdf"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
                <p className="text-xs text-slate-600">
                  Works immediately without Firebase Storage. Set Google Drive access to
                  &ldquo;Anyone with the link&rdquo; so students can read and download smoothly.
                </p>
              </div>
            )}

            {uploadSource === 'notes' && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-emerald-950">
                    Study Notes / Formula Sheet / Content *
                  </label>
                  <span className="text-xs font-mono-tabular text-slate-500">
                    {textContent.length.toLocaleString()} / {FIELD_LIMITS.book.textContentMax.toLocaleString()}
                  </span>
                </div>
                <textarea
                  rows={7}
                  required
                  maxLength={FIELD_LIMITS.book.textContentMax}
                  value={textContent}
                  onChange={(e) => setTextContent(e.target.value)}
                  placeholder="Write or paste chapter notes, high-yield points, formulas, or solved MCQs..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Description
              </label>
              <textarea
                rows={3}
                maxLength={FIELD_LIMITS.book.descriptionMax}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Summarize the chapters, exam board alignment, or study scope..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Search Keywords (optional)
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.book.keywordsMax}
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
                placeholder="e.g., PMC, UHS, KMU, genetics, enzymes, solved MCQs"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            {uploadSource === 'file' && (
              <div className="rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40 p-4">
                <label className="block text-xs font-semibold text-emerald-950 mb-2">
                  PDF Document * (Unlimited size · resumable upload)
                </label>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={handleSinglePdfChange}
                  className="block w-full text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-800 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-emerald-900"
                />
                {pdfFile && (
                  <p className="mt-2 text-xs text-emerald-800 font-medium flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{pdfFile.name}</span>
                    <span className="font-mono-tabular shrink-0">
                      ({formatFileSize(pdfFile.size)})
                    </span>
                  </p>
                )}
              </div>
            )}

            <CoverImagePicker
              coverUrl={coverImageUrl}
              onChangeCoverUrl={setCoverImageUrl}
              title={title}
              subject={subject}
              category={effectiveCategory}
              resourceType={resourceType}
              pdfFile={uploadSource === 'file' ? pdfFile : null}
            />

            <div className="flex flex-wrap items-center gap-6 pt-1">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={featured}
                  onChange={(e) => setFeatured(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                Feature on Student Homepage
              </label>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={published}
                  onChange={(e) => setPublished(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                Publish immediately to Students
              </label>
            </div>

            {uploadingSingle && uploadSource === 'file' && (
              <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-emerald-900">
                  <span>Uploading PDF to Firebase Storage...</span>
                  <div className="flex items-center gap-3">
                    <span className="font-mono-tabular">
                      {singleProgress}% · {formatUploadSpeed(singleSpeedBps)}
                    </span>
                    <button
                      type="button"
                      onClick={() => cancelUploadRef.current?.()}
                      className="text-red-700 underline hover:text-red-900"
                    >
                      Cancel Upload
                    </button>
                  </div>
                </div>
                <div className="h-2.5 w-full rounded-full bg-emerald-100 overflow-hidden">
                  <div
                    className="h-full bg-emerald-700 transition-all duration-200"
                    style={{ width: `${singleProgress}%` }}
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={uploadingSingle}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-6 py-3 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 transition-colors"
            >
              {uploadingSingle ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Saving Resource...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  Save &amp; Publish Resource
                </>
              )}
            </button>
          </form>
        ) : (
          /* Bulk PDF Upload Dashboard (up to 5 PDFs at once, Android-safe streaming) */
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Default Subject
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.book.subjectMax}
                  value={bulkDefaultSubject}
                  onChange={(e) => setBulkDefaultSubject(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Default Category
                </label>
                <select
                  value={effectiveBulkCategory}
                  onChange={(e) => setBulkDefaultCategory(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
                >
                  {categories.length === 0 ? (
                    <option value="">No categories yet</option>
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
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Default Resource Type
                </label>
                <select
                  value={bulkDefaultType}
                  onChange={(e) => setBulkDefaultType(e.target.value as ResourceType)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
                >
                  {RESOURCE_TYPES.map((rt) => (
                    <option key={rt} value={rt}>
                      {rt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Shared Description (optional)
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.book.descriptionMax}
                value={bulkDescription}
                onChange={(e) => setBulkDescription(e.target.value)}
                placeholder="Applied to all queued PDF files in this batch"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900"
              />
            </div>

            <div className="rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40 p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-emerald-950">
                  Select up to {MAX_BULK_PDF_FILES} PDF Files ({bulkQueue.length}/{MAX_BULK_PDF_FILES} selected · unlimited size)
                </label>
              </div>
              <input
                type="file"
                multiple
                accept="application/pdf,.pdf"
                disabled={uploadingBulk || bulkQueue.length >= MAX_BULK_PDF_FILES}
                onChange={(e) => void handleBulkFilesSelect(e)}
                className="block w-full text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-800 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-emerald-900 disabled:opacity-50"
              />
              <p className="text-[11px] text-slate-600">
                Supports Android native Choose File multi-selection. Every PDF header is verified
                before streaming directly to Firebase Storage without buffering full files in RAM.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-6">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bulkPublished}
                  onChange={(e) => setBulkPublished(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-700"
                />
                Publish all uploaded files immediately
              </label>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bulkAutoCover}
                  onChange={(e) => setBulkAutoCover(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-700"
                />
                Generate lightweight academic cover cards automatically
              </label>
            </div>

            {bulkQueue.length > 0 && (
              <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
                {/* Upload Dashboard Telemetry Summary */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-tabular">
                  <div className="rounded-xl bg-white border border-slate-200 p-3">
                    <p className="text-[11px] text-slate-500 font-sans">Selected Files</p>
                    <p className="text-base font-bold text-slate-900 mt-0.5">
                      {bulkSummary.totalFiles} / {MAX_BULK_PDF_FILES}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white border border-slate-200 p-3">
                    <p className="text-[11px] text-slate-500 font-sans">Total Batch Size</p>
                    <p className="text-base font-bold text-slate-900 mt-0.5">
                      {formatFileSize(bulkSummary.totalBytes)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white border border-emerald-200 p-3">
                    <p className="text-[11px] text-emerald-800 font-sans">Completed</p>
                    <p className="text-base font-bold text-emerald-800 mt-0.5">
                      {bulkSummary.doneCount}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white border border-red-200 p-3">
                    <p className="text-[11px] text-red-700 font-sans">Failed / Canceled</p>
                    <p className="text-base font-bold text-red-700 mt-0.5">
                      {bulkSummary.failedCount}
                    </p>
                  </div>
                </div>

                {/* Overall Progress Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span>Overall Batch Progress</span>
                    <div className="flex items-center gap-3">
                      <span className="font-mono-tabular text-emerald-900">
                        {bulkSummary.overallPercent}%
                      </span>
                      {!uploadingBulk && (
                        <button
                          type="button"
                          onClick={() => setBulkQueue([])}
                          className="text-xs font-semibold text-slate-500 hover:text-slate-900"
                        >
                          Clear All
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full bg-emerald-700 transition-all duration-200"
                      style={{ width: `${bulkSummary.overallPercent}%` }}
                    />
                  </div>
                </div>

                {/* Individual File Cards */}
                <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white overflow-hidden">
                  {bulkQueue.map((item) => (
                    <div key={item.localId} className="p-3.5 sm:p-4 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                        <div className="flex-1 min-w-0 space-y-1">
                          <input
                            type="text"
                            disabled={item.status === 'uploading' || item.status === 'done'}
                            value={item.title}
                            aria-label={`Title for ${item.file.name}`}
                            onChange={(e) =>
                              setBulkQueue((prev) =>
                                prev.map((q) =>
                                  q.localId === item.localId ? { ...q, title: e.target.value } : q
                                )
                              )
                            }
                            className="w-full min-h-[40px] rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 disabled:bg-slate-50"
                          />
                          <p className="text-[11px] text-slate-500 truncate font-mono-tabular">
                            {item.file.name} · {formatFileSize(item.file.size)} · {item.category}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
                          {item.status === 'done' ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                              Uploaded
                            </span>
                          ) : item.status === 'uploading' ? (
                            <div className="flex items-center gap-2.5">
                              <span className="font-mono-tabular font-semibold text-emerald-800">
                                {item.progress}% · {formatUploadSpeed(item.speedBps)}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCancelBulkItem(item.localId)}
                                className="min-h-[34px] rounded-lg border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : item.status === 'error' || item.status === 'canceled' ? (
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-red-700">
                                {item.status === 'canceled' ? 'Canceled' : 'Failed'}
                              </span>
                              {!uploadingBulk && (
                                <button
                                  type="button"
                                  onClick={() => void handleRetryBulkItem(item)}
                                  className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-emerald-800 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-900"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                                  Retry
                                </button>
                              )}
                              {!uploadingBulk && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setBulkQueue((prev) =>
                                      prev.filter((q) => q.localId !== item.localId)
                                    )
                                  }
                                  aria-label="Remove from queue"
                                  className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-red-600"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-slate-500">Queued</span>
                              <button
                                type="button"
                                disabled={uploadingBulk}
                                onClick={() =>
                                  setBulkQueue((prev) =>
                                    prev.filter((q) => q.localId !== item.localId)
                                  )
                                }
                                aria-label="Remove from queue"
                                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-red-600 disabled:opacity-40"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {item.status === 'uploading' && (
                        <div className="space-y-1">
                          <div className="h-2 w-full rounded-full bg-emerald-100 overflow-hidden">
                            <div
                              className="h-full bg-emerald-700 transition-all duration-150"
                              style={{ width: `${item.progress}%` }}
                            />
                          </div>
                          <p className="text-[11px] text-slate-500 font-mono-tabular">
                            {formatFileSize(item.bytesTransferred)} of {formatFileSize(item.file.size)}
                          </p>
                        </div>
                      )}

                      {item.error && (
                        <p className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                          {item.error}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={
                      uploadingBulk ||
                      bulkQueue.every((q) => q.status === 'done')
                    }
                    onClick={() => void handleBulkUploadAll(false)}
                    className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-6 py-3 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 transition-colors"
                  >
                    {uploadingBulk ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Uploading Batch...
                      </>
                    ) : (
                      <>
                        <Plus className="w-4 h-4" />
                        Upload All Queued PDFs
                      </>
                    )}
                  </button>

                  {!uploadingBulk && bulkSummary.failedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleBulkUploadAll(true)}
                      className="min-h-[46px] inline-flex items-center gap-2 rounded-xl border border-emerald-700 bg-white px-5 py-3 text-sm font-semibold text-emerald-900 hover:bg-emerald-50 transition-colors"
                    >
                      <RotateCcw className="w-4 h-4" aria-hidden="true" />
                      Retry Failed ({bulkSummary.failedCount})
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Existing Books Inventory */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              Manage Library Resources ({books.length})
            </h2>
            <p className="text-sm text-slate-600">
              Edit details, switch resource sources, toggle visibility, or permanently delete.
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
              placeholder="Filter uploaded books..."
              className="w-full min-h-[40px] rounded-xl border border-slate-300 pl-9 pr-3 py-1.5 text-sm"
            />
          </div>
        </div>

        {filteredCatalog.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            {books.length === 0
              ? 'No books added yet. Use the form above to add your first resource.'
              : 'No uploaded books match your search.'}
          </p>
        ) : (
          <div className="space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[680px]">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th className="py-3 pr-4">Resource</th>
                    <th className="py-3 px-3">Category / Subject</th>
                    <th className="py-3 px-3">Visibility</th>
                    <th className="py-3 px-3">Uploaded</th>
                    <th className="py-3 pl-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginatedCatalog.map((book) => (
                    <tr key={book.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 pr-4">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => openQuickCoverModal(book)}
                            title="Click to add or change cover image"
                            aria-label={`Change cover for ${book.title}`}
                            className="w-12 h-12 rounded-lg bg-emerald-900 overflow-hidden shrink-0 flex items-center justify-center text-white border border-slate-200 hover:ring-2 hover:ring-emerald-600 transition-all"
                          >
                            {book.coverImageUrl ? (
                              <img
                                key={book.coverImageUrl}
                                src={book.coverImageUrl}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : book.uploadSource === 'link' ||
                              book.storagePath === 'external_link' ? (
                              <Link2 className="w-4 h-4" />
                            ) : (
                              <FileText className="w-4 h-4" />
                            )}
                          </button>
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate max-w-xs">
                              {book.title}
                            </p>
                            <p className="text-xs text-slate-500 font-mono-tabular">
                              {book.resourceType} · {getSourceLabel(book)}
                              {book.contributedByName ? ` · By ${book.contributedByName}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <p className="font-medium text-slate-800">{book.category}</p>
                        <p className="text-xs text-slate-500">{book.subject}</p>
                      </td>
                      <td className="py-3.5 px-3 text-xs">
                        <span
                          className={`font-semibold ${
                            book.published ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {book.published ? 'Published' : 'Hidden Draft'}
                        </span>
                        {book.featured && (
                          <span className="ml-2 inline-flex items-center gap-0.5 text-amber-600 font-semibold">
                            <Star className="w-3 h-3 fill-amber-500" />
                            Featured
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-500 font-mono-tabular">
                        {formatTimestamp(book.uploadedAt)}
                      </td>
                      <td className="py-3.5 pl-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openQuickCoverModal(book)}
                            className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            Cover
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(book)}
                            className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingBook(book)}
                            className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {filteredCatalog.length > visibleCatalogRows && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => setVisibleCatalogRows((r) => r + ADMIN_TABLE_PAGE_SIZE)}
                  className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 font-mono-tabular"
                >
                  Show More ({filteredCatalog.length - visibleCatalogRows} remaining)
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Edit Resource Modal */}
      {editingBook && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Edit Resource
              </h3>
              <button
                type="button"
                onClick={() => setEditingBook(null)}
                aria-label="Close edit modal"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'link', label: 'Cloud Link' },
                    { id: 'notes', label: 'Study Notes' },
                    { id: 'file', label: 'PDF File' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setEditSource(opt.id)}
                    className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      editSource === opt.id
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Title *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.book.titleMax}
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 py-2 text-sm"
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
                    value={editSubject}
                    onChange={(e) => setEditSubject(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Category *
                  </label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {!categories.some((c) => c.name === editCategory) && editCategory && (
                      <option value={editCategory}>{editCategory}</option>
                    )}
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.name}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Resource Type
                  </label>
                  <select
                    value={editType}
                    onChange={(e) => setEditType(e.target.value as ResourceType)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {RESOURCE_TYPES.map((rt) => (
                      <option key={rt} value={rt}>
                        {rt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {editSource === 'link' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Google Drive or PDF URL *
                  </label>
                  <input
                    type="url"
                    required
                    maxLength={FIELD_LIMITS.book.urlMax}
                    value={editExternalUrl}
                    onChange={(e) => setEditExternalUrl(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}

              {editSource === 'notes' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Study Notes Content *
                  </label>
                  <textarea
                    rows={5}
                    required
                    maxLength={FIELD_LIMITS.book.textContentMax}
                    value={editTextContent}
                    onChange={(e) => setEditTextContent(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description
                </label>
                <textarea
                  rows={3}
                  maxLength={FIELD_LIMITS.book.descriptionMax}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Keywords
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.book.keywordsMax}
                  value={editKeywords}
                  onChange={(e) => setEditKeywords(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {editSource === 'file' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Replace PDF File (optional · unlimited size)
                  </label>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const err = validatePdfFile(f);
                      if (err) {
                        showToast('Invalid PDF', 'error', err);
                        e.target.value = '';
                        return;
                      }
                      setEditPdfFile(f);
                      if (!editCoverImageUrl.trim() && !isLowMemoryDevice()) {
                        const page1Cover = await extractPdfFirstPageCover(f);
                        if (page1Cover) {
                          setEditCoverImageUrl((prev) => prev || page1Cover);
                        }
                      }
                    }}
                    className="block w-full text-xs text-slate-600"
                  />
                </div>
              )}

              <CoverImagePicker
                coverUrl={editCoverImageUrl}
                onChangeCoverUrl={setEditCoverImageUrl}
                title={editTitle}
                subject={editSubject}
                category={editCategory}
                resourceType={editType}
                pdfFile={editSource === 'file' ? editPdfFile : null}
                label="Cover Image (upload, paste URL, generate, or remove)"
              />

              <div className="flex flex-wrap items-center gap-6">
                <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={editFeatured}
                    onChange={(e) => setEditFeatured(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-emerald-700"
                  />
                  Featured
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={editPublished}
                    onChange={(e) => setEditPublished(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-emerald-700"
                  />
                  Published
                </label>
              </div>

              {savingEdit && editPdfFile && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold text-emerald-800">
                    <span>Uploading replacement PDF file...</span>
                    <span className="font-mono-tabular">{editProgress}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-emerald-100 overflow-hidden">
                    <div
                      className="h-full bg-emerald-700 transition-all"
                      style={{ width: `${editProgress}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingBook(null)}
                  className="min-h-[42px] rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="min-h-[42px] rounded-xl bg-emerald-800 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Change Cover Modal */}
      {coverEditingBook && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="min-w-0">
                <h3 className="font-display text-lg font-bold text-slate-900 truncate">
                  Change Cover Image
                </h3>
                <p className="text-xs text-slate-500 truncate">{coverEditingBook.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setCoverEditingBook(null)}
                aria-label="Close cover editor"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveQuickCover} className="space-y-4">
              <CoverImagePicker
                coverUrl={quickCoverUrl}
                onChangeCoverUrl={setQuickCoverUrl}
                title={coverEditingBook.title}
                subject={coverEditingBook.subject}
                category={coverEditingBook.category}
                resourceType={coverEditingBook.resourceType}
                label="Select, paste URL, or generate a cover image"
              />

              <div className="flex justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setCoverEditingBook(null)}
                  className="min-h-[42px] rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingQuickCover}
                  className="min-h-[42px] rounded-xl bg-emerald-800 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
                >
                  {savingQuickCover ? 'Saving...' : 'Save Cover Immediately'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Permanent Delete Modal */}
      {deletingBook && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="font-display text-lg font-bold text-slate-900">
              Confirm Permanent Deletion
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Are you sure you want to permanently delete{' '}
              <span className="font-semibold text-slate-900">{deletingBook.title}</span>?
              This removes the library entry and any attached files.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => setDeletingBook(null)}
                className="min-h-[42px] rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingBusy}
                onClick={handleConfirmDelete}
                className="min-h-[42px] rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {deletingBusy ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

      <GoogleDrivePickerModal
        open={drivePickerOpen}
        onClose={() => setDrivePickerOpen(false)}
        onSelectFile={({ shareUrl, suggestedTitle }) => {
          setExternalUrl(shareUrl);
          if (!title.trim()) setTitle(suggestedTitle);
          showToast('Google Drive file linked', 'success', suggestedTitle);
        }}
      />
    </div>
  );
}
