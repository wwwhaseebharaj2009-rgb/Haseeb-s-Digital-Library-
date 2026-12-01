import React, { useMemo, useState } from 'react';
import {
  Lock,
  Phone,
  PhoneCall,
  PhoneOff,
  Plus,
  Radio,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { usePresence } from '../contexts/PresenceContext';
import { useToast } from '../contexts/ToastContext';
import {
  createOrStartVoiceLecture,
  createSortedPairId,
  deleteCallPairPermission,
  setCallPairPermission,
  updateStudentProfileVisibility,
  updateVoiceLectureStatus,
} from '../lib/callAndLectureService';
import type {
  CommunityProfile,
  LiveVoiceLecture,
  StudentProfileVisibilityMode,
  UserProfile,
} from '../types/library';
import { useLiveCalls } from './LiveCallManager';

interface AdminCallingPrivacyPanelProps {
  actorUid: string;
  actorName: string;
  canManageProfileVisibility: boolean;
  canManageCallPermissions: boolean;
  canHostVoiceLectures: boolean;
  profiles: CommunityProfile[];
  users: UserProfile[];
  voiceLectures: LiveVoiceLecture[];
  onOpenVoiceLecturesView: () => void;
  onAudit?: (action: string, targetType: string, targetId: string, summary: string) => void;
}

interface MergedAccountOption {
  uid: string;
  displayName: string;
  email?: string;
  subtitle: string;
  isOfficialAdmin: boolean;
}

export function AdminCallingPrivacyPanel({
  actorUid,
  actorName,
  canManageProfileVisibility,
  canManageCallPermissions,
  canHostVoiceLectures,
  profiles,
  users,
  voiceLectures,
  onOpenVoiceLecturesView,
  onAudit,
}: AdminCallingPrivacyPanelProps) {
  const { showToast } = useToast();
  const { getPresenceInfo } = usePresence();
  const { ecosystemSettings, callPermissions, canCallUser, startCall, activeCall } = useLiveCalls();

  const [dialSearch, setDialSearch] = useState('');
  const [savingVisibility, setSavingVisibility] = useState(false);
  const [viewPairA, setViewPairA] = useState('');
  const [viewPairB, setViewPairB] = useState('');

  const [callUidA, setCallUidA] = useState('');
  const [callUidB, setCallUidB] = useState('');
  const [savingCallPair, setSavingCallPair] = useState(false);

  const [lectureTitle, setLectureTitle] = useState('');
  const [lectureSubject, setLectureSubject] = useState('Biology');
  const [lectureDesc, setLectureDesc] = useState('');
  const [startingLecture, setStartingLecture] = useState(false);

  const allAccounts = useMemo<MergedAccountOption[]>(() => {
    const map = new Map<string, MergedAccountOption>();
    for (const u of users) {
      map.set(u.uid, {
        uid: u.uid,
        displayName: u.fullName || u.email || 'Registered User',
        email: u.email,
        subtitle: u.role === 'admin' ? 'Administrator' : 'Registered Student',
        isOfficialAdmin: u.role === 'admin',
      });
    }
    for (const p of profiles) {
      const existing = map.get(p.uid);
      map.set(p.uid, {
        uid: p.uid,
        displayName: p.displayName || existing?.displayName || 'Student',
        email: existing?.email,
        subtitle: p.studyTrack || existing?.subtitle || 'Student',
        isOfficialAdmin: Boolean(p.isOfficialAdmin || p.badge === 'Official Admin' || existing?.isOfficialAdmin),
      });
    }
    return Array.from(map.values()).sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [users, profiles]);

  const accountNameMap = useMemo(() => {
    const map = new Map<string, MergedAccountOption>();
    allAccounts.forEach((acc) => map.set(acc.uid, acc));
    return map;
  }, [allAccounts]);

  const dialableAccounts = useMemo(() => {
    const q = dialSearch.trim().toLowerCase();
    return allAccounts
      .filter((acc) => acc.uid !== actorUid && canCallUser(acc.uid))
      .filter((acc) => {
        if (!q) return true;
        return `${acc.displayName} ${acc.email || ''} ${acc.subtitle}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const aOn = getPresenceInfo(a.uid).online ? 1 : 0;
        const bOn = getPresenceInfo(b.uid).online ? 1 : 0;
        if (aOn !== bOn) return bOn - aOn;
        return a.displayName.localeCompare(b.displayName);
      });
  }, [allAccounts, actorUid, canCallUser, dialSearch, getPresenceInfo]);

  const handleSetVisibilityMode = async (mode: StudentProfileVisibilityMode) => {
    if (savingVisibility) return;
    setSavingVisibility(true);
    try {
      await updateStudentProfileVisibility({
        mode,
        approvedProfileViewPairs: ecosystemSettings.approvedProfileViewPairs || [],
        updatedByUid: actorUid,
        updatedByName: actorName,
      });
      onAudit?.(
        'update_profile_visibility',
        'ecosystem_settings',
        'global',
        `Set student profile visibility mode to "${mode}"`
      );
      showToast('Student profile visibility updated', 'success', `Mode: ${mode}`);
    } catch (err) {
      showToast('Update failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingVisibility(false);
    }
  };

  const handleAddApprovedProfilePair = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewPairA || !viewPairB || viewPairA === viewPairB || savingVisibility) {
      showToast('Select two different users', 'error');
      return;
    }
    const pairKey = createSortedPairId(viewPairA, viewPairB);
    const existing = ecosystemSettings.approvedProfileViewPairs || [];
    if (existing.includes(pairKey)) {
      showToast('This pair is already approved to view profiles', 'info');
      return;
    }
    setSavingVisibility(true);
    try {
      const nextPairs = [...existing, pairKey];
      await updateStudentProfileVisibility({
        mode: ecosystemSettings.studentProfileVisibility,
        approvedProfileViewPairs: nextPairs,
        updatedByUid: actorUid,
        updatedByName: actorName,
      });
      onAudit?.('approve_profile_pair', 'ecosystem_settings', pairKey, 'Approved profile view pair');
      setViewPairA('');
      setViewPairB('');
      showToast('Profile visibility pair approved', 'success');
    } catch (err) {
      showToast('Failed to approve pair', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingVisibility(false);
    }
  };

  const handleRemoveApprovedProfilePair = async (pairKey: string) => {
    if (savingVisibility) return;
    setSavingVisibility(true);
    try {
      const nextPairs = (ecosystemSettings.approvedProfileViewPairs || []).filter((p) => p !== pairKey);
      await updateStudentProfileVisibility({
        mode: ecosystemSettings.studentProfileVisibility,
        approvedProfileViewPairs: nextPairs,
        updatedByUid: actorUid,
        updatedByName: actorName,
      });
      onAudit?.('remove_profile_pair', 'ecosystem_settings', pairKey, 'Removed profile view pair');
      showToast('Profile view pair removed', 'info');
    } catch (err) {
      showToast('Remove failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingVisibility(false);
    }
  };

  const handleAllowCallPair = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!callUidA || !callUidB || callUidA === callUidB || savingCallPair) {
      showToast('Choose two different users to authorize', 'error');
      return;
    }
    const userA = accountNameMap.get(callUidA);
    const userB = accountNameMap.get(callUidB);
    if (!userA || !userB) return;

    setSavingCallPair(true);
    try {
      const pairId = await setCallPairPermission({
        uidA: userA.uid,
        uidB: userB.uid,
        nameA: userA.displayName,
        nameB: userB.displayName,
        enabled: true,
        grantedByUid: actorUid,
        grantedByName: actorName,
      });
      onAudit?.(
        'allow_call_pair',
        'call_permission',
        pairId,
        `Authorized calling between ${userA.displayName} & ${userB.displayName}`
      );
      setCallUidA('');
      setCallUidB('');
      showToast('Audio calling authorized', 'success', `${userA.displayName} ↔ ${userB.displayName}`);
    } catch (err) {
      showToast('Failed to save calling pair', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingCallPair(false);
    }
  };

  const handleQuickStartLecture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lectureTitle.trim() || startingLecture) return;
    setStartingLecture(true);
    try {
      const id = await createOrStartVoiceLecture({
        title: lectureTitle.trim(),
        subject: lectureSubject.trim() || 'MDCAT Prep',
        description: lectureDesc.trim(),
        hostUid: actorUid,
        hostName: actorName,
      });
      onAudit?.('start_voice_lecture', 'voice_lecture', id, `Started live voice lecture "${lectureTitle.trim()}"`);
      setLectureTitle('');
      setLectureDesc('');
      showToast('Live voice lecture created — opening Voice Studio', 'success');
      onOpenVoiceLecturesView();
    } catch (err) {
      showToast('Could not start lecture', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setStartingLecture(false);
    }
  };

  const approvedPairs = ecosystemSettings.approvedProfileViewPairs || [];

  return (
    <div className="space-y-6">
      {/* 0. Direct Call Any Registered User (Owner Universal Dialer) */}
      {canManageCallPermissions && (
        <section className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-950 text-white p-5 sm:p-6 space-y-4 shadow-md">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/15 pb-3">
            <div className="flex items-start gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-amber-400/20 border border-amber-300/40 text-amber-300 flex items-center justify-center shrink-0">
                <PhoneCall className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold">
                  Direct Call Any User / Student (Owner Universal Dialer)
                </h3>
                <p className="text-xs text-emerald-100/80">
                  Call any registered account immediately with a real-time WebRTC audio connection and live receiver ringtone.
                </p>
              </div>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-emerald-200 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={dialSearch}
                onChange={(e) => setDialSearch(e.target.value)}
                placeholder="Search student or email..."
                className="w-full min-h-[38px] rounded-xl border border-white/20 bg-white/10 pl-9 pr-3 text-xs text-white placeholder:text-emerald-200/70 focus:outline-none focus:border-amber-300"
              />
            </div>
          </div>

          {dialableAccounts.length === 0 ? (
            <p className="text-xs text-emerald-100/80 py-4 text-center">
              No matching callable accounts found. Registered users appear automatically as soon as they sign in.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto pr-1">
              {dialableAccounts.map((acc) => {
                const p = getPresenceInfo(acc.uid);
                return (
                  <div
                    key={acc.uid}
                    className="rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            p.online ? 'bg-emerald-400' : 'bg-slate-400'
                          }`}
                        />
                        <p className="text-xs font-bold text-white truncate">{acc.displayName}</p>
                      </div>
                      <p className="text-[11px] text-emerald-100/75 truncate pl-3.5">
                        {p.online ? `Online${p.area ? ` · ${p.area}` : ''}` : p.label}
                        {acc.email ? ` · ${acc.email}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(activeCall)}
                      onClick={() => void startCall(acc.uid, acc.displayName)}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-emerald-950 hover:bg-amber-300 disabled:opacity-50 shrink-0"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      Call
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 1. Student Profile Visibility Control */}
      {canManageProfileVisibility && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-slate-900">
                  Student Profile Visibility &amp; Privacy Control
                </h3>
                <p className="text-xs text-slate-500">
                  Control whether students can view each other&apos;s profiles in Community, Chat DM picker, and Students tab.
                </p>
              </div>
            </div>
            <span className="rounded-lg bg-emerald-950 px-2.5 py-1 text-[11px] font-bold text-amber-300 uppercase">
              Current: {ecosystemSettings.studentProfileVisibility.replace('_', ' ')}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(
              [
                {
                  mode: 'hidden' as const,
                  title: 'Hidden (Default Privacy)',
                  desc: 'Students cannot browse or inspect classmates’ profiles. Only Official Admins stay visible.',
                },
                {
                  mode: 'approved_only' as const,
                  title: 'Approved Pairs Only',
                  desc: 'Only specific student pairs you approve below can view each other’s profile.',
                },
                {
                  mode: 'public' as const,
                  title: 'Visible to All Students',
                  desc: 'Students can view classmate profiles, followers, and DM peers openly.',
                },
              ]
            ).map((opt) => {
              const active = ecosystemSettings.studentProfileVisibility === opt.mode;
              return (
                <button
                  key={opt.mode}
                  type="button"
                  disabled={savingVisibility}
                  onClick={() => void handleSetVisibilityMode(opt.mode)}
                  className={`rounded-2xl border p-4 text-left transition-all ${
                    active
                      ? 'border-emerald-700 bg-emerald-50 ring-1 ring-emerald-700'
                      : 'border-slate-200 bg-slate-50/60 hover:border-emerald-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs sm:text-sm font-bold text-slate-900">{opt.title}</p>
                    {active && <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">{opt.desc}</p>
                </button>
              );
            })}
          </div>

          {ecosystemSettings.studentProfileVisibility === 'approved_only' && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
              <p className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-emerald-700" />
                Approved Profile-View Pairs ({approvedPairs.length})
              </p>
              <form onSubmit={handleAddApprovedProfilePair} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={viewPairA}
                  onChange={(e) => setViewPairA(e.target.value)}
                  className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                >
                  <option value="">Select Student A...</option>
                  {allAccounts.map((p) => (
                    <option key={p.uid} value={p.uid}>
                      {p.displayName} ({p.subtitle})
                    </option>
                  ))}
                </select>
                <select
                  value={viewPairB}
                  onChange={(e) => setViewPairB(e.target.value)}
                  className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                >
                  <option value="">Select Student B...</option>
                  {allAccounts.map((p) => (
                    <option key={p.uid} value={p.uid}>
                      {p.displayName} ({p.subtitle})
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={savingVisibility || !viewPairA || !viewPairB}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-800 px-4 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Approve Pair
                </button>
              </form>
              {approvedPairs.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {approvedPairs.map((pairKey) => {
                    const [uA, uB] = pairKey.split('__');
                    const nameA = accountNameMap.get(uA)?.displayName || uA;
                    const nameB = accountNameMap.get(uB)?.displayName || uB;
                    return (
                      <span
                        key={pairKey}
                        className="inline-flex items-center gap-2 rounded-xl border border-emerald-300 bg-white px-3 py-1 text-xs font-semibold text-slate-800"
                      >
                        {nameA} ↔ {nameB}
                        <button
                          type="button"
                          onClick={() => void handleRemoveApprovedProfilePair(pairKey)}
                          aria-label={`Remove approved pair ${nameA} and ${nameB}`}
                          className="text-rose-600 hover:text-rose-800"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* 2. Authorized 2-Person Audio Calling Pairs */}
      {canManageCallPermissions && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                <Phone className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-slate-900">
                  Authorized 1-on-1 Audio Calling Pairs ({callPermissions.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Only the specific two-person pairs enabled here can initiate live audio calls with each other. The Super Owner can always call anyone.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-lg bg-amber-100 border border-amber-300 px-2.5 py-1 text-[11px] font-bold text-amber-900">
              <ShieldCheck className="w-3.5 h-3.5" />
              Owner Universal Call Active
            </span>
          </div>

          <form onSubmit={handleAllowCallPair} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select
              value={callUidA}
              onChange={(e) => setCallUidA(e.target.value)}
              className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs sm:text-sm"
            >
              <option value="">Select Person A...</option>
              {allAccounts.map((p) => (
                <option key={p.uid} value={p.uid}>
                  {p.displayName} ({p.subtitle})
                </option>
              ))}
            </select>
            <select
              value={callUidB}
              onChange={(e) => setCallUidB(e.target.value)}
              className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs sm:text-sm"
            >
              <option value="">Select Person B...</option>
              {allAccounts.map((p) => (
                <option key={p.uid} value={p.uid}>
                  {p.displayName} ({p.subtitle})
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={savingCallPair || !callUidA || !callUidB}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-800 px-4 text-xs sm:text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
            >
              <Phone className="w-4 h-4" />
              {savingCallPair ? 'Saving...' : 'Allow Calling Pair'}
            </button>
          </form>

          {callPermissions.length === 0 ? (
            <p className="text-xs text-slate-500 py-3 text-center">
              No student calling pairs authorized yet. Only the Super Owner can initiate calls until a pair is added.
            </p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {callPermissions.map((pair) => (
                <div
                  key={pair.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-900">
                      {pair.nameA} ↔ {pair.nameB}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Authorized by {pair.grantedByName || 'Admin'} ·{' '}
                      <span className={pair.enabled ? 'text-emerald-700 font-bold' : 'text-amber-700 font-bold'}>
                        {pair.enabled ? 'Calling Active' : 'Paused'}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        void setCallPairPermission({
                          uidA: pair.uidA,
                          uidB: pair.uidB,
                          nameA: pair.nameA,
                          nameB: pair.nameB,
                          enabled: !pair.enabled,
                          grantedByUid: actorUid,
                          grantedByName: actorName,
                        }).then(() => {
                          showToast(pair.enabled ? 'Calling pair paused' : 'Calling pair enabled', 'success');
                        })
                      }
                      className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      {pair.enabled ? 'Pause' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void deleteCallPairPermission(pair.id).then(() => {
                          onAudit?.(
                            'revoke_call_pair',
                            'call_permission',
                            pair.id,
                            `Revoked calling between ${pair.nameA} & ${pair.nameB}`
                          );
                          showToast('Calling pair revoked', 'info');
                        })
                      }
                      className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-rose-700 px-3 font-bold text-white hover:bg-rose-800"
                    >
                      <PhoneOff className="w-3.5 h-3.5" />
                      Revoke
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 3. Live Voice Lectures Broadcast Control */}
      {canHostVoiceLectures && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <Radio className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-slate-900">
                  Live Voice Lectures Studio
                </h3>
                <p className="text-xs text-slate-500">
                  Broadcast live PCM audio lectures to all students or open the full interactive Voice Lecture Hall.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenVoiceLecturesView}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-950"
            >
              <Radio className="w-3.5 h-3.5 text-amber-300" />
              Open Full Voice Lectures &amp; Calls Hub
            </button>
          </div>

          <form onSubmit={handleQuickStartLecture} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              type="text"
              required
              value={lectureTitle}
              onChange={(e) => setLectureTitle(e.target.value)}
              placeholder="Lecture title (e.g. Cardiac Cycle Live Review) *"
              className="sm:col-span-2 min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs sm:text-sm"
            />
            <input
              type="text"
              value={lectureSubject}
              onChange={(e) => setLectureSubject(e.target.value)}
              placeholder="Subject (Biology, Physics...)"
              className="min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs sm:text-sm"
            />
            <button
              type="submit"
              disabled={startingLecture || !lectureTitle.trim()}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs sm:text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              <Radio className="w-4 h-4" />
              {startingLecture ? 'Starting...' : 'Go Live Now'}
            </button>
          </form>

          {voiceLectures.length > 0 && (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {voiceLectures.slice(0, 10).map((lec) => (
                <div
                  key={lec.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-900">
                      {lec.title}{' '}
                      <span
                        className={`ml-1 rounded px-1.5 py-0.5 text-[10px] uppercase ${
                          lec.status === 'live'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {lec.status}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {lec.subject} · Host: {lec.hostName} · {lec.listenerCount || 0} listeners
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onOpenVoiceLecturesView}
                      className="min-h-[32px] rounded-lg border border-emerald-300 bg-emerald-50 px-3 font-bold text-emerald-900"
                    >
                      Enter Studio
                    </button>
                    {lec.status === 'live' && (
                      <button
                        type="button"
                        onClick={() =>
                          void updateVoiceLectureStatus(lec.id, 'ended', lec.listenerCount).then(() =>
                            showToast('Lecture ended', 'info')
                          )
                        }
                        className="min-h-[32px] rounded-lg bg-rose-700 px-3 font-bold text-white"
                      >
                        End Live
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
