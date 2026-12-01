import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Headphones,
  MessageSquare,
  Mic,
  MicOff,
  Phone,
  PhoneCall,
  Plus,
  Radio,
  Send,
  ShieldCheck,
  Trash2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useLiveCalls } from './LiveCallManager';
import {
  createOrStartVoiceLecture,
  deleteCallPairPermission,
  deleteVoiceLecture,
  postVoiceLectureQuestion,
  setCallPairPermission,
  subscribeLiveVoiceLectures,
  subscribeVoiceLectureQuestions,
  updateVoiceLectureStatus,
} from '../lib/callAndLectureService';
import { subscribeCommunityProfiles } from '../lib/communityService';
import { subscribeUsersForAdmin } from '../lib/libraryService';
import { COMMUNITY_SUBJECTS, formatRelativeTime } from '../lib/validation';
import type {
  CommunityProfile,
  LiveVoiceLecture,
  UserProfile,
  VoiceLectureQuestion,
} from '../types/library';

interface VoiceLecturesHubProps {
  onBack: () => void;
}

const TARGET_SAMPLE_RATE = 16000;

function downsampleFloat32ToInt16(buffer: Float32Array, inputSampleRate: number): ArrayBuffer {
  if (inputSampleRate === TARGET_SAMPLE_RATE) {
    const out = new Int16Array(buffer.length);
    for (let i = 0; i < buffer.length; i += 1) {
      const s = Math.max(-1, Math.min(1, buffer[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out.buffer;
  }
  const ratio = inputSampleRate / TARGET_SAMPLE_RATE;
  const newLength = Math.round(buffer.length / ratio);
  const out = new Int16Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < out.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i += 1) {
      accum += buffer[i];
      count += 1;
    }
    const sample = count > 0 ? Math.max(-1, Math.min(1, accum / count)) : 0;
    out[offsetResult] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }
  return out.buffer;
}

export function VoiceLecturesHub({ onBack }: VoiceLecturesHubProps) {
  const { firebaseUser: user, profile, isOwner, hasPermission } = useAuth();
  const { showToast } = useToast();
  const { callPermissions, canCallUser, startCall, activeCall, requestMediaPermissions } = useLiveCalls();

  const canHostLectures = isOwner || hasPermission('hostVoiceLectures');
  const canManagePairs = isOwner;

  const [lectures, setLectures] = useState<LiveVoiceLecture[]>([]);
  const [profiles, setProfiles] = useState<CommunityProfile[]>([]);
  const [adminUsers, setAdminUsers] = useState<UserProfile[]>([]);
  const [selectedLectureId, setSelectedLectureId] = useState<string>('');
  const [questions, setQuestions] = useState<VoiceLectureQuestion[]>([]);
  const [questionDraft, setQuestionDraft] = useState('');
  const [sendingQ, setSendingQ] = useState(false);

  // Create/Start Lecture form
  const [newTitle, setNewTitle] = useState('');
  const [newSubject, setNewSubject] = useState<string>(COMMUNITY_SUBJECTS[0]);
  const [newDesc, setNewDesc] = useState('');
  const [creatingLecture, setCreatingLecture] = useState(false);

  // Pair Permission Form
  const [pairUidA, setPairUidA] = useState('');
  const [pairUidB, setPairUidB] = useState('');
  const [savingPair, setSavingPair] = useState(false);

  // WebSocket Live Audio Broadcast & Playback state
  const [isBroadcasting, setIsBroadcasting] = useState(false);
  const [broadcastMuted, setBroadcastMuted] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [hostStreaming, setHostStreaming] = useState(false);
  const [wsListenerCount, setWsListenerCount] = useState<number>(0);

  const wsRef = useRef<WebSocket | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const broadcastMutedRef = useRef(false);

  useEffect(() => {
    broadcastMutedRef.current = broadcastMuted;
  }, [broadcastMuted]);

  useEffect(() => {
    return subscribeLiveVoiceLectures((items) => {
      setLectures(items);
      setSelectedLectureId((prev) => {
        if (prev && items.some((l) => l.id === prev)) return prev;
        const firstLive = items.find((l) => l.status === 'live') || items[0];
        return firstLive?.id || '';
      });
    });
  }, []);

  useEffect(() => {
    if (!user) return;
    return subscribeCommunityProfiles(setProfiles);
  }, [user]);

  useEffect(() => {
    if (!user || (!canManagePairs && !isOwner)) {
      setAdminUsers([]);
      return;
    }
    return subscribeUsersForAdmin(setAdminUsers);
  }, [user, canManagePairs, isOwner]);

  useEffect(() => {
    if (!selectedLectureId) {
      setQuestions([]);
      return;
    }
    return subscribeVoiceLectureQuestions(selectedLectureId, setQuestions);
  }, [selectedLectureId]);

  const stopAudioEngine = () => {
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    nextPlayTimeRef.current = 0;
    setIsBroadcasting(false);
    setIsListening(false);
    setBroadcastMuted(false);
  };

  useEffect(() => {
    return () => {
      stopAudioEngine();
    };
  }, []);

  const selectedLecture = useMemo(
    () => lectures.find((l) => l.id === selectedLectureId) || null,
    [lectures, selectedLectureId]
  );

  const buildWsUrl = (lectureId: string, role: 'host' | 'listener') => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws/voice-lectures?lectureId=${encodeURIComponent(lectureId)}&role=${role}`;
  };

  const handleStartBroadcast = async (lecture: LiveVoiceLecture) => {
    stopAudioEngine();
    try {
      await requestMediaPermissions(false);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;

      const ws = new WebSocket(buildWsUrl(lecture.id, 'host'));
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      ws.onmessage = (evt) => {
        if (typeof evt.data === 'string') {
          try {
            const msg = JSON.parse(evt.data) as { type?: string; count?: number };
            if (msg.type === 'listeners' && typeof msg.count === 'number') {
              setWsListenerCount(msg.count);
            }
          } catch {
            // Ignore malformed JSON
          }
        }
      };

      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (event) => {
        if (broadcastMutedRef.current) return;
        if (ws.readyState !== WebSocket.OPEN) return;
        const input = event.inputBuffer.getChannelData(0);
        const pcmBuffer = downsampleFloat32ToInt16(input, ctx.sampleRate);
        ws.send(pcmBuffer);
      };

      source.connect(processor);
      processor.connect(ctx.destination);

      if (lecture.status !== 'live') {
        await updateVoiceLectureStatus(lecture.id, 'live');
      }
      setIsBroadcasting(true);
      showToast('Live voice broadcast active', 'success', 'Students listening now hear your voice live.');
    } catch {
      stopAudioEngine();
      showToast(
        'Microphone access needed',
        'info',
        'Allow microphone access in your browser prompt to broadcast live voice.'
      );
    }
  };

  const handleJoinAsListener = async (lecture: LiveVoiceLecture) => {
    stopAudioEngine();
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx({ sampleRate: TARGET_SAMPLE_RATE });
      await ctx.resume();
      audioCtxRef.current = ctx;
      nextPlayTimeRef.current = ctx.currentTime + 0.08;

      const ws = new WebSocket(buildWsUrl(lecture.id, 'listener'));
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      ws.onmessage = (evt) => {
        if (typeof evt.data === 'string') {
          try {
            const msg = JSON.parse(evt.data) as {
              type?: string;
              count?: number;
              streaming?: boolean;
            };
            if (msg.type === 'listeners' && typeof msg.count === 'number') {
              setWsListenerCount(msg.count);
            } else if (msg.type === 'host_status') {
              setHostStreaming(Boolean(msg.streaming));
            }
          } catch {
            // Ignore
          }
          return;
        }

        const buf = evt.data as ArrayBuffer;
        const int16 = new Int16Array(buf);
        if (int16.length === 0) return;

        const audioBuf = ctx.createBuffer(1, int16.length, TARGET_SAMPLE_RATE);
        const channel = audioBuf.getChannelData(0);
        for (let i = 0; i < int16.length; i += 1) {
          channel[i] = int16[i] / 0x8000;
        }
        const source = ctx.createBufferSource();
        source.buffer = audioBuf;
        source.connect(ctx.destination);

        const now = ctx.currentTime;
        if (nextPlayTimeRef.current < now) {
          nextPlayTimeRef.current = now + 0.05;
        }
        source.start(nextPlayTimeRef.current);
        nextPlayTimeRef.current += audioBuf.duration;
      };

      setIsListening(true);
      showToast(`Joined "${lecture.title}" live stream`, 'success');
    } catch (err) {
      stopAudioEngine();
      showToast(
        'Audio playback error',
        'error',
        err instanceof Error ? err.message : undefined
      );
    }
  };

  const handleLaunchLecture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile || !newTitle.trim()) return;
    setCreatingLecture(true);
    try {
      const id = await createOrStartVoiceLecture({
        title: newTitle.trim(),
        subject: newSubject,
        description: newDesc.trim(),
        hostUid: user.uid,
        hostName: profile.fullName || 'Owner / Admin',
      });
      setSelectedLectureId(id);
      setNewTitle('');
      setNewDesc('');
      showToast('Live lecture room created', 'success', 'Tap "Go Live with Mic" to start speaking.');
    } catch (err) {
      showToast('Could not create lecture', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setCreatingLecture(false);
    }
  };

    const mergedAccounts = useMemo(() => {
      const map = new Map<string, { uid: string; displayName: string; studyTrack: string }>();
      for (const p of profiles) {
        map.set(p.uid, {
          uid: p.uid,
          displayName: p.displayName,
          studyTrack: p.studyTrack || 'MDCAT Aspirant',
        });
      }
      for (const u of adminUsers) {
        if (!map.has(u.uid)) {
          map.set(u.uid, {
            uid: u.uid,
            displayName: u.fullName || u.email,
            studyTrack: u.role === 'admin' ? 'Official Admin' : 'Registered Student',
          });
        }
      }
      for (const pair of callPermissions) {
        if (!map.has(pair.uidA)) {
          map.set(pair.uidA, {
            uid: pair.uidA,
            displayName: pair.nameA || pair.uidA,
            studyTrack: 'Authorized Peer',
          });
        }
        if (!map.has(pair.uidB)) {
          map.set(pair.uidB, {
            uid: pair.uidB,
            displayName: pair.nameB || pair.uidB,
            studyTrack: 'Authorized Peer',
          });
        }
      }
      return Array.from(map.values()).sort((a, b) => a.displayName.localeCompare(b.displayName));
    }, [profiles, adminUsers, callPermissions]);

    const handleGrantPair = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile || !pairUidA || !pairUidB || pairUidA === pairUidB) {
      showToast('Select two different users to authorize calling.', 'error');
      return;
    }
    const userA = mergedAccounts.find((p) => p.uid === pairUidA);
    const userB = mergedAccounts.find((p) => p.uid === pairUidB);
    if (!userA || !userB) return;

    setSavingPair(true);
    try {
      await setCallPairPermission({
        uidA: userA.uid,
        uidB: userB.uid,
        nameA: userA.displayName,
        nameB: userB.displayName,
        enabled: true,
        grantedByUid: user.uid,
        grantedByName: profile.fullName,
      });
      setPairUidA('');
      setPairUidB('');
      showToast('Calling pair enabled', 'success', `${userA.displayName} & ${userB.displayName} can now call each other.`);
    } catch (err) {
      showToast('Could not save pair permission', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingPair(false);
    }
  };

  const callablePeers = useMemo(() => {
    if (!user) return [];
    return mergedAccounts.filter((p) => p.uid !== user.uid && canCallUser(p.uid));
  }, [mergedAccounts, user, canCallUser]);

  const handleSendQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLecture || !user || !profile || !questionDraft.trim()) return;
    setSendingQ(true);
    try {
      await postVoiceLectureQuestion({
        lectureId: selectedLecture.id,
        authorUid: user.uid,
        authorName: profile.fullName || 'Student',
        body: questionDraft.trim(),
      });
      setQuestionDraft('');
    } catch (err) {
      showToast('Could not post question', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setSendingQ(false);
    }
  };

  return (
    <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-emerald-950/15 bg-white px-4 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-50"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Home
        </button>
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 px-3.5 py-2 rounded-xl">
          <Radio className="w-4 h-4 text-emerald-700" />
          Live Voice Lectures &amp; Authorized Calls
        </div>
      </div>

      {/* Host New Live Voice Lecture (Owner / Authorized Admin) */}
      {canHostLectures && (
        <section className="rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-900 text-white p-6 shadow-md space-y-4">
          <div className="flex items-center gap-2.5">
            <Radio className="w-5 h-5 text-amber-300" />
            <div>
              <h1 className="font-display text-xl font-bold">Start a Live Voice Lecture</h1>
              <p className="text-xs text-emerald-100/80">
                Broadcast real-time audio directly from your microphone to all connected students.
              </p>
            </div>
          </div>
          <form onSubmit={handleLaunchLecture} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Lecture title (e.g., Nervous System High-Yield Revision)"
              className="sm:col-span-2 min-h-[44px] rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-sm text-white placeholder:text-emerald-200/70 focus:outline-none focus:border-amber-300"
            />
            <select
              value={newSubject}
              onChange={(e) => setNewSubject(e.target.value)}
              className="min-h-[44px] rounded-xl border border-white/20 bg-emerald-950 px-3 py-2 text-sm font-semibold text-white"
            >
              {COMMUNITY_SUBJECTS.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={creatingLecture || !newTitle.trim()}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              {creatingLecture ? 'Creating...' : 'Create Room'}
            </button>
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Optional lecture agenda or syllabus chapters covered..."
              className="sm:col-span-4 min-h-[40px] rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-xs text-white placeholder:text-emerald-200/70 focus:outline-none"
            />
          </form>
        </section>
      )}

      {/* Main Split: Live Voice Lectures + Live Audio Classroom */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
            <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
              <Headphones className="w-5 h-5 text-emerald-700" />
              Live &amp; Recent Voice Lectures
            </h2>
            {lectures.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">
                No live voice lectures right now. When the Owner or an instructor goes live, it will appear here.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                {lectures.map((lec) => {
                  const selected = lec.id === selectedLectureId;
                  return (
                    <button
                      key={lec.id}
                      type="button"
                      onClick={() => {
                        stopAudioEngine();
                        setSelectedLectureId(lec.id);
                      }}
                      className={`w-full text-left rounded-2xl border p-3.5 transition-colors ${
                        selected
                          ? 'border-emerald-700 bg-emerald-50/70'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                          {lec.subject}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            lec.status === 'live'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {lec.status === 'live' && (
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-600 animate-ping" />
                          )}
                          {lec.status}
                        </span>
                      </div>
                      <p className="font-semibold text-sm text-slate-900 mt-1">{lec.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Host: {lec.hostName} · {formatRelativeTime(lec.createdAt)}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 1-on-1 Live Audio Calling Box */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                <PhoneCall className="w-5 h-5 text-emerald-700" />
                Live 1-on-1 Audio Calls
              </h2>
              {isOwner && (
                <span className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-lg">
                  Owner Universal Access
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              {isOwner
                ? 'As Super Owner, you can place a live ringtone audio call to any registered member.'
                : 'You can call members explicitly paired for you by the Owner or Admin.'}
            </p>
            {callablePeers.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-3">
                No calling pairs are currently authorized for your account.
              </p>
            ) : (
              <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
                {callablePeers.map((peer) => (
                  <div
                    key={peer.uid}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{peer.displayName}</p>
                      <p className="text-[11px] text-slate-500 truncate">{peer.studyTrack}</p>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(activeCall)}
                      onClick={() => void startCall(peer.uid, peer.displayName)}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      Call
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Active Lecture Stage */}
        <div className="lg:col-span-7 space-y-5">
          {selectedLecture ? (
            <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                    {selectedLecture.subject} · Hosted by {selectedLecture.hostName}
                  </span>
                  <h2 className="font-display text-2xl font-bold text-slate-900 mt-1">
                    {selectedLecture.title}
                  </h2>
                  {selectedLecture.description && (
                    <p className="text-sm text-slate-600 mt-1">{selectedLecture.description}</p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">
                    <Users className="w-3.5 h-3.5 text-emerald-700" />
                    {wsListenerCount} listening now
                  </span>
                </div>
              </div>

              {/* Audio Stream Controls */}
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-emerald-950 space-y-0.5">
                  <p className="font-bold">
                    {isBroadcasting
                      ? 'You are broadcasting live audio from your mic'
                      : isListening
                      ? hostStreaming
                        ? 'Receiving live instructor audio stream'
                        : 'Connected — waiting for host microphone audio...'
                      : selectedLecture.status === 'live'
                      ? 'Audio stream ready to join'
                      : 'This lecture session has ended'}
                  </p>
                  <p className="text-emerald-800">
                    Low-latency 16kHz live voice relay over encrypted WebSocket.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canHostLectures && selectedLecture.status === 'live' && (
                    <>
                      {!isBroadcasting ? (
                        <button
                          type="button"
                          onClick={() => void handleStartBroadcast(selectedLecture)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-900"
                        >
                          <Mic className="w-4 h-4" />
                          Go Live with Mic
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setBroadcastMuted((m) => !m)}
                            className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold ${
                              broadcastMuted
                                ? 'bg-amber-500 text-slate-950'
                                : 'bg-white border border-slate-300 text-slate-800'
                            }`}
                          >
                            {broadcastMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                            {broadcastMuted ? 'Mic Muted' : 'Mute Mic'}
                          </button>
                          <button
                            type="button"
                            onClick={stopAudioEngine}
                            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-bold text-white"
                          >
                            Stop Mic
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={async () => {
                          stopAudioEngine();
                          await updateVoiceLectureStatus(selectedLecture.id, 'ended', wsListenerCount);
                          showToast('Voice lecture ended', 'success');
                        }}
                        className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700"
                      >
                        End Lecture
                      </button>
                    </>
                  )}

                  {selectedLecture.status === 'live' && !isBroadcasting && (
                    <button
                      type="button"
                      onClick={() =>
                        isListening ? stopAudioEngine() : void handleJoinAsListener(selectedLecture)
                      }
                      className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold ${
                        isListening
                          ? 'bg-rose-600 text-white hover:bg-rose-700'
                          : 'bg-emerald-800 text-white hover:bg-emerald-900'
                      }`}
                    >
                      {isListening ? (
                        <>
                          <VolumeX className="w-4 h-4" />
                          Leave Audio Stream
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-4 h-4" />
                          Listen Live
                        </>
                      )}
                    </button>
                  )}

                  {canHostLectures && (
                    <button
                      type="button"
                      onClick={() => void deleteVoiceLecture(selectedLecture.id)}
                      aria-label="Delete lecture room"
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Live Lecture Classroom Questions */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-emerald-700" />
                  Live Classroom Questions ({questions.length})
                </h3>
                <div className="space-y-2 max-h-[260px] overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-3">
                  {questions.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-4">
                      No questions posted yet during this session.
                    </p>
                  ) : (
                    questions.map((q) => (
                      <div key={q.id} className="rounded-xl bg-white border border-slate-200 px-3 py-2">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span className="font-bold text-slate-800">{q.authorName}</span>
                          <span>{formatRelativeTime(q.createdAt)}</span>
                        </div>
                        <p className="text-xs text-slate-700 mt-1">{q.body}</p>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleSendQuestion} className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={1200}
                    value={questionDraft}
                    onChange={(e) => setQuestionDraft(e.target.value)}
                    placeholder="Ask a live question to the instructor..."
                    className="flex-1 min-h-[42px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sendingQ || !questionDraft.trim()}
                    className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Ask
                  </button>
                </form>
              </div>
            </section>
          ) : (
            <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-slate-500">
              Select a voice lecture on the left or wait for the Owner/instructor to start a live lecture.
            </div>
          )}

          {/* Owner / Admin Pair Calling Authorizations Panel */}
          {canManagePairs && (
            <section className="rounded-3xl border border-emerald-200 bg-white p-6 space-y-4 shadow-xs">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-700" />
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Authorized 1-on-1 Calling Pairs (Owner / Admin Control)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Choose which exact pair of users may call each other. Only enabled pairs (plus the Super Owner) can initiate calls.
                  </p>
                </div>
              </div>

              <form onSubmit={handleGrantPair} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select
                  value={pairUidA}
                  onChange={(e) => setPairUidA(e.target.value)}
                  className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
                >
                  <option value="">Select First Person...</option>
                  {mergedAccounts.map((p) => (
                    <option key={p.uid} value={p.uid}>
                      {p.displayName}
                    </option>
                  ))}
                </select>
                <select
                  value={pairUidB}
                  onChange={(e) => setPairUidB(e.target.value)}
                  className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
                >
                  <option value="">Select Second Person...</option>
                  {mergedAccounts.map((p) => (
                    <option key={p.uid} value={p.uid}>
                      {p.displayName}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={savingPair || !pairUidA || !pairUidB || pairUidA === pairUidB}
                  className="min-h-[42px] rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
                >
                  {savingPair ? 'Authorizing...' : 'Allow Calling Pair'}
                </button>
              </form>

              {callPermissions.length > 0 && (
                <div className="space-y-2 max-h-[220px] overflow-y-auto">
                  {callPermissions.map((pair) => (
                    <div
                      key={pair.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">
                          {pair.nameA} ↔ {pair.nameB}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {pair.enabled ? 'Allowed to call each other' : 'Paused'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void deleteCallPairPermission(pair.id)}
                        className="min-h-[34px] rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        Revoke
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
