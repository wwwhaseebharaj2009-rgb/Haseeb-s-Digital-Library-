import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Bell,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  GraduationCap,
  HelpCircle,
  Languages,
  LogOut,
  MessageSquare,
  Play,
  Trophy,
  UserCheck,
  Volume2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationContext';
import { useToast } from '../contexts/ToastContext';
import { downloadCertificatePdf, subscribeMyCertificates } from '../lib/certificateService';
import {
  subscribeCommunityProfiles,
} from '../lib/communityService';
import {
  subscribeFollowGraph,
  subscribeMySupportTickets,
  updateLeaderboardOptOut,
} from '../lib/ecosystemService';
import { RINGTONE_OPTIONS } from '../lib/notificationService';
import { formatStudyDuration, formatTimestampWithTime } from '../lib/validation';
import type {
  AppView,
  CommunityProfile,
  ExamCertificate,
  NotificationPreferences,
  RingtoneId,
  StudySummary,
  SupportTicket,
} from '../types/library';
import { subscribeMyStudySummary } from '../lib/libraryService';
import { CertificateModal } from './CertificateModal';
import { CommunityAvatar } from './CommunityAvatar';
import { ProfileCustomizerModal } from './ProfileCustomizerModal';

interface StudentProfileHubProps {
  onNavigate: (view: AppView, sectionId?: string) => void;
  onOpenContact: () => void;
}

export function StudentProfileHub({ onNavigate, onOpenContact }: StudentProfileHubProps) {
  const { firebaseUser, profile, isAdmin, isOwner, logout } = useAuth();
  const { preferences, updatePreferences, previewRingtone } = useNotifications();
  const { showToast } = useToast();

  const [communityProfiles, setCommunityProfiles] = useState<CommunityProfile[]>([]);
  const [followCounts, setFollowCounts] = useState({ following: 0, followers: 0, mutual: 0 });
  const [studySummary, setStudySummary] = useState<StudySummary | null>(null);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [myCertificates, setMyCertificates] = useState<ExamCertificate[]>([]);
  const [previewCert, setPreviewCert] = useState<ExamCertificate | null>(null);
  const [customizerOpen, setCustomizerOpen] = useState(false);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsubProf = subscribeCommunityProfiles(setCommunityProfiles);
    const unsubFollow = subscribeFollowGraph(firebaseUser.uid, (g) => {
      setFollowCounts({
        following: g.followingUids.length,
        followers: g.followerUids.length,
        mutual: g.mutualUids.length,
      });
    });
    const unsubStudy = subscribeMyStudySummary(firebaseUser.uid, setStudySummary);
    const unsubTickets = subscribeMySupportTickets(firebaseUser.uid, setTickets);
    const unsubCerts = subscribeMyCertificates(firebaseUser.uid, setMyCertificates);

    return () => {
      unsubProf();
      unsubFollow();
      unsubStudy();
      unsubTickets();
      unsubCerts();
    };
  }, [firebaseUser]);

  if (!firebaseUser) {
    return (
      <section className="max-w-xl mx-auto px-4 py-14">
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center space-y-4">
          <h1 className="font-display text-2xl font-bold text-slate-900">Student Profile</h1>
          <p className="text-sm text-slate-600">
            Sign in to view your study dashboard, followers, ringtone preferences, and support tickets.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('auth')}
            className="min-h-[44px] rounded-xl bg-emerald-800 px-6 py-2.5 text-sm font-bold text-white hover:bg-emerald-900"
          >
            Sign In or Register
          </button>
        </div>
      </section>
    );
  }

  const myCommunityProfile: CommunityProfile = communityProfiles.find(
    (p) => p.uid === firebaseUser.uid
  ) || {
    uid: firebaseUser.uid,
    displayName: profile?.fullName || firebaseUser.displayName || 'Student',
    studyTrack: 'MDCAT Aspirant',
    bio: '',
    avatarType: 'icon',
    avatarIcon: 'stethoscope',
    avatarColor: 'emerald',
    avatarUrl: '',
    badge: '',
    allowDirectMessages: true,
    leaderboardOptOut: false,
    updatedAt: null,
  };

  const handleToggleLeaderboardPrivacy = async () => {
    try {
      const next = !Boolean(myCommunityProfile.leaderboardOptOut);
      await updateLeaderboardOptOut(firebaseUser.uid, next);
      showToast(
        next ? 'Hidden from public leaderboard' : 'Visible on public leaderboard',
        'success'
      );
    } catch (err) {
      showToast(
        'Could not update privacy setting',
        'error',
        err instanceof Error ? err.message : undefined
      );
    }
  };

  const ringtoneCategories: {
    key: keyof Pick<
      NotificationPreferences,
      | 'dmRingtone'
      | 'roomRingtone'
      | 'followerRingtone'
      | 'announcementRingtone'
      | 'reportReplyRingtone'
      | 'callRingtone'
    >;
    label: string;
  }[] = [
    { key: 'dmRingtone', label: 'Direct Messages' },
    { key: 'roomRingtone', label: 'Study Rooms & Group Chat' },
    { key: 'followerRingtone', label: 'New Followers & Statuses' },
    { key: 'announcementRingtone', label: 'Official Announcements' },
    { key: 'reportReplyRingtone', label: 'Support & Report Replies' },
    { key: 'callRingtone', label: 'Live Audio Calls (Incoming Ringtone)' },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-9 pb-24 lg:pb-10 space-y-6">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => onNavigate('student')}
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-50 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Home
        </button>
      </div>

      {/* Instagram-Style Header Banner Card */}
      <section className="rounded-3xl overflow-hidden border border-emerald-950/15 bg-white shadow-xs">
        <div
          className="h-28 sm:h-36 bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 relative bg-cover bg-center"
          style={
            myCommunityProfile.coverImageUrl
              ? { backgroundImage: `url(${myCommunityProfile.coverImageUrl})` }
              : undefined
          }
        >
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent" />
        </div>
        <div className="px-6 pb-6 sm:px-8 -mt-10 relative flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="flex items-end gap-4 min-w-0">
            <div className="rounded-full ring-4 ring-white bg-white shrink-0">
              <CommunityAvatar
                name={myCommunityProfile.displayName}
                avatarType={myCommunityProfile.avatarType}
                avatarIcon={myCommunityProfile.avatarIcon}
                avatarColor={myCommunityProfile.avatarColor}
                avatarUrl={myCommunityProfile.avatarUrl}
                size="lg"
              />
            </div>
            <div className="min-w-0 pt-2">
              <p className="text-xs font-bold tracking-wider text-emerald-800 uppercase">
                {isOwner
                  ? 'Super Owner'
                  : isAdmin
                  ? 'Appointed Admin'
                  : myCommunityProfile.studyTrack}
              </p>
              <h1 className="font-display text-2xl font-extrabold text-slate-900 truncate">
                {myCommunityProfile.displayName}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                {myCommunityProfile.username && (
                  <span className="font-semibold text-emerald-800">
                    @{myCommunityProfile.username}
                  </span>
                )}
                {myCommunityProfile.educationInfo && (
                  <span className="inline-flex items-center gap-1">
                    <GraduationCap className="w-3.5 h-3.5 text-amber-600" />
                    {myCommunityProfile.educationInfo}
                  </span>
                )}
                <span className="truncate">{firebaseUser.email}</span>
              </div>
              {myCommunityProfile.bio && (
                <p className="text-xs text-slate-600 mt-1.5 max-w-xl">{myCommunityProfile.bio}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            {(isOwner || isAdmin) && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-emerald-950 hover:bg-amber-300"
              >
                {isOwner ? 'Open Owner Portal' : 'Open Admin Portal'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setCustomizerOpen(true)}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-950"
            >
              <Camera className="w-4 h-4" />
              Edit Profile &amp; Cover
            </button>
          </div>
        </div>
      </section>

      {/* Followers & Personal Study Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
            <UserCheck className="w-4 h-4 text-emerald-700" />
            Following / Followers
          </p>
          <p className="mt-2 font-mono-tabular text-xl font-bold text-slate-900">
            {followCounts.following} · {followCounts.followers}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {followCounts.mutual} mutual connections
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-emerald-700" />
            Total Study Time
          </p>
          <p className="mt-2 font-mono-tabular text-xl font-bold text-slate-900">
            {formatStudyDuration(studySummary?.totalMinutes ?? 0)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Today: {studySummary?.todayMinutes ?? 0} / {studySummary?.dailyGoalMinutes ?? 60} min
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
            <Award className="w-4 h-4 text-amber-600" />
            Study Streak
          </p>
          <p className="mt-2 font-mono-tabular text-xl font-bold text-slate-900">
            {studySummary?.streakDays ?? 0} days
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {studySummary?.completedSessions ?? 0} focus sessions
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
            <MessageSquare className="w-4 h-4 text-emerald-700" />
            My Support Tickets
          </p>
          <p className="mt-2 font-mono-tabular text-xl font-bold text-slate-900">
            {tickets.length}
          </p>
          <button
            type="button"
            onClick={onOpenContact}
            className="text-[11px] font-bold text-emerald-800 hover:underline mt-0.5"
          >
            Submit or track report
          </button>
        </div>
      </div>

      {/* Module 14: Notification Sound Studio */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Volume2 className="w-5 h-5 text-emerald-700" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Notification Ringtone Studio
              </h2>
              <p className="text-xs text-slate-500">
                Choose custom tones per category and sync automatically across your devices.
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={preferences.soundEnabled}
              onChange={(e) => updatePreferences({ soundEnabled: e.target.checked })}
              className="w-4 h-4 rounded border-slate-300 text-emerald-700"
            />
            Sounds On
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {ringtoneCategories.map((cat) => (
            <div
              key={cat.key}
              className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 flex items-center justify-between gap-2"
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-slate-800">{cat.label}</p>
                <select
                  value={preferences[cat.key] || RINGTONE_OPTIONS[0].id}
                  onChange={(e) => {
                    const nextTone = e.target.value as RingtoneId;
                    updatePreferences({ [cat.key]: nextTone });
                    previewRingtone(nextTone);
                  }}
                  className="mt-1 w-full min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
                >
                  {RINGTONE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => previewRingtone(preferences[cat.key] || RINGTONE_OPTIONS[0].id)}
                aria-label={`Play ${cat.label} ringtone`}
                className="w-9 h-9 rounded-lg border border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-50 flex items-center justify-center shrink-0 self-end"
              >
                <Play className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        {/* Independent Daily Spoken English Reminder Opt-In */}
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-emerald-800 text-white flex items-center justify-center shrink-0">
              <Languages className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-emerald-950">
                Daily Spoken English Practice Reminder
              </p>
              <p className="text-[11px] text-emerald-900/80 leading-relaxed">
                Optional daily reminder notification to practice speaking English — you choose whether to join each day.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-950 bg-white border border-emerald-200 rounded-xl px-3 py-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(preferences.spokenEnglishDailyEnabled)}
                onChange={(e) => {
                  updatePreferences({ spokenEnglishDailyEnabled: e.target.checked });
                  showToast(
                    e.target.checked
                      ? 'Daily Spoken English reminders enabled'
                      : 'Daily Spoken English reminders paused',
                    'success'
                  );
                }}
                className="w-4 h-4 rounded border-emerald-300 text-emerald-700"
              />
              <span>{preferences.spokenEnglishDailyEnabled ? 'Enabled' : 'Off'}</span>
            </label>

            <input
              type="time"
              aria-label="Daily Spoken English reminder time"
              value={preferences.spokenEnglishReminderTime || '19:00'}
              disabled={!preferences.spokenEnglishDailyEnabled}
              onChange={(e) => updatePreferences({ spokenEnglishReminderTime: e.target.value })}
              className="min-h-[34px] rounded-xl border border-emerald-200 bg-white px-2.5 text-xs font-mono-tabular text-slate-800 disabled:opacity-50"
            />

            <button
              type="button"
              onClick={() => onNavigate('spoken-english')}
              className="min-h-[34px] rounded-xl bg-emerald-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-900"
            >
              Open Coach
            </button>
          </div>
        </div>
      </section>

      {/* Privacy & Support Tickets */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-600" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Privacy &amp; Account Controls
            </h2>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5">
            <div>
              <p className="text-xs font-bold text-slate-900">
                Hide Me From Public Leaderboard
              </p>
              <p className="text-[11px] text-slate-500">
                Opt out of appearing in top student contributor rankings.
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleLeaderboardPrivacy}
              className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold transition-colors ${
                myCommunityProfile.leaderboardOptOut
                  ? 'bg-emerald-800 text-white'
                  : 'border border-slate-300 bg-white text-slate-700'
              }`}
            >
              {myCommunityProfile.leaderboardOptOut ? 'Hidden' : 'Visible'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('study-hub')}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
            >
              <Bell className="w-4 h-4" />
              Open Full Study Dashboard
            </button>
            <button
              type="button"
              onClick={() => {
                void logout();
                onNavigate('student');
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-emerald-700" />
              <h2 className="font-display text-base font-bold text-slate-900">
                My Support Tickets ({tickets.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenContact}
              className="min-h-[36px] rounded-xl bg-emerald-800 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-900"
            >
              New Ticket
            </button>
          </div>

          {tickets.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              No support tickets submitted yet. Need help? Tap New Ticket above.
            </p>
          ) : (
            <ul className="space-y-2.5 max-h-64 overflow-y-auto">
              {tickets.map((t) => (
                <li
                  key={t.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 truncate">{t.subject}</span>
                    <span className="font-bold text-emerald-800 shrink-0">{t.status}</span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {t.category} · {formatTimestampWithTime(t.updatedAt)}
                  </p>
                  {t.adminPublicReply && (
                    <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2 text-emerald-950 flex items-start gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                      <span>Admin reply: {t.adminPublicReply}</span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Verified Certificates Earned */}
      <section className="rounded-2xl border border-amber-200 bg-[#FCFBF7] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-600" />
            <h2 className="font-display text-base font-bold text-emerald-950">
              My Verified Certificates ({myCertificates.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('exams')}
            className="text-xs font-bold text-emerald-800 hover:underline"
          >
            Attempt Mock Exams
          </button>
        </div>

        {myCertificates.length === 0 ? (
          <p className="text-xs text-slate-500">
            Complete a mock paper in MDCAT Mock Exams to automatically receive a QR-verified academic certificate.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {myCertificates.slice(0, 6).map((cert) => (
              <div
                key={cert.id}
                className="rounded-xl border border-emerald-900/15 bg-white p-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">{cert.examTitle}</p>
                  <p className="text-[11px] font-mono-tabular text-emerald-800 font-semibold">
                    {cert.scoreOutOfTotal}/{cert.totalQuestions} ({cert.percentage}%) ·{' '}
                    {cert.status === 'revoked' ? 'Revoked' : 'Verified'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewCert(cert)}
                    className="min-h-[32px] rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-bold text-emerald-900"
                  >
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => void downloadCertificatePdf(cert)}
                    className="min-h-[32px] rounded-lg bg-amber-500 px-2.5 text-[11px] font-bold text-slate-950"
                    title="Download A4 PDF"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <CertificateModal certificate={previewCert} onClose={() => setPreviewCert(null)} />

      <ProfileCustomizerModal
        open={customizerOpen}
        profile={myCommunityProfile}
        onClose={() => setCustomizerOpen(false)}
      />
    </div>
  );
}
