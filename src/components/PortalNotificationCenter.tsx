import { useState } from 'react';
import {
  BellRing,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileCheck2,
  Flag,
  Inbox,
  LifeBuoy,
  MessageCircle,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useNotifications } from '../contexts/NotificationContext';
import type { AppNotification } from '../types/library';

interface PortalNotificationCenterProps {
  pendingContributionsCount?: number;
  pendingShortsCount?: number;
  openReportsCount?: number;
  openTicketsCount?: number;
  openSafetyCount?: number;
  onJumpToSection: (sectionId: string) => void;
}

function formatNotifTime(ms: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function PortalNotificationCenter({
  pendingContributionsCount = 0,
  pendingShortsCount = 0,
  openReportsCount = 0,
  openTicketsCount = 0,
  openSafetyCount = 0,
  onJumpToSection,
}: PortalNotificationCenterProps) {
  const {
    notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    clearNotifications,
    openNotification,
  } = useNotifications();
  const [expanded, setExpanded] = useState(true);

  const portalRelevantNotifications = notifications.filter(
    (n) =>
      n.kind === 'admin_approval' ||
      n.kind === 'admin_report' ||
      n.kind === 'admin_ticket' ||
      n.kind === 'admin_safety' ||
      n.kind === 'dm' ||
      n.kind === 'chat' ||
      !n.read
  );

  const totalActionable =
    pendingContributionsCount +
    pendingShortsCount +
    openReportsCount +
    openTicketsCount +
    openSafetyCount;

  if (totalActionable === 0 && portalRelevantNotifications.length === 0) {
    return null;
  }

  const handleOpenItem = (item: AppNotification) => {
    markAsRead(item.id);
    if (item.targetView === 'admin' && item.targetSectionId) {
      onJumpToSection(item.targetSectionId);
    } else {
      openNotification(item);
    }
  };

  return (
    <section
      aria-label="Admin and Owner Portal Notification Center"
      className="rounded-2xl border border-amber-300/80 bg-gradient-to-br from-amber-50/90 via-white to-emerald-50/60 p-4 sm:p-5 shadow-xs space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-900 text-amber-300 flex items-center justify-center shrink-0">
            <BellRing className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                Portal Notifications &amp; Live Approvals Queue
              </h2>
              {unreadCount > 0 && (
                <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold font-mono-tabular text-white">
                  {unreadCount} unread
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600">
              Incoming messages, document &amp; reel approvals, student reports, and support tickets appear here in real time.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllAsRead}
              className="min-h-[34px] inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-white px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Mark All Read
            </button>
          )}
          {portalRelevantNotifications.length > 0 && (
            <button
              type="button"
              onClick={clearNotifications}
              className="min-h-[34px] inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear All
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="min-h-[34px] inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {expanded ? (
              <>
                Hide <ChevronUp className="w-3.5 h-3.5" />
              </>
            ) : (
              <>
                Show ({portalRelevantNotifications.length}) <ChevronDown className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* Live Actionable Queue Buttons */}
      {totalActionable > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {pendingContributionsCount > 0 && (
            <button
              type="button"
              onClick={() => onJumpToSection('contributions')}
              className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 border border-amber-300 px-3 py-1 text-xs font-bold text-amber-950 hover:bg-amber-500/25"
            >
              <Inbox className="w-3.5 h-3.5 text-amber-700" />
              {pendingContributionsCount} Document Approval{pendingContributionsCount === 1 ? '' : 's'}
            </button>
          )}
          {pendingShortsCount > 0 && (
            <button
              type="button"
              onClick={() => onJumpToSection('ecosystem:shorts')}
              className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 border border-emerald-300 px-3 py-1 text-xs font-bold text-emerald-950 hover:bg-emerald-500/25"
            >
              <FileCheck2 className="w-3.5 h-3.5 text-emerald-700" />
              {pendingShortsCount} Reel / Short Approval{pendingShortsCount === 1 ? '' : 's'}
            </button>
          )}
          {openReportsCount > 0 && (
            <button
              type="button"
              onClick={() => onJumpToSection('moderation')}
              className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl bg-rose-500/15 border border-rose-300 px-3 py-1 text-xs font-bold text-rose-950 hover:bg-rose-500/25"
            >
              <Flag className="w-3.5 h-3.5 text-rose-700" />
              {openReportsCount} Report{openReportsCount === 1 ? '' : 's'}
            </button>
          )}
          {openTicketsCount > 0 && (
            <button
              type="button"
              onClick={() => onJumpToSection('ecosystem:tickets')}
              className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl bg-indigo-500/15 border border-indigo-300 px-3 py-1 text-xs font-bold text-indigo-950 hover:bg-indigo-500/25"
            >
              <LifeBuoy className="w-3.5 h-3.5 text-indigo-700" />
              {openTicketsCount} Support Message{openTicketsCount === 1 ? '' : 's'}
            </button>
          )}
          {openSafetyCount > 0 && (
            <button
              type="button"
              onClick={() => onJumpToSection('ecosystem:safety')}
              className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl bg-red-500/15 border border-red-300 px-3 py-1 text-xs font-bold text-red-950 hover:bg-red-500/25"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-red-700" />
              {openSafetyCount} Safety Alert{openSafetyCount === 1 ? '' : 's'}
            </button>
          )}
        </div>
      )}

      {/* Live Portal Feed */}
      {expanded && portalRelevantNotifications.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
          {portalRelevantNotifications.slice(0, 8).map((item) => (
            <div
              key={item.id}
              className={`rounded-xl border p-3 flex items-start justify-between gap-2.5 transition-colors ${
                item.read
                  ? 'border-slate-200 bg-white/80'
                  : 'border-emerald-300 bg-white shadow-2xs'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="mt-0.5 shrink-0">
                  {item.kind === 'dm' || item.kind === 'chat' ? (
                    <MessageCircle className="w-4 h-4 text-emerald-700" />
                  ) : item.kind === 'admin_report' ? (
                    <Flag className="w-4 h-4 text-rose-600" />
                  ) : item.kind === 'admin_ticket' ? (
                    <LifeBuoy className="w-4 h-4 text-indigo-600" />
                  ) : item.kind === 'admin_safety' ? (
                    <ShieldAlert className="w-4 h-4 text-red-600" />
                  ) : (
                    <FileCheck2 className="w-4 h-4 text-amber-600" />
                  )}
                </span>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    {!item.read && (
                      <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                    )}
                    <p className="text-xs font-bold text-slate-900 truncate">{item.title}</p>
                  </div>
                  <p className="text-[11px] text-slate-600 line-clamp-2">{item.body}</p>
                  <p className="text-[10px] font-mono-tabular text-slate-400">
                    {formatNotifTime(item.createdAt)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleOpenItem(item)}
                  className="min-h-[30px] inline-flex items-center gap-1 rounded-lg bg-emerald-900 px-2.5 text-[11px] font-bold text-white hover:bg-emerald-950 shrink-0"
                >
                  Open
                  <ExternalLink className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteNotification(item.id)}
                  aria-label={`Delete notification: ${item.title}`}
                  title="Delete notification"
                  className="min-h-[30px] inline-flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50 px-2 text-rose-700 hover:bg-rose-100 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
