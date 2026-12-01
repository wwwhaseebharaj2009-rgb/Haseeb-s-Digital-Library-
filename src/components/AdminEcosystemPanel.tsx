import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clapperboard,
  Eye,
  Film,
  Globe,
  LifeBuoy,
  Lock,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  addSupportInternalNote,
  createStudentStatus,
  createVideoUpdate,
  deleteMdcatShort,
  deleteSafetyAlert,
  deleteStudentStatus,
  deleteSupportTicket,
  deleteVideoUpdate,
  moderateMdcatShort,
  subscribeAccessibleStatuses,
  subscribeAllShortsForAdmin,
  subscribeAllSupportTicketsForAdmin,
  subscribeSafetyAlertsForAdmin,
  subscribeStatusViewers,
  subscribeSupportInternalNotes,
  subscribeVideoUpdates,
  toggleVideoPublished,
  updateSafetyAlertStatus,
  updateSupportTicketByAdmin,
} from '../lib/ecosystemService';
import { compressCommunityImageToDataUrl } from '../lib/coverUtils';
import {
  detectShortMediaPlatform,
  formatTimestampWithTime,
} from '../lib/validation';
import type {
  MdcatShortItem,
  SafetyAlertItem,
  StatusViewRecord,
  StudentStatusItem,
  SupportInternalNote,
  SupportTicket,
  SupportTicketStatus,
  VideoUpdateItem,
} from '../types/library';

export type EcosystemSubTab = 'tickets' | 'shorts' | 'videos' | 'statuses' | 'safety';

export interface AdminEcosystemPanelProps {
  allowedSubTabs?: EcosystemSubTab[];
  initialSubTab?: EcosystemSubTab | null;
  canPublishGlobalStatus?: boolean;
  canModerateStatuses?: boolean;
  canViewStatusAnalytics?: boolean;
}

const TICKET_STATUSES: SupportTicketStatus[] = [
  'New',
  'Under Review',
  'Awaiting Student Response',
  'Resolved',
  'Closed',
];

function TicketInternalNotes({
  ticketId,
  adminUid,
}: {
  ticketId: string;
  adminUid: string;
}) {
  const { showToast } = useToast();
  const [notes, setNotes] = useState<SupportInternalNote[]>([]);
  const [noteInput, setNoteInput] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    return subscribeSupportInternalNotes(ticketId, setNotes);
  }, [ticketId]);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim() || saving) return;
    setSaving(true);
    try {
      await addSupportInternalNote(ticketId, adminUid, noteInput.trim());
      setNoteInput('');
      showToast('Private admin note saved', 'success');
    } catch (err) {
      showToast('Failed to save note', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 space-y-2">
      <p className="text-[11px] font-bold text-amber-950 inline-flex items-center gap-1">
        <Lock className="w-3 h-3" />
        Private Admin Internal Notes (Never visible to students)
      </p>
      {notes.map((n) => (
        <p key={n.id} className="text-xs text-slate-700 bg-white rounded-lg px-2.5 py-1.5 border border-amber-100">
          {n.note}
        </p>
      ))}
      <form onSubmit={handleAddNote} className="flex gap-2">
        <input
          type="text"
          maxLength={1000}
          value={noteInput}
          onChange={(e) => setNoteInput(e.target.value)}
          placeholder="Add internal investigation note..."
          className="flex-1 min-h-[34px] rounded-lg border border-amber-200 bg-white px-2.5 text-xs"
        />
        <button
          type="submit"
          disabled={saving}
          className="min-h-[34px] rounded-lg bg-amber-600 px-3 text-xs font-bold text-white hover:bg-amber-700"
        >
          Save Note
        </button>
      </form>
    </div>
  );
}

function StatusViewersInspector({ statusId }: { statusId: string }) {
  const [viewers, setViewers] = useState<StatusViewRecord[]>([]);
  useEffect(() => {
    return subscribeStatusViewers(statusId, setViewers);
  }, [statusId]);

  if (viewers.length === 0) {
    return (
      <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-100">
        No recorded student views with timestamps yet.
      </p>
    );
  }
  return (
    <div className="pt-2 border-t border-slate-100 space-y-1.5 max-h-40 overflow-y-auto">
      <p className="text-[11px] font-bold text-emerald-900">
        Exact Viewers ({viewers.length}):
      </p>
      {viewers.map((v) => (
        <div
          key={v.viewerUid}
          className="flex items-center justify-between text-[11px] bg-slate-50 rounded-lg px-2.5 py-1"
        >
          <span className="font-semibold text-slate-800 truncate">{v.viewerName}</span>
          <span className="font-mono-tabular text-slate-500 shrink-0">
            {v.viewedAt
              ? formatTimestampWithTime(v.viewedAt)
              : new Date(v.viewedAtMs).toLocaleString()}
          </span>
        </div>
      ))}
    </div>
  );
}

export function AdminEcosystemPanel({
  allowedSubTabs = ['tickets', 'shorts', 'videos', 'statuses', 'safety'],
  initialSubTab = null,
  canPublishGlobalStatus = true,
  canModerateStatuses = true,
  canViewStatusAnalytics = true,
}: AdminEcosystemPanelProps) {
  const { firebaseUser, isAdmin, profile } = useAuth();
  const { showToast } = useToast();

  const [subTab, setSubTab] = useState<EcosystemSubTab>(
    initialSubTab && allowedSubTabs.includes(initialSubTab)
      ? initialSubTab
      : allowedSubTabs[0] || 'tickets'
  );

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<Record<string, SupportTicketStatus>>({});

  const [shorts, setShorts] = useState<MdcatShortItem[]>([]);
  const [rejectReasonDraft, setRejectReasonDraft] = useState<Record<string, string>>({});

  const [videos, setVideos] = useState<VideoUpdateItem[]>([]);
  const [vidTitle, setVidTitle] = useState('');
  const [vidCategory, setVidCategory] = useState('MDCAT Lecture');
  const [vidUrl, setVidUrl] = useState('');
  const [vidDesc, setVidDesc] = useState('');
  const [vidSaving, setVidSaving] = useState(false);

  const [statuses, setStatuses] = useState<StudentStatusItem[]>([]);
  const [expandedViewersId, setExpandedViewersId] = useState<string | null>(null);
  const [globalCaption, setGlobalCaption] = useState('');
  const [globalImageFile, setGlobalImageFile] = useState<File | null>(null);
  const [globalVideoUrl, setGlobalVideoUrl] = useState('');
  const [postingGlobal, setPostingGlobal] = useState(false);

  const [safetyAlerts, setSafetyAlerts] = useState<SafetyAlertItem[]>([]);

  useEffect(() => {
    if (initialSubTab && allowedSubTabs.includes(initialSubTab)) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab, allowedSubTabs]);

  useEffect(() => {
    if (allowedSubTabs.length > 0 && !allowedSubTabs.includes(subTab)) {
      setSubTab(allowedSubTabs[0]);
    }
  }, [allowedSubTabs, subTab]);

  useEffect(() => {
    if (!firebaseUser || !isAdmin) return;
    const u1 = subscribeAllSupportTicketsForAdmin(setTickets);
    const u2 = subscribeAllShortsForAdmin(setShorts);
    const u3 = subscribeVideoUpdates(true, setVideos);
    const u4 = subscribeAccessibleStatuses(firebaseUser.uid, [], true, setStatuses);
    const u5 = subscribeSafetyAlertsForAdmin(setSafetyAlerts);
    return () => {
      u1();
      u2();
      u3();
      u4();
      u5();
    };
  }, [firebaseUser, isAdmin]);

  if (!firebaseUser || !isAdmin) return null;

  const pendingShortsCount = shorts.filter((s) => s.status === 'pending').length;
  const openTicketsCount = tickets.filter((t) => t.status === 'New' || t.status === 'Under Review').length;
  const openSafetyCount = safetyAlerts.filter((a) => a.status === 'open').length;

  const handleCreateVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (vidSaving || !vidTitle.trim()) return;
    setVidSaving(true);
    try {
      await createVideoUpdate({
        title: vidTitle.trim(),
        description: vidDesc.trim(),
        category: vidCategory.trim() || 'MDCAT Lecture',
        sourceType: 'youtube',
        videoUrl: vidUrl.trim(),
        published: true,
        createdBy: firebaseUser.uid,
      });
      showToast('Video Update published', 'success');
      setVidTitle('');
      setVidUrl('');
      setVidDesc('');
    } catch (err) {
      showToast('Publish failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setVidSaving(false);
    }
  };

  const handlePublishGlobalStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (postingGlobal || (!globalCaption.trim() && !globalImageFile && !globalVideoUrl.trim())) {
      return;
    }
    setPostingGlobal(true);
    try {
      const detected = globalVideoUrl.trim() ? detectShortMediaPlatform(globalVideoUrl.trim()) : null;
      await createStudentStatus({
        author: {
          uid: firebaseUser.uid,
          displayName: profile?.fullName || firebaseUser.displayName || 'MDCAT Blaze Admin',
          studyTrack: 'Official Administration',
          bio: '',
          avatarType: 'icon',
          avatarIcon: 'sparkles',
          avatarColor: 'amber',
          avatarUrl: '',
          badge: 'Official Admin',
          allowDirectMessages: false,
          isOfficialAdmin: true,
          updatedAt: null,
        },
        mediaType: globalImageFile ? 'image' : 'text',
        file: globalImageFile,
        externalVideoUrl: detected?.canonicalUrl || globalVideoUrl.trim(),
        caption: globalCaption.trim(),
        bgColor: 'from-emerald-950 via-emerald-800 to-teal-700',
        isGlobal: true,
      });
      setGlobalCaption('');
      setGlobalImageFile(null);
      setGlobalVideoUrl('');
      showToast('Global Broadcast Status published to all students.', 'success');
    } catch (err) {
      showToast('Broadcast failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setPostingGlobal(false);
    }
  };

  const allTabDefs = [
    { id: 'tickets' as const, label: `Support Tickets (${openTicketsCount})`, icon: LifeBuoy },
    { id: 'shorts' as const, label: `Shorts Approvals (${pendingShortsCount})`, icon: Clapperboard },
    { id: 'videos' as const, label: `Video Updates (${videos.length})`, icon: Film },
    { id: 'statuses' as const, label: `Active Statuses (${statuses.length})`, icon: Eye },
    { id: 'safety' as const, label: `AI Safety Alerts (${openSafetyCount})`, icon: ShieldAlert },
  ].filter((t) => allowedSubTabs.includes(t.id));

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2">
        {allTabDefs.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                subTab === item.id
                  ? 'bg-emerald-800 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-emerald-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* 1. Support Tickets */}
      {subTab === 'tickets' && (
        <section className="space-y-4">
          {tickets.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              No student support tickets received yet.
            </div>
          ) : (
            tickets.map((t) => {
              const nextStatus = statusDrafts[t.id] ?? t.status;
              const nextReply = replyDrafts[t.id] ?? t.adminPublicReply ?? '';
              return (
                <div key={t.id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-900">
                      {t.studentName} · <span className="text-emerald-800">{t.category}</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-slate-500">
                        {formatTimestampWithTime(t.updatedAt)}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await deleteSupportTicket(t.id);
                            showToast('Support ticket deleted', 'success');
                          } catch (err) {
                            showToast(
                              'Delete failed',
                              'error',
                              err instanceof Error ? err.message : undefined
                            );
                          }
                        }}
                        className="min-h-[30px] inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-800 hover:bg-rose-100"
                        aria-label={`Delete ticket ${t.subject}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>
                  <h3 className="font-display text-base font-bold text-slate-900">{t.subject}</h3>
                  <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-line">{t.message}</p>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-100">
                    <div className="md:col-span-4">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Status</label>
                      <select
                        value={nextStatus}
                        onChange={(e) =>
                          setStatusDrafts((d) => ({
                            ...d,
                            [t.id]: e.target.value as SupportTicketStatus,
                          }))
                        }
                        className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold"
                      >
                        {TICKET_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-6">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Public Reply to Student
                      </label>
                      <input
                        type="text"
                        maxLength={2500}
                        value={nextReply}
                        onChange={(e) =>
                          setReplyDrafts((d) => ({ ...d, [t.id]: e.target.value }))
                        }
                        placeholder="Write response visible to the student..."
                        className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs"
                      />
                    </div>
                    <div className="md:col-span-2 flex items-end">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await updateSupportTicketByAdmin({
                              ticketId: t.id,
                              status: nextStatus,
                              adminPublicReply: nextReply,
                            });
                            showToast('Ticket updated', 'success');
                          } catch (err) {
                            showToast(
                              'Update failed',
                              'error',
                              err instanceof Error ? err.message : undefined
                            );
                          }
                        }}
                        className="w-full min-h-[38px] rounded-xl bg-emerald-800 text-xs font-bold text-white hover:bg-emerald-900"
                      >
                        Update
                      </button>
                    </div>
                  </div>

                  <TicketInternalNotes ticketId={t.id} adminUid={firebaseUser.uid} />
                </div>
              );
            })
          )}
        </section>
      )}

      {/* 2. Shorts Approval Queue */}
      {subTab === 'shorts' && (
        <section className="space-y-3">
          {shorts.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              No MDCAT Shorts submitted yet.
            </div>
          ) : (
            shorts.map((s) => (
              <div
                key={s.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-2 min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-500">
                    {s.authorName} · <span className="text-emerald-800">{s.subject}</span> ·{' '}
                    <span className="font-bold text-slate-700">
                      {s.mediaType === 'image' || s.videoUrl.startsWith('data:image/')
                        ? 'Picture'
                        : s.mediaType === 'voice' || s.videoUrl.startsWith('data:audio/')
                        ? 'Voice Note'
                        : 'YouTube Short'}
                    </span>{' '}
                    · <span className="capitalize font-bold">{s.status}</span>
                  </p>
                  <h3 className="font-display text-base font-bold text-slate-900">{s.title}</h3>
                  {s.mediaType === 'image' || s.videoUrl.startsWith('data:image/') ? (
                    <img
                      src={s.videoUrl}
                      alt={s.title}
                      className="max-h-40 rounded-xl border border-slate-200 object-contain bg-slate-50"
                    />
                  ) : s.mediaType === 'voice' || s.videoUrl.startsWith('data:audio/') ? (
                    <audio controls src={s.videoUrl} className="w-full max-w-sm h-10" />
                  ) : (
                    <a
                      href={s.videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-semibold text-emerald-700 hover:underline break-all"
                    >
                      {s.videoUrl}
                    </a>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <input
                    type="text"
                    placeholder="Rejection reason (optional)"
                    value={rejectReasonDraft[s.id] || ''}
                    onChange={(e) =>
                      setRejectReasonDraft((d) => ({ ...d, [s.id]: e.target.value }))
                    }
                    className="min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await moderateMdcatShort({ shortId: s.id, status: 'approved' });
                        showToast('Short approved & live', 'success');
                      } catch (err) {
                        showToast('Approval failed', 'error', err instanceof Error ? err.message : undefined);
                      }
                    }}
                    className="min-h-[38px] inline-flex items-center gap-1 rounded-xl bg-emerald-800 px-3.5 text-xs font-bold text-white hover:bg-emerald-900"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await moderateMdcatShort({
                          shortId: s.id,
                          status: 'rejected',
                          rejectionReason: rejectReasonDraft[s.id] || 'Declined by administrator',
                        });
                        showToast('Short rejected', 'info');
                      } catch (err) {
                        showToast('Rejection failed', 'error', err instanceof Error ? err.message : undefined);
                      }
                    }}
                    className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await deleteMdcatShort(s.id);
                        showToast('Short deleted', 'success');
                      } catch (err) {
                        showToast('Delete failed', 'error', err instanceof Error ? err.message : undefined);
                      }
                    }}
                    className="min-h-[38px] inline-flex items-center gap-1 rounded-xl bg-rose-700 px-3 text-xs font-bold text-white hover:bg-rose-800"
                    aria-label={`Delete short ${s.title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </section>
      )}

      {/* 3. Video Updates Publisher */}
      {subTab === 'videos' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateVideo}
            className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 space-y-4 self-start"
          >
            <h3 className="font-display text-lg font-bold text-slate-900">
              Publish Video Update / Lecture
            </h3>
            <input
              type="text"
              required
              maxLength={180}
              value={vidTitle}
              onChange={(e) => setVidTitle(e.target.value)}
              placeholder="Lecture or update title *"
              className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={vidCategory}
              onChange={(e) => setVidCategory(e.target.value)}
              placeholder="Category (e.g. Biology)"
              className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs"
            />
            <input
              type="url"
              required
              value={vidUrl}
              onChange={(e) => setVidUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=... or youtu.be/..."
              className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <textarea
              rows={3}
              maxLength={2000}
              value={vidDesc}
              onChange={(e) => setVidDesc(e.target.value)}
              placeholder="Video description & syllabus topics covered..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={vidSaving}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              {vidSaving ? 'Publishing...' : 'Publish Video Update'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {videos.map((v) => (
              <div
                key={v.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-emerald-800">
                    {v.category} · {v.published ? 'Published' : 'Hidden'}
                  </p>
                  <p className="text-sm font-bold text-slate-900 truncate">{v.title}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void toggleVideoPublished(v)}
                    className="min-h-[36px] rounded-xl border border-slate-200 px-3 text-xs font-semibold"
                  >
                    {v.published ? 'Hide' : 'Publish'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteVideoUpdate(v.id);
                      showToast('Video removed', 'success');
                    }}
                    className="min-h-[36px] rounded-xl bg-rose-700 px-3 text-xs font-bold text-white"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. Global Broadcast Publisher & Active 24h Status Moderation */}
      {subTab === 'statuses' && (
        <div className="space-y-5">
          {canPublishGlobalStatus && (
            <form
              onSubmit={handlePublishGlobalStatus}
              className="rounded-2xl border border-amber-300 bg-amber-50/50 p-5 space-y-3"
            >
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-emerald-800" />
                <h3 className="font-display text-base font-bold text-emerald-950">
                  Publish Global Admin Broadcast Status (Visible &amp; Notified to All Students)
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <textarea
                  rows={2}
                  maxLength={500}
                  value={globalCaption}
                  onChange={(e) => setGlobalCaption(e.target.value)}
                  placeholder="Write important MDCAT announcement, motivational update, or test alert..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm"
                />
                <div className="space-y-2">
                  <input
                    type="url"
                    value={globalVideoUrl}
                    onChange={(e) => setGlobalVideoUrl(e.target.value)}
                    placeholder="Optional external short video link (YouTube, TikTok, Instagram, Facebook)..."
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 cursor-pointer hover:bg-slate-50">
                      {globalImageFile ? `Image: ${globalImageFile.name.slice(0, 18)}` : 'Upload Image (optional)'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          try {
                            await compressCommunityImageToDataUrl(file, 900, 145000);
                            setGlobalImageFile(file);
                          } catch (err) {
                            showToast(
                              'Image failed',
                              'error',
                              err instanceof Error ? err.message : undefined
                            );
                          }
                        }}
                      />
                    </label>
                    {globalImageFile && (
                      <button
                        type="button"
                        onClick={() => setGlobalImageFile(null)}
                        className="text-xs font-semibold text-rose-700 hover:underline"
                      >
                        Clear Image
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={postingGlobal}
                      className="ml-auto min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-950 disabled:opacity-60"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {postingGlobal ? 'Broadcasting...' : 'Broadcast Global Status'}
                    </button>
                  </div>
                </div>
              </div>
            </form>
          )}

          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {statuses.length === 0 ? (
              <div className="md:col-span-2 rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                No active statuses right now.
              </div>
            ) : (
              statuses.map((st) => {
                const viewersOpen = expandedViewersId === st.id;
                return (
                  <div
                    key={st.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-900">
                          <span>{st.authorName}</span>
                          <span>·</span>
                          <span className="text-emerald-800 uppercase">{st.mediaType}</span>
                          {st.isGlobal && (
                            <span className="rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 text-[10px] font-bold">
                              Global Broadcast
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 break-words">
                          {st.caption || st.externalVideoUrl || st.mediaUrl}
                        </p>
                        {st.externalVideoUrl && (
                          <a
                            href={st.externalVideoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block text-[11px] font-semibold text-emerald-700 hover:underline break-all"
                          >
                            {st.externalVideoUrl}
                          </a>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {canViewStatusAnalytics && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedViewersId(viewersOpen ? null : st.id)
                            }
                            className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                          >
                            <Users className="w-3.5 h-3.5" />
                            Viewers ({st.viewerUids?.length || 0})
                          </button>
                        )}
                        {canModerateStatuses && (
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteStudentStatus(st.id);
                              showToast('Status removed', 'success');
                            }}
                            className="min-h-[36px] rounded-xl bg-rose-700 px-3 text-xs font-bold text-white"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                    {canViewStatusAnalytics && viewersOpen && (
                      <StatusViewersInspector statusId={st.id} />
                    )}
                  </div>
                );
              })
            )}
          </section>
        </div>
      )}

      {/* 5. AI Community Safety Alerts */}
      {subTab === 'safety' && (
        <section className="space-y-3">
          {safetyAlerts.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              No automated AI safety alerts triggered.
            </div>
          ) : (
            safetyAlerts.map((alert) => (
              <div
                key={alert.id}
                className="rounded-2xl border border-rose-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <p className="text-xs font-bold text-rose-700 uppercase">
                    {alert.severity} severity · {alert.contentType} · by {alert.authorName} · {alert.status}
                  </p>
                  <p className="text-xs font-semibold text-slate-900">{alert.reason}</p>
                  <p className="text-xs text-slate-600 line-clamp-2">{alert.excerpt}</p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  {alert.status === 'open' && (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await updateSafetyAlertStatus(alert.id, 'reviewed');
                            showToast('Alert marked reviewed', 'success');
                          } catch (err) {
                            showToast('Update failed', 'error', err instanceof Error ? err.message : undefined);
                          }
                        }}
                        className="min-h-[36px] rounded-xl bg-emerald-800 px-3 text-xs font-bold text-white"
                      >
                        Mark Reviewed
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await updateSafetyAlertStatus(alert.id, 'dismissed');
                            showToast('Alert dismissed', 'info');
                          } catch (err) {
                            showToast('Update failed', 'error', err instanceof Error ? err.message : undefined);
                          }
                        }}
                        className="min-h-[36px] rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700"
                      >
                        Dismiss
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await deleteSafetyAlert(alert.id);
                        showToast('Safety alert deleted', 'success');
                      } catch (err) {
                        showToast('Delete failed', 'error', err instanceof Error ? err.message : undefined);
                      }
                    }}
                    className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-800 hover:bg-rose-100"
                    aria-label={`Delete safety alert ${alert.reason}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </section>
      )}
    </div>
  );
}
