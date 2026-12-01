import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  BookOpen,
  ClipboardList,
  Download,
  FileCheck2,
  Flag,
  FolderOpen,
  GraduationCap,
  Layers,
  LifeBuoy,
  Megaphone,
  MessageSquarePlus,
  Radio,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationContext';
import { usePresence } from '../contexts/PresenceContext';
import { useToast } from '../contexts/ToastContext';
import {
  downloadCertificatePdf,
  subscribeAllCertificatesForAdmin,
  updateCertificateStatus,
} from '../lib/certificateService';
import { subscribeLiveVoiceLectures } from '../lib/callAndLectureService';
import {
  deleteCommunityPost,
  deleteCommunityReport,
  subscribeCommunityPosts,
  subscribeCommunityProfiles,
  subscribeReportsForAdmin,
  togglePinCommunityPost,
  updateReportStatus,
  adminDeleteReportedContent,
} from '../lib/communityService';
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
  deleteContribution,
  rejectContribution,
  subscribeActivityForAdmin,
  subscribeAllContributionsForAdmin,
  subscribeContributors,
  subscribeUsersForAdmin,
} from '../lib/libraryService';
import {
  deleteExamLeaderboardOverride,
  logAdminAuditAction,
  saveExamLeaderboardOverride,
  submitOwnerAppReview,
  subscribeLeaderboardOverrides,
} from '../lib/rbacService';
import {
  ADMIN_PERMISSION_DEFINITIONS,
  formatTimestamp,
  formatTimestampWithTime,
} from '../lib/validation';
import type {
  ActivityLog,
  AdminPermissionKey,
  AnnouncementItem,
  AppView,
  BookResource,
  CategoryItem,
  CommunityPost,
  CommunityProfile,
  CommunityReport,
  ContributionItem,
  ContributorBadge,
  ExamCertificate,
  ExamLeaderboardOverride,
  LiveVoiceLecture,
  MdcatExam,
  MdcatExamAttempt,
  MdcatShortItem,
  OwnerAppReview,
  ReportStatus,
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
import { AnnouncementStudioPanel } from './AnnouncementStudioPanel';
import { BrandLogo } from './BrandMark';
import { CertificateModal } from './CertificateModal';
import { PortalNotificationCenter } from './PortalNotificationCenter';

interface AppointedAdminPortalProps {
  books: BookResource[];
  categories: CategoryItem[];
  announcements: AnnouncementItem[];
  onNavigate: (view: AppView) => void;
}

type AdminPortalTab =
  | 'students'
  | 'statuses'
  | 'posts'
  | 'exams'
  | 'learning-admin'
  | 'merit-lists'
  | 'library'
  | 'announcements'
  | 'calling-privacy'
  | 'certificates'
  | 'analytics'
  | 'reviewbox';

export function AppointedAdminPortal({
  books,
  categories,
  announcements,
  onNavigate,
}: AppointedAdminPortalProps) {
  const { firebaseUser, isOwner, adminRecord, hasPermission, profile } = useAuth();
  const { pendingAdminSection, consumePendingAdminSection } = useNotifications();
  const { getPresenceInfo } = usePresence();
  const { showToast } = useToast();

  const canManageStudents = hasPermission('manageStudents');
  const canViewProfiles = hasPermission('viewStudentProfiles') || canManageStudents;
  const canPublishGlobalStatuses = hasPermission('publishGlobalStatuses');
  const canModerateStatuses = hasPermission('moderateStatuses');
  const canViewStatusAnalytics = hasPermission('viewStatusAnalytics');
  const canManageStatusComments = hasPermission('manageStatusComments');
  const canManageStudentPosts = hasPermission('manageStudentPosts');
  const canManageShortVideos = hasPermission('manageShortVideos');
  const canModerateExternalLinks = hasPermission('moderateExternalLinks');
  const canManageLibrary = hasPermission('manageLibrary');
  const canManageMockTests = hasPermission('manageMockTests');
  const canManageFlashcards = hasPermission('manageFlashcards');
  const canManageDoubts = hasPermission('manageDoubts') || hasPermission('moderateReports');
  const canViewTestResults = hasPermission('viewTestResults') || canManageMockTests;
  const canManageLeaderboards = hasPermission('manageLeaderboards');
  const canManageCertificates = hasPermission('manageCertificates');
  const canManageAnnouncements = hasPermission('manageAnnouncements');
  const canViewAnalytics = hasPermission('viewAnalytics');
  const canManageReports = hasPermission('moderateReports');
  const canManageProfileVisibility = hasPermission('manageProfileVisibility');
  const canHostVoiceLectures = hasPermission('hostVoiceLectures');
  const canManageMeritLists = hasPermission('manageMeritLists');

  const availableTabs = useMemo(() => {
    const tabs: { id: AdminPortalTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [];
    if (canManageStudents || canViewProfiles) {
      tabs.push({ id: 'students', label: 'Students & Profiles', icon: Users });
    }
    if (
      canPublishGlobalStatuses ||
      canModerateStatuses ||
      canViewStatusAnalytics ||
      canManageStatusComments ||
      canManageShortVideos ||
      canManageReports
    ) {
      tabs.push({ id: 'statuses', label: 'Statuses, Shorts & Support', icon: LifeBuoy });
    }
    if (canManageStudentPosts || canModerateExternalLinks || canManageReports) {
      tabs.push({ id: 'posts', label: 'Posts & Moderation', icon: Flag });
    }
    if (canManageMockTests || canViewTestResults) {
      tabs.push({ id: 'exams', label: 'Mock Exams & Results', icon: FileCheck2 });
    }
    if (canManageFlashcards || canManageMockTests || canManageDoubts || canViewAnalytics) {
      tabs.push({ id: 'learning-admin', label: 'Flashcards, Drills & Doubts', icon: Layers });
    }
    if (canManageMeritLists) {
      tabs.push({ id: 'merit-lists', label: 'AI Merit List Studio', icon: GraduationCap });
    }
    if (canManageLibrary) {
      tabs.push({ id: 'library', label: 'Library & Contributions', icon: BookOpen });
    }
    if (canManageAnnouncements) {
      tabs.push({ id: 'announcements', label: 'Announcements', icon: Megaphone });
    }
    if (canManageProfileVisibility || canHostVoiceLectures) {
      tabs.push({ id: 'calling-privacy', label: 'Lectures & Profile Privacy', icon: Radio });
    }
    if (canManageLeaderboards || canManageCertificates) {
      tabs.push({ id: 'certificates', label: 'Leaderboards & Certificates', icon: Award });
    }
    if (canViewAnalytics) {
      tabs.push({ id: 'analytics', label: 'Platform Analytics', icon: BarChart3 });
    }
    tabs.push({ id: 'reviewbox', label: 'Send App Review to Owner', icon: MessageSquarePlus });
    return tabs;
  }, [
    canManageStudents,
    canViewProfiles,
    canPublishGlobalStatuses,
    canModerateStatuses,
    canViewStatusAnalytics,
    canManageStatusComments,
    canManageShortVideos,
    canManageReports,
    canManageStudentPosts,
    canModerateExternalLinks,
    canManageMockTests,
    canManageFlashcards,
    canManageDoubts,
    canViewTestResults,
    canManageMeritLists,
    canManageLibrary,
    canManageAnnouncements,
    canManageProfileVisibility,
    canHostVoiceLectures,
    canManageLeaderboards,
    canManageCertificates,
    canViewAnalytics,
  ]);

  const [activeTab, setActiveTab] = useState<AdminPortalTab>('reviewbox');
  const [ecosystemSubTab, setEcosystemSubTab] = useState<EcosystemSubTab | null>(null);
  const [learningAdminSubTab, setLearningAdminSubTab] = useState<AdminLearningSubTab | undefined>(
    undefined
  );

  useEffect(() => {
    if (availableTabs.length > 0 && !availableTabs.some((t) => t.id === activeTab)) {
      setActiveTab(availableTabs[0].id);
    }
  }, [availableTabs, activeTab]);

  // Subscribed datasets based on permissions
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [reports, setReports] = useState<CommunityReport[]>([]);
  const [contributions, setContributions] = useState<ContributionItem[]>([]);
  const [contributors, setContributors] = useState<ContributorBadge[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [certificates, setCertificates] = useState<ExamCertificate[]>([]);
  const [previewCert, setPreviewCert] = useState<ExamCertificate | null>(null);
  const [examsList, setExamsList] = useState<MdcatExam[]>([]);
  const [attempts, setAttempts] = useState<MdcatExamAttempt[]>([]);
  const [overrides, setOverrides] = useState<ExamLeaderboardOverride[]>([]);
  const [shortsQueue, setShortsQueue] = useState<MdcatShortItem[]>([]);
  const [ticketsQueue, setTicketsQueue] = useState<SupportTicket[]>([]);
  const [safetyQueue, setSafetyQueue] = useState<SafetyAlertItem[]>([]);
  const [communityProfiles, setCommunityProfiles] = useState<CommunityProfile[]>([]);
  const [voiceLectures, setVoiceLectures] = useState<LiveVoiceLecture[]>([]);

  // Leaderboard override quick form
  const [lbExamId, setLbExamId] = useState('__global__');
  const [lbStudentUid, setLbStudentUid] = useState('');
  const [lbHidden, setLbHidden] = useState(true);
  const [lbCustomName, setLbCustomName] = useState('');

  // App review box form
  const [revTitle, setRevTitle] = useState('');
  const [revCategory, setRevCategory] = useState<OwnerAppReview['category']>('Feature Request');
  const [revPriority, setRevPriority] = useState<OwnerAppReview['priority']>('normal');
  const [revDetails, setRevDetails] = useState('');

  useEffect(() => {
    if (!firebaseUser || isOwner || adminRecord?.status !== 'active') return;
    const unsubs: (() => void)[] = [];
    if (canManageStudents || canViewProfiles || canViewAnalytics) {
      unsubs.push(subscribeUsersForAdmin(setUsers));
    }
    if (canManageStudentPosts || canModerateExternalLinks || canManageReports) {
      unsubs.push(subscribeCommunityPosts(60, setPosts));
      unsubs.push(subscribeReportsForAdmin(setReports));
    }
    if (canManageReports) {
      unsubs.push(subscribeAllSupportTicketsForAdmin(setTicketsQueue));
      unsubs.push(subscribeSafetyAlertsForAdmin(setSafetyQueue));
    }
    if (canManageShortVideos) {
      unsubs.push(subscribeAllShortsForAdmin(setShortsQueue));
    }
    if (canManageLibrary) {
      unsubs.push(subscribeAllContributionsForAdmin(setContributions));
      unsubs.push(subscribeContributors(setContributors));
    }
    if (canViewAnalytics) {
      unsubs.push(subscribeActivityForAdmin(setActivityLogs));
    }
    if (canManageCertificates) {
      unsubs.push(subscribeAllCertificatesForAdmin(setCertificates));
    }
    if (canManageLeaderboards || canViewTestResults || canManageAnnouncements) {
      unsubs.push(subscribeExams(true, setExamsList));
    }
    if (canManageLeaderboards || canViewTestResults) {
      unsubs.push(subscribeAllExamAttempts(setAttempts));
      unsubs.push(subscribeLeaderboardOverrides(setOverrides));
    }
    if (canManageProfileVisibility || canHostVoiceLectures) {
      unsubs.push(subscribeCommunityProfiles(setCommunityProfiles));
      unsubs.push(subscribeLiveVoiceLectures(setVoiceLectures));
    }
    return () => unsubs.forEach((u) => u());
  }, [
    firebaseUser,
    isOwner,
    adminRecord?.status,
    canManageStudents,
    canViewProfiles,
    canViewAnalytics,
    canManageStudentPosts,
    canModerateExternalLinks,
    canManageReports,
    canManageShortVideos,
    canManageLibrary,
    canManageCertificates,
    canManageLeaderboards,
    canViewTestResults,
    canManageAnnouncements,
    canManageProfileVisibility,
    canHostVoiceLectures,
  ]);

  const jumpToPortalSection = React.useCallback(
    (sectionId: string) => {
      if (sectionId.startsWith('ecosystem:')) {
        const sub = sectionId.split(':')[1] as EcosystemSubTab;
        if (availableTabs.some((t) => t.id === 'statuses')) {
          setEcosystemSubTab(sub);
          setActiveTab('statuses');
        }
        return;
      }
      if (sectionId.startsWith('learning-admin:')) {
        const sub = sectionId.split(':')[1] as AdminLearningSubTab;
        if (availableTabs.some((t) => t.id === 'learning-admin')) {
          setLearningAdminSubTab(sub);
          setActiveTab('learning-admin');
        }
        return;
      }
      if (sectionId === 'contributions' && availableTabs.some((t) => t.id === 'library')) {
        setActiveTab('library');
        return;
      }
      if (sectionId === 'moderation' && availableTabs.some((t) => t.id === 'posts')) {
        setActiveTab('posts');
        return;
      }
      if (availableTabs.some((t) => t.id === sectionId)) {
        setActiveTab(sectionId as AdminPortalTab);
      }
    },
    [availableTabs]
  );

  useEffect(() => {
    if (!pendingAdminSection) return;
    jumpToPortalSection(pendingAdminSection);
    consumePendingAdminSection();
  }, [pendingAdminSection, jumpToPortalSection, consumePendingAdminSection]);

  if (!firebaseUser || isOwner || !adminRecord || adminRecord.status !== 'active') {
    return (
      <section className="max-w-xl mx-auto px-4 py-16">
        <div className="rounded-2xl border border-amber-200 bg-white p-8 text-center space-y-4 shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7 text-amber-600" />
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Appointed Admin Access Unavailable
          </h1>
          <p className="text-sm text-slate-600">
            This portal is visible only to active administrators explicitly appointed by the Owner.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('student')}
            className="min-h-[44px] inline-flex items-center rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white"
          >
            Return to Student Portal
          </button>
        </div>
      </section>
    );
  }

  const enabledPermissions = ADMIN_PERMISSION_DEFINITIONS.filter((p) =>
    hasPermission(p.key as AdminPermissionKey)
  );

  const ecosystemSubTabs: EcosystemSubTab[] = [];
  if (canManageReports) ecosystemSubTabs.push('tickets', 'safety');
  if (canManageShortVideos) ecosystemSubTabs.push('shorts', 'videos');
  if (
    canPublishGlobalStatuses ||
    canModerateStatuses ||
    canViewStatusAnalytics ||
    canManageStatusComments
  ) {
    ecosystemSubTabs.push('statuses');
  }

  const recordAudit = (action: string, targetType: string, targetId: string, summary: string) => {
    void logAdminAuditAction({
      actorUid: firebaseUser.uid,
      actorName: profile?.fullName || adminRecord.displayName,
      actorEmail: firebaseUser.email || adminRecord.email,
      actorRole: 'admin',
      action,
      targetType,
      targetId,
      summary,
    });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-8">
      {/* Appointed Admin Portal Header */}
      <section className="rounded-3xl bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-900 text-white p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <BrandLogo size="md" />
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-200">
              <ShieldCheck className="w-4 h-4 text-amber-300" />
              <span>APPOINTED ADMIN PORTAL · {adminRecord.roleLabel.toUpperCase()}</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
              Welcome, {adminRecord.displayName}
            </h1>
            <p className="text-xs sm:text-sm text-emerald-100/80 mt-0.5">
              Owner-delegated workspace · {enabledPermissions.length} active permission
              {enabledPermissions.length === 1 ? '' : 's'} enabled
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('community')}
            className="min-h-[42px] rounded-xl bg-emerald-500 px-4 py-2 text-xs sm:text-sm font-bold text-emerald-950 hover:bg-emerald-400"
          >
            Student Community
          </button>
          <button
            type="button"
            onClick={() => onNavigate('student')}
            className="min-h-[42px] rounded-xl bg-white/15 border border-white/25 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-white/25"
          >
            Student Library
          </button>
        </div>
      </section>

      {/* Active Permissions Strip */}
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-emerald-950 mr-1">Your Assigned Powers:</span>
        {enabledPermissions.length === 0 ? (
          <span className="text-xs text-slate-600">
            No functional permissions enabled yet. Contact the Owner if you need specific access.
          </span>
        ) : (
          enabledPermissions.map((p) => (
            <span
              key={p.key}
              className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-900"
            >
              {p.label}
            </span>
          ))
        )}
      </section>

      {/* Appointed Admin Portal Real-Time Notification Center */}
      <PortalNotificationCenter
        pendingContributionsCount={
          canManageLibrary ? contributions.filter((c) => c.status === 'pending').length : 0
        }
        pendingShortsCount={
          canManageShortVideos ? shortsQueue.filter((s) => s.status === 'pending').length : 0
        }
        openReportsCount={
          canManageReports ? reports.filter((r) => r.status === 'open').length : 0
        }
        openTicketsCount={
          canManageReports
            ? ticketsQueue.filter((t) => t.status === 'New' || t.status === 'Under Review').length
            : 0
        }
        openSafetyCount={
          canManageReports ? safetyQueue.filter((a) => a.status === 'open').length : 0
        }
        onJumpToSection={jumpToPortalSection}
      />

      {/* Dynamic Permission-Filtered Tabs */}
      <nav className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200">
        {availableTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                active
                  ? 'border-emerald-800 text-emerald-950 bg-emerald-50/70 rounded-t-xl'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* TAB: Students & Profiles */}
      {activeTab === 'students' && (canManageStudents || canViewProfiles) && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Registered Students &amp; Live Presence ({users.length})
          </h2>
          <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
            {users.map((u) => {
              const p = getPresenceInfo(u.uid);
              return (
                <div key={u.uid} className="py-3 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          p.online ? 'bg-emerald-500' : 'bg-slate-300'
                        }`}
                      />
                      <p className="font-semibold text-slate-900 truncate">{u.fullName}</p>
                    </div>
                    <p className="text-xs text-slate-500 pl-4 truncate">{u.email}</p>
                  </div>
                  <div className="text-right text-xs shrink-0">
                    <p className={p.online ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                      {p.online ? `Online${p.area ? ` · ${p.area}` : ''}` : p.label}
                    </p>
                    <p className="text-[11px] font-mono-tabular text-slate-400">
                      Joined {formatTimestamp(u.createdAt)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB: Statuses, Shorts & Support */}
      {activeTab === 'statuses' && ecosystemSubTabs.length > 0 && (
        <AdminEcosystemPanel
          allowedSubTabs={ecosystemSubTabs}
          initialSubTab={ecosystemSubTab}
          canPublishGlobalStatus={canPublishGlobalStatuses}
          canModerateStatuses={canModerateStatuses}
          canViewStatusAnalytics={canViewStatusAnalytics}
        />
      )}

      {/* TAB: Posts, External Links & Reports Moderation */}
      {activeTab === 'posts' && (
        <div className="space-y-6">
          {canManageReports && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Community Reports ({reports.filter((r) => r.status === 'open').length} open)
              </h2>
              {reports.length === 0 ? (
                <p className="text-xs text-slate-500">No reports filed.</p>
              ) : (
                <div className="space-y-3">
                  {reports.slice(0, 30).map((rep) => (
                    <div
                      key={rep.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1 text-xs">
                        <p className="font-bold text-slate-900">
                          [{rep.targetType.toUpperCase()}] {rep.reason} · {rep.status}
                        </p>
                        <p className="text-slate-700 break-words">{rep.targetPreview}</p>
                      </div>
                      <div className="flex flex-wrap gap-2 shrink-0">
                        {rep.status === 'open' && (
                          <>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await updateReportStatus(rep.id, 'dismissed' as ReportStatus);
                                  recordAudit('dismiss_report', 'report', rep.id, `Dismissed report: ${rep.reason}`);
                                  showToast('Report dismissed.', 'success');
                                } catch (err) {
                                  showToast('Dismiss failed', 'error', err instanceof Error ? err.message : undefined);
                                }
                              }}
                              className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold"
                            >
                              Dismiss
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await adminDeleteReportedContent(rep);
                                  recordAudit('delete_reported_content', rep.targetType, rep.targetId, `Deleted reported ${rep.targetType}`);
                                  showToast('Reported content removed.', 'success');
                                } catch (err) {
                                  showToast('Removal failed', 'error', err instanceof Error ? err.message : undefined);
                                }
                              }}
                              className="min-h-[34px] rounded-lg bg-rose-700 px-3 text-xs font-bold text-white"
                            >
                              Remove Content
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await deleteCommunityReport(rep.id);
                              recordAudit('delete_report', 'report', rep.id, `Deleted report: ${rep.reason}`);
                              showToast('Report deleted.', 'success');
                            } catch (err) {
                              showToast('Delete failed', 'error', err instanceof Error ? err.message : undefined);
                            }
                          }}
                          className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-800 hover:bg-rose-100"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {(canManageStudentPosts || canModerateExternalLinks) && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Student Community Posts &amp; Links ({posts.length})
              </h2>
              <div className="space-y-2.5 max-h-[500px] overflow-y-auto pr-1">
                {posts.map((post) => (
                  <div
                    key={post.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1 text-xs">
                      <p className="font-bold text-slate-900">
                        {post.authorName} · {post.subject}
                        {post.externalVideoUrl ? ' · External Link Attached' : ''}
                      </p>
                      <p className="text-slate-700 line-clamp-2">
                        {post.title || post.body || post.attachmentName || 'Post'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await togglePinCommunityPost(post);
                          recordAudit('toggle_pin_post', 'post', post.id, `Toggled pin on post by ${post.authorName}`);
                        }}
                        className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold"
                      >
                        {post.pinned ? 'Unpin' : 'Pin'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteCommunityPost(post);
                          recordAudit('delete_post', 'post', post.id, `Deleted community post by ${post.authorName}`);
                          showToast('Post deleted.', 'success');
                        }}
                        className="min-h-[34px] rounded-lg bg-rose-700 px-3 text-xs font-bold text-white"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB: Mock Exams & Test Results */}
      {activeTab === 'exams' && (
        <div className="space-y-6">
          {canManageMockTests && <AdminExamStudio />}
          {!canManageMockTests && canViewTestResults && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Student Test Results ({attempts.length})
              </h2>
              <div className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto">
                {attempts.map((a) => (
                  <div key={a.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-slate-900">{a.studentName}</p>
                      <p className="text-slate-500">{a.examTitle}</p>
                    </div>
                    <span className="font-mono-tabular font-bold text-emerald-900">
                      {a.scoreOutOfTotal}/{a.totalQuestions} ({a.percentage}%)
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB: Flashcards, Practice Drills & Student Doubts */}
      {activeTab === 'learning-admin' && (
        <AdminLearningManager
          canManageFlashcards={canManageFlashcards}
          canManagePracticeMcqs={canManageMockTests}
          canManageDoubts={canManageDoubts}
          canViewAnalytics={canViewAnalytics}
          initialSubTab={learningAdminSubTab}
          onAudit={recordAudit}
        />
      )}

      {/* TAB: AI Merit List Converter Studio */}
      {activeTab === 'merit-lists' && canManageMeritLists && (
        <AdminMeritListStudio
          isOwner={false}
          actorUid={firebaseUser.uid}
          actorName={profile?.fullName || adminRecord.displayName}
          onNavigate={onNavigate}
        />
      )}

      {/* TAB: Library & Contributions */}
      {activeTab === 'library' && canManageLibrary && (
        <div className="space-y-6">
          <AdminBookManager books={books} categories={categories} />
          <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Pending Student Contributions (
              {contributions.filter((c) => c.status === 'pending').length})
            </h2>
            {contributions
              .filter((c) => c.status === 'pending')
              .map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 text-xs space-y-1">
                    <p className="font-bold text-slate-900">{c.title}</p>
                    <p className="text-slate-600">
                      By {c.submittedByName} · {c.subject} · {c.category}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const prevCount =
                            contributors.find((cb) => cb.uid === c.submittedBy)?.approvedCount ?? 0;
                          await approveContribution({
                            contribution: c,
                            editedTitle: c.title,
                            editedSubject: c.subject,
                            editedCategory: c.category,
                            editedType: c.resourceType,
                            editedDescription: c.description || '',
                            editedKeywords: c.keywords || '',
                            editedPdfUrl: c.pdfUrl || '',
                            editedTextContent: c.textContent || '',
                            coverImageUrl: '',
                            featured: false,
                            adminNote: 'Approved by appointed admin',
                            adminUid: firebaseUser.uid,
                            knownApprovedCount: prevCount,
                          });
                          recordAudit('approve_contribution', 'contribution', c.id, `Approved contribution "${c.title}"`);
                          showToast('Contribution approved.', 'success');
                        } catch (err) {
                          showToast('Approve failed', 'error', err instanceof Error ? err.message : undefined);
                        }
                      }}
                      className="min-h-[34px] rounded-lg bg-emerald-800 px-3 text-xs font-bold text-white"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await rejectContribution(c, 'Declined by appointed admin');
                          recordAudit('reject_contribution', 'contribution', c.id, `Declined contribution "${c.title}"`);
                          showToast('Contribution declined.', 'info');
                        } catch (err) {
                          showToast('Decline failed', 'error', err instanceof Error ? err.message : undefined);
                        }
                      }}
                      className="min-h-[34px] rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-900"
                    >
                      Decline
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await deleteContribution(c);
                          recordAudit('delete_contribution', 'contribution', c.id, `Deleted contribution "${c.title}"`);
                          showToast('Contribution deleted from queue.', 'success');
                        } catch (err) {
                          showToast('Delete failed', 'error', err instanceof Error ? err.message : undefined);
                        }
                      }}
                      className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-800 hover:bg-rose-100"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              ))}
          </section>
        </div>
      )}

      {/* TAB: Announcements */}
      {activeTab === 'announcements' && canManageAnnouncements && (
        <AnnouncementStudioPanel
          books={books}
          exams={examsList}
          announcements={announcements}
          actorUid={firebaseUser.uid}
          canDelete={canManageAnnouncements}
          onAudit={(action, targetId, summary) => {
            recordAudit(action, 'announcement', targetId, summary);
          }}
        />
      )}

      {/* TAB: Live Voice Lectures & Profile Visibility (Calling pairs remain Owner-only) */}
      {activeTab === 'calling-privacy' &&
        (canManageProfileVisibility || canHostVoiceLectures) && (
          <AdminCallingPrivacyPanel
            actorUid={firebaseUser.uid}
            actorName={profile?.fullName || adminRecord.displayName}
            canManageProfileVisibility={canManageProfileVisibility}
            canManageCallPermissions={false}
            canHostVoiceLectures={canHostVoiceLectures}
            profiles={communityProfiles}
            users={users}
            voiceLectures={voiceLectures}
            onOpenVoiceLecturesView={() => onNavigate('voice-lectures')}
            onAudit={recordAudit}
          />
        )}

      {/* TAB: Leaderboards & Certificates */}
      {activeTab === 'certificates' && (canManageLeaderboards || canManageCertificates) && (
        <div className="space-y-6">
          {canManageLeaderboards && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!lbStudentUid) return;
                  const id = await saveExamLeaderboardOverride({
                    examId: lbExamId,
                    studentUid: lbStudentUid,
                    hiddenFromLeaderboard: lbHidden,
                    customDisplayName: lbCustomName.trim(),
                    updatedByUid: firebaseUser.uid,
                  });
                  recordAudit('leaderboard_override', 'leaderboard', id, `Updated leaderboard visibility for ${lbStudentUid}`);
                  setLbCustomName('');
                  showToast('Leaderboard visibility saved.', 'success');
                }}
                className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 space-y-3 self-start"
              >
                <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-600" />
                  Manage Leaderboard Visibility
                </h3>
                <select
                  value={lbExamId}
                  onChange={(e) => setLbExamId(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                >
                  <option value="__global__">Overall Portal Leaderboard</option>
                  {examsList.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.title}
                    </option>
                  ))}
                </select>
                <select
                  required
                  value={lbStudentUid}
                  onChange={(e) => setLbStudentUid(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                >
                  <option value="">Select student...</option>
                  {computeExamRankings(attempts, overrides, true).map((r) => (
                    <option key={r.studentUid} value={r.studentUid}>
                      {r.studentName} ({r.avgPercentage}%)
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-2 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={lbHidden}
                    onChange={(e) => setLbHidden(e.target.checked)}
                  />
                  Hide from leaderboard (marks preserved)
                </label>
                <input
                  type="text"
                  value={lbCustomName}
                  onChange={(e) => setLbCustomName(e.target.value)}
                  placeholder="Optional custom display name"
                  className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs"
                />
                <button
                  type="submit"
                  className="w-full min-h-[38px] rounded-xl bg-emerald-900 text-xs font-bold text-white"
                >
                  Apply Override
                </button>
              </form>

              <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Active Leaderboard Overrides ({overrides.length})
                </h3>
                {overrides.map((ov) => (
                  <div
                    key={ov.id}
                    className="rounded-xl border border-slate-200 p-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <span>
                      {ov.studentUid} · {ov.examId} · {ov.hiddenFromLeaderboard ? 'Hidden' : 'Shown'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void deleteExamLeaderboardOverride(ov.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-emerald-900 font-bold"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {canManageCertificates && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Issued Certificates ({certificates.length})
              </h3>
              <div className="space-y-2.5 max-h-96 overflow-y-auto">
                {certificates.map((cert) => (
                  <div
                    key={cert.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-bold text-slate-900">
                        {cert.studentName} · {cert.scoreOutOfTotal}/{cert.totalQuestions} (
                        {cert.percentage}%) · {cert.status.toUpperCase()}
                      </p>
                      <p className="text-slate-600">{cert.examTitle}</p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewCert(cert)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold"
                      >
                        Inspect
                      </button>
                      <button
                        type="button"
                        onClick={() => void downloadCertificatePdf(cert)}
                        className="rounded-lg bg-amber-500 px-2.5 py-1 font-bold text-slate-950"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const next = cert.status === 'revoked' ? 'valid' : 'revoked';
                          await updateCertificateStatus({
                            certId: cert.id,
                            status: next,
                            revokedReason: next === 'revoked' ? 'Revoked by administrator' : '',
                          });
                          recordAudit(
                            next === 'revoked' ? 'revoke_certificate' : 'restore_certificate',
                            'certificate',
                            cert.id,
                            `${next} certificate for ${cert.studentName}`
                          );
                        }}
                        className="rounded-lg bg-rose-700 px-2.5 py-1 font-bold text-white"
                      >
                        {cert.status === 'revoked' ? 'Restore' : 'Revoke'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <CertificateModal certificate={previewCert} onClose={() => setPreviewCert(null)} />
            </section>
          )}
        </div>
      )}

      {/* TAB: Platform Analytics */}
      {activeTab === 'analytics' && canViewAnalytics && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Recent Library Activity ({activityLogs.length})
          </h2>
          <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto text-xs">
            {activityLogs.slice(0, 50).map((log) => (
              <div key={log.id} className="py-2.5 flex items-center justify-between gap-2">
                <span>
                  <strong>{log.userName}</strong> · {log.action} · {log.resourceTitle}
                </span>
                <span className="font-mono-tabular text-slate-500">
                  {formatTimestampWithTime(log.timestamp)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB: Send Improvement Review to Owner */}
      {activeTab === 'reviewbox' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!revTitle.trim() || !revDetails.trim()) return;
            await submitOwnerAppReview({
              authorUid: firebaseUser.uid,
              authorName: profile?.fullName || adminRecord.displayName,
              authorRole: 'admin',
              category: revCategory,
              priority: revPriority,
              title: revTitle.trim(),
              details: revDetails.trim(),
            });
            setRevTitle('');
            setRevDetails('');
            showToast('Suggestion sent directly to the Owner Review Box.', 'success');
          }}
          className="max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <h2 className="font-display text-lg font-bold text-slate-900">
            Submit App Feedback or Improvement to Owner
          </h2>
          <input
            type="text"
            required
            maxLength={160}
            value={revTitle}
            onChange={(e) => setRevTitle(e.target.value)}
            placeholder="Subject or improvement title *"
            className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <select
              value={revCategory}
              onChange={(e) => setRevCategory(e.target.value as OwnerAppReview['category'])}
              className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
            >
              <option value="Feature Request">Feature Request</option>
              <option value="UI / UX">UI / UX Enhancement</option>
              <option value="Performance">Performance &amp; Speed</option>
              <option value="Moderation">Moderation Policy</option>
              <option value="Bug Report">Bug / Issue Report</option>
            </select>
            <select
              value={revPriority}
              onChange={(e) => setRevPriority(e.target.value as OwnerAppReview['priority'])}
              className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
            >
              <option value="normal">Normal Priority</option>
              <option value="high">High Priority</option>
              <option value="urgent">Urgent Priority</option>
            </select>
          </div>
          <textarea
            rows={4}
            required
            maxLength={2500}
            value={revDetails}
            onChange={(e) => setRevDetails(e.target.value)}
            placeholder="Write details for the Super Owner..."
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="min-h-[42px] rounded-xl bg-emerald-900 px-5 text-xs font-bold text-white hover:bg-emerald-950"
          >
            Send to Owner Review Box
          </button>
        </form>
      )}
    </div>
  );
}
