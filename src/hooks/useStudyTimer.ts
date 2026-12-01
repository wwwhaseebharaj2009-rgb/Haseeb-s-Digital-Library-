import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext';
import { recordStudyMinutes } from '../lib/libraryService';
import { playStudyChime } from '../lib/validation';
import type { BookResource, ReadingProgress, StudySummary } from '../types/library';

export type TimerMode = 'focus' | 'break' | 'stopwatch';

export interface StudyTimerControls {
  mode: TimerMode;
  focusPresetMinutes: number;
  running: boolean;
  displaySeconds: number;
  elapsedSeconds: number;
  soundEnabled: boolean;
  savingSession: boolean;
  linkedBook: BookResource | null;
  setSoundEnabled: (enabled: boolean) => void;
  setLinkedBook: (book: BookResource | null) => void;
  selectFocusPreset: (minutes: number) => void;
  selectMode: (mode: TimerMode) => void;
  toggleStartPause: () => void;
  resetTimer: () => void;
  saveCurrentSession: () => Promise<void>;
}

interface UseStudyTimerOptions {
  userId?: string;
  studySummary: StudySummary | null;
  progressMap: Map<string, ReadingProgress>;
}

export function useStudyTimer({
  userId,
  studySummary,
  progressMap,
}: UseStudyTimerOptions): StudyTimerControls {
  const { showToast } = useToast();

  const [mode, setMode] = useState<TimerMode>('focus');
  const [focusPresetMinutes, setFocusPresetMinutes] = useState<number>(25);
  const [running, setRunning] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [savingSession, setSavingSession] = useState(false);
  const [linkedBook, setLinkedBook] = useState<BookResource | null>(null);

  const accumulatedMsRef = useRef(0);
  const startedAtRef = useRef<number | null>(null);
  const autoCompletedRef = useRef(false);

  const targetSeconds =
    mode === 'focus'
      ? focusPresetMinutes * 60
      : mode === 'break'
      ? 5 * 60
      : 0;

  const commitSession = useCallback(
    async (minutesToLog: number, incrementSession: boolean, fromAutoFinish: boolean) => {
      if (!userId || minutesToLog < 1) return;
      setSavingSession(true);
      try {
        const existingBookProgress = linkedBook
          ? progressMap.get(linkedBook.id) ?? null
          : null;
        await recordStudyMinutes({
          userId,
          minutesToAdd: minutesToLog,
          incrementSessionCount: incrementSession,
          currentSummary: studySummary,
          activeBook: linkedBook,
          existingBookProgress,
        });
        showToast(
          fromAutoFinish ? 'Focus session complete' : 'Study time saved',
          'success',
          `Logged ${minutesToLog} ${minutesToLog === 1 ? 'minute' : 'minutes'}${
            linkedBook ? ` for ${linkedBook.title}` : ''
          }.`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to save study session.';
        showToast('Could not save session', 'error', msg);
      } finally {
        setSavingSession(false);
      }
    },
    [userId, linkedBook, progressMap, studySummary, showToast]
  );

  // Accurate timestamp-based tick
  useEffect(() => {
    if (!running) return;
    startedAtRef.current = Date.now();

    const interval = window.setInterval(() => {
      if (startedAtRef.current === null) return;
      const totalMs = accumulatedMsRef.current + (Date.now() - startedAtRef.current);
      const totalSec = Math.floor(totalMs / 1000);
      setElapsedSeconds(totalSec);

      if (mode !== 'stopwatch' && targetSeconds > 0 && totalSec >= targetSeconds) {
        if (!autoCompletedRef.current) {
          autoCompletedRef.current = true;
          window.clearInterval(interval);
          setRunning(false);
          accumulatedMsRef.current = 0;
          startedAtRef.current = null;
          setElapsedSeconds(0);

          if (soundEnabled) playStudyChime();

          if (mode === 'focus') {
            void commitSession(focusPresetMinutes, true, true);
          } else {
            showToast('Break finished', 'info', 'Ready to start your next focus block!');
          }
        }
      }
    }, 500);

    return () => {
      if (startedAtRef.current !== null) {
        accumulatedMsRef.current += Date.now() - startedAtRef.current;
        startedAtRef.current = null;
      }
      window.clearInterval(interval);
    };
  }, [running, mode, targetSeconds, focusPresetMinutes, soundEnabled, commitSession, showToast]);

  // Clear timer if user signs out
  useEffect(() => {
    if (!userId) {
      setRunning(false);
      accumulatedMsRef.current = 0;
      startedAtRef.current = null;
      setElapsedSeconds(0);
      setLinkedBook(null);
    }
  }, [userId]);

  const resetTimer = useCallback(() => {
    setRunning(false);
    accumulatedMsRef.current = 0;
    startedAtRef.current = null;
    autoCompletedRef.current = false;
    setElapsedSeconds(0);
  }, []);

  const selectFocusPreset = useCallback((minutes: number) => {
    setMode('focus');
    setFocusPresetMinutes(minutes);
    setRunning(false);
    accumulatedMsRef.current = 0;
    startedAtRef.current = null;
    autoCompletedRef.current = false;
    setElapsedSeconds(0);
  }, []);

  const selectMode = useCallback((nextMode: TimerMode) => {
    setMode(nextMode);
    setRunning(false);
    accumulatedMsRef.current = 0;
    startedAtRef.current = null;
    autoCompletedRef.current = false;
    setElapsedSeconds(0);
  }, []);

  const toggleStartPause = useCallback(() => {
    autoCompletedRef.current = false;
    setRunning((prev) => !prev);
  }, []);

  const saveCurrentSession = useCallback(async () => {
    const currentMs =
      accumulatedMsRef.current +
      (running && startedAtRef.current !== null ? Date.now() - startedAtRef.current : 0);
    const totalSec = Math.max(elapsedSeconds, Math.floor(currentMs / 1000));
    const mins = Math.floor(totalSec / 60);
    if (mins < 1) {
      showToast(
        'Study at least 1 minute',
        'info',
        'Run the timer for at least 1 full minute before saving.'
      );
      return;
    }
    if (mode === 'break') {
      resetTimer();
      return;
    }
    resetTimer();
    await commitSession(mins, true, false);
  }, [running, elapsedSeconds, mode, resetTimer, commitSession, showToast]);

  const displaySeconds =
    mode === 'stopwatch'
      ? elapsedSeconds
      : Math.max(0, targetSeconds - elapsedSeconds);

  return {
    mode,
    focusPresetMinutes,
    running,
    displaySeconds,
    elapsedSeconds,
    soundEnabled,
    savingSession,
    linkedBook,
    setSoundEnabled,
    setLinkedBook,
    selectFocusPreset,
    selectMode,
    toggleStartPause,
    resetTimer,
    saveCurrentSession,
  };
}
