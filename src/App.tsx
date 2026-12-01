import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Crown, ShieldCheck } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { NotificationProvider } from './contexts/NotificationContext';
import { PresenceProvider } from './contexts/PresenceContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FloatingAiTutor } from './components/FloatingAiTutor';
import { Footer } from './components/Footer';
import { CallProvider } from './components/LiveCallManager';
import { MobileBottomNav } from './components/MobileBottomNav';
import { Navbar } from './components/Navbar';
import { OfflineIndicator } from './components/OfflineIndicator';
import { StudentPortal, type StudentLearningSnapshot } from './components/StudentPortal';
import { ensureMyCommunityProfile } from './lib/communityService';
import { subscribeMyDoubts } from './lib/doubtService';
import { ensureOfficialAdminCommunityBadge } from './lib/ecosystemService';
import { computeMdcatPrediction, subscribeAllExamAttempts } from './lib/examService';
import {
  subscribeMyFlashcardProgress,
  subscribePublishedFlashcards,
} from './lib/flashcardService';
import {
  subscribeAnnouncements,
  subscribeBooks,
  subscribeCategories,
} from './lib/libraryService';
import {
  DEFAULT_APP_STUDIO_CONFIG,
  subscribeAppStudioConfig,
} from './lib/meritService';
import {
  DEFAULT_SPECIAL_OFFERS_CONFIG,
  subscribeSpecialOffersConfig,
} from './lib/earningService';
import { subscribeMyMistakes } from './lib/mistakeService';
import { subscribeMyPracticeSessions } from './lib/practiceService';
import { getPublicAppOrigin, ID_PATTERN } from './lib/validation';
import { buildStudentContextSummary, buildWeaknessSummary } from './lib/weaknessService';
import type {
  AnnouncementItem,
  AppStudioConfig,
  AppView,
  BookResource,
  CategoryItem,
  FlashcardItem,
  FlashcardProgress,
  LearningModuleTab,
  MdcatExamAttempt,
  MistakeNotebookEntry,
  PracticeSessionRecord,
  SpecialOffersConfig,
  StudentDoubt,
} from './types/library';

const AuthPortal = lazy(() =>
  import('./components/AuthPortal').then((m) => ({ default: m.AuthPortal }))
);
const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const AppointedAdminPortal = lazy(() =>
  import('./components/AppointedAdminPortal').then((m) => ({
    default: m.AppointedAdminPortal,
  }))
);
const CertificateVerifyPage = lazy(() =>
  import('./components/CertificateVerifyPage').then((m) => ({
    default: m.CertificateVerifyPage,
  }))
);
const ContactAdminModal = lazy(() =>
  import('./components/ContactAdminModal').then((m) => ({ default: m.ContactAdminModal }))
);
const CommunityHub = lazy(() =>
  import('./components/CommunityHub').then((m) => ({ default: m.CommunityHub }))
);
const AiTutorView = lazy(() =>
  import('./components/AiTutorView').then((m) => ({ default: m.AiTutorView }))
);
const StudyBrowserView = lazy(() =>
  import('./components/StudyBrowserView').then((m) => ({ default: m.StudyBrowserView }))
);
const StudentProfileHub = lazy(() =>
  import('./components/StudentProfileHub').then((m) => ({ default: m.StudentProfileHub }))
);
const MdcatExamPortal = lazy(() =>
  import('./components/MdcatExamPortal').then((m) => ({ default: m.MdcatExamPortal }))
);
const PracticePortalView = lazy(() =>
  import('./components/PracticePortalView').then((m) => ({ default: m.PracticePortalView }))
);
const LearningCentreView = lazy(() =>
  import('./components/LearningCentreView').then((m) => ({ default: m.LearningCentreView }))
);
const SpokenEnglishView = lazy(() =>
  import('./components/SpokenEnglishView').then((m) => ({ default: m.SpokenEnglishView }))
);
const VoiceLecturesHub = lazy(() =>
  import('./components/VoiceLecturesHub').then((m) => ({ default: m.VoiceLecturesHub }))
);
const SmartMeritSearchView = lazy(() =>
  import('./components/SmartMeritSearchView').then((m) => ({
    default: m.SmartMeritSearchView,
  }))
);

const VALID_LEARNING_TABS: LearningModuleTab[] = [
  'flashcards',
  'mistakes',
  'simulator',
  'doubts',
  'weakness',
];

function ViewFallback() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
      <div className="h-44 rounded-3xl bg-emerald-950/10 animate-pulse" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-56 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        ))}
      </div>
    </div>
  );
}

function getInitialViewFromLocation(): AppView {
  const params = new URLSearchParams(window.location.search);
  const verifyParam = params.get('verifyCert');
  if (verifyParam && ID_PATTERN.test(verifyParam)) return 'verify-cert';
  const examParam = params.get('exam');
  if (examParam && ID_PATTERN.test(examParam)) return 'practice';
  const meritParam = params.get('meritList');
  if (meritParam && ID_PATTERN.test(meritParam)) return 'merit-search';

  const hash = window.location.hash.replace('#', '').toLowerCase();
  if (hash === 'library') return 'library';
  if (hash === 'videos') return 'videos';
  if (hash === 'announcements') return 'announcements';
  if (hash === 'study-hub') return 'study-hub';
  if (hash === 'contribute') return 'contribute';
  if (hash === 'leaderboard') return 'leaderboard';
  if (hash === 'merit-search') return 'merit-search';
  if (hash === 'practice') return 'practice';
  if (hash === 'learning') return 'learning';
  if (hash === 'admin') return 'admin';
  if (hash === 'auth') return 'auth';
  if (hash === 'exams') return 'exams';
  if (hash === 'community') return 'community';
  if (hash === 'ai-tutor') return 'ai-tutor';
  if (hash === 'browser') return 'browser';
  if (hash === 'profile') return 'profile';
  if (hash === 'spoken-english') return 'spoken-english';
  if (hash === 'voice-lectures') return 'voice-lectures';
  if (hash === 'verify-cert') return 'verify-cert';
  return 'student';
}

function LibraryShell() {
  const { firebaseUser, profile, loading: authLoading, isAdmin, isOwner } = useAuth();

  const [activeView, setActiveView] = useState<AppView>(getInitialViewFromLocation);
  const [learningModule, setLearningModule] = useState<LearningModuleTab>('flashcards');
  const [learningFocus, setLearningFocus] = useState<{ subject?: string; chapter?: string }>({});
  const [practiceContext, setPracticeContext] = useState<{
    tab: 'drills' | 'exams';
    subject?: string;
    chapter?: string;
  }>({ tab: 'drills' });
  const [examRunnerActive, setExamRunnerActive] = useState(false);
  const [communityChatFullscreen, setCommunityChatFullscreen] = useState(false);
  const [communityTabRequest, setCommunityTabRequest] = useState<{
    tab: 'feed' | 'chat' | 'members';
    nonce: number;
  } | null>(null);

  const [contactOpen, setContactOpen] = useState(false);
  const [verifyCertId, setVerifyCertId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const certParam = params.get('verifyCert');
    return certParam && ID_PATTERN.test(certParam) ? certParam : null;
  });
  const [initialSharedBookId, setInitialSharedBookId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const refParam = params.get('ref');
    if (refParam && ID_PATTERN.test(refParam)) {
      localStorage.setItem('mdcat_blaze_ref', refParam);
    }
    const bookParam = params.get('book');
    return bookParam && ID_PATTERN.test(bookParam) ? bookParam : null;
  });
  const [initialSharedExamId, setInitialSharedExamId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const examParam = params.get('exam');
    return examParam && ID_PATTERN.test(examParam) ? examParam : null;
  });
  const [initialSharedMeritListId, setInitialSharedMeritListId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const meritParam = params.get('meritList');
    return meritParam && ID_PATTERN.test(meritParam) ? meritParam : null;
  });

  const [appStudioConfig, setAppStudioConfig] = useState<
    Omit<AppStudioConfig, 'updatedByUid' | 'updatedByName' | 'updatedAt'>
  >(DEFAULT_APP_STUDIO_CONFIG);
  const [specialOffersConfig, setSpecialOffersConfig] = useState<
    Omit<SpecialOffersConfig, 'updatedByUid' | 'updatedByName' | 'updatedAt'>
  >(DEFAULT_SPECIAL_OFFERS_CONFIG);

  const [books, setBooks] = useState<BookResource[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  // Student learning snapshot & AI Tutor context datasets
  const [flashcards, setFlashcards] = useState<FlashcardItem[]>([]);
  const [flashcardProgress, setFlashcardProgress] = useState<Record<string, FlashcardProgress>>({});
  const [mistakes, setMistakes] = useState<MistakeNotebookEntry[]>([]);
  const [doubts, setDoubts] = useState<StudentDoubt[]>([]);
  const [practiceSessions, setPracticeSessions] = useState<PracticeSessionRecord[]>([]);
  const [allExamAttempts, setAllExamAttempts] = useState<MdcatExamAttempt[]>([]);

  // Clean ?ref= / ?book= / ?exam= / ?meritList= query string after capturing so reloads stay tidy (preserve ?verifyCert=)
  useEffect(() => {
    if (window.location.search) {
      const params = new URLSearchParams(window.location.search);
      if (
        (params.has('ref') || params.has('book') || params.has('exam') || params.has('meritList')) &&
        !params.has('verifyCert')
      ) {
        window.history.replaceState(null, '', window.location.pathname + window.location.hash);
      }
    }
  }, []);

  // Sync browser Back / Forward history and manual hash changes
  useEffect(() => {
    const syncViewFromLocation = () => {
      const nextView = getInitialViewFromLocation();
      setActiveView(nextView);
      if (nextView !== 'practice' && nextView !== 'learning' && nextView !== 'exams') {
        setExamRunnerActive(false);
      }
      if (nextView !== 'community') {
        setCommunityChatFullscreen(false);
      }
    };
    window.addEventListener('popstate', syncViewFromLocation);
    window.addEventListener('hashchange', syncViewFromLocation);
    return () => {
      window.removeEventListener('popstate', syncViewFromLocation);
      window.removeEventListener('hashchange', syncViewFromLocation);
    };
  }, []);

  // Ensure verified admin also has their Official Admin badge in community_profiles
  useEffect(() => {
    if (authLoading || !firebaseUser) return;
    const displayName =
      profile?.fullName || firebaseUser.displayName || 'Muhammad Haseeb';
    void ensureMyCommunityProfile({
      uid: firebaseUser.uid,
      displayName,
      badge: isAdmin ? 'Official Admin' : '',
    }).then(() => {
      if (isAdmin) {
        return ensureOfficialAdminCommunityBadge({
          uid: firebaseUser.uid,
          displayName,
        });
      }
      return undefined;
    });
  }, [authLoading, firebaseUser, profile?.fullName, isAdmin]);

  // Subscribe to Firestore collections only once auth is settled & user is signed in
  useEffect(() => {
    if (authLoading || !firebaseUser) {
      setBooks([]);
      setCategories([]);
      setAnnouncements([]);
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    let booksReady = false;
    let catsReady = false;
    let annsReady = false;

    const markLoaded = () => {
      if (booksReady && catsReady && annsReady) {
        setDataLoading(false);
      }
    };

    const unsubBooks = subscribeBooks(isAdmin, (items) => {
      setBooks(items);
      booksReady = true;
      markLoaded();
    });

    const unsubCats = subscribeCategories((items) => {
      setCategories(items);
      catsReady = true;
      markLoaded();
    });

    const unsubAnns = subscribeAnnouncements(isAdmin, (items) => {
      setAnnouncements(items);
      annsReady = true;
      markLoaded();
    });

    const unsubStudioConfig = subscribeAppStudioConfig(setAppStudioConfig);
    const unsubSpecialOffers = subscribeSpecialOffersConfig(setSpecialOffersConfig);

    return () => {
      unsubBooks();
      unsubCats();
      unsubAnns();
      unsubStudioConfig();
      unsubSpecialOffers();
    };
  }, [authLoading, firebaseUser, isAdmin]);

  // Keep canonical URL, OpenGraph URL, and optional Google Search/AdSense tags synced for Google indexing
  useEffect(() => {
    const publicBase = `${getPublicAppOrigin()}${window.location.pathname}`;
    const canonicalEl = document.querySelector('link[rel="canonical"]');
    if (canonicalEl) canonicalEl.setAttribute('href', publicBase);
    const ogUrlEl = document.querySelector('meta[property="og:url"]');
    if (ogUrlEl) ogUrlEl.setAttribute('content', publicBase);

    const setOrRemoveMeta = (name: string, value: string) => {
      const existing = document.querySelector(`meta[name="${name}"]`);
      const trimmed = value.trim();
      if (!trimmed) {
        if (existing) existing.remove();
        return;
      }
      if (existing) {
        existing.setAttribute('content', trimmed);
      } else {
        const meta = document.createElement('meta');
        meta.setAttribute('name', name);
        meta.setAttribute('content', trimmed);
        document.head.appendChild(meta);
      }
    };

    setOrRemoveMeta('google-site-verification', specialOffersConfig.googleSiteVerification);
    if (/^ca-pub-\d{8,24}$/i.test(specialOffersConfig.googleAdsenseClientId.trim())) {
      setOrRemoveMeta('google-adsense-account', specialOffersConfig.googleAdsenseClientId.trim());
    } else {
      setOrRemoveMeta('google-adsense-account', '');
    }
  }, [
    activeView,
    specialOffersConfig.googleSiteVerification,
    specialOffersConfig.googleAdsenseClientId,
  ]);

  // Subscribe to student's intelligence metrics for Home Progress Snapshot & Floating AI Tutor
  useEffect(() => {
    if (authLoading || !firebaseUser) {
      setFlashcards([]);
      setFlashcardProgress({});
      setMistakes([]);
      setDoubts([]);
      setPracticeSessions([]);
      setAllExamAttempts([]);
      return;
    }
    const uid = firebaseUser.uid;
    const unsubCards = subscribePublishedFlashcards(setFlashcards);
    const unsubProgress = subscribeMyFlashcardProgress(uid, setFlashcardProgress);
    const unsubMistakes = subscribeMyMistakes(uid, setMistakes);
    const unsubDoubts = subscribeMyDoubts(uid, setDoubts);
    const unsubSessions = subscribeMyPracticeSessions(uid, setPracticeSessions);
    const unsubAttempts = subscribeAllExamAttempts(setAllExamAttempts);
    return () => {
      unsubCards();
      unsubProgress();
      unsubMistakes();
      unsubDoubts();
      unsubSessions();
      unsubAttempts();
    };
  }, [authLoading, firebaseUser]);

  const myExamAttempts = useMemo(
    () =>
      firebaseUser
        ? allExamAttempts.filter((a) => a.studentUid === firebaseUser.uid)
        : [],
    [allExamAttempts, firebaseUser]
  );

  const weaknessReport = useMemo(
    () =>
      buildWeaknessSummary({
        examAttempts: myExamAttempts,
        practiceSessions,
        mistakes,
        flashcardProgress,
      }),
    [myExamAttempts, practiceSessions, mistakes, flashcardProgress]
  );

  const studentContextSummary = useMemo(
    () => buildStudentContextSummary(weaknessReport),
    [weaknessReport]
  );

  const learningStats: StudentLearningSnapshot = useMemo(() => {
    const nowMs = Date.now();
    const dueFlashcards = flashcards.filter((card) => {
      const prog = flashcardProgress[card.id];
      if (!prog) return true;
      if (prog.status === 'pending') return true;
      return prog.nextReviewAtMs > 0 && prog.nextReviewAtMs <= nowMs;
    }).length;
    const unrevisedMistakes = mistakes.filter((m) => !m.revised).length;
    const openDoubts = doubts.filter((d) => d.status !== 'resolved').length;
    const prediction = computeMdcatPrediction(myExamAttempts);
    const weakSubject = weaknessReport.subjectStats.find((s) => s.tier === 'Weak')?.subject;
    return {
      dueFlashcards,
      unrevisedMistakes,
      openDoubts,
      predictedScore: myExamAttempts.length > 0 ? prediction.predictedScore180 : null,
      testsTaken: myExamAttempts.length,
      weakSubject,
    };
  }, [flashcards, flashcardProgress, mistakes, doubts, myExamAttempts, weaknessReport.subjectStats]);

  const handleNavigate = useCallback((view: AppView, sectionId?: string) => {
    setActiveView(view);

    if (view === 'learning' && sectionId && VALID_LEARNING_TABS.includes(sectionId as LearningModuleTab)) {
      setLearningModule(sectionId as LearningModuleTab);
    }
    if (view === 'community' && (sectionId === 'chat' || sectionId === 'feed' || sectionId === 'members')) {
      setCommunityTabRequest({ tab: sectionId, nonce: Date.now() });
    }
    if (view === 'practice') {
      if (sectionId === 'exams') {
        setPracticeContext({ tab: 'exams' });
      } else if (sectionId === 'drills') {
        setPracticeContext({ tab: 'drills' });
      }
    }
    if (view !== 'practice' && view !== 'learning' && view !== 'exams') {
      setExamRunnerActive(false);
    }
    if (view !== 'community') {
      setCommunityChatFullscreen(false);
    }

    const targetHash = view === 'student' ? '' : `#${view}`;
    if (window.location.hash !== targetHash) {
      window.history.pushState({ view }, '', targetHash || window.location.pathname);
    }

    if (sectionId && (view === 'student' || view === 'library')) {
      window.setTimeout(() => {
        const el = document.getElementById(sectionId);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleOpenContact = useCallback(() => setContactOpen(true), []);
  const handleCloseContact = useCallback(() => setContactOpen(false), []);
  const handleConsumeSharedBook = useCallback(() => setInitialSharedBookId(null), []);
  const handleConsumeSharedExam = useCallback(() => setInitialSharedExamId(null), []);

  // Redirect away from auth portal once authenticated
  useEffect(() => {
    if (!authLoading && firebaseUser && activeView === 'auth') {
      handleNavigate('student');
    }
  }, [authLoading, firebaseUser, activeView, handleNavigate]);

  return (
    <PresenceProvider activeView={activeView}>
      <NotificationProvider
        activeView={activeView}
        announcements={announcements}
        dataLoading={dataLoading}
        onNavigate={handleNavigate}
      >
        <CallProvider>
        <div className="app-shell-canvas min-h-screen flex flex-col bg-[#F6FAF8] text-slate-900 pb-16 lg:pb-0">
          <Navbar
            activeView={activeView}
            onNavigate={handleNavigate}
            onOpenContact={handleOpenContact}
          />

          <main className="flex-1">
            {authLoading ? (
              <ViewFallback />
            ) : activeView === 'verify-cert' ? (
              <Suspense fallback={<ViewFallback />}>
                <CertificateVerifyPage
                  initialCertId={verifyCertId}
                  onBackToLibrary={() => {
                    setVerifyCertId(null);
                    handleNavigate('student');
                  }}
                />
              </Suspense>
            ) : activeView === 'auth' ? (
              <Suspense fallback={<ViewFallback />}>
                <AuthPortal onSuccess={() => handleNavigate('student')} />
              </Suspense>
            ) : activeView === 'community' ? (
              <Suspense fallback={<ViewFallback />}>
                <CommunityHub
                  onNavigate={handleNavigate}
                  onChatFullScreenChange={setCommunityChatFullscreen}
                  tabRequest={communityTabRequest}
                  onConsumeTabRequest={() => setCommunityTabRequest(null)}
                />
              </Suspense>
            ) : activeView === 'ai-tutor' ? (
              <Suspense fallback={<ViewFallback />}>
                <AiTutorView onNavigate={handleNavigate} />
              </Suspense>
            ) : activeView === 'spoken-english' ? (
              <Suspense fallback={<ViewFallback />}>
                <SpokenEnglishView onBack={() => handleNavigate('student')} />
              </Suspense>
            ) : activeView === 'voice-lectures' ? (
              <Suspense fallback={<ViewFallback />}>
                <VoiceLecturesHub onBack={() => handleNavigate('student')} />
              </Suspense>
            ) : activeView === 'merit-search' ? (
              <Suspense fallback={<ViewFallback />}>
                <SmartMeritSearchView
                  initialListId={initialSharedMeritListId}
                  onConsumeInitialList={() => setInitialSharedMeritListId(null)}
                  onBackHome={() => handleNavigate('student')}
                  smartMeritTagline={appStudioConfig.smartMeritTagline}
                />
              </Suspense>
            ) : activeView === 'browser' ? (
              <Suspense fallback={<ViewFallback />}>
                <StudyBrowserView onBackHome={() => handleNavigate('student')} />
              </Suspense>
            ) : activeView === 'practice' ? (
              <Suspense fallback={<ViewFallback />}>
                <PracticePortalView
                  initialTab={practiceContext.tab}
                  initialSubject={practiceContext.subject}
                  initialChapter={practiceContext.chapter}
                  initialExamId={initialSharedExamId}
                  onConsumeInitialExam={handleConsumeSharedExam}
                  onNavigate={handleNavigate}
                  onOpenLearningModule={(tab) => {
                    setLearningModule(tab);
                    setLearningFocus({});
                    handleNavigate('learning', tab);
                  }}
                  onRunnerActiveChange={setExamRunnerActive}
                />
              </Suspense>
            ) : activeView === 'learning' ? (
              <Suspense fallback={<ViewFallback />}>
                <LearningCentreView
                  initialModule={learningModule}
                  initialSubject={learningFocus.subject}
                  initialChapter={learningFocus.chapter}
                  onNavigate={handleNavigate}
                  onLaunchWeakPractice={(subject, chapter) => {
                    setPracticeContext({ tab: 'drills', subject, chapter });
                    handleNavigate('practice');
                  }}
                  onRunnerActiveChange={setExamRunnerActive}
                />
              </Suspense>
            ) : activeView === 'exams' ? (
              <Suspense fallback={<ViewFallback />}>
                <MdcatExamPortal
                  initialExamId={initialSharedExamId}
                  onConsumeInitialExam={handleConsumeSharedExam}
                  onNavigate={handleNavigate}
                  onRunnerActiveChange={setExamRunnerActive}
                />
              </Suspense>
            ) : activeView === 'profile' ? (
              <Suspense fallback={<ViewFallback />}>
                <StudentProfileHub
                  onNavigate={handleNavigate}
                  onOpenContact={handleOpenContact}
                />
              </Suspense>
            ) : activeView === 'admin' ? (
              <Suspense fallback={<ViewFallback />}>
                {isOwner ? (
                  <AdminDashboard
                    books={books}
                    categories={categories}
                    announcements={announcements}
                    onNavigate={handleNavigate}
                  />
                ) : (
                  <AppointedAdminPortal
                    books={books}
                    categories={categories}
                    announcements={announcements}
                    onNavigate={handleNavigate}
                  />
                )}
              </Suspense>
            ) : activeView === 'library' ||
              activeView === 'videos' ||
              activeView === 'announcements' ||
              activeView === 'study-hub' ||
              activeView === 'contribute' ||
              activeView === 'leaderboard' ? (
              <StudentPortal
                mode={activeView}
                books={books}
                categories={categories}
                announcements={announcements}
                dataLoading={dataLoading}
                learningStats={learningStats}
                appStudioConfig={appStudioConfig}
                specialOffersConfig={specialOffersConfig}
                initialSharedBookId={initialSharedBookId}
                onConsumeSharedBook={handleConsumeSharedBook}
                onNavigate={handleNavigate}
                onOpenContact={handleOpenContact}
              />
            ) : (
              <StudentPortal
                mode="home"
                books={books}
                categories={categories}
                announcements={announcements}
                dataLoading={dataLoading}
                learningStats={learningStats}
                appStudioConfig={appStudioConfig}
                specialOffersConfig={specialOffersConfig}
                initialSharedBookId={initialSharedBookId}
                onConsumeSharedBook={handleConsumeSharedBook}
                onNavigate={handleNavigate}
                onOpenContact={handleOpenContact}
              />
            )}
          </main>

          <Footer
            onNavigate={handleNavigate}
            onOpenContact={handleOpenContact}
          />

          {/* Desktop Bottom-Right Portal Dock: Visible ONLY to Super Owner or Active Appointed Admin */}
          {(isOwner || isAdmin) && activeView !== 'admin' && (
            <div className="fixed bottom-4 right-5 hidden lg:flex z-40">
              <button
                type="button"
                onClick={() => handleNavigate('admin')}
                className={`min-h-[44px] inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold shadow-lg border transition-transform hover:-translate-y-0.5 ${
                  isOwner
                    ? 'bg-emerald-950 text-amber-300 border-amber-400/50 hover:bg-emerald-900'
                    : 'bg-emerald-900 text-white border-emerald-700 hover:bg-emerald-950'
                }`}
              >
                {isOwner ? (
                  <Crown className="w-4 h-4 text-amber-300" />
                ) : (
                  <ShieldCheck className="w-4 h-4 text-emerald-300" />
                )}
                {isOwner ? 'Owner Portal' : 'Admin Portal'}
              </button>
            </div>
          )}

          {/* Independent Floating AI Tutor (hidden on ai-tutor view, active exam runners & full-screen chats) */}
          <FloatingAiTutor
            activeView={activeView}
            hidden={examRunnerActive || communityChatFullscreen}
            hasDesktopOwnerDock={Boolean((isOwner || isAdmin) && activeView !== 'admin')}
            studentContextSummary={studentContextSummary}
            onOpenFullTutor={() => handleNavigate('ai-tutor')}
          />

          {/* Strictly 5 Primary Mobile Bottom Tabs */}
          <MobileBottomNav
            activeView={activeView}
            onSelectHome={() => handleNavigate('student')}
            onSelectLibrary={() => handleNavigate('library')}
            onSelectPractice={() => handleNavigate('practice')}
            onSelectChat={() => handleNavigate('community', 'chat')}
            onSelectProfile={() => handleNavigate('profile')}
          />

          {contactOpen && (
            <Suspense fallback={null}>
              <ContactAdminModal
                open={contactOpen}
                onClose={handleCloseContact}
              />
            </Suspense>
          )}

          <OfflineIndicator />
        </div>
        </CallProvider>
      </NotificationProvider>
    </PresenceProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <LibraryShell />
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
