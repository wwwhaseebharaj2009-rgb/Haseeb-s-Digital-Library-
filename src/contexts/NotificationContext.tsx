import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  subscribeCommunityPosts,
  subscribeReportsForAdmin,
  subscribeStudyRooms,
  subscribeMyDmThreads,
} from '../lib/communityService';
import { subscribeMyCertificates } from '../lib/certificateService';
import {
  subscribeAllShortsForAdmin,
  subscribeAllSupportTicketsForAdmin,
  subscribeGlobalAdminStatuses,
  subscribeSafetyAlertsForAdmin,
} from '../lib/ecosystemService';
import { subscribeAllContributionsForAdmin } from '../lib/libraryService';
import { subscribeAllDoubtsForAdmin, subscribeMyDoubts } from '../lib/doubtService';
import { subscribeOwnerAppReviews } from '../lib/rbacService';
import { subscribeLiveVoiceLectures } from '../lib/callAndLectureService';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  dismissNotificationBanner,
  getNotificationPermissionStatus,
  getRingtoneForNotificationKind,
  hasSpokenEnglishDailySent,
  isNotificationBannerDismissed,
  isStandalonePWA,
  loadDismissedNotificationIds,
  loadNotificationHistory,
  loadNotificationPreferences,
  markSpokenEnglishDailySent,
  playNotificationChime,
  playRingtone,
  requestDeviceNotificationPermission,
  saveDismissedNotificationIds,
  saveNotificationHistory,
  saveNotificationPreferences,
  saveNotificationPreferencesToCloud,
  sendDeviceNotification,
  subscribeNotificationPreferencesFromCloud,
  vibrateDevice,
  type BrowserNotificationPermission,
} from '../lib/notificationService';
import type {
  AnnouncementItem,
  AppNotification,
  AppView,
  ChatThread,
  CommunityPost,
  CommunityReport,
  ContributionItem,
  ExamCertificate,
  LiveVoiceLecture,
  MdcatShortItem,
  NotificationPreferences,
  OwnerAppReview,
  RingtoneId,
  SafetyAlertItem,
  StudentDoubt,
  StudentStatusItem,
  SupportTicket,
} from '../types/library';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

export interface PendingCommunityTarget {
  tab: 'feed' | 'chat' | 'members';
  threadId?: string;
  targetAuthorUid?: string;
}

interface NotificationContextValue {
  notifications: AppNotification[];
  unreadCount: number;
  permission: BrowserNotificationPermission;
  standalonePWA: boolean;
  preferences: NotificationPreferences;
  bannerDismissed: boolean;
  pendingCommunityTarget: PendingCommunityTarget | null;
  consumePendingCommunityTarget: () => void;
  pendingAdminSection: string | null;
  consumePendingAdminSection: () => void;
  pendingBookId: string | null;
  openPortalBookById: (bookId: string) => void;
  consumePendingBookId: () => void;
  pendingExamId: string | null;
  openPortalExamById: (examId: string) => void;
  consumePendingExamId: () => void;
  setActiveChatContext: (tab: 'feed' | 'chat' | 'members', threadId: string) => void;
  openStudentChatByUid: (authorUid: string) => void;
  requestPhoneAlerts: () => Promise<BrowserNotificationPermission>;
  sendTestNotification: () => Promise<void>;
  dismissPromptBanner: () => void;
  updatePreferences: (patch: Partial<NotificationPreferences>) => void;
  previewRingtone: (ringtoneId: RingtoneId) => void;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  deleteNotification: (id: string) => void;
  clearNotifications: () => void;
  openNotification: (item: AppNotification) => void;
}

const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

interface NotificationProviderProps {
  activeView: AppView;
  announcements: AnnouncementItem[];
  dataLoading: boolean;
  onNavigate: (view: AppView, sectionId?: string) => void;
  children: React.ReactNode;
}

function buildNotificationTargetUrl(item: {
  targetView: AppView;
  targetSectionId?: string;
  targetCommunityTab?: 'feed' | 'chat' | 'members';
  targetThreadId?: string;
}): string {
  const params = new URLSearchParams();
  params.set('notifView', item.targetView);
  if (item.targetSectionId) params.set('notifSection', item.targetSectionId);
  if (item.targetCommunityTab) params.set('notifTab', item.targetCommunityTab);
  if (item.targetThreadId) params.set('notifThread', item.targetThreadId);
  const hash = item.targetView === 'student' ? '' : `#${item.targetView}`;
  return `/?${params.toString()}${hash}`;
}

export function NotificationProvider({
  activeView,
  announcements,
  dataLoading,
  onNavigate,
  children,
}: NotificationProviderProps) {
  const { firebaseUser, isOwner, isAdmin, hasPermission } = useAuth();
  const { showToast } = useToast();

  const uid = firebaseUser?.uid || '';

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [permission, setPermission] = useState<BrowserNotificationPermission>(
    getNotificationPermissionStatus
  );
  const [standalonePWA] = useState<boolean>(isStandalonePWA);
  const [preferences, setPreferences] = useState<NotificationPreferences>({
    ...DEFAULT_NOTIFICATION_PREFERENCES,
  });
  const [bannerDismissed, setBannerDismissed] = useState<boolean>(false);
  const [pendingCommunityTarget, setPendingCommunityTarget] =
    useState<PendingCommunityTarget | null>(null);
  const [pendingAdminSection, setPendingAdminSection] = useState<string | null>(null);
  const [pendingBookId, setPendingBookId] = useState<string | null>(null);
  const [pendingExamId, setPendingExamId] = useState<string | null>(null);

  // Refs to avoid stale closures inside real-time Firestore listeners
  const activeViewRef = useRef<AppView>(activeView);
  activeViewRef.current = activeView;
  const activeTabRef = useRef<'feed' | 'chat' | 'members'>('feed');
  const activeThreadIdRef = useRef<string>('');
  const prefsRef = useRef<NotificationPreferences>(preferences);
  prefsRef.current = preferences;
  const onNavigateRef = useRef(onNavigate);
  onNavigateRef.current = onNavigate;

  // Baseline tracking refs per subscription stream so initial load never floods old alerts
  const annsInitRef = useRef(false);
  const seenAnnIdsRef = useRef<Set<string>>(new Set());
  const dmInitRef = useRef(false);
  const seenDmMsgRef = useRef<Map<string, string>>(new Map());
  const roomInitRef = useRef(false);
  const seenRoomMsgRef = useRef<Map<string, string>>(new Map());
  const postsInitRef = useRef(false);
  const seenPostIdsRef = useRef<Set<string>>(new Set());
  const seenPostReplyRef = useRef<Map<string, string>>(new Map());
  const globalStatusInitRef = useRef(false);
  const seenGlobalStatusIdsRef = useRef<Set<string>>(new Set());
  const certsInitRef = useRef(false);
  const seenCertIdsRef = useRef<Set<string>>(new Set());
  const recentDispatchIdsRef = useRef<Set<string>>(new Set());
  const dismissedIdsRef = useRef<Set<string>>(new Set());

  // Sync browser Notification.permission on focus/visibility changes
  useEffect(() => {
    const syncPermission = () => {
      setPermission(getNotificationPermissionStatus());
    };
    window.addEventListener('focus', syncPermission);
    document.addEventListener('visibilitychange', syncPermission);
    return () => {
      window.removeEventListener('focus', syncPermission);
      document.removeEventListener('visibilitychange', syncPermission);
    };
  }, []);

  // Handle cold-start notification query params (?notifView=...)
  useEffect(() => {
    if (!uid) return;
    const params = new URLSearchParams(window.location.search);
    const notifView = params.get('notifView') as AppView | null;
    if (!notifView) return;

    const notifSection = params.get('notifSection') || undefined;
    const notifTab = params.get('notifTab') as 'feed' | 'chat' | 'members' | null;
    const notifThread = params.get('notifThread') || undefined;

    if (notifView === 'community' && notifTab) {
      setPendingCommunityTarget({ tab: notifTab, threadId: notifThread });
    }
    if (notifView === 'admin' && notifSection) {
      setPendingAdminSection(notifSection);
    }
    onNavigateRef.current(notifView, notifSection);

    const hash = notifView === 'student' ? '' : `#${notifView}`;
    window.history.replaceState(null, '', hash || window.location.pathname);
  }, [uid]);

  // Listen for Service Worker notification click messages (warm PWA / tab focus)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const msg = event.data as {
        type?: string;
        payload?: {
          targetView?: AppView;
          targetSectionId?: string;
          targetCommunityTab?: 'feed' | 'chat' | 'members';
          targetThreadId?: string;
        };
      } | null;

      if (!msg || msg.type !== 'HASEEB_NOTIFICATION_CLICK' || !msg.payload) return;
      const { targetView, targetSectionId, targetCommunityTab, targetThreadId } = msg.payload;
      if (targetView === 'community' && targetCommunityTab) {
        setPendingCommunityTarget({
          tab: targetCommunityTab,
          threadId: targetThreadId,
        });
      }
      if (targetView === 'admin' && targetSectionId) {
        setPendingAdminSection(targetSectionId);
      }
      if (targetView) {
        onNavigateRef.current(targetView, targetSectionId);
      }
    };

    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, []);

  // Reset baselines and load persisted preferences/history when user changes
  useEffect(() => {
    annsInitRef.current = false;
    seenAnnIdsRef.current.clear();
    dmInitRef.current = false;
    seenDmMsgRef.current.clear();
    roomInitRef.current = false;
    seenRoomMsgRef.current.clear();
    postsInitRef.current = false;
    seenPostIdsRef.current.clear();
    seenPostReplyRef.current.clear();
    globalStatusInitRef.current = false;
    seenGlobalStatusIdsRef.current.clear();
    certsInitRef.current = false;
    seenCertIdsRef.current.clear();
    recentDispatchIdsRef.current.clear();

    if (!uid) {
      dismissedIdsRef.current = new Set();
      setNotifications([]);
      setPreferences({ ...DEFAULT_NOTIFICATION_PREFERENCES });
      setBannerDismissed(false);
      return;
    }

    dismissedIdsRef.current = loadDismissedNotificationIds(uid);
    const initialHistory = loadNotificationHistory(uid).filter(
      (n) => !dismissedIdsRef.current.has(n.id)
    );
    setNotifications(initialHistory);
    setPreferences(loadNotificationPreferences(uid));
    setBannerDismissed(isNotificationBannerDismissed(uid));

    const unsubCloudPrefs = subscribeNotificationPreferencesFromCloud(uid, (cloudPrefs) => {
      setPreferences((prev) => {
        const merged = { ...prev, ...cloudPrefs };
        saveNotificationPreferences(uid, merged);
        return merged;
      });
    });
    return () => unsubCloudPrefs();
  }, [uid]);

  const routeToTarget = useCallback(
    (item: {
      targetView: AppView;
      targetSectionId?: string;
      targetCommunityTab?: 'feed' | 'chat' | 'members';
      targetThreadId?: string;
    }) => {
      if (item.targetView === 'community' && item.targetCommunityTab) {
        setPendingCommunityTarget({
          tab: item.targetCommunityTab,
          threadId: item.targetThreadId,
        });
      }
      if (item.targetView === 'admin' && item.targetSectionId) {
        setPendingAdminSection(item.targetSectionId);
      }
      onNavigateRef.current(item.targetView, item.targetSectionId);
    },
    []
  );

  const dispatchNotification = useCallback(
    (entry: Omit<AppNotification, 'createdAt' | 'read'>) => {
      if (!uid) return;
      if (dismissedIdsRef.current.has(entry.id)) return;
      if (recentDispatchIdsRef.current.has(entry.id)) return;
      recentDispatchIdsRef.current.add(entry.id);
      if (recentDispatchIdsRef.current.size > 150) {
        recentDispatchIdsRef.current.clear();
        recentDispatchIdsRef.current.add(entry.id);
      }

      const fullItem: AppNotification = {
        ...entry,
        createdAt: Date.now(),
        read: false,
      };

      setNotifications((prev) => {
        const next = [fullItem, ...prev.filter((n) => n.id !== fullItem.id)].slice(0, 35);
        saveNotificationHistory(uid, next);
        return next;
      });

      const currentPrefs = prefsRef.current;

      if (currentPrefs.soundEnabled) {
        const toneId = getRingtoneForNotificationKind(fullItem.kind, currentPrefs);
        playRingtone(toneId);
      }
      vibrateDevice([120, 60, 120]);

      if (document.visibilityState === 'visible') {
        showToast(fullItem.title, 'info', fullItem.body, {
          actionLabel:
            fullItem.kind === 'dm' || fullItem.kind === 'chat' ? 'Open Chat' : 'View',
          onAction: () => {
            setNotifications((prev) => {
              const next = prev.map((item) =>
                item.id === fullItem.id ? { ...item, read: true } : item
              );
              saveNotificationHistory(uid, next);
              return next;
            });
            routeToTarget(fullItem);
          },
        });
      }

      if (currentPrefs.phoneAlertsEnabled && getNotificationPermissionStatus() === 'granted') {
        const url = buildNotificationTargetUrl(fullItem);
        void sendDeviceNotification({
          title: fullItem.title,
          body: fullItem.body,
          tag: fullItem.id,
          url,
          data: {
            url,
            targetView: fullItem.targetView,
            targetSectionId: fullItem.targetSectionId,
            targetCommunityTab: fullItem.targetCommunityTab,
            targetThreadId: fullItem.targetThreadId,
          },
          onFallbackClick: () => routeToTarget(fullItem),
        });
      }
    },
    [uid, showToast, routeToTarget]
  );

  // 1. Watch Announcements (reusing global subscription from AppShell)
  useEffect(() => {
    if (!uid || dataLoading) return;

    const published = announcements.filter((a) => a.published);
    if (!annsInitRef.current) {
      published.forEach((a) => seenAnnIdsRef.current.add(a.id));
      annsInitRef.current = true;
      return;
    }

    for (const ann of published) {
      if (seenAnnIdsRef.current.has(ann.id)) continue;
      seenAnnIdsRef.current.add(ann.id);

      if (ann.createdBy === uid) continue;
      if (!prefsRef.current.announcementsEnabled) continue;

      const prefix =
        ann.priority === 'urgent'
          ? 'Urgent Announcement'
          : ann.priority === 'important'
          ? 'Important Announcement'
          : 'New Announcement';

      dispatchNotification({
        id: `ann_${ann.id}`,
        kind: 'announcement',
        title: `${prefix}: ${ann.title}`,
        body: ann.description.slice(0, 140) || 'Open announcements to read this update.',
        targetView: 'announcements',
      });
    }
  }, [uid, dataLoading, announcements, dispatchNotification]);

  // 2. Watch Direct Messages across the whole app
  useEffect(() => {
    if (!uid) return;

    const unsubDms = subscribeMyDmThreads(uid, (threads: ChatThread[]) => {
      if (!dmInitRef.current) {
        threads.forEach((t) => {
          if (t.lastMessageId) {
            seenDmMsgRef.current.set(t.id, t.lastMessageId);
          }
        });
        dmInitRef.current = true;
        return;
      }

      for (const thread of threads) {
        if (!thread.lastMessageId) continue;
        const prevMsgId = seenDmMsgRef.current.get(thread.id);
        if (prevMsgId === thread.lastMessageId) continue;
        seenDmMsgRef.current.set(thread.id, thread.lastMessageId);

        if (thread.lastMessageSenderUid === uid) continue;
        if (!prefsRef.current.messagesEnabled) continue;

        const isViewingThisThread =
          document.visibilityState === 'visible' &&
          activeViewRef.current === 'community' &&
          activeTabRef.current === 'chat' &&
          activeThreadIdRef.current === thread.id;

        if (isViewingThisThread) continue;

        const senderName = thread.lastMessageSenderName || 'A student';
        dispatchNotification({
          id: `dm_${thread.id}_${thread.lastMessageId}`,
          kind: 'dm',
          title: `Message from ${senderName}`,
          body: thread.lastMessageText || 'Sent you a direct message',
          senderName,
          targetView: 'community',
          targetCommunityTab: 'chat',
          targetThreadId: thread.id,
        });
      }
    });

    return () => unsubDms();
  }, [uid, dispatchNotification]);

  // 3. Watch Study Room Group Messages across the whole app
  useEffect(() => {
    if (!uid) return;

    const unsubRooms = subscribeStudyRooms((rooms: ChatThread[]) => {
      if (!roomInitRef.current) {
        rooms.forEach((r) => {
          if (r.lastMessageId) {
            seenRoomMsgRef.current.set(r.id, r.lastMessageId);
          }
        });
        roomInitRef.current = true;
        return;
      }

      for (const room of rooms) {
        if (!room.lastMessageId) continue;
        const prevMsgId = seenRoomMsgRef.current.get(room.id);
        if (prevMsgId === room.lastMessageId) continue;
        seenRoomMsgRef.current.set(room.id, room.lastMessageId);

        if (!room.lastMessageSenderUid || room.lastMessageSenderUid === uid) continue;
        if (!prefsRef.current.studyRoomsEnabled) continue;

        const isViewingThisRoom =
          document.visibilityState === 'visible' &&
          activeViewRef.current === 'community' &&
          activeTabRef.current === 'chat' &&
          activeThreadIdRef.current === room.id;

        if (isViewingThisRoom) continue;

        const senderName = room.lastMessageSenderName || 'Student';
        dispatchNotification({
          id: `room_${room.id}_${room.lastMessageId}`,
          kind: 'chat',
          title: `${room.title} · ${senderName}`,
          body: room.lastMessageText || 'Sent a new study chat message',
          senderName,
          targetView: 'community',
          targetCommunityTab: 'chat',
          targetThreadId: room.id,
        });
      }
    });

    return () => unsubRooms();
  }, [uid, dispatchNotification]);

  // 4. Watch New Community Posts & Replies on your own posts
  useEffect(() => {
    if (!uid) return;

    const unsubPosts = subscribeCommunityPosts(15, (posts: CommunityPost[]) => {
      if (!postsInitRef.current) {
        posts.forEach((p) => {
          seenPostIdsRef.current.add(p.id);
          if (p.lastCommentId) {
            seenPostReplyRef.current.set(p.id, p.lastCommentId);
          }
        });
        postsInitRef.current = true;
        return;
      }

      for (const post of posts) {
        if (!seenPostIdsRef.current.has(post.id)) {
          seenPostIdsRef.current.add(post.id);
          if (post.lastCommentId) {
            seenPostReplyRef.current.set(post.id, post.lastCommentId);
          }

          if (post.authorUid === uid) continue;
          if (!prefsRef.current.postsEnabled) continue;

          const author = post.authorName || 'A student';
          const kindLabel =
            post.postKind === 'poll'
              ? `New Poll by ${author}`
              : post.postKind === 'quiz'
              ? `New Quiz by ${author}`
              : post.postKind === 'question'
              ? `New Question by ${author}`
              : post.postKind === 'resource'
              ? `New Resource by ${author}`
              : `New Community Post by ${author}`;

          const preview =
            post.title ||
            post.pollQuestion ||
            post.quizQuestion ||
            post.body.slice(0, 130) ||
            'Tap to view in the student community.';

          dispatchNotification({
            id: `post_${post.id}`,
            kind: 'post',
            title: kindLabel,
            body: preview,
            senderName: author,
            targetView: 'community',
            targetCommunityTab: 'feed',
          });
          continue;
        }

        // Notify author if another student comments on their post
        if (
          post.authorUid === uid &&
          post.lastCommentId &&
          post.lastActionUid &&
          post.lastActionUid !== uid &&
          seenPostReplyRef.current.get(post.id) !== post.lastCommentId
        ) {
          seenPostReplyRef.current.set(post.id, post.lastCommentId);
          if (!prefsRef.current.postsEnabled) continue;

          dispatchNotification({
            id: `reply_${post.id}_${post.lastCommentId}`,
            kind: 'post',
            title: 'New reply on your post',
            body: post.title || post.body.slice(0, 120) || 'A classmate commented on your post.',
            targetView: 'community',
            targetCommunityTab: 'feed',
          });
        }
      }
    });

    return () => unsubPosts();
  }, [uid, dispatchNotification]);

  // 5. Watch Global Admin Status Broadcasts (delivered to ALL students)
  useEffect(() => {
    if (!uid) return;

    const unsubGlobalStatuses = subscribeGlobalAdminStatuses((statuses: StudentStatusItem[]) => {
      if (!globalStatusInitRef.current) {
        statuses.forEach((s) => seenGlobalStatusIdsRef.current.add(s.id));
        globalStatusInitRef.current = true;
        return;
      }

      for (const st of statuses) {
        if (seenGlobalStatusIdsRef.current.has(st.id)) continue;
        seenGlobalStatusIdsRef.current.add(st.id);

        if (st.authorUid === uid) continue;
        dispatchNotification({
          id: `gsts_${st.id}`,
          kind: 'global_status',
          title: `Global Status by ${st.authorName}`,
          body: st.caption || 'New official status broadcast in Student Community.',
          senderName: st.authorName,
          targetView: 'community',
          targetCommunityTab: 'feed',
        });
      }
    });

    return () => unsubGlobalStatuses();
  }, [uid, dispatchNotification]);

  // 6. Watch Verified Mock Exam Certificates issued to the student
  useEffect(() => {
    if (!uid) return;

    const unsubCerts = subscribeMyCertificates(uid, (certs: ExamCertificate[]) => {
      if (!certsInitRef.current) {
        certs.forEach((c) => seenCertIdsRef.current.add(c.id));
        certsInitRef.current = true;
        return;
      }

      for (const cert of certs) {
        if (seenCertIdsRef.current.has(cert.id)) continue;
        seenCertIdsRef.current.add(cert.id);
        if (cert.status !== 'valid') continue;

        dispatchNotification({
          id: `cert_${cert.id}`,
          kind: 'certificate',
          title: 'Verified Certificate Issued!',
          body: `${cert.examTitle} · ${cert.scoreOutOfTotal}/${cert.totalQuestions} (${cert.percentage}%)`,
          targetView: 'exams',
        });
      }
    });

    return () => unsubCerts();
  }, [uid, dispatchNotification]);

  // 6b. Watch Student's Own Doubts for Teacher Replies
  useEffect(() => {
    if (!uid) return;
    let initDoubts = false;
    const seenReplyCounts = new Map<string, number>();

    const unsub = subscribeMyDoubts(uid, (doubts: StudentDoubt[]) => {
      if (!initDoubts) {
        doubts.forEach((d) => seenReplyCounts.set(d.id, d.replyCount));
        initDoubts = true;
        return;
      }
      for (const d of doubts) {
        const prevCount = seenReplyCounts.get(d.id) ?? 0;
        seenReplyCounts.set(d.id, d.replyCount);
        if (d.replyCount > prevCount && d.lastReplyByRole === 'teacher') {
          dispatchNotification({
            id: `doubt_reply_${d.id}_${d.replyCount}`,
            kind: 'doubt_reply',
            title: `Doubt Answered: ${d.title}`,
            body: `${d.subject} · ${d.lastReplyPreview || 'Open Learning Centre → Doubt-Solving Centre to read the reply.'}`,
            targetView: 'learning',
            targetSectionId: 'doubts',
          });
        }
      }
    });

    return () => unsub();
  }, [uid, dispatchNotification]);

  // 6c. Watch Live Voice Lectures (notify students when a live voice lecture begins)
  useEffect(() => {
    if (!uid) return;
    let initLectures = false;
    const seenLiveLectureIds = new Set<string>();

    const unsub = subscribeLiveVoiceLectures((lectures: LiveVoiceLecture[]) => {
      const liveOnes = lectures.filter((l) => l.status === 'live');
      if (!initLectures) {
        liveOnes.forEach((l) => seenLiveLectureIds.add(l.id));
        initLectures = true;
        return;
      }
      for (const lec of liveOnes) {
        if (seenLiveLectureIds.has(lec.id)) continue;
        seenLiveLectureIds.add(lec.id);
        if (lec.hostUid === uid) continue;
        dispatchNotification({
          id: `voice_lec_${lec.id}`,
          kind: 'voice_lecture',
          title: `Live Voice Lecture: ${lec.title}`,
          body: `${lec.hostName} started a live ${lec.subject} voice lecture. Tap to listen live.`,
          senderName: lec.hostName,
          targetView: 'voice-lectures',
        });
      }
    });

    return () => unsub();
  }, [uid, dispatchNotification]);

  // 6d. Daily Spoken English Notification Scheduler (independent of attendance)
  useEffect(() => {
    if (!uid) return;
    const checkDailySpokenEnglishReminder = () => {
      const currentPrefs = prefsRef.current;
      if (!currentPrefs.spokenEnglishDailyEnabled) return;
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      const dateKey = `${yyyy}-${mm}-${dd}`;
      if (hasSpokenEnglishDailySent(uid, dateKey)) return;

      const currentHm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const targetHm = currentPrefs.spokenEnglishReminderTime || '19:00';
      if (currentHm < targetHm) return;

      markSpokenEnglishDailySent(uid, dateKey);
      dispatchNotification({
        id: `spoken_daily_${dateKey}`,
        kind: 'spoken_english',
        title: 'Daily Spoken English Practice Reminder',
        body: 'Your Gemini Spoken English & Medical Viva Coach is ready whenever you choose to join today.',
        targetView: 'spoken-english',
      });
    };

    checkDailySpokenEnglishReminder();
    const timer = window.setInterval(checkDailySpokenEnglishReminder, 30_000);
    return () => window.clearInterval(timer);
  }, [uid, dispatchNotification]);

  // 7. Admin & Owner Portal Real-Time Notifications (Document/Reel Approvals, Reports, Support Messages, Safety, Doubts, App Reviews)
  const canNotifLibrary = isOwner || (isAdmin && hasPermission('manageLibrary'));
  const canNotifShorts = isOwner || (isAdmin && hasPermission('manageShortVideos'));
  const canNotifReports = isOwner || (isAdmin && hasPermission('moderateReports'));
  const canNotifDoubts = isOwner || (isAdmin && (hasPermission('manageDoubts') || hasPermission('moderateReports')));

  useEffect(() => {
    if (!uid || (!isOwner && !isAdmin)) return;

    const seenStorageKey = `mdcat_blaze_admin_seen_${uid}`;
    let persistedSeen = new Set<string>();
    try {
      const raw = localStorage.getItem(seenStorageKey);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          persistedSeen = new Set(arr.filter((v): v is string => typeof v === 'string'));
        }
      }
    } catch {
      persistedSeen = new Set();
    }

    const markSeenAdminKey = (alertId: string): boolean => {
      if (persistedSeen.has(alertId)) return false;
      persistedSeen.add(alertId);
      try {
        localStorage.setItem(seenStorageKey, JSON.stringify(Array.from(persistedSeen).slice(-250)));
      } catch {
        // ignore quota
      }
      return true;
    };

    const seedSilentAlert = (entry: Omit<AppNotification, 'createdAt' | 'read'>) => {
      if (dismissedIdsRef.current.has(entry.id)) return;
      const fullItem: AppNotification = {
        ...entry,
        createdAt: Date.now(),
        read: false,
      };
      setNotifications((prev) => {
        if (prev.some((n) => n.id === fullItem.id)) return prev;
        const next = [fullItem, ...prev].slice(0, 35);
        saveNotificationHistory(uid, next);
        return next;
      });
    };

    const unsubs: (() => void)[] = [];

    // 7a. Pending Document / Book Approvals (Contributions)
    if (canNotifLibrary) {
      let init = false;
      const seen = new Set<string>();
      unsubs.push(
        subscribeAllContributionsForAdmin((items: ContributionItem[]) => {
          const pending = items.filter((c) => c.status === 'pending');
          if (!init) {
            pending.forEach((c) => {
              seen.add(c.id);
              const alertId = `adm_contrib_${c.id}`;
              if (markSeenAdminKey(alertId)) {
                seedSilentAlert({
                  id: alertId,
                  kind: 'admin_approval',
                  title: `Document Approval Needed: ${c.title}`,
                  body: `${c.submittedByName} submitted ${c.resourceType} (${c.subject}) for approval.`,
                  senderName: c.submittedByName,
                  targetView: 'admin',
                  targetSectionId: 'contributions',
                });
              }
            });
            init = true;
            return;
          }
          for (const c of pending) {
            if (seen.has(c.id)) continue;
            seen.add(c.id);
            const alertId = `adm_contrib_${c.id}`;
            markSeenAdminKey(alertId);
            dispatchNotification({
              id: alertId,
              kind: 'admin_approval',
              title: `Document Approval Needed: ${c.title}`,
              body: `${c.submittedByName} submitted ${c.resourceType} (${c.subject}) for library approval.`,
              senderName: c.submittedByName,
              targetView: 'admin',
              targetSectionId: 'contributions',
            });
          }
        })
      );
    }

    // 7b. Pending Reels / MDCAT Shorts Approvals
    if (canNotifShorts) {
      let init = false;
      const seen = new Set<string>();
      unsubs.push(
        subscribeAllShortsForAdmin((shorts: MdcatShortItem[]) => {
          const pending = shorts.filter((s) => s.status === 'pending');
          if (!init) {
            pending.forEach((s) => {
              seen.add(s.id);
              const alertId = `adm_short_${s.id}`;
              if (markSeenAdminKey(alertId)) {
                seedSilentAlert({
                  id: alertId,
                  kind: 'admin_approval',
                  title: `Reel / Short Approval Needed: ${s.title}`,
                  body: `${s.authorName} submitted a ${s.mediaType || 'short'} (${s.subject}) awaiting approval.`,
                  senderName: s.authorName,
                  targetView: 'admin',
                  targetSectionId: 'ecosystem:shorts',
                });
              }
            });
            init = true;
            return;
          }
          for (const s of pending) {
            if (seen.has(s.id)) continue;
            seen.add(s.id);
            const alertId = `adm_short_${s.id}`;
            markSeenAdminKey(alertId);
            dispatchNotification({
              id: alertId,
              kind: 'admin_approval',
              title: `Reel / Short Approval Needed: ${s.title}`,
              body: `${s.authorName} submitted a ${s.mediaType || 'short'} (${s.subject}) awaiting approval.`,
              senderName: s.authorName,
              targetView: 'admin',
              targetSectionId: 'ecosystem:shorts',
            });
          }
        })
      );
    }

    // 7c. Community Report Messages
    if (canNotifReports) {
      let init = false;
      const seen = new Set<string>();
      unsubs.push(
        subscribeReportsForAdmin((reports: CommunityReport[]) => {
          const open = reports.filter((r) => r.status === 'open');
          if (!init) {
            open.forEach((r) => {
              seen.add(r.id);
              const alertId = `adm_rep_${r.id}`;
              if (markSeenAdminKey(alertId)) {
                seedSilentAlert({
                  id: alertId,
                  kind: 'admin_report',
                  title: `Report (${r.targetType.toUpperCase()}): ${r.reason}`,
                  body: `${r.reportedByName}: ${r.targetPreview || r.details || 'Review in Moderation tab.'}`,
                  senderName: r.reportedByName,
                  targetView: 'admin',
                  targetSectionId: 'moderation',
                });
              }
            });
            init = true;
            return;
          }
          for (const r of open) {
            if (seen.has(r.id)) continue;
            seen.add(r.id);
            const alertId = `adm_rep_${r.id}`;
            markSeenAdminKey(alertId);
            dispatchNotification({
              id: alertId,
              kind: 'admin_report',
              title: `New Report (${r.targetType.toUpperCase()}): ${r.reason}`,
              body: `${r.reportedByName}: ${r.targetPreview || r.details || 'Open Moderation to review.'}`,
              senderName: r.reportedByName,
              targetView: 'admin',
              targetSectionId: 'moderation',
            });
          }
        })
      );

      // 7d. Student Support Ticket Messages
      let initTickets = false;
      const seenTicketStamp = new Map<string, number>();
      unsubs.push(
        subscribeAllSupportTicketsForAdmin((tickets: SupportTicket[]) => {
          const activeTickets = tickets.filter(
            (t) => t.status === 'New' || t.status === 'Under Review'
          );
          if (!initTickets) {
            activeTickets.forEach((t) => {
              const stamp = t.updatedAt?.toMillis?.() ?? t.createdAt?.toMillis?.() ?? 0;
              seenTicketStamp.set(t.id, stamp);
              const alertId = `adm_tkt_${t.id}_${stamp}`;
              if (markSeenAdminKey(alertId)) {
                seedSilentAlert({
                  id: alertId,
                  kind: 'admin_ticket',
                  title: `Support Ticket: ${t.subject}`,
                  body: `${t.studentName} (${t.category}): ${t.message.slice(0, 120)}`,
                  senderName: t.studentName,
                  targetView: 'admin',
                  targetSectionId: 'ecosystem:tickets',
                });
              }
            });
            initTickets = true;
            return;
          }
          for (const t of activeTickets) {
            const stamp = t.updatedAt?.toMillis?.() ?? t.createdAt?.toMillis?.() ?? 0;
            const prevStamp = seenTicketStamp.get(t.id);
            if (prevStamp !== undefined && prevStamp === stamp) continue;
            seenTicketStamp.set(t.id, stamp);
            const alertId = `adm_tkt_${t.id}_${stamp}`;
            markSeenAdminKey(alertId);
            dispatchNotification({
              id: alertId,
              kind: 'admin_ticket',
              title: `Support Message: ${t.subject}`,
              body: `${t.studentName} (${t.category}): ${t.message.slice(0, 120)}`,
              senderName: t.studentName,
              targetView: 'admin',
              targetSectionId: 'ecosystem:tickets',
            });
          }
        })
      );

      // 7e. AI Safety Alerts
      let initSafety = false;
      const seenSafety = new Set<string>();
      unsubs.push(
        subscribeSafetyAlertsForAdmin((alerts: SafetyAlertItem[]) => {
          const open = alerts.filter((a) => a.status === 'open');
          if (!initSafety) {
            open.forEach((a) => {
              seenSafety.add(a.id);
              const alertId = `adm_saf_${a.id}`;
              if (markSeenAdminKey(alertId)) {
                seedSilentAlert({
                  id: alertId,
                  kind: 'admin_safety',
                  title: `Safety Alert (${a.severity.toUpperCase()})`,
                  body: `${a.authorName} · ${a.contentType}: ${a.reason}`,
                  senderName: a.authorName,
                  targetView: 'admin',
                  targetSectionId: 'ecosystem:safety',
                });
              }
            });
            initSafety = true;
            return;
          }
          for (const a of open) {
            if (seenSafety.has(a.id)) continue;
            seenSafety.add(a.id);
            const alertId = `adm_saf_${a.id}`;
            markSeenAdminKey(alertId);
            dispatchNotification({
              id: alertId,
              kind: 'admin_safety',
              title: `Safety Alert (${a.severity.toUpperCase()})`,
              body: `${a.authorName} · ${a.contentType}: ${a.reason}`,
              senderName: a.authorName,
              targetView: 'admin',
              targetSectionId: 'ecosystem:safety',
            });
          }
        })
      );
    }

    // 7f. Super Owner Review Box Messages from Appointed Admins
    if (isOwner) {
      let initRev = false;
      const seenRev = new Set<string>();
      unsubs.push(
        subscribeOwnerAppReviews((reviews: OwnerAppReview[]) => {
          const open = reviews.filter((r) => r.status === 'open' && r.authorUid !== uid);
          if (!initRev) {
            open.forEach((r) => {
              seenRev.add(r.id);
              const alertId = `adm_rev_${r.id}`;
              if (markSeenAdminKey(alertId)) {
                seedSilentAlert({
                  id: alertId,
                  kind: 'admin_report',
                  title: `Admin App Review: ${r.title}`,
                  body: `${r.authorName}: ${r.details.slice(0, 120)}`,
                  senderName: r.authorName,
                  targetView: 'admin',
                  targetSectionId: 'audit',
                });
              }
            });
            initRev = true;
            return;
          }
          for (const r of open) {
            if (seenRev.has(r.id)) continue;
            seenRev.add(r.id);
            const alertId = `adm_rev_${r.id}`;
            markSeenAdminKey(alertId);
            dispatchNotification({
              id: alertId,
              kind: 'admin_report',
              title: `Admin App Review: ${r.title}`,
              body: `${r.authorName}: ${r.details.slice(0, 120)}`,
              senderName: r.authorName,
              targetView: 'admin',
              targetSectionId: 'audit',
            });
          }
        })
      );
    }

    // 7g. New Student Academic Doubts Queue
    if (canNotifDoubts) {
      let initAdminDoubts = false;
      const seenAdminDoubts = new Set<string>();
      unsubs.push(
        subscribeAllDoubtsForAdmin((doubts: StudentDoubt[]) => {
          const pending = doubts.filter((d) => d.status === 'pending');
          if (!initAdminDoubts) {
            pending.forEach((d) => {
              seenAdminDoubts.add(d.id);
              const alertId = `adm_doubt_${d.id}`;
              if (markSeenAdminKey(alertId)) {
                seedSilentAlert({
                  id: alertId,
                  kind: 'admin_doubt',
                  title: `Student Doubt: ${d.title}`,
                  body: `${d.studentName} (${d.subject} · ${d.chapter}) asked a question.`,
                  senderName: d.studentName,
                  targetView: 'admin',
                  targetSectionId: 'learning-admin:doubts',
                });
              }
            });
            initAdminDoubts = true;
            return;
          }
          for (const d of pending) {
            if (seenAdminDoubts.has(d.id)) continue;
            seenAdminDoubts.add(d.id);
            const alertId = `adm_doubt_${d.id}`;
            markSeenAdminKey(alertId);
            dispatchNotification({
              id: alertId,
              kind: 'admin_doubt',
              title: `New Student Doubt: ${d.title}`,
              body: `${d.studentName} (${d.subject} · ${d.chapter}) needs teacher help.`,
              senderName: d.studentName,
              targetView: 'admin',
              targetSectionId: 'learning-admin:doubts',
            });
          }
        })
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [
    uid,
    isOwner,
    isAdmin,
    canNotifLibrary,
    canNotifShorts,
    canNotifReports,
    canNotifDoubts,
    dispatchNotification,
  ]);

  const requestPhoneAlerts = useCallback(async () => {
    const result = await requestDeviceNotificationPermission();
    setPermission(result);

    if (result === 'granted') {
      if (uid) {
        const nextPrefs = { ...prefsRef.current, phoneAlertsEnabled: true };
        setPreferences(nextPrefs);
        saveNotificationPreferences(uid, nextPrefs);
      }
      playNotificationChime();
      vibrateDevice([100, 50, 100]);
      void sendDeviceNotification({
        title: "Haseeb's Digital Library",
        body: 'Phone notifications are now enabled for messages, announcements, and community posts.',
        tag: 'haseeb_alerts_enabled',
        url: '/#community',
      });
      showToast(
        'Phone notifications enabled',
        'success',
        'You will be alerted when someone messages you or posts an announcement.'
      );
    } else if (result === 'denied') {
      showToast(
        'Notifications blocked in browser',
        'error',
        'Allow notifications from your browser site settings to receive phone alerts.'
      );
    }

    return result;
  }, [uid, showToast]);

  const sendTestNotification = useCallback(async () => {
    if (getNotificationPermissionStatus() !== 'granted') {
      await requestPhoneAlerts();
      return;
    }
    if (prefsRef.current.soundEnabled) {
      playNotificationChime();
    }
    vibrateDevice([120, 60, 120]);
    const sent = await sendDeviceNotification({
      title: "Haseeb's Digital Library — Test Alert",
      body: 'Phone notifications are working properly on this device.',
      tag: `test_alert_${Date.now()}`,
      url: '/#community',
    });
    if (sent) {
      showToast('Test notification sent', 'success', 'Check your phone notification bar.');
    } else {
      showToast('In-app alerts active', 'info', 'Phone system notifications require permission in browser settings.');
    }
  }, [requestPhoneAlerts, showToast]);

  const dismissPromptBanner = useCallback(() => {
    setBannerDismissed(true);
    if (uid) dismissNotificationBanner(uid);
  }, [uid]);

  const updatePreferences = useCallback(
    (patch: Partial<NotificationPreferences>) => {
      setPreferences((prev) => {
        const next = { ...prev, ...patch };
        if (uid) {
          saveNotificationPreferences(uid, next);
          void saveNotificationPreferencesToCloud(uid, next);
        }
        return next;
      });
    },
    [uid]
  );

  const previewRingtone = useCallback((ringtoneId: RingtoneId) => {
    playRingtone(ringtoneId);
  }, []);

  const markAsRead = useCallback(
    (id: string) => {
      setNotifications((prev) => {
        const next = prev.map((item) => (item.id === id ? { ...item, read: true } : item));
        if (uid) saveNotificationHistory(uid, next);
        return next;
      });
    },
    [uid]
  );

  const markAllAsRead = useCallback(() => {
    setNotifications((prev) => {
      const next = prev.map((item) => ({ ...item, read: true }));
      if (uid) saveNotificationHistory(uid, next);
      return next;
    });
  }, [uid]);

  const deleteNotification = useCallback(
    (id: string) => {
      if (!id) return;
      dismissedIdsRef.current.add(id);
      if (uid) {
        saveDismissedNotificationIds(uid, dismissedIdsRef.current);
      }
      setNotifications((prev) => {
        const next = prev.filter((item) => item.id !== id);
        if (uid) saveNotificationHistory(uid, next);
        return next;
      });
    },
    [uid]
  );

  const clearNotifications = useCallback(() => {
    setNotifications((prev) => {
      prev.forEach((item) => dismissedIdsRef.current.add(item.id));
      if (uid) {
        saveDismissedNotificationIds(uid, dismissedIdsRef.current);
        saveNotificationHistory(uid, []);
      }
      return [];
    });
  }, [uid]);

  const openNotification = useCallback(
    (item: AppNotification) => {
      markAsRead(item.id);
      routeToTarget(item);
    },
    [markAsRead, routeToTarget]
  );

  const consumePendingCommunityTarget = useCallback(() => {
    setPendingCommunityTarget(null);
  }, []);

  const consumePendingAdminSection = useCallback(() => {
    setPendingAdminSection(null);
  }, []);

  const openPortalBookById = useCallback((bookId: string) => {
    setPendingBookId(bookId);
    onNavigateRef.current('library', 'catalog-section');
  }, []);

  const consumePendingBookId = useCallback(() => {
    setPendingBookId(null);
  }, []);

  const openPortalExamById = useCallback((examId: string) => {
    setPendingExamId(examId);
    onNavigateRef.current('exams');
  }, []);

  const consumePendingExamId = useCallback(() => {
    setPendingExamId(null);
  }, []);

  const setActiveChatContext = useCallback(
    (tab: 'feed' | 'chat' | 'members', threadId: string) => {
      activeTabRef.current = tab;
      activeThreadIdRef.current = threadId;
    },
    []
  );

  const openStudentChatByUid = useCallback((authorUid: string) => {
    setPendingCommunityTarget({
      tab: 'chat',
      targetAuthorUid: authorUid,
    });
    onNavigateRef.current('community');
  }, []);

  const unreadCount = useMemo(
    () => notifications.reduce((acc, item) => acc + (item.read ? 0 : 1), 0),
    [notifications]
  );

  const value = useMemo<NotificationContextValue>(
    () => ({
      notifications,
      unreadCount,
      permission,
      standalonePWA,
      preferences,
      bannerDismissed,
      pendingCommunityTarget,
      consumePendingCommunityTarget,
      pendingAdminSection,
      consumePendingAdminSection,
      pendingBookId,
      openPortalBookById,
      consumePendingBookId,
      pendingExamId,
      openPortalExamById,
      consumePendingExamId,
      setActiveChatContext,
      openStudentChatByUid,
      requestPhoneAlerts,
      sendTestNotification,
      dismissPromptBanner,
      updatePreferences,
      previewRingtone,
      markAsRead,
      markAllAsRead,
      deleteNotification,
      clearNotifications,
      openNotification,
    }),
    [
      notifications,
      unreadCount,
      permission,
      standalonePWA,
      preferences,
      bannerDismissed,
      pendingCommunityTarget,
      consumePendingCommunityTarget,
      pendingAdminSection,
      consumePendingAdminSection,
      pendingBookId,
      openPortalBookById,
      consumePendingBookId,
      pendingExamId,
      openPortalExamById,
      consumePendingExamId,
      setActiveChatContext,
      openStudentChatByUid,
      requestPhoneAlerts,
      sendTestNotification,
      dismissPromptBanner,
      updatePreferences,
      previewRingtone,
      markAsRead,
      markAllAsRead,
      deleteNotification,
      clearNotifications,
      openNotification,
    ]
  );

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within NotificationProvider');
  }
  return ctx;
}
