import React, { useMemo, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Mic,
  MicOff,
  Phone,
  Send,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { useToast } from '../contexts/ToastContext';
import {
  createOrStartVoiceLecture,
  deleteCallPairPermission,
  sendOwnerAiCommand,
  setCallPairPermission,
  updateStudentProfileVisibility,
  updateVoiceLectureStatus,
} from '../lib/callAndLectureService';
import { updateReportStatus } from '../lib/communityService';
import { moderateMdcatShort, updateSupportTicketByAdmin } from '../lib/ecosystemService';
import { upsertFlashcard } from '../lib/flashcardService';
import {
  approveContribution,
  createAnnouncement,
  createBookResource,
  createCategory,
  deleteAnnouncement,
  deleteBookResource,
  deleteCategory,
  rejectContribution,
  updateBookResource,
} from '../lib/libraryService';
import { logAdminAuditAction } from '../lib/rbacService';
import type {
  AnnouncementItem,
  BookResource,
  CallPermissionPair,
  CategoryItem,
  CommunityProfile,
  CommunityReport,
  ContributionItem,
  FlashcardDifficulty,
  LiveVoiceLecture,
  MdcatShortItem,
  ReportStatus,
  ResourceType,
  StudentProfileVisibilityMode,
  SupportTicket,
  SupportTicketStatus,
  UserProfile,
} from '../types/library';
import { useLiveCalls } from './LiveCallManager';

interface OwnerCommandAssistantProps {
  mode?: 'compact' | 'full';
  ownerUid: string;
  ownerName: string;
  ownerEmail: string;
  users: UserProfile[];
  profiles: CommunityProfile[];
  books: BookResource[];
  categories: CategoryItem[];
  announcements: AnnouncementItem[];
  contributions: ContributionItem[];
  communityReports: CommunityReport[];
  ticketsQueue: SupportTicket[];
  shortsQueue: MdcatShortItem[];
  callPermissions: CallPermissionPair[];
  voiceLectures: LiveVoiceLecture[];
  profileVisibility: StudentProfileVisibilityMode;
  onNavigateTab?: (tab: string) => void;
}

interface SpeechRecInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  applied?: string[];
  timestamp: string;
}

interface MergedAccount {
  uid: string;
  name: string;
  email: string;
  role: string;
}

export function OwnerCommandAssistant({
  mode = 'compact',
  ownerUid,
  ownerName,
  ownerEmail,
  users,
  profiles,
  books,
  categories,
  announcements,
  contributions,
  communityReports,
  ticketsQueue,
  shortsQueue,
  callPermissions,
  voiceLectures,
  profileVisibility,
  onNavigateTab,
}: OwnerCommandAssistantProps) {
  const { showToast } = useToast();
  const { startCall } = useLiveCalls();

  const [commandInput, setCommandInput] = useState('');
  const [listening, setListening] = useState(false);
  const [running, setRunning] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(true);
  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'I am your inbuilt Owner AI inside the Owner Console. Tell me what you want to call, publish, approve, moderate, organize, or check across the portal — by voice or chat.',
      timestamp: 'Ready',
    },
  ]);

  const recRef = useRef<SpeechRecInstance | null>(null);

  const mergedAccounts = useMemo<MergedAccount[]>(() => {
    const map = new Map<string, MergedAccount>();
    for (const u of users) {
      map.set(u.uid, {
        uid: u.uid,
        name: u.fullName || u.email || 'Registered User',
        email: u.email || '',
        role: u.role,
      });
    }
    for (const p of profiles) {
      const prev = map.get(p.uid);
      map.set(p.uid, {
        uid: p.uid,
        name: p.displayName || prev?.name || 'Student',
        email: prev?.email || '',
        role: p.isOfficialAdmin ? 'admin' : prev?.role || 'student',
      });
    }
    return Array.from(map.values());
  }, [users, profiles]);

  const findAccountByQuery = (q: string): MergedAccount | undefined => {
    const clean = q.trim().toLowerCase();
    if (!clean) return undefined;
    return (
      mergedAccounts.find((a) => a.uid === q.trim()) ||
      mergedAccounts.find((a) => a.email.toLowerCase() === clean) ||
      mergedAccounts.find((a) => a.name.toLowerCase() === clean) ||
      mergedAccounts.find(
        (a) =>
          a.name.toLowerCase().includes(clean) ||
          a.email.toLowerCase().includes(clean)
      )
    );
  };

  const auditOwnerAi = (action: string, targetType: string, targetId: string, summary: string) => {
    void logAdminAuditAction({
      actorUid: ownerUid,
      actorName: ownerName,
      actorEmail: ownerEmail,
      actorRole: 'owner',
      action,
      targetType,
      targetId,
      summary,
    });
  };

  const handleRunCommand = async (overrideText?: string) => {
    const clean = (overrideText ?? commandInput).trim();
    if (!clean || running) return;

    const currentUser = auth.currentUser;
    if (!currentUser) {
      showToast('Sign in required to run Owner AI commands.', 'info');
      return;
    }

    const userTurn: ChatTurn = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: clean,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userTurn]);
    setRunning(true);
    setCommandInput('');

    try {
      const idToken = await currentUser.getIdToken(true);
      const pendingContribs = contributions.filter((c) => c.status === 'pending');
      const openReports = communityReports.filter((r) => r.status === 'open');
      const openTickets = ticketsQueue.filter((t) => t.status !== 'Resolved');
      const pendingShorts = shortsQueue.filter((s) => s.status === 'pending');

      const snapshot = {
        counts: {
          registeredAccounts: mergedAccounts.length,
          books: books.length,
          categories: categories.length,
          announcements: announcements.length,
          pendingContributions: pendingContribs.length,
          openReports: openReports.length,
          openSupportTickets: openTickets.length,
          pendingShorts: pendingShorts.length,
          liveVoiceLectures: voiceLectures.filter((l) => l.status === 'live').length,
          authorizedCallPairs: callPermissions.filter((c) => c.enabled).length,
        },
        profileVisibility,
        accounts: mergedAccounts.slice(0, 60).map((a) => ({
          uid: a.uid,
          name: a.name,
          email: a.email,
          role: a.role,
        })),
        categories: categories.slice(0, 30).map((c) => ({ id: c.id, name: c.name })),
        books: books.slice(0, 30).map((b) => ({
          id: b.id,
          title: b.title,
          subject: b.subject,
          category: b.category,
          published: b.published,
        })),
        announcements: announcements.slice(0, 20).map((a) => ({
          id: a.id,
          title: a.title,
          priority: a.priority,
          published: a.published,
        })),
        pendingContributions: pendingContribs.slice(0, 15).map((c) => ({
          id: c.id,
          title: c.title,
          subject: c.subject,
          submittedByName: c.submittedByName,
        })),
        openReports: openReports.slice(0, 15).map((r) => ({
          id: r.id,
          targetType: r.targetType,
          reason: r.reason,
          targetPreview: r.targetPreview.slice(0, 80),
        })),
        openTickets: openTickets.slice(0, 15).map((t) => ({
          id: t.id,
          subject: t.subject,
          studentName: t.studentName,
          status: t.status,
        })),
        pendingShorts: pendingShorts.slice(0, 15).map((s) => ({
          id: s.id,
          title: s.title,
          authorName: s.authorName,
        })),
        callPermissions: callPermissions.slice(0, 25).map((c) => ({
          id: c.id,
          uidA: c.uidA,
          nameA: c.nameA,
          uidB: c.uidB,
          nameB: c.nameB,
          enabled: c.enabled,
        })),
        voiceLectures: voiceLectures.slice(0, 15).map((l) => ({
          id: l.id,
          title: l.title,
          status: l.status,
        })),
      };

      const historyPayload = messages
        .filter((m) => m.id !== 'welcome')
        .slice(-10)
        .map((m) => ({ role: m.role, text: m.text }));

      const res = await sendOwnerAiCommand({
        idToken,
        commandText: clean,
        contextSnapshot: snapshot,
        history: historyPayload,
      });

      const appliedSummaries: string[] = [];

      for (const action of res.actions) {
        const p = action.params || {};

        if (action.type === 'create_announcement') {
          const priority =
            p.priority === 'important' || p.priority === 'urgent' ? p.priority : 'normal';
          const popupMode = p.popupMode === 'until_expiry' ? 'until_expiry' : 'once';
          const audience =
            p.targetAudience === 'mdcat' || p.targetAudience === 'fsc' || p.targetAudience === 'mbbs'
              ? p.targetAudience
              : 'all';
          const title = String(p.title || 'Owner Notice').slice(0, 160);
          const annId = await createAnnouncement({
            title,
            description: String(p.description || clean).slice(0, 2000),
            priority,
            published: true,
            isPopup: Boolean(p.isPopup),
            popupMode,
            targetAudience: audience,
            linkUrl: typeof p.resourceUrl === 'string' ? p.resourceUrl : undefined,
            linkedTargetTitle: typeof p.resourceTitle === 'string' ? p.resourceTitle : undefined,
            createdBy: ownerUid,
          });
          appliedSummaries.push(`Published announcement: "${title}"`);
          auditOwnerAi('owner_ai_create_announcement', 'announcement', annId, `Published announcement "${title}"`);
        } else if (action.type === 'delete_announcement') {
          const targetId = typeof p.announcementId === 'string' ? p.announcementId : '';
          const titleMatch = typeof p.titleMatch === 'string' ? p.titleMatch.toLowerCase() : '';
          const found =
            announcements.find((a) => a.id === targetId) ||
            (titleMatch
              ? announcements.find((a) => a.title.toLowerCase().includes(titleMatch))
              : undefined);
          if (found) {
            await deleteAnnouncement(found.id);
            appliedSummaries.push(`Deleted announcement: "${found.title}"`);
            auditOwnerAi('owner_ai_delete_announcement', 'announcement', found.id, `Deleted announcement "${found.title}"`);
          }
        } else if (action.type === 'create_category') {
          const name = String(p.name || '').trim();
          if (name) {
            const catId = await createCategory(name, String(p.description || '').trim());
            appliedSummaries.push(`Created category: "${name}"`);
            auditOwnerAi('owner_ai_create_category', 'category', catId, `Created category "${name}"`);
          }
        } else if (action.type === 'delete_category') {
          const catId = typeof p.categoryId === 'string' ? p.categoryId : '';
          const nameMatch = typeof p.nameMatch === 'string' ? p.nameMatch.toLowerCase() : '';
          const found =
            categories.find((c) => c.id === catId) ||
            (nameMatch
              ? categories.find((c) => c.name.toLowerCase().includes(nameMatch))
              : undefined);
          if (found) {
            const inUse = books.some((b) => b.category === found.name);
            if (!inUse) {
              await deleteCategory(found.id);
              appliedSummaries.push(`Deleted category: "${found.name}"`);
              auditOwnerAi('owner_ai_delete_category', 'category', found.id, `Deleted category "${found.name}"`);
            } else {
              appliedSummaries.push(`Skipped deleting "${found.name}" (books still assigned)`);
            }
          }
        } else if (action.type === 'create_book') {
          const title = String(p.title || 'New Study Resource').trim();
          const subject = String(p.subject || 'Biology').trim();
          const category =
            String(p.category || '').trim() || categories[0]?.name || 'MDCAT Notes';
          const validTypes: ResourceType[] = [
            'Book',
            'Notes',
            'Past Paper',
            'Study Guide',
            'Practice Set',
          ];
          const requestedType =
            p.resourceType === 'Guide'
              ? 'Study Guide'
              : p.resourceType === 'Practice Test'
              ? 'Practice Set'
              : p.resourceType;
          const resourceType: ResourceType = validTypes.includes(requestedType as ResourceType)
            ? (requestedType as ResourceType)
            : 'Notes';
          const externalUrl = typeof p.externalUrl === 'string' ? p.externalUrl.trim() : '';
          const textContent = String(
            p.textContent || p.description || `${title} — ${subject} study resource.`
          ).trim();
          const uploadSource = externalUrl ? 'link' : 'notes';

          const bookId = await createBookResource({
            title,
            subject,
            category,
            resourceType,
            description: String(p.description || `${subject} ${resourceType}`).trim(),
            keywords: String(p.keywords || `${subject}, ${category}, mdcat`).trim(),
            uploadSource,
            externalUrl: uploadSource === 'link' ? externalUrl : undefined,
            textContent: uploadSource === 'notes' ? textContent : undefined,
            featured: Boolean(p.featured),
            published: p.published !== false,
            uploadedBy: ownerUid,
          });
          appliedSummaries.push(`Added library resource: "${title}"`);
          auditOwnerAi('owner_ai_create_book', 'book', bookId, `Created resource "${title}"`);
        } else if (action.type === 'toggle_book_published') {
          const bookId = typeof p.bookId === 'string' ? p.bookId : '';
          const titleMatch = typeof p.titleMatch === 'string' ? p.titleMatch.toLowerCase() : '';
          const found =
            books.find((b) => b.id === bookId) ||
            (titleMatch
              ? books.find((b) => b.title.toLowerCase().includes(titleMatch))
              : undefined);
          if (found) {
            const nextPublished =
              typeof p.published === 'boolean' ? p.published : !found.published;
            await updateBookResource({
              book: found,
              title: found.title,
              subject: found.subject,
              category: found.category,
              resourceType: found.resourceType,
              description: found.description,
              keywords: found.keywords || '',
              uploadSource: found.uploadSource || (found.pdfUrl ? 'link' : 'notes'),
              externalUrl: found.pdfUrl,
              textContent: found.textContent,
              featured: found.featured,
              published: nextPublished,
            });
            appliedSummaries.push(
              `${nextPublished ? 'Published' : 'Unpublished'} resource: "${found.title}"`
            );
            auditOwnerAi(
              'owner_ai_toggle_book_published',
              'book',
              found.id,
              `${nextPublished ? 'Published' : 'Unpublished'} "${found.title}"`
            );
          }
        } else if (action.type === 'delete_book') {
          const bookId = typeof p.bookId === 'string' ? p.bookId : '';
          const titleMatch = typeof p.titleMatch === 'string' ? p.titleMatch.toLowerCase() : '';
          const found =
            books.find((b) => b.id === bookId) ||
            (titleMatch
              ? books.find((b) => b.title.toLowerCase().includes(titleMatch))
              : undefined);
          if (found) {
            await deleteBookResource(found);
            appliedSummaries.push(`Deleted resource: "${found.title}"`);
            auditOwnerAi('owner_ai_delete_book', 'book', found.id, `Deleted "${found.title}"`);
          }
        } else if (action.type === 'create_flashcard') {
          const diff: FlashcardDifficulty =
            p.difficulty === 'Easy' || p.difficulty === 'Difficult'
              ? p.difficulty
              : 'Medium';
          const cardId = await upsertFlashcard({
            subject: String(p.subject || 'Biology'),
            chapter: String(p.chapter || 'General'),
            difficulty: diff,
            front: String(p.front || clean).trim(),
            back: String(p.back || 'Review key concept').trim(),
            explanation: String(p.explanation || '').trim(),
            published: p.published !== false,
            createdBy: ownerUid,
          });
          appliedSummaries.push(`Created flashcard in ${String(p.subject || 'Biology')}`);
          auditOwnerAi('owner_ai_create_flashcard', 'flashcard', cardId, `Created flashcard in ${String(p.subject || 'Biology')}`);
        } else if (action.type === 'set_profile_visibility') {
          const modeVal: StudentProfileVisibilityMode =
            p.mode === 'public' || p.mode === 'approved_only' ? p.mode : 'hidden';
          await updateStudentProfileVisibility({
            mode: modeVal,
            updatedByUid: ownerUid,
            updatedByName: ownerName,
          });
          appliedSummaries.push(`Set student profile visibility to "${modeVal}"`);
          auditOwnerAi('owner_ai_set_profile_visibility', 'ecosystem_settings', 'global', `Set profile visibility to ${modeVal}`);
        } else if (action.type === 'allow_call_pair') {
          const userA = findAccountByQuery(String(p.uidA || p.userAQuery || ''));
          const userB = findAccountByQuery(String(p.uidB || p.userBQuery || ''));
          if (userA && userB && userA.uid !== userB.uid) {
            const pairId = await setCallPairPermission({
              uidA: userA.uid,
              uidB: userB.uid,
              nameA: userA.name,
              nameB: userB.name,
              enabled: true,
              grantedByUid: ownerUid,
              grantedByName: ownerName,
            });
            appliedSummaries.push(`Allowed calls between ${userA.name} & ${userB.name}`);
            auditOwnerAi('owner_ai_allow_call_pair', 'call_permission', pairId, `Allowed calling between ${userA.name} & ${userB.name}`);
          }
        } else if (action.type === 'revoke_call_pair') {
          const pairId = typeof p.pairId === 'string' ? p.pairId : '';
          let targetPair = callPermissions.find((cp) => cp.id === pairId);
          if (!targetPair && (p.uidA || p.userAQuery) && (p.uidB || p.userBQuery)) {
            const uA = findAccountByQuery(String(p.uidA || p.userAQuery || ''));
            const uB = findAccountByQuery(String(p.uidB || p.userBQuery || ''));
            if (uA && uB) {
              targetPair = callPermissions.find(
                (cp) =>
                  (cp.uidA === uA.uid && cp.uidB === uB.uid) ||
                  (cp.uidA === uB.uid && cp.uidB === uA.uid)
              );
            }
          }
          const finalPairId = targetPair?.id || pairId;
          if (finalPairId) {
            await deleteCallPairPermission(finalPairId);
            appliedSummaries.push(`Revoked calling pair ${targetPair ? `${targetPair.nameA} ↔ ${targetPair.nameB}` : finalPairId}`);
            auditOwnerAi('owner_ai_revoke_call_pair', 'call_permission', finalPairId, `Revoked calling pair ${finalPairId}`);
          }
        } else if (action.type === 'call_user') {
          const target = findAccountByQuery(String(p.uid || p.userQuery || ''));
          if (target && target.uid !== ownerUid) {
            await startCall(target.uid, target.name);
            appliedSummaries.push(`Initiated live call to ${target.name}`);
          } else {
            appliedSummaries.push('Could not match target user to call');
          }
        } else if (action.type === 'start_voice_lecture') {
          const title = String(p.title || 'Live Owner Briefing');
          const lecId = await createOrStartVoiceLecture({
            title,
            subject: String(p.subject || 'MDCAT Prep'),
            description: String(p.description || ''),
            hostUid: ownerUid,
            hostName: ownerName,
          });
          appliedSummaries.push(`Started live voice lecture: "${title}"`);
          auditOwnerAi('owner_ai_start_voice_lecture', 'voice_lecture', lecId, `Started live voice lecture "${title}"`);
        } else if (action.type === 'end_voice_lecture') {
          const targetId = typeof p.lectureId === 'string' ? p.lectureId : '';
          const titleMatch = typeof p.titleMatch === 'string' ? p.titleMatch.toLowerCase() : '';
          const found =
            voiceLectures.find((l) => l.id === targetId) ||
            (titleMatch
              ? voiceLectures.find(
                  (l) => l.status === 'live' && l.title.toLowerCase().includes(titleMatch)
                )
              : voiceLectures.find((l) => l.status === 'live'));
          if (found) {
            await updateVoiceLectureStatus(found.id, 'ended', found.listenerCount);
            appliedSummaries.push(`Ended live voice lecture: "${found.title}"`);
            auditOwnerAi('owner_ai_end_voice_lecture', 'voice_lecture', found.id, `Ended live voice lecture "${found.title}"`);
          }
        } else if (action.type === 'approve_contribution') {
          const cId = typeof p.contributionId === 'string' ? p.contributionId : '';
          const titleMatch = typeof p.titleMatch === 'string' ? p.titleMatch.toLowerCase() : '';
          const found =
            contributions.find((c) => c.id === cId) ||
            (titleMatch
              ? contributions.find(
                  (c) => c.status === 'pending' && c.title.toLowerCase().includes(titleMatch)
                )
              : undefined);
          if (found && found.status === 'pending') {
            await approveContribution({
              contribution: found,
              editedTitle: found.title,
              editedSubject: found.subject,
              editedCategory: found.category,
              editedType: found.resourceType,
              editedDescription: found.description,
              editedKeywords: found.keywords || '',
              editedPdfUrl: found.pdfUrl,
              editedTextContent: found.textContent || '',
              featured: false,
              adminNote: String(p.adminNote || 'Approved by Super Owner AI'),
              adminUid: ownerUid,
            });
            appliedSummaries.push(`Approved contribution: "${found.title}"`);
            auditOwnerAi('owner_ai_approve_contribution', 'contribution', found.id, `Approved contribution "${found.title}"`);
          }
        } else if (action.type === 'reject_contribution') {
          const cId = typeof p.contributionId === 'string' ? p.contributionId : '';
          const titleMatch = typeof p.titleMatch === 'string' ? p.titleMatch.toLowerCase() : '';
          const found =
            contributions.find((c) => c.id === cId) ||
            (titleMatch
              ? contributions.find(
                  (c) => c.status === 'pending' && c.title.toLowerCase().includes(titleMatch)
                )
              : undefined);
          if (found && found.status === 'pending') {
            await rejectContribution(
              found,
              String(p.adminNote || 'Declined by Super Owner')
            );
            appliedSummaries.push(`Declined contribution: "${found.title}"`);
            auditOwnerAi('owner_ai_reject_contribution', 'contribution', found.id, `Declined contribution "${found.title}"`);
          }
        } else if (action.type === 'resolve_report') {
          const rId = typeof p.reportId === 'string' ? p.reportId : '';
          const found = communityReports.find((r) => r.id === rId);
          if (found) {
            const st: ReportStatus =
              p.status === 'dismissed' ? 'dismissed' : p.status === 'open' ? 'open' : 'resolved';
            await updateReportStatus(found.id, st);
            appliedSummaries.push(`Marked report ${found.id} as ${st}`);
            auditOwnerAi('owner_ai_resolve_report', 'community_report', found.id, `Marked report ${found.id} as ${st}`);
          }
        } else if (action.type === 'update_support_ticket') {
          const tId = typeof p.ticketId === 'string' ? p.ticketId : '';
          const found = ticketsQueue.find((t) => t.id === tId);
          if (found) {
            const st: SupportTicketStatus =
              p.status === 'Resolved'
                ? 'Resolved'
                : p.status === 'Closed'
                ? 'Closed'
                : p.status === 'Awaiting Student Response'
                ? 'Awaiting Student Response'
                : 'Under Review';
            await updateSupportTicketByAdmin({
              ticketId: found.id,
              status: st,
              adminPublicReply: String(p.adminPublicReply || 'Updated by Owner'),
            });
            appliedSummaries.push(`Updated support ticket "${found.subject}" -> ${st}`);
            auditOwnerAi('owner_ai_update_ticket', 'support_ticket', found.id, `Updated support ticket ${found.id} to ${st}`);
          }
        } else if (action.type === 'moderate_short') {
          const sId = typeof p.shortId === 'string' ? p.shortId : '';
          const titleMatch = typeof p.titleMatch === 'string' ? p.titleMatch.toLowerCase() : '';
          const found =
            shortsQueue.find((s) => s.id === sId) ||
            (titleMatch
              ? shortsQueue.find((s) => s.title.toLowerCase().includes(titleMatch))
              : undefined);
          if (found) {
            const st = p.status === 'rejected' ? 'rejected' : 'approved';
            await moderateMdcatShort({
              shortId: found.id,
              status: st,
              rejectionReason:
                st === 'rejected' ? String(p.rejectionReason || 'Declined by Owner') : '',
            });
            appliedSummaries.push(
              `${st === 'approved' ? 'Approved' : 'Rejected'} short: "${found.title}"`
            );
            auditOwnerAi('owner_ai_moderate_short', 'mdcat_short', found.id, `${st} short "${found.title}"`);
          }
        } else if (action.type === 'open_admin_tab' && typeof p.tab === 'string' && onNavigateTab) {
          onNavigateTab(p.tab);
          appliedSummaries.push(`Opened tab: ${p.tab}`);
        }
      }

      const aiTurn: ChatTurn = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        text: res.replyText,
        applied: appliedSummaries.length > 0 ? appliedSummaries : undefined,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, aiTurn]);

      if (appliedSummaries.length > 0) {
        showToast('Owner AI applied updates', 'success', appliedSummaries.join(' · '));
      }

      if (speakReplies && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(new SpeechSynthesisUtterance(res.replyText));
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to process command right now.';
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          text: errMsg,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
      showToast('Owner AI notice', 'info', errMsg);
    } finally {
      setRunning(false);
    }
  };

  const toggleMic = () => {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const SpeechRecCtor =
      (
        window as unknown as {
          SpeechRecognition?: new () => SpeechRecInstance;
          webkitSpeechRecognition?: new () => SpeechRecInstance;
        }
      ).SpeechRecognition ||
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecInstance;
        }
      ).webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      showToast('Speech input unsupported in this browser — type your command below.', 'info');
      return;
    }

    try {
      const rec = new SpeechRecCtor();
      rec.lang = 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() || '';
        if (transcript) {
          setCommandInput(transcript);
          void handleRunCommand(transcript);
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  const quickPrompts = [
    'Summarize open approvals, reports, and tickets',
    'Hide student profiles from each other',
    'Publish an urgent popup announcement for MDCAT mock test tonight',
    'Create a Biology flashcard on Cardiac Cycle',
    'Open Calling & Privacy tab',
  ];

  const latestAssistant = useMemo(() => {
    const reversed = [...messages].reverse();
    return reversed.find((m) => m.role === 'assistant');
  }, [messages]);

  return (
    <section
      aria-label="Inbuilt Owner AI Assistant"
      className="rounded-3xl border border-amber-300/70 bg-gradient-to-br from-emerald-950 via-emerald-900 to-slate-900 text-white p-5 sm:p-6 shadow-md space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-amber-400/20 border border-amber-300/40 flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5 text-amber-300" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold flex items-center gap-2">
              Inbuilt Owner AI Command &amp; Control
              <Sparkles className="w-4 h-4 text-amber-300" aria-hidden="true" />
            </h2>
            <p className="text-xs text-emerald-100/80">
              Speak or chat directly to call any student, publish books/announcements, manage privacy &amp; calls, approve submissions, or inspect live stats.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {mode === 'compact' && onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('ai-assistant')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-emerald-950 hover:bg-amber-300"
            >
              Open Full AI Workspace
            </button>
          )}
          {mode === 'full' && (
            <button
              type="button"
              onClick={() =>
                setMessages([
                  {
                    id: 'welcome',
                    role: 'assistant',
                    text: 'Conversation cleared. Ready for your next Owner Console instruction.',
                    timestamp: 'Now',
                  },
                ])
              }
              className="inline-flex items-center gap-1 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={() => setSpeakReplies((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
          >
            <Volume2 className="w-3.5 h-3.5 text-amber-300" />
            Voice: {speakReplies ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* Quick Prompts & Dial Shortcut in Full Workspace Mode */}
      {mode === 'full' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {quickPrompts.map((qp) => (
              <button
                key={qp}
                type="button"
                disabled={running}
                onClick={() => void handleRunCommand(qp)}
                className="rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-emerald-50 hover:bg-white/20 transition-colors"
              >
                {qp}
              </button>
            ))}
            {mergedAccounts
              .filter((a) => a.uid !== ownerUid)
              .slice(0, 3)
              .map((acc) => (
                <button
                  key={acc.uid}
                  type="button"
                  onClick={() => void startCall(acc.uid, acc.name)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-400/15 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-400/25"
                >
                  <Phone className="w-3 h-3" />
                  Call {acc.name}
                </button>
              ))}
          </div>

          {/* Multi-turn Chat Log */}
          <div className="rounded-2xl border border-white/15 bg-black/25 p-4 space-y-3 max-h-[380px] overflow-y-auto">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs sm:text-sm space-y-1.5 ${
                    msg.role === 'user'
                      ? 'bg-amber-400 text-emerald-950 font-semibold'
                      : 'bg-white/10 text-emerald-50 border border-white/15'
                  }`}
                >
                  <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                  {msg.applied && msg.applied.length > 0 && (
                    <div className="pt-1.5 border-t border-white/15 space-y-1">
                      {msg.applied.map((item, idx) => (
                        <p
                          key={idx}
                          className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-200"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span>{item}</span>
                        </p>
                      ))}
                    </div>
                  )}
                </div>
                <span className="text-[10px] text-emerald-200/70 mt-1 px-1 font-mono-tabular">
                  {msg.role === 'user' ? 'Super Owner' : 'Inbuilt Owner AI'} · {msg.timestamp}
                </span>
              </div>
            ))}
            {running && (
              <p className="text-xs text-amber-200 font-medium animate-pulse">
                Executing Owner AI instruction...
              </p>
            )}
          </div>
        </div>
      )}

      {/* Command Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleRunCommand();
        }}
        className="flex flex-wrap items-center gap-2"
      >
        <button
          type="button"
          onClick={toggleMic}
          className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
            listening
              ? 'bg-rose-600 text-white animate-pulse'
              : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
          }`}
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          {listening ? 'Listening...' : 'Speak Command'}
        </button>

        <input
          type="text"
          value={commandInput}
          onChange={(e) => setCommandInput(e.target.value)}
          placeholder='Ask or instruct: "Call Ali", "Hide student profiles", "Create Biology notes on Enzymes", "Summarize open reports"'
          className="flex-1 min-w-[220px] min-h-[44px] rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-sm text-white placeholder:text-emerald-200/70 focus:outline-none focus:border-amber-300"
        />

        <button
          type="submit"
          disabled={running || !commandInput.trim()}
          className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
        >
          <Send className="w-4 h-4" />
          {running ? 'Applying...' : 'Execute'}
        </button>
      </form>

      {/* Compact Latest Reply Preview */}
      {mode === 'compact' && latestAssistant && latestAssistant.id !== 'welcome' && (
        <div className="rounded-2xl border border-white/15 bg-black/25 p-3.5 space-y-2 text-xs">
          <p className="text-emerald-100 font-medium">{latestAssistant.text}</p>
          {latestAssistant.applied && latestAssistant.applied.length > 0 && (
            <div className="space-y-1 pt-1 border-t border-white/10">
              {latestAssistant.applied.map((item, idx) => (
                <p key={idx} className="inline-flex items-center gap-1.5 text-amber-200 mr-3">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  {item}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
