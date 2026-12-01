import { useEffect, useRef, useState } from 'react';
import {
  Award,
  Bell,
  BellRing,
  CheckCheck,
  FileCheck2,
  Flag,
  Languages,
  LifeBuoy,
  Megaphone,
  MessageCircle,
  Newspaper,
  PhoneCall,
  Play,
  Radio,
  Settings2,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationContext';
import { RINGTONE_OPTIONS } from '../lib/notificationService';
import type { AppNotification, AppNotificationKind, RingtoneId } from '../types/library';

function formatTimeAgo(ms: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function NotificationKindIcon({ kind }: { kind: AppNotificationKind }) {
  if (kind === 'dm' || kind === 'chat') {
    return (
      <span className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
        <MessageCircle className="w-4 h-4" aria-hidden="true" />
      </span>
    );
  }
  if (kind === 'announcement') {
    return (
      <span className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
        <Megaphone className="w-4 h-4" aria-hidden="true" />
      </span>
    );
  }
  if (kind === 'admin_approval') {
    return (
      <span className="w-9 h-9 rounded-xl bg-amber-100 text-amber-900 flex items-center justify-center shrink-0">
        <FileCheck2 className="w-4 h-4" aria-hidden="true" />
      </span>
    );
  }
  if (kind === 'admin_report') {
    return (
      <span className="w-9 h-9 rounded-xl bg-rose-100 text-rose-800 flex items-center justify-center shrink-0">
        <Flag className="w-4 h-4" aria-hidden="true" />
      </span>
    );
  }
  if (kind === 'admin_ticket') {
    return (
      <span className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-800 flex items-center justify-center shrink-0">
        <LifeBuoy className="w-4 h-4" aria-hidden="true" />
      </span>
    );
  }
  if (kind === 'admin_safety') {
    return (
      <span className="w-9 h-9 rounded-xl bg-red-100 text-red-800 flex items-center justify-center shrink-0">
        <ShieldAlert className="w-4 h-4" aria-hidden="true" />
      </span>
    );
  }
  if (kind === 'certificate') {
    return (
      <span className="w-9 h-9 rounded-xl bg-amber-100 text-amber-900 flex items-center justify-center shrink-0">
        <Award className="w-4 h-4" aria-hidden="true" />
      </span>
    );
  }
  if (kind === 'global_status') {
    return (
      <span className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
        <Sparkles className="w-4 h-4" aria-hidden="true" />
      </span>
    );
  }
  if (kind === 'voice_lecture') {
    return (
      <span className="w-9 h-9 rounded-xl bg-rose-100 text-rose-800 flex items-center justify-center shrink-0">
        <Radio className="w-4 h-4" aria-hidden="true" />
      </span>
    );
  }
  if (kind === 'spoken_english') {
    return (
      <span className="w-9 h-9 rounded-xl bg-teal-100 text-teal-800 flex items-center justify-center shrink-0">
        <Languages className="w-4 h-4" aria-hidden="true" />
      </span>
    );
  }
  if (kind === 'call') {
    return (
      <span className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-900 flex items-center justify-center shrink-0">
        <PhoneCall className="w-4 h-4" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="w-9 h-9 rounded-xl bg-sky-100 text-sky-800 flex items-center justify-center shrink-0">
      <Newspaper className="w-4 h-4" aria-hidden="true" />
    </span>
  );
}

export function NotificationBell() {
  const { firebaseUser } = useAuth();
  const {
    notifications,
    unreadCount,
    permission,
    preferences,
    requestPhoneAlerts,
    sendTestNotification,
    updatePreferences,
    previewRingtone,
    markAllAsRead,
    deleteNotification,
    clearNotifications,
    openNotification,
  } = useNotifications();

  const [open, setOpen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!firebaseUser) {
    return null;
  }

  const handleEnablePhoneAlerts = async () => {
    setRequesting(true);
    try {
      await requestPhoneAlerts();
    } finally {
      setRequesting(false);
    }
  };

  const handleSelectItem = (item: AppNotification) => {
    setOpen(false);
    openNotification(item);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : 'Open notifications'
        }
        title="Notifications & Phone Alerts"
        className={`relative inline-flex items-center justify-center w-11 h-11 sm:w-10 sm:h-10 rounded-xl border transition-colors ${
          open
            ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-emerald-900'
        }`}
      >
        {unreadCount > 0 ? (
          <BellRing className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-emerald-800" aria-hidden="true" />
        ) : (
          <Bell className="w-4 h-4 sm:w-[18px] sm:h-[18px]" aria-hidden="true" />
        )}
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold font-mono-tabular flex items-center justify-center shadow-xs">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications Center"
          className="fixed inset-x-3 top-[68px] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[390px] max-h-[82vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl z-50 overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-100 bg-emerald-950 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <Bell className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-bold truncate">Notifications</h2>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-800 text-emerald-100 text-[11px] font-bold font-mono-tabular">
                  {unreadCount} new
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowSettings((prev) => !prev)}
                aria-label="Notification preferences"
                title="Alert Settings"
                className={`p-1.5 rounded-lg transition-colors ${
                  showSettings
                    ? 'bg-white/20 text-white'
                    : 'text-emerald-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Settings2 className="w-4 h-4" />
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllAsRead}
                  aria-label="Mark all notifications as read"
                  title="Mark all read"
                  className="p-1.5 rounded-lg text-emerald-200 hover:bg-white/10 hover:text-white transition-colors"
                >
                  <CheckCheck className="w-4 h-4" />
                </button>
              )}
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={clearNotifications}
                  aria-label="Clear notifications"
                  title="Clear all"
                  className="p-1.5 rounded-lg text-emerald-200 hover:bg-white/10 hover:text-white transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
                className="p-1.5 rounded-lg text-emerald-200 hover:bg-white/10 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Phone Notification Permission Banner */}
          <div className="px-4 py-3 border-b border-slate-100 bg-emerald-50/70">
            {permission === 'default' ? (
              <div className="space-y-2">
                <div className="flex items-start gap-2.5">
                  <Smartphone className="w-4 h-4 text-emerald-800 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="text-xs text-slate-700 leading-relaxed">
                    Get instant phone alerts whenever a student messages you, or when an announcement or new post arrives.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={requesting}
                  onClick={() => void handleEnablePhoneAlerts()}
                  className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-60 transition-colors"
                >
                  <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                  {requesting ? 'Requesting Permission...' : 'Turn On Phone Notifications'}
                </button>
              </div>
            ) : permission === 'granted' ? (
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                  <span className="text-xs font-semibold text-emerald-950 truncate">
                    Phone notifications are active
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => updatePreferences({ soundEnabled: !preferences.soundEnabled })}
                    title={preferences.soundEnabled ? 'Mute alert sound' : 'Unmute alert sound'}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100/60"
                  >
                    {preferences.soundEnabled ? (
                      <Volume2 className="w-3.5 h-3.5" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                    )}
                    Sound
                  </button>
                  <button
                    type="button"
                    onClick={() => void sendTestNotification()}
                    className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100/60"
                  >
                    Test Alert
                  </button>
                </div>
              </div>
            ) : permission === 'denied' ? (
              <p className="text-xs text-amber-900 leading-relaxed">
                Phone alerts are blocked by your browser. To enable them, tap the lock icon in your address bar and allow{' '}
                <strong>Notifications</strong>.
              </p>
            ) : (
              <p className="text-xs text-slate-600 leading-relaxed">
                In-app alerts are active. On iPhone/iPad, install this library to your Home Screen first to enable system notifications.
              </p>
            )}

            {/* Alert Category & Ringtone Preferences */}
            {showSettings && (
              <div className="mt-3 pt-3 border-t border-emerald-200/70 space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                    <input
                      type="checkbox"
                      checked={preferences.messagesEnabled}
                      onChange={(e) => updatePreferences({ messagesEnabled: e.target.checked })}
                      className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <span>Direct Messages</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                    <input
                      type="checkbox"
                      checked={preferences.studyRoomsEnabled}
                      onChange={(e) => updatePreferences({ studyRoomsEnabled: e.target.checked })}
                      className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <span>Study Rooms</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                    <input
                      type="checkbox"
                      checked={preferences.announcementsEnabled}
                      onChange={(e) => updatePreferences({ announcementsEnabled: e.target.checked })}
                      className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <span>Announcements</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                    <input
                      type="checkbox"
                      checked={preferences.postsEnabled}
                      onChange={(e) => updatePreferences({ postsEnabled: e.target.checked })}
                      className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <span>Community Posts</span>
                  </label>
                  {permission === 'granted' && (
                    <label className="col-span-2 flex items-center gap-2 cursor-pointer text-slate-700 pt-0.5">
                      <input
                        type="checkbox"
                        checked={preferences.phoneAlertsEnabled}
                        onChange={(e) => updatePreferences({ phoneAlertsEnabled: e.target.checked })}
                        className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                      />
                      <span>Show alerts in phone notification bar</span>
                    </label>
                  )}
                </div>

                <div className="pt-2 border-t border-emerald-200/70 space-y-2">
                  <p className="font-bold text-emerald-950">Custom Notification Ringtones</p>
                  {(
                    [
                      { key: 'dmRingtone', label: 'Direct Messages' },
                      { key: 'roomRingtone', label: 'Group Study Chat' },
                      { key: 'announcementRingtone', label: 'Announcements' },
                      { key: 'followerRingtone', label: 'New Followers' },
                      { key: 'reportReplyRingtone', label: 'Support Replies' },
                    ] as const
                  ).map((row) => {
                    const currentVal = preferences[row.key] || 'elegant-pop';
                    return (
                      <div key={row.key} className="flex items-center gap-2">
                        <span className="w-28 shrink-0 text-[11px] font-medium text-slate-700 truncate">
                          {row.label}
                        </span>
                        <select
                          aria-label={`${row.label} ringtone`}
                          value={currentVal}
                          onChange={(e) =>
                            updatePreferences({ [row.key]: e.target.value as RingtoneId })
                          }
                          className="flex-1 min-h-[32px] rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800 focus:border-emerald-700 focus:outline-none"
                        >
                          {RINGTONE_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => previewRingtone(currentVal)}
                          title={`Preview ${row.label} ringtone`}
                          aria-label={`Preview ${row.label} ringtone`}
                          className="min-h-[32px] px-2 rounded-lg border border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-100/70 inline-flex items-center gap-1 text-[11px] font-semibold shrink-0"
                        >
                          <Play className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Notification Items List */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {notifications.length === 0 ? (
              <div className="px-6 py-10 text-center space-y-2">
                <Bell className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
                <p className="text-sm font-semibold text-slate-700">No notifications yet</p>
                <p className="text-xs text-slate-500 leading-relaxed">
                  New student messages, library announcements, and community posts will appear right here.
                </p>
              </div>
            ) : (
              notifications.map((item) => (
                <div
                  key={item.id}
                  className={`flex items-start gap-2 px-4 py-3 transition-colors hover:bg-emerald-50/50 ${
                    item.read ? 'bg-white' : 'bg-emerald-50/35'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectItem(item)}
                    className="flex-1 min-w-0 text-left flex items-start gap-3"
                  >
                    <NotificationKindIcon kind={item.kind} />
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`text-xs leading-snug ${
                            item.read ? 'font-semibold text-slate-800' : 'font-bold text-slate-950'
                          }`}
                        >
                          {item.title}
                        </p>
                        {!item.read && (
                          <span
                            aria-label="Unread"
                            className="w-2 h-2 rounded-full bg-emerald-600 shrink-0 mt-1"
                          />
                        )}
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                        {item.body}
                      </p>
                      <p className="text-[11px] font-medium text-slate-400">
                        {formatTimeAgo(item.createdAt)}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteNotification(item.id)}
                    aria-label={`Delete notification: ${item.title}`}
                    title="Delete notification"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition-colors shrink-0"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
