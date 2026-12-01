import { doc, onSnapshot, serverTimestamp, setDoc, type Unsubscribe } from 'firebase/firestore';
import { db } from './firebase';
import type {
  AppNotification,
  AppNotificationKind,
  NotificationPreferences,
  RingtoneId,
} from '../types/library';

export type BrowserNotificationPermission = 'granted' | 'denied' | 'default' | 'unsupported';

interface ExtendedNotificationOptions extends NotificationOptions {
  vibrate?: number[];
  renotify?: boolean;
}

export interface DeviceNotificationPayload {
  title: string;
  body: string;
  tag: string;
  url: string;
  data?: Record<string, unknown>;
  onFallbackClick?: () => void;
}

export interface RingtoneOption {
  id: RingtoneId;
  label: string;
  description: string;
}

export const RINGTONE_OPTIONS: RingtoneOption[] = [
  { id: 'elegant-pop', label: 'Elegant Pop', description: 'Crisp popping tone for incoming messages' },
  { id: 'messenger-tone', label: 'Messenger Tone', description: 'Bright two-note messenger chime' },
  { id: 'classic-bell', label: 'Classic Bell', description: 'Clear academic library bell' },
  { id: 'soft-chime', label: 'Soft Chime', description: 'Warm ascending harmonic chime' },
  { id: 'modern-pulse', label: 'Modern Pulse', description: 'Clean rhythmic twin pulse' },
  { id: 'digital-ping', label: 'Digital Ping', description: 'Sharp modern notification ping' },
  { id: 'gentle-drop', label: 'Gentle Drop', description: 'Soft water-drop acoustic blip' },
  { id: 'crystal-notification', label: 'Crystal Notification', description: 'High sparkle glass arpeggio' },
  { id: 'royal-alert', label: 'Royal Alert', description: 'Important three-tone fanfare chime' },
  { id: 'silent', label: 'Silent Mode', description: 'Visual alerts only, no sound' },
];

const PREFS_KEY_PREFIX = 'haseeb_lib_notif_prefs_';
const HISTORY_KEY_PREFIX = 'haseeb_lib_notif_history_';
const DISMISSED_KEY_PREFIX = 'haseeb_lib_notif_dismissed_';
const PROMPT_DISMISSED_PREFIX = 'haseeb_lib_notif_prompt_dismissed_';
const MAX_HISTORY_ITEMS = 35;
const MAX_DISMISSED_IDS = 300;

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  messagesEnabled: true,
  studyRoomsEnabled: true,
  announcementsEnabled: true,
  postsEnabled: true,
  soundEnabled: true,
  phoneAlertsEnabled: true,
  spokenEnglishDailyEnabled: false,
  spokenEnglishReminderTime: '19:00',
  dmRingtone: 'elegant-pop',
  roomRingtone: 'messenger-tone',
  followerRingtone: 'soft-chime',
  announcementRingtone: 'classic-bell',
  reportReplyRingtone: 'royal-alert',
  callRingtone: 'classic-bell',
};

export function getNotificationPermissionStatus(): BrowserNotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

export function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    nav.standalone === true
  );
}

export async function requestDeviceNotificationPermission(): Promise<BrowserNotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (window.Notification.permission === 'granted') {
    return 'granted';
  }
  try {
    const result = await window.Notification.requestPermission();
    return result;
  } catch {
    return window.Notification.permission || 'default';
  }
}

export function playRingtone(ringtoneId: RingtoneId = 'elegant-pop'): void {
  if (typeof window === 'undefined' || ringtoneId === 'silent') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const tone = (
      freq: number,
      startOffset: number,
      duration: number,
      peakGain: number,
      type: OscillatorType = 'sine',
      slideToFreq?: number
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      if (slideToFreq) {
        osc.frequency.exponentialRampToValueAtTime(slideToFreq, now + startOffset + duration);
      }
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.025);
    };

    switch (ringtoneId) {
      case 'elegant-pop':
        // Distinct popping bubble tone for incoming student messages
        tone(420, 0, 0.08, 0.09, 'sine', 960);
        tone(780, 0.075, 0.1, 0.07, 'triangle', 1180);
        break;
      case 'messenger-tone':
        tone(659.25, 0, 0.11, 0.065, 'sine');
        tone(987.77, 0.09, 0.17, 0.065, 'sine');
        break;
      case 'classic-bell':
        tone(880, 0, 0.28, 0.07, 'triangle');
        tone(1760, 0, 0.18, 0.03, 'sine');
        break;
      case 'soft-chime':
        tone(523.25, 0, 0.16, 0.05, 'sine');
        tone(659.25, 0.1, 0.18, 0.05, 'sine');
        tone(783.99, 0.2, 0.22, 0.045, 'sine');
        break;
      case 'modern-pulse':
        tone(620, 0, 0.09, 0.06, 'triangle');
        tone(620, 0.13, 0.11, 0.06, 'triangle');
        break;
      case 'digital-ping':
        tone(1174.66, 0, 0.18, 0.06, 'sine');
        break;
      case 'gentle-drop':
        tone(740, 0, 0.12, 0.065, 'sine', 440);
        tone(980, 0.11, 0.12, 0.05, 'sine', 1240);
        break;
      case 'crystal-notification':
        tone(1046.5, 0, 0.12, 0.045, 'sine');
        tone(1318.5, 0.08, 0.14, 0.045, 'sine');
        tone(1567.98, 0.16, 0.2, 0.045, 'sine');
        break;
      case 'royal-alert':
        tone(587.33, 0, 0.13, 0.06, 'triangle');
        tone(739.99, 0.12, 0.13, 0.06, 'triangle');
        tone(880, 0.24, 0.24, 0.065, 'triangle');
        break;
      default:
        tone(587.33, 0, 0.14, 0.06, 'sine');
        tone(880, 0.11, 0.2, 0.055, 'sine');
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 650);
  } catch {
    // Ignore autoplay restrictions before user interaction
  }
}

export function playNotificationChime(): void {
  playRingtone('soft-chime');
}

let activeCallRingInterval: number | null = null;

export function playPhoneCallRingBurst(ringtoneId: RingtoneId = 'classic-bell'): void {
  if (typeof window === 'undefined' || ringtoneId === 'silent') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const ringTone = (freqA: number, freqB: number, start: number, dur: number, gainPeak = 0.14) => {
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      const gain = ctx.createGain();
      oscA.type = 'sine';
      oscB.type = 'triangle';
      oscA.frequency.setValueAtTime(freqA, now + start);
      oscB.frequency.setValueAtTime(freqB, now + start);

      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + start + 0.03);
      gain.gain.setValueAtTime(gainPeak, now + start + dur - 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);

      oscA.connect(gain);
      oscB.connect(gain);
      gain.connect(ctx.destination);
      oscA.start(now + start);
      oscB.start(now + start);
      oscA.stop(now + start + dur + 0.03);
      oscB.stop(now + start + dur + 0.03);
    };

    if (ringtoneId === 'classic-bell' || ringtoneId === 'royal-alert') {
      ringTone(784, 987.77, 0, 0.35, 0.15);
      ringTone(784, 987.77, 0.42, 0.35, 0.15);
      ringTone(880, 1174.66, 0.88, 0.45, 0.14);
    } else if (ringtoneId === 'soft-chime' || ringtoneId === 'crystal-notification') {
      ringTone(587.33, 880, 0, 0.4, 0.12);
      ringTone(659.25, 987.77, 0.48, 0.5, 0.12);
    } else {
      ringTone(523.25, 659.25, 0, 0.38, 0.14);
      ringTone(659.25, 783.99, 0.46, 0.48, 0.14);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1600);
  } catch {
    // Ignore autoplay restriction before user interaction
  }
}

export function startIncomingCallRingtone(ringtoneId: RingtoneId = 'classic-bell'): void {
  stopIncomingCallRingtone();
  if (typeof window === 'undefined' || ringtoneId === 'silent') return;
  playPhoneCallRingBurst(ringtoneId);
  vibrateDevice([280, 140, 280, 400]);
  activeCallRingInterval = window.setInterval(() => {
    playPhoneCallRingBurst(ringtoneId);
    vibrateDevice([280, 140, 280, 400]);
  }, 2100);
}

export function stopIncomingCallRingtone(): void {
  if (typeof window === 'undefined') return;
  if (activeCallRingInterval !== null) {
    window.clearInterval(activeCallRingInterval);
    activeCallRingInterval = null;
  }
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(0);
    } catch {
      // Ignore
    }
  }
}

let activeOutgoingRingbackInterval: number | null = null;

function playOutgoingRingbackBurst(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const gain = ctx.createGain();
    oscA.type = 'sine';
    oscB.type = 'sine';
    oscA.frequency.setValueAtTime(440, now);
    oscB.frequency.setValueAtTime(480, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.04, now + 0.05);
    gain.gain.setValueAtTime(0.04, now + 0.9);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.0);
    oscA.connect(gain);
    oscB.connect(gain);
    gain.connect(ctx.destination);
    oscA.start(now);
    oscB.start(now);
    oscA.stop(now + 1.05);
    oscB.stop(now + 1.05);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1250);
  } catch {
    // Ignore audio restriction errors
  }
}

export function startOutgoingRingbackTone(): void {
  stopOutgoingRingbackTone();
  if (typeof window === 'undefined') return;
  playOutgoingRingbackBurst();
  activeOutgoingRingbackInterval = window.setInterval(() => {
    playOutgoingRingbackBurst();
  }, 3000);
}

export function stopOutgoingRingbackTone(): void {
  if (typeof window === 'undefined') return;
  if (activeOutgoingRingbackInterval !== null) {
    window.clearInterval(activeOutgoingRingbackInterval);
    activeOutgoingRingbackInterval = null;
  }
}

export function getRingtoneForNotificationKind(
  kind: AppNotificationKind,
  prefs: NotificationPreferences
): RingtoneId {
  switch (kind) {
    case 'dm':
      return prefs.dmRingtone || 'elegant-pop';
    case 'chat':
      return prefs.roomRingtone || 'messenger-tone';
    case 'follower':
      return prefs.followerRingtone || 'soft-chime';
    case 'announcement':
    case 'video':
    case 'voice_lecture':
      return prefs.announcementRingtone || 'classic-bell';
    case 'spoken_english':
      return prefs.followerRingtone || 'soft-chime';
    case 'call':
      return prefs.callRingtone || 'classic-bell';
    case 'report_reply':
    case 'doubt_reply':
    case 'admin_approval':
    case 'admin_report':
    case 'admin_ticket':
    case 'admin_doubt':
    case 'admin_safety':
      return prefs.reportReplyRingtone || 'royal-alert';
    default:
      return prefs.roomRingtone || 'gentle-drop';
  }
}

export function vibrateDevice(pattern: number[] = [120, 60, 120]): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore unsupported vibration calls
    }
  }
}

async function getActiveServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing && (existing.active || existing.waiting || existing.installing)) {
      return existing;
    }
    const ready = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 900)),
    ]);
    return ready;
  } catch {
    return null;
  }
}

export async function sendDeviceNotification(payload: DeviceNotificationPayload): Promise<boolean> {
  if (getNotificationPermissionStatus() !== 'granted') {
    return false;
  }

  const options: ExtendedNotificationOptions = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: payload.tag,
    renotify: true,
    vibrate: [140, 60, 140],
    data: {
      url: payload.url,
      ...(payload.data || {}),
    },
  };

  try {
    const registration = await getActiveServiceWorkerRegistration();
    if (registration && typeof registration.showNotification === 'function') {
      await registration.showNotification(payload.title, options);
      return true;
    }
  } catch {
    // Fall back to Window Notification API below
  }

  try {
    const notif = new window.Notification(payload.title, {
      body: options.body,
      icon: options.icon,
      tag: options.tag,
      data: options.data,
    });
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore
      }
      notif.close();
      payload.onFallbackClick?.();
    };
    return true;
  } catch {
    return false;
  }
}

export function loadNotificationPreferences(uid: string): NotificationPreferences {
  if (typeof window === 'undefined' || !uid) {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }
  try {
    const raw = window.localStorage.getItem(`${PREFS_KEY_PREFIX}${uid}`);
    if (!raw) return { ...DEFAULT_NOTIFICATION_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<NotificationPreferences>;
    return {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }
}

export function saveNotificationPreferences(uid: string, prefs: NotificationPreferences): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(`${PREFS_KEY_PREFIX}${uid}`, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function subscribeNotificationPreferencesFromCloud(
  uid: string,
  onData: (prefs: Partial<NotificationPreferences>) => void
): Unsubscribe {
  const ref = doc(db, 'user_notification_prefs', uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        onData(snap.data() as Partial<NotificationPreferences>);
      }
    },
    () => {
      // Fall back gracefully to localStorage preferences if offline or restricted
    }
  );
}

export async function saveNotificationPreferencesToCloud(
  uid: string,
  prefs: NotificationPreferences
): Promise<void> {
  if (!uid) return;
  try {
    await setDoc(doc(db, 'user_notification_prefs', uid), {
      uid,
      messagesEnabled: Boolean(prefs.messagesEnabled),
      studyRoomsEnabled: Boolean(prefs.studyRoomsEnabled),
      announcementsEnabled: Boolean(prefs.announcementsEnabled),
      postsEnabled: Boolean(prefs.postsEnabled),
      soundEnabled: Boolean(prefs.soundEnabled),
      phoneAlertsEnabled: Boolean(prefs.phoneAlertsEnabled),
      spokenEnglishDailyEnabled: Boolean(prefs.spokenEnglishDailyEnabled),
      spokenEnglishReminderTime: (prefs.spokenEnglishReminderTime || '19:00').slice(0, 10),
      dmRingtone: prefs.dmRingtone || 'elegant-pop',
      roomRingtone: prefs.roomRingtone || 'messenger-tone',
      followerRingtone: prefs.followerRingtone || 'soft-chime',
      announcementRingtone: prefs.announcementRingtone || 'classic-bell',
      reportReplyRingtone: prefs.reportReplyRingtone || 'royal-alert',
      callRingtone: prefs.callRingtone || 'classic-bell',
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Local cache already saved; ignore silent cloud sync failure
  }
}

const SPOKEN_ENGLISH_SENT_PREFIX = 'haseeb_lib_spoken_daily_';

export function hasSpokenEnglishDailySent(uid: string, dateKey: string): boolean {
  if (typeof window === 'undefined' || !uid) return false;
  try {
    return window.localStorage.getItem(`${SPOKEN_ENGLISH_SENT_PREFIX}${uid}_${dateKey}`) === '1';
  } catch {
    return false;
  }
}

export function markSpokenEnglishDailySent(uid: string, dateKey: string): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(`${SPOKEN_ENGLISH_SENT_PREFIX}${uid}_${dateKey}`, '1');
  } catch {
    // Ignore
  }
}

export function loadNotificationHistory(uid: string): AppNotification[] {
  if (typeof window === 'undefined' || !uid) return [];
  try {
    const raw = window.localStorage.getItem(`${HISTORY_KEY_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_HISTORY_ITEMS) as AppNotification[];
  } catch {
    return [];
  }
}

export function saveNotificationHistory(uid: string, items: AppNotification[]): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(
      `${HISTORY_KEY_PREFIX}${uid}`,
      JSON.stringify(items.slice(0, MAX_HISTORY_ITEMS))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function isNotificationBannerDismissed(uid: string): boolean {
  if (typeof window === 'undefined' || !uid) return false;
  try {
    return window.localStorage.getItem(`${PROMPT_DISMISSED_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

export function dismissNotificationBanner(uid: string): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(`${PROMPT_DISMISSED_PREFIX}${uid}`, '1');
  } catch {
    // Ignore
  }
}

export function loadDismissedNotificationIds(uid: string): Set<string> {
  if (typeof window === 'undefined' || !uid) return new Set();
  try {
    const raw = window.localStorage.getItem(`${DISMISSED_KEY_PREFIX}${uid}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === 'string'));
  } catch {
    return new Set();
  }
}

export function saveDismissedNotificationIds(uid: string, ids: Set<string>): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(
      `${DISMISSED_KEY_PREFIX}${uid}`,
      JSON.stringify(Array.from(ids).slice(-MAX_DISMISSED_IDS))
    );
  } catch {
    // Ignore storage quota errors
  }
}
