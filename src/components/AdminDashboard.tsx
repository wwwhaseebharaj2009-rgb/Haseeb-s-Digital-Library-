import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  Crown,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileText,
  Flag,
  FolderOpen,
  FolderPlus,
  GraduationCap,
  HardDrive,
  Inbox,
  KeyRound,
  Layers,
  LifeBuoy,
  Link2,
  Megaphone,
  MessageSquarePlus,
  Phone,
  Plus,
  Radio,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  UserCheck,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationContext';
import { usePresence } from '../contexts/PresenceContext';
import { useToast } from '../contexts/ToastContext';
import {
  deleteCertificateRecord,
  downloadCertificatePdf,
  subscribeAllCertificatesForAdmin,
  updateCertificateStatus,
} from '../lib/certificateService';
import {
  subscribeAllShortsForAdmin,
  subscribeAllSupportTicketsForAdmin,
  subscribeSafetyAlertsForAdmin,
} from '../lib/ecosystemService';
import {
  computeExamRankings,
  subscribeAllExamAttempts,
  subscribeExams,
} from '../lib/examService';
import {
  approveContribution,
  createCategory,
  deleteCategory,
  deleteContribution,
  rejectContribution,
  seedDefaultCategories,
  subscribeActivityForAdmin,
  subscribeAllContributionsForAdmin,
  subscribeContributors,
  subscribeUsersForAdmin,
  updateCategory,
} from '../lib/libraryService';
import { subscribeLiveVoiceLectures } from '../lib/callAndLectureService';
import {
  adminDeleteReportedContent,
  deleteCommunityPost,
  deleteCommunityReport,
  subscribeCommunityPosts,
  subscribeCommunityProfiles,
  subscribeReportsForAdmin,
  togglePinCommunityPost,
  updateReportStatus,
} from '../lib/communityService';
import {
  DEFAULT_APP_STUDIO_CONFIG,
  subscribeAppStudioConfig,
} from '../lib/meritService';
import {
  deleteExamLeaderboardOverride,
  deleteOwnerAppReview,
  logAdminAuditAction,
  removeAppointedAdmin,
  saveExamLeaderboardOverride,
  submitOwnerAppReview,
  subscribeAdminAuditLogs,
  subscribeAllAdminsForOwner,
  subscribeLeaderboardOverrides,
  subscribeOwnerAppReviews,
  updateOwnerAppReview,
  upsertAppointedAdmin,
} from '../lib/rbacService';
import {
  ADMIN_PERMISSION_DEFINITIONS,
  CONTACT_ADMIN_EMAIL,
  createEmptyPermissionsMap,
  createFullPermissionsMap,
  FIELD_LIMITS,
  formatFileSize,
  formatTimestamp,
  formatTimestampWithTime,
  getExternalDownloadUrl,
  RESOURCE_TYPES,
  validateCoverImageUrl,
  validateExternalPdfUrl,
} from '../lib/validation';
import type {
  ActivityLog,
  AdminAuditLog,
  AdminPermissionsMap,
  AdminRecord,
  AnnouncementItem,
  AppStudioConfig,
  AppView,
  BookResource,
  CategoryItem,
  CommunityPost,
  CommunityProfile,
  CommunityReport,
  ContributionItem,
  ContributionStatus,
  ContributorBadge,
  ExamCertificate,
  ExamLeaderboardOverride,
  LiveVoiceLecture,
  MdcatExam,
  MdcatExamAttempt,
  MdcatShortItem,
  OwnerAppReview,
  ReportStatus,
  ResourceType,
  SafetyAlertItem,
  SupportTicket,
  UserProfile,
} from '../types/library';
import { AdminBookManager } from './AdminBookManager';
import { AdminCallingPrivacyPanel } from './AdminCallingPrivacyPanel';
import { AdminEcosystemPanel, type EcosystemSubTab } from './AdminEcosystemPanel';
import { AdminExamStudio } from './AdminExamStudio';
import { AdminLearningManager, type AdminLearningSubTab } from './AdminLearningManager';
import { AdminMeritListStudio } from './AdminMeritListStudio';
import { AdminWorkspacePanel } from './AdminWorkspacePanel';
import { AnnouncementStudioPanel } from './AnnouncementStudioPanel';
import { AppStudioUpdaterPanel } from './AppStudioUpdaterPanel';
import { BrandLogo } from './BrandMark';
import { CertificateModal } from './CertificateModal';
import { CoverImagePicker } from './CoverImagePicker';
import { useLiveCalls } from './LiveCallManager';
import { OwnerCommandAssistant } from './OwnerCommandAssistant';
import { OwnerEarningsPanel } from './OwnerEarningsPanel';
import { PortalNotificationCenter } from './PortalNotificationCenter';

const PdfReaderModal = lazy(() =>
  import('./PdfReaderModal').then((m) => ({ default: m.PdfReaderModal }))
);

interface AdminDashboardProps {
  books: BookResource[];
  categories: CategoryItem[];
  announcements: AnnouncementItem[];
  onNavigate: (view: AppView) => void;
}

type AdminTab =
  | 'overview'
  | 'earnings'
  | 'ai-assistant'
  | 'admins'
  | 'certificates'
  | 'exams'
  | 'learning-admin'
  | 'merit-lists'
  | 'contributions'
  | 'books'
  | 'workspace'
  | 'categories'
  | 'announcements'
  | 'ecosystem'
  | 'calling-privacy'
  | 'analytics'
  | 'moderation'
  | 'audit';

type ContribFilter = 'pending' | 'approved' | 'rejected' | 'all';

function mapContributionToPreviewBook(item: ContributionItem): BookResource {
  return {
    id: item.id,
    title: item.title,
    subject: item.subject,
    category: item.category,
    resourceType: item.resourceType,
    description: item.description,
    keywords: item.keywords,
    uploadSource: item.uploadSource,
    textContent: item.textContent,
    pdfUrl: item.pdfUrl,
    storagePath: item.storagePath,
    fileSizeBytes: item.fileSizeBytes,
    featured: false,
    published: false,
    contributedByUid: item.submittedBy,
    contributedByName: item.submittedByName,
    uploadedAt: item.createdAt,
    updatedAt: item.updatedAt,
    uploadedBy: item.submittedBy,
  };
}

export function AdminDashboard({
  books,
  categories,
  announcements,
  onNavigate,
}: AdminDashboardProps) {
  const { firebaseUser, isAdmin, isOwner, profile } = useAuth();
  const { pendingAdminSection, consumePendingAdminSection } = useNotifications();
  const { getPresenceInfo } = usePresence();
  const { ecosystemSettings, callPermissions, canCallUser, startCall, activeCall } = useLiveCalls();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [ecosystemSubTab, setEcosystemSubTab] = useState<EcosystemSubTab | null>(null);
  const [learningAdminSubTab, setLearningAdminSubTab] = useState<AdminLearningSubTab | undefined>(
    undefined
  );
  const [prefilledDriveBook, setPrefilledDriveBook] = useState<{ title: string; url: string } | null>(
    null
  );
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [userPresenceFilter, setUserPresenceFilter] = useState<'all' | 'online' | 'offline'>('all');
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [contributions, setContributions] = useState<ContributionItem[]>([]);
  const [contributors, setContributors] = useState<ContributorBadge[]>([]);
  const [communityReports, setCommunityReports] = useState<CommunityReport[]>([]);
  const [communityPosts, setCommunityPosts] = useState<CommunityPost[]>([]);
  const [reportFilter, setReportFilter] = useState<'open' | 'all'>('open');
  const [moderatingReportId, setModeratingReportId] = useState<string | null>(null);
  const [moderatingPostId, setModeratingPostId] = useState<string | null>(null);
  const [deletingContribId, setDeletingContribId] = useState<string | null>(null);

  // Owner RBAC, Leaderboards, Certificates, Audit Logs & Review Box state
  const [appointedAdmins, setAppointedAdmins] = useState<AdminRecord[]>([]);
  const [selectedCandidateUid, setSelectedCandidateUid] = useState('');
  const [adminRoleLabel, setAdminRoleLabel] = useState('Community & Study Moderator');
  const [adminStatusDraft, setAdminStatusDraft] = useState<'active' | 'suspended'>('active');
  const [adminPermsDraft, setAdminPermsDraft] = useState<AdminPermissionsMap>(() =>
    createEmptyPermissionsMap()
  );
  const [savingAdmin, setSavingAdmin] = useState(false);

  const [certificates, setCertificates] = useState<ExamCertificate[]>([]);
  const [certSearch, setCertSearch] = useState('');
  const [previewCertModal, setPreviewCertModal] = useState<ExamCertificate | null>(null);
  const [examsList, setExamsList] = useState<MdcatExam[]>([]);
  const [examAttempts, setExamAttempts] = useState<MdcatExamAttempt[]>([]);
  const [leaderboardOverrides, setLeaderboardOverrides] = useState<ExamLeaderboardOverride[]>([]);
  const [lbExamId, setLbExamId] = useState('__global__');
  const [lbStudentUid, setLbStudentUid] = useState('');
  const [lbHidden, setLbHidden] = useState(true);
  const [lbCustomName, setLbCustomName] = useState('');
  const [lbNote, setLbNote] = useState('');
  const [savingOverride, setSavingOverride] = useState(false);

  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [appReviews, setAppReviews] = useState<OwnerAppReview[]>([]);
  const [revBoxTitle, setRevBoxTitle] = useState('');
  const [revBoxCategory, setRevBoxCategory] = useState<OwnerAppReview['category']>('Feature Request');
  const [revBoxPriority, setRevBoxPriority] = useState<OwnerAppReview['priority']>('normal');
  const [revBoxDetails, setRevBoxDetails] = useState('');
  const [ownerNoteDrafts, setOwnerNoteDrafts] = useState<Record<string, string>>({});

  // Contributions review state
  const [contribFilter, setContribFilter] = useState<ContribFilter>('pending');
  const [previewBook, setPreviewBook] = useState<BookResource | null>(null);
  const [reviewingItem, setReviewingItem] = useState<ContributionItem | null>(null);
  const [revTitle, setRevTitle] = useState('');
  const [revSubject, setRevSubject] = useState('');
  const [revCategory, setRevCategory] = useState('');
  const [revType, setRevType] = useState<ResourceType>('Notes');
  const [revDescription, setRevDescription] = useState('');
  const [revKeywords, setRevKeywords] = useState('');
  const [revPdfUrl, setRevPdfUrl] = useState('');
  const [revTextContent, setRevTextContent] = useState('');
  const [revCoverImageUrl, setRevCoverImageUrl] = useState('');
  const [revFeatured, setRevFeatured] = useState(false);
  const [revAdminNote, setRevAdminNote] = useState('');
  const [decidingBusy, setDecidingBusy] = useState(false);

  // Category form state
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [savingCat, setSavingCat] = useState(false);
  const [editingCat, setEditingCat] = useState<CategoryItem | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatDesc, setEditCatDesc] = useState('');

  // Live ecosystem queues for Owner notification center
  const [shortsQueue, setShortsQueue] = useState<MdcatShortItem[]>([]);
  const [ticketsQueue, setTicketsQueue] = useState<SupportTicket[]>([]);
  const [safetyQueue, setSafetyQueue] = useState<SafetyAlertItem[]>([]);
  const [communityProfiles, setCommunityProfiles] = useState<CommunityProfile[]>([]);
  const [voiceLectures, setVoiceLectures] = useState<LiveVoiceLecture[]>([]);
  const [appStudioConfig, setAppStudioConfig] = useState<
    Omit<AppStudioConfig, 'updatedByUid' | 'updatedByName' | 'updatedAt'>
  >(DEFAULT_APP_STUDIO_CONFIG);

  useEffect(() => {
    if (!firebaseUser || !isOwner) return;
    const unsubUsers = subscribeUsersForAdmin(setUsers);
    const unsubActivity = subscribeActivityForAdmin(setActivityLogs);
    const unsubContribs = subscribeAllContributionsForAdmin(setContributions);
    const unsubContributors = subscribeContributors(setContributors);
    const unsubReports = subscribeReportsForAdmin(setCommunityReports);
    const unsubCommunityPosts = subscribeCommunityPosts(60, setCommunityPosts);
    const unsubCommunityProfiles = subscribeCommunityProfiles(setCommunityProfiles);
    const unsubAdmins = subscribeAllAdminsForOwner(setAppointedAdmins);
    const unsubCerts = subscribeAllCertificatesForAdmin(setCertificates);
    const unsubExams = subscribeExams(true, setExamsList);
    const unsubAttempts = subscribeAllExamAttempts(setExamAttempts);
    const unsubOverrides = subscribeLeaderboardOverrides(setLeaderboardOverrides);
    const unsubAudit = subscribeAdminAuditLogs(setAuditLogs);
    const unsubReviews = subscribeOwnerAppReviews(setAppReviews);
    const unsubShorts = subscribeAllShortsForAdmin(setShortsQueue);
    const unsubTickets = subscribeAllSupportTicketsForAdmin(setTicketsQueue);
    const unsubSafety = subscribeSafetyAlertsForAdmin(setSafetyQueue);
    const unsubVoiceLectures = subscribeLiveVoiceLectures(setVoiceLectures);
    const unsubStudioConfig = subscribeAppStudioConfig(setAppStudioConfig);
    return () => {
      unsubUsers();
      unsubActivity();
      unsubContribs();
      unsubContributors();
      unsubReports();
      unsubCommunityPosts();
      unsubCommunityProfiles();
      unsubAdmins();
      unsubCerts();
      unsubExams();
      unsubAttempts();
      unsubOverrides();
      unsubAudit();
      unsubReviews();
      unsubShorts();
      unsubTickets();
      unsubSafety();
      unsubVoiceLectures();
      unsubStudioConfig();
    };
  }, [firebaseUser, isOwner]);

  const jumpToPortalSection = React.useCallback((sectionId: string) => {
    if (sectionId.startsWith('ecosystem:')) {
      const sub = sectionId.split(':')[1] as EcosystemSubTab;
      setEcosystemSubTab(sub);
      setActiveTab('ecosystem');
      return;
    }
    if (sectionId.startsWith('learning-admin:')) {
      const sub = sectionId.split(':')[1] as AdminLearningSubTab;
      setLearningAdminSubTab(sub);
      setActiveTab('learning-admin');
      return;
    }
    const validTabs: AdminTab[] = [
      'overview',
      'ai-assistant',
      'admins',
      'certificates',
      'exams',
      'learning-admin',
      'merit-lists',
      'contributions',
      'books',
      'workspace',
      'categories',
      'announcements',
      'ecosystem',
      'calling-privacy',
      'analytics',
      'moderation',
      'audit',
    ];
    if (validTabs.includes(sectionId as AdminTab)) {
      if (sectionId === 'contributions') setContribFilter('pending');
      if (sectionId === 'moderation') setReportFilter('open');
      setActiveTab(sectionId as AdminTab);
    }
  }, []);

  useEffect(() => {
    if (!pendingAdminSection) return;
    jumpToPortalSection(pendingAdminSection);
    consumePendingAdminSection();
  }, [pendingAdminSection, jumpToPortalSection, consumePendingAdminSection]);

  const studentAccounts = useMemo(
    () => users.filter((u) => u.role === 'student'),
    [users]
  );

  const onlineStudentsCount = useMemo(
    () => studentAccounts.filter((u) => getPresenceInfo(u.uid).online).length,
    [studentAccounts, getPresenceInfo]
  );

  const filteredAccountList = useMemo(() => {
    const sorted = [...users].sort((a, b) => {
      const aOnline = getPresenceInfo(a.uid).online ? 1 : 0;
      const bOnline = getPresenceInfo(b.uid).online ? 1 : 0;
      if (aOnline !== bOnline) return bOnline - aOnline;
      return a.fullName.localeCompare(b.fullName);
    });
    if (userPresenceFilter === 'online') {
      return sorted.filter((u) => getPresenceInfo(u.uid).online);
    }
    if (userPresenceFilter === 'offline') {
      return sorted.filter((u) => !getPresenceInfo(u.uid).online);
    }
    return sorted;
  }, [users, userPresenceFilter, getPresenceInfo]);

  const pendingContributions = useMemo(
    () => contributions.filter((c) => c.status === 'pending'),
    [contributions]
  );

  const openReportsCount = useMemo(
    () => communityReports.filter((r) => r.status === 'open').length,
    [communityReports]
  );

  const pendingShortsCount = useMemo(
    () => shortsQueue.filter((s) => s.status === 'pending').length,
    [shortsQueue]
  );
  const openTicketsCount = useMemo(
    () => ticketsQueue.filter((t) => t.status === 'New' || t.status === 'Under Review').length,
    [ticketsQueue]
  );
  const openSafetyCount = useMemo(
    () => safetyQueue.filter((a) => a.status === 'open').length,
    [safetyQueue]
  );

  const filteredReports = useMemo(() => {
    if (reportFilter === 'open') {
      return communityReports.filter((r) => r.status === 'open');
    }
    return communityReports;
  }, [communityReports, reportFilter]);

  const contributionCounts = useMemo(() => {
    const counts: Record<ContributionStatus, number> = {
      pending: 0,
      approved: 0,
      rejected: 0,
    };
    contributions.forEach((c) => {
      counts[c.status] += 1;
    });
    return counts;
  }, [contributions]);

  const filteredContributions = useMemo(() => {
    if (contribFilter === 'all') return contributions;
    return contributions.filter((c) => c.status === contribFilter);
  }, [contributions, contribFilter]);

  const booksPerCategory = useMemo(() => {
    const map: Record<string, number> = {};
    categories.forEach((c) => {
      map[c.name] = 0;
    });
    books.forEach((b) => {
      map[b.category] = (map[b.category] || 0) + 1;
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [books, categories]);

  const topAccessedResources = useMemo(() => {
    const counts: Record<string, { title: string; views: number; downloads: number }> = {};
    activityLogs.forEach((log) => {
      if (log.action !== 'view' && log.action !== 'download') return;
      if (!counts[log.resourceId]) {
        counts[log.resourceId] = { title: log.resourceTitle, views: 0, downloads: 0 };
      }
      if (log.action === 'view') counts[log.resourceId].views += 1;
      if (log.action === 'download') counts[log.resourceId].downloads += 1;
    });
    return Object.entries(counts)
      .map(([id, data]) => ({ id, ...data, total: data.views + data.downloads }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);
  }, [activityLogs]);

  // Strict Role Guard: OWNER PORTAL restricted exclusively to Original Super Owner
  if (!firebaseUser || !isOwner || !isAdmin) {
    return (
      <section className="max-w-xl mx-auto px-4 py-16">
        <div className="rounded-2xl border border-red-200 bg-white p-8 text-center space-y-4 shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-red-50 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7 text-red-600" aria-hidden="true" />
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Super Owner Authority Required
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            The Owner Portal is strictly reserved for the original platform owner ({CONTACT_ADMIN_EMAIL}).
            Secondary administrators cannot access, alter, or demote Owner controls.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('student')}
            className="min-h-[44px] inline-flex items-center rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 transition-colors"
          >
            Return to Student Portal
          </button>
        </div>
      </section>
    );
  }

  const openReviewModal = (item: ContributionItem) => {
    setReviewingItem(item);
    setRevTitle(item.title);
    setRevSubject(item.subject);
    setRevCategory(item.category);
    setRevType(item.resourceType);
    setRevDescription(item.description || '');
    setRevKeywords(item.keywords || '');
    setRevPdfUrl(item.pdfUrl || '');
    setRevTextContent(item.textContent || '');
    setRevCoverImageUrl('');
    setRevFeatured(false);
    setRevAdminNote(item.adminNote || '');
  };

  const handleApproveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingItem || decidingBusy) return;
    if (!revTitle.trim() || !revSubject.trim() || !revCategory.trim()) {
      showToast('Incomplete details', 'error', 'Title, subject, and category are required.');
      return;
    }

    const coverErr = validateCoverImageUrl(revCoverImageUrl);
    if (coverErr) {
      showToast('Invalid cover', 'error', coverErr);
      return;
    }

    if (reviewingItem.uploadSource === 'link') {
      const linkErr = validateExternalPdfUrl(revPdfUrl);
      if (linkErr) {
        showToast('Invalid URL', 'error', linkErr);
        return;
      }
    } else if (reviewingItem.uploadSource === 'notes') {
      if (revTextContent.trim().length < 20) {
        showToast('Notes too short', 'error', 'Study notes must have at least 20 characters.');
        return;
      }
    }

    setDecidingBusy(true);
    const existingContrib = contributors.find((c) => c.uid === reviewingItem.submittedBy);
    try {
      const result = await approveContribution({
        contribution: reviewingItem,
        editedTitle: revTitle.trim(),
        editedSubject: revSubject.trim(),
        editedCategory: revCategory.trim(),
        editedType: revType,
        editedDescription: revDescription.trim(),
        editedKeywords: revKeywords.trim(),
        editedPdfUrl: revPdfUrl.trim(),
        editedTextContent: revTextContent.trim(),
        coverImageUrl: revCoverImageUrl.trim(),
        featured: revFeatured,
        adminNote: revAdminNote.trim(),
        adminUid: firebaseUser.uid,
        knownApprovedCount: existingContrib?.approvedCount ?? 0,
      });
      showToast(
        'Contribution published',
        'success',
        `${reviewingItem.submittedByName} earned "${result.newBadge}" (${result.newCount} approved).`
      );
      setReviewingItem(null);
    } catch (err) {
      showToast(
        'Approval failed',
        'error',
        err instanceof Error ? err.message : 'Unable to approve submission.'
      );
    } finally {
      setDecidingBusy(false);
    }
  };

  const handleRejectReview = async () => {
    if (!reviewingItem || decidingBusy) return;
    setDecidingBusy(true);
    try {
      await rejectContribution(
        reviewingItem,
        revAdminNote.trim() || 'Declined after administrator review.'
      );
      showToast('Submission declined', 'info', `"${reviewingItem.title}" was marked declined.`);
      setReviewingItem(null);
    } catch (err) {
      showToast(
        'Action failed',
        'error',
        err instanceof Error ? err.message : 'Unable to decline submission.'
      );
    } finally {
      setDecidingBusy(false);
    }
  };

  const handlePreviewDownload = (book: BookResource) => {
    if (book.uploadSource === 'notes' || (!book.pdfUrl && book.textContent)) {
      const content = `${book.title}\n${book.subject} · ${book.category}\n\n${book.textContent || ''}`;
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `${book.title.replace(/[^a-zA-Z0-9._-]/g, '_')}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
      return;
    }

    const url =
      book.uploadSource === 'link' || book.storagePath === 'external_link'
        ? getExternalDownloadUrl(book.pdfUrl)
        : book.pdfUrl;
    if (url) {
      const a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingCat || !catName.trim()) return;
    if (categories.some((c) => c.name.toLowerCase() === catName.trim().toLowerCase())) {
      showToast('Duplicate category', 'error', 'A category with this name already exists.');
      return;
    }
    setSavingCat(true);
    try {
      await createCategory(catName.trim(), catDesc.trim());
      showToast('Category created', 'success', catName.trim());
      setCatName('');
      setCatDesc('');
    } catch (err) {
      showToast(
        'Could not create category',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSavingCat(false);
    }
  };

  const handleSaveCategoryEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCat || !editCatName.trim() || savingCat) return;
    setSavingCat(true);
    try {
      const affectedBooks = books.filter((b) => b.category === editingCat.name);
      await updateCategory(editingCat, editCatName.trim(), editCatDesc.trim(), affectedBooks);
      showToast('Category updated', 'success');
      setEditingCat(null);
    } catch (err) {
      showToast(
        'Update failed',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSavingCat(false);
    }
  };

  const handleDeleteCategory = async (cat: CategoryItem) => {
    const assignedCount = books.filter((b) => b.category === cat.name).length;
    if (assignedCount > 0) {
      showToast(
        'Category in use',
        'error',
        `${assignedCount} resource(s) are assigned to "${cat.name}". Reassign or delete those resources first.`
      );
      return;
    }
    try {
      await deleteCategory(cat.id);
      showToast('Category deleted', 'success', cat.name);
    } catch (err) {
      showToast(
        'Delete failed',
        'error',
        err instanceof Error ? err.message : undefined
      );
    }
  };

  const handleSeedCategories = async () => {
    try {
      const count = await seedDefaultCategories(categories.map((c) => c.name));
      showToast(
        count > 0 ? `Added ${count} MDCAT categories` : 'All default categories already present',
        'success'
      );
    } catch (err) {
      showToast('Seeding failed', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const maxCategoryCount = Math.max(1, ...booksPerCategory.map(([, c]) => c));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-8">
      {/* OWNER PORTAL Header */}
      <section className="rounded-3xl bg-gradient-to-r from-emerald-950 via-emerald-900 to-emerald-800 text-white p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 border border-amber-400/30">
        <div className="flex items-center gap-4">
          <BrandLogo size="md" />
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
              <Crown className="w-4 h-4" aria-hidden="true" />
              <span>OWNER PORTAL · SUPER OWNER AUTHORITY ({CONTACT_ADMIN_EMAIL})</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
              Haseeb&apos;s Digital Library — Owner Console
            </h1>
            <p className="text-xs sm:text-sm text-emerald-100/80 mt-0.5">
              Supreme control over appointed admins, {ADMIN_PERMISSION_DEFINITIONS.length}-permission RBAC, calling, voice lectures, privacy, leaderboards, certificates, exams &amp; audit logs
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('ai-assistant')}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-sm font-bold text-emerald-950 hover:bg-amber-300 transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            Inbuilt Owner AI
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('calling-privacy')}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 border border-emerald-500/40 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-600 transition-colors whitespace-nowrap"
          >
            <Phone className="w-4 h-4" aria-hidden="true" />
            Call Any Student
          </button>
          <button
            type="button"
            onClick={() => onNavigate('community')}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/15 border border-white/25 px-4 py-2 text-sm font-semibold text-white hover:bg-white/25 transition-colors whitespace-nowrap"
          >
            <Users className="w-4 h-4" aria-hidden="true" />
            Student Community
          </button>
          <button
            type="button"
            onClick={() => onNavigate('student')}
            className="min-h-[44px] inline-flex items-center justify-center rounded-xl bg-white/15 border border-white/25 px-4 py-2 text-sm font-semibold text-white hover:bg-white/25 transition-colors whitespace-nowrap"
          >
            View Student Portal
          </button>
        </div>
      </section>

      {/* Owner Portal Real-Time Notification Center & Live Approvals Queue */}
      <PortalNotificationCenter
        pendingContributionsCount={pendingContributions.length}
        pendingShortsCount={pendingShortsCount}
        openReportsCount={openReportsCount}
        openTicketsCount={openTicketsCount}
        openSafetyCount={openSafetyCount}
        onJumpToSection={jumpToPortalSection}
      />

      {/* Pending Student Contributions Announcement Alert */}
      {pendingContributions.length > 0 && (
        <section
          aria-label="Pending student contributions notice"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <Inbox className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-bold text-amber-950">
                <span className="font-mono-tabular">{pendingContributions.length}</span>{' '}
                student contribution{pendingContributions.length === 1 ? '' : 's'} awaiting review
              </p>
              <p className="text-xs text-amber-900 leading-relaxed truncate">
                Latest:{' '}
                {pendingContributions
                  .slice(0, 2)
                  .map((c) => `${c.title} (by ${c.submittedByName})`)
                  .join(' · ')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setContribFilter('pending');
              setActiveTab('contributions');
            }}
            className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 transition-colors whitespace-nowrap shrink-0"
          >
            <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
            Review &amp; Decide
          </button>
        </section>
      )}

      {/* Admin Sub-Navigation Tabs */}
      <nav
        aria-label="Administrator Sections"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200"
      >
        {(
          [
            { id: 'overview', label: 'Overview', icon: BarChart3 },
            { id: 'earnings', label: 'Owner Earnings', icon: Wallet },
            { id: 'ai-assistant', label: 'Inbuilt Owner AI', icon: Sparkles },
            { id: 'admins', label: `Appointed Admins (${appointedAdmins.length})`, icon: KeyRound },
            { id: 'certificates', label: `Leaderboards & Certificates (${certificates.length})`, icon: Award },
            { id: 'exams', label: 'Mock Exams & AI Quizzes', icon: FileCheck2 },
            { id: 'learning-admin', label: 'Flashcards, Drills & Doubts', icon: Layers },
            { id: 'merit-lists', label: 'AI Merit List Studio', icon: GraduationCap },
            {
              id: 'contributions',
              label:
                pendingContributions.length > 0
                  ? `Contributions (${pendingContributions.length})`
                  : 'Contributions',
              icon: Inbox,
            },
            { id: 'books', label: 'Books & Uploads', icon: BookOpen },
            { id: 'workspace', label: 'Drive & Sheets', icon: HardDrive },
            { id: 'categories', label: 'Categories', icon: FolderOpen },
            { id: 'announcements', label: 'Announcements', icon: Megaphone },
            { id: 'ecosystem', label: 'Statuses, Shorts & Support', icon: LifeBuoy },
            { id: 'calling-privacy', label: 'Calling, Lectures & Privacy', icon: Radio },
            { id: 'analytics', label: 'Student Activity', icon: Activity },
            {
              id: 'moderation',
              label:
                openReportsCount > 0
                  ? `Moderation (${openReportsCount})`
                  : 'Moderation',
              icon: Flag,
            },
            { id: 'audit', label: 'Audit Logs & App Review Box', icon: ClipboardList },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                active
                  ? 'border-emerald-800 text-emerald-950 bg-emerald-50/70 rounded-t-xl'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              <span className="font-mono-tabular">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* TAB 1: Overview */}
      {activeTab === 'overview' && (
        <div className="space-y-8">
          <OwnerCommandAssistant
            mode="compact"
            ownerUid={firebaseUser.uid}
            ownerName={profile?.fullName || 'Super Owner'}
            ownerEmail={firebaseUser.email || CONTACT_ADMIN_EMAIL}
            users={users}
            profiles={communityProfiles}
            books={books}
            categories={categories}
            announcements={announcements}
            contributions={contributions}
            communityReports={communityReports}
            ticketsQueue={ticketsQueue}
            shortsQueue={shortsQueue}
            callPermissions={callPermissions}
            voiceLectures={voiceLectures}
            profileVisibility={ecosystemSettings.studentProfileVisibility}
            onNavigateTab={jumpToPortalSection}
          />

          {/* 4 KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Total Uploaded Books</span>
                <BookOpen className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              </div>
              <p className="mt-2 font-mono-tabular text-3xl font-bold text-slate-900">
                {books.length}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Pending Contributions</span>
                <Inbox className="w-4 h-4 text-amber-600" aria-hidden="true" />
              </div>
              <p className="mt-2 font-mono-tabular text-3xl font-bold text-slate-900">
                {pendingContributions.length}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Registered Students</span>
                <Users className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              </div>
              <p className="mt-2 font-mono-tabular text-3xl font-bold text-slate-900">
                {studentAccounts.length}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setUserPresenceFilter('online');
                    setActiveTab('analytics');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline"
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                  <span className="font-mono-tabular">{onlineStudentsCount} online now</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('earnings')}
                  className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 hover:underline"
                >
                  <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                  Track Earnings
                </button>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Active Categories</span>
                <FolderOpen className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              </div>
              <p className="mt-2 font-mono-tabular text-3xl font-bold text-slate-900">
                {categories.length}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Recent Uploads */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Recent Uploads
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('books')}
                  className="text-xs font-semibold text-emerald-800 hover:underline"
                >
                  Manage Books
                </button>
              </div>
              {books.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">No books uploaded yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {books.slice(0, 5).map((book) => (
                    <li key={book.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {book.title}
                        </p>
                        <p className="text-xs text-slate-500">
                          {book.category} · {book.subject}
                        </p>
                      </div>
                      <span className="text-xs font-mono-tabular text-slate-500 shrink-0">
                        {formatTimestamp(book.uploadedAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Recent Student Activity */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Recent Student Activity
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('analytics')}
                  className="text-xs font-semibold text-emerald-800 hover:underline"
                >
                  View Analytics
                </button>
              </div>
              {activityLogs.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">
                  No student interactions recorded yet.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {activityLogs.slice(0, 6).map((log) => (
                    <li key={log.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">
                          <span className="font-semibold">{log.userName}</span>{' '}
                          <span className="text-slate-600">
                            {log.action === 'view'
                              ? 'read'
                              : log.action === 'download'
                              ? 'downloaded'
                              : 'registered'}
                          </span>{' '}
                          {log.action !== 'register' && (
                            <span className="text-emerald-800 font-medium">
                              {log.resourceTitle}
                            </span>
                          )}
                        </p>
                      </div>
                      <span className="text-xs font-mono-tabular text-slate-500 shrink-0">
                        {formatTimestampWithTime(log.timestamp)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Student Contributions Review */}
      {activeTab === 'contributions' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">
                Student Contributions Review
              </h2>
              <p className="text-sm text-slate-600">
                Preview, edit details or notes, and approve or decline student submissions. Approved
                items publish directly and update contributor badges.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start overflow-x-auto max-w-full">
              {(
                [
                  { id: 'pending', label: `Pending (${contributionCounts.pending})` },
                  { id: 'approved', label: `Approved (${contributionCounts.approved})` },
                  { id: 'rejected', label: `Declined (${contributionCounts.rejected})` },
                  { id: 'all', label: `All (${contributions.length})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setContribFilter(opt.id)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold font-mono-tabular whitespace-nowrap shrink-0 transition-colors ${
                    contribFilter === opt.id
                      ? 'bg-white text-emerald-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {filteredContributions.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Inbox className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
              <p className="text-sm font-semibold text-slate-800">
                No {contribFilter === 'all' ? '' : contribFilter} contributions found
              </p>
              <p className="text-xs text-slate-500">
                New student submissions appear here automatically as soon as students contribute.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200">
              {filteredContributions.map((item) => (
                <li
                  key={item.id}
                  className="py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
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
                          : 'Pending Review'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-slate-700">
                        Submitted by {item.submittedByName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular text-slate-500">
                        {formatTimestampWithTime(item.createdAt)}
                      </span>
                    </div>

                    <h3 className="font-display text-base font-bold text-slate-900">
                      {item.title}
                    </h3>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span>{item.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.subject}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.resourceType}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-800">
                        {item.uploadSource === 'link' ? (
                          <>
                            <Link2 className="w-3.5 h-3.5" />
                            Cloud Link
                          </>
                        ) : item.uploadSource === 'notes' ? (
                          <>
                            <FileText className="w-3.5 h-3.5" />
                            Study Notes
                          </>
                        ) : (
                          <>
                            <Upload className="w-3.5 h-3.5" />
                            PDF ({formatFileSize(item.fileSizeBytes)})
                          </>
                        )}
                      </span>
                    </div>

                    {item.description && (
                      <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
                        {item.description}
                      </p>
                    )}
                    {item.adminNote && (
                      <p className="text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-1.5 inline-block">
                        Admin note: {item.adminNote}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPreviewBook(mapContributionToPreviewBook(item))}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Eye className="w-4 h-4" />
                      Preview
                    </button>
                    {item.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => openReviewModal(item)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                      >
                        <Edit3 className="w-4 h-4" />
                        Review &amp; Edit
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={deletingContribId === item.id}
                      onClick={async () => {
                        setDeletingContribId(item.id);
                        try {
                          await deleteContribution(item);
                          if (firebaseUser) {
                            void logAdminAuditAction({
                              actorUid: firebaseUser.uid,
                              actorEmail: firebaseUser.email || '',
                              actorName: profile?.fullName || 'Super Owner',
                              actorRole: 'owner',
                              action: 'delete_contribution',
                              targetType: 'contribution',
                              targetId: item.id,
                              summary: `Deleted contribution "${item.title}" (${item.status})`,
                            });
                          }
                          showToast('Contribution deleted from queue', 'success');
                        } catch (err) {
                          showToast(
                            'Delete failed',
                            'error',
                            err instanceof Error ? err.message : undefined
                          );
                        } finally {
                          setDeletingContribId(null);
                        }
                      }}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                      aria-label={`Delete contribution ${item.title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* TAB 3: Books & Uploads */}
      {activeTab === 'books' && (
        <AdminBookManager
          books={books}
          categories={categories}
          prefilledDriveBook={prefilledDriveBook}
          onConsumePrefilledDriveBook={() => setPrefilledDriveBook(null)}
        />
      )}

      {/* TAB 3B: Google Drive & Google Sheets Workspace */}
      {activeTab === 'workspace' && (
        <AdminWorkspacePanel
          books={books}
          users={users}
          contributions={contributions}
          onImportDriveBook={(payload) => {
            setPrefilledDriveBook(payload);
            setActiveTab('books');
            showToast('Drive file loaded into Add Resource form', 'info');
          }}
        />
      )}

      {/* TAB 4: Categories */}
      {activeTab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-6 space-y-5 self-start">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Create Category
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Organize resources dynamically by MDCAT subject or study format.
              </p>
            </div>

            <form onSubmit={handleCreateCategory} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Category Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.category.nameMax}
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="e.g., Biology, Past Papers"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description (optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.category.descriptionMax}
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  placeholder="Brief scope of study materials in this category"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={savingCat}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                Add Category
              </button>
            </form>

            <div className="pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={handleSeedCategories}
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
              >
                <FolderPlus className="w-4 h-4" />
                Seed Standard MDCAT Categories
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Existing Categories ({categories.length})
            </h2>
            {categories.length === 0 ? (
              <p className="text-sm text-slate-500 py-6">
                No categories created yet. Add one on the left or seed the default MDCAT set.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {categories.map((cat) => {
                  const assignedCount = books.filter((b) => b.category === cat.name).length;
                  return (
                    <li
                      key={cat.id}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900">{cat.name}</p>
                        {cat.description && (
                          <p className="text-xs text-slate-600 mt-0.5">{cat.description}</p>
                        )}
                        <p className="text-xs font-mono-tabular text-emerald-800 mt-1">
                          {assignedCount} assigned {assignedCount === 1 ? 'book' : 'books'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCat(cat);
                            setEditCatName(cat.name);
                            setEditCatDesc(cat.description || '');
                          }}
                          className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Rename
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(cat)}
                          className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: Announcements */}
      {activeTab === 'announcements' && (
        <AnnouncementStudioPanel
          books={books}
          exams={examsList}
          announcements={announcements}
          actorUid={firebaseUser.uid}
          onAudit={(action, targetId, summary) => {
            void logAdminAuditAction({
              actorUid: firebaseUser.uid,
              actorName: profile?.fullName || CONTACT_ADMIN_EMAIL,
              actorEmail: firebaseUser.email || CONTACT_ADMIN_EMAIL,
              actorRole: 'owner',
              action,
              targetType: 'announcement',
              targetId,
              summary,
            });
          }}
        />
      )}

      {/* TAB 6B: Ecosystem Management (Support Tickets, Shorts, Videos, Statuses, AI Safety) */}
      {activeTab === 'ecosystem' && (
        <AdminEcosystemPanel initialSubTab={ecosystemSubTab} />
      )}

      {/* TAB 6: Student Activity Analytics */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Books per Category Bar Chart */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Resources by Category
              </h2>
              {booksPerCategory.length === 0 ? (
                <p className="text-sm text-slate-500">No category data yet.</p>
              ) : (
                <div className="space-y-3">
                  {booksPerCategory.map(([name, count]) => (
                    <div key={name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-800">{name}</span>
                        <span className="font-mono-tabular text-slate-600">{count}</span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-700"
                          style={{ width: `${Math.round((count / maxCategoryCount) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Most Accessed Resources */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Most Accessed Resources
              </h2>
              {topAccessedResources.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Resource reading and download counts will appear here as students study.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {topAccessedResources.map((item) => (
                    <li
                      key={item.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-sm"
                    >
                      <span className="font-medium text-slate-900 truncate">
                        {item.title}
                      </span>
                      <span className="text-xs font-mono-tabular text-slate-600 shrink-0">
                        {item.views} reads · {item.downloads} downloads
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Contributor Badges Overview */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Award className="w-5 h-5 text-emerald-700" aria-hidden="true" />
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Student Contributors &amp; Earned Badges ({contributors.length})
                </h2>
              </div>
              <span className="text-xs text-slate-500">
                Bronze (1+) · Silver (3+) · Gold (5+) · Emerald Laureate (10+)
              </span>
            </div>
            {contributors.length === 0 ? (
              <p className="text-sm text-slate-500">
                No student contributions have been approved yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {contributors.map((c) => (
                  <li
                    key={c.uid}
                    className="py-2.5 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{c.displayName}</p>
                      <p className="text-xs font-medium text-emerald-800">{c.badge}</p>
                    </div>
                    <span className="text-xs font-mono-tabular text-slate-600 shrink-0">
                      {c.approvedCount} approved
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Registered Accounts with Live Online / Offline Presence */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Registered Accounts ({users.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Live online/offline student presence visible to Admin
                  </p>
                </div>
                <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
                  {(
                    [
                      { id: 'all', label: `All (${users.length})` },
                      { id: 'online', label: `Online (${users.filter((u) => getPresenceInfo(u.uid).online).length})` },
                      { id: 'offline', label: `Offline (${users.filter((u) => !getPresenceInfo(u.uid).online).length})` },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setUserPresenceFilter(opt.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold font-mono-tabular transition-colors ${
                        userPresenceFilter === opt.id
                          ? 'bg-white text-emerald-950 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              {filteredAccountList.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">
                  No accounts match this presence filter.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                  {filteredAccountList.map((u) => {
                    const p = getPresenceInfo(u.uid);
                    const callable = u.uid !== firebaseUser.uid && canCallUser(u.uid);
                    return (
                      <li
                        key={u.uid}
                        className="py-2.5 flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              title={p.online ? 'Online' : 'Offline'}
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                p.online ? 'bg-emerald-500' : 'bg-slate-300'
                              }`}
                            />
                            <p className="font-semibold text-slate-900 truncate">{u.fullName}</p>
                          </div>
                          <p className="text-xs text-slate-500 truncate pl-4">{u.email}</p>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <div className="text-right">
                            <p
                              className={`text-xs font-semibold ${
                                p.online ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                            >
                              {p.online
                                ? `Online${p.area ? ` · ${p.area}` : ''}`
                                : p.label}
                            </p>
                            <p className="text-[11px] font-mono-tabular text-slate-400 capitalize">
                              {u.role} · Joined {formatTimestamp(u.createdAt)}
                            </p>
                          </div>
                          {callable && (
                            <button
                              type="button"
                              disabled={Boolean(activeCall)}
                              onClick={() => void startCall(u.uid, u.fullName || u.email || 'Student')}
                              className="min-h-[34px] inline-flex items-center gap-1 rounded-xl bg-emerald-800 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
                            >
                              <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                              Call
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Full Activity Stream */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Activity Log ({activityLogs.length})
              </h2>
              {activityLogs.length === 0 ? (
                <p className="text-sm text-slate-500">No activity events recorded yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                  {activityLogs.slice(0, 40).map((log) => (
                    <li
                      key={log.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <span className="text-slate-800 truncate">
                        <strong>{log.userName}</strong> · {log.action} ·{' '}
                        <span className="text-emerald-800">{log.resourceTitle}</span>
                      </span>
                      <span className="font-mono-tabular text-slate-500 shrink-0">
                        {formatTimestampWithTime(log.timestamp)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: Mock Exams & AI Quiz Studio */}
      {activeTab === 'exams' && <AdminExamStudio />}

      {/* TAB: Flashcards, Practice Drills & Student Doubts */}
      {activeTab === 'learning-admin' && (
        <AdminLearningManager
          canManageFlashcards
          canManagePracticeMcqs
          canManageDoubts
          canViewAnalytics
          initialSubTab={learningAdminSubTab}
          onAudit={(action, targetType, targetId, summary) => {
            void logAdminAuditAction({
              actorUid: firebaseUser.uid,
              actorName: profile?.fullName || 'Super Owner',
              actorEmail: firebaseUser.email || CONTACT_ADMIN_EMAIL,
              actorRole: 'owner',
              action,
              targetType,
              targetId,
              summary,
            });
          }}
        />
      )}

      {/* TAB: AI Merit List Converter Studio */}
      {activeTab === 'merit-lists' && (
        <AdminMeritListStudio
          isOwner={true}
          actorUid={firebaseUser.uid}
          actorName={profile?.fullName || 'Super Owner'}
          onNavigate={onNavigate}
        />
      )}

      {/* TAB: Full Inbuilt Owner AI Workspace + App Studio Prompt Updater */}
      {activeTab === 'ai-assistant' && (
        <div className="space-y-6">
          <AppStudioUpdaterPanel
            config={appStudioConfig}
            ownerUid={firebaseUser.uid}
            ownerName={profile?.fullName || 'Super Owner'}
          />
          <OwnerCommandAssistant
            mode="full"
            ownerUid={firebaseUser.uid}
            ownerName={profile?.fullName || 'Super Owner'}
            ownerEmail={firebaseUser.email || CONTACT_ADMIN_EMAIL}
            users={users}
            profiles={communityProfiles}
            books={books}
            categories={categories}
            announcements={announcements}
            contributions={contributions}
            communityReports={communityReports}
            ticketsQueue={ticketsQueue}
            shortsQueue={shortsQueue}
            callPermissions={callPermissions}
            voiceLectures={voiceLectures}
            profileVisibility={ecosystemSettings.studentProfileVisibility}
            onNavigateTab={jumpToPortalSection}
          />
        </div>
      )}

      {/* TAB: Owner Student Growth & Monetization Earnings */}
      {activeTab === 'earnings' && (
        <OwnerEarningsPanel
          ownerUid={firebaseUser.uid}
          ownerName={profile?.fullName || 'Super Owner'}
          users={users}
          activityLogs={activityLogs}
          examAttempts={examAttempts}
        />
      )}

      {/* TAB: Calling Pairs, Live Voice Lectures & Profile Visibility */}
      {activeTab === 'calling-privacy' && (
        <AdminCallingPrivacyPanel
          actorUid={firebaseUser.uid}
          actorName={profile?.fullName || 'Super Owner'}
          canManageProfileVisibility
          canManageCallPermissions
          canHostVoiceLectures
          profiles={communityProfiles}
          users={users}
          voiceLectures={voiceLectures}
          onOpenVoiceLecturesView={() => onNavigate('voice-lectures')}
          onAudit={(action, targetType, targetId, summary) => {
            void logAdminAuditAction({
              actorUid: firebaseUser.uid,
              actorName: profile?.fullName || 'Super Owner',
              actorEmail: firebaseUser.email || CONTACT_ADMIN_EMAIL,
              actorRole: 'owner',
              action,
              targetType,
              targetId,
              summary,
            });
          }}
        />
      )}

      {/* TAB 7: Community Moderation */}
      {activeTab === 'moderation' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Community Reports &amp; Content Moderation
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Review student-flagged posts, comments, and chat messages, or jump straight into Community to pin/moderate posts inline.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setReportFilter('open')}
                className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold ${
                  reportFilter === 'open'
                    ? 'bg-emerald-800 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Open ({openReportsCount})
              </button>
              <button
                type="button"
                onClick={() => setReportFilter('all')}
                className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold ${
                  reportFilter === 'all'
                    ? 'bg-emerald-800 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                All ({communityReports.length})
              </button>
              <button
                type="button"
                onClick={() => onNavigate('community')}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
              >
                Open Community Feed
              </button>
            </div>
          </div>

          {filteredReports.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-700 mx-auto" />
              <p className="font-display text-base font-bold text-slate-900">
                No {reportFilter === 'open' ? 'open ' : ''}community reports
              </p>
              <p className="text-xs text-slate-500">
                When students flag inappropriate content, polls, or spam, reports appear here immediately.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredReports.map((rep) => {
                const busy = moderatingReportId === rep.id;
                return (
                  <div
                    key={rep.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <p className="text-xs font-semibold text-slate-600 flex flex-wrap items-center gap-1.5">
                          <span className="uppercase text-rose-700">{rep.targetType}</span>
                          <span>·</span>
                          <span>{rep.reason}</span>
                          <span>·</span>
                          <span>Reported by {rep.reportedByName}</span>
                          <span>·</span>
                          <span className="font-mono-tabular">
                            {formatTimestampWithTime(rep.createdAt)}
                          </span>
                          <span>·</span>
                          <span
                            className={`capitalize font-bold ${
                              rep.status === 'open'
                                ? 'text-amber-700'
                                : rep.status === 'resolved'
                                ? 'text-emerald-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {rep.status}
                          </span>
                        </p>
                        <p className="text-sm text-slate-900 font-medium break-words">
                          {rep.targetPreview || 'Reported item'}
                        </p>
                        {rep.details && (
                          <p className="text-xs text-slate-600">
                            Reporter note: {rep.details}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {rep.status === 'open' && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setModeratingReportId(rep.id);
                                try {
                                  await updateReportStatus(rep.id, 'dismissed' as ReportStatus);
                                  showToast('Report dismissed', 'success');
                                } catch (err) {
                                  showToast(
                                    'Dismiss failed',
                                    'error',
                                    err instanceof Error ? err.message : undefined
                                  );
                                } finally {
                                  setModeratingReportId(null);
                                }
                              }}
                              className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                            >
                              Dismiss
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setModeratingReportId(rep.id);
                                try {
                                  await adminDeleteReportedContent(rep);
                                  showToast('Reported content removed', 'success');
                                } catch (err) {
                                  showToast(
                                    'Removal failed',
                                    'error',
                                    err instanceof Error ? err.message : undefined
                                  );
                                } finally {
                                  setModeratingReportId(null);
                                }
                              }}
                              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-rose-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              Delete Content &amp; Resolve
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setModeratingReportId(rep.id);
                            try {
                              await deleteCommunityReport(rep.id);
                              if (firebaseUser) {
                                void logAdminAuditAction({
                                  actorUid: firebaseUser.uid,
                                  actorEmail: firebaseUser.email || '',
                                  actorName: profile?.fullName || 'Super Owner',
                                  actorRole: 'owner',
                                  action: 'delete_report',
                                  targetType: 'report',
                                  targetId: rep.id,
                                  summary: `Deleted report (${rep.reason})`,
                                });
                              }
                              showToast('Report deleted', 'success');
                            } catch (err) {
                              showToast(
                                'Delete failed',
                                'error',
                                err instanceof Error ? err.message : undefined
                              );
                            } finally {
                              setModeratingReportId(null);
                            }
                          }}
                          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                          aria-label={`Delete report ${rep.reason}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Delete Report
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Supreme Admin Control: Manage or Delete Any Student Post */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  All Student Community Posts ({communityPosts.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Supreme Admin Control: Pin important study threads or delete any post immediately.
                </p>
              </div>
            </div>

            {communityPosts.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No community posts published yet.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
                {communityPosts.map((post) => {
                  const busy = moderatingPostId === post.id;
                  const summary =
                    post.title ||
                    post.pollQuestion ||
                    post.quizQuestion ||
                    post.body ||
                    post.attachmentName ||
                    'Media post';
                  return (
                    <div
                      key={post.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-slate-900">{post.authorName}</span>
                          <span>·</span>
                          <span className="font-semibold text-emerald-800">{post.subject}</span>
                          <span>·</span>
                          <span className="capitalize">{post.postKind}</span>
                          {post.pinned && (
                            <>
                              <span>·</span>
                              <span className="font-semibold text-emerald-700">Pinned</span>
                            </>
                          )}
                          <span>·</span>
                          <span className="font-mono-tabular">
                            {formatTimestampWithTime(post.createdAt)}
                          </span>
                        </p>
                        <p className="text-sm font-medium text-slate-800 line-clamp-2 break-words">
                          {summary}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setModeratingPostId(post.id);
                            try {
                              await togglePinCommunityPost(post);
                              showToast(
                                post.pinned ? 'Unpinned post' : 'Pinned post',
                                'success'
                              );
                            } catch (err) {
                              showToast(
                                'Pin action failed',
                                'error',
                                err instanceof Error ? err.message : undefined
                              );
                            } finally {
                              setModeratingPostId(null);
                            }
                          }}
                          className="min-h-[36px] rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                        >
                          {post.pinned ? 'Unpin' : 'Pin'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setModeratingPostId(post.id);
                            try {
                              await deleteCommunityPost(post);
                              showToast('Student post deleted by Admin', 'success');
                            } catch (err) {
                              showToast(
                                'Delete failed',
                                'error',
                                err instanceof Error ? err.message : undefined
                              );
                            } finally {
                              setModeratingPostId(null);
                            }
                          }}
                          className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Delete Post
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* OWNER TAB: Appointed Administrators & 17-Permission Panel */}
      {activeTab === 'admins' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-amber-300 bg-[#FCFBF7] p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-950 text-amber-300 flex items-center justify-center shrink-0">
                <Crown className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-emerald-950">
                  Original Super Owner (Locked Supreme Authority)
                </h2>
                <p className="text-xs text-slate-600">
                  {CONTACT_ADMIN_EMAIL} · Permanent Super Owner. No secondary administrator can edit, suspend, demote, or remove the Owner.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-900 px-3.5 py-1 text-xs font-bold text-amber-300">
              <ShieldCheck className="w-3.5 h-3.5" />
              Permanent Super Owner
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Permission Assignment Panel */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!selectedCandidateUid || savingAdmin) return;
                const candidate = users.find((u) => u.uid === selectedCandidateUid);
                if (!candidate) {
                  showToast('Select a registered student account first.', 'error');
                  return;
                }
                setSavingAdmin(true);
                try {
                  const existing = appointedAdmins.find((a) => a.uid === candidate.uid);
                  await upsertAppointedAdmin({
                    targetUid: candidate.uid,
                    targetEmail: candidate.email,
                    targetDisplayName: candidate.fullName,
                    roleLabel: adminRoleLabel.trim() || 'Appointed Admin',
                    status: adminStatusDraft,
                    permissions: adminPermsDraft,
                    ownerUid: firebaseUser.uid,
                    ownerEmail: firebaseUser.email || CONTACT_ADMIN_EMAIL,
                    isNew: !existing,
                  });
                  await logAdminAuditAction({
                    actorUid: firebaseUser.uid,
                    actorName: profile?.fullName || 'Super Owner',
                    actorEmail: firebaseUser.email || CONTACT_ADMIN_EMAIL,
                    actorRole: 'owner',
                    action: existing ? 'update_admin_permissions' : 'appoint_admin',
                    targetType: 'admin',
                    targetId: candidate.uid,
                    summary: `${existing ? 'Updated' : 'Appointed'} ${candidate.fullName} (${candidate.email}) as "${adminRoleLabel.trim()}" [${adminStatusDraft}]`,
                  });
                  showToast(
                    existing ? 'Administrator permissions updated.' : 'Administrator appointed.',
                    'success'
                  );
                } catch (err) {
                  showToast('Failed to save admin', 'error', err instanceof Error ? err.message : undefined);
                } finally {
                  setSavingAdmin(false);
                }
              }}
              className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900">
                    Appoint Admin &amp; Permission Assignment Panel
                  </h3>
                  <p className="text-xs text-slate-500">
                    Configure all {ADMIN_PERMISSION_DEFINITIONS.length} individual powers before confirming an administrator.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAdminPermsDraft(createFullPermissionsMap())}
                    className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100"
                  >
                    Enable All {ADMIN_PERMISSION_DEFINITIONS.length}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdminPermsDraft(createEmptyPermissionsMap())}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Select Registered Student Account *
                  </label>
                  <select
                    required
                    value={selectedCandidateUid}
                    onChange={(e) => {
                      const uid = e.target.value;
                      setSelectedCandidateUid(uid);
                      const existing = appointedAdmins.find((a) => a.uid === uid);
                      if (existing) {
                        setAdminRoleLabel(existing.roleLabel);
                        setAdminStatusDraft(existing.status);
                        setAdminPermsDraft({ ...createEmptyPermissionsMap(), ...existing.permissions });
                      }
                    }}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="">Choose account...</option>
                    {users
                      .filter((u) => u.email.toLowerCase() !== CONTACT_ADMIN_EMAIL.toLowerCase())
                      .map((u) => (
                        <option key={u.uid} value={u.uid}>
                          {u.fullName} ({u.email})
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Account Status
                  </label>
                  <select
                    value={adminStatusDraft}
                    onChange={(e) =>
                      setAdminStatusDraft(e.target.value === 'suspended' ? 'suspended' : 'active')
                    }
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold"
                  >
                    <option value="active">Active (Portal Visible)</option>
                    <option value="suspended">Suspended (Hidden)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Admin Title / Role Label
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={adminRoleLabel}
                  onChange={(e) => setAdminRoleLabel(e.target.value)}
                  placeholder="e.g. Academic Exam Coordinator"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {ADMIN_PERMISSION_DEFINITIONS.length} Individual Admin Permissions
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-96 overflow-y-auto pr-1">
                  {ADMIN_PERMISSION_DEFINITIONS.map((perm) => {
                    const checked = Boolean(adminPermsDraft[perm.key]);
                    return (
                      <label
                        key={perm.key}
                        className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition-colors ${
                          checked
                            ? 'border-emerald-400 bg-emerald-50/70'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setAdminPermsDraft((prev) => ({
                              ...prev,
                              [perm.key]: e.target.checked,
                            }))
                          }
                          className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-700"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900">{perm.label}</p>
                          <p className="text-[11px] text-slate-500 leading-snug">
                            {perm.description}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={savingAdmin || !selectedCandidateUid}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-950 disabled:opacity-50"
              >
                <UserCheck className="w-4 h-4 text-amber-300" />
                {savingAdmin ? 'Confirming Permissions...' : 'Confirm & Save Administrator'}
              </button>
            </form>

            {/* Appointed Admins Directory */}
            <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-6 space-y-4 self-start">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Appointed Administrators ({appointedAdmins.length})
              </h3>
              {appointedAdmins.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  No secondary administrators appointed yet. Regular students never see an Admin Portal button unless you appoint them here.
                </p>
              ) : (
                <div className="space-y-3">
                  {appointedAdmins.map((adm) => {
                    const enabledCount = Object.values(adm.permissions).filter(Boolean).length;
                    return (
                      <div
                        key={adm.uid}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 truncate">
                              {adm.displayName}
                            </p>
                            <p className="text-xs text-slate-500 truncate">{adm.email}</p>
                            <p className="text-[11px] font-semibold text-emerald-800 mt-0.5">
                              {adm.roleLabel} · {enabledCount}/{ADMIN_PERMISSION_DEFINITIONS.length} permissions
                            </p>
                          </div>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                              adm.status === 'active'
                                ? 'bg-emerald-100 text-emerald-900'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {adm.status}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCandidateUid(adm.uid);
                              setAdminRoleLabel(adm.roleLabel);
                              setAdminStatusDraft(adm.status);
                              setAdminPermsDraft({
                                ...createEmptyPermissionsMap(),
                                ...adm.permissions,
                              });
                            }}
                            className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                          >
                            Edit Powers
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const nextStatus = adm.status === 'active' ? 'suspended' : 'active';
                              await upsertAppointedAdmin({
                                targetUid: adm.uid,
                                targetEmail: adm.email,
                                targetDisplayName: adm.displayName,
                                roleLabel: adm.roleLabel,
                                status: nextStatus,
                                permissions: adm.permissions,
                                ownerUid: firebaseUser.uid,
                                ownerEmail: firebaseUser.email || CONTACT_ADMIN_EMAIL,
                              });
                              await logAdminAuditAction({
                                actorUid: firebaseUser.uid,
                                actorName: profile?.fullName || 'Super Owner',
                                actorEmail: firebaseUser.email || CONTACT_ADMIN_EMAIL,
                                actorRole: 'owner',
                                action: nextStatus === 'suspended' ? 'suspend_admin' : 'activate_admin',
                                targetType: 'admin',
                                targetId: adm.uid,
                                summary: `${nextStatus === 'suspended' ? 'Suspended' : 'Re-activated'} admin ${adm.displayName}`,
                              });
                              showToast(`Admin ${nextStatus}.`, 'success');
                            }}
                            className="min-h-[34px] rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900"
                          >
                            {adm.status === 'active' ? 'Suspend' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await removeAppointedAdmin(adm.uid, adm.email);
                              await logAdminAuditAction({
                                actorUid: firebaseUser.uid,
                                actorName: profile?.fullName || 'Super Owner',
                                actorEmail: firebaseUser.email || CONTACT_ADMIN_EMAIL,
                                actorRole: 'owner',
                                action: 'remove_admin',
                                targetType: 'admin',
                                targetId: adm.uid,
                                summary: `Removed administrator access for ${adm.displayName}`,
                              });
                              showToast('Administrator removed.', 'success');
                            }}
                            className="min-h-[34px] rounded-lg bg-rose-700 px-3 text-xs font-semibold text-white hover:bg-rose-800 ml-auto"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* OWNER TAB: Leaderboards Overrides & Verified Certificate Registry */}
      {activeTab === 'certificates' && (
        <div className="space-y-8">
          {/* Leaderboard Display & Removal Controls (Actual Marks Preserved) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!lbStudentUid || savingOverride) return;
                setSavingOverride(true);
                try {
                  const id = await saveExamLeaderboardOverride({
                    examId: lbExamId,
                    studentUid: lbStudentUid,
                    hiddenFromLeaderboard: lbHidden,
                    customDisplayName: lbCustomName.trim(),
                    note: lbNote.trim(),
                    updatedByUid: firebaseUser.uid,
                  });
                  const stName =
                    users.find((u) => u.uid === lbStudentUid)?.fullName || lbStudentUid;
                  await logAdminAuditAction({
                    actorUid: firebaseUser.uid,
                    actorName: profile?.fullName || 'Super Owner',
                    actorEmail: firebaseUser.email || CONTACT_ADMIN_EMAIL,
                    actorRole: 'owner',
                    action: 'leaderboard_override',
                    targetType: 'leaderboard',
                    targetId: id,
                    summary: `${lbHidden ? 'Hidden' : 'Displayed'} "${stName}" on ${lbExamId === '__global__' ? 'Global Leaderboard' : `Exam ${lbExamId}`}`,
                  });
                  setLbCustomName('');
                  setLbNote('');
                  showToast('Leaderboard visibility updated (marks intact).', 'success');
                } catch (err) {
                  showToast('Override failed', 'error', err instanceof Error ? err.message : undefined);
                } finally {
                  setSavingOverride(false);
                }
              }}
              className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-6 space-y-4 self-start"
            >
              <div className="flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-600" />
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900">
                    Leaderboard Moderation
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Hide or rename any student on a specific test or overall leaderboard without altering actual test marks or history.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Target Scope
                </label>
                <select
                  value={lbExamId}
                  onChange={(e) => setLbExamId(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="__global__">Overall Portal Rank Leaderboard</option>
                  {examsList.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      Test: {ex.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Student *
                </label>
                <select
                  required
                  value={lbStudentUid}
                  onChange={(e) => setLbStudentUid(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="">Select student...</option>
                  {computeExamRankings(examAttempts, leaderboardOverrides, true).map((row) => (
                    <option key={row.studentUid} value={row.studentUid}>
                      {row.studentName} ({row.avgPercentage}% avg · {row.attemptsCount} tests)
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={lbHidden}
                  onChange={(e) => setLbHidden(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-700"
                />
                Hide student name from this leaderboard
              </label>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Custom Leaderboard Display Name (optional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={lbCustomName}
                  onChange={(e) => setLbCustomName(e.target.value)}
                  placeholder="Leave empty to keep student's own name"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Admin Reason / Note
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={lbNote}
                  onChange={(e) => setLbNote(e.target.value)}
                  placeholder="Optional internal note..."
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={savingOverride}
                className="w-full min-h-[42px] rounded-xl bg-emerald-900 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-950 disabled:opacity-60"
              >
                {savingOverride ? 'Saving Override...' : 'Apply Leaderboard Override'}
              </button>
            </form>

            <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Active Leaderboard Overrides ({leaderboardOverrides.length})
              </h3>
              {leaderboardOverrides.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  No hidden or renamed leaderboard entries.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                  {leaderboardOverrides.map((ov) => {
                    const userObj = users.find((u) => u.uid === ov.studentUid);
                    const examObj = examsList.find((e) => e.id === ov.examId);
                    return (
                      <div
                        key={ov.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-xs font-bold text-slate-900">
                            {userObj?.fullName || ov.studentUid} ·{' '}
                            <span className="text-emerald-800">
                              {ov.examId === '__global__'
                                ? 'Overall Leaderboard'
                                : examObj?.title || ov.examId}
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-600">
                            {ov.hiddenFromLeaderboard ? 'Hidden from public rank list' : 'Visible'}{' '}
                            {ov.customDisplayName ? `· Renamed: "${ov.customDisplayName}"` : ''}
                            {ov.note ? ` · ${ov.note}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteExamLeaderboardOverride(ov.id);
                            await logAdminAuditAction({
                              actorUid: firebaseUser.uid,
                              actorName: profile?.fullName || 'Super Owner',
                              actorEmail: firebaseUser.email || CONTACT_ADMIN_EMAIL,
                              actorRole: 'owner',
                              action: 'restore_leaderboard_entry',
                              targetType: 'leaderboard',
                              targetId: ov.id,
                              summary: `Restored leaderboard visibility for ${userObj?.fullName || ov.studentUid}`,
                            });
                            showToast('Leaderboard entry restored.', 'success');
                          }}
                          className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-900 hover:bg-emerald-100 shrink-0"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Restore
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Verified Certificate Registry */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Verified Certificate Registry ({certificates.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Preview QR credentials, download PDFs, revoke invalid certificates, or restore credentials.
                </p>
              </div>
              <input
                type="search"
                value={certSearch}
                onChange={(e) => setCertSearch(e.target.value)}
                placeholder="Filter by student name, exam, or cert ID..."
                className="min-h-[38px] w-full sm:w-72 rounded-xl border border-slate-300 px-3 text-xs"
              />
            </div>

            {certificates.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                No certificates have been issued yet. Students automatically earn verified certificates when submitting mock tests.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[480px] overflow-y-auto pr-1">
                {certificates
                  .filter((c) => {
                    const q = certSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      c.studentName.toLowerCase().includes(q) ||
                      c.examTitle.toLowerCase().includes(q) ||
                      c.id.toLowerCase().includes(q)
                    );
                  })
                  .map((cert) => (
                    <div
                      key={cert.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-slate-900">{cert.studentName}</span>
                          <span>·</span>
                          <span className="font-mono-tabular text-emerald-800 font-bold">
                            {cert.scoreOutOfTotal}/{cert.totalQuestions} ({cert.percentage}%)
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              cert.status === 'revoked'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-emerald-100 text-emerald-900'
                            }`}
                          >
                            {cert.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 truncate">{cert.examTitle}</p>
                        <p className="text-[11px] font-mono-tabular text-slate-500">{cert.id}</p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewCertModal(cert)}
                          className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                        >
                          Inspect
                        </button>
                        <button
                          type="button"
                          onClick={() => void downloadCertificatePdf(cert)}
                          className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-900"
                        >
                          <Download className="w-3.5 h-3.5" />
                          PDF
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const next = cert.status === 'revoked' ? 'valid' : 'revoked';
                            await updateCertificateStatus({
                              certId: cert.id,
                              status: next,
                              revokedReason:
                                next === 'revoked' ? 'Revoked by Owner console' : undefined,
                            });
                            await logAdminAuditAction({
                              actorUid: firebaseUser.uid,
                              actorName: profile?.fullName || 'Super Owner',
                              actorEmail: firebaseUser.email || CONTACT_ADMIN_EMAIL,
                              actorRole: 'owner',
                              action: next === 'revoked' ? 'revoke_certificate' : 'restore_certificate',
                              targetType: 'certificate',
                              targetId: cert.id,
                              summary: `${next === 'revoked' ? 'Revoked' : 'Restored'} certificate for ${cert.studentName}`,
                            });
                            showToast(`Certificate ${next}.`, 'success');
                          }}
                          className={`min-h-[34px] rounded-lg px-3 text-xs font-bold ${
                            cert.status === 'revoked'
                              ? 'bg-emerald-800 text-white'
                              : 'border border-rose-300 bg-rose-50 text-rose-800'
                          }`}
                        >
                          {cert.status === 'revoked' ? 'Restore' : 'Revoke'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteCertificateRecord(cert.id);
                            await logAdminAuditAction({
                              actorUid: firebaseUser.uid,
                              actorName: profile?.fullName || 'Super Owner',
                              actorEmail: firebaseUser.email || CONTACT_ADMIN_EMAIL,
                              actorRole: 'owner',
                              action: 'delete_certificate',
                              targetType: 'certificate',
                              targetId: cert.id,
                              summary: `Deleted certificate ${cert.id} (${cert.studentName})`,
                            });
                            showToast('Certificate record deleted.', 'success');
                          }}
                          className="min-h-[34px] rounded-lg bg-rose-700 px-2.5 text-xs font-bold text-white"
                          title="Delete Certificate"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
          <CertificateModal
            certificate={previewCertModal}
            onClose={() => setPreviewCertModal(null)}
          />
        </div>
      )}

      {/* OWNER TAB: Administrative Audit Logs & App Review Box */}
      {activeTab === 'audit' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Administrative Audit Logs */}
          <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900">
                Administrative Audit Logs ({auditLogs.length})
              </h3>
              <p className="text-xs text-slate-500">
                Immutable activity trail across Super Owner and appointed admins.
              </p>
            </div>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                No administrative audit entries recorded yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto pr-1">
                {auditLogs.map((log) => (
                  <li key={log.id} className="py-3 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {log.actorName}{' '}
                        <span
                          className={`ml-1 rounded px-1.5 py-0.5 text-[10px] uppercase ${
                            log.actorRole === 'owner'
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-emerald-100 text-emerald-900'
                          }`}
                        >
                          {log.actorRole}
                        </span>
                      </span>
                      <span className="font-mono-tabular text-[11px] text-slate-500">
                        {formatTimestampWithTime(log.createdAt)}
                      </span>
                    </div>
                    <p className="text-slate-700">{log.summary}</p>
                    <p className="text-[11px] font-mono-tabular text-slate-400">
                      {log.action} · {log.targetType}/{log.targetId}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Persistent App Review & Improvement Box */}
          <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                <MessageSquarePlus className="w-5 h-5 text-emerald-800" />
                Owner App Review &amp; Improvement Box
              </h3>
              <p className="text-xs text-slate-500">
                Track Owner enhancement notes and review suggestions sent by appointed admins.
              </p>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!revBoxTitle.trim() || !revBoxDetails.trim()) return;
                await submitOwnerAppReview({
                  authorUid: firebaseUser.uid,
                  authorName: profile?.fullName || 'Super Owner',
                  authorRole: 'owner',
                  category: revBoxCategory,
                  priority: revBoxPriority,
                  title: revBoxTitle.trim(),
                  details: revBoxDetails.trim(),
                });
                setRevBoxTitle('');
                setRevBoxDetails('');
                showToast('App review note saved.', 'success');
              }}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
            >
              <input
                type="text"
                required
                maxLength={160}
                value={revBoxTitle}
                onChange={(e) => setRevBoxTitle(e.target.value)}
                placeholder="Improvement or review title *"
                className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs sm:text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={revBoxCategory}
                  onChange={(e) =>
                    setRevBoxCategory(e.target.value as OwnerAppReview['category'])
                  }
                  className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                >
                  <option value="Feature Request">Feature Request</option>
                  <option value="UI / UX">UI / UX Enhancement</option>
                  <option value="Performance">Performance &amp; Speed</option>
                  <option value="Moderation">Moderation Policy</option>
                  <option value="Bug Report">Bug / Issue Report</option>
                </select>
                <select
                  value={revBoxPriority}
                  onChange={(e) =>
                    setRevBoxPriority(e.target.value as OwnerAppReview['priority'])
                  }
                  className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                >
                  <option value="normal">Normal Priority</option>
                  <option value="high">High Priority</option>
                  <option value="urgent">Urgent Priority</option>
                </select>
              </div>
              <textarea
                rows={2}
                required
                maxLength={2500}
                value={revBoxDetails}
                onChange={(e) => setRevBoxDetails(e.target.value)}
                placeholder="Describe planned enhancement or operational feedback..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm"
              />
              <button
                type="submit"
                className="min-h-[38px] rounded-xl bg-emerald-900 px-4 text-xs font-bold text-white hover:bg-emerald-950"
              >
                Add to Review Box
              </button>
            </form>

            <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
              {appReviews.map((rev) => (
                <div
                  key={rev.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{rev.title}</span>
                    <span className="rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-900">
                      {rev.status} · {rev.priority}
                    </span>
                  </div>
                  <p className="text-slate-600">{rev.details}</p>
                  <p className="text-[11px] text-slate-400">
                    By {rev.authorName} ({rev.authorRole})
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={ownerNoteDrafts[rev.id] ?? rev.ownerNote ?? ''}
                      onChange={(e) =>
                        setOwnerNoteDrafts((d) => ({ ...d, [rev.id]: e.target.value }))
                      }
                      placeholder="Owner decision note..."
                      className="flex-1 min-h-[32px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                    />
                    <select
                      value={rev.status}
                      onChange={async (e) => {
                        await updateOwnerAppReview({
                          reviewId: rev.id,
                          status: e.target.value as OwnerAppReview['status'],
                          ownerNote: ownerNoteDrafts[rev.id] ?? rev.ownerNote,
                        });
                        showToast('Review status updated.', 'success');
                      }}
                      className="min-h-[32px] rounded-lg border border-slate-300 bg-white px-2 text-xs"
                    >
                      <option value="open">Open</option>
                      <option value="planned">Planned</option>
                      <option value="completed">Completed</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => void deleteOwnerAppReview(rev.id)}
                      className="min-h-[32px] rounded-lg bg-rose-700 px-2.5 text-xs font-bold text-white"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Review & Edit Student Contribution Modal */}
      {reviewingItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Review &amp; Edit Student Contribution
                </h3>
                <p className="text-xs text-slate-500">
                  Submitted by {reviewingItem.submittedByName} · Source:{' '}
                  {reviewingItem.uploadSource === 'link'
                    ? 'Cloud Link'
                    : reviewingItem.uploadSource === 'notes'
                    ? 'Study Notes'
                    : 'PDF File'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewingItem(null)}
                aria-label="Close review modal"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleApproveReview} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Title *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.book.titleMax}
                    value={revTitle}
                    onChange={(e) => setRevTitle(e.target.value)}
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
                    value={revSubject}
                    onChange={(e) => setRevSubject(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Category *
                  </label>
                  <select
                    value={revCategory}
                    onChange={(e) => setRevCategory(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {!categories.some((c) => c.name === revCategory) && revCategory && (
                      <option value={revCategory}>{revCategory}</option>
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
                    value={revType}
                    onChange={(e) => setRevType(e.target.value as ResourceType)}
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

              {reviewingItem.uploadSource === 'link' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Google Drive or PDF URL *
                  </label>
                  <input
                    type="url"
                    required
                    maxLength={FIELD_LIMITS.book.urlMax}
                    value={revPdfUrl}
                    onChange={(e) => setRevPdfUrl(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}

              {reviewingItem.uploadSource === 'notes' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Study Notes Content *
                  </label>
                  <textarea
                    rows={6}
                    required
                    maxLength={FIELD_LIMITS.book.textContentMax}
                    value={revTextContent}
                    onChange={(e) => setRevTextContent(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.book.descriptionMax}
                  value={revDescription}
                  onChange={(e) => setRevDescription(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Search Keywords
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.book.keywordsMax}
                  value={revKeywords}
                  onChange={(e) => setRevKeywords(e.target.value)}
                  placeholder="Optional search keywords..."
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <CoverImagePicker
                coverUrl={revCoverImageUrl}
                onChangeCoverUrl={setRevCoverImageUrl}
                title={revTitle}
                subject={revSubject}
                category={revCategory}
                resourceType={revType}
                label="Cover Image (optional · add before publishing)"
              />

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Note for Student (optional on approval, helpful if declining)
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.contribution.adminNoteMax}
                  value={revAdminNote}
                  onChange={(e) => setRevAdminNote(e.target.value)}
                  placeholder="e.g., Verified and published to Biology notes."
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={revFeatured}
                  onChange={(e) => setRevFeatured(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-700"
                />
                Feature on Student Homepage
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPreviewBook(mapContributionToPreviewBook(reviewingItem))}
                  className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Eye className="w-4 h-4" />
                  Preview Original
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={decidingBusy}
                    onClick={handleRejectReview}
                    className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
                  >
                    <XCircle className="w-4 h-4" />
                    Decline
                  </button>
                  <button
                    type="submit"
                    disabled={decidingBusy}
                    className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {decidingBusy ? 'Publishing...' : 'Approve & Publish'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Preview Contribution Reader Modal */}
      {previewBook && (
        <Suspense fallback={null}>
          <PdfReaderModal
            book={previewBook}
            onClose={() => setPreviewBook(null)}
            onDownload={handlePreviewDownload}
          />
        </Suspense>
      )}

      {/* Rename Category Modal */}
      {editingCat && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Rename Category
              </h3>
              <button
                type="button"
                onClick={() => setEditingCat(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCategoryEdit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Category Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.category.nameMax}
                  value={editCatName}
                  onChange={(e) => setEditCatName(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.category.descriptionMax}
                  value={editCatDesc}
                  onChange={(e) => setEditCatDesc(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditingCat(null)}
                  className="min-h-[40px] rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCat}
                  className="min-h-[40px] rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
