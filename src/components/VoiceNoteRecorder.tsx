import React, { useEffect, useRef, useState } from 'react';
import { Mic, Paperclip, Square, Trash2, Volume2 } from 'lucide-react';
import { formatFileSize, formatTimerClock } from '../lib/validation';

interface VoiceNoteRecorderProps {
  onAttachVoice: (file: File) => void;
  onCancel?: () => void;
  compact?: boolean;
}

const MAX_RECORDING_SECONDS = 150; // 2m 30s cap at 14 kbps (~255 KB total) saves fast even on slow connections

export function VoiceNoteRecorder({
  onAttachVoice,
  onCancel,
  compact = false,
}: VoiceNoteRecorderProps) {
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string>('');
  const [mimeType, setMimeType] = useState<string>('audio/webm');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (recordedUrl) {
        URL.revokeObjectURL(recordedUrl);
      }
    };
  }, [recordedUrl]);

  const stopTracks = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
  };

  const startRecording = async () => {
    setErrorMsg(null);
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl('');
      setRecordedBlob(null);
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setErrorMsg(
        'Direct microphone recording is not supported in this browser. Use "Pick Audio" instead.'
      );
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      streamRef.current = stream;

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/ogg;codecs=opus',
        'audio/webm',
        'audio/mp4',
      ];
      const supportedType =
        preferredTypes.find((type) => MediaRecorder.isTypeSupported(type)) || '';

      let recorder: MediaRecorder;
      try {
        recorder = supportedType
          ? new MediaRecorder(stream, {
              mimeType: supportedType,
              audioBitsPerSecond: 14000,
            })
          : new MediaRecorder(stream, { audioBitsPerSecond: 14000 });
      } catch {
        recorder = supportedType
          ? new MediaRecorder(stream, { mimeType: supportedType })
          : new MediaRecorder(stream);
      }

      const finalMime = recorder.mimeType || supportedType || 'audio/webm';
      setMimeType(finalMime);
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stopTracks();
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];
        if (blob.size > 0) {
          setRecordedBlob(blob);
          const url = URL.createObjectURL(blob);
          setRecordedUrl(url);
        } else {
          setErrorMsg('No audio was captured. Please try speaking closer to the mic.');
        }
      };

      recorderRef.current = recorder;
      recorder.start(1000);
      setElapsedSec(0);
      setRecording(true);

      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => {
          if (prev + 1 >= MAX_RECORDING_SECONDS) {
            stopRecording();
            return MAX_RECORDING_SECONDS;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      stopTracks();
      setErrorMsg(
        'Microphone permission denied or unavailable. You can still attach an audio file from your phone.'
      );
    }
  };

  const handleConfirmRecording = () => {
    if (!recordedBlob) return;
    const ext = mimeType.includes('mp4')
      ? 'm4a'
      : mimeType.includes('ogg')
      ? 'ogg'
      : 'webm';
    const file = new File([recordedBlob], `voice-note-${Date.now()}.${ext}`, {
      type: mimeType,
    });
    onAttachVoice(file);
    setRecordedBlob(null);
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl('');
    }
    setElapsedSec(0);
  };

  const handlePickAudioFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    onAttachVoice(file);
  };

  const handleDiscard = () => {
    if (recording) stopRecording();
    setRecordedBlob(null);
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl('');
    }
    setElapsedSec(0);
    setErrorMsg(null);
    onCancel?.();
  };

  return (
    <div
      className={`rounded-2xl border border-emerald-200 bg-emerald-50/70 ${
        compact ? 'p-3' : 'p-4'
      } space-y-2.5`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-950">
          <Volume2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
          <span>Voice Note Studio (Ultra-light · Max 2m 30s)</span>
          {recording && (
            <span className="inline-flex items-center gap-1.5 text-rose-700 font-mono-tabular">
              <span className="w-2 h-2 rounded-full bg-rose-600 animate-pulse" />
              REC {formatTimerClock(elapsedSec)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!recording && !recordedBlob && (
            <>
              <button
                type="button"
                onClick={startRecording}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900"
              >
                <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                Start Mic
              </button>
              <label className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 cursor-pointer">
                <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
                Pick Audio
                <input
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.3gp,.amr,.opus,.flac"
                  onChange={handlePickAudioFile}
                  className="sr-only"
                />
              </label>
            </>
          )}

          {recording && (
            <button
              type="button"
              onClick={stopRecording}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
            >
              <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              Stop Recording
            </button>
          )}

          {onCancel && !recording && !recordedBlob && (
            <button
              type="button"
              onClick={handleDiscard}
              className="min-h-[40px] rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-white"
            >
              Close
            </button>
          )}
        </div>
      </div>

      {recordedUrl && recordedBlob && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-1">
          <div className="w-full sm:flex-1 space-y-1">
            <audio controls src={recordedUrl} className="w-full h-10" />
            <p className="text-[11px] text-emerald-900 font-mono-tabular px-1">
              Ready to send · Compact voice note ({formatFileSize(recordedBlob.size)})
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleConfirmRecording}
              className="min-h-[40px] rounded-xl bg-emerald-800 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900"
            >
              Attach Voice Note
            </button>
            <button
              type="button"
              onClick={handleDiscard}
              aria-label="Discard voice recording"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-rose-600"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <p className="text-xs text-rose-700 font-medium">{errorMsg}</p>
      )}
    </div>
  );
}
