import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Mic, MicOff, Phone, PhoneCall, PhoneOff, ShieldCheck, Volume2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationContext';
import { useToast } from '../contexts/ToastContext';
import {
  addLiveCallCandidate,
  answerLiveAudioCall,
  canInitiateAudioCall,
  initiateLiveAudioCall,
  subscribeCallPermissions,
  subscribeCallSession,
  subscribeEcosystemSettings,
  subscribeIncomingCalls,
  subscribeLiveCallCandidates,
  updateLiveCallStatus,
} from '../lib/callAndLectureService';
import {
  sendDeviceNotification,
  startIncomingCallRingtone,
  startOutgoingRingbackTone,
  stopIncomingCallRingtone,
  stopOutgoingRingbackTone,
} from '../lib/notificationService';
import type {
  CallPermissionPair,
  EcosystemSettings,
  LiveCallSession,
} from '../types/library';

type MediaPermState = PermissionState | 'unknown';

type PendingCallAction =
  | { kind: 'outgoing'; targetUid: string; targetName: string }
  | { kind: 'incoming'; call: LiveCallSession };

interface CallContextValue {
  callPermissions: CallPermissionPair[];
  ecosystemSettings: EcosystemSettings;
  activeCall: LiveCallSession | null;
  incomingCall: LiveCallSession | null;
  isMuted: boolean;
  listenOnly: boolean;
  callSeconds: number;
  micPermission: MediaPermState;
  cameraPermission: MediaPermState;
  requestMediaPermissions: (needsVideo?: boolean) => Promise<boolean>;
  canCallUser: (targetUid: string) => boolean;
  startCall: (targetUid: string, targetName: string) => Promise<void>;
  acceptIncomingCall: () => Promise<void>;
  declineIncomingCall: () => Promise<void>;
  endActiveCall: () => Promise<void>;
  toggleMute: () => void;
}

const CallContext = createContext<CallContextValue | undefined>(undefined);

const ICE_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

const MEDIA_BANNER_DISMISS_KEY = 'mdcat_blaze_media_prompt_dismissed';

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function CallProvider({ children }: { children: React.ReactNode }) {
  const { firebaseUser: user, profile, isOwner } = useAuth();
  const { preferences } = useNotifications();
  const { showToast } = useToast();

  const [callPermissions, setCallPermissions] = useState<CallPermissionPair[]>([]);
  const [ecosystemSettings, setEcosystemSettings] = useState<EcosystemSettings>({
    id: 'global',
    studentProfileVisibility: 'hidden',
    approvedProfileViewPairs: [],
    updatedByUid: '',
    updatedAt: null,
  });
  const [incomingQueue, setIncomingQueue] = useState<LiveCallSession[]>([]);
  const [activeCallId, setActiveCallId] = useState<string | null>(null);
  const [activeCall, setActiveCall] = useState<LiveCallSession | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [listenOnly, setListenOnly] = useState(false);
  const [iceConnected, setIceConnected] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);

  const [micPermission, setMicPermission] = useState<MediaPermState>('unknown');
  const [cameraPermission, setCameraPermission] = useState<MediaPermState>('unknown');
  const [bannerDismissed, setBannerDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem(MEDIA_BANNER_DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [requestingMedia, setRequestingMedia] = useState(false);
  const [pendingMediaPrompt, setPendingMediaPrompt] = useState<PendingCallAction | null>(null);
  const [mediaPromptNote, setMediaPromptNote] = useState('');

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const processedCandidatesRef = useRef<Set<string>>(new Set());
  const pendingRemoteCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const answerAppliedRef = useRef(false);
  const ringingCallIdRef = useRef<string | null>(null);
  const notifiedCallIdsRef = useRef<Set<string>>(new Set());

  // Only the Super Owner manages calling pairs across students
  const isCallManager = isOwner;

  // Query browser microphone & camera permissions cleanly without prompting prematurely
  const refreshMediaPermissions = useCallback(async (): Promise<{
    mic: MediaPermState;
    camera: MediaPermState;
  }> => {
    let mic: MediaPermState = 'unknown';
    let camera: MediaPermState = 'unknown';
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      try {
        const micStatus = await navigator.permissions.query({
          name: 'microphone' as PermissionName,
        });
        mic = micStatus.state;
        micStatus.onchange = () => setMicPermission(micStatus.state);
      } catch {
        // Permissions API unsupported for microphone in some browsers
      }
      try {
        const camStatus = await navigator.permissions.query({
          name: 'camera' as PermissionName,
        });
        camera = camStatus.state;
        camStatus.onchange = () => setCameraPermission(camStatus.state);
      } catch {
        // Permissions API unsupported for camera in some browsers
      }
    }
    setMicPermission(mic);
    setCameraPermission(camera);
    return { mic, camera };
  }, []);

  useEffect(() => {
    void refreshMediaPermissions();
  }, [refreshMediaPermissions]);

  const requestMediaPermissions = useCallback(
    async (needsVideo = true): Promise<boolean> => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        return false;
      }
      setRequestingMedia(true);
      try {
        let stream: MediaStream | null = null;
        if (needsVideo) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
          } catch {
            // Fallback to audio-only when device has no camera or user prefers mic only
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          }
        } else {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        }
        stream.getTracks().forEach((t) => t.stop());
        await refreshMediaPermissions();
        setMicPermission('granted');
        setBannerDismissed(true);
        try {
          window.sessionStorage.setItem(MEDIA_BANNER_DISMISS_KEY, '1');
        } catch {
          // Ignore storage error
        }
        return true;
      } catch {
        await refreshMediaPermissions();
        return false;
      } finally {
        setRequestingMedia(false);
      }
    },
    [refreshMediaPermissions]
  );

  useEffect(() => {
    if (!user) {
      setCallPermissions([]);
      return;
    }
    return subscribeCallPermissions(user.uid, isCallManager, setCallPermissions);
  }, [user, isCallManager]);

  useEffect(() => {
    if (!user) return;
    return subscribeEcosystemSettings(setEcosystemSettings);
  }, [user]);

  useEffect(() => {
    if (!user) {
      setIncomingQueue([]);
      return;
    }
    return subscribeIncomingCalls(user.uid, setIncomingQueue);
  }, [user]);

  const incomingCall = useMemo(() => {
    const now = Date.now();
    return (
      incomingQueue.find(
        (c) =>
          c.status === 'ringing' &&
          c.id !== activeCallId &&
          now - (c.startedAtMs || 0) < 90_000
      ) || null
    );
  }, [incomingQueue, activeCallId]);

  const cleanupPeerConnection = useCallback(() => {
    stopIncomingCallRingtone();
    stopOutgoingRingbackTone();
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        // Ignore close errors
      }
      pcRef.current = null;
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
    }
    processedCandidatesRef.current.clear();
    pendingRemoteCandidatesRef.current = [];
    answerAppliedRef.current = false;
    setIsMuted(false);
    setListenOnly(false);
    setIceConnected(false);
    setCallSeconds(0);
  }, []);

  const flushPendingRemoteCandidates = useCallback(async (pc: RTCPeerConnection) => {
    if (!pc.remoteDescription || pendingRemoteCandidatesRef.current.length === 0) return;
    const queued = [...pendingRemoteCandidatesRef.current];
    pendingRemoteCandidatesRef.current = [];
    for (const candidateInit of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidateInit));
      } catch {
        // Safe to ignore stale candidate after renegotiation/close
      }
    }
  }, []);

  // Receiver ringtone loop whenever an incoming ringing call exists
  useEffect(() => {
    if (incomingCall && !activeCall) {
      if (ringingCallIdRef.current !== incomingCall.id) {
        ringingCallIdRef.current = incomingCall.id;
        if (preferences.soundEnabled) {
          startIncomingCallRingtone(preferences.callRingtone || 'classic-bell');
        }
        if (preferences.phoneAlertsEnabled && !notifiedCallIdsRef.current.has(incomingCall.id)) {
          notifiedCallIdsRef.current.add(incomingCall.id);
          void sendDeviceNotification({
            title: `Incoming Call: ${incomingCall.callerName}`,
            body: 'Tap to answer live audio call in Haseeb Digital Library',
            tag: `call-${incomingCall.id}`,
            url: '/?notifView=voice-lectures#voice-lectures',
          });
        }
      }
    } else if (ringingCallIdRef.current) {
      ringingCallIdRef.current = null;
      stopIncomingCallRingtone();
    }
  }, [incomingCall, activeCall, preferences.soundEnabled, preferences.callRingtone, preferences.phoneAlertsEnabled]);

  // Caller outgoing ringback tone while status is ringing
  useEffect(() => {
    if (
      activeCall &&
      user &&
      activeCall.callerUid === user.uid &&
      activeCall.status === 'ringing' &&
      preferences.soundEnabled
    ) {
      startOutgoingRingbackTone();
      return () => {
        stopOutgoingRingbackTone();
      };
    }
    stopOutgoingRingbackTone();
    return undefined;
  }, [activeCall, user, preferences.soundEnabled]);

  useEffect(() => {
    return () => {
      stopIncomingCallRingtone();
      stopOutgoingRingbackTone();
    };
  }, []);

  // Watch active call session & apply answer SDP when caller
  useEffect(() => {
    if (!activeCallId || !user) {
      setActiveCall(null);
      return;
    }
    return subscribeCallSession(activeCallId, async (session) => {
      if (!session) {
        cleanupPeerConnection();
        setActiveCallId(null);
        setActiveCall(null);
        return;
      }
      setActiveCall(session);

      if (session.status === 'rejected' || session.status === 'ended' || session.status === 'missed') {
        if (session.endedByUid !== user.uid) {
          showToast(
            session.status === 'rejected'
              ? `${session.calleeName} declined the call`
              : session.status === 'missed'
              ? `${session.calleeName} did not answer`
              : 'Call ended',
            'info'
          );
        }
        cleanupPeerConnection();
        setActiveCallId(null);
        setActiveCall(null);
        return;
      }

      if (
        session.callerUid === user.uid &&
        session.status === 'accepted' &&
        session.answerSdp &&
        !answerAppliedRef.current &&
        pcRef.current
      ) {
        try {
          answerAppliedRef.current = true;
          stopOutgoingRingbackTone();
          const desc = JSON.parse(session.answerSdp) as RTCSessionDescriptionInit;
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(desc));
          await flushPendingRemoteCandidates(pcRef.current);
        } catch (err) {
          console.warn('Could not apply remote answer SDP:', err);
        }
      }
    });
  }, [activeCallId, user, cleanupPeerConnection, flushPendingRemoteCandidates, showToast]);

  // Subscribe ICE candidates for active call & buffer until remoteDescription is set
  useEffect(() => {
    if (!activeCallId || !user) return;
    return subscribeLiveCallCandidates(activeCallId, async (candidates) => {
      const pc = pcRef.current;
      for (const c of candidates) {
        if (c.senderUid === user.uid || processedCandidatesRef.current.has(c.id)) {
          continue;
        }
        processedCandidatesRef.current.add(c.id);
        let parsed: RTCIceCandidateInit;
        try {
          parsed = JSON.parse(c.candidateJson) as RTCIceCandidateInit;
        } catch {
          continue;
        }

        if (!pc || !pc.remoteDescription) {
          pendingRemoteCandidatesRef.current.push(parsed);
          continue;
        }
        try {
          await pc.addIceCandidate(new RTCIceCandidate(parsed));
        } catch {
          pendingRemoteCandidatesRef.current.push(parsed);
        }
      }
    });
  }, [activeCallId, user]);

  // Active call duration timer
  useEffect(() => {
    if (!activeCall || activeCall.status !== 'accepted') return;
    const timer = window.setInterval(() => {
      setCallSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeCall]);

  // 45-second unanswered ring timeout on caller side
  useEffect(() => {
    if (!activeCall || !user || activeCall.callerUid !== user.uid || activeCall.status !== 'ringing') {
      return;
    }
    const timer = window.setTimeout(() => {
      void updateLiveCallStatus(activeCall.id, 'missed', user.uid);
    }, 45_000);
    return () => window.clearTimeout(timer);
  }, [activeCall, user]);

  const canCallUser = useCallback(
    (targetUid: string) => {
      if (!user) return false;
      return canInitiateAudioCall({
        callerUid: user.uid,
        calleeUid: targetUid,
        callerIsSuperOwner: isOwner,
        permissions: callPermissions,
      });
    },
    [user, isOwner, callPermissions]
  );

  // Acquires local audio stream cleanly; never throws error messages on missing hardware/blocked permissions
  const acquireAudioStreamGracefully = useCallback(
    async (forceListenOnly = false): Promise<{
      stream: MediaStream | null;
      needsPermissionPrompt: boolean;
    }> => {
      if (forceListenOnly || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setListenOnly(true);
        return { stream: null, needsPermissionPrompt: false };
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        setListenOnly(false);
        setMicPermission('granted');
        return { stream, needsPermissionPrompt: false };
      } catch (err) {
        const errName = err instanceof DOMException ? err.name : '';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          await refreshMediaPermissions();
          return { stream: null, needsPermissionPrompt: true };
        }
        // Hardware missing or busy -> seamless listen-only fallback without any error toast
        setListenOnly(true);
        showToast('No microphone detected — connected in listen-only audio mode.', 'info');
        return { stream: null, needsPermissionPrompt: false };
      }
    },
    [refreshMediaPermissions, showToast]
  );

  const attachLocalAndRemoteTracks = useCallback((pc: RTCPeerConnection, stream: MediaStream | null) => {
    if (stream && stream.getAudioTracks().length > 0) {
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    } else {
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }

    pc.oniceconnectionstatechange = () => {
      const state = pc.iceConnectionState;
      setIceConnected(state === 'connected' || state === 'completed');
    };

    pc.ontrack = (event) => {
      if (!remoteAudioRef.current) return;
      const remoteStream = event.streams[0] || new MediaStream([event.track]);
      remoteAudioRef.current.srcObject = remoteStream;
      void remoteAudioRef.current.play().catch(() => {});
    };
  }, []);

  const executeOutgoingCall = useCallback(
    async (targetUid: string, targetName: string, forceListenOnly = false) => {
      if (!user) return;
      try {
        if (remoteAudioRef.current) {
          void remoteAudioRef.current.play().catch(() => {});
        }
        const { stream, needsPermissionPrompt } = await acquireAudioStreamGracefully(forceListenOnly);
        if (needsPermissionPrompt) {
          setMediaPromptNote(
            'Allow microphone access so the receiver can hear you, or connect in listen-only mode.'
          );
          setPendingMediaPrompt({ kind: 'outgoing', targetUid, targetName });
          return;
        }

        localStreamRef.current = stream;

        const pc = new RTCPeerConnection(ICE_CONFIG);
        pcRef.current = pc;
        attachLocalAndRemoteTracks(pc, stream);

        const pendingLocalCandidates: RTCIceCandidateInit[] = [];
        let createdCallId = '';

        pc.onicecandidate = (event) => {
          if (!event.candidate) return;
          const init = event.candidate.toJSON();
          if (createdCallId) {
            void addLiveCallCandidate({
              callId: createdCallId,
              senderUid: user.uid,
              callerUid: user.uid,
              calleeUid: targetUid,
              candidateJson: JSON.stringify(init),
            });
          } else {
            pendingLocalCandidates.push(init);
          }
        };

        const offer = await pc.createOffer({ offerToReceiveAudio: true });
        await pc.setLocalDescription(offer);

        const safeCallerName =
          profile?.fullName || user.displayName || (isOwner ? 'Super Owner' : 'User');
        const safeCalleeName = targetName?.trim() || 'Student';

        createdCallId = await initiateLiveAudioCall({
          callerUid: user.uid,
          callerName: safeCallerName,
          callerIsOwner: isOwner,
          calleeUid: targetUid,
          calleeName: safeCalleeName,
          offerSdp: JSON.stringify(offer),
        });

        setActiveCallId(createdCallId);

        for (const cand of pendingLocalCandidates) {
          void addLiveCallCandidate({
            callId: createdCallId,
            senderUid: user.uid,
            callerUid: user.uid,
            calleeUid: targetUid,
            candidateJson: JSON.stringify(cand),
          });
        }
        showToast(`Calling ${safeCalleeName}...`, 'info', 'Ringtone sent to their device.');
      } catch {
        cleanupPeerConnection();
        showToast('Unable to reach call service right now. Please try again.', 'info');
      }
    },
    [
      user,
      profile,
      isOwner,
      acquireAudioStreamGracefully,
      attachLocalAndRemoteTracks,
      cleanupPeerConnection,
      showToast,
    ]
  );

  const executeAcceptCall = useCallback(
    async (call: LiveCallSession, forceListenOnly = false) => {
      if (!user) return;
      stopIncomingCallRingtone();
      try {
        if (remoteAudioRef.current) {
          void remoteAudioRef.current.play().catch(() => {});
        }
        const { stream, needsPermissionPrompt } = await acquireAudioStreamGracefully(forceListenOnly);
        if (needsPermissionPrompt) {
          setMediaPromptNote(
            'Allow microphone access to speak on this call, or answer in listen-only mode.'
          );
          setPendingMediaPrompt({ kind: 'incoming', call });
          return;
        }

        localStreamRef.current = stream;

        const pc = new RTCPeerConnection(ICE_CONFIG);
        pcRef.current = pc;
        attachLocalAndRemoteTracks(pc, stream);

        pc.onicecandidate = (event) => {
          if (!event.candidate) return;
          void addLiveCallCandidate({
            callId: call.id,
            senderUid: user.uid,
            callerUid: call.callerUid,
            calleeUid: call.calleeUid,
            candidateJson: JSON.stringify(event.candidate.toJSON()),
          });
        };

        const offer = JSON.parse(call.offerSdp) as RTCSessionDescriptionInit;
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        await flushPendingRemoteCandidates(pc);

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        setActiveCallId(call.id);
        await answerLiveAudioCall(call.id, JSON.stringify(answer));
      } catch {
        cleanupPeerConnection();
        showToast('Could not connect audio right now. Please try again.', 'info');
      }
    },
    [
      user,
      acquireAudioStreamGracefully,
      attachLocalAndRemoteTracks,
      flushPendingRemoteCandidates,
      cleanupPeerConnection,
      showToast,
    ]
  );

  const startCall = useCallback(
    async (targetUid: string, targetName: string) => {
      if (!user) {
        showToast('Please sign in first to place a live call.', 'info');
        return;
      }
      if (!canCallUser(targetUid)) {
        showToast(
          'Calling requires Owner authorization',
          'info',
          'Only the Super Owner decides which students can call each other. The Super Owner can call anyone.'
        );
        return;
      }
      if (activeCallId) {
        showToast('Finish your current call before starting another.', 'info');
        return;
      }

      const { mic } = await refreshMediaPermissions();
      if (mic === 'prompt' || mic === 'denied') {
        setMediaPromptNote(
          mic === 'denied'
            ? 'Microphone permission is currently blocked in your browser. Click "Allow & Connect" (or enable Mic in the address bar) or continue in Listen-Only mode.'
            : 'Allow microphone & camera access when prompted so your call connects smoothly.'
        );
        setPendingMediaPrompt({ kind: 'outgoing', targetUid, targetName });
        return;
      }

      await executeOutgoingCall(targetUid, targetName, false);
    },
    [user, canCallUser, activeCallId, refreshMediaPermissions, executeOutgoingCall, showToast]
  );

  const acceptIncomingCall = useCallback(async () => {
    if (!incomingCall || !user) return;
    stopIncomingCallRingtone();

    const { mic } = await refreshMediaPermissions();
    if (mic === 'prompt' || mic === 'denied') {
      setMediaPromptNote(
        mic === 'denied'
          ? 'Microphone permission is currently blocked in your browser. Click "Allow & Connect" or answer in Listen-Only mode.'
          : 'Allow microphone access to speak on this call, or choose Listen-Only.'
      );
      setPendingMediaPrompt({ kind: 'incoming', call: incomingCall });
      return;
    }

    await executeAcceptCall(incomingCall, false);
  }, [incomingCall, user, refreshMediaPermissions, executeAcceptCall]);

  const declineIncomingCall = useCallback(async () => {
    if (!incomingCall || !user) return;
    stopIncomingCallRingtone();
    try {
      await updateLiveCallStatus(incomingCall.id, 'rejected', user.uid);
    } catch {
      // Ignore decline update failure
    }
  }, [incomingCall, user]);

  const endActiveCall = useCallback(async () => {
    if (!activeCall || !user) {
      cleanupPeerConnection();
      setActiveCallId(null);
      return;
    }
    const callId = activeCall.id;
    cleanupPeerConnection();
    setActiveCallId(null);
    setActiveCall(null);
    try {
      await updateLiveCallStatus(callId, 'ended', user.uid);
    } catch {
      // Ignore cleanup error
    }
  }, [activeCall, user, cleanupPeerConnection]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) {
      showToast('You are in listen-only mode (no active microphone).', 'info');
      return;
    }
    const nextMuted = !isMuted;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setIsMuted(nextMuted);
  }, [isMuted, showToast]);

  const dismissMediaBanner = () => {
    setBannerDismissed(true);
    try {
      window.sessionStorage.setItem(MEDIA_BANNER_DISMISS_KEY, '1');
    } catch {
      // Ignore
    }
  };

  const handleAllowFromModal = async () => {
    const action = pendingMediaPrompt;
    if (!action) return;
    const granted = await requestMediaPermissions(true);
    if (!granted) {
      setMediaPromptNote(
        'Your browser kept microphone access blocked. Enable Microphone in the site address bar lock/settings icon, or tap "Connect Listen-Only" below.'
      );
      return;
    }
    setPendingMediaPrompt(null);
    if (action.kind === 'outgoing') {
      await executeOutgoingCall(action.targetUid, action.targetName, false);
    } else {
      await executeAcceptCall(action.call, false);
    }
  };

  const handleListenOnlyFromModal = async () => {
    const action = pendingMediaPrompt;
    setPendingMediaPrompt(null);
    if (!action) return;
    if (action.kind === 'outgoing') {
      await executeOutgoingCall(action.targetUid, action.targetName, true);
    } else {
      await executeAcceptCall(action.call, true);
    }
  };

  const value = useMemo<CallContextValue>(
    () => ({
      callPermissions,
      ecosystemSettings,
      activeCall,
      incomingCall,
      isMuted,
      listenOnly,
      callSeconds,
      micPermission,
      cameraPermission,
      requestMediaPermissions,
      canCallUser,
      startCall,
      acceptIncomingCall,
      declineIncomingCall,
      endActiveCall,
      toggleMute,
    }),
    [
      callPermissions,
      ecosystemSettings,
      activeCall,
      incomingCall,
      isMuted,
      listenOnly,
      callSeconds,
      micPermission,
      cameraPermission,
      requestMediaPermissions,
      canCallUser,
      startCall,
      acceptIncomingCall,
      declineIncomingCall,
      endActiveCall,
      toggleMute,
    ]
  );

  const peerName = activeCall
    ? activeCall.callerUid === user?.uid
      ? activeCall.calleeName
      : activeCall.callerName
    : '';

  const showProactivePermissionBanner =
    Boolean(user) &&
    !bannerDismissed &&
    !pendingMediaPrompt &&
    !incomingCall &&
    !activeCall &&
    (micPermission === 'prompt' || cameraPermission === 'prompt');

  return (
    <CallContext.Provider value={value}>
      {children}

      {/* Hidden remote WebRTC audio sink */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Proactive, Non-Blocking Microphone & Camera Access Banner on App Open */}
      {showProactivePermissionBanner && (
        <div
          role="region"
          aria-label="Enable microphone and camera access"
          className="fixed bottom-20 lg:bottom-5 left-4 z-[60] w-[calc(100%-2rem)] max-w-md rounded-2xl border border-emerald-700/40 bg-emerald-950 text-white p-4 shadow-xl space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-300/40 text-amber-300 flex items-center justify-center shrink-0">
                <Mic className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-bold text-white">
                  Enable Microphone &amp; Camera Access
                </p>
                <p className="text-[11px] text-emerald-100/80 leading-relaxed mt-0.5">
                  Allow device access once for smooth live calls, Spoken English practice, and voice lectures.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissMediaBanner}
              aria-label="Dismiss permission banner"
              className="p-1 rounded-lg text-emerald-200/80 hover:text-white hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={dismissMediaBanner}
              className="min-h-[36px] rounded-xl border border-white/20 px-3 text-xs font-semibold text-emerald-100 hover:bg-white/10"
            >
              Not Now
            </button>
            <button
              type="button"
              disabled={requestingMedia}
              onClick={() => void requestMediaPermissions(true)}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 text-xs font-bold text-emerald-950 hover:bg-amber-300 disabled:opacity-60"
            >
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              {requestingMedia ? 'Requesting...' : 'Allow Access'}
            </button>
          </div>
        </div>
      )}

      {/* Friendly Interactive Permission Prompt When Placing / Answering a Call */}
      {pendingMediaPrompt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Microphone and camera access required"
          className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md rounded-3xl border border-emerald-200 bg-white text-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                  <Mic className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Microphone &amp; Camera Access
                  </h2>
                  <p className="text-xs text-slate-500">
                    {pendingMediaPrompt.kind === 'outgoing'
                      ? `Connecting call with ${pendingMediaPrompt.targetName}`
                      : `Answering call from ${pendingMediaPrompt.call.callerName}`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingMediaPrompt(null)}
                aria-label="Cancel call prompt"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              {mediaPromptNote ||
                'To let the other person hear you clearly, please allow microphone (and optional camera) access when your browser asks.'}
            </p>

            <div className="flex items-center gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-600">
              <Camera className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>
                Mic: <strong className="capitalize">{micPermission}</strong> · Camera:{' '}
                <strong className="capitalize">{cameraPermission}</strong>
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="button"
                disabled={requestingMedia}
                onClick={() => void handleAllowFromModal()}
                className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
              >
                <Mic className="w-4 h-4" aria-hidden="true" />
                {requestingMedia ? 'Requesting...' : 'Allow & Connect'}
              </button>
              <button
                type="button"
                onClick={() => void handleListenOnlyFromModal()}
                className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Volume2 className="w-4 h-4" aria-hidden="true" />
                Connect Listen-Only
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Incoming Call Modal with Ringtone & Vibration */}
      {incomingCall && !activeCall && !pendingMediaPrompt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Incoming live audio call"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-sm rounded-3xl border border-emerald-400/40 bg-gradient-to-b from-emerald-950 via-slate-900 to-slate-950 text-white p-7 shadow-2xl text-center space-y-5">
            <div className="mx-auto w-20 h-20 rounded-full bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center animate-pulse">
              <PhoneCall className="w-9 h-9 text-emerald-300" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300">
                {incomingCall.callerIsOwner ? 'Direct Call from Owner' : 'Incoming Live Audio Call'}
              </p>
              <h2 className="font-display text-2xl font-bold text-white">{incomingCall.callerName}</h2>
              <p className="text-xs text-slate-300">Ringing on your device...</p>
            </div>
            <div className="flex items-center justify-center gap-4 pt-2">
              <button
                type="button"
                onClick={declineIncomingCall}
                className="min-h-[52px] flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-rose-600 px-4 py-3 text-sm font-bold text-white hover:bg-rose-700"
              >
                <PhoneOff className="w-4 h-4" aria-hidden="true" />
                Decline
              </button>
              <button
                type="button"
                onClick={acceptIncomingCall}
                className="min-h-[52px] flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400"
              >
                <Phone className="w-4 h-4" aria-hidden="true" />
                Answer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Call Floating Banner */}
      {activeCall && (
        <div
          role="region"
          aria-label="Active audio call"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[75] w-[calc(100%-2rem)] max-w-md rounded-2xl border border-emerald-400/40 bg-emerald-950 text-white px-4 py-3 shadow-2xl flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
              <Volume2 className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold truncate">{peerName}</p>
              <p className="text-[11px] text-emerald-300 font-mono-tabular">
                {activeCall.status === 'ringing'
                  ? 'Ringing...'
                  : `${iceConnected ? 'Live Audio' : 'Connecting Audio'} · ${formatDuration(callSeconds)}${
                      listenOnly ? ' · Listen-Only' : ''
                    }`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl transition-colors ${
                isMuted || listenOnly
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              {isMuted || listenOnly ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={endActiveCall}
              aria-label="End audio call"
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700"
            >
              <PhoneOff className="w-4 h-4" />
              End
            </button>
          </div>
        </div>
      )}
    </CallContext.Provider>
  );
}

export function useLiveCalls(): CallContextValue {
  const ctx = useContext(CallContext);
  if (!ctx) {
    throw new Error('useLiveCalls must be used within CallProvider');
  }
  return ctx;
}
