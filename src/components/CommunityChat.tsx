import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  FileText,
  Flag,
  Hash,
  Image as ImageIcon,
  Link2,
  Lock,
  Maximize2,
  MessageCircle,
  Mic,
  Palette,
  Paperclip,
  Phone,
  Plus,
  Send,
  Trash2,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import { useNotifications } from '../contexts/NotificationContext';
import { usePresence } from '../contexts/PresenceContext';
import { useToast } from '../contexts/ToastContext';
import {
  deleteChatMessage,
  ensureDefaultStudyRooms,
  markThreadRead,
  openOrCreateDmThread,
  sendChatMessage,
  subscribeThreadMessages,
  toggleChatMessageReaction,
  uploadCommunityAttachment,
} from '../lib/communityService';
import { playRingtone } from '../lib/notificationService';
import {
  FIELD_LIMITS,
  formatFileSize,
  formatRelativeTime,
  formatTimestampWithTime,
  validateCommunityMediaFile,
  validateExternalPdfUrl,
} from '../lib/validation';
import type {
  ChatMessage,
  ChatReadCursor,
  ChatThread,
  CommunityAttachmentType,
  CommunityProfile,
  EcosystemSettings,
} from '../types/library';
import { AttachmentPreview } from './AttachmentPreview';
import {
  type ChatWallpaperConfig,
  ChatWallpaperModal,
  DEFAULT_CHAT_WALLPAPER,
  getChatWallpaperSurfaceStyle,
  loadChatWallpaper,
  saveChatWallpaper,
} from './ChatWallpaperModal';
import { CommunityAvatar } from './CommunityAvatar';
import { EmojiReactionBar } from './EmojiReactionBar';
import { useLiveCalls } from './LiveCallManager';
import { canViewStudentProfile } from '../lib/callAndLectureService';
import type { ReportTargetPayload } from './ReportModal';
import { VoiceNoteRecorder } from './VoiceNoteRecorder';

interface CommunityChatProps {
  currentUserProfile: CommunityProfile;
  isAdmin: boolean;
  ecosystemSettings?: EcosystemSettings | null;
  studyRooms: ChatThread[];
  dmThreads: ChatThread[];
  readCursors: Record<string, ChatReadCursor>;
  profiles: CommunityProfile[];
  profilesMap: Map<string, CommunityProfile>;
  requestedThread: ChatThread | null;
  requestedThreadId?: string | null;
  onConsumeRequestedThread: () => void;
  onConsumeRequestedThreadId?: () => void;
  onReportContent: (target: ReportTargetPayload) => void;
  onFullScreenChange?: (active: boolean) => void;
}

const MESSAGES_PAGE_SIZE = 40;

export function isThreadUnread(
  thread: ChatThread,
  readCursors: Record<string, ChatReadCursor>,
  currentUserId: string
): boolean {
  if (!thread.lastMessageSenderUid || thread.lastMessageSenderUid === currentUserId) {
    return false;
  }
  const msgMillis = thread.lastMessageAt?.toMillis() ?? 0;
  if (!msgMillis) return false;
  const cursor = readCursors[thread.id];
  const readMillis = cursor?.lastReadAt?.toMillis() ?? 0;
  return msgMillis > readMillis;
}

export function CommunityChat({
  currentUserProfile,
  isAdmin,
  ecosystemSettings,
  studyRooms,
  dmThreads,
  readCursors,
  profiles,
  profilesMap,
  requestedThread,
  requestedThreadId,
  onConsumeRequestedThread,
  onConsumeRequestedThreadId,
  onReportContent,
  onFullScreenChange,
}: CommunityChatProps) {
  const { setActiveChatContext, preferences } = useNotifications();
  const { getPresenceInfo, isFollowing, isFollower, toggleFollow, togglingFollowUid } =
    usePresence();
  const { showToast } = useToast();
  const {
    ecosystemSettings: ctxEcosystemSettings,
    canCallUser,
    startCall,
    activeCall,
  } = useLiveCalls();
  const effectiveSettings = ecosystemSettings ?? ctxEcosystemSettings;

  const [selectedThreadId, setSelectedThreadId] = useState<string>('');
  const [optimisticDmThreads, setOptimisticDmThreads] = useState<ChatThread[]>([]);
  const [fullScreenOpen, setFullScreenOpen] = useState<boolean>(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messageLimit, setMessageLimit] = useState<number>(MESSAGES_PAGE_SIZE);
  const [messagesLoading, setMessagesLoading] = useState<boolean>(false);

  // Per-chat custom wallpaper state
  const [wallpaperConfig, setWallpaperConfig] = useState<ChatWallpaperConfig>(
    DEFAULT_CHAT_WALLPAPER
  );
  const [wallpaperModalOpen, setWallpaperModalOpen] = useState(false);

  // Composer State
  const [textBody, setTextBody] = useState('');
  const [attachedFile, setAttachedFile] = useState<{
    file: File;
    kind: 'image' | 'voice' | 'document';
  } | null>(null);
  const [attachedLink, setAttachedLink] = useState<{ url: string; name: string } | null>(null);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrlDraft, setLinkUrlDraft] = useState('');
  const [linkNameDraft, setLinkNameDraft] = useState('');
  const [showVoiceStudio, setShowVoiceStudio] = useState(false);
  const [sending, setSending] = useState(false);
  const [startingDmUid, setStartingDmUid] = useState<string | null>(null);
  const [uploadPercent, setUploadPercent] = useState(0);
  const cancelUploadRef = useRef<(() => void) | null>(null);
  const bottomAnchorRef = useRef<HTMLDivElement | null>(null);
  const prevScrollThreadIdRef = useRef<string>('');

  // New DM Student Picker Modal
  const [dmPickerOpen, setDmPickerOpen] = useState(false);
  const [dmSearch, setDmSearch] = useState('');

  // Ensure default study rooms exist once authenticated
  useEffect(() => {
    void ensureDefaultStudyRooms();
  }, []);

  const mergedDmThreads = useMemo(() => {
    const map = new Map<string, ChatThread>();
    optimisticDmThreads.forEach((t) => map.set(t.id, t));
    dmThreads.forEach((t) => map.set(t.id, t));
    return Array.from(map.values());
  }, [dmThreads, optimisticDmThreads]);

  const allThreads = useMemo(
    () => [...studyRooms, ...mergedDmThreads],
    [studyRooms, mergedDmThreads]
  );

  // Report active thread only while actively viewing full-screen chat
  useEffect(() => {
    setActiveChatContext('chat', fullScreenOpen ? selectedThreadId : '');
    onFullScreenChange?.(fullScreenOpen);
    return () => {
      setActiveChatContext('chat', '');
      onFullScreenChange?.(false);
    };
  }, [fullScreenOpen, selectedThreadId, setActiveChatContext, onFullScreenChange]);

  // Auto-select & immediately open full-screen when a DM/urgent thread is requested
  useEffect(() => {
    if (requestedThread) {
      setOptimisticDmThreads((prev) =>
        prev.some((t) => t.id === requestedThread.id) ? prev : [requestedThread, ...prev]
      );
      setSelectedThreadId(requestedThread.id);
      setMessageLimit(MESSAGES_PAGE_SIZE);
      setFullScreenOpen(true);
      onConsumeRequestedThread();
      return;
    }
    if (requestedThreadId) {
      const found = allThreads.find((t) => t.id === requestedThreadId);
      if (found) {
        setSelectedThreadId(found.id);
        setMessageLimit(MESSAGES_PAGE_SIZE);
        setFullScreenOpen(true);
        onConsumeRequestedThreadId?.();
        return;
      }
    }
    if (!selectedThreadId && studyRooms.length > 0) {
      setSelectedThreadId(studyRooms[0].id);
    }
  }, [
    requestedThread,
    requestedThreadId,
    allThreads,
    selectedThreadId,
    studyRooms,
    onConsumeRequestedThread,
    onConsumeRequestedThreadId,
  ]);

  const activeThread = useMemo(
    () => allThreads.find((t) => t.id === selectedThreadId) || null,
    [allThreads, selectedThreadId]
  );

  // Load saved wallpaper whenever active conversation changes
  useEffect(() => {
    if (!currentUserProfile.uid || !activeThread?.id) {
      setWallpaperConfig(DEFAULT_CHAT_WALLPAPER);
      return;
    }
    setWallpaperConfig(loadChatWallpaper(currentUserProfile.uid, activeThread.id));
  }, [currentUserProfile.uid, activeThread?.id]);

  // Escape key returns smoothly from full-screen chat to inbox list
  useEffect(() => {
    if (!fullScreenOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !wallpaperModalOpen && !dmPickerOpen) {
        setFullScreenOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullScreenOpen, wallpaperModalOpen, dmPickerOpen]);

  const handleUpdateWallpaper = (nextConfig: ChatWallpaperConfig) => {
    setWallpaperConfig(nextConfig);
    if (currentUserProfile.uid && activeThread?.id) {
      const ok = saveChatWallpaper(currentUserProfile.uid, activeThread.id, nextConfig);
      if (!ok) {
        showToast(
          'Device storage full',
          'error',
          'Choose a curated preset background or a smaller image.'
        );
      }
    }
  };

  const wallpaperSurface = useMemo(
    () => getChatWallpaperSurfaceStyle(wallpaperConfig),
    [wallpaperConfig]
  );

  const chatPopSeenRef = useRef<Set<string>>(new Set());
  const chatPopInitRef = useRef<string>('');
  const soundEnabledRef = useRef(preferences.soundEnabled);
  soundEnabledRef.current = preferences.soundEnabled;
  const dmToneRef = useRef(preferences.dmRingtone);
  dmToneRef.current = preferences.dmRingtone;
  const roomToneRef = useRef(preferences.roomRingtone);
  roomToneRef.current = preferences.roomRingtone;

  // Subscribe only to messages of the currently active thread
  useEffect(() => {
    if (!activeThread) {
      setMessages([]);
      chatPopInitRef.current = '';
      chatPopSeenRef.current.clear();
      return;
    }
    setMessagesLoading(true);
    chatPopInitRef.current = '';
    chatPopSeenRef.current.clear();
    const currentThreadId = activeThread.id;
    const currentThreadType = activeThread.threadType;
    const unsub = subscribeThreadMessages(currentThreadId, messageLimit, (items) => {
      if (chatPopInitRef.current !== currentThreadId) {
        chatPopInitRef.current = currentThreadId;
        items.forEach((m) => chatPopSeenRef.current.add(m.id));
      } else {
        let hasNewIncoming = false;
        items.forEach((m) => {
          if (!chatPopSeenRef.current.has(m.id)) {
            chatPopSeenRef.current.add(m.id);
            if (m.senderUid !== currentUserProfile.uid) {
              hasNewIncoming = true;
            }
          }
        });
        if (hasNewIncoming && soundEnabledRef.current) {
          playRingtone(
            currentThreadType === 'dm'
              ? dmToneRef.current || 'elegant-pop'
              : roomToneRef.current || 'messenger-tone'
          );
        }
      }
      setMessages(items);
      setMessagesLoading(false);
      if (fullScreenOpen) {
        void markThreadRead(currentUserProfile.uid, currentThreadId);
      }
    });
    return () => unsub();
  }, [activeThread?.id, messageLimit, currentUserProfile.uid, fullScreenOpen]);

  // Instant jump on thread open, smooth scroll on new messages
  useEffect(() => {
    const threadId = activeThread?.id || '';
    if (!fullScreenOpen || !threadId) return;
    const isThreadSwitch = prevScrollThreadIdRef.current !== threadId;
    prevScrollThreadIdRef.current = threadId;
    bottomAnchorRef.current?.scrollIntoView({
      behavior: isThreadSwitch ? 'auto' : 'smooth',
    });
  }, [messages.length, activeThread?.id, fullScreenOpen]);

  const getThreadDisplayInfo = (thread: ChatThread) => {
    if (thread.threadType === 'room') {
      return {
        name: thread.title,
        subtitle: thread.subject,
        peerUid: '',
        peerProfile: null as CommunityProfile | null,
      };
    }
    const peerUid =
      thread.participantUids.find((uid) => uid !== currentUserProfile.uid) || '';
    const peerProfile = profilesMap.get(peerUid) || null;
    const peerIdx = thread.participantUids.indexOf(peerUid);
    const fallbackName =
      peerIdx >= 0 ? thread.participantNames[peerIdx] : thread.title;
    return {
      name: peerProfile?.displayName || fallbackName || 'Direct Message',
      subtitle: peerProfile?.studyTrack || 'Private Study Chat',
      peerUid,
      peerProfile,
    };
  };

  const handleOpenThreadFullScreen = (threadId: string) => {
    setSelectedThreadId(threadId);
    setMessageLimit(MESSAGES_PAGE_SIZE);
    setFullScreenOpen(true);
    void markThreadRead(currentUserProfile.uid, threadId);
  };

  const handleSelectAttachment = (
    e: React.ChangeEvent<HTMLInputElement>,
    expectedKind?: 'image' | 'voice' | 'document'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const { validKind, error } = validateCommunityMediaFile(file, expectedKind);
    if (!validKind || validKind === 'video' || error) {
      showToast('Unsupported attachment', 'error', error || undefined);
      return;
    }
    setAttachedFile({ file, kind: validKind });
    setAttachedLink(null);
    setShowLinkInput(false);
    setShowVoiceStudio(false);
  };

  const handleAttachDriveLink = () => {
    const cleanUrl = linkUrlDraft.trim();
    const err = validateExternalPdfUrl(cleanUrl);
    if (err) {
      showToast('Invalid link', 'error', err);
      return;
    }
    const label = linkNameDraft.trim() || 'Shared Study Link';
    setAttachedLink({
      url: cleanUrl,
      name: label.slice(0, FIELD_LIMITS.communityPost.attachmentNameMax),
    });
    setAttachedFile(null);
    setShowVoiceStudio(false);
    setShowLinkInput(false);
    setLinkUrlDraft('');
    setLinkNameDraft('');
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || sending) return;
    if (!textBody.trim() && !attachedFile && !attachedLink) return;

    setSending(true);
    setUploadPercent(0);
    try {
      let attachmentMeta:
        | {
            attachmentType: CommunityAttachmentType;
            attachmentUrl: string;
            attachmentStoragePath: string;
            attachmentName: string;
            attachmentMimeType: string;
            attachmentSizeBytes: number;
          }
        | undefined;

      if (attachedLink) {
        attachmentMeta = {
          attachmentType: 'document',
          attachmentUrl: attachedLink.url,
          attachmentStoragePath: 'external_link',
          attachmentName: attachedLink.name,
          attachmentMimeType: 'application/pdf',
          attachmentSizeBytes: 0,
        };
      } else if (attachedFile) {
        attachmentMeta = await uploadCommunityAttachment({
          file: attachedFile.file,
          kind: attachedFile.kind,
          userId: currentUserProfile.uid,
          onProgress: setUploadPercent,
          onCancelReady: (fn) => {
            cancelUploadRef.current = fn;
          },
        });
      }

      await sendChatMessage({
        thread: activeThread,
        sender: currentUserProfile,
        body: textBody,
        ...(attachmentMeta || {}),
      });

      setTextBody('');
      setAttachedFile(null);
      setAttachedLink(null);
      setShowLinkInput(false);
      setShowVoiceStudio(false);
    } catch (error) {
      showToast(
        'Message not sent',
        'error',
        error instanceof Error ? error.message : undefined
      );
    } finally {
      setSending(false);
      setUploadPercent(0);
      cancelUploadRef.current = null;
    }
  };

  const handleStartDm = async (target: CommunityProfile) => {
    if (startingDmUid) return;
    setStartingDmUid(target.uid);
    try {
      const thread = await openOrCreateDmThread(currentUserProfile, target);
      setOptimisticDmThreads((prev) =>
        prev.some((t) => t.id === thread.id) ? prev : [thread, ...prev]
      );
      setSelectedThreadId(thread.id);
      setMessageLimit(MESSAGES_PAGE_SIZE);
      setFullScreenOpen(true);
      setDmPickerOpen(false);
      setDmSearch('');
    } catch (error) {
      showToast(
        'Cannot open chat',
        'error',
        error instanceof Error ? error.message : undefined
      );
    } finally {
      setStartingDmUid(null);
    }
  };

  const eligibleDmPeers = useMemo(() => {
    const q = dmSearch.trim().toLowerCase();
    return profiles
      .filter((p) => {
        if (p.uid === currentUserProfile.uid || p.allowDirectMessages === false) return false;
        return canViewStudentProfile({
          viewerUid: currentUserProfile.uid,
          targetUid: p.uid,
          viewerIsAdmin: isAdmin,
          targetIsOfficialAdmin: Boolean(p.isOfficialAdmin || p.badge === 'Official Admin'),
          settings: effectiveSettings,
        });
      })
      .filter((p) => {
        if (!q) return true;
        return `${p.displayName} ${p.studyTrack} ${p.bio}`.toLowerCase().includes(q);
      });
  }, [profiles, currentUserProfile.uid, dmSearch, isAdmin, effectiveSettings]);

  const activeInfo = activeThread ? getThreadDisplayInfo(activeThread) : null;
  const canViewActivePeer =
    activeThread?.threadType === 'dm' && activeInfo?.peerUid
      ? canViewStudentProfile({
          viewerUid: currentUserProfile.uid,
          targetUid: activeInfo.peerUid,
          viewerIsAdmin: isAdmin,
          targetIsOfficialAdmin: Boolean(
            activeInfo.peerProfile?.isOfficialAdmin || activeInfo.peerProfile?.badge === 'Official Admin'
          ),
          settings: effectiveSettings,
        })
      : false;

  return (
    <div className="rounded-3xl border border-slate-200 bg-white overflow-hidden shadow-xs">
      {/* Study Rooms & Private Messages Inbox */}
      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
        <aside
          aria-label="Chat rooms and conversations"
          className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col bg-[#F9FCFA] overflow-hidden"
        >
          <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2 bg-white">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Study Rooms &amp; DMs
              </h2>
              <p className="text-xs text-slate-500">
                Tap any conversation for full-screen chat · Voice notes, photos &amp; PDFs
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDmPickerOpen(true)}
              className="min-h-[40px] inline-flex items-center gap-1 rounded-xl bg-emerald-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              New DM
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-5 max-h-[70vh]">
            {/* Subject Study Rooms */}
            <div className="space-y-1.5">
              <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Subject Study Rooms
              </p>
              {studyRooms.map((room) => {
                const selected = room.id === selectedThreadId;
                const unread = isThreadUnread(room, readCursors, currentUserProfile.uid);
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => handleOpenThreadFullScreen(room.id)}
                    className={`w-full min-h-[56px] rounded-2xl px-3 py-2.5 flex items-start justify-between gap-2.5 text-left transition-colors ${
                      selected
                        ? 'bg-emerald-800 text-white shadow-xs'
                        : 'bg-white border border-slate-200/80 text-slate-800 hover:border-emerald-300'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          selected
                            ? 'bg-white/15 text-white'
                            : 'bg-emerald-50 text-emerald-800'
                        }`}
                      >
                        <Hash className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold truncate">{room.title}</p>
                        <p
                          className={`text-xs truncate ${
                            selected ? 'text-emerald-100/90' : 'text-slate-500'
                          }`}
                        >
                          {room.lastMessageText || room.subject}
                        </p>
                      </div>
                    </div>

                    {unread && (
                      <span
                        title="Unread messages"
                        className="w-2.5 h-2.5 rounded-full bg-amber-400 shrink-0 mt-1.5"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Direct Messages */}
            <div className="space-y-1.5">
              <div className="px-2 flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Private Messages
                </p>
                <span className="text-[11px] font-mono-tabular text-slate-400">
                  {mergedDmThreads.length}
                </span>
              </div>

              {mergedDmThreads.length === 0 ? (
                <p className="px-2 py-2 text-xs text-slate-500">
                  Tap &ldquo;New DM&rdquo; to message a classmate privately.
                </p>
              ) : (
                mergedDmThreads.map((dm) => {
                  const selected = dm.id === selectedThreadId;
                  const unread = isThreadUnread(dm, readCursors, currentUserProfile.uid);
                  const info = getThreadDisplayInfo(dm);
                  const dmPresence = info.peerUid ? getPresenceInfo(info.peerUid) : null;
                  return (
                    <button
                      key={dm.id}
                      type="button"
                      onClick={() => handleOpenThreadFullScreen(dm.id)}
                      className={`w-full min-h-[56px] rounded-2xl px-3 py-2.5 flex items-start justify-between gap-2.5 text-left transition-colors ${
                        selected
                          ? 'bg-emerald-800 text-white shadow-xs'
                          : 'bg-white border border-slate-200/80 text-slate-800 hover:border-emerald-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CommunityAvatar
                          name={info.name}
                          avatarType={info.peerProfile?.avatarType}
                          avatarIcon={info.peerProfile?.avatarIcon}
                          avatarColor={info.peerProfile?.avatarColor}
                          avatarUrl={info.peerProfile?.avatarUrl}
                          size="sm"
                          presenceState={
                            dmPresence?.canView
                              ? dmPresence.online
                                ? 'online'
                                : 'offline'
                              : null
                          }
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-bold truncate">{info.name}</p>
                          <p
                            className={`text-xs truncate ${
                              selected ? 'text-emerald-100/90' : 'text-slate-500'
                            }`}
                          >
                            {dm.lastMessageText || 'Private chat'}
                          </p>
                        </div>
                      </div>
                      {unread && (
                        <span
                          title="Unread messages"
                          className="w-2.5 h-2.5 rounded-full bg-amber-400 shrink-0 mt-1.5"
                        />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </aside>

        {/* Right Desktop Inbox Welcome / Quick Resume */}
        <section
          aria-label="Conversation launch panel"
          className="hidden lg:flex lg:col-span-7 flex-col items-center justify-center p-10 text-center bg-gradient-to-br from-[#F6FAF8] to-white space-y-4"
        >
          <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center">
            <MessageCircle className="w-8 h-8" aria-hidden="true" />
          </div>
          {activeThread && activeInfo ? (
            <>
              <div className="space-y-1 max-w-md">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Full-Screen Study Chat Ready
                </p>
                <h3 className="font-display text-xl font-extrabold text-slate-900">
                  {activeInfo.name}
                </h3>
                <p className="text-sm text-slate-600">
                  Open this conversation across the entire screen with custom backgrounds, voice notes, photos, and PDFs.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => handleOpenThreadFullScreen(activeThread.id)}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 transition-colors"
                >
                  <Maximize2 className="w-4 h-4" aria-hidden="true" />
                  Open Full-Screen Chat
                </button>
                <button
                  type="button"
                  onClick={() => setDmPickerOpen(true)}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Message Another Student
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-1.5 max-w-sm">
              <Users className="w-10 h-10 text-emerald-700/60 mx-auto" />
              <p className="font-display text-base font-bold text-slate-800">
                Select a Study Room or Student Chat
              </p>
              <p className="text-xs text-slate-500">
                Collaborate smoothly in full-screen with voice notes, photos, PDFs, and Drive/YouTube links.
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Full-Screen Active Conversation Overlay (Mobile + Desktop) */}
      {fullScreenOpen && activeThread && activeInfo && (
        <section
          aria-label={`Chat with ${activeInfo.name}`}
          className="fixed inset-0 z-50 h-[100dvh] w-full flex flex-col bg-white overflow-hidden"
        >
          {/* Thread Header */}
          <header className="pt-[max(0.65rem,env(safe-area-inset-top))] pb-3 px-3 sm:px-6 border-b border-slate-200 flex items-center justify-between gap-2 bg-white/95 backdrop-blur-md shrink-0 shadow-2xs">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setFullScreenOpen(false)}
                aria-label="Back to chat list"
                className="min-h-[44px] px-2.5 sm:px-3 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline text-xs font-bold">Chats</span>
              </button>

              {activeThread.threadType === 'dm' ? (
                <CommunityAvatar
                  name={activeInfo.name}
                  avatarType={activeInfo.peerProfile?.avatarType}
                  avatarIcon={activeInfo.peerProfile?.avatarIcon}
                  avatarColor={activeInfo.peerProfile?.avatarColor}
                  avatarUrl={activeInfo.peerProfile?.avatarUrl}
                  size="sm"
                  presenceState={(() => {
                    if (!activeInfo.peerUid) return null;
                    const p = getPresenceInfo(activeInfo.peerUid);
                    return p.canView ? (p.online ? 'online' : 'offline') : null;
                  })()}
                />
              ) : (
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                  <Hash className="w-4 h-4" aria-hidden="true" />
                </div>
              )}

              <div className="min-w-0">
                <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
                  {activeInfo.name}
                </h3>
                <p className="text-xs text-slate-500 flex items-center gap-1.5 truncate">
                  {activeThread.threadType === 'dm' && (
                    <Lock className="w-3 h-3 text-emerald-700 shrink-0" aria-hidden="true" />
                  )}
                  {(() => {
                    if (activeThread.threadType !== 'dm' || !activeInfo.peerUid) {
                      return <span>{activeInfo.subtitle}</span>;
                    }
                    const p = getPresenceInfo(activeInfo.peerUid);
                    if (p.canView) {
                      return (
                        <span className={p.online ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                          {p.online ? 'Online now' : p.label}
                        </span>
                      );
                    }
                    return <span>{activeInfo.subtitle}</span>;
                  })()}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {activeThread.threadType === 'dm' &&
                activeInfo.peerUid &&
                canCallUser(activeInfo.peerUid) && (
                  <button
                    type="button"
                    disabled={Boolean(activeCall)}
                    onClick={() => void startCall(activeInfo.peerUid, activeInfo.name)}
                    title={
                      activeCall ? 'Audio call currently in progress' : 'Start live audio call'
                    }
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50 transition-colors"
                  >
                    <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">
                      {activeCall ? 'In Call' : 'Audio Call'}
                    </span>
                  </button>
                )}

              {activeThread.threadType === 'dm' && activeInfo.peerUid && canViewActivePeer && (
                <button
                  type="button"
                  disabled={togglingFollowUid === activeInfo.peerUid}
                  onClick={() =>
                    void toggleFollow(activeInfo.peerUid, activeInfo.name).catch(() => undefined)
                  }
                  className={`min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                    isFollowing(activeInfo.peerUid)
                      ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  }`}
                >
                  {isFollowing(activeInfo.peerUid)
                    ? isFollower(activeInfo.peerUid)
                      ? 'Mutual'
                      : 'Following'
                    : isFollower(activeInfo.peerUid)
                    ? 'Follow Back'
                    : 'Follow'}
                </button>
              )}

              <button
                type="button"
                onClick={() => setWallpaperModalOpen(true)}
                title="Change chat background"
                aria-label="Change chat background"
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50/90 px-3 py-1.5 text-xs font-bold text-emerald-950 hover:bg-amber-100 transition-colors"
              >
                <Palette className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Background</span>
              </button>

              <span className="hidden md:inline text-xs text-slate-400 font-mono-tabular pl-1">
                {messages.length} msg{messages.length === 1 ? '' : 's'}
              </span>
            </div>
          </header>

          {/* Message Feed with Per-Chat Custom Background */}
          <div
            style={wallpaperSurface.containerStyle}
            className="flex-1 overflow-y-auto overscroll-contain scroll-smooth p-3 sm:p-5 space-y-3"
          >
            {messages.length >= messageLimit && (
              <div className="text-center pb-2">
                <button
                  type="button"
                  onClick={() => setMessageLimit((prev) => prev + MESSAGES_PAGE_SIZE)}
                  className="min-h-[38px] rounded-xl border border-slate-200/80 bg-white/95 backdrop-blur-xs px-4 py-1.5 text-xs font-semibold text-slate-800 hover:bg-white shadow-2xs"
                >
                  Load Older Messages
                </button>
              </div>
            )}

            {messagesLoading && messages.length === 0 ? (
              <div className="max-w-xs mx-auto rounded-2xl bg-white/90 backdrop-blur-xs px-4 py-3 text-center shadow-2xs my-10">
                <p className="text-xs font-semibold text-slate-700">Loading conversation...</p>
              </div>
            ) : messages.length === 0 ? (
              <div className="max-w-sm mx-auto rounded-2xl bg-white/92 backdrop-blur-xs border border-slate-200/70 p-6 text-center space-y-2 my-12 shadow-xs">
                <MessageCircle className="w-8 h-8 text-emerald-700 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">
                  Start the study conversation!
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Send text, voice notes, photos, study documents, or Drive/YouTube links. You can also customize this chat&apos;s background above.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isMine = msg.senderUid === currentUserProfile.uid;
                const liveSender = profilesMap.get(msg.senderUid);
                const senderName = liveSender?.displayName || msg.senderName;
                const canDelete = isMine || isAdmin;

                return (
                  <div
                    key={msg.id}
                    className={`flex items-end gap-2 ${
                      isMine ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    {!isMine && (
                      <CommunityAvatar
                        name={senderName}
                        avatarType={liveSender?.avatarType ?? msg.senderAvatarType}
                        avatarIcon={liveSender?.avatarIcon ?? msg.senderAvatarIcon}
                        avatarColor={liveSender?.avatarColor ?? msg.senderAvatarColor}
                        avatarUrl={liveSender?.avatarUrl ?? msg.senderAvatarUrl}
                        size="xs"
                      />
                    )}

                    <div
                      className={`max-w-[85%] sm:max-w-[72%] rounded-2xl p-3 space-y-2 shadow-sm ${
                        isMine
                          ? 'bg-emerald-800 text-white rounded-br-sm'
                          : 'bg-white/95 backdrop-blur-xs border border-slate-200/80 text-slate-900 rounded-bl-sm'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3 text-[11px]">
                        <span
                          className={`font-semibold ${
                            isMine ? 'text-emerald-100' : 'text-emerald-800'
                          }`}
                        >
                          {isMine ? 'You' : senderName}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span
                            title={formatTimestampWithTime(msg.createdAt)}
                            className={isMine ? 'text-emerald-200/80' : 'text-slate-400'}
                          >
                            {formatRelativeTime(msg.createdAt)}
                          </span>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => deleteChatMessage(msg)}
                              aria-label="Delete message"
                              className={`p-0.5 rounded ${
                                isMine
                                  ? 'text-emerald-200 hover:text-white'
                                  : 'text-slate-400 hover:text-rose-600'
                              }`}
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                          {!isMine && (
                            <button
                              type="button"
                              onClick={() =>
                                onReportContent({
                                  targetType: 'message',
                                  targetId: msg.id,
                                  parentId: msg.threadId,
                                  targetPreview: `${senderName}: ${msg.body || msg.attachmentName}`,
                                  targetAuthorUid: msg.senderUid,
                                })
                              }
                              aria-label="Report message"
                              className="p-0.5 text-slate-400 hover:text-amber-700"
                            >
                              <Flag className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      {msg.body && (
                        <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
                          {msg.body}
                        </p>
                      )}

                      {msg.attachmentType !== 'none' && msg.attachmentUrl && (
                        <div className={isMine ? 'text-slate-900' : ''}>
                          <AttachmentPreview
                            attachmentType={msg.attachmentType}
                            attachmentUrl={msg.attachmentUrl}
                            attachmentName={msg.attachmentName}
                            attachmentMimeType={msg.attachmentMimeType}
                            attachmentSizeBytes={msg.attachmentSizeBytes}
                            attachmentStoragePath={msg.attachmentStoragePath}
                            compact
                          />
                        </div>
                      )}

                      <EmojiReactionBar
                        reactions={msg.reactions}
                        currentUserId={currentUserProfile.uid}
                        inverted={isMine}
                        align={isMine ? 'right' : 'left'}
                        onToggleEmoji={async (emoji) => {
                          try {
                            await toggleChatMessageReaction({
                              threadId: msg.threadId,
                              messageId: msg.id,
                              userId: currentUserProfile.uid,
                              emoji,
                            });
                          } catch (err) {
                            showToast(
                              'Reaction failed',
                              'error',
                              err instanceof Error ? err.message : undefined
                            );
                          }
                        }}
                      />
                    </div>
                  </div>
                );
              })
            )}
            <div ref={bottomAnchorRef} />
          </div>

          {/* Chat Composer */}
          <form
            onSubmit={handleSendMessage}
            className="p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-slate-200 bg-white/95 backdrop-blur-md shrink-0 space-y-2.5"
          >
            {showVoiceStudio && (
              <VoiceNoteRecorder
                compact
                onAttachVoice={(file) => {
                  const { validKind, error } = validateCommunityMediaFile(file, 'voice');
                  if (!validKind || validKind === 'video' || error) {
                    showToast('Invalid voice note', 'error', error || undefined);
                    return;
                  }
                  setAttachedFile({ file, kind: 'voice' });
                  setAttachedLink(null);
                  setShowVoiceStudio(false);
                }}
                onCancel={() => setShowVoiceStudio(false)}
              />
            )}

            {showLinkInput && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs font-bold text-emerald-950">
                  <span className="inline-flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    Attach Drive or YouTube Link (0 MB RAM)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowLinkInput(false)}
                    className="font-semibold text-slate-600 hover:underline"
                  >
                    Close
                  </button>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={linkUrlDraft}
                    onChange={(e) => setLinkUrlDraft(e.target.value)}
                    placeholder="https://drive.google.com/... or https://youtube.com/..."
                    className="flex-1 min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs focus:border-emerald-700 focus:outline-none"
                  />
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.communityPost.attachmentNameMax}
                    value={linkNameDraft}
                    onChange={(e) => setLinkNameDraft(e.target.value)}
                    placeholder="Title (optional)"
                    className="sm:w-44 min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs focus:border-emerald-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAttachDriveLink}
                    className="min-h-[38px] rounded-lg bg-emerald-800 px-3.5 py-1 text-xs font-semibold text-white hover:bg-emerald-900 shrink-0"
                  >
                    Attach
                  </button>
                </div>
              </div>
            )}

            {attachedFile && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-950 truncate">
                  <Paperclip className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  {attachedFile.file.name} ({formatFileSize(attachedFile.file.size)})
                </span>
                <button
                  type="button"
                  onClick={() => setAttachedFile(null)}
                  disabled={sending}
                  className="font-semibold text-rose-700 hover:underline shrink-0"
                >
                  Remove
                </button>
              </div>
            )}

            {attachedLink && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-950 truncate">
                  <Link2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  {attachedLink.name} (Shared Link)
                </span>
                <button
                  type="button"
                  onClick={() => setAttachedLink(null)}
                  disabled={sending}
                  className="font-semibold text-rose-700 hover:underline shrink-0"
                >
                  Remove
                </button>
              </div>
            )}

            {sending && attachedFile && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs text-slate-600 font-semibold">
                  <span className="inline-flex items-center gap-1">
                    <UploadCloud className="w-3.5 h-3.5 text-emerald-700" />
                    Saving {attachedFile.kind}...
                  </span>
                  <span className="font-mono-tabular">{uploadPercent}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full bg-emerald-700 transition-all"
                    style={{ width: `${uploadPercent}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <label
                title="Attach photo"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <ImageIcon className="w-4 h-4 text-emerald-700" />
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(e) => handleSelectAttachment(e, 'image')}
                  className="sr-only"
                  disabled={sending}
                />
              </label>
              <button
                type="button"
                title="Record or attach voice note"
                onClick={() => {
                  setShowVoiceStudio((prev) => !prev);
                  setShowLinkInput(false);
                }}
                disabled={sending}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              >
                <Mic className="w-4 h-4 text-emerald-700" />
              </button>
              <label
                title="Attach document (PDF, DOCX, PPTX, TXT)"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <FileText className="w-4 h-4 text-emerald-700" />
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.md,.csv,.rtf,application/pdf,text/plain"
                  onChange={(e) => handleSelectAttachment(e, 'document')}
                  className="sr-only"
                  disabled={sending}
                />
              </label>
              <button
                type="button"
                title="Attach Drive or YouTube link (0 MB RAM)"
                onClick={() => {
                  setShowLinkInput((prev) => !prev);
                  setShowVoiceStudio(false);
                }}
                disabled={sending}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100"
              >
                <Link2 className="w-4 h-4" />
              </button>

              <input
                type="text"
                maxLength={FIELD_LIMITS.chatMessage.bodyMax}
                value={textBody}
                onChange={(e) => setTextBody(e.target.value)}
                placeholder={`Message ${activeInfo.name}...`}
                className="flex-1 min-w-[150px] min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />

              <button
                type="submit"
                disabled={sending || (!textBody.trim() && !attachedFile && !attachedLink)}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">{sending ? 'Sending...' : 'Send'}</span>
              </button>
            </div>
          </form>

          {/* Per-Chat Wallpaper Modal */}
          <ChatWallpaperModal
            open={wallpaperModalOpen}
            chatTitle={activeInfo.name}
            currentConfig={wallpaperConfig}
            onSelect={handleUpdateWallpaper}
            onClose={() => setWallpaperModalOpen(false)}
          />
        </section>
      )}

      {/* New DM Picker Modal */}
      {dmPickerOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dm-picker-title"
        >
          <div className="bg-white rounded-3xl border border-slate-200 max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 id="dm-picker-title" className="font-display text-lg font-bold text-slate-900">
                Message a Classmate
              </h3>
              <button
                type="button"
                onClick={() => setDmPickerOpen(false)}
                aria-label="Close classmate picker"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <input
              type="search"
              value={dmSearch}
              onChange={(e) => setDmSearch(e.target.value)}
              placeholder="Search student name or track..."
              className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
            />

            <div className="max-h-72 overflow-y-auto space-y-2">
              {eligibleDmPeers.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  No students available for direct messaging right now.
                </p>
              ) : (
                eligibleDmPeers.map((peer) => (
                  <button
                    key={peer.uid}
                    type="button"
                    disabled={startingDmUid !== null}
                    onClick={() => handleStartDm(peer)}
                    className="w-full min-h-[54px] rounded-2xl border border-slate-200 p-2.5 flex items-center justify-between gap-3 text-left hover:border-emerald-400 hover:bg-emerald-50/40 disabled:opacity-60"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <CommunityAvatar
                        name={peer.displayName}
                        avatarType={peer.avatarType}
                        avatarIcon={peer.avatarIcon}
                        avatarColor={peer.avatarColor}
                        avatarUrl={peer.avatarUrl}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {peer.displayName}
                        </p>
                        <p className="text-xs text-slate-500 truncate">{peer.studyTrack}</p>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-emerald-800 shrink-0">
                      {startingDmUid === peer.uid ? 'Opening...' : 'Chat'}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
