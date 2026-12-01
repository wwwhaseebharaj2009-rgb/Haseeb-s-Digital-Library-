import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  Bell,
  Bookmark,
  BookOpen,
  Brain,
  Clapperboard,
  ClipboardCheck,
  Clock,
  Compass,
  ExternalLink,
  FileCheck2,
  FolderOpen,
  GraduationCap,
  HelpCircle,
  Info,
  Languages,
  Layers,
  LayoutGrid,
  List,
  Mail,
  MessageCircle,
  MoreVertical,
  NotebookPen,
  PlayCircle,
  Radio,
  RotateCcw,
  Search,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Tag,
  Target,
  Trophy,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationContext';
import { usePresence } from '../contexts/PresenceContext';
import { useToast } from '../contexts/ToastContext';
import { useStudyTimer } from '../hooks/useStudyTimer';
import { subscribeCommunityProfiles } from '../lib/communityService';
import { subscribeVideoUpdates } from '../lib/ecosystemService';
import { subscribeExams } from '../lib/examService';
import {
  logStudentActivity,
  saveReadingProgress,
  subscribeContributors,
  subscribeMyReadingProgress,
  subscribeMyReferrals,
  subscribeMyStudySummary,
  subscribeShareStats,
  updateDailyStudyGoal,
} from '../lib/libraryService';
import {
  buildWhatsAppShareUrl,
  formatTimestamp,
  getExternalDownloadUrl,
  parsePortalDeepLink,
  RESOURCE_TYPES,
} from '../lib/validation';
import type {
  AnnouncementItem,
  AppStudioConfig,
  AppView,
  BookResource,
  CategoryItem,
  CommunityProfile,
  ContributorBadge,
  MdcatExam,
  ReadingProgress,
  ReadingStatus,
  ReferralItem,
  ShareStat,
  SpecialOffersConfig,
  StudySummary,
  VideoUpdateItem,
} from '../types/library';
import { BookCard } from './BookCard';
import { BrandLogo } from './BrandMark';
import { CommunityLeaderboardCard } from './CommunityLeaderboardCard';
import { LinkPreviewCard } from './LinkPreviewCard';
import { MdcatShortsModal } from './MdcatShortsModal';
import { OfficialAdminFollowPopup } from './OfficialAdminFollowPopup';
import { isAnnouncementActive, PopupAnnouncementModal } from './PopupAnnouncementModal';
import type { ShareTarget } from './ShareModal';
import { StudentContributeSection } from './StudentContributeSection';
import { StudyProgressSection } from './StudyProgressSection';
import { VideoUpdatesSection } from './VideoUpdatesSection';
import { WhatsAppChannelPopup } from './WhatsAppChannelPopup';

const PdfReaderModal = lazy(() =>
  import('./PdfReaderModal').then((m) => ({ default: m.PdfReaderModal }))
);
const ShareModal = lazy(() =>
  import('./ShareModal').then((m) => ({ default: m.ShareModal }))
);

export interface StudentLearningSnapshot {
  dueFlashcards: number;
  unrevisedMistakes: number;
  openDoubts: number;
  predictedScore: number | null;
  testsTaken: number;
  weakSubject?: string;
}

export type StudentPortalMode =
  | 'home'
  | 'library'
  | 'videos'
  | 'announcements'
  | 'study-hub'
  | 'contribute'
  | 'leaderboard';

interface StudentPortalProps {
  mode?: StudentPortalMode;
  books: BookResource[];
  categories: CategoryItem[];
  announcements: AnnouncementItem[];
  dataLoading: boolean;
  learningStats?: StudentLearningSnapshot;
  appStudioConfig?: Omit<AppStudioConfig, 'updatedByUid' | 'updatedByName' | 'updatedAt'>;
  specialOffersConfig?: Omit<SpecialOffersConfig, 'updatedByUid' | 'updatedByName' | 'updatedAt'>;
  initialSharedBookId?: string | null;
  onConsumeSharedBook?: () => void;
  onNavigate: (view: AppView, sectionId?: string) => void;
  onOpenContact: () => void;
}

type SortOrder = 'recent' | 'alpha-asc' | 'alpha-desc';
type ShortcutView = 'all' | 'saved' | 'featured' | 'reading';
type CatalogViewMode = 'grid' | 'compact';

const WHATSAPP_DISMISSED_KEY = 'mdcat_blaze_whatsapp_popup_dismissed';
const CATALOG_PAGE_SIZE = 12;

export function StudentPortal({
  mode = 'home',
  books,
  categories,
  announcements,
  dataLoading,
  learningStats,
  appStudioConfig,
  specialOffersConfig,
  initialSharedBookId,
  onConsumeSharedBook,
  onNavigate,
  onOpenContact,
}: StudentPortalProps) {
  const { firebaseUser, profile, isAdmin } = useAuth();
  const {
    pendingBookId,
    consumePendingBookId,
    openPortalExamById,
  } = useNotifications();
  const { isFollowing, toggleFollow } = usePresence();
  const { showToast } = useToast();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedSubject, setSelectedSubject] = useState<string>('ALL');
  const [selectedType, setSelectedType] = useState<string>('ALL');
  const [sortOrder, setSortOrder] = useState<SortOrder>('recent');
  const [shortcutView, setShortcutView] = useState<ShortcutView>('all');
  const [catalogViewMode, setCatalogViewMode] = useState<CatalogViewMode>('grid');
  const [catalogMenuOpen, setCatalogMenuOpen] = useState(false);
  const catalogMenuRef = useRef<HTMLDivElement | null>(null);
  const [savedBookIds, setSavedBookIds] = useState<Set<string>>(() => new Set());
  const [visibleCatalogCount, setVisibleCatalogCount] = useState<number>(CATALOG_PAGE_SIZE);
  const [activePdfBook, setActivePdfBook] = useState<BookResource | null>(null);
  const [sharingTarget, setSharingTarget] = useState<ShareTarget | null>(null);
  const [shareStats, setShareStats] = useState<ShareStat[]>([]);
  const [contributors, setContributors] = useState<ContributorBadge[]>([]);
  const [communityProfiles, setCommunityProfiles] = useState<CommunityProfile[]>([]);
  const [videoUpdates, setVideoUpdates] = useState<VideoUpdateItem[]>([]);
  const [publishedExams, setPublishedExams] = useState<MdcatExam[]>([]);
  const [shortsModalOpen, setShortsModalOpen] = useState(false);
  const [myReferrals, setMyReferrals] = useState<ReferralItem[]>([]);
  const [readingProgress, setReadingProgress] = useState<ReadingProgress[]>([]);
  const [studySummary, setStudySummary] = useState<StudySummary | null>(null);
  const [whatsappPopupOpen, setWhatsappPopupOpen] = useState(false);
  const [sessionDismissedPopups, setSessionDismissedPopups] = useState<Set<string>>(() => new Set());
  const [popupViewCounts, setPopupViewCounts] = useState<Record<string, number>>({});
  const [officialFollowDismissed, setOfficialFollowDismissed] = useState(false);
  const [officialFollowBusy, setOfficialFollowBusy] = useState(false);

  const shortcutsStorageKey = `haseeb_lib_shortcuts_${firebaseUser?.uid || 'guest'}`;
  const legacyPopupStorageKey = `mdcat_blaze_dismissed_popups_${firebaseUser?.uid || 'guest'}`;
  const popupCountsStorageKey = `mdcat_blaze_popup_counts_${firebaseUser?.uid || 'guest'}`;
  const popupSessionStorageKey = `mdcat_blaze_popup_session_${firebaseUser?.uid || 'guest'}`;
  const officialFollowSessionKey = `mdcat_blaze_official_follow_dismissed_${firebaseUser?.uid || 'guest'}`;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(shortcutsStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setSavedBookIds(new Set(parsed.filter((id): id is string => typeof id === 'string')));
          return;
        }
      }
      setSavedBookIds(new Set());
    } catch {
      setSavedBookIds(new Set());
    }
  }, [shortcutsStorageKey]);

  useEffect(() => {
    if (!catalogMenuOpen) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (
        catalogMenuRef.current &&
        !catalogMenuRef.current.contains(event.target as Node)
      ) {
        setCatalogMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCatalogMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [catalogMenuOpen]);

  // Load announcement popup view counts, session dismissals, and official follow prompt preference
  useEffect(() => {
    const mergedCounts: Record<string, number> = {};
    try {
      const legacyRaw = localStorage.getItem(legacyPopupStorageKey);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw);
        if (Array.isArray(parsed)) {
          parsed.forEach((k) => {
            if (typeof k === 'string') mergedCounts[k] = Math.max(1, mergedCounts[k] || 0);
          });
        }
      }
    } catch {
      // ignore
    }
    try {
      const countsRaw = localStorage.getItem(popupCountsStorageKey);
      if (countsRaw) {
        const parsed = JSON.parse(countsRaw) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object') {
          Object.entries(parsed).forEach(([k, v]) => {
            if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
              mergedCounts[k] = v;
            }
          });
        }
      }
    } catch {
      // ignore
    }
    setPopupViewCounts(mergedCounts);

    try {
      const sessRaw = sessionStorage.getItem(popupSessionStorageKey);
      if (sessRaw) {
        const parsed = JSON.parse(sessRaw);
        if (Array.isArray(parsed)) {
          setSessionDismissedPopups(new Set(parsed.filter((k): k is string => typeof k === 'string')));
        } else {
          setSessionDismissedPopups(new Set());
        }
      } else {
        setSessionDismissedPopups(new Set());
      }
    } catch {
      setSessionDismissedPopups(new Set());
    }

    setOfficialFollowDismissed(sessionStorage.getItem(officialFollowSessionKey) === 'true');
  }, [legacyPopupStorageKey, popupCountsStorageKey, popupSessionStorageKey, officialFollowSessionKey]);

  // Subscribe to Share leaderboard, referrals, reading progress, study summary, videos, and leaderboard data
  useEffect(() => {
    if (!firebaseUser) {
      setShareStats([]);
      setContributors([]);
      setCommunityProfiles([]);
      setVideoUpdates([]);
      setPublishedExams([]);
      setMyReferrals([]);
      setReadingProgress([]);
      setStudySummary(null);
      return;
    }
    const unsubStats = subscribeShareStats(setShareStats);
    const unsubContribs = subscribeContributors(setContributors);
    const unsubProfiles = subscribeCommunityProfiles(setCommunityProfiles);
    const unsubVideos = subscribeVideoUpdates(isAdmin, setVideoUpdates);
    const unsubExams = mode === 'home' ? subscribeExams(false, setPublishedExams) : () => undefined;
    const unsubRefs = subscribeMyReferrals(firebaseUser.uid, setMyReferrals);
    const unsubProgress = subscribeMyReadingProgress(firebaseUser.uid, setReadingProgress);
    const unsubStudy = subscribeMyStudySummary(firebaseUser.uid, setStudySummary);
    return () => {
      unsubStats();
      unsubContribs();
      unsubProfiles();
      unsubVideos();
      unsubExams();
      unsubRefs();
      unsubProgress();
      unsubStudy();
    };
  }, [firebaseUser, isAdmin, mode]);

  const officialAdminProfile = useMemo(
    () =>
      communityProfiles.find(
        (p) => p.isOfficialAdmin || p.badge === 'Official Admin'
      ) ?? null,
    [communityProfiles]
  );

  const activeAnnouncements = useMemo(
    () => announcements.filter((a) => isAnnouncementActive(a)),
    [announcements]
  );

  const nextPopupAnnouncement = useMemo(() => {
    return (
      activeAnnouncements.find((ann) => {
        if (!ann.isPopup) return false;
        const verKey = `${ann.id}:${ann.updatedAt?.toMillis?.() ?? 0}`;
        if (sessionDismissedPopups.has(verKey)) return false;

        const mode = ann.popupMode === 'until_expiry' ? 'until_expiry' : 'once';
        const maxDisplays =
          typeof ann.popupMaxDisplays === 'number'
            ? ann.popupMaxDisplays
            : mode === 'once'
            ? 1
            : 0;
        const shownCount = popupViewCounts[verKey] || 0;

        if (mode === 'once') {
          const cap = maxDisplays > 0 ? maxDisplays : 1;
          return shownCount < cap;
        }
        // mode === 'until_expiry': active check already verifies expiresAt >= now
        if (maxDisplays > 0) {
          return shownCount < maxDisplays;
        }
        return true;
      }) ?? null
    );
  }, [activeAnnouncements, sessionDismissedPopups, popupViewCounts]);

  const handleDismissPopupAnnouncement = useCallback(
    (ann: AnnouncementItem) => {
      const verKey = `${ann.id}:${ann.updatedAt?.toMillis?.() ?? 0}`;
      setSessionDismissedPopups((prev) => {
        const next = new Set(prev);
        next.add(verKey);
        try {
          sessionStorage.setItem(popupSessionStorageKey, JSON.stringify(Array.from(next).slice(-40)));
        } catch {
          // ignore
        }
        return next;
      });
      setPopupViewCounts((prev) => {
        const next = { ...prev, [verKey]: (prev[verKey] || 0) + 1 };
        const entries = Object.entries(next);
        const trimmed = entries.length > 60 ? Object.fromEntries(entries.slice(-60)) : next;
        try {
          localStorage.setItem(popupCountsStorageKey, JSON.stringify(trimmed));
        } catch {
          // ignore quota error
        }
        return trimmed;
      });
    },
    [popupSessionStorageKey, popupCountsStorageKey]
  );

  const handleDismissOfficialFollow = useCallback(() => {
    sessionStorage.setItem(officialFollowSessionKey, 'true');
    setOfficialFollowDismissed(true);
  }, [officialFollowSessionKey]);

  const handleFollowOfficialAdmin = useCallback(async () => {
    if (!officialAdminProfile || officialFollowBusy) return;
    setOfficialFollowBusy(true);
    try {
      await toggleFollow(officialAdminProfile.uid, officialAdminProfile.displayName);
      showToast(
        `Following ${officialAdminProfile.displayName}`,
        'success',
        'You will receive priority updates and official 24-hour status briefings.'
      );
      handleDismissOfficialFollow();
    } catch (err) {
      showToast('Could not follow admin', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setOfficialFollowBusy(false);
    }
  }, [officialAdminProfile, officialFollowBusy, toggleFollow, showToast, handleDismissOfficialFollow]);

  const myShareStat = useMemo(
    () => shareStats.find((s) => s.uid === firebaseUser?.uid),
    [shareStats, firebaseUser?.uid]
  );

  const progressMap = useMemo(() => {
    const map = new Map<string, ReadingProgress>();
    readingProgress.forEach((p) => map.set(p.bookId, p));
    return map;
  }, [readingProgress]);

  const timer = useStudyTimer({
    userId: firebaseUser?.uid,
    studySummary,
    progressMap,
  });
  const setLinkedTimerBook = timer.setLinkedBook;

  // Pop up the WhatsApp channel announcement once per session in the Student Portal
  useEffect(() => {
    const alreadyDismissed = sessionStorage.getItem(WHATSAPP_DISMISSED_KEY) === 'true';
    if (!alreadyDismissed) {
      const timerId = window.setTimeout(() => {
        setWhatsappPopupOpen(true);
      }, 450);
      return () => window.clearTimeout(timerId);
    }
  }, []);

  const handleDismissWhatsappPopup = useCallback(() => {
    sessionStorage.setItem(WHATSAPP_DISMISSED_KEY, 'true');
    setWhatsappPopupOpen(false);
  }, []);

  const publishedBooks = useMemo(
    () => books.filter((b) => b.published),
    [books]
  );

  const featuredBooks = useMemo(
    () => publishedBooks.filter((b) => b.featured).slice(0, 6),
    [publishedBooks]
  );

  const recentBooks = useMemo(
    () => publishedBooks.slice(0, 4),
    [publishedBooks]
  );

  const availableSubjects = useMemo(() => {
    const set = new Set<string>();
    publishedBooks.forEach((b) => {
      if (b.subject) set.add(b.subject);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [publishedBooks]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    publishedBooks.forEach((b) => {
      const key = b.category || 'Uncategorized';
      counts[key] = (counts[key] || 0) + 1;
    });
    return counts;
  }, [publishedBooks]);

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = publishedBooks.filter((book) => {
      if (shortcutView === 'saved' && !savedBookIds.has(book.id)) return false;
      if (shortcutView === 'featured' && !book.featured) return false;
      if (shortcutView === 'reading' && !progressMap.has(book.id)) return false;
      if (selectedCategory !== 'ALL' && book.category !== selectedCategory) return false;
      if (selectedSubject !== 'ALL' && book.subject !== selectedSubject) return false;
      if (selectedType !== 'ALL' && book.resourceType !== selectedType) return false;
      if (!q) return true;
      const haystack = [
        book.title,
        book.subject,
        book.category,
        book.resourceType,
        book.keywords || '',
        book.description,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    const sorted = [...list];
    if (sortOrder === 'alpha-asc') {
      sorted.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortOrder === 'alpha-desc') {
      sorted.sort((a, b) => b.title.localeCompare(a.title));
    } else {
      const now = Date.now();
      sorted.sort((a, b) => {
        const ta = a.uploadedAt?.toMillis() ?? now;
        const tb = b.uploadedAt?.toMillis() ?? now;
        return tb - ta;
      });
    }
    return sorted;
  }, [
    publishedBooks,
    shortcutView,
    savedBookIds,
    progressMap,
    searchQuery,
    selectedCategory,
    selectedSubject,
    selectedType,
    sortOrder,
  ]);

  const hasActiveFilters =
    shortcutView !== 'all' ||
    searchQuery.trim() !== '' ||
    selectedCategory !== 'ALL' ||
    selectedSubject !== 'ALL' ||
    selectedType !== 'ALL';

  useEffect(() => {
    setVisibleCatalogCount(CATALOG_PAGE_SIZE);
  }, [shortcutView, searchQuery, selectedCategory, selectedSubject, selectedType, sortOrder]);

  const paginatedCatalogBooks = useMemo(
    () => filteredBooks.slice(0, visibleCatalogCount),
    [filteredBooks, visibleCatalogCount]
  );

  const resetFilters = useCallback(() => {
    setShortcutView('all');
    setSearchQuery('');
    setSelectedCategory('ALL');
    setSelectedSubject('ALL');
    setSelectedType('ALL');
    setSortOrder('recent');
  }, []);

  const profileNameRef = useRef<string | undefined>(profile?.fullName);
  profileNameRef.current = profile?.fullName;

  const handleReadBook = useCallback(
    (book: BookResource) => {
      setActivePdfBook(book);
      setLinkedTimerBook(book);
      if (firebaseUser) {
        void logStudentActivity({
          userId: firebaseUser.uid,
          userName: profileNameRef.current || firebaseUser.displayName || 'Student',
          resourceId: book.id,
          resourceTitle: book.title,
          action: 'view',
        });
      }
    },
    [firebaseUser, setLinkedTimerBook]
  );

  const progressMapRef = useRef(progressMap);
  progressMapRef.current = progressMap;

  const handleSaveProgress = useCallback(
    (
      book: BookResource,
      currentPage: number,
      totalPages: number,
      statusOverride?: ReadingStatus
    ) => {
      if (!firebaseUser) return;
      const existing = progressMapRef.current.get(book.id);
      void saveReadingProgress({
        userId: firebaseUser.uid,
        book,
        currentPage,
        totalPages,
        statusOverride,
        existingStudyMinutes: existing?.studyMinutes ?? 0,
      });
    },
    [firebaseUser]
  );

  const handleUpdateDailyGoal = useCallback(
    (goalMinutes: number) => {
      if (!firebaseUser) return;
      void updateDailyStudyGoal(firebaseUser.uid, goalMinutes, studySummary).then(() => {
        showToast('Daily study goal updated', 'success', `Set to ${goalMinutes} minutes per day.`);
      });
    },
    [firebaseUser, studySummary, showToast]
  );

  const handleShareBook = useCallback((book: BookResource) => {
    setSharingTarget({ mode: 'book', book });
  }, []);

  const handleOpenShareLibrary = useCallback(() => {
    setSharingTarget({ mode: 'library' });
  }, []);

  const handleToggleBookmark = useCallback(
    (book: BookResource) => {
      setSavedBookIds((prev) => {
        const next = new Set(prev);
        const removing = next.has(book.id);
        if (removing) {
          next.delete(book.id);
        } else {
          next.add(book.id);
        }
        try {
          localStorage.setItem(shortcutsStorageKey, JSON.stringify(Array.from(next)));
        } catch {
          // Ignore localStorage quota failures
        }
        showToast(
          removing ? 'Removed from shortcuts' : 'Saved to catalog shortcuts',
          'info',
          book.title
        );
        return next;
      });
    },
    [shortcutsStorageKey, showToast]
  );

  const handleCopyBookLink = useCallback(
    async (book: BookResource) => {
      const url = `${window.location.origin}/?book=${encodeURIComponent(book.id)}`;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(url);
        } else {
          const el = document.createElement('textarea');
          el.value = url;
          el.setAttribute('readonly', '');
          el.style.position = 'absolute';
          el.style.left = '-9999px';
          document.body.appendChild(el);
          el.select();
          document.execCommand('copy');
          el.remove();
        }
        showToast('Direct link copied', 'success', book.title);
      } catch {
        showToast('Copy failed', 'error', 'Could not access clipboard on this device.');
      }
    },
    [showToast]
  );

  const handleMarkBookCompleted = useCallback(
    (book: BookResource) => {
      const existing = progressMapRef.current.get(book.id);
      const totalPages = existing?.totalPages && existing.totalPages > 0 ? existing.totalPages : 1;
      handleSaveProgress(book, totalPages, totalPages, 'completed');
      showToast('Marked as completed', 'success', book.title);
    },
    [handleSaveProgress, showToast]
  );

  const jumpToSection = useCallback((sectionId: string) => {
    setCatalogMenuOpen(false);
    const el = document.getElementById(sectionId);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  }, []);

  // Auto-open shared book deep-link (?book=<id>) or internal notification/announcement book request
  useEffect(() => {
    if (!firebaseUser || dataLoading) return;
    const targetBookId = pendingBookId || initialSharedBookId;
    if (!targetBookId) return;
    const searchable = isAdmin ? books : publishedBooks;
    if (searchable.length === 0) return;

    const match = searchable.find((b) => b.id === targetBookId);
    if (match) {
      setActivePdfBook(match);
      setLinkedTimerBook(match);
    } else {
      showToast('Resource not found', 'error', 'This linked book is no longer available.');
    }
    if (pendingBookId) consumePendingBookId();
    if (initialSharedBookId) onConsumeSharedBook?.();
  }, [
    firebaseUser,
    dataLoading,
    pendingBookId,
    initialSharedBookId,
    books,
    publishedBooks,
    isAdmin,
    consumePendingBookId,
    onConsumeSharedBook,
    setLinkedTimerBook,
    showToast,
  ]);

  const handleOpenLinkedBookById = useCallback(
    (bookId: string) => {
      const searchable = isAdmin ? books : publishedBooks;
      const match = searchable.find((b) => b.id === bookId);
      if (match) {
        handleReadBook(match);
      } else {
        showToast('Book not available', 'error', 'The linked book could not be found in the library.');
      }
    },
    [isAdmin, books, publishedBooks, handleReadBook, showToast]
  );

  const handleDownloadBook = useCallback(
    async (book: BookResource) => {
      if (firebaseUser) {
        void logStudentActivity({
          userId: firebaseUser.uid,
          userName: profileNameRef.current || firebaseUser.displayName || 'Student',
          resourceId: book.id,
          resourceTitle: book.title,
          action: 'download',
        });
      }

      // Download inline Study Notes as a clean text document
      if (book.uploadSource === 'notes' || (!book.pdfUrl && book.textContent)) {
        const content = `${book.title}\nSubject: ${book.subject} | Category: ${book.category}\n\n${book.description ? book.description + '\n\n' : ''}${book.textContent || ''}`;
        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
        const blobUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = `${book.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.txt`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(blobUrl);
        showToast('Study notes downloaded', 'success', book.title);
        return;
      }

      const downloadTarget =
        book.uploadSource === 'link' || book.storagePath === 'external_link'
          ? getExternalDownloadUrl(book.pdfUrl)
          : book.pdfUrl;

      try {
        const response = await fetch(downloadTarget);
        if (response.ok) {
          const blob = await response.blob();
          const blobUrl = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = blobUrl;
          const safeFileName = `${book.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`;
          link.download = safeFileName;
          document.body.appendChild(link);
          link.click();
          link.remove();
          URL.revokeObjectURL(blobUrl);
          showToast('Download started', 'success', `${book.title} is downloading.`);
          return;
        }
      } catch {
        // Fallback to direct anchor download if Storage/Drive CORS restricts fetch
      }

      const link = document.createElement('a');
      link.href = downloadTarget;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.download = `${book.title}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      showToast('Opening file for download', 'info', book.title);
    },
    [firebaseUser, showToast]
  );

  const selectCategoryAndScroll = (categoryName: string) => {
    setSelectedCategory(categoryName);
    const el = document.getElementById('catalog-section');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  const activeSpecialOffers = useMemo(
    () =>
      specialOffersConfig?.offersEnabled
        ? specialOffersConfig.offers.filter((o) => o.active)
        : [],
    [specialOffersConfig]
  );

  const renderSpecialOffersSection = () => {
    if (activeSpecialOffers.length === 0) return null;
    return (
      <section aria-label="Special Offers" className="rounded-3xl border border-amber-300 bg-gradient-to-br from-amber-50 via-white to-emerald-50/70 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-800">
              <Tag className="w-3.5 h-3.5" />
              OWNER SPECIAL OFFERS
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
              {specialOffersConfig?.bannerTitle || 'Optional Study Bundles & Offers'}
            </h2>
            <p className="text-xs text-slate-600">
              {specialOffersConfig?.bannerSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenContact}
            className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 text-xs font-bold text-white hover:bg-emerald-900"
          >
            <Mail className="w-3.5 h-3.5" />
            Contact Owner
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {activeSpecialOffers.map((offer) => {
            const waText = `Assalam-o-Alaikum, I want to avail the "${offer.title}" (PKR ${offer.pricePkr}) on Haseeb's Digital Library — MDCAT BLAZE.`;
            return (
              <div
                key={offer.id}
                className="rounded-2xl border border-amber-200 bg-white p-4 flex flex-col justify-between gap-3 shadow-xs"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                      {offer.badge}
                    </span>
                    <div className="text-right">
                      <span className="font-mono-tabular text-base font-extrabold text-emerald-800">
                        PKR {offer.pricePkr.toLocaleString('en-PK')}
                      </span>
                      {offer.originalPricePkr > offer.pricePkr && (
                        <span className="ml-1.5 font-mono-tabular text-xs line-through text-slate-400">
                          PKR {offer.originalPricePkr.toLocaleString('en-PK')}
                        </span>
                      )}
                    </div>
                  </div>
                  <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                    {offer.title}
                  </h3>
                  {offer.description && (
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {offer.description}
                    </p>
                  )}
                  {offer.paymentSummary && (
                    <p className="text-[11px] font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                      {offer.paymentSummary}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <a
                    href={buildWhatsAppShareUrl(waText)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3 text-xs font-bold text-emerald-950 hover:bg-amber-300"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Avail Offer
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  // Unauthenticated Visitor Landing View
  if (!firebaseUser) {
    return (
      <>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-14 space-y-12">
          <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 text-white p-7 sm:p-12 lg:p-16 shadow-sm">
            <div className="max-w-3xl space-y-6">
              <div className="flex items-center gap-4">
                <BrandLogo size="lg" />
                <div>
                  <p className="text-xs sm:text-sm font-semibold tracking-wider text-emerald-300">
                    MDCAT BLAZE · IGNITE YOUR POTENTIAL
                  </p>
                  <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-white text-balance">
                    Haseeb&apos;s Digital Library
                  </h1>
                </div>
              </div>

              <p className="text-base sm:text-lg text-emerald-50/90 leading-relaxed max-w-2xl">
                Your centralized academic portal for verified MDCAT textbooks, solved past
                papers, concise subject notes, and institutional notices. Built for fast,
                distraction-free reading across Android phones, tablets, and desktops.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('auth')}
                  className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 text-sm sm:text-base font-bold text-emerald-950 hover:bg-emerald-50 transition-colors"
                >
                  <UserPlus className="w-5 h-5" aria-hidden="true" />
                  Sign In or Register to Enter Library
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('community')}
                  className="min-h-[48px] inline-flex items-center gap-2 rounded-xl border border-emerald-400/70 bg-emerald-800/70 px-5 py-3 text-sm sm:text-base font-semibold text-white hover:bg-emerald-700 transition-colors"
                >
                  <Users className="w-4 h-4" aria-hidden="true" />
                  Student Community
                </button>
                <button
                  type="button"
                  onClick={() => setWhatsappPopupOpen(true)}
                  className="min-h-[48px] inline-flex items-center gap-2 rounded-xl border border-emerald-500/60 bg-emerald-900/50 px-5 py-3 text-sm sm:text-base font-semibold text-white hover:bg-emerald-800 transition-colors"
                >
                  <MessageCircle className="w-4 h-4" aria-hidden="true" />
                  WhatsApp Channel
                </button>
                <button
                  type="button"
                  onClick={onOpenContact}
                  className="min-h-[48px] inline-flex items-center gap-2 rounded-xl border border-emerald-500/60 bg-emerald-900/50 px-5 py-3 text-sm sm:text-base font-semibold text-white hover:bg-emerald-800 transition-colors"
                >
                  <Mail className="w-4 h-4" aria-hidden="true" />
                  Contact Admin
                </button>
              </div>
            </div>
          </section>

          <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-2.5">
              <BookOpen className="w-6 h-6 text-emerald-700" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-slate-900">
                Curated Study Catalog
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Access Biology, Chemistry, Physics, English, Logical Reasoning, and full
                MDCAT practice books organized by subject and resource type.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-2.5">
              <Award className="w-6 h-6 text-emerald-700" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-slate-900">
                Contribute &amp; Earn Badges
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Students can contribute study notes, PDFs, or Google Drive links for admin
                review and unlock Contributor Badges as submissions are approved.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-2.5">
              <Bell className="w-6 h-6 text-emerald-700" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-slate-900">
                Verified Announcements
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Stay informed on syllabus updates, newly uploaded mock papers, and key
                academic notices published directly by Muhammad Haseeb.
              </p>
            </div>
          </section>

          {renderSpecialOffersSection()}
        </div>

        <WhatsAppChannelPopup
          open={whatsappPopupOpen}
          onFollow={handleDismissWhatsappPopup}
          onClose={handleDismissWhatsappPopup}
        />
      </>
    );
  }

  const displayName =
    profile?.fullName || firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Student';

  const publishedVideosCount = useMemo(
    () => videoUpdates.filter((v) => v.published).length,
    [videoUpdates]
  );

  const portalShortcuts = [
    {
      id: 'merit-search',
      label: 'Smart Merit Search',
      sub: 'Search UHS, PMDC & university merit lists',
      icon: GraduationCap,
      tone: 'bg-emerald-50 text-emerald-950 border-emerald-300 hover:border-emerald-500',
      action: () => onNavigate('merit-search'),
    },
    {
      id: 'library',
      label: 'Digital Library & Resources',
      sub: `${publishedBooks.length} books, notes & past papers`,
      icon: BookOpen,
      tone: 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:border-emerald-400',
      action: () => onNavigate('library'),
    },
    {
      id: 'videos',
      label: 'Video Lectures & Updates',
      sub: `${publishedVideosCount} video briefings & sessions`,
      icon: PlayCircle,
      tone: 'bg-rose-50 text-rose-900 border-rose-200 hover:border-rose-300',
      action: () => onNavigate('videos'),
    },
    {
      id: 'announcements',
      label: 'Announcements & Notices',
      sub: `${activeAnnouncements.length} active academic updates`,
      icon: Bell,
      tone: 'bg-amber-50 text-amber-950 border-amber-200 hover:border-amber-400',
      action: () => onNavigate('announcements'),
    },
    {
      id: 'exams',
      label: 'Mock Exams & Simulator',
      sub: `${publishedExams.length} timed MDCAT papers`,
      icon: ClipboardCheck,
      tone: 'bg-emerald-50 text-emerald-950 border-emerald-200 hover:border-emerald-400',
      action: () => onNavigate('practice', 'exams'),
    },
    {
      id: 'practice',
      label: 'Practice MCQ Drills',
      sub: 'Chapter-wise timed MCQ practice',
      icon: Target,
      tone: 'bg-teal-50 text-teal-900 border-teal-200 hover:border-teal-400',
      action: () => onNavigate('practice', 'drills'),
    },
    {
      id: 'flashcards',
      label: 'Smart Flashcards',
      sub: `${learningStats?.dueFlashcards ?? 0} due for spaced revision`,
      icon: Layers,
      tone: 'bg-amber-50 text-amber-900 border-amber-200 hover:border-amber-400',
      action: () => onNavigate('learning', 'flashcards'),
    },
    {
      id: 'mistakes',
      label: 'Mistake Notebook',
      sub: `${learningStats?.unrevisedMistakes ?? 0} unrevised questions`,
      icon: NotebookPen,
      tone: 'bg-rose-50 text-rose-900 border-rose-200 hover:border-rose-300',
      action: () => onNavigate('learning', 'mistakes'),
    },
    {
      id: 'doubts',
      label: 'Doubt-Solving Centre',
      sub: `${learningStats?.openDoubts ?? 0} open teacher questions`,
      icon: HelpCircle,
      tone: 'bg-slate-50 text-slate-900 border-slate-200 hover:border-emerald-400',
      action: () => onNavigate('learning', 'doubts'),
    },
    {
      id: 'weakness',
      label: 'AI Weakness Detector',
      sub: learningStats?.weakSubject
        ? `Focus: ${learningStats.weakSubject}`
        : 'Accuracy & revision plan',
      icon: Brain,
      tone: 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:border-emerald-400',
      action: () => onNavigate('learning', 'weakness'),
    },
    {
      id: 'ai-tutor',
      label: 'MDCAT Blaze AI Tutor',
      sub: 'Tables, flashcards & study diagrams',
      icon: Sparkles,
      tone: 'bg-amber-50 text-amber-950 border-amber-200 hover:border-amber-400',
      action: () => onNavigate('ai-tutor'),
    },
    {
      id: 'spoken-english',
      label: 'Spoken English Coach',
      sub: 'Daily Gemini fluency & medical viva',
      icon: Languages,
      tone: 'bg-teal-50 text-teal-950 border-teal-200 hover:border-teal-400',
      action: () => onNavigate('spoken-english'),
    },
    {
      id: 'voice-lectures',
      label: 'Voice Lectures & Calls',
      sub: 'Live teacher broadcasts & 1-on-1 calls',
      icon: Radio,
      tone: 'bg-rose-50 text-rose-900 border-rose-200 hover:border-rose-300',
      action: () => onNavigate('voice-lectures'),
    },
    {
      id: 'study-hub',
      label: 'Study Timer & Progress',
      sub: `${studySummary?.todayMinutes ?? 0}m studied today · Daily goal`,
      icon: Clock,
      tone: 'bg-teal-50 text-teal-900 border-teal-200 hover:border-teal-400',
      action: () => onNavigate('study-hub'),
    },
    {
      id: 'community',
      label: 'Student Community & Chat',
      sub: 'Direct chat, posts & 24h statuses',
      icon: Users,
      tone: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:border-emerald-400',
      action: () => onNavigate('community', 'chat'),
    },
    {
      id: 'shorts',
      label: 'MDCAT Shorts',
      sub: 'Quick visual study reels',
      icon: Clapperboard,
      tone: 'bg-amber-50 text-amber-900 border-amber-200 hover:border-amber-400',
      action: () => setShortsModalOpen(true),
    },
    {
      id: 'contribute',
      label: 'Contribute & Badges',
      sub: 'Upload notes & earn rewards',
      icon: Award,
      tone: 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:border-emerald-400',
      action: () => onNavigate('contribute'),
    },
    {
      id: 'leaderboard',
      label: 'Community Leaderboard',
      sub: 'Top contributors & sharers',
      icon: Trophy,
      tone: 'bg-amber-50 text-amber-950 border-amber-200 hover:border-amber-400',
      action: () => onNavigate('leaderboard'),
    },
    {
      id: 'browser',
      label: 'In-App Study Browser',
      sub: 'UHS, PMDC & medical portals',
      icon: Compass,
      tone: 'bg-slate-50 text-slate-900 border-slate-200 hover:border-emerald-400',
      action: () => onNavigate('browser'),
    },
    {
      id: 'profile',
      label: 'Profile & Certificates',
      sub: 'Verified PDF certificates & settings',
      icon: User,
      tone: 'bg-slate-50 text-slate-900 border-slate-200 hover:border-emerald-400',
      action: () => onNavigate('profile'),
    },
    {
      id: 'whatsapp',
      label: 'WhatsApp Channel',
      sub: 'Join official study alerts',
      icon: MessageCircle,
      tone: 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:border-emerald-400',
      action: () => setWhatsappPopupOpen(true),
    },
    {
      id: 'support',
      label: 'Help & Support',
      sub: 'Contact admin desk',
      icon: Mail,
      tone: 'bg-slate-50 text-slate-900 border-slate-200 hover:border-emerald-400',
      action: onOpenContact,
    },
  ];

  const backToHomeBar = (
    <div className="flex items-center justify-between gap-3">
      <button
        type="button"
        onClick={() => onNavigate('student')}
        className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs sm:text-sm font-bold text-emerald-950 hover:bg-emerald-50 hover:border-emerald-300 transition-colors"
      >
        <ArrowLeft className="w-4 h-4 text-emerald-700" aria-hidden="true" />
        Back to Home
      </button>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-8">
      {mode !== 'home' && backToHomeBar}

      {mode === 'home' && (
        <>
          {appStudioConfig?.noticeBannerEnabled && appStudioConfig.noticeBannerText?.trim() && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm font-semibold text-amber-950">
              <div className="flex items-center gap-2 min-w-0">
                <Bell className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                <span>{appStudioConfig.noticeBannerText}</span>
              </div>
              {appStudioConfig.noticeBannerActionType === 'url' &&
              appStudioConfig.noticeBannerTargetUrl &&
              /^https?:\/\//i.test(appStudioConfig.noticeBannerTargetUrl) ? (
                <a
                  href={appStudioConfig.noticeBannerTargetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[32px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-3 text-xs font-bold text-white hover:bg-emerald-900 shrink-0"
                >
                  {appStudioConfig.noticeBannerActionLabel?.trim() || 'Open Link'}
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              ) : appStudioConfig.noticeBannerActionType === 'portal' &&
                appStudioConfig.noticeBannerTargetTab?.trim() ? (
                <button
                  type="button"
                  onClick={() => {
                    const tab = appStudioConfig.noticeBannerTargetTab!.trim();
                    if (
                      tab === 'flashcards' ||
                      tab === 'mistakes' ||
                      tab === 'doubts' ||
                      tab === 'weakness'
                    ) {
                      onNavigate('learning', tab);
                    } else if (tab === 'chat') {
                      onNavigate('community', 'chat');
                    } else {
                      onNavigate(tab as AppView);
                    }
                  }}
                  className="min-h-[32px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-3 text-xs font-bold text-white hover:bg-emerald-900 shrink-0"
                >
                  {appStudioConfig.noticeBannerActionLabel?.trim() || 'Open Now'}
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          )}

          {/* Personalized Home Dashboard Hero */}
          <section className="rounded-3xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 text-white p-6 sm:p-10 shadow-sm">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
              <div className="space-y-4 max-w-2xl">
                <div className="flex items-center gap-3.5">
                  <BrandLogo size="md" />
                  <div>
                    <p className="text-xs font-semibold tracking-wider text-emerald-300">
                      {appStudioConfig?.heroBadge || 'MDCAT BLAZE · STUDENT DASHBOARD'}
                    </p>
                    <p className="text-xs text-emerald-100/80">
                      {appStudioConfig?.heroTitle || "Haseeb's Digital Library"}
                    </p>
                  </div>
                </div>

                <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-white text-balance">
                  Welcome back, {displayName}
                </h1>
                <p className="text-sm sm:text-base text-emerald-100/90 leading-relaxed">
                  {appStudioConfig?.heroSubtitle ||
                    'Track your preparation metrics and open any library catalog, video lecture, mock exam, or AI tool directly from the shortcuts below.'}
                </p>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate('library')}
                    className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2 text-xs sm:text-sm font-bold text-emerald-950 hover:bg-emerald-50 transition-colors"
                  >
                    <BookOpen className="w-4 h-4" aria-hidden="true" />
                    Open Library
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('merit-search')}
                    className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700/80 border border-emerald-400/50 px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-emerald-600 transition-colors"
                  >
                    <GraduationCap className="w-4 h-4 text-amber-300" aria-hidden="true" />
                    Smart Merit Search
                  </button>
                  <button
                    type="button"
                    onClick={() => setSharingTarget({ mode: 'library' })}
                    className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-amber-300/95 px-4 py-2 text-xs sm:text-sm font-bold text-emerald-950 hover:bg-amber-200 transition-colors"
                  >
                    <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      Share &amp; Badges
                      {myShareStat ? ` (${myShareStat.shareCount})` : ''}
                    </span>
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => onNavigate('admin')}
                      className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs sm:text-sm font-bold text-emerald-950 hover:bg-amber-300 transition-colors"
                    >
                      <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                      Open Portal
                    </button>
                  )}
                </div>
              </div>

              {/* Real Library & Study Snapshot Counters (Click to Open Dedicated View) */}
              <div className="grid grid-cols-3 gap-3 sm:gap-4 lg:w-80 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate('library')}
                  className="rounded-2xl bg-white/10 border border-white/15 p-4 text-center hover:bg-white/15 transition-colors"
                >
                  <p className="font-mono-tabular text-2xl sm:text-3xl font-bold text-white">
                    {publishedBooks.length}
                  </p>
                  <p className="mt-1 text-xs text-emerald-100/85">Resources</p>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('study-hub')}
                  className="rounded-2xl bg-white/10 border border-white/15 p-4 text-center hover:bg-white/15 transition-colors"
                >
                  <p className="font-mono-tabular text-2xl sm:text-3xl font-bold text-white">
                    {studySummary?.streakDays ?? 0}d
                  </p>
                  <p className="mt-1 text-xs text-emerald-100/85">Study Streak</p>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('announcements')}
                  className="rounded-2xl bg-white/10 border border-white/15 p-4 text-center hover:bg-white/15 transition-colors"
                >
                  <p className="font-mono-tabular text-2xl sm:text-3xl font-bold text-white">
                    {activeAnnouncements.length}
                  </p>
                  <p className="mt-1 text-xs text-emerald-100/85">Notices</p>
                </button>
              </div>
            </div>
          </section>

          {/* Real Student Progress Overview Dashboard */}
          <section aria-label="Student Progress Overview" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
                Your Preparation Dashboard
              </h2>
              {learningStats?.weakSubject && (
                <button
                  type="button"
                  onClick={() => onNavigate('learning', 'weakness')}
                  className="text-xs font-semibold text-amber-800 hover:underline"
                >
                  Focus Area: {learningStats.weakSubject}
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <button
                type="button"
                onClick={() => onNavigate('library')}
                className="text-left rounded-2xl border border-slate-200 bg-white p-4 hover:border-emerald-400 transition-colors"
              >
                <p className="text-xs font-semibold text-slate-500">Books Reading</p>
                <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-slate-900">
                  {readingProgress.length}
                </p>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('study-hub')}
                className="text-left rounded-2xl border border-slate-200 bg-white p-4 hover:border-emerald-400 transition-colors"
              >
                <p className="text-xs font-semibold text-slate-500">Studied Today</p>
                <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-emerald-800">
                  {studySummary?.todayMinutes ?? 0}m
                </p>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('learning', 'flashcards')}
                className="text-left rounded-2xl border border-slate-200 bg-white p-4 hover:border-emerald-400 transition-colors"
              >
                <p className="text-xs font-semibold text-slate-500">Due Flashcards</p>
                <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-slate-900">
                  {learningStats?.dueFlashcards ?? 0}
                </p>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('learning', 'mistakes')}
                className="text-left rounded-2xl border border-slate-200 bg-white p-4 hover:border-emerald-400 transition-colors"
              >
                <p className="text-xs font-semibold text-slate-500">Unrevised Mistakes</p>
                <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-rose-700">
                  {learningStats?.unrevisedMistakes ?? 0}
                </p>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('learning', 'doubts')}
                className="text-left rounded-2xl border border-slate-200 bg-white p-4 hover:border-emerald-400 transition-colors"
              >
                <p className="text-xs font-semibold text-slate-500">Open Doubts</p>
                <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-slate-900">
                  {learningStats?.openDoubts ?? 0}
                </p>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('practice', 'exams')}
                className="text-left rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 hover:border-emerald-400 transition-colors"
              >
                <p className="text-xs font-semibold text-emerald-900">Predicted Score</p>
                <p className="mt-1.5 font-mono-tabular text-xl font-bold text-emerald-950">
                  {learningStats && learningStats.testsTaken > 0 && learningStats.predictedScore !== null
                    ? `${learningStats.predictedScore}/180`
                    : 'Take 1st exam'}
                </p>
              </button>
            </div>
          </section>

          {/* Portal Shortcuts Hub — Opens Each Section Into Its Own Dedicated Page */}
          <section aria-label="Portal Shortcuts" className="space-y-3">
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
                Quick Shortcuts
              </h2>
              <p className="text-xs sm:text-sm text-slate-600">
                Select any card below to open its full workspace with a Back to Home option.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {(appStudioConfig?.enabledShortcuts && appStudioConfig.enabledShortcuts.length > 0
                ? portalShortcuts.filter(
                    (s) => s.id === 'merit-search' || appStudioConfig.enabledShortcuts.includes(s.id)
                  )
                : portalShortcuts
              ).map((shortcut) => {
                const Icon = shortcut.icon;
                return (
                  <button
                    key={shortcut.id}
                    type="button"
                    onClick={shortcut.action}
                    className={`min-h-[78px] text-left rounded-2xl border p-4 transition-all flex items-center justify-between gap-3 group ${shortcut.tone}`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <Icon className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="font-display text-sm font-bold leading-snug truncate">
                          {shortcut.label}
                        </p>
                        <p className="text-[11px] opacity-80 truncate mt-0.5">{shortcut.sub}</p>
                      </div>
                    </div>
                    <ArrowRight
                      className="w-4 h-4 shrink-0 opacity-50 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all"
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          </section>

          {renderSpecialOffersSection()}
        </>
      )}

      {mode === 'library' && (
        /* Focused Digital Library Catalog Header */
        <section className="rounded-3xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 text-white p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="space-y-2.5 max-w-2xl">
              <p className="text-xs font-semibold tracking-wider text-emerald-300">
                HASEEB&apos;S DIGITAL LIBRARY · COMPLETE CATALOG
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                MDCAT Books, Notes &amp; Past Papers
              </h1>
              <p className="text-sm text-emerald-100/90 leading-relaxed">
                Search verified PDF textbooks, solved past papers, concise subject notes, and study
                guides, or bookmark materials for instant revision.
              </p>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <a
                  href="#categories-section"
                  className="min-h-[40px] inline-flex items-center rounded-xl bg-white/15 border border-white/25 px-4 py-2 text-xs font-semibold text-white hover:bg-white/25 transition-colors"
                >
                  Browse Categories
                </a>
                <button
                  type="button"
                  onClick={() => onNavigate('contribute')}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-emerald-950 hover:bg-amber-300 transition-colors"
                >
                  <Award className="w-3.5 h-3.5" aria-hidden="true" />
                  Contribute Resource
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 lg:w-72 shrink-0">
              <div className="rounded-2xl bg-white/10 border border-white/15 p-3.5 text-center">
                <p className="font-mono-tabular text-2xl font-bold text-white">
                  {publishedBooks.length}
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-100/85">Resources</p>
              </div>
              <div className="rounded-2xl bg-white/10 border border-white/15 p-3.5 text-center">
                <p className="font-mono-tabular text-2xl font-bold text-white">
                  {categories.length}
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-100/85">Categories</p>
              </div>
              <div className="rounded-2xl bg-white/10 border border-white/15 p-3.5 text-center">
                <p className="font-mono-tabular text-2xl font-bold text-white">
                  {savedBookIds.size}
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-100/85">Saved</p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Dedicated Announcements View */}
      {mode === 'announcements' && (
        <section id="announcements-section" className="space-y-4 scroll-mt-20">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                Latest Announcements
              </h1>
              <p className="text-sm text-slate-600">
                Important academic updates and newly released study schedules.
              </p>
            </div>
          </div>

          {dataLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[1, 2].map((n) => (
                <div
                  key={n}
                  className="h-28 rounded-2xl border border-slate-200 bg-white animate-pulse p-5"
                />
              ))}
            </div>
          ) : activeAnnouncements.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
              No active announcements right now. Check back soon for exam schedules and new
              study updates.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activeAnnouncements.map((notice) => {
                const isUrgent = notice.priority === 'urgent';
                const isImportant = notice.priority === 'important';
                const portalLink =
                  notice.linkedTargetType === 'book' && notice.linkedTargetId
                    ? { type: 'book' as const, id: notice.linkedTargetId }
                    : notice.linkedTargetType === 'exam' && notice.linkedTargetId
                    ? { type: 'exam' as const, id: notice.linkedTargetId }
                    : notice.linkUrl
                    ? parsePortalDeepLink(notice.linkUrl)
                    : null;
                return (
                  <article
                    key={notice.id}
                    className={`rounded-2xl border p-5 bg-white shadow-2xs ${
                      isUrgent
                        ? 'border-red-200 bg-red-50/30'
                        : isImportant
                        ? 'border-amber-200 bg-amber-50/30'
                        : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 text-xs mb-2">
                      <span
                        className={`inline-flex items-center gap-1.5 font-semibold ${
                          isUrgent
                            ? 'text-red-700'
                            : isImportant
                            ? 'text-amber-700'
                            : 'text-emerald-800'
                        }`}
                      >
                        {isUrgent ? (
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : isImportant ? (
                          <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Info className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        {isUrgent
                          ? 'Urgent Notice'
                          : isImportant
                          ? 'Important Update'
                          : 'Academic Notice'}
                      </span>
                      <span className="text-slate-500 font-mono-tabular">
                        {formatTimestamp(notice.createdAt)}
                      </span>
                    </div>
                    <h3 className="font-display text-base font-bold text-slate-900">
                      {notice.title}
                    </h3>
                    <p className="mt-1.5 text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                      {notice.description}
                    </p>
                    {notice.mediaType === 'image' && notice.mediaUrl && (
                      <img
                        src={notice.mediaUrl}
                        alt={notice.title}
                        loading="lazy"
                        className="mt-3 w-full max-h-56 object-cover rounded-xl border border-slate-200"
                      />
                    )}
                    {notice.mediaType === 'video' && notice.mediaUrl && (
                      <video
                        src={notice.mediaUrl}
                        controls
                        preload="metadata"
                        className="mt-3 w-full max-h-56 rounded-xl bg-slate-950"
                      />
                    )}
                    {portalLink ? (
                      <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-emerald-900 truncate">
                          {portalLink.type === 'book' ? 'Linked Library Book: ' : 'Linked Mock Test: '}
                          {notice.linkedTargetTitle || (portalLink.type === 'book' ? 'Study Resource' : 'MDCAT Exam')}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (portalLink.type === 'book') {
                              handleOpenLinkedBookById(portalLink.id);
                            } else {
                              openPortalExamById(portalLink.id);
                            }
                          }}
                          className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-900 transition-colors shrink-0"
                        >
                          {portalLink.type === 'book' ? (
                            <>
                              <BookOpen className="w-3.5 h-3.5" />
                              Open Book
                            </>
                          ) : (
                            <>
                              <FileCheck2 className="w-3.5 h-3.5" />
                              Start Mock Test
                            </>
                          )}
                        </button>
                      </div>
                    ) : (
                      (notice.linkUrl || notice.linkPreview) && (
                        <LinkPreviewCard
                          linkUrl={notice.linkUrl}
                          linkPreview={notice.linkPreview}
                        />
                      )
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Dedicated Video Lectures View */}
      {mode === 'videos' && <VideoUpdatesSection videos={videoUpdates} />}

      {/* Dedicated Study Timer & Progress View */}
      {mode === 'study-hub' && (
        <StudyProgressSection
          books={publishedBooks}
          readingProgress={readingProgress}
          studySummary={studySummary}
          timer={timer}
          onResumeBook={handleReadBook}
          onUpdateGoal={handleUpdateDailyGoal}
        />
      )}



      {/* Library Mode Sections: Featured, Recently Added, Full Searchable Catalog & Categories */}
      {mode === 'library' && (
        <>
      {/* Featured Books (shown when no search/filter active) */}
      {!hasActiveFilters && featuredBooks.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-emerald-700" aria-hidden="true" />
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Featured Books &amp; Guides
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {featuredBooks.map((book) => (
              <BookCard
                key={book.id}
                book={book}
                progress={progressMap.get(book.id)}
                isBookmarked={savedBookIds.has(book.id)}
                onRead={handleReadBook}
                onDownload={handleDownloadBook}
                onShare={handleShareBook}
                onToggleBookmark={handleToggleBookmark}
                onCopyLink={handleCopyBookLink}
                onMarkCompleted={handleMarkBookCompleted}
              />
            ))}
          </div>
        </section>
      )}

      {/* Recently Added Resources strip */}
      {!hasActiveFilters && recentBooks.length > 0 && (
        <section className="space-y-4">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Recently Added Resources
            </h2>
            <p className="text-sm text-slate-600">
              Newest PDF books, notes, and past papers uploaded to the library.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {recentBooks.map((book) => (
              <BookCard
                key={`recent_${book.id}`}
                book={book}
                progress={progressMap.get(book.id)}
                isBookmarked={savedBookIds.has(book.id)}
                onRead={handleReadBook}
                onDownload={handleDownloadBook}
                onShare={handleShareBook}
                onToggleBookmark={handleToggleBookmark}
                onCopyLink={handleCopyBookLink}
                onMarkCompleted={handleMarkBookCompleted}
              />
            ))}
          </div>
        </section>
      )}

      {/* Search, Filtering & Complete Library Catalog */}
      <section id="catalog-section" className="space-y-5 scroll-mt-20">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Browse Library Catalog
            </h2>
            <p className="text-sm text-slate-600">
              Use quick shortcuts or search by book title, subject, category, and keywords.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                setCatalogViewMode((m) => (m === 'grid' ? 'compact' : 'grid'))
              }
              aria-label={
                catalogViewMode === 'grid'
                  ? 'Switch to compact list view'
                  : 'Switch to card grid view'
              }
              title={
                catalogViewMode === 'grid' ? 'Compact list view' : 'Card grid view'
              }
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:border-emerald-400 transition-colors"
            >
              {catalogViewMode === 'grid' ? (
                <List className="w-4 h-4" aria-hidden="true" />
              ) : (
                <LayoutGrid className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <div ref={catalogMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setCatalogMenuOpen((prev) => !prev)}
                aria-label="Catalog options"
                aria-haspopup="menu"
                aria-expanded={catalogMenuOpen}
                title="Catalog options"
                className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border transition-colors ${
                  catalogMenuOpen
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:border-emerald-400'
                }`}
              >
                <MoreVertical className="w-4 h-4" aria-hidden="true" />
              </button>

              {catalogMenuOpen && (
                <div
                  role="menu"
                  aria-label="Catalog shortcuts and view options"
                  className="absolute right-0 top-full mt-2 w-60 rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl z-40"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCatalogViewMode((m) => (m === 'grid' ? 'compact' : 'grid'));
                      setCatalogMenuOpen(false);
                    }}
                    className="w-full min-h-[42px] px-3.5 py-2 text-left text-sm font-medium text-slate-800 hover:bg-emerald-50 hover:text-emerald-950 flex items-center gap-2.5 transition-colors"
                  >
                    {catalogViewMode === 'grid' ? (
                      <List className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                    ) : (
                      <LayoutGrid className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {catalogViewMode === 'grid'
                        ? 'Switch to Compact List'
                        : 'Switch to Card Grid'}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShortcutView('saved');
                      setCatalogMenuOpen(false);
                    }}
                    className="w-full min-h-[42px] px-3.5 py-2 text-left text-sm font-medium text-slate-800 hover:bg-emerald-50 hover:text-emerald-950 flex items-center justify-between gap-2 transition-colors"
                  >
                    <span className="flex items-center gap-2.5">
                      <Bookmark className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                      <span>Saved Shortcuts</span>
                    </span>
                    <span className="font-mono-tabular text-xs text-slate-500">
                      {savedBookIds.size}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShortcutView('reading');
                      setCatalogMenuOpen(false);
                    }}
                    className="w-full min-h-[42px] px-3.5 py-2 text-left text-sm font-medium text-slate-800 hover:bg-emerald-50 hover:text-emerald-950 flex items-center justify-between gap-2 transition-colors"
                  >
                    <span className="flex items-center gap-2.5">
                      <Clock className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                      <span>In Progress</span>
                    </span>
                    <span className="font-mono-tabular text-xs text-slate-500">
                      {readingProgress.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShortcutView('featured');
                      setCatalogMenuOpen(false);
                    }}
                    className="w-full min-h-[42px] px-3.5 py-2 text-left text-sm font-medium text-slate-800 hover:bg-emerald-50 hover:text-emerald-950 flex items-center gap-2.5 transition-colors"
                  >
                    <Star className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                    <span>Featured Resources</span>
                  </button>

                  <div className="my-1 border-t border-slate-100" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => jumpToSection('categories-section')}
                    className="w-full min-h-[42px] px-3.5 py-2 text-left text-sm font-medium text-slate-800 hover:bg-emerald-50 hover:text-emerald-950 flex items-center gap-2.5 transition-colors"
                  >
                    <FolderOpen className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                    <span>Jump to Categories</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCatalogMenuOpen(false);
                      onNavigate('contribute');
                    }}
                    className="w-full min-h-[42px] px-3.5 py-2 text-left text-sm font-medium text-slate-800 hover:bg-emerald-50 hover:text-emerald-950 flex items-center gap-2.5 transition-colors"
                  >
                    <Award className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                    <span>Contribute Material</span>
                  </button>

                  {hasActiveFilters && (
                    <>
                      <div className="my-1 border-t border-slate-100" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          resetFilters();
                          setCatalogMenuOpen(false);
                        }}
                        className="w-full min-h-[42px] px-3.5 py-2 text-left text-sm font-semibold text-emerald-800 hover:bg-emerald-50 flex items-center gap-2.5 transition-colors"
                      >
                        <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Clear All Filters</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Catalog Quick Shortcuts Bar */}
        <div className="space-y-2.5">
          <div
            className="flex items-center gap-2 overflow-x-auto pb-1"
            role="toolbar"
            aria-label="Catalog quick shortcuts"
          >
            <button
              type="button"
              onClick={() => {
                setShortcutView('all');
                setSelectedType('ALL');
              }}
              className={`min-h-[40px] shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold border transition-colors ${
                shortcutView === 'all' && selectedType === 'ALL'
                  ? 'bg-emerald-800 border-emerald-800 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-400 hover:bg-emerald-50/50'
              }`}
            >
              <span>All ({publishedBooks.length})</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setShortcutView((v) => (v === 'saved' ? 'all' : 'saved'))
              }
              className={`min-h-[40px] shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold border transition-colors ${
                shortcutView === 'saved'
                  ? 'bg-emerald-800 border-emerald-800 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-400 hover:bg-emerald-50/50'
              }`}
            >
              <Bookmark
                className={`w-3.5 h-3.5 ${shortcutView === 'saved' ? 'fill-white' : 'text-emerald-700'}`}
                aria-hidden="true"
              />
              <span>Saved ({savedBookIds.size})</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setShortcutView((v) => (v === 'reading' ? 'all' : 'reading'))
              }
              className={`min-h-[40px] shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold border transition-colors ${
                shortcutView === 'reading'
                  ? 'bg-emerald-800 border-emerald-800 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-400 hover:bg-emerald-50/50'
              }`}
            >
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Continue Reading ({readingProgress.length})</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setShortcutView((v) => (v === 'featured' ? 'all' : 'featured'))
              }
              className={`min-h-[40px] shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold border transition-colors ${
                shortcutView === 'featured'
                  ? 'bg-emerald-800 border-emerald-800 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-400 hover:bg-emerald-50/50'
              }`}
            >
              <Star className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Featured</span>
            </button>

            {(
              [
                { label: 'Past Papers', value: 'Past Paper' },
                { label: 'Notes', value: 'Notes' },
                { label: 'Books', value: 'Book' },
                { label: 'Practice Sets', value: 'Practice Set' },
              ] as const
            ).map((item) => {
              const active = selectedType === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setSelectedType(active ? 'ALL' : item.value)}
                  className={`min-h-[40px] shrink-0 inline-flex items-center rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold border transition-colors ${
                    active
                      ? 'bg-emerald-800 border-emerald-800 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-400 hover:bg-emerald-50/50'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {availableSubjects.length > 0 && (
            <div
              className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
              aria-label="Quick subject shortcuts"
            >
              <span className="text-xs font-semibold text-slate-500 shrink-0 pr-1">
                Subjects:
              </span>
              {availableSubjects.slice(0, 6).map((subj) => {
                const active = selectedSubject === subj;
                return (
                  <button
                    key={subj}
                    type="button"
                    onClick={() => setSelectedSubject(active ? 'ALL' : subj)}
                    className={`min-h-[34px] shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-emerald-100 border-emerald-500 text-emerald-950 font-semibold'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-emerald-400 hover:bg-white'
                    }`}
                  >
                    {subj}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Search & Filter Toolbar */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 shadow-2xs">
          <div className="relative">
            <Search
              className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search books, MDCAT Biology, past papers, keywords..."
              aria-label="Search library resources"
              className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-slate-50/50 pl-11 pr-10 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search query"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label
                htmlFor="filter-category"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Category
              </label>
              <select
                id="filter-category"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-emerald-700 focus:outline-none"
              >
                <option value="ALL">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.name}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-subject"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Subject
              </label>
              <select
                id="filter-subject"
                value={selectedSubject}
                onChange={(e) => setSelectedSubject(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-emerald-700 focus:outline-none"
              >
                <option value="ALL">All Subjects</option>
                {availableSubjects.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-type"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Resource Type
              </label>
              <select
                id="filter-type"
                value={selectedType}
                onChange={(e) => setSelectedType(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-emerald-700 focus:outline-none"
              >
                <option value="ALL">All Types</option>
                {RESOURCE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-sort"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Sort Order
              </label>
              <select
                id="filter-sort"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-emerald-700 focus:outline-none"
              >
                <option value="recent">Recently Uploaded</option>
                <option value="alpha-asc">Alphabetical (A–Z)</option>
                <option value="alpha-desc">Alphabetical (Z–A)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5 font-mono-tabular">
              <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
              Showing {filteredBooks.length} of {publishedBooks.length} resources
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="font-semibold text-emerald-800 hover:text-emerald-950 hover:underline"
              >
                Clear All Filters
              </button>
            )}
          </div>
        </div>

        {/* Catalog Grid */}
        {dataLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="h-96 rounded-2xl border border-slate-200 bg-white animate-pulse"
              />
            ))}
          </div>
        ) : filteredBooks.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-3">
            <BookOpen className="w-10 h-10 text-emerald-700 mx-auto" aria-hidden="true" />
            <h3 className="font-display text-lg font-bold text-slate-900">
              {publishedBooks.length === 0
                ? 'Library catalog is awaiting its first upload'
                : 'No matching resources found'}
            </h3>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              {publishedBooks.length === 0
                ? 'Be the first to contribute study material below, or check back once the administrator publishes new resources.'
                : 'Try adjusting your search keywords or clearing your active category and subject filters.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="min-h-[44px] inline-flex items-center rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 transition-colors"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            <div
              className={
                catalogViewMode === 'compact'
                  ? 'grid grid-cols-1 gap-3'
                  : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6'
              }
            >
              {paginatedCatalogBooks.map((book) => (
                <BookCard
                  key={book.id}
                  book={book}
                  progress={progressMap.get(book.id)}
                  isBookmarked={savedBookIds.has(book.id)}
                  compact={catalogViewMode === 'compact'}
                  onRead={handleReadBook}
                  onDownload={handleDownloadBook}
                  onShare={handleShareBook}
                  onToggleBookmark={handleToggleBookmark}
                  onCopyLink={handleCopyBookLink}
                  onMarkCompleted={handleMarkBookCompleted}
                />
              ))}
            </div>

            {filteredBooks.length > visibleCatalogCount && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setVisibleCatalogCount((c) => c + CATALOG_PAGE_SIZE)}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-emerald-300 bg-white px-6 py-2.5 text-sm font-semibold text-emerald-950 hover:bg-emerald-50 transition-colors font-mono-tabular shadow-2xs"
                >
                  Load More Resources ({filteredBooks.length - visibleCatalogCount} remaining)
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Available Categories Section */}
      <section id="categories-section" className="space-y-4 scroll-mt-20">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
            Available Categories
          </h2>
          <p className="text-sm text-slate-600">
            Select a subject or study track to filter the library catalog.
          </p>
        </div>

        {categories.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            Categories will appear here once configured by the administrator.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {categories.map((cat) => {
              const count = categoryCounts[cat.name] || 0;
              const isSelected = selectedCategory === cat.name;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => selectCategoryAndScroll(cat.name)}
                  className={`text-left rounded-2xl border p-5 transition-all flex items-start justify-between gap-4 ${
                    isSelected
                      ? 'border-emerald-700 bg-emerald-50/70 shadow-xs'
                      : 'border-slate-200 bg-white hover:border-emerald-400 hover:shadow-xs'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <FolderOpen
                        className="w-4 h-4 text-emerald-700 shrink-0"
                        aria-hidden="true"
                      />
                      <h3 className="font-display text-base font-bold text-slate-900 truncate">
                        {cat.name}
                      </h3>
                    </div>
                    {cat.description && (
                      <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                        {cat.description}
                      </p>
                    )}
                  </div>
                  <span className="font-mono-tabular text-xs font-semibold text-emerald-800 shrink-0 pt-0.5">
                    {count} {count === 1 ? 'file' : 'files'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
        </>
      )}

      {/* Dedicated Community Leaderboard View */}
      {mode === 'leaderboard' && (
        <CommunityLeaderboardCard
          profiles={communityProfiles}
          contributors={contributors}
          shareStats={shareStats}
          currentUserId={firebaseUser.uid}
        />
      )}

      {/* Dedicated Contribute & Badges View */}
      {mode === 'contribute' && (
        <StudentContributeSection
          categories={categories}
          shareStats={shareStats}
          myShareStat={myShareStat}
          myReferrals={myReferrals}
          onOpenShareLibrary={handleOpenShareLibrary}
        />
      )}

      {/* Module 17: MDCAT Shorts Modal */}
      <MdcatShortsModal
        open={shortsModalOpen}
        onClose={() => setShortsModalOpen(false)}
      />

      {/* In-Website PDF / Link / Notes Reader Modal */}
      {activePdfBook && (
        <Suspense fallback={null}>
          <PdfReaderModal
            book={activePdfBook}
            initialProgress={progressMap.get(activePdfBook.id) ?? null}
            onSaveProgress={handleSaveProgress}
            timer={timer}
            onClose={() => setActivePdfBook(null)}
            onDownload={handleDownloadBook}
            onShare={handleShareBook}
          />
        </Suspense>
      )}

      {/* Built-In Share & Ambassador Badge Modal */}
      {sharingTarget && (
        <Suspense fallback={null}>
          <ShareModal
            target={sharingTarget}
            myShareStat={myShareStat}
            referralCount={myReferrals.length}
            whatsappShareIntro={appStudioConfig?.whatsappShareIntro}
            onClose={() => setSharingTarget(null)}
          />
        </Suspense>
      )}

      {/* Popping WhatsApp Channel Announcement */}
      <WhatsAppChannelPopup
        open={whatsappPopupOpen}
        onFollow={handleDismissWhatsappPopup}
        onClose={handleDismissWhatsappPopup}
      />

      {/* Module 5: Real-Time Pop-Up Announcement Modal */}
      {!whatsappPopupOpen && nextPopupAnnouncement && (
        <PopupAnnouncementModal
          announcement={nextPopupAnnouncement}
          onClose={() => handleDismissPopupAnnouncement(nextPopupAnnouncement)}
          onReadAll={() => {
            handleDismissPopupAnnouncement(nextPopupAnnouncement);
            onNavigate('announcements');
          }}
          onOpenBook={(bookId) => {
            handleDismissPopupAnnouncement(nextPopupAnnouncement);
            handleOpenLinkedBookById(bookId);
          }}
          onOpenExam={(examId) => {
            handleDismissPopupAnnouncement(nextPopupAnnouncement);
            openPortalExamById(examId);
          }}
        />
      )}

      {/* Module 13: Official Admin Follow Prompt */}
      {!whatsappPopupOpen &&
        !nextPopupAnnouncement &&
        !isAdmin &&
        officialAdminProfile &&
        officialAdminProfile.uid !== firebaseUser.uid && (
          <OfficialAdminFollowPopup
            open={!officialFollowDismissed}
            adminName={officialAdminProfile.displayName}
            following={isFollowing(officialAdminProfile.uid)}
            busy={officialFollowBusy}
            onFollow={() => void handleFollowOfficialAdmin()}
            onDismiss={handleDismissOfficialFollow}
          />
        )}
    </div>
  );
}
